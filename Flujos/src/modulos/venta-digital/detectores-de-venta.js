// =============================================================================
// MÓDULO VENTA-DIGITAL · DETECTORES DE LA RESPUESTA DEL MODELO (prefijo `dv`, constantes `DV_`): lo que el CÓDIGO mira en el texto que redactó el modelo para decidir si sale o se descarta (E4, pieza F, 16/12/2026).
// =============================================================================
// ZONA: módulo `venta-digital`. Complemento NUEVO: no se edita `texto-de-venta.js` ni ninguna pieza que otro flujo incluya (`docs/arquitectura/modulos/venta-digital.md`, «### 3»). Fecha de fusión sugerida con su pieza base: 2027-01-31.
// DESPUÉS DE: `frase.js` (core; solo si el flujo arma `d.frase` con `ctFrase`) y de la librería que dé `norm`. NO necesita ninguna otra pieza: cada detector recibe su normalizador (`norm`) y sus dependencias por parámetro, NINGUNA pieza común llama a una `bm*`.
// LEE: nada por sí misma. Los textos fijos (`procedimiento*`, `trasDerivar*`) son plantillas del DATO `frases` del comercio, que llegan por `d.frase(clave, valores)`; el par `<clave>Tu` / `<clave>Usted` lo elige el trato del comercio (`c.base.tratamiento`).
// MENSAJES POR CONVERSACIÓN: 0 agregados ni quitados (solo decide si sale el texto del modelo o el fijo que ya salía). SIN TEXTO NI NOMBRE DE CLIENTE: los léxicos son del castellano; lo que dice el asistente es dato del comercio.
// JS puro: sin `require`, red, reloj ni globales de Node. Los errores se dicen en voz alta (parámetro mal formado = `throw`, nunca un «false» en silencio).
//
// EL ORDEN DE LLAMADA ES CONDUCTA (lo fija el flujo, esta pieza solo permite llamar a cada detector en SU punto; no hay un «revisar todo» que los junte):
//   1. CRUDO (antes de pulir): `dvPideDatoProhibido(crudo, norm)`. Mira el texto tal como lo escribió el modelo (ya sin entidades HTML). Si pide dirección, teléfono, ubicación o transporte, el texto entero no sale.
//   2. PULIDO (después del pulido común, ANTES de `mtMontosValidos` y de `mtConPrecios`): `dvRevisar(pulido, { conEnlace, norm })` junta, en este orden y con el mismo cortocircuito, las tres vallas del texto pulido:
//        'precios' (`dvAfirmaPrecios`), 'enlace' (`dvPrometeEnlace`, solo si `conEnlace !== true`) y 'porcentaje' (`dvPorcentaje`, sobre el texto SIN normalizar). Devuelve '' si pasa o el nombre de la valla que lo descarta.
//      Quedan FUERA y las sigue haciendo el flujo, sobre el resultado: `pulido === ''`, la voz de la marca, el rechazo del pulido común (`cmMotivoDeRechazo`) y los montos (`mtMontosValidos`, `mtConPrecios`).
//   3. SUELTOS (el resto del turno, cada uno en su punto; ningún orden entre ellos salvo el que el flujo ya tiene): `dvAfirmaAgregado`, `dvDaPorHecho`, `dvMencionaPedidoSinHecho`, `dvNiegaCatalogo`, `dvNiegaExistencia`, `dvAfirmaPrecios` (también sobre el texto crudo del modelo),
//      `dvPreguntaProcedimiento` y `dvPreguntaMedioPago` (estas dos miran el texto del CLIENTE).
//
// API (todas puras):
//   dvAfirmaAgregado(texto, procedimiento) · dvDaPorHecho(texto, norm) · dvMencionaPedidoSinHecho(texto, antes, idsCoincidencias, norm) · dvNiegaCatalogo(texto, norm) · dvNiegaExistencia(texto, norm)
//   dvAfirmaPrecios(texto, norm) · dvPrometeEnlace(texto, norm) · dvPideCatalogo(textoCliente, norm) · dvPorcentaje(texto) · dvPideDatoProhibido(texto, norm) · dvPreguntaProcedimiento(textoCliente, norm) · dvPreguntaMedioPago(textoCliente, c, norm)
//   dvRevisar(pulido, { conEnlace, norm }) → '' | 'precios' | 'enlace' | 'porcentaje'
//   dvCrear(d) → { textoProcedimiento(c), textoTrasDerivar(c) }
//     d = { frase(clave, valores), esRetiro(modo), esEnvio(modo), modosPorOmision() }: ninguna se calcula aquí. `frase` completa una plantilla del comercio; `esRetiro` y `esEnvio` clasifican un modo de entrega (los pasa quien los tiene, p. ej. la pieza de entrega); `modosPorOmision()` da los modos cuando `c.modos` no es una lista.
//     c = { base: { tratamiento }, modos, mercado, cobro: { modo } } (el mismo contexto que el flujo ya arma).
//   `norm` es la función que normaliza un texto (minúsculas, sin tildes ni signos); la pasa quien llama. `idsCoincidencias(oracion)` devuelve los ids del catálogo que la oración nombra: la pasa quien llama, con su catálogo ya cerrado dentro.
// Frases del dato `frases` que esta pieza pide: procedimientoTu/Usted ({ENTREGA}, {PAGO}), procedimientoEntregaAmbosTu/Usted, procedimientoEntregaRetiroTu/Usted, procedimientoEntregaEnvioTu/Usted, procedimientoEntregaOtroTu/Usted ({MODOS}),
//   procedimientoPagoArgentinaTu/Usted, procedimientoPagoQrTu/Usted, procedimientoPagoRecepcionTu/Usted y trasDerivarTu/Usted.
// COBRO (prohibición 3): ninguna frase dice «acreditado», «verificado» ni «recibimos tu pago»; el procedimiento solo explica los pasos, y con cobro real nombra el QR que el comercio ya tiene cargado.

