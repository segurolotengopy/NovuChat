// SALIDA DE PERSONA, paso 3: de la lista reclamada a un envio por mensaje.
//
// Entra la respuesta de `reclamarSalidaPersona`: { mensajes: [...] } con hasta 10
// mensajes ya pasados a `enviando`. Sale UN item por mensaje con lo que los nodos
// de envio necesitan. Lista vacia = fin del bucle (no sale ningun item).
//
// Un mensaje que NO se puede enviar por un defecto propio (canal que no es
// 'rele' ni 'graph', texto vacio, direccion invalida, rele sin configurar) lleva
// `sinEnvio` con un codigo: el Switch lo manda directo a `Resultado del envío`,
// que lo confirma como rechazado. Nunca se queda en `enviando` ni se envia a ciegas.
const cfg = $('Config base').first().json;
const entrada = $input.all()[0];
const lista = entrada && entrada.json && Array.isArray(entrada.json.mensajes) ? entrada.json.mensajes : [];
const releBase = String(cfg.releBaseUrl ?? '').trim();
const releListo = /^http:\/\/[A-Za-z0-9._-]+(:[0-9]{2,5})?$/.test(releBase);

// ADJUNTOS (B3): un mensaje con `tipo` image|audio|document se planifica aparte. Se valida la
// FORMA del reclamo (el servidor ya la valida; esto es el cinturon) y sale con `ruta: 'adjunto'`
// y `cuerpoAdjunto` SIN el id de Meta: el id lo pone `Preparar envío del adjunto` tras la subida.
// NUNCA hay `link`: el medio se sube (a Meta con `/media`, o al rele) y se envia por `id`.
const MIMES = {
  image: { 'image/jpeg': 'jpg', 'image/png': 'png' },
  audio: { 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'aac' },
  document: {
    'application/pdf': 'pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx',
    'text/plain': 'txt',
  },
};
const TOPES = { image: 5 * 1024 * 1024, audio: 16 * 1024 * 1024, document: 16 * 1024 * 1024 };
// Lo MISMO que el servidor quita del nombre al guardarlo (`sanearNombre`): controles y marcas
// invisibles o bidireccionales, mas las barras. Un nombre que el servidor acepto nunca se rechaza aqui.
const NOMBRE_MALO = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb/\\]/;
let adjuntosEnLote = 0;

// SOLO canal `rele`: el rele es mas estricto con el nombre que el servidor (un U+202F de una captura pasa la subida y
// falla en el envio). Espacios raros -> espacio comun; fuera controles, formato, sin asignar, separadores de linea y
// barras (tambien las de ancho completo); maximo 240 unidades UTF-16 cortando por puntos de codigo, con su extension.
function nombreParaRele(nombre, ext) {
  const limpio = nombre
    .replace(/[\u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]/g, ' ')
    .replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}\p{Cs}\p{Zl}\p{Zp}\/\\\uff0f\uff3c]/gu, '')
    .trim();
  const conExt = limpio.toLowerCase().endsWith('.' + ext);
  const sufijo = conExt ? limpio.slice(-(ext.length + 1)) : '';
  const letras = Array.from(conExt ? limpio.slice(0, -(ext.length + 1)) : limpio);
  while (letras.join('').length + sufijo.length > 240) letras.pop();
  const base = letras.join('').trim();
  return base === '' ? 'documento.' + ext : base + sufijo;
}

