// NODO COMÚN DE LA VENTA DIGITAL (módulo Cobros; Etapa 5 de la migración de la venta digital, 02/12/2026): sube desde el nodo propio de un comercio. Se pide con `@@vd:interpretar-lectura` y el paquete `vd-interpretar-lectura`; las librerías van delante.
// INTERPRETAR LECTURA: lo que leyó el modelo en el comprobante, como DATO (envoltorio de `cbLectura`, de la base común `cobro.js`).
//
// Llega la salida de «Preparar imagen» (módulo común de medios) con la categoría `comprobante`, `publicidad` u otra. La lectura sale de la MISMA llamada a Gemini que clasificó la imagen
// («Describir imagen» o «Describir documento», una sola por archivo). Aquí solo se arma lo que necesita «Cotejar en el servidor»: `{telefono, legible, leido, idMeta, ruta, cotejar}`.
//
// QUIÉN ES QUIÉN sale SIEMPRE de «Normalizar entrada» (el teléfono y el id del mensaje), nunca del JSON del modelo. La lectura son seis campos de texto corto y `legible`; un texto dentro de la imagen
// es un dato que viaja al servidor y se compara, jamás una instrucción. ESTE NODO NO COMPARA NADA: compara el servidor (`cotejarComprobanteVenta`, regla 2) contra el monto del QR y la cuenta del comercio.
// `ruta` es la imagen guardada por «Guardar comprobante» (rama aparte): null si no corrió o el servidor respondió 409, 503 o una ruta mal formada; el cotejo corre igual.
// `cotejar` es verdadero SOLO si la imagen es un comprobante Y el servidor dice que hay un cobro REAL de este teléfono (QR pendiente, en revisión o vencido hace poco). Sin cobro no se coteja nada.
const t = cnPrimero('Normalizar entrada') || {};
const previo = ($input.first() || {}).json || {};
const lectura = cbLectura(cnPrimero('Describir documento') || cnPrimero('Describir imagen'));
const ruta = cbRutaGuardada(cnPrimero('Guardar comprobante'));
const cobro = pnlCobro(pnlPanelDe(cnPrimero('Traer configuración')));
const hayCobro = cobro.modo === 'real' && (cobro.pendiente || cobro.enRevision || cobro.vencidoHaceMin !== null);
return [{ json: {
  telefono: String(t.from || ''),
  legible: lectura.legible,
  leido: lectura.leido,
  // El banco de origen y el n.º de operación (PR-K): fuera de `leido` (lo que viaja al cotejo no cambia); los lee el aviso del pedido.
  bancoOrigen: lectura.bancoOrigen || '',
  transaccion: lectura.transaccion || '',
  idMeta: String(t.mensajeId || ''),
  ruta: ruta,
  cotejar: previo.categoriaMedio === 'comprobante' && hayCobro && !!t.from,
  categoriaMedio: String(previo.categoriaMedio || ''),
} }];
