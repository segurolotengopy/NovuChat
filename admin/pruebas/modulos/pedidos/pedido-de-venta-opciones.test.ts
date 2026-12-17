/**
 * MÓDULO PEDIDOS · ID DEL PEDIDO CON OPCIONES (`pedido-de-venta-opciones.js`, E3 de Casa Bermejo, 16/12/2026).
 * Apagado es igual a `pedIdPedido`; encendido (`selloDe`) es igual a la copia literal del `bmIdPedido` que tenía Casa Bermejo. Mensajes por conversación: 0.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';

type Fn = (...a: any[]) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
const M = cargarFuente<Record<string, Fn>>([
  'Flujos/src/modulos/pedidos/pedido-de-venta.js', 'Flujos/src/modulos/pedidos/pedido-de-venta-opciones.js',
], ['pedIdPedido', 'pedIdPedidoConOpciones']);

// Copia literal del `bmIdPedido` anterior (con el prefijo como argumento).
function idViejo(ahoraMs: unknown, n: unknown, from: unknown, prefijo: string): string {
  let h = 0x811c9dc5;
  for (const ch of String(from || '')) { h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; }
  const sello = ('0000' + h.toString(36).toUpperCase()).slice(-4);
  return prefijo + Math.floor(Number(ahoraMs) || 0).toString(36).toUpperCase() + sello + String(Math.max(0, Math.floor(Number(n) || 0)));
}

const CASOS: Array<[unknown, unknown]> = [[1_000_000, 1], [1_765_900_000_000, 12], [0, 0], ['x', -3], [1.9e12, 2.7], [undefined, undefined]];

describe('pedIdPedidoConOpciones', () => {
  it('apagado (sin opciones, nulas o sin selloDe) es igual a pedIdPedido', () => {
    for (const [t, n] of CASOS) {
      const base = M['pedIdPedido']!(t, n, 'BM');
      expect(M['pedIdPedidoConOpciones']!(t, n, 'BM')).toBe(base);
      expect(M['pedIdPedidoConOpciones']!(t, n, 'BM', null)).toBe(base);
      expect(M['pedIdPedidoConOpciones']!(t, n, 'BM', {})).toBe(base);
      expect(M['pedIdPedidoConOpciones']!(t, n, 'BM', { selloDe: 5 })).toBe(base);
    }
  });
  it('encendido es igual a la copia literal del bmIdPedido viejo', () => {
    for (const [t, n] of CASOS) {
      for (const from of ['59170000001', '5491155550000', '', 'ñ😀']) {
        expect(M['pedIdPedidoConOpciones']!(t, n, 'BM', { selloDe: from })).toBe(idViejo(t, n, from, 'BM'));
      }
    }
  });
  it('negada: dos teléfonos en el mismo milisegundo dan ids distintos (y el apagado los repite)', () => {
    const a = M['pedIdPedidoConOpciones']!(1_000_000, 1, 'BM', { selloDe: '59170000001' });
    const b = M['pedIdPedidoConOpciones']!(1_000_000, 1, 'BM', { selloDe: '59170000002' });
    expect(a).not.toBe(b);
    expect(M['pedIdPedidoConOpciones']!(1_000_000, 1, 'BM')).toBe(M['pedIdPedidoConOpciones']!(1_000_000, 1, 'BM'));
  });
});