function planAdjunto(p, tipo, mensajeId, conversacionId, to, canal, claveRele, texto) {
  const a = p.adjunto;
  let sinEnvio = '';
  let reintentable = false;
  if (!mensajeId || !conversacionId) sinEnvio = 'NV-RECLAMO';
  else if (!Object.prototype.hasOwnProperty.call(MIMES, tipo)) sinEnvio = 'NV-TIPO';
  else if (canal !== 'graph' && canal !== 'rele') sinEnvio = 'NV-ADJUNTO-CANAL';
  else if (!/^[0-9]{8,15}$/.test(to)) sinEnvio = 'NV-DESTINO';
  else if (canal === 'rele' && !/^[A-Za-z0-9_.:-]{16,128}$/.test(claveRele)) sinEnvio = 'NV-CLAVE';
  else if (canal === 'rele' && !releListo) { sinEnvio = 'NV-RELE-CONFIG'; reintentable = true; }
  else {
    let forma = false;
    if (a === null || typeof a !== 'object' || Array.isArray(a)) forma = true;
    else if (typeof a.mime !== 'string' || !Object.prototype.hasOwnProperty.call(MIMES[tipo], a.mime)) forma = true;
    else if (texto !== '') forma = true;
    else if (!Number.isInteger(a.tamano) || a.tamano < 1 || a.tamano > TOPES[tipo]) forma = true;
    else if (typeof a.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(a.sha256)) forma = true;
    else if (typeof a.voz !== 'boolean' || (a.voz === true && a.mime !== 'audio/ogg')) forma = true;
    else if (a.leyenda !== undefined && (typeof a.leyenda !== 'string' || tipo === 'audio' || a.leyenda.trim() === '' || a.leyenda.length > 1000)) forma = true;
    else if (a.nombre !== undefined && (typeof a.nombre !== 'string' || tipo !== 'document' || a.nombre.length < 1 || [...a.nombre].length > 240 || NOMBRE_MALO.test(a.nombre))) forma = true;
    if (forma) sinEnvio = 'NV-ADJUNTO-FORMA';
    else if (adjuntosEnLote >= 1) { sinEnvio = 'NV-ADJUNTO-LOTE'; reintentable = true; }
    else adjuntosEnLote += 1;
  }
  const base = { mensajeId, conversacionId, canal, claveRele, sinEnvio, reintentable, ruta: sinEnvio ? 'ninguna' : 'adjunto', tipo };
  if (sinEnvio) return { json: { ...base, adjunto: null, cuerpoAdjunto: null } };
  const medio = {};
  if (a.leyenda !== undefined) medio.caption = a.leyenda;
  if (tipo === 'document' && a.nombre !== undefined) medio.filename = canal === 'rele' ? nombreParaRele(a.nombre, MIMES[tipo][a.mime]) : a.nombre;
  if (tipo === 'audio' && a.voz === true) medio.voice = true;
  return { json: {
    ...base,
    adjunto: { mime: a.mime, ext: MIMES[tipo][a.mime], tamano: a.tamano, sha256: a.sha256 },
    cuerpoAdjunto: { messaging_product: 'whatsapp', to, type: tipo, [tipo]: medio },
  }};
}

// PLANTILLA (Retomar, C5/C6): un mensaje `tipo: 'plantilla'` se valida aparte. La forma mala
// (nombre, idioma, parametros, destino o canal) sale con `NV-PLANTILLA-FORMA` y se confirma como
// rechazado; nunca se envia a ciegas. El cuerpo es el oficial de `/messages` (type template), el MISMO
// por el rele y por Graph.
function esTextoDeParametro(t) {
  // 60 caracteres REALES (puntos de código), como el servidor (parametroDePlantillaValido): un emoji cuenta 1.
  return typeof t === 'string' && t.trim().length >= 1 && Array.from(t).length <= 60 && !/[\n\r\t]/.test(t) && !/ {4}/.test(t);
}
// BOTONES DE RESPUESTA RAPIDA (campaña saliente, PR-A): `plantilla.botones` = [{indice: 0|1, payload}], de 1 a 2, indice
// unico y payload de 1 a 128 caracteres [A-Za-z0-9:_-]. Sin `botones` el mensaje es un Retomar (1 a 10 parametros, como siempre);
// con `botones` es una campaña: 0 a 10 parametros. El componente `body` solo va si hay parametros.
// Forma del cuerpo, segun la documentacion oficial de la Cloud API de WhatsApp (Meta for Developers): Cloud API > Guides >
// Send messages > «Send message templates», seccion de plantillas con botones de respuesta rapida (quick-reply):
//   components: [{ type: 'button', sub_type: 'quick_reply', index: '0', parameters: [{ type: 'payload', payload: '<texto>' }] }]
// `index` va como TEXTO ('0' o '1'): es la posicion del boton en la plantilla. El rele (WM-30xx) no lleva botones: por ese
// canal una plantilla con botones se rechaza con NV-PLANTILLA-FORMA, nunca se envia a medias.
function botonesValidos(b) {
  if (!Array.isArray(b) || b.length < 1 || b.length > 2) return false;
  const vistos = new Set();
  for (const x of b) {
    if (x === null || typeof x !== 'object' || Array.isArray(x)) return false;
    if (Object.keys(x).some((k) => k !== 'indice' && k !== 'payload')) return false;
    if (x.indice !== 0 && x.indice !== 1) return false;
    if (typeof x.payload !== 'string' || !/^[A-Za-z0-9:_-]{1,128}$/.test(x.payload)) return false;
    if (vistos.has(x.indice)) return false;
    vistos.add(x.indice);
  }
  return true;
}
function planPlantilla(p, mensajeId, conversacionId, to, canal, claveRele) {
  const pl = p.plantilla;
  let sinEnvio = '';
  let reintentable = false;
  if (!mensajeId || !conversacionId) sinEnvio = 'NV-RECLAMO';
  else if (p.texto !== undefined && p.texto !== '') sinEnvio = 'NV-PLANTILLA-FORMA'; // C5: texto ''
  else if (canal !== 'rele' && canal !== 'graph') sinEnvio = 'NV-PLANTILLA-FORMA';
  else if (!/^[0-9]{8,15}$/.test(to)) sinEnvio = 'NV-PLANTILLA-FORMA';
  else if (pl === null || typeof pl !== 'object' || Array.isArray(pl)) sinEnvio = 'NV-PLANTILLA-FORMA';
  else if (typeof pl.nombre !== 'string' || !/^[a-z0-9_]{1,100}$/.test(pl.nombre)) sinEnvio = 'NV-PLANTILLA-FORMA';
  else if (typeof pl.idioma !== 'string' || !/^[a-z]{2,3}(_[A-Z]{2})?$/.test(pl.idioma)) sinEnvio = 'NV-PLANTILLA-FORMA';
  else if (pl.botones !== undefined && (canal !== 'graph' || !botonesValidos(pl.botones))) sinEnvio = 'NV-PLANTILLA-FORMA';
  else if (!Array.isArray(pl.parametros) || pl.parametros.length < (pl.botones !== undefined ? 0 : 1) || pl.parametros.length > 10 || !pl.parametros.every(esTextoDeParametro)) sinEnvio = 'NV-PLANTILLA-FORMA';
  else if (canal === 'rele' && !/^[A-Za-z0-9_.:-]{16,128}$/.test(claveRele)) sinEnvio = 'NV-CLAVE';
  else if (canal === 'rele' && !releListo) { sinEnvio = 'NV-RELE-CONFIG'; reintentable = true; }
  const base = { mensajeId, conversacionId, canal, claveRele, sinEnvio, reintentable, ruta: sinEnvio ? 'ninguna' : canal, tipo: 'plantilla' };
  if (sinEnvio) return { json: base };
  const components = [];
  if (pl.parametros.length > 0) components.push({ type: 'body', parameters: pl.parametros.map((t) => ({ type: 'text', text: t })) });
  if (pl.botones !== undefined) {
    for (const b of pl.botones) components.push({ type: 'button', sub_type: 'quick_reply', index: String(b.indice), parameters: [{ type: 'payload', payload: b.payload }] });
  }
  return { json: {
    ...base,
    cuerpoEnvio: {
      messaging_product: 'whatsapp', to, type: 'template',
      template: { name: pl.nombre, language: { code: pl.idioma }, components },
    },
  }};
}

