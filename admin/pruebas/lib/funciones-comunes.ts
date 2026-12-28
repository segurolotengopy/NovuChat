/**
 * Medición de código común duplicado por cliente (Andres, 18/12/2026: la nueva arquitectura no exige 100 % de código
 * común; exige que toda función que ya existe como pieza común en `Flujos/src/`, o que usan dos o más clientes, se
 * comparta). Es el motor de `pruebas/core/funciones-comunes.test.ts`; lee el disco y el git local, sin
 * emulador ni red.
 *
 * Método: se tokeniza cada archivo `.js`/`.mjs` con `acorn` (ya es dependencia de `admin/`; no se agregó ninguna) y se
 * comparan ventanas de tokens contra todo lo que NO es el cliente (`Flujos/src/` y el `src/` de los demás clientes):
 *   - exacta: 12 tokens iguales;
 *   - normalizada: 30 tokens iguales salvo los nombres de identificadores (cadenas, números y expresiones regulares
 *     deben coincidir: dos funciones de la misma forma y otro propósito casi nunca comparten sus literales).
 * Una ventana con menos de 4 tokens «de contenido» (nombre, cadena, número, regex, plantilla) no cuenta: es puntuación
 * (`}); }); });`). Una LÍNEA con código cuenta como clonada si el 60 % de sus tokens cae dentro de una ventana repetida.
 * Solo suman los BLOQUES de 3 o más líneas clonadas seguidas (sin contar vacías ni comentarios) o los que caen en una
 * función clon: una o dos líneas sueltas iguales son una coincidencia, no una copia (datos en el documento).
 * Además se extraen las funciones de 40 tokens o más y se informa cuáles son clon (igual salvo nombres) de una función
 * de otra carpeta, con la ruta de la pieza que debe incluirse.
 *
 * LÍMITE DECLARADO: no ve «misma función, otra implementación» ni el mismo propósito escrito distinto; eso sigue
 * dependiendo de la revisión del PR y de `PROPIO.md`. Tampoco cubre `Flujos/experimental/` ni `construir.mjs`.
 *
 * `evaluar` decide: FRENA solo si las líneas clonadas de un cliente pasan su tope Y el cambio agregó 3 o más en su propio
 * `src/` (menos de 3 es una coincidencia, el mismo criterio de los bloques). Para saberlo mide dos veces contra el MISMO resto del repositorio: con el `src/` de ahora y con el de la base.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import * as acorn from 'acorn';

export const VENTANA_EXACTA = 12;
export const VENTANA_NORMALIZADA = 30;
export const FUNCION_MIN_TOKENS = 40;
export const FRACCION_DE_LINEA = 0.6;
export const LINEAS_SEGUIDAS = 3;
const CONTENIDO_MIN = 4;

/** Un token: el hash de su texto, el hash con los identificadores igualados, su línea, su posición y si es «de contenido». */
type Tok = { exacto: number; norm: number; linea: number; inicio: number; fin: number; contenido: boolean };
export type FuncionClon = { nombre: string; archivo: string; linea: number; par: string };
export type Bloque = { archivo: string; desde: number; hasta: number; lineas: number };
export type Medida = { lineasConCodigo: number; duplicadoLineas: number; bloques: Bloque[]; funcionesClon: FuncionClon[] };

type Archivo = { origen: number; ruta: string; tokens: Tok[]; funciones: { nombre: string; linea: number; hasta: number; clave: number }[] };

