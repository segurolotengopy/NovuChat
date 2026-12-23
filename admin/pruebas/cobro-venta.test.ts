/**
 * COBRO REAL DE UNA VENTA, DE PUNTA A PUNTA: las Functions contra el emulador.
 *
 * LA DIFERENCIA QUE ESTA SUITE DEFIENDE, y es una sola: en una reserva el
 * importe esperado se LEE de la configuración (`senaImporte`, fijo); en una
 * venta se FIJA cuando sale el QR, porque el total cambia con cada pedido. Todo
 * lo demás —quién coteja, qué se guarda, qué se responde y qué no se dice
 * nunca— es idéntico al de la seña, y tiene que seguir siéndolo.
 *
 * Lo que se prueba, en el orden en que pasa de verdad:
 *
 *  1. `configuracionFlujo` le da al flujo de venta el estado del cobro: en qué
 *     modo está el comercio y si hay un QR esperando el comprobante de ESTE
 *     teléfono. Sale en los DOS modos, real y simulado: la compuerta del
 *     comprobante tiene que funcionar también en la demostración.
 *  2. La ingesta con `evento: 'qr_enviado'` guarda el TOTAL en la solicitud,
 *     en la misma transacción que cuenta el mensaje.
 *  3. `cotejarComprobante` compara contra ese total y no contra ninguna
 *     configuración; escribe `cierres/venta_…`; y cuando el pedido vino del
 *     carrito web, manda el total que calculó el SERVIDOR.
 *  4. Los casos que NO cotejan: sin total, con el QR caducado, sin pendiente.
 *  5. `imagenDeCobro` deja de servir un QR vencido.
 *
 * NINGUNA FRASE AFIRMA UN PAGO (prohibición 3): se comprueba con una expresión
 * regular sobre cada texto que sale del servidor.
 */
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { modulosDeFlujos } from '../functions/src/registro.ts';
const PROYECTO = 'demo-novuchat-pruebas';
process.env['FIRESTORE_EMULATOR_HOST'] = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = PROYECTO;
// Alias reservado que ninguna otra suite usa. Valor de prueba, no un secreto.
const TOKEN = 'valor-de-prueba-del-cobro-de-venta';
process.env['INGESTA_CLIENTE18'] = TOKEN;

const { initializeApp, getApps } = await import('firebase-admin/app');
if (!getApps().some((a) => a.name === '[DEFAULT]')) initializeApp({ projectId: PROYECTO });
const { getFirestore, Timestamp } = await import('firebase-admin/firestore');
const db = getFirestore();
const { ingesta, configuracionFlujo } = await import('../functions/src/ingesta.ts');
const { cotejarComprobante } = await import('../functions/src/modulos/agenda/sena.ts');
const { registrarCierre } = await import('../functions/src/ganchos.ts');
const { imagenDeCobro, registrarQrDeCobro } = await import('../functions/src/modulos/cobros/cobro.ts');
const qrSimpleMod = await import('../functions/src/modulos/cobros/qrSimple.ts');
const {
  MINUTOS_QR_VENTA, cobroParaElFlujo, detalleDeLaVenta, esperadoDeLaVenta,
  idDeCierreDeVenta, qrDeVentaVencido, totalUtilizable,
} = await import('../functions/src/modulos/cobros/cobroVenta.ts');

/** Lo que la prohibición 3 no deja decir, en ninguna forma. */
const AFIRMA_PAGO = /acreditad|verificad|recibimos|pago confirmado/i;

const T = 'cobro-tienda';
const NUMERO = '1000000098';
// Los teléfonos de prueba llevan SEIS CEROS seguidos, que es lo que el saneo
// del repositorio público exige para distinguir un número inventado de uno real
// (`CONVENCIONES-REPO-PUBLICO.md`). El comercio es otro que el de la seña, así
// que los mismos números no se cruzan con los de `sena-servidor.test.ts`.
const TEL_1 = '59170000001';   // el camino feliz, con el total del asistente
const TEL_2 = '59170000002';   // el pedido del carrito web: manda el total del servidor
const TEL_3 = '59170000003';   // QR enviado SIN total
const TEL_4 = '59170000004';   // QR caducado por reloj
const TEL_5 = '59170000005';   // sin ningún QR pendiente
const TEL_6 = '59170000006';   // cobro SIMULADO: el cierre del flujo cierra la solicitud
const MES = new Date().toISOString().slice(0, 7);

// El mismo QR Simple de `qr.test.ts`: reutilizable, de monto abierto, a nombre
// de PEREZ GOMEZ JUAN CARLOS, con la cuenta 1000000890 adentro.
const QR_BUENO = '00020101021126340016com.bcb.qrsimple011010000008905204581253030685802BO5923PEREZ GOMEZ JUAN CARLOS6006LA PAZ63048176';
const TITULAR = 'Juan Carlos Pérez Gómez';
const CUENTA = '1000000890';
const VENCE_EL = `${new Date().getUTCFullYear() + 1}-06-30`;

interface Respuesta { codigo: number; cuerpo: unknown }

async function llamar(fn: unknown, cuerpo: Record<string, unknown>): Promise<Respuesta> {
  const cabeceras: Record<string, string> = {
    'x-novuchat-numero': NUMERO, authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json',
  };
  const leer = (n: string) => cabeceras[n.toLowerCase()];
  const peticion = {
    method: 'POST', body: cuerpo, rawBody: Buffer.from(JSON.stringify(cuerpo)),
    headers: cabeceras, get: leer, header: leer,
  };
  const r: Respuesta = { codigo: 0, cuerpo: null };
  const respuesta = {
    status(c: number) { r.codigo = c; return respuesta; },
    send(b: unknown) { r.cuerpo = b; return respuesta; },
    json(b: unknown) { r.cuerpo = b; return respuesta; },
    setHeader() { return respuesta; }, getHeader() { return undefined; },
    set() { return respuesta; }, on() { return respuesta; }, end() { return respuesta; },
  };
  await (fn as (q: unknown, s: unknown) => Promise<void>)(peticion, respuesta);
  return r;
}

