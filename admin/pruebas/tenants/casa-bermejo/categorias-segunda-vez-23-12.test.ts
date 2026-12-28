/**
 * Auditoría de la comercial (23/12/2026), decisión 2 de Andres: «¿qué productos tienen?» desde la segunda vez sale en UN mensaje con las categorías en texto y el botón «Ver catálogo».
 * Mensajes por conversación al cliente: 0 agregados, 0 quitados. Teléfonos ficticios.
 */
import { describe, expect, it } from 'vitest';
import { ANA, crear, hablar, mTexto, textos } from './mundo';

const ENLACE = 'https://catalogo.example.com/tienda';
const botones = (t: ReturnType<typeof hablar>): number => t.mensajes.filter((x) => JSON.stringify(x.payload).includes('cta_url')).length;
const listas = (t: ReturnType<typeof hablar>): number => t.mensajes.filter((x) => (x.payload['interactive'] as Record<string, unknown> | undefined)?.['type'] === 'list').length;

describe('decisión 2: la segunda vez, categorías en texto con botón', () => {
  for (const pregunta of ['¿qué productos tienen?', 'catálogo', 'qué categorías hay']) {
    it(`«${pregunta}» dos veces`, () => {
      const m = crear({ enlaceCatalogo: ENLACE });
      hablar(m, ANA, mTexto('Hola'));
      hablar(m, ANA, mTexto(pregunta));
      const t = hablar(m, ANA, mTexto(pregunta));
      expect(t.mensajes).toHaveLength(1);
      expect(listas(t)).toBe(0);
      expect(botones(t)).toBe(1);
      expect(textos(t)[0]).toMatch(/Accesorios/);
    });
  }
  it('NEGADA: sin enlace del comercio sigue la lista, sin botón', () => {
    const m = crear();
    hablar(m, ANA, mTexto('Hola'));
    hablar(m, ANA, mTexto('¿qué productos tienen?'));
    const t = hablar(m, ANA, mTexto('¿qué productos tienen?'));
    expect(botones(t)).toBe(0);
  });
});
