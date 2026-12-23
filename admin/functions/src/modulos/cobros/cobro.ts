/**
 * =============================================================================
 * COBRO CON EL QR DEL COMERCIO — registro, y la imagen que se le manda al cliente
 * =============================================================================
 *
 * LA DIFERENCIA CON EL COBRO SIMULADO, que es lo que hay que tener claro antes
 * de leer una línea de esto: acá el dinero SÍ se mueve. El cliente paga a la
 * cuenta del comercio, NovuChat no toca la plata y no la ve pasar. Por eso el
 * sistema nunca dice «pago acreditado»: dice que recibió un comprobante y que
 * los datos coinciden. La acreditación la da el banco, y la confirma el negocio.
 *
 * EL QR NO SE GUARDA COMO IMAGEN: SE VUELVE A DIBUJAR.
 *
 * El comercio sube una foto o una captura, el navegador la lee y manda el
 * TEXTO del código. Ese texto se valida acá, se guarda, y cada vez que hay que
 * mandarle el QR a un cliente se dibuja de nuevo a partir del texto guardado.
 * Tres razones, en orden de importancia:
 *
 *  1. **No hay hueco entre lo que se validó y lo que se envía.** Si se guardara
 *     la imagen, alguien podría subir una foto que muestra un QR y declarar un
 *     texto distinto: se validaría un código y se le enviaría otro al cliente,
 *     que pagaría a una cuenta ajena. Dibujando desde el texto validado, eso no
 *     puede pasar por construcción.
 *  2. **Se lee siempre.** Una foto de la pantalla del banco, con reflejo y
 *     movida, escanea mal. Un QR dibujado limpio escanea siempre.
 *  3. No hace falta almacenamiento de archivos, ni sus reglas, ni su CORS.
 */
import { onCall, onRequest, HttpsError, type CallableRequest } from 'firebase-functions/v2/https';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { createHash, randomBytes } from 'node:crypto';
import { REGION } from '../../core/region.js';
import { validarQrSimple } from './qrSimple.js';
import type { ProblemaQr } from './qrSimple.js';
import { dibujarQr } from './dibujoQr.js';
import { documentoDeCobro, modulosDeFicha } from '../../registro.js';
import { consolaOcultaDeFicha } from '../../central/consola-oculta.js';
import { hoyEnLaPaz, motivosDePausa, textosDeMotivos } from './activacion.js';

const db = () => getFirestore();
const ID_TENANT = /^[a-z0-9][a-z0-9-]{2,59}$/;
const texto = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.slice(0, max).trim() : '';

// ---------------------------------------------------------------------------
// REGISTRO DEL QR — lo hace el ADMINISTRADOR DEL COMERCIO
// ---------------------------------------------------------------------------

/** Fecha `aaaa-mm-dd` a milisegundos del final de ese día en Bolivia (UTC−4). */
function finDelDiaBoliviano(fecha: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fecha);
  if (!m) return null;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59) + 4 * 3_600_000;
  return Number.isFinite(t) ? t : null;
}

const DIAS = 24 * 60 * 60 * 1000;

