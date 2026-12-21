/**
 * =============================================================================
 * RECORDATORIOS CON FECHA (Plataforma): piezas puras, sin ningún import
 * =============================================================================
 *
 * Lo que vence y no es un QR de un comercio (llaves, claves, excepciones, promociones) se guarda en el documento
 * `plataforma/recordatoriosConFecha`, campo `items`: un mapa `id -> { que, vence, renovar, actualizadoEl }`. Lo escribe
 * solo `scripts/plataforma/recordatorios-con-fecha.mjs`; el barrido diario de `vencimientos.ts` lo lee y avisa.
 *
 * Este módulo NO importa nada a propósito: lo cargan tanto `vencimientos.ts` como el script (que no puede tener
 * `firebase-admin` ni tipos), así la validación existe una sola vez. Por eso tampoco usa enumeraciones, espacios de
 * nombres ni propiedades de parámetro: tiene que poder cargarse quitando solo los tipos.
 *
 * FECHA: `aaaa-mm-dd` del calendario de La Paz (UTC-4 fijo), válida hasta las 23:59:59 de ese día. `vence: null`
 * quiere decir que falta la fecha.
 *
 * PRIVACIDAD: los códigos de problema son fijos y nunca llevan el texto evaluado.
 */
export const DOC_RECORDATORIOS = 'plataforma/recordatoriosConFecha';
export const ID_RECORDATORIO = /^[a-z0-9][a-z0-9-]{2,59}$/;
export const MAX_RECORDATORIOS = 50;
export const LARGO_QUE = { min: 3, max: 120 } as const;
export const LARGO_RENOVAR = { min: 3, max: 160 } as const;
export const AVISO_DIAS_RECORDATORIO = 7;

export type EstadoRecordatorio = 'por_vencer' | 'vencido' | 'fecha_faltante' | 'mal_escrito';
export interface Recordatorio { que: string; vence: string | null; renovar: string; actualizadoEl: string }
export interface AlertaRecordatorio { id: string; estado: EstadoRecordatorio; dias: number | null; que: string | null; renovar: string | null }

const DIA_MS = 86_400_000;
const LA_PAZ_MS = 4 * 3_600_000;
const PREFIJOS_SECRETO = /(?:\bre_|\bBearer\s|\bgh[pousr]_|\bgithub_pat_|\bAKIA|\bAIza|\bxox|\bEAA|\beyJ|\bsk-|\bn8n_api|-----BEGIN)/i;
const PALABRA_LARGA = /[A-Za-z0-9+/=_-]{32,}/;
const PALABRA_LARGA_ESTRICTA = /[A-Za-z0-9]{32,}/;
const DIGITOS_7 = /\p{Nd}{7,}/u;

