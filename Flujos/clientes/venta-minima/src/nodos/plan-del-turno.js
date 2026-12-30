// PLAN DEL TURNO («Venta mínima v0»): con lo que decidió `Decidir turno` (y lo que extrajo el
// modelo, si hubo extracción) se arma TODO lo que sale del turno: los mensajes, el aviso al
// restaurante, el cierre, el pedido a guardar y el estado nuevo. El modelo solo EXTRAJO datos:
// los totales, las horas, los días y los textos los pone el código.
//
// Qué NO hace: no envía nada, no escribe el estado (lo guarda `Armar mensajes`) ni arma las
// plantillas de aviso (las posee `avisos.js`; acá solo se pide un aviso de tipo `pedido`,
// `comprobante`, `reserva` o `transferencia`, con sus `datos`).
//
// SALIDA (contrato §4.3). `estadoNuevo`; `mensajes` [{tipo: 'texto'|'botones'|'enlace'|'imagen',
// cuerpo, botones, url, evento, referencia, monto}]; `condicionados` {siSalio, siNoSalio} | null
// (los textos que dependen de si el aviso salió: «ya pasé tu pedido» solo sale con el aviso
// enviado); `aviso` {tipo, datos} | null; `pedido` (a guardar); `cierre` {tipo: 'registro',
// detalle, referencia} | null; `ruta`; `errores`. Además, `anotarReserva` (ver el supuesto 4) y `accion`.
//
// LIBRERÍAS QUE LLAMA (contrato §4.2; en la suite van dobles mínimos):
//   comun: vmCfg, vmPrimero, vmNodo, vmSes, vmReservasSd, vmIdDeBoton, vmLinea, vmRecorte, vmCodigoCorto, vmIdEstable, vmJsonDeGemini, vmSinProhibidas, vmHorarioLegible.
//   pedido: pdCarta, pdExcluidos, pdNombreCorto, pdBotonAgregar, pdTextoExcluido, pdTextoDeLaCarta, pdValidarExtraccion, pdAgregarLineas, pdResolverForma,
//     pdQuitarSinDelivery, pdTotal, pdFaltanEntrega, pdResumen, pdLineaCompacta, pdNuevoPedido y
//     las ayudas ADITIVAS de la versión final de `pedido.js` (T2): pdTextoForma, pdTextoNoEncontrado,
//     pdTextoFaltanEntrega, pdLineasAviso, pdMonto (así los textos del pedido tienen un solo dueño).
//   reserva: rsValidarExtraccion, rsFusionar, rsValidar, rsPreguntaFaltantes, rsResumen,
//     rsLineaCompacta, rsFraseDeConfirmacion, rsEsDeManana, rsDentroDelTope; comun: vmEnlaceDeMapa.   promos: prFicha, prTexto, prSoloReserva, prPedidoConMensaje, prAreaDelPedido, prTipoDeCampana, prRespuestaDeVariante, prEsJueves, prCuerpoSinBoton.   (C-09) con `d.sinResponder` la bienvenida de la promo sale como UN mensaje con «Escribir al local» y un aviso a recepción (`derivar`).
//   cobro: cbCaption, cbResumenCorto, cbResultado, cbEstadoParaAviso, cbTextoAlCliente.
//
// SUPUESTOS DECLARADOS (los de la tarea T7a, aprobados por la coordinadora):
//  1. `entrega` = {entrega, modalidad, direccion, referencia, nombre} (`entrega` y `modalidad`
//     valen lo mismo: 'delivery' | 'recojo' | '').
//  2. `pendiente` y `noEncontrados` de `pdAgregarLineas` son listas de {cantidad, producto,
//     opciones: [itemOrden, itemUnidad], …}. Forma final de T2: `pdAgregarLineas` y
//     `pdResolverForma(carrito, pendiente, forma)` devuelven {carrito, pendiente, noEncontrados}; la
//     segunda recibe la LISTA de pendientes y resuelve el primero, y devuelve el resto.
//  3. `aviso.datos`: pedido o comprobante = campos del pedido ({codigo, nombre, telefono,
//     direccion, referencia, lineas: [{cantidad, nombre, detalle}], total (número en Bs),
//     modalidad, mediaId}) más {pedido, resultado, estado, diferencias, from, nombrePerfil};
//     reserva = {from, nombrePerfil, telefono, nombre, codigo, reserva}; transferencia =
//     {from, nombrePerfil, telefono, nombre, codigo, motivo}, donde `motivo` es lo que escribió
//     el cliente (lo pide `avisos.js`) y la razón interna va en `ruta`. `resultado` ∈ cuadra |
//     no_cuadra | ilegible | sin_cotejo | sin_qr | ya_cotejado.
//  4. `rsAnotar` escribe en el contador de reservas, y este nodo no escribe: `Armar mensajes` llama
//     `rsAnotar` (sobre la copia del bloque del telefono, PR-4b) cuando el aviso de la reserva SALIO. SIN
//     ESE LLAMADO EL TOPE DE RESERVAS POR DÍA NO FUNCIONA. Aqui `sd` es la vista `vmReservasSd(ses, from)` del bloque, solo para leer.
//  5. `botones` = {id, title}. Botón con enlace = {tipo: 'enlace', cuerpo, botones: [{id: '',
//     title: 'Escribir al local'}], url} (url = enlace al número de recepción).
//  6. `accion: 'boton'` con `boton: null` = mostrar el paso actual (botón viejo, «sí» suelto,
//     ubicación, pregunta orden/unidad pendiente).
//  8. El ejemplo del cierre de la carta sale de `pdEjemploDePedido(carta)` (los dos primeros productos del negocio); con la carta
//     sin productos nombrables se omite. Ya no hay un plato de un cliente en el código común (se cerró la deuda de F3).
// SUPUESTOS PROPIOS (a confirmar en la integración):
//  a. Las banderas de capacidad valen solo si son `true`; `aceptaDelivery` y
//     `aceptaRetiroEnLocal` solo se apagan con `false` (la falta del dato es «sí», como en el servidor y en
//     `Config del negocio`). Las áreas y zonas se pasan como arreglo.
//  b. `pdTotal` devuelve el total en Bs (número); `pdResumen` devuelve el texto completo del
//     resumen (con el total y la nota del delivery); `pdNuevoPedido` devuelve {pedidoId, codigo, …};
//     `pdQuitarSinDelivery` devuelve `quitados` como lista de textos o de líneas con `nombre`.
//  c. `rsValidar` recibe `horario` tal cual viene de la configuración (texto), y su `reserva`
//     (con el campo inválido vacío) es lo que se guarda en el estado.
//  d. `cbTextoAlCliente` devuelve {cuerpo, enlace, aviso}; se pasa `ilegibles` contando el
//     comprobante de este turno, y `diferencia` como la lista de diferencias del servidor.
//     `cbResultado(resp, previo)` recibe como `previo` el resultado guardado del pedido ('' si
//     no hay), así un 409 de un QR vencido no se lee como «ya cotejado».
//  e. El pedido de un comprobante se busca primero por la referencia que manda el servidor
//     (`cobro.pedidoRef`, en `ses.pedidos` (los del servidor)) y, si no está, en el estado del teléfono. Sin pedido,
//     el comprobante se deriva a una persona.
//  f. «Reenviar QR» no reporta `qr_enviado` otra vez: el servidor ya abrió ese cobro. El mensaje lleva `monto`
//     y `referencia` (para que `Armar mensajes` compruebe el total) y NO lleva `evento`.
//  g. La derivación (`transferir`) SIEMPRE pide el aviso: el tope `topeTransferenciasHora` por teléfono y por hora
//     (por defecto 1; 0 = ninguno) lo aplica `Armar avisos` con la marca que `Armar mensajes` escribe SOLO si el aviso
//     salió. Este nodo no escribe la marca ni suprime nada: si el primer aviso falla, el siguiente se intenta.
//  i. El texto de terceros (dirección, referencia, nombre, notas de las líneas, zona, celebración, requerimiento) se
//     sanea al entrar al estado: las palabras de la red de prohibidas quedan en «[texto omitido]» (`vmSinProhibidas`). Así un texto del
//     cliente («Calle 3 en camino a Obrajes») no traba el mensaje entero. La red de `Armar mensajes` queda para el texto fijo.
//  j. Una ubicación compartida vale como dirección de un delivery: `t.ubicacion` {latitud, longitud} pasa a
//     `entrega.ubicacion` {lat, lng} (solo con delivery y en un paso de pedido) y el restaurante recibe las coordenadas.
//  k. Un resumen con más de 1.024 caracteres se PARTE: UN texto (de hasta 3.800 caracteres) con las líneas y un mensaje
//     corto con el total, la nota del delivery y los botones. Agrega A LO SUMO UN mensaje, solo en pedidos largos (cuesta un
//     mensaje más por esa conversación). Para que las líneas quepan en un solo texto se recortan las notas del resumen y, si
//     aun así no caben, el texto termina en «• … y N más» (el total sigue siendo el de todas las líneas).
//  m. Con el panel sin respuesta (`cfg.panelSinRespuesta`) no se sabe si el local hace delivery ni qué cobro tiene: a mitad de
//     un pedido NO se ofrece ni se afirma nada de la entrega, se deriva (aviso + botón), igual que `aConsulta('delivery')`.
//     PR-4a: el estado de la conversación viaja en la MISMA llamada que el panel, así que con el panel caído tampoco hay estado y
//     `¿Hay estado?` manda a `Sin estado` ANTES de llegar aquí (política del 21/09: el aviso estándar de transferencia a recepción MÁS el botón, dentro de `topeTransferenciasHora`; 0 mensajes extra). Esta defensa
//     queda para un panel que contesta 200 sin `tenantId` con la sesión viva (un servidor a medias). Si llega aquí:
//     COSTO: una consulta de delivery con el panel caído, o un pedido en curso que lo encuentra caído, suma 1 o 2 avisos
//     al restaurante (la plantilla y, con la ventana abierta, el texto de detalle), y 0 mensajes extra al cliente: sale la
//     derivación de siempre (el botón), como hasta ahora.
//  l. El comprobante busca su pedido por la referencia del servidor SOLO en `ses.pedidos` (los del servidor) (propio y del mismo teléfono) o,
//     si la referencia es la del pedido del estado, en el estado; si no hay forma, deriva.
//  h. Textos que el diseño no fija (se agregaron los mínimos): avisos de producto quitado por
//     delivery, producto que sigue sin entenderse, consultas fijas (dirección, horario, delivery,
//     promociones), tope de reservas, recordatorio del comprobante, imagen sin pedido, medio no
//     leído. Ninguno usa palabras de `VM_PROHIBIDAS`.
//
//  n. CARRITO Y RESERVA VIVEN POR SEPARADO (03/10): ninguna transición borra uno por pasar al otro (ni el menú, ni la
//     derivación, ni entrar a la reserva, ni volver al pedido). Se limpian solo al confirmar, al cancelar (`d.limpiar`) o cuando
//     vence el estado. Campo nuevo `carritoGuardado` (número): al entrar a una reserva con un carrito en curso vale el número
//     de productos del carrito (que sigue en `carrito`); vuelve a 0 al retomar el pedido o al vaciar el carrito. El nombre se
//     comparte: `entrega.nombre` y `reserva.nombre` se completan uno al otro.
//  o. La derivación deja `paso = 'menu'` (nunca el paso en que estaba): el siguiente mensaje se atiende de nuevo y no vuelve a
//     derivar en bucle. Un medio que no se pudo leer, una imagen sin comprobante pendiente, un producto excluido o no encontrado
//     salen con el botón «Ver la carta» o con los del menú; el botón «Menú» (`m|menu`) lo agrega `Armar mensajes` a todo mensaje
//     interactivo con espacio (no agrega mensajes).
//  p. CATÁLOGO WEB. La carta sale como UN mensaje con el botón «Ver la carta» si hay un enlace válido (`cfg.catalogoWebEnlace`, que
//     trae `Traer configuración`); sin enlace, en texto. El carrito que vuelve de la página (`aCarrito`) se arma por ID desde la
//     carta y sigue por `siguientePasoPedido`: el cliente confirma con el botón, como en un pedido escrito. El mensaje de enlace lleva
//     `catalogo: true` y `Armar mensajes` solo lo manda con su URL si esa marca viene y la URL pasa la misma validación.
//     La nota del carrito vive en `en.entrega.notaPedido` (se borra sola con `limpiarCarrito`) y sale en el resumen y en el pedido avisado.
//
// LÍMITES CONOCIDOS (no se construyen aquí): si el modelo da un sábado para «este viernes», nadie lo
// detecta (el cruce entre el día nombrado y la fecha queda fuera); `q|cancelar` («Cancelar pedido») descarta el
// pedido del estado pero NO avisa al servidor: el cobro que abrió `qr_enviado` queda abierto hasta que vence; el cierre
// `registro` sale aunque el aviso al restaurante no haya salido (no afirma nada del aviso); `cierre.referencia` es
// ESTABLE (B0): el `pedidoId` del pedido o `res-<fecha>-<tel4>-<huella>` de la reserva, nunca el `wamid` del aviso; la
// anotación de la reserva la resuelve T7b según los `wamid` del aviso.
const d = vmPrimero('Decidir turno') || {};
const cfg = frjConfig(vmCfg(), vmPrimero('Interpretar entrada'));
// RESPUESTA COHERENTE (core, `rc*`): el dato `respuestaLibre` del tenant, saneado; apagado salvo `activo === true`.
const rl = rcConfig(cfg.respuestaLibre);
const t = vmPrimero('Interpretar entrada') || {};
const ahora = Number(t.ahoraMs) || Date.now();
// El ancla de las claves estables (B0): el `ultimoMensajeMs` del estado LEIDO que fija `Decidir turno`. Sin ancla (un
// doble de prueba, o sin estado previo) se usa `ahora` y la clave deja de ser estable.
const ancla = Number(d.anclaMs) > 0 ? Number(d.anclaMs) : ahora;
const ses = vmSes(t.from, ahora);
const sd = vmReservasSd(ses, t.from); // las reservas del dia de ESTE telefono: vienen del bloque del servidor (PR-4b), no de la memoria de n8n
const en = estadoDe(d.estado);
const errores = Array.isArray(d.errores) ? d.errores.slice() : [];
const monedaTxt = /^(bob|bs\.?)?$/i.test(String(cfg.moneda || '').trim()) ? 'Bs' : String(cfg.moneda).trim();
const pedidosOn = cfg.pedidosActivo === true;
const reservasOn = cfg.reservasActivo === true;
const notas = [];
// El nombre de perfil de WhatsApp: el de este turno o, en el turno del carrito del catálogo web (que no lo trae), el último visto (`en.nombrePerfil`).
const perfil = String(t.nombrePerfil || '').trim() ? t.nombrePerfil : (typeof en.nombrePerfil === 'string' ? en.nombrePerfil : '');

let mensajes = [];
let condicionados = null;
let aviso = null;
let turnoConDatos = false; // este turno trajo líneas o datos de entrega (los fija `aExtraerPedido`; otros turnos lo dejan en false): `niegaLaUbicacion` no se evalúa; el «sin progreso» lo da la clave de `pidioDatos`
let pedidoGuardar = null;
let cierre = null;
let anotarReserva = false;
let ruta = String(d.accion || '');

despachar();
// La campaña que se acaba de mostrar (`campanaVista`) vale solo para la pregunta que sigue: cualquier otra acción la borra.
if (d.accion !== 'promo') delete en.campanaVista;
// Se guarda el último nombre de perfil visto (solo de un turno de WhatsApp) para el turno del carrito web, que no lo trae.
if (String(t.nombrePerfil || '').trim()) en.nombrePerfil = delCliente(t.nombrePerfil, 60);
if (d.accion === 'carta' || (d.accion === 'catalogo' && d.motivo !== 'toque_lista')) notaDelPedidoGuardado();
// Al volver a un paso de pedido el carrito guardado deja de estar «guardado»: ya se retomó.
if (en.paso.indexOf('pedido') === 0) en.carritoGuardado = 0;
// El botón «Ver la carta» salió en este turno (en la carta, en el saludo o en una lista): la marca de la conversación (24 h) impide repetirlo como mensaje aparte.
if (mensajes.some((m) => m && m.tipo === 'enlace' && m.catalogo === true)) en.cartaBotonMs = ahora;
mensajes = partirLargos(conNotaDelPedido(mensajes));
en.ultimoMensajeMs = ahora;
return [{ json: {
  accion: d.accion, estadoNuevo: en, mensajes: mensajes, condicionados: condicionados, aviso: aviso,
  pedido: pedidoGuardar, cierre: cierre, anotarReserva: anotarReserva, ruta: ruta, errores: errores,
} }];

// =============================================================================================
function despachar() {
  const a = d.accion;
  const b = d.boton && typeof d.boton === 'object' ? d.boton : null;
  if (a === 'baja') return aBaja();
  if (a === 'menu') return aMenu();
  if (a === 'cancelar') return aCancelar();
  if (a === 'carta') return aCarta();
  if (a === 'catalogo') return aCatalogo();
  if (a === 'carrito') return aCarrito();
  if (a === 'consulta') return aConsulta(d.consulta);
  if (a === 'promo') return aPromo();
  // Con un comprobante en espera, pedir una persona NO saca al cliente del cobro: el paso y el pedido se conservan.
  if (a === 'transferir' && /^el modo de cobro cambió: comprobante de un pedido simulado/.test(String(d.motivo))) return derivarPorCambioDeModo(pedidoDeLaReferencia() || en.pedido);
  if (a === 'transferir') return derivar(d.motivo || 'derivación', en.paso === 'esperando_comprobante' && !!en.pedido, d.avisoExtra, d.sinFraseMenu === true, d.textoPropio);
  if (a === 'identidad') return aIdentidad();
  if (a === 'medio_no_leido') return aMedioNoLeido();
  if (a === 'imagen_sin_pendiente') return aImagenSinPendiente();
  if (a === 'fuera_de_horario') return aFueraDeHorario();
  if (a === 'recordatorio_comprobante') return aRecordatorio();
  if (a === 'reenviar_qr') return aReenviarQr();
  if (a === 'comprobante') return aComprobante();
  if (a === 'acuse') return aAcuse();
  if (a === 'seguimiento') return aSeguimiento();
  if (a === 'extraer_libre') return aExtraerLibre();
  if (a === 'extraer_pedido') return aExtraerPedido();
  if (a === 'extraer_reserva') return aExtraerReserva();
  if (a === 'boton') return aBoton(b);
  errores.push('accion_desconocida');
  return derivar('acción desconocida');
}

// Al mostrar la carta con un pedido ya empezado, se le dice que sigue ahí (es lo que dejó al irse al menú, a la reserva o a una derivación).
function notaDelPedidoGuardado() {
  const n = en.carrito.reduce((suma, l) => suma + (l && Number.isInteger(l.cantidad) && l.cantidad > 0 ? l.cantidad : 0), 0);
  const primero = mensajes[0];
  if (!n || !primero || typeof primero.cuerpo !== 'string') return;
  // Voz 05/10: dice QUÉ hay guardado, no un conteo («Todavía tienes un pedido sin confirmar: 1 × Birriamen.»); hasta 3 ítems y «… y N más».
  const piezas = en.carrito.slice(0, 3).map((l) => l.cantidad + ' × ' + (vmLinea(l.nombre, 40) || 'producto'));
  const aviso = 'Todavía tienes un pedido sin confirmar: ' + piezas.join(', ') + (en.carrito.length > 3 ? ', … y ' + (en.carrito.length - 3) + ' más' : '') + '.';
  // La carta en texto lleva el aviso en su propio párrafo; la carta como enlace (un solo mensaje con botón) lo lleva al comienzo del cuerpo.
  if (primero.tipo === 'texto' || primero.tipo === 'lista') mensajes[0] = Object.assign({}, primero, { cuerpo: aviso + '\n\n' + primero.cuerpo });
  else if (primero.tipo === 'enlace' && primero.catalogo === true) mensajes[0] = Object.assign({}, primero, { cuerpo: aviso + ' ' + primero.cuerpo });
}

