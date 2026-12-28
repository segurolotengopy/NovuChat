/**
 * Tanda «29 casos» de Silvana (20/12/2026): Haiku recibe en su contexto los DATOS que antes no veía o no usaba. Cada regla trae su caso AFIRMADO y su caso NEGADO.
 *   - agotados (CB-07): una pieza que el catálogo tiene y hoy no se vende sale con stock 0 y sin precio; nunca como vendible;
 *   - el mensaje del cliente (CB-17): una consulta de catálogo pura no llega vacía al modelo;
 *   - la ficha completa de la pieza nombrada (CB-36, CB-37, CB-40): el atributo que viene al final de una descripción larga llega;
 *   - la otra moneda (CB-03, CB-04): el contexto dice que el cliente la pidió, y solo cuando la pidió.
 */
import { describe, expect, it } from 'vitest';
import { ANA, catalogoOk, crear, hablar, mAudio, mTexto, modelo } from './mundo';

const AR = ['54', '9', '11', '5550', '0001'].join('');
const pieza = (o: Record<string, unknown>) => ({ moneda: 'BOB', activo: true, stock: 5, disponible: true, area: 'Aires acondicionados', ...o });
const CAT = [
  pieza({ id: 'aire-12', nombre: 'Aire TCL 12.000 BTU', descripcion: 'Aire split.', precio: 3300, precioCentavos: 330000 }),
  pieza({ id: 'aire-18-inv', nombre: 'Aire TCL 18.000 BTU Inverter', descripcion: 'Inverter.', precio: 6000, precioCentavos: 600000, stock: 0, disponible: false }),
  pieza({ id: 'aire-24', nombre: 'Aire TCL 24.000 BTU', descripcion: 'Aire split de pared con kit de cobre y control remoto. '.repeat(7) + 'Garantía 36 meses con cobertura oficial.', precio: 6120, precioCentavos: 612000 }),
  pieza({ id: 'freezer-199', nombre: 'Freezer Premier 199 litros', descripcion: 'Congelamiento rápido.', area: 'Freezers', precio: 2950, precioCentavos: 295000 }),
];
const CAT_AR = CAT.map((p) => ({ ...p, moneda: 'ARS', precio: (p['precio'] as number) * 140, precioCentavos: (p['precioCentavos'] as number) * 140 }));

/** El texto que el modelo recibe (cuerpo completo, serializado) para un mensaje del cliente. */
function visto(q: string, opciones: { from?: string; catalogo?: ReturnType<typeof catalogoOk>; otro?: ReturnType<typeof catalogoOk> } = {}): string {
  const from = opciones.from ?? ANA;
  let v = '';
  const m = crear({ catalogo: opciones.catalogo ?? catalogoOk({}, CAT as never), otroCatalogo: opciones.otro, modeloDice: (ll) => { v = JSON.stringify(ll.cuerpo); return modelo('Con gusto.'); }, telefonosDePrueba: from, base: { textoLibreParaTodos: 'true' } });
  hablar(m, from, mTexto(q));
  return v;
}

describe('agotados en el catálogo vivo (CB-07)', () => {
  it('afirmada: la pieza agotada sale con stock 0 y sin precio', () => {
    expect(visto('¿Tiene aire inverter de 18.000?')).toContain('aire-18-inv|Aire TCL 18.000 BTU Inverter|Aires acondicionados|0|\\n');
  });
  it('NEGADA: una pieza vendible no sale con stock 0 ni se duplica, y la agotada no lleva precio', () => {
    const v = visto('¿Tiene aire inverter de 18.000?');
    expect(v).toContain('aire-12|Aire TCL 12.000 BTU|Aires acondicionados|5|3300 Bs');
    expect(v.split('\\naire-12|').length).toBe(2);
    expect(v).not.toMatch(/aire-18-inv\|[^|]*\|[^|]*\|0\|\d/);
  });
  it('NEGADA: sin agotados en la respuesta del catálogo no sale ninguna línea con stock 0', () => {
    expect(visto('hola', { catalogo: catalogoOk({}, CAT.filter((p) => p['disponible'] === true) as never) })).not.toMatch(/\|0\|\\n/);
  });
});

