// =============================================================================
// CORE · TEXTO · NOMBRE COMPLETO (prefijo `nc`, constantes `NC_`) · ajuste n.º 10 de la migración del flujo de venta digital con código propio (18/12/2026)
// =============================================================================
// Qué es: el validador del NOMBRE que el cliente escribe cuando el asistente se lo PIDIÓ (el nombre de quien retira o recibe el pedido). Un nombre de dos palabras o más vale tal como lo escribió el cliente,
// con cualquier mezcla de mayúsculas y minúsculas («Nicolas Abel pintos», «Paola monje», «SILVANA SASAKI»): se devuelve con la inicial de cada palabra en mayúscula. Antes, una mezcla de mayúsculas sin otro dato
// (documento o celular) se rechazaba y el asistente repetía la pregunta en bucle (chats reales del 14 al 16/12/2026). La regla de este validador es otra: el MENSAJE ENTERO es el nombre.
// Zona: CORE (texto). Función PURA, autosuficiente: sin `require`, red, reloj ni globales de Node, sin importaciones y sin retorno de nivel superior; incluible byte a byte en un nodo Code de n8n (JavaScript).
// Sin ningún texto, nombre ni dato de un cliente. Mensajes por conversación: 0 agregados, 0 quitados.
//
// `ncNombreCompleto(texto, pidioNombre, d)` → el nombre con inicial mayúscula en cada palabra, o '' si no vale.
//   texto        el mensaje del cliente (crudo).
//   pidioNombre  true solo si el asistente acaba de pedir el nombre: fuera de ese paso NUNCA se acepta nada (cualquier frase de dos palabras sería un nombre).
//   d            { norm(t), rechaza(t) } (ambas obligatorias): `norm` deja el texto sin tildes ni mayúsculas, una sola línea; `rechaza` dice si el texto es una cortesía, una intención, una orden de pagar o hablar con una persona,
//                o una pieza del catálogo (lo decide quien incluye la pieza, con sus detectores). Una función que falta lanza un error que dice cuál.
// Vale si, tras quitar un rótulo inicial («mi nombre es», «me llamo», «a nombre de», «soy»): 2 a 5 palabras de solo letras (con apóstrofo, punto y guion), de 60 caracteres o menos, sin cifras ni signos de pregunta,
// con al menos dos palabras de nombre (no partículas como «de», «del», «la») de dos letras o más, sin ninguna palabra del léxico de frases (`NC_FRASES`) y sin que `rechaza` lo marque.
// =============================================================================
// Léxico del castellano (no es texto de ningún cliente): las palabras que delatan una frase y no un nombre. Ya normalizadas (sin tildes, en minúscula).
const NC_FRASES = new Set(['hola', 'buenas', 'buenos', 'dia', 'dias', 'tarde', 'tardes', 'noche', 'noches', 'gracias', 'ok', 'vale', 'listo', 'si', 'no', 'quiero', 'quisiera', 'necesito', 'puedo', 'pueden', 'puede', 'tienen', 'tiene', 'hay', 'cuanto', 'cuanta', 'cuantos', 'cual', 'cuales', 'como', 'donde', 'cuando', 'porque', 'que', 'quien', 'envio', 'envios', 'envian', 'retiro', 'retiros', 'recojo', 'recoger', 'recoge', 'pagar', 'pago', 'pague', 'transferencia', 'tarjeta', 'credito', 'efectivo', 'precio', 'precios', 'total', 'pedido', 'compra', 'comprar', 'anular', 'cancelar', 'para', 'por', 'con', 'sin', 'desde', 'hasta', 'mi', 'tu', 'su', 'ya', 'me', 'te', 'se', 'le', 'nos', 'les', 'lo', 'es', 'son', 'esta', 'estan', 'mande', 'manda', 'pasa', 'paso', 'persona', 'humano', 'ayuda', 'favor', 'bien', 'bueno']);
// Las partículas de un nombre (no cuentan como «palabra de nombre» ni se capitalizan).
const NC_PARTICULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'da', 'do', 'dos', 'van', 'von', 'san', 'santa']);
const NC_RE_ROTULO = /^(?:(?:mi nombre es|mi nombre|el nombre es|me llamo|a nombre de|nombre|soy)\s*[:,-]?\s+)/;
function ncCapitalizar(p) {
  const apertura = (w) => (w === '' ? w : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
  // «o'brien» y «jean-paul» llevan mayúscula tras el apóstrofo y el guion; «j.» conserva su punto.
  return p.split(/([-'])/).map((t, i) => (i % 2 === 1 ? t : apertura(t))).join('');
}
function ncNombreCompleto(texto, pidioNombre, d) {
  if (d === null || typeof d !== 'object' || typeof d.norm !== 'function') throw new Error('ncNombreCompleto: falta d.norm (debe ser una función)');
  if (typeof d.rechaza !== 'function') throw new Error('ncNombreCompleto: falta d.rechaza (debe ser una función)');
  if (pidioNombre !== true) return '';
  let t = String(texto === undefined || texto === null ? '' : texto).replace(/\s+/g, ' ').trim();
  if (t === '' || t.length > 80) return '';
  // El rótulo se quita comparando sin tildes ni mayúsculas, pero se recorta del texto original (misma longitud en caracteres base).
  const rotulo = NC_RE_ROTULO.exec(d.norm(t));
  if (rotulo !== null && d.norm(t).length === t.length) t = t.slice(rotulo[0].length).trim();
  if (t === '' || t.length > 60 || /[^\p{L} .'-]/u.test(t) || /\.\p{L}/u.test(t)) return '';
  const palabras = t.split(' ').filter((w) => w !== '');
  if (palabras.length < 2 || palabras.length > 5) return '';
  const normales = palabras.map((w) => d.norm(w).replace(/[.'-]/g, ''));
  if (normales.some((w) => w === '' || NC_FRASES.has(w))) return '';
  if (NC_PARTICULAS.has(normales[0]) || NC_PARTICULAS.has(normales[normales.length - 1])) return '';
  if (normales.filter((w) => !NC_PARTICULAS.has(w) && w.length >= 2).length < 2) return '';
  if (d.rechaza(t) === true) return '';
  return palabras.map((w) => (NC_PARTICULAS.has(d.norm(w)) ? d.norm(w) : ncCapitalizar(w))).join(' ');
}
