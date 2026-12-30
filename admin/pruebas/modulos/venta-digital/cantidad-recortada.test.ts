/**
 * VENTA DIGITAL · NINGUNA CANTIDAD PEDIDA SE REDUCE EN SILENCIO (30/12/2026). Caso real del 29/12: el cliente pegó «4 x Aire acondicionado…» y el asistente anotó 1 sin decirlo.
 * Decisión de Andres (botón): el mismo mensaje dice cuántas se anotan, recepción confirma las demás (botón) y sale UN aviso por pedido y producto. El pedido y el total no cambian.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { cargarFuente } from '../../core/fuente-vm';
import * as bermejo from '../../tenants/casa-bermejo/mundo';
import * as walisuma from '../../tenants/walisuma/mundo';

const responder = (input: J): J => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input }] });
const ID = 'aire-acondicionado-tcl-24-000-btu';
const NOMBRE = 'Aire acondicionado TCL 24.000 BTU/ 6000FG';
/** El texto literal del cliente (29/12/2026, 22:25). */
const pegado = (n = 4, sub = '3.500.000'): string => `Hola, quiero comprar estos productos:\n${n} x ${NOMBRE} (cód. ${ID}): $ 875.000 c/u, subtotal $ ${sub}\nTotal referencial: $ ${sub}`;
const catalogo = (stock: number | null): J[] => [
  { id: ID, nombre: NOMBRE, descripcion: '', area: 'Aires acondicionados', precio: 875000, precioCentavos: 87500000, moneda: 'ARS', activo: true, stock, disponible: true },
  { id: 'televisor-prueba-32', nombre: 'Televisor Prueba 32"', descripcion: '', area: 'Televisores', precio: 1000, precioCentavos: 100000, moneda: 'ARS', activo: true, stock: 5, disponible: true },
];
type Turno = ReturnType<typeof bermejo.hablar>;
const cuerpo = (t: Turno): string => bermejo.textos(t).join('\n');
const boton = (t: Turno): J => ((t.mensajes[0] as unknown as J)['payload'] as J)['interactive'] as J ?? {};
const ids = (t: Turno): string[] => ((((boton(t)['action'] ?? {}) as J)['buttons'] ?? []) as J[]).map((b) => String((b['reply'] as J)['id']).split(':').slice(0, 2).join(':'));
const avisos = (t: Turno): string[] => t.avisos.map((a) => a.cuerpo);

/** Casa Bermejo por Argentina, con el catálogo que se puede cambiar entre turnos y lo que propone el modelo en cada uno. */
function tienda(stock: number | null) {
  const e = { stock, dice: bermejo.modelo('Anotado.') };
  const m = bermejo.crear({ base: { textoLibreParaTodos: 'true', ofrecimientoSinPase: 'true', tratamiento: 'tu' }, dobles: {
    'Traer catálogo': () => bermejo.catalogoOk({ mercado: 'AR', moneda: 'ARS' }, catalogo(e.stock)),
    'Conversar con el modelo (Anthropic)': () => responder(e.dice), 'Revisar respuesta (Anthropic)': () => responder({ fragmento: 'ninguno', veredicto: 'respaldada' }), 'Conversar con el modelo': undefined } as never });
  const di = (texto: string, cantidad?: number, extra: J = {}): Turno => {
    e.dice = bermejo.modelo('Listo, te anoto lo que pides.', { ...(cantidad === undefined ? {} : { lineas: [{ id: ID, cantidad }] }), ...extra });
    return bermejo.hablar(m, bermejo.ARGENTINO, bermejo.mTexto(texto));
  };
  const toca = (id: string, titulo: string): Turno => bermejo.hablar(m, bermejo.ARGENTINO, bermejo.mToque(id, titulo));
  const ficha = (): J => (m.sd['casabermejo'] as Record<string, J>)[bermejo.ARGENTINO] as J;
  return { e, m, di, toca, ficha, carrito: (): number[] => (ficha()['carrito'] as J[]).map((l) => Number(l['cantidad'])) };
}
const DICE_1_DE_4 = `${NOMBRE}: ahora puedo anotar 1 de 4.`;
const pasa = (t: Turno): void => {
  expect(t.mensajes).toHaveLength(1);
  expect(cuerpo(t)).toContain('Las demás las confirma recepción');
  expect(cuerpo(t)).not.toMatch(/dep[oó]sito|existe|solo hay|quedan?\b|agotad/i);
};

