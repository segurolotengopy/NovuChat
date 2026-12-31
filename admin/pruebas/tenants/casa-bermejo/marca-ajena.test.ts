/**
 * MARCA AJENA (Casa Bermejo, 30/12/2026). Datos ficticios; el modelo es simulado.
 * Nunca se anota una pieza en lugar de una marca de la lista (`marcasAjenas`) cuando esa marca es LO PEDIDO; como contexto («para mi tele sony») no frena. La marca se nombra («Sobre "chiq", esto es lo que ofrecemos:»)
 * y se ofrece recepción como pregunta. Lo que ya estaba en el pedido conserva su cantidad y su QR.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';
import type { J } from '../../lib/flujo';
import esperado from './muestras-marca-esperado.json';
import { CASOS } from './muestras-marca';
import { ANA, PRODUCCION, catalogoOk, crear, hablar, mTexto, mToque, modelo, panelConQr } from './mundo';

const P: [string, string, string, number][] = [
  ['tv-tcl-55', 'Televisor TCL 55" 4K Google TV', 'Televisores', 3470],
  ['tv-sam-32', 'Televisor Samsung 32" Smart', 'Televisores', 1870],
  ['flip-7', 'Parlante JBL Flip 7 Rojo', 'Parlantes', 1190],
];
const cat = () => catalogoOk({}, P.map(([id, nombre, area, bs]) => ({ id, nombre, area, moneda: 'BOB', precio: bs, precioCentavos: bs * 100, stock: 5, disponible: true, activo: true })));
const LISTA = 'En televisores manejamos TCL y Samsung:\n• Televisor Samsung 32" Smart: 1.870 Bs\n• Televisor TCL 55" 4K Google TV: 3.470 Bs\n¿Cuál te interesa?';

function charla(pasos: [string, string][], base: Record<string, unknown> = {}): { salida: string; carrito: { id: string }[]; avisos: number; mensajes: number } {
  let dice = '';
  const m = crear({ catalogo: cat(), modeloDice: () => modelo(dice), telefonosDePrueba: ANA, base: { textoLibreParaTodos: 'true', ...base } });
  let salida = '', avisos = 0, mensajes = 0;
  for (const [q, r] of pasos) {
    dice = r;
    const t = hablar(m, ANA, mTexto(q));
    salida = t.mensajes.map((x) => { const p = x.payload as J; const i = p['interactive'] as J | undefined; return String((p['text'] as J | undefined)?.['body'] ?? (i?.['body'] as J | undefined)?.['text'] ?? ''); }).join('\n');
    avisos = t.avisos.length; mensajes = t.mensajes.length;
  }
  return { salida, carrito: (((m.sd['casabermejo'] as J | undefined)?.[ANA] as J | undefined)?.['carrito'] ?? []) as { id: string }[], avisos, mensajes };
}
const sinDatoDeMarcas = (): Record<string, unknown> => {
  const c = (PRODUCCION.nodes.find((n) => n.name === 'Config base')!.parameters as J)['assignments'] as J;
  const a = (c['assignments'] as J[]).find((x) => x['name'] === 'catalogoExterno')!;
  const dato = typeof a['value'] === 'string' ? JSON.parse(a['value'] as string) as J : structuredClone(a['value'] as J);
  delete dato['marcasAjenas'];
  return { catalogoExterno: typeof a['value'] === 'string' ? JSON.stringify(dato) : dato };
};

describe('A2. solo frena una marca de la lista cuando es lo pedido', () => {
  it.each(['Busco una tele Chiq de 55', 'Quiero una tele Chiq de 55', 'quiero la tele para mi sala, una Chiq de 55'])('NEGADA: «%s»', (q) => {
    expect(charla([['Hola', LISTA], [q, LISTA]]).carrito).toEqual([]);
  });
  it.each(['Quiero la de 55', 'Quiero la TCL de 55', 'quiero la de 55 para cambiar mi sony vieja', 'quiero la de 55, mi correo es sony@ejemplo.com', 'quiero la de 55, vivo en calle York'])('afirmada: «%s» se anota como siempre', (q) => {
    expect(charla([['Hola', LISTA], [q, LISTA]]).carrito.map((l) => l.id)).toEqual(['tv-tcl-55']);
  });

  let llamadas = 0;
  const cz = cargarFuente<Record<string, (d: J) => Record<string, (...a: unknown[]) => unknown>>>(['Flujos/src/modulos/productos/palabra-tolerante.js', 'Flujos/src/modulos/productos/coincidencias.js'], ['czCrear'])['czCrear']!({
    norm: ((x: string) => { llamadas++; return String(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ]+/g, ' ').trim(); }) as never, frase: (() => '') as never, monto: (() => '') as never,
    marcas: (() => ['chiq', 'carrier', 'samsung', 'sony', 'whirpool']) as never,
  } as never);
  const piezas = P.map(([id, nombre, area]) => ({ id, nombre, area }));
  const ajenas = (q: string, lista: unknown = piezas): { marcas: string[]; resto: string } => cz['ajenas']!(q, lista) as { marcas: string[]; resto: string };
  it.each([['la Chiq de 55', 'chiq'], ['una lavadora whirpool', 'whirpool'], ['mejor una sony de 55', 'sony'], ['necesito para mañana una Sony', 'sony']])('es lo pedido: «%s»', (q, m) => {
    expect(ajenas(q)).toEqual({ marcas: [m], resto: '' });
  });
  it.each(['para mi tele sony', 'mi vieja tele sony se quemó', 'para cambiar la sony', 'reemplazar mi chiq', 'soy Sony', 'vivo en la calle Carrier', 'tenía una chiq', 'sony@ejemplo.com', 'https://sony.com/55', 'un carier', 'quiero el QN90', 'la samsung de 32'])('no frena: «%s»', (q) => {
    expect(ajenas(q)).toEqual({ marcas: [], resto: q });
  });
  it('pedido mixto: el resto conserva lo que no es de la marca ajena', () => {
    expect(ajenas('quiero 2 flip 7 y 4 Chiq de 55')).toEqual({ marcas: ['chiq'], resto: 'quiero 2 flip 7' });
    expect(ajenas('la chiq no, la tcl de 55').resto).toContain('tcl de 55');
  });
  it('rendimiento: el catálogo se normaliza una sola vez por llamada, con cientos de comas o de líneas', () => {
    const grande = Array.from({ length: 300 }, (_x, i) => ({ id: 'p' + i, nombre: 'Televisor Marca' + i + ' 55"', area: 'Televisores' }));
    const mide = (q: string): number => { llamadas = 0; ajenas(q, grande); return llamadas; };
    const corta = mide('quiero 4 Chiq de 55');
    expect(mide('quiero 4 Chiq de 55, 1 '.repeat(500))).toBeLessThanOrEqual(corta + 40);
    expect(mide('Chiq\n'.repeat(35))).toBeLessThanOrEqual(corta + 40);
  });
});

describe('A2. las muestras de marca o modelo, de punta a punta (la propia y las dos de la revisión independiente)', () => {
  const clave = (c: { grupo: string; frase: string }): string => c.grupo + '|' + c.frase;
  const enMain = esperado.normalesEnMain as Record<string, string>;
  it('control: las muestras están enteras', () => {
    expect(CASOS.length).toBe(45 + 22 + 80 + 35 + 56 + 20);
    expect(Object.keys(enMain).length).toBe(31 + 72 + 47);
  });
  it.each(CASOS.filter((c) => clave(c) in enMain))('como en main: «$frase»', (c) => {
    expect(c.correr()).toBe(enMain[clave(c)]);
  });
  const comoEnMain = esperado.comoEnMain as Record<string, { lineas: string; motivo: string }>;
  it.each(CASOS.filter((c) => clave(c) in comoEnMain))('no la frena esta regla, como en main: «$frase»', (c) => {
    expect(c.correr()).toBe(comoEnMain[clave(c)]!.lineas);
  });
  it.each(CASOS.filter((c) => c.grupo.endsWith('ajena') && !(clave(c) in comoEnMain)))('NEGADA, no se anota: «$frase»', (c) => {
    expect(c.correr()).toBe('');
  });
});

describe('A1 y A4. la marca ajena se nombra y se ofrece recepción', () => {
  const SOBRE = 'Sobre "chiq", esto es lo que ofrecemos:';
  it('afirmada: la lista de televisores nombra la marca y pregunta por recepción, sin avisar a nadie todavía', () => {
    const r = charla([['Hola', '¿Qué producto buscas?'], ['¿Tienen televisores CHIQ?', '']]);
    expect(r.salida).toContain(SOBRE);
    expect(r.salida).toMatch(/¿quieres que te pase con recepción/i);
    expect(r.avisos).toBe(0);
  });
  it('afirmada: el «sí» que sigue pasa con recepción (aviso y botón)', () => {
    expect(charla([['Hola', '¿Qué producto buscas?'], ['¿Tienen televisores chiq?', ''], ['sí', 'Claro.']]).avisos).toBeGreaterThanOrEqual(1);
  });
  it('no agrega mensajes: los mismos que sin la marca', () => {
    const con = charla([['Hola', '¿Qué producto buscas?'], ['¿Tienen televisores chiq?', '']]).mensajes;
    expect(con).toBe(charla([['Hola', '¿Qué producto buscas?'], ['¿Tienen televisores?', '']]).mensajes);
  });
  it('NEGADA: una marca que está en el catálogo vivo nunca es ajena', () => {
    const r = charla([['Hola', '¿Qué producto buscas?'], ['¿Tienen televisores Samsung?', '']]);
    expect(r.salida).not.toContain('Sobre "');
    expect(r.salida).not.toMatch(/pase con recepción/);
  });
  it('NEGADA: sin el dato de marcas, como antes', () => {
    const r = charla([['Hola', '¿Qué producto buscas?'], ['¿Tienen televisores chiq?', '']], sinDatoDeMarcas());
    expect(r.salida).not.toContain('chiq');
    expect(r.salida).not.toMatch(/pase con recepción/);
  });
});

// Cruce con la cantidad recortada (PR 1519, 30/12/2026): lo que no se anota por ser de otra marca tampoco sale como recorte de una pieza que no se pidió.
describe('A2 con la cantidad recortada', () => {
  const conStock = (stock: number) => catalogoOk({}, P.map(([id, nombre, area, bs]) => ({ id, nombre, area, moneda: 'BOB', precio: bs, precioCentavos: bs * 100, stock, disponible: true, activo: true })));
  function pedir(stock: number, pasos: [string, number][]) {
    let n = 0;
    const m = crear({ catalogo: conStock(stock), modeloDice: () => modelo('Con gusto, la anoto.', { lineas: n ? [{ id: 'tv-tcl-55', cantidad: n }] : [] }), telefonosDePrueba: ANA, base: { textoLibreParaTodos: 'true' } });
    hablar(m, ANA, mTexto('Hola'));
    const turnos = pasos.map(([q, c]) => { n = c; return hablar(m, ANA, mTexto(q)); });
    const t = turnos[turnos.length - 1]!;
    return { salida: JSON.stringify(t.mensajes.map((x) => x.payload)), avisos: t.avisos.map((a) => a.cuerpo).join('\n'), carrito: ((((m.sd['casabermejo'] as J)[ANA] as J)['carrito'] ?? []) as { id: string; cantidad: number }[]).map((l) => `${l.id}x${l.cantidad}`) };
  }
  it('control: «quiero 4 TCL de 55» sin existencia suficiente dice el recorte y avisa', () => {
    const r = pedir(1, [['quiero 4 TCL de 55', 4]]);
    expect(r.salida).toContain('de 4');
    expect(r.avisos).toContain('pide 4');
  });
  it('si además nombra la marca de la pieza del pedido, el recorte de esa se sigue diciendo', () => {
    const r = pedir(1, [['quiero la TCL de 55', 1], ['quiero 4 Chiq y 4 TCL de 55', 4]]);
    expect(r.salida).toContain('de 4');
  });
  it.each(['quiero 4 Chiq de 55', 'quiero 4 teles Kolke de 55'])('NEGADA, pedido vacío: «%s» no anota otra pieza ni dice un recorte', (q) => {
    const r = pedir(1, [[q, 4]]);
    expect(r.carrito).toEqual([]);
    expect(r.salida).not.toMatch(/puedo anotar|de 4\./);
    expect(r.avisos).not.toContain('pide 4');
  });
  it.each(['quiero 4 Chiq de 55', 'quiero 4 teles Kolke de 55'])('NEGADA, con la TCL ya en el pedido: «%s» no la recorta ni la sube', (q) => {
    const r = pedir(1, [['quiero la TCL de 55', 1], [q, 4]]);
    expect(r.carrito).toEqual(['tv-tcl-55x1']);
    expect(r.salida).not.toMatch(/puedo anotar|de 4\./);
    expect(r.avisos).not.toContain('pide 4');
  });
});

// COBROS (bloqueante de la segunda revisión): con una marca ajena, la pieza que ya estaba conserva su cantidad y el QR abierto sigue siendo el mismo.
describe('la marca ajena nunca cambia el pedido que ya estaba ni emite otro QR', () => {
  const hayQr = (t: ReturnType<typeof hablar>): boolean => t.mensajes.some((x) => x.tipo === 'image' && /qr/i.test(JSON.stringify(x.payload)));
  function conPedido(stock: number, conQr: boolean) {
    let n = 1;
    const cat5 = catalogoOk({}, P.map(([id, nombre, area, bs]) => ({ id, nombre, area, moneda: 'BOB', precio: bs, precioCentavos: bs * 100, stock, disponible: true, activo: true })));
    const m = crear({ catalogo: cat5, modeloDice: () => modelo('Listo, lo anoto en tu pedido.', { lineas: [{ id: 'tv-tcl-55', cantidad: n }] }), telefonosDePrueba: ANA, base: { textoLibreParaTodos: 'true' } });
    const ficha = (): J => (m.sd['casabermejo'] as J)[ANA] as J;
    hablar(m, ANA, mTexto('Hola'));
    hablar(m, ANA, mTexto('quiero la TCL de 55'));
    if (conQr) {
      hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
      const r = hablar(m, ANA, mTexto('Ana Pérez 4412345 71234567'));
      const boton = /"id":"(pedido:confirmar:[a-z0-9]+)"/.exec(JSON.stringify(r.mensajes.map((x) => x.payload)))?.[1] ?? '';
      expect(hayQr(hablar(m, ANA, mToque(boton, 'Confirmar pedido')))).toBe(true);
      m.dobles['Traer configuración'] = () => panelConQr(3470);
    }
    return { ficha, decir: (q: string, cant: number) => { n = cant; return hablar(m, ANA, mTexto(q)); } };
  }
  const lineas = (f: J): string => ((f['carrito'] ?? []) as J[]).map((l) => `${String(l['id'])}x${String(l['cantidad'])}`).join(',');
  for (const conQr of [false, true]) for (const stock of [1, 2, 10]) {
    it.each(['quiero 4 Chiq', 'quiero 4 Chiq de 55', 'agrega 4 teles Hisense de 55', 'quiero teles, 4 Chiq'])(`existencia ${stock}, ${conQr ? 'con' : 'sin'} QR abierto: «%s»`, (q) => {
      const x = conPedido(stock, conQr);
      const hasta = x.ficha()['qrHastaMs'];
      const t = x.decir(q, 4);
      expect(lineas(x.ficha())).toBe('tv-tcl-55x1');
      expect(hayQr(t)).toBe(false);
      expect(t.mensajes).toHaveLength(1);
      expect(t.llamadas.ingesta.filter((e) => e['evento'] === 'cobro_cancelado' || e['evento'] === 'qr_enviado')).toEqual([]);
      expect(x.ficha()['qrHastaMs']).toBe(hasta);
      expect(JSON.stringify(t.mensajes)).not.toMatch(/puedo anotar|anulado|lo anoto/);
    });
  }
  it('control: «quiero 4 TCL de 55» sí cambia la cantidad', () => {
    const x = conPedido(10, false);
    x.decir('quiero 4 TCL de 55', 4);
    expect(lineas(x.ficha())).toBe('tv-tcl-55x4');
  });
  it('control: «quiero 4 TCL de 55 y 2 Chiq» también', () => {
    const x = conPedido(10, false);
    x.decir('quiero 4 TCL de 55 y 2 Chiq', 4);
    expect(lineas(x.ficha())).toBe('tv-tcl-55x4');
  });
});
