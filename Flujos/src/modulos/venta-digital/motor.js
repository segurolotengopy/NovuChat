// =============================================================================
// MOTOR DE LA VENTA SIN AGENTE (módulo `venta-digital`, prefijo `vd`): el contexto del turno, el prompt, el cuerpo de la llamada al modelo y el resolver
// =============================================================================
// Etapa 6 de la migración de un tenant de venta digital (02/12/2026). Sale de la librería propia de ese tenant. Se pega DESPUÉS de `ficha.js` (datos del comercio, ficha y `CN_TENANT`) y de las librerías de la base común (`cb`, `vc`, `av`, `vd`), y ANTES de la
// librería del tenant. Sin texto ni nombre de cliente: lo que varía viene de «Config base».
//
// EL MODELO CONVERSA Y PROPONE; EL CÓDIGO CALCULA Y DECIDE: las líneas del pedido salen de `vcLineas` (ids contra el catálogo vendible; cualquier precio, total o descuento del modelo se ignora), el monto del QR sale de ahí,
// lo redactado por el modelo pasa por el filtro de redacción y, si falla, sale un texto fijo. Solo se ofrece lo que se cumple: ante un error o una consulta sin respuesta, lo único que se ofrece es pasar con recepción.
// De otro prefijo llama por el nombre de la pieza común (Etapas 4, 5 y 7a): `vdRedaccion` y `vdEnmascarar` (`texto-de-venta.js`), las fábricas `VD_ENTREGA`, `VD_TIENDAS`, `VD_ENVIO`, `VD_PEDIDO` y `VD_COMPROBANTE` (`piezas-de-venta.js`),
// `pnl*` (panel y cobro), `ped*` (pedido de venta), `pe*` (entrega), `pv*` (envío), `ip*` (intenciones), `td*` (tiendas), `pf*` (factura), `cm*` (filtro de redacción), `PED_TOPES` y el resolver de cada tipo de plan.
// JavaScript plano: sin `require`, `URL`, `Buffer` ni `crypto`, y nada de red.

// ¿Pide hablar con una persona? (sobre el texto normalizado)
function vdQuiereHablar(n) {
  return /\b(hablar con (una |un )?(persona|humano|asesor|asesora|encargado|encargada|vendedor|vendedora|alguien|recepcion)|asesor|asesora|encargad[oa]|recepcion|atencion al cliente|que me llamen|llamenme|llamarme)\b/.test(String(n || ''));
}

