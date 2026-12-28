// EL CONTROL DE RESPALDO EN EL TURNO DE LA VENTA DIGITAL (módulo `venta-digital`, prefijo `re`): lo que hace el motor común con el dato `respaldo` que deja «Conversar con el modelo» (`core/modelo/control-de-respaldo.js`).
// Se pega DESPUÉS de `motor.js` y de `detalle-del-modelo.js` (sus listas), y envuelve `vdResolverModelo`. Sin el control (no llega `respaldo`) la conducta es la del motor, sin cambios. Sin texto ni nombre de cliente.
// 1. El `detalle` de cada línea es texto libre del modelo y la revisión no lo ve. Método de Andres del 27/12/2026 (distinto del «solo variantes» de `ddDetallesDichos`, del que aquí solo se usan las listas):
//    a) sin promesas ni dinero, y con TODAS sus palabras con contenido escritas por el cliente (este turno, los que el modelo recuerda o el detalle previo de la línea), queda ENTERO y literal;
//    b) si el modelo agregó palabras o trae una promesa o dinero («para regalo» dicho por el cliente es un uso), se rearma solo con los colores y tallas o medidas dichos; queda vacío si una negación o sustitución alcanza a un color (la del «sin costo» no cuenta);
//    c) una cantidad por color vale solo si el cliente la escribió junto a ese color, si es la única sin escribir y sale por resta del total, o si pidió un reparto igual («mitad y mitad», «una de cada»); si no, se quitan todas y quedan los colores.
//    Los colores del catálogo del comercio que la lista común no trae son su dato `coloresDelCatalogo`. Un color cuenta como dicho con un error de tipeo (mismo inicio, para no tomar «sobre» por «cobre»).
// 2. `respaldo: 'fija'` (nada del modelo se aprobó): el pedido, la entrega y la ficha se resuelven igual, con los campos de la primera respuesta, y en lugar de su texto sale el pase con recepción (frase del comercio, botón y aviso).
//    Los turnos en los que el código ya responde sin el texto del modelo (QR, pase, envío dentro del país) quedan como los deja el motor. Al pedir la ubicación también se transfiere, así que sale con el botón de recepción y no con el de ubicación: pedido, entrega y cierre quedan
//    anotados, y la ubicación se pide en el turno siguiente que se apruebe (el cierre sigue pendiente).
const reResolverSinControl = vdResolverModelo;
function reConColores() {
  const base = cnPrimero('Config base') || {};
  const extra = typeof base.coloresDelCatalogo === 'string' && base.coloresDelCatalogo !== '' ? vdDato('coloresDelCatalogo') : [];
  if (Array.isArray(extra)) ddConRaiz(extra.filter((x) => typeof x === 'string').flatMap((x) => vcNorm(x).split(' ')).filter((x) => x !== '')).forEach((w) => DD_COLORES.add(w));
}
// Todo se compara sobre el texto normalizado (sin tildes) y partido en palabras y números: «2x» son «2» y «x», y «dos» es «2».
const RE_VETO = /^(?:gratis|gratuit\w*|regal\w*|obsequi\w*|descuent\w*|rebaj\w*|ofert\w*|promo\w*|bonific\w*|inclu\w*|garant\w*|cortesia|costo|cuesta|precio|yapa|cupon(?:es)?|bonos?|porciento|envi\w*|entreg\w*|lleg\w*|hoy|manana|dias?|horas?|semanas?|mes|meses|lunes|martes|miercoles|jueves|viernes|sabado|domingo|bs|bob|bolivianos?|pesos|dolar\w*|usd)$/;
// Promesas de varias palabras (sobre el texto normalizado) y las que se reconocen solo sobre el texto escrito («ñapa» no es «napa», el cuero).
const RE_VETO_FRASE = /(?:^| )(?:sin (?:costo|cargo|recargo)|por ciento)(?: |$)/;
const RE_SIGNOS = /[%$€£¥٪‰\p{Extended_Pictographic}]|ñapa|(?<!\d[.,]?)(?:2\s?x\s?1|3\s?x\s?2)(?![.,]?\d|\s?(?:cm|m)(?!\p{L}))/iu;
// Negación o sustitución. «Sin costo» es una promesa, no una negación del color.
const RE_NIEGA = /^(?:no|ni|nada|sin|menos|excepto|salvo|tampoco|nunca|vez|lugar|cambi\w*|reemplaz\w*|sustitu\w*)$/;
const RE_SIN_COSTO = /(?:env[ií]o\s+)?sin\s+(?:ning[uú]n\s+)?(?:costo|cargo|recargo)(?:\s+(?:adicional|extra|alguno))?/giu;
// El cliente pide el mismo número de cada color.
const RE_REPARTO = /(?:^| )(?:mitad|(?:un|uno|una|\d+) de cada|de cada (?:color|uno|tono))(?: |$)/;
// Palabras que no hace falta que el cliente haya dicho.
const RE_NEUTRAS = new Set('a al con de del e el en la las lo los o para por que u un una uno unas unos y otra otro otras otros cada tono tonos x unidad unidades pieza piezas'.split(' ').concat([...DD_ETIQUETAS], 'colores tallas talles medidas numeros modelos variantes versiones'.split(' ')));
const RE_NUMEROS = new Map('dos tres cuatro cinco seis siete ocho nueve diez'.split(' ').map((w, i) => [w, String(i + 2)]));
function rePalabras(texto) {
  return [...String(texto).normalize('NFKC').matchAll(/\p{L}+|\p{N}+/gu)].map((m) => { const w = vcNorm(m[0]); return { w: RE_NUMEROS.get(w) || w, i: m.index, f: m.index + m[0].length }; });
}
const reColor = (w) => !RE_NEUTRAS.has(w) && (DD_COLORES.has(w) || DD_COLORES.has(ddRaiz(w)));
// Una sola letra cambiada, de más o de menos (colores de 5 letras o más), o dos vecinas invertidas (de 4 o más).
function reTipeo(dicha, color) {
  if (dicha[0] !== color[0] || color.length < 4 || Math.abs(dicha.length - color.length) > 1) return false;
  let i = 0;
  while (i < dicha.length && dicha[i] === color[i]) i += 1;
  if (dicha[i] === color[i + 1] && dicha[i + 1] === color[i] && dicha.slice(i + 2) === color.slice(i + 2)) return true;
  return color.length >= 5 && (dicha.slice(i + 1) === color.slice(i + 1) || dicha.slice(i + 1) === color.slice(i) || dicha.slice(i) === color.slice(i + 1));
}
// Las cantidades escritas junto a un color («2 camel», «2 en camel», «2 unidades de color camel», «2x camel», «camel x2», «camel (2)», «camel: 2», «una camel»).
// `porColor`: posición del color → { n, palabras }; `usadas`: las palabras que dicen la cantidad; `colores`: cuántos colores distintos se nombran (los del nombre del producto no cuentan).
function reCantidades(t, ws, delNombre, tope) {
  const usadas = new Set();
  const porColor = new Map();
  const colores = new Set();
  const numero = (k) => (!ws[k] || usadas.has(k) ? 0 : /^\d+$/.test(ws[k].w) ? Number(ws[k].w) : /^(?:un|una|uno|otro|otra)$/.test(ws[k].w) ? 1 : 0);
  const entre = (a, b) => t.slice(ws[a].f, ws[b].i).trim();
  for (let k = 0; k < ws.length; k += 1) {
    if (!reColor(ws[k].w)) continue;
    let fin = k;
    while (ws[fin + 1] && reColor(ws[fin + 1].w) && entre(fin, fin + 1) === '') fin += 1;
    const palabras = ws.slice(k, fin + 1).map((a) => ddRaiz(a.w));
    if (!ws.slice(k, fin + 1).every((a) => delNombre(a.w))) colores.add(palabras.join(' '));
    let en = -1;
    const solo = () => entre(fin, fin + 1) === '' && numero(fin + 1) <= tope && (!ws[fin + 2] || entre(fin + 1, fin + 2) !== '');
    if (ws[fin + 1] && ws[fin + 1].w === 'x' && numero(fin + 2)) en = fin + 2;
    else if (numero(fin + 1) && (/^[(:]$/.test(entre(fin, fin + 1)) || solo())) en = fin + 1;
    else {
      let j = k - 1;
      while (ws[j] && (/^(?:x|en|de|del|color|tono|unidad|unidades|pieza|piezas)$/.test(ws[j].w) || delNombre(ws[j].w))) j -= 1;
      // «talla 42 negro» y «180 x 60 negro» no son cantidades.
      const medida = ws[j - 1] && (DD_ETIQUETAS.has(ws[j - 1].w) || (ws[j - 1].w === 'x' && ws[j - 2] && /^\d+$/.test(ws[j - 2].w)));
      if (numero(j) && !medida && /^\s*$/.test(t.slice(ws[j].f, ws[j + 1].i))) en = j;
    }
    if (en >= 0) { porColor.set(k, { n: numero(en), palabras: palabras }); usadas.add(en); }
    k = fin;
  }
  return { usadas: usadas, porColor: porColor, colores: colores.size };
}
// ¿Todas las cantidades del detalle tienen respaldo en lo que escribió el cliente? (`textos` en orden: gana lo último que dijo de cada color).
function reRespaldadas(c, textos, total, delNombre) {
  const dichas = new Map();
  const colorDicho = (w) => (reColor(w) ? w : ([...c.porColor.values()].flatMap((x) => x.palabras).find((color) => reTipeo(w, color)) || w));
  textos.forEach((x) => {
    const ws = rePalabras(x).map((a) => Object.assign(a, { w: colorDicho(a.w) }));
    reCantidades(x, ws, delNombre, total).porColor.forEach((q) => q.palabras.forEach((_, i) => dichas.set(q.palabras.slice(i).join(' '), q.n)));
  });
  const todas = [...c.porColor.values()];
  const dicha = (q) => dichas.get(q.palabras.join(' '));
  // La cantidad total escrita junto al primero de varios colores no respalda a ese color.
  const sin = todas.filter((q) => !(dicha(q) === q.n && (c.colores < 2 || q.n < total)));
  if (sin.length === 0) return true;
  if (todas.length < c.colores || todas.reduce((s, q) => s + q.n, 0) !== total) return false;
  if (todas.every((q) => q.n === todas[0].n) && textos.some((x) => RE_REPARTO.test(rePalabras(x).map((a) => a.w).join(' ')))) return true;
  return sin.length === 1 && !(dicha(sin[0]) < total);
}
// Una negación o sustitución alcanza a un color si en su misma frase viene un color o una talla después, o si la frase termina en ella («gris no»). «Sin flecos» no.
function reNiega(t) {
  return t.replace(RE_SIN_COSTO, ' ').split(/[,;.:()+]/).some((frase) => {
    const ws = rePalabras(frase);
    const i = ws.findIndex((a) => RE_NIEGA.test(a.w));
    return i >= 0 && (i === ws.length - 1 || ws.slice(i + 1).some((a) => reColor(a.w) || DD_TALLAS.has(a.w)));
  });
}
// El rearmado: solo grupos de palabras contiguas que sean valores dichos (color, talla, o un número con etiqueta o unidad).
function reValores(l, t, ws, c, dicha, respaldadas) {
  if (reNiega(t)) return '';
  const color = (w) => (reColor(w) || DD_TALLAS.has(w)) && dicha(w);
  const grupos = [];
  let g = null;
  ws.forEach((a, k) => {
    const parte = !c.usadas.has(k) && (color(a.w) || DD_ETIQUETAS.has(a.w) || DD_UNIDADES.has(a.w) || (/^\d+$/.test(a.w) && dicha(a.w)));
    if (!parte) { g = null; return; }
    if (!g || t.slice(g[g.length - 1].f, a.i).trim() !== '') grupos.push(g = []);
    g.push(Object.assign({ n: respaldadas && c.porColor.has(k) ? c.porColor.get(k).n : 0 }, a));
  });
  const vistos = new Map();
  let repetido = false;
  grupos.forEach((x) => {
    const hay = (f) => x.some((a) => f(a.w));
    // Sin etiqueta ni unidad, un número pegado a un color no es una talla ni una medida («camel 2x1» es «camel»).
    const mide = hay((w) => DD_ETIQUETAS.has(w) || DD_UNIDADES.has(w));
    const sobra = (a) => !mide && /^\d+$/.test(a.w);
    while (x.length && (DD_ETIQUETAS.has(x[x.length - 1].w) || sobra(x[x.length - 1]))) x.pop();
    while (x.length && (x[0].w === 'color' || x[0].w === 'tono' || sobra(x[0]))) x.shift();
    if (!(hay(color) || (hay((w) => /^\d+$/.test(w)) && hay((w) => DD_ETIQUETAS.has(w) || DD_UNIDADES.has(w))))) return;
    const v = t.slice(x[0].i, x[x.length - 1].f);
    if (vistos.has(vcNorm(v))) repetido = true; else vistos.set(vcNorm(v), { n: x.reduce((s, a) => s + a.n, 0), v: v });
  });
  const todos = [...vistos.values()];
  const conCantidad = !repetido && todos.every((x) => x.n > 0) && todos.reduce((s, x) => s + x.n, 0) === Number(l.cantidad);
  return todos.map((x) => (conCantidad ? x.n + ' ' : '') + x.v).join(', ');
}
function reDetalles(lineas, textoCliente, antes, recuerdos, vendibles) {
  const delCliente = (Array.isArray(recuerdos) ? recuerdos : []).filter((h) => h && h.r === 'u').map((h) => h.t).concat(textoCliente);
  return lineas.map((l) => {
    if (!l || typeof l !== 'object' || typeof l.detalle !== 'string' || l.detalle === '') return l;
    const previos = antes.filter((x) => x.id === l.id && x.detalle).map((x) => x.detalle);
    if (previos.some((p) => vcNorm(p) === vcNorm(l.detalle))) return l;
    // Sin invisibles, igual que lo que se guarda (`vcLineas`).
    const textos = previos.concat(delCliente).map((x) => vcLimpiar(x));
    const palabras = textos.map((x) => rePalabras(x).map((a) => a.w));
    const suyas = ddConRaiz(palabras.flat());
    const dicha = (w) => suyas.has(w) || suyas.has(ddRaiz(w)) || (reColor(w) && [...suyas].some((x) => !reColor(x) && reTipeo(x, w)));
    const paraRegalo = palabras.some((ws) => ws.some((w, i) => w === 'regalo' && ws[i - 1] === 'para'));
    const t = vcLimpiar(l.detalle);
    const ws = rePalabras(t);
    const veto = RE_SIGNOS.test(t) || RE_VETO_FRASE.test(ws.map((a) => a.w).join(' '))
      || ws.some((a, i) => RE_VETO.test(a.w) && !(a.w === 'regalo' && paraRegalo && ws[i - 1] && ws[i - 1].w === 'para'));
    const nombre = ddConRaiz(vcNorm((vendibles.find((x) => x.id === l.id) || {}).nombre || '').split(' '));
    const delNombre = (w) => nombre.has(w) || nombre.has(ddRaiz(w));
    const total = Number(l.cantidad);
    const c = reCantidades(t, ws, delNombre, total);
    const respaldadas = reRespaldadas(c, textos, total, delNombre);
    if (!veto && respaldadas && ws.every((a, k) => RE_NEUTRAS.has(a.w) || c.usadas.has(k) || dicha(a.w))) return l;
    return Object.assign({}, l, { detalle: reValores(l, t, ws, c, dicha, respaldadas) });
  });
}
vdResolverModelo = function (c) {
  const estado = c && c.modeloResp ? c.modeloResp.respaldo : undefined;
  const j = typeof estado === 'string' ? cnJsonDeGemini(c.modeloResp) : null;
  if (!j || typeof j !== 'object') return reResolverSinControl(c);
  let lineas = j.lineas;
  if (Array.isArray(lineas)) {
    reConColores();
    lineas = reDetalles(lineas, c.plan.textoCliente, vcLineas(c.ficha.carrito, c.vendibles, PED_TOPES).lineas, c.ficha.hist, c.vendibles);
  }
  const con = (texto) => Object.assign({}, c, { modeloResp: Object.assign({}, c.modeloResp, { candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify(Object.assign({}, j, { lineas: lineas, texto: texto })) }] } }] }) });
  if (estado !== 'fija') return reResolverSinControl(con(j.texto));
  // El texto de relleno solo evita que el motor lo tome por un modelo caído: nunca sale.
  const d = reResolverSinControl(con('Listo.'));
  if (d.tipo === 'derivar' || j.quiereHablar === true) return d;
  const aviso = d.aviso || vdAvisoConsulta(c, 'consulta_sin_dato');
  if (d.tipo !== 'modelo' && d.tipo !== 'pedir_ubicacion') return d;
  const abierto = vdQrAbierto(c);
  const existe = vdRespuestaExistencias(c, d.lineas, false);
  const faltan = VD_ENTREGA.faltaEntrega(d.entrega);
  const texto = (abierto && d.qrAnulado !== true ? vdTextoFijo('cobroSigueAbierto') + ' ' : '')
    + (existe === '' ? '' : existe + '\n\n')
    + vdFrase(aviso.clave === 'fuera_de_catalogo' ? 'fueraDeCatalogo' : 'consultaSinDato')
    + (d.lineas.length && faltan.length && !abierto ? '\n\n' + vdFrase('paraCompletar', { FALTAN: faltan.join(', ') }) : '');
  return Object.assign({}, d, { tipo: 'modelo', texto: texto, textoMemoria: existe, sinRedaccion: false, recepcion: true, aviso: aviso });
};
