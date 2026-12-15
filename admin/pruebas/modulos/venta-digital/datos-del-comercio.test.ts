/**
 * `datos-del-comercio.js` (E2 de la migración de un segundo tenant de venta digital, 15/12/2026) es el bloque «LOS DATOS DEL COMERCIO» de `ficha.js` (accesores de «Config base»: `vdDato`, `vdTextoFijo`, `vdIntro`, `vdCampo`, `vdOpciones`, `vdFrase`…),
 * copiado BYTE A BYTE para el flujo cuyo código propio no usa `ficha.js` entero. Una sola fuente de verdad en la práctica: esta prueba falla si los dos bloques se separan.
 * Cuando todo flujo use `ficha.js`, se retira `datos-del-comercio.js` y esta prueba.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RAIZ_REPO } from '../../core/fuente-vm';

const leer = (ruta: string): string => readFileSync(join(RAIZ_REPO, 'Flujos/src/modulos/venta-digital', ruta), 'utf8');
/** De `const VD_CACHE_DATOS` a `vdPrefijoDeFrase` (la última línea del bloque). */
const bloque = (t: string): string => {
  const i = t.indexOf('const VD_CACHE_DATOS = {};');
  const fin = t.indexOf('function vdPrefijoDeFrase(clave) {');
  expect(i, 'inicio del bloque').toBeGreaterThanOrEqual(0);
  expect(fin, 'fin del bloque').toBeGreaterThan(i);
  return t.slice(i, t.indexOf('\n', fin) + 1);
};

describe('datos-del-comercio.js = el bloque de accesores de ficha.js', () => {
  it('es idéntico, byte a byte, al bloque de `ficha.js`', () => {
    const solo = bloque(leer('datos-del-comercio.js'));
    expect(solo.length).toBeGreaterThan(2000);
    expect(solo).toBe(bloque(leer('ficha.js')));
  });
  it('NEGADO: cambiar un solo carácter de uno de los dos lo delata, y el archivo no trae nada más que comentarios y el bloque', () => {
    const ficha = bloque(leer('ficha.js'));
    expect(bloque(leer('datos-del-comercio.js').replace('Falta el dato «', 'Falta el dato  «'))).not.toBe(ficha);
    const resto = leer('datos-del-comercio.js').replace(bloque(leer('datos-del-comercio.js')), '');
    expect(resto.split('\n').filter((l) => l.trim() !== '' && !l.startsWith('//'))).toEqual([]);
  });
  it('no lleva texto ni nombre de cliente', () => {
    expect(leer('datos-del-comercio.js')).not.toMatch(/bermejo|walisuma|q'taco/i);
  });
});
