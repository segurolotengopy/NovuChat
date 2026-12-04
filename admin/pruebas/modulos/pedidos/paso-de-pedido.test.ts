/**
 * Paso de pedido (`Flujos/src/modulos/pedidos/paso-de-pedido.js`, prefijo `pp`): pieza común y pura.
 * Pruebas NEGADAS: carrito lleno, verbo de compra, cantidad, dos modelos, ya mostrado. Datos inventados.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';

type Pp = {
  ppAplica: (carrito: unknown, lineas: unknown, texto: string, ya: boolean) => boolean;
  ppBotones: (id: string, slug: string) => { id: string; title: string }[];
  ppPregunta: (n: string, m: string, usted: boolean) => string;
};
const pp = cargarFuente<Pp>(['Flujos/src/modulos/pedidos/paso-de-pedido.js'], ['ppAplica', 'ppBotones', 'ppPregunta']);
const UNO = [{ id: 'a1' }];

describe('ppAplica', () => {
  it('aplica con carrito vacío, un modelo, texto de consulta y sin haberse mostrado', () => {
    expect(pp.ppAplica([], UNO, 'el Zeta de 12000 BTU', false)).toBe(true);
    expect(pp.ppAplica([], UNO, 'cuánto cuesta el aire de 12000 btu', false)).toBe(true);
  });
  it('negada: carrito lleno', () => {
    expect(pp.ppAplica([{ id: 'x' }], UNO, 'el Zeta', false)).toBe(false);
  });
  it('negada: verbo de compra', () => {
    for (const t of ['quiero el Zeta', 'Lo llevo', 'dame el Zeta de 12000', 'quisiera comprar el Zeta', 'necesito el Zeta']) {
      expect(pp.ppAplica([], UNO, t, false), t).toBe(false);
    }
  });
  it('negada: cantidad', () => {
    for (const t of ['2 unidades del Zeta', 'dos aires Zeta', 'Zeta x2', 'un equipo Zeta']) {
      expect(pp.ppAplica([], UNO, t, false), t).toBe(false);
    }
  });
  it('negada: dos modelos, ninguno o ya mostrado', () => {
    expect(pp.ppAplica([], [{ id: 'a' }, { id: 'b' }], 'el Zeta', false)).toBe(false);
    expect(pp.ppAplica([], [], 'el Zeta', false)).toBe(false);
    expect(pp.ppAplica([], UNO, 'el Zeta', true)).toBe(false);
  });
});

describe('ppBotones y ppPregunta', () => {
  it('ids de la lista de catálogo y títulos de 20 caracteres como máximo', () => {
    const b = pp.ppBotones('A1-X', 'aires');
    expect(b).toEqual([
      { id: 'pro:a1-x', title: 'Sí, hacer pedido' },
      { id: 'cat:aires', title: 'Ver otros modelos' },
    ]);
    for (const x of b) expect(x.title.length).toBeLessThanOrEqual(20);
  });
  it('tú o usted según el dato', () => {
    expect(pp.ppPregunta('Aire Zeta', 'Bs 4.000', false)).toBe('¿Quieres hacer el pedido de Aire Zeta (Bs 4.000)?');
    expect(pp.ppPregunta('Aire Zeta', 'Bs 4.000', true)).toBe('¿Desea hacer el pedido de Aire Zeta (Bs 4.000)?');
    expect(pp.ppPregunta('Aire Zeta', '', false)).not.toContain('()');
  });
});
