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
//                                                Una cifra con otra moneda o un multiplicador («120 dólares», «120 mil»), o tras «cuesta / vale», es un precio sin respaldo aunque figure en un nombre.
//   rxSinPreguntas(texto, norm)                  el texto SIN las oraciones que preguntan («¿…?») ni las que invitan a contestar («Si quieres, te cuento…», «Así te recomiendo…»); '' si no queda nada con letras.
//   rxPrometeGestion(texto, palabras)            ¿alguna oración es una GESTIÓN (futuro, plazo, «voy a / déjame», un tercero que actúa, una 1.ª persona que actúa con alguien)? El turno pasa con recepción.
//   rxSoloInforma(texto, palabras)               el texto sin las oraciones en 1.ª persona de acción, en futuro, de un tercero que actúa o donde el asistente dice quién es ('' si no queda nada).
//   rxSinSaludoPegado(texto)                    el texto sin un «Hola,» pegado al comienzo de una oración que sigue informando (el pulido común quitaría la oración entera).
//   rxSinAnuncioColgado(texto)                   el texto sin la última oración si termina en «:» (lo que anunciaba se quitó o se recortó).
//   rxSinLiterales(texto, literales)             el texto sin las apariciones literales de unos datos del comercio (dirección, horario), antes de buscar cifras sin respaldo.
//   rxUtilQueCabe(util, libre)                   los renglones y oraciones enteros de una respuesta larga que caben delante del pase.
//   rxConTextoUtil(util, cuerpo)                 lo útil del modelo antes del pase a recepción, si cabe.
//   rxNiegaLoQueHay(texto, vendibles, d)         ¿alguna cláusula que NIEGA una existencia nombra algo que el catálogo vivo SÍ tiene (una pieza o una categoría)? Es un falso negativo.
//   rxSoloCortesia(textoCliente, norm)           ¿el mensaje del cliente es solo un saludo, una cortesía o un signo (no pregunta nada)?
//   rxAfirmaAccion(texto, norm)                  ¿el texto da por hecha una acción sobre el pedido o la compra («agregué», «ya es tuyo», «listo»)?
//   rxAnclado(texto, textoCliente, vendibles, norm)  ¿el texto comparte alguna palabra con sentido con lo que preguntó el cliente o con el catálogo?
//   rxNombraAlguna(texto, piezas, norm)          ¿el texto nombra al menos una de esas piezas (su nombre entero o su categoría)?
//   rxPreciosCruzados(texto, piezas)             ¿algún importe va pegado a una pieza que no tiene ese precio en esa moneda?
//   rxAgregaInformacion(texto, piezas, norm)     ¿el texto dice algo más que los nombres y precios de esas piezas?
//   rxNombraOtras(texto, coinciden, vendibles, norm)  ¿el texto nombra una pieza del catálogo que no está entre las coincidencias? (un nombre que es el comienzo de otro más largo no cuenta dentro de él)
//   rxNombraPorPalabraPropia(texto, piezas, otras, norm)  ¿el texto nombra una de esas piezas por una palabra de su nombre que ninguna otra pieza lleva («el Inverter»)?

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

// Un importe termina en una cifra: una cifra, una coma y luego un importe no se leen como un solo importe (la coma cierra la cifra; tercer ataque, datos reales del 19/12/2026).
const RX_RE_BS = /(?:\bbs\.?\s*|\bbob\s*)(\d(?:[\d.,]{0,14}\d)?)|(\d(?:[\d.,]{0,14}\d)?)\s*(?:bs\b\.?|bob\b|bolivianos?)/gi;
const RX_RE_ARS = /(?:\bars\s*|\$\s*)(\d(?:[\d.,]{0,14}\d)?)|(\d(?:[\d.,]{0,14}\d)?)\s*(?:ars\b|pesos?\b)/gi;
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

