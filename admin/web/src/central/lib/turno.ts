/**
 * =============================================================================
 * TURNO: QUIÉN RESPONDE EN UNA CONVERSACIÓN (H2, «Intervención de una persona»)
 * =============================================================================
 *
 * Todo lo que la pantalla DECIDE sobre tomar, devolver y escribir vive acá, en
 * funciones puras y sin Firebase, para probarlo sin navegador (`pruebas/central/turno-*.test.ts`).
 * La única parte con red es `capaTurnoReal` (las tres callables); la pantalla recibe una `CapaTurno`, así que
 * una prueba la reemplaza por una simulada sin tocar la pantalla.
 *
 * CONTRATO (CONTRATO ÚNICO H2, 16/10/2026, §1, §2, §4, §5; los nombres no se cambian acá):
 *   · `tenants/{t}/conversaciones/{wa_…}.turno = { responde: 'persona'|'asistente', tomadoPor, tomadoEn,
 *     actividadPersonaEn, devueltoEn?, motivoDevolucion? }`. Ausente = responde el asistente. LO ESCRIBE SOLO EL SERVIDOR.
 *   · Callables (us-east1): `tomarConversacion`, `devolverConversacion`, `enviarComoPersona`.
 *   · Mensaje saliente de una persona: `autor: 'persona'`, `autorUid`, `estadoEnvio`:
 *     `pendiente → enviando → aceptado | rechazado | incierto`.
 *
 * LA CONSOLA NO DECIDE LÍMITES NI AVISOS: los muestra. Quién puede tomar, el tope de envíos, el plazo de devolución por
 * inactividad y la ventana de Meta los verifica el SERVIDOR; lo que se calcula acá (la cuenta regresiva, qué botón se
 * ve) es solo para no ofrecer lo que el servidor va a rechazar. Un botón escondido no es un permiso negado.
 *
 * LECTURA TOLERANTE. Un `turno` ausente, de otro tipo o con un valor raro es «responde el asistente»: la pantalla nunca
 * afirma que una persona atiende si el documento no lo dice con exactitud.
 *
 * LOS ERRORES SALEN DE `e.code`, NUNCA DE `e.message`: el mensaje de una Function puede traer detalles internos.
 */
import { httpsCallable, type Functions } from 'firebase/functions';
// La regla del turno es de CORE y la consola usa la MISMA que el servidor (Central → Core, hacia abajo): ni una
// cifra ni una comparación duplicadas. Un turno vencido por inactividad o por la ventana, o con fechas rotas, es «asistente».
import {
  INACTIVIDAD_MS, MARGEN_ENVIO_MS, VENTANA_META_MS, inactividadMsDeFicha, leerTurno, pausaAutomaticaDeFicha, personaPuedeEscribirDeFicha, personaPuedeRetomarDeFicha, turnoVigente, ventanaDeMetaAbierta, type Turno,
} from '../../../../functions/src/core/conversacion/turno';

// Las cifras de Retomar (topes y precio de la plantilla) son del PLAN y salen de `planes.ts`: la pantalla no escribe ninguna.
import {
  PLANTILLA_UTILIDAD_USD, TARIFA_DE_RESPALDO, limitesDeRetomar, type Tarifa,
} from '../../../../functions/src/central/cuenta/planes';
import { mensajeDeError } from './mensajeServidor';
import type { Titularidad } from '../../../../functions/src/central/ejes';

export { INACTIVIDAD_MS, MARGEN_ENVIO_MS, VENTANA_META_MS, leerTurno, turnoVigente, ventanaDeMetaAbierta };
export type { Turno };

// ── Constantes (las cifras de límite las pone el servidor; estas son del texto o de la forma) ─────────────

/** Largo máximo del texto de una persona (contrato §2: 1–1.000 caracteres). El servidor vuelve a comprobarlo. */
export const MAX_TEXTO_PERSONA = 1000;
/** Largo de la clave de idempotencia (contrato §2: 16–128 de `[A-Za-z0-9_.:-]`). */
export const CLAVE_MIN = 16;
export const CLAVE_MAX = 128;
/** SOLO PARA EL TEXTO de aviso (minutos), derivado de la constante de Core. */
export const INACTIVIDAD_DEVOLUCION_MIN = INACTIVIDAD_MS / 60_000;
/** Cuánto se espera, tras una respuesta correcta, a que el cambio llegue por el oyente en vivo antes de soltar los botones. */
export const ESPERA_CAMBIO_MS = 4_000;

// ── El turno, leído de la conversación ───────────────────────────────────────

/** La hora del último mensaje del cliente, con la forma que Core espera de una fecha de Firestore. */
const comoMomento = (ms: number | null) => (ms === null ? undefined : { toMillis: () => ms });

/**
 * Quién responde AHORA, con el veredicto del servidor (`turnoVigente`): `Turno` si una persona responde, `null` si
 * responde el asistente por cualquier motivo (sin turno, devuelto, vencido por inactividad o por la ventana, o ilegible).
 * `turnoCrudo` es el campo `turno` tal como vino del documento. Nunca lanza.
 */
export function turnoDeConversacion(
  turnoCrudo: unknown, ultimoEntranteEn: number | null, ahora: number, inactividadMs: number = INACTIVIDAD_MS,
): Turno | null {
  const v = turnoVigente(turnoCrudo, { ultimoEntranteEn: comoMomento(ultimoEntranteEn) }, ahora, inactividadMs);
  if (v.responde !== 'persona') return null;
  const l = leerTurno(turnoCrudo);
  return l.estado === 'ok' ? l.turno : null;
}

export type SituacionTurno = 'asistente' | 'mio' | 'ajeno';

/** Quién responde, visto por quien mira. Sin sesión (`miUid` vacío), una persona siempre es «ajena». */
export function situacionDeTurno(turno: Turno | null, miUid: string | null | undefined): SituacionTurno {
  if (!turno) return 'asistente';
  return miUid && turno.tomadoPor === miUid ? 'mio' : 'ajeno';
}

/** El nombre que se muestra de una persona del negocio, a partir de su documento de `miembros`: el `nombre` (hasta 60); si no, la parte local del correo (hasta 40); si no hay ninguno, `null`. */
export function nombreDeMiembro(d: { nombre?: unknown; correo?: unknown } | null | undefined): string | null {
  const nombre = typeof d?.nombre === 'string' ? d.nombre.trim() : '';
  if (nombre) return nombre.slice(0, 60);
  const correo = typeof d?.correo === 'string' ? d.correo.trim() : '';
  const local = correo.includes('@') ? correo.slice(0, correo.indexOf('@')).trim() : '';
  return local ? local.slice(0, 40) : null;
}

