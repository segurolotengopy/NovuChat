/**
 * «ABRIR CRM» (28/12/2026): el permiso de un solo uso con el que la consola abre el CRM propio. PURO: solo `node:crypto`.
 *
 * El contrato es del CRM: la web se abre en `/p/<portal>#ticket=<keyId>.<claims en base64url>.<HMAC-SHA256 hexadecimal>`,
 * y se firma `ticket.v1.<keyId>.<claims>`. Sus claims son una lista cerrada: uno de más y el CRM lo rechaza.
 *
 * El ticket y el portal van en la ruta y en el fragmento, nunca en la consulta, y nunca a un registro ni a Firestore.
 */
import { createHmac, randomBytes } from 'node:crypto';
import { urlBaseValida } from './contrato.js';

/** Vigencia del permiso: es también el máximo que acepta el CRM. */
export const VIGENCIA_DEL_TICKET_SEG = 60;
export const PREFIJO_DE_FIRMA = 'ticket.v1.';
export const RE_KEY_ID_TICKET = /^[A-Za-z0-9_-]{3,80}$/;
export const RE_PORTAL = /^[A-Za-z0-9_-]{24,128}$/;
const RE_CLAVE = /^[\x21-\x7e]{32,256}$/;
const PREFIJO_DE_ACCESO = 'acceso:';

export interface AccesoDelComercio { keyId: string; clave: string; portal: string }

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * El acceso de ESE comercio en `CRM_SALIDA_CLAVES`: la entrada `acceso:<tenantId>`. Vive junto a las claves de webhook y no se
 * confunde con ellas: los dos puntos no caben en una `keyId`. `null` si falta, si algo no tiene su forma, o si la clave o la
 * `keyId` son las de un webhook o las del acceso de otro comercio. Nunca lanza.
 */
export function accesoDelMapa(crudo: string, tenantId: string): AccesoDelComercio | null {
  let mapa: unknown;
  try { mapa = JSON.parse(crudo); } catch { return null; }
  const entrada = PREFIJO_DE_ACCESO + tenantId;
  if (!esObjeto(mapa) || !Object.hasOwn(mapa, entrada)) return null;
  const a = mapa[entrada];
  if (!esObjeto(a)) return null;
  const { keyId, clave, portal } = a;
  if (typeof keyId !== 'string' || !RE_KEY_ID_TICKET.test(keyId)) return null;
  if (typeof clave !== 'string' || !RE_CLAVE.test(clave) || clave === keyId) return null;
  if (typeof portal !== 'string' || !RE_PORTAL.test(portal)) return null;
  for (const [k, v] of Object.entries(mapa)) {
    if (k === entrada) continue;
    if (k === keyId || v === clave) return null;
    if (esObjeto(v) && (v['keyId'] === keyId || v['clave'] === clave || v['portal'] === portal)) return null;
  }
  return { keyId, clave, portal };
}

export interface PersonaQueEntra { tenantId: string; uid: string; email: string; role: 'admin' }

/** El ticket firmado. Se arma campo por campo: nada de quien llama puede agregar un claim. */
export function firmarTicket(a: AccesoDelComercio, p: PersonaQueEntra, ahoraMs: number): string {
  const iat = Math.floor(ahoraMs / 1000);
  const claims = Buffer.from(JSON.stringify({
    iss: 'novuchat', aud: 'novuchat-crm', tenantId: p.tenantId, jti: randomBytes(24).toString('base64url'),
    uid: p.uid, email: p.email, role: p.role, iat, exp: iat + VIGENCIA_DEL_TICKET_SEG,
  }), 'utf8').toString('base64url');
  const firma = createHmac('sha256', a.clave).update(`${PREFIJO_DE_FIRMA}${a.keyId}.${claims}`, 'utf8').digest('hex');
  return `${a.keyId}.${claims}.${firma}`;
}

/** La dirección completa, o `null` si la base no es una dirección https limpia. */
export function direccionDeAcceso(urlWeb: unknown, a: AccesoDelComercio, ticket: () => string): string | null {
  const u = urlBaseValida(urlWeb);
  return u.ok ? `${u.base}/p/${a.portal}#ticket=${ticket()}` : null;
}
