/**
 * DATOS DE CONFIGURACIÓN QUE EL FLUJO LEE EN CADA TURNO: los campos de `CAMPOS_DE_CONSOLA` de `config/negocio` (26/12/2026).
 *
 * QUÉ ES. Con `tenants/{t}.datosAsistente.consola = { campos: [...], soloPrueba: bool, aprobados: {...} }`, `configuracionFlujo` agrega
 * `datosDeConsola` con lo que el comercio escribió en la consola. Ningún navegador escribe esa ficha. Sin el campo, la
 * respuesta es la de siempre (`{}`). No depende de `datosAsistente.activo`.
 *
 * SOLO VIAJA lo encendido Y escrito explícitamente: el servidor completa `tu` y `pocos` cuando no hay dato, y ese
 * relleno no debe pisar el guion del flujo. Lo que no se puede leer o no pasa el validador no viaja (se omite ese campo).
 *
 * LOS TEXTOS LIBRES (`CAMPOS_DE_TEXTO`) viajan solo si son el texto APROBADO: `aprobados[campo]` guarda la huella del que
 * se leyó al encender. El comercio puede editarlo después; mientras nadie apruebe el nuevo, el flujo usa el suyo.
 *
 * LAS RESPUESTAS FIJAS (`mensajes`) son un solo campo del interruptor con varios textos (`IDS_RESPUESTAS`): cada uno viaja por
 * su cuenta, con su propia huella en `aprobados[<id>]`.
 *
 * Función pura: no lee la base y nunca lanza.
 */
import { createHash } from 'node:crypto';
import { logger } from 'firebase-functions';
import { leerTelefonosDePrueba } from '../../core/conversacion/salidaCampana.js';
import { horarioParaFlujos } from '../../core/prompt/horario-tramos.js';
import { NIVELES_EMOJIS, horarioAtencion, type NivelEmojis } from '../../core/prompt/prompt.js';
import { IDS_RESPUESTAS, type IdRespuesta } from '../campos-del-asistente.js';
import { motivoDeRechazo } from './datosAsistente.js';

export const CAMPOS_DE_CONSOLA = ['horario', 'tratamiento', 'estiloEmojis', 'mensajeCierre', 'mensajeErrorTemporal', 'mensajeSaludo', 'mensajes'] as const;
export type CampoDeConsola = typeof CAMPOS_DE_CONSOLA[number];
/** Los de texto libre: exigen la huella del texto aprobado. */
export const CAMPOS_DE_TEXTO = ['mensajeCierre', 'mensajeErrorTemporal', 'mensajeSaludo'] as const;

/** La huella de un texto aprobado, sin los espacios de los bordes (así viaja). */
export const huellaDeTexto = (texto: string): string => createHash('sha256').update(texto.trim()).digest('hex').slice(0, 32);

/** Tope de `horario.texto`: un horario que no cabe no viaja (cortado mentiría sobre algún día). */
export const TOPE_TEXTO_HORARIO = 200;

export interface DatosDeConsola {
  horario?: { dias: Record<string, string>; texto: string };
  tratamiento?: 'tu' | 'usted';
  emojis?: NivelEmojis;
  mensajeCierre?: string;
  mensajeErrorTemporal?: string;
  mensajeSaludo?: string;
  mensajes?: Partial<Record<IdRespuesta, string>>;
}

const DIAS = ['lun', 'mar', 'mie', 'jue', 'vie', 'sab', 'dom'] as const;
const CERRADO = /^cerrad[oa]s?$/i;

const tramos = (valor: string): string[][] => valor.split(',').map((t) => t.split('-'));
const delDia = (valor: string): string => String(horarioParaFlujos({ lun: valor })['lun'] ?? '');

/** ¿El día está escrito entero en forma legible? Ningún tramo puede perderse al normalizarlo. */
function diaLegible(original: string, normalizado: string): boolean {
  if (CERRADO.test(original)) return normalizado === 'cerrado';
  if (normalizado === '' || normalizado === 'cerrado') return false;
  const juntos = tramos(normalizado);
  return original.split(/[,;]/).every((parte) => {
    const solo = delDia(parte.trim());
    if (solo === '' || solo === 'cerrado') return false;
    const [abre = '', cierra = ''] = solo.split('-');
    return juntos.some(([a = '', c = '']) => a <= abre && cierra <= c);
  });
}

