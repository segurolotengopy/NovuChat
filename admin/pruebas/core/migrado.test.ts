/**
 * «MIGRADO» (M1 a M7) Y EL TABLERO DE LA MIGRACIÓN (etapa 0, 12/11/2026). Definición: `docs/arquitectura/migrado.md`; tablero:
 * `docs/arquitectura/migracion.md`.
 *
 *  - El tablero tiene una fila por cada flujo de producción del disco y viceversa (un flujo nuevo, o una mudanza que olvida su fila, falla).
 *  - Las filas en estado `mudado` pasan M1 a M7. Desde el PR-0b hay al menos una (Walisuma); la prueba exige que haya, para que no pase en vacío.
 *  - Cada regla trae su contraprueba, NEGANDO, en un directorio temporal: un flujo mudado correcto pasa y cada mutación rompe justo su punto.
 *
 * HERMÉTICA: lee el repositorio y un directorio temporal; no usa red ni emulador y no publica nada.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { flujosDeProduccion } from '../lib/flujos-de-cliente';
import { variantesDeNodo } from './migracion/comprobaciones';
import {
  PRUEBAS_COMUNES, contextoReal, importaListaUnica, leerTablero, tieneFilaDeVersiones, problemasDeHuellas, problemasDeMigrado, problemasDelTablero, rutaDeFila, type Contexto, type Fila,
} from './migracion/migrado';

const TABLERO = join(contextoReal().repo, 'docs', 'arquitectura', 'migracion.md');
const filas = leerTablero(readFileSync(TABLERO, 'utf8'));

describe('tablero de la migración: una fila por flujo de producción', () => {
  it('la tabla de migracion.md se lee y coincide con los flujos de producción del disco, en cualquiera de las dos carpetas', () => {
    expect(filas.length).toBeGreaterThan(20);
    expect(problemasDelTablero(filas, flujosDeProduccion())).toEqual([]);
  });

  it('la huella de CADA fila (pendiente o mudada, de cualquier clase) es el sha256 del JSON versionado del disco', () => {
    expect(problemasDeHuellas(filas, contextoReal().flujos)).toEqual([]);
  });

  it('las filas pendientes no pasan por M1 a M7: solo las mudadas; cada fila mudada del tablero cumple los siete puntos', () => {
    const mudadas = filas.filter((f) => f.estado === 'mudado');
    // Desde el PR-0b (Walisuma) hay filas mudadas: sin al menos una, el bucle de abajo no comprobaría nada.
    expect(mudadas.length).toBeGreaterThan(0);
    for (const f of mudadas) expect(problemasDeMigrado(f), rutaDeFila(f)).toEqual([]);
    expect(filas.every((f) => f.estado === 'pendiente' || f.estado === 'mudado')).toBe(true);
  });

  it('el dueño de cada fila es uno de los dos declarados: Rearquitectura o por asignar (Principal)', () => {
    for (const f of filas) expect(['Rearquitectura', 'por asignar (Principal)'], f.json).toContain(f.dueno);
  });

  it('los congelados (decisión D3 y captación mínima, 13/11/2026) son 3 y ninguno está mudado: se retiran en un PR aparte, no se mudan', () => {
    // Eran 5 hasta el 29/11/2026: los dos de las doctoras se retiraron con la baja del cliente.
    const congelados = filas.filter((f) => f.clase === 'congelado');
    expect(congelados).toHaveLength(3);
    for (const f of congelados) expect(f.estado, f.json).toBe('pendiente');
  });
});

// ---------------------------------------------------------------------------
// Contrapruebas del tablero
// ---------------------------------------------------------------------------

const HUELLA_OK = '1ca574f2-d525b6ff-72b4f14e-ebabd17a-da00af9a-797d71cf-c427eb91-4ea70cc1';
const fila = (p: Partial<Fila> = {}): Fila => ({
  json: 'a.json', carpeta: 'experimental/a', clase: 'vivo', armador: 'construir.mjs', falta: 'M1', dueno: 'd', estado: 'pendiente', huella: HUELLA_OK, ...p,
});

describe('contrapruebas del tablero', () => {
  it('una fila completa y sin faltantes pasa', () => {
    expect(problemasDelTablero([fila()], ['experimental/a/a.json'])).toEqual([]);
  });

  it('un flujo del disco sin fila falla, y una fila sin flujo en el disco también', () => {
    expect(problemasDelTablero([], ['experimental/a/a.json'])).toEqual([expect.stringContaining('no tiene fila')]);
    expect(problemasDelTablero([fila()], [])).toEqual([expect.stringContaining('no es un flujo de producción del disco')]);
  });

  it('la mudanza no rompe la correspondencia: la fila de experimental/ sirve para el flujo en clientes/ y al revés', () => {
    expect(problemasDelTablero([fila()], ['clientes/a/a.json'])).toEqual([]);
    expect(problemasDelTablero([fila({ carpeta: 'clientes/a' })], ['experimental/a/a.json'])).toEqual([]);
  });

  it('una fila duplicada, una clase o un estado inventados, un dueño vacío y una huella mal formada fallan', () => {
    expect(problemasDelTablero([fila(), fila()], ['a/a.json'].map((x) => `experimental/${x}`))).toEqual([expect.stringContaining('2 filas')]);
    expect(problemasDelTablero([fila({ clase: 'otra' })], ['experimental/a/a.json'])).toEqual([expect.stringContaining('la clase')]);
    expect(problemasDelTablero([fila({ estado: 'hecho' })], ['experimental/a/a.json'])).toEqual([expect.stringContaining('el estado')]);
    expect(problemasDelTablero([fila({ dueno: ' ' })], ['experimental/a/a.json'])).toEqual([expect.stringContaining('sin dueño')]);
    // Sin guiones (hex corrido), con mayúsculas y de otro largo: ninguna es el formato en 8 grupos de 8.
    for (const h of [HUELLA_OK.replace(/-/g, ''), HUELLA_OK.toUpperCase(), HUELLA_OK.slice(0, -9)]) {
      expect(problemasDelTablero([fila({ huella: h })], ['experimental/a/a.json']), h).toEqual([expect.stringContaining('la huella')]);
    }
  });

  it('leerTablero rechaza una tabla con otra cabecera o con una fila de otro ancho', () => {
    expect(() => leerTablero('| JSON | carpeta |\n|---|---|\n| a | b |')).toThrow(/debe empezar por/);
    const buena = readFileSync(TABLERO, 'utf8').split('\n');
    const i = buena.findIndex((l) => l.startsWith(`| ${filas[0]!.json} `));
    buena[i] = `| ${filas[0]!.json} | ${filas[0]!.carpeta} |`;
    expect(() => leerTablero(buena.join('\n'))).toThrow(/no tiene 8 columnas/);
  });
});

// ---------------------------------------------------------------------------
// Contrapruebas de M1 a M7, en un directorio temporal
// ---------------------------------------------------------------------------

const ENCABEZADO_VERSIONES = '| Cliente | `--env` | Flujo versionado | Excepción declarada |\n|---|---|---|---|\n';
const agrupar =(hex: string): string => hex.match(/.{8}/g)!.join('-');
const sha = (texto: string): string => agrupar(createHash('sha256').update(texto).digest('hex'));

interface Montaje { raiz: string; ctx: Contexto; fila: Fila; ruta: string }

/** Un repositorio en miniatura con UN flujo mudado correcto: carpeta, PROPIO.md, JSON, fila de versiones y las siete pruebas. */
function montar(): Montaje {
  const raiz = mkdtempSync(join(tmpdir(), 'migrado-'));
  const carpeta = join(raiz, 'Flujos', 'clientes', 'x');
  mkdirSync(carpeta, { recursive: true });
  writeFileSync(join(carpeta, 'PROPIO.md'), '# x\n');
  const [normalizar] = variantesDeNodo('Normalizar entrada');
  const [procesar] = variantesDeNodo('Procesar respuesta');
  const flujo = {
    name: 'x',
    nodes: [
      { name: 'Reportar mensaje (entrante)', type: 'n8n-nodes-base.httpRequest', parameters: {} },
      { name: 'Normalizar entrada', type: 'n8n-nodes-base.code', parameters: { jsCode: `const LIB = 1;\n${normalizar}` } },
      { name: 'Procesar respuesta', type: 'n8n-nodes-base.code', parameters: { jsCode: procesar } },
    ],
    connections: {},
  };
  const texto = `${JSON.stringify(flujo, null, 2)}\n`;
  writeFileSync(join(carpeta, 'x.json'), texto);
  writeFileSync(join(raiz, 'versiones.md'), `${ENCABEZADO_VERSIONES}| X | \`.env\` | \`Flujos/clientes/x/x.json\` | — |\n`);
  const pruebas = PRUEBAS_COMUNES.map((r) => join(raiz, r.replace(/\//g, '__')));
  for (const p of pruebas) writeFileSync(p, "import { flujosDeProduccion } from './lib/flujos-de-cliente';\n");
  const ctx: Contexto = { flujos: join(raiz, 'Flujos'), repo: raiz, versiones: join(raiz, 'versiones.md'), pruebas, correr: () => 0 };
  return { raiz, ctx, ruta: join(carpeta, 'x.json'), fila: fila({ json: 'x.json', carpeta: 'clientes/x', estado: 'mudado', huella: sha(texto) }) };
}
function conMontaje(prueba: (m: Montaje) => void): void {
  const m = montar();
  try { prueba(m); } finally { rmSync(m.raiz, { recursive: true, force: true }); }
}

describe('M1 a M7, NEGANDO, en un directorio temporal', () => {
  it('un flujo mudado correcto cumple los siete puntos', () => {
    conMontaje((m) => expect(problemasDeMigrado(m.fila, m.ctx)).toEqual([]));
  });

  it('M1: sin PROPIO.md, o en experimental/, falla', () => {
    conMontaje((m) => {
      rmSync(join(m.raiz, 'Flujos', 'clientes', 'x', 'PROPIO.md'));
      expect(problemasDeMigrado(m.fila, m.ctx)).toEqual([expect.stringMatching(/^M1:/)]);
    });
    conMontaje((m) => expect(problemasDeMigrado({ ...m.fila, carpeta: 'experimental/x' }, m.ctx).join('\n')).toMatch(/M1:/));
  });

  it('M2: un constructor que sale distinto de 0 falla; sin constructor falla; el ensamblador que no dice idéntico falla', () => {
    conMontaje((m) => {
      expect(problemasDeMigrado(m.fila, { ...m.ctx, correr: () => 1 })).toEqual([expect.stringMatching(/^M2:.*no sale 0/)]);
      expect(problemasDeMigrado({ ...m.fila, armador: 'ninguno' }, m.ctx)).toEqual([expect.stringMatching(/^M2:.*sin constructor/)]);
      expect(problemasDeMigrado({ ...m.fila, armador: 'ensamblador' }, { ...m.ctx, correr: () => 2 })).toEqual([expect.stringMatching(/^M2:.*ensamblador/)]);
      expect(problemasDeMigrado({ ...m.fila, armador: 'ensamblador' }, m.ctx)).toEqual([]);
    });
  });

  it('M2: el ensamblador recibe la ruta de la fila y exige manifiesto (sin manifiesto no cuenta como verificado)', () => {
    conMontaje((m) => {
      const llamadas: string[][] = [];
      const ctx = { ...m.ctx, correr: (_c: string, args: string[]) => { llamadas.push(args); return 0; } };
      expect(problemasDeMigrado({ ...m.fila, armador: 'ensamblador' }, ctx)).toEqual([]);
      expect(llamadas[0]?.slice(1)).toEqual(['verificar', '--exigir-manifiesto', 'clientes/x/x.json']);
      // Con el ensamblador real: esa ruta no existe en el repo, y M2 falla por eso (no por «sin manifiesto»: la causa se nombra bien).
      const real = { ...m.ctx, correr: contextoReal().correr };
      expect(problemasDeMigrado({ ...m.fila, armador: 'ensamblador' }, real)).toEqual(['M2: el ensamblador no dice «idéntico» para esa ruta']);
      // Negando: cada causa con su texto. Un JSON que difiere (salida 1) no se confunde con «sin manifiesto» (salida 3).
      const difiere = { ...m.ctx, correr: () => 1 };
      expect(problemasDeMigrado({ ...m.fila, armador: 'ensamblador' }, difiere)).toEqual(['M2: el ensamblador no dice «idéntico» para esa ruta']);
      const sinManifiesto = { ...m.ctx, correr: () => 3 };
      expect(problemasDeMigrado({ ...m.fila, armador: 'ensamblador' }, sinManifiesto)).toEqual([expect.stringMatching(/^M2: sin manifiesto para esa ruta/)]);
    });
  });

  it('M2: el constructor corre de verdad en la carpeta del flujo, con --verificar y los argumentos de la fila', () => {
    conMontaje((m) => {
      const carpeta = join(m.raiz, 'Flujos', 'clientes', 'x');
      writeFileSync(join(carpeta, 'construir.mjs'), "process.exit(process.argv.includes('--verificar') && process.argv.includes('--todos') ? 0 : 1);\n");
      const real = { ...m.ctx, correr: contextoReal().correr };
      expect(problemasDeMigrado({ ...m.fila, armador: 'construir.mjs --todos' }, real)).toEqual([]);
      expect(problemasDeMigrado({ ...m.fila, armador: 'construir.mjs' }, real)).toEqual([expect.stringMatching(/^M2:/)]);
    });
  });

  it('huellas: se comparan en TODAS las filas (pendiente, vivo, demo…), no solo en las mudadas; un byte cambiado, un JSON ausente o la otra carpeta', () => {
    conMontaje((m) => {
      const flujos = join(m.raiz, 'Flujos');
      const pendiente = { ...m.fila, estado: 'pendiente', clase: 'vivo' };
      expect(problemasDeHuellas([pendiente], flujos)).toEqual([]);
      writeFileSync(m.ruta, `${readFileSync(m.ruta, 'utf8')} `);
      expect(problemasDeHuellas([pendiente], flujos)).toEqual([expect.stringContaining('no es la huella de su fila (fila pendiente, vivo)')]);
      expect(problemasDeHuellas([{ ...pendiente, clase: 'barrido' }], flujos)).toHaveLength(1);
      expect(problemasDeHuellas([{ ...pendiente, json: 'otro.json' }], flujos)).toEqual([expect.stringContaining('no existe en el disco')]);
      // La fila de experimental/ encuentra el flujo ya mudado a clientes/ (misma identidad).
      expect(problemasDeHuellas([{ ...pendiente, carpeta: 'experimental/x', huella: sha(readFileSync(m.ruta, 'utf8')) }], flujos)).toEqual([]);
    });
  });

  it('M3: un byte cambiado contra la huella falla', () => {
    conMontaje((m) => {
      writeFileSync(m.ruta, `${readFileSync(m.ruta, 'utf8')} `);
      expect(problemasDeMigrado(m.fila, m.ctx)).toEqual([expect.stringMatching(/^M3:/)]);
    });
  });

  it('M4: un nodo común con código propio sin excepción falla; uno ausente no cuenta', () => {
    conMontaje((m) => {
      const j = JSON.parse(readFileSync(m.ruta, 'utf8')) as { nodes: { name: string; parameters: { jsCode?: string } }[] };
      j.nodes.find((n) => n.name === 'Normalizar entrada')!.parameters.jsCode = 'return [];';
      const texto = `${JSON.stringify(j, null, 2)}\n`;
      writeFileSync(m.ruta, texto);
      expect(problemasDeMigrado({ ...m.fila, huella: sha(texto) }, m.ctx)).toEqual([expect.stringMatching(/^M4:.*Normalizar entrada/)]);
    });
  });

  it('M5: sin la red NIEGA_IA de core (o con otra) falla si el flujo atiende a un cliente; si no atiende, no se exige', () => {
    conMontaje((m) => {
      const j = JSON.parse(readFileSync(m.ruta, 'utf8')) as { nodes: { name: string; parameters: { jsCode?: string } }[] };
      j.nodes.find((n) => n.name === 'Procesar respuesta')!.parameters.jsCode = 'const EV_NIEGA_IA = /\\bhumano\\b/i;';
      const texto = `${JSON.stringify(j, null, 2)}\n`;
      writeFileSync(m.ruta, texto);
      expect(problemasDeMigrado({ ...m.fila, huella: sha(texto) }, m.ctx).filter((x) => x.startsWith('M5'))).toEqual([expect.stringMatching(/^M5:.*NIEGA_IA/)]);
      j.nodes = j.nodes.filter((n) => n.name !== 'Reportar mensaje (entrante)' && n.name !== 'Procesar respuesta');
      const sinAtender = `${JSON.stringify(j, null, 2)}\n`;
      writeFileSync(m.ruta, sinAtender);
      expect(problemasDeMigrado({ ...m.fila, huella: sha(sinAtender) }, m.ctx).filter((x) => x.startsWith('M5'))).toEqual([]);
    });
  });

  it('M6: una prueba común que no descubre con la lista única, o que no existe, falla', () => {
    conMontaje((m) => {
      writeFileSync(m.ctx.pruebas[2]!, "const FLUJOS = ['a.json'];\n");
      expect(problemasDeMigrado(m.fila, m.ctx)).toEqual([expect.stringMatching(/^M6:/)]);
      rmSync(m.ctx.pruebas[0]!);
      expect(problemasDeMigrado(m.fila, m.ctx)).toHaveLength(2);
    });
  });

  it('M7: sin fila en versiones-por-cliente.md falla', () => {
    conMontaje((m) => {
      writeFileSync(m.ctx.versiones, `${ENCABEZADO_VERSIONES}| Otro | \`.env\` | \`Flujos/clientes/otro/otro.json\` | — |\n`);
      expect(problemasDeMigrado(m.fila, m.ctx)).toEqual([expect.stringMatching(/^M7:/)]);
      writeFileSync(m.ctx.versiones, 'x.json sin tabla\n');
      expect(problemasDeMigrado(m.fila, m.ctx)).toEqual([expect.stringMatching(/^M7:/)]);
    });
  });

  it('M7: un nombre que contiene a otro no cuenta, ni una fila de otra tabla del documento; la otra carpeta (experimental/ o clientes/) sí', () => {
    const fila = `${ENCABEZADO_VERSIONES}| A | \`.env\` | \`Flujos/experimental/y/prefijo.x.json\` | — |\n`;
    expect(tieneFilaDeVersiones(fila, 'clientes/x/x.json')).toBe(false); // «x.json» está dentro de «prefijo.x.json»
    expect(tieneFilaDeVersiones(fila, 'experimental/y/prefijo.x.json')).toBe(true);
    expect(tieneFilaDeVersiones(fila, 'clientes/y/prefijo.x.json')).toBe(true);
    const otraTabla = `${ENCABEZADO_VERSIONES}\n| Salida | Nodos |\n|---|---|\n| \`Flujos/experimental/x/x.json\` | 1 → 2 |\n`;
    expect(tieneFilaDeVersiones(otraTabla, 'experimental/x/x.json')).toBe(false);
    expect(tieneFilaDeVersiones('| Salida | Nodos |\n|---|---|\n| `Flujos/x/x.json` | 1 |\n', 'x/x.json')).toBe(false);
  });

  it('M6: un comentario o una cadena que nombra lib/flujos-de-cliente no es importarla', () => {
    expect(importaListaUnica("import { flujosDeProduccion } from './lib/flujos-de-cliente';\n")).toBe(true);
    expect(importaListaUnica("import { a,\n  b } from '../lib/flujos-de-cliente.ts';\n")).toBe(true);
    expect(importaListaUnica("// import { flujosDeProduccion } from './lib/flujos-de-cliente';\n")).toBe(false);
    expect(importaListaUnica("/* import x from './lib/flujos-de-cliente'; */\nconst a = 1;\n")).toBe(false);
    expect(importaListaUnica("const s = 'lib/flujos-de-cliente';\n")).toBe(false);
  });

  it('las siete pruebas comunes existen en el repositorio y descubren con la lista única (el M6 real)', () => {
    expect(PRUEBAS_COMUNES).toHaveLength(7);
    const real = contextoReal();
    for (const p of real.pruebas) expect(importaListaUnica(readFileSync(p, 'utf8')), p).toBe(true);
  });
});
