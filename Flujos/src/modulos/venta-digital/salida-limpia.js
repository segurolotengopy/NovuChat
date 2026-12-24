// =============================================================================
// SALIDA LIMPIA (módulo venta-digital, prefijo `sl`): el último paso de lo que un flujo de venta le manda al cliente en un turno. PURAS
// =============================================================================
// 18/12/2026. DEPENDE de `cmDecodificarEntidades` (`Flujos/src/core/texto/filtro-redaccion-opciones.js`): se incluye ese archivo en el mismo nodo; aquí no se copia.
// Sin `require`, `URL`, `Buffer` ni `crypto`. Funciones globales sin `export`. No conoce a ningún cliente ni trae ningún texto al cliente: las frases llegan por parámetro.
//
//   slLimpiarTexto(texto)    → el texto sin entidades HTML («m&aacute;s» → «más») y sin mojibake (UTF-8 leído como Latin-1 o CP1252: «mÃ¡s» → «más», «Â¿» → «¿»). Los enlaces (http/https) salen idénticos.
//                              Una secuencia solo se corrige si forma UTF-8 válido y da un carácter de texto latino o de puntuación; si no, queda como estaba.
//   slLimpiarMensaje(m)      → el mismo mensaje (`cmMensaje`) con `texto`, `respaldo` y los textos de su `payload` (cuerpo, pie de imagen, botones, filas, título de lista) limpios. Sin mensaje, lo devuelve tal cual.
//   slSinRepetidos(msgs)     → los mensajes del turno sin los que REPITEN a uno anterior (mismo texto, o un texto que ya va entero dentro de uno anterior; sin distinguir mayúsculas ni espacios).
//                              Nunca quita el primero, uno con evento (el cobro), una imagen ni el botón aparte del catálogo: solo quita, jamás agrega (0 mensajes o menos).
//   slConGrupo(texto, enlace, frase, pedido) → el texto con el enlace del grupo de WhatsApp SOLO desde el dato del comercio: quita todo otro enlace `chat.whatsapp.com` del texto y, si `pedido`,
//                              agrega `frase(enlace)` al final cuando el texto todavía no lo trae. Sin un enlace de grupo válido, no agrega nada.
//   slTextoLibre(d)          → ¿la decisión trae el texto aprobado del modelo con el pedido vacío (`d.textoLibre === true`, texto no vacío, sin líneas)? Entonces sale ese texto, no un texto fijo.