export const registrarQrDeCobro = onCall({ region: REGION }, async (peticion: CallableRequest) => {
  const uid = peticion.auth?.uid;
  if (!uid) throw new HttpsError('unauthenticated', 'Hay que iniciar sesión.');
  const datos = (peticion.data ?? {}) as Record<string, unknown>;
  const tenantId = texto(datos['tenantId'], 60);
  if (!ID_TENANT.test(tenantId)) throw new HttpsError('invalid-argument', 'Identificador inválido.');

  // El QR decide a qué cuenta va la plata de los clientes de ESTE negocio, así
  // que lo registra su administrador y nadie más. Ni el operador, ni NovuChat.
  const nc = (peticion.auth?.token?.['nc'] ?? {}) as { t?: Record<string, string> };
  if ((nc.t ?? {})[tenantId] !== 'admin') {
    throw new HttpsError('permission-denied', 'Solo el administrador del negocio.');
  }

  // EN QUÉ DOCUMENTO VA EL QR: en el del flujo que cobra (política de capas,
  // DISENO §4sexies). Un comercio con venta cobra por venta y el QR va a
  // `config/venta`, tenga o no reservas; uno que solo agenda cobra la SEÑA de
  // la reserva (bloque 2) y el QR va a `config/agendamiento`. Uno sin ninguno
  // de los dos no tiene con qué cobrar, y registrarle un QR sería guardar un
  // instrumento de cobro que ningún flujo va a leer. Se lee la FICHA y no el
  // cuerpo de la petición: qué flujos tiene un comercio lo decide NovuChat.
  const documento = documentoQueCobra(await db().doc(`tenants/${tenantId}`).get());
  if (!documento) {
    throw new HttpsError('failed-precondition',
      'Este comercio no tiene un flujo que cobre (venta o agendamiento con seña).');
  }

  const cargaUtil = texto(datos['cargaUtil'], 1200);
  const nombreCuenta = texto(datos['nombreCuenta'], 120);
  const banco = texto(datos['banco'], 80);
  const venceEl = texto(datos['venceEl'], 10);
  const cuentaDeclarada = texto(datos['cuentaDeclarada'], 30);
  const aceptaMontoFijo = datos['aceptaMontoFijo'] === true;
  const confirmaReutilizable = datos['confirmaReutilizable'] === true;
  const confirmaMontoAbierto = datos['confirmaMontoAbierto'] === true;

  if (nombreCuenta === '') {
    throw new HttpsError('invalid-argument',
      'Falta el nombre a nombre de quién está la cuenta. Es el dato con el que '
      + 'se compara el comprobante que manda el cliente.');
  }

  // --- Vencimiento -------------------------------------------------------
  // Un QR vencido no cobra, y el modo de fallo es el peor posible: el cliente
  // intenta pagar, no puede, y el negocio se entera por un reclamo.
  const problemas: ProblemaQr[] = [];
  const advertencias: string[] = [];
  const vence = finDelDiaBoliviano(venceEl);
  const ahora = Date.now();
  if (vence === null) {
    problemas.push({ campo: 'venceEl', texto: 'Falta la fecha de vencimiento del QR, o no tiene el formato aaaa-mm-dd.' });
  } else if (vence <= ahora) {
    problemas.push({ campo: 'venceEl', texto: 'Ese QR ya venció. Genera uno nuevo en tu banco, con la fecha más lejana que te permita.' });
  } else if (vence - ahora < 30 * DIAS) {
    advertencias.push('Ese QR vence en menos de un mes. Cuando venza, tus clientes no '
      + 'van a poder pagar. Conviene generar uno con la fecha más lejana que permita tu banco.');
  } else if (vence - ahora < 180 * DIAS) {
    advertencias.push('Ese QR vence en menos de seis meses. Te vamos a avisar antes, '
      + 'pero si tu banco permite una fecha más lejana, mejor.');
  }

  // --- El código en sí ---------------------------------------------------
  const resultado = validarQrSimple(cargaUtil, {
    nombreDeclarado: nombreCuenta, cuentaDeclarada,
    confirmaReutilizable, confirmaMontoAbierto, aceptaMontoFijo,
  });
  problemas.push(...resultado.problemas);
  advertencias.push(...resultado.advertencias);

  if (problemas.length > 0) {
    return { registrado: false, problemas, advertencias };
  }

  // Ficha aparte en `/config/{documento}`, que el comercio NO puede escribir
  // desde el navegador: la lista blanca de las reglas —de `venta` y de
  // `agendamiento`— no incluye `cobroReal`. La única puerta es esta función,
  // que es la que valida.
  //
  // COBRA AL GUARDAR (Andres, 22/12/2026, opción A). Antes se registraba APAGADO y
  // NovuChat lo encendía a mano; el comercio guardaba el QR y su asistente seguía sin
  // cobrar. Ahora el QR empieza a cobrar si pasa las mismas comprobaciones que el script
  // de activación (`motivosParaNoActivar`); si no, queda guardado en pausa y se dice por
  // qué. Si NovuChat apagó el cobro a propósito, guardar otro QR no lo reenciende. Se lee
  // y se escribe en UNA transacción: la decisión se toma sobre el documento que se pisa.
  const ref = db().doc(`tenants/${tenantId}/config/${documento}`);
  const hoy = hoyEnLaPaz(ahora);
  const { activo, motivos, codigos } = await db().runTransaction(async (tx) => {
    // TODAS las lecturas primero. Se relee lo que importa AHORA, dentro de la transacción: el
    // comercio pudo suspenderse, o quitarse a esta persona, o ocultarse el reemplazo del QR,
    // entre que se firmó el token y se guarda.
    const [previoDoc, fichaDoc, miembroDoc] = await Promise.all([
      tx.get(ref),
      tx.get(db().doc(`tenants/${tenantId}`)),
      tx.get(db().doc(`tenants/${tenantId}/miembros/${uid}`)),
    ]);
    // Mismo criterio que `tenantOperativo` de `firestore.rules`: solo `estado == 'activo'`.
    if (!fichaDoc.exists || fichaDoc.get('estado') !== 'activo') {
      throw new HttpsError('failed-precondition',
        'Este negocio no está operativo en este momento, así que no se puede guardar el QR. '
        + 'Escriba a NovuChat desde «Reclamos».');
    }
    // El claim del token puede estar vencido: la ficha de miembro es el espejo vigente.
    if (!miembroDoc.exists || miembroDoc.get('rol') !== 'admin' || miembroDoc.get('estado') !== 'activo') {
      throw new HttpsError('permission-denied', 'Solo el administrador del negocio.');
    }
    const previo = previoDoc.get('cobroReal') as
      { activo?: unknown; cargaUtil?: unknown; cuentas?: unknown; pausadoPorNovuChat?: unknown;
        apagadoEn?: unknown; activadoEn?: unknown; motivosPausa?: unknown } | undefined;
    // «EL CAMBIO LO HACE NOVUCHAT»: si NovuChat ocultó el reemplazo del QR para este comercio
    // (`tenants/{id}.consolaOculta` con `reemplazoQr`) y el cobro ya está ACTIVO, el servidor lo
    // rechaza; antes solo lo escondía la pantalla (`reemplazoQrOculto`). Es la misma condición que
    // la pantalla: el PRIMER QR y el de un cobro en pausa siguen pudiendo guardarse, o un QR
    // vencido no podría renovarse.
    if (consolaOcultaDeFicha({ consolaOculta: fichaDoc.get('consolaOculta') }).includes('reemplazoQr')
        && previo?.activo === true) {
      throw new HttpsError('permission-denied',
        'Para cambiar el QR comuníquese con NovuChat desde «Reclamos»: así el cobro no se corta '
        + 'mientras se reemplaza.');
    }
    const nuevoCobro = {
      cargaUtil,
      nombreCuenta,
      nombreEnElQr: resultado.datos?.nombreEnElQr ?? '',
      // Las cuentas son EL ancla para verificar los comprobantes: en los QR
      // cifrados es la única, porque del código no se puede leer nada.
      cuentas: resultado.datos?.cuentas ?? [],
      familia: resultado.familia ?? '',
      banco,
      venceEl,
      moneda: resultado.datos?.moneda ?? '',
      montoFijo: resultado.datos?.montoFijo ?? null,
    };
    const { motivos: codigos, cambiaCuenta } = motivosDePausa({
      documento, cobroReal: nuevoCobro, senaImporte: previoDoc.get('senaImporte'), hoy, previo,
    });
    const cobra = codigos.length === 0;
    const ahoraTs = Timestamp.now();
    tx.set(ref, {
      cobroReal: {
        ...nuevoCobro,
        activo: cobra,
        // Los códigos de por qué está en pausa (vacía si cobra): la pantalla los traduce al recargar.
        motivosPausa: codigos,
        // `activadoEn` marca el momento en que empezó a cobrar; si ya cobraba, no se mueve.
        ...(cobra && previo?.activo !== true ? { activadoEn: ahoraTs } : {}),
        // Ficha pública de la imagen. Va un valor al azar y no el identificador
        // del comercio, para que la dirección de la imagen no se pueda adivinar
        // recorriendo la cartera de clientes.
        ficha: randomBytes(16).toString('hex'),
        registradoPor: uid,
        registradoEn: ahoraTs,
      },
    }, { merge: true });
    // AUDITORÍA: lo que permite reconstruir quién cambió a qué cuenta. El `sha256` identifica el
    // código sin guardarlo de nuevo en la auditoría.
    tx.create(db().collection(`tenants/${tenantId}/auditoria`).doc(), {
      accion: 'registrar_qr_cobro', uid, en: ahoraTs,
      nombreCuenta, venceEl, banco, documento,
      cuentas: nuevoCobro.cuentas,
      sha256: createHash('sha256').update(cargaUtil).digest('hex'),
      cuentasPrevias: Array.isArray(previo?.cuentas) ? previo.cuentas : [],
      activoPrevio: previo?.activo === true,
      cambiaCuenta,
      activo: cobra, motivoPausa: codigos.join(','),
    });
    return { activo: cobra, motivos: textosDeMotivos(codigos), codigos };
  });

  return { registrado: true, problemas: [], advertencias, datos: resultado.datos, documento, activo, motivos, motivosPausa: codigos };
});

