// =============================================================================
// MÓDULO VENTA DIGITAL · ENTREGA DEDUCIDA (prefijo `ed`, constantes `ED_`) · ajuste n.º 10 de la migración del flujo de venta digital con código propio (18/12/2026)
// =============================================================================
// Qué es: tres reglas puras de la toma de datos de la entrega que, antes, el cliente pagaba con un bucle de preguntas (chats reales del 14 al 16/12/2026):
//   1. `edModoDeTexto`: DEDUCE el modo (retiro o envío) de lo que el cliente ya dijo («lo recojo en tienda», «soy de <lugar>», «para <lugar>», «envío a <lugar>»), en vez de volver a preguntarlo.
//      «Recibe X» NO es «retira»: quien RECIBE un pedido no lo retira («lo recibe mi hermano» no deduce el retiro). Una pregunta («¿puedo recoger en tienda?») o una negación («no puedo ir a la tienda») no deduce nada.
//   2. `edLimpiarAlRetiro`: al pasar a RETIRO, borra lo que solo pide el envío (departamento, provincia, ciudad, dirección, aclaración y lo que el comercio declare) y conserva el resto.
//   3. `edTextoRetomar`: tras responder una pregunta del cliente en un paso de datos, retoma SOLO lo que falta (sin repetir lo ya capturado ni volver a pedir el modo).
// Zona: MÓDULO (venta-digital). Funciones PURAS, autosuficientes: sin `require`, red, reloj ni globales de Node, sin importaciones y sin retorno de nivel superior; incluibles byte a byte en un nodo Code de n8n (JavaScript).
// Sin ningún texto, nombre ni lugar de un cliente: los LUGARES de envío (departamentos, provincias, ciudades, países) y los textos son DATO del tenant (`catalogoExterno.lugaresDeEnvio`, frases del comercio).
// Mensajes por conversación: 0 agregados, 0 quitados (no envía nada: devuelve decisiones y texto).
//
// `n` es siempre el texto del cliente YA normalizado (sin tildes, en minúsculas, palabras separadas por un espacio); `texto` es el mismo mensaje crudo (solo se mira si trae «?»).
// =============================================================================
// Léxico del castellano (no es texto de ningún cliente).
const ED_RE_CONSULTA = /^(?:puedo|podria|podrian|pueden|se puede|hacen|hay|como|cuanto|cuando|donde|que|cual|tienen|tiene)\b/;
const ED_RE_NEGACION = /\b(?:no|nunca|tampoco)\b/;
// Retiro en primera persona: «lo recojo», «retiro en tienda», «voy a recoger», «paso por la tienda». «Recibe» no aparece aquí: no es «retira».
const ED_RE_RETIRO = /\b(?:recojo|recogerlo|recogerla|recogerlos|recogerlas|recoger|retiro|retirarlo|retirarla|retirar|retirare|recogere|paso a recoger|paso por (?:la |el )?(?:tienda|local|sucursal)|voy (?:a|por) (?:la |el )?(?:tienda|local|sucursal))\b/;
const ED_RE_ENVIO = /\b(?:envio|envios|envia|envian|envie|envien|enviar|enviarlo|envialo|envienlo|mandalo|mandarlo|mandenlo|encomienda|flota|domicilio|delivery|pasero)\b/;
// Cuando el asistente acaba de preguntar «¿retiro o envío?», una respuesta de solo el lugar («tienda»).
const ED_RE_SOLO_TIENDA = /^(?:en |a |por )?(?:la |el )?(?:tienda|local|sucursal)$/;
// Las fórmulas con que se dice dónde vive o adónde va: «soy de X», «para X», «a X», «hasta X», «en X», «desde X».
const ED_RE_ANTES_DE_LUGAR = /^(?:(?:hola|buenas|ok|listo|bueno|entonces|ya) )*(?:(?:soy|somos|vivo|vivimos|estoy|estamos|queda|es) )?(?:de |del |para |a |hasta |en |desde |hacia )?$/;
// Un plural simple no distingue un lugar («buenos aires» y «bueno aire» son el mismo): se compara cada palabra sin su «s» final.
function edSingular(n) { return String(n === undefined || n === null ? '' : n).split(' ').filter((w) => w !== '').map((w) => (w.length > 3 && w.charAt(w.length - 1) === 's' ? w.slice(0, -1) : w)).join(' '); }
// ¿Qué lugar de la lista nombra el texto? { lugar, antes }: el que aparece PRIMERO (a igual posición, el más largo: «santa cruz» antes que «cruz») y lo que el cliente dijo ANTES de él, o { lugar: '', antes: '' } si ninguno.
// Palabras completas. `lugares` es una lista de textos ya normalizados.
function edLugarEnTexto(n, lugares) {
  const palabras = String(n === undefined || n === null ? '' : n).split(' ').filter((w) => w !== '');
  const t = ' ' + edSingular(palabras.join(' ')) + ' ';
  let mejor = null;
  for (const l of Array.isArray(lugares) ? lugares : []) {
    const s = edSingular(l);
    const i = s === '' ? -1 : t.indexOf(' ' + s + ' ');
    if (i >= 0 && (mejor === null || i < mejor.i || (i === mejor.i && s.length > mejor.largo))) mejor = { lugar: l, i: i, largo: s.length };
  }
  if (mejor === null) return { lugar: '', antes: '' };
  return { lugar: mejor.lugar, antes: palabras.slice(0, t.slice(0, mejor.i).split(' ').filter((w) => w !== '').length).join(' ') };
}
// El modo deducido: { modo: 'retiro' | 'envio' | '', lugar }. '' si no hay una señal clara, si es una pregunta, si hay negación, o si las dos señales chocan.
//   d.lugares      lista de lugares de envío ya normalizados (dato del comercio).
//   d.pidioModo    true si el asistente acaba de preguntar el modo: entonces un mensaje de solo un lugar es el destino del envío, y «tienda» a secas es el retiro.
function edModoDeTexto(texto, n, d) {
  const lugares = d !== null && typeof d === 'object' && Array.isArray(d.lugares) ? d.lugares : null;
  if (lugares === null) throw new Error('edModoDeTexto: falta d.lugares (la lista de lugares de envío del comercio)');
  const pidio = d.pidioModo === true;
  const t = String(n === undefined || n === null ? '' : n).trim();
  const vacio = { modo: '', lugar: '' };
  // Un id de botón escrito a mano («entrega:retiro») no es una frase del cliente: no deduce nada (ataque de la revisora, caso 73).
  if (t === '' || /^\s*[a-z_]+:[a-z_]+\s*$/i.test(String(texto || '')) || String(texto || '').indexOf('?') >= 0 || ED_RE_CONSULTA.test(t) || ED_RE_NEGACION.test(t)) return vacio;
  const retiro = ED_RE_RETIRO.test(t);
  const l = edLugarEnTexto(t, lugares);
  const envio = ED_RE_ENVIO.test(t) || (l.lugar !== '' && (pidio || ED_RE_ANTES_DE_LUGAR.test(l.antes + ' ')));
  if (retiro && envio) return vacio;
  if (retiro) return { modo: 'retiro', lugar: '' };
  if (envio) return { modo: 'envio', lugar: l.lugar };
  if (pidio && ED_RE_SOLO_TIENDA.test(t)) return { modo: 'retiro', lugar: '' };
  return vacio;
}
// Al pasar a RETIRO: la entrega sin lo que solo pide el envío. `pasos` es el dato `entregaPorPasos.pasos` ({ retiro, envio_BO, envio_AR }, cada uno una lista de pasos y cada paso una lista de datos): se borra lo que los pasos de envío piden y el retiro no.
// `extra` (opcional) suma los campos de envío que el comercio guarde fuera de los pasos (por ejemplo la empresa de transporte). No toca el modo ni lo que el retiro también pide (nombre, documento, celular). Devuelve una copia.
function edLimpiarAlRetiro(entrega, pasos, extra) {
  if (entrega === null || typeof entrega !== 'object') throw new Error('edLimpiarAlRetiro: falta la entrega');
  if (pasos === null || typeof pasos !== 'object' || !Array.isArray(pasos.retiro) || !Array.isArray(pasos.envio_BO) || !Array.isArray(pasos.envio_AR)) throw new Error('edLimpiarAlRetiro: faltan los pasos (retiro, envio_BO y envio_AR)');
  const planos = (lista) => lista.reduce((a, paso) => a.concat(paso), []);
  const delRetiro = planos(pasos.retiro);
  const soloEnvio = planos(pasos.envio_BO).concat(planos(pasos.envio_AR), Array.isArray(extra) ? extra : []).filter((c, i, a) => a.indexOf(c) === i && delRetiro.indexOf(c) < 0);
  const copia = Object.assign({}, entrega);
  for (const c of soloEnvio) if (Object.prototype.hasOwnProperty.call(copia, c)) copia[c] = '';
  return copia;
}
// Retomar lo que falta tras responder una pregunta: `etiquetas` son los nombres legibles de lo que FALTA (en orden); la plantilla (dato del comercio, con el marcador `{FALTA}`) la completa `frase(plantilla, valores)` de quien llama.
// Con nada pendiente devuelve '' (no se repite nada). La lista se une con comas y «y» antes de la última. Sin repetidos.
function edTextoRetomar(etiquetas, plantilla, frase, y) {
  const lista = (Array.isArray(etiquetas) ? etiquetas : []).filter((e, i, a) => typeof e === 'string' && e.trim() !== '' && a.indexOf(e) === i);
  if (lista.length === 0) return '';
  if (typeof frase !== 'function') throw new Error('edTextoRetomar: falta la función `frase`');
  const union = typeof y === 'string' && y !== '' ? y : 'y';
  const falta = lista.length === 1 ? lista[0] : lista.slice(0, -1).join(', ') + ' ' + union + ' ' + lista[lista.length - 1];
  return frase(plantilla, { FALTA: falta });
}
