/**
 * MARCA AJENA Y SALUDO DOBLE (Casa Bermejo, 30/12/2026). Datos ficticios; el modelo es simulado.
 *  A. Nunca se anota una pieza cuando el mensaje nombra algo que esa pieza no es. La marca ajena se nombra («Sobre "chiq", esto es lo que ofrecemos:») y se ofrece recepción como pregunta.
 *  B. Una sola presentación y un solo saludo. La respuesta a «¿eres una persona o un robot?» no se toca.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';
import type { J } from '../../lib/flujo';
import muestra from './muestra-marca-o-modelo.json';
import { ANA, PRODUCCION, catalogoOk, crear, hablar, mTexto, modelo } from './mundo';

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
/** Lo mismo que se midió contra main: el modelo simulado propone SIEMPRE la TCL de 55 y se mira si entra al pedido. */
function anota(q: string): boolean {
  let dice = '¿Qué producto buscas?';
  const m = crear({ catalogo: cat(), modeloDice: () => modelo(dice, { lineas: [{ id: 'tv-tcl-55', cantidad: 1 }] }), telefonosDePrueba: ANA, base: { textoLibreParaTodos: 'true' } });
  hablar(m, ANA, mTexto('Hola'));
  dice = 'Con gusto, la anoto.';
  hablar(m, ANA, mTexto(q));
  return ((((m.sd['casabermejo'] as J | undefined)?.[ANA] as J | undefined)?.['carrito'] ?? []) as { id: string }[]).some((l) => l.id === 'tv-tcl-55');
}
const veces = (t: string, re: RegExp): number => (t.match(re) ?? []).length;
const sinDatoDeMarcas = (): Record<string, unknown> => {
  const c = (PRODUCCION.nodes.find((n) => n.name === 'Config base')!.parameters as J)['assignments'] as J;
  const a = (c['assignments'] as J[]).find((x) => x['name'] === 'catalogoExterno')!;
  const dato = typeof a['value'] === 'string' ? JSON.parse(a['value'] as string) as J : structuredClone(a['value'] as J);
  delete dato['marcasAjenas'];
  return { catalogoExterno: typeof a['value'] === 'string' ? JSON.stringify(dato) : dato };
};

describe('A2. no se anota una pieza cuando el mensaje nombra algo que esa pieza no es', () => {
  it.each(['Busco una tele Chiq de 55', 'Quiero una tele Chiq de 55', 'Quiero la LG de 55', 'Quiero la tele Zentek de 55'])('NEGADA: «%s» (marca, esté o no en la lista del comercio)', (q) => {
    expect(charla([['Hola', LISTA], [q, LISTA]]).carrito).toEqual([]);
  });
  it.each(['Quiero la de 55', 'La TCL de 55 la llevo', 'Quiero la TCL de 55', 'Quiero una tele grande de 55 por favor', 'Quiero la tele de 55 para mi mamá', 'Quiero la tele de 55, gracias amigo'])('afirmada: «%s» se anota como siempre', (q) => {
    expect(charla([['Hola', LISTA], [q, LISTA]]).carrito.map((l) => l.id)).toEqual(['tv-tcl-55']);
  });

  const cz = cargarFuente<Record<string, (d: J) => Record<string, (...a: unknown[]) => unknown>>>(['Flujos/src/modulos/productos/palabra-tolerante.js', 'Flujos/src/modulos/productos/coincidencias.js'], ['czCrear'])['czCrear']!({
    norm: ((x: string) => String(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ]+/g, ' ').trim()) as never, frase: (() => '') as never, monto: (() => '') as never,
    sinonimos: (() => ({ tele: 'televisor', tv: 'televisor' })) as never, vocabulario: (() => ['Cochabamba']) as never,
  } as never);
  const piezas = P.map(([id, nombre, area]) => ({ id, nombre, area }));
  const cubre = (q: string, id = 'tv-tcl-55', otras: string[] = []): boolean => cz['cubre']!(q, piezas, id, otras) as boolean;
  it.each(['quiero la de 55', 'la TCL de 55', 'quiero una tele grande de 55 por favor', 'me interesa, se puede pagar con qr?', 'anótame la TCL con envío a Cochabamba', 'quiero el televisor de 55 pulgadas sin instalación', 'la tele tcl y un llavero de regalo', 'quisiera reservar la de 55 para mañana', 'soy ana, quiero la tele', '¿es seguro? quiero la tele', 'me interesa la tele, ¿envían a Cochabamba?'])('cubre: «%s»', (q) => {
    expect(cubre(q)).toBe(true);
  });
  it.each(['la Chiq de 55', 'la Samsung de 55', 'la LG de 55', 'tele Zentek', 'quiero la de 55 Chiq', 'quiero la Zentek', 'quiero la tele marca Kolke', 'quiero la heladera TCL'])('NEGADA, no cubre: «%s»', (q) => {
    expect(cubre(q)).toBe(false);
  });
  it.each(['la TCL de 55, porque la mía se quemó', 'quiero la tele smart', 'quiero la tele ultra hd', 'quiero la tele inverter', 'quiero la tele para ver el mundial', 'quiero la tele. estoy en el centro', 'quiero la tele, ¿tiene netflix?'])('lo que no es marca ni modelo no frena: «%s»', (q) => {
    expect(cubre(q)).toBe(true);
  });
  // La muestra escrita antes de cambiar la regla (30/12/2026), aquí sin la lista de marcas del comercio: ninguna marca o modelo que no está se da por la pieza.
  it.each(muestra.ajenas)('NEGADA (muestra, sin lista de marcas): «%s»', (q) => {
    expect(cubre(q)).toBe(false);
  });
  it.each(['quiero la tele que es Zentek', 'quiero la tele que sea Kolke', 'quiero la que dice Aiwa', 'quiero la tele para mi sala de marca Riviera'])('NEGADA, la marca tras «que es» o «de marca» también frena: «%s»', (q) => {
    expect(cubre(q)).toBe(false);
  });
  it.each(['quiero la tele que es grande', 'quiero la tele que es TCL', 'quiero la que dice google tv', 'ya pues, la de 55 nomás', 'necesito la tele de 55 urgente', 'quiero la tele plana de 55'])('no frena: «%s»', (q) => {
    expect(cubre(q)).toBe(true);
  });
  it('lo que es de OTRA línea del mismo pedido no frena; lo de ninguna sí', () => {
    expect(cubre('quiero la TCL y el parlante JBL', 'tv-tcl-55', ['flip-7'])).toBe(true);
    expect(cubre('quiero la TCL y el parlante Chiq', 'tv-tcl-55', ['flip-7'])).toBe(false);
  });
  it('un color frena solo si la pieza dice otro en su nombre', () => {
    expect(cubre('quiero la tele tcl negra')).toBe(true);
    expect(cubre('quiero el flip 7 negro', 'flip-7')).toBe(false);
    expect(cubre('quiero el flip 7 rojo', 'flip-7')).toBe(true);
  });
});

