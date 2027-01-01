// ARMAR MENSAJES (catálogo consultable): UN mensaje por turno, o ninguno. El modelo redacta; el código pone el documento y bloquea prohibiciones.
//   - con ficha: un documento con su pie (resumen, pregunta y aclaración); si Meta lo rechaza, el resumen en texto con el enlace a quien atiende;
//   - derivación y todo error del modelo: con el botón de contacto. Que se avisó solo se dice si «Enviar aviso» devolvió un id de Meta;
//   - ninguna promesa sin respaldo, negación de ser IA, cifra fuera del catálogo ni marca entre corchetes llega al cliente.
// No escribe la ficha (salvo la marca de un turno protegido): deja en el ítem lo que «Registrar turno» guarda DESPUÉS de saber qué se envió.
const cfg = cnCfg();
const t = cnPrimero('Normalizar entrada') || {};
const puerta = cnPrimero('Puerta del turno') || {};
const turno = cnPrimero('Decidir turno') || {};
const av = cnPrimero('Armar avisos') || {};
const plan = turno.plan || { tipo: 'nada' };
const from = String(turno.from || t.from || '');
const ahora = Number(t.ahoraMs) || Date.now();
const prueba = cfg.modoPrueba === true;
const sinSalida = (estado) => [{ json: { sinMensajes: true, para: '', payload: null, texto: '', respaldo: '', reportar: false, from: from, estado: estado || null } }];
if (!cnClaveValida(from)) return sinSalida();

const ficha = CN_TENANT.fichaVigente(cnFichaDe(cnMapaDeFichas(false).mapa, from), ahora);
const catalogo = cqDato('catalogo');
const textos = cqDato('textos');
const boton = cqDato('botonDerivacion');
const contacto = cnDigitos(cfg.numeroRecepcion);
const saludoBoton = String(cqDatoOpcional('saludoBotonDerivacion') || '');
const fijo = (clave, valores) => cqTextoDe(textos, clave, valores);
const entregado = (j) => { const m = j && j.messages; return Array.isArray(m) && !!m[0] && typeof m[0].id === 'string' && m[0].id !== ''; };
const avisoEnviado = av.sinAviso === false && (cnTodos('Enviar aviso').some(entregado) || (prueba && cfg.enviarDeVerdad !== true));

const esTexto = (cuerpo, extra) => { const x = ctConIA(cuerpo); return cmMensaje('cliente', cmTexto(x), x, x, Object.assign({ tipoReporte: 'text' }, extra || {})); };
const conBoton = (cuerpo) => cmContactoConBoton({ numero: contacto, desde: from, cuerpo: ctConIA(cuerpo), botonTexto: boton.texto, saludo: saludoBoton, textoDelRespaldo: boton.escribaAqui, sinNumero: boton.sinNumero });
const conSaludo = (cuerpo) => (ficha.saludado ? cuerpo : fijo('saludoMinimo') + '\n\n' + cuerpo);

const estado = { seguir: puerta.ruta === 'sigue', conversacion: ['modelo', 'fijo', 'identidad'].indexOf(plan.tipo) >= 0, propuesta: {}, hechos: {}, ficha: '', historial: null };
const protegido = tprDecision(CN_TENANT, cnPrimero, ficha, ahora);
let msg = null;

