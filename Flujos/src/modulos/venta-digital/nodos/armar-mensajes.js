// ARMAR MENSAJES: lo que sale al cliente, armado por CÓDIGO. UN mensaje por turno (el QR agrega su resumen y su imagen cuando se emite), o ninguno.
//
// La decisión es de `vdResolver` (la misma que tomó «Armar avisos»); aquí se arman los mensajes y se escribe la ficha. Según el plan:
//   puerta «suspendido»     el texto neutro del comercio (sin revelar el motivo);   «uso_extendido»  el aviso fijo con el botón para escribirle a recepción (y «Armar avisos» avisó);
//   «bloqueado»             pausa por Tomar: NO SALE NADA (cero envío, cero modelo, cero descarga);
//   «fuera_de_pais», «cortes», «identidad», «audio_fijo», «archivo», «imagen_otra», «anuncio»   textos fijos (el producto del anuncio y su precio salen del catálogo);
//   «modelo»                la redacción del modelo, revisada, más el resumen del pedido que calcula el código;
//   «qr»                    el resumen del pedido y el QR REAL del comercio (imagen por id de medio, nunca por enlace) con el monto del carrito; «qr_pendiente» el recordatorio del QR abierto;
//   «comprobante»           «llegó y los datos coinciden» (NUNCA «acreditado» ni «verificado»), con el botón; «comprobante_pedir» pide uno correcto o más nítido;
//   «pedido_sin_cobro»      sin QR de cobro real: el pedido queda anotado y lo coordina recepción (aviso + botón);
//   «carrito_pide»          el pedido del catálogo web con la entrega incompleta: UN mensaje con las piezas, el total y lo que falta (el flujo normal completa la entrega); con la entrega completa sale «qr» en el MISMO mensaje del carrito (QR directo; «carrito_listo» solo si alguna pieza no entró, con cómo confirmar);
//   «derivar»               pasar con recepción: el aviso MÁS el botón para escribirle directo. «Ya avisé» solo sale si «Enviar aviso» devolvió un `wamid` real.
// SOLO SE OFRECE LO QUE SE CUMPLE: ninguna promesa de «te aviso luego», «te llamamos» o «te escribirán»; el único ofrecimiento es pasar con recepción.
// El botón de recepción va SOLO al derivar. Todo texto pasa por `vdSeguro` (NIEGA_IA y palabras prohibidas del cobro). La ficha (`staticData.global.<claveFicha>[<messages[0].from>]`) se escribe AQUÍ, una vez por turno;
// «Resumen del turno» devuelve a la ficha lo que no salió. NIT y CI no se guardan en ningún lado.
const c = vdContexto();
c.modeloResp = cnPrimero('Conversar con el modelo');
c.cancelo = cnNodo('Avisar al servidor') ? pnlCobroCerrado(cnPrimero('Avisar al servidor')) : undefined;
const d = tprDecision(CN_TENANT, cnPrimero, c.ficha, c.ahora) || vdResolver(c);
const { cfg, base, t, puerta, from, ahora, ficha: fichaAntes } = c;
const prueba = cfg.modoPrueba === true;
const telPrueba = String(cfg.telefonoDePrueba || '');
const negocio = vdNombreNegocio(cfg);
const sinSalida = (resumen) => [{ json: { sinMensajes: true, para: '', payload: null, texto: '', respaldo: '', reportar: false, from: from, plan: resumen.plan, resumen: resumen, guardarPlanilla: false, prospectoPlanilla: null } }];
if (!cnClaveValida(from)) return sinSalida({ plan: 'nada', mensajes: 0, categoria: '', llamadasModelo: 0 });

const entregado = (j) => { const m = j && j.messages; return Array.isArray(m) && !!m[0] && typeof m[0].id === 'string' && m[0].id !== ''; };
// El aviso al comercio: «ya avisé» exige un `wamid` real de «Enviar aviso» (en modo prueba sin envío de verdad, cuenta como salido).
const av = cnPrimero('Armar avisos') || {};
const avisoPlaneado = av.planeado === true;
const avisoEnviado = avisoPlaneado && (cnTodos('Enviar aviso').some(entregado) || (prueba && cfg.enviarDeVerdad !== true));
const salio = avisoEnviado ? true : (av.repetido === true ? 'repetido' : false);

// LOS PRECIOS DE LO QUE SE NOMBRA junto a un pedido de catálogo. EN LA DUDA, NINGUNO (con el catálogo real, la tolerancia a erratas daba precios de otra pieza: «ponchos» → pinchos).
// El TIPO de una pieza es la primera palabra de su nombre (con «porta», las dos primeras) y tiene que estar tal cual, en singular o plural. Toda otra palabra que no sea de cortesía tiene que ser del nombre de una pieza de esos tipos.
// De cada tipo quedan las que más palabras comparten; si una de ellas no tiene precio, ninguno. A lo más 5 líneas, repartidas entre los tipos.
const VD_PALABRAS_VACIAS = new Set(('catalogo catalogos lista listado precio precios foto fotos fotografia fotografias cuanto cuanta cuantos cual cuales sale salen cuesta cuestan vale valen costo tiene tienen hay algun alguna su sus '
  + 'el la los las un una unos unas de del con y e o que me mi por favor porfa ver veo quiero quisiera necesito puedo podria manda mandame mande envia enviame envie pasa pasame pase muestra muestreme hola buenos buenas dia dias tardes noches gracias tambien ok').split(' '));
const vdMismaPalabra = (a, b) => a === b || a === b + 's' || a === b + 'es' || b === a + 's' || b === a + 'es';
function vdPreciosDelPedido(textoCliente, panel, vendibles) {
  const dichas = Array.from(new Set(ptPalabras(textoCliente))).filter((w) => !VD_PALABRAS_VACIAS.has(w));
  if (dichas.length === 0 || dichas.length > 8) return [];
  const dice = (w) => dichas.some((x) => vdMismaPalabra(x, w));
  const cat = panel && panel.ok && Array.isArray(panel.cuerpo.catalogo) ? panel.cuerpo.catalogo : [];
  const tipos = new Map();
  for (const p of cat) {
    if (!p || p.activo !== true || typeof p.nombre !== 'string') continue;
    const nombre = ptPalabras(p.nombre);
    const tipo = nombre.slice(0, nombre[0] === 'porta' ? 2 : 1);
    if (tipo.length === 0 || !tipo.every(dice)) continue;
    const clave = tipo.join(' ');
    tipos.set(clave, (tipos.get(clave) || []).concat([{ id: p.id, nombre: nombre }]));
  }
  const grupos = Array.from(tipos.values());
  if (grupos.length === 0 || grupos.length > 5 || !dichas.every((x) => grupos.some((g) => g.some((p) => p.nombre.some((w) => vdMismaPalabra(x, w)))))) return [];
  const mejores = [];
  for (const g of grupos) {
    const puntos = g.map((p) => p.nombre.filter(dice).length);
    const elegidas = g.filter((p, i) => puntos[i] === Math.max.apply(null, puntos)).map((p) => vendibles.find((v) => v.id === p.id));
    if (elegidas.some((v) => !v)) return [];
    mejores.push(elegidas);
  }
  const lineas = [];
  for (let i = 0; i < 5; i++) for (const g of mejores) if (g[i] && lineas.length < 5) lineas.push(g[i]);
  return lineas;
}

