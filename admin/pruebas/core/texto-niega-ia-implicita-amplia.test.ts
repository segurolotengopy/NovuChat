/**
 * `Flujos/src/core/texto/niega-ia-implicita-amplia.js` (variante OPT-IN de `ctPideIdentidad`, 18/12/2026). Datos ficticios; afirma y niega.
 * 0 mensajes por conversación. La función de siempre no cambia: se prueba también aquí.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from './fuente-vm';
import { join } from 'node:path';

type Fn = (t: unknown, n?: unknown) => boolean;
const F = cargarFuente<{ ctPideIdentidad: Fn; ctPideIdentidadAmplia: Fn }>(
  [join(RAIZ_REPO, 'Flujos/src/core/texto/niega-ia-implicita.js'), join(RAIZ_REPO, 'Flujos/src/core/texto/niega-ia-implicita-amplia.js')],
  ['ctPideIdentidad', 'ctPideIdentidadAmplia'],
);
const norm = (t: unknown): string => String(t ?? '').normalize('NFKC').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const amplia = F.ctPideIdentidadAmplia;

describe('ctPideIdentidadAmplia', () => {
  it('«una persona o una inteligencia artificial» (alternativa larga) es una pregunta por la identidad', () => {
    for (const t of ['¿Hablo con una persona o con una inteligencia artificial?', 'hablo con una persona o con una IA', '¿Eres una persona o una inteligencia artificial?']) {
      expect(amplia(t, norm), t).toBe(true);
    }
  });
  it('las preguntas de siempre siguen siéndolo', () => {
    for (const t of ['¿eres un bot?', '¿Eres una persona real?', '¿hablo con una persona real?', '¿estoy hablando con una IA?', 'con quien hablo', 'esto es automatico']) {
      expect(amplia(t, norm), t).toBe(true);
    }
  });
  it('«quiero hablar con una persona real» es un pedido, no una pregunta por la identidad', () => {
    for (const t of ['quiero hablar con una persona real', 'Quisiera hablar con una persona real, por favor', 'pasame con una persona real']) {
      expect(amplia(t, norm), t).toBe(false);
    }
  });
  it('lo que no pregunta por la identidad sigue sin serlo', () => {
    for (const t of ['¿es una persona de Sucre quien teje?', '¿es un programa de descuentos?', '¿quién me atiende en la tienda?', '¿es real el precio?', 'hola', '']) {
      expect(amplia(t, norm), t).toBe(false);
    }
  });
  it('exige el normalizador', () => {
    expect(() => amplia('hola')).toThrow();
  });
  it('la de siempre no cambió: sigue sin ver la alternativa larga y sigue tomando «persona real» por pregunta', () => {
    expect(F.ctPideIdentidad('¿Hablo con una persona o con una inteligencia artificial?', norm)).toBe(false);
    expect(F.ctPideIdentidad('quiero hablar con una persona real', norm)).toBe(true);
  });
});
