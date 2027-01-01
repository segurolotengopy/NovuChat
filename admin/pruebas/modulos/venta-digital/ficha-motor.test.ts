/**
 * Módulo venta-digital · ficha y motor del turno (`ficha.js` y `motor.js`, prefijo `vd`, Etapa 6, 02/12/2026): los datos del comercio, la ficha por teléfono, el `CN_TENANT` y el cuerpo de la llamada al modelo.
 * Nada de un cliente en el código común: la clave de la ficha, el prefijo del código de pedido y las ciudades con tienda vienen del dato `ficha`, y sin él el flujo falla en voz alta.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { RAIZ_REPO, leerFuentes } from '../../core/fuente-vm';

const LIBS = ['Flujos/src/modulos/venta-digital/cobro.js', 'Flujos/src/modulos/venta-digital/voz-del-guion.js', 'Flujos/src/core/texto/frase.js', 'Flujos/src/core/sin-agente/ficha-venta.js', 'Flujos/src/modulos/venta-digital/ficha.js', 'Flujos/src/modulos/venta-digital/motor.js'];
const FICHA = readFileSync(join(RAIZ_REPO, 'Flujos/src/modulos/venta-digital/ficha.js'), 'utf8');
const MOTOR = readFileSync(join(RAIZ_REPO, 'Flujos/src/modulos/venta-digital/motor.js'), 'utf8');
const sinComentarios = (c: string): string => c.split('\n').map((l) => l.replace(/(^|\s)\/\/.*$/, '$1')).join('\n');
type Fn = (...a: unknown[]) => unknown;

/** Carga las librerías con un «Config base» dado y las funciones de otras etapas como dobles mínimos. */
function cargar(base: Record<string, string> | null, nombres: string[]): Record<string, Fn> {
  const ctx = Object.assign(Object.create(null) as Record<string, unknown>, { __BASE__: base });
  const previo = `function cnPrimero(n) { return n === 'Config base' ? __BASE__ : null; }\nfunction peEntregaBase() { return { modo: '', ciudad: '', direccion: '', nombre: '', telefono: '', ubicacion: null }; }\nfunction peNombreCompleto(v) { return String(v || '').split(' ').length >= 2; }\nfunction ctSinRiesgo() { return false; }\nfunction pedMarcasDeCantidad() { return {}; }\nfunction _pqrUbicacion(u) { return u && typeof u === 'object' ? u : null; }\nconst PED_TOPES = Object.freeze({ maxLineas: 50, maxCantidad: 99 });\n`;
  return vm.runInNewContext(`${previo}${leerFuentes(LIBS)}\n({ ${nombres.join(', ')} });`, ctx) as Record<string, Fn>;
}
const FICHA_DATO = JSON.stringify({ claveFicha: 'tienda-x', aceptaUbicacion: false });
const base = (prefijo: unknown = 'TDX', ciudades: unknown = [{ nombre: 'Cochabamba' }, { nombre: 'Sucre' }]): Record<string, string> => ({ ficha: FICHA_DATO, codigosDelPedido: JSON.stringify({ prefijo, referencia: 'TD' }), tiendas: JSON.stringify({ ciudades }) });
const BASE = base();

describe('venta-digital/ficha · sin un cliente en el código común', () => {
  it('ni `ficha.js` ni `motor.js` traen el prefijo de pedido, una ciudad ni el nombre de un cliente', () => {
    for (const c of [sinComentarios(FICHA), sinComentarios(MOTOR)]) expect(c).not.toMatch(/\bWAL\b|WAL-|walisuma|La Paz|Santa Cruz/i);
  });
  it('NEGADO: el método sí delata una ciudad o un prefijo escritos en el código', () => {
    expect(`${sinComentarios(MOTOR)}\nconst c = 'La Paz'; const k = /^WAL-/;`).toMatch(/\bWAL\b|WAL-|La Paz/i);
  });
});

