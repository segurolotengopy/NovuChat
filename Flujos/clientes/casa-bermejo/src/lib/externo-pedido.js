// Las líneas con su nombre del catálogo (el nombre no se guarda en la ficha).
// (`pedConNombres`, pieza común de `pedido-de-venta.js`, E3.)
// LAS LÍNEAS DEL PEDIDO PARA EL SERVIDOR (catálogo externo, `pedidos.md` «Pedido de catálogo externo»). Forma CERRADA, sin una clave más:
// `{externa: true, id, nombre, cantidad, precioCentavos, moneda, detalle?, subtotalCentavos}`. Todo sale del CARRITO que armó el código (`vcLineas` sobre el catálogo de NovuTienda):
// ni el id, ni el precio, ni la moneda, ni el nombre vienen del modelo. La moneda es la del MERCADO del remitente (prefijo: 591 BOB, 54 ARS) y una línea de otra moneda anula todo el envío.
// Un id repetido (el mismo producto con dos detalles) se FUSIONA sumando cantidades, porque el servidor se queda con la primera línea de cada id. `null` si algo no cuadra
// (id con forma inválida, precio no entero, mercado desconocido, más de 30 líneas, una cantidad que pasa de 50): sin líneas no se crea un pedido a medias, y el aviso al comercio sale igual.
const VX_ID_PEDIDO_LINEA = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
function vxTextoDeLinea(v, max, conservar) {
  if (typeof v !== 'string') return '';
  // `conservar` (solo la NOTA del cliente): se mantienen «&», «<», «>» y el ZWJ, para que la nota llegue igual a la ficha, al mensaje y al aviso. El nombre y el detalle de una pieza siguen sin ellos. El tope es de puntos de código y no parte un emoji.
  const re = conservar === true ? /(?!\u200D)\p{Cf}|[\p{Cc}\p{Cs}\p{Co}\p{Zl}\p{Zp}]/gu : /[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Zl}\p{Zp}<>&]/gu;
  const t = Array.from(v).slice(0, 1000).join('').replace(re, ' ').replace(/\s+/g, ' ').trim();
  return utRecortarPuntos(t, max);
}
// La NOTA del cliente ya NO viaja aquí: va una vez por pedido en la clave `nota` del cuerpo de la ingesta (`vxNotaParaServidor`); el `detalle` de cada línea sigue en 120 caracteres y solo lleva la indicación de la pieza.
function vxLineasPedido(lineas, from) {
  const mercado = ceMercadoDePrefijo(from);
  const moneda = mercado === 'AR' ? 'ARS' : (mercado === 'BO' ? 'BOB' : '');
  if (moneda === '' || !Array.isArray(lineas) || lineas.length === 0 || lineas.length > 30) return null;
  const porId = new Map();
  const orden = [];
  for (const l of lineas) {
    if (!l || typeof l !== 'object') return null;
    const id = l.id;
    if (typeof id !== 'string' || !VX_ID_PEDIDO_LINEA.test(id) || id.includes('__')) return null;
    if (l.moneda !== undefined && l.moneda !== moneda) return null;
    if (!Number.isSafeInteger(l.cantidad) || l.cantidad < 1 || !Number.isSafeInteger(l.precioCentavos) || l.precioCentavos < 1 || l.precioCentavos > 100000000) return null;
    if (moneda === 'ARS' && l.precioCentavos % 100 !== 0) return null;
    const nombre = vxTextoDeLinea(l.nombre, 80);
    if (nombre === '') return null;
    const detalle = vxTextoDeLinea(l.detalle, 120);
    let p = porId.get(id);
    if (!p) { p = { id: id, nombre: nombre, precioCentavos: l.precioCentavos, cantidad: 0, variantes: new Map() }; porId.set(id, p); orden.push(p); }
    else if (p.precioCentavos !== l.precioCentavos) return null; // el mismo producto con dos precios en un pedido: no hay un precio honesto
    p.cantidad += l.cantidad;
    p.variantes.set(detalle, (p.variantes.get(detalle) || 0) + l.cantidad);
  }
  const salida = [];
  for (const p of orden) {
    if (p.cantidad > 50) return null;
    const o = { externa: true, id: p.id, nombre: p.nombre, cantidad: p.cantidad, precioCentavos: p.precioCentavos, moneda: moneda };
    let detalle = '';
    if (p.variantes.size === 1) detalle = Array.from(p.variantes.keys())[0];
    else detalle = vxTextoDeLinea(Array.from(p.variantes.entries()).map((e) => e[1] + ' ' + (e[0] || vxFraseC('c.sinIndicacion'))).join(' · '), 120);
    if (detalle !== '') o.detalle = detalle;
    o.subtotalCentavos = p.cantidad * p.precioCentavos;
    salida.push(o);
  }
  return salida;
}
// El id del pedido lleva un hash corto del teléfono (4 caracteres, no el número): dos teléfonos con su primer pedido en el mismo milisegundo no comparten id.
// La nota hacia el servidor (`vxNs.notaParaServidor`) y en el aviso a recepción (`vxNs.notaDelAviso`) son de la pieza común `nota-del-sitio.js` (E4, B2).
// Las letras con que empieza la referencia interna del pedido (dato `codigosDelPedido.referencia`: de 2 a 6 mayúsculas); sin ellas, error en voz alta.
function vxReferenciaDelPedido() {
  const d = vdDato('codigosDelPedido');
  const r = d !== null && typeof d === 'object' ? d.referencia : undefined;
  if (typeof r !== 'string' || !/^[A-Z]{2,6}$/.test(r)) throw new Error('Falta «codigosDelPedido.referencia» (de 2 a 6 letras mayúsculas) en los datos del comercio');
  return r;
}
function vxIdPedido(ahoraMs, n, from) {
  return pedIdPedidoConOpciones(ahoraMs, n, vxReferenciaDelPedido(), { selloDe: String(from || '') });   // con el sello del teléfono (E3: complemento `pedido-de-venta-opciones.js`)
}
function vxFraseC(clave, valores) { return crSinAcreditar(vdFrase(clave, valores)); }   // todo texto de este tramo pasa por `crSinAcreditar`: si un dato dijera «acreditado» o «verificado», error en voz alta, nunca al cliente
function vxTextoEnRevision(c) { return vxFraseC(c.base && c.base.tratamiento === 'usted' ? 'c.enRevisionUsted' : 'c.enRevisionTu'); }   // para quien vuelve a escribir con su comprobante en revisión (`crEnRevision`): lo manda quien lo detecta, con aviso a recepción y botón
function vxResolverComprobante(c) {
  const f = c.ficha;
  const r = cnNodo('Cotejar en el servidor') ? cbResultadoVenta(cnPrimero('Cotejar en el servidor')) : { resultado: 'sin_cotejo', diferencias: [], causa: '' };
  const lineas = pedConNombres(f.qrCarrito, c.vendibles);
  const total = lineas.length ? vcTotalCentavos(lineas) : (c.cobro.monto !== null ? Math.round(c.cobro.monto * 100) : null);
  const totalTexto = total !== null && total > 0 ? vcMonto(total) : '';
  const pedido = (cotejo) => ({ tipo: 'pedido', clave: 'pedido', comprobante: true, resultado: d.resultado, diferencias: d.resultado === 'cuadra' ? '' : d.diferencia, lineas: lineas, total: total, entrega: f.entrega, cotejo: cotejo, repetido: false, nota: vxNs.limpiarNota(f.nota, 500) });
  // TODAS las diferencias (pieza común `comprobante-en-revision.js`, `cr*`: el destinatario primero, luego el monto y la fecha), no solo la primera: una lista cuando hay varias, un texto cuando hay una.
  // Tras el comprobante el estado es `en_revision` (`d.estado`; quien lo lee después usa `crEnRevision`, que se limpia con el pedido nuevo): NUNCA «acreditado», «verificado» ni «recibimos tu pago» (prohibición 3).
  const cuerpoCotejo = cnNodo('Cotejar en el servidor') ? cbCuerpoDe(cnPrimero('Cotejar en el servidor')).cuerpo : {};
  const d = { resultado: r.resultado, diferencia: crDiferencias(cuerpoCotejo, r, 'BOB'), estado: r.resultado === 'ilegible' ? '' : 'en_revision', totalTexto: totalTexto, aviso: null };
  if (r.resultado === 'cuadra') { d.tipo = 'comprobante'; d.aviso = pedido(vxFraseC('c.cotejoCuadra')); }
  else if (r.resultado === 'aproximado') { d.tipo = 'comprobante'; d.aviso = pedido(vxFraseC('c.cotejoAproximado')); }
  else if (r.resultado === 'reintentar') {
    // El comprobante LLEGÓ pero no coincide (D3): se nombran todas las diferencias y pasa a recepción (aviso + botón), SIN pedir otro comprobante. El aviso sale a lo más una vez cada 30 minutos por teléfono.
    d.tipo = 'comprobante'; d.resultado = 'no_cuadra';
    d.aviso = pedido(vxFraseC('c.cotejoNoCuadra'));
    d.aviso.repetido = f.avisoNoCuadraMs > 0 && c.ahora - f.avisoNoCuadraMs >= 0 && c.ahora - f.avisoNoCuadraMs < VX_VENTANA_CONSULTA_MS;
  }
  else if (r.resultado === 'ilegible') { d.tipo = 'comprobante_pedir'; }
  else if (r.resultado === 'ya_cotejado') { d.tipo = 'derivar'; d.motivo = 'comprobante_ya_visto'; d.aviso = vxAvisoConsulta(c, 'comprobante_ya_visto'); }
  else { d.tipo = 'derivar'; d.motivo = 'comprobante_sin_cotejo'; d.aviso = pedido(vxFraseC('c.cotejoSinCotejo')); }
  d.patch = (d.resultado === 'no_cuadra' || r.resultado === 'ilegible' || r.resultado === 'ya_cotejado') ? {} : { comprobanteMs: c.ahora, qrHastaMs: 0, carrito: [], nota: '', entrega: vxEntregaBase(), cierre: false, qrCarrito: [], mostrados: [], pedidoCatalogo: '', aparte: false };
  // F1: con un armado NUEVO en curso (carrito del sitio sobre un pedido ya confirmado), el comprobante cierra el cobro del pedido al que pertenece pero NO borra el armado, su nota ni su entrega.
  if (f.aparte === true && f.qrCarrito.length > 0 && Object.keys(d.patch).length > 0) d.patch = { comprobanteMs: c.ahora, qrHastaMs: 0, qrCarrito: [], aparte: false };
  return d;
}

