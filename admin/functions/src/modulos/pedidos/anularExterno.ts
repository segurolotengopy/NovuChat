/**
 * =============================================================================
 * ANULAR UN PEDIDO DE CATÁLOGO EXTERNO — `anularPedidoExterno` (NovuTienda)
 * =============================================================================
 *
 * Una callable del módulo Pedidos. Solo el ADMINISTRADOR del comercio (decisión D5: deshace una venta y no tiene
 * vuelta atrás) anula un pedido externo ya `confirmado`: el servidor llama FIRMADO a NovuTienda para que devuelva
 * el stock y, solo con un 200, el pedido pasa a `anulado`.
 *
 * CONTRATO NovuTienda v1:
 *   POST {baseUrl}/api/novuchat/v1/pedidos/anular
 *   cuerpo EXACTO {"pedidoId":…, "anuladoEn":…, "tenantId":…}  (`anuladoEn` ISO 8601 UTC con Z)
 *   Misma firma, mismo secreto y mismos reintentos (solo 429/503) que confirmar. Idempotente por `pedidoId`:
 *   200 también si ya estaba anulado. 400 (incluido `tenant-distinto`), 401, 405: no se reintentan.
 *   409 con `error`: `pedido-no-encontrado`, o serie / producto borrado.
 *
 * LO QUE ESTA FUNCIÓN GARANTIZA, y cada línea tiene una prueba que la niega
 * (`pruebas/modulos/pedidos/anular-externo.test.ts`):
 *  - Entrada `{tenantId, pedidoId}` y ninguna otra clave. Rol: `esAdminDe` de ESE comercio (el operador, el soporte y un
 *    comercio ajeno no). Se vuelve a leer la cuenta, el comercio debe estar activo, con el módulo Pedidos y con el
 *    catálogo externo.
 *  - Estados: `confirmado` -> `anulando` (transacción, ANTES de llamar) -> `anulado` (solo tras un 200). Cualquier otro
 *    resultado devuelve a `confirmado`, y solo si el reclamo es propio. Un `anulando` de más de 2 minutos se puede
 *    retomar (la Function murió a medias). Dos anulaciones simultáneas hacen UNA sola llamada. `anulado` responde
 *    `{yaAnulado:true}` sin llamar. `recibido`, `cancelado`, `reemplazado`, `confirmando` y todo pedido no externo se rechazan.
 *  - `anuladoEn` guardado es EXACTAMENTE el instante enviado.
 *  - El `tenantId` del cuerpo es `tenantTienda` del mapa del secreto o, si falta, el de NovuChat. No hay secreto nuevo.
 *  - Nunca se copia el texto de NovuTienda; los logs llevan solo códigos y estados HTTP (ni URL, ni cuerpo).
 *
 * Mensajes de WhatsApp por conversación: 0. Escrituras por anulación: dos transacciones sobre el pedido.
 */
import { logger } from 'firebase-functions';
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https';
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { ID_COMERCIO } from '../../core/conversacion/acceso.js';
import { esAdminDe, exigirAutenticado } from '../../core/seguridad/autorizacion.js';
import { type RolVerificado } from '../../core/seguridad/vigencia.js';
import { tieneModulo, type FichaConCapacidades } from '../../registro.js';
import { configExternaDe } from './pedidoDelQr.js';
import {
  CONFIRMANDO_MAXIMO_MS, dependenciasReales, destinoDeNovuTienda, estadoDelPedido,
  idDePedidoParaNovuTienda, llamarANovuTienda, opcionesDeConfirmar, type DependenciasDeConfirmacion, type DestinoNovuTienda,
} from './confirmarExterno.js';

/** Un `anulando` más viejo que esto se da por abandonado y se puede retomar (el mismo plazo que `confirmando`). */
export const ANULANDO_MAXIMO_MS = CONFIRMANDO_MAXIMO_MS;

