// ARMAR MENSAJES (Venta mínima v0): segunda etapa de envío (DD6). Todo lo que sale AL CLIENTE
// se arma acá, con código, y sale un ítem por mensaje:
// {para, payload, texto, respaldo, tipoReporte, evento, referencia, monto, reportar, ...}.
// También es el ÚNICO lugar donde se ARMA el estado por teléfono y sus pedidos guardados (PR-4a): NO envía ni escribe, pide el compromiso del bloque al servidor ANTES
// de enviar (`Comprometer turno`) y `Soltar mensajes` decide qué sale con lo que contestó. PR-4b: los CUPOS de aviso los cuenta el servidor (`Consumir cupos`); aquí quedan las marcas
// locales SOLO si ese consumo falló y el aviso salió igual (fail-open), y las reservas del día viajan en el bloque del teléfono.
//
// LO QUE NUNCA HACE:
//   - decir «pasé tu pedido al restaurante» o «tu solicitud llegó al restaurante» si Meta no
//     devolvió un `wamid` para al menos una plantilla o un detalle (`Enviar aviso` o `Aviso de
//     respaldo`; la imagen del comprobante no cuenta): elige
//     `condicionados.siSalio` o `siNoSalio` por ese hecho, y una frase de pase en un mensaje normal
//     sin aviso salido se reemplaza por la derivación genérica;
//   - dejar salir un texto, un título de botón o un detalle con una palabra de `VM_PROHIBIDAS`
//     («validado», «pagado», «recibimos tu pago», «ya lo preparan»…): se usa el texto de derivación
//     y se anota en `errores`;
//   - mandar un QR sin enlace https (solo con dominio con nombre: sin IP, sin `@` y sin puerto), sin monto, o con
//     un monto distinto del total del pedido que calculó el código (el del plan, o el del estado al reenviarlo): en ese
//     caso no se guarda `esperando_comprobante`. El evento `qr_enviado` solo lo lleva el QR que el plan pidió como evento:
//     «Reenviar QR» lleva monto y referencia, pero NO el evento (no reabre el cobro); el QR simulado sin rótulo en el pie
//     («simulado» y «no cobra»), o el real con un rótulo de prueba, tampoco sale (los dos modos son excluyentes);
//   - ofrecer algo distinto de pasar con el restaurante (el botón que abre su chat): la URL del botón vale SOLO si es
//     `https://wa.me/<dígitos>` y los dígitos son el número de recepción de la configuración; si no, se arma de ahí;
//   - bloquear un mensaje por el texto de un TERCERO: la dirección, la referencia, las notas y el nombre llegan ya
//     saneados por `Plan del turno` (las palabras prohibidas en «…»); esta red queda para el texto fijo y el compuesto.
//
// ESTADO QUE ARMA (solo este nodo): el estado por teléfono, sus pedidos guardados (72 h) y las reservas del día (`reservas: {dia, n}`) en UN bloque `{v, estado, pedidos, reservas}` para el servidor, recortado por BYTES
// (tope 15.000: primero salen los pedidos más antiguos, nunca el que espera el comprobante). Si no hay sesión o el bloque no cabe, sale el genérico con botón (reemplaza la respuesta). LO QUE SIGUE EN `staticData` (PR-4b):
// SOLO el tope local de caída: cuando `Consumir cupos` falló (el servidor no contestó) y el aviso SALIÓ igual, se cuenta aquí (`transferencias`, `avisosPedido`, `av.dia`), que `Armar avisos` lee; con el servidor sano no se escribe nada local.
// `asentar`: si el consumo del servidor fue ok y NINGÚN aviso fue aceptado por Meta, el cupo se devuelve (`Confirmar envío` lo manda); si algún aviso salió, el cupo queda consumido.
//
// BOTÓN «MENÚ» (03/10): todo mensaje interactivo con botones de respuesta que tenga lugar (menos de tres) sale con `m|menu`
// como último botón (salvo el propio menú: `sinMenu`), para que el cliente siempre pueda volver al inicio; el mensaje con botón de enlace (uno solo) lleva al
// final «Para volver al inicio, escribe «menú».». Solo en la conversación (`Plan del turno`): el aviso fijo
// de «Uso extendido» y el de «Comercio no operativo» no llegan a `Decidir turno`, así que no ofrecen «menú». No agrega mensajes.
// `nivelEmojis` (la voz del negocio): `ninguno` quita los emojis de todo texto al cliente, `pocos` deja a lo sumo uno por
// mensaje (el primero) y `muchos` no toca nada.
//
// MENSAJES QUE AGREGA: ninguno por sí mismo. (Un resumen de pedido de más de 1.024 caracteres lo parte `Plan del turno`
// en un texto y un mensaje corto con el total: es el único caso en el flujo que agrega un mensaje.)
//
// MODO PRUEBA: los mensajes al cliente van a `telefonoDePrueba`, sin prefijo y sin reportar.
const AM_PLAN = vmPrimero('Plan del turno') || vmPrimero('Uso extendido') || vmPrimero('Comercio no operativo') || vmPrimero('Sin estado') || {};
const AM_CFG = vmCfg();
// ¿Es la conversación (`Plan del turno`)? El aviso fijo de «Uso extendido» y el de «Comercio no operativo» no pasan por
// `Decidir turno`: ahí escribir «menú» no hace nada y no se ofrece (solo se ofrece lo que se cumple).
const AM_CONVERSA = !!vmPrimero('Plan del turno');
const AM_T = vmPrimero('Interpretar entrada') || {};
const AM_AHORA = Number(AM_T.ahoraMs) || Date.now();
const AM_FROM = String(AM_T.from || '');
const AM_FROM_DIG = vmDigitos(AM_FROM);
const AM_NEGOCIO = String(AM_CFG.nombreNegocio || 'el negocio');
const AM_PRUEBA = AM_CFG.modoPrueba === true;
const AM_TEL_PRUEBA = String(AM_CFG.telefonoDePrueba || '');
// El número que envía: en modo prueba, SIEMPRE el de la configuración (el `phone_number_id` del cuerpo de la prueba se ignora).
const AM_NUMERO_ID = AM_PRUEBA ? String(AM_CFG.phoneNumberIdEsperado || '') : (AM_T.phoneNumberId || AM_CFG.phoneNumberId || AM_CFG.phoneNumberIdEsperado || '');
const AM_REC = vmDigitos(AM_CFG.numeroRecepcion);
const AM_REC_OK = AM_REC.length >= 8 && AM_REC.length <= 15 && AM_REC !== AM_FROM_DIG;
const AM_GEN_CUERPO = AM_CONVERSA
  ? 'Disculpa, eso no lo puedo resolver por aquí 🙏. Toca «Escribir al local» y lo ves directamente con nuestro equipo. '
    + 'Para volver al inicio, escribe «inicio».'
  : 'Eso lo ve directamente nuestro equipo. Toca el botón para escribirnos.';
const AM_SEGUIR = 'Para volver al inicio, escribe «inicio».';
const AM_GEN_BOTON = 'Escribir al local';
const AM_HORA_MS = 60 * 60 * 1000;
const AM_MAX_MARCAS = 500; // teléfonos con marcas de aviso por hora
const AM_sd = vmSd();

const AM_avisosArmados = vmTodos('Armar avisos');
const AM_errores = (AM_avisosArmados[0] && Array.isArray(AM_avisosArmados[0].errores)
  ? AM_avisosArmados[0].errores : (Array.isArray(AM_PLAN.errores) ? AM_PLAN.errores : [])).slice();

