// =============================================================================
// MÓDULO PEDIDOS · PEDIDO DE VENTA DIGITAL (prefijo `ped`): lo que el CÓDIGO decide de un pedido en la venta sin agente: las piezas vendibles, cerrar el pedido, el pedido del catálogo web, el toque de «Confirmar pedido» y el pin de ubicación.
// =============================================================================
// Etapa 5 de la migración de la venta digital (02/12/2026): sube desde el código propio de un comercio. Se INCLUYE en los flujos que lo piden (`construir.mjs`), nunca se copia, DESPUÉS de `cobro.js`, `carrito.js` (`vc*`),
// `pedido-del-carrito.js` (`pc*`), `entrega.js`, `envio.js` y `tiendas.js`. Funciones PURAS, sin red y SIN textos ni nombres de ningún comercio: las frases las pone quien llama (`d.frase`).
// EL MODELO CONVERSA Y PROPONE; EL CÓDIGO CALCULA Y DECIDE: las líneas del pedido salen de `vcLineas` (ids contra el catálogo vendible; cualquier precio, total o descuento del modelo se ignora), el total es `vcTotalCentavos`
// de esas líneas (nunca suma envío) y el monto del QR sale de ahí, jamás del modelo ni del cliente. El cobro es REAL (el QR del comercio; el dinero va a su cuenta): jamás se dice «pago acreditado», «verificado» ni «recibimos tu pago».
//
// EL PEDIDO DEL CATÁLOGO WEB (`plan.tipo === 'carrito'`) adopta la regla de `pedido-del-carrito.js` (decisión de Andres, 02/12/2026, P2): los NOMBRES de lo que no entró salen del catálogo vivo (nunca de la carga), los topes son 50 renglones y
// 99 unidades por pieza, y un precio o un total que no es el vivo deja el pedido «listo para confirmar» (resumen con el total real y el botón) en vez de emitir el QR. El detalle de cada línea de la carga no se adopta (esta pieza lo ignoraba).
// OPCIÓN (dato del comercio, `opciones()`): `modoDeEnvioPorCiudad` (verdadera: el modo de un envío del catálogo web se elige por la ciudad del pedido y la ciudad la dice ese modo; falsa: el primer modo de envío de la lista, como en `pcEntregaDelCarrito`, y la ciudad es la del pedido).
// Cero mensajes por conversación agregados o quitados.
// Los topes del pedido (los de `pedido-del-carrito.js`, P2): 50 renglones y 99 unidades por pieza. Los usa también la ficha del comercio al guardar y releer el carrito, para que lo que se cobró sea lo que se relee.
const PED_TOPES = Object.freeze({ maxLineas: 50, maxCantidad: 99 });
// Lo que se puede vender: activo, con precio en Bs y SIN la marca `agotado` de la consola. Los ítems sin precio (cotización) y los apagados no entran.
function pedVendibles(panel) {
  const cat = panel && panel.ok && Array.isArray(panel.cuerpo.catalogo) ? panel.cuerpo.catalogo : [];
  return vcVendibles(cat.filter((x) => !(cbEsObjeto(x) && x.agotado === true)));
}
// Los ítems ACTIVOS de la consola que no tienen un precio válido (las piezas «a consultar»): si el cliente los nombra, se pasa con recepción; nunca se inventa un precio. Nombres normalizados con `norm`.
function pedSinPrecio(panel, norm) {
  const cat = panel && panel.ok && Array.isArray(panel.cuerpo.catalogo) ? panel.cuerpo.catalogo : [];
  return cat.filter((x) => cbEsObjeto(x) && x.activo === true && typeof x.nombre === 'string' && !(typeof x.precio === 'number' && Number.isFinite(x.precio) && x.precio > 0)).map((x) => norm(x.nombre)).filter((n) => n !== '');
}
// Los nombres (normalizados) de los ítems ACTIVOS con un precio válido.
function pedConPrecio(panel, norm) {
  const cat = panel && panel.ok && Array.isArray(panel.cuerpo.catalogo) ? panel.cuerpo.catalogo : [];
  return cat.filter((x) => cbEsObjeto(x) && x.activo === true && typeof x.nombre === 'string' && typeof x.precio === 'number' && Number.isFinite(x.precio) && x.precio > 0).map((x) => norm(x.nombre)).filter((x) => x !== '');
}
// LOS ANUNCIOS DE META por su `source_id` (dato `anunciosMeta`: «id:pieza,pieza|id:general|…»). Un id con marcador no se usa. Devuelve { general, piezas } o null.
function pedAnuncioDeMeta(anuncioId, base) {
  const id = typeof anuncioId === 'string' ? anuncioId.trim() : '';
  if (!/^\d{6,25}$/.test(id)) return null;
  const crudo = cbEsObjeto(base) && typeof base.anunciosMeta === 'string' ? base.anunciosMeta : '';
  for (const e of crudo.split('|').slice(0, 30)) {
    const i = e.indexOf(':');
    if (i < 0 || e.slice(0, i).trim() !== id) continue;
    const piezas = e.slice(i + 1).split(',').map((x) => x.trim()).filter((x) => /^[a-z0-9-]{1,60}$/.test(x)).slice(0, 10);
    if (piezas.length === 1 && piezas[0] === 'general') return { general: true, piezas: [] };
    return piezas.length ? { general: false, piezas: piezas.filter((x) => x !== 'general') } : null;
  }
  return null;
}
// Las líneas en la forma que usa la huella del botón «Confirmar pedido» (`cfHuella`): id, cantidad, detalle y precio, igual al armar el mensaje y al leer el toque.
function pedLineasParaHuella(carrito, vendibles) {
  return vcLineas(Array.isArray(carrito) ? carrito : [], vendibles, PED_TOPES).lineas.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle || '', precioCentavos: l.precioCentavos }));
}
// Las líneas con su nombre del catálogo (el nombre no se guarda en la ficha).
function pedConNombres(lineas, vendibles) {
  const porId = new Map((Array.isArray(vendibles) ? vendibles : []).map((v) => [v.id, v.nombre]));
  return (Array.isArray(lineas) ? lineas : []).map((l) => Object.assign({}, l, { nombre: porId.has(l.id) ? porId.get(l.id) : l.id }));
}
// La referencia INTERNA del QR (la del pedido `wa_<ref>` del servidor). El código que ve el cliente lo asigna el SERVIDOR en el cotejo (`codigoPedido`).
function pedIdPedido(ahoraMs, n, prefijo) {
  return prefijo + Math.floor(Number(ahoraMs) || 0).toString(36).toUpperCase() + String(Math.max(0, Math.floor(Number(n) || 0)));
}
// El aviso de una consulta al comercio: el motivo (`motivo`, ya leído del dato del comercio), el mensaje del cliente (160) y si es repetido (a lo más UNA consulta por teléfono dentro de `ventanaMs`).
function pedAvisoConsulta(c, clave, motivo, ventanaMs) {
  const f = c.ficha;
  const repetido = f.avisoConsultaMs > 0 && c.ahora - f.avisoConsultaMs >= 0 && c.ahora - f.avisoConsultaMs < ventanaMs;
  return { tipo: 'consulta', clave: clave, motivo: motivo, mensaje: cbLinea(String(c.plan.textoCliente || ''), 160), repetido: repetido };
}
// -----------------------------------------------------------------------------
// PIDIÓ MÁS UNIDADES DE LAS QUE SE PUEDEN ANOTAR (30/12/2026; decisión de Andres por botón: «Decirlo y pasar»). `vcLineas` recorta la cantidad al `stock` del catálogo o al tope por producto; hasta hoy el recorte no se decía.
// El pedido NO cambia (las líneas siguen siendo las de `vcLineas`): el MISMO mensaje dice cuántas se anotan ahora y que recepción confirma las demás, con el botón de recepción, y sale UN aviso de consulta por pedido y producto (`cantidadAvisada` de la ficha), a lo más 3 cada 30 minutos.
// Al cliente nunca se le afirma cuántas existen: `stock` es solo lo de la tienda. 0 mensajes agregados al cliente; +1 aviso solo en ese caso.
// -----------------------------------------------------------------------------
const PED_NUMEROS = { dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, quince: 15, veinte: 20, treinta: 30, cincuenta: 50, cien: 100 };
const PED_ANTES_DE_CANTIDAD = new Set(['', 'quiero', 'quisiera', 'queremos', 'necesito', 'necesitamos', 'dame', 'deme', 'denme', 'llevo', 'llevar', 'compro', 'comprar', 'pedir', 'sean', 'son', 'anota', 'anotame', 'anoteme', 'pon', 'ponme', 'pongame', 'mejor', 'entonces', 'manda', 'mandame', 'agrega', 'agregame']);
const PED_TRAS_CANTIDAD = new Set(['', 'porfa', 'gracias', 'nomas', 'por favor', 'de esos', 'de esas', 'de estos', 'de estas', 'de ese', 'de esa', 'de este', 'de esta']);
const PED_MAX_PEDIDAS = 999999;
const pedNumero = (x) => (/^\d{1,4}$/.test(x) ? Number(x) : (Object.prototype.hasOwnProperty.call(PED_NUMEROS, x) ? PED_NUMEROS[x] : 0));
const pedRaiz = (w) => w.replace(/(?:es|s|e)$/, '');
// «9.000 BTU» y «9000 btu» son la misma cifra: se une el separador de miles antes de partir en palabras.
const pedPalabras = (t, norm) => norm(String(t || '').replace(/(\d)[.,](?=\d{3}(?!\d))/g, '$1')).split(' ').filter((x) => x !== '');
// ¿El mensaje anterior del asistente ofreció opciones? Entonces «quiero 2» puede ser la segunda. Lo dice la ficha: varias piezas ofrecidas (`ofrecidos`) o una lista numerada en la memoria de la charla.
function pedOfrecioOpciones(f) {
  if (Array.isArray(f.ofrecidos) && f.ofrecidos.length > 1) return true;
  const u = (Array.isArray(f.hist) ? f.hist : []).filter((x) => x && x.r === 'm').pop();
  const t = ' ' + String((u && u.t) || '');
  return /\s1\s?[.)]\s/.test(t) && /\s2\s?[.)]\s/.test(t);
}
// La cantidad que el texto pide de UNA pieza («quiero 4 aires…», «que sean 4»), o 0. Gramática estrecha: un número entre un verbo de pedido (o el inicio) y el final, «unidades» o el nombre de la pieza; una pregunta, las cifras del nombre («9000 BTU») y su unidad de medida no cuentan.
// Tampoco un número a secas (puede ser la opción de una lista), ni «son 450» o «entonces 2750» (un precio) sin «unidades» o el nombre, ni «quiero 2» tras haber ofrecido opciones (`opciones`). Con otras piezas en el pedido (`otras`, sus nombres) el número va con el nombre de esta, y solo de esta.
function pedCantidadDicha(texto, nombre, norm, otras, opciones) {
  if (/[?¿]/.test(String(texto || ''))) return 0;
  const w = pedPalabras(texto, norm).slice(0, 60);
  const delNombre = pedPalabras(nombre, norm);
  const cifras = delNombre.concat(norm(nombre).split(' '));
  const sinMedida = delNombre.filter((x, k) => !(k > 0 && /^\d+$/.test(delNombre[k - 1])));
  for (let i = 0; i < w.length; i++) {
    const n = pedNumero(w[i]);
    const antes = w[i - 1] || '';
    if (n < 1 || cifras.includes(w[i]) || !PED_ANTES_DE_CANTIDAD.has(antes)) continue;
    if (i > 1 && /^(?:no|ni)$/.test(w[i - 2])) continue;
    const sigue = w[i + 1] || '';
    const nombra = (ps) => sigue.length > 2 && ps.some((x) => x.length > 2 && /^\D/.test(x) && pedRaiz(x) === pedRaiz(sigue));
    if (nombra(sinMedida) && !(otras || []).some((o) => nombra(norm(o).split(' ')))) return n;
    if ((otras || []).length) continue;
    if (/^(?:unidad|pieza|equipo)(?:es|s)?$/.test(sigue)) return n;
    if (i === 0 || antes === 'son' || antes === 'entonces' || (opciones === true && antes !== 'sean')) continue;
    if (PED_TRAS_CANTIDAD.has(sigue) || PED_TRAS_CANTIDAD.has(sigue + ' ' + (w[i + 2] || ''))) return n;
  }
  return 0;
}
// Los recortes de un pedido: [{ id, nombre, pedidas, incluidas, figuran }]. `o` = { crudas (lo pedido, ANTES de `vcLineas`), ficha (el carrito guardado), texto (del cliente), lineas (las de `vcLineas`), vendibles, maxCantidad, norm, previa (la ficha del turno, para saber lo ya dicho; sin ella, todo es nuevo) }.
// Lo que ya se dijo de este pedido y producto no se repite en cada turno: el modelo vuelve a proponer la cantidad del historial y taparía la respuesta a otra cosa. Se dice otra vez solo si el cliente la escribe de nuevo.
// `figuran` es el `stock` del catálogo, o null si el producto no lo trae. La ficha cuenta solo si el texto no dice ningún número: la existencia bajó desde que se armó el pedido.
function pedRecortes(o) {
  const cuantas = (ls, id) => (Array.isArray(ls) ? ls : []).reduce((s, l) => {
    if (!l || l.id !== id) return s;
    const q = Number.isInteger(l.pedidas) ? l.pedidas : (typeof l.cantidad === 'string' && /^\s*[1-9]\d{0,5}\s*$/.test(l.cantidad) ? Number(l.cantidad) : l.cantidad);
    return Number.isInteger(q) && q > 0 ? Math.min(PED_MAX_PEDIDAS, s + q) : s;
  }, 0);
  const ids = [...new Set(o.lineas.map((l) => l.id))];
  const texto = String(o.texto || '');
  const palabras = o.norm(texto).split(' ');
  const dichas = o.previa ? pedCantidadAvisada(o.previa.cantidadAvisada) : [];
  const opciones = o.previa ? pedOfrecioOpciones(o.previa) : false;
  const sinNumero = !palabras.some((x) => /\d/.test(x) || /^un[oa]?$/.test(x) || pedNumero(x) > 0);
  const nombreDe = (id) => String((o.vendibles.find((x) => x && x.id === id) || {}).nombre || '');
  const salida = [];
  for (const id of ids) {
    const v = o.vendibles.find((x) => x && x.id === id);
    if (!v) continue;
    const hay = Number.isSafeInteger(v.stock) && v.stock >= 0;
    const limite = hay && v.stock < o.maxCantidad ? v.stock : o.maxCantidad;
    const incluidas = cuantas(o.lineas, id);
    const crudas = cuantas(o.crudas, id);
    const yaDicho = dichas.some((k) => k.replace('!', '') === o.previa.pedidos + ':' + id) && !palabras.some((x) => pedNumero(x) === crudas);
    let pedidas = Math.max(yaDicho ? 0 : crudas, pedCantidadDicha(texto, v.nombre, o.norm, ids.filter((x) => x !== id).map(nombreDe), opciones));
    if (pedidas <= limite && sinNumero && incluidas === limite) pedidas = Math.max(pedidas, cuantas(o.ficha, id));
    if (pedidas > limite) salida.push({ id: id, nombre: vcLimpiar(v.nombre, 60), pedidas: pedidas, incluidas: incluidas, figuran: hay ? v.stock : null });
  }
  return salida;
}
// Lo que lee el cliente: una línea por producto (hasta seis) y la frase de recepción. `d` = { anotada, mas, resto, aviso, avisoTope (sin `stock` en el catálogo), masAviso }: cada una arma su frase, dato del comercio; y `maximo`, los caracteres del motivo en el aviso.
function pedTextoDeRecortes(recortes, d) {
  const filas = recortes.slice(0, 6).map((r) => d.anotada({ NOMBRE: r.nombre, CANTIDAD: r.incluidas, PEDIDAS: r.pedidas }));
  if (recortes.length > 6) filas.push(d.mas({ N: recortes.length - 6 }));
  return filas.join('\n') + '\n\n' + d.resto({});
}
// El motivo del aviso, en `max` caracteres: primero las cantidades y después el nombre, para que un nombre largo nunca las tape (los nombres ceden; si no caben todos los productos, se dice cuántos más).
const pedCorta = (t, max) => { const a = Array.from(String(t)); return a.length <= max ? a.join('') : a.slice(0, max - 1).join('').trimEnd() + '…'; };   // por letras enteras: nunca parte un emoji
function pedMotivoDeCantidad(base, sep, lista, d, max) {
  const fila = (x, nombre) => (x.figuran === null ? d.avisoTope : d.aviso)(Object.assign({ NOMBRE: nombre, PEDIDAS: x.pedidas, CANTIDAD: x.incluidas }, x.figuran === null ? {} : { FIGURAN: x.figuran }));
  for (let k = lista.length; k >= 1; k--) {
    const van = lista.slice(0, k);
    const cola = k < lista.length ? '; ' + d.masAviso({ N: lista.length - k }) : '';
    const fijo = sep.length + van.reduce((s, x) => s + fila(x, '-').length - 1, 0) + 2 * (k - 1) + cola.length;
    const sitio = Math.floor((max - base.length - fijo) / k);
    if (k > 1 && sitio < 12 && van.some((x) => x.nombre.length > sitio)) continue;
    const detalle = sep + van.map((x) => fila(x, pedCorta(x.nombre, Math.max(12, sitio)))).join('; ') + cola;
    return (base.length + detalle.length > max ? pedCorta(base, Math.max(1, max - detalle.length)) : base) + detalle;
  }
  return base;
}
const PED_VENTANA_AVISOS_MS = 30 * 60 * 1000;
const PED_TOPE_AVISOS = 3;   // avisos de cantidad por conversación en esa ventana
// El plan `r` con el pase: el texto, el botón (`recepcion`) y el aviso. `aviso` es el de consulta del comercio; aquí se le suma el detalle. Sale UNO por pedido y producto, a lo más 3 cada 30 minutos; lo que cuenta es eso, no la guarda general de las consultas.
// Un plan que YA deriva conserva su aviso (motivo, clave y guarda) y solo suma el detalle; si ese plan no guarda el pedido (p. ej. `pago_y_anula`), al cliente no se le dice que se anotó algo.
function pedConRecortes(c, r, recortes, aviso, d) {
  if (!Array.isArray(recortes) || recortes.length === 0) return r;
  const f = c.ficha;
  const clave = (id) => f.pedidos + ':' + id;
  const previas = pedCantidadAvisada(f.cantidadAvisada);
  const nuevos = recortes.filter((x) => !previas.includes(clave(x.id)));
  const enVentana = pedAvisosDeCantidad(f.cantidadAvisosMs).filter((ms) => c.ahora - ms >= 0 && c.ahora - ms < PED_VENTANA_AVISOS_MS);
  const propio = r.tipo === 'derivar' && r.aviso ? r.aviso : null;
  const max = d.maximo;
  if (propio) r.aviso = Object.assign({}, propio, { motivo: pedMotivoDeCantidad(String(propio.motivo || ''), '. ', recortes, d, max) });
  else r.aviso = Object.assign(aviso, { motivo: pedMotivoDeCantidad(aviso.motivo, ': ', nuevos.length ? nuevos : recortes, d, max), repetido: nuevos.length === 0 || enVentana.length >= PED_TOPE_AVISOS });
  r.cantidadNueva = { claves: nuevos.map((x) => clave(x.id)), avisosMs: enVentana };
  const dicho = pedTextoDeRecortes(recortes, d);
  if (r.tipo === 'derivar') {
    if (r.guardaPedido === true) r.textoUtil = dicho + (r.textoUtil ? '\n\n' + r.textoUtil : '');
    return r;
  }
  Object.assign(r, { recepcion: true, textoCantidad: dicho });
  if (r.tipo === 'modelo') {
    if (r.cantidadDicha !== true) r.texto = dicho + (r.texto ? '\n\n' + r.texto : '');
    r.sinRedaccion = false;
    if (r.resumen === '' && Array.isArray(r.lineas) && r.lineas.length > 0) r.resumen = vcResumen(r.lineas);
  }
  return r;
}
// Lo que queda en la ficha cuando el turno se dijo: la marca de cada producto (con «!» si el aviso NO salió, por el tope o por un fallo: así puede salir después) y la hora del aviso. `ev` es lo que se devuelve si el mensaje falla.
function pedAnotarCantidad(d, salio, ahora, fichaAntes, nuevos, ev) {
  const n = d && d.cantidadNueva;
  if (!n || n.claves.length === 0) return;
  const aviso = salio === true && !!d.aviso && d.aviso.repetido !== true;
  const antes = pedCantidadAvisada(fichaAntes.cantidadAvisada);
  const pedido = fichaAntes.pedidos + ':';
  ev.cantidadAvisada = antes;
  nuevos.cantidadAvisada = antes.filter((k) => k.startsWith(pedido) && !n.claves.includes(k.replace('!', ''))).concat(n.claves.map((k) => k + (aviso ? '' : '!'))).slice(-60);
  if (!aviso) return;
  ev.cantidadAvisosMs = pedAvisosDeCantidad(fichaAntes.cantidadAvisosMs);
  nuevos.cantidadAvisosMs = n.avisosMs.concat([ahora]).slice(-PED_TOPE_AVISOS);
  if (d.aviso.clave === 'cantidad') { ev.avisoConsultaMs = fichaAntes.avisoConsultaMs; nuevos.avisoConsultaMs = ahora; }   // cuenta para la guarda de 30 minutos de las consultas
}
// El mensaje del turno con el botón de recepción (0 mensajes agregados): con «Confirmar pedido» a la vista, un botón más del mismo mensaje (su toque pide una persona); si no, el botón que abre el chat de recepción. Un texto que no cabe con botón sale entero, con el enlace.
function pedMensajeConRecepcion(m, conRecepcion, confirmable, titulo) {
  const i = m.payload && m.payload.interactive;
  if (confirmable === true && i && i.type === 'button' && i.action.buttons.length < 3) { i.action.buttons.push({ type: 'reply', reply: { id: 'recepcion:cantidad', title: cmRecorte(titulo, 20) } }); return m; }
  const cuerpo = m.respaldo || m.texto;
  const x = conRecepcion(cuerpo);
  return cuerpo.length > 1000 ? cmMensaje('cliente', cmTexto(x.respaldo), x.respaldo, x.respaldo, { tipoReporte: 'text' }) : x;
}
// Las marcas `<pedidos>:<id>` de la ficha (lo ya dicho de este pedido; con «!», sin aviso) y las horas de los últimos avisos de cantidad, con su forma; lo demás se descarta.
function pedCantidadAvisada(v) { return (Array.isArray(v) ? v : []).filter((x) => typeof x === 'string' && /^\d{1,6}:[A-Za-z0-9][A-Za-z0-9_-]{0,99}!?$/.test(x)).slice(-60); }
function pedAvisosDeCantidad(v) { return (Array.isArray(v) ? v : []).filter((x) => Number.isSafeInteger(x) && x > 0).slice(-PED_TOPE_AVISOS); }
// Las dos marcas para la ficha vigente: ausentes si no hay nada (la ficha es idéntica a la de siempre).
function pedMarcasDeCantidad(e) {
  const a = pedCantidadAvisada(e.cantidadAvisada); const m = pedAvisosDeCantidad(e.cantidadAvisosMs);
  return Object.assign({}, a.length ? { cantidadAvisada: a } : {}, m.length ? { cantidadAvisosMs: m } : {});
}
// Con unidades por confirmar de este pedido (en este turno o antes), no se cierra solo: sale con «Confirmar pedido».
function pedPorConfirmar(f, lineas) { return pedCantidadAvisada(f.cantidadAvisada).some((k) => lineas.some((l) => k.replace('!', '') === f.pedidos + ':' + l.id)); }
// El pedido «listo para confirmar»: con piezas que NO entraron (no se venden) o con un precio que no es el vivo, devuelve el resumen del pedido, sin QR y sin promesas; la ficha queda con las líneas y la entrega
// (`desdeCatalogo` true, `cierre` false). ES EL ÚNICO PUNTO que se conecta al botón común «Confirmar pedido» (el disparador del QR). `base` trae lineas, entrega, cierre, cambio, aviso y cancelarCobro; `extra`, lo que no entró y la nota.
function pedCarritoListoParaConfirmar(c, base, extra, cambioConQr) {
  return Object.assign(base, extra || {}, {
    tipo: 'carrito_listo', cierre: false, resumen: vcResumen(pedConNombres(base.lineas, c.vendibles)),
    cancelarCobro: cambioConQr === true, qrAnulado: cambioConQr === true, patch: cambioConQr === true ? { qrHastaMs: 0, qrCarrito: [] } : undefined,
  });
}
// d = { norm, frase, entregaDeFicha, ubicacion, derivar, prefijoInterno, opciones, entrega, envio, tiendas }: `entrega`, `envio` y `tiendas` son lo que devuelven `peCrearEntrega`, `pvCrearEnvio` y `tdCrearTiendas`;
// `derivar(c, motivo)` arma el plan de pasar con la encargada; `prefijoInterno()` da el prefijo de la referencia interna del QR (dato `codigosDelPedido.referencia`); `opciones()` devuelve { modoDeEnvioPorCiudad } (booleano, obligatorio: sin él, error).
function pedCrear(d) {
  const norm = d.norm;
  const E = d.entrega;
  const opciones = () => {
    const o = d.opciones();
    if (o === null || typeof o !== 'object' || typeof o.modoDeEnvioPorCiudad !== 'boolean') throw new Error('Falta la opción «pedidoDelCarrito.modoDeEnvioPorCiudad» (verdadera o falsa) en los datos del comercio');
    return o;
  };
  const abierto = (c) => c.cobro.modo === 'real' && (c.cobro.pendiente || c.ficha.qrHastaMs > c.ahora);
  // Cerrar el pedido: con piezas, la entrega completa y la orden de pagar (o un cambio con un QR abierto). Devuelve el plan (qr, qr_pendiente, pedido_sin_cobro, pedir_ubicacion o la
  // derivación por monto inválido) o null si todavía no se cierra. `base` lleva lineas, entrega, cierre, cambio, aviso y cancelarCobro.
  function cerrar(c, base, abierto, cambioConQr) {
    const f = c.ficha;
    const lineas = base.lineas; const entrega = base.entrega;
    if (!(lineas.length > 0 && E.entregaCompleta(entrega) && (base.cierre || cambioConQr))) return null;
    const total = vcTotalCentavos(lineas);
    const monto = total === null || total <= 0 ? null : cbTotalValido(total / 100);
    if (monto === null) return Object.assign(d.derivar(c, 'monto_invalido'), { lineas: lineas, entrega: entrega, cierre: base.cierre });
    // Con el QR VENCIDO (`qrVencido`) tampoco se emite: mismo camino que sin QR; el recordatorio de un QR abierto con el mismo pedido no cambia.
    if (c.cobro.modo !== 'real' || (c.cobro.qrVencido === true && !(abierto && !cambioConQr))) {
      const umbralSc = pvUmbralBs(c.base);
      // Sin QR de cobro real: el pedido queda anotado y lo coordina la encargada (aviso + botón). El aviso lo manda «Armar avisos» con «sin comprobante aún».
      return Object.assign(base, { tipo: 'pedido_sin_cobro', total: total, envio: d.envio.envioDe(entrega, total, umbralSc), umbralBs: umbralSc, resumen: vcResumen(lineas), cierre: false, aviso: { tipo: 'pedido', clave: 'pedido', lineas: lineas, total: total, entrega: entrega, cotejo: 'sin comprobante aún', repetido: false }, cancelarCobro: cambioConQr, patch: { carrito: [], entrega: peEntregaTrasPedido(entrega), cierre: false, qrCarrito: [], mostrados: [], desdeCatalogo: false } });
    }
    if (abierto && !cambioConQr) return Object.assign(base, { tipo: 'qr_pendiente', total: total });
    // Un ENVÍO sin la ubicación del pin (GPS obligatorio, también en el interior): NO se emite el QR; se pide la ubicación con el botón (+1 mensaje por pedido).
    // Si el pedido cambió con un QR abierto, el cobro anterior se cierra igual (el QR viejo queda anulado).
    if (E.faltaUbicacion(entrega)) return Object.assign(base, { tipo: 'pedir_ubicacion', total: total, resumen: vcResumen(lineas), cierre: true, cancelarCobro: cambioConQr, qrAnulado: cambioConQr, patch: cambioConQr ? { qrHastaMs: 0, qrCarrito: [] } : undefined });
    // El envío: gratis desde el umbral (dato), a cotizar por fuera de NovuChat bajo el umbral. El QR cobra SOLO los productos. Bajo el umbral con envío sale UN aviso a la encargada («Armar avisos» corre antes de saber `cancelo`): si el pedido cambió con un QR abierto, ese aviso no sale y el texto manda al botón.
    const umbral = pvUmbralBs(c.base);
    const envio = d.envio.envioDe(entrega, total, umbral);
    const avisoEnvio = envio === 'cotizar' && E.esEnvio(entrega.modo) && !cambioConQr
      ? { tipo: 'pedido', clave: 'pedido', lineas: lineas, total: total, entrega: entrega, cotejo: 'QR emitido o por emitir, sin comprobante aún; COTIZAR ENVÍO por fuera', repetido: false } : null;
    return Object.assign(base, {
      tipo: 'qr', envio: envio, umbralBs: umbral, aviso: avisoEnvio, total: total, monto: monto, pedidoId: pedIdPedido(c.ahora, f.pedidos + 1, d.prefijoInterno()), qrUrl: c.cobro.qrUrl, resumen: vcResumen(lineas), cambioDePedido: cambioConQr,
      cancelarCobro: cambioConQr, cierre: false,
    });
  }
  // La dirección del catálogo más su referencia («casa 12, portón verde» es parte de cómo llegar): se une dentro del tope de 120 caracteres de la entrega.
  function direccionDelCarrito(car) {
    const x = String(car.direccion || '').trim(); const r = String(car.referencia || '').trim();
    if (r === '' || norm(x).includes(norm(r))) return x;
    return (x === '' ? r : x + ', ' + r).slice(0, 120);
  }
  // Lo que falta tras un carrito: lo mismo de siempre, pero si el catálogo ya dijo «envío» no se pregunta el modo de entrega; solo la ciudad del envío.
  function faltanDelCarrito(entrega, car) {
    const f = E.faltaEntrega(entrega);
    const modo = d.frase('faltaModo'); const ciudad = d.frase('faltaCiudad');
    if (car.entrega !== 'envio' || !(f.includes(modo) || f.includes(ciudad))) return f;
    return [d.frase('faltaCiudadDelEnvio')].concat(f.filter((x) => x !== modo && x !== ciudad));
  }
  // EL PEDIDO QUE EL CLIENTE CONFIRMÓ EN EL CATÁLOGO WEB (`plan.tipo === 'carrito'`, que decide «Decidir turno» solo si corrió el Webhook «Carrito del catálogo»). El servidor ya guardó el pedido y recalculó
  // los precios; aquí el CÓDIGO arma el pedido del flujo con la regla común `pc*` (nombres del catálogo, 50 renglones y 99 unidades, precio o total distinto = «listo para confirmar»).
  //   entrega COMPLETA y todo entró → `cerrar` con cierre true: el MISMO camino del QR solo (cobro real → QR con el monto en bolivianos; sin cobro real, `pedido_sin_cobro`; jamás «pago acreditado»);
  //   algo no entró, el servidor descartó piezas o un precio no es el vivo → «listo para confirmar»: resumen con el total REAL y el botón, sin QR;
  //   entrega incompleta → `carrito_pide`: UN solo mensaje con el resumen y lo que falta; el cliente lo contesta y el flujo normal completa la entrega (el QR sale solo).
  // La ficha guarda las piezas y la entrega parciales (`cierre` en false: no se da por pedida la orden de pagar).
  function resolverCarrito(c) {
    const f = c.ficha;
    const car = c.plan.carrito && typeof c.plan.carrito === 'object' ? c.plan.carrito : {};
    // El detalle de cada línea de la carga NO se adopta (el flujo lo ignoraba): `pcLineasDelCarrito` lo lee de la carga, así que se le entrega sin él.
    const sinDetalle = Object.assign({}, car, { items: (Array.isArray(car.items) ? car.items : []).map((i) => (cbEsObjeto(i) ? Object.assign({}, i, { detalle: undefined }) : i)) });
    const r = pcLineasDelCarrito(sinDetalle, c.vendibles);
    const lineas = r.lineas;
    if (lineas.length === 0) return d.derivar(c, 'carrito_sin_piezas');
    // Lo que entró con menos unidades no «queda fuera»: se dice cuántas se anotan (`recortes`).
    const recortes = pedRecortes({ crudas: car.items, lineas: lineas, vendibles: c.vendibles, maxCantidad: PED_TOPES.maxCantidad, norm: norm });
    const noEntraron = r.noEntraron.filter((n) => !recortes.some((x) => x.nombre === n));
    const modos = c.modos;
    const previa = d.entregaDeFicha(f.entrega);
    const ubicacionDelPin = car.entrega === 'envio' ? d.ubicacion(car.ubicacion) : null;
    let modo = ''; let ciudad = '';
    if (car.entrega === 'envio') {
      // La ciudad sale de TODO lo que el catálogo ya trae: la dirección, la referencia y, si no la nombran, la ubicación (la ciudad con tienda más cercana, dentro del radio del dato). Nunca se vuelve a preguntar lo que ya vino.
      const ciudadCat = d.tiendas.ciudadDelCarrito(car);
      const porCiudadDelPedido = opciones().modoDeEnvioPorCiudad;
      if (porCiudadDelPedido) {
        const envios = modos.filter((m) => E.esEnvio(m));
        const porCiudad = ciudadCat === '' ? [] : envios.filter((m) => norm(m).includes(norm(ciudadCat)));
        // Fuera de las ciudades con tienda (la dirección nombra otra ciudad, o la ubicación cae lejos de todas): el modo es el envío nacional, que ya está dicho por el carrito.
        const nacionales = envios.filter((m) => /\bnacional\b/.test(norm(m)));
        const fueraDeLasDos = porCiudad.length === 0 && (ciudadCat !== '' || ubicacionDelPin !== null);
        modo = porCiudad.length === 1 ? porCiudad[0] : (fueraDeLasDos && nacionales.length === 1 ? nacionales[0] : (envios.length === 1 ? envios[0] : (modos.length === 0 ? 'Envío' : '')));
      } else {
        modo = pcEntregaDelCarrito(car, modos, (m) => E.esRecojo(m), (m) => E.esEnvio(m)).modo || (modos.length === 0 ? 'Envío' : '');
      }
      // Encendida, la ciudad la dice el modo elegido («Envío en <ciudad>»); apagada, la dice el pedido (la dirección o el pin) y el modo solo la completa.
      ciudad = porCiudadDelPedido ? (d.tiendas.primeraCiudad(modo) || ciudadCat) : (ciudadCat || d.tiendas.primeraCiudad(modo));
    } else {
      modo = modos.find((m) => E.esRecojo(m) && !E.esEnvio(m)) || (modos.length === 0 ? 'Recojo en tienda' : '');
    }
    const entrega = E.mezclarEntrega(f.entrega, { modo: modo, ciudad: ciudad, direccion: car.entrega === 'envio' ? direccionDelCarrito(car) : '', telefono: previa.telefono === '' ? 'MISMO' : '' }, modos, c.from);
    entrega.ubicacion = car.entrega === 'envio' ? (ubicacionDelPin || previa.ubicacion) : null;
    // La dirección que el cliente escribió en el catálogo (con o sin número de puerta) vale tal cual: no se vuelve a pedir. La que dice por chat sigue validándose como siempre.
    if (car.entrega === 'envio' && entrega.direccion.length >= 5 && direccionDelCarrito(car) === entrega.direccion) entrega.dirCat = true;
    const antes = vcLineas(f.carrito, c.vendibles, PED_TOPES).lineas;
    const cambio = !vcMismoCarrito(antes, lineas);
    const base = { lineas: lineas, entrega: entrega, cierre: true, cambio: cambio, aviso: null, cancelarCobro: false };
    const abiertoAhora = abierto(c);
    const cambioConQr = abiertoAhora && !vcMismoCarrito(pedConNombres(f.qrCarrito, c.vendibles), lineas);
    if (cambioConQr && c.cancelo === false) return Object.assign(base, { tipo: 'derivar', motivo: 'no_cancelo', aviso: null, cancelarCobro: true });
    const extra = { recortes: recortes, noEntraron: noEntraron, descartadosServidor: Math.max(0, Math.floor(Number(car.descartados) || 0)), nota: cbLinea(car.nota, 200) };
    // `cobroReal` y `mercadoCoincide` van en `true` a propósito: el cobro (real o sin cobro) lo decide `cerrar`, y el mercado y la moneda ya los filtra «Decidir turno» antes de producir este plan.
    const decision = pcDecision({ lineas: lineas, entregaCompleta: E.entregaCompleta(entrega), noEntraron: r.noEntraron, distintos: r.distintos, descartados: extra.descartadosServidor, cobroReal: true, mercadoCoincide: true });
    if (decision === 'qr') {
      const cerrado = cerrar(c, base, abiertoAhora, cambioConQr);
      if (cerrado) return Object.assign(cerrado, { nota: extra.nota });
      return pedCarritoListoParaConfirmar(c, base, extra, cambioConQr);
    }
    if (decision === 'listo_para_confirmar') return pedCarritoListoParaConfirmar(c, base, extra, cambioConQr);
    // Entrega incompleta: UN mensaje con el resumen y lo que falta. Con un QR abierto de otro pedido, ese cobro se cierra y se avisa que quedó anulado.
    return Object.assign(base, extra, {
      tipo: 'carrito_pide', cierre: false, faltan: faltanDelCarrito(entrega, car), resumen: vcResumen(pedConNombres(lineas, c.vendibles)),
      cancelarCobro: cambioConQr, qrAnulado: cambioConQr, patch: cambioConQr ? { qrHastaMs: 0, qrCarrito: [] } : undefined,
    });
  }
  // El toque válido de «Confirmar pedido» (sin modelo): cierra el pedido con las líneas y la entrega de la FICHA, como la orden de pagar, y emite el QR en este turno. El modelo no interviene: no puede vaciar ni cambiar el carrito.
  function resolverConfirmar(c) {
    const f = c.ficha;
    const entrega = d.entregaDeFicha(f.entrega);
    const lineas = vcLineas(f.carrito, c.vendibles, PED_TOPES).lineas;
    const base = { lineas: lineas, entrega: entrega, cierre: true, cambio: false, aviso: null, cancelarCobro: false };
    const abiertoAhora = abierto(c);
    const cambioConQr = abiertoAhora && !vcMismoCarrito(pedConNombres(f.qrCarrito, c.vendibles), lineas);
    if (cambioConQr && c.cancelo === false) return Object.assign(base, { tipo: 'derivar', motivo: 'no_cancelo', aviso: null, cancelarCobro: true });
    const cerrado = lineas.length > 0 && E.entregaCompleta(entrega) ? cerrar(c, base, abiertoAhora, cambioConQr) : null;
    return cerrado || d.derivar(c, 'quiere_hablar');
  }
  // La ubicación del pin de WhatsApp (sin modelo): se guarda en la entrega y, si el pedido ya estaba confirmado y completo, se cierra (normalmente, el QR).
  function resolverUbicacion(c) {
    const f = c.ficha;
    const entrega = Object.assign(d.entregaDeFicha(f.entrega), { ubicacion: d.ubicacion(c.plan.ubicacion) });
    const lineas = vcLineas(f.carrito, c.vendibles, PED_TOPES).lineas;
    const base = { lineas: lineas, entrega: entrega, cierre: f.cierre, cambio: false, aviso: null, cancelarCobro: false };
    const abiertoAhora = abierto(c);
    const cambioConQr = abiertoAhora && !vcMismoCarrito(pedConNombres(f.qrCarrito, c.vendibles), lineas);
    if (cambioConQr && c.cancelo === false) return Object.assign(base, { tipo: 'derivar', motivo: 'no_cancelo', aviso: null, cancelarCobro: true });
    // Con la opción `pinReemplazaDireccion`, el pin que COMPLETA la entrega (antes faltaba solo la dirección) cierra el pedido aunque el cliente no haya dicho «pagar»: el QR sale en este turno. Un pedido del catálogo web sigue su propio camino.
    const completaConElPin = typeof E.pinReemplazaDireccion === 'function' && E.pinReemplazaDireccion() && c.cobro.modo === 'real' && f.desdeCatalogo !== true && lineas.length > 0 && E.entregaCompleta(entrega) && !E.entregaCompleta(f.entrega);
    // Con unidades por confirmar, el pin tampoco emite el QR solo: el mismo mensaje sale con «Confirmar pedido».
    if (completaConElPin && !f.cierre && pedPorConfirmar(f, lineas) && !(abiertoAhora && !cambioConQr)) return pedCarritoListoParaConfirmar(c, base, { noEntraron: [], descartadosServidor: 0, nota: '' }, cambioConQr);
    const cerrado = (f.cierre || completaConElPin) && lineas.length ? cerrar(c, Object.assign(base, { cierre: f.cierre || completaConElPin }), abiertoAhora, cambioConQr) : null;
    if (cerrado) return cerrado;
    return { tipo: 'ubicacion', aviso: null, entrega: entrega, patch: { entrega: entrega } };
  }
  return { cerrar, direccionDelCarrito, faltanDelCarrito, resolverCarrito, resolverConfirmar, resolverUbicacion };
}
