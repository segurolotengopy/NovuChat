/**
 * UN MENSAJE QUE PIDE EL CATÁLOGO Y ADEMÁS PREGUNTA (31/12/2026): el texto fijo del catálogo no responde un precio ni habla de una pieza. Con pieza, categoría o precio sigue el camino normal y el MISMO mensaje lleva el botón.
 * Solo pedir el catálogo sigue como antes. Catálogo y datos ficticios.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { ANA, CATALOGO, crear, hablar, modelo, mTexto, panelOk, textos } from './mundo';

const ENLACE = 'https://catalogo.example.com/c/abc123';
const PIEZAS = [
  { id: 'porta-pasaporte', nombre: 'Porta pasaporte', area: 'Accesorios · Viaje', precio: 570, moneda: 'BOB', activo: true },
  { id: 'porta-pasaporte-2', nombre: 'Porta pasaporte 2 u', area: 'Accesorios · Viaje', precio: 313, moneda: 'BOB', activo: true },
  { id: 'neceser', nombre: 'Neceser', area: 'Accesorios · Neceseres', precio: 210, moneda: 'BOB', activo: true },
];
const panel = () => panelOk({ catalogo: [...CATALOGO, ...PIEZAS].map((c) => ({ ...c })), catalogoWeb: { activo: true, derivar: false, enlace: ENLACE } });
const RESPUESTA = 'El porta pasaporte está a Bs 570.';
const mundo = () => crear({ panel: panel(), modeloDice: modelo(RESPUESTA) });
const usoModelo = (t: ReturnType<typeof hablar>) => t.registro.map((r) => r.nodo).includes('Conversar con el modelo');
const interactivo = (t: ReturnType<typeof hablar>) => t.mensajes[0]?.payload['interactive'] as J as { type?: string; body?: { text?: string }; action?: { parameters?: { url?: string } } } | undefined;

describe('pide el catálogo y además pregunta: se responde y el botón va en el mismo mensaje', () => {
  for (const frase of [
    'Buenos días, cuánto salen sus porta pasaporte? Tiene algún catálogo? Gracias!',
    'Buenos días, cuánto salen sus porta pasaporte? Tiene algún catálogo?',
    'precio de los neceser y el catálogo',
    'me pasa el catalogo de los porta pasaportes',
    'catálogo de billeteras',
    'tiene catálogo de neceseres?',
    'quiero ver el catálogo y saber cuánto cuestan',
  ]) {
    it(`«${frase}»`, () => {
      const t = hablar(mundo(), ANA, mTexto(frase));
      expect(usoModelo(t)).toBe(true);
      expect(t.mensajes).toHaveLength(1);
      expect(interactivo(t)?.type).toBe('cta_url');
      expect(interactivo(t)?.action?.parameters?.url).toBe(ENLACE);
      expect(textos(t).join(' ')).toMatch(/Bs 570/);
    });
  }
  it('con el catálogo ya ofrecido en la conversación, el botón vuelve a ir porque lo pide', () => {
    const m = mundo();
    hablar(m, ANA, mTexto('hola'));
    const t = hablar(m, ANA, mTexto('cuánto salen los porta pasaporte? tiene catálogo? gracias'));
    expect(t.mensajes).toHaveLength(1);
    expect(interactivo(t)?.action?.parameters?.url).toBe(ENLACE);
    expect(textos(t).join(' ')).toMatch(/Bs 570/);
  });
  it('NEGADO: una pregunta de precio que no pide el catálogo no repite el botón', () => {
    const m = mundo();
    hablar(m, ANA, mTexto('hola'));
    const t = hablar(m, ANA, mTexto('cuánto salen los porta pasaporte?'));
    expect(JSON.stringify(t.mensajes)).not.toContain(ENLACE);
  });
  for (const frase of ['Tiene catálogo?', 'me pasa el catálogo de precios', 'tiene catálogo con los precios? gracias', 'quiero ver el catálogo y precios', 'me pasa la lista de precios', 'Buenas tardes, me manda su catálogo? Gracias!', 'tienen fotos de los neceser?']) {
    it(`NEGADO: «${frase}» sigue el atajo, sin modelo`, () => {
      const t = hablar(mundo(), ANA, mTexto(frase));
      expect(usoModelo(t)).toBe(false);
      expect(t.mensajes).toHaveLength(1);
      expect(interactivo(t)?.action?.parameters?.url).toBe(ENLACE);
      expect(textos(t).join(' ')).not.toMatch(/Bs 570/);
    });
  }
});
