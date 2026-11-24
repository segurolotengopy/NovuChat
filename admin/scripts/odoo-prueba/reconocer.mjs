// Bloque 0: solo lectura, sin credenciales. Versión y bases de datos visibles.
import { rpc, desdeEntorno } from './odoo.mjs';
const { url } = desdeEntorno();
const v = await rpc(url, 'common', 'version', []);
console.log('version', JSON.stringify(v.result), `${v.ms}ms`);
try {
  const d = await rpc(url, 'db', 'list', []);
  console.log('bases', JSON.stringify(d.result));
} catch (e) { console.log('bases: no listables (', e.message, ')'); }
