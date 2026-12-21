/**
 * =============================================================================
 * LO QUE COMPARTEN `tomarConversacion` Y `devolverConversacion` (CORE)
 * =============================================================================
 *
 * Las dos callables recorren el mismo camino y solo difieren en la transacción del medio:
 *
 *   1. sesión                      -> `unauthenticated`
 *   2. el rol de la persona en el comercio PEDIDO, del token (`exigirRolDePersona`)
 *   3. la forma del id de conversación (`wa_` y 8 a 15 dígitos) -> `invalid-argument`
 *   4. la ficha: comercio activo y habilitado y, salvo al devolver, con `personaPuedeEscribir === true`
 *      (`exigirComercioHabilitado`); y DESPUÉS EL TOPE por usuario (60 por hora y 300 por día) ->
 *      `resource-exhausted`. La ficha va primero (25/10/2026) para que un rechazo por falta de salida no
 *      escriba NADA (el tope escribe su contador); quien tiene rol en un comercio no habilitado solo
 *      puede forzar lecturas de una ficha.
 *   5. la transacción de la callable (lee la conversación, decide, escribe el turno Y la auditoría)
 *
 * AUDITORÍA FALLA-CERRADA Y ATÓMICA. `conversacion_tomada` / `conversacion_devuelta` se escriben en
 * `tenants/{t}/auditoria` DENTRO de la misma transacción que cambia el turno: o quedan las dos cosas
 * o ninguna. Es más fuerte que el patrón de `verComprobante` (auditar y después devolver): acá lo
 * que se protege es un CAMBIO, y un cambio sin rastro no puede existir. Si la auditoría no se puede
 * escribir, el turno no cambia y la persona recibe `unavailable`. Un cambio que no cambia nada
 * (tomar lo que ya se tiene, devolver lo que ya está devuelto) no escribe ni audita: la repetición
 * es inofensiva y no llena el registro. NO usa la bitácora (`registrar()` se traga los errores).
 * El escritor `auditar` de `central/comunes.ts` no se importa (Core no depende de Central): este
 * archivo escribe el MISMO documento `{accion, uid, en, ...detalle}`. NUNCA el id de conversación
 * entero (lleva el teléfono, y el propietario de NovuChat lee la auditoría sin ventana de soporte):
 * solo `telefono4`, los últimos 4 dígitos.
 *
 * LOS REGISTROS (`logger`): comercio, uid, rol, código, motivo y los ÚLTIMOS 4 DÍGITOS del teléfono.
 * Nunca el teléfono entero, nunca el texto de un error.
 *
 * EL TOPE. `topesDeTurno/{uid}`, global (no por comercio), una transacción como la de
 * `topesDeBusqueda`. Es un freno contra una cuenta que toma y devuelve en bucle (cada cambio escribe
 * la conversación y la auditoría), no un límite comercial: 60 por hora y 300 por día sobran para
 * atender a mano. El cupo se consume ANTES de leer la conversación; un rechazo por permiso, por
 * comercio no habilitado o por id mal formado no cuenta. Las reglas de Firestore niegan esta
 * colección a todos por la negación final (solo la escribe el servidor).
 */
