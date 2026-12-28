// =============================================================================
// MÓDULO VENTA DIGITAL · SALIDA DEL QR ABIERTO (prefijo `sq`) · ajuste n.º 4 (parte del QR abierto) de la migración del flujo de venta digital con código propio (18/12/2026)
// =============================================================================
// Qué es: con el QR de cobro YA enviado, ¿el cliente pide ANULAR el pedido o hace una PREGUNTA libre? Antes, con el QR abierto, una pregunta recibía el recordatorio del QR o pasaba con recepción, y «ya no lo quiero»
// pasaba siempre con una persona (chats reales del 16/12/2026). Ahora se SALE del QR abierto: `sqSalida` decide 'anular' (el código cierra el cobro y vacía el pedido; lo ejecuta quien incluye la pieza con su mecanismo de
// `cancelarCobro`) o 'pregunta' (responde el modelo y, al final, una línea retoma el comprobante del QR: `sqConRecordatorio`). Con '' sigue el camino de siempre.
// NUNCA anula ni responde solo (la decisión del cierre del cobro y de la redacción es de quien incluye la pieza): solo CLASIFICA. Con dinero de por medio («ya pagué y quiero que me devuelvan», `qaPagoYAnula`) devuelve '' y lo ve una PERSONA:
// jamás se afirma que un pago se recibió, se verificó ni se acreditó; el cobro lo confirma el banco y el comercio.
// Zona: MÓDULO (venta-digital). Funciones PURAS: sin `require`, red, reloj ni globales de Node, sin importaciones y sin retorno de nivel superior; incluibles byte a byte en un nodo Code de n8n (JavaScript).
// Se pega DESPUÉS de `modulos/pedidos/pedido-con-qr-abierto.js` (usa `qaPagoYAnula`, `qaAnulaConQr`, `qaHablaDelPago` y `qaPideVaciar`, que se leen como globales al CORRER). Sin ningún texto ni nombre de un cliente: los textos son DATO del comercio (`frases`).
// Mensajes por conversación: 0 agregados, 0 quitados en la anulación (un solo mensaje, el de siempre); la pregunta sale con su respuesta y la línea del QR en el MISMO mensaje.
//
// `sqSalida(texto, n, nombresDelPedido)` → 'anular' | 'pregunta' | ''. `texto` es el mensaje crudo (solo se mira si trae «?»); `n` el mismo ya normalizado (sin tildes, en minúsculas); `nombresDelPedido` los nombres normalizados de las piezas.
// =============================================================================
// Léxico del castellano: el comienzo de una pregunta sin signos, y la orden de cambiar el pedido (que NO es una pregunta aunque traiga «?»).
const SQ_RE_INTERROGATIVO = /^(?:que|cual|cuales|cuanto|cuanta|cuantos|cuantas|como|donde|cuando|quien|es|son|tiene|tienen|trae|traen|incluye|incluyen|hay|sirve|sirven|funciona|viene|vienen|puedo|se puede|hacen|hace|cuesta|demora|tarda|instalan|se instala|el|la|los|las) /;
const SQ_RE_ORDEN = /\b(?:quiero|quisiera|agrega\w*|anade\w*|suma\w*|cambia\w*|pon\w*|dame|deme|mejor|prefiero|otro|otra|otros|otras|llevo|llevar)\b|\d+ (?:de|unidad|unidades)\b/;
// Una duda SOBRE anular («¿puedo anular?», «¿cómo anulo el pedido?») es una pregunta, no una anulación; una negación («no anules mi pedido») no es nada.
const SQ_RE_DUDA_ANULAR = /\b(?:puedo|podria|se puede|como|hasta cuando|que pasa si)\b.*\b(?:anul|cancel)\w*/;
const SQ_RE_NO_ANULES = /\bno (?:me |lo |la |se )?(?:anul|cancel|quit|borr|elimin|vaci)\w*/;
function sqSalida(texto, n, nombresDelPedido) {
  const t = String(n === undefined || n === null ? '' : n).trim();
  if (t === '') return '';
  const nombres = Array.isArray(nombresDelPedido) ? nombresDelPedido : [];
  if (qaPagoYAnula(t)) return '';   // dinero de por medio: lo ve una persona
  if (SQ_RE_NO_ANULES.test(t)) return '';
  const duda = SQ_RE_DUDA_ANULAR.test(t);
  if (!duda && qaAnulaConQr(t, nombres, texto)) return 'anular';
  if (qaHablaDelPago(t)) return '';   // el recordatorio del QR ya es la respuesta a una pregunta del pago o del comprobante
  if (!duda && qaPideVaciar(t, nombres, true, texto) !== '') return '';   // quitar UNA pieza de varias sigue su camino de siempre
  const pregunta = duda || String(texto === undefined || texto === null ? '' : texto).indexOf('?') >= 0 || SQ_RE_INTERROGATIVO.test(t);
  return pregunta && (duda || !SQ_RE_ORDEN.test(t)) ? 'pregunta' : '';
}
// La respuesta con la línea que retoma el comprobante del QR al final (un solo mensaje). Sin respuesta, solo la línea. Si la respuesta ya nombra el comprobante no se repite.
function sqConRecordatorio(respuesta, recordatorio) {
  const r = String(respuesta === undefined || respuesta === null ? '' : respuesta).trim();
  const l = String(recordatorio === undefined || recordatorio === null ? '' : recordatorio).trim();
  if (l === '') throw new Error('sqConRecordatorio: falta el recordatorio (dato del comercio)');
  if (r === '') return l;
  return /comprobante/i.test(r) ? r : r + '\n\n' + l;
}
