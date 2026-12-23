/**
 * LAS MARCAS DEL GUION (22/12/2026): `{NEGOCIO}`, `{DIRECCION}` y `{HORARIO}` dentro de `instruccionesExtra` se reemplazan en
 * `Flujos/src/core/venta/config-del-negocio.js` por el nombre, la dirección y el horario YA combinados (consola sobre «Config base»).
 * Se ejecuta el código real del nodo; el panel es un doble. Se escribe negando.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ejecutar, type J } from '../lib/flujo.ts';

const CODIGO = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../../Flujos/src/core/venta/config-del-negocio.js'), 'utf8');
const GUION = 'Somos {NEGOCIO}, en {DIRECCION}. Atendemos {HORARIO}. Repetimos {NEGOCIO}.';
const BASE: J = { nombreNegocio: 'Nombre Base', direccion: 'Calle Base 1', horarioAtencion: 'lunes a viernes', instruccionesExtra: GUION, textoBienvenida: 'Hola', moneda: 'Bs' };
const panel = (datosDelNegocio: J, operacion: J = {}): J => ({ statusCode: 200, body: { tenantId: 't', flujo: 'venta', estadoComercio: 'activo', operacion: { moneda: 'BOB', ...operacion }, datosDelNegocio, catalogo: [], funcionarios: [], instruccionesDeVoz: {} } });
const correr = (resp: J, base: J = BASE): J => ejecutar(CODIGO, [resp], { 'Config base': base })[0] ?? {};

describe('marcas del guion en instruccionesExtra', () => {
  it('con la consola en «Otro Nombre» el guion lleva «Otro Nombre» (valores de la consola, no de la base)', () => {
    const s = correr(panel({ nombreNegocio: 'Otro Nombre', direccion: 'Avenida Otra 99', instruccionesExtra: GUION }, { horarioAtencion: 'todos los días' }));
    expect(s['instruccionesExtra']).toBe('Somos Otro Nombre, en Avenida Otra 99. Atendemos todos los días. Repetimos Otro Nombre.');
    expect(String(s['instruccionesExtra'])).not.toContain('Nombre Base');
  });
  it('sin consola (el panel no contesta) rige «Config base»', () => {
    const s = correr({ statusCode: 500, body: {} });
    expect(s['instruccionesExtra']).toBe('Somos Nombre Base, en Calle Base 1. Atendemos lunes a viernes. Repetimos Nombre Base.');
  });
  it('un valor con `$&` se inserta literal, sin expansión', () => {
    const s = correr(panel({ nombreNegocio: 'A $& B', direccion: 'X', instruccionesExtra: '{NEGOCIO}' }));
    expect(s['instruccionesExtra']).toBe('A $& B');
  });
  it('NEGADO: un valor que contiene otra marca sale literal, no se vuelve a expandir', () => {
    const s = correr(panel({ nombreNegocio: 'Tienda {DIRECCION} {HORARIO}', direccion: 'Calle {NEGOCIO}', instruccionesExtra: '{NEGOCIO} | {DIRECCION}' }));
    expect(s['instruccionesExtra']).toBe('Tienda {DIRECCION} {HORARIO} | Calle {NEGOCIO}');
  });
  it('NEGADO: `$&`, `$1`, llaves y saltos de línea del valor salen literales', () => {
    const raro = "A $& B $1 $$ $' {x} }{\nsegunda línea";
    const s = correr(panel({ nombreNegocio: raro, direccion: 'X', instruccionesExtra: '[{NEGOCIO}]' }));
    expect(s['instruccionesExtra']).toBe(`[${raro}]`);
  });
  it('una marca con valor vacío se quita sin dejar dobles espacios', () => {
    const s = correr(panel({ instruccionesExtra: 'Estamos en {DIRECCION} todo el año.' }), { ...BASE, direccion: '' });
    expect(s['instruccionesExtra']).toBe('Estamos en todo el año.');
  });
  it('NEGADO: sin marcas la salida es idéntica byte a byte, con el doble espacio incluido', () => {
    const t = 'Texto  con  dobles espacios y sin marcas.';
    const s = correr(panel({ instruccionesExtra: t }));
    expect(s['instruccionesExtra']).toBe(t);
  });
});
