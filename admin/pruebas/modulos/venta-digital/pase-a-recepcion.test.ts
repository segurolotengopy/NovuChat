/**
 * Pase a recepción (`Flujos/src/modulos/venta-digital/pase-a-recepcion.js`, prefijo `pr`): ajuste n.º 11 de Silvana (17/12/2026). Cada pase lleva la marca «Necesita humano»,
 * la línea de Bitácora y la etiqueta de observabilidad; lo que no es un pase (el pedido) no lleva nada. Pruebas afirmadas y NEGADAS.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';

type Pase = { necesitaHumano: boolean; bitacora: { tipo: string; codigo: string } | null; etiqueta: string } | null;
const pr = cargarFuente<{ prPase: (a: unknown) => Pase }>(['Flujos/src/modulos/venta-digital/pase-a-recepcion.js'], ['prPase']);

describe('prPase', () => {
  it('cada consulta a recepción lleva la marca, la línea de Bitácora y la etiqueta', () => {
    for (const clave of ['quiere_hablar', 'sin_avance', 'comprobante_sin_cotejo', 'atencion_humana', 'alias_en_revision', 'no_sabe']) {
      expect(pr.prPase({ tipo: 'consulta', clave, motivo: 'x', repetido: false }), clave).toEqual({ necesitaHumano: true, bitacora: { tipo: 'transferencia_humano', codigo: clave }, etiqueta: 'AV:' + clave });
    }
  });
  it('un aviso repetido conserva la marca y la etiqueta, pero no suma otra línea a la Bitácora', () => {
    expect(pr.prPase({ tipo: 'consulta', clave: 'quiere_hablar', repetido: true })).toEqual({ necesitaHumano: true, bitacora: null, etiqueta: 'AV:quiere_hablar' });
  });
  it('decisión de Andres del 23/12/2026: el pedido anotado y el comprobante por revisar SÍ marcan «Necesita humano»', () => {
    expect(pr.prPase({ tipo: 'pedido', clave: 'pedido', repetido: false })).toEqual({ necesitaHumano: true, bitacora: { tipo: 'transferencia_humano', codigo: 'pedido' }, etiqueta: 'AV:pedido' });
  });
  it('NIEGA: lo que no es un aviso (nada, texto, número, lista) no es un pase', () => {
    for (const x of [null, undefined, 'consulta', 7, [], {}, { tipo: 'otro', clave: 'quiere_hablar' }]) expect(pr.prPase(x), String(x)).toBeNull();
  });
  it('NIEGA: una clave rara no entra a la Bitácora ni a la etiqueta (cae en «otro»)', () => {
    for (const clave of ['', 'Quiere Hablar', 'a'.repeat(41), '1abc', 'a-b', '<x>', 7, null, undefined]) {
      const p = pr.prPase({ tipo: 'consulta', clave, repetido: false });
      expect(p?.bitacora?.codigo, String(clave)).toBe('otro');
      expect(p?.etiqueta, String(clave)).toBe('AV:otro');
    }
  });
  it('NIEGA: la salida no trae textos para el cliente ni palabras de cobro', () => {
    const p = JSON.stringify(pr.prPase({ tipo: 'consulta', clave: 'comprobante_sin_cotejo', repetido: false }));
    expect(p).not.toMatch(/acreditad|verificad|recibimos tu pago/i);
  });
});