/** Archivos de código de una carpeta, a cualquier profundidad, sin pruebas. */
export function archivosDe(dir: string): string[] {
  let entradas;
  try { entradas = readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  const salida: string[] = [];
  for (const e of entradas.sort((a, b) => a.name.localeCompare(b.name))) {
    const ruta = join(dir, e.name);
    if (e.isDirectory()) salida.push(...archivosDe(ruta));
    else if (e.isFile() && /\.(js|mjs)$/.test(e.name) && !/\.test\./.test(e.name)) salida.push(ruta);
  }
  return salida;
}

function hashTexto(s: string): number {
  let h = 0x811c9dc5; // FNV-1a de 32 bits
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/** Clave numérica de 52 bits de `n` tokens desde `desde` (dos polinomios de 32 bits independientes). */
function claveDe(t: Tok[], desde: number, n: number, normalizada: boolean): number {
  let a = 0, b = 0;
  for (let i = desde; i < desde + n; i++) {
    const h = normalizada ? t[i].norm : t[i].exacto;
    a = (Math.imul(a, 1000003) + h) >>> 0;
    b = (Math.imul(b, 0x01000193) ^ h) >>> 0;
  }
  return a * 1048576 + (b >>> 12);
}

const OPCIONES = { ecmaVersion: 'latest', locations: true, allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true } as const;

const IDENTIFICADOR = hashTexto('\u0001I');

/** Posición del primer token que empieza en `pos` o después (los tokens vienen en orden). */
function primerToken(t: Tok[], pos: number): number {
  let a = 0, b = t.length;
  while (a < b) { const m = (a + b) >> 1; if (t[m].inicio < pos) a = m + 1; else b = m; }
  return a;
}

/** Lee y tokeniza un archivo. Lanza si no se puede analizar: un archivo que no se mide es una copia que no se ve. */
function leer(ruta: string, origen: number): Archivo {
  const src = readFileSync(ruta, 'utf8');
  for (const sourceType of ['script', 'module'] as const) {
    try {
      const tokens: Tok[] = [];
      const alLeer = (t: acorn.Token): void => {
        const texto = src.slice(t.start, t.end);
        const contenido = ['name', 'string', 'num', 'regexp', 'template', 'privateId'].includes(t.type.label);
        const exacto = hashTexto(texto);
        tokens.push({ exacto, norm: t.type.label === 'name' ? IDENTIFICADOR : exacto, linea: t.loc!.start.line, inicio: t.start, fin: t.end, contenido });
      };
      const arbol = acorn.parse(src, { ...OPCIONES, sourceType, onToken: alLeer });
      if (tokens.at(-1)?.inicio === tokens.at(-1)?.fin) tokens.pop(); // el token de fin de archivo
      const funciones: Archivo['funciones'] = [];
      const visitar = (nodo: any, nombreHeredado: string): void => {
        if (!nodo || typeof nodo.type !== 'string') return;
        let nombre = nombreHeredado;
        if (/^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(nodo.type)) {
          nombre = nodo.id?.name ?? nombreHeredado ?? '(anónima)';
          const desde = primerToken(tokens, nodo.start);
          const n = primerToken(tokens, nodo.end) - desde;
          if (n >= FUNCION_MIN_TOKENS) funciones.push({ nombre, linea: nodo.loc.start.line, hasta: nodo.loc.end.line, clave: claveDe(tokens, desde, n, true) });
        } else if (nodo.type === 'VariableDeclarator' && nodo.id?.name) nombre = nodo.id.name;
        else if (nodo.type === 'Property' && nodo.key?.name) nombre = nodo.key.name;
        for (const k of Object.keys(nodo)) {
          const v = nodo[k];
          if (Array.isArray(v)) for (const x of v) visitar(x, nombre);
          else if (v && typeof v === 'object') visitar(v, nombre);
        }
      };
      visitar(arbol, '(anónima)');
      return { origen, ruta, tokens, funciones };
    } catch { /* se prueba el otro tipo de fuente */ }
  }
  throw new Error(`funciones-comunes: ${ruta} no se puede analizar (sintaxis)`);
}

/** Índice de ventanas: clave -> origen que la tiene (-1 si la tienen dos orígenes distintos). */
function indexar(archivos: Archivo[], ventana: number, normalizada: boolean): Map<number, number> {
  const m = new Map<number, number>();
  for (const a of archivos) {
    for (const { clave } of ventanas(a, ventana, normalizada)) {
      const previo = m.get(clave);
      if (previo === undefined) m.set(clave, a.origen);
      else if (previo !== a.origen) m.set(clave, -1);
    }
  }
  return m;
}

function* ventanas(a: Archivo, ventana: number, normalizada: boolean): Generator<{ i: number; clave: number }> {
  const t = a.tokens;
  if (t.length < ventana) return;
  const suma = new Uint32Array(t.length + 1);
  for (let i = 0; i < t.length; i++) suma[i + 1] = suma[i] + (t[i].contenido ? 1 : 0);
  for (let i = 0; i + ventana <= t.length; i++) {
    if (suma[i + ventana] - suma[i] < CONTENIDO_MIN) continue;
    yield { i, clave: claveDe(t, i, ventana, normalizada) };
  }
}

/**
 * Mide cada cliente: `clientes` es la carpeta `Flujos/clientes`, `comun` es `Flujos/src`. Devuelve, por cliente con código en
 * `src/`, sus líneas con código, las clonadas, los bloques que las suman y las funciones clon. `srcDe` reemplaza la carpeta `src/` de un cliente por otra (la de la base).
 */
export function medir(clientes: string, comun: string, raiz: string, seguidas = LINEAS_SEGUIDAS, srcDe: Record<string, string> = {}): Record<string, Medida> {
  const nombres = readdirSync(clientes, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.')).map((e) => e.name).sort();
  const origenes = ['(común)', ...nombres];
  const cargar = (dir: string, origen: number): Archivo[] => archivosDe(dir).map((ruta) => leer(ruta, origen));
  const todos = [...cargar(comun, 0), ...nombres.flatMap((n, i) => cargar(srcDe[n] ?? join(clientes, n, 'src'), i + 1))];

  const exacta = indexar(todos, VENTANA_EXACTA, false);
  const norm = indexar(todos, VENTANA_NORMALIZADA, true);
  const fun = new Map<number, { origen: number; nombre: string; ruta: string; linea: number }>();
  for (const a of todos) for (const f of a.funciones) {
    const previo = fun.get(f.clave);
    if (!previo) fun.set(f.clave, { origen: a.origen, nombre: f.nombre, ruta: relative(raiz, a.ruta), linea: f.linea });
  }

  const salida: Record<string, Medida> = {};
  nombres.forEach((nombre, idx) => {
    const origen = idx + 1;
    const propios = todos.filter((a) => a.origen === origen);
    if (propios.length === 0) return;
    const m: Medida = { lineasConCodigo: 0, duplicadoLineas: 0, bloques: [], funcionesClon: [] };
    for (const a of propios) {
      const cubierto = new Uint8Array(a.tokens.length);
      const marcar = (indice: Map<number, number>, ventana: number, normalizada: boolean): void => {
        for (const { i, clave } of ventanas(a, ventana, normalizada)) {
          const o = indice.get(clave);
          if (o !== undefined && o !== origen) for (let k = i; k < i + ventana; k++) cubierto[k] = 1;
        }
      };
      marcar(exacta, VENTANA_EXACTA, false);
      marcar(norm, VENTANA_NORMALIZADA, true);
      const enFuncionClon = new Set<number>();
      for (const f of a.funciones) {
        const par = fun.get(f.clave);
        if (par && par.origen !== origen) {
          for (let l = f.linea; l <= f.hasta; l++) enFuncionClon.add(l);
          m.funcionesClon.push({ nombre: f.nombre, archivo: relative(raiz, a.ruta), linea: f.linea, par: `${par.ruta}:${par.linea} ${par.nombre}${par.origen === 0 ? '' : ` (cliente ${origenes[par.origen]})`}` });
        }
      }
      const porLinea = new Map<number, [number, number]>();
      a.tokens.forEach((t, k) => {
        const e = porLinea.get(t.linea) ?? [0, 0];
        e[0]++; e[1] += cubierto[k];
        porLinea.set(t.linea, e);
      });
      // Las líneas clonadas seguidas (sin contar las vacías ni los comentarios) forman un bloque. Un bloque corto es una coincidencia, salvo que esté en una función clon.
      let bloque: number[] = [];
      const cerrar = (): void => {
        if (bloque.length >= seguidas || bloque.some((l) => enFuncionClon.has(l))) {
          m.bloques.push({ archivo: relative(raiz, a.ruta), desde: bloque[0]!, hasta: bloque.at(-1)!, lineas: bloque.length });
          m.duplicadoLineas += bloque.length;
        }
        bloque = [];
      };
      for (const [linea, [total, cub]] of porLinea) {
        m.lineasConCodigo++;
        if (cub / total >= FRACCION_DE_LINEA) bloque.push(linea); else cerrar();
      }
      cerrar();
    }
    salida[nombre] = m;
  });
  return salida;
}

// ---------------------------------------------------------------- la decisión: tope y crecimiento propio
export const TOPES = 'docs/arquitectura/funciones-comunes.json';
export type Resultado = { fallos: string[]; avisos: string[] };

/** Un `git` de solo lectura en `raiz`, sin las variables GIT_* de un gancho. null si falla. */
function git(raiz: string, ...args: string[]): string | null {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  try { return execFileSync('git', args, { cwd: raiz, env, encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; }
}

/**
 * El commit contra el que se compara. En el CI, `HEAD^1`: `HEAD` es la fusión del PR (o la de main) y su primer padre es la
 * base exacta; por eso `calidad` baja dos niveles de historial. En una máquina, el punto en que la rama salió de `origin/main`.
 */
export function baseDelCambio(raiz: string, enCI = process.env.GITHUB_ACTIONS === 'true'): string | null {
  return (enCI ? git(raiz, 'rev-parse', '--verify', '-q', 'HEAD^1^{commit}') : git(raiz, 'merge-base', 'HEAD', 'origin/main'))?.trim() || null;
}

/** Cuántas líneas clonadas agrega el cambio en el `src/` de `cliente`: las de ahora menos las que daría su `src/` de la base. */
function crecimientoPropio(raiz: string, base: string, cliente: string, ahora: number): number | null {
  const src = `Flujos/clientes/${cliente}/src/`;
  const rutas = git(raiz, 'ls-tree', '-r', '-z', '--name-only', base, '--', src);
  if (rutas === null) return null;
  const copia = mkdtempSync(join(tmpdir(), 'funciones-comunes-base-'));
  try {
    for (const ruta of rutas.split('\0').filter(Boolean)) {
      const texto = git(raiz, 'show', `${base}:${ruta}`);
      if (texto === null) return null;
      const destino = join(copia, ruta.slice(src.length));
      mkdirSync(dirname(destino), { recursive: true });
      writeFileSync(destino, texto);
    }
    const antes = medir(join(raiz, 'Flujos/clientes'), join(raiz, 'Flujos/src'), raiz, LINEAS_SEGUIDAS, { [cliente]: copia });
    return ahora - (antes[cliente]?.duplicadoLineas ?? 0);
  } finally { rmSync(copia, { recursive: true, force: true }); }
}

type Topes = Record<string, { duplicadoMax?: unknown }>;
const leerTopes = (texto: string): Topes => (JSON.parse(texto) as { topes?: Topes }).topes ?? {};
const esTope = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

/** Lo que cuenta de un cliente, para el mensaje: un renglón por archivo (`ruta: 12-18, 40-52`) y las funciones enteras repetidas. */
function detalle(m: Medida): string {
  const porArchivo = new Map<string, string[]>();
  for (const b of m.bloques) porArchivo.set(b.archivo, [...(porArchivo.get(b.archivo) ?? []), b.desde === b.hasta ? `${b.desde}` : `${b.desde}-${b.hasta}`]);
  return [
    'Líneas que cuentan (TODAS las del cliente: incluye las copias anteriores a este PR, no solo lo nuevo):',
    ...[...porArchivo].map(([archivo, lineas]) => `  - ${archivo}: ${lineas.join(', ')}`),
    ...(m.funcionesClon.length ? ['Funciones enteras repetidas (también incluye las anteriores):'] : []),
    ...m.funcionesClon.map((f) => `  - ${f.archivo}:${f.linea} ${f.nombre} repite ${f.par}`),
  ].join('\n');
}

/** Evalúa el repositorio de `raiz` contra `base`. Sin base no se puede saber quién creció: si hay que saberlo, falla. */
export function evaluar(raiz: string, base: string | null): Resultado {
  const fallos: string[] = [];
  const avisos: string[] = [];
  const topes = leerTopes(readFileSync(join(raiz, TOPES), 'utf8'));
  // El tope solo baja: se compara con el de la base. Si la base no tiene el archivo (el PR que lo trae), no hay con qué comparar.
  const enBase = base ? git(raiz, 'show', `${base}:${TOPES}`) : null;
  const topesDeBase = enBase === null ? null : leerTopes(enBase);
  for (const [t, e] of Object.entries(topes)) {
    const max = e?.duplicadoMax;
    if (!esTope(max)) { fallos.push(`${t}: "duplicadoMax" no es un entero de 0 en adelante.`); continue; }
    const antes = Object.hasOwn(topesDeBase ?? {}, t) ? topesDeBase![t]!.duplicadoMax : 0;
    if (topesDeBase && max > (antes as number)) fallos.push(`${t}: "duplicadoMax" sube de ${antes as number} a ${max} en ${TOPES}: el tope solo baja.`);
  }
  for (const [t, m] of Object.entries(medir(join(raiz, 'Flujos/clientes'), join(raiz, 'Flujos/src'), raiz))) {
    const max = Object.hasOwn(topes, t) ? topes[t]!.duplicadoMax : 0; // sin entrada, el tope es 0
    if (!esTope(max)) continue;
    const n = m.duplicadoLineas;
    if (n < max) avisos.push(`${t}: bajó a ${n} líneas clonadas; se puede bajar su "duplicadoMax" de ${max} en ${TOPES}.`);
    if (n <= max) continue;
    const propio = base ? crecimientoPropio(raiz, base, t, n) : null;
    if (propio === null) fallos.push(`${t}: ${n} líneas clonadas superan su tope de ${max} y no se pudo leer la base para saber si las agregó este cambio (en local: git fetch origin; en el CI: \`calidad\` necesita fetch-depth: 2).`);
    else if (propio < LINEAS_SEGUIDAS) avisos.push(`${t}: ${n} líneas clonadas, sobre su tope de ${max}, pero este cambio agregó ${Math.max(propio, 0)} en su src/ (se cuenta como copia desde ${LINEAS_SEGUIDAS}): creció lo común. No frena.`);
    else fallos.push(`${t}: este cambio agrega ${propio} líneas clonadas en Flujos/clientes/${t}/src/ y quedan ${n}, sobre su tope de ${max}. Incluir la pieza común en vez de copiarla; si la tienen dos clientes, subirla a Flujos/src/.\n${detalle(m)}`);
  }
  return { fallos, avisos };
}
