#!/usr/bin/env node
/**
 * Recongela la copia de la red de paridad del chat de NovuChat: copia `Flujos/clientes/novuchat/chat-novuchat.novuchat.json` (el del disco, que tiene que ser el de origin/main) a
 * `admin/pruebas/fixtures/chat-novuchat.vivo-congelado-<AAAA-MM-DD>.json`, calcula su sha256 y reescribe `congelado.ts` (el unico lugar con el nombre y el sha). Borra la copia anterior.
 *
 * Uso:   node admin/pruebas/tenants/novuchat/recongelar.mjs [AAAA-MM-DD] [--definitiva] [--origen "texto"]
 *        (sin fecha usa la de hoy en La Paz; `--definitiva` quita la marca de provisional). Solo lee y escribe archivos del repositorio; no consulta n8n ni lee `.env*`.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = join(AQUI, '../../../..');
const FIJO = join(AQUI, 'congelado.ts');
const argumentos = process.argv.slice(2);
const definitiva = argumentos.includes('--definitiva');
const iOrigen = argumentos.indexOf('--origen');
const origen = iOrigen >= 0 ? argumentos[iOrigen + 1] : 'el JSON versionado del disco';
const fecha = argumentos.find((a) => /^\d{4}-\d{2}-\d{2}$/.test(a)) ?? new Date(Date.now() - 4 * 3600_000).toISOString().slice(0, 10);

const fuente = join(RAIZ, 'Flujos/clientes/novuchat/chat-novuchat.novuchat.json');
const bytes = readFileSync(fuente);
const sha256 = createHash('sha256').update(bytes).digest('hex');
const nodos = JSON.parse(bytes.toString('utf8')).nodes.length;
const archivo = `chat-novuchat.vivo-congelado-${fecha}.json`;

const actual = readFileSync(FIJO, 'utf8');
const anterior = /archivo: '([^']+)'/.exec(actual)?.[1];
copyFileSync(fuente, join(RAIZ, 'admin/pruebas/fixtures', archivo));
if (anterior && anterior !== archivo) rmSync(join(RAIZ, 'admin/pruebas/fixtures', anterior), { force: true });

const nuevo = actual
  .replace(/archivo: '[^']+'/, `archivo: '${archivo}'`)
  .replace(/sha256: '[0-9a-f]{64}'/, `sha256: '${sha256}'`)
  .replace(/origen: '[^']*'/, `origen: '${origen.replace(/'/g, '')}'`)
  .replace(/nodos: \d+/, `nodos: ${nodos}`)
  .replace(/provisional: (true|false)/, `provisional: ${definitiva ? 'false' : 'true'}`);
writeFileSync(FIJO, nuevo);
console.log(`Congelado: ${archivo}\n  sha256 ${sha256}\n  ${nodos} nodos · ${definitiva ? 'DEFINITIVA' : 'provisional'}\nCorra la red: cd admin && pnpm exec vitest run pruebas/tenants/novuchat/paridad.test.ts`);
