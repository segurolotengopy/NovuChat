// Bloque 4 (PRUEBA): respaldo, existencias y reverso del tenant demo-venta (Demo B). SDK Admin.
//   node demob.mjs --respaldar                 lee y guarda el estado actual (solo lectura)
//   node demob.mjs --stock [--aplicar]         pone existencias de Odoo (movimiento «inicial», idempotente)
//   node demob.mjs --revertir [--aplicar]      restaura el respaldo (borra lo creado, quita stock, devuelve el contador)
// Las ALTAS del catálogo las hace cargar-negocio.mjs (contador y auditoría incluidos).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
const PROYECTO = 'novuchat-demo', TENANT = 'demo-venta';
const args = process.argv.slice(2), aplicar = args.includes('--aplicar');
const RESP = new URL('./.respaldo-demob.json', import.meta.url);
initializeApp({ projectId: PROYECTO });
const db = getFirestore();
const col = db.collection(`tenants/${TENANT}/catalogo`);
const refCont = db.doc(`tenants/${TENANT}/contadores/catalogo`);
const idDe = n => n.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const jsonSeguro = o => JSON.stringify(o, (k, v) => (v && typeof v === 'object' && typeof v.toDate === 'function') ? { __ts: v.toDate().toISOString() } : v, 1);
const salir = async c => { await db.terminate().catch(() => {}); process.exit(c); };

if (args.includes('--respaldar')) {
  if (existsSync(RESP)) { console.log('Ya existe un respaldo; no lo piso.'); await salir(1); }
  const snap = await col.get();
  const cont = await refCont.get();
  writeFileSync(RESP, jsonSeguro({ fecha: new Date().toISOString(), catalogo: Object.fromEntries(snap.docs.map(d => [d.id, d.data()])), contador: cont.exists ? cont.data() : null }));
  console.log(`Respaldo: ${snap.size} ítems, contador`, JSON.stringify(cont.data()?.items));
  await salir(0);
}

if (args.includes('--stock')) {
  const odoo = JSON.parse(readFileSync(new URL('./.estado-lector.json', import.meta.url)));
  for (const o of odoo) {
    const id = idDe(o.nombre);
    if (typeof o.stock !== 'number') { console.log('sin control (no se toca)', id); continue; }
    const ref = col.doc(id), refMov = db.doc(`tenants/${TENANT}/movimientosStock/odoo-prueba__${id}`);
    if (!aplicar) { console.log('pondría stock', id, '=', o.stock); continue; }
    const r = await db.runTransaction(async tx => {
      const [it, mov] = await Promise.all([tx.get(ref), tx.get(refMov)]);
      if (!it.exists) return 'NO EXISTE el ítem';
      if (mov.exists) return 'ya aplicado (idempotente)';
      const antes = typeof it.data().stock === 'number' ? it.data().stock : null;
      tx.update(ref, { stock: o.stock });
      tx.create(refMov, { itemId: id, nombre: it.data().nombre, delta: o.stock - (antes ?? 0), motivo: 'inicial', referencia: 'odoo-prueba', saldo: o.stock, por: 'prueba-odoo', fecha: FieldValue.serverTimestamp() });
      return `stock ${antes ?? 'sin control'} → ${o.stock}`;
    });
    console.log(id, r);
  }
  await salir(0);
}

if (args.includes('--revertir')) {
  if (!existsSync(RESP)) { console.log('No hay respaldo.'); await salir(1); }
  const r = JSON.parse(readFileSync(RESP, 'utf8'));
  const ahora = await col.get();
  const nuevos = ahora.docs.filter(d => !(d.id in r.catalogo)).map(d => d.id);
  const previos = Object.keys(r.catalogo).filter(id => ahora.docs.some(d => d.id === id));
  console.log('borraría (no estaban):', nuevos.join(', ') || '—');
  console.log('restauraría campo stock de:', previos.join(', ') || '—');
  if (!aplicar) { console.log('Seco: nada escrito.'); await salir(0); }
  const movs = await db.collection(`tenants/${TENANT}/movimientosStock`).where('referencia', '==', 'odoo-prueba').get();
  const b = db.batch();
  nuevos.forEach(id => b.delete(col.doc(id)));
  movs.docs.forEach(d => b.delete(d.ref));
  for (const id of previos) { const s = r.catalogo[id].stock; b.update(col.doc(id), { stock: typeof s === 'number' ? s : FieldValue.delete() }); }
  if (r.contador) b.update(refCont, { items: r.contador.items });
  await b.commit();
  console.log('Revertido.');
  await salir(0);
}
console.log('Use --respaldar, --stock o --revertir'); await salir(1);
