// =============================================================================
// WL (prefijo `wl`): lo PROPIO del flujo de venta de Walisuma (tenant `walisuma`)
// =============================================================================
// ESQUELETO (PR-2). Se pega DELANTE de `_comun.js` (de `venta-digital/src/nodos/`) y del código de cada nodo, DESPUÉS de la base común de las ventas digitales (`venta-digital/src/`: `cobro.js`, `avisos.js` y
// `conversacion.js`, prefijos `cb`, `av` y `vd`). Aquí quedan SOLO los datos y los textos de Walisuma, y el objeto `CN_TENANT` con el que los nodos comunes leen lo que es del tenant (la clave de su ficha y cómo se
// lee la ficha). JavaScript plano: sin `require`, `URL`, `Buffer` ni `crypto`, y nada de red.
//
// Lo que PR-3 agrega a este archivo: la guía de voz y el prompt de la conversación, el lector del panel (catálogo, cobro y campañas de `configuracionFlujo`), los textos de la venta y del aviso al comercio. La guía de voz
// no está en el repositorio: la pone quien diseña la conversación (no se inventa aquí).
//
// REGLAS QUE ESTA LIBRERÍA HACE CUMPLIR (el prompt NO es una barrera):
//   - un texto fijo del flujo nunca dice «acreditado», «verificado» ni «recibimos tu pago», y nunca niega ser una IA (`wlSeguro`); «Pedido confirmado» solo lo dice el CÓDIGO (excepción acotada);
//   - todo texto fijo trata al cliente de USTED y habla en primera persona del plural (decisión 11 de Andres, 18/11/2026);
//   - la clave de la ficha de un teléfono es SIEMPRE `messages[0].from` (la fija el nodo «Normalizar entrada»); dos teléfonos nunca comparten ficha.

// La ficha de un teléfono se olvida a las 48 horas sin actividad; el mapa de fichas no pasa de 1.000 (n8n graba TODAS en cada ejecución).
const WL_OLVIDO_MS = 48 * 60 * 60 * 1000;
const WL_TOPE_FICHAS = 1000;
const WL_TOPE_IDS = 40;
const WL_VENTANA_FUERA_DE_PAIS_MS = 24 * 60 * 60 * 1000;   // el texto fijo a un número de otro país sale a lo más una vez en 24 h
const WL_MODELO = 'gemini-3.5-flash-lite';

