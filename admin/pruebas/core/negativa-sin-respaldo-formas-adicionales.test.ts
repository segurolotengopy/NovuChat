/**
 * Core · texto · negativa sin respaldo · `op.formasAdicionales` opcional (Walisuma tanda 2, P2, 19/12/2026).
 * Sin el parámetro (ausente, null o undefined) la conducta es idéntica a la de main (fixture: copia exacta del 19/12/2026, base cfbeb1b5); con él se suman
 * formas de negativa PROPIAS del comercio. Se prueba negando.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from './fuente-vm';

type Fn = (t: unknown, op: unknown) => { hay: boolean; resto: string };
const nueva = cargarFuente<{ ctNegativaSinRespaldo: Fn }>(['Flujos/src/core/texto/negativa-sin-respaldo.js'], ['ctNegativaSinRespaldo']).ctNegativaSinRespaldo;
const vieja = cargarFuente<{ ctNegativaSinRespaldo: Fn }>(['admin/pruebas/fixtures/negativa-sin-respaldo.main-2026-12-19.js'], ['ctNegativaSinRespaldo']).ctNegativaSinRespaldo;

const norm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const oraciones = (t: string) => t.split(/(?<=[.!?…])\s+/).filter((o) => o.trim() !== '');
const CORPUS = ['No disponemos de envíos a Oruro.', 'No disponemos de ese color.', 'Disponemos de envíos a Oruro.', '¿No disponen de envío?', 'No realizamos envíos a Estados Unidos.', 'Lamentablemente no hacemos envíos internacionales.', 'No hay problema, con gusto.', 'Por ahora no.', 'El chal es de alpaca. No disponemos de envíos a Oruro. ¿Algo más?', ''];
const CONSULTAS = ['', '¿Envían a Oruro?', 'Entonces, no puede realizar envíos a Estados Unidos.'];
const EXTRA = /\bno disponemos\b/;

describe('formasAdicionales ausente: idéntico a main', () => {
  for (const formas of [undefined, null]) {
    it(`mismo resultado que el fixture con formasAdicionales = ${String(formas)}`, () => {
      for (const t of CORPUS) for (const consulta of CONSULTAS) for (const respaldos of [null, /\bcuba\b/]) for (const temas of [undefined, /\bdomicilio\b/]) {
        const base: Record<string, unknown> = { norm, oraciones, respaldos, consulta };
        if (temas !== undefined) base.temas = temas;
        const o = formas === undefined ? { ...base } : { ...base, formasAdicionales: formas };
        expect(nueva(t, o), `${t} | ${consulta}`).toEqual(vieja(t, base));
      }
    });
  }
  it('«No disponemos de envíos a Oruro.» NO deriva con la pieza de siempre', () => {
    expect(nueva('No disponemos de envíos a Oruro.', { norm, oraciones, respaldos: null }).hay).toBe(false);
  });
});

describe('formasAdicionales presente: se suma a las formas de la pieza', () => {
  const op = { norm, oraciones, respaldos: null, formasAdicionales: EXTRA };
  it('«No disponemos de envíos a Oruro.» deriva y no deja resto', () => {
    expect(nueva('No disponemos de envíos a Oruro.', op)).toEqual({ hay: true, resto: '' });
  });
  it('conserva el resto del texto', () => {
    expect(nueva('El chal es de alpaca. No disponemos de envíos a Oruro.', op)).toEqual({ hay: true, resto: 'El chal es de alpaca.' });
  });
  it('las formas de siempre siguen valiendo', () => {
    expect(nueva('No realizamos envíos a Estados Unidos.', op).hay).toBe(true);
  });
  it('NEGADO: sigue pidiendo un tema (sin tema de servicio no deriva)', () => {
    expect(nueva('No disponemos de ese color.', op).hay).toBe(false);
  });
  it('NEGADO: la afirmación, la pregunta, la cortesía y los respaldos no derivan', () => {
    expect(nueva('Disponemos de envíos a Oruro.', op).hay).toBe(false);
    expect(nueva('¿No disponemos de envíos a Oruro?', op).hay).toBe(false);
    expect(nueva('No disponemos de envíos a Oruro, no hay problema.', op).hay).toBe(false);
    expect(nueva('No disponemos de envíos a Cuba.', { ...op, respaldos: /\bcuba\b/ }).hay).toBe(false);
  });
  it('las banderas g o y, o un valor que no es expresión, lanzan error', () => {
    expect(() => nueva('hola', { norm, oraciones, formasAdicionales: /disponemos/g })).toThrow(/banderas/);
    expect(() => nueva('hola', { norm, oraciones, formasAdicionales: /disponemos/y })).toThrow(/banderas/);
    expect(() => nueva('hola', { norm, oraciones, formasAdicionales: 'disponemos' })).toThrow(/banderas/);
  });
});