const salida = [];
for (const m of lista) {
  const p = (m && typeof m === 'object') ? m : {};
  const mensajeId = String(p.mensajeId ?? '');
  const conversacionId = String(p.conversacionId ?? '');
  const texto = typeof p.texto === 'string' ? p.texto : '';
  const to = String(p.to ?? '');
  const canal = String(p.canal ?? '');
  const claveRele = String(p.claveRele ?? '');
  const tipo = p.tipo === undefined ? 'text' : String(p.tipo);
  if (tipo === 'plantilla') { salida.push(planPlantilla(p, mensajeId, conversacionId, to, canal, claveRele)); continue; }
  if (tipo !== 'text') { salida.push(planAdjunto(p, tipo, mensajeId, conversacionId, to, canal, claveRele, texto)); continue; }

  let sinEnvio = '';
  let reintentable = false;
  if (!mensajeId || !conversacionId) sinEnvio = 'NV-RECLAMO';
  else if (canal !== 'rele' && canal !== 'graph') sinEnvio = 'NV-CANAL';
  else if (!/^[0-9]{8,15}$/.test(to)) sinEnvio = 'NV-DESTINO';
  else if (texto.trim() === '' || texto.length > 1000) sinEnvio = 'NV-TEXTO';
  else if (canal === 'rele' && !/^[A-Za-z0-9_.:-]{16,128}$/.test(claveRele)) sinEnvio = 'NV-CLAVE';
  else if (canal === 'rele' && !releListo) { sinEnvio = 'NV-RELE-CONFIG'; reintentable = true; }

  salida.push({ json: {
    mensajeId, conversacionId, canal, claveRele,
    sinEnvio, reintentable,
    // Por donde sigue el Switch: un mensaje con defecto propio NUNCA entra a un nodo de envio.
    ruta: sinEnvio ? 'ninguna' : canal,
    // Mismo cuerpo para el rele y para Graph: el rele reenvia a Graph tal cual.
    cuerpoEnvio: { messaging_product: 'whatsapp', to, type: 'text', text: { body: texto } },
  }});
}
return salida;
