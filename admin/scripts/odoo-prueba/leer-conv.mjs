import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
initializeApp({ projectId: 'novuchat-demo' });
const db = getFirestore(), c = db.collection('tenants/demo-venta/conversaciones');
const x = (await c.get()).docs.sort((a, b) => (b.data().ultimoEn?.toMillis() ?? 0) - (a.data().ultimoEn?.toMillis() ?? 0))[0];
const desde = new Date(process.argv[2] ?? '2026-11-25T23:00:00Z');
const m = await c.doc(x.id).collection('mensajes').where('ts', '>=', desde).orderBy('ts').get().catch(e => { console.log('ERR', e.message.slice(0, 160)); return { docs: [] }; });
const f = v => v?.toDate ? v.toDate().toISOString() : String(v);
console.log('mensajes desde', desde.toISOString(), ':', m.docs.length);
for (const d of m.docs) { const r = d.data(); console.log(f(r.ts).slice(11, 19) + 'Z', r.direccion === 'entrante' ? 'CLIENTE  ' : 'ASISTENTE', '|', String(r.texto).replace(/\n/g, ' ⏎ ').slice(0, 600)); }
await db.terminate();
