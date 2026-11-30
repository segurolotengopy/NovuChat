// =============================================================================
// CATALOGO POR CODIGO, ANTES DEL AGENTE (nodo «Catálogo por código», prefijo `cpc`)
// =============================================================================
// Se pega DETRAS de `core/sin-agente/mensajes.js`, `modulos/productos/lista-de-catalogo.js`, `core/texto/parrafos.js` y
// `modulos/productos/intencion-de-catalogo.js` (en ese orden). Es un nodo Code «run once for all items»: sin `require`, `URL`,
// `Buffer` ni `crypto`, no llama a la red y no conoce a ningun cliente. Nunca un texto ni un nombre de cliente: el nombre del negocio
// y el catalogo vienen del item.
//
// QUE HACE (estandar de venta 1.1, 2.2, 2.3, 4.2). Si el cliente toca una fila, saluda, pide el listado, nombra una o varias categorias
// o pide algo que no figura, el CODIGO responde (lista interactiva, texto con viñetas o «no figura»), sin llamar al modelo. Todo lo demas
// va al agente. Cada turno sigue costando UN mensaje: el codigo reemplaza la respuesta del agente, no la suma.
//
// ENTRADAS del item (las emite el core): `seleccionId` (id de fila o boton tocado, o ''), `vendiblesCatalogo` (texto JSON de
// `[{id, nombre, area, precioCentavos}]`, sin agotados), `monedasCatalogo`, `catalogoCompleto`, `textoDelTurno` o `userInput`,
// `esSaludo`, `moneda`, `nombreNegocio`, `from`, y si hay pedido en curso: `pedido` o `cobroPendiente === 'si'`.
//
// SALIDA: el MISMO item con `porCodigo`, `mensajeCodigo` ({ payload, texto, respaldo } o null), `respuesta`, `memoriaCliente`,
// `memoriaAsistente` y `from`. `memoria*` es lo que el agente debe «recordar» de este turno para saber lo que el codigo mostro.
//
// VA AL AGENTE (`porCodigo = false`) con: pedido en curso o QR pendiente, comprobante, un medio que no es texto, catalogo vacio o
// incompleto, mas de una moneda (`monto(centavos)` de las piezas no recibe la moneda), intencion `ninguna`, y un pedido mezclado con la
// consulta («quiero la heladera y ...»): el pedido sigue su camino y nunca se pierde.

// PROVISIONAL (guion de Silvana): textos fijos del saludo y del detalle de un producto.
const CPC_ID_VER = 'ver:productos';
// PROVISIONAL (guion de Silvana)
const CPC_SALUDO_BOTON = 'Ver productos';
// PROVISIONAL (guion de Silvana)
const cpcSaludo = (negocio) => '¡Hola! Soy el asistente virtual con IA de ' + (negocio || 'nuestro negocio') + '.\n\n'
  + 'Te muestro lo que tenemos y te tomo el pedido.\n\n'
  + '¿Quieres ver los productos?';
// PROVISIONAL (guion de Silvana)
const cpcSaludoRespaldo = (negocio) => cpcSaludo(negocio).replace(/\n\n¿Quieres ver los productos\?$/, '')
  + '\n\nEscribe «productos» y te muestro lo que tenemos.';
// PROVISIONAL (guion de Silvana)
const cpcDetalle = (nombre, precio) => nombre + ': ' + precio + '.\n\n¿Cuántas unidades quieres?';
// PROVISIONAL (guion de Silvana)
const CPC_REMISION_CHAT = 'Dime cuál buscas y te lo muestro.';

// Un verbo de PEDIR (no de preguntar si hay): decide por estructura si «sin categoria» es un pedido del cliente.
const CPC_VERBO_DE_PEDIDO = /\b(?:quiero|quisiera|queria|necesito|busco|buscando|dame|deme|damelo|me das|me da|me daria|mandame|enviame|pasame|muestrame|muestreme|mostrar|muestra|ver|veo|comprar|compro)\b/;
const cpcFalsos = (v) => v === undefined || v === null || v === '' || v === false || v === 0 || v === '{}' || v === '[]' || v === 'null' || v === 'no';
// Un pedido en curso: cualquier valor no vacio de `pedido` / `pedidoEnCurso`, o un cobro pendiente.
const cpcHayPedido = (it) => {
  if (String(it.cobroPendiente || '') === 'si') return true;
  const p = it.pedidoEnCurso !== undefined ? it.pedidoEnCurso : it.pedido;
  if (cpcFalsos(p)) return false;
  if (Array.isArray(p)) return p.length > 0;
  if (typeof p === 'object') return Object.keys(p).length > 0;
  return true;
};
const cpcJson = (t) => {
  try {
    const v = typeof t === 'string' ? JSON.parse(t) : t;
    return Array.isArray(v) ? v : [];
  } catch (e) {
    return [];
  }
};
// «Bs 12» o «Bs 12,50»: el monto como lo escribe el comercio, con la moneda del item.
const cpcMontoDe = (moneda) => (centavos) => {
  const n = Math.round(Number(centavos)) / 100;
  const t = Number.isInteger(n) ? String(n) : n.toFixed(2).replace('.', ',');
  return String(moneda || 'Bs') + ' ' + t;
};
const cpcTexto = (t) => ({ payload: cmTexto(t), texto: t, respaldo: t });