// --- Un resumen más largo que un mensaje con botones ---------------------------------------
// Un mensaje con botones admite 1.024 caracteres. Si el resumen del pedido los pasa, `Armar mensajes` lo recortaría y el
// cliente perdería justo lo que confirma: el total. Entonces se PARTE en DOS mensajes, nunca más: UN texto (de hasta 3.800
// caracteres) con el detalle de las líneas y un mensaje corto con «Total de la comida: X Bs.», la nota del delivery (si no
// está incluido) y los botones. `pdResumen` ya recibe un tope para el bloque de líneas (`maxDetalle`: recorta las notas y,
// si hace falta, termina en «• … y N más»), así que el detalle cabe en un solo texto; aquí queda además un tope duro por si
// las notas del turno (`conNotas`) lo empujaran más allá. Es el ÚNICO caso en que el flujo agrega un mensaje: solo en un
// pedido largo (un mensaje más para ese cliente en esa conversación).
// (Las constantes van DENTRO de la función: lo que se declara después del `return` del nodo no llega a inicializarse.)
// La instrucción que cierra el resumen del pedido (una función y no una constante: lo declarado con `const` después del `return` del nodo no llega a inicializarse).
function instruccionDeConfirmar() { return '\n\nSi está todo bien, toca «Confirmar pedido».'; }
function partirLargos(lista_) {
  const MAX_CUERPO_BOTONES = 1024;
  const MAX_CUERPO_TEXTO = 3800;
  const salida = [];
  for (const m of (Array.isArray(lista_) ? lista_ : [])) {
    const cuerpo = m && m.tipo === 'botones' ? String(m.cuerpo || '') : '';
    // La instrucción del resumen («Si está todo bien, toca «Confirmar pedido».», ~45 caracteres) no puede hacer partir un resumen que SIN ella cabe: sería un mensaje
    // más (+0,0113 USD) por una frase de cortesía. Si sin la instrucción cabe en 1.024, el mensaje sale UNO y sin ella (el botón «Confirmar pedido» ya dice lo mismo).
    const instr = instruccionDeConfirmar();
    if (cuerpo.length > MAX_CUERPO_BOTONES && cuerpo.slice(-instr.length) === instr && cuerpo.length - instr.length <= MAX_CUERPO_BOTONES) {
      salida.push(Object.assign({}, m, { cuerpo: cuerpo.slice(0, -instr.length) }));
      continue;
    }
    const i = cuerpo.lastIndexOf('\nTotal de la comida:');
    if (cuerpo.length <= MAX_CUERPO_BOTONES || i < 0) { salida.push(m); continue; }
    let detalle = cuerpo.slice(0, i);
    if (detalle.length > MAX_CUERPO_TEXTO) {
      // Tope duro: se corta por línea y se cierra con la marca (nunca un segundo texto).
      const ls = detalle.split('\n');
      let k = ls.length;
      while (k > 1 && (ls.slice(0, k).join('\n') + '\n… y ' + (ls.length - k) + ' líneas más').length > MAX_CUERPO_TEXTO) k--;
      detalle = (ls.slice(0, k).join('\n') + '\n… y ' + (ls.length - k) + ' líneas más').slice(0, MAX_CUERPO_TEXTO);
    }
    salida.push(texto(detalle));
    salida.push(Object.assign({}, m, { cuerpo: cuerpo.slice(i + 1) }));
  }
  return salida;
}

// --- Estado ------------------------------------------------------------------------------
function entregaVacia() { return { entrega: '', modalidad: '', direccion: '', referencia: '', nombre: '' }; }

function estadoDe(e) {
  const s = e && typeof e === 'object' ? JSON.parse(JSON.stringify(e)) : {};
  if (typeof s.paso !== 'string') s.paso = 'inicio';
  if (!Array.isArray(s.carrito)) s.carrito = [];
  if (!Array.isArray(s.pendiente)) s.pendiente = [];
  s.entrega = Object.assign(entregaVacia(), s.entrega && typeof s.entrega === 'object' ? s.entrega : {});
  if (!Array.isArray(s.transferencias)) s.transferencias = [];
  s.vacias = Number(s.vacias) || 0;
  s.ilegibles = Number(s.ilegibles) || 0;
  s.carritoGuardado = Number(s.carritoGuardado) || 0;
  if (!s.reserva || typeof s.reserva !== 'object') s.reserva = null;
  if (!s.pedido || typeof s.pedido !== 'object') s.pedido = null;
  if (!s.pedidoWeb || typeof s.pedidoWeb !== 'object') s.pedidoWeb = null;
  // El `cat_…` del checkout que este pedido modificó: sobrevive a la revalidación (que suelta `pedidoWeb`) y sale como `reemplaza` con el QR.
  if (typeof s.catOriginal !== 'string' || !/^cat_[A-Za-z0-9_-]{1,56}$/.test(s.catOriginal)) s.catOriginal = null;
  if (!s.carritoAnterior || typeof s.carritoAnterior !== 'object') s.carritoAnterior = null;
  s.preguntoDejar = s.preguntoDejar === true;
  s.aclaro = s.aclaro === true;
  s.excepDelivery = s.excepDelivery === true;
  // El instante en que salió el botón «Ver la carta» en esta conversación (0 = no ha salido): dura 24 h (`vmCartaBotonVigente`).
  s.cartaBotonMs = Number.isFinite(Number(s.cartaBotonMs)) && Number(s.cartaBotonMs) > 0 ? Number(s.cartaBotonMs) : 0;
  // Lo último que se le pidió al cliente en el delivery a medias (07/11/2026, ubicación obligatoria): la misma petición NO se repite, se pasa con el local.
  s.pidioDatos = typeof s.pidioDatos === 'string' ? s.pidioDatos.slice(0, 80) : '';
  return s;
}

// Cada cosa se limpia por separado y solo al confirmar, cancelar o vencer: nada la borra de paso (ver el supuesto n).
function limpiarCarrito() {
  en.carrito = [];
  en.pendiente = [];
  en.entrega = entregaVacia();
  en.carritoGuardado = 0;
  en.pedidoWeb = null;
  en.catOriginal = null;
  en.carritoAnterior = null;
  en.preguntoDejar = false;
  en.pidioDatos = '';
}
function limpiarConfirmado() {
  en.pedido = null;
  en.ilegibles = 0;
}
function limpiarReserva() { en.reserva = null; en.campanaOrigen = ''; }
// `que` = lo que pide `Decidir turno` al cancelar: 'pedido' (carrito y pedido en espera), 'reserva' o 'todo'.
function limpiarSegun(que) {
  if (que === 'pedido' || que === 'todo') { limpiarCarrito(); limpiarConfirmado(); }
  if (que === 'reserva' || que === 'todo') limpiarReserva();
}
// Cambia de paso sin tocar el carrito ni la reserva.
function irA(paso) {
  en.paso = paso;
  en.vacias = 0;
  en.aclaro = false;
}

// --- Utilidades de texto --------------------------------------------------------------------
function texto(cuerpo) { return { tipo: 'texto', cuerpo: cuerpo }; }
function conBotones(cuerpo, botones) { return botones.length ? { tipo: 'botones', cuerpo: cuerpo, botones: botones } : texto(cuerpo); }

// Botón con enlace al número de recepción. Sin un número utilizable no hay enlace: se anota.
function enlace(cuerpo) {
  const digitos = String(cfg.numeroRecepcion === undefined || cfg.numeroRecepcion === null ? '' : cfg.numeroRecepcion).replace(/\D/g, '');
  if (digitos.length < 8) errores.push('sin_numero_recepcion');
  return {
    tipo: 'enlace', cuerpo: cuerpo, botones: [{ id: '', title: 'Escribir al local' }],
    url: digitos.length >= 8 ? 'https://wa.me/' + digitos : '',
  };
}

function negocio() { return vmLinea(cfg.nombreNegocio, 60) || 'nuestro restaurante'; }

// Texto de un TERCERO (la dirección, la referencia, las notas, el nombre, la zona): una línea limpia y SIN palabras de la
// red de prohibidas (cambiadas por «…»). Se sanea al entrar al estado, antes de componer ningún mensaje: así «Calle 3 en
// camino a Obrajes» no hace que `Armar mensajes` reemplace el resumen entero por la derivación genérica.
function delCliente(x, max) { return vmSinProhibidas(vmLinea(x, max), max); }

// «Por delivery no enviamos <áreas>.» sale de `areasSinDelivery` (configuración), con el nombre de cada área.
// Sin áreas configuradas no se dice nada: nunca un texto fijo sobre un rubro que el negocio no declaró.
function textoSinDelivery() {
  const areas = lista(cfg.areasSinDelivery).map((a) => vmSinProhibidas(vmLinea(a, 40), 40).toLowerCase());
  return (areas.length ? ' Por delivery no enviamos ' + unirY(areas) + '.' : '') + frjSufijo(cfg);
}

function lista(v) {
  const base = Array.isArray(v) ? v : String(v === undefined || v === null ? '' : v).split(/[,;|]/);
  return base.map((x) => String(x).trim()).filter(Boolean);
}
function unir(partes, y) {
  if (partes.length <= 1) return partes.join('');
  return partes.slice(0, -1).join(', ') + ' ' + y + ' ' + partes[partes.length - 1];
}
function unirY(partes) { return unir(partes, 'y'); }

// Antepone las notas del turno (producto quitado, producto no encontrado) al primer mensaje.
function conNotas(lista_) {
  const ms = Array.isArray(lista_) ? lista_ : [];
  if (!notas.length) return ms;
  const previo = notas.join(' ');
  if (!ms.length) return [texto(previo)];
  const primero = Object.assign({}, ms[0], { cuerpo: previo + '\n\n' + ms[0].cuerpo });
  // El mensaje con el botón de ubicación lleva además su versión sin botón (el respaldo y el texto largo): las notas van delante de las dos.
  if (typeof ms[0].cuerpoSinBoton === 'string') primero.cuerpoSinBoton = previo + '\n\n' + ms[0].cuerpoSinBoton;
  return [primero].concat(ms.slice(1));
}

// ¿Hay una campaña vigente con ficha que mostrar? Solo entonces el menú ofrece «Promociones».
function hayPromociones() {
  if (cfg.promosActivo !== true || !Array.isArray(cfg.campanas) || !cfg.campanas.length) return false;
  try {
    const carta = cartaDelNegocio();
    return cfg.campanas.some((c) => {
      const ficha = prFicha(c, carta, ahora);
      const tx = ficha ? prTexto(ficha, cfg) : null;
      return !!tx && Array.isArray(tx.botones) && tx.botones.length > 0;
    });
  } catch (e) {
    return false;
  }
}

// Los botones del menú: lo que el negocio tiene activo, más «Promociones» si hay una campaña vigente.
function menuBotones() {
  const botones = capacidades();
  if (hayPromociones()) botones.push({ id: vmIdDeBoton('m', 'promos'), title: 'Promociones' });
  return botones;
}
function capacidades() {
  const botones = [];
  if (pedidosOn) botones.push({ id: vmIdDeBoton('m', 'pedido'), title: 'Hacer un pedido' });
  if (reservasOn) botones.push({ id: vmIdDeBoton('m', 'reserva'), title: 'Reservar mesa' });
  return botones;
}

// --- Derivar a una persona -----------------------------------------------------------------
// Lo único que se ofrece ante un error o una consulta sin respuesta: el aviso al restaurante
// MÁS el botón para escribirle (política «solo se ofrece lo que se cumple»). El plan SIEMPRE pide el
// aviso: el tope por teléfono y por hora lo aplica `Armar avisos` leyendo la marca que escribe
// `Armar mensajes` SOLO si el aviso salió (hecho, no dicho). Este nodo ni escribe esa marca ni suprime
// el aviso por su cuenta: si el primer aviso falla (Graph en error), el siguiente SÍ se intenta.
// `conservarPaso` (solo cuando el cliente PIDE una persona con un comprobante en espera): el paso y el pedido quedan como están,
// para que «Reenviar QR» y «Cancelar pedido» sigan funcionando; el texto no manda a «menú» (con un QR pendiente el menú no está
// disponible: solo se ofrece lo que se cumple) y el mensaje sale sin el botón «Menú».
// `sinFraseMenu` (solo la pregunta por el costo del delivery, con el pedido en curso): el texto termina en el botón, sin la frase de «menú».
function derivar(razon, conservarPaso, extra, sinFraseMenu, textoPropio) {
  // (Las constantes van DENTRO de la función: lo que se declara después del `return` del nodo no llega a inicializarse.)
  // Voz 05/10 (guía de tono, fila 19): tres versiones según el motivo; la primera oración nunca nombra el botón (si no hay número de recepción, `amSinBoton`
  // quita la que lo nombra y queda una frase útil). Nunca «te avisamos / te llamamos / te escribirán» (no hay mecanismo).
  const CUERPO_DERIVACION = razon === 'pidió hablar con una persona' ? '¡Claro! 🙂 Toca «Escribir al local» y conversas directamente con nuestro equipo.'
    : (sinFraseMenu === true ? 'El costo del delivery no lo tengo por aquí 🙏. Toca «Escribir al local» y consúltalo con nuestro equipo.'
      : 'Disculpa, eso no lo puedo resolver por aquí 🙏. Toca «Escribir al local» y lo ves directamente con nuestro equipo.');
  const TEXTO_DERIVACION = typeof textoPropio === 'string' && textoPropio ? textoPropio : CUERPO_DERIVACION
    + (conservarPaso ? ' Tu pedido sigue esperando el comprobante.'
      // `sinFraseMenu` (costo del delivery, con el pedido en curso): el carrito se conserva, así que el texto no sugiere que se borra nada.
      : (sinFraseMenu === true ? (en.carrito.length ? ' Tu pedido sigue guardado.' : '') : ' Para volver al inicio, escribe «inicio».'))
    // Un pedido guardado por «Cambiar algo» sigue ahí aunque se derive: se dice cómo recuperarlo (se cumple por código en `Decidir turno`).
    + (!conservarPaso && en.carritoAnterior ? ' Tu pedido anterior sigue guardado: escribe «dejarlo como estaba» para recuperarlo.' : '');
  ruta = 'transferir:' + razon;
  aviso = { tipo: 'transferencia', datos: {
    from: t.from, nombrePerfil: t.nombrePerfil, telefono: t.from, nombre: vmLinea(t.nombrePerfil, 60),
    codigo: vmCodigoCorto(ahora), motivo: vmLinea(d.texto, 300),
  } };
  // `extra` (solo la derivación por cambio de modo de cobro): el código DEL PEDIDO, un motivo fijo y `comprobante: true`, para que el restaurante lea qué es
  // (una foto que no se pudo revisar) y no una consulta con un número inventado.
  if (extra && typeof extra === 'object') Object.assign(aviso.datos, extra);
  // El paso queda en `menu` y no se borra nada: el siguiente mensaje se atiende de nuevo (antes, un paso de pedido volvía a
  // derivar cada mensaje) y el cliente retoma su pedido o su reserva escribiendo «menú». Con un comprobante en espera
  // (`conservarPaso`) el paso no cambia.
  if (!conservarPaso) irA('menu');
  mensajes = [conservarPaso || sinFraseMenu === true || !!textoPropio ? Object.assign(enlace(TEXTO_DERIVACION), { sinMenu: true }) : enlace(TEXTO_DERIVACION)];
  condicionados = null;
  return null;
}

// Un mensaje con los botones del menú (que ya son el menú: `sinMenu`) o, sin ninguno, solo texto. El texto nunca nombra «Hacer un pedido» si ese botón
// no sale (política: un texto no nombra un botón que no se envía).
function conMenu(cuerpo) {
  return Object.assign(conBotones(cuerpo, menuBotones()), { sinMenu: true });
}
// (Función y no constante: lo que se declara con `const` después del `return` del nodo no llega a inicializarse.)
function textoEmpezar() {
  return pedidosOn && menuBotones().some((b) => b.title === 'Hacer un pedido') ? ' Cuando quieras empezar otro, toca «Hacer un pedido».' : '';
}

// El último pedido de este teléfono que YA se pasó a nuestro equipo (comprobante recibido o pedido sin QR enviado): en `ses.pedidos` (los del servidor) con `resultado`.
function pedidoYaPasado() {
  const guardados = ses.pedidos;
  let mejor = null;
  for (const k of Object.keys(guardados)) {
    const p = guardados[k];
    if (!p || typeof p !== 'object' || String(p.from) !== String(t.from) || !p.resultado) continue;
    if (!mejor || Number(p.guardadoMs || 0) > Number(mejor.guardadoMs || 0)) mejor = p;
  }
  return mejor;
}

// CANCELAR (04/10). `d.limpiar` = 'pedido' | 'todo' | 'reserva'. Lo guardado se cancela de verdad y el cliente lo lee: «Listo, cancelé tu pedido.»; con un QR
// ya enviado, «Cancelé tu pedido #X.» (el cobro abierto en la consola vence solo: no se promete nada más). Un pedido que YA se pasó a nuestro equipo
// (comprobante recibido o pedido sin QR) NO lo cancela este flujo: se dice la verdad y se pasa con el local (aviso + botón «Escribir al local»).
function aCancelar() {
  const alcance = d.limpiar === 'todo' || d.limpiar === 'reserva' ? d.limpiar : 'pedido';
  ruta = 'cancelar:' + alcance;
  const ped = en.pedido;
  const tenia = !!ped || en.carrito.length > 0 || en.pendiente.length > 0 || !!en.carritoAnterior;
  // Solo la reserva (o nada que cancelar con `todo`): como siempre, el menú.
  const pasado = !tenia && alcance !== 'reserva' ? pedidoYaPasado() : null;
  if (alcance === 'reserva' || (alcance === 'todo' && !tenia && !pasado && en.reserva)) {
    // Voz 05/10: con datos de reserva a medias, se dice que se borraron (antes volvía al menú sin decir nada). Es el mismo mensaje del menú, con una frase delante.
    const habia = !!en.reserva;
    aMenu();
    if (habia && mensajes.length === 1 && mensajes[0].tipo === 'botones') mensajes[0].cuerpo = 'Listo, borré los datos de esa reserva. ' + mensajes[0].cuerpo;
    return;
  }
  if (tenia) {
    const cod = ped && ped.codigo ? cbCodigo(ped.codigo) : '';
    limpiarSegun(alcance === 'todo' ? 'todo' : 'pedido');
    irA('menu');
    mensajes = [conMenu((cod ? 'Cancelé tu pedido #' + cod + '.' : 'Listo, cancelé tu pedido.') + textoEmpezar())];
    return;
  }
  if (pasado) {
    const cod = cbCodigo(pasado.codigo);
    const nombre = cod ? 'tu pedido #' + cod : 'tu pedido';
    return derivar('cancelación de un pedido ya pasado al local', false, { motivo: 'Quiere cancelar ' + nombre + ' (ya está con el local)' }, false,
      (cod ? 'Tu pedido #' + cod : 'Tu pedido') + ' ya está con nuestro equipo. Para cancelarlo, toca «Escribir al local».');
  }
  irA('menu');
  mensajes = [conMenu('Todavía no tienes productos en tu pedido.' + (pedidosOn && menuBotones().some((b) => b.title === 'Hacer un pedido') ? ' Toca «Hacer un pedido» para empezar.' : ''))];
}

// «¿Qué tengo guardado?»: el resumen del pedido guardado con sus botones; sin productos, lo dice.
function verPedido() {
  ruta = 'boton:ver_pedido';
  if (en.carrito.length) return mostrarPedido();
  const a = en.carritoAnterior;
  if (a && Array.isArray(a.carrito) && a.carrito.length) {
    irA('pedido');
    mensajes = [{ tipo: 'botones', cuerpo: 'Tu pedido guardado:\n' + pdResumen(a.carrito, a.entrega || entregaVacia(), { moneda: monedaTxt, nombrePerfil: perfil, maxDetalle: 3000 }), botones: [
      { id: vmIdDeBoton('p', 'dejar'), title: 'Dejarlo como estaba' },
      { id: vmIdDeBoton('m', 'pedido'), title: 'Ver la carta' },
    ] }];
    return;
  }
  if (en.paso === 'inicio') irA('menu');
  mensajes = [conMenu('Todavía no tienes productos en tu pedido.' + (pedidosOn && menuBotones().some((b) => b.title === 'Hacer un pedido') ? ' Toca «Hacer un pedido» para empezar.' : ''))];
}

// --- Menú, carta, consultas, promoción ------------------------------------------------------
function aMenu() {
  // Con un comprobante en espera, «menú» NO saca al cliente del cobro: el paso y el pedido se conservan y se vuelve a mostrar el
  // recordatorio (con «Reenviar QR» y «Cancelar pedido»). El menú no se ofrece: sus botones no valen con un QR pendiente. Solo
  // «Cancelar pedido» (`d.limpiar`) lleva al menú, y borra el pedido.
  if (en.paso === 'esperando_comprobante' && en.pedido && !d.limpiar) {
    if (d.motivo) ruta = 'menu:' + d.motivo;
    return aRecordatorio();
  }
  const primera = en.paso === 'inicio'; // el primer mensaje de la conversación (o con el estado vencido): saludo completo
  irA('menu');
  if (d.limpiar) limpiarSegun(d.limpiar);
  if (d.motivo) ruta = 'menu:' + d.motivo;
  const botones = menuBotones();
  if (capacidades().length === 0) return derivar('sin capacidades activas');
  // Con una sola capacidad no hay nada que elegir: se va directo a ella.
  if (capacidades().length === 1) return pedidosOn ? aCarta() : iniciarReserva();
  const asistente = vmLinea(cfg.nombreAsistente, 40);
  // `sinMenu`: el menú ya es el menú; `Armar mensajes` no le agrega el botón «Menú».
  // Voz 05/10: el saludo completo (con «asistente virtual»: prohibición 4) solo la primera vez; al volver al menú, uno corto.
  const saludaDeNuevo = /^(hola|buenas|buenos|buen)\b/.test(vmNorm(d.texto));
  const cuerpo = primera
    ? '¡Hola! 👋 Gracias por escribir a ' + negocio() + '. Soy ' + (asistente ? asistente + ', el asistente virtual' : 'el asistente virtual') + '. ¿Qué te gustaría hacer?'
    : (saludaDeNuevo ? '¡Hola de nuevo! 👋 ¿Qué te gustaría hacer?' : '¿Qué te gustaría hacer ahora?');
  mensajes = [Object.assign(conBotones(cuerpo, botones), { sinMenu: true })];
  // EL BOTÓN «VER LA CARTA» EN EL SALUDO (estándar del asistente de venta 1.2, 28/11/2026): como SEGUNDO mensaje, UNA sola vez por conversación (la marca `cartaBotonMs` dura 24 h) y solo con un enlace válido.
  // Cuesta 1 mensaje (0,0113 USD) como máximo por conversación; sin enlace, o con la marca vigente, el saludo sale solo, como siempre.
  if ((primera || saludaDeNuevo) && pedidosOn) {
    const boton = botonDeLaCartaAparte();
    if (boton) mensajes.push(boton);
  }
}

