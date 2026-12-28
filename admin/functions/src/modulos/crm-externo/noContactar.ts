/**
 * CRM EXTERNO, puerto de la ingesta: separa «el cliente lo pidió» de «pasó a una persona» (ver `pedidoDeBaja.ts`).
 *
 * Se llama entre las lecturas de la transacción, antes de su primera escritura. Solo lee mensajes (hasta 20) con un
 * SALIENTE que trae `no_contactar` en un comercio con el módulo; en todo otro turno no agrega lecturas. No decide nada de
 * los mensajes automáticos: `noContactar` se enciende igual que siempre.
 */
import { FieldValue, Timestamp, type DocumentReference, type Transaction } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { tieneModulo, type FichaConCapacidades } from '../../registro.js';
import {
  CAMPO_SIN_PEDIDO, MENSAJES_DEL_TURNO, cambioDeMarca, esPedido, pidioNoContactar, pudoPedirBaja, type MensajeVisto,
} from './pedidoDeBaja.js';

export interface TurnoConMarca {
  tenantId: string;
  ficha: FichaConCapacidades | null | undefined;
  conversacion: Record<string, unknown> | undefined;
  evento?: string;
  direccion: 'entrante' | 'saliente';
  tipo: string;
  texto: string;
  riesgo?: true;
  ahoraMs: number;
}

/** Los campos de una marca sin pedido del cliente, para el camino que no es un mensaje (`transferido` con `riesgo`). Pura. */
export function camposSinPedido(
  ficha: FichaConCapacidades | null | undefined, conversacion: Record<string, unknown> | undefined,
): Record<string, unknown> {
  return tieneModulo(ficha, 'crm-externo') && cambioDeMarca(conversacion, false) === 'poner' ? { [CAMPO_SIN_PEDIDO]: true } : {};
}

export async function separarNoContactar(
  tx: Transaction, refConversacion: DocumentReference, t: TurnoConMarca,
): Promise<{ pedido: boolean; campos: Record<string, unknown> }> {
  let pedido: boolean | null = null;
  if (t.evento === 'no_contactar') {
    pedido = true; // sin el módulo, o si la lectura falla, no se sabe: se conserva
    try {
      if (tieneModulo(t.ficha, 'crm-externo')) {
        const recientes: MensajeVisto[] = t.direccion === 'entrante' || t.riesgo === true ? []
          : (await tx.get(refConversacion.collection('mensajes').orderBy('ts', 'desc').limit(MENSAJES_DEL_TURNO))).docs.map((x) => {
            const ts: unknown = x.get('ts');
            return { direccion: x.get('direccion'), tipo: x.get('tipo'), texto: x.get('texto'), tsMs: ts instanceof Timestamp ? ts.toMillis() : null };
          });
        pedido = esPedido(t, recientes, t.ahoraMs);
      }
    } catch {
      logger.warn('crm-externo: no se pudo saber si fue un pedido; se conserva', { tenantId: t.tenantId, codigo: 'pedido_sin_saber' });
    }
  }
  // Con la marca ya puesta, un texto que pudo ser un pedido la quita, aunque el flujo no lo haya reconocido.
  if (t.evento !== 'no_contactar' && t.direccion === 'entrante' && t.conversacion?.[CAMPO_SIN_PEDIDO] === true
    && t.conversacion['noContactar'] === true && pudoPedirBaja(t.texto)) pedido = true;
  const cambio = cambioDeMarca(t.conversacion, pedido);
  return {
    // Una marca anterior que ya valía (a mano o por un pedido) se sigue avisando con la derivación. Con un entrante, no: ahí
    // solo se avisa si ese mensaje trae el pedido.
    pedido: pedido === true || (t.direccion === 'saliente' && t.riesgo !== true && pidioNoContactar(t.conversacion)),
    campos: cambio === null ? {} : { [CAMPO_SIN_PEDIDO]: cambio === 'poner' ? true : FieldValue.delete() },
  };
}
