// EVENTO COMO TRIGGER (core, pieza común; prefijo `ect`). Entrega, como `$json`, el objeto `value` de Meta que el receptor trae en `$('Entrega del receptor').item.json.body.value`:
// el MISMO objeto (`messaging_product`, `metadata`, `contacts`, `messages`, `statuses`) que el WhatsApp Trigger de n8n ponía en `$json`. Sirve para todo flujo nacido con ese disparador
// (Demo B, Demo A, onboarding) sin variante por flujo: lo que lee aguas abajo no cambia. Lo declara el manifiesto del flujo: clave `receptor.adaptador` (el nombre del nodo) y clave
// `codigo` (este archivo). No normaliza, no filtra por número y no agrega campos: solo descarta lo que el Trigger tampoco habría entregado (un cambio que no es de `messages`).
function ectValorDelReceptor(cuerpo) {
  if (!cuerpo || typeof cuerpo !== 'object') return null;
  if (cuerpo.field !== undefined && cuerpo.field !== 'messages') return null;
  const valor = cuerpo.value;
  return valor && typeof valor === 'object' && !Array.isArray(valor) ? valor : null;
}
const ectEntrega = $('Entrega del receptor').first().json;
const ectEvento = ectValorDelReceptor(ectEntrega && ectEntrega.body);
return ectEvento ? [{ json: ectEvento }] : [];
