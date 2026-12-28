/** Contra el código de main: con el modelo devolviendo la lista vacía tampoco se vacía de más (parte de `anular-invariante`). */
import { describe, expect, it } from 'vitest';
import { ANA, hablar, mTexto } from './mundo';
import { FRASES, MAIN, ficha, mundo, norm } from './anular-invariante-comun';

describe('contra el código de main: con el modelo devolviendo la lista vacía tampoco se vacía de más', () => {
  for (const frase of FRASES.filter((f) => !/quit|llavero|billetera/i.test(f))) {
    it(`«${frase}»`, () => {
      const { m, tel } = mundo('listo', []);
      hablar(m, tel, mTexto(frase));
      if ((ficha(m, tel).carrito?.length ?? 0) === 0) expect(MAIN.qaPideVaciar(norm(frase), ['billetera de cuero'], false)).not.toBe('');
    });
  }
});
