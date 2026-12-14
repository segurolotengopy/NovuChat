/**
 * LO QUE LA PANTALLA «USUARIOS» DICE AL AGREGAR A UNA PERSONA (14/12/2026).
 *
 * La pantalla decía «Enviar invitación» e «Invitación enviada», pero `invitarUsuario` no envía
 * ningún correo: da el rol a una cuenta de la consola QUE YA EXISTE. Quien «invitaba» a alguien sin
 * cuenta recibía «No se pudo enviar la invitación» y nada más (hallazgo de la verificación en
 * producción del 13/12). Acá se dice lo que pasa de verdad, y cada rechazo con su causa.
 *
 * Módulo puro: lo prueba `pruebas/central/agregar-usuario.test.ts`.
 */
import { mensajeDeError } from './errores';

export const AVISO_AGREGAR =
  'NovuChat no envía ningún correo. Esta acción da acceso a una persona que ya tiene su cuenta de la consola.';

export const SIN_CUENTA =
  'Esa persona todavía no tiene su cuenta de la consola. Pídala a NovuChat desde «Reclamos» y vuelva a agregarla.';

const RESPALDO = 'No se pudo agregar al usuario. Intente de nuevo en un momento.';

export function textoDeAgregado(correo: string, verificado: boolean): string {
  return verificado
    ? `Listo. ${correo} ya figura en la lista y entra con su correo y su contraseña.`
    : `Listo. ${correo} ya figura en la lista. Verá el negocio cuando verifique su correo.`;
}

/** El `verificado` de la respuesta de `invitarUsuario`; si no viene, se asume verificado. */
export function verificadoDe(respuesta: unknown): boolean {
  const datos = respuesta && typeof respuesta === 'object' ? (respuesta as { data?: unknown }).data : undefined;
  return !(datos && typeof datos === 'object' && (datos as { verificado?: unknown }).verificado === false);
}

export function textoErrorAgregar(e: unknown): string {
  const codigo = e && typeof e === 'object' ? String((e as { code?: unknown }).code ?? '') : '';
  const mensaje = mensajeDeError(e, '');
  if (codigo.endsWith('failed-precondition')) {
    // El servidor rechaza con esta misma clase al titular: ese motivo se muestra tal cual. (Una cuenta que no es de contraseña falla como error interno y cae en el respaldo.)
    return /ingresar una vez/i.test(mensaje) || mensaje === '' ? SIN_CUENTA : mensaje;
  }
  if (codigo.endsWith('permission-denied') || codigo.endsWith('unauthenticated')) {
    return 'Solo un administrador del negocio puede agregar usuarios.';
  }
  if (codigo.endsWith('invalid-argument')) return 'Revise el correo: no tiene la forma de un correo.';
  return RESPALDO;
}
