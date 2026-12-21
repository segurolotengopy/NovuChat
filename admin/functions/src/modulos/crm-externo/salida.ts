/**
 * CRM EXTERNO: la bandeja de salida `tenants/{t}/salidaCrm/{eventId}` (21/12/2026).
 *
 * `anotarSalidaCrm` solo ESCRIBE, dentro de la transacción de la ingesta: no agrega lecturas ni llamadas de
 * red. El documento lleva teléfono y nombre, por eso las reglas lo cierran a todo cliente y el TTL de 7 días
 * (`vence`) lo borra. No lleva `estado`: lo escribe el emisor al procesarlo.
 */
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { Timestamp } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { eventosCrmDelTurno, type EntradaCrmDelTurno, type EventoCrmEnCola } from './alTurno.js';

export function documentoDeSalida(ev: EventoCrmEnCola): Record<string, unknown> {
  return {
    tipo: ev.tipo,
    ocurridoEn: Timestamp.fromMillis(ev.ocurridoEnMs),
    vence: Timestamp.fromMillis(ev.venceMs),
    telefono: ev.telefono,
    ...(ev.nombre !== undefined ? { nombre: ev.nombre } : {}),
    ...(ev.fuente !== undefined ? { fuente: ev.fuente } : {}),
    ...(ev.adId !== undefined ? { adId: ev.adId } : {}),
    ...(ev.noContactar !== undefined ? { noContactar: ev.noContactar } : {}),
    ...(ev.optInMarketing !== undefined ? { optInMarketing: ev.optInMarketing } : {}),
    ...(ev.motivo !== undefined ? { motivo: ev.motivo } : {}),
  };
}

export function anotarSalidaCrm(tx: Transaction, db: Firestore, tenantId: string, eventos: readonly EventoCrmEnCola[]): void {
  for (const ev of eventos) {
    tx.set(db.doc(`tenants/${tenantId}/salidaCrm/${ev.eventId}`), documentoDeSalida(ev), { merge: true });
  }
}

/**
 * EL PUERTO DE LA INGESTA: calcula los eventos, arma todos los documentos y recién entonces escribe. CONTENIDO: una
 * excepción síncrona del cálculo o de la construcción NO tumba el turno; se registra solo el comercio y un código fijo
 * y no se anota nada (ni siquiera una parte).
 */
export function anotarEventosCrmDelTurno(tx: Transaction, db: Firestore, entrada: EntradaCrmDelTurno): void {
  let listos: Array<{ id: string; doc: Record<string, unknown> }>;
  try {
    listos = eventosCrmDelTurno(entrada).map((ev) => ({ id: ev.eventId, doc: documentoDeSalida(ev) }));
  } catch {
    logger.warn('crm-externo: no se anotó el aviso del turno', { tenantId: entrada.tenantId, codigo: 'calculo_fallido' });
    return;
  }
  for (const { id, doc } of listos) {
    tx.set(db.doc(`tenants/${entrada.tenantId}/salidaCrm/${id}`), doc, { merge: true });
  }
}
