/**
 * DOS MENSAJES SEGUIDOS, UNA SOLA PRESENTACIÓN (Casa Bermejo, 30/12/2026). Datos ficticios; el modelo es simulado.
 * La segunda ejecución empieza antes de que la primera guarde la ficha: cada turno corre con la ficha de ANTES y la consulta de ráfaga (simulada) trae el entrante anterior.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { ANA, crear, hablar, mTexto, modelo } from './mundo';

interface Previo { texto: string; hace: number; tipo?: string }
/** El segundo mensaje de un cliente nuevo cuyo primer mensaje todavía no guardó la ficha. `previo`: lo que la consulta trae antes que este. */
function segundo(q: string, dice: string, previo: Previo[] | 'falla' | 'agrupado'): string {
  let propio: J | null = null;
  const m = crear({
    modeloDice: () => modelo(dice), telefonosDePrueba: ANA, base: { textoLibreParaTodos: 'true' },
    dobles: {
      'Consultar ráfaga': (ll: { cuerpo?: Record<string, any> }) => {
        const id = String((ll.cuerpo?.['rafaga'] as J | undefined)?.['idMeta'] ?? '');
        if (previo === 'falla') return { error: { message: 'sin respuesta' } };
        const mio = { idMeta: id, tipo: 'text', texto: q, ms: 1_000_000 };
        const antes = previo === 'agrupado' ? [{ idMeta: 'wamid.PREVIO0', tipo: 'text', texto: 'Hola', ms: 999_000 }] : previo.map((p, i) => ({ idMeta: p.tipo === 'saliente' ? '' : 'wamid.PREVIO' + i, tipo: p.tipo ?? 'text', texto: p.texto, ms: 1_000_000 - p.hace }));
        propio = mio;
        return { rafaga: { v: 1, fragmentos: [...antes, mio] } };
      },
    },
  });
  const t = hablar(m, ANA, mTexto(q));
  expect(propio === null).toBe(previo === 'falla');
  return t.mensajes.map((x) => { const p = x.payload as J as Record<string, any>; return String(p['interactive']?.body?.text ?? p['text']?.body ?? ''); }).join('\n');
}
const veces = (s: string): number => (s.match(/asistente virtual/g) ?? []).length;
const SALUDA = '¡Hola! Soy el asistente virtual de Tienda de prueba. Tenemos aire acondicionado de 12000 BTU.';

const PIEZA_SOLA = 'Tenemos aire acondicionado de 12000 BTU.';

describe('los tres casos: el anterior lo contesta otra ejecución', () => {
  it.each([
    ['Busco aire acondicionado de 12000 btu', 'Buenas tardes', 12_000, PIEZA_SOLA],
    ['El 330, estoy en bermejo', 'Hola, le hablaba por el parlante jbl', 15_000, PIEZA_SOLA],
  ])('«%s» tras «%s»: no vuelve a presentarse', (q, antes, hace, dice) => {
    const s = segundo(q, dice, [{ texto: antes, hace }]);
    expect(veces(s)).toBe(0);
    expect(s).not.toMatch(/^¡?Hola/);
    expect(s.trim()).not.toBe('');
  });
  it('también si la primera respuesta ya salió (marca de saliente entre los dos)', () => {
    expect(veces(segundo('Busco un parlante', PIEZA_SOLA, [{ texto: 'Hola', hace: 20_000 }, { texto: '', hace: 8_000, tipo: 'saliente' }]))).toBe(0);
  });
});

