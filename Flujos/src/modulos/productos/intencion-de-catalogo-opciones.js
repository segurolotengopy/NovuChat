// =============================================================================
// COMPLEMENTO DE LA INTENCIÓN DE CATÁLOGO (prefijo `ic`): ¿pide el catálogo?, con opciones por dato
// =============================================================================
// Se pega DETRÁS de `intencion-de-catalogo.js` (la pieza base, que este archivo LLAMA: `icPideListado`; no la copia ni la reimplementa). Nada de lo que incluyen otros flujos cambia: las opciones viven aquí
// y no en la pieza (regla de la etapa: `docs/arquitectura/modulos/venta-digital.md`, sección «### 3»).
//
// `n` es el texto del cliente. `opciones` ({ estrecha }, `false` por omisión; la lee quien llama de un dato del tenant, nunca de un valor escrito aquí):
//   estrecha  la regla ESTRECHA del catálogo y las fotos: un verbo de pedir + «catálogo» o «fotos», o el mensaje corto que es solo eso, nunca con una negación, un comprobante, un pago, un QR ni cifras.
//             Espera el texto YA NORMALIZADO por quien llama (minúsculas, sin tildes, sin signos).
// Con `estrecha` apagada es IGUAL a `icPideListado(n)` (lo prueba `intencion-de-catalogo-opciones.test.ts` con todos los casos de la suite de la pieza).
//
// SE FUSIONA CON LA PIEZA BASE cuando los demás flujos que pegan la pieza base se regeneren (lista en `docs/arquitectura/modulos/venta-digital.md`, «### 3»). Dueño: «Novuchat rearquitectura». Fecha límite: 2027-01-31.
function icPideCatalogoConOpciones(n, opciones) {
  var op = opciones && typeof opciones === 'object' ? opciones : {};
  if (op.estrecha !== true) return icPideListado(n);
  var t = String(n || '');
  if (/\d/.test(t) || /\b(no|ya vi|ya vio|ya tengo|ya conozco|comprobante|pago|pagar|pague|qr|transferencia|deposito|captura|capture|recibo|factura|nit)\b/.test(t)) return false;
  // «¿Qué productos tienen?» es pedir el catálogo (reclamo de Silvana, 04/12/2026); solo la pregunta corta y entera, nunca «qué productos de vicuña tienen».
  if (/^(hola |buenas |buenos dias |buenas tardes )?(que|cuales) (productos|articulos|piezas) (tienen|venden|ofrecen|manejan|hay)( ustedes)?$/.test(t)) return true;
  // «La lista de precios» es el catálogo con sus precios, con las formas de usted de pedir. Las formas de «fotos» y «catálogo» conservan los verbos de siempre: «mándeme fotos de la estola» nombra una pieza y sigue al modelo.
  if (/\b(lista|listas|listado) de precios\b/.test(t) && /\b(quiero|quisiera|necesito|dame|deme|denme|manda|mandame|mande|mandeme|mandenme|envia|enviame|envieme|muestra|muestrame|muestreme|pasa|pasame|paseme|pasenme|tienen|tiene|hay|ver|veo|puedo ver|podria ver|podrias|a ver)\b/.test(t) && !/\b(de|del) (la|el|los|las) \w+/.test(t.replace(/\b(lista|listas|listado) de precios\b/, ''))) return true;
  var objeto = /\b(catalogos?|fotos?|fotografias?|(lista|listas|listado) de precios)\b/;
  if (!objeto.test(t)) return false;
  if (t.split(' ').length <= 4) return true;
  return /\b(quiero|quisiera|quiere|necesito|dame|damelo|manda|mandame|mandas|envia|enviame|envias|muestra|muestrame|muestras|pasa|pasame|tienen|tiene|hay|ver|veo|puedo ver|podria ver|podrias|a ver)\b[^.?!]{0,40}\b(catalogos?|fotos?|fotografias?)\b/.test(t);
}
