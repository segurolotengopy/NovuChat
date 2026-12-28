/**
 * LAS FUNCIONES COMUNES SE COMPARTEN (Andres, 18/12/2026): la nueva arquitectura NO significa 100 % de código común:
 * cada cliente puede tener código propio, pero toda función que ya existe como pieza común en `Flujos/src/`, o que usan
 * dos o más clientes, debe compartirse. Complementa a `codigo-propio.test.ts` (que frena cuánto código propio tiene un
 * cliente) con lo que ese tope no ve: cuánto de ese código es una copia. Lee el disco y el git local; sin emulador ni red.
 *
 * FRENA SOLO SI COPIA (Andres, por botón, 28/12/2026). Falla si:
 *  (a) las líneas clonadas de un cliente superan su `duplicadoMax` de `docs/arquitectura/funciones-comunes.json` (sin
 *      entrada, 0) Y este cambio agregó 3 o más en su propio `src/`; si creció solo lo común, AVISA y pasa;
 *  (b) un `duplicadoMax` sube respecto de la base: el tope solo baja.
 * Método, límites y datos: `pruebas/lib/funciones-comunes.ts` y `docs/arquitectura/funciones-comunes.md`.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CARPETA_FLUJOS_DEL_REPO } from '../lib/flujos-de-cliente';
import { TOPES, baseDelCambio, evaluar, medir } from '../lib/funciones-comunes';

const RAIZ = join(CARPETA_FLUJOS_DEL_REPO, '..');

describe('funciones comunes compartidas: este repositorio', () => {
  it('ningún cliente copia por encima de su tope y ningún tope sube', () => {
    const base = baseDelCambio(RAIZ);
    if (process.env.GITHUB_ACTIONS === 'true') expect(base, 'el CI no tiene la base: `calidad` necesita fetch-depth: 2').not.toBeNull();
    const { fallos, avisos } = evaluar(RAIZ, base);
    if (avisos.length) console.warn(`funciones-comunes:\n  ${avisos.join('\n  ')}`);
    expect(fallos, fallos.join('\n')).toEqual([]);
  }, 120_000);

  it('el CI baja la base (HEAD^1) que la barrera necesita', () => {
    const ci = readFileSync(join(RAIZ, '.github/workflows/ci-node-firebase.yml'), 'utf8');
    const calidad = ci.slice(ci.indexOf('\n  calidad:\n'), ci.indexOf('\n  calidad-agregada:\n'));
    expect(calidad).toMatch(/uses: actions\/checkout@[^\n]+\n\s+with:\n(?:\s+(?:#|[a-z-]+:)[^\n]*\n)*?\s+fetch-depth: 2\n/);
  });
});

// ---------- repositorios temporales ----------
const temporales: string[] = [];
afterAll(() => { for (const d of temporales) rmSync(d, { recursive: true, force: true }); });

const FUNCION_COMUN = (prefijo: string): string => `
function ${prefijo}Normalizar(entrada) {
  const salida = [];
  for (const fila of entrada.filas) {
    if (!fila || typeof fila.texto !== 'string') continue;
    const limpio = fila.texto.trim().toLowerCase().replace(/\\s+/g, ' ');
    if (limpio === 'omitir este renglon') continue;
    salida.push({ id: String(fila.id), texto: limpio, largo: limpio.length });
  }
  return salida.sort((a, b) => a.largo - b.largo || a.id.localeCompare(b.id));
}
`;
const FUNCION_DISTINTA = `
function repartirTurnos(personas, mesas) {
  const turnos = new Map();
  let siguiente = 0;
  for (const p of personas) {
    const mesa = mesas[siguiente % mesas.length];
    if (!turnos.has(mesa)) turnos.set(mesa, []);
    turnos.get(mesa).push(p.nombre + ' llega a las ' + (18 + siguiente));
    siguiente += 1;
  }
  return Array.from(turnos.entries()).filter(([, lista]) => lista.length > 1);
}
`;

type Archivos = Record<string, string | null>;
function escribir(raiz: string, archivos: Archivos): void {
  for (const [ruta, contenido] of Object.entries(archivos)) {
    const completa = join(raiz, ruta);
    if (contenido === null) { rmSync(completa); continue; }
    mkdirSync(join(completa, '..'), { recursive: true });
    writeFileSync(completa, contenido);
  }
}
function arbol(archivos: Archivos): { raiz: string; clientes: string; comun: string } {
  const raiz = mkdtempSync(join(tmpdir(), 'funciones-comunes-'));
  temporales.push(raiz);
  escribir(raiz, archivos);
  return { raiz, clientes: join(raiz, 'Flujos/clientes'), comun: join(raiz, 'Flujos/src') };
}
const topes = (t: Record<string, unknown>): Archivos => ({ [TOPES]: JSON.stringify({ topes: Object.fromEntries(Object.entries(t).map(([k, v]) => [k, { duplicadoMax: v }])) }) });

/** Un repositorio con un commit de base y, encima y sin guardar, el cambio de un PR. */
function cambio(base: Archivos, pr: Archivos): ReturnType<typeof evaluar> {
  const { raiz } = arbol(base);
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  const git = (...a: string[]): string => execFileSync('git', ['-c', 'user.name=prueba', '-c', 'user.email=prueba', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd: raiz, env, encoding: 'utf8' }).trim();
  git('init', '-q'); git('add', '.'); git('commit', '-q', '-m', 'base');
  const sha = git('rev-parse', 'HEAD');
  escribir(raiz, pr);
  return evaluar(raiz, sha);
}