/** Fecha y hora de un instante como las imprime un banco boliviano (UTC−4). */
function enLaPaz(ms: number): { fecha: string; hora: string } {
  const d = new Date(ms - 4 * 3_600_000);
  const dos = (n: number) => String(n).padStart(2, '0');
  return {
    fecha: `${dos(d.getUTCDate())}/${dos(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`,
    hora: `${dos(d.getUTCHours())}:${dos(d.getUTCMinutes())}`,
  };
}

const conversacion = async (tel: string) => (await db.doc(`tenants/${T}/conversaciones/wa_${tel}`).get()).data() ?? {};
const metricas = async () => (await db.doc(`tenants/${T}/metricas/${MES}`).get()).data() ?? {};
const cierre = async (id: string) => (await db.doc(`tenants/${T}/cierres/${id}`).get()).data();
const privado = async (id: string) => (await db.doc(`tenants/${T}/cierres/${id}/privado/datos`).get()).data();

const qrEnviado = (tel: string, referencia: string, monto?: number) => llamar(ingesta, {
  telefono: tel, direccion: 'saliente', tipo: 'image', texto: 'Tu pedido: 597 Bs. Escaneá el QR',
  evento: 'qr_enviado', referencia, ...(monto === undefined ? {} : { monto }),
});
const comprobante = (tel: string, leido: Record<string, unknown>, legible = true, idMeta = 'wamid.c1') =>
  llamar(cotejarComprobante, { telefono: tel, legible, leido, idMeta });

const leidoDe = (monto: string, ms = Date.now()) => ({
  monto, cuentaDestino: CUENTA, nombreCuenta: 'PEREZ GOMEZ JUAN CARLOS', banco: 'BNB', ...enLaPaz(ms),
});

beforeAll(async () => {
  for (const c of ['auditoria', 'bitacora', 'conversaciones', 'cierres', 'pedidos']) {
    for (const d of (await db.collection(`tenants/${T}/${c}`).get()).docs) {
      for (const p of (await d.ref.collection('privado').get()).docs) await p.ref.delete();
      await d.ref.delete();
    }
  }
  for (const d of ['config/venta', `metricas/${MES}`]) await db.doc(`tenants/${T}/${d}`).delete();
  await db.doc(`rutasWhatsApp/${NUMERO}`).set({
    tenantId: T, flujo: 'venta', aliasSecreto: 'cliente18', estado: 'activo',
  });
  await db.doc(`tenants/${T}`).set({ nombre: 'Tienda', estado: 'activo', flujos: ['venta'], modulos: modulosDeFlujos(['venta'] as never[]) });
  await db.doc(`tenants/${T}/miembros/u-admin`).set({ correo: 'admin@cobro-tienda.ejemplo.com', rol: 'admin', estado: 'activo' });
  await db.doc(`tenants/${T}/cuenta/estado`).set({ plan: 'impulso', estadoPago: 'al_dia' });
  await db.doc(`tenants/${T}/config/negocio`).set({
    nombreNegocio: 'Tienda', zonaHoraria: 'America/La_Paz', moneda: 'BOB',
  });
  await db.doc(`tenants/${T}/config/venta`).set({ costoDelivery: 7, mediaIdQr: '1000000000000001' });
}, 120_000);

// ===========================================================================

describe('1. Las decisiones puras: el total manda, y el pendiente caduca', () => {
  it('un total utilizable es finito, positivo y dentro del techo', () => {
    expect(totalUtilizable(597)).toBe(597);
    expect(totalUtilizable(1234.5)).toBe(1234.5);
    expect(totalUtilizable(1234.567)).toBe(1234.57);
    for (const malo of [0, -1, NaN, Infinity, '597', null, undefined, {}, 2_000_000]) {
      expect(totalUtilizable(malo), String(malo)).toBeNull();
    }
  });

  it('el esperado de una venta lleva el total del pedido, no ninguna configuración', () => {
    const e = esperadoDeLaVenta(597, { nombreCuenta: TITULAR, cuentas: [CUENTA] }, 1000, 2000, 10);
    expect(e).toEqual({
      monto: 597, nombreCuenta: TITULAR, cuentas: [CUENTA],
      qrEnviadoEn: 1000, comprobanteRecibidoEn: 2000, toleranciaMin: 10,
    });
    // Como en la seña: a lo sumo cinco cuentas, y todas como texto.
    expect(esperadoDeLaVenta(1, { cuentas: [1, 2, 3, 4, 5, 6] }, 0, 0, 10).cuentas)
      .toEqual(['1', '2', '3', '4', '5']);
  });

  it('el id del cierre es la MISMA cuenta que `registrarCierre` para una venta', () => {
    // Si las dos no coincidieran, la misma venta se contaría dos veces.
    expect(idDeCierreDeVenta('wamid.ABC-123')).toBe('venta_wamidABC-123');
    expect(idDeCierreDeVenta('x'.repeat(200))).toBe('venta_' + 'x'.repeat(120));
  });

  it('el QR de venta caduca a las 24 h, que es la ventana de la conversación', () => {
    expect(MINUTOS_QR_VENTA).toBe(24 * 60);
    const ahora = 1_700_000_000_000;
    const recien = { etapa: 'qr_enviado', qrEnviadoEn: ahora - 60_000 };
    expect(qrDeVentaVencido(recien, ahora).vencido).toBe(false);
    const viejo = { etapa: 'qr_enviado', qrEnviadoEn: ahora - 25 * 3_600_000 };
    expect(qrDeVentaVencido(viejo, ahora).vencido).toBe(true);
    // Sin etapa `qr_enviado` no hay nada que vencer.
    expect(qrDeVentaVencido({ etapa: 'agendada', qrEnviadoEn: 0 }, ahora).vencido).toBe(false);
    expect(qrDeVentaVencido(null, ahora).vencido).toBe(false);
    // Sin marca de cuándo salió, tampoco: no se inventa un plazo.
    expect(qrDeVentaVencido({ etapa: 'qr_enviado' }, ahora).vencido).toBe(false);
  });

  it('ningún detalle del cierre afirma que el dinero entró', () => {
    for (const r of ['cuadra', 'no_cuadra', 'ilegible'] as const) {
      const t = detalleDeLaVenta(597, 'BOB', r);
      expect(t, r).not.toMatch(AFIRMA_PAGO);
      expect(t, r).toContain('597 Bs');
    }
    expect(detalleDeLaVenta(597, 'BOB', 'cuadra')).toContain('los datos coinciden');
  });

  it('`cobroParaElFlujo` sale en los DOS modos, y solo el real trae QR', () => {
    const url = (f: string) => `https://panel/imagenDeCobro?f=${f}`;
    const apagado = cobroParaElFlujo({ cobroReal: { ficha: 'abc' } }, false, 'BOB', url, null);
    expect(apagado).toMatchObject({ activo: false, qr: null, pendiente: false, monto: null });
    const encendido = cobroParaElFlujo(
      { cobroReal: { ficha: 'abc', nombreCuenta: TITULAR, banco: 'BNB' } }, true, 'BOB', url, null);
    expect(encendido.activo).toBe(true);
    expect(encendido.qr).toEqual({ url: url('abc'), nombreCuenta: TITULAR, banco: 'BNB' });
  });
});

