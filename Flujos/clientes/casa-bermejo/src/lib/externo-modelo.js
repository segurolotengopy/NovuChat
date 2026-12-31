function vxResolverModelo(c) {
  const f = vxConDatosDichos(c);
  const p = c.plan;
  const j0 = cnJsonDeGemini(c.modeloResp);
  if (!j0) return vxSinRespuestaDelModelo(c);   // un error REAL de la llamada (sin respuesta, JSON inválido)
  if (j0.quiereHablar === true && opMarcaHeredada(vxSinPases(c).hubo, p.textoCliente)) j0.quiereHablar = false;
  const antes = vcLineas(f.carrito, c.vendibles).lineas; if (VX_OFRECE_SIN_PASE !== null) VX_OFRECE_SIN_PASE.marca = j0.quiereHablar === true;
  // F3-A: una línea del pedido que dejó de estar disponible NO se descarta en silencio: el turno dice qué pieza ya no está disponible (con su nombre del catálogo, si lo trae) y el resumen muestra el total nuevo.
  const perdidas = f.carrito.filter((l) => !c.vendibles.some((v) => v.id === l.id));
  let avisoPerdidas = '';
  if (perdidas.length) {
    const ag = c.respCatalogo ? cxAgotados(c.respCatalogo, c.vendibles) : [];
    const nombres = perdidas.map((l) => { const a = ag.find((x) => x.id === l.id); return a ? '"' + a.nombre + '"' : ''; }).filter((x) => x !== '');
    avisoPerdidas = nombres.length ? vdFrase(nombres.length === 1 ? 'e.perdidaUna' : 'e.perdidaVarias', { NOMBRES: nombres.join(', ') }) : vdFrase('e.perdidaSinNombre');
  }
  // REGLA ÚNICA (la dueña, undécima ronda del #1142): con el pedido VACÍO ni el texto ni las MARCAS del modelo deciden nada. Se ignoran su texto, su `entrega`, su `quiereHablar` (el pedido real de una persona lo decide `vxQuiereHablar`, por código, en «Decidir turno») y toda línea cuya pieza el CÓDIGO no encuentra nombrada en el texto del cliente (sin «No pude agregar», sin contar insistencia, sin ventana). Un texto vacío del modelo NO es un error con el pedido vacío. Con un pedido en curso todo sigue como siempre. `porCodigo`: la línea la propone el CÓDIGO (el toque de una fila `pro:`), no el modelo: no se filtra por lo que el cliente nombró.
  const vacioInicial = antes.length === 0 && !(p && p.porCodigo === true);
  if (!vacioInicial && !vxSinRespaldo(c) && (typeof j0.texto !== 'string' || j0.texto.trim() === '')) return vxDerivar(c, 'modelo_caido');
  // La línea del modelo vale si la pieza está NOMBRADA en el texto del cliente o si el CÓDIGO la ofreció en el turno inmediato anterior y el cliente asiente (G1). La cantidad vale solo si el texto del CLIENTE la trae; si no, 1.
  let preguntaCual = false;
  let ofrecidasPorTolerancia = [], cualDeLas = false, elegida = '';   // `cualDeLas`: el código pregunta cuál de las VARIAS ofrecidas, con la lista y sus precios; el texto del modelo de ese turno no sale (22/12/2026)
  let j = typeof j0.texto === 'string' ? Object.assign({}, j0, { texto: vxSinAnulacionAfirmada(tmLimpiar(j0.texto)) }) : j0;   // los detectores leen el texto ya limpio de entidades (B5)
  // «Quitar la frase, sin pase» (botón de Andres, 21/12/2026): con el método libre, la promesa del modelo sobre el costo o el plazo del ENVÍO se quita y el turno sigue (`vxSinPromesasDeEnvio`);
  // toda otra promesa sigue como en main (pase con aviso y botón). Con un pedido en curso, si el cliente pide el QR, el texto del modelo no sale y responde el código (resumen y «Confirmar pedido»).
  // Si no queda nada: con un pedido en curso el mensaje lo pone el código; con el pedido vacío el texto queda entero y pasa con recepción, como en main.
  if (vxMetodoLibre(c) && typeof j.texto === 'string' && vxPrometeGestion(j.texto) && !vxModeloNoSabe(j.texto, p.textoCliente)) {
    const r = antes.length > 0 && /\bqr\b/.test(vcNorm(p.textoCliente)) ? { ok: true, texto: '' } : vxSinPromesasDeEnvio(j.texto);
    if (r.ok && (r.texto !== '' || antes.length > 0)) j = Object.assign({}, j, { texto: r.texto });
  }
  const textoDelModelo = typeof j.texto === 'string' ? j.texto : '';   // n.º 7: con el pedido vacío el texto se lee aparte (`vxTextoLibre`), nunca para decidir el pedido
  if (vacioInicial) {
    const nom = vxCz.nombradas(p.textoCliente, c.vendibles);
    const nombradas = new Set(nom.ids);
    // La oferta del turno inmediato anterior caduca a los 30 min, con la hora del MENSAJE del cliente.
    const mensajeMs = Number(c.t && c.t.mensajeMs) || c.ahora;
    const ofertaVigente = !(f.ultimoMensajeMs > 0 && mensajeMs - f.ultimoMensajeMs > VX_CADUCA_SIN_AVANCE_MS);
    const ofrecidos = ofertaVigente ? (Array.isArray(f.ofrecidos) ? f.ofrecidos : []).filter((id) => c.vendibles.some((v) => v.id === id)) : [];   const sinEleccion = f.ofrecidosSinEleccion === true && ofrecidos.length > 1; elegida = ofrecidos.length > 1 && !vxEsConsulta(p.textoCliente) && !vxCz.rechaza(p.textoCliente) ? vxCz.unicaNombradaEntre(p.textoCliente, c.vendibles, ofrecidos) : ''; if (elegida === '' && ofertaVigente && !vxEsConsulta(p.textoCliente) && !vxCz.rechaza(p.textoCliente)) elegida = vxCz.unicaEnContexto(p.textoCliente, c.vendibles, ofrecidos.length === 1 ? ofrecidos : ofrecidos.length > 1 ? [] : vxCz.idsDelTema(c.vendibles, f.tema));   /* 6a y decisión 3 (23/12/2026): con UNA ofrecida, o varios turnos después, «el 130» es la del tema */ const nomElegida = (c.vendibles.find((v) => v.id === elegida) || {}).nombre; if (elegida !== '' && !(vxCz.cantidadDe(p.textoCliente, nomElegida) > 0 || ICX_ORDEN.test(vcNorm(p.textoCliente)) || vxCz.asiente(p.textoCliente) || vxCz.soloLaPieza(p.textoCliente, nomElegida))) elegida = '';   // solo ELIGE un mensaje que no es consulta y trae cantidad, orden de compra, asentimiento o solo la pieza («¿y el 330 qué potencia tiene?» no anota nada: revisión del PR #1417)   // VARIAS ofrecidas por el texto libre o por «¿Cuál te interesa?»: solo anota lo que el CLIENTE nombra (revisión del PR #1415)
    const delModelo = (Array.isArray(j0.lineas) ? j0.lineas : []).filter((l) => l && typeof l === 'object');
    // La línea (y su cantidad) la propone el modelo, como en main; el código solo exige que la pieza esté NOMBRADA u OFRECIDA.
    let lineasValidas = delModelo.filter((l) => nombradas.has(l.id));
    const propuestasOfrecidas = delModelo.filter((l) => ofrecidos.includes(l.id));
    const ordinal = vxCz.ordinalDe(p.textoCliente); if (elegida !== '') lineasValidas = [delModelo.find((l) => l.id === elegida) || { id: elegida, cantidad: vxCz.cantidadDe(p.textoCliente, nomElegida) || 1 }];   // con VARIAS ofrecidas, la respuesta se resuelve PRIMERO entre ellas: «el 130» es el parlante ofrecido, no el refrigerador de 130 litros (prueba real del 22/12/2026, 10:20)
    else if (nom.ambiguas && delModelo.some((l) => nom.candidatas.includes(l.id))) { preguntaCual = true; ofrecidasPorTolerancia = nom.candidatas.slice(0, 4); }
    else if (nombradas.size === 0 && ofrecidos.length > 1 && ordinal >= 0 && ordinal < ofrecidos.length) lineasValidas = [{ id: ofrecidos[ordinal], cantidad: 1 }]; else if (nombradas.size === 0 && ofrecidos.includes(f.ofrecidaNombrada) && vxCz.cantidadSinPieza(p.textoCliente)) lineasValidas = [{ id: f.ofrecidaNombrada, cantidad: vxCz.cantidadDe(p.textoCliente) || 1 }];   // el cliente había preguntado por UNA de las piezas que el modelo ofreció junto con otras: «quiero 1 unidad» es esa (prueba real del 22/12/2026, 10:19)
    else if (nombradas.size === 0 && ofrecidos.length > 1 && (vxCz.cantidadSinPieza(p.textoCliente) || (sinEleccion && (vxCz.asiente(p.textoCliente) || (propuestasOfrecidas.length > 0 && !vxEsConsulta(p.textoCliente)))))) { preguntaCual = true; cualDeLas = true; ofrecidasPorTolerancia = ofrecidos.slice(0, 4); }   // «¿Cuál de las dos?» (prueba real del 22/12/2026, 07:29): con VARIAS ofrecidas y un mensaje que es solo una CANTIDAD («quiero 1 unidad», «dame 2») el modelo no elige por el cliente (elegía el 330); el «sí» con la línea del modelo sigue la decisión de Andres del 28/11 (H1)
    else if (nombradas.size === 0 && ofrecidos.length > 0 && !sinEleccion) {
      if (propuestasOfrecidas.length > 0 && (!vxEsConsulta(p.textoCliente) || ICX_ORDEN.test(vcNorm(p.textoCliente)))) lineasValidas = propuestasOfrecidas;   // el modelo propone UNA (o más) de las ofrecidas: vale, salvo que el cliente solo PREGUNTE (B13, 15/12/2026: «¿realizan envíos?» no agrega la pieza ofrecida)
      else if (vxCz.asiente(p.textoCliente)) {
        // El modelo no propuso línea: el código arma por sí solo SOLO con un asentimiento de la lista cerrada (mensaje ENTERO) y con UNA pieza ofrecida.
        if (ofrecidos.length === 1) lineasValidas = [{ id: ofrecidos[0], cantidad: 1 }];
        else { preguntaCual = true; ofrecidasPorTolerancia = ofrecidos.slice(0, 4); }
      }
    }
    // G3: la marca del modelo vale SOLO si el texto del cliente trae una palabra de rol humano o de contacto (el detector por código puro vale por sí solo, en «Decidir turno»).
    j = { texto: '', lineas: lineasValidas, entrega: {}, facturacion: {}, quiereHablar: j0.quiereHablar === true && vxRolHumano(vcNorm(p.textoCliente)) };
  }
  // Una lista vacía del modelo SIN una orden clara de vaciar el pedido no borra el carrito (el modelo a veces devuelve [] por descuido): se conserva el de la ficha. ¿El cliente pide VACIAR el pedido o quitar una pieza que tiene en el carrito? Sin una orden clara, un `[]` del modelo no borra nada. «cancelar» NO cuenta: en Bolivia es pagar. «ya no quiero la entrega…» cambia el modo, no las piezas.
  const tOrden = vcNorm(p.textoCliente);
  const vaciar = qaPideVaciar(tOrden, antes.map((l) => { const v = c.vendibles.find((x) => x.id === l.id); return v ? vcNorm(v.nombre) : ''; }), false, p.textoCliente), ordenVaciar = vaciar !== '';   // B3a (15/12/2026): la regla es la pieza común (`pedido-con-qr-abierto.js`); 'forzar' («anula mi pedido») vacía aunque el modelo repita el pedido. Con el QR abierto, anular el pedido entero no llega aquí: «Decidir turno» lo pasa a una persona (`qaAnulaConQr`)
  // Si el modelo repite una pieza que ya estaba SIN su detalle (la nota del cliente), el detalle se conserva: repetir el carrito no borra la nota ni cuenta como un cambio del pedido.
  const conDetalle = (ls) => ls.map((l) => { const a = antes.find((x) => x.id === l.id && x.detalle); return !l.detalle && a ? Object.assign({}, l, { detalle: a.detalle }) : l; });
  const propuestasModelo = vaciar === 'forzar' && !vxQrAbierto(c) ? [] : (Array.isArray(j.lineas) && !(j.lineas.length === 0 && antes.length > 0 && !ordenVaciar) ? conDetalle(vcLineas(ddDetallesDichos(j.lineas, p.textoCliente, c.vendibles, antes, kxRecientes(f.hist, c.ahora, f.ultimoMs)), c.vendibles).lineas) : antes);   // lo que el modelo escriba en `detalle` pasa antes por `detalle-del-modelo.js`
  // F3-A: el pedido no cambia sin una SEÑAL del cliente. Una línea que YA estaba solo se quita si el texto del cliente nombra alguna pieza del pedido (buscador tolerante) o pide vaciar o cancelar; si el modelo devuelve un subconjunto sin esa señal, las líneas se conservan.
  const pedido = vxCz.ajenas(p.textoCliente, c.vendibles).resto;   // sin lo que pide de una marca que no se vende (`marcasAjenas`)
  // La señal es ESTRUCTURAL: basta con que el texto nombre CUALQUIER pieza del pedido (la que se queda o la que se va: «solo quiero el televisor», «deja solo los parlantes») o pida vaciar/quitar (`ordenVaciar`). Sin nombrar ninguna («¿dónde están ubicados?», «ok, gracias») se conservan.
  const nombraAlguna = antes.some((l) => (vxCz.puntuar(pedido, c.vendibles.filter((x) => x.id === l.id)) || []).length > 0);
  // 29/11/2026: un pedido de QUITAR sin nombrar la pieza («quita el último», «saca uno», «bórralo») también es señal: se le cree al modelo como en main (regresión de F3-A). Expresión lineal, anclada a palabra.
  const pideQuitar = /\b(?:quit(?:a|ar|e|en|ame|alo|ala|ale)|sac(?:a|ar|ame|alo|ala)|saqu(?:e|en)|elimin(?:a|ar|e|alo|ala)|borr(?:a|ar|e|alo|ala)|retir(?:a|ar|e|alo|ala))\b/.test(tOrden);
  const sinSenal = Array.isArray(j.lineas) && !ordenVaciar && !nombraAlguna && !pideQuitar ? antes.filter((l) => !propuestasModelo.some((x) => x.id === l.id)) : [];
  // Con líneas conservadas, el pedido sigue en SU orden (el de la ficha); lo que el modelo ajusta o agrega entra encima.
  const propuestas = sinSenal.length ? vcLineas([...new Map([...antes.map((l) => [l.id, { id: l.id, cantidad: l.cantidad, detalle: l.detalle || '' }]), ...propuestasModelo.map((l) => [l.id, l])]).values()], c.vendibles).lineas : propuestasModelo;
  let fijada = c.recorte ? Object.assign({}, c.recorte.fijada, { lineas: propuestas }) : elegida !== '' ? { lineas: propuestas, ambiguo: false, texto: '' } : vxCz.fijarPieza(p.textoCliente, antes, propuestas, c.vendibles, !!(c.base && c.base.tratamiento === 'usted'));   // la pieza elegida ENTRE LAS OFRECIDAS no se vuelve a preguntar contra todo el catálogo
  // El mensaje del sitio trae los códigos: esas líneas entran tal cual (con su cantidad) y el texto lo arma el código.
  const delSitio = vxNs.lineasDelSitio(p.textoCliente, c.vendibles);
  // F1: el armado que el cliente arma AHORA no es el del QR que ya se emitió (un carrito del sitio sobre un pedido ya confirmado, marca `ficha.aparte` en los turnos siguientes). El pedido viejo NO se toca: ni se cancela su cobro, ni se cambian sus líneas, ni se reusa su pedidoId o su `qrCarrito` (el cotejo sigue contra el pedido al que el comprobante pertenece). El armado nuevo vuelve a pedir confirmación; nunca QR directo.
  const pedidoAparte = f.qrCarrito.length > 0 && (delSitio.length > 0 || f.aparte === true);
  // Un carrito pegado del sitio no es una conversación: la marca `quiereHablar` del modelo vale SOLO si el CÓDIGO halla una palabra de rol humano en lo que escribió el cliente (`p.textoCliente` ya va sin la nota). Misma regla que con el pedido vacío.
  if (delSitio.length && j.quiereHablar === true && !vxRolHumano(vcNorm(p.textoCliente))) j = Object.assign({}, j, { quiereHablar: false });
  if (delSitio.length) {
    // F1 (Andres, 29/11/2026: «pedido nuevo, el viejo sigue»): el carrito pegado del sitio ARMA el pedido del chat SOLO con sus líneas; nunca se suma a las de la ficha (igual que el webhook del carrito, `vxResolverCarrito`).
    const mapa = new Map();
    for (const l of delSitio) mapa.set(l.id, { id: l.id, cantidad: l.cantidad, detalle: l.detalle || '' });
    fijada = { lineas: vcLineas([...mapa.values()], c.vendibles).lineas, ambiguo: false, texto: '', delSitio: true };
  }
  // Una orden clara de agregar entra por código aunque el modelo solo pregunte.
  const ordenadas = fijada.delSitio === true ? [] : vxCz.agregarPorOrden(p.textoCliente, c.vendibles).filter((l) => !fijada.lineas.some((x) => x.id === l.id));
  if (ordenadas.length) {
    const mapa = new Map(fijada.lineas.map((l) => [l.id, { id: l.id, cantidad: l.cantidad, detalle: l.detalle || '' }]));
    for (const l of ordenadas) mapa.set(l.id, l);
    fijada = Object.assign({}, fijada, { lineas: vcLineas([...mapa.values()], c.vendibles).lineas, ordenada: true });
  }
  const lineas = fijada.lineas;
  // M3.4 (PR-3): con el carrito vacío, al NOMBRAR un modelo sin verbo de compra ni cantidad, el pedido NO se escribe: sale «¿Quieres hacer el pedido de X?» con sus botones, una vez por conversación (`ppAplica`). El carrito pegado del sitio y «quiero 2 …» siguen directo; el «sí» a una oferta no es un modelo nombrado.
  const nombrado = vacioInicial && lineas.length === 1 && fijada.delSitio !== true && fijada.ordenada !== true && vxCz.nombradas(p.textoCliente, c.vendibles).ids[0] === lineas[0].id;
  if (nombrado && ppAplica(f.carrito, lineas, p.textoCliente, f.pasoPedido === true)) {
    const vp = c.vendibles.find((x) => x.id === lineas[0].id);
    return { aviso: null, tipo: 'modelo', texto: ppPregunta(vp.nombre, vcMonto(vp.precioCentavos, vp.moneda), c.base && c.base.tratamiento === 'usted'), lineas: [], nota: '', entrega: vxEntregaDeFicha(f.entrega), cierre: false, cambio: false, cancelarCobro: false, aparte: false, resumen: '', pide: [], sinModelo: true, pasoPedido: { id: vp.id, area: String(vp.area || '') }, patch: { pasoPedido: true } };
  } const recortes = c.recorte || lineas.length === 0 ? [] : pedRecortes({ crudas: delSitio.length ? delSitio : (Array.isArray(j.lineas) ? j.lineas : []).filter((l) => !ordenadas.some((o) => l && o.id === l.id)).concat(ordenadas), ficha: delSitio.length ? [] : f.carrito, texto: delSitio.length ? '' : pedido, lineas: delSitio.length ? lineas : lineas.filter((l) => !(fijada.intactas || []).includes(l.id)), vendibles: c.vendibles, maxCantidad: vxTopesDelCarrito().maxCantidad, norm: vcNorm, previa: delSitio.length ? null : f }); if (recortes.length) return Object.assign(vxResolverModelo(Object.assign({}, c, { recorte: { fijada: fijada }, plan: Object.assign({}, p, { porCodigo: true }), modeloResp: { candidates: [{ content: { parts: [{ text: JSON.stringify({ texto: vdFrase('e.anotado'), lineas: lineas.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle || '' })), entrega: j.entrega || {} }) }] } }] } })), { recortes: recortes, sinModelo: true });   // Pidió más unidades de las que se pueden anotar (pieza común `pedRecortes`, 30/12/2026): el turno se resuelve otra vez con las líneas YA recortadas, sin el texto del modelo (podría afirmar la cantidad pedida) y sin cerrar el pedido; `vxResolver` suma la frase, el botón y el aviso.
  // El ESTADO GUARDADO decide qué pidió el asistente en su último mensaje (séptima ronda): la ficha trae `pide`, que escribió el CÓDIGO al armar la pregunta; nunca se deduce del texto del modelo («Listo, ya tengo su nombre» no es una pregunta). ¿Está pidiendo la entrega (hay piezas y falta el modo, con los botones a la vista)? Lo dice la ficha también. Una ficha VIVA del diseño anterior puede traer un `pide` que ya no corresponde al estado (p. ej. «ciudad» con el departamento sin elegir): solo vale lo que el estado de la entrega pide AHORA.
  const pideAhora = vxPideDeEntrega(f.entrega, c.mercado);
  const pideAntes = (Array.isArray(f.pide) ? f.pide : []).filter((d) => pideAhora.includes(d));
  const estadoEntrega = { esperaNombre: pideAntes.includes('nombre'), esperaCiudad: pideAntes.includes('ciudad'), esperaDocumento: pideAntes.includes('documento'), esperaCelular: pideAntes.includes('celular'), esperaDepartamento: pideAntes.includes('departamento'), esperaProvincia: pideAntes.includes('provincia'), esperaDireccion: pideAntes.includes('direccion'), esperaAclaracion: pideAntes.includes('aclaracion'), modoPedido: f.carrito.length > 0 && vxEntregaDeFicha(f.entrega).modo === '', mercado: c.mercado, vendibles: c.vendibles, lugares: vdDato('catalogoExterno').lugaresDeEnvio[c.mercado] || [] };
  const comp = vxEntregaDeTurno(j.entrega, f.entrega, p.textoCliente, c.modos, estadoEntrega);
  const entrega = vxMezclarEntrega(etBaseDeEntrega(comp, pedidoAparte && delSitio.length > 0 ? Object.assign(vxEntregaDeFicha(f.entrega), { modo: '' }) : f.entrega, vdDato('entregaPorPasos').pasos), comp.entrega, c.modos);   // F1: el pedido nuevo conserva nombre, documento y ciudad pero NO el modo del anterior (igual que el webhook del carrito)
  // El «pagar» escrito (y el cierre guardado) solo CIERRAN si el pedido YA estaba completo antes de este turno y este turno no lo cambia: si se completa ahora, el cliente ve primero el resumen con «Confirmar pedido» y «Corregir datos».
  const completoAntes = f.carrito.length > 0 && vxEntregaCompleta(f.entrega, c.mercado) && vcMismoCarrito(antes, lineas) && JSON.stringify(vxEntregaDeFicha(f.entrega)) === JSON.stringify(entrega);
  // DECISIÓN DE ANDRES (26/11/2026, ronda 11): tras capturar un dato de TEXTO LIBRE (nombre, documento, ciudad, aclaración) NUNCA hay QR directo: sale el resumen con «Confirmar pedido» y «Corregir datos», y el QR sale al tocar el botón (o con «confirmo»/«pagar» y el pedido ya completo).
  // El único QR sin botón es el del turno del carrito con la entrega YA completa (`vxResolverCarrito`, `cierreCarrito`): ahí no se captura ningún texto. No hay lista de palabras ni texto «consumido» que defender.
  const cierre = c.recorte || (pedidoAparte && delSitio.length > 0) ? false : c.cierreCarrito === true || (completoAntes && vxQuierePagar(vcNorm(p.textoCliente), p.textoCliente)) || (cfEsConfirmacion(c.t && c.t.seleccionId, vxLineasParaHuella(f.carrito, c.vendibles), vxEntregaDeFicha(f.entrega), f.pedidos) && f.carrito.length > 0 && vxEntregaCompleta(f.entrega, c.mercado) && vxCarritoVigente(f.carrito, c.vendibles));   // el botón «Confirmar pedido» es la orden de cierre SOLO con el pedido que ya estaba listo (el de un mensaje viejo no cierra uno nuevo) (módulo común Pedidos)
  // `f.cierre` (un «pagar» dicho en un turno anterior) NO abre un cobro: el QR sale solo en el turno en que se confirma (el botón, o «confirmo/pagar» con el pedido ya completo), nunca ante un «hola» de una ficha con `cierre: true`.
  // Con el pedido LISTO (piezas, entrega completa y orden de pagar) lo decide el código: un «quiereHablar» del modelo (p. ej. «el envío lo cotiza la tienda») no lo desvía; el pedido se anota y la tienda recibe el aviso.
  const listo = lineas.length > 0 && vxEntregaCompleta(entrega, c.mercado) && cierre;
  // Si ESTE turno el código reconoció la elección del modo de entrega o el nombre (o el pedido está listo), el «quiereHablar» del modelo no lo desvía: elegir el recojo o el envío, o dar el nombre, no es pedir una persona.
  // Lo demás (garantía, costo del envío, una pieza que no existe…) sí deriva aunque haya pedido en curso. Entonces el texto del turno lo arma `vxTextoDeEstado`, nunca la redacción del modelo («lo verá una persona del equipo»).
  const ignoraQuiereHablar = j.quiereHablar === true && (listo || (lineas.length > 0 && comp.reconocido === true) || (vaciar === 'forzar' && !vxQrAbierto(c)));
  // Al derivar NO se pierden los datos ya capturados (el cliente no los repite): el pedido y la entrega se guardan igual (`guardaPedido`).
  // Con el pedido VACÍO la marca `quiereHablar` del modelo ya viene ignorada (ver arriba): el pedido real de una persona lo decide `vxQuiereHablar`.
  if (j.quiereHablar === true && !ignoraQuiereHablar) return Object.assign(vxDerivar(c, 'quiere_hablar'), { guardaPedido: true, lineas: lineas, entrega: entrega, nota: lineas.length === 0 ? '' : (typeof f.nota === 'string' ? f.nota : '') });
  const cambio = !vcMismoCarrito(antes, lineas);
  // Un número de otro país se atiende como Bolivia y se avisa UNA vez a la tienda (1 mensaje por caso): el aviso sale si aún no se le avisó de este teléfono.
  const avisoPais = c.t && c.t.fueraDePais === true && f.avisoPaisMs === 0 ? vxAvisoConsulta(c, 'otro_pais') : null;
  // La nota del cliente (una por pedido): la del mensaje pegado de este turno o la que ya estaba en la ficha; con el pedido vacío no hay nota.
  const notaDelSitio = delSitio.length ? vxNs.notaDelSitio(typeof p.textoNota === 'string' && p.textoNota !== '' ? p.textoNota : p.textoCliente) : '';
  const nota = lineas.length === 0 ? '' : (delSitio.length ? notaDelSitio : (typeof f.nota === 'string' ? f.nota : ''));   // F1: con un carrito del sitio la nota es la de ESE carrito (o ninguna), nunca la del pedido anterior
  const base = { lineas: lineas, nota: nota, entrega: entrega, cierre: cierre, cambio: cambio, aviso: avisoPais, cancelarCobro: false, aparte: pedidoAparte };
  // Un QR abierto cuyo pedido ya no es el del cliente: SE CIERRA el cobro (aunque no diga «pagar») para que no pague un carrito viejo.
  const qrViejo = pedConNombres(f.qrCarrito, c.vendibles);
  const abierto = c.cobro.modo === 'real' && (c.cobro.pendiente || f.qrHastaMs > c.ahora) && !pedidoAparte;
  const cambioConQr = abierto && !vcMismoCarrito(qrViejo, lineas);
  // Un cambio de MODO o de DATOS de entrega con el QR abierto es un cambio de piezas: el QR abierto es del pedido anterior. Se cierra el cobro con el mismo mecanismo (`cancelarCobro` + `qrAnulado`) y se vuelve al paso que corresponde con el texto del CÓDIGO.
  const entregaCambiaConQr = abierto && !cambioConQr && JSON.stringify(c.entregaAntes || vxEntregaDeFicha(f.entrega)) !== JSON.stringify(entrega);   // `entregaAntes`: el carrito nuevo de la página arma la ficha con la entrega NUEVA; se compara con la ORIGINAL
  if ((cambioConQr || entregaCambiaConQr) && ((f.comprobanteMs > 0 && c.ahora - f.comprobanteMs <= CR_VENTANA_MS) || (f.avisoNoCuadraMs > 0 && c.ahora - f.avisoNoCuadraMs <= CR_VENTANA_MS))) return Object.assign(base, vxDerivar(c, 'pago_y_anula'), { guardaPedido: false });   // corrección 5 de Silvana: con comprobante enviado o en revisión NO se anula el cobro: pasa con recepción (aviso + botón) y el pedido y el QR quedan intactos
  if ((cambioConQr || entregaCambiaConQr) && c.cancelo === false) return Object.assign(base, { tipo: 'derivar', motivo: 'no_cancelo', aviso: null, cancelarCobro: true });
  const completa = vxEntregaCompleta(entrega, c.mercado);
  if (entregaCambiaConQr && lineas.length > 0) {
    // Ni un QR nuevo ni texto del modelo: la pregunta fija del paso que falta o el resumen con «Confirmar pedido» (el cobro anterior ya está cerrado: `abierto` = false para el botón).
    const conBotonN = cfSeOfrece(lineas.length, completa, false);
    const textoN = vxTextoDeEstado(lineas, entrega, false, c, conBotonN) + (conBotonN || !vxEsRetiro(entrega.modo) ? '' : vxTi.retiroEn(c));
    return Object.assign(base, { tipo: 'modelo', texto: textoN, sinRedaccion: false, sinPieza: false, sinModelo: true, resumen: conBotonN ? vcResumen(lineas) : '', confirmable: conBotonN, botonesEntrega: vxOfreceBotonesDeEntrega(lineas.length, entrega, c.mercado, c.modos, false), pide: conBotonN ? [] : vxPideDeEntrega(entrega, c.mercado), cancelarCobro: true, qrAnulado: true, cierre: false, patch: { qrHastaMs: 0, qrCarrito: [] } });
  }
  const conBoton = cfSeOfrece(lineas.length, completa, abierto);   // el mensaje del turno lleva «Confirmar pedido» solo si el QR todavía no está abierto
  if (lineas.length > 0 && completa && !c.recorte && (cierre || cambioConQr)) {
    const total = vcTotalCentavos(lineas);
    const monto = total === null || total <= 0 ? null : cbTotalValido(total / 100);
    if (monto === null) return Object.assign(vxDerivar(c, 'monto_invalido'), { lineas: lineas, entrega: entrega, cierre: cierre });
    // Argentina: el cobro por alias lo hace un servidor que aún no existe (B4b). Hasta entonces el pedido queda anotado y el pago lo coordina recepción (aviso + botón); nunca se emite un QR de Bolivia a un cliente de Argentina.
    if (c.mercado !== 'BO' || c.cobro.modo !== 'real' || (c.cobro.qrVencido === true && !(abierto && !cambioConQr))) {   // QR bancario vencido: igual que sin QR; con un cobro abierto del MISMO pedido sigue su camino
      // Sin QR de cobro real: el pedido queda anotado y lo coordina recepción (aviso + botón). El aviso lo manda «Armar avisos» con «sin comprobante aún».
      return Object.assign(base, { tipo: 'pedido_sin_cobro', mercado: c.mercado === 'BO' ? 'BO' : 'AR', pedidoId: vxIdPedido(c.ahora, f.pedidos + 1, c.from), total: total, resumen: vcResumen(lineas), cierre: false, cancelarCobro: cambioConQr, aviso: { tipo: 'pedido', clave: 'pedido', lineas: lineas, total: total, entrega: entrega, cotejo: vdFrase('e.cotejoSinComprobante'), repetido: false, nota: vxNs.limpiarNota(nota, 500) }, patch: Object.assign({ carrito: [], nota: '', entrega: vxEntregaBase(), cierre: false, qrCarrito: [], mostrados: [], pedidoCatalogo: '' }, cambioConQr ? { qrHastaMs: 0 } : {}) });
    }
    if (abierto && !cambioConQr) return Object.assign(base, { tipo: 'qr_pendiente', total: total });
    return Object.assign(base, {
      tipo: 'qr', total: total, monto: monto, pedidoId: vxIdPedido(c.ahora, f.pedidos + 1, c.from), qrUrl: c.cobro.qrUrl, resumen: vcResumen(lineas), cambioDePedido: cambioConQr,
      cancelarCobro: cambioConQr, cierre: false,
      // K2: el pedido del checkout web que este pedido de WhatsApp reemplaza (el servidor lo marca `reemplazado`: la consola no muestra dos pedidos por una compra).
      reemplaza: f.pedidoCatalogo,
    });
  }
  // El pedido cambió con un QR abierto pero todavía no se puede emitir otro (falta la entrega o se vació el carrito): se cierra el cobro y se avisa que el QR anterior quedó anulado.
  if (cambioConQr) {
    let texto0 = vxTextoLibreHabilitado(c) ? vxRedaccionAmpliada(j.texto, p.textoCliente, c) : vxRedaccion(j.texto, p.textoCliente, c.vendibles, c.enlace !== undefined && c.enlace !== '', vxTopeEmojis(c.base));   // n.º 8 solo para los teléfonos de prueba (botón de Andres, 18/12/2026); a los demás, la redacción de main
    const sinRed = texto0 === '';
    if (sinRed) texto0 = vxTextoDeEstado(lineas, entrega, cierre, c, conBoton);
    return Object.assign(base, { tipo: 'modelo', texto: texto0, sinRedaccion: sinRed, resumen: lineas.length ? vcResumen(lineas) : '', cancelarCobro: true, qrAnulado: true, patch: { qrHastaMs: 0, qrCarrito: [] } });
  }
  // Conversación: el texto del modelo, revisado; si no pasa, el fijo. El resumen del pedido (calculado por el código) acompaña cada cambio.
  // Si el código quitó una línea que el modelo propuso, su texto («agregué…») ya no es cierto: el texto lo arma el código (las opciones o el estado del pedido).
  const sitioConPreciosDistintos = fijada.delSitio === true && vxNs.montosDifieren(p.textoCliente, c.vendibles) === true;
  // DECISIÓN DE ANDRES (26/11/2026): en los pasos de DATOS de la entrega (departamento, provincia, ciudad, dirección y aclaración, nombre y documento, nombre del retiro) y en el RESUMEN con «Confirmar pedido», el mensaje lo escribe SOLO EL CÓDIGO (la pregunta fija del paso o el resumen); el texto del modelo no se envía. Excepción solo para PREGUNTAS del cliente (botón de Andres, 21/12/2026, «Responde y vuelve a pedir»): ver «vxRespuestaEnElCierre» más abajo; el dato que el cliente DA sigue sin texto del modelo.
  // Se decide por ESTADO (qué falta de la entrega, o si el pedido está listo), nunca por palabras. Fuera de esos pasos el modelo conversa como siempre. La red `vxPideDatoProhibido` queda como secundaria fuera de la entrega.
  const pendientes = lineas.length > 0 && !abierto && !conBoton ? vxPideDeEntrega(entrega, c.mercado) : [];
  const enEntrega = lineas.length > 0 && !abierto && (conBoton || pendientes.length > 0);
  // Lo que el modelo AFIRMA haber agregado se compara con lo que el CÓDIGO agregó (por hecho, no por lista de verbos):
  //  - `entro`: en este turno entró al pedido una pieza nueva o subió una cantidad;
  //  - `propuestaInvalida`: el modelo mandó algo que no es una pieza vendible (id inventado, alterado, numérico o una línea basura).
  // Una afirmación de «agregué…» sin que el pedido haya cambiado, o sobre una propuesta inválida, no sale: sale el texto del código. «No pude agregar esa pieza» se dice SOLO si en el turno no entró ninguna pieza (B-1).
  const entro = lineas.some((l) => { const a = antes.find((x) => x.id === l.id); return !a || l.cantidad > a.cantidad; });
  const propuestaInvalida = Array.isArray(j.lineas) && j.lineas.some((l) => !l || typeof l !== 'object' || typeof l.id !== 'string' || !c.vendibles.some((v) => v.id === l.id));
  // I-1 por HECHO (tercera revisión del #1142): con el pedido SIN cambios en el turno, el texto del modelo no sale si (a) el modelo propuso líneas que el código no agregó, o (c) alguna oración da algo por agregado o en poder del cliente («te lo dejé», «va el X», «cuenta con», «Listo, …»).
  // Nombrar una pieza del catálogo vivo NO bloquea por sí solo («¿tienen billeteras?» → «Tenemos Billetera de cuero a Bs 450»). Las consultas de PROCEDIMIENTO («¿cómo hago un pedido?») conservan su explicación (solo se bloquea el pasado: «ya te lo guardé»).
  const propuestaNoAgregada = Array.isArray(j.lineas) && j.lineas.some((l) => {
    if (!l || typeof l !== 'object') return true;
    const cant = Number.isFinite(l.cantidad) ? l.cantidad : 1;
    if (cant <= 0) return false;
    const fin = lineas.find((x) => x.id === l.id);
    return !fin || fin.cantidad < cant;
  });
  // El texto REVISADO del modelo (el único que pasa por las reglas de I-1 e I-4: los textos fijos del código nunca se reemplazan).
  // Con el pedido VACÍO y sin cambios el TEXTO del modelo no se lee para decidir NADA (undécima ronda del #1142): ni lo redacta ni lo revisa ninguna regla que mire `j.texto` (R59, afirmaciones, promesas…). La salida y el parche de la ficha son los mismos para cualquier texto del modelo.
  const vacioSinCambio = lineas.length === 0 && antes.length === 0; let textoLibre0 = ''; const metodo = vxMetodoLibre(c);   // `metodo` (dato `textoLibreParaTodos`, 19/12/2026): encendido, NINGUNA otra rama descarta o recorta el texto de Haiku, solo la lista cerrada de `vxRedaccionLibre`; `textoLibre0` lo lee la salida limpia de G // `textoLibre0`: el texto del modelo que salió por el n.º 7 (`d.textoLibre`, lo lee la salida limpia de G)
  const textoModelo0 = vacioSinCambio ? '' : vxTextoLibreHabilitado(c) ? vxRedaccionAmpliada(j.texto, p.textoCliente, c) : vxRedaccion(j.texto, p.textoCliente, c.vendibles, c.enlace !== undefined && c.enlace !== '', vxTopeEmojis(c.base));   // n.º 8 solo para los teléfonos de prueba (botón de Andres, 18/12/2026); a los demás, la redacción de main
  // Lo que el modelo dice que no sabe o no puede responder pasa con recepción (aviso + botón, sin abrir la ventana de 2 h; antes que «no figura»). Con el pedido vacío el texto del modelo no se lee (regla de arriba); con un cambio del pedido o en un paso de datos manda el código.
  const libreDeVentana = !(f.derivadoMs > 0 && c.ahora - f.derivadoMs >= 0 && c.ahora - f.derivadoMs < VX_VENTANA_TRAS_DERIVAR_MS);
  if ((!vacioSinCambio || vxSinRespaldo(c)) && !cambio && fijada.texto === '' && !(vxSinRespaldo(c) && fijada.delSitio === true) && (!enEntrega || comp.consulta === true) && (vxSinRespaldo(c) || libreDeVentana && (vxModeloNoSabe(j.texto, p.textoCliente) || (!abierto || metodo && vxEsConsulta(p.textoCliente) && !qaHablaDelPago(tOrden) && !vxPreguntaProcedimiento(p.textoCliente)) && (vxTextoLibreHabilitado(c) ? vxPrometeGestion(j.texto) : pdPromesaDiferida(tmLimpiar(String(j.texto || ''))).hay)))) return Object.assign(vxDerivar(c, 'no_sabe'), { guardaPedido: true, lineas: lineas, nota: nota, entrega: entrega, cierre: cierre, sinVentana: true, textoUtil: vxPrometeGestion(j.texto) ? vxUtilSinGestion(j.texto, p.textoCliente, c, false) : '' });   // compuerta 2 del #1371: la promesa de gestión pasa con recepción (`texto-libre-del-modelo.js`)
  // F-A (#1151): con pedido en curso, el texto del modelo que niega una existencia se descarta; sin cambio del pedido en el turno responde el código («no figura» + categorías + botón) y el pedido no se toca; con cambio, sale el estado del pedido.
  const modeloNiega = lineas.length > 0 && textoModelo0 !== '' && vxNiegaExistencia(textoModelo0) && vxNiegaLoQueHay(textoModelo0, c);   // n.º 9 también con un pedido en curso («Silvana prevalece», orden de Andres del 18/12/2026; reemplaza F-A del #1151): solo se descarta negar lo que el catálogo vivo SÍ tiene
  const textoModelo = modeloNiega ? '' : textoModelo0;
  if (modeloNiega && !cambio) return { aviso: null, tipo: 'catalogo', vista: 'sin_pieza', cats: [], faltan: vxIcx.faltanDe(p.textoCliente, c.vendibles), continuar: false };
  // I-1: con el pedido vacío y sin cambios el texto del modelo NO sale nunca; lo responde el código (coincidencias, pregunta fija, categorías o procedimiento).
  const bloqueaVacio = vacioSinCambio;
  // Estándar 6.1: una pregunta por un medio de pago que el comercio no tiene cargado («¿aceptan efectivo?», «¿se puede pagar con tarjeta?») no la contesta el modelo ni «Aún no tengo claro»: pasa con recepción (aviso + botón).
  const medioPago = vxPreguntaMedioPago(p.textoCliente, c);
  const procedimiento = vxPreguntaProcedimiento(p.textoCliente) || medioPago === 'cargado';
  const pasaPorMedio = !metodo && medioPago === 'otro' && !cambio && fijada.texto === '' && (!enEntrega || comp.consulta === true) && libreDeVentana;
  if (pasaPorMedio) return Object.assign(vxDerivar(c, 'quiere_hablar'), { lineas: lineas, entrega: entrega, cierre: cierre, sinVentana: true });   // avisa igual, pero no abre la ventana de 2 h (Andres, 28/11/2026)
  const afirmaDeMas = bloqueaVacio || !!c.recorte || (sinSenal.length > 0 && !cambio) || typeof j.texto === 'string' && ((propuestaInvalida && /\b(?:agreg\w+|anad\w+|sume|sumamos|incluy\w+|anote|anotamos|puse|pusimos|inclui|separe\w*|reserv\w+|apart\w+|quedo en|esta en (?:tu|su) (?:pedido|carrito)|tienes? en (?:tu|su) (?:pedido|carrito))\b/.test(vcNorm(j.texto))) || (!entro && (vxAfirmaAgregado(j.texto, procedimiento) || (!procedimiento && vxMencionaPedidoSinHecho(j.texto, antes, c.vendibles)))) || (!cambio && (propuestaNoAgregada || vxDaPorHecho(j.texto))));
  let texto = (afirmaDeMas || enEntrega || ignoraQuiereHablar || comp.modoRechazado === true || comp.contradice === true || fijada.delSitio === true || fijada.ordenada === true || (fijada.quitada === true && fijada.texto === '')) ? (fijada.texto !== '' && !ignoraQuiereHablar && comp.modoRechazado !== true && comp.contradice !== true && fijada.delSitio !== true && fijada.ordenada !== true ? fijada.texto : vxTextoDeEstado(lineas, entrega, cierre, c, conBoton)) : (fijada.texto !== '' ? fijada.texto : textoModelo);   if (typeof p.datoClave === 'string' && p.compuesta !== true && texto !== '' && texto === textoModelo && !qdContesta(p.datoClave, texto)) texto = lineas.length ? vxTextoDeEstado(lineas, entrega, cierre, c, conBoton) : '';   // 4a (23/12/2026): si el modelo no contestó la consulta, salen el dato fijo y el paso del código, nunca dos respuestas pegadas
  // Un texto FIJO del código en la ruta sin pieza: si es el mismo que ya se envió, es un bucle y la segunda vez pasa con recepción (aviso + botón).
  const trasDerivar = f.derivadoMs > 0 && c.ahora - f.derivadoMs >= 0 && c.ahora - f.derivadoMs < VX_VENTANA_TRAS_DERIVAR_MS && !cambio && !(f.comprobanteMs > 0 && c.ahora - f.comprobanteMs <= CR_VENTANA_MS);
  const previo = vxSinAvancePrevio(f, Number(c.t && c.t.mensajeMs) || c.ahora);   // los contadores de la ficha, vencidos a los 30 min entre mensajes del cliente
  let fallos = 0;      // turnos seguidos con el MISMO fallo real («No pude agregar esa pieza…»): contador de la ficha
  let sinAvance = 0;   // turnos seguidos con la pregunta fija (ver la válvula más abajo)
  let remite = false;   // la oración de coincidencias dijo «Hay más piezas relacionadas…»: «Armar mensajes» la completa con la lista de categorías y, la primera vez, el botón
  let listaCats = false; // el 2.º mensaje vago seguido: «Armar mensajes» responde con la LISTA de categorías y el botón «Ver catálogo» (D-A)
  if (afirmaDeMas && fijada.texto === '' && !entro && lineas.length === 0) {
    // Pedido vacío y nada entró: primero lo que SÍ coincide con lo que pidió el cliente (un id inventado no tapa «Billetera de cuero»); si nada coincide, se dice que esa pieza no se pudo agregar y se pregunta cuál quiere (no se niega el catálogo).
    // Sin una propuesta inválida (el modelo solo usó un verbo distinto), el texto queda vacío y sigue la ruta de abajo (coincidencias o la pregunta fija, sin negar el catálogo; el botón «Ver catálogo» lo agrega «Armar mensajes», B2).
    if (propuestaInvalida) {
      const coincidencias = vxCz.textoDeCoincidencias(p.textoCliente, c.vendibles, 1, !!(c.base && c.base.tratamiento === 'usted'));
      texto = coincidencias !== '' ? coincidencias : vdFrase('e.noPudeAgregar') + '\n\n' + vdFrase((c.base && c.base.tratamiento === 'usted') ? 'e.cualModeloUsted' : 'e.cualModeloTu');
      // FALLO REAL (no una pregunta ni un saludo): el mismo fallo en dos turnos seguidos pasa con recepción, decidido por el CONTADOR de la ficha (`fallos`), no por comparar textos.
      if (coincidencias === '') {
        // La insistencia REAL sobre algo que el flujo no resuelve sí es «quiere hablar»: pasa con recepción y abre la ventana de 2 h, como siempre.
        if (previo.fallos >= VX_FALLOS_PARA_RECEPCION - 1) return Object.assign(vxDerivar(c, 'quiere_hablar'), { lineas: lineas, entrega: entrega, cierre: cierre });
        fallos = 1;
      }
    } else texto = '';
  } else if (afirmaDeMas && fijada.texto === '' && !entro && propuestaInvalida) texto = vdFrase('e.noPudeAgregar') + '\n\n' + texto;
  if (vacioSinCambio && !cualDeLas && fijada.texto === '' && fijada.delSitio !== true && fijada.ordenada !== true && (metodo || (!preguntaCual && !procedimiento && libreDeVentana && !rxSoloCortesia(p.textoCliente, vcNorm))) && vxTextoLibreHabilitado(c)) { if (vxPrometeGestion(textoDelModelo)) return Object.assign(vxDerivar(c, 'no_sabe'), { lineas: lineas, entrega: entrega, cierre: cierre, sinVentana: true, textoUtil: vxUtilSinGestion(textoDelModelo, p.textoCliente, c, true, j0.lineas) }); const libre = vxTextoLibre(textoDelModelo, p.textoCliente, c, j0.lineas); if (libre !== '' && (typeof p.datoClave !== 'string' || p.compuesta === true || qdContesta(p.datoClave, libre))) { texto = libre; textoLibre0 = libre; } }   // n.º 7 (Silvana, botón de Andres 17/12/2026): con el pedido VACÍO y sin cambio sale el texto del modelo si pasa la redacción, las redes de `vxSeguro` y no inventa piezas ni precios. No vale en la ventana tras derivar (R58), ante un pedido de procedimiento (lo dice el código), con «¿cuál de ellas?», cuando el código ya tiene su respuesta (`fijada.texto`) ni ante un saludo o una cortesía sin pregunta («hola», «ok, gracias», «?»): ahí siguen el saludo del comercio, la pregunta fija y su válvula.
  // Revisión de la ronda 11: en el turno que VACÍA el pedido respondiendo a un paso de datos (nombre, ciudad…: «Ana Pérez, ya no quiero nada»), el texto es FIJO del código; con el pedido vacío `enEntrega` ya no vale y salía el texto del modelo.
  if (ordenVaciar && antes.length > 0 && lineas.length === 0) {
    // El turno que VACÍA el pedido: texto fijo del código («Quité … de su pedido.») seguido de LA MISMA pregunta fija de siempre (`vxPreguntaFija`), en el trato del comercio, y el contador en cero.
    texto = qaTextoVaciado(antes.map((l) => { const v = c.vendibles.find((x) => x.id === l.id); return v ? v.nombre : ''; }), !!(c.base && c.base.tratamiento === 'usted')) + '\n\n' + vxIcx.preguntaFija(c);
    sinAvance = 0;
  }
  // Negar una pieza que el catálogo sí tiene («solo disponemos de la de 9 kg» cuando hay de 9, 15 y 17 kg): el texto lo arma el código con las piezas que coinciden.
  if (texto !== '' && textoLibre0 === '' && /\b(solo|unicamente)\s+(disponemos|tenemos|contamos|hay|ofrecemos)\b/.test(vcNorm(texto))) { const coinc = vxCz.textoDeCoincidencias(p.textoCliente, c.vendibles, 1, !!(c.base && c.base.tratamiento === 'usted')); if (coinc !== '') texto = coinc; }
  // El mensaje pegado del sitio con montos DISTINTOS a los del catálogo vivo: se cobra siempre el vivo y se avisa en el mismo mensaje (el resumen trae el total real).
  if (sitioConPreciosDistintos) texto = (mcAvisoDeMoneda(mcMonedaDelTexto(p.textoCliente), c.mercado, ceMercadoDePrefijo(c.from), !!(c.base && c.base.tratamiento === 'usted')) || vdTextoFijo('preciosDistintos')) + ' ' + texto;   // B18: con los montos en OTRA moneda, la frase de la moneda
  // B2: lo que el mensaje del sitio decía y no entró («… y N productos más», una pieza sin precio) se dice en el mismo mensaje.
  if (fijada.delSitio === true) { const avisoSitio = vxAvisoDelSitio(p.textoCliente, c.vendibles, !!(c.base && c.base.tratamiento === 'usted'), p.textoNota); if (avisoSitio !== '') texto = (texto !== '' ? texto + '\n\n' : '') + avisoSitio; const libreNota = typeof p.notaCarrito === 'string' && p.notaCarrito !== '' && vxTextoLibreHabilitado(c) ? vxRedaccionAmpliada(j0.texto, p.notaCarrito, c) : ''; if (libreNota !== '') texto = libreNota + (texto !== '' ? '\n\n' + texto : ''); }   // n.º 2 (carrito pegado del sitio con «Nota:»): el modelo la contesta primero (su texto, revisado); el pedido lo sigue armando el código
  // F1: un carrito del sitio sobre un pedido ya confirmado es un pedido NUEVO: el mismo mensaje lo dice y nombra el monto del anterior, que sigue pendiente de pago.
  if (fijada.delSitio === true && pedidoAparte) texto = vxAvisoPedidoAparte(f, c.vendibles) + (texto !== '' ? '\n\n' + texto : ''); else if (fijada.delSitio === true && antes.length > 0 && !vcMismoCarrito(antes, lineas)) texto = qaTextoReemplazo(pedConNombres(antes, c.vendibles).map((l) => l.nombre), !!(c.base && c.base.tratamiento === 'usted')) + (texto !== '' ? '\n\n' + texto : '');   // B8b (Andres, 15/12/2026): el carrito del sitio REEMPLAZA el armado y el mismo mensaje lo dice (cambia la aserción G7 del 29/11)
  // R59: el modelo afirmó «precios actualizados» (u otra constancia que el sistema no respalda): `vxRedaccion` descartó su texto; sale el fijo que sí se cumple (los precios se leen del catálogo en cada turno).
  if (texto === '' && !vacioSinCambio && typeof j.texto === 'string' && dvAfirmaPrecios(j.texto, vcNorm)) texto = vdTextoFijo('preciosVivos');
  // R58 / I-4 «Solo escribe el código»: en la ventana tras derivar y sin cambio del pedido el texto del modelo NO sale nunca; con el pedido vacío tampoco sale ninguna otra respuesta del catálogo (coincidencias, «No pude agregar…»): solo lo que el código ya contesta (`fijada.texto`) o el texto fijo.
  // Con piezas en el pedido, el texto de estado del código (`vxTextoDeEstado`) sigue siendo del código y sale.
  if (trasDerivar && texto !== '' && !(metodo && textoLibre0 !== '') && (texto === textoModelo || (lineas.length === 0 && texto !== fijada.texto))) { texto = vxTextoTrasDerivar(c); fallos = 0; }
  // El asistente PIDE lo que falta con palabras que el estado reconoce en el turno siguiente: si el modelo no mencionó el nombre (o la ciudad) que falta, el código lo agrega.
  if (texto !== '' && !enEntrega && pendientes.length > 0 && pendientes.some((k) => !vxPidioDato(texto, k))) texto = texto + '\n\n' + vxPreguntaDelPaso(entrega, c.mercado, undefined, !!(c.base && c.base.tratamiento === 'usted'));
  // B2: un texto del modelo que niega el catálogo no sale (con el pedido vacío): sale la ruta sin pieza.
  if (texto !== '' && !lineas.length && textoLibre0 === '' && vxNiegaCatalogo(texto)) texto = '';
  // «Responde y vuelve a pedir» (botón de Andres, 21/12/2026): una PREGUNTA (`comp.consulta`, que el código no contestó: `fijada.texto === ''`) en un paso de datos o en el resumen (`enEntrega`, sin QR abierto) lleva primero la respuesta del modelo y, en el MISMO mensaje, el paso de siempre (0 mensajes más). No si el turno cambió el pedido, ni si el código rechaza o corrige algo; con el resumen la suma cabe en 200 para que «Armar mensajes» no la recorte. Va aquí (y no antes) para que las reglas de arriba que reescriben `texto` no se lleven el paso.
  if (enEntrega && comp.consulta === true && fijada.texto === '' && !cambio && !ignoraQuiereHablar && comp.modoRechazado !== true && comp.contradice !== true) { const resp = vxRespuestaEnElCierre(j.texto, p.textoCliente, c, (conBoton ? 200 : 1000) - texto.length - 2); if (resp !== '') texto = resp + '\n\n' + texto; }  const conPendiente = conBoton && !cambio && !p.porCodigo && fijada.texto === '' && !ignoraQuiereHablar && comp.modoRechazado !== true && comp.contradice !== true && !propuestaInvalida && !propuestaNoAgregada && JSON.stringify(vxEntregaDeFicha(entrega)) === JSON.stringify(vxEntregaDeFicha(f.entrega)) ? vxRespuestaConPendiente(metodo ? vxRedaccionLibre(vxSinOraciones(String(j.texto || ''), vxAfirmaPagoRecibido), p.textoCliente, c) : textoModelo, p.textoCliente, c) : ''; if (conPendiente !== '') texto = conPendiente;
  const sinRedaccion = texto === '';
  let sinPieza = false;
  if (sinRedaccion && !lineas.length) {
    // Sin piezas y sin texto del modelo: NUNCA el «cuéntame más» genérico. Las piezas que coinciden con lo que pidió (con sus precios) o la pregunta fija del código.
    // I-4: en la ventana tras derivar, ni coincidencias ni la pregunta fija (invitan a comprar): el texto fijo. I-1: si preguntó cómo se compra o se paga, el procedimiento fijo del código.
    const coinc = trasDerivar || procedimiento ? '' : vxCz.textoDeCoincidencias(p.textoCliente, c.vendibles, 1, !!(c.base && c.base.tratamiento === 'usted'));
    const pideCatalogo = !trasDerivar && !procedimiento && coinc === '' && vxIcx.pideCatalogo(p.textoCliente);
    if (trasDerivar) texto = vxTextoTrasDerivar(c);
    else if (procedimiento) texto = vxTextoProcedimiento(c);
    else if (preguntaCual) texto = (cualDeLas ? vxCz.textoCualDeLas(ofrecidasPorTolerancia, c.vendibles, !!(c.base && c.base.tratamiento === 'usted')) : '') || vxCz.preguntaCual(c);
    else if (coinc !== '') { texto = coinc; const sel = vxCz.seleccion(p.textoCliente, c.vendibles); remite = sel.todas.length > Math.min(sel.p.length, 4); }
    else if (pideCatalogo) texto = vxIcx.textoCategorias(c);
    else { texto = vxIcx.preguntaFija(c); listaCats = previo.sinAvance === 1 && vxSinContador(f) === false; }
    sinPieza = coinc === '' && !trasDerivar && !procedimiento && !pideCatalogo && !preguntaCual;
    // LA VÁLVULA POR ESTADO (ver `vxSinAvancePrevio`): la pregunta fija y las categorías son el flujo haciendo su trabajo y NUNCA derivan por sí solas, pero un cliente que no avanza no queda en «¿Qué producto busca?» sin fin.
    // El saludo vago cuenta como 1.º: 1.º pregunta fija, 2.º categorías (nunca deriva), 3.º recepción (`sin_avance`, sin ventana de 2 h). Las coincidencias y el pedido del catálogo son avance (reinician); tras un comprobante cotejado el contador no corre.
    // «¿Cuál de ellas?» repetida cuenta como mensaje vago: un segundo «sí» ahí repite la pregunta y suma al contador (el 3.º seguido pasa con recepción).
    if ((sinPieza || preguntaCual) && !vxSinContador(f, Number(c.t && c.t.mensajeMs) || c.ahora)) {
      if (previo.sinAvance >= VX_TURNOS_SIN_AVANCE - 1) return Object.assign(vxDerivar(c, 'sin_avance'), { lineas: lineas, entrega: entrega, cierre: cierre });
      sinAvance = previo.sinAvance + 1;
    }
  } else if (sinRedaccion) texto = vxTextoDeEstado(lineas, entrega, cierre, c, conBoton);
  if (abierto && !cambio && libreDeVentana && !procedimiento && vxEsConsulta(p.textoCliente) && !qaHablaDelPago(tOrden) && texto === vxTextoDeEstado(lineas, entrega, cierre, c, conBoton)) return Object.assign(vxDerivar(c, 'no_sabe'), { lineas: lineas, entrega: entrega, cierre: cierre, sinVentana: true });   // B3b (Andres, 15/12/2026): con el QR abierto, una pregunta que solo recibiría el recordatorio pasa con recepción (aviso + botón); el pedido y el QR quedan intactos
  // CB-58 (batería de Silvana, 20/12/2026): el cliente marcó un departamento y escribió la ciudad de OTRO («Potosí, villa imperial» con Santa Cruz elegido): `entregaDeTurno` ya borró el departamento y vuelve la lista (nada se escribe sin su confirmación); el MISMO mensaje dice la contradicción con el texto de Silvana.
  // Se decide aquí con el estado de la ficha (el departamento de antes, que el turno dejó vacío) y la pieza común `destino-unico.js`; la pieza de entrega no cambia.
  const depPrevio = vxEntregaDeFicha(f.entrega).departamento;
  if (texto !== '' && depPrevio !== '' && entrega.departamento === '' && pideAntes.includes('ciudad') && !abierto) {
    const lugaresCd = duLugaresDeLaCiudad(p.textoCliente, vxEp.filasDeLista('departamento').map((x) => [x.id, x.title]));
    if (lugaresCd.length === 1 && lugaresCd[0] !== depPrevio) {
      const restoCd = cbLinea(String(p.textoCliente || '').split(/[,;\n]/).slice(1).map((x) => x.trim()).filter((x) => x !== '').join(', '), 60).split(' ').filter((w) => w !== '').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
      const valoresCd = { ANTES: vxEp.tituloDeId(depPrevio), NUEVO: vxEp.tituloDeId(lugaresCd[0]), ACLARACION: restoCd === '' ? '' : ' (' + restoCd + ')' };
      texto = (c.base && c.base.tratamiento === 'usted' ? vdFrase('entregaContradiceDepartamentoUsted', valoresCd) : vdFrase('entregaContradiceDepartamentoTu', valoresCd)) + '\n\n' + texto;
    }
  }
  // R54: al elegir el RETIRO en este turno, el mismo mensaje trae la dirección de la tienda (dato del comercio; sin dato, nada). Con «Confirmar pedido» la dirección va en el resumen de datos.
  if (texto !== '' && vxEsRetiro(comp.entrega.modo || (f.entrega.modo !== c.ficha.entrega.modo ? entrega.modo : '')) && !conBoton) texto = texto + vxTi.retiroEn(c); if (conBoton && texto !== '' && atPlazo(vcNorm(p.textoCliente))) texto = ctFrase(ctPlantilla(vdDato('frasesSalida'), 'g.plazoDespacho'), { NOMBRE: String(entrega.nombre || '').split(' ')[0], CIUDAD: entrega.ciudad || entrega.provincia || '' }) + '\n\n' + texto; const icx0 = vacioSinCambio && textoLibre0 === '' && !trasDerivar && !procedimiento && !preguntaCual && p.tipo === 'modelo' && p.catalogoSiFalla && typeof p.catalogoSiFalla === 'object' ? p.catalogoSiFalla : null; if (icx0 && Array.isArray(icx0.faltan) && icx0.faltan.length > 0) return { aviso: null, tipo: 'catalogo', vista: icx0.vista, cats: icx0.cats, faltan: icx0.faltan, agotado: typeof icx0.agotado === 'string' ? icx0.agotado : '', continuar: icx0.continuar };   // casos 3 y 4 de Silvana (integrador, 18/12/2026): «¿tienen X?» de algo que no figura va primero al MODELO; si su texto libre no salió, responde el catálogo por código como antes («no figura» + categorías), con la intención que calculó «Decidir turno» (`plan.catalogoSiFalla`)
  // Lo OFRECIDO (el «quiero 1 unidad» siguiente lo toma): con el texto del código, las piezas de «Tenemos…»; con el texto libre del modelo, las piezas que ese texto nombra (hasta cuatro); con dos o más, la cantidad sin pieza o la elección del modelo no anotan ninguna: el código pregunta cuál (22/12/2026) (recorrido de Silvana, 21/12/2026: «quiero 1 unidad» dejaba el pedido vacío).
  return Object.assign(base, { tipo: 'modelo', pendiente: conPendiente !== '' && texto === conPendiente, contestaDato: typeof p.datoClave === 'string' && texto !== '' && (texto === textoModelo || texto === conPendiente || textoLibre0 !== '' && texto.includes(textoLibre0)) && qdContesta(p.datoClave, texto), textoLibre: textoLibre0 !== '' && texto === textoLibre0 && lineas.length === 0, precioDistinto: sitioConPreciosDistintos, texto: avisoPerdidas !== '' && texto !== '' ? avisoPerdidas + '\n\n' + texto : texto, sinRedaccion: sinRedaccion, sinPieza: sinPieza, resumen: (cambio || conBoton || avisoPerdidas !== '') && lineas.length ? vcResumen(lineas) : '', confirmable: conBoton, botonesEntrega: vxOfreceBotonesDeEntrega(lineas.length, entrega, c.mercado, c.modos, abierto), pide: texto !== '' ? pendientes : [], sinAvance: sinAvance, fallos: fallos, listaCategorias: listaCats && sinPieza, remiteCatalogo: remite, ofrecidos: ofrecidasPorTolerancia.length ? ofrecidasPorTolerancia : lineas.length > 0 ? [] : /^Tenemos (?!productos de)/.test(texto) ? vxCz.idsOfrecidos(p.textoCliente, c.vendibles) : textoLibre0 !== '' && texto.includes(textoLibre0) ? vxCz.nombradasCompletas(textoLibre0, c.vendibles) : [], ofrecidaNombrada: ofrecidasPorTolerancia.length === 0 && lineas.length === 0 && textoLibre0 !== '' && texto.includes(textoLibre0) ? vxCz.unicaNombradaEntre(p.textoCliente, c.vendibles, vxCz.nombradasCompletas(textoLibre0, c.vendibles)) : '', ofrecidosSinEleccion: cualDeLas || (ofrecidasPorTolerancia.length === 0 && lineas.length === 0 && !/^Tenemos (?!productos de)/.test(texto) && textoLibre0 !== '' && texto.includes(textoLibre0) && vxCz.nombradasCompletas(textoLibre0, c.vendibles).length > 1) });
}