// NIEGA_IA (prohibición 4 de CLAUDE.md): ningún texto que ve el cliente puede negar que es una IA. La expresión es la pieza común `NIEGA_IA_NORMALIZADO` (`Flujos/src/core/texto/niega-ia-normalizado.js`, incluida en `librerias`); se aplica al texto NORMALIZADO (`wlNorm`).
// NIEGA_IA PROPIA de Walisuma (revisión del PR #1020): lo que `NIEGA_IA_NORMALIZADO` (pieza común de core) no cubre. Presentarse como una persona con NOMBRE PROPIO
// («soy Carla, de ventas», «me llamo Carla») o decir que «le atiende un asesor / una persona / nuestra encargada» es una negación implícita de ser una IA. Se prueba sobre el texto NORMALIZADO.
// «Soy el asistente de atención y ventas» y «esto lo atiende directamente nuestra encargada» (derivación) NO caen: la primera nombra al asistente, la segunda no dice que quien escribe sea ella.
const WL_NIEGA_IA_EXTRA = /\b(?:le|lo|la|te) (?:atiende|esta atendiendo|escribe|responde|contesta) (?:un |una |nuestra |nuestro |el |la )?(?:asesor\w*|persona\w*|encargad[oa]s?|ejecutiv\w*|vendedor\w*|agente|operador\w*)\b(?! en (?:la )?tienda)|\bsoy (?!el |la |un |una |su |tu |asistente\b|del\b|de\b|parte\b)[a-z]{2,20} (?:del equipo|de ventas|de atencion|de walisuma|de la tienda|de servicio|de la marca|su asesor\w*|su encargad[oa])\b|\b(?:le|te) (?:saluda|escribe|habla) (?!el asistente|un asistente|nuestra |nuestro |el equipo)[a-z]{2,20}(?: [a-z]{2,20})?,? (?:del equipo|de ventas|de atencion|de walisuma)\b/;
// Y presentarse con un NOMBRE PROPIO, mirado en el texto SIN normalizar (mayúscula inicial): «Soy Carla.», «Hola, soy Carla 😊», «Le saluda Carla», «Le atiende Carla.», «Me llamo Carla».
// «Soy el asistente…» / «la asistente» no caen; «Me llamó la atención…» tampoco (la tilde de «llamó» y la minúscula de «la»).
// (quinta pasada) Presentarse o FIRMAR con un nombre de persona es una negación implícita de ser una IA. Una función con reglas simples, mirada en el texto SIN normalizar:
//   - «soy <Nombre>» (también «soy la encargada Carla», «Soy CARLA») y «Habla <Nombre>» al comienzo de una oración → negación;
//   - «le/te atiende|saluda|habla|escribe <Nombre>» → negación, SALVO que siga «en la tienda / en la sucursal» (describe a quien atiende en la tienda: «Le atiende Rosa en la tienda.»);
//   - «Aquí <Nombre>» y las despedidas («Saludos», «Un saludo», «Atentamente», «Atte.», «Cordialmente», «Con gusto») + <Nombre> → negación SOLO si el nombre cierra la oración
//     (punto, fin, guion, «aquí» o una coma seguida de minúscula) y no le sigue otra palabra con mayúscula («Aquí, Bufanda Vicuña Clásica: …» no cae);
//   - «me llamo» / «mi nombre es» + cualquier palabra (sin exigir mayúscula) que no sea «el/la asistente».
// <Nombre> = una palabra con mayúscula inicial (o toda en mayúsculas) que NO está en `wlDato('palabrasNoNombre')` (artículos, la marca, cargos, ciudades y zonas de las tiendas).
// RIESGO RESIDUAL declarado: un nombre de persona que coincide con una palabra de esa lista, o una firma sin despedida ni «soy» («— Carla»), no se detecta.
function wlNiegaConNombre(texto) {
  const t = String(texto === undefined || texto === null ? '' : texto).normalize('NFKC');
  const NOMBRE = '(\\p{Lu}(?:\\p{Ll}{1,20}|\\p{Lu}{1,20}))(?![\\p{L}\\p{N}])';
  const CARGO = '(?:(?:[Ll]a|[Ee]l)\\s+)?(?:(?:encargad[oa]|se[nñ]orita|se[nñ]ora|se[nñ]or|asesora?|vendedora?|ejecutiv[oa])\\s+)?';
  const ANTES = '(?:^|[\\s¡¿,.;:!(\\-–—])';
  const reglas = [
    [ANTES + '(?:[Ss]oy|SOY)\\s+' + CARGO + NOMBRE, 'siempre'],
    ['(?:^|[.!?¡¿\\n]\\s{0,3})[Hh]abla\\s+' + CARGO + NOMBRE, 'siempre'],
    [ANTES + '(?:[Ll]e|[Tt]e)\\s+(?:atiende|saluda|habla|escribe)\\s+' + CARGO + NOMBRE, 'sin_tienda'],
    [ANTES + '[Aa]qu[ií],?\\s+' + NOMBRE, 'cierra'],
    [ANTES + '(?:[Ss]aludos|[Uu]n saludo|[Aa]tentamente|[Aa]tte\\.?|[Cc]ordialmente|[Cc]on gusto)[,.:]?\\s+' + NOMBRE, 'cierra'],
  ];
  const plegar = (x) => x.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  for (const [fuente, modo] of reglas) {
    const re = new RegExp(fuente, 'gu');
    let m;
    while ((m = re.exec(t)) !== null) {
      if (wlDato('palabrasNoNombre').indexOf(plegar(m[1])) >= 0) continue;
      const despues = t.slice(m.index + m[0].length);
      if (modo === 'siempre') return true;
      if (modo === 'sin_tienda') { if (/^\s+en\s+(?:la\s+|nuestra\s+)?(?:tienda|sucursal)\b/i.test(despues)) continue; return true; }
      if (/^\s+\p{Lu}/u.test(despues)) continue;
      if (/^(?:\s*(?:[.!?…\-–—)]|$)|\s+aqu[ií](?![\p{L}])|,\s*\p{Ll})/u.test(despues)) return true;
    }
  }
  return /(?:^|[\s¡¿,.;:!(])[Mm](?:e llamo|i nombre es)\s+(?!(?:el|la)\s+asistente|asistente)\p{L}{2,20}/u.test(t);
}

// Lo que el cliente ve cuando manda algo que este canal no lee (sticker, ubicación, contacto, mensaje no soportado o un medio sin id): texto cortés fijo, sin modelo, una sola invitación y ninguna promesa.
// Un número de otro país (prefijo no permitido en «Config del negocio»): un texto fijo, sin modelo, sin medios y sin promesas. PROVISIONAL: el texto definitivo lo decide el comercio.
// INALCANZABLE desde el 10/11/2026: el comercio decidió que «todos se atienden igual» y el dato `prefijosPermitidos` trae todos los dígitos iniciales (1 a 9), así que `fueraDePais` queda en falso. Se conserva por si el comercio vuelve a restringir países.

