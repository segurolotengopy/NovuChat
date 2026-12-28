// EL CONTROL DE RESPALDO EN EL TURNO DE LA VENTA DIGITAL (módulo `venta-digital`, prefijo `re`): lo que hace el motor común con el dato `respaldo` que deja «Conversar con el modelo» (`core/modelo/control-de-respaldo.js`).
// Se pega DESPUÉS de `motor.js` y de `detalle-del-modelo.js` (sus listas), y envuelve `vdResolverModelo`. Sin el control (no llega `respaldo`) la conducta es la del motor, sin cambios. Sin texto ni nombre de cliente.
// 1. El `detalle` de cada línea es texto libre del modelo y la revisión no lo ve. Método de Andres del 27/12/2026 (distinto del «solo variantes» de `ddDetallesDichos`, del que aquí solo se usan las listas):
//    a) sin promesas ni dinero, y con TODAS sus palabras con contenido escritas por el cliente (este turno, los que el modelo recuerda o el detalle previo de la línea), queda ENTERO y literal;
//    b) si el modelo agregó palabras o trae una promesa o dinero («para regalo» dicho por el cliente es un uso), se rearma solo con los colores y tallas o medidas dichos, con la cantidad de cada color si suman la de la línea; y queda vacío si trae una negación o una sustitución.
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
const RE_VETO = /^(?:gratis|gratuit\w*|regal\w*|obsequi\w*|descuent\w*|rebaj\w*|ofert\w*|promo\w*|bonific\w*|inclu\w*|garant\w*|cortesia|costo|cuesta|precio|envi\w*|entreg\w*|lleg\w*|hoy|manana|dias?|horas?|semanas?|mes|meses|lunes|martes|miercoles|jueves|viernes|sabado|domingo|bs|bob|bolivianos?|pesos|dolar\w*|usd)$/;
const RE_SIGNOS = /[%$€£\p{Extended_Pictographic}]/u;
// Negación o sustitución: rearmar una lista de valores daría a entender lo contrario.
const RE_NIEGA = /(?:^| )(?:no|ni|nada|sin|menos|excepto|salvo|tampoco|nunca|vez|lugar|cambi\w*|reemplaz\w*|sustitu\w*)(?: |$)/;
// Palabras que no hace falta que el cliente haya dicho.
const RE_NEUTRAS = new Set('a al con de del e el en la las lo los o para por que u un una uno unas unos y otra otro otras otros cada tono tonos x'.split(' ').concat([...DD_ETIQUETAS], 'colores tallas talles medidas numeros modelos variantes versiones'.split(' ')));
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
// La cantidad escrita junto a cada color («2 camel», «2 en camel», «2 de color camel», «2x camel», «camel x2», «camel (2)», «camel: 2», «una camel»): las palabras que la dicen, cuánto lleva cada color y si todos la traen.
function reCantidades(t, ws) {
  const usadas = new Set();
  const porColor = new Map();
  let completas = true;
  const numero = (k) => (!ws[k] || usadas.has(k) ? 0 : /^\d+$/.test(ws[k].w) ? Number(ws[k].w) : /^(?:un|una|uno|otro|otra)$/.test(ws[k].w) ? 1 : 0);
  const entre = (a, b) => t.slice(ws[a].f, ws[b].i).trim();
  for (let k = 0; k < ws.length; k += 1) {
    if (!reColor(ws[k].w)) continue;
    let fin = k;
    while (ws[fin + 1] && reColor(ws[fin + 1].w) && entre(fin, fin + 1) === '') fin += 1;
    let en = -1;
    if (ws[fin + 1] && ws[fin + 1].w === 'x' && numero(fin + 2)) en = fin + 2;
    else if (numero(fin + 1) && /^[(:]$/.test(entre(fin, fin + 1))) en = fin + 1;
    else {
      let j = k - 1;
      while (ws[j] && /^(?:x|en|de|color|tono)$/.test(ws[j].w)) j -= 1;
      if (numero(j) && entre(j, j + 1) === '' && !(ws[j - 1] && DD_ETIQUETAS.has(ws[j - 1].w))) en = j;
    }
    if (en < 0) completas = false; else { porColor.set(k, numero(en)); usadas.add(en); }
    k = fin;
  }
  return { usadas: usadas, porColor: porColor, total: completas ? [...porColor.values()].reduce((s, n) => s + n, 0) : -1 };
}
// El rearmado: solo grupos de palabras contiguas que sean valores dichos (color, talla, o un número con etiqueta o unidad).
function reValores(l, t, ws, c, dicha) {
  if (RE_NIEGA.test(vcNorm(t))) return '';
  const color = (w) => (reColor(w) || DD_TALLAS.has(w)) && dicha(w);
  const grupos = [];
  let g = null;
  ws.forEach((a, k) => {
    const parte = !c.usadas.has(k) && (color(a.w) || DD_ETIQUETAS.has(a.w) || DD_UNIDADES.has(a.w) || (/^\d+$/.test(a.w) && dicha(a.w)));
    if (!parte) { g = null; return; }
    if (!g || t.slice(g[g.length - 1].f, a.i).trim() !== '') grupos.push(g = []);
    g.push(Object.assign({ n: c.porColor.get(k) || 0 }, a));
  });
  const vistos = new Map();
  let repetido = false;
  grupos.forEach((x) => {
    while (x.length && DD_ETIQUETAS.has(x[x.length - 1].w)) x.pop();
    while (x.length && (x[0].w === 'color' || x[0].w === 'tono')) x.shift();
    const hay = (f) => x.some((a) => f(a.w));
    if (!(hay(color) || (hay((w) => /^\d+$/.test(w)) && hay((w) => DD_ETIQUETAS.has(w) || DD_UNIDADES.has(w))))) return;
    const v = t.slice(x[0].i, x[x.length - 1].f);
    if (vistos.has(vcNorm(v))) repetido = true; else vistos.set(vcNorm(v), { n: x.reduce((s, a) => s + a.n, 0), v: v });
  });
  const todos = [...vistos.values()];
  const conCantidad = !repetido && todos.every((x) => x.n > 0) && todos.reduce((s, x) => s + x.n, 0) === Number(l.cantidad);
  return todos.map((x) => (conCantidad ? x.n + ' ' : '') + x.v).join(', ');
}
function reDetalles(lineas, textoCliente, antes, recuerdos) {
  const delCliente = [textoCliente].concat((Array.isArray(recuerdos) ? recuerdos : []).filter((h) => h && h.r === 'u').map((h) => h.t));
  return lineas.map((l) => {
    if (!l || typeof l !== 'object' || typeof l.detalle !== 'string' || l.detalle === '') return l;
    const previos = antes.filter((x) => x.id === l.id && x.detalle).map((x) => x.detalle);
    if (previos.some((p) => vcNorm(p) === vcNorm(l.detalle))) return l;
    const textos = delCliente.concat(previos).map((x) => rePalabras(x).map((a) => a.w));
    const suyas = ddConRaiz(textos.flat());
    const dicha = (w) => suyas.has(w) || suyas.has(ddRaiz(w)) || (reColor(w) && [...suyas].some((x) => !reColor(x) && reTipeo(x, w)));
    const paraRegalo = textos.some((ws) => ws.some((w, i) => w === 'regalo' && ws[i - 1] === 'para'));
    const t = l.detalle.normalize('NFKC');
    const ws = rePalabras(t);
    const veto = RE_SIGNOS.test(t) || ws.some((a, i) => RE_VETO.test(a.w) && !(a.w === 'regalo' && paraRegalo && ws[i - 1] && ws[i - 1].w === 'para'));
    const c = reCantidades(t, ws);
    const suman = c.total === Number(l.cantidad);
    if (!veto && ws.every((a, k) => RE_NEUTRAS.has(a.w) || (suman && c.usadas.has(k)) || dicha(a.w))) return l;
    return Object.assign({}, l, { detalle: reValores(l, t, ws, c, dicha) });
  });
}
vdResolverModelo = function (c) {
  const estado = c && c.modeloResp ? c.modeloResp.respaldo : undefined;
  const j = typeof estado === 'string' ? cnJsonDeGemini(c.modeloResp) : null;
  if (!j || typeof j !== 'object') return reResolverSinControl(c);
  let lineas = j.lineas;
  if (Array.isArray(lineas)) {
    reConColores();
    lineas = reDetalles(lineas, c.plan.textoCliente, vcLineas(c.ficha.carrito, c.vendibles, PED_TOPES).lineas, c.ficha.hist);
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