export const MENSAJES_DE_ANULAR = {
  noAutorizado: 'No tiene permiso para anular pedidos de este negocio.',
  invalido: 'La solicitud no es válida.',
  noExiste: 'El pedido no existe.',
  noElegible: 'Este pedido no se puede anular.',
  noConfigurado: 'La anulación con NovuTienda no está configurada para este negocio.',
  noDisponible: 'No se pudo completar la anulación. Intente de nuevo en unos minutos.',
  enCurso: 'Este pedido ya se está anulando. Espere unos segundos.',
  sinConfirmacion: 'NovuTienda no tiene registrada la confirmación de este pedido. Avise a NovuChat.',
  noPudoDevolver: 'NovuTienda no pudo devolver el stock de este pedido (un producto o una serie ya no está). Avise a NovuChat.',
  rechazado: 'NovuTienda rechazó la anulación. Avise a NovuChat.',
} as const;

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const milisegundosDe = (v: unknown): number | null =>
  typeof v === 'object' && v !== null && typeof (v as { toMillis?: unknown }).toMillis === 'function' ? (v as { toMillis(): number }).toMillis() : null;

/** El cuerpo EXACTO del contrato; `anuladoEn` es ISO 8601 UTC con Z. */
export interface CuerpoDeAnulacion { pedidoId: string; anuladoEn: string; tenantId: string }
export function armarCuerpoDeAnulacion(pedidoId: string, ahoraMs: number, tenantDeLaTienda: string): CuerpoDeAnulacion | null {
  if (!idDePedidoParaNovuTienda(pedidoId) || !idDePedidoParaNovuTienda(tenantDeLaTienda)) return null;
  return { pedidoId, anuladoEn: new Date(ahoraMs).toISOString(), tenantId: tenantDeLaTienda };
}

function registrar(codigo: string, extra: { estado?: number } = {}): void {
  // Solo códigos y estados HTTP: jamás cuerpo, URL, secreto, comercio ni teléfono.
  logger.warn('anularPedidoExterno', { codigo, ...(extra.estado !== undefined ? { estado: extra.estado } : {}) });
}
const rechazo = (codigo: ConstructorParameters<typeof HttpsError>[0], mensaje: string, motivo: string, extra?: { estado?: number }): HttpsError => {
  registrar(motivo, extra);
  return new HttpsError(codigo, mensaje);
};

/** ¿El 409 es «pedido-no-encontrado»? Cualquier otra forma (o un cuerpo ilegible) es el otro 409. */
export function esPedidoNoEncontrado(crudo: string): boolean {
  try {
    const r: unknown = JSON.parse(crudo.slice(0, 16 * 1024));
    return esObjeto(r) && r['error'] === 'pedido-no-encontrado';
  } catch { return false; }
}

export interface RespuestaDeAnulacion { pedidoId: string; estado: 'anulado'; yaAnulado: boolean }

interface Reclamo { cuerpo: CuerpoDeAnulacion; instanteMs: number; destino: DestinoNovuTienda }
type ResultadoDeReclamo = { ya: true } | ({ ya: false } & Reclamo);

