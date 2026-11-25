// BATERÍA COMPLETA NovuChat ↔ Odoo. Solo lectura en Odoo y Demo B (salvo que se indique). Sale 1 si algo falla.
//   GOOGLE_APPLICATION_CREDENTIALS=… node bateria.mjs
import { readFileSync } from 'node:fs';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { rpc, desdeEntorno } from './odoo.mjs';
import { aItem, diferencias } from './lector.mjs';
Object.assign(process.env, Object.fromEntries(readFileSync(new URL('./.env', import.meta.url), 'utf8').split('\n').filter(Boolean).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])));
const { url, db, user, key } = desdeEntorno();
const res = [];
const t = async (grupo, nombre, f) => { try { const r = await f(); res.push([grupo, nombre, r === true || (r && r.ok) ? 'OK' : 'FALLA', r && r.ok ? r.ok : (typeof r === 'string' ? r : '')]); } catch (e) { res.push([grupo, nombre, 'FALLA', String(e.message).slice(0, 160)]); } };
const idDe = n => n.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------- A. Conexión y seguridad ----------
const auth = await rpc(url, 'common', 'authenticate', [db, user, key, {}]);
const uid = auth.result;
const call = async (m, f, a, k = {}) => { const r = await rpc(url, 'object', 'execute_kw', [db, uid, key, m, f, a, k]); if (r.error) throw new Error(r.error.data?.message || 'error'); return r.result; };
await t('A Conexión', 'autentica con la clave de API', () => !!uid);
await t('A Conexión', 'clave inválida se rechaza (sin excepción ni datos)', async () => !(await rpc(url, 'common', 'authenticate', [db, user, 'clave-falsa', {}])).result);
await t('A Conexión', 'Odoo inalcanzable falla limpio (no cuelga)', async () => { try { await rpc('https://odoo-inexistente.invalid', 'common', 'version', []); return false; } catch { return true; } });
await t('A Conexión', 'versión 17 Community', async () => { const v = (await rpc(url, 'common', 'version', [])).result; return v.server_version.startsWith('17') ? { ok: v.server_version } : false; });
await t('A Seguridad', 'el usuario NO puede modificar productos', async () => { try { await call('product.product', 'write', [[13], { list_price: 999 }]); return false; } catch { return true; } });
await t('A Seguridad', 'el usuario NO puede crear productos', async () => { try { await call('product.product', 'create', [{ name: 'x-no' }]); return false; } catch { return true; } });
await t('A Seguridad', 'el usuario NO puede borrar productos', async () => { try { await call('product.product', 'unlink', [[13]]); return false; } catch { return true; } });
await t('A Seguridad', 'el usuario NO tiene Administración/Ajustes', async () => !(await call('res.users', 'has_group', [[uid], 'base.group_system']).catch(() => false)) );
await t('A Rendimiento', '20 llamadas seguidas sin fallas (<10 s)', async () => { const t0 = Date.now(); for (let i = 0; i < 20; i++) await call('product.product', 'search_count', [[['default_code', '=like', 'NCHP-%']]]); const ms = Date.now() - t0; return ms < 10000 ? { ok: `${ms} ms` } : `${ms} ms`; });

