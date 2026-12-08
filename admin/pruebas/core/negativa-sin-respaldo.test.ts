/**
 * Core · texto · negativa sin respaldo (`Flujos/src/core/texto/negativa-sin-respaldo.js`, 08/12/2026). Meta: una oración que NIEGA un servicio sin que un dato del comercio lo respalde se detecta y se quita;
 * las preguntas, las fórmulas de cortesía y lo que respalda un dato no cuentan. Función pura; se prueba negando.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from './fuente-vm';

const ARCHIVO = 'Flujos/src/core/texto/negativa-sin-respaldo.js';
const { ctNegativaSinRespaldo } = cargarFuente<{ ctNegativaSinRespaldo: (t: unknown, op: unknown) => { hay: boolean; resto: string } }>([ARCHIVO], ['ctNegativaSinRespaldo']);

const norm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const oraciones = (t: string) => t.split(/(?<=[.!?…])\s+/).filter((o) => o.trim() !== '');
const op = (respaldos: RegExp | null = null) => ({ norm, oraciones, respaldos });

describe('core/texto/negativa-sin-respaldo · lo que detecta', () => {
  for (const t of ['No realizamos envíos a Estados Unidos.', 'No hacemos envíos al exterior.', 'Lamentablemente eso es así.', 'Lo sentimos mucho.', 'Por el momento solo enviamos dentro de Bolivia.', 'Por ahora no.', 'Solo enviamos dentro del país.', 'Los envíos son solo dentro del territorio nacional.', 'NO ENVIAMOS a ese lugar.', 'No es posible hacerlo.', 'No contamos con eso.']) {
    it(`«${t}» es una negativa sin respaldo y no queda nada`, () => {
      const r = ctNegativaSinRespaldo(t, op());
      expect(r.hay).toBe(true);
      expect(r.resto).toBe('');
    });
  }
  it('CASO REAL del reclamo: «Así es, por ahora nuestros envíos están limitados al territorio nacional.» se quita entera; sin pregunta suelta', () => {
    expect(ctNegativaSinRespaldo('Así es, por ahora nuestros envíos están limitados al territorio nacional. ¿Qué pieza le gustaría conocer de nuestro catálogo?', op())).toEqual({ hay: true, resto: '' });
  });
  it('una restricción sin «no» se detecta', () => {
    for (const t of ['Nuestros envíos están limitados al territorio nacional.', 'El servicio es exclusivo para el país, dentro de Bolivia solamente.', 'Los envíos están restringidos a lo nacional.', 'Por ahora trabajamos limitados a Bolivia.']) expect(ctNegativaSinRespaldo(t, op()).hay, t).toBe(true);
  });
  it('una confirmación suelta se va con la negativa que le sigue', () => {
    expect(ctNegativaSinRespaldo('Correcto. No realizamos envíos a USA. El chal es de alpaca.', op())).toEqual({ hay: true, resto: 'El chal es de alpaca.' });
    expect(ctNegativaSinRespaldo('Así es. Con gusto le ayudo.', op())).toEqual({ hay: false, resto: 'Así es. Con gusto le ayudo.' });
  });
  it('un texto mixto conserva lo que no niega, con su formato', () => {
    const r = ctNegativaSinRespaldo('Sí, el chal es de alpaca. No realizamos envíos a USA.', op());
    expect(r).toEqual({ hay: true, resto: 'Sí, el chal es de alpaca.' });
  });
});

describe('core/texto/negativa-sin-respaldo · NEGADO (no se toca)', () => {
  for (const t of ['Nuestros envíos dentro del territorio nacional no tienen costo.', 'El envío nacional es gratuito desde Bs 500.', '¿No desea ver los chales?', 'La alpaca no pierde su forma.', 'No hay problema, con gusto.', 'No hay inconveniente.', 'No se preocupe, lo vemos.', 'El envío no tiene costo.', 'No dude en escribirnos.', 'Con gusto le ayudo.', 'Soy un asistente virtual.', 'No soy una persona, soy un asistente virtual con IA.']) {
    it(`«${t}» sale intacta`, () => {
      expect(ctNegativaSinRespaldo(t, op())).toEqual({ hay: false, resto: t });
    });
  }
  it('lo que coincide con un respaldo del comercio no cuenta', () => {
    const t = 'No realizamos envíos a Cuba. Tenemos chales.';
    expect(ctNegativaSinRespaldo(t, op(/\bcuba\b/))).toEqual({ hay: false, resto: t });
    expect(ctNegativaSinRespaldo(t, op(/\bperu\b/)).hay).toBe(true);
  });
  it('sin texto o con un texto que no es cadena, no hay negativa', () => {
    expect(ctNegativaSinRespaldo('', op())).toEqual({ hay: false, resto: '' });
    expect(ctNegativaSinRespaldo(undefined, op())).toEqual({ hay: false, resto: '' });
  });
  it('sin los ayudantes, lanza', () => {
    expect(() => ctNegativaSinRespaldo('hola', {})).toThrow(/ayudantes/);
    expect(() => ctNegativaSinRespaldo('hola', null)).toThrow(/ayudantes/);
  });
});
