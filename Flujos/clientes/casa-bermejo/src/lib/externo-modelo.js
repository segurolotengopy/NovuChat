// -----------------------------------------------------------------------------
// AJUSTES DE SILVANA n.º 7, 8 y 9 (botón de Andres, 17/12/2026), sobre la pieza común `venta-digital/redaccion-ampliada.js` (`rx*`).
//   n.º 8: la redacción del modelo admite 1.200 caracteres y 14 líneas (o viñetas), importes en Bs y en ARS (cada uno contra los precios vivos de SU moneda), cifras técnicas
//          (BTU, W, pulgadas, litros, meses, horas…) y los enlaces de la lista blanca: los fijos del comercio y los del turno (grupo, mapa y catálogo, que llegan de la consola). Los topes son DATO (`redaccion['e.ampliada']`).
//   n.º 7: con el pedido VACÍO el texto del modelo SALE si pasa esa redacción, las dos redes de `vxSeguro` (NIEGA_IA y las frases prohibidas del cobro) y no inventa: ni una pieza
//          que no está en el catálogo (id inventado o una cifra de modelo que ninguna pieza tiene), ni un precio (los importes se validan contra el catálogo), ni algo agregado al pedido.
//          Además informa sin preguntar, habla de lo consultado o del catálogo y, si el código tiene coincidencias para lo pedido, nombra alguna (si no, siguen las del código).
//          Con un pedido EN CURSO nada de esto cambia (F-A del #1151: ninguna negación del modelo sale).
//          El candado del pedido NO cambia: con el pedido vacío el modelo sigue sin poder agregar piezas por su cuenta.
//   n.º 9: negar lo que el catálogo vivo NO tiene sale (y el modelo ofrece las alternativas reales); negar lo que SÍ tiene (una pieza o una categoría, con los sinónimos del comercio) es un falso negativo y no sale.
// `c.vendiblesOtraMoneda` (opcional): las piezas con su precio en la OTRA moneda (el catálogo compacto del ajuste n.º 6); sin él, un importe en la otra moneda no se puede respaldar y el texto no sale.
// -----------------------------------------------------------------------------
function vxTopesAmpliados() { const r = vdDato('redaccion'); return rxTopes(r !== null && typeof r === 'object' ? r['e.ampliada'] : undefined); }
function vxPreciosPorMoneda(c) {
  const p = { BOB: [], ARS: [] };
  for (const v of [].concat(Array.isArray(c.vendibles) ? c.vendibles : [], Array.isArray(c.vendiblesOtraMoneda) ? c.vendiblesOtraMoneda : [])) if (v && Number.isSafeInteger(v.precioCentavos) && v.precioCentavos > 0 && (v.moneda === 'BOB' || v.moneda === 'ARS')) p[v.moneda].push(v.precioCentavos);
  return p;
}
function vxEnlacesDelTurno(c, topes) {
  const b = c.base !== null && typeof c.base === 'object' ? c.base : {};
  const grupo = /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+$/.test(String(b.grupoEnlace || '')) ? b.grupoEnlace : '';
  const mapa = utEnlaceDeMapaValido(b.mapaTienda) ? b.mapaTienda : '';
  return rxEnlacesPermitidos(topes.enlaces, [grupo, mapa, typeof c.enlace === 'string' ? c.enlace : '']);
}
// La redacción del modelo (reemplaza a `vxRedaccion` en esta pieza): el mismo orden de siempre (limpiar, ids a nombres, datos que no se piden, pulir y el filtro común, la voz, los detectores y los importes) con los topes ampliados.
function vxRedaccionAmpliada(texto, textoCliente, c) {
  const r = vxRedaccionDelComercio();
  const a = vxTopesAmpliados();
  const crudo = typeof texto === 'string' ? mtNombrarIds(tmLimpiar(texto).trim(), c.vendibles) : '';
  if (crudo === '' || vxPideDatoProhibido(crudo)) return '';
  const enlaces = vxEnlacesDelTurno(c, a);
  const opciones = {
    maximo: a.maximo, permitirMontos: true, sinDatosDePago: true, sinAfirmarCompra: true, sinPromesasDeAviso: true, avisoRespaldado: false,
    quienPromete: ['recepcion', 'el equipo', 'una persona', 'la tienda'], textoDelCliente: textoCliente, prohibidos: [VX_PROHIBIDOS_VOZ], maxOraciones: a.maxOraciones, enlacesPermitidos: enlaces,
  };
  const pulido = cmRedaccionConOpciones(crudo, opciones, { prepararRevision: (x) => x.replace(r.lista.length === 0 ? /(?!)/g : new RegExp('(?:' + r.lista.join('|') + ')s?(?! (?:digital|digitales|movil|moviles|electronica|electronicas|virtual|virtuales)\\b)', 'gi'), 'pieza') });
  if (pulido === '' || rxLineas(pulido) > a.maxLineas) return '';
  // Mencionar un enlace no lo descarta si el enlace va en el texto y es de la lista blanca (el filtro común ya rechazó cualquier otro).
  const conEnlace = (typeof c.enlace === 'string' && c.enlace !== '') || enlaces.some((e) => pulido.indexOf(e) >= 0);
  if (dvRevisar(pulido, { conEnlace: conEnlace, norm: vcNorm }) !== '' || VX_PROHIBIDOS_VOZ.test(vcNorm(pulido))) return '';
  if (!rxMontosValidos(pulido, vxPreciosPorMoneda(c), vcNorm, a)) return '';
  return mtFormatearMontos(mtConPrecios(utLimitarEmojis(pulido, vxTopeEmojis(c.base)), c.vendibles), c.vendibles);
}
// Las piezas con su precio en cada moneda (la del catálogo y, si llega, la otra), para atar cada importe del texto a su pieza.
function vxPiezasConPrecios(c) {
  const otra = Array.isArray(c.vendiblesOtraMoneda) ? c.vendiblesOtraMoneda : [];
  return (Array.isArray(c.vendibles) ? c.vendibles : []).map((v) => {
    const precios = {};
    if (v.moneda === 'BOB' || v.moneda === 'ARS') precios[v.moneda] = v.precioCentavos;
    for (const o of otra) if (o && o.id === v.id && (o.moneda === 'BOB' || o.moneda === 'ARS')) precios[o.moneda] = o.precioCentavos;
    return { nombre: v.nombre, precios: precios };
  });
}
// n.º 9: ¿el texto niega algo que el catálogo vivo SÍ tiene?
function vxNiegaLoQueHay(texto, c) {
  return rxNiegaLoQueHay(texto, c.vendibles, { norm: vcNorm, niega: (n) => vxNiegaExistencia(n), sinonimos: vdDato('catalogoExterno').sinonimos, unidades: vxTopesAmpliados().unidades });
}
// n.º 7: el texto del modelo con el pedido VACÍO y sin cambio, o '' si no puede salir (entonces responde el código, como antes).
function vxTextoLibre(texto, textoCliente, c, propuestas) {
  if (typeof texto !== 'string' || texto.trim() === '') return '';
  // Una línea que no es una pieza vendible es una pieza inventada: su texto no sale.
  if (Array.isArray(propuestas) && propuestas.some((l) => !l || typeof l !== 'object' || typeof l.id !== 'string' || !c.vendibles.some((v) => v.id === l.id))) return '';
  const t = vxRedaccionAmpliada(texto, textoCliente, c);
  if (t === '') return '';
  // Las dos redes de `vxSeguro`: si cayera en cualquiera, `vxSeguro` lo cambiaría por el saludo mínimo; aquí, entonces, responde el código.
  const u = c.base && c.base.tratamiento === 'usted' ? utAUsted(t) : t;
  if (NIEGA_IA_NORMALIZADO.test(vcNorm(u)) || CB_PROHIBIDAS.test(cbCanon(u))) return '';
  if (vxAfirmaAgregado(t, false) || vxDaPorHecho(t) || vxMencionaPedidoSinHecho(t, [], c.vendibles) || vxNiegaCatalogo(t) || vxModeloNoSabe(t, textoCliente)) return '';
  if (rxNumerosSinRespaldo(t, c.vendibles, vcNorm, vxTopesAmpliados(), (n) => vxNiegaExistencia(n))) return '';
  if (vxNiegaExistencia(t) && vxNiegaLoQueHay(t, c)) return '';
  // Lo que el flujo cumple (política del 21/09 y decisión del 28/11): el texto libre informa; no pregunta (una pregunta del modelo invita a una respuesta que el código no
  // atiende, «¿desea que la agregue?»), no da por hecha ninguna acción sobre el pedido, habla de lo que el cliente preguntó o del catálogo y, si el código tiene coincidencias
  // para lo pedido, nombra alguna de ellas, ninguna otra pieza (salvo como alternativa a lo que niega, n.º 9), y dice algo más que sus nombres y precios (si no, salen las del código, en viñetas, con su pregunta).
  if (/[¿?]/.test(t) || rxAfirmaAccion(t, vcNorm) || !rxAnclado(t, textoCliente, c.vendibles, vcNorm)) return '';
  // Cada importe, con la pieza que nombra: un precio verdadero pegado a otra pieza («precios cruzados») tampoco sale.
  if (rxPreciosCruzados(mtNombrarIds(tmLimpiar(texto), c.vendibles), vxPiezasConPrecios(c))) return '';   // sobre lo que ESCRIBIÓ el modelo, antes de que el código complete precios
  const sel = vxCz.seleccion(textoCliente, c.vendibles);
  const coinciden = sel && Array.isArray(sel.todas) ? sel.todas.map((x) => x.v) : [];
  if (coinciden.length > 0 && (!rxNombraAlguna(t, coinciden, vcNorm) || (!vxNiegaExistencia(t) && rxNombraOtras(t, coinciden, c.vendibles, vcNorm)) || !rxAgregaInformacion(t, coinciden, vcNorm))) return '';
  return t;
}

