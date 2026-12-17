// ARMAR MENSAJES: lo que sale al cliente (y a recepción), y el nodo que escribe la ficha del turno.
//
// Llega por tres caminos: el plan de «Armar turno» resuelto por el código (lista, planes, equipo, fijo), el plan que contestó el modelo (con su validación y, si hubo, su reintento) y la puerta
// cerrada (suspendido, uso extendido). Siempre hace lo mismo: arma UN ÍTEM POR MENSAJE, cada uno con su destinatario, su `payload` de la Cloud API, su texto de respaldo y si se reporta.
// El aviso a recepción es un ítem más y sale por el mismo «Enviar a WhatsApp».
//
// MENSAJES POR TURNO: uno al cliente (salvo bloqueado, ninguno) y, si el cliente pide hablar con el equipo y no se avisó en esta ventana, la plantilla a recepción (una vez por ventana).
// TODO mensaje del asistente, salvo la lista de rubros, el traspaso con su botón de enlace y los avisos del sistema, lleva los dos botones «Ver planes» y «Hablar con el equipo».
//
// EL ESTADO SE COMPROMETE ANTES DE ENVIAR (PR-4c2, enmienda §2.3): este nodo NO escribe nada ni envía. Arma TODO en UN ítem (`salida`: un ítem por mensaje; `nueva`: la ficha del turno;
// `compromiso`: el pedido al servidor) y «Comprometer turno» lo manda; «Soltar mensajes» decide con la respuesta. `avisado` se marca ya aquí con el aviso a recepción (si Meta rechaza la
// plantilla, «Confirmar envío» lo deshace con un compromiso compensatorio).
// ESTE MISMO CÓDIGO corre en «Armar mensajes» (pasada 1: la ficha de «Armar turno») y en «Replanificar mensajes» (pasada 2: la ficha GANADORA del primer `conflicto_version`, con el mismo
// resultado del modelo, sin llamarlo otra vez). Si otra ejecución ya respondió estos eventos o llegó uno más nuevo, la pasada 2 no responde (la más nueva responde por todos).
let cfg = cnCfg();
const t = cnPrimero('Interpretar entrada') || {};
const from = String(t.from || '');
const ahora = Number(t.ahoraMs) || Date.now();
const prueba = cfg.modoPrueba === true;
const telPrueba = String(cfg.telefonoDePrueba || '');
const recepcion = cnDigitos(cfg.numeroRecepcion);
const puerta = cnPrimero('Puerta del turno') || {};
const turno = cnPrimero('Armar turno');
if (!turno || !turno.plan) return [];

const claveOk = cnClaveValida(from);
const pasada = cnNodo('Comprometer turno') ? 2 : 1;
let version = Number(turno.version) || 0;
let base = turno.ficha;
let eventosTurno = Array.isArray(turno.eventos) ? turno.eventos : [];
if (pasada === 2) {
  const r1 = ssResultadoDeCompromiso(cnPrimero('Comprometer turno'));
  if (r1.resultado !== 'conflicto') return [];
  version = r1.version;
  base = r1.ganador;
}
const antes = chFichaVigente(base, ahora);
cfg = cnCfgDeConversacion(cfg, antes, eventosTurno);
if (pasada === 2 && eventosTurno.length) {
  // El ganador cambió la ficha. Si otra ejecución ya respondió estos eventos o hay uno más nuevo, responde ella; esta no (`chOtraEjecucionResponde`).
  if (chOtraEjecucionResponde(antes, eventosTurno.map((e) => e.seq))) return [];
}

let mensajes = [];
let nueva = antes;
let accion = turno.plan.ruta;
let conversacion = false;
let res = null;
let origen = '';
let fila = '';
let traza = '';
const plan = JSON.parse(JSON.stringify(turno.plan));

