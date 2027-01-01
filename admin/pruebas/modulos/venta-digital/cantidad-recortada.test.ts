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
    expect(avisos(t)[0]).toContain(`más unidades: pide 4, anotadas 1, figuran 1 en tienda: ${NOMBRE}`);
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
  it('un aviso por pedido y producto: vaciar y volver a pedir sigue siendo el mismo pedido, no avisa de nuevo', () => {
    const s = tienda(1); expect(avisos(s.di(pegado(), 4))).toHaveLength(1);
    s.di('anula mi pedido', undefined); expect(s.carrito()).toEqual([]);
    const t = s.di(pegado(), 4); expect(avisos(t)).toEqual([]); expect(cuerpo(t)).toContain(DICE_1_DE_4); expect(boton(t)['type']).toBe('cta_url');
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

describe('Casa Bermejo: el tope de avisos y los planes que ya derivan', () => {
  const PIEZAS = ['uno', 'dos', 'tres', 'cuatro', 'cinco'].map((n) => ({ id: `parlante-${n}`, nombre: `Parlante Marca${n}`, descripcion: '', area: 'Audio', precio: 100, precioCentavos: 10000, moneda: 'ARS', activo: true, stock: 1, disponible: true }));
  const varias = () => {
    const e = { dice: bermejo.modelo('Anotado.') };
    const m = bermejo.crear({ base: { textoLibreParaTodos: 'true', ofrecimientoSinPase: 'true', tratamiento: 'tu' }, dobles: { 'Traer catálogo': () => bermejo.catalogoOk({ mercado: 'AR', moneda: 'ARS' }, PIEZAS as never),
      'Conversar con el modelo (Anthropic)': () => responder(e.dice), 'Revisar respuesta (Anthropic)': () => responder({ fragmento: 'ninguno', veredicto: 'respaldada' }), 'Conversar con el modelo': undefined } as never });
    const pega = (n: string): Turno => { e.dice = bermejo.modelo('Listo.', { lineas: [{ id: `parlante-${n}`, cantidad: 4 }] }); return bermejo.hablar(m, bermejo.ARGENTINO, bermejo.mTexto(`Hola, quiero comprar estos productos:\n4 x Parlante Marca${n} (cód. parlante-${n}): $ 100 c/u, subtotal $ 400\nTotal referencial: $ 400`)); };
    return { m, pega };
  };
  it('alternar productos no avisa sin límite: uno por producto', () => {
    const { pega } = varias();
    expect(['uno', 'dos', 'uno', 'dos', 'uno', 'dos'].map((n) => avisos(pega(n)).length)).toEqual([1, 1, 0, 0, 0, 0]);
  });
  it('a lo más 3 avisos cada 30 minutos: después el cliente lee lo mismo, con el botón y sin promesa de aviso; pasada la ventana, sale', () => {
    const { m, pega } = varias();
    expect(['uno', 'dos', 'tres'].map((n) => avisos(pega(n)).length)).toEqual([1, 1, 1]);
    const t = pega('cuatro');
    expect(avisos(t)).toEqual([]); pasa(t); expect(cuerpo(t)).toContain('Parlante Marcacuatro: ahora puedo anotar 1 de 4.'); expect(boton(t)['type']).toBe('cta_url');
    expect(cuerpo(t)).not.toMatch(/avis[éoea]|te (?:llam|escrib)/i);
    m.avanzar(31);
    expect(avisos(pega('cuatro'))).toHaveLength(1); expect(avisos(pega('cuatro'))).toEqual([]);
  });
  const { pedConRecortes } = cargarFuente<{ pedConRecortes: (c: J, r: J, rc: J[], a: J, d: J) => J }>(['Flujos/src/core/sin-agente/mensajes.js', 'Flujos/src/modulos/pedidos/pedido-de-venta.js'], ['pedConRecortes']);
  const frases = { maximo: 100, anotada: (v: J) => `${v['NOMBRE']}: anoto ${v['CANTIDAD']} de ${v['PEDIDAS']}`, mas: () => 'más', resto: () => 'resto', aviso: (v: J) => `pide ${v['PEDIDAS']}, anotadas ${v['CANTIDAD']}, figuran ${v['FIGURAN']}: ${v['NOMBRE']}`, avisoTope: (v: J) => `pide ${v['PEDIDAS']}, anotadas ${v['CANTIDAD']}: ${v['NOMBRE']}`, masAviso: (v: J) => `y ${v['N']} más` };
  const ctx = { ahora: 10_000_000, ficha: { pedidos: 2, carrito: [] } };
  const rc = (id: string, n = 120): J => ({ id, nombre: `${id} `.padEnd(60, 'x'), pedidas: n, incluidas: 99, figuran: null });
  const nuevo = (): J => ({ tipo: 'consulta', clave: 'cantidad', motivo: 'más unidades', repetido: false });
  it('un plan que ya deriva conserva motivo, clave y guarda, suma el detalle y no dice que se anotó algo', () => {
    const r = pedConRecortes(ctx, { tipo: 'derivar', motivo: 'pago_y_anula', guardaPedido: false, aviso: { tipo: 'consulta', clave: 'pago_y_anula', motivo: 'pagó y quiere cambiar', repetido: false } }, [rc('a')], nuevo(), frases);
    expect(r['aviso']).toMatchObject({ clave: 'pago_y_anula', repetido: false }); expect((r['aviso'] as J)['motivo']).toMatch(/^pagó y quiere cambiar\. pide 120, anotadas 99: a x/);
    expect(r['textoUtil']).toBeUndefined(); expect(r['textoCantidad']).toBeUndefined();
  });
  it('con comprobante enviado y el QR abierto, pedir 60 pasa como «pago_y_anula»: el aviso lo dice con las cantidades, el pedido queda igual y el cliente no lee que se anotó algo', () => {
    const CAT = bermejo.CATALOGO.filter((x) => (x as J)['id'] === 'billetera-cuero').map((x) => ({ ...x, precioCentavos: 45000, stock: 10, disponible: true }));
    const e: { dice?: J } = {}; const base = bermejo.modeloDeNombre();
    const m = bermejo.conPedidoListo({ catalogo: bermejo.catalogoOk({}, CAT as never), modeloDice: (...a: unknown[]) => e.dice ?? (base as (...x: unknown[]) => J)(...a) } as never);
    const f = (m.sd['casabermejo'] as Record<string, J>)[bermejo.ANA] as J;
    Object.assign(f, { qrHastaMs: m.ahora() + 3_600_000, qrCarrito: [{ id: 'billetera-cuero', cantidad: 1, precioCentavos: 45000, detalle: '' }], comprobanteMs: m.ahora() });
    e.dice = bermejo.modelo('Listo.', { lineas: [{ id: 'billetera-cuero', cantidad: 60 }] });
    const t = bermejo.hablar(m, bermejo.ANA, bermejo.mTexto('quiero 60 billeteras de cuero'));
    expect(avisos(t)).toHaveLength(1); expect(avisos(t)[0]).toContain('pide 60, anotadas 10, figuran 10 en tienda'); expect(avisos(t)[0]).not.toContain('más unidades');
    expect(cuerpo(t)).not.toMatch(/puedo anotar/); expect((((m.sd['casabermejo'] as Record<string, J>)[bermejo.ANA] as J)['carrito'] as J[])[0]).toMatchObject({ cantidad: 1 });
  });
  it('el motivo cabe en 100 con dos nombres de 60: las cantidades de los dos se leen', () => {
    const motivo = String((pedConRecortes(ctx, { tipo: 'modelo', texto: '', resumen: 'x' }, [rc('Bufanda'), rc('Chal', 250)], nuevo(), frases)['aviso'] as J)['motivo']);
    expect(motivo.length).toBeLessThanOrEqual(100); expect(motivo).toMatch(/^más unidades: pide 120, anotadas 99: Bufanda.*; pide 250, anotadas 99: Chal/);
    const muchos = String((pedConRecortes(ctx, { tipo: 'modelo', texto: '', resumen: 'x' }, [rc('Bufanda'), rc('Chal'), rc('Poncho'), rc('Gorro')], nuevo(), frases)['aviso'] as J)['motivo']);
    expect(muchos.length).toBeLessThanOrEqual(100); expect(muchos).toMatch(/y \d más$/);
  });
  it('la cantidad pedida se limita a 999.999, también como número', () => {
    const t = tienda(1).di('quiero comprar aires TCL', 5_000_000_000);
    expect(cuerpo(t)).toContain('1 de 999999'); expect(cuerpo(t)).not.toContain('5000000000');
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
  it('el pin que completa la entrega DESPUÉS del aviso no emite el QR: sale «Confirmar pedido», y al confirmar, el QR', () => {
    const ENVIO = { modo: 'Envío en Santa Cruz', ciudad: 'Santa Cruz', nombre: 'Carla Ficticia Rojas', telefono: '70000001' };
    const PIN = { type: 'location', location: { latitude: -17.78, longitude: -63.18, name: 'Casa', address: 'Equipetrol' } };
    for (const [n, listo] of [[120, true], [99, false]] as [number, boolean][]) {
      const m = mundo(() => walisuma.modelo('Con gusto.', { lineas: [{ id: BIL, cantidad: n }], entrega: ENVIO }));
      walisuma.hablar(m, walisuma.ANA, walisuma.mTexto(`quiero ${n} billeteras de cuero, envío a Santa Cruz, Carla Ficticia Rojas, 70000001`));
      const t = walisuma.hablar(m, walisuma.ANA, PIN);
      const imagen = (x: Turno): boolean => x.mensajes.some((y) => ((y as unknown as J)['payload'] as J)['type'] === 'image');
      expect(imagen(t), String(n)).toBe(!listo);
      if (!listo) continue;
      expect(ids(t)).toEqual(['pedido:confirmar']);
      const id = String(((((boton(t)['action'] as J)['buttons'] as J[])[0] as J)['reply'] as J)['id']);
      expect(imagen(walisuma.hablar(m, walisuma.ANA, { type: 'interactive', interactive: { type: 'button_reply', button_reply: { id, title: 'Confirmar pedido' } } }))).toBe(true);
    }
  });
  it('un precio con una sola pieza no es una cantidad: el QR sale solo', () => {
    for (const texto of ['son 450', 'entonces son 2750']) {
      let n = 0;
      const m = mundo(() => (++n === 1 ? walisuma.modelo('Listo.', { lineas: [{ id: BIL, cantidad: 1 }] }) : walisuma.modelo('Listo.', { lineas: [{ id: BIL, cantidad: 1 }], entrega: walisuma.ENTREGA })));
      walisuma.hablar(m, walisuma.ANA, walisuma.mTexto('quiero una billetera de cuero'));
      const t = walisuma.hablar(m, walisuma.ANA, walisuma.mTexto(texto));
      expect(cuerpo(t)).not.toContain('podemos anotar'); expect(avisos(t)).toEqual([]); expect(t.mensajes.some((y) => ((y as unknown as J)['payload'] as J)['type'] === 'image'), texto).toBe(true);
    }
  });
  it('dos piezas de nombre largo: recepción lee las cantidades de las dos', () => {
    const largo = (x: string): string => `${x} de prueba con un nombre muy largo para el aviso completo`.slice(0, 60);
    const cat = ['Bufanda', 'Chal'].map((x) => ({ id: x.toLowerCase(), nombre: largo(x), area: 'Prueba', precio: 10, moneda: 'BOB', activo: true }));
    const m = walisuma.crear({ panel: walisuma.panelOk({ catalogo: cat }), modeloDice: walisuma.modelo('Listo.', { lineas: [{ id: 'bufanda', cantidad: 120 }, { id: 'chal', cantidad: 250 }] }) });
    const a = avisos(walisuma.hablar(m, walisuma.ANA, walisuma.mTexto('quiero las bufandas y los chales')))[0];
    expect(a).toContain('pide 120, anotadas 99: Bufanda'); expect(a).toContain('pide 250, anotadas 99: Chal');
  });
  it('99 entran: el QR sale solo, como siempre, sin aviso', () => {
    const m = mundo(() => walisuma.modelo('Listo.', { lineas: [{ id: BIL, cantidad: 99 }], entrega: walisuma.ENTREGA }));
    const t = walisuma.hablar(m, walisuma.ANA, walisuma.mTexto('quiero 99 billeteras de cuero, recojo en La Paz, Ana Pérez 71234567'));
    expect(t.mensajes).toHaveLength(2); expect(cuerpo(t)).not.toContain('podemos anotar'); expect(avisos(t)).toEqual([]);
  });
});

describe('pedCantidadDicha: gramática estrecha', () => {
  const norm = (t: unknown): string => String(t ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const { pedCantidadDicha } = cargarFuente<{ pedCantidadDicha: (t: string, n: string, f: typeof norm, otras?: string[], opciones?: boolean) => number }>(['Flujos/src/modulos/pedidos/pedido-de-venta.js'], ['pedCantidadDicha']);
  it.each([['quiero 4 aires', 4], ['que sean 4', 4], ['que sean cuatro', 4], ['mejor 6 unidades', 6], ['dame 3 por favor', 3], ['4 unidades', 4], ['son 10 unidades', 10], ['son 4 aires', 4], ['entonces son 3 piezas', 3]] as [string, number][])('%s → %i', (t, n) => expect(pedCantidadDicha(t, NOMBRE, norm)).toBe(n));
  it.each(['quiero el aire de 24.000 BTU', 'quiero 24.000 BTU', 'quiero 12 cuotas', 'necesito 3 días', '¿tienen 4 unidades?', 'no quiero 4', 'son 450', 'entonces son 2750', 'entonces 2750', 'son 10 de esos', 'quiero 9000 btu', 'quiero 9.000 BTU', 'quiero 24000 btu', '4', 'son 10 de descuento', 'quiero 2 por 1', 'vivo en la calle 4', 'quiero 30 metros cuadrados', 'Ana Pérez 30123456', ''])('%j no pide unidades', (t) => expect(pedCantidadDicha(t, NOMBRE, norm)).toBe(0));
  it('tras ofrecer opciones, «quiero 2» o «mejor 2» no son unidades; con «unidades», el nombre o «que sean», sí', () => {
    for (const t of ['quiero 2', 'mejor 2']) { expect(pedCantidadDicha(t, NOMBRE, norm, [], true)).toBe(0); expect(pedCantidadDicha(t, NOMBRE, norm, [], false)).toBe(2); }
    for (const t of ['quiero 2 unidades', 'quiero 2 aires', 'que sean 2']) expect(pedCantidadDicha(t, NOMBRE, norm, [], true)).toBe(2);
    const { pedOfrecioOpciones } = cargarFuente<{ pedOfrecioOpciones: (f: J) => boolean }>(['Flujos/src/modulos/pedidos/pedido-de-venta.js'], ['pedOfrecioOpciones']);
    expect(pedOfrecioOpciones({ ofrecidos: ['a', 'b'] })).toBe(true); expect(pedOfrecioOpciones({ hist: [{ r: 'm', t: 'Tengo dos: 1. Rojo 2. Azul' }, { r: 'u', t: 'quiero 2' }] })).toBe(true);
    expect(pedOfrecioOpciones({ ofrecidos: ['a'], hist: [{ r: 'm', t: '1. Rojo 2. Azul' }, { r: 'm', t: 'Anotado.' }] })).toBe(false); expect(pedOfrecioOpciones({})).toBe(false);
  });
  it('la cifra escrita con o sin punto es la misma', () => {
    expect(pedCantidadDicha('quiero 9000 btu', 'Aire TCL 9.000 BTU', norm)).toBe(0); expect(pedCantidadDicha('quiero 9.000 btu', 'Aire TCL 9000 BTU', norm)).toBe(0); expect(pedCantidadDicha('quiero 2 aires de 9000 btu', 'Aire TCL 9.000 BTU', norm)).toBe(2);
  });
  it('con otras piezas en el pedido, solo el número que va con el nombre de esta', () => {
    const tv = ['Televisor Prueba 32"'];
    expect(pedCantidadDicha('quiero 4 aires', NOMBRE, norm, tv)).toBe(4); expect(pedCantidadDicha('que sean 4', NOMBRE, norm, tv)).toBe(0); expect(pedCantidadDicha('quiero 4 televisores', NOMBRE, norm, tv)).toBe(0);
    expect(pedCantidadDicha('quiero 4 aires', NOMBRE, norm, ['Aire portátil'])).toBe(0);
  });
});
