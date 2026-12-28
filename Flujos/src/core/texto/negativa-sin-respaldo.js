// CORE · TEXTO · NEGATIVA SIN RESPALDO (08/12/2026). `ctNegativaSinRespaldo(texto, op)`: detecta, en el texto libre del modelo, las oraciones que NIEGAN un servicio o una posibilidad («no hacemos…», «lamentablemente…», «por el momento solo…»). Función PURA para incluir byte a byte en un nodo Code de n8n (JS): sin importaciones ni globales de Node.
// Regla (Andres, 08/12/2026): las consultas se responden en afirmativo y lo que no se sabe se pasa a recepción. El prompt no es una barrera: esta pieza lo hace cumplir en código; quien la llama quita la oración y responde con la derivación.
// op = { norm, oraciones, respaldos, temas, consulta }:
//   temas            → (opcional) expresión (sobre texto normalizado, sin las banderas g ni y) con los temas de servicio PROPIOS del comercio; se suma a los temas de servicio de la pieza. Sin ella, la conducta es la de siempre;
//   formasAdicionales→ (opcional) expresión (sobre texto normalizado, sin las banderas g ni y) con formas de negativa PROPIAS del comercio («no disponemos»); se suma a las formas de la pieza. Sin ella, la conducta es la de siempre y la lista de formas no cambia;
//   consulta         → (opcional) el texto del cliente al que responde el modelo; permite reconocer la negativa suelta («Por ahora no.»);
//   norm(texto)      → texto en minúsculas y sin tildes (el normalizador del flujo);
//   oraciones(texto) → lista de oraciones del texto (el partidor del flujo, en el orden y con el formato del original);
//   respaldos        → expresión (sobre texto normalizado) de lo que el comercio SÍ puede decir en negativo porque lo respalda un dato suyo, o null.
// Devuelve { hay, resto }: `hay` si alguna oración es una negativa sin respaldo; `resto` es el texto sin esas oraciones (y sin la confirmación que las precede; si solo quedan preguntas, vacío). Una pregunta (entre «¿» y «?») y las fórmulas de cortesía no cuentan. No toca la identidad (NIEGA_IA). Sin textos ni nombres de cliente.
// DOS CONDICIONES, las dos (compuerta del 08/12/2026: una forma negativa sola cortaba la toma del pedido, «por ahora solo me falta su teléfono»): la oración habla de un SERVICIO del comercio (tema) Y lo niega o lo restringe (forma).
// La disponibilidad de una pieza («no tenemos ese color») no es tema de esta pieza: la respalda el catálogo. Un pedido de datos («envíenos su dirección», «solo falta…») tampoco.
const CT_TEMA_DE_SERVICIO = /\b(envios?|enviamos|enviar\w*|envian|entregas?|entregamos|entregar\w*|despachos?|despachamos|despachar\w*|delivery|exterior|extranjero|internacional\w*|fuera del pais|otros? pais(es)?|cobertura)\b/;
const CT_PIDE_DATOS = /\b(falta|faltan|necesitamos|necesito|envienos|envieme|indiquenos|indiqueme|compartanos|digame|diganos)\b/;
const CT_FORMAS_DE_NEGATIVA = [
  /\bno (realizamos|hacemos|enviamos|mandamos|despachamos|entregamos|llegamos|contamos con|tenemos|ofrecemos|trabajamos|manejamos|atendemos|podemos|es posible|se puede|hay|estan? disponibles?|se realizan?|se hacen?)\b/,
  /\b(lamentablemente|desafortunadamente)\b/,
  /\bpor (el momento|ahora|ahorita) no\b/,
  /\b(solo|solamente|unicamente) (enviamos|realizamos|hacemos|despachamos|entregamos|llegamos)\b/,
  // Restricciones dichas sin «no» («nuestros envíos están limitados al territorio nacional»; caso real del reclamo del 08/12/2026).
  /\b(limitad[oa]s?|restringid[oa]s?|exclusivamente|unicamente|solo|solamente)\b.{0,60}\b(territorio|nacional\w*|dentro del pais|en el pais)\b/,
];
// Una negativa SUELTA («Por ahora no.», «Lamentablemente no.») no nombra el tema: cuenta solo si la CONSULTA del cliente (op.consulta) era sobre un servicio.
const CT_NEGATIVA_SUELTA = /^\W*(?:(?:asi es|correcto|efectivamente|exacto)\W+)?(?:por (?:el momento|ahora|ahorita) no|lamentablemente(?: no)?|desafortunadamente(?: no)?|no)\W*$/;
// Una oración que solo confirma («Así es.», «Correcto.») se va junto con la negativa que le sigue; y si la consulta del cliente ya era una negativa sobre un servicio («entonces no envían a…»), confirmar ES negar.
const CT_SOLO_CONFIRMA = /^[\s¡!.,;:]*(asi es|correcto|efectivamente|exacto)[\s!.,;:]*$/;
const CT_CORTESIAS_SIN_NEGATIVA = /\b(no hay (problema|inconveniente)|no tenemos (problema|inconveniente)|no hay (costo|cargo|recargo|minimo)|no se preocupe|no tienen? costo|no pierde|no dude)\b/;
function ctNegativaSinRespaldo(texto, op) {
  const t = typeof texto === 'string' ? texto : '';
  if (op === null || typeof op !== 'object' || typeof op.norm !== 'function' || typeof op.oraciones !== 'function') throw new Error('ctNegativaSinRespaldo: faltan los ayudantes norm y oraciones');
  const respaldos = op.respaldos !== null && typeof op.respaldos === 'object' && typeof op.respaldos.test === 'function' ? op.respaldos : null;
  const temas = op.temas !== null && op.temas !== undefined ? op.temas : null;
  if (temas !== null && (typeof temas.test !== 'function' || temas.global || temas.sticky)) throw new Error('ctNegativaSinRespaldo: temas debe ser una expresion sin las banderas g ni y');
  const formasExtra = op.formasAdicionales !== null && op.formasAdicionales !== undefined ? op.formasAdicionales : null;
  if (formasExtra !== null && (typeof formasExtra.test !== 'function' || formasExtra.global || formasExtra.sticky)) throw new Error('ctNegativaSinRespaldo: formasAdicionales debe ser una expresion sin las banderas g ni y');
  const esTema = (n) => CT_TEMA_DE_SERVICIO.test(n) || (temas !== null && temas.test(n));
  const consulta = typeof op.consulta === 'string' ? op.norm(op.consulta) : '';
  const consultaDeServicio = esTema(consulta) && !CT_PIDE_DATOS.test(consulta);
  const consultaNiega = consultaDeServicio && /\bno\b/.test(consulta);
  const lista = op.oraciones(t);
  const esNegativa = (o) => {
    const n = op.norm(o);
    const pregunta = /^[\s¿¡]*¿/.test(o) || /\?\s*$/.test(o);
    if (pregunta || CT_CORTESIAS_SIN_NEGATIVA.test(n) || CT_PIDE_DATOS.test(n) || (respaldos !== null && respaldos.test(n))) return false;
    if (esTema(n) && (CT_FORMAS_DE_NEGATIVA.some((re) => re.test(n)) || (formasExtra !== null && formasExtra.test(n)))) return true;
    return consultaDeServicio && (CT_NEGATIVA_SUELTA.test(n) || (consultaNiega && CT_SOLO_CONFIRMA.test(n)));
  };
  const marcas = lista.map(esNegativa);
  let hay = marcas.some((m) => m);
  const quedan = lista.filter((o, i) => !marcas[i] && !(CT_SOLO_CONFIRMA.test(op.norm(o)) && marcas[i + 1] === true));
  // Si lo que queda son solo preguntas, no se deja una pregunta suelta tras la negativa quitada: queda vacío y quien llama pone su frase.
  const resto = quedan.length > 0 && quedan.every((o) => /^[\s¿¡]*¿/.test(o) || /\?\s*$/.test(o)) ? '' : quedan.join(' ').trim();
  return { hay: hay, resto: hay ? resto : t };
}
