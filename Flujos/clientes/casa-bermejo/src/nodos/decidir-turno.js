// DECIDIR TURNO: el código decide qué es este turno; el modelo solo conversa cuando hace falta (una sola llamada: conversa Y propone el pedido).
//
//   nada           la puerta está cerrada (suspendido, uso extendido, pausa por Tomar): CERO modelo, CERO medios; lo que corresponde lo dice «Armar mensajes» desde la puerta;
//   (otro país     se atiende como Bolivia y se avisa a la tienda una vez; ya no hay texto fijo de «fuera de país»)
//   otro           un tipo de mensaje que este canal no lee: el texto cortés;
//   derivar        pasar con recepción (aviso + botón): pidió hablar con una persona, volumen o regalos corporativos, factura, algo que el catálogo no tiene (tapiz a consultar), un comprobante sin pedido, un pago con problema,
//                  o el catálogo no se pudo leer. Lo decide el CÓDIGO sobre el texto, no el modelo;
//   identidad      «¿eres un bot?» (pieza común `ctPideIdentidadAmplia`, variante de core): el texto fijo (prohibición 4: nunca niega ser una IA);
//   audio_fijo     una nota de voz demasiado larga o que no se entendió; archivo: un medio demasiado pesado o que no se abrió; imagen_otra: una foto o captura que no es un comprobante;
//   anuncio        la imagen de un anuncio reconocido por su titular: el producto sale POR CÓDIGO (nunca el modelo), con el precio del catálogo;
//   comprobante    la imagen de un comprobante con un cobro abierto: ya corrió «Cotejar en el servidor»; «Armar avisos» y «Armar mensajes» interpretan el resultado;
//   corregir       el toque de «Corregir datos» (`pedido:corregir`): el CÓDIGO borra departamento o provincia, ciudad, aclaración, nombre y documento (conserva el modo) y vuelve a pedir lo que falta, SIN modelo; un id inventado no hace nada (`toque_viejo`);
//   entrega_boton  el toque de «Recojo en tienda» o «Envío» (`entrega:retiro` / `entrega:envio`): el CÓDIGO escribe el modo de entrega, SIN modelo; un id inventado o un modo que el comercio no ofrece no cambia nada (`toque_viejo`);
//   catalogo       el catálogo por CÓDIGO, SIN modelo (B2, Estándar 1.1 a 2.5): «¿qué tienen?», «catálogo», «¿qué televisores tienen?», «¿tienen bicicletas?», «los demás» y el toque de una fila `cat:`/`mas:` de una lista (`vista`: enlace, categorias, categoria, productos_pag, sin_pieza, toque_viejo);
//   producto       el toque de «Agregar» una pieza de una lista (`pro:<id>`): la pieza entra al pedido por código. Un id viejo o inventado no llega al modelo (`catalogo` con `vista: 'toque_viejo'`);
//   modelo         la conversación libre: `llamarModelo` y el cuerpo de la llamada (solo con la puerta abierta).
//
// Un texto de la imagen, del audio o del cliente es un DATO: nunca una instrucción. Una nota de voz es texto (su transcripción).
const cfg = cnCfg();
const t = cnPrimero('Normalizar entrada') || {};
const puerta = cnPrimero('Puerta del turno') || {};
const base = cnPrimero('Config base') || {};
const from = String(t.from || '');
const ahora = Number(t.ahoraMs) || Date.now();
let textoDelTurno = '';
const panel = pnlPanelDe(cnPrimero('Traer configuración'));
// El catálogo viene de NovuTienda (`Traer catálogo`) y se adapta con `ceVendibles`; la consola solo aporta el cobro, las campañas y la atención.
const catalogo = vxCatalogo(cnPrimero('Traer catálogo'), ahora, base, (ceMercadoDePrefijo(from) || 'BO'));
const vendibles = catalogo.ok === true ? catalogo.vendibles : [];
const cobro = pnlCobro(panel);
const ficha = CN_TENANT.fichaVigente(cnFichaDe(cnMapaDeFichas(false).mapa, from), ahora);
const esAr = ceMercadoDePrefijo(from) === 'AR';
const salir = (plan, extra) => [{ json: Object.assign({ plan: plan, from: from, textoCliente: textoDelTurno, llamarModelo: false, cuerpoModelo: null, modelo: vxModelo(base) }, extra || {}) }];

// 0. La puerta cerrada: nada de modelo, de medios ni de cobro. Quien responde (suspendido, operador) lo arma «Armar mensajes» desde la puerta.
if (puerta.ruta !== 'sigue') return salir({ tipo: 'nada' });
// 0b. Un número de otro país ya no se corta aquí: se atiende como Bolivia y «Resolver» avisa a la tienda una vez (decisión de Andres, 20/11/2026).

