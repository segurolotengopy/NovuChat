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
  t = qaResto(t, crudo);
  if (t === '' || qaVacila(t)) return '';
  // Forzar es vaciar sin esperar al modelo: ante una negación («no anules mi pedido»), una pregunta de si se puede o un cambio de variante («ya no la quiero en rojo»), NO se fuerza y decide la regla de siempre.
  var duda = /\b(?:no|sin) (?:me |lo |la |se )?anul(?:e|es|en|ar)\b|\b(?:puedo|podria|se puede|como|hasta cuando)\b.*\banul/.test(t);
  if (duda) return '';   // «no anules mi pedido» y «¿puedo anular?» no vacían («No, anula mi pedido» sí: la coma ya no está, y la negación se lee en el verbo), tampoco si el modelo devuelve la lista vacía
  var cambia = /\bquiero (?:en|de|del|con|asi|para|a|al|tan|sino|pero|solo)\b|\bquiero\b.*\bquiero\b|\b(?:mejor|prefiero|cambi\w*|otro|otra|otros|otras|dame|deme|haz\w*|hag\w*|arma\w*|agrega\w*|pon\w*|deja\w*|solo|tienen|tiene|hay|venden)\b|\d/.test(t)
    || (nombres.length > 1 && qaNombraUna(t, nombres));   // con varias piezas y una nombrada («el llavero ya no lo quiero»), se quita esa y no el pedido entero
  if (!cambia && (/\banul\w* (?:el|mi) pedido\b/.test(t) || /\bya no quiero (?:el|mi) pedido\b/.test(t))) return 'forzar';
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
// LISTA CERRADA (botón de Andres, 24 y 25/12/2026): lo que no esté aquí hace lo de siempre. Está EXENTA solo (a) la negación pegada al verbo; (b) una oración con signo de pregunta que contiene el verbo y pregunta por el
// estado o la consecuencia; y el pedido cortés en pregunta («¿me anulas el pedido?»), que muestra los dos botones. Se quita la parte exenta y lo demás del mensaje se evalúa como siempre.
var QA_NEGADA = /\b(?:no quiero|no voy a|no quisiera) (?:anular|cancelar)(?:lo|la)?\b|\bno (?:anules|canceles|me anules)\b/;
function qaPlano(x) {
  return String(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}
function qaOraciones(crudo) {
  return String(crudo || '').split(/[.;!\n]|(?<=\?)|(?=¿)/);
}
function qaEsCortes(o) {
  return /[?¿]/.test(o) && /\bme (?:lo )?(?:anulas|anula|anulan|puedes anular|puede anular|pueden anular|podrias anular|podrian anular)\b|\b(?:puedes|puede|pueden|podrias|podrian) anular(?:me|lo|melo)?\b/.test(qaPlano(o));
}
function qaPreguntaExenta(o) {
  return /[?¿]/.test(o) && (qaEsCortes(o) || /\b(?:esta|estan|fue|quedo|quedara) (?:anulad|cancelad)|\bya (?:se )?(?:anularon|cancelaron|anulaste|cancelaste|anulo|cancelo)\b|\bpor que (?:se )?(?:anularon|cancelaron|anulo|cancelo|anulaste)\b|\bse (?:anula|cancela)\b|\bque pasa si\b.*(?:anul|cancel|ya no (?:lo |la )?quiero)/.test(qaPlano(o)));
}
function qaPedidoCortes(crudo) {
  return qaOraciones(crudo).some(qaEsCortes);
}
// Lo que queda del mensaje para evaluarlo: entero si nada está exento; '' si todo lo está.
function qaResto(t, crudo) {
  var oraciones = qaOraciones(crudo);
  if (!QA_NEGADA.test(t) && !oraciones.some(qaPreguntaExenta)) return t;
  if (!crudo) return '';
  return qaPlano(oraciones.filter(function (o) { return !qaPreguntaExenta(o); }).join(', ').split(',').filter(function (x) { return !QA_NEGADA.test(qaPlano(x)); }).join(' '));
}
// VACILACIÓN (25/12/2026): una marca de duda PEGADA delante de dejar el pedido («creo que ya no lo quiero») pregunta con los dos botones y no anula. Listas cerradas. Con una orden o un cambio detrás, sigue como siempre.
var QA_VACILA = /\b(?:creo que|tal vez|quizas?|a lo mejor|no se si|me parece que|puede que) (?:(?:ya|mejor|yo) )?(?:ya no (?:lo|la|los|las) (?:quiero|queremos)\b(?! (?:en|de|del|con|para)\b)|ya no (?:quiero|queremos) (?:(?:el|mi|este|ese) pedido|(?:la|mi|esta|esa) compra|nada\b(?! mas\b))|no (?:lo|la|los|las) quiero (?:ya|mas)\b|(?:(?:quiero|quisiera|voy a) )?(?:anular|anulo|anula)(?:lo|la)?(?: (?:(?:el|mi|este|ese|la) )?(?:pedido|compra))?\b)/;
function qaVacila(t) {
  if (!QA_VACILA.test(t)) return false;
  return !/\banul\w*|\bya no (?:lo |la )?quiero\b|\b(?:mejor|prefiero|cambi\w*|otro|otra|otros|otras|dame|deme)\b|\d/.test(t.replace(QA_VACILA, ' '));
}
// DUDA: el mensaje ENTERO es la intención de dejar el pedido, en una forma que el código NO anula («ya no quiero ese pedido, cancélalo», «cancela mi pedido», «ya no quiero la compra»). «Cancelar» también es pagar: se pregunta
// con dos botones. Con algo más detrás («en cuotas», «por flota, lo recojo») no es duda: sigue el camino de siempre.
var QA_DEJAR = /(?:ya no (?:lo |la )?quiero(?: (?:(?:el|mi|este|ese) pedido|(?:la|mi|esta|esa) compra))?(?: cancelar(?: (?:(?:el|mi) pedido|mi compra))?)?|(?:(?:quiero|quisiera|deseo) )?(?:cancela|cancelar|cancelalo|cancelalos|cancelen|cancelenlo|cancelame|anular|anula|anulen|anulalo)(?: (?:(?:el|mi|este|ese|la|esta|esa) )?(?:pedido|compra))?)/.source;
var QA_SOLO_DEJAR = new RegExp('^(?:(?:por favor|porfa|hola|ok|entonces|mejor|gracias|si) )*' + QA_DEJAR + '(?: (?:por favor )?' + QA_DEJAR + ')*(?: (?:por favor|porfa|porfavor|nomas|gracias))*$');
function qaDudaCancelar(n, crudo) {
  if (qaPedidoCortes(crudo)) return true;
  const t = String(n === undefined || n === null ? '' : n);   // «anular» suelto no: sigue su camino de siempre (puede ser el texto de un dato pedido)
  return qaVacila(t) && !qaPagoYAnula(t) || /\b(?:cancel\w*|pedido|compra|quiero)\b/.test(t) && QA_SOLO_DEJAR.test(t);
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
  var sinNegados = t.replace(/\b(?:no|sin|tampoco|nunca) (?:he |hemos |lo |la |les |te |le )*(?:pag\w*|transf\w*|deposit\w*|cancel\w*|abon\w*|gir\w*|mand\w*|yape\w*)(?: (?:nada|aun|todavia))?\b/g, ' ')
    .replace(/\b(?:no|sin|nunca|tampoco) (?:(?:he|hemos|puse|hice|mande|envie|realice) )?(?:(?:el|la|ningun|un|una|nada de) )?(?:pago|plata|dinero|deposito|transferencia)\b/g, ' ');
  var pago = /\b(?:pague|pagamos|pagado|pagaron|transferi|transferimos|transferido|transfirio|transfirieron|deposite|depositamos|depositado|depositaron|cancele|cancelamos|cancelado|cancelaron|abone|abonamos|abonado|gire|giramos|girado|giraron|comprobante|captura)\b/.test(sinNegados)
    || /\bya (?:\w+ )?(?:pago|deposito|cancelo|abono)\b/.test(sinNegados)
    || /\b(?:hice|hicimos|hizo|realice|realizamos|realizo|mande|mandamos|mando|envie|enviamos|envio|efectue|efectuo) (?:\w+ )?(?:el |la |un |una |mi |su )?(?:pago|deposito|transferencia|qr|abono|giro)\b/.test(sinNegados)
    // Dinero que el cliente dice que YA envió (verbo en pasado) o que reclama; «plata», «dinero» o «yape» sueltos no cuentan (color, cómo pagar).
    || /\b(?:mande|mandamos|envie|enviamos|puse|pusimos) (?:\w+ ){0,2}?(?:plata|dinero|yape)\b|\b(?:plata|dinero) (?:que )?(?:ya )?(?:les |te |le )?(?:mande|mandamos|envie|enviamos|puse|pusimos)\b|\b(?:yapee|yapeamos)\b|\b(?:recuper|regres)\w*\b.*\b(?:plata|dinero|pago)\b|\b(?:pago|deposito|transferencia|giro) (?:que )?(?:ya )?(?:hice|hicimos)\b/.test(sinNegados)
    || /\b(?:donde esta (?:mi|la) (?:plata|dinero)|(?:tienen|llego) (?:mi|la|el) (?:transferencia|deposito|giro|pago)|que pasa con mi (?:deposito|transferencia|giro|pago)|el pago ya esta hecho|salio de mi cuenta|hacen la devolucion|devuelven lo pagado|llego mi (?:dinero|plata)|mi (?:plata|dinero) de vuelta|hice un yape|mi (?:transferencia|pago) ya salio|ya dio la plata)\b/.test(sinNegados);
  return pago && /\banul\w*\b|\bcancel(?:a|en|ar|alo|ala|enlo|enla|arlo|arla)\b|\bya no (?:lo |la |los |las )?quiero\b|\bya no (?:lo |la |los |las )?queremos\b|\bno (?:lo|la|los|las) quiero\b|\bme arrepenti\b|\b(?:quit|borr|elimin|vaci)\w* (?:todo|el pedido|mi pedido)\b/.test(t);
}
// Con el QR ABIERTO, ¿el cliente pide anular el pedido ENTERO? Entonces lo ve SIEMPRE una persona, sin buscar si dijo que pagó (botón de Andres, 15/12/2026): una lista de formas de decir «ya pagué» nunca está completa.
// Quitar UNA pieza de varias sigue su camino; «no anules mi pedido» y «ya no quiero nada más» no anulan, ni «cancelar el pedido» (en Bolivia es pagarlo).
function qaAnulaConQr(n, nombresDelPedido, crudo) {
  var t = String(n === undefined || n === null ? '' : n);
  var nombres = Array.isArray(nombresDelPedido) ? nombresDelPedido : [];
  if (!qaPagoYAnula(t)) t = qaResto(t, crudo);
  if (t === '' || !qaPagoYAnula(t) && qaVacila(t)) return false;
  if (nombres.length > 1 && qaNombraUna(t, nombres)) return false;
  if (/\bno (?:me |lo |la |se )?(?:anul|cancel|quit|borr|elimin|vaci)\w*/.test(t) || /\bya no quiero nada mas\b/.test(t)) return false;
  return qaPagoYAnula(t) || qaPideVaciar(t, nombres, true, crudo) !== '' || /\banul\w*\b/.test(t) || /\bya no (?:lo |la |los |las )queremos\b/.test(t);
}
