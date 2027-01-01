/**
 * =============================================================================
 * LA PAUSA DEL ASISTENTE, DECIDIDA POR EL SERVIDOR (CORE, H2-2)
 * =============================================================================
 *
 * Contrato único de H2 (16/10/2026), §3. Cuando una persona del comercio tomó una conversación
 * (`turno.responde === 'persona'`, vigente), el asistente calla. La decisión la toman DOS
 * Functions con la misma regla (`turnoVigente`, de `turno.ts`): la `ingesta` (que reporta el
 * mensaje entrante y le contesta a n8n) y `configuracionFlujo` (que n8n llama al empezar el
 * turno). Los flujos ya callan con `bloqueado` y aviso vacío: no hace falta volver a publicarlos.
 *
 * QUÉ SE DEVUELVE CON PAUSA: `estado: 'bloqueado'`, `avisarRecepcion: ''` y `pausadoPorPersona:
 * true` (junto a `avisarRecepcion`). NO se escribe `bloqueado` en `atencionEstado`: ese campo es
 * de los umbrales 50/100, alimenta el filtro «Necesita humano» y el índice; la pausa es otra
 * cosa y se calcula en cada mensaje.
 *
 * FALLA HACIA RESPONDER. Un turno ilegible, con fechas rotas o del futuro, sin `ultimoEntranteEn`
 * o ya vencido, NO pausa: responde el asistente («ante la duda, normal», como en `turno.ts`).
 * De esos, solo se PERSISTE (devolución y auditoría) un vencimiento real, con `venceEnMs`
 * calculable (inactividad o ventana). Un turno ilegible, o sin `ultimoEntranteEn` (dato anómalo,
 * la ventana no se puede calcular), responde el asistente y NO escribe nada.
 * Durante la pausa el aviso de transición de umbral a recepción se anula (`avisarRecepcion: ''`)
 * y al devolver la conversación no se reenvía (aceptado).
 * El riesgo residual (una ventana de 5 a 20 s entre que se lee el estado y el modelo contesta,
 * en la que la persona puede tomar la conversación) lo cubre `enviarComoPersona` (H2-3) con un
 * bloqueo de envío tras un entrante sin responder; no se resuelve acá. Excepción (14/12/2026): cuando la
 * ingesta CALLA al asistente por este entrante, deja `ultimoEntrantePausadoEn` = el `ultimoEntranteEn` que
 * escribe (sin pausa, el campo se borra), en la misma escritura de la conversación (0 lecturas, 0
 * escrituras y 0 mensajes de más). `enviarComoPersona` no aplica su bloqueo de 45 s si ambos coinciden:
 * no hay carrera con un asistente que ya fue callado. La marca se escribe solo si el entrante ANTERIOR no deja una
 * respuesta en vuelo: no había previo, el previo también fue callado, o pasaron 45 s desde él (con A sin pausa, la toma
 * y B callado, el asistente puede seguir contestando A y el bloqueo debe seguir).
 * RIESGO RESIDUAL (aceptado): la ingesta confirma la marca, pero n8n corta «Reportar mensaje (entrante)» a los 4 s y
 * la puerta del flujo usa la atención que `configuracionFlujo` leyó ANTES; si la persona toma la conversación entre esa
 * lectura y la ingesta, el asistente aún puede contestar ese entrante aunque la marca diga que fue callado.
 *
 * EL VENCIMIENTO SE PERSISTE, SIN LECTURAS EXTRA. Si el turno vigente cae en `inactividad` o
 * `ventana`, la ingesta lo deja escrito como devuelto (`turnoEfectivo`) dentro de la transacción
 * que ya tiene, y lo audita (mismo criterio que `persistirVencimiento` de H2-1: acción
 * `conversacion_devuelta`, solo `telefono4`, nunca el teléfono ni el id de la conversación).
 * La conversación ya se leyó; esto no agrega ninguna lectura ni ningún mensaje.
 *
 * EL PRIMER ENTRANTE TRAS RETOMAR RENUEVA LA ACTIVIDAD (D-R1 ampliada, Principal, 24/11/2026). Retomar
 * toma el turno con `actividadPersonaEn = retomadoEn`. Si el cliente responde a la plantilla a los 25 min,
 * a la persona le quedarían 5 min para contestar antes de que vuelva el asistente. Por eso el PRIMER
 * entrante después de `retomadoEn` (`retomadoEn >= ultimoEntranteEn` de antes de este mensaje), con el
 * turno todavía de la persona (`tomado`), deja `turno.actividadPersonaEn` = ahora: la persona tiene sus 30
 * min completos desde que el cliente respondió. Va en la MISMA escritura de la conversación que la
 * ingesta ya hace (`set` con `merge`, mapa anidado): 0 lecturas, 0 escrituras y 0 mensajes de más. Una vez
 * que renovó, `ultimoEntranteEn` supera a `retomadoEn` y ya no se renueva nada más (la actividad la mueve
 * solo la persona, como siempre); con `retomadoEn` adelantado respecto del reloj de la ingesta, la hace el
 * primer entrante cuyo reloj pasó la retomada (ver `decidirPausa`). Un turno vencido, devuelto, ilegible o un contacto bloqueado
 * no renueva.
 */
