// CORE · TEXTO · PROMESA DIFERIDA (21/12/2026). `pdPromesaDiferida(texto)`: detecta, en el texto libre del modelo, las oraciones que prometen una acción FUTURA de una persona (la encargada, el equipo, «nosotros»): «le va a confirmar…», «se lo confirma en breve», «le estaremos escribiendo», «tendrá noticias». Función PURA para incluir byte a byte en un nodo Code de n8n (JS): sin importaciones ni globales de Node.
// Regla (Andres, 21/12/2026): el asistente solo ofrece lo que el flujo cumple. Una promesa de acción futura sin un mecanismo detrás se convierte en un pase real (aviso al negocio más botón para escribirle directo); el prompt no es una barrera, esta pieza lo hace cumplir en código. Quien la llama quita la promesa (`resto`) y agrega su frase de pase.
// Gramática genérica: raíces de verbos de gestión + terminaciones de futuro, perífrasis («va a»), gerundio («estaremos …ndo»), agente + pronombre, plazo + presente. No toca lo que el flujo SÍ cumple (envío del QR, confirmación al pagar) porque esas raíces no están en la lista. Sin textos ni nombres de cliente.
// Devuelve { hay, resto }: `hay` si alguna oración promete; `resto` son las oraciones que no prometen, unidas con sus separadores originales. Sin promesa, `resto` es el texto recibido, sin tocar. Una pregunta (con «?») nunca cuenta. Límite declarado: «¿Desea que nuestra encargada le confirme la disponibilidad?» es una pregunta y pasa.
// Texto recibido: se analizan los primeros 2.000 caracteres (hasta el último espacio); lo que sigue no se mira y se conserva tal cual en `resto`. El resto conserva los separadores originales (saltos de línea, párrafos, viñetas).
const PD_RAIZ = '(?:confirm|revis|respond|contest|escrib|avis|contact|llam|comunic|inform|notific|consult|verific|averigu|coordin|cotiz|gestion|atend|atiend|deriv|chequ|evalu|resolv|precis|ocup|encarg|indic)';
const PD_AGENTE = '(?:encargad[oa]s?|equipo|recepcion(?:ista)?|asesor(?:a|es|as)?|vendedor(?:a|es|as)?|alguien|una persona|gerente|administracion|atencion al cliente|duen[oa]s?|responsable)';
const PD_PLAZO = '\\b(?:pronto|en breve|luego|mas tarde|en un momento|en un rato|a la brevedad|apenas|en cuanto|cuanto antes|manana|hoy mismo|en el dia|en unos minutos|en unas horas|despues|enseguida|en seguida|al rato)\\b';
const PD_PRON = '(?:te|le|les|se|lo|la|los|las)';
const PD_REGLAS = [
  // R1 futuro simple de una raíz de gestión.
  new RegExp('\\b' + PD_RAIZ + '\\w*(?:ara|era|ira|aran|eran|iran|aremos|eremos|iremos|are|ere|ire)\\b'),
  // R2 perífrasis «va a …».
  new RegExp('\\b(?:voy|vamos|va|van)\\s+a\\s+(?:\\w+\\s+)?' + PD_RAIZ + '\\w*(?:ar|er|ir)(?:lo|la|le|les|los|las|selo|sela)?\\b'),
  // R3 «estaremos … -ando/-iendo».
  new RegExp('\\b(?:estare|estaremos|estara|estaran|estamos|esta|estan|estoy)\\s+(?:\\w+\\s+)?' + PD_RAIZ + '\\w*(?:ando|iendo)\\b'),
  // R4 agente + pronombre + verbo en presente (se usa el presente como futuro).
  { agente: new RegExp('\\b' + PD_AGENTE + '\\b'), verbo: new RegExp('\\b' + PD_PRON + '(?:\\s+(?:lo|la|los|las))?\\s+' + PD_RAIZ + '\\w*(?:a|an|e|en)\\b') },
  // R5 pronombre + verbo en primera persona + plazo.
  { agente: new RegExp('\\b(?:te|le|les|se lo|se la|lo|la)\\s+' + PD_RAIZ + '\\w*(?:o|amos|emos|imos)\\b'), verbo: new RegExp(PD_PLAZO) },
  // R6 «le aviso», «lo consulto», «le pongo en contacto».
  new RegExp('\\b(?:te|le|les)\\s+(?:avis|llam|escrib|contact)(?:o|amos)\\b|\\b(?:lo|la|se lo|se la)\\s+(?:consult|averigu|verific|revis|chequ)(?:o|amos)\\b|\\b(?:te|le|les)\\s+pong(?:o|emos)\\s+en\\s+contacto\\b'),
  // R7 «tendrá noticias», «dará respuesta», «hará saber», «se pondrá en contacto», «le dirá».
  new RegExp('\\b(?:tendra|tendran|recibira|recibiran|tendremos)\\s+(?:\\w+\\s+){0,2}(?:noticias|novedades|novedad|respuesta|confirmacion|informacion|llamada|mensaje|aviso)\\b|\\b(?:dara|daran|daremos|dare)\\s+(?:\\w+\\s+){0,2}(?:respuesta|noticias|aviso|informacion|seguimiento|novedades)\\b|\\b(?:hara|haran|haremos|hare)\\s+saber\\b|\\b(?:pondra|pondran|pondremos|pondre)\\s+en\\s+contacto\\b|\\b(?:te|le|les|se lo|se la)\\s+dir(?:a|an|emos|e)\\b'),
  // R8 «estaremos en contacto», «darle seguimiento», «pendientes de confirmar».
  new RegExp('\\b(?:estaremos|quedamos|seguimos|estamos)\\s+en\\s+contacto\\b|\\bdar(?:le|te)?\\s+seguimiento\\b|\\bpendientes?\\s+de\\s+(?:confirmar|revisar|responder|avisar)\\b'),
  // R9 «para que ella lo revise».
  new RegExp('\\bpara\\s+que\\s+(?:\\w+\\s+){0,3}?(?:te|le|les|lo|la|se lo|se la)\\s+' + PD_RAIZ + '\\w*(?:e|en|a|an)\\b'),
];
const PD_SIN_FALSO_FUTURO = [
  /\b(?:su|el|tu|la)\s+(?:pedido|pago|compra|qr|comprobante)\s+se\s+\w+(?:ara|era|ira|aran|eran|iran)\b/g,
  /\b(?:te|le|les)\s+confirm(?:o|amos)\s+que\b/g,
];
// Ajuste (21/12/2026): «la/las» artículo, no pronombre («la encargada atiende…», «la consulta llega…»). Se borra solo para el verbo; el agente se busca en el texto entero.
const PD_ARTICULO = /\b(?:la|las|lo|los)\s+(?:consultas?|encargad[oa]s?)\b/g;
// Ajuste (21/12/2026, revisión 1): lo que NO es una promesa de acción diferida. Horarios («atiende de lunes a…»), cortesías («le atenderemos con gusto»), explicaciones inmediatas («le indicaremos cómo llegar», «le escribo el resumen») y control de calidad propio («revisaremos que todo esté en orden»). Se borran antes de aplicar las reglas.
const PD_NEUTRO = [
  /\b(?:atend|atiend)\w*(?:\s+\w+){0,3}?\s+de\s+(?:lunes|martes|miercoles|jueves|viernes|sabado|domingo|\d)/g,
  /\b(?:atend|atiend)\w*\s+con gusto\b/g,
  /\bcon gusto\s+(?:(?:te|le|les)\s+)?(?:indic|atend|atiend)\w*/g,
  /\bindic\w*\s+(?:como|el|la|los|las|cual|cuales|cuanto)\b/g,
  /\brevis\w*\s+que\s+todo\b/g,
  /\b(?:te|le|les)\s+escrib(?:o|imos)\s+(?:aqui\s+)?(?:el|la)\s+(?:resumen|detalle)\b/g,
];
// Una acción atada a un hecho que el flujo sí cumple (despacho, pago) no es una promesa sin respaldo, salvo que nombre a una persona.
const PD_HECHO_DEL_FLUJO = /\b(?:al|cuando|apenas|en cuanto|una vez que|antes de)\s+(?:despach\w*|pagu\w*|pagar|realic\w*\s+(?:el|su)\s+pago)\b/;
function pdNorm(t) {
  return String(t === null || t === undefined ? '' : t)
    .normalize('NFKC')
    .replace(/[\p{Default_Ignorable_Code_Point}\p{Cf}]/gu, '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
// Devuelve { piezas, seps, cola }: seps[i] es el separador original que precede a piezas[i]; cola es lo que no se analiza (después de 2.000 caracteres).
function pdOraciones(t) {
  const todo = String(t === null || t === undefined ? '' : t);
  let corte = todo.length;
  if (todo.length > 2000) {
    corte = 2000;
    const ult = Math.max(todo.lastIndexOf(' ', 2000), todo.lastIndexOf('\n', 2000));
    if (ult > 0 && !/\s/.test(todo.charAt(2000))) corte = ult;
  }
  const s = todo.slice(0, corte);
  const piezas = [];
  const seps = [];
  const rx = /(?<=[.!?…])\s+|\n+/g;
  let ult = 0;
  let m;
  let sepPrev = '';
  while ((m = rx.exec(s)) !== null) {
    const x = s.slice(ult, m.index);
    if (x.trim() !== '') { piezas.push(x.trim()); seps.push(sepPrev); sepPrev = m[0]; } else sepPrev += m[0];
    ult = m.index + m[0].length;
  }
  const f = s.slice(ult);
  if (f.trim() !== '') { piezas.push(f.trim()); seps.push(sepPrev); }
  return { piezas, seps, cola: todo.slice(corte) };
}
function pdEsPromesa(o) {
  const crudo = String(o === null || o === undefined ? '' : o).normalize('NFKC');
  if (crudo.indexOf('?') !== -1) return false;
  let n = pdNorm(crudo);
  for (const rx of PD_SIN_FALSO_FUTURO) n = n.replace(rx, ' ');
  for (const rx of PD_NEUTRO) n = n.replace(rx, ' ');
  if (PD_HECHO_DEL_FLUJO.test(n) && !/\b(?:encargad[oa]s?|equipo|recepcion(?:ista)?|asesor\w*|vendedor\w*|alguien|una persona|gerente|administracion|duen[oa]s?|responsable)\b/.test(n)) return false;
  const nv = n.replace(PD_ARTICULO, ' ');
  // Ajuste (21/12/2026, ronda 2): «el/del/al/este/ese/cada/su equipo» es un aparato u objeto, no un agente; solo cuenta «nuestro equipo» o «el equipo de …».
  const na = n.replace(/\b(?:del|el|al|este|ese|cada|su)\s+equipo\b(?!\s+(?:de|le|les|te|se\s+(?:lo|la|los|las))\b)/g, ' ');
  for (const r of PD_REGLAS) {
    if (r instanceof RegExp) { if (r.test(nv)) return true; } else if (r.agente.test(na) && r.verbo.test(nv)) return true;
  }
  return false;
}
function pdPromesaDiferida(texto) {
  const original = typeof texto === 'string' ? texto : (texto === null || texto === undefined ? '' : String(texto));
  const { piezas, seps, cola } = pdOraciones(original);
  let hay = false;
  let resto = '';
  let primera = true;
  for (let i = 0; i < piezas.length; i++) {
    if (pdEsPromesa(piezas[i])) { hay = true; continue; }
    resto += (primera ? '' : seps[i]) + piezas[i];
    primera = false;
  }
  if (!hay) return { hay: false, resto: original };
  return { hay: true, resto: (resto + cola).trim() };
}
