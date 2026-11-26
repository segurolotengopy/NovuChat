// Solo lectura: qué módulos, diarios y grupos tiene el Odoo 17 (para planear compras/caja/CRM).
import { readFileSync } from 'node:fs';
import { rpc, desdeEntorno } from './odoo.mjs';
Object.assign(process.env, Object.fromEntries(readFileSync(new URL('./.env', import.meta.url), 'utf8').split('\n').filter(Boolean).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)])));
const { url, db, user, key } = desdeEntorno();
const uid = (await rpc(url, 'common', 'authenticate', [db, user, key, {}])).result;
const call = async (m, f, a, k = {}) => { const r = await rpc(url, 'object', 'execute_kw', [db, uid, key, m, f, a, k]); if (r.error) throw new Error(String(r.error.data?.message).split('\n')[0]); return r.result; };
const intenta = async (n, f) => { try { console.log(n, '→', JSON.stringify(await f())); } catch (e) { console.log(n, '→ NO:', e.message.slice(0, 110)); } };
await intenta('módulos clave', async () => (await call('ir.module.module', 'search_read', [[['name', 'in', ['crm', 'sale', 'stock', 'account', 'point_of_sale', 'purchase', 'sale_stock', 'sale_crm', 'l10n_bo']]]], { fields: ['name', 'state'] })).map(m => `${m.name}:${m.state}`));
await intenta('diarios', async () => (await call('account.journal', 'search_read', [[]], { fields: ['name', 'type', 'code'] })).map(j => `${j.code}/${j.type}/${j.name}`));
await intenta('pipeline CRM (etapas)', async () => (await call('crm.stage', 'search_read', [[]], { fields: ['name', 'sequence'] })).map(s => s.name));
await intenta('leads existentes', async () => call('crm.lead', 'search_count', [[]]));
await intenta('equipos de ventas', async () => (await call('crm.team', 'search_read', [[]], { fields: ['name'] })).map(t => t.name));
await intenta('etiquetas CRM', async () => call('crm.tag', 'search_count', [[]]));
await intenta('fuentes (utm.source)', async () => (await call('utm.source', 'search_read', [[]], { fields: ['name'], limit: 8 })).map(s => s.name));
await intenta('campos de crm.lead (muestra)', async () => Object.keys(await call('crm.lead', 'fields_get', [], { attributes: ['type'] })).filter(f => /^(name|partner_name|contact_name|phone|mobile|email_from|description|stage_id|expected_revenue|priority|source_id|tag_ids|user_id|x_)/.test(f)));
await intenta('POS configurado', async () => call('pos.config', 'search_count', [[]]));
await intenta('almacén', async () => (await call('stock.warehouse', 'search_read', [[]], { fields: ['name', 'delivery_steps'] })).map(w => `${w.name}:${w.delivery_steps}`));
await intenta('crear lead (permiso)', async () => { const id = await call('crm.lead', 'create', [{ name: 'PRUEBA permiso', type: 'lead' }]); await call('crm.lead', 'unlink', [[id]]).catch(() => {}); return id; });
