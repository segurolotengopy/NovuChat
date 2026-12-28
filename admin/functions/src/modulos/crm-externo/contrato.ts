/**
 * CRM EXTERNO: el contrato del aviso firmado de NovuChat hacia el CRM propio (21/12/2026).
 *
 * PURO Y SIN IMPORTS RELATIVOS, a propósito: solo `node:crypto` y `node:net`. El script de alta
 * (`scripts/modulos/crm-externo/`) carga este archivo quitando los tipos, igual que `registro.ts`, y comparte
 * con el servidor las mismas expresiones y la misma validación de la dirección. Aquí no hay red, ni Firestore,
 * ni secretos: el cuerpo, la firma, las cabeceras y la decisión son funciones de sus argumentos.
 */
import { createHash, createHmac } from 'node:crypto';
import { isIP } from 'node:net';

export const CADUCIDAD_MS = 86_400_000; // 24 h desde ocurridoEn
/** Una baja o un «no contactar» insiste más: hasta 6 días, por debajo del TTL. El permiso caduca como los demás. */
export const CADUCIDAD_CONSENTIMIENTO_MS = 6 * 86_400_000;
export const TIEMPO_MAXIMO_MS = 5_000;
export const VIGENCIA_SALIDA_MS = 7 * 86_400_000; // TTL de la bandeja
export const TOPE_NOMBRE = 160;
export const RE_KEY_ID = /^[A-Za-z0-9_-]{8,64}$/;
export const RUTA_WEBHOOK = '/v1/webhooks/novuchat';

export type TipoCrm = 'contact.seen' | 'consent.updated' | 'handoff.requested';

/** Identificador determinista del evento. Es un seudónimo del teléfono, no una protección: quien conozca el teléfono puede recalcularlo. */
export function idDeEvento(tenantId: string, tipo: TipoCrm, telefono: string, ancla: string): string {
  return createHash('sha256').update(`${tenantId}|${tipo}|${telefono}|${ancla}`).digest('hex');
}

/** Nombre de perfil listo para viajar: sin caracteres de control, espacios colapsados, hasta 160. */
export function nombreSaneado(crudo: unknown): string | undefined {
  if (typeof crudo !== 'string') return undefined;
  // Quita controles C0 y C1, marcas bidireccionales y caracteres de ancho cero; corta por puntos de código, no por unidades UTF-16.
  const sinInvisibles = crudo.replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF]/g, '');
  const limpio = Array.from(sinInvisibles.replace(/\s+/g, ' ').trim()).slice(0, TOPE_NOMBRE).join('').trim();
  return limpio === '' ? undefined : limpio;
}

export interface DocumentoDeSalida {
  tipo: TipoCrm;
  ocurridoEnMs: number;
  telefono: string;
  nombre?: string;
  fuente?: 'whatsapp' | 'meta_ad';
  adId?: string;
  noContactar?: true;
  optInMarketing?: boolean;
  motivo?: 'uso_extendido';
}

/** El receptor mide en unidades UTF-16: se recorta a `max` sin partir un par sustituto. */
function acotadoAlReceptor(t: string, max: number): string {
  if (t.length <= max) return t;
  let corto = '';
  for (const c of t) {
    if (corto.length + c.length > max) break;
    corto += c;
  }
  return corto;
}

/** El cuerpo exacto que se firma: las claves en orden fijo y nunca otras. */
export function cuerpoDelEvento(d: DocumentoDeSalida, eventId: string): string {
  const contacto: Record<string, unknown> = { phone_e164: `+${d.telefono}` };
  if (d.nombre !== undefined) contacto['full_name'] = acotadoAlReceptor(d.nombre, TOPE_NOMBRE);
  if (d.fuente !== undefined) contacto['source'] = d.fuente;
  if (d.adId !== undefined) contacto['referral_data'] = { ad_id: d.adId };
  if (d.optInMarketing !== undefined) contacto['opt_in_marketing'] = d.optInMarketing;
  if (d.noContactar === true) contacto['no_contactar'] = true;
  const cuerpo: Record<string, unknown> = {
    event_id: eventId,
    event_type: d.tipo,
    occurred_at: new Date(d.ocurridoEnMs).toISOString(),
    contact: contacto,
  };
  if (d.motivo !== undefined) cuerpo['metadata'] = { motivo: d.motivo };
  return JSON.stringify(cuerpo);
}

/** HMAC-SHA256 en hexadecimal sobre `${ts}.${raw}`, con el prefijo `sha256=`. */
export function firmarCrm(secreto: string, ts: string, raw: string): string {
  return 'sha256=' + createHmac('sha256', secreto).update(`${ts}.${raw}`).digest('hex');
}

export function cabecerasCrm(keyId: string, ts: string, firma: string): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    'X-NovuChat-Key-Id': keyId,
    'X-NovuChat-Timestamp': ts,
    'X-NovuChat-Signature': firma,
  };
}

export type Decision =
  | { final: 'enviado' | 'duplicado' | 'rechazado'; motivo?: string }
  | { reintentar: true; codigo: string };

const MOTIVOS_401 = ['missing_headers', 'invalid_timestamp', 'timestamp_out_of_window', 'signature_mismatch'];

export function decidirTrasRespuesta(status: number, cuerpoTexto: string): Decision {
  let cuerpo: Record<string, unknown> = {};
  try {
    const j: unknown = JSON.parse(cuerpoTexto);
    if (j !== null && typeof j === 'object' && !Array.isArray(j)) cuerpo = j as Record<string, unknown>;
  } catch { /* un cuerpo que no es JSON se trata como {} */ }
  if (status === 202) return { final: 'enviado' };
  if (status === 200 && cuerpo['status'] === 'duplicate_ignored') return { final: 'duplicado' };
  if (status >= 200 && status < 300) return { final: 'enviado' };
  if (status >= 300 && status < 400) return { final: 'rechazado', motivo: 'redireccion' };
  if (status === 401) {
    const r = cuerpo['reason'];
    return { final: 'rechazado', motivo: typeof r === 'string' && MOTIVOS_401.includes(r) ? r : 'no_autorizado' };
  }
  if (status === 429 || status >= 500) return { reintentar: true, codigo: `http_${status}` };
  if (status >= 400) return { final: 'rechazado', motivo: `http_${status}` };
  return { reintentar: true, codigo: `http_${status}` };
}

/** La dirección base del CRM: https, sin IP literal, sin puerto, sin credenciales, ruta ni consulta. */
export function urlBaseValida(url: unknown): { ok: true; host: string; base: string } | { ok: false } {
  if (typeof url !== 'string') return { ok: false };
  let u: URL;
  try { u = new URL(url); } catch { return { ok: false }; }
  if (u.protocol !== 'https:') return { ok: false };
  if (u.username !== '' || u.password !== '' || u.port !== '') return { ok: false };
  if ((u.pathname !== '/' && u.pathname !== '') || u.search !== '' || u.hash !== '') return { ok: false };
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (host === '' || isIP(host)) return { ok: false };
  return { ok: true, host, base: `https://${u.hostname}` };
}