import { HttpsError, type CallableOptions, type CallableRequest } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions';
import { Timestamp, getFirestore, type DocumentReference, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { REGION } from '../region.js';
import { exigirAutenticado } from '../seguridad/autorizacion.js';
import { ID_COMERCIO } from './acceso.js';
import { exigirComercioHabilitado, exigirRolDePersona, type RolDePersona } from './accesoPersona.js';
import {
  ErroresDeTurno, ID_CONVERSACION, UID_DE_PERSONA, leerTurno, type ClaveDeError, type Turno, type Veredicto,
} from './turno.js';

// ---------------------------------------------------------------------------
// OPCIONES DE DESPLIEGUE (App Check por entorno, concurrencia solo fuera de staging)
// ---------------------------------------------------------------------------

/**
 * ¿Se exige App Check? En producción sí (la consola ya lo inicializa y manda el token); en staging
 * no (su build no lleva la clave del sitio) y en el emulador tampoco. Una constante y no una
 * variable de entorno, a propósito: el mismo patrón que `APP_CHECK_DE_BUSQUEDA`.
 */
export const APP_CHECK_DE_TURNO = { produccion: true, staging: false } as const;
/** Concurrencia por instancia fuera de staging (cada llamada espera a Firestore, no calcula). */
export const CONCURRENCIA_DE_TURNO = 10;
export const MAX_INSTANCIAS_DE_TURNO = 5;

/**
 * Las opciones de las callables de turno, en una función pura para probarlas. Región como las
 * demás, hasta 5 instancias y NINGUNA mínima. `concurrency` solo FUERA de staging
 * (`CPU_FRACCIONARIA === 'si'`, menos de 1 vCPU: firebase-tools rechaza una concurrencia mayor que
 * 1). Sin variable de entorno nueva: el CI de producción exige un `.env` exacto.
 */
export function opcionesDeTurno(env: Record<string, string | undefined> = process.env): CallableOptions {
  const staging = env['CPU_FRACCIONARIA'] === 'si';
  const emulador = env['FUNCTIONS_EMULATOR'] === 'true';
  return {
    region: REGION,
    maxInstances: MAX_INSTANCIAS_DE_TURNO,
    ...(staging ? {} : { concurrency: CONCURRENCIA_DE_TURNO }),
    enforceAppCheck: emulador ? false : staging ? APP_CHECK_DE_TURNO.staging : APP_CHECK_DE_TURNO.produccion,
  };
}

// ---------------------------------------------------------------------------
// EL TOPE POR USUARIO
// ---------------------------------------------------------------------------

/** Cambios de turno (tomar o devolver) por hora y por día, por usuario. */
export const TOPE_DE_TURNO_POR_HORA = 60;
export const TOPE_DE_TURNO_POR_DIA = 300;

const numeroValido = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/**
 * Consume un cupo del usuario, en UNA transacción sobre `topesDeTurno/{uid}`: `{hora:'aaaa-mm-ddThh'
 * (La Paz), cambiosHora, dia:'aaaa-mm-dd', cambiosDia, actualizadoEn}`. Devuelve `null` si hay
 * cupo o el motivo (`tope_hora` / `tope_dia`) si ya llegó al tope; en ese caso NO escribe. Un
 * contador ilegible se trata como agotado (falla cerrado) con su propio motivo, `tope_ilegible`.
 */
export async function consumirCupoDeTurno(
  db: Firestore, uid: string, ahoraMs: number,
): Promise<null | 'tope_hora' | 'tope_dia' | 'tope_ilegible'> {
  if (!UID_DE_PERSONA.test(uid)) throw new Error('uid inválido para el tope');
  const sello = new Date(ahoraMs - 4 * 3_600_000).toISOString(); // La Paz, UTC-4 fijo
  const hora = sello.slice(0, 13);
  const dia = sello.slice(0, 10);
  const ref = db.doc(`topesDeTurno/${uid}`);
  return db.runTransaction(async (tx) => {
    const previo = await tx.get(ref);
    const d = previo.exists ? (previo.data() ?? {}) : {};
    const cambiosHora = d['hora'] === hora ? d['cambiosHora'] : 0;
    const cambiosDia = d['dia'] === dia ? d['cambiosDia'] : 0;
    if (!numeroValido(cambiosHora) || !numeroValido(cambiosDia)) return 'tope_ilegible';
    if (cambiosHora >= TOPE_DE_TURNO_POR_HORA) return 'tope_hora';
    if (cambiosDia >= TOPE_DE_TURNO_POR_DIA) return 'tope_dia';
    tx.set(ref, {
      hora, cambiosHora: cambiosHora + 1, dia, cambiosDia: cambiosDia + 1,
      actualizadoEn: Timestamp.fromMillis(ahoraMs),
    });
    return null;
  });
}

// ---------------------------------------------------------------------------
// REGISTROS Y ERRORES
// ---------------------------------------------------------------------------

export type NombreDeCallableDeTurno =
  | 'tomarConversacion' | 'devolverConversacion' | 'enviarComoPersona' | 'bloquearContacto' | 'desbloquearContacto'
  | 'enviarAdjuntoComoPersona' | 'retomarConversacion';

interface DatosDeRegistro {
  tenantId?: unknown; uid?: string; rol?: RolDePersona; conversacionId?: unknown; motivo?: string;
}

/** De un teléfono o un id `wa_<teléfono>`, solo los últimos 4 dígitos (nunca el número entero). */
export function ultimos4(conversacionId: unknown): string | undefined {
  if (typeof conversacionId !== 'string' || !ID_CONVERSACION.test(conversacionId)) return undefined;
  return conversacionId.slice(-4);
}

/**
 * La única forma de registrar: comercio (solo si tiene forma de id), uid (solo si tiene forma de
 * uid), rol, últimos 4 dígitos y un motivo. Nada más.
 */
export function registrar(funcion: NombreDeCallableDeTurno, codigo: string, d: DatosDeRegistro = {}): void {
  const t4 = ultimos4(d.conversacionId);
  const linea = {
    funcion, codigo,
    ...(typeof d.tenantId === 'string' && ID_COMERCIO.test(d.tenantId) ? { tenantId: d.tenantId } : {}),
    ...(d.uid && UID_DE_PERSONA.test(d.uid) ? { uid: d.uid } : {}),
    ...(d.rol ? { rol: d.rol } : {}),
    ...(t4 ? { telefono4: t4 } : {}),
    ...(d.motivo ? { motivo: d.motivo } : {}),
  };
  if (codigo === 'ok') logger.info(funcion, linea);
  else logger.warn(funcion, linea);
}

/** De un error cualquiera, solo su `code` y solo si tiene forma de código. */
export function codigoDe(e: unknown): string {
  const c = (e as { code?: unknown } | null)?.code;
  const s = typeof c === 'string' || typeof c === 'number' ? String(c) : '';
  return /^[A-Za-z0-9_./-]{1,40}$/.test(s) ? s : 'desconocido';
}

/** El `HttpsError` de la lista cerrada; `details` solo para quien tiene la conversación. */
export function errorDeTurno(clave: ClaveDeError, details?: Record<string, unknown>): HttpsError {
  const { code, message } = ErroresDeTurno[clave];
  return new HttpsError(code, message, details);
}

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// ---------------------------------------------------------------------------
// LA SALIDA Y LA AUDITORÍA
// ---------------------------------------------------------------------------

/** Lo que las callables devuelven. `turno` en milisegundos; `null` si la conversación nunca tuvo turno. */
export interface SalidaDeTurno {
  turno: Turno | null;
}

/** La acción de auditoría de cada callable (lista cerrada). */
export type AccionDeTurno =
  | 'conversacion_tomada' | 'conversacion_devuelta' | 'mensaje_persona_creado' | 'bloquear_contacto' | 'desbloquear_contacto'
  | 'adjunto_persona_creado' | 'conversacion_retomada';

export interface ContextoDeTurno {
  db: Firestore;
  tenantId: string;
  conversacionId: string;
  uid: string;
  rol: RolDePersona;
  ahoraMs: number;
  /** `tenants/{t}/conversaciones/{wa_...}`, armada bajo el comercio pedido. */
  ref: DocumentReference;
  /** La ficha del comercio que `atenderTurno` ya leyó (sin lecturas nuevas): de ella sale el plazo `pausaPorPersonaMin`. */
  ficha?: Record<string, unknown>;
}

/**
 * Escribe, DENTRO de la transacción, el documento de auditoría: `{accion, uid, en, rol,
 * telefono4, resultado:'ok', ...detalle}`. El teléfono NUNCA va entero ni dentro del id de
 * conversación: solo `telefono4`, los últimos 4 dígitos. Sin texto de mensajes. Si algo falla
 * acá (la referencia o la escritura) la transacción entera falla y el turno no cambia.
 */
export function auditarEnTransaccion(
  tx: Transaction, c: ContextoDeTurno, accion: AccionDeTurno, detalle: Record<string, string | number | boolean | null> = {},
  opciones: { sinTelefono?: boolean } = {},
): void {
  const ref = c.db.collection(`tenants/${c.tenantId}/auditoria`).doc();
  tx.create(ref, {
    accion, uid: c.uid, en: Timestamp.fromMillis(c.ahoraMs),
    // `sinTelefono` (adjuntos, 11/11/2026): ni los 4 últimos dígitos. El campo no se escribe.
    rol: c.rol, ...(opciones.sinTelefono === true ? {} : { telefono4: ultimos4(c.conversacionId) ?? null }), resultado: 'ok', ...detalle,
  });
}

/**
 * Si el turno guardado dice «persona» pero ya venció (inactividad o ventana), lo PERSISTE ya
 * devuelto (`turnoEfectivo`) y lo audita como `conversacion_devuelta` con el motivo, en la misma
 * transacción (el llamador devuelve el turno efectivo que ya calculó). Sin esto el documento quedaría en «responde una persona» hasta el próximo mensaje
 * del cliente y el oyente de la consola mostraría un estado falso. Si no hay nada vencido, no hace nada.
 */
export function persistirVencimiento(
  tx: Transaction, c: ContextoDeTurno, veredicto: Veredicto, efectivo: Turno | null, guardado: unknown,
): void {
  const lectura = leerTurno(guardado);
  if (efectivo === null || lectura.estado !== 'ok' || lectura.turno.responde !== 'persona') return;
  if (veredicto.motivo !== 'inactividad' && veredicto.motivo !== 'ventana') return;
  escribirDevolucion(tx, {
    db: c.db, tenantId: c.tenantId, ref: c.ref, conversacionId: c.conversacionId,
    actor: { uid: c.uid, rol: c.rol }, ahoraMs: c.ahoraMs,
  }, efectivo, veredicto.motivo);
}

/** Quién escribe la devolución: una persona (callable) o la ingesta (`uid` y `rol` 'ingesta'). */
export interface ContextoDeDevolucion {
  db: Firestore; tenantId: string; ref: DocumentReference; conversacionId: string;
  actor: { uid: string; rol: RolDePersona | 'ingesta' }; ahoraMs: number;
}

/**
 * LA forma de una devolución por vencimiento, compartida por la callable y la ingesta: el turno
 * devuelto y su auditoría `conversacion_devuelta` (`{accion, uid, en, rol, telefono4, resultado,
 * motivo, tomadoPor}`), en la misma transacción. El visor de auditoría no valida `rol`.
 */
export function escribirDevolucion(tx: Transaction, c: ContextoDeDevolucion, efectivo: Turno, motivo: string): void {
  tx.update(c.ref, { turno: turnoAFirestore(efectivo) });
  tx.create(c.db.collection(`tenants/${c.tenantId}/auditoria`).doc(), {
    accion: 'conversacion_devuelta', uid: c.actor.uid, en: Timestamp.fromMillis(c.ahoraMs),
    rol: c.actor.rol, telefono4: ultimos4(c.conversacionId) ?? null, resultado: 'ok',
    motivo, tomadoPor: efectivo.tomadoPor,
  });
}

/** El turno recién tomado por quien llama: igual para «Tomar» y para la toma automática al enviar. */
export function turnoNuevoDePersona(c: ContextoDeTurno): Turno {
  return { responde: 'persona', tomadoPor: c.uid, tomadoEn: c.ahoraMs, actividadPersonaEn: c.ahoraMs };
}

/**
 * Escribe, DENTRO de la transacción, el turno nuevo y la auditoría `conversacion_tomada` (HELPER COMÚN de
 * `tomarConversacion` y de la toma automática de `enviarComoPersona`, tanda 3 de Walisuma, 20/12/2026). `extra` va
 * a la auditoría (`tomadoPorAnterior`, `automatica`). Con `sinTurnoEnDocumento` no escribe el turno (lo escribe el
 * llamador junto con sus otros campos del mismo `update`) y solo audita.
 */
export function escribirTomaEnTransaccion(
  tx: Transaction, c: ContextoDeTurno, nuevo: Turno, previo: string,
  extra: Record<string, string | number | boolean | null> = {}, opciones: { sinTurnoEnDocumento?: boolean } = {},
): void {
  if (opciones.sinTurnoEnDocumento !== true) tx.update(c.ref, { turno: turnoAFirestore(nuevo) });
  auditarEnTransaccion(tx, c, 'conversacion_tomada', { previo, ...extra });
}

/** Un `Turno` (ms) a los campos de Firestore. Los opcionales ausentes no se escriben. */
export function turnoAFirestore(t: Turno): Record<string, unknown> {
  return {
    responde: t.responde, tomadoPor: t.tomadoPor,
    tomadoEn: Timestamp.fromMillis(t.tomadoEn), actividadPersonaEn: Timestamp.fromMillis(t.actividadPersonaEn),
    ...(t.devueltoEn !== undefined ? { devueltoEn: Timestamp.fromMillis(t.devueltoEn) } : {}),
    ...(t.motivoDevolucion !== undefined ? { motivoDevolucion: t.motivoDevolucion } : {}),
    ...(t.retomadoEn !== undefined ? { retomadoEn: Timestamp.fromMillis(t.retomadoEn) } : {}),
  };
}

// ---------------------------------------------------------------------------
// EL CAMINO COMÚN
// ---------------------------------------------------------------------------

/**
 * Recorre los pasos 1 a 4 y entrega el control a `transaccion` (paso 5). Cualquier error que no sea
 * un `HttpsError` nuestro sale como `unavailable`, registrado solo con su `code`.
 */
export async function atenderTurno<S = SalidaDeTurno>(
  funcion: NombreDeCallableDeTurno,
  p: CallableRequest,
  transaccion: (c: ContextoDeTurno) => Promise<S>,
  db: Firestore = getFirestore(),
  ahoraMs: number = Date.now(),
): Promise<S> {
  const datos = esObjeto(p.data) ? p.data : {};
  const tenantId = datos['tenantId'];
  const conversacionId = datos['conversacionId'];
  let uid: string | undefined;
  let rol: RolDePersona | undefined;
  try {
    // 1. Sesión.
    try {
      uid = exigirAutenticado(p);
    } catch (e) {
      registrar(funcion, 'unauthenticated');
      throw e;
    }
    // 2. El rol DE ESTE comercio, del token (sin lecturas).
    try {
      rol = exigirRolDePersona(p, tenantId);
    } catch (e) {
      registrar(funcion, e instanceof HttpsError ? e.code : 'unavailable', { tenantId, uid });
      throw e;
    }
    const t = tenantId as string; // validado por `exigirRolDePersona`
    // 3. La forma del id de conversación; la ruta se ARMA bajo el comercio pedido, el cliente no manda ninguna.
    if (typeof conversacionId !== 'string' || !ID_CONVERSACION.test(conversacionId)) {
      registrar(funcion, 'invalid-argument', { tenantId: t, uid, rol, motivo: 'conversacion' });
      throw errorDeTurno('solicitudInvalida');
    }
    // 4. El comercio: activo, habilitado y —solo al tomar— con la salida publicada (`personaPuedeEscribir`).
    //    Devolver y (des)bloquear no envían nada, así que no la exigen.
    //    VA ANTES DEL TOPE (25/10/2026): un rechazo por falta de salida no debe escribir nada, y el tope escribe
    //    su contador. Costo: quien tiene rol en un comercio no habilitado puede forzar lecturas de UNA ficha.
    let ficha: Record<string, unknown>;
    try {
      ficha = await exigirComercioHabilitado(t, db, { exigirSalida: funcion === 'tomarConversacion' });
    } catch (e) {
      registrar(funcion, e instanceof HttpsError ? e.code : 'unavailable', { tenantId: t, uid, rol });
      throw e;
    }
    // 4b. EL TOPE por usuario.
    const motivoDeTope = await consumirCupoDeTurno(db, uid, ahoraMs);
    if (motivoDeTope !== null) {
      registrar(funcion, 'resource-exhausted', { tenantId: t, uid, rol, conversacionId, motivo: motivoDeTope });
      throw errorDeTurno('tope');
    }
    // 5. La transacción de la callable. Sus rechazos (no existe, ocupada…) se registran acá.
    const ref = db.doc(`tenants/${t}/conversaciones/${conversacionId}`);
    let salida: S;
    try {
      salida = await transaccion({ db, tenantId: t, conversacionId, uid, rol, ahoraMs, ref, ficha });
    } catch (e) {
      if (e instanceof HttpsError) registrar(funcion, e.code, { tenantId: t, uid, rol, conversacionId });
      throw e;
    }
    registrar(funcion, 'ok', { tenantId: t, uid, rol, conversacionId });
    return salida;
  } catch (e) {
    // Los rechazos ya se registraron donde nacieron. Lo que no es nuestro (Firestore caído, un
    // defecto): solo su `code`, y al navegador el mensaje fijo.
    if (e instanceof HttpsError) throw e;
    registrar(funcion, 'unavailable', { tenantId, uid, rol, conversacionId, motivo: `error_${codigoDe(e)}` });
    throw errorDeTurno('noDisponible');
  }
}