/** «usted» si es quien mira; si no, el nombre de la persona o «otra persona del negocio». NUNCA el uid. */
export function etiquetaPersona(uid: string, miUid: string | null | undefined, nombres: ReadonlyMap<string, string> = new Map()): string {
  if (miUid && uid === miUid) return 'usted';
  return nombres.get(uid) ?? 'otra persona del negocio';
}

/** «Responde una persona (usted)» / «Responde una persona (Nombre)» / «Responde el asistente». */
export function textoEstadoTurno(turno: Turno | null, miUid: string | null | undefined, nombres: ReadonlyMap<string, string> = new Map()): string {
  return turno ? `Responde una persona (${etiquetaPersona(turno.tomadoPor, miUid, nombres)})` : 'Responde el asistente';
}

/** El aviso que acompaña a «Tomar»: lo que pasa con el asistente al tomar y cuándo vuelve. */
export const avisoTomar = (minutos: number = INACTIVIDAD_DEVOLUCION_MIN): string =>
  'Al tomar la conversación, el asistente deja de responder a este cliente. '
  + `Si pasan ${minutos} minutos sin que usted escriba, o se cierra la ventana de 24 h, `
  + 'el asistente retoma con el siguiente mensaje del cliente. '
  + 'La pausa rige desde el siguiente mensaje del cliente: una respuesta que el asistente ya estaba enviando sale igual.';
/** El aviso con el plazo de siempre (30 minutos). */
export const AVISO_TOMAR = avisoTomar();

/**
 * La pausa por persona de ESTE comercio (tanda 3 de Walisuma): si la pausa es automática (al escribir, la conversación
 * queda a cargo de quien escribe) y cuántos minutos de inactividad devuelven la conversación al asistente. Las dos
 * lecturas son las MISMAS funciones de Core que usa el servidor; un valor inválido da 30.
 */
export interface PausaPorPersona { automatica: boolean; inactividadMs: number; minutos: number }
export const SIN_PAUSA_AUTOMATICA: PausaPorPersona = { automatica: false, inactividadMs: INACTIVIDAD_MS, minutos: INACTIVIDAD_DEVOLUCION_MIN };
export function pausaDeFicha(ficha: { readonly pausaAutomaticaPorPersona?: unknown; readonly pausaPorPersonaMin?: unknown } | null | undefined): PausaPorPersona {
  const inactividadMs = inactividadMsDeFicha(ficha);
  return { automatica: pausaAutomaticaDeFicha(ficha), inactividadMs, minutos: inactividadMs / 60_000 };
}

/**
 * Lo que se le dice a quien mira como propietario de NovuChat (sesión de Google con el claim `p`): en vez de callar,
 * se explica por qué no ve «Tomar» ni el cuadro para escribir.
 */
export const AVISO_PROPIETARIO =
  'Está viendo este negocio como propietario de NovuChat (solo lectura). '
  + 'Para tomar o responder conversaciones, salga y entre con su cuenta de administrador del negocio (correo y contraseña).';

/**
 * ¿Se muestra el aviso? Solo al propietario efectivo (`Permisos.propietario` ya exige sesión de Google). Un admin u oper
 * que entra por contraseña, o una persona sin rol, no lo ven: a ellos no les falta nada que explicar.
 */
export const mostrarAvisoPropietario = (propietario: boolean): boolean => propietario === true;

// ── Quién ve qué ─────────────────────────────────────────────────────────────

export interface EntradaAcciones {
  situacion: SituacionTurno;
  /** admin u oper del negocio, y NO el propietario de NovuChat (`puedeGestionarConversaciones`). */
  puedeGestionar: boolean;
  /** El rol de quien mira es admin (puede devolver la conversación de otra persona). */
  esAdmin: boolean;
  /** El comercio está `activo`: con otro estado el servidor rechaza todo, y los controles se ven deshabilitados. */
  comercioActivo: boolean;
  /** La ventana de 24 h está abierta (el servidor rechaza tomar con la ventana cerrada o sin dato). */
  ventanaAbierta: boolean;
  /**
   * El comercio tiene publicada la salida de lo que escribe una persona (`personaPuedeEscribir`, con la pantalla nueva
   * explícita). Falso = fail closed: sin «Tomar» ni cuadro para escribir. Devolver no la necesita (liberar es seguro).
   */
  puedeIntervenir: boolean;
  /** Pausa automática por persona (`pausaAutomaticaDeFicha`): con ella, escribir con el turno libre lo toma. Ausente = apagada. */
  pausaAutomatica?: boolean;
  /** `puedeRetomarDeFicha`: las dos banderas de la ficha. Ausente = no (falla cerrada). */
  puedeRetomar?: boolean;
  /** Consta cuándo escribió el cliente por última vez: sin ese dato no se retoma lo que el cliente nunca inició. */
  ventanaConDato?: boolean;
  /** El cliente pidió que no se le escriba (`noContactar === true`): no se ofrece Retomar. */
  noContactar?: boolean;
  /** El contacto está bloqueado (`bloqueada === true`): no se ofrece Retomar. */
  bloqueada?: boolean;
  /** Cuándo se mandó la última plantilla (`ultimaRetomadaEn` de la conversación). Con `ultimoEntranteEn` y `ahora`, decide si todavía se espera. */
  ultimaRetomadaEn?: number | null;
  /** La hora del último mensaje del cliente (la de la conversación). */
  ultimoEntranteEn?: number | null;
  /** El reloj de la pantalla (ms), para el plazo de `diasEntreRetomadas`. */
  ahora?: number;
  /** `ultimaRetomadaEn` presente pero ilegible: se trata como retomada pendiente (el servidor la rechaza). */
  retomadaIlegible?: boolean;
}

/**
 * ¿Puede una persona de este comercio TOMAR y escribir? (`tenants/{id}`: `consolaConversaciones === 'nueva'` EXPLÍCITO y
 * `personaPuedeEscribir === true`, las mismas dos condiciones del servidor, que además excluye a Bellido). Pura, para probarla.
 * La bandera de salida es la misma función del servidor (`personaPuedeEscribirDeFicha`): no hay dos defaults.
 */
export function puedeIntervenirDeFicha(
  ficha: { readonly consolaConversaciones?: unknown; readonly personaPuedeEscribir?: unknown } | null | undefined,
): boolean {
  return !!ficha && ficha.consolaConversaciones === 'nueva' && personaPuedeEscribirDeFicha(ficha);
}

/**
 * ¿Puede una persona de este comercio RETOMAR una conversación con la ventana cerrada? Lo de intervenir MÁS
 * `personaPuedeRetomar === true` exacto (C2 del contrato de Retomar; la enciende solo Plataforma). Ausente, `false`,
 * `'true'` o `1` = no. La bandera es la MISMA función del servidor (`personaPuedeRetomarDeFicha` de Core), igual que `puedeIntervenirDeFicha`.
 */