describe('Casa Bermejo: más unidades que la existencia', () => {
  it('el carrito pegado del 29/12, literal: lo dice, pasa con recepción y avisa una vez', () => {
    const s = tienda(1);
    const t = s.di(pegado(), 4);
    pasa(t);
    expect(cuerpo(t)).toContain(DICE_1_DE_4);
    expect(cuerpo(t)).toContain('Total: $ 875.000');
    expect(cuerpo(t)).toContain('¿Cómo prefieres recibir tu pedido');
    expect(boton(t)['type']).toBe('cta_url');
    expect(s.carrito()).toEqual([1]);
    expect(avisos(t)).toHaveLength(1);
    expect(avisos(t)[0]).toMatch(/CONSULTA, no es un pedido/);
    expect(avisos(t)[0]).toContain('pide 4, anotadas 1, figuran 1 en tienda');
    const otra = s.di(pegado(), 4);
    pasa(otra); expect(cuerpo(otra)).toContain(DICE_1_DE_4); expect(avisos(otra)).toEqual([]);
    const sigue = s.di('Retiro en tienda');   // el pedido sigue vivo con lo que sí hay
    expect((s.ficha()['entrega'] as J)['modo']).toBe('Retiro en tienda');
    expect(s.carrito()).toEqual([1]); expect(cuerpo(sigue)).not.toContain('ahora puedo anotar'); expect(avisos(sigue)).toEqual([]);
  });
  it.each([['el modelo propone 4', 4, {}], ['el modelo ya la bajó a 1', 1, {}], ['el modelo pide una persona', 4, { quiereHablar: true }]] as [string, number, J][])('«quiero 4 aires TCL 24.000 BTU»: %s', (_n, q, extra) => {
    const s = tienda(1); const t = s.di('quiero 4 aires TCL 24.000 BTU', q, extra);
    pasa(t); expect(cuerpo(t)).toContain(DICE_1_DE_4); expect(cuerpo(t)).not.toContain('te anoto lo que pides'); expect(s.carrito()).toEqual([1]); expect(avisos(t)).toHaveLength(1);
  });
  it.each([4, 1])('«que sean 4» sobre un pedido armado (el modelo propone %i)', (q) => {
    const s = tienda(1); expect(avisos(s.di('quiero 1 aire TCL 24.000 BTU', 1))).toEqual([]);
    const t = s.di('que sean 4', q);
    pasa(t); expect(cuerpo(t)).toContain(DICE_1_DE_4); expect(cuerpo(t)).toContain('Total: $ 875.000'); expect(s.carrito()).toEqual([1]); expect(avisos(t)).toHaveLength(1);
  });
  it.each([null, 80])('el tope de 50 por producto sigue la misma regla (existencia %j)', (stock) => {
    const t = tienda(stock).di(pegado(60, '52.500.000'), 60);
    pasa(t); expect(cuerpo(t)).toContain('ahora puedo anotar 50 de 60'); expect(avisos(t)[0]).toContain('pide 60, anotadas 50'); expect(avisos(t)[0]?.includes('figuran')).toBe(stock !== null);
  });
  it.each([null, 4, 10])('con cantidades que entran, el texto es el de siempre (existencia %j)', (stock) => {
    const espera = `¿Cómo prefieres recibir tu pedido: Retiro en tienda o Envío?\n\n4 × ${NOMBRE} — $ 3.500.000 pesos argentinos\nTotal: $ 3.500.000`;
    for (const texto of [pegado(), 'quiero 4 aires TCL 24.000 BTU']) {
      const s = tienda(stock); const t = s.di(texto, 4);
      expect(cuerpo(t)).toBe(`Hola, soy el asistente virtual de Tienda de prueba.\n\n${espera}`);
      expect(ids(t)).toEqual(['entrega:retiro', 'entrega:envio']); expect(avisos(t)).toEqual([]); expect(s.ficha()['cantidadAvisada']).toBeUndefined();
    }
  });
  it('con el pedido listo: «Confirmar pedido» sigue, con el botón de recepción; no se cierra solo y el toque no avisa otra vez', () => {
    const s = tienda(1); s.di('quiero 1 aire TCL 24.000 BTU', 1);
    s.toca('entrega:envio', 'Envío'); s.di('Córdoba, Río Cuarto, Av. Sabattini 120'); s.di('Ana Pérez 30123456 ' + bermejo.CELULAR_AR);
    const t = s.di('que sean 4 y confirmo', 4);
    pasa(t); expect(cuerpo(t)).toContain(DICE_1_DE_4); expect(cuerpo(t)).toContain('toca «Confirmar pedido»');
    expect(ids(t)).toEqual(['pedido:confirmar', 'pedido:corregir', 'recepcion:cantidad']); expect(s.carrito()).toEqual([1]); expect(avisos(t)).toHaveLength(1);
    const toque = s.toca('recepcion:cantidad', 'Escribir a recepción');
    expect(boton(toque)['type']).toBe('cta_url'); expect(avisos(toque)).toEqual([]); expect(s.carrito()).toEqual([1]);
  });
  it('la existencia bajó después de armar el pedido: también se dice', () => {
    const s = tienda(3); s.di('quiero 3 aires TCL 24.000 BTU', 3); s.e.stock = 2;
    const t = s.di('Retiro en tienda', 2);
    pasa(t); expect(cuerpo(t)).toContain('ahora puedo anotar 2 de 3'); expect(s.carrito()).toEqual([2]);
    const baja = tienda(3); baja.di('quiero 3 aires TCL 24.000 BTU', 3); baja.e.stock = 2;
    expect(cuerpo(baja.di('mejor 1', 1))).not.toContain('ahora puedo anotar');
  });
  it('un aviso por pedido y producto: vaciar y volver a pedir es otro pedido', () => {
    const s = tienda(1); expect(avisos(s.di(pegado(), 4))).toHaveLength(1);
    s.di('anula mi pedido', undefined); expect(s.carrito()).toEqual([]);
    expect(avisos(s.di(pegado(), 4))).toHaveLength(1);
  });
  it('ya dicho, el modelo que repite 4 del historial no tapa la respuesta a otra cosa ni frena la confirmación', () => {
    const s = tienda(1); s.di(pegado(), 4);
    const t = s.di('gracias, ¿tienen garantía?', 4);
    expect(cuerpo(t)).not.toContain('ahora puedo anotar'); expect(avisos(t)).toEqual([]); expect(s.carrito()).toEqual([1]);
    const c = s.di('Córdoba, Av. Sabattini 120', 4); expect(cuerpo(c)).not.toContain('ahora puedo anotar'); expect(s.carrito()).toEqual([1]);
    expect(cuerpo(s.di('que sean 4', 4))).toContain(DICE_1_DE_4);
  });
  it('repetir el mensaje no renueva la guarda de 30 minutos de las consultas', () => {
    const s = tienda(1); s.di(pegado(), 4); const antes = s.ficha()['avisoConsultaMs'];
    expect(antes).toBeGreaterThan(0); s.m.avanzar(10); s.di(pegado(), 4); expect(s.ficha()['avisoConsultaMs']).toBe(antes);
  });
  it('un aviso anterior por otra cosa no tapa este (guarda de 30 minutos)', () => {
    const s = tienda(1); expect(avisos(s.di('quiero hablar con una persona'))).toHaveLength(1);
    expect(avisos(s.di(pegado(), 4))).toHaveLength(1);
  });
});

