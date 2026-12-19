// =============================================================================
// MÓDULO VENTA-DIGITAL · REDACCIÓN AMPLIADA (prefijo `rx`): lo que el CÓDIGO revisa en el texto del modelo cuando el comercio lo deja conversar más
// =============================================================================
// Complemento NUEVO (18/12/2026). No edita `texto-de-venta.js` ni `montos-del-texto.js` (otros flujos los incluyen tal cual): suma reglas que se piden por opción.
// Se pega DESPUÉS de `montos-del-texto.js` (`mtCentavos`), que esta pieza LLAMA y no copia. Todo lo demás entra por parámetro (`norm`, la expresión de negación, los sinónimos y los topes del comercio).
// Funciones PURAS: sin `require`, `URL`, `Buffer`, `crypto`, red ni reloj. Sin ningún texto, enlace, número ni nombre de un cliente: los topes, las unidades técnicas y los enlaces son DATO del comercio.
// Los léxicos del castellano (artículos, verbos de negar o de ofrecer, palabras genéricas como «modelo» o «marca») se quedan aquí: son del idioma, no de un comercio.
// Cero mensajes por conversación: solo decide si un texto que otro nodo ya envía puede salir.
//
//   rxTopes(d)                                   valida el dato del comercio { maximo, maxLineas, maxOraciones, enlaces, unidadesTecnicas, palabrasDeCantidad } y lo devuelve; falla en voz alta.
//   rxLineas(texto)                              cuántas líneas con letras o cifras trae el texto (una viñeta es una línea).
//   rxEnlacesPermitidos(fijos, extras)           la lista blanca: los enlaces fijos del comercio y los del turno (grupo, mapa, catálogo) que sean `https://`.
//   rxMontosValidos(texto, precios, norm, t)     todo importe en Bs o en ARS es un precio del catálogo vivo EN ESA MONEDA; una cifra tras «total / sería / descuento…» solo vale si es técnica (BTU, W, pulgadas…).
//   rxNumerosSinRespaldo(texto, vendibles, norm, t, niega, propias)  ¿alguna cifra suelta (no precio, no técnica, no una cantidad), fuera de una negación, que no está en el nombre de ninguna pieza vendible ni entre las `propias`? Es un modelo inventado.
//   rxCifrasDeTextos(textos, norm)               las cifras de unos textos (los DATOS del propio comercio: dirección, horario): un `Set` para `rxNumerosSinRespaldo`.
//   rxSinPreguntas(texto, norm)                  el texto SIN las oraciones que preguntan («¿…?») ni las que invitan a contestar («Si quieres, te cuento…», «Así te recomiendo…»); '' si no queda nada con letras.
//   rxPrometeGestion(texto, palabras)            ¿alguna oración promete una gestión con alguien («lo consulto con recepción», «un técnico te llamará», «déjame verificarlo»)? Promesa sin respaldo: se deriva o se quita.
//   rxSinGestion(texto, palabras)                el texto sin esas oraciones ('' si no queda nada).
//   rxConTextoUtil(util, cuerpo)                 lo útil del modelo antes del pase a recepción, si cabe.
//   rxNiegaLoQueHay(texto, vendibles, d)         ¿alguna cláusula que NIEGA una existencia nombra algo que el catálogo vivo SÍ tiene (una pieza o una categoría)? Es un falso negativo.
//   rxSoloCortesia(textoCliente, norm)           ¿el mensaje del cliente es solo un saludo, una cortesía o un signo (no pregunta nada)?
//   rxAfirmaAccion(texto, norm)                  ¿el texto da por hecha una acción sobre el pedido o la compra («agregué», «ya es tuyo», «listo»)?
//   rxAnclado(texto, textoCliente, vendibles, norm)  ¿el texto comparte alguna palabra con sentido con lo que preguntó el cliente o con el catálogo?
//   rxNombraAlguna(texto, piezas, norm)          ¿el texto nombra al menos una de esas piezas (su nombre entero o su categoría)?
//   rxPreciosCruzados(texto, piezas)             ¿algún importe va pegado a una pieza que no tiene ese precio en esa moneda?
//   rxAgregaInformacion(texto, piezas, norm)     ¿el texto dice algo más que los nombres y precios de esas piezas?
//   rxNombraOtras(texto, coinciden, vendibles, norm)  ¿el texto nombra una pieza del catálogo que no está entre las coincidencias?

// Una hora («18:00») no es una cifra suelta; los miles con punto o coma («12.000») son una sola cifra.
function rxSinHoras(t) { return String(t).replace(/\b\d{1,2}:\d{2}\b/g, ' hora '); }
function rxSinMiles(t) { return String(t).replace(/(\d)[.,](?=\d{3}(?!\d))/g, '$1'); }