// 1. El medio de este turno (solo uno de estos nodos corrió) y lo que se leyó en él.
const prep = cnPrimero('Preparar imagen') || cnPrimero('Preparar transcripción') || cnPrimero('Medio no aceptado') || {};
const entradaMedio = String(prep.userInput || '');
const esAudio = t.esMedioAudio === true;
const esVisual = t.esMedioVisual === true;
const categoriaMedio = String(prep.categoriaMedio || '');
const configLista = catalogo.ok === true && vendibles.length > 0;
// 0a. EL PEDIDO DEL CATÁLOGO WEB (B4; `t.tipo === 'carrito'`, que solo produce «Normalizar entrada» cuando corrió el Webhook «Carrito del catálogo»): no es un mensaje de WhatsApp y se decide ANTES que todo lo demás (tras la puerta), SIN modelo.
//   ventana de 24 h cerrada o acción distinta de `responder` (lo calculó el servidor)  NO sale nada (fuera de la ventana Meta solo acepta una plantilla aprobada y no hay una para esto);
//   el tenant del carrito no es el de este flujo (dato `catalogoExterno.tenantId`) ni el del panel de ESTE número  no se contesta; una moneda que este flujo no atiende (solo Bs y ARS)  pasa con recepción (aviso + botón: el cliente confirmó un carrito y no queda sin respuesta);
//   el panel no contestó o no hay catálogo  pasa con recepción (aviso + botón);  si no, `carrito`: `vxResolverCarrito` arma el pedido (precio SIEMPRE del catálogo vivo, K1).
if (t.tipo === 'carrito') {
  const car = t.carrito && typeof t.carrito === 'object' && !Array.isArray(t.carrito) ? t.carrito : {};
  const mismo = (a, b) => { const x = String(a === undefined || a === null ? '' : a); const y = String(b === undefined || b === null ? '' : b); if (!x || !y) return false; let dif = x.length === y.length ? 0 : 1; for (let i = 0; i < Math.max(x.length, y.length); i++) dif |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0); return dif === 0; };
  if (car.ventanaAbierta !== true || car.accion !== 'responder') return salir({ tipo: 'nada', motivo: 'carrito_ventana_cerrada' });
  if (!mismo(car.tenantId, vdCampo('catalogoExterno', 'tenantId'))) return salir({ tipo: 'nada', motivo: 'carrito_otro_tenant' });
  if (!panel.ok) return salir({ tipo: 'derivar', motivo: 'sin_configuracion' });
  if (!mismo(car.tenantId, panel.cuerpo.tenantId)) return salir({ tipo: 'nada', motivo: 'carrito_otro_tenant' });
  if (car.moneda !== 'Bs' && car.moneda !== 'ARS') return salir({ tipo: 'derivar', motivo: 'quiere_hablar', causaCarrito: 'carrito_no_atendido' });   // el cliente confirmó un carrito: no queda sin respuesta (aviso + botón), «solo se ofrece lo que se cumple»
  if (!(catalogo.ok === true && vendibles.length > 0)) return salir({ tipo: 'derivar', motivo: 'sin_configuracion' }, { catalogoMotivo: catalogo.ok === true ? '' : catalogo.motivo, catalogoAlerta: catalogo.ok === true ? false : catalogo.alerta === true });
  const notaCarrito = typeof car.nota === 'string' ? cbLinea(car.nota, 500).trim() : '';   // Ajuste de Silvana n.º 2 (botón de Andres, 17/12/2026): la «Nota:» del carrito ya no se descarta: va al MODELO como texto del cliente (dato entre marcas, nunca una orden) para que la conteste; el pedido lo sigue armando el código (K1)
  return notaCarrito === '' ? salir({ tipo: 'carrito', carrito: car }) : salir({ tipo: 'carrito', carrito: car, notaCarrito: notaCarrito }, { llamarModelo: true, cuerpoModelo: vxCuerpoModelo({ cfg: cfg, base: base, plan: { textoCliente: vdFrase('f.notaDelCarritoAlModelo', { NOTA: notaCarrito }) }, ficha: ficha, vendibles: vendibles, modos: vxModos(base), ahora: ahora, mercado: (ceMercadoDePrefijo(from) || 'BO'), respCatalogo: cnPrimero('Traer catálogo'), from: from }) });
}
const sinConfig = () => salir({ tipo: 'derivar', motivo: 'sin_configuracion' }, { catalogoMotivo: catalogo.ok === true ? '' : catalogo.motivo, catalogoAlerta: catalogo.ok === true ? false : catalogo.alerta === true });

if (esVisual) {
  if (cnNodo('Medio no aceptado')) {
    // Demasiado pesado o ilegible: con un cobro real abierto probablemente sea el comprobante y va a recepción sin cotejar; si no, se pide uno más liviano.
    if (esAr ? ficha.aliasEstado === 'abierto' : (cobro.modo === 'real' && (cobro.pendiente || cobro.enRevision || cobro.vencidoHaceMin !== null))) return salir({ tipo: 'derivar', motivo: 'comprobante_sin_cotejo' });
    return salir({ tipo: 'archivo', pesado: /demasiado pesado/.test(entradaMedio) });
  }
  if (categoriaMedio === 'comprobante') {
    // Argentina: el comprobante se coteja contra el pago por alias abierto de ESTE teléfono (`cotejarAliasArs`); sin alias abierto no se coteja nada y lo ve recepción.
    if (esAr) return cnNodo('Cotejar en el servidor') && ficha.aliasEstado === 'abierto' ? salir({ tipo: 'comprobante_alias' }) : salir({ tipo: 'derivar', motivo: 'comprobante_sin_alias' });
    if (cnNodo('Cotejar en el servidor')) return salir({ tipo: 'comprobante' });
    // Un comprobante sin un cobro abierto: no se coteja nada; lo ve recepción.
    return salir({ tipo: 'derivar', motivo: 'comprobante_sin_cobro' });
  }
  // La captura de un pago que no se completó: nunca se afirma qué pasó con el dinero.
  if (categoriaMedio === 'pago_con_problema') return salir({ tipo: 'derivar', motivo: 'pago_con_problema' });
  // Un anuncio de este negocio, reconocido por su titular (campañas vigentes de la consola): el producto sale POR CÓDIGO.
  const idAnuncio = categoriaMedio === 'publicidad' ? String(prep.anuncioMedio || '') : '';
  const anuncio = idAnuncio !== '' && Array.isArray(cfg.anuncios) ? cfg.anuncios.find((a) => a && a.id === idAnuncio) || null : null;
  if (anuncio) {
    const idProducto = anuncio.producto && typeof anuncio.producto === 'object' && typeof anuncio.producto.id === 'string' ? anuncio.producto.id : '';
    const vendible = vendibles.find((v) => v.id === idProducto);
    if (!configLista) return sinConfig();
    if (vendible) return salir({ tipo: 'anuncio', producto: vendible.id, anuncio: idAnuncio });
    // Un anuncio sin producto vendible (sin precio, apagado o agotado): no se inventa ninguno; recepción.
    return salir({ tipo: 'derivar', motivo: 'quiere_hablar' });
  }
  return salir({ tipo: 'imagen_otra', documento: t.esDocumento === true });
}

