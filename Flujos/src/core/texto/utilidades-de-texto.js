// CORE · TEXTO · UTILIDADES PURAS (prefijo `ut`; mudanza sin cambio de comportamiento desde la librería propia de un flujo de venta). Funciones PURAS para incluir byte a byte en un nodo Code de n8n (JS): sin importaciones ni globales de Node, sin retorno de nivel superior.
// Qué trae: recorte de texto (la normalización es `vcNorm` de `carrito.js`), número acotado, conversión de «tú» a «usted» (tabla cerrada de palabras), límite de emojis (con tope como parámetro), nombre con inicial mayúscula, fecha de La Paz con su día de la semana y validación del enlace de Google Maps. Sin textos ni nombres de un cliente: cada flujo decide cuándo llamarlas.
// Lo incluye cada flujo que lo pide desde su `construir.mjs`; nunca se copia.
function utTexto(v) {
  return String(v === undefined || v === null ? '' : v).trim();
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
  // Los textos fijos de un flujo de agenda («Tócale el botón», «Te esperamos en…», «Si ninguno te sirve…», «Escribe nombre y apellidos»): solo frases de varias palabras o palabras sin otro uso. «entendí» termina en vocal acentuada y el \b de JS no la cuenta como letra: por eso la guarda explícita.
  [/\btócale el botón y le escribes directo\b/g, 'toque el botón para escribirle directo'], [/\bno te entendí bien\b/g, 'no entendí bien'],
  [/\btócale el botón\b/g, 'toque el botón'], [/\btócale\b/g, 'tóquele'], [/\brespóndeme\b/g, 'respóndame'], [/\bme repites\b/g, 'me repite'], [/\batenderte\b/g, 'atenderle'], [/(?<=(?:^|\n\s*|[.!?¡¿]\s*))disculpa,/g, 'disculpe,'], [/\bte esperamos\b/g, 'le esperamos'], [/\bte sirve\b/g, 'le sirve'], [/\bte sirva\b/g, 'le sirva'], [/\bte paso\b/g, 'le paso'], [/\bte comunico\b/g, 'le comunico'], [/\bte atiende\b/g, 'le atiende'], [/\bte responde\b/g, 'le responde'], [/\bte entendí(?![a-záéíóúñü])/g, 'le entendí'],
  [/\bayudarte\b/g, 'ayudarle'], [/\borientarte\b/g, 'orientarle'], [/\bofrecerte\b/g, 'ofrecerle'], [/(?<=(?:^|\n\s*|[.!?¡¿]\s*))disculpa que\b/g, 'disculpe que'], [/\bcomunícate\b/g, 'comuníquese'], [/(?<=(?:^|\n\s*|[.!?¡¿]\s*|,\s+|\sy\s))escribe(?= (?:el|la|los|las|nombre)\b)/g, 'escriba'],
  [/\bprefieras\b/g, 'prefiera'], [/\by le escribes\b/g, 'y escríbale'], [/\bte lo responde\b/g, 'se lo responde'], [/\bsi crees que\b/g, 'si cree que'], [/\bves los botones\b/g, 've los botones'],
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
// A lo más `tope` emojis por mensaje (por omisión 2; el comercio que decide otro tope lo pasa como dato): los demás se quitan.
function utLimitarEmojis(texto, tope = 2) {
  const max = Number.isInteger(tope) && tope >= 0 ? tope : 2;
  let n = 0;
  return String(texto).replace(/\p{Extended_Pictographic}\uFE0F?/gu, (e) => (++n <= max ? e : '')).replace(/[ \t]{2,}/g, ' ').trim();
}
// El nombre con la inicial de cada palabra en mayúscula («ana pérez» → «Ana Pérez»). Las ligas («de», «del», «la», «y»…) quedan en minúscula salvo al inicio; una palabra con mayúsculas mezcladas («McDonald») no se toca.
const UT_LIGAS_DE_NOMBRE = ['de', 'del', 'la', 'las', 'los', 'y', 'e', 'da', 'di', 'van', 'von'];
function utCapitalizarNombre(t) {
  return String(t === undefined || t === null ? '' : t).trim().split(/\s+/).filter((w) => w !== '').map((w, i) => {
    const b = w === w.toLowerCase() || w === w.toUpperCase() ? w.toLowerCase() : w;
    return i > 0 && UT_LIGAS_DE_NOMBRE.includes(b) ? b : b.replace(/(^|['-])(\p{L})/gu, (m, a, l) => a + l.toUpperCase());
  }).join(' ');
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