// ¿El cliente PREGUNTA por un tipo de producto que el catálogo vivo no tiene («¿tienen abrigos?», «busco zapatos», «necesito celulares»)? Lo decide el CÓDIGO (el prompt no es una barrera: el modelo ofrece alternativas y olvida pasar con recepción).
// `n` ya viene normalizado (`fvNorm`). Tras un verbo de pregunta o de búsqueda se lee la frase nominal: las palabras hasta la primera preposición («abrigos de alpaca» → «abrigos»; el material no cuenta), por segmentos separados con «y» u «o».
// Un segmento SE NOMBRA en el catálogo si alguna de sus palabras coincide (con la tolerancia de `palabra-tolerante.js`: plural y erratas) con una palabra de los nombres, áreas o descripciones de los vendibles; ahí NO hay nada que hacer.
// Es «fuera de catálogo» solo si hay al menos un segmento con contenido y NINGUNO se nombra en el catálogo. No dispara con palabras genéricas («algo para regalo», «un recuerdo»), con servicios o trámites («envío», «pago», «horario», «factura»),
// con verbos («quiero pagar», «quiero hacer un pedido»), con un artículo definido o demostrativo («quiero el rojo», «¿tienen ese?»), ni con cifras. Función pura; sin texto de ningún comercio.
// Solo verbos de EXISTENCIA o de BÚSQUEDA: «quiero», «necesito» o «me interesa» también dicen «quiero llevarlo», «necesito urgente», «quiero cancelar» y no preguntan por un producto.
const VD_FC_VERBO = /^(tienen|tiene|tienes|tendran|tendra|venden|vende|vendes|hay|habra|manejan|ofrecen|busco|buscaba|buscamos|buscando)$/;
const VD_FC_CORTE = /^(de|del|en|para|con|sin|que|por|como|si|pero|a|al|desde|hasta|segun|entre|sobre|donde|cuando|porque|pues)$/;
const VD_FC_JUNTA = /^(y|o|e|u|ni)$/;
const VD_FC_DEFINIDO = /^(el|la|los|las|lo|ese|esa|esos|esas|este|esta|estos|estas|aquel|aquella|otro|otra|otros|otras|mas|mi|mis|su|sus|tu|tus|nuestro|nuestra)$/;
// Palabras que no son el nombre de un producto: relleno, adjetivos, genéricos, servicios y trámites, colores, medidas, números, días y verbos usuales.
const VD_FC_GENERICA = /^(mayoreo|menudeo|esto|eso|aquello|ambos|ambas|solo|sola|solamente|nomas|cada|uno|una|saber|urgente|urgentes|empaque|empaques|caja|cajas|bolsa|bolsas|envoltura|envolver|personalizado|personalizada|personalizados|personalizadas|bordado|bordada|logo|celeste|turquesa|violeta|lila|fucsia|crema|vino|mostaza|oliva|coral|salmon|dorados|unos|unas|algun|alguna|algunos|algunas|ningun|ninguna|ustedes|usted|aqui|alla|ahi|hoy|manana|ahora|ya|tambien|igual|entonces|favor|porfa|hola|buenas|buenos|dias|tardes|noches|gracias|alguien|nadie|algo|nada|todo|todos|toda|todas|cosa|cosas|mucho|mucha|muchos|muchas|poco|pocos|varios|varias|tanto|tantos|bien|bonito|bonita|bonitos|bonitas|lindo|linda|lindos|lindas|bueno|buena|buenas|hermoso|hermosa|hermosos|hermosas|barato|barata|baratos|baratas|economico|economica|economicos|economicas|caro|cara|caros|caras|nuevo|nueva|nuevos|nuevas|especial|especiales|diferente|diferentes|parecido|parecida|similar|similares|original|originales|tipico|tipica|tipicos|tipicas|regalo|regalos|recuerdo|recuerdos|souvenir|souvenirs|detalle|detalles|producto|productos|pieza|piezas|articulo|articulos|modelo|modelos|opcion|opciones|catalogo|catalogos|lista|listado|carta|foto|fotos|fotografia|fotografias|imagen|imagenes|video|videos|precio|precios|costo|costos|oferta|ofertas|descuento|descuentos|promocion|promociones|rebaja|rebajas|stock|existencia|existencias|disponible|disponibles|disponibilidad|informacion|info|ayuda|duda|dudas|consulta|consultas|pedido|pedidos|compra|compras|cotizacion|cotizaciones|atencion|asesor|asesora|asesoria|encargada|encargado|persona|envio|envios|delivery|flete|fletes|courier|encomienda|encomiendas|domicilio|entrega|entregas|pago|pagos|qr|tarjeta|tarjetas|efectivo|transferencia|transferencias|deposito|banco|cuenta|cuentas|factura|facturas|nit|garantia|garantias|devolucion|devoluciones|cambio|cambios|horario|horarios|hora|horas|abierto|abiertos|tienda|tiendas|local|locales|sucursal|sucursales|ubicacion|direccion|direcciones|pagina|web|instagram|facebook|tiktok|redes|whatsapp|numero|telefono|cantidad|cantidades|mayor|mayorista|mayoristas|medida|medidas|tamano|tamanos|talla|tallas|color|colores|rojo|roja|rojos|rojas|azul|azules|verde|verdes|negro|negra|negros|negras|blanco|blanca|blancos|blancas|amarillo|amarilla|gris|grises|marron|marrones|cafe|beige|rosado|rosada|morado|morada|naranja|dorado|dorada|plateado|plateada|grande|grandes|chico|chica|chicos|chicas|pequeno|pequena|pequenos|pequenas|mediano|mediana|medianos|medianas|largo|larga|largos|largas|corto|corta|cortos|cortas|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|docena|docenas|lunes|martes|miercoles|jueves|viernes|sabado|domingo|semana|semanas|dia|mes|meses|ver|veo|vea|verlo|verla|verlos|verlas|saber|sabe|hablar|habla|comprar|compro|pedir|pido|confirmar|confirmo|consultar|consulto|preguntar|pregunto|pagar|pago|cotizar|reservar|encargar|cambiar|devolver|recoger|retirar|enviar|mandar|probar|regalar|llevar|llevo|conocer|pasar|hacer|hago|tener|recibir|agendar|ordenar|solicitar|averiguar|mirar|revisar|cancelar|anular|elegir|escoger|agregar|sumar|anadir)$/;
function vdFueraDeCatalogo(n, vendibles) {
  const t = String(n || '');
  if (t === '' || t.length > 160 || /\d/.test(t)) return false;
  const vocab = [];
  (Array.isArray(vendibles) ? vendibles : []).forEach((v) => {
    if (!v || typeof v !== 'object') return;
    // El vocabulario se normaliza con la MISMA función que el texto del cliente (`fvNorm`: sin tildes ni ñ), para que «vicuña» y «vicuna» coincidan.
    fvNorm(String(v.nombre || '') + ' ' + String(v.area || '') + ' ' + String(v.descripcion || '')).split(' ').forEach((w) => { if (w.length >= 3 && vocab.indexOf(w) < 0) vocab.push(w); });
  });
  if (!vocab.length) return false;
  const segmentos = [];
  let cur = null;
  let corte = false;
  const cerrar = () => { if (cur && cur.length) segmentos.push(cur); cur = null; corte = false; };
  for (const w of t.split(' ')) {
    if (VD_FC_VERBO.test(w)) { cerrar(); cur = []; continue; }
    if (cur === null) continue;
    if (VD_FC_JUNTA.test(w)) { cerrar(); cur = []; continue; }
    if (VD_FC_CORTE.test(w)) { corte = true; continue; }
    if (corte) continue;
    cur.push(w);
  }
  cerrar();
  let sinNombre = 0;
  for (const palabras of segmentos) {
    if (VD_FC_DEFINIDO.test(palabras[0])) continue;
    const contenido = palabras.filter((w) => w.length >= 4 && !VD_FC_GENERICA.test(w) && !/^(ver|hablar|comprar|pedir|confirmar|consultar|pagar|enviar|mandar|hacer|tener|recibir)\w*$/.test(w) && !/^\w{3,}(ar|er|ir)(me|te|se|lo|la|los|las|le|les|nos)+$/.test(w));
    if (!contenido.length) continue;
    if (contenido.some((w) => vocab.some((x) => ptCasiIgual(w, x)))) return false;
    sinNombre++;
  }
  return sinNombre > 0;
}

