/**
 * VENCIMIENTO DE UN RECLAMO EN HORAS HÁBILES (P-07, punto 2 del plan).
 *
 * Una función pura, sin Firebase ni reloj: recibe la hora de creación y devuelve
 * el instante en que se cumplen 4 horas hábiles. Es pura a propósito: el cálculo
 * de plazos es donde se equivoca un reloj y la prueba debe poder fijar cualquier
 * fecha sin emulador.
 *
 * HORARIO HÁBIL: lunes a sábado, 08:00 a 20:00, hora de La Paz.
 * La Paz es UTC-4 todo el año (Bolivia no tiene horario de verano), así que la
 * zona se maneja como un desfase fijo y no hace falta una base de zonas.
 *
 * FERIADOS: decisión de Andres (04/12/2026): CUENTAN como hábiles. El parámetro
 * `feriados` existe, vacío por defecto, para que cambiar la decisión no obligue a
 * reescribir el cálculo: basta pasar la lista de fechas `AAAA-MM-DD` (La Paz).
 *
 * GARANTÍA: el resultado nunca es anterior a la creación ni queda fuera del
 * horario hábil (el límite de las 20:00 es inclusivo: 4 h cumplidas justo al
 * cierre vencen a las 20:00).
 */

const MS_HORA = 3_600_000;
const MS_DIA = 24 * MS_HORA;

/** La Paz es UTC-4 fijo. */
export const DESFASE_LA_PAZ_HORAS = -4;
export const HORA_APERTURA = 8;
export const HORA_CIERRE = 20;
export const HORAS_PLAZO_RECLAMO = 4;
/** Días hábiles según `Date#getUTCDay`: 0 domingo, 1 lunes … 6 sábado. Solo el domingo no cuenta. */
export const DIAS_HABILES = Object.freeze([1, 2, 3, 4, 5, 6]);

/** Tope de días recorridos: protege de un bucle sin fin si alguien marca todos los días como feriado. */
const MAX_DIAS_BUSQUEDA = 366;

export interface OpcionesVenceHabil {
  /** Fechas `AAAA-MM-DD` (La Paz) que NO son hábiles. Vacío por defecto: los feriados cuentan. */
  feriados?: readonly string[];
  horasPlazo?: number;
}

const iso = (diaLocal: number): string => new Date(diaLocal * MS_DIA).toISOString().slice(0, 10);

/**
 * Instante (ms desde la época) en que se cumplen `horasPlazo` horas hábiles desde `creadoEnMs`.
 * Lanza si `creadoEnMs` no es un número finito o si no hay ningún día hábil en un año.
 */
export function venceHabil(creadoEnMs: number, opciones: OpcionesVenceHabil = {}): number {
  if (!Number.isFinite(creadoEnMs)) throw new Error('venceHabil: la hora de creación no es un número válido');
  const feriados = new Set(opciones.feriados ?? []);
  const horasPlazo = opciones.horasPlazo ?? HORAS_PLAZO_RECLAMO;
  if (typeof horasPlazo !== 'number' || !Number.isFinite(horasPlazo) || horasPlazo <= 0) {
    throw new Error('venceHabil: horasPlazo debe ser un número finito mayor que 0');
  }
  let restante = horasPlazo * MS_HORA;
  const desfase = DESFASE_LA_PAZ_HORAS * MS_HORA;

  // Se trabaja en «hora local de La Paz como si fuera UTC»: los cortes de día caen en múltiplos de MS_DIA.
  let local = creadoEnMs + desfase;
  for (let i = 0; i <= MAX_DIAS_BUSQUEDA; i++) {
    const dia = Math.floor(local / MS_DIA);
    const diaSemana = new Date(dia * MS_DIA).getUTCDay();
    if (DIAS_HABILES.includes(diaSemana) && !feriados.has(iso(dia))) {
      const apertura = dia * MS_DIA + HORA_APERTURA * MS_HORA;
      const cierre = dia * MS_DIA + HORA_CIERRE * MS_HORA;
      const desde = Math.max(local, apertura);
      if (desde < cierre) {
        const disponible = cierre - desde;
        if (restante <= disponible) return desde + restante - desfase;
        restante -= disponible;
      }
    }
    local = (dia + 1) * MS_DIA;
  }
  throw new Error('venceHabil: no hay días hábiles en el plazo de búsqueda');
}

/**
 * El `venceEn` que fija el servidor al crear un reclamo. Devuelve `null` si el reclamo ya lo trae
 * (idempotencia ante reintentos del disparador). Sin `creadoEn` legible se usa `ahoraMs`.
 */
export function venceEnParaReclamo(
  datos: { venceEn?: unknown; creadoEn?: { toMillis?: () => number } | null },
  ahoraMs: number,
  opciones: OpcionesVenceHabil = {},
): number | null {
  if (datos.venceEn !== undefined && datos.venceEn !== null) return null;
  const creado = typeof datos.creadoEn?.toMillis === 'function' ? datos.creadoEn.toMillis() : ahoraMs;
  return venceHabil(creado, opciones);
}