export function puedeRetomarDeFicha(
  ficha: { readonly consolaConversaciones?: unknown; readonly personaPuedeEscribir?: unknown; readonly personaPuedeRetomar?: unknown } | null | undefined,
): boolean {
  return puedeIntervenirDeFicha(ficha) && personaPuedeRetomarDeFicha(ficha);
}

export const AVISO_SIN_SALIDA = 'Tomar la conversación y escribir como persona todavía no está activo para su negocio.';

export interface Acciones {
  /** El asistente responde y el comercio no tiene activa la intervención: se explica en vez de ofrecer «Tomar». */
  sinIntervencion: boolean;
  verTomar: boolean;
  /** La tiene otra persona y quien mira puede gestionar e intervenir con la ventana abierta: se ofrece tomarla (envía `reemplazarA`). */
  verTomarDeOtra: boolean;
  sinTomarPorVentana: boolean;
  /** Ventana cerrada, responde el asistente y las dos banderas: se ofrece «Retomar conversación» (plantilla). */
  verRetomar: boolean;
  /** Ya se mandó una plantilla y el cliente no respondió (dentro de `diasEntreRetomadas`): se dice «Esperando la respuesta del cliente». */
  esperandoRetomada: boolean;
  verDevolver: boolean;
  verEscribir: boolean;
  /** Los controles que se ven, ¿se pueden pulsar? Falso con el comercio no activo. */
  habilitados: boolean;
}

/**
 * Los botones que se ofrecen. El propietario y el soporte solo LEEN: sin `puedeGestionar` no se ve ninguno.
 *  · Tomar: solo cuando responde el asistente y la ventana de 24 h está abierta (si no, el servidor lo rechaza).
 *  · Retomar: lo contrario de Tomar (ventana CERRADA) y además las dos banderas, sin «No contactar» ni bloqueo.
 *  · Devolver: quien la tiene, o un admin.
 *  · Escribir: solo quien la tiene (el servidor exige el turno de ESA persona).
 */
/**
 * ¿Ya se mandó una plantilla a este cliente y no respondió? Es la regla `retomadaPendiente` del servidor: `ultimaRetomadaEn`
 * posterior a `ultimoEntranteEn` y dentro de `diasEntreRetomadas` (de `limitesDeRetomar`, del plan). El servidor la vuelve a
 * comprobar; acá solo se evita ofrecer lo que va a rechazar.
 */
export function retomadaPendienteDe(
  ultimaRetomadaEn: number | null | undefined, ultimoEntranteEn: number | null | undefined, ahora: number | undefined,
  ilegible = false,
): boolean {
  if (ilegible) return true;   // un `ultimaRetomadaEn` que no es fecha falla cerrado en el servidor: no se ofrece lo que rechazaría
  if (typeof ultimaRetomadaEn !== 'number' || typeof ultimoEntranteEn !== 'number' || typeof ahora !== 'number') return false;
  const dias = limitesDeRetomar(null, TARIFA_DE_RESPALDO, 'novuchat').diasEntreRetomadas;
  return ultimaRetomadaEn > ultimoEntranteEn && ahora < ultimaRetomadaEn + dias * 24 * 3_600_000;
}

export function accionesDeTurno(a: EntradaAcciones): Acciones {
  if (!a.puedeGestionar) return { sinIntervencion: false, verTomar: false, verTomarDeOtra: false, sinTomarPorVentana: false, verRetomar: false, esperandoRetomada: false, verDevolver: false, verEscribir: false, habilitados: false };
  return {
    sinIntervencion: a.situacion === 'asistente' && !a.puedeIntervenir,
    verTomar: a.situacion === 'asistente' && a.puedeIntervenir && a.ventanaAbierta,
    verTomarDeOtra: a.situacion === 'ajeno' && a.puedeIntervenir && a.ventanaAbierta,
    // «Tomar» escondido por la ventana: la pantalla lo explica en vez de callar.
    sinTomarPorVentana: a.situacion === 'asistente' && a.puedeIntervenir && !a.ventanaAbierta,
    // «Retomar» (plantilla): TODAS las condiciones a la vez. El servidor las vuelve a comprobar (esto no es un permiso).
    verRetomar: a.situacion === 'asistente' && a.puedeIntervenir && a.puedeRetomar === true && a.ventanaConDato === true
      && !a.ventanaAbierta && a.noContactar !== true && a.bloqueada !== true
      && !retomadaPendienteDe(a.ultimaRetomadaEn, a.ultimoEntranteEn, a.ahora, a.retomadaIlegible === true),
    esperandoRetomada: a.situacion === 'asistente' && a.puedeIntervenir && a.puedeRetomar === true && a.ventanaConDato === true
      && !a.ventanaAbierta && a.noContactar !== true && a.bloqueada !== true
      && retomadaPendienteDe(a.ultimaRetomadaEn, a.ultimoEntranteEn, a.ahora, a.retomadaIlegible === true),
    verDevolver: a.situacion === 'mio' || (a.situacion === 'ajeno' && a.esAdmin),
    // Con la pausa automática también escribe quien mira cuando NADIE tiene el turno vigente (situación 'asistente':
    // sin turno, devuelto o vencido); con el turno de otra persona vigente ('ajeno'), no.
    verEscribir: a.puedeIntervenir && (a.situacion === 'mio' || (a.pausaAutomatica === true && a.situacion === 'asistente')),
    habilitados: a.comercioActivo,
  };
}

/**
 * Tras una respuesta correcta del servidor, ¿el oyente en vivo ya trae el cambio? Mientras no, los botones siguen
 * quietos (si se soltaran, un instante se vería «Tomar» en una conversación que ya se tomó).
 */
export function cambioVisible(esperado: 'tomar' | 'devolver', situacion: SituacionTurno): boolean {
  return esperado === 'tomar' ? situacion === 'mio' : situacion === 'asistente';
}

// ── Retomar: esperar al cliente, el aviso de costo y los textos ──────────────

/** Una marca de tiempo de Firestore (`toMillis`) como milisegundos; `null` si no es una fecha. */
const milisDe = (v: unknown): number | null => {
  const f = v && typeof v === 'object' ? (v as { toMillis?: unknown }).toMillis : undefined;
  if (typeof f !== 'function') return null;
  const n = (v as { toMillis: () => unknown }).toMillis();
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
};

/** `turno.retomadoEn` tal como vino del documento (lo escribe solo el servidor); `null` si no consta o no es fecha. */
export function retomadoEnDe(turnoCrudo: unknown): number | null {
  const t = turnoCrudo && typeof turnoCrudo === 'object' && !Array.isArray(turnoCrudo) ? (turnoCrudo as { retomadoEn?: unknown }) : null;
  return t ? milisDe(t.retomadoEn) : null;
}

/**
 * ¿Se retomó y el cliente todavía no respondió? Con la ventana CERRADA, `retomadoEn` y ningún entrante posterior
 * (`retomadoEn >= ultimoEntranteEn`, la misma comparación de Core): se dice «Esperando la respuesta del cliente».
 */