/**
 * El documento de configuración donde vive el QR de un comercio. Lo decide el
 * registro (`documentoDeCobro(modulosDeFicha(...))`): sin `cobros`, `null`;
 * con `pedidos`, `venta` (gana); con `agenda`, `agendamiento`. Desde
 * H2b-cierre SOLO manda la lista `modulos`: una ficha sin ella da `null`
 * (falla cerrado, como las reglas), aunque `flujos` o `vertical` digan otra
 * cosa; `modulos:[]` también da `null`.
 * Probado en `pruebas/modulos/cobros/documento-que-cobra.test.ts`.
 */
export function documentoQueCobra(
  ficha: { get(campo: string): unknown },
): 'venta' | 'agendamiento' | null {
  return documentoDeCobro(modulosDeFicha({
    modulos: ficha.get('modulos'),
    flujos: ficha.get('flujos'),
    vertical: ficha.get('vertical'),
  }));
}

// ---------------------------------------------------------------------------
// LA IMAGEN — la pide WhatsApp, no una persona
// ---------------------------------------------------------------------------

/**
 * Devuelve el PNG del QR de un comercio.
 *
 * ES PÚBLICA A PROPÓSITO: los servidores de Meta tienen que poder descargarla
 * para reenviarla al cliente, y no traen ninguna credencial nuestra. Lo que la
 * protege es que la dirección lleva una ficha al azar de 128 bits, y que lo que
 * hay del otro lado es el mismo QR que el comercio le muestra en el mostrador a
 * cualquiera que entra. No hay nada que filtrar que el comercio no publique.
 *
 * Se sirve por ficha y no por identificador de comercio para que nadie pueda
 * recorrer la cartera de clientes probando nombres.
 */
