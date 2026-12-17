/**
 * Destino único (`Flujos/src/modulos/pedidos/destino-unico.js`, prefijo `du`): pieza común y pura.
 * Pruebas NEGADAS: palabra parcial, sin lugar, entradas inválidas. Datos inventados.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';

type F = (texto: unknown, lugares: unknown) => string[];
type Du = { duLugaresNombrados: F; duLugaresDeLaCiudad: F };
const du = cargarFuente<Du>(['Flujos/src/modulos/pedidos/destino-unico.js'], ['duLugaresNombrados', 'duLugaresDeLaCiudad']);
const LUGARES = [['sc', 'Santa Cruz'], ['lp', 'La Paz'], ['bn', 'Beni'], ['pt', 'Potosí'], ['cb', 'Cochabamba']];

describe('duLugaresNombrados', () => {
  it('devuelve los ids nombrados, sin tildes ni mayúsculas, sin repetir', () => {
    expect(du.duLugaresNombrados('SANTA CRUZ, potosi', LUGARES)).toEqual(['sc', 'pt']);
    expect(du.duLugaresNombrados('Santa Cruz y Potosí', LUGARES)).toEqual(['sc', 'pt']);
    expect(du.duLugaresNombrados('santa cruz, santa cruz', LUGARES)).toEqual(['sc']);
    expect(du.duLugaresNombrados('Potosí', LUGARES)).toEqual(['pt']);
  });
  it('negada: palabras parciales no cuentan', () => {
    expect(du.duLugaresNombrados('Benito Juárez', LUGARES)).toEqual([]);
    expect(du.duLugaresNombrados('la paz', [['b', 'Pa']])).toEqual([]);
  });
  it('negada: «paz» sola no es La Paz; «El Alto, cerca de La Paz» nombra solo La Paz', () => {
    expect(du.duLugaresNombrados('paz y bien', LUGARES)).toEqual([]);
    expect(du.duLugaresNombrados('El Alto, cerca de La Paz', LUGARES)).toEqual(['lp']);
  });
  it('negada: ciudades que no son de la lista no nombran nada', () => {
    expect(du.duLugaresNombrados('Montero', LUGARES)).toEqual([]);
    expect(du.duLugaresNombrados('Santa Cruz 123', LUGARES)).toEqual(['sc']);
  });
  it('negada: entradas vacías o inválidas devuelven vacío', () => {
    expect(du.duLugaresNombrados('', LUGARES)).toEqual([]);
    expect(du.duLugaresNombrados(undefined, LUGARES)).toEqual([]);
    expect(du.duLugaresNombrados('Santa Cruz', null)).toEqual([]);
    expect(du.duLugaresNombrados('Santa Cruz', [['sc'], null, ['x', '']])).toEqual([]);
  });
});

describe('duLugaresDeLaCiudad: la aclaración no es un destino (compuerta del 15/12/2026)', () => {
  it('la primera parte, y los tramos que son SOLO un lugar', () => {
    expect(du.duLugaresDeLaCiudad('Potosí', LUGARES)).toEqual(['pt']);
    expect(du.duLugaresDeLaCiudad('Santa Cruz, Potosí', LUGARES)).toEqual(['sc', 'pt']);
    expect(du.duLugaresDeLaCiudad('Santa Cruz y Potosí', LUGARES)).toEqual(['sc', 'pt']);
  });
  it('negada: calles, barrios, flotas y cifras', () => {
    for (const t of ['Montero, calle Cochabamba 45', 'El Alto, Av. Santa Cruz 120', 'Quillacollo, calle La Paz esquina Potosí', 'calle Cochabamba, Montero', 'Santa Cruz 123', '', null]) expect(du.duLugaresDeLaCiudad(t, LUGARES), String(t)).toEqual([]);
    expect(du.duLugaresDeLaCiudad('Santa Cruz, a la flota que sale a Potosí', LUGARES)).toEqual(['sc']);
    expect(du.duLugaresDeLaCiudad('Potosí', null)).toEqual([]);
  });
});
