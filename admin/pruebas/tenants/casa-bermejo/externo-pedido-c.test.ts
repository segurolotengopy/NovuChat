/**
 * `externo-pedido.js` (E5, agente C, 18/12/2026): los textos del pedido salen del dato `frases` (claves con prefijo `c.`), no de literales.
 * Golden con VALORES LITERALES escritos a mano (los textos de ANTES de mover): cada uno debe seguir saliendo idéntico, en tuteo y en usted. Pura: sin n8n.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { leerFuentes, RAIZ_REPO } from '../../core/fuente-vm';

const CARPETA = join(dirname(fileURLToPath(import.meta.url)), '../../../../Flujos/clientes/casa-bermejo');
const { CONFIG } = (await import(join(CARPETA, 'construir.mjs'))) as { CONFIG: { librerias: string[] } };
const RUTAS = [...CONFIG.librerias.map((r) => join(CARPETA, r)), join(CARPETA, '../../src/modulos/venta-digital/nodos/_comun.js')];
/**
 * Como `cargarFuenteConDatos`, con los datos de `config-base.json` MÁS los de este agente (`fragmentos/C.json`): hasta que el integrador junte los fragmentos, esta prueba se basta sola.
 * Si `config-base.json` ya los trae, la mezcla no cambia nada.
 */
function cargarConFragmento<T>(rutas: string[], nombres: string[]): T {
  const leer = (r: string) => JSON.parse(readFileSync(join(RAIZ_REPO, 'admin/scripts/datos/casa-bermejo', r), 'utf8')) as Record<string, Record<string, unknown>>;
  const datos = leer('config-base.json');
  const frag = leer('fragmentos/C.json');
  for (const [k, v] of Object.entries(frag)) datos[k] = { ...datos[k], ...v };
  const base = Object.fromEntries(Object.entries(datos).map(([c, v]) => [c, JSON.stringify(v)]));
  const prelu = "cnPrimero = function (nombre) { return nombre === 'Config base' ? __CONFIG_BASE__ : null; };";
  const contexto = Object.assign(Object.create(null) as Record<string, unknown>, { __CONFIG_BASE__: base });
  return vm.runInNewContext(`function cnPrimero() { return null; }\n${leerFuentes(rutas)}\n${prelu}\n({ ${nombres.join(', ')} });`, contexto) as T;
}
const B = cargarConFragmento<Record<string, (...a: unknown[]) => any>>(RUTAS, ['vxTextoDeEstado', 'vxResolverToqueViejo', 'vxLineasPedido', 'vxResolverComprobante']); // eslint-disable-line @typescript-eslint/no-explicit-any

const ENTREGA = { modo: 'retiro en tienda', departamento: '', ciudad: '', direccion: '', aclaracion: '', nombre: 'Ana Pérez', documento: '1234567', celular: '71234567' };
const VACIA = { modo: '', departamento: '', ciudad: '', direccion: '', aclaracion: '', nombre: '', documento: '', celular: '' };
const ctx = (usted: boolean, modos: string[] = []) => ({ base: { tratamiento: usted ? 'usted' : 'tu' }, modos, mercado: 'BO' });
const L = [{ id: 'p1', cantidad: 1 }];

describe('E5 C · vxTextoDeEstado: los textos son los de siempre', () => {
  it('sin modo: pregunta por el modo, con los modos del comercio o con el de reserva', () => {
    expect(B['vxTextoDeEstado'](L, VACIA, false, ctx(false), false)).toBe('¿Cómo prefieres recibir tu pedido: retiro en tienda o envío?');
    expect(B['vxTextoDeEstado'](L, VACIA, false, ctx(true), false)).toBe('¿Cómo prefiere recibir su pedido: retiro en tienda o envío?');
    expect(B['vxTextoDeEstado'](L, VACIA, false, ctx(false, ['Mensajería', 'Recojo']), false)).toBe('¿Cómo prefieres recibir tu pedido: Mensajería o Recojo?');
    expect(B['vxTextoDeEstado'](L, VACIA, false, ctx(true, ['Mensajería', 'Recojo']), false)).toBe('¿Cómo prefiere recibir su pedido: Mensajería o Recojo?');
  });
  it('con la entrega completa: confirmar (con botón) o recordar el QR (sin botón)', () => {
    expect(B['vxTextoDeEstado'](L, ENTREGA, false, ctx(false), true)).toBe('¿Quieres confirmar tu pedido?');
    expect(B['vxTextoDeEstado'](L, ENTREGA, false, ctx(true), true)).toBe('¿Desea confirmar su pedido?');
    expect(B['vxTextoDeEstado'](L, ENTREGA, false, ctx(false), false)).toBe('Tu pedido ya tiene un QR abierto. Cuando pagues, envíame la foto del comprobante por este chat.');
    expect(B['vxTextoDeEstado'](L, ENTREGA, false, ctx(true), false)).toBe('Su pedido ya tiene un QR abierto. Cuando pague, envíeme la foto del comprobante por este chat.');
  });
});

describe('E5 C · el toque de un botón viejo', () => {
  const f = (carrito: unknown[]) => ({ ficha: { carrito, entrega: VACIA }, base: { tratamiento: 'tu' }, vendibles: [], modos: [], mercado: 'BO', cobro: {}, ahora: 0 });
  const con = (usted: boolean, carrito: unknown[]) => { const c = f(carrito); c.base.tratamiento = usted ? 'usted' : 'tu'; return B['vxResolverToqueViejo'](c).texto; };
  it('sin pedido en curso y con modelos que ya no existen', () => {
    expect(con(false, [])).toBe('Ese botón es de un pedido anterior que ya no está en curso. Dime qué modelo te interesa.');
    expect(con(true, [])).toBe('Ese botón es de un pedido anterior que ya no está en curso. Dígame qué modelo le interesa.');
    expect(con(false, [{ id: 'x', cantidad: 1, detalle: '' }])).toBe('Los modelos de tu pedido ya no están disponibles, así que quedó vacío. Dime qué modelo te interesa.');
    expect(con(true, [{ id: 'x', cantidad: 1, detalle: '' }])).toBe('Los modelos de su pedido ya no están disponibles, así que quedó vacío. Dígame qué modelo le interesa.');
  });
});

describe('E5 C · líneas del pedido: la variante sin indicación', () => {
  it('dos variantes de un mismo id, una sin detalle: «sin indicación»', () => {
    const l = B['vxLineasPedido']([{ id: 'p1', nombre: 'Pieza', cantidad: 1, precioCentavos: 1000, detalle: 'azul' }, { id: 'p1', nombre: 'Pieza', cantidad: 2, precioCentavos: 1000 }], ['591', '7000', '0001'].join(''));
    expect(l[0].detalle).toBe('1 azul · 2 sin indicación');
  });
});