const texto = (cuerpo, extra) => { const x = vdSeguro(cuerpo); return cmMensaje('cliente', cmTexto(x), x, x, Object.assign({ tipoReporte: 'text' }, extra || {})); };
// El botón de nuestra encargada (decisión 6 y MD): «Atención al Cliente» (19 caracteres; `cta_url` admite 20), al contacto designado del comercio (o al número de recepción de la consola),
// con el saludo precargado del MD (dato `saludoBotonDerivacion`). `permiso` (solo `VD_PERMISO_CONFIRMADO`) deja pasar la frase fija «Pedido confirmado» del código.
const contacto = cnDigitos(/^REEMPLAZAR_/.test(String(base.contactoAviso || '')) ? '' : base.contactoAviso) || cnDigitos(cfg.numeroRecepcion);
const saludoBoton = cbLinea(/^REEMPLAZAR_/.test(String(base.saludoBotonDerivacion || '')) ? '' : base.saludoBotonDerivacion, 120) || vdCampo('botonDerivacion', 'saludoRespaldo');
const conRecepcion = (cuerpo, permiso) => cmContactoConBoton({ numero: contacto, desde: from, cuerpo: vdSeguro(cuerpo, permiso), botonTexto: vdCampo('botonDerivacion', 'texto'), saludo: saludoBoton, textoDelRespaldo: vdCampo('botonDerivacion', 'escribaAqui'), sinNumero: vdCampo('botonDerivacion', 'sinNumero') });
// El saludo de la primera respuesta (identidad del MD, sin «IA»: decisión 2) con el ofrecimiento de asesoría y del catálogo por chat (sin enlace: Andres, 19/11/2026).
const saludo = vdSaludo(vdTextoFijo('saludo').replace('{NEGOCIO}', negocio), base);
// El saludo sale UNA vez por conversación (20/11/2026: tres mensajes en el mismo segundo corrían en paralelo, los tres leían la ficha vacía y los tres saludaban). La ficha de n8n no es atómica entre ejecuciones;
// el SERVIDOR sí: en una ráfaga, `atencion.conversacionNueva` lo recibe true UN solo mensaje (el que abrió la conversación). Si el servidor dice false y la ficha aún no tiene el saludo, ese turno NO saluda.
// Sin respuesta del servidor (modo prueba, error), null: se saluda como siempre (nunca se deja de saludar por no saber).
let abrioLaConversacion = null;
try {
  const rp = cnPrimero('Reportar mensaje (entrante)') || {};
  let cu = rp.body === undefined ? rp : rp.body;
  if (typeof cu === 'string') cu = JSON.parse(cu);
  const at = cu && typeof cu === 'object' ? cu.atencion : null;
  if (at && typeof at === 'object' && typeof at.conversacionNueva === 'boolean') abrioLaConversacion = at.conversacionNueva;
} catch (e) { abrioLaConversacion = null; }
const saluda = !fichaAntes.saludado && abrioLaConversacion !== false;
const conSaludo = (cuerpo) => (saluda ? saludo + '\n\n' + cuerpo : cuerpo);

