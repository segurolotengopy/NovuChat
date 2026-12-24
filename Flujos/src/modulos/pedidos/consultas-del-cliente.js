// =============================================================================
// CONSULTAS DEL CLIENTE (prefijo `qd`): envíos, confianza y estado del pedido, PURAS
// =============================================================================
// Se pega DELANTE del código de un nodo Code. Sin `require`, `URL`, `Buffer` ni `crypto`. Funciones globales sin `export`.
// No conoce a ningún cliente: el texto de envíos y de confianza es un dato del comercio (`base.textoEnvios`, `base.textoConfianza`).
// Ante la duda NO reconoce la consulta: un falso positivo interrumpe una venta.
// 21/12/2026: «Estos productos tienen garantiaM» (con un error de tipeo y el verbo en medio) también es la pregunta por la garantía: la palabra tolera una letra de más o de menos y el verbo «tiene/viene/incluye/cuenta con» antes de «garantía» cuenta como pregunta; el reclamo («compré y no funciona») sigue sin ser consulta.
//
// DEPENDE de (el armador las incluye antes, nunca se copian):
//   pvPreguntaEnvio   Flujos/src/modulos/pedidos/envio.js
//   rcEsSeguimiento   Flujos/src/core/conversacion/respuesta-coherente.js
//   vcResumen         Flujos/src/modulos/venta-digital/carrito.js
//
//   qdPideDescuento(n)                -> el mensaje normalizado pide un descuento o una rebaja
//   qdEsPregunta(crudo, n)            -> el mensaje es una pregunta (signo o inicio interrogativo, tras un saludo)
//   qdConsulta(n, crudo, hayPedido)   -> 'seguimiento' | 'confianza' | 'envios' | ''
//   qdContesta(clave, texto)          -> el texto (crudo) del modelo YA contesta la consulta 'envios' o 'confianza' en una oración que informa (no en una pregunta)
//   qdIncluyeEnvio(n)                 -> pregunta si el precio incluye el envío (o «con envío», «envío gratis»): quien arma el texto dice PRIMERO que se suma aparte
//   qdPideDomicilio(n, crudo)         -> PREGUNTA si la entrega es a domicilio
//   qdCostoDeEnvio(n)                 -> pregunta CUÁNTO cuesta el envío, en cualquier orden, o «cuánto me sale puesto en <lugar>»
//   qdPreguntaPago(n)                 -> pregunta cómo se paga o si aceptan un medio (el texto lo arma el flujo según lo que el comercio tiene cargado)
//   qdTextoPago(medio, usted)         -> cómo se paga: 'transferencia', 'qr' o, sin cobro cargado, lo coordina recepción. Nunca afirma un pago ni da un alias
//   qdTexto(clave, base)              -> el texto del comercio para 'envios' o 'confianza' ('' si falta o es un marcador), sin su pregunta final (`qdSinPreguntaFinal`)
//   qdSinPreguntaFinal(texto)         -> el dato del comercio sin las preguntas que lo cierran: va antepuesto a la pregunta del código, que es la única del mensaje
//   qdTextoSeguimiento(lineas)        -> lo que el código sabe del pedido ('' si no hay líneas)
//   qdMotivoAviso(clave)              -> el motivo del aviso al comercio ('' si la clave no avisa)

