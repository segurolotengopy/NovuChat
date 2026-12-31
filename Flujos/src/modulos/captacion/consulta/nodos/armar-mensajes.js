// ARMAR MENSAJES (catálogo consultable): UN mensaje por turno, o ninguno. El modelo redacta; el código pone el documento y bloquea prohibiciones.
//   - con ficha: un documento con su pie (resumen, pregunta y aclaración); si Meta lo rechaza, el resumen en texto con el enlace a quien atiende;
//   - derivación y todo error del modelo: con el botón de contacto. Que se avisó solo se dice si «Enviar aviso» devolvió un id de Meta;
//   - ninguna promesa sin respaldo, negación de ser IA, cifra fuera del catálogo ni marca entre corchetes llega al cliente.
// No escribe la ficha: deja en el ítem lo que «Registrar turno» guarda DESPUÉS de saber qué se envió.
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
let msg = null;

if (puerta.ruta === 'suspendido') {
  msg = esTexto(puerta.texto);
} else if (puerta.ruta === 'uso_extendido') {
  // La pausa por Tomar no responde nada. El texto por defecto de la puerta común tutea: sale el del comercio.
  if (puerta.responder === true) msg = conBoton(fijo('usoExtendido') + (avisoEnviado ? ' ' + fijo('derivacionAvisado') : ''));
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
  const clave = cqClaveDeDerivacion(motivo, id, disponibilidad, datos.datosBusqueda);
  const deriva = motivo !== '' && ficha.derivados.indexOf(clave) < 0;
  const derivacion = !deriva ? '' : (!elegido ? boton.sinNumero : motivo === 'visita' && disponibilidad !== ''
    ? fijo('derivacionVisita', { PROPIEDAD: elegido.nombre, DISPONIBILIDAD: disponibilidad }) : fijo('derivacion', { PROPIEDAD: elegido.nombre }))
    + (avisoEnviado ? ' ' + fijo('derivacionAvisado') : '');

  // El texto del modelo, revisado: sin marcas, promesas, negación de ser IA, frases que prohíbe el comercio ni cifras ajenas a los ítems DE ESTE TURNO.
  // Cuentan también los que el texto nombra: una lista del catálogo vale aunque el modelo no haya anotado sus ID.
  const plano = ' ' + fvNorm(salida.texto) + ' ';
  const nombra = (p) => [p.nombre].concat(p.alias || []).some((x) => fvNorm(x).length > 5 && plano.indexOf(' ' + fvNorm(x) + ' ') >= 0);
  const delTurno = catalogo.filter((p) => p.id === id || (av.ids || []).indexOf(p.id) >= 0 || nombra(p));
  // Las cifras que admite el guion son las del INCRUSTADO: un guion en vivo no agrega montos permitidos.
  const guionIncrustado = [].concat(cqDato('promptVoz', cnNodo('Config base').first().json));
  const dicho = ficha.historial.map((h) => h.c).concat(String(turno.textoCliente || '')).join('\n');
  // Sin ítem y con una búsqueda (o un inmueble) propia del cliente, el texto puede repetir SU cifra: no es un precio del catálogo.
  const suya = salida.otraBusqueda === true && !elegido && delTurno.length === 0 ? ' ' + dicho : '';
  const permitido = JSON.stringify(delTurno.length ? delTurno : catalogo) + ' ' + guionIncrustado.join(' ') + suya;
  const opciones = { nombreNegocio: cfg.nombreNegocio, permitirMontos: true, enlacesPermitidos: [], sinPromesasDeAviso: true, textoDelCliente: turno.textoCliente, maximo: 1800 };
  const frases = (cqDatoOpcional('frasesProhibidasVoz') || []).map((x) => new RegExp(x));
  // «En esta lista» se confunde sin tildes con «está lista», que el filtro común prohíbe.
  const crudo = cqSinCifraDelCliente(cqMarcas(salida.texto, catalogo).texto, dicho, permitido).replace(/\b(en|de) esta lista\b/gi, '$1 este catálogo');
  // Una oración con una promesa o una frase que el comercio no usa se quita sola; antes tiraba la respuesta entera.
  const promete = (o) => frases.some((re) => re.test(fvNorm(o))) || CM_PROMESAS_USTED.test(fvNorm(o)) || ['promesa', 'promete_aviso'].indexOf(cmMotivoDeRechazo(o, opciones)) >= 0;
  let redaccion = cmRedaccionConOpciones(cqSinOraciones(crudo, promete), opciones, {
    promesasEnUsted: true, maxEmojis: 1, maxExclamaciones: 1, cobroAbierto: false, prohibidosNormalizados: frases,
    montosPermitidos: cqMontos(permitido).filter((x) => x.indexOf('bs:') === 0).map((x) => Number(x.slice(3))),
  });
  const fuente = item ? String((cqDatoOpcional('fichasPdf') || {})[item.id] || '') : '';
  const conDocumento = !!item && !!cqDocumento(item, fuente, '');
  if (redaccion !== '' && (NIEGA_IA_NORMALIZADO.test(cqNormDeUsted(fvNorm(redaccion))) || CM_AFIRMA.test(cqNormDeUsted(cmNorm(redaccion))) || cqSuplanta(cqNormDeUsted(fvNorm(redaccion)), boton.nombre)
    || cqAfirmaAviso(redaccion) || cqAfirmaCita(redaccion) || (!conDocumento && cqPrometeArchivo(redaccion)) || !cqCifrasValidas(redaccion, permitido) || cqPrecioCruzado(redaccion, delTurno.length ? delTurno : catalogo)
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
    // Se dice lo que el modelo respondió; el texto fijo queda para la visita (repite la disponibilidad) y para cuando no hay redacción.
    msg = conBoton(conSaludo(redaccion === '' || motivo === 'visita' ? derivacion : redaccion + (avisoEnviado ? '\n\n' + fijo('derivacionAvisado') : '')));
  } else if (motivo) {
    msg = conBoton(conSaludo(redaccion || fijo('modeloSinRedaccion')));
  } else {
    msg = redaccion === '' ? conBoton(ficha.saludado ? fijo('modeloSinRedaccion') : fijo('saludo')) : esTexto(conSaludo(redaccion));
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
if (avisoEnviado) estado.propuesta.avisos = { n: ficha.avisos.n + 1, propiedad: String(av.propiedad || ''), disponibilidad: String(av.disponibilidad || '') };

const numero = prueba ? cnDigitos(cfg.telefonoDePrueba) : from;
if (!msg || numero === '') return sinSalida(estado);
msg.payload.to = numero;
return [{ json: {
  para: numero, destino: msg.para, payload: msg.payload, texto: msg.texto, respaldo: msg.respaldo, tipoReporte: msg.tipoReporte, evento: msg.evento || '',
  reportar: !prueba, phoneNumberId: cfg.phoneNumberId, waGraphVersion: cfg.waGraphVersion || 'v26.0', from: from, sinMensajes: false, estado: estado,
} }];