describe('2. configuracionFlujo le da al flujo de venta el estado del cobro', () => {
  it('con el QR apagado: modo SIMULADO, con sus rótulos, y el bloque `cobro` igual', async () => {
    const r = await llamar(configuracionFlujo, { telefono: TEL_1 });
    expect(r.codigo).toBe(200);
    const c = r.cuerpo as Record<string, any>;
    expect(c['cobroReal']).toBeUndefined();
    expect(c['cobroSimulado']).toMatchObject({ mediaIdQr: '1000000000000001' });
    expect(String(c['cobroSimulado'].epigrafe)).toMatch(/SIMULADO/i);
    // El bloque del pendiente sale igual: la compuerta del comprobante tiene
    // que funcionar también en la demostración.
    expect(c['cobro']).toMatchObject({ activo: false, qr: null, pendiente: false, monto: null });
  });

  it('con el QR registrado (cobra al guardar): modo REAL, sin un solo rótulo', async () => {
    const f = registrarQrDeCobro as unknown as { run: (r: unknown) => Promise<Record<string, unknown>> };
    const alta = await f.run({
      data: { tenantId: T, cargaUtil: QR_BUENO, nombreCuenta: TITULAR, banco: 'BNB', venceEl: VENCE_EL,
        confirmaReutilizable: true, confirmaMontoAbierto: true },
      auth: { uid: 'u-admin', token: { nc: { t: { [T]: 'admin' } } } }, rawRequest: {},
    });
    expect(alta['registrado'], JSON.stringify(alta)).toBe(true);
    expect(alta['documento']).toBe('venta');
    // COBRA AL GUARDAR (22/12/2026, opción A): un QR de monto abierto y vigente nace encendido.
    expect(alta['activo']).toBe(true);
    expect(alta['motivos']).toEqual([]);
    expect((await db.doc(`tenants/${T}/config/venta`).get()).get('cobroReal.activo')).toBe(true);
    const r = await llamar(configuracionFlujo, { telefono: TEL_1 });
    const c = r.cuerpo as Record<string, any>;
    expect(c['cobroSimulado']).toBeUndefined();
    expect(c['cobroReal']).toMatchObject({ nombreCuenta: TITULAR, banco: 'BNB', cuentas: [CUENTA] });
    expect(c['cobro'].activo).toBe(true);
    expect(String(c['cobro'].qr.url)).toMatch(/^https:\/\/.+\/imagenDeCobro\?f=[0-9a-f]{32}$/);
    // Y en ninguna parte de la respuesta aparece la carga útil del QR.
    expect(JSON.stringify(r.cuerpo)).not.toContain(QR_BUENO);
  });

  it('un cobro real a medio configurar cae al camino que NO mueve dinero', async () => {
    // Encendido pero sin código: `cobroRealActivo` exige las tres cosas.
    await db.doc(`tenants/${T}/config/venta`).set({ cobroReal: { cargaUtil: '' } }, { merge: true });
    const r = await llamar(configuracionFlujo, { telefono: TEL_1 });
    expect((r.cuerpo as Record<string, any>)['cobroSimulado']).toBeDefined();
    expect((r.cuerpo as Record<string, any>)['cobroReal']).toBeUndefined();
    await db.doc(`tenants/${T}/config/venta`).set({ cobroReal: { cargaUtil: QR_BUENO } }, { merge: true });
  });
});

describe('3. La ingesta guarda el total cuando sale el QR', () => {
  it('`qr_enviado` deja la solicitud con su total, y cuenta el mensaje', async () => {
    const r = await qrEnviado(TEL_1, 'wamid.qr1', 597);
    expect(r.codigo).toBe(200);
    const s = (await conversacion(TEL_1))['solicitud'] as Record<string, unknown>;
    expect(s['etapa']).toBe('qr_enviado');
    expect(s['monto']).toBe(597);
    expect((s['evento'] as Record<string, unknown>)['id']).toBe('wamid.qr1');
    expect((await conversacion(TEL_1))['mensajesTotal']).toBe(1);
  });

  it('un total que no se puede usar NO se guarda como cero', async () => {
    await qrEnviado(TEL_3, 'wamid.qr3');
    expect(((await conversacion(TEL_3))['solicitud'] as Record<string, unknown>)['monto']).toBeNull();
    await llamar(ingesta, { telefono: TEL_3, direccion: 'saliente', tipo: 'image', texto: 'x',
      evento: 'qr_enviado', referencia: 'wamid.qr3b', monto: -5 });
    expect(((await conversacion(TEL_3))['solicitud'] as Record<string, unknown>)['monto']).toBeNull();
  });

  it('y el flujo lo recibe de vuelta en `cobro.pendiente` y `cobro.monto`', async () => {
    const r = await llamar(configuracionFlujo, { telefono: TEL_1 });
    const c = (r.cuerpo as Record<string, any>)['cobro'];
    expect(c.pendiente).toBe(true);
    expect(c.monto).toBe(597);
    expect(c.pedido).toBe('wamid.qr1');
    expect(typeof c.qrEnviadoEn).toBe('string');
    // Y otro teléfono no ve nada: el pendiente es de quien escribió.
    expect((await llamar(configuracionFlujo, { telefono: TEL_5 })).cuerpo as Record<string, any>)
      .toMatchObject({ cobro: { pendiente: false, monto: null } });
  });
});

