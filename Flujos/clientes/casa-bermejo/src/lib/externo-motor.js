// =============================================================================
// BM-VENTA (prefijos `bm`): la decisión de la venta de un comercio con catálogo externo, PURA y compartida (B3b). Derivada de `walisuma/src/lib/wl-venta.js` (HUECO declarado en PROPIO.md)
// =============================================================================
// Se pega DESPUÉS de `bm.js` (datos, textos y ficha) en todos los nodos `todo`. «Armar avisos» y «Armar mensajes» llaman a `vxResolver` con las MISMAS entradas, así que deciden lo mismo: el aviso al comercio se arma antes de saber si salió, y el texto al cliente después. Los nodos que lo llaman llevan además los paquetes `mensajes` y `filtro` (los `cm*`).
// EL MODELO CONVERSA Y PROPONE; EL CÓDIGO CALCULA Y DECIDE:
//   - las líneas del pedido salen de `vcLineas` (ids contra el catálogo vendible; cualquier precio, total o descuento del modelo se ignora; 30 líneas y 50 unidades por producto);
//   - el total es `vcTotalCentavos` de esas líneas (nunca suma envío) y el monto del QR sale de ahí, jamás del modelo ni del cliente;
//   - el cobro es REAL (el QR del comercio; el dinero va a su cuenta): jamás se dice «pago acreditado», «verificado» ni «recibimos tu pago»;
//   - lo redactado por el modelo pasa por `cmRevisarRedaccion` y por la revisión de voz, montos y emojis; si falla, sale un texto fijo;
//   - solo se ofrece lo que se cumple: ante un error, una consulta sin respuesta, una pieza sin precio o un pedido por volumen, lo único que se ofrece es pasar con recepción (aviso al comercio MÁS el botón). CI/DNI y celular de quien recoge (envío y recojo, decisión del 01/12/2026; antes el CI solo en el envío): van a la entrega y al pedido del servidor, nunca a la memoria de la charla (`vxParaMemoria` los enmascara). El NIT no se guarda en ninguna parte.

// -----------------------------------------------------------------------------
// Lo que la consola entrega (`configuracionFlujo`): catálogo, cobro y venta
// -----------------------------------------------------------------------------
// (`pnlPanelDe`, `pnlMediaId`, `pnlCobro` y `pnlCobroCerrado` son la pieza común `panel-de-cobro-y-comprobante.js`, E3.) El catálogo vivo de NovuTienda: la lectura de la respuesta, lo que se puede vender hoy y las piezas agotadas son la pieza común `venta-digital/catalogo-externo-complemento.js` (`cx*`, E4 pieza B1, 16/12/2026; `cxRespuestaHttp`, `cxAgotados`).
// Un catálogo que no se pudo leer NUNCA se improvisa: el turno pasa con un vendedor (aviso + botón). Envoltura mínima, hasta E5: los dominios de foto salen de «Config base» (`hostsFoto`).
function vxCatalogo(resp, ahoraMs, base, mercado) { return cxCatalogo(resp, ahoraMs, cbEsObjeto(base) ? base.hostsFoto : undefined, mercado); }

// NOMBRE Y DOCUMENTO (E4, pieza A2 de core `nombre-y-documento.js`, `nd*`): la validación del nombre, del documento y del texto libre es de la pieza común; aquí solo se le entregan las intenciones del flujo (pagar, pedir una persona, pedir un descuento), la cola de confirmación y los datos del comercio (`nombreYDocumento`: los rótulos del documento y las palabras de «no documento»). Se crea en el primer uso.
let vxNdInst = null;
const vxNd = new Proxy({}, { get: (_, k) => { if (vxNdInst === null) vxNdInst = ndCrear({ norm: (t) => vcNorm(t), linea: (t, max) => cbLinea(t, max), sinConfirmacion: (t) => vxSinConfirmacion(t),
  intenciones: [(n) => vxQuierePagar(n), (n) => vxQuiereHablar(n), (n) => qdPideDescuento(n)], rotulos: vdDato('nombreYDocumento').rotulos, calificadoresNumero: vdDato('nombreYDocumento').calificadoresNumero }); return vxNdInst[k]; } });
