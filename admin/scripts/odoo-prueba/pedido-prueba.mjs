// Bloque 5: valida el diseño §12 contra Odoo 17: cotización en borrador con client_order_ref = id del pedido,
// sin duplicar en el reintento, lectura de vuelta; y (con --confirmar) confirma para ver bajar free_qty y la cancela.
import { readFileSync } from 'node:fs';
import { rpc, desdeEntorno } from './odoo.mjs';
import { aItem, diferencias } from './lector.mjs';
Object.assign(process.env, Object.fromEntries(readFileSync(new URL('./.env', import.meta.url), 'utf8').split('\n').filter(Boolean).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])));
const { url, db, user, key } = desdeEntorno();
const uid = (await rpc(url, 'common', 'authenticate', [db, user, key, {}])).result;
const call = async (m, f, a, k = {}) => (await rpc(url, 'object', 'execute_kw', [db, uid, key, m, f, a, k])).result;
const REF = 'NCH-PRUEBA-0001';
const confirmar = process.argv.includes('--confirmar');
const stock = async () => (await call('product.product', 'search_read', [[['default_code', '=', 'NCHP-002']]], { fields: ['id', 'qty_available', 'free_qty'] }))[0];
const prod = await stock();
console.log('antes: físico', prod.qty_available, 'libre', prod.free_qty);

async function crearSiNoExiste() {
  const ya = await call('sale.order', 'search', [[['client_order_ref', '=', REF]]]);
  if (ya.length) return { id: ya[0], creado: false };
  let p = (await call('res.partner', 'search', [[['name', '=', 'Cliente WhatsApp (prueba)']]]))[0];
  if (!p) p = await call('res.partner', 'create', [{ name: 'Cliente WhatsApp (prueba)', phone: '+59100000000' }]);
  const id = await call('sale.order', 'create', [{ partner_id: p, client_order_ref: REF, order_line: [[0, 0, { product_id: prod.id, product_uom_qty: 3 }]] }]);
  return { id, creado: true };
}
const a = await crearSiNoExiste();
const b = await crearSiNoExiste(); // reintento
const n = await call('sale.order', 'search_count', [[['client_order_ref', '=', REF]]]);
const so = (await call('sale.order', 'read', [[a.id], ['name', 'state', 'client_order_ref', 'amount_total', 'order_line']]))[0];
console.log(`1.er intento creado=${a.creado} | reintento creado=${b.creado} | cotizaciones con esa referencia: ${n}`);
console.log('leída de vuelta:', JSON.stringify(so));

if (confirmar) {
  const base = (await call('product.product', 'search_read', [[['default_code', '=like', 'NCHP-%'], ['active', 'in', [true, false]]]], { fields: ['default_code', 'name', 'list_price', 'categ_id', 'active', 'write_date', 'detailed_type', 'free_qty'] })).map(aItem).filter(i => i.activo);
  try { await call('sale.order', 'action_confirm', [[a.id]]); } catch (e) { console.log('action_confirm:', e.message.split('\n')[0]); }
  const desp = await stock();
  console.log('tras confirmar: físico', desp.qty_available, 'libre', desp.free_qty, '| estado', (await call('sale.order', 'read', [[a.id], ['state']]))[0].state);
  const ahora = (await call('product.product', 'search_read', [[['default_code', '=like', 'NCHP-%'], ['active', 'in', [true, false]]]], { fields: ['default_code', 'name', 'list_price', 'categ_id', 'active', 'write_date', 'detailed_type', 'free_qty'] })).map(aItem).filter(i => i.activo);
  console.log('lector detecta:', JSON.stringify(diferencias(ahora, base)));
  try { await call('sale.order', '_action_cancel', [[a.id]]); } catch { try { await call('sale.order', 'action_cancel', [[a.id]]); } catch (e) { console.log('cancelar:', e.message.split('\n')[0]); } }
  console.log('tras cancelar: libre', (await stock()).free_qty, '| estado', (await call('sale.order', 'read', [[a.id], ['state']]))[0].state);
}
