// Complemento de `pedido-de-venta.js` (prefijo `ped`): el id del pedido con las opciones que pide Casa Bermejo. Va DESPUÉS de `pedido-de-venta.js`; no lo edita.
// `selloDe` (texto): agrega un sello de 4 caracteres, derivado del teléfono, para que dos clientes que piden en el mismo milisegundo no obtengan el mismo id.
// Sin opciones (o sin `selloDe`) es EXACTAMENTE `pedIdPedido`.
function pedIdPedidoConOpciones(ahoraMs, n, prefijo, opciones) {
  const o = opciones !== null && typeof opciones === 'object' ? opciones : {};
  if (typeof o.selloDe !== 'string') return pedIdPedido(ahoraMs, n, prefijo);
  let h = 0x811c9dc5;
  for (const ch of o.selloDe) { h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; }
  const sello = ('0000' + h.toString(36).toUpperCase()).slice(-4);
  return prefijo + Math.floor(Number(ahoraMs) || 0).toString(36).toUpperCase() + sello + String(Math.max(0, Math.floor(Number(n) || 0)));
}