export async function atenderAnulacion(p: CallableRequest, d: DependenciasDeConfirmacion): Promise<RespuestaDeAnulacion> {
  // 1. Quién: sesión, forma de la entrada y rol de administrador DE ESE comercio (el operador y el soporte no cuentan).
  const uid = exigirAutenticado(p);
  const datos = p.data;
  if (!esObjeto(datos) || Object.keys(datos).some((k) => k !== 'tenantId' && k !== 'pedidoId')
    || typeof datos['tenantId'] !== 'string' || !ID_COMERCIO.test(datos['tenantId']) || !idDePedidoParaNovuTienda(datos['pedidoId'])) {
    throw rechazo('invalid-argument', MENSAJES_DE_ANULAR.invalido, 'entrada_invalida');
  }
  const tenantId = datos['tenantId'];
  const pedidoId = datos['pedidoId'];
  if (!esAdminDe(p, tenantId)) throw rechazo('permission-denied', MENSAJES_DE_ANULAR.noAutorizado, 'sin_rol_de_administrador');

  // 2. El token no basta: la cuenta sigue habilitada con el rol y la sesión es posterior a la última revocación.
  const authTime = p.auth?.token?.['auth_time'];
  let vigente: boolean;
  try {
    vigente = await d.cuentaVigente(uid, typeof authTime === 'number' ? authTime : Number.NaN, 'admin' as RolVerificado, tenantId);
  } catch {
    throw rechazo('unavailable', MENSAJES_DE_ANULAR.noDisponible, 'cuenta_no_verificable');
  }
  if (!vigente) throw rechazo('permission-denied', MENSAJES_DE_ANULAR.noAutorizado, 'cuenta_no_vigente');

  const destinoDeEsteComercio = (): DestinoNovuTienda => {
    let secreto: string;
    try { secreto = d.leerSecreto(); } catch { throw rechazo('failed-precondition', MENSAJES_DE_ANULAR.noConfigurado, 'secreto_ausente'); }
    const destino = destinoDeNovuTienda(secreto, tenantId);
    if (!destino) throw rechazo('failed-precondition', MENSAJES_DE_ANULAR.noConfigurado, 'destino_invalido');
    return destino;
  };

  // 3. El reclamo: en UNA transacción `confirmado` pasa a `anulando` (o se retoma un `anulando` viejo).
  const db: Firestore = d.db();
  const refPedido = db.doc(`tenants/${tenantId}/pedidos/${pedidoId}`);
  let reclamo: ResultadoDeReclamo;
  try {
    reclamo = await db.runTransaction(async (tx): Promise<ResultadoDeReclamo> => {
      const [ficha, config, snap] = await Promise.all([
        tx.get(db.doc(`tenants/${tenantId}`)), tx.get(db.doc(`tenants/${tenantId}/config/pedidos`)), tx.get(refPedido),
      ]);
      if (!ficha.exists || ficha.get('estado') !== 'activo' || !tieneModulo(ficha.data() as FichaConCapacidades, 'pedidos')) {
        throw rechazo('permission-denied', MENSAJES_DE_ANULAR.noAutorizado, 'comercio_no_habilitado');
      }
      if (configExternaDe(config.exists ? config.data() : undefined) === null) {
        throw rechazo('failed-precondition', MENSAJES_DE_ANULAR.noElegible, 'sin_catalogo_externo');
      }
      if (!snap.exists) throw rechazo('not-found', MENSAJES_DE_ANULAR.noExiste, 'pedido_inexistente');
      const pedido = snap.data() as Record<string, unknown>;
      if (pedido['catalogo'] !== 'externo') throw rechazo('failed-precondition', MENSAJES_DE_ANULAR.noElegible, 'pedido_no_externo');
      const ahora = d.ahora();
      const estado = estadoDelPedido(pedido['estado']);
      if (estado === 'anulado') return { ya: true };
      if (estado === 'anulando') {
        const desde = milisegundosDe(pedido['anulandoEn']);
        if (desde !== null && ahora - desde <= ANULANDO_MAXIMO_MS) throw rechazo('failed-precondition', MENSAJES_DE_ANULAR.enCurso, 'ya_se_esta_anulando');
      } else if (estado !== 'confirmado') {
        throw rechazo('failed-precondition', MENSAJES_DE_ANULAR.noElegible, 'estado_no_anulable');
      }
      const destino = destinoDeEsteComercio();
      const cuerpo = armarCuerpoDeAnulacion(pedidoId, ahora, destino.tenantTienda ?? tenantId);
      if (!cuerpo) throw rechazo('failed-precondition', MENSAJES_DE_ANULAR.noElegible, 'pedido_fuera_de_contrato');
      // El instante que se ENVÍA es el que se guarda: se toma del propio cuerpo.
      const instanteMs = Date.parse(cuerpo.anuladoEn);
      tx.update(refPedido, { estado: 'anulando', anulandoEn: Timestamp.fromMillis(instanteMs), anulandoPor: uid });
      return { ya: false, cuerpo, instanteMs, destino };
    });
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    throw rechazo('unavailable', MENSAJES_DE_ANULAR.noDisponible, 'lectura_fallida');
  }
  if (reclamo.ya) return { pedidoId, estado: 'anulado', yaAnulado: true };
  const { cuerpo, instanteMs, destino } = reclamo;

  // 4. Desde acá el pedido está `anulando`: TODO camino que no termine en 200 lo devuelve a `confirmado`, solo si el reclamo es propio.
  const devolver = async (): Promise<void> => {
    try {
      await db.runTransaction(async (tx) => {
        const s = await tx.get(refPedido);
        if (!s.exists || s.get('estado') !== 'anulando' || s.get('anulandoPor') !== uid || milisegundosDe(s.get('anulandoEn')) !== instanteMs) return;
        tx.update(refPedido, { estado: 'confirmado', anulandoEn: FieldValue.delete(), anulandoPor: FieldValue.delete() });
      });
    } catch {
      // Si ni esto se pudo, el pedido queda `anulando` y se puede retomar pasados ANULANDO_MAXIMO_MS.
      registrar('no_se_pudo_devolver_a_confirmado');
    }
  };

  let fallo: HttpsError | null = null;
  try {
    const r = await llamarANovuTienda({ ...destino, url: destino.urlAnular }, JSON.stringify(cuerpo), d);
    if (r.tipo === 'conflicto') {
      if (esPedidoNoEncontrado(r.crudo)) fallo = rechazo('failed-precondition', MENSAJES_DE_ANULAR.sinConfirmacion, 'pedido_no_encontrado_en_la_tienda', { estado: 409 });
      else fallo = rechazo('failed-precondition', MENSAJES_DE_ANULAR.noPudoDevolver, 'no_pudo_devolver_el_stock', { estado: 409 });
    } else if (r.tipo === 'rechazado') fallo = rechazo('internal', MENSAJES_DE_ANULAR.rechazado, 'novutienda_rechazo', { estado: r.estado });
    else if (r.tipo === 'agotado') fallo = rechazo('unavailable', MENSAJES_DE_ANULAR.noDisponible, 'novutienda_no_disponible', { estado: r.estado });
    else if (r.tipo === 'red') fallo = rechazo('unavailable', MENSAJES_DE_ANULAR.noDisponible, 'novutienda_sin_respuesta');
  } catch {
    fallo = rechazo('unavailable', MENSAJES_DE_ANULAR.noDisponible, 'error_no_previsto_en_la_llamada');
  }
  if (fallo) {
    await devolver();
    throw fallo;
  }

  // 5. NovuTienda aceptó (200): `anulando` pasa a `anulado` con EXACTAMENTE el instante enviado.
  try {
    await db.runTransaction(async (tx) => {
      const s = await tx.get(refPedido);
      if (!s.exists) throw rechazo('not-found', MENSAJES_DE_ANULAR.noExiste, 'pedido_borrado_tras_el_200');
      const estado = estadoDelPedido(s.get('estado'));
      if (estado === 'anulado') return;
      if (estado !== 'anulando' && estado !== 'confirmado') throw rechazo('failed-precondition', MENSAJES_DE_ANULAR.noElegible, 'estado_cambio_durante_la_llamada');
      tx.update(refPedido, {
        estado: 'anulado', anuladoEn: Timestamp.fromMillis(instanteMs), anuladoPor: uid,
        anulandoEn: FieldValue.delete(), anulandoPor: FieldValue.delete(),
      });
    });
  } catch (e) {
    // Con la escritura caída el pedido queda `anulando`: se puede volver a pulsar pasados 2 min. NovuTienda es idempotente.
    if (e instanceof HttpsError) throw e;
    throw rechazo('unavailable', MENSAJES_DE_ANULAR.noDisponible, 'escritura_fallida');
  }
  return { pedidoId, estado: 'anulado', yaAnulado: false };
}

export function crearAnularPedidoExterno(d: DependenciasDeConfirmacion) {
  // Las mismas opciones de despliegue que confirmar: App Check en producción, el secreto único y `maxInstances 3`.
  return onCall(opcionesDeConfirmar(process.env), async (p: CallableRequest) => {
    try {
      return await atenderAnulacion(p, d);
    } catch (e) {
      if (e instanceof HttpsError) throw e;
      registrar('error_no_previsto');
      throw new HttpsError('unavailable', MENSAJES_DE_ANULAR.noDisponible);
    }
  });
}

export const anularPedidoExterno = crearAnularPedidoExterno({ ...dependenciasReales() });