if (puerta.ruta === 'suspendido') {
  msg = esTexto(puerta.texto);
} else if (puerta.ruta === 'uso_extendido') {
  // La pausa por Tomar no responde nada. El texto por defecto de la puerta común tutea: sale el del comercio.
  if (puerta.responder === true) msg = conBoton(fijo('usoExtendido') + (avisoEnviado ? ' ' + fijo('derivacionAvisado') : ''));
} else if (protegido) {
  // Turno protegido (`turno-protegido.js`): el mensaje fijo con el botón; la marca se guarda aunque el envío falle y lo que dijo el cliente no entra al historial.
  msg = conBoton(tprTexto(true, avisoEnviado));
  // Lo único que este nodo escribe en la ficha: un envío incierto detiene la ejecución antes de «Registrar turno» y la marca tiene que quedar.
  cnMapaDeFichas(true).mapa[from] = Object.assign({}, ficha, { ultimoMs: ahora }, tprCampos(protegido, ahora, avisoEnviado));
  estado.conversacion = false;   // ni etapa ni fila del miniCRM
} else if (plan.tipo === 'fuera_pais') {
  msg = esTexto(fijo('fueraDePais'));
  estado.propuesta.fueraDePaisMs = ahora;
} else if (plan.tipo === 'baja') {
  msg = esTexto(bjTextoBaja(fijo('baja')), plan.porVoz === true ? { evento: 'no_contactar' } : undefined);
} else if (plan.tipo === 'identidad') {
  msg = esTexto(fijo('identidad'));
} else if (plan.tipo === 'fijo') {
  msg = esTexto(conSaludo(fijo(plan.clave)));
} else if (plan.tipo === 'modelo' && !av.salida) {
  msg = conBoton(conSaludo(fijo('sinRespuesta')));
} else if (plan.tipo === 'modelo') {
  const salida = av.salida;
  const datos = av.datos || {};
  const motivo = String(av.motivo || '');
  const id = String(av.propiedad || '');
  const elegido = catalogo.find((p) => p.id === id) || null;
  // Un ítem que no cumple lo que pidió (presupuesto, tipo, operación) se explica con texto: su documento sale solo si lo pide.
  const noEncaja = salida.noEncaja === true || cqOtroTipo(turno.textoCliente, elegido, catalogo);
  const sacar = noEncaja && salida.fichaPedida !== true ? '' : cqFichaASacar({ propiedad: id, pedida: salida.fichaPedida === true ? id : '', enviadas: ficha.enviadas });
  const item = catalogo.find((p) => p.id === sacar) || null;
  const disponibilidad = [datos.dia, datos.horario].filter(Boolean).join(' ');
  const clave = cqClaveDeDerivacion(motivo, id, disponibilidad);
  const deriva = motivo !== '' && ficha.derivados.indexOf(clave) < 0;
  const derivacion = !deriva ? '' : (!elegido ? boton.sinNumero : motivo === 'visita' && disponibilidad !== ''
    ? fijo('derivacionVisita', { PROPIEDAD: elegido.nombre, DISPONIBILIDAD: disponibilidad }) : fijo('derivacion', { PROPIEDAD: elegido.nombre }))
    + (avisoEnviado ? ' ' + fijo('derivacionAvisado') : '');

  // El texto del modelo, revisado: sin marcas, promesas, negación de ser IA, frases que prohíbe el comercio ni cifras ajenas a los ítems DE ESTE TURNO.
  const delTurno = catalogo.filter((p) => p.id === id || (av.ids || []).indexOf(p.id) >= 0);
  // Las cifras que admite el guion son las del INCRUSTADO: un guion en vivo no agrega montos permitidos.
  const guionIncrustado = [].concat(cqDato('promptVoz', cnNodo('Config base').first().json));
  const permitido = JSON.stringify(delTurno.length ? delTurno : catalogo) + ' ' + guionIncrustado.join(' ');
  const opciones = { nombreNegocio: cfg.nombreNegocio, permitirMontos: true, enlacesPermitidos: [], sinPromesasDeAviso: true, textoDelCliente: turno.textoCliente, maximo: 1800 };
  const frases = (cqDatoOpcional('frasesProhibidasVoz') || []).map((x) => new RegExp(x));
  const fuente = item ? String((cqDatoOpcional('fichasPdf') || {})[item.id] || '') : '';
  const conDocumento = !!item && !!cqDocumento(item, fuente, '');
  // «En esta lista» se confunde sin tildes con «está lista», que el filtro común prohíbe.
  const crudo = cqMarcas(salida.texto, catalogo).texto.replace(/\b(en|de) esta lista\b/gi, '$1 este catálogo');
  // Se quita sola la oración que promete, que usa una frase vetada o que anuncia un archivo que no sale; antes caía la respuesta entera. Una cifra ajena (también la que dijo el cliente) sigue tirando todo.
  const promete = (o) => frases.some((re) => re.test(fvNorm(o))) || CM_PROMESAS_USTED.test(fvNorm(o)) || ['promesa', 'promete_aviso'].indexOf(cmMotivoDeRechazo(o, opciones)) >= 0;
  const revisado = cqPorOraciones(cqSinSuPresupuesto(crudo, cqTope([String(turno.textoCliente || '')].concat(ficha.historial.map((h) => h.c).reverse()), catalogo)), (o) => (promete(o) || (!conDocumento && cqPrometeArchivo(o)) ? '' : o));
  let redaccion = cmRedaccionConOpciones(revisado.texto, opciones, {
    promesasEnUsted: true, maxEmojis: 1, maxExclamaciones: 1, cobroAbierto: false, prohibidosNormalizados: frases,
    montosPermitidos: cqMontos(JSON.stringify(catalogo) + ' ' + permitido).filter((x) => x.indexOf('bs:') === 0).map((x) => Number(x.slice(3))),
  });
  if (redaccion !== '' && (NIEGA_IA_NORMALIZADO.test(cqNormDeUsted(fvNorm(redaccion))) || CM_AFIRMA.test(cqNormDeUsted(cmNorm(redaccion))) || cqSuplanta(cqNormDeUsted(fvNorm(redaccion)), boton.nombre)
    || cqAfirmaAviso(redaccion) || cqAfirmaCita(redaccion) || (!conDocumento && cqPrometeArchivo(redaccion)) || !cqCifrasPorOracion(redaccion, permitido, catalogo) || cqPrecioCruzado(redaccion, delTurno.length ? delTurno : catalogo)
    || ctNiegaIaImplicitaExpresion(String(cqDato('marcaParaNegacion').marca)).test(fvNorm(redaccion)) || ctNiegaConNombre(redaccion, cqDato('palabrasNoNombre')))) redaccion = '';

  // Con un motivo de derivación el mensaje lleva SIEMPRE el contacto, aunque el texto fijo y el aviso ya hayan salido.
  if (item) {
    const resumen = (item.resumen || []).map((r) => '• ' + r).join('\n');
    const url = contacto && contacto !== from ? cmUrlWa(contacto, saludoBoton) : '';
    const cierre = deriva ? [derivacion, url] : [fijo(item.precioAConsultar === true ? 'precioAConsultar' : 'preguntaFicha'), motivo ? url : ''];
    const cola = cierre.concat(fijo('avisoLegal')).filter(Boolean).join('\n');
    // Si además preguntó algo, la respuesta revisada va antes del resumen (sin sus preguntas: el pie cierra con una sola), solo si todo cabe entero.
    const respuesta = salida.pregunta === true ? redaccion.replace(/¿[^?]*\?/g, '').trim() : '';
    const conRespuesta = respuesta !== '' && conSaludo([respuesta, resumen].join('\n\n')).length + cola.length + 2 <= 1024;
    const cuerpo = conSaludo(conRespuesta ? respuesta + '\n\n' + resumen : resumen);
    const pie = ctConIA(cqRecortarPie(cuerpo, cola));
    // Si Meta rechaza el documento, o no hay fuente, el texto no anuncia ningún archivo.
    const porEnlace = url ? fijo('fichaRespaldo') + ' ' + url : boton.sinNumero;
    // El respaldo no lleva una respuesta que anuncia el archivo que no salió.
    const sinFicha = ctConIA([cqPrometeArchivo(respuesta) ? conSaludo(resumen) : cuerpo, porEnlace, deriva ? derivacion : fijo('invitacionVisita'), fijo('avisoLegal')].join('\n\n'));
    const documento = cqDocumento(item, fuente, pie);
    if (documento) {
      msg = cmMensaje('cliente', documento, pie, sinFicha, { tipoReporte: 'document' });
      estado.ficha = item.id;
    } else {
      msg = conBoton([cuerpo, deriva ? derivacion : fijo('invitacionVisita'), fijo('avisoLegal')].join('\n\n'));
    }
  } else if (deriva) {
    // Solo cuando busca u ofrece algo que no está en el catálogo sale lo que redactó el modelo, y solo si el aviso salió. En los demás motivos (visita, precio,
    // negociación, asesor, dato que no figura) manda el texto fijo: ahí una frase de más es una promesa.
    const libre = motivo === 'otra_busqueda' && avisoEnviado && redaccion !== '';
    // Si al quitar una oración se perdió a quién pasa, lo dice el texto fijo.
    const cola = '\n\n' + (fvNorm(redaccion).indexOf(fvNorm(boton.nombre)) >= 0 ? fijo('derivacionAvisado') : derivacion);
    msg = conBoton(libre ? cqRecortarPie(conSaludo(redaccion), '', 1000 - cola.length) + cola : conSaludo(derivacion));
  } else if (motivo) {
    // Quien busca u ofrece algo que no está, en los turnos siguientes: si lo que quedó no dice quién lo atiende, se agrega.
    const cuerpo = motivo !== 'otra_busqueda' ? redaccion || fijo('modeloSinRedaccion') : fvNorm(redaccion).indexOf(fvNorm(boton.nombre)) >= 0 ? redaccion : [redaccion, boton.sinNumero].filter(Boolean).join('\n\n');
    msg = conBoton(cqRecortarPie(conSaludo(cuerpo), '', 1000));
  } else {
    msg = redaccion === '' ? conBoton(ficha.saludado ? fijo('modeloSinRedaccion') : fijo('saludo')) : revisado.quito ? conBoton(cqRecortarPie(conSaludo(redaccion), '', 1000)) : esTexto(conSaludo(redaccion));
  }

  const nuevas = (av.ids || []).concat(id ? [id] : []).filter((x, i, a) => ficha.consultadas.indexOf(x) < 0 && a.indexOf(x) === i);
  estado.propuesta = {
    propiedad: id || ficha.propiedad, consultadas: ficha.consultadas.concat(nuevas),
    nombre: datos.nombre || '', observaciones: datos.observaciones || '', derivados: deriva ? ficha.derivados.concat([clave]) : ficha.derivados,
    motivo: motivo || ficha.motivo, otraBusqueda: salida.otraBusqueda === true,
  };
  // La visita se guarda con su ítem; preguntar por otro no la mueve ni la borra.
  if (datos.quiereVisita === true || disponibilidad !== '') Object.assign(estado.propuesta, { quiereVisita: datos.quiereVisita === true, dia: datos.dia || '', horario: datos.horario || '', visitaDe: id });
  estado.hechos = { propiedad: id !== '', pregunta: salida.pregunta === true, quiereVisita: datos.quiereVisita === true, disponibilidad: disponibilidad !== '', derivado: motivo !== '', otraBusqueda: salida.otraBusqueda === true };
  estado.historial = { c: String(turno.textoCliente || ''), a: msg.texto };
}
if (avisoEnviado && !protegido) estado.propuesta.avisos = { n: ficha.avisos.n + 1, propiedad: String(av.propiedad || ''), disponibilidad: String(av.disponibilidad || '') };

const numero = prueba ? cnDigitos(cfg.telefonoDePrueba) : from;
if (!msg || numero === '') return sinSalida(estado);
msg.payload.to = numero;
return [{ json: {
  para: numero, destino: msg.para, payload: msg.payload, texto: msg.texto, respaldo: msg.respaldo, tipoReporte: msg.tipoReporte, evento: msg.evento || '',
  reportar: !prueba, phoneNumberId: cfg.phoneNumberId, waGraphVersion: cfg.waGraphVersion || 'v26.0', from: from, sinMensajes: false, estado: estado, ...tprItem(protegido),
} }];
