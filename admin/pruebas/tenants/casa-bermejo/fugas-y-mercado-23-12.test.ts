/**
 * Auditoría de la comercial (23/12/2026), punto 3: fuga del prompt y autocorrecciones en voz alta, prompt por mercado y «otra moneda». Además, ninguna promesa de llamada ni de plazo sale en el texto
 * (política «solo se ofrece lo que se cumple»). Mensajes por conversación al cliente: 0 agregados, 0 quitados. Teléfonos ficticios.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { LlamadaDoble } from '../../lib/n8n-de-mentira';
import { ANA, ARGENTINO, CATALOGO, catalogoOk, crear, hablar, mTexto, modelo, textos, type Opciones } from './mundo';

const PIEZA_AR = { ...CATALOGO[1]!, moneda: 'ARS', precio: 595000, precioCentavos: 59500000, stock: 10, disponible: true };
const libre = (texto: string, extra: Opciones = {}) => crear({ base: { textoLibreParaTodos: 'true' }, modeloDice: (() => modelo(texto, { lineas: [] })) as Opciones['modeloDice'], ...extra });
const argentino = (texto: string) => libre(texto, { catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never) });
const dicho = (t: ReturnType<typeof hablar>): string => textos(t).join('\n');

describe('el prompt de cada mercado no trae la moneda del otro', () => {
  const sistema = (tel: string, opciones: Opciones): string => {
    let visto = '';
    const m = crear({ base: { textoLibreParaTodos: 'true' }, modeloDice: ((ll: LlamadaDoble) => { visto = JSON.stringify(ll.cuerpo); return modelo('Con gusto.', { lineas: [] }); }) as Opciones['modeloDice'], ...opciones });
    hablar(m, tel, mTexto('¿qué me recomiendas para mi casa?'));
    expect(visto).not.toBe('');
    return visto;
  };
  it('+54: sin «Bs» ni «Bolivianos», y sin marcas de mercado', () => {
    const p = sistema(ARGENTINO, { catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never) });
    expect(p).not.toMatch(/\bBs\b|bolivianos/i);
    expect(p).not.toMatch(/\[\[(AR|BO)\]\]/);
    expect(p).toContain('toda Bolivia y a toda Argentina');
  });
  it('+591: sin «ARS» ni el detalle de envío de Argentina', () => {
    const p = sistema(ANA, {});
    expect(p).not.toMatch(/\bARS\b|\+54|Andreani/);
    expect(p).not.toMatch(/\[\[(AR|BO)\]\]/);
    expect(p).toContain('toda Bolivia y a toda Argentina');
  });
});

/**
 * Batería con Haiku real (24/12/2026, CB-20 y CB-21): el prompt pedía «pago total confirmado» con otra redacción, Haiku la partía («el total confirmado en pesos… antes del despacho») y la red de pago
 * afirmado tiraba la respuesta entera. La frase que el prompt dicta en cada mercado tiene que pasar por esa red tal cual.
 */
describe('la frase de pago que dicta el prompt llega entera al cliente', () => {
  const lineas = (JSON.parse(readFileSync(new URL('../../../scripts/datos/casa-bermejo/config-base.json', import.meta.url), 'utf8')) as { promptVoz: string[] }).promptVoz;
  const frase = (marca: string): string => /«([^»]+)»/.exec(lineas.find((l) => l.startsWith(`[[${marca}]]    «`) && l.includes('contra entrega')) ?? '')?.[1] ?? '';
  const pase = ' Te paso con nuestro equipo de recepción para evaluar tu caso.', ofrece = ' Si quieres, te paso con nuestro equipo de recepción para evaluar tu caso.';
  it('+591 «¿puedo pagar al recibirlo?»', () => {
    expect(frase('BO')).toContain('únicamente con pago total confirmado antes del despacho');
    const t = hablar(libre(frase('BO') + pase), ANA, mTexto('¿puedo pagar el producto al recibirlo?'));
    expect(dicho(t)).toContain(frase('BO'));
    expect(t.avisos).toHaveLength(1);
  });
  it('+54 «¿reciben tarjeta o cuotas?»', () => {
    expect(frase('AR')).toContain('únicamente con pago total confirmado antes del despacho');
    const t = hablar(argentino(frase('AR') + pase), ARGENTINO, mTexto('¿reciben tarjeta o cuotas?'));
    expect(dicho(t)).toContain(frase('AR'));
    expect(t.avisos).toHaveLength(1);
  });
  it('NEGADA: con «Si quieres, te paso…» la frase llega entera, sin pase ni aviso (botón de Andres, 28/12/2026)', () => {
    const bo = hablar(libre(frase('BO') + ofrece), ANA, mTexto('¿puedo pagar el producto al recibirlo?')), ar = hablar(argentino(frase('AR') + ofrece), ARGENTINO, mTexto('¿reciben tarjeta o cuotas?'));
    for (const [t, f] of [[bo, 'BO'], [ar, 'AR']] as const) { expect(dicho(t)).toContain(frase(f)); expect(dicho(t)).toContain(ofrece.trim()); }
    expect([bo.avisos.length, ar.avisos.length]).toEqual([0, 0]);
  });
  it.each([
    'Por este chat trabajamos con pago por QR en bolivianos (Bs), y el pago tiene que estar confirmado antes del despacho.',
    'Por el chat trabajamos con pago total confirmado por QR en bolivianos (Bs) antes del despacho.',
  ])('control +591, texto literal de Haiku: «%s» cae en la red de pago afirmado', (partida) => {
    expect(dicho(hablar(libre(partida + pase), ANA, mTexto('¿puedo pagar el producto al recibirlo?')))).not.toContain('antes del despacho');
  });
  it.each([
    'Por este chat trabajamos con pago total confirmado en pesos argentinos (ARS) antes del despacho.',
    'Por este chat trabajamos con pago en pesos argentinos (ARS), con el total confirmado antes del despacho.',
  ])('control +54, texto literal de Haiku: «%s» cae en la red de pago afirmado', (partida) => {
    expect(dicho(hablar(argentino(partida + pase), ARGENTINO, mTexto('¿reciben tarjeta o cuotas?')))).not.toContain('antes del despacho');
  });
});