describe('Walisuma: el tope de 99 por producto', () => {
  const BIL = 'billetera-cuero';
  const mundo = (dice: () => J) => walisuma.crear({ modeloDice: dice });
  it('lo dice, pasa con la encargada y avisa una vez', () => {
    const m = mundo(() => walisuma.modelo('Con gusto, le anoto las 120.', { lineas: [{ id: BIL, cantidad: 120 }] }));
    const t = walisuma.hablar(m, walisuma.ANA, walisuma.mTexto('quiero 120 billeteras de cuero'));
    expect(t.mensajes).toHaveLength(1);
    expect(cuerpo(t)).toContain('Billetera de cuero: ahora podemos anotar 99 de 120.'); expect(cuerpo(t)).toContain('nuestra encargada'); expect(cuerpo(t)).not.toContain('las 120');
    expect(boton(t)['type']).toBe('cta_url'); expect(avisos(t)).toHaveLength(1); expect(avisos(t)[0]).toContain('pide 120, anotadas 99');
    expect(avisos(walisuma.hablar(m, walisuma.ANA, walisuma.mTexto('quiero 120 billeteras de cuero')))).toEqual([]);
  });
  it('con la entrega completa no sale el QR solo: «Confirmar pedido» y el botón de recepción; al confirmar, el QR', () => {
    const m = mundo(() => walisuma.modelo('Listo.', { lineas: [{ id: BIL, cantidad: 120 }], entrega: walisuma.ENTREGA }));
    const t = walisuma.hablar(m, walisuma.ANA, walisuma.mTexto('quiero 120 billeteras de cuero, recojo en La Paz, Ana Pérez 71234567'));
    expect(t.mensajes).toHaveLength(1); expect(cuerpo(t)).toContain('ahora podemos anotar 99 de 120'); expect(ids(t)).toEqual(['pedido:confirmar', 'recepcion:cantidad']); expect(avisos(t)).toHaveLength(1);
    const id = String(((((boton(t)['action'] as J)['buttons'] as J[])[0] as J)['reply'] as J)['id']);
    const c = walisuma.hablar(m, walisuma.ANA, { type: 'interactive', interactive: { type: 'button_reply', button_reply: { id, title: 'Confirmar pedido' } } });
    expect(c.mensajes.map((x) => ((x as unknown as J)['payload'] as J)['type'])).toContain('image');
  });
  it('la entrega que se completa DESPUÉS del aviso tampoco cierra sola', () => {
    let n = 0;
    const m = mundo(() => (++n === 1 ? walisuma.modelo('Listo.', { lineas: [{ id: BIL, cantidad: 120 }] }) : walisuma.modelo('Listo.', { lineas: [{ id: BIL, cantidad: 99 }], entrega: walisuma.ENTREGA })));
    walisuma.hablar(m, walisuma.ANA, walisuma.mTexto('quiero 120 billeteras de cuero'));
    const t = walisuma.hablar(m, walisuma.ANA, walisuma.mTexto('recojo en La Paz, Ana Pérez 71234567'));
    expect(ids(t)).toEqual(['pedido:confirmar']); expect(avisos(t)).toEqual([]);
  });
  it('99 entran: el QR sale solo, como siempre, sin aviso', () => {
    const m = mundo(() => walisuma.modelo('Listo.', { lineas: [{ id: BIL, cantidad: 99 }], entrega: walisuma.ENTREGA }));
    const t = walisuma.hablar(m, walisuma.ANA, walisuma.mTexto('quiero 99 billeteras de cuero, recojo en La Paz, Ana Pérez 71234567'));
    expect(t.mensajes).toHaveLength(2); expect(cuerpo(t)).not.toContain('podemos anotar'); expect(avisos(t)).toEqual([]);
  });
});