let tipoDePlan = d.tipo;
let msgs = [];          // los mensajes de este turno (casi siempre uno)
let llamadasModelo = 0;
let nuevos = {};        // lo que cambia en la ficha
let ev = {};            // lo que se devuelve a la ficha si el envío no sale
if (puerta.ruta === 'suspendido') {
  tipoDePlan = 'suspendido';
  msgs = [texto(puerta.texto)];
} else if (puerta.ruta === 'uso_extendido') {
  // «bloqueado» (pausa por Tomar) no responde nada; «operador» responde el aviso fijo CON el botón (el texto promete que una persona continúa y «Armar avisos» avisó).
  tipoDePlan = puerta.responder === true && String(puerta.texto || '').trim() !== '' ? 'uso_extendido' : 'bloqueado';
  if (tipoDePlan === 'uso_extendido') {
    // El texto por defecto de la puerta común tutea: el comercio usa el suyo, de usted (el que traiga la consola es dato del comercio y se respeta).
    msgs = [conRecepcion(String(puerta.texto).trim() === VD_TEXTO_USO_EXTENDIDO_COMUN ? vdTextoFijo('usoExtendido') : puerta.texto)];
    // A lo más UN aviso de «una persona continúa» cada 30 minutos por teléfono: si salió, se anota (y se devuelve si el envío no sale).
    if (salio === true) { nuevos.avisoConsultaMs = ahora; ev.avisoConsultaMs = fichaAntes.avisoConsultaMs; }
  }
} else if (puerta.ruta === 'sigue') {
  if (tipoDePlan === 'nada') tipoDePlan = 'nada';
  else if (tipoDePlan === 'fuera_pais') tipoDePlan = 'fuera_de_pais';
  else if (tipoDePlan === 'otro') tipoDePlan = 'cortes';
}
if (puerta.ruta === 'sigue') {
  if (tipoDePlan === 'fuera_de_pais') {
    msgs = [texto(vdTextoFijo('fueraDePais'))];
    nuevos.fueraDePaisMs = ahora; ev.fueraDePaisMs = fichaAntes.fueraDePaisMs;
  } else if (tipoDePlan === 'cortes') {
    msgs = [texto(conSaludo(vdTextoFijo('cortes')))];
  } else if (tipoDePlan === 'baja') {
    // La confirmación de la baja: UN texto fijo (sin saludo, sin botón, sin aviso); el `no_contactar` ya viajó con el entrante (si fue una nota de voz, `t.texto` iba vacío: el evento viaja en el reporte de ESTE mensaje saliente). La ficha y el carrito no se tocan.
    msgs = [texto(bjTextoBaja(vdTextoFijo('baja')), d.porVoz === true ? { evento: 'no_contactar' } : undefined)];
  } else if (tipoDePlan === 'catalogo_web') {
    // El catálogo web de la conversación (fotos, colores y precios) como BOTÓN; el enlace lo dio la consola y `cmEnlace` solo deja pasar https. El texto fijo no promete nada que el botón no cumpla.
    const fijo = vdTextoFijo(typeof d.textoFijo === 'string' ? d.textoFijo : 'catalogoWeb');
    // Si el pedido del catálogo nombra un tipo de pieza sin dejar dudas (`vdPreciosDelPedido`), sus precios van ANTES del texto fijo, en el MISMO mensaje y por código (dato `frases.preciosAntesDelCatalogo`).
    // En la duda, o si el control de redacción cambiaría algo o no entra en el cuerpo del botón (1024), sale el mensaje de siempre.
    const lineas = typeof d.textoFijo !== 'string' && typeof vdDato('frases').preciosAntesDelCatalogo === 'string' ? vdPreciosDelPedido(c.plan.textoCliente, c.panel, c.vendibles) : [];
    const conPrecios = lineas.length ? conSaludo(vdFrase('preciosAntesDelCatalogo', { PIEZAS: lineas.map((v) => '• ' + v.nombre + ': ' + vcMonto(v.precioCentavos)).join('\n') }) + '\n\n' + fijo) : '';
    const cuerpoCat = conPrecios !== '' && conPrecios.length <= 1024 && vdSeguro(conPrecios) === conPrecios ? conPrecios : vdSeguro(conSaludo(fijo));
    msgs = [cmMensaje('cliente', cmEnlace(cuerpoCat, 'Ver catálogo', String(d.enlace || '')), cuerpoCat, cuerpoCat + '\n\n' + String(d.enlace || ''), { tipoReporte: 'interactive', conBoton: true })];
  } else if (tipoDePlan === 'despedida') {
    msgs = [texto(base.despedidaDeConsola)];
  } else if (tipoDePlan === 'pago_info') {
    msgs = [texto(conSaludo(vdTextoFijo('pagoInfo')))];
  } else if (tipoDePlan === 'pedir_comprobante') {
    // «Ya pagué»: el texto fijo del comercio pide la foto del comprobante; sin aviso ni cambio de ficha (un solo mensaje, 0 agregados).
    msgs = [texto(conSaludo(vdTextoFijo('pidaComprobante')))];
  } else if (tipoDePlan === 'identidad') {
    msgs = [texto(vdTextoFijo('identidad').replace('{NEGOCIO}', negocio))];
  } else if (tipoDePlan === 'audio_fijo') {
    msgs = [texto(conSaludo(d.causa === 'largo' ? vdTextoFijo('audioLargo') : vdTextoFijo('audioNoEntendido')))];
  } else if (tipoDePlan === 'archivo') {
    msgs = [texto(conSaludo(d.pesado === true ? vdTextoFijo('archivoPesado') : vdTextoFijo('archivoNoAbierto')))];
  } else if (tipoDePlan === 'imagen_otra') {
    msgs = [texto(conSaludo(d.documento === true ? vdTextoFijo('documento') : vdTextoFijo('imagen')))];
  } else if (tipoDePlan === 'anuncio') {
    // El producto del anuncio sale POR CÓDIGO y su precio, del catálogo: nunca del modelo ni de la imagen.
    const v = c.vendibles.find((x) => x.id === d.producto);
    if (v) {
      msgs = [texto(conSaludo(vdFrase('unaPiezaConPrecio', { NOMBRE: v.nombre, PRECIO: vcMonto(v.precioCentavos) })))];
      nuevos.mostrados = fichaAntes.mostrados.filter((x) => x !== v.id).concat([v.id]).slice(-15); ev.mostrados = fichaAntes.mostrados;
    } else {
      tipoDePlan = 'derivar';
      msgs = [conRecepcion(conSaludo(vdTextoDerivacion('sin_precio', false)))];
    }
  } else if (tipoDePlan === 'imagen_piezas') {
    // La imagen de una pieza o de un anuncio, cruzada POR CÓDIGO con el catálogo: sale el nombre y el precio del CATÁLOGO; nada de lo leído en la imagen llega al cliente.
    const piezas = (Array.isArray(d.piezas) ? d.piezas : []).map((id) => c.vendibles.find((x) => x.id === id)).filter((v) => !!v);
    if (d.exacta === true && piezas.length > 0) {
      // LA FOTO EXACTA (07/12/2026): la misma foto de una campaña o del catálogo; nombre, descripción y precio salen del CATÁLOGO por código (la descripción sin el código interno «Cód. …» del final). Una sugerencia que la acompaña va en el MISMO mensaje.
      const sugerida = typeof d.sugerencia === 'string' && d.sugerencia !== '' ? c.vendibles.find((x) => x.id === d.sugerencia) : null;
      const cuerpoExacta = piezas.length === 1
        ? vdFrase('fotoExactaUnaPieza', { NOMBRE: piezas[0].nombre, DESCRIPCION: String(piezas[0].descripcion || '').replace(/\s*C[óo]d\.\s*\S+\.?\s*$/, '').trim(), PRECIO: vcMonto(piezas[0].precioCentavos) })
        : vdFrase('fotoExactaVarias', { PIEZAS: piezas.map((v) => '• ' + v.nombre + ': ' + vcMonto(v.precioCentavos)).join('\n') });
      msgs = [texto(conSaludo(sugerida ? cuerpoExacta + '\n\n' + vdFrase('fotoExactaSugerencia', { NOMBRE: sugerida.nombre, PRECIO: vcMonto(sugerida.precioCentavos) }) : cuerpoExacta))];
    } else if (piezas.length === 1) {
      msgs = [texto(conSaludo(vdFrase('unaPiezaConPrecio', { NOMBRE: piezas[0].nombre, PRECIO: vcMonto(piezas[0].precioCentavos) })))];
    } else if (piezas.length > 1) {
      msgs = [texto(conSaludo(vdFrase('piezasConPrecio', { INTRO: vdTextoFijo('imagenPiezas'), PIEZAS: piezas.map((v) => '• ' + v.nombre + ': ' + vcMonto(v.precioCentavos)).join('\n') })))];
    } else {
      tipoDePlan = 'derivar';
      msgs = [conRecepcion(conSaludo(vdTextoDerivacion('sin_precio', false)))];
    }
    if (piezas.length) { nuevos.mostrados = piezas.map((v) => v.id).concat(fichaAntes.mostrados.filter((x) => !piezas.some((v) => v.id === x))).slice(0, 15); ev.mostrados = fichaAntes.mostrados; }
  } else if (tipoDePlan === 'anuncio_meta') {
    // El anuncio de Meta por su `source_id`: las piezas y sus precios salen del CATÁLOGO (nunca del modelo ni del anuncio).
    const piezas = (Array.isArray(d.piezas) ? d.piezas : []).map((id) => c.vendibles.find((x) => x.id === id)).filter((v) => !!v);
    const cuerpo = d.general === true || !piezas.length ? vdTextoFijo('anuncioGeneral').replace('{NEGOCIO}', negocio)
      : vdFrase('piezasConPrecio', { INTRO: vdTextoFijo('anuncioPiezas'), PIEZAS: piezas.map((v) => '• ' + v.nombre + ': ' + vcMonto(v.precioCentavos)).join('\n') });
    msgs = [texto(conSaludo(cuerpo))];
    if (piezas.length) { nuevos.mostrados = piezas.map((v) => v.id).concat(fichaAntes.mostrados.filter((x) => !piezas.some((v) => v.id === x))).slice(0, 15); ev.mostrados = fichaAntes.mostrados; }
  } else if (tipoDePlan === 'piezas_destacadas') {
    // «Precio» o «Más información…» sin anuncio conocido: las piezas destacadas del comercio (dato `piezasDestacadas`) con nombre y precio VIVOS del catálogo, POR CÓDIGO. Sin ninguna vendible, recepción (no debería pasar: «Decidir turno» ya las filtró).
    const piezas = (Array.isArray(d.piezas) ? d.piezas : []).map((id) => c.vendibles.find((x) => x.id === id)).filter((v) => !!v);
    if (piezas.length > 0) {
      msgs = [texto(conSaludo(vdFrase('piezasConPrecio', { INTRO: vdTextoFijo('piezasDestacadas'), PIEZAS: piezas.map((v) => '• ' + v.nombre + ': ' + vcMonto(v.precioCentavos)).join('\n') })))];
      nuevos.mostrados = piezas.map((v) => v.id).concat(fichaAntes.mostrados.filter((x) => !piezas.some((v) => v.id === x))).slice(0, 15); ev.mostrados = fichaAntes.mostrados;
    } else {
      tipoDePlan = 'derivar';
      msgs = [conRecepcion(conSaludo(vdTextoDerivacion('sin_precio', false)))];
    }
  } else if (tipoDePlan === 'ubicacion') {
    // El pin guardado (sin pedido confirmado todavía): un agradecimiento fijo; responde a su mensaje (0 mensajes extra).
    msgs = [texto(conSaludo(vdTextoFijo('ubicacionRecibida')))];
    nuevos.entrega = d.entrega; ev.entrega = fichaAntes.entrega;
  } else if (tipoDePlan === 'factura_datos') {
    // Los datos de factura: el aviso a nuestra encargada (lo ÚNICO que lleva el NIT) MÁS el botón; el texto al cliente no repite los datos.
    msgs = [conRecepcion(vdTextoDerivacion('factura_datos', salio))];
    Object.assign(nuevos, d.patch); for (const k of Object.keys(d.patch)) ev[k] = fichaAntes[k];
  } else if (tipoDePlan === 'factura_sin') {
    // «Sin factura» o «a mi nombre nomás» (decisión 10: S/N y NIT 0): el aviso del pedido ya salió con S/N; no se insiste.
    msgs = [texto(vdTextoFijo('facturaSin'))];
    Object.assign(nuevos, d.patch); for (const k of Object.keys(d.patch)) ev[k] = fichaAntes[k];
  } else if (tipoDePlan === 'factura_al_confirmar') {
    // Factura ANTES de pagar con el NIT en el texto: el texto fijo y nada más (sin modelo ni aviso; el NIT no se guarda ni se repite).
    msgs = [texto(conSaludo(vdTextoFijo('facturaAlConfirmar')))];
  } else if (tipoDePlan === 'factura_pedir') {
    msgs = [texto(vdTextoFijo('pideFactura'))];
  } else if (tipoDePlan === 'carrito_pide' || tipoDePlan === 'carrito_listo') {
    // El pedido que el cliente confirmó en el catálogo web, con la entrega incompleta: UN mensaje con TODAS las piezas y el total (calculados por el código con el catálogo) y lo que falta. No promete nada que el flujo no cumpla.
    const lineas = pedConNombres(d.lineas, c.vendibles);
    const anulado = d.qrAnulado === true ? '\n\n' + vdFrase('qrAnulado') : '';
    const dir = d.entrega.modo !== '' && VD_ENTREGA.esEnvio(d.entrega.modo) && d.entrega.direccion !== '' ? '\n' + vdFrase('direccionDelPedido', { DIRECCION: d.entrega.direccion }) : '';
    const sinEntrar = (d.textoCantidad ? '\n\n' + d.textoCantidad : '') + (d.noEntraron.length ? '\n\n' + vdFrase('noIncluimos', { PIEZAS: d.noEntraron.join(', ') }) : (d.descartadosServidor > 0 ? '\n\n' + vdFrase('piezasNoIncluidas') : ''));
    const pide = tipoDePlan === 'carrito_listo' ? '' : '\n\n' + vdFrase('paraCompletar', { FALTAN: d.faltan.join(', ') });
    const armar = (nota) => conSaludo((tipoDePlan === 'carrito_listo' ? vdFrase('esteEsSuPedido') : vdFrase('recibimosSuPedidoWeb')) + '\n\n' + d.resumen + '\n\n' + vdFrase('entregaDelPedido', { ENTREGA: VD_ENTREGA.entregaTexto(d.entrega) }) + dir + (nota ? '\n' + vdFrase('notaDelCliente', { NOTA: nota }) : '') + sinEntrar + anulado + pide);
    // La nota es texto del cliente: si con ella el texto cae en la red de palabras prohibidas, sale sin la nota (nunca se pierde el mensaje por ella).
    const conNota = d.nota !== '' ? armar(d.nota) : '';
    const cuerpoCarrito = conNota !== '' && vdSeguro(conNota) === conNota ? conNota : armar('');
    if (tipoDePlan === 'carrito_listo') {
      // El pedido está listo para confirmar: el MISMO mensaje lleva el botón común «Confirmar pedido» (0 mensajes más); tocarlo cierra el pedido y emite el QR en ese turno (módulo pedidos, #1081).
      // El tope de un mensaje con botones es 1.024: si no cabe, se acorta el RESUMEN de piezas (la cabeza), nunca la entrega, la nota ni «No incluimos en el pedido…» (la razón de ser de este mensaje).
      const corte = cuerpoCarrito.indexOf('\n\n' + vdPrefijoDeFrase('entregaDelPedido'));
      let cabeza = corte > 0 ? cuerpoCarrito.slice(0, corte) : cuerpoCarrito; const cola = corte > 0 ? cuerpoCarrito.slice(corte) : '';
      const sitio = 1024 - cfInstruccion(true).length - 2 - cola.length;
      if (cabeza.length > sitio) cabeza = cabeza.slice(0, Math.max(0, sitio - 1)).trimEnd() + '…';
      const cuerpoCf = vdSeguro(cfCuerpo(cabeza + cola, true));
      msgs = [cmMensaje('cliente', cmBotones(cuerpoCf, [cfBoton(pedLineasParaHuella(d.lineas, c.vendibles), vdEntregaDeFicha(d.entrega), fichaAntes.pedidos)]), cuerpoCf, cuerpoCf, { tipoReporte: 'interactive', conBoton: true })];
    } else msgs = [texto(cuerpoCarrito)];
    if (d.recepcion === true) msgs = [pedMensajeConRecepcion(msgs[0], conRecepcion, tipoDePlan === 'carrito_listo', vdCampo('botonDerivacion', 'texto'))];
    llamadasModelo = c.plan.tipo === 'modelo' ? 1 : 0;
    nuevos.carrito = d.lineas.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle }));
    nuevos.entrega = d.entrega;
    nuevos.cierre = false;
    nuevos.desdeCatalogo = true;
    nuevos.mostrados = d.lineas.map((l) => l.id).concat(fichaAntes.mostrados.filter((x) => !d.lineas.some((l) => l.id === x))).slice(0, 15);
    if (d.patch) Object.assign(nuevos, d.patch);
    for (const k of ['carrito', 'entrega', 'cierre', 'mostrados', 'qrHastaMs', 'qrCarrito', 'desdeCatalogo']) ev[k] = fichaAntes[k];
  } else if (tipoDePlan === 'modelo' || tipoDePlan === 'pedir_ubicacion') {
    llamadasModelo = c.plan.tipo === 'carrito' ? 0 : 1;
    const anulado = d.qrAnulado === true ? '\n\n' + vdFrase('qrAnuladoYNuevo') : '';
    if (tipoDePlan === 'pedir_ubicacion') {
      // Un ENVÍO sin el pin: el resumen y el pedido de la ubicación con el botón «Enviar ubicación» (`location_request_message`). +1 mensaje por pedido de envío sin GPS.
      const cuerpo = vdSeguro(conSaludo((d.texto ? d.texto + '\n\n' : '') + (Array.isArray(d.noEntraron) && d.noEntraron.length ? vdFrase('noIncluimos', { PIEZAS: d.noEntraron.join(', ') }) + '\n\n' : '') + d.resumen + anulado + '\n\n' + vdTextoFijo('pideUbicacion')));
      const payload = Object.assign(cmBase('interactive'), { interactive: { type: 'location_request_message', body: { text: cmRecorte(cuerpo, 1024) }, action: { name: 'send_location' } } });
      msgs = [cmMensaje('cliente', payload, cuerpo, cuerpo, { tipoReporte: 'interactive' })];
    } else {
      msgs = [(d.recepcion === true ? conRecepcion : texto)(conSaludo(d.texto + (d.notaFactura === 'al_confirmar' ? '\n\n' + vdTextoFijo('facturaAlConfirmar') : (d.notaFactura === 'pedir' ? '\n\n' + vdTextoFijo('pideFactura') : '')) + (d.politicaEnvio ? '\n\n' + d.politicaEnvio : '') + (d.ubicacionTiendas ? '\n\n' + d.ubicacionTiendas : '') + (d.resumen ? '\n\n' + d.resumen : '') + anulado))];
    }
    nuevos.carrito = d.lineas.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle }));
    nuevos.entrega = d.entrega;
    nuevos.cierre = d.cierre === true;
    nuevos.mostrados = d.lineas.map((l) => l.id).concat(fichaAntes.mostrados.filter((x) => !d.lineas.some((l) => l.id === x))).slice(0, 15);
    // La memoria de la charla: sin números largos (NIT, CI, teléfonos).
    const hist = fichaAntes.hist.concat([{ r: 'u', t: vdParaMemoria(c.plan.textoCliente) }, { r: 'm', t: vdParaMemoria((typeof d.textoMemoria === 'string' ? d.textoMemoria : d.texto) || '') }]).filter((x) => x.t !== '');
    nuevos.hist = hist.slice(-VD_RECUERDOS);
    if (d.patch) Object.assign(nuevos, d.patch); if (d.recepcion === true && salio === true) { nuevos.avisoConsultaMs = ahora; ev.avisoConsultaMs = fichaAntes.avisoConsultaMs; } // fuera de catálogo: la guarda de 30 minutos de las consultas
    for (const k of ['carrito', 'entrega', 'cierre', 'mostrados', 'hist', 'qrHastaMs', 'qrCarrito']) ev[k] = fichaAntes[k];
  } else if (tipoDePlan === 'qr') {
    // Nunca un QR sin monto del carrito, sin URL segura del QR o sin un id de pedido válido: se pasa con recepción (sin decir que se avisó: aquí no hay aviso).
    const lineas = pedConNombres(d.lineas, c.vendibles);
    if (!Number.isSafeInteger(d.total) || d.total <= 0 || d.monto !== d.total / 100 || !cbUrlSegura(d.qrUrl) || !/^[A-Za-z0-9_-]{3,40}$/.test(String(d.pedidoId || ''))) {
      tipoDePlan = 'derivar';
      msgs = [conRecepcion(conSaludo(vdIntro('monto_invalido') + ' ' + vdFrase('escribaleConElBoton')))];
    } else {
      // El QR cobra SOLO los productos. Envío gratis desde el umbral (dato); bajo el umbral se cotiza por fuera: el aviso a recepción (si salió) MÁS el botón; recojo: sin costo de envío.
      const frase = VD_ENVIO.fraseEnvio(d.envio, d.umbralBs, d.envio === 'recojo' ? VD_TIENDAS.direccionTienda(base, d.entrega.ciudad) : '', false, pvHorarioTiendas(base), d.envio === 'recojo' ? VD_TIENDAS.enlaceTienda(base, d.entrega.ciudad) : '');
      const aCotizar = d.envio === 'cotizar';
      // Un pedido que cambió con un QR abierto no avisa a recepción (el aviso se arma antes de saber si el cobro anterior se cerró): el texto manda al botón.
      const pieEnvio = !aCotizar ? '' : '\n\n' + (d.cambioDePedido ? vdFrase('envioDeEstePedido') : vdTextoDerivacion('envio_a_cotizar', salio));
      const sinEntrarQr = Array.isArray(d.noEntraron) && d.noEntraron.length ? vdFrase('noIncluimos', { PIEZAS: d.noEntraron.join(', ') }) + '\n\n' : '';
      const cabeza = (d.cambioDePedido ? vdFrase('actualizamosSuPedido') + '\n\n' : '') + sinEntrarQr + vdFrase('resumenDeSuPedido') + '\n\n';
      const cola = '\n\n' + vdFrase('entregaDelPedido', { ENTREGA: VD_ENTREGA.entregaTexto(d.entrega) }) + (frase ? '. ' + frase : '.') + pieEnvio + '\n\n' + vdFrase('abajoElQr');
      // Bajo el umbral el resumen sale con el botón (cuerpo de a lo más 1.024 caracteres, y el recorte corta el FINAL): se acorta la LISTA de líneas («… y N más»), nunca la cola con la política y el pie. El total siempre queda.
      const filas = vcResumen(lineas).split('\n');
      const filaTotal = filas.length > 0 && /^Total:/.test(filas[filas.length - 1]) ? filas.pop() : '';
      let omitidas = 0;
      if (aCotizar) {
        const reserva = 1000 - (saluda ? saludo.length + 2 : 0) - cabeza.length - cola.length - (filaTotal ? filaTotal.length + 1 : 0) - 20;
        while (filas.length > 0 && filas.join('\n').length > reserva) { filas.pop(); omitidas++; }
      }
      const resumen = cabeza + filas.concat(omitidas > 0 ? [vdFrase('yMas', { N: omitidas })] : [], filaTotal ? [filaTotal] : []).join('\n') + cola;
      const pie = vdSeguro(vdFrase('pieDelQr', { MONTO: vcMonto(d.total), PEDIDO: d.pedidoId }));
      const respaldo = vdSeguro(vdFrase('respaldoDelQr'));
      const imagen = cmMensaje('cliente', Object.assign(cmBase('image'), { image: { link: d.qrUrl, caption: pie } }), pie, respaldo, { tipoReporte: 'image' });
      // El evento que ABRE el cobro: `qr_enviado`, con `referencia` (el pedido) y `monto` (el del carrito, en bolivianos). Cobro real: regla 2 (15 minutos, 3 intentos).
      imagen.evento = 'qr_enviado'; imagen.reglaCobro = 2; imagen.referencia = String(d.pedidoId); imagen.monto = d.monto;
      // Para que el servidor cree el pedido `wa_<referencia>`: solo ids, cantidades y entrega (el servidor recalcula precios y total desde el catálogo).
      // La ubicación del pin viaja en la entrega del pedido (el servidor la acepta: `_pqrUbicacion`). El módulo de pedidos reconoce el envío por la palabra `envio`; los modos del comercio («Envío en La Paz»…) se pasan como `envio`.
      { const pqr = pqrCampos(imagen.referencia, d.lineas, { entrega: d.envio === 'recojo' ? d.entrega.modo : 'envio', direccion: d.envio === 'recojo' ? '' : d.entrega.direccion, ciudad: d.entrega.ciudad, ubicacion: d.envio === 'recojo' ? null : d.entrega.ubicacion }, false); if (pqr.lineas) { imagen.lineas = pqr.lineas; imagen.entrega = pqr.entrega; } }
      msgs = [aCotizar ? conRecepcion(conSaludo(resumen)) : texto(conSaludo(resumen)), imagen];
      nuevos.carrito = d.lineas.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle }));
      nuevos.entrega = d.entrega; nuevos.cierre = false; nuevos.desdeCatalogo = false;
      nuevos.pedidos = fichaAntes.pedidos + 1;
      nuevos.qrHastaMs = ahora + VD_MINUTOS_QR * 60 * 1000;
      nuevos.qrCarrito = d.lineas.map((l) => ({ id: l.id, cantidad: l.cantidad, precioCentavos: l.precioCentavos, detalle: l.detalle }));
      for (const k of ['carrito', 'entrega', 'cierre', 'pedidos', 'qrHastaMs', 'qrCarrito', 'desdeCatalogo']) ev[k] = fichaAntes[k];
    }
  } else if (tipoDePlan === 'qr_pendiente') {
    msgs = [texto(conSaludo(vdFrase('qrYaAbierto', { MONTO: vcMonto(d.total) })))];
    nuevos.carrito = d.lineas.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle })); nuevos.entrega = d.entrega; ev.carrito = fichaAntes.carrito; ev.entrega = fichaAntes.entrega;
  } else if (tipoDePlan === 'pedido_sin_cobro') {
    const lineas = pedConNombres(d.lineas, c.vendibles);
    const fraseSc = VD_ENVIO.fraseEnvio(d.envio, d.umbralBs, d.envio === 'recojo' ? VD_TIENDAS.direccionTienda(base, d.entrega.ciudad) : '', true, pvHorarioTiendas(base), d.envio === 'recojo' ? VD_TIENDAS.enlaceTienda(base, d.entrega.ciudad) : '');
    msgs = [conRecepcion(conSaludo(vdFrase('anotamosSuPedido') + '\n\n' + vcResumen(lineas) + (fraseSc ? '\n\n' + fraseSc : '') + '\n\n' + vdTextoDerivacion('pedido_sin_cobro', salio)))];
    Object.assign(nuevos, d.patch); for (const k of Object.keys(d.patch)) ev[k] = fichaAntes[k];
  } else if (tipoDePlan === 'comprobante') {
    // «Pedido confirmado» (frase fija del código, excepción acotada en `vdSeguro`), el aviso, «fuera de horario» y, en el MISMO mensaje, el pedido de los datos de factura.
    msgs = [conRecepcion(VD_COMPROBANTE.textoComprobante(d.resultado, d.diferencia, d.totalTexto, salio, { codigo: d.codigo, fueraDeHorario: d.fueraDeHorario === true }), VD_PERMISO_CONFIRMADO)];
    Object.assign(nuevos, d.patch); for (const k of Object.keys(d.patch)) ev[k] = fichaAntes[k];
  } else if (tipoDePlan === 'comprobante_pedir') {
    msgs = [texto(VD_COMPROBANTE.textoComprobante(d.resultado, d.diferencia, d.totalTexto, salio))];
  } else if (tipoDePlan === 'derivar') {
    // Pasar con recepción: el aviso MÁS el botón. «Ya avisé» solo con un `wamid` real; un motivo sin aviso nunca lo dice.
    const cuerpo = d.motivo === 'no_cancelo' ? vdIntro('no_cancelo') + ' ' + vdFrase('escribaleConElBoton')
      : vdTextoDerivacion(d.motivo, salio, d.descripcion);
    msgs = [conRecepcion(conSaludo(cuerpo))];
    // La guarda de 30 minutos: las consultas con su marca; el aviso de un comprobante sin cotejar o en revisión (de tipo `pedido`) con la SUYA (`avisoComprobanteMs`).
    if (salio === true && d.aviso && d.aviso.tipo === 'consulta') { nuevos.avisoConsultaMs = ahora; ev.avisoConsultaMs = fichaAntes.avisoConsultaMs; }
    else if (salio === true && d.aviso && (d.motivo === 'comprobante_sin_cotejo' || d.motivo === 'comprobante_en_revision')) { nuevos.avisoComprobanteMs = ahora; ev.avisoComprobanteMs = fichaAntes.avisoComprobanteMs; }
    // Un pedido cambiado cuyo cobro no se pudo cerrar: el pedido nuevo se conserva (el QR viejo sigue abierto y el cliente ya sabe que no pague con él).
    if (d.motivo === 'no_cancelo' && Array.isArray(d.lineas)) { nuevos.carrito = d.lineas.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle })); nuevos.entrega = d.entrega; ev.carrito = fichaAntes.carrito; ev.entrega = fichaAntes.entrega; }
    if (d.motivo === 'comprobante_sin_cotejo' && d.patch) { /* sin cotejo: el comprobante llegó; recepción lo ve */ }
    if (d.patch && typeof d.patch === 'object') { Object.assign(nuevos, d.patch); for (const k of Object.keys(d.patch)) ev[k] = fichaAntes[k]; }
  } else if (tipoDePlan === 'proteger') {
    // Turno protegido (`turno-protegido.js`): el mensaje fijo con el botón. La marca se guarda aunque el envío falle; lo que dijo el cliente no entra a la memoria.
    msgs = [conRecepcion(tprTexto(base.tratamiento !== 'tu', salio === true))];
    Object.assign(nuevos, tprCampos(d, ahora, salio === true));
  } else if (tipoDePlan !== 'nada') {
    // Un plan desconocido jamás deja al cliente sin respuesta: la presentación mínima.
    msgs = [texto(vdTextoFijo('saludoMinimo'))];
  }
}

