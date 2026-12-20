// =============================================================================
// MÓDULO VENTA DIGITAL · ATAJOS DEL TURNO (prefijo `at`) · batería de 60 casos de Silvana, carril CÓDIGO (19/12/2026)
// =============================================================================
// Qué es: cinco decisiones que el CÓDIGO toma sin modelo sobre un mensaje corto del cliente, con los textos como DATO del comercio (nunca un texto, un lugar ni un nombre de cliente aquí):
//   1. despedida       «gracias» solo, tras recibir el catálogo y sin pedido ni QR: se despide; no reabre el menú.
//   2. retomar         «hola, tengo una consulta» con un pedido pendiente de HACE HORAS: saluda, pregunta en qué ayudar y ofrece retomar el pedido (no repite el paso de datos).
//   3. costo           «¿cuánto cuesta el pedido?» con el pedido en curso: el monto vigente, que el envío se suma aparte y si sigue con sus datos.
//   4. pasero          cualquier mención de «pasero» (solo en el mercado `AR`): NO se cambia el pedido ni se busca como producto; pasa con recepción (aviso + botón). Corrección de Silvana del 19/12/2026.
//   5. envio_provincia «soy de <provincia>» (solo `AR`): fija el ENVÍO y la provincia; se pide lo que falta.
// Zona: MÓDULO (venta-digital). Funciones PURAS y autosuficientes: sin `require`, red, reloj ni globales de Node. Se pega DESPUÉS de `entrega-deducida.js` y `consultas-del-cliente.js` (usa `edModoDeTexto` y `qdConsulta`, que se leen
// como globales al CORRER) y de `carrito.js` (`vcLineas`, `vcMonto`, `vcTotalCentavos`, `vcResumen`, `vcLimpiar`).
// Mensajes por conversación: 0 agregados, 0 quitados (cada atajo responde con el mismo mensaje único que daba la ruta de antes).
//
//   atAtajo(d)            -> null o el plan { tipo, ... } que «Decidir turno» devuelve. `d`: { n (texto normalizado), texto, esAudio, seleccion, pideTienda, esAr, carrito (líneas), qrAbierto, modo, esRetiro(modo), lugares (los del mercado AR),
//                            catalogoOfrecido, pedidos, qrCarrito (cantidad), ultimoMs, ahora, nombraPieza }
//   atTexto(plan, d)      -> el texto de la despedida, del retomar o del costo. `d`: { frase(clave, valores), monto(centavos), nombres [string], total (centavos) }
//   atResolverEntrega(c, d) -> el resultado del turno para `pasero` y `envio_provincia` (mismo contrato que el de «Corregir datos»). `c`: el contexto del resolvedor; `d`: { qrAbierto(c), modoDeBoton(id, modos), idRetiro, idEnvio, topes(),
//                            entregaBase(), pide(entrega, mercado), toqueViejo(c), nombres(lineas, vendibles), frase(clave, valores) }
const AT_RE_GRACIAS = /^(?:(?:ok|okey|listo|dale|bueno|perfecto|genial|excelente|muchas|mil|muy amable) )*gracias(?: (?:por todo|igual|de todos modos))?$/;
const AT_RE_CONSULTA_SOLA = /^(?:(?:hola|buenas|buenos dias|buenas tardes|buenas noches) )*(?:tengo|quiero hacer|queria hacer|quisiera hacer) (?:una|otra) (?:consulta|pregunta|duda)$/;
const AT_RE_COSTO = /\bcuanto\b[^?]{0,40}\b(?:costo|cuesta|cuestan|sale|salen|total|pagar)\b[^?]{0,40}\b(?:pedido|compra|todo)\b/;
const AT_RE_PASERO = /\b(?:pasero|paseros|paseo)\b/;
const AT_RE_PLAZO = /\b(?:cuando|cuanto (?:tarda|demora|tardan|demoran)|en cuanto tiempo)\b.*\b(?:envio|despacho|llega|llegan|entrega)/;
const AT_RE_DATO_ROTULADO = /\b(?:dni|doc(?:umento)?|cedula|ci|cel(?:ular)?|tel(?:efono)?)\b[\s:.]*\+?\d/;
const AT_HORA_MS = 3600000;
function atAtajo(d) {
  if (d === null || typeof d !== 'object' || d.esAudio === true || d.seleccion === true) return null;
  const n = String(d.n === undefined || d.n === null ? '' : d.n);
  const hayPedido = Array.isArray(d.carrito) && d.carrito.length > 0;
  if (AT_RE_GRACIAS.test(n) && d.catalogoOfrecido === true && !hayPedido && d.qrAbierto !== true && d.pedidos === 0 && d.qrCarrito === 0) return { tipo: 'despedida' };
  if (d.esAr === true && AT_RE_PASERO.test(n) && d.qrAbierto !== true) return { tipo: 'derivar', motivo: 'quiere_hablar', sinVentana: true };
  if (d.pideTienda === true || !hayPedido || d.qrAbierto === true) return null;
  if (AT_RE_CONSULTA_SOLA.test(n) && d.ultimoMs > 0 && d.ahora - d.ultimoMs > AT_HORA_MS) return { tipo: 'texto_codigo', texto_codigo: 'retomar' };
  if (AT_RE_COSTO.test(n) && d.nombraPieza !== true) return { tipo: 'texto_codigo', texto_codigo: 'costo' };
  if (d.esAr !== true) return null;
  const modo = String(d.modo || '');
  if (modo === '') {
    const dm = edModoDeTexto(d.texto, n, { lugares: d.lugares || [], pidioModo: true });
    const prov = dm.modo === 'envio' ? dm.lugar : '';
    if (prov !== '' && qdConsulta(n, d.texto, false) !== 'envios' && !/^(?:argentina|aguas blancas|pasero|rosario|oran|tartagal)$/.test(prov)) return { tipo: 'envio_provincia', provincia: prov.split(' ').map((w) => (w === 'del' || w === 'de' ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ') };
  }
  return null;
}
// ¿Datos rotulados (documento o celular) y UNA pregunta por el plazo del envío en el mismo mensaje? Entonces los datos se leen (`entrega-por-pasos.js`) y el plazo lo contesta el texto del comercio, antepuesto: `d.frase('plazoDespacho', { CIUDAD })`.
function atPlazo(n) { return AT_RE_PLAZO.test(String(n || '')) && AT_RE_DATO_ROTULADO.test(String(n || '')); }
function atTexto(plan, d) {
  if (plan.tipo === 'despedida') return d.frase('despedida', {});
  if (plan.texto_codigo === 'costo') return d.frase('costoPedido', { MONTO: d.monto(d.total) });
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
// El lugar de la lista del comercio que el cliente NOMBRÓ, con SU ortografía y en mayúscula inicial, seguido de « y a » («Potosí y a »); '' si no nombró ninguno (o solo el país). Para que un texto fijo de envíos diga el destino del cliente o ninguno, nunca el de un caso ajeno.
function atLugarDicho(texto, lugares, norm) {
  const palabras = String(texto === undefined || texto === null ? '' : texto).split(/\s+/).map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter((w) => w !== '');
  let mejor = '';
  for (const l of Array.isArray(lugares) ? lugares : []) {
    if (/^(?:argentina|bolivia|pasero|paseo|aguas blancas)$/.test(l)) continue;
    const k = String(l).split(' ').length;
    for (let i = 0; i + k <= palabras.length; i++) { const frase = palabras.slice(i, i + k).join(' '); if (norm(frase) === l && frase.length > mejor.length) mejor = frase; }
  }
  return mejor === '' ? '' : mejor.split(' ').map((w) => (w === 'de' || w === 'del' ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ') + ' y a ';
}