// Una promesa de enlace, página o botón que el CÓDIGO no pone: el texto del modelo que la hace se descarta (sale el texto del código). Sobre texto normalizado.
const DV_RE_PROMETE_ENLACE = /\b(enlace|enlaces|link|links|pagina web|sitio web|pagina|catalogo web|ver catalogo|boton|botones)\b/;
// El CLIENTE pide el catálogo o las categorías («me pasa el catálogo con precios?»): el código pone el botón aunque el modelo no lo mencione. Sobre texto normalizado.
const DV_RE_PIDE_CATALOGO = /\b(?:catalogos?|categorias?)\b/;
// La negación del pedido («no quiero el catálogo, cuánto cuesta…», «sin catálogo») se quita antes de mirar: solo con verbos de rechazo, para que «¿no tienen catálogo?» siga siendo un pedido.
const DV_RE_RECHAZA_CATALOGO = /\b(?:no (?:quiero|quisiera|necesito|deseo|me interesan?|hace falta|(?:me )?(?:mandes|envies|mande|envie|pases|pase))|sin)(?: (?:ver|el|la|los|las|un|una|su|tu|ese|esos|otro|mas|ningun|ninguna|me|mandes|envies)){0,3} (?:catalogos?|categorias?)\b/g;
// Con catálogo, NUNCA se niega el catálogo ni se dice «no encuentro eso» a secas. Sobre texto normalizado.
const DV_RE_NIEGA_CATALOGO = /\bno (?:lo |la |los |las )?(?:encuentro|encontre|encontramos)\b[^.!?\n]{0,40}\b(?:catalogo|eso|esa|ese|nada)\b|\bno (?:tenemos|tengo|contamos con|disponemos de|manejamos|hay) (?:un |ningun |el )?catalogo\b|\bno puedo (?:mostrar|mostrarle|mostrarte|compartir|enviar|pasar)\w*\b[^.!?\n]{0,30}\bcatalogo\b|\bno cuento con (?:un |ningun |el )?catalogo\b/;
// Un texto que NIEGA una existencia («no tenemos…», «no contamos con…», «no hay…»). «no hay» no cuenta si sigue «problema / inconveniente / duda…»: eso no niega nada.
const DV_RE_NIEGA_EXISTENCIA = /\bno (?:lo |la |los |las )?(?:tenemos|tengo|contamos|cuento|disponemos|manejamos|vendemos|ofrecemos|trabajamos|existe|existen|encuentro|encontre|encontramos)\b|\bno hay (?!(?:ningun )?(?:problema|inconveniente|duda|apuro|prisa|drama|necesidad|de que preocuparse)\b)/;
// El asistente no AFIRMA «precios actualizados» ni «verifiqué los precios». El imperativo («verifica que el monto…», «verifique el total») le pide algo al CLIENTE: no afirma nada. Sobre texto normalizado.
const DV_RE_AFIRMA_PRECIOS = /\b(?:actualiz\w+|actualic\w+|(?!verific(?:a|que|quen)\b)verific\w+)\b[^.!?]{0,40}\b(?:precios?|catalogo|montos?|costos?)\b|\b(?:precios?|catalogo|montos?|costos?)\b[^.!?]{0,40}\b(?:actualiz\w+|verific\w+|vigentes|al dia|confirmad\w+)\b/;
// Un porcentaje escrito con el signo («10%»): se mira en el texto SIN normalizar.
const DV_RE_PORCENTAJE = /\d\s?%/;
// Un hecho en pasado o de estado («agregué», «anotamos»). Se mira con tildes: «agregué» (hecho) no es «agregue» (pedido: «¿desea que agregue…?»).
const DV_RE_HECHO_PASADO = /(?<!\p{L})(?:agregu[eé]|a[nñ]ad[ií]|sum[eé]|inclu[ií]|anot[eé]|separ[eé]|reserv[eé]|apart[eé]|puse|dej[eé]|guard[eé]|incorpor[eé]|cargu[eé]|registr[eé]|coloqu[eé]|adjunt[eé]|ingres[eé]|apunt[eé]|agregamos|a[nñ]adimos|sumamos|incluimos|anotamos|separamos|reservamos|pusimos|dejamos|guardamos|incorporamos|registramos|cargamos)(?!\p{L})/u;
const DV_RE_HECHO_PRESENTE = /(?<!\p{L})(?:agrego|a[nñ]ado|sumo|incluyo|anoto|pongo|separo|reservo|dejo|guardo|incorporo)(?!\p{L})/u;
// Una oración que da algo por HECHO o en poder del cliente, sin verbo de «agregar» («va el…», «cuenta con el…», «a tu orden», «Listo, …», «ya está en tu pedido»). Sobre cada oración normalizada.
const DV_RE_DA_POR_HECHO = /^(?:(?:ok|claro|perfecto|excelente|muy bien) )?(?:listo|hecho)\b|\b(?:va|van) (?:el|la|los|las|un|una)\b|^(?:ya )?cuentas? con\b|\bya cuentas? con\b|\bpuedes? contar con (?:el|la|los|las)\b|(?<!\b(?:quedo|estoy|estamos|seguimos|quedamos|siempre) )\ba (?:tu|su) orden\b|\bya (?:esta|estan|lo tienes?|la tienes?|los tienes?|las tienes?|lo tiene|la tiene|los tiene|las tiene)\b[^.!?]{0,30}\b(?:pedido|carrito|compra|lista)\b/;
// Una oración que habla del ESTADO del pedido: una mención al pedido, al carrito o a la compra con un verbo de estado, o con «listo».
const DV_RE_MENCION_PEDIDO = /\b(?:pedido|carrito|compra)\b/;
const DV_RE_ESTADO_PEDIDO = /\b(?:va|van|vas|ira|iran|esta|estan|queda\w*|quedo|tienes?|tiene|lleva\w*|incluid\w*|agregad\w*|anadid\w*|sumad\w*|anotad\w*|separad\w*|reservad\w*|list[oa]s?|ya)\b/;
const DV_RE_LISTO_DE_PEDIDO = /\b(?:lo|la|los|las) tienes? list[oa]s?\b|\b(?:esta|estan|queda|quedo|quedaron) list[oa]s?\b|\blist[oa]s? (?:en|con|para) (?:tu|su)\b/;
// El cliente pregunta CÓMO se hace un pedido, se compra o se paga. Sobre el texto normalizado del cliente.
const DV_RE_PREGUNTA_PROCEDIMIENTO = /\bcomo (?:hago|hacer|puedo|se hace|se puede|compro|comprar|pago|pagar|pido|pedir|realizo|realizar|ordeno|ordenar|reservo|reservar|funciona|es el proceso|es el procedimiento)\b|\bque (?:debo|tengo que|necesito) hacer para (?:comprar|pedir|pagar|ordenar)\b|\bproceso de (?:compra|pedido|pago)\b/;
// Un verbo con el que se PIDE un dato (copia de la lista de la pieza de entrega: aquí no se importa para no atar las piezas; si una cambia, la prueba de equivalencia lo dice).
const DV_RE_VERBO_PEDIR = /\b(?:indi\w*|dim\w*|dame|damelo|pas\w+|escrib\w*|necesit\w*|falta\w*|cual|podr\w+|puedes|puede|favor|comparte\w*|envi\w+|mand\w+|quisiera saber|elij\w*|seleccion\w*|desea|toque|toca)\b/;
// Los datos que el asistente NO le pide al cliente: dirección, teléfono, ubicación, flota o empresa de transporte (la flota la define la tienda y esos datos no se piden).
const DV_RE_DATO_NO_SE_PIDE = /\b(?:su direccion|tu direccion|direccion exacta|direccion de (?:entrega|envio|domicilio|su casa|tu casa)|domicilio|telefono|numero de contacto|numero de telefono|whatsapp de contacto|su ubicacion|tu ubicacion|ubicacion exacta|ubicacion actual|flota|flotas|transporte|empresa de transporte|encomienda|terminal de buses)\b/;
const DV_RE_PIDE_CON_VERBO = /\b(?:comparta\w*|mande\w*|pase\w*)\b/;
// Medios de pago que se nombran en una pregunta del cliente.
const DV_RE_PREGUNTA_PAGO = /\b(?:pag\w+|aceptan|acepta|reciben|recibe|se puede|puedo|manejan)\b/;
const DV_RE_MEDIOS_DE_PAGO = /\b(?:tarjeta|tarjetas|efectivo|contra ?entrega|contraentrega|cheque|credito|debito|cuotas|paypal|tigo money|mercado ?pago|transferencia|transferencias|deposito|qr|alias)\b/g;
const DV_RE_MEDIO_ALIAS = /^(?:transferencias?|alias)$/;
const DV_RE_MEDIO_QR = /^qr$/;
const DV_RE_MEDIO_NINGUNO = /^$/;