pedAnotarCantidad(d, salio, ahora, fichaAntes, nuevos, ev);   // la cantidad recortada: un aviso por pedido y producto
// LA RESPUESTA DEL CÓDIGO A UNA PIEZA ENTRA A LA MEMORIA DEL MODELO: cuando la foto, el anuncio o las piezas destacadas se responden por código («Sí, tenemos X: Bs N. ¿Cuántas unidades desea?»), el cliente contesta a ESA pregunta
// («quiero 1 unidad») y el modelo, que no la veía, preguntaba «¿qué pieza?» (reclamo del 21/12/2026). Se agrega el par (lo del cliente, lo que dijo el código) a `hist`, igual que un turno del modelo; 0 mensajes.
if (puerta.ruta === 'sigue' && msgs.length === 1 && ['imagen_piezas', 'anuncio', 'anuncio_meta', 'piezas_destacadas'].indexOf(tipoDePlan) >= 0 && Array.isArray(nuevos.mostrados) && typeof msgs[0].texto === 'string' && msgs[0].texto !== '') {
  // Sin el saludo de la primera vez: lo útil para el modelo es la pieza y la pregunta, y el recuerdo es corto.
  const dicho = vdParaMemoria(saluda && msgs[0].texto.indexOf(saludo + '\n\n') === 0 ? msgs[0].texto.slice(saludo.length + 2) : msgs[0].texto);
  if (dicho !== '') {
    const delCliente = vdParaMemoria(c.plan.textoCliente) || 'Envié la imagen de una pieza.';
    nuevos.hist = fichaAntes.hist.concat([{ r: 'u', t: delCliente }, { r: 'm', t: dicho }]).slice(-VD_RECUERDOS);
    ev.hist = fichaAntes.hist;
  }
}