// ----------------------------------------------------------------- ¿salió el aviso? (por hecho)
// Solo cuenta un `messages[0].id` en la respuesta de Meta: un error, una respuesta vacía o un nodo
// que no corrió no cuentan. Y solo el de una PLANTILLA o un DETALLE: la imagen del comprobante tiene su
// propio `wamid` pero no es «el aviso» (si Meta la rechaza, falla ese ítem y nada más). El orden de
// `Enviar aviso` es el de los avisos armados que pasaron el IF.
// Un `wamid.SIMULADO-n` (el de `Simular aviso`) cuenta SOLO en modo prueba: fuera de él no es un aviso salido, venga del
// nodo que venga (L2: en producción ese nodo ni siquiera existe, y esta es la segunda cerradura).
function amWamid(j) {
  const m = j && j.messages;
  const id = Array.isArray(m) && m[0] && typeof m[0].id === 'string' && m[0].id ? m[0].id : '';
  return !AM_PRUEBA && /^wamid\.SIMULADO-/.test(id) ? '' : id;
}
const amEsImagen = (a) => !!a && (a.clase === 'imagen' || (a.clase === undefined && a.payload && a.payload.type === 'image'));
const AM_armados = AM_avisosArmados.filter((i) => i && i.sinAviso !== true && i.payload);
const AM_enviados = vmTodos('Enviar aviso').concat(AM_PRUEBA ? vmTodos('Simular aviso') : []); // el wamid simulado cuenta solo en modo prueba
const AM_respaldos = vmTodos('Aviso de respaldo');
const AM_wamids = AM_enviados.map(amWamid).concat(AM_respaldos.map(amWamid)).filter(Boolean);
const AM_tiposSalidos = []; // tipo de aviso de cada plantilla o detalle que salió
let AM_avisoSalio = false;
if (AM_wamids.length) {
  if (AM_enviados.length === AM_armados.length) {
    AM_enviados.forEach((j, i) => {
      if (amWamid(j) && !amEsImagen(AM_armados[i])) { AM_avisoSalio = true; AM_tiposSalidos.push(AM_armados[i].tipoAviso); }
    });
    if (AM_respaldos.some((j) => amWamid(j))) {
      // un respaldo es un texto: cubre a los avisos cuyo envío cayó
      AM_avisoSalio = true;
      AM_enviados.forEach((j, i) => { if (!amWamid(j) && !amEsImagen(AM_armados[i])) AM_tiposSalidos.push(AM_armados[i].tipoAviso); });
    }
  } else {
    // Sin poder emparejar: salió solo si hay más `wamid` que imágenes armadas (alguno no es imagen).
    AM_avisoSalio = AM_wamids.length > AM_armados.filter(amEsImagen).length;
    if (AM_avisoSalio) AM_armados.filter((a) => !amEsImagen(a)).forEach((a) => AM_tiposSalidos.push(a.tipoAviso));
  }
}
// AVISO YA ENVIADO por un turno anterior cuyo compromiso falló (`Armar avisos` lo omitió): el local YA tiene ese pedido, así que el cliente lee la frase de «pasé tu pedido».
const AM_yaAvisado = AM_avisosArmados[0] && Array.isArray(AM_avisosArmados[0].yaAvisado) ? AM_avisosArmados[0].yaAvisado : [];
const AM_AVISO_SALIO = AM_avisoSalio || (AM_yaAvisado.length > 0 && AM_armados.length === 0);

// LA RESERVA EXIGE EL AVISO DEL ROL `completo` (el único que lleva el teléfono del cliente). Con dos roles (`completo` con la plantilla
// `solicitud_reserva`, `cocina` sin teléfono), que salga solo el de cocina NO alcanza: el local no podría escribirle al cliente y este leería
// «Anotamos tu reserva». Se sabe por el HECHO: el id de Meta del ítem armado con `rol === 'completo'` (emparejado por índice con `Enviar aviso`)
// o el del respaldo de ese ítem. Sin poder emparejar, no se da por salido (falla cerrado: rige el texto honesto con «Escribir al local»).
const AM_ES_RESERVA = (AM_PLAN.aviso && AM_PLAN.aviso.tipo === 'reserva') || AM_armados.some((a) => a.tipoAviso === 'reserva');
let AM_completoSalio = false;
if (AM_wamids.length && AM_enviados.length === AM_armados.length) {
  const caidos = [];
  AM_enviados.forEach((j, i) => {
    if (amEsImagen(AM_armados[i])) return;
    if (amWamid(j)) { if (AM_armados[i].rol === 'completo') AM_completoSalio = true; } else if (AM_armados[i].respaldo) caidos.push(i);
  });
  if (AM_respaldos.length === caidos.length) {
    caidos.forEach((i, k) => { if (amWamid(AM_respaldos[k]) && AM_armados[i].rol === 'completo') AM_completoSalio = true; });
  }
}
// Lo que el cliente puede leer como «ya pasó»: el aviso salió; y, en una reserva, el del local completo.
const AM_PASO = AM_ES_RESERVA ? (AM_AVISO_SALIO && AM_completoSalio) : AM_AVISO_SALIO;

// ----------------------------------------------------------------- los cupos de aviso (PR-4b)
// `ok`: cuenta el servidor y no se escribe nada local; `negado`: ningún aviso salió (el cliente lee la frase honesta con «Escribir al local»); `falla`: fail-open, el aviso salió igual y se cuenta
// aquí (tope LOCAL DE CAÍDA); `sin_consumo`: no hubo avisos que pedir. El aviso del genérico (falla del compromiso) conserva su marca local de hora.
const AM_CUPOS = vmResultadoCupos();
const AM_CUPOS_PEDIDO = AM_avisosArmados[0] && AM_avisosArmados[0].cupos && typeof AM_avisosArmados[0].cupos === 'object' ? AM_avisosArmados[0].cupos : null;
if (AM_CUPOS.estado === 'negado') AM_errores.push('cupo_negado: ' + AM_CUPOS.clave + ': ' + AM_CUPOS.motivo + ' (no se mandó ningún aviso)');
else if (AM_CUPOS.estado === 'falla') AM_errores.push('cupos_sin_servidor: el aviso salió igual y se cuenta con el tope local de caída');
const AM_SERVIDOR_CUENTA = AM_CUPOS.estado === 'ok';
// Devolver el cupo: el servidor lo concedió y NINGÚN aviso fue aceptado por Meta (con `wamid`). `Confirmar envío` lo manda al final; un 5xx del `asentar` deja el cupo consumido (lado conservador).
const AM_asentar = AM_SERVIDOR_CUENTA && AM_wamids.length === 0 && AM_CUPOS_PEDIDO && AM_CUPOS_PEDIDO.asentar ? AM_CUPOS_PEDIDO.asentar : null;

// ----------------------------------------------------------------- red de palabras
function amSeguro(x) {
  const s = String(x === undefined || x === null ? '' : x);
  if (!s) return true;
  return vmTextoSeguro(s) === true && !VM_PROHIBIDAS.test(vmNorm(s));
}
// Una frase que afirma que el pedido o la solicitud se pasó al restaurante.
const AM_PASE = /\bya (lo |la )?pase\b|\b(lo|la) pase al restaurante|\bpase tu (pedido|solicitud|comprobante)|\bpase el pedido|llego al restaurante|llegaron al restaurante|\bhice llegar tu|\banot(amos|e)\s+(tu|su)\s+reserv|reserv\w*\s+(ya\s+)?(esta|quedo|queda)\s+anotad|\breserva anotada\b|llego a nuestro equipo|llegaron a nuestro equipo/;
const AM_NEGADO = /\bno (pude|pase|he pasado|logre)\b/;
function amAfirmaPase(texto) {
  const n = vmNorm(texto);
  return AM_PASE.test(n) && !AM_NEGADO.test(n);
}

