// Prueba de sincronización: hace 3 cambios REALES en Odoo (datos NCHP-): precio, archivar y una venta que baja el stock libre.
//   node cambiar-odoo.mjs [--aplicar]      Deshacer: --deshacer --aplicar (devuelve precio y reactiva; la venta queda cancelada a mano)
import { readFileSync } from 'node:fs';
import { rpc, desdeEntorno } from './odoo.mjs';
Object.assign(process.env, Object.fromEntries(readFileSync(new URL('./.env', import.meta.url), 'utf8').split('\n').filter(Boolean).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])));
const { url, db, user, key } = desdeEntorno();
const aplicar = process.argv.includes('--aplicar'), deshacer = process.argv.includes('--deshacer');
const uid = (await rpc(url, 'common', 'authenticate', [db, user, key, {}])).result;
const call = async (m, f, a, kw = {}) => { const r = await rpc(url, 'object', 'execute_kw', [db, uid, key, m, f, a, kw]); if (r.error) throw new Error(JSON.stringify(r.error.data?.message ?? r.error)); return r.result; };
const pid = async c => (await call('product.product', 'search', [[['default_code', '=', c], ['active', 'in', [true, false]]]], { limit: 1 }))[0];
const sand = await pid('NCHP-004'), gorra = await pid('NCHP-011');
console.log(deshacer ? 'DESHACER' : 'CAMBIOS', aplicar ? '(aplica)' : '(seco)');
const cambios = deshacer ? [[sand, { list_price: 18 }], [gorra, { active: true }]] : [[sand, { list_price: 22 }], [gorra, { active: false }]];
for (const [id, v] of cambios) { console.log('write', id, JSON.stringify(v)); if (aplicar) { try { console.log('  ok', await call('product.product', 'write', [[id], v])); } catch (e) { console.log('  FALLÓ:', e.message.slice(0, 200)); } } }