// El `coincide` de la pieza: ¿hay coincidencias de `t` con el catálogo `vendibles`? (sin catálogo, nunca).
function vxCoincideCon(vendibles) { return (t) => { if (!Array.isArray(vendibles) || vendibles.length === 0) return false; const co = vxCz.puntuar(t, vendibles); return Array.isArray(co) && co.length > 0; }; }
function vxEsControl(t) { return vxNd.esControl(t); }
function vxNombreRechazado(t, vendibles) { return vxNd.nombreRechazado(t, vxCoincideCon(vendibles)); }
function vxTextoLibreValido(texto, max, esCiudad) { return vxNd.textoLibreValido(texto, max, esCiudad, (t) => vxFraseDeModo(t, true) !== ''); }
function vxNombreValido(valor, textoCliente, minPalabras, vendibles, conDato) { return vxNd.nombreValido(valor, textoCliente, minPalabras, vxCoincideCon(vendibles), conDato); }
function vxNombreDeSaludo(texto, vendibles) { return vxNd.nombreDeSaludo(texto, vxCoincideCon(vendibles)); }
function vxCiDelTextoDet(texto, aceptaSuelto, mercado, celularListo) { return vxNd.documentoDelTexto(texto, aceptaSuelto, mercado, celularListo); }
function vxCiDelTexto(texto, aceptaSuelto) { return vxCiDelTextoDet(texto, aceptaSuelto).valor; }
// ENTREGA POR PASOS (E4, pieza A1 `modulos/pedidos/entrega-por-pasos.js`, `ep*`): el modo, los datos de la entrega, qué falta, la pregunta de cada paso, el resumen y el enmascarado son de la pieza común. Aquí solo se le entregan los datos del comercio (`entregaPorPasos`, las frases `entrega*`, los departamentos) y la validación del nombre, el documento y el texto libre (A2, arriba). Se crea en el primer uso. Las `bm*` de abajo son envolturas
// de una línea, para las pruebas y los nodos que aún las nombran: se retiran en E5.
let vxEpInst = null;
const vxEp = new Proxy({}, { get: (_, k) => { if (vxEpInst === null) vxEpInst = epCrear({
  norm: (t) => vcNorm(t), linea: (t, max) => cbLinea(t, max), frase: (clave, valores) => vdFrase(clave, valores), usted: () => true,
  pasos: () => vdDato('entregaPorPasos').pasos, listas: () => ({ departamento: Object.assign({}, vdDato('entregaPorPasos').listas.departamento, { filas: vxDepartamentos() }) }),
  modosPorOmision: () => vdDato('entregaPorPasos').modosPorOmision, titulos: () => vdDato('entregaPorPasos').titulos, etiquetas: () => vdDato('entregaPorPasos').etiquetas,
  leyendaSitio: NS_LEYENDA_SITIO, entregaDeFichaBase: (v) => vxEntregaDeFicha(v), paraMemoria: (t) => vxParaMemoria(t), fuerte: vxNd.fuerte,
  nombreValido: (valor, texto, min, vendibles, conDato) => vxNombreValido(valor, texto, min, vendibles, conDato), documentoDelTexto: (t, suelto, mercado, celularListo) => vxCiDelTextoDet(t, suelto, mercado, celularListo),
  textoLibreValido: (t, max, esCiudad) => vxTextoLibreValido(t, max, esCiudad), esControl: (t) => vxEsControl(t), puntuarCoincidencias: (t, v, sinTope) => vxCz.puntuar(t, v, sinTope),
}); return vxEpInst[k]; } });
function vxEsEnvio(...a) { return vxEp.esEnvio(...a); }
function vxEsRetiro(...a) { return vxEp.esRetiro(...a); }
function vxModos(...a) { return vxEp.modos(...a); }
function vxMezclarEntrega(...a) { return vxEp.mezclar(...a); }
function vxModoDeBoton(...a) { return vxEp.modoDeBoton(...a); }
function vxBotonesDeEntrega(...a) { return vxEp.botones(...a); }
function vxOfreceBotonesDeEntrega(...a) { return vxEp.ofreceBotones(...a); }
function vxSinConfirmacion(...a) { return vxEp.sinConfirmacion(...a); }
function vxEsConsulta(...a) { return vxEp.esConsulta(...a); }
function vxFraseDeModo(...a) { return vxEp.fraseDeModo(...a); }
function vxModoDicho(...a) { return vxEp.modoDicho(...a); }
function vxCiudadYAclaracion(...a) { return vxEp.ciudadYAclaracion(...a); }
function vxProvinciaCiudadDireccion(...a) { return vxEp.provinciaCiudadDireccion(...a); }
function vxEntregaDeTurno(nueva, antes, texto, modos, estado) { return etEntregaDeTurno(vxEp.entregaDeTurno(nueva, antes, texto, modos, estado), antes, texto, modos, estado, { norm: (t) => vcNorm(t), lugares: [].concat(...Object.values(vdDato('catalogoExterno').lugaresDeEnvio)), modoDeBoton: (id, m) => vxModoDeBoton(id, m), esRetiro: (m) => vxEsRetiro(m), rechaza: (t) => vxNombreRechazado(t, estado && estado.vendibles), esDelSitio: (t) => String(t).replace(NS_LEYENDA_SITIO, ' ') !== String(t) }); }   // ajustes n.º 10 de Silvana (botón de Andres, 17/12/2026): el modo deducido y el nombre completo (pieza común `entrega-del-turno.js`)
function vxPidioDato(...a) { return vxEp.pidioDato(...a); }
function vxPasosDe(...a) { return vxEp.pasosDe(...a); }
function vxDatoFalta(...a) { return vxEp.datoFalta(...a); }
function vxEtiquetaDeDato(...a) { return vxEp.etiquetaDeDato(...a); }
function vxPasoActual(...a) { return vxEp.pasoActual(...a); }
function vxEntregaFalta(...a) { return vxEp.falta(...a); }
function vxEntregaCompleta(...a) { return vxEp.completa(...a); }
function vxPideDeEntrega(...a) { return vxEp.pide(...a); }
function vxPreguntaDeDato(...a) { return vxEp.preguntaDeDato(...a); }
function vxPreguntaDelPaso(...a) { return vxEp.preguntaDelPaso(...a); }
function vxInteractivoDePide(...a) { return vxEp.interactivoDePide(...a); }
function vxLugarDeEntrega(...a) { return vxEp.lugar(...a); }
function vxDireccionPedido(...a) { return vxEp.direccionPedido(...a); }
function vxDatosResumen(...a) { return vxEp.datosResumen(...a); }
function vxEnmascararDocumento(...a) { return vxEp.enmascararDocumento(...a); }
function vxEnmascararContacto(...a) { return vxEp.enmascararContacto(...a); }
function vxEntregaTexto(...a) { return vxEp.entregaTexto(...a); }
// UN DEPARTAMENTO SOLO SALE DE LA LISTA. Único atajo: si el asistente la pidió (`pide`) y el mensaje ENTERO es el nombre exacto de una opción de esa lista (sin tildes ni mayúsculas), vale como si la hubiera tocado (es el respaldo cuando el cliente no ve la lista). Un texto libre que solo CONTIENE el nombre («vivo cerca de Cochabamba») nunca fija nada. Devuelve el id o ''.
function vxIdPorNombreExacto(dato, texto) { return vxCz.idPorNombreExacto(vxFilasDeLista(dato), texto); }
// EL MENSAJE PEGADO DEL SITIO (formato de NovuTienda): la nota del cliente, lo que el sitio dijo y no entró, las líneas y los montos son la pieza común `catalogo-web/nota-del-sitio.js` (`ns*`, E4 pieza B2, 16/12/2026). Las frases del aviso (`avisoSitio*`, `notaDelAviso`) son DATO del comercio en `frases`; la red NIEGA_IA se inyecta (`NIEGA_IA_NORMALIZADO`). Dos instancias, una por trato (la pieza lee el trato de `d.usted()`).
// Las dos instancias de la nota del sitio (tuteo y usted) se crean en el primer uso, no al cargar: la pieza valida sus dependencias al crearse.
function vxNsPerezosa(usted) {
  let o = null;
  return new Proxy({}, { get: (_, k) => { if (o === null) o = nsCrear({ frase: (clave, valores) => vdFrase(clave, valores), usted: () => usted, niegaIa: NIEGA_IA_NORMALIZADO }); return o[k]; } });
}
const vxNs = vxNsPerezosa(false);
const vxNsUsted = vxNsPerezosa(true);
function vxAvisoDelSitio(texto, vendibles, usted, textoNota) { return (usted === true ? vxNsUsted : vxNs).avisoDelSitio(texto, vendibles, textoNota); }
// -----------------------------------------------------------------------------
// Intenciones que decide el CÓDIGO sobre el texto del cliente (normalizado con `vcNorm`)
// -----------------------------------------------------------------------------
// Una ORDEN de pagar o de cerrar el pedido; «confirmo que es para La Paz» no lo es. ¿El carrito de la ficha sigue vendible TAL CUAL (ninguna pieza se agotó, perdió su precio ni cambió de cantidad desde el resumen)? Si no, el toque de «Confirmar pedido» NO cierra: el cliente vería otro pedido que el que confirmó.
// Las piezas del carrito guardado, YA validadas contra el catálogo de ahora y con su precio: lo que se compara con la huella del botón (si una pieza se agotó o cambió de precio, la huella ya no coincide).
function vxLineasParaHuella(carrito, vendibles) {
  return vcLineas(Array.isArray(carrito) ? carrito : [], vendibles).lineas.map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: l.detalle || '', precioCentavos: l.precioCentavos }));
}
function vxCarritoVigente(carrito, vendibles) {
  const guardado = Array.isArray(carrito) ? carrito : [];
  const vigente = vcLineas(guardado, vendibles).lineas;
  return vigente.length === guardado.length && guardado.every((l, i) => vigente[i] && vigente[i].id === l.id && vigente[i].cantidad === l.cantidad);
}
const VX_CONFIRMO_A_SECAS =/^(?:si |ok |dale |listo )?(?:confirmo|confirmado)$/;
// Una PREGUNTA no es una orden: se mira el texto CRUDO, porque `vcNorm` quita «¿?» y «¿confirmo?» quedaba igual a «confirmo». `crudo` es opcional (sin él, solo se mira el normalizado, como siempre).
function vxEsPregunta(crudo) { return /[?¿]/.test(String(crudo === undefined || crudo === null ? '' : crudo)); }
function vxQuierePagar(n, crudo) {
  const t = String(n || '');
  if (vxEsPregunta(crudo)) return false;
  if (/\b(no|aun no|todavia no)\s+(quiero\s+)?(pagar|confirmar|cerrar)\b|\bno confirmo\b/.test(t)) return false;
  // Una pregunta no es una orden («¿cómo puedo pagar?», «¿se puede pagar con tarjeta?»): el cierre queda fijo en la ficha y dispararía un QR no pedido.
  if (/^(como|que|donde|cuando|cual|cuanto|se puede|puedo|es posible|hay|aceptan|tienen)\b/.test(t) || /\b(se puede|puedo|con tarjeta|aceptan|metodos? de pago|formas? de pago)\b/.test(t)) return false;
  // «Confirmo» a secas (o «sí, confirmo», «confirmado») es la orden de cierre; el llamador solo la honra con el pedido ya completo (`completoAntes`). «Confirmo mi dirección» no cierra: solo el mensaje entero.
  if (VX_CONFIRMO_A_SECAS.test(t)) return true;
  return /\b(pagar|pagare|pagamos|(?:mandame|enviame|envia|manda|dame|pasame|quiero|necesito) (?:ya )?el qr|confirmo (el|mi|la) (pedido|compra)|confirmar (el|mi) pedido|cerrar (el|mi) pedido|cerremos (el|mi) pedido|me los? llevo|lo llevo|los llevo|proceder? (con )?(el|mi|la) (pedido|pago|compra))\b/.test(t);
}
// «Confirmo» a secas solo pide el alias con el pedido ya completo (`completoAntes`), igual que el cierre de Bolivia; «pagar» y el botón no lo necesitan. La decisión es de la pieza `aaPideAlias`; aquí solo las tres decisiones del flujo.
function vxPideAlias(seleccionId, n, completoAntes, crudo) { return aaPideAlias(seleccionId, n, completoAntes, crudo, { esPregunta: vxEsPregunta, quierePagar: vxQuierePagar, confirmoASecas: (t) => VX_CONFIRMO_A_SECAS.test(t) }); }
function vxPideIdentidad(n) {
  return /\b(eres|sos|es|seras)\s+(un |una )?(bot|robot|ia|inteligencia artificial|maquina|programa|persona|humano|humana|real)\b|\b(hablo|estoy hablando|hablando) con (un |una )?(bot|robot|ia|persona|humano|humana|maquina)\b|\bpersona real\b|\bes un bot\b|\bquien eres\b|\bcon quien hablo\b/.test(String(n || ''));
}
function vxCorporativo(n) {
  return /\b(corporativ\w*|empresarial\w*|mayorista|mayoreo|al por mayor|por mayor|por volumen|volumen|para (mi |la |nuestra )?(empresa|oficina|institucion)|obsequios? (para|de) (mi |la |nuestra )?(empresa|oficina|clientes)|regalos? (para|de) (mi |la |nuestra )?(empresa|oficina|clientes|personal)|souvenirs?|\d{3,} (unidades|piezas|cajas|regalos|llaveros))\b/.test(String(n || ''));
}
function vxPideFactura(n) {
  return /\b(factura|facturar|facturacion|nit|razon social)\b/.test(String(n || ''));
}
// G3 (duodécima ronda): una palabra de rol humano o de contacto. Con el pedido vacío la marca `quiereHablar` del modelo solo vale si el texto del cliente trae una (el detector por código puro, `vxQuiereHablar`, vale por sí solo). «alguien» solo cuenta junto a un verbo de contacto («¿alguien sabe el precio?» no es pedir una persona).
function vxRolHumano(n) {
  const t = String(n || '');
  return /\b(?:persona|personas|humano|humana|asesor|asesora|vendedor|vendedora|dueno|duena|encargado|encargada|gerente|jefe|ventas|recepcion|llamar|llamarme|llamen|llamenme|llaman|llamada|atender|atienda|atiende|atienden|atencion|ayuda|hablar|comunicar|comunicas|comunicame|telefono)\b/.test(t)
    || (/\balguien\b/.test(t) && /\b(?:atienda|atiende|atender|hable|hablar|llame|llamar|comunic\w*|responda|ayude|ayuda|pase|pasa\w*)\b/.test(t));
}
// «necesito ayuda de una persona real»: pedir ayuda de una persona NO es la pregunta de identidad; se decide antes que ella.
function vxPideAyudaHumana(n) {
  return /\bayuda (?:de|con|por parte de) (?:una |un )?(?:persona|humano|humana|asesor|asesora|alguien|vendedor|vendedora)\b/.test(String(n || ''));
}
function vxQuiereHablar(n) {
  if (vxPideAyudaHumana(n)) return true;
  // El mensaje ENTERO «vendedor», «humano», «persona», «una persona», «quiero un vendedor»…: deriva por código, sin depender de que el modelo marque `quiereHablar`.
  if (/^(?:(?:quiero|necesito|busco|pasame con|comunicame con)\s+)?(?:un |una |el |la )?(?:vendedor|vendedora|humano|humana|persona|asesor|asesora)(?: real| humano| humana)?$/.test(String(n || '').trim())) return true;
  // Formas de pedir a una persona (sin tildes, el texto ya viene normalizado): «hablar con alguien», «pásame con una persona», «atención humana», «un asesor», «me atiende alguien», «quiero un humano».
  return /\b(hablar con (una |un )?(persona|humano|asesor|asesora|encargado|encargada|vendedor|vendedora|alguien|recepcion)|asesor|asesora|encargad[oa]|recepcion|atencion al cliente|que me llamen|llamenme|llamarme|atencion (humana|personal|real)|(pasame|comunicame|ponme|conectame|derivame) con (alguien|una persona|un humano|una humana|un vendedor|una vendedora|el encargado|la encargada)|me (atiende|atienda|atienden|atiendan) (alguien|una persona|un humano|una humana)|alguien me (atienda|atiende|responda)|(un|una) (humano|humana)|hablar con un humano)\b/.test(String(n || ''));
}
// EL ENLACE DEL CATÁLOGO (B2, 27/11/2026; la «D7» del 24/11 queda DEROGADA por Andres: el catálogo devuelve el pedido al chat para pagar y el enlace sale SIEMPRE que el cliente lo pida, también con un pedido o un QR en curso). Sale del DATO del comercio `enlaceCatalogo` de «Config base» (https validado por la pieza común `cwUrlValida`; NUNCA una dirección fija en el código). De respaldo, el `catalogoWeb.enlace` que manda la consola para ESTA conversación.
// El dato tiene que apuntar al catálogo simple (solo productos, descripciones y precios), no a la portada del sitio: el código no puede distinguirlo, lo garantiza quien carga el dato. El sitio Wegic nunca se ofrece (no es del comercio).
// Los enlaces ajenos que nunca se ofrecen (p. ej. un sitio que no es del comercio) son DATO del comercio (`catalogoExterno.enlacesAjenos`); el resto lo decide la pieza común `cxEnlaceCatalogo`.
function vxEnlaceCatalogo(base, panel) { return cxEnlaceCatalogo(base && typeof base === 'object' ? base.enlaceCatalogo : '', panel, vdDato('catalogoExterno').enlacesAjenos); }
// R58 / I-4 «Solo escribe el código» (decisión de Andres, 27/11/2026; reemplaza la lista blanca de la cuarta ronda, que ninguna lista de frases podía cerrar).
// EXCEPCIÓN EXPRESA (D-B, Andres, 28/11/2026): el pase a recepción originado SOLO en falta de avance (motivo `sin_avance`) NO abre esta ventana; si después el cliente pide algo concreto, se atiende normal. La ventana queda para cuando el cliente pidió una persona o hubo un error.
// PROPIEDAD: durante la ventana de 2 h tras pasar con recepción, sin cambio del pedido en el turno, NINGÚN texto redactado por el modelo sale (sea cortesía, oferta, afirmación o pregunta). Responde solo el código:
// lo que ya contesta por código (horario, ubicación, catálogo, estado del pedido) y, para todo lo demás, `vxTextoTrasDerivar(c)` (en el trato del comercio). Nunca la pregunta fija (`vxPreguntaFija`) ni coincidencias del catálogo en esa ventana. No hay lista de frases: no hay nada que enumerar.
// R58 / I-1 «Ningún texto del modelo con el pedido vacío» (la dueña, 28/11/2026, décima ronda del #1142; reemplaza la «Regla estricta», la «Pregunta fija» y el validador de cifras, que tres rondas de revisión no lograron cerrar).
// PROPIEDAD: con el pedido VACÍO y sin cambios en el turno NINGÚN texto redactado por el modelo llega al cliente (ni una pregunta, ni una cantidad, ni un monto, ni un nombre de pieza). Sale SOLO lo que arma el CÓDIGO: la oración de coincidencias (nombre y precio del catálogo vivo, texto fijo en los dos tratamientos),
// la pregunta fija `vxIcx.preguntaFija(c)`, las categorías o el texto fijo del procedimiento. No hay nada que validar ni enumerar: la barrera es estructural.
// LA VÁLVULA DE «SIN AVANCE» (D-A/D-B de Andres, 28/11/2026; criterio de la novena ronda, confirmado por la dueña). Todo por ESTADO de la ficha (nunca por comparar textos):
//  - el contador `sinAvance` cuenta los mensajes seguidos del cliente que no avanzan (el saludo vago ya es el 1.º): 1.º pregunta fija, 2.º categorías (nunca deriva), 3.º recepción con aviso y botón (`sin_avance`, sin ventana de 2 h);
//  - caduca a los 30 minutos sin mensajes del cliente, medidos con la HORA DEL MENSAJE de WhatsApp (`mensajeMs`), no con la hora de la ejecución: un reintento de n8n del mismo mensaje no lo reinicia;
//  - una consulta que el código respondió con una coincidencia real, o que pidió el catálogo, es avance y lo reinicia; cualquier otra ruta lo reinicia;
//  - tras un comprobante cotejado (o con el pedido de Argentina anotado) el contador no corre: «gracias» repetido no deriva.
const VX_CADUCA_SIN_AVANCE_MS = 30 * 60 * 1000;
function vxSinAvancePrevio(f, mensajeMs) {
  if (!f || !(f.ultimoMensajeMs > 0)) return { sinAvance: f && f.sinAvance > 0 ? f.sinAvance : 0, fallos: f && f.fallos > 0 ? f.fallos : 0 };
  const vencido = mensajeMs - f.ultimoMensajeMs > VX_CADUCA_SIN_AVANCE_MS;
  return { sinAvance: vencido ? 0 : f.sinAvance, fallos: vencido ? 0 : f.fallos };
}
function vxSinContador(f, mensajeMs) {
  // Tras un comprobante cotejado el contador no corre durante 30 min; después, normal.
  return !!f && ((f.comprobanteMs > 0 && Math.abs(mensajeMs - f.comprobanteMs) <= VX_CADUCA_SIN_AVANCE_MS) || f.aliasEstado === 'pedido' || f.aliasEstado === 'abierto' || f.aliasEstado === 'fin');
}
// Cuánto dura «recién pasó con recepción» para R58.
const VX_VENTANA_TRAS_DERIVAR_MS = 2 * 60 * 60 * 1000;
// DETECTORES DE LA RESPUESTA DEL MODELO (E4, pieza F `modulos/venta-digital/detectores-de-venta.js`, `dv*`): lo que el CÓDIGO mira en el texto del modelo (afirma lo agregado, da por hecho, niega el catálogo o una existencia, afirma precios, promete un
// enlace, pide un dato que no se pide) y los textos fijos del procedimiento y de la ventana tras derivar (frases `procedimiento*` y `trasDerivar*` del comercio) son de la pieza común. Las `bm*` de abajo son envolturas de una línea: se retiran en E5.
const vxDv = dvCrear({ frase: (clave, valores) => vdFrase(clave, valores), esRetiro: (m) => vxEsRetiro(m), esEnvio: (m) => vxEsEnvio(m), modosPorOmision: () => vdDato('entregaPorPasos').modosPorOmision });
function vxAfirmaAgregado(texto, procedimiento) { return dvAfirmaAgregadoConTilde(texto, procedimiento); }
function vxDaPorHecho(texto) { return dvDaPorHecho(texto, vcNorm); }
function vxMencionaPedidoSinHecho(texto, antes, vendibles) { return dvMencionaPedidoSinHecho(texto, antes, (o) => vxCz.idsCoincidencias(o, vendibles), vcNorm); }
function vxNiegaCatalogo(texto) { return dvNiegaCatalogo(texto, vcNorm); }
function vxNiegaExistencia(texto) { return dvNiegaExistencia(texto, vcNorm); }
function vxPreguntaProcedimiento(textoCliente) { return dvPreguntaProcedimiento(textoCliente, vcNorm); }
function vxPreguntaMedioPago(textoCliente, c) { return dvPreguntaMedioPago(textoCliente, c, vcNorm); }
function vxTextoTrasDerivar(c) { return vxDv.textoTrasDerivar(c); }
function vxTextoProcedimiento(c) { return vxDv.textoProcedimiento(c); }
function vxPideDatoProhibido(texto) { return dvPideDatoProhibidoEncomienda(texto, vcNorm); }
const VX_PROHIBIDOS_VOZ = /billeteras? (digital|digitales|movil|moviles|electronica|electronicas|virtual|virtuales)|oferta por tiempo limitado|por tiempo limitado|tiempo limitado|ultimas? (unidades|piezas)|ultima (unidad|pieza)|solo quedan|nos quedan|quedan \d|stock|ultimo dia|no te lo pierdas|aprovecha|experiencia incomparable|descuento|rebaja|promocion|gratis|sin costo|envio incluido|2x1|por ciento/;
// `conEnlace`: el comercio tiene un enlace de catálogo válido y el CÓDIGO lo pone (botón o línea al final) en cualquier turno que lo mencione; entonces mencionarlo no descarta el texto. Sin enlace, prometerlo sigue descartándolo («solo se ofrece lo que se cumple»).
// Tope de 900 caracteres y 8 oraciones: las LISTAS no las escribe el modelo (las arma el código, `vxIntencionCatalogo`), el modelo conversa.
// El tope de emojis por mensaje es DATO del comercio (`topeEmojis` de «Config base», 4 para Casa Bermejo desde el 01/12/2026); sin dato, el de la pieza común (2).
function vxTopeEmojis(base) {
  const crudo = base && typeof base === 'object' ? base.topeEmojis : undefined;
  const v = crudo === undefined || crudo === null || String(crudo).trim() === '' ? NaN : Number(crudo);
  return Number.isInteger(v) && v >= 0 && v <= 9 ? v : 2;
}
// El dato `redaccion` del comercio, validado (sin él, o con una forma rara, error en voz alta): `maximo` (entero de 100 a 4096: caracteres de la redacción del modelo), `maxOraciones` (entero de 1 a 20)
// y `piezasQueParecenPago` (palabras del catálogo que el filtro de datos de pago tomaría por una billetera digital: lista de 3 a 30 letras minúsculas).
function vxRedaccionDelComercio() {
  const d = vdDato('redaccion');
  if (d === null || typeof d !== 'object' || Array.isArray(d)) throw new Error('Falta el dato «redaccion» (objeto) en los datos del comercio');
  if (!Number.isInteger(d.maximo) || d.maximo < 100 || d.maximo > 4096) throw new Error('«redaccion.maximo» debe ser un entero de 100 a 4096 en los datos del comercio');
  if (!Number.isInteger(d.maxOraciones) || d.maxOraciones < 1 || d.maxOraciones > 20) throw new Error('«redaccion.maxOraciones» debe ser un entero de 1 a 20 en los datos del comercio');
  const lista = d.piezasQueParecenPago;
  if (!Array.isArray(lista) || lista.some((p) => typeof p !== 'string' || !/^[a-zñáéíóú]{3,30}$/.test(p))) throw new Error('«redaccion.piezasQueParecenPago» debe ser una lista de palabras en minúsculas (de 3 a 30 letras) en los datos del comercio');
  return { maximo: d.maximo, maxOraciones: d.maxOraciones, lista: lista };
}
function vxRedaccion(texto, textoCliente, vendibles, conEnlace, topeEmojis) {
  const r = vxRedaccionDelComercio();
  const crudo = typeof texto === 'string' ? mtNombrarIds(tmLimpiar(texto).trim(), vendibles) : '';   // B5 y B6 (15/12/2026): entidades HTML y «env7os» se limpian ANTES del filtro (pieza común `texto-del-modelo.js`)
  if (crudo === '' || vxPideDatoProhibido(crudo)) return '';
  const opciones = {
    maximo: r.maximo, permitirMontos: true, sinDatosDePago: true, sinAfirmarCompra: true, sinPromesasDeAviso: true, avisoRespaldado: false,
    quienPromete: ['recepcion', 'el equipo', 'una persona', 'la tienda'], textoDelCliente: textoCliente, prohibidos: [VX_PROHIBIDOS_VOZ], maxOraciones: r.maxOraciones,
  };
  // Pulir y el filtro común (pieza común `cmRedaccionConOpciones`, E3): un producto llamado «billetera» no debe confundirse con una billetera digital: la palabra se enmascara SOLO para esa revisión (el texto que sale es el pulido). La billetera digital sí queda prohibida.
  const pulido = cmRedaccionConOpciones(crudo, opciones, { prepararRevision: (p) => p.replace(r.lista.length === 0 ? /(?!)/g : new RegExp('(?:' + r.lista.join('|') + ')s?(?! (?:digital|digitales|movil|moviles|electronica|electronicas|virtual|virtuales)\\b)', 'gi'), 'pieza') });
  if (pulido === '' || dvRevisar(pulido, { conEnlace: conEnlace, norm: vcNorm }) !== '' || VX_PROHIBIDOS_VOZ.test(vcNorm(pulido))) return '';
  if (!mtMontosValidos(pulido, vendibles)) return '';
  return mtFormatearMontos(mtConPrecios(utLimitarEmojis(pulido, topeEmojis), vendibles), vendibles);
}
// LO QUE EL ASISTENTE NO SABE O NO PUEDE RESPONDER SE DERIVA A RECEPCIÓN (Andres, 01/12 y 08/12/2026; se responde en positivo y lo que no se sabe pasa a recepción: aviso + botón). El texto del modelo que trae una negativa sin respaldo (pieza común
// `ctNegativaSinRespaldo`, la misma de Venta digital) o una frase de «no sé / no tengo esa información / no cuento con ese dato / no puedo responder, confirmar o ayudar con eso» no sale: el turno deriva (`no_sabe`).
// No cuentan: una pregunta («¿cuál es su ciudad?»), un pedido de datos, las cortesías («no hay problema», «no se preocupe») ni la disponibilidad de una pieza («no tengo ese color»: la respalda el catálogo).
const VX_RE_NO_SABE = /\bno se (?:si|cual|cuales|cuanto|cuanta|cuantos|cuando|como|donde|que|por que|eso)\b|\bno (?:tengo|cuento con|dispongo de) (?:(?:esa|esta|la|ese|este|el|mas|mayor|ninguna?) )?(?:informacion|datos?|detalles?|respuesta|certeza)\b|\bno (?:puedo|podria) (?:responder|confirmar|asegurar|ayudar(?:te|le|lo|la)?)\b/;
const VX_RE_PIDE_UN_DATO = /\b(?:indiq\w*|necesito|faltan?|dime|digame|diganos|escribame|escribeme|envieme|enviame|compartame|compartenos)\b/;
function vxModeloNoSabe(texto, consulta) {
  const t = typeof texto === 'string' ? texto : '';
  if (ctNegativaSinRespaldo(t, { norm: vcNorm, oraciones: cmOraciones, respaldos: null, consulta: consulta }).hay) return true;
  return cmOraciones(t).some((o) => { const n = vcNorm(o); return !/[?¿]/.test(o) && !VX_RE_PIDE_UN_DATO.test(n) && VX_RE_NO_SABE.test(n); });
}