import { Timestamp, type DocumentReference, type Firestore, type Transaction } from 'firebase-admin/firestore';
import { leerTurno, milisegundosDeMomento, turnoEfectivo, type Turno, type Veredicto } from './turno.js';
import { escribirDevolucion } from './turnoServidor.js';

/**
 * ¿La conversación está BLOQUEADA por la persona del comercio (`bloquearContacto.ts`)? Solo `true`
 * exacto: texto, 1 o un mapa NO bloquean (ante la duda, responde el asistente, como el turno ilegible).
 * La compuerta es la misma de la pausa: `conPausa(atencion, pausada || estaBloqueada(...))`.
 */
export function estaBloqueada(valor: unknown): boolean {
  return valor === true;
}

export interface DecisionDePausa {
  /** `true` si responde una persona y el turno sigue vigente: el asistente calla. */
  pausada: boolean;
  veredicto: Veredicto;
  /** El turno ya devuelto por vencimiento, solo si hay que PERSISTIRLO; si no, `null`. */
  porPersistir: Turno | null;
  /** D-R1: primer entrante tras `retomadoEn` con el turno de la persona vigente: renovar `actividadPersonaEn`. */
  renovarActividad: boolean;
  /** Con `renovarActividad`, el valor a escribir: `max(ahora, actividadPersonaEn)` (la actividad nunca retrocede). */
  actividadRenovadaEn: number | null;
}

/** Decide la pausa con el campo `turno` y el `ultimoEntranteEn` de ANTES del mensaje que llega. */
export function decidirPausa(
  turno: unknown, ultimoEntranteEn: unknown, ahoraMs: number, inactividadMs?: number,
): DecisionDePausa {
  const { veredicto, turno: efectivo } = turnoEfectivo(turno, { ultimoEntranteEn }, ahoraMs, inactividadMs);
  const lectura = leerTurno(turno);
  const vencio = veredicto.motivo === 'inactividad' || veredicto.motivo === 'ventana';
  // Sin `venceEnMs` (turno sin `ultimoEntranteEn`: dato anómalo) no se persiste nada.
  const porPersistir = vencio && veredicto.venceEnMs !== undefined && efectivo !== null && lectura.estado === 'ok' && lectura.turno.responde === 'persona'
    ? efectivo : null;
  const ultimoMs = milisegundosDeMomento(ultimoEntranteEn);
  // `ahoraMs >= retomadoEn`: con el reloj de la ingesta (tomado antes de la transacción, fijo al reintentar)
  // ANTERIOR a la retomada, renovar haría retroceder la actividad, así que ese entrante no renueva. Eso NO impide
  // que renueve el siguiente: si `retomadoEn` va adelantado (hasta ~5 min de desfase entre relojes), este entrante
  // deja `ultimoEntranteEn` < `retomadoEn` y renueva el primero cuyo reloj pase la retomada. Sigue siendo UNA
  // renovación; en el borde de igualdad al milisegundo (`ahoraMs === retomadoEn`, que la prueba de igualdad
  // inclusiva fija a propósito) pueden ser dos, sin otro efecto que mover la actividad hacia adelante
  // (revisiones del 25/11/2026).
  const t = lectura.estado === 'ok' ? lectura.turno : null;
  const renovarActividad = veredicto.motivo === 'tomado' && t !== null && t.responde === 'persona'
    && t.retomadoEn !== undefined && ultimoMs !== null && t.retomadoEn >= ultimoMs && ahoraMs >= t.retomadoEn;
  const actividadRenovadaEn = renovarActividad && t !== null ? Math.max(ahoraMs, t.actividadPersonaEn) : null;
  return { pausada: veredicto.responde === 'persona', veredicto, porPersistir, renovarActividad, actividadRenovadaEn };
}

