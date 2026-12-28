// EL CONTROL DE RESPALDO EN EL TURNO DE LA VENTA DIGITAL (módulo `venta-digital`, prefijo `re`): lo que hace el motor común con el dato `respaldo` que deja «Conversar con el modelo» (`core/modelo/control-de-respaldo.js`).
// Se pega DESPUÉS de `motor.js` y envuelve `vdResolverModelo`. Sin el control (no llega `respaldo`) o con la respuesta aprobada, la conducta es la del motor, sin cambios. Sin texto ni nombre de cliente.
// Las líneas pasan tal como las da el modelo: la revisión mira el mensaje al cliente, NO el `detalle` de cada línea.
// `respaldo: 'fija'` (nada del modelo se aprobó): el pedido, la entrega y la ficha se resuelven igual, con los campos de la primera respuesta, y en lugar de su texto sale el pase con recepción (frase del comercio, botón y aviso).
// Los turnos en los que el código ya responde sin el texto del modelo (QR, pase, envío dentro del país) quedan como los deja el motor. Al pedir la ubicación también se transfiere, así que sale con el botón de recepción y no con el de ubicación: pedido, entrega y cierre quedan
// anotados, y la ubicación se pide en el turno siguiente que se apruebe (el cierre sigue pendiente).
const reResolverSinControl = vdResolverModelo;
vdResolverModelo = function (c) {
  const j = c && c.modeloResp && c.modeloResp.respaldo === 'fija' ? cnJsonDeGemini(c.modeloResp) : null;
  if (!j || typeof j !== 'object') return reResolverSinControl(c);
  // El texto de relleno solo evita que el motor lo tome por un modelo caído: nunca sale.
  const d = reResolverSinControl(Object.assign({}, c, { modeloResp: Object.assign({}, c.modeloResp, { candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify(Object.assign({}, j, { texto: 'Listo.' })) }] } }] }) }));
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
