// PRUEBA 1: una compra hecha por NovuChat con QR (cobro SIMULADO) se aplica en Odoo 17:
//   pedido → cotización confirmada → entrega validada (baja el inventario) → factura publicada → pago en el diario Banco (BNK1).
// Idempotente por referencia (client_order_ref = NCH-<id>): cada paso se salta si ya está hecho.
//   node compra-odoo.mjs --pedido pedido-ejemplo-compra.json [--aplicar]
// Reglas de NovuChat: solo cobro SIMULADO (rótulo en la referencia); nunca «pago acreditado»; el OCR de un comprobante no es acreditación.
import { readFileSync } from 'node:fs';
import { rpc, desdeEntorno } from './odoo.mjs';
Object.assign(process.env, Object.fromEntries(readFileSync(new URL('./.env', import.meta.url), 'utf8').split('\n').filter(Boolean).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])));
const args = process.argv.slice(2), aplicar = args.includes('--aplicar');
const pedido = JSON.parse(readFileSync(args[args.indexOf('--pedido') + 1], 'utf8'));
if (pedido.cobro !== 'simulado') { console.log('RECHAZADO: solo se aplica cobro SIMULADO; un cobro real no se concilia con el OCR de un comprobante.'); process.exit(3); }
if (!pedido.qr?.enviado || !pedido.qr?.comprobanteRecibido || !pedido.qr?.datosCoinciden) { console.log('RECHAZADO: no hay QR enviado con comprobante cuyos datos coincidan; no se registra pago.'); process.exit(3); }
const { url, db, user, key } = desdeEntorno();
const uid = (await rpc(url, 'common', 'authenticate', [db, user, key, {}])).result;
const call = async (m, f, a, k = {}) => { const r = await rpc(url, 'object', 'execute_kw', [db, uid, key, m, f, a, k]); if (r.error) throw new Error(String(r.error.data?.message).split('\n')[0]); return r.result; };
const REF = `NCH-${pedido.id}`, ROTULO = 'SIMULADO — demostración, sin cobro real';
const idDe = n => n.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-');
const log = (...a) => console.log(...a);

// 1. Productos por nombre (cada ítem del pedido debe existir y estar activo en Odoo)
const odoo = await call('product.product', 'search_read', [[['sale_ok', '=', true]]], { fields: ['name', 'default_code', 'list_price', 'detailed_type', 'free_qty', 'qty_available'] });
const lineas = pedido.items.map(i => { const p = odoo.find(x => idDe(x.name) === idDe(i.nombre)); if (!p) throw new Error(`Producto inexistente en Odoo: ${i.nombre}`); return { p, i }; });
const stock = async () => Object.fromEntries((await call('product.product', 'read', [lineas.map(l => l.p.id)], { fields: ['name', 'free_qty', 'qty_available'] })).map(x => [x.name, [x.qty_available, x.free_qty]]));
const antes = await stock();
log('Stock antes [físico, libre]:', JSON.stringify(antes));
const sinStock = lineas.filter(l => l.p.detailed_type === 'product' && l.p.free_qty < l.i.cantidad).map(l => l.i.nombre);
if (sinStock.length) { log('RECHAZADO: sin existencias libres en Odoo para', sinStock.join(', ')); process.exit(4); }
const suma = pedido.items.reduce((s, i) => s + i.cantidad * i.precio, 0);
if (suma !== pedido.total) { log(`RECHAZADO: el total del pedido (${pedido.total}) no es la suma de sus líneas (${suma}).`); process.exit(4); }
if (!aplicar) { log('Seco: crearía/continuaría', REF, 'con', lineas.length, 'líneas; total', pedido.total, pedido.moneda, '. Use --aplicar.'); process.exit(0); }

