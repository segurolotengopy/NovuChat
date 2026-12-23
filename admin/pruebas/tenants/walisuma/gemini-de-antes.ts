/**
 * EL FLUJO DE WALISUMA CON LA LLAMADA A GEMINI DE ANTES (20/12/2026).
 *
 * Desde la orden de Andres del 20/12/2026 (Claude Haiku 5.5 para todos los clientes de Walisuma) el JSON versionado trae la cadena de Claude en «Conversar con el modelo»
 * (+2 nodos). Las redes de paridad (`paridad.ts`, `etapa-*.test.ts`) comparan el CÓDIGO de la conversación contra la copia congelada de main del 29/11/2026, que llama a Gemini:
 * para que la comparación siga siendo de código contra código, el AHORA se corre con el mismo flujo versionado SIN los dos nodos de Claude y con la llamada HTTP a Gemini de la plantilla.
 * La cadena de Claude no se pierde de vista: `modelo-claude.test.ts` (estática) y `haiku-*` (en vivo y con la API real) la prueban, y el puente de `mundo.ts` hace correr las suites de conducta con ella.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Flujo, J } from '../../lib/flujo';
import { CARPETA, PRODUCCION, PRUEBA } from './mundo';
import { sinViaEnlace } from '../../lib/via-enlace-del-guardado';

const PREPARAR = 'Preparar pedido (Conversar con el modelo)';
const HTTP = 'Conversar con el modelo (Anthropic)';
const LLAMADA = 'Conversar con el modelo';
const PLANTILLA = JSON.parse(readFileSync(join(CARPETA, 'flujo.plantilla.json'), 'utf8')) as Flujo;

/** El flujo versionado sin los 2 nodos de Claude y con el nodo HTTP de Gemini de la plantilla (la credencial, por su marcador). */
export function conGemini(conClaude: Flujo): Flujo {
  const f = JSON.parse(JSON.stringify(conClaude)) as Flujo;
  if (!f.nodes.some((n) => n.name === HTTP)) return f;
  const http = JSON.parse(JSON.stringify(PLANTILLA.nodes.find((n) => n.name === LLAMADA))) as J;
  http['credentials'] = { googlePalmApi: { id: '', name: 'REEMPLAZAR_CREDENCIAL_GEMINI' } };
  const quitar = new Set([PREPARAR, HTTP]);
  f.nodes = f.nodes.filter((n) => !quitar.has(String(n.name))).map((n) => (n.name === LLAMADA ? (http as never) : n));
  const c = f.connections as J;
  for (const q of quitar) delete c[q];
  for (const de of Object.keys(c)) for (const salida of c[de].main as J[][]) for (const e of salida ?? []) if (e['node'] === PREPARAR) e['node'] = LLAMADA;
  return f;
}

export { sinViaEnlace };
export const PRODUCCION_GEMINI = sinViaEnlace(conGemini(PRODUCCION));
export const PRUEBA_GEMINI = sinViaEnlace(conGemini(PRUEBA));