function dvNormDe(norm) {
  if (typeof norm !== 'function') throw new Error('dv: falta la función `norm` (normaliza un texto) que pasa quien llama');
  return norm;
}
function dvTexto(texto) { return String(texto === undefined || texto === null ? '' : texto); }
// Oraciones de un texto: se corta tras «.», «!», «?» o salto de línea (sin perder el signo).
function dvOraciones(texto, conEspacio) { return dvTexto(texto).split(conEspacio ? /(?<=[.!?\n])\s+/ : /(?<=[.!?\n])\s*/); }

// ¿El texto AFIRMA como HECHO que algo quedó en el pedido o en poder del cliente? Red secundaria por verbos; la decisión principal es de quien sabe si el pedido cambió.
// Solo se borra «que + verbo» (subjuntivo: «¿desea que agregue…?»); «que te agregué» (con pronombre) sí se mira. Con `procedimiento === true` las formas en presente de la explicación («la agrego a tu pedido») no cuentan.
function dvAfirmaAgregado(texto, procedimiento) {
  const t = dvTexto(texto).toLowerCase().replace(/\bque (?!(?:te|le|se|me|lo|la|les|nos) )\w+/g, ' ');
  return DV_RE_HECHO_PASADO.test(t) || (procedimiento !== true && DV_RE_HECHO_PRESENTE.test(t));
}
// ¿Alguna oración da algo por hecho sin verbo de «agregar»?
function dvDaPorHecho(texto, norm) {
  const n = dvNormDe(norm);
  return dvOraciones(texto, false).some((crudo) => DV_RE_DA_POR_HECHO.test(n(crudo)));
}
// ¿Alguna oración habla del estado del pedido? Con el pedido vacío (`antes` sin piezas) toda mención así es falsa. Con piezas que ya estaban, hablar de UNA DE ELLAS es legítimo; lo que no sale es una oración que nombra una pieza que NO estaba.
// `idsCoincidencias(oracion)` devuelve los ids del catálogo que la oración nombra (lo pasa quien llama; esta pieza no conoce el catálogo). `antes`: las líneas del pedido antes del turno (cada una con `id`).
function dvMencionaPedidoSinHecho(texto, antes, idsCoincidencias, norm) {
  const n = dvNormDe(norm);
  if (typeof idsCoincidencias !== 'function') throw new Error('dv: falta `idsCoincidencias` (función: oración -> ids del catálogo) que pasa quien llama');
  const previos = new Set((Array.isArray(antes) ? antes : []).map((l) => l.id));
  return dvOraciones(texto, false).some((crudo) => {
    const o = n(crudo);
    const habla = (DV_RE_MENCION_PEDIDO.test(o) && DV_RE_ESTADO_PEDIDO.test(o)) || DV_RE_LISTO_DE_PEDIDO.test(o);
    if (!habla) return false;
    if (previos.size === 0) return true;
    return idsCoincidencias(crudo).some((x) => !previos.has(x));
  });
}
function dvNiegaCatalogo(texto, norm) { return DV_RE_NIEGA_CATALOGO.test(dvNormDe(norm)(texto)); }
function dvNiegaExistencia(texto, norm) { return DV_RE_NIEGA_EXISTENCIA.test(dvNormDe(norm)(texto)); }
function dvAfirmaPrecios(texto, norm) { return DV_RE_AFIRMA_PRECIOS.test(dvNormDe(norm)(texto)); }
function dvPrometeEnlace(texto, norm) { return DV_RE_PROMETE_ENLACE.test(dvNormDe(norm)(texto)); }
function dvPideCatalogo(textoCliente, norm) { return DV_RE_PIDE_CATALOGO.test(dvNormDe(norm)(dvTexto(textoCliente)).replace(DV_RE_RECHAZA_CATALOGO, ' ')); }
// ¿Pregunta QUÉ PRODUCTOS hay (o pide el catálogo o las categorías)? Y ¿el mensaje que va a salir es la LISTA de categorías (todas sus filas abren una categoría)? (decisión de Andres del 23/12/2026)
const DV_RE_PIDE_PRODUCTOS = /\bque (?:otros |mas )?(?:productos|cosas|articulos) (?:mas )?(?:tienen|tienes|hay|venden|manejan|ofrecen)\b|\bque (?:mas )?(?:tienen|venden|ofrecen)(?: en (?:la )?tienda)?$/;
function dvPideProductos(textoCliente, norm) { return dvPideCatalogo(textoCliente, norm) || DV_RE_PIDE_PRODUCTOS.test(dvNormDe(norm)(dvTexto(textoCliente)).trim()); }
function dvEsListaDeCategorias(m) {
  const i = m && m.payload && m.payload.interactive;
  const filas = i && i.type === 'list' && i.action ? [].concat.apply([], (i.action.sections || []).map((s) => s.rows || [])) : [];
  return filas.some((f) => String(f.id).indexOf('cat:') === 0) && filas.every((f) => /^(?:cat|pag):/.test(String(f.id)));
}
// El porcentaje se mira SIN normalizar (el signo «%» no sobrevive a la normalización).
function dvPorcentaje(texto) { return DV_RE_PORCENTAJE.test(dvTexto(texto)); }
// ¿Alguna oración NOMBRA un dato que no se pide Y lo pide (con «?» o con un verbo de pedir)? Describir («nuestra dirección es…») no es pedir. Se llama sobre el texto CRUDO, antes de pulir.
function dvPideDatoProhibido(texto, norm) {
  const n = dvNormDe(norm);
  return dvOraciones(texto, true).some((oracion) => {
    const t = n(oracion);
    return DV_RE_DATO_NO_SE_PIDE.test(t) && (/[?¿]/.test(oracion) || DV_RE_VERBO_PEDIR.test(t) || DV_RE_PIDE_CON_VERBO.test(t));
  });
}
function dvPreguntaProcedimiento(textoCliente, norm) { return DV_RE_PREGUNTA_PROCEDIMIENTO.test(dvNormDe(norm)(textoCliente)); }
// Una pregunta por un MEDIO de pago. Devuelve null si no lo es, 'cargado' si todos los medios nombrados son el que el comercio tiene cargado (Argentina: transferencia o alias; QR real: «qr»; sin cobro, ninguno) y 'otro' si alguno no lo es.
function dvPreguntaMedioPago(textoCliente, c, norm) {
  const n = dvNormDe(norm)(textoCliente);
  if (!DV_RE_PREGUNTA_PAGO.test(n)) return null;
  const medios = n.match(DV_RE_MEDIOS_DE_PAGO);
  if (!medios) return null;
  const cargado = c && c.mercado === 'AR' ? DV_RE_MEDIO_ALIAS : (c && c.cobro && c.cobro.modo === 'real' ? DV_RE_MEDIO_QR : DV_RE_MEDIO_NINGUNO);
  return medios.every((m) => cargado.test(m)) ? 'cargado' : 'otro';
}
// Las tres vallas del texto PULIDO, en este orden y cortando en la primera: 'precios', 'enlace' (solo sin enlace que el código ponga) y 'porcentaje'. Devuelve '' si pasa. Se llama ANTES de los montos; no mira la voz ni el rechazo del pulido común (los hace el flujo).
function dvRevisar(pulido, opciones) {
  if (typeof pulido !== 'string') throw new Error('dvRevisar: el texto pulido debe ser un texto');
  if (opciones === null || typeof opciones !== 'object') throw new Error('dvRevisar: faltan las opciones { conEnlace, norm }');
  const norm = dvNormDe(opciones.norm);
  if (DV_RE_AFIRMA_PRECIOS.test(norm(pulido))) return 'precios';
  if (opciones.conEnlace !== true && DV_RE_PROMETE_ENLACE.test(norm(pulido))) return 'enlace';
  if (DV_RE_PORCENTAJE.test(pulido)) return 'porcentaje';
  return '';
}
// d = { frase(clave, valores), esRetiro(modo), esEnvio(modo), modosPorOmision() }. Los textos fijos salen de las plantillas del comercio; el trato lo da `c.base.tratamiento` (`'usted'` o tuteo).
function dvCrear(d) {
  if (d === null || typeof d !== 'object') throw new Error('dvCrear: falta `d`');
  for (const k of ['frase', 'esRetiro', 'esEnvio', 'modosPorOmision']) if (typeof d[k] !== 'function') throw new Error('dvCrear: falta la función `d.' + k + '`');
  const trato = (c) => (c && c.base && c.base.tratamiento === 'usted' ? 'Usted' : 'Tu');
  // Texto fijo de la ventana tras derivar a recepción, en el trato del comercio.
  function textoTrasDerivar(c) { return d.frase('trasDerivar' + trato(c), {}); }
  // El procedimiento de compra y de pago, texto FIJO del código: no afirma nada agregado, no pide «pagar» y no dice ninguna frase de acreditación. Se arma por lo que el comercio TIENE cargado (QR real, alias en Argentina, o recepción) y por sus modos de entrega.
  function textoProcedimiento(c) {
    const t = trato(c);
    const modos = c && Array.isArray(c.modos) ? c.modos : d.modosPorOmision();
    const hayRetiro = modos.some((m) => d.esRetiro(m));
    const hayEnvio = modos.some((m) => d.esEnvio(m));
    let entrega;
    if (hayRetiro && hayEnvio) entrega = d.frase('procedimientoEntregaAmbos' + t, {});
    else if (hayRetiro) entrega = d.frase('procedimientoEntregaRetiro' + t, {});
    else if (hayEnvio) entrega = d.frase('procedimientoEntregaEnvio' + t, {});
    else entrega = d.frase('procedimientoEntregaOtro' + t, { MODOS: modos.join(' o ') });
    let pago;
    if (c && c.mercado === 'AR') pago = d.frase('procedimientoPagoArgentina' + t, {});   // sin nombrar el alias: con el alias apagado el pago pasa con recepción y esa promesa no se cumpliría
    else if (c && c.cobro && c.cobro.modo === 'real') pago = d.frase('procedimientoPagoQr' + t, {});
    else pago = d.frase('procedimientoPagoRecepcion' + t, {});
    return d.frase('procedimiento' + t, { ENTREGA: entrega, PAGO: pago });
  }
  return { textoProcedimiento, textoTrasDerivar };
}
