/**
 * Texto del modelo (`Flujos/src/modulos/venta-digital/texto-del-modelo.js`, prefijo `tm`): entidades HTML y «7» en lugar de «í». Pruebas NEGADAS.
 * Depende de `cmDecodificarEntidades` (core/texto/filtro-redaccion-opciones.js), que se carga antes y no se copia.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';

type Tm = { tmLimpiar: (t: unknown) => string };
const tm = cargarFuente<Tm>(['Flujos/src/core/texto/filtro-redaccion-opciones.js', 'Flujos/src/modulos/venta-digital/texto-del-modelo.js'], ['tmLimpiar']);

describe('tmLimpiar', () => {
  it('decodifica entidades', () => {
    expect(tm.tmLimpiar('m&aacute;s env&iacute;os y ni&ntilde;os &amp; m&#225;s')).toBe('más envíos y niños & más');
  });
  it('devuelve la í donde el modelo escribió un 7', () => {
    expect(tm.tmLimpiar('Hacemos env7os a todo el pa7s.')).toBe('Hacemos envíos a todo el país.');
    expect(tm.tmLimpiar('Potos7')).toBe('Potos7');
  });
  it('NIEGA: modelos, medidas y códigos quedan idénticos', () => {
    for (const t of ['4x4', 'A7', 'S7x', 'P470', 'tv55', '17', 'Galaxy S7x y A7 con P470', 'Pantalla tv55 de 17 pulgadas', 'Total 7 unidades', 'a 7 b']) expect(tm.tmLimpiar(t), t).toBe(t);
  });
  it('NIEGA: enlaces y correos no se alteran', () => {
    for (const t of ['https://tienda.ejemplo.test/x7z?a=m&aacute;s', 'http://a.test/env7os', 'escribe a env7os@ejemplo.test']) expect(tm.tmLimpiar(t), t).toBe(t);
    expect(tm.tmLimpiar('m&aacute;s en https://a.test/x7z y env7os')).toBe('más en https://a.test/x7z y envíos');
  });
  it('NIEGA: entrada que no es texto → vacío', () => {
    for (const x of [null, undefined, 7, {}, []]) expect(tm.tmLimpiar(x)).toBe('');
    expect(tm.tmLimpiar('')).toBe('');
  });
});