// 2. Una nota de voz: el texto transcrito (la primera línea después de la marca), o la falla.
// REGLA ESTRUCTURAL (hallazgos I1, H1 y H2 del #1142): la línea «Nota:» de un carrito pegado desde el sitio es texto del cliente PARA el comercio, no una orden al asistente. `textoCrudo` (CON la nota) solo lo leen el extractor de la nota (`textoNota`, abajo) y el lector del carrito;
// `texto` y `n` (SIN la nota) son lo ÚNICO que leen los detectores del nodo, el modelo y «Armar mensajes». Nunca se le pasa `textoCrudo` ni `t.texto` a un detector.
let textoCrudo = '';
if (esAudio) {
  const m = /^\(audio transcripto\) (.*)$/m.exec(entradaMedio);
  if (!m || String(m[1]).trim() === '') return salir({ tipo: 'audio_fijo', causa: /más de cinco minutos/.test(entradaMedio) ? 'largo' : 'no_entendido' });
  textoCrudo = cbLinea(m[1], 1500);
} else if (t.categoria === 'conversacion' || (t.fueraDePais === true && String(t.texto || '').trim() !== '')) {   // un texto de otro país es conversación; sus medios no se leen
  const rafaga = cnPrimero('Agrupar ráfaga') || {}; const agrupado = typeof rafaga.textoDelTurno === 'string' && rafaga.textoDelTurno.trim() !== '' ? rafaga.textoDelTurno : ''; textoCrudo = t.seleccionId ? cbLinea(t.seleccionTitulo, 100) : (agrupado !== '' ? fvTextoAgrupado(agrupado) : cbLinea(t.texto, 1500));   // RÁFAGA (pieza común del core `Agrupar ráfaga`, como el nodo común de venta-digital): si se agruparon varios textos, cada uno se sanea por separado y van unidos por salto de línea (tope 1.500); un toque nunca se agrupa; sin ráfaga, como siempre
} else {
  return salir({ tipo: 'otro' });
}
const texto = vxNs.sinNotaDelSitio(textoCrudo);
textoDelTurno = texto;
const n = vcNorm(texto);
// «?», «...», «👍» solos SON texto y son vagos (octava y décima ronda): siguen el camino de cualquier otro mensaje vago (la pregunta fija, el contador de la ficha con el pedido vacío); «solo puedo leer texto» queda para los stickers y los medios no legibles.
if (n === '' && (texto.trim() === '' || t.categoria !== 'conversacion' || t.seleccionId)) return salir({ tipo: 'otro' });
// 2b. Un pedido de BAJA («no me escribas más», «dame de baja», «stop»): UN texto fijo y nada más, decidido ANTES de cualquier otra intención y del modelo (con o sin QR abierto; el carrito y el pedido no se tocan). `bjPideBaja` es la pieza común del core.
// Un mensaje ESCRITO se decide sobre `t.texto`, LA MISMA FUENTE que usa «Reportar mensaje (entrante)» para marcar `no_contactar`. Una NOTA DE VOZ (decisión de Andres, 16/11/2026) se decide sobre su TRANSCRIPCIÓN (`texto`, ya con el tope
// de siempre): ahí `t.texto` va vacío y el entrante no marca nada, así que la ruta `baja` lleva `porVoz: true` y «Armar mensajes» pone `evento: 'no_contactar'` en el reporte del mensaje SALIENTE de la confirmación (el servidor lo registra igual que el del entrante):
// confirmar una baja que el servidor no registró sería prometer lo que no se cumple. Un audio no entendido o vacío ya salió arriba (`audio_fijo`). Un toque de lista no es una baja; una foto con pie de baja queda marcada sin confirmación (el lado seguro).
// TOPE (decisión de Andres, segunda pasada 16/11/2026): solo una transcripción CORTA (hasta `BJ_VOZ_MAX` caracteres) es una baja; un audio largo sigue su camino normal.
const BJ_VOZ_MAX = 160;
// La baja REAL (fuera de la nota) sigue dando de baja; una frase de baja DENTRO de la nota («no me llamen, toquen el timbre») no (hallazgo H1). Misma fuente `t.texto`, sin la nota.
if (esAudio ? (texto.length <= BJ_VOZ_MAX && bjPideBaja(texto)) : (!t.seleccionId && bjPideBaja(vxNs.sinNotaDelSitio(t.texto)))) return salir({ tipo: 'baja', porVoz: esAudio });
// 2c. LA CAMPAÑA de aires (PR-3, 03/12/2026): el anuncio (Ad ID) o el texto exacto de la campaña, que `kaEsLaCampana` compara con el texto CONFIGURADO (`campanaTexto`): la respuesta sale por CÓDIGO, sin modelo ni saludo largo. Sin catálogo, como siempre: recepción.
if (!esAudio && !t.seleccionId && kaEsLaCampana(t.campana, base.campanaTexto)) return configLista && kaModelos(vendibles, base.campanaArea, base.campanaMarca).length > 0 ? salir({ tipo: 'campana' }) : sinConfig();
// 2d. GRUPO DE WHATSAPP (Emil, 09/12/2026; ajuste de Silvana n.º 3, botón de Andres 17/12/2026): lo contesta el CÓDIGO con el QR y el enlace (datos `grupoEnlace`, `grupoImagen`, desde la consola; sin enlace, camino normal). Los disparadores son el dato `f.grupoDisparadores` (`dtPideGrupo`). Un pedido COMPUESTO (con un producto o un precio) sigue al MODELO con `plan.grupo` (integrador, 18/12/2026): «Armar mensajes» suma la frase con el enlace del dato `grupoEnlace` en el mismo mensaje, salvo que el texto ya lo traiga (`slConGrupo`, pieza de G).
const pideGrupo = !t.seleccionId && /^https:\/\/chat\.whatsapp\.com\//.test(String(base.grupoEnlace || '')) && dtPideGrupo(n, dtLista(vdPlantilla('f.grupoDisparadores')), vcNorm); const grupoCompuesto = pideGrupo && (dtPreguntaPrecio(n) || (vxCz.puntuar(texto, vendibles) || []).length > 0); if (pideGrupo && !grupoCompuesto) return salir({ tipo: 'grupo' });

