/**
 * `abrirCrmExterno({ tenantId })` (28/12/2026): el administrador del comercio abre su CRM desde la consola.
 *
 * QUIÉN: solo el administrador de ESE comercio, con contraseña y correo verificado, y con la cuenta vigente en Auth en este
 * momento (un token vive hasta una hora después de quitar el rol). El operador, el administrador de otro comercio y el
 * propietario o soporte de NovuChat, no. El correo del ticket es el de la cuenta, no el del token.
 * Una cuenta que es propietaria Y administradora entra como administradora si inició sesión con contraseña: el claim `p` solo
 * vale con Google (`esPropietario`, igual que en `firestore.rules` y en la consola), y con Google `esAdminDe` la rechaza.
 *
 * CUÁNDO: comercio `activo` y `tenants/{t}/enlaces/crm-externo.accesoConsola === true` (solo lo escribe el servidor; ausente es
 * apagado). La dirección sale de `plataforma/crmExterno.urlWeb` y la clave y el portal, de `CRM_SALIDA_CLAVES`. Si algo falta,
 * no se abre y el mensaje no dice qué: eso queda en el registro, con un código.
 *
 * QUÉ NO SE GUARDA: el ticket, el portal y la dirección solo van en la respuesta. La auditoría (`crm_externo_abierto`) lleva
 * uid, rol y hora, y se escribe con el contador en la misma transacción: sin auditoría no hay ticket.
 *
 * TOPE: 20 por hora del reloj, persona y comercio, en `tenants/{t}/crmExterno/apertura_{uid}` (cerrado a todo cliente).
 */
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { HttpsError, onCall, type CallableOptions, type CallableRequest } from 'firebase-functions/v2/https';
import { REGION } from '../../core/region.js';
import { codigoDe } from '../../core/conversacion/turnoServidor.js';
import { esAdminDe, exigirAutenticado } from '../../core/seguridad/autorizacion.js';
import { cuentaVigenteDe, type CuentaLeida } from '../../core/seguridad/vigencia.js';
import { ID_TENANT } from '../../central/comunes.js';
import { accesoDelMapa, direccionDeAcceso, firmarTicket } from './acceso.js';
import { CLAVES_CRM } from './claves.js';
import { COMERCIO_EXCLUIDO } from './planilla.js';

export const TOPE_DE_APERTURAS_POR_HORA = 20;

const MENSAJES = {
  solicitud: 'La solicitud no es válida.',
  permiso: 'Solo el administrador del negocio puede abrir el CRM.',
  apagado: 'El CRM no está habilitado para este negocio.',
  noDisponible: 'No se pudo abrir el CRM. Intente de nuevo en unos minutos.',
  tope: 'Llegó al máximo de aperturas del CRM en esta hora. Intente de nuevo a la hora siguiente.',
} as const;

export interface DepsAbrirCrm {
  db: Firestore;
  ahoraMs: number;
  leerCuenta: (uid: string) => Promise<CuentaLeida & { email?: string; emailVerified: boolean }>;
  /** El contenido de `CRM_SALIDA_CLAVES`. */
  claves: () => string;
}

/** App Check en producción; en staging no (su build no lleva la clave del sitio), igual que las demás callables. */
export function opcionesDeAbrirCrm(env: Record<string, string | undefined> = process.env): CallableOptions {
  const staging = env['CPU_FRACCIONARIA'] === 'si';
  return {
    region: REGION, maxInstances: 3, timeoutSeconds: 15, secrets: [CLAVES_CRM],
    enforceAppCheck: env['FUNCTIONS_EMULATOR'] !== 'true' && !staging,
  };
}

function rechazo(codigo: 'permission-denied' | 'failed-precondition' | 'resource-exhausted' | 'unavailable', mensaje: string, motivo: string,
  d: { tenantId: string; uid: string }): HttpsError {
  logger.warn('abrirCrmExterno', { codigo, motivo, ...d });
  return new HttpsError(codigo, mensaje);
}