export const imagenDeCobro = onRequest(
  { region: REGION, cors: false, maxInstances: 10 },
  async (peticion, respuesta) => {
    const ficha = String(peticion.query['f'] ?? '').trim();
    if (!/^[0-9a-f]{32}$/.test(ficha)) { respuesta.status(404).send('no encontrado'); return; }

    const encontrados = await db().collectionGroup('config')
      .where('cobroReal.ficha', '==', ficha).limit(1).get();
    const cobro = encontrados.docs[0]?.get('cobroReal') as
      { cargaUtil?: string; activo?: boolean; cuentas?: string[]; venceEl?: string } | undefined;
    if (!cobro?.cargaUtil || cobro.activo !== true) {
      respuesta.status(404).send('no encontrado'); return;
    }

    // UN QR VENCIDO NO SE SIRVE (23/09/2026).
    //
    // `registrarQrDeCobro` rechaza registrar uno vencido y `activar-cobro-real`
    // se niega a encenderlo, pero ninguno de los dos mira lo que pasa DESPUÉS:
    // un QR encendido en junio con vencimiento en septiembre seguía sirviéndose
    // en octubre, y el modo de fallo era el peor de todos —el cliente escanea,
    // el banco rechaza, y el negocio se entera por un reclamo—. Con esto la
    // imagen deja de existir el día que el código deja de valer.
    //
    // 404 y no 409: para Meta es lo mismo —no hay imagen que descargar— y el
    // flujo ya sabe qué hacer con un QR que no salió (avisa a una persona, no
    // deja al cliente esperando). Sin fecha guardada no se bloquea nada: los
    // registros anteriores a que el campo existiera no se rompen.
    const vence = finDelDiaBoliviano(String(cobro.venceEl ?? ''));
    if (vence !== null && vence <= Date.now()) {
      respuesta.status(404).send('no encontrado'); return;
    }

    // Se vuelve a validar antes de dibujar. Es redundante —se validó al
    // registrarlo— y va igual: es la última compuerta antes de que una persona
    // le transfiera dinero a alguien, y el costo es de microsegundos.
    //
    // PERO SE VALIDA CON LO QUE YA SE SABE, no con menos (19/09/2026). Un QR
    // CIFRADO no se puede leer por dentro: al registrarlo, el comercio declara
    // el número de cuenta y confirma que se puede usar muchas veces y que no
    // tiene importe fijo, y eso quedó guardado. Acá no hay quién vuelva a
    // declararlo, así que revalidar sin esos datos daba SIEMPRE inválido: la
    // imagen respondía 409, Meta no podía descargarla y el cliente no recibía
    // ningún QR, sin un solo error a la vista. Lo que se comprueba acá es que
    // el CÓDIGO siga siendo el que se guardó, no que el comercio vuelva a
    // declarar lo que ya declaró.
    const comoSeRegistro = {
      aceptaMontoFijo: true,
      confirmaReutilizable: true,
      confirmaMontoAbierto: true,
      cuentaDeclarada: (cobro.cuentas ?? [])[0] ?? '',
    };
    if (!validarQrSimple(cobro.cargaUtil, comoSeRegistro).valido) {
      respuesta.status(409).send('el codigo guardado ya no es valido'); return;
    }

    const png = dibujarQr(cobro.cargaUtil);
    respuesta.set('Content-Type', 'image/png');
    respuesta.set('Cache-Control', 'public, max-age=300');
    respuesta.set('X-Content-Type-Options', 'nosniff');
    respuesta.status(200).send(png);
  },
);
