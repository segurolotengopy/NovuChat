/**
 * EL VERIFICADOR DEL CRM, transcrito de su `POST /v1/auth/console-ticket-exchange` (y del patrón con que su web lee la dirección).
 * Es la prueba de contrato de «Abrir CRM»: no importa nada del emisor. Si el CRM cambia su validación, se cambia aquí a mano.
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export interface BaseDelCrm {
  comercios: { id: string; novuchatTenantId: string; huellaDelPortal: string }[];
  claves: Record<string, { comercio: string; secreto: string; uso: 'webhook' | 'ticket' }>;
  usados: Set<string>;
}
export const huellaDelPortal = (portal: string): string => createHash('sha256').update(portal, 'utf8').digest('hex');

const CLAIMS = ['iss', 'aud', 'tenantId', 'jti', 'uid', 'email', 'role', 'iat', 'exp'];
const texto = (v: unknown, min: number, max: number): boolean => typeof v === 'string' && v.length >= min && v.length <= max;
const entero = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0;

/** Lo que hace la web del CRM al cargar: de la dirección saca el portal y el ticket. */
export function leerDireccion(direccion: string): { portal: string; ticket: string } | null {
  const u = new URL(direccion);
  const m = u.pathname.match(/^\/p\/([A-Za-z0-9_-]{24,128})$/);
  const ticket = new URLSearchParams(u.hash.replace(/^#/, '')).get('ticket');
  return m?.[1] && ticket ? { portal: m[1], ticket } : null;
}

export function canjear(crm: BaseDelCrm, portal: string, ticket: string, ahoraMs: number): { ok: true; claims: Record<string, unknown> } | { ok: false; razon: string } {
  const no = (razon: string) => ({ ok: false as const, razon });
  if (!texto(portal, 24, 128) || !texto(ticket, 40, 4096)) return no('formato');
  const partes = ticket.split('.');
  if (partes.length !== 3) return no('partes');
  const [keyId, payload, firma] = partes as [string, string, string];
  if (!keyId || !payload || !/^[0-9a-fA-F]{64}$/.test(firma)) return no('malformado');
  const comercio = crm.comercios.find((c) => c.huellaDelPortal === huellaDelPortal(portal));
  if (!comercio) return no('portal');
  const clave = crm.claves[keyId];
  if (!clave || clave.comercio !== comercio.id || clave.uso !== 'ticket') return no('clave');
  const esperada = createHmac('sha256', clave.secreto).update(`ticket.v1.${keyId}.${payload}`, 'utf8').digest();
  if (!timingSafeEqual(esperada, Buffer.from(firma, 'hex'))) return no('firma');
  let c: Record<string, unknown>;
  try { c = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Record<string, unknown>; } catch { return no('ilegible'); }
  if (Object.keys(c).some((k) => !CLAIMS.includes(k)) || c['iss'] !== 'novuchat' || c['aud'] !== 'novuchat-crm'
    || !texto(c['tenantId'], 1, 128) || !texto(c['jti'], 8, 128) || !texto(c['uid'], 1, 128)
    || typeof c['email'] !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c['email'])
    || !['admin', 'oper'].includes(String(c['role'])) || !entero(c['iat']) || !entero(c['exp'])) return no('claims');
  if (c['tenantId'] !== comercio.novuchatTenantId) return no('comercio');
  const ahora = Math.floor(ahoraMs / 1000);
  if (c['exp'] <= ahora || c['iat'] > ahora + 15 || c['exp'] - c['iat'] > 60) return no('vigencia');
  if (crm.usados.has(String(c['jti']))) return no('usado');
  crm.usados.add(String(c['jti']));
  return { ok: true, claims: c };
}
