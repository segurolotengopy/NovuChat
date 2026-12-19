function vxTopesDelCarrito() { const t = (vdDato('ficha') || {}).topesCarrito; if (!t || !Number.isInteger(t.maxLineas) || t.maxLineas <= 0 || !Number.isInteger(t.maxCantidad) || t.maxCantidad <= 0) throw new Error('Faltan los topes del carrito («ficha.topesCarrito»: maxLineas y maxCantidad, enteros positivos) en los datos del comercio'); return { maxLineas: t.maxLineas, maxCantidad: t.maxCantidad }; }   // los topes del carrito (30 renglones, 50 unidades por pieza) son DATO del comercio (`ficha.topesCarrito`: { maxLineas, maxCantidad }); sin ellos, o con uno que no es un entero positivo, error en voz alta (nunca un tope por omisión).
// El toque de «Recojo en tienda» o «Envío» (`entrega:retiro` / `entrega:envio`): el CÓDIGO escribe el modo en la entrega y sigue con lo que falta, SIN llamar al modelo. Si con eso el pedido queda completo sale el resumen con «Confirmar pedido» (el QR espera ese botón).
// NO cambia nada (contesta `vxResolverToqueViejo`, con el pedido de ahora) si el id no es de un botón, si el comercio no ofrece ese modo, si el pedido está vacío, si hay un QR abierto o si el modo ya estaba elegido (el botón es de un mensaje viejo).
function vxResolverEntregaBoton(c) {
  const f = c.ficha;
  const modo = vxModoDeBoton(c.t && c.t.seleccionId, c.modos);
  const abierto = vxQrAbierto(c);
  if (modo === '' || f.carrito.length === 0 || abierto || vxEntregaDeFicha(f.entrega).modo !== '') return vxResolverToqueViejo(c);
  const resp = { candidates: [{ content: { parts: [{ text: JSON.stringify({ texto: 'Anotado.', lineas: f.carrito.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle || '' })), entrega: {} }) }] } }] };
  // El modo lo escribe el CÓDIGO en la ficha de este turno (el modelo no corre y, si corriera, su modo se ignora): `vxResolverModelo` parte de una entrega que ya lo trae.
  const fichaConModo = Object.assign({}, f, { entrega: Object.assign(vxEntregaDeFicha(f.entrega), { modo: modo }) });
  const r = vxResolverModelo(Object.assign({}, c, { ficha: fichaConModo, plan: Object.assign({}, c.plan, { textoCliente: '' }), modeloResp: resp }));
  // El texto lo arma el código (nunca el del modelo, que no corrió): qué se anotó y lo que falta, o la confirmación con su botón.
  if (r.tipo === 'modelo') {
    r.texto = vdFrase('d.entregaAnotada', { MODO: r.entrega.modo }) + ' ' + vxTextoDeEstado(r.lineas, r.entrega, false, c, r.confirmable === true) + (r.confirmable === true || !vxEsRetiro(r.entrega.modo) ? '' : vxTi.retiroEn(c));
    r.sinRedaccion = false; r.sinPieza = false; r.resumen = r.lineas.length ? vcResumen(r.lineas) : ''; r.sinModelo = true;
    r.pide = r.confirmable === true ? [] : vxPideDeEntrega(r.entrega, c.mercado);
  }
  return r;
}
// El toque de «Corregir datos» (`pedido:corregir`): el CÓDIGO borra el departamento o la provincia, la ciudad, la dirección, la aclaración, el nombre, el documento y lo demás de la entrega (CONSERVA el modo) y vuelve a pedir lo que falta, SIN modelo. Un id inventado, un pedido vacío, un QR abierto o un modo aún sin elegir no hacen nada (`toque_viejo`).
function vxResolverCorregir(c) {
  const f = c.ficha;
  const e = vxEntregaDeFicha(f.entrega);
  const abierto = vxQrAbierto(c);
  if (f.carrito.length === 0 || abierto || e.modo === '') return vxResolverToqueViejo(c);
  const lineas = vcLineas(f.carrito, c.vendibles, vxTopesDelCarrito()).lineas;
  if (lineas.length === 0) return vxResolverToqueViejo(c);
  const limpia = Object.assign(vxEntregaBase(), { modo: e.modo });
  const conBoton = vxOfreceBotonesDeEntrega(lineas.length, limpia, c.mercado, c.modos, false);
  const usted = !!(c.base && c.base.tratamiento === 'usted');
  return { tipo: 'modelo', texto: vdFrase(usted ? 'd.corregirListoUsted' : 'd.corregirListoTu', { MODO: e.modo }) + ' ' + vxTextoDeEstado(lineas, limpia, false, c, false) + ' ' + vdFrase(usted ? 'd.corregirCambiarUsted' : 'd.corregirCambiarTu'),
    lineas: lineas, entrega: limpia, cierre: false, cambio: false, aviso: null, cancelarCobro: false, sinRedaccion: false, sinPieza: false, resumen: vcResumen(lineas), confirmable: false, botonesEntrega: conBoton, sinModelo: true, pide: vxPideDeEntrega(limpia, c.mercado),
    patch: {} };
}
// «TENGO PASERO PROPIO» (CB-29, batería de Silvana, 19/12/2026; solo Argentina): el pedido pasa a RETIRO (el pasero lo retira en la tienda de Bermejo), se borran los datos de envío y se piden SOLO el nombre completo, el DNI y el celular de quien retira. El texto es de Silvana
// (dato `g.paseroPropio*`), sin modelo; el carrito no se toca. Sin pedido, con QR abierto o sin modo de retiro declarado, no hace nada (toque viejo).
function vxResolverPasero(c) {
  const f = c.ficha;
  const abierto = vxQrAbierto(c);
  const modoRetiro = vxModoDeBoton(EP_ID_RETIRO, c.modos);
  if (f.carrito.length === 0 || abierto || modoRetiro === '') return vxResolverToqueViejo(c);
  const lineas = vcLineas(f.carrito, c.vendibles, vxTopesDelCarrito()).lineas;
  if (lineas.length === 0) return vxResolverToqueViejo(c);
  const limpia = Object.assign(vxEntregaBase(), { modo: modoRetiro });
  const usted = !!(c.base && c.base.tratamiento === 'usted');
  const nombres = pedConNombres(lineas, c.vendibles).map((l) => l.nombre).join(', ');
  return { tipo: 'modelo', texto: ctFrase(ctPlantilla(vdDato('frasesSalida'), usted ? 'g.paseroPropioUsted' : 'g.paseroPropioTu'), { PEDIDO: nombres }),
    lineas: lineas, entrega: limpia, cierre: false, cambio: false, aviso: null, cancelarCobro: false, sinRedaccion: false, sinPieza: false, resumen: vcResumen(lineas), confirmable: false, botonesEntrega: false, sinModelo: true, pide: vxPideDeEntrega(limpia, c.mercado),
    patch: {} };
}
// «SOY DE JUJUY, ARGENTINA» (CB-30, batería de Silvana, 19/12/2026; solo Argentina): con el pedido en curso y sin modo elegido, la provincia que el cliente nombra fija el ENVÍO y la provincia (la deduce `edModoDeTexto` en «Decidir turno»); el código pide SOLO lo que falta
// (ciudad, dirección o sucursal y, si quiere, la empresa) con el texto de Silvana (dato `g.envioProvincia*`), sin modelo. El carrito no se toca.
function vxResolverEnvioProvincia(c) {
  const f = c.ficha;
  const abierto = vxQrAbierto(c);
  const modoEnvio = vxModoDeBoton(EP_ID_ENVIO, c.modos);
  const prov = vcLimpiar(String(c.plan.provincia || ''), 60);
  if (f.carrito.length === 0 || abierto || modoEnvio === '' || prov === '') return vxResolverToqueViejo(c);
  const lineas = vcLineas(f.carrito, c.vendibles, vxTopesDelCarrito()).lineas;
  if (lineas.length === 0) return vxResolverToqueViejo(c);
  const limpia = Object.assign(vxEntregaBase(), { modo: modoEnvio, provincia: prov });
  const usted = !!(c.base && c.base.tratamiento === 'usted');
  const nombres = pedConNombres(lineas, c.vendibles).map((l) => l.nombre).join(', ');
  return { tipo: 'modelo', texto: ctFrase(ctPlantilla(vdDato('frasesSalida'), usted ? 'g.envioProvinciaUsted' : 'g.envioProvinciaTu'), { PROVINCIA: prov, PEDIDO: nombres }),
    lineas: lineas, entrega: limpia, cierre: false, cambio: false, aviso: null, cancelarCobro: false, sinRedaccion: false, sinPieza: false, resumen: vcResumen(lineas), confirmable: false, botonesEntrega: false, sinModelo: true, pide: vxPideDeEntrega(limpia, c.mercado),
    patch: {} };
}
// EL PEDIDO DEL CATÁLOGO WEB (B4, `plan.tipo === 'carrito'`, que decide «Decidir turno» solo si corrió el Webhook «Carrito del catálogo» y el carrito es de este comercio). El servidor ya guardó el pedido `cat_…`; aquí el CÓDIGO arma el pedido del flujo
// con las piezas del módulo común Pedidos (`pedido-del-carrito.js`, contrato K1) y SIN modelo (0 llamadas):
//   - el PRECIO sale SIEMPRE del catálogo vivo que este turno acaba de leer (`pcLineasDelCarrito` contra `c.vendibles`); `precioCentavos` y `total` de la carga son informativos: si difieren, el pedido queda «listo para confirmar» con el total REAL y lo decide el cliente;
//   - la entrega parcial (el modo) viene del carrito; lo demás según `entregaPorPasos.pasos` (departamento; o provincia, ciudad y dirección en Argentina; nombre, cédula o DNI) se pregunta UNA vez y SOLO si falta, con la lista y los mensajes del diseño nuevo;
//   - `pcDecision`: 'derivar' (ninguna pieza se vende) · 'pedir_faltante' (falta la entrega: se pregunta lo que falta y, al completarse, el QR sale solo si `pcQrSoloAlCompletar`) · 'listo_para_confirmar' (algo no entró, un precio no es el vivo, hubo descartados, el mercado no coincide o no hay cobro real:
//     el resumen con el total real y el botón «Confirmar pedido») · 'qr' (todo entró, entrega completa, cobro real y mercado coincidente: resumen y QR en este mismo turno, con `reemplaza` = el `cat_…`, K2);
//   - el QR del carrito pasa por el MISMO cierre que el chat (`vxResolverModelo` con la orden de cerrar): un QR abierto de otro pedido se cierra (`cancelarCobro`) y, si no se puede cerrar, se deriva. Jamás se dice «pago acreditado» (el QR es del comercio).
// LOS MISMOS TOPES EN LOS DOS PASOS (revisión del #1130): el módulo común decide con 99 unidades por pieza y 50 renglones, pero el pedido del flujo se recalcula con `vcLineas` (50 por pieza y 30 renglones).
// Lo que ese recálculo recorta se pasa a «no entró» (el cliente lo ve dicho, sin QR directo ni `reemplaza`) y las líneas son las del recálculo: el resumen y el monto nunca difieren de lo que se dijo.
function vxPiezasConTopesDelFlujo(piezas, vendibles, car) {
  const final = vcLineas(piezas.lineas.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle || '' })), vendibles, vxTopesDelCarrito()).lineas;
  const noEntraron = piezas.noEntraron.map((n) => (n === 'una pieza' ? vdFrase('d.nombreUnModelo') : (n === 'otras piezas' ? vdFrase('d.nombreOtrosModelos') : n)));   // los nombres de relleno del módulo común no dicen «pieza» al cliente
  const recortes = [];   // las que entraron con MENOS unidades que las pedidas: el texto dice cuántas entraron (coherente con el resumen), no «no pude incluir»
  for (const l of piezas.lineas) {
    const g = final.find((x) => x.id === l.id && vcNorm(x.detalle || '') === vcNorm(l.detalle || ''));
    if (!g || g.cantidad < l.cantidad) {
      const n = vcLimpiar(l.nombre, 60) || vdFrase('d.nombreUnModelo');
      if (!noEntraron.includes(n)) noEntraron.push(n);
      if (g && g.cantidad > 0) recortes.push({ nombre: n, incluidas: g.cantidad });
    }
  }
  // El módulo ya pudo haber recortado por STOCK (pidió 51, hay 10): la pieza figura en `noEntraron` pero SÍ entró con menos unidades; se dice cuántas (igual que el resumen), no «No pude incluir».
  for (const g of final) {
    const v = (Array.isArray(vendibles) ? vendibles : []).find((x) => x && x.id === g.id);
    const n = vcLimpiar(v && typeof v.nombre === 'string' ? v.nombre : '', 60);
    if (n !== '' && g.cantidad > 0 && noEntraron.includes(n) && !recortes.some((rc) => rc.nombre === n)) recortes.push({ nombre: n, incluidas: g.cantidad });
  }
  // Con algo que no entró, el total de la carga difiere por esas unidades, no por un precio: no se dice «algún precio cambió».
  // Solo si el total de la carga ES lo pedido a precio vivo (cantidad pedida x precio vivo, más el envío que declara): si además el precio cambió (stock 10, 51 pedidas, carga a 450, vivo a 520), `_total` se conserva y se avisa.
  let quitaTotal = noEntraron.length > 0;
  if (quitaTotal && car && Array.isArray(car.items)) {
    let esperado = 0; let sabe = true;
    for (const i of car.items.slice(0, 50)) {
      const q = typeof i.cantidad === 'string' && /^\s*[1-9]\d{0,5}\s*$/.test(i.cantidad) ? Number(i.cantidad) : i.cantidad;
      if (!i || typeof i.id !== 'string' || !Number.isInteger(q) || q <= 0) continue;
      const viva = final.find((x) => x.id === i.id);
      if (!viva || !Number.isSafeInteger(viva.precioCentavos)) { sabe = false; break; }
      esperado += q * viva.precioCentavos;
    }
    const envio = Number.isFinite(Number(car.costoEnvio)) && Number(car.costoEnvio) > 0 ? Math.round(Number(car.costoEnvio) * 100) : 0;
    const centavos = Math.round(Number(car.total) * 100);
    if (sabe && Number.isFinite(centavos) && centavos > 0 && centavos !== esperado && centavos !== esperado + envio) quitaTotal = false;
  }
  const distintos = quitaTotal ? piezas.distintos.filter((d) => d !== '_total') : piezas.distintos;
  return { lineas: final, noEntraron: noEntraron, distintos: distintos, recortes: recortes };
}
function vxResolverCarrito(c) {   // el texto de `preciosCambiaron` (dato `textos`) está en tuteo; «Armar mensajes» lo pasa a «usted» (`vxSeguro`) cuando el comercio trata de usted
  const f = c.ficha;
  const car = cbEsObjeto(c.plan.carrito) ? c.plan.carrito : {};
  const piezas = vxPiezasConTopesDelFlujo(pcLineasDelCarrito(car, c.vendibles), c.vendibles, car);
  if (piezas.lineas.length === 0) return vxDerivar(c, 'carrito_sin_piezas');
  // La carga manda la moneda como 'Bs' (BOB), 'ARS' o 'USD'; K1 la compara como BOB/ARS. El mercado y la marca `catalogo` los pone la carga (`mercado`, `catalogo: 'externo'`): este flujo solo acepta la fuente externa.
  const k1 = Object.assign({}, car, { moneda: car.moneda === 'Bs' ? 'BOB' : car.moneda });
  const coincide = pcMercadoCoincide(k1, ceMercadoDePrefijo(c.from), true);
  const e = pcEntregaDelCarrito(car, c.modos, vxEsRetiro, vxEsEnvio);
  // La entrega de la ficha conserva los datos que ya se tienen (nombre, cédula/DNI, departamento o provincia, ciudad: NO se vuelven a pedir), pero NO el modo de un pedido anterior: el modo es el de ESTE carrito.
  // Diseño de entrega del 26/11: ya no hay dirección exacta; la `direccion` libre del carrito de la página no entra a la ficha. Lo que falte según `entregaPorPasos.pasos` lo pide el código con las listas y mensajes del diseño nuevo.
  const previa = Object.assign(vxEntregaDeFicha(f.entrega), { modo: '' });
  const entrega = vxMezclarEntrega(previa, { modo: e.modo }, c.modos);
  const completa = vxEntregaCompleta(entrega, c.mercado);
  const cobroReal = c.mercado === 'BO' && c.cobro.modo === 'real' && c.cobro.mediaId !== '';
  const x = { lineas: piezas.lineas, noEntraron: piezas.noEntraron, distintos: piezas.distintos, descartados: car.descartados, entregaCompleta: completa, cobroReal: cobroReal, mercadoCoincide: coincide };
  const decision = pcDecision(x);
  if (decision === 'derivar') return vxDerivar(c, 'carrito_sin_piezas');
  const total = vcTotalCentavos(piezas.lineas);
  const pedidoCatalogo = /^cat_[A-Za-z0-9_-]{1,56}$/.test(String(car.pedidoId)) ? String(car.pedidoId) : '';
  const lineasFicha = piezas.lineas.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle || '' }));
  const aparte = f.qrCarrito.length > 0;   // F1: con un pedido ya confirmado el carrito del catálogo es un pedido NUEVO: no cancela el cobro abierto y no sale QR sin «Confirmar pedido»
  const fichaCar = Object.assign({}, f, { carrito: lineasFicha, entrega: entrega, cierre: false, pedidoCatalogo: pedidoCatalogo, aparte: aparte });
  const resp = { candidates: [{ content: { parts: [{ text: JSON.stringify({ texto: 'Revisando su pedido.', lineas: lineasFicha, entrega: {} }) }] } }] };
  const r = vxResolverModelo(Object.assign({}, c, { ficha: fichaCar, plan: Object.assign({}, c.plan, { tipo: 'carrito', textoCliente: '' }), modeloResp: resp, cierreCarrito: decision === 'qr' && !aparte, entregaAntes: vxEntregaDeFicha(f.entrega) }));
  r.desdeCatalogo = true;
  if (r.tipo === 'modelo') {
    // El texto lo arma el código: qué entró, qué no, y lo que falta o el botón «Confirmar pedido»; nunca el del modelo, que no corrió.
    const partes = [vdFrase('d.carritoRecibido')];   // tuteo; con el trato «usted» del comercio `vxSeguro` lo convierte («Recibí su pedido…»): ya no va fijo de usted
    // Lo recortado por un tope SÍ entró (con menos unidades): se dice cuántas, igual que el resumen; solo lo que no entró nada se dice «No pude incluir».
    const recortadas = piezas.recortes || [];
    const sinNada = piezas.noEntraron.filter((n) => !recortadas.some((rc) => rc.nombre === n));
    if (sinNada.length) partes.push(vdFrase('d.carritoNoIncluyo', { LISTA: sinNada.join(', ') }));
    if (recortadas.length) partes.push(recortadas.map((rc) => vdFrase('d.carritoSoloIncluyo', { NOMBRE: rc.nombre, CANTIDAD: rc.incluidas })).join(' '));
    if (piezas.noEntraron.length) { /* ya dicho */ } else if (Number(car.descartados) > 0) partes.push(vdFrase('d.carritoDescartado'));
    const avisoMoneda = coincide ? '' : mcAvisoDeMoneda(k1.moneda, c.mercado, ceMercadoDePrefijo(c.from), !!(c.base && c.base.tratamiento === 'usted')); if (avisoMoneda !== '') partes.push(avisoMoneda); else if (piezas.distintos.length) partes.push(vdTextoFijo('preciosCambiaron'));   // B18 (15/12/2026): un carrito en otra moneda se atiende en la del teléfono y se dice por qué (pieza común `moneda-del-carrito.js`)
    partes.push(vxTextoDeEstado(r.lineas, r.entrega, false, c, r.confirmable === true));
    if (aparte) partes.splice(1, 0, vxAvisoPedidoAparte(f, c.vendibles)); else if (vcLineas(f.carrito, c.vendibles, vxTopesDelCarrito()).lineas.length > 0 && !vcMismoCarrito(vcLineas(f.carrito, c.vendibles, vxTopesDelCarrito()).lineas, r.lineas)) partes.splice(1, 0, qaTextoReemplazo(pedConNombres(vcLineas(f.carrito, c.vendibles, vxTopesDelCarrito()).lineas, c.vendibles).map((l) => l.nombre), !!(c.base && c.base.tratamiento === 'usted')));   // F1: pedido nuevo; el anterior sigue pendiente de pago. B8b (Andres, 15/12/2026): el carrito del sitio que reemplaza un armado lo dice
    const libreNota = typeof c.plan.notaCarrito === 'string' && c.plan.notaCarrito !== '' && vxTextoLibreHabilitado(c) ? vxRedaccionAmpliada((cnJsonDeGemini(c.modeloResp) || {}).texto, c.plan.notaCarrito, c) : ''; r.texto = (libreNota !== '' ? libreNota + '\n\n' : '') + partes.join(' ');   // n.º 2 (F, unificado por el integrador 18/12/2026): con «Nota:» el modelo la contesta primero (su texto, revisado); el pedido lo sigue armando el código
    r.sinRedaccion = false; r.sinPieza = false; r.sinModelo = true;
    r.resumen = r.lineas.length ? vcResumen(r.lineas) : '';
    r.patch = Object.assign({}, r.patch, { pedidoCatalogo: pedidoCatalogo });
    r.decisionCarrito = decision;
  }
  return r;
}
// El toque de una opción de LISTA (el departamento de Bolivia): el CÓDIGO escribe el dato SIN llamar al modelo y sigue con el paso que viene (o con el resumen y «Confirmar pedido»).
// Solo vale si el código PIDIÓ ese dato (`pide`) y aún no está capturado: un dato ya capturado no se pisa sin «Corregir datos», y una opción que no es de la lista no cambia nada (contesta `vxResolverToqueViejo`, con el pedido de ahora).
function vxResolverDato(c) {
  const f = c.ficha;
  const e = vxEntregaDeFicha(f.entrega);
  const id = String((c.t && c.t.seleccionId) || '');
  const pide = Array.isArray(f.pide) ? f.pide : [];
  const abierto = vxQrAbierto(c);
  const n = {};
  let anotado = '';
  const dato = id.indexOf('dep:') === 0 ? 'departamento' : '';   // las listas viejas de Argentina (`reg:`, `prov:`) ya no existen: su toque es un toque viejo
  if (dato !== '' && pide.includes(dato) && e[dato] === '' && vxIdDeLista(dato, id) !== '') { n[dato] = id; anotado = vdFrase('d.datoAnotado', { TITULO: vxTituloDeId(id) }); }
  if (anotado === '' || f.carrito.length === 0 || abierto || e.modo === '' || vxEsRetiro(e.modo)) return vxResolverToqueViejo(c);
  const resp = { candidates: [{ content: { parts: [{ text: JSON.stringify({ texto: 'Anotado.', lineas: f.carrito.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle || '' })), entrega: {} }) }] } }] };
  const fichaNueva = Object.assign({}, f, { cierre: false, entrega: vxMezclarEntrega(f.entrega, n, c.modos) });
  const r = vxResolverModelo(Object.assign({}, c, { ficha: fichaNueva, plan: Object.assign({}, c.plan, { textoCliente: '' }), modeloResp: resp }));
  if (r.tipo === 'modelo') {
    r.texto = anotado + ' ' + vxTextoDeEstado(r.lineas, r.entrega, false, c, r.confirmable === true);
    r.sinRedaccion = false; r.sinPieza = false; r.resumen = r.lineas.length ? vcResumen(r.lineas) : ''; r.sinModelo = true;
    r.pide = r.confirmable === true ? [] : vxPideDeEntrega(r.entrega, c.mercado);
  }
  return r;
}
// F1: ¿hay un QR abierto QUE ES DE ESTE ARMADO? Con un armado «aparte» (un carrito del sitio sobre un pedido ya confirmado, `ficha.aparte`) el QR abierto es del pedido ANTERIOR y no del armado: no se cancela, no se anula, no sale `qr_pendiente`
// ni un QR directo; el armado sigue su camino hasta el botón «Confirmar pedido». Las cinco cuentas de «QR abierto» pasan por aquí.
function vxQrAbierto(c) {
  const f = c.ficha;
  return c.cobro.modo === 'real' && (c.cobro.pendiente || f.qrHastaMs > c.ahora) && !(f.aparte === true && f.qrCarrito.length > 0);
}
// F1: el aviso de que el armado es un pedido NUEVO y el anterior (el del QR emitido) sigue pendiente, con su monto. Tuteo; «Armar mensajes» lo pasa a «usted» (`vxSeguro`) cuando el comercio trata de usted. Nunca afirma un pago.
function vxAvisoPedidoAparte(f, vendibles) {
  const total = vcTotalCentavos(pedConNombres(f.qrCarrito, vendibles));
  return total !== null && total > 0 ? vdFrase('d.pedidoAparteConMonto', { MONTO: vcMonto(total) }) : vdFrase('d.pedidoAparte');
}
