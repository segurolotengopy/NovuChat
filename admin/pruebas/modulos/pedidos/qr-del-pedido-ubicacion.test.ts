/**
 * EL CONTRATO DE `_pqrUbicacion` (`Flujos/src/modulos/pedidos/qr-del-pedido.js`), que Walisuma usa desde la Etapa 3a en lugar de su propia `wlUbicacion`.
 *
 * Es una función INTERNA de la pieza (guion bajo): pasa a pública (`pqrUbicacion`) en la próxima regeneración de sus usuarios. Mientras tanto, este contrato la fija:
 *   ENTRADA: el pin de WhatsApp tal como lo deja «Normalizar entrada», `{ lat, lng }` con dos números.
 *   SALIDA:  `{ lat, lng }` (una copia, solo esos dos campos) cuando la ubicación es válida; `null` en cualquier otro caso. Nunca lanza.
 *   NEGADOS: no objeto, arreglo, coordenadas que no son números, no finitas, fuera de rango y el punto (0, 0).
 * Y que Walisuma la usa con ese contrato: no queda `wlUbicacion` en su código y cada uso lleva el comentario de que es interna.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';

const { _pqrUbicacion: ubicacion } = cargarFuente<{ _pqrUbicacion: (u: unknown) => { lat: number; lng: number } | null }>(['Flujos/src/modulos/pedidos/qr-del-pedido.js'], ['_pqrUbicacion']);

describe('_pqrUbicacion: entrada, salida y casos negados', () => {
  it('una ubicación válida sale como una copia con solo `lat` y `lng`', () => {
    const u = { lat: -16.5, lng: -68.15, nombre: 'otro campo', direccion: 'x' };
    const r = ubicacion(u);
    expect(r).toEqual({ lat: -16.5, lng: -68.15 });
    expect(r).not.toBe(u);
    expect(Object.keys(r as object)).toEqual(['lat', 'lng']);
  });
  it('los bordes del rango valen: ±90 de latitud, ±180 de longitud y un solo eje en cero', () => {
    expect(ubicacion({ lat: 90, lng: 180 })).toEqual({ lat: 90, lng: 180 });
    expect(ubicacion({ lat: -90, lng: -180 })).toEqual({ lat: -90, lng: -180 });
    expect(ubicacion({ lat: 0, lng: -68 })).toEqual({ lat: 0, lng: -68 });
    expect(ubicacion({ lat: -16, lng: 0 })).toEqual({ lat: -16, lng: 0 });
  });
  it('NEGADO: lo que no es un objeto, un arreglo o un objeto sin coordenadas da null', () => {
    for (const u of [undefined, null, 0, 5, '', '-16,-68', true, [], [-16, -68], {}, { lat: -16 }, { lng: -68 }]) expect(ubicacion(u), JSON.stringify(u)).toBeNull();
  });
  it('NEGADO: coordenadas que no son números (texto, nulo, booleano) dan null', () => {
    for (const u of [{ lat: '-16.5', lng: '-68.1' }, { lat: -16.5, lng: '-68.1' }, { lat: null, lng: -68 }, { lat: true, lng: false }, { lat: {}, lng: [] }]) expect(ubicacion(u), JSON.stringify(u)).toBeNull();
  });
  it('NEGADO: NaN e infinitos dan null', () => {
    for (const u of [{ lat: NaN, lng: -68 }, { lat: -16, lng: NaN }, { lat: Infinity, lng: -68 }, { lat: -16, lng: -Infinity }]) expect(ubicacion(u)).toBeNull();
  });
  it('NEGADO: fuera de rango (latitud > 90, longitud > 180) y el punto (0, 0) dan null', () => {
    for (const u of [{ lat: 90.0001, lng: -68 }, { lat: -91, lng: -68 }, { lat: -16, lng: 180.5 }, { lat: -16, lng: -181 }, { lat: 0, lng: 0 }]) expect(ubicacion(u), JSON.stringify(u)).toBeNull();
  });
  it('nunca lanza, tampoco con un objeto hostil', () => {
    expect(() => ubicacion(Object.create(null))).not.toThrow();
    expect(() => ubicacion({ get lat() { return -16; }, lng: -68 })).not.toThrow();
  });
});

describe('Walisuma usa `_pqrUbicacion` y lo dice', () => {
  // Desde la Etapa 7a (03/12/2026) el cableado vive en el módulo `venta-digital` (`piezas-de-venta.js`, `ficha.js`) y ya no en `walisuma/src`.
  const CARPETA = join(RAIZ_REPO, 'Flujos/src/modulos/venta-digital');
  const archivos = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? archivos(join(d, e.name)) : [join(d, e.name)]));
  const lineas = archivos(CARPETA).flatMap((f) => readFileSync(f, 'utf8').split('\n').map((l) => ({ f, l })));
  it('no queda `wlUbicacion` en su código', () => {
    expect(lineas.filter((x) => /\bwlUbicacion\b/.test(x.l.replace(/\/\/.*$/, '')))).toEqual([]);
  });
  it('cada llamada a `_pqrUbicacion` lleva, en la misma línea, el comentario de que es interna y pasa a pública en la próxima regeneración', () => {
    // Desde la Etapa 5 el resto de los usos subió a `modulos/pedidos/` (reciben la función por parámetro): en `src/` quedan la llamada de la ficha y el cableado, que la pasa como referencia.
    const usos = lineas.filter((x) => /\b_pqrUbicacion\b/.test(x.l.replace(/\/\*.*?\*\//g, '').replace(/\/\/.*$/, '')));
    expect(usos.length).toBeGreaterThanOrEqual(2);
    for (const u of usos) expect(u.l, u.f).toMatch(/_pqrUbicacion: interna; pasa a pública en la próxima regeneración/);
  });
  it('NEGADO: si a un uso se le quita el comentario, la comprobación falla', () => {
    const usos = lineas.filter((x) => /\b_pqrUbicacion\b/.test(x.l.replace(/\/\*.*?\*\//g, '').replace(/\/\/.*$/, '')));
    const sinComentario = usos.map((u) => ({ ...u, l: u.l.replace(/\/\*[^*]*_pqrUbicacion: interna[^*]*\*\//g, '') }));
    expect(sinComentario.some((u) => !/_pqrUbicacion: interna; pasa a pública en la próxima regeneración/.test(u.l))).toBe(true);
  });
});
