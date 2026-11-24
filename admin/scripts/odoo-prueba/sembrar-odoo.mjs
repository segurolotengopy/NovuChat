// Bloque 2: siembra el catálogo de PRUEBA en el Odoo de Andres (17.0 Community). Idempotente.
// Sin --aplicar solo muestra qué haría. Cada producto lleva default_code NCHP-xxx para
// reconocerlo y deshacerlo:  node sembrar-odoo.mjs --deshacer --aplicar  (archiva todos los NCHP-).
import { readFileSync } from 'node:fs';
import { rpc, desdeEntorno } from './odoo.mjs';

Object.assign(process.env, Object.fromEntries(readFileSync(new URL('./.env', import.meta.url), 'utf8').split('\n').filter(Boolean).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])));
const { url, db, user, key } = desdeEntorno();
const aplicar = process.argv.includes('--aplicar');
const deshacer = process.argv.includes('--deshacer');

const uid = (await rpc(url, 'common', 'authenticate', [db, user, key, {}])).result;
const call = async (model, method, args, kw = {}) => (await rpc(url, 'object', 'execute_kw', [db, uid, key, model, method, args, kw])).result;

// [código, nombre, categoría, precio, existencias | null = sin control, tipo, archivado]
const P = [
  ['NCHP-001', 'Hamburguesa doble', 'Gastronomía', 35, 25, 'product'],
  ['NCHP-002', 'Hamburguesa clásica', 'Gastronomía', 28, 40, 'product'],
  ['NCHP-003', 'Gaseosa (normal o zero)', 'Gastronomía', 8, 0, 'product'], // borde: stock 0
  ['NCHP-004', 'Sándwich tostado de jamón y queso', 'Gastronomía', 18, 15, 'product'], // borde: tildes
  ['NCHP-005', 'Porción de cheesecake', 'Gastronomía', 20, 8, 'product', true], // borde: archivado
  ['NCHP-006', 'Jugo natural de frutilla', 'Gastronomía', 12, null, 'consu'], // borde: sin control
  ['NCHP-007', 'Chaqueta negra (S, M, L)', 'Retail', 180, 12, 'product'],
  ['NCHP-008', 'Audífonos inalámbricos', 'Retail', 95, 30, 'product'],
  ['NCHP-009', 'Parlante bluetooth portátil', 'Retail', 220, 5, 'product'],
  ['NCHP-010', 'Polera básica blanca (S, M, L)', 'Retail', 85, 40, 'product'],
  ['NCHP-011', 'Gorra negra ajustable', 'Retail', 65, 18, 'product'],
  ['NCHP-012', 'Taza de cerámica', 'Retail', 45, 60, 'product'],
  ['NCHP-013', 'Mochila urbana', 'Accesorios', 165, 14, 'product'],
  ['NCHP-014', 'Chuspa (bandolera andina)', 'Accesorios', 43, 9, 'product'],
  ['NCHP-015', 'Envío a domicilio', 'Accesorios', 15, null, 'service'], // borde: servicio
];

if (deshacer) {
  const ids = await call('product.product', 'search', [[['default_code', '=like', 'NCHP-%'], ['active', 'in', [true, false]]]]);
  console.log(`Archivaría ${ids.length} productos NCHP-`);
  if (aplicar && ids.length) await call('product.product', 'write', [ids, { active: false }]);
  process.exit(0);
}

const wh = (await call('stock.warehouse', 'search_read', [[]], { fields: ['name', 'lot_stock_id'], limit: 1 }))[0];
console.log('almacén', wh.name, 'ubicación', wh.lot_stock_id[1]);

const catId = async nombre => {
  const f = await call('product.category', 'search', [[['name', '=', nombre]]], { limit: 1 });
  if (f.length) return f[0];
  return aplicar ? call('product.category', 'create', [{ name: nombre }]) : -1;
};

for (const [code, name, cat, price, qty, type, archived] of P) {
  const ex = await call('product.product', 'search_read', [[['default_code', '=', code], ['active', 'in', [true, false]]]], { fields: ['id'], limit: 1 });
  let pid = ex[0]?.id;
  if (pid) { console.log('ya existe', code, name); }
  else if (!aplicar) { console.log('crearía', code, name, cat, price, qty ?? 'sin control', type); continue; }
  else {
    const vals = { name, default_code: code, list_price: price, categ_id: await catId(cat), detailed_type: type, sale_ok: true };
    if (type === 'product') vals.is_storable = undefined; // 17: el seguimiento lo da detailed_type='product'
    delete vals.is_storable;
    pid = await call('product.product', 'create', [vals]);
    console.log('creado', code, name, '→ id', pid);
  }
  if (aplicar && qty !== null && type === 'product') {
    const q = await call('stock.quant', 'create', [{ product_id: pid, location_id: wh.lot_stock_id[0], inventory_quantity: qty }]);
    await call('stock.quant', 'action_apply_inventory', [[q]]);
  }
  if (aplicar && archived) await call('product.product', 'write', [[pid], { active: false }]);
}
console.log(aplicar ? 'LISTO' : 'Simulación: nada se escribió (use --aplicar)');