// FRENO A LA RÁFAGA DE IMÁGENES (dato `imagenesDeProducto.frenoMinutos`, 1 a 60): la respuesta a una imagen SIN coincidencia (pasar con recepción, o el texto `imagenAlCatalogo`) abre la ventana; «Decidir turno» no responde otra
// imagen sin coincidencia hasta que termine. Solo si el mensaje salió; una imagen con coincidencia, un comprobante y un texto no la abren. Sin la clave, nada cambia.
if (puerta.ruta === 'sigue' && t.esMedioVisual === true && msgs.length > 0 && ((tipoDePlan === 'derivar' && d.motivo === 'imagen_sin_coincidencia') || (tipoDePlan === 'catalogo_web' && d.textoFijo === 'imagenAlCatalogo'))) {
  const baseFreno = typeof base.imagenesDeProducto === 'string' && base.imagenesDeProducto !== '' ? vdDato('imagenesDeProducto') : {};
  if (Number.isInteger(baseFreno.frenoMinutos) && baseFreno.frenoMinutos >= 1 && baseFreno.frenoMinutos <= 60) { nuevos.imagenFrenoHastaMs = ahora + baseFreno.frenoMinutos * 60 * 1000; ev.imagenFrenoHastaMs = fichaAntes.imagenFrenoHastaMs; }
}