const COMUN = 'Flujos/src/modulos/uno/limpiar.js';
const COPIA = 'Flujos/clientes/zeta/src/lib/limpiar.js';
const BASE: Archivos = { [COMUN]: FUNCION_COMUN('abc'), 'Flujos/clientes/zeta/src/turnos.js': FUNCION_DISTINTA, ...topes({ zeta: 0 }) };
const NADA = { fallos: [], avisos: [] };

describe('funciones comunes compartidas: contrapruebas', () => {
  it('un PR que copia una pieza común (con otro prefijo) falla, y nombra archivo, líneas y pieza', () => {
    const { fallos } = cambio(BASE, { [COPIA]: FUNCION_COMUN('zz') });
    expect(fallos).toHaveLength(1);
    expect(fallos[0]).toMatch(/zeta: este cambio agrega 1\d líneas clonadas .* sobre su tope de 0/);
    expect(fallos[0]).toMatch(/Flujos\/clientes\/zeta\/src\/lib\/limpiar\.js: 2-11/);
    expect(fallos[0]).toMatch(/repite Flujos\/src\/modulos\/uno\/limpiar\.js:2/);
    expect(fallos[0]).toMatch(/incluye las copias anteriores a este PR/);
  });

  it('si lo que crece es lo común y el cliente no cambia, avisa y no frena', () => {
    const { fallos, avisos } = cambio({ ...BASE, [COMUN]: 'const nada = 1;\n', [COPIA]: FUNCION_COMUN('zz') }, { [COMUN]: FUNCION_COMUN('abc') });
    expect(fallos).toEqual([]);
    expect(avisos.join('\n')).toMatch(/creció lo común\. No frena/);
  });

  it('con la cifra ya sobre el tope por lo común: tocar al cliente sin copiar no frena, y copiar algo más sí', () => {
    const pasado: Archivos = { ...BASE, [COPIA]: FUNCION_COMUN('zz'), 'Flujos/src/dos.js': FUNCION_DISTINTA.replaceAll('repartirTurnos', 'repartir'), 'Flujos/clientes/zeta/src/turnos.js': 'const z = 1;\n' };
    expect(cambio(pasado, { 'Flujos/clientes/zeta/src/otro.js': "const saludo = 'hola, esto es propio';\n" }).fallos).toEqual([]);
    // Una línea de más pegada a un bloque que ya estaba es una coincidencia: tampoco frena.
    const recortada = FUNCION_COMUN('zz').replace("    if (limpio === 'omitir este renglon') continue;\n", '    revisar(limpio);\n');
    expect(cambio({ ...pasado, [COPIA]: recortada }, { [COPIA]: FUNCION_COMUN('zz') }).fallos).toEqual([]);
    expect(cambio(pasado, { 'Flujos/clientes/zeta/src/turnos.js': FUNCION_DISTINTA }).fallos).toHaveLength(1);
  });

  it('copiar de otro cliente frena al que copia, no al copiado', () => {
    const { fallos, avisos } = cambio({ ...BASE, 'Flujos/clientes/alfa/src/a.js': FUNCION_COMUN('al'), [COMUN]: 'const nada = 1;\n' }, { [COPIA]: FUNCION_COMUN('zz') });
    expect(fallos.map((f) => f.split(':')[0])).toEqual(['zeta']);
    expect(avisos.map((f) => f.split(':')[0])).toEqual(['alfa']);
  });

  it('el mismo código nuevo en dos clientes frena a los dos', () => {
    expect(cambio({ ...BASE, [COMUN]: 'const nada = 1;\n' }, { [COPIA]: FUNCION_COMUN('zz'), 'Flujos/clientes/alfa/src/a.js': FUNCION_COMUN('al') }).fallos.map((f) => f.split(':')[0])).toEqual(['alfa', 'zeta']);
  });

  it('subir un tope para tapar una copia falla, también el de un cliente nuevo; bajarlo pasa', () => {
    expect(cambio(BASE, { [COPIA]: FUNCION_COMUN('zz'), ...topes({ zeta: 99 }) }).fallos.join('\n')).toMatch(/zeta: "duplicadoMax" sube de 0 a 99/);
    expect(cambio(BASE, topes({ zeta: 0, nuevo: 1 })).fallos.join('\n')).toMatch(/nuevo: "duplicadoMax" sube de 0 a 1/);
    expect(cambio({ ...BASE, ...topes({ zeta: 5 }) }, topes({ zeta: 0 }))).toEqual(NADA);
    expect(cambio(BASE, topes({ zeta: '3' })).fallos.join('\n')).toMatch(/entero de 0/);
  });

  it('dentro del tope pasa, y avisa cuánto se puede bajar', () => {
    const { fallos, avisos } = cambio({ ...BASE, ...topes({ zeta: 20 }) }, { [COPIA]: FUNCION_COMUN('zz') });
    expect(fallos).toEqual([]);
    expect(avisos.join('\n')).toMatch(/bajó a 1\d líneas clonadas; se puede bajar/);
  });

  it('un cliente nuevo sin copias no necesita entrada, tenga o no código en `src/`; si copia, falla', () => {
    expect(cambio(BASE, { 'Flujos/clientes/nuevo/flujo.json': '{}' })).toEqual(NADA);
    expect(cambio(BASE, { 'Flujos/clientes/nuevo/src/a.js': "const saludo = 'hola, esto es propio';\n" })).toEqual(NADA);
    expect(cambio(BASE, { 'Flujos/clientes/nuevo/src/a.js': FUNCION_COMUN('nu') }).fallos).toHaveLength(1);
  });

  it('sin base, lo que pasa el tope falla: nunca se da por bueno sin comparar', () => {
    const { raiz } = arbol({ ...BASE, [COPIA]: FUNCION_COMUN('zz') });
    expect(evaluar(raiz, null).fallos.join('\n')).toMatch(/no se pudo leer la base/);
    expect(evaluar(arbol(BASE).raiz, null)).toEqual(NADA);
  });

  it('una o dos líneas iguales sueltas no cuentan; una función corta copiada, sí', () => {
    const inicial = "  const inicial = nombre.charAt(0).toUpperCase() + nombre.slice(1);";
    const corta = 'function xxDigitos(v) {\n  return String(v === undefined || v === null ? \'\' : v).replace(/\\D/g, \'\');\n}\n';
    const comun = { 'Flujos/src/uno.js': `function saludar(nombre) {\n${inicial}\n  return 'Hola ' + inicial;\n}\n`, 'Flujos/src/dos.js': corta };
    const suelta = arbol({ ...comun, 'Flujos/clientes/zeta/src/a.js': `function firmar(nombre, fecha) {\n${inicial}\n  return [fecha, inicial].join(' / ');\n}\n` });
    expect(medir(suelta.clientes, suelta.comun, suelta.raiz, 1).zeta.duplicadoLineas).toBe(1); // la línea sí coincide…
    expect(medir(suelta.clientes, suelta.comun, suelta.raiz).zeta.duplicadoLineas).toBe(0); // …y no cuenta
    const copiada = arbol({ ...comun, 'Flujos/clientes/zeta/src/a.js': `const relleno = 7;\n${corta}` });
    const medido = medir(copiada.clientes, copiada.comun, copiada.raiz);
    expect(medido.zeta.duplicadoLineas).toBe(3);
  });

  it('un archivo que no se puede analizar falla en vez de quedar sin medir', () => {
    const d = arbol({ 'Flujos/src/roto.js': 'function (', 'Flujos/clientes/zeta/src/a.js': FUNCION_DISTINTA });
    expect(() => medir(d.clientes, d.comun, d.raiz)).toThrow(/roto\.js no se puede analizar/);
  });
});
