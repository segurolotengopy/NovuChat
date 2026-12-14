/**
 * VERIFICADOR DE REFERENCIAS DE NODOS (core, sin agente): `Flujos/src/core/sin-agente/referencias.mjs`.
 * Una sola función para todos los constructores; esta suite la prueba con flujos mínimos, con contraprueba por cada forma de comillas y por la referencia dinámica.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { problemasDeReferencias, referenciasDeNodos } from '../../../Flujos/src/core/sin-agente/referencias.mjs';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '../../..');

type Nodo = { name: string; parameters: Record<string, unknown> };
const flujo = (codigoB: string, extra: Nodo[] = []) => ({
  nodes: [{ name: 'A', parameters: {} }, { name: 'B', parameters: { jsCode: codigoB } }, ...extra],
  connections: { A: { main: [[{ node: 'B' }]] } },
});

describe('referencias de nodos: la función común', () => {
  it('un literal a un antecesor que existe no da hallazgos (comillas simples, dobles e invertidas)', () => {
    for (const c of ["$('A').first()", '$("A").first()', "$node['A'].json", '$node["A"].json', "$items('A')", '$items("A")']) {
      expect(problemasDeReferencias(flujo(`return ${c};`))).toEqual([]);
    }
  });

  it('contraprueba: un literal a un nodo inexistente falla, con cada forma de comillas', () => {
    for (const c of ["$('Fantasma')", '$("Fantasma")', "$node['Fantasma']", '$node["Fantasma"]', "$items('Fantasma')", '$items("Fantasma")']) {
      const p = problemasDeReferencias(flujo(`return ${c};`));
      expect(p.length, c).toBe(1);
      expect(p[0]).toContain('NO existe');
    }
  });

  it('las comillas invertidas no son un literal: son una referencia dinámica y, mezclada con un literal, se rechaza', () => {
    const p = problemasDeReferencias(flujo("const a = $('A'); const b = $(`A`);"));
    expect(p.some((x) => x.includes('mezcla'))).toBe(true);
  });

  it('un nodo que existe pero no es antecesor falla', () => {
    const f = flujo('return 1;', [{ name: 'C', parameters: { jsCode: "return $('B');" } }]);
    const p = problemasDeReferencias(f);
    expect(p).toHaveLength(1);
    expect(p[0]).toContain('NO es su antecesor');
  });

  it('la referencia dinámica sola se acepta; mezclada con un literal se rechaza', () => {
    expect(problemasDeReferencias(flujo('const n = "A"; return $(n);'))).toEqual([]);
    const p = problemasDeReferencias(flujo("const n = 'A'; return [$('A'), $(n)];"));
    expect(p).toHaveLength(1);
    expect(p[0]).toContain('mezcla');
  });

  it('cn*() con literal exige nombrar también el nodo con $(\'X\') literal', () => {
    const p = problemasDeReferencias(flujo("return [$('A'), cnNodo('Otro')];"));
    expect(p.some((x) => x.includes('por cn*()'))).toBe(true);
  });

  it('los comentarios no cuentan y las expresiones `={{ }}` sí', () => {
    expect(problemasDeReferencias(flujo("// $('Fantasma')\n/* $('Fantasma') */ return 1;"))).toEqual([]);
    const f = { nodes: [{ name: 'A', parameters: {} }, { name: 'B', parameters: { texto: "={{ $('Fantasma').json.x }}" } }], connections: { A: { main: [[{ node: 'B' }]] } } };
    expect(problemasDeReferencias(f)).toHaveLength(1);
  });

  it('referenciasDeNodos lista literales por nodo', () => {
    const r = referenciasDeNodos(flujo("return $('A');").nodes);
    expect(r.find((x) => x.nodo === 'B')?.literales).toEqual(['A']);
  });

  it('los constructores la importan del core y ya no la llevan copiada', () => {
    // Hasta el 29/11/2026: rroca-ruben, rroca-emma y rroca-evy (dados de baja el 23/11). Hoy, los armadores vivos que la importan.
    // Walisuma (Etapa 1 de su migración) y Casa Bermejo (E1, 14/12/2026) la toman a través del armador común de venta digital: el armador la importa del core y Walisuma usa el armador.
    const leer = (ruta: string): string => readFileSync(join(RAIZ, ruta), 'utf8');
    expect(problemasDeImportacion(leer('Flujos/clientes/casa-bermejo/construir.mjs'), "from '../../src/modulos/venta-digital/construir-venta.mjs'"), 'casa-bermejo').toEqual([]);
    expect(problemasDeImportacion(leer('Flujos/src/modulos/venta-digital/construir-venta.mjs'), "from '../../core/sin-agente/referencias.mjs'"), 'armador de venta').toEqual([]);
    expect(problemasDeImportacion(leer('Flujos/clientes/walisuma/construir.mjs'), "from '../../src/modulos/venta-digital/construir-venta.mjs'"), 'walisuma').toEqual([]);
    const nucleo = readFileSync(join(RAIZ, 'Flujos/src/core/sin-agente/referencias.mjs'), 'utf8');
    expect(nucleo).not.toMatch(/experimental\/|clientes\//);
  });

  it('contraprueba de la guardia: sin el import, o con la función copiada, falla', () => {
    const IMPORT = "from '../../src/modulos/venta-digital/construir-venta.mjs'";
    expect(problemasDeImportacion(`import { crearArmadorDeVenta } ${IMPORT};`, IMPORT)).toEqual([]);
    expect(problemasDeImportacion("import { x } from './otro.mjs';", IMPORT)).toEqual(['no importa la pieza común']);
    expect(problemasDeImportacion(`import { a } ${IMPORT};\nconst REF_LITERAL = /x/;`, IMPORT)).toEqual(['lleva copiado REF_LITERAL']);
    expect(problemasDeImportacion(`import { a } ${IMPORT};\nfunction problemasDeReferencias() {}`, IMPORT)).toEqual(['lleva copiada problemasDeReferencias']);
  });
});

/** Lo que falta para que un constructor use la verificación del core sin copiarla: importar la pieza común indicada y no llevar la función ni su expresión. */
function problemasDeImportacion(texto: string, importacion: string): string[] {
  const p: string[] = [];
  if (!texto.includes(importacion)) p.push('no importa la pieza común');
  if (/const REF_LITERAL/.test(texto)) p.push('lleva copiado REF_LITERAL');
  if (/function problemasDeReferencias/.test(texto)) p.push('lleva copiada problemasDeReferencias');
  return p;
}
