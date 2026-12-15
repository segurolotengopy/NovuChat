/**
 * Guardar un QR nuevo con el cobro real activo lo deja en pausa (cada registro
 * vuelve a `activo:false` en el servidor). Por eso, con el cobro activo, no se
 * envía sin la casilla que lo confirma. Función pura: la prueba la ejercita.
 */
export function puedeEnviar({ activo, confirmaPausa }: { activo: boolean; confirmaPausa: boolean }): boolean {
  return !activo || confirmaPausa;
}