describe('pedCantidadDicha: gramática estrecha', () => {
  const norm = (t: unknown): string => String(t ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const { pedCantidadDicha } = cargarFuente<{ pedCantidadDicha: (t: string, n: string, f: typeof norm, otras?: string[]) => number }>(['Flujos/src/modulos/pedidos/pedido-de-venta.js'], ['pedCantidadDicha']);
  it.each([['quiero 4 aires', 4], ['que sean 4', 4], ['que sean cuatro', 4], ['mejor 6 unidades', 6], ['dame 3 por favor', 3], ['4 unidades', 4], ['son 10 de esos', 10]] as [string, number][])('%s → %i', (t, n) => expect(pedCantidadDicha(t, NOMBRE, norm)).toBe(n));
  it.each(['quiero el aire de 24.000 BTU', 'quiero 24.000 BTU', 'quiero 12 cuotas', 'necesito 3 días', '¿tienen 4 unidades?', 'no quiero 4', '4', 'son 10 de descuento', 'quiero 2 por 1', 'vivo en la calle 4', 'quiero 30 metros cuadrados', 'Ana Pérez 30123456', ''])('%j no pide unidades', (t) => expect(pedCantidadDicha(t, NOMBRE, norm)).toBe(0));
  it('con otras piezas en el pedido, solo el número que va con el nombre de esta', () => {
    const tv = ['Televisor Prueba 32"'];
    expect(pedCantidadDicha('quiero 4 aires', NOMBRE, norm, tv)).toBe(4); expect(pedCantidadDicha('que sean 4', NOMBRE, norm, tv)).toBe(0); expect(pedCantidadDicha('quiero 4 televisores', NOMBRE, norm, tv)).toBe(0);
    expect(pedCantidadDicha('quiero 4 aires', NOMBRE, norm, ['Aire portátil'])).toBe(0);
  });
});