const texto = (s) => cmMensaje('cliente', cmTexto(s), s, s, { tipoReporte: 'text', evento: accion });
const aviso = (estado, marca, yaAvisado) => {
  const payload = chAviso({
    avisado: yaAvisado === true, numeroRecepcion: cfg.numeroRecepcion, desde: from, plantilla: cfg.plantillaAviso, idioma: cfg.idiomaPlantillaAviso,
    estado: estado, empresa: nueva.empresa, contacto: nueva.nombre, nombrePerfil: chNombreDelPerfil(t.nombrePerfil),
    rubro: (chRubroDe(cfg, nueva.rubro) || {}).nombre || '', flujos: (chRubroDe(cfg, nueva.rubro) || {}).flujo || '',
  });
  return payload ? { para: 'recepcion', payload: payload, texto: 'Aviso a recepción: ' + estado + '.', respaldo: '', tipoReporte: null, esAviso: true, marcaAvisado: marca, empresaAviso: chNorm(chPlano(nueva.empresa, 60)), evento: 'aviso' } : null;
};

// El genérico con botón a recepción (§6 del contrato): el texto del traspaso con el botón de enlace, más el aviso a recepción de la falla (`salidaFalla`), SIN compromiso. Sale cuando no hay estado en el servidor y cuando el compromiso falla.
const generico = () => chMensajeEquipo(cfg, Object.assign({}, chFichaVigente(null, ahora), { nombrePedido: true }), from);
if (plan.ruta === 'sin_estado') {
  mensajes.push(generico());
} else if (plan.ruta === 'suspendido' || plan.ruta === 'uso_extendido' || plan.ruta === 'baja' || plan.ruta === 'silencio') {
  // La puerta cerró el turno: nada de modelo, planilla ni historial. Solo se recuerda el id (los repetidos de Meta no se vuelven a contar).
  nueva = chClon(antes);
  chRecordarIds(nueva, [t.mensajeId]);
  nueva.ultimoMs = ahora;
  if (plan.ruta === 'baja') {
    // Baja por texto: UN mensaje de texto fijo, sin botones y sin aviso; el `no_contactar` viajó con el entrante. Baja por NOTA DE VOZ (`plan.porVoz`, decidida en «Armar turno» sobre la transcripción): el entrante del audio
    // no marcó nada, así que el evento viaja en el reporte de ESTE mensaje saliente, y los eventos del turno (el audio) quedan respondidos para que la baja no vuelva como contexto del próximo mensaje.
    const textoBaja = puerta.campana === true ? puerta.texto : bjTextoBaja(cfg.textoBaja);
    mensajes.push(cmMensaje('cliente', cmTexto(textoBaja), textoBaja, textoBaja, plan.porVoz === true ? { tipoReporte: 'text', evento: 'no_contactar' } : { tipoReporte: 'text' }));
    if (plan.porVoz === true && Number(plan.hastaBaja) > 0) { nueva.cola = nueva.cola.filter((e) => e.seq > plan.hastaBaja); nueva.hasta = Math.max(nueva.hasta, plan.hastaBaja); }
    // El «No» de la campaña saliente (I-B2, R02): deja la MARCA en la ficha (`campanaNoMs`) y fija `hasta = seq`: todo lo que la persona escribió en esta ráfaga ANTES del «No» queda respondido (cierra el turno de esa ejecución sin vender
    // después del cierre), y lo que escriba enseguida cae en silencio (`cnSilencioPorCampana`, E4).
    if (puerta.campana === true) { nueva.campanaNoMs = ahora; nueva.cola = nueva.cola.filter((e) => e.seq > nueva.seq); nueva.hasta = Math.max(nueva.hasta, nueva.seq); }
  } else if (plan.ruta === 'silencio') {
    // Tras el «No» de la campaña: CERO mensajes. Los eventos de la ráfaga (si los hay) quedan respondidos y la marca sigue; solo se recuerda el id.
    const hs = Number(turno.hasta) || 0;
    if (hs > 0) { nueva.cola = nueva.cola.filter((e) => e.seq > hs); nueva.hasta = Math.max(nueva.hasta, hs); }
  } else if (plan.ruta === 'suspendido') {
    if (puerta.texto) mensajes.push(texto(String(puerta.texto)));
  } else {
    if (puerta.responder === true && puerta.texto) mensajes.push(texto(String(puerta.texto)));
    if (puerta.transferir === true) { const a = aviso('uso extendido: ya no se responde con IA', false); if (a) mensajes.push(a); }
  }
} else {
  conversacion = true;
  const eventos = pasada === 2 ? antes.cola.filter((e) => e.seq > antes.hasta) : eventosTurno;
  const validacion = chValidacion({ cfg: cfg, plan: plan, eventos: eventos, precios: turno.precios === true, ficha: antes });
  const intentos = [];
  if (turno.llamarModelo === true) {
    const v1 = cnPrimero('Validar respuesta');
    if (v1 && v1.primero) intentos.push({ lectura: v1.primero.lectura, causa: v1.primero.causa });
    const seg = cnPrimero('Reintentar el modelo');
    if (seg) intentos.push(chRevisarModelo(seg, validacion));
  }
  res = chResolver({ plan: plan, intentos: intentos, cfg: cfg, ficha: antes, eventos: eventos });
  origen = plan.ruta === 'modelo' ? res.origen : 'codigo';
  // Negativa sin respaldo (core `ctNegativaSinRespaldo`, dato opcional `datos.negativaSinRespaldo`): lo que el modelo niega y ningún dato respalda pasa con el equipo (ruta `equipo`: aviso y botón).
  const ns = chDatos(cfg).negativaSinRespaldo;
  const reNs = (l) => (Array.isArray(l) && l.length ? new RegExp(l.map((x) => '(?:' + x + ')').join('|')) : null);
  const negadoSinRespaldo = () => { try { return ctNegativaSinRespaldo(res.texto, { norm: chNorm, oraciones: (x) => x.split(/(?<=[.!?…])\s+/).filter((o) => o.trim() !== ''), temas: reNs(ns.temas), respaldos: reNs(ns.respaldos), consulta: eventos.filter((e) => e.k === 'texto' || e.k === 'audio').map((e) => e.c).join(' ') }).hay; } catch (e) { return false; } };
  // `accion` del modelo: solo se ejecuta si el CÓDIGO la confirma con lo que el cliente escribió. La etiqueta del modelo no basta.
  if (plan.ruta === 'modelo' && res.accionConfirmada === 'equipo') { plan.ruta = 'equipo'; plan.hechos.pidioEquipo = true; }
  else if (plan.ruta === 'modelo' && res.accionConfirmada === 'planes') { plan.ruta = 'planes'; plan.hechos.pidioPlanes = true; }
  else if (plan.ruta === 'modelo' && res.origen === 'modelo' && ns && negadoSinRespaldo()) plan.ruta = 'equipo';
  accion = plan.ruta;
  // R5: los botones salen según lo ya hecho. Tras el traspaso, la lista de rubros (invita a otro negocio); si el cliente elige un rubro, empieza OTRO ciclo (`ciclo`).
  const ciclo = antes.equipoAhora === true && plan.ruta === 'modelo' && !!(plan.rubroElegido || (res.contexto === 'rubro' && res.rubroId));
  // Los botones y las ofertas los decide la TABLA (`CH_TABLA`, una vez por turno): «Ver planes» con interés y nunca tras pulsarlo; «Hablar con el equipo» cuando hace falta o se acabaron las preguntas y nunca tras pulsarlo.
  const dec = chBotonesDe(chSituacion({ plan: Object.assign({}, plan, { sinPlanes: plan.ruta === 'planes' && ((!chFrasesDePrecios(cfg, plan.aMedida === true).length && !chArchivoDePlanes(cfg)) || chFaltanDatos(antes)) }), res: res, eventos: eventos, ficha: antes, promo: !!cfg.promo }));
  fila = dec.fila;
  // La lista de rubros sale tras el traspaso (invita a otro negocio) y cuando el cliente acaba de dar su nombre y su negocio sin que se le pida nada más (invita a elegir rubro).
  const trasTraspaso = antes.equipoAhora === true && !ciclo;
  const est = { botones: ['planes', 'equipo'].filter((b) => dec[b] === true), lista: trasTraspaso || dec.lista === true, invitacion: trasTraspaso || dec.fila === 'datos-siguiente' ? 'invitaOtroRubro' : 'invitaRubro' };
  let complemento = false;
  let anexo = '';
  // El mensaje del turno. La ficha que se guarda dice lo que salió (historial) y lo que el cliente dijo.
  let m;
  if (plan.ruta === 'lista') m = chLista(cfg, plan.pitch === true, plan.listaPedida === true, { promo: plan.promo === true, imagen: plan.promoImagen === true });
  else if (plan.ruta === 'planes') {
    // R6: los planes ya se mostraron y piden más: hechos nuevos del complemento, nunca el mismo texto ni la misma imagen (salvo que pregunten por el tope de un plan).
    if (antes.planesMostrados === true && plan.tope !== true) { m = chMensajeComplemento(cfg, { vez: antes.complementos, lista: est.lista, ficha: antes, equipo: dec.equipo }); complemento = true; }
    else { m = chMensajePlanes(cfg, { aMedida: plan.aMedida, repite: antes.planesMostrados === true, tope: plan.tope === true, lista: est.lista, equipo: dec.equipo, pedirDatos: chFaltanDatos(antes) }); anexo = m.pidioDatos === true ? 'si' : ''; }
  }
  else if (plan.ruta === 'pedirNombre') m = chCliente(chTextoPedirDatos(cfg, antes, true), cfg, 'pedir_datos', est);
  else if (plan.ruta === 'fijo') {
    const dicho = chRespuestaFija(plan.fijo, cfg, est.lista);
    const unido = plan.fijo === 'identidad' ? { texto: dicho, pidio: false } : chConAnexoDatos(cfg, antes, dicho, 'fijo');
    anexo = unido.pidio ? 'si' : '';
    // (el sitio web, solo en las respuestas fijas específicas: integraciones y costos de Meta)
    m = chClienteConSitio(unido.texto, cfg, 'fijo', est, antes, plan.fijo === 'integracion' || plan.fijo === 'costoMeta');
  }
  else if (plan.ruta === 'equipo') {
    // Si el cliente dio su nombre y su negocio en este mismo turno, el traspaso no los vuelve a pedir: se usan los de la ficha NUEVA (como el aviso).
    const previa = chAplicarTurno({ ficha: antes, eventos: eventos, hasta: turno.hasta, plan: plan, res: res, mensaje: '', ahoraMs: ahora, anuncio: !!t.anuncio });
    // Respondió «sí» a la campaña saliente: el texto del tenant en lugar del traspaso de siempre; el botón y el aviso a recepción son los mismos. (I-B1: ese texto no afirma ningún aviso, porque sale antes de intentarlo.)
    // (la marca va en el EVENTO: en una ráfaga «Sí» + texto responde la ejecución del texto y el «sí» no se pierde)
    const campanaSi = eventos.some((e) => e && e.campanaSaliente === true) ? chTexto((chDatos(cfg).textos || {}).campanaSi) : '';
    m = chMensajeEquipo(cfg, Object.assign({}, antes, { nombre: previa.nombre, empresa: previa.empresa }), from, campanaSi);
  }
  else {
    // R4: en la PRIMERA respuesta del cliente a la explicación, sea cual sea el contexto, se agrega en el MISMO mensaje el pedido cordial del nombre y del negocio (una sola vez).
    // (lo que el cliente acaba de decir de sí mismo, ya validado por el código, cuenta: no se le vuelve a pedir)
    const conocido = Object.assign({}, antes, { nombre: antes.nombre || (res.lectura && res.lectura.nombre) || '', empresa: antes.empresa || (res.lectura && res.lectura.empresa) || '' });
    const unido = chConAnexoDatos(cfg, conocido, res.texto, res.contexto);
    anexo = unido.pidio ? 'si' : '';
    // (el sitio web, solo en la empresa y cuando no hay dato: `empresa`, `sin_dato`, `no_documentado`)
    m = chClienteConSitio(unido.texto, cfg, res.evento, est, antes, ['empresa', 'sin_dato', 'no_documentado'].includes(res.evento));
  }
  mensajes.push(m);
  traza = chTraza({ plan: plan, res: res, complemento: complemento });
  nueva = chAplicarTurno({ ficha: antes, eventos: eventos, hasta: turno.hasta, plan: plan, res: res, mensaje: m.textoSinSitio || m.texto, sitio: m.sitio === true, ahoraMs: ahora, anuncio: !!t.anuncio, 
    sinRecepcion: recepcion.length < 6, ciclo: ciclo, explicacion: plan.ruta === 'modelo' && ['rubro', 'otroRespuesta'].includes(res.contexto), pidioDatos: anexo !== '', complemento: complemento, ordinaria: dec.ordinaria, botones: m.botones });
  // Una intención clara tras el «No» de la campaña (no cayó en silencio): conversación normal y la marca se borra (E4).
  nueva.campanaNoMs = 0;
  // Pedir hablar con el equipo: la plantilla a recepción, UNA vez por ventana (`avisado` cuenta solo lo que Meta aceptó) y nunca al propio número de recepción. Con una empresa DISTINTA a la ya avisada,
  // un aviso nuevo (R5); con la misma, solo se reenvía el botón.
  if (plan.ruta === 'equipo') {
    // Con una empresa DISTINTA a las ya avisadas en la ventana, un aviso nuevo; con tope: el primero + hasta 2 empresas distintas (3 plantillas por ventana y por teléfono).
    const empresaNueva = nueva.empresa !== '' && antes.empresasAvisadas.length > 0 && !antes.empresasAvisadas.includes(chNorm(nueva.empresa)) && antes.avisosVentana < CH_TOPE_AVISOS;
    const a = aviso((chDatos(cfg).textos || {}).estadoAviso, true, antes.avisado === true && !empresaNueva);
    if (a) {
      mensajes.push(a);
      // `avisado` ya aquí (se compromete antes de enviar): si Meta rechaza la plantilla, «Confirmar envío» lo deshace.
      nueva = chClon(nueva);
      nueva.avisado = true; nueva.avisoFalla = '';
      const previas = Array.isArray(nueva.empresasAvisadas) ? nueva.empresasAvisadas.filter((x) => typeof x === 'string') : [];
      nueva.empresasAvisadas = a.empresaAviso && !previas.includes(a.empresaAviso) ? previas.concat([a.empresaAviso]).slice(-3) : previas.slice(-3);
      nueva.avisosVentana = Math.min(3, (Number(nueva.avisosVentana) || 0) + 1);
    }
  }
}

