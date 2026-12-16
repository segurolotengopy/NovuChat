/**
 * Moneda del carrito (`Flujos/src/modulos/catalogo-web/moneda-del-carrito.js`, prefijo `mc`): pieza común. Pruebas NEGADAS.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';

type Mc = { mcMonedaDelTexto: (t: unknown) => string; mcAvisoDeMoneda: (c: unknown, a: unknown, t: unknown, u: unknown) => string };
const mc = cargarFuente<Mc>(['Flujos/src/modulos/catalogo-web/moneda-del-carrito.js'], ['mcMonedaDelTexto', 'mcAvisoDeMoneda']);

describe('mcMonedaDelTexto', () => {
  it('lee Bs, ARS y $', () => {
    expect(mc.mcMonedaDelTexto('Total: Bs 120')).toBe('Bs');
    expect(mc.mcMonedaDelTexto('Total: ARS 45000 y ARS 100')).toBe('ARS');
    expect(mc.mcMonedaDelTexto('Total: $ 45000')).toBe('ARS');
  });
  it('NIEGA: monedas mezcladas, sin importes o entrada que no es texto → vacío', () => {
    expect(mc.mcMonedaDelTexto('Bs 10 y ARS 20')).toBe('');
    expect(mc.mcMonedaDelTexto('Sin importes')).toBe('');
    expect(mc.mcMonedaDelTexto('Bs sin número')).toBe('');
    expect(mc.mcMonedaDelTexto('rebs 10')).toBe('');
    for (const x of [null, undefined, 5, {}]) expect(mc.mcMonedaDelTexto(x)).toBe('');
  });
});

describe('mcAvisoDeMoneda', () => {
  it('NIEGA aviso cuando la moneda coincide, o falta un dato', () => {
    expect(mc.mcAvisoDeMoneda('Bs', 'BO', 'BO', false)).toBe('');
    expect(mc.mcAvisoDeMoneda('ARS', 'AR', 'AR', true)).toBe('');
    expect(mc.mcAvisoDeMoneda('', 'BO', 'BO', false)).toBe('');
    expect(mc.mcAvisoDeMoneda('ARS', 'XX', 'BO', false)).toBe('');
    expect(mc.mcAvisoDeMoneda(null, null, null, false)).toBe('');
  });
  it('BO con carga ARS, en tuteo y en usted', () => {
    expect(mc.mcAvisoDeMoneda('ARS', 'BO', 'BO', false)).toBe('Tu carrito venía en pesos argentinos (ARS). Como nos escribes desde un número de Bolivia, te atiendo en bolivianos (Bs) con los precios de hoy: vale el total del resumen.');
    expect(mc.mcAvisoDeMoneda('ARS', 'BO', 'BO', true)).toBe('Su carrito venía en pesos argentinos (ARS). Como nos escribe desde un número de Bolivia, le atiendo en bolivianos (Bs) con los precios de hoy: vale el total del resumen.');
  });
  it('AR con carga Bs', () => {
    expect(mc.mcAvisoDeMoneda('Bs', 'AR', 'AR', false)).toBe('Tu carrito venía en bolivianos (Bs). Como nos escribes desde un número de Argentina, te atiendo en pesos argentinos (ARS) con los precios de hoy: vale el total del resumen.');
    expect(mc.mcAvisoDeMoneda('Bs', 'AR', 'AR', true)).toContain('Como nos escribe desde un número de Argentina, le atiendo en pesos argentinos (ARS)');
  });
  it('teléfono de otro país: sin la cláusula «Como nos escribes…»', () => {
    for (const tel of [null, 'AR']) {
      const t = mc.mcAvisoDeMoneda('ARS', 'BO', tel, false);
      expect(t).toBe('Tu carrito venía en pesos argentinos (ARS). Te atiendo en bolivianos (Bs) con los precios de hoy: vale el total del resumen.');
      expect(t).not.toContain('Como nos escribe');
    }
    expect(mc.mcAvisoDeMoneda('ARS', 'BO', null, true)).toBe('Su carrito venía en pesos argentinos (ARS). Le atiendo en bolivianos (Bs) con los precios de hoy: vale el total del resumen.');
  });
  it('USD u otra moneda', () => {
    expect(mc.mcAvisoDeMoneda('USD', 'BO', 'BO', false)).toBe('Tu carrito venía en otra moneda. Como nos escribes desde un número de Bolivia, te atiendo en bolivianos (Bs) con los precios de hoy: vale el total del resumen.');
    expect(mc.mcAvisoDeMoneda('USD', 'AR', null, true)).toBe('Su carrito venía en otra moneda. Le atiendo en pesos argentinos (ARS) con los precios de hoy: vale el total del resumen.');
  });
  it('NIEGA afirmar un pago', () => {
    for (const u of [true, false]) expect(mc.mcAvisoDeMoneda('ARS', 'BO', 'BO', u)).not.toMatch(/pag|acredit|recib/i);
  });
});
