// Bloque 3: LECTOR DE PRUEBA (solo lectura). Lee productos de Odoo 17, los convierte a la forma de un
// ítem del catálogo de NovuChat y muestra el cambio que HARÍA. No escribe en Odoo ni en NovuChat.
//   stock numérico = se controla; AUSENTE = no se controla (nunca 0).
// Uso: node lector.mjs [--contra catalogo.json] [--limite N]
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { rpc, desdeEntorno } from './odoo.mjs';

const aqui = p => new URL(p, import.meta.url);
process.env = { ...Object.fromEntries(readFileSync(aqui('./.env'), 'utf8').split('\n').filter(Boolean).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])), ...process.env }; // lo del entorno manda
const args = process.argv.slice(2);
const arg = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const LIMITE = Number(arg('--limite', 20)); // límite del plan del tenant (20/100/500)
const ESTADO = aqui('./.estado-lector.json');

const { url, db, user, key } = desdeEntorno();
const CAMPOS = ['default_code', 'name', 'list_price', 'categ_id', 'active', 'write_date', 'detailed_type', 'qty_available', 'free_qty', 'virtual_available'];

/** Convierte un producto de Odoo a un ítem de NovuChat. `stock` solo si Odoo lo controla. */
export function aItem(p) {
  const item = {
    origen: `odoo:${p.id}`, codigo: p.default_code || null, nombre: p.name, categoria: p.categ_id ? p.categ_id[1] : null,
    precio: p.list_price, odooWriteDate: p.write_date, activo: p.active,
  };
  if (p.detailed_type === 'product') item.stock = Math.max(0, Math.floor(p.free_qty)); // free_qty = libre para vender
  return item; // consumible o servicio: SIN campo stock = no se controla
}

/** Cambio que haría contra el catálogo actual. Un ítem que Odoo ya no devuelve activo → «retirar». */
export function diferencias(items, actual) {
  const out = [];
  const porOrigen = new Map(actual.map(a => [a.origen, a]));
  for (const it of items) {
    const a = porOrigen.get(it.origen);
    if (!it.activo) { if (a) out.push({ accion: 'retirar', origen: it.origen, nombre: it.nombre }); continue; }
    if (!a) { out.push({ accion: 'crear', origen: it.origen, nombre: it.nombre, stock: it.stock ?? 'sin control' }); continue; }
    const c = {};
    for (const k of ['nombre', 'categoria', 'precio', 'stock']) if (a[k] !== it[k]) c[k] = [a[k] ?? 'sin control', it[k] ?? 'sin control'];
    if (Object.keys(c).length) out.push({ accion: 'actualizar', origen: it.origen, nombre: it.nombre, cambios: c });
  }
  return out;
}

async function leerOdoo() {
  const a = await rpc(url, 'common', 'authenticate', [db, user, key, {}]);
  if (!a.result) throw new Error('clave inválida o usuario sin acceso');
  const r = await rpc(url, 'object', 'execute_kw', [db, a.result, key, 'product.product', 'search_read',
    [[['default_code', '=like', 'NCHP-%'], ['active', 'in', [true, false]], ['sale_ok', '=', true]]], { fields: CAMPOS, order: 'default_code' }]);
  return { productos: r.result, ms: r.ms };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const actual = arg('--contra') ? JSON.parse(readFileSync(arg('--contra'), 'utf8')) : (existsSync(ESTADO) ? JSON.parse(readFileSync(ESTADO, 'utf8')) : []);
  let items;
  try {
    const { productos, ms } = await leerOdoo();
    items = productos.map(aItem);
    console.log(`Odoo respondió: ${items.length} productos en ${ms} ms`);
  } catch (e) {
    // Odoo caído o clave inválida: se CONSERVA el último valor y se avisa. Nunca todo en cero.
    console.log(`AVISO: no se pudo leer Odoo (${e.message}). Se conserva el catálogo actual (${actual.length} ítems); no se cambia nada.`);
    process.exit(2);
  }
  const vivos = items.filter(i => i.activo);
  if (vivos.length > LIMITE) { console.log(`AVISO: ${vivos.length} productos superan el límite del plan (${LIMITE}); se cargan solo los primeros ${LIMITE}.`); }
  const recorte = vivos.slice(0, LIMITE).concat(items.filter(i => !i.activo));
  const d = diferencias(recorte, actual);
  console.log(JSON.stringify(d, null, 1));
  console.log(`Resumen: ${d.length} cambios (${d.filter(x => x.accion === 'crear').length} crear, ${d.filter(x => x.accion === 'actualizar').length} actualizar, ${d.filter(x => x.accion === 'retirar').length} retirar). NADA se escribió.`);
  writeFileSync(ESTADO, JSON.stringify(recorte.filter(i => i.activo), null, 1));
}
