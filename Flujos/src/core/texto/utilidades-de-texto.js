// CORE · TEXTO · UTILIDADES PURAS (prefijo `ut`; mudanza sin cambio de comportamiento desde la librería propia de un flujo de venta). Funciones PURAS para incluir byte a byte en un nodo Code de n8n (JS): sin importaciones ni globales de Node, sin retorno de nivel superior.
// Qué trae: recorte y normalización de texto, número acotado, conversión de «tú» a «usted» (tabla cerrada de palabras), límite de emojis, fecha de La Paz con su día de la semana y validación del enlace de Google Maps y, desde el 01/12/2026, datos de contacto (nombre con inicial mayúscula, celular por mercado y enmascarado de números). Sin textos ni nombres de un cliente: cada flujo decide cuándo llamarlas.
// Lo incluye cada flujo que lo pide desde su `construir.mjs`; nunca se copia.
function utTexto(v) {
  return String(v === undefined || v === null ? '' : v).trim();
}
function utNorm(t) {
  return String(t === undefined || t === null ? '' : t).normalize('NFKC').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
// El texto que escribe el cliente llega recortado en el borde y sin caracteres de control.
function utLineaDeTexto(v, max) {
  return String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u2028\u2029]/g, ' ').slice(0, max);
}
// Recorta un texto a `max` PUNTOS DE CÓDIGO (no unidades UTF-16) sin partir un par sustituto ni una secuencia de emoji (ZWJ, selectores, modificadores): el corte retrocede hasta un límite de carácter completo.
function utRecortarPuntos(t, max) {
  const cp = Array.from(String(t === undefined || t === null ? '' : t));
  if (cp.length <= max) return cp.join('');
  let corte = max;
  const sigue = (c) => c === '\u200D' || /[\u{FE00}-\u{FE0F}\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}\u0300-\u036F\u20E3]/u.test(c);
  while (corte > 0 && (sigue(cp[corte]) || cp[corte - 1] === '\u200D')) corte--;
  return cp.slice(0, corte).join('').trim();
}
function utNumero(v, tope) {
  return Number.isFinite(v) && v > 0 ? Math.min(Math.floor(v), tope === undefined ? Number.MAX_SAFE_INTEGER : tope) : 0;
}
// Un comercio que trata de USTED (dato del comercio) convierte así sus textos fijos. Los textos fijos del flujo —y las frases comunes que vienen en «tú»— salen en usted: un cambio de palabra por palabra, con palabra completa y respetando la mayúscula inicial. Es una red de código: el prompt pide usted al modelo, pero el prompt no es una barrera.
const UT_USTED = [
  [/\bcuéntame\b/g, 'cuénteme'], [/\benvíame\b/g, 'envíeme'], [/\bescríbeme\b/g, 'escríbame'], [/\bescríbele\b/g, 'escríbale'], [/\bdime\b/g, 'dígame'], [/\bmándame\b/g, 'mándeme'],
  [/\bme envías\b/g, 'me envía'], [/\bme la repites\b/g, 'me la repite'], [/\bme la escribes\b/g, 'me la escriba'], [/\bme lo envías\b/g, 'me lo envía'], [/\bme lo reenvías\b/g, 'me lo reenvía'], [/\bme cuentas\b/g, 'me cuenta'],
  [/\bmostrarte\b/g, 'mostrarle'], [/\bte puedo\b/g, 'le puedo'], [/\bte ayudo\b/g, 'le ayudo'], [/\bte indico\b/g, 'le indico'], [/\bte envío\b/g, 'le envío'], [/\bte interesa\b/g, 'le interesa'], [/\bte gustaría\b/g, 'le gustaría'],
  [/\bpuedes\b/g, 'puede'], [/\bbuscas\b/g, 'busca'], [/\bnecesitas\b/g, 'necesita'], [/\bprefieres\b/g, 'prefiere'], [/\bquieres\b/g, 'quiere'], [/\bquieras\b/g, 'quiera'], [/\bpagues\b/g, 'pague'], [/\bconfirmes\b/g, 'confirme'], [/\bcambiaste\b/g, 'cambió'],
  [/\bno hagas\b/g, 'no haga'], [/\bno transfieras\b/g, 'no transfiera'], [/\bno pagues\b/g, 'no pague'], [/\btransfieras\b/g, 'transfiera'],
  // Los imperativos y pronombres de los textos de la pieza común y de las listas del catálogo («Elige uno…», «toca «Ver más»», «Mira todo el catálogo…», «Pídeme el resto…», «Míralos en el catálogo», «te lo muestro»).
  [/\belige\b/g, 'elija'], [/\beliges\b/g, 'elija'], [/\btoca\b/g, 'toque'], [/\bmira\b/g, 'mire'], [/\bmíralos\b/g, 'mírelos'], [/\bmíralas\b/g, 'mírelas'], [/\bpídeme\b/g, 'pídame'], [/\bte lo muestro\b/g, 'se lo muestro'],
  [/\btus\b/g, 'sus'], [/\btu\b/g, 'su'],
];
function utAUsted(t) {
  let s = String(t === undefined || t === null ? '' : t);
  for (const par of UT_USTED) {
    const re = new RegExp(par[0].source, 'gi');
    s = s.replace(re, (m) => (m[0] !== m[0].toLowerCase() ? par[1][0].toUpperCase() + par[1].slice(1) : par[1]));
  }
  return s;
}
// La fecha y la hora de La Paz (UTC-4 fijo) ya con el día de la semana: el modelo acierta la hora y falla la palabra.
function utFechaLaPaz(ahoraMs) {
  const d = new Date(Number(ahoraMs) - 4 * 60 * 60 * 1000);
  const dias = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const dos = (n) => (n < 10 ? '0' : '') + n;
  return dias[d.getUTCDay()] + ' ' + dos(d.getUTCDate()) + '/' + dos(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear() + ', ' + dos(d.getUTCHours()) + ':' + dos(d.getUTCMinutes()) + ' (hora de La Paz, UTC-4)';
}
// A lo más 4 emojis por mensaje (decisión de Andres, 01/12/2026; antes 2): los demás se quitan.
function utLimitarEmojis(texto) {
  let n = 0;
  return String(texto).replace(/\p{Extended_Pictographic}️?/gu, (e) => (++n <= 4 ? e : '')).replace(/[ \t]{2,}/g, ' ').trim();
}
// El nombre con la inicial de cada palabra en mayúscula («paola monje» → «Paola Monje»). Las ligas («de», «del», «la», «y»…) quedan en minúscula salvo al inicio; una palabra con mayúsculas mezcladas («McDonald») no se toca.
const UT_LIGAS_DE_NOMBRE = ['de', 'del', 'la', 'las', 'los', 'y', 'e', 'da', 'di', 'van', 'von'];
function utCapitalizarNombre(t) {
  return String(t === undefined || t === null ? '' : t).trim().split(/\s+/).filter((w) => w !== '').map((w, i) => {
    const b = w === w.toLowerCase() || w === w.toUpperCase() ? w.toLowerCase() : w;
    return i > 0 && UT_LIGAS_DE_NOMBRE.includes(b) ? b : b.replace(/(^|['-])(\p{L})/gu, (m, a, l) => a + l.toUpperCase());
  }).join(' ');
}
// El CELULAR por mercado, en dígitos. BO: 8 dígitos que empiezan con 6 o 7, con o sin 591 delante. AR: de 10 a 13 dígitos (con o sin 54, 9 o 15; se guardan tal cual, solo dígitos). Cualquier otro valor da ''.
function utNormalizarCelular(s, mercado) {
  let d = String(s === undefined || s === null ? '' : s).replace(/\D/g, '');
  if (mercado === 'AR') return d.length >= 10 && d.length <= 13 ? d : '';
  if (d.length === 11 && d.startsWith('591')) d = d.slice(3);
  return /^[67]\d{7}$/.test(d) ? d : '';
}
// El celular más largo que empieza en `ini`: con `multi`, hasta 6 palabras sueltas de cifras («+591 712 34567», «11 5555 0101»); sin él, solo la primera palabra. { valor, fin } o null.
function utCelularDesde(t, ini, mercado, multi) {
  const m = /^\+?\d[\d.-]*(?: \+?\d[\d.-]*){0,5}/.exec(t.slice(ini));
  if (!m) return null;
  const pal = m[0].split(' ');
  for (let k = multi ? pal.length : 1; k > 0; k--) {
    const s = pal.slice(0, k).join(' ');
    const v = utNormalizarCelular(s, mercado);
    if (v !== '') return { valor: v, fin: ini + s.length };
  }
  return null;
}
// El documento con su rótulo («CI 4412345», «DNI: 30123456»): sus cifras no son nunca un celular (se tapan antes de buscar).
const UT_RE_DOC_ROTULADO = /\b(?:c\.?i\.?|dni|carnet(?: de identidad)?|c[eé]dula(?: de identidad)?|documento)\b[^\d\n]{0,15}?(?:[A-Za-z]{1,3}-?)?\d[\d.-]*/gi;
const UT_RE_ROTULO_CELULAR = /\b(?:celular(?:es)?|cel|cell|tel[eé]fono|tel|whatsapp|wsp|wpp|m[oó]vil)\b[\s.:=-]*(?:(?:es|nro|n[uú]mero|num)\b[\s.:=-]*)*/gi;
// Lo que califica a una cifra como OTRA cosa (monto, pedido, cuenta…): una cifra suelta con esa palabra delante no es un celular.
const UT_RE_NO_ES_CELULAR = /(?:\b(?:nit|bs|ars|monto|cuenta|total|precio|pedido|c[oó]digo|orden|referencia|ref|operaci[oó]n|factura|comprobante)\b|\$)[^\d]{0,15}$/i;
// El celular de un texto del cliente. Con rótulo («cel 71234567», «celular: +591 71234567», «teléfono…»): vale siempre. Sin rótulo: una palabra con forma de celular del mercado y sin una palabra de monto, pedido o cuenta delante.
// Devuelve { valor ('' si no hay), rotulado, resto }: `resto` es el texto SIN el celular, sin su rótulo (también un rótulo sin cifras: «cel») y sin otro número que el rótulo haya calificado.
function utExtraerCelular(texto, mercado) {
  const t = String(texto === undefined || texto === null ? '' : texto);
  const m = t.replace(UT_RE_DOC_ROTULADO, (x) => x.replace(/\d/g, 'X'));
  const cortes = [];
  let valor = '';
  let rotulado = false;
  const rot = new RegExp(UT_RE_ROTULO_CELULAR.source, 'gi');
  let r;
  while ((r = rot.exec(m)) !== null) {
    const p = r.index + r[0].length;
    const c = utCelularDesde(m, p, mercado, true);
    const cola = /^\+?\d[\d.-]*/.exec(m.slice(p));
    const fin = c ? c.fin : (cola ? p + cola[0].length : p);
    cortes.push([r.index, fin]);
    if (c && valor === '') { valor = c.valor; rotulado = true; }
    rot.lastIndex = Math.max(fin, rot.lastIndex);
  }
  if (valor === '') {
    for (const s of m.matchAll(/(?<![\p{L}\d])\+?\d/gu)) {
      if (cortes.some((k) => s.index >= k[0] && s.index < k[1]) || UT_RE_NO_ES_CELULAR.test(m.slice(Math.max(0, s.index - 25), s.index))) continue;
      const c = utCelularDesde(m, s.index, mercado, m.charAt(s.index) === '+');
      if (c && !/^\p{L}/u.test(m.slice(c.fin, c.fin + 1))) { cortes.push([s.index, c.fin]); valor = c.valor; break; }
    }
  }
  let resto = t;
  for (const k of cortes.sort((a, b) => b[0] - a[0])) resto = resto.slice(0, k[0]) + ' ' + resto.slice(k[1]);
  return { valor: valor, rotulado: rotulado, resto: resto.replace(/[ \t]{2,}/g, ' ').trim() };
}
// Las cifras de un dato (documento, celular) en un texto que se REPORTA: salen como `marca` aunque lleven separadores («4.412.345», «712 34567»). Con menos de 5 cifras no se toca nada.
function utEnmascararNumero(texto, dato, marca) {
  const digitos = String(dato === undefined || dato === null ? '' : dato).replace(/\D/g, '');
  if (digitos.length < 5) return String(texto);
  return String(texto).replace(new RegExp(digitos.split('').join('[\\s.-]?'), 'g'), marca);
}
const UT_MAPA_RE = /^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|www\.google\.com\/maps|google\.com\/maps|maps\.google\.com)([/?][A-Za-z0-9._~:/?#@!$&()*+,;=%-]*)?$/;
function utEnlaceDeMapaValido(v) {
  const e = typeof v === 'string' ? v : '';
  if (e.length === 0 || e.length > 200 || !UT_MAPA_RE.test(e) || /%2e|%2f|%5c/i.test(e)) return false;
  const ruta = e.replace(/^https:\/\/[^/?#]+/, '').split(/[?#]/)[0];
  if (ruta.split('/').some((s) => s === '.' || s === '..' || /^(?:local_)?url$/i.test(s)) || ruta.includes('//')) return false;
  // En maps.google.com y google.com la ruta es vacía, «/» o empieza en /maps (el resto de Google tiene redirecciones: /local_url, /url, /imgres…).
  if (/^https:\/\/(?:maps\.google\.com|(?:www\.)?google\.com)(?:[/?#]|$)/.test(e) && !(ruta === '' || ruta === '/' || /^\/maps(?:\/|$)/i.test(ruta))) return false;
  return true;
}
