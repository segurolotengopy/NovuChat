/**
 * La guardia de las copias de `Flujos/` (`pruebas/lib/guardia-copias-de-flujos.ts`), escrita negando. Corre como en cualquier otra suite: por `setupFiles`, sin importarla aquí.
 * Nunca crea ni lee un `.local.json` real: la guardia mira el nombre antes de copiar.
 */
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sinValoresReales } from '../lib/copia-de-flujos';

const ADMIN = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FLUJOS = join(ADMIN, '..', 'Flujos');
const PIEZAS = join(FLUJOS, 'src', 'core', 'texto');

describe('ninguna suite copia `Flujos/` con sus valores reales', () => {
  let dir: string;
  // Primero, sin copiar nada: si la guardia no se cargó, los casos de abajo copiarían de verdad. Se corta aquí.
  beforeAll(() => {
    if (!(cpSync as unknown as Record<symbol, unknown>)[Symbol.for('novuchat.guardia-copias-de-flujos')]) throw new Error('la guardia no está cargada: falta en `setupFiles` de vitest.config.ts');
  });
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'copias-de-flujos-')); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('NIEGA: la carpeta entera, una parte o una carpeta que la contiene, sin filtro o con uno que no excluye los `.local.json`; no llega a copiar nada', () => {
    const destino = join(dir, 'copia');
    for (const src of [FLUJOS, PIEZAS, `${PIEZAS}/../texto`, join(ADMIN, '..')]) {
      expect(() => cpSync(src, destino, { recursive: true }), src).toThrow(/valores reales.*no excluye/);
      expect(() => cpSync(src, destino, { recursive: true, filter: (s) => !/fuentes/.test(s) }), src).toThrow(/valores reales.*no excluye/);
    }
    expect(existsSync(destino)).toBe(false);
  });
  it('NIEGA: un archivo con valores reales por su nombre, con `cpSync` y con `copyFileSync` (no hace falta que exista)', () => {
    for (const n of ['x.local.json', 'x.json.respaldo2', 'x.local.json.respaldo-uno']) {
      expect(() => cpSync(join(FLUJOS, n), join(dir, n)), n).toThrow(/valores reales/);
      expect(() => copyFileSync(join(FLUJOS, n), join(dir, n)), n).toThrow(/valores reales/);
    }
  });
  it('ADMITE: con `sinValoresReales`, un archivo versionado suelto y lo que está fuera de `Flujos/`', () => {
    cpSync(PIEZAS, join(dir, 'texto'), { recursive: true, filter: sinValoresReales });
    expect(readdirSync(join(dir, 'texto'))).toContain('parrafos.js');
    copyFileSync(join(PIEZAS, 'parrafos.js'), join(dir, 'suelto.js'));
    mkdirSync(join(dir, 'a')); writeFileSync(join(dir, 'a', 'inventado.local.json'), '{}');
    cpSync(join(dir, 'a'), join(dir, 'b'), { recursive: true });
    expect(readdirSync(join(dir, 'b'))).toEqual(['inventado.local.json']);
  });
  it('`sinValoresReales` rechaza lo que `.gitignore` ignora por sus valores y nada más', () => {
    for (const n of ['a.local.json', 'respaldo-x-1.local.json', 'a.local.md', 'a.json.respaldo', 'a.local.json.respaldo-b']) expect(sinValoresReales(`/x/Flujos/${n}`), n).toBe(false);
    for (const n of ['a.json', 'src', 'local.json', 'marcador-local.mjs']) expect(sinValoresReales(`/x.local.json/Flujos/${n}`), n).toBe(true);
  });
  it('las variantes que la guardia no envuelve (`cp` y `copyFile` asíncronas) no se usan en ninguna suite', () => {
    const usan = (readdirSync(join(ADMIN, 'pruebas'), { recursive: true }) as string[]).filter((f) => f.endsWith('.ts') && join(ADMIN, 'pruebas', f) !== fileURLToPath(import.meta.url))
      .filter((f) => /import\s*\{[^}]*\b(cp|copyFile)\b[^}]*\}\s*from\s*'(node:)?fs(\/promises)?'/.test(readFileSync(join(ADMIN, 'pruebas', f), 'utf8')));
    expect(usan.map((f) => relative('.', f))).toEqual([]);
  });
});