describe('el mensaje del cliente llega al modelo (CB-17)', () => {
  const Q = '¿Qué tamaños de freezer tienen disponibles y precios?';
  it('afirmada: una consulta de catálogo pura no llega vacía', () => {
    const v = visto(Q);
    expect(v).toContain('<<<¿Qué tamaños de freezer tienen disponibles y precios?>>>');
    expect(v).not.toContain('<<<>>>');
  });
  it('afirmada: con el texto, el contexto trae la ficha del freezer nombrado', () => { expect(visto(Q)).toContain('freezer-199: Freezer Premier 199 litros — Congelamiento rápido.'); });
  it('NEGADA: una pregunta de la tienda no se duplica en el mensaje del modelo (la antepone «Armar mensajes»)', () => {
    expect(visto('¿Dónde están ubicados y a qué hora abren?')).not.toContain('<<<¿Dónde están ubicados');
  });
  it('afirmada, por la causa en «Decidir turno» (lote 3): un AUDIO cuya transcripción es una consulta de catálogo pura tampoco llega vacío', () => {
    let v = '';
    const m = crear({ catalogo: catalogoOk({}, CAT as never), medio: { transcripcion: '¿Qué tamaños de freezer tienen disponibles y precios?' }, modeloDice: (ll) => { v = JSON.stringify(ll.cuerpo); return modelo('Con gusto.'); }, telefonosDePrueba: ANA, base: { textoLibreParaTodos: 'true' } });
    hablar(m, ANA, mAudio());
    expect(v).toContain('<<<¿Qué tamaños de freezer tienen disponibles y precios?>>>');
    expect(v).not.toContain('<<<>>>');
  });
  it('NEGADA: un audio que pide solo la lista de categorías sigue sin pasar por el modelo (lo contesta el código)', () => {
    let llamadas = 0;
    const m = crear({ catalogo: catalogoOk({}, CAT as never), medio: { transcripcion: 'mándenme la lista de aires' }, modeloDice: () => { llamadas++; return modelo('Con gusto.'); }, telefonosDePrueba: ANA });
    hablar(m, ANA, mAudio());
    expect(llamadas).toBe(0);
  });
});

describe('la ficha de la pieza nombrada llega con todo lo que el catálogo trae (CB-36, CB-37, CB-40)', () => {
  it('afirmada: la pieza que el cliente nombra lleva su ficha (hasta los 300 caracteres que deja pasar el catálogo) con la garantía', () => { expect(visto('¿Qué garantía tiene el aire TCL 24.000 BTU?')).toContain('aire-24: Aire TCL 24.000 BTU — Aire split de pared'); });
  it('NEGADA: una pieza que el cliente no nombra ni busca no lleva su ficha', () => { expect(visto('¿Cuánto sale el freezer de 199 litros?')).not.toContain('aire-24: Aire TCL 24.000 BTU'); });
});

describe('la otra moneda: el contexto dice que el cliente la pidió y trae las dos monedas (CB-03, CB-04)', () => {
  const FRASE = 'El cliente pidió ver también el precio en la otra moneda';
  const BO = () => catalogoOk({}, CAT as never);
  const ARG = () => catalogoOk({ mercado: 'AR', moneda: 'ARS' }, CAT_AR as never);
  it('afirmada, +591 pide pesos o dólar (CB-03): el contexto lo dice y trae la pieza nombrada en Bs y en ARS', () => {
    const v = visto('Precio del aire de 12.000 en peso o dólar', { catalogo: BO(), otro: ARG() });
    expect(v).toContain(FRASE);
    expect(v).toContain('Aire TCL 12.000 BTU: 3300 Bs / 462000 ARS');
  });
  it('afirmada, +54 pide bolivianos sin nombrar la pieza (CB-04): trae la última de la que se habló, en ARS y en Bs', () => {
    let v = '';
    const m = crear({ catalogo: ARG(), otroCatalogo: BO(), modeloDice: (ll) => { v = JSON.stringify(ll.cuerpo); return modelo('Con gusto.'); }, telefonosDePrueba: AR, base: { textoLibreParaTodos: 'true' } });
    (m.sd['casabermejo'] ??= {} as never);
    (m.sd['casabermejo'] as Record<string, unknown>)[AR] = { ultimoMs: m.ahora() - 1000, mostrados: ['freezer-199'], hist: [{ r: 'u', t: 'Precio del freezer' }, { r: 'm', t: 'El freezer está a ARS [nº].' }] };
    hablar(m, AR, mTexto('Y en dólares? Me puede decir cuánto sale y en pesos bolivianos también'));
    expect(v).toContain(FRASE);
    expect(v).toContain('Freezer Premier 199 litros: 413000 ARS / 2950 Bs');
  });
  it('NEGADA: sin pedido de la otra moneda el contexto no lo dice ni trae el precio', () => {
    const v = visto('Precio del aire de 12.000', { catalogo: BO(), otro: ARG() });
    expect(v).not.toContain(FRASE);
    expect(v).not.toContain('462000 ARS');
  });
  it('NEGADA: pedir dólares no es pedir otra moneda del catálogo (nunca USD)', () => { expect(visto('Precio del aire de 12.000 en dólares', { catalogo: BO(), otro: ARG() })).not.toContain(FRASE); });
  it('NEGADA: si el cliente no nombra ninguna pieza ni se habló de ninguna, no hay línea de precios (solo la columna de cada pieza)', () => {
    expect(visto('¿Cuánto sale todo en pesos?', { catalogo: BO(), otro: ARG() })).not.toContain(FRASE);
  });
});
