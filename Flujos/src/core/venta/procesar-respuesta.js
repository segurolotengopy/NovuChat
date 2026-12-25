// Separa las marcas [ENVIAR_QR] / [PEDIDO_CONFIRMADO] / [ENVIAR_CATALOGO] y
// APLICA POR CÓDIGO las prohibiciones 3 y 4 de CLAUDE.md.
//
// Por qué acá y no solo en el prompt: un modelo puede omitir una frase del
// system message (por temperatura, por truncado o por un reintento). Las dos
// prohibiciones no pueden depender de la buena voluntad del LLM, así que este
// nodo es la última compuerta antes de que cualquier texto salga a WhatsApp.
// Todos los caminos de salida al cliente pasan por acá.

const entradas = $('Normalizar entrada').all();

// Frases que, si aparecen sin la palabra "simulad…", harían pasar el cobro por real.
const AFIRMA_COBRO = /((pago|cobro|transferencia|dep[oó]sito|abono)\s+(\S+\s+){0,3}(verificad|confirmad|recibid|acreditad|procesad|aprobad|realizad|efectuad|exitos)|ya\s+(recibimos|se\s+acredit|te\s+cobr|se\s+cobr)|(pago|cobro)\s+(\S+\s+){0,2}(real|de\s+verdad))/i;
// «Recibimos tu pago» y las demás formas que AFIRMAN un pago ya hecho y que
// AFIRMA_COBRO no cubre (prohibición 3 de CLAUDE.md). Va APARTE y no dentro de
// AFIRMA_COBRO porque ese regex es letra por letra el de Platinum (una prueba lo
// exige) y este módulo no puede tocarlo. Con `u` y límites `(?<![\p{L}])` /
// `(?![\p{L}])` porque `\b` no ve las vocales con tilde. Vocabulario contrastado con
// `CB_PROHIBIDAS` de Venta mínima, pero restringido a un sustantivo de pago: «confirmamos
// tu pedido» o «un local acreditado» no son afirmaciones de pago.
// NO entran, a propósito:
//   - los futuros y el subjuntivo («cuando recibamos tu pago te confirmamos», «te aviso
//     cuando recibamos tu comprobante») ni «recibimos tu comprobante» (no es un pago);
//   - lo precedido por «si» o «no» («Si ya pagaste, envíame el comprobante», «Aún no
//     recibimos tu pago», «No acreditamos nada hasta que el negocio lo vea»);
//   - «Recibimos el pago por QR o en efectivo» (medios que se aceptan, no un pago hecho);
//   - las preguntas («¿Ya pagaste?»): ver `trocearPago`.
const P_ART = String.raw`(?:tu|su|el|la|un)`;
const P_PAGO = String.raw`(?:pago|dep[oó]sito|transferencia|abono)s?`;
const P_NOUN = String.raw`(?:pago|dep[oó]sito|transferencia|abono|dinero|plata)s?`;
const P_PART = String.raw`(?:recibid|acreditad|confirmad|registrad|verificad|aprobad|completad|realizad|pagad|exitos)[oa]s?`;
const P_ADV = String.raw`(?:\p{L}+mente\s+)?`;
const P_MEDIOS = String.raw`(?!\s+(?:por|en|mediante|con|v[ií]a)\s+(?:\p{L}+\s+){0,3}o\s+(?:en|por|con|mediante|v[ií]a)(?![\p{L}]))`;
const P_VERBO = String.raw`(?:recibimos|hemos\s+recibido|he\s+recibido|recib[ií]|registramos|registré|confirmamos|confirmé|verificamos|verifiqué|acreditamos|acredité|aprobamos|(?:ya\s+)?tenemos)`;
// Futuros y subjuntivo que NO afirman: «una vez recibido tu pago», «cuando hayamos recibido…».
const P_FUT = String.raw`(?<!(?:una\s+vez|apenas|tras|luego\s+de|despu[eé]s\s+de|cuando\s+(?:hayamos|haya|hayan|est[eé])|hayamos|haya|hayan|sea)\s+)`;
const P_LLEGO = String.raw`(?:lleg[oó]|cay[oó]|se\s+(?:reflej|registr|acredit|recibi)[oó])`;
const AFIRMA_RECIBIDO = new RegExp(
  String.raw`(?<![\p{L}])(?<!(?<![\p{L}])no\s(?:(?:ya|nos|se|hemos|he)\s){0,3})(?:`
  + [
    // recibimos / registramos / confirmamos / tenemos [correctamente] [ya] tu pago
    `${P_VERBO}\\s+${P_ADV}(?:ya\\s+)?(?:(?:tu|su|la|un)\\s+${P_PAGO}(?![\\p{L}])|el\\s+${P_PAGO}(?![\\p{L}])${P_MEDIOS})`,
    // «recibido tu pago» en cualquier posición («Listo, recibido tu pago.»), salvo futuros
    `${P_FUT}recibid[oa]\\s+(?:ya\\s+)?${P_ART}\\s+${P_PAGO}(?![\\p{L}])`,
    // recibimos los 80 Bs
    String.raw`(?:recibimos|hemos\s+recibido|he\s+recibido|recib[ií])\s+(?:ya\s+)?(?:los\s+|las\s+)?\d[\d.,]*\s*(?:bs|bolivianos|usd|d[oó]lares)(?![\p{L}])`,
    // quedó acreditado tu pago
    `(?:qued[oó]|est[aá]|fue)\\s+${P_PART}\\s+${P_ART}\\s+${P_PAGO}(?![\\p{L}])`,
    // tu pago llegó / se reflejó / fue recibido / quedó registrado
    `${P_ART}\\s+${P_NOUN}\\s+(?:ya\\s+)?(?:nos\\s+)?(?:${P_LLEGO}|se\\s+confirm[oó]|(?:fue|est[aá]|qued[oó])\\s+${P_PART})(?![\\p{L}])`,
    // ya nos llegó / ya cayó tu pago
    `(?:ya\\s+)?(?:nos\\s+)?${P_LLEGO}\\s+(?:ya\\s+)?${P_ART}\\s+${P_NOUN}(?![\\p{L}])`,
    // pago registrado / completado / recibido (el participio de «pago recibido|acreditado|
    // verificado…» ya lo cubre AFIRMA_COBRO; se repite acá para que no dependa de él)
    `${P_PAGO}\\s+(?:ya\\s+)?${P_PART}(?![\\p{L}])`,
    // acreditado / se acreditó / acreditamos / acreditaron, sin más; no entran los futuros ni el adjetivo («una tienda acreditada», «estamos acreditados por ASFI»)
    `${P_FUT}(?<!(?:local|tienda|negocio|empresa|comercio|somos|estamos)\\s)acredit(?:amos|aron|ad[oa]s?|[oó])(?![\\p{L}])`,
    String.raw`ya\s+pagaste(?![\p{L}])`,
    `gracias\\s+por\\s+${P_ART}\\s+${P_PAGO}(?![\\p{L}])`,
    String.raw`(?:ya\s+)?(?:est[aá]|qued[oó])\s+pagad[oa]s?(?![\p{L}])`,
  ].join('|') + ')', 'iu');
