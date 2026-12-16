// =============================================================================
// CONSULTAS DEL CLIENTE (prefijo `qd`): envíos, confianza y estado del pedido, PURAS
// =============================================================================
// Se pega DELANTE del código de un nodo Code. Sin `require`, `URL`, `Buffer` ni `crypto`. Funciones globales sin `export`.
// No conoce a ningún cliente: el texto de envíos y de confianza es un dato del comercio (`base.textoEnvios`, `base.textoConfianza`).
// Ante la duda NO reconoce la consulta: un falso positivo interrumpe una venta.
//
// DEPENDE de (el armador las incluye antes, nunca se copian):
//   pvPreguntaEnvio   Flujos/src/modulos/pedidos/envio.js
//   rcEsSeguimiento   Flujos/src/core/conversacion/respuesta-coherente.js
//   vcResumen         Flujos/src/modulos/venta-digital/carrito.js
//
//   qdPideDescuento(n)                -> el mensaje normalizado pide un descuento o una rebaja
//   qdEsPregunta(crudo, n)            -> el mensaje es una pregunta (signo o inicio interrogativo, tras un saludo)
//   qdConsulta(n, crudo, hayPedido)   -> 'seguimiento' | 'confianza' | 'envios' | ''
//   qdTexto(clave, base)              -> el texto del comercio para 'envios' o 'confianza' ('' si falta o es un marcador)
//   qdTextoSeguimiento(lineas)        -> lo que el código sabe del pedido ('' si no hay líneas)
//   qdMotivoAviso(clave)              -> el motivo del aviso al comercio ('' si la clave no avisa)

var QD_SALUDO = /^(?:(?:hola|buenas|buenos dias|buenas tardes|buenas noches|disculpa|disculpe|oye|oiga|y|pero|ah|ok) )+/;
var QD_INICIO_PREGUNTA = /^(?:que|cual|cuales|como|donde|cuando|cuanto|cuanta|por que|por cual|hacen|realizan|tienen|tiene|puedo|pueden|se puede|es|son|dan|ofrecen|manejan|envian|mandan)\b/;
var QD_CONFIANZA = /\b(?:es seguro|sera seguro|es confiable|son confiables|puedo confiar|confianza|me va a llegar|me llegara|estafa|garantia|garantias)\b/;
var QD_RECLAMO = /\b(?:roto|rota|rotos|rotas|falla\w*|fallo|danad\w*|defectuos\w*|devol\w*|devuelv\w*|reclam\w*|compre|compramos|recibi|no funciona|no prende|no enciende)\b/;
var QD_ENVIO = /\b(?:envio|envios|enviar(?:lo|la|los|las|me|melo|mela)? (?:a|al|hasta|para)|encomienda|encomiendas|flota|flotas|transportadora|transportadoras)\b|\bpor (?:que|cual) empresa\b/;
var QD_AJENO_AL_ENVIO = /\b(?:comprobante|captura|pago|pagar|qr|datos|fotos?|imagen|imagenes|videos?|catalogo|lista|informacion|cotizacion|link|enlace|ubicacion|direccion|nombre|carnet|ci)\b/;
var QD_LEYENDA = /\b(?:precio final|se confirman?|confirmamos)\b/;

function qdPideDescuento(n) {
  return /\b(descuento|descuentos|rebaja|rebajas|regateo|regatear|mejor precio|precio especial|me lo deja en)\b/.test(String(n || ''));
}

function qdEsPregunta(crudo, n) {
  if (/[?¿]/.test(String(crudo === undefined || crudo === null ? '' : crudo))) return true;
  var t = String(n === undefined || n === null ? '' : n).replace(QD_SALUDO, '');
  return QD_INICIO_PREGUNTA.test(t);
}

function qdConsulta(n, crudo, hayPedido) {
  var t = String(n === undefined || n === null ? '' : n);
  var c = String(crudo === undefined || crudo === null ? '' : crudo);
  if (t === '' || t.length > 200) return '';
  if (rcEsSeguimiento(c, hayPedido === true)) return 'seguimiento';
  var pregunta = qdEsPregunta(c, t);
  // «¿cuándo me llega?» pide un plazo, no confianza: el dato del comercio no lo contesta.
  var plazo = /\b(?:cuando|cuanto|hora|horas|dia|dias|hoy|manana|semana|demora|tarda)\b/.test(t);
  if (pregunta && !/\b(?:fotos?|imagen|imagenes|videos?|catalogo|lista|informacion|cotizacion|link|enlace)\b/.test(t) && QD_CONFIANZA.test(t) && !QD_RECLAMO.test(t) && !/\bllego\b/.test(t) && !(plazo && /\bllega/.test(t))) return 'confianza';
  if (QD_AJENO_AL_ENVIO.test(t) || QD_LEYENDA.test(t)) return '';
  if (pvPreguntaEnvio(t)) return 'envios';
  if (pregunta && QD_ENVIO.test(t)) return 'envios';
  return '';
}

function qdTexto(clave, base) {
  var campo = clave === 'envios' ? 'textoEnvios' : clave === 'confianza' ? 'textoConfianza' : '';
  if (campo === '' || base === null || typeof base !== 'object') return '';
  var v = typeof base[campo] === 'string' ? base[campo].replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/[ \t]+/g, ' ').trim() : '';
  if (v === '' || /^REEMPLAZAR_/.test(v)) return '';   // la forma de expresión regular: la guardia de publicación no la toma por un marcador sin sustituir
  return v.slice(0, 600);
}

function qdTextoSeguimiento(lineas) {
  var r = vcResumen(Array.isArray(lineas) ? lineas : []);
  return r === '' ? '' : 'Tu último pedido por este chat:\n\n' + r;
}

function qdMotivoAviso(clave) {
  if (clave === 'anula_con_qr') return 'el cliente pide anular un pedido con el QR ya enviado: confirma con el banco si pagó y respóndele';
  if (clave === 'pago_y_anula') return 'el cliente dice que ya pagó y pide anular o que le devuelvan: confírmalo con el banco y respóndele';
  return clave === 'seguimiento' ? 'el cliente pregunta por el estado de su pedido: revisa en qué está y respóndele' : '';
}
// ¿La consulta viene CON una compra («quiero una billetera, ¿hacen envíos?») o NOMBRA una pieza («la billetera, ¿hacen envíos?»)? Entonces el turno lo atiende el modelo y el dato del comercio va antepuesto:
// no se pierde ninguna de las dos (botón de Andres, 15/12/2026: lo nombrado siempre se atiende). `nombraPieza`: lo calcula el flujo contra su catálogo. «Quiero saber si…» y «¿puedo comprar con confianza?» no son una compra.
function qdTraeCompra(n, nombraPieza) {
  if (nombraPieza === true) return true;
  var t = String(n === undefined || n === null ? '' : n).replace(/\b(?:quiero|quisiera|necesito|queria) (?:saber|preguntar|consultar|averiguar)\b/g, ' ').replace(/\b(?:puedo|para|al|si) (?:comprar|pedir|encargar|ordenar)\b/g, ' ');
  return /\b(?:quiero|quisiera|necesito|busco|dame|deme|llevo|llevar|llevarme|compro|comprar|pido|pedir|encargar|reservar|agrega\w*|anade\w*|suma\w*|ponme|separa\w*)\b/.test(t);
}