export function esperandoRespuestaDelCliente(retomadoEn: number | null, ultimoEntranteEn: number | null, ahora: number): boolean {
  if (retomadoEn === null || ultimoEntranteEn === null) return false;
  return !ventanaAbiertaParaTomar(ultimoEntranteEn, ahora) && retomadoEn >= ultimoEntranteEn;
}

export const TEXTO_ESPERANDO_CLIENTE =
  'Esperando la respuesta del cliente. Podrá escribirle cuando responda: se abre una ventana de 24 h nueva.';

/** El mensaje de plantilla del hilo: «Plantilla para retomar», sin texto propio (el texto lo pone Meta). */
export const ROTULO_PLANTILLA = 'Plantilla para retomar';
export const esPlantilla = (tipo: unknown): boolean => tipo === 'plantilla';

/**
 * LA CIFRA DEL AVISO, con coma decimal (`0,0113`) y SALIDA DE `planes.ts`: ni este archivo ni la pantalla escriben el precio.
 * En pantalla solo «aprox. USD 0,0113 por envío», sin fuente ni fecha (decisión de Andres, 24/11/2026): la fuente oficial y
 * la fecha de lectura están en el comentario de `PLANTILLA_UTILIDAD_USD` (`planes.ts`) y en `docs/base-comercial.md` §1.
 */
export const cifraDePlantilla = (): string => String(PLANTILLA_UTILIDAD_USD).replace('.', ',');

/**
 * LO QUE LA PANTALLA SABE PARA DECIR QUIÉN PAGA LA PLANTILLA: la tarifa de la cuenta, la titularidad de la línea y la línea.
 * Cualquiera puede faltar (`null`): un operador no puede leer `ejesDeCuenta` (es de admin) y no se afirma lo que no consta.
 */
export interface ContextoDeAviso {
  tarifa: Tarifa | null;
  titularidad: Titularidad | null;
  /** Los últimos 4 caracteres de la línea de la conversación, o `null` si la ficha no la trae o no se halla entre los números. */
  linea: string | null;
}
export const SIN_CONTEXTO_DE_AVISO: ContextoDeAviso = { tarifa: null, titularidad: null, linea: null };

/**
 * El contexto del aviso, de la respuesta de `ejesDeCuenta` y la línea de la conversación (`phoneNumberId` de la ficha).
 * SOLO SE USA LO ESCRITO (`tarifaExplicita`, `titularidadExplicita`): el respaldo por defecto (`meta_incluido`, `novuchat`) no
 * dice quién paga y afirmarlo sería presentar un costo como algo que no es. Sin dato explícito, `null` y texto neutro.
 *  · Si la línea se halla entre los números, rige su titularidad (si está escrita).
 *  · Si no se identifica, rige la del comercio solo cuando TODOS sus números la traen escrita y es la misma; con las dos
 *    titularidades, o con alguna sin escribir, `null`: no se afirma.
 */
export function contextoDeAviso(
  ejes: { tarifa?: unknown; tarifaExplicita?: unknown; numeros?: readonly { phoneNumberId?: unknown; titularidad?: unknown; titularidadExplicita?: unknown }[] } | null | undefined,
  phoneNumberId?: string,
): ContextoDeAviso {
  const tarifa: Tarifa | null = ejes?.tarifaExplicita === true && (ejes.tarifa === 'estandar' || ejes.tarifa === 'meta_incluido') ? ejes.tarifa : null;
  const n = ejes?.numeros;
  if (!Array.isArray(n) || n.length === 0) return { tarifa, titularidad: null, linea: null };
  const escrita = (x: { titularidad?: unknown; titularidadExplicita?: unknown } | undefined): Titularidad | null =>
    x?.titularidadExplicita === true && (x.titularidad === 'comercio' || x.titularidad === 'novuchat') ? x.titularidad : null;
  const suya = phoneNumberId ? n.find((x) => x?.phoneNumberId === phoneNumberId) : undefined;
  if (suya) return { tarifa, titularidad: escrita(suya), linea: phoneNumberId!.slice(-4) };
  const todas = n.map((x) => escrita(x));
  const unica = todas[0] !== null && todas.every((t) => t === todas[0]) ? todas[0]! : null;
  return { tarifa, titularidad: unica, linea: null };
}

/**
 * QUIÉN PAGA LA PLANTILLA (decisión de Andres por botón, 24/11/2026; `planes.ts`, `limitesDeRetomar`): NovuChat la absorbe
 * (D-R2 a) SOLO con `meta_incluido` Y la línea `novuchat`, las dos escritas. Las otras tres combinaciones las paga el comercio:
 * con `estandar` (sea cual sea la línea) o con la línea `comercio` (sea cual sea la tarifa) ya se sabe sin el otro dato. Lo que
 * no alcanza para decidir (`meta_incluido` sin línea conocida, o nada escrito) devuelve `null`: no se afirma quién paga.
 * Las cuatro combinaciones, una por prueba, en `retomar-costo.test.ts`.
 */
export function quienPagaLaPlantilla(c: Pick<ContextoDeAviso, 'tarifa' | 'titularidad'>): 'comercio' | 'novuchat' | null {
  if (c.tarifa === 'meta_incluido' && c.titularidad === 'novuchat') return 'novuchat';
  if (c.tarifa === 'estandar' || c.titularidad === 'comercio') return 'comercio';
  return null;
}

/**
 * El aviso de costo del modal (§1.8 del plan de Retomar). Es la barrera honesta: no se presenta un costo como algo que no es.
 *  · `comercio`: la plantilla tiene un costo aparte para su negocio (por Meta directo o por NovuChat, según la línea).
 *  · `novuchat` (D-R2 a): NovuChat absorbe la plantilla, sin cobrarle al comercio, dentro del límite de envíos.
 *  · sin dato: no se afirma quién paga.
 * Los 20 por día y 100 por mes (`limitesDeRetomar`, del plan) se dicen SIEMPRE como límite de envío de todos los negocios, no
 * como «después se cobra». Si la ficha trae la línea, el aviso la nombra; si no, el texto es genérico.
 */
export function textoAvisoRetomar(contexto: ContextoDeAviso = SIN_CONTEXTO_DE_AVISO): string {
  const l = limitesDeRetomar(null, TARIFA_DE_RESPALDO, 'novuchat');
  const linea = contexto.linea ? ` por la línea terminada en ${contexto.linea}` : '';
  const tarifa = `aprox. USD ${cifraDePlantilla()} por envío`;
  const limite = `Es un límite de envío para todos los negocios: hasta ${l.porDia} por día y ${l.porMes} por mes.`;
  const cierre = 'Si el cliente responde, se abre una conversación nueva que cuenta en su plan.';
  switch (quienPagaLaPlantilla(contexto)) {
    case 'comercio':
      return `Retomar envía una plantilla de WhatsApp${linea} con un costo aparte para su negocio, ${tarifa}. ${limite} ${cierre}`;
    case 'novuchat':
      return `Retomar envía una plantilla de WhatsApp${linea} que Meta cobra, ${tarifa}. NovuChat absorbe ese costo, sin cobrarle a su negocio. ${limite} ${cierre}`;
    default:
      return `Retomar envía una plantilla de WhatsApp${linea} que Meta cobra, ${tarifa}. Según la tarifa y la línea de su negocio, `
        + `este costo puede estar incluido o cobrarse aparte. ${limite} ${cierre}`;
  }
}

