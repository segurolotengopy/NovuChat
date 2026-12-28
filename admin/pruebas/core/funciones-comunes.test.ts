/**
 * LAS FUNCIONES COMUNES SE COMPARTEN (Andres, 18/12/2026): la nueva arquitectura NO significa 100 % de código común:
 * cada cliente puede tener código propio, pero toda función que ya existe como pieza común en `Flujos/src/`, o que usan
 * dos o más clientes, debe compartirse. Esta barrera es PURA (lee el disco; sin emulador ni red) y complementa a
 * `codigo-propio.test.ts` (que frena cuánto código propio tiene un cliente) con lo que ese tope no ve: cuánto de ese
 * código es una copia.
 *
 * Mide, por cliente, las líneas de `Flujos/clientes/<t>/src/` clonadas de `Flujos/src/` o de otro cliente (método y
 * límites en `pruebas/lib/funciones-comunes.ts` y en `docs/arquitectura/funciones-comunes.md`) y falla si:
 *  (a) las líneas clonadas de un cliente superan su `duplicadoMax` de `docs/arquitectura/funciones-comunes.json`
 *      (el mensaje da archivo y líneas de cada bloque que cuenta, y las funciones clon con la pieza común que debe incluirse);
 *  (b) un cliente con código en `src/` no tiene entrada: un cliente nuevo nace con 0;
 *  (c) un `duplicadoMax` SUBE por encima del tope congelado de abajo, o una entrada nueva no es 0: el tope solo baja,
 *      salvo el caso «Cuando lo que crece es lo común» del documento. Cambiarlo es editar el JSON Y `TOPES_CONGELADOS`
 *      en el mismo PR; el aviso dice cuándo se puede bajar.
 * No cubre «misma función, otra implementación», `construir.mjs` ni `Flujos/experimental/` (ver el documento).
 * Cada regla trae su contraprueba con directorios temporales o con la función pura `problemas`.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CARPETA_FLUJOS_DEL_REPO } from '../lib/flujos-de-cliente';
import { type Medida, medir } from '../lib/funciones-comunes';

const RAIZ = join(CARPETA_FLUJOS_DEL_REPO, '..');
const CLIENTES = join(CARPETA_FLUJOS_DEL_REPO, 'clientes');
const COMUN = join(CARPETA_FLUJOS_DEL_REPO, 'src');
const TOPES = join(RAIZ, 'docs/arquitectura/funciones-comunes.json');

/**
 * TOPES CONGELADOS (medidos el 28/12/2026 sobre `origin/main`; el motivo de cada uno está en el JSON).
 * El JSON no puede declarar más que esto y un cliente que no está aquí nace con 0. Una cifra de esta lista solo BAJA, salvo el
 * caso «Cuando lo que crece es lo común» de `docs/arquitectura/funciones-comunes.md`: la revisión rechaza toda subida que no
 * cumpla sus tres condiciones.
 */
const TOPES_CONGELADOS: Readonly<Record<string, number>> = {
  'agenda-minima': 256,
  'casa-bermejo': 318,
  'novuchat': 311,
  'qtaco-redireccion': 0,
  'venta-minima': 790,
};

type Topes = { topes: Record<string, { duplicadoMax?: unknown }> };

type Medido = Pick<Medida, 'duplicadoLineas' | 'bloques' | 'funcionesClon'>;

/** Los bloques que cuentan, un renglón por archivo: `ruta: 12-18, 40-52`. */
function bloquesPorArchivo(m: Medido): string[] {
  const porArchivo = new Map<string, string[]>();
  for (const b of m.bloques) porArchivo.set(b.archivo, [...(porArchivo.get(b.archivo) ?? []), b.desde === b.hasta ? `${b.desde}` : `${b.desde}-${b.hasta}`]);
  return [...porArchivo].map(([archivo, lineas]) => `  - ${archivo}: ${lineas.join(', ')}`);
}

