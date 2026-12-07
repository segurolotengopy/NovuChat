/**
 * F2 (batería del 29/11/2026, 13:39): «¿Tienen cargador de celular?» respondía «Sobre "cargador celular", esto es lo que ofrecemos» aunque el producto SÍ está publicado en NovuTienda (con stock 0).
 * Regla: lo pedido que coincide (buscador tolerante) con una pieza que el catálogo tiene pero NO se vende hoy (stock 0 o `disponible` falso) se dice AGOTADO con su nombre del catálogo, y sigue la lista de categorías como siempre.
 * «no figura» queda SOLO para lo que no existe. Sin promesas («te avisamos», «pronto», fechas), sin precio del agotado, y un agotado nunca entra a un pedido ni a una lista de productos.
 * Mensajes por conversación: 0 agregados, 0 quitados (cambia el texto del mismo mensaje). Se prueba NEGANDO.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { ANA, catalogoOk, crear, hablar, mTexto, modelo, textos, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
const pieza = (id: string, nombre: string, area: string, precio: number, extra: J = {}): J => ({ id, nombre, descripcion: nombre, area, precio, moneda: 'BOB', activo: true, precioCentavos: precio * 100, stock: 10, disponible: true, ...extra });
const CARGADOR = pieza('cargador-celular', 'Cargador de Celular', 'Celulares · Accesorios', 90, { stock: 0, disponible: false });
const AUDIFONOS = pieza('audifonos-bt', 'Audífonos Bluetooth', 'Audio · Audífonos', 150, { stock: 0 });   // stock 0 con `disponible: true`: tampoco se vende
const CAT = [pieza('tv', 'Televisor', 'Televisores', 14017), pieza('parlante', 'Parlante', 'Audio · Parlantes', 1000), CARGADOR, AUDIFONOS];
const J_ = (x: unknown): string => JSON.stringify(x);
const todo = (t: Turno): string => t.mensajes.map((x) => x.cuerpo + ' ' + J_(x.payload)).join(' | ') + ' ' + J_(t.avisos);
const nuevo = (o: Opciones = {}): Mund => crear({ modeloDice: modelo('Con gusto.') as Opciones['modeloDice'], catalogo: catalogoOk({}, CAT), ...o });
const PROMESA = /te avisamos|le avisamos|avisar|pronto|llegar[aá]|volver[aá]|disponible (?:el|en|desde)|\bma[nñ]ana\b|reposici|stock/i;
const dice = (texto: string, o: Opciones = {}): { t: Turno; c: string; m: Mund } => { const m = nuevo(o); const t = hablar(m, ANA, mTexto(texto)); return { t, c: todo(t), m }; };

describe('F2: el agotado se dice agotado, con su nombre del catálogo', () => {
  it('guion real: «¿Tienen cargador de celular?» → «"Cargador de Celular" está agotado por ahora» + las categorías', () => {
    const { c, t } = dice('¿Tienen cargador de celular?');
    expect(c).toContain('"Cargador de Celular" está agotado por ahora');
    expect(c).toContain('estas son las categorías que tenemos');
    expect(c).not.toMatch(/lo que ofrecemos/);
    expect(c).not.toMatch(/Bs 90|90,00|\b90\b/);
    expect(c).not.toMatch(PROMESA);
    expect(t.mensajes.length).toBeLessThanOrEqual(2);
  });
  it('con errata («cargador de selular») se dice agotado igual', () => {
    const { c } = dice('¿tienen cargador de selular?');
    expect(c).toContain('"Cargador de Celular" está agotado por ahora');
    expect(c).not.toMatch(/lo que ofrecemos/);
  });
  it('stock 0 con `disponible: true` también es agotado', () => {
    const { c } = dice('¿tienen audifonos bluetooth?');
    expect(c).toContain('"Audífonos Bluetooth" está agotado por ahora');
    expect(c).not.toMatch(/lo que ofrecemos/);
  });
  it('en usted el texto es el mismo, sin tuteo ni promesas', () => {
    const { c } = dice('¿Tienen cargador de celular?', { base: { tratamiento: 'usted' } });
    expect(c).toContain('"Cargador de Celular" está agotado por ahora');
    expect(c).not.toMatch(PROMESA);
  });
  it('NEGADO: lo que NO existe en el catálogo sigue en «no figura» (no se confunde con un agotado)', () => {
    const { c } = dice('¿Tienen bicicletas?');
    expect(c).toMatch(/Sobre "bicicletas", esto es lo que ofrecemos/);
    expect(c).not.toMatch(/agotado/);
  });
  it('NEGADO: una pieza parecida pero distinta («cargador de laptop») no se toma por el agotado', () => {
    const { c } = dice('¿Tienen cargador de laptop?');
    expect(c).not.toMatch(/Cargador de Celular/);
  });
  it('NEGADO: lo disponible se sigue ofreciendo como siempre (no dice agotado)', () => {
    const { c } = dice('¿Tienen parlantes?');
    expect(c).not.toMatch(/agotado|lo que ofrecemos/);
  });
  it('NEGADO: el agotado nunca entra al pedido ni a una lista de productos', () => {
    const { c, m, t } = dice('¿Tienen cargador de celular?');
    const f = ((m.sd['casabermejo'] ?? {}) as Record<string, Record<string, unknown>>)[ANA] ?? {};
    expect(f['carrito']).toEqual([]);
    expect(c).not.toContain('pro:cargador-celular');
    expect(c).not.toContain('pro:audifonos-bt');
    expect(t.llamadas.ingesta.map((x) => String(x['evento'] ?? ''))).not.toContain('qr_enviado');
  });
  it('con un pedido en curso se comporta como hoy: dice agotado, el pedido no se toca', () => {
    const m = nuevo();
    hablar(m, ANA, mTexto('Hola, quiero comprar estos productos:\n1 x Televisor (cód. tv): Bs 14.017 c/u, subtotal Bs 14.017\nTotal referencial: Bs 14.017'));
    const t = hablar(m, ANA, mTexto('¿Tienen cargador de celular?'));
    expect(todo(t)).toContain('"Cargador de Celular" está agotado por ahora');
    expect(todo(t)).not.toMatch(/lo que ofrecemos/);
    const f = ((m.sd['casabermejo'] ?? {}) as Record<string, Record<string, unknown>>)[ANA] ?? {};
    expect(f['carrito']).toEqual([{ id: 'tv', cantidad: 1, detalle: '' }]);
  });
  it('0 mensajes agregados: la misma cantidad de mensajes que con «no figura»', () => {
    const a = dice('¿Tienen cargador de celular?').t;
    const b = dice('¿Tienen bicicletas?').t;
    expect(textos(a).length).toBe(textos(b).length);
    expect(a.mensajes.length).toBe(b.mensajes.length);
  });
});
