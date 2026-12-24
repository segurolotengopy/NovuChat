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

// ¿El texto nombra alguna pieza del pedido? Singular o plural.
function qaNombraUna(t, nombres) {
  var palabras = String(t || '').split(' ');
  return nombres.some(function (nom) {
    return String(nom || '').split(' ').some(function (w) { return w.length >= 4 && palabras.some(function (x) { return x === w || x === w + 's' || x === w + 'es' || x + 's' === w || x + 'es' === w; }); });
  });
}
// ¿El cliente pide vaciar el pedido o quitar una pieza que tiene? Devuelve:
//   ''        no lo pide;
//   'pedido'  lo pide con la regla de siempre (el código solo vacía si el modelo devuelve la lista vacía);
//   'forzar'  lo pide sin ambigüedad: el código vacía aunque el modelo repita el pedido.
// «cancelar» NO cuenta (en Bolivia es pagar); «ya no quiero la entrega…» cambia el modo, no las piezas.
function qaPideVaciar(n, nombresDelPedido, qrAbierto, crudo) {
  var t = String(n === undefined || n === null ? '' : n);
  var nombres = Array.isArray(nombresDelPedido) ? nombresDelPedido : [];
  if (qaPagoYAnula(t)) return '';   // con señales de un pago, nada se vacía por código: lo ve una persona
  // Forzar es vaciar sin esperar al modelo: ante una negación («no anules mi pedido»), una pregunta de si se puede o un cambio de variante («ya no la quiero en rojo»), NO se fuerza y decide la regla de siempre.
  var duda = /\b(?:no|sin) (?:me |lo |la |se )?(?:anul|cancel)(?:e|es|en|ar)\b|\b(?:puedo|podria|se puede|como|hasta cuando)\b.*\b(?:anul|cancel)/.test(t);
  if (duda) return '';   // «no anules mi pedido» y «¿puedo anular?» no vacían («No, anula mi pedido» sí: la coma ya no está, y la negación se lee en el verbo), tampoco si el modelo devuelve la lista vacía
  var orden = t.replace(/\b(?:y )?(?:dime|digame|muestrame)\b.*$/, '');   // «anula mi pedido y dime qué hay de 55»: la consulta de detrás no es un cambio del pedido
  var cambia = /\bquiero (?:en|de|del|con|asi|para|a|al|tan|sino|pero|solo)\b|\bquiero\b.*\bquiero\b|\b(?:mejor|prefiero|cambi\w*|otro|otra|otros|otras|dame|deme|haz\w*|hag\w*|arma\w*|agrega\w*|pon\w*|deja\w*|solo|tienen|tiene|hay|venden)\b|\d/.test(orden)
    || (nombres.length > 1 && qaNombraUna(orden, nombres));   // con varias piezas y una nombrada («el llavero ya no lo quiero»), se quita esa y no el pedido entero
  if (!cambia && (/\banul\w* (?:el|mi|este|ese) pedido\b/.test(t) || /\bya no quiero (?:(?:el|mi|este|ese) pedido|(?:la|mi|esta|esa) compra)\b/.test(t))) return 'forzar';
  // «cancelar» (prueba real del 24/12/2026): solo vacía con «ya no quiero» o en imperativo con el pedido o la compra como objeto, y sin ninguna señal de pago. «Cancelar (el) pedido» puede ser pagarlo: se pregunta (`qaDudaCancelar`).
  if (!cambia && !/[?¿]/.test(String(crudo || '')) && !QA_SENAL_DE_PAGO.test(t) && QA_ORDEN_DE_CANCELAR.test(t) && /\b(?:pedido|compra|ya no (?:lo |la )?quiero)\b/.test(t)) return 'forzar';
  // «ya no quiero nada» (sin «más»: «ya no quiero nada más» es terminar, no vaciar) es una orden sin ambigüedad: el modelo repetía las líneas del pedido desde su memoria y el pedido seguía
  // (variante de prueba en vivo, 19/12/2026; orden de Andres del 19/12/2026 «Mientras hay las pruebas sigue mejorando la calidad de las respuestas»).
  if (!cambia && /\bya no quiero (?:nada|ninguno|ninguna)\b(?! mas\b)/.test(t)) return 'forzar';
  if (qrAbierto === true && !cambia && (/\bya no (?:lo|la|los|las) quiero\b/.test(t) || /\bno (?:lo|la|los|las) quiero (?:ya|mas)\b/.test(t))) return 'forzar';
  var piezaDelCarrito = nombres.some(function (nom) {
    return String(nom || '').split(' ').some(function (w) { return w.length >= 4 && new RegExp('\\b' + w + '\\b').test(t); });
  });
  var pide = /\b(quita\w*|elimin\w*|borr\w*|vaci\w*|anul\w*)\s+(todo|todos|el pedido|mi pedido|la compra|mi compra)\b/.test(t) || /\b(cancela|cancelar|saca|sacar)\s+todo\b/.test(t)
    || /\bya no quiero (nada|ninguno|ninguna)\b/.test(t) || /\bempez\w* (de nuevo|otra vez)\b|\bdesde cero\b/.test(t)
    || (piezaDelCarrito && (/\b(quita\w*|saca\w*|elimin\w*|borr\w*)\b/.test(t) || (/\bya no quiero (la|el|los|las|esa|ese|esas|esos)\b/.test(t) && !/\b(envio|entrega|domicilio|recojo|retiro|delivery)\b/.test(t))));
  return pide ? 'pedido' : '';
}
// Solo el imperativo al inicio (con cortesía delante) y sin nada más detrás: «¿se cancela el pedido?», «mi esposo cancela el pedido» y «ya no quiero cancelar» no son una orden.
var QA_ORDEN_DE_CANCELAR = /^(?:(?:por favor|porfa|hola|ok|entonces|mejor|gracias|ya no (?:lo |la )?quiero) )*(?:cancela|cancelen|cancelalo|cancelenlo)(?: (?:(?:el|mi|este|ese|la|esta|esa) )?(?:pedido|compra))?(?: (?:por favor|porfa|porfavor|nomas|gracias|ya no (?:lo |la )?quiero))*$/;
var QA_SENAL_DE_PAGO = /\b(?:qr|pag\w*|pagu\w*|transf\w*|deposit\w*|comprobante\w*|captura|efectivo|tarjeta|cuotas?|abon\w*|yape\w*|cancele|cancelamos|cancelado|contra entrega|al recibir|plata|dinero|gir(?:e|o|ado|amos|ar|aron))\b/;
// «Cancelar», «cancélalo por favor», «cancelar pedido», «quiero cancelar el pedido»: el mensaje entero es eso y no dice si es anular o pagar. Con pedido en curso se pregunta con dos botones; no se adivina.
function qaDudaCancelar(n) {
  var t = String(n === undefined || n === null ? '' : n);
  return !QA_SENAL_DE_PAGO.test(t) && /^(?:(?:por favor|porfa|hola|mejor|quiero|quisiera|deseo|entonces|ok|si|gracias) )*(?:cancela|cancelar|cancelalo|cancelalos|cancelen|cancelenlo|cancelame)(?: (?:(?:el|mi|este|ese|la|esta|esa) )?(?:pedido|compra))?(?: (?:por favor|porfa|porfavor|nomas|gracias))*$/.test(t)
    && (/\bcancelar\b/.test(t) || !/\b(?:pedido|compra)\b/.test(t));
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
// El cliente da señales de que YA PAGÓ y pide anular o que le devuelvan: hay dinero de por medio y lo ve una persona. El pedido y el QR no se tocan.
// Ante la duda, persona: en Bolivia «ya cancelé» es «ya pagué». Solo «aún no pagué» y parecidas quedan fuera. Recibe el texto normalizado (minúsculas, sin tildes: «pagó» llega como «pago»).
function qaPagoYAnula(n) {
  var t = String(n === undefined || n === null ? '' : n);
  if (/\b(?:devuelv\w*|devolver\w*|devolucion|reintegr\w*)\b.*\b(?:dinero|plata|pago|deposito|transferencia|monto)\b|\breembols\w*\b/.test(t)) return true;
  var sinNegados = t.replace(/\b(?:no|sin|tampoco|nunca) (?:he |hemos |lo |la |les |te |le )*(?:pag\w*|transf\w*|deposit\w*|cancel\w*|abon\w*|gir\w*|mand\w*)(?: (?:nada|aun|todavia))?\b/g, ' ');
  var pago = /\b(?:pague|pagamos|pagado|pagaron|transferi|transferimos|transferido|transfirio|transfirieron|deposite|depositamos|depositado|depositaron|cancele|cancelamos|cancelado|cancelaron|abone|abonamos|abonado|gire|giramos|girado|giraron|comprobante|captura)\b/.test(sinNegados)
    || /\bya (?:\w+ )?(?:pago|deposito|cancelo|abono)\b/.test(sinNegados)
    || /\b(?:hice|hicimos|hizo|realice|realizamos|realizo|mande|mandamos|mando|envie|enviamos|envio|efectue|efectuo) (?:\w+ )?(?:el |la |un |una |mi |su )?(?:pago|deposito|transferencia|qr|abono|giro|plata|dinero)\b/.test(sinNegados);
  return pago && /\banul\w*\b|\bcancel(?:a|en|ar|alo|ala|enlo|enla|arlo|arla)\b|\bya no (?:lo |la |los |las )?quiero\b|\bya no (?:lo |la |los |las )?queremos\b|\bno (?:lo|la|los|las) quiero\b|\bme arrepenti\b|\b(?:quit|borr|elimin|vaci)\w* (?:todo|el pedido|mi pedido)\b/.test(t);
}
// Con el QR ABIERTO, ¿el cliente pide anular el pedido ENTERO? Entonces lo ve SIEMPRE una persona, sin buscar si dijo que pagó (botón de Andres, 15/12/2026): una lista de formas de decir «ya pagué» nunca está completa.
// Quitar UNA pieza de varias sigue su camino; «no anules mi pedido» y «ya no quiero nada más» no anulan, ni «cancelar el pedido» (en Bolivia es pagarlo).
function qaAnulaConQr(n, nombresDelPedido, crudo) {
  var t = String(n === undefined || n === null ? '' : n);
  var nombres = Array.isArray(nombresDelPedido) ? nombresDelPedido : [];
  if (nombres.length > 1 && qaNombraUna(t, nombres)) return false;
  if (/\bno (?:me |lo |la |se )?(?:anul|cancel|quit|borr|elimin|vaci)\w*/.test(t) || /\bya no quiero nada mas\b/.test(t)) return false;
  return qaPagoYAnula(t) || qaPideVaciar(t, nombres, true, crudo) !== '' || /\banul\w*\b/.test(t) || /\bya no (?:lo |la |los |las )queremos\b/.test(t);
}
