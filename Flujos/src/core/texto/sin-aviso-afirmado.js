// SIN AVISO AFIRMADO (28/12/2026, decisión de Andres): un texto que sale en la misma tanda que un aviso NO puede decir que el aviso ya se dio («ya le avisé al doctor»): todavía no se intentó
// enviarlo y, si falla, nadie corrige la frase. Quita esa afirmación venga de donde venga (literal, configuración del flujo o consola), sin importar mayúsculas, tildes ni puntuación, hasta el
// fin de su cláusula. Sin la afirmación, el texto queda TAL CUAL; si no queda nada que decir, devuelve '' y quien llama pone su texto fijo.
const TX_AVISO_AL_DOCTOR = /(?<!\p{L})(?:ya[^\p{L}\p{N}]+(?:(?:le|se[^\p{L}\p{N}]+lo)[^\p{L}\p{N}]+)?|(?:le|se[^\p{L}\p{N}]+lo)[^\p{L}\p{N}]+)(?:(?:he|hemos)[^\p{L}\p{N}]+)?avis(?:[eé]|amos|ado)[^\p{L}\p{N}]+al[^\p{L}\p{N}]+(?:doctora?|dra?\.?)(?!\p{L})[^.!?…;,\n]*[.!?…;,]*/giu;
function txSinAvisoAlDoctor(texto) {
  const original = String(texto === undefined || texto === null ? '' : texto).trim();
  const compuesto = original.normalize('NFKC');
  const marcado = compuesto.replace(TX_AVISO_AL_DOCTOR, '\u0000');
  if (marcado === compuesto) return original;
  const resto = marcado.replace(/(?:[ \t\r\n*_~¡¿("«,;:–—-]|(?<!\p{L})(?:y|que|porque)(?!\p{L}))*\u0000[ \t*_~!?)"»]*/giu, '\u0000')
    .split('\u0000').map((p) => p.trim()).filter((p) => /\p{L}/u.test(p))
    .map((p) => (/[.!?…:]$/.test(p) || /https?:\/\/\S+$/.test(p) ? p : p + '.')).join(' ');
  return resto;
}