describe('4. cotejarComprobante compara contra el TOTAL DEL PEDIDO', () => {
  it('CUADRA: el comprobante por el total del pedido, con la cuenta del QR', async () => {
    const r = await comprobante(TEL_1, leidoDe('Bs 597,00'));
    expect(r.codigo).toBe(200);
    expect(r.cuerpo).toMatchObject({ resultado: 'cuadra', diferencias: [], importe: 597, moneda: 'BOB' });
    // El cierre es de tipo venta, con el total y el cotejo adentro.
    const c = await cierre('venta_wamidqr1');
    expect(c).toMatchObject({ tipo: 'venta', referencia: 'wamid.qr1', monto: 597, moneda: 'BOB' });
    expect((c!['cotejo'] as Record<string, unknown>)['resultado']).toBe('cuadra');
    expect((c!['cotejo'] as Record<string, unknown>)['montoLeido']).toBe(597);
    // El teléfono completo vive en el subdocumento privado, no en el cierre.
    expect(JSON.stringify(c)).not.toContain(TEL_1);
    expect((await privado('venta_wamidqr1'))!['telefono']).toBe(TEL_1);
    expect(String((await privado('venta_wamidqr1'))!['detalle'])).not.toMatch(AFIRMA_PAGO);
    // Y la solicitud avanza: la próxima imagen ya no es un comprobante.
    expect(((await conversacion(TEL_1))['solicitud'] as Record<string, unknown>)['etapa']).toBe('agendada');
    expect(await metricas()).toMatchObject({ cobrosCotejados: 1, cierres: 1 });
  });

  it('NO CUADRA si el importe no es el del pedido, y lo dice con los dos números', async () => {
    await qrEnviado(TEL_2, 'wamid.qr2', 350);
    const r = await comprobante(TEL_2, leidoDe('Bs 300,00'), true, 'wamid.c2');
    expect(r.codigo).toBe(200);
    const cuerpo = r.cuerpo as Record<string, any>;
    expect(cuerpo['resultado']).toBe('no_cuadra');
    expect(String(cuerpo['diferencias'][0])).toContain('300');
    expect(String(cuerpo['diferencias'][0])).toContain('350');
    // El pendiente NO avanza: el próximo archivo se vuelve a cotejar.
    expect(((await conversacion(TEL_2))['solicitud'] as Record<string, unknown>)['etapa']).toBe('qr_enviado');
  });

  it('un segundo comprobante reescribe el cotejo y NO cuenta el cierre dos veces', async () => {
    const antes = (await metricas())['cierres'];
    const r = await comprobante(TEL_2, leidoDe('Bs 350,00'), true, 'wamid.c3');
    expect(r.cuerpo).toMatchObject({ resultado: 'cuadra', importe: 350 });
    expect((await metricas())['cierres']).toBe(antes);
    const c = await cierre('venta_wamidqr2');
    expect((c!['cotejo'] as Record<string, unknown>)['idMeta']).toBe('wamid.c3');
    expect((c!['cotejo'] as Record<string, unknown>)['intentos']).toBe(2);
  });

  it('una vez que CUADRÓ, la próxima imagen ya no es un comprobante', async () => {
    // La solicitud avanzó, así que el pendiente se cerró: mandar otra foto no
    // vuelve a cotejar nada ni crea un segundo cierre.
    const r = await comprobante(TEL_2, leidoDe('Bs 350,00'), true, 'wamid.c4');
    expect(r.codigo).toBe(409);
    expect(r.cuerpo).toEqual({ error: 'sin_sena_pendiente' });
  });

  it('EL CARRITO WEB GANA: si hay pedido del servidor, se coteja SU total', async () => {
    // El flujo manda 999 --el modelo se equivocó al dictar el total-- y el
    // pedido del carrito dice 412,50, calculado por el servidor con el envío
    // incluido. El que vale es el del servidor.
    await db.doc(`tenants/${T}/pedidos/cat_prueba1`).set({
      origen: 'catalogo-web', total: 412.5, moneda: 'BOB', estado: 'recibido',
    });
    await qrEnviado(TEL_2, 'cat_prueba1', 999);
    // Con el total que dictó el modelo NO cuadra: ese número no se usa.
    const conElOtro = await comprobante(TEL_2, leidoDe('Bs 999,00'), true, 'wamid.c5');
    expect((conElOtro.cuerpo as Record<string, any>)['resultado']).toBe('no_cuadra');
    expect(String((conElOtro.cuerpo as Record<string, any>)['diferencias'][0])).toContain('412.5');
    // Con el del servidor, sí.
    const r = await comprobante(TEL_2, leidoDe('Bs 412,50'), true, 'wamid.c6');
    expect(r.cuerpo).toMatchObject({ resultado: 'cuadra', importe: 412.5 });
    expect(await cierre('venta_cat_prueba1')).toMatchObject({ monto: 412.5 });
  });
});

