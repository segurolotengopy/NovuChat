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
 *  - Solo lo dice el asistente: la ingesta lo acepta únicamente con `direccion: 'saliente'`.
 *  - Con una persona en la conversación (turno vigente) no se marca (`no_aplicado`).
 *  - NUNCA crea la conversación: un pase sin mensaje previo es un dato falso, se rechaza (`sin_conversacion`).
 *  - IDEMPOTENTE POR CONVERSACIÓN Y VENTANA DE 24 H: con la marca ya puesta y vigente, repetir no escribe nada
 *    ni suma otra línea (n8n reintenta y el modelo puede repetir el pase). Pasada la ventana, un pase nuevo
 *    vuelve a marcar y a anotar: es otra conversación en términos de cobro.
 *  - Contacto bloqueado: no se escribe nada (`no_aplicado`), igual que la factura.
 *  - No es un mensaje: no cuenta, no abre ventana, no toca `ultimoMensaje`. Cero mensajes por conversación.
 *  - El motivo es dato no confiable: una clave `^[a-z][a-z0-9_]{0,39}$`; otra forma cae en `otro`, sin error.
 *
 * EL MOTIVO `atencion_personal` (`paseSinLinea`, 29/12/2026) marca `necesitaHumano` y no se reporta. `paseSinAnotar` recuerda que la marca vigente
 * quedó así: el primer pase con otro motivo renueva la marca y anota su línea, como si fuera el primero.
 *
 * CON `riesgo: true` (28/12/2026): el turno protegido cuyo mensaje no se pudo entregar. Escribe además los campos que recibe en `alProteger` (los
 * arma la ingesta: los mismos que un saliente `no_contactar` con `riesgo`), aunque el pase ya estuviera marcado o una persona tenga la conversación.
 *
 * EL PASE EN UN SALIENTE NORMAL (`pase: { motivo }`, auditoría de producción de Casa Bermejo, punto 7): el
 * evento `transferido` descarta el texto y no cuenta, así que un flujo que responde y transfiere en el mismo
 * mensaje manda `pase` en ese reporte. Misma marca y misma línea de Bitácora, en la transacción que cuenta el
 * mensaje. Un `pase` mal formado (o en un entrante) se ignora y el mensaje se cuenta igual.
 *
 * CUÁNDO SE APAGA (`limpiezaDePase`): con el primer mensaje contado cuando la marca ya no está vigente (24 h),
 * y cuando una persona toma la conversación o escribe en ella. Abrir una ventana nueva no la apaga. Un saliente
 * con `pase` no marca si la conversación ya tiene una persona. Para el filtro de la consola, además, solo vale
 * con actividad de las últimas 24 h.
 */
import { FieldValue, Timestamp, type DocumentReference, type Firestore } from 'firebase-admin/firestore';
import { estaBloqueada } from '../conversacion/pausa.js';
import { turnoEfectivo } from '../conversacion/turno.js';
import { datosDeEvento } from './bitacora.js';

export const VENTANA_TRANSFERENCIA_MS = 24 * 3_600_000;

/** La clave del motivo, o `otro` si no tiene la forma. Nunca devuelve texto libre. */
export function motivoDeTransferencia(crudo: unknown): string {
  return typeof crudo === 'string' && /^[a-z][a-z0-9_]{0,39}$/.test(crudo) ? crudo : 'otro';
}

/**
 * El motivo del `pase` que acompaña a un saliente, o `undefined` si no hay pase utilizable. A diferencia del
 * evento `transferido`, aquí un motivo con forma rara no cae en `otro`: se ignora el pase entero.
 */
export function motivoDelPase(pase: unknown): string | undefined {
  if (typeof pase !== 'object' || pase === null || Array.isArray(pase)) return undefined;
  const crudo = (pase as Record<string, unknown>)['motivo'];
  return typeof crudo === 'string' && motivoDeTransferencia(crudo) === crudo ? crudo : undefined;
}

/** ¿Este pase solo marca, sin anotarse? */
export function paseSinLinea(motivo: unknown): boolean {
  return motivo === 'atencion_personal';
}

/** ¿Hay que escribir la marca? Si no hay una vigente, o si la vigente quedó sin anotar y este pase sí se anota. */
export function tocaMarcar(conv: { get(campo: string): unknown }, motivo: string, ahoraMs: number): boolean {
  return !marcaVigente(conv.get('necesitaHumano'), conv.get('necesitaHumanoEn'), ahoraMs)
    || (conv.get('paseSinAnotar') === true && !paseSinLinea(motivo));
}

/** Los campos de la marca. */
export function marcaDePase(ahoraMs: number, motivo: string, conv: { get(campo: string): unknown }): Record<string, unknown> {
  return {
    necesitaHumano: true, necesitaHumanoEn: Timestamp.fromMillis(ahoraMs),
    ...(paseSinLinea(motivo) ? { paseSinAnotar: true } : conv.get('paseSinAnotar') !== undefined ? { paseSinAnotar: FieldValue.delete() } : {}),
  };
}

/** Los borrados que apagan la marca; vacío si el documento no la tiene (no agrega campos a la escritura). */
export function limpiezaDePase(conv: { get(campo: string): unknown }): Record<string, FieldValue> {
  return conv.get('necesitaHumano') === undefined && conv.get('necesitaHumanoEn') === undefined
    ? {} : { necesitaHumano: FieldValue.delete(), necesitaHumanoEn: FieldValue.delete(),
      ...(conv.get('paseSinAnotar') === undefined ? {} : { paseSinAnotar: FieldValue.delete() }) };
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

/**
 * Una transacción sobre `tenants/{t}/conversaciones/wa_<tel>`: 1 lectura y, solo si marca, 2 escrituras (la marca y
 * su línea de Bitácora, juntas). Con una persona en la conversación (turno vigente) no marca, igual que el `pase`.
 */
export async function aplicarTransferencia(
  db: Firestore, ref: DocumentReference, motivoCrudo: unknown, ahoraMs: number, inactividadMs: number,
  alProteger?: (conversacion: Record<string, unknown> | undefined) => Record<string, unknown>,
): Promise<ResultadoDeTransferencia> {
  const motivo = motivoDeTransferencia(motivoCrudo);
  return db.runTransaction(async (tx) => {
    const conv = await tx.get(ref);
    if (!conv.exists) return { resultado: 'rechazada', motivo: 'sin_conversacion' } as const;
    const proteccion = alProteger ? alProteger(conv.data()) : {};
    const soloProteger = () => { if (Object.keys(proteccion).length > 0) tx.update(ref, proteccion); };
    if (estaBloqueada(conv.get('bloqueada'))) { soloProteger(); return { resultado: 'no_aplicado' } as const; }
    const { veredicto } = turnoEfectivo(conv.get('turno'), { ultimoEntranteEn: conv.get('ultimoEntranteEn') }, ahoraMs, inactividadMs);
    if (veredicto.motivo === 'tomado') { soloProteger(); return { resultado: 'no_aplicado' } as const; }
    if (!tocaMarcar(conv, motivo, ahoraMs)) {
      soloProteger();
      return { resultado: 'ya_marcada' } as const;
    }
    tx.update(ref, { ...marcaDePase(ahoraMs, motivo, conv), ...proteccion });
    if (!paseSinLinea(motivo)) tx.create(ref.parent.parent!.collection('bitacora').doc(), datosDeEvento({
      tipo: 'transferencia_humano', resultado: 'ok', canal: 'whatsapp',
      telefono: ref.id.replace('wa_', ''), conversacionId: ref.id, codigo: motivo,
    }));
    return { resultado: 'marcada', motivo } as const;
  });
}