// ====================================================== destinatarios, modo prueba, ids
const PREFIJO_RECEPCION = '[a recepción] ';
// LOS PÁRRAFOS (Estándar 3.1): todo texto que sale AL CLIENTE (el fijo y el del modelo, por el mismo camino) pasa por `ctParrafos` (pieza común incluida tal cual): una idea por párrafo, máximo 2 oraciones, línea en blanco entre párrafos.
// Sigue siendo UN solo mensaje de WhatsApp (los saltos van dentro del mismo cuerpo): no agrega ni quita mensajes. Solo toca el cuerpo; botones, lista, enlaces y avisos a recepción quedan como están. Si el cuerpo partido no cabe en el tope de Meta, sale el de antes.
const conParrafos = (m) => {
  if (m.para !== 'cliente' || !m.payload || typeof m.texto !== 'string') return m;
  const p = m.payload;
  const celda = p.type === 'text' && p.text ? [p.text, 'body', 4000] : p.type === 'interactive' && p.interactive && p.interactive.body ? [p.interactive.body, 'text', 1024]
    : (p.type === 'image' || p.type === 'document') && p[p.type] && typeof p[p.type].caption === 'string' ? [p[p.type], 'caption', 1024] : null;
  if (!celda || typeof celda[0][celda[1]] !== 'string') return m;
  const dicho = celda[0][celda[1]];
  const partido = ctParrafos(dicho);
  if (partido === dicho || partido.length > celda[2]) return m;
  celda[0][celda[1]] = partido;
  const resto = (s) => (typeof s === 'string' && s.startsWith(dicho) ? partido + s.slice(dicho.length) : s);
  return Object.assign({}, m, { texto: resto(m.texto), respaldo: resto(m.respaldo) });
};
const aItems = (lista) => {
  const salida = [];
  for (const m0 of lista) {
    const m = conParrafos(m0);
    let numero = m.para === 'recepcion' ? recepcion : from;
    if (prueba) numero = telPrueba;
    if (!numero) continue;
    const p = m.payload;
    p.to = numero;
    let tx = m.texto;
    if (prueba && m.para === 'recepcion') {
      tx = PREFIJO_RECEPCION + tx;
      if (p.type === 'template') p.template.components[0].parameters[0].text = cnRecorte(PREFIJO_RECEPCION + p.template.components[0].parameters[0].text, 60);
    }
    salida.push({
      para: numero, destino: m.para, payload: p, texto: tx, respaldo: m.respaldo || m.texto,
      tipoReporte: m.tipoReporte || null, evento: m.evento || '', esInteractivo: p.type === 'interactive',
      esAviso: m.esAviso === true, marcaAvisado: m.marcaAvisado === true, empresaAviso: m.empresaAviso || '',
      // Solo lo que sale al cliente se reporta; en modo prueba, nada.
      reportar: !prueba && m.para === 'cliente' && !!m.tipoReporte,
      phoneNumberId: cfg.phoneNumberId, waGraphVersion: cfg.waGraphVersion || 'v26.0', from: from, sinMensajes: false,
    });
  }
  return salida;
};
const salida = aItems(mensajes);
const salidaFalla = aItems([generico()]);
// «Pasar con recepción» es SIEMPRE el aviso a recepción MÁS el botón (política del 21/09/2026): el genérico de una falla (compromiso, `no_cabe`, sin estado) lleva la plantilla de aviso como un ÍTEM MÁS,
// sin nodos nuevos. NO se arma en la variante de PRUEBA (sería un envío real a recepción), ni en las puertas cerradas (suspendido, uso extendido, bloqueado: nunca caen al genérico), ni más de
// `CH_TOPE_AVISO_FALLA_HORA` veces por hora y por teléfono (las marcas viven en `staticData.chatNovuchatAvisoFalla`; las anota «Soltar mensajes» solo si salió el genérico). El aviso no marca `avisado`
// de la ficha (no hay compromiso), no cuenta como `marcaAvisado` para «Confirmar envío» (un rechazo de Meta no corta el turno ni compensa) y no es una respuesta más al cliente (0 mensajes más).
let avisoFalla = false;
if (!prueba && claveOk && plan.ruta !== 'suspendido' && plan.ruta !== 'uso_extendido' && plan.ruta !== 'baja' && plan.ruta !== 'silencio' && recepcion.length >= 6) {
  let marcasFalla = [];
  try {
    const sd = $getWorkflowStaticData('global');
    const mapa = sd && sd.chatNovuchatAvisoFalla && typeof sd.chatNovuchatAvisoFalla === 'object' && !Array.isArray(sd.chatNovuchatAvisoFalla) ? sd.chatNovuchatAvisoFalla : {};
    marcasFalla = Object.prototype.hasOwnProperty.call(mapa, from) && Array.isArray(mapa[from]) ? mapa[from] : [];
  } catch (e) { marcasFalla = []; }
  if (marcasFalla.filter((ms) => ahora - Number(ms) < CH_HORA_MS && ahora - Number(ms) >= 0).length < CH_TOPE_AVISO_FALLA_HORA) {
    const payloadFalla = chAviso({
      avisado: false, numeroRecepcion: cfg.numeroRecepcion, desde: from, plantilla: cfg.plantillaAviso, idioma: cfg.idiomaPlantillaAviso,
      estado: CH_ESTADO_AVISO_FALLA, empresa: antes.empresa, contacto: antes.nombre, nombrePerfil: chNombreDelPerfil(t.nombrePerfil),
      rubro: (chRubroDe(cfg, antes.rubro) || {}).nombre || '', flujos: (chRubroDe(cfg, antes.rubro) || {}).flujo || '',
    });
    if (payloadFalla) {
      const extra = aItems([{ para: 'recepcion', payload: payloadFalla, texto: 'Aviso a recepción: ' + CH_ESTADO_AVISO_FALLA + '.', respaldo: 'Aviso a recepción: ' + CH_ESTADO_AVISO_FALLA + '. Cliente: ' + from + '.', tipoReporte: null, esAviso: true, marcaAvisado: false, empresaAviso: '', evento: 'aviso_falla' }]);
      for (const x of extra) { salidaFalla.push(x); avisoFalla = true; }
    }
  }
}

