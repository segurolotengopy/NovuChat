/**
 * =============================================================================
 * sin-comentarios.mjs — los nodos Code se publican sin los comentarios de sus fuentes
 * =============================================================================
 *
 * POR QUÉ. Los comentarios de las piezas viajan dentro de `parameters.jsCode` y pesan en el tope por nodo (`pruebas/core/codigo-alcanzable.test.ts`). En el repositorio se quedan
 * donde están: aquí se quitan solo de lo ARMADO.
 *
 * QUÉ HACE. Le pide a acorn (el mismo analizador de `codigo-alcanzable.mjs`) la posición de cada comentario y recorta esos tramos. Nada más: no minifica, no renombra y no reimprime
 * el árbol, así que todo lo demás queda byte a byte. Un `//` o un `/*` dentro de una cadena, de una plantilla o de una expresión regular no es un comentario para el analizador y no se toca.
 *   - la línea que era solo comentario desaparece; el comentario al final de una línea se va con los espacios que lo precedían;
 *   - un comentario de bloque con código detrás en la misma línea deja un espacio, o un salto de línea si ocupaba varias (así no se juntan dos símbolos ni cambia la inserción de «;»).
 *
 * Lo que el analizador no puede leer hace FALLAR el armado. Se enciende por flujo, con un dato de su manifiesto (`sinComentarios`); sin él, el nodo lleva sus comentarios como siempre.
 * Alcanza a los nodos que se PEGAN de librerías y paquetes (`pegar`, en `construir.mjs`). Los nodos comunes que un módulo injerta enteros (guardado, ráfaga, modelo, control de respaldo)
 * quedan byte a byte: sus guardias los comparan con la fuente, y son chicos.
 */
import { analizar } from './codigo-alcanzable.mjs';

const SALTO = /[\n\r\u2028\u2029]/;
/**
 * Los rótulos que el ARMADO lee: un comentario de línea que empieza con `// ` y uno de estos se queda. Quien los lee es `revision-de-texto.mjs` (su expresión `INICIO`, que llega con el PR 1504), para saber
 * dónde empieza el código propio del nodo: esa expresión se deriva de ESTA lista, no de una copia.
 */
export const ROTULOS = Object.freeze(['DECIDIR TURNO', 'ARMAR AVISOS', 'ARMAR MENSAJES']);
const ROTULO = new RegExp(`^ (?:${ROTULOS.join('|')})\\b`);
/** `texto` es el de un comentario de línea, sin las dos barras. */
export const esRotulo = (texto) => ROTULO.test(texto);

/** El mismo código sin comentarios, salvo los rótulos (`ROTULOS`). */
export function sinComentarios(codigo) {
  const comentarios = [];
  analizar(codigo, { onComment: (bloque, texto, inicio, fin) => { if (bloque || !esRotulo(texto)) comentarios.push({ inicio, fin }); } });
  let salida = '';
  let desde = 0;
  for (const { inicio, fin } of comentarios) {
    salida += codigo.slice(desde, inicio);
    desde = fin;
    const previo = salida.slice(salida.lastIndexOf('\n') + 1);
    const solo = /^[ \t]*$/.test(previo);
    const cierre = /^[ \t]*(\r?\n|$)/.exec(codigo.slice(fin));
    if (cierre && solo) { salida = salida.slice(0, salida.length - previo.length); desde += cierre[0].length; }
    else if (cierre) salida = salida.replace(/[ \t]+$/, '');
    else if (SALTO.test(codigo.slice(inicio, fin))) salida += '\n';
    else if (solo) desde += /^[ \t]*/.exec(codigo.slice(fin))[0].length;
    else salida += ' ';
  }
  return salida + codigo.slice(desde);
}
