// CORE · TEXTO · NEGATIVA SIN RESPALDO (08/12/2026). `ctNegativaSinRespaldo(texto, op)`: detecta, en el texto libre del modelo, las oraciones que NIEGAN un servicio o una posibilidad («no hacemos…», «lamentablemente…», «por el momento solo…»). Función PURA para incluir byte a byte en un nodo Code de n8n (JS): sin importaciones ni globales de Node.
// Regla (Andres, 08/12/2026): las consultas se responden en afirmativo y lo que no se sabe se pasa a recepción. El prompt no es una barrera: esta pieza lo hace cumplir en código; quien la llama quita la oración y responde con la derivación.
// op = { norm, oraciones, respaldos }:
//   norm(texto)      → texto en minúsculas y sin tildes (el normalizador del flujo);
//   oraciones(texto) → lista de oraciones del texto (el partidor del flujo, en el orden y con el formato del original);
//   respaldos        → expresión (sobre texto normalizado) de lo que el comercio SÍ puede decir en negativo porque lo respalda un dato suyo, o null.
// Devuelve { hay, resto }: `hay` si alguna oración es una negativa sin respaldo; `resto` es el texto sin esas oraciones. Una pregunta (entre «¿» y «?») y las fórmulas de cortesía no cuentan. No toca la identidad (NIEGA_IA). Sin textos ni nombres de cliente.
const CT_NEGATIVAS_SIN_RESPALDO = [
  /\bno (realizamos|hacemos|enviamos|mandamos|despachamos|llegamos|contamos con|tenemos|ofrecemos|trabajamos|manejamos|atendemos|vendemos|aceptamos|disponemos|podemos|es posible|se puede|hay)\b/,
  /\b(lamentablemente|desafortunadamente|lo (siento|sentimos))\b/,
  /\bpor (el momento|ahora|ahorita) (no|solo|solamente|unicamente)\b/,
  /\b(solo|solamente|unicamente) (enviamos|realizamos|hacemos|despachamos|llegamos|atendemos|trabajamos|vendemos|ofrecemos)\b.{0,40}\b(dentro|nacional\w*|en el pais|territorio)\b/,
  /\b(envios?|entregas?|despachos?)\b.{0,40}\b(solo|solamente|unicamente)\b.{0,30}\b(dentro|nacional\w*|en el pais|territorio)\b/,
];
const CT_CORTESIAS_SIN_NEGATIVA = /\b(no hay (problema|inconveniente)|no se preocupe|no tiene costo|no pierde|no dude)\b/;
function ctNegativaSinRespaldo(texto, op) {
  const t = typeof texto === 'string' ? texto : '';
  if (op === null || typeof op !== 'object' || typeof op.norm !== 'function' || typeof op.oraciones !== 'function') throw new Error('ctNegativaSinRespaldo: faltan los ayudantes norm y oraciones');
  const respaldos = op.respaldos instanceof RegExp ? op.respaldos : null;
  const quedan = [];
  let hay = false;
  for (const o of op.oraciones(t)) {
    const n = op.norm(o);
    const pregunta = /^[\s¿¡]*¿/.test(o) || /\?\s*$/.test(o);
    const negativa = !pregunta && !CT_CORTESIAS_SIN_NEGATIVA.test(n) && CT_NEGATIVAS_SIN_RESPALDO.some((re) => re.test(n)) && !(respaldos !== null && respaldos.test(n));
    if (negativa) hay = true; else quedan.push(o);
  }
  return { hay: hay, resto: hay ? quedan.join(' ').trim() : t };
}
