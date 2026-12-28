/**
 * CRM EXTERNO: el emisor, que lleva un evento de la bandeja al CRM propio (21/12/2026).
 *
 * Todo llega inyectado (`DepsEmisor`), así que se prueba en el emulador con `fetch` y DNS falsos. Lo invocan el
 * disparador (`disparador.ts`) y, para lo que quedó por reintentar, la pasada del lector (`replicar.ts`).
 *
 * RESERVA: antes de enviar, una transacción deja `reservadoHasta` y `porReintentar`; dos entregas del mismo evento
 * no envían dos veces. Un estado final borra ambas marcas; un fallo recuperable borra solo la reserva, así que la
 * pasada horaria lo vuelve a tomar (el disparador NO usa `retry: true`: el despliegue exigiría `--force`).
 *
 * CONSENTIMIENTO (`consent.updated`: baja o no contactar): insiste hasta 6 días; 401, 403 y la falta de secreto se
 * reintentan; y si termina sin entregarse se cuenta en `crmExterno/replica.consentimientosSinEntregar` y se registra.
 * PERMISO (`optInMarketing: true`): caduca a las 24 h y, justo antes de enviarlo, se releen la baja y la conversación; con
 * baja, «no contactar» o protección vigentes queda `superado` (no cuenta como perdido). `retenido` no se revive.
 * Una conversación protegida (`riesgoEn`) no emite nada salvo la baja, sin motivo; con el retiro encendido
 * (`retiros.ts`), tampoco la baja: la cubre el retiro. Si no consta que el contacto se haya copiado no habrá retiro, y esa baja se
 * cuenta en `plataforma/crmExterno.conteosDeRetiro.bajasSinConstancia`, sin decir de quién. Un contacto retirado no emite nada, nunca.
 * IDENTIFICADOR: el documento tiene un id que se puede recalcular desde el teléfono; el evento viaja con `idEnvio`, al azar.
 *
 * Registro: solo `tenantId`, `tipo`, el estado y el código. Nunca el teléfono,
 * el nombre, el cuerpo ni la dirección.
 */
import type { DocumentReference, Firestore } from 'firebase-admin/firestore';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import {
  CADUCIDAD_CONSENTIMIENTO_MS, CADUCIDAD_MS, cuerpoDelEvento, decidirTrasRespuesta, formasDelTelefono, huellaDeTelefono, idDeEnvio,
  type DocumentoDeSalida,
} from './contrato.js';
import { destinoDelComercio, enviarFirmado } from './envio.js';
import { constaCopia } from './retiros.js';

export interface DepsEmisor {
  db: Firestore;
  tenantId: string;
  eventId: string;
  ahoraMs: number;
  fetch: typeof fetch;
  resolverDns: (host: string) => Promise<string[]>;
  secretoDe: (keyId: string) => string | null;
}

export const RESERVA_MS = 60_000;

const ESTADOS_FINALES = ['enviado', 'duplicado', 'rechazado', 'caducado', 'sin_destino', 'clave_ajena', 'sin_secreto', 'excluido', 'retenido', 'superado'];
/** Finales en los que no había nada que entregar: no cuentan como consentimiento perdido. */
const SIN_PERDIDA = ['enviado', 'duplicado', 'excluido', 'superado'];

/** Un fallo que se reintenta. El mensaje lleva solo un código fijo. */
export class ErrorDeReintento extends Error {
  constructor(public readonly codigo: string) { super(`crm-externo: ${codigo}`); }
}

/** Toma el evento para enviarlo. `null` si no existe, ya terminó u otra entrega lo tiene reservado. */
async function reservar(db: Firestore, ref: DocumentReference, ahoraMs: number): Promise<Record<string, unknown> | null> {
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    const doc = snap.data() ?? {};
    if (typeof doc['estado'] === 'string' && ESTADOS_FINALES.includes(doc['estado'])) return null;
    const hasta = doc['reservadoHasta'];
    if (hasta instanceof Timestamp && hasta.toMillis() > ahoraMs) return null;
    // Todo final y todo reintento borran la reserva: una vencida es de un envío que murió sin guardar su resultado. Pudo llegar.
    const murio = hasta !== undefined;
    // Lo ya intentado antes de que existiera `idEnvio` salió con el id del documento, y lo conserva: el CRM descarta por él.
    const intentado = murio || doc['intentos'] !== undefined || doc['pudoLlegar'] === true;
    const idEnvio = typeof doc['idEnvio'] === 'string' ? doc['idEnvio'] : intentado ? ref.id : idDeEnvio();
    tx.update(ref, {
      reservadoHasta: Timestamp.fromMillis(ahoraMs + RESERVA_MS), porReintentar: true, idEnvio,
      ...(murio ? { pudoLlegar: true, actualizadoEn: FieldValue.serverTimestamp() } : {}),
    });
    return { ...doc, idEnvio };
  });
}

