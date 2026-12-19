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
//   rxNumerosSinRespaldo(texto, vendibles, norm, t, niega)  ¿alguna cifra suelta (no precio, no técnica, no una cantidad), fuera de una negación, que no está en el nombre de ninguna pieza vendible? Es un modelo inventado.
//   rxSinPreguntas(texto, norm)                  el texto SIN las oraciones que preguntan («¿…?») ni las que invitan a contestar («Si quieres, te cuento…», «Así te recomiendo…»); '' si no queda nada con letras.
//   rxPrometeGestion(texto, palabras)            ¿alguna oración es una GESTIÓN (futuro, plazo, «voy a / déjame», un tercero que actúa, una 1.ª persona que actúa con alguien)? El turno pasa con recepción.
//   rxSoloInforma(texto, palabras)               el texto sin las oraciones en 1.ª persona de acción, en futuro, de un tercero que actúa o donde el asistente dice quién es ('' si no queda nada).
//   rxSinLiterales(texto, literales)             el texto sin las apariciones literales de unos datos del comercio (dirección, horario), antes de buscar cifras sin respaldo.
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
function rxNumerosSinRespaldo(texto, vendibles, norm, topes, niega) {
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
      if (cifras.has(tokens[i]) || rxEsTecnica(tokens, i, topes.unidades) || topes.cantidades.has(rxPalabraTras(tokens, i))) continue;
      return true;
    }
  }
  return false;
}