// -----------------------------------------------------------------------------
// El cuerpo de la llamada al modelo (Gemini, `generateContent`)
// -----------------------------------------------------------------------------
// LAS COINCIDENCIAS (E4, pieza C-1, 16/12/2026): las piezas del catálogo que el cliente nombra, su selección y los textos que las ofrecen, desde la pieza común `productos/coincidencias.js` (`cz*`). Las frases (`coincidencias*`, `preguntaCual*`) son DATO del comercio.
const vxCz = czCrear({ norm: (t) => vcNorm(t), frase: (clave, valores) => vdFrase(clave, valores), monto: (centavos, moneda) => vcMonto(centavos, moneda) });
// LA TIENDA (E4, pieza D, 16/12/2026): la ubicación y el horario de la tienda (dato de NovuTienda y del tenant), cuándo el cliente los pregunta y la respuesta armada por código, desde la pieza común `tienda-del-catalogo.js` (`ti*`). Las frases son DATO del comercio (`tienda*` y `promptTienda*` de `frases`).
// Se crea en el primer uso (lee dos datos del comercio: las palabras del negocio y las que no son una ciudad).
let vxTiInst = null;
const vxTi = new Proxy({}, { get: (_, k) => { if (vxTiInst === null) vxTiInst = tiCrear({ norm: (t) => vcNorm(t), linea: (t, max) => cbLinea(t, max), frase: (clave, valores) => vdFrase(clave, valores), enlaceDeMapaValido: (v) => utEnlaceDeMapaValido(v), palabrasDelNegocio: vdDato('catalogoExterno').palabrasDelNegocio, palabrasNoCiudad: vdDato('catalogoExterno').palabrasNoCiudad }); return vxTiInst[k]; } });
// EL CONTEXTO DEL TURNO: lo que cambia en cada turno (fecha, entrega, tienda, pedido, notas, datos de entrega, coincidencias, catálogo vivo y descripciones). Va delante del mensaje del cliente, NO en el bloque estable.
function vxContextoTurno(c) {
  const f = c.ficha;
  const textoCliente = vxTextoParaElModelo(c);   // lo que el cliente escribió, aunque «Decidir turno» lo haya dejado vacío (ver `vxTextoParaElModelo`)
  const ids = vcSeleccion(c.vendibles, textoCliente, f, { max: 15, palabras: VX_PALABRAS });
  const porId = new Map(c.vendibles.map((v) => [v.id, v]));
  // Las piezas que el cliente nombra van PRIMERO y con su descripción, aunque la selección por palabras no las haya traído.
  const idsCoinc = vxCz.idsCoincidencias(textoCliente, c.vendibles);
  const idsDesc = idsCoinc.concat(ids.filter((x) => !idsCoinc.includes(x))).slice(0, 15);
  const descripciones = idsDesc.map((id) => { const v = porId.get(id); return id + ': ' + v.nombre + (v.descripcion ? ' — ' + cbLinea(v.descripcion, idsCoinc.includes(id) ? 300 : 160) : ''); });   // B11 (15/12/2026): la pieza que el cliente NOMBRA lleva su ficha más larga (las especificaciones vienen después del párrafo inicial)
  const carrito = vcLineas(f.carrito, c.vendibles).lineas;
  const e = vxEntregaDeFicha(f.entrega);   // B8a: con el recojo, el modelo no ve un destino de envío viejo
  const faltan = vxEntregaFalta(e, c.mercado);
  const f2 = (clave, valores) => vdFrase(clave, valores === undefined ? {} : valores), ar = c.mercado === 'AR';   // los textos del prompt del turno son DATO del comercio (frases `b.*`)
  const notaCarrito = typeof c.plan.notaCarrito === 'string' ? cbLinea(c.plan.notaCarrito, 600) : '';   // la «Nota:» del carrito del sitio (`plan.notaCarrito`, la fija «Decidir turno»): el modelo la responde PRIMERO y no se repite entre las notas sobre los modelos (Ajuste de Silvana n.º 2)
  const notas = Array.from(new Set(carrito.filter((l) => l.detalle).map((l) => l.detalle).concat(f.nota && cbLinea(f.nota, 600) !== notaCarrito ? [f.nota] : [])));
  const otros = Array.isArray(c.vendiblesOtroMercado) ? c.vendiblesOtroMercado : [];   // catálogo VIVO compacto (pieza común `kx*`, Ajuste de Silvana n.º 6): con el precio de la otra moneda si «Traer catálogo del otro mercado» corrió
  // La otra moneda que el cliente PIDIÓ (CB-03, CB-04): el precio en las DOS monedas (la de su país primero) de las piezas que nombra o, si no nombra ninguna, de las dos últimas de las que se habló (`mostrados`), junto a las coincidencias, para que el modelo no lo pase por alto entre las líneas del catálogo (solo si «Traer catálogo del otro mercado» corrió, es decir, si la pidió).
  const precioOtraMoneda = otros.length ? (idsCoinc.length ? idsCoinc.slice(0, 4) : (Array.isArray(f.mostrados) ? f.mostrados.slice(-2) : [])).map((id) => { const o = otros.find((x) => x.id === id), v = porId.get(id); return o && v ? v.nombre + ': ' + kxPrecio(v, ar ? 'ARS' : 'BOB') + ' / ' + kxPrecio(o, ar ? 'BOB' : 'ARS') : ''; }).filter((x) => x !== '').join('; ') : '';
  const agotados = c.respCatalogo ? cxAgotados(c.respCatalogo, c.vendibles) : [];   // las piezas que el catálogo tiene y hoy no se venden: salen con stock 0 y sin precio (el prompt de Silvana manda decir «temporalmente agotado» según el stock vivo)
  const catalogoVivo = kxCatalogoCompacto(c.vendibles, otros, { sinStock: f2('b.catalogoSinStock'), sinCategoria: f2('b.catalogoSinCategoria'), monedaPorOmision: ar ? 'ARS' : 'BOB' }, agotados);
  return f2('b.contextoTitulo') + '\n' + f2('b.promptAhora', { FECHA: utFechaLaPaz(c.ahora) })
    + (c.modos.length ? '\n' + f2('b.promptModos', { MODOS: c.modos.join(', ') }) : '\n' + f2('b.promptSinModos'))
    + '\n' + vxTi.datosParaPrompt(c.base, c.cfg, c.respCatalogo)
    + '\n\n' + f2('b.promptPedido', { PEDIDO: carrito.length ? '\n' + vcResumen(carrito.map((l) => Object.assign({}, l, { detalle: '' }))) : f2('b.promptPedidoVacio') })
    + (notaCarrito !== '' ? '\n' + f2('b.promptNotaCarrito', { NOTA: '<<<' + notaCarrito.replace(/[<>]/g, ' ') + '>>>' }) : '')
    + (notas.length ? '\n' + f2('b.promptNotas', { NOTAS: '<<<' + notas.join(' | ').replace(/[<>]/g, ' ') + '>>>' }) : '')
    + '\n' + f2('b.promptEntrega', { DATOS: e.modo || e.ciudad || e.nombre || e.departamento || e.provincia || e.direccion || e.documento ? '<<<' + [e.modo, e.provincia !== '' ? e.provincia : vxTituloDeId(e.departamento), e.ciudad, e.direccion, e.aclaracion, e.nombre, e.documento ? f2('b.promptDocumentoRecibido') : ''].filter((x) => x !== '').join(' · ').replace(/<<<|>>>/g, ' ') + '>>>' : f2('b.promptEntregaNinguno') })
    + (faltan.length ? '\n' + f2('b.promptFaltan', { FALTAN: faltan.join(', ') }) : '')
    + '\n\n' + f2('b.promptCoincidencias', { COINCIDENCIAS: vxCz.coincidencias(textoCliente, c.vendibles) })
    + (precioOtraMoneda !== '' ? '\n' + f2('b.promptOtraMonedaPedida', { PRECIOS: precioOtraMoneda }) : '')
    + '\n\n' + f2('b.promptCatalogoVivo', { MONEDA: f2(ar ? 'b.promptMonedaAR' : 'b.promptMonedaBO') }) + (otros.length ? ' ' + f2('b.promptCatalogoVivoOtra', { MONEDA: f2(ar ? 'b.promptMonedaBO' : 'b.promptMonedaAR') }) : '') + '\n' + catalogoVivo
    + (descripciones.length ? '\n\n' + f2('b.promptDescripciones') + '\n' + descripciones.join('\n') : '') + (c.base && typeof c.base.campanaGuia === 'string' && c.base.campanaGuia !== '' && typeof c.base.campanaArea === 'string' && c.base.campanaArea !== '' && idsCoinc.some((id) => vcNorm(String(porId.get(id).area || '')).includes(vcNorm(c.base.campanaArea))) ? '\n\n' + f2('b.promptGuia', { GUIA: '<<<' + cbLinea(c.base.campanaGuia, 1500).replace(/[<>]/g, ' ') + '>>>' }) : '');   // B11: la guía del comercio (dato `campanaGuia`) solo cuando el cliente nombra una pieza del área de la campaña
}
// El BLOQUE ESTABLE del prompt (voz y reglas, con el negocio, el país, el pago, los emojis y el trato): no cambia entre los turnos de un mismo mercado, y por eso la caché de prompt lo reutiliza. Nada que cambie en cada turno entra aquí: va en `vxContextoTurno`.
function vxPromptEstable(c) {
  const f2 = (clave) => vdFrase(clave, {}), ar = c.mercado === 'AR';
  const u = vxTi.ubicacion(c.base, c.respCatalogo, c.cfg), grupo = c.base && /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+$/.test(String(c.base.grupoEnlace || '')) ? c.base.grupoEnlace : '';   // integrador (18/12/2026): los marcadores del prompt de Silvana se llenan con los DATOS del comercio (consola y catálogo), nunca con valores del repositorio; lo que falta no se inventa; el texto de un tercero (catálogo o consola) va entre <<< y >>>, como dato
  return vxPromptVoz().replace('{UBICACION}', u.direccion !== '' ? '<<<' + u.direccion.replace(/[<>]/g, ' ') + '>>>' : f2('promptTiendaSinUbicacion')).replace('{HORARIO}', u.horario !== '' ? '<<<' + u.horario.replace(/[<>]/g, ' ') + '>>>' : f2('promptTiendaSinHorario')).replace('{GRUPO_ENLACE}', grupo !== '' ? grupo : f2('b.promptGrupoSinEnlace')).replace('{NEGOCIO}', vxNombreNegocio(c.cfg)).replace('{PAIS}', f2(ar ? 'b.promptPaisAR' : 'b.promptPaisBO')).replace('{PAGO}', f2(ar ? 'b.promptPagoAR' : 'b.promptPagoBO')).replace('{EMOJIS}', String(vxTopeEmojis(c.base))).replace('{TRATO}', f2(c.base &&c.base.tratamiento === 'usted' ? 'b.promptTratoUsted' : 'b.promptTratoTuteo'));
}
// El ESQUEMA de la respuesta (el mismo formato que pide el prompt): Gemini devuelve SIEMPRE un JSON válido (decodificación restringida), no texto plano (#1035 de Walisuma: 0 «inconveniente» de 11).
// Se deriva de `FV_ESQUEMA_RESPUESTA` (E3): `Object.assign` conserva el orden de las claves, así que el JSON del cuerpo es el mismo.
// Todos los campos son OBLIGATORIOS (como en Walisuma, 20/11/2026: con `required: ['texto']` el modelo OMITÍA `entrega` y los datos nunca llegaban al código). La cadena vacía es el «no sé» que pide el prompt.
const VX_ESQUEMA_RESPUESTA = Object.assign({}, FV_ESQUEMA_RESPUESTA, {
  properties: {
    texto: { type: 'STRING' },
    lineas: FV_ESQUEMA_RESPUESTA.properties.lineas,
    entrega: { type: 'OBJECT', properties: { modo: { type: 'STRING' }, nombre: { type: 'STRING' }, documento: { type: 'STRING' } }, required: ['modo', 'nombre', 'documento'] },
    quiereHablar: { type: 'BOOLEAN' },
  },
  required: ['texto', 'lineas', 'entrega', 'quiereHablar'],
  propertyOrdering: ['texto', 'lineas', 'entrega', 'quiereHablar'],
});
// EL CUERPO de la llamada al modelo (forma de Gemini; `mdPedido`, de `core/modelo/proveedor.js`, lo convierte a Anthropic), repartido para la CACHÉ DE PROMPT (Ajuste de Silvana n.º 6, botón de Andres 17/12/2026): `systemInstruction` lleva SOLO el bloque estable (`vxPromptEstable`) y el
// último turno del cliente lleva su mensaje (parte 0) y el CONTEXTO DEL TURNO (parte 1, `vxContextoTurno`). El historial del modelo va en el MISMO formato que se le pide (`{"texto": …}`): en texto plano imitaba el texto plano y respondía sin JSON (#1032 de Walisuma).
// EL TEXTO DEL CLIENTE QUE VE EL MODELO: `plan.textoCliente`. Una consulta de catálogo pura («¿qué tamaños de freezer tienen y precios?») la deja VACÍA «Decidir turno» (`textoDelTurno = intencion.resto`) aunque el turno siga al modelo (con el método libre y una palabra de precio o tamaño);
// entonces el modelo recibía `<<<>>>` y saludaba sin responder (CB-17). Con el texto vacío, y solo si el turno no es una pregunta de la tienda (esa la antepone «Armar mensajes»), se le da el mensaje del cliente tal como lo leyó el flujo: la ráfaga agrupada o el texto normalizado, sin la nota del sitio.
function vxTextoParaElModelo(c) {
  const texto = String(c.plan.textoCliente || '');
  if (texto.trim() !== '' || typeof cnPrimero !== 'function') return texto;
  const t = cnPrimero('Normalizar entrada') || {};
  if (t.categoria !== 'conversacion' || t.seleccionId) return texto;
  const rafaga = cnPrimero('Agrupar ráfaga') || {};
  const agrupado = typeof rafaga.textoDelTurno === 'string' && rafaga.textoDelTurno.trim() !== '' ? rafaga.textoDelTurno : '';
  const completo = vxNs.sinNotaDelSitio(agrupado !== '' ? fvTextoAgrupado(agrupado) : cbLinea(t.texto, 1500));
  if (completo.trim() === '') return texto;
  const pTienda = vxTi.preguntaDeTienda(completo, false);
  return pTienda.ubicacion || pTienda.horario ? texto : completo;
}
function vxCuerpoModelo(c) {
  const temp = Number(c.base && c.base.temperatura);
  const generacion = { temperature: Number.isFinite(temp) && temp >= 0 && temp <= 1 ? temp : 0.4, maxOutputTokens: 900, responseMimeType: 'application/json', responseSchema: VX_ESQUEMA_RESPUESTA };
  return kxCuerpo(vxPromptEstable(c), kxContenidos(c.ficha.hist, vxContextoTurno(c), cbLinea(vxTextoParaElModelo(c).replace(/<<<|>>>/g, ' '), 1500), 1500), generacion);
}
// `vxModelo(base)` (el modelo es DATO del comercio, `modelo` de «Config base») vive en `externo-base.js` (agente A); el integrador quitó aquí la copia del agente B, que repetía la función.
// Lo que queda en la memoria de la charla: sin números largos (un documento, un teléfono) ni enlaces.
function vxParaMemoria(t) {
  return cbLinea(String(t === undefined || t === null ? '' : t).replace(/\d[\d\s.\-]{4,}\d/g, '[nº]'), VX_LARGO_RECUERDO);
}

