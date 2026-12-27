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
 * Registro: solo `tenantId`, `tipo`, el estado y el código. Nunca el teléfono,
 * el nombre, el cuerpo ni la dirección.
 */
import type { DocumentReference, Firestore } from 'firebase-admin/firestore';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import {
  CADUCIDAD_MS, cuerpoDelEvento, decidirTrasRespuesta, type DocumentoDeSalida,
} from './contrato.js';
import { destinoDelComercio, enviarFirmado } from './envio.js';

export interface DepsEmisor {
  db: Firestore;
  tenantId: string;
  eventId: string;
  ahoraMs: number;
  fetch: typeof fetch;
  resolverDns: (host: string) => Promise<string[]>;
  secretoDe: (alias: string) => string | null;
}

export const RESERVA_MS = 60_000;

const ESTADOS_FINALES = ['enviado', 'duplicado', 'rechazado', 'caducado', 'sin_destino', 'clave_ajena', 'sin_secreto', 'superado', 'excluido'];

/** Toma el evento para enviarlo. `null` si no existe, ya terminó u otra entrega lo tiene reservado. */
async function reservar(db: Firestore, ref: DocumentReference, ahoraMs: number): Promise<Record<string, unknown> | null> {
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return null;
    const doc = snap.data() ?? {};
    if (typeof doc['estado'] === 'string' && ESTADOS_FINALES.includes(doc['estado'])) return null;
    const hasta = doc['reservadoHasta'];
    if (hasta instanceof Timestamp && hasta.toMillis() > ahoraMs) return null;
    tx.update(ref, { reservadoHasta: Timestamp.fromMillis(ahoraMs + RESERVA_MS), porReintentar: true });
    return doc;
  });
}

export async function procesarEventoCrm(d: DepsEmisor): Promise<void> {
  const { db, tenantId, eventId } = d;
  const ref = db.doc(`tenants/${tenantId}/salidaCrm/${eventId}`);
  const doc = await reservar(db, ref, d.ahoraMs);
  if (doc === null) return;
  const tipo = String(doc['tipo'] ?? '');

  const marcar = async (estado: string, motivo?: string): Promise<void> => {
    await ref.update({
      estado, ...(motivo !== undefined ? { motivo } : {}), actualizadoEn: FieldValue.serverTimestamp(),
      reservadoHasta: FieldValue.delete(), porReintentar: FieldValue.delete(),
    });
    logger.info('crm-externo: evento procesado', { tenantId, tipo, estado, ...(motivo !== undefined ? { codigo: motivo } : {}) });
  };

  const ocurridoEn = doc['ocurridoEn'];
  const ocurridoEnMs = ocurridoEn instanceof Timestamp ? ocurridoEn.toMillis() : NaN;
  if (!Number.isFinite(ocurridoEnMs) || d.ahoraMs - ocurridoEnMs > CADUCIDAD_MS) return marcar('caducado');

  const destino = await destinoDelComercio(d, tenantId);
  if (!destino.ok) return marcar(destino.estado, destino.motivo);

  const telefono = String(doc['telefono'] ?? '');
  if (destino.excluidos.has(telefono)) return marcar('excluido');
  if (doc['optInMarketing'] === true) {
    const baja = await db.doc(`tenants/${tenantId}/bajas/wa_${telefono}`).get();
    if (baja.exists) return marcar('superado');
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
  const envio = await enviarFirmado(d.fetch, destino, cuerpoDelEvento(salida, eventId), d.ahoraMs);
  if ('codigo' in envio) {
    // La dirección cambió entre la validación y la conexión: no se reintenta.
    if (envio.codigo === 'DestinoPrivado') return marcar('rechazado', 'destino_privado');
    await reintento(ref, tenantId, tipo, envio.codigo);
    throw new Error(`crm-externo: ${envio.codigo}`);
  }
  const decision = decidirTrasRespuesta(envio.status, envio.texto);
  if ('reintentar' in decision) {
    await reintento(ref, tenantId, tipo, decision.codigo);
    throw new Error(`crm-externo: ${decision.codigo}`);
  }
  await marcar(decision.final, decision.motivo);
}

async function reintento(ref: DocumentReference, tenantId: string, tipo: string, codigo: string): Promise<void> {
  await ref.update({
    intentos: FieldValue.increment(1), ultimoCodigo: codigo, actualizadoEn: FieldValue.serverTimestamp(),
    reservadoHasta: FieldValue.delete(),
  });
  logger.warn('crm-externo: reintento', { tenantId, tipo, estado: 'reintentar', codigo });
}