const cpcDecidir = (it) => {
  const no = { porCodigo: false, mensajeCodigo: null, respuesta: '', memoriaCliente: '', memoriaAsistente: '' };
  const vendibles = cpcJson(it.vendiblesCatalogo);
  const sel = typeof it.seleccionId === 'string' ? it.seleccionId.trim() : '';
  const texto = String(it.textoDelTurno || it.userInput || '').trim();
  const tipo = String(it.tipo || 'text');
  if (cpcHayPedido(it)) return no;
  if (it.esComprobante === true || it.pagoDeclarado === true) return no;
  if (!vendibles.length || it.catalogoCompleto !== true || !(Number(it.monedasCatalogo) <= 1)) return no;
  if (tipo !== 'text' && !sel) return no;
  const monto = cpcMontoDe(it.moneda);
  const sale = (m, cliente, asistente) => ({
    porCodigo: true, mensajeCodigo: m, respuesta: m.respaldo, memoriaCliente: cliente, memoriaAsistente: asistente === undefined ? m.respaldo : asistente,
  });

  if (sel) {
    // El boton del saludo no es una fila del catalogo: abre el listado.
    if (sel === CPC_ID_VER) {
      const l = icMensajeLista(vendibles, monto, {});
      return l ? sale(l, 'Quiero ver los productos.') : no;
    }
    const r = icResolverToque(sel, vendibles, monto);
    if (r.tipo === 'producto') {
      const v = vendibles.filter((x) => x && x.id === r.id)[0];
      if (!v) return no;
      const t = icParrafos(cpcDetalle(v.nombre, monto(v.precioCentavos)));
      return sale(cpcTexto(t), 'Elegí el producto: ' + v.nombre + '.');
    }
    // Una lista nueva, o un toque viejo (`obsoleto`): se responde aqui y NUNCA llega al agente.
    return r.mensaje ? sale(r.mensaje, 'Toqué una opción de la lista.') : no;
  }

  if (it.esSaludo === true) {
    const negocio = String(it.nombreNegocio || '').trim();
    const cuerpo = cpcSaludo(negocio);
    const m = {
      payload: cmBotones(cuerpo, [{ id: CPC_ID_VER, title: CPC_SALUDO_BOTON }]),
      texto: cuerpo,
      respaldo: cpcSaludoRespaldo(negocio),
    };
    return sale(m, texto || 'Hola');
  }

  const it_ = icIntencion(texto, vendibles);
  // El pedido que viene pegado a la consulta sigue su camino: lo toma el agente.
  if (it_.pedido === true || it_.tipo === 'ninguna') return no;
  if (it_.tipo === 'listado') {
    const l = icMensajeLista(vendibles, monto, {});
    return l ? sale(l, texto) : no;
  }
  if (it_.tipo === 'sin_categoria') {
    // UN OBJETO QUE NO ES PRODUCTO NI CATEGORIA CONOCIDA solo se contesta por codigo si el cliente PIDIO algo con un verbo de pedido («quiero pizzas», «dame
    // gorras», «muéstrame…»). «¿hay descuento?», «¿tienen wifi?», «¿hay recargo?» son preguntas por el negocio, no pedidos del catalogo: van al agente (29/11/2026).
    if (!CPC_VERBO_DE_PEDIDO.test(icNormalizar(texto))) return no;
    const l = icMensajeLista(vendibles, monto, { faltan: it_.faltan });
    return l ? sale(l, texto) : no;
  }
  if (it_.tipo === 'categoria') {
    if (it_.catIds.length === 1) {
      const l = icMensajeLista(vendibles, monto, { catId: it_.catIds[0], faltan: it_.faltan });
      return l ? sale(l, texto) : no;
    }
    if (it_.catIds.length >= 2) {
      const b = icRespaldo(vendibles, it_.catIds, monto, 3300);
      if (!b || !b.texto) return no;
      const aviso = it_.faltan.length ? icAvisoNoFigura(it_.faltan) + '\n\n' : '';
      const resto = b.total - b.mostrados;
      const remision = resto > 0 ? '\n\n' + (resto === 1 ? 'Hay 1 producto más. ' : 'Hay ' + resto + ' productos más. ') + CPC_REMISION_CHAT : '';
      // PROVISIONAL (guion de Silvana)
      const t = aviso + icParrafos('Estos son los productos de esas categorías.') + '\n\n' + b.texto + remision;
      return sale(cpcTexto(t), texto);
    }
  }
  return no;
};

const out = [];
for (const e of $input.all()) {
  const it = e.json || {};
  // YA RESPONDIO OTRA PIEZA ANTES (29/11/2026, «Menú por código»): con `porCodigo === true` el item sale INTACTO. Antes este nodo lo pisaba con su objeto `no`
  // (o con su propio saludo) y la respuesta del menu se perdia. Solo el booleano `true` cuenta.
  if (it.porCodigo === true) { out.push({ json: it }); continue; }
  const d = cpcDecidir(it);
  out.push({ json: Object.assign({}, it, d, { from: it.from }) });
}
return out;
