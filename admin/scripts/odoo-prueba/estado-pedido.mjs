import { readFileSync } from 'node:fs';
import { rpc, desdeEntorno } from './odoo.mjs';
Object.assign(process.env, Object.fromEntries(readFileSync(new URL('./.env', import.meta.url), 'utf8').split('\n').filter(Boolean).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])));
const { url, db, user, key } = desdeEntorno();
const uid = (await rpc(url, 'common', 'authenticate', [db, user, key, {}])).result;
const c = async (m, f, a, k = {}) => (await rpc(url, 'object', 'execute_kw', [db, uid, key, m, f, a, k])).result;
console.log('orden', JSON.stringify(await c('sale.order', 'search_read', [[['client_order_ref', '=', 'NCH-PRUEBA-0001']]], { fields: ['name', 'state'] })));
console.log('NCHP-002', JSON.stringify(await c('product.product', 'search_read', [[['default_code', '=', 'NCHP-002']]], { fields: ['qty_available', 'free_qty'] })));