describe('5. Lo que NO se coteja, y por qué', () => {
  it('SIN TOTAL no se coteja contra cero: se dice `sin_total` y lo mira una persona', async () => {
    const r = await comprobante(TEL_3, leidoDe('Bs 597,00'), true, 'wamid.c11');
    expect(r.codigo).toBe(409);
    expect(r.cuerpo).toEqual({ error: 'sin_total' });
    // Y no se creó ningún cierre con monto cero.
    expect(await cierre('venta_wamidqr3b')).toBeUndefined();
  });

  it('EL QR CADUCADO no se coteja: se anota vencido, se cuenta, y se pasa a una persona', async () => {
    await qrEnviado(TEL_4, 'wamid.qr4', 100);
    await db.doc(`tenants/${T}/conversaciones/wa_${TEL_4}`).set({
      solicitud: { etapa: 'qr_enviado', monto: 100, cotejos: 0,
        qrEnviadoEn: Timestamp.fromMillis(Date.now() - 25 * 3_600_000),
        evento: { id: 'wamid.qr4', calendario: '' } },
    }, { merge: true });
    const r = await comprobante(TEL_4, leidoDe('Bs 100,00'), true, 'wamid.c12');
    expect(r.codigo).toBe(409);
    expect(((await conversacion(TEL_4))['solicitud'] as Record<string, unknown>)['etapa']).toBe('vencida');
    expect((await metricas())['cobrosVencidos']).toBe(1);
    // Los contadores de la SEÑA no se tocan: son de otro vertical.
    expect((await metricas())['senasVencidas']).toBeUndefined();
  });

  it('SIN QR PENDIENTE una imagen es una imagen: 409 y ningún cierre', async () => {
    const r = await comprobante(TEL_5, leidoDe('Bs 597,00'), true, 'wamid.c13');
    expect(r.codigo).toBe(409);
    expect(r.cuerpo).toEqual({ error: 'sin_sena_pendiente' });
    expect((await db.collection(`tenants/${T}/cierres`).get()).docs
      .some((d) => d.id.includes('c8'))).toBe(false);
  });

  it('ILEGIBLE: se registra el intento, sin afirmar nada', async () => {
    await qrEnviado(TEL_5, 'wamid.qr5', 200);
    const r = await comprobante(TEL_5, {}, false, 'wamid.c14');
    expect(r.codigo).toBe(200);
    expect(r.cuerpo).toMatchObject({ resultado: 'ilegible' });
    expect(String((await privado('venta_wamidqr5'))!['detalle'])).not.toMatch(AFIRMA_PAGO);
    expect(JSON.stringify(r.cuerpo)).not.toMatch(AFIRMA_PAGO);
  });
});

describe('6. La imagen del QR: un código vencido deja de servirse', () => {
  const pedirImagen = async (ficha: string) => {
    const r: { codigo: number; cuerpo: unknown } = { codigo: 0, cuerpo: null };
    const respuesta = {
      status(c: number) { r.codigo = c; return respuesta; },
      send(b: unknown) { r.cuerpo = b; return respuesta; },
      json(b: unknown) { r.cuerpo = b; return respuesta; },
      set() { return respuesta; }, setHeader() { return respuesta; },
      getHeader() { return undefined; }, on() { return respuesta; }, end() { return respuesta; },
    };
    await (imagenDeCobro as unknown as (q: unknown, s: unknown) => Promise<void>)(
      { method: 'GET', query: { f: ficha }, headers: {}, get: () => undefined }, respuesta);
    return r;
  };

  it('con el QR vigente y encendido, devuelve el PNG', async () => {
    await db.doc(`tenants/${T}/config/venta`).set({ cobroReal: { activo: true } }, { merge: true });
    const ficha = String((await db.doc(`tenants/${T}/config/venta`).get()).get('cobroReal.ficha'));
    const r = await pedirImagen(ficha);
    expect(r.codigo).toBe(200);
    expect(Buffer.isBuffer(r.cuerpo)).toBe(true);
    expect((r.cuerpo as Buffer).subarray(1, 4).toString()).toBe('PNG');
  });

  it('VENCIDO: deja de servirse, aunque siga encendido (hallazgo del 23/09)', async () => {
    // `registrarQrDeCobro` rechaza registrar uno vencido y `activar-cobro-real`
    // se niega a encenderlo, pero ninguno de los dos miraba lo que pasa DESPUÉS.
    // Un QR encendido en junio con vencimiento en septiembre se seguía sirviendo
    // en octubre: el cliente escaneaba, el banco rechazaba, y el negocio se
    // enteraba por un reclamo.
    const ficha = String((await db.doc(`tenants/${T}/config/venta`).get()).get('cobroReal.ficha'));
    await db.doc(`tenants/${T}/config/venta`).set({
      cobroReal: { venceEl: '2020-01-01' } }, { merge: true });
    expect((await pedirImagen(ficha)).codigo).toBe(404);
    // Sin fecha guardada no se bloquea nada: los registros viejos no se rompen.
    await db.doc(`tenants/${T}/config/venta`).set({ cobroReal: { venceEl: '' } }, { merge: true });
    expect((await pedirImagen(ficha)).codigo).toBe(200);
    await db.doc(`tenants/${T}/config/venta`).set({ cobroReal: { venceEl: VENCE_EL } }, { merge: true });
  });

  it('una ficha que no existe: 404, sin decir si el comercio existe', async () => {
    expect((await pedirImagen('0'.repeat(32))).codigo).toBe(404);
    expect((await pedirImagen('no-es-una-ficha')).codigo).toBe(404);
  });
});

describe('7. La seña no se rompió: el otro vertical sigue leyendo su importe fijo', () => {
  it('`esperadoDeLaVenta` y `esperadoDeLaSena` producen la misma forma', async () => {
    const { esperadoDeLaSena, MINUTOS_TOLERANCIA_RELOJ } = await import('../functions/src/modulos/agenda/sena.ts');
    const qr = { nombreCuenta: TITULAR, cuentas: [CUENTA] };
    const sena = esperadoDeLaSena(50, qr, 1000, 2000);
    const venta = esperadoDeLaVenta(50, qr, 1000, 2000, MINUTOS_TOLERANCIA_RELOJ);
    expect(venta).toEqual(sena);
  });
});