export async function procesarEventoCrm(d: DepsEmisor): Promise<void> {
  const { db, tenantId, eventId } = d;
  const ref = db.doc(`tenants/${tenantId}/salidaCrm/${eventId}`);
  const doc = await reservar(db, ref, d.ahoraMs);
  if (doc === null) return;
  const tipo = String(doc['tipo'] ?? '');
  const consentimiento = tipo === 'consent.updated';

  const marcar = async (estado: string, motivo?: string): Promise<void> => {
    await ref.update({
      estado, ...(motivo !== undefined ? { motivo } : {}), actualizadoEn: FieldValue.serverTimestamp(),
      reservadoHasta: FieldValue.delete(), porReintentar: FieldValue.delete(),
    });
    logger.info('crm-externo: evento procesado', { tenantId, tipo, estado, ...(motivo !== undefined ? { codigo: motivo } : {}) });
    if (consentimiento && !SIN_PERDIDA.includes(estado)) {
      await db.doc(`tenants/${tenantId}/crmExterno/replica`).set({ consentimientosSinEntregar: FieldValue.increment(1) }, { merge: true });
      logger.error('crm-externo: un cambio de consentimiento quedó sin entregar', { tenantId, codigo: 'consentimiento_sin_entregar', estado });
    }
  };
  const reintentar = async (codigo: string): Promise<never> => {
    await reintento(ref, tenantId, tipo, codigo);
    throw new ErrorDeReintento(codigo);
  };
  const esBaja = doc['noContactar'] === true || doc['optInMarketing'] === false;
  const esPermiso = !esBaja && doc['optInMarketing'] === true;

  const ocurridoEn = doc['ocurridoEn'];
  const ocurridoEnMs = ocurridoEn instanceof Timestamp ? ocurridoEn.toMillis() : NaN;
  const vigencia = consentimiento && esBaja ? CADUCIDAD_CONSENTIMIENTO_MS : CADUCIDAD_MS;
  if (!Number.isFinite(ocurridoEnMs) || d.ahoraMs - ocurridoEnMs > vigencia) return marcar('caducado');

  const destino = await destinoDelComercio(d, tenantId);
  if (!destino.ok) {
    if (destino.estado === 'dns_sin_respuesta' || (consentimiento && destino.estado === 'sin_secreto')) return reintentar(destino.estado);
    return marcar(destino.estado, destino.motivo);
  }

  const telefono = String(doc['telefono'] ?? '');
  if (destino.excluidos.has(telefono)) return marcar('excluido');
  const retiros = formasDelTelefono(telefono).map((t) => db.doc(`tenants/${tenantId}/retirosCrm/${huellaDeTelefono(tenantId, t)}`));
  if ((await db.getAll(...retiros)).some((x) => x.exists)) return marcar('excluido');
  if (esPermiso) {
    // Se relee justo antes de enviar: pudo darse de baja entre el «sí» y este momento.
    const [baja, conversacion] = await db.getAll(db.doc(`tenants/${tenantId}/bajas/wa_${telefono}`), db.doc(`tenants/${tenantId}/conversaciones/wa_${telefono}`));
    const c = conversacion!.data();
    if (baja!.exists || c?.['noContactar'] === true || Boolean(c?.['riesgoEn'])) return marcar('superado');
  } else if (!esBaja || destino.retiroActivo) {
    const riesgo = (await db.doc(`tenants/${tenantId}/conversaciones/wa_${telefono}`).get()).data()?.['riesgoEn'];
    if (riesgo !== undefined && riesgo !== null && riesgo !== false) {
      const sinConstancia = esBaja && !await constaCopia(db, tenantId, telefono);
      await marcar('excluido');
      if (sinConstancia) await db.doc('plataforma/crmExterno').set({ conteosDeRetiro: { bajasSinConstancia: FieldValue.increment(1) } }, { merge: true });
      return;
    }
  }

  const salida: DocumentoDeSalida = {
    tipo: tipo as DocumentoDeSalida['tipo'],
    ocurridoEnMs,
    telefono,
    ...(typeof doc['nombre'] === 'string' ? { nombre: doc['nombre'] } : {}),
    ...(doc['fuente'] === 'whatsapp' || doc['fuente'] === 'meta_ad' ? { fuente: doc['fuente'] } : {}),
    ...(typeof doc['adId'] === 'string' ? { adId: doc['adId'] } : {}),
    ...(doc['noContactar'] === true ? { noContactar: true as const } : {}),
    ...(typeof doc['optInMarketing'] === 'boolean' ? { optInMarketing: doc['optInMarketing'] } : {}),
    ...(doc['motivo'] === 'uso_extendido' ? { motivo: 'uso_extendido' as const } : {}),
  };
  const envio = await enviarFirmado(d.fetch, destino, cuerpoDelEvento(salida, String(doc['idEnvio'])), d.ahoraMs);
  if ('codigo' in envio) {
    // La dirección cambió entre la validación y la conexión: no se reintenta.
    if (envio.codigo === 'DestinoPrivado') return marcar('rechazado', 'destino_privado');
    return reintentar(envio.codigo);
  }
  const decision = decidirTrasRespuesta(envio.status, envio.texto);
  if ('reintentar' in decision) return reintentar(decision.codigo);
  if (consentimiento && (envio.status === 401 || envio.status === 403)) return reintentar(`http_${envio.status}`);
  await marcar(decision.final, decision.motivo);
}

async function reintento(ref: DocumentReference, tenantId: string, tipo: string, codigo: string): Promise<void> {
  await ref.update({
    intentos: FieldValue.increment(1), ultimoCodigo: codigo, actualizadoEn: FieldValue.serverTimestamp(),
    reservadoHasta: FieldValue.delete(),
    // La petición salió y pudo llegar (no es así si faltó el secreto o no resolvió el nombre).
    ...(codigo === 'sin_secreto' || codigo === 'dns_sin_respuesta' || codigo === 'DnsSinRespuesta' ? {} : { pudoLlegar: true }),
  });
  logger.warn('crm-externo: reintento', { tenantId, tipo, estado: 'reintentar', codigo });
}
