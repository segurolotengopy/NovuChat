// =============================================================================
// MÓDULO miniCRM · PROSPECTO DE LA VENTA DIGITAL (`crmProspectoDeVenta`): del turno ya resuelto de una venta sin agente al PROSPECTO de la planilla.
// =============================================================================
// Etapa 5 de la migración de la venta digital (02/12/2026): sube desde el código propio de un comercio (plan madre, pieza 13). Se INCLUYE en los flujos de venta digital que lo piden (`construir.mjs`), nunca se copia. NO se mezcla con
// `crm.js` (que se pega en los nodos del miniCRM): este archivo lo llama «Armar mensajes» para armar `prospectoPlanilla`, que después lee «Prospecto para la planilla».
// Función pura, vocabulario CERRADO: el texto libre del cliente, las líneas, los montos, la dirección, el NIT y la CI no pasan. El nombre es solo el del perfil de WhatsApp (letras, espacios, apóstrofo y guion). Las señales son HECHOS del flujo:
//   inicioCompra     el flujo emitió un QR de cobro REAL en este turno, llegó un comprobante resuelto (no ilegible, por reintentar ni ya cotejado) o la ficha vigente ya tenía un pedido o un comprobante;
//   pidioLlamada     pidió hablar con una persona (derivación `quiere_hablar`);
//   llegoPorAnuncio  el mensaje trae la referencia de un anuncio.
// Mensajes: ninguno (0 por conversación). Sin nombres de cliente ni de comercio.
// d = { from, tipo (el tipo de plan resuelto), plan (la decisión del turno), fichaAntes, anuncio (bool), avisoSalio (bool), nombrePerfil, ahoraMs }
function crmProspectoDeVenta(d) {
  const x = d && typeof d === 'object' ? d : {};
  const plan = x.plan && typeof x.plan === 'object' ? x.plan : {};
  const antes = x.fichaAntes && typeof x.fichaAntes === 'object' ? x.fichaAntes : {};
  const tipo = String(x.tipo || '');
  const motivo = String(plan.motivo || '');
  const resultado = String(plan.resultado || '');
  const comprobanteResuelto = tipo === 'comprobante' && resultado !== 'ilegible' && resultado !== 'reintentar' && resultado !== 'ya_cotejado';
  const previo = antes.pedidos > 0 || antes.comprobanteMs > 0;
  const inicioCompra = tipo === 'qr' || comprobanteResuelto || previo;
  const pidioLlamada = tipo === 'derivar' && motivo === 'quiere_hablar';
  const senales = { inicioCompra: inicioCompra === true, pidioLlamada: pidioLlamada === true, llegoPorAnuncio: x.anuncio === true };
  let quePidio = '';
  if (tipo === 'qr' || tipo === 'pedido_sin_cobro' || tipo === 'pedir_ubicacion') quePidio = 'Compra';
  else if (comprobanteResuelto || (tipo === 'derivar' && (motivo === 'comprobante_sin_cotejo' || motivo === 'comprobante_en_revision' || motivo === 'comprobante_ya_visto'))) quePidio = 'Comprobante de pago';
  else if (pidioLlamada) quePidio = 'Hablar con una persona';
  else if (tipo === 'derivar' && motivo === 'corporativo') quePidio = 'Pedido corporativo o por volumen';
  else if (tipo === 'derivar' && motivo === 'factura') quePidio = 'Factura';
  else if (tipo === 'derivar') quePidio = 'Consulta para recepción';
  else if (tipo === 'factura_datos' || tipo === 'factura_sin' || tipo === 'factura_pedir' || tipo === 'factura_al_confirmar') quePidio = 'Factura';
  else if (tipo === 'modelo' || tipo === 'anuncio' || tipo === 'anuncio_meta' || tipo === 'imagen_piezas' || tipo === 'piezas_destacadas') quePidio = 'Consulta de catálogo';
  const perfil = String(x.nombrePerfil === undefined || x.nombrePerfil === null ? '' : x.nombrePerfil).slice(0, 60).replace(/[^\p{L} '’-]/gu, '').replace(/\s{2,}/g, ' ').trim().replace(/^[-'’ ]+/, '');
  const p = { telefono: String(x.from === undefined || x.from === null ? '' : x.from).replace(/\D/g, ''), nombre: perfil, nombreDePerfil: true, anuncio: x.anuncio === true, senales: senales, ultimaInteraccionMs: Number(x.ahoraMs) };
  if (quePidio !== '') p.quePidio = quePidio;
  if (x.avisoSalio === true && tipo === 'derivar') p.derivacion = pidioLlamada ? 'Pidió hablar con una persona' : 'Consulta para recepción';
  return p;
}