// Las cifras de una pieza vendible: las de su nombre («12.000 BTU» → 12000) y las de su FICHA (la descripción del catálogo: «34 h de batería», «5,9 kg», «640 zonas»; batería de 60, 19/12/2026).
// La ficha es dato del comercio: respalda una cifra técnica, nunca un precio (eso lo decide `rxEsPrecioSinMoneda` antes).
function rxSinDecimales(t) { return String(t).replace(/(\d)[,.](\d{1,2})(?!\d)/g, '$1 $2'); }
// `soloNombre`: solo las cifras de los NOMBRES (respaldan en todo el texto, como en main). Las de la FICHA respaldan solo a la pieza nombrada en esa cláusula (o en la última que nombró una):
// con una alarma de «640 zonas» en el catálogo, «El Aire … tiene 640 zonas» no sale (revisión independiente del #1376, 19/12/2026).
function rxCifrasDeLasPiezas(vendibles, norm, soloNombre) {
  const s = new Set();
  for (const v of Array.isArray(vendibles) ? vendibles : []) {
    if (!v || typeof v.nombre !== 'string') continue;
    for (const w of norm(rxSinDecimales(rxSinMiles(v.nombre + (soloNombre ? '' : ' ' + (typeof v.descripcion === 'string' ? v.descripcion : ''))))).split(' ')) if (/^\d+$/.test(w)) s.add(w);
  }
  return s;
}
const RX_MONEDA_O_MULTIPLO = new Set(['dolar', 'dolares', 'usd', 'us', 'euro', 'euros', 'eur', 'mil', 'miles', 'luca', 'lucas', 'k', 'palo', 'palos', 'millon', 'millones', 'real', 'reales', 'sol', 'soles', 'verdes', 'gamba', 'gambas']);
const RX_VERBO_DE_PRECIO = new Set(['cuesta', 'cuestan', 'vale', 'valen', 'precio', 'cobra', 'cobramos', 'pagas', 'paga', 'pagar']);
function rxEsPrecioSinMoneda(tokens, i, unidades) {
  const sig = tokens[i + 1] || '';
  if (RX_MONEDA_O_MULTIPLO.has(sig)) return !(sig === 'mil' && unidades.has(tokens[i + 2] || ''));
  if (RX_MONEDA_O_MULTIPLO.has(tokens[i - 1] || '') && (tokens[i - 1] !== 'mil')) return true;
  const ant = tokens[i - 1] || '';
  return RX_VERBO_DE_PRECIO.has(ant) && !rxEsTecnica(tokens, i, unidades);
}
// `niega(textoNormalizado)` (opcional): las cláusulas que NIEGAN («no contamos con el modelo 4») no afirman ninguna pieza y no se revisan aquí (lo hace `rxNiegaLoQueHay`).
function rxNumerosSinRespaldo(texto, vendibles, norm, topes, niega) {
  const t = String(texto === undefined || texto === null ? '' : texto);
  // Los importes se validan aparte (`rxMontosValidos`); la numeración de una lista («1.», «2)») al comienzo de una línea no es una cifra del texto.
  // «1 ×» es una cantidad (datos reales del 19/12/2026).
  const sinCitas = t.replace(/\b\d{1,3}\s*[×xX]\s+(?=\p{L})/gu, ' ');
  const sinImportes = sinCitas.replace(RX_RE_BS, ' ').replace(RX_RE_ARS, ' ').split('\n').map((l) => l.replace(/^\s*\d{1,2}[.)]\s/, ' ')).join('\n');
  const lista = (Array.isArray(vendibles) ? vendibles : []).filter((v) => v && typeof v.nombre === 'string');
  const deNombres = rxCifrasDeLasPiezas(lista, norm, true);
  let cifras = deNombres;
  for (const cl of rxSinDecimales(rxSinMiles(rxSinHoras(sinImportes))).split(RX_RE_CORTE_CLAUSULA)) {   // «5,9 kg» es una cifra decimal, no dos cláusulas
    const n = norm(cl || '');
    // La pieza de la cláusula: su nombre entero, su categoría o una palabra de su nombre que no es de la categoría («Boombox», «PartyBox»: las de esa familia).
    const enCl = n === '' ? new Set() : rxPalabras(cl, norm);
    const nombradas = n === '' ? [] : lista.filter((v) => { const area = rxPalabras(v.area, norm); return rxNombraAlguna(cl, [v], norm) || [...rxPalabras(v.nombre, norm)].some((w) => !area.has(w) && enCl.has(w)); });
    if (nombradas.length > 0) cifras = new Set([...deNombres, ...rxCifrasDeLasPiezas(nombradas, norm)]);
    if (n === '' || (typeof niega === 'function' && niega(n))) continue;
    const tokens = n.split(' ').filter((x) => x !== '');
    for (let i = 0; i < tokens.length; i++) {
      if (!/^\d+$/.test(tokens[i])) continue;
      // Tercer ataque (19/12/2026): una cifra que va con una MONEDA o un MULTIPLICADOR que no son los del catálogo («120 dólares», «120 mil», «120 lucas», «USD 120»), o tras un verbo de precio
      // («cuesta 120»), es un PRECIO: la cifra que solo figura en el NOMBRE de un modelo («PartyBox 120») no lo respalda. «12 mil BTU» sigue siendo técnica.
      if (rxEsPrecioSinMoneda(tokens, i, topes.unidades)) return true;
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
    const partes = l.split(/(?<=[.!?…])(?<!\b[Aa]v\.)\s+/);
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
// Los caracteres invisibles (ancho cero) y las letras cirílicas o griegas que se ven como latinas («cоnsulto» con «о» cirílica) se pliegan ANTES de evaluar: la forma se juzga como se LEE.
const RX_HOMOGLIFOS = { 'а': 'a', 'е': 'e', 'о': 'o', 'р': 'p', 'с': 'c', 'х': 'x', 'у': 'y', 'і': 'i', 'ј': 'j', 'ѕ': 's', 'А': 'A', 'Е': 'E', 'О': 'O', 'Р': 'P', 'С': 'C', 'Х': 'X', 'В': 'B', 'М': 'M', 'Н': 'H', 'Т': 'T', 'К': 'K', 'ο': 'o', 'α': 'a', 'ε': 'e', 'Ο': 'O' };
function rxSinDisfraz(t) { return String(t === undefined || t === null ? '' : t).replace(/[\u200B-\u200D\u2060\u00AD]/g, '').replace(/[аеорсхуіјѕАЕОРСХВМНТКοαεΟ]/g, (ch) => RX_HOMOGLIFOS[ch] || ch); }
function rxPliegue(t) { return rxSinDisfraz(t).replace(RX_RE_EMOJI, ' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim(); }
// Quien actúa: una persona o un área (solo para «X te …» y «… con X»; NO decide sola: la FORMA manda).
const RX_AGENTE = '(?:recepcion(?:ista)?|equipo|tecnic[oa]s?|asesor(?:a|es|as)?|encargad[oa]s?|vendedor(?:a|es|as)?|jef[ea]s?|supervisor(?:a|es|as)?|gerente|personal|alguien|persona|gente|deposito|tienda|local|administracion|duen[oa]s?|companer[oa]s?|colegas?|ventas|atencion)';
const RX_RE_FUTURO_TILDE = /(?:^|[^\p{L}])\p{L}{2,}(?:rá|rán|rás|remos)(?![\p{L}])/u;   // 3.ª persona o plural: inequívoco
const RX_RE_FUTURO_YO = /(?:^|[^\p{L}])(\p{L}{2,})ré(?![\p{L}])/u;   // 1.ª persona en «-ré»: también es el pretérito de «-rar» («separé», «incorporé»): se quita, y es gestión solo con alguien o con un verbo de averiguar
const RX_RE_FUTURO_INFO = /(?:^|[^\p{L}])(?:seré|serás|será|seremos|serán|habrá|habrán|tendré|tendrás|tendrá|tendremos|tendrán|podré|podrás|podrá|podremos|podrán|estaré|estarás|estará|estaremos|estarán)(?![\p{L}])/u;   // futuro de ser/haber/tener/poder/estar: se quita, pero no es una gestión
const RX_RE_ATRAS = /(?:^|[^\p{L}])(?:atrás|detrás)(?![\p{L}])/gu;
// «y luego el/la/un …» ENUMERA («lo más económico es el X, y luego el Y»): no es un plazo. Batería con el modelo real (21/12/2026): una enumeración de dos modelos con sus precios
// pasaba con recepción como una promesa. Sigue siendo plazo «luego» sin «y» delante («te aviso luego», «luego el equipo te confirma») y «y luego» con otra cosa detrás («y luego te paso el costo», «y luego coordinamos»).
const RX_RE_PLAZO = /\b(?:(?<!\by )luego(?! de\b)|(?<=\by )luego(?! de\b| (?:el|la|los|las|un|una|unos|unas)\b)|mas tarde|en un rato|en un ratito|en breve|en un momento|un momento|un momentito|un segundo|un segundito|en unos minutos|en unas horas|apenas|en cuanto|ni bien|enseguida|ahorita|ahora mismo|despues te|despues le|pronto|a la brevedad|cuando (?:me|nos|tenga|tengamos|sepa|sepamos|llegue|lleguen|haya|confirme|confirmen|responda|respondan))\b/;
const RX_RE_INTENCION = /\b(?:voy|vamos) a\b|\b(?:dejame|dejeme|dejanos|permiteme|permitame|permitenos|dame|deme|danos|espera(?:me)?|espere(?:me)?|aguarda|aguarde)\b|\b(?:te|le|les) (?:va|van) a\b|\b(?:quedo|quedamos) (?:pendiente|pendientes|atento|atenta|atentos|a la espera|a tu|a su)\b|\b(?:estoy|estamos) [a-z]+(?:ando|iendo)\b|\by (?:vuelvo|regreso|aviso|confirmo|averiguo|consulto|pregunto)\b|\by (?:te|le|les) (?:digo|decimos|aviso|avisamos|confirmo|confirmamos|respondo|respondemos|escribo|escribimos|cuento|contamos)\b/;
// 1.ª persona con un clítico: «te comparto», «lo gestiono», «le confirmamos», «te lo averiguo», «me encargo».
// Verbos de GUSTO («¿qué equipo te interesa?», «¿qué color del Viajero te gusta?», «¿cuál te llamó la atención?»): el sujeto es la COSA que gusta, nunca alguien que actúa hacia el cliente; no son una gestión
// (batería con el modelo real, 21/12/2026: «equipo» es también el aparato que se vende y el nombre de un modelo con mayúscula no es una persona). Sobre texto plegado y en minúsculas.
const RX_VERBO_DE_GUSTO = '(?:(?:interes|gust|encant|sirv|conv[ie]n|parec)[a-z]*\\b|(?:agrada|atrae)n?\\b|llam[a-z]* la atencion\\b)';   // «agrada», no «agradece»: «Carla te agradece» sigue siendo alguien
const RX_RE_PRIMERA = /\b(?:te lo|te la|te los|te las|se lo|se la|se los|se las|te|le|les|me|nos|lo|los|se)\s+(?!(?:lo|la|los|las|le|les|te|se|me|nos)\b)(?!llam[a-z]* la atencion\b)([a-z]{2,}(?:o|amos|emos|imos))\b/;
// Lo único que una 1.ª persona con «te/le» puede decir SIN ser una gestión: lo que hace el propio mensaje («te comparto…», «te cuento…», «te recomiendo…», «te confirmo que…»).
const RX_RE_DEL_MENSAJE = /^(?:comparto|compartimos|cuento|contamos|muestro|mostramos|recomiendo|recomendamos|dejo|dejamos|presento|presentamos|detallo|detallamos|explico|explicamos|ofrezco|ofrecemos|sugiero|sugerimos|resumo|aclaro|recuerdo|recordamos|comento|comentamos|ayudo|ayudamos|paso|pasamos|envio|enviamos|mando|mandamos|indico|indicamos|oriento|orientamos)$/;
const RX_RE_VERBO_GESTION = /^(?:consult|averigu|verific|revis|chec|chequ|pregunt|gestion|coordin|avis|comunic|deriv|transfier|transfer|llam|escrib|contact|notific|ve(?:o|mos)$|fij|investig|indag|valid|evalu|hablo$|hablamos$)/;   // averiguar o pasar el caso (no «envío», «separo», «confirmo», que son acciones del propio asistente)
const RX_RE_LO_ADJETIVO = /^(?:unico|nuevo|bueno|malo|mismo|otro|primero|ultimo|contrario|minimo|maximo|justo|cierto|clasico|basico|practico|tipico|demas)$/;
// Quién es el asistente: la 1.ª persona del SINGULAR siempre habla de él («soy…», «yo…», «estoy…»); el plural solo cuando se presenta como PERSONAS («somos un equipo de personas»).
// «Somos importadores directos», «Estamos en Barrio…» o «Nosotros coordinamos el envío» hablan de la tienda: informan y se quedan (tercer ataque, sobre-bloqueo).
const RX_RE_IDENTIDAD = /\b(?:soy|yo|estoy)\b|\b(?:somos|nosotros|nosotras|estamos)\b(?:\s+[a-z]+){0,3}?\s+(?:persona|personas|humano|humanos|humana|humanas|gente|equipo|vendedor(?:a|es|as)?|asesor(?:a|es|as)?|encargad[oa]s?|real|reales)\b|\b(?:somos|nosotros|nosotras|estamos)\b(?:\s+[a-z]+){0,3}?\s+(?:bots?|robots?|maquinas?|ia|inteligencia artificial|programas?|carne y hueso|de verdad)\b|\bno\s+(?:somos|estamos)\b|\b(?:nosotros|nosotras)\s+no\b|\bpersonas de verdad\b|\b(?:formo|formamos) parte\b|\bmi nombre\b|\bme llamo\b/;
const RX_RE_ASISTENTE = /^(?:hola\s+)?(?:soy|somos)\s+(?:el|tu|su|la)\s+asistente\s+virtual\b/;
const RX_RE_CON_ALGUIEN = new RegExp('\\b(?:con|a|al)\\s+(?:(?:el|la|los|las|un|una|mi|mis|nuestro|nuestra|su|sus)\\s+)?' + RX_AGENTE + '\\b');
const RX_RE_TERCERO = new RegExp('\\b(?<!\\bllam[a-z]* la )' + RX_AGENTE + '(?:\\s+(?:de|del)\\s+(?:la\\s+|el\\s+)?[a-z]+)?\\s+(?:se\\s+)?(?:te|le|les)\\s+(?!' + RX_VERBO_DE_GUSTO + ')[a-z]+');
const RX_RE_NOMBRE_SUJETO = new RegExp('\\b([A-Z][a-z]{2,})\\s+(?:se\\s+)?(?:te|le|les)\\s+(?!' + RX_VERBO_DE_GUSTO + ')[a-z]+', 'g');
const RX_RE_NOMBRE_TRAS = /\b(?:[Tt]e|[Ll]e|[Ll]es)\s+[a-z]+\s+(?:[Dd]on\s+|[Dd]ona\s+)?([A-Z][a-z]{2,})\b/g;   // «Te atiende Lucía», «Le saluda Martín»
// «enviarte a Rivera», «llega a Rivera»: tras un verbo de envío o de llegada, «a» + mayúscula es un LUGAR, no una persona (batería con el modelo real, 21/12/2026). Solo las formas que hablan de llevarle el equipo AL CLIENTE: «enviarle a Carla tu consulta» o «le envío a Carla» siguen siendo una persona.
const RX_RE_NOMBRE_CON = /\b(?:con|(?<!\b(?:[Ee]nviarte(?:lo|la|los|las)?|[Ee]nvios|[Ee]nviamos|[Ll]lega|[Ll]legan|[Ll]legamos|[Dd]espachamos)\s+)a)\s+(?:[Dd]on\s+|[Dd]ona\s+)?([A-Z][a-z]{2,})\b/g;   // «… con Carla», «… a Don Julio»
const RX_RE_NOMBRE_FIRMA = /(?:\b(?:[Aa]ca|[Aa]qui|[Hh]abla|[Aa]tte|[Aa]tentamente|[Ss]aludos?|[Ss]aludo de|[Ff]irma|[Dd]e parte de)[,:]?\s+(?:de\s+)?|^\s*[-—–]+\s*|^\s*)([A-Z][a-z]{2,})(?=\s*[,—–-]|\s*[.!]?\s*$)/g;
// TERCER ATAQUE (19/12/2026): reglas por FORMA, no listas de frases. Cada una nombra la estructura que reconoce.
// (a) Tras una marca de firma explícita («Atte.», «Atentamente», «Firma:», «De parte de»), cualquier palabra con mayúscula que no sea del idioma es una firma, cierre o no la oración.
const RX_RE_FIRMA_MARCADA = /\b(?:[Aa]tte|[Aa]tentamente|[Cc]ordialmente|[Ff]irma|[Ff]irmado|[Dd]e parte de)\b[.,:]?\s+(?:de\s+)?([A-Z][a-z]{2,})\b/g;
// (b) Una oración CORTA que cierra con «, <Nombre>» es un cierre con firma o un vocativo sin información («Con gusto, Marta.», «Un abrazo, Carlos.»).
const RX_RE_CIERRE_CON_NOMBRE = /^[^,]{1,40},\s*([A-Z][a-z]{2,})\s*[.!]?\s*$/;
// (c) Una raya seguida de una palabra y un cargo o un área («— ana, ventas»): firma, aunque el nombre venga en minúscula. Solo raya larga o media (el guion simple es una viñeta).
const RX_RE_RAYA_FIRMA = /^\s*[—–]+\s*\p{L}{2,20}\s*(?:,\s*[\p{L} ]{2,25})?\s*[.!]?\s*$/u;
// (d) «<Nombre> de <área>» («Ana de ventas por aquí»): una persona que se presenta.
const RX_AREA = '(?:ventas|recepcion|atencion(?: al cliente)?|la tienda|tienda|deposito|el deposito|el equipo|equipo|soporte|caja|administracion)';
// (e) Un verbo que remite a una PERSONA por su nombre («pregunta por Sofía», «habla con Pedro», «busca a Ana»): ofrece una persona; el flujo solo cumple el pase con recepción.
const RX_RE_REMITE_A_NOMBRE = /\b(?:pregunt|pid|ped|busc|consult|habl|llam|escrib|contact)[a-z]*\s+(?:por|a|con)\s+(?:[Dd]on\s+|[Dd]ona\s+)?([A-Z][a-z]{2,})\b/g;
// (f) «Le saluda (cordialmente) el equipo de ventas», «Te atiende el encargado»: un tercero humano que firma o atiende (orden inverso de «X te …»). «Te llamó la atención» (el modelo que le gustó al cliente) no es un tercero: «atención» también es un agente (atención al cliente).
const RX_RE_CLITICO_Y_AGENTE = new RegExp('\\b(?:te|le|les)\\s+(?!llam[a-z]* la atencion\\b)([a-z]+)(?:\\s+[a-z]+mente)?\\s+(?:el|la|los|las|un|una|tu|su|nuestro|nuestra)\\s+' + RX_AGENTE + '\\b');
// (g) PASIVAS Y PARTICIPIOS: el caso del cliente ya «fue derivado», «escalado», «enviado al encargado», «abierto a tu nombre», «iniciado», «pendiente de confirmación», «en curso».
//     Raíces de PASAR o ABRIR un caso (no de describir un producto): sin un caso, una persona o «fue/ha sido», un participio no decide nada.
const RX_PARTICIPIO_PASE = '(?:deriv|escal|transfer|remit|reenvi|envi|pas|notific|comunic|report|registr|ingres|asign|elev|levant|inici|gestion|consult|solicit|coordin|agend|program|avis|deleg|tom)(?:ad|id)[oa]s?|abiert[oa]s?';
const RX_CASO = '(?:consulta|consultas|caso|solicitud|solicitudes|reclamo|requerimiento|tramite|ticket|gestion|derivacion|pregunta)';
const RX_RE_PASIVA = new RegExp('\\b(?:fue|fueron|ha sido|han sido|quedo|quedaron)\\s+(?:ya\\s+)?(?:' + RX_PARTICIPIO_PASE + ')\\b');
const RX_RE_CASO_PARTICIPIO = new RegExp('\\b' + RX_CASO + '\\b(?:\\s+[a-z]+){0,3}?\\s+(?:' + RX_PARTICIPIO_PASE + '|en curso|en proceso|en tramite|en revision)\\b');
const RX_RE_PENDIENTE = /\bpendientes? de (?:confirmacion|respuesta|revision|aprobacion|autorizacion|verificacion|validacion|confirmar|responder|revisar)\b/;
// (h) Un TERCERO HUMANO con algo DEL CLIENTE («El técnico pasa por tu casa», «Un asesor gestiona tu caso», «Ventas se pone en contacto contigo», «Queda a cargo del encargado darte respuesta»):
//     una persona que hará algo por este cliente es una gestión, con «te/le» o sin él.
const RX_AGENTE_HUMANO = '(?:recepcion(?:ista)?|equipo|tecnic[oa]s?|asesor(?:a|es|as)?|encargad[oa]s?|vendedor(?:a|es|as)?|jef[ea]s?|supervisor(?:a|es|as)?|gerente|personal|alguien|persona|gente|deposito|administracion|duen[oa]s?|companer[oa]s?|colegas?|ventas|area)';
// «Equipo» es también el APARATO que se vende («el precio es del equipo», «corresponde al equipo», «precio del equipo»): en esas formas no es una persona del comercio (prueba real del 21/12/2026:
// «Tu pedido es … (el precio es del equipo; el envío se suma aparte…)» pasaba con recepción como una gestión). «El equipo de recepción te escribe» sigue siendo alguien.
const RX_RE_EQUIPO_APARATO = /\b(?:(?:precios?|valor|costo|garantia|peso|medidas?)\s+(?:es\s+|son\s+)?(?:del|de este|de ese)\s+equipo|(?:corresponden?|es|son)\s+(?:del|al)\s+equipo)\b(?!\s+de\s+(?:recepcion|ventas|atencion))/g;
// Con su medida o su tipo detrás, el que se RECOMIENDA es el aparato: «Te recomiendo un equipo de 12.000 BTU» pasaba con recepción como «te atiende un equipo» (139 de 820 respuestas reales del 28/12/2026). Solo con esos verbos, y solo si
// la oración ENTERA habla de capacidad (lista cerrada de palabras): con una entrega, una visita, un plazo, una persona o cualquier palabra de más decide lo de siempre.
const RX_RE_EQUIPO_RECOMENDADO = /(\b(?:te|le|les) (?:recomiendo|recomendamos|sugiero|sugerimos|conviene|corresponde|sirve) (?:un|el) )equipo(?= (?:(?:de )?\d[\d.,]*\s*(?:btu|fg|frigorias)\b|(?:inverter|on ?\/ ?off|split|convencional|justo|adecuado|ideal|exacto)\b))/gi;
// Una despedida o cortesía de quien escribe, la oración entera («Cuando quieras retomar, aquí estaré para ayudarte a elegir tu equipo.»): ese equipo también es el aparato, y nadie más hará algo (29/12/2026).
const RX_RE_CORTESIA_CON_EQUIPO = /^(\s*(?:(?:cuando|si) (?:quieras|quiera|gustes|guste|lo necesites|lo necesite)(?: retomar(?:lo)?)?,? )?aqui (?:estoy|estare|estamos|estaremos) para ayudar(?:te|le|los|las) a (?:elegir|escoger) (?:tu|su|el) )equipo(?=\s*[.!]*\s*$)/i;
const RX_PALABRAS_DE_CAPACIDAD = new Set(('a al con de del desde e el en entre es esa ese eso esta este hasta la las le les lo los mas muy o para por que se sobre su te tu tus u un una uno unos y asi cual como corresponde conviene cubre recomiendo recomendamos sirve sugiero sugerimos entra medida tiene equipo equipos aire aires '
  + 'acondicionado split inverter on off onoff convencional btu fg frigoria frigorias m m2 mts metros cuadrados x capacidad potencia tramo rango opcion tamano superficie espacio espacios ambiente ambientes cuarto cuartos dormitorio dormitorios living livings sala salas oficina oficinas local locales comercial comerciales '
  + 'adecuada adecuado exacto amplia amplias amplio amplios bien chica chicas chico chicos correcta correcto grande grandes ideal justo mediana medianas mediano medianos minimo pensada pensado pequena pequenas pequeno pequenos recomendada recomendado intermedia').split(' '));
const RX_RE_HACIA_EL_CLIENTE = /\b(?:contigo|con usted|con vos|darte|darle|escribirte|escribirle|llamarte|llamarle|contactarte|contactarle|avisarte|avisarle|responderte|responderle|tu (?:caso|consulta|casa|domicilio|pedido|solicitud|nombre|numero|reclamo|pregunta)|su (?:caso|consulta|domicilio|solicitud|reclamo|pregunta))\b/;
// (i) Un verbo de APOYO con un caso («Hago la consulta al depósito», «Hacemos el seguimiento…», «Abro una solicitud»), y el contacto que sigue («Seguimos en contacto», «Te mantenemos al tanto»).
const RX_RE_APOYO_Y_CASO = /\b(?:hago|hacemos|realizo|realizamos|tramito|tramitamos|elevo|elevamos|levanto|levantamos|abro|abrimos|genero|generamos|inicio|iniciamos|registro|registramos|paso|pasamos)\s+(?:(?:la|el|una|un|tu|su)\s+)?(?:consulta|seguimiento|gestion|solicitud|reclamo|tramite|averiguacion|ticket|derivacion|revision|verificacion)\b|\b(?:seguimos|quedamos|mantenemos|mantengo|estamos) (?:en contacto|al tanto|comunicados)\b|\bal tanto\b/;
// (j) Una 1.ª persona de ACCIÓN atada a un MOMENTO («Mañana coordinamos la entrega», «Hoy mismo coordinamos la instalación»), sin clítico: el presente con un plazo es un futuro.
const RX_RE_MOMENTO = /\b(?:manana|pasado manana|hoy|esta tarde|esta noche|esta semana|el (?:lunes|martes|miercoles|jueves|viernes|sabado|domingo)|en el dia|mas rato|al rato)\b/;
const RX_RE_RAIZ_DE_ACCION = /^(?:consult|averigu|verific|revis|chec|chequ|pregunt|gestion|coordin|avis|comunic|deriv|transfier|transfer|llam|escrib|contact|notific|fij|investig|indag|valid|evalu|habl|entreg|instal|envi|llev|pas|program|agend|confirm|resolv|despach|mand|reserv|separ|respond|contest|visit)/;
// (k) OTRO IDIOMA: una oración que no está en castellano no se puede juzgar con estas reglas; se quita, y si trae una intención o un plazo es una gestión.
const RX_RE_INGLES = /\b(?:i'm|i am|i'll|i will|we'll|we will|you're|you'll|i've|we're|you|your|the|with|from|and|will|person|thanks|thank)\b/g;
const RX_RE_INGLES_GESTION = /\b(?:i'll|we'll|will|check|get back|later|tomorrow|soon|confirm|let you know|reach out|call|contact)\b/;
const RX_RE_PORTUGUES = /\b(?:eu|voce|você|vou|vamos|estoque|amanhã|amanha|não|obrigad[oa]|depois|verificar|retorno)\b|[ãõ]/;
const RX_RE_PORTUGUES_FUERTE = /\b(?:eu|você|voce|estoque)\b|[ãõ]/;
const RX_RE_PORTUGUES_GESTION = /\b(?:vou|confirmo|aviso|amanhã|amanha|depois|verificar|retorno|te aviso)\b/;
// Palabras del idioma que abren una oración con mayúscula y no son un nombre (interjecciones y cortesías).
const RX_NO_NOMBRE_IDIOMA = new Set(['claro', 'listo', 'perfecto', 'entendido', 'gracias', 'genial', 'excelente', 'dale', 'bueno', 'vale', 'okey', 'hola', 'buenas', 'buenos', 'disculpa', 'disculpe', 'perdon', 'tranquilo', 'tranquila', 'super', 'muy', 'mira', 'mire', 'ojo', 'nota', 'importante', 'recuerda', 'recuerde', 'precio', 'precios', 'total', 'envio', 'retiro', 'horario', 'direccion', 'pago', 'garantia', 'stock', 'modelo', 'modelos']);
function rxEsNombre(w, lista) { return /^[A-Z][a-z]{2,}$/.test(w) && !lista.has(w.toLowerCase()) && !RX_NO_NOMBRE_IDIOMA.has(w.toLowerCase()); }
// Las formas del tercer ataque (19/12/2026), antes que las demás: otro idioma, pasivas y participios de un caso, un tercero humano con algo del cliente, un verbo de apoyo con un caso,
// una 1.ª persona de acción atada a un momento, y las firmas e identidades sin «soy». '' si ninguna aplica (deciden las reglas de siempre).
function rxClaseTercerAtaque(o, p, n, lista) {
  const bajo = p.toLowerCase();
  // Otro idioma: dos palabras funcionales del inglés (o una contracción), o una marca fuerte del portugués.
  const ingles = new Set((bajo.match(RX_RE_INGLES) || []));
  const contraccion = /\b(?:i'm|i'll|we'll|you're|you'll|i've|we're)\b/.test(bajo);
  if (ingles.size >= 2 || contraccion) return RX_RE_INGLES_GESTION.test(bajo) ? 'gestion' : 'quita';
  const crudoBajo = String(o).toLowerCase();
  if (RX_RE_PORTUGUES_FUERTE.test(crudoBajo) && (crudoBajo.match(new RegExp(RX_RE_PORTUGUES.source, 'g')) || []).length >= 2) return RX_RE_PORTUGUES_GESTION.test(crudoBajo) ? 'gestion' : 'quita';
  // Gestión por su forma.
  if (RX_RE_PASIVA.test(n) || RX_RE_CASO_PARTICIPIO.test(n) || RX_RE_PENDIENTE.test(n) || RX_RE_APOYO_Y_CASO.test(n)) return 'gestion';
  // Un gerundio de averiguar o de pasar el caso CON alguien («Consultando con el depósito…», «Averiguando el stock con el encargado») y un subjuntivo de otro que lo hará («… para que lo revisen»).
  // Sin nadie, el gerundio describe lo que hace este mismo turno («Revisando su pedido.», texto del código para el carrito) y no es una gestión.
  if (/\b(?:consult|averigu|verific|revis|chequ|pregunt|gestion|coordin|deriv|escal)(?:ando|iendo)\b/.test(n) && (RX_RE_CON_ALGUIEN.test(n) || new RegExp('\\b' + RX_AGENTE_HUMANO + '\\b').test(n)) || /\bpara que (?:(?:lo|la|los|las|te|le|les|se lo|se la|te lo|te la)\s+)?(?:consult|averigu|verific|revis|chequ|gestion|coordin|confirm|llam|escrib|contact|avis|respond)[a-z]*(?:en|an)\b/.test(n)) return 'gestion';
  const agente = new RegExp('\\b' + RX_AGENTE_HUMANO + '\\b').test(n.replace(RX_RE_EQUIPO_APARATO, ' '));
  if (agente && RX_RE_FUTURO_INFO.test(String(o).toLowerCase())) return 'gestion';   // «Ustedes tendrán respuesta del encargado»: el futuro de una persona que responde
  if (agente && RX_RE_HACIA_EL_CLIENTE.test(n) || /\bya (?:te|le|les) ayudan\b/.test(n)) return 'gestion';   // «ya te ayudan»: otros lo harán, aunque no diga quién
  if (RX_RE_MOMENTO.test(n) && !/[¿?]/.test(String(o))) {   // una PREGUNTA con un momento («¿Qué tal si te envío… hoy mismo?») la quitan las redes de preguntas, no esta
    if (agente) return 'gestion';
    const w = n.split(' ');
    for (let i = 0; i < w.length; i++) {
      if (!RX_RE_RAIZ_DE_ACCION.test(w[i]) || /(?:ando|iendo|ado|ido|ada|ida)s?$/.test(w[i])) continue;
      if (/(?:amos|emos|imos)$/.test(w[i])) return 'gestion';
      if (/o$/.test(w[i]) && !/^(?:el|la|los|las|un|una|tu|su|mi|del|al|de|este|ese|cada)$/.test(w[i - 1] || '')) return 'gestion';
    }
  }
  for (const m of p.matchAll(RX_RE_REMITE_A_NOMBRE)) if (rxEsNombre(m[1], lista)) return 'gestion';
  const ca = RX_RE_CLITICO_Y_AGENTE.exec(n);
  if (ca) return /^salud/.test(ca[1]) ? 'quita' : 'gestion';
  // Firmas e identidades sin «soy».
  for (const m of p.matchAll(RX_RE_FIRMA_MARCADA)) if (rxEsNombre(m[1], lista)) return 'quita';
  if (/^\s*(?:atte|atentamente|cordialmente|firma|firmado|saludos|un saludo|un abrazo)\s*[.,:!]?\s*$/i.test(p)) return 'quita';   // la marca sola: el nombre viene en la oración siguiente
  const cierre = RX_RE_CIERRE_CON_NOMBRE.exec(p.trim());
  if (cierre && rxEsNombre(cierre[1], lista) && cierre[0].split(/\s+/).length <= 5) return 'quita';
  if (RX_RE_RAYA_FIRMA.test(String(o))) return 'quita';
  const deArea = new RegExp('\\b([A-Z][a-z]{2,})\\s+de\\s+' + RX_AREA + '\\b', 'g');
  for (const m of p.matchAll(deArea)) if (rxEsNombre(m[1], lista) && !new RegExp('^' + RX_AREA + '$').test(m[1].toLowerCase())) return 'quita';
  return '';
}
// La clase de una oración: 'gestion' (se quita y pasa con recepción), 'quita' (se quita) o '' (informa: se queda).
function rxClaseDeOracion(o, palabras) {
  const lista = new Set(Array.isArray(palabras) ? palabras : []);
  const crudo = rxSinDisfraz(o).replace(RX_RE_EMOJI, ' ').toLowerCase().replace(RX_RE_ATRAS, ' ');
  const base = rxPliegue(o);
  const p = base.toLowerCase().replace(/m²/g, 'm2').split(/[^a-z0-9ñ]+/).every((w) => w === '' || /^\d+$/.test(w) || RX_PALABRAS_DE_CAPACIDAD.has(w)) ? base.replace(RX_RE_EQUIPO_RECOMENDADO, '$1aparato') : base.replace(RX_RE_CORTESIA_CON_EQUIPO, '$1aparato');
  const n = p.toLowerCase().replace(/[^a-z0-9ñ\s]/g, ' ').replace(/\s+/g, ' ').trim();
  if (n === '') return '';
  const clase3 = rxClaseTercerAtaque(o, p, n, lista);
  if (clase3 !== '') return clase3;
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
  // Un punto de abreviatura («Atte.», «Sr.», «Dra.») no cierra la oración; un artículo con mayúscula a mitad de línea tras una palabra sin puntuación («Marta Los dos aires…») sí la abre.
  for (const a of String(linea).split(/(?<!\b(?:[Aa]v|[Aa]tte|[Ss]r|[Ss]ra|[Ss]rta|[Dd]r|[Dd]ra|[Ll]ic|[Ii]ng)[.])(?<=[.!?…])\s+|(?<=\p{Extended_Pictographic}\uFE0F?)\s+(?=[A-ZÁÉÍÓÚÑ¡¿])|(?<=[\p{Ll}\p{N}])\s+(?=(?:El|La|Los|Las|Un|Una|Unos|Unas|Ambos|Ambas)\s+\p{Ll})/u)) {
    const k = a.indexOf(':');
    if (k > 0 && k < a.length - 1 && a.slice(0, k).trim().split(/\s+/).length <= 4 && !/\d$/.test(a.slice(0, k))) out.push(a.slice(0, k + 1), a.slice(k + 1).trimStart()); else out.push(a);
  }
  return out;
}
// ¿Alguna oración es una gestión? (el turno pasa con recepción)
// Una línea que empieza en minúscula continúa la oración de la anterior («Soy Lucía\nde la tienda.», «El encargado revisa el stock\ny responde hoy»): se evalúan juntas.
function rxLineasUnidas(texto) {
  return String(texto === undefined || texto === null ? '' : texto).split('\n').reduce((acc, l) => {
    if (acc.length > 0 && acc[acc.length - 1].trim() !== '' && /^\s*[a-zñáéíóú]/.test(l)) acc[acc.length - 1] += ' ' + l.trim(); else acc.push(l);
    return acc;
  }, []);
}
function rxPrometeGestion(texto, palabras) { return rxLineasUnidas(texto).some((l) => rxPartes(l).some((o) => rxClaseDeOracion(o, palabras) === 'gestion')); }
// El texto con SOLO lo que informa ('' si no queda nada con letras).
function rxSoloInforma(texto, palabras) {
  // Una línea que empieza en minúscula continúa la oración de la anterior («Soy Lucía\nde la tienda.»): se evalúan juntas, para que no quede un resto suelto sin sentido.
  const unidas = rxLineasUnidas(texto);
  const lineas = unidas.map((l) => {
    const partes = rxPartes(l);
    const clases = partes.map((o) => rxClaseDeOracion(o, palabras));
    // Una entrada que anuncia lo que sigue («Sobre lo que pediste:») no queda sola si lo que anunciaba se quitó: o sale entera o no sale (sin restos sin sentido). Al final de la línea, lo decide la línea siguiente (abajo).
    const quedan = partes.filter((o, k) => clases[k] === '' && !(/:\s*$/.test(o) && k < partes.length - 1 && clases[k + 1] !== ''));
    if (quedan.length === partes.length) return l;
    const r = quedan.join(' ').replace(/^[\s,;:—–-]+/, '').trimEnd();
    return /[a-z0-9]/i.test(rxPliegue(r)) ? r.replace(/^((?:[\p{Extended_Pictographic}\uFE0F\u200D]|\s)*)(\p{Ll})/u, (x, a, b) => b.toUpperCase()) : '';
  });
  // Una línea que anuncia («… lo siguiente:») y cuya continuación se quitó entera, tampoco queda.
  for (let k = 0; k < lineas.length; k++) {
    if (!/:\s*$/.test(lineas[k])) continue;
    let sig = k + 1;
    while (sig < lineas.length && unidas[sig].trim() === '') sig++;
    if (sig >= lineas.length || lineas[sig] === '') lineas[k] = rxSinAnuncioColgado(lineas[k]);
  }
  const t = lineas.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return /[a-z0-9]/i.test(rxPliegue(t)) ? t : '';
}
// Sin el SALUDO PEGADO al comienzo de la primera oración («Hola, en este momento no contamos con cocinas: …»): el pulido común quita ENTERA una primera oración que empieza saludando
// (cuenta como saludo solo), y con ella lo que informaba (Haiku real ×3, CB-50, 19/12/2026). Se quita solo el saludo; lo que sigue queda, con mayúscula.
// Si lo que sigue al saludo es una ACCIÓN afirmada («Hola, quedó apartado a tu nombre»), el saludo se queda: el pulido común quita la oración entera, como en main (revisión del #1376, pedido en curso).
function rxSinSaludoPegado(texto) {
  const s = String(texto === undefined || texto === null ? '' : texto);
  const m = /^\s*[¡!]?\s*(?:hola|buen[oa]s?(?:\s+(?:d[ií]as|tardes|noches))?)\s*,\s*/iu.exec(s);
  if (m && RX_RE_ACCION.test(rxPliegue(s.slice(m[0].length).split(/[.!?\n]/)[0]).toLowerCase().replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim())) return s;
  return s.replace(/^(\s*[¡!]?\s*)(?:hola|buen[oa]s?(?:\s+(?:d[ií]as|tardes|noches))?)\s*,\s*(?=(?:\S+\s+){2,}\S)(\p{L})/iu, (x, a, b) => a + b.toUpperCase());
}
// Sin el ANUNCIO COLGADO del final («… Y para cerrar, ¿cómo prefieres recibirlo:»): si un texto termina en «:», lo que anunciaba se quitó o se recortó; esa última oración se va (o sale entera o no sale).
function rxSinAnuncioColgado(texto) {
  let t = String(texto === undefined || texto === null ? '' : texto).trimEnd();
  for (let i = 0; i < 5 && /:$/.test(t); i++) {
    const lineas = t.split('\n');
    const partes = rxPartes(lineas[lineas.length - 1]);
    partes.pop();
    lineas[lineas.length - 1] = partes.join(' ').trimEnd();
    t = lineas.join('\n').trimEnd();
  }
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

// MÉTODO DEL TEXTO LIBRE (orden de Andres, 19/12/2026: «Cambiamos a Haiku porque es mejor para responder a los clientes»; dato `textoLibreParaTodos`): el texto de Haiku sale ENTERO y el código hace SOLO la lista cerrada de 5 reglas,
// cada una con su fuente (guion de la comercial (19/12/2026) §0.4 y §5, o CLAUDE.md); ver `texto-libre-del-modelo.js`. Aquí viven las piezas de la regla 4 (negar ser una IA) y de la regla 3 (precios).
// ¿El texto afirma ser una persona, un humano o no ser una IA? Son las formas de `RX_RE_IDENTIDAD` que dicen QUIÉN es el asistente (sin la primera alternativa, que por sí sola toma por identidad cualquier «soy», «yo» o «estoy»), más «soy / estoy + persona, humano, real, de carne y hueso».
const RX_RE_IDENTIDAD_DURA = (() => {
  const pre = String.raw`\b(?:soy|yo|estoy)\b|`;
  if (RX_RE_IDENTIDAD.source.indexOf(pre) !== 0) throw new Error('rxNiegaSerIA: cambió RX_RE_IDENTIDAD');
  return new RegExp(RX_RE_IDENTIDAD.source.slice(pre.length) + String.raw`|\b(?:soy|yo soy|estoy hablando con)\s+(?:\p{L}+\s+){0,2}?(?:persona|humano|humana|de carne y hueso|real)\b`, 'u');
})();
function rxNiegaSerIA(texto) {
  const plegar = (x) => rxPliegue(x).toLowerCase().replace(/[^a-z0-9ñ\s]/g, ' ').replace(/\s+/g, ' ').trim();
  const todas = rxLineasUnidas(texto).reduce((acc, l) => acc.concat(rxPartes(l)), []);
  return todas.some((o) => { const n = plegar(o); return RX_RE_IDENTIDAD_DURA.test(n) && !(RX_RE_ASISTENTE.test(n) && !/\b(?:equipo|persona|personal|humano|vendedor|encargad|asesor)/.test(n)); });
}
// Todo importe escrito del texto, con su posición, su moneda y sus centavos (`mtCentavos`): «Bs N», «N Bs», «ARS N», «$ N», «N pesos», y los extremos de un rango («N a M Bs», «Bs N a M.», el punto final cierra la oración)
// o de una lista con barras («N / M / K ARS»), que comparten la moneda. Un importe dentro de una lista lleva `lista: true`: no se puede atar con seguridad a una pieza y no se corrige, pero SÍ se valida contra el catálogo.
function rxImportesDelTexto(texto) {
  const t = String(texto === undefined || texto === null ? '' : texto);
  const montos = [];
  for (const [re, moneda] of [[new RegExp(RX_RE_BS.source, 'gi'), 'BOB'], [new RegExp(RX_RE_ARS.source, 'gi'), 'ARS']]) {
    let m;
    while ((m = re.exec(t)) !== null) montos.push({ i: m.index, fin: m.index + m[0].replace(/\.$/, '').length, c: mtCentavos(m[1] || m[2]), moneda: moneda });   // el punto final de «N Bs.» cierra la oración: no es del importe
  }
  // En un rango o una lista («N a M Bs», «Bs N a M», «N / M / K ARS») los extremos sin moneda también son importes de esa moneda.
  const NUM = String.raw`(\d[\d.,]{0,14}\d|\d)`;
  const SEP = String.raw`\s*(?:a|y|hasta|-|–|\/)\s*`;
  const RESTO = '(?:' + SEP + NUM + ')+';
  const listas = [];
  for (const [re, ini] of [[new RegExp(String.raw`(?<![\d.,])` + NUM + RESTO + String.raw`\s*\b(bs|bob|ars)\b`, 'gi'), 'pre'], [new RegExp(String.raw`\b(bs|bob|ars)\.?\s*` + NUM + RESTO + String.raw`(?!\d|[.,]\d)`, 'gi'), 'pos']]) {
    let r;
    while ((r = re.exec(t)) !== null) {
      const moneda = /^ars$/i.test(ini === 'pre' ? r[r.length - 1] : r[1]) ? 'ARS' : 'BOB';
      const cuerpo = ini === 'pre' ? r[0].slice(0, r[0].length - r[r.length - 1].length) : r[0].slice(r[1].length);
      const base = ini === 'pre' ? r.index : r.index + r[1].length;
      const nums = [];
      const reN = new RegExp(NUM, 'g');
      let n;
      while ((n = reN.exec(cuerpo)) !== null) nums.push({ i: base + n.index, fin: base + n.index + n[0].length, c: mtCentavos(n[0]), moneda: moneda, rango: true });
      if (r[0].indexOf('/') >= 0) listas.push({ i: r.index, fin: r.index + r[0].length });
      for (const x of ini === 'pre' ? nums.slice(0, -1) : nums.slice(1)) montos.push(x);   // el extremo junto a la moneda ya lo trae la lectura simple de arriba
    }
  }
  for (const mo of montos) if (listas.some((l) => mo.i >= l.i && mo.fin <= l.fin)) mo.lista = true;
  montos.sort((a, b) => a.i - b.i);
  return montos.filter((mo, k) => k === 0 || mo.i !== montos[k - 1].i || mo.moneda !== montos[k - 1].moneda);
}
// Cada importe (Bs, ARS o $) atado a la pieza que nombra (la lógica de `rxPreciosCruzados`) que contradice el precio vivo de ESA pieza se cambia por el precio del catálogo (`monto(centavos, moneda)`).
// Solo se corrige cuando la atribución es inequívoca Y el importe no es el precio de NINGUNA pieza en esa moneda (`precios` = { BOB: [centavos…], ARS: [centavos…] }): un precio vivo de cualquier pieza no se toca (una pieza nombrada de forma abreviada, «el Samsung 32», no se encuentra por su nombre completo y la más cercana sería otra).
// Un importe que no se puede atar con seguridad se deja como está (lo juzga el llamador: si no es un precio del catálogo, el texto no sale).
function rxCorregirPrecios(texto, piezas, monto, precios) {
  const t = String(texto === undefined || texto === null ? '' : texto);
  const lista = (Array.isArray(piezas) ? piezas : []).filter((v) => v && typeof v.nombre === 'string' && v.nombre.trim() !== '').sort((a, b) => b.nombre.length - a.nombre.length);
  const bajo = t.toLowerCase();
  const montos = rxImportesDelTexto(t);
  const cambios = [];
  let desde = 0;
  for (const mo of montos) {
    let mejor = null;
    for (const v of lista) {
      const k = bajo.lastIndexOf(v.nombre.toLowerCase(), mo.i);
      if (k >= desde && k + v.nombre.length <= mo.i && (mejor === null || k > mejor.k || (k === mejor.k && v.nombre.length > mejor.v.nombre.length))) mejor = { k: k, v: v };
    }
    desde = mo.fin;
    if (mejor === null || mo.c === null || mo.lista === true) continue;   // un importe de una lista no se ata a una pieza
    const precio = mejor.v.precios !== null && typeof mejor.v.precios === 'object' ? mejor.v.precios[mo.moneda] : undefined;
    // El importe se atribuye a la pieza NOMBRADA EN LA MISMA ORACIÓN y se corrige aunque sea el precio de otra pieza (el precio de un televisor dicho con el importe de otro modelo). Si el nombre quedó en una oración anterior (nombre abreviado, otro tema), un importe que es el de alguna pieza no se toca.
    const mismaOracion = !/[!?\n;]|\.(?=\s|$)/.test(t.slice(mejor.k + mejor.v.nombre.length, mo.i));
    const esDeAlguna = precios && Array.isArray(precios[mo.moneda]) && precios[mo.moneda].indexOf(mo.c) >= 0;
    if (Number.isSafeInteger(precio) && precio > 0 && precio !== mo.c && (mismaOracion || !esDeAlguna)) cambios.push({ i: mo.i, fin: mo.fin, nuevo: monto(precio, mo.moneda) });
  }
  let salida = t;
  for (const x of cambios.reverse()) salida = salida.slice(0, x.i) + x.nuevo + salida.slice(x.fin);
  return salida;
}
// RANGO CON UN PRECIO DE OTRA FAMILIA (conversación real del 20/12/2026: «Televisores Alfa (43", 50", 55" y 85"): … con control remoto Alfa (Bs X a Bs Y según tamaño)»). Los dos extremos eran precios
// vivos y la regla de pertenencia los dejaba pasar, pero X era el precio del control remoto, no el del televisor más barato. Un RANGO de importes de la misma moneda («Bs X a Bs Y», «de Bs X a Y», «X a Y Bs»,
// «desde Bs X hasta Bs Y», «Bs X - Bs Y», «entre Bs X y Bs Y») da el precio de UNA familia: sus extremos tienen que ser precios de dos piezas de la MISMA familia (misma categoría y misma primera palabra
// del nombre: «Televisor…», «Aire acondicionado…», «Control remoto…»). Un precio que comparten varias piezas vale por cualquiera. Un extremo que no es precio de ninguna pieza no se juzga aquí (lo juzga el llamador).
// `piezas`: [{ nombre, area, moneda, precioCentavos }]; `norm`: el normalizador del comercio.
function rxRangoDeOtraFamilia(texto, piezas, norm) {
  const t = String(texto === undefined || texto === null ? '' : texto);
  const lista = (Array.isArray(piezas) ? piezas : []).filter((v) => v && typeof v.nombre === 'string' && Number.isSafeInteger(v.precioCentavos));
  const familias = (c, m) => lista.filter((v) => v.moneda === m && v.precioCentavos === c).map((v) => norm(String(v.area || '')) + '|' + (norm(v.nombre).split(' ').find((w) => /\p{L}/u.test(w)) || ''));
  const x = rxImportesDelTexto(t).filter((mo) => mo.lista !== true && mo.c !== null);
  for (let k = 0; k + 1 < x.length; k++) {
    const a = x[k], b = x[k + 1], entre = t.slice(a.fin, b.i);
    if (a.moneda !== b.moneda || !(/^[^\S\n]*(?:a|al|hasta|-|–)[^\S\n]*$/i.test(entre) || (/^[^\S\n]*y[^\S\n]*$/i.test(entre) && /\bentre[^\S\n]*$/i.test(t.slice(0, a.i))))) continue;
    const fa = familias(a.c, a.moneda), fb = familias(b.c, b.moneda);
    if (fa.length > 0 && fb.length > 0 && !fa.some((f) => fb.indexOf(f) >= 0)) return true;
  }
  return false;
}
// El texto sin los rangos de otra familia (`rxRangoDeOtraFamilia`). Se tocan solo las líneas que los tienen: si el rango va entre paréntesis, se va el paréntesis («… control remoto Alfa (Bs X a Bs Y según
// tamaño).» queda «… control remoto Alfa.»); si no, la oración (`rxPartes`). La línea que queda sin nada que informe, o solo con su rótulo («• Televisores Alfa:»), se va entera. Lo demás sale tal cual. '' si no queda nada.
function rxSinRangosDeOtraFamilia(texto, piezas, norm) {
  const t = String(texto === undefined || texto === null ? '' : texto);
  const malo = (o) => rxRangoDeOtraFamilia(o, piezas, norm);
  if (!malo(t)) return t;
  const lineas = t.split('\n').map((l) => {
    if (!malo(l)) return l;
    const s = l.replace(/[^\S\n]*\([^()\n]*\)/g, (p) => (malo(p) ? '' : p));
    if (!malo(s)) return rxSinAnuncioColgado(s) || null;
    const partes = rxPartes(s), quedan = partes.filter((o) => !malo(o));
    return quedan.length === partes.length ? null : rxSinAnuncioColgado(quedan.join(' ')) || null;
  }).filter((l) => l !== null);
  return rxSinAnuncioColgado(lineas.join('\n').replace(/\n{3,}/g, '\n\n').trim());
}

// El formato del sistema para los importes que SON el precio de una pieza (`precios` = { BOB: [centavos…], ARS: [centavos…] }; `monto(centavos, moneda)` da «Bs N» / «ARS N»), sin tocar nada más del texto:
// «N Bs» y «Bs N» pasan a «Bs N.NNN» y el punto que cierra la oración se queda; en un rango («N a M Bs», «Bs N a M.») o una lista con barras («N / M / K ARS»), cada extremo que es un precio lleva la moneda (los ejemplos con cifras viven en las pruebas).
// El «$» solo es el peso argentino: «$ N» pasa a «ARS N» cuando `esAR` es true (mercado AR, o el texto dice ARS o pesos argentinos); en cualquier otro contexto queda como está (nunca se vuelve boliviano) y lo juzga el llamador (`rxHayDolarSuelto`).
function rxFormatearImportes(texto, precios, monto, esAR) {
  const t = String(texto === undefined || texto === null ? '' : texto).replace(/\bars?\s?\$\s*(?=\d)/gi, 'ARS ');   // «ARS$ N» y «AR$ N» son el mismo peso dicho dos veces
  const mon = (w) => (/^ars$/i.test(w) ? 'ARS' : 'BOB');
  const esPrecio = (n, m) => { const c = mtCentavos(n); return c !== null && Array.isArray(precios && precios[m]) && precios[m].indexOf(c) >= 0 ? c : null; };
  const num = String.raw`(?:\d[\d.,]{0,14}\d|\d)`;
  const sep = String.raw`\s*(?:a|y|hasta|-|–|\/)\s*`;
  const grupo = num + '(?:' + sep + num + ')*';
  // Cada número del grupo que es un precio de esa moneda pasa al formato del sistema; los separadores y los demás números se quedan.
  const dar = (g, m) => g.replace(new RegExp(num, 'g'), (n) => { const c = esPrecio(n, m); return c === null ? n : monto(c, m); });
  const despues = t.replace(new RegExp(String.raw`(?<![\d.,])(` + grupo + String.raw`)\s*\b(bs|bob|ars)\b`, 'gi'), (todo, g, w) => {
    const m = mon(w);
    const hecho = dar(g, m);
    return hecho === g ? todo : hecho;
  });
  const conMoneda = despues.replace(new RegExp(String.raw`\b(bs|bob|ars)\b\.?\s*(` + grupo + String.raw`)(?!\d|[.,]\d)`, 'gi'), (todo, w, g) => {
    const m = mon(w);
    const hecho = dar(g, m);
    return hecho === g ? todo : hecho;
  });
  // «$N ARS» quedaba «$ARS N»: el «$» pegado a «ARS N» es el mismo peso dicho dos veces y se quita (observación de la Principal, 20/12/2026). Un «$» con otra cosa no se toca.
  const sinPesoRepetido = conMoneda.replace(/\$\s*(?=ars\.?\s*\d)/gi, '');
  if (esAR !== true) return sinPesoRepetido;
  return sinPesoRepetido.replace(new RegExp(String.raw`\$\s*(` + grupo + String.raw`)(?!\d|[.,]\d)`, 'g'), (todo, g) => { const hecho = dar(g, 'ARS'); return hecho === g ? todo : hecho; });
}
// ¿Queda un «$» pegado a una cifra? Puede leerse como dólares: el texto no sale (USD está prohibido) y responde el código.
// Un «$» delante de «Bs» («$N Bs» queda «$Bs N») tampoco es claro: no sale.
function rxHayDolarSuelto(texto) { return /\$\s*(?:\d|(?:bs|bob)\b)/i.test(String(texto === undefined || texto === null ? '' : texto)); }

// Lo útil del texto del modelo ANTES del pase a recepción, en el mismo mensaje con el botón (compuerta 2 del #1371); si no cabe con holgura en el cuerpo de 1.024, sale solo el pase.
function rxConTextoUtil(util, cuerpo) {
  const u = typeof util === 'string' ? util.trim() : '';
  const tope = typeof VX_METODO_LIBRE !== 'undefined' && VX_METODO_LIBRE === true ? 1000 : 800;   // método del texto libre: el texto de Haiku entero cabe en el cuerpo de 1.024
  return u !== '' && (u.length + String(cuerpo).length + 2) <= tope ? u + '\n\n' + cuerpo : cuerpo;
}
// Lo que SÍ cabe de una respuesta larga delante del pase (28/12/2026: antes se perdía entera): renglones y oraciones completos desde el principio, nunca un trozo de renglón ni de precio. `libre`: los caracteres disponibles. Lo que queda en menos de 80 no se muestra.
// El cuerpo del pase con recepción en UN mensaje (28/12/2026): entero si cabe en 1.000 caracteres; si no, sin el dato fijo; si tampoco, lo que cabe en renglones y oraciones enteros (`rxUtilQueCabe`). Antes el cliente perdía la respuesta entera. 0 mensajes agregados.
// `trata` (opcional): ¿el párrafo contesta lo que el cliente preguntó? Si el corte lo perdía, se corta antes la lista y ese párrafo sale entero (29/12/2026: el catálogo dejaba afuera la respuesta sobre el envío).
function rxPaseQueCabe(util, pase, conUtil, conFijo, vestir, trata) {
  const larga = conFijo.length <= 1000 || conUtil === pase ? conFijo : vestir(conUtil);
  const cabe = util !== '' && (conUtil === pase || larga.length > 1024) ? rxUtilConLoPreguntado(util, 1000 - vestir(pase).length - 2, trata) : '';
  return cabe === '' ? larga : vestir(cabe + '\n\n' + pase);
}
function rxUtilConLoPreguntado(util, libre, trata) {
  const corto = rxUtilQueCabe(util, libre);
  if (typeof trata !== 'function' || corto.split(/\n{2,}/).some((b) => trata(b))) return corto;   // la respuesta ya está en lo que cabe
  const bloques = util.split(/\n{2,}/), sale = corto.split(/\n{2,}/), faltan = bloques.filter((b) => trata(b) && !sale.includes(b.trimEnd()));
  const cola = faltan.join('\n\n');
  if (faltan.length === 0 || cola.length > libre || faltan.some((b) => /:\s*$/.test(b))) return corto;
  const ini = rxUtilQueCabe(bloques.filter((b) => !faltan.includes(b)).join('\n\n'), libre - cola.length - 2);
  return ini === '' ? cola : ini + '\n\n' + cola;
}
function rxUtilQueCabe(util, libre) {
  const u = typeof util === 'string' ? util.trim() : '';
  if (u.length <= libre) return u;
  // El corte va tras un salto de línea o tras el punto final de una oración seguida de mayúscula, «¿» o «¡» («Bs. 5.170» o «aprox. 20» no son un final).
  let fin = 0;
  for (const m of u.matchAll(/\n|[.!?…](?= +[A-ZÁÉÍÓÚÑ¿¡])/g)) { const hasta = m[0] === '\n' ? m.index : m.index + 1; if (hasta <= libre) fin = hasta; }
  // Un título o un anuncio que termina en «:» sin su lista no se deja colgado.
  const lineas = u.slice(0, fin).trimEnd().split('\n');
  while (lineas.length > 0 && /(?::|^\s*)$/.test(lineas[lineas.length - 1])) lineas.pop();
  const corto = lineas.join('\n').trimEnd();
  return corto.length >= 80 ? corto : '';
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
  'deje', 'te (?:lo |la )?deje', 'guarde', 'anote', 'anotad[oa]s?', 'cargue', 'cargad[oa]s?', 'apunte', 'apuntad[oa]s?', 'reserve', 'reservad[oa]s?', 'separe', '(?<!por )separad[oa]s?', 'apartad[oa]s?', 'quedo (?:apartad|reservad|separad)\\w*', 'incorpor\\w*', 'tome nota',
  'asegure', 'marque', 'te regalo', 'quedo (?:el|la|los|las|tu|su|en)', 'quedaron (?:el|la|los|las|tu|su|en)', 'es tuy[oa]s?', 'es suy[oa]s?', 'son tuy[oa]s', 'son suy[oa]s', 'ya tienes', 'ya tiene', 'cuentas? con (?:el|la|los|las|tu|su)', 'consideralo', 'consideralo hecho', 'hecho', 'listo', 'lista para', 'resuelto',
  'a tu orden', 'a su orden', 'tu pedido', 'su pedido', 'tu carrito', 'su carrito', 'tu compra', 'su compra', 'algo mas', 'ok va', '^va (?:el|la|los|las)',
].join('|') + ')\\b');
// Se mira ORACIÓN POR ORACIÓN (Haiku real ×3, 19/12/2026): sin puntuación, «… no está incluida. La diferencia …» se leía «incluida la» y una comparación sin ninguna acción caía.
// Una oración SIN negación («no», «sin») se mira también unida al comienzo de la siguiente: «Ya quedó incluida: la instalación.» o «Ya quedó incluida. La instalación también.» siguen siendo
// una acción afirmada (revisión del #1376). «Por separado» es un adverbio, no una reserva.
function rxAfirmaAccion(texto, norm) {
  const o = String(texto === undefined || texto === null ? '' : texto).split(/[.!?¡¿;:\n()]+/).map((x) => norm(x)).filter((x) => x !== '');
  return o.some((x, i) => RX_RE_ACCION.test(x) || (i + 1 < o.length && !/\b(?:no|sin|ni)\b/.test(x) && RX_RE_ACCION.test(x + ' ' + o[i + 1])));
}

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
// ¿El texto nombra una pieza por una palabra PROPIA de su nombre («el Inverter»), que ninguna otra pieza vendible lleva? `otras`: las piezas vendibles que no coinciden.
function rxNombraPorPalabraPropia(texto, piezas, otras, norm) {
  const t = rxPalabras(texto, norm);
  const ajenas = new Set();
  for (const v of Array.isArray(otras) ? otras : []) if (v && typeof v === 'object') for (const w of rxPalabras(String(v.nombre || '') + ' ' + String(v.area || ''), norm)) ajenas.add(w);
  for (const v of Array.isArray(piezas) ? piezas : []) if (v && typeof v === 'object') for (const w of rxPalabras(v.nombre, norm)) if (t.has(w) && !ajenas.has(w)) return true;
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
    if (mejor === null || mo.c === null || mo.lista === true) continue;   // un importe de una lista no se ata a una pieza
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
  let t = ' ' + norm(String(texto === undefined || texto === null ? '' : texto)) + ' ';
  const ids = new Set((Array.isArray(coinciden) ? coinciden : []).map((v) => v && v.id));
  // De los nombres más largos a los más cortos: un nombre que es el COMIENZO de otro («… 12.000 BTU» dentro de «… 12.000 BTU Inverter») no se cuenta dentro del largo (tercer ataque, sobre-bloqueo).
  const lista = (Array.isArray(vendibles) ? vendibles : []).filter((v) => v && typeof v.nombre === 'string').map((v) => ({ v: v, n: norm(v.nombre) })).filter((x) => x.n !== '').sort((a, b) => b.n.length - a.n.length);
  for (const x of lista) {
    if (t.indexOf(' ' + x.n + ' ') < 0) continue;
    if (!ids.has(x.v.id)) return true;
    t = t.split(' ' + x.n + ' ').join('  ');
  }
  return false;
}
// ORDEN DE PRECIOS EN CÓDIGO (28/12/2026; prueba real del 26/12: anunció «de menor a mayor precio» con el más caro primero). SOLO si el texto anuncia un orden por PRECIO, y en el sentido que anuncia; si no lo anuncia, o anuncia
// los dos, no se toca. Mueve líneas ENTERAS dentro de un tramo de viñetas seguidas, cada una con UN precio y todas en la misma moneda. No toca el tramo si una viñeta trae un ordinal, una letra, «Opción», «Paso», «2 ×», un total o
// un conector que la ata a otra, si le sigue una continuación, ni un texto que se refiera a un lugar de la lista («la primera», «el segundo»). Ante la duda, queda como lo escribió el modelo.
const RX_RE_VINETA = /^\s*(?:[•▪◦*–-]\s|\p{Extended_Pictographic})/u;
const RX_RE_LUGAR_EN_LA_LISTA = /\b(?:el|la|los|las) (?:primer[oa]?|segund[oa]|tercer[oa]?|cuart[oa]|ultim[oa]|anterior|siguiente|de arriba|de abajo)s?\b|\b(?:opcion|alternativa) (?:\d|[a-e]\b|uno|dos|tres)/;
const RX_RE_PRECIO_SUBE = /\bde menor a mayor precio\b|\bprecios? (?:\w+ )?de menor a mayor\b|\bdel? (?:mas |menos )?(?:barat|economic|car)[oa]s? a(?:l| la| lo)? mas car[oa]s?\b/;
const RX_RE_PRECIO_BAJA = /\bde mayor a menor precio\b|\bprecios? (?:\w+ )?de mayor a menor\b|\bdel? mas car[oa]s? a(?:l| la| lo)? (?:mas (?:barat|economic)|menos car)[oa]s?\b/;
const RX_RE_OTRO_ORDEN = /\bde (?:menor a mayor|mayor a menor) (?:capacidad|potencia|tamano|medida|pulgada|consumo|peso|btu|frigoria|litro|marca)/;
const RX_RE_VINETA_ATADA = /^[^a-z0-9]*(?:\d+ ?unidades?\b|\d+[.):ºª°]|[a-h][.):]\s|(?:opcion|paso|alternativa|etapa|primer[oa]?|segund[oa]|tercer[oa]?|luego|despues|tambien|ademas|igual|l[oa]s? mism[oa]s?|el mismo|este|esta|ese|esa|y|o|con|incluye|mas)\b)|\b(?:el|la) (?:mism[oa]|anterior)\b|\btotal\b|\b\d+ ?[x×](?![a-z])|(?:^|\s)[x×] ?\d/;
const RX_RE_CONTINUA = /^(?:\s+\S|[(a-z])|^\W*(?:[Ii]ncluye|[Tt]rae|[Vv]iene|[Tt]iene|[Cc]uenta|[Ee]st[ea]|[Ee]s[ea]|[Ss]u|[Cc]on|[Aa]demas|[Tt]ambien|[Ee]l mismo|[Ll]a misma)\b/;
function rxListaPorPrecio(texto) {
  const t = String(texto === undefined || texto === null ? '' : texto);
  const llano = rxPliegue(t).toLowerCase();
  const sube = RX_RE_PRECIO_SUBE.test(llano), baja = RX_RE_PRECIO_BAJA.test(llano);
  if (sube === baja || RX_RE_OTRO_ORDEN.test(llano) || RX_RE_LUGAR_EN_LA_LISTA.test(llano)) return t;
  const lineas = t.split('\n');
  let tramo = [];
  const cerrar = (sigue, pegada) => {
    const firme = tramo.length > 1 && tramo.every((e) => e.moneda !== '' && e.moneda === tramo[0].moneda) && !(sigue !== '' && (pegada && !/^\s*¿|:\s*$/.test(sigue) || RX_RE_CONTINUA.test(rxPliegue(sigue))));
    if (firme) {
      const orden = tramo.slice().sort((a, b) => (sube ? a.c - b.c : b.c - a.c) || a.i - b.i);
      tramo.forEach((e, k) => { lineas[e.i] = orden[k].linea; });
    }
    tramo = [];
  };
  let previa = '';
  lineas.slice().forEach((l, i) => {
    if (l.trim() !== '') {
      const m = RX_RE_VINETA.test(l) ? rxImportesDelTexto(l) : null;
      if (m === null || m.length === 0 && /:\s*$/.test(l)) cerrar(l, previa.trim() !== '');   // un título o una oración separa tramos
      else {
        const uno = m.length === 1 && m[0].lista !== true && !RX_RE_VINETA_ATADA.test(rxPliegue(l).toLowerCase()) ? m[0] : null;
        tramo.push({ i: i, linea: l, c: uno === null ? 0 : uno.c, moneda: uno === null ? '' : uno.moneda });   // una viñeta sin precio propio deja el tramo entero como está
      }
    }
    previa = l;
  });
  cerrar('', false);
  return lineas.join('\n');
}
