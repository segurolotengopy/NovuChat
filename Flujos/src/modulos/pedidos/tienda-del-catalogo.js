// =============================================================================
// MÓDULO PEDIDOS · TIENDA DEL CATÁLOGO (prefijo `ti`): lo que el comercio declaró de su tienda (dirección, mapa, horario), cuándo el cliente lo pregunta y la respuesta armada por código.
// =============================================================================
// Etapa E4, pieza D (16/12/2026): sube desde el código propio de un comercio SIN cambiar su conducta.
// Zona: módulo Pedidos. Se INCLUYE en los flujos que la piden (`construir.mjs`), nunca se copia. No toca `tiendas.js` (las tiendas por ciudad de un pedido del catálogo web): esta pieza es la pregunta «¿dónde están? ¿a qué hora abren?».
// Se pega DESPUÉS de `cobro.js` (`cbEsObjeto`, `cbLinea` llegan por `d.linea`, no por nombre) y de `utilidades-de-texto.js` (`utEnlaceDeMapaValido` llega por `d.enlaceDeMapaValido`). Ninguna llamada a una función ajena por nombre: todo entra por `d`.
// Funciones PURAS: sin `require`, red ni reloj. Un dato mal formado o una dependencia ausente falla en voz alta (nunca sale una tienda inventada).
// Datos que lee (los pasa quien llama, de «Config base» y de la respuesta de NovuTienda, nunca esta pieza):
//   - `base`: `ubicacionTienda`, `mapaTienda`, `horarioTienda` (respaldo del tenant, subcampo por subcampo);
//   - `cfg`: `horarioAtencion` (el horario común de la consola);
//   - `respCatalogo`: la respuesta CRUDA del nodo del catálogo (`{ statusCode|status, body }`), campo `tienda` { direccion, enlaceMapa, coordenadas { lat, lng }, horario }.
// Lo que el cliente ve sale SIEMPRE de `d.frase(clave, valores)` (frases del tenant): tiendaNosUbicamos {DIRECCION}, tiendaAquiUbicacion, tiendaMapa {MAPA}, tiendaBotonMapa (sin par Tu/Usted: el flujo lo convierte después con `utAUsted`),
//   tiendaHorario {HORARIO}, tiendaNuestroHorario {HORARIO}, tiendaRetiraEn {DIRECCION}; y las del prompt: promptTienda {UBICACION} {HORARIO}, promptTiendaUbicacion {DATO}, promptTiendaMapa, promptTiendaSinUbicacion, promptTiendaHorario {DATO}, promptTiendaSinHorario.
// Los léxicos del castellano (`TI_*`) y el contrato de NovuTienda (`tienda` en la raíz de la respuesta del catálogo) se quedan aquí, declarados.
// d = { norm, linea, frase, enlaceDeMapaValido, palabrasDelNegocio, palabrasNoCiudad }: `norm(texto)` normaliza (minúsculas, sin tildes ni signos), `linea(texto, max)` deja una sola línea limpia, `frase(clave, valores)` completa una frase del comercio,
//   `enlaceDeMapaValido(v)` dice si v es un enlace https a Google Maps seguro, `palabrasDelNegocio` (arreglo de palabras normalizadas: el nombre del negocio, que cuenta como relleno y como sujeto de «¿dónde está?») y
//   `palabrasNoCiudad` (arreglo de palabras normalizadas: materiales o rubros del comercio que no son una ciudad después de «en»). Ambos son dato del comercio, pueden ir vacíos y, si no son arreglos de textos, `tiCrear` falla en voz alta.
// Cero mensajes por conversación (solo arma el texto de un mensaje que otro nodo ya envía). Sin texto ni nombre de ningún cliente.
const TI_COORDENADA_LIM = { lat: 90, lng: 180 };
const TI_ENLACE_COORDENADAS = 'https://www.google.com/maps/search/?api=1&query=';
// Lo que no es una ciudad después de «en»: «dónde están en stock / en oferta».
const TI_UBI_NO_CIUDAD = new Set(['stock', 'oferta', 'ofertas', 'venta', 'descuento', 'promocion', 'promo', 'catalogo', 'existencia', 'color', 'colores', 'talla', 'tamano', 'camino', 'transito', 'proceso']);   // los materiales o rubros propios de un comercio entran por `d.palabrasNoCiudad`
// Palabras de pedido, envío, pago y de dar datos: con una de ellas la frase no es una pregunta por la tienda.
const TI_UBI_GUARDA = /\b(mi|mis|pedido|pedidos|envio|envios|enviarlo|enviarlos|entrega|entregas|entregar|entreguen|domicilio|compra|compras|orden|paquete|encomienda|comprobante|pago|pagar|pague|qr|transferencia|factura|nit|precio|precios|cuesta|cuanto|catalogo|foto|fotos|producto|productos|pieza|piezas|stock|llega|llegan|llegara|cambiar|cambio|cambiarla|corregir|corrijo|actualizar|anoten|anote|anotar|anota|darles|darle|traigan|traer|lleven|llevar|llevenlo|ya|equivoque|error)\b/;
const TI_UBI_RELLENO = new Set(['ubicado', 'ubicados', 'ubicada', 'ubicadas', 'situado', 'situados', 'ustedes', 'uds', 'ud', 'usted', 'ahora', 'hoy', 'exactamente', 'exacto', 'exacta', 'realmente', 'en', 'que', 'parte', 'lugar', 'zona', 'ciudad', 'direccion', 'calle', 'avenida', 'barrio',
  'la', 'el', 'su', 'sus', 'tu', 'tienda', 'tiendas', 'local', 'locales', 'negocio', 'sucursal', 'sucursales', 'oficina', 'oficinas', 'taller', 'por', 'favor', 'porfa', 'gracias', 'para', 'ir', 'visitarlos', 'visitarlas', 'visitar', 'ver', 'verlos', 'conocerlos', 'conocer', 'puedo', 'poder', 'les', 'los', 'a', 'de', 'del', 'hasta', 'alla', 'ahi', 'si', 'pues', 'oye', 'hola', 'disculpe', 'disculpa', 'perdon']);