var QD_SALUDO = /^(?:(?:hola|buenas|buenos dias|buenas tardes|buenas noches|disculpa|disculpe|oye|oiga|y|pero|ah|ok) )+/;
var QD_INICIO_PREGUNTA = /^(?:que|cual|cuales|como|donde|cuando|cuanto|cuanta|por que|por cual|hacen|realizan|tienen|tiene|puedo|pueden|se puede|es|son|dan|ofrecen|manejan|envian|mandan)\b/;
var QD_CONFIANZA = /\b(?:es seguro|sera seguro|es confiable|son confiables|puedo confiar|confianza|me va a llegar|me llegara|estafa|garantia|garantias)\b/;
var QD_RECLAMO = /\b(?:roto|rota|rotos|rotas|rompio|rompieron|falla\w*|fallo|danad\w*|defectuos\w*|devol\w*|devuelv\w*|reclam\w*|compre|compramos|recibi|no funciona|no prende|no enciende)\b/;
var QD_ENVIO = /\b(?:envio|envios|enviar(?:lo|la|los|las|me|melo|mela)? (?:a|al|hasta|para)|encomienda|encomiendas|flota|flotas|transportadora|transportadoras)\b|\bpor (?:que|cual) empresa\b/;
var QD_AJENO_AL_ENVIO = /\b(?:comprobante|captura|pago|pagar|qr|datos|fotos?|imagen|imagenes|videos?|catalogo|lista|informacion|cotizacion|link|enlace|ubicacion|direccion|nombre|carnet|ci)\b/;
var QD_LEYENDA = /\b(?:precio final|se confirman?|confirmamos)\b/;

// Revisión del PR #1400: también «hay garantía», «¿cuánto dura la garantía?» / «la garantía cuánto dura», «de cuánto es la garantía» y la palabra sola («garantía», «y la garantía»).
var QD_GARANTIA_VERBO = /\b(?:tienen?|vienen?|incluyen?|(?:vienen?|cuentan?|incluyen?) con) (?:(?:su|la|una|alguna|con) )?garantia\b|\bhay garantia\b|\bgarantia (?:\w+ )?(?:cuanto|que tiempo) (?:\w+ )?dura\b|\b(?:cuanto|que tiempo) (?:\w+ )?dura (?:la|su) garantia\b|\bde cuanto es (?:la|su) garantia\b|^(?:y )?(?:(?:la|su) )?garantias?$/;
// «garantia» con una letra de más, de menos o cambiada, o dos letras vecinas invertidas, en singular o plural («garantiam», «garanti», «garntia», «grantia», «garnatia»): una distancia de edición de 1 contra «garantia» o «garantias».
function qdEsGarantia(w) {
  if (w.charAt(0) !== 'g') return false;
  var objetivos = ['garantia', 'garantias'];
  for (var k = 0; k < objetivos.length; k++) {
    var o = objetivos[k];
    if (w === o) return true;
    if (Math.abs(w.length - o.length) > 1) continue;
    var i = 0;
    while (i < w.length && i < o.length && w.charAt(i) === o.charAt(i)) i++;
    var a = w.slice(i), b = o.slice(i);
    if (a.slice(1) === b || a === b.slice(1) || a.slice(1) === b.slice(1)) return true;
    if (a.length === b.length && a.length >= 2 && a.charAt(0) === b.charAt(1) && a.charAt(1) === b.charAt(0) && a.slice(2) === b.slice(2)) return true;   // dos letras vecinas cambiadas de lugar («garnatia»)
  }
  return false;
}
// Errores de tipeo frecuentes en estas preguntas («asén envío a…», «hasen embios»): se corrigen SOLO para reconocer la consulta; nunca cambian lo que se guarda ni lo que ve el modelo.
function qdSinTipeo(n) {
  return String(n === undefined || n === null ? '' : n).replace(/\b(?:asen|hasen|acen|azen|hazen)\b/g, 'hacen').replace(/\b(?:realisan|reali[sz]an)\b/g, 'realizan').replace(/\b(?:tinen|tienn?en|tiennen)\b/g, 'tienen')
    .replace(/\b(?:embi|enbi|emvi)(o|os|an|ar|arme|arlo|arla)\b/g, 'envi$1').replace(/\bgaranti[sz]a\b/g, 'garantia')
    .replace(/\bg[a-z]{4,8}\b/g, function (w) { return qdEsGarantia(w) ? 'garantia' : w; });
}
function qdPreguntaPago(n) {
  var t = qdSinTipeo(n).replace(QD_SALUDO, '');
  if (t === '' || t.length > 120 || /\b(?:ya|pague|pagamos|pagado|transferi|deposite|comprobante|captura|factura|para pagar)\b/.test(t)) return false;
  if (/\b(?:mand\w*|pas\w*|envi\w*|dame|deme)\b.*\bqr\b/.test(t)) return false;   // pedir el QR («que me pases el QR») es pagar, no preguntar cómo
  return /\b(?:como|cual|cuales|donde|cuando|a que cuenta)\b.*\b(?:pago|pagos|pagar|se paga|pagaria|cobran)\b/.test(t) || /\b(?:forma|formas|medio|medios|metodo|metodos|opciones|tema) (?:de|del) pago\b/.test(t)
    || /\b(?:acepta|aceptan|reciben|recibe)\b.*\b(?:transferencia|transferencias|qr|alias|deposito)\b/.test(t) || /\b(?:puedo|se puede|puede) pagar\b/.test(t);
}
function qdTextoPago(medio, usted) {
  var su = usted === true ? 'su' : 'tu', te = usted === true ? 'le' : 'te';
  if (medio === 'transferencia') return 'El pago es por transferencia: al confirmar ' + su + ' pedido ' + te + ' explico cómo seguir.';
  if (medio === 'qr') return 'El pago se hace con un QR que ' + te + ' envío al confirmar ' + su + ' pedido.';
  return 'El pago lo coordina recepción al confirmar ' + su + ' pedido.';
}
function qdPideDescuento(n) {
  return /\b(descuento|descuentos|rebaja|rebajas|regateo|regatear|mejor precio|precio especial|me lo deja en)\b/.test(String(n || ''));
}

