/**
 * Lo que el selector de cuentas le dice a la persona tras «Actualizar permisos». El botón vuelve a pedir los permisos
 * al servidor; si no hay cuentas nuevas la lista queda igual, y sin texto parecía que el clic no hacía nada (reclamo de
 * Andres, 09/12/2026). Puro: sin Firebase ni React, para poder probarlo.
 */
export type EstadoDeRefresco = 'reposo' | 'actualizando' | 'listo' | 'error';

export function textoDeRefresco(estado: EstadoDeRefresco, cuentas: number): string {
  if (estado === 'actualizando') return 'Actualizando permisos…';
  if (estado === 'listo') {
    return `Permisos actualizados. Usted tiene acceso a ${cuentas} ${cuentas === 1 ? 'cuenta' : 'cuentas'}. `
      + 'Si falta una, pida a su administrador que le dé acceso.';
  }
  if (estado === 'error') return 'Los permisos quedaron como estaban. Revise su conexión y toque de nuevo «Actualizar permisos».';
  return '';
}
