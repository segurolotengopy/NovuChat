/**
 * EL PEDIDO DE CATÁLOGO QUE NOMBRA PIEZAS (31/12/2026): el atajo no cede nunca (sin modelo); el MISMO mensaje fijo lleva antes los precios del catálogo, escritos por código. Sin pieza nombrada o sin precio, el mensaje sale igual que antes.
 * Catálogo y datos ficticios.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { ANA, CATALOGO, crear, hablar, modelo, mTexto, panelConQr, panelOk, textos } from './mundo';

const ENLACE = 'https://catalogo.example.com/c/abc123';
const PIEZAS = [
  { id: 'porta-pasaporte', nombre: 'Porta pasaporte', area: 'Accesorios · Viaje', precio: 570, moneda: 'BOB', activo: true },
  { id: 'porta-pasaporte-2', nombre: 'Porta pasaporte 2 u', area: 'Accesorios · Viaje', precio: 313, moneda: 'BOB', activo: true },
  { id: 'porta-pasaporte-f', nombre: 'Porta pasaporte familiar', area: 'Accesorios · Viaje', precio: 577, moneda: 'BOB', activo: true },
  { id: 'porta-pasaporte-x', nombre: 'Porta pasaporte apagado', area: 'Accesorios · Viaje', precio: 999, moneda: 'BOB', activo: false },
  ...[1, 2, 3, 4, 5, 6].map((n) => ({ id: 'neceser-' + n, nombre: 'Neceser modelo ' + n, area: 'Accesorios · Neceseres', precio: 200 + n, moneda: 'BOB', activo: true })),
];
const panel = (extra: J = {}) => panelOk({ catalogo: [...CATALOGO, ...PIEZAS].map((c) => ({ ...c })), catalogoWeb: { activo: true, derivar: false, enlace: ENLACE }, ...extra });
const mundo = (o: J = {}) => crear({ panel: panel(), modeloDice: modelo('NO DEBE SALIR'), ...o });
type T = ReturnType<typeof hablar>;
const boton = (t: T) => t.mensajes[0]?.payload['interactive'] as unknown as { type?: string; body: { text: string }; action?: { parameters?: { url?: string } } };
const usoModelo = (t: T) => t.registro.some((r) => r.nodo === 'Conversar con el modelo' || r.nodo.startsWith('Conversar con el modelo ('));
const FIJO = /Con gusto: en el botón puede ver nuestro catálogo/;
const LINEAS = (t: T) => boton(t).body.text.split('\n').filter((l) => l.startsWith('• '));
const conBoton = (t: T) => {
  expect(t.mensajes).toHaveLength(1);
  expect(boton(t).type).toBe('cta_url');
  expect(boton(t).action?.parameters?.url).toBe(ENLACE);
  expect(boton(t).body.text).toMatch(FIJO);
  expect(usoModelo(t)).toBe(false);
};
const TRES = ['• Porta pasaporte: Bs 570', '• Porta pasaporte 2 u: Bs 313', '• Porta pasaporte familiar: Bs 577'];

describe('el atajo del catálogo responde los precios de lo que se nombra', () => {
  for (const frase of [
    'Buenos días, cuánto salen sus porta pasaporte? Tiene algún catálogo? Gracias!',
    'tiene catálogo? cuánto salen sus porta pasaporte?',
    'me pasa el catalogo de los porta pasaportes',
  ]) {
    it(`«${frase}»: las tres piezas activas con su precio, antes del texto fijo y con el botón`, () => {
      const t = hablar(mundo(), ANA, mTexto(frase));
      conBoton(t);
      expect(LINEAS(t)).toEqual(TRES);
      const b = boton(t).body.text;
      expect(b.indexOf('Estos son los precios:')).toBeLessThan(b.search(FIJO));
      expect(b).not.toMatch(/999|apagado/);
    });
  }
  it('una categoría genérica da las que coincidan, hasta 5', () => {
    const t = hablar(mundo(), ANA, mTexto('catálogo de neceser'));
    conBoton(t);
    expect(LINEAS(t)).toHaveLength(5);
    expect(boton(t).body.text.length).toBeLessThanOrEqual(1024);
  });
  it('en una conversación ya empezada también', () => {
    const m = mundo({ modeloDice: modelo('Con gusto.') });
    hablar(m, ANA, mTexto('hola'));
    const t = hablar(m, ANA, mTexto('quiero ver el catálogo y los porta pasaporte'));
    conBoton(t);
    expect(LINEAS(t)).toEqual(TRES);
  });
  it('NEGADO: el modelo caído no cambia nada (no se usa)', () => {
    const t = hablar(mundo({ modeloDice: () => { throw new Error('caído'); } }), ANA, mTexto('tiene catálogo de porta pasaportes?'));
    conBoton(t);
    expect(LINEAS(t)).toEqual(TRES);
    expect(t.avisos).toHaveLength(0);
  });
  it('NEGADO: un modelo que daría una respuesta que el control rechaza no se llama', () => {
    const t = hablar(mundo({ modeloDice: modelo('Ya verificamos su pago, lo consulto y le aviso.') }), ANA, mTexto('tiene catálogo de porta pasaportes?'));
    conBoton(t);
    expect(textos(t).join(' ')).not.toMatch(/verificamos|le aviso/);
  });
  for (const frase of ['Tiene catálogo?', 'me pasa el catálogo de precios', 'precios y catálogo', 'vale, quiero ver el catálogo', 'me pasa la lista de precios', 'tiene catálogo de tapices?', 'catálogo de licor']) {
    it(`NEGADO: «${frase}» (sin pieza, sin precio o apagada) sale igual que antes`, () => {
      const t = hablar(mundo(), ANA, mTexto(frase));
      conBoton(t);
      expect(LINEAS(t)).toEqual([]);
      expect(boton(t).body.text).not.toMatch(/Estos son los precios|Bs /);
    });
  }
  for (const [caso, o] of [['con un QR abierto', { panel: panelConQr(570, { catalogoWeb: { activo: true, enlace: ENLACE }, catalogo: PIEZAS }) }]] as const) {
    it(`NEGADO: ${caso} no hay atajo ni líneas de precio`, () => {
      const t = hablar(mundo({ ...o, modeloDice: modelo('Con gusto.') }), ANA, mTexto('tiene catálogo de porta pasaportes?'));
      expect(t.mensajes.map((x) => x.cuerpo).join(' ')).not.toMatch(/Estos son los precios/);
      expect(usoModelo(t)).toBe(true);
    });
  }
  it('un texto adverso de 1.500 caracteres no encarece el turno', () => {
    const relleno = Array.from({ length: 400 }, (_, i) => 'zq' + i.toString(36)).join(' ').slice(0, 1450);
    const medir = (texto: string): number => { const m = mundo(); const ini = performance.now(); hablar(m, ANA, mTexto(texto)); return performance.now() - ini; };
    medir('quiero ver el catálogo');
    const base = medir('quiero ver el catálogo');
    expect(medir('quiero ver el catálogo ' + relleno)).toBeLessThan(base + 1500);
  });
});