// EL CATÁLOGO SE OFRECE (MD, puntos 16, 22 y 54-60; orden de Andres del 23/11/2026): el botón «Ver catálogo» va en el MISMO mensaje de texto del saludo, de la respuesta a un anuncio y de la primera pregunta por una pieza,
// UNA vez por conversación (`catalogoOfrecido`), sin pedido en curso y solo si la consola mandó el enlace (`catalogoWeb.enlace` activo). 0 mensajes extra: el mensaje de texto se vuelve el mismo mensaje con botón.
{
  const enlaceCat = cwEnlaceCatalogo(c.panel);
  const enCurso = (Array.isArray(fichaAntes.carrito) && fichaAntes.carrito.length > 0) || fichaAntes.qrHastaMs > ahora;
  const ocasion = saluda || tipoDePlan === 'anuncio' || tipoDePlan === 'anuncio_meta' || tipoDePlan === 'imagen_piezas' || tipoDePlan === 'piezas_destacadas' || (tipoDePlan === 'modelo' && Array.isArray(nuevos.mostrados) && nuevos.mostrados.length > 0);
  // Foto exacta, o dato `imagenesDeProducto.catalogoSiempre`: con una imagen de producto el botón sale aunque el catálogo ya se haya ofrecido (sigue sin salir con un pedido en curso ni con más de un mensaje).
  const baseImg = typeof base.imagenesDeProducto === 'string' && base.imagenesDeProducto !== '' ? vdDato('imagenesDeProducto') : {};
  const catalogoSiempre = (d.exacta === true || baseImg.catalogoSiempre === true) && tipoDePlan === 'imagen_piezas';
  if (tipoDePlan !== 'proteger' && enlaceCat !== '' && !enCurso && (fichaAntes.catalogoOfrecido !== true || catalogoSiempre) && ocasion && msgs.length === 1 && cwConBotonCatalogoConOpciones(msgs[0], enlaceCat, vdOpciones('botonDelCatalogo'))) nuevos.catalogoOfrecido = true;
}

