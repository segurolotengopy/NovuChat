// =============================================================================
// MÓDULO VENTA DIGITAL · ATAJOS DEL TURNO (prefijo `at`) · batería de 60 casos de Silvana, carril CÓDIGO (19/12/2026)
// =============================================================================
// Qué es: seis decisiones que el CÓDIGO toma sin modelo sobre un mensaje corto del cliente, con los textos como DATO del comercio (nunca un texto, un lugar ni un nombre de cliente aquí):
//   1. despedida       «gracias» solo, con la conversación ya empezada y sin carrito (haya o no un QR abierto): se despide; no reabre el menú.
//   2. retomar         «hola, tengo una consulta» con un pedido pendiente de HACE HORAS: saluda, pregunta en qué ayudar y ofrece retomar el pedido (no repite el paso de datos).
//   3. costo           «¿cuánto cuesta el pedido?» con el pedido en curso: el monto vigente, que el envío se suma aparte y si sigue con sus datos.
//   4. pasero          cualquier mención de «pasero» (solo en el mercado `AR`): NO se cambia el pedido ni se busca como producto; pasa con recepción (aviso + botón). Corrección de Silvana del 19/12/2026.
//   5. envio_provincia «soy de <provincia>» (solo `AR`): fija el ENVÍO y la provincia; se pide lo que falta.
//   6. saludo          SOLO un saludo («Hola, buenas noches»), escrito o en una nota de voz, tras más de una hora sin escribir, con charla de las últimas 24 h y sin nada pendiente: saluda y ofrece seguir con lo anterior u otra cosa. Sin esto iba al modelo con las últimas 24 h
//                      de la charla delante, y el modelo volvía a mandar los precios de horas antes (conversación real del 31/12/2026). La memoria no se toca: la pregunta siguiente la ve entera.
// Zona: MÓDULO (venta-digital). Funciones PURAS y autosuficientes: sin `require`, red, reloj ni globales de Node. Se pega DESPUÉS de `solo-gracias.js` (`AT_RE_GRACIAS`), `entrega-deducida.js` y `consultas-del-cliente.js` (usa `edModoDeTexto` y `qdConsulta`, que se leen
// como globales al CORRER) y de `carrito.js` (`vcLineas`, `vcMonto`, `vcTotalCentavos`, `vcResumen`, `vcLimpiar`).
// Mensajes por conversación: 0 agregados, 0 quitados (cada atajo responde con el mismo mensaje único que daba la ruta de antes).
// Además, tres funciones de LUGAR (batería de Silvana, CB-26 y CB-46, 20/12/2026): `atLugarNombrado(texto, lugares, norm, aproximado)` (el lugar de la lista que el cliente nombró; con `aproximado`, también el escrito con una falta de tipeo, solo lugares de 10 o más letras),
//   `atLugarDeEnvio(texto, porMercado, destino, mercado, norm)` (el lugar listo para el texto de envíos, «Buenos Aires y a »; con dos destinos de países distintos, ninguno) y `atLugarDicho(texto, lugares, norm)` (la exacta de siempre).
//
//   atAtajo(d)            -> null o el plan { tipo, ... } que «Decidir turno» devuelve. `d`: { n (texto normalizado), texto, esAudio, seleccion, pideTienda, esAr, carrito (líneas), qrAbierto, modo, esRetiro(modo), lugares (los del mercado AR),
//                            catalogoOfrecido, pedidos, qrCarrito (cantidad), ultimoMs, ahora, nombraPieza,
//                            saludado (ya recibió la presentación), conCharla (el modelo vería charla anterior: sin ella no hay nada que repetir), pendiente (viene de un anuncio, recién pasó con recepción, o hay un cobro, un comprobante en revisión, un pedido anotado o un dato pedido que espera) }
//   atTexto(plan, d)      -> el texto de la despedida, del retomar, del saludo o del costo. `d`: { frase(clave, valores), monto(centavos), nombres [string], total (centavos) }
//   atResolverEntrega(c, d) -> el resultado del turno para `pasero` y `envio_provincia` (mismo contrato que el de «Corregir datos»). `c`: el contexto del resolvedor; `d`: { qrAbierto(c), modoDeBoton(id, modos), idRetiro, idEnvio, topes(),
//                            entregaBase(), pide(entrega, mercado), toqueViejo(c), nombres(lineas, vendibles), frase(clave, valores) }
const AT_RE_CONSULTA_SOLA = /^(?:(?:hola|buenas|buenos dias|buenas tardes|buenas noches) )*(?:tengo|quiero hacer|queria hacer|quisiera hacer) (?:una|otra) (?:consulta|pregunta|duda)$/;
// Abre con un saludo y no trae nada más que otro saludo, «qué tal», «cómo estás» o un trato. «Tardes» o «noches» sueltas pueden ser una respuesta: no cuentan.
const AT_RE_SALUDO_SOLO = /^(?:hola+|ola|holis?|hey|buen dia|buenos dias|buendias?|buenas(?: tardes| noches)?|saludos)(?: (?:hola+|buen dia|buenos dias|buenas(?: tardes| noches)?|saludos|que tal|como (?:estas?|estan|le va|te va)|todo bien|amig[oa]s?|senor(?:a|ita|es)?|joven))*$/;
const AT_RE_COSTO = /\bcuanto\b[^?]{0,40}\b(?:costo|cuesta|cuestan|sale|salen|total|pagar)\b[^?]{0,40}\b(?:pedido|compra|todo)\b/;
const AT_RE_PASERO = /\b(?:pasero|paseros|paseo)\b/;
const AT_RE_PLAZO = /\b(?:cuando|cuanto (?:tarda|demora|tardan|demoran)|en cuanto tiempo)\b.*\b(?:envio|despacho|llega|llegan|entrega)/;
const AT_RE_DATO_ROTULADO = /\b(?:dni|doc(?:umento)?|cedula|ci|cel(?:ular)?|tel(?:efono)?)\b[\s:.]*\+?\d/;
const AT_HORA_MS = 3600000;
function atAtajo(d) {
  if (d === null || typeof d !== 'object' || d.seleccion === true) return null;
  const n = String(d.n === undefined || d.n === null ? '' : d.n);
  const hayPedido = Array.isArray(d.carrito) && d.carrito.length > 0;
  const trasPausa = d.ultimoMs > 0 && d.ahora - d.ultimoMs > AT_HORA_MS;
  if (trasPausa && d.saludado === true && d.conCharla === true && d.pendiente !== true && !hayPedido && d.qrAbierto !== true && !(d.qrCarrito > 0) && AT_RE_SALUDO_SOLO.test(n)) return { tipo: 'texto_codigo', texto_codigo: 'saludo' };
  if (d.esAudio === true) return null;
  if (AT_RE_GRACIAS.test(n) && d.ultimoMs !== 0 && !hayPedido) return { tipo: 'despedida' };   // 6c (23/12/2026): con la charla ya empezada y sin carrito (con o sin QR abierto), «gracias» se despide; con carrito, el paso pendiente o el recordatorio del QR
  if (d.esAr === true && AT_RE_PASERO.test(n) && d.qrAbierto !== true) return { tipo: 'derivar', motivo: 'quiere_hablar', sinVentana: true };
  if (d.pideTienda === true || !hayPedido || d.qrAbierto === true) return null;
  if (AT_RE_CONSULTA_SOLA.test(n) && trasPausa) return { tipo: 'texto_codigo', texto_codigo: 'retomar' };
  if (AT_RE_COSTO.test(n) && d.nombraPieza !== true) return { tipo: 'texto_codigo', texto_codigo: 'costo' };
  if (d.esAr !== true) return null;
  const modo = String(d.modo || '');
  if (modo === '') {
    const dm = edModoDeTexto(d.texto, n, { lugares: d.lugares || [], pidioModo: true });
    const prov = dm.modo === 'envio' ? dm.lugar : '';
    if (prov !== '' && qdConsulta(n, d.texto, false) !== 'envios' && atDatoLista('lugaresNoProvincia').indexOf(prov) < 0) return { tipo: 'envio_provincia', provincia: prov.split(' ').map((w) => (w === 'del' || w === 'de' ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ') };
  }
  return null;
}
// ¿Datos rotulados (documento o celular) y UNA pregunta por el plazo del envío en el mismo mensaje? Entonces los datos se leen (`entrega-por-pasos.js`) y el plazo lo contesta el texto del comercio, antepuesto: `d.frase('plazoDespacho', { CIUDAD })`.
function atPlazo(n) { return AT_RE_PLAZO.test(String(n || '')) && AT_RE_DATO_ROTULADO.test(String(n || '')); }
function atTexto(plan, d) {
  if (plan.tipo === 'despedida') return d.frase('despedida', {});
  if (plan.texto_codigo === 'pagoQr') return d.frase('pagoQrEnviado', {});   // «¿cómo pago?» con el QR abierto: el que ya se envió, sin pedir confirmar otra vez
  if (plan.texto_codigo === 'costo') return d.frase('costoPedido', { MONTO: d.monto(d.total) });
  if (plan.texto_codigo === 'saludo') return d.frase('saludoTrasPausa', {});
  return d.frase('retomar', { PEDIDO: d.nombres.join(', ') });
}
// El pedido pasa a RETIRO (`pasero`) o a ENVÍO con la provincia nombrada (`envio_provincia`); el carrito no se toca. Sin pedido, con QR abierto o sin el modo declarado: toque viejo (no hace nada).
function atResolverEntrega(c, d) {
  const f = c.ficha;
  const esPasero = c.plan.tipo === 'pasero';
  const modo = d.modoDeBoton(esPasero ? d.idRetiro : d.idEnvio, c.modos);
  const prov = esPasero ? '' : vcLimpiar(String(c.plan.provincia || ''), 60);
  if (f.carrito.length === 0 || d.qrAbierto(c) || modo === '' || (!esPasero && prov === '')) return d.toqueViejo(c);
  const lineas = vcLineas(f.carrito, c.vendibles, d.topes()).lineas;
  if (lineas.length === 0) return d.toqueViejo(c);
  const limpia = Object.assign(d.entregaBase(), esPasero ? { modo: modo } : { modo: modo, provincia: prov });
  return { tipo: 'modelo', texto: d.frase(esPasero ? 'paseroPropio' : 'envioProvincia', Object.assign({ PEDIDO: d.nombres(lineas, c.vendibles).join(', ') }, esPasero ? {} : { PROVINCIA: prov })),
    lineas: lineas, entrega: limpia, cierre: false, cambio: false, aviso: null, cancelarCobro: false, sinRedaccion: false, sinPieza: false, resumen: vcResumen(lineas), confirmable: false, botonesEntrega: false, sinModelo: true, pide: d.pide(limpia, c.mercado),
    patch: {} };
}
// Listas de lugares que son DATO del comercio (`catalogoExterno.<clave>`, en minúsculas y sin acentos, como la lista de lugares): `lugaresNoDestino` (palabras de la lista que no son un destino: el país, el cruce fronterizo…) y
// `lugaresNoProvincia` (lugares que `edModoDeTexto` reconoce pero que no son una provincia para fijar el envío). Sin el dato, la lista es vacía: nada se descarta.
function atDatoLista(clave) {
  try { const d = typeof vdDato === 'function' ? vdDato('catalogoExterno') : null; return d !== null && typeof d === 'object' && Array.isArray(d[clave]) ? d[clave] : []; } catch (e) { return []; }
}
const atNoDestino = () => atDatoLista('lugaresNoDestino');
// Los lugares de la lista del comercio ESCRITOS con una falta de tipeo («bueno aire» por «buenos aires»): solo los de 10 o más letras (un lugar corto se confunde con otra palabra, «salta» con «falta») y a lo más 2 letras de diferencia
// con la misma cantidad de palabras y la misma letra inicial. Devuelve el LUGAR DE LA LISTA (no la grafía del cliente) o ''. Es lo único que reconoce de más: no inventa ningún lugar ni usa uno por defecto.
function atLugarAproximado(palabras, lugares, norm) {
  const dist = (a, b) => { let fila = Array.from({ length: b.length + 1 }, (_, j) => j); for (let i = 1; i <= a.length; i++) { const nueva = [i]; for (let j = 1; j <= b.length; j++) nueva[j] = Math.min(fila[j] + 1, nueva[j - 1] + 1, fila[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); fila = nueva; } return fila[b.length]; };
  let mejor = ''; let mejorDist = 3;
  for (const l of Array.isArray(lugares) ? lugares : []) {
    if (l.length < 10 || atNoDestino().indexOf(l) >= 0) continue;
    const k = String(l).split(' ').length;
    for (let i = 0; i + k <= palabras.length; i++) { const frase = norm(palabras.slice(i, i + k).join(' ')); const x = frase.charAt(0) === l.charAt(0) ? dist(frase, l) : 9; if (x > 0 && x <= 2 && x < mejorDist) { mejor = l; mejorDist = x; } }
  }
  return mejor;
}
const atTitulo = (s) => String(s).split(' ').map((w) => (w === 'de' || w === 'del' ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
// El lugar de la lista del comercio que el cliente NOMBRÓ, con SU ortografía y en mayúscula inicial; '' si no nombró ninguno (o solo el país). Con `aproximado` (solo cuando el texto no nombra con exactitud ningún lugar de NINGUNA lista), también el que escribió con una falta de tipeo,
// y entonces sale el nombre de la lista. Para que un texto fijo de envíos o de saludo diga el destino del cliente o ninguno, nunca el de un caso ajeno.
function atLugarNombrado(texto, lugares, norm, aproximado) {
  const palabras = String(texto === undefined || texto === null ? '' : texto).split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter((w) => w !== '');
  let mejor = '';
  for (const l of Array.isArray(lugares) ? lugares : []) {
    if (atNoDestino().indexOf(l) >= 0) continue;
    const k = String(l).split(' ').length;
    for (let i = 0; i + k <= palabras.length; i++) { const frase = palabras.slice(i, i + k).join(' '); if (norm(frase) === l && frase.length > mejor.length) mejor = frase; }
  }
  if (mejor !== '') return atTitulo(mejor);
  const aprox = aproximado === true ? atLugarAproximado(palabras, lugares, norm) : '';
  return aprox === '' ? '' : atTitulo(aprox);
}
// El lugar de envío que nombra el cliente, listo para el texto fijo de envíos («Potosí y a »). `porMercado` { <mercado>: [lugares] }; `destino` es el mercado que nombra el texto (`evDestino`, '' si ninguno o si nombra de más de uno);
// `mercado` el del teléfono. Sin destino claro el único camino es la falta de tipeo en la lista del mercado del teléfono, y solo si el texto no nombra con exactitud ningún lugar de ninguna lista (con dos destinos, ninguno).
function atLugarDeEnvio(texto, porMercado, destino, mercado, norm) {
  const listas = porMercado !== null && typeof porMercado === 'object' ? porMercado : {};
  if (destino !== '' && Array.isArray(listas[destino])) { const x = atLugarNombrado(texto, listas[destino], norm, true); return x === '' ? '' : x + ' y a '; }
  const todos = [].concat(...Object.keys(listas).map((m) => (Array.isArray(listas[m]) ? listas[m] : [])));
  if (atLugarNombrado(texto, todos, norm, false) !== '') return '';
  const x = atLugarNombrado(texto, Array.isArray(listas[mercado]) ? listas[mercado] : [], norm, true);
  return x === '' ? '' : x + ' y a ';
}
// Compatibilidad: el lugar de la lista que el cliente NOMBRÓ, seguido de « y a ».
function atLugarDicho(texto, lugares, norm) { const x = atLugarNombrado(texto, lugares, norm, false); return x === '' ? '' : x + ' y a '; }
