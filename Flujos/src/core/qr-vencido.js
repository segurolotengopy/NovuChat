// ¿El QR del cobro REAL ya venció? MISMO criterio que la Function `imagenDeCobro` (modulos/cobros/cobro.ts, `finDelDiaBoliviano`): `venceEl` (`aaaa-mm-dd`)
// vale hasta las 23:59:59 de ESE día en Bolivia (UTC-4 fijo) y está vencido si ese instante ya pasó (`<=`). Sin fecha, o con una que no tiene el formato exacto,
// NO está vencido: el servidor tampoco bloquea la imagen en ese caso. `ahoraMs` es el del turno (nunca el reloj suelto). Solo aplica al modo real.
// COPIA PENDIENTE: el módulo venta-digital (`modulos/venta-digital/cobro.js`, PR #1453) y venta mínima declaran la misma función; para quitarla, sus armados tienen que incluir este archivo.
function cbQrVencido(cobro, ahoraMs) {
  const c = cobro && typeof cobro === 'object' ? cobro : {};
  if (c.modo !== 'real') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(typeof c.venceEl === 'string' ? c.venceEl : '');
  if (!m) return false;
  const finDelDia = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 23, 59, 59) + 4 * 3600000;
  const ahora = Number(ahoraMs);
  if (!Number.isFinite(finDelDia) || !Number.isFinite(ahora)) return false;
  return finDelDia <= ahora;
}