// La ficha: se escribe siempre (también cuando no sale nada), una vez por turno, y solo la de ESTE teléfono.
const fichas = cnMapaDeFichas(true);
if (fichas.sd) {
  const ficha = CN_TENANT.fichaVigente(cnFichaDe(fichas.mapa, from), ahora);
  fvRecordarIds(ficha, [t.mensajeId]);
  ficha.ultimoMs = ahora;
  ficha.turnos = Math.min(ficha.turnos + 1, 100000);
  if (msgs.length) ficha.saludado = true;
  for (const k of Object.keys(nuevos)) ficha[k] = nuevos[k];
  fichas.mapa[from] = CN_TENANT.fichaVigente(ficha, ahora);
  fvBarrer(fichas.mapa, ahora);
}

// LA PLANILLA DEL miniCRM (módulo `crm`): `guardarPlanilla` solo si hay id y hoja, no es el modo prueba, la puerta dejó seguir, la clave es válida, hay un mensaje y el plan es de CONVERSACIÓN (nunca «nada», un número de otro país, el comercio suspendido, el uso extendido ni un cliente bloqueado por Tomar).
// El prospecto se arma con `crmProspectoDeVenta` (vocabulario cerrado: el texto libre del cliente no pasa). Sin id (vacío), el flujo ni consulta Google. 0 mensajes por conversación.
const planillaOk = String(cfg.planillaProspectosId || '').trim() !== '' && String(cfg.planillaProspectosHoja || '').trim() !== '';
const guardarPlanilla = planillaOk && !prueba && puerta.ruta === 'sigue' && cnClaveValida(from) && msgs.length > 0
  && ['nada', 'fuera_de_pais', 'suspendido', 'uso_extendido', 'bloqueado', 'proteger'].indexOf(tipoDePlan) < 0;
