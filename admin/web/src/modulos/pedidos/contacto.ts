/**
 * Nombre y celular de quien recibe o retira el pedido (pedidos de WhatsApp). El servidor ya los sanea; aquí se
 * vuelven a acotar antes de mostrarlos. Pura. Sin nada válido devuelve null.
 */
export function contactoDelPedido(v: unknown): { nombre?: string; celular?: string } | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const c = v as Record<string, unknown>;
  const nombre = typeof c['nombre'] === 'string'
    ? c['nombre'].slice(0, 200).replace(/[\u0000-\u001f\u007f-\u009f<>&]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)
    : '';
  const crudo = typeof c['celular'] === 'string' ? c['celular'].slice(0, 40).replace(/[\s+\-()]/g, '') : '';
  const celular = /^\d{8,15}$/.test(crudo) ? crudo : '';
  if (nombre === '' && celular === '') return null;
  return { ...(nombre ? { nombre } : {}), ...(celular ? { celular } : {}) };
}
