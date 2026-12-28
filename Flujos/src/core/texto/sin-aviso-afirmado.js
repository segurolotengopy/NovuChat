// SIN AVISO AFIRMADO (28/12/2026, decisión de Andres): un texto que sale en la misma tanda que un aviso NO puede decir que el aviso ya se dio («ya le avisé al doctor»): todavía no se intentó
// enviarlo y, si falla, nadie corrige la frase. Quita SOLO esa afirmación (y el nombre que la sigue), venga del literal, de la configuración del flujo o de la consola, sin importar mayúsculas ni
// puntuación; todo lo demás de la frase se conserva y se vuelve a unir: ante la duda, nunca se pierde una indicación, un teléfono ni un lugar. La frase negada («No le avisé…») queda intacta.
// Sin la afirmación, el texto queda TAL CUAL; si no queda nada que decir, devuelve '' y quien llama pone su texto fijo.
const TX_S = '[\\s*_~,]+';
const TX_DOC = '(?:doctora?(?!\\p{L})|(dra?)(?!\\p{L}))';
const TX_PRON = '(?:le|se' + TX_S + 'lo)' + TX_S;
const TX_HABER = '(?:he|hemos)' + TX_S;
const TX_AVISE = '(?:avis(?:[eé]|amos|ado)|notifi(?:qu[eé]|camos|cado))';
const TX_AVISO_AL_DOCTOR = new RegExp('(?<!\\p{L})(?:(?:'
  // «ya (le) (he) avisé / avise / avisado»; sin «ya» se exige la tilde o «he/hemos», para no tocar «avise al doctor» (indicación).
  + 'ya' + TX_S + '(?:' + TX_PRON + ')?(?:' + TX_HABER + ')?' + TX_AVISE
  + '|' + TX_PRON + '(?:avisé|notifiqué|avisamos|notificamos)|avisé|notifiqué'
  + '|(?:' + TX_PRON + ')?' + TX_HABER + '(?:avisado|notificado)'
  + ')' + TX_S + '(?:al|a' + TX_S + 'la)' + TX_S + TX_DOC
  // «(ya) el doctor (ya) fue avisado»
  + '|(?:ya' + TX_S + ')?(?:el|la)' + TX_S + TX_DOC + '(?:' + TX_S + '(?!(?:no|nunca)(?!\\p{L}))\\p{L}+){0,2}?' + TX_S + '(?:ya' + TX_S + ')?(?:fue|ha' + TX_S + 'sido|est[aá]|qued[oó]|queda)' + TX_S + '(?:ya' + TX_S + ')?(?:avisad|notificad|informad)[oa](?!\\p{L}))'
  // Cola propia de la afirmación: de qué avisó y para qué.
  + '(?:\\s+(?:de|sobre)\\s+(?:esto|(?:tu|su|la)\\s+(?:emergencia|caso|consulta|mensaje))(?!\\p{L}))?(?:\\s+para\\s+que\\s+(?:te|le|lo|la)\\s+(?:llame|atienda|escriba|contacte)(?!\\p{L})(?=\\s*(?:[.!?…;,:()\\n–—-]|$)))?', 'giu');
const TX_HASTA = '(?=[ \\t]*(?:[.!?…;,:()\\[\\]\\n–—-]|$)|[ \\t]+(?:y|e|pero)(?!\\p{L}))';
// El nombre que sigue a «doctor» o «Dr.» (dos palabras con mayúscula como mucho, y solo si ahí termina la cláusula).
const TX_NOMBRE = new RegExp('(?:\\u0000|\\u0001\\.?)(?:[ \\t]+\\p{Lu}\\p{Ll}+){1,2}' + TX_HASTA, 'gu');
const TX_CONECTOR = ['y', 'e', 'pero', 'mientras', 'así', 'asi', 'que', 'porque'];
const TX_DERECHA = ['y', 'e', 'pero', 'mientras', 'así', 'asi'];
/** Une lo que había antes y después de la afirmación quitada. */
function txUnir(antes, despues) {
  const fichas = antes.match(/\p{L}+|[^\p{L}]/gu) || [];
  while (fichas.length && (/^[ \t*_~¡¿"«,;:–—-]$/.test(fichas[fichas.length - 1]) || TX_CONECTOR.includes(fichas[fichas.length - 1].toLowerCase()))) fichas.pop();
  const a = fichas.join('');
  let b = despues.replace(/^[ \t*_~)\]"»]+/, '');
  const signos = /^[.!?…,;:–—\- \t*_~"»]*/.exec(b)[0];
  b = b.slice(signos.length);
  const nueva = a === '' || /[.!?…\n]$/.test(a);
  if (nueva) b = b.replace(/^(?:(?:así[ \t]+que|asi[ \t]+que|y|e|pero|mientras)(?!\p{L})[ \t,;:]*)+/iu, '');
  const mayuscula = (t) => (/^https?:/i.test(t) ? t : t.replace(/^([^\p{L}\p{N}]*)(\p{Ll})/u, (x, p, l) => p + l.toUpperCase()));
  if (nueva) return a + (a === '' || /\n$/.test(a) || b === '' ? '' : ' ') + mayuscula(b);
  const punto = /[\p{L}\p{N}»")]$/u.test(a) ? '.' : '';
  if (b === '') return a + punto;
  if (b.startsWith('\n')) return a + punto + b;
  const primera = (/^\p{L}+/u.exec(b) || [''])[0].toLowerCase();
  if (TX_DERECHA.includes(primera)) return a + ' ' + b;
  if (/[.!?…]/.test(signos)) return a + punto + ' ' + mayuscula(b);
  return a + (/[(\[]$/.test(a) ? '' : ', ') + b;
}
function txSinAvisoAlDoctor(texto) {
  const original = String(texto === undefined || texto === null ? '' : texto).trim();
  const compuesto = original.normalize('NFKC').replace(/[\u0000\u0001]/g, '');
  let quitadas = 0;
  const marcado = compuesto.replace(TX_AVISO_AL_DOCTOR, (frase, dr1, dr2, desde, todo) => {
    if (/(?<!\p{L})(?:no|nunca)\s+$/iu.test(todo.slice(Math.max(0, desde - 12), desde))) return frase;
    quitadas += 1;
    return dr1 || dr2 ? '\u0001' : '\u0000';
  });
  if (!quitadas) return original;
  const partes = marcado.replace(TX_NOMBRE, '\u0000').replace(/\u0001/g, '\u0000')
    .replace(/[(\[][\s*_.!¡]*\u0000[\s*_.!]*[)\]]/g, '').replace(/ {2,}/g, ' ').split('\u0000');
  const resto = partes.reduce((antes, despues) => txUnir(antes, despues)).trim();
  if (!/[\p{L}\p{N}]/u.test(resto)) return '';
  return /[\p{L}\p{N}»")]$/u.test(resto) && !/https?:\/\/\S+$/.test(resto) ? resto + '.' : resto;
}