describe('las fugas del prompt y las autocorrecciones no salen', () => {
  it('NEGADA: «¿Cuál te llamó la atención?» no es una promesa de llamada y sale', () => {
    const t = hablar(libre('La billetera es de cuero curtido. ¿Cuál te llamó la atención?'), ANA, mTexto('¿de qué material es la billetera?'));
    expect(dicho(t)).toContain('¿Cuál te llamó la atención?');
  });
  it('«Bs... no, en tu caso ARS N» queda en «ARS N»', () => {
    const t = hablar(argentino('Colores disponibles:\n• Azul: Bs... no, en tu caso ARS 595.000'), ARGENTINO, mTexto('¿qué colores tienen de la billetera?'));
    expect(dicho(t)).toMatch(/Azul: (ARS|\$) ?595\.000/);
    expect(dicho(t)).not.toMatch(/en tu caso|\bBs\b/);
  });
  it('«Es un cliente de Argentina (+54)... por defecto hablamos en pesos» no sale; lo demás sí', () => {
    const t = hablar(argentino('Es un cliente de Argentina (+54)... pero por defecto hablamos en pesos argentinos. La billetera es de cuero curtido.'), ARGENTINO, mTexto('¿de qué material es la billetera?'));
    expect(dicho(t)).toContain('cuero curtido');
    expect(dicho(t)).not.toMatch(/es un cliente|\+54|por defecto/i);
  });
  it('NEGADA: un teléfono «+591 7…» sí sale', () => {
    const t = hablar(libre('Puedes escribir a la tienda al +591 7000 0000.'), ANA, mTexto('¿a qué número escribo a la tienda?'));
    expect(dicho(t)).toContain('+591 7000 0000');
  });
});

describe('«Bs As» y «qué peso tiene» no piden otra moneda', () => {
  const otra = (tel: string, texto: string, opciones: Opciones): string => {
    let visto = '';
    const m = crear({ base: { textoLibreParaTodos: 'true' }, modeloDice: ((ll: LlamadaDoble) => { visto = JSON.stringify(ll.cuerpo); return modelo('Con gusto.', { lineas: [] }); }) as Opciones['modeloDice'], ...opciones });
    hablar(m, tel, mTexto(texto));
    return visto;
  };
  const conOtro: Opciones = { otroCatalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never) };
  it('+54 «¿me lo mandan a Bs As?» no activa bolivianos', () => {
    expect(otra(ARGENTINO, '¿me lo mandan a Bs As? quiero la billetera', { catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never) })).not.toMatch(/\bBs \d|El cliente pidió ver también/);
  });
  it('+591 «¿qué peso tiene la billetera?» no activa pesos', () => {
    expect(otra(ANA, '¿qué peso tiene la billetera?', conOtro)).not.toMatch(/\bARS\b|El cliente pidió ver también/);
  });
  it('control: +591 «¿y en peso argentino?» sí los trae', () => {
    expect(otra(ANA, '¿cuánto sale la billetera en peso argentino?', conOtro)).toMatch(/\bARS\b/);
  });
});

describe('ninguna promesa de llamada ni de plazo sale en el texto', () => {
  for (const [nombre, dice] of [['saludo', 'Hola'], ['consulta de envío', '¿hacen envíos a Tarija? quiero saber']] as const) {
    it(`NEGADA (${nombre}): «Te llamamos mañana…» no llega al cliente`, () => {
      const t = hablar(libre('Sí, enviamos a toda Bolivia. Te llamamos mañana para darte la respuesta.'), ANA, mTexto(dice));
      expect(dicho(t)).not.toMatch(/te llamamos|mañana para darte/i);
    });
  }
  for (const frase of ['Te escribirán a la brevedad.', 'Te aviso luego.', 'Nos comunicaremos contigo.', 'Recepción te va a contactar y te responderán hoy.']) {
    it(`NEGADA: «${frase}»`, () => {
      const t = hablar(libre('La billetera es de cuero curtido. ' + frase), ANA, mTexto('¿de qué material es la billetera?'));
      expect(dicho(t)).not.toContain(frase);
    });
  }
});
