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

describe('los tres casos: el anterior lo contesta otra ejecución', () => {
  it.each([
    ['Busco aire acondicionado de 12000 btu', 'Buenas tardes', 12_000, SALUDA],
    ['??', 'Gracias', 9_000, SALUDA],
    ['El 330, estoy en bermejo', 'Hola, le hablaba por el parlante jbl', 15_000, SALUDA],
  ])('«%s» tras «%s»: no vuelve a presentarse', (q, antes, hace, dice) => {
    const s = segundo(q, dice, [{ texto: antes, hace }]);
    expect(veces(s)).toBe(0);
    expect(s).not.toMatch(/^¡?Hola/);
    expect(s.trim()).not.toBe('');
  });
  it('también si la primera respuesta ya salió (marca de saliente entre los dos)', () => {
    expect(veces(segundo('Busco un parlante', SALUDA, [{ texto: 'Hola', hace: 20_000 }, { texto: '', hace: 8_000, tipo: 'saliente' }]))).toBe(0);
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
  it('si preguntan quién es, se dice', () => {
    expect(segundo('¿eres una persona o un robot?', 'Soy el asistente virtual de Tienda de prueba, una inteligencia artificial.', [{ texto: 'Hola', hace: 9_000 }])).toMatch(/asistente virtual|inteligencia artificial/);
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