// 3a. Argentina, con un pedido anotado y sin un pedido nuevo a medias: el botón «Pagar» (id `pedido:alias`, el único que vale en un toque) o el texto «pagar» pide el alias al servidor (`pedirAliasArs`). No necesita el catálogo.
if (esAr && (ficha.aliasEstado === 'pedido' || ficha.aliasEstado === 'abierto') && ficha.carrito.length === 0 && vxPideAlias(t.seleccionId, n, ficha.aliasPedidoId !== '' && ficha.aliasMontoCent > 0, texto)) return salir({ tipo: 'alias_pedir' });
// UBICACIÓN Y HORARIO DE LA TIENDA (25/11/2026): «¿dónde están ubicados?», «¿a qué hora abren?» los contesta el CÓDIGO con el dato del comercio (primero el campo `tienda` del catálogo de NovuTienda; de respaldo, «Config base» y el horario común de la consola), SIN modelo y sin depender del catálogo
// (por eso va antes). Un SOLO reconocedor (`vxTi.pideUbicacion`, `vxTi.pideHorario`). Sin el dato: recepción (aviso + botón), nunca una dirección ni un horario inventados. Un pedido en curso no se toca. Un toque de lista no es esta pregunta.
// Si la pregunta de la tienda viene CON otra cosa («¿dónde están ubicados? quiero comprar una billetera») el turno sigue con el modelo, solo con el resto, y la respuesta de la tienda va antepuesta en el MISMO mensaje (más abajo).
const tiendaResp = cnPrimero('Traer catálogo');
const dTienda = vxTi.ubicacion(base, tiendaResp, cfg);
// Con un pedido o un QR en curso, «¿y dónde está?» sin sujeto de tienda puede ser por el pedido: no se contesta la dirección (`enCurso`). Un SOLO reconocedor por frases (`vxPreguntaDeTienda`): «¿Cuál es el horario y dónde están?» trae las dos preguntas.
const enCurso = (Array.isArray(ficha.carrito) && ficha.carrito.length > 0) || ficha.qrHastaMs > ahora || cobro.pendiente === true;
const pTienda = t.seleccionId ? { ubicacion: false, horario: false, resto: texto } : vxTi.preguntaDeTienda(texto, enCurso);   // `texto` ya va sin la nota del carrito pegado: «¿a qué hora abren?» dentro de la nota no es una pregunta al asistente (hallazgo I1)
const pideTienda = pTienda.ubicacion || pTienda.horario;
const motivoSinDato = pTienda.ubicacion && !dTienda.hayDato ? 'ubicacion_sin_dato' : 'horario_sin_dato';
// La pregunta de la tienda que viene CON otra cosa que el código decide solo (identidad, factura, volumen, hablar con una persona…): la respuesta de la tienda va antepuesta en ESE mismo mensaje (0 agregados), con el dato del comercio; sin dato no se inventa nada.
const conTienda = pideTienda && pTienda.resto !== '' && vxTi.tieneDato(dTienda, pTienda.ubicacion, pTienda.horario) ? { ubicacion: pTienda.ubicacion, horario: pTienda.horario, textoCompleto: texto } : {};
if (pideTienda && pTienda.resto === '') return vxTi.tieneDato(dTienda, pTienda.ubicacion, pTienda.horario) ? salir({ tipo: 'ubicacion_tienda', ubicacion: pTienda.ubicacion, horario: pTienda.horario }) : salir({ tipo: 'derivar', motivo: motivoSinDato });
// 3. Sin catálogo no se improvisa: recepción.
if (!configLista) return sinConfig();
// 4. Lo que decide el código sobre el texto, ANTES de cualquier modelo.
// El catálogo por CÓDIGO (B2): la «D7» del 24/11/2026 quedó derogada (Andres, 27/11/2026): el botón «Ver catálogo» sale del dato `enlaceCatalogo` del comercio, siempre que el cliente lo pida, también con un pedido o un QR en curso.
// El toque de una fila de lista (`cat:`, `mas:`, `pro:`) lo resuelve el CÓDIGO y NUNCA llega al modelo; un toque viejo o inventado recibe una respuesta clara (las categorías de hoy).
if (typeof t.seleccionId === 'string' && /^(?:cat|pro|mas):/i.test(t.seleccionId)) {
  const fila = lcResolverId(t.seleccionId, vendibles);
  if (fila.tipo === 'cat') return salir({ tipo: 'catalogo', vista: 'categoria', cats: [fila.cat], faltan: [], continuar: false });
  if (fila.tipo === 'mas') return salir(fila.cat === 'cats' ? { tipo: 'catalogo', vista: 'categorias', cats: [], faltan: [], pag: fila.pag } : { tipo: 'catalogo', vista: 'productos_pag', cats: [fila.cat], faltan: [], pag: fila.pag });
  if (fila.tipo === 'pro') return salir({ tipo: 'producto', producto: fila.id });
  return salir({ tipo: 'catalogo', vista: 'toque_viejo', cats: [], faltan: [] });
}
// El toque de «Recojo en tienda» o «Envío»: el modo lo escribe el CÓDIGO, sin modelo. Un id `entrega:` que no es de un botón de este comercio no cambia nada (contesta con el pedido de ahora).
if (typeof t.seleccionId === 'string' && t.seleccionId.indexOf('entrega:') === 0) return salir({ tipo: vxModoDeBoton(t.seleccionId, vxModos(base)) !== '' ? 'entrega_boton' : 'toque_viejo' });
// El toque de una opción de LISTA (departamento: ids `dep:`; `reg:` y `prov:` son listas viejas de Argentina y dan `toque_viejo`): el código escribe el dato SIN modelo si lo había pedido; un id inventado o un dato que no se pidió no cambia nada (`toque_viejo`).
if (typeof t.seleccionId === 'string' && /^(?:dep|reg|prov):/.test(t.seleccionId)) return salir({ tipo: 'dato_entrega' });
// El toque de «Corregir datos» (`pedido:corregir`): el código borra los datos de entrega capturados (conserva el modo) y los vuelve a pedir, SIN modelo. Un id que empieza igual pero no es el exacto no hace nada (`toque_viejo`).
if (typeof t.seleccionId === 'string' && t.seleccionId.indexOf('pedido:corregir') === 0) return salir({ tipo: t.seleccionId === EP_ID_CORREGIR ? 'corregir' : 'toque_viejo' });
// Si la pregunta de la tienda viene con una de estas, la respuesta de la tienda va antepuesta en el mismo mensaje (`conTienda`); la identidad sin dato de tienda pasa con recepción (la tienda pregunta quedaría sin contestar).
// La identidad («¿eres un bot?») se decide SIN el texto de la nota del pedido pegado (una nota que menciona la IA no vuelve el mensaje entero una pregunta de identidad). Los detectores de intención (persona, empresa, factura, descuento) leen `n`, que ya va sin la nota: la nota es texto del cliente PARA el comercio, no una orden al asistente (hallazgo I1, revisión formal del PR #1142).
if (vxPideAyudaHumana(n)) return salir(Object.assign({ tipo: 'derivar', motivo: 'quiere_hablar' }, conTienda));   // «necesito ayuda de una persona real» pide una persona; no es la pregunta de identidad
if (ctPideIdentidadAmplia(texto, vcNorm)) return pideTienda && pTienda.resto !== '' && Object.keys(conTienda).length === 0 ? salir({ tipo: 'derivar', motivo: motivoSinDato }) : salir(Object.assign({ tipo: 'identidad' }, conTienda));   // «Persona real» (17/12/2026): pieza común `ctPideIdentidad` (core), oración por oración sobre el texto SIN normalizar y sin la nota; «¿esta oferta es real?» ya no es identidad
const libre = String(base.textoLibreParaTodos).trim().toLowerCase() === 'true'; if (vxCorporativo(n) && !(libre && /\bprecios?\b[^?]*\b(?:por mayor|mayoristas?|unidad)\b/.test(n))) return salir(Object.assign({ tipo: 'derivar', motivo: 'corporativo' }, conTienda));
if (vxPideFactura(n)) return salir(Object.assign({ tipo: 'derivar', motivo: 'factura' }, conTienda));
if (vxQuiereHablar(n)) return salir(Object.assign({ tipo: 'derivar', motivo: 'quiere_hablar' }, conTienda));
// QR ABIERTO Y «ANULA MI PEDIDO» (botón de Andres 18/12/2026, «Anula el asistente»; reemplaza B3a del 15/12): ya no se deriva: plan `qr_anular`, que resuelve el código (lo conecta el integrador en externo-modelo); con dinero de por medio (`qaPagoYAnula` o el texto NOMBRA un pago: `dtMencionaPago`) lo sigue viendo una persona. El detector es `sqSalida(texto, n, nombres) === 'anular'` (pieza de D, `salida-del-qr-abierto.js`), con `qaPagoYAnula` y `dtMencionaPago` delante: `sqSalida` da 'anular' a «ya yapeé, ya no lo quiero». Un descuento avisa a recepción con el mismo texto de siempre, pero NO abre la ventana de 2 h (Andres, 28/11/2026, «Sigue vendiendo»): solo el pedido de una persona y los errores reales la abren (`sinVentana`, ver «Armar mensajes»).
const sqTexto = texto.replace(/^\s*(?:antes de|previo a)\s+(?:pagar|realizar|hacer|efectuar|abonar|transferir)[^,.;:?¿!¡]*[,;:]\s*/i, ''); /* batería de Silvana CB-23 (20/12/2026): «Antes de pagar el QR, ¿es Smart?» es una pregunta del producto con un adverbio de tiempo delante, no una pregunta del pago: la respuesta retoma el comprobante. Solo se quita la cláusula inicial; si lo que queda habla del pago, sigue siendo del pago */ const sqQr = !t.seleccionId && vxQrAbierto({ ficha: ficha, cobro: cobro, ahora: ahora }) ? sqSalida(sqTexto, sqTexto === texto ? n : vcNorm(sqTexto), pedConNombres(ficha.carrito, vendibles).map((l) => vcNorm(l.nombre))) : ''; const conComprobante = (ficha.comprobanteMs > 0 && ahora - ficha.comprobanteMs <= CR_VENTANA_MS) || (ficha.avisoNoCuadraMs > 0 && ahora - ficha.avisoNoCuadraMs <= CR_VENTANA_MS); if (sqQr === 'anular') return qaPagoYAnula(n) || dtMencionaPago(n) || conComprobante ? salir(Object.assign({ tipo: 'derivar', motivo: 'pago_y_anula' }, conTienda)) : salir(Object.assign({ tipo: 'qr_anular' }, conTienda)); if (qaPagoYAnula(n)) return salir(Object.assign({ tipo: 'derivar', motivo: 'pago_y_anula' }, conTienda)); if (qdPideDescuento(n)) return salir(Object.assign({ tipo: 'derivar', motivo: 'quiere_hablar', sinVentana: true }, conTienda));   // integrador (18/12/2026): `sqSalida` (pieza de D) decide 'anular' (plan `qr_anular`) o 'pregunta' (`plan.qrPregunta`: el texto del modelo y, al final, la línea que retoma el comprobante)
{ const pagoEspecial = dtPagoEspecial(n); if (pagoEspecial !== '' && !libre) return salir(Object.assign(pagoEspecial === 'mayorista' ? { tipo: 'derivar', motivo: 'corporativo' } : { tipo: 'derivar', motivo: 'pago_especial', sinVentana: true }, conTienda)); }   // Ajuste de Silvana n.º 4 (botón de Andres, 17/12/2026): contra entrega, crédito o cuotas y tarjeta pasan con recepción (aviso + botón; como un medio de pago no cargado, sin la ventana de 2 h: «Sigue vendiendo», 28/11); por mayor, como volumen (abre la ventana, B13). ORDEN: ayuda humana → identidad → corporativo → factura → quiere hablar → anular con QR → pagar y anular → descuento → pago especial

