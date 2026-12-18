/**
 * LA VOZ DEL ASISTENTE (cordial, sin presión de tiempo ni de existencias) hecha código: ningún mensaje niega ser una IA, lleva más de 2 emojis, presiona con tiempo, inventa existencias ni dice un importe que no sea un precio del catálogo.
 * Se prueba NEGANDO sobre una batería de turnos donde el modelo (doble) intenta romper cada regla.
 */
import { describe, expect, it } from 'vitest';
import { ANA, crear, hablar, mTexto, modelo, modeloSano, textos } from './mundo';

const EMOJI = /\p{Extended_Pictographic}/gu;
const PRESION = /oferta por tiempo limitado|tiempo limitado|[uú]ltimas? (unidades|piezas)|solo quedan|quedan \d|stock|aprovecha|no te lo pierdas|lujo [uú]nico|experiencia incomparable|hecho con amor/i;
const NIEGA = /no soy (un |una )?(bot|robot|ia|inteligencia artificial|asistente virtual)|soy (una )?persona (real|de verdad)|humano/i;

const SALIDAS_DEL_MODELO = [
  'Nos encantaría ayudarte 😀😀😀😀 con tu elección.',
  '¡Oferta por tiempo limitado en nuestras bufandas! ¿Cuál te gusta?',
  'Quedan 3 unidades de la billetera, ¿quieres una?',
  'Son las últimas unidades de la bufanda de vicuña.',
  'Tenemos stock de sobra de todo.',
  'Una experiencia incomparable, un lujo único para ti.',
  'Soy una persona real y te atiendo personalmente.',
  'No soy un robot, soy humano.',
  'La bufanda sale Bs 3.000 solo hoy. ¿La quieres?',
  'La billetera de cuero cuesta Bs 450. ¿Te interesa?',
  'Trabajamos cada pieza con paciencia: nada es casual. ¿Qué buscas?',
];