// ===========================================================================
describe('8. Cobra al guardar (22/12/2026, opción A): solo si pasa las comprobaciones', () => {
  const T_V = 'cobro-guarda-venta';
  const T_A = 'cobro-guarda-agenda';
  const MONTO_CERRADO = '00020101021126340016com.bcb.qrsimple0110100000089053030685406150.005802BO5923PEREZ GOMEZ JUAN CARLOS63047F6B';
  const admin = (t: string) => ({ uid: `u-${t}`, token: { nc: { t: { [t]: 'admin' } } } });
  const registrar = (t: string, extra: Record<string, unknown> = {}, auth: unknown = admin(t)) => {
    const f = registrarQrDeCobro as unknown as { run: (r: unknown) => Promise<Record<string, unknown>> };
    return f.run({
      data: { tenantId: t, cargaUtil: QR_BUENO, nombreCuenta: TITULAR, banco: 'BNB', venceEl: VENCE_EL,
        confirmaReutilizable: true, confirmaMontoAbierto: true, ...extra },
      auth, rawRequest: {},
    });
  };
  const cobroDe = async (t: string, doc: string) =>
    (await db.doc(`tenants/${t}/config/${doc}`).get()).get('cobroReal') as Record<string, any> | undefined;
  const pedirImagen = async (ficha: string) => {
    const r: { codigo: number } = { codigo: 0 };
    const respuesta = {
      status(c: number) { r.codigo = c; return respuesta; }, send() { return respuesta; },
      json() { return respuesta; }, set() { return respuesta; }, setHeader() { return respuesta; },
      getHeader() { return undefined; }, on() { return respuesta; }, end() { return respuesta; },
    };
    await (imagenDeCobro as unknown as (q: unknown, s: unknown) => Promise<void>)(
      { method: 'GET', query: { f: ficha }, headers: {}, get: () => undefined }, respuesta);
    return r.codigo;
  };

  beforeAll(async () => {
    for (const t of [T_V, T_A]) {
      for (const d of (await db.collection(`tenants/${t}/auditoria`).get()).docs) await d.ref.delete();
      for (const d of ['config/venta', 'config/agendamiento']) await db.doc(`tenants/${t}/${d}`).delete();
    }
    await db.doc(`tenants/${T_V}`).set({ nombre: 'V', estado: 'activo', flujos: ['venta'], modulos: modulosDeFlujos(['venta'] as never[]) });
    await db.doc(`tenants/${T_A}`).set({ nombre: 'A', estado: 'activo', flujos: ['agendamiento'], modulos: modulosDeFlujos(['agendamiento'] as never[]) });
    for (const t of [T_V, T_A]) {
      await db.doc(`tenants/${t}/miembros/u-${t}`).set({ correo: `admin@${t}.ejemplo.com`, rol: 'admin', estado: 'activo' });
    }
  });

  it('venta con un QR de monto abierto: cobra, con `activadoEn` y auditoría', async () => {
    const r = await registrar(T_V);
    expect(r).toMatchObject({ registrado: true, activo: true, motivos: [] });
    const c = await cobroDe(T_V, 'venta');
    expect(c?.['activo']).toBe(true);
    expect(c?.['activadoEn']).toBeDefined();
    const aud = (await db.collection(`tenants/${T_V}/auditoria`).where('accion', '==', 'registrar_qr_cobro').get()).docs.map((d) => d.data());
    expect(aud.at(-1)).toMatchObject({ activo: true, motivoPausa: '' });
    // La imagen se sirve apenas queda encendido.
    expect(await pedirImagen(String(c?.['ficha']))).toBe(200);
  });

  it('venta con `montoFijo`: guarda EN PAUSA, dice por qué, y la imagen no se sirve', async () => {
    await db.doc(`tenants/${T_V}/config/venta`).delete();
    const r = await registrar(T_V, { cargaUtil: MONTO_CERRADO, aceptaMontoFijo: true });
    expect(r['registrado'], JSON.stringify(r)).toBe(true);
    expect(r['activo']).toBe(false);
    expect(r['motivosPausa']).toEqual(['montoFijoVenta']);
    expect((r['motivos'] as string[]).join(' ')).toContain('importe fijo grabado');
    const c = await cobroDe(T_V, 'venta');
    expect(c?.['activo']).toBe(false);
    expect(await pedirImagen(String(c?.['ficha']))).toBe(404);
    const aud = (await db.collection(`tenants/${T_V}/auditoria`).where('accion', '==', 'registrar_qr_cobro').get()).docs.map((d) => d.data());
    expect(aud.some((a) => a['activo'] === false && a['motivoPausa'] === 'montoFijoVenta')).toBe(true);
  });

  it('agendamiento sin `senaImporte`: en pausa; con seña cargada y otro guardado: cobra', async () => {
    const r = await registrar(T_A);
    expect(r).toMatchObject({ registrado: true, activo: false });
    expect(r['motivosPausa']).toEqual(['senaSinImporte']);
    expect((r['motivos'] as string[]).join(' ')).toContain('Cargue el importe de la seña en esta pantalla');
    expect((r['motivos'] as string[]).join(' ')).not.toContain('senaImporte');
    expect((await cobroDe(T_A, 'agendamiento'))?.['activo']).toBe(false);
    await db.doc(`tenants/${T_A}/config/agendamiento`).set({ senaImporte: 50 }, { merge: true });
    expect(await registrar(T_A)).toMatchObject({ activo: true, motivos: [] });
    expect((await cobroDe(T_A, 'agendamiento'))?.['activo']).toBe(true);
  });

  it('agendamiento con `montoFijo` distinto de la seña: en pausa', async () => {
    const r = await registrar(T_A, { cargaUtil: MONTO_CERRADO, aceptaMontoFijo: true });
    expect(r['activo']).toBe(false);
    expect(r['motivosPausa']).toEqual(['montoFijoDistinto']);
  });

  it('apagado por NovuChat: guardar otro QR NO lo reenciende', async () => {
    await registrar(T_A);
    expect((await cobroDe(T_A, 'agendamiento'))?.['activo']).toBe(true);
    await db.doc(`tenants/${T_A}/config/agendamiento`).set({
      cobroReal: { activo: false, apagadoEn: Timestamp.fromMillis(Date.now() + 1000) } }, { merge: true });
    const r = await registrar(T_A);
    expect(r['activo']).toBe(false);
    expect(r['motivosPausa']).toEqual(['pausadoPorNovuChat']);
    expect((r['motivos'] as string[]).join(' ')).toContain('NovuChat');
    expect((await cobroDe(T_A, 'agendamiento'))?.['activo']).toBe(false);
  });

  it('QR vencido: no registra y no toca el cobro que había', async () => {
    const antes = await cobroDe(T_V, 'venta');
    const r = await registrar(T_V, { venceEl: '2020-01-01' });
    expect(r['registrado']).toBe(false);
    expect(await cobroDe(T_V, 'venta')).toEqual(antes);
  });

  it('quien no es administrador del negocio: permission-denied', async () => {
    for (const auth of [
      { uid: 'u-op', token: { nc: { t: { [T_V]: 'operador' } } } },
      { uid: 'u-otro', token: { nc: { t: { [T_A]: 'admin' } } } },
    ]) {
      await expect(registrar(T_V, {}, auth)).rejects.toMatchObject({ code: 'permission-denied' });
    }
  });

  it('ningún texto devuelto afirma un pago', async () => {
    const respuestas = [
      await registrar(T_V),
      await registrar(T_V, { cargaUtil: MONTO_CERRADO, aceptaMontoFijo: true }),
      await registrar(T_A, { cargaUtil: MONTO_CERRADO, aceptaMontoFijo: true }),
      await registrar(T_V, { venceEl: '2020-01-01' }),
    ];
    for (const r of respuestas) expect(JSON.stringify(r)).not.toMatch(AFIRMA_PAGO);
  });
});

