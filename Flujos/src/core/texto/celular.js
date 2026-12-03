// CORE · TEXTO · CELULAR (prefijo `cel`; 02/12/2026). Funciones PURAS para incluir byte a byte en un nodo Code de n8n (JS): sin importaciones ni globales de Node, sin retorno de nivel superior.
// Qué trae: leer el celular de un mensaje del cliente (con o sin rótulo, por mercado), normalizarlo y enmascarar un número (documento o celular) en un texto que se REPORTA. Las reglas de cada mercado son DATOS (`CEL_MERCADOS`), no código: un mercado nuevo es una fila. Sin textos ni nombres de un cliente.
// Lo incluye cada flujo que lo pide desde su `construir.mjs`; nunca se copia.

// Las reglas de cada mercado. `prefijo`: el código de país; `quitarPrefijo`: con ese prefijo delante y el largo nacional detrás se quita; `largo`: [mínimo, máximo] de dígitos (sin el prefijo si se quita); `inicio`: con qué empieza un celular de ese mercado (o null).
// BO: 8 dígitos que empiezan con 6 o 7, con o sin 591. AR: de 10 a 13 dígitos (con o sin 54, 9 o 15; se guardan tal cual, solo dígitos). Un mercado desconocido se trata como el primero (BO).
const CEL_MERCADOS = {
  BO: { prefijo: '591', quitarPrefijo: true, largo: [8, 8], inicio: /^[67]/ },
  AR: { prefijo: '54', quitarPrefijo: false, largo: [10, 13], inicio: null },
};
function celReglas(mercado) {
  return Object.prototype.hasOwnProperty.call(CEL_MERCADOS, mercado) ? CEL_MERCADOS[mercado] : CEL_MERCADOS.BO;
}
// El CELULAR por mercado, en dígitos. Cualquier otro valor da ''.
function celNormalizar(s, mercado) {
  const r = celReglas(mercado);
  let d = String(s === undefined || s === null ? '' : s).replace(/\D/g, '');
  if (r.quitarPrefijo && d.length === r.prefijo.length + r.largo[0] && d.startsWith(r.prefijo)) d = d.slice(r.prefijo.length);
  if (d.length < r.largo[0] || d.length > r.largo[1]) return '';
  return r.inicio === null || r.inicio.test(d) ? d : '';
}
// El celular más largo que empieza en `ini`: con `multi`, hasta 6 palabras sueltas de cifras («+591 712 34567», «11 5555 0101»); sin él, solo la primera palabra. { valor, fin } o null.
function celDesde(t, ini, mercado, multi) {
  const m = /^\+?\d[\d.-]*(?: \+?\d[\d.-]*){0,5}/.exec(t.slice(ini));
  if (!m) return null;
  const pal = m[0].split(' ');
  for (let k = multi ? pal.length : 1; k > 0; k--) {
    const s = pal.slice(0, k).join(' ');
    const v = celNormalizar(s, mercado);
    if (v !== '') return { valor: v, fin: ini + s.length };
  }
  return null;
}
// El documento con su rótulo («CI 1234567», «DNI: 30123456»): sus cifras no son nunca un celular (se tapan antes de buscar).
const CEL_RE_DOC_ROTULADO = /\b(?:c\.?i\.?|dni|carnet(?: de identidad)?|c[eé]dula(?: de identidad)?|documento)\b[^\d\n]{0,15}?(?:[A-Za-z]{1,3}-?)?\d[\d.-]*/gi;
const CEL_RE_ROTULO = /\b(?:celular(?:es)?|cel|cell|tel[eé]fono|tel|whatsapp|wsp|wpp|m[oó]vil)\b[\s.:=-]*(?:(?:es|nro|n[uú]mero|num)\b[\s.:=-]*)*/gi;
// Lo que califica a una cifra como OTRA cosa (monto, pedido, cuenta…): una cifra suelta con esa palabra delante no es un celular.
const CEL_RE_NO_ES_CELULAR = /(?:\b(?:nit|bs|ars|monto|cuenta|total|precio|pedido|c[oó]digo|orden|referencia|ref|operaci[oó]n|factura|comprobante)\b|\$)[^\d]{0,15}$/i;
// El celular de un texto del cliente. Con rótulo («cel 71234567», «celular: +591 71234567», «teléfono…»): vale siempre. Sin rótulo: una palabra con forma de celular del mercado y sin una palabra de monto, pedido o cuenta delante.
// Devuelve { valor ('' si no hay), rotulado, resto }: `resto` es el texto SIN el celular, sin su rótulo (también un rótulo sin cifras: «cel») y sin otro número que el rótulo haya calificado.
function celExtraer(texto, mercado) {
  const t = String(texto === undefined || texto === null ? '' : texto);
  const m = t.replace(CEL_RE_DOC_ROTULADO, (x) => x.replace(/\d/g, 'X'));
  const cortes = [];
  let valor = '';
  let rotulado = false;
  const rot = new RegExp(CEL_RE_ROTULO.source, 'gi');
  let r;
  while ((r = rot.exec(m)) !== null) {
    const p = r.index + r[0].length;
    const c = celDesde(m, p, mercado, true);
    const cola = /^\+?\d[\d.-]*/.exec(m.slice(p));
    const fin = c ? c.fin : (cola ? p + cola[0].length : p);
    cortes.push([r.index, fin]);
    if (c && valor === '') { valor = c.valor; rotulado = true; }
    rot.lastIndex = Math.max(fin, rot.lastIndex);
  }
  if (valor === '') {
    for (const s of m.matchAll(/(?<![\p{L}\d.-])\+?\d/gu)) {
      if (cortes.some((k) => s.index >= k[0] && s.index < k[1]) || CEL_RE_NO_ES_CELULAR.test(m.slice(Math.max(0, s.index - 25), s.index))) continue;
      const c = celDesde(m, s.index, mercado, m.charAt(s.index) === '+');
      if (c && !/^\p{L}/u.test(m.slice(c.fin, c.fin + 1))) { cortes.push([s.index, c.fin]); valor = c.valor; break; }
    }
  }
  let resto = t;
  for (const k of cortes.sort((a, b) => b[0] - a[0])) resto = resto.slice(0, k[0]) + ' ' + resto.slice(k[1]);
  return { valor: valor, rotulado: rotulado, resto: resto.replace(/[ \t]{2,}/g, ' ').trim() };
}
// Las cifras de un dato (documento, celular) en un texto que se REPORTA: salen como `marca` aunque lleven separadores («1.234.567», «712 34567», «712-34-567», «712  34567»: hasta 3 espacios, puntos o rayas entre cifras). Con menos de 5 cifras no se toca nada.
function celEnmascararNumero(texto, dato, marca) {
  const digitos = String(dato === undefined || dato === null ? '' : dato).replace(/\D/g, '');
  if (digitos.length < 5) return String(texto);
  // Sin dígito pegado a los lados: un número más largo que lo contiene (un pedido, una cuenta) no se tapa a medias. Salvo que lo anteceda SOLO un prefijo de país (de `CEL_MERCADOS`, con «+» opcional y hasta 3 separadores): el celular pegado a «+591» también se tapa.
  const sep = '[\\s.\\u2010-\\u2015-]{0,3}';
  const pref = Object.keys(CEL_MERCADOS).map((k) => CEL_MERCADOS[k].prefijo).join('|');
  return String(texto).replace(new RegExp('(?:(?<!\\d)|(?<=(?<!\\d)\\+?(?:' + pref + ')' + sep + '))' + digitos.split('').join(sep) + '(?!\\d)', 'g'), marca);
}