// -----------------------------------------------------------------------------
// LOS DATOS DEL COMERCIO (Etapa 2 de la migración, 30/11/2026). Los textos fijos, las intros de derivación, los motivos de aviso, las frases prohibidas, las palabras del catálogo, la guía de voz y el botón
// ya NO están en este archivo: viven en `admin/scripts/datos/walisuma/config-base.json`, y el armado (lector común `Flujos/src/core/datos/datos-del-tenant.mjs`) los escribe en «Config base», cada clave como
// texto JSON. Aquí solo se leen en tiempo de ejecución. Sin el dato, el flujo falla en voz alta: nunca sale un texto inventado ni vacío.
// -----------------------------------------------------------------------------
const WL_CACHE_DATOS = {};
function wlDato(clave) {
  const base = cnPrimero('Config base') || {};
  const crudo = base[clave];
  if (typeof crudo !== 'string' || crudo === '') throw new Error('Falta el dato «' + clave + '» en «Config base» (datos del comercio)');
  const previo = WL_CACHE_DATOS[clave];
  if (previo && previo.crudo === crudo) return previo.valor;
  const valor = JSON.parse(crudo);
  WL_CACHE_DATOS[clave] = { crudo: crudo, valor: valor };
  return valor;
}
// Un texto fijo del comercio (dato `textos`).
function wlTextoFijo(clave) {
  const t = wlDato('textos');
  if (typeof t[clave] !== 'string' || t[clave].trim() === '') throw new Error('Falta el texto «' + clave + '» (o está vacío) en los datos del comercio');
  return t[clave];
}
// Una intro de derivación por motivo (dato `derivacionIntros`): sin ella, error; nunca «undefined» hacia el cliente.
function wlIntro(motivo) {
  const i = wlDato('derivacionIntros');
  if (typeof i[motivo] !== 'string' || i[motivo].trim() === '') throw new Error('Falta la intro «' + motivo + '» (o está vacía) en los datos del comercio');
  return i[motivo];
}
// Un campo de texto de un dato con forma de objeto (por ejemplo `botonDerivacion`): sin él, o vacío, error.
function wlCampo(clave, sub) {
  const d = wlDato(clave);
  if (d === null || typeof d !== 'object' || typeof d[sub] !== 'string' || d[sub].trim() === '') throw new Error('Falta «' + clave + '.' + sub + '» (o está vacío) en los datos del comercio');
  return d[sub];
}
// Las opciones de cada pieza común que este flujo enciende por dato (`opcionesComunes`): cada una debe estar declarada y ser verdadera o falsa.
const WL_OPCIONES_DE = { botonDelCatalogo: ['soloTexto', 'sinAcortar'], intencionDeCatalogo: ['estrecha'] };
// Las opciones de una pieza (dato `opcionesComunes`): sin ellas, o con una opción ausente o que no es booleana, error. Una opción ausente NUNCA vuelve en silencio a la conducta común.
function wlOpciones(pieza) {
  const nombres = WL_OPCIONES_DE[pieza];
  if (!Array.isArray(nombres)) throw new Error('Pieza común desconocida «' + pieza + '» en las opciones del comercio');
  const d = wlDato('opcionesComunes');
  const o = d !== null && typeof d === 'object' ? d[pieza] : undefined;
  if (o === null || typeof o !== 'object' || Array.isArray(o)) throw new Error('Faltan las opciones «' + pieza + '» en los datos del comercio');
  for (const k of nombres) if (typeof o[k] !== 'boolean') throw new Error('Falta la opción «' + pieza + '.' + k + '» (verdadera o falsa) en los datos del comercio');
  // Una clave que la pieza no conoce se rechaza: nunca se ignora en silencio.
  for (const k of Object.keys(o)) if (nombres.indexOf(k) < 0) throw new Error('La opción «' + pieza + '.' + k + '» no existe (las de esta pieza: ' + nombres.join(', ') + ')');
  return o;
}
// LAS FRASES CON MARCADORES (Etapa 3b; dato `frases`): cada plantilla es un texto fijo del comercio con huecos `{CLAVE}`; el código arma los valores y `ctFrase` (core) la completa en una sola pasada, con el valor literal. Sin la plantilla, o con un valor que falta o sobra, lanza: nunca un texto a medias.
function wlPlantilla(clave) {
  const f = wlDato('frases');
  if (f === null || typeof f !== 'object' || typeof f[clave] !== 'string' || f[clave].trim() === '') throw new Error('Falta la frase «' + clave + '» (o está vacía) en los datos del comercio');
  return f[clave];
}
function wlFrase(clave, valores) { return ctFrase(wlPlantilla(clave), valores === undefined ? {} : valores); }
// Lo que una plantilla dice ANTES de su primer marcador (para ubicarla dentro de un texto ya armado); si empieza por un marcador, error.
function wlPrefijoDeFrase(clave) {
  const p = wlPlantilla(clave);
  const i = p.search(/\{[A-Z][A-Z0-9_]*\}/);
  const prefijo = i < 0 ? p : p.slice(0, i);
  if (prefijo.trim() === '') throw new Error('La frase «' + clave + '» no tiene texto antes de su primer marcador');
  return prefijo;
}