// -----------------------------------------------------------------------------
// ARGENTINA: EL COBRO POR ALIAS (B9), desde la pieza común `cobros/alias-ars.js` (`aa*`, E4 pieza E, 16/12/2026). La decisión es de la pieza (los contratos `pedirAliasArs` y `cotejarAliasArs`, sus listas cerradas y frases del dato `frases`: `alias*`, `avisoAliasOk*`);
// aquí solo queda la ENVOLTURA, hasta E5: convierte la decisión `derivar` en la derivación del flujo (`vxDerivar`) y el aviso planeado en el aviso de consulta (`vxAvisoConsulta`).
// `ok` significa que el comprobante llegó y que sus datos coinciden con el pedido: NUNCA «pago acreditado» ni «verificado» (prohibición 3).
// -----------------------------------------------------------------------------
const vxAa = aaCrear({ frase: (clave, valores) => vdFrase(clave, valores), monto: (centavos, moneda) => vcMonto(centavos, moneda), textoDeAlias: (o, usted) => ttTextoDeAlias(Object.assign({}, o, { enlace: '' }), usted) });
function vxDeAlias(c, r) {
  if (r.tipo === 'derivar') return Object.assign(vxDerivar(c, r.motivo), r.extras);
  if (r.tipo === 'alias_pedir') return { tipo: r.tipo, aviso: vxAvisoConsulta(c, r.avisoMotivo), avisoSi: r.avisoSi, servidor: r.servidor, cancelarCobro: r.cancelarCobro };
  if (r.tipo === 'comprobante') return Object.assign({}, r, { aviso: Object.assign(vxAvisoConsulta(c, r.aviso.clave), { repetido: r.aviso.repetido, motivo: r.aviso.motivo, codigo: c.ficha.aliasPedidoId ? 'ref. ' + c.ficha.aliasPedidoId.slice(3) : '' }) });
  return r;
}
// «pagar» en Argentina con un pedido anotado: se pide el alias al servidor. El mensaje es de ESTE turno; la llamada la hace «Avisar al servidor» con `servidor` de «Armar avisos».
function vxResolverAliasPedir(c) {
  return !(c.base && c.base.cobroPorAliasAr === true) ? { tipo: 'alias_cerrado', aviso: null } : vxDeAlias(c, vxAa.decidirPedido({ pedidoId: c.ficha.aliasPedidoId, from: c.from, aliasPedir: c.aliasPedir, ahora: c.ahora, usted: !!(c.base && c.base.tratamiento === 'usted') }));
}
// El comprobante de Argentina, ya cotejado por el servidor (`cotejarAliasArs`) en el nodo «Cotejar en el servidor».
function vxResolverComprobanteAlias(c) {
  return vxDeAlias(c, vxAa.decidirComprobante({ respCotejo: cnNodo('Cotejar en el servidor') ? cnPrimero('Cotejar en el servidor') : null, aliasMontoCent: c.ficha.aliasMontoCent, aliasAr: c.ficha.aliasAr, ahora: c.ahora }));
}
// Cuando la redacción del modelo no pasa la revisión, el texto de reemplazo sigue el estado del pedido (no un «cuénteme más» fuera de lugar): lo que falta de la entrega, o la confirmación.
function vxTextoDeEstado(lineas, entrega, cierre, c, conBoton) {
  if (!lineas.length) return vdTextoFijo('modeloSinRedaccion');   // solo lo usa una prueba de respaldo: `vxResolverModelo` ya no llega aquí sin piezas (ver `vxSinRedaccionSinPiezas`)
  const faltan = vxEntregaFalta(entrega, c.mercado);
  const usted = !!(c.base && c.base.tratamiento === 'usted');
  if (faltan.length === 1 && faltan[0] === 'modo de entrega') return vxFraseC(usted ? 'c.estadoModoUsted' : 'c.estadoModoTu', { MODOS: c.modos.length ? c.modos.join(' o ') : vxFraseC('c.modosPorDefecto') });
  if (faltan.length) return vxPreguntaDelPaso(entrega, c.mercado, undefined, usted);   // la pregunta del PASO actual: un dato por mensaje
  // Con el botón en el mismo mensaje, la instrucción la pone `cfCuerpo` (una sola vez y en el trato del comercio). NUNCA se le pide escribir «pagar» (Andres, 23/11/2026): sin botón (hay un QR abierto) se le recuerda el QR y el comprobante.
  if (conBoton === true) return vxFraseC(usted ? 'c.estadoConfirmarUsted' : 'c.estadoConfirmarTu');
  return vxFraseC(usted ? 'c.estadoQrAbiertoUsted' : 'c.estadoQrAbiertoTu');
}
// El toque de un botón «Confirmar pedido» que YA no corresponde (el pedido se cerró, o cambió una pieza, un precio, la cantidad o la entrega desde el mensaje que lo traía): NO cierra nada y lo contesta el CÓDIGO, sin modelo.
function vxResolverToqueViejo(c) {
  const f = c.ficha;
  const usted = !!(c.base && c.base.tratamiento === 'usted');
  const lineas = vcLineas(f.carrito, c.vendibles).lineas;
  const entrega = vxEntregaDeFicha(f.entrega);
  const base = { lineas: lineas, entrega: entrega, cierre: false, cambio: false, aviso: null, cancelarCobro: false };
  const vacio = (texto) => Object.assign(base, { tipo: 'modelo', texto: texto, sinRedaccion: false, sinPieza: false, resumen: '', confirmable: false, pide: [] });
  if (f.carrito.length === 0) return vacio(vxFraseC(usted ? 'c.toqueSinPedidoUsted' : 'c.toqueSinPedidoTu'));
  if (lineas.length === 0) return vacio(vxFraseC(usted ? 'c.toqueSinModelosUsted' : 'c.toqueSinModelosTu'));
  const abierto = vxQrAbierto(c);
  if (abierto) return Object.assign(base, { tipo: 'qr_pendiente', total: vcTotalCentavos(lineas) });
  const conBoton = cfSeOfrece(lineas.length, vxEntregaCompleta(entrega, c.mercado), false);
  return Object.assign(base, { tipo: 'modelo', texto: vxFraseC(usted ? 'c.toqueViejoUsted' : 'c.toqueViejoTu', { ESTADO: vxTextoDeEstado(lineas, entrega, false, c, conBoton) }), sinRedaccion: false, sinPieza: false, resumen: vcResumen(lineas), confirmable: conBoton, botonesEntrega: vxOfreceBotonesDeEntrega(lineas.length, entrega, c.mercado, c.modos, false), pide: conBoton ? [] : vxPideDeEntrega(entrega, c.mercado) });
}
