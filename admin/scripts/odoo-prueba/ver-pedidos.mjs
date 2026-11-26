import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
initializeApp({ projectId: 'novuchat-demo' });
const db = getFirestore();
const s = await db.collection('tenants/demo-venta/pedidos').get();
console.log('pedidos:', s.size);
const mask = v => typeof v === 'string' && /^\+?\d{8,}$/.test(v) ? v.slice(0, 3) + '…' + v.slice(-3) : v;
for (const d of s.docs.slice(-2)) console.log(d.id.slice(0, 8), JSON.stringify(d.data(), (k, v) => (v && v.toDate ? v.toDate().toISOString() : mask(v))).slice(0, 1400));
await db.terminate();