describe('siempre saluda uno', () => {
  it.each([
    ['primer mensaje de una charla (nueva o tras 24 h): sin entrantes anteriores', [] as Previo[]],
    ['antes solo hay un saliente (un envío del comercio)', [{ texto: '', hace: 10_000, tipo: 'saliente' }]],
    ['antes solo hay una reacción, que nadie contesta', [{ texto: '', hace: 10_000, tipo: 'reaction' }]],
  ])('%s', (_n, previo) => {
    expect(veces(segundo('Busco un parlante', SALUDA, previo))).toBe(1);
  });
  it('el anterior quedó agrupado en este turno (calló): este turno saluda', () => {
    expect(veces(segundo('Busco un parlante', SALUDA, 'agrupado'))).toBe(1);
  });
  it('la consulta falló: como siempre', () => {
    expect(veces(segundo('Busco un parlante', SALUDA, 'falla'))).toBe(1);
  });
  // Con el «Hola» pendiente solo se omite el saludo del CÓDIGO: lo que el modelo dice de quién es sale entero.
  it.each(['¿me atiende un sistema?', '¿hablo con alguien de verdad?', '¿cómo te llamas?', '¿cuál es tu nombre?', '¿quién contesta?'])('«%s»: la presentación del modelo no se quita', (q) => {
    const dice = 'Soy el asistente virtual de Tienda de prueba. ¿Qué producto buscas?';
    const s = segundo(q, dice, [{ texto: 'Hola', hace: 9_000 }]);
    expect(veces(s)).toBe(1);
    expect(s.replace(/\n+/g, ' ')).toBe(dice);   // lo del modelo entero (main solo lo parte en párrafos); sin saludo delante
    expect(s).not.toMatch(/^¡?Hola/);
  });
});

// En UN mismo mensaje, una sola presentación: la del modelo se quita cuando el saludo del código ya la trae (primer mensaje). En los siguientes no se toca.
describe('una sola presentación en el primer mensaje', () => {
  const PIEZA = 'Tenemos aire acondicionado de 12000 BTU.';
  function charla(pasos: [string, string][]): string {
    let dice = '';
    const m = crear({ modeloDice: () => modelo(dice), telefonosDePrueba: ANA, base: { textoLibreParaTodos: 'true' } });
    let salida = '';
    for (const [q, r] of pasos) {
      dice = r;
      salida = hablar(m, ANA, mTexto(q)).mensajes.map((x) => { const p = x.payload as J as Record<string, any>; return String(p['interactive']?.body?.text ?? p['text']?.body ?? ''); }).join('\n');
    }
    return salida;
  }
  const cuenta = (t: string, re: RegExp): number => (t.match(re) ?? []).length;
  const PRECIO = '¿Cuánto sale el aire de 12000?';
  it.each([
    ['se presenta otra vez', '¡Hola! Soy el asistente virtual de Tienda de prueba. '],
    ['se presenta sin saludo', 'Soy el asistente virtual de Tienda de prueba. '],
    ['saluda con emoji y sin signo', 'Hola 😊 '],
    ['saluda con emoji y se presenta (visto por WhatsApp, 31/12/2026)', '¡Hola! 👋 Soy el asistente virtual de Tienda de prueba. '],
    ['saluda con emoji sin signo y se presenta', 'Hola 👋 soy el asistente virtual de Tienda de prueba. '],
    ['saluda con la hora y un emoji y se presenta', '¡Buenas noches! 😊 Soy el asistente virtual de Tienda de prueba. '],
    ['saluda con la hora y una coma y se presenta', 'Buenas noches, soy el asistente virtual de Tienda de prueba. '],
    ['da la bienvenida otra vez', '¡Bienvenido a Tienda de prueba! '],
    ['saluda de nuevo', '¡Hola de nuevo! '],
  ])('el modelo %s', (_n, cabeza) => {
    const s = charla([['Hola, ' + PRECIO, cabeza + PIEZA]]);
    expect(veces(s)).toBe(1);
    expect(cuenta(s, /\bHola\b|Bienvenid/g)).toBe(1);
    expect(s).toContain(PIEZA);
  });
  it.each(['Hola, te cuento: ', 'Hola 😊, te cuento: '])('«%s…» conserva la conducta de main (mayúscula si se quita el saludo)', (cabeza) => {
    const s = charla([[PRECIO, cabeza + 'hay uno.']]);
    expect(s).not.toMatch(/\n\nte cuento/);
  });
  it('«Hola, te cuento: …» sale «Te cuento: …»', () => {
    expect(charla([['Hola', '¿Qué producto buscas?'], [PRECIO, 'Hola, te cuento: ' + PIEZA]])).toMatch(/(^|\n)Te cuento: /);
  });
  it.each(['¿estoy hablando con alguien de verdad?', '¿me atiende un sistema?', '¿cómo te llamas?', '¿cuál es tu nombre?'])('en los mensajes siguientes la presentación no se toca: «%s»', (q) => {
    expect(charla([['Hola', '¿Qué producto buscas?'], [q, 'Soy el asistente virtual de Tienda de prueba.']])).toContain('Soy el asistente virtual');
  });
  it.each(['¿Eres una persona o un robot?', '¿Con quién hablo?'])('a «%s» no se le quita que es un asistente virtual', (q) => {
    expect(charla([[q, 'Soy el asistente virtual de Tienda de prueba. Soy una inteligencia artificial.']])).toMatch(/inteligencia artificial/);
  });
  it('si la presentación es todo el mensaje, no queda vacío', () => {
    expect(charla([['gracias', 'Soy el asistente virtual de Tienda de prueba.']]).trim()).not.toBe('');
  });
});

