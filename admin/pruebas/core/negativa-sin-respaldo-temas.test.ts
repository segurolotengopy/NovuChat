/**
 * Core · texto · negativa sin respaldo · `op.temas` opcional (10/12/2026). Sin `temas` la conducta es idéntica a la de main
 * (fixture: copia exacta del 10/12/2026); con `temas` se suman los temas propios del comercio. Se prueba negando.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from './fuente-vm';

type Fn = (t: unknown, op: unknown) => { hay: boolean; resto: string };
const nueva = cargarFuente<{ ctNegativaSinRespaldo: Fn }>(['Flujos/src/core/texto/negativa-sin-respaldo.js'], ['ctNegativaSinRespaldo']).ctNegativaSinRespaldo;
const vieja = cargarFuente<{ ctNegativaSinRespaldo: Fn }>(['admin/pruebas/fixtures/negativa-sin-respaldo.main-2026-12-10.js'], ['ctNegativaSinRespaldo']).ctNegativaSinRespaldo;

const norm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const oraciones = (t: string) => t.split(/(?<=[.!?…])\s+/).filter((o) => o.trim() !== '');

const CORPUS = ['No realizamos envíos a Estados Unidos.', 'Lamentablemente no hacemos envíos internacionales.', 'Correcto. No realizamos envíos a USA. El chal es de alpaca.', 'Por ahora solo me falta su teléfono.', 'No hay problema, con gusto.', 'Nuestros envíos están limitados al territorio nacional. ¿Qué pieza le gustaría?', 'Sí, el chal es de alpaca. No realizamos envíos a USA.', 'No atendemos a domicilio.', 'Por ahora no.', '', 'Soy un asistente virtual.'];
const CONSULTAS = ['', '¿Hacen envíos a Argentina?', '¿atienden a domicilio?', 'Entonces, no puede realizar envíos a Estados Unidos.'];

describe('negativa-sin-respaldo · equivalencia con main sin temas', () => {
  for (const temas of [undefined, null]) {
    it(`mismo resultado que el fixture con temas = ${String(temas)}`, () => {
      for (const t of CORPUS) for (const consulta of CONSULTAS) for (const respaldos of [null, /\bcuba\b/]) {
        const o: Record<string, unknown> = { norm, oraciones, respaldos, consulta };
        if (temas !== undefined) o.temas = temas;
        expect(nueva(t, o), `${t} | ${consulta}`).toEqual(vieja(t, { norm, oraciones, respaldos, consulta }));
      }
    });
  }
});

describe('negativa-sin-respaldo · con temas', () => {
  const temas = /\bdomicilio\b/;
  it('«No atendemos a domicilio.» es negativa solo con temas', () => {
    expect(nueva('No atendemos a domicilio.', { norm, oraciones, respaldos: null }).hay).toBe(false);
    expect(nueva('No atendemos a domicilio.', { norm, oraciones, respaldos: null, temas })).toEqual({ hay: true, resto: '' });
  });
  it('una negativa suelta cuenta si la consulta era de un tema propio, y solo entonces', () => {
    const base = { norm, oraciones, respaldos: null, consulta: '¿atienden a domicilio?' };
    expect(nueva('Por ahora no.', base).hay).toBe(false);
    expect(nueva('Por ahora no.', { ...base, temas }).hay).toBe(true);
    expect(nueva('Por ahora no.', { ...base, temas, consulta: '¿tienen el chal en rojo?' }).hay).toBe(false);
  });
  it('los respaldos siguen ganando sobre los temas', () => {
    expect(nueva('No atendemos a domicilio los domingos.', { norm, oraciones, respaldos: /\bdomingos?\b/, temas }).hay).toBe(false);
  });
  it('las banderas g o y lanzan error', () => {
    expect(() => nueva('hola', { norm, oraciones, temas: /domicilio/g })).toThrow(/banderas/);
    expect(() => nueva('hola', { norm, oraciones, temas: /domicilio/y })).toThrow(/banderas/);
    expect(() => nueva('hola', { norm, oraciones, temas: 'domicilio' })).toThrow(/banderas/);
  });
});
