// CORE · TEXTO · VARIANTE OPT-IN DE `ctPideIdentidad` (18/12/2026). Función PURA para incluir byte a byte en un nodo Code de n8n (JS), DESPUÉS de `niega-ia-implicita.js` (no usa nada de él salvo que se llama igual que su hermana).
// Archivo APARTE a propósito: `niega-ia-implicita.js` no cambia ni un byte, así que ningún flujo ya armado cambia. Quien la necesite incluye este archivo y llama a `ctPideIdentidadAmplia`.
//   ctPideIdentidadAmplia(texto, norm)   como `ctPideIdentidad`, con dos diferencias:
//     1. la alternativa tras «o» admite hasta 45 letras: «¿hablo con una persona o con una inteligencia artificial?» SÍ es una pregunta por la identidad (con 30 no cabía);
//     2. «persona real» suelto NO lo es: «quiero hablar con una persona real» es un PEDIDO de pasar con una persona, no una pregunta por la identidad. «¿Eres una persona real?» y «¿hablo con una persona real?» siguen siéndolo.
function ctPideIdentidadAmplia(texto, norm) {
  if (typeof norm !== 'function') throw new Error('ctPideIdentidadAmplia: falta el normalizador del flujo');
  return String(texto === undefined || texto === null ? '' : texto).split(/[?.!¡¿\n]+/).some((o) => ctPideIdentidadAmpliaOracion(norm(o)));
}
function ctPideIdentidadAmpliaOracion(n) {
  const t = String(n || '');
  if (t === '') return false;
  const QUE = '(?:bot|bots|robot|robots|ia|i a|inteligencia artificial|maquina|programa|computadora|chatbot|chat bot|chatgpt|chat gpt|gpt|gemini|asistente virtual|persona|humano|humana)';
  const FIN = '(?:\\s+(?:o|u)\\s+(?:un |una )?[a-z ]{1,45}|\\s+(?:de verdad|real|verdad|cierto|no))?\\s*$';
  return new RegExp('\\b(?:eres|eris|erez|eress|sos|es|seras|sera)\\s+(?:usted\\s+)?(?:un |una )?' + QUE + FIN).test(t)
    || new RegExp('\\b(?:eres|eris|erez|sos|es usted|seras)\\s+(?:real|de verdad|automatic\\w*)' + FIN).test(t)
    || new RegExp('\\b(?:hablo|hablamos|estoy hablando|hablando|chateo|chateando|estoy chateando|converso|conversando|estoy conversando|escribo|estoy escribiendo)\\s+con\\s+(?:un |una |alguien )?' + QUE + FIN).test(t)
    || new RegExp('\\b(?:me|nos)\\s+(?:atiende|esta atendiendo|responde|contesta|escribe)\\s+(?:un |una |alguien )?' + QUE + FIN).test(t)
    || new RegExp('\\besto\\s+(?:lo|le|me|nos)?\\s*(?:contesta|responde|escribe|atiende)\\s+(?:un |una )?' + QUE + FIN).test(t)
    || new RegExp('(?:\\bes (?:un )?bot|\\bquien (?:eres|es usted|me atiende|me responde|me contesta|me escribe)|\\bcon quien (?:hablo|estoy hablando|chateo|estoy chateando)|\\b(?:respuesta|mensaje|chat|contestador)\\w* automatic\\w*|\\bhay (?:alguien|una persona|un humano) (?:ahi|real))' + FIN).test(t)
    || /^\s*(?:esto |este chat |usted )?es automatic\w*\s*$/.test(t);
}