function rxTopes(d) {
  if (d === null || typeof d !== 'object' || Array.isArray(d)) throw new Error('rxTopes: falta el dato de la redacción ampliada (objeto) en los datos del comercio');
  if (!Number.isInteger(d.maximo) || d.maximo < 100 || d.maximo > 2000) throw new Error('rxTopes: «maximo» debe ser un entero de 100 a 2000');
  if (!Number.isInteger(d.maxLineas) || d.maxLineas < 1 || d.maxLineas > 40) throw new Error('rxTopes: «maxLineas» debe ser un entero de 1 a 40');
  if (!Number.isInteger(d.maxOraciones) || d.maxOraciones < 1 || d.maxOraciones > 40) throw new Error('rxTopes: «maxOraciones» debe ser un entero de 1 a 40');
  if (!Array.isArray(d.enlaces) || d.enlaces.some((e) => typeof e !== 'string' || !/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(?:\/[^\s]*)?$/i.test(e))) throw new Error('rxTopes: «enlaces» debe ser una lista de enlaces https://');
  for (const k of ['unidadesTecnicas', 'palabrasDeCantidad']) {
    if (!Array.isArray(d[k]) || d[k].length === 0 || d[k].some((p) => typeof p !== 'string' || !/^[a-z0-9]{1,20}$/.test(p))) throw new Error('rxTopes: «' + k + '» debe ser una lista no vacía de palabras normalizadas (minúsculas, sin tildes)');
  }
  return { maximo: d.maximo, maxLineas: d.maxLineas, maxOraciones: d.maxOraciones, enlaces: d.enlaces.slice(), unidades: new Set(d.unidadesTecnicas), cantidades: new Set(d.palabrasDeCantidad) };
}

function rxLineas(texto) {
  return String(texto === undefined || texto === null ? '' : texto).split('\n').filter((l) => /[\p{L}\p{N}]/u.test(l)).length;
}

