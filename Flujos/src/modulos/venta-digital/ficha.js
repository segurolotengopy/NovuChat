// =============================================================================
// FICHA DE VENTA DIGITAL (módulo `venta-digital`, prefijo `vd`): los datos del comercio, la ficha por teléfono y el `CN_TENANT`
// =============================================================================
// Etapa 6 de la migración de un tenant de venta digital (02/12/2026). Sale de la librería propia de ese tenant. Se pega DESPUÉS de `core/sin-agente/ficha-venta.js` (prefijo `fv`, genérico y sin dependencias), de `cobro.js` (`cb*`),
// de `core/texto/frase.js` (`ct*`) y de `pedidos/qr-del-pedido.js` (`_pqr*`), y ANTES de `motor.js`. Los nodos comunes (`_comun.js`, `cn*`) se pegan después: las funciones se resuelven al correr.
// Sin texto ni nombre de cliente: lo que varía por negocio viene de «Config base» (dato `ficha` y el resto de `datosDelTenant`) y, si falta, el flujo FALLA en voz alta (nunca sale un texto inventado ni vacío).
// De otro prefijo llama solo por su nombre actual: `peEntregaBase` y `PED_TOPES` (Etapa 5) y `ctSinRiesgo` (core).
// JavaScript plano: sin `require`, `URL`, `Buffer` ni `crypto`, y nada de red.

// -----------------------------------------------------------------------------
// LOS DATOS DEL COMERCIO: se escriben en «Config base» por el lector común (`core/datos/datos-del-tenant.mjs`), cada clave como texto JSON. Aquí solo se leen en tiempo de ejecución.
// -----------------------------------------------------------------------------
const VD_CACHE_DATOS = {};
function vdDato(clave) {
  const base = cnPrimero('Config base') || {};
  const crudo = base[clave];
  if (typeof crudo !== 'string' || crudo === '') throw new Error('Falta el dato «' + clave + '» en «Config base» (datos del comercio)');
  const previo = VD_CACHE_DATOS[clave];
  if (previo && previo.crudo === crudo) return previo.valor;
  const valor = JSON.parse(crudo);
  VD_CACHE_DATOS[clave] = { crudo: crudo, valor: valor };
  return valor;
}
// Un texto fijo del comercio (dato `textos`).
function vdTextoFijo(clave) {
  const t = vdDato('textos');
  if (typeof t[clave] !== 'string' || t[clave].trim() === '') throw new Error('Falta el texto «' + clave + '» (o está vacío) en los datos del comercio');
  return t[clave];
}
// Una intro de derivación por motivo (dato `derivacionIntros`): sin ella, error; nunca «undefined» hacia el cliente.
function vdIntro(motivo) {
  const i = vdDato('derivacionIntros');
  if (typeof i[motivo] !== 'string' || i[motivo].trim() === '') throw new Error('Falta la intro «' + motivo + '» (o está vacía) en los datos del comercio');
  return i[motivo];
}
// Un campo de texto de un dato con forma de objeto (por ejemplo `botonDerivacion`): sin él, o vacío, error.
function vdCampo(clave, sub) {
  const d = vdDato(clave);
  if (d === null || typeof d !== 'object' || typeof d[sub] !== 'string' || d[sub].trim() === '') throw new Error('Falta «' + clave + '.' + sub + '» (o está vacío) en los datos del comercio');
  return d[sub];
}
// Las opciones de cada pieza común que el flujo enciende por dato (`opcionesComunes`): cada una debe estar declarada y ser verdadera o falsa.
const VD_OPCIONES_DE = { botonDelCatalogo: ['soloTexto', 'sinAcortar'], intencionDeCatalogo: ['estrecha'], filtroDeRedaccion: ['montosDelCatalogo', 'unaExclamacion', 'sinCostoDeEnvio', 'promesasEnUsted', 'unEmoji', 'cobroAbierto'] };
// Las opciones de una pieza (dato `opcionesComunes`): sin ellas, o con una opción ausente o que no es booleana, error. Una opción ausente NUNCA vuelve en silencio a la conducta común.
function vdOpciones(pieza) {
  const nombres = VD_OPCIONES_DE[pieza];
  if (!Array.isArray(nombres)) throw new Error('Pieza común desconocida «' + pieza + '» en las opciones del comercio');
  const d = vdDato('opcionesComunes');
  const o = d !== null && typeof d === 'object' ? d[pieza] : undefined;
  if (o === null || typeof o !== 'object' || Array.isArray(o)) throw new Error('Faltan las opciones «' + pieza + '» en los datos del comercio');
  for (const k of nombres) if (typeof o[k] !== 'boolean') throw new Error('Falta la opción «' + pieza + '.' + k + '» (verdadera o falsa) en los datos del comercio');
  for (const k of Object.keys(o)) if (nombres.indexOf(k) < 0) throw new Error('La opción «' + pieza + '.' + k + '» no existe (las de esta pieza: ' + nombres.join(', ') + ')');
  return o;
}
function vdPlantilla(clave) { return ctPlantilla(vdDato('frases'), clave); } // frases con marcadores (dato `frases`): las completa `ctFrase` de core
function vdFrase(clave, valores) { return ctFrase(vdPlantilla(clave), valores === undefined ? {} : valores); }
function vdPrefijoDeFrase(clave) { return ctPrefijo(vdPlantilla(clave)); }

