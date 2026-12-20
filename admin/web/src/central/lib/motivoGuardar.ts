export const MOTIVO_SIN_CONEXION = 'No hay conexión a internet. «Guardar» se habilita cuando vuelva la conexión y se carguen los datos de su negocio.';
export const MOTIVO_ERROR_LECTURA = 'No se pudieron leer los datos de su negocio. Recargue la página: «Guardar» se habilita cuando se carguen.';
export const MOTIVO_CARGANDO = 'Cargando los datos de su negocio. «Guardar» se habilita en cuanto terminen de cargar.';
export const AVISO_LECTURA_INTERRUMPIDA = 'No se pudieron volver a leer los datos de su negocio. Lo que ve puede estar desactualizado: recargue la página antes de guardar.';
/** null = se puede guardar. Mismo criterio que `disabled`: solo `cargada` habilita. */
export function motivoGuardarDeshabilitado(e: { cargada: boolean; enLinea: boolean; errorLectura: boolean }): string | null {
  if (e.cargada) return null;
  if (!e.enLinea) return MOTIVO_SIN_CONEXION;
  if (e.errorLectura) return MOTIVO_ERROR_LECTURA;
  return MOTIVO_CARGANDO;
}
