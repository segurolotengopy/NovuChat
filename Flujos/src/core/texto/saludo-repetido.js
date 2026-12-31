// =============================================================================
// EL SALUDO Y LA PRESENTACIÓN REPETIDOS (pieza común del core, 30/12/2026)
// -----------------------------------------------------------------------------
// El código ya saluda y se presenta una vez; el modelo a veces lo repite. Aquí se quitan la FRASE ENTERA del saludo suelto («Hola 😊 …»,
// «¡Bienvenido a <negocio>!», «¡Hola de nuevo!») y la autopresentación («Soy el asistente virtual de <negocio>.»). Nunca se deja el mensaje vacío y
// nunca se toca la respuesta a quien pregunta con quién habla: el asistente NUNCA niega ser una IA ni se le quita que lo diga.
// `negocio` es el nombre del comercio (dato); `clienteNorm`, el texto del cliente normalizado (sin acentos, en minúsculas).
// =============================================================================
const ST_SALUDO = /^\s*¡?(?:[Hh]ola|[Bb]uen(?:os)? [Dd][ií]as?|[Bb]uenas(?: [Tt]ardes| [Nn]oches)?|[Bb]ienvenid[oa]s?)(?:[\s,]+(?:[Hh]ola|[Bb]uen(?:os)? [Dd][ií]as?|[Bb]uenas(?: [Tt]ardes| [Nn]oches)?|[Bb]ienvenid[oa]s?|\p{Lu}\p{Ll}+|(?:desde|de|a) (?:(?:el|la|los|las) )?(?:\p{Lu}\p{Ll}+|live)))*\s*[!.]+(?:\s*\p{Extended_Pictographic}[\u{1F3FB}-\u{1F3FF}\uFE0F]*)*\s*(?=\S)/u;
const ST_CABEZA = /^\s*(¡?)(?:[Hh]ola|[Bb]uen(?:os)? [Dd][ií]as?|[Bb]uenas(?: [Tt]ardes| [Nn]oches)?|[Bb]ienvenid[oa]s?)(?:[\s,]+\p{Lu}\p{Ll}+)*\s*,\s*([¿¡]?)(\p{L})/u;
// DOS MENSAJES SEGUIDOS (30/12/2026). La ficha «ya saludado» se guarda al TERMINAR la ejecución, así que la segunda (que empezó antes) no la ve y volvería a presentarse. `fragmentos`: los entrantes recientes que
// trajo «Consultar ráfaga»; `idsDelTurno`: los que este turno contesta. Si hay uno ANTERIOR que este turno no agrupó, otra ejecución lo contesta y saluda ella. Sin datos (consulta fallida, sin ráfaga), false.
function stOtroSaluda(fragmentos, idPropio, idsDelTurno) {
  const lista = Array.isArray(fragmentos) ? fragmentos.filter(Boolean) : [];
  const mio = lista.find((f) => f.idMeta === idPropio);
  const ids = Array.isArray(idsDelTurno) ? idsDelTurno : [];
  return !!idPropio && !!mio && lista.some((f) => typeof f.idMeta === 'string' && f.idMeta !== '' && f.idMeta !== idPropio && !ids.includes(f.idMeta) && f.ms < mio.ms && /^(?:text|audio|image|interactive|button|order|document|video|location)$/.test(f.tipo));
}
function stCrear(negocio, clienteNorm) {
  const enRe = String(negocio).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const emoji = '\\p{Extended_Pictographic}[\\u{1F3FB}-\\u{1F3FF}\\uFE0F]*';
  const saludoSuelto = new RegExp('^\\s*¡?(?:[Hh]ola(?: de nuevo)?|[Bb]ienvenid[oa]s?(?: a \\*?' + enRe + '\\*?)?)\\s*(?:[!.]+(?:\\s*' + emoji + ')*|(?:\\s*' + emoji + ')+)\\s*(?=[^\\s,])', 'u');
  const presentacion = new RegExp('(^|[.!?…]\\s+|\\n\\s*|[Hh]ola\\s*[,!.]\\s*)(?:[Yy]o )?[Ss]oy (?:el|la|tu|su) asistente virtual(?: de \\*?' + enRe + '\\*?)?(?:\\s*' + emoji + ')*\\s*(?:[.!]+|(?=\\n)|$)(?:\\s*' + emoji + ')*[ \\t]*\\n*', 'gu');
  const preguntaQuienHabla = /\b(?:robot|bot|humano|humana|persona|maquina|real|ia|inteligencia artificial|quien (?:eres|es|habla|me habla|me atiende)|con quien)\b/.test(String(clienteNorm || ''));
  const sinPresentacion = (cuerpo) => {
    if (preguntaQuienHabla) return cuerpo;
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