/**
 * Los campos que la ingesta SUMA a la escritura de la conversación que ya hace (`set` con `merge`): con
 * `renovarActividad`, solo `turno.actividadPersonaEn` (mapa anidado: el resto del turno no se toca). Sin
 * decisión o sin renovación, nada.
 */
export function camposDeRenovacion(decision: DecisionDePausa | null, ahoraMs: number): Record<string, unknown> {
  if (decision === null || !decision.renovarActividad || decision.actividadRenovadaEn === null) return {};
  return { turno: { actividadPersonaEn: Timestamp.fromMillis(Math.max(ahoraMs, decision.actividadRenovadaEn)) } };
}

/**
 * Escribe, dentro de la transacción de la ingesta, el turno devuelto por vencimiento y su
 * auditoría. Va DESPUÉS de todas las lecturas de la transacción (Firestore exige las lecturas
 * primero). Sin nada por persistir, no hace nada.
 */
export function persistirVencimientoDeIngesta(
  tx: Transaction, db: Firestore, tenantId: string, refConversacion: DocumentReference, idConversacion: string,
  decision: DecisionDePausa, ahoraMs: number,
): void {
  const efectivo = decision.porPersistir;
  if (efectivo === null) return;
  escribirDevolucion(tx, {
    db, tenantId, ref: refConversacion, conversacionId: idConversacion,
    actor: { uid: 'ingesta', rol: 'ingesta' }, ahoraMs,
  }, efectivo, decision.veredicto.motivo);
}

/**
 * El estado de atención mostrado: `bloqueado` si lo pide la pausa o ya lo era por umbral. Con
 * pausa, el aviso fijo del estado `operador` (`mensajeFijo`) también se anula: nadie lo manda.
 */
export function conPausa<T extends { estado: string }>(atencion: T, pausada: boolean): T {
  if (!pausada) return atencion;
  return { ...atencion, estado: 'bloqueado', ...('mensajeFijo' in atencion ? { mensajeFijo: null } : {}) };
}

/**
 * Cuándo una PERSONA devolvió al asistente una conversación protegida, o `null`. Solo la devolución manual y posterior a la marca (`riesgoEn`):
 * la que vence por inactividad o por la ventana no dice que alguien la haya atendido. Una marca nueva es posterior y vuelve a proteger.
 */
export function proteccionLevantadaEn(turnoCrudo: unknown, riesgoEn: unknown): number | null {
  const marca = milisegundosDeMomento(riesgoEn);
  const lectura = leerTurno(turnoCrudo);
  if (marca === null || lectura.estado !== 'ok') return null;
  const { responde, motivoDevolucion, devueltoEn } = lectura.turno;
  return responde === 'asistente' && motivoDevolucion === 'manual' && devueltoEn !== undefined && devueltoEn > marca ? devueltoEn : null;
}

/** Hasta cuándo interesa una marca: lo que puede durar una ráfaga (`rafaga.ts`, `VENTANA_PROPIA_MS`). */
const MARCA_RECIENTE_MS = 60_000;

/**
 * Cuándo se puso una marca (`riesgoEn`) reciente que nadie levantó, o `null`. Es la hora exacta (`ts`) del entrante que la trajo: con ella el flujo
 * sabe si vino en uno de los mensajes de la ráfaga que está contestando. Solo viaja en la respuesta al flujo; no va a registros.
 */
export function proteccionMarcadaEn(turnoCrudo: unknown, riesgoEn: unknown, ahoraMs: number): number | null {
  const marca = milisegundosDeMomento(riesgoEn);
  if (marca === null || ahoraMs - marca > MARCA_RECIENTE_MS) return null;
  return proteccionLevantadaEn(turnoCrudo, riesgoEn) === null ? marca : null;
}