function wlTexto(v) {
  return String(v === undefined || v === null ? '' : v).trim();
}
function wlNorm(t) {
  return String(t === undefined || t === null ? '' : t).normalize('NFKC').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
// El texto que escribe el cliente llega recortado en el borde y sin caracteres de control.
function wlLineaCliente(v, max) {
  return String(v === undefined || v === null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u2028\u2029]/g, ' ').slice(0, max);
}
// «PEDIDO CONFIRMADO» (decisión 1 de Andres, 18/11/2026): la red común `CB_PROHIBIDAS` prohíbe «confirmad» y NO se cambia. Excepción ACOTADA: solo la frase fija EXACTA
// que arma el CÓDIGO al comienzo del texto del comprobante que coincide («Pedido confirmado.» o «Pedido confirmado WAL-AAMMDD-NNN.»), y solo cuando quien llama pasa este permiso,
// que es un objeto (ningún texto del modelo ni del cliente puede fabricarlo). Se quita SOLO esa frase y el resto del texto se prueba entero contra la red.
const WL_PERMISO_CONFIRMADO = Object.freeze({ permiso: 'pedido-confirmado' });
// Desde la Etapa 3b la frase sale de `frases.pedidoConfirmado` («Pedido confirmado{CODIGO}.»): EXACTAMENTE un `{CODIGO}` (se traduce a `(?: WAL-AAMMDD-NNN)?`) y ningún otro marcador. El texto de alrededor vuelve a pasar por `CB_PROHIBIDAS` (sin la frase «pedido confirmado»,
// la excepción acotada de arriba): con un dato como «Pago acreditado{CODIGO}.» no hay permiso (null) y el texto cae en la red completa, o sea al saludo mínimo. Con el dato de hoy la expresión es la de antes: /^Pedido confirmado(?: WAL-\d{6}-\d{3})?\./.
function wlFraseConfirmado() {
  const plantilla = wlPlantilla('pedidoConfirmado');
  const marcadores = plantilla.match(/\{[A-Z][A-Z0-9_]*\}/g) || [];
  if (marcadores.length !== 1 || marcadores[0] !== '{CODIGO}') throw new Error('La frase «pedidoConfirmado» debe traer exactamente un {CODIGO} y ningún otro marcador');
  const partes = plantilla.split('{CODIGO}');
  if (CB_PROHIBIDAS.test(cbCanon(partes.join(' ')).replace(/\bpedido confirmado\b/g, ' '))) return null;
  const literal = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('^' + literal(partes[0]) + '(?: WAL-\\d{6}-\\d{3})?' + literal(partes[1]));
}
// Un texto que el flujo escribe por su cuenta pasa por aquí: si cayera en NIEGA_IA o afirmara un pago (`CB_PROHIBIDAS`, de `cobro.js`), sale el mínimo.
// SIN la pieza común `identidad.js` (`ctConIA`): decisión 2 de Andres (18/11/2026), dice que es una IA SOLO si le preguntan (texto fijo `wlTextoFijo('identidad')`) y nunca lo niega (`NIEGA_IA_NORMALIZADO`).
// Excepción PERMANENTE declarada en `admin/pruebas/core/ux/identidad.ts` (`EXCEPCIONES_DE_IDENTIDAD`, dueño Andres, 19/11/2026).
function wlSeguro(texto, permiso) {
  const t = String(texto === undefined || texto === null ? '' : texto);
  if (NIEGA_IA_NORMALIZADO.test(wlNorm(t)) || WL_NIEGA_IA_EXTRA.test(wlNorm(t)) || wlNiegaConNombre(t)) return wlTextoFijo('saludoMinimo');
  const permitida = permiso === WL_PERMISO_CONFIRMADO ? wlFraseConfirmado() : null;
  const frase = permitida ? permitida.exec(t) : null;
  const resto = frase ? t.slice(frase[0].length) : t;
  if (CB_PROHIBIDAS.test(cbCanon(resto))) return wlTextoFijo('saludoMinimo');
  return t;
}
// Violencia o miedo: no es parte del servicio de este negocio. El gancho existe porque los nodos comunes lo piden; aquí no marca nada.
function wlEsRiesgo() {
  return false;
}

