/**
 * EL PASE A RECEPCIÓN — evento `transferido` de la ingesta (Casa Bermejo, ajuste n.º 11 de Silvana,
 * 17/12/2026, ordenado por Andres solo para Bermejo; la pieza es común y la usa quien envíe el evento).
 *
 * QUÉ HACE: cuando el flujo avisa que pasó al cliente con una persona, marca `necesitaHumano: true` en ESA
 * conversación (la que lee el filtro «Necesita humano» de la consola) y la ingesta deja UNA línea
 * `transferencia_humano` en la Bitácora, con la clave del motivo en `codigo`. Antes ningún camino escribía
 * ninguna de las dos cosas: el asistente decía «ya avisé» y no quedaba rastro.
 *
 * POR QUÉ ASÍ:
 *  - El comercio sale de la ruta autenticada (HMAC), nunca del cuerpo: la conversación se resuelve en
 *    `tenants/{tenantId}/conversaciones/wa_<tel>` y otro comercio no puede marcarla.
 *  - NUNCA crea la conversación: un pase sin mensaje previo es un dato falso, se rechaza (`sin_conversacion`).
 *  - IDEMPOTENTE POR CONVERSACIÓN Y VENTANA DE 24 H: con la marca ya puesta y vigente, repetir no escribe nada
 *    ni suma otra línea (n8n reintenta y el modelo puede repetir el pase). Pasada la ventana, un pase nuevo
 *    vuelve a marcar y a anotar: es otra conversación en términos de cobro.
 *  - Contacto bloqueado: no se escribe nada (`no_aplicado`), igual que la factura.
 *  - No es un mensaje: no cuenta, no abre ventana, no toca `ultimoMensaje`. Cero mensajes por conversación.
 *  - El motivo es dato no confiable: una clave `^[a-z][a-z0-9_]{0,39}$`; otra forma cae en `otro`, sin error.
 *
 * NO HACE: no apaga la marca. Apagarla es de una persona (tomar o devolver desde la consola) y queda para
 * otro bloque; hoy la marca vence sola para el filtro solo en el sentido de que un pase nuevo la renueva.
 */
import { Timestamp, type DocumentReference, type Firestore } from 'firebase-admin/firestore';
import { estaBloqueada } from '../conversacion/pausa.js';

export const VENTANA_TRANSFERENCIA_MS = 24 * 3_600_000;

/** La clave del motivo, o `otro` si no tiene la forma. Nunca devuelve texto libre. */
export function motivoDeTransferencia(crudo: unknown): string {
  return typeof crudo === 'string' && /^[a-z][a-z0-9_]{0,39}$/.test(crudo) ? crudo : 'otro';
}

export type ResultadoDeTransferencia =
  | { resultado: 'marcada'; motivo: string }
  | { resultado: 'ya_marcada' | 'no_aplicado' }
  | { resultado: 'rechazada'; motivo: 'sin_conversacion' };

/** Pura: ¿la marca puesta en `necesitaHumanoEn` sigue vigente a `ahoraMs`? */
export function marcaVigente(necesitaHumano: unknown, en: unknown, ahoraMs: number): boolean {
  if (necesitaHumano !== true) return false;
  const ms = en instanceof Timestamp ? en.toMillis() : typeof en === 'number' ? en : null;
  return ms !== null && ms <= ahoraMs + 60_000 && ahoraMs - ms < VENTANA_TRANSFERENCIA_MS;
}

/** Una transacción: 1 lectura y, solo si marca, 1 escritura de dos campos. */
export async function aplicarTransferencia(
  db: Firestore, ref: DocumentReference, motivoCrudo: unknown, ahoraMs: number,
): Promise<ResultadoDeTransferencia> {
  const motivo = motivoDeTransferencia(motivoCrudo);
  return db.runTransaction(async (tx) => {
    const conv = await tx.get(ref);
    if (!conv.exists) return { resultado: 'rechazada', motivo: 'sin_conversacion' } as const;
    if (estaBloqueada(conv.get('bloqueada'))) return { resultado: 'no_aplicado' } as const;
    if (marcaVigente(conv.get('necesitaHumano'), conv.get('necesitaHumanoEn'), ahoraMs)) {
      return { resultado: 'ya_marcada' } as const;
    }
    tx.update(ref, { necesitaHumano: true, necesitaHumanoEn: Timestamp.fromMillis(ahoraMs) });
    return { resultado: 'marcada', motivo } as const;
  });
}
