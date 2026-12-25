/** Prueba real del 25/12/2026: «creo que ya no lo quiero» anulaba sin preguntar (con QR) o no dejaba cómo dejar el pedido (sin QR). Con una marca de duda pegada delante salen los dos botones. Teléfonos ficticios. */
import { describe, expect, it } from 'vitest';
import { hablar, mTexto } from './mundo';
import { correr, ESTADOS, mundo } from './anular-invariante-comun';

const DUDAS = ['creo que ya no lo quiero', 'tal vez ya no lo quiero', 'quizás ya no lo quiero', 'quizá ya no lo quiero', 'a lo mejor ya no lo quiero', 'no sé si ya no lo quiero', 'me parece que ya no lo quiero', 'puede que ya no lo quiero',
  'creo que ya no los quiero', 'creo que ya no quiero el pedido', 'no sé si quiero anular mi pedido', 'creo que ya no lo quiero, está caro'];

describe('marca de duda delante: se pregunta y no se toca nada', () => {
  for (const frase of DUDAS) {
    it(`«${frase}»`, () => expect(ESTADOS.map((e) => correr(e, frase).salida)).toEqual(['pregunta', 'pregunta', 'pregunta']));
  }
  it('sin QR: un solo mensaje, con «Anular pedido» y sin repetir la confirmación', () => {
    const { m, tel } = mundo('listo');
    const t = hablar(m, tel, mTexto('creo que ya no lo quiero'));
    expect(t.mensajes).toHaveLength(1);
    const dicho = JSON.stringify(t.mensajes);
    expect(dicho).toContain('Anular pedido');
    expect(dicho).not.toContain('Confirmar pedido');
  });
});

describe('sin marca, o con la orden detrás, sigue como en main', () => {
  it('«ya no lo quiero» con el QR abierto anula', () => expect(correr('qr', 'ya no lo quiero').salida).toBe('anula'));
  for (const frase of ['creo que ya no lo quiero, anula mi pedido', 'creo que está mal, anula mi pedido']) {
    it(`«${frase}»`, () => expect([correr('listo', frase).salida, correr('qr', frase).salida]).toEqual(['anula', 'anula']));
  }
});