// --- El catálogo común (estándar del asistente de venta, 28/11/2026) -----------------------------------------------------------------------------------
// Las piezas comunes (`lc*`, `ic*`, `cw*`, incluidas con `+catalogo`, nunca copiadas) hablan de «catálogo»; esta carta se llama «carta» (dato del comercio): `laCarta` cambia SOLO el vocabulario de lo que ellas devuelven.
function laCarta(t) {
  return String(t === undefined || t === null ? '' : t)
    .replace(/\btodo el catálogo\b/g, 'toda la carta').replace(/\bTodo el catálogo\b/g, 'Toda la carta').replace(/\bVer catálogo\b/g, 'Ver la carta')
    .replace(/\bnuestro catálogo\b/g, 'nuestra carta').replace(/\bel catálogo\b/g, 'la carta').replace(/\bEl catálogo\b/g, 'La carta')
    .replace(/\bcatálogo\b/g, 'carta').replace(/\bCatálogo\b/g, 'Carta')
    // El toque de una fila SUMA el producto al pedido (`sumarItem`), no muestra un «detalle»: el texto dice lo que hace (compuerta del 29/11/2026).
    .replace(/Elige uno para ver su detalle\./g, 'Elige uno para agregarlo a tu pedido.');
}
function vendiblesDelNegocio() {
  return cartaDelNegocio().map((i) => ({ id: i.id, nombre: i.nombre, area: i.area, precio: i.precio, precioCentavos: Math.round(Number(i.precio) * 100), moneda: i.moneda }));
}
function montoDeLaLista(centavos) { return pdPrecio(centavos / 100, monedaTxt); }
// ¿El botón «Ver la carta» ya salió en esta conversación (menos de 24 h)? Con un solo botón aparte por conversación, el mensaje agregado por el catálogo común es de 1 como máximo.
function botonYaSalio() { return vmCartaBotonVigente(en.cartaBotonMs, ahora); }
// El botón como mensaje APARTE (`cwMensajeBotonCatalogo`, pieza común) o null: sin enlace válido, o con la marca vigente, nada.
function botonDeLaCartaAparte() {
  const url = urlDelCatalogo(cfg.catalogoWebEnlace);
  if (!url || botonYaSalio()) return null;
  const aparte = cwMensajeBotonCatalogo(url);
  return aparte ? { tipo: 'enlace', catalogo: true, sinMenu: true, cuerpo: laCarta(aparte.texto), botones: [{ id: '', title: 'Ver la carta' }], url: url } : null;
}
// Un mensaje de las piezas comunes ({payload, texto, respaldo}) como ítem del plan: la lista interactiva (`Armar mensajes` la arma y la vuelve a validar) o el texto.
function itemDeCatalogo(m) {
  const it = m && m.payload && m.payload.type === 'interactive' ? m.payload.interactive : null;
  if (it && it.type === 'list' && it.action && Array.isArray(it.action.sections) && it.action.sections[0]) {
    const sec = it.action.sections[0];
    return { tipo: 'lista', cuerpo: laCarta(m.texto), respaldo: laCarta(m.respaldo), boton: it.action.button, titulo: sec.title,
      filas: (sec.rows || []).map((f) => ({ id: f.id, title: f.title, description: f.description })) };
  }
  return texto(laCarta(m && m.texto));
}
// Los mensajes del turno para un mensaje de las piezas comunes: ese mensaje y, la PRIMERA vez de la conversación y con un enlace válido, el botón «Ver la carta»: aparte tras una lista (+1 mensaje, el máximo del catálogo)
// o dentro del mismo mensaje si es un texto (0 agregados). Con la marca vigente o sin enlace: solo el mensaje.
function conBotonDeLaCarta(m) {
  const url = urlDelCatalogo(cfg.catalogoWebEnlace);
  if (!m || !url || botonYaSalio()) return [itemDeCatalogo(m)];
  const par = cwMensajesConCatalogo(m, url);
  if (par.length > 1) return [itemDeCatalogo(par[0])].concat(botonDeLaCartaAparte() || []);
  if (m.conBoton === true) return [{ tipo: 'enlace', catalogo: true, cuerpo: laCarta(m.texto), botones: [{ id: '', title: 'Ver la carta' }], url: url }];
  return [itemDeCatalogo(m)];
}
// Varias categorías pedidas a la vez («¿qué bebidas y qué birria tienen?», estándar 2.4): TODAS, completas, en un texto con una viñeta por producto; si no cabe, dice cuántos faltan (nunca recorta en silencio).
function textoDeCategorias(vend, catIds, faltan) {
  const r = lcBloquesPorCategoria(vend, catIds, montoDeLaLista, 3500);
  if (!r.texto) return null;
  const sobran = r.total - r.mostrados;
  const url = urlDelCatalogo(cfg.catalogoWebEnlace);
  const aviso = Array.isArray(faltan) && faltan.length ? icAvisoNoFigura(faltan) + '\n\n' : '';
  const remision = sobran > 0 ? '\n\n' + (sobran === 1 ? 'Hay 1 producto más.' : 'Hay ' + sobran + ' productos más.') + (url ? ' Míralos en el catálogo.' : ' Dime cuál buscas y te lo muestro.') : '';
  const cuerpo = aviso + r.texto + remision;
  return { payload: cmTexto(cuerpo), texto: cuerpo, respaldo: cuerpo };
}
// «¿Cuál de estos?»: la lista de los platos que una palabra mal escrita nombra (hasta 10 filas, ids `pro:`) y su respaldo en texto. Null si ninguno es vendible.
function mensajeParecidos(vend, ids) {
  const elegidos = vend.filter((v) => ids.indexOf(v.id) >= 0).slice(0, 10);
  const validos = lcValidos(elegidos);
  if (!validos.length) return null;
  const filas = validos.map((v) => ({ id: 'pro:' + v.minus, title: lcCortar(v.nombre, 24).cabeza, description: montoDeLaLista(v.centavos) }));
  const cuerpo = validos.length === 1 ? '¿Te refieres a *' + validos[0].nombre + '*? Elígelo para agregarlo a tu pedido.' : 'No encontré eso tal cual. ¿Cuál de estos quieres? Elige uno para agregarlo a tu pedido.';
  const resp = lcTextoLista(elegidos, montoDeLaLista);
  return { tipo: 'list', payload: cmLista(cuerpo, 'Ver opciones', 'Parecidos', filas), texto: cuerpo, respaldo: cuerpo + '\n\n' + resp.texto, filas: filas };
}
function aCatalogo() {
  const vend = vendiblesDelNegocio();
  if (!vend.length) return derivar('carta sin cargar');
  const url = urlDelCatalogo(cfg.catalogoWebEnlace);
  let m = null;
  if (d.motivo === 'toque_lista') {
    ruta = 'catalogo:toque';
    const r = icResolverToque(String(d.toque || ''), vend, montoDeLaLista);
    // Elegir un producto de la lista lo suma al pedido (como el botón «Agregar»); los toques de categoría y de «Ver más» dan la lista que sigue; un toque viejo, una respuesta clara.
    if (r.tipo === 'producto') {
      // El toque cambia el pedido: se dice qué se agregó (el resumen que sigue trae el total nuevo), también con un resumen por confirmar.
      const tocado = cartaDelNegocio().find((i) => String(i.id) === String(r.id));
      if (tocado) notas.push('Agregué 1 × ' + vmLinea(tocado.nombre, 60) + ' a tu pedido.');
      return sumarItem(String(r.id), 1);
    }
    m = r.mensaje;
  } else if (d.intencion === 'categoria') {
    ruta = 'carta'; // el miniCRM lee «carta» como «preguntó por lo que se vende»
    const ids = Array.isArray(d.catIds) ? d.catIds : [];
    m = ids.length === 1 ? icMensajeLista(vend, montoDeLaLista, { catId: ids[0], faltan: d.faltan, enlace: url }) : textoDeCategorias(vend, ids, d.faltan);
  } else if (d.intencion === 'parecidos') {
    // Un plato mal escrito («orchata», «nachoz»): nunca «no figura». Se pregunta por código cuál de los platos parecidos (1 o más), con la lista; el toque lo suma al pedido. No se elige por el cliente.
    ruta = 'carta';
    m = mensajeParecidos(vend, Array.isArray(d.ids) ? d.ids : []);
  } else if (d.intencion === 'sin_categoria') {
    ruta = 'carta';
    m = icMensajeLista(vend, montoDeLaLista, { faltan: d.faltan, enlace: url });
  } else {
    ruta = 'carta';
    m = icMensajeLista(vend, montoDeLaLista, { enlace: url });
  }
  // Sin nada que mostrar (no debería pasar con una carta cargada): la carta de siempre.
  if (!m) { ruta = 'carta'; return aCarta(); }
  // Después de la lista, un texto es un pedido (como tras la carta); un paso de pedido ya empezado se conserva.
  if (en.paso.indexOf('pedido') !== 0) en.paso = 'pedido';
  mensajes = conBotonDeLaCarta(m);
}

// El monto del QR visible al cliente en «Bs N» (decisión F6 de Andres, 28/11/2026), como el resumen. SOLO el texto: el monto del cobro (`monto`) y lo que se reporta no cambian; `cbCaption` es de la base común y no se toca.
function pieDelQr(pie) {
  return String(pie).replace(/(Total (?:a pagar con este QR|de la prueba): )(\d+(?:,\d{2})?) Bs\b/, '$1Bs $2');
}

function cartaDelNegocio() {
  return pdCarta(Array.isArray(cfg.catalogo) ? cfg.catalogo : [], { areasExcluidas: lista(cfg.areasExcluidas), moneda: cfg.moneda });
}

