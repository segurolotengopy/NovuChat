/**
 * CRM EXTERNO: el ÚNICO secreto del módulo, `CRM_SALIDA_CLAVES`: un objeto JSON `{ "<alias>": "<clave de webhook>" }`.
 *
 * Es la clave de WEBHOOK (firma HMAC de NovuChat hacia el CRM), una por comercio. NO es la clave del ticket «Abrir CRM».
 * El valor nunca se registra ni viaja en un error. Lo carga `scripts/nube-crm-claves.sh`; nace como `{}`
 * (ningún alias = no se envía nada, `sin_secreto`).
 */
import { defineSecret } from 'firebase-functions/params';
import { RE_ALIAS } from './contrato.js';

export const CLAVES_CRM = defineSecret('CRM_SALIDA_CLAVES');

/** La clave del alias, o `null` si el JSON no se entiende, el alias no está o el valor no sirve. Nunca lanza. */
export function claveDelMapa(crudo: string, alias: string): string | null {
  if (!RE_ALIAS.test(alias)) return null;
  try {
    const m: unknown = JSON.parse(crudo);
    if (m === null || typeof m !== 'object' || Array.isArray(m) || !Object.prototype.hasOwnProperty.call(m, alias)) return null;
    const v = (m as Record<string, unknown>)[alias];
    return typeof v === 'string' && v.length >= 16 ? v : null;
  } catch { return null; }
}

export const claveDeSecreto = (alias: string): string | null => claveDelMapa(CLAVES_CRM.value(), alias);
