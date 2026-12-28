/**
 * UNA LLAMADA SÍNCRONA A LA API DE ANTHROPIC. Los dobles del n8n de mentira son síncronos: la llamada sale por un proceso hijo corto de Node.
 * La clave NUNCA se imprime ni se guarda: viaja por el entorno del hijo (que recibe SOLO `PATH` y la clave) y va en `x-api-key` a `api.anthropic.com`.
 */
import { spawnSync } from 'node:child_process';
import type { J } from '../../lib/flujo';

export const URL_API = 'https://api.anthropic.com/v1/messages';
/** El guion del hijo: 3 intentos ante 429, 5xx o fallo de red. Lee `{ cuerpo, url, pausaMs }` por la entrada estándar. */
export const GUION_HIJO = `
const trozos = []; process.stdin.on('data', (c) => trozos.push(c));
process.stdin.on('end', async () => {
  const { cuerpo, url, pausaMs } = JSON.parse(Buffer.concat(trozos).toString());
  let salida = { error: { message: 'sin intento' } };
  for (let i = 0; i < 3; i++) {
    if (i > 0) await new Promise((s) => setTimeout(s, pausaMs * i));
    try {
      const r = await fetch(url, { method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' }, body: JSON.stringify(cuerpo), signal: AbortSignal.timeout(90000) });
      if (r.status === 429 || r.status >= 500) { salida = { error: { message: 'HTTP ' + r.status } }; continue; }
      salida = await r.json().catch(() => ({ error: { message: 'respuesta que no es JSON' } }));
      break;
    } catch (e) { salida = { error: { message: 'fallo de red (' + String((e && e.name) || 'desconocido') + ')' } }; }
  }
  process.stdout.write(JSON.stringify(salida));
});`;

/** `crudo`: la respuesta entera de la API, solo cuando trae una herramienta (la venta digital pide la salida así y la lee el propio flujo). */
export interface RespuestaDelModelo { texto: string; entrada: number; salida: number; crudo?: J }
export type LlamarAlModelo = (cuerpo: J) => RespuestaDelModelo;

/** Devuelve la función que llama a la API con esa clave. Sin clave, falla de entrada. Un error de la API se LANZA (en el flujo actúa el `onError` del nodo). */
export function llamadorDeAnthropic(clave: string, lanzar: typeof spawnSync = spawnSync): LlamarAlModelo {
  if (clave === '') throw new Error('falta ANTHROPIC_API_KEY: póngala en el entorno o nombre en HAIKU_ENV el archivo que la trae');
  const fallo = (m: string): never => { throw new Error(`Anthropic: ${m.split(clave).join('***').slice(0, 200)}`); };
  return (cuerpo) => {
    const r = lanzar(process.execPath, ['-e', GUION_HIJO], {
      input: JSON.stringify({ cuerpo, url: URL_API, pausaMs: 2000 }),
      env: { PATH: process.env['PATH'] ?? '', ANTHROPIC_API_KEY: clave }, maxBuffer: 32 * 1024 * 1024, timeout: 300_000, encoding: 'utf8',
    });
    if (r.status !== 0) return fallo(`el proceso de la llamada terminó con ${String(r.status)}`);
    let j: J;
    try { j = JSON.parse(String(r.stdout)) as J; } catch { return fallo('respuesta ilegible'); }
    if (j['error']) return fallo(String((j['error'] as J)['message'] ?? 'error sin mensaje'));
    const texto = ((j['content'] ?? []) as J[]).filter((b) => b['type'] === 'text').map((b) => String(b['text'])).join('');
    const uso = (j['usage'] ?? {}) as J;
    const conHerramienta = ((j['content'] ?? []) as J[]).some((b) => b['type'] === 'tool_use');
    return { texto, entrada: Number(uso['input_tokens'] ?? 0), salida: Number(uso['output_tokens'] ?? 0), ...(conHerramienta ? { crudo: j } : {}) };
  };
}
