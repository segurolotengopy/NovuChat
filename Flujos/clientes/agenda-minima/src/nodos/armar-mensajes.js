// ARMAR MENSAJES: todo lo que sale por WhatsApp se arma ACA, con codigo, y sale un item
// por mensaje: {para, payload, texto, respaldo, tipoReporte, ...}. Tambien es el UNICO
// lugar donde se escribe el estado por telefono (`staticData`), al final del turno.
// LO QUE NUNCA HACE:
//   - confirmar una cita que el calendario no creo (la confirmacion la arma el codigo
//     con el dia y la hora del evento; el modelo no interviene);
//   - dejar salir un texto redactado por el modelo que nombre una hora que no este entre
//     los huecos calculados, que diga «no quedan horarios» habiendolos, que deje un hueco
//     («a las )»), que sea clinico, mencione el 168 o prometa algo que el flujo no cumple:
//     en esos casos se descarta la redaccion y se usa un texto fijo armado por codigo;
//   - ofrecer algo distinto de pasar con recepcion (aviso a recepcion MAS un boton que abre
//     su chat) cuando no sabe responder o algo falla.
// MODO PRUEBA: todo mensaje va a `telefonoDePrueba`, sea cual sea el destinatario, con el
// prefijo «[a recepción]» o «[al doctor]» cuando corresponde.
const base = cnPrimero('Candado') || cnPrimero('Comercio no operativo') || cnPrimero('Uso extendido') || {};
const cfg = cnCfg();
const t = cnPrimero('Interpretar entrada') || {};
const ahora = Number(t.ahoraMs) || Date.now();
const plan = String(base.plan || base.accion || 'nada');
const nombreNegocio = String(cfg.nombreNegocio || 'el negocio');
const rec = String(cfg.numeroRecepcionDigitos || '');
const doc = String(cfg.numeroDoctorDigitos || '');
const desdeDigitos = cnDigitos(t.from);
const msgs = [];
// La ventana de recepcion (core `apAnotarEntrante`): si quien escribe ES recepcion, se anota su ultimo mensaje entrante antes de armar nada.
let sdAv = null;
try { sdAv = $getWorkflowStaticData('global'); } catch (err) { sdAv = null; }
if (sdAv && rec && desdeDigitos === rec) apAnotarEntrante(sdAv, rec, ahora);
const errores = (base.errores || []).slice();

// ----------------------------------------------------------------- constructores
const cuerpoBase = (tipo) => ({ messaging_product: 'whatsapp', recipient_type: 'individual', to: '', type: tipo });
const mTexto = (cuerpo) => Object.assign(cuerpoBase('text'), { text: { preview_url: true, body: cnRecorte(cuerpo, 4000) } });
const mBotones = (cuerpo, botones) => Object.assign(cuerpoBase('interactive'), { interactive: {
  type: 'button', body: { text: cnRecorte(cuerpo, 1024) },
  action: { buttons: botones.slice(0, 3).map((b) => ({ type: 'reply', reply: { id: b.id, title: cnRecorte(b.title, 20) } })) },
} });
const mLista = (cuerpo, boton, titulo, filas) => Object.assign(cuerpoBase('interactive'), { interactive: {
  type: 'list', body: { text: cnRecorte(cuerpo, 1024) },
  action: { button: cnRecorte(boton, 20), sections: [{ title: cnRecorte(titulo, 24), rows: filas.slice(0, 10).map((f) => ({
    id: f.id, title: cnRecorte(f.title, 24), description: cnRecorte(f.description || '', 72) })) }] },
} });
const mEnlace = (cuerpo, texto, url) => Object.assign(cuerpoBase('interactive'), { interactive: {
  type: 'cta_url', body: { text: cnRecorte(cuerpo, 1024) },
  action: { name: 'cta_url', parameters: { display_text: cnRecorte(texto, 20), url: url } },
} });
const urlWa = (numero, saludo) => 'https://wa.me/' + numero + '?text=' + encodeURIComponent(saludo);
function agregar(para, payload, texto, respaldo, extra) {
  msgs.push(Object.assign({ para: para, payload: payload, texto: texto, respaldo: respaldo || texto }, extra || {}));
}

// Un mensaje AL PACIENTE con el boton que abre el chat de recepcion (o solo texto, si no hay numero).
function mensajeConBoton(numero, cuerpo, botonTexto, saludo, evento) {
  if (numero && numero !== desdeDigitos) {
    const url = urlWa(numero, saludo);
    agregar('paciente', mEnlace(cuerpo, botonTexto, url), cuerpo, cuerpo + agmT('\n\nEscríbele aquí: ') + url, { tipoReporte: 'interactive', evento: evento });
  } else {
    // Sin número (o el número es el del propio paciente): no hay botón, y el texto no lo nombra.
    const sinBoton = String(cuerpo || '').replace(/\s*Si prefieres? hablar con una persona del consultorio, to(?:ca|que) el bot[oó]n[^.!?]*[.!?]?/gi, '').replace(/\s*T[oó](ca|que)(le)? el bot[oó]n[^.!?]*[.!?]?/gi, '')
      .replace(/\s*tocando el bot[oó]n/gi, '').replace(/\s+([.,])/g, '$1').trim() || 'Eso lo coordina recepción.';
    agregar('paciente', mTexto(sinBoton), sinBoton, sinBoton, { tipoReporte: 'text', evento: evento });
  }
}
// PASAR CON RECEPCION = el aviso a recepcion MAS el boton para escribirle. Nada mas se ofrece.
function transferir(motivo, cuerpo) {
  mensajeConBoton(rec, cuerpo, 'Escribir a recepción', 'Hola, escribo desde el asistente de ' + nombreNegocio + '.', 'no_contactar');
  avisarARecepcion(motivo);
}
function avisarARecepcion(motivo) {
  if (!rec || rec === desdeDigitos) return; // un aviso nunca va al propio numero
  const aviso = '🔔 NovuChat (' + nombreNegocio + '): el cliente ' + (t.nombrePerfil || '') + ' (' + String(t.from || '') + ') necesita atención humana. Motivo: '
    + (motivo || 'no especificado') + '. Tomar el chat.';
  // AVISO CON PLANTILLA (22/11/2026, reclamo de Andres): Meta acepta un texto fuera de la ventana de 24 h con 200 y lo rechaza despues (131047), asi que se ELIGE antes de enviar: ventana de recepcion abierta
  // (23 h 30 min desde su ultimo mensaje, `sd.av.ventana`) = el texto de siempre; cerrada o desconocida y `plantillaAvisoRecepcion` APPROVED = la plantilla ({{1}} nombre, {{2}} telefono, {{3}} motivo; core `apElegirPlantilla`). Sin APPROVED, identico a antes.
  const plantilla = apElegirPlantilla(cfg, sdAv, rec, ahora, t.nombrePerfil, t.from, motivo || 'no especificado');
  if (plantilla) agregar('recepcion', plantilla, aviso, aviso, { tipoReporte: null });
  else agregar('recepcion', mTexto(aviso), aviso, aviso, { tipoReporte: null });
}
const conEmoji = (e) => (cfg.nivelEmojis === 'ninguno' ? '' : e + ' ');
// Negativa sin respaldo (core `ctNegativaSinRespaldo`, encendida por el dato `negativaSinRespaldo`): el modelo no niega lo que ningun dato respalda; se pasa con recepcion.
function niegaSinRespaldo(texto) {
  if (cfg.negativaSinRespaldo !== 'si') return false;
  const oraciones = (x) => String(x).split(/(?<=[.!?…])(?<!\b(?:Dr|Dra|Sr|Sra|Lic|Av)\.)\s+/).filter((o) => o.trim() !== '');
  return ctNegativaSinRespaldo(texto, { norm: cnNorm, oraciones: oraciones, temas: cnRegexDeLista(cfg.negativaSinRespaldoTemas), respaldos: cnRegexDeLista(cfg.negativaSinRespaldoRespaldos), consulta: base.texto || t.texto }).hay;
}