// ----------------------------------------------------------------- constructores de payload
const amBase = (tipo) => ({ messaging_product: 'whatsapp', recipient_type: 'individual', to: '', type: tipo });
const amTexto = (cuerpo) => Object.assign(amBase('text'), { text: { preview_url: true, body: vmRecorte(cuerpo, 4000) } });
const amBotones = (cuerpo, botones) => Object.assign(amBase('interactive'), { interactive: {
  type: 'button', body: { text: vmRecorte(cuerpo, 1024) },
  action: { buttons: botones.map((b) => ({ type: 'reply', reply: { id: b.id, title: vmRecorte(b.title, 20) } })) },
} });
const amCta = (cuerpo, texto, url) => Object.assign(amBase('interactive'), { interactive: {
  type: 'cta_url', body: { text: vmRecorte(cuerpo, 1024) },
  action: { name: 'cta_url', parameters: { display_text: vmRecorte(texto, 20), url: url } },
} });
// La lista interactiva del catálogo (estándar 2.3): hasta 10 filas, título de fila 24, descripción 72, botón 20, ids de fila `^[a-z0-9:_-]{1,200}$`.
const amLista = (cuerpo, boton, titulo, filas) => Object.assign(amBase('interactive'), { interactive: {
  type: 'list', body: { text: vmRecorte(cuerpo, 1024) },
  action: { button: vmRecorte(boton, 20), sections: [{ title: vmRecorte(titulo, 24), rows: filas.map((f) => ({ id: f.id, title: vmRecorte(f.title, 24), description: vmRecorte(f.description, 72) })) }] },
} });
const amImagen = (link, caption) => Object.assign(amBase('image'), { image: { link: link, caption: vmRecorte(caption, 1024) } });
function amUrlWa(saludo) {
  const s = amSeguro(saludo) ? saludo : 'Hola, escribo desde el asistente virtual.';
  return 'https://wa.me/' + AM_REC + '?text=' + encodeURIComponent(s);
}
// Sin botón no se nombra el botón: se quita la oración que lo menciona, o que nombra «Escribir al local» (o, si trae «:», solo
// lo que sigue).
function amSinBoton(cuerpo) {
  const salida = [];
  for (const o of String(cuerpo).split(/(?<=[.!?])\s+/)) {
    if (!/bot[oó]n|escribir al local/i.test(o)) { salida.push(o); continue; }
    const i = o.indexOf(':');
    if (i > 0) salida.push(o.slice(0, i).trimEnd() + '.');
  }
  // Si de la frase queda solo un saludo («¡Claro! 🙂»; sin contar la cola de «menú»), no es una respuesta: se completa con lo que sí es cierto.
  const cuerpoSolo = salida.filter((o) => o !== AM_SEGUIR);
  const letras = cuerpoSolo.join(' ').replace(/[^\p{L}]/gu, '').length;
  if (!cuerpoSolo.length || letras < 12) return cuerpoSolo.concat(['Eso lo ve directamente nuestro equipo.']).concat(salida.filter((o) => o === AM_SEGUIR)).join(' ').trim();
  return salida.join(' ').trim();
}
// El botón que abre el chat del restaurante. La URL del plan se acepta si es https y no es el chat del
// propio cliente; si no, sale del número de recepción; sin número válido, texto sin la frase del botón.
// Emojis: `ninguno` los quita (con el espacio que los precede) y `pocos` deja el primero de cada mensaje.
const AM_EMOJI = '\\p{Extended_Pictographic}(?:\\uFE0F|\\p{Emoji_Modifier}|\\u200D\\p{Extended_Pictographic}\\uFE0F?)*';
function amEmojis(texto) {
  const nivel = String(AM_CFG.nivelEmojis || 'pocos');
  if (nivel === 'muchos') return texto;
  let vistos = 0;
  return texto.replace(new RegExp('[ \\t]*(' + AM_EMOJI + ')', 'gu'), (m) => (nivel !== 'ninguno' && ++vistos === 1 ? m : '')).replace(/^[ \t]+/, '');
}
// Un solo botón (el de enlace): el camino de vuelta al menú va escrito, solo en la conversación y sin repetirlo.
function amConSeguir(cuerpo) {
  return !AM_CONVERSA || cuerpo.indexOf(AM_SEGUIR) >= 0 ? cuerpo : cuerpo + (cuerpo.indexOf('\n\n') >= 0 ? '\n\n' : ' ') + AM_SEGUIR;
}
// `sinMenu`: el mensaje no manda a «menú» (con un comprobante en espera el menú no está disponible).
function amEnlace(cuerpoCrudo, boton, urlDelPlan, tipoReporte, sinMenu) {
  const cuerpo = sinMenu === true ? cuerpoCrudo : amConSeguir(cuerpoCrudo);
  // La URL del plan vale SOLO si es `https://wa.me/<8 a 15 dígitos>` (con `?text=` opcional) y esos dígitos son EXACTAMENTE
  // el número de recepción de la configuración (que no es el del propio cliente). Cualquier otra cosa se descarta.
  let url = String(urlDelPlan || '').trim();
  const wa = /^https:\/\/wa\.me\/(\d{8,15})(?:\?text=[A-Za-z0-9%._~!*'()-]*)?$/.exec(url);
  if (!wa || !AM_REC_OK || wa[1] !== AM_REC) url = '';
  if (!url && AM_REC_OK) url = amUrlWa('Hola, escribo desde el asistente de ' + AM_NEGOCIO + '.');
  const titulo = amSeguro(boton) && String(boton || '').trim() ? String(boton).trim() : AM_GEN_BOTON;
  if (!url) {
    const solo = amSinBoton(cuerpo);
    return { payload: amTexto(solo), texto: solo, respaldo: solo, tipoReporte: 'text' };
  }
  return { payload: amCta(cuerpo, titulo, url), texto: cuerpo, respaldo: vmRecorte(cuerpo + '\n\nEscríbenos aquí: ' + url, 4000), tipoReporte: tipoReporte || 'interactive' };
}
function amGenerico(motivo) {
  AM_errores.push(motivo);
  // El mensaje genérico también respeta `nivelEmojis` (con `ninguno` no sale el 🙂).
  return amEnlace(amVozComun(amEmojis(AM_GEN_CUERPO).trim(), 1024, 0), AM_GEN_BOTON, '', 'interactive');
}

// ----------------------------------------------------------------- un mensaje del plan
let AM_qrRechazado = false;
// Defensa en profundidad (la guarda real es `construir.mjs`, que fija la etiqueta exacta): el QR SIMULADO solo sale si su imagen es el QR de
// demostración rotulado del repositorio (anfitrión, repositorio y ruta). Un enlace distinto, aunque sea https, no sale con la marca «SIMULADO».
const AM_QR_SIMULADO = /^https:\/\/raw\.githubusercontent\.com\/segurolotengopy\/NovuChat\/v\d+\.\d+\.\d+\/Demo-Recursos\/qr-demo\.png$/;
// La URL del QR: solo https, con un dominio con nombre (nada de IP ni de «localhost»), sin usuario (`@`) ni puerto.
function amUrlSegura(u) {
  const s = String(u === undefined || u === null ? '' : u).trim();
  return s.length <= 2000 && /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?(?:[/?#][^\s<>"'@]*)?$/i.test(s);
}
// El titular de la cuenta real es un dato del comercio («Pruebas SRL», «Demostraciones del Sur»): no es un rótulo y no debe trabar su QR.
function sinTitular(cuerpoN, titular) {
  const t = vmNorm(titular);
  return t ? cuerpoN.split(t).join(' ') : cuerpoN;
}
function amQr(m, cuerpo) {
  // El pedido contra el que se compara el monto: el del plan (el turno que creó el QR) o, al reenviarlo, el del estado
  // nuevo (el que quedó esperando el comprobante). Nunca el que diga el propio mensaje.
  const estado = AM_PLAN.estadoNuevo && typeof AM_PLAN.estadoNuevo === 'object' ? AM_PLAN.estadoNuevo : {};
  const ped = AM_PLAN.pedido && typeof AM_PLAN.pedido === 'object' ? AM_PLAN.pedido
    : (estado.pedido && typeof estado.pedido === 'object' ? estado.pedido : {});
  const cobro = AM_CFG.cobro && typeof AM_CFG.cobro === 'object' ? AM_CFG.cobro : {};
  const link = String(cobro.qrUrl || '').trim();
  const monto = Number(m.monto);
  const total = Number(ped.total);
  const pedidoId = String(ped.pedidoId || '');
  const simulado = cobro.modo === 'simulado';
  const cuerpoN = vmNorm(cuerpo);
  let motivo = '';
  if (cobro.activo === true && simulado) motivo = 'cobro_en_dos_modos';
  else if (cobro.activo !== true && !simulado) motivo = 'cobro_no_activo';
  else if (!amUrlSegura(link)) motivo = 'qr_sin_https';
  else if (!(monto > 0) || !isFinite(monto)) motivo = 'qr_sin_monto';
  else if (!(total > 0) || Math.round(monto * 100) !== Math.round(total * 100)) motivo = 'qr_monto_distinto_del_total';
  else if (!pedidoId) motivo = 'qr_sin_pedido';
  else if (m.referencia && String(m.referencia) !== pedidoId) motivo = 'qr_referencia_distinta';
  else if (simulado && !AM_QR_SIMULADO.test(link)) motivo = 'qr_simulado_imagen_no_permitida';
  else if (simulado && !(/simulad/.test(cuerpoN) && /no cobra/.test(cuerpoN))) motivo = 'qr_simulado_sin_rotulo';
  else if (!simulado && /simulad|simulacr|demostracion|prueba/.test(sinTitular(cuerpoN, cobro.titular))) motivo = 'qr_real_con_rotulo_simulado';
  if (motivo) {
    AM_qrRechazado = true;
    return amGenerico('qr_rechazado: ' + motivo);
  }
  const salida = {
    payload: amImagen(link, cuerpo), texto: cuerpo, respaldo: vmRecorte(cuerpo + '\n\nAbre el QR aquí: ' + link, 4000),
    tipoReporte: 'image', referencia: pedidoId, monto: Math.round(total * 100) / 100,
  };
  // El evento `qr_enviado` (abre el cobro en el servidor) solo lo lleva el QR que el plan pidió como evento: «Reenviar QR»
  // lleva monto y referencia pero NO el evento, porque el servidor ya abrió ese cobro.
  if (m.evento === 'qr_enviado') {
    salida.evento = 'qr_enviado';
    // Para que el servidor cree el pedido wa_: solo identificadores, cantidades y detalle (se vuelven a sanear aquí; sin precios ni NIT).
    const pqr = pqrCampos(pedidoId, m.lineas, m.entrega, simulado, m.reemplaza);
    if (pqr.lineas) { salida.lineas = pqr.lineas; salida.entrega = pqr.entrega; if (pqr.reemplaza) salida.reemplaza = pqr.reemplaza; }
  }
  return salida;
}
// LA VOZ COMÚN (core, 16/11/2026): todo texto que sale al cliente se arma ACÁ con (1) la identidad «asistente virtual con IA» (`ctConIA`) y (2) los PÁRRAFOS separados (`ctParrafos`: una línea en blanco entre dos
// oraciones, la pregunta final sola). Los dos solo agregan caracteres: si el resultado pasa del tope de WhatsApp del mensaje (botones y enlace 1.024, texto 4.000; `reserva` deja lugar al pie `AM_SEGUIR` que
// `amConSeguir` agrega después) se deja el texto sin párrafos, y si ni la identidad cabe, el texto tal cual: NUNCA se recorta lo que importa (el total del pedido, el botón). No agrega ni quita mensajes.
function amVozComun(texto, tope, reserva) {
  const limite = tope - reserva;
  const conIa = ctConIA(texto);
  const conParrafos = ctParrafos(conIa);
  if (conParrafos.length <= limite) return conParrafos;
  return conIa.length <= limite ? conIa : texto;
}
function amArmarUno(m) {
  if (!m || typeof m !== 'object') return null;
  const tipo = String(m.tipo || 'texto');
  const amCrudo = amEmojis(String(m.cuerpo === undefined || m.cuerpo === null ? '' : m.cuerpo).trim()).trim();
  const amPie = (tipo === 'enlace' || tipo === 'ubicacion') && AM_CONVERSA ? AM_SEGUIR.length + 2 : 0; // lugar para el pie que `amConSeguir` agrega después
  const cuerpo = amVozComun(amCrudo, tipo === 'texto' ? 4000 : 1024, amPie);
  if (!cuerpo) { AM_errores.push('mensaje_sin_cuerpo: ' + tipo); return null; }
  if (!amSeguro(cuerpo)) return amGenerico('texto_reemplazado_por_palabra_prohibida');
  if (!AM_PASO && amAfirmaPase(cuerpo)) return amGenerico('pase_afirmado_sin_aviso_salido');
  const extra = {};
  if (typeof m.evento === 'string' && m.evento && m.evento !== 'qr_enviado') {
    extra.evento = m.evento;
    if (m.referencia) extra.referencia = String(m.referencia);
    if (Number.isFinite(Number(m.monto)) && m.monto !== null && m.monto !== '') extra.monto = Number(m.monto);
  }
  if (tipo === 'imagen') return amQr(m, cuerpo);
  // El pedido de ubicación (PR-A 05/10): el botón nativo «Enviar ubicación» de WhatsApp. El texto se pide escrito O con el botón; si no cabe en
  // 1.024 caracteres (las notas del turno lo empujan) o el envío falla, sale en texto con la versión SIN botón (`cuerpoSinBoton`): nunca se
  // nombra un botón que no se ve. Las dos versiones pasan por la red de palabras. Es UN mensaje, el mismo que ya salía como texto.
  if (tipo === 'ubicacion') {
    const sinBoton = amVozComun(amEmojis(String(m.cuerpoSinBoton === undefined || m.cuerpoSinBoton === null ? '' : m.cuerpoSinBoton).trim()).trim(), 4000, amPie);
    if (!sinBoton) { AM_errores.push('mensaje_sin_cuerpo: ubicacion_sin_version_sin_boton'); return null; }
    if (!amSeguro(sinBoton)) return amGenerico('texto_reemplazado_por_palabra_prohibida');
    if (!AM_PASO && amAfirmaPase(sinBoton)) return amGenerico('pase_afirmado_sin_aviso_salido');
    const textoSinBoton = amConSeguir(sinBoton);
    const conBoton = amConSeguir(cuerpo);
    if (conBoton.length > 1024) return Object.assign({ payload: amTexto(textoSinBoton), texto: textoSinBoton, respaldo: textoSinBoton, tipoReporte: 'text' }, extra);
    return Object.assign({ payload: Object.assign(amBase('interactive'), { interactive: {
      type: 'location_request_message', body: { text: conBoton }, action: { name: 'send_location' },
    } }), texto: conBoton, respaldo: textoSinBoton, tipoReporte: 'interactive' }, extra);
  }
  // El enlace a la carta (página del catálogo): el botón abre ESA dirección, no el chat del local. Vale solo con una URL segura
  // (https, dominio con nombre, sin usuario ni puerto); sin ella no se promete una carta que el cliente no puede abrir: se pasa con el local.
  if (tipo === 'enlace' && m.catalogo === true) {
    const url = String(m.url === undefined || m.url === null ? '' : m.url).trim();
    if (!amUrlSegura(url)) return amGenerico('catalogo_sin_enlace_seguro');
    const pedido = m.boton || (Array.isArray(m.botones) && m.botones[0] ? (m.botones[0].title || m.botones[0].titulo) : '');
    const titulo = amSeguro(pedido) && String(pedido || '').trim() ? String(pedido).trim() : 'Ver la carta';
    // `sinMenu`: el botón que va aparte tras el saludo no lleva la frase de «inicio» (el saludo anterior ya tiene sus botones).
    const cuerpoCta = m.sinMenu === true ? cuerpo : amConSeguir(cuerpo);
    return Object.assign({
      payload: amCta(cuerpoCta, titulo, url), texto: cuerpoCta, respaldo: vmRecorte(cuerpoCta + '\n\nVer la carta: ' + url, 4000), tipoReporte: 'interactive',
    }, extra);
  }
  // El mapa del local («Ver ubicación»): el botón abre ESA dirección de Google Maps, nunca el chat. Vale solo si la URL pasa la regla del
  // servidor (`vmEnlaceDeMapa`) Y es la de la configuración; si no, el MISMO texto sin botón (no se promete un mapa que no se puede abrir).
  // La lista del catálogo (`icMensajeLista`, pieza común): el plan manda las filas y aquí se vuelven a validar y a armar. Cada fila: id con la forma permitida y texto sin palabras prohibidas; sin ninguna fila válida, solo el texto.
  // El respaldo (el mismo contenido en viñetas, para quien no ve listas o si Meta rechaza el interactivo) pasa por la misma red de palabras.
  if (tipo === 'lista') {
    const filas = (Array.isArray(m.filas) ? m.filas : []).slice(0, 10).map((f) => ({
      id: String((f && f.id) || ''), title: String((f && f.title) || '').trim(), description: String((f && f.description) || '').trim(),
    })).filter((f) => /^[a-z0-9:_-]{1,200}$/.test(f.id) && f.title && amSeguro(f.title) && amSeguro(f.description));
    const respaldoCrudo = vmRecorte(amEmojis(String(m.respaldo === undefined || m.respaldo === null ? '' : m.respaldo).trim()), 4000);
    const respaldo = respaldoCrudo && amSeguro(respaldoCrudo) ? respaldoCrudo : cuerpo;
    if (!filas.length) return Object.assign({ payload: amTexto(respaldo), texto: cuerpo, respaldo: respaldo, tipoReporte: 'text' }, extra);
    const boton = amSeguro(m.boton) && String(m.boton || '').trim() ? String(m.boton).trim() : 'Ver opciones';
    const titulo = amSeguro(m.titulo) && String(m.titulo || '').trim() ? String(m.titulo).trim() : 'Opciones';
    return Object.assign({ payload: amLista(cuerpo, boton, titulo, filas), texto: cuerpo, respaldo: respaldo, tipoReporte: 'interactive' }, extra);
  }
  if (tipo === 'enlace' && m.mapa === true) {
    const url = vmEnlaceDeMapa(m.url);
    if (!url || url !== vmEnlaceDeMapa(AM_CFG.direccionMaps)) {
      AM_errores.push('mapa_sin_enlace_valido');
      return Object.assign({ payload: amTexto(cuerpo), texto: cuerpo, respaldo: cuerpo, tipoReporte: 'text' }, extra);
    }
    return Object.assign({
      payload: amCta(cuerpo, 'Ver ubicación', url), texto: cuerpo, respaldo: vmRecorte(cuerpo + '\n\nVer ubicación: ' + url, 4000), tipoReporte: 'interactive',
    }, extra);
  }
  if (tipo === 'enlace') {
    const boton = m.boton || (Array.isArray(m.botones) && m.botones[0] ? (m.botones[0].title || m.botones[0].titulo) : '');
    return Object.assign(amEnlace(cuerpo, boton, m.url, 'interactive', m.sinMenu === true), extra);
  }
  if (tipo === 'botones') {
    const bs = (Array.isArray(m.botones) ? m.botones : []).map((b) => ({
      id: String((b && b.id) || ''), title: String((b && (b.title || b.titulo)) || '').trim(),
    })).filter((b) => b.id && b.id.length <= 256 && b.title).slice(0, 3);
    if (bs.some((b) => !amSeguro(b.title))) return amGenerico('boton_reemplazado_por_palabra_prohibida');
    const idMenu = vmIdDeBoton('m', 'menu');
    if (AM_CONVERSA && m.sinMenu !== true && bs.length && bs.length < 3 && idMenu && !bs.some((b) => b.id === idMenu)) bs.push({ id: idMenu, title: 'Volver a inicio' });
    if (bs.length) {
      return Object.assign({ payload: amBotones(cuerpo, bs), texto: cuerpo,
        respaldo: vmRecorte(cuerpo + '\n\nSi no ves los botones, escribe «inicio» para volver al inicio.', 4000), tipoReporte: 'interactive' }, extra);
    }
  }
  return Object.assign({ payload: amTexto(cuerpo), texto: cuerpo, respaldo: cuerpo, tipoReporte: 'text' }, extra);
}

// ----------------------------------------------------------------- qué se manda
const AM_base = Array.isArray(AM_PLAN.mensajes) ? AM_PLAN.mensajes : [];
const AM_cond = AM_PLAN.condicionados && typeof AM_PLAN.condicionados === 'object'
  ? (AM_PASO ? AM_PLAN.condicionados.siSalio : AM_PLAN.condicionados.siNoSalio) : [];
const AM_pedidosMsg = AM_base.concat(Array.isArray(AM_cond) ? AM_cond : []);
const AM_lista = [];
for (const m of AM_pedidosMsg) {
  let d = null;
  try { d = amArmarUno(m); } catch (e) { d = amGenerico('mensaje_no_armado: ' + String(e && e.message).slice(0, 80)); }
  if (d) AM_lista.push(d);
}
if (AM_pedidosMsg.length && !AM_lista.length) AM_lista.push(amGenerico('ningun_mensaje_utilizable'));

// Un ítem de salida para el cliente (o para el número de prueba).
function amSalir(d) {
  const numero = AM_PRUEBA ? AM_TEL_PRUEBA : AM_FROM;
  if (!numero && !AM_PRUEBA) return null;
  d.payload.to = numero;
  const j = {
    para: numero, destino: 'cliente', payload: d.payload, texto: d.texto, respaldo: d.respaldo,
    tipoReporte: d.tipoReporte || null, reportar: !AM_PRUEBA && !!d.tipoReporte,
    phoneNumberId: AM_NUMERO_ID,
    waGraphVersion: AM_CFG.waGraphVersion || 'v26.0', from: AM_FROM, sinMensajes: false,
  };
  if (d.evento) j.evento = d.evento;
  if (d.referencia) j.referencia = d.referencia;
  if (d.monto !== undefined) j.monto = d.monto;
  if (d.evento === 'qr_enviado' && Array.isArray(d.lineas) && d.lineas.length) { j.lineas = d.lineas; if (d.entrega) j.entrega = d.entrega; if (typeof d.reemplaza === 'string' && d.reemplaza) j.reemplaza = d.reemplaza; }
  return j;
}
const AM_salida = [];
for (const d of AM_lista) {
  const j = amSalir(d);
  if (j) AM_salida.push(j);
}

// ----------------------------------------------------------------- el estado: un solo lugar
const AM_claveValida = /^\d{6,20}$/.test(AM_FROM);
const AM_estadoNuevo = typeof AM_PLAN.estadoNuevo === 'string' ? { paso: AM_PLAN.estadoNuevo }
  : (AM_PLAN.estadoNuevo && typeof AM_PLAN.estadoNuevo === 'object' ? AM_PLAN.estadoNuevo : null);
const AM_sinQr = AM_qrRechazado && AM_estadoNuevo && AM_estadoNuevo.paso === 'esperando_comprobante';
// La vista de la sesión del servidor (el estado de este teléfono y SUS pedidos): aquí se cambia y de ahí sale el bloque a comprometer.
const AM_ses = vmSes(AM_FROM, AM_AHORA);
let AM_estadoDespues = null;
let AM_pedidoGuardado = false;
if (AM_estadoNuevo && AM_claveValida && String(AM_PLAN.ruta || '') !== 'nada' && !AM_sinQr) {
  AM_estadoDespues = Object.assign(vmEstadoBase(), AM_estadoNuevo);
  vmEscribirEstado(AM_ses, AM_FROM, AM_estadoDespues, AM_AHORA);
}
// El pedido guardado vive 72 horas desde su última escritura (`vmGuardarPedido` poda lo vencido).
// UN AVISO DE COMPROBANTE POR PEDIDO, SALVO QUE CAMBIE EL RESULTADO (decisiones de Andres, 07/11/2026): el pedido guardado lleva `comprobanteAvisadoMs` y
// `comprobanteAvisadoResultado` (el resultado del cotejo que se avisó) SOLO cuando el aviso de su comprobante SALIÓ (hecho: un `wamid` de Meta en este turno, o el de un
// turno anterior cuyo compromiso falló, `yaAvisado`). `Plan del turno` no vuelve a avisar un comprobante de ese pedido con el MISMO resultado; con otro resultado sale un
// aviso de actualización y la marca pasa a ese resultado. Si el aviso no salió, la marca no cambia y el comprobante siguiente puede avisar.
const AM_comprobanteSalio = AM_tiposSalidos.indexOf('comprobante') >= 0 || (AM_yaAvisado.indexOf('comprobante') >= 0 && AM_armados.length === 0);
const AM_pedPlan = AM_PLAN.pedido && typeof AM_PLAN.pedido === 'object' ? AM_PLAN.pedido : null;
const AM_ped = AM_pedPlan && AM_comprobanteSalio
  ? Object.assign({}, AM_pedPlan, { comprobanteAvisadoMs: AM_AHORA, comprobanteAvisadoResultado: String(AM_pedPlan.resultado || '') }) : AM_pedPlan;
if (AM_ped && AM_ped.pedidoId && !AM_sinQr) AM_pedidoGuardado = vmGuardarPedido(AM_ses, AM_ped, AM_AHORA) !== null;
if (AM_sd) {
  // Los mapas VIEJOS (`estados`, `vistos`) que quedan en la memoria de n8n hasta el retiro del respaldo se siguen podando por su vencimiento.
  vmBarrer(AM_sd, AM_AHORA);
  // Las marcas de aviso por hora se escriben SOLO si el aviso salió (hecho, no dicho): `transferencias` (derivaciones)
  // y `avisosPedido` (avisos de pedido y de comprobante). `Armar avisos` las lee para aplicar `topeTransferenciasHora` y
  // `topePedidosHora`. Se podan las de más de una hora y no hay más de 500 teléfonos con marca. RESIDUO DE PR-4b: siguen en `staticData`.
  for (const mapa of ['transferencias', 'avisosPedido']) {
    const m = AM_sd[mapa];
    if (!m || typeof m !== 'object') continue;
    for (const k of Object.keys(m)) {
      const v = m[k];
      const marcas = (Array.isArray(v) ? v : [v]).filter((ms) => AM_AHORA - Number(ms) < AM_HORA_MS);
      if (marcas.length) m[k] = marcas; else delete m[k];
    }
  }
  // Con el servidor contando (`Consumir cupos` ok) NO se marca nada local; solo cuando falló (fail-open) o cuando no se pidió consumo.
  const amMarcar = (mapa) => {
    if (!AM_sd[mapa] || typeof AM_sd[mapa] !== 'object') AM_sd[mapa] = {};
    const m = AM_sd[mapa];
    m[AM_FROM] = (Object.prototype.hasOwnProperty.call(m, AM_FROM) && Array.isArray(m[AM_FROM]) ? m[AM_FROM] : []).concat([AM_AHORA]);
    const claves = Object.keys(m);
    if (claves.length > AM_MAX_MARCAS) {
      claves.sort((a, b) => Number(m[a][m[a].length - 1]) - Number(m[b][m[b].length - 1]));
      for (const k of claves.slice(0, claves.length - AM_MAX_MARCAS)) delete m[k];
    }
  };
  if (!AM_SERVIDOR_CUENTA) {
    if (AM_AVISO_SALIO && AM_claveValida && AM_tiposSalidos.indexOf('transferencia') >= 0) amMarcar('transferencias');
    if (AM_AVISO_SALIO && AM_claveValida && (AM_tiposSalidos.indexOf('pedido') >= 0 || AM_tiposSalidos.indexOf('comprobante') >= 0)) amMarcar('avisosPedido');
    // El tope local diario cuenta los avisos que Meta aceptó (con `wamid`), no los armados.
    if (AM_wamids.length) avContar(AM_sd, AM_AHORA, AM_wamids.length);
  }
}
// El tope de reservas por día (`rsDentroDelTope`) cuenta solo solicitudes cuyo aviso SALIÓ: `rsAnotar` escribe en la copia de las reservas de este teléfono (la lee `Plan del turno` del bloque del servidor) y el bloque
// las compromete (`reservas`, PR-4b). No es un cupo del servidor: el plan necesita LEER el contador (aviso suave de «día lleno» y techo duro de 2 × `topeReservasDia`) y el servidor no tiene lectura de cupos.
let AM_reservaSuma = false;
if (AM_AVISO_SALIO && AM_claveValida && AM_tiposSalidos.indexOf('reserva') >= 0) {
  const shim = vmReservasSd(AM_ses, AM_FROM);
  if (rsAnotar(shim, AM_FROM, AM_AHORA) > 0) {
    AM_ses.reservas = shim.reservasDelDia[AM_FROM.replace(/\D/g, '')];
    AM_reservaSuma = true;
  }
}

// EL BLOQUE A COMPROMETER: el estado de este teléfono y SUS pedidos, recortado por BYTES al tope del servidor (`SS_CONFIG.maxBytes`, medido en UTF-8: `ssBytes` no lanza con un surrogate
// suelto). Primero se sueltan los pedidos más antiguos; el que sigue en el estado (el que espera el comprobante) va al final, porque su copia en el estado basta para encontrarlo por
// su referencia. Si ni el estado solo cabe, null: no se manda nada que el servidor rechazaría con 413 (sale el genérico con botón).
function amBloque(ses, from) {
  const estado = Object.prototype.hasOwnProperty.call(ses.estados, from) ? ses.estados[from] : null;
  const pedidos = {};
  for (const k of Object.keys(ses.pedidos)) pedidos[k] = ses.pedidos[k];
  const activo = estado && typeof estado.pedido === 'object' && estado.pedido ? String(estado.pedido.pedidoId || '') : '';
  // Las reservas anotadas HOY por este teléfono viajan en el bloque (un día viejo no se guarda).
  const reservas = ses.reservas && ses.reservas.dia === _rsFechaLocal(AM_AHORA) ? { dia: ses.reservas.dia, n: ses.reservas.n } : null;
  const arma = () => (reservas ? { v: 1, estado: estado, pedidos: pedidos, reservas: reservas } : { v: 1, estado: estado, pedidos: pedidos });
  const pesa = () => ssBytes(JSON.stringify(arma()));
  const antiguos = Object.keys(pedidos).sort((a, b) => Number(pedidos[a].guardadoMs || 0) - Number(pedidos[b].guardadoMs || 0));
  const orden = antiguos.filter((k) => k !== activo).concat(antiguos.filter((k) => k === activo));
  for (const k of orden) {
    if (pesa() <= SS_CONFIG.maxBytes) break;
    delete pedidos[k];
  }
  return pesa() <= SS_CONFIG.maxBytes ? arma() : null;
}

// ----------------------------------------------------------------- el compromiso (ANTES de enviar)
//   sin_estado_que_guardar  el turno no cambia el estado (uso extendido, comercio no operativo, sin estado, `nada`): sale lo planificado, nada que comprometer;
//   comprometer             el bloque cabe y hay versión: `Comprometer turno` lo manda, `Soltar mensajes` decide con lo que conteste;
//   sin_sesion              hay estado que guardar pero el servidor no dio versión (no debería llegar aquí: `¿Hay estado?` manda al aviso con el botón antes): falla cerrada, sale el genérico con botón;
//   no_cabe                 el bloque no cabe en el tope o el teléfono no vale para el servidor: sale el genérico con botón (reemplaza la respuesta).
const AM_hayQueGuardar = AM_estadoDespues !== null || AM_pedidoGuardado || AM_reservaSuma;
let AM_modo = 'sin_estado_que_guardar';
let AM_bloque = null;
let AM_compromiso = null;
if (AM_hayQueGuardar) {
  if (!AM_ses.ok) AM_modo = 'sin_sesion';
  else {
    AM_bloque = amBloque(AM_ses, AM_FROM);
    AM_compromiso = AM_bloque ? ssCuerpoComprometer(AM_FROM, $execution.id, 'fin', AM_ses.version, AM_bloque) : null;
    if (AM_compromiso) { AM_compromiso.sesion.venceEnMin = vmVenceEnMin(AM_bloque, AM_AHORA); AM_modo = 'comprometer'; } else AM_modo = 'no_cabe';
  }
}

// ----------------------------------------------------------------- el cierre (solo el primer ítem)
let AM_cierre = null;
const AM_c = AM_PLAN.cierre && typeof AM_PLAN.cierre === 'object' ? AM_PLAN.cierre : null;
if (AM_c) {
  if (AM_c.tipo !== 'registro') {
    AM_errores.push('cierre_de_tipo_no_permitido: ' + String(AM_c.tipo).slice(0, 30));
  } else {
    let detalle = vmLinea(AM_c.detalle, 300);
    if (!detalle || !amSeguro(detalle)) {
      AM_errores.push('detalle_de_cierre_reemplazado');
      detalle = 'Solicitud registrada: revisar el chat con el cliente.';
    }
    const ped = AM_PLAN.pedido && typeof AM_PLAN.pedido === 'object' ? AM_PLAN.pedido : {};
    // La referencia del cierre es ESTABLE (B0): la que pide el plan (la de la reserva) o el `pedidoId`, nunca el `wamid` del aviso
    // (cambia con cada ejecucion y un doble toque dejaria dos cierres). El servidor deduplica por tipo y referencia. Solo si el
    // plan no trae ninguna se cae al id del mensaje que se procesa.
    const refPlan = typeof AM_c.referencia === 'string' && /^[A-Za-z0-9_-]{1,120}$/.test(AM_c.referencia) ? AM_c.referencia : '';
    AM_cierre = { tipo: 'registro', detalle: vmRecorte(detalle, 300), referencia: refPlan || String(ped.pedidoId || '') || String(AM_T.mensajeId || '') };
  }
}

const AM_resumen = {
  ruta: String(AM_PLAN.ruta || 'nada'), estadoDespues: AM_estadoDespues, errores: AM_errores, avisoSalio: AM_AVISO_SALIO,
  avisosArmados: AM_armados.length, avisosConWamid: AM_wamids.length, qrRechazado: AM_qrRechazado,
  mensajesSalientes: AM_salida.length,
};
// Lo que sale si el turno se compromete (o no hay nada que comprometer): un ítem por mensaje; sin mensajes, un ítem `sinMensajes`.
let AM_final;
if (!AM_salida.length) {
  AM_final = [{ sinMensajes: true, para: '', payload: null, texto: '', respaldo: '', reportar: false, from: AM_FROM,
    cierre: AM_cierre, resumen: AM_resumen, errores: AM_errores }];
} else {
  AM_salida[0].cierre = AM_cierre;
  AM_salida[0].resumen = AM_resumen;
  AM_salida[0].errores = AM_errores;
  AM_final = AM_salida;
}
// Lo que sale si el estado no se pudo guardar (el compromiso falló, o el bloque no cabe): SOLO el genérico con el botón a recepción, sin cierre. REEMPLAZA la respuesta (un mensaje por turno).
const AM_erroresFalla = AM_errores.concat(['estado_no_comprometido']);
const AM_dFalla = amEnlace(amVozComun(amEmojis(AM_GEN_CUERPO).trim(), 1024, 0), AM_GEN_BOTON, '', 'interactive');
const AM_jFalla = amSalir(AM_dFalla);
const AM_falla = AM_jFalla ? [Object.assign(AM_jFalla, {
  cierre: null, errores: AM_erroresFalla,
  resumen: Object.assign({}, AM_resumen, { estadoDespues: null, errores: AM_erroresFalla, mensajesSalientes: 1, avisoSalio: AM_AVISO_SALIO }),
})] : [{ sinMensajes: true, para: '', payload: null, texto: '', respaldo: '', reportar: false, from: AM_FROM, cierre: null, errores: AM_erroresFalla,
  resumen: Object.assign({}, AM_resumen, { estadoDespues: null, errores: AM_erroresFalla, mensajesSalientes: 0 }) }];
// RÁFAGA (06/11/2026, Q'Taco): el perdedor de un conflicto de versión SIN hecho externo cede, y el mensaje que escribió quedaba sin respuesta (3 mensajes seguidos daban 2 respuestas). Ya no es silencio:
// si lo que llegó NO fue un botón (cualquier botón perdido, incluido el doble toque, sigue cediendo en silencio: no se repite el paso), sale UN aviso corto que pide repetir lo que haya quedado sin respuesta. No promete nada, no toca el estado,
// no avisa al local y no lleva botones. Reemplaza el silencio por un mensaje al cliente (solo en la carrera; 0 mensajes por conversación en el flujo normal).
const AM_CEDE_CUERPO = amVozComun(amEmojis('Recibí varios mensajes tuyos casi al mismo tiempo 🙂. Si algo quedó sin respuesta, envíalo otra vez.').trim(), 4000, 0);
const AM_jCede = !AM_T.boton && AM_CONVERSA ? amSalir({ payload: amTexto(AM_CEDE_CUERPO), texto: AM_CEDE_CUERPO, respaldo: AM_CEDE_CUERPO, tipoReporte: 'text' }) : null;
const AM_cede = AM_jCede ? [Object.assign(AM_jCede, {
  cierre: null, errores: AM_errores.concat(['rafaga_cedida']),
  resumen: Object.assign({}, AM_resumen, { estadoDespues: null, errores: AM_errores.concat(['rafaga_cedida']), mensajesSalientes: 1 }),
})] : [];
// Los avisos de pedido y de comprobante que SALIERON en este turno (o ya estaban avisados): si el compromiso falla, `Soltar mensajes` los anota para que el turno siguiente no los repita (I1).
// La clave es la de `Armar avisos` (`vmClaveAviso`): el pedido por pedidoId; el comprobante, además, por medio y resultado del cotejo (B2: un comprobante correcto nunca se suprime por uno malo anterior).
const AM_idPedido = AM_ped && AM_ped.pedidoId ? String(AM_ped.pedidoId) : '';
// (la clave la calculó `Armar avisos` y viaja en cada ítem: aquí NO se recalcula)
const AM_claves = [];
if (AM_AVISO_SALIO && AM_idPedido) {
  // La marca lleva el TELÉFONO (`teléfono|clave`, la misma forma que lee `Armar avisos`).
  for (const x of AM_armados) if (x.claveAviso && AM_tiposSalidos.indexOf(x.tipoAviso) >= 0 && AM_claves.indexOf(AM_FROM + '|' + x.claveAviso) < 0) AM_claves.push(AM_FROM + '|' + x.claveAviso);
  for (const c of (AM_avisosArmados[0] && Array.isArray(AM_avisosArmados[0].clavesYa) ? AM_avisosArmados[0].clavesYa : [])) if (AM_claves.indexOf(AM_FROM + '|' + c) < 0) AM_claves.push(AM_FROM + '|' + c);
}
const AM_avisoMarcas = AM_claves;
// HECHO EXTERNO ya ocurrido antes del compromiso: un aviso al local salió (o ya estaba avisado) o se cotejó el comprobante en el servidor. Con él, ceder en un conflicto de versión es un defecto (B1).
const AM_hechoExterno = AM_AVISO_SALIO || AM_yaAvisado.length > 0 || vmNodo('Cotejar en el servidor') !== null;
// El genérico de una falla del compromiso SIN hecho externo lleva, como un ítem más (destino `recepcion`, sin nodos nuevos), el aviso estándar de transferencia: «pasar con recepción» es SIEMPRE el
// aviso a recepción MÁS el botón (política del 21/09/2026), dentro de `topeTransferenciasHora` y a los destinatarios de «Config base». Con hecho externo el local ya recibió el del pedido: no hace falta otro.
// En la variante de prueba no se arma (los avisos de la prueba los simula `Simular aviso`). `Soltar mensajes` anota la marca de la derivación.
// La MISMA limpieza que `Armar avisos` (`aaLimpiar`): un texto o un parámetro con una palabra prohibida se reemplaza, no se manda.
function amLimpiarAviso(payload) {
  if (payload.type === 'text' && payload.text) {
    if (!amSeguro(payload.text.body)) payload.text.body = 'Hay un pedido o una consulta de un cliente. Revisen el chat con el cliente para ver el detalle.';
  } else if (payload.type === 'template' && payload.template && Array.isArray(payload.template.components)) {
    for (const c of payload.template.components) {
      if (!c || !Array.isArray(c.parameters)) continue;
      c.parameters.forEach((p, i) => { if (p && typeof p.text === 'string' && !amSeguro(p.text)) p.text = i === 0 ? 'consulta de cliente' : '—'; });
    }
  }
}
let AM_avisoFalla = false;
let AM_avisoFallaN = 0;
if (AM_jFalla && AM_modo !== 'sin_estado_que_guardar' && !AM_hechoExterno && !AM_PRUEBA && AM_sd && AM_claveValida) {
  try {
    const marcas = AM_sd.transferencias && typeof AM_sd.transferencias === 'object' && Object.prototype.hasOwnProperty.call(AM_sd.transferencias, AM_FROM) ? AM_sd.transferencias[AM_FROM] : null;
    const lista = Array.isArray(marcas) ? marcas : (marcas ? [marcas] : []);
    const tope = Number.isFinite(Number(AM_CFG.topeTransferenciasHora)) && AM_CFG.topeTransferenciasHora !== '' && AM_CFG.topeTransferenciasHora !== null ? Math.max(0, Math.floor(Number(AM_CFG.topeTransferenciasHora))) : 1;
    if (lista.filter((ms) => AM_AHORA - Number(ms) < AM_HORA_MS && AM_AHORA - Number(ms) >= 0).length < tope) {
      const dest = avDestinatarios(AM_CFG.destinatariosAviso, AM_FROM, AM_CFG.prefijosPermitidos || '591', AM_CFG.avisarAlPropioNumero === true) || [];
      let crudo = dest.length ? avPlan('transferencia', {
        motivo: 'no se pudo guardar el estado de la conversación: el asistente le ofreció pasar con recepción', codigo: vmCodigoCorto(AM_AHORA), from: AM_FROM,
        nombre: AM_T.nombrePerfil || '', telefono: AM_FROM, ahoraMs: AM_AHORA,
      }, dest, AM_CFG, AM_sd, AM_AHORA) : [];
      if (crudo && !Array.isArray(crudo) && Array.isArray(crudo.items)) crudo = crudo.items;
      for (const it of Array.isArray(crudo) ? crudo : []) {
        const numero = vmDigitos(it && it.para);
        if (!numero || !it.payload || typeof it.payload !== 'object') continue;
        amLimpiarAviso(it.payload);
        it.payload.to = numero;
        const resp = typeof it.respaldo === 'string' ? { messaging_product: 'whatsapp', recipient_type: 'individual', to: numero, type: 'text', text: { preview_url: false, body: it.respaldo.slice(0, 4000) } }
          : (it.respaldo && typeof it.respaldo === 'object' ? Object.assign(it.respaldo, { to: numero }) : null);
        if (resp) amLimpiarAviso(resp);
        AM_falla.push({
          para: numero, destino: 'recepcion', payload: it.payload, texto: '', respaldo: resp, tipoReporte: null, reportar: false, phoneNumberId: AM_NUMERO_ID,
          waGraphVersion: AM_CFG.waGraphVersion || 'v26.0', from: AM_FROM, sinMensajes: false,
        });
        AM_avisoFalla = true;
        AM_avisoFallaN++;
      }
    }
  } catch (e) { AM_avisoFalla = false; }
}
// La replanificación (`Comprometer turno (2.º intento)`) arma su cuerpo en una expresión con el bloque GANADOR: aquí van el pedido de este turno y el estado de respaldo, y los datos fijos.
const AM_replan = AM_hechoExterno && AM_modo === 'comprometer' ? {
  telefono: AM_FROM, maxBytes: SS_CONFIG.maxBytes, espacio: ssEspacio(), ejecucion: ssEjecucion($execution.id), idCompromiso: ssIdCompromiso($execution.id, 'fin2'), pedidoId: AM_idPedido,
  pedidos: AM_pedidoGuardado && AM_idPedido && AM_bloque && AM_bloque.pedidos && Object.prototype.hasOwnProperty.call(AM_bloque.pedidos, AM_idPedido) ? { [AM_idPedido]: AM_bloque.pedidos[AM_idPedido] } : {},
  estadoMenu: AM_bloque && AM_bloque.estado ? Object.assign({}, AM_bloque.estado, AM_bloque.estado.paso === 'esperando_comprobante' ? {} : { paso: 'menu' }) : null,
  // Las reservas del día (PR-4b): `reservaHoy` es el día de este turno y `reservaSuma` dice que ESTE turno anotó una (se suma a las del ganador); el 2.º intento las conserva.
  reservaHoy: _rsFechaLocal(AM_AHORA), reservaSuma: AM_reservaSuma, minHastaMedianoche: vmMinHastaMedianoche(AM_AHORA).min,
} : null;
// EL miniCRM (módulo `crm`, solo Q'Taco 3727): el prospecto del turno, calculado con HECHOS (el plan y el pedido guardado), nunca con lo que diga el modelo. Solo con planilla (id y hoja), sin modo prueba, en una
// conversación y con el estado a salvo (si el compromiso no cabe o no hay sesión, sale el genérico y no se escribe). LA PLANILLA NUNCA TUMBA LA ATENCIÓN: si calcular el prospecto lanza, el turno responde igual y no se escribe.
// Los 8 nodos de la planilla cuelgan de aquí, debajo del envío y del cierre. 0 mensajes: nada de esto envía.
let AM_prospectoCrm = null;
try {
  if (vmCrmActiva(AM_CFG, AM_PRUEBA) && AM_CONVERSA && AM_claveValida && (AM_modo === 'comprometer' || AM_modo === 'sin_estado_que_guardar')) {
    AM_prospectoCrm = vmProspectoCrm({
      from: AM_FROM, plan: AM_PLAN, pedidoEstado: AM_estadoDespues && AM_estadoDespues.pedido, nombrePerfil: AM_T.nombrePerfil, ahoraMs: AM_AHORA,
      avisoSalio: AM_AVISO_SALIO && AM_tiposSalidos.indexOf('transferencia') >= 0, anteriorMs: vmCrmMarcarVisto(AM_sd, AM_FROM, AM_AHORA),
      pasoAntes: AM_ses.previo && AM_ses.previo.estado && AM_ses.previo.estado.paso, pasoDespues: AM_estadoDespues && AM_estadoDespues.paso, pasoSalio: AM_PASO,
      adId: AM_T.adId, campanaId: AM_T.campanaId,
    });
  }
} catch (e) { AM_prospectoCrm = null; }
return [{ json: {
  hechoExterno: AM_hechoExterno, replan: AM_replan, avisoMarcas: AM_avisoMarcas, avisoFalla: AM_avisoFalla, avisoFallaN: AM_avisoFallaN, avisoFallaFecha: avFechaLocal(AM_AHORA),
  guardarPlanilla: AM_prospectoCrm !== null, prospectoPlanilla: AM_prospectoCrm,
  turno: true, modo: AM_modo, comprometer: AM_compromiso !== null, compromiso: AM_compromiso, numero: ssNumeroHeader(), cupos: AM_CUPOS.estado, asentar: AM_asentar,
  salida: AM_final, salidaFalla: AM_falla, salidaCede: AM_cede, previo: AM_ses.previo, bloque: AM_bloque, deRespaldo: AM_ses.deRespaldo, from: AM_FROM, ahoraMs: AM_AHORA,
} }];
