/**
 * CRM EXTERNO: la bandeja de salida `tenants/{t}/salidaCrm/{eventId}` (21/12/2026).
 *
 * `anotarSalidaCrm` solo ESCRIBE, dentro de la transacción de la ingesta: no agrega lecturas ni llamadas de
 * red. El documento lleva teléfono y nombre, por eso las reglas lo cierran a todo cliente y el TTL de 7 días
 * (`vence`) lo borra. No lleva `estado`: lo escribe el emisor al procesarlo.
 */
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { Timestamp } from 'firebase-admin/firestore';
import type { EventoCrmEnCola } from './alTurno.js';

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