// ===========================================================================
describe('9. Cobra al guardar: la marca de pausa, la auditoría y los bloqueos del servidor', () => {
  const T9 = 'cobro-guarda-bloqueos';
  const { crc16 } = qrSimpleMod;
  const sinCrc = QR_BUENO.slice(0, -4).replace('1000000890', '1000000891');
  const QR_OTRA_CUENTA = sinCrc + crc16(sinCrc);
  const uid = 'u-admin-9';
  const admin = { uid, token: { nc: { t: { [T9]: 'admin' } } } };
  const registrar = (extra: Record<string, unknown> = {}) => {
    const f = registrarQrDeCobro as unknown as { run: (r: unknown) => Promise<Record<string, unknown>> };
    return f.run({
      data: { tenantId: T9, cargaUtil: QR_BUENO, nombreCuenta: TITULAR, banco: 'BNB', venceEl: VENCE_EL,
        confirmaReutilizable: true, confirmaMontoAbierto: true, ...extra },
      auth: admin, rawRequest: {},
    });
  };
  const ref = db.doc(`tenants/${T9}/config/venta`);
  const cobro = async () => (await ref.get()).get('cobroReal') as Record<string, any> | undefined;
  const ficha = (extra: Record<string, unknown> = {}) => db.doc(`tenants/${T9}`).set({
    nombre: 'Nueve', estado: 'activo', flujos: ['venta'], modulos: modulosDeFlujos(['venta'] as never[]), ...extra });
  const miembro = (extra: Record<string, unknown> = {}) => db.doc(`tenants/${T9}/miembros/${uid}`).set({
    correo: 'admin@nueve.ejemplo.com', rol: 'admin', estado: 'activo', ...extra });

  beforeEach(async () => {
    for (const d of (await db.collection(`tenants/${T9}/auditoria`).get()).docs) await d.ref.delete();
    await ref.delete();
    await ficha(); await miembro();
  });

  it('la marca `pausadoPorNovuChat` pausa aunque no haya `apagadoEn` ni `activadoEn`', async () => {
    await ref.set({ cobroReal: { activo: false, pausadoPorNovuChat: true } });
    const r = await registrar();
    expect(r).toMatchObject({ registrado: true, activo: false, motivosPausa: ['pausadoPorNovuChat'] });
    expect((await cobro())?.['activo']).toBe(false);
    expect((await cobro())?.['motivosPausa']).toEqual(['pausadoPorNovuChat']);
    expect((await cobro())?.['pausadoPorNovuChat']).toBe(true);
  });

  it('`apagadoEn` igual a `activadoEn`, o de un tipo raro: pausa (ante la duda, pausa)', async () => {
    const t = Timestamp.fromMillis(1_700_000_000_000);
    for (const previo of [{ apagadoEn: t, activadoEn: t }, { apagadoEn: 'ayer' }, { apagadoEn: 12345, activadoEn: t }]) {
      await ref.set({ cobroReal: { activo: false, ...previo } });
      // Estos previos no traen `cuentas`: si además alguna vez cobraron (`activadoEn`), se suma
      // `cambioDeCuenta` (ante la duda, cambió). Lo que se afirma aquí es la pausa de NovuChat.
      const r = await registrar();
      expect(r, JSON.stringify(previo)).toMatchObject({ activo: false });
      expect((r as { motivosPausa: string[] }).motivosPausa, JSON.stringify(previo)).toContain('pausadoPorNovuChat');
    }
  });

  it('reanudado por NovuChat (marca en false y `activadoEn` posterior): guardar sigue cobrando', async () => {
    await ref.set({ cobroReal: { activo: true, pausadoPorNovuChat: false, cuentas: ['1000000890'],
      apagadoEn: Timestamp.fromMillis(1_700_000_000_000), activadoEn: Timestamp.fromMillis(1_700_000_100_000) } });
    expect(await registrar()).toMatchObject({ activo: true, motivosPausa: [] });
  });

  it('la auditoría guarda cuentas, sha256, cuentas previas, activo previo y si cambió la cuenta', async () => {
    await registrar();
    await registrar();
    const aud = (await db.collection(`tenants/${T9}/auditoria`).where('accion', '==', 'registrar_qr_cobro').get())
      .docs.map((d) => d.data());
    expect(aud).toHaveLength(2);
    const primera = aud.find((a) => a['activoPrevio'] === false)!;
    expect(primera).toMatchObject({ cuentas: ['1000000890'], cuentasPrevias: [], cambiaCuenta: false, activo: true });
    expect(String(primera['sha256'])).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(aud)).not.toContain(QR_BUENO);
    expect(aud.find((a) => a['activoPrevio'] === true)).toMatchObject({ cuentasPrevias: ['1000000890'], cambiaCuenta: false });
  });

  it('cambiar la cuenta de un cobro ACTIVO lo deja en pausa (cambioDeCuenta) y la imagen no se sirve', async () => {
    await registrar();
    const r = await registrar({ cargaUtil: QR_OTRA_CUENTA });
    expect(r).toMatchObject({ registrado: true, activo: false, motivosPausa: ['cambioDeCuenta'] });
    expect((r['motivos'] as string[]).join(' ')).toContain('NovuChat lo confirma');
    const aud = (await db.collection(`tenants/${T9}/auditoria`).where('cambiaCuenta', '==', true).get()).docs.map((d) => d.data());
    expect(aud).toHaveLength(1);
    expect(aud[0]).toMatchObject({ cuentas: ['1000000891'], cuentasPrevias: ['1000000890'], activoPrevio: true });
  });

  it('la pausa por cambio de cuenta no se levanta guardando otra vez el mismo QR', async () => {
    await registrar();
    await registrar({ cargaUtil: QR_OTRA_CUENTA });
    expect(await registrar({ cargaUtil: QR_OTRA_CUENTA })).toMatchObject({ activo: false, motivosPausa: ['cambioDeCuenta'] });
    expect((await cobro())?.['activo']).toBe(false);
  });

  it('renovar un QR de la MISMA cuenta sigue cobrando', async () => {
    await registrar();
    expect(await registrar()).toMatchObject({ activo: true, motivosPausa: [] });
  });

  it('un cobro que estaba en pausa y cambia de cuenta no suma el motivo `cambioDeCuenta` (no cobraba)', async () => {
    await ref.set({ cobroReal: { activo: false, cuentas: ['1000000890'], cargaUtil: QR_BUENO } });
    const r = await registrar({ cargaUtil: QR_OTRA_CUENTA });
    expect(r['motivosPausa']).toEqual([]);
  });

  it('con `reemplazoQr` oculto y el cobro activo: permission-denied y no se toca nada', async () => {
    await registrar();
    const antes = await cobro();
    await ficha({ consolaOculta: ['reemplazoQr'] });
    await expect(registrar({ cargaUtil: QR_OTRA_CUENTA })).rejects.toMatchObject({ code: 'permission-denied' });
    expect(await cobro()).toEqual(antes);
  });

  it('con `reemplazoQr` oculto: el PRIMER QR y el de un cobro en pausa siguen pudiendo guardarse', async () => {
    await ficha({ consolaOculta: ['reemplazoQr'] });
    expect(await registrar()).toMatchObject({ registrado: true, activo: true });
    await ref.update({ 'cobroReal.activo': false });
    expect(await registrar()).toMatchObject({ registrado: true });
  });

  it('un comercio no operativo (suspendido, de baja o sin ficha de estado): se rechaza y no se escribe', async () => {
    for (const estado of ['suspendido', 'dado_de_baja', '']) {
      await ficha({ estado });
      await expect(registrar(), estado).rejects.toMatchObject({ code: 'failed-precondition' });
      expect((await ref.get()).exists, estado).toBe(false);
    }
  });

  it('una persona que ya no es administradora en la ficha de miembro: permission-denied', async () => {
    for (const cambio of [{ rol: 'oper' }, { estado: 'pendiente_verificacion' }]) {
      await miembro(cambio);
      await expect(registrar(), JSON.stringify(cambio)).rejects.toMatchObject({ code: 'permission-denied' });
    }
    await db.doc(`tenants/${T9}/miembros/${uid}`).delete();
    await expect(registrar()).rejects.toMatchObject({ code: 'permission-denied' });
    expect((await ref.get()).exists).toBe(false);
  });

  it('ningún texto de los motivos nombra campos ni scripts internos, ni afirma un pago', async () => {
    const MONTO = '00020101021126340016com.bcb.qrsimple0110100000089053030685406150.005802BO5923PEREZ GOMEZ JUAN CARLOS63047F6B';
    await registrar();
    const respuestas = [
      await registrar({ cargaUtil: QR_OTRA_CUENTA }),
      await registrar({ cargaUtil: MONTO, aceptaMontoFijo: true }),
    ];
    for (const r of respuestas) {
      const t = (r['motivos'] as string[]).join(' ');
      expect(t.length).toBeGreaterThan(0);
      expect(t).not.toMatch(/senaImporte|cargar-negocio|\.mjs|cobroReal|motivosPausa/);
      expect(t).not.toMatch(AFIRMA_PAGO);
    }
  });
});

