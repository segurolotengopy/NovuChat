// CORE · TEXTO · NEGACIÓN IMPLÍCITA DE SER UNA IA Y PREGUNTA POR LA IDENTIDAD (prefijo `ct`, 02/12/2026; pieza 2 de la migración de los flujos de venta a las piezas comunes). Funciones PURAS para incluir byte a byte en un nodo Code de n8n (JS): sin importaciones ni globales de Node, sin retorno de nivel superior.
// Complementa la red `NIEGA_IA_NORMALIZADO` (`niega-ia-normalizado.js`, prohibición 4 de CLAUDE.md: NUNCA negar ser una IA), que no cubre dos formas implícitas: presentarse con un NOMBRE PROPIO («soy Carla, de ventas», «me llamo Carla») y decir que «le atiende un asesor / una persona / nuestra encargada».
// Y trae la pregunta del cliente por la identidad («¿eres un bot?»), con tú y usted, errores de tipeo y sin tildes, para que la conteste un texto fijo que SÍ dice que es una IA.
// Nada de lo que incluyen otros flujos cambia: esta pieza es NUEVA y solo la incluye quien la pide en su `construir.mjs`. Sin textos ni nombres de un cliente: la marca del comercio y las palabras que NO son un nombre de persona entran por parámetro (dato del tenant).
//   ctNiegaIaImplicitaExpresion(marca)             la expresión (sobre texto NORMALIZADO: minúsculas, sin tildes) para «soy <nombre> del equipo / de ventas / de <marca>» y «le atiende un asesor / una persona…»
//   ctNiegaConNombre(texto, palabrasNoNombre)      el texto SIN normalizar presenta o firma con un nombre de persona (lista de palabras que no son un nombre, ya plegadas)
//   ctPideIdentidad(texto, norm)                   alguna ORACIÓN del texto pregunta por la identidad; `norm` es el normalizador del flujo (minúsculas, sin tildes, solo letras y cifras)
// Todo con su prueba negada en `admin/pruebas/core/texto-niega-ia-implicita.test.ts`.
function ctNiegaIaImplicitaExpresion(marca) {
  const m = String(marca === undefined || marca === null ? '' : marca);
  if (!/^[a-z0-9]{2,40}$/.test(m)) throw new Error('ctNiegaIaImplicitaExpresion: la marca debe venir normalizada (minúsculas, sin tildes ni espacios)');
  return new RegExp(String.raw`\b(?:le|lo|la|te) (?:atiende|esta atendiendo|escribe|responde|contesta) (?:un |una |nuestra |nuestro |el |la )?(?:asesor\w*|persona\w*|encargad[oa]s?|ejecutiv\w*|vendedor\w*|agente|operador\w*)\b(?! en (?:la )?tienda)|\bsoy (?!el |la |un |una |su |tu |asistente\b|del\b|de\b|parte\b)[a-z]{2,20} (?:del equipo|de ventas|de atencion|de ${m}|de la tienda|de servicio|de la marca|su asesor\w*|su encargad[oa])\b|\b(?:le|te) (?:saluda|escribe|habla) (?!el asistente|un asistente|nuestra |nuestro |el equipo)[a-z]{2,20}(?: [a-z]{2,20})?,? (?:del equipo|de ventas|de atencion|de ${m})\b`);
}
// Presentarse con un NOMBRE PROPIO, mirado en el texto SIN normalizar (mayúscula inicial): «Soy Carla.», «Hola, soy Carla 😊», «Le saluda Carla», «Le atiende Carla.», «Me llamo Carla».
// «Soy el asistente…» / «la asistente» no caen; «Me llamó la atención…» tampoco (la tilde de «llamó» y la minúscula de «la»).
// Una función con reglas simples:
//   - «soy <Nombre>» (también «soy la encargada Carla», «Soy CARLA») y «Habla <Nombre>» al comienzo de una oración → negación;
//   - «le/te atiende|saluda|habla|escribe <Nombre>» → negación, SALVO que siga «en la tienda / en la sucursal» (describe a quien atiende en la tienda);
//   - «Aquí <Nombre>» y las despedidas («Saludos», «Un saludo», «Atentamente», «Atte.», «Cordialmente», «Con gusto») + <Nombre> → negación SOLO si el nombre cierra la oración y no le sigue otra palabra con mayúscula;
//   - «me llamo» / «mi nombre es» + cualquier palabra (sin exigir mayúscula) que no sea «el/la asistente».
// <Nombre> = una palabra con mayúscula inicial (o toda en mayúsculas) que NO está en `palabrasNoNombre` (artículos, la marca, cargos, ciudades y zonas de las tiendas).
// RIESGO RESIDUAL declarado: un nombre de persona que coincide con una palabra de esa lista, o una firma sin despedida ni «soy» («— Carla»), no se detecta.
function ctNiegaConNombre(texto, palabrasNoNombre) {
  if (!Array.isArray(palabrasNoNombre)) throw new Error('ctNiegaConNombre: faltan las palabras que no son un nombre (lista)');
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
      if (palabrasNoNombre.indexOf(plegar(m[1])) >= 0) continue;
      const despues = t.slice(m.index + m[0].length);
      if (modo === 'siempre') return true;
      if (modo === 'sin_tienda') { if (/^\s+en\s+(?:la\s+|nuestra\s+)?(?:tienda|sucursal)\b/i.test(despues)) continue; return true; }
      if (/^\s+\p{Lu}/u.test(despues)) continue;
      if (/^(?:\s*(?:[.!?…\-–—)]|$)|\s+aqu[ií](?![\p{L}])|,\s*\p{Ll})/u.test(despues)) return true;
    }
  }
  return /(?:^|[\s¡¿,.;:!(])[Mm](?:e llamo|i nombre es)\s+(?!(?:el|la)\s+asistente|asistente)\p{L}{2,20}/u.test(t);
}