/** Lo que dice la casilla que hay que marcar antes de enviar. */
export const TEXTO_CASILLA_RETOMAR = 'Entiendo el costo y quiero enviar la plantilla.';

// ── La ventana de Meta y su cuenta regresiva ─────────────────────────────────

export type EstadoVentanaEnvio = 'sin-dato' | 'abierta' | 'cerrada';
export interface VentanaEnvio { estado: EstadoVentanaEnvio; restanteMs: number }

/**
 * La ventana corre desde `ultimoEntranteEn` (el último mensaje del CLIENTE). No hay respaldo con `ventanaVenceEn`: el
 * contrato (§2) dice que el servidor usa `ultimoEntranteEn` y sin dato rechaza; la consola tampoco ofrece enviar.
 * Dentro del margen de 60 s antes de las 24 h tampoco se ofrece. Un valor del futuro a más de 5 min es dato malo y cuenta como cerrada (igual que en el servidor).
 */
export function ventanaDeEnvio(ultimoEntranteEn: number | null, ahora: number): VentanaEnvio {
  if (ultimoEntranteEn === null || !Number.isFinite(ultimoEntranteEn)) return { estado: 'sin-dato', restanteMs: 0 };
  const restante = Math.min(VENTANA_META_MS, ultimoEntranteEn + VENTANA_META_MS - ahora);
  // La misma pregunta que le hace el servidor (Core), con su margen de 60 s: un «último mensaje» del futuro lejano es dato malo = cerrada.
  if (!ventanaDeMetaAbierta(comoMomento(ultimoEntranteEn), ahora, MARGEN_ENVIO_MS)) return { estado: 'cerrada', restanteMs: Math.max(0, restante) };
  return { estado: 'abierta', restanteMs: restante };
}

/** ¿La ventana está abierta para TOMAR? Core sin margen (el margen de 60 s es del envío). Sin dato o dato malo = cerrada. */
export function ventanaAbiertaParaTomar(ultimoEntranteEn: number | null, ahora: number): boolean {
  return ventanaDeMetaAbierta(comoMomento(ultimoEntranteEn), ahora);
}

