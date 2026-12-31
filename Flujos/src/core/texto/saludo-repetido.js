// =============================================================================
// EL SALUDO Y LA PRESENTACIÓN REPETIDOS (pieza común del core, 30/12/2026)
// -----------------------------------------------------------------------------
// El código ya saluda y se presenta una vez; el modelo a veces lo repite. Aquí se quitan la FRASE ENTERA del saludo suelto («Hola 😊 …»,
// «¡Bienvenido a <negocio>!», «¡Hola de nuevo!») y la autopresentación («Soy el asistente virtual de <negocio>.»). Nunca se deja el mensaje vacío y
// el asistente NUNCA niega ser una IA: lo que se quita es solo una presentación que el mismo mensaje ya trae.
// `negocio` es el nombre del comercio (dato). La presentación del modelo se quita SOLO cuando el código pone la suya en ese mismo mensaje.
// Ninguna alternativa de `ST_SALUDO` se pisa con otra: con dos formas de leer «Hola » el costo se duplicaba con cada repetición.
// =============================================================================
const ST_SALUDO = /^\s*¡?(?:[Hh]ola|[Bb]uen(?:os)? [Dd][ií]as?|[Bb]uenas(?: [Tt]ardes| [Nn]oches)?|[Bb]ienvenid[oa]s?)(?:[\s,]+(?:[Hh]ola|[Bb]uen(?:os)? [Dd][ií]as?|[Bb]uenas(?: [Tt]ardes| [Nn]oches)?|[Bb]ienvenid[oa]s?|(?!(?:[Hh]ola|[Bb]uen(?:os)? [Dd][ií]as?|[Bb]uenas|[Bb]ienvenid[oa]s?)(?!\p{Ll}))(?!(?<=(?<!\p{L})(?<!(?<!\p{L})(?:desde|de|a) (?:(?:el|la|los|las) )?)[Bb]uenas )(?:Tardes|Noches)(?!\p{Ll}))\p{Lu}\p{Ll}+|(?:desde|de|a) (?:(?:el|la|los|las) )?(?:\p{Lu}\p{Ll}+|live)))*\s*[!.]+(?:\s*\p{Extended_Pictographic}[\u{1F3FB}-\u{1F3FF}\uFE0F]*)*\s*(?=\S)/u;
const ST_CABEZA = /^\s*(¡?)(?:[Hh]ola|[Bb]uen(?:os)? [Dd][ií]as?|[Bb]uenas(?: [Tt]ardes| [Nn]oches)?|[Bb]ienvenid[oa]s?)(?:[\s,]+\p{Lu}\p{Ll}+)*\s*,\s*([¿¡]?)(\p{L})/u;
// DOS MENSAJES SEGUIDOS (30/12/2026). La ficha «ya saludado» se guarda al TERMINAR la ejecución, así que la segunda (que empezó antes) no la ve y volvería a presentarse. `fragmentos`: los entrantes recientes que
// trajo «Consultar ráfaga»; `idsDelTurno`: los que este turno contesta; `seContestaSinSaludo(f)`: true si a ese entrante el código le responde un texto fijo que no presenta a nadie (lo decide el llamador con la misma
// función que elige esa respuesta). Si hay uno ANTERIOR que este turno no agrupó y que sí se presenta, otra ejecución lo contesta y saluda ella. Sin datos (consulta fallida, sin ráfaga), false.
function stOtroSaluda(fragmentos, idPropio, idsDelTurno, seContestaSinSaludo) {
  const lista = Array.isArray(fragmentos) ? fragmentos.filter(Boolean) : [];
  const mio = lista.find((f) => f.idMeta === idPropio);
  const ids = Array.isArray(idsDelTurno) ? idsDelTurno : [];
  return !!idPropio && !!mio && lista.some((f) => typeof f.idMeta === 'string' && f.idMeta !== '' && f.idMeta !== idPropio && !ids.includes(f.idMeta) && f.ms < mio.ms && /^(?:text|audio|image|interactive|button|order|document|video|location)$/.test(f.tipo) && !(seContestaSinSaludo && seContestaSinSaludo(f)));
}
// Un saludo pegado («Buendia») no es el nombre del cliente.
const ST_PEGADO = /^(?:(?:hola|buen|buenas?)\W+)*(buend[ií]as?|buenosd[ií]as|buenastardes|buenasnoches|wenas?|ola|holis?)\W*$/iu;
function stSinSaludoComoNombre(t, cliente) {
  const g = ST_PEGADO.exec(String(cliente || '').trim());
  if (!g) return t;
  const n = '(?<!\\p{L})(?:' + g[1].replace(/[ií]/giu, '[ií]') + ')(?!\\p{L})', re = (p) => new RegExp(p.replace('N', () => n), 'iu');
  const voc = re('(?:,|(?<=hola|gusto)) *N(?= *(?:[,.!?…]|$))'), ini = re('^(\\s*[¡¿]?)N *, *'), sobra = re('(?:tu|su) nombre.*N|^\\s*[¡¿]?N[ ,.!]*$');
  let x = '', corte = false;
  for (const s of String(t).split(/(?<=[.!?…])(?=\s)|(?=\n|¿)/)) {
    let y = s.includes('?') && /nombre/i.test(s) ? s : sobra.test(s) ? '' : s.replace(voc, '').replace(ini, '$1');
    if (y !== '') {
      if (corte && /^\s*¿\p{Lu}/u.test(y)) x = x.replace(/,(\s*)$/, '.$1');
      if ((corte || y !== s && ini.test(s)) && /(^|[.!?…]\s*)$/.test(x)) y = y.replace(/^(\s*[¡¿]?)(\p{Ll})(?=\p{Ll}*(?![\p{L}:/.@]))/u, (m, a, l) => a + l.toUpperCase());
      x += y;
    }
    corte = y !== s;
  }
  x = x.trim();
  return /\p{L}/u.test(x) && x !== String(t).trim() ? x : t;
}
function stCrear(negocio) {
  const enRe = String(negocio).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const emoji = '\\p{Extended_Pictographic}[\\u{1F3FB}-\\u{1F3FF}\\uFE0F]*';
  const saludoSuelto = new RegExp('^\\s*¡?(?:[Hh]ola(?: de nuevo)?|[Bb]ienvenid[oa]s?(?: a \\*?' + enRe + '\\*?)?)\\s*(?:[!.]+(?:\\s*' + emoji + ')*|(?:\\s*' + emoji + ')+)\\s*(?=[^\\s,])', 'u');
  const presentacion = new RegExp('(^|[.!?…]\\s+|\\n\\s*|[Hh]ola\\s*[,!.]\\s*)(?:[Yy]o )?[Ss]oy (?:el|la|tu|su) asistente virtual(?: de \\*?' + enRe + '\\*?)?(?:\\s*' + emoji + ')*\\s*(?:[.!]+|(?=\\n)|$)(?:\\s*' + emoji + ')*[ \\t]*\\n*', 'gu');
  const sinPresentacion = (cuerpo) => {
    const x = String(cuerpo).replace(presentacion, (m, a) => a.replace(/([Hh]ola)\s*,\s*$/, '$1! ')).trim();
    return x === '' ? String(cuerpo) : x;
  };
  // La frase de bienvenida con que abre el texto del modelo («¡Hola Matías, buen día!», saludos, nombres propios, «desde/de/a» + nombre propio y los emojis que la cierran), solo cuando queda algo
  // detrás. Si la frase sigue con otra cosa («Hola, ¿qué buscas?»), se quita solo el saludo y el vocativo hasta la coma, y lo demás queda entero con su mayúscula. Sin saludo, el texto queda como estaba.
  const sinSaludoDelModelo = (cuerpo) => {
    let x = String(cuerpo);
    for (let i = 0; i < 3; i++) { const y = x.replace(ST_SALUDO, '').replace(saludoSuelto, ''); if (y === x) break; x = y; }
    return x.replace(ST_CABEZA, (m, a, b, l) => (b !== '' ? b : a) + l.toUpperCase());
  };
  return { sinSaludoDelModelo: sinSaludoDelModelo, sinPresentacion: sinPresentacion };
}