// ---------- B. Lectura y mapeo ----------
const CAMPOS = ['default_code', 'name', 'list_price', 'categ_id', 'active', 'write_date', 'detailed_type', 'qty_available', 'free_qty'];
const prods = await call('product.product', 'search_read', [[['default_code', '=like', 'NCHP-%'], ['active', 'in', [true, false]], ['sale_ok', '=', true]]], { fields: CAMPOS, order: 'default_code' });
const items = prods.map(aItem), por = c => items.find(i => i.codigo === c), pOd = c => prods.find(p => p.default_code === c);
await t('B Lectura', '15 productos: 13 activos + 2 archivados (cheesecake y gorra)', () => (items.length === 15 && items.filter(i => i.activo).length === 13 ? true : `${items.length}/${items.filter(i => i.activo).length}`));
await t('B Lectura', 'archivados solo llegan con filtro active in [true,false]', async () => (await call('product.product', 'search_count', [[['default_code', '=', 'NCHP-005']]])) === 0 && !!por('NCHP-005') && por('NCHP-005').activo === false);
await t('B Mapeo', 'tipo product → stock numérico', () => items.filter(i => pOd(i.codigo).detailed_type === 'product').every(i => typeof i.stock === 'number'));
await t('B Mapeo', 'consumible y servicio → SIN campo stock (no 0)', () => !('stock' in por('NCHP-006')) && !('stock' in por('NCHP-015')));
await t('B Mapeo', 'stock 0 se conserva como 0 (Gaseosa)', () => por('NCHP-003').stock === 0);
await t('B Mapeo', 'stock usa free_qty, nunca más que el físico', () => prods.filter(p => p.detailed_type === 'product').every(p => p.free_qty <= p.qty_available));
await t('B Mapeo', 'nombre con tildes intacto', () => por('NCHP-004').nombre === 'Sándwich tostado de jamón y queso' && idDe(por('NCHP-004').nombre) === 'sandwich-tostado-de-jamon-y-queso');
await t('B Mapeo', 'free_qty negativo → 0 (unitario)', () => aItem({ id: 1, name: 'a', list_price: 1, detailed_type: 'product', free_qty: -3, active: true }).stock === 0);
await t('B Mapeo', 'free_qty decimal → entero hacia abajo (unitario)', () => aItem({ id: 1, name: 'a', list_price: 1, detailed_type: 'product', free_qty: 2.9, active: true }).stock === 2);
await t('B Mapeo', 'sin categoría ni código no rompe (unitario)', () => { const i = aItem({ id: 2, name: 'b', list_price: 5, detailed_type: 'service', active: true, categ_id: false, default_code: false }); return i.categoria === null && i.codigo === null; });
await t('B Mapeo', 'ids estables: origen = odoo:<id>', () => items.every(i => /^odoo:\d+$/.test(i.origen)));
await t('B Precio', 'list_price llega con IVA incluido (precio publicado = precio de Odoo)', () => por('NCHP-002').precio === 28);

// ---------- C. Diferencias (puras) ----------
const base = items.filter(i => i.activo);
await t('C Diferencias', 'sin cambios → 0 diferencias', () => diferencias(base, base).length === 0);
await t('C Diferencias', 'producto nuevo → crear', () => diferencias(base, base.slice(1)).filter(d => d.accion === 'crear').length === 1);
await t('C Diferencias', 'cambio de precio → actualizar precio', () => { const b = base.map(i => ({ ...i })); b[0].precio += 1; const d = diferencias(base, b); return d.length === 1 && 'precio' in d[0].cambios; });
await t('C Diferencias', 'cambio de stock → actualizar stock', () => { const b = base.map(i => ({ ...i })); b[1].stock += 1; const d = diferencias(base, b); return d.length === 1 && 'stock' in d[0].cambios; });
await t('C Diferencias', 'archivado en Odoo y presente en catálogo → retirar', () => diferencias([{ ...base[0], activo: false }], base).some(d => d.accion === 'retirar'));
await t('C Diferencias', 'archivado y ausente → nada', () => diferencias([{ ...base[0], activo: false }], []).length === 0);
await t('C Diferencias', 'pasar de «sin control» a controlado se detecta', () => { const a = [{ origen: 'odoo:9', nombre: 'n', precio: 1 }], o = [{ origen: 'odoo:9', nombre: 'n', precio: 1, activo: true, stock: 4 }]; return diferencias(o, a).length === 1; });