// Solo `https://` con un dominio; un valor vacío, `http://`, `javascript:` o con espacios no entra. Sin repetidos.
function rxEnlacesPermitidos(fijos, extras) {
  const salida = [];
  for (const e of [].concat(Array.isArray(fijos) ? fijos : [], Array.isArray(extras) ? extras : [])) {
    const x = typeof e === 'string' ? e.trim() : '';
    if (/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(?:[/?#][^\s]*)?$/i.test(x) && salida.indexOf(x) < 0) salida.push(x);
  }
  return salida;
}

// Lo que sigue a una cifra en el texto normalizado: se saltan las cifras y los conectores de un rango o una lista («6 a 36 meses», «130 330 520 y 720 w»).
const RX_CONECTOR = new Set(['a', 'y', 'o', 'al', 'hasta', 'e', 'x']);
function rxPalabraTras(tokens, i) {
  let k = i + 1;
  while (k < tokens.length && (/^\d+$/.test(tokens[k]) || RX_CONECTOR.has(tokens[k]))) k++;
  return k < tokens.length ? tokens[k] : '';
}
// ¿La cifra `tokens[i]` es técnica (la sigue una unidad del comercio, o lleva la unidad pegada: «4x4», «12000btu», «4k»)?
function rxEsTecnica(tokens, i, unidades) {
  const m = /^(\d+)([a-z0-9]*)$/.exec(tokens[i]);
  if (!m) return false;
  if (m[2] !== '' && !/^(?:bs|bob|ars)$/.test(m[2])) return true;
  return unidades.has(rxPalabraTras(tokens, i));
}

const RX_RE_BS = /(?:\bbs\.?\s*|\bbob\s*)(\d[\d.,]{0,15})|(\d[\d.,]{0,15})\s*(?:bs\b\.?|bob\b|bolivianos?)/gi;
const RX_RE_ARS = /(?:\bars\s*|\$\s*)(\d[\d.,]{0,15})|(\d[\d.,]{0,15})\s*(?:ars\b|pesos?\b)/gi;
// «total», «sería», «descuento»… seguidos de una cifra: lo dice el código, salvo que la cifra sea técnica («serían ideales los de 12.000 BTU»).
const RX_RE_CIFRA_DICHA = /\b(?:total|subtotal|descuento|rebaja|ahorro|queda(?:ria|n)? en|ser(?:ia|ian)|saldria|en total)\b/g;

// `precios` = { BOB: [centavos…], ARS: [centavos…] }: los precios vivos de cada moneda (una moneda sin lista no admite ningún importe).
function rxMontosValidos(texto, precios, norm, topes) {
  const t = String(texto === undefined || texto === null ? '' : texto);
  const n = norm(rxSinMiles(rxSinHoras(t)));
  RX_RE_CIFRA_DICHA.lastIndex = 0;
  let m;
  while ((m = RX_RE_CIFRA_DICHA.exec(n)) !== null) {
    // La primera cifra en los 20 caracteres siguientes (como la regla común): si no es técnica, la cifra la dice el modelo y no vale.
    const tras = n.slice(m.index + m[0].length);
    const d = /^([^\d]{0,20}?)\d/.exec(tras);
    if (!d) continue;
    if (!rxEsTecnica(tras.slice(d[1].length).split(' ').filter((x) => x !== ''), 0, topes.unidades)) return false;
  }
  const lista = (mon) => new Set(Array.isArray(precios && precios[mon]) ? precios[mon] : []);
  for (const [re, mon] of [[RX_RE_BS, 'BOB'], [RX_RE_ARS, 'ARS']]) {
    const permitidos = lista(mon);
    re.lastIndex = 0;
    while ((m = re.exec(t)) !== null) {
      const c = mtCentavos(m[1] || m[2]);
      if (c === null || !permitidos.has(c)) return false;
    }
  }
  return true;
}

// Las cifras «de modelo» de una pieza vendible (las de su nombre, con los miles juntos: «12.000 BTU» → 12000).
function rxCifrasDeLasPiezas(vendibles, norm) {
  const s = new Set();
  for (const v of Array.isArray(vendibles) ? vendibles : []) {
    if (!v || typeof v.nombre !== 'string') continue;
    for (const w of norm(rxSinMiles(v.nombre)).split(' ')) if (/^\d+$/.test(w)) s.add(w);
  }
  return s;
}
// `niega(textoNormalizado)` (opcional): las cláusulas que NIEGAN («no contamos con el modelo 4») no afirman ninguna pieza y no se revisan aquí (lo hace `rxNiegaLoQueHay`).
// `propias` (opcional, 18/12/2026): un `Set` con las cifras de los DATOS del propio comercio (su dirección, su horario; `rxCifrasDeTextos`). Sin él, como antes.
function rxNumerosSinRespaldo(texto, vendibles, norm, topes, niega, propias) {
  const t = String(texto === undefined || texto === null ? '' : texto);
  // Los importes se validan aparte (`rxMontosValidos`); la numeración de una lista («1.», «2)») al comienzo de una línea no es una cifra del texto.
  const sinImportes = t.replace(RX_RE_BS, ' ').replace(RX_RE_ARS, ' ').split('\n').map((l) => l.replace(/^\s*\d{1,2}[.)]\s/, ' ')).join('\n');
  const cifras = rxCifrasDeLasPiezas(vendibles, norm);
  for (const cl of rxSinMiles(rxSinHoras(sinImportes)).split(RX_RE_CORTE_CLAUSULA)) {
    const n = norm(cl || '');
    if (n === '' || (typeof niega === 'function' && niega(n))) continue;
    const tokens = n.split(' ').filter((x) => x !== '');
    for (let i = 0; i < tokens.length; i++) {
      if (!/^\d+$/.test(tokens[i])) continue;
      if (cifras.has(tokens[i]) || (propias instanceof Set && propias.has(tokens[i])) || rxEsTecnica(tokens, i, topes.unidades) || topes.cantidades.has(rxPalabraTras(tokens, i))) continue;
      return true;
    }
  }
  return false;
}

// Las cifras de unos textos del propio comercio (dirección, horario), con los miles juntos y sin las horas («18:00» ya no es una cifra suelta).
function rxCifrasDeTextos(textos, norm) {
  const s = new Set();
  for (const x of Array.isArray(textos) ? textos : []) {
    if (typeof x !== 'string' || x === '') continue;
    for (const w of norm(rxSinMiles(rxSinHoras(x))).split(' ')) if (/^\d+$/.test(w)) s.add(w);
  }
  return s;
}
// SIN PREGUNTAS (18/12/2026, Haiku): el texto libre del modelo NO pregunta (una pregunta invita a una respuesta que el código no atiende), pero Haiku casi siempre CIERRA con una.
// En vez de descartar toda la respuesta, se quitan SOLO las oraciones que preguntan y las que invitan a contestar; lo que queda vuelve a pasar por TODAS las redes (lo hace quien llama).
// Una oración se corta en «.», «!», «?» o «…» seguidos de espacio; una viñeta es una línea. Si no queda nada con letras, ''.
const RX_RE_INVITA = /^(?:[^a-z0-9]*)(?:si (?:quieres|quiere|quieren|gustas|gusta|te interesa|le interesa|deseas|desea|prefieres|prefiere|necesitas|necesita|tienes|tiene)\b|asi (?:te|le|les) (?:recomiendo|ayudo|oriento|digo|cuento|paso|muestro|envio|mando)\b|(?:cuentame|cuenteme|dime|digame|avisame|aviseme|escribeme|escribame)\b)/;
function rxSinPreguntas(texto, norm) {
  const lineas = String(texto === undefined || texto === null ? '' : texto).split('\n').map((l) => {
    const partes = l.split(/(?<=[.!?…])\s+/);
    const quedan = partes.filter((o) => !/[¿?]/.test(o) && !RX_RE_INVITA.test(norm(o)));
    return quedan.length === partes.length ? l : quedan.join(' ').trimEnd();
  });
  const t = lineas.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return /[a-z0-9]/i.test(norm(t)) ? t : '';
}
// PROMESA DE GESTIÓN (compuerta 2 del #1371; la Principal, 18/12/2026: «una lista de frases es una barrera débil»). La política «solo se ofrece lo que se cumple»: una promesa sin respaldo SE CUMPLE o se quita.
// Aquí se DETECTA; quien llama decide (el texto libre DERIVA: aviso + botón; `vxSeguro` la quita de lo que sale sin botón). Se mira oración por oración, con tres formas:
//   1. verbo de gestión → a/con quién: «lo consulto con recepción», «voy a coordinar con el encargado», «te paso con Carla», «le escribo a un asesor» (hasta 4 palabras entre medio, sin cortar en «que»/«si»);
//   2. alguien → verbo, al cliente o en futuro: «recepción te va a escribir», «un técnico te llamará», «el equipo de ventas le confirmará»;
//   3. primera persona sin a quién: «déjame consultarlo», «voy a verificarlo», «lo reviso y te digo».
// «a quién» es una persona o un área (recepción, equipo de…, técnico, tienda, encargado, asesor, vendedor, gerente, alguien…) o un NOMBRE PROPIO (mayúscula, fuera de `palabrasNoNombre`).
// Ir a la tienda («puedes pasar a la tienda») no es una gestión. El texto entra CRUDO (se pliega aquí); `palabras` es la lista `palabrasNoNombre` del comercio (minúsculas sin tildes).
const RX_GES_VERBO = '(?:consult|pregunt|verific|revis|averigu|confirm|coordin|comunic|deriv|transf[ie]r|avis|llam|escrib|pas(?:ar|arte|arle|arles|arlo|arla|o|amos|e|en|ara|aran|are|aremos|ando)\\b)';
const RX_GES_HUMANO = 'recepcion(?:ista)?|equipo|tecnic[oa]s?|tienda|local|sucursal|encargad[oa]s?|asesor(?:a|es|as)?|vendedor(?:a|es|as)?|gerente|duen[oa]s?|administracion|administrador(?:a)?|soporte|personal|area|alguien|persona|companer[oa]s?|colegas?|humanos?|agentes?|ejecutiv[oa]s?|responsables?';
const RX_RE_GES_OBJETO = new RegExp('\\b' + RX_GES_VERBO + '[a-z]*((?:\\s+(?!que\\b|si\\b|porque\\b|pero\\b)[a-z0-9]+){0,4}?)\\s+(con|a|al|para|por)\\s+((?:el|la|los|las|un|una|unos|unas|nuestro|nuestra|nuestros|nuestras|su|sus|mi|mis)\\s+)?([A-Za-z]+)(?:\\s+(de|del)\\s+(?:la\\s+|el\\s+)?([a-z]+))?', 'g');
const RX_RE_GES_SUJETO = new RegExp('\\b(?:la\\s+|el\\s+|un\\s+|una\\s+|nuestro\\s+|nuestra\\s+)?(?:' + RX_GES_HUMANO + ')(?:\\s+(?:de|del)\\s+(?:la\\s+|el\\s+)?[a-z]+)?\\s+(?:se\\s+)?(?:(?:te|le|les|lo|la|los|las)\\s+(?:\\S+\\s+){0,2}?' + RX_GES_VERBO + '|(?:\\S+\\s+){0,2}?' + RX_GES_VERBO + '[a-z]*(?:ara|aran|era|eran|ira|iran)\\b)');
const RX_RE_GES_PRIMERA = /\b(?:dejame|dejeme|permiteme|permitame|voy a|vamos a|puedo|podemos|podria|podriamos)\s+(?:\w+\s+){0,2}?(?:consult|pregunt|verific|revis|chequ|averigu|pasar(?:te|le|les)?\s+con|comunicar(?:te|le)?\s+con|derivar|transferir|conectar(?:te|le)?\s+con)\w*|\b(?:le|te|les)\s+pregunto\b|\b(?:lo|la|los|las|le|te)\s+(?:verifico|consulto|reviso|averiguo|chequeo)\b|\b(?:te|le|les)\s+(?:paso|comunico|derivo|transfiero|conecto)\s+con\b|\b(?:te|le|les)\s+(?:derivo|transfiero)\b/;
const RX_RE_GES_HUMANO = new RegExp('^(?:' + RX_GES_HUMANO + ')$');
// La forma 2 con un NOMBRE PROPIO de sujeto («Carla te escribirá», «Marcos le va a llamar»): mayúscula, fuera de `palabrasNoNombre`.
const RX_RE_GES_NOMBRE_SUJETO = new RegExp('\\b([A-Z][a-z]{2,})\\s+(?:se\\s+)?(?:te|le|les)\\s+(?:\\S+\\s+){0,2}?' + RX_GES_VERBO, 'gi');
function rxPliegue(t) { return String(t === undefined || t === null ? '' : t).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[¿?¡!.,;:()"«»*_]/g, ' ').replace(/\s+/g, ' ').trim(); }
function rxOracionPrometeGestion(o, palabras) {
  const p = rxPliegue(o), n = p.toLowerCase();
  if (RX_RE_GES_PRIMERA.test(n) || RX_RE_GES_SUJETO.test(n)) return true;
  const lista = new Set(Array.isArray(palabras) ? palabras : []);
  const rn = new RegExp(RX_RE_GES_NOMBRE_SUJETO.source, 'g');
  for (let m = rn.exec(p); m !== null; m = rn.exec(p)) if (/^[A-Z][a-z]{2,}$/.test(m[1]) && !lista.has(m[1].toLowerCase())) return true;
  // La forma 1 se mira sobre el texto con mayúsculas (para el nombre propio) y el verbo en minúsculas.
  const re = new RegExp(RX_RE_GES_OBJETO.source, 'gi');
  for (let m = re.exec(p); m !== null; m = re.exec(p)) {
    const quien = m[4], q = quien.toLowerCase(), prep = m[2].toLowerCase(), verbo = m[0].slice(0, 3).toLowerCase(), conArticulo = m[3] !== undefined;
    if (verbo === 'pas' && (prep === 'a' || prep === 'al' || prep === 'por') && /^(?:tienda|local|sucursal)$/.test(q)) continue;   // ir a la tienda
    if (q === 'equipo' && !(m[6] && /^(?:ventas|venta|atencion|recepcion|soporte|tienda|trabajo)$/.test(m[6].toLowerCase())) && prep !== 'con' && prep !== 'al') continue;   // «el equipo» también es el producto
    if (RX_RE_GES_HUMANO.test(q)) return true;
    if (!conArticulo && /^[A-Z][a-z]{2,}$/.test(quien) && !lista.has(q)) return true;   // un nombre propio (con artículo es una pieza: «para la Billetera»)
  }
  return false;
}
// Las oraciones del texto (una línea o lo que cierra «.», «!», «?», «…»).
function rxOracionesSimples(texto) { return String(texto === undefined || texto === null ? '' : texto).split('\n').flatMap((l) => l.split(/(?<=[.!?…])\s+/)); }
function rxPrometeGestion(texto, palabras) { return rxOracionesSimples(texto).some((o) => rxOracionPrometeGestion(o, palabras)); }
// El texto SIN las oraciones que prometen una gestión ('' si no queda nada con letras).
function rxSinGestion(texto, palabras) {
  const lineas = String(texto === undefined || texto === null ? '' : texto).split('\n').map((l) => {
    const partes = l.split(/(?<=[.!?…])\s+/);
    const quedan = partes.filter((o) => !rxOracionPrometeGestion(o, palabras));
    return quedan.length === partes.length ? l : quedan.join(' ').trimEnd();
  });
  const t = lineas.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return /[a-z0-9]/i.test(rxPliegue(t)) ? t : '';
}

// Lo útil del texto del modelo ANTES del pase a recepción, en el mismo mensaje con el botón (compuerta 2 del #1371); si no cabe con holgura en el cuerpo de 1.024, sale solo el pase.
function rxConTextoUtil(util, cuerpo) {
  const u = typeof util === 'string' ? util.trim() : '';
  return u !== '' && (u.length + String(cuerpo).length + 2) <= 800 ? u + '\n\n' + cuerpo : cuerpo;
}

// Palabras que no dicen QUÉ se niega: artículos, preposiciones, los verbos de negar y las palabras genéricas («modelo», «marca», «stock»).
const RX_RELLENO = new Set(['no', 'ni', 'tampoco', 'lo', 'la', 'los', 'las', 'el', 'un', 'una', 'unos', 'unas', 'de', 'del', 'en', 'con', 'para', 'por', 'a', 'al', 'y', 'o', 'que', 'se', 'nos', 'te', 'le', 'les', 'si', 'su', 'sus', 'tu', 'tus', 'mi', 'ese', 'esa', 'eso', 'esos', 'esas', 'este', 'esta', 'esto', 'estos', 'estas', 'ningun', 'ninguna', 'ninguno', 'nada', 'ahora', 'momento', 'actualmente', 'aun', 'todavia', 'lamentablemente', 'mismo', 'misma', 'nuestro', 'nuestra', 'nuestros', 'nuestras',
  'tenemos', 'tengo', 'contamos', 'cuento', 'disponemos', 'manejamos', 'vendemos', 'ofrecemos', 'trabajamos', 'existe', 'existen', 'encuentro', 'encontre', 'encontramos', 'hay', 'esta', 'estan', 'disponible', 'disponibles', 'stock',
  'modelo', 'modelos', 'marca', 'marcas', 'linea', 'lineas', 'tamano', 'tamanos', 'version', 'versiones', 'equipo', 'equipos', 'producto', 'productos', 'pieza', 'piezas', 'articulo', 'articulos', 'catalogo', 'tienda', 'opcion', 'opciones']);
const RX_RE_CORTE_CLAUSULA = /[.!?¡¿\n;:,()—–]|\s-\s|\b(?:pero|sin embargo|en cambio|aunque|mas bien)\b/i;
function rxVariantes(w) { const s = new Set([w]); if (w.length > 4 && /s$/.test(w)) s.add(w.slice(0, -1)); if (w.length > 5 && /es$/.test(w)) s.add(w.slice(0, -2)); return s; }
function rxCoincide(a, b) { const va = rxVariantes(a); for (const x of rxVariantes(b)) if (va.has(x)) return true; return false; }
// d = { norm, niega(textoNormalizado) → boolean, sinonimos: { palabraDelCliente: palabraDeLaCategoria }, unidades: Set }
function rxNiegaLoQueHay(texto, vendibles, d) {
  if (d === null || typeof d !== 'object' || typeof d.norm !== 'function' || typeof d.niega !== 'function') throw new Error('rxNiegaLoQueHay: faltan las dependencias { norm, niega }');
  const sin = d.sinonimos !== null && typeof d.sinonimos === 'object' ? d.sinonimos : {};
  const unidades = d.unidades instanceof Set ? d.unidades : new Set();
  const lista = (Array.isArray(vendibles) ? vendibles : []).filter((v) => v && typeof v.nombre === 'string');
  // El sinónimo del comercio se busca también en singular («refris» → «refri»).
  const sinonimo = (w) => { for (const x of rxVariantes(w)) if (Object.prototype.hasOwnProperty.call(sin, x)) return String(sin[x]); return w; };
  const palabrasDe = (v) => d.norm(rxSinMiles(v.nombre + ' ' + (v.area || ''))).split(' ').filter((w) => w !== '').map(sinonimo);
  const vocab = lista.map(palabrasDe);
  // El importe que el código agrega tras el nombre («… a Bs 6.900») no es parte de lo que se niega.
  const clausulas = rxSinMiles(String(texto === undefined || texto === null ? '' : texto).replace(RX_RE_BS, ' ').replace(RX_RE_ARS, ' ')).split(RX_RE_CORTE_CLAUSULA);
  for (const cl of clausulas) {
    const n = d.norm(cl || '');
    if (n === '' || !d.niega(n)) continue;
    // Cada término coordinado se niega por separado («no tenemos parlantes ni bicicletas» niega los parlantes).
    for (const parte of n.split(/\b(?:ni|y|e|o|u)\b/)) {
      const pal = parte.split(' ').filter((w) => w !== '' && !RX_RELLENO.has(w) && !unidades.has(w) && (w.length >= 2 || /\d/.test(w))).map(sinonimo);
      if (pal.length === 0) continue;
      // Falso negativo: TODO lo que el término niega está en una misma pieza vendible (su nombre o su categoría). Si nombra algo que esa pieza no tiene (otra marca, otro tamaño), la negación puede ser cierta.
      if (vocab.some((voc) => pal.every((w) => voc.some((x) => rxCoincide(w, x))))) return true;
    }
  }
  return false;
}

// ¿El mensaje del cliente es SOLO un saludo, una cortesía o un signo («hola», «buenas tardes», «ok, gracias», «?», «👍»)? No pregunta nada: lo responde el código (saludo, pregunta fija y su válvula), no el modelo.
const RX_CORTESIA = new Set(['hola', 'holi', 'holis', 'hey', 'buenas', 'buenos', 'buena', 'buen', 'dia', 'dias', 'tarde', 'tardes', 'noche', 'noches', 'que', 'tal', 'como', 'esta', 'estas', 'estan', 'va', 'gracias', 'muchas', 'mil', 'ok', 'okey', 'okay', 'oki', 'si', 'no', 'dale', 'listo', 'bueno', 'vale', 'perfecto', 'genial', 'saludos', 'chau', 'adios', 'hasta', 'luego', 'pronto', 'igualmente', 'excelente', 'super', 'de', 'nada', 'por', 'favor', 'a', 'y', 'e', 'senor', 'senora', 'sr', 'sra', 'joven', 'amigo', 'amiga', 'hermano', 'hermana', 'disculpe', 'disculpa', 'perdon']);
function rxSoloCortesia(textoCliente, norm) {
  const pal = norm(String(textoCliente === undefined || textoCliente === null ? '' : textoCliente)).split(' ').filter((w) => w !== '');
  // Una interjección sin vocales («hmm», «mmm») o una risa («jaja», «jeje») tampoco pregunta nada.
  return pal.every((w) => RX_CORTESIA.has(w) || !/[aeiou]/.test(w) || /^(?:[jh][aeiou]){2,}[jh]?$/.test(w));
}

// ¿El texto da por HECHA una acción sobre el pedido o la compra («agregué», «ya es tuyo», «quedó reservado», «listo», «va en tu pedido»…)? Con el pedido vacío nada se hizo:
// el candado es por lo que el código HIZO, y esta red sostiene que el texto libre no diga lo contrario. Es un léxico del castellano, ancho a propósito (un falso positivo solo devuelve la respuesta al código).
const RX_RE_ACCION = new RegExp('\\b(?:' + [
  'agregu[e]', 'agregad[oa]s?', 'he agregado', 'anad[i]', 'anadid[oa]s?', 'inclui', 'incluid[oa]s? (?:el|la|los|las|tu|su)', 'te (?:lo |la )?inclui', 'sume', 'sumad[oa]s?', 'puse', 'he puesto', 'te (?:he )?puesto',
  'deje', 'te (?:lo |la )?deje', 'guarde', 'anote', 'anotad[oa]s?', 'cargue', 'cargad[oa]s?', 'apunte', 'apuntad[oa]s?', 'reserve', 'reservad[oa]s?', 'separe', 'separad[oa]s?', 'incorpor\\w*', 'tome nota',
  'asegure', 'marque', 'te regalo', 'quedo (?:el|la|los|las|tu|su|en)', 'quedaron (?:el|la|los|las|tu|su|en)', 'es tuy[oa]s?', 'es suy[oa]s?', 'son tuy[oa]s', 'son suy[oa]s', 'ya tienes', 'ya tiene', 'cuentas? con (?:el|la|los|las|tu|su)', 'consideralo', 'consideralo hecho', 'hecho', 'listo', 'lista para', 'resuelto',
  'a tu orden', 'a su orden', 'tu pedido', 'su pedido', 'tu carrito', 'su carrito', 'tu compra', 'su compra', 'algo mas', 'ok va', '^va (?:el|la|los|las)',
].join('|') + ')\\b');
function rxAfirmaAccion(texto, norm) { return RX_RE_ACCION.test(norm(String(texto === undefined || texto === null ? '' : texto))); }

// Las palabras con sentido de un texto (cuatro letras o más, fuera del relleno y de la cortesía), en sus variantes de singular y plural.
function rxPalabras(texto, norm) {
  const s = new Set();
  for (const w of norm(String(texto === undefined || texto === null ? '' : texto)).split(' ')) if (w.length >= 4 && /[a-z]/.test(w) && !RX_RELLENO.has(w) && !RX_CORTESIA.has(w)) for (const v of rxVariantes(w)) s.add(v);
  return s;
}
// ¿El texto habla de lo que el cliente preguntó o de algo del catálogo? Un texto que no comparte ninguna palabra con sentido ni con el mensaje del cliente ni con las piezas
// vendibles (nombre o categoría) no contesta nada («Hola, soy el asistente…», «Gracias por tu mensaje»): responde el código.
function rxAnclado(texto, textoCliente, vendibles, norm) {
  const t = rxPalabras(texto, norm);
  if (t.size === 0) return false;
  const fuentes = [String(textoCliente === undefined || textoCliente === null ? '' : textoCliente)];
  for (const v of Array.isArray(vendibles) ? vendibles : []) if (v && typeof v === 'object') fuentes.push(String(v.nombre || '') + ' ' + String(v.area || ''));
  for (const f of fuentes) for (const w of rxPalabras(f, norm)) if (t.has(w)) return true;
  return false;
}
// ¿El texto nombra al menos una de estas piezas (todas las palabras con sentido de su nombre, o una de su categoría)? Cuando el código tiene coincidencias para lo que pidió el
// cliente, el texto libre solo las reemplaza si habla de ELLAS (no de otra pieza del catálogo).
function rxNombraAlguna(texto, piezas, norm) {
  const t = rxPalabras(texto, norm);
  for (const v of Array.isArray(piezas) ? piezas : []) {
    if (!v || typeof v !== 'object') continue;
    const nombre = [...rxPalabras(v.nombre, norm)].filter((w) => !/s$/.test(w) || !rxPalabras(v.nombre, norm).has(w.slice(0, -1)));
    if (nombre.length > 0 && nombre.every((w) => t.has(w))) return true;
    for (const w of rxPalabras(v.area, norm)) if (t.has(w)) return true;
  }
  return false;
}

// ¿Algún importe va pegado a una pieza que NO tiene ese precio en esa moneda («la Lavadora a Bs 7.655» cuando ese es el precio de la Licuadora)? Cada importe se ata al ÚLTIMO
// nombre completo de pieza escrito antes que él y después del importe anterior (si entre el nombre y el importe hay otro importe, la atadura es dudosa y no se juzga:
// «el A a Bs 100; el B está a Bs 200» con «B» abreviado). Se juzga lo que ESCRIBIÓ el modelo, antes de que el código complete precios. `piezas`: [{ nombre, precios: { BOB: centavos, ARS: centavos } }]. Un importe sin nombre delante no se ata.
function rxPreciosCruzados(texto, piezas) {
  const t = String(texto === undefined || texto === null ? '' : texto);
  const lista = (Array.isArray(piezas) ? piezas : []).filter((v) => v && typeof v.nombre === 'string' && v.nombre.trim() !== '').sort((a, b) => b.nombre.length - a.nombre.length);
  const bajo = t.toLowerCase();
  const montos = [];
  for (const [re, moneda] of [[new RegExp(RX_RE_BS.source, 'gi'), 'BOB'], [new RegExp(RX_RE_ARS.source, 'gi'), 'ARS']]) {
    let m;
    while ((m = re.exec(t)) !== null) montos.push({ i: m.index, fin: m.index + m[0].length, c: mtCentavos(m[1] || m[2]), moneda: moneda });
  }
  montos.sort((a, b) => a.i - b.i);
  let desde = 0;
  for (const mo of montos) {
    let mejor = null;
    for (const v of lista) {
      const k = bajo.lastIndexOf(v.nombre.toLowerCase(), mo.i);
      if (k >= desde && k + v.nombre.length <= mo.i && (mejor === null || k > mejor.k || (k === mejor.k && v.nombre.length > mejor.v.nombre.length))) mejor = { k: k, v: v };
    }
    desde = mo.fin;
    if (mejor === null || mo.c === null) continue;
    const precio = mejor.v.precios !== null && typeof mejor.v.precios === 'object' ? mejor.v.precios[mo.moneda] : undefined;
    if (precio !== mo.c) return true;
  }
  return false;
}

// ¿El texto dice algo MÁS que los nombres y precios de estas piezas? Cuando el código tiene coincidencias para lo pedido, un texto que solo las repite («Tenemos la Billetera
// de cuero a Bs 450») no aporta: sale la respuesta del código (en viñetas, con su pregunta). Una comparación, una característica, una aclaración («frío/calor», «el más económico») o el precio en la otra moneda sí aportan.
const RX_SOLO_PRECIO = new Set(['precio', 'precios', 'cuesta', 'cuestan', 'vale', 'valen', 'sale', 'salen', 'bolivianos', 'boliviano', 'pesos', 'peso', 'tambien', 'ademas', 'solo', 'unico', 'unica']);
function rxAgregaInformacion(texto, piezas, norm) {
  // El precio en la OTRA moneda (batería 13: «¿en peso o dólar?») es información que la respuesta del código no trae.
  const monedas = new Set((Array.isArray(piezas) ? piezas : []).map((v) => (v && v.moneda === 'ARS' ? 'ARS' : 'BOB')));
  const t = String(texto === undefined || texto === null ? '' : texto);
  if ((!monedas.has('ARS') && new RegExp(RX_RE_ARS.source, 'i').test(t)) || (!monedas.has('BOB') && new RegExp(RX_RE_BS.source, 'i').test(t))) return true;
  const conocidas = new Set();
  for (const v of Array.isArray(piezas) ? piezas : []) if (v && typeof v === 'object') for (const w of rxPalabras(String(v.nombre || '') + ' ' + String(v.area || ''), norm)) conocidas.add(w);
  for (const w of rxPalabras(texto, norm)) if (!conocidas.has(w) && !RX_SOLO_PRECIO.has(w) && !/^(?:bs|bob|ars)$/.test(w)) return true;
  return false;
}

// ¿El texto nombra (con su nombre completo) alguna pieza del catálogo que NO está entre `coinciden`? Con coincidencias para lo pedido, hablar de OTRA pieza
// («¿tienen lavadoras?» → «le muestro la Billetera de cuero») no contesta la consulta: sale la respuesta del código.
function rxNombraOtras(texto, coinciden, vendibles, norm) {
  const t = ' ' + norm(String(texto === undefined || texto === null ? '' : texto)) + ' ';
  const ids = new Set((Array.isArray(coinciden) ? coinciden : []).map((v) => v && v.id));
  for (const v of Array.isArray(vendibles) ? vendibles : []) {
    if (!v || typeof v.nombre !== 'string' || ids.has(v.id)) continue;
    const n = norm(v.nombre);
    if (n !== '' && t.indexOf(' ' + n + ' ') >= 0) return true;
  }
  return false;
}