// El dato `ficha` del comercio: { claveFicha (la clave de su ficha en `staticData.global`), aceptaUbicacion (¿lee el pin de WhatsApp?) }. Las letras del código «XXX-AAMMDD-NNN» que asigna el servidor son el dato
// `codigosDelPedido.prefijo` y las ciudades con tienda, `tiendas.ciudades[].nombre`. Sin ellos, o con una forma rara, error en voz alta.
function vdFormaCodigoPedido() {
  const d = vdDato('codigosDelPedido');
  const p = d !== null && typeof d === 'object' ? d.prefijo : undefined;
  if (typeof p !== 'string' || !/^[A-Z]{2,6}$/.test(p)) throw new Error('Falta «codigosDelPedido.prefijo» (de 2 a 6 letras mayúsculas) en los datos del comercio');
  return p + '-\\d{6}-\\d{3}';
}
function vdCiudadesDeTienda() {
  const d = vdDato('tiendas');
  const c = d !== null && typeof d === 'object' ? d.ciudades : undefined;
  if (!Array.isArray(c) || c.some((x) => x === null || typeof x !== 'object' || typeof x.nombre !== 'string' || x.nombre.trim() === '')) throw new Error('Faltan «tiendas.ciudades» (lista de ciudades con nombre) en los datos del comercio');
  return c.map((x) => x.nombre);
}

// «PEDIDO CONFIRMADO» (decisión 1 de Andres, 18/11/2026): la red común `CB_PROHIBIDAS` prohíbe «confirmad» y NO se cambia. Excepción ACOTADA: solo la frase fija EXACTA
// que arma el CÓDIGO al comienzo del texto del comprobante que coincide («Pedido confirmado.» o «Pedido confirmado <CÓDIGO>.»), y solo cuando quien llama pasa este permiso,
// que es un objeto (ningún texto del modelo ni del cliente puede fabricarlo). Se quita SOLO esa frase y el resto del texto se prueba entero contra la red.
const VD_PERMISO_CONFIRMADO = Object.freeze({ permiso: 'pedido-confirmado' });
// Sale de `frases.pedidoConfirmado` (un `{CODIGO}`, ningún otro marcador). LISTA CERRADA: solo con la plantilla de hoy (con `{CODIGO}` vacío y canonizada, «pedido confirmado.») hay permiso; con otra, null y decide la red completa. Con permiso, el filtro prueba el texto ENTERO, neutralizando solo el comienzo.
function vdFraseConfirmado() {
  const plantilla = vdPlantilla('pedidoConfirmado');
  const expresion = ctComoExpresion(plantilla, { CODIGO: '(?: ' + vdFormaCodigoPedido() + ')?' });
  return cbCanon(plantilla.replace('{CODIGO}', '')) === 'pedido confirmado.' ? expresion : null;
}