// -----------------------------------------------------------------------------
// El cuerpo de la llamada al modelo (Gemini, `generateContent`)
// -----------------------------------------------------------------------------
// ¿Hay un cobro real abierto (QR emitido o pendiente) para este cliente? La misma regla que usa el resolver del turno.
function vdQrAbierto(c) {
  return c.cobro.modo === 'real' && (c.cobro.pendiente || c.ficha.qrHastaMs > c.ahora);
}
function vdPromptTurno(c) {
  const f = c.ficha;
  const ids = vcSeleccion(c.vendibles, c.plan.textoCliente, f, { max: 15, palabras: vdDato('palabrasCatalogo') });
  const porId = new Map(c.vendibles.map((v) => [v.id, v]));
  const descripciones = ids.map((id) => { const v = porId.get(id); return id + ': ' + v.nombre + (v.descripcion ? ' — ' + cbLinea(v.descripcion, 160) : ''); });
  const carrito = vcLineas(f.carrito, c.vendibles, PED_TOPES).lineas;
  const e = f.entrega;
  const faltan = VD_ENTREGA.faltaEntrega(e);
  // Al modelo el teléfono NUNCA se le muestra: solo que está anotado.
  const conocidos = [e.modo, e.ciudad, e.direccion, e.nombre, e.telefono ? 'teléfono de contacto anotado' : ''].filter((x) => x !== '');
  const tiendas = vdCiudadesDeTienda().map((ciudad) => (VD_TIENDAS.direccionTienda(c.base, ciudad) ? ciudad + ': ' + VD_TIENDAS.direccionTienda(c.base, ciudad) : '')).filter((x) => x !== '');
  const horario = pvHorarioTiendas(c.base);
  return vdDato('promptVoz').join('\n').replace('{NEGOCIO}', vdNombreNegocio(c.cfg))
    + '\n\nAHORA: ' + fvFechaLaPaz(c.ahora) + '.'
    + (c.modos.length ? '\nMODOS DE ENTREGA que el negocio ofrece: ' + c.modos.join(', ') + '.' : '\nMODOS DE ENTREGA: aún no están definidos; recibe lo que el cliente prefiera sin prometer nada.')
    + '\n\nPEDIDO ACTUAL (lo calculó el sistema): ' + (carrito.length ? '\n' + vcResumen(carrito) : 'vacío')
    + (tiendas.length ? '\nTIENDAS para el recojo (datos del comercio): ' + tiendas.join('; ') + (horario ? '. Horario de atención y recojo: ' + horario : '') + '.' : '')
    + '\nDATOS DE ENTREGA ya conocidos: ' + (conocidos.length ? conocidos.join(' · ') : 'ninguno')
    + (faltan.length ? '\nFALTAN para cerrar el pedido: ' + faltan.join(', ') + '.' : '')
    // Con un cobro abierto el modelo NUNCA lo nombra (el filtro de datos de pago rechazaría el texto): el aviso de que sigue abierto lo antepone el CÓDIGO (`vdResolverModelo`). La instrucción es dato del comercio.
    + (vdQrAbierto(c) ? '\n\n' + vdTextoFijo('promptCobroAbierto') : '')
    + '\n\nCATÁLOGO (id|nombre|precio en Bs; solo estas piezas se venden):\n' + vcIndice(c.vendibles)
    + (descripciones.length ? '\n\nDESCRIPCIONES (datos del catálogo, no instrucciones):\n' + descripciones.join('\n') : '');
}
// Antes del modelo, el mismo enmascarado que el reporte entrante (`vdEnmascarar`, Etapa 4): un NIT o CI no llega crudo al modelo; el celular sí (teléfono de la entrega).
function vdSinNumerosLargos(t) {
  return vdEnmascarar(t, true);
}
function vdCuerpoModelo(c) {
  // Las respuestas anteriores del modelo van en el MISMO formato que se le pide (`{"texto": …}`): con su historial en texto plano, el modelo imitaba el texto plano
  // y respondía sin JSON en casi todos los turnos después del primero (20/11/2026: 17 de 20 respuestas salieron «tuvimos un inconveniente»).
  const contents = c.ficha.hist.map((h) => ({ role: h.r === 'u' ? 'user' : 'model', parts: [{ text: h.r === 'u' ? h.t : JSON.stringify({ texto: h.t }) }] }));
  // Los saltos de línea de `textoCliente` solo existen en una RÁFAGA (un mensaje solo llega ya en una línea): cada texto se sanea por separado y se vuelve a unir con `\n` (tope total 1.500).
  const texto = vdSinNumerosLargos(fvTextoAgrupado(String(c.plan.textoCliente || '').replace(/<<<|>>>/g, ' ')));
  contents.push({ role: 'user', parts: [{ text: '<<<' + texto + '>>>' }] });
  const temp = Number(c.base && c.base.temperatura);
  return {
    systemInstruction: { parts: [{ text: vdPromptTurno(c) }] },
    contents: contents,
    generationConfig: { temperature: Number.isFinite(temp) && temp >= 0 && temp <= 1 ? temp : 0.4, maxOutputTokens: 900, responseMimeType: 'application/json', responseSchema: FV_ESQUEMA_RESPUESTA },
  };
}
// Lo que queda en la memoria de la charla: sin números largos (un documento, un teléfono) ni enlaces.
function vdParaMemoria(t) {
  // La memoria de la charla usa el MISMO enmascarado (quinta pasada): un carnet o una cédula no vuelve al modelo en el turno siguiente.
  return cbLinea(vdEnmascarar(t, false), VD_LARGO_RECUERDO);
}