/** «03:20:15» (horas, minutos y segundos: es una cuenta regresiva). */
export function textoCuentaRegresiva(restanteMs: number): string {
  const total = Math.max(0, Math.floor(restanteMs / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const dos = (n: number) => String(n).padStart(2, '0');
  return `${dos(h)}:${dos(m)}:${dos(s)}`;
}

/** Por qué no se puede escribir según la ventana (o `null` si se puede). */
export function motivoVentana(v: VentanaEnvio): string | null {
  if (v.estado === 'sin-dato') {
    return 'No consta cuándo escribió el cliente por última vez, así que no se puede saber si la ventana de 24 h de WhatsApp sigue abierta. No se puede enviar.';
  }
  if (v.estado === 'cerrada') {
    return 'La ventana de 24 h de WhatsApp está cerrada: solo se puede escribir cuando el cliente vuelva a escribir.';
  }
  return null;
}

// ── El texto que se escribe ──────────────────────────────────────────────────

export interface EstadoTexto {
  /** Largo con el que se cuenta (el del texto tal como está en el campo). */
  largo: number;
  /** Después de quitar espacios y saltos de los extremos, ¿queda algo? */
  hayTexto: boolean;
  /** Se pasó del máximo. */
  excede: boolean;
  /** Lo que se enviaría (sin espacios de los extremos). */
  texto: string;
}

export function estadoDelTexto(crudo: string): EstadoTexto {
  const texto = crudo.trim();
  return { largo: crudo.length, hayTexto: texto.length > 0, excede: crudo.length > MAX_TEXTO_PERSONA, texto };
}

/** 1000 → «1.000» (a mano: el formato regional de 4 cifras cambia de un navegador a otro). */
const miles = (n: number): string => String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** «123 / 1.000». */
export function textoContador(largo: number): string {
  return `${miles(largo)} / ${miles(MAX_TEXTO_PERSONA)}`;
}

// ── La clave de idempotencia: una por envío lógico ───────────────────────────

const CLAVE_VALIDA = /^[A-Za-z0-9_.:-]{16,128}$/;
export const esClaveValida = (c: unknown): c is string => typeof c === 'string' && CLAVE_VALIDA.test(c);

function aleatorios(n: number): Uint8Array {
  const bytes = new Uint8Array(n);
  globalThis.crypto.getRandomValues(bytes);
  return bytes;
}

/** `env_` y 32 hexadecimales (16 bytes aleatorios): 36 caracteres. `fuente` se reemplaza en las pruebas. */
export function nuevaClave(fuente: (n: number) => Uint8Array = aleatorios): string {
  return 'env_' + [...fuente(16)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** El envío en curso: su texto y su clave. */
export interface Borrador { texto: string; clave: string }

/**
 * La clave de ESTE envío. Mientras el texto sea el mismo que el del intento anterior que no llegó a confirmarse, la clave
 * es la misma (reintentar no duplica); con otro texto es otro envío y la clave es nueva. Cada envío nuevo tiene la suya.
 */
export function claveDelEnvio(previo: Borrador | null, texto: string, generar: () => string = nuevaClave): Borrador {
  if (previo && previo.texto === texto && esClaveValida(previo.clave)) return previo;
  return { texto, clave: generar() };
}

// ── Estado del mensaje saliente de una persona ───────────────────────────────

export type EstadoMensajePersona = 'pendiente' | 'aceptado' | 'rechazado' | 'incierto';

/** `enviando` (interno del servidor) se ve como `pendiente`. Ausente o raro = `null`: no se inventa un estado. */
export function estadoDeMensaje(v: unknown): EstadoMensajePersona | null {
  if (v === 'pendiente' || v === 'enviando') return 'pendiente';
  if (v === 'aceptado' || v === 'rechazado' || v === 'incierto') return v;
  return null;
}

/**
 * Un `pendiente` más viejo que esto ya no se entregará: es `PENDIENTE_MAXIMO_MS` del servidor (2 min,
 * `core/conversacion/salidaPersona.ts`; una prueba exige que sean iguales, porque ese archivo no se puede importar en el navegador).
 */
export const PENDIENTE_CADUCA_MS = 2 * 60_000;
/** Un `enviando` se da por `incierto` a los 2 min de `reclamadoEn` (`ENVIANDO_MAXIMO_MS` del servidor; una prueba exige que sean iguales). */
export const ENVIANDO_CADUCA_MS = 2 * 60_000;
/** Sin «puede reintentar»: la pantalla no tiene botón de reintento, y solo se ofrece lo que se cumple. */
export const TEXTO_CADUCADO = 'No se envió a tiempo';
/** El servidor marcó el mensaje `caducado`: venció antes de poder enviarse; WhatsApp ni lo vio ni lo rechazó. */
export const TEXTO_CADUCO = 'Caducó antes de poder enviarse';

/** Qué estado crudo venció: `pendiente` (nunca reclamado: seguro no salió) o `enviando` (el servidor lo da por `incierto`: pudo llegar). */
export type VencidoDeEnvio = 'pendiente' | 'enviando' | null;

/**
 * ¿Un mensaje lleva demasiado esperando? Se DERIVA de relojes y marcas, sin escribir nada: la caducidad real la escribe el
 * servidor solo cuando el flujo reclama, y si el flujo está apagado nunca llegaría. Recibe el estado CRUDO porque
 * `estadoDeMensaje` junta `enviando` y `pendiente`. Cada uno se mide como lo mide el servidor:
 *  · `pendiente`: desde la creación (`ts`) + `PENDIENTE_CADUCA_MS`.
 *  · `enviando`: desde `reclamadoEn` (cuándo lo tomó el flujo) + `ENVIANDO_CADUCA_MS`; sin `reclamadoEn` no se inventa nada.
 * Sin hora legible no se afecta; los demás estados tampoco.
 *
 * LÍMITE CONOCIDO: el reloj es el del navegador. Uno adelantado 2 min o más puede mostrar «No se envió a tiempo.» de un
 * `pendiente` reciente hasta que llegue el siguiente snapshot. No hay arreglo barato (la consola no calcula el reloj del servidor).
 */
export function vencidoDeEnvio(estadoCrudo: unknown, ts: number, ahora: number, reclamadoEn: number | null = null): VencidoDeEnvio {
  if (!Number.isFinite(ahora)) return null;
  if (estadoCrudo === 'pendiente') {
    return Number.isFinite(ts) && ts > 0 && ahora - ts > PENDIENTE_CADUCA_MS ? 'pendiente' : null;
  }
  if (estadoCrudo === 'enviando') {
    return reclamadoEn !== null && Number.isFinite(reclamadoEn) && reclamadoEn > 0 && ahora - reclamadoEn >= ENVIANDO_CADUCA_MS
      ? 'enviando' : null;
  }
  return null;
}

/**
 * «Aceptado» es que WhatsApp lo recibió para entregarlo: NO es «entregado» ni «leído», y mucho menos dinero acreditado.
 * «Incierto» no se reenvía solo: lo decide la persona.
 */
export function textoEstadoMensaje(e: EstadoMensajePersona, vencido: VencidoDeEnvio = null, codigo?: unknown): string {
  // `caducado` lo escribe el servidor cuando el mensaje esperó demasiado: WhatsApp NUNCA lo vio, así que «WhatsApp no lo
  // aceptó» sería falso. Se dice lo que pasó.
  if (e === 'rechazado' && typeof codigo === 'string' && codigo.trim() === 'caducado') return TEXTO_CADUCO;
  if (e === 'pendiente' && vencido === 'pendiente') return TEXTO_CADUCADO;
  if (e === 'pendiente' && vencido === 'enviando') return TEXTO_INCIERTO;
  switch (e) {
    case 'pendiente': return 'Enviando…';
    case 'aceptado': return 'Enviado a WhatsApp';
    case 'rechazado': return 'WhatsApp no lo aceptó: no se envió';
    case 'incierto': return 'No se pudo confirmar si llegó';
  }
}

/** El rótulo de un mensaje saliente: «Persona (usted)», «Persona (Nombre)» o «Asistente»; `''` si no dice quién lo escribió. */
export function rotuloDeAutor(autor: string, autorUid: string, miUid: string | null | undefined, nombres: ReadonlyMap<string, string> = new Map()): string {
  if (autor === 'persona') return autorUid ? `Persona (${etiquetaPersona(autorUid, miUid, nombres)})` : 'Persona';
  if (autor === 'asistente') return 'Asistente';
  return '';
}

// ── Errores de las callables, por código ─────────────────────────────────────

export type AccionTurno = 'tomar' | 'devolver' | 'enviar' | 'retomar';

/** El código de un error del SDK sin el prefijo `functions/`. Solo Retomar lee `message`, en `mensajeServidor.ts`. */
export function codigoDeError(e: unknown): string {
  const c = e && typeof e === 'object' ? (e as { code?: unknown }).code : undefined;
  return typeof c === 'string' ? c.replace(/^functions\//, '') : '';
}

/** Los `details` estructurados del error (no el `message`): objeto o nada. */
export function detallesDeError(e: unknown): Record<string, unknown> {
  const d = e && typeof e === 'object' ? (e as { details?: unknown }).details : undefined;
  return d && typeof d === 'object' && !Array.isArray(d) ? (d as Record<string, unknown>) : {};
}

/** Segundos de espera que manda el servidor: un entero de 1 a 3.600; lo demás no se usa. */
export function segundosDe(v: unknown): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 3600 ? v : null;
}

/**
 * ¿Después de este error NO se sabe si el servidor llegó a registrar el envío? Sí cuando no hubo respuesta (red, tiempo
 * agotado, error interno): ahí el envío se queda con su clave y repetirlo es seguro, porque el servidor lo reconoce.
 */
export function resultadoDesconocido(codigo: string): boolean {
  return codigo === '' || ['deadline-exceeded', 'unavailable', 'internal', 'unknown', 'cancelled', 'data-loss', 'aborted'].includes(codigo);
}

export const TEXTO_INCIERTO = 'No se pudo confirmar si llegó';

/** El tope de envíos de una persona que se alcanzó (`details.tope`, contrato §8): cada uno se dice distinto. */
export function textoTope(detalles: Record<string, unknown>): string {
  switch (detalles['tope']) {
    case 'minuto': {
      const n = segundosDe(detalles['esperaSegundos']);
      return n === null ? 'Límite de envíos por minuto; intente de nuevo en unos segundos.' : `Límite de envíos por minuto; intente en ${n} s.`;
    }
    case 'conversacion':
      return 'Alcanzó el máximo de mensajes de una persona para esta conversación en esta ventana de 24 h. Esperar unos segundos no lo cambia.';
    case 'dia':
      return 'Alcanzó el máximo de mensajes de personas que el comercio puede enviar por día. Esperar unos segundos no lo cambia.';
    default:
      return 'Alcanzó un límite de envíos. Consulte con su administrador antes de intentar de nuevo.';
  }
}

/** Los códigos que el SDK genera por su cuenta (red, tiempo, interno): su `message` no es del servidor y no se muestra. */
const CODIGOS_DEL_CLIENTE = ['', 'unauthenticated', 'internal', 'unknown', 'cancelled', 'deadline-exceeded', 'data-loss', 'aborted'];

/**
 * Los errores de Retomar muestran el TEXTO DEL SERVIDOR tal cual (`ErroresDeTurno` y `ErroresDeEnvio`): no hay una redacción
 * paralela que se desincronice. El tope por minuto reutiliza `textoTope` (el mismo texto aprobado del envío): el mensaje del
 * servidor no trae los segundos. Sin mensaje (red, sesión vencida) un texto genérico.
 */
export function textoErrorRetomar(codigo: string, detalles: Record<string, unknown> = {}, mensaje = ''): string {
  if (codigo === 'resource-exhausted' && detalles['tope'] === 'minuto') return textoTope(detalles);
  if (codigo === 'unauthenticated') return 'Su sesión venció. Vuelva a ingresar.';
  const m = mensaje.trim();
  if (m !== '' && !CODIGOS_DEL_CLIENTE.includes(codigo)) return m;
  return 'No se pudo retomar la conversación. Intente de nuevo.';
}

/**
 * La espera tras un entrante que el asistente puede estar contestando (14/12/2026). En POSITIVO (sin «no»): dice qué
 * pasa y cuándo se podrá enviar. La pantalla lo repite cada segundo con los segundos que faltan.
 */
export function textoEsperaDeEnvio(segundos: number | null): string {
  return `El asistente puede estar respondiendo el último mensaje del cliente. Podrá enviar ${segundos === null ? 'en unos segundos' : `en ${segundos} s`}.`;
}

/** Los segundos de espera de un rechazo `failed-precondition` con `motivo: 'espera'`; `null` si el error es otro. */
export function esperaDeEnvio(codigo: string, detalles: Record<string, unknown>): number | null {
  return codigo === 'failed-precondition' && detalles['motivo'] === 'espera' ? (segundosDe(detalles['esperaSegundos']) ?? 1) : null;
}

/** El texto que ve la persona, según la acción y el código del error. Los códigos y textos son fijos. */
export function textoErrorTurno(accion: AccionTurno, codigo: string, detalles: Record<string, unknown> = {}, mensaje = '', nombres: ReadonlyMap<string, string> = new Map()): string {
  if (accion === 'retomar') return textoErrorRetomar(codigo, detalles, mensaje);
  if (accion === 'enviar' && resultadoDesconocido(codigo)) {
    return `${TEXTO_INCIERTO}. Revise la conversación. Si vuelve a pulsar «Enviar», se reintenta este mismo envío y no se duplica.`;
  }
  switch (codigo) {
    case 'unauthenticated': return 'Su sesión venció. Vuelva a ingresar.';
    case 'permission-denied':
      return 'No tiene permiso para intervenir en esta conversación, o esta función no está habilitada para su comercio.';
    case 'failed-precondition': {
      // El bloqueo de 45 s tras un mensaje entrante (contrato §9): el servidor manda `motivo: 'espera'`. Es la única
      // causa de failed-precondition que hoy trae un motivo distinguible; las demás se quedan con el texto general.
      if (accion === 'enviar' && detalles['motivo'] === 'espera') {
        return textoEsperaDeEnvio(segundosDe(detalles['esperaSegundos']));
      }
      const otra = typeof detalles['tomadoPor'] === 'string' && detalles['tomadoPor'] !== ''
        ? ` (${etiquetaPersona(detalles['tomadoPor'], null, nombres)})` : '';
      return accion === 'tomar'
        ? (otra ? `No se pudo tomar: ya la tiene otra persona${otra}.`
          : 'No se pudo tomar: la tiene otra persona, o la ventana de 24 h de WhatsApp está cerrada. El estado de arriba dice cuál.')
        : accion === 'devolver'
          ? 'No se pudo devolver: solo quien la atiende, o un administrador, puede hacerlo. El estado de arriba muestra quién responde.'
          : 'No se envió: usted ya no tiene esta conversación, la ventana de 24 h de WhatsApp se cerró, o esa clave de envío ya se usó con otro texto. Revise el estado de arriba.';
    }
    case 'invalid-argument':
      return accion === 'enviar' ? `El mensaje debe tener entre 1 y ${miles(MAX_TEXTO_PERSONA)} caracteres.`
        : 'La conversación no es válida.';
    case 'resource-exhausted':
      return accion === 'enviar' ? textoTope(detalles) : 'Alcanzó el tope de cambios de atención por hora o por día.';
    case 'not-found': return 'La conversación ya no existe, o intervenir todavía no está disponible.';
    default:
      return accion === 'tomar' ? 'No se pudo tomar la conversación. Intente de nuevo.'
        : accion === 'devolver' ? 'No se pudo devolver la conversación. Intente de nuevo.'
          : 'No se pudo enviar el mensaje. Intente de nuevo.';
  }
}

/**
 * Por qué WhatsApp (o el relé) no aceptó un mensaje: texto FIJO por código (`codigoEnvio` del mensaje, contrato §8).
 * Un código que no se conoce no se muestra tal cual: se dice «no lo aceptó» sin inventar el motivo. WM-3037 dice
 * «intente en N s» solo si el servidor mandó los segundos.
 */
export function textoRechazoMeta(codigo: unknown, esperaSegundos?: unknown): string {
  switch (typeof codigo === 'string' ? codigo.trim() : '') {
    case '131047': return 'Pasaron más de 24 horas desde el último mensaje del cliente: WhatsApp ya no admite un mensaje libre.';
    case '130429': return 'WhatsApp recibió demasiados mensajes en poco tiempo. Intente de nuevo en unos minutos.';
    case '131026': return 'WhatsApp no pudo entregarlo: ese número no tiene WhatsApp o no acepta mensajes.';
    case '131049': return 'WhatsApp decidió no entregarlo, para cuidar la experiencia del cliente con muchos mensajes de comercios.';
    case '131051': return 'WhatsApp no admite ese tipo de mensaje.';
    case '131052': return 'WhatsApp no pudo descargar el archivo del mensaje.';
    case '131053': return 'WhatsApp no pudo subir el archivo: formato o tamaño no admitido.';
    case 'caducado': return 'No se envió a tiempo; puede reintentar.';   // el servidor lo emite cuando el mensaje esperó demasiado (reclamarSalidaPersona)
    case 'WM-3037': {
      const n = segundosDe(esperaSegundos);
      return n === null ? 'Límite de envíos; intente de nuevo en unos instantes.' : `Límite de envíos; intente en ${n} s.`;
    }
    default: return 'WhatsApp no aceptó el mensaje.';
  }
}

export type ResultadoEnvio = 'enviado' | 'incierto' | 'fallido';

/**
 * Lo que contestó `enviarComoPersona` (`{ estado, mensajeId? }`). Del documento del envío (§1) vienen `pendiente`
 * (el timbre ya sonó), `enviado`, `incierto` y `fallido`; también se acepta `aceptado`. Una respuesta que no se entiende
 * se trata como `incierto`: no se afirma que llegó lo que no se sabe.
 */
export function interpretarEnvio(respuesta: unknown): ResultadoEnvio {
  const e = respuesta && typeof respuesta === 'object' ? (respuesta as { estado?: unknown }).estado : undefined;
  if (e === 'pendiente' || e === 'enviado' || e === 'aceptado') return 'enviado';
  if (e === 'fallido' || e === 'rechazado') return 'fallido';
  return 'incierto';
}

// ── Un envío completo: clave, llamada y qué hacer con lo que contestó ────────

export type SalidaEnvio =
  | { tipo: 'enviado' }
  | { tipo: 'incierto' }
  | { tipo: 'fallido' }
  | { tipo: 'error'; codigo: string; texto: string; desconocido: boolean; esperaSegundos?: number };

export interface ResultadoDeEnvio {
  salida: SalidaEnvio;
  /** El envío que queda abierto: con su clave, para reintentarlo sin duplicar. `null` = el envío quedó cerrado. */
  borrador: Borrador | null;
  /** La clave con la que SE LLAMÓ (para comprobar que el reintento usa la misma). */
  clave: string;
}

/**
 * Hace UN intento de envío. La clave es la del borrador previo si el texto no cambió (reintento del mismo envío) o una
 * nueva. Si el servidor contestó (cualquier respuesta, o un error con código que no deja dudas), el envío queda cerrado;
 * si NO hubo respuesta (red, tiempo agotado, error interno), queda abierto con su clave: reintentar es seguro porque
 * el servidor reconoce la clave. NUNCA reintenta por su cuenta, ni siquiera un `incierto`.
 */
export async function ejecutarEnvio(
  capa: CapaTurno, entrada: EntradaTurno & { texto: string }, previo: Borrador | null, generar: () => string = nuevaClave,
): Promise<ResultadoDeEnvio> {
  const b = claveDelEnvio(previo, entrada.texto, generar);
  try {
    const respuesta = await capa.enviar({
      tenantId: entrada.tenantId, conversacionId: entrada.conversacionId, texto: b.texto, claveIdempotencia: b.clave,
    });
    return { salida: { tipo: interpretarEnvio(respuesta) }, borrador: null, clave: b.clave };
  } catch (e) {
    const codigo = codigoDeError(e);
    const desconocido = resultadoDesconocido(codigo);
    const detalles = detallesDeError(e);
    const espera = esperaDeEnvio(codigo, detalles);
    return {
      salida: { tipo: 'error', codigo, texto: textoErrorTurno('enviar', codigo, detalles), desconocido, ...(espera !== null ? { esperaSegundos: espera } : {}) },
      borrador: desconocido ? b : null, clave: b.clave,
    };
  }
}

/**
 * Hace UN intento de retomar. `clave` es la del intento anterior que no llegó a confirmarse (reintentar es seguro: el servidor
 * reconoce la misma clave con la misma huella y no manda otra plantilla) o `null` para una nueva. Devuelve la clave con la que
 * se llamó y si queda ABIERTA (sin respuesta del servidor: red, tiempo agotado) para reutilizarla. Nunca reintenta solo.
 * Se llama SOLO tras la confirmación del aviso de costo (la casilla): la pantalla no llega acá sin ella.
 */
export async function ejecutarRetomar(
  capa: CapaTurno, entrada: EntradaTurno, clave: string | null, generar: () => string = nuevaClave,
): Promise<{ salida: SalidaEnvio; clave: string; abierta: boolean }> {
  const usada = clave !== null && esClaveValida(clave) ? clave : generar();
  try {
    const respuesta = await capa.retomar({ tenantId: entrada.tenantId, conversacionId: entrada.conversacionId, claveIdempotencia: usada });
    return { salida: { tipo: interpretarEnvio(respuesta) }, clave: usada, abierta: false };
  } catch (e) {
    const codigo = codigoDeError(e);
    const desconocido = resultadoDesconocido(codigo);
    return {
      salida: { tipo: 'error', codigo, texto: textoErrorTurno('retomar', codigo, detallesDeError(e), mensajeDeError(e)), desconocido },
      clave: usada, abierta: desconocido,
    };
  }
}

// ── La capa que habla con el servidor (simulable en las pruebas) ─────────────

export interface EntradaTurno { tenantId: string; conversacionId: string }
/** `reemplazarA`: el uid de quien la pantalla vio que la tiene; si ya no coincide, el servidor responde `ocupada`. */
export interface EntradaTomar extends EntradaTurno { reemplazarA?: string }
export interface EntradaEnvio extends EntradaTurno { texto: string; claveIdempotencia: string }
/** Retomar: SOLO estos tres campos (C3). Nunca un teléfono ni un texto: la plantilla y el destinatario los pone el servidor. */
export interface EntradaRetomar extends EntradaTurno { claveIdempotencia: string }

export interface CapaTurno {
  tomar(e: EntradaTomar): Promise<unknown>;
  devolver(e: EntradaTurno): Promise<unknown>;
  enviar(e: EntradaEnvio): Promise<unknown>;
  retomar(e: EntradaRetomar): Promise<unknown>;
}

/** Las callables de Core (tomar, devolver, enviar y retomar) (región us-east1, la de `funciones`). Cada una recibe solo lo del contrato. */
export function capaTurnoReal(funciones: Functions): CapaTurno {
  return {
    tomar: async (e) => (await httpsCallable<EntradaTomar, unknown>(funciones, 'tomarConversacion')(
      e.reemplazarA ? { tenantId: e.tenantId, conversacionId: e.conversacionId, reemplazarA: e.reemplazarA }
        : { tenantId: e.tenantId, conversacionId: e.conversacionId })).data,
    devolver: async (e) => (await httpsCallable<EntradaTurno, unknown>(funciones, 'devolverConversacion')(
      { tenantId: e.tenantId, conversacionId: e.conversacionId })).data,
    enviar: async (e) => (await httpsCallable<EntradaEnvio, unknown>(funciones, 'enviarComoPersona')(
      { tenantId: e.tenantId, conversacionId: e.conversacionId, texto: e.texto, claveIdempotencia: e.claveIdempotencia })).data,
    retomar: async (e) => (await httpsCallable<EntradaRetomar, unknown>(funciones, 'retomarConversacion')(
      { tenantId: e.tenantId, conversacionId: e.conversacionId, claveIdempotencia: e.claveIdempotencia })).data,
  };
}