// -----------------------------------------------------------------------------
// El contexto del turno y la decisión
// -----------------------------------------------------------------------------
function vxOtrosVendibles(from, ahora, base, texto) { const mercado = ceMercadoDePrefijo(from) || 'BO'; const r = vxCatalogo(cnPrimero('Traer catálogo del otro mercado'), ahora, base, mercado === 'AR' ? 'BO' : 'AR'); return r.ok === true && vxPideOtraMoneda(texto, mercado) ? r.vendibles : []; }   // nodo «Traer catálogo del otro mercado» (19/12/2026): SOLO si el cliente pidió la otra moneda; si no, vacío
function vxContexto() {
  const cfg = cnCfg();
  const base = cnPrimero('Config base') || {};
  const t = cnPrimero('Normalizar entrada') || {};
  const puerta = cnPrimero('Puerta del turno') || {};
  const decision = cnPrimero('Decidir turno') || {};
  const plan = Object.assign({ tipo: 'nada' }, decision.plan && typeof decision.plan === 'object' ? decision.plan : {}, { textoCliente: String(decision.textoCliente || '') });
  const from = String(t.from || '');
  const ahora = Number(t.ahoraMs) || Date.now();
  const panel = pnlPanelDe(cnPrimero('Traer configuración'));
  const mercado = ceMercadoDePrefijo(from) || 'BO';   // otro país: se atiende como Bolivia (decisión de Andres, 20/11/2026)
  const catalogo = vxCatalogo(cnPrimero('Traer catálogo'), ahora, base, mercado);
  VX_SALUDO_CON_IA = base.saludoConIA !== false && base.saludoConIA !== 'false'; VX_METODO_LIBRE = vxMetodoLibre({ base: base });   // dato del comercio: cómo se presenta (ver `vxSeguro`)
  return {
    cfg: cfg, base: base, t: t, puerta: puerta, plan: plan, from: from, ahora: ahora, panel: panel, catalogo: catalogo, mercado: mercado, respCatalogo: cnPrimero('Traer catálogo'),
    vendibles: catalogo.ok === true ? catalogo.vendibles : [], vendiblesOtroMercado: vxOtrosVendibles(from, ahora, base, plan.textoCliente || t.texto), cobro: pnlCobro(panel), modos: vxModos(base), enlace: ttEnlaceConPais(vxEnlaceCatalogo(base, panel), mercado),   // con `pais=ar` o `pais=bo` según el prefijo del remitente (código, nunca el modelo)
    ficha: CN_TENANT.fichaVigente(cnFichaDe(cnMapaDeFichas(false).mapa, from), ahora),
    // Se completa en «Armar mensajes»: ¿el servidor cerró el cobro abierto? (undefined mientras no se llamó)
    cancelo: undefined,
  };
}
// La plantilla del aviso es del módulo común Pedidos: `apPlantillaAviso` (Flujos/src/modulos/pedidos/aviso-plantilla.js), la misma de Walisuma.
// Los motivos de un aviso de consulta son el dato `motivosAviso`: un motivo que no figura dice «consulta»; sin el dato, error en voz alta.
function vxMotivoDeAviso(clave) {
  const d = vdDato('motivosAviso');
  return Object.prototype.hasOwnProperty.call(d, clave) ? vdCampo('motivosAviso', clave) : (qdMotivoAviso(clave) || vdFrase('b.motivoAvisoPorOmision'));   // B20: el motivo del estado del pedido es de la pieza común
}
function vxAvisoConsulta(c, clave) {
  const f = c.ficha;
  // El aviso de «sin avance» tiene su propio reloj: no tapa un aviso real posterior (factura, volumen, persona) ni lo tapa uno de ellos.
  const marca = clave === 'sin_avance' ? f.avisoSinAvanceMs : f.avisoConsultaMs;
  const repetido = marca > 0 && c.ahora - marca >= 0 && c.ahora - marca < VX_VENTANA_CONSULTA_MS;
  return { tipo: 'consulta', clave: clave, motivo: vxMotivoDeAviso(clave), mensaje: vxParaMemoria(c.plan.textoCliente).slice(0, 160), repetido: repetido };
}
function vxDerivar(c, motivo) {
  return { tipo: 'derivar', motivo: motivo, aviso: vxAvisoConsulta(c, motivo) };
}
// El tope de las alertas del catálogo (a lo más un aviso por causa cada 6 h): la pieza común `cx*` (`cxAlertasDe`, `cxAlertaLibre`, `cxAnotarAlerta`); aquí solo se le pasan la clave de la ficha y las causas del comercio (dato `alertasCatalogo`).
function vxAlertasDe(sd) { return cxAlertasDe(sd, CN_TENANT.claveFicha, vxAlertasCatalogo()); }
function vxAlertaCatalogoLibre(alertas, motivo, ahoraMs) { return cxAlertaLibre(alertas, motivo, ahoraMs, vxAlertasCatalogo()); }
function vxAnotarAlerta(sd, motivo, ahoraMs) { return cxAnotarAlerta(sd, CN_TENANT.claveFicha, motivo, ahoraMs, vxAlertasCatalogo()); }
