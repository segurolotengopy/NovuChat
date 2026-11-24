// Bloque 1: autentica con el usuario de NovuChat y hace UNA lectura. No imprime la clave.
import { readFileSync } from 'node:fs';
import { rpc, desdeEntorno } from './odoo.mjs';
const env = Object.fromEntries(readFileSync(new URL('./.env', import.meta.url), 'utf8').split('\n').filter(Boolean).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
Object.assign(process.env, env);
const { url, db, user, key } = desdeEntorno();
const a = await rpc(url, 'common', 'authenticate', [db, user, key, {}]);
console.log('uid', a.result, `${a.ms}ms`);
if (!a.result) { console.log('Autenticación rechazada'); process.exit(1); }
const w = await rpc(url, 'object', 'execute_kw', [db, a.result, key, 'res.users', 'read', [[a.result], ['name', 'login', 'groups_id']]]);
console.log('usuario', w.result[0].name, '| grupos', w.result[0].groups_id.length, `${w.ms}ms`);
const g = await rpc(url, 'object', 'execute_kw', [db, a.result, key, 'res.groups', 'read', [w.result[0].groups_id, ['full_name']]]);
console.log(g.result.map(x => x.full_name).sort().join('\n'));