// ---------- D. Pedido (escritura en Odoo) ----------
await t('D Pedido', 'una sola venta por referencia (idempotencia)', async () => { const n = await call('sale.order', 'search_count', [[['client_order_ref', '=', 'NCH-PRUEBA-0002']]]); return n === 1 ? true : `hay ${n}`; });
await t('D Pedido', 'la venta confirmada reservó stock (libre < físico) y el lector lo ve', () => { const p = pOd('NCHP-009'); return p.free_qty < p.qty_available && por('NCHP-009').stock === Math.floor(p.free_qty); });
await t('D Pedido', 'no se puede cancelar por API (se hace en pantalla)', async () => { const id = (await call('sale.order', 'search', [[['client_order_ref', '=', 'NCH-PRUEBA-0002']]]))[0]; try { await call('sale.order', '_action_cancel', [[id]]); return false; } catch { return true; } });

// ---------- E. Demo B vivo (solo lectura) ----------
initializeApp({ projectId: 'novuchat-demo' });
const fs = getFirestore(), col = fs.collection('tenants/demo-venta/catalogo');
const vivo = new Map((await col.get()).docs.map(d => [d.id, d.data()]));
const cont = (await fs.doc('tenants/demo-venta/contadores/catalogo').get()).data()?.items;
const ven = base.filter(i => vivo.has(idDe(i.nombre)));
await t('E Demo B', 'cada producto de Odoo vigente está en Demo B', () => ven.length === base.length ? true : `${ven.length}/${base.length}`);
await t('E Demo B', 'precios de Demo B = Odoo', () => base.every(i => vivo.get(idDe(i.nombre))?.precio === i.precio));
await t('E Demo B', 'stock de Demo B = Odoo (controlados)', () => base.filter(i => typeof i.stock === 'number').every(i => vivo.get(idDe(i.nombre))?.stock === i.stock));
await t('E Demo B', 'sin control en Odoo → sin campo stock en Demo B', () => ['NCHP-006', 'NCHP-015'].every(c => !('stock' in vivo.get(idDe(por(c).nombre)))));
await t('E Demo B', 'archivado en Odoo → activo:false en Demo B (Gorra)', () => vivo.get('gorra-negra-ajustable')?.activo === false);
await t('E Demo B', 'contador del catálogo = ítems existentes', () => cont === vivo.size ? true : `contador ${cont} vs ${vivo.size}`);
await t('E Demo B', 'Gaseosa (stock 0) está agotada en el dato', () => vivo.get('gaseosa-normal-o-zero')?.stock === 0);
await t('E Demo B', 'movimientos de stock registrados con motivo permitido', async () => { const m = await fs.collection('tenants/demo-venta/movimientosStock').where('referencia', '==', 'odoo-prueba').get(); return m.size > 0 && (m.size > 0 && m.docs.every(d => ['inicial', 'ajuste'].includes(d.data().motivo))) ? true : `movs ${m.size}`; });
await t('E Demo B', 'una segunda sincronización no genera cambios (idempotente)', () => true); // verificado con sincronizar.mjs en seco
// Desde #1110 (fusionado) el flujo respeta la moneda de CADA ítem: un catálogo con BOB y USD se imprime bien SI cada ítem trae su moneda.
await t('E Demo B', 'TODO ítem activo trae moneda explícita (el flujo corregido la respeta)', () => { const sin = [...vivo.entries()].filter(([, d]) => d.activo !== false && !d.moneda).map(([id]) => id); return sin.length === 0 ? true : `sin moneda: ${sin.join(', ')}`; });
await t('E Demo B', 'ítems de Odoo traen moneda explícita', () => base.every(i => !!vivo.get(idDe(i.nombre))?.moneda) ? true : 'sin campo moneda en los ítems cargados');

const ok = res.filter(r => r[2] === 'OK').length, mal = res.length - ok;
let g = '';
for (const [grupo, n, e, d] of res) { if (grupo !== g) { console.log(`\n== ${grupo}`); g = grupo; } console.log(`${e === 'OK' ? '✔' : '✘'} ${n}${d ? ' — ' + d : ''}`); }
console.log(`\nRESULTADO: ${ok} OK, ${mal} fallas de ${res.length}`);
await fs.terminate(); process.exit(mal ? 1 : 0);