function vxResolverModelo(c) {
  const f = c.ficha;
  const p = c.plan;
  const j0 = cnJsonDeGemini(c.modeloResp);
  if (!j0) return vxDerivar(c, 'modelo_caido');   // un error REAL de la llamada (sin respuesta, JSON inválido)
  const antes = vcLineas(f.carrito, c.vendibles).lineas;
  // F3-A: una línea del pedido que dejó de estar disponible NO se descarta en silencio: el turno dice qué pieza ya no está disponible (con su nombre del catálogo, si lo trae) y el resumen muestra el total nuevo.
  const perdidas = f.carrito.filter((l) => !c.vendibles.some((v) => v.id === l.id));
  let avisoPerdidas = '';
  if (perdidas.length) {
    const ag = c.respCatalogo ? cxAgotados(c.respCatalogo, c.vendibles) : [];
    const nombres = perdidas.map((l) => { const a = ag.find((x) => x.id === l.id); return a ? '"' + a.nombre + '"' : ''; }).filter((x) => x !== '');
    avisoPerdidas = nombres.length ? vdFrase(nombres.length === 1 ? 'e.perdidaUna' : 'e.perdidaVarias', { NOMBRES: nombres.join(', ') }) : vdFrase('e.perdidaSinNombre');
  }
  // REGLA ÚNICA (la dueña, undécima ronda del #1142): con el pedido VACÍO ni el texto ni las MARCAS del modelo deciden nada. Se ignoran su texto, su `entrega`, su `quiereHablar` (el pedido real de una persona lo decide `vxQuiereHablar`, por código, en «Decidir turno») y toda línea cuya pieza el CÓDIGO no encuentra nombrada en el texto del cliente (sin «No pude agregar», sin contar insistencia, sin ventana).
  // Un texto vacío del modelo NO es un error con el pedido vacío. Con un pedido en curso todo sigue como siempre.
  // `porCodigo`: la línea la propone el CÓDIGO (el toque de una fila `pro:`), no el modelo: no se filtra por lo que el cliente nombró.
  const vacioInicial = antes.length === 0 && !(p && p.porCodigo === true);
  if (!vacioInicial && (typeof j0.texto !== 'string' || j0.texto.trim() === '')) return vxDerivar(c, 'modelo_caido');
  // La línea del modelo vale si la pieza está NOMBRADA en el texto del cliente o si el CÓDIGO la ofreció en el turno inmediato anterior y el cliente asiente (G1). La cantidad vale solo si el texto del CLIENTE la trae; si no, 1.
  let preguntaCual = false;
  let ofrecidasPorTolerancia = [];
  let j = typeof j0.texto === 'string' ? Object.assign({}, j0, { texto: tmLimpiar(j0.texto) }) : j0;   // los detectores leen el texto ya limpio de entidades (B5)
  const textoDelModelo = typeof j.texto === 'string' ? j.texto : '';   // n.º 7: con el pedido vacío el texto se lee aparte (`vxTextoLibre`), nunca para decidir el pedido
  if (vacioInicial) {
    const nom = vxCz.nombradas(p.textoCliente, c.vendibles);
    const nombradas = new Set(nom.ids);
    // La oferta del turno inmediato anterior caduca a los 30 min, con la hora del MENSAJE del cliente.
    const mensajeMs = Number(c.t && c.t.mensajeMs) || c.ahora;
    const ofertaVigente = !(f.ultimoMensajeMs > 0 && mensajeMs - f.ultimoMensajeMs > VX_CADUCA_SIN_AVANCE_MS);
    const ofrecidos = ofertaVigente ? (Array.isArray(f.ofrecidos) ? f.ofrecidos : []).filter((id) => c.vendibles.some((v) => v.id === id)) : [];
    const delModelo = (Array.isArray(j0.lineas) ? j0.lineas : []).filter((l) => l && typeof l === 'object');
    // La línea (y su cantidad) la propone el modelo, como en main; el código solo exige que la pieza esté NOMBRADA u OFRECIDA.
    let lineasValidas = delModelo.filter((l) => nombradas.has(l.id));
    const propuestasOfrecidas = delModelo.filter((l) => ofrecidos.includes(l.id));
    const ordinal = vxCz.ordinalDe(p.textoCliente);
    if (nom.ambiguas && delModelo.some((l) => nom.candidatas.includes(l.id))) { preguntaCual = true; ofrecidasPorTolerancia = nom.candidatas.slice(0, 4); }
    else if (nombradas.size === 0 && ofrecidos.length > 1 && ordinal >= 0 && ordinal < ofrecidos.length) lineasValidas = [{ id: ofrecidos[ordinal], cantidad: 1 }];
    else if (nombradas.size === 0 && ofrecidos.length > 0) {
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
  // Una lista vacía del modelo SIN una orden clara de vaciar el pedido no borra el carrito (el modelo a veces devuelve [] por descuido): se conserva el de la ficha.
  // ¿El cliente pide VACIAR el pedido o quitar una pieza que tiene en el carrito? Sin una orden clara, un `[]` del modelo no borra nada. «cancelar» NO cuenta: en Bolivia es pagar. «ya no quiero la entrega…» cambia el modo, no las piezas.
  const tOrden = vcNorm(p.textoCliente);
  const vaciar = qaPideVaciar(tOrden, antes.map((l) => { const v = c.vendibles.find((x) => x.id === l.id); return v ? vcNorm(v.nombre) : ''; }), false), ordenVaciar = vaciar !== '';   // B3a (15/12/2026): la regla es la pieza común (`pedido-con-qr-abierto.js`); 'forzar' («anula mi pedido») vacía aunque el modelo repita el pedido. Con el QR abierto, anular el pedido entero no llega aquí: «Decidir turno» lo pasa a una persona (`qaAnulaConQr`)
  // Si el modelo repite una pieza que ya estaba SIN su detalle (la nota del cliente), el detalle se conserva: repetir el carrito no borra la nota ni cuenta como un cambio del pedido.
  const conDetalle = (ls) => ls.map((l) => { const a = antes.find((x) => x.id === l.id && x.detalle); return !l.detalle && a ? Object.assign({}, l, { detalle: a.detalle }) : l; });
  const propuestasModelo = vaciar === 'forzar' && !vxQrAbierto(c) ? [] : (Array.isArray(j.lineas) && !(j.lineas.length === 0 && antes.length > 0 && !ordenVaciar) ? conDetalle(vcLineas(j.lineas, c.vendibles).lineas) : antes);
  // F3-A: el pedido no cambia sin una SEÑAL del cliente. Una línea que YA estaba solo se quita si el texto del cliente nombra alguna pieza del pedido (buscador tolerante) o pide vaciar o cancelar; si el modelo devuelve un subconjunto sin esa señal, las líneas se conservan.
  const nombraLinea = (id) => { const v = c.vendibles.find((x) => x.id === id); return !!v && (vxCz.puntuar(p.textoCliente, [v]) || []).length > 0; };
  // La señal es ESTRUCTURAL: basta con que el texto nombre CUALQUIER pieza del pedido (la que se queda o la que se va: «solo quiero el televisor», «deja solo los parlantes») o pida vaciar/quitar (`ordenVaciar`). Sin nombrar ninguna («¿dónde están ubicados?», «ok, gracias») se conservan.
  const nombraAlguna = antes.some((l) => nombraLinea(l.id));
  // 29/11/2026: un pedido de QUITAR sin nombrar la pieza («quita el último», «saca uno», «bórralo») también es señal: se le cree al modelo como en main (regresión de F3-A). Expresión lineal, anclada a palabra.
  const pideQuitar = /\b(?:quit(?:a|ar|e|en|ame|alo|ala|ale)|sac(?:a|ar|ame|alo|ala)|saqu(?:e|en)|elimin(?:a|ar|e|alo|ala)|borr(?:a|ar|e|alo|ala)|retir(?:a|ar|e|alo|ala))\b/.test(tOrden);
  const sinSenal = Array.isArray(j.lineas) && !ordenVaciar && !nombraAlguna && !pideQuitar ? antes.filter((l) => !propuestasModelo.some((x) => x.id === l.id)) : [];
  // Con líneas conservadas, el pedido sigue en SU orden (el de la ficha); lo que el modelo ajusta o agrega entra encima.
  const propuestas = sinSenal.length ? vcLineas([...new Map([...antes.map((l) => [l.id, { id: l.id, cantidad: l.cantidad, detalle: l.detalle || '' }]), ...propuestasModelo.map((l) => [l.id, l])]).values()], c.vendibles).lineas : propuestasModelo;
  let fijada = vxCz.fijarPieza(p.textoCliente, antes, propuestas, c.vendibles);
  // El mensaje del sitio trae los códigos: esas líneas entran tal cual (con su cantidad) y el texto lo arma el código.
  const delSitio = vxNs.lineasDelSitio(p.textoCliente, c.vendibles);
  // F1: el armado que el cliente arma AHORA no es el del QR que ya se emitió (un carrito del sitio sobre un pedido ya confirmado, marca `ficha.aparte` en los turnos siguientes). El pedido viejo NO se toca: ni se cancela su cobro, ni se cambian sus líneas,
  // ni se reusa su pedidoId o su `qrCarrito` (el cotejo sigue contra el pedido al que el comprobante pertenece). El armado nuevo vuelve a pedir confirmación; nunca QR directo.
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
  }
  // El ESTADO GUARDADO decide qué pidió el asistente en su último mensaje (séptima ronda): la ficha trae `pide`, que escribió el CÓDIGO al armar la pregunta; nunca se deduce del texto del modelo
  // («Listo, ya tengo su nombre» no es una pregunta). ¿Está pidiendo la entrega (hay piezas y falta el modo, con los botones a la vista)? Lo dice la ficha también.
  // Una ficha VIVA del diseño anterior puede traer un `pide` que ya no corresponde al estado (p. ej. «ciudad» con el departamento sin elegir): solo vale lo que el estado de la entrega pide AHORA.
  const pideAhora = vxPideDeEntrega(f.entrega, c.mercado);
  const pideAntes = (Array.isArray(f.pide) ? f.pide : []).filter((d) => pideAhora.includes(d));
  const estadoEntrega = { esperaNombre: pideAntes.includes('nombre'), esperaCiudad: pideAntes.includes('ciudad'), esperaDocumento: pideAntes.includes('documento'), esperaCelular: pideAntes.includes('celular'), esperaDepartamento: pideAntes.includes('departamento'), esperaProvincia: pideAntes.includes('provincia'), esperaDireccion: pideAntes.includes('direccion'), esperaAclaracion: pideAntes.includes('aclaracion'), modoPedido: f.carrito.length > 0 && vxEntregaDeFicha(f.entrega).modo === '', mercado: c.mercado, vendibles: c.vendibles };
  const comp = vxEntregaDeTurno(j.entrega, f.entrega, p.textoCliente, c.modos, estadoEntrega);
  const entrega = vxMezclarEntrega(pedidoAparte && delSitio.length > 0 ? Object.assign(vxEntregaDeFicha(f.entrega), { modo: '' }) : f.entrega, comp.entrega, c.modos);   // F1: el pedido nuevo conserva nombre, documento y ciudad pero NO el modo del anterior (igual que el webhook del carrito)
  // El «pagar» escrito (y el cierre guardado) solo CIERRAN si el pedido YA estaba completo antes de este turno y este turno no lo cambia: si se completa ahora, el cliente ve primero el resumen con «Confirmar pedido» y «Corregir datos».
  const completoAntes = f.carrito.length > 0 && vxEntregaCompleta(f.entrega, c.mercado) && vcMismoCarrito(antes, lineas) && JSON.stringify(vxEntregaDeFicha(f.entrega)) === JSON.stringify(entrega);
  // DECISIÓN DE ANDRES (26/11/2026, ronda 11): tras capturar un dato de TEXTO LIBRE (nombre, documento, ciudad, aclaración) NUNCA hay QR directo: sale el resumen con «Confirmar pedido» y «Corregir datos», y el QR sale al tocar el botón (o con «confirmo»/«pagar» y el pedido ya completo).
  // El único QR sin botón es el del turno del carrito con la entrega YA completa (`vxResolverCarrito`, `cierreCarrito`): ahí no se captura ningún texto. No hay lista de palabras ni texto «consumido» que defender.
  const cierre = (pedidoAparte && delSitio.length > 0) ? false : c.cierreCarrito === true || (completoAntes && vxQuierePagar(vcNorm(p.textoCliente), p.textoCliente)) || (cfEsConfirmacion(c.t && c.t.seleccionId, vxLineasParaHuella(f.carrito, c.vendibles), vxEntregaDeFicha(f.entrega), f.pedidos) && f.carrito.length > 0 && vxEntregaCompleta(f.entrega, c.mercado) && vxCarritoVigente(f.carrito, c.vendibles));   // el botón «Confirmar pedido» es la orden de cierre SOLO con el pedido que ya estaba listo (el de un mensaje viejo no cierra uno nuevo) (módulo común Pedidos)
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
  if ((cambioConQr || entregaCambiaConQr) && c.cancelo === false) return Object.assign(base, { tipo: 'derivar', motivo: 'no_cancelo', aviso: null, cancelarCobro: true });
  const completa = vxEntregaCompleta(entrega, c.mercado);
  if (entregaCambiaConQr && lineas.length > 0) {
    // Ni un QR nuevo ni texto del modelo: la pregunta fija del paso que falta o el resumen con «Confirmar pedido» (el cobro anterior ya está cerrado: `abierto` = false para el botón).
    const conBotonN = cfSeOfrece(lineas.length, completa, false);
    const textoN = vxTextoDeEstado(lineas, entrega, false, c, conBotonN) + (conBotonN || !vxEsRetiro(entrega.modo) ? '' : vxTi.retiroEn(c));
    return Object.assign(base, { tipo: 'modelo', texto: textoN, sinRedaccion: false, sinPieza: false, sinModelo: true, resumen: conBotonN ? vcResumen(lineas) : '', confirmable: conBotonN, botonesEntrega: vxOfreceBotonesDeEntrega(lineas.length, entrega, c.mercado, c.modos, false), pide: conBotonN ? [] : vxPideDeEntrega(entrega, c.mercado), cancelarCobro: true, qrAnulado: true, cierre: false, patch: { qrHastaMs: 0, qrCarrito: [] } });
  }
  const conBoton = cfSeOfrece(lineas.length, completa, abierto);   // el mensaje del turno lleva «Confirmar pedido» solo si el QR todavía no está abierto
  if (lineas.length > 0 && completa && (cierre || cambioConQr)) {
    const total = vcTotalCentavos(lineas);
    const monto = total === null || total <= 0 ? null : cbTotalValido(total / 100);
    if (monto === null) return Object.assign(vxDerivar(c, 'monto_invalido'), { lineas: lineas, entrega: entrega, cierre: cierre });
    // Argentina: el cobro por alias lo hace un servidor que aún no existe (B4b). Hasta entonces el pedido queda anotado y el pago lo coordina recepción (aviso + botón); nunca se emite un QR de Bolivia a un cliente de Argentina.
    if (c.mercado !== 'BO' || c.cobro.modo !== 'real') {
      // Sin QR de cobro real: el pedido queda anotado y lo coordina recepción (aviso + botón). El aviso lo manda «Armar avisos» con «sin comprobante aún».
      return Object.assign(base, { tipo: 'pedido_sin_cobro', mercado: c.mercado === 'BO' ? 'BO' : 'AR', pedidoId: vxIdPedido(c.ahora, f.pedidos + 1, c.from), total: total, resumen: vcResumen(lineas), cierre: false, aviso: { tipo: 'pedido', clave: 'pedido', lineas: lineas, total: total, entrega: entrega, cotejo: vdFrase('e.cotejoSinComprobante'), repetido: false, nota: vxNs.limpiarNota(nota, 500) }, patch: { carrito: [], nota: '', entrega: vxEntregaBase(), cierre: false, qrCarrito: [], mostrados: [], pedidoCatalogo: '' } });
    }
    if (abierto && !cambioConQr) return Object.assign(base, { tipo: 'qr_pendiente', total: total });
    return Object.assign(base, {
      tipo: 'qr', total: total, monto: monto, pedidoId: vxIdPedido(c.ahora, f.pedidos + 1, c.from), mediaId: c.cobro.mediaId, resumen: vcResumen(lineas), cambioDePedido: cambioConQr,
      cancelarCobro: cambioConQr, cierre: false,
      // K2: el pedido del checkout web que este pedido de WhatsApp reemplaza (el servidor lo marca `reemplazado`: la consola no muestra dos pedidos por una compra).
      reemplaza: f.pedidoCatalogo,
    });
  }
  // El pedido cambió con un QR abierto pero todavía no se puede emitir otro (falta la entrega o se vació el carrito): se cierra el cobro y se avisa que el QR anterior quedó anulado.
  if (cambioConQr) {
    let texto0 = vxRedaccionAmpliada(j.texto, p.textoCliente, c);   // n.º 8
    const sinRed = texto0 === '';
    if (sinRed) texto0 = vxTextoDeEstado(lineas, entrega, cierre, c, conBoton);
    return Object.assign(base, { tipo: 'modelo', texto: texto0, sinRedaccion: sinRed, resumen: lineas.length ? vcResumen(lineas) : '', cancelarCobro: true, qrAnulado: true, patch: { qrHastaMs: 0, qrCarrito: [] } });
  }
  // Conversación: el texto del modelo, revisado; si no pasa, el fijo. El resumen del pedido (calculado por el código) acompaña cada cambio.
  // Si el código quitó una línea que el modelo propuso, su texto («agregué…») ya no es cierto: el texto lo arma el código (las opciones o el estado del pedido).
  const sitioConPreciosDistintos = fijada.delSitio === true && vxNs.montosDifieren(p.textoCliente, c.vendibles) === true;
  // DECISIÓN DE ANDRES (26/11/2026): en los pasos de DATOS de la entrega (departamento, provincia, ciudad, dirección y aclaración, nombre y documento, nombre del retiro) y en el RESUMEN con «Confirmar pedido», el mensaje lo escribe SOLO EL CÓDIGO (la pregunta fija del paso o el resumen); el texto del modelo no se envía.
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
  const vacioSinCambio = lineas.length === 0 && antes.length === 0;
  const textoModelo0 = vacioSinCambio ? '' : vxRedaccionAmpliada(j.texto, p.textoCliente, c);   // n.º 8
  // Lo que el modelo dice que no sabe o no puede responder pasa con recepción (aviso + botón, sin abrir la ventana de 2 h; antes que «no figura»). Con el pedido vacío el texto del modelo no se lee (regla de arriba); con un cambio del pedido o en un paso de datos manda el código.
  const libreDeVentana = !(f.derivadoMs > 0 && c.ahora - f.derivadoMs >= 0 && c.ahora - f.derivadoMs < VX_VENTANA_TRAS_DERIVAR_MS);
  if (!vacioSinCambio && !cambio && fijada.texto === '' && (!enEntrega || comp.consulta === true) && libreDeVentana && vxModeloNoSabe(j.texto, p.textoCliente)) return Object.assign(vxDerivar(c, 'no_sabe'), { lineas: lineas, entrega: entrega, cierre: cierre, sinVentana: true });
  // F-A (#1151): con pedido en curso, el texto del modelo que niega una existencia se descarta; sin cambio del pedido en el turno responde el código («no figura» + categorías + botón) y el pedido no se toca; con cambio, sale el estado del pedido.
  // n.º 9 (Silvana, botón de Andres 17/12/2026): solo se descarta la negación de algo que el catálogo vivo SÍ tiene; negar lo que no está sale (con las alternativas que ofrezca el modelo).
  const modeloNiega = lineas.length > 0 && textoModelo0 !== '' && vxNiegaExistencia(textoModelo0);   // F-A (#1151): con un pedido en curso ninguna negación del modelo sale; el n.º 9 rige con el pedido vacío (`vxTextoLibre`)
  const textoModelo = modeloNiega ? '' : textoModelo0;
  if (modeloNiega && !cambio) return { aviso: null, tipo: 'catalogo', vista: 'sin_pieza', cats: [], faltan: vxIcx.faltanDe(p.textoCliente, c.vendibles), continuar: false };
  // I-1: con el pedido vacío y sin cambios el texto del modelo NO sale nunca; lo responde el código (coincidencias, pregunta fija, categorías o procedimiento).
  const bloqueaVacio = vacioSinCambio;
  // Estándar 6.1: una pregunta por un medio de pago que el comercio no tiene cargado («¿aceptan efectivo?», «¿se puede pagar con tarjeta?») no la contesta el modelo ni «Aún no tengo claro»: pasa con recepción (aviso + botón).
  const medioPago = vxPreguntaMedioPago(p.textoCliente, c);
  const procedimiento = vxPreguntaProcedimiento(p.textoCliente) || medioPago === 'cargado';
  const pasaPorMedio = medioPago === 'otro' && !cambio && fijada.texto === '' && (!enEntrega || comp.consulta === true) && libreDeVentana;
  if (pasaPorMedio) return Object.assign(vxDerivar(c, 'quiere_hablar'), { lineas: lineas, entrega: entrega, cierre: cierre, sinVentana: true });   // avisa igual, pero no abre la ventana de 2 h (Andres, 28/11/2026)
  const afirmaDeMas = bloqueaVacio || (sinSenal.length > 0 && !cambio) || typeof j.texto === 'string' && ((propuestaInvalida && /\b(?:agreg\w+|anad\w+|sume|sumamos|incluy\w+|anote|anotamos|puse|pusimos|inclui|separe\w*|reserv\w+|apart\w+|quedo en|esta en (?:tu|su) (?:pedido|carrito)|tienes? en (?:tu|su) (?:pedido|carrito))\b/.test(vcNorm(j.texto))) || (!entro && (vxAfirmaAgregado(j.texto, procedimiento) || (!procedimiento && vxMencionaPedidoSinHecho(j.texto, antes, c.vendibles)))) || (!cambio && (propuestaNoAgregada || vxDaPorHecho(j.texto))));
  let texto = (afirmaDeMas || enEntrega || ignoraQuiereHablar || comp.modoRechazado === true || comp.contradice === true || fijada.delSitio === true || fijada.ordenada === true || (fijada.quitada === true && fijada.texto === '')) ? (fijada.texto !== '' && !ignoraQuiereHablar && comp.modoRechazado !== true && comp.contradice !== true && fijada.delSitio !== true && fijada.ordenada !== true ? fijada.texto : vxTextoDeEstado(lineas, entrega, cierre, c, conBoton)) : (fijada.texto !== '' ? fijada.texto : textoModelo);
  // Un texto FIJO del código en la ruta sin pieza: si es el mismo que ya se envió, es un bucle y la segunda vez pasa con recepción (aviso + botón).
  const trasDerivar = f.derivadoMs > 0 && c.ahora - f.derivadoMs >= 0 && c.ahora - f.derivadoMs < VX_VENTANA_TRAS_DERIVAR_MS && !cambio;
  const previo = vxSinAvancePrevio(f, Number(c.t && c.t.mensajeMs) || c.ahora);   // los contadores de la ficha, vencidos a los 30 min entre mensajes del cliente
  let fallos = 0;      // turnos seguidos con el MISMO fallo real («No pude agregar esa pieza…»): contador de la ficha
  let sinAvance = 0;   // turnos seguidos con la pregunta fija (ver la válvula más abajo)
  let remite = false;   // la oración de coincidencias dijo «Hay más piezas relacionadas…»: «Armar mensajes» la completa con la lista de categorías y, la primera vez, el botón
  let listaCats = false; // el 2.º mensaje vago seguido: «Armar mensajes» responde con la LISTA de categorías y el botón «Ver catálogo» (D-A)
  if (afirmaDeMas && fijada.texto === '' && !entro && lineas.length === 0) {
    // Pedido vacío y nada entró: primero lo que SÍ coincide con lo que pidió el cliente (un id inventado no tapa «Billetera de cuero»); si nada coincide, se dice que esa pieza no se pudo agregar y se pregunta cuál quiere (no se niega el catálogo).
    // Sin una propuesta inválida (el modelo solo usó un verbo distinto), el texto queda vacío y sigue la ruta de abajo (coincidencias o la pregunta fija, sin negar el catálogo; el botón «Ver catálogo» lo agrega «Armar mensajes», B2).
    if (propuestaInvalida) {
      const coincidencias = vxCz.textoDeCoincidencias(p.textoCliente, c.vendibles, 1, c.base && c.base.tratamiento === 'usted');
      texto = coincidencias !== '' ? coincidencias : vdFrase('e.noPudeAgregar') + '\n\n' + vdFrase((c.base && c.base.tratamiento === 'usted') ? 'e.cualModeloUsted' : 'e.cualModeloTu');
      // FALLO REAL (no una pregunta ni un saludo): el mismo fallo en dos turnos seguidos pasa con recepción, decidido por el CONTADOR de la ficha (`fallos`), no por comparar textos.
      if (coincidencias === '') {
        // La insistencia REAL sobre algo que el flujo no resuelve sí es «quiere hablar»: pasa con recepción y abre la ventana de 2 h, como siempre.
        if (previo.fallos >= VX_FALLOS_PARA_RECEPCION - 1) return Object.assign(vxDerivar(c, 'quiere_hablar'), { lineas: lineas, entrega: entrega, cierre: cierre });
        fallos = 1;
      }
    } else texto = '';
  } else if (afirmaDeMas && fijada.texto === '' && !entro && propuestaInvalida) texto = vdFrase('e.noPudeAgregar') + '\n\n' + texto;
  // n.º 7 (Silvana, botón de Andres 17/12/2026): con el pedido VACÍO y sin cambio sale el texto del modelo si pasa la redacción, las redes de `vxSeguro` y no inventa piezas ni precios.
  // No vale en la ventana tras derivar (R58), ante un pedido de procedimiento (lo dice el código), con «¿cuál de ellas?», cuando el código ya tiene su respuesta (`fijada.texto`)
  // ni ante un saludo o una cortesía sin pregunta («hola», «ok, gracias», «?»): ahí siguen el saludo del comercio, la pregunta fija y su válvula.
  if (vacioSinCambio && fijada.texto === '' && fijada.delSitio !== true && fijada.ordenada !== true && !preguntaCual && !procedimiento && libreDeVentana && !rxSoloCortesia(p.textoCliente, vcNorm)) {
    const libre = vxTextoLibre(textoDelModelo, p.textoCliente, c, j0.lineas);
    if (libre !== '') texto = libre;
  }
  // Revisión de la ronda 11: en el turno que VACÍA el pedido respondiendo a un paso de datos (nombre, ciudad…: «Ana Pérez, ya no quiero nada»), el texto es FIJO del código; con el pedido vacío `enEntrega` ya no vale y salía el texto del modelo.
  if (ordenVaciar && antes.length > 0 && lineas.length === 0) {
    // El turno que VACÍA el pedido: texto fijo del código («Quité … de su pedido.») seguido de LA MISMA pregunta fija de siempre (`vxPreguntaFija`), en el trato del comercio, y el contador en cero.
    texto = qaTextoVaciado(antes.map((l) => { const v = c.vendibles.find((x) => x.id === l.id); return v ? v.nombre : ''; }), !!(c.base && c.base.tratamiento === 'usted')) + '\n\n' + vxIcx.preguntaFija(c);
    sinAvance = 0;
  }
  // Negar una pieza que el catálogo sí tiene («solo disponemos de la de 9 kg» cuando hay de 9, 15 y 17 kg): el texto lo arma el código con las piezas que coinciden.
  if (texto !== '' && /\b(solo|unicamente)\s+(disponemos|tenemos|contamos|hay|ofrecemos)\b/.test(vcNorm(texto))) { const coinc = vxCz.textoDeCoincidencias(p.textoCliente, c.vendibles, 1, c.base && c.base.tratamiento === 'usted'); if (coinc !== '') texto = coinc; }
  // El mensaje pegado del sitio con montos DISTINTOS a los del catálogo vivo: se cobra siempre el vivo y se avisa en el mismo mensaje (el resumen trae el total real).
  if (sitioConPreciosDistintos) texto = (mcAvisoDeMoneda(mcMonedaDelTexto(p.textoCliente), c.mercado, ceMercadoDePrefijo(c.from), !!(c.base && c.base.tratamiento === 'usted')) || vdTextoFijo('preciosDistintos')) + ' ' + texto;   // B18: con los montos en OTRA moneda, la frase de la moneda
  // B2: lo que el mensaje del sitio decía y no entró («… y N productos más», una pieza sin precio) se dice en el mismo mensaje.
  if (fijada.delSitio === true) { const avisoSitio = vxAvisoDelSitio(p.textoCliente, c.vendibles, !!(c.base && c.base.tratamiento === 'usted'), p.textoNota); if (avisoSitio !== '') texto = (texto !== '' ? texto + '\n\n' : '') + avisoSitio; }
  // F1: un carrito del sitio sobre un pedido ya confirmado es un pedido NUEVO: el mismo mensaje lo dice y nombra el monto del anterior, que sigue pendiente de pago.
  if (fijada.delSitio === true && pedidoAparte) texto = vxAvisoPedidoAparte(f, c.vendibles) + (texto !== '' ? '\n\n' + texto : ''); else if (fijada.delSitio === true && antes.length > 0 && !vcMismoCarrito(antes, lineas)) texto = qaTextoReemplazo(pedConNombres(antes, c.vendibles).map((l) => l.nombre), !!(c.base && c.base.tratamiento === 'usted')) + (texto !== '' ? '\n\n' + texto : '');   // B8b (Andres, 15/12/2026): el carrito del sitio REEMPLAZA el armado y el mismo mensaje lo dice (cambia la aserción G7 del 29/11)
  // R59: el modelo afirmó «precios actualizados» (u otra constancia que el sistema no respalda): `vxRedaccion` descartó su texto; sale el fijo que sí se cumple (los precios se leen del catálogo en cada turno).
  if (texto === '' && !vacioSinCambio && typeof j.texto === 'string' && dvAfirmaPrecios(j.texto, vcNorm)) texto = vdTextoFijo('preciosVivos');
  // R58 / I-4 «Solo escribe el código»: en la ventana tras derivar y sin cambio del pedido el texto del modelo NO sale nunca; con el pedido vacío tampoco sale ninguna otra respuesta del catálogo (coincidencias, «No pude agregar…»): solo lo que el código ya contesta (`fijada.texto`) o el texto fijo.
  // Con piezas en el pedido, el texto de estado del código (`vxTextoDeEstado`) sigue siendo del código y sale.
  if (trasDerivar && texto !== '' && (texto === textoModelo || (lineas.length === 0 && texto !== fijada.texto))) { texto = vxTextoTrasDerivar(c); fallos = 0; }
  // El asistente PIDE lo que falta con palabras que el estado reconoce en el turno siguiente: si el modelo no mencionó el nombre (o la ciudad) que falta, el código lo agrega.
  if (texto !== '' && !enEntrega && pendientes.length > 0 && pendientes.some((k) => !vxPidioDato(texto, k))) texto = texto + '\n\n' + vxPreguntaDelPaso(entrega, c.mercado, undefined, !!(c.base && c.base.tratamiento === 'usted'));
  // B2: un texto del modelo que niega el catálogo no sale (con el pedido vacío): sale la ruta sin pieza.
  if (texto !== '' && !lineas.length && vxNiegaCatalogo(texto)) texto = '';
  const sinRedaccion = texto === '';
  let sinPieza = false;
  if (sinRedaccion && !lineas.length) {
    // Sin piezas y sin texto del modelo: NUNCA el «cuéntame más» genérico. Las piezas que coinciden con lo que pidió (con sus precios) o la pregunta fija del código.
    // I-4: en la ventana tras derivar, ni coincidencias ni la pregunta fija (invitan a comprar): el texto fijo. I-1: si preguntó cómo se compra o se paga, el procedimiento fijo del código.
    const coinc = trasDerivar || procedimiento ? '' : vxCz.textoDeCoincidencias(p.textoCliente, c.vendibles, 1, c.base && c.base.tratamiento === 'usted');
    const pideCatalogo = !trasDerivar && !procedimiento && coinc === '' && vxIcx.pideCatalogo(p.textoCliente);
    if (trasDerivar) texto = vxTextoTrasDerivar(c);
    else if (procedimiento) texto = vxTextoProcedimiento(c);
    else if (preguntaCual) texto = vxCz.preguntaCual(c);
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
  // R54: al elegir el RETIRO en este turno, el mismo mensaje trae la dirección de la tienda (dato del comercio; sin dato, nada). Con «Confirmar pedido» la dirección va en el resumen de datos.
  if (texto !== '' && comp.entrega.modo !== undefined && vxEsRetiro(comp.entrega.modo) && !conBoton) texto = texto + vxTi.retiroEn(c);
  return Object.assign(base, { tipo: 'modelo', precioDistinto: sitioConPreciosDistintos, texto: avisoPerdidas !== '' && texto !== '' ? avisoPerdidas + '\n\n' + texto : texto, sinRedaccion: sinRedaccion, sinPieza: sinPieza, resumen: (cambio || conBoton || avisoPerdidas !== '') && lineas.length ? vcResumen(lineas) : '', confirmable: conBoton, botonesEntrega: vxOfreceBotonesDeEntrega(lineas.length, entrega, c.mercado, c.modos, abierto), pide: texto !== '' ? pendientes : [], sinAvance: sinAvance, fallos: fallos, listaCategorias: listaCats && sinPieza, remiteCatalogo: remite, ofrecidos: ofrecidasPorTolerancia.length ? ofrecidasPorTolerancia : (lineas.length === 0 && /^Tenemos (?!productos de)/.test(texto) ? vxCz.idsOfrecidos(p.textoCliente, c.vendibles) : [])  });
}

// -----------------------------------------------------------------------------
// EL CATÁLOGO POR CÓDIGO (B2, 27/11/2026; Estándar 1.1, 1.7, 2.2 a 2.5), desde la pieza común `productos/intencion-de-catalogo-externa.js` (`icx*`, E4 pieza C-2, 16/12/2026) y `coincidencias.js` (`cz*`, C-1).
// Los sinónimos (tele, refri…) son DATO del comercio (`catalogoExterno.sinonimos`) y las frases (`catalogoCategorias*`, `preguntaFija*`) están en `frases`. `rolHumano` es la de Bermejo (E3a).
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
function vxResolver(c) {
  const p = c.plan;
  // Sin catálogo no se improvisa: un turno de conversación sin catálogo legible pasa con un vendedor (aviso + botón). El comprobante se coteja contra el cobro abierto, no contra el catálogo.
  if (p.tipo === 'modelo' && c.catalogo && c.catalogo.ok === false) { const d = vxDerivar(c, 'sin_configuracion'); d.alertaCatalogo = c.catalogo.alerta === true; d.motivoCatalogo = c.catalogo.motivo; return d; }
  if (p.tipo === 'derivar') return p.sinVentana === true ? Object.assign(vxDerivar(c, p.motivo), { sinVentana: true }) : vxDerivar(c, p.motivo);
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
  if (p.tipo === 'corregir') return vxResolverCorregir(c);
  if (p.tipo === 'confirmar') return vxResolverModelo(Object.assign({}, c, { modeloResp: { candidates: [{ content: { parts: [{ text: JSON.stringify({ texto: vdFrase('e.revisandoPedido'), lineas: c.ficha.carrito.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle || '' })) }) }] } }] } }));
  if (p.tipo === 'dato') { const r = c.ficha.carrito.length === 0 ? { aviso: null, tipo: 'modelo', lineas: [], nota: '', entrega: vxEntregaDeFicha(c.ficha.entrega), cierre: false, cambio: false, cancelarCobro: false, aparte: false, resumen: '', pide: [] } : vxResolverModelo(Object.assign({}, c, { plan: Object.assign({}, p, { tipo: 'modelo', textoCliente: '', porCodigo: true }), modeloResp: { candidates: [{ content: { parts: [{ text: JSON.stringify({ texto: vdFrase('e.anotado'), lineas: c.ficha.carrito.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle || '' })), entrega: {} }) }] } }] } })); if (r.tipo === 'modelo') Object.assign(r, { texto: r.lineas.length ? vxTextoDeEstado(r.lineas, r.entrega, false, c, r.confirmable === true) : vxIcx.preguntaFija(c), sinModelo: true, sinRedaccion: false, sinPieza: false, listaCategorias: false, remiteCatalogo: false, sinAvance: 0 }); return r; }   // B9 y B15: el dato del comercio lo antepone «Armar mensajes» (`plan.datoTexto`); detrás, el paso pendiente o la pregunta fija (sin modelo, sin contar como mensaje sin avance)
  return Object.assign({ aviso: null }, p);
}
