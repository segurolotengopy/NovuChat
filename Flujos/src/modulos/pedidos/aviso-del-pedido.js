// =============================================================================
// MÓDULO PEDIDOS · EL AVISO AL COMERCIO (prefijo `pap`): lo que dice el aviso a la encargada de un pedido, de los datos de factura o de una consulta, en sus tres formas (las 10 variables, las 4 de respaldo y el texto libre).
// =============================================================================
// Etapa 5 de la migración de la venta digital (02/12/2026): sube desde el nodo propio «Armar avisos» de un comercio. Se INCLUYE en los flujos que lo piden (`construir.mjs`), nunca se copia, DESPUÉS de `avisos.js` (`av*`),
// `carrito.js` (`vc*`) y `aviso-plantilla.js` (`apAvisoConsulta`, `apAvisoConfirmacion`, `apEstadoDelPago`, `apTextoDeFactura`). Función PURA, sin red: no decide a quién ni por qué canal sale el aviso (eso sigue en el nodo, con `apPlantillaAviso`); solo arma sus textos.
// Los textos son la voz de NovuChat hacia el comercio (ningún texto que ve el cliente). El NIT viaja SOLO en el aviso de factura. Nunca dice «pago acreditado»: dice que el comprobante llegó y que el comercio revise su cuenta.
// `o` = { aviso, ahora (ms del turno), lineas, nombre, from, telefono, frase, entregaDeFicha, esEnvio, envioDe, umbralBs, direccionTienda }: `aviso` es el plan del aviso ({ tipo: 'pedido' | 'factura' | 'consulta', … }), `lineas` las líneas con su nombre,
// Devuelve además `familia`, `comprobante` y `nueva` (los campos de las plantillas nuevas). `nombre` el nombre del cliente (o «sin nombre»), `from` su número, `frase(clave, valores)` las frases del comercio, `entregaDeFicha(v)` sanea la entrega, `esEnvio(modo)`, `envioDe(entrega, total, umbral)`,
// `umbralBs` el umbral de envío gratis en Bs y `direccionTienda(ciudad)` la dirección de la tienda del recojo. Devuelve { familia, comprobante, nueva, parametros10, parametros4, texto }.
function papArmarAviso(o) {
  const aviso = o.aviso;
  const nombre = o.nombre;
  const cliente = nombre + ' (+' + o.from + ')';
  let parametros10 = [];
  let parametros4 = [];
  let nueva = null;
  let texto = '';
  let familia = 'consulta';
  let comprobante = false;
  if (aviso.tipo === 'pedido') {
    // Las piezas CON su color o detalle: el nombre del catálogo y, entre paréntesis, lo que pidió el cliente.
    const piezas = vcLineaAviso(o.lineas.map((l) => Object.assign({}, l, { nombre: l.nombre + (typeof l.detalle === 'string' && l.detalle.trim() !== '' ? ' (' + cbLinea(l.detalle, 60) + ')' : '') })), { max: 10 });
    const totalTexto = Number.isSafeInteger(aviso.total) && aviso.total > 0 ? vcMonto(aviso.total) : '—';
    const e = o.entregaDeFicha(aviso.entrega);
    const umbral = o.umbralBs;
    const envio = o.envioDe(e, aviso.total, umbral);
    const condicion = envio === 'gratis' ? o.frase('avisoEnvioSinCosto', { UMBRAL: vcMonto(umbral * 100) }) : (envio === 'cotizar' ? o.frase('avisoEnvioACotizar', { UMBRAL: umbral > 0 ? vcMonto(umbral * 100) : o.frase('avisoElUmbral') }) : o.frase('avisoRecojo'));
    const modalidad = [e.modo, e.ciudad].filter((x) => x !== '').join(' · ') || o.frase('entregaACoordinar');
    const quien = e.nombre || nombre;
    const whatsapp = '+' + o.from + (e.telefono && e.telefono !== o.from ? ' · contacto ' + e.telefono : '');
    const gps = e.ubicacion ? o.frase('avisoGps', { LAT: e.ubicacion.lat, LNG: e.ubicacion.lng }) : (o.esEnvio(e.modo) ? o.frase('avisoGpsSinCompartir') : '');
    const direccion = envio === 'recojo' ? o.frase('avisoRecojoEn', { TIENDA: o.direccionTienda(e.ciudad) || e.ciudad || o.frase('avisoTiendaAConfirmar') }) : [e.direccion || o.frase('avisoSinDireccion'), gps].filter((x) => x !== '').join(' · ');
    const pedidoTexto = (aviso.codigo || (aviso.ref ? 'ref. ' + aviso.ref : 'sin código')) + ' · comprobante: ' + (avLimpio(aviso.cotejo, 80) || 'sin comprobante aún');
    const factura = aviso.factura || '—';
    const banco = aviso.banco || (aviso.cotejo && /^llegó/.test(aviso.cotejo) ? 'no leído' : '—');
    const operacion = aviso.operacion || (aviso.cotejo && /^llegó/.test(aviso.cotejo) ? 'no leída' : '—');
    parametros10 = [pedidoTexto, totalTexto, modalidad + ' · ' + condicion, quien, whatsapp, factura, direccion, piezas, banco, operacion];
    parametros4 = [piezas, totalTexto, [modalidad, condicion, quien, whatsapp, direccion].join(' · '), [pedidoTexto, 'factura: ' + factura, 'banco: ' + banco, 'operación: ' + operacion].join(' · ')];
    familia = 'confirmacion';
    comprobante = aviso.comprobante === true;
    const limpio = (v, max) => avLimpio(v, max || 400);
    const piezasTexto = limpio(piezas, 600);
    // La confirmación (7 variables) y el texto libre son el mismo mensaje (`apVariables`/`apTextoDeAviso`).
    const armado = apAvisoConfirmacion({ numero: limpio(aviso.codigo || (aviso.ref ? 'ref. ' + aviso.ref : 'sin número'), 60), nombre: limpio(quien, 60), whatsapp: whatsapp, productos: piezas, productosTexto: piezasTexto,
      total: totalTexto, entrega: limpio([modalidad, condicion, direccion].join(' · ')), comprobante: limpio(apEstadoDelPago(aviso)),
      factura: limpio(aviso.factura, 120), banco: limpio(aviso.banco, 40), operacion: limpio(aviso.operacion, 40) });
    nueva = armado.nueva;
    texto = armado.texto;
  } else if (aviso.tipo === 'factura') {
    // El SEGUNDO aviso: los datos de factura que el cliente mandó después del pago. Es el ÚNICO lugar por donde viaja el NIT.
    const pedidoTexto = (aviso.codigo || (aviso.ref ? 'ref. ' + aviso.ref : 'sin código')) + ' (datos de factura)';
    const factura = 'Razón social: ' + (aviso.razonSocial || 'no indicada') + ' · NIT/CI: ' + aviso.nit;
    parametros10 = [pedidoTexto, '—', '—', nombre, '+' + o.from, factura, '—', '—', '—', '—'];
    parametros4 = ['Datos de factura del pedido ' + (aviso.codigo || aviso.ref || 'sin código'), '—', cliente, factura];
    familia = 'factura';
    comprobante = true;   // los datos de factura solo se piden después de un comprobante que coincidió (`factura.js`)
    texto = apTextoDeFactura([['Pedido', avLimpio(aviso.codigo || aviso.ref || 'sin código', 60)], ['Cliente', avLimpio(nombre, 60)], ['WhatsApp', '+' + o.from],
      ['Razón social', avLimpio(aviso.razonSocial, 200) || 'no indicada'], ['NIT/CI', avLimpio(aviso.nit, 40)]]);
  } else {
    // La alerta de derivación: nombre, teléfono y motivo (y el mensaje del cliente, como dato).
    const motivo = avLimpio(aviso.motivo, 100) || 'consulta';
    // Las comillas «» del mensaje del cliente se neutralizan: con ellas podría cerrar la cita y fingir otro campo del aviso.
    const mensaje = aviso.mensaje ? avLimpio(String(aviso.mensaje).replace(/[«»]/g, ' '), 160) : '';
    const pc = apAvisoConsulta({ recibidaMs: o.ahora, nombre: avLimpio(nombre, 60), whatsapp: '+' + o.from, motivo: motivo, mensaje: mensaje });
    nueva = pc.nueva;
    parametros4 = pc.p4;
    texto = pc.texto;
  }
  // `familia` y `comprobante` deciden la plantilla (`apPlantillaAviso`). El texto NO se vuelve a pasar entero por `avLimpio` (juntaría las líneas): cada campo ya viene limpio.
  return { familia: familia, comprobante: comprobante, nueva: nueva, parametros10: parametros10, parametros4: parametros4, texto: texto };
}