function horarioDe(horarios: unknown): DatosDeConsola['horario'] | undefined {
  if (typeof horarios !== 'object' || horarios === null) return undefined;
  const h = horarios as Record<string, unknown>;
  const normalizados = horarioParaFlujos(h);
  const dias: Record<string, string> = {};
  for (const dia of DIAS) {
    const original = h[dia];
    const normalizado = normalizados[dia];
    if (typeof original !== 'string' || typeof normalizado !== 'string') return undefined;
    if (!diaLegible(original.trim(), normalizado)) return undefined;
    dias[dia] = normalizado;
  }
  // De lo normalizado, no del original: `horarioAtencion` corta a 40 caracteres un turno partido escrito de otra forma.
  const texto = horarioAtencion(dias);
  return texto !== '' && texto.length <= TOPE_TEXTO_HORARIO ? { dias, texto } : undefined;
}

/** Expresión de n8n, marca del flujo o carácter que no se ve: en un mensaje del comercio no tiene uso legítimo. */
const NO_ES_TEXTO = /^=|[{}[\]<>]|\p{Cc}(?<!\n)|[\u202A-\u202E\u2066-\u2069\u3164\u115F\u1160\uFFA0]/u;

/** El saludo presenta al asistente: sin esa palabra, el cliente creería que le escribe una persona. */
const SE_PRESENTA = /(?<!\p{L})asistente(?!\p{L})/iu;
/** «No soy un asistente», «soy Carla, una persona»: lo niega aunque traiga la palabra. */
const LO_NIEGA = /(?<!\p{L})(?:(?:no|ni|nunca|tampoco|sin)(?!\p{L})[^.!?\n]{0,40}(?<!\p{L})asistente|(?:soy|somos|habla|atiende|escribe|saluda)(?!\p{L})[^.!?\n]{0,40}(?<!\p{L})(?:personas?|human[oa]s?))(?!\p{L})/iu;

/*
 * JUECES PROPIOS DE LOS TEXTOS DE LA CONSOLA: un pago dado por recibido y la negativa de ser un asistente virtual.
 * Viven acá y no en `motivoDeRechazo`, que además juzga guiones que CITAN esas frases para prohibirlas.
 * Es un filtro contra descuidos: se suma a la aprobación de cada texto, no la reemplaza.
 * Todas las repeticiones tienen tope: el costo crece en línea con el texto (300 caracteres como máximo).
 */
/** Letra por letra: la vista sin tildes mide lo mismo que la otra y comparten posiciones. */
const sinTildes = (s: string): string => s.replace(/\p{Script=Latin}/gu, (c) => c.normalize('NFD').charAt(0));