// -----------------------------------------------------------------------------
// EL CATÁLOGO POR CÓDIGO (B2, 27/11/2026; Estándar 1.1, 1.7, 2.2 a 2.5), desde la pieza común `productos/intencion-de-catalogo-externa.js` (`icx*`, E4 pieza C-2, 16/12/2026) y `coincidencias.js` (`cz*`, C-1). Los sinónimos (tele, refri…) son DATO del comercio (`catalogoExterno.sinonimos`) y las frases (`catalogoCategorias*`, `preguntaFija*`) están en `frases`. `rolHumano` es la de Bermejo (E3a).
// -----------------------------------------------------------------------------
const vxIcx = icxCrear({ norm: (t) => vcNorm(t), frase: (clave, valores) => vdFrase(clave, valores), sinonimos: () => vdDato('catalogoExterno').sinonimos, rolHumano: (n) => vxRolHumano(n), puntuar: (t, v, s) => vxCz.puntuar(t, v, s), agotadoNombrado: (p, a) => vxCz.agotadoNombrado(p, a) });
// El toque de «Agregar» una pieza de una lista (`pro:<id>`): la pieza entra al pedido POR CÓDIGO (una unidad), sin modelo. Una pieza que ya estaba no se duplica: se dice. El texto lo arma el código.
function vxResolverProducto(c) {
  const f = c.ficha;
  const id = c.plan && typeof c.plan.producto === 'string' ? c.plan.producto : '';
  const v = c.vendibles.find((x) => x.id === id);
  const usted = !!(c.base && c.base.tratamiento === 'usted');
  if (!v) return { aviso: null, tipo: 'catalogo', vista: 'toque_viejo', cats: [], faltan: [], continuar: false };
  const antes = vcLineas(f.carrito, c.vendibles).lineas;
  const yaEstaba = antes.some((l) => l.id === id);
  const lineas = yaEstaba ? antes.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle || '' })) : antes.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle || '' })).concat([{ id: id, cantidad: 1, detalle: '' }]);
  const resp = { candidates: [{ content: { parts: [{ text: JSON.stringify({ texto: vdFrase('e.anotado'), lineas: lineas, entrega: {} }) }] } }] };
  const r = vxResolverModelo(Object.assign({}, c, { plan: Object.assign({}, c.plan, { tipo: 'modelo', textoCliente: '', porCodigo: true }), modeloResp: resp }));
  if (r.tipo === 'modelo') {
    const dicho = vdFrase((yaEstaba ? 'e.yaEsta' : 'e.anote') + (usted ? 'Usted' : 'Tu'), { NOMBRE: v.nombre });
    r.texto = dicho + '\n\n' + vxTextoDeEstado(r.lineas, r.entrega, false, c, r.confirmable === true);
    r.sinRedaccion = false; r.sinPieza = false; r.sinModelo = true;
    r.resumen = r.lineas.length ? vcResumen(r.lineas) : '';
    r.pide = r.confirmable === true ? [] : vxPideDeEntrega(r.entrega, c.mercado);
  }
  return r;
}

