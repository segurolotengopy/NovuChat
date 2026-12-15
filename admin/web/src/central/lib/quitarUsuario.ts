/**
 * LO QUE LA PANTALLA «USUARIOS» HACE Y DICE AL QUITAR A UNA PERSONA (14/12/2026, PR-E).
 *
 * La callable `quitarUsuario` ya existía; la pantalla no tenía el botón. El servidor es quien decide
 * (`exigirAdminDe`: administrador del negocio, con contraseña y correo verificado; el titular no se
 * quita): acá solo se decide si el botón se PINTA, para no mostrar uno que el servidor va a rechazar.
 * Módulo puro: lo prueba `pruebas/central/quitar-usuario-pantalla.test.ts`.
 */
import { mensajeDeError } from './errores';

export const AVISO_AGREGAR_EXISTENTE = 'Si agrega a alguien que ya está en la lista, su rol pasa a ser el que elija.';

/**
 * «HASTA UNA HORA»: el servidor quita el rol e impide renovar la sesión, pero las reglas deciden con el token que la
 * persona ya tiene, que vence solo (1 h). No se promete «de inmediato» mientras las reglas no miren la ficha del miembro.
 */
export function textoConfirmarQuitar(correo: string): string {
  return `¿Quitar a ${correo}? No podrá volver a entrar a la consola de este negocio; si la tiene abierta en este momento, puede seguir usándola hasta una hora. Si tenía la edición del miniCRM, también se le quita.`;
}

/**
 * `esAdmin` debe ser lo que el servidor acepta en `exigirAdminDe`: rol `admin` en este negocio con sesión de
 * contraseña y correo verificado. El propietario de NovuChat entra con Google y no pasa: no ve el botón.
 */
export function puedeQuitar(a: { miembroId: string; titular: string | null; miUid: string | null; esAdmin: boolean }): boolean {
  if (!a.esAdmin) return false;
  if (a.titular !== null && a.miembroId === a.titular) return false;
  if (a.miUid !== null && a.miembroId === a.miUid) return false;
  return true;
}

export function textoDeQuitado(correo: string): string {
  return `Listo. ${correo} ya no puede volver a entrar a la consola de este negocio. Si la tiene abierta, deja de funcionarle en una hora como máximo.`;
}

export function textoErrorQuitar(e: unknown): string {
  const codigo = e && typeof e === 'object' ? String((e as { code?: unknown }).code ?? '') : '';
  if (codigo.endsWith('failed-precondition')) {
    const mensaje = mensajeDeError(e, '');
    if (mensaje !== '') return mensaje;
  }
  if (codigo.endsWith('not-found')) return 'Esa persona ya no figuraba en el negocio.';
  if (codigo.endsWith('permission-denied') || codigo.endsWith('unauthenticated')) {
    return 'Solo un administrador del negocio puede quitar usuarios.';
  }
  if (codigo.endsWith('invalid-argument')) return 'No se pudo identificar a esa persona. Recargue la página e intente de nuevo.';
  return 'No se pudo quitar al usuario. Intente de nuevo en un momento.';
}
