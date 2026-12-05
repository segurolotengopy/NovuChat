// Quién recibe o retira el pedido: nombre y celular que el cliente dio para la entrega.
// Pura (corre en el Code de n8n). Mismas reglas que el servidor (`contactoLimpio`): el nombre, una línea de hasta 80;
// el celular, solo dígitos (se quitan espacios, +, guion y paréntesis), entre 8 y 15. {nombre?, celular?} o null si no hay nada.
function pcContacto(nombre, celular) {
  const n = typeof nombre === 'string' ? nombre.replace(/[\u0000-\u001f\u007f-\u009f<>&]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) : '';
  const c = typeof celular === 'string' ? celular.slice(0, 40).replace(/[\s+\-()]/g, '') : '';
  const cel = /^\d{8,15}$/.test(c) ? c : '';
  if (n === '' && cel === '') return null;
  const out = {};
  if (n !== '') out.nombre = n;
  if (cel !== '') out.celular = cel;
  return out;
}
