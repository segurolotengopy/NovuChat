/**
 * GUARDIA (vitest `setupFiles`): ninguna suite copia `Flujos/` con sus valores reales.
 *
 * Envuelve `cpSync` y `copyFileSync` de `node:fs` en cada suite y LANZA, antes de copiar nada, si:
 *  - una copia recursiva de `Flujos/` (entera, una parte, o una carpeta que la contiene) no lleva un `filter` que rechace `*.local.json`: se pregunta al filtro por un nombre
 *    de ejemplo, así falla también en el CI, donde esos archivos no existen;
 *  - el filtro deja pasar un archivo real con valores reales (`*.local.*`, `*.respaldo*`);
 *  - se copia uno de esos archivos por su nombre.
 * Mira la ruta resuelta y no el texto de la llamada: no importa cómo se llame la variable. No cubre los procesos hijos (`cp` de una consola, un `.mjs` lanzado aparte).
 */
import fs, { type CopySyncOptions, type PathLike } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sinValoresReales } from './copia-de-flujos';

export const FLUJOS = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'Flujos');
const PUESTA = Symbol.for('novuchat.guardia-copias-de-flujos');
const dentro = (hijo: string, padre: string): boolean => hijo === padre || hijo.startsWith(padre + sep);
const ruta = (p: string | URL | PathLike): string => resolve(p instanceof URL ? fileURLToPath(p) : String(p));
const error = (src: string, que: string): Error =>
  new Error(`copia de Flujos/ con valores reales: ${relative(dirname(FLUJOS), src) || src}: ${que}. Pase \`filter: sinValoresReales\` (pruebas/lib/copia-de-flujos.ts) y copie solo lo que usa.`);

if (!(fs.cpSync as unknown as Record<symbol, unknown>)[PUESTA]) {
  const cpReal = fs.cpSync; const copyReal = fs.copyFileSync;
  const cpSync = (src: string | URL, dst: string | URL, o?: CopySyncOptions): void => {
    const s = ruta(src);
    if (!dentro(s, FLUJOS) && !dentro(FLUJOS, s)) { cpReal(src, dst, o); return; }
    if (dentro(s, FLUJOS) && !sinValoresReales(s)) throw error(s, 'es un archivo con valores reales');
    if (!o?.recursive) { cpReal(src, dst, o); return; }
    const filtro = o.filter;
    const ejemplo = join(dentro(s, FLUJOS) ? s : FLUJOS, 'respaldo-de-ejemplo.local.json');
    if (!filtro || filtro(ejemplo, join(ruta(dst), 'respaldo-de-ejemplo.local.json'))) throw error(s, 'la copia recursiva no excluye los `*.local.json`');
    cpReal(src, dst, { ...o, filter: (a, b) => {
      const pasa = filtro(a, b);
      if (pasa && dentro(ruta(a), FLUJOS) && !sinValoresReales(a)) throw error(ruta(a), 'el filtro lo deja pasar');
      return pasa;
    } });
  };
  const copyFileSync = (src: PathLike, dst: PathLike, modo?: number): void => {
    const s = ruta(src);
    if (dentro(s, FLUJOS) && !sinValoresReales(s)) throw error(s, 'es un archivo con valores reales');
    copyReal(src, dst, modo);
  };
  Object.defineProperty(cpSync, PUESTA, { value: true });
  fs.cpSync = cpSync as typeof fs.cpSync; fs.copyFileSync = copyFileSync as typeof fs.copyFileSync;
  syncBuiltinESMExports();
}
