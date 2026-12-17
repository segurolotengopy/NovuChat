// =============================================================================
// COMPLEMENTO DEL BOTÓN DEL CATÁLOGO WEB (prefijo `cw`): el mismo botón, con opciones por dato
// =============================================================================
// Se pega DETRÁS de `boton-del-catalogo.js` (la pieza base, que este archivo LLAMA: `cwConBotonCatalogo`; no la copia ni la reimplementa). Nada de lo que incluyen otros flujos cambia: las opciones
// viven aquí y no en la pieza (regla de la etapa: `docs/arquitectura/modulos/venta-digital.md`, sección «### 3»).
//
// `opciones` ({ soloTexto, sinAcortar }, ambas `false` por omisión; las lee quien llama de un dato del tenant, nunca de un valor escrito aquí):
//   soloTexto   un mensaje que NO es de texto simple (botones de respuesta, lista, imagen…) queda sin botón y sin tocar: devuelve false;
//   sinAcortar  un texto de más de 1.000 caracteres sale sin botón y NUNCA se acorta: devuelve false y el mensaje queda sin tocar.
// Con las dos apagadas el resultado es IGUAL al de `cwConBotonCatalogo` (lo prueba `boton-del-catalogo-opciones.test.ts` con todos los casos de la suite de la pieza).
//
// SE FUSIONA CON LA PIEZA BASE cuando los demás flujos que pegan la pieza base se regeneren (lista en `docs/arquitectura/modulos/venta-digital.md`, «### 3»). Dueño: «Novuchat rearquitectura». Fecha límite: 2027-01-31.
function cwConBotonCatalogoConOpciones(m, enlace, opciones) {
  var op = opciones && typeof opciones === 'object' ? opciones : {};
  if (op.soloTexto === true && !(m && m.payload && m.payload.type === 'text')) return false;
  if (op.sinAcortar === true && m && typeof m.texto === 'string' && m.texto.length > 1000) return false;
  return cwConBotonCatalogo(m, enlace);
}