// Los mensajes de la carta, o null (y se deriva) si no hay carta cargada.
// LA CARTA COMO ENLACE (catalogo web): si hay un enlace VALIDO (`enlace`, o el que trajo la consola en `cfg.catalogoWebEnlace`),
// la carta sale como UN mensaje con el boton «Ver la carta» que abre la pagina (el servidor recalcula los precios y escribe el
// pedido; el carrito vuelve por `aCarrito`). Sin enlace —la consola no lo dio, el catalogo esta apagado, un 409, un timeout o una
// URL que no pasa la validacion— sale la carta en texto de siempre: solo se ofrece lo que se cumple. Un solo mensaje en los dos casos.
function mensajesDeCarta(enlace, area) {
  const carta = cartaDelNegocio();
  if (!carta.length) return derivar('carta sin cargar');
  const crudo = enlace === undefined ? cfg.catalogoWebEnlace : enlace;
  const url = urlDelCatalogo(crudo);
  if (url) {
    // «Hacer un pedido» de la campaña de pedido (`m|pedido|promos`): el MISMO enlace de la carta con `?area=<área del negocio>` (la web ya filtra por área; si el área no
    // existe abre «Todo»). Un enlace que ya trae `?` o `#` se deja como está (no se inventa una URL). El área sale del dato del negocio, nunca del botón.
    const conArea = area && !/[?#]/.test(url) && urlDelCatalogo(url + '?area=' + encodeURIComponent(area)) ? url + '?area=' + encodeURIComponent(area) : url;
    const titulo = conArea !== url ? 'Ver las promos' : 'Ver la carta';
    return [{
      tipo: 'enlace', catalogo: true,
      cuerpo: '¡Con gusto! Toca «' + titulo + '», elige lo que quieras y vuelve aquí para confirmar tu pedido. Si prefieres, escríbeme lo que quieres. Para volver al inicio, escribe «inicio».',
      botones: [{ id: '', title: titulo }], url: conArea,
    }];
  }
  if (typeof crudo === 'string' && crudo.trim() !== '') errores.push('catalogo_url_invalida');
  const partes = pdTextoDeLaCarta(carta, { moneda: monedaTxt, max: 3500 });
  if (!Array.isArray(partes) || !partes.length) return derivar('carta sin texto');
  // El ejemplo sale de los dos primeros productos de la carta del negocio: nunca un plato de un cliente en el código común.
  const ejemplo = pdEjemploDePedido(carta);
  const cierreTxt = 'Escríbeme en un mensaje qué quieres y cuántos' + (ejemplo ? ' (por ejemplo: «' + ejemplo + '»)' : '')
    + (cfg.recojoDesde ? '.' : ' y si es para delivery o para recoger.') + textoSinDelivery();
  return partes.map((p, i) => {
    const inicio = i === 0 ? 'Esta es nuestra carta:\n\n' : '';
    const fin = i === partes.length - 1 ? '\n\n' + cierreTxt : '';
    return texto(inicio + p + fin);
  });
}

function aCarta() {
  const b = d.boton && typeof d.boton === 'object' && Array.isArray(d.boton.partes) ? d.boton : null;
  const m = mensajesDeCarta(undefined, b && b.tipo === 'm' && b.partes[0] === 'pedido' && b.partes[1] === 'promos' ? prAreaDelPedido(cfg) : '');
  if (!m) return;
  // Después de la carta, cualquier texto es un pedido (aunque no diga «quiero»).
  en.paso = 'pedido';
  mensajes = m;
}

// El horario del negocio (texto de la consola, escrito a mano) para «Atendemos …»: sin el punto final que traiga (el de la frase es el
// propio) y con la primera letra en minúscula («Atendemos Lunes» suena a error), salvo una sigla («LUN a VIE»).
function horarioEnFrase(h) {
  const x = String(h || '').trim().replace(/[\s.]+$/, '');
  return /^\p{Lu}(?!\p{Lu})/u.test(x) ? x.charAt(0).toLowerCase() + x.slice(1) : x;
}

// LA UBICACIÓN DEL LOCAL, pedida EXPRESAMENTE (09/10/2026, Q'Taco; `Decidir turno` paso 5b): en cualquier paso y por texto o por audio. UN solo mensaje:
// «Estamos en <dirección>.» (sin dirección pero con enlace: «Aquí puedes ver dónde estamos.») con el botón «Ver ubicación» si el enlace de Maps es VÁLIDO
// (el mismo camino de la confirmación de la reserva; `Armar mensajes` lo vuelve a exigir); sin enlace válido, el mismo texto sin botón (no se promete un mapa que
// no se puede abrir). NO toca el estado: ni el paso, ni el carrito, ni la reserva, ni el pedido en espera (el comprobante sigue esperándose y los botones
// del mensaje anterior siguen valiendo). Con un pedido o una reserva en curso, el mismo mensaje lo dice al final, sin reenviar el paso.
function aUbicacionLocal() {
  const dir = vmLinea(cfg.direccion, 200).replace(/[.\s]+$/, '');
  const mapa = vmEnlaceDeMapa(cfg.direccionMaps);
  // Sin nada que dar no se promete nada: se pasa con el local (aviso + botón), conservando el cobro si lo había. `Decidir turno` no llega aquí sin dato.
  if (!dir && !mapa) return derivar('consulta sin dato cargado', en.paso === 'esperando_comprobante' && !!en.pedido);
  let cuerpo = dir ? 'Estamos en ' + dir + '.' : 'Aquí puedes ver dónde estamos.';
  const hayReserva = en.paso.indexOf('reserva') === 0;
  const hayPedido = en.paso === 'esperando_comprobante' || (Array.isArray(en.carrito) && en.carrito.length > 0) || (Array.isArray(en.pendiente) && en.pendiente.length > 0);
  if (hayReserva) cuerpo += ' Tu reserva sigue como estaba.';
  else if (hayPedido) cuerpo += ' Tu pedido sigue como estaba.';
  ruta = 'consulta:direccion_local';
  mensajes = [mapa ? { tipo: 'enlace', mapa: true, cuerpo: cuerpo, botones: [{ id: '', title: 'Ver ubicación' }], url: mapa } : texto(cuerpo)];
}

function aConsulta(clave) {
  if (clave === 'direccion_local') return aUbicacionLocal();
  let cuerpo = '';
  if (clave === 'direccion') {
    const x = vmLinea(cfg.direccion, 200);
    cuerpo = x ? 'Estamos en ' + x + '.' : '';
  } else if (clave === 'horario') {
    const x = horarioEnFrase(vmLinea(cfg.horarioAtencion, 200));
    cuerpo = x ? 'Atendemos ' + x + '.' : '';
  } else if (clave === 'delivery') {
    // Con el panel sin respuesta no se sabe si hay delivery: no se afirma ni se niega, se pasa con el local.
    if (cfg.panelSinRespuesta === true) cuerpo = '';
    else if (cfg.aceptaDelivery === false) cuerpo = cfg.aceptaRetiroEnLocal === false ? '' : 'Por ahora no hacemos delivery: puedes recoger tu pedido en el local.';
    else cuerpo = 'Sí, hacemos delivery.' + textoSinDelivery();
  } else if (clave === 'promociones') {
    const camp = Array.isArray(cfg.campanas) ? cfg.campanas : [];
    const carta = cfg.promosActivo === true ? cartaDelNegocio() : [];
    for (let i = 0; i < camp.length; i++) {
      const ficha = prFicha(camp[i], carta, ahora);
      const tx = ficha ? prTexto(ficha, cfg) : null;
      if (tx && Array.isArray(tx.botones) && tx.botones.length) {
        if (en.paso === 'inicio') en.paso = 'menu';
        return (mensajes = [conBotones(tx.cuerpo, tx.botones)]);
      }
    }
    cuerpo = 'Por ahora no tenemos promociones para mostrarte.';
  }
  if (!cuerpo) return derivar('consulta sin dato cargado');
  en.paso = 'menu';
  mensajes = [conBotones(cuerpo, menuBotones())];
}

function aPromo() {
  // Con un comprobante en espera, el texto de una campaña NO saca del cobro: se recuerda el comprobante (el paso y el pedido se conservan).
  // El ARTE de una campaña mandado con el QR pendiente (07/11/2026): UN solo mensaje, la promoción SIN sus botones (no valen con un QR pendiente: solo se ofrece lo
  // que se cumple) y, debajo, el recordatorio del comprobante con «Reenviar QR» y «Cancelar pedido». El paso, el pedido y el cobro no se tocan.
  if (en.paso === 'esperando_comprobante' && en.pedido) return d.via === 'imagen_con_qr_pendiente' ? promoConRecordatorio() : aRecordatorio();
  // Campaña de solo reserva: su respuesta REEMPLAZA al saludo, con «Reservar mesa» como único botón; acepta la reserva cualquier día.
  const tipoCampana = prTipoDeCampana(d.campana, cfg);
  // C-12 (06/11): el «Jueves de +2» un día que NO es jueves (La Paz, calculado aquí) se evalúa ANTES que cualquier variante: solo se dice que vale los jueves en el local,
  // con los botones de inicio de siempre (sin «Reservar mesa» propio de la campaña ni fecha) y SIN marcar el origen de campaña. Con «¿qué incluye?» se da el detalle del
  // combo sin la invitación a reservar. La pregunta específica del pie de foto se pierde fuera del jueves (declarado). Sin el dato del negocio rige lo de siempre.
  const noJueves = tipoCampana === 'B' ? vmLinea(cfg.campanaReservaNoJueves, 600) : '';
  if (noJueves && !prEsJueves(ahora) && prSoloReserva(d.campana, cfg)) {
    const detalle = d.variante === 'detalle' ? prCuerpoSinBoton(cfg.campanaReservaDetalle) : '';
    if (en.paso === 'inicio' || en.paso === 'menu' || d.variante !== 'detalle') irA('menu');
    mensajes = [conMenu(detalle || noJueves)];
    return;
  }
  // Una pregunta específica (adenda de campañas, 06/11): «¿qué incluye?» (B) o «¿por qué dice solo delivery?» (A) se contesta con el dato del negocio y el botón de la
  // campaña, SIN cambiar el paso ni el pedido en curso. Sin ese dato, rige el mensaje de la promoción. Cuenta como el mensaje que reemplaza al saludo: 0 agregados.
  if (d.variante === 'detalle' || d.variante === 'solo_delivery') {
    const r = prRespuestaDeVariante(d.campana, cfg, d.variante);
    if (r) {
      if (en.paso === 'inicio') en.paso = 'menu';
      en.campanaVista = tipoCampana;
      if (tipoCampana === 'B') en.campanaOrigen = 'B';
      mensajes = [{ tipo: 'botones', cuerpo: r.cuerpo, botones: r.botones, sinMenu: true }];
      return;
    }
  }
  // C-09 (06/11/2026): la pregunta del cliente que el mensaje de la promo no contesta se pasa con el local: la bienvenida de la promo + «Escribir al local» en UN solo
  // mensaje (0 agregados) y el aviso de transferencia de siempre. El cuerpo va SIN la frase que apunta al botón de la campaña (aquí el único botón es «Escribir al local»).
  // Sin promesas («te avisamos…»): el cliente escribe él al local.
  const conPregunta = (cuerpo) => {
    derivar('pregunta sobre una promoción que el mensaje no contesta', false, undefined, false, prCuerpoSinBoton(cuerpo) + ' Tu pregunta la ve mejor nuestro equipo: toca «Escribir al local».');
    en.campanaVista = tipoCampana;
  };
  if (tipoCampana === 'B') en.campanaOrigen = 'B';
  const soloReserva = prSoloReserva(d.campana, cfg);
  if (soloReserva && d.sinResponder === true) return conPregunta(soloReserva.cuerpo);
  if (soloReserva) {
    irA('menu');
    en.campanaVista = tipoCampana;
    mensajes = [{ tipo: 'botones', cuerpo: soloReserva.cuerpo, botones: soloReserva.botones, sinMenu: true }];
    return;
  }
  // Campaña de pedido con mensaje del negocio (Tortas mexicanas): reemplaza al saludo, con «Hacer un pedido» como único botón.
  const pedidoMsg = prPedidoConMensaje(d.campana, cfg);
  if (pedidoMsg && d.sinResponder === true) return conPregunta(pedidoMsg.cuerpo);
  if (pedidoMsg) {
    irA('menu');
    en.campanaVista = tipoCampana;
    mensajes = [{ tipo: 'botones', cuerpo: pedidoMsg.cuerpo, botones: pedidoMsg.botones, sinMenu: true }];
    return;
  }
  const carta = cartaDelNegocio();
  const ficha = prFicha(d.campana, carta, ahora);
  const tx = ficha ? prTexto(ficha, cfg) : null;
  // Sin ficha (producto agotado, excluido o sin precio) o sin botones, es el menú normal.
  if (!tx || !Array.isArray(tx.botones) || !tx.botones.length) {
    ruta = 'menu:promo_sin_ficha';
    return aMenu();
  }
  irA('menu');
  mensajes = [{ tipo: 'botones', cuerpo: tx.cuerpo, botones: tx.botones }];
}

// La promoción reconocida en la imagen, en texto y sin lo que apunta a sus botones, delante del recordatorio del comprobante (un mensaje, 0 agregados). Si no cabe
// en un mensaje con botones o no hay texto de la promoción, sale solo el recordatorio de siempre.
function promoConRecordatorio() {
  aRecordatorio();
  ruta = 'promo:imagen_con_qr_pendiente';
  const tipoCampana = prTipoDeCampana(d.campana, cfg);
  const soloReserva = prSoloReserva(d.campana, cfg);
  const noJueves = tipoCampana === 'B' && soloReserva && !prEsJueves(ahora) ? vmLinea(cfg.campanaReservaNoJueves, 600) : '';
  const base = soloReserva || prPedidoConMensaje(d.campana, cfg);
  let promo = noJueves ? prCuerpoSinBoton(noJueves) : (base ? prCuerpoSinBoton(base.cuerpo) : '');
  if (!promo) {
    const ficha = prFicha(d.campana, cartaDelNegocio(), ahora);
    const tx = ficha ? prTexto(ficha, cfg) : null;
    promo = tx ? tx.cuerpo : '';
  }
  const m = mensajes.length === 1 ? mensajes[0] : null;
  if (promo && m && m.tipo === 'botones' && (promo + '\n\n' + m.cuerpo).length <= 1000) mensajes = [Object.assign({}, m, { cuerpo: promo + '\n\n' + m.cuerpo })];
}

function aImagenSinPendiente() {
  const cuerpo = '¡Gracias por la imagen! Por aquí solo leo comprobantes de un pedido con QR, y ahora no tienes ninguno pendiente. ¿Qué te gustaría hacer?';
  if (en.paso === 'inicio') en.paso = 'menu';
  mensajes = [conBotones(cuerpo, capacidades())];
}

// Un audio que no se entendió, un sticker, un contacto…: se pide que lo escriba, con la carta a un toque.
function aMedioNoLeido() {
  const cuerpo = d.motivo === 'audio'
    ? 'No pude escuchar bien ese mensaje 😅. ¿Me lo escribes o lo repites?'
    : 'No pude entender bien ese mensaje 😅. ¿Me lo escribes o lo repites?';
  mensajes = [conBotones(cuerpo, pedidosOn ? [{ id: vmIdDeBoton('m', 'pedido'), title: 'Ver la carta' }] : [])];
}

function aFueraDeHorario() {
  // El texto de la consola manda; sin él, el horario de la configuración dicho en palabras (`vmHorarioLegible`).
  const h = horarioEnFrase(vmLinea(cfg.horarioAtencion, 200)) || horarioEnFrase(vmLinea(vmHorarioLegible(cfg.horario), 200));
  const botonReserva = reservasOn && vmIdDeBoton('m', 'reserva') ? [{ id: vmIdDeBoton('m', 'reserva'), title: 'Reservar mesa' }] : [];
  // Voz 05/10: se agradece, se dice qué pasa y cuándo atendemos; «con el botón» solo si el botón sale.
  const cuerpo = '¡Gracias por escribirnos! 🕒 Ahora estamos fuera de nuestro horario de pedidos.' + (h ? ' Atendemos ' + h + '.' : '')
    + (botonReserva.length ? ' Mientras tanto, puedes reservar una mesa con el botón.' : '');
  irA('menu');
  mensajes = [conBotones(cuerpo, botonReserva)];
}

// --- Botones ---------------------------------------------------------------------------------
function aBoton(b) {
  if (!b) return mostrarPaso();
  const p0 = String(b.partes[0] === undefined ? '' : b.partes[0]);
  if (b.tipo === 'm' && p0 === 'reserva') return iniciarReserva();
  if (b.tipo === 'g' && p0 === 'agregar') return sumarItem(String(b.partes[1]), Number(b.partes[2]));
  if (b.tipo === 'g') return pedirItem(String(b.partes[1]));
  if (b.tipo === 'f') return resolverForma(Number(p0), String(b.partes[1]));
  if (b.tipo === 'e') {
    if (p0 === 'recojo' && cfg.recojoDesde) frjAnotar(cfg, notas); else ponerModalidad(p0);
    // Voz 05/10: un cambio de entrega por texto («prefiero recoger», «¿puedo cambiar al delivery?») se dice antes del resumen; el toque del botón de
    // entrega no lleva nota (el cliente acaba de elegir).
    if (d.motivo === 'cambio_a_recojo' && !cfg.recojoDesde) notas.push('Listo, cambié tu pedido a recojo en el local.');
    else if (d.motivo === 'cambio_a_delivery') notas.push('Listo, cambié tu pedido a delivery.');
    return mostrarPedido();
  }
  if (b.tipo === 'p' && p0 === 'cambiar') {
    // «Cambiar algo» reinicia el carrito y la modalidad (la reserva no se toca); la dirección y el nombre ya dados se conservan.
    // El pedido anterior NO se pierde sin avisar: queda en `carritoAnterior` (hasta que otro pedido lo reemplace) y el mensaje de la carta lo
    // dice y ofrece «Dejarlo como estaba» (mismo mensaje: 0 mensajes agregados).
    const e = en.entrega;
    const anterior = { carrito: en.carrito, entrega: e, pedidoWeb: en.pedidoWeb };
    const catPrevio = en.catOriginal;
    limpiarCarrito();
    // El pedido web sigue siendo el que este se lleva por delante: el `cat_…` original se recuerda aunque se cambie el carrito.
    en.catOriginal = catPrevio;
    irA('pedido');
    en.entrega = Object.assign(entregaVacia(), { direccion: e.direccion, referencia: e.referencia, nombre: e.nombre });
    if (e.ubicacion) en.entrega.ubicacion = e.ubicacion;
    const m = mensajesDeCarta();
    if (m) {
      mensajes = m;
      if (anterior.carrito.length) { en.carritoAnterior = anterior; avisarReemplazo(); }
    }
    return;
  }
  if (b.tipo === 'p' && p0 === 'dejar') return dejarComoEstaba();
  if (b.tipo === 'p' && p0 === 'seguir') return mostrarPaso();
  if (b.tipo === 'm' && p0 === 'persona') return derivar('pidió hablar con una persona');
  if (b.tipo === 'p' && p0 === 'confirmar') return confirmarPedido();
  if (b.tipo === 'r' && p0 === 'enviar') return enviarReserva();
  if (b.tipo === 'r' && p0 === 'corregir') return evaluarReserva(en.reserva || {});
  return mostrarPaso();
}

// «Cambiar algo» muestra la carta: lo que el cliente elija ahí REEMPLAZA el pedido guardado, y se lo dice. Con la carta en texto el último
// mensaje lleva el botón «Dejarlo como estaba» (si cabe en un mensaje con botones); con el botón de enlace (un solo botón) o si no cabe,
// se ofrece escribirlo. Escribir «dejarlo como estaba» sirve siempre (`Decidir turno`).
function avisarReemplazo() {
  const ultimo = mensajes.length - 1;
  const primero = mensajes[0];
  const dejar = { id: vmIdDeBoton('p', 'dejar'), title: 'Dejarlo como estaba' };
  // Lo que tiene guardado, corto: hasta 3 ítems y «… y N más» (el mensaje y el botón tienen tope de largo).
  const lineas = en.carritoAnterior && Array.isArray(en.carritoAnterior.carrito) ? en.carritoAnterior.carrito : [];
  const piezas = lineas.slice(0, 3).map((l) => l.cantidad + ' × ' + (vmLinea(l.nombre, 40) || 'producto'));
  const resumen = piezas.join(', ') + (lineas.length > 3 ? ', … y ' + (lineas.length - 3) + ' más' : '');
  const ahora_ = resumen ? ' (' + resumen + ')' : '';
  // Voz 05/10. Con la carta como enlace (su botón es «Ver la carta») se nombra ese botón; con la carta en texto no hay tal botón (la carta va debajo): se
  // pide elegir de nuevo sin nombrarlo. Una sola instrucción por mensaje; «dejarlo como estaba» no cambia.
  const baseEnlace = 'Claro. Toca «Ver la carta» y elige de nuevo todo lo que quieres: eso reemplaza tu pedido de ahora' + ahora_ + '. Si mejor lo dejas como está, ';
  const baseTexto = 'Claro. Elige de nuevo todo lo que quieres: eso reemplaza tu pedido de ahora' + ahora_ + '. Si mejor lo dejas como está, ';
  // Carta como enlace (un solo botón de enlace: no admite un botón de respuesta): se pide escribirlo.
  if (primero.tipo === 'enlace' && primero.catalogo === true) {
    mensajes[0] = Object.assign({}, primero, { cuerpo: baseEnlace + 'escribe «dejarlo como estaba».' });
    return;
  }
  const conTexto = baseTexto + 'escribe «dejarlo como estaba».';
  const final = mensajes[ultimo];
  const conBoton = baseTexto + 'toca «Dejarlo como estaba».';
  // Un mensaje con botones admite 1.024 caracteres (el aviso va delante si la carta es un solo mensaje).
  const cabe = final.tipo === 'texto' && typeof final.cuerpo === 'string' && !!dejar.id
    && final.cuerpo.length + (ultimo === 0 ? conBoton.length + 2 : 0) <= 1000;
  const aviso_ = cabe ? conBoton : conTexto;
  if (primero.tipo === 'texto') mensajes[0] = Object.assign({}, primero, { cuerpo: aviso_ + '\n\n' + primero.cuerpo });
  if (cabe) mensajes[ultimo] = { tipo: 'botones', cuerpo: mensajes[ultimo].cuerpo, botones: [dejar] };
}

// El cliente habló de dejar el pedido pero no se entendió del todo: se pregunta UNA vez, con los dos caminos (en lugar de derivar o de saludar). Es un mensaje
// propio con botones de respuesta (no el botón de enlace de la carta), así que sirve también cuando la carta es un enlace. Reemplaza al mensaje que habría salido.
function preguntarDejarOElegir() {
  const a = en.carritoAnterior;
  if (!a || !Array.isArray(a.carrito) || !a.carrito.length) return aMenu();
  en.preguntoDejar = true; // se pregunta UNA vez: la segunda, la frase sigue su camino normal (`Decidir turno`)
  if (en.paso.indexOf('pedido') !== 0) irA('pedido'); // dentro de un paso de pedido (datos, entrega) no se cambia el paso
  mensajes = [{ tipo: 'botones', cuerpo: '¿Quieres dejar tu pedido como estaba o elegir otra vez desde la carta?', botones: [
    { id: vmIdDeBoton('p', 'dejar'), title: 'Dejarlo como estaba' },
    { id: vmIdDeBoton('m', 'pedido'), title: 'Elegir otra vez' },
  ] }];
}

// «Dejarlo como estaba»: vuelve el pedido de antes de «Cambiar algo» y se muestra su resumen con sus botones.
function dejarComoEstaba() {
  const a = en.carritoAnterior;
  if (!a || !Array.isArray(a.carrito) || !a.carrito.length) return mostrarPaso();
  en.carrito = a.carrito;
  // El pedido guardado pudo quedar viejo (hay hasta 60 min): se revalida contra la carta de AHORA (precio, productos que ya no están) y se avisa.
  // El orden importa: primero se revalida y recién entonces se decide si el id `cat_…` del checkout sigue valiendo (si algo cambió, NO: el servidor
  // coteja el comprobante contra el total de ESE id, que ya no es el del pedido).
  const cambio = revalidarCarrito();
  en.entrega = Object.assign(entregaVacia(), a.entrega && typeof a.entrega === 'object' ? a.entrega : {});
  en.pendiente = [];
  // El `cat_…` del checkout vuelve con el pedido: `armarPedido` lo usa solo si la huella sigue coincidiendo (el carrito no cambió).
  en.pedidoWeb = !cambio && a.pedidoWeb && typeof a.pedidoWeb === 'object' ? a.pedidoWeb : null;
  en.carritoAnterior = null;
  en.preguntoDejar = false;
  ruta = 'boton:dejar_como_estaba';
  mostrarPedido();
}

// La ubicación compartida vale como dirección del delivery. `Interpretar entrada` la emite como {latitud, longitud} y
// `pdFaltanEntrega` espera {lat, lng}: acá se traduce, solo en un pedido con delivery. Sin esto el cliente compartía su
// ubicación y el asistente le volvía a pedir la dirección por escrito.
function tomarUbicacion() {
  const u = t.ubicacion;
  if (!u || typeof u !== 'object' || typeof u.latitud !== 'number' || typeof u.longitud !== 'number') return;
  if (!isFinite(u.latitud) || !isFinite(u.longitud) || Math.abs(u.latitud) > 90 || Math.abs(u.longitud) > 180) return;
  // Tras derivar por falta de ubicación el paso queda en `menu` con el carrito de delivery guardado: el pin tardío se acepta y retoma el resumen.
  const retoma = en.paso === 'menu' && en.carrito.length > 0 && !en.pendiente.length && en.entrega.entrega === 'delivery' && !_pdUbicacion(en.entrega.ubicacion);
  if ((en.paso.indexOf('pedido') !== 0 && !retoma) || en.entrega.entrega !== 'delivery') return;
  // La misma regla que el servidor, sobre el valor redondeado: el punto nulo (0, 0) de un GPS sin fijar no es una ubicación.
  const r = { lat: Math.round(u.latitud * 1e5) / 1e5, lng: Math.round(u.longitud * 1e5) / 1e5 };
  if (!_pdUbicacion(r)) return;
  en.entrega.ubicacion = r;
  return retoma;
}

// Vuelve a mostrar el paso actual (botón viejo, «sí» suelto, ubicación, pregunta pendiente).
function mostrarPaso() {
  ruta = 'boton:' + (d.motivo || 'paso_actual');
  if (d.motivo === 'dejar_o_elegir') return preguntarDejarOElegir();
  if (d.motivo === 'ver_pedido') return verPedido();
  if (d.motivo === 'ubicacion' && tomarUbicacion() === true) return mostrarPedido(); // +1 mensaje solo aquí: el resumen tras la derivación
  // «Confirmar pedido» (un botón del resumen) sin la ubicación compartida NUNCA confirma: con el delivery a medias se pasa con el local (07/11/2026).
  if (d.motivo === 'boton_viejo' && esConfirmarSinUbicacion()) return derivarSinUbicacion();
  const p = en.paso;
  if (p === 'inicio' || p === 'menu') return aMenu();
  if (p === 'esperando_comprobante') return aRecordatorio();
  if (p.indexOf('reserva') === 0) return evaluarReserva(en.reserva || {});
  return mostrarPedido();
}

// =============================================================================================
// PEDIDO
// =============================================================================================
function modalidades() {
  const m = [];
  if (cfg.aceptaDelivery !== false) m.push('delivery');
  if (cfg.aceptaRetiroEnLocal !== false) m.push('recojo');
  return m;
}

function ponerModalidad(m) {
  en.entrega.entrega = m;
  en.entrega.modalidad = m;
}

// Un producto de un área sin delivery se quita ANTES de pedir la entrega o los datos. Con
// recojo se queda. Idempotente: lo ya quitado no vuelve a salir.
function quitarSinDelivery() {
  const areas = lista(cfg.areasSinDelivery);
  if (en.entrega.entrega !== 'delivery' || !areas.length || !en.carrito.length) return;
  const r = pdQuitarSinDelivery(en.carrito, cartaDelNegocio(), areas);
  if (r && Array.isArray(r.carrito)) en.carrito = r.carrito;
  const quitados = r && Array.isArray(r.quitados)
    ? r.quitados.map((q) => (typeof q === 'string' ? q : (q && q.nombre) || '')).filter(Boolean) : [];
  if (quitados.length) {
    // Voz 05/10. Lo quitado NO vuelve solo si el cliente regresa a recojo: se le dice. Y si el carrito quedó vacío, también.
    const nombres = unirY(quitados.map((n) => '«' + n + '»'));
    notas.push('Quité ' + nombres + ' de tu pedido porque no ' + (quitados.length > 1 ? 'los' : 'lo') + ' enviamos por delivery. ' + (cfg.recojoDesde ? 'Desde las ' + cfg.recojoDesde : 'Si cambias a recoger') + ', puedes volver a agregar'
      + (quitados.length > 1 ? 'los' : 'lo') + '.' + (en.carrito.length ? '' : ' Tu pedido quedó vacío: elige otra vez desde la carta.'));
  }
}

// Revalida el carrito contra la carta de AHORA, por id: actualiza el precio y el nombre, quita lo que ya no está y lo avisa con una nota. `true` si algo cambió.
// Sin carta cargada (la consola la mandó vacía) no se toca nada: eso lo resuelve el resto del flujo.
function revalidarCarrito() {
  const carta = cartaDelNegocio();
  if (!carta.length || !en.carrito.length) return false;
  const quitadas = [];
  const conPrecioNuevo = [];
  const vigentes = [];
  for (const l of en.carrito) {
    const item = carta.find((i) => String(i.id) === String(l.id));
    if (!item) { quitadas.push(l.nombre); continue; }
    if (Number(item.precio) !== Number(l.precio)) conPrecioNuevo.push(item.nombre);
    vigentes.push(Object.assign({}, l, { nombre: item.nombre, precio: item.precio, forma: item.forma, piezas: item.piezas, area: item.area, moneda: item.moneda }));
  }
  en.carrito = vigentes;
  // Si algo cambió, el pedido ya no es el que escribió el checkout: se suelta su id `cat_…` (el servidor coteja contra el total de ese id) y el pedido
  // sigue con id propio (`ped-…`) y el total de AHORA.
  if (quitadas.length || conPrecioNuevo.length) {
    if (en.pedidoWeb) errores.push('carrito_con_id_propio: revalidado');
    en.pedidoWeb = null;
  }
  if (quitadas.length) notas.push('Ya no tenemos ' + unirY(quitadas.map((n) => '«' + n + '»')) + ': ' + (quitadas.length > 1 ? 'los' : 'lo') + ' quité de tu pedido.'
    + (vigentes.length ? '' : ' Tu pedido quedó vacío: elige otra vez desde la carta.'));
  if (conPrecioNuevo.length) notas.push('Cambió el precio de ' + unirY(conPrecioNuevo.map((n) => '«' + n + '»')) + ': revisa el total antes de confirmar.');
  return quitadas.length > 0 || conPrecioNuevo.length > 0;
}

function preguntaForma() {
  const p = en.pendiente[0];
  return {
    tipo: 'botones',
    cuerpo: pdTextoForma(p, { moneda: monedaTxt }),
    botones: [
      { id: vmIdDeBoton('f', 0, 'orden'), title: 'Orden' },
      { id: vmIdDeBoton('f', 0, 'unidad'), title: 'Sueltos' },
    ],
  };
}

// Lo que no entró al carrito: un producto EXCLUIDO a propósito (área excluida) tiene su texto amable y no es una búsqueda fallida.
function textoNoEncontrados(lista_) {
  return lista_.slice(0, 3).map((e) => (e && e.motivo === 'excluido' && e.excluido
    ? pdTextoExcluido(pdNombreCorto(e.excluido), { nivelEmojis: cfg.nivelEmojis })
    : pdTextoNoEncontrado(e))).join(' ');
}

// El mensaje de cuando NADA de lo pedido se pudo tomar: el texto, «Agregar <producto>» solo si hay UNA sugerencia clara, y
// «Ver la carta». (El botón «Menú» lo agrega `Armar mensajes`.)
function mensajeNoEncontrado(noEnc) {
  const botones = [];
  const e = noEnc.length === 1 ? noEnc[0] : null;
  if (e && e.motivo === 'ninguno' && Array.isArray(e.sugerencias) && e.sugerencias.length === 1) {
    const agregar = pdBotonAgregar(e.sugerencias[0], e.cantidad);
    if (agregar) botones.push(agregar);
  }
  botones.push({ id: vmIdDeBoton('m', 'pedido'), title: 'Ver la carta' });
  return conBotones(textoNoEncontrados(noEnc), botones);
}

// El paso que sigue según lo que ya hay en el estado. Devuelve los mensajes, o null si derivó.
function siguientePasoPedido() {
  // Con el panel sin respuesta no se sabe si hay delivery (ni qué cobro tiene el local): no se ofrece ni se afirma, se deriva.
  if (cfg.panelSinRespuesta === true) return derivar('panel sin respuesta: no se sabe si hay delivery');
  quitarSinDelivery();
  if (en.pendiente.length) {
    en.paso = 'pedido';
    return [preguntaForma()];
  }
  if (!en.carrito.length) {
    en.paso = 'pedido';
    return mensajesDeCarta();
  }
  const perm = modalidades();
  if (!perm.length) return derivar('el local no acepta delivery ni recojo');
  if (perm.indexOf(en.entrega.entrega) < 0) {
    if (perm.length === 1) {
      ponerModalidad(perm[0]); frjAnotar(cfg, notas);
      return siguientePasoPedido();
    }
    en.paso = 'pedido_entrega';
    return [preguntaDeEntrega()];
  }
  if (en.entrega.entrega === 'delivery') {
    const faltan = pdFaltanEntrega(en.entrega, perfil);
    if (faltan.length) {
      en.paso = 'pedido_datos';
      // 07/11/2026 (Andres): en delivery son obligatorias la dirección ESCRITA y la ubicación compartida (pin nativo de WhatsApp). Sin ubicación no se confirma.
      // El mensaje de pedir los datos sale UNA vez; si el cliente escribe algo que no aporta nada, sale UN recordatorio distinto y más corto; a la tercera, o si dice que no
      // puede compartirla, se pasa con el local (aviso + «Escribir al local», el mecanismo de siempre). Así la misma petición nunca se repite y no hay bucle.
      // `en.pidioDatos` guarda «lo que faltaba#veces»; cualquier progreso (otro dato) cambia la clave y reinicia la cuenta. Es un mensaje por turno: 0 agregados.
      // La huella del carrito entra en la clave: agregar o quitar productos es progreso y no cuenta como insistir sin el pin.
      const clave = faltan.join('+') + (en.entrega.referencia ? '+ref' : '') + '+c' + String(vmHuella(en.carrito.map((l) => String(l.id) + 'x' + String(l.cantidad)).join(';')));
      const sinUbicacion = faltan.indexOf('ubicacion') >= 0;
      const previo = String(en.pidioDatos || '').split('#');
      const veces = previo[0] === clave ? (Number(previo[1]) || 1) + 1 : 1;
      if (sinUbicacion && previo[0] && ((previo[0] === clave && veces >= 3) || (!turnoConDatos && niegaLaUbicacion(vmNorm(d.texto))))) return derivarSinUbicacion();
      en.pidioDatos = clave + '#' + veces;
      if (!sinUbicacion) return [texto(pdTextoFaltanEntrega(faltan))];
      // `Armar mensajes` lo manda con el botón nativo y, si no cabe o falla, en texto sin nombrarlo.
      if (veces >= 2) {
        const falta = faltan.length > 1 ? 'Todavía necesito tu dirección escrita y tu ubicación.' : 'Todavía necesito tu ubicación.';
        return [{ tipo: 'ubicacion', cuerpo: falta + ' Compártela con el botón.', cuerpoSinBoton: falta + ' Compártela desde el clip de WhatsApp, opción «Ubicación».' }];
      }
      const base = pdTextoFaltanEntrega(faltan);
      return [{ tipo: 'ubicacion', cuerpo: base + ' con el botón.',
        cuerpoSinBoton: base + ' desde el clip de WhatsApp, opción «Ubicación».' }];
    }
  }
  if (!en.entrega.nombre) en.entrega.nombre = vmLinea(perfil, 60);
  en.paso = 'pedido_confirmar';
  en.pidioDatos = '';
  en.carritoAnterior = null; // ya hay un pedido nuevo: el de antes de «Cambiar algo» quedó reemplazado
  en.preguntoDejar = false;
  return [{ tipo: 'botones', cuerpo: pdResumen(en.carrito, en.entrega, { moneda: monedaTxt, nombrePerfil: perfil, maxDetalle: 3000 })
    // Voz 05/10: la instrucción, nombrando el botón que SÍ sale en este mensaje (va después del total: `partirLargos` corta en «Total de la comida:» y la quita si
    // solo ella hacía pasar el cuerpo de 1.024 caracteres).
    + instruccionDeConfirmar(), botones: [
    { id: vmIdDeBoton('p', 'confirmar'), title: 'Confirmar pedido' },
    { id: vmIdDeBoton('p', 'cambiar'), title: 'Cambiar algo' },
  ] }];
}

// El botón tocado es «Confirmar pedido» y el delivery sigue sin la ubicación compartida (el botón es de un resumen anterior: ya no hay resumen que confirmar).
function esConfirmarSinUbicacion() {
  if (en.paso !== 'pedido_datos' || en.entrega.entrega !== 'delivery' || !en.carrito.length || en.pendiente.length) return false;
  if (pdFaltanEntrega(en.entrega, perfil).indexOf('ubicacion') < 0) return false;
  const id = t.boton;
  const b = id && typeof id === 'object' ? id : vmLeerBoton(String(id || ''));
  return !!b && b.tipo === 'p' && String(b.partes && b.partes[0]) === 'confirmar';
}
// El cliente dice que no puede o no quiere compartir la ubicación («no puedo compartir la ubicación», «no tengo gps»): solo si el texto habla de la ubicación.
function niegaLaUbicacion(n) {
  if (pareceDireccion(n)) return false; // un texto con rasgos de dirección es un dato, no una negativa
  // Acotado a pocas palabras entre el verbo y la ubicación: «ahorita no puedo, en un rato te mando la ubicación» promete enviarla, no la niega.
  return /\bno (puedo|quiero|logro|me deja|me sale) (\w+ ){0,2}(compart|envi|mand|activ)\w* (\w+ ){0,3}(ubicacion|gps|pin|mapa)\b/.test(n)
    || /\bno (puedo|quiero|me deja|me sale|me funciona|funciona) (\w+ ){0,3}(ubicacion|gps)\b/.test(n)
    // «no tengo» solo si falta con qué mandarla (datos, internet, saldo, señal, megas) «para/como» + verbo de envío; «no tengo saldo, te la mando después» NO la niega.
    || /\bno tengo (datos|internet|saldo|senal|megas) (para|como) (\w+ ){0,1}(compart|envi|mand)\w* (\w+ ){0,3}(ubicacion|gps)\b/.test(n)
    || /\bno tengo (\w+ )?(gps|ubicacion)\b/.test(n)
    // «no sé» solo con el INFINITIVO de envío o de uso («no sé cómo mandar la ubicación», «no sé usar el gps») o «dónde está/queda»; el «se» reflexivo de «no se preocupe, le mando…» no es una negativa.
    || /\bno se (como |donde )?(\w+ ){0,2}(compartir|enviar|mandar|usar|activar)\b (\w+ ){0,3}(ubicacion|gps)\b/.test(n)
    || /\bno se donde (esta|queda) (\w+ ){0,3}(ubicacion|gps)\b/.test(n)
    || /\bno encuentro (\w+ ){0,4}(ubicacion|gps)\b/.test(n)
    || /\bsin (gps|ubicacion)\b/.test(n);
}
// Sin ubicación el delivery no se confirma: lo único que se ofrece es pasar con el local (aviso + «Escribir al local»). El carrito no se toca.
function derivarSinUbicacion() {
  en.pidioDatos = '';
  return derivar('delivery sin ubicación compartida', false, undefined, false,
    'Para enviarte el pedido por delivery necesito tu ubicación y por aquí no puedo continuar sin ella 🙏. Toca «Escribir al local» y lo ves directamente con nuestro equipo.');
}

function mostrarPedido() {
  const m = siguientePasoPedido();
  if (m) mensajes = conNotas(m);
}

// Lo que el cliente escribió en una línea (el producto pedido y su nota) se sanea; cantidad y forma las valida `pdValidarExtraccion`.
function lineaSaneada(l) {
  return Object.assign({}, l, { producto: delCliente(l.producto, 120), detalle: delCliente(l.detalle, 120) });
}

function agregarLineas(lineas) {
  const carta = cartaDelNegocio();
  const excluidos = pdExcluidos(Array.isArray(cfg.catalogo) ? cfg.catalogo : [], { areasExcluidas: lista(cfg.areasExcluidas), moneda: cfg.moneda });
  // Quinto parámetro: `palabrasExcluidas` (datos), para reconocer «helado», «cerveza», «cóctel»… aunque esos ítems estén inactivos y el servidor no los mande.
  const r = pdAgregarLineas(en.carrito, carta, lineas, excluidos, lista(cfg.palabrasExcluidas)) || {};
  if (Array.isArray(r.carrito)) en.carrito = r.carrito;
  const lista1 = (v) => (Array.isArray(v) ? v : (v ? [v] : []));
  en.pendiente = en.pendiente.concat(lista1(r.pendiente));
  // Una palabra que el negocio no vende, escrita como nota de una linea que SI entra: la linea se conserva y se le dice cual no se incluyo.
  for (const q of lista1(r.notasQuitadas).slice(0, 3)) notas.push('«' + vmLinea(q.palabra, 40) + '» no lo podemos incluir en tu pedido.');
  return lista1(r.noEncontrados);
}

// «Pedir la promo» y el botón «Agregar <producto>» de una sugerencia SUMAN al carrito que ya hay (no lo reinician).
function pedirItem(id) { return sumarItem(id, 1); }

function sumarItem(id, cantidad) {
  const item = cartaDelNegocio().find((i) => String(i.id) === id);
  if (!item) {
    ruta = 'menu:item_no_disponible';
    return aMenu();
  }
  irA('pedido');
  agregarLineas([{ producto: item.nombre, cantidad: Number.isInteger(cantidad) && cantidad > 0 ? cantidad : 1, forma: '', detalle: '' }]);
  mostrarPedido();
}

function resolverForma(i, forma) {
  // Solo se pregunta la primera: `pdResolverForma` resuelve `pendiente[0]` y devuelve el resto.
  if (i !== 0 || !en.pendiente.length) return mostrarPedido();
  const r = pdResolverForma(en.carrito, en.pendiente, forma);
  if (!r || !Array.isArray(r.carrito) || !Array.isArray(r.pendiente)) {
    errores.push('forma_no_resuelta');
    return derivar('no se pudo resolver orden o unidad');
  }
  en.carrito = r.carrito;
  en.pendiente = r.pendiente;
  const falto = Array.isArray(r.noEncontrados) && r.noEncontrados.length ? textoNoEncontrados(r.noEncontrados) : '';
  if (falto) notas.push(falto);
  mostrarPedido();
}

// --- RESPUESTA COHERENTE (core, `rc*`) -----------------------------------------------------------------------------------------------------------
// Tres casos que antes caían en el menú o en la carta. NINGUNO agrega un mensaje (siempre sale uno, como antes), ninguno avisa al local (excepción decidida por
// Andres el 08/11/2026 a la política del 21/09: el seguimiento y el rechazo solo ofrecen el botón «Escribir al local», que al tocarse deriva con aviso como siempre),
// y ninguna `ruta` empieza con `pedido:` (el miniCRM la contaría como un pedido).
function botonLocal() { return { id: vmIdDeBoton('m', 'persona'), title: 'Escribir al local' }; }

// «Gracias», «ok», 👍: una frase fija, sin menú, sin cambiar de paso.
function aAcuse() {
  ruta = 'acuse';
  mensajes = [texto(rl.acuse || 'Con gusto.')];
}

// «¿Ya salió mi pedido?»: lo que el código SABE (código, líneas, total del último pedido ya pasado al local), nunca su estado de despacho.
function aSeguimiento() {
  const p = pedidoYaPasado();
  ruta = p ? 'seguimiento:con_pedido' : 'seguimiento:sin_pedido';
  if (en.paso === 'inicio') en.paso = 'menu';
  mensajes = [{ tipo: 'botones', cuerpo: rcTextoSeguimiento(p, { moneda: monedaTxt, cierre: rl.textoSeguimiento, codigo: p ? cbCodigo(p.codigo) : '' }), botones: [botonLocal()] }];
}

// La identidad: SIEMPRE el texto fijo del código (nunca prosa del modelo).
// LA BAJA POR TEXTO (pieza común `bj*`; `Decidir turno` ya la decidió, antes del modelo y de cualquier intención): UN texto fijo y nada más. Sin botones, sin menú, sin aviso al local (ni cupos), sin cobro ni cierre:
// el `no_contactar` ya viajó con el entrante («Reportar mensaje (entrante)»). El estado (paso, carrito, pedido y QR abiertos) NO se toca: quien vuelve a escribir se atiende como siempre. Reemplaza a la respuesta que el
// turno enviaba (0 mensajes agregados). Con la ruta `baja`, el miniCRM no crea un prospecto por una baja (`vmProspectoCrm`).
function aBaja() {
  aviso = null;
  // Una NOTA DE VOZ (`porVoz`): su entrante no marcó `no_contactar` (va sin texto), así que la baja se registra con el reporte SALIENTE de esta confirmación (`evento`, que `Armar mensajes` conserva en el ítem).
  const m = texto(bjTextoBaja());
  if (d.porVoz === true) m.evento = 'no_contactar';
  return (mensajes = [m]);
}

function aIdentidad() {
  if (en.paso === 'inicio') en.paso = 'menu';
  return (mensajes = [enlace('Soy un asistente virtual con inteligencia artificial de ' + negocio()
    + '. Si prefieres hablar con una persona de nuestro equipo, toca el botón.')]);
}

// RESPUESTA POR INTENCIÓN (fuera de protocolo en inicio o menú): el modelo solo CLASIFICÓ (`rcLeerIntencion`: un valor del enum o null); el texto lo escribe
// ESTE CÓDIGO con datos del negocio y textos fijos del tenant. Nada de lo que escribió el modelo, salvo el valor del enum, llega aquí ni al cliente. Un solo mensaje,
// sin aviso al local. Sin dato cargado, intención inválida o modelo caído: el texto de rechazo del tenant con el botón «Escribir al local».
function aExtraerLibre() {
  const intencion = rcLeerIntencion(vmJsonDeGemini(vmPrimero('Extraer')));
  const pasoInicial = en.paso;
  if (en.paso === 'inicio') en.paso = 'menu';
  const rechazo = (motivo) => {
    if (motivo) errores.push('respuesta_libre_rechazada:' + motivo);
    ruta = 'libre:rechazada';
    mensajes = [{ tipo: 'botones', cuerpo: rcTextoRechazo(rl), botones: [botonLocal()] }];
  };
  if (!intencion) return rechazo('intencion_invalida');
  const sinPanel = cfg.panelSinRespuesta === true;
  if (intencion === 'horario') {
    if (!horarioEnFrase(vmLinea(cfg.horarioAtencion, 200))) return rechazo('sin_dato:horario');
    aConsulta('horario'); ruta = 'libre:horario'; return;
  }
  if (intencion === 'direccion') {
    if (!vmLinea(cfg.direccion, 200)) return rechazo('sin_dato:direccion');
    aConsulta('direccion'); ruta = 'libre:direccion'; return;
  }
  if (intencion === 'modalidades') {
    if (sinPanel || (cfg.aceptaDelivery === false && cfg.aceptaRetiroEnLocal === false)) return rechazo('sin_dato:modalidades');
    // Las DOS modalidades con los datos del negocio (la consulta fija de «delivery» no nombra el recojo).
    const hayDelivery = cfg.aceptaDelivery !== false;
    const hayRecojo = cfg.aceptaRetiroEnLocal !== false;
    en.paso = 'menu';
    ruta = 'libre:modalidades';
    mensajes = [conBotones(hayDelivery && hayRecojo ? 'Sí, hacemos delivery y también puedes recoger tu pedido en el local.' + textoSinDelivery()
      : hayDelivery ? 'Sí, hacemos delivery.' + textoSinDelivery() : 'Por ahora no hacemos delivery: puedes recoger tu pedido en el local.', menuBotones())];
    return;
  }
  if (intencion === 'carta') {
    // La carta se comprueba ANTES: sin carta cargada `aCarta` deriva con aviso (otra ruta, otro aviso). Aquí, texto de rechazo con botón y sin aviso.
    if (!cartaDelNegocio().length) return rechazo('sin_dato:carta');
    // La ruta se fija ANTES: si aun así `aCarta` deriva (carta sin texto), su ruta `transferir:*` y su aviso quedan (no se pisan).
    ruta = 'libre:carta';
    aCarta();
    return;
  }
  if (intencion === 'identidad') { aIdentidad(); ruta = 'libre:identidad'; return; }
  // El acuse por modelo se comporta como el acuse por código: no cambia el paso.
  if (intencion === 'acuse') { en.paso = pasoInicial; ruta = 'libre:acuse'; mensajes = [texto(rl.acuse || 'Con gusto.')]; return; }
  // Crisis o baja (la clasifique el modelo así, o la clasifique como humor con señales en el texto): SIEMPRE el menú, como en `main`; nunca texto de humor.
  if (intencion === 'crisis_o_baja' || (intencion === 'humor' && rcSenalDeCrisisOBaja(d.texto))) { en.paso = pasoInicial; return aMenu(); }
  if (intencion === 'humor') {
    ruta = 'libre:humor';
    mensajes = [conMenu(rcTextoHumor(rl))];
    return;
  }
  if (intencion === 'queja') {
    ruta = 'libre:queja';
    mensajes = [{ tipo: 'botones', cuerpo: rl.textoQueja || 'Lamento lo ocurrido. Si quieres contárselo al local, toca «Escribir al local».', botones: [botonLocal()] }];
    return;
  }
  return rechazo('');
}

function aExtraerPedido() {
  const j = vmJsonDeGemini(vmPrimero('Extraer'));
  if (!j) {
    errores.push('extraccion_invalida');
    return derivar('el modelo no devolvió un pedido legible');
  }
  const x = pdValidarExtraccion(j);
  const lineas = Array.isArray(x.lineas) ? x.lineas : [];
  // «Ella va a recoger en portería» es una instrucción de entrega, no pasar a recojo (A11): con el delivery a medias (`pedido_datos`), un recojo que el modelo
  // «sube» de una frase donde otra persona recoge se ignora. El cambio real a recojo lo reconoce `Decidir turno` por código (frase entera) y llega como botón.
  if (x.entrega === 'recojo' && en.entrega.entrega === 'delivery' && (en.paso === 'pedido_datos' || en.paso === 'pedido_confirmar') && recogeOtraPersona(vmNorm(d.texto))) x.entrega = '';
  const normTexto = vmNorm(d.texto);
  // Lo que pone el MODELO también pasa por las reglas del código (revisión de seguridad del PR #435, LOW-A2): una «dirección» sin dígito ni vía fuerte («Déjale al portero»,
  // «A media cuadra del gas», «necesito ayuda») NO es una dirección: pasa a la referencia (si está vacía) y la dirección se vuelve a pedir; y una ayuda dicha en un campo
  // del modelo («{referencia: "necesito ayuda"}») deriva a una persona.
  // Lo que el MODELO pone en `direccion` o `referencia` pasa por el mismo filtro de cierre y de cambio que el texto libre (batería real, caso M2bX): «eso es todo» o
  // «cámbiame el pedido» no son una dirección ni una referencia, y no salen en el resumen ni en el aviso al local.
  if (x.direccion && esCierreOCambio(vmNorm(x.direccion))) x.direccion = '';
  if (x.referencia && esCierreOCambio(vmNorm(x.referencia))) x.referencia = '';
  const delModelo = vmNorm([x.direccion, x.referencia].join(' '));
  if (!lineas.length && delModelo && pideAyudaPorCodigo(delModelo) && !pareceDato(delModelo)) return derivar('pidió hablar con una persona');
  if (x.direccion && !pareceDireccion(vmNorm(x.direccion))) {
    if (!x.referencia) x.referencia = x.direccion;
    x.direccion = '';
  }
  const datosEntrega = ['entrega', 'direccion', 'referencia', 'nombre'].some((k) => x[k]);
  turnoConDatos = lineas.length > 0 || datosEntrega;
  // Una marca `quiereHablar` del modelo sobre un texto que NO parece un dato de entrega («necesito ayuda», «tengo un problema con mi pedido») deriva SIEMPRE:
  // el texto libre no se adopta como dirección o referencia (revisión de seguridad del PR #435, M1).
  // (La primera vez, sin una petición explícita, sale UNA aclaración con «Escribir al local» —o la pregunta de entrega—; con una petición explícita o al insistir, deriva.)
  if (x.quiereHablar === true && !pareceDato(normTexto)) return aclararOPasarConElLocal();
  // Aunque el modelo NO marque `quiereHablar` (devuelva solo {"lineas":[]}): un texto de ayuda, queja o petición de atención SIN rasgos de un dato de entrega deriva a una
  // persona por CÓDIGO, antes de adoptar nada («necesito ayuda», «quiero que me atienda alguien», «comuníquenme con el local»).
  if (!lineas.length && !datosEntrega && pideAyudaPorCodigo(normTexto) && !pareceDato(normTexto)) return derivar('pidió hablar con una persona');
  // El modelo no asignó el texto a ningún campo: con el delivery a medias lo toma el CÓDIGO (la dirección que falta o, ya dada la dirección, la referencia
  // opcional), SIN depender del modelo: ni se pierde ni se repite la pregunta ni se deriva («Déjale al portero»). Solo si el texto puede ser un dato de entrega.
  if (!lineas.length && !datosEntrega && adoptarTextoLibre()) return;
  // Con productos en el mensaje y sin una petición explícita de persona, se atiende el pedido (no se descarta lo pedido por una marca dudosa del modelo).
  if (x.quiereHablar === true && (!lineas.length || pideUnaPersonaElTexto())) return aclararOPasarConElLocal();
  if (!lineas.length && !datosEntrega) {
    // Dos extracciones seguidas sin nada que tomar: se pasa con el local, pero solo mientras falte algo que el cliente deba dar. Con el delivery YA completo (dirección dada)
    // un texto sin dato («Rexibe pedro» con la referencia ya guardada) no suma ni deriva: se vuelve a mostrar el resumen. Un texto que habla de delivery («prefiero delivery»)
    // se perdona UNA sola vez, nunca si niega o cancela («no me manden nada», «cancelen el envío»).
    const deliveryCompleto = en.entrega.entrega === 'delivery' && en.carrito.length > 0 && en.pendiente.length === 0 && pdFaltanEntrega(en.entrega, perfil).length === 0;
    if (!deliveryCompleto) {
      const hablaDeDeliveryAislado = en.entrega.entrega === 'delivery' && hablaDeDelivery(normTexto) && !pareceDato(normTexto) && !/\b(no|nada|sin|ni|nunca|jamas|cancel\w*|anul\w*)\b/.test(normTexto);
      if (hablaDeDeliveryAislado && en.excepDelivery !== true) en.excepDelivery = true;
      else en.vacias += 1;
    }
    if (en.vacias >= 2) return derivar('dos mensajes seguidos sin líneas de pedido');
    const m = en.carrito.length || en.pendiente.length ? siguientePasoPedido() : mensajesDeCarta();
    if (m) {
      if (!en.carrito.length) en.paso = 'pedido';
      mensajes = conNotas(m);
    }
    return;
  }
  en.vacias = 0;
  en.aclaro = false;
  en.excepDelivery = false;
  if (x.entrega && modalidades().indexOf(x.entrega) >= 0) ponerModalidad(x.entrega); else if (x.entrega === 'recojo') frjAnotar(cfg, notas);
  ['direccion', 'referencia', 'nombre'].forEach((k) => { if (x[k]) en.entrega[k] = textoDeDato(x[k], 160); });
  // Si el modelo deja la dirección vacía pero el texto SÍ trae rasgos de una dirección («Calle Sucre 12, déjalo con el guardia nomás»), la toma el código
  // (el texto entero, saneado: la instrucción de entrega queda con la dirección). Solo sin líneas de pedido en el mensaje.
  if (!lineas.length && !x.direccion) adoptarDireccionDelTexto();
  const noEnc = lineas.length ? agregarLineas(lineas.map(lineaSaneada)) : [];
  const falto = noEnc.length ? textoNoEncontrados(noEnc) : '';
  const agrego = lineas.length > noEnc.length;
  if (noEnc.length && !agrego && (!datosEntrega || !(en.carrito.length || en.pendiente.length))) {
    // Nada de lo pedido se pudo tomar: solo se dice qué pasó (sin repetir la carta), con la carta a un toque. Si ya había
    // un pedido en curso se queda donde estaba (sus botones siguen valiendo, y la pregunta pendiente vuelve a salir).
    if (en.paso.indexOf('pedido') !== 0) irA('pedido');
    // UNA PIEZA QUE NO EXISTE («quiero un televisor», sin nada parecido en la carta): «"televisor" no figura en nuestra carta; estas son las categorías que tenemos.» (`icTextoNoFigura`) con la lista de categorías y, la primera
    // vez de la conversación, el botón «Ver la carta». NUNCA «no tenemos X». Con sugerencias (algo parecido), ambiguo o excluido rige el mensaje de siempre.
    const noFigura = noEnc.length > 0 && noEnc.every((e) => e && e.motivo === 'ninguno' && !(Array.isArray(e.sugerencias) && e.sugerencias.length));
    const vend = noFigura ? vendiblesDelNegocio() : [];
    const lista_ = vend.length ? icMensajeLista(vend, montoDeLaLista, { faltan: noEnc.map((e) => e.producto), enlace: urlDelCatalogo(cfg.catalogoWebEnlace) }) : null;
    return (mensajes = lista_ ? conBotonDeLaCarta(lista_) : [mensajeNoEncontrado(noEnc)]);
  }
  if (falto) notas.push(falto);
  mostrarPedido();
}

// «quiereHablar: true» del modelo NO deriva a la primera (frases como «Donde dije» lo activaban sin que nadie pidiera una persona). Se deriva solo si el texto
// pide EXPLÍCITAMENTE una persona o atención («hablar con», «persona», «encargado», «asesor», «atención», «llámenme»…) o si el cliente insiste (segunda vez
// seguida, `aclaro`). Si no: UNA aclaración corta con botones, y si la frase se parece a un cambio de entrega («quiero que me mandn»), la pregunta de la
// entrega (Delivery / Recoger en el local), que NUNCA deriva. Derivar sigue siendo aviso + botón, pero no es la primera salida.
function pideUnaPersonaElTexto() {
  // Sin las cortesías («no hay problema», «es para una persona») ni «persona/alguien» de una entrega o recogida: la misma limpieza que `pideAyudaPorCodigo`.
  return /\b(hablar con|conversar con|persona|personas|humano|humana|encargad[oa]|asesor|asesora|atencion|llamen|llamenme|llamame|llamar|gerente|duen[oa]|administrador|ayuda|problema|problemas|queja|reclamo|robo|comuniquen\w*|atienda|atiendan)\b/.test(sinCortesias(vmNorm(d.texto)));
}
function aclararOPasarConElLocal() {
  const n = vmNorm(d.texto);
  // Una petición de ayuda clara («ayúdenme», «auxilio», «socorro») también es explícita: `pideUnaPersonaElTexto` solo conoce «ayuda». Se agrega SOLO eso, no todo
  // `pideAyudaPorCodigo`: sus «alguien», «persona» y «problema» harían derivar a la primera frases de entrega («mandalo con alguien», «dejalo con alguien», «avisa a alguien»,
  // «me ayudas con el pedido») que merecen la aclaración (LOW de la revisión de seguridad del PR #440).
  const explicito = pideUnaPersonaElTexto() || /\b(ayudenme|ayudeme|ayudennos|auxilio|socorro)\b/.test(n);
  const parecidoAEntrega = en.carrito.length > 0 && /\b(mand|envi|traig|traer|llev|domicil|delivery|recog|recoj|retir|buscar)/.test(n);
  if (parecidoAEntrega && !explicito && !cfg.recojoDesde) {
    ruta = 'boton:aclarar_entrega';
    en.paso = 'pedido_entrega'; // los botones de entrega valen en este paso
    mensajes = [preguntaDeEntrega(true)];
    return;
  }
  if (explicito || en.aclaro === true) return derivar('pidió hablar con una persona');
  ruta = 'boton:aclarar';
  en.aclaro = true;
  const hayPedido = en.carrito.length > 0 && en.paso.indexOf('pedido') === 0;
  mensajes = [{ tipo: 'botones', cuerpo: 'Disculpa, no te entendí bien. ¿Qué te gustaría hacer?', botones: (hayPedido ? [{ id: vmIdDeBoton('p', 'seguir'), title: 'Seguir con mi pedido' }] : [])
    .concat([{ id: vmIdDeBoton('m', 'persona'), title: 'Escribir al local' }]) }];
}

// La pregunta de la entrega (sin elegir todavía): Delivery o recoger en el local. Con `aclara` (una frase que se parece a un cambio de entrega pero no se entendió)
// el texto lo dice: «¿Quieres que te lo enviemos por delivery o recoger en el local?».
function preguntaDeEntrega(aclara) {
  return { tipo: 'botones', cuerpo: aclara === true ? '¿Quieres que te lo enviemos por delivery o recoger en el local?' : '¿Es para delivery o para recoger en el local?', botones: [
    { id: vmIdDeBoton('e', 'delivery'), title: 'Delivery' },
    { id: vmIdDeBoton('e', 'recojo'), title: 'Recoger en el local' },
  ] };
}

// DOS LISTAS (batería real y revisión de seguridad del PR #435): los rasgos de DIRECCIÓN (un dígito o una vía FUERTE: calle, avenida, barrio, edificio, condominio,
// urbanización, pasaje, km, nro, número, piso, dpto) y los rasgos de REFERENCIA (cuadra, esquina, frente, portero/portería, puerta, timbre, casa, al lado, detrás,
// cerca, junto, guardia, mercado, plaza, zona…). Para la dirección pendiente solo valen los primeros; un texto con solo rasgos de referencia se guarda como REFERENCIA y
// se vuelve a pedir la dirección. Para «¿parece un dato de entrega?» (derivar o no) valen los dos. `n` ya viene normalizado con `vmNorm`.
// (Funciones y no constantes: lo declarado con `const` después del `return` del nodo no llega a inicializarse.)
function viaFuerte(n) { return /\b(calle|av|avenida|barrio|edificio|condominio|urbanizacion|urb|pasaje|km|nro|numero|piso|dpto|depto|carretera|manzano|lote|torre|bloque)\b/.test(n); }
function rasgoDeReferencia(n) { return /\b(cuadra|cuadras|esquina|frente|porter\w*|puerta|timbre|casa|lado|detras|cerca|junto|guardia|mercado|plaza|zona|rejas?|porton|gas|surtidor|farmacia|iglesia|colegio)\b/.test(n); }
function pareceDireccion(n) { return /\d/.test(n) || viaFuerte(n); }
function pareceDato(n) { return pareceDireccion(n) || rasgoDeReferencia(n); }
function hablaDeDelivery(n) { return /\b(delivery|envio|envios|enviar\w*|envien\w*|domicilio|mandar\w*|manden\w*|mande\w*|mandame|mandalo|traer\w*|traigan\w*|llevar\w*|lleven\w*)\b/.test(n); }
// Ayuda, queja o petición de atención dicha con palabras (sin depender de la marca del modelo).
// No cuenta como ayuda: una cortesía («no hay problema», «sin problema», «ningún problema»), ni «alguien/persona» cuando hay verbo de recibir o recoger («alguien lo recibe»,
// «que lo reciba alguien», «cualquier persona lo recibe») ni «es para una persona». Sí: «ayúdenme», «auxilio».
function sinCortesias(n) {
  let t = String(n).replace(/\b(no hay|sin|ningun|ninguna)\s+(problema|problemas|queja|quejas)\b/g, ' ');
  // «no tengo problema» es cortesía solo si sigue gracias/ahí/ya o termina el texto; «no, tengo problemas con el pago» es un pedido de ayuda.
  t = t.replace(/\bno tengo (problema|problemas)(?= (gracias|ahi|ya|dale|perfecto|esta bien|con esperar)\b|$)/g, ' ');
  if (/\b(recib\w*|recog\w*|recoj\w*|retir\w*)\b/.test(t)) t = t.replace(/\b(alguien|persona|personas)\b/g, ' ');
  t = t.replace(/\bpara (una|un|1|dos|tres|cuatro) (persona|personas)\b/g, ' ');
  return t;
}
function pideAyudaPorCodigo(n) {
  const t = sinCortesias(n);
  return /\b(ayud\w*|auxilio|problema\w*|queja\w*|reclam\w*|robo|estafa\w*|atienda\w*|atiendan|atender\w*|alguien|comuniquen\w*|hablar con|persona|personas|humano|humana|encargad[oa]|asesor\w*|llamen|llamenme)\b/.test(t);
}
// «Ella va a recoger en portería», «mi esposa lo retira», «lo recoge el portero»: OTRA persona recoge; la entrega sigue siendo delivery. Quien habla de sí mismo («voy a
// recoger el pedido», «mejor lo retiro yo en el local», «paso a buscarlo») cambia a recojo de verdad: no se protege. («él» a secas no es otra persona: «el lo recoge» vale como recojo.)
function recogeOtraPersona(n) {
  if (/\b(yo|voy|vamos|paso|pasamos|recojo|recogo|retiro|lo recojo|lo retiro|busco|buscare)\b/.test(n)) return false;
  return /\b(recoger\w*|recoge\w*|recoja\w*|retir\w*|busca\w*|recibe\w*)\b/.test(n) && /\b(ella|ellos|ellas|alguien|vecin[oa]|porter[oa]|porteria|guardia|recepcion|mi (esposa|esposo|hijo|hija|mama|papa|hermano|hermana|amigo|amiga|primo|prima))\b/.test(n);
}

// El texto sin lo que no es un dato de entrega: sin formato de WhatsApp (`* _ ~` y comillas invertidas), sin enlaces (con o sin esquema: «ver x.com/a»; la misma
// regla del aviso al local, `AV_ENLACE`), saneado y recortado.
function textoDeDato(x, max) {
  const s = String(x === undefined || x === null ? '' : x).replace(AV_ENLACE, ' ').replace(/[*_~`]/g, ' ').replace(/\s+/g, ' ').trim();
  return delCliente(s, max);
}

// Un cierre («eso es todo», «nada más», «listo», «gracias», «ya está») o un pedido de cambio o de cancelación («cámbiame el pedido», «modifica el pedido», «cancela todo») NO es una dirección
// ni una referencia: ni dicho por el cliente ni puesto por el modelo en `direccion` o `referencia`. El cierre es una frase hecha SOLO de palabras de cierre (una sola palabra de otra
// clase, «portero», «gas», «Calle», la saca del filtro); el cambio, un verbo de cambio o cancelación al empezar o junto a «pedido», «orden», «compra» o «todo». `n` ya viene normalizado.
function esCierreOCambio(n) {
  const t = String(n || '').trim();
  if (!t) return false;
  // Comprobación LINEAL, sin cuantificadores anidados (una regex `((a|b) ?)+` retrocede de forma exponencial con «nomas nomas nomas… x»; alerta js/redos de CodeQL).
  const palabras = t.split(' ');
  const cierre = new Set(['eso', 'esto', 'es', 'todo', 'nada', 'mas', 'nomas', 'no', 'ya', 'esta', 'listo', 'lista', 'gracias', 'muchas', 'ok', 'okey', 'dale', 'bueno', 'pues', 'entonces', 'si', 'por', 'ahora', 'con', 'ahi', 'asi', 'bien', 'perfecto', 'seria', 'estamos', 'estoy', 'ninguna', 'ninguno', 'nadie', 'chau', 'adios', 'hasta', 'luego', 'nos', 'vemos']);
  if (palabras.every((w) => cierre.has(w))) return true;
  // Un verbo de cambio o cancelación al empezar la frase, tras un preámbulo de cortesía («quiero cambiar mi pedido», «por favor cancela todo»).
  const preambulo = new Set(['quiero', 'quisiera', 'necesito', 'puedes', 'puede', 'podrias', 'podria', 'mejor', 'por', 'favor', 'ya', 'pues', 'entonces']);
  let k = 0;
  while (k < palabras.length && preambulo.has(palabras[k])) k += 1;
  if (k < palabras.length && /^(cambi|modific|corrig|corregir|cancel|anul)/.test(palabras[k])) return true;
  return /\b(cambi\w*|modific\w*|corrig\w*|corregir|cancel\w*|anul\w*)\b/.test(t) && /\b(pedido|orden|compra|todo)\b/.test(t);
}

// ¿El texto puede ser un DATO de entrega (dirección o referencia)? Nunca: una petición de persona, una pregunta (con o sin signos), un enlace, una cortesía o negación
// suelta, una cancelación o «carta/menú», una queja o petición de ayuda, algo de pagos o comprobantes, un cambio de entrega («recoger», «delivery», «que me manden»,
// «sin delivery») o una orden de comida («quiero 2 tacos»). Los rasgos de un dato (un dígito o una palabra de vía) salvan solo a lo que habla de delivery o a una pregunta
// escrita sin signos; lo demás se rechaza aunque lleve un número («Pagué 110 Bs, comprobante 123456789»).
function puedeSerDatoDeEntrega(crudo, n) {
  if (!n || !/[\p{L}\p{N}]/u.test(crudo) || pideUnaPersonaElTexto()) return false;
  if (esCierreOCambio(n)) return false;
  if (/[?¿]/.test(crudo) || /https?:|www\./i.test(crudo) || crudo.search(AV_ENLACE) >= 0) return false; // (`search` y no `test`: la regla del aviso es global y `test` guarda estado)
  if (/^((mejor|ya|pues|bueno|entonces) )*(no|sin|si|gracias|muchas|ok|okey|listo|hola|buenas|buenos|dale|ya|bueno|nada|menu)\b/.test(n)) return false;
  if (/\b(no|sin) (delivery|envio|domicilio)\b|\b(delivery|envio|domicilio) no\b/.test(n)) return false;
  if (/\b(cancel\w*|anul\w*|olvid\w*|carta|catalogo|menu|ayuda\w*|problema\w*|reclam\w*|queja\w*|robo|pago|pagos|pague|pagar|pagado|transfer\w*|deposit\w*|comprobante|qr)\b/.test(n)) return false;
  const dato = pareceDato(n);
  // Recoger o buscar el pedido (también con una hora: «paso a buscarlo a las 8») no es un dato de entrega, salvo que traiga una vía fuerte («Calle 5, ella lo recoge»).
  if (!viaFuerte(n) && /\b(recoger\w*|recojo|recogo|retir\w*|buscar\w*|paso a|voy a)\b/.test(n)) return false;
  if (!dato && hablaDeDelivery(n)) return false;
  // Una pregunta escrita sin signos («a que hora llega», «q hora llega»), un cambio o arrepentimiento («dejalo como estaba», «cambiar algo», «me equivoque»).
  if (!dato && /^(que|q|k|ke|cuanto|cuanta|cuando|donde|como|cual|cuales|quien|a que|por que|porque|puedo|se puede|podria|podrian|pueden|hay|tienen|aceptan)\b/.test(n)) return false;
  if (/\b(estaba|cambiar\w*|cambio|cambie\w*|equivoq\w*|equivoc\w*)\b/.test(n)) return false;
  // Una orden de comida: un verbo de pedido seguido (a lo sumo una palabra después) de una cantidad («quiero 2 tacos en calle 5»), o una cantidad que termina en «más»
  // («una coca cola más», «dos de birria más»).
  if (/\b(quiero|quisiera|queremos|dame|deme|ponme|necesito|me das|me da|agrega\w*|agregame|anade)( \w+)? (\d+|un|una|uno|unos|unas|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|docena)\b/.test(n)) return false;
  if (/^(\d+|un|una|uno|unos|unas|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|docena)( \w+){0,5} mas$/.test(n)) return false;
  return true;
}

// La dirección que falta, tomada del texto: solo si el texto puede ser un dato, tiene rasgos de DIRECCIÓN (un dígito o una vía fuerte: no «portero», «cuadra», «frente»)
// y, saneado, es una dirección válida (≥5 caracteres, letras y dos palabras). Si no alcanza, NO se guarda nada: se vuelve a pedir (y a la segunda vez seguida se pasa con el
// local). Una referencia igual a la dirección se quita (sin duplicar).
// Con la ubicación obligatoria, «falta algo» ya no significa «falta la dirección»: aquí solo importa la dirección escrita.
function faltaLaDireccion() { return pdFaltanEntrega(en.entrega, perfil).indexOf('direccion') >= 0; }
function adoptarDireccionDelTexto() {
  if (en.entrega.entrega !== 'delivery' || !en.carrito.length || en.pendiente.length || !faltaLaDireccion()) return false;
  const crudo = String(d.texto || '');
  const n = vmNorm(crudo);
  if (!puedeSerDatoDeEntrega(crudo, n) || !pareceDireccion(n) || crudo.trim().length < 5) return false;
  const antes = en.entrega.direccion;
  en.entrega.direccion = textoDeDato(crudo, 160);
  if (faltaLaDireccion()) { en.entrega.direccion = antes; return false; }
  if (vmNorm(en.entrega.referencia) === vmNorm(en.entrega.direccion)) en.entrega.referencia = '';
  return true;
}

// Con el delivery a medias y un texto libre sin líneas ni campos: si falta la dirección, el texto con rasgos de DIRECCIÓN ES la dirección; un texto con solo rasgos de
// REFERENCIA («A media cuadra del gas», «Déjale al portero») se guarda como referencia (saneada) y se vuelve a pedir la dirección; lo demás no se toma y se vuelve a pedir.
// Con la dirección ya dada y sin referencia, el texto que puede ser un dato es la referencia (opcional, saneada, ≤150: pueden ser nombres u otras instrucciones; no se
// pide en el chat, la ofrece el catálogo). Todo con `puedeSerDatoDeEntrega`. `false` si no se tomó nada.
function adoptarTextoLibre() {
  if (en.entrega.entrega !== 'delivery' || !en.carrito.length || en.pendiente.length) return false;
  const crudo = String(d.texto || '');
  const n = vmNorm(crudo);
  if (!puedeSerDatoDeEntrega(crudo, n)) return false;
  if (faltaLaDireccion()) {
    if (adoptarDireccionDelTexto()) {
      ruta = 'boton:direccion_del_texto';
      mostrarPedido();
      return true;
    }
    // Solo rasgos de referencia: queda como referencia y se vuelve a pedir la dirección (sin contar como mensaje vacío: el cliente sí aportó un dato).
    if (!en.entrega.referencia && rasgoDeReferencia(n) && /\p{L}{3}/u.test(crudo)) {
      const ref = textoDeDato(crudo, 150);
      if (ref) {
        en.entrega.referencia = ref;
        ruta = 'boton:referencia_del_texto';
        mostrarPedido();
        return true;
      }
    }
    return false;
  }
  if (en.entrega.referencia || !/\p{L}{3}/u.test(crudo)) return false;
  en.entrega.referencia = textoDeDato(crudo, 150);
  if (!en.entrega.referencia) return false;
  ruta = 'boton:referencia_del_texto';
  mostrarPedido();
  return true;
}

// El pedido a guardar y a avisar: los campos del código (nunca un precio del modelo).
// La huella del carrito (ids, cantidades, notas Y la modalidad de entrega): si el cliente lo cambia despues de llegar de la pagina (otra cantidad,
// un producto de mas, una bebida quitada por delivery, o retiro por delivery), ya no es el pedido que escribio el checkout y deja de usar su
// id: la consola diria una entrega y el aviso otra. La modalidad se fija en `aCarrito` con la de la pagina; si el local no la ofrece y el flujo
// toma otra, la huella no coincide y el pedido conserva su id propio.
function huellaDelCarrito() {
  return vmHuella(en.carrito.map((l) => String(l.id) + 'x' + String(l.cantidad) + '|' + String(l.detalle || '')).join(';') + '#' + String(en.entrega.entrega || ''));
}

function armarPedido() {
  const total = pdTotal(en.carrito);
  if (!(total > 0)) return null;
  let nuevo = pdNuevoPedido(t.from, perfil, en.carrito, en.entrega, total, monedaTxt, ahora, ancla) || {};
  if (!nuevo.pedidoId) return null;
  // Un pedido que llego de la pagina y sigue intacto conserva el `cat_…` del checkout; el codigo sale de ESE id (estable al reconfirmar).
  const web = en.pedidoWeb;
  if (web && web.id && web.huella === huellaDelCarrito()) {
    nuevo = Object.assign({}, nuevo, { pedidoId: web.id, codigo: vmCodigoCorto(vmHuella('cat|' + web.id)) });
  }
  const delivery = en.entrega.entrega === 'delivery';
  // Con una ubicación compartida el restaurante recibe las coordenadas (con coma decimal, que no se confunde con un enlace),
  // en su propio campo: `Avisos` las pone en su propio segmento y la dirección no las arrastra ni las corta.
  const u = en.entrega.ubicacion;
  const coordenadas = delivery && _pdUbicacion(u)
    ? 'ubicación compartida (' + u.lat.toFixed(5).replace('.', ',') + '; ' + u.lng.toFixed(5).replace('.', ',') + ')' : '';
  return Object.assign({}, nuevo, {
    lineas: pdLineasAviso(en.carrito),
    total: total, modalidad: en.entrega.entrega, moneda: monedaTxt,
    nombre: en.entrega.nombre || vmLinea(perfil, 60), direccion: delivery ? en.entrega.direccion : '', coordenadas: coordenadas,
    // Los números de la ubicación (no el texto): `Avisos` arma con ellos el enlace al mapa del detalle; la plantilla sigue con las coordenadas.
    ubicacion: delivery && _pdUbicacion(u) ? { lat: u.lat, lng: u.lng } : null,
    notaPedido: en.entrega.notaPedido || '', // la nota del carrito del catalogo web (texto del cliente, ya saneado)
    referencia: delivery ? en.entrega.referencia : '',
    from: t.from, nombrePerfil: t.nombrePerfil,
  });
}

function datosDePedido(ped, resultado, diferencias) {
  return Object.assign({}, ped, {
    pedido: ped, resultado: resultado, estado: cbEstadoParaAviso(resultado), diferencias: diferencias || [],
    from: t.from, nombrePerfil: t.nombrePerfil, telefono: t.from,
  });
}

function mensajeDeCb(r) { return r.enlace ? enlace(r.cuerpo) : texto(r.cuerpo); }

function confirmarPedido() {
  // Sin respuesta del panel no se confirma nada: no se sabe si hay delivery ni qué cobro corresponde (se deriva).
  if (cfg.panelSinRespuesta === true) return derivar('panel sin respuesta: no se confirma el pedido');
  // Si falta algo (carrito, forma, entrega, datos), se muestra lo que falta: no se confirma.
  // Con la carta vacía (todo agotado o inactivo, aunque la consola haya contestado 200) no hay con qué validar precios: se pasa con el local en lugar de
  // confirmar con precios guardados.
  if (!cartaDelNegocio().length) return derivar('carta sin cargar: no se confirma el pedido');
  // Antes de confirmar se revalida contra la carta de ahora (primero, para que `quitarSinDelivery` use el área ya revalidada): si cambió un precio o un
  // producto ya no está, se muestra el resumen con la nota (no se confirma). Solo en ese caso raro el cliente recibe un mensaje más.
  const cambio = revalidarCarrito();
  quitarSinDelivery();
  if (cambio || (cfg.recojoDesde && en.entrega.entrega === 'recojo')) return mostrarPedido();
  const completo = en.pendiente.length === 0 && en.carrito.length > 0 && en.entrega.entrega
    && !(en.entrega.entrega === 'delivery' && pdFaltanEntrega(en.entrega, perfil).length);
  // «Confirmar pedido» sin la ubicación compartida NUNCA confirma: se pasa con el local (ya se la pidió el mensaje de los datos).
  if (!completo && en.entrega.entrega === 'delivery' && en.carrito.length && !en.pendiente.length && pdFaltanEntrega(en.entrega, perfil).indexOf('ubicacion') >= 0) return derivarSinUbicacion();
  if (!completo) return mostrarPedido();
  const ped = armarPedido();
  if (!ped) {
    errores.push('pedido_sin_total');
    return derivar('no se pudo armar el pedido');
  }
  const cobro = cfg.cobro && typeof cfg.cobro === 'object' ? cfg.cobro : {};
  const simulado = cobro.modo === 'simulado';
  // QR REAL VENCIDO (07/10): la Function de la imagen responde 404 a un QR vencido, así que ofrecerlo promete algo que no llega. Se comprueba ANTES de
  // ofrecerlo, con el mismo criterio del servidor y la hora del turno: sin QR, sin «total a pagar», sin `qr_enviado` ni paso `esperando_comprobante`. Lo único que se
  // ofrece es pasar con recepción (aviso + botón «Escribir al local»); el pedido queda guardado sin cobro y el aviso dice «QR vencido: coordinar el pago».
  const qrVencido = cbHayQr(cobro) && !simulado && cbQrVencido(cobro, ahora);
  const conQr = cbHayQr(cobro) && !qrVencido;
  if (conQr) {
    const pie = pieDelQr(cbCaption(ped, { titular: simulado ? '' : cobro.titular, moneda: monedaTxt, delivery: ped.modalidad === 'delivery', simulado: simulado }));
    if (pie) {
      // El monto del QR es el del código; el servidor coteja el comprobante contra ESE número (en simulado no se coteja nada).
      // El pedido guarda el modo con que se mandó el QR: un comprobante o un reenvío con otro modo vigente no se acepta.
      const pedConModo = Object.assign({}, ped, { simulado: simulado });
      mensajes = [{ tipo: 'imagen', cuerpo: pie, url: cobro.qrUrl, evento: 'qr_enviado', referencia: ped.pedidoId, monto: ped.total, ...pqrCampos(ped.pedidoId, en.carrito, ped, simulado, en.catOriginal) }];
      pedidoGuardar = pedConModo;
      limpiarCarrito();
      irA('esperando_comprobante');
      en.ilegibles = 0;
      en.pedido = pedConModo;
      ruta = simulado ? 'pedido:qr_simulado' : 'pedido:qr';
      return;
    }
    errores.push('qr_sin_pie');
  }
  // Plan B (sin QR real, o con el QR real vencido): el pedido va al restaurante y el pago se coordina con él.
  const resSinQr = qrVencido ? 'qr_vencido' : 'sin_qr';
  const base = { codigo: ped.codigo, entrega: ped.modalidad };
  const salio = cbTextoAlCliente(resSinQr, Object.assign({ avisoSalio: true }, base));
  const noSalio = cbTextoAlCliente(resSinQr, Object.assign({ avisoSalio: false }, base));
  pedidoGuardar = Object.assign({}, ped, { resultado: resSinQr, estado: cbEstadoParaAviso(resSinQr) });
  aviso = { tipo: 'pedido', datos: datosDePedido(pedidoGuardar, resSinQr, []) };
  condicionados = { siSalio: [mensajeDeCb(salio)], siNoSalio: [mensajeDeCb(noSalio)] };
  cierre = { tipo: 'registro', detalle: vmRecorte('Pedido #' + ped.codigo + ' (' + (qrVencido ? 'QR vencido' : 'sin QR') + ', ' + ped.modalidad + '): '
    + pdLineaCompacta(en.carrito, 200) + '. Total ' + pdMonto(ped.total, monedaTxt) + '.', 300), referencia: ped.pedidoId };
  mensajes = [];
  ruta = qrVencido ? 'pedido:qr_vencido' : 'pedido:sin_qr';
  limpiarCarrito();
  irA('menu');
}

// =============================================================================================
// COMPROBANTE
// =============================================================================================
function aRecordatorio() {
  const ped = en.pedido;
  if (!ped) return derivar('esperando comprobante sin pedido en el flujo');
  // El texto lo decide EL PEDIDO (`ped.simulado`, fijado al mandar su QR), no el modo vigente: un pedido real nunca se rotula «SIMULADO».
  const sim = ped.simulado === true;
  // Un pedido de PRUEBA cuyo cobro ya es REAL: su comprobante no se puede revisar aquí y pedir otra foto volvería a derivar (callejón sin salida): se
  // pasa con una persona y el pedido se suelta (nada de «sigue esperando el comprobante»).
  if (sim && !(cfg.cobro && cfg.cobro.modo === 'simulado')) return derivarPorCambioDeModo(ped);
  // H3: Meta puede aceptar `image.link` y fallar DESPUES (estado `failed` asincrono) y el respaldo en texto no cubre ese fallo: el recordatorio
  // simulado lleva el enlace de la imagen (ya validado como https) para que el cliente la abra. Solo con el modo simulado vigente y un QR
  // utilizable; nunca el QR del cobro real.
  const cobroVigente = cfg.cobro && typeof cfg.cobro === 'object' ? cfg.cobro : {};
  const enlaceQr = sim && cobroVigente.modo === 'simulado' && cbHayQr(cobroVigente) ? ' Si no ves el QR, ábrelo aquí: ' + String(cobroVigente.qrUrl).trim() : '';
  // Un texto suelto (una dirección, una duda) con el pedido ya guardado y el comprobante pendiente: UNA frase honesta, sin la carta ni el menú.
  // Voz 05/10: cada versión dice una sola instrucción y nombra el botón que SÍ sale en este mensaje («Cancelar pedido», «Reenviar QR»).
  const textoSuelto = d.accion === 'recordatorio_comprobante' && t.tipo !== 'carrito';
  const cuerpo = sim
    ? (textoSuelto
      ? 'Tu pedido #' + ped.codigo + ' sigue pendiente: falta que me envíes cualquier foto del comprobante SIMULADO (es una prueba: no se paga nada). Si ya no lo quieres, toca «Cancelar pedido».'
      : 'Sigo esperando el comprobante SIMULADO de tu pedido #' + ped.codigo + ' (es una prueba: no se paga nada): envíame aquí cualquier foto. Si necesitas el QR otra vez, toca «Reenviar QR».') + enlaceQr
    : (textoSuelto
      ? 'Tu pedido #' + ped.codigo + ' sigue pendiente: falta que me envíes la foto o el PDF del comprobante del QR. Si ya no lo quieres, toca «Cancelar pedido».'
      : 'Sigo esperando el comprobante de tu pedido #' + ped.codigo + ': envíame aquí la foto o el PDF. Si necesitas el QR otra vez, toca «Reenviar QR».');
  mensajes = [{ tipo: 'botones',
    cuerpo: cuerpo,
    botones: [
      { id: vmIdDeBoton('q', 'reenviar'), title: 'Reenviar QR' },
      { id: vmIdDeBoton('q', 'cancelar'), title: 'Cancelar pedido' },
    ], sinMenu: true }];
}

function aReenviarQr() {
  const ped = en.pedido;
  const cobro = cfg.cobro && typeof cfg.cobro === 'object' ? cfg.cobro : {};
  const simulado = cobro.modo === 'simulado';
  // Un pedido cuyo QR salió en otro modo (el cobro cambió entre la confirmación y el reenvío) no se reenvía con el modo de ahora.
  if (ped && ped.simulado === true && !simulado) return derivarPorCambioDeModo(ped); // un pedido de PRUEBA con el cobro ya real: sin callejón
  if (ped && (ped.simulado === true) !== simulado) return derivar('el modo de cobro cambió: no se reenvía el QR');
  // El mismo candado que al confirmar: un QR real que venció mientras el cliente esperaba no se reenvía (la imagen no llegaría). Solo se ofrece pasar con recepción.
  if (!simulado && cbHayQr(cobro) && cbQrVencido(cobro, ahora)) {
    return derivar('QR vencido: no se reenvía el QR', true, undefined, false,
      'No puedo mostrarte el QR en este momento. Toca «Escribir al local» y coordinas el pago directamente con nuestro equipo.');
  }
  const pie = ped && cbHayQr(cobro) ? pieDelQr(cbCaption(ped, { titular: simulado ? '' : cobro.titular, moneda: monedaTxt, delivery: ped.modalidad === 'delivery', simulado: simulado })) : '';
  if (!pie) return derivar('no se pudo reenviar el QR');
  // Lleva el monto y la referencia del pedido para que `Armar mensajes` compruebe el total, pero NO el evento
  // `qr_enviado`: el servidor ya abrió ese cobro y reenviar la imagen no lo reabre.
  mensajes = [{ tipo: 'imagen', cuerpo: pie, url: cobro.qrUrl, monto: ped.total, referencia: ped.pedidoId }];
}

// El pedido al que apunta la referencia del servidor (`cobro.pedidoRef`), o el del estado si no hay referencia. La referencia se busca SOLO entre los pedidos
// propios de `ses.pedidos` (los del servidor) y solo si el pedido es de ESTE teléfono (`hasOwnProperty`: «constructor» o «__proto__» no son un pedido; otro teléfono tampoco).
// Si la referencia no sirve y el pedido del estado no es ese mismo, no se coteja contra otro pedido: null (se deriva).
function pedidoDeLaReferencia() {
  const cobro = cfg.cobro && typeof cfg.cobro === 'object' ? cfg.cobro : {};
  const ref = String(cobro.pedidoRef || '');
  const guardados = ses.pedidos;
  if (!ref) return en.pedido;
  const propio = Object.prototype.hasOwnProperty.call(guardados, ref) ? guardados[ref] : null;
  if (propio && typeof propio === 'object' && String(propio.from) === String(t.from)) return propio;
  return en.pedido && String(en.pedido.pedidoId) === ref ? en.pedido : null;
}

// El comprobante (o el recordatorio, o el reenvío del QR) de un pedido de PRUEBA con el cobro REAL ya encendido: nunca se coteja ni se rotula como pago.
// Se pasa con una persona CON el código del pedido, un motivo fijo y `comprobante: true` (el restaurante lee qué es: una foto que no se pudo revisar, no
// «una consulta»), y el pedido se SUELTA: ni se dice «sigue esperando el comprobante» ni se pide otra foto (que volvería a derivar): sin callejón.
function derivarPorCambioDeModo(ped) {
  const cod = ped && ped.codigo ? vmLinea(ped.codigo, 20) : '';
  derivar('el modo de cobro cambió: comprobante de un pedido simulado', false, Object.assign({
    comprobante: true,
    motivo: 'comprobante enviado por el cliente (pedido de PRUEBA' + (cod ? ' #' + cod : '') + '); cambió el modo de cobro y no se revisó',
  }, cod ? { codigo: cod } : {}));
  limpiarConfirmado();
}

function aComprobante() {
  const ped = pedidoDeLaReferencia();
  if (!ped || !ped.pedidoId) return derivar('comprobante sin pedido en el flujo');

  // COBRO SIMULADO: la foto es el comprobante de la prueba. NUNCA se coteja en el servidor (no distingue modos: daría «no cuadra» y
  // un cierre de venta con monto) ni se lee con Gemini. Un pedido SIMULADO que ya no espera su comprobante (cancelado o terminado) se trata como una
  // imagen sin pendiente. Un pedido REAL (salió con el cobro real y el modo pasó a simulado) NO entra a esta rama: su foto puede ser un pago, así
  // que sigue el camino del cobro real SIN cotejo (`sin_cotejo`: «no pude revisarlo», aviso de comprobante con la foto al restaurante, que lo revisa
  // en su banco); nunca se rotula «SIMULADO», nunca se descarta como imagen sin pendiente, y el cliente no queda esperando.
  // Un segundo comprobante del mismo pedido (simulado) no repite el
  // aviso ni el cierre (`ya_cotejado`). El cierre es un `registro` de PRUEBA, sin monto.
  if (t.comprobanteSimulado === true && !vmNodo('Cotejar en el servidor') && ped.simulado === true) {
    if (ped.resultado !== 'simulado' && en.paso !== 'esperando_comprobante') return aImagenSinPendiente();
    const resSim = ped.resultado === 'simulado' ? 'ya_cotejado' : 'simulado';
    const baseSim = { codigo: ped.codigo, entrega: ped.modalidad };
    const conA = cbTextoAlCliente(resSim, Object.assign({ avisoSalio: true }, baseSim));
    ruta = 'comprobante:' + resSim;
    if (!conA.aviso) {
      mensajes = [mensajeDeCb(conA)];
      // «Ya tengo el comprobante» no cambia el paso si el cliente ya no esta esperando uno (empezo otro pedido): solo cierra un cobro en espera.
      if (en.paso === 'esperando_comprobante') { limpiarConfirmado(); irA('menu'); }
      return;
    }
    const sinA = cbTextoAlCliente(resSim, Object.assign({ avisoSalio: false }, baseSim));
    pedidoGuardar = Object.assign({}, ped, { resultado: 'simulado', estado: cbEstadoParaAviso('simulado'), diferencias: [], mediaId: '', cierreId: '' });
    aviso = { tipo: 'comprobante', datos: Object.assign(datosDePedido(pedidoGuardar, 'simulado', []), { mediaId: '' }) };
    condicionados = { siSalio: [mensajeDeCb(conA)], siNoSalio: [mensajeDeCb(sinA)] };
    cierre = { tipo: 'registro', referencia: ped.pedidoId,
      detalle: vmRecorte('PRUEBA · cobro SIMULADO (sin dinero) · Pedido #' + ped.codigo + ' (' + (ped.modalidad || '—') + '). Total ' + pdMonto(ped.total, monedaTxt) + '.', 300) };
    mensajes = [];
    limpiarConfirmado();
    irA('menu');
    return;
  }

  // Segunda cerradura (la primera es `comprobanteCruzado` en `Interpretar entrada`): un pedido SIMULADO nunca se coteja ni se avisa como real.
  if (ped.simulado === true) return derivarPorCambioDeModo(ped);

  let resultado = 'sin_cotejo';
  let diferencias = [];
  let cierreId = '';
  if (vmNodo('Cotejar en el servidor')) {
    const c = cbResultado(vmPrimero('Cotejar en el servidor'), String(ped.resultado || ''));
    resultado = c.resultado;
    diferencias = c.diferencias || [];
    cierreId = c.cierreId || '';
  } else {
    const lectura = vmPrimero('Interpretar lectura');
    if (lectura && lectura.legible === false) resultado = 'ilegible';
  }
  const ilegibles = resultado === 'ilegible' ? en.ilegibles + 1 : en.ilegibles;
  const base = { codigo: ped.codigo, diferencia: diferencias, ilegibles: ilegibles, entrega: ped.modalidad, moneda: monedaTxt, resumen: cbResumenCorto(ped.lineas, ped.modalidad, { real: ped.simulado !== true }) };
  const conAviso = cbTextoAlCliente(resultado, Object.assign({ avisoSalio: true }, base));
  ruta = 'comprobante:' + resultado;

  if (!conAviso.aviso) {
    // Primer comprobante ilegible (se pide de nuevo) o uno ya cotejado: sin aviso.
    mensajes = [mensajeDeCb(conAviso)];
    if (resultado === 'ilegible') {
      en.ilegibles = ilegibles;
      en.pedido = en.pedido || ped;
      en.paso = 'esperando_comprobante';
    } else {
      limpiarConfirmado();
      irA('menu');
    }
    return;
  }
  // UN AVISO POR PEDIDO, SALVO QUE CAMBIE EL RESULTADO (decisiones de Andres, 07/11/2026): si el aviso de un comprobante de ESTE pedido ya salió con este MISMO
  // resultado (`comprobanteAvisadoResultado`, que `Armar mensajes` escribe solo con un `wamid` real), no se avisa de nuevo. El comprobante se guardó y se cotejó igual;
  // el cliente recibe UN mensaje que NO dice que se pasó (en este turno no salió ningún aviso), con el botón para escribir al local. Con otro resultado, aviso de actualización.
  if (Number(ped.comprobanteAvisadoMs) > 0 && String(ped.comprobanteAvisadoResultado || '') === resultado) {
    pedidoGuardar = Object.assign({}, ped, { resultado: resultado, estado: cbEstadoParaAviso(resultado), diferencias: diferencias, mediaId: String(t.mediaId || ''), cierreId: cierreId });
    mensajes = [enlace('Gracias por enviarlo. Da el mismo resultado que el comprobante anterior de tu pedido #' + ped.codigo
      + ', que nuestro equipo ya tiene; guárdalo por si te lo pedimos. Si quieres escribirnos, toca el botón.')];
    limpiarConfirmado();
    irA('menu');
    return;
  }
  const sinAviso = cbTextoAlCliente(resultado, Object.assign({ avisoSalio: false }, base));
  pedidoGuardar = Object.assign({}, ped, {
    resultado: resultado, estado: cbEstadoParaAviso(resultado), diferencias: diferencias, mediaId: String(t.mediaId || ''), cierreId: cierreId,
  });
  // La imagen que el filtro tomó por un anuncio y `Decidir turno` no confirmó (07/11/2026): ni se guardó ni se cotejó, y el aviso lo dice así (`sinGuardar`).
  const sinGuardar = d.motivo === 'anuncio_no_confirmado' && !vmNodo('Cotejar en el servidor');
  aviso = { tipo: 'comprobante', datos: Object.assign(datosDePedido(pedidoGuardar, resultado, diferencias), { mediaId: String(t.mediaId || '') }, sinGuardar ? { sinGuardar: true } : {}) };
  condicionados = { siSalio: [mensajeDeCb(conAviso)], siNoSalio: [mensajeDeCb(sinAviso)] };
  mensajes = [];
  limpiarConfirmado();
  irA('menu');
}

// =============================================================================================
// RESERVA
// =============================================================================================
function limitesReserva() {
  // El horario de las RESERVAS (07/11/2026): el propio del negocio si lo tiene (`horarioReservas`), nunca el «abierto/cerrado» de los pedidos. Un dato que no sirve
  // cae al horario de pedidos y queda anotado en `errores` (una vez por turno), para que se vea en el resumen del turno.
  if (rsHorarioDeReservasInvalido(cfg.horarioReservas, cfg.horario) && errores.indexOf('horario_reservas_invalido') < 0) errores.push('horario_reservas_invalido');
  return {
    horario: rsHorarioDeReservas(cfg.horarioReservas, cfg.horario), zonas: lista(cfg.zonasReserva), maxPersonas: cfg.maxPersonasReserva,
    anticipacionMin: cfg.anticipacionReservaMin, maxDias: cfg.maxDiasReserva,
  };
}

// Entrar a la reserva desde otro paso: un carrito en curso queda guardado (sigue en `carrito`; `carritoGuardado` dice cuántos
// productos tiene y el aviso sale UNA vez, en el primer mensaje de la reserva) y el nombre ya dado en el pedido se aprovecha.
function entrarAReserva() {
  if (en.paso.indexOf('reserva') === 0) return;
  const n = en.carrito.reduce((suma, l) => suma + (l && Number.isInteger(l.cantidad) && l.cantidad > 0 ? l.cantidad : 0), 0);
  if (n > 0) {
    en.carritoGuardado = n;
    notas.push('Guardé tu pedido (' + n + (n === 1 ? ' producto' : ' productos')
      + '). Cuando termines la reserva, escribe «carta» para seguir con el pedido.');
  }
  if (en.entrega.nombre && !(en.reserva && en.reserva.nombre)) en.reserva = Object.assign({}, en.reserva || {}, { nombre: en.entrega.nombre });
}

function iniciarReserva() {
  entrarAReserva();
  irA('reserva');
  // Una reserva que ya estaba a medias se retoma donde quedó; si no, se empieza por las preguntas.
  if (en.reserva) return evaluarReserva(en.reserva);
  mensajes = conNotas([texto(rsPreguntaFaltantes(['personas', 'fecha', 'hora', 'nombre'], { zonas: lista(cfg.zonasReserva) }))]);
}

// Valida lo que hay y muestra lo que sigue: el error concreto, lo que falta, o el resumen.
// `reclamo` (solo desde `aExtraerReserva`): el cliente dijo «ya te dije…»; la pregunta por lo que falta cambia (no se repite igual).
function evaluarReserva(reserva, reclamo) {
  const v = rsValidar(reserva || {}, limitesReserva(), t.nombrePerfil, ahora);
  en.reserva = v.reserva;
  en.paso = 'reserva';
  // El nombre se comparte: el de la reserva completa al del pedido (si no tenía).
  if (v.reserva && v.reserva.nombre && !en.entrega.nombre) en.entrega.nombre = delCliente(v.reserva.nombre, 60);
  if (v.error) {
    // Sin horario cargado no se puede tomar ninguna solicitud: se pasa con el local.
    if (v.error.campo === 'horario') return derivar('reservas sin horario cargado');
    mensajes = conNotas([texto(v.error.texto)]);
    return v;
  }
  if (!v.completa) {
    // Con algo ya entendido el mensaje lo MUESTRA («Tengo: … Me falta: …»): repetir «me falta saber…» igual hacia que el cliente repitiera el dato.
    const pregunta = rsPreguntaFaltantes(v.faltan, { zonas: lista(cfg.zonasReserva), reserva: v.reserva, reclamo: reclamo === true });
    if (!pregunta) return derivar('reserva incompleta sin pregunta');
    mensajes = conNotas([texto(pregunta)]);
    return v;
  }
  en.paso = 'reserva_confirmar';
  mensajes = conNotas([{ tipo: 'botones', cuerpo: rsResumen(v.reserva), botones: [
    { id: vmIdDeBoton('r', 'enviar'), title: 'Reservar' },
    { id: vmIdDeBoton('r', 'corregir'), title: 'Corregir' },
  ] }]);
  return v;
}

function aExtraerReserva() {
  const reclamo = rsReclamo(d.texto);
  // Lo pendiente es la hora y el cliente contesta solo una hora («19», «7 pm», «a las 7», «19:30»): la toma el código, sin fiarse de lo que
  // el modelo haya leído de un número suelto (podía tomarlo por personas o dejar la hora vacía, y el cliente la repetía tres veces).
  const suelta = rsHoraSuelta(d.texto, en.reserva, limitesReserva(), ahora);
  if (suelta) {
    entrarAReserva();
    return evaluarReserva(rsFusionar(en.reserva || {}, { hora: suelta }), reclamo);
  }
  const j = vmJsonDeGemini(vmPrimero('Extraer'));
  if (!j) {
    errores.push('extraccion_invalida');
    return derivar('el modelo no devolvió una reserva legible');
  }
  const x = rsValidarExtraccion(j);
  ['zona', 'nombre', 'celebracion', 'requerimiento'].forEach((k) => { x[k] = delCliente(x[k], 200); });
  entrarAReserva();
  evaluarReserva(rsFusionar(en.reserva || {}, x), reclamo);
}

function enviarReserva() {
  // El tiempo pasó desde el resumen: se vuelve a validar antes de avisar.
  const v = rsValidar(en.reserva || {}, limitesReserva(), t.nombrePerfil, ahora);
  if (v.error || !v.completa) return evaluarReserva(en.reserva || {});
  // VARIAS RESERVAS HOY DE ESTE NÚMERO (`topeReservasDia`, tope BLANDO): ya NO se deriva. Se anota igual y el aviso al local lo marca
  // «VARIAS RESERVAS HOY DE ESTE NÚMERO/revisar» (mide reservas del mismo teléfono el día en que se pide, no la ocupación del local).
  // TECHO DURO: con 2 × `topeReservasDia` reservas (con aviso salido) del mismo teléfono en el día, NO se arma aviso (un número no puede gastar el
  // cupo diario de avisos, `topeAvisosDia`, con reservas falsas): texto honesto con «Escribir al local» y SIN decir que se anotó. Falla cerrado.
  if (!rsDentroDelTope(sd, t.from, ahora, 2 * Number(cfg.topeReservasDia))) {
    ruta = 'reserva:tope';
    limpiarReserva();
    irA('menu');
    return (mensajes = [enlace('No pude hacer llegar tu reserva a nuestro equipo en este momento. Escríbenos directamente con el botón para reservar.')]);
  }
  const diaLleno = !rsDentroDelTope(sd, t.from, ahora, Number(cfg.topeReservasDia));
  // C-13: la reserva que viene de la campaña «B» lleva el nombre de la campaña (dato del negocio) en su aviso; sale del estado, nunca de lo que escribe el cliente.
  const nombreCampana = en.campanaOrigen === 'B' ? vmLinea(cfg.campanaReservaNombre, 60) : '';
  // Reserva de mañana (antes de `reservaDesde`): se acepta; el aviso lleva la nota y la confirmación, el texto del negocio (solo si el aviso salió).
  const manana = cfg.reservaDesde ? rsEsDeManana(v.reserva, cfg.reservaDesde) : '';
  const reserva = Object.assign({}, v.reserva, diaLleno ? { diaLleno: true } : {}, nombreCampana ? { marcaOrigen: 'Campaña: ' + nombreCampana } : {}, manana ? { reservaManana: manana } : {});
  // La referencia y el codigo salen del ancla y de los datos de la reserva (no del reloj): un doble toque en «Reservar»
  // da el mismo codigo y la misma referencia de cierre, y el servidor cuenta UN cierre.
  const clave = vmIdEstable('res', t.from, v.reserva, ancla, ahora); // con la reserva SIN la marca `diaLleno`: el código no cambia entre reintentos
  const codigo = clave.codigo;
  const nombre = String(reserva.nombre || '').split(' ')[0];
  aviso = { tipo: 'reserva', datos: {
    from: t.from, nombrePerfil: t.nombrePerfil, telefono: t.from, nombre: reserva.nombre, codigo: codigo, reserva: reserva,
  } };
  // Aviso al local SALIÓ: «Anotamos tu reserva» (nunca «reservamos tu…»: las tres redes lo rechazan; y `AM_PASE` lo atrapa si el aviso NO
  // salió). Sin promesa de contacto. Aviso NO salió: texto honesto con «Escribir al local» (empieza con «No pude»: `AM_NEGADO`).
  const dir = vmLinea(cfg.direccion, 200).replace(/[.\s]+$/, '');
  const confirmacion = '¡Listo, ' + nombre + '! Anotamos tu reserva para ' + rsFraseDeConfirmacion(reserva) + '.' + (dir ? ' Te esperamos en ' + dir + '.' : ' Te esperamos.')
    + (manana && cfg.reservaMananaTexto ? ' ' + cfg.reservaMananaTexto : '');
  // «Ver ubicación» (Google Maps) solo con un enlace VÁLIDO (`vmEnlaceDeMapa`, la regla del servidor); sin él, la misma confirmación en texto, sin botón.
  const mapa = vmEnlaceDeMapa(cfg.direccionMaps);
  condicionados = {
    siSalio: [mapa ? { tipo: 'enlace', mapa: true, cuerpo: confirmacion, botones: [{ id: '', title: 'Ver ubicación' }], url: mapa } : texto(confirmacion)],
    siNoSalio: [enlace('No pude hacer llegar tu reserva a nuestro equipo en este momento. Escríbenos directamente con el botón para reservar.')],
  };
  cierre = { tipo: 'registro', detalle: vmRecorte('Solicitud de reserva #' + codigo + ': ' + rsLineaCompacta(reserva, 'completo'), 300), referencia: clave.id };
  anotarReserva = true;
  mensajes = [];
  ruta = 'reserva:enviada';
  limpiarReserva();
  irA('menu');
}

// =============================================================================================
// CARRITO DEL CATALOGO WEB
// =============================================================================================
// La URL del catalogo, o '' si no sirve. LA MISMA FORMA que `amUrlSegura` de `Armar mensajes` (https, host por segmentos con un dominio de
// primer nivel alfabetico —sin IP, sin `localhost`, SIN puerto—, sin usuario ni `<>"'@` en la ruta, hasta 2.000 caracteres): lo que
// `Armar mensajes` rechazaria cae aca a la carta en texto, y no a la derivacion generica. Tampoco vale un anfitrion de WhatsApp (`wa.me`,
// `whatsapp.com`): el enlace de la carta es la pagina, nunca el chat de alguien. Sin `URL` (en el Code de n8n no existe; el 23/09/2026 un
// `new URL` en un `try/catch` dejo sin enlace a un cliente con un 200 bueno): solo `String`, `RegExp` y `Array`. El host se compara por
// segmentos, nunca por subcadena.
function urlDelCatalogo(v) {
  if (typeof v !== 'string') return '';
  const u = v.trim();
  if (u === '' || u.length > 2000) return '';
  const m = /^https:\/\/([A-Za-z0-9.-]{1,253})([/?#][^\s<>"'@]*)?$/.exec(u);
  if (!m) return '';
  const segmentos = m[1].toLowerCase().split('.');
  if (segmentos.length < 2) return '';
  if (!segmentos.every((s) => /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(s))) return '';
  if (!/^[A-Za-z]{2,63}$/.test(segmentos[segmentos.length - 1])) return '';
  const base = segmentos.slice(-2).join('.');
  if (base === 'wa.me' || base === 'whatsapp.com') return '';
  return u;
}

// El id de una linea del carrito, con la misma forma que el id de `pdCarta` (sin «|» ni espacios, hasta 60 caracteres).
function idDeCarrito(v) {
  return typeof v === 'string' ? v.replace(/[|\s]+/g, '-').slice(0, 60) : '';
}

// La cantidad de una linea: entero de 1 a `PD_MAX_CANTIDAD`; 0 si no es un numero utilizable. SIN `Math.floor` (revision del #1136, 27/11): una
// cantidad fraccionaria (1.5, 2.5, 3.9), un texto («2»), NaN, null o Infinity no es una cantidad valida y la linea no entra («No pude incluir»);
// convertir 1.5 en 1 vendia algo distinto de lo que el cliente pidio. Lo que pasa del maximo se acota (`recortadas`, en `aCarrito`).
function cantidadDeCarrito(v) {
  return typeof v === 'number' && Number.isInteger(v) && v >= 1 ? Math.min(v, PD_MAX_CANTIDAD) : 0;
}

// «Tu nota: …» (la del carrito del catalogo) va en el resumen, justo antes del total. Se aplica a todo resumen del turno, no solo al del
// carrito: la direccion que falta se pide en otro turno y el resumen vuelve a salir con la nota del cliente.
function conNotaDelPedido(lista_) {
  const nota = en.entrega && typeof en.entrega.notaPedido === 'string' ? en.entrega.notaPedido : '';
  if (!nota || !Array.isArray(lista_)) return lista_;
  return lista_.map((m) => (m && m.tipo === 'botones' && String(m.cuerpo).indexOf('\nTotal de la comida:') > 0
    // Con una FUNCION de reemplazo: la nota es texto del cliente y un `$&`, `$'` o `$\`` suyo no se interpreta como patron de reemplazo.
    ? Object.assign({}, m, { cuerpo: String(m.cuerpo).replace('\nTotal de la comida:', () => '\nTu nota: ' + nota + '\nTotal de la comida:') }) : m));
}

// El pedido que volvio de la pagina. EL CODIGO CALCULA: cada linea se busca POR ID en la carta del panel (nunca por el nombre ni por
// el precio que traiga el carrito), la cantidad se acota y el total lo hace `pdTotal`. Lo que no esta en la carta (un area excluida
// como cocteleria, un item dado de baja) no se vende: se nombra en la respuesta. Si el total del servidor difiere, manda el del flujo
// y la diferencia queda en `errores`. Despues sigue el flujo de siempre (`siguientePasoPedido`): el cliente confirma con el boton.
function aCarrito() {
  const c = t.carrito && typeof t.carrito === 'object' ? t.carrito : {};
  if (String(d.motivo || '').indexOf('carrito_') === 0) {
    // Nada que contestar (ventana cerrada, otro comercio, pedidos apagados): sin mensajes, sin aviso y sin tocar el estado.
    errores.push(String(d.motivo));
    ruta = 'nada';
    return;
  }
  // Un carrito nuevo reemplaza el pedido en curso; una reserva a medias sobrevive (`limpiarCarrito` no la toca). El nombre, la
  // dirección y la referencia ya dados se conservan (como en «Cambiar algo»): el carrito no trae el nombre del cliente y, sin
  // esto, un pedido para recoger llegaba a cocina sin nombre.
  const entregaPrevia = en.entrega;
  limpiarCarrito();
  limpiarConfirmado();
  irA('pedido');
  en.entrega = Object.assign(entregaVacia(), { direccion: entregaPrevia.direccion, referencia: entregaPrevia.referencia, nombre: entregaPrevia.nombre });
  if (entregaPrevia.ubicacion) en.entrega.ubicacion = entregaPrevia.ubicacion;
  // Si el carrito trae dirección, se reemplaza el PAR dirección + referencia: la referencia de antes NO se hereda (era de otra dirección); la
  // referencia es opcional y solo la manda la página nueva (`carrito.referencia`).
  // PR-A 05/10: una ubicación enviada por la página SIN texto también reemplaza el par (la dirección vieja del chat NO se hereda: era de otro
  // lugar y el pedido saldría con una dirección que el cliente ya no quiere); con texto y ubicación se guardan las dos. La ubicación se vuelve a
  // validar aquí (la misma regla de `Carga de entrada`): sin ella inválida, se borra la que hubiera.
  const ubic = c.entrega === 'envio' && _pdUbicacion(c.ubicacion) ? _pdCopiaUbicacion(c.ubicacion) : null;
  if (c.entrega === 'envio' && (String(c.direccion || '').trim() || ubic)) {
    en.entrega.direccion = delCliente(c.direccion, 160);
    en.entrega.referencia = textoDeDato(c.referencia, 150);
    if (ubic) en.entrega.ubicacion = ubic;
    else delete en.entrega.ubicacion;
  }

  const carta = cartaDelNegocio();
  const lineas = [];
  const fuera = [];
  const recortadas = [];
  for (const it of (Array.isArray(c.items) ? c.items.slice(0, 50) : [])) {
    const x = it && typeof it === 'object' ? it : {};
    const nombre = delCliente(x.nombre, 80) || 'un producto';
    const id = idDeCarrito(x.id);
    const item = id ? carta.find((i) => String(i.id) === id) : undefined;
    const cantidad = cantidadDeCarrito(x.cantidad);
    if (!item || !cantidad) { fuera.push(nombre); continue; }
    if (x.cantidad > PD_MAX_CANTIDAD) recortadas.push(item.nombre);
    const previa = lineas.find((l) => l.id === item.id);
    if (previa) previa.cantidad = Math.min(PD_MAX_CANTIDAD, previa.cantidad + cantidad);
    else if (lineas.length >= PD_MAX_LINEAS) fuera.push(nombre);
    else {
      lineas.push({ id: item.id, nombre: item.nombre, precio: item.precio, cantidad: cantidad, detalle: '', forma: item.forma,
        piezas: item.piezas, area: item.area, moneda: item.moneda });
    }
  }
  en.carrito = lineas;

  // La entrega que eligio en la pagina, si el local la ofrece; si no, se dice y el flujo pregunta o toma la unica que hay.
  const quiere = c.entrega === 'envio' ? 'delivery' : 'recojo';
  if (modalidades().indexOf(quiere) >= 0) {
    ponerModalidad(quiere);
    if (quiere === 'delivery' && c.direccion) en.entrega.direccion = delCliente(c.direccion, 160);
  } else if (modalidades().length) {
    notas.push(quiere === 'delivery' ? 'Por ahora no hacemos delivery: tu pedido sería para recoger en el local.' : frjFrase(cfg) || 'Por ahora solo hacemos delivery.');
  }
  // La nota del carrito tampoco esquiva las palabras excluidas («con tequila»): no se guarda ni llega al restaurante, y se le dice.
  const nota = delCliente(c.nota, 200);
  const notaExcluida = nota ? pdPalabraExcluida(nota, lista(cfg.palabrasExcluidas)) : '';
  if (nota && !notaExcluida) en.entrega.notaPedido = nota;
  if (notaExcluida) notas.push('No pude incluir tu nota: «' + notaExcluida + '» no está disponible para pedir por WhatsApp.');

  const nombres = (l) => unirY(l.slice(0, 3).map((n) => '«' + n + '»')) + (l.length > 3 ? ' y ' + (l.length - 3) + ' más' : '');
  if (fuera.length) notas.push('No pude incluir ' + nombres(fuera) + ' en tu pedido: no está disponible para pedir por WhatsApp.');
  if (recortadas.length) notas.push('De ' + nombres(recortadas) + ' tomé ' + PD_MAX_CANTIDAD + ', que es el máximo por pedido.');
  const descartados = Math.floor(Number(c.descartados)) || 0;
  if (descartados > 0) {
    notas.push(descartados === 1 ? 'Hay 1 producto del catálogo que no entró en tu pedido. Si quieres agregarlo, escríbeme cuál era.'
      : 'Hay ' + descartados + ' productos del catálogo que no entraron en tu pedido. Si quieres agregarlos, escríbeme cuáles eran.');
  }

  // El total del servidor es solo un control: la comida, sin el costo de envio (que el flujo nunca suma).
  const servidor = Math.round((Number(c.total) || 0) * 100) - Math.round((Number(c.costoEnvio) || 0) * 100);
  const flujo = Math.round(pdTotal(en.carrito) * 100);
  if (flujo !== servidor) errores.push('carrito_total_no_coincide: servidor ' + (servidor / 100) + ', flujo ' + (flujo / 100));

  // UN SOLO REGISTRO POR PEDIDO WEB (decision de Andres, 03/10): el `cat_…` que escribio el checkout es el `pedidoId` del turno, asi el
  // codigo, el cierre, la referencia del cobro y el aviso hablan del MISMO pedido que ve la consola (y es estable: no depende del reloj ni
  // del estado leido). SOLO si el pedido del flujo es EL de la pagina: el id tiene la forma del checkout, el flujo no quito ni acoto
  // nada, el total coincide con el del servidor y no hay costo de envio (el servidor coteja el comprobante contra el total del pedido
  // `cat_…`, con envio incluido; el QR de este flujo es solo la comida). Cualquier otro caso conserva el id propio `ped-…`.
  // Una sola expresión para «es un id del checkout» (la misma que valida `pqrCampos`).
  const esCat = /^cat_[A-Za-z0-9_-]{1,56}$/.test(String(c.pedidoId || ''));
  const motivoSinId = !esCat ? 'id_sin_la_forma_del_checkout'
    : (fuera.length || recortadas.length) ? 'lineas_quitadas_o_acotadas'
      : flujo !== servidor ? 'total_distinto'
        : Math.round((Number(c.costoEnvio) || 0) * 100) !== 0 ? 'con_costo_de_envio' : '';
  // Aunque el pedido siga con id propio, el `cat_…` original se recuerda: el QR lo reportará como reemplazado. EXCEPTO cuando el único
  // motivo es el costo de envío: ahí el carrito es el mismo, el `cat_…` es el registro completo (con nota y `costoEnvio`) y el `wa_…` no los lleva.
  if (esCat && motivoSinId !== 'con_costo_de_envio') en.catOriginal = String(c.pedidoId);
  if (motivoSinId) errores.push('carrito_con_id_propio: ' + motivoSinId);
  else en.pedidoWeb = { id: String(c.pedidoId), huella: huellaDelCarrito() };

  const m = siguientePasoPedido();
  if (m) mensajes = conNotas(m);
}