describe('A2. la muestra escrita antes de cambiar la regla, de punta a punta', () => {
  it('son 45 frases normales (31 que main anota) y 22 con marca o modelo que no está', () => {
    expect([muestra.normales.length, muestra.normalesQueMainAnota.length, muestra.ajenas.length]).toEqual([45, 31, 22]);
  });
  it.each(muestra.normalesQueMainAnota)('como en main, se anota: «%s»', (q) => {
    expect(anota(q)).toBe(true);
  });
  it.each(muestra.ajenas)('NEGADA, no se anota: «%s»', (q) => {
    expect(anota(q)).toBe(false);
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

describe('B. una sola presentación y un solo saludo', () => {
  const PIEZA = 'Tenemos el Televisor Samsung 32" Smart a 1.870 Bs.';
  const PRECIO = '¿Cuánto sale la tele Samsung?';
  it.each([
    ['se presenta otra vez', '¡Hola! Soy el asistente virtual de Tienda de prueba. '],
    ['se presenta sin saludo', 'Soy el asistente virtual de Tienda de prueba. '],
    ['saluda con emoji y sin signo', 'Hola 😊 '],
    ['da la bienvenida otra vez', '¡Bienvenido a Tienda de prueba! '],
    ['saluda de nuevo', '¡Hola de nuevo! '],
  ])('primer mensaje: el modelo %s', (_n, cabeza) => {
    const s = charla([['Hola, ' + PRECIO, cabeza + PIEZA]]).salida;
    expect(veces(s, /asistente virtual/g)).toBe(1);
    expect(veces(s, /\bHola\b|Bienvenid/g)).toBe(1);
    expect(s).toContain('Samsung 32');
  });
  it('mitad de la conversación: no vuelve a presentarse', () => {
    const s = charla([['Hola', '¿Qué producto buscas?'], [PRECIO, 'Soy el asistente virtual de Tienda de prueba. ' + PIEZA]]).salida;
    expect(veces(s, /asistente virtual/g)).toBe(0);
    expect(s).toContain('Samsung 32');
  });
  it('si el cliente vuelve a saludar, el «¡Hola!» se conserva (20/12) y la presentación no se repite', () => {
    const s = charla([['Hola', '¿Qué producto buscas?'], ['Hola, ' + PRECIO, '¡Hola! Soy el asistente virtual de Tienda de prueba. ' + PIEZA]]).salida;
    expect(s).toMatch(/¡Hola!/);
    expect(veces(s, /asistente virtual/g)).toBe(0);
  });
  it.each(['¿Eres una persona o un robot?', '¿Con quién hablo?'])('NEGADA: a «%s» la respuesta del modelo no se toca', (q) => {
    const s = charla([['Hola', '¿Qué producto buscas?'], [q, 'Soy el asistente virtual de Tienda de prueba. Soy una inteligencia artificial.']]).salida;
    expect(s).toMatch(/asistente virtual|inteligencia artificial/);
  });
  it('NEGADA: si la presentación es todo el mensaje, no queda vacío', () => {
    expect(charla([['Hola', '¿Qué producto buscas?'], ['gracias', 'Soy el asistente virtual de Tienda de prueba.']]).salida.trim()).not.toBe('');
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
  it.each(['quiero 4 Chiq de 55', 'quiero 4 teles Zentek de 55'])('NEGADA, pedido vacío: «%s» no anota otra pieza ni dice un recorte', (q) => {
    const r = pedir(1, [[q, 4]]);
    expect(r.carrito).toEqual([]);
    expect(r.salida).not.toMatch(/puedo anotar|de 4\./);
    expect(r.avisos).not.toContain('pide 4');
  });
  it.each(['quiero 4 Chiq de 55', 'quiero 4 teles Zentek de 55'])('NEGADA, con la TCL ya en el pedido: «%s» no la recorta ni la sube', (q) => {
    const r = pedir(1, [['quiero la TCL de 55', 1], [q, 4]]);
    expect(r.carrito).toEqual(['tv-tcl-55x1']);
    expect(r.salida).not.toMatch(/puedo anotar|de 4\./);
    expect(r.avisos).not.toContain('pide 4');
  });
});
