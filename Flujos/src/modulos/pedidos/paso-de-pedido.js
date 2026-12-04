// =============================================================================
// PASO DE PEDIDO (prefijo `pp`): «¿Hacemos el pedido?» al nombrar un modelo, PURAS
// =============================================================================
// Se pega DELANTE del código de un nodo Code. Autosuficiente: no usa funciones de otro paquete, no lee la
// configuración y no conoce a ningún cliente. Sin `require`, `URL`, `Buffer` ni `crypto`. Funciones globales
// sin `export`.
//
// El paso sale una sola vez por conversación y solo cuando la persona nombra UN modelo sin decir que lo compra:
// con el carrito vacío, sin verbo de compra ni cantidad. Los ids de los botones son los de la lista de catálogo
// (`pro:<id>` abre el producto, `cat:<slug>` abre su categoría).

var PP_VERBOS = /\b(quiero|queremos|quisiera|quisieramos|compro|comprar|comprarlo|llevo|llevar|llevamos|llevarlo|pedir|pido|pedimos|pedirlo|ordenar|ordeno|dame|deme|damelo|denme|mandame|mandeme|reservo|reservar|apartar|aparto|agrega|agregar|agregame|anade|anadir|necesito|necesitamos|me quedo|nos quedamos|lo tomo)\b/;
var PP_NUMERO = '(?:[0-9]+|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)';
var PP_UNIDAD = '(?:unidad|unidades|und|unds|pieza|piezas|equipo|equipos|aire|aires|modelo|modelos|caja|cajas|set|sets)';
var PP_CANTIDAD = new RegExp('\\b' + PP_NUMERO + ' ' + PP_UNIDAD + '\\b|\\b[0-9]+ ?x\\b|\\bx ?[0-9]+\\b');

function ppPlano(t) {
  return String(t === undefined || t === null ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
// ¿Sale el paso de pedido? Solo con el carrito vacío, exactamente un modelo propuesto, un texto sin verbo de
// compra ni cantidad y si todavía no se mostró en la conversación.
function ppAplica(carritoAntes, lineasPropuestas, texto, yaMostrado) {
  if (yaMostrado) return false;
  if (Array.isArray(carritoAntes) ? carritoAntes.length > 0 : !!carritoAntes) return false;
  if (!Array.isArray(lineasPropuestas) || lineasPropuestas.length !== 1) return false;
  var t = ppPlano(texto);
  if (PP_VERBOS.test(t)) return false;
  if (PP_CANTIDAD.test(t)) return false;
  return true;
}
// Los dos botones (título de 20 caracteres como máximo, límite de Meta).
function ppBotones(idProducto, slug) {
  return [
    { id: 'pro:' + String(idProducto).toLowerCase(), title: 'Sí, hacer pedido' },
    { id: 'cat:' + slug, title: 'Ver otros modelos' },
  ];
}
function ppPregunta(nombre, monto, usted) {
  var n = String(nombre === undefined || nombre === null ? '' : nombre).replace(/\s+/g, ' ').trim();
  var m = String(monto === undefined || monto === null ? '' : monto).trim();
  var cosa = n + (m ? ' (' + m + ')' : '');
  return usted ? '¿Desea hacer el pedido de ' + cosa + '?' : '¿Quieres hacer el pedido de ' + cosa + '?';
}
