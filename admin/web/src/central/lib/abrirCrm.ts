/**
 * «ABRIR CRM»: LO QUE LA PANTALLA DECIDE (28/12/2026).
 *
 * Funciones puras y sin Firebase (se prueban sin navegador: `pruebas/central/abrir-crm-pantalla.test.ts`). LA CONSOLA NO
 * DECIDE: MUESTRA. El servidor (`abrirCrmExterno`) decide quién entra; lo que se calcula aquí solo evita ofrecer lo que el
 * servidor va a negar.
 *
 * LA DIRECCIÓN ES DE UN SOLO USO Y VENCE EN 60 SEGUNDOS. Por eso se pide en cada clic y solo existe dentro de `abrirCrm`:
 * no se guarda en el estado, no se registra, no se muestra y no va en un `href`. Lo hace cumplir la guarda de fuente de la prueba.
 */
import type { Permisos } from '../../core/lib/sesion';
import { esAdmin } from '../../core/lib/sesion';

export const ROTULO_ABRIR_CRM = 'Abrir CRM';
export const ROTULO_ABRIENDO_CRM = 'Abriendo el CRM…';
export const TEXTO_PESTANA_BLOQUEADA =
  'El navegador bloqueó la pestaña nueva. Permita las ventanas emergentes para esta página y pulse «Abrir CRM» otra vez.';
export const TEXTO_DIRECCION_NO_VALIDA =
  'No se pudo abrir el CRM: la dirección que llegó no es segura. Intente de nuevo; si se repite, escriba a NovuChat desde «Reclamos».';
export const TEXTO_ERROR_ABRIR_CRM = 'No se pudo abrir el CRM. Intente de nuevo en un momento.';

/**
 * Quién ve el botón: solo quien tiene rol de administrador EN ESE comercio, y solo si el comercio tiene encendido el acceso
 * desde la consola (`enlaces/crm-externo.accesoConsola === true`, exacto). Operador, soporte de NovuChat (propietario de la
 * plataforma), una cuenta de otro comercio, el acceso apagado, el documento ausente o una lectura denegada: no se muestra.
 */
export function verAbrirCrm(e: { permisos: Permisos; tenantId: string; accesoConsola: unknown }): boolean {
  return e.tenantId !== '' && !e.permisos.propietario && esAdmin(e.permisos, e.tenantId) && e.accesoConsola === true;
}

/** La dirección de la respuesta del servidor, solo si es una URL `https:` bien formada. Cualquier otra cosa es `null`. */
export function direccionSegura(respuesta: unknown): string | null {
  const d = respuesta && typeof respuesta === 'object' ? (respuesta as { direccion?: unknown }).direccion : undefined;
  if (typeof d !== 'string' || d.length > 2000 || /[\s"'<>\\]/.test(d)) return null;
  try {
    const u = new URL(d);
    return u.protocol === 'https:' && u.hostname !== '' && u.username === '' && u.password === '' ? u.href : null;
  } catch {
    return null;
  }
}

const CODIGOS_CON_TEXTO = new Set(['permission-denied', 'failed-precondition', 'unavailable', 'resource-exhausted']);

/**
 * El texto de un error. Para los cuatro códigos del contrato el servidor trae el mensaje listo para mostrar y se muestra tal
 * cual (acotado); cualquier otro código, o un mensaje vacío, cae en un texto neutro.
 */
export function textoErrorAbrirCrm(e: unknown): string {
  const o = e && typeof e === 'object' ? (e as { code?: unknown; message?: unknown }) : {};
  const codigo = String(o.code ?? '').replace(/^functions\//, '');
  const mensaje = typeof o.message === 'string' ? o.message.trim() : '';
  // Un mensaje igual al código («permission-denied») es el relleno del SDK, no un texto para la persona.
  return CODIGOS_CON_TEXTO.has(codigo) && mensaje !== '' && mensaje !== codigo && !/^https?:/i.test(mensaje) && !/https?:\/\//i.test(mensaje)
    ? mensaje.slice(0, 300)
    : TEXTO_ERROR_ABRIR_CRM;
}

/** Lo mínimo de una pestaña que usa `abrirCrm`; en la consola es el `Window` que devuelve `window.open`. */
export interface PestanaCrm {
  opener: unknown;
  location: { replace(direccion: string): void };
  close(): void;
}

export type ResultadoAbrirCrm = { ok: true } | { ok: false; texto: string };

/**
 * El clic entero. LA PESTAÑA SE ABRE ANTES DE PEDIR LA DIRECCIÓN, en el mismo gesto de la persona: si se abriera después de
 * esperar al servidor, el navegador la bloquearía por no venir de un clic. Se abre en blanco, se le corta el `opener` (la
 * página del CRM no puede tocar la consola) y recién entonces se navega. Si algo falla, esa pestaña se cierra y el error se
 * dice en la consola.
 */
export async function abrirCrm(e: {
  tenantId: string;
  abrirPestana: () => PestanaCrm | null;
  pedir: (tenantId: string) => Promise<unknown>;
}): Promise<ResultadoAbrirCrm> {
  let pestana: PestanaCrm | null = null;
  try { pestana = e.abrirPestana(); } catch { pestana = null; }
  if (!pestana) return { ok: false, texto: TEXTO_PESTANA_BLOQUEADA };
  const cerrar = () => { try { pestana.close(); } catch { /* ya cerrada */ } };
  try {
    pestana.opener = null;
    const direccion = direccionSegura(await e.pedir(e.tenantId));
    if (direccion === null) { cerrar(); return { ok: false, texto: TEXTO_DIRECCION_NO_VALIDA }; }
    pestana.location.replace(direccion);
    return { ok: true };
  } catch (error) {
    cerrar();
    return { ok: false, texto: textoErrorAbrirCrm(error) };
  }
}