// La decisión del turno. `c` viene de `vxContexto()` (+ `modeloResp` y `cancelo`, que completa cada nodo). Devuelve { tipo, ... } con `aviso` (o null) y, cuando cambia la ficha, `patch`.
function vxResolver(c) { const r = vxDecidir(c); return Array.isArray(r.recortes) && r.recortes.length ? pedConRecortes(c, r, r.recortes, vxAvisoConsulta(c, 'cantidad'), VX_RECORTES) : r; } function vxDecidir(c) {
  const p = c.plan; if (opPedidoEnCurso(c.ficha) || vxQrAbierto(c)) VX_OFRECE_SIN_PASE = null;   // con un pedido, un QR o un alias en curso, un ofrecimiento de recepción no se retiene ni se recuerda: pasa y avisa. En el turno en que el pedido NACE el texto lo arma el código, sin ofrecimiento
  // Sin catálogo no se improvisa: un turno de conversación sin catálogo legible pasa con un vendedor (aviso + botón). El comprobante se coteja contra el cobro abierto, no contra el catálogo.
  if (p.tipo === 'modelo' && c.catalogo && c.catalogo.ok === false) { const d = vxDerivar(c, 'sin_configuracion'); d.alertaCatalogo = c.catalogo.alerta === true; d.motivoCatalogo = c.catalogo.motivo; return d; }
  if (p.tipo === 'derivar') return p.sinVentana === true ? Object.assign(vxDerivar(c, p.motivo), { sinVentana: true }) : vxDerivar(c, p.motivo);
  if (p.tipo === 'qr_anular') { const bq = { aviso: null, lineas: vcLineas(c.ficha.carrito, c.vendibles).lineas, nota: '', entrega: vxEntregaDeFicha(c.ficha.entrega), cierre: false, cambio: false, cancelarCobro: true }; return c.cancelo === false ? Object.assign(bq, { tipo: 'derivar', motivo: 'no_cancelo', introClave: 'no_cancelo_anular', nota: c.ficha.nota }) : Object.assign(bq, { tipo: 'modelo', lineas: [], entrega: vxEntregaBase(), cambio: true, texto: vdFrase(c.base && c.base.tratamiento === 'usted' ? 'd.qrAnuladoUsted' : 'd.qrAnuladoTu'), sinRedaccion: false, sinPieza: false, sinModelo: true, resumen: '', patch: { qrHastaMs: 0, qrCarrito: [], carrito: [], nota: '', entrega: vxEntregaBase() } }); }   // QR ABIERTO Y «ANULA MI PEDIDO» (botón de Andres 18/12/2026, «Anula el asistente»; plan de «Decidir turno» con `sqSalida`): el CÓDIGO cierra el cobro y vacía el pedido, sin modelo; si el servidor no cerró el cobro (`c.cancelo === false`), pasa con recepción (`no_cancelo`, con su intro propia `no_cancelo_anular`: el cliente NO cambió su pedido, y la nota de la ficha se conserva). El texto (`d.qrAnulado*`) ya dice que el QR quedó cerrado: no se le suma `qrAnulado`.
  if (p.tipo === 'comprobante') return vxResolverComprobante(c);
  if (p.tipo === 'comprobante_alias') return vxResolverComprobanteAlias(c);
  if (p.tipo === 'alias_pedir') return vxResolverAliasPedir(c);
  if (p.tipo === 'modelo') return vxResolverModelo(c);
  // El toque de «Confirmar pedido» con el pedido listo lo decide el CÓDIGO, sin modelo: la respuesta del modelo es la del carrito tal cual está en la ficha y el cierre sale de `cfEsConfirmacion`.
  if (p.tipo === 'carrito') return vxResolverCarrito(c);
  if (p.tipo === 'toque_viejo') return vxResolverToqueViejo(c);
  if (p.tipo === 'producto') return vxResolverProducto(c);
  if (p.tipo === 'entrega_boton') return vxResolverEntregaBoton(c);
  if (p.tipo === 'dato_entrega') return vxResolverDato(c);
  if (p.tipo === 'corregir') return vxResolverCorregir(c);   if (p.tipo === 'pasero' || p.tipo === 'envio_provincia') return atResolverEntrega(c, { qrAbierto: vxQrAbierto, modoDeBoton: vxModoDeBoton, idRetiro: EP_ID_RETIRO, idEnvio: EP_ID_ENVIO, topes: vxTopesDelCarrito, entregaBase: vxEntregaBase, pide: vxPideDeEntrega, toqueViejo: vxResolverToqueViejo, nombres: (ls, v) => pedConNombres(ls, v).map((l) => l.nombre), frase: (k, v) => ctFrase(ctPlantilla(vdDato('frasesSalida'), 'g.' + k + (c.base && c.base.tratamiento === 'usted' ? 'Usted' : 'Tu')), v) });
  if (p.tipo === 'confirmar') return vxResolverModelo(Object.assign({}, c, { modeloResp: { candidates: [{ content: { parts: [{ text: JSON.stringify({ texto: vdFrase('e.revisandoPedido'), lineas: c.ficha.carrito.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle || '' })) }) }] } }] } }));
  if (p.tipo === 'dato') { const r = c.ficha.carrito.length === 0 ? { aviso: null, tipo: 'modelo', lineas: [], nota: '', entrega: vxEntregaDeFicha(c.ficha.entrega), cierre: false, cambio: false, cancelarCobro: false, aparte: false, resumen: '', pide: [] } : vxResolverModelo(Object.assign({}, c, { plan: Object.assign({}, p, { tipo: 'modelo', textoCliente: '', porCodigo: true }), modeloResp: { candidates: [{ content: { parts: [{ text: JSON.stringify({ texto: vdFrase('e.anotado'), lineas: c.ficha.carrito.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle || '' })), entrega: {} }) }] } }] } })); if (r.tipo === 'modelo') Object.assign(r, { texto: r.lineas.length ? vxTextoDeEstado(r.lineas, r.entrega, false, c, r.confirmable === true) : c.ficha.aliasEstado === 'pedido' || c.ficha.aliasEstado === 'abierto' ? vdTextoFijo('pedidoAnotado') : vxIcx.preguntaFija(c), sinModelo: true, sinRedaccion: false, sinPieza: false, listaCategorias: false, remiteCatalogo: false, sinAvance: 0 }); if (r.confirmable === true && vxAsienteConPregunta(p.textoCliente)) Object.assign(r, { texto: '', pendiente: true }); return r; }   // B9 y B15: el dato del comercio lo antepone «Armar mensajes» (`plan.datoTexto`); detrás, el paso pendiente o la pregunta fija (sin modelo, sin contar como mensaje sin avance)
  return Object.assign({ aviso: null }, p);
}