// -----------------------------------------------------------------------------
// LA FICHA por teléfono (`staticData.global.walisuma[<messages[0].from>]`), 48 horas. NUNCA guarda un NIT ni un CI (el documento de facturación no tiene dónde vivir aquí).
//   catalogoOfrecido (ya se le ofreció el botón del catálogo en esta conversación: se ofrece UNA vez, en el mismo mensaje del saludo, del anuncio o de la primera pregunta por una pieza),
//   v, ultimoMs (cuándo escribió por última vez), ultimosIds (últimos ids de mensaje de Meta: repetidos), turnos, saludado, fueraDePaisMs (cuándo se le envió el texto de otro país),
//   carrito (lo que el cliente va pidiendo: SOLO {id, cantidad, detalle}; los precios y el total se recalculan con el catálogo en cada turno), entrega ({modo, ciudad, direccion, nombre, telefono, ubicacion}; en el recojo `ciudad` es la tienda; fichas viejas sin `telefono` se leen con ''; `ubicacion` es {lat,lng} del pin de WhatsApp o null),
//   ultimoPedido ({codigo, ref, ms, factura}: el último pedido confirmado, para el segundo aviso con los datos de factura; `factura` es 'pedida', 'dada' o 'sin'; NUNCA la razón social ni el NIT),
//   cierre (dijo que quiere pagar), pedidos (contador para el id del pedido), qrHastaMs (guarda del QR abierto: lo dice el servidor; esto evita abrir dos seguidos), qrCarrito (el carrito CON precios del QR emitido,
//   para saber si cambió), comprobanteMs, mostrados (ids de los productos de los que se habló), hist (memoria de la charla, sin números largos) y avisoConsultaMs (a lo más una consulta al comercio cada 30 minutos).
// -----------------------------------------------------------------------------
const WL_RECUERDOS = 15;          // mensajes de la charla que el modelo recuerda
const WL_LARGO_RECUERDO = 200;    // caracteres por mensaje recordado
const WL_VENTANA_CONSULTA_MS = 30 * 60 * 1000;
const WL_VENTANA_RECEPCION_MS = 23.5 * 60 * 60 * 1000;   // la ventana de servicio de Meta es de 24 h; margen de media hora: dentro va texto libre, fuera va plantilla
const WL_MINUTOS_QR = 15;         // el plazo de la regla 2 del cobro: lo manda el servidor; aquí solo es una guarda para no abrir dos QR seguidos
function wlEntregaBase() {
  return { modo: '', ciudad: '', direccion: '', nombre: '', telefono: '', ubicacion: null };
}
// El texto de una RÁFAGA (varios textos unidos por salto de línea) saneado línea por línea (los mismos saneos de `cbLinea`) y vuelto a unir con `\n`. Tope total 1.500 UNIDADES: si se pasa se conservan los textos MÁS RECIENTES,
// acumulando LÍNEAS ENTERAS desde el final mientras quepan (lo más reciente es lo que el cliente pide ahora). Nunca se corta una línea por la mitad: un corte por unidades partiría un emoji (un sustituto suelto llegaría al modelo)
// y dejaría al principio un trozo del mensaje anterior. La última línea siempre entra (`cbLinea` ya la limitó a 1.500). UNA sola fuente para «Decidir turno» y para el cuerpo del modelo.
const wlTextoAgrupado = (bruto) => {
  const lineas = String(bruto || '').split('\n').map((linea) => cbLinea(linea, 1500)).filter((linea) => linea !== '');
  const quedan = [];
  let largo = 0;
  for (let i = lineas.length - 1; i >= 0; i--) {
    const costo = lineas[i].length + (quedan.length > 0 ? 1 : 0);
    if (largo + costo > 1500) break;
    quedan.unshift(lineas[i]);
    largo += costo;
  }
  return quedan.join('\n');
};
function wlUltimoPedido(v) {
  const x = v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  if (!x) return null;
  const codigo = typeof x.codigo === 'string' && /^WAL-\d{6}-\d{3}$/.test(x.codigo) ? x.codigo : '';
  const ref = typeof x.ref === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(x.ref) ? x.ref : '';
  const factura = ['pedida', 'dada', 'sin'].indexOf(x.factura) >= 0 ? x.factura : '';
  if (!factura) return null;
  return { codigo: codigo, ref: ref, ms: wlNumero(x.ms), factura: factura };
}
function wlFichaBase() {
  return {
    v: 2, ultimoMs: 0, ultimosIds: [], turnos: 0, saludado: false, fueraDePaisMs: 0, catalogoOfrecido: false,
    carrito: [], entrega: wlEntregaBase(), cierre: false, pedidos: 0, qrHastaMs: 0, qrCarrito: [], comprobanteMs: 0, mostrados: [], hist: [], avisoConsultaMs: 0, ultimoPedido: null, avisoComprobanteMs: 0, desdeCatalogo: false,
  };
}
function wlNumero(v, tope) {
  return Number.isFinite(v) && v > 0 ? Math.min(Math.floor(v), tope === undefined ? Number.MAX_SAFE_INTEGER : tope) : 0;
}
// El carrito de la ficha: solo {id, cantidad, detalle}, con la forma de un id del catálogo y una cantidad entera de 1 a 50. Lo demás se descarta.
function wlCarritoDeFicha(v) {
  return (Array.isArray(v) ? v : []).slice(0, 30).filter((l) => l && typeof l === 'object' && typeof l.id === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(l.id) && Number.isInteger(l.cantidad) && l.cantidad > 0 && l.cantidad <= 50)
    .map((l) => ({ id: l.id, cantidad: l.cantidad, detalle: typeof l.detalle === 'string' ? cbLinea(l.detalle, 120) : '' }));
}
// El carrito con precios (el del QR emitido): lo justo para compararlo con `vcMismoCarrito`.
function wlCarritoConPrecios(v) {
  return (Array.isArray(v) ? v : []).slice(0, 30).filter((l) => l && typeof l === 'object' && typeof l.id === 'string' && Number.isInteger(l.cantidad) && l.cantidad > 0 && Number.isSafeInteger(l.precioCentavos) && l.precioCentavos > 0)
    .map((l) => ({ id: l.id, cantidad: l.cantidad, precioCentavos: l.precioCentavos, detalle: typeof l.detalle === 'string' ? cbLinea(l.detalle, 120) : '' }));
}
function wlEntregaDeFicha(v) {
  const e = v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  const campo = (x, max) => (typeof x === 'string' ? cbLinea(x, max) : '');
  // El teléfono de contacto: solo dígitos, de 8 a 15; cualquier otra cosa es ''.
  const tel = typeof e.telefono === 'string' ? e.telefono : '';
  return { modo: campo(e.modo, 40), ciudad: campo(e.ciudad, 40), direccion: campo(e.direccion, 120), nombre: campo(e.nombre, 60), telefono: /^\d{8,15}$/.test(tel) ? tel : '', ubicacion: /* _pqrUbicacion: interna; pasa a pública en la próxima regeneración */ _pqrUbicacion(e.ubicacion), ...(e.dirCat === true ? { dirCat: true } : {}) };
}
// La ficha vigente de un teléfono: si pasó el olvido, es una ficha nueva.
function wlFichaVigente(e, ahoraMs) {
  const base = wlFichaBase();
  if (!e || typeof e !== 'object' || Array.isArray(e)) return base;
  const ultimo = Number.isFinite(e.ultimoMs) && e.ultimoMs > 0 ? e.ultimoMs : 0;
  if (ultimo && ahoraMs - ultimo > WL_OLVIDO_MS) return base;
  return {
    v: 2,
    ultimoMs: ultimo,
    ultimosIds: (Array.isArray(e.ultimosIds) ? e.ultimosIds : []).filter((x) => typeof x === 'string' && x !== '' && x.length <= 200).slice(-WL_TOPE_IDS),
    turnos: Number.isFinite(e.turnos) && e.turnos > 0 ? Math.floor(e.turnos) : 0,
    saludado: e.saludado === true,
    fueraDePaisMs: wlNumero(e.fueraDePaisMs),
    catalogoOfrecido: e.catalogoOfrecido === true,
    carrito: wlCarritoDeFicha(e.carrito),
    entrega: wlEntregaDeFicha(e.entrega),
    cierre: e.cierre === true,
    pedidos: wlNumero(e.pedidos, 100000),
    qrHastaMs: wlNumero(e.qrHastaMs),
    qrCarrito: wlCarritoConPrecios(e.qrCarrito),
    comprobanteMs: wlNumero(e.comprobanteMs),
    mostrados: (Array.isArray(e.mostrados) ? e.mostrados : []).filter((x) => typeof x === 'string' && /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/.test(x)).slice(-15),
    hist: (Array.isArray(e.hist) ? e.hist : []).filter((x) => x && (x.r === 'u' || x.r === 'm') && typeof x.t === 'string' && x.t !== '').map((x) => ({ r: x.r, t: x.t.slice(0, WL_LARGO_RECUERDO) })).slice(-WL_RECUERDOS),
    avisoConsultaMs: wlNumero(e.avisoConsultaMs),
    ultimoPedido: wlUltimoPedido(e.ultimoPedido),
    avisoComprobanteMs: wlNumero(e.avisoComprobanteMs),
    // El pedido en curso viene del catálogo web: mientras sea así, completar la entrega NO emite el QR por sí solo (el paso final es `wlCarritoListoParaConfirmar`).
    desdeCatalogo: e.desdeCatalogo === true,
  };
}
function wlYaVisto(ficha, id) {
  const x = wlTexto(id);
  return x !== '' && !!ficha && typeof ficha === 'object' && Array.isArray(ficha.ultimosIds) && ficha.ultimosIds.includes(x);
}
function wlRecordarIds(f, ids) {
  const x = (Array.isArray(f.ultimosIds) ? f.ultimosIds : []).slice();
  for (const id of ids) if (typeof id === 'string' && id !== '' && id.length <= 200 && !x.includes(id)) x.push(id);
  f.ultimosIds = x.slice(-WL_TOPE_IDS);
  return f;
}
// Barre el mapa: fuera las de más de 48 h (o sin hora) y, si pasan del tope, las más viejas.
function wlBarrer(mapa, ahoraMs) {
  if (!mapa || typeof mapa !== 'object') return mapa;
  for (const k of Object.keys(mapa)) {
    const u = mapa[k] && Number.isFinite(mapa[k].ultimoMs) ? mapa[k].ultimoMs : 0;
    if (!(u > 0) || ahoraMs - u > WL_OLVIDO_MS) delete mapa[k];
  }
  const claves = Object.keys(mapa);
  if (claves.length > WL_TOPE_FICHAS) {
    claves.sort((a, b) => mapa[a].ultimoMs - mapa[b].ultimoMs);
    for (const k of claves.slice(0, claves.length - WL_TOPE_FICHAS)) delete mapa[k];
  }
  return mapa;
}

