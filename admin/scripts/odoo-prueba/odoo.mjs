// Cliente mínimo JSON-RPC de Odoo 17 (/jsonrpc) para la PRUEBA de integración.
// Prototipo de prueba: no es el conector de producción. Sin secretos en el repo:
// ODOO_URL, ODOO_DB, ODOO_USER, ODOO_KEY vienen del entorno (.env ignorado por git).
import { performance } from 'node:perf_hooks';

let nextId = 1;
export async function rpc(url, service, method, args) {
  const t0 = performance.now();
  const r = await fetch(`${url}/jsonrpc`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', method: 'call', id: nextId++, params: { service, method, args } }),
    signal: AbortSignal.timeout(20000),
  });
  const j = await r.json();
  const ms = Math.round(performance.now() - t0);
  if (j.error) throw new Error(`Odoo: ${j.error.data?.message ?? j.error.message}`);
  return { result: j.result, ms, status: r.status };
}

export function desdeEntorno() {
  const { ODOO_URL, ODOO_DB, ODOO_USER, ODOO_KEY } = process.env;
  return { url: ODOO_URL ?? 'https://proyectoa-odoo.duckdns.org', db: ODOO_DB, user: ODOO_USER, key: ODOO_KEY };
}