function qdEsPregunta(crudo, n) {
  if (/[?¿]/.test(String(crudo === undefined || crudo === null ? '' : crudo))) return true;
  var t = qdSinTipeo(n).replace(QD_SALUDO, '');
  return QD_INICIO_PREGUNTA.test(t) || QD_GARANTIA_VERBO.test(t);
}

// DOS CONSULTAS EN UN MENSAJE («¿Envían a Sucre? ¿Qué garantía tienen?», prueba real del 24/12/2026: el texto fijo contestaba una y callaba la otra). Con dos temas, o dos preguntas, no contesta el texto fijo: lo redacta el modelo, que tiene los datos del comercio.
var QD_TEMAS = [/\b(?:envio|envios|envian|enviar\w*|flota|encomienda|transportadora|domicilio)\b/, /\bgarantias?\b/, /\b(?:horarios?|abren|atienden|abierto)\b/, /\b(?:donde (?:estan|quedan)|ubicacion|direccion)\b/, /\b(?:pago|pagar|tarjeta|cuotas|transferencia)\b/, /\bcolor(?:es)?\b/, /\b(?:precio|cuanto (?:cuesta|sale|esta|vale)|que (?:precio|costo))\b/];
function qdEsCompuesta(crudo) {
  var t = qdSinTipeo(String(crudo === undefined || crudo === null ? '' : crudo).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
  var temas = {};
  t.split(/[?!.;,¿¡]+| y | ademas /).forEach(function (x) { for (var i = 0; i < QD_TEMAS.length; i++) if (QD_TEMAS[i].test(x)) { temas[i] = true; break; } });
  var preguntas = t.split('?').slice(0, -1).filter(function (x) { return x.replace(/[¿¡!.,]/g, ' ').trim().replace(QD_SALUDO, '').split(/\s+/).length >= 2; });
  return Object.keys(temas).length >= 2 || preguntas.length >= 2;
}

function qdConsulta(n, crudo, hayPedido, redactaElModelo) {
  var t = qdSinTipeo(n);
  var c = String(crudo === undefined || crudo === null ? '' : crudo);
  if (t === '' || t.length > 200) return '';
  if (rcEsSeguimiento(c, hayPedido === true)) return 'seguimiento';
  if (redactaElModelo === true && qdEsCompuesta(c === '' ? t : c)) return '';   // sin texto del modelo, el dato fijo sigue
  var pregunta = qdEsPregunta(c, t);
  // «¿cuándo me llega?» pide un plazo, no confianza: el dato del comercio no lo contesta.
  var plazo = /\b(?:cuando|cuanto|hora|horas|dia|dias|hoy|manana|semana|demora|tarda)\b/.test(t);
  if (pregunta && !/\b(?:fotos?|imagen|imagenes|videos?|catalogo|lista|informacion|cotizacion|link|enlace)\b/.test(t) && QD_CONFIANZA.test(t) && !QD_RECLAMO.test(t) && !/\bllego\b/.test(t) && !(plazo && /\bllega/.test(t))) return 'confianza';
  if (qdIncluyeEnvio(t)) return 'envios';
  if (QD_AJENO_AL_ENVIO.test(t) || QD_LEYENDA.test(t)) return '';
  if (qdCostoDeEnvio(n)) return 'envios';   // «¿cuánto me sale puesto en <lugar>?» es el costo del envío (auditoría del 23/12/2026)
  if (pvPreguntaEnvio(t)) return 'envios';
  if (pregunta && QD_ENVIO.test(t)) return 'envios';
  return '';
}

// ¿Pregunta CUÁNTO cuesta el envío? (auditoría de la comercial, 23/12/2026). En cualquier orden («el envío cuánto sale», «cuánto cuesta enviar 50 kilos a Salta») y «¿cuánto me sale puesto en <lugar>?».
// NO es el costo: el plazo («cuánto tarda el envío») ni pedir que le MANDEN algo («envíame el precio»).
var QD_PUESTO_EN = /\bcuanto\b.{0,40}\bpuest[oa]s? en\b(?! (?:oferta|vitrina|la (?:foto|vitrina|pagina)|el (?:catalogo|estante))\b)/;
var QD_ENVIO_NOMBRADO = /\b(?:envios?|flete|enviar(?:lo|la|los|las)?|envian|envia(?:n)?(?:lo|la|los|las)|mandarlo|mandarla|delivery)\b/;
var QD_MANDAME = /\b(?:envia|envie|enviar|manda|mande|mandar)(?:me|nos)(?:lo|la|los|las)?\b|\b(?:me|nos) (?:(?:pueden|puede|podes|podrias|puedes) )?(?:enviar|envias|envia|envian|mandar|mandas|mandan)\b/;
var QD_PALABRA_DE_COSTO = /\b(?:costo|precio|valor|tarifa|exacto)\b|\bcuant[oa](?: (?:me|nos|le))? (?:sale|salen|saldria|cuesta|cuestan|costaria|cobran|cobra|vale|valdria|queda|quedaria|es|seria|sera|por|el|del)\b|\bcuanto$/;
function qdCostoDeEnvio(n) {
  var t = qdSinTipeo(n);
  if (t === '' || t.length > 200) return false;
  if (QD_PUESTO_EN.test(t)) return true;
  return QD_ENVIO_NOMBRADO.test(t) && !QD_MANDAME.test(t) && QD_PALABRA_DE_COSTO.test(t);
}

// 24/12/2026: «¿El precio incluye el envío?» recibía «¡Sí, enviamos…!», que se lee como incluido. Y «¿me lo entregan a domicilio?» no se contesta con la lista de transportadoras.
var QD_INCLUYE_ENVIO = /\b(?:incluid[oa]s?|incluyen?) (?:(?:ya )?(?:el|los) )?envios?\b|\benvios? (?:(?:esta|es|va|viene|ya) )?(?:incluid[oa]s?|aparte|gratis)\b|\b(?:precio|valor|costo|cuesta|sale)\b.{0,40}\bcon (?:el )?envio\b|\bcon (?:el )?envio incluido\b/;
var QD_DOMICILIO = /\b(?:entrega[nr]?(?:melos?|melas?|lo|la)?|llevan|llevar(?:melo|mela|lo|la)?|traen)\b.*\b(?:a domicilio|a (?:mi |la )?(?:casa|puerta)|puerta a puerta)\b|\b(?:entregas?|repartos?) a domicilio\b/;
function qdIncluyeEnvio(n) { var t = qdSinTipeo(n); return t.length <= 200 && QD_INCLUYE_ENVIO.test(t); }
function qdPideDomicilio(n, crudo) { var t = qdSinTipeo(n); return t.length <= 200 && qdEsPregunta(crudo, t) && QD_DOMICILIO.test(t); }

// ¿El texto del modelo YA contesta lo que preguntó? (auditoría de la comercial, 23/12/2026, punto 4a: salían pegados el dato fijo del comercio y la respuesta del modelo sobre lo mismo). Solo cuentan las oraciones que
// INFORMAN: «¿prefieres recojo o envío?» no dice si hacen envíos. Si contesta, el dato fijo sobra; si no, sale el dato fijo con el paso del código.
function qdContesta(clave, texto) {
  var n = String(texto === undefined || texto === null ? '' : texto).split(/(?<=[.!?…])\s+|\n+/).filter(function (o) { return !/[?¿]/.test(o); }).join(' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (clave === 'envios') return /\b(?:enviamos|envian|envio a |envios? (?:a|al|hacia|hasta|por) |(?:hacemos|realizamos|si,? hay) envios?|(?:el|los) envios? (?:se|es|son|va|van|sale|salen|cuesta|depende|llega|llegan)|despachamos|despachos?|flotas?|encomiendas?|transportadoras?)/.test(n);
  return clave === 'confianza' ? /\b(?:garantias?|importadores|confia\w*|(?:es|son|somos|compra|pago) (?:(?:una?|muy|totalmente|tienda) )*segur[oa]s?(?! que\b))\b/.test(n) : false;
}

// El texto del modelo sin las oraciones que ya contestan `clave` (para cuando el dato del comercio sale de todos modos: nunca las dos).
function qdSinContestacion(clave, texto) {
  if (typeof texto !== 'string') return texto;
  return texto.split('\n').map(function (l) { return l.split(/(?<=[.!?…])\s+/).filter(function (o) { return !qdContesta(clave, o); }).join(' '); }).join('\n').trim();
}

function qdTexto(clave, base) {
  var campo = clave === 'envios' ? 'textoEnvios' : clave === 'confianza' ? 'textoConfianza' : '';
  if (campo === '' || base === null || typeof base !== 'object') return '';
  var v = typeof base[campo] === 'string' ? base[campo].replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/[ \t]+/g, ' ').trim() : '';
  if (v === '' || /^REEMPLAZAR_/.test(v)) return '';   // la forma de expresión regular: la guardia de publicación no la toma por un marcador sin sustituir
  return qdSinPreguntaFinal(v).slice(0, 600);
}
// El dato del comercio (envíos, confianza) va SIEMPRE antepuesto, en el MISMO mensaje, a lo que agrega el código: la pregunta fija, el paso pendiente, la oferta del código o la respuesta del modelo.
// Esa es la invitación a seguir; si el dato cierra con su propia pregunta salen dos seguidas («Enviamos a todo el país. ¿Qué te interesa?\n\n¿Qué buscas?»; conversación real del 20/12/2026). Se quitan las preguntas
// del final que son oraciones propias (abren con «¿» tras un punto, un signo de cierre, un emoji o un salto de línea); una pegada a la oración anterior («…, ¿verdad?») no se toca. Solo preguntas: va entero.
function qdSinPreguntaFinal(texto) {
  var original = String(texto === undefined || texto === null ? '' : texto).trim();
  var x = original;
  for (var i = 0; i < 3 && /\?[^\p{L}\p{N}]*$/u.test(x); i++) {
    var cierre = x.lastIndexOf('?'), abre = x.lastIndexOf('¿', cierre), antes = abre >= 0 ? x.slice(0, abre) : '';
    if (abre < 0 || x.slice(abre + 1, cierre).indexOf('?') >= 0) break;   // sin «¿» propio no se sabe dónde empieza la pregunta: queda
    if (antes.trim() === '') return original;   // solo preguntas: va entero
    if (!/(?:[.!?…]|\p{Extended_Pictographic}[\u{1F3FB}-\u{1F3FF}\uFE0F]*)\s*$|\n\s*$/u.test(antes)) break;   // pegada a la oración anterior: queda
    x = antes.trimEnd();
  }
  return x;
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
