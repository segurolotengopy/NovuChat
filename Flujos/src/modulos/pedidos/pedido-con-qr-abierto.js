// =============================================================================
// PEDIDO CON QR ABIERTO (prefijo `qa`): vaciar el pedido y textos asociados, PURAS
// =============================================================================
// Se pega DELANTE del código de un nodo Code. Autosuficiente: no usa funciones de otro paquete, no lee la
// configuración y no conoce a ningún cliente. Sin `require`, `URL`, `Buffer` ni `crypto`. Funciones globales
// sin `export`.
//
// `n` es el texto del cliente YA normalizado (sin tildes, en minúsculas, palabras separadas por un espacio).
// `nombresDelPedido` son los nombres de las piezas del pedido, normalizados de la misma forma.
// Ningún texto afirma un pago: solo dicen qué se quitó o se reemplazó del pedido.

// ¿El cliente pide vaciar el pedido o quitar una pieza que tiene? Devuelve:
//   ''        no lo pide;
//   'pedido'  lo pide con la regla de siempre (el código solo vacía si el modelo devuelve la lista vacía);
//   'forzar'  lo pide sin ambigüedad: el código vacía aunque el modelo repita el pedido.
// «cancelar» NO cuenta (en Bolivia es pagar); «ya no quiero la entrega…» cambia el modo, no las piezas.
function qaPideVaciar(n, nombresDelPedido, qrAbierto) {
  var t = String(n === undefined || n === null ? '' : n);
  var nombres = Array.isArray(nombresDelPedido) ? nombresDelPedido : [];
  // Forzar es vaciar sin esperar al modelo: ante una negación («no anules mi pedido»), una pregunta de si se puede o un cambio de variante («ya no la quiero en rojo»), NO se fuerza y decide la regla de siempre.
  var duda = /\b(?:no|sin) (?:me |lo |la |se )?anul|\b(?:puedo|podria|se puede|como|hasta cuando)\b.*\banul/.test(t);
  var cambia = /\bquiero (?:en|de|del|con|asi|para|a|al|tan|sino|pero|solo)\b|\bquiero\b.*\bquiero\b|\b(?:mejor|cambi\w*|otro|otra|otros|otras|dame|deme)\b/.test(t);
  if (!duda && (/\banul\w* (?:el|mi) pedido\b/.test(t) || (!cambia && /\bya no quiero (?:el|mi) pedido\b/.test(t)))) return 'forzar';
  if (qrAbierto === true && !cambia && (/\bya no (?:lo|la|los|las) quiero\b/.test(t) || /\bno (?:lo|la|los|las) quiero (?:ya|mas)\b/.test(t))) return 'forzar';
  var piezaDelCarrito = nombres.some(function (nom) {
    return String(nom || '').split(' ').some(function (w) { return w.length >= 4 && new RegExp('\\b' + w + '\\b').test(t); });
  });
  var pide = /\b(quita\w*|elimin\w*|borr\w*|vaci\w*|anul\w*)\s+(todo|todos|el pedido|mi pedido|la compra|mi compra)\b/.test(t) || /\b(cancela|cancelar|saca|sacar)\s+todo\b/.test(t)
    || /\bya no quiero (nada|ninguno|ninguna)\b/.test(t) || /\bempez\w* (de nuevo|otra vez)\b|\bdesde cero\b/.test(t)
    || (piezaDelCarrito && (/\b(quita\w*|saca\w*|elimin\w*|borr\w*)\b/.test(t) || (/\bya no quiero (la|el|los|las|esa|ese|esas|esos)\b/.test(t) && !/\b(envio|entrega|domicilio|recojo|retiro|delivery)\b/.test(t))));
  return pide ? 'pedido' : '';
}
function qaLista(nombres) {
  return (Array.isArray(nombres) ? nombres : []).map(function (x) { return String(x || '').trim(); }).filter(function (x) { return x !== ''; }).join(', ');
}
// «Quité A, B de tu pedido.» / «… de su pedido.»
function qaTextoVaciado(nombres, usted) {
  var l = qaLista(nombres);
  var de = usted ? 'su' : 'tu';
  return l === '' ? 'Quité todo de ' + de + ' pedido.' : 'Quité ' + l + ' de ' + de + ' pedido.';
}
// «Reemplacé tu pedido anterior (A, B) por el de este mensaje.» (sin nombres, sin el paréntesis)
function qaTextoReemplazo(nombres, usted) {
  var l = qaLista(nombres);
  return 'Reemplacé ' + (usted ? 'su' : 'tu') + ' pedido anterior' + (l === '' ? '' : ' (' + l + ')') + ' por el de este mensaje.';
}
// ¿El texto habla del pago o del comprobante? Para esas preguntas el recordatorio del QR es la respuesta.
function qaHablaDelPago(n) {
  return /\b(?:pag\w*|qr|comprobante\w*|transfer\w*|deposit\w*|cancel\w*|abon\w*)\b/.test(String(n === undefined || n === null ? '' : n));
}
// El cliente dice que YA PAGÓ y pide anular o que le devuelvan: hay dinero de por medio y lo ve una persona. El pedido y el QR no se tocan.
// «Cancelé» solo no cuenta como pago (puede ser anular); «aún no pagué» tampoco. Recibe el texto normalizado (minúsculas, sin tildes).
function qaPagoYAnula(n) {
  var t = String(n === undefined || n === null ? '' : n);
  var devolver = /\b(?:devuelv\w*|devolver\w*|devolucion|reembols\w*|reintegr\w*)\b.*\b(?:dinero|plata|pago|deposito|transferencia|monto)\b|\breembolso\b/.test(t);
  if (devolver) return true;
  if (/\b(?:no|sin|tampoco) (?:he |lo |la |les |te |le )?(?:pag(?:ue|ado|ar)|transferi\w*|deposit(?:e|ado|ar))\b/.test(t)) return false;
  var pago = /\b(?:pague|transferi|deposite|he pagado|he transferido|he depositado|esta pagado|hice (?:el|la|un|una|mi) (?:pago|deposito|transferencia|qr))\b/.test(t);
  return pago && /\banul\w*\b|\bcancel(?:a|en|ar|alo|ala|enlo|enla|arlo|arla)\b|\bya no (?:lo |la |los |las )?quiero\b|\bno (?:lo|la|los|las) quiero\b|\bme arrepenti\b/.test(t);
}
