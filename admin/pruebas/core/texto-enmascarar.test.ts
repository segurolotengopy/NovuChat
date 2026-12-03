/**
 * Core · texto · enmascarado de números de documento (`Flujos/src/core/texto/enmascarar.js`, 02/12/2026; pieza 3 de la migración de los flujos de venta).
 *
 * Un NIT, un CI o un número largo que escribe el cliente no llega crudo al modelo ni al reporte entrante. La flecha sale del código de un flujo de venta SIN cambiar su comportamiento: la copia congelada de ese flujo
 * (29/11/2026) es la fuente contra la que se compara, texto por texto, con el prefijo de su código de pedido. Lo nuevo (el prefijo como parámetro) se prueba negando.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from './fuente-vm';

const ARCHIVO = 'Flujos/src/core/texto/enmascarar.js';
type Flecha = (t: unknown, celular?: boolean, prefijo?: unknown) => string;
const { ctEnmascarar } = cargarFuente<{ ctEnmascarar: Flecha }>([ARCHIVO], ['ctEnmascarar']);
const CONGELADO = JSON.parse(readFileSync(join(RAIZ_REPO, 'admin/pruebas/fixtures/walisuma.main-congelado-2026-11-29.json'), 'utf8')) as { nodes: { parameters: { jsCode?: string } }[] };
const fuenteAntes = ((): string => {
  const codigo = CONGELADO.nodes.map((n) => n.parameters.jsCode ?? '').find((c) => c.includes('const wlEnmascarar = (texto, conservarCelular) => {')) as string;
  return /\nconst wlEnmascarar = (\(texto, conservarCelular\) => \{[\s\S]*?\n\});\n/.exec(codigo)![1] as string;
})();
// la flecha de antes, evaluada en un contexto vacío (sin globales de Node, como el Code de n8n)
const ANTES = vm.runInNewContext(`(${fuenteAntes})`, Object.create(null)) as Flecha;

const CORPUS = [
  'Razón social: Mariana Quiroga, NIT: 482910301', 'NIT 12 345 678', 'CI: 1 2 3 4 5 6 7', 'NIT 1/234/567', 'CI 71234567', 'N.I.T. 1234567', 'NIT１２３４５６７', 'carnet 4455667 LP', 'cédula 12.345.678',
  'Mariana Quiroga 482910301', 'mi celular es 71234567', 'llámame al 591 71234567', 'Torre 10500', 'calle 1234567', 'Nº 1234567', '2 unidades 1234567 unidades', 'Bs 12345678', 'el 05/10/2026 a las 10',
  'Pedido WAL-251119-001, NIT 102030405', 'pedido wal-251119-001', 'WAL-251119-001 y WAL-251119-002', 'factura 123456789', 'razón social Textiles SRL', 'mi tarjeta 4111 1111 1111 1111', 'Ana 12,345,678',
  'NIT 1020 3040 5 y mi cel 71234567', 'hola', '', '+591 71234567', 'CI​1234567', 'NIT 123456789012345678',
];

describe('la flecha de core, con el prefijo del flujo de antes, es IGUAL a la de antes en todo el corpus', () => {
  it('el corpus ejercita el enmascarado (hay textos que cambian y textos que no)', () => {
    const cambian = CORPUS.filter((t) => ANTES(t, true) !== String(t).normalize('NFKC'));
    expect(cambian.length).toBeGreaterThan(10);
    expect(CORPUS.length - cambian.length).toBeGreaterThan(5);
  });
  for (const celular of [true, false]) {
    for (const t of CORPUS) it(`${celular ? 'conservando' : 'sin conservar'} el celular: «${t.slice(0, 40)}»`, () => expect(ctEnmascarar(t, celular, 'wal')).toBe(ANTES(t, celular)));
  }
  it('el texto ausente o que no es texto se enmascara igual que antes', () => {
    for (const v of [undefined, null, 12345678, { a: 1 }]) expect(ctEnmascarar(v, true, 'wal')).toBe(ANTES(v, true));
  });
});

describe('el NIT etiquetado nunca sale: ni con el prefijo, ni sin él, ni escondido junto a un código de pedido', () => {
  const NITS = ['Razón social: Mariana Quiroga, NIT: 482910301', 'NIT 4455667', 'mi CI es 1234567', 'cédula 12 345 678', 'factura a nombre de Ana, NIT 1020 3040 5'];
  for (const t of NITS) {
    it(`«${t}»`, () => {
      for (const prefijo of [undefined, 'wal', 'abc']) {
        const salida = ctEnmascarar(t, true, prefijo);
        expect(salida, `prefijo ${String(prefijo)}`).not.toMatch(/\d{5}/);
        expect(salida).toContain('[nº]');
      }
    });
  }
  it('un código con la forma del prefijo pero con otro prefijo NO se aparta: se enmascara (nada se cuela como «código de pedido»)', () => {
    expect(ctEnmascarar('NIT-123456-789', true, 'wal')).not.toContain('123456');
    expect(ctEnmascarar('NIT WAL-251119-001 y 4455667', true, 'wal')).toBe('NIT WAL-251119-001 y [nº]');
    expect(ctEnmascarar('NIT 4455667 WAL-251119-001', true, 'wal')).toBe('NIT [nº] WAL-251119-001');
  });
  it('NEGADO: sin prefijo no se aparta ningún código (el comportamiento seguro por omisión)', () => {
    expect(ctEnmascarar('WAL-251119-001', true)).not.toBe('WAL-251119-001');
    expect(ctEnmascarar('WAL-251119-001', true, 'wal')).toBe('WAL-251119-001');
  });
  it('NEGADO: un prefijo que no son 2 a 6 letras lanza un error (nunca arma una expresión con un valor suelto)', () => {
    for (const p of ['', 'a', 'abcdefg', 'w4l', 'wal-', '.*', 'a|b', 12, null, {}]) expect(() => ctEnmascarar('NIT 4455667', true, p), String(p)).toThrow(/prefijo/);
  });
});

describe('la pieza se inyecta tal cual en la expresión del reporte entrante', () => {
  it('es una FLECHA sin llamadas a otras funciones del archivo ni globales de Node (el Code y las expresiones de n8n no los tienen)', () => {
    const codigo = readFileSync(join(RAIZ_REPO, ARCHIVO), 'utf8');
    const flecha = /\nconst ctEnmascarar = (\(texto, conservarCelular, prefijoDeCodigo\) => \{[\s\S]*?\n\});\n/.exec(codigo);
    expect(flecha, 'el armador la extrae con esta forma').not.toBeNull();
    const cuerpo = (flecha as RegExpExecArray)[1] as string;
    expect(cuerpo).not.toMatch(/\b(?:URL|Buffer|crypto|require|process)\b/);
    expect(cuerpo.replace(/\/\/.*$/gm, '')).not.toMatch(/\b(?:ct|wl|cb|cm|vd|av|cn)[A-Z]\w*\(/);
    expect(codigo.replace(/^\s*\/\/.*$/gm, '')).not.toMatch(/walisuma|bermejo|bellido|qtaco/i);
  });
});
