/**
 * Complemento de la intención de catálogo (`Flujos/src/modulos/productos/intencion-de-catalogo-opciones.js`, Etapa 3a de la migración de Walisuma).
 *
 * 1. EQUIVALENCIA: con `estrecha` apagada (sin opciones, `{}` o `false`) devuelve LO MISMO que `icPideListado` en TODOS los casos de la suite de la pieza: el corpus se saca
 *    mecánicamente de TODOS los textos entre comillas de `intencion-de-catalogo.test.ts` (si la suite suma un caso, entra solo), más los bordes (vacío, nulo, enorme).
 * 2. CONTRAPRUEBA: con `estrecha` encendida la salida cambia en casos que la pieza base acepta, y la regla propia de Walisuma se cumple tal cual.
 * 3. El complemento INCLUYE la pieza base y la llama; no la copia.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';

type Ic = { icPideListado: (t: unknown) => boolean; icPideCatalogoConOpciones: (t: unknown, o?: unknown) => boolean };
const ic = cargarFuente<Ic>(
  ['Flujos/src/core/sin-agente/mensajes.js', 'Flujos/src/core/texto/parrafos.js', 'Flujos/src/modulos/productos/lista-de-catalogo.js', 'Flujos/src/modulos/productos/intencion-de-catalogo.js', 'Flujos/src/modulos/productos/intencion-de-catalogo-opciones.js'],
  ['icPideListado', 'icPideCatalogoConOpciones'],
);

/** Todo texto entre comillas simples o dobles de la suite de la pieza (de 2 a 200 caracteres), sin repetir. */
function corpusDeLaSuite(): string[] {
  const fuente = readFileSync(`${RAIZ_REPO}/admin/pruebas/modulos/productos/intencion-de-catalogo.test.ts`, 'utf8');
  const textos = new Set<string>();
  for (const m of fuente.matchAll(/'((?:[^'\\\n]|\\.){2,200})'|"((?:[^"\\\n]|\\.){2,200})"/g)) textos.add((m[1] ?? m[2] ?? '').replace(/\\(.)/g, '$1'));
  return [...textos];
}
const BORDES: unknown[] = ['', ' ', undefined, null, 0, 'x'.repeat(500), 'catalogo', 'fotos', 'quiero ver el catalogo', 'catalogo 2', 'no quiero el catalogo', 'ya vi el catalogo', 'que tienen', 'ver fotos de todo', 'dame el catalogo por favor'];

describe('equivalencia: con `estrecha` apagada el complemento es `icPideListado`', () => {
  const corpus = [...corpusDeLaSuite(), ...BORDES];
  it('control: el corpus es grande y trae casos de las dos respuestas (si no, la equivalencia pasaría en vacío)', () => {
    expect(corpus.length).toBeGreaterThan(300);
    const r = corpus.map((t) => ic.icPideListado(t));
    expect(r.filter(Boolean).length).toBeGreaterThan(20);
    expect(r.filter((x) => !x).length).toBeGreaterThan(100);
  });
  for (const [como, opciones] of [['sin opciones', undefined], ['{}', {}], ['estrecha en false', { estrecha: false }], ['nulo', null]] as const) {
    it(`${como}: la misma respuesta en cada caso del corpus`, () => {
      const distintos = corpus.filter((t) => ic.icPideCatalogoConOpciones(t, opciones) !== ic.icPideListado(t));
      expect(distintos).toEqual([]);
    });
  }
});

describe('contraprueba: con `estrecha` encendida, la salida cambia', () => {
  it('lo que la pieza base acepta y la regla estrecha de Walisuma rechaza (no nombra el catálogo ni las fotos)', () => {
    for (const t of ['que tienen', 'que venden', 'lista', 'productos', 'todo', 'quiero ver todos los productos que manejan']) {
      expect(ic.icPideListado(t), t).toBe(true);
      expect(ic.icPideCatalogoConOpciones(t, { estrecha: true }), t).toBe(false);
    }
  });
  it('lo que la regla estrecha acepta: «catálogo» o «fotos» solos, cortos o con un verbo de pedir cerca', () => {
    for (const t of ['catalogo', 'fotos', 'ver catalogo', 'quiero ver el catalogo', 'me mandas fotos de las bufandas por favor']) expect(ic.icPideCatalogoConOpciones(t, { estrecha: true }), t).toBe(true);
  });
  it('NEGADO: la regla estrecha rechaza con cifras, negación, pago, comprobante o QR, y sin un verbo de pedir cerca', () => {
    for (const t of ['quiero 2 fotos', 'no quiero el catalogo', 'ya vi el catalogo', 'mando el comprobante del catalogo', 'quiero pagar el catalogo', 'el qr del catalogo', 'hola', '', 'el catalogo de la competencia que vi ayer en otra tienda y no me gusto nada']) {
      expect(ic.icPideCatalogoConOpciones(t, { estrecha: true }), t).toBe(false);
    }
    expect(ic.icPideCatalogoConOpciones(undefined, { estrecha: true })).toBe(false);
  });
  it('NEGADO: una opción que no es exactamente `true` no enciende la regla estrecha', () => {
    expect(ic.icPideCatalogoConOpciones('que tienen', { estrecha: 'true' })).toBe(true);
    expect(ic.icPideCatalogoConOpciones('que tienen', { estrecha: 1 })).toBe(true);
  });
});

describe('el complemento incluye la pieza base y la llama; no la copia', () => {
  const FUENTE = readFileSync(`${RAIZ_REPO}/Flujos/src/modulos/productos/intencion-de-catalogo-opciones.js`, 'utf8');
  const codigo = FUENTE.split('\n').filter((l) => !l.trimStart().startsWith('//')).join('\n');
  it('llama a `icPideListado` y no define ninguna otra función de la pieza', () => {
    expect(codigo).toMatch(/return icPideListado\(n\)/);
    expect([...codigo.matchAll(/function\s+(\w+)/g)].map((x) => x[1])).toEqual(['icPideCatalogoConOpciones']);
    expect(codigo).not.toMatch(/IC_NO_ES_PEDIDO|IC_VERBO|IC_OBJETO|icNormalizar/);
  });
  it('su cabecera declara que se fusiona con la pieza base, con dueño y fecha', () => {
    expect(FUENTE).toMatch(/SE FUSIONA CON LA PIEZA BASE/);
    expect(FUENTE).toMatch(/«Novuchat rearquitectura»/);
    expect(FUENTE).toMatch(/2027-01-31/);
  });
});
