/** «Quitar» en Contactos pide confirmación (relevo de la consola §2, 20/12/2026). Mismo patrón que «Quitar usuario». Puro: lo prueba pruebas/central/contactos-quitar.test.ts. */
export const NOMBRE_SIN_DATO = 'esta persona';
export function textoConfirmarQuitarContacto(nombre: string): string {
  const quien = nombre.trim() === '' ? NOMBRE_SIN_DATO : nombre.trim();
  return `¿Quitar a ${quien} de las personas de referencia? Se borra de la lista y no se puede deshacer; si fue un error, vuelva a cargar sus datos en «Agregar».`;
}
export const TEXTO_CONTACTO_QUITADO = 'Contacto quitado.';
export const TEXTO_ERROR_QUITAR_CONTACTO = 'No se pudo quitar el contacto. Intente de nuevo en un momento.';