describe('venta-digital/ficha · el código del pedido y las ciudades salen de los datos del comercio (`codigosDelPedido`, `tiendas`)', () => {
  it('vdUltimoPedido acepta SOLO el código con el prefijo del dato', () => {
    const f = cargar(BASE, ['vdUltimoPedido']);
    expect(f['vdUltimoPedido']!({ codigo: 'TDX-261005-001', ref: 'r1', ms: 5, factura: 'pedida' })).toEqual({ codigo: 'TDX-261005-001', ref: 'r1', ms: 5, factura: 'pedida' });
    expect((f['vdUltimoPedido']!({ codigo: 'WAL-261005-001', factura: 'sin' }) as { codigo: string }).codigo).toBe('');
    expect((f['vdUltimoPedido']!({ codigo: 'TDX-26100-001', factura: 'sin' }) as { codigo: string }).codigo).toBe('');
    expect(f['vdUltimoPedido']!({ codigo: 'TDX-261005-001', factura: 'otra' })).toBeNull();
  });
  it('NEGADO: sin `codigosDelPedido`, o con un prefijo que no son 2 a 6 mayúsculas, FALLA en voz alta', () => {
    expect(() => cargar({ ficha: FICHA_DATO }, ['vdUltimoPedido']).vdUltimoPedido!({ codigo: 'X', factura: 'sin' })).toThrow(/Falta el dato «codigosDelPedido»/);
    for (const malo of ['wal', 'W', 'WALISUMA', 'W.L', '(?:x)', 5]) expect(() => cargar(base(malo), ['vdUltimoPedido']).vdUltimoPedido!({ codigo: 'X', factura: 'sin' }), String(malo)).toThrow(/codigosDelPedido\.prefijo/);
    expect(() => cargar(base('TDX', 'Sucre'), ['vdCiudadesDeTienda']).vdCiudadesDeTienda!()).toThrow(/tiendas\.ciudades/);
    expect(() => cargar(base('TDX', [{ nombre: '' }]), ['vdCiudadesDeTienda']).vdCiudadesDeTienda!()).toThrow(/tiendas\.ciudades/);
  });
  it('vdFichaVigente: una ficha nueva o vencida es la base; una vigente conserva lo suyo y descarta lo raro', () => {
    const f = cargar(BASE, ['vdFichaVigente']);
    const base = f['vdFichaVigente']!(null, 1000) as { v: number; turnos: number };
    expect(base.v).toBe(2);
    const ahora = 100 * 3600 * 1000;
    expect(f['vdFichaVigente']!({ ultimoMs: ahora - 49 * 3600 * 1000, turnos: 9 }, ahora)).toEqual(base);
    const v = f['vdFichaVigente']!({ ultimoMs: ahora - 1000, turnos: 3, saludado: true, carrito: [{ id: 'p1', cantidad: 2 }, { id: 'p2', cantidad: 100 }, { id: '../x', cantidad: 1 }], ultimosIds: ['a', 7] }, ahora) as { turnos: number; saludado: boolean; carrito: unknown[]; ultimosIds: string[] };
    expect(v.turnos).toBe(3);
    expect(v.saludado).toBe(true);
    expect(v.carrito).toEqual([{ id: 'p1', cantidad: 2, detalle: '' }]);
    expect(v.ultimosIds).toEqual(['a']);
  });
});

describe('venta-digital/ficha · `CN_TENANT` desde el dato `ficha`', () => {
  it('toma la clave y el pin del dato, y apunta a la ficha vigente', () => {
    const t = cargar(BASE, ['CN_TENANT']).CN_TENANT as unknown as { claveFicha: string; aceptaUbicacion: boolean; fichaVigente: Fn };
    expect(t.claveFicha).toBe('tienda-x');
    expect(t.aceptaUbicacion).toBe(false);
    expect((t.fichaVigente(null, 1) as { v: number }).v).toBe(2);
  });
  it('NEGADO: sin el dato, la clave de la ficha FALLA en voz alta', () => {
    const t = cargar({}, ['CN_TENANT']).CN_TENANT as unknown as { claveFicha: string };
    expect(() => t.claveFicha).toThrow(/Falta el dato «ficha»/);
  });
});

describe('venta-digital/motor · el prompt nombra las tiendas de las ciudades del dato, en su orden', () => {
  it('sin ciudades con dirección no hay línea de tiendas; con ellas, solo las que tienen dirección', () => {
    const entorno = {
      vcSeleccion: () => [], vcLineas: () => ({ lineas: [] }), vcResumen: () => '', vcIndice: () => '(vacío)',
      VD_ENTREGA: { faltaEntrega: () => [] }, pvHorarioTiendas: () => '', VD_TIENDAS: { direccionTienda: (_b: unknown, c: string) => (c === 'Sucre' ? 'Calle 1' : '') },
    };
    const prompt = vm.runInNewContext(`${leerFuentes(LIBS)}\n(function (c) { return vdPromptTurno(c); })`, Object.assign(Object.create(null) as Record<string, unknown>, entorno, { __BASE__: null, cnPrimero: () => ({ ...BASE, promptVoz: JSON.stringify(['Eres {NEGOCIO}.']), palabrasCatalogo: JSON.stringify([]) }), peEntregaBase: () => ({}), ctSinRiesgo: () => false, _pqrUbicacion: () => null, PED_TOPES: { maxLineas: 50, maxCantidad: 99 } })) as Fn;
    const c = { ficha: { carrito: [], entrega: { modo: '', ciudad: '', direccion: '', nombre: '', telefono: '' } }, vendibles: [], plan: { textoCliente: '' }, base: {}, cfg: { nombreNegocio: 'Tienda X' }, modos: [], cobro: { modo: 'ninguno', pendiente: false }, ahora: Date.UTC(2026, 11, 2, 15, 0) };
    const texto = prompt(c) as string;
    expect(texto).toContain('TIENDAS para el recojo (datos del comercio): Sucre: Calle 1.');
    expect(texto).not.toContain('Cochabamba:');
  });
});
