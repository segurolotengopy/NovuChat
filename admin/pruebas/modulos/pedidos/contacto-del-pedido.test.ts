/**
 * EL CONTACTO DEL PEDIDO (nombre y celular), NEGANDO: la pieza del flujo (`pcContacto`) y la de la Consola
 * (`contactoDelPedido`) aplican las mismas reglas que el servidor (`contactoLimpio`, probado en pedido-del-qr.test.ts).
 */
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';
import { contactoDelPedido } from '../../../web/src/modulos/pedidos/contacto';

const { pcContacto } = cargarFuente([join(RAIZ_REPO, 'Flujos/src/modulos/pedidos/contacto-del-pedido.js')], ['pcContacto']) as { pcContacto: (n: unknown, c: unknown) => { nombre?: string; celular?: string } | null };

describe('pcContacto (flujo)', () => {
  it('válidos: nombre y celular, o solo uno de ellos', () => {
    expect(pcContacto('Ana Pérez', '71234567')).toEqual({ nombre: 'Ana Pérez', celular: '71234567' });
    expect(pcContacto('Ana', '')).toEqual({ nombre: 'Ana' });
    expect(pcContacto('', '71234567')).toEqual({ celular: '71234567' });
    expect(pcContacto('Ana', '+591 712-34567')).toEqual({ nombre: 'Ana', celular: '59171234567' });
  });
  it('vacíos y basura: null', () => {
    for (const [n, c] of [['', ''], [undefined, undefined], [null, 5], [{}, []], ['   ', '123'], ['', '1234567'], ['', '1234567890123456'], ['', 'abc71234567']] as const) {
      expect(pcContacto(n, c)).toBeNull();
    }
  });
  it('el nombre sale sin HTML ni saltos de línea y con tope de 80', () => {
    const r = pcContacto('<i>Ana</i>\nPérez\r\n' + 'x'.repeat(200), '');
    expect(r?.nombre).not.toMatch(/[<>\n\r]/);
    expect((r?.nombre ?? '').length).toBeLessThanOrEqual(80);
  });
});

describe('contactoDelPedido (Consola); el servidor se prueba en pedido-del-qr.test.ts', () => {
  for (const [rotulo, f] of [['Consola', contactoDelPedido]] as const) {
    it(`${rotulo}: válido y recortado`, () => {
      expect(f({ nombre: 'Ana Pérez', celular: '71234567' })).toEqual({ nombre: 'Ana Pérez', celular: '71234567' });
      expect(f({ nombre: 'Ana' })).toEqual({ nombre: 'Ana' });
      expect(f({ nombre: 'x'.repeat(300) })?.nombre?.length).toBeLessThanOrEqual(80);
    });
    it(`${rotulo}: basura da null`, () => {
      for (const v of [undefined, null, 'Ana 71234567', 7, true, ['Ana'], {}, { nombre: '', celular: '' }, { nombre: 5, celular: 71234567 }, { celular: '1234567' }, { celular: '1234567890123456' }, { celular: '7123abc4567' }]) {
        expect(f(v)).toBeNull();
      }
    });
    it(`${rotulo}: HTML y saltos de línea en el nombre salen limpios`, () => {
      expect(f({ nombre: '<script>x</script>\nAna' })?.nombre).not.toMatch(/[<>\n]/);
    });
  }
});