// SIN PREGUNTAS (18/12/2026, Haiku): el texto libre del modelo NO pregunta (una pregunta invita a una respuesta que el código no atiende), pero Haiku casi siempre CIERRA con una.
// En vez de descartar toda la respuesta, se quitan SOLO las oraciones que preguntan y las que invitan a contestar; lo que queda vuelve a pasar por TODAS las redes (lo hace quien llama).
// Una oración se corta en «.», «!», «?» o «…» seguidos de espacio; una viñeta es una línea. Si no queda nada con letras, ''.
const RX_RE_INVITA = /^(?:[^a-z0-9]*)(?:si (?:quieres|quiere|quieren|gustas|gusta|te interesa|le interesa|deseas|desea|prefieres|prefiere|necesitas|necesita|tienes|tiene)\b|asi (?:te|le|les) (?:recomiendo|ayudo|oriento|digo|cuento|paso|muestro|envio|mando)\b|(?:cuentame|cuenteme|dime|digame|avisame|aviseme|escribeme|escribame)\b)/;
function rxSinPreguntas(texto, norm) {
  const lineas = String(texto === undefined || texto === null ? '' : texto).split('\n').map((l) => {
    const partes = l.split(/(?<=[.!?…])\s+/);
    const quedan = partes.filter((o) => !/[¿?]/.test(o) && !RX_RE_INVITA.test(norm(o)));
    if (quedan.length === partes.length) return l;
    const r = quedan.join(' ').trimEnd();
    return /[a-z0-9]/i.test(norm(r)) ? r : '';   // una línea que quedó solo con emojis («😊») se va
  });
  const t = lineas.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return /[a-z0-9]/i.test(norm(t)) ? t : '';
}
// SOLO SALE LO QUE INFORMA (método decidido por Andres por botón, 18/12/2026, tras el segundo NO APTO de la compuerta 2 del #1371: «se deja de perseguir frases con listas»).
// Del texto libre del modelo se QUITA, oración por oración y por su FORMA (no por una lista de verbos), toda oración:
//   · en PRIMERA PERSONA que habla de una acción del asistente: un clítico más un verbo en 1.ª persona («te comparto», «lo gestiono», «le confirmamos»), «estoy/estamos», «voy/vamos a…», «déjame…», «permíteme…»;
//   · en FUTURO («hablaré», «le confirmaremos», «te llamará») o atada a un plazo («en un rato», «más tarde», «apenas», «en cuanto», «enseguida»);
//   · con un TERCERO HUMANO como sujeto de una acción hacia el cliente («recepción te escribe», «el jefe le avisa», «Carla te atiende»);
//   · donde el asistente dice QUIÉN ES («soy…», «somos…», «acá Carla», «un saludo de Andrea», «— Gabriela, ventas»). Única excepción: «soy el asistente virtual…».
// Si alguna de las quitadas era una GESTIÓN (futuro, plazo, «voy a / déjame», un tercero que actúa, o una 1.ª persona que actúa CON alguien o «y te digo»), el turno pasa con recepción (aviso + botón).
// Lo que queda vuelve a pasar por TODAS las redes. Los emojis y los selectores de variación se quitan ANTES de evaluar (`rxPliegue`); un emoji seguido de mayúscula sí corta la oración.
// `palabras` es `palabrasNoNombre` del comercio (minúsculas sin tildes): una palabra con mayúscula que no está ahí, en un lugar de firma o de sujeto, es un nombre propio.
const RX_RE_EMOJI = /[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\uFE0E\uFE0F\u200D\u20E3]/gu;
function rxPliegue(t) { return String(t === undefined || t === null ? '' : t).replace(RX_RE_EMOJI, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim(); }
// Quien actúa: una persona o un área (solo para «X te …» y «… con X»; NO decide sola: la FORMA manda).
const RX_AGENTE = '(?:recepcion(?:ista)?|equipo|tecnic[oa]s?|asesor(?:a|es|as)?|encargad[oa]s?|vendedor(?:a|es|as)?|jef[ea]s?|supervisor(?:a|es|as)?|gerente|personal|alguien|persona|gente|deposito|tienda|local|administracion|duen[oa]s?|companer[oa]s?|colegas?|ventas|atencion)';
const RX_RE_FUTURO_TILDE = /(?:^|[^\p{L}])\p{L}{2,}(?:rá|rán|rás|remos)(?![\p{L}])/u;   // 3.ª persona o plural: inequívoco
const RX_RE_FUTURO_YO = /(?:^|[^\p{L}])(\p{L}{2,})ré(?![\p{L}])/u;   // 1.ª persona en «-ré»: también es el pretérito de «-rar» («separé», «incorporé»): se quita, y es gestión solo con alguien o con un verbo de averiguar
const RX_RE_FUTURO_INFO = /(?:^|[^\p{L}])(?:seré|serás|será|seremos|serán|habrá|habrán|tendré|tendrás|tendrá|tendremos|tendrán|podré|podrás|podrá|podremos|podrán|estaré|estarás|estará|estaremos|estarán)(?![\p{L}])/u;   // futuro de ser/haber/tener/poder/estar: se quita, pero no es una gestión
const RX_RE_ATRAS = /(?:^|[^\p{L}])(?:atrás|detrás)(?![\p{L}])/gu;
const RX_RE_PLAZO = /\b(?:luego(?! de\b)|mas tarde|en un rato|en un ratito|en breve|en un momento|un momento|un momentito|un segundo|un segundito|en unos minutos|en unas horas|apenas|en cuanto|ni bien|enseguida|ahorita|ahora mismo|despues te|despues le|pronto|a la brevedad|cuando (?:me|nos|tenga|tengamos|sepa|sepamos|llegue|lleguen|haya|confirme|confirmen|responda|respondan))\b/;
const RX_RE_INTENCION = /\b(?:voy|vamos) a\b|\b(?:dejame|dejeme|dejanos|permiteme|permitame|permitenos|dame|deme|danos|espera(?:me)?|espere(?:me)?|aguarda|aguarde)\b|\b(?:te|le|les) (?:va|van) a\b|\b(?:quedo|quedamos) (?:pendiente|pendientes|atento|atenta|atentos|a la espera|a tu|a su)\b|\b(?:estoy|estamos) [a-z]+(?:ando|iendo)\b|\by (?:vuelvo|regreso|aviso|confirmo|averiguo|consulto|pregunto)\b|\by (?:te|le|les) (?:digo|decimos|aviso|avisamos|confirmo|confirmamos|respondo|respondemos|escribo|escribimos|cuento|contamos)\b/;
// 1.ª persona con un clítico: «te comparto», «lo gestiono», «le confirmamos», «te lo averiguo», «me encargo».
const RX_RE_PRIMERA = /\b(?:te lo|te la|te los|te las|se lo|se la|se los|se las|te|le|les|me|nos|lo|los|se)\s+(?!(?:lo|la|los|las|le|les|te|se|me|nos)\b)([a-z]{2,}(?:o|amos|emos|imos))\b/;
// Lo único que una 1.ª persona con «te/le» puede decir SIN ser una gestión: lo que hace el propio mensaje («te comparto…», «te cuento…», «te recomiendo…», «te confirmo que…»).
const RX_RE_DEL_MENSAJE = /^(?:comparto|compartimos|cuento|contamos|muestro|mostramos|recomiendo|recomendamos|dejo|dejamos|presento|presentamos|detallo|detallamos|explico|explicamos|ofrezco|ofrecemos|sugiero|sugerimos|resumo|aclaro|recuerdo|recordamos|comento|comentamos|ayudo|ayudamos|paso|pasamos|envio|enviamos|mando|mandamos|indico|indicamos|oriento|orientamos)$/;
const RX_RE_VERBO_GESTION = /^(?:consult|averigu|verific|revis|chec|chequ|pregunt|gestion|coordin|avis|comunic|deriv|transfier|transfer|llam|escrib|contact|notific|ve(?:o|mos)$|fij|investig|indag|valid|evalu|hablo$|hablamos$)/;   // averiguar o pasar el caso (no «envío», «separo», «confirmo», que son acciones del propio asistente)
const RX_RE_LO_ADJETIVO = /^(?:unico|nuevo|bueno|malo|mismo|otro|primero|ultimo|contrario|minimo|maximo|justo|cierto|clasico|basico|practico|tipico|demas)$/;
const RX_RE_IDENTIDAD = /\b(?:soy|somos|yo|nosotros|nosotras|estoy|estamos)\b|\b(?:formo|formamos) parte\b|\bmi nombre\b|\bme llamo\b/;
const RX_RE_ASISTENTE = /^(?:hola\s+)?(?:soy|somos)\s+(?:el|tu|su|la)\s+asistente\s+virtual\b/;
const RX_RE_CON_ALGUIEN = new RegExp('\\b(?:con|a|al)\\s+(?:(?:el|la|los|las|un|una|mi|mis|nuestro|nuestra|su|sus)\\s+)?' + RX_AGENTE + '\\b');
const RX_RE_TERCERO = new RegExp('\\b' + RX_AGENTE + '(?:\\s+(?:de|del)\\s+(?:la\\s+|el\\s+)?[a-z]+)?\\s+(?:se\\s+)?(?:te|le|les)\\s+[a-z]+');
const RX_RE_NOMBRE_SUJETO = /\b([A-Z][a-z]{2,})\s+(?:se\s+)?(?:te|le|les)\s+[a-z]+/g;
const RX_RE_NOMBRE_TRAS = /\b(?:[Tt]e|[Ll]e|[Ll]es)\s+[a-z]+\s+(?:[Dd]on\s+|[Dd]ona\s+)?([A-Z][a-z]{2,})\b/g;   // «Te atiende Lucía», «Le saluda Martín»
const RX_RE_NOMBRE_CON = /\b(?:con|a)\s+(?:[Dd]on\s+|[Dd]ona\s+)?([A-Z][a-z]{2,})\b/g;   // «… con Carla», «… a Don Julio»
const RX_RE_NOMBRE_FIRMA = /(?:\b(?:[Aa]ca|[Aa]qui|[Hh]abla|[Aa]tte|[Aa]tentamente|[Ss]aludos?|[Ss]aludo de|[Ff]irma|[Dd]e parte de)[,:]?\s+(?:de\s+)?|^\s*[-—–]+\s*|^\s*)([A-Z][a-z]{2,})(?=\s*[,—–-]|\s*$)/g;
// Palabras del idioma que abren una oración con mayúscula y no son un nombre (interjecciones y cortesías).
const RX_NO_NOMBRE_IDIOMA = new Set(['claro', 'listo', 'perfecto', 'entendido', 'gracias', 'genial', 'excelente', 'dale', 'bueno', 'vale', 'okey', 'hola', 'buenas', 'buenos', 'disculpa', 'disculpe', 'perdon', 'tranquilo', 'tranquila', 'super', 'muy', 'mira', 'mire', 'ojo', 'nota', 'importante', 'recuerda', 'recuerde', 'precio', 'precios', 'total', 'envio', 'retiro', 'horario', 'direccion', 'pago', 'garantia', 'stock', 'modelo', 'modelos']);
function rxEsNombre(w, lista) { return /^[A-Z][a-z]{2,}$/.test(w) && !lista.has(w.toLowerCase()) && !RX_NO_NOMBRE_IDIOMA.has(w.toLowerCase()); }
// La clase de una oración: 'gestion' (se quita y pasa con recepción), 'quita' (se quita) o '' (informa: se queda).
function rxClaseDeOracion(o, palabras) {
  const lista = new Set(Array.isArray(palabras) ? palabras : []);
  const crudo = String(o).replace(RX_RE_EMOJI, ' ').toLowerCase().replace(RX_RE_ATRAS, ' ');
  const p = rxPliegue(o), n = p.toLowerCase().replace(/[^a-z0-9ñ\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (n === '') return '';
  if (RX_RE_PLAZO.test(n) || RX_RE_INTENCION.test(n) || RX_RE_TERCERO.test(n) || RX_RE_FUTURO_TILDE.test(crudo) && !RX_RE_FUTURO_INFO.test(crudo)) return 'gestion';
  const fy = RX_RE_FUTURO_YO.exec(crudo);
  if (fy && !RX_RE_FUTURO_INFO.test(crudo)) return RX_RE_CON_ALGUIEN.test(n) || RX_RE_VERBO_GESTION.test(rxPliegue(fy[1]).toLowerCase()) ? 'gestion' : 'quita';
  for (const m of p.matchAll(RX_RE_NOMBRE_SUJETO)) if (rxEsNombre(m[1], lista) && p.slice(0, m.index).replace(/[^A-Za-z0-9]/g, '') !== '') return 'gestion';   // al inicio de la oración la mayúscula no dice nada («Así te…», «Cuál te…»)
  // Un tercero (plural) que actúa hacia el cliente, en una oración que nombra a alguien: «… a recepción y te lo comparten», «el equipo te llaman».
  if (/\b(?:recepcion(?:ista)?|equipo|tecnic[oa]s?|asesor(?:a|es|as)?|encargad[oa]s?|vendedor(?:a|es|as)?|jef[ea]s?|supervisor(?:a|es|as)?|gerente|personal|alguien|persona|gente|duen[oa]s?|companer[oa]s?|colegas?)\b/.test(n) && /\b(?:te|le|les)(?: (?:lo|la|los|las))? [a-z]{3,}(?:an|en)\b/.test(n)) return 'gestion';
  const conAlguien = RX_RE_CON_ALGUIEN.test(n) || [...p.matchAll(RX_RE_NOMBRE_CON)].some((m) => rxEsNombre(m[1], lista));
  // 1.ª persona con un modal o en subjuntivo («puedo pasarte con…», «podemos consultarlo», «¿quieres que lo consulte con recepción?»): con alguien es una gestión; sin nadie, se quita.
  if (/\b(?:puedo|podemos|podria|podriamos|quisiera|quisieramos|debo|debemos|tengo que|tenemos que|necesito|necesitamos)\s+[a-z]{2,}(?:ar|er|ir)(?:te|le|les|lo|la|los|las|selo|sela|telo|tela)?\b/.test(n)) return conAlguien ? 'gestion' : 'quita';
  const sj = /\bque (?:te|le|les|lo|la|se lo|se la|te lo) ([a-z]{3,}(?:e|emos))\b/.exec(n);   // «¿quieres que lo consulte con recepción?»
  if (sj && RX_RE_VERBO_GESTION.test(sj[1])) return conAlguien ? 'gestion' : 'quita';
  // Un verbo de averiguar o de pasar el caso en 1.ª persona al comienzo de la oración, sin clítico («Pregunto en el depósito…», «Consulto con la gente…»).
  const ini = /^(?:(?:ya|bueno|ok|listo|perfecto|entonces|ahora)\s+)?([a-z]{3,}(?:o|amos|emos|imos))\b/.exec(n);
  if (ini && !/(?:ando|iendo|ado|ido)$/.test(ini[1]) && RX_RE_VERBO_GESTION.test(ini[1]) && !/^(?:envio|programo|reservo)$/.test(ini[1]) && /\s/.test(n)) return 'gestion';
  const pr0 = RX_RE_PRIMERA.exec(n);
  const pr = pr0 && !/(?:ando|iendo|ado|ido)$/.test(pr0[1]) ? pr0 : null;   // un gerundio o un participio no es una 1.ª persona
  if (pr && !(/^lo /.test(pr[0]) && RX_RE_LO_ADJETIVO.test(pr[1])) && !/^(?:siento|sentimos|lamento|lamentamos|agradezco|agradecemos|entiendo|entendemos|comprendo|comprendemos|alegro|alegramos|imagino|encanta)$/.test(pr[1])) {   // «lo siento», «te agradezco», «te entiendo»: cortesía, no una acción
    // Una 1.ª persona con «te/le/les» que solo dice lo que hace ESTE mensaje, sin condición («Con gusto te comparto los aires de 12.000 BTU:», «te confirmo que…») informa y se queda;
    // con una condición («si quieres, te cuento…», «mientras tanto… y te paso precios», «así te recomiendo…») se quita; cualquier otra 1.ª persona que actúa es una gestión.
    const delMensaje = /^(?:te|le|les) /.test(pr[0]) && (RX_RE_DEL_MENSAJE.test(pr[1]) || (pr[1] === 'confirmo' && /\bconfirmo que\b/.test(n))) || /^(?:anoto|anotamos|apunto|apuntamos)$/.test(pr[1]);   // «lo anoto»: el pedido lo anota el código en el mismo turno (si no entró, lo frena la red de afirmar una acción)
    // Es una GESTIÓN si actúa con alguien («lo checo con el jefe») o si el verbo es de averiguar o de pasar el caso («te lo averiguo», «le aviso», «te comunico»). Otra 1.ª persona
    // que actúa («lo anoto», «te ayudo», «te cuento») no promete nada a nadie: se quita y no pasa con recepción. La forma decide QUITAR; esta raíz solo decide si además se deriva.
    if (conAlguien || RX_RE_VERBO_GESTION.test(pr[1]) || !delMensaje && /\b(?:manana|hoy|tarde|noche|lunes|martes|miercoles|jueves|viernes|sabado|domingo|semana|minutos?|horas?)\b/.test(n)) return 'gestion';   // «mañana te confirmo»: atada a un momento
    if (!delMensaje || /\b(?:si|cuando|mientras|asi|apenas|en cuanto)\b/.test(n)) return 'quita';
  }
  if (RX_RE_FUTURO_INFO.test(crudo) || RX_RE_FUTURO_TILDE.test(crudo) || RX_RE_FUTURO_YO.test(crudo)) return 'quita';
  if (RX_RE_IDENTIDAD.test(n) && !(RX_RE_ASISTENTE.test(n) && !/\b(?:equipo|persona|personal|humano|vendedor|encargad|asesor)/.test(n))) return 'quita';
  for (const re of [RX_RE_NOMBRE_TRAS, RX_RE_NOMBRE_FIRMA]) for (const m of p.matchAll(re)) if (rxEsNombre(m[1], lista)) return 'quita';
  return '';
}
// Las oraciones: una línea; dentro de ella, lo que cierra «.», «!», «?» o «…»; un emoji seguido de mayúscula; y una entrada corta con dos puntos («Te cuento: …», «Sobre tu consulta: …»).
function rxPartes(linea) {
  const out = [];
  for (const a of String(linea).split(/(?<=[.!?…])\s+|(?<=\p{Extended_Pictographic}\uFE0F?)\s+(?=[A-ZÁÉÍÓÚÑ¡¿])/u)) {
    const k = a.indexOf(':');
    if (k > 0 && k < a.length - 1 && a.slice(0, k).trim().split(/\s+/).length <= 4 && !/\d$/.test(a.slice(0, k))) out.push(a.slice(0, k + 1), a.slice(k + 1).trimStart()); else out.push(a);
  }
  return out;
}
// ¿Alguna oración es una gestión? (el turno pasa con recepción)
function rxPrometeGestion(texto, palabras) { return String(texto === undefined || texto === null ? '' : texto).split('\n').some((l) => rxPartes(l).some((o) => rxClaseDeOracion(o, palabras) === 'gestion')); }
// El texto con SOLO lo que informa ('' si no queda nada con letras).
function rxSoloInforma(texto, palabras) {
  // Una línea que empieza en minúscula continúa la oración de la anterior («Soy Lucía\nde la tienda.»): se evalúan juntas, para que no quede un resto suelto sin sentido.
  const unidas = String(texto === undefined || texto === null ? '' : texto).split('\n').reduce((acc, l) => {
    if (acc.length > 0 && acc[acc.length - 1].trim() !== '' && /^\s*[a-zñáéíóú]/.test(l)) acc[acc.length - 1] += ' ' + l.trim(); else acc.push(l);
    return acc;
  }, []);
  const lineas = unidas.map((l) => {
    const partes = rxPartes(l);
    const quedan = partes.filter((o) => rxClaseDeOracion(o, palabras) === '');
    if (quedan.length === partes.length) return l;
    const r = quedan.join(' ').replace(/^[\s,;:—–-]+/, '').trimEnd();
    return /[a-z0-9]/i.test(rxPliegue(r)) ? r.replace(/^((?:[\p{Extended_Pictographic}\uFE0F\u200D]|\s)*)(\p{Ll})/u, (x, a, b) => b.toUpperCase()) : '';
  });
  const t = lineas.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return /[a-z0-9]/i.test(rxPliegue(t)) ? t : '';
}
// B3 (seguridad, 18/12/2026): las apariciones LITERALES de la dirección y del horario de la tienda se quitan antes de buscar cifras sin respaldo (nunca una lista global de cifras propias).
function rxSinLiterales(texto, literales) {
  let t = String(texto === undefined || texto === null ? '' : texto);
  const acento = { a: '[aá]', e: '[eé]', i: '[ií]', o: '[oó]', u: '[uúü]', n: '[nñ]' };
  for (const l of Array.isArray(literales) ? literales : []) {
    if (typeof l !== 'string') continue;
    for (const f of l.split(/[,;()\n]/).map((x) => x.trim()).filter((x) => x.length >= 4)) {
      const re = new RegExp(rxPliegue(f).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/[aeioun]/g, (ch) => acento[ch]).replace(/\s+/g, '\\s+'), 'gi');
      t = t.replace(re, ' ');
    }
  }
  return t;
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
