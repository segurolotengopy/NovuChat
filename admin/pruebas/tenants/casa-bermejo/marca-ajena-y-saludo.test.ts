/**
 * MARCA AJENA Y SALUDO DOBLE (Casa Bermejo, 30/12/2026). Datos ficticios; el modelo es simulado.
 *  A. Nunca se anota una pieza cuando el mensaje nombra algo que esa pieza no es. La marca ajena se nombra («Sobre "chiq", esto es lo que ofrecemos:») y se ofrece recepción como pregunta.
 *  B. En el primer mensaje, una sola presentación y un solo saludo; en los siguientes, la presentación no se toca. La respuesta a «¿eres una persona o un robot?» no se toca.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';
import type { J } from '../../lib/flujo';
import esperado from './muestras-marca-esperado.json';
import { CASOS } from './muestras-marca';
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

describe('A2. solo frenan una marca de la lista que no se vende o un código de modelo que no está', () => {
  it.each(['Busco una tele Chiq de 55', 'Quiero una tele Chiq de 55', 'Quiero la LG de 55', 'quiero la tele QN90 de 55', 'quiero el t7k de 55'])('NEGADA: «%s»', (q) => {
    expect(charla([['Hola', LISTA], [q, LISTA]]).carrito).toEqual([]);
  });
  it.each(['Quiero la de 55', 'La TCL de 55 la llevo', 'Quiero la TCL de 55', 'Quiero una tele grande de 55 por favor', 'quiero la tele de 55 nomás, urgente'])('afirmada: «%s» se anota como siempre', (q) => {
    expect(charla([['Hola', LISTA], [q, LISTA]]).carrito.map((l) => l.id)).toEqual(['tv-tcl-55']);
  });

  const cz = cargarFuente<Record<string, (d: J) => Record<string, (...a: unknown[]) => unknown>>>(['Flujos/src/modulos/productos/palabra-tolerante.js', 'Flujos/src/modulos/productos/coincidencias.js'], ['czCrear'])['czCrear']!({
    norm: ((x: string) => String(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ]+/g, ' ').trim()) as never, frase: (() => '') as never, monto: (() => '') as never,
    marcas: (() => ['chiq', 'carrier', 'samsung', 'candy', 'philips', 'gafa']) as never,
  } as never);
  const piezas = P.map(([id, nombre, area]) => ({ id, nombre, area }));
  const ajenas = (q: string): string[] => cz['ajenasA']!(q, piezas) as string[];
  it.each([['la Chiq de 55', 'chiq'], ['quiero la tele que es carier', 'carrier'], ['un philps de 32', 'philips'], ['quiero el QN90', 'qn90'], ['la c7k', 'c7k']])('frena «%s»', (q, m) => {
    expect(ajenas(q)).toEqual([m]);
  });
  it.each(['la de 55pulg', 'un aire de 24000btu', 'el 2x1', 'la de 9kg', 'quiero la 4k', 'a 220v', 'de 130l', 'quiero x2', 'full hd 1080p', 'el flip7', 'la tcl55', 'para la uv12', 'quiero la samsung de 32', 'quiero la zentek de 55', 'quiero la boombox negra azul marino al contado', 'un candi por favor', 'la gafas'])('no frena «%s»', (q) => {
    expect(ajenas(q)).toEqual([]);
  });
});

describe('A2. las muestras de marca o modelo, de punta a punta (la propia y la de la revisión independiente)', () => {
  const clave = (c: { grupo: string; frase: string }): string => c.grupo + '|' + c.frase;
  const enMain = esperado.normalesEnMain as Record<string, string>;
  it('control: las muestras están enteras', () => {
    expect(CASOS.length).toBe(45 + 22 + 80 + 35);
    expect(Object.keys(enMain).length).toBeGreaterThan(100);
  });
  it.each(CASOS.filter((c) => clave(c) in enMain))('como en main: «$frase»', (c) => {
    expect(c.correr()).toBe(enMain[clave(c)]);
  });
  it.each(CASOS.filter((c) => c.grupo.endsWith('ajena') && !(clave(c) in esperado.comoEnMain)))('NEGADA, no se anota: «$frase»', (c) => {
    expect(c.correr()).toBe('');
  });
  it('pedido mixto: se conserva la pieza legítima y la de la marca ajena no entra', () => {
    expect(CASOS.find((c) => c.frase === 'quiero un tcl de 55 y un aire Carrier de 18000')!.correr()).toBe('tcl-55:1');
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
  it.each(['¿estoy hablando con alguien de verdad?', '¿me atiende un sistema?', '¿cómo te llamas?', '¿cuál es tu nombre?', PRECIO])('en los mensajes siguientes la presentación no se toca nunca: «%s»', (q) => {
    const s = charla([['Hola', '¿Qué producto buscas?'], [q, 'Soy el asistente virtual de Tienda de prueba. ' + PIEZA]]).salida;
    expect(veces(s, /Soy el asistente virtual/g)).toBe(1);
  });
  it('si el cliente vuelve a saludar, el «¡Hola!» se conserva (20/12)', () => {
    expect(charla([['Hola', '¿Qué producto buscas?'], ['Hola, ' + PRECIO, '¡Hola! ' + PIEZA]]).salida).toMatch(/¡Hola!/);
  });
  it.each(['¿estoy hablando con alguien de verdad?', '¿me atiende un sistema?', '¿cómo te llamas?', '¿cuál es tu nombre?'])('aunque sea la conversación recién empezada con un saludo previo, «%s» conserva la presentación', (q) => {
    const s = charla([['Hola', '¿Qué producto buscas?'], ['gracias', 'De nada.'], [q, 'Soy el asistente virtual de Tienda de prueba.']]).salida;
    expect(s).toContain('asistente virtual');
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