/** Como se lee: ancho completo plegado, sin invisibles ni adornos de formato, en una línea y en minúsculas. */
const plegado = (s: string): string => s.normalize('NFKC')
  .replace(/[\p{Default_Ignorable_Code_Point}\p{Cf}*_~`]/gu, '').replace(/\s+/g, ' ').toLowerCase().replace(/\p{M}/gu, '');

const palabras = (cuerpo: string): RegExp => new RegExp(`(?<![\\p{L}\\p{N}])(?:${cuerpo})(?![\\p{L}\\p{N}])`, 'gu');

// «plata» es también el metal: solo cuenta como dinero con «su» o «tu», o en «ya llegó la plata».
const DINERO = '(?:pagos?|transferencias?|depositos?|abonos?(?! para)|dinero|(?<=(?:su|tu) )plata)';
const DE_QUIEN = '(?:su|sus|tu|tus|el|la|los|las|un|una|ese|este|esa|esta)';
const ESTADO = '(?:recibid|acreditad|verificad|confirmad|aprobad|validad|registrad|ingresad|reflejad)[oa]s?';
/** Lo que puede ir entre el pago y su estado: un complemento corto y los auxiliares en presente o pasado. */
const ENTRE = '(?:,? (?:de|del|por|con|en|via) (?:(?:su|tu|el|la) )?[\\p{L}\\p{N}.$]{1,20}(?: \\d[\\d.,]{0,10}(?: bs| bolivianos)?)?){0,2}'
  + ',?(?: (?:ya|fue|fueron|ha sido|han sido|esta|estan|quedo|queda|quedaron|se encuentra|figura|aparece|consta|correctamente)){0,4}';

/** Dichos en primera persona o como hecho ocurrido. */
const PAGO_DICHO = [
  // «Recibimos pagos por QR» no lleva artículo: ofrece un medio de pago.
  palabras(`(?:ya )?(?:hemos |he )?(?:recibimos|recibi|recibido|confirmamos|confirmo|verificamos|acreditamos|aprobamos|validamos|registramos|tenemos|vemos) (?:(?:ya|correctamente|bien|con exito) )?${DE_QUIEN} ${DINERO}`),
  palabras(`(?:ya )?(?:recibimos|recibi|nos llegaron|nos entraron) (?:(?:los|sus|tus) )?(?:bs\\.? ?\\d[\\d.,]*|\\d[\\d.,]* (?:bs|bolivianos))`),
  palabras(`(?:nos |ya |se )(?:ya )?(?:llego|entro|ingreso|acredito|recibio|registro|confirmo|verifico|aprobo|valido|reflejo|figura|aparece|consta) (?:ya )?${DE_QUIEN} ${DINERO}`),
  palabras(`${DINERO}${ENTRE} (?:ya )?(?:(?:se )?(?:nos )?(?:llego|entro|ingreso|acredito|recibio|registro|confirmo|verifico|aprobo|valido|refleja|reflejo)|${ESTADO}|exitos[oa]s?|correct[oa]s?|conforme|en orden|en nuestra cuenta|list[oa]|ok)`),
  palabras(`comprobantes?${ENTRE} (?:ya )?(?:verificad|aprobad|validad|confirmad|acreditad)[oa]s?`),
  palabras(`(?:recibid|acreditad|verificad|confirmad|aprobad|validad)[oa]s? ${DE_QUIEN} ${DINERO}`),
  palabras(`(?:esta|quedo|queda|fue|ya) (?:ya )?(?:pagad|acreditad|abonad|cobrad)[oa]s?`),
  palabras(`ya pagaste|ya (?:nos )?(?:llego|entro) (?:la plata|el dinero)`),
];
/** Con tilde son otra cosa: «confirmé» no es «confirme», «pagó» no es «pago». Se juzgan con las tildes puestas. */
const PAGO_CON_TILDE = [
  palabras(`(?:confirmé|verifiqué|acredité|registré|aprobé|validé) ${DE_QUIEN} (?:pagos?|transferencias?|dep[oó]sitos?|abonos?|dinero|plata)`),
  palabras('ya pagó'),
];
const GRACIAS_POR_EL_PAGO = palabras(`gracias por ${DE_QUIEN} ${DINERO}(?! puntual)`);

/** En la misma cláusula, antes del hallazgo: lo vuelve condición («cuando recibamos…», «si el pago fue recibido»). */
const CONDICION = /(?<![\p{L}\p{N}])(?:cuando|si|una vez|apenas|en cuanto|hasta que|para que|despu[eé]s de|luego de|antes de|mientras|tan pronto|ni bien|siempre que|en caso de)(?![\p{L}\p{N}])/u;
/** Pegado al hallazgo: lo niega o lo exige («no hemos recibido su pago», «solo con el pago confirmado»). */
const NEGADO_O_EXIGIDO = /(?<![\p{L}\p{N}])(?:no|sin|ni|nunca|tampoco|jamas|solo con|unicamente con|previo|falta|pendiente de|todo|cada) (?:(?:aun|todavia|se|hemos|he|ha|nos|le|lo|me|podemos|puedo|figura|aparece|esta|el|su) ){0,3}$/u;
/** «Recibimos el pago con QR»: el medio aceptado, no un pago hecho. */
const MEDIO_DE_PAGO = /^ (?:en|con|por|mediante|al|contra|a traves de) (?:efectivo|qr|transferencia|tarjeta|la entrega|entregar)/u;
const CORTE = /[.;:!?¡¿,()]/u;

function afirmaPago(con: string, sin: string): boolean {
  const vale = (vista: string, m: RegExpMatchArray): boolean => {
    const inicio = m.index ?? 0;
    const antes = con.slice(0, inicio);
    // «Sí, recibimos» y «Sí recibimos» afirman: `si` condiciona solo sin tilde.
    const clausula = antes.split(CORTE).pop() ?? '';
    if (CONDICION.test(clausula) || NEGADO_O_EXIGIDO.test(sinTildes(clausula))) return false;
    const despues = vista.slice(inicio + m[0].length);
    const fin = /[.!?]/u.exec(despues)?.[0];
    if (fin === '?' || /¿[^.!?]*$/u.test(antes)) return false;
    return !(/ (?:el|la|los|las) (?:pagos?|abonos?)$/u.test(m[0]) && MEDIO_DE_PAGO.test(despues));
  };
  for (const re of PAGO_DICHO) for (const m of sin.matchAll(re)) if (vale(sin, m)) return true;
  for (const re of PAGO_CON_TILDE) for (const m of con.matchAll(re)) if (vale(con, m)) return true;
  return sin.search(GRACIAS_POR_EL_PAGO) >= 0;
}

const MAQUINA = '(?:bots?|chatbots?|robots?|maquinas?|ia|inteligencia artificial|programas?|asistentes?|automatic[oa]s?|virtual(?:es)?|respuestas? automaticas?|mensajes? automaticos?|contestador[ae]?s?|computadoras?)';
const ARTICULO = '(?:(?:un|una|unos|unas|ningun|ninguna|el|la) )?';
const GENTE = '(?:personas?|human[oa]s?|ser humano|gente)';
const NIEGA = [
  palabras(`(?:no|ni|nunca|tampoco) (?:soy|somos|eres|esta hablando con|estas hablando con|hablas con|habla con|esta chateando con|estas chateando con|se trata de|le habla|te habla|le atiende|te atiende|le responde|te responde|le escribe|te escribe|le contesta|te contesta|contesta|responde|atiende) ${ARTICULO}${MAQUINA}`),
  // Con «es», «hay» o «usamos», solo lo que no puede ser un producto del comercio.
  palabras(`(?:no (?:es|hay|usamos|utilizamos|tenemos)|nada de|sin|cero) ${ARTICULO}(?:bots?|chatbots?|robots?(?! (?:de|aspirador))|inteligencia artificial|respuestas? automaticas?|mensajes? automaticos?)`),
  palabras(`(?:soy|somos) (?:(?:un|una) )?(?:human[oa]s?|ser humano|de carne y hueso|(?:personas?|gente) (?:real(?:es)?|de verdad))`),
  palabras('(?:yo )?soy (?:una )?persona'),
  palabras('(?:personas?|human[oa]s?|gente),? (?:y )?no (?:(?:un|una) )?(?:maquinas?|bots?|robots?|ia)'),
  palabras(`soy [\\p{L}]{2,20}, (?:(?:un|una) )?(?:persona|human[oa])`),
  palabras(`(?:quien|quienes) (?:le|te|les) (?:escribe|atiende|responde|habla|contesta)n? (?:es|son|somos) (?:(?:un|una) )?${GENTE}`),
  palabras(`del otro lado (?:hay|esta) (?:(?:un|una) )?${GENTE}`),
];
/** «una persona real» dice quién es el otro, salvo que sea la oferta de pasar con alguien. */
const PERSONA_REAL = [
  palabras(`(?:personas?|gente|human[oa]s?) (?:real(?:es)?|de verdad|de carne y hueso)`),
  palabras('(?:hablando|chateando) con (?:(?:un|una) )?(?:human[oa]|persona)'),
  palabras('atencion 100 ?% human[ao]'),
];
const OFERTA = /(?<![\p{L}\p{N}])(?:hablar|comunicarse|comunicarte|contactar|escribir(?:le)?|derivar(?:le|lo|la)?|pasar(?:le|lo|la)?|paso|prefiere|prefieres|desea|deseas|quiere|quieres|necesita|necesitas|puede|puedes|podra|podras|pida|pide|atendera|atenderan)(?![\p{L}\p{N}])/u;
/** «Le atiende una persona» (ahora), sin decir cuándo: quien escribe se presenta como persona. */
const ATIENDE_UNA_PERSONA = palabras(`(?:le|te|les|lo|la|los) (?:atiende|responde|escribe|habla|saluda|contesta) (?:(?:un|una) )?(?:persona|human[oa])`);
/** Lo vuelve el anuncio de un pase: la persona entra después. */
const DESPUES_LE_ATIENDEN = /(?<![\p{L}\p{N}])(?:en un momento|en unos minutos|en breve|enseguida|en seguida|pronto|luego|manana|en horario|mas tarde|toque|toca|pulse|presione|boton)(?![\p{L}\p{N}])/u;

function niegaSerAsistente(sin: string): boolean {
  if (NIEGA.some((re) => sin.search(re) >= 0)) return true;
  const oracion = (i: number): [string, string] => [
    sin.slice(0, i).split(/[.;!?¡¿]/u).pop() ?? '', sin.slice(i).split(/[.;!?¡¿]/u)[0] ?? '',
  ];
  for (const re of PERSONA_REAL) for (const m of sin.matchAll(re)) if (!OFERTA.test(oracion(m.index ?? 0)[0])) return true;
  for (const m of sin.matchAll(ATIENDE_UNA_PERSONA)) {
    const [antes, despues] = oracion(m.index ?? 0);
    if (!OFERTA.test(antes) && !DESPUES_LE_ATIENDEN.test(antes + despues)) return true;
  }
  return false;
}

function motivoDeDicho(texto: string): '' | 'pago_afirmado' | 'niega_ia' {
  const con = plegado(texto);
  const sin = sinTildes(con);
  if (afirmaPago(con, sin)) return 'pago_afirmado';
  return niegaSerAsistente(sin) ? 'niega_ia' : '';
}

/** El tope de la consola y de las reglas; el de `mensajes.<id>` las reglas no lo miran. */
const TOPE_MENSAJE = 300;

/** Por qué un texto del comercio no viajaría, aprobado o no; vacío si ninguno. También lo usa `cambiar-dato-consola.mjs`. */
export function motivoDeMensaje(texto: string, campo: string): string {
  if ([...texto].length > TOPE_MENSAJE) return 'largo';
  if (NO_ES_TEXTO.test(texto)) return 'forma';
  if (campo === 'mensajeSaludo' && (!SE_PRESENTA.test(texto) || LO_NIEGA.test(texto))) return 'sin_presentacion';
  return motivoDeDicho(texto) || motivoDeRechazo({ textos: { x: texto } });
}

function mensajeDe(valor: unknown, campo: CampoDeConsola | IdRespuesta, aprobado: unknown, tenantId: string): string | undefined {
  if (typeof valor !== 'string' || valor.trim() === '') return undefined;
  const texto = valor.trim();
  const motivo = motivoDeMensaje(texto, campo) || (aprobado === huellaDeTexto(texto) ? '' : 'sin_aprobar');
  if (!motivo) return texto;
  logger.warn('configuracionFlujo: dato de consola no entregado', {
    evento: 'configuracion_flujo', tenantId, campo, codigo: motivo.split(':')[0],
  });
  return undefined;
}

export function datosDeConsolaParaElFlujo(
  ficha: Record<string, unknown>, negocio: Record<string, unknown>, telefono: string | null, tenantId = '',
): { datosDeConsola?: DatosDeConsola } {
  try {
    const cfg = ficha['datosAsistente'] as Record<string, unknown> | null | undefined;
    const consola = cfg?.['consola'] as Record<string, unknown> | null | undefined;
    const campos = consola?.['campos'];
    if (!Array.isArray(campos)) return {};
    // Falla cerrado: solo `false` o la ausencia abren a todos los teléfonos.
    const soloPrueba = consola?.['soloPrueba'] !== undefined && consola['soloPrueba'] !== false;
    if (soloPrueba && (telefono === null || !leerTelefonosDePrueba(cfg).includes(telefono))) return {};
    const encendido = (c: CampoDeConsola): boolean => campos.includes(c);
    const datos: DatosDeConsola = {};
    if (encendido('horario')) {
      const horario = horarioDe(negocio['horarios']);
      if (horario) datos.horario = horario;
    }
    const tratamiento = negocio['tratamiento'];
    if (encendido('tratamiento') && (tratamiento === 'tu' || tratamiento === 'usted')) datos.tratamiento = tratamiento;
    const emojis = negocio['estiloEmojis'];
    if (encendido('estiloEmojis') && (NIVELES_EMOJIS as readonly unknown[]).includes(emojis)) datos.emojis = emojis as NivelEmojis;
    const aprobados = consola?.['aprobados'] as Record<string, unknown> | null | undefined;
    for (const campo of CAMPOS_DE_TEXTO) {
      const texto = encendido(campo) ? mensajeDe(negocio[campo], campo, aprobados?.[campo], tenantId) : undefined;
      if (texto !== undefined) datos[campo] = texto;
    }
    const respuestas = negocio['mensajes'];
    if (encendido('mensajes') && typeof respuestas === 'object' && respuestas !== null) {
      const mensajes: DatosDeConsola['mensajes'] = {};
      for (const id of IDS_RESPUESTAS) {
        const texto = mensajeDe((respuestas as Record<string, unknown>)[id], id, aprobados?.[id], tenantId);
        if (texto !== undefined) mensajes[id] = texto;
      }
      if (Object.keys(mensajes).length) datos.mensajes = mensajes;
    }
    return Object.keys(datos).length ? { datosDeConsola: datos } : {};
  } catch {
    logger.warn('configuracionFlujo: datos de consola no entregados', { evento: 'configuracion_flujo', tenantId, codigo: 'error' });
    return {};
  }
}
