// EL CONTROL DE RESPALDO EN EL TURNO DE LA VENTA DIGITAL (módulo `venta-digital`, prefijo `re`): lo que hace el motor común con el dato `respaldo` que deja «Conversar con el modelo» (`core/modelo/control-de-respaldo.js`).
// Se pega DESPUÉS de `motor.js` y de `detalle-del-modelo.js`, y envuelve `vdResolverModelo`. Sin el control (no llega `respaldo`) la conducta es la del motor, sin cambios. Sin texto ni nombre de cliente.
// 1. El `detalle` de cada línea es texto libre del modelo y la revisión no lo ve: pasa por `ddDetallesDichos` (solo variantes dichas por el cliente). Los colores del catálogo del comercio que la lista común no trae son su dato `coloresDelCatalogo`.
//    Si el filtro recorta o vacía el detalle, se rearma con los colores y tallas o medidas que dijo el cliente, en orden y sin repetidos (con la cantidad de cada color solo si suman la de la línea); ninguna otra palabra se copia y con una negación queda vacío.
//    Un color de 5 letras o más cuenta como dicho si el cliente lo escribió con un error de una sola letra (mismo inicio, para no tomar «sobre» por «cobre»).
// 2. `respaldo: 'fija'` (nada del modelo se aprobó): el pedido, la entrega y la ficha se resuelven igual, con los campos de la primera respuesta, y en lugar de su texto sale el pase con recepción (frase del comercio, botón y aviso).
//    Los turnos en los que el código ya responde sin el texto del modelo (QR, pase, envío dentro del país) quedan como los deja el motor. Al pedir la ubicación también se transfiere, así que sale con el botón de recepción y no con el de ubicación: pedido, entrega y cierre quedan
//    anotados, y la ubicación se pide en el turno siguiente que se apruebe (el cierre sigue pendiente).
const reResolverSinControl = vdResolverModelo;
function reConColores() {
  const base = cnPrimero('Config base') || {};
  const extra = typeof base.coloresDelCatalogo === 'string' && base.coloresDelCatalogo !== '' ? vdDato('coloresDelCatalogo') : [];
  if (Array.isArray(extra)) ddConRaiz(extra.filter((x) => typeof x === 'string').flatMap((x) => vcNorm(x).split(' ')).filter((x) => x !== '')).forEach((w) => DD_COLORES.add(w));
}
const RE_NIEGA = /(?:^| )(?:no|ni|nada|sin|menos|excepto|salvo|tampoco|nunca)(?: |$)/;
const RE_CUANTOS = new Map('un una uno otro otra'.split(' ').map((w) => [w, 1]).concat('dos tres cuatro cinco seis siete ocho nueve diez'.split(' ').map((w, i) => [w, i + 2])));
const reColor = (w) => DD_COLORES.has(w) || DD_COLORES.has(ddRaiz(w));
// Una sola letra cambiada, de más o de menos.
function reUnaEdicion(a, b) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  return a.slice(i + 1) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) || a.slice(i) === b.slice(i + 1);
}
// Los colores que propone el modelo y que el cliente escribió con un error de tipeo. Una palabra del cliente que ya es un color no cuenta como error de otro.
function reTecleados(lineas, textos) {
  const escritas = vcNorm(textos.join(' ')).split(' ').filter((w) => !reColor(w));
  return lineas.flatMap((l) => (l && typeof l.detalle === 'string' ? vcNorm(l.detalle).split(' ') : []))
    .filter((w) => w.length >= 5 && reColor(w) && escritas.some((x) => x[0] === w[0] && reUnaEdicion(x, w)));
}
// El detalle rearmado solo con valores: `vale(texto)` dice si `ddDetallesDichos` lo deja intacto.
function reValores(l, vale) {
  const t = l.detalle.normalize('NFKC');
  if (RE_NIEGA.test(vcNorm(t))) return '';
  const ws = [...t.matchAll(/[\p{L}\p{N}]+/gu)].map((m) => ({ w: vcNorm(m[0]), s: m[0], i: m.index, f: m.index + m[0].length }));
  const pegada = (a, b) => /^\s+$/.test(t.slice(a.f, b.i));
  const esValor = (w) => reColor(w) || DD_TALLAS.has(w) || /\d/.test(w);
  // La cantidad: un número justo antes de un color y sin etiqueta delante («talla 42 negro» no lo es).
  const cuantos = (a, k) => (ws[k + 1] && pegada(a, ws[k + 1]) && reColor(ws[k + 1].w) && !(k > 0 && DD_ETIQUETAS.has(ws[k - 1].w))
    ? (/^\d+$/.test(a.w) ? Number(a.w) : RE_CUANTOS.get(a.w) || 0) : 0);
  const grupos = [];
  let g = null;
  let n = 0;
  ws.forEach((a, k) => {
    const c = cuantos(a, k);
    // Un color o talla que el cliente no dijo corta el grupo («tono» es un color del catálogo y «tono café» no lo invalida).
    const parte = DD_ETIQUETAS.has(a.w) || DD_UNIDADES.has(a.w) || /\d/.test(a.w) || (esValor(a.w) && vale(a.s));
    if (c || !parte) { g = null; n = c; return; }
    if (g && pegada(g.ws[g.ws.length - 1], a)) g.ws.push(a);
    else grupos.push(g = { n: n, ws: [a] });
    n = 0;
  });
  const hallados = grupos.flatMap((x) => {
    const v = x.ws.slice();
    while (v.length && DD_ETIQUETAS.has(v[v.length - 1].w)) v.pop();
    if (!v.some((a) => esValor(a.w))) return [];
    const junto = t.slice(v[0].i, v[v.length - 1].f);
    if (vale(junto)) return [{ n: x.n, v: junto }];
    return v.filter((a) => (reColor(a.w) || DD_TALLAS.has(a.w)) && vale(a.s)).map((a) => ({ n: a === x.ws[0] ? x.n : 0, v: a.s }));
  });
  const unicos = hallados.filter((x, i) => hallados.findIndex((y) => vcNorm(y.v) === vcNorm(x.v)) === i);
  const conCantidad = unicos.length === hallados.length && unicos.every((x) => x.n > 0) && unicos.reduce((s, x) => s + x.n, 0) === Number(l.cantidad);
  return unicos.map((x) => (conCantidad ? x.n + ' ' : '') + x.v).join(', ');
}
function reDetalles(lineas, textoCliente, vendibles, antes, recuerdos) {
  const delCliente = [textoCliente].concat((Array.isArray(recuerdos) ? recuerdos : []).filter((h) => h && h.r === 'u').map((h) => h.t));
  const texto = [textoCliente].concat(reTecleados(lineas, delCliente)).join(' ');
  const dd = (ls) => ddDetallesDichos(ls, texto, vendibles, antes, recuerdos);
  return dd(lineas).map((x, i) => (x === lineas[i] ? x
    : Object.assign({}, x, { detalle: reValores(lineas[i], (v) => dd([{ id: x.id, detalle: v }])[0].detalle === v) })));
}
vdResolverModelo = function (c) {
  const estado = c && c.modeloResp ? c.modeloResp.respaldo : undefined;
  const j = typeof estado === 'string' ? cnJsonDeGemini(c.modeloResp) : null;
  if (!j || typeof j !== 'object') return reResolverSinControl(c);
  let lineas = j.lineas;
  if (Array.isArray(lineas)) {
    reConColores();
    lineas = reDetalles(lineas, c.plan.textoCliente, c.vendibles, vcLineas(c.ficha.carrito, c.vendibles, PED_TOPES).lineas, c.ficha.hist);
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
