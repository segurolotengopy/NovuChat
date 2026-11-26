import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
initializeApp({ projectId: 'novuchat-demo' });
const db = getFirestore();
for (const id of ['parlante-bluetooth-portatil', 'sandwich-tostado-de-jamon-y-queso', 'gaseosa-normal-o-zero', 'abrigo-obama']) { const d = await db.doc('tenants/demo-venta/catalogo/' + id).get(); const r = d.data() ?? {}; console.log(id, JSON.stringify({ precio: r.precio, moneda: r.moneda, stock: r.stock, activo: r.activo, area: r.area })); }
const n = await db.doc('tenants/demo-venta/config/negocio').get().catch(() => null); console.log('config/negocio moneda:', n?.data?.()?.moneda);
await db.terminate();
