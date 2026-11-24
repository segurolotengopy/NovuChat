import { readFileSync } from 'node:fs';
import { rpc, desdeEntorno } from './odoo.mjs';
Object.assign(process.env, Object.fromEntries(readFileSync(new URL('./.env', import.meta.url), 'utf8').split('\n').filter(Boolean).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])));
const { url, db, user, key } = desdeEntorno();
const uid = (await rpc(url, 'common', 'authenticate', [db, user, key, {}])).result;
const r = await rpc(url, 'object', 'execute_kw', [db, uid, key, 'product.category', 'search_read', [[]], { fields: ['id', 'complete_name'] }]);
console.log(r.result.map(c => `${c.id} ${c.complete_name}`).join('\n'));
