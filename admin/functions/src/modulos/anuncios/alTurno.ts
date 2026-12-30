/**
 * MÓDULO `anuncios`, captura del clic (PR 1 del reporte de anuncios, 30/12/2026).
 *
 * Cuando un cliente escribe desde un anuncio, Meta manda `referral` en ese mensaje y el flujo lo reporta como
 * `adId`. La conversación guarda el `adId` de su ventana vigente y lo reemplaza al abrir otra: no sirve como
 * historial. Aquí queda UN documento por clic en `tenants/{t}/clicsDeAnuncio/{sha256(idMeta)}`, para atribuir
 * después una venta. Lo escribe solo el servidor y no lo lee nadie desde la consola; vence a los 15 días (TTL
 * sobre `vence`). No lleva texto, nombre ni campo de teléfono: la persona se identifica solo por el
 * identificador de su conversación.
 *
 * Con el módulo apagado no lee ni escribe nada. 0 mensajes de WhatsApp.
 */
import { createHash } from 'node:crypto';
import { Timestamp, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { tieneModulo, type FichaConCapacidades } from '../../registro.js';

export const VIGENCIA_CLIC_MS = 15 * 86_400_000;

export interface TurnoConClic {
  /** Sale de la ruta autenticada, nunca del cuerpo. */
  tenantId: string;
  ficha: FichaConCapacidades | null | undefined;
  direccion: 'entrante' | 'saliente';
  /** Contacto bloqueado: su mensaje no deja clic. */
  bloqueado: boolean;
  conversacionId: string;
  idMeta?: string;
  adId?: string;
  campanaId?: string;
  ahoraMs: number;
}

export interface ClicDeAnuncio {
  id: string;
  documento: Record<string, unknown>;
}

/** El identificador del documento: un reintento de Meta con el mismo `idMeta` cae en el mismo documento. */
export const idDelClic = (idMeta: string): string => createHash('sha256').update(idMeta).digest('hex');

/** PURA: el documento que deja este turno, o `null` si no deja ninguno. */
export function clicDelTurno(t: TurnoConClic): ClicDeAnuncio | null {
  if (!tieneModulo(t.ficha, 'anuncios') || t.direccion !== 'entrante' || t.bloqueado) return null;
  if (!t.idMeta || !t.adId || !/^[0-9]{8,32}$/.test(t.adId)) return null;
  return {
    id: idDelClic(t.idMeta),
    documento: {
      conversacionId: t.conversacionId,
      adId: t.adId,
      ...(t.campanaId ? { campanaId: t.campanaId } : {}),
      idMeta: t.idMeta,
      hora: Timestamp.fromMillis(t.ahoraMs),
      vence: Timestamp.fromMillis(t.ahoraMs + VIGENCIA_CLIC_MS),
    },
  };
}

/**
 * EL PUERTO DE LA INGESTA. Lee ahora (Firestore exige las lecturas antes de la primera escritura de la
 * transacción) y devuelve la escritura, que se llama después. Si el clic ya existe no lo reescribe: un reintento
 * tardío de Meta correría `hora` y `vence`, y el clic podría quedar después de la venta que provocó.
 */
export async function prepararClicDeAnuncio(tx: Transaction, db: Firestore, t: TurnoConClic): Promise<() => void> {
  const clic = clicDelTurno(t);
  if (clic === null) return () => {};
  const ref = db.doc(`tenants/${t.tenantId}/clicsDeAnuncio/${clic.id}`);
  if ((await tx.get(ref)).exists) return () => {};
  return () => { tx.set(ref, clic.documento); };
}
