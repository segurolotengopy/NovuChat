/**
 * `Flujos/src/modulos/venta-digital/catalogo-del-turno.js` (prefijo `vx`): el tope de tamaño del catálogo que recibe el modelo (orden de Andres del 19/12/2026). Datos neutros y ficticios.
 * El tope y el texto del recorte son DATO del comercio (`catalogoExterno.recorteDelTurno`); la pieza no trae ni uno ni otro. Cada regla trae su caso AFIRMADO y su caso NEGADO.
 */
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { leerFuentes } from '../../core/fuente-vm';

type Fn = (...a: any[]) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
/** La pieza con dobles de lo que usa al correr: `kxCatalogoCompacto` (una línea por pieza), `vxCz.idsCoincidencias` (el id que el texto nombra), `vxTextoLibreHabilitado` (los teléfonos de prueba) y `vdDato`. */
function cargar(recorte: unknown, habilitado = true): Fn {
  const dobles = `
    function kxCatalogoCompacto(v, o, d, a) { return v.map((x) => x.id + '|' + x.nombre + '|Varios|5|' + x.precio + ' Bs').concat((a || []).map((x) => x.id + '|' + x.nombre + '|Varios|0|')).join('\\n'); }
    const vxCz = { idsCoincidencias: (t, v) => v.filter((x) => (' ' + t + ' ').indexOf(' ' + x.nombre + ' ') >= 0 || (' ' + t).endsWith(' ' + x.nombre)).map((x) => x.id) };
    function vxTextoLibreHabilitado() { return ${habilitado}; }
    function vdDato(c) { if (c !== 'catalogoExterno') throw new Error('falta'); return ${JSON.stringify(recorte === undefined ? {} : { recorteDelTurno: recorte })}; }`;
  return (vm.runInNewContext(`${dobles}\n${leerFuentes(['Flujos/src/modulos/venta-digital/catalogo-del-turno.js'])}\n({ vxCatalogoDelTurno });`, Object.create(null)) as Record<string, Fn>)['vxCatalogoDelTurno']!;
}
const PIEZAS = Array.from({ length: 50 }, (_, i) => ({ id: `p-${i}`, nombre: `Pieza numero ${i}`, precio: 100 + i }));
const RECORTE = { topeCaracteres: 600, texto: '(y {CANTIDAD} modelos más, en el catálogo web)' };
const C = (texto: string) => ({ vendibles: PIEZAS, plan: { textoCliente: texto }, from: '1' });

describe('vxCatalogoDelTurno', () => {
  it('AFIRMADA: si no cabe, la pieza que el cliente nombra va primero y lo que no cabe se cuenta con el texto del comercio', () => {
    const r = cargar(RECORTE)(C('precio de Pieza numero 49'), [], {}, []) as string;
    const lineas = r.split('\n');
    expect(lineas[0]).toBe('p-49|Pieza numero 49|Varios|5|149 Bs');
    expect(lineas[lineas.length - 1]).toMatch(/^\(y \d+ modelos más, en el catálogo web\)$/);
    expect(r.length).toBeLessThan(RECORTE.topeCaracteres + 80);
  });
  it('NEGADA: con un catálogo que cabe no hay línea de recorte y sale entero', () => {
    const r = cargar({ ...RECORTE, topeCaracteres: 100000 })(C('hola'), [], {}, []) as string;
    expect(r.split('\n')).toHaveLength(50);
    expect(r).not.toMatch(/modelos más/);
  });
  it('NEGADA: con un catálogo que cabe, el orden es el de siempre aunque el cliente nombre una pieza del final (no se reordena sin recortar)', () => {
    const entero = cargar({ ...RECORTE, topeCaracteres: 100000 })(C('hola'), [], {}, []) as string;
    const nombrando = cargar({ ...RECORTE, topeCaracteres: 100000 })(C('precio de Pieza numero 49'), [], {}, []) as string;
    expect(nombrando).toBe(entero);
    expect(nombrando.split('\n')[0]).not.toBe('p-49|Pieza numero 49|Varios|5|149 Bs');
  });
  it('NEGADA: fuera de los teléfonos de prueba, o sin el dato del comercio, el catálogo sale entero y sin recorte', () => {
    expect((cargar(RECORTE, false)(C('hola'), [], {}, []) as string).split('\n')).toHaveLength(50);
    expect((cargar(undefined)(C('hola'), [], {}, []) as string).split('\n')).toHaveLength(50);
    expect((cargar({ topeCaracteres: 0, texto: 'x' })(C('hola'), [], {}, []) as string).split('\n')).toHaveLength(50);
  });
  it('NEGADA: el texto del recorte es el del comercio (otro texto, otra línea), no uno de la pieza', () => {
    const r = cargar({ topeCaracteres: 300, texto: 'Hay {CANTIDAD} más' })(C('hola'), [], {}, []) as string;
    expect(r.split('\n').pop()).toMatch(/^Hay \d+ más$/);
    expect(r).not.toMatch(/catálogo web/);
  });
});
