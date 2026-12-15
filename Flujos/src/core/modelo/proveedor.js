// PROVEEDOR DEL MODELO (módulo común, prefijo `md`): lo que traen los nodos Code que hablan con Anthropic. Sin globales de Node (el Code de n8n no tiene URL, Buffer ni crypto).
//   mdPedido(cuerpo, modelo)  → el cuerpo de POST /v1/messages, armado desde el cuerpo con forma de Gemini (`systemInstruction`, `contents`, `generationConfig`) que el flujo ya construye.
//   mdRespuesta(json)         → la respuesta de Anthropic con la FORMA DE GEMINI (`candidates[0].content.parts[0].text`), o `{ error }`. El código de después no cambia.
// Salida JSON: `tools` con una sola herramienta y `tool_choice` forzado (con la herramienta forzada, Haiku 5.5 no gasta tokens pensando); el `responseSchema` de Gemini se convierte a JSON Schema (tipos en minúscula, `nullable` pasa a [t, 'null']).
// Errores: todo lo que no sea una respuesta completa (429, 5xx, 529, un fallo de red) sale como `{ error }` y toma el camino de respaldo de hoy. `stop_reason` max_tokens o refusal
// sale como texto vacío: el flujo lo cuenta como «formato» y lo manda al único reintento que ya existe.
const MD_VERSION_ANTHROPIC = '2023-06-01';
const MD_HERRAMIENTA = 'responder';
const MD_MAX_TOKENS_POR_OMISION = 1024;
// Las claves de un esquema de Gemini que valen igual en JSON Schema.
const MD_CLAVES_DE_ESQUEMA = ['description', 'enum', 'required', 'minimum', 'maximum', 'minItems', 'maxItems', 'minLength', 'maxLength', 'pattern'];
function mdEsquema(s) {
  if (!s || typeof s !== 'object' || Array.isArray(s)) return {};
  const o = {};
  for (const k of MD_CLAVES_DE_ESQUEMA) if (s[k] !== undefined) o[k] = Array.isArray(s[k]) ? s[k].slice() : s[k];
  const t = typeof s.type === 'string' ? s.type.toLowerCase() : '';
  if (t) o.type = s.nullable === true ? [t, 'null'] : t;
  if (s.nullable === true && Array.isArray(o.enum) && o.enum.indexOf(null) < 0) o.enum.push(null);
  if (s.properties && typeof s.properties === 'object') {
    o.properties = {};
    for (const k of Object.keys(s.properties)) o.properties[k] = mdEsquema(s.properties[k]);
  }
  if (s.items) o.items = mdEsquema(s.items);
  return o;
}
function mdBloques(partes) {
  const b = [];
  for (const p of Array.isArray(partes) ? partes : []) if (p && typeof p.text === 'string' && p.text !== '') b.push({ type: 'text', text: p.text });
  return b;
}
function mdPedido(cuerpo, modelo) {
  const c = cuerpo && typeof cuerpo === 'object' ? cuerpo : {};
  const g = c.generationConfig && typeof c.generationConfig === 'object' ? c.generationConfig : {};
  const mensajes = [];
  for (const m of Array.isArray(c.contents) ? c.contents : []) {
    const rol = m && m.role === 'model' ? 'assistant' : 'user';
    const bloques = mdBloques(m && m.parts);
    if (!bloques.length) continue;
    const ultimo = mensajes[mensajes.length - 1];
    if (ultimo && ultimo.role === rol) ultimo.content = ultimo.content.concat(bloques);
    else mensajes.push({ role: rol, content: bloques });
  }
  while (mensajes.length && mensajes[0].role !== 'user') mensajes.shift();
  const pedido = { model: String(modelo || ''), max_tokens: Number(g.maxOutputTokens) > 0 ? Math.floor(Number(g.maxOutputTokens)) : MD_MAX_TOKENS_POR_OMISION, messages: mensajes };
  const sistema = mdBloques(c.systemInstruction && c.systemInstruction.parts).map((x) => x.text).join('\n');
  // CACHÉ DE PROMPT: las instrucciones del sistema son estáticas (la fecha y el turno van en `messages`), así que llevan una marca `cache_control` de 5 minutos.
  // Cubre la herramienta y el sistema (el orden de la caché es tools → system → messages). Debajo del mínimo del modelo no se guarda y no da error; el precio es el de siempre.
  if (sistema) pedido.system = [{ type: 'text', text: sistema, cache_control: { type: 'ephemeral' } }];
  // La temperatura NO se manda: los modelos Claude actuales (Haiku 5.5 incluido) rechazan con 400 todo valor distinto del de omisión.
  if (g.responseSchema && typeof g.responseSchema === 'object') {
    pedido.tools = [{ name: MD_HERRAMIENTA, description: 'Entrega la respuesta con la forma pedida.', input_schema: mdEsquema(g.responseSchema) }];
    pedido.tool_choice = { type: 'tool', name: MD_HERRAMIENTA };
  }
  return pedido;
}
function mdDeGemini(texto) { return { candidates: [{ content: { role: 'model', parts: [{ text: texto }] } }] }; }
function mdRespuesta(j) {
  if (!j || typeof j !== 'object' || Array.isArray(j)) return { error: { message: 'sin respuesta del modelo', httpCode: '0' } };
  if (j.error !== undefined || j.type === 'error') {
    const e = j.error && typeof j.error === 'object' ? j.error : {};
    return { error: { message: String(e.message || (typeof j.error === 'string' ? j.error : '') || 'error del modelo').slice(0, 300), httpCode: String(e.httpCode || j.httpCode || e.type || '0').slice(0, 60) } };
  }
  if (!Array.isArray(j.content)) return { error: { message: 'respuesta del modelo sin contenido', httpCode: '0' } };
  // Cortada por el tope de tokens o rechazada: el JSON no sirve → texto vacío, que el flujo cuenta como «formato».
  if (j.stop_reason === 'max_tokens' || j.stop_reason === 'refusal') return mdDeGemini('');
  const uso = j.content.find((b) => b && b.type === 'tool_use' && b.name === MD_HERRAMIENTA && b.input && typeof b.input === 'object');
  if (uso) return mdDeGemini(JSON.stringify(uso.input));
  return mdDeGemini(j.content.map((b) => (b && b.type === 'text' && typeof b.text === 'string' ? b.text : '')).join(''));
}