// -----------------------------------------------------------------------------
// LA FICHA por teléfono (`staticData.global.<claveFicha>[<messages[0].from>]`), 48 horas. NUNCA guarda un NIT ni un CI (el documento de facturación no tiene dónde vivir aquí).
//   catalogoOfrecido (ya se le ofreció el botón del catálogo en esta conversación: se ofrece UNA vez, en el mismo mensaje del saludo, del anuncio o de la primera pregunta por una pieza),
//   v, ultimoMs (cuándo escribió por última vez), ultimosIds (últimos ids de mensaje de Meta: repetidos), turnos, saludado, fueraDePaisMs (cuándo se le envió el texto de otro país),
//   carrito (lo que el cliente va pidiendo: SOLO {id, cantidad, detalle}; los precios y el total se recalculan con el catálogo en cada turno), entrega ({modo, ciudad, direccion, nombre, telefono, ubicacion}; en el recojo `ciudad` es la tienda; fichas viejas sin `telefono` se leen con ''; `ubicacion` es {lat,lng} del pin de WhatsApp o null),
//   ultimoPedido ({codigo, ref, ms, factura}: el último pedido confirmado, para el segundo aviso con los datos de factura; `factura` es 'pedida', 'dada' o 'sin'; NUNCA la razón social ni el NIT),
//   cierre (dijo que quiere pagar), pedidos (contador para el id del pedido), qrHastaMs (guarda del QR abierto: lo dice el servidor; esto evita abrir dos seguidos), qrCarrito (el carrito CON precios del QR emitido,
//   para saber si cambió), comprobanteMs, mostrados (ids de los productos de los que se habló), hist (memoria de la charla, sin números largos) avisoConsultaMs (a lo más una consulta al comercio cada 30 minutos) e imagenFrenoHastaMs (hasta cuándo se frena la ráfaga de imágenes sin coincidencia; ausente = sin freno).
// -----------------------------------------------------------------------------
const VD_PEDIDO_SIN_COBRO_MS = 24 * 60 * 60 * 1000; // cuánto vale la marca `pedidoSinCobroMs` (solo la hora en que se cerró un pedido sin QR; ausente = ninguno)
const VD_RECUERDOS = 15;          // mensajes de la charla que el modelo recuerda
const VD_LARGO_RECUERDO = 200;    // caracteres por mensaje recordado
function vdUltimoPedido(v) {
  const x = v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  if (!x) return null;
  const forma = vdFormaCodigoPedido();
  const codigo = typeof x.codigo === 'string' && new RegExp('^' + forma + '$').test(x.codigo) ? x.codigo : '';
  const ref = typeof x.ref === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(x.ref) ? x.ref : '';
  const factura = ['pedida', 'dada', 'sin'].indexOf(x.factura) >= 0 ? x.factura : '';
  if (!factura) return null;
  return { codigo: codigo, ref: ref, ms: fvNumero(x.ms), factura: factura };
}
function vdFichaBase() {
  return {
    v: 2, ultimoMs: 0, ultimosIds: [], turnos: 0, saludado: false, fueraDePaisMs: 0, catalogoOfrecido: false,
    carrito: [], entrega: peEntregaBase(), cierre: false, pedidos: 0, qrHastaMs: 0, qrCarrito: [], comprobanteMs: 0, mostrados: [], hist: [], avisoConsultaMs: 0, ultimoPedido: null, avisoComprobanteMs: 0, desdeCatalogo: false,
  };
}
// El carrito de la ficha: solo {id, cantidad, detalle}, con la forma de un id del catálogo y una cantidad entera de 1 a 99 (los topes del pedido, `PED_TOPES`). Lo demás se descarta.
function vdCarritoDeFicha(v) {
  return (Array.isArray(v) ? v : []).slice(0, PED_TOPES.maxLineas).filter((l) => l && typeof l === 'object' && typeof l.id === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(l.id) && Number.isInteger(l.cantidad) && l.cantidad > 0 && l.cantidad <= PED_TOPES.maxCantidad)
    .map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: typeof l.detalle === 'string' ? cbLinea(l.detalle, 120) : '' }));
}
// El carrito con precios (el del QR emitido): lo justo para compararlo con `vcMismoCarrito`.
function vdCarritoConPrecios(v) {
  return (Array.isArray(v) ? v : []).slice(0, PED_TOPES.maxLineas).filter((l) => l && typeof l === 'object' && typeof l.id === 'string' && Number.isInteger(l.cantidad) && l.cantidad > 0 && Number.isSafeInteger(l.precioCentavos) && l.precioCentavos > 0)
    .map((l) => ({ id: l.id, cantidad: l.cantidad, precioCentavos: l.precioCentavos, detalle: typeof l.detalle === 'string' ? cbLinea(l.detalle, 120) : '' }));
}
function vdEntregaDeFicha(v) {
  const e = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const campo = (x, max) => (typeof x === 'string' ? cbLinea(x, max) : '');
  // El teléfono de contacto: solo dígitos, de 8 a 15; cualquier otra cosa es ''.
  const tel = typeof e.telefono === 'string' ? e.telefono : '';
  // El nombre del pedido anterior, por confirmar (`peEntregaTrasPedido`), y el turno en que se preguntó: solo mientras no hay un nombre de este pedido.
  const propuesto = campo(e.nombre, 60) === '' ? campo(e.nombrePropuesto, 60) : '';
  const porConfirmar = !peNombreCompleto(propuesto) ? {} : Object.assign({ nombrePropuesto: propuesto }, Number.isInteger(e.nombrePreguntado) && e.nombrePreguntado > 0 ? { nombrePreguntado: e.nombrePreguntado } : {});
  return { modo: campo(e.modo, 40), ciudad: campo(e.ciudad, 40), direccion: campo(e.direccion, 120), nombre: campo(e.nombre, 60), telefono: /^\d{8,15}$/.test(tel) ? tel : '', ubicacion: /* _pqrUbicacion: interna; pasa a pública en la próxima regeneración */ _pqrUbicacion(e.ubicacion), ...(e.dirCat === true ? { dirCat: true } : {}), ...porConfirmar };
}
// La ficha vigente de un teléfono: si pasó el olvido, es una ficha nueva.
function vdFichaVigente(e, ahoraMs) {
  const base = vdFichaBase();
  if (!e || typeof e !== 'object' || Array.isArray(e)) return base;
  const ultimo = Number.isFinite(e.ultimoMs) && e.ultimoMs > 0 ? e.ultimoMs : 0;
  if (ultimo && ahoraMs - ultimo > FV_OLVIDO_MS) return base;
  return {
    v: 2,
    ultimoMs: ultimo,
    ultimosIds: fvIdsDeFicha(e.ultimosIds),
    turnos: Number.isFinite(e.turnos) && e.turnos > 0 ? Math.floor(e.turnos) : 0,
    saludado: e.saludado === true,
    fueraDePaisMs: fvNumero(e.fueraDePaisMs),
    catalogoOfrecido: e.catalogoOfrecido === true,
    carrito: vdCarritoDeFicha(e.carrito),
    entrega: vdEntregaDeFicha(e.entrega),
    cierre: e.cierre === true,
    pedidos: fvNumero(e.pedidos, 100000),
    qrHastaMs: fvNumero(e.qrHastaMs),
    qrCarrito: vdCarritoConPrecios(e.qrCarrito),
    comprobanteMs: fvNumero(e.comprobanteMs),
    mostrados: (Array.isArray(e.mostrados) ? e.mostrados : []).filter((x) => typeof x === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(x)).slice(-15),
    hist: (Array.isArray(e.hist) ? e.hist : []).filter((x) => x && (x.r === 'u' || x.r === 'm') && typeof x.t === 'string' && x.t !== '').map((x) => ({ r: x.r, t: x.t.slice(0, VD_LARGO_RECUERDO) })).slice(-VD_RECUERDOS),
    avisoConsultaMs: fvNumero(e.avisoConsultaMs),
    ultimoPedido: vdUltimoPedido(e.ultimoPedido),
    avisoComprobanteMs: fvNumero(e.avisoComprobanteMs),
    // El pedido en curso viene del catálogo web: mientras sea así, completar la entrega NO emite el QR por sí solo (el paso final es `pedCarritoListoParaConfirmar`).
    desdeCatalogo: e.desdeCatalogo === true,
    ...pedMarcasDeCantidad(e), // lo ya dicho de una cantidad recortada y sus avisos
    ...(fvNumero(e.pedidoSinCobroMs) > 0 && ahoraMs - e.pedidoSinCobroMs < VD_PEDIDO_SIN_COBRO_MS ? { pedidoSinCobroMs: fvNumero(e.pedidoSinCobroMs) } : {}), // el carrito ya se vació: la marca dice que ese pedido sigue con recepción
    // Freno a la ráfaga de imágenes (dato `imagenesDeProducto.frenoMinutos`): hasta cuándo otra imagen sin coincidencia no se responde.
    ...(fvNumero(e.imagenFrenoHastaMs) > 0 ? { imagenFrenoHastaMs: fvNumero(e.imagenFrenoHastaMs) } : {}), // solo si hay ventana: sin el dato, la ficha es idéntica a la de siempre
  };
}
// Lo que dice el nombre del negocio en el prompt y en el saludo: el de la Consola; sin él, una forma neutra.
function vdNombreNegocio(cfg) {
  const n = cbLinea(cfg && cfg.nombreNegocio, 60);
  return n !== '' ? n : 'este negocio';
}

// -----------------------------------------------------------------------------
// EL PARÁMETRO DEL TENANT para los nodos comunes (`_comun.js` y «Normalizar entrada» lo leen por este nombre), armado desde el dato `ficha`.
// -----------------------------------------------------------------------------
const CN_TENANT = fvCrearTenant(() => vdDato('ficha'), vdFichaVigente, (t) => ctSinRiesgo(t));
