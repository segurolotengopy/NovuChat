/**
 * Módulo venta-digital · `vdSinNegacionDeDisponibilidad` (05/12/2026): el turno «fuera de catálogo» responde EN POSITIVO.
 * Función pura, con el dato opcional `redaccion.negacionesFueraDeCatalogo` (alternativas de expresión regular sobre texto normalizado). Sin el dato, el texto sale igual: ningún otro comercio cambia.
 * Nada de un cliente en el código común: los datos de la prueba son de un comercio inventado.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { RAIZ_REPO, leerFuentes } from '../../core/fuente-vm';

const LIBS = [
  'Flujos/src/modulos/venta-digital/cobro.js', 'Flujos/src/core/texto/frase.js', 'Flujos/src/core/sin-agente/ficha-venta.js', 'Flujos/src/modulos/venta-digital/ficha.js',
  'Flujos/src/core/texto/filtro-redaccion.js', 'Flujos/src/core/texto/filtro-redaccion-opciones.js', 'Flujos/src/modulos/venta-digital/voz-del-guion.js', 'Flujos/src/modulos/venta-digital/texto-de-venta.js',
];
const FUENTE = readFileSync(join(RAIZ_REPO, 'Flujos/src/modulos/venta-digital/texto-de-venta.js'), 'utf8');
type Fn = (...a: unknown[]) => unknown;
const NEGACIONES = ['\\bno\\b', '\\bni\\b', 'tampoco', 'ningun\\w*', 'lamentabl\\w*', 'desafortunad\\w*', 'por ahora sin', 'sin disponib\\w*', 'agotad\\w*'];
const base = (negaciones?: unknown): Record<string, string> => ({
  redaccion: JSON.stringify({ maximo: 700, maxOraciones: 4, piezasQueParecenPago: [], ...(negaciones === undefined ? {} : { negacionesFueraDeCatalogo: negaciones }) }),
});
function filtrar(b: Record<string, string>, texto: unknown): string {
  const ctx = Object.assign(Object.create(null) as Record<string, unknown>, { __BASE__: b });
  const previo = "function cnPrimero(n) { return n === 'Config base' ? __BASE__ : null; }\n";
  const f = vm.runInNewContext(`${previo}${leerFuentes(LIBS.map((l) => join(RAIZ_REPO, l)))}\n({ vdSinNegacionDeDisponibilidad });`, ctx) as Record<string, Fn>;
  return f['vdSinNegacionDeDisponibilidad']!(texto) as string;
}

describe('venta-digital/texto-de-venta · vdSinNegacionDeDisponibilidad', () => {
  it('quita la oración que niega y deja las que ofrecen', () => {
    expect(filtrar(base(NEGACIONES), 'No disponemos de abrigos de alpaca. Tenemos chales y bufandas de baby alpaca.')).toBe('Tenemos chales y bufandas de baby alpaca.');
  });
  it('quita «Lamentablemente…», «Por ahora no contamos…», «Tampoco manejamos…» y «Ni abrigos ni…»', () => {
    for (const neg of ['Lamentablemente no tenemos abrigos.', 'Por ahora no contamos con abrigos.', 'Tampoco manejamos abrigos.', 'Ni abrigos ni ponchos.', 'Están agotados los abrigos.']) {
      expect(filtrar(base(NEGACIONES), `${neg} Tenemos chales y bufandas.`), neg).toBe('Tenemos chales y bufandas.');
    }
  });
  it('si todas las oraciones niegan, devuelve vacío', () => {
    expect(filtrar(base(NEGACIONES), 'No disponemos de abrigos. Lamentablemente tampoco de ponchos.')).toBe('');
  });
  it('NEGADO: sin el dato, el texto sale igual', () => {
    const t = 'No disponemos de abrigos. Tenemos chales.';
    expect(filtrar(base(), t)).toBe(t);
  });
  it('NEGADO: un dato mal formado falla en voz alta (no es lista, lista vacía, elemento vacío o no cadena, regex inválida)', () => {
    for (const malo of ['no', 5, {}, [], [''], [3], ['(sin cerrar']]) expect(() => filtrar(base(malo), 'Hola.'), JSON.stringify(malo)).toThrow(/negacionesFueraDeCatalogo/);
  });
  it('NEGADO: el código común no lleva un cliente ni una negación escrita en él', () => {
    expect(FUENTE.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n')).not.toMatch(/walisuma|lamentabl|tampoco/i);
  });
});
