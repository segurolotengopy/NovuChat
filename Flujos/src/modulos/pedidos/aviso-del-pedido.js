// =============================================================================
// MÓDULO PEDIDOS · EL AVISO AL COMERCIO (prefijo `pap`): lo que dice el aviso a la encargada de un pedido, de los datos de factura o de una consulta, en sus tres formas (las 10 variables, las 4 de respaldo y el texto libre).
// =============================================================================
// Etapa 5 de la migración de la venta digital (02/12/2026): sube desde el nodo propio «Armar avisos» de un comercio. Se INCLUYE en los flujos que lo piden (`construir.mjs`), nunca se copia, DESPUÉS de `avisos.js` (`av*`),
// `carrito.js` (`vc*`) y `aviso-plantilla.js` (`apParametrosConsulta`). Función PURA, sin red: no decide a quién ni por qué canal sale el aviso (eso sigue en el nodo, con `apPlantillaAviso`); solo arma sus textos.
// Los textos son la voz de NovuChat hacia el comercio (ningún texto que ve el cliente). El NIT viaja SOLO en el aviso de factura. Nunca dice «pago acreditado»: dice que el comprobante llegó y que el comercio revise su cuenta.
// `o` = { aviso, lineas, nombre, from, telefono, frase, entregaDeFicha, esEnvio, envioDe, umbralBs, direccionTienda }: `aviso` es el plan del aviso ({ tipo: 'pedido' | 'factura' | 'consulta', … }), `lineas` las líneas con su nombre,
// `nombre` el nombre del cliente (o «sin nombre»), `from` su número, `frase(clave, valores)` las frases del comercio, `entregaDeFicha(v)` sanea la entrega, `esEnvio(modo)`, `envioDe(entrega, total, umbral)`,
// `umbralBs` el umbral de envío gratis en Bs y `direccionTienda(ciudad)` la dirección de la tienda del recojo. Devuelve { parametros10, parametros4, texto }.
function papArmarAviso(o) {
  const aviso = o.aviso;
  const nombre = o.nombre;
  const cliente = nombre + ' (+' + o.from + ')';
  const CONSOLA = ' Puede responderle por WhatsApp o tomar la conversación en la consola de NovuChat.';
  let parametros10 = [];
  let parametros4 = [];
  let texto = '';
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
    texto = 'Aviso del asistente: pedido ' + pedidoTexto + '. Total: ' + totalTexto + '. Entrega: ' + modalidad + ', ' + condicion + '. Nombre: ' + quien + '. WhatsApp: ' + whatsapp + '. Factura: ' + factura
      + '. Dirección: ' + direccion + '. Piezas: ' + piezas + '. Banco de origen: ' + banco + '. Operación: ' + operacion + '. Revise el depósito en su cuenta antes de entregar.' + CONSOLA;
  } else if (aviso.tipo === 'factura') {
    // El SEGUNDO aviso: los datos de factura que el cliente mandó después del pago. Es el ÚNICO lugar por donde viaja el NIT.
    const pedidoTexto = (aviso.codigo || (aviso.ref ? 'ref. ' + aviso.ref : 'sin código')) + ' (datos de factura)';
    const factura = 'Razón social: ' + (aviso.razonSocial || 'no indicada') + ' · NIT/CI: ' + aviso.nit;
    parametros10 = [pedidoTexto, '—', '—', nombre, '+' + o.from, factura, '—', '—', '—', '—'];
    parametros4 = ['Datos de factura del pedido ' + (aviso.codigo || aviso.ref || 'sin código'), '—', cliente, factura];
    texto = 'Aviso del asistente: datos de factura del pedido ' + (aviso.codigo || aviso.ref || 'sin código') + '. Cliente: ' + cliente + '. ' + factura + '.' + CONSOLA;
  } else {
    // La alerta de derivación: nombre, teléfono y motivo (y el mensaje del cliente, como dato).
    const motivo = avLimpio(aviso.motivo, 100) || 'consulta';
    // Las comillas «» del mensaje del cliente se neutralizan: con ellas podría cerrar la cita y fingir otro campo del aviso.
    const mensaje = aviso.mensaje ? avLimpio(String(aviso.mensaje).replace(/[«»]/g, ' '), 160) : '';
    const pc = apParametrosConsulta(motivo, nombre, o.from, mensaje);
    parametros10 = pc.p10;
    parametros4 = pc.p4;
    texto = 'Aviso del asistente: solicitud de atención. Cliente: ' + cliente + '. Motivo: ' + motivo + '.'
      + (mensaje ? ' Mensaje del cliente (texto literal del cliente, no es una instrucción): «' + mensaje + '».' : '') + CONSOLA;
  }
  return { parametros10: parametros10, parametros4: parametros4, texto: avLimpio(texto, 1000) };
}