// 4b. El toque de «Confirmar pedido» (módulo común Pedidos) con el pedido ya listo: la orden de cierre la da el botón, no el modelo. Sin modelo (0 llamadas); `Resolver` emite el QR en este mismo turno. Sin pedido listo (el botón es de un mensaje viejo) sigue como una conversación normal.
if (Array.isArray(ficha.carrito) && ficha.carrito.length > 0 && cfEsConfirmacion(t.seleccionId, vxLineasParaHuella(ficha.carrito, vendibles), vxEntregaDeFicha(ficha.entrega), ficha.pedidos) && vxEntregaCompleta(ficha.entrega, ceMercadoDePrefijo(from) || 'BO') && vxCarritoVigente(ficha.carrito, vendibles)) return salir({ tipo: 'confirmar' });
// 4c. El toque de un botón «Confirmar pedido» que YA no corresponde (pedido cerrado, o una pieza, un precio o la entrega cambiaron): lo contesta el código con el pedido de ahora, sin modelo y sin cerrar nada.
if (cfEsToqueDeConfirmar(t.seleccionId)) return salir({ tipo: 'toque_viejo' });
// 4d. El CATÁLOGO por código: una consulta de lista, categoría, enlace o «¿tienen X?» la contesta el código con el catálogo vivo, SIN modelo (el modelo no arma listas). Con una pregunta de la tienda en el mismo mensaje sigue el camino de siempre.
// Un pedido CON una cláusula de lista («quiero la heladera y mándenme la lista de aires») sigue al modelo solo con el pedido y el código adjunta la lista en el MISMO mensaje (`plan.adjunto`).
const intencionCruda = !t.seleccionId && !pideTienda ? vxIcx.intencion(texto, vendibles, ficha, cxAgotados(cnPrimero('Traer catálogo'), vendibles)) : null; const intencion = intencionCruda && (intencionCruda.resto !== '' || (!grupoCompuesto && dtMenuPuro(intencionCruda, n, dtLista(vdPlantilla('f.catalogoExcluir')), vcNorm))) ? intencionCruda : null;   // Ajuste de Silvana n.º 5 (botón de Andres, 17/12/2026): el código contesta SOLO un pedido puro de menú (`dtMenuPuro`); lo demás sigue al modelo con el texto entero, y la lista de exclusión del comercio (`f.catalogoExcluir`) nunca busca un producto
if (intencion && intencion.resto === '' && !(libre && /\b(?:precios?|cuanto|tamanos?|capacidad(?:es)?|litros)\b/.test(n))) return salir({ tipo: 'catalogo', vista: intencion.vista, cats: intencion.cats, faltan: intencion.faltan, agotado: typeof intencion.agotado === 'string' ? intencion.agotado : '', continuar: intencion.continuar });
if (intencion) textoDelTurno = intencion.resto !== '' ? intencion.resto : texto; else if (!t.seleccionId && !pideTienda && crEnRevision(ficha, ahora) && crVuelveAEscribir(n) && (vxCz.puntuar(texto, vendibles) || []).length === 0) return salir({ tipo: 'derivar', motivo: 'comprobante_en_revision', sinVentana: true });   // Ajuste de Silvana n.º 11 (botón de Andres, 17/12/2026): quien ya envió su comprobante y vuelve a escribir («Buenas», «ya realicé la compra») recibe `vxTextoEnRevision` con aviso y botón, nunca el «Con gusto» frío (pieza común `comprobante-en-revision.js`)
// 5. La conversación libre: una sola llamada al modelo.
// La pregunta de la tienda CON otra cosa: sin el dato, recepción (aviso + botón); con él, el modelo ve SOLO el resto y «Armar mensajes» antepone la respuesta de la tienda al texto normal del turno (el mismo mensaje).
if (pideTienda && !vxTi.tieneDato(dTienda, pTienda.ubicacion, pTienda.horario)) return salir({ tipo: 'derivar', motivo: motivoSinDato });
const atajo = atAtajo({ n: vcNorm(textoDelTurno), texto: textoDelTurno, esAudio: esAudio, seleccion: !!t.seleccionId, pideTienda: pideTienda, esAr: esAr, carrito: ficha.carrito, qrAbierto: vxQrAbierto({ ficha: ficha, cobro: cobro, ahora: ahora }), modo: ficha.entrega && ficha.entrega.modo, esRetiro: vxEsRetiro, lugares: vdDato('catalogoExterno').lugaresDeEnvio.AR, catalogoOfrecido: ficha.catalogoOfrecido, pedidos: ficha.pedidos, qrCarrito: ficha.qrCarrito.length, ultimoMs: ficha.ultimoMs, ahora: ahora, nombraPieza: (vxCz.puntuar(textoDelTurno, vendibles) || []).length > 0 }); if (atajo !== null) return salir(atajo); if (pideTienda) textoDelTurno = pTienda.resto; const cPago = { base: base, cobro: cobro, mercado: ceMercadoDePrefijo(from) || 'BO' }; const pago = !t.seleccionId && ficha.carrito.length > 0 && ficha.aliasPedidoId === '' && !vxQrAbierto({ ficha: ficha, cobro: cobro, ahora: ahora }) && qdPreguntaPago(vcNorm(textoDelTurno)) && vxPreguntaMedioPago(textoDelTurno, cPago) !== 'otro' ? (cPago.mercado === 'AR' ? ctFrase(ctPlantilla(vdDato('frasesSalida'), base.tratamiento === 'usted' ? 'g.pagoArUsted' : 'g.pagoArTu'), {}) : qdTextoPago(cobro && cobro.modo === 'real' ? 'qr' : '', base.tratamiento === 'usted')) : ''; if (pago !== '' && vxNs.lineasDelSitio(textoDelTurno, vendibles).length === 0 && !qdTraeCompra(vcNorm(textoDelTurno), (vxCz.puntuar(textoDelTurno, vendibles) || []).length > 0)) return salir({ tipo: 'dato', dato: 'pago', datoTexto: pago, ubicacion: pTienda.ubicacion, horario: pTienda.horario });   // La pregunta por el pago con un pedido en curso la contesta el código según lo cargado y conserva el paso pendiente: en los pasos de datos el texto del modelo no sale (reclamo del comercio, 15/12/2026). Con una compra en el mismo mensaje atiende el modelo y el texto del pago va antepuesto.
const qd0 = !t.seleccionId && vxNs.lineasDelSitio(textoDelTurno, vendibles).length === 0 && !vxPreguntaProcedimiento(textoDelTurno) ? qdConsulta(vcNorm(textoDelTurno.replace(NS_LEYENDA_SITIO, ' ')), textoDelTurno.replace(NS_LEYENDA_SITIO, ' '), ficha.pedidos > 0 || ficha.qrCarrito.length > 0 || ficha.aliasPedidoId !== '') : ''; const aparte = !t.seleccionId && qdIncluyeEnvio(vcNorm(textoDelTurno)) ? vdTextoFijo('d.envioAparte') + ' ' : ''; const qd = libre && qd0 === 'envios' && aparte === '' && /\b(?:potosi|la paz|cochabamba|santa cruz|sucre|tarija|oruro|beni|pando|trinidad|cobija)\b/.test(vcNorm(textoDelTurno)) ? '' : qd0; const lugarEnvio = qd === 'envios' ? atLugarDeEnvio(textoDelTurno, vdDato('catalogoExterno').lugaresDeEnvio, evDestino(vcNorm(textoDelTurno), vdDato('catalogoExterno').lugaresDeEnvio), ceMercadoDePrefijo(from) || 'BO', vcNorm) : ''; /* batería de Silvana CB-26 (20/12/2026): «Asén envío a bueno aire» nombra Buenos Aires aunque la escriba con una falta; el lugar sale solo de la lista del comercio, nunca por defecto */ const qdEnvio0 = qdSinPreguntaFinal(etTextoDeConsulta(qd, vcNorm(textoDelTurno), base.tratamiento === 'usted', { lugaresPorMercado: vdDato('catalogoExterno').lugaresDeEnvio, claves: { AR: 'Argentina', BO: 'Bolivia' }, frase: (k) => vdFrase(k, { LUGAR: lugarEnvio }) }) || (qd === 'envios' && qdTexto(qd, vdDato('textos')) !== '' ? vdFrase('d.envio' + (ceMercadoDePrefijo(from) === 'AR' ? 'Argentina' : 'Bolivia') + (base.tratamiento === 'usted' ? 'Usted' : 'Tu'), { LUGAR: lugarEnvio }) : '')); /* 21/12/2026 (conversación real del 20/12, «Hacen envios?» con el pedido vacío): el texto de envíos del comercio sale SIN su pregunta final (pieza común `qdSinPreguntaFinal`): la única pregunta del mensaje es la del código (la fija, el paso o la oferta de cotizar) */ const costoEnvio = !t.seleccionId && qdCostoDeEnvio(vcNorm(textoDelTurno)), pideCostoEnvio = qd === 'envios' && costoEnvio; const qdEnvio = qdEnvio0 !== '' ? aparte + qdEnvio0 + (pideCostoEnvio ? ' ' + vdFrase('d.envioCotizar' + (base.tratamiento === 'usted' ? 'Usted' : 'Tu'), {}) : '') : ''; /* batería de Silvana CB-31 (20/12/2026): quien pregunta CUÁNTO cuesta el envío recibe, tras el dato del comercio, la oferta de cotizar con recepción o seguir con los datos; la respalda el código: quien acepta («recepción», «cotízalo») pasa con recepción (`vxQuiereHablar`) y si el modelo promete pasarlo, `vxPrometeGestion` lo convierte en el pase real (aviso + botón) */ if (costoEnvio && !qdTraeCompra(vcNorm(textoDelTurno), (vxCz.puntuar(textoDelTurno, vendibles) || []).length > 0) && (vxQrAbierto({ ficha: ficha, cobro: cobro, ahora: ahora }) || (ficha.carrito.length === 0 && (ficha.aliasEstado === 'pedido' || ficha.aliasEstado === 'abierto')))) return salir({ tipo: 'derivar', motivo: 'envio_a_cotizar', sinVentana: true, datoTexto: aparte.trim() }); if (!t.seleccionId && !costoEnvio && esAr && qdPideDomicilio(vcNorm(textoDelTurno), textoDelTurno) && (vxCz.puntuar(textoDelTurno, vendibles) || []).length === 0) { const politica = vdDato('textos')['d.domicilioAr']; return salir(politica ? { tipo: 'dato', dato: 'envios', datoTexto: politica } : { tipo: 'derivar', motivo: 'domicilio', sinVentana: true }); }   /* auditoría de la comercial (23/12/2026, punto 4b): con el pedido ya confirmado (QR abierto, o pedido de Argentina anotado) el costo exacto lo cotiza recepción; el pedido, la entrega y el QR no se tocan */ if (qd === 'seguimiento') return salir({ tipo: 'derivar', motivo: 'seguimiento', sinVentana: true, datoTexto: qdTextoSeguimiento(pedConNombres(ficha.qrCarrito, vendibles)) }); const qdCompra = qd !== '' && qdTraeCompra(vcNorm(textoDelTurno), (vxCz.puntuar(textoDelTurno, vendibles) || []).length > 0), qdAntes = qdCompra ? { datoClave: qd, datoTexto: (qdEnvio || qdTexto(qd, vdDato('textos'))) } : pago !== '' ? { datoTexto: pago } : {}; if (qd !== '' && !qdCompra) return (qdEnvio || qdTexto(qd, vdDato('textos'))) !== '' ? salir({ tipo: 'dato', dato: qd, datoTexto: (qdEnvio || qdTexto(qd, vdDato('textos'))), ubicacion: pTienda.ubicacion, horario: pTienda.horario }) : salir({ tipo: 'derivar', motivo: 'quiere_hablar', sinVentana: true });   // B9, B15 y B20 (15/12/2026, pieza común `consultas-del-cliente.js`): envíos y confianza con el TEXTO del comercio (sin modelo); «¿cómo va mi pedido?» dice lo que el código sabe y pasa con recepción. Sin el dato: recepción
// `textoNota`: el texto CRUDO del mensaje (la entrada común borra «<>&»): solo para leer la línea «Nota:» del mensaje pegado, que se limpia después con `vxLimpiarNota`. Nunca va al modelo. Es el ÚNICO camino por el que la nota llega a «Armar mensajes» (el texto del turno, `plan.textoCliente`, va SIN ella); en una nota de voz es su transcripción cruda.
const textoNota = t.categoria === 'conversacion' && !t.seleccionId ? Array.from(String(t.texto || '')).slice(0, 3000).join('') : (esAudio ? textoCrudo : '');
const notaPegada = !t.seleccionId && vxNs.lineasDelSitio(textoDelTurno, vendibles).length > 0 ? vxNs.notaDelSitio(textoNota, 500).trim() : ''; const contexto = { cfg: cfg, base: base, plan: { textoCliente: notaPegada === '' ? textoDelTurno : textoDelTurno + '\n' + vdFrase('f.notaDelCarritoAlModelo', { NOTA: notaPegada }) }, ficha: ficha, vendibles: vendibles, vendiblesOtroMercado: vxOtrosVendibles(from, ahora, base, textoDelTurno), modos: vxModos(base), ahora: ahora, mercado: (ceMercadoDePrefijo(from) || 'BO'), respCatalogo: tiendaResp, from: from };   // ajuste n.º 2 (carrito pegado del sitio con «Nota:»): la nota va al modelo como texto del cliente, igual que la del carrito del catálogo web
return salir(Object.assign(pideTienda ? { tipo: 'modelo', ubicacion: pTienda.ubicacion, horario: pTienda.horario, textoCompleto: texto, textoNota: textoNota } : (intencion ? { tipo: 'modelo', adjunto: { cats: intencion.cats }, textoNota: textoNota } : { tipo: 'modelo', textoNota: textoNota }), qdAntes, notaPegada !== '' ? { notaCarrito: notaPegada } : {}, grupoCompuesto ? { grupo: true } : {}, sqQr === 'pregunta' ? { qrPregunta: true } : {}, intencionCruda && !intencion && intencionCruda.resto === '' && Array.isArray(intencionCruda.faltan) && intencionCruda.faltan.length > 0 ? { catalogoSiFalla: { vista: intencionCruda.vista, cats: intencionCruda.cats, faltan: intencionCruda.faltan, agotado: typeof intencionCruda.agotado === 'string' ? intencionCruda.agotado : '', continuar: intencionCruda.continuar } } : {}),{ llamarModelo: true, cuerpoModelo: vxCuerpoModelo(contexto) });