// 2. Cliente (por teléfono)
let cli = (await call('res.partner', 'search', [[['phone', '=', pedido.telefono]]], { limit: 1 }))[0];
if (!cli) cli = await call('res.partner', 'create', [{ name: pedido.nombre, phone: pedido.telefono, comment: 'Creado por NovuChat (prueba)' }]);
// 3. Cotización (una sola por referencia)
let so = (await call('sale.order', 'search', [[['client_order_ref', '=', REF]]], { limit: 1 }))[0];
if (!so) { so = await call('sale.order', 'create', [{ partner_id: cli, client_order_ref: REF, note: `Compra por NovuChat con QR. ${ROTULO}.`, order_line: lineas.map(l => [0, 0, { product_id: l.p.id, product_uom_qty: l.i.cantidad, price_unit: l.i.precio }]) }]); log('cotización creada', so); } else log('cotización ya existía', so);
let s = (await call('sale.order', 'read', [[so], ['state', 'amount_total', 'picking_ids', 'invoice_ids']]))[0];
if (s.state === 'draft') { await call('sale.order', 'action_confirm', [[so]]); log('pedido confirmado'); s = (await call('sale.order', 'read', [[so], ['state', 'amount_total', 'picking_ids', 'invoice_ids']]))[0]; }
if (Math.abs(s.amount_total - pedido.total) > 0.01) log(`AVISO: total en Odoo ${s.amount_total} ≠ total del pedido ${pedido.total} (¿impuestos?).`);
// 4. Entrega: baja el inventario
for (const pk of await call('stock.picking', 'read', [s.picking_ids, ['state', 'name']])) {
  if (pk.state === 'done') { log('entrega ya hecha', pk.name); continue; }
  const mv = await call('stock.move', 'search_read', [[['picking_id', '=', pk.id]]], { fields: ['product_uom_qty'] });
  for (const m of mv) await call('stock.move', 'write', [[m.id], { quantity: m.product_uom_qty, picked: true }]);
  const r = await call('stock.picking', 'button_validate', [[pk.id]], { context: { skip_sms: true, skip_backorder: true } });
  const est = (await call('stock.picking', 'read', [[pk.id], ['state']]))[0].state;
  log('entrega', pk.name, '→ estado', est, typeof r === 'object' ? '(asistente pendiente: ' + (r.res_model || '?') + ')' : '');
  if (est !== 'done') throw new Error('La entrega no quedó hecha: el inventario NO bajó.');
}
// 5. Factura
s = (await call('sale.order', 'read', [[so], ['invoice_ids']]))[0];
let inv = s.invoice_ids[0];
if (!inv) {
  const w = await call('sale.advance.payment.inv', 'create', [{ advance_payment_method: 'delivered' }], { context: { active_model: 'sale.order', active_ids: [so], active_id: so } });
  await call('sale.advance.payment.inv', 'create_invoices', [[w]], { context: { active_model: 'sale.order', active_ids: [so], active_id: so } });
  inv = (await call('sale.order', 'read', [[so], ['invoice_ids']]))[0].invoice_ids[0]; log('factura creada', inv);
}
let f = (await call('account.move', 'read', [[inv], ['state', 'payment_state', 'amount_total', 'name']]))[0];
if (f.state === 'draft') { await call('account.move', 'action_post', [[inv]]); log('factura publicada'); f = (await call('account.move', 'read', [[inv], ['state', 'payment_state', 'amount_total', 'name']]))[0]; }
// 6. Pago simulado en el diario Banco
if (f.payment_state !== 'paid') {
  const bnk = (await call('account.journal', 'search', [[['code', '=', 'BNK1']]], { limit: 1 }))[0];
  const ctx = { active_model: 'account.move', active_ids: [inv] };
  const w = await call('account.payment.register', 'create', [{ journal_id: bnk, amount: f.amount_total, communication: `${REF} · ${ROTULO}` }], { context: ctx });
  await call('account.payment.register', 'action_create_payments', [[w]], { context: ctx });
  log('pago simulado registrado en BNK1');
}
f = (await call('account.move', 'read', [[inv], ['payment_state', 'amount_total', 'name']]))[0];
const despues = await stock();
log('\n== RESULTADO', REF);
log('factura', f.name, '| total', f.amount_total, '| estado de pago:', f.payment_state);
log('stock después [físico, libre]:', JSON.stringify(despues));
const pagos = await call('account.payment', 'search_read', [[['ref', 'ilike', REF]]], { fields: ['name', 'amount', 'journal_id', 'state', 'ref'] }).catch(e => 'sin acceso a account.payment: ' + e.message);
log('pagos:', JSON.stringify(pagos));
