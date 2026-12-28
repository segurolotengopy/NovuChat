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

/** El tope de la consola y de las reglas; el de `mensajes.<id>` las reglas no lo miran. */
const TOPE_MENSAJE = 300;

/** Por qué un texto del comercio no viajaría, aprobado o no; vacío si ninguno. También lo usa `cambiar-dato-consola.mjs`. */
export function motivoDeMensaje(texto: string, campo: string): string {
  if ([...texto].length > TOPE_MENSAJE) return 'largo';
  if (NO_ES_TEXTO.test(texto)) return 'forma';
  if (campo === 'mensajeSaludo' && (!SE_PRESENTA.test(texto) || LO_NIEGA.test(texto))) return 'sin_presentacion';
  return motivoDeRechazo({ textos: { x: texto } });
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