// ---------------------------------------------------------------------------
// BARRERA DE ESCRITURA AL MENOS TAN ESTRICTA COMO LA DE ENVÍO
// El servidor retiene un texto con `detectar` (`alertaContenido.ts`); el script no puede importarlo (propiedades de parámetro),
// así que sus patrones se copian aquí. `recordatorios-con-fecha.test.ts` prueba la equivalencia: lo que `detectar` retiene,
// esta barrera lo rechaza al escribir. Las fechas con barras no se copian: los textos no admiten «/».
// ---------------------------------------------------------------------------
const OTP_6 = /(?<!\p{Nd})\p{Nd}{6}(?!\p{Nd})/u;
const IPV4 = /(?<!\p{Nd})\p{Nd}{1,3}(?:\.\p{Nd}{1,3}){3}(?!\p{Nd})/u;
const DOMINIO_SIN_ESQUEMA = /\b[a-z0-9-]+\.(?:com|net|org|bo|site|website|io|app|dev|test)\b/i;
const RACHA_DE_TELEFONO = /\p{Nd}(?:[\s().\p{Pd}/_:,]{0,3}\p{Nd}){6,}/u;
const DIA = '(?:0[1-9]|[12][0-9]|3[01])';
const MES = '(?:0[1-9]|1[0-2])';
const ANIO = '(?:19|20)[0-9]{2}';
const HORA = '(?:[01][0-9]|2[0-3])';
const MIN = '[0-5][0-9]';
const SEP = '[\\s().\\p{Pd}/_:,]';
const ANTES = `(?<!\\p{Nd}{3}${SEP}{0,3})(?<![\\p{Nd}/])`;
const OTRA_FECHA = `(?:${ANIO}-${MES}-${DIA}|${DIA}/${MES})`;
const DESPUES = `(?!\\p{Nd})(?!${SEP}{0,3}(?!${OTRA_FECHA})(?:\\p{Nd}{4}|\\p{Nd}{2}${SEP}{0,3}\\p{Nd}{2}))`;
const HORA_ISO = `(?:[T ]${HORA}:${MIN}(?::${MIN})?Z?)?`;
const ANTES_ISO = `(?<!\\p{Nd}{3}${SEP}{0,3})(?<!\\p{Nd})`;
const FECHA_ISO = new RegExp(`${ANTES_ISO}${ANIO}-${MES}-${DIA}${HORA_ISO}${DESPUES}`, 'gu');
const FECHA_ISO_ID = new RegExp(`${ANIO}-${MES}-${DIA}${HORA_ISO}`, 'gu');
const VERSION = /(?<![\p{Nd}.])\p{Nd}\.\p{Nd}{1,3}\.\p{Nd}{1,3}(?!\p{Nd}|\.\p{Nd})/gu;
const HORA_MS = new RegExp(`${ANTES}${HORA}:${MIN}:${MIN}\\.[0-9]{3}${DESPUES}`, 'gu');

