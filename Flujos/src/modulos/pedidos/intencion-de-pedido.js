// =============================================================================
// MÓDULO PEDIDOS · INTENCIONES DEL PEDIDO (prefijo `ip`): lo que el CÓDIGO reconoce en el texto del cliente de una venta digital (pagar, cambios, pedido corporativo, pieza sin precio, formas de pago).
// =============================================================================
// Etapa 5 de la migración de la venta digital (02/12/2026): sube desde el código propio de un comercio. Se INCLUYE en los flujos que lo piden (`construir.mjs`), nunca se copia. Funciones PURAS: el texto llega ya NORMALIZADO
// (minúsculas, sin tildes ni signos). Sin nombres de comercio: lo que es vocabulario de un comercio (las piezas que vende, la palabra de lo que se cotiza) llega por parámetro desde sus datos. Opciones: ninguna. 0 mensajes.
// El cliente pregunta CÓMO PAGAR (tarjeta, efectivo, formas o métodos de pago): lo dice el código, no el modelo (el filtro de datos de pago le tapaba la respuesta).
// Estrecho a propósito: «quiero pagar» o «pagar con QR» son el cierre del pedido y NO entran aquí.
function ipPreguntaPago(n) {
  const t = String(n || '');
  if (/\d/.test(t) || /\b(no|comprobante|captura|capture|recibo|transferencia|transferi|deposito|deposite|ya pague|pague|pagado|qr|factura|nit)\b/.test(t)) return false;
  return /\b(tarjeta|tarjetas|efectivo|contra ?entrega|contraentrega|formas? de pago|metodos? de pago|medios? de pago|como (se |puedo |hago el )?(paga|pagar|pago)|aceptan .{0,20}(pago|tarjeta|efectivo))\b/.test(t);
}
// «Ya pagué», «ya les transferí», «¿ya les llegó mi pago?»: el cliente DICE que pagó (no pregunta cómo pagar ni pide anular). El código le pide la foto del comprobante; no afirma nada del pago.
// Estrecha: nunca una negación («todavía no pagué»), un reembolso o anulación, ni un mensaje largo. La pregunta «¿ya les llegó mi pago?» cuenta como «dice que pagó» y por eso se prueba ANTES que la pregunta de formas de pago.
function ipDiceQuePago(n) {
  const t = String(n || '').trim();
  if (t === '' || t.length > 200) return false;
  if (/\b(?:anul\w*|devuelv\w*|devol\w*|reembols\w*|reintegr\w*)\b/.test(t)) return false;
  if (/\b(?:no|aun no|todavia no|nunca)\s+(?:he\s+|hemos\s+|le\s+|les\s+)?(?:pag|transf|deposit|yape|cancel|abon)\w*/.test(t)) return false;
  // Un problema, una duda o un pago parcial no son «ya pagué» a secas: van al modelo.
  if (/\b(?:error|dos veces|mitad|equivoc\w*|mal|no me lleg\w*|no se si)\b/.test(t)) return false;
  // Solo el pasado cuenta («pago» a secas es presente: «ya pago con QR» = «ahora pago»). Se quita cada expresión de pago y la cortesía: si queda contenido, el mensaje dice algo más y sigue al modelo.
  const expresiones = [
    /\bya\s+(?:le\s+|les\s+|lo\s+|la\s+)?(?:pague|pagamos|transferi|transferimos|deposite|depositamos|yapee|yapeamos|cancele|cancelamos|abone|abonamos)\b/g,
    /\b(?:acabo|acabamos)\s+de\s+(?:pagar|transferir|depositar|yapear|cancelar|abonar)\b/g,
    /\b(?:hice|hicimos|realice|realizamos|efectue)\s+(?:el|la|mi|un|una)\s+(?:pago|transferencia|deposito|yapeo)\b/g,
    /^\s*(?:pague|pagado|transferido|depositado)\s*$/g,
    /\b(?:les\s+|le\s+)?(?:llego|entro|cayo|recibieron|vieron)\s+(?:mi|el)\s+(?:pago|deposito|transferencia|yapeo)\b/g,
  ];
  let resto = ' ' + t + ' ';
  let dice = false;
  for (const e of expresiones) {
    const quitado = resto.replace(e, ' ');
    if (quitado !== resto) dice = true;
    resto = quitado;
  }
  if (!dice) return false;
  resto = resto.replace(/\b(?:hola|buenos dias|buenas tardes|buenas noches|buenas|ya|listo|ok|el pedido|mi pedido|el pago|por qr|por yape|gracias|muchas gracias|por favor)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (resto !== '') return false;
  return !(ipPreguntaPago(t) || ipPreguntaDondePagar(t));
}
// Una ORDEN de pagar o de cerrar el pedido; «confirmo que es para Oruro» no lo es.
function ipNoQuierePagarAun(n) {
  return /\b(no|aun no|todavia no)\s+(quiero\s+)?(pagar|confirmar|cerrar)\b/.test(String(n || ''));
}
// El cliente PIDE EL QR con otras palabras («¿no me pasas qr?», «pásame el qr», «manda el qr», «me envías el QR»): es la orden de pagar. Un rechazo («no quiero el qr», «sin qr», «no me mandes el qr») no lo es.
// Estrecha: un verbo de dar o enviar (o «quiero/necesito») pegado a «qr». «¿No me pasas qr?» empieza con «no» pero es un pedido; el rechazo usa el subjuntivo o «sin».
const IP_PIDE_QR = /\b(?:me\s+)?(?:pasas?|pasame|pasarias?|pasan|mandas?|mandame|enviam?e|envias?|envian|dame|das|dan|compartes?|compartime|quiero|quisiera|necesito)\s+(?:me\s+)?(?:el\s+|un\s+|su\s+|ese\s+|este\s+|tu\s+|el\s+codigo\s+)?(?:codigo\s+)?qr\b/;
const IP_RECHAZA_QR = /\bno\s+(?:me\s+)?(?:quiero|necesito|mandes|envies|pases|des|hace falta)\b.{0,20}\bqr\b|\bsin\s+(?:el\s+|un\s+|su\s+)?(?:codigo\s+)?qr\b/;
function ipQuierePagar(n) {
  const t = String(n || '');
  if (ipNoQuierePagarAun(t)) return false;
  if (IP_RECHAZA_QR.test(t)) return false;
  if (IP_PIDE_QR.test(t)) return true;
  return /\b(pagar|pagare|pagamos|el qr|confirmo (el|mi|la) (pedido|compra)|confirmar (el|mi) pedido|cerrar (el|mi) pedido|cerremos (el|mi) pedido|me los? llevo|lo llevo|los llevo|proceder? (con )?(el|mi|la) (pedido|pago|compra))\b/.test(t);
}
// «¿Dónde pago?», «¿a qué cuenta deposito?»: pregunta POR EL LUGAR del pago (el QR), no por las formas de pago. Estrecha: sin cifras ni palabras de comprobante, y nunca una negación.
function ipPreguntaDondePagar(n) {
  const t = String(n || '');
  if (/\d/.test(t) || /\b(no|comprobante|captura|capture|recibo|ya pague|pague|pagado|factura|nit)\b/.test(t)) return false;
  return /\b(a? ?donde|adonde) (se |puedo |debo |tengo que |hago el |hay que )?(pago|pagar|paga|deposito|depositar|transfiero|transferir|abono)\b/.test(t)
    || /\b(a que cuenta|en que cuenta|a cual cuenta) (se |puedo |debo |tengo que )?(pago|pagar|paga|deposito|depositar|transfiero|transferir|abono)\b/.test(t);
}
// Personalización (logo, grabado, bordado, empaques) o compra por volumen: no se afirma ni se niega, se deriva. `unidades` = las palabras de pieza que, tras 3 o más dígitos, cuentan como volumen («300 cojines»): dato del comercio.
function ipCorporativo(n, unidades) {
  const t = String(n || '');
  const lista = (Array.isArray(unidades) ? unidades : []).filter((u) => typeof u === 'string' && /^[\p{L}\p{N}?| ]+$/u.test(u) && u !== '');
  return /\b(personaliz\w*|grab\w*|logo|logos|logotipo\w*|empaque\w*|bordad\w*|corporativ\w*|empresarial\w*|mayorista|mayoreo|al por mayor|por mayor|por volumen|volumen|para (mi |la |nuestra )?(empresa|oficina|institucion)|obsequios? (para|de) (mi |la |nuestra )?(empresa|oficina|clientes)|regalos? (para|de) (mi |la |nuestra )?(empresa|oficina|clientes|personal)|souvenirs?)\b/.test(t)
    || (lista.length > 0 && new RegExp('\\b\\d{3,} (?:' + lista.join('|') + ')\\b').test(t));
}
// Cambios, devoluciones, garantías o reclamos: el texto literal del plazo y la derivación. «Cambiar» solo cuenta junto a una compra pasada
// («me regalaron», «compré», «la semana pasada»): «quiero cambiar la cantidad» es un cambio del carrito, no una devolución.
function ipPideCambio(n) {
  const t = String(n || '');
  if (/\b(devolucion\w*|devolver\w*|devuelv\w*|garantia\w*|reclamo\w*|reclamar|defectuos\w*|fallad[oa]s?|politica de cambios?|solicitar un cambio|hacer un cambio)\b/.test(t)) return true;
  return /\bcambi\w*\b/.test(t) && /\b(compre|compramos|me regalaron|regalaron|adquiri|me llego|recibi|la semana pasada|el mes pasado|ayer compre|hace \w+ dias)\b/.test(t);
}
// ¿Nombra una pieza que la consola tiene sin precio? Por su nombre completo, o por la palabra de esas piezas a secas (`palabra` = { singular, plural }, dato del comercio) cuando alguna de ellas la lleva en el nombre.
// Si el cliente nombra una pieza de esa familia CON precio, la palabra a secas no lo manda a cotizar: se vende con su precio. `conPrecio` = los nombres normalizados de los ítems activos con precio.
function ipNombraSinPrecio(n, sinPrecio, conPrecio, palabra) {
  const t = ' ' + String(n || '') + ' ';
  const nombraUnoConPrecio = (Array.isArray(conPrecio) ? conPrecio : []).some((x) => x.indexOf(palabra.singular) >= 0 && t.indexOf(' ' + x + ' ') >= 0);
  return sinPrecio.some((x) => t.indexOf(' ' + x + ' ') >= 0 || (!nombraUnoConPrecio && x.indexOf(palabra.singular) >= 0 && (t.indexOf(' ' + palabra.singular + ' ') >= 0 || t.indexOf(' ' + palabra.plural + ' ') >= 0)));
}

// Un mensaje GENÉRICO entero que pide el precio o más información sin nombrar una pieza («Precio», «¿Cuánto cuesta?», «Más información sobre el producto del anuncio», «Me interesa»). Estricto a propósito: cualquier otra palabra (el nombre de una pieza,
// una cantidad, una pregunta distinta) lo saca de aquí y sigue al modelo. Funciones PURAS sobre texto normalizado.
const IP_GEN_OBJETO = '(?:el |la |este |ese |los |las )?(?:producto|anuncio|articulo|pieza|publicacion)s?(?: (?:del|de el|de este|de la) (?:anuncio|publicacion))?';
const IP_GEN_SUFIJO = '(?: (?:sobre|acerca de|del|de) ' + IP_GEN_OBJETO + '| ' + IP_GEN_OBJETO + ')?';
const IP_PEDIDO_GENERICO = new RegExp('^(?:hola )?(?:buen(?:os|as)? (?:dias|tardes|noches) )?(?:(?:cual es |me dice |me dices |me da |me das |me pasa |me pasas )?(?:el )?precios?|cuanto (?:cuesta|cuestan|vale|valen|sale|salen|es)|me interesa|(?:quiero|quisiera|necesito|me gustaria|desearia) (?:saber |tener |conocer )?(?:el precio|mas info|mas informacion|mas detalles|informacion|info)|(?:mas )?(?:info|informacion|detalles?)|precio e informacion)' + IP_GEN_SUFIJO + '(?: por favor| porfa| gracias)?$');
function ipPedidoGenerico(n) {
  return IP_PEDIDO_GENERICO.test(String(n || '').trim());
}
// Un envío a OTRO PAÍS (`destinos` = dato del comercio, textos normalizados; ausente o vacío = nunca): la palabra de un envío junto a un destino que va precedido de a, al, en, para o hacia («envíos a USA»). «Se usa para viajes» o «vivo en USA»
// (sin una palabra de envío) no cuentan. Quien lo decide es el código; el modelo no afirma ni niega nada.
function ipPideEnvioA(n, destinos) {
  const t = String(n || '');
  const lista = (Array.isArray(destinos) ? destinos : []).filter((d) => typeof d === 'string' && /^[a-z0-9]+(?: [a-z0-9]+){0,3}$/.test(d));
  if (lista.length === 0 || !/\b(?:envi\w*|mand\w*|despach\w*|entreg\w*|courier|flete\w*)\b/.test(t)) return false;
  return new RegExp('\\b(?:a|al|en|para|hacia) (?:los |las |el |la )?(?:' + lista.join('|') + ')\\b').test(t);
}