// ============================================ el prospecto: solo si la ficha cambió. En modo prueba la planilla NO se escribe (una prueba no llena la hoja de nadie).
const planillaOk = !prueba && String(cfg.planillaProspectosId || '').trim() !== '' && String(cfg.planillaProspectosHoja || '').trim() !== '';
const datosDe = { from: from, nombrePerfil: chNombreDelPerfil(t.nombrePerfil) };
// «Sí» a la campaña saliente EN ESTE turno (marca del evento, no de la ficha): el miniCRM abre la fila con el origen y la etapa de la campaña; solo cuenta al CREARLA.
const esCampanaSi = conversacion && plan.ruta === 'equipo' && (pasada === 2 ? antes.cola.filter((e) => e.seq > antes.hasta) : eventosTurno).some((e) => e && e.campanaSaliente === true);
const despues = conversacion ? chProspecto(nueva, cfg, Object.assign({}, datosDe, { campanaSaliente: esCampanaSi })) : null;
const primeraVez = antes.historial.length === 0;
const cambio = despues !== null && (primeraVez || JSON.stringify(despues) !== JSON.stringify(chProspecto(antes, cfg, datosDe)));
const guardarPlanilla = cambio && planillaOk;

// La ficha de ANTES de este turno (con su cola de eventos sin responder) viaja en el primer ítem: si Meta rechaza el mensaje y su respaldo, «Confirmar envío» la restaura con un compromiso compensatorio.
const fichaAntes = claveOk ? chClon(antes) : null;
const resumen = {
  plan: accion, contexto: plan.contexto || '', origen: origen, causas: res ? res.causas : [], eventos: (turno.eventos || []).length, mensajes: salida.length,
  fila: fila, traza: traza, textoModelo: res && origen === 'modelo' ? chTexto(res.texto) : '', fijo: plan.fijo || '', evento: res ? chTexto(origen === 'modelo' ? res.contexto : res.evento) : '',
  llamadasModelo: turno.llamarModelo === true ? ((cnNodo('Reintentar el modelo') ? 2 : 1)) : 0, rubro: nueva.rubro, hechos: nueva.hechos, descarte: res ? res.descarte : '',
};
// El compromiso: la ficha del turno, con la versión que se leyó. Sin estado (plan `sin_estado`) no hay compromiso; si no cabe o el teléfono no es válido para el servidor, sale el genérico.
const sinEstado = plan.ruta === 'sin_estado';
// Por BYTES antes de comprometer (CJK y emojis): una ficha pesada se recorta, no cae al genérico.
const ajuste = sinEstado ? null : chAjustarBytes(nueva, 14900);
const compromiso = !sinEstado && claveOk && ajuste.cupo ? ssCuerpoComprometer(from, $execution.id, 'fin' + pasada, version, nueva) : null;
return [{ json: {
  from: from, ahoraMs: ahora, pasada: pasada, plan: accion, resumen: resumen, salida: salida, salidaFalla: salidaFalla, avisoFalla: avisoFalla, nueva: nueva, fichaAntes: fichaAntes, conversacion: conversacion,
  comprometer: compromiso !== null, compromiso: compromiso, numero: ssNumeroHeader(), fallaEstado: sinEstado || compromiso === null,
  // Las puertas cerradas (suspendido, uso extendido, bloqueado) comprometen solo para guardar los ids: si falla, sale lo suyo igual (bloqueado: nada), nunca el genérico. `seqs`: los eventos de este turno.
  mejorEsfuerzo: plan.ruta === 'suspendido' || plan.ruta === 'uso_extendido' || plan.ruta === 'baja' || plan.ruta === 'silencio', seqs: eventosTurno.map((e) => e.seq),
  despues: despues, primeraVez: primeraVez, guardarPlanilla: guardarPlanilla,
} }];