function problemas(medido: Record<string, Medido>, json: Topes, congelados: Readonly<Record<string, number>>): string[] {
  const salida: string[] = [];
  const topes = json.topes ?? {};
  for (const [t, e] of Object.entries(topes).sort(([a], [b]) => a.localeCompare(b))) {
    const max = e?.duplicadoMax;
    if (!Number.isInteger(max) || (max as number) < 0) { salida.push(`${t}: "duplicadoMax" no es un entero de 0 en adelante.`); continue; }
    const base = Object.hasOwn(congelados, t) ? congelados[t] : 0;
    if ((max as number) > base) salida.push(`${t}: "duplicadoMax" ${max as number} sube sobre el tope congelado ${base}: el tope solo baja, salvo el caso «Cuando lo que crece es lo común» de funciones-comunes.md${Object.hasOwn(congelados, t) ? '' : ' (un cliente nuevo nace con 0)'}.`);
  }
  for (const [t, m] of Object.entries(medido).sort(([a], [b]) => a.localeCompare(b))) {
    const e = topes[t];
    if (!e) { salida.push(`${t}: tiene ${m.duplicadoLineas} líneas clonadas y no tiene entrada en funciones-comunes.json (un cliente nuevo nace con 0).`); continue; }
    if (Number.isInteger(e.duplicadoMax) && m.duplicadoLineas > (e.duplicadoMax as number)) {
      const clones = m.funcionesClon.map((f) => `  - ${f.archivo}:${f.linea} ${f.nombre} repite ${f.par}`);
      const detalle = ['Líneas que cuentan (TODAS las del cliente: incluye las copias anteriores a este PR, no solo lo nuevo):', ...bloquesPorArchivo(m), ...(clones.length ? ['Funciones enteras repetidas (también incluye las anteriores):', ...clones] : [])];
      salida.push(`${t}: ${m.duplicadoLineas} líneas clonadas superan su tope de ${e.duplicadoMax as number} (+${m.duplicadoLineas - (e.duplicadoMax as number)}). Incluir la pieza común en vez de copiarla; si la tienen dos clientes, subirla a Flujos/src/. Si el PR no toca este cliente, lo que creció es Flujos/src/ (ver «Cuando lo que crece es lo común» en funciones-comunes.md).\n${detalle.join('\n')}`);
    }
  }
  return salida;
}

function avisos(medido: Record<string, Pick<Medida, 'duplicadoLineas'>>, json: Topes): string[] {
  return Object.entries(json.topes ?? {})
    .filter(([t, e]) => Number.isInteger(e?.duplicadoMax) && (medido[t]?.duplicadoLineas ?? 0) < (e.duplicadoMax as number))
    .map(([t, e]) => `${t}: bajó a ${medido[t]?.duplicadoLineas ?? 0} líneas clonadas; se puede bajar su "duplicadoMax" de ${e.duplicadoMax as number} en funciones-comunes.json y en TOPES_CONGELADOS.`)
    .sort();
}

// ---------- directorios temporales ----------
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

function arbol(archivos: Record<string, string>): { raiz: string; clientes: string; comun: string } {
  const raiz = mkdtempSync(join(tmpdir(), 'funciones-comunes-'));
  temporales.push(raiz);
  for (const [ruta, contenido] of Object.entries(archivos)) {
    const completa = join(raiz, ruta);
    mkdirSync(join(completa, '..'), { recursive: true });
    writeFileSync(completa, contenido);
  }
  return { raiz, clientes: join(raiz, 'Flujos/clientes'), comun: join(raiz, 'Flujos/src') };
}

describe('funciones comunes compartidas: lo medido hoy', () => {
  const json = JSON.parse(readFileSync(TOPES, 'utf8')) as Topes;
  const medido = medir(CLIENTES, COMUN, RAIZ);

  it('ningún cliente supera su duplicadoMax', () => {
    const bajar = avisos(medido, json);
    if (bajar.length) console.warn(`funciones-comunes: se puede bajar un tope.\n  ${bajar.join('\n  ')}`);
    const fallos = problemas(medido, json, TOPES_CONGELADOS);
    expect(fallos, fallos.join('\n')).toEqual([]);
  });

  it('el JSON y los topes congelados coinciden', () => {
    const del = Object.fromEntries(Object.entries(json.topes).map(([t, e]) => [t, e.duplicadoMax]));
    expect(del).toEqual({ ...TOPES_CONGELADOS });
  });
});

