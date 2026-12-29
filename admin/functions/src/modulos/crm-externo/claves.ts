/**
 * CRM EXTERNO: el ÚNICO secreto del módulo, `CRM_SALIDA_CLAVES`: un objeto JSON `{ "<keyId>": "<clave de webhook>" }`.
 *
 * Es la clave de WEBHOOK (firma HMAC de NovuChat hacia el CRM), una por comercio. NO es la clave del ticket «Abrir CRM»: esa
 * va en el mismo secreto, en la entrada `acceso:<tenantId>` (`acceso.ts`), que una `keyId` no puede nombrar. Un secreto aparte
 * tendría que existir en los dos entornos antes de desplegar, o el despliegue de TODAS las Functions fallaría.
 * El valor nunca se registra ni viaja en un error. Lo carga `scripts/nube-crm-claves.sh`; nace como `{}`
 * (ningún `keyId` = no se envía nada, `sin_secreto`).
 */
import { defineSecret } from 'firebase-functions/params';
import { RE_KEY_ID } from './contrato.js';

export const CLAVES_CRM = defineSecret('CRM_SALIDA_CLAVES');

/** La clave de ese `keyId`, o `null` si el JSON no se entiende, no está o el valor no sirve. Nunca lanza. */
export function claveDelMapa(crudo: string, keyId: string): string | null {
  if (!RE_KEY_ID.test(keyId)) return null;
  try {
    const m: unknown = JSON.parse(crudo);
    if (m === null || typeof m !== 'object' || Array.isArray(m) || !Object.prototype.hasOwnProperty.call(m, keyId)) return null;
    const v = (m as Record<string, unknown>)[keyId];
    return typeof v === 'string' && v.length >= 16 ? v : null;
  } catch { return null; }
}

export const claveDeSecreto = (keyId: string): string | null => claveDelMapa(CLAVES_CRM.value(), keyId);