const TI_UBI_PIDE = 'cual es|cual seria|cuales son|pasa|pasas|pasame|pasen|pasenme|pase|paseme|pasar|manda|mandas|mandame|manden|mandenme|mande|mandeme|mandar|envia|envias|enviame|envien|envienme|envieme|enviar|dame|deme|dime|digame|dices|dice|decir|dar|indica|indicas|indicame|indiqueme|indicar|comparte|compartes|compartame|compartime|compartir|necesito|quiero|quisiera|queria|saber|conocer|tienen|tiene|tienes|favor|link|enlace|pasan|mandan|envian|dan|pueden pasar|pueden mandar|pueden enviar|pueden dar|podrian pasar|podrian mandar|podrian enviar|podrian dar';
const TI_UBI_NOMBRE = 'direccion|ubicacion|mapa|google maps|gmaps|maps';
// Lo que puede ir ANTES de «dónde» sin cambiar la pregunta: relleno y verbos de pedir; «la billetera dónde está» no es la pregunta de la tienda (hay otra cosa antes).
const TI_UBI_ANTES = new Set(Array.from(TI_UBI_RELLENO).concat(TI_UBI_PIDE.split('|').join(' ').split(' '), ['y', 'e', 'una', 'consulta', 'duda', 'me', 'nos', 'pueden', 'podrian', 'podria', 'oiga', 'buenas', 'buenos', 'dias', 'tardes', 'noches', 'hey', 'tengo', 'una', 'pregunta', 'ah', 'ok']));
const TI_UBI_PEGADO = new RegExp('\\b(?:' + TI_UBI_PIDE + ')(?: (?:la|el|su|tu|me|nos|de|del)){0,3} (?:' + TI_UBI_NOMBRE + ')\\b');
// «¿Y dónde está?» sin sujeto de tienda, con un pedido o un QR en curso, bien puede ser «¿dónde está MI PEDIDO?»: ahí NO se contesta la dirección de la tienda. Con el sujeto («la tienda», «ustedes», «ubicados»…) sí.
const TI_UBI_SUJETO = '(?:tienda|tiendas|local|locales|negocio|sucursal|sucursales|oficina|oficinas|taller|ustedes|uds|ud|usted|ubicad[oa]s?|ubican|ubica|encuentran|encuentra)';   // las palabras del negocio se suman en `tiCrear`
const TI_HOR_RELLENO = new Set(Array.from(TI_UBI_RELLENO).concat(TI_UBI_PIDE.split('|').join(' ').split(' '), ['y', 'e', 'hoy', 'manana', 'domingo', 'domingos', 'sabado', 'sabados', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'feriado', 'feriados', 'todos', 'todas', 'dias', 'semana', 'fines', 'atencion', 'apertura', 'comercial', 'abierto', 'abiertos', 'abierta', 'abiertas', 'tambien', 'tarde', 'noche', 'mediodia', 'esta', 'estan', 'es', 'son', 'cual', 'cuales', 'tiene', 'tienen', 'atienden', 'atiende', 'abren', 'trabajan', 'ubicacion', 'direccion']));
const TI_HOR_FRASES = [
  /\ba que hora (?:abren|cierran|atienden|abre|cierra|atiende|se abre|se cierra|puedo ir|puedo pasar|puedo visitarlos|puedo recoger|estan abiertos|estan abiertas|trabajan|funcionan)\b/,
  /\b(?:hasta|desde) que hora (?:abren|atienden|cierran|estan|trabajan|funcionan|abre|atiende|cierra)\b/,
  /\bque dias (?:abren|atienden|trabajan|cierran)\b/,
  /\bhorarios?\b/,
  /\b(?:abren|cierran|estan abiertos|estan abiertas)\b/,
  // «¿atienden los sábados?»: el resto de la frase solo puede ser relleno, días y momentos («¿atienden pedidos por WhatsApp?» no es del horario).
  /\b(?:atienden|atiende)\b/,
];
const TI_PIDE_ALGO = /\b(?:donde|como|cual|cuales|que|pas\w*|manda\w*|envi\w*|dame|deme|dime|digame|indic\w*|compart\w*|necesito|quiero|quisiera|queria|saber|conocer|tienen|tiene|tienes|abren|cierran|atienden|hora|a que)\b/;
// El corte en frases: puntuación, coma y un « y » seguido de otra pregunta de tienda.
const TI_CORTE_FRASES = /([?¿!.;\n,]+|\s+y\s+(?=(?:a qu[eé] hora|hasta qu[eé] hora|qu[eé] horario|el horario|d[oó]nde|c[oó]mo llego|la direcci[oó]n|la ubicaci[oó]n|su direcci[oó]n|su ubicaci[oó]n|en qu[eé] horarios?|en qu[eé] horas?|cu[aá]l es)\b))/i;
// «dirección: calle X», «horario: 8 a 12»: es el cliente dando un dato (sin tildes, para mirar el texto crudo).
const TI_SIN_TILDES = /[̀-ͯ]/g;
const TI_DATO_DIRECCION = /\b(direccion|ubicacion|domicilio)\s*[:=]/i;
const TI_DATO_HORARIO = /\bhorarios?\s*[:=]/i;
// Un dato de un tercero con enlaces o dominios es «sin dato».
const TI_ENLACE_EN_TEXTO = /https?:|www\.|\b[a-z0-9-]+\.[a-z]{2,}\//i;
const TI_DOMINIO_EN_TEXTO = /\b[a-z0-9-]+\.(com|net|org|bo|ar|app|gl|io|me|co|info|biz|xyz|link|ly|site|online)\b/i;
const TI_PEDIDOS_DE_UBICACION = [
  /\bdonde (estan ubicad[oa]s?|esta ubicad[oa]|se ubican|se ubica|se encuentran|se encuentra|los puedo encontrar|puedo encontrarlos|los encuentro|les encuentro|los ubico|puedo ir|puedo visitarlos|quedan|queda|esta|estan|es|ubican|atienden|trabajan|funcionan)\b(.*)$/,
];
function tiObjeto(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }
// La respuesta de un nodo HTTP de n8n (`{ statusCode, body }`, con el cuerpo ya objeto o aún texto) a la forma `{ status, body }`.
function tiRespuestaHttp(resp) {
  const r = tiObjeto(resp) ? resp : {};
  let body = r.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = undefined; } }
  const status = Number(r.statusCode !== undefined ? r.statusCode : r.status);
  return { status: Number.isFinite(status) ? status : undefined, body: body };
}
// ¿Lo que sigue a «dónde están …» es relleno o «en <ciudad>» (hasta tres palabras, que no sea «en stock»)? Nunca un nombre de ciudad escrito aquí.
function tiUbiCola(cola, relleno, noCiudad) {
  const w = String(cola || '').split(' ').filter((x) => x !== '');
  if (w.every((x) => relleno.has(x))) return true;
  const i = w.indexOf('en');
  return i >= 0 && w.slice(0, i).every((x) => relleno.has(x)) && w.length - i - 1 >= 1 && w.length - i - 1 <= 3 && !w.slice(i + 1).some((x) => noCiudad.has(x));
}
// Una lista de palabras del comercio ya normalizadas (minúsculas, sin tildes, solo letras y cifras): se valida al crear.
function tiPalabras(valor, nombre) {
  if (!Array.isArray(valor) || valor.some((p) => typeof p !== 'string' || !/^[a-z0-9]+$/.test(p))) throw new Error('tiCrear: `d.' + nombre + '` debe ser un arreglo de palabras en minúsculas, sin tildes ni signos (puede ir vacío)');
  return valor;
}
function tiCrear(d) {
  if (d === null || typeof d !== 'object') throw new Error('tiCrear: falta `d` ({ norm, linea, frase, enlaceDeMapaValido })');
  for (const k of ['norm', 'linea', 'frase', 'enlaceDeMapaValido']) if (typeof d[k] !== 'function') throw new Error('tiCrear: `d.' + k + '` debe ser una función');
  // Lo propio del comercio (dato, nunca escrito aquí): sus palabras de negocio («relleno» de una pregunta por la tienda y sujeto de «dónde está») y las que NO son una ciudad después de «en» (sus materiales o rubros).
  const palabrasNegocio = tiPalabras(d.palabrasDelNegocio, 'palabrasDelNegocio');
  const noCiudad = new Set(Array.from(TI_UBI_NO_CIUDAD).concat(tiPalabras(d.palabrasNoCiudad, 'palabrasNoCiudad')));
  const relleno = new Set(Array.from(TI_UBI_RELLENO).concat(palabrasNegocio));
  const antes = new Set(Array.from(TI_UBI_ANTES).concat(palabrasNegocio));
  const horRelleno = new Set(Array.from(TI_HOR_RELLENO).concat(palabrasNegocio));
  const sujeto = new RegExp('\\b(?:' + TI_UBI_SUJETO + (palabrasNegocio.length ? '|' + palabrasNegocio.join('|') : '') + ')\\b');
  const ubiCola = (cola) => tiUbiCola(cola, relleno, noCiudad);
  const punto = (x) => (/[.!?]$/.test(x) ? x : x + '.');
  // LOW de seguridad: la dirección y el horario son texto de un tercero (NovuTienda o el tenant): entran al prompt delimitados con <<< >>> como DATOS, sin los delimitadores dentro.
  const dato = (x) => '<<<' + String(x).replace(/<<<|>>>/g, ' ') + '>>>';
  // El enlace: solo https a Google Maps (lo decide `d.enlaceDeMapaValido`); cualquier otra cosa, '' (sin dato).
  const mapaTienda = (base) => (d.enlaceDeMapaValido(tiObjeto(base) ? base.mapaTienda : '') ? base.mapaTienda : '');
  // Un texto de un tercero (dirección u horario): una línea, sin marcas de WhatsApp (`*_~` y la comilla invertida), y sin enlaces ni dominios: con uno, «sin dato».
  const textoDeTienda = (v) => {
    if (typeof v !== 'string' || /^REEMPLAZAR_/.test(v)) return '';
    const t = d.linea(v.replace(/[*_~`]/g, ''), 200);
    if (TI_ENLACE_EN_TEXTO.test(t) || TI_DOMINIO_EN_TEXTO.test(t)) return '';
    return t;
  };
  // Lo que NovuTienda dice de la tienda (`tienda` en la raíz de la respuesta del catálogo): { direccion, mapa, horario }, cada uno '' si falta o no es válido. Con el enlace ausente o inválido y unas coordenadas en rango, el enlace limpio de Google Maps.
  const tiendaDelCatalogo = (resp) => {
    const r = tiRespuestaHttp(resp);
    const t = r.status === 200 && tiObjeto(r.body) && tiObjeto(r.body.tienda) ? r.body.tienda : {};
    let mapa = d.enlaceDeMapaValido(t.enlaceMapa) ? t.enlaceMapa : '';
    const c = tiObjeto(t.coordenadas) ? t.coordenadas : null;
    if (mapa === '' && c && typeof c.lat === 'number' && typeof c.lng === 'number' && Number.isFinite(c.lat) && Number.isFinite(c.lng) && Math.abs(c.lat) <= TI_COORDENADA_LIM.lat && Math.abs(c.lng) <= TI_COORDENADA_LIM.lng) {
      mapa = TI_ENLACE_COORDENADAS + c.lat.toFixed(6) + '%2C' + c.lng.toFixed(6);
    }
    return { direccion: textoDeTienda(t.direccion), mapa: mapa, horario: textoDeTienda(t.horario) };
  };
  // El dato final: el del catálogo y, solo donde el catálogo no trajo ese subcampo, el del tenant (y el horario común de la consola).
  const ubicacion = (base, respCatalogo, cfg) => {
    const b = tiObjeto(base) ? base : {};
    const k = tiendaDelCatalogo(respCatalogo);
    const direccion = k.direccion !== '' ? k.direccion : textoDeTienda(b.ubicacionTienda);
    const mapa = k.mapa !== '' ? k.mapa : mapaTienda(b);
    const horario = textoDeTienda(b.horarioDeConsola) !== '' ? textoDeTienda(b.horarioDeConsola) : k.horario !== '' ? k.horario : (textoDeTienda(b.horarioTienda) !== '' ? textoDeTienda(b.horarioTienda) : textoDeTienda(tiObjeto(cfg) ? cfg.horarioAtencion : ''));
    return { direccion: direccion, mapa: mapa, horario: horario, hayDato: direccion !== '' || mapa !== '' };
  };
  // Lo que el comercio declaró de su tienda, para el PROMPT del modelo. Lo que falta NO se inventa.
  const datosParaPrompt = (base, cfg, respCatalogo) => {
    const u = ubicacion(base, respCatalogo, cfg);
    const ub = u.direccion !== '' ? d.frase('promptTiendaUbicacion', { DATO: dato(u.direccion) })
      : (u.mapa !== '' ? d.frase('promptTiendaUbicacion', { DATO: d.frase('promptTiendaMapa', {}) }) : d.frase('promptTiendaSinUbicacion', {}));
    const hor = u.horario !== '' ? d.frase('promptTiendaHorario', { DATO: dato(u.horario) }) : d.frase('promptTiendaSinHorario', {});
    return d.frase('promptTienda', { UBICACION: ub, HORARIO: hor });
  };
  // «Retira en: <dirección>» con el dato del comercio; sin dirección cargada, nada (jamás una inventada). El párrafo aparte (línea en blanco) lo pone el código: la frase no lo lleva (16/12/2026).
  const retiroEn = (c) => {
    const u = ubicacion(c.base, c.respCatalogo, c.cfg);
    return u.direccion !== '' ? '\n\n' + d.frase('tiendaRetiraEn', { DIRECCION: punto(u.direccion) }) : '';
  };
  // El cliente pregunta DÓNDE queda la tienda (texto normalizado `n`; `crudo` es el texto original, solo para ver un «dirección:» de datos). Estructural y a propósito estrecho; nunca con cifras ni palabras de envío, pedido o pago.
  const pideUbicacion = (n, crudo, enCurso) => {
    const t = String(n || '');
    const palabras = t === '' ? [] : t.split(' ');
    if (palabras.length === 0 || palabras.length > 12 || /\d/.test(t) || TI_UBI_GUARDA.test(t)) return false;
    if (TI_DATO_DIRECCION.test(String(crudo || '').normalize('NFD').replace(TI_SIN_TILDES, ''))) return false;
    const m = TI_PEDIDOS_DE_UBICACION[0].exec(t);
    const sinSujeto = enCurso === true && ['esta', 'estan', 'es'].includes(m ? m[1] : '') && !sujeto.test(t);
    const antesDe = (x) => t.slice(0, x.index).split(' ').filter((p) => p !== '').every((p) => antes.has(p));
    if (m && !sinSujeto && antesDe(m) && ubiCola(m[2])) return true;
    const z = /\ben que (?:zona|parte|lugar|ciudad|calle|avenida|barrio|direccion|sector) (?:estan ubicad[oa]s?|se ubican|se encuentran|estan|quedan|queda|atienden|esta|es)\b(.*)$/.exec(t);
    if (z && antesDe(z) && ubiCola(z[1])) return true;
    const u = /\bestan ubicad[oa]s?\b(.*)$/.exec(t);
    if (u && antesDe(u) && ubiCola(u[1])) return true;
    const l = /\bcomo (?:llego|llegar|se llega|puedo llegar|llegamos|voy|puedo ir|ir|los encuentro|les encuentro|encontrarlos|encuentro la tienda)\b(.*)$/.exec(t);
    if (l && ubiCola(l[1])) return true;
    const nombre = new RegExp('\\b(?:' + TI_UBI_NOMBRE + ')\\b(?: (\\w+))?').exec(t);
    if (nombre) {
      const sig = nombre[1] || '';
      if (['es', 'seria', 'son', 'calle', 'av', 'avenida', 'zona', 'barrio', 'esquina', 'entre', 'numero', 'nro', 'sobre', 'frente', 'cerca', 'pasaje', 'carretera', 'jr'].includes(sig)) return false;
      if (/\b(mapa|google maps|gmaps|maps)\b/.test(t) && /\b(comprar|quiero un|quiero una|vende|venden|vendes|un mapa|mapamundi|tapiz|mural)\b/.test(t)) return false;
      const solo = /^(?:(?:hola|buenas|buenos dias|buen dia|buenas tardes|buenas noches|hey|disculpe|disculpa|perdon|oiga|oye|y) )*(?:la |su |tu |sus |el )?(?:direccion|ubicacion|mapa|google maps|gmaps|maps)(?: exacta| de la tienda| del local| de la casa| de su tienda| del negocio| de su local| de ustedes| de tu tienda)?(?: por favor| porfavor| porfa| gracias| pf)?$/.test(t);
      if (solo) return true;
      const pegado = TI_UBI_PEGADO.exec(t);
      if (pegado) { const resto = t.slice(pegado.index + pegado[0].length).trim(); if (resto === '' || ubiCola(resto)) return true; }
    }
    if (/\b(?:tienda|local|sucursal|oficina|showroom) fisic[oa]\b/.test(t) && !/\bno\b/.test(t) && /\b(tienen|tiene|tienes|hay|cuentan)\b/.test(t)) return true;
    return false;
  };
  // «horario», «¿a qué hora abren/cierran?», «¿abren los domingos?». Mismas reglas: estrecho, sin cifras, sin palabras de envío/pedido/pago, nunca «horario: …».
  const pideHorario = (n, crudo) => {
    const t = String(n || '').replace(/\bq\b/g, 'que');
    const palabras = t === '' ? [] : t.split(' ');
    if (palabras.length === 0 || palabras.length > 12 || /\d/.test(t) || TI_UBI_GUARDA.test(t)) return false;
    if (TI_DATO_HORARIO.test(String(crudo || '').normalize('NFD').replace(TI_SIN_TILDES, ''))) return false;
    for (const re of TI_HOR_FRASES) {
      const k = re.exec(t);
      if (!k) continue;
      const resto = (t.slice(0, k.index) + ' ' + t.slice(k.index + k[0].length)).split(' ').filter((x) => x !== '');
      return resto.every((x) => horRelleno.has(x));
    }
    return false;
  };
  // Qué pregunta el mensaje sobre la tienda: { ubicacion, horario, resto }. `resto` es lo que NO es de la tienda ni relleno; con `resto` vacío se contesta entera por código, con `resto` el turno sigue con el modelo y la respuesta va antepuesta (0 mensajes agregados).
  const preguntaDeTienda = (crudo, enCurso) => {
    const base = String(crudo === undefined || crudo === null ? '' : crudo);
    const trozos = base.split(TI_CORTE_FRASES);
    const frases = [];
    for (let i = 0; i < trozos.length; i += 2) {
      const texto = (trozos[i] || '').trim();
      if (texto !== '') frases.push({ texto: texto, coma: /^\s*,/.test(trozos[i + 1] || '') });
    }
    let hayUbicacion = false;
    let hayHorario = false;
    let previaUbicacion = false;
    const resto = [];
    for (const f of frases) {
      const fr = f.texto;
      const n = d.norm(fr);
      let u = pideUbicacion(n, fr, enCurso);
      let h = pideHorario(n, fr); if (h && /\b(?:ubicacion|direccion)\b/.test(n)) u = true;
      if (f.coma && !TI_PIDE_ALGO.test(n)) { u = false; h = false; }
      if (u) hayUbicacion = true;
      if (h) hayHorario = true;
      const colaDeCiudad = previaUbicacion && /^en /.test(n) && ubiCola(n);
      if (!u && !h && !colaDeCiudad && !n.split(' ').every((x) => relleno.has(x))) resto.push(fr);
      previaUbicacion = u;
    }
    return { ubicacion: hayUbicacion, horario: hayHorario, resto: resto.join('. ') };
  };
  // ¿Hay dato para contestar lo que se preguntó? Ubicación: dirección o mapa. Horario: el horario.
  const tieneDato = (u, pu, ph) => (!pu || u.hayDato) && (!ph || u.horario !== '');
  // El texto de la respuesta de la tienda, UN solo armado para el mensaje propio y para el antepuesto. `conMapa`: el enlace va escrito en el texto (cuando el mensaje no puede llevar un botón de enlace).
  const respuesta = (u, pu, ph, conMapa) => {
    const partes = [];
    if (pu) {
      partes.push(u.direccion !== '' ? d.frase('tiendaNosUbicamos', { DIRECCION: punto(u.direccion) }) : d.frase('tiendaAquiUbicacion', {}));
      if (u.mapa !== '') partes.push(conMapa === true ? d.frase('tiendaMapa', { MAPA: u.mapa }) : (u.direccion !== '' ? d.frase('tiendaBotonMapa', {}) : ''));
      if (u.horario !== '') partes.push(d.frase('tiendaHorario', { HORARIO: punto(u.horario) }));
    } else if (ph) partes.push(d.frase('tiendaNuestroHorario', { HORARIO: punto(u.horario) }));
    return partes.filter((x) => x !== '').join('\n\n');
  };
  return { textoDeTienda: textoDeTienda, mapaTienda: mapaTienda, tiendaDelCatalogo: tiendaDelCatalogo, ubicacion: ubicacion, datosParaPrompt: datosParaPrompt, retiroEn: retiroEn, pideUbicacion: pideUbicacion, pideHorario: pideHorario, preguntaDeTienda: preguntaDeTienda, tieneDato: tieneDato, respuesta: respuesta };
}
