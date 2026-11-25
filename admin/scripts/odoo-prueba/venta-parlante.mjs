// Prueba de sincronización: confirma una venta de 2 Parlantes (NCHP-009) para bajar su stock libre. Idempotente por referencia.
import { readFileSync } from 'node:fs';
import { rpc, desdeEntorno } from './odoo.mjs';
Object.assign(process.env, Object.fromEntries(readFileSync(new URL('./.env', import.meta.url), 'utf8').split('\n').filter(Boolean).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])));
const { url, db, user, key } = desdeEntorno();
const uid = (await rpc(url, 'common', 'authenticate', [db, user, key, {}])).result;
const call = async (m, f, a, k = {}) => { const r = await rpc(url, 'object', 'execute_kw', [db, uid, key, m, f, a, k]); if (r.error) throw new Error(JSON.stringify(r.error.data?.message)); return r.result; };
const REF = 'NCH-PRUEBA-0002';
const p = (await call('product.product', 'search_read', [[['default_code', '=', 'NCHP-009']]], { fields: ['id', 'qty_available', 'free_qty'] }))[0];
console.log('antes: físico', p.qty_available, 'libre', p.free_qty);
if ((await call('sale.order', 'search', [[['client_order_ref', '=', REF]]])).length) { console.log('ya existe la venta; no repito'); process.exit(0); }
const cli = (await call('res.partner', 'search', [[['name', '=', 'Cliente WhatsApp (prueba)']]]))[0];
const id = await call('sale.order', 'create', [{ partner_id: cli, client_order_ref: REF, order_line: [[0, 0, { product_id: p.id, product_uom_qty: 2 }]] }]);
await call('sale.order', 'action_confirm', [[id]]);
const d = (await call('product.product', 'read', [[p.id]], { fields: ['qty_available', 'free_qty'] }))[0];
console.log('después: físico', d.qty_available, 'libre', d.free_qty);
