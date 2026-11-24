// Pruebas del Bloque 3 contra el Odoo real. Escribe en Odoo SOLO ajustes de existencias de productos NCHP-
// (se restauran al final). No toca NovuChat.
import { readFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { rpc, desdeEntorno } from './odoo.mjs';
import { aItem, diferencias } from './lector.mjs';
Object.assign(process.env, Object.fromEntries(readFileSync(new URL('./.env', import.meta.url), 'utf8').split('\n').filter(Boolean).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])));
const { url, db, user, key } = desdeEntorno();
const uid = (await rpc(url, 'common', 'authenticate', [db, user, key, {}])).result;
const call = async (m, f, a, k = {}) => (await rpc(url, 'object', 'execute_kw', [db, uid, key, m, f, a, k])).result;
const leer = async () => (await call('product.product', 'search_read', [[['default_code', '=like', 'NCHP-%'], ['active', 'in', [true, false]]]], { fields: ['default_code', 'name', 'list_price', 'categ_id', 'active', 'write_date', 'detailed_type', 'free_qty', 'qty_available'] })).map(aItem);
const ok = (n, c) => console.log(c ? 'OK  ' : 'FALLA', n);

const base = (await leer()).filter(i => i.activo);
// 1) Cambio de stock en Odoo → el lector lo detecta
const hd = (await call('product.product', 'search_read', [[['default_code', '=', 'NCHP-001']]], { fields: ['id', 'free_qty'] }))[0];
const loc = (await call('stock.warehouse', 'search_read', [[]], { fields: ['lot_stock_id'], limit: 1 }))[0].lot_stock_id[0];
try {
  const q = await call('stock.quant', 'create', [{ product_id: hd.id, location_id: loc, inventory_quantity: 20 }]);
  await call('stock.quant', 'action_apply_inventory', [[q]]);
  const d = diferencias((await leer()).filter(i => i.activo), base);
  ok('cambio de stock 25→20 detectado', d.length === 1 && d[0].cambios?.stock?.[0] === 25 && d[0].cambios.stock[1] === 20);
  const q2 = await call('stock.quant', 'create', [{ product_id: hd.id, location_id: loc, inventory_quantity: 25 }]);
  await call('stock.quant', 'action_apply_inventory', [[q2]]);
  console.log('   (stock restaurado a', (await call('product.product', 'read', [[hd.id], ['free_qty']]))[0].free_qty, ')');
} catch (e) { console.log('NOTA ajuste de stock con el usuario de integración:', e.message.split('\n')[0]); }
// 2) archivado → «retirar»
const todos = await leer();
const queso = todos.find(i => i.codigo === 'NCHP-005');
ok('archivado NCHP-005 llega con activo=false', queso && queso.activo === false);
const d2 = diferencias(todos, [{ ...queso, activo: true }]);
ok('archivado presente en catálogo → «retirar»', d2.some(x => x.accion === 'retirar'));
// sin control: sin campo stock
ok('consumible y servicio SIN campo stock (no 0)', todos.filter(i => ['NCHP-006', 'NCHP-015'].includes(i.codigo)).every(i => !('stock' in i)));
ok('stock 0 conserva 0 numérico', todos.find(i => i.codigo === 'NCHP-003').stock === 0);
// 3) clave inválida → conserva, avisa, código 2
const r = spawnSync('node', ['lector.mjs'], { env: { ...process.env, ODOO_KEY: 'clave-invalida' }, encoding: 'utf8', cwd: new URL('.', import.meta.url).pathname });
ok('clave inválida: aviso y sin cambios (salida 2)', r.status === 2 && /AVISO/.test(r.stdout));
const r2 = spawnSync('node', ['lector.mjs'], { env: { ...process.env, ODOO_URL: 'https://odoo-inexistente.duckdns.org' }, encoding: 'utf8', cwd: new URL('.', import.meta.url).pathname });
ok('Odoo inalcanzable: aviso y sin cambios (salida 2)', r2.status === 2 && /AVISO/.test(r2.stdout));
// 4) límite del plan
const r3 = spawnSync('node', ['lector.mjs', '--limite', '5', '--contra', '.estado-vacio.json'], { env: process.env, encoding: 'utf8', cwd: new URL('.', import.meta.url).pathname });
ok('límite 5: avisa y no pasa de 5 crear', /superan el límite/.test(r3.stdout) && /5 crear/.test(r3.stdout));
// 5) cadencia: 20 llamadas seguidas
const t0 = Date.now(); let fallas = 0, ms = [];
for (let i = 0; i < 20; i++) { try { ms.push((await rpc(url, 'object', 'execute_kw', [db, uid, key, 'product.product', 'search_count', [[]]])).ms); } catch { fallas++; } }
console.log(`CADENCIA 20 llamadas seguidas: ${((Date.now() - t0) / 1000).toFixed(1)} s, fallas ${fallas}, ms promedio ${Math.round(ms.reduce((a, b) => a + b, 0) / ms.length)}, máx ${Math.max(...ms)}`);