// «Pagado ✅» al empezar la oración.
const AFIRMA_PAGADO_SUELTO = /^[^\p{L}\p{N}]*pagad[oa]s?(?![\p{L}])/iu;
// Condicional POSPUESTO tras una cláusula principal en primera persona o futuro
// («Despachamos tu pedido si recibimos tu pago.», «Te aviso si tu pago llegó.»): se juzga
// solo la cabeza. No vale tras coma, dos puntos ni «que» («Te confirmo que si recibimos
// tu pago» es un «sí»): ahí el «si» afirma.
const CABEZA_PRINCIPAL = /^[^,;:]*?(?<![\p{L}])(?:despachamos|despacho|te\s+(?:aviso|avisamos|confirmo|confirmamos|escribe|escribo|escribimos|mando|mandamos|env[ií]o|enviamos|llamo|llamamos|contacto)|\p{L}{3,}(?:ar[eé]|er[eé]|ir[eé]|[aei]r[aá]n?|[aei]remos))(?![\p{L}])[^,;:]*$/iu;
const sinCondicionalPospuesto = (s) => {
  const k = s.toLowerCase().lastIndexOf(' si ');
  if (k < 0) return s;
  // La cola sin su puntuación final (a mano: una expresión `+$` sería cuadrática con 50 000 espacios).
  let cola = s.slice(k + 4).trimEnd();
  while (cola.length > 0 && '.!?…'.includes(cola[cola.length - 1])) cola = cola.slice(0, -1).trimEnd();
  if (/[,;:.!?]/.test(cola)) return s;
  const cabeza = s.slice(0, k);
  if (cabeza.length > 500) return s;
  return CABEZA_PRINCIPAL.test(cabeza) && !/(?:^|[^\p{L}])(?:que|no)\s*$/iu.test(cabeza) ? cabeza : s;
};
// «Si …, <principal>»: la cláusula condicional («Si ya pagaste,») no afirma nada y se quita
// antes de juzgar; lo que sigue a la coma SÍ se juzga. Un «si» sin coma después («Si
// recibimos tu pago.», «Claro, si ya nos llegó tu pago.») no es condicional con principal.
const CONDICIONAL_SI = /(^|[,;:]\s*)[¡"'*]*(?:(?:y|pero|solo|s[oó]lo|o)\s+)?si\s[^,;:]+,\s*(?=\S)/giu;
// Oraciones: por puntuación final y ANTES de cualquier «¿», para que una afirmación
// pegada a una pregunta («Recibimos tu pago, ¿algo más?») se juzgue sola.
const trocearPago = (t) => t.split(/(?<=[.!?…])\s+|,? ?(?=¿)/u);
// Se juzga por tramos de 4000 caracteres (con solape) para que un texto enorme no cueste
// tiempo cuadrático ni se recorte sin juzgar: lo que excede se juzga igual, tramo a tramo.
const juzgarPorTramos = (t, f) => {
  if (t.length <= 4000) return f(t);
  for (let i = 0; i < t.length; i += 3800) if (f(t.slice(i, i + 4000))) return true;
  return false;
};
// ¿Esta oración afirma un pago? (se juzga sin marcas de formato y con los espacios
// normalizados). La pregunta no afirma.
const afirmaPagoOracion = (o) => {
  const s = o.replace(/[*_~]/g, '').replace(/[^\S\n]+/g, ' ');
  const sinSi = sinCondicionalPospuesto(s.replace(CONDICIONAL_SI, '$1'));
  return AFIRMA_COBRO.test(s)
    || (!/\?\s*$/.test(s.trim()) && (AFIRMA_PAGADO_SUELTO.test(sinSi) || juzgarPorTramos(sinSi, (w) => AFIRMA_RECIBIDO.test(w))));
};
// ¿Algún tramo del texto afirma un pago? Criterio de siempre (AFIRMA_COBRO sobre el
// texto entero) más el de oración por oración, línea por línea y también con los saltos
// de línea como espacio («Recibimos\ntu pago.», «Pago\nrecibido»).
const afirmaPago = (t) => {
  const s = t.replace(/[*_~]/g, '').replace(/[^\S\n]+/g, ' ');
  return AFIRMA_COBRO.test(s)
    || s.split('\n').some((l) => trocearPago(l).some(afirmaPagoOracion))
    || trocearPago(s.replace(/ ?\n ?/g, ' ')).some(afirmaPagoOracion);
};
// Primera letra en mayúscula (para cuando se quita la primera mitad de una línea).
const mayus = (t) => t.replace(/^([\s"'«*_–—-]*)(\p{Ll})/u, (m, a, b) => a + b.toUpperCase());
const DICE_SIMULADO = /(simulad|simulacr|demostraci[oó]n|\bdemo\b|no\s+cobra)/i;
// Negaciones de ser IA (prohibición 4).
const NIEGA_IA = /(no\s+soy\s+(un[ao]?\s+)?(bot|robot|m[aá]quina|programa|inteligencia\s+artificial|\bia\b|asistente\s+virtual|autom[aá]tic[ao])|soy\s+(un[ao]?\s+)?(persona|humano|humana|ser\s+humano)|habl(as|[aá]s|a)\s+con\s+(un[ao]?\s+)?(persona|humano|humana))/i;

const out = [];

for (let i = 0; i < $input.all().length; i++) {
  const item = $input.all()[i];
  // Emparejamiento por índice: nunca .first(), que le pondría el teléfono del
  // primer mensaje a todos los items si llegaran dos a la vez.
  const ent = (entradas[i] ?? entradas[entradas.length - 1]).json;

  // EL MODELO FALLO (Gemini devuelve 500/503 en picos; el agente sigue con
  // `onError: continueRegularOutput` y entrega `error` en vez de `output`).
  // Se distingue de una respuesta vacia: no se despide, no se pide catalogo, no
  // se manda QR ni se confirma un pedido. Lo unico que se ofrece es pasar con
  // una persona (politica del 21/09/2026): texto fijo + boton, en UN mensaje.
  const fallo = item.json.error !== undefined
    || (item.json.output === undefined && item.json.text === undefined);
  const bruto = fallo ? '' : String(item.json.output ?? item.json.text ?? '').trim();
  let enviarQr = /\[ENVIAR_QR\]/i.test(bruto);
  let pedidoConfirmado = /\[PEDIDO_CONFIRMADO\]/i.test(bruto);
  // VENTA APAGADA POR DATO (B3a, 29/11/2026; diseño de la dueña del core). Un negocio que NO vende por chat (CEAMI: un jardín infantil) lo dice con
  // el dato `ventaApagada: true` de «Config base»; por defecto es falso y el Demo B no cambia. El prompt no es una barrera: con el dato encendido,
  // [ENVIAR_QR], [REENVIAR_QR] y [PEDIDO_CONFIRMADO] se QUITAN y se IGNORAN (no sale QR, ni confirmación, ni `textoPagoSimulado` por el camino del
  // agente); el cobro de demostración, si lo hay, va solo por el código del menú. Y la promesa que acompañaba a la marca («te envío el QR») pasa por
  // el filtro de promesas sin respaldo de más abajo: se quita, y si no queda nada, se pasa con una persona (aviso + botón).
  const ventaApagada = ent.ventaApagada === true || String(ent.ventaApagada ?? '').trim().toLowerCase() === 'true';
  const marcaDeVentaIgnorada = ventaApagada && (enviarQr || pedidoConfirmado || /\[REENVIAR_QR\]/i.test(bruto));
  if (ventaApagada) { enviarQr = false; pedidoConfirmado = false; }
  // MENÚ INTERACTIVO POR DATOS (CEAMI, 29/11/2026): con el dato `menu`, el cobro de demostración lo lleva el código («Menú por código») y
  // una confirmación de pago SIMULADO solo cabe con un QR de demostración PENDIENTE (`cobroPendiente === 'si'`). Sin él la marca se ignora:
  // no sale `textoPagoSimulado` («Pago verificado (SIMULADO…)») ni el aviso del pedido. Sin `menu` nada cambia (el Demo B queda igual).
  const sinQrDeDemo = pedidoConfirmado && ent.menu !== undefined && ent.menu !== null && String(ent.menu).trim() !== ''
    && String(ent.cobroPendiente || '') !== 'si';
  if (sinQrDeDemo) pedidoConfirmado = false;
  // [TRANSFERIR]: el modelo pide pasar con una persona del negocio. La marca la
  // convierte el codigo en aviso al dueno (una vez por telefono y ventana de
  // 24 h) y en un boton para escribirle directo, dentro del mismo mensaje.
  let pideTransferir = /\[TRANSFERIR\]/i.test(bruto);
  const numeroDuenoLimpio = String(ent.numeroDueno ?? '').replace(/\D/g, '');
  // [ENVIAR_CATALOGO]: el agente pide derivar al catalogo web propio. La marca
  // se obedece SIEMPRE, aunque la configuracion diga que esta apagado: quien
  // decide es el servidor (`enlaceCatalogo` contesta 409 «catalogo web
  // apagado») y el flujo arma el texto honesto con esa respuesta. Un limite
  // que se aplica en dos lugares distintos termina aplicandose mal en uno.
  const pedirCatalogo = /\[ENVIAR_CATALOGO\]/i.test(bruto);
  // [REENVIAR_QR]: el cliente dice que el QR no le llego. Existe porque sin
  // ella el modelo INVENTA (Platinum, 20/09/2026: «el sistema automatico de
  // pagos por QR no esta disponible», que era mentira). Solo vale si hay un QR
  // pendiente de verdad; si no lo hay, la marca se ignora y el turno sigue.
  let reenviarQr = !ventaApagada && /\[REENVIAR_QR\]/i.test(bruto)
    && String(ent.cobroPendiente || '') === 'si';

  // Quita las marcas conocidas y cualquier otra marca en corchetes que el
  // modelo se haya inventado, para que el cliente nunca las vea.
  let texto = bruto
    .replace(/\[ENVIAR_QR\]/gi, '')
    .replace(/\[PEDIDO_CONFIRMADO\]/gi, '')
    .replace(/\[ENVIAR_CATALOGO\]/gi, '')
    .replace(/\[REENVIAR_QR\]/gi, '')
    .replace(/\[TRANSFERIR\]/gi, '')
    .replace(/\[[A-ZÁÉÍÓÚÑ_ ]{3,30}\]/g, '')
    .trim();

  const avisos = [];
  if (fallo) avisos.push('fallo_modelo');
  if (sinQrDeDemo) avisos.push('confirmacion_sin_qr_de_demo');
  if (marcaDeVentaIgnorada) avisos.push('venta_apagada');
  // Sin numero del dueno no hay a quien transferir ni boton que dar: la marca
  // se ignora, se deja constancia y el texto no promete nada (filtro PROMESA).
  let transferir = pideTransferir && numeroDuenoLimpio !== '';
  if (pideTransferir && !transferir) avisos.push('transferencia_sin_numero');

  // --- CANDADO DE EXISTENCIAS: RED SECUNDARIA (24/11/2026) --------------------
  // El Demo B ofrecio una gaseosa con existencias 0. `Config del negocio` ya saca lo agotado del catalogo del prompt (`agotadosNombres`,
  // texto JSON con los nombres que el servidor marco `agotado`), pero el modelo puede nombrar uno igual. Si en el mismo turno sale
  // [ENVIAR_QR] o [PEDIDO_CONFIRMADO] y el texto NOMBRA un item agotado, no sale el QR ni se confirma el pedido: se pasa con una persona
  // (politica del 21/09: aviso + boton). Es una red SECUNDARIA y por TEXTO: el cobro por chat sigue tomando el total del texto del modelo
  // (`Preparar QR de cobro`), no de una lista de items; ese hueco de fondo esta anotado en docs/arquitectura/ y no se resuelve aca.
  // Comparacion por PALABRAS, normalizada: sin tildes ni mayusculas ni signos. Dos palabras son la misma si comparten alguna variante de
  // numero (tal cual, sin «s», sin «es», «-ces» -> «z»): «leches»/«leche», «nueces»/«nuez», «gaseosas»/«gaseosa». El nombre del item se busca
  // como secuencia contigua de palabras, completo o sin lo que va entre parentesis; una palabra corta («Té») se compara entera, nunca como
  // pedazo de otra. Un agotado que coincide DENTRO de un nombre disponible mas largo presente en el texto («Coca» agotada y «Coca Zero»
  // disponible) no cuenta. Lo contrario es el lado seguro y se deja asi: «la gaseosa no hay; te cobro el jugo [ENVIAR_QR]» tambien se bloquea.
  let agotadosNombres = [];
  try { agotadosNombres = JSON.parse(String(ent.agotadosNombres || '[]')); } catch (e) { agotadosNombres = []; }
  let disponiblesNombres = [];
  try { disponiblesNombres = JSON.parse(String(ent.disponiblesNombres || '[]')); } catch (e) { disponiblesNombres = []; }
  const palabrasDe = (t) => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9ñ]+/).filter((w) => w !== '');
  const variantes = (w) => {
    const v = new Set([w]);
    if (w.length > 2 && /s$/.test(w)) v.add(w.slice(0, -1));
    if (w.length > 3 && /es$/.test(w)) v.add(w.slice(0, -2));
    if (w.length > 4 && /ces$/.test(w)) v.add(w.slice(0, -3) + 'z');
    return v;
  };
  const mismaPalabra = (a, b) => { const va = variantes(a); for (const x of variantes(b)) if (va.has(x)) return true; return false; };
  const formasDe = (n) => [palabrasDe(n), palabrasDe(String(n ?? '').replace(/\([^)]*\)/g, ' '))].filter((q) => q.length > 0);
  // Todos los tramos [desde, hasta) del texto donde aparece alguno de los nombres.
  const tramosDe = (hay, nombres) => {
    const r = [];
    for (const n of (Array.isArray(nombres) ? nombres : [])) {
      for (const q of formasDe(n)) {
        if (q.join('').length < 2) continue;
        for (let k = 0; k + q.length <= hay.length; k++) {
          if (q.every((w, m) => mismaPalabra(w, hay[k + m]))) r.push([k, k + q.length]);
        }
      }
    }
    return r;
  };
  const nombraAgotado = (t) => {
    const hay = palabrasDe(t);
    const disp = tramosDe(hay, disponiblesNombres);
    return tramosDe(hay, agotadosNombres).some(([a, b]) => !disp.some(([c, d]) => c <= a && b <= d && (d - c) > (b - a)));
  };
  if ((enviarQr || pedidoConfirmado) && !fallo && nombraAgotado(texto)) {
    enviarQr = false;
    pedidoConfirmado = false;
    pideTransferir = true;
    transferir = numeroDuenoLimpio !== '';
    avisos.push('candado_agotado');
    const quienAtiende = String(ent.nombreNegocio ?? '').trim() || 'el negocio';
    texto = transferir
      ? 'Disculpa, uno de los productos de tu pedido no está disponible por ahora, así que todavía no te envío el QR de pago. Toca el botón y escríbele directo a ' + quienAtiende + ' para revisar tu pedido.'
      : 'Disculpa, uno de los productos de tu pedido no está disponible por ahora, así que todavía no te envío el QR de pago. Dime qué prefieres cambiar y lo revisamos.';
  }

  // --- CANDADO DE MONEDA: UN PEDIDO MIXTO NO SE COBRA (27/11/2026, revision del #1136) ----------------------------------------------------------
  // Un catalogo puede tener precios en monedas distintas (cada item trae la suya). El modelo NO convierte ni suma monedas distintas (lo dice el prompt),
  // pero el prompt no es una barrera: si el turno que va a COBRAR ([ENVIAR_QR] o [PEDIDO_CONFIRMADO]) cotiza dos o mas monedas en su texto, no sale
  // el QR ni la confirmacion --el total seria una suma de monedas distintas-- y se pasa con una persona (politica del 21/09: aviso + boton), con un texto
  // fijo SIN cifras. Es el hermano del candado de existencias: mismo camino de salida, mismo costo (0 mensajes al cliente: cambia un texto por otro;
  // +1 aviso al negocio solo en este caso). «Cotiza» = una cifra pegada al nombre de la moneda («350 Bs», «USD 50», «$20», «U$S 20», «USD: 20», «*USD* 20», «20 (USD)», «20 dls»; hasta 3 separadores `:*()` o espacios entre cifra y moneda): nombrar monedas sin cifra
  // («aceptamos bolivianos o dolares») no cuenta. Las cifras se acotan a 15 caracteres para que un texto enorme no cueste tiempo cuadratico.
  const MONEDAS_COTIZADAS = [
    ['BS', 'bs\\.?|\\$b|bob|bolivianos?'], ['USD', 'usd|us\\$|u\\$s|u\\$d|\\$us|\\$(?!b)|dls|us\\s?d[oó]lar(?:es)?|d[oó]lar(?:es)?|dlrs?'],
    // «peso(s)» seguido de una cifra y una unidad de medida («peso 2 kg») es un peso fisico, no la moneda.
    ['ARS', 'ars|\\$ars|pesos?(?!\\s{0,2}\\d[\\d.,]{0,14}\\s{0,2}(?:kgs?|grs?|g|lbs?|mg|ml|lts?|l|cm|mm|m)(?![\\p{L}]))'], ['EUR', 'eur|euros?|€'],
    ['BRL', 'brl|r\\$'], ['PEN', 'pen|soles?'], ['CLP', 'clp'], ['MXN', 'mxn'], ['GBP', 'gbp'], ['PYG', 'pyg'], ['UYU', 'uyu'], ['CHF', 'chf'],
  ];
  const monedasCotizadas = (t) => {
    const hay = new Set();
    for (const [codigo, palabras] of MONEDAS_COTIZADAS) {
      const re = new RegExp('(?:\\d[\\d.,]{0,14}[:*()\\s]{0,3}(?:' + palabras + ')(?![\\p{L}])|(?<![\\p{L}])(?:' + palabras + ')[:*()\\s]{0,3}\\d)', 'iu');
      if (re.test(t)) hay.add(codigo);
    }
    return hay;
  };
  if ((enviarQr || pedidoConfirmado) && !fallo && monedasCotizadas(texto).size >= 2) {
    enviarQr = false;
    pedidoConfirmado = false;
    pideTransferir = true;
    transferir = numeroDuenoLimpio !== '';
    avisos.push('candado_moneda');
    // El texto fijo NO lleva cifras: un nombre con digitos («Tienda 24/7») se reemplaza por «el negocio».
    const nombreM = String(ent.nombreNegocio ?? '').trim();
    const quienAtiendeM = nombreM !== '' && !/\d/.test(nombreM) ? nombreM : 'el negocio';
    texto = transferir
      ? 'Disculpa, tu pedido tiene productos con precios en monedas distintas, así que todavía no te envío el QR de pago. Toca el botón y escríbele directo a ' + quienAtiendeM + ' para revisar tu pedido.'
      : 'Disculpa, tu pedido tiene productos con precios en monedas distintas, así que todavía no te envío el QR de pago. Dime qué prefieres cambiar y lo revisamos.';
  }

  // --- COBRO REAL SIN IMAGEN USABLE: NO SALE NINGÚN QR (23/12/2026) ------------------------------------------------------------------------
  // `Config del negocio` deja `cobroQrUrl` vacío cuando el servidor manda `cobroReal` y su imagen no pasa la lista blanca. Nunca se reemplaza
  // por el QR de demostración: el turno pasa con una persona (aviso + botón) y el texto es el de `QR no enviado`. Un solo mensaje al cliente.
  if ((enviarQr || reenviarQr) && !fallo && String(ent.cobroRealActivo || '') === 'si' && String(ent.cobroQrUrl || '').trim() === '') {
    enviarQr = false;
    reenviarQr = false;
    pedidoConfirmado = false;
    pideTransferir = true;
    transferir = numeroDuenoLimpio !== '';
    avisos.push('cobro_real_sin_qr');
    texto = transferir
      ? 'El QR de tu pedido lo coordina una persona del negocio: te paso con ella.'
      : 'La imagen del QR de tu pedido quedó sin enviarse.';
  }

  // ¿EL TEXTO VA EN EL PIE DE LA IMAGEN, O APARTE? (23/09/2026)
  //
  // Hasta hoy un turno de cobro costaba DOS mensajes: el texto con el total y,
  // detrás, la imagen del QR con un pie fijo. Son 0,0113 USD de más por cada
  // conversación que llega a pagar, en todos los clientes de venta, por decir
  // en dos mensajes lo que entra en uno («Base comercial» §1: un mensaje largo
  // y completo es más barato que dos cortos).
  //
  // Meta acepta 1.024 caracteres de pie, y `Preparar QR de cobro` agrega sus
  // líneas fijas. El tope de acá es conservador a propósito: si el desglose es
  // largo, el texto sale aparte como antes --dos mensajes-- en vez de recortar
  // el total del cliente. Nunca se trunca lo que el cliente tiene que leer.
  const TOPE_TEXTO_EN_PIE = 700;

  // --- NEGATIVA SIN RESPALDO (Andres, 08/12/2026; en venta desde el 10/12/2026) ---
  // Las consultas se responden en afirmativo y lo que no se sabe se pasa con una persona: si el texto del modelo NIEGA un servicio que ningun dato del
  // comercio respalda («no hacemos reservas», «por el momento no hay cupos»), la oracion se quita y el turno deriva (aviso al dueno + boton, el aviso
  // una vez por telefono y ventana de 24 h). Va por DATO: `negativaSinRespaldo` de «Config base» (objeto o texto JSON `{ temas: [...], respaldos: [...] }`,
  // listas de expresiones sobre texto sin tildes ni mayusculas). Sin el dato no corre y el flujo queda como estaba; con un dato invalido tampoco corre
  // y queda el aviso `negativa_dato_invalido`. La regla vieja NIEGA_SERVICIO sigue. La pieza es core/texto/negativa-sin-respaldo.js. Va ANTES de las redes de la prohibicion 3, que deciden sobre el texto final.
  if (ent.negativaSinRespaldo !== undefined && ent.negativaSinRespaldo !== null && String(ent.negativaSinRespaldo).trim() !== '') {
    let datoNeg = null;
    try {
      const crudo = typeof ent.negativaSinRespaldo === 'string' ? JSON.parse(ent.negativaSinRespaldo) : ent.negativaSinRespaldo;
      // Un patron con cuantificadores anidados («(a+)+$») es un riesgo de ReDoS: dato invalido.
      const anidado = /\((?:[^()\\]|\\.)*[+*]\)[+*{]/;
      const lista = (v) => Array.isArray(v) && v.every((x) => typeof x === 'string' && x.trim() !== '' && !anidado.test(x));
      if (crudo !== null && typeof crudo === 'object' && !Array.isArray(crudo) && lista(crudo.temas ?? []) && lista(crudo.respaldos ?? [])) {
        const unir = (v) => (v && v.length > 0 ? new RegExp(v.map((x) => '(?:' + x + ')').join('|')) : null);
        datoNeg = { temas: unir(crudo.temas), respaldos: unir(crudo.respaldos) };
      }
    } catch (e) { datoNeg = null; }
    if (datoNeg === null) avisos.push('negativa_dato_invalido');
    else if (!fallo && texto && !pedirCatalogo && numeroDuenoLimpio !== '') {
      const normNeg = (t) => String(t ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      const neg = ctNegativaSinRespaldo(texto, {
        norm: normNeg,
        oraciones: (t) => t.split(/(?<=[.!?…])\s+/).filter((o) => o.trim() !== ''),
        respaldos: datoNeg.respaldos,
        temas: datoNeg.temas,
        consulta: String(ent.userInput ?? ''),
      });
      if (neg.hay) {
        texto = neg.resto;
        transferir = true;
        avisos.push('negativa_sin_respaldo');
      }
    }
  }

  // --- Prohibición 4: el agente no niega ser una IA ---------------------
  if (NIEGA_IA.test(texto)) {
    // Si la empresa le puso nombre al asistente (consola, 15/09/2026), la
    // correccion lo dice; sin nombre, el texto de siempre. Funcion y no cadena
    // de reemplazo: un `$&` dentro del nombre no se expande.
    const quien = String(ent.nombreAsistente ?? '').trim();
    // Solo se conserva la oración COMPLETA de una lista cerrada («No soy una persona», sola o con «, soy / sino un asistente virtual / una IA / un bot»),
    // sin saltos de línea dentro. Todo lo demás se corrige. Si la frase viene negada («No\nsoy una persona», «No creas que no…») o la niega lo que sigue
    // («…, ni una IA», «…sino la encargada»), se reemplaza la línea entera de la oración: cambiar solo una parte dejaría «No sí, soy…» o la negación viva.
    const VERDAD = /^no soy (?:una persona|un humano|una humana|humano|humana|un ser humano)(?: real| de verdad)?(?:(?:[,;] ?| )(?:soy|sino) (?:un asistente virtual|una ia|un bot)(?: con inteligencia artificial)?)?[^\p{L}\p{N}?\n]*$/iu;
    const soy = 'soy ' + (quien ? quien + ', ' : '') + 'un asistente virtual con inteligencia artificial';
    const antes = texto;
    let salida = '';
    let hasta = 0;
    for (const m of antes.matchAll(new RegExp(NIEGA_IA.source, 'gi'))) {
      if (m.index < hasta) continue;
      const fin = m.index + m[0].length;
      const previo = antes.slice(0, m.index);
      const oracion = (previo.match(/[^.!?…]*$/)[0] + antes.slice(m.index).match(/^[^.!?…]*[.!?…]*[^\p{L}\p{N}.!?…¿¡\n]*/u)[0]).trim();
      if (VERDAD.test(oracion.replace(/[*_~«»"]/g, ''))) continue;
      // Si lo hallado ya empieza con «no» («no soy un bot»), un «No,» anterior es la respuesta a una pregunta y queda: solo cuenta un negador pegado.
      const negada = (/^no/i.test(m[0])
        ? /(?<![\p{L}])(?:no|tampoco|nunca|ni)[\s«»"'*_~(]*$/iu
        : /(?<![\p{L}])(?:no|tampoco|nunca|ni)[\s,;:—–\-«»"'*_~(\p{Extended_Pictographic}\uFE0F]*$/iu).exec(previo);
      const cola = antes.slice(fin).match(/^[^.!?…\n]*(?:\n[\s,;:(—–-]*(?:ni|sino)(?![\p{L}])[^.!?…\n]*)*[.!?…]*/iu)[0];
      if (negada || (/^no/i.test(m[0]) && /(?<![\p{L}])(?:ni|sino)(?![\p{L}])/iu.test(cola))) {
        const desde = negada ? negada.index : m.index;
        const ini = Math.max(hasta, desde - antes.slice(0, desde).match(/[^.!?…\n]*$/)[0].length);
        salida += antes.slice(hasta, ini) + antes.slice(ini).match(/^\s*/)[0] + soy.charAt(0).toUpperCase() + soy.slice(1) + '.';
        hasta = fin + cola.length;
      } else {
        salida += antes.slice(hasta, m.index) + 'sí, ' + soy;
        hasta = fin;
      }
    }
    texto = salida + antes.slice(hasta);
    if (texto !== antes) avisos.push('correccion_ia');
  }

  // --- VENTA APAGADA: NI CONFIRMACIÓN SIMULADA NI AFIRMACIÓN DE PAGO POR EL AGENTE (B3a) ---
  // Sin venta no hay cobro que rotular: lo que afirme un pago (o el `textoPagoSimulado` copiado del prompt viejo) se QUITA en vez de rotularse.
  // Solo con el dato encendido; sin él, este bloque no corre y la prohibición 3 de abajo queda como estaba.
  let ventaQuitada = false;
  if (ventaApagada && !fallo && texto) {
    const simuladoLiteral = String(ent.textoPagoSimulado ?? '').trim();
    if (simuladoLiteral !== '' && texto.includes(simuladoLiteral)) { texto = texto.split(simuladoLiteral).join(' ').trim(); ventaQuitada = true; }
    const lineasVenta = texto.split('\n').map((linea) => {
      const tr = trocearPago(linea);
      const dejar = tr.filter((o) => !afirmaPagoOracion(o));
      if (dejar.length < tr.length) ventaQuitada = true;
      return dejar.length < tr.length ? dejar.join(' ').trim() : linea;
    });
    texto = lineasVenta.join('\n').replace(/\n{3,}/g, '\n\n').trim();
    if (afirmaPago(texto)) { texto = ''; ventaQuitada = true; }
    if (ventaQuitada) avisos.push('venta_apagada_pago_quitado');
  }

  // --- Prohibición 3: DOS MODOS EXCLUYENTES, DOS REDES DISTINTAS --------
  //
  // Cuál rige lo decide el servidor y llega en `cobroRealActivo`
  // (`Config del negocio`). No se decide acá y no se mezclan nunca:
  //
  //   SIMULADO -> hay que DECIR que es simulado. El peligro es que un cobro de
  //               mentira parezca de verdad, así que se agrega el rótulo.
  //   REAL     -> hay que NO AFIRMAR un pago. El peligro es el contrario: el
  //               OCR de un comprobante no es una acreditación bancaria, una
  //               imagen se edita, y quien confirma que entró la plata es el
  //               negocio en su banco. Acá el rótulo sería una mentira, así que
  //               en vez de agregar se REESCRIBE la oración que afirma.
  //
  // El prompt dice las dos cosas, pero un prompt no es una barrera: se ignora
  // bajo insistencia y cambia con cada modelo. Esta es la última compuerta.
  const cobroReal = String(ent.cobroRealActivo || '') === 'si';
  if (!cobroReal) {
    // (a) Si sale el QR, el texto que lo acompaña dice que es demostración.
    if (enviarQr && !DICE_SIMULADO.test(texto)) {
      texto = (texto ? texto + '\n\n' : '') + ent.rotuloDemo;
      avisos.push('rotulo_qr');
    }
    // (b) Si se confirma el pedido, la confirmación dice "simulado".
    if (pedidoConfirmado && !DICE_SIMULADO.test(texto)) {
      texto = (texto ? texto + '\n\n' : '') + ent.textoPagoSimulado;
      avisos.push('rotulo_confirmacion');
    }
    // (c) Red de seguridad para CUALQUIER otro camino —reintento del cliente,
    //     mensaje suelto, respuesta fuera de guion— en el que el agente afirme
    //     un cobro sin decir que es simulado.
    if (afirmaPago(texto) && !DICE_SIMULADO.test(texto)) {
      texto = texto + '\n\n' + ent.rotuloDemo;
      avisos.push('rotulo_generico');
    }
  } else {
    // CON DINERO DE VERDAD: la oración que afirma un pago se reemplaza por lo
    // único cierto. La frase y el espíritu son los de los flujos de reservas
    // (`Flujos/src/comun/procesar-respuesta.js`), pero el juicio de venta es más
    // ancho (`afirmaPagoOracion`: AFIRMA_COBRO y AFIRMA_RECIBIDO, y corta antes de «¿»);
    // AFIRMA_COBRO sigue siendo el mismo que el de Platinum.
    // Se juzga sin marcas de formato: «*pago verificado*» también cuenta.
    if (afirmaPago(texto)) {
      const quienRevisa = String(ent.nombreNegocio || '').trim() || 'el negocio';
      const CORRECCION = `El comprobante lo revisa ${quienRevisa} y ellos confirman el pago.`;
      // Solo se rearma una línea si alguna de sus oraciones afirma: el resto del texto
      // (comas, espacios, listas) queda como lo escribió el modelo.
      const lineas = texto.split('\n').map((linea) => {
        const tr = trocearPago(linea);
        return tr.some(afirmaPagoOracion)
          ? tr.map((o) => (afirmaPagoOracion(o) ? CORRECCION : o)).join(' ')
          : linea;
      });
      // Una afirmación partida en dos líneas («Recibimos» / «tu pago.») no la ve
      // ninguna de las dos: se juntan de a dos y se reemplazan por la frase fija.
      for (let k = 0; k < lineas.length - 1; k++) {
        if (!afirmaPago(lineas[k]) && !afirmaPago(lineas[k + 1]) && afirmaPago(lineas[k] + '\n' + lineas[k + 1])) {
          lineas.splice(k, 2, CORRECCION);
        }
      }
      texto = lineas.join('\n').trim();
      // Si aun así algo afirma (tres líneas, o AFIRMA_COBRO a través de oraciones),
      // el bloque entero se reemplaza: nunca queda una afirmación ni se anota una
      // corrección que no cambió nada.
      if (afirmaPago(texto)) texto = CORRECCION;
      avisos.push('correccion_cobro');
    }
    // Y NADA DE «SIMULADO» CON UN COBRO REAL: el rótulo diría que un QR que sí
    // cobra no cobra, que es la otra mitad de la prohibición 3. Si el modelo lo
    // escribe igual --porque el prompt viejo se lo enseñó, o porque alarga--, la
    // palabra se quita junto con la oración que la lleva.
    if (DICE_SIMULADO.test(texto)) {
      const sinSimulacro = texto.split('\n').map((linea) => linea.split(/(?<=[.!?…])\s+/)
        .filter((o) => !DICE_SIMULADO.test(o.replace(/[*_~]/g, ''))).join(' ')).join('\n').trim();
      texto = sinSimulacro;
      avisos.push('simulado_quitado');
    }
  }

  // --- SOLO SE OFRECE LO QUE SE CUMPLE (politica de NovuChat, 21/09/2026) ---
  // Lo unico que este flujo cumple es pasar con una persona (aviso al dueno mas
  // boton, ver `Mensaje a enviar`): una promesa de consultar o de avisar despues
  // no la cumple nadie, asi que se quita la oracion. Las preguntas no prometen
  // nada y quedan.
  const PROMESA = /(consult|averigu|pregunt|verific|revis|coordin)[a-záéíóúñ]*\s+(lo\s+|eso\s+)?(con|a)\s+(recepci|la\s+cl[ií]nica|el\s+equipo|el\s+personal|(el|la)\s+(doctor|doctora|dr|dra)(?![a-záéíóúñ])|administraci|caja|alguien|una\s+persona|la\s+empresa|el\s+negocio|mis\s+compa)|(te|le)\s+(avis|escrib|llam|contact|confirm|mand|env[ií]|respond)[a-záéíóúñ]*\s+(?:por\s+(?:aqu[ií]|ac[aá]|este\s+chat|whatsapp)\s+)?(luego|despu[eé]s|m[aá]s\s+tarde|ma[ñn]ana|en\s+cuanto|apenas|pronto|en\s+un\s+rato|en\s+breve|a\s+la\s+brevedad|cuando(?![a-záéíóúñ])(?!\s+(?:me|nos)\s+(?:digas|confirmes|env[ií]es|mandes|escribas|pases)))|(te|le)\s+(avisar|escribir|llamar|contactar|confirmar|responder)([eé]|[aá]n?|emos)(?![a-záéíóúñ])|nos\s+(?:comunicar|contactar)(?:emos|[eé]|[aá]n?)\s+con(?:tigo|\s+usted)(?![a-záéíóúñ])|nos\s+pondremos\s+en\s+contacto(?![a-záéíóúñ])|ya\s+estamos\s+al\s+tanto\s+de\s+(?:tu|su)\s+(?:env[ií]o|pago|comprobante)(?![a-záéíóúñ])|(?:agendamos|reservamos|inscribimos)\s+(?:tu|su)\s+(?:visita|cita|lugar)(?![a-záéíóúñ])|voy\s+a\s+(consultar|averiguar|preguntar|avisar|escribir|llamar|contactar|confirmar)/i;
  // «Te atenderán en cuanto…» promete a una persona que nadie mandó. Con una hora en la oración es el horario del negocio y se queda.
  const PROMESA_ATENDER = /(te|le)\s+atender(?:[eé]|[aá]n?|emos)(?![a-záéíóúñ])\s+(?:por\s+(?:aqu[ií]|ac[aá]|este\s+chat|whatsapp)\s+)?(luego|despu[eé]s|m[aá]s\s+tarde|en\s+cuanto|apenas|pronto|en\s+un\s+rato|en\s+breve|a\s+la\s+brevedad)(?!\s+(?:(?:me|nos)\s+)?(?:digas|confirmes|env[ií]es|mandes|escribas|pases|puedas|quieras|vengas|visites))/i;
  const CON_HORA = /(?<![\p{L}\p{N}])(?:(?:a|de|desde|hasta|despu[eé]s\s+de)\s+las?\s+(?:\d{1,2}|(?:una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|once|doce)(?=\s*(?:[.,;!?)]|$|y\s|de\s+la\s)))(?![\p{L}])|de\s+\d{1,2}\s+a\s+\d{1,2}|\d{1,2}[:.]\d{2}|\d{1,2}\s*(?:h|hs|hrs|horas|am|pm)(?![\p{L}]))/iu;
  // El mismo troceo que el del filtro de avisos (por coma, «y», raya o punto y coma
  // ante «ya le avisé», «le informo»…): una promesa pegada a un monto no se lleva el monto.
  const oraciones = texto.replace(/\s{2,}/g, ' ').split(/(?<=[.!?…])\s+|;\s+|,\s*(?=(?:ya\s+)?(?:(?:le|les)\s+)?(?:avis|notifiqu|inform|comuniqu))|\s+y\s+(?=(?:ya\s+)?(?:(?:le|les)\s+)?(?:avis|notifiqu|inform|comuniqu))|\s+[—–-]\s+(?=(?:ya\s+)?(?:(?:le|les)\s+)?(?:avis|notifiqu|inform|comuniqu))/iu);
  // Con la VENTA APAGADA (B3a), prometer u ofrecer el QR, un cobro o un pedido es también una promesa sin respaldo: el flujo no la cumple
  // (las marcas se ignoran). Se quita la oración, también si es pregunta («¿Te envío el QR?» ofrece algo que no existe).
  const PROMETE_VENTA = /(?<![\p{L}])(?:qr|c[oó]digo\s+de\s+pago|(?:enlace|link)\s+de\s+pago|total\s+a\s+pagar|(?:te|le)\s+(?:cobro|cobramos|cobrar[eé])|pedido\s+(?:confirmado|registrado|anotado|listo)|(?:confirmo|confirmamos|tomo|anoto|registro)\s+(?:tu|su|el)\s+pedido)(?![\p{L}])/iu;
  const sinPromesas = oraciones.filter((o) => (ventaApagada && PROMETE_VENTA.test(o) ? false : (/\?\s*$/.test(o.trim()) || !(PROMESA.test(o) || (PROMESA_ATENDER.test(o) && !CON_HORA.test(o))))));
  let promesaQuitada = false;
  if (sinPromesas.length < oraciones.length) {
    promesaQuitada = true;
    texto = sinPromesas[0] === oraciones[0] ? sinPromesas.join(' ').trim() : mayus(sinPromesas.join(' ').trim());
    avisos.push('promesa_quitada');
    if (ventaApagada && oraciones.some((o) => PROMETE_VENTA.test(o))) ventaQuitada = true;
  }
  // Si con la venta apagada no quedó nada que decir, lo único que se cumple es pasar con una persona (aviso + botón, política del 21/09/2026).
  if (ventaApagada && ventaQuitada && !texto && !fallo && numeroDuenoLimpio !== '') {
    pideTransferir = true;
    transferir = true;
    avisos.push('venta_apagada_transferida');
  }

  // UNA RESPUESTA QUE ES SOLO UNA MARCA NO ESTA VACIA (politica del
  // 21/09/2026). Si el modelo escribio unicamente [ENVIAR_CATALOGO], lo que
  // quiso decir es «mira el catalogo»: el mensaje se arma igual en «Enlace del
  // catálogo» y no corresponde el aviso de fallo, que confundiria al cliente.
  if (!texto && pedirCatalogo) {
    texto = 'Te comparto nuestro catálogo para que veas todo lo que tenemos.';
    avisos.push('catalogo_sin_texto');
  }

  // «LE AVISO» / «YA LE AVISE» SOLO SI ES CIERTO (regla R4 del plan de entrega,
  // 03/10/2026). El texto al cliente sale ANTES de que el aviso al dueño se
  // intente, asi que ninguna oracion puede anunciarlo: si el aviso falla, el
  // cliente quedaria con una promesa falsa. Se quita lo que el modelo escriba en
  // ese sentido; lo unico que queda es el boton («escribele directo»).
  //   - Futuro y presente («le aviso», «le avisaré», «avisarle», «le estoy
  //     avisando», «el sistema le avisa»): se quitan SIEMPRE, con o sin
  //     transferencia, y tambien si quien escribe es el dueño. «le aviso que…» y
  //     «le aviso:» (presente) son informar, no avisar: quedan.
  //   - Pasado («ya le avisé», «se le avisó», «le notifiqué», «fue avisado»,
  //     «ya está al tanto», «le pasé tu consulta»): se quita salvo que haya una
  //     marca vigente para ESTE telefono. La marca la escribe `Marcar aviso de
  //     transferencia` solo con el id de Meta. «informé»/«comuniqué» solo cuentan
  //     si van a un destinatario o sin complemento («Ya les informé,»); «Como le
  //     informé, el envío cuesta 10 Bs.» y «Le informé el precio» quedan.
  // Con `u` y `(?<![\p{L}])` / `(?![\p{L}])` porque `\b` no ve las vocales con tilde.
  const AVISO_FUTURO = /(?<![\p{L}])(?:(?:le|les)\s+(?:(?:aviso|notifico)(?![\p{L}])(?!\s+que(?![\p{L}])|\s*:)|avisar[eé](?![\p{L}])|avisaremos(?![\p{L}])|avisamos(?![\p{L}])|notificar[eé](?![\p{L}])|estoy\s+avisando(?![\p{L}]))|avisarl[eo]s?(?![\p{L}])|el\s+sistema\s+(?:le\s+|les\s+)?(?:avisa|avisar[aá]|notifica|notificar[aá])(?![\p{L}])|^\s*(?:ahora\s+)?aviso\s+(?:a|al)(?![\p{L}])|(?:estoy|estamos)\s+avisando(?![\p{L}])(?!(?:\s*:|\s+(?:que(?![\p{L}])|con\s+tiempo|por\s+este\s+medio\s+que(?![\p{L}])))(?![^.!?…\n]{0,60}?(?:encargad|due[ñn]|emplead|personal|cocina|recepci[oó]n|vendedor|equipo|administraci[oó]n|te\s+(?:escribe|llama)|ya\s+viene)))(?!\s+(?:\p{L}+\s+){0,3}a\s+(?:todos|todas|nuestros\s+clientes|los\s+clientes)(?![\p{L}])(?!\s+(?:(?:los|las|en)\s+(?:encargad|due[ñn]|emplead|personal|cocina|recepci[oó]n|vendedor|equipo|administraci[oó]n)|y\s+(?:al|a\s+la)\s+(?:encargad|due[ñn]|emplead|personal|cocina|recepci[oó]n|vendedor|equipo|administraci[oó]n)|que\s+(?:el|la|los|las)\s+(?:encargad|due[ñn]|emplead|personal|cocina|recepci[oó]n|vendedor|equipo|administraci[oó]n))))|(?:le|les)\s+(?:paso|estoy\s+pasando)\s+(?:tu|su)\s+\p{L}+\s+(?:a|al)(?![\p{L}]))/iu;
  const AVISO_PASADO = /(?<![\p{L}])(?:(?<!como\s(?:ya\s)?)(?<!te\s)(?:le|les|lo|los)\s+(?:(?:avis[eé]|avisó|he\s+avisado|hemos\s+avisado|he\s+notificado|hemos\s+notificado|notifiqu[eé]|pas[eé]\s+(?:tu|el|su)\s+(?:mensaje|pedido|consulta|caso))(?![\p{L}])|(?:inform|comuniqu)[eé](?=\s*(?:[,.;!]|$)|\s+(?:a|al)\s+(?:la\s+|el\s+|un\s+)?(?:negocio|due[ñn][oa]|recepci[oó]n|encargad[oa])(?![\p{L}])|\s+(?:tu|su)\s+(?:pedido|consulta|caso|mensaje|solicitud)(?![\p{L}])))|(?:ya\s+)?(?<!te\s(?:lo\s|la\s)?)(?:avis|notifiqu)[eé]\s+(?:a|al)(?![\p{L}])(?!\s+(?:\d|las?\s+\d))|(?:ya\s+)?(?:avis|notifiqu)[eé]\s+a\s+las?\s+\d+(?::\d+)?\s*(?:h|hs|horas)?\s+(?:a|al)\s+(?:la\s+|el\s+)?(?:negocio|due[ñn][oa]|recepci[oó]n|encargad[oa]|equipo)(?![\p{L}])|(?:ya\s+)?(?:inform|comuniqu)[eé]\s+(?:a|al)\s+(?:la\s+|el\s+|un\s+|nuestr[oa]\s+)?(?:negocio|due[ñn][oa]|recepci[oó]n|encargad[oa]|equipo)(?![\p{L}])|(?<!como\s)(?:ya\s+)?(?<!te\s(?:lo\s|la\s)?)(?:avis|notifiqu)[eé](?=\s*(?:[.,;!…]|$)|\s*[^\p{L}\p{N}\s:?¿])|(?<!te\s(?:lo\s|la\s)?)(?:ya\s+)?(?:he|hemos)\s+(?:avisado|notificado|informado)(?![\p{L}])|acabo\s+de\s+(?:avisar|notificar)(?![\p{L}])|(?:pas|mand|envi)[eé]\s+(?:(?:tu|su)\s+[\p{L}]+\s+)?(?:a|al)\s+(?:la\s+|el\s+)?(?:due[ñn][oa]|negocio|recepci[oó]n|encargad[oa])(?![\p{L}])|escrib[ií]\s+(?:a|al)\s+(?:la\s+|el\s+)?(?:due[ñn][oa]|negocio|recepci[oó]n|encargad[oa])(?![\p{L}])|se\s+(?:le\s+|les\s+)?(?:avisó|informó|notificó)(?![\p{L}])|fue(?:ron)?\s+(?:avisad|notificad|informad)[oa]s?(?![\p{L}])|est[aá]n?\s+(?:ya\s+)?(?:avisad|notificad|informad)[oa]s?(?![\p{L}])|(?:ya\s+)?est[aá]n?\s+al\s+tanto(?![\p{L}])|el\s+sistema\s+(?:ya\s+)?(?:le\s+|les\s+)?(?:avisó|notificó)(?![\p{L}]))/iu;
  {
    // Solo se LEE (no se crea nada): sin transferencia el estado no se toca.
    let marcas = {};
    try { marcas = $getWorkflowStaticData('global').avisosTransferencia ?? {}; } catch (e) { marcas = {}; }
    const prevMarca = Number(marcas[ent.from]);
    const marcaVigente = Number.isFinite(prevMarca) && Date.now() - prevMarca < 24 * 60 * 60 * 1000
      && String(ent.from ?? '') !== numeroDuenoLimpio;
    // Linea por linea (un resumen de pedido de varias lineas conserva sus saltos) y,
    // dentro de cada linea, por oracion y antes de cualquier «¿».
    let quitado = false;
    const lineas = texto.split('\n').map((linea) => {
      const trozos = linea.replace(/\s{2,}/g, ' ').split(/(?<=[.!?…])\s+|;\s+|,?\s*(?=¿)|,\s*(?=(?:ya\s+)?(?:(?:le|les)\s+)?(?:avis|notifiqu|inform|comuniqu))|\s+y\s+(?=(?:ya\s+)?(?:(?:le|les)\s+)?(?:avis|notifiqu|inform|comuniqu))|\s+[—–-]\s+(?=(?:ya\s+)?(?:(?:le|les)\s+)?(?:avis|notifiqu|inform|comuniqu))/iu);
      const dejar = trozos.filter((o) => /\?\s*$/.test(o.trim())
        || !(AVISO_FUTURO.test(o) || (!marcaVigente && AVISO_PASADO.test(o))));
      if (dejar.length < trozos.length) quitado = true;
      if (dejar.length < trozos.length) {
        const r = dejar.join(' ').trim();
        return dejar[0] === trozos[0] ? r : mayus(r);
      }
      return linea;
    });
    if (quitado) {
      texto = lineas.join('\n').replace(/\n{3,}/g, '\n\n').trim();
      promesaQuitada = true;
      avisos.push('aviso_anunciado_quitado');
    }
  }
  // Si al quitar la promesa (de este filtro o del de arriba) no quedó texto, lo único que se cumple es pasar con una persona: aviso al negocio además
  // del botón (política del 21/09/2026). Con `enviarQr` o `reenviarQr` la imagen del QR es la respuesta y no se cambia. Va ANTES de decidir el aviso al dueño.
  if (promesaQuitada && !texto && !transferir && !fallo && !enviarQr && !reenviarQr && !pedirCatalogo && numeroDuenoLimpio !== '') {
    pideTransferir = true;
    transferir = true;
    avisos.push('promesa_quitada_transferida');
  }

  const negocio = String(ent.nombreNegocio ?? '').trim() || 'el negocio';
  // AVISO AL DUENO: UNA VEZ POR TELEFONO Y VENTANA DE 24 H (Andres, 02/10/2026).
  // Cada aviso es un mensaje que Meta cobra: un cliente que insiste en hablar
  // con una persona no manda diez avisos. El boton, en cambio, sale siempre:
  // no cuesta mas. El estado va por telefono en `$getWorkflowStaticData`. Aca
  // solo se LEE: la marca la pone `Marcar aviso de transferencia` DESPUES del
  // envio y solo si Meta devolvio un id; un aviso que fallo no cierra la ventana.
  // Dos ejecuciones simultaneas del mismo telefono pueden leer antes de que
  // ninguna marque: eso solo provoca un aviso de mas, nunca uno de menos.
  let avisarDueno = false;
  if (transferir && String(ent.from ?? '') !== numeroDuenoLimpio) {
    const VENTANA_MS = 24 * 60 * 60 * 1000;
    const sd = $getWorkflowStaticData('global');
    sd.avisosTransferencia = sd.avisosTransferencia ?? {};
    const ahora = Date.now();
    for (const k of Object.keys(sd.avisosTransferencia)) {
      if (ahora - Number(sd.avisosTransferencia[k]) >= VENTANA_MS) delete sd.avisosTransferencia[k];
    }
    const previo = Number(sd.avisosTransferencia[ent.from]);
    avisarDueno = !(Number.isFinite(previo) && ahora - previo < VENTANA_MS);
    if (!avisarDueno) avisos.push('aviso_dueno_repetido');
  }
  let respuestaVacia = false;
  let falloModelo = false;
  if (fallo) {
    // Con numero hay boton, y el texto lo dice; sin numero no se invita a tocar
    // nada que no existe.
    falloModelo = true;
    texto = numeroDuenoLimpio
      ? 'Disculpa, tuve un problema para responderte. Si prefieres, toca el botón y escríbele directo a ' + negocio + '.'
      : 'Disculpa, tuve un problema para responderte. ¿Me lo repites?';
  } else if (!texto && transferir) {
    // Una respuesta que es solo la marca no esta vacia: es «paso con una persona».
    // El texto dice solo lo que este turno cumple: si el aviso va a salir ahora,
    // NO se anuncia (todavia no se sabe si sale): solo el boton. «Ya le avisé» se
    // dice unicamente si la ventana de 24 h ya esta marcada, es decir, si un aviso
    // anterior salio con id de Meta. Y si quien escribe es el propio dueño, no
    // hay a quien avisar y solo se remite al botón.
    texto = String(ent.from ?? '') === numeroDuenoLimpio
      ? 'Para hablar con una persona de ' + negocio + ', toca el botón y escríbele directo.'
      : avisarDueno
        ? 'Para que te atienda una persona de ' + negocio + ', toca el botón y escríbele directo.'
        : 'Ya le avisé a ' + negocio + '. Si quieres hablar ahora mismo, toca el botón y escríbele directo.';
    avisos.push('transferencia_sin_texto');
  } else if (!texto) {
    texto = 'Disculpa, tuve un problema al responder. ¿Me lo repites?';
    avisos.push('respuesta_vacia');
    respuestaVacia = true;
  }

  const motivoBruto = /^AVISO_SISTEMA/.test(String(ent.userInput ?? '')) ? '' : String(ent.userInput ?? '').trim();
  const motivo = motivoBruto.length > 200 ? motivoBruto.slice(0, 200) + '…' : motivoBruto;
  // Campo PROPIO: `textoAviso` es el del pedido confirmado y no se comparte. Con
  // [PEDIDO_CONFIRMADO] y [TRANSFERIR] en el mismo turno salen dos avisos
  // distintos, cada uno con su texto (`Aviso de transferencia` lo mapea).
  const textoAvisoTransferencia = avisarDueno
    ? '🔔 NovuChat: el cliente ' + (String(ent.nombrePerfil ?? '').trim() || 'sin nombre de perfil') + ' (' + ent.from
      + ') necesita atención de una persona. Motivo: ' + (motivo || 'no indicado') + '. Escríbele a este número.'
    : '';

  // Se decide con el texto YA saneado: es el que va a viajar.
  // Con transferencia el texto sale por `Mensaje a enviar`, que es quien le
  // pone el boton: no puede viajar en el pie de la imagen.
  // PARRAFOS (Estandar 3.1): pieza comun `ctParrafos`, incluida por el manifiesto. Va al final: parte
  // por oraciones sin tocar enlaces, listas ni precios; el candado de moneda y los rotulos ya corrieron.
  texto = ctParrafos(texto);
  const textoEnElQr = enviarQr && !transferir && texto.length <= TOPE_TEXTO_EN_PIE;

  out.push({ json: {
    respuesta: texto,
    enviarQr,
    reenviarQr,
    // Con esto en true, «¿Responder ahora?» NO manda el texto: lo manda
    // «Enviar QR de cobro» en el pie de la imagen, en UN solo mensaje.
    textoEnElQr,
    pedidoConfirmado,
    // Para `Mensaje a enviar` (boton) y `¿Transferir al dueño?` (aviso).
    transferir,
    avisarDueno,
    textoAvisoTransferencia,
    falloModelo,
    respuestaVacia,
    // Con `pedirCatalogo` el texto NO sale por el camino normal: «¿Responder
    // ahora?» lo corta y el mensaje lo arma «Enlace del catálogo» con la
    // direccion adentro, para que el cliente reciba UN SOLO mensaje.
    pedirCatalogo,
    avisos,                       // queda en la ejecución para auditar el ensayo
    from: ent.from,
    nombrePerfil: ent.nombrePerfil,
    // Config arrastrada: los nodos de salida leen $json y no dependen del
    // emparejamiento de items hacia atrás, que se rompe después de un Code.
    phoneNumberId: ent.phoneNumberId,
    numeroDueno: ent.numeroDueno,
    waGraphVersion: ent.waGraphVersion,
    qrMediaId: ent.qrMediaId,
    qrUrl: ent.qrUrl,
    rotuloDemo: ent.rotuloDemo,
    captionQr: ent.captionQr,
    nombreNegocio: ent.nombreNegocio,
    // El modo de cobro y el estado del QR de este teléfono, para los nodos de
    // la rama del QR, que leen `$json` y no vuelven hacia atrás.
    cobroRealActivo: ent.cobroRealActivo,
    cobroPendiente: ent.cobroPendiente,
    cobroQrUrl: ent.cobroQrUrl,
    moneda: ent.moneda,
  }});
}

return out;