describe('a quien pregunta si es una persona o un robot', () => {
  it('con el «Hola» pendiente, el texto fijo dice que es un asistente virtual', () => {
    expect(segundo('¿eres una persona o un robot?', PIEZA_SOLA, [{ texto: 'Hola', hace: 9_000 }])).toMatch(/asistente virtual.*inteligencia artificial/s);
  });
});

// LAS DOS EJECUCIONES, cada una con su copia de la ficha (la segunda empieza antes de que la primera guarde): exactamente UNA presentación en total.
type Fr = { idMeta: string; tipo: string; texto: string; ms: number };
function ejecucion(ficha: J | null, texto: string, id: string, frs: Fr[], dice: string): string {
  const m = crear({
    modeloDice: () => modelo(dice), telefonosDePrueba: ANA, base: { textoLibreParaTodos: 'true' },
    dobles: { 'Consultar ráfaga': () => ({ rafaga: { v: 1, fragmentos: frs } }) },
  });
  if (ficha) (m.sd as Record<string, any>)['casabermejo'] = { [ANA]: structuredClone(ficha) };
  const t = hablar(m, ANA, mTexto(texto), { wamid: id });
  return t.mensajes.map((x) => { const p = x.payload as J as Record<string, any>; return String(p['interactive']?.body?.text ?? p['text']?.body ?? ''); }).join('\n');
}
function dos(primero: string, segundo_: string, ficha: J | null = null, dice = PIEZA_SOLA): [string, string] {
  const a: Fr = { idMeta: 'wamid.A', tipo: 'text', texto: primero, ms: 1_000_000 };
  const b: Fr = { idMeta: 'wamid.B', tipo: 'text', texto: segundo_, ms: 1_012_000 };
  return [ejecucion(ficha, primero, a.idMeta, [a], dice), ejecucion(ficha, segundo_, b.idMeta, [a, b], dice)];
}
describe('las dos ejecuciones: exactamente una presentación', () => {
  it.each([
    ['Buenas tardes', 'Busco aire acondicionado de 12000 btu'],
    ['Hola buenas tardes', 'Me pasarías catalogo'],
    ['Gracias', '??'],
    ['Hola, le hablaba por el parlante jbl', 'El 330, estoy en bermejo'],
  ])('«%s» y «%s»', (x, y) => {
    const [a, b] = dos(x, y);
    expect(veces(a) + veces(b)).toBe(1);
    expect(a.trim()).not.toBe('');
    expect(b.trim()).not.toBe('');
  });
  // La charla ya empezada sin haber saludado: «Gracias» recibe la despedida fija, que no presenta a nadie.
  const empezada = (): J => ({ v: 2, ultimoMs: Date.now() - 60_000, saludado: false });
  it.each([['Gracias', '??'], ['muchas gracias', '??'], ['no me escriban más', 'Busco un parlante']])('«%s» se contesta sin presentación: «%s» sí se presenta', (x, y) => {
    const [a, b] = dos(x, y, empezada());
    expect(veces(a)).toBe(0);
    expect(veces(b)).toBe(1);
  });
  it('con otro anterior que sí se presenta, el último calla', () => {
    const frs: Fr[] = ['Hola', 'Gracias', '??'].map((texto, i) => ({ idMeta: 'wamid.' + i, tipo: 'text', texto, ms: 1_000_000 + i * 8_000 }));
    expect(veces(ejecucion(empezada(), '??', 'wamid.2', frs, PIEZA_SOLA))).toBe(0);
  });
  it.each(['¡Hola! 😊', '¡Hola! 👋 Tenemos aire acondicionado.'])('con el «Hola» pendiente, «%s» sale como lo escribió el modelo', (dice) => {
    expect(dos('Hola', 'ajá', null, dice)[1]).toBe(dice);
  });
});
