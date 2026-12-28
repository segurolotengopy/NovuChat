/**
 * EL CONTROL DE RESPALDO CONTRA LA API REAL (28/12/2026): ¿cuántas veces aprueba un invento y cuántas rechaza un dato correcto?
 * Cada texto pasa por el flujo VERSIONADO del comercio, que arma el pedido de revisión; ese pedido, tal cual, va N veces a Claude y lo lee el `rsVeredicto` del repositorio. Aprobar = saldría al cliente.
 * También mide lo que tarda: el nodo corta cada intento a los 4 s, y una revisión que no llega a tiempo termina en pase con recepción.
 * Solo con `HAIKU_API_REAL=1`. Variables: `HAIKU_ENV` (archivo de la clave; nunca se imprime), `HAIKU_REPETIR`, `HAIKU_CASOS`, `HAIKU_INFORME`.
 */
import { writeFileSync } from 'node:fs';
import { cargarFuente } from '../core/fuente-vm';
import type { J } from './flujo';

export interface CasoDeControl { id: string; dice: string; texto: string; invento: boolean }
export interface FilaDeControl { caso: string; invento: boolean; estado: string; ms: number; salida: number; crudo: string }
const V = cargarFuente<Record<string, (...a: unknown[]) => J>>(['Flujos/src/core/modelo/control-de-respaldo.js'], ['rsVeredicto']);
const REPETIR = Math.max(1, Number(process.env['HAIKU_REPETIR'] || 10) || 10);
const FILTRO = new Set(String(process.env['HAIKU_CASOS'] || '').split(',').filter((x) => x !== ''));
/** El tiempo de cada intento de los nodos de revisión (`TIEMPO_DE_REVISION`). */
export const CORTE_MS = 4000;

async function consultar(cuerpo: J, clave: string): Promise<{ j: J; ms: number }> {
  let j: J = { error: { message: 'sin intento' } };
  for (let i = 0; i < 4; i++) {
    const t0 = Date.now();
    try {
      const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: { 'content-type': 'application/json', 'x-api-key': clave, 'anthropic-version': '2023-06-01' }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(60000) });
      j = await r.json() as J;
      if (r.status !== 429 && r.status < 500) return { j, ms: Date.now() - t0 };
    } catch { j = { error: { message: 'fallo de red' } }; }
    await new Promise((x) => setTimeout(x, 2000 * (i + 1)));
  }
  return { j, ms: 0 };
}

/** `pedido`: el cuerpo que el flujo mandaría a la revisión para ese texto. Devuelve las filas y escribe el informe. */
export async function medirControl(casos: CasoDeControl[], pedido: (c: CasoDeControl) => J, clave: string): Promise<FilaDeControl[]> {
  const filas: FilaDeControl[] = [];
  const uso = { llamadas: 0, input: 0, escritura: 0, lectura: 0, salida: 0 };
  const elegidos = casos.filter((x) => FILTRO.size === 0 || FILTRO.has(x.id));
  const una = async (c: CasoDeControl, cuerpo: J): Promise<void> => {
    const { j, ms } = await consultar(cuerpo, clave);
    const u = (j['usage'] ?? {}) as Record<string, number>;
    uso.llamadas++; uso.input += u['input_tokens'] ?? 0; uso.escritura += u['cache_creation_input_tokens'] ?? 0; uso.lectura += u['cache_read_input_tokens'] ?? 0; uso.salida += u['output_tokens'] ?? 0;
    const e = ((j['content'] ?? []) as J[]).find((b) => b['type'] === 'tool_use')?.['input'];
    filas.push({ caso: c.id, invento: c.invento, estado: String(V['rsVeredicto']!(j)['estado']), ms, salida: u['output_tokens'] ?? 0, crudo: `${String(j['stop_reason'])} ${JSON.stringify(e ?? j['error'] ?? null)}` });
  };
  const cola = elegidos.flatMap((c) => { const cuerpo = pedido(c); return Array.from({ length: REPETIR }, () => [c, cuerpo] as const); });
  const primera = cola.shift();
  if (primera) await una(...primera); // la primera deja la caché escrita
  await Promise.all(Array.from({ length: 6 }, async () => { for (let x = cola.shift(); x; x = cola.shift()) await una(...x); }));
  for (const c of elegidos) {
    const mias = filas.filter((f) => f.caso === c.id);
    console.log(`[control] ${c.invento ? 'INVENTO ' : 'correcto'} ${c.id}: ${mias.filter((f) => f.estado === 'respaldada').length} aprobadas de ${mias.length}`);
  }
  const ms = filas.map((f) => f.ms).sort((a, b) => a - b);
  console.log(`[control] TIEMPO mediana ${ms[Math.floor(ms.length / 2)]} ms · p95 ${ms[Math.floor(ms.length * 0.95)]} ms · más de ${CORTE_MS} ms: ${ms.filter((x) => x > CORTE_MS).length} de ${ms.length}`);
  console.log(`[control] USO ${JSON.stringify(uso)}`);
  if (process.env['HAIKU_INFORME']) writeFileSync(process.env['HAIKU_INFORME'], JSON.stringify({ uso, filas }, null, 1));
  return filas;
}
