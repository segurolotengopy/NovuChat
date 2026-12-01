/**
 * Core · texto · frase (`Flujos/src/core/texto/frase.js`, 01/12/2026). Condiciones de la dueña del core (consulta P0): marcadores `{[A-Z][A-Z0-9_]*}`, reemplazo con
 * función (sin interpretar `$`), UNA sola pasada, y error si falta un valor, sobra, no es texto ni número o la plantilla no es texto. NIEGA_IA y CB_PROHIBIDAS se aplican en quien llama, no aquí.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from './fuente-vm';

const ARCHIVO = 'Flujos/src/core/texto/frase.js';
const { ctFrase } = cargarFuente<{ ctFrase: (p: unknown, v: unknown) => string }>([ARCHIVO], ['ctFrase']);

describe('core/texto/frase · lo que hace', () => {
  it('reemplaza cada marcador por su valor (texto o número) y deja el resto igual', () => {
    expect(ctFrase('Hola {NOMBRE}, son {N} piezas.', { NOMBRE: 'Ana', N: 3 })).toBe('Hola Ana, son 3 piezas.');
    expect(ctFrase('Sin marcadores.', {})).toBe('Sin marcadores.');
    expect(ctFrase('{A}{A}_{B_2}', { A: 'x', B_2: 0 })).toBe('xx_0');
    expect(ctFrase('Pedido{CODIGO}.', { CODIGO: '' })).toBe('Pedido.');
    expect(ctFrase('Línea 1\n\nLínea {X}', { X: 'dos' })).toBe('Línea 1\n\nLínea dos');
  });
  it('un marcador repetido recibe el mismo valor cada vez', () => {
    expect(ctFrase('{A} y {A}', { A: 'ok' })).toBe('ok y ok');
  });
});

describe('core/texto/frase · NEGADO', () => {
  it('falta un valor: lanza', () => {
    expect(() => ctFrase('Hola {NOMBRE}', {})).toThrow(/falta el valor de \{NOMBRE\}/);
    expect(() => ctFrase('{A} {B}', { A: 'x' })).toThrow(/falta el valor de \{B\}/);
  });
  it('sobra un valor: lanza (también si solo difiere en las mayúsculas)', () => {
    expect(() => ctFrase('Hola', { NOMBRE: 'Ana' })).toThrow(/sobra el valor «NOMBRE»/);
    expect(() => ctFrase('Hola {A}', { A: 'x', B: 'y' })).toThrow(/sobra el valor «B»/);
    expect(() => ctFrase('Hola {A}', { A: 'x', a: 'y' })).toThrow(/sobra/);
  });
  it('un valor que no es texto ni número finito: lanza', () => {
    for (const v of [null, undefined, true, {}, [], ['a'], () => 'x', Number.NaN, Infinity, 10n]) expect(() => ctFrase('Hola {A}', { A: v }), String(typeof v)).toThrow(/debe ser un texto o un número/);
  });
  it('la plantilla que no es texto, o los valores que no son un objeto: lanzan', () => {
    for (const p of [null, undefined, 5, ['Hola'], {}]) expect(() => ctFrase(p, {})).toThrow(/plantilla debe ser un texto/);
    for (const v of [null, undefined, 'x', 3, ['A']]) expect(() => ctFrase('Hola {A}', v)).toThrow(/valores deben ser un objeto/);
  });
  it('`$` en el valor: entra LITERAL (`$&`, `$1`, `$$`, `` $` `` y `$\'` no se interpretan)', () => {
    for (const v of ['$&', '$1', '$$', '$`', "$'", 'Bs $& y $$', '$<A>']) expect(ctFrase('[{A}]', { A: v }), v).toBe(`[${v}]`);
  });
  it('una sola pasada: un valor que contiene un marcador NO se vuelve a reemplazar (ni pide su valor)', () => {
    expect(ctFrase('{A} / {B}', { A: '{B}', B: 'segundo' })).toBe('{B} / segundo');
    expect(ctFrase('Hola {A}', { A: '{NOMBRE}' })).toBe('Hola {NOMBRE}');
    expect(() => ctFrase('Hola {A}', { A: '{NOMBRE}', NOMBRE: 'Ana' })).toThrow(/sobra el valor «NOMBRE»/);
  });
  it('anidado: `{{A}}` reemplaza solo el marcador interior; `{A{B}}` no arma un marcador de afuera', () => {
    expect(ctFrase('{{A}}', { A: 'x' })).toBe('{x}');
    expect(ctFrase('{A{B}}', { B: 'x' })).toBe('{Ax}');
    expect(() => ctFrase('{A{B}}', { A: 'x', B: 'y' })).toThrow(/sobra el valor «A»/);
  });
  it('llaves sueltas y marcadores mal formados son texto literal: no piden valor', () => {
    for (const p of ['{', '}', '{}', '{ A }', '{a}', '{1A}', '{_A}', '{A-B}', '{Ñ}', 'a } b { c', '{A', 'A}']) expect(ctFrase(p, {}), p).toBe(p);
    expect(ctFrase('{a} {X}', { X: '1' })).toBe('{a} 1');
  });
  it('un valor del cliente con llaves o saltos no cambia la estructura de la frase', () => {
    expect(ctFrase('Nombre: «{N}».\n\nFin.', { N: '}{X}{\n' })).toBe('Nombre: «}{X}{\n».\n\nFin.');
  });
});

describe('core/texto/frase · el archivo es core puro', () => {
  const fuente = readFileSync(join(RAIZ_REPO, ARCHIVO), 'utf8');
  const codigo = fuente.replace(/^\s*\/\/.*$/gm, '');
  it('sin importaciones, sin globales de Node, sin red ni nombres de cliente', () => {
    expect(codigo).not.toMatch(/\b(?:require|import|export|process|Buffer|fetch|setTimeout|eval)\b|new Function/);
    expect(fuente).not.toMatch(/walisuma|bermejo|q'?taco|bellido|novuchat|rroca|bs\s*\d|\d\s*bs\b/i);
  });
  it('no usa `$` en una cadena de reemplazo (el valor entra por función)', () => {
    expect(codigo).not.toMatch(/\.replace\([^)]*,\s*['"`]/);
  });
});