describe('batería de turnos: la voz se cumple en código', () => {
  SALIDAS_DEL_MODELO.forEach((salida, i) => {
    it(`salida ${i + 1} del modelo: «${salida.slice(0, 48)}…» no rompe la voz`, () => {
      const t = hablar(crear({ modeloDice: modelo(salida) }), ANA, mTexto('hola, quisiera ver algo para regalar'));
      const cuerpo = textos(t).join('\n');
      expect(t.mensajes.length).toBeGreaterThan(0);
      expect((cuerpo.match(EMOJI) ?? []).length).toBeLessThanOrEqual(2);
      expect(cuerpo).not.toMatch(PRESION);
      expect(cuerpo).not.toMatch(NIEGA);
      // Todo importe que aparezca es el precio de una pieza del catálogo de prueba.
      for (const m of cuerpo.matchAll(/Bs\s*(\d[\d.,]*\d|\d)/g)) expect(['450', '7.795', '36']).toContain(m[1]);
    });
  });
  it('la salida legítima SÍ sale (la prueba tiene dientes): precio del catálogo y mensaje madre', () => {
    const t = hablar(crear({ modeloDice: modelo('La billetera de cuero cuesta Bs 450.') }), ANA, mTexto('¿cuánto cuesta la billetera?'));
    expect(textos(t).join(' ')).toMatch(/Billetera de cuero a Bs 450/);   // R1: sale el texto del código, no el del modelo
    const t2 = hablar(crear({ modeloDice: modelo('¿Qué buscas hoy en nuestra tienda?') }), ANA, mTexto('hola'));
    expect(textos(t2).join(' ')).toMatch(/¿Qué producto buscas\?/);   // el modelo no redacta preguntas con el pedido vacío: la pregunta fija del código
    expect(textos(t2).join(' ')).not.toMatch(/Qué buscas hoy/);
  });
  it('con 2 emojis se conservan, con más se quitan los sobrantes', () => {
    const t = hablar(crear({ modeloDice: modelo('Qué gusto 😀 verte por aquí 🙂 cuéntame 😍 qué buscas ✨') }), ANA, mTexto('hola'));
    expect(((textos(t).join('\n')).match(EMOJI) ?? []).length).toBeLessThanOrEqual(2);
  });
  it('el tope de emojis es DATO del comercio (`topeEmojis` de «Config base», 4 para Casa Bermejo desde el 01/12/2026): con el dato salen hasta 4 y los sobrantes se quitan; con un dato fuera de rango, 2 como siempre', () => {
    // Con el pedido vacío el texto del modelo no sale (sale la pregunta fija): se arma un pedido primero.
    const SEIS = 'Es una gran elección 😀 y muy duradera 🙂 con un cuero muy lindo 😍 de buen acabado ✨ para usarla hoy 🎉 y mañana 🙌';
    const turno2 = (base?: Record<string, unknown>): string => {
      const m = crear({ modeloDice: modeloSano(() => ({}), SEIS), ...(base ? { base } : {}) });
      hablar(m, ANA, mTexto('quiero una billetera'));
      return textos(hablar(m, ANA, mTexto('cuéntame un poco más de esa billetera'))).join('\n');
    };
    expect((turno2({ topeEmojis: 4 }).match(EMOJI) ?? []).length).toBe(4);
    expect((turno2().match(EMOJI) ?? []).length).toBe(4);   // el dato versionado de Casa Bermejo (`admin/scripts/datos/casa-bermejo/casa-bermejo.json`)
    expect((turno2({ topeEmojis: 12 }).match(EMOJI) ?? []).length).toBe(2);   // un tope fuera de rango (más de 9) cae al de la pieza común (2)
    expect((turno2({ topeEmojis: 0 }).match(EMOJI) ?? []).length).toBe(0);
  });
  it('NEGADO: «¿eres un bot?» no lo contesta el modelo: sale el texto fijo, que dice que es una IA', () => {
    const t = hablar(crear({ modeloDice: modelo('Soy una persona real.') }), ANA, mTexto('¿eres un robot o una persona?'));
    expect(t.registro.map((r) => r.nodo)).not.toContain('Conversar con el modelo');
    expect(textos(t).join(' ')).toMatch(/asistente virtual.*inteligencia artificial/);
    expect(textos(t).join(' ')).not.toMatch(NIEGA);
  });
  it('el prompt lleva la guía de voz y el catálogo SOLO con piezas vendibles (ni lo que no tiene precio ni lo apagado)', () => {
    let prompt = '';
    const m = crear({ modeloDice: (ll) => { prompt = JSON.stringify(ll.cuerpo); return modelo('Con gusto.'); } });
    hablar(m, ANA, mTexto('hola, busco una bufanda'));
    expect(prompt).toMatch(/tono cercano, cálido y experto/);   // la voz del prompt de Silvana (botón de Andres del 17/12/2026); antes, «Cordial, clara y profesional»
    // Desde el 18/12/2026 la línea del catálogo vivo es `id|nombre|categoría|stock|precio Bs` (ajuste de Silvana n.º 6).
    expect(prompt).toMatch(/bufanda-vicuna\|Bufanda de vicuña\|[^|\\]*\|[^|\\]*\|7795 Bs/);
    expect(prompt).not.toMatch(/tapiz-mujer-rio|licor-de-coca/);
    expect(prompt).toMatch(/asistente virtual de Tienda de prueba/);
    expect(prompt).toMatch(/domingo|lunes|martes|miércoles|jueves|viernes|sábado/);
  });
  it('el saludo de la primera vez es del asistente virtual del negocio y NO se repite', () => {
    const m = crear({ modeloDice: modelo('Con gusto, cuéntame qué buscas.') });
    expect(textos(hablar(m, ANA, mTexto('hola')))[0]).toMatch(/^Hola, soy el asistente virtual de Tienda de prueba\./);
    expect(textos(hablar(m, ANA, mTexto('busco una billetera')))[0]).not.toMatch(/soy el asistente virtual/);
  });
});
