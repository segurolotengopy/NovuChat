// =============================================================================
// TEXTO DEL MODELO (módulo venta-digital, prefijo `tm`): limpia dos defectos del texto que escribe el modelo. PURAS
// =============================================================================
// DEPENDE de `cmDecodificarEntidades` (`Flujos/src/core/texto/filtro-redaccion-opciones.js`): se incluye ese archivo ANTES de este; aquí no se copia.
// Sin `require`, `URL`, `Buffer` ni `crypto`. Funciones globales sin `export`. No conoce a ningún cliente.
//
//   tmLimpiar(texto) → el texto con (1) las entidades HTML decodificadas («m&aacute;s» → «más») y (2) un «7» entre dos letras minúsculas devuelto a «í» («env7os» → «envíos», «pa7s» → «país»).
//   No toca modelos, medidas ni códigos (4x4, A7, S7x, P470, tv55, 17), ni enlaces (http/https) ni correos: esos tramos salen idénticos. Si la entrada no es texto, ''.

const TM_INTOCABLE = /https?:\/\/[^\s<>"')\]]+|(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
const TM_SIETE = /([a-záéóúñü])7(?=[a-záéóúñü])/g;

function tmLimpiarTramo(t) {
  let x = t;   // hasta punto fijo: «&amp;#x61;» no deja una entidad viva que se decodifique después de las redes
  for (let i = 0; i < 5; i++) { const y = cmDecodificarEntidades(x); if (y === x) break; x = y; }
  return x.replace(TM_SIETE, '$1í');
}

function tmLimpiar(texto) {
  if (typeof texto !== 'string') return '';
  let salida = '';
  let desde = 0;
  let m;
  TM_INTOCABLE.lastIndex = 0;
  while ((m = TM_INTOCABLE.exec(texto)) !== null) {
    salida += tmLimpiarTramo(texto.slice(desde, m.index)) + m[0];
    desde = m.index + m[0].length;
  }
  return salida + tmLimpiarTramo(texto.slice(desde));
}
