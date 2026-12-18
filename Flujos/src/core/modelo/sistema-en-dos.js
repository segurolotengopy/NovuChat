// SISTEMA EN DOS BLOQUES (módulo común, prefijo `md`; lo agrega «Preparar pedido (…)» solo cuando el armador lo pide con `corte`). Sin globales de Node.
//   mdSistemaEnDos(pedido, corte) → el MISMO pedido con `system` partido en el primer `corte`: el bloque ESTABLE (la voz y las reglas del negocio) lleva la marca `cache_control`
//   y el resto del turno (la fecha, el pedido, el catálogo de este turno) va en un segundo bloque SIN marca. El texto que lee el modelo es el mismo, letra por letra.
// Por qué: en la venta digital el sistema trae datos del turno («AHORA: …», el carrito); con una sola marca al final la caché nunca acertaría y cada turno pagaría la escritura.
// Sin `corte`, sin sistema, o si el corte no está (o está al principio), el pedido sale tal cual (una sola marca, como en el chat).
function mdSistemaEnDos(pedido, corte) {
  const s = pedido && Array.isArray(pedido.system) ? pedido.system : null;
  if (!s || s.length !== 1 || !s[0] || typeof s[0].text !== 'string' || typeof corte !== 'string' || corte === '') return pedido;
  const i = s[0].text.indexOf(corte);
  if (i <= 0) return pedido;
  pedido.system = [
    { type: 'text', text: s[0].text.slice(0, i), cache_control: { type: 'ephemeral' } },
    { type: 'text', text: s[0].text.slice(i) },
  ];
  return pedido;
}