export async function atenderAbrirCrm(p: CallableRequest, d: DepsAbrirCrm): Promise<{ direccion: string }> {
  const uid = exigirAutenticado(p);
  const tenantId = (p.data as { tenantId?: unknown } | null)?.tenantId;
  if (typeof tenantId !== 'string' || !ID_TENANT.test(tenantId)) throw new HttpsError('invalid-argument', MENSAJES.solicitud);
  const quien = { tenantId, uid };
  if (!esAdminDe(p, tenantId)) throw rechazo('permission-denied', MENSAJES.permiso, 'rol', quien);

  let email: string | undefined;
  const vigente = await cuentaVigenteDe(uid, Number(p.auth?.token?.['auth_time']), 'admin', tenantId, async (u) => {
    const cuenta = await d.leerCuenta(u);
    if (cuenta.emailVerified === true) email = cuenta.email;
    return cuenta;
  });
  if (!vigente || !email) throw rechazo('permission-denied', MENSAJES.permiso, 'cuenta', quien);
  const persona = { tenantId, uid, email, role: 'admin' as const };

  if (COMERCIO_EXCLUIDO.test(tenantId)) throw rechazo('failed-precondition', MENSAJES.apagado, 'excluido', quien);

  const { db, ahoraMs } = d;
  const refTope = db.doc(`tenants/${tenantId}/crmExterno/apertura_${uid}`);
  const direccion = await db.runTransaction(async (tx) => {
    const [ficha, interruptor, plataforma, tope] = await tx.getAll(
      db.doc(`tenants/${tenantId}`), db.doc(`tenants/${tenantId}/enlaces/crm-externo`), db.doc('plataforma/crmExterno'), refTope,
    );
    if (ficha?.get('estado') !== 'activo') throw rechazo('failed-precondition', MENSAJES.apagado, 'comercio', quien);
    if (interruptor?.get('accesoConsola') !== true) throw rechazo('failed-precondition', MENSAJES.apagado, 'apagado', quien);

    const acceso = accesoDelMapa(d.claves(), tenantId);
    if (acceso === null) throw rechazo('unavailable', MENSAJES.noDisponible, 'sin_acceso', quien);
    const lista = direccionDeAcceso(plataforma?.get('urlWeb'), acceso, () => firmarTicket(acceso, persona, ahoraMs));
    if (lista === null) throw rechazo('unavailable', MENSAJES.noDisponible, 'sin_direccion', quien);

    const hora = new Date(ahoraMs).toISOString().slice(0, 13);
    const usadas: unknown = tope?.get('hora') === hora ? tope.get('aperturas') : 0;
    // Un contador ilegible cuenta como agotado.
    if (typeof usadas !== 'number' || !(usadas < TOPE_DE_APERTURAS_POR_HORA)) throw rechazo('resource-exhausted', MENSAJES.tope, 'tope', quien);

    const en = Timestamp.fromMillis(ahoraMs);
    tx.set(refTope, { hora, aperturas: usadas + 1, actualizadoEn: en });
    tx.create(db.collection(`tenants/${tenantId}/auditoria`).doc(), { accion: 'crm_externo_abierto', uid, rol: 'admin', en });
    return lista;
  });
  logger.info('abrirCrmExterno', { codigo: 'ok', ...quien });
  return { direccion };
}

export const abrirCrmExterno = onCall(opcionesDeAbrirCrm(), async (p: CallableRequest) => {
  try {
    return await atenderAbrirCrm(p, {
      db: getFirestore(), ahoraMs: Date.now(), leerCuenta: (uid) => getAuth().getUser(uid), claves: () => CLAVES_CRM.value(),
    });
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    // Nunca el error crudo: solo su código.
    logger.warn('abrirCrmExterno', { codigo: 'unavailable', motivo: `error_${codigoDe(e)}` });
    throw new HttpsError('unavailable', MENSAJES.noDisponible);
  }
});
