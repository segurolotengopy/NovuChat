// CATÁLOGO CONSULTABLE CON FICHA EN DOCUMENTO (módulo `captacion`, prefijo `cq`).
// EL MODELO REDACTA; EL CÓDIGO SOLO CALCULA Y BLOQUEA PROHIBICIONES. Reconocer el ítem y desambiguar lo hace el modelo con el catálogo como dato: el código valida los ID contra la
// lista, decide el documento, borra toda marca entre corchetes, calcula motivo y etapa y revisa las cifras. Sin texto ni nombre de cliente ni rubro: todo llega como DATO del comercio
// («Config base»). JavaScript plano. Se pega DESPUÉS de `core/sin-agente/ficha-venta.js` (`fv*`) y `core/texto/seguro.js` (`ct*`); los `cn*` se resuelven al correr.

// ----------------------------------------------------------------- los datos del comercio
// Un dato de «Config base»: el texto JSON se interpreta; un texto suelto se devuelve tal cual. Vacío, ausente o marcador sin llenar: null.
function cqDatoOpcional(clave) {
  const crudo = (cnPrimero('Config base') || {})[clave];
  if (typeof crudo !== 'string') return crudo === undefined ? null : crudo;
  if (crudo === '' || /^REEMPLAZAR_/.test(crudo)) return null;
  return /^\s*[{[]/.test(crudo) ? JSON.parse(crudo) : crudo;
}
function cqDato(clave) {
  const v = cqDatoOpcional(clave);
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

// Fuente: CLAUDE.md, «el asistente solo ofrece lo que el flujo cumple» (21/09/2026). Solo el texto fijo dice que se avisó, y solo si Meta aceptó el aviso.
const cqAfirmaAviso = (texto) => /(?<![\p{L}])(?:(?:le|les)\s+(?:avisé|pasé|envié|mandé|notifiqué|comuniqué|informé|derivé|trasladé)|he\s+(?:avisado|notificado|derivado|enviado|pasado|informado))(?![\p{L}])/iu.test(String(texto || ''));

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

// Lo que ya se derivó sale una sola vez: por motivo; la visita, además, por ítem y disponibilidad.
function cqClaveDeDerivacion(motivo, id, disponibilidad) {
  return motivo === 'visita' ? [motivo, id, disponibilidad].join(':').slice(0, 130) : String(motivo || '');
}
// La red de core sobre texto normalizado reconoce el voseo y el tuteo («estas hablando con»); el comercio escribe de usted: se lleva a esa forma antes de probar.
const cqNormDeUsted = (normalizado) => String(normalizado || '').replace(/\b(?:esta hablando|esta usted hablando|habla usted|se comunica) con\b/g, 'estas hablando con').replace(/\busted no (esta|habla)\b/g, 'no $1').replace(/\bhabla con\b/g, 'hablas con');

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
// Todo importe y toda cifra grande del texto tienen que figurar en los datos; una cantidad escrita en palabras («un millón») no se puede comprobar y no sale.
function cqCifrasValidas(texto, permitido) {
  const t = String(texto || '');
  if (/(?<!\d\s?)(?<![\p{L}])(mil|mill[oó]n|millones)(?![\p{L}])/iu.test(t)) return false;
  const montos = new Set(cqMontos(permitido));
  const grandes = (s) => (String(s).match(/\d{1,3}(?:[.,]\d{3})+(?!\d)|\d{4,}/g) || []).map((x) => x.replace(/\D/g, ''));
  const conocidas = new Set(grandes(permitido));
  return cqMontos(t).every((x) => montos.has(x)) && grandes(t).every((x) => conocidas.has(x) || /^20\d\d$/.test(x));
}

// ----------------------------------------------------------------- el modelo y la ficha por teléfono
const cqCampos = (tipo, nombres) => nombres.split(' ').map((n) => [n, { type: tipo }]);
const CQ_ESQUEMA = {
  type: 'OBJECT',
  properties: Object.fromEntries(cqCampos('STRING', 'texto').concat([['propiedades', { type: 'ARRAY', items: { type: 'STRING' } }]],
    cqCampos('BOOLEAN', 'fichaPedida pregunta quiereVisita'), cqCampos('STRING', 'dia horario nombre observaciones datosBusqueda'),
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