// -----------------------------------------------------------------------------
// LA VOZ DE LA MARCA y el prompt del modelo (PR-3). Fuente: la guía de tono y voz del cliente (sofisticado, honesto y humano; primera persona del plural; sin urgencia artificial).
// El modelo CONVERSA y propone el pedido; el CÓDIGO calcula (ids contra el catálogo, cantidades, total, QR). El prompt NO es una barrera: las barreras están en `wl-venta.js`.
// El nombre del negocio y todo lo del catálogo entran por parámetro (Consola): aquí no hay precios ni productos.
// -----------------------------------------------------------------------------
// Palabras de material o de tipo de pieza que, nombradas por el cliente, traen sus descripciones al prompt (`vcSeleccion`). Dato del negocio.
// Lo que dice el nombre del negocio en el prompt y en el saludo: el de la Consola; sin él, una forma neutra.
function wlNombreNegocio(cfg) {
  const n = cbLinea(cfg && cfg.nombreNegocio, 60);
  return n !== '' ? n : 'este negocio';
}
// La fecha y la hora de La Paz (UTC-4 fijo) ya con el día de la semana: el modelo acierta la hora y falla la palabra.
function wlFechaLaPaz(ahoraMs) {
  const d = new Date(Number(ahoraMs) - 4 * 60 * 60 * 1000);
  const dias = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
  const dos = (n) => (n < 10 ? '0' : '') + n;
  return dias[d.getUTCDay()] + ' ' + dos(d.getUTCDate()) + '/' + dos(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear() + ', ' + dos(d.getUTCHours()) + ':' + dos(d.getUTCMinutes()) + ' (hora de La Paz, UTC-4)';
}

// -----------------------------------------------------------------------------
// TEXTOS FIJOS (los pone el CÓDIGO; nada de esto lo redacta el modelo). De USTED y en primera persona del plural. Párrafos separados por una línea en blanco. Ninguno dice «acreditado», «verificado» ni «recibimos tu pago»;
// ninguno promete avisar, llamar ni escribir después: lo único que se ofrece es pasar con nuestra encargada (aviso al comercio MÁS el botón para escribirle directo), y «pasamos» solo sale con un `wamid` real.
// -----------------------------------------------------------------------------
// La baja (pieza común `baja.js`, `bjTextoBaja(propio)`): el texto del tenant, de usted, una línea.
// El saludo de la primera respuesta (decisión 2: sin «IA»; la identidad del MD): ofrece asesoría y el catálogo POR CHAT, sin enlace (Andres, 19/11/2026: «sin enlace por ahora»). 0 mensajes.
// El catálogo web como botón (Andres, 20/11/2026: «quiero tu catálogo» tiene que dar el catálogo). De usted; no promete nada fuera del botón.
// Cómo se paga (Andres, 20/11/2026): el cobro real es SOLO por el QR del comercio (transferencia). Es un hecho del negocio, no una promesa; para otra forma de pago, la persona escribe «hablar con una persona» y el flujo ya la pasa con recepción.
// La factura pedida ANTES de pagar (Andres, 19/11/2026): no se deriva; se dice cuándo se pide y la venta sigue.
// Acotado (revisión del PR #1020): la razón social y el NIT se piden SOLO en el mensaje de «Pedido confirmado» del pago por QR; si el pedido lo coordina la encargada (sin QR o en revisión), se le dan a ella.
// El uso extendido de la puerta común tutea en su texto por defecto («Gracias por tu paciencia…»): Walisuma usa el suyo, de usted, cuando la consola no trae uno propio.
const WL_TEXTO_USO_EXTENDIDO_COMUN = 'Gracias por tu paciencia. Para atenderte mejor, una persona del equipo va a continuar esta conversación.';
// La ventana para capturar los datos de factura después de «Pedido confirmado» (desde `ultimoPedido.ms`).
const WL_VENTANA_FACTURA_MS = 24 * 60 * 60 * 1000;
// La ubicación del pin de WhatsApp: el pedido (con el botón «Enviar ubicación») y el agradecimiento.
// El anuncio de Meta (por su `source_id`): la bienvenida por código; las piezas y sus precios salen del catálogo.
// Las piezas que coinciden con una imagen (foto o anuncio): los nombres y precios salen del catálogo.
// La factura después del pago (decisiones 9 y 10): los datos se pasan SOLO en el aviso a nuestra encargada; el texto al cliente nunca repite el NIT.
// Fuera de horario NO se promete un plazo («a la brevedad») que ningún mecanismo cumple: se dice el horario de nuestra encargada, que es un dato.
// Pasar con nuestra encargada (decisión 6): la introducción del motivo + (aviso salió) «Pasamos su consulta a nuestra encargada; también puede escribirle directamente con el botón» / (no salió) «No pudimos avisar…».
// `salio`: true (hay un `wamid` real), false (no salió) o 'repetido' (ya se avisó hace menos de 30 minutos por el mismo motivo).
function wlTextoDerivacion(motivo, salio, descripcion) {
  let intro = Object.prototype.hasOwnProperty.call(wlDato('derivacionIntros'), motivo) ? wlIntro(motivo) : wlIntro('quiere_hablar');
  // La descripción de la imagen es un dato del cliente ya saneado por `liDescripcionSegura`: va como «parece ser…», nunca como un hecho ni una orden.
  if (motivo === 'imagen_sin_coincidencia' && typeof descripcion === 'string' && descripcion !== '') intro = wlFrase('imagenSinCoincidencia', { DESCRIPCION: descripcion });
  const que = motivo === 'pedido_sin_cobro' || motivo === 'envio_a_cotizar' ? wlFrase('queSuPedido') : (motivo === 'factura_datos' ? wlFrase('queDatosFactura') : wlFrase('queSuConsulta'));
  if (salio === true) return wlFrase('derivacionSalio', { INTRO: intro, QUE: que });
  if (salio === 'repetido') return wlFrase('derivacionRepetido', { INTRO: intro });
  return wlFrase('derivacionNoSalio', { INTRO: intro });
}
// El texto de un comprobante según el resultado del cotejo (`cbResultadoVenta`). «Llegó y los datos coinciden» NO es una acreditación bancaria: quien confirma que entró el dinero es el banco, y el negocio.
// `cuadra`: la frase fija «Pedido confirmado» (con el código del servidor si vino), el aviso a nuestra encargada, «fuera de horario» si corresponde y, en el MISMO mensaje, el pedido de los datos de factura.
// El que llama pasa `WL_PERMISO_CONFIRMADO` a `wlSeguro` SOLO para este texto. `op` = { codigo, fueraDeHorario }.
function wlTextoComprobante(resultado, diferencia, totalTexto, salio, op) {
  const o = op && typeof op === 'object' ? op : {};
  if (resultado === 'cuadra') {
    const codigo = typeof o.codigo === 'string' && /^WAL-\d{6}-\d{3}$/.test(o.codigo) ? ' ' + o.codigo : '';
    const base = wlFrase('pedidoConfirmado', { CODIGO: codigo }) + ' ' + (totalTexto ? wlFrase('comprobanteCoincideConTotal', { TOTAL: totalTexto }) : wlFrase('comprobanteCoincide'));
    // El aviso a nuestra encargada es la MISMA frase de la derivación: «… Pasamos su pedido a nuestra encargada; …» o «… No pudimos avisar …».
    const conAviso = salio === true ? wlFrase('derivacionSalio', { INTRO: base, QUE: wlFrase('queSuPedido') }) : wlFrase('derivacionNoSalio', { INTRO: base });
    return conAviso + (o.fueraDeHorario === true ? ' ' + wlTextoFijo('fueraDeHorario') : '') + '\n\n' + wlTextoFijo('pideFactura');
  }
  if (resultado === 'reintentar') {
    const tramo = Array.isArray(diferencia) && diferencia.length > 1 ? cdFraseDeDiferencias(diferencia, false) : (diferencia ? wlFrase('unaDiferenciaCon', { DIFERENCIA: String(diferencia) }) : wlFrase('unaDiferencia'));
    return wlFrase('comprobanteReintentar', { DIFERENCIAS: tramo });
  }
  if (resultado === 'ilegible') return wlTextoFijo('comprobanteIlegible');
  if (resultado === 'ya_cotejado') return wlTextoDerivacion('comprobante_ya_visto', 'repetido');
  return wlTextoDerivacion('comprobante_sin_cotejo', salio);
}

// EL ENMASCARADO DE NÚMEROS (cuarta pasada de la revisión del PR #1020). UNA sola fuente: la usa `wlCuerpoModelo` antes del modelo y `construir.mjs` la inyecta, tal cual, en la expresión
// del cuerpo de «Reportar mensaje (entrante)» (marca `@@wl-enmascarar@@`). Por eso es una FLECHA sin llamadas a otras funciones del archivo. Reglas:
//   - el texto pasa por NFKC (dígitos de ancho completo → ASCII) y los códigos de pedido WAL-AAMMDD-NNN (en cualquier mayúscula) se apartan y se devuelven intactos;
//   - CON etiqueta de documento (NIT, N.I.T., CI, C.I., carnet, cédula, razón social, factura): todo número de 5 a 15 dígitos (de cualquier escritura: `\p{Nd}`), aunque venga partido por hasta 3
//     espacios, saltos, puntos, comas, barras, guiones, rayas, «·», el signo menos o espacios de ancho cero («NIT 12 345 678», «CI: 1 2 3 4 5 6 7», «1/234/567»), sale «[nº]», también si tiene forma de celular («CI 71234567»);
//   - SIN etiqueta: solo los grupos de 7 o más dígitos (sin cruzar espacios ni saltos), salvo una fecha, un celular de Bolivia (si `conservarCelular`), un número precedido por
//     «Nº», «número», «torre», «calle», «av.», «piso», «casa», «#» o «Bs», o seguido de «unidades», «piezas», «Bs» o «bolivianos». Los de 5 o 6 dígitos sin etiqueta pasan («Torre 10500»).
// RIESGO RESIDUAL declarado: SIN etiqueta no se enmascara un NIT o CI de 5 o 6 dígitos, uno de 8 dígitos que empieza en 6 o 7 (forma de celular), ni uno partido por espacios o comas
// («Ana 12,345,678», «mi tarjeta 4111 1111 1111 1111»): sin etiqueta solo se miran grupos sin espacios.
const wlEnmascarar = (texto, conservarCelular) => {
  let s = String(texto === undefined || texto === null ? '' : texto).normalize('NFKC');
  const codigos = [];
  s = s.replace(/wal-\d{6}-\d{3}/giu, (m) => { codigos.push(m); return '\u0001' + String.fromCharCode(65 + Math.min(codigos.length - 1, 25)) + '\u0001'; });
  const etiqueta = /(?:^|[^\p{L}])(?:n\.?\s?i\.?\s?t|c\.?\s?i|carnet|c[eé]dula|raz[oó]n\s+social|factura)(?![\p{L}])/iu.test(s);
  if (etiqueta) s = s.replace(/\p{Nd}(?:[\s\p{Pd}−.,·\/_​]{0,3}\p{Nd}){4,14}/gu, '[nº]');
  else {
    s = s.replace(/\+?\p{Nd}(?:[.\/\p{Pd}−]?\p{Nd}){6,}/gu, (m, i, todo) => {
      const antes = todo.slice(Math.max(0, i - 14), i).toLowerCase();
      const despues = todo.slice(i + m.length, i + m.length + 14).toLowerCase();
      const fecha = /^\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4}$/.test(m) || /^\d{4}[.\/-]\d{1,2}[.\/-]\d{1,2}$/.test(m);
      const celular = conservarCelular === true && /^(?:591)?[67]\d{7}$/.test(m.replace(/[^0-9]/g, ''));
      const conPalabra = /(?:n[º°o]\.?|n[uú]mero|torre|calle|av\.?|avenida|piso|casa|#|bs\.?)\s*$/.test(antes) || /^\s*(?:unidades|unidad|piezas|bs\b|bolivianos)/.test(despues);
      return fecha || celular || conPalabra ? m : '[nº]';
    });
  }
  return s.replace(/\u0001([A-Z])\u0001/g, (x, l) => codigos[l.charCodeAt(0) - 65] || '');
};

// -----------------------------------------------------------------------------
// EL PARÁMETRO DEL TENANT para los nodos comunes de `venta-digital/src/nodos/` (`_comun.js` lo lee por este nombre).
// -----------------------------------------------------------------------------
const CN_TENANT = {
  claveFicha: 'walisuma',
  // Walisuma LEE la ubicación del pin (GPS obligatorio en el envío): el nodo común «Normalizar entrada» publica `ubicacion` como conversación solo para los tenants que lo declaran
  // (contrato de PR-K en curso, 19/11/2026; si el nombre final del parámetro difiere, lo ajusta la coordinadora).
  aceptaUbicacion: true,
  ventanaFueraDePaisMs: WL_VENTANA_FUERA_DE_PAIS_MS,
  fichaVigente: wlFichaVigente,
  yaVisto: wlYaVisto,
  lineaCliente: wlLineaCliente,
  norm: wlNorm,
  esRiesgo: wlEsRiesgo,
};