const esObjetoPlano = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** `aaaa-mm-dd` que existe en el calendario (el 30 de febrero o el mes 13 dan `false`). */
export function esFechaDeCalendario(f: unknown): f is string {
  if (typeof f !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(f);
  if (!m) return false;
  const [a, me, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const base = new Date(Date.UTC(a, me - 1, d));
  return base.getUTCFullYear() === a && base.getUTCMonth() === me - 1 && base.getUTCDate() === d;
}

/** Códigos fijos (`<campo>_<regla>`); nunca incluye el texto. */
export function problemasDeTexto(t: unknown, campo: 'que' | 'renovar'): string[] {
  if (typeof t !== 'string') return [`${campo}_no_es_texto`];
  const p: string[] = [];
  const rango = campo === 'que' ? LARGO_QUE : LARGO_RENOVAR;
  const largo = t.trim().length;
  if (largo < rango.min || largo > rango.max) p.push(`${campo}_largo`);
  const n = t.normalize('NFKC');
  if (/[\p{Cc}\p{Cf}]/u.test(t)) p.push(`${campo}_control`);
  if (n.includes('/')) p.push(`${campo}_barra`);   // «renovar» describe un procedimiento: ni rutas ni direcciones
  if (/:\/\/|www\.|localhost/i.test(n)) p.push(`${campo}_url`);
  if (IPV4.test(n) || /\.internal\b|\.local\b/i.test(n) || DOMINIO_SIN_ESQUEMA.test(n)) p.push(`${campo}_dominio`);
  if (n.includes('@')) p.push(`${campo}_correo`);
  if (DIGITOS_7.test(n) || /\+\s?\p{Nd}/u.test(n)) p.push(`${campo}_digitos`);
  else if (RACHA_DE_TELEFONO.test(n.replace(FECHA_ISO, '#').replace(HORA_MS, '#').replace(VERSION, '#'))) p.push(`${campo}_telefono`);
  if (OTP_6.test(n)) p.push(`${campo}_otp`);
  if (PALABRA_LARGA.test(t) || PREFIJOS_SECRETO.test(n)) p.push(`${campo}_secreto`);
  return p;
}

/** El id va en el correo: la misma barrera que el servidor aplica a un `id_unico` (perfil `id`). */
function problemasDeId(id: string): string[] {
  const p: string[] = [];
  if (PALABRA_LARGA_ESTRICTA.test(id) || PREFIJOS_SECRETO.test(id)) p.push('id_secreto');
  if (DIGITOS_7.test(id) || id.replace(FECHA_ISO_ID, '').replace(/\P{Nd}/gu, '').length >= 7) p.push('id_digitos');
  if (OTP_6.test(id)) p.push('id_otp');
  return p;
}

export function problemasDeRecordatorio(id: unknown, r: unknown): string[] {
  const p: string[] = [];
  if (typeof id !== 'string' || !ID_RECORDATORIO.test(id)) p.push('id_invalido');
  else p.push(...problemasDeId(id));
  if (!esObjetoPlano(r)) { p.push('no_es_objeto'); return p; }
  p.push(...problemasDeTexto(r['que'], 'que'), ...problemasDeTexto(r['renovar'], 'renovar'));
  if (r['vence'] !== null && !esFechaDeCalendario(r['vence'])) p.push('vence_invalida');
  if (!esFechaDeCalendario(r['actualizadoEl'])) p.push('actualizadoEl_invalida');
  return p;
}

/** Días de calendario de La Paz desde hoy hasta `fecha` (negativo si ya pasó). */
export function diasHasta(fecha: string, ahoraMs: number): number {
  const diaLaPaz = new Date(ahoraMs - LA_PAZ_MS).toISOString().slice(0, 10);
  return Math.round((Date.parse(`${fecha}T00:00:00Z`) - Date.parse(`${diaLaPaz}T00:00:00Z`)) / DIA_MS);
}

const ORDEN: Record<EstadoRecordatorio, number> = { vencido: 0, por_vencer: 1, fecha_faltante: 2, mal_escrito: 3 };

export function evaluarRecordatorios(items: unknown, ahoraMs: number): { alertas: AlertaRecordatorio[]; revisados: number } {
  if (items === undefined || items === null) return { alertas: [], revisados: 0 };
  const documento = (): AlertaRecordatorio => ({ id: '(documento)', estado: 'mal_escrito', dias: null, que: null, renovar: null });
  if (!esObjetoPlano(items)) return { alertas: [documento()], revisados: 0 };
  const claves = Object.keys(items).sort();
  const vistas = claves.slice(0, MAX_RECORDATORIOS);
  const alertas: AlertaRecordatorio[] = [];
  for (const id of vistas) {
    const r = items[id];
    if (problemasDeRecordatorio(id, r).length > 0) { alertas.push({ id, estado: 'mal_escrito', dias: null, que: null, renovar: null }); continue; }
    const { que, vence, renovar } = r as Recordatorio;
    if (vence === null) { alertas.push({ id, estado: 'fecha_faltante', dias: null, que, renovar }); continue; }
    const dias = diasHasta(vence, ahoraMs);
    if (dias < 0) alertas.push({ id, estado: 'vencido', dias, que, renovar });
    else if (dias <= AVISO_DIAS_RECORDATORIO) alertas.push({ id, estado: 'por_vencer', dias, que, renovar });
  }
  if (claves.length > MAX_RECORDATORIOS) alertas.push(documento());
  alertas.sort((a, b) => {
    if (ORDEN[a.estado] !== ORDEN[b.estado]) return ORDEN[a.estado] - ORDEN[b.estado];
    const da = a.dias ?? 0;
    const db = b.dias ?? 0;
    if (da !== db) return da - db;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return { alertas, revisados: vistas.length };
}

/** Un id guardado que no cumple la forma (llegó por otra vía) no se imprime: puede llevar cualquier cosa. */
export const idLegible = (id: string): string => (id === '(documento)' || id === '(texto retenido)' || ID_RECORDATORIO.test(id) ? id : '(id ilegible)');

export function lineaDeRecordatorio(a0: AlertaRecordatorio): string {
  const a = { ...a0, id: idLegible(a0.id) };
  if (a.estado === 'mal_escrito') return `- ${a.id}: el recordatorio está mal escrito; corregirlo con recordatorios-con-fecha.mjs.`;
  if (a.estado === 'fecha_faltante') return `- ${a.id}: ${a.que}: falta la fecha de vencimiento; cargarla con recordatorios-con-fecha.mjs.`;
  if (a.estado === 'vencido') return `- ${a.id}: ${a.que}: VENCIDO hace ${Math.abs(a.dias ?? 0)} día(s). Renovar: ${a.renovar}`;
  return `- ${a.id}: ${a.que}: vence en ${a.dias} día(s). Renovar: ${a.renovar}`;
}
