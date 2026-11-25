// Prueba de SINCRONIZACIÓN Odoo → Demo B (tenant demo-venta). Compara Odoo con el catálogo VIVO y aplica solo
// diferencias de precio, stock y retiro (activo:false). Sin --aplicar solo muestra. Idempotente por movimiento.
//   GOOGLE_APPLICATION_CREDENTIALS=… node sincronizar.mjs [--aplicar]
import { readFileSync } from 'node:fs';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { rpc, desdeEntorno } from './odoo.mjs';
import { aItem } from './lector.mjs';
Object.assign(process.env, Object.fromEntries(readFileSync(new URL('./.env', import.meta.url), 'utf8').split('\n').filter(Boolean).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])));
const aplicar = process.argv.includes('--aplicar');
const idDe = n => n.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const { url, db: odb, user, key } = desdeEntorno();
const uid = (await rpc(url, 'common', 'authenticate', [odb, user, key, {}])).result;
if (!uid) { console.log('AVISO: Odoo no autentica; no se cambia nada.'); process.exit(2); }
const r = await rpc(url, 'object', 'execute_kw', [odb, uid, key, 'product.product', 'search_read', [[['default_code', '=like', 'NCHP-%'], ['active', 'in', [true, false]], ['sale_ok', '=', true]]], { fields: ['default_code', 'name', 'list_price', 'categ_id', 'active', 'write_date', 'detailed_type', 'free_qty'] }]);
if (r.error) { console.log('AVISO: Odoo falló; no se cambia nada.'); process.exit(2); }
const items = r.result.map(aItem);
initializeApp({ projectId: 'novuchat-demo' });
const fs = getFirestore(), col = fs.collection('tenants/demo-venta/catalogo');
for (const o of items) {
  const id = idDe(o.nombre), ref = col.doc(id), snap = await ref.get();
  if (!snap.exists) { console.log('sin ítem en Demo B (no creo):', id); continue; }
  const a = snap.data(), cambios = {};
  if (!o.activo && a.activo !== false) cambios.activo = false;
  if (o.activo && a.activo === false) cambios.activo = true;
  if (o.activo && a.precio !== o.precio) cambios.precio = o.precio;
  if (o.activo && typeof o.stock === 'number' && a.stock !== o.stock) cambios.stock = o.stock;
  if (!Object.keys(cambios).length) continue;
  console.log(id, JSON.stringify(Object.fromEntries(Object.entries(cambios).map(([k, v]) => [k, [a[k] ?? null, v]]))));
  if (!aplicar) continue;
  await fs.runTransaction(async tx => {
    const cur = (await tx.get(ref)).data();
    const upd = { ...cambios, actualizadoPor: 'prueba-odoo', actualizadoEn: FieldValue.serverTimestamp() };
    if ('stock' in cambios) {
      const refMov = fs.doc(`tenants/demo-venta/movimientosStock/odoo-sync__${id}__${o.stock}`);
      if ((await tx.get(refMov)).exists) { delete upd.stock; } else {
        tx.create(refMov, { itemId: id, nombre: cur.nombre, delta: o.stock - (typeof cur.stock === 'number' ? cur.stock : 0), motivo: 'ajuste', referencia: 'odoo-prueba', saldo: o.stock, por: 'prueba-odoo', fecha: FieldValue.serverTimestamp() });
      }
    }
    tx.update(ref, upd);
  });
  console.log('  aplicado');
}
console.log(aplicar ? 'LISTO' : 'Seco: nada escrito (use --aplicar)');
await fs.terminate(); process.exit(0);