const SL_INTOCABLE = /https?:\/\/[^\s<>"')\]]+/g;
// Los caracteres de CP1252 de 0x80 a 0x9F que no son su propio código (el resto de 0x80-0xFF coincide con Latin-1).
const SL_CP1252 = { 0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e,
  0x2018: 0x91, 0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f };
// Un byte de arranque de UTF-8 (0xC2-0xF4, leído como carácter) seguido de 1 a 3 caracteres que valen como bytes de continuación. Lineal: sin cuantificadores anidados.
const SL_MOJIBAKE = /[Â-ô][\u0080-¿ŒœŠšŸŽžƒˆ˜–—‘-‚“-„†-•…‰‹›€™]{1,3}/g;
const SL_GRUPO = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{10,40}$/;
const SL_GRUPO_EN_TEXTO = /https?:\/\/chat\.whatsapp\.com\/[^\s<>"')\]]*/gi;

function slByte(ch) {
  const n = ch.charCodeAt(0);
  if (n <= 0xff) return n;
  return Object.prototype.hasOwnProperty.call(SL_CP1252, n) ? SL_CP1252[n] : -1;
}
// Lo que se puede devolver al corregir: letras latinas, signos de Latin-1, puntuación general, el euro y la marca registrada. Otra cosa (cirílico, CJK…) deja la secuencia como estaba.
function slEsTextoLatino(cp) {
  return (cp >= 0xa0 && cp <= 0x24f) || (cp >= 0x2000 && cp <= 0x206f) || cp === 0x20ac || cp === 0x2122;
}
function slDecodificar(sec) {
  const b = Array.from(sec).map(slByte);
  if (b.some((x) => x < 0)) return sec;
  const largo = b[0] >= 0xf0 ? 4 : (b[0] >= 0xe0 ? 3 : 2);
  if (b.length < largo) return sec;
  for (let i = 1; i < largo; i++) if (b[i] < 0x80 || b[i] > 0xbf) return sec;
  const cp = largo === 2 ? ((b[0] & 0x1f) << 6) | (b[1] & 0x3f)
    : (largo === 3 ? ((b[0] & 0x0f) << 12) | ((b[1] & 0x3f) << 6) | (b[2] & 0x3f) : ((b[0] & 0x07) << 18) | ((b[1] & 0x3f) << 12) | ((b[2] & 0x3f) << 6) | (b[3] & 0x3f));
  const minimo = largo === 2 ? 0x80 : (largo === 3 ? 0x800 : 0x10000);
  if (cp < minimo || cp > 0x10ffff || !(largo === 4 || slEsTextoLatino(cp))) return sec;
  return String.fromCodePoint(cp) + Array.from(sec).slice(largo).join('');
}
// Hasta punto fijo: una entidad doblemente codificada («&amp;#x61;») no deja una segunda entidad viva en el texto.
function slLimpiarTramo(t) {
  let x = t;
  for (let i = 0; i < 5; i++) { const y = cmDecodificarEntidades(x); if (y === x) break; x = y; }
  return x.replace(SL_MOJIBAKE, slDecodificar);
}
// `filtro` (opcional): la red del flujo (NIEGA_IA y palabras prohibidas del cobro). Si limpiar CAMBIÓ el texto, el resultado vuelve a pasar por ella: lo que la limpieza revela nunca sale sin revisar.
function slLimpiarTexto(texto, filtro) {
  if (typeof texto !== 'string') return texto;
  const limpio = slLimpiarSinFiltro(texto);
  return limpio !== texto && typeof filtro === 'function' ? filtro(limpio) : limpio;
}
function slLimpiarSinFiltro(texto) {
  let salida = '';
  let desde = 0;
  let m;
  SL_INTOCABLE.lastIndex = 0;
  while ((m = SL_INTOCABLE.exec(texto)) !== null) {
    salida += slLimpiarTramo(texto.slice(desde, m.index)) + m[0];
    desde = m.index + m[0].length;
  }
  return salida + slLimpiarTramo(texto.slice(desde));
}
function slLimpiarMensaje(m, filtro) {
  if (m === null || typeof m !== 'object') return m;
  if (typeof m.texto === 'string') m.texto = slLimpiarTexto(m.texto, filtro);
  if (typeof m.respaldo === 'string') m.respaldo = slLimpiarTexto(m.respaldo, filtro);
  const p = m.payload;
  if (p === null || typeof p !== 'object') return m;
  if (p.text && typeof p.text.body === 'string') p.text.body = slLimpiarTexto(p.text.body, filtro);
  if (p.image && typeof p.image.caption === 'string') p.image.caption = slLimpiarTexto(p.image.caption, filtro);
  const it = p.interactive;
  if (it && typeof it === 'object') {
    if (it.body && typeof it.body.text === 'string') it.body.text = slLimpiarTexto(it.body.text, filtro);
    const a = it.action || {};
    if (typeof a.button === 'string') a.button = slLimpiarTexto(a.button, filtro);
    if (a.parameters && typeof a.parameters.display_text === 'string') a.parameters.display_text = slLimpiarTexto(a.parameters.display_text, filtro);
    for (const b of Array.isArray(a.buttons) ? a.buttons : []) if (b && b.reply && typeof b.reply.title === 'string') b.reply.title = slLimpiarTexto(b.reply.title, filtro);
    for (const s of Array.isArray(a.sections) ? a.sections : []) {
      if (s && typeof s.title === 'string') s.title = slLimpiarTexto(s.title, filtro);
      for (const r of s && Array.isArray(s.rows) ? s.rows : []) {
        if (r && typeof r.title === 'string') r.title = slLimpiarTexto(r.title, filtro);
        if (r && typeof r.description === 'string') r.description = slLimpiarTexto(r.description, filtro);
      }
    }
  }
  return m;
}
function slNormal(t) {
  return String(t || '').toLowerCase().replace(/\s+/g, ' ').trim();
}
// Un texto que no cabe se corta al final de una oración (o de una línea), no a mitad de palabra; si no hay un corte razonable (pasada la mitad), al tope, como antes.
function slCortarEnOracion(texto, max) {
  const t = String(texto === undefined || texto === null ? '' : texto);
  if (t.length <= max) return t;
  const corte = t.slice(0, max);
  const fines = /[.!?…](?=\s)|\n/g;
  let fin = 0;
  while (fines.exec(corte + (/\s/.test(t.charAt(max)) ? ' ' : '')) !== null) fin = fines.lastIndex;
  return fin > max / 2 ? corte.slice(0, fin) : corte;
}
// EL SIGNO «$» PARA ARGENTINA (auditoría del 23/12/2026: un cliente no entendió «ARS»). Por dentro (cobro, validadores, memoria, avisos a la tienda) la moneda sigue siendo «ARS»; solo cambia lo que ve el cliente:
// «ARS N» → «$ N», sin «(ARS)», y la PRIMERA vez de la conversación dice «pesos argentinos». Devuelve { msgs, aclaro }. No toca ids de botones ni de filas.
function slPesosEnMensajes(msgs, yaAclarada) {
  let aclaro = false;
  const signo = (t) => String(t).replace(/\bARS?\s?\$\s*(?=\d)/g, 'ARS ').replace(/[ \t]*\(ARS\)/g, '').replace(/\bARS\s?(\d[\d.,]*\d|\d)/g, '$ $1').replace(/(^|[^$\d.,])(\d[\d.,]*\d|\d)\s?ARS\b/g, '$1$ $2');
  const lista = (Array.isArray(msgs) ? msgs : []).map((m) => {
    const falta = yaAclarada !== true && !aclaro;
    let puesta = false;
    const ver = (t, tope) => {
      if (typeof t !== 'string') return t;
      let r = signo(t);
      if (!falta || tope === 0) return r;
      if (/pesos argentinos/i.test(r)) { if (/\$ \d/.test(r)) puesta = true; return r; }
      const con = r.replace(/\$ (\d[\d.,]*\d|\d)/, '$& pesos argentinos');
      if (con !== r && con.length <= tope) { puesta = true; r = con; }
      return r;
    };
    const p = JSON.parse(JSON.stringify(m.payload === undefined ? null : m.payload));
    if (p && p.text) p.text.body = ver(p.text.body, 4096);
    if (p && p.image && p.image.caption !== undefined) p.image.caption = ver(p.image.caption, 1024);
    const i = p && p.interactive;
    if (i) {
      if (i.body) i.body.text = ver(i.body.text, 1024);
      if (i.footer) i.footer.text = ver(i.footer.text, 0);
      for (const s of (i.action && i.action.sections) || []) for (const f of s.rows || []) { f.title = ver(f.title, 0); if (f.description !== undefined) f.description = ver(f.description, 0); }
    }
    const out = Object.assign({}, m, { texto: ver(m.texto, 4096), respaldo: ver(m.respaldo, 4096) }, m.payload === undefined ? {} : { payload: p });
    aclaro = aclaro || puesta;
    return out;
  });
  return { msgs: lista, aclaro: aclaro };
}
function slSinRepetidos(msgs) {
  if (!Array.isArray(msgs)) return msgs;
  const vistos = [];
  const salida = [];
  for (const m of msgs) {
    const n = m && typeof m === 'object' ? slNormal(m.texto) : '';
    const tipo = m && m.payload ? m.payload.type : '';
    const quitable = salida.length > 0 && n !== '' && !m.evento && m.botonAparte !== true && (tipo === 'text' || tipo === 'interactive');
    if (quitable && vistos.some((v) => v === n || v.indexOf(n) >= 0)) continue;
    salida.push(m);
    if (n !== '') vistos.push(n);
  }
  return salida;
}
function slConGrupo(texto, enlace, frase, pedido) {
  const e = typeof enlace === 'string' ? enlace.trim() : '';
  const valido = SL_GRUPO.test(e);
  let t = typeof texto === 'string' ? texto : '';
  // Un enlace de grupo que NO es el del dato del comercio no sale nunca (lo escribió el modelo o lo copió el cliente).
  // Sin un enlace ajeno, el texto sale idéntico (ni espacios ni saltos cambian).
  let quitado = false;
  const sinAjenos = t.replace(SL_GRUPO_EN_TEXTO, (u) => (valido && u.replace(/[.,;:!?]+$/, '') === e ? u : ((quitado = true), '')));
  if (quitado) t = sinAjenos.replace(/[ \t]+\n/g, '\n').replace(/[ \t]{2,}/g, ' ').trim();
  if (pedido !== true || !valido || t.indexOf(e) >= 0 || typeof frase !== 'function') return t;
  const f = String(frase(e));
  return t.trim() === '' ? f : t + '\n\n' + f;
}
function slTextoLibre(d) {
  return !!d && d.textoLibre === true && typeof d.texto === 'string' && d.texto.trim() !== '' && (!Array.isArray(d.lineas) || d.lineas.length === 0);
}