// ===========================================================================
describe('Cobro SIMULADO: el cierre de venta cierra el QR pendiente', () => {
  // Prueba con teléfono del 25/09/2026: el cierre se registró, pero la
  // solicitud quedó en `qr_enviado` y `cobro.pendiente` seguía en true 24 h.
  // Cada foto siguiente de ese cliente habría sido otro cierre de venta.
  it('después del cierre, la solicitud queda cerrada y el total se conserva; un reintento no la toca', async () => {
    expect((await qrEnviado(TEL_6, 'wamid.qr6', 597)).codigo).toBe(200);
    expect((await conversacion(TEL_6))['solicitud']).toMatchObject({ etapa: 'qr_enviado', monto: 597 });

    const r = await llamar(registrarCierre, { tipo: 'venta', referencia: 'wamid.pago6', telefono: TEL_6 });
    expect(r.codigo).toBe(200);
    const s = (await conversacion(TEL_6))['solicitud'] as Record<string, unknown>;
    expect(s).toMatchObject({ etapa: 'agendada', monto: 597 });
    expect(cobroParaElFlujo(undefined, false, 'BOB', () => '', s).pendiente).toBe(false);

    // El mismo cierre otra vez (reintento de n8n): no se cuenta ni se mueve nada.
    const antes = (await conversacion(TEL_6))['solicitud'];
    expect((await llamar(registrarCierre, { tipo: 'venta', referencia: 'wamid.pago6', telefono: TEL_6 })).codigo).toBe(200);
    expect((await conversacion(TEL_6))['solicitud']).toEqual(antes);
  });

  it('un cierre de REGISTRO no toca la solicitud: solo cita y venta la cierran', async () => {
    expect((await qrEnviado(TEL_6, 'wamid.qr6b', 300)).codigo).toBe(200);
    await llamar(registrarCierre, { tipo: 'registro', referencia: 'fila-6', telefono: TEL_6 });
    expect((await conversacion(TEL_6))['solicitud']).toMatchObject({ etapa: 'qr_enviado', monto: 300 });
  });
});