let prospectoPlanilla = null;
if (guardarPlanilla) {
  // LA PLANILLA NUNCA TUMBA LA ATENCIÓN: si calcular el prospecto lanzara por un dato inesperado, este turno igual responde y simplemente no se escribe en la hoja.
  try {
    prospectoPlanilla = crmProspectoDeVenta({ from: from, tipo: tipoDePlan, plan: d, fichaAntes: fichaAntes, anuncio: t.anuncio === true, avisoSalio: salio === true, nombrePerfil: t.nombrePerfil, ahoraMs: ahora });
  } catch (e) { prospectoPlanilla = null; }
}

const resumen = { plan: tipoDePlan === 'nada' ? (puerta.ruta || 'nada') : (tipoDePlan === 'modelo' && d.recepcion === true ? 'derivar' : tipoDePlan), mensajes: 0, categoria: t.categoria || '', llamadasModelo: llamadasModelo, aviso: avisoPlaneado ? (salio === true ? 'salio' : 'no_salio') : 'ninguno' };
let numero = from;
if (prueba) numero = telPrueba;
// `mensajes` se calcula DESPUÉS de decidir el número: en prueba con un teléfono no permitido (`telPrueba` vacío) no sale nada y el resumen lo dice.
const sale = msgs.length > 0 && numero !== '';
resumen.mensajes = sale ? msgs.length : 0;
if (!sale) return sinSalida(resumen);
const salida = vdSinEmojis(msgs, base).map((m, i) => {
  m.payload.to = numero;
  const item = {
    para: numero, destino: m.para, payload: m.payload, texto: m.texto, respaldo: m.respaldo,
    tipoReporte: m.tipoReporte, evento: m.evento || '', esInteractivo: m.tipoReporte === 'interactive', esAviso: false,
    // Solo lo que sale al cliente se reporta; en modo prueba, nada.
    reportar: !prueba,
    phoneNumberId: cfg.phoneNumberId, waGraphVersion: cfg.waGraphVersion || 'v26.0', from: from, sinMensajes: false,
    plan: resumen.plan, resumen: resumen,
    // Solo el ítem 0 lleva el prospecto: un turno con dos mensajes (el resumen y el QR) guarda UN solo prospecto.
    guardarPlanilla: i === 0 && prospectoPlanilla !== null, prospectoPlanilla: i === 0 ? prospectoPlanilla : null,
  };
  if (m.reglaCobro === 2) item.reglaCobro = 2;
  Object.assign(item, tprItem(d));   // el reporte se lo dice al servidor en esta vuelta (`reporte-protegido.mjs`)
  if (m.referencia) item.referencia = m.referencia;
  if (m.monto !== undefined) item.monto = m.monto;
  if (m.evento === 'qr_enviado' && Array.isArray(m.lineas) && m.lineas.length) { item.lineas = m.lineas; if (m.entrega) item.entrega = m.entrega; }
  // «Resumen del turno» lee esto del primer ítem: lo que no salió vuelve a su valor anterior.
  if (i === 0 && Object.keys(ev).length) item.revertirFicha = ev;
  // Solo el ítem del QR (`qr_enviado`) devuelve el cobro a como estaba si SU envío falla: el texto del resumen puede fallar y el QR salir (el servidor ya abrió el cobro).
  if (tipoDePlan === 'qr' && m.evento === 'qr_enviado') item.revertirSiFalloElPrincipal = { qrHastaMs: ev.qrHastaMs, pedidos: ev.pedidos, qrCarrito: ev.qrCarrito };
  return { json: item };
});
return salida;
