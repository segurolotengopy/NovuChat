// CATÁLOGO CONSULTABLE CON FICHA EN DOCUMENTO (módulo `captacion`, prefijo `cq`).
// EL MODELO REDACTA; EL CÓDIGO SOLO CALCULA Y BLOQUEA PROHIBICIONES. Reconocer el ítem y desambiguar lo hace el modelo con el catálogo como dato: el código valida los ID contra la
// lista, decide el documento, borra toda marca entre corchetes, calcula motivo y etapa y revisa las cifras. Sin texto ni nombre de cliente ni rubro: todo llega como DATO del comercio
// («Config base»). JavaScript plano. Se pega DESPUÉS de `core/sin-agente/ficha-venta.js` (`fv*`) y `core/texto/seguro.js` (`ct*`); los `cn*` se resuelven al correr.

// ----------------------------------------------------------------- los datos del comercio
// Un dato de «Config base»: el texto JSON se interpreta; un texto suelto se devuelve tal cual. Vacío, ausente o marcador sin llenar: null.
// `base` (opcional): otra «Config base»; sin ella, la del turno (con los datos en vivo encima).
function cqDatoOpcional(clave, base) {
  const crudo = (base || cnPrimero('Config base') || {})[clave];
  if (typeof crudo !== 'string') return crudo === undefined ? null : crudo;
  if (crudo === '' || /^REEMPLAZAR_/.test(crudo)) return null;
  return /^\s*[{[]/.test(crudo) ? JSON.parse(crudo) : crudo;
}
function cqDato(clave, base) {
  const v = cqDatoOpcional(clave, base);
  if (v === null) throw new Error('Falta el dato «' + clave + '» en «Config base» (datos del comercio)');
  return v;
}
// Un texto fijo del comercio con sus marcadores {MAYUSCULAS} completados. Sin el texto o sin un valor, error: nunca sale un hueco.
function cqTextoDe(textos, clave, valores) {
  const t = textos && typeof textos[clave] === 'string' ? textos[clave] : '';
  if (t.trim() === '') throw new Error('Falta el texto «' + clave + '» en los datos del comercio');
  return t.replace(/\{([A-Z_]+)\}/g, (m, k) => {
    const v = valores && Object.prototype.hasOwnProperty.call(valores, k) ? valores[k] : undefined;
    if (v === undefined || v === null) throw new Error('El texto «' + clave + '» pide {' + k + '} y falta su valor');
    return String(v);
  });
}

// ----------------------------------------------------------------- el ítem, las marcas y el documento
// Los ID que propone el modelo, solo los que existen en el catálogo y sin repetir.
function cqValidos(ids, catalogo) {
  const hay = (Array.isArray(catalogo) ? catalogo : []).map((p) => String(p.id));
  return (Array.isArray(ids) ? ids : []).map(String).filter((id, i, a) => hay.indexOf(id) >= 0 && a.indexOf(id) === i);
}
// Extrae el ID de la marca de ficha (solo si existe) y BORRA toda marca entre corchetes, completa o a medias.
function cqMarcas(texto, catalogo) {
  let t = String(texto === undefined || texto === null ? '' : texto).normalize('NFKC');
  const id = cqValidos(Array.from(t.matchAll(/\[\s*ENVIAR_FICHA_PDF\s*:\s*(?:ID_)?(\d+)\s*\]/gi), (m) => m[1]), catalogo)[0] || '';
  let antes;
  do { antes = t; t = t.replace(/\[[^\[\]]*\]/g, ' '); } while (t !== antes);
  t = t.replace(/ENVIAR_FICHA\w*(?:\s*:\s*(?:ID_)?\d*)?/gi, ' ').replace(/[\[\]【】]/g, ' ').replace(/`\s*`/g, ' ');
  return { texto: t.replace(/[ \t]{2,}/g, ' ').replace(/ +\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(), id: id };
}
// Qué ficha sale: la pedida expresamente (aunque ya se haya enviado) o la del único ítem identificado que todavía no la recibió.
function cqFichaASacar(x) {
  const o = x || {};
  if (o.pedida) return String(o.pedida);
  return o.propiedad && (o.enviadas || []).indexOf(o.propiedad) < 0 ? String(o.propiedad) : '';
}
// El documento de WhatsApp: enlace https o id de medio de Meta. Sin una fuente válida, null (no se promete una ficha que no puede salir).
function cqDocumento(item, fuente, pie) {
  if (!item || typeof fuente !== 'string') return null;
  const documento = {};
  if (/^https:\/\/[^\s"'<>\\]+$/.test(fuente)) documento.link = fuente;
  else if (/^\d{6,25}$/.test(fuente)) documento.id = fuente;
  else return null;
  const archivo = String(item.archivo || '').replace(/[^A-Za-z0-9._-]/g, '');
  documento.filename = /\.pdf$/i.test(archivo) ? archivo : 'Ficha-' + String(item.id).replace(/[^A-Za-z0-9_-]/g, '') + '.pdf';
  documento.caption = String(pie || '');
  return { messaging_product: 'whatsapp', recipient_type: 'individual', to: '', type: 'document', document: documento };
}
// El pie (tope 1.024): se quitan oraciones o líneas ENTERAS del final del cuerpo; la cola (pregunta, aclaración, enlace) se conserva siempre.
function cqRecortarPie(cuerpo, cola, max) {
  const tope = max === undefined ? 1024 : max;
  const fin = String(cola || '').trim();
  const unir = (c) => [c, fin].filter(Boolean).join('\n\n');
  let c = String(cuerpo || '').trim();
  while (c !== '' && unir(c).length > tope) {
    const cortes = Array.from(c.matchAll(/[.!?…](?=\s)|\n/g), (m) => m.index + (m[0] === '\n' ? 0 : 1)).filter((i) => i < c.length);
    c = cortes.length ? c.slice(0, cortes[cortes.length - 1]).trim() : '';
  }
  return unir(c).slice(0, tope);
}

// Minúsculas y sin tildes, con la puntuación intacta: las redes de abajo trabajan por oración.
const cqPlano = (v) => String(v === undefined || v === null ? '' : v).normalize('NFKC').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// Prohibiciones duras sobre lo que redacta el modelo. Fuente: CLAUDE.md, «el asistente solo ofrece lo que el flujo cumple» (21/09/2026).
// Solo el texto fijo dice que se avisó, y solo si Meta aceptó el aviso.
const cqAfirmaAviso = (texto) => /(?<![\p{L}])(?:(?:le|les)\s+(?:avisé|pasé|envié|mandé|notifiqué|comuniqué|informé|derivé|trasladé)|he\s+(?:avisado|notificado|derivado|enviado|pasado|informado))(?![\p{L}])/iu.test(String(texto || ''))
  || /\b(?:fue|fueron|ha sido|esta|quedo|queda) (?:ya )?(?:avisad|notificad|informad)[oa]s?\b|\bya (?:tiene|recibio|cuenta con) (?:su|sus|tus) (?:datos|informacion|consulta|solicitud|contacto|mensaje|pedido)\b/.test(cqPlano(texto))
  || /\b(?:ya|se) (?:lo |la )?(?:avise|notifique|informe|comunique|pase|envie|derive|traslade|aviso|notifico|informo) (?:a|al|su|sus)\b|\b(?:al tanto|en conocimiento) de su\b|\bavise a\b/.test(cqPlano(texto));
// No hay calendario: ninguna cita queda fijada desde el chat.
const cqAfirmaCita = (texto) => /\b(?:su|la|tu) (?:cita|visita|reunion) (?:es|sera|queda|quedo|esta) (?:el|hoy|manana|este|a las|para (?:el|hoy|manana)|agendada|confirmada|reservada|programada)\b|\b(?:cita|visita|reunion) (?:ya )?(?:agendada|confirmada|reservada|programada)\b|\b(?:lo|la|le|los|te) esperamos\b|\bnos vemos (?:el|hoy|manana|este|a las)\b/.test(cqPlano(texto));
// Solo un turno con documento puede decir que sale un archivo.
const cqPrometeArchivo = (texto) => /\b(?:le|les|te) (?:envio|mando|comparto|adjunto|paso|remito|enviare|mandare|compartire|estoy enviando)\b[^.!?]{0,40}\b(?:ficha|pdf|documento|archivo|fotos?|folleto)\b|\b(?:adjunto|aqui (?:tiene|le dejo))\b[^.!?]{0,30}\b(?:ficha|pdf|documento|archivo)\b/.test(cqPlano(texto));

// Los datos que dicta el cliente (vía el modelo) y llegan al mensaje, al aviso o a la hoja: sin enlaces ni dominios, sin afirmar avisos ni citas y, salvo `conCifras`
// (observaciones y datos de la búsqueda, donde va el presupuesto), sin monedas ni cifras de 4 o más dígitos que no sean una fecha o una hora. `prohibidos` es la voz del
// asistente: se pasa para lo que el mensaje repite (día y horario), no para el nombre ni las observaciones. Si no pasa, vacío.
function cqCampoSeguro(valor, max, prohibidos, conCifras) {
  const t = fvLinea(String(valor === undefined || valor === null ? '' : valor), max);
  const n = cqPlano(t);
  // Un dominio es cualquier «algo.letras», también con ancho completo, invisibles o un espacio antes del punto.
  const junto = n.replace(/\p{Cf}/gu, '').replace(/[。｡]/g, '.').replace(/\s+\.\s*(?=[a-z]{2})/g, '.');
  if (/:\/\/|www\.|wa\.me|\b[a-z0-9-]+\.[a-z]{2,}\b/.test(junto)) return '';
  const sinFechas = n.replace(/\b\d{1,2}[\/.-]\d{1,2}[\/.-](?:20)?\d\d\b|\b(?:de|del|en) 20\d\d\b|\b(?:[01]?\d|2[0-3])[:.h]?[0-5]\d ?(?:hrs?|hs|horas)\b|\ba las (?:[01]?\d|2[0-3])[0-5]\d\b/g, ' ');
  if (conCifras !== true && /\$|\b(?:usd|usdt|bs|bob|bolivianos?|dolar(?:es)?)\b|\d{4,}|\d{1,3}(?:[.,]\d{3})+/.test(sinFechas)) return '';
  return (prohibidos || []).some((x) => new RegExp(x).test(n)) || cqAfirmaCita(t) || cqAfirmaAviso(t) ? '' : t;
}

// Quien atiende (`botonDerivacion.nombre`): el nombre entero y cada palabra suya, como alternativa de expresión regular; '' si no hay.
const cqNombres = (nombre) => { const n = fvNorm(nombre); return n === '' ? '' : [n].concat(n.split(' ').filter((x) => x.length > 2)).join('|'); };
// Lo que la red común de identidad no cubre: preguntar por el nombre de quien atiende, por «un sistema» o si «usted es real».
function cqPideIdentidad(texto, nombre) {
  const N = cqNombres(nombre);
  const ini = '^(?:(?:hola|buenas|disculpe|perdon|entonces|y|pero|oiga) )*';
  const res = [/\b(?:es usted|usted es|eres) (?:real|de verdad|una maquina|un sistema|un programa|un robot|una persona)$/, /\b(?:es|eres) (?:un )?sistema(?: automatico)?$/,
    new RegExp(ini + 'hay (?:alguien|una persona|un humano)(?: real| de verdad)?(?: ahi| alli| aqui| del otro lado| detras(?: de esto)?)?$'),
    new RegExp(ini + '(?:(?:eso|esto|este mensaje|esa respuesta) )?(?:lo |la )?(?:escribio|escribe|redacto|respondio|responde|contesto|contesta) (?:un |una )?(?:persona|humano|alguien|robot|bot|maquina)$')];
  if (N !== '') {
    res.push(new RegExp(ini + '(?:es usted|usted es|eres|sos) (?:el |la )?(?:' + N + ')\\b'),
      new RegExp(ini + '(?:hablo|estoy hablando|chateo|estoy chateando|converso|estoy conversando) con (?:el |la )?(?:' + N + ')\\b'),
      new RegExp(ini + 'me (?:esta respondiendo|esta atendiendo|responde|atiende|contesta|escribe) (?:' + N + ')\\b'),
      new RegExp(ini + '(?:es|sera) (?:el |la )?(?:' + N + ') (?:quien|el que|la que) (?:me )?(?:esta )?(?:escrib|respond|contest|atiend|habl)'));
  }
  return String(texto || '').split(/[.?!¿¡\n,;]+/).some((o) => res.some((r) => r.test(fvNorm(o))));
}
// El modelo nunca se presenta como la persona que atiende ni como asesor. Sobre texto ya llevado a la forma de `cqNormDeUsted`.
function cqSuplanta(normalizado, nombre) {
  const N = cqNombres(nombre);
  const t = String(normalizado || '');
  if (/\bsoy (?:el |la |un |una |su )?asesora?\b/.test(t)) return true;
  // Tampoco da a entender que detrás hay una persona, ni niega ser un programa.
  const P = '(?:persona|humano|ser humano)';
  const AT = '(?:atiende|atendiendo|responde|respondiendo|escribe|escribiendo|contesta|contestando|habla|hablando)';
  const BOT = '(?:bot|robot|chatbot|maquina|ia|inteligencia artificial|sistema automatico)';
  const propio = N === '' ? P : '(?:' + P + '|' + N + ')';
  const res = [
    '\\b(?:atendid|respondid|asistid)[oa]s? por (?:una |un )?' + propio + '\\b',
    '\\b(?:del otro lado|al otro lado|detras(?: de (?:esto|este chat))?) (?:hay|esta|le \\w+) (?:una |un )?' + P + '\\b',
    '\\bhay (?:una |un )?' + P + '(?: real)? (?:del otro lado|al otro lado|detras|respondiendo|atendiendo|escribiendo)\\b',
    '\\b(?:le|te) (?:esta )?' + AT + ' (?:el propio |la propia |directamente )?(?:una |un )?' + propio + '\\b',
    '\\bsomos (?:personas|humanos|seres humanos)\\b',
    /\b(?:no|ni) somos (?:unos |un |una )?(?:bots?|robots?|chatbots?|maquinas?|programas?|ia)\b/.source,
    // Los dos detectores de abajo van como literales de expresión regular: son patrones, no texto para el cliente.
    /\bno (?:le|te|lo|la) (?:esta )?/.source + AT + /(?: un| una| ningun| ninguna)? /.source + BOT + '\\b',
    /\b(?:ningun|ninguna) /.source + BOT + ' (?:(?:le|te|lo|la) )?(?:esta )?' + AT + '\\b',
    '\\b(?:esta|estas|se encuentra) (?:usted )?en (?:contacto|comunicacion|conversacion) con (?:una |un )?' + propio + '\\b',
  ];
  if (N !== '') res.push('\\b(?:(?:estas hablando|hablas) con (?:el |la |don |dona )?|soy )(?:' + N + ')\\b');
  return res.some((r) => new RegExp(r).test(t));
}

// ----------------------------------------------------------------- la etapa, el motivo, el aviso y el prospecto
// `etapas`: el dato `etiquetasEspeciales.etapas` = [{codigo, nombre}] en este orden: nuevo, ficha, conversación, visita, derivado, pausa.
// Nunca baja, salvo a la pausa; de la pausa vuelve a subir con interés nuevo.
function cqEtapa(previa, hechos, etapas) {
  const codigos = (Array.isArray(etapas) ? etapas : []).map((e) => String((e && e.codigo) || ''));
  if (codigos.length !== 6 || codigos.some((c) => c === '')) throw new Error('«etiquetasEspeciales.etapas» necesita las 6 etapas con su código');
  const h = hechos || {};
  if (h.otraBusqueda === true) return codigos[5];
  const nueva = h.derivado === true ? 4 : h.quiereVisita === true || h.disponibilidad === true ? 3 : h.pregunta === true ? 2 : h.fichaAceptada === true ? 1 : 0;
  if (previa === codigos[5] && nueva === 0 && h.propiedad !== true) return previa;
  return codigos[Math.max(nueva, codigos.slice(0, 5).indexOf(previa), 0)];
}
// El motivo de derivación: hace falta un hecho, no una frase.
function cqMotivo(salida, propiedad) {
  const s = salida || {};
  const lleno = (v) => String(v || '').trim() !== '';
  if (s.quiereVisita === true && (lleno(s.dia) || lleno(s.horario))) return 'visita';
  if (propiedad && propiedad.precioAConsultar === true && s.aceptaPrecioPersonal === true) return 'precio';
  if (s.negociacion === true) return 'negociacion';
  if (s.pideAsesor === true) return 'pide_asesor';
  if (s.datoNoFigura === true) return 'dato_no_figura';
  return s.otraBusqueda === true && lleno(s.datosBusqueda) ? 'otra_busqueda' : '';
}
const cqLinea = (v, max) => fvLinea(String(v === undefined || v === null ? '' : v).replace(/[\[\]{}]/g, ''), max);
// El aviso a quien atiende: `resumen` (una línea de hasta 200 caracteres; va en la plantilla de Meta) y `texto` (la plantilla `textos.aviso` del comercio o, sin ella, solo sus datos).
function cqAviso(d) {
  const x = d || {};
  const p = x.propiedad || null;
  const disponibilidad = [cqLinea(x.dia, 60), cqLinea(x.horario, 60)].filter(Boolean).join(' ');
  const resumen = cqLinea([
    p ? cqLinea(p.nombre, 60) + ' ID ' + p.id : cqLinea(x.sinPropiedad, 60),
    [cqLinea(x.motivoTexto, 60), disponibilidad].filter(Boolean).join(': '),
    cqLinea(x.observaciones, 80),
  ].filter(Boolean).join('; '), 200);
  const v = {
    NOMBRE: cqLinea(x.nombre, 60), TELEFONO: x.telefono ? '+' + String(x.telefono).replace(/\D/g, '') : '',
    PROPIEDAD: p ? cqLinea(p.nombre, 80) : cqLinea(x.sinPropiedad, 60), ID: p ? String(p.id) : '', ETIQUETA: p ? cqLinea(p.etiqueta, 60) : cqLinea(x.sinPropiedad, 60),
    ETAPA: cqLinea(x.etapa, 60), INTERES: cqLinea(x.motivoTexto, 120), DISPONIBILIDAD: disponibilidad, RESUMEN: resumen,
  };
  const texto = x.textos && x.textos.aviso
    ? cqTextoDe(x.textos, 'aviso', Object.fromEntries(Object.entries(v).map(([k, y]) => [k, y || '—'])))
    : [v.INTERES, [v.NOMBRE, v.TELEFONO].filter(Boolean).join(' '), [v.PROPIEDAD, v.ID, v.ETIQUETA].filter(Boolean).join(' · '), v.ETAPA, resumen].filter(Boolean).join('\n');
  return { texto: texto, resumen: resumen };
}
function cqProspecto(d) {
  const x = d || {};
  const propio = cqLinea(x.nombre, 80);
  return {
    telefono: String(x.telefono || '').replace(/\D/g, ''), nombre: propio || cqLinea(x.nombreDePerfil, 80), nombreDePerfil: propio === '',
    rubro: (x.etiquetas || []).filter(Boolean).join(' / ').slice(0, 200), quePidio: String(x.etapa || ''),
    diaPreferido: cqLinea(x.dia, 60), horarioPreferido: cqLinea(x.horario, 60), derivacion: cqLinea(x.motivoTexto, 80), anuncio: x.anuncio === true,
    senales: { aceptoAgendar: x.motivo === 'visita', pidioLlamada: x.motivo === 'pide_asesor', llegoPorAnuncio: x.anuncio === true },
    ultimaInteraccionMs: Number(x.ahoraMs),
  };
}

// Un campo que el modelo deja «vacío» a su manera («""», «null», «N/A») es vacío.
const cqVacio = (v) => { const t = String(v === undefined || v === null ? '' : v).trim().replace(/^["'“”«»\s]+|["'“”«»\s]+$/g, ''); return /^(?:null|undefined|n\/?a|ningun[oa]?|-+)?$/i.test(t) ? '' : t; };
// Las cifras de cada oración son del turno (regla de siempre) o del ítem que ESA oración nombra justo antes: así llega la alternativa que se ofrece. Un ítem se reconoce por una palabra con
// mayúscula de su `nombre` que ningún otro lleva, que no es una zona ni aparece en minúscula en el catálogo («Zafiro», «Cedros»; no «Sequoia», que comparten dos, ni «Urbanización»).
// Una oración que compara («a diferencia de», «este», «más»), o que suma una palabra compartida de otro ítem, no entra por aquí.
function cqCifrasPorOracion(texto, permitido, catalogo) {
  const comunes = new Set((JSON.stringify(catalogo.map((p) => [p.nombre, p.detalle, p.resumen])).match(/(?<![\p{L}])\p{Ll}{3,}/gu) || []).map(fvNorm));
  const zonas = ' ' + catalogo.map((p) => [p.zona].concat(p.zonas || []).map(fvNorm).join(' ')).join(' ') + ' ';
  const palabras = catalogo.map((p) => (String(p.nombre).slice(1).match(/(?<![\p{L}])\p{Lu}\p{Ll}{3,}/gu) || []).map(fvNorm).filter((w) => !comunes.has(w) && zonas.indexOf(' ' + w + ' ') < 0));
  const veces = (w) => palabras.filter((ws) => ws.indexOf(w) >= 0).length;
  return cmOracionesSep(String(texto || ''), true).every((x) => {
    if (cqCifrasValidas(x.t, permitido)) return true;
    const o = ' ' + fvNorm(x.t) + ' ';
    if (/ (?:est[aeo]s?|es[aeo]s?|diferencia|frente a|comparad[oa]|comparacion|respecto|mas|menos|igual|mismo|misma) /.test(o)) return false;
    // En el texto tal cual, para partirlo en el lugar donde se nombra cada ítem.
    const donde = Array.from(x.t.matchAll(/(?<![\p{L}])\p{L}{4,}/gu), (m) => ({ en: m.index, w: fvNorm(m[0]) }));
    const nombrados = palabras.map((ws, k) => ({ k: k, en: Math.min(...donde.filter((d) => ws.indexOf(d.w) >= 0 && veces(d.w) === 1).map((d) => d.en)) })).filter((n) => n.en !== Infinity).sort((a, b) => a.en - b.en);
    if (nombrados.length === 0 || (nombrados.length > 1 && / (?:cuestan?|vale|valen|es de|son de|respectivamente) /.test(o))) return false;
    if (donde.some((d) => veces(d.w) > 1 && !nombrados.some((n) => palabras[n.k].indexOf(d.w) >= 0))) return false;
    return nombrados.every((n, i) => cqCifrasValidas(x.t.slice(i ? n.en : 0, i + 1 < nombrados.length ? nombrados[i + 1].en : undefined), JSON.stringify(catalogo[n.k])));
  });
}
// LA CIFRA QUE DIJO EL CLIENTE NUNCA SALE, y su frase cae con todo el texto. Única excepción, porque el modelo la escribe siempre: «su presupuesto de X» en una oración que solo dice que no
// hay («Con su presupuesto de X no tenemos una casa») o que un precio del catálogo lo supera. Ahí se borra la cifra. Con una cláusula de más («pero», «podemos», «acepta») no se toca, y cae.
function cqSinSuPresupuesto(texto, tope) {
  if (!tope) return texto;
  const cifra = '(?:(?:usd|us\\$|\\$us|bs\\.?)\\s*)?\\d[\\d.,]*\\d(?:\\s*mil(?![\\p{L}]))?(?:\\s*(?:usd|us\\$|\\$us|d[oó]lares|bs|bolivianos)(?![\\p{L}]))?';
  const formula = new RegExp('(su presupuesto) (?:es )?(?:de )?(?:hasta )?(' + cifra + ')', 'giu');
  let borro = false;
  const partes = cmOracionesSep(String(texto || '').slice(0, 5000), true).map((x) => {
    const m = Array.from(x.t.matchAll(formula));
    const n = fvNorm(x.t);
    if (m.length !== 1 || cqMontos(cqAmpliar(m[0][2])).join() !== tope.moneda + ':' + tope.monto) return x;
    if (/\b(?:pero|aunque|sin embargo|si bien|igual|podemos|podria\w*|puede\w*|dej\w+|acept\w+|acced\w+|cerr\w+|nunca|tampoco|rebaj\w+|descuento|vend\w+|negoci\w+|ofrec\w+)\b/.test(n)) return x;
    const limpia = x.t.replace(formula, '$1');
    const otros = cqMontos(cqAmpliar(limpia));
    const noHay = otros.length === 0 && /^(?:en [a-z]+ )?con su presupuesto\b.{0,40}\bno (?:tenemos|tengo|encontramos|encuentro|contamos|hay|figura|disponemos)\b(?! (?:ningun[oa]? )?(?:problemas?|inconvenientes?|obstaculos?|dudas?|otr[ao]|nada|mas)\b)/.test(fvNorm(limpia));
    const supera = !/\bno\b/.test(n) && /\b(?:supera|excede|por encima de|mayor que|mayor a|superior a)\b.{0,12}\bsu presupuesto$/.test(fvNorm(limpia))
      && otros.length > 0 && otros.every((c) => c.split(':')[0] === tope.moneda && Number(c.split(':')[1]) > tope.monto);
    if (!noHay && !supera) return x;
    borro = true;
    return { t: limpia, sep: x.sep };
  });
  // Si otra oración se refiere a la cifra que se borró («está disponible en ese precio»), no se borra nada.
  if (!borro || partes.some((x) => /\b(?:en|por|a|con) (?:ese|esa|dicho|dicha|este|esta) (?:mism[oa] )?(?:precio|monto|valor|importe|cifra|suma)\b/.test(fvNorm(x.t)))) return texto;
  return partes.map((x, i) => (i ? x.sep || ' ' : '') + x.t).join('');
}
// QUÉ ENTRA EN EL PRESUPUESTO LO CALCULA EL CÓDIGO: el modelo negaba que hubiera algo hasta un monto cuando sí lo había. `lineas`: lo que dijo el cliente, del más nuevo al más viejo.
// Cuenta el último mensaje que dice un tope con su moneda; quien vende lo suyo no da un presupuesto. Se compara solo con precios en esa moneda.
function cqTope(lineas, catalogo) {
  const da = (l) => /\b(?:presupuesto|hasta|maximo|tope|tengo|cuento con|dispongo|no mas de|menos de)\b/.test(fvNorm(l)) && !/\b(?:vender|vendo|venta de mi|pido|alquilo|ofrezco)\b/.test(fvNorm(l));
  const montos = lineas.filter(da).map((l) => cqMontos(cqAmpliar(l)).filter((x) => x !== '?')).find((m) => m.length > 0);
  if (!montos) return null;
  const [moneda, tope] = montos.map((x) => x.split(':')).reduce((a, b) => (Number(b[1]) > Number(a[1]) ? b : a));
  const precio = (p) => Math.min(...cqMontos(p.precio).filter((x) => x.indexOf(moneda + ':') === 0).map((x) => Number(x.split(':')[1])));
  const con = (sirve) => catalogo.filter((p) => p.precioAConsultar !== true && sirve(precio(p)));
  return { entran: con((x) => x <= Number(tope)), superan: con((x) => x > Number(tope) && x !== Infinity), moneda: moneda, monto: Number(tope) };
}
function cqPresupuesto(lineas, catalogo) {
  const t = cqTope(lineas, catalogo);
  if (!t) return '';
  const nombres = (ps) => ps.map((p) => p.nombre + ' (' + p.precio + ')').join('; ') || 'ninguno';
  return 'PRESUPUESTO DEL CLIENTE, ya calculado por el sistema (en `texto`, en lugar del monto, escriba solo «su presupuesto»). ENTRAN: ' + nombres(t.entran) + '. LO SUPERAN: ' + nombres(t.superan)
    + '. Guíese solo por esta lista para decir si algo entra o si falta. Si entra uno que cumple TODO lo que pidió (tipo, zona, dormitorios, mascotas, operación), ofrézcalo; de lo contrario diga qué condición falta y nombre como alternativa uno de los que ENTRAN.';
}
// ¿El cliente pidió otro TIPO de ítem que el nombrado («la casa de Achumani» cuando lo que hay es un departamento)? Los tipos salen del catálogo (primera palabra de `tipo`).
// Tiene que PEDIRLO («la casa de…», «busco una casa»), no mencionarlo («estoy en casa», «vendo mi casa»), y no haber nombrado el ítem por un nombre propio.
// ¿Nombró el ítem por su nombre, su ID o un alias propio (no por la zona)?
function cqNombro(dicho, item) {
  const o = ' ' + fvNorm(dicho) + ' ';
  const zonas = [item.zona].concat(item.zonas || []).map(fvNorm);
  return [item.id, item.nombre].concat(item.alias || []).map(fvNorm).some((x) => x !== '' && zonas.indexOf(x) < 0 && o.indexOf(' ' + x + ' ') >= 0);
}
function cqOtroTipo(dicho, item, catalogo) {
  if (!item) return false;
  const tipo = (p) => fvNorm(p && p.tipo).split(' ')[0];
  const o = ' ' + fvNorm(dicho).replace(/\b(?:depto|dpto|depa|apartamento)(s?)\b/g, 'departamento$1') + ' ';
  if (cqNombro(dicho, item)) return false;
  const nombra = (t) => t !== '' && new RegExp(' ' + t + 's? ').test(o);
  const pide = (t) => t !== '' && new RegExp(' (?:la|las|esa|busco|buscando|quiero|necesito|interesa|info de|informacion de)(?: una| la| alguna)? ' + t + 's? (?:de|en|que|del|para|con) ').test(o);
  return !nombra(tipo(item)) && catalogo.some((p) => tipo(p) !== tipo(item) && pide(tipo(p)));
}
// Revisa oración por oración: `cambiar` devuelve la oración como sale, o '' para quitarla. `quito`: se quitó alguna. Si lo que queda ya no se entiende solo
// (muy corto, un «sí» suelto o un conector sin su frase), '' : sale el texto fijo.
function cqPorOraciones(texto, cambiar) {
  const antes = cmOracionesSep(String(texto || '').slice(0, 5000).trim(), true);
  const quedan = antes.map((x) => ({ t: cambiar(x.t), sep: x.sep })).filter((x) => x.t !== '');
  const quito = quedan.length < antes.length;
  const t = quedan.map((x, i) => (i ? x.sep || ' ' : '') + x.t).join('').trim();
  const suelto = quito && (t.replace(/¿[^?]*\?/g, '').trim() === '' ? t.length < 25 : t.length < 40 || /^(?:si|no|claro|correcto|exacto|asi es|efectivamente|entendido)$/.test(fvNorm(quedan[0].t)) || /^(?:para eso|ademas|tambien|pero|sin embargo|por eso|entonces|en ese caso)\b/.test(fvNorm(t)));
  return { texto: suelto ? '' : t, quito: quito };
}

// Lo que ya se derivó sale una sola vez: por motivo; la visita, además, por ítem y disponibilidad.
function cqClaveDeDerivacion(motivo, id, disponibilidad) {
  return motivo === 'visita' ? [motivo, id, disponibilidad].join(':').slice(0, 130) : String(motivo || '');
}
// La red de core sobre texto normalizado reconoce el voseo y el tuteo («estas hablando con»); el comercio escribe de usted: se lleva a esa forma antes de probar.
const cqNormDeUsted = (normalizado) => String(normalizado || '')
  .replace(/\besta usted\b/g, 'usted esta').replace(/\bse trata de\b/g, 'es')
  .replace(/\b(?:usamos|utilizamos|empleamos|trabajamos con) (?=(?:un |una )?(?:bots?|robots?|chatbots?|maquinas?|ia)\b)/g, 'hay ')
  .replace(/\b(?:usted )?(?:esta|estan) (?:hablando|conversando|chateando|tratando|comunicando(?:se)?) con\b/g, 'estas hablando con')
  .replace(/\b(?:habla|conversa|chatea|trata|se comunica) (?:usted )?con\b/g, 'hablas con')
  .replace(/\busted no (esta|estas|habla|hablas)\b/g, 'no $1');

// ----------------------------------------------------------------- las cifras: lo que el filtro común no cubre (solo mira Bs)
function cqMontos(texto) {
  const moneda = '(usd|us\\$|\\$us|\\$|d[oó]lares|d[oó]lar|bs\\.?|bob|bolivianos)';
  const numero = '(\\d[\\d.,]*)(\\s*(?:mil\\b|millones\\b|mill[oó]n\\b))?(?:\\s*de)?';
  const re = new RegExp('(?:' + moneda + '\\s*' + numero + ')|(?:' + numero + '\\s*' + moneda + '(?![\\p{L}]))', 'giu');
  return Array.from(String(texto || '').matchAll(re), (m) => {
    const c = cmCentavos(String(m[2] || m[4] || '').replace(/[.,]+$/, ''));
    const multiplo = String(m[3] || m[5] || '').trim().toLowerCase();
    if (c === null) return '?';
    return (/^b/i.test(m[1] || m[6]) ? 'bs:' : 'usd:') + Math.round(c * (multiplo === 'mil' ? 1000 : multiplo ? 1000000 : 1));
  });
}
// «780 mil», «250 K» o «2 millones», con o sin moneda, se comparan como su cifra entera.
const cqAmpliar = (texto) => String(texto || '').replace(/(\d+(?:[.,]\d+)*)\s*(mil|k|millones|mill[oó]n)(?![\p{L}\p{N}])/giu, (_, n, u) => {
  const x = /^\d{1,3}(?:[.,]\d{3})+$/.test(n) ? n.replace(/\D/g, '') : n.replace(',', '.');
  return String(Math.round(Number(x) * (/^(mil|k)$/i.test(u) ? 1000 : 1000000)));
});
const cqGrandes = (s) => (String(s).match(/\d{1,3}(?:[.,]\d{3})+(?!\d)|\d{4,}/g) || []).map((x) => x.replace(/\D/g, ''));
const cqPorcentajes = (s) => Array.from(String(s).matchAll(/(\d+(?:[.,]\d+)?)\s*(?:%|por ciento)/gi), (m) => m[1].replace(',', '.'));
// Todo importe, porcentaje y cifra grande del texto tienen que figurar en los datos; una cantidad escrita en palabras («un millón») no se puede comprobar y no sale.
function cqCifrasValidas(texto, permitido) {
  const t = cqAmpliar(texto);
  const base = cqAmpliar(permitido);
  if (/(?<![\p{L}])(mil|mill[oó]n|millones)(?![\p{L}])/iu.test(t) || /(?<![\d\s])\s*por ciento/i.test(t.replace(/(\d)\s+por ciento/gi, '$1%'))) return false;
  const montos = new Set(cqMontos(base));
  const conocidas = new Set(cqGrandes(base));
  const tasas = new Set(cqPorcentajes(base));
  return cqMontos(t).every((x) => montos.has(x)) && cqGrandes(t).every((x) => conocidas.has(x) || /^20\d\d$/.test(x)) && cqPorcentajes(t).every((x) => tasas.has(x));
}
// Con dos ítems en el turno, cada cifra se compara con el ítem nombrado (nombre, zona o alias) en su cláusula; una cláusula sin nombre sigue hablando del anterior
// de la oración («Uno, 3 dormitorios, 160.000») y, antes del primer nombre, de todos los que la oración nombra.
function cqPrecioCruzado(texto, items) {
  const nombrados = (parte) => {
    const o = ' ' + fvNorm(parte) + ' ';
    return items.filter((p) => [p.nombre, p.zona].concat(p.alias || []).some((x) => fvNorm(x) !== '' && o.indexOf(' ' + fvNorm(x) + ' ') >= 0));
  };
  return String(texto || '').split(/[.!?](?=\s|$)|\n/).some((oracion) => {
    const todos = nombrados(oracion);
    let vigentes = todos;
    return oracion.split(/;|,(?=\s)|\s[ye]\s/).some((clausula) => {
      const propios = nombrados(clausula);
      if (propios.length) vigentes = propios;
      return vigentes.length > 0 && vigentes.length < items.length && !cqCifrasValidas(clausula, JSON.stringify(vigentes));
    });
  });
}

// ----------------------------------------------------------------- el modelo y la ficha por teléfono
const cqCampos = (tipo, nombres) => nombres.split(' ').map((n) => [n, { type: tipo }]);
const CQ_ESQUEMA = {
  type: 'OBJECT',
  properties: Object.fromEntries(cqCampos('STRING', 'texto').concat([['propiedades', { type: 'ARRAY', items: { type: 'STRING' } }]],
    cqCampos('BOOLEAN', 'fichaPedida pregunta noEncaja quiereVisita'), cqCampos('STRING', 'dia horario nombre observaciones datosBusqueda'),
    cqCampos('BOOLEAN', 'otraBusqueda negociacion pideAsesor aceptaPrecioPersonal datoNoFigura'))),
};
CQ_ESQUEMA.required = Object.keys(CQ_ESQUEMA.properties);
CQ_ESQUEMA.propertyOrdering = CQ_ESQUEMA.required;

function cqFichaVigente(f, ahoraMs) {
  const viva = !!f && typeof f === 'object' && Number.isFinite(f.ultimoMs) && f.ultimoMs > 0 && ahoraMs - f.ultimoMs <= FV_OLVIDO_MS;
  const x = viva ? f : {};
  const t = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
  const ids = (v) => (Array.isArray(v) ? v.filter((i) => typeof i === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(i)).slice(-20) : []);
  const a = x.avisos || {};
  return {
    ultimoMs: fvNumero(x.ultimoMs), saludado: x.saludado === true, ultimosIds: fvIdsDeFicha(x.ultimosIds), fueraDePaisMs: fvNumero(x.fueraDePaisMs),
    propiedad: t(x.propiedad, 40), consultadas: ids(x.consultadas), enviadas: ids(x.enviadas), etapa: t(x.etapa, 60), motivo: t(x.motivo, 40),
    quiereVisita: x.quiereVisita === true, dia: t(x.dia, 60), horario: t(x.horario, 60), nombre: t(x.nombre, 80), observaciones: t(x.observaciones, 200), visitaDe: t(x.visitaDe, 40),
    derivados: (Array.isArray(x.derivados) ? x.derivados : []).filter((d) => typeof d === 'string').slice(-10), otraBusqueda: x.otraBusqueda === true,
    avisos: { n: fvNumero(a.n, 100), propiedad: t(a.propiedad, 40), disponibilidad: t(a.disponibilidad, 130) },
    historial: (Array.isArray(x.historial) ? x.historial : []).filter((h) => h && typeof h.c === 'string' && typeof h.a === 'string').slice(-4).map((h) => ({ c: h.c.slice(0, 500), a: h.a.slice(0, 700) })),
  };
}
const CN_TENANT = fvCrearTenant(() => cqDato('ficha'), cqFichaVigente, (t) => ctSinRiesgo(t));