describe('funciones comunes compartidas: contrapruebas', () => {
  it('un clon plantado (misma función con el prefijo cambiado) falla y nombra la pieza común', () => {
    const d = arbol({
      'Flujos/src/modulos/uno/limpiar.js': FUNCION_COMUN('abc'),
      'Flujos/clientes/zeta/src/lib/limpiar.js': FUNCION_COMUN('zz'),
    });
    const medido = medir(d.clientes, d.comun, d.raiz);
    expect(medido.zeta.duplicadoLineas).toBeGreaterThan(5);
    expect(medido.zeta.funcionesClon.map((f) => f.par.split(' ')[0])).toEqual(['Flujos/src/modulos/uno/limpiar.js:2']);
    const fallos = problemas(medido, { topes: { zeta: { duplicadoMax: 0 } } }, { zeta: 0 });
    expect(fallos).toHaveLength(1);
    expect(fallos[0]).toMatch(/superan su tope de 0/);
    expect(fallos[0]).toMatch(/Flujos\/src\/modulos\/uno\/limpiar\.js/);
  });

  it('el mismo clon entre dos clientes también falla', () => {
    const d = arbol({
      'Flujos/clientes/alfa/src/limpiar.js': FUNCION_COMUN('al'),
      'Flujos/clientes/beta/src/limpiar.js': FUNCION_COMUN('be'),
    });
    const medido = medir(d.clientes, d.comun, d.raiz);
    expect(medido.alfa.duplicadoLineas).toBeGreaterThan(5);
    expect(medido.beta.duplicadoLineas).toBeGreaterThan(5);
    expect(problemas(medido, { topes: { alfa: { duplicadoMax: 0 }, beta: { duplicadoMax: 0 } } }, { alfa: 0, beta: 0 })).toHaveLength(2);
  });

  it('código distinto del común pasa', () => {
    const d = arbol({
      'Flujos/src/modulos/uno/limpiar.js': FUNCION_COMUN('abc'),
      'Flujos/clientes/zeta/src/lib/turnos.js': FUNCION_DISTINTA,
    });
    const medido = medir(d.clientes, d.comun, d.raiz);
    expect(medido.zeta.duplicadoLineas).toBe(0);
    expect(medido.zeta.funcionesClon).toEqual([]);
    expect(problemas(medido, { topes: { zeta: { duplicadoMax: 0 } } }, { zeta: 0 })).toEqual([]);
  });

  it('agregar una copia a un cliente dentro de su tope falla, y quitarla vuelve a pasar', () => {
    const d = arbol({
      'Flujos/src/modulos/uno/limpiar.js': FUNCION_COMUN('abc'),
      'Flujos/clientes/zeta/src/lib/turnos.js': FUNCION_DISTINTA,
    });
    const fallos = () => problemas(medir(d.clientes, d.comun, d.raiz), { topes: { zeta: { duplicadoMax: 0 } } }, { zeta: 0 });
    const copia = join(d.clientes, 'zeta/src/lib/limpiar.js');
    expect(fallos()).toEqual([]);
    writeFileSync(copia, FUNCION_COMUN('zz'));
    expect(fallos().join('\n')).toMatch(/superan su tope de 0/);
    rmSync(copia);
    expect(fallos()).toEqual([]);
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
    const fallo = problemas(medido, { topes: { zeta: { duplicadoMax: 0 } } }, { zeta: 0 }).join('\n');
    expect(fallo).toMatch(/Flujos\/clientes\/zeta\/src\/a\.js: 2-4/);
    expect(fallo).toMatch(/incluye las copias anteriores a este PR/);
  });

  it('un cliente nuevo por datos (sin código en `src/`) no necesita entrada', () => {
    const d = arbol({
      'Flujos/src/modulos/uno/limpiar.js': FUNCION_COMUN('abc'),
      'Flujos/clientes/nuevo/flujo.json': '{}',
    });
    expect(medir(d.clientes, d.comun, d.raiz)).toEqual({});
    expect(problemas({}, { topes: {} }, {})).toEqual([]);
  });

  it('un archivo que no se puede analizar falla en vez de quedar sin medir', () => {
    const d = arbol({ 'Flujos/src/roto.js': 'function (', 'Flujos/clientes/zeta/src/a.js': FUNCION_DISTINTA });
    expect(() => medir(d.clientes, d.comun, d.raiz)).toThrow(/roto\.js no se puede analizar/);
  });

  it('un clon que no supera su tope declarado pasa (el trinquete mide, no prohíbe lo ya medido)', () => {
    const d = arbol({
      'Flujos/src/modulos/uno/limpiar.js': FUNCION_COMUN('abc'),
      'Flujos/clientes/zeta/src/limpiar.js': FUNCION_COMUN('zz'),
    });
    const medido = medir(d.clientes, d.comun, d.raiz);
    const n = medido.zeta.duplicadoLineas;
    expect(problemas(medido, { topes: { zeta: { duplicadoMax: n } } }, { zeta: n })).toEqual([]);
  });

  it('subir un tope falla, también el de un cliente que no estaba congelado', () => {
    const medido = { zeta: { duplicadoLineas: 3, bloques: [], funcionesClon: [] } };
    expect(problemas(medido, { topes: { zeta: { duplicadoMax: 10 } } }, { zeta: 5 }).join('\n')).toMatch(/sube sobre el tope congelado 5/);
    expect(problemas({}, { topes: { nuevo: { duplicadoMax: 1 } } }, {}).join('\n')).toMatch(/nace con 0/);
    expect(problemas({}, { topes: { nuevo: { duplicadoMax: 0 } } }, {})).toEqual([]);
  });

  it('un cliente con código y sin entrada falla; un tope mal formado falla', () => {
    expect(problemas({ nuevo: { duplicadoLineas: 0, bloques: [], funcionesClon: [] } }, { topes: {} }, {}).join('\n')).toMatch(/no tiene entrada/);
    expect(problemas({}, { topes: { zeta: { duplicadoMax: -1 } } }, {}).join('\n')).toMatch(/entero de 0/);
    expect(problemas({}, { topes: { zeta: { duplicadoMax: '3' } } }, {}).join('\n')).toMatch(/entero de 0/);
  });

  it('avisa que se puede bajar un tope que ya no se alcanza', () => {
    expect(avisos({ zeta: { duplicadoLineas: 2 } }, { topes: { zeta: { duplicadoMax: 9 } } }).join('\n')).toMatch(/se puede bajar/);
    expect(avisos({ zeta: { duplicadoLineas: 9 } }, { topes: { zeta: { duplicadoMax: 9 } } })).toEqual([]);
  });
});