// ------------------------------------------------------- verificar lo que redacto el modelo
const CLINICO = /dosis|\bmg\b|\bml\b|gotas|paracetamol|ibuprofeno|amoxicilina|antibiotic|jarabe|medicamento|pastilla|receta medica|diagnostic|sintoma|tratamiento|remedio/;
const PROMESAS = /lo consulto|lo consultar[eé]|te aviso|te avisar[eé]|te avisamos|te llamamos|te llamar[eé]|te escribir[aá]n|te escribiremos|te contactar[eé]|nos comunicaremos|te confirmo luego|recepcion te|el doctor te/;
// Lo que el modelo NO puede afirmar (revisión de seguridad): que una cita quedó agendada, confirmada
// o reservada —eso solo lo dice el código después del candado—, ni negar ser una IA (prohibición 4).
const AFIRMA = /pago (fue )?(acreditad|verificad|confirmad)|recibimos (tu|su) pago|\b(qued[oa]|esta|estan) (agendad|confirmad|reservad|registrad|list|hech|fij)|\bagende\b|\breserve\b|\bte (agende|reserve)\b|confirm(o|ada|ado) (tu|la|su) cita|tu cita (ya )?(esta|quedo|queda)|no soy (una |un )?(ia|inteligencia|bot|robot|asistente virtual)|soy (una |un )?(persona|humana|humano)\b|soy (el |la )?(doctor|doctora|dr|dra)\b|soy (una |un |la |el )?(asistente|secretaria|recepcionista|ayudante|agente)( \w+)? (real|humana|humano|de verdad)\b/;
const NEGACION = /no (nos )?(quedan?|hay) (mas )?(horarios?|espacios?|turnos?|citas?|disponibilidad)|sin horarios|no tenemos (horarios|espacio|disponibilidad)|agenda (llena|completa)/;
function clavesDeHora(texto) {
  const claves = [];
  const t2 = String(texto);
  let m;
  const a = /\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/g;
  while ((m = a.exec(t2)) !== null) claves.push((Number(m[1]) % 12) + ':' + m[2]);
  const b = /\ba las? (\d{1,2})(?![:.]\d)\b/gi;
  while ((m = b.exec(t2)) !== null) claves.push((Number(m[1]) % 12) + ':00');
  const c = /\b(\d{1,2})\s*(?:am|pm|a\.m\.|p\.m\.)/gi;
  while ((m = c.exec(t2)) !== null) claves.push((Number(m[1]) % 12) + ':00');
  return claves;
}
function redaccionValida(texto, huecos, aviso) {
  const s = String(texto || '').normalize('NFKC').trim();
  if (!s || s.length > 900 || /^SIN_RESPUESTA/.test(s)) return false;
  const n = cnNorm(s);
  // Segunda forma: invisibles y braille como ESPACIO (no como nada), para reglas que parten por palabras.
  const n2 = cnNorm(s.replace(/[\p{Default_Ignorable_Code_Point}\p{Cf}\u2800]/gu, ' '));
  const algun = (re) => re.test(n) || re.test(n2);
  // Un invisible pegado a una letra (etiquetas, relleno hangul, braille vacio) es una evasion de las reglas de abajo: la redaccion cae a la ruta de codigo.
  // ZWJ y VS16 dentro de un emoji (familia, corazon) no tocan una letra y siguen pasando.
  const sAdy = s.replace(/(\p{Extended_Pictographic}[\u{1F3FB}-\u{1F3FF}]?)\uFE0F/gu, '$1').replace(/(\p{Extended_Pictographic}[\u{1F3FB}-\u{1F3FF}]?)\u200D(?=\p{Extended_Pictographic})/gu, '$1');
  if (/[\p{L}][\p{Default_Ignorable_Code_Point}\p{Cf}\u2800]|[\p{Default_Ignorable_Code_Point}\p{Cf}\u2800][\p{L}\s]/u.test(sAdy)) return false;
  // Un MONTO nunca sale de la redacción: el costo solo lo dice el código, con `respuestaCosto`, y solo si el
  // paciente lo pregunta (Andres, 30/09). Aunque `instruccionesExtra` lo nombre, el modelo no lo repite.
  if (/\b\d[\d.,]*\s*(bs|bolivianos?|usd|dolares)\b|\bbs\.?\s*\d|\$\s*\d/.test(n)) return false;
  if (algun(/\b168\b/) || algun(CLINICO) || algun(PROMESAS) || algun(AFIRMA)) return false;
  // PROHIBICIÓN 4 (nunca niega ser una IA): UNA sola regla, la de IDENTIDAD del FILTRO COMÚN del core (`NIEGA_IA_CORE`, derivada de `filtro-redaccion.js` al armar; no se copia).
  if (algun(NIEGA_IA_CORE)) return false;
  // A una pregunta de IDENTIDAD («¿eres el doctor?», «¿quién eres?») no se contesta empezando con «Sí».
  if (/\b(eres|es|sos) (el |la )?(doctor|doctora|dr|dra)\b|\bquien (eres|es)\b/.test(cnNorm(base.texto || '')) && /^\W*si\b/.test(n)) return false;
  if (huecos.length && !aviso && NEGACION.test(n)) return false;
  // R13: un hueco («a las )») nunca sale.
  if (/\(\s*\)|\ba las?\s*[).,;:!?]|\ba las?\s*$|\bde\s*\)|«\s*»|\{\{|undefined|null\b/.test(n)) return false;
  const propios = [String(cfg.direccionMaps || ''), String(cfg.instruccionesExtra || ''), String(cfg.mensajeRedes || '')].join(' ');
  const enlaces = String(texto || '').trim().match(/https?:\/\/\S+/gi) || [];
  if (enlaces.some((e) => propios.indexOf(e.replace(/[).,;:!?]+$/, '')) < 0)) return false;
  if (/\bh\|\d{4}/.test(s)) return false;
  // Ninguna hora que no este entre los huecos (ni entre los horarios del negocio).
  const permitidas = {};
  for (const h of huecos) { const hm = horaLocal(msDe(h.inicio)).split(':'); permitidas[(Number(hm[0]) % 12) + ':' + hm[1]] = true; }
  for (const k of clavesDeHora([String(cfg.horarioAtencion || ''), JSON.stringify(cfg.horario || {}), String(cfg.instruccionesExtra || '')].join(' '))) permitidas[k] = true;
  return clavesDeHora(s).every((k) => permitidas[k] === true);
}
// Pulido de la redaccion, en codigo (prueba real del 30/09 en n8n):
//  - P1: toda palabra de `nombreNegocio` que el modelo escriba con otros acentos o mayusculas («Andrés»
//    por «Andres») vuelve a la forma de la configuracion.
//  - El menu ya saludo: se quitan las oraciones iniciales de saludo o presentacion («¡Hola! Soy la asistente…»).
// Parte un texto en ORACIONES COMPLETAS; las abreviaturas de trato («Av.», «Dr.», «Nro.») no cierran oración.
function partirOraciones(texto) {
  const ABREV = /\b(Dr|Dra|Sr|Sra|Srta|Lic|Ing|Prof|Esp|Av|Edif|Of|No|Nro)\.$/i;
  const oraciones = [];
  for (const t of String(texto || '').trim().split(/(?<=[.!?…])\s+/)) {
    if (oraciones.length && ABREV.test(oraciones[oraciones.length - 1])) oraciones[oraciones.length - 1] += ' ' + t;
    else oraciones.push(t);
  }
  return oraciones;
}
// PÁRRAFOS LIMPIOS (10/12/2026, batería de Bellido): el modelo parte a veces una frase con un salto de línea («Puedes elegir\n entre…»,
// «12:00\n. Solo toca…»). Un salto simple dentro de un párrafo se vuelve espacio (y no deja espacio antes de la puntuación); se conservan
// el párrafo (línea en blanco), las listas (con o sin viñeta: la línea que empieza en mayúscula, cifra o emoji conserva su salto) y la línea tras «:». El código lo hace, no el prompt.
function parrafosLimpios(texto) {
  const BULLET = /^\s*([•*\-–]|\d+[.)])\s/;
  return String(texto || '').replace(/\r\n?/g, '\n').split(/\n[ \t]*\n+/).map((p) => {
    const lineas = p.split('\n').map((l) => l.trim()).filter((l) => l !== '');
    let r = lineas.length ? lineas[0] : '';
    for (let i = 1; i < lineas.length; i++) {
      // Se une solo si la línea siguiente sigue la frase (empieza en minúscula o con puntuación); cualquier otra es un renglón de lista o dato y conserva su salto.
      if (/^[.,;:!?)]/.test(lineas[i])) r += lineas[i];
      else if (/^\p{Ll}/u.test(lineas[i]) && !BULLET.test(lineas[i]) && !/:$/.test(r)) r += ' ' + lineas[i];
      else r += '\n' + lineas[i];
    }
    return r.replace(/[ \t]{2,}/g, ' ');
  }).filter((p) => p !== '').join('\n\n');
}
function pulirRedaccion(texto) {
  // Por ORACIONES COMPLETAS, nunca por trozos (HB1: cortar en el punto de «Dr.» dejaba «Andres Bellido y estoy aquí…»
  // al principio de la oferta). Las abreviaturas de trato no cierran oración.
  const oraciones = partirOraciones(parrafosLimpios(texto));
  // Fuera, al principio, toda oración que solo saluda o presenta: el menú ya saludó.
  const SALUDO = /^[¡!]?\s*(hola|buen[oa]s?\s+(d[ií]as|tardes|noches)|qu[eé] tal)\b/i;
  const PRESENTA = /\b(soy|somos)\s+(la|el|una|un|tu)\s+(asistente|secretaria|recepcionista)\b|\bestoy aqu[ií] para\b|\best(oy|amos) para (ayudarte|servirte)\b/i;
  while (oraciones.length > 1 && (SALUDO.test(oraciones[0]) || PRESENTA.test(oraciones[0]))) oraciones.shift();
  // Muletillas de apertura («Claro que sí,», «Por supuesto,»…): el texto sigue a una frase fija del código
  // (al mover: «Tu cita actual es…») y quedan incoherentes. Se quitan siempre.
  if (oraciones.length) oraciones[0] = oraciones[0].replace(/^[¡!]?\s*(claro que s[ií]|claro|por supuesto|con gusto|perfecto|listo|dale|genial)\s*[!,.:]+\s*/i, '');
  // Si una oración de saludo trae pegado lo útil («¡Hola! Tengo estos horarios…»), se quita solo la
  // interjección inicial, que termina en su propio signo.
  if (oraciones.length) oraciones[0] = oraciones[0].replace(/^[¡!]?\s*hola\s*[!.,]\s*/i, '');
  let t = oraciones.join(' ').trim();
  // P1: toda palabra de `nombreNegocio` escrita con otros acentos vuelve a la forma de la configuración.
  const sinTilde = (w) => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const palabras = String(cfg.nombreNegocio || '').split(/[^A-Za-zÀ-ÿ]+/).filter((w) => w.length >= 4);
  for (const w of palabras) {
    t = t.replace(/[A-Za-zÀ-ÿ]+/g, (x) => (x !== w && sinTilde(x) === sinTilde(w)) ? w : x);
  }
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}
// SIN INVITAR A ELEGIR SIN HORARIOS (10/12/2026, batería de Bellido, caso 7): la respuesta a una pregunta («¿cuánto dura?») no trae horarios; si el modelo
// la cierra invitando a elegir un turno («Puedes elegir tu turno cuando gustes»), el paciente no tiene qué elegir. El código quita SOLO la cláusula de
// invitación, que exige el verbo ligado a su objeto («elegir tu turno/hora/horario/día/fecha/momento»). Se quita únicamente si es limpio: (a) la invitación es
// toda la oración, o la abre y termina en «;» o «:» (queda lo que sigue), o (b) cierra la oración tras «, » o « y » de una afirmación completa. Si quitarla
// pudiera perder información o dejar una frase rota (condicionales, números, otra cláusula detrás), la oración queda como está: mejor la invitación que perder
// datos o mandar a recepción. Si no queda nada (la «respuesta» era solo la invitación), la respuesta no sirve y se transfiere.
function sinInvitacionAElegir(texto) {
  const VERBO = /\b(?:(?:ya\s+)?(?:puedes|puede|podr[aá]s|podemos)\s+)?(?:elegir|escoger|seleccionar|elige|escoge|selecciona)\s+(?:(?:tu|su|el|la|un|una|otro|otra|otros|otras)\s+)?(?:turno|turnos|horario|horarios|hora|horas|momento|d[ií]a|fecha)\b/i;
  const SUBORDINADA = /^[¡¿\s]*(si|cuando|para|aunque|mientras|como|porque)\b/i;
  const salida = [];
  for (const o of partirOraciones(texto)) {
    const m = VERBO.exec(o);
    if (!m) { salida.push(o); continue; }
    const pre = o.slice(0, m.index);
    const tras = o.slice(m.index + m[0].length);
    const corte = /[;:]/.exec(tras);
    const cola = corte ? tras.slice(0, corte.index) : tras;
    // La cola de la cláusula (hasta «;», «:» o el fin) no puede traer otra información.
    if (/[,\d]|\by\b/i.test(cola.replace(/[.!?…\s\p{Extended_Pictographic}\uFE0F]+$/u, ''))) { salida.push(o); continue; }
    if (/^[¡\s\p{Extended_Pictographic}\uFE0F]*$/u.test(pre)) {
      if (corte) {
        const resto = tras.slice(corte.index + 1).trim();
        if (resto) salida.push(resto.charAt(0).toUpperCase() + resto.slice(1));
      }
      continue;
    }
    const union = /(,\s*(y\s+)?|\s+y\s+)$/i;
    if (!corte && !SUBORDINADA.test(pre) && union.test(pre) && pre.replace(/[^\p{L}]/gu, '').length >= 12) {
      salida.push(pre.replace(union, '').trim().replace(/[.!?…]+$/, '') + '.');
      continue;
    }
    salida.push(o);
  }
  // Un emoji suelto no es una respuesta.
  return salida.join(' ').replace(/^[\s\p{Extended_Pictographic}\uFE0F]+$/u, '').trim();
}
// El menú de cuatro filas, con el cuerpo que se le pase (el saludo, una respuesta más «¿En qué más te ayudo?»,
// o el aviso de una imagen). Un solo mensaje.
function menu(cuerpo) {
  const c = cnRecorte(String(cuerpo || ''), 1024);
  const filas = [
    { id: 'emergencia', title: 'Emergencia', description: agmT('Te comunico ahora con una persona') },
    { id: 'control_recien_nacido', title: 'Recién nacido', description: 'Control del recién nacido o menor de 2 meses' },
    { id: 'control_nino_sano', title: 'Control niño sano', description: 'Control de crecimiento, desde los 2 meses' },
    { id: 'vacunas_otros', title: 'Vacunas y otros', description: agmT('Te paso directo con el doctor') },
  ];
  agregar('paciente', mLista(c, 'Ver opciones', agmT('¿Qué necesitas?'), filas), c,
    c + agmT('\n\nRespóndeme «emergencia», «recién nacido», «niño sano» o «vacunas».'), { tipoReporte: 'interactive' });
}
// Las respuestas a las preguntas sencillas salen de la configuración; sin texto configurado, null (transfiere).
// Enlaces que salen de la CONFIGURACIÓN (nunca del código común): el mapa (`direccionMaps`, que `Config del negocio`
// valida o completa desde `instruccionesExtra`) y el Instagram de las redes (`mensajeRedes`).
function enlaceDe(texto, re) { const m = String(texto || '').match(re); return m ? m[0].replace(/[).,;:!?»]+$/, '') : ''; }
const MAPA = String(cfg.direccionMaps || '').trim(); // ya filtrado en `Config del negocio`
const INSTAGRAM = enlaceDe(cfg.mensajeRedes, /https:\/\/(www\.)?instagram\.com\/[^\s"'<>»]+/i);
function respuestaFija(clave) {
  if (clave === 'identidad_foto') {
    const nombre = String(cfg.nombreNegocio || '').split(/\s+[—–-]\s+/)[0].trim();
    const de = /^dra\b/i.test(nombre) ? 'de la ' : (/^dr\b/i.test(nombre) ? 'del ' : 'de ');
    return agmT('No puedo reconocer personas en las fotos') + (INSTAGRAM && nombre ? agmT(', pero en las redes ') + de + nombre + agmT(' puedes verlo: ') + INSTAGRAM + '.' : '.')
      + agmT(' ¿Te ayudo a agendar una cita o necesitas otra cosa?');
  }
  if (clave === 'servicios') return String(cfg.respuestaServicios || '').trim() || null;
  if (clave === 'costo') return String(cfg.respuestaCosto || '').trim() || null;
  if (clave === 'direccion') {
    if (!cfg.direccion) return null;
    return agmT('Estamos en ') + cfg.direccion + '.' + (MAPA ? '\nMapa: ' + MAPA : '');
  }
  if (clave === 'horario') {
    const h = String(cfg.horarioAtencion || '').trim();
    if (h && !h.startsWith('REEMPLAZAR_')) return agmT('Nuestro horario de atención: ') + h + '.';
    // El horario día por día solo si vino del PANEL: el del respaldo es ficticio (revisión de seguridad).
    if (!(cfg.configDeLaConsola === true && cfg.horarioDelPanel === true)) return null;
    const DIAS = [['lun', 'lunes'], ['mar', 'martes'], ['mie', 'miércoles'], ['jue', 'jueves'], ['vie', 'viernes'], ['sab', 'sábado'], ['dom', 'domingo']];
    const hoyMs = Number(t.ahoraMs) || Date.now();
    const lineas = [];
    for (let i = 0; i < 7; i++) {
      const fecha = sumarDias(fechaLocal(hoyMs), i);
      const tramos = tramosDelDia(cfg.horario || {}, fecha);
      const dia = DIAS.find((d) => diaDeLaSemana(fecha).startsWith(d[1].slice(0, 3)));
      lineas.push({ orden: DIAS.indexOf(dia), texto: (dia ? dia[1] : diaDeLaSemana(fecha)) + ': ' + (tramos.length ? tramos.map((x) => x.desde + ' a ' + x.hasta).join(' y ') : 'cerrado') });
    }
    lineas.sort((a, b) => a.orden - b.orden);
    return agmT('Nuestro horario de atención:\n') + lineas.map((l) => l.texto).join('\n');
  }
  return null;
}
// RED DE LA CLASE «promesa de recepcion sin boton» (23/10): si lo que el modelo redacto manda al paciente a recepcion,
// al consultorio o al doctor, o dice «necesita verse», y saldria como texto plano (sin el boton que abre el chat),
// es una promesa sin respaldo. Es lo que el TEXTO ofrece, no una lista de sintomas. Palabras enteras, con `cnNorm`.
const MENCION_DE_RECEPCION = /\brecepcion\b|\bnecesita(n)? verse\b|(?<!\b(se|me|te|lo|le|nos) )\b(comunic(ate|arte|arse|ese)|escrib(e|ele|enos|ir|irle)|llam(a|ale|anos|ar|e|es)|contact(a|ale|anos|ar))\b[^.!?\n]{0,25}\b(con|al|a)\s+(el |la |los |las |tu |su |nuestro |nuestra )?(consultorio|doctor|doctora|dr|dra|pediatra)\b/;
function prometeRecepcion(texto) {
  const s = String(texto || '').normalize('NFKC');
  const n = cnNorm(s);
  const n2 = cnNorm(s.replace(/[\p{Default_Ignorable_Code_Point}\p{Cf}\u2800]/gu, ' '));
  return MENCION_DE_RECEPCION.test(n) || MENCION_DE_RECEPCION.test(n2);
}
// El ENCABEZADO de una oferta (frase + servicio + dia) lo pone el codigo cuando la redaccion trae horas sin el (23/10): el modelo escribio
// solo una carita y las horas. La redaccion «lo trae» si nombra los horarios y el dia de algun hueco.
function encabezadoDeOferta(o, srvTxt) {
  const fechas = [];
  for (const h of o.huecos) { const f = fechaLocal(msDe(h.inicio)); if (fechas.indexOf(f) < 0) fechas.push(f); }
  let dia = '';
  if (fechas.length === 1) {
    const p = fechas[0].split('-').map(Number);
    dia = ' el ' + diaDeLaSemana(fechas[0]) + ' ' + p[2] + ' de ' + AGM_MESES[p[1] - 1];
  }
  return agmT('Estos son los horarios disponibles para ') + srvTxt + dia + ':';
}
function traeEncabezado(redactado, o) {
  const n = cnNorm(redactado);
  if (!/\bhorarios?\b|\bdisponibilidad\b|\bdisponibles?\b/.test(n)) return false;
  const hoy = fechaLocal(ahora);
  const manana = sumarDias(hoy, 1);
  return o.huecos.some((h) => {
    const f = fechaLocal(msDe(h.inicio));
    const p = f.split('-').map(Number);
    if (n.indexOf(cnNorm(diaDeLaSemana(f))) >= 0) return true;
    if (new RegExp('(^|[^0-9])' + p[2] + ' de ' + AGM_MESES[p[1] - 1] + '\\b').test(n)) return true;
    // «hoy» y «mañana» solo cuentan como DIA si el hueco cae ese dia; «en la mañana» es una franja.
    if (f === hoy && /\bhoy\b/.test(n)) return true;
    return f === manana && /(?<!\b(la|de) )\bmanana\b/.test(n);
  });
}
// Los textos fijos, armados con los huecos reales, para cuando la redaccion no sirve.
function textoFijoDeOferta(o, srvTxt) {
  const intro = {
    dia_lleno: agmT(o.franjaLlena ? 'Ese día ya no queda espacio en esa franja. Tengo estos horarios:' : 'Ese día ya no queda espacio. Los horarios más cercanos son:'),
    dia_cerrado: agmT('Ese día no atendemos. Los horarios más cercanos son:'),
    fecha_pasada: agmT('Esa fecha ya pasó. Estos son los próximos horarios disponibles:'),
    hora_ocupada: agmT('A esa hora no está disponible. Las más cercanas son:'),
    hora_propia: agmT('Esa hora ya es la de tu cita actual. Estas son otras opciones:'),
    hueco_perdido: agmT('Ese horario ya no está disponible. Estos son los más cercanos:'),
    sin_dos_seguidos: agmT('Para los dos hermanos necesito dos horarios seguidos de ') + (Number(cfg.duracionPorDefectoMin) > 0 ? Number(cfg.duracionPorDefectoMin) : 30) + agmT(' minutos, y ese ya no los tiene. Estos sí:'),
    cruce: agmT('Ese horario se ocupó justo ahora y no pude dejar tu cita. Estos son los más cercanos:'),
  }[o.aviso] || (agmT('Estos son los horarios más cercanos para ') + srvTxt + ':');
  return intro + '\n' + o.huecos.map((h) => '• ' + textoDeFecha(h.inicio)).join('\n') + agmT('\n\nToca el horario que prefieras.');
}
function botonesDeHuecos(huecos, servicio) {
  const out = [];
  for (const h of huecos) {
    const id = idDeBoton('h', { inicio: h.inicio, servicio: servicio });
    if (id) out.push({ id: id, title: h.etiqueta || etiquetaDeHueco(h.inicio) });
  }
  return out;
}
function respaldoDeBotones(cuerpo, botones) {
  const lista = botones.map((b) => '• ' + b.title).join('\n');
  return cuerpo + (lista ? '\n\n' + lista : '') + (rec ? agmT('\n\nSi no ves los botones, escríbele directo a recepción: ') + urlWa(rec, 'Hola, escribo desde el asistente de ' + nombreNegocio + '.') : '');
}

// ================================================================== segun el plan
const srv = base.estado && base.estado.servicio ? base.estado.servicio : (base.params && base.params.servicio) || null;
const srvTxt = CN_NOMBRE_SERVICIO[srv] || agmT('tu consulta');
const params = base.params || {};
let deshacerFallo = false;
let ofertaNoMostrada = false; // se transfirio desde una oferta: el estado no puede quedar «ofreciendo_huecos»

function ofertaConBotones(o, cuerpo, servicio) {
  const botones = botonesDeHuecos(o.huecos, servicio);
  if (!botones.length) return false;
  agregar('paciente', mBotones(cuerpo, botones), cuerpo, respaldoDeBotones(cuerpo, botones), { tipoReporte: 'interactive', evento: 'horarios_ofrecidos' });
  return true;
}

switch (plan) {
  case 'nada':
    break;

  case 'suspendido':
    agregar('paciente', mTexto(base.texto), base.texto, base.texto, { tipoReporte: 'text' });
    break;

  case 'uso_extendido':
    if (base.responder) agregar('paciente', mTexto(base.texto), base.texto, base.texto, { tipoReporte: 'text', evento: base.transferir ? 'no_contactar' : undefined });
    if (base.transferir) avisarARecepcion(base.motivo);
    break;

  // La BAJA (pieza común del core `baja.js`): UN texto fijo, sin saludo, sin botón y sin aviso; ni el menú ni el modelo. 0 mensajes agregados: reemplaza la respuesta del turno. Si fue una nota de voz, el entrante
  // iba sin texto y no marcó nada: el `no_contactar` viaja en el reporte de ESTE mensaje saliente (confirmar sin registrar está prohibido). No toca citas.
  case 'baja': {
    const textoBaja = agmT(bjTextoBaja(undefined));
    agregar('paciente', mTexto(textoBaja), textoBaja, textoBaja, { tipoReporte: 'text', evento: base.porVoz === true ? 'no_contactar' : undefined });
    break;
  }

  case 'menu': {
    menu(params.preguntaServicio === true ? agmT('¿Para qué servicio es la cita? Elige una opción:') : (String(cfg.mensajeMenu || '').trim() || agmT('¿Qué necesitas hoy?')));
    break;
  }

  // Preguntas sencillas respondidas por código, con textos de la CONFIGURACIÓN (nunca del código común).
  case 'respuesta_fija': {
    // IDENTIDAD («¿eres una persona / un bot / una IA?»): texto FIJO por código, sin modelo (prohibición 4: nunca niega ser una IA). Se presenta como asistente virtual con IA y ofrece
    // seguir o pasar con recepción (el botón); si no hay número de recepción distinto del paciente, el botón se omite y el texto no lo nombra (`mensajeConBoton`). 0 mensajes agregados: reemplaza el que redactaba el modelo.
    if (params.clave === 'identidad_ia') {
      const de = String(cfg.nombreNegocio || '').split(/\s+[—–-]\s+/)[0].trim();
      const quien = 'Soy la asistente virtual' + (de ? ' de ' + de : '') + agmT(', una inteligencia artificial (IA). Puedo ayudarte a agendar, cancelar o mover una cita y responder dudas sencillas. ¿Seguimos?');
      if (params.conMenu) { menu(quien); break; }   // primer mensaje: sale con el menú, como las demás respuestas fijas (sigue siendo UN mensaje)
      // La oferta de recepción es su propia frase: solo existe si hay botón (número de recepción distinto del paciente).
      mensajeConBoton(rec, quien + agmT(' Si prefieres hablar con una persona del consultorio, toca el botón y le escribes directo.'),
        'Escribir a recepción', 'Hola, escribo desde el asistente de ' + nombreNegocio + '.');
      break;
    }
    const r = respuestaFija(params.clave);
    if (!r) {
      transferir('el paciente preguntó algo que el asistente no tiene en la configuración (' + String(params.clave || '') + ')',
        agmT('Eso te lo responde recepción. Escríbele directo tocando el botón.'));
      break;
    }
    if (params.conMenu) menu(r + agmT('\n\n¿En qué más te ayudo?'));
    else agregar('paciente', mTexto(r), r, r, { tipoReporte: 'text' });
    break;
  }

  case 'imagen_sin_texto': {
    // El módulo común de medios clasifica la imagen. Consultorio pediátrico: de una FOTO o un documento de salud no se
    // repite ningún detalle (puede ser clínico); solo se dice qué tipo de cosa se recibió y que por este chat no se valora.
    // La frase de lo que se ve solo se usa en una captura de pantalla. No se ofrece nada que el flujo no cumpla.
    const cat = String(base.categoriaMedio || '');
    // La frase del modelo de visión ya trae su punto: se le quita para no decir «..» (humo del 07/11).
    const ve = cat === 'captura_de_pantalla' ? String(base.descripcionMedio || '').trim().replace(/[\s.]+$/, '') : '';
    // Una captura de MAPA o de ubicación: no se valora, se responde con lo que el negocio configuró (dirección y mapa). No se afirma
    // que sea SU consultorio (la descripción no lleva nombres): se dice «si buscas nuestro consultorio, estamos en…».
    const esMapa = /\b(mapa|ubicacion|direccion)\b/.test(cnNorm(ve));
    if (esMapa && cfg.direccion) menu(agmT('Recibí tu captura del mapa. Si buscas nuestro consultorio, estamos en ') + cfg.direccion + '.' + (MAPA ? '\nMapa: ' + MAPA : '') + agmT('\n¿Quieres agendar una cita o necesitas otra cosa?'));
    else if (cat === 'foto') menu(agmT('Recibí tu foto. Por este chat no puedo valorarla. ¿Qué necesitas?'));
    else if (cat === 'captura_de_pantalla') menu(agmT('Recibí tu captura') + (ve ? ': ' + ve : '') + agmT('. Por este chat no puedo valorarla. ¿Qué necesitas?'));
    else menu(agmT('Recibí tu imagen. ¿Qué necesitas?'));
    break;
  }

  case 'emergencia': {
    // P3: solo el boton a recepcion y «ya le avise al doctor», con el texto de la configuracion.
    // Sin el 168 y sin consejos. El mensaje al paciente es el mismo salga como salga el aviso.
    let cuerpo = String(cfg.mensajeEmergencia || '').trim();
    if (!cuerpo || /\b168\b/.test(cuerpo)) cuerpo = agmT('Comunícate AHORA con recepción tocando el botón. Ya le avisé al doctor.');
    const hayDoctor = !!doc && doc !== desdeDigitos;
    if (!hayDoctor) {
      // Sin número del doctor no se afirma un aviso que no sale (revisión de seguridad): se quita la
      // frase y el aviso va a recepción, marcado EMERGENCIA.
      cuerpo = cuerpo.replace(/\s*ya le avis[eé] al doctor\.?/i, '').trim() || agmT('Comunícate AHORA con recepción tocando el botón.');
    }
    mensajeConBoton(rec, cuerpo, 'Escribir a recepción', 'EMERGENCIA: escribo desde el asistente de ' + nombreNegocio + '.');
    if (!hayDoctor) avisarARecepcion('EMERGENCIA: el paciente pidió ayuda urgente y el asistente no tiene el número del doctor para avisarle');
    if (hayDoctor) {
      // Lo escrito: el texto, o el pie (caption) de una imagen o documento (se procesan como texto).
      const tocoBoton = t.tipo === 'interactive' || t.tipo === 'button';
      const escrito = (tocoBoton ? '' : String(base.texto || t.texto || '')).trim().replace(/\s+/g, ' ').slice(0, 300);
      const alerta = '🚨 EMERGENCIA en el asistente\nPaciente: ' + (t.nombrePerfil || 'sin nombre') + ' · +' + String(t.from || '')
        + (escrito ? '\nEscribió: «' + escrito + '»' : '\nTocó el botón de emergencia sin escribir nada.')
        + '\nSe le indicó comunicarse con recepción.';
      // Una variable de plantilla no admite saltos de linea ni mas de cuatro espacios seguidos, y no puede ir vacia.
      const variable = (v, max) => { const s = String(v === undefined || v === null ? '' : v).replace(/[\r\n\t]+/g, ' · ').replace(/\s{2,}/g, ' ').trim(); return (s || 'no indicado').slice(0, max || 200); };
      const plantilla = Object.assign(cuerpoBase('template'), { template: { name: 'alerta_emergencia', language: { code: 'es' }, components: [{ type: 'body', parameters: [
        { type: 'text', text: variable(t.nombrePerfil || 'sin nombre', 60) },
        { type: 'text', text: variable(t.from, 20) },
        { type: 'text', text: variable(escrito || 'tocó el botón de emergencia sin escribir nada') },
      ] }] } });
      agregar('doctor', plantilla, alerta, alerta, { tipoReporte: null });
    }
    break;
  }

  case 'contacto_doctor':
  case 'contacto_recepcion': {
    const aDoctor = plan === 'contacto_doctor';
    const numero = aDoctor ? doc : rec;
    const cuerpo = String(aDoctor ? cfg.mensajeContactoDoctor : cfg.mensajeContactoRecepcion || '').trim()
      || agmT('Para eso te atiende una persona del consultorio. Tócale el botón y le escribes directo.');
    if (!numero || numero === desdeDigitos) avisarARecepcion(aDoctor ? 'el paciente pidió hablar con el doctor (vacunas u otros) y el asistente no tiene el número del doctor' : 'el paciente pidió hablar con recepción');
    mensajeConBoton(numero, cuerpo, aDoctor ? 'Escribir al doctor' : 'Escribir a recepción',
      aDoctor ? 'Hola doctor, escribo desde su asistente virtual.' : 'Hola, escribo desde el asistente de ' + nombreNegocio + '.');
    break;
  }

  case 'derivar_medio':
    transferir('el paciente envió un mensaje que este canal no lee (foto, archivo u otro)',
      agmT((t.tipo === 'document' ? 'Recibí tu archivo. ' : '')
      + 'Puedo ayudarte a agendar, cancelar o mover tu cita por escrito o con una nota de voz. Para otra cosa, toca el botón y escríbele a recepción.'));
    break;

  case 'consulta_clinica':
    // Pregunta de salud: no se orienta. Lo único que se ofrece es pasar con recepción, que es aviso + botón (política «solo se ofrece lo que se cumple»).
    // Un aviso de salud a recepción por teléfono cada 24 h (decisión de Andres, 06/11/2026): los siguientes mensajes con síntoma solo reciben el botón.
    // El estado por teléfono vence a los 30 min, así que la hora del último aviso vive aparte, en `avisosSalud` (se poda a las 24 h).
    {
      const cuerpoClinico = agmT('Esa consulta la debe ver el doctor y yo no puedo orientarte sobre salud. Para hacérsela, escríbele a recepción tocando el botón.');
      let sdAviso = null;
      try { sdAviso = $getWorkflowStaticData('global'); } catch (err) { sdAviso = null; }
      const claveAviso = String(t.from || '');
      const prevAviso = sdAviso && sdAviso.avisosSalud && typeof sdAviso.avisosSalud === 'object' ? Number(sdAviso.avisosSalud[claveAviso] || 0) : 0;
      if (prevAviso > 0 && ahora - prevAviso < 24 * 3600 * 1000) {
        mensajeConBoton(rec, cuerpoClinico, 'Escribir a recepción', 'Hola, escribo desde el asistente de ' + nombreNegocio + '.', 'no_contactar');
      } else {
        transferir('el paciente hizo una consulta de salud que el asistente no responde', cuerpoClinico);
        if (sdAviso && cfg.modoPrueba !== true && cnClaveValida(claveAviso) && rec && rec !== desdeDigitos) {
          if (!sdAviso.avisosSalud || typeof sdAviso.avisosSalud !== 'object') sdAviso.avisosSalud = {};
          for (const k of Object.keys(sdAviso.avisosSalud)) { if (!(ahora - Number(sdAviso.avisosSalud[k] || 0) < 24 * 3600 * 1000)) delete sdAviso.avisosSalud[k]; }
          sdAviso.avisosSalud[claveAviso] = ahora;
        }
      }
    }
    break;

  case 'audio_ilegible': {
    const cuerpo = base.audioMuyLargo
      ? agmT('Tu nota de voz es muy larga para escucharla entera. ¿Me cuentas lo esencial por escrito o en un audio más corto?')
      : agmT('No pude escuchar bien tu nota de voz. ¿Me lo puedes escribir?');
    agregar('paciente', mTexto(cuerpo), cuerpo, cuerpo, { tipoReporte: 'text' });
    break;
  }

  case 'pedir_boton': {
    const ult = ((base.estadoPrevio && base.estadoPrevio.ultimaOferta) || []).map((iso) => ({ inicio: iso, etiqueta: etiquetaDeHueco(iso) }));
    const cuerpo = agmT('Para agendar toca uno de los horarios de abajo; escribir «sí» o «ya» no alcanza. Si ninguno te sirve, dime qué día y a qué hora prefieres.');
    if (!ofertaConBotones({ huecos: ult }, cuerpo, srv || 'control_nino_sano')) {
      agregar('paciente', mTexto(cuerpo), cuerpo, cuerpo, { tipoReporte: 'text' });
    }
    break;
  }

  case 'pedir_nombre': {
    const cuerpo = params.dos
      ? agmT('Escribe el nombre completo de los dos niños, con sus apellidos.')
      : (params.faltaApellido
        ? agmT('Necesito el nombre y el apellido para dejar la cita. ¿Cómo se llama el niño o la niña, con sus apellidos?')
        : agmT('¿Cómo se llama el niño o la niña? Escribe nombre y apellidos. Si son dos hermanos, escribe los dos nombres.'));
    agregar('paciente', mTexto(cuerpo), cuerpo, cuerpo, { tipoReporte: 'text' });
    break;
  }

  case 'ofrecer':
  case 'responder': {
    const o = base.oferta || { huecos: [], aviso: null, franjaLlena: false };
    const pregunta = params.pregunta || null;
    let redactado = base.redactar ? pulirRedaccion(cnTextoDeGemini(cnPrimero('Redactar'))) : '';
    // La respuesta a una pregunta (sin horarios) no invita a elegir un turno; con horarios (`ofrecer`) la invitación es legítima.
    if (plan === 'responder' && redactado) redactado = sinInvitacionAElegir(redactado);
    const valida = redactado !== '' && redaccionValida(redactado, o.huecos, o.aviso);
    if (pregunta && !valida) {
      // La respuesta no esta en la configuracion (o el modelo no dio una que sirva): a una persona.
      transferir('el paciente preguntó algo que el asistente no puede responder: «' + cnRecorte(pregunta, 200) + '»',
        agmT('Esa consulta no la puedo resolver por este chat. Escríbele directo a recepción tocando el botón.'));
      break;
    }
    // Solo se evalua si esa redaccion de verdad sale: con aviso (sin pregunta) o fuera de rango sale el texto fijo con botones (23/10).
    if (valida && !(plan === 'ofrecer' && o.aviso && (o.aviso === 'fuera_de_rango' || !pregunta)) && niegaSinRespaldo(redactado)) {
      if (plan === 'ofrecer') ofertaNoMostrada = true;
      transferir('el asistente iba a negar algo que no está en sus datos; el paciente escribió: «' + cnRecorte(base.texto || t.texto || '', 200) + '»', agmT('Recepción confirma ese detalle con gusto. Escríbele directo tocando el botón.'));
      break;
    }
    // Promesa sin respaldo: la redaccion manda a recepcion y saldria sin el boton. Se cumple (aviso + boton); solo se evalua si ese texto de verdad sale (23/10).
    const remiteARecepcion = valida && prometeRecepcion(redactado);
    const transferirPorRemision = () => { if (plan === 'ofrecer') ofertaNoMostrada = true; transferir('la respuesta redactada remitía a recepción sin botón' + (pregunta ? '; pregunta del paciente: «' + cnRecorte(pregunta, 200) + '»' : ''),
      agmT('Esa consulta no la puedo resolver por este chat. Escríbele directo a recepción tocando el botón.')); };
    if (plan === 'responder') {
      if (remiteARecepcion) { transferirPorRemision(); break; }
      agregar('paciente', mTexto(redactado), redactado, redactado, { tipoReporte: 'text' });
      break;
    }
    if (o.aviso === 'fuera_de_rango') {
      const dias = Number(cfg.anticipacionMaximaDias) || 60;
      const cuerpo = agmT('Solo agendamos con hasta ') + dias + agmT(' días de anticipación. ¿Para qué otra fecha te sirve?');
      agregar('paciente', mTexto(cuerpo), cuerpo, cuerpo, { tipoReporte: 'text' });
      break;
    }
    let sale = valida && !(o.aviso && !pregunta);
    if (sale && remiteARecepcion) {
      // Una oferta con horarios no pierde sus botones por una mencion de paso a recepcion: sale el texto fijo.
      // Sin horarios, o si dice «necesita verse», se transfiere.
      if (!o.huecos.length || /\bnecesita(n)? verse\b/.test(cnNorm(redactado))) { transferirPorRemision(); break; }
      sale = false;
    }
    let cuerpo = sale ? redactado : textoFijoDeOferta(o, srvTxt);
    // Si la redaccion trae horas sin encabezado, el codigo antepone el suyo (frase, servicio y dia).
    if (cuerpo === redactado && o.huecos.length && clavesDeHora(redactado).length && !traeEncabezado(redactado, o)) cuerpo = encabezadoDeOferta(o, srvTxt) + '\n\n' + redactado;
    // HB3: al mover, el paciente ve cuál es su cita actual y que no la pierde (incidente #7659).
    const mov = base.estado && base.estado.moverId && base.estado.moverInicio ? base.estado : null;
    if (mov) {
      const aviso = agmT('Tu cita actual es el ') + textoDeFecha(mov.moverInicio) + agmT('. Elige la nueva hora y la cambio: ')
        + 'la actual se mantiene hasta que la nueva quede confirmada.';
      cuerpo = (aviso + '\n\n' + cuerpo).length <= 1000 ? aviso + '\n\n' + cuerpo
        : aviso + agmT('\n\nEstos son los horarios libres; toca el que prefieras.');
    }
    if (!ofertaConBotones(o, cuerpo, srv || (params.servicio) || 'control_nino_sano')) {
      transferir('no se pudo armar una oferta de horarios', agmT('No encuentro horarios para ofrecerte por este chat. Escríbele directo a recepción tocando el botón.'));
    }
    break;
  }

  case 'cruce': {
    // El candado deshizo la cita propia: con cruce real se ofrece de nuevo; sin él (relectura fallida o evento no visible) no se sabe por que y no se dice «se ocupo».
    if (base.sinComprobar && !(base.cruzaCon || []).length) { ofertaNoMostrada = true; transferir('la cita se deshizo porque no se pudo comprobar en el calendario (' + errores.join('; ') + ')', agmT('Tuve un problema técnico y tu cita quedó sin agendar. Escríbele directo a recepción tocando el botón.')); break; }
    const o = base.oferta || { huecos: [] }; o.aviso = 'cruce';
    if (!o.huecos.length || !ofertaConBotones(o, textoFijoDeOferta(o, srvTxt), srv || 'control_nino_sano')) {
      transferir('la cita se cruzó con otra y se deshizo; no se pudo volver a ofrecer',
        agmT('Ese horario se ocupó justo ahora y no pude dejar tu cita. Escríbele directo a recepción tocando el botón.'));
    }
    break;
  }

  case 'listar': {
    const modo = params.modo === 'm' ? 'm' : 'c';
    const verbo = modo === 'm' ? 'Mover' : 'Cancelar';
    const filas = (base.citas || []).map((c) => ({ c: c, id: idDeBoton(modo, { id: c.id }) })).filter((x) => x.id);
    if (!filas.length) { transferir('no se pudo listar sus citas', agmT('No pude mostrarte tus citas. Escríbele directo a recepción tocando el botón.')); break; }
    const detalle = filas.map((x) => '• ' + textoDeFecha(x.c.inicio)).join('\n');
    const cuerpo = (params.noEntendi
      ? agmT('No te entendí bien cuál de tus citas. ') + (filas.length === 1 ? agmT('Toca el botón, o dime el día y la hora:') : agmT('Toca una, o dime el día y la hora de la que quieres ') + (modo === 'm' ? 'mover' : 'cancelar') + ':')
      : (modo === 'm' ? agmT('¿Cuál de tus citas quieres mover?') : (filas.length === 1 ? agmT('Esta es tu cita. Para cancelarla, toca el botón:') : agmT('¿Cuál de tus citas quieres cancelar?'))))
      + '\n' + detalle;
    if (filas.length <= 3) {
      const botones = filas.map((x) => ({ id: x.id, title: verbo + ' ' + x.c.etiqueta }));
      agregar('paciente', mBotones(cuerpo, botones), cuerpo, respaldoDeBotones(cuerpo, botones), { tipoReporte: 'interactive' });
    } else {
      const lista = filas.map((x) => ({ id: x.id, title: verbo + ' ' + x.c.etiqueta, description: x.c.titulo }));
      agregar('paciente', mLista(cuerpo, 'Ver mis citas', agmT('Tus citas'), lista), cuerpo, cuerpo, { tipoReporte: 'interactive' });
    }
    break;
  }

  case 'sin_citas':
    transferir(params.motivo || 'no encontró sus citas',
      agmT('No encuentro ninguna cita registrada con este número de WhatsApp. Si crees que es un error, escríbele directo a recepción tocando el botón.'));
    break;

  case 'cancelar': {
    const b = cnPrimero('Borrar evento');
    if (!b || b.error) {
      errores.push('no se pudo borrar la cita del calendario');
      transferir('no se pudo cancelar la cita en el calendario', agmT('No pude cancelar tu cita. Escríbele directo a recepción tocando el botón.'));
      break;
    }
    const c = base.cancelada || {};
    const cuerpo = conEmoji('✅') + agmT('Listo, cancelé tu cita del ') + textoDeFecha(c.inicio) + '.';
    agregar('paciente', mTexto(cuerpo), cuerpo, cuerpo, { tipoReporte: 'text' });
    break;
  }

  case 'crear': {
    if (!base.creada) { // no deberia pasar: `Candado` cambia el plan si no se creo
      transferir('no se pudo crear la cita', String(cfg.mensajeErrorTemporal || '') + agmT(' Si prefieres, escríbele directo a recepción.'));
      break;
    }
    const c = base.crear;
    const nombres = c.titulo.replace(/\s*\((?:CNS|RN)\)\s*$/, '');
    const dosCitas = Array.isArray(c.citas) && c.citas.length === 2;
    const sinMarca = (x) => String(x.titulo).replace(/\s*\((?:CNS|RN)\)\s*$/, '');
    const partes = [
      // Dos hermanos: dos citas seguidas, UN solo mensaje de confirmacion.
      dosCitas
        ? conEmoji('✅') + agmT('Listo, quedaron agendadas las citas de ') + sinMarca(c.citas[0]) + ' (' + textoDeFecha(c.citas[0].inicio) + ') y '
          + sinMarca(c.citas[1]) + ' (' + horaLocal(msDe(c.citas[1].inicio)) + ') (' + (CN_NOMBRE_SERVICIO[c.servicio] || 'consulta') + ').'
        : conEmoji('✅') + agmT('Listo, quedó agendada la cita de ') + nombres + ' (' + (CN_NOMBRE_SERVICIO[c.servicio] || 'consulta') + '): ' + textoDeFecha(c.inicio) + '.',
      cfg.direccion ? agmT('Te esperamos en ') + cfg.direccion + '.' + (MAPA ? '\nMapa: ' + MAPA : '') : '',
      // P10: la tolerancia va dentro del mismo mensaje y sale de la configuracion; sin frase, no se agrega.
      String(cfg.toleranciaTexto || ''),
      String(cfg.mensajeCierre || ''),
    ].filter(Boolean);
    let cuerpo = partes.join('\n\n');
    const b = cnPrimero('Borrar evento');
    if (base.borrarId && (!b || b.error)) {
      // Reagendo, la nueva quedo, pero la anterior no se pudo borrar: se dice y pasa a recepcion.
      errores.push('no se pudo borrar la cita anterior al reagendar');
      cuerpo += agmT('\n\nNo pude cancelar tu cita anterior: escríbele directo a recepción para que la anulen.');
      mensajeConBoton(rec, cnRecorte(cuerpo, 1024), 'Escribir a recepción', 'Hola, escribo desde el asistente de ' + nombreNegocio + '.', 'no_contactar');
      avisarARecepcion('reagendó y no se pudo borrar la cita anterior: quedan dos citas de este paciente');
    } else {
      agregar('paciente', mTexto(cuerpo), cuerpo, cuerpo, { tipoReporte: 'text' });
      // Petición del doctor (fila 23 de la aceptación): las redes van en un SEGUNDO mensaje, como en el flujo
      // actual. +1 mensaje por cita confirmada (0,0113 USD), declarado en DISENO.md.
      const redes = String(cfg.mensajeRedes || '').trim();
      if (redes) agregar('paciente', mTexto(redes), redes, redes, { tipoReporte: 'text' });
    }
    break;
  }

  case 'transferir':
    transferir(params.motivo || 'consulta sin respuesta', params.rechazos
      // HB4: tres rechazos seguidos de ofertas.
      ? agmT('Disculpa que ninguno de los horarios te sirva. Para buscar otra opción, escríbele directo a recepción tocando el botón.')
      : agmT('Esa consulta no la puedo resolver por este chat. Escríbele directo a recepción tocando el botón.'));
    break;

  case 'error':
  default: {
    let motivo = params.motivo || errores.join('; ') || 'error del flujo';
    // Creación parcial: un evento con error pudo haberse creado igual y no quedar registrado.
    if (params.revisarCalendarioInicio) motivo += '. Pudo quedar un evento sin registrar: REVISAR el calendario el ' + textoDeFecha(params.revisarCalendarioInicio);
    const cuerpo = String(cfg.mensajeErrorTemporal || '').trim() + agmT(' Si prefieres, escríbele directo a recepción.');
    transferir(motivo, cuerpo);
  }
}

// La cita cruzada no se pudo deshacer: dos eventos quedaron en el calendario.
if (base.deshacerId) {
  // Dos hermanos: un evento por hermano. Si CUALQUIERA no se pudo deshacer, queda una cita suelta: se avisa con todos los ids.
  const ids = Array.isArray(base.deshacerIds) && base.deshacerIds.length ? base.deshacerIds : [base.deshacerId];
  const ds = cnTodos('Deshacer cita');
  // Un 404 o 410 de Google es que el evento ya no está: el deshacer cumplió.
  const yaNoEsta = (d) => !!(d && d.error) && /\b(404|410)\b|not found|has been deleted|resource has been deleted/i.test(JSON.stringify(d.error));
  const fallo = ids.length > ds.length || ds.some((d) => (!d || d.error) && !yaNoEsta(d));
  if (fallo) {
    deshacerFallo = true;
    errores.push('no se pudo deshacer la cita cruzada');
    const motivo = 'la cita cruzada no se pudo borrar del calendario (' + (ids.length > 1 ? 'eventos ' : 'evento ') + ids.join(', ') + '): revisar la agenda de ese horario';
    if (rec && rec !== desdeDigitos) avisarARecepcion(motivo);
    else if (doc && doc !== desdeDigitos) {
      const aviso = '🔔 NovuChat (' + nombreNegocio + '): ' + motivo + '.';
      agregar('doctor', mTexto(aviso), aviso, aviso, { tipoReporte: null });
    }
  }
}

// ====================================================== destinatarios, modo prueba, ids
const prueba = cfg.modoPrueba === true;
const telPrueba = String(cfg.telefonoDePrueba || '');
const PREFIJO = { recepcion: '[a recepción] ', doctor: '[al doctor] ' };
const salida = [];
for (const m of msgs) {
  let numero = m.para === 'paciente' ? String(t.from || '') : (m.para === 'recepcion' ? rec : doc);
  if (prueba) numero = telPrueba;
  if (!numero && !prueba) continue;
  const pre = prueba ? (PREFIJO[m.para] || '') : '';
  const p = m.payload;
  p.to = numero;
  let texto = pre + m.texto;
  let respaldo = pre + m.respaldo;
  if (pre) {
    if (p.type === 'text') p.text.body = pre + p.text.body;
    else if (p.type === 'interactive') p.interactive.body.text = cnRecorte(pre + p.interactive.body.text, 1024);
    else if (p.type === 'template') p.template.components[0].parameters[0].text = cnRecorte(pre + p.template.components[0].parameters[0].text, 200);
  }
  salida.push({ json: {
    para: numero, destino: m.para, payload: p, texto: texto, respaldo: respaldo,
    tipoReporte: m.tipoReporte || null, evento: m.evento,
    reportar: !prueba && m.para === 'paciente' && !!m.tipoReporte,
    phoneNumberId: cfg.phoneNumberId, waGraphVersion: cfg.waGraphVersion || 'v26.0',
    from: t.from, sinMensajes: false,
  } });
}

// ============================================ EL ESTADO: un solo lugar, al final del turno
const estado = base.estado && typeof base.estado === 'object' ? base.estado : null;
let estadoDespues = null;
if (estado && cnClaveValida(t.from) && plan !== 'nada') {
  const e = Object.assign(cnEstadoBase(), estado, { ultimoMensajeMs: ahora });
  e.pacientes = (e.pacientes || []).slice(0, 2).map((n) => String(n).slice(0, 80));
  e.ultimaOferta = (e.ultimaOferta || []).slice(0, 10);
  e.ofertasVistas = (Array.isArray(e.ofertasVistas) ? e.ofertasVistas : []).map((x) => String(x).slice(0, 40)).slice(-30);
  e.primerTexto = String(e.primerTexto || '').slice(0, 300);
  e.moverTitulo = String(e.moverTitulo || '').slice(0, 120);
  if (ofertaNoMostrada) { e.paso = 'menu'; e.ultimaOferta = []; e.ofertasVistas = []; e.huecoElegido = null; }
  estadoDespues = e;
  let sd = null;
  try { sd = $getWorkflowStaticData('global'); } catch (err) { sd = null; }
  if (sd) {
    if (!sd.agendaMinima || typeof sd.agendaMinima !== 'object') sd.agendaMinima = {};
    for (const k of Object.keys(sd.agendaMinima)) {
      const v = sd.agendaMinima[k];
      if (!v || !(ahora - Number(v.ultimoMensajeMs || 0) < CN_VENCE_MS)) delete sd.agendaMinima[k];
    }
    sd.agendaMinima[String(t.from)] = e;
  }
}

// ================================================================ LA PLANILLA DEL miniCRM
// Modulo `crm`. `guardarPlanilla` solo si hay id y hoja validos (`Config del negocio` deja vacio un marcador), no es modo prueba y el turno trae una respuesta.
// El prospecto lo arma `agmProspectoCrm` (agenda.js): vocabulario cerrado, el texto del cliente no pasa, los hechos son los que el CODIGO verifico (la cita que creo el
// calendario, la que se borro), no lo que dijo el modelo. LA PLANILLA NUNCA TUMBA LA ATENCION: si el calculo lanza, el turno responde igual y no se escribe en la hoja.
// MENSAJES: ninguno (no se agrega ni se quita ninguno).
const CRM_OLVIDO_MS = 24 * 3600 * 1000; // «contacto nuevo» = sin mensajes en las ultimas 24 h (una fila por ventana de conversacion de 24 h; Andres 08/11/2026) (el estado de agenda vence a los 30 min: no sirve).
let guardarPlanilla = false;
let prospectoPlanilla = null;
const planillaOk = String(cfg.planillaProspectosId || '').trim() !== '' && String(cfg.planillaProspectosHoja || '').trim() !== '';
if (planillaOk && !prueba && salida.length > 0 && cnClaveValida(t.from)) {
  try {
    let sdCrm = null;
    try { sdCrm = $getWorkflowStaticData('global'); } catch (err) { sdCrm = null; }
    const previo = sdCrm && sdCrm.agendaMinimaCrm && typeof sdCrm.agendaMinimaCrm === 'object' ? Number(sdCrm.agendaMinimaCrm[String(t.from)]) : 0;
    const nuevoContacto = !(previo > 0 && ahora - previo <= CRM_OLVIDO_MS);
    const bBorrar = cnPrimero('Borrar evento');
    const conBoton = msgs.some((m) => m.para === 'recepcion' || (m.payload && m.payload.type === 'interactive' && m.payload.interactive && m.payload.interactive.type === 'cta_url'));
    const p = agmProspectoCrm({
      from: t.from, plan: plan, servicio: srv, clave: params.clave,
      creada: base.creada === true, reprogramo: !!base.borrarId && !!bBorrar && !bBorrar.error, cancelada: !!bBorrar && !bBorrar.error,
      inicioCita: base.crear && base.crear.inicio ? base.crear.inicio : '',
      pacientes: base.crear && Array.isArray(base.crear.pacientes) ? base.crear.pacientes : [],
      canceladaInicio: base.cancelada && base.cancelada.inicio ? base.cancelada.inicio : '', restantes: Array.isArray(base.restantes) ? base.restantes : [],
      huecos: base.oferta && Array.isArray(base.oferta.huecos) ? base.oferta.huecos.map((h) => h.inicio) : [],
      derivo: plan === 'contacto_doctor' ? 'doctor' : (conBoton ? 'recepcion' : ''),
      nombrePerfil: t.nombrePerfil, anuncio: t.origen === 'anuncio', adId: t.adId, campanaId: t.campanaId, nuevoContacto: nuevoContacto, ahoraMs: ahora,
    });
    if (p) {
      prospectoPlanilla = p;
      guardarPlanilla = true;
      if (sdCrm) {
        if (!sdCrm.agendaMinimaCrm || typeof sdCrm.agendaMinimaCrm !== 'object') sdCrm.agendaMinimaCrm = {};
        for (const k of Object.keys(sdCrm.agendaMinimaCrm)) if (!(ahora - Number(sdCrm.agendaMinimaCrm[k]) <= CRM_OLVIDO_MS)) delete sdCrm.agendaMinimaCrm[k];
        sdCrm.agendaMinimaCrm[String(t.from)] = ahora;
      }
    }
  } catch (e) { guardarPlanilla = false; prospectoPlanilla = null; }
}

if (!salida.length) {
  return [{ json: { sinMensajes: true, para: '', payload: null, texto: '', respaldo: '', reportar: false, from: t.from,
    plan: plan, estadoDespues: estadoDespues, errores: errores, huecosOfrecidos: [], eventoCreadoId: '', eventoBorradoId: '' } }];
}
const oferta = base.oferta && Array.isArray(base.oferta.huecos) ? base.oferta.huecos : [];
const borradoOk = (() => { const b = cnPrimero('Borrar evento'); return !!base.borrarId && !!b && !b.error; })();
const resumen = {
  plan: plan, estadoDespues: estadoDespues, errores: errores,
  huecosOfrecidos: (plan === 'ofrecer' || plan === 'cruce' || plan === 'pedir_boton') && msgs.some((m) => m.evento === 'horarios_ofrecidos') ? oferta.map((h) => h.inicio) : [],
  eventoCreadoId: base.creada ? String(base.eventoCreadoId || '') : '',
  eventoBorradoId: borradoOk ? String(base.borrarId) : (base.deshacerId && !deshacerFallo ? String(base.deshacerId) : ''),
};
salida[0].json.resumen = resumen;
// Solo el primer item lleva el prospecto: el nodo del modulo `crm` lo toma de ahi (uno por turno).
salida[0].json.guardarPlanilla = guardarPlanilla;
salida[0].json.prospectoPlanilla = prospectoPlanilla;
return salida;
