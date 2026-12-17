/** Comparador común de la red de paridad (`lib/paridad.ts`): con dientes, sin datos de ningún cliente. */
import { describe, expect, it } from 'vitest';
import { canonico, comparar, compararConDetalle, describirDiferencia, type DiferenciaDeclarada, type Huella, type ResultadoGuion } from './paridad';

const huella = (texto: string): Huella => ({ mensajes: [{ texto }], avisos: [], ingesta: [], modelo: [], cotejo: [], guardarComprobante: [], crm: [], esperas: [], fallo: null, llamadas: [], webhook: [] });
const corrida = (texto: string): ResultadoGuion[] => [{ guion: 'g', turnos: [huella(texto)], estado: {}, planes: [] }];
const declarada = (campo: string, turno: DiferenciaDeclarada['turno'] = 1): DiferenciaDeclarada => ({ guion: 'g', turno, campo, porque: 'prueba', autorizadoPor: 'prueba' });

describe('comparador común de paridad', () => {
  it('sin diferencias no hay nada nuevo ni descontado', () => {
    const c = compararConDetalle(corrida('a'), corrida('a'), []);
    expect(c).toEqual({ nuevas: [], descontadas: [], sinUso: [] });
  });
  it('una diferencia no declarada aparece en nuevas', () => {
    const c = compararConDetalle(corrida('a'), corrida('b'), []);
    expect(c.nuevas).toHaveLength(1);
    expect(c.nuevas[0]).toMatchObject({ guion: 'g', turno: 1, campo: 'mensajes[0].texto', antes: 'a', ahora: 'b' });
    expect(comparar(corrida('a'), corrida('b'), [])).toHaveLength(1);
    expect(describirDiferencia(c.nuevas[0]!)).toContain('mensajes[0].texto');
  });
  it('una declarada se descuenta (también por prefijo y con turno «*»)', () => {
    for (const d of [declarada('mensajes[0].texto'), declarada('mensajes[0]'), declarada('mensajes', '*')]) {
      const c = compararConDetalle(corrida('a'), corrida('b'), [d]);
      expect(c.nuevas).toEqual([]);
      expect(c.descontadas).toHaveLength(1);
      expect(c.sinUso).toEqual([]);
    }
  });
  it('una declarada de otro turno no descuenta nada', () => {
    expect(compararConDetalle(corrida('a'), corrida('b'), [declarada('mensajes[0].texto', 2)]).nuevas).toHaveLength(1);
  });
  it('una declarada que ya no ocurre aparece en sinUso', () => {
    const d = declarada('mensajes[0].texto');
    const c = compararConDetalle(corrida('a'), corrida('a'), [d]);
    expect(c.sinUso).toEqual([d]);
  });
  it('un guion que corre solo de un lado es una diferencia', () => {
    expect(compararConDetalle(corrida('a'), [], []).nuevas[0]).toMatchObject({ campo: '(guion)' });
  });
  it('canonico ordena las claves, respeta el orden de las listas y quita undefined', () => {
    const c = canonico({ b: 1, a: { d: [3, 1, 2], c: undefined }, z: undefined });
    expect(JSON.stringify(c)).toBe('{"a":{"d":[3,1,2]},"b":1}');
  });
});