// «¿Eres / es usted un bot?»: tú y usted, errores de tipeo frecuentes («erez», «eris»), sin tildes (el texto llega normalizado). Lo contesta el texto fijo que SÍ dice que es una IA.
function ctPideIdentidad(texto, norm) {
  if (typeof norm !== 'function') throw new Error('ctPideIdentidad: falta el normalizador del flujo');
  // Cada ORACIÓN por separado (cortando el texto SIN normalizar por ? . ! ¡ ¿ y saltos): «¿Eres una IA? jaja» o «¿es un bot? porque responde rápido» se reconocen; «¿es una persona de La Paz quien teje?» no.
  return String(texto === undefined || texto === null ? '' : texto).split(/[?.!¡¿\n]+/).some((o) => ctPideIdentidadOracion(norm(o)));
}
function ctPideIdentidadOracion(n) {
  const t = String(n || '');
  if (t === '') return false;
  const QUE = '(?:bot|bots|robot|robots|ia|i a|inteligencia artificial|maquina|programa|computadora|chatbot|chat bot|chatgpt|chat gpt|gpt|gemini|asistente virtual|persona|humano|humana)';
  // La pregunta TERMINA en lo que se pregunta (el texto normalizado ya no trae «?»), o sigue con una alternativa corta («… o una persona», «… de verdad»):
  // «¿es una persona de La Paz quien teje?», «¿es un programa de descuentos?» o «¿quién me atiende en la tienda?» NO son preguntas por la identidad (revisión del PR #1020).
  const FIN = '(?:\\s+(?:o|u)\\s+(?:un |una )?[a-z ]{1,30}|\\s+(?:de verdad|real|verdad|cierto|no))?\\s*$';
  return new RegExp('\\b(?:eres|eris|erez|eress|sos|es|seras|sera)\\s+(?:usted\\s+)?(?:un |una )?' + QUE + FIN).test(t)
    || new RegExp('\\b(?:eres|eris|erez|sos|es usted|seras)\\s+(?:real|de verdad|automatic\\w*)' + FIN).test(t)
    || new RegExp('\\b(?:hablo|hablamos|estoy hablando|hablando|chateo|chateando|estoy chateando|converso|conversando|estoy conversando|escribo|estoy escribiendo)\\s+con\\s+(?:un |una |alguien )?' + QUE + FIN).test(t)
    || new RegExp('\\b(?:me|nos)\\s+(?:atiende|esta atendiendo|responde|contesta|escribe)\\s+(?:un |una |alguien )?' + QUE + FIN).test(t)
    || new RegExp('\\besto\\s+(?:lo|le|me|nos)?\\s*(?:contesta|responde|escribe|atiende)\\s+(?:un |una )?' + QUE + FIN).test(t)
    || new RegExp('(?:\\bpersona real|\\bes (?:un )?bot|\\bquien (?:eres|es usted|me atiende|me responde|me contesta|me escribe)|\\bcon quien (?:hablo|estoy hablando|chateo|estoy chateando)|\\b(?:respuesta|mensaje|chat|contestador)\\w* automatic\\w*|\\bhay (?:alguien|una persona|un humano) (?:ahi|real))' + FIN).test(t)
    || /^\s*(?:esto |este chat |usted )?es automatic\w*\s*$/.test(t);
}