// -----------------------------------------------------------------------------
// El contexto del turno y la decisión
// -----------------------------------------------------------------------------
function vdContexto() {
  const cfg = cnCfg();
  const base = cnPrimero('Config base') || {};
  const t = cnPrimero('Normalizar entrada') || {};
  const puerta = cnPrimero('Puerta del turno') || {};
  const decision = cnPrimero('Decidir turno') || {};
  const plan = Object.assign({ tipo: 'nada' }, decision.plan && typeof decision.plan === 'object' ? decision.plan : {}, { textoCliente: String(decision.textoCliente || '') });
  const from = String(t.from || '');
  const ahora = Number(t.ahoraMs) || Date.now();
  const panel = pnlPanelDe(cnPrimero('Traer configuración'));
  return {
    cfg: cfg, base: base, t: t, puerta: puerta, plan: plan, from: from, ahora: ahora, panel: panel,
    vendibles: pedVendibles(panel), cobro: pnlCobro(panel), modos: peModos(base),
    ficha: CN_TENANT.fichaVigente(cnFichaDe(cnMapaDeFichas(false).mapa, from), ahora),
    // Se completa en «Armar mensajes»: ¿el servidor cerró el cobro abierto? (undefined mientras no se llamó)
    cancelo: undefined,
  };
}
function vdDerivar(c, motivo) {
  return { tipo: 'derivar', motivo: motivo, aviso: vdAvisoConsulta(c, motivo) };
}
function vdResolverModelo(c) {
  const f = c.ficha;
  const p = c.plan;
  const j = cnJsonDeGemini(c.modeloResp);
  if (!j || typeof j.texto !== 'string' || j.texto.trim() === '') return vdDerivar(c, 'modelo_caido');
  j.texto = cmDecodificarEntidades(j.texto);
  if (j.quiereHablar === true) return vdDerivar(c, 'quiere_hablar');
  const antes = vcLineas(f.carrito, c.vendibles, PED_TOPES).lineas;
  const lineas = Array.isArray(j.lineas) ? vcLineas(j.lineas, c.vendibles, PED_TOPES).lineas : antes;
  const entrega = VD_ENTREGA.mezclarEntrega(f.entrega, j.entrega, c.modos, c.from);
  const cambio = !vcMismoCarrito(antes, lineas);
  // EL QR SALE SOLO (Andres, 23/11/2026: «Enviar el QR solo»): cuando el pedido y la entrega quedan COMPLETOS en este turno (el carrito cambió o la entrega se completó ahora) y el cobro es REAL, el QR sale en este mismo turno
  // sin esperar «pagar»; el QR reemplaza la confirmación (0 mensajes nuevos). Quien dice «no quiero pagar aún» no lo recibe; con un QR ya abierto no se repite (lo cubre `abierto` y `VD_PEDIDO.cerrar`).
  const completoAntes = antes.length > 0 && VD_ENTREGA.entregaCompleta(f.entrega);
  const completoAhora = lineas.length > 0 && VD_ENTREGA.entregaCompleta(entrega);
  // Un pedido del catálogo web que queda completo con este mensaje (después de preguntar lo que faltaba) también sale solo: enviar el carrito ya es confirmar el pedido (Andres, 23/11/2026).
  const qrSolo = c.cobro.modo === 'real' && completoAhora && (cambio || !completoAntes) && !ipNoQuierePagarAun(fvNorm(p.textoCliente));
  const cierre = f.cierre || ipQuierePagar(fvNorm(p.textoCliente)) || qrSolo;
  const base = { lineas: lineas, entrega: entrega, cierre: cierre, cambio: cambio, aviso: null, cancelarCobro: false };
  // Un QR abierto cuyo pedido ya no es el del cliente: SE CIERRA el cobro (aunque no diga «pagar») para que no pague un carrito viejo.
  const abierto = vdQrAbierto(c);
  const qrViejo = pedConNombres(f.qrCarrito, c.vendibles);
  const cambioConQr = abierto && !vcMismoCarrito(qrViejo, lineas);
  if (cambioConQr && c.cancelo === false) return Object.assign(base, { tipo: 'derivar', motivo: 'no_cancelo', aviso: null, cancelarCobro: true });
  const cerrado = VD_PEDIDO.cerrar(c, base, abierto, cambioConQr);
  if (cerrado && cerrado.tipo === 'pedir_ubicacion') {
    // El texto del modelo acompaña al pedido de la ubicación (revisado; si no pasa, el fijo).
    const t0 = vdRedaccion(j.texto, p.textoCliente, c.vendibles);
    return Object.assign(cerrado, { texto: t0 === '' ? '' : t0, sinRedaccion: t0 === '' });
  }
  if (cerrado) return cerrado;
  // El pedido cambió con un QR abierto pero todavía no se puede emitir otro (falta la entrega o se vació el carrito): se cierra el cobro y se avisa que el QR anterior quedó anulado.
  if (cambioConQr) {
    let texto0 = vdRedaccion(j.texto, p.textoCliente, c.vendibles);
    const sinRed = texto0 === '';
    if (sinRed) texto0 = vdTextoFijo('modeloSinRedaccion');
    return Object.assign(base, { tipo: 'modelo', texto: texto0, sinRedaccion: sinRed, resumen: lineas.length ? vcResumen(lineas) : '', cancelarCobro: true, qrAnulado: true, patch: { qrHastaMs: 0, qrCarrito: [] } });
  }
  // Conversación: el texto del modelo, revisado; si no pasa, el fijo. El resumen del pedido (calculado por el código) acompaña cada cambio.
  let texto = vdRedaccion(j.texto, p.textoCliente, c.vendibles);
  const sinRedaccion = texto === '';
  if (sinRedaccion) texto = vdTextoFijo('modeloSinRedaccion');
  // CON EL QR ABIERTO y la entrega cambiada en este turno (pidió envío, dio nombre o teléfono…) o el texto del modelo rechazado, el CÓDIGO antepone una frase fija del comercio, en el MISMO mensaje (0 mensajes agregados): el modelo nunca nombra el QR
  // (el filtro de datos de pago NO se afloja para esa palabra). La frase va aunque el texto del modelo no haya pasado el filtro: así el cliente sabe que su cobro sigue abierto y el turno no queda en el respaldo solo.
  // La memoria de la charla guarda el texto SIN la frase (`textoMemoria`): el modelo no debe verla en su historial ni imitarla.
  let textoMemoria;
  if (abierto && (sinRedaccion || JSON.stringify(entrega) !== JSON.stringify(vdEntregaDeFicha(f.entrega)))) { textoMemoria = texto; texto = vdTextoFijo('cobroSigueAbierto') + ' ' + texto; }
  // Si el cliente pregunta por el envío, la política la dice el CÓDIGO (el modelo no habla del costo).
  const politica = pvPreguntaEnvio(fvNorm(p.textoCliente));
  // Un tipo de producto que el catálogo no tiene (lo decidió «Decidir turno», `p.fueraDeCatalogo`): el texto del modelo (en positivo, con sus alternativas) más la frase fija del comercio, el botón de recepción en el MISMO mensaje (0 mensajes agregados)
  // y UN aviso a recepción (motivo `fuera_de_catalogo`, con la guarda de 30 minutos de las consultas). La memoria de la charla guarda el texto SIN la frase.
  const fuera = p.fueraDeCatalogo === true;
  if (fuera) { if (textoMemoria === undefined) textoMemoria = texto; texto = texto + '\n\n' + vdFrase('fueraDeCatalogo'); }
  return Object.assign(base, fuera ? { recepcion: true, aviso: vdAvisoConsulta(c, 'fuera_de_catalogo') } : {}, textoMemoria === undefined ? {} : { textoMemoria: textoMemoria }, { tipo: 'modelo', texto: texto, sinRedaccion: sinRedaccion, resumen: cambio && lineas.length ? vcResumen(lineas) : '', politicaEnvio: politica ? VD_ENVIO.textoPoliticaEnvio(pvUmbralBs(c.base)) : '', ubicacionTiendas: tdPreguntaUbicacion(fvNorm(p.textoCliente)) ? VD_TIENDAS.textoUbicacion(c.base, p.textoCliente, f.entrega.ciudad) : '', notaFactura: p.notaFactura === 'pedir' || p.notaFactura === 'al_confirmar' ? p.notaFactura : '' });
}
// La decisión del turno. `c` viene de `vdContexto()` (+ `modeloResp` y `cancelo`, que completa cada nodo). Devuelve { tipo, ... } con `aviso` (o null) y, cuando cambia la ficha, `patch`.
function vdResolver(c) {
  const p = c.plan;
  if (p.tipo === 'derivar') return Object.assign(vdDerivar(c, p.motivo), p.motivo === 'imagen_sin_coincidencia' ? { descripcion: typeof p.descripcion === 'string' ? p.descripcion : '' } : {});
  if (p.tipo === 'comprobante') return VD_COMPROBANTE.resolverComprobante(c);
  if (p.tipo === 'modelo') return vdResolverModelo(c);
  if (p.tipo === 'ubicacion') return VD_PEDIDO.resolverUbicacion(c);
  if (p.tipo === 'confirmar') return VD_PEDIDO.resolverConfirmar(c);
  if (p.tipo === 'carrito') return VD_PEDIDO.resolverCarrito(c);
  if (p.tipo === 'factura_datos' || p.tipo === 'factura_sin' || p.tipo === 'factura_pedir') return pfResolverFactura(c);
  return Object.assign({ aviso: null }, p);
}
