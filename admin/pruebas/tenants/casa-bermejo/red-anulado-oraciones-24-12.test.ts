/** 24/12/2026 (ronda 3): la red de «anulado» quita solo la oración que AFIRMA que se anuló el pedido o la compra, y la de pago vuelve a dejar pasar la condición de siempre. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileFunction } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { ANA, ENTREGA, conPedidoListo, crear, hablar, mTexto, modelo, sembrarEntrega, textos } from './mundo';

const responde = (dice: string): string => {
  const m = crear({ base: { textoLibreParaTodos: 'true' }, modeloDice: modelo(dice) });
  return textos(hablar(m, ANA, mTexto('mi esposo cancela el pedido'))).join('\n');
};
describe('la red de «anulado»', () => {
  for (const dice of ['El total debe estar cancelado antes del despacho.', 'Una vez cancelado el total, despachamos tu equipo.', 'Si no pagas, el pedido queda anulado.', 'Tu pedido sigue igual, nunca se anuló.', 'El ruido exterior queda cancelado con su micrófono.', 'Entendido, no anulamos nada: tu pedido sigue tal cual.', 'Puedo anular tu pedido si me lo pides.']) {
    it(`SALE: «${dice}»`, () => expect(responde(dice)).toContain(dice));
  }
  for (const dice of ['Tu pedido se canceló.', 'Procedo a cancelar tu pedido.', 'Tu pedido fue eliminado.', 'Dimos de baja tu pedido.', 'Se anuló tu pedido.', 'Listo, anulado.', 'Tu pedido no sigue, quedó anulado.', 'Entendido, cancelo tu pedido.', 'Tu pedido ha sido dado de baja.', 'Sin problema, tu orden está cancelada.', 'He anulado tu pedido del Parlante JBL y no habrá cobro.', 'Anulamos el cobro abierto de tu pedido del Parlante JBL.', 'Ya anoté la cancelación del pedido pendiente.']) {
    it(`CAE: «${dice}»`, () => expect(responde(`Claro. ${dice}`)).not.toContain(dice));
  }
});

describe('con el pedido pendiente, la respuesta negada sale entera', () => {
  const dice = 'No, tu pedido no está anulado.\n\nTus datos de entrega ya los tengo: envío a Río Cuarto, Córdoba, Av. Sabattini 120, a nombre de Ana Pérez.';
  const pendiente = (texto: string): string => textos(hablar(conPedidoListo({ base: { textoLibreParaTodos: 'true' }, modeloDice: modelo(texto) }), ANA, mTexto('¿está anulado mi pedido?'))).join('\n');
  it('«no está anulado» sale y «Av.» no deja media oración suelta', () => {
    const x = pendiente(dice);
    expect(x).toContain('No, tu pedido no está anulado.');
    expect(x).not.toContain('Sabattini');   // habla del envío y no se preguntó por él: cae la oración ENTERA
  });
  it('AFIRMADA: «Tu pedido fue anulado.» no sale', () => expect(pendiente('Tu pedido fue anulado.')).not.toContain('fue anulado'));
});

describe('con el resumen ya pedido, «no está anulado» tampoco lo borra la red de acciones (visto con Haiku, 25/12/2026)', () => {
  const preguntar = (dice: string): string => {
    let ya = false;
    const m = crear({ base: { textoLibreParaTodos: 'true' }, modeloDice: (() => (ya ? modelo(dice) : modelo('Anotado.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] }))) as never });
    hablar(m, ANA, mTexto('quiero una billetera'));
    sembrarEntrega(m, ANA, ENTREGA);
    hablar(m, ANA, mTexto('quiero el resumen'));
    ya = true;
    return textos(hablar(m, ANA, mTexto('¿está anulado mi pedido?'))).join('\n');
  };
  for (const dice of ['No, tu pedido no está anulado. Si quieres, puedo pasarte con recepción. ¿Lo hago?', 'Hola, no, tu pedido no está anulado 🙂 Si quieres, dime.']) {
    it(dice, () => expect(preguntar(dice)).toContain('no está anulado'));
  }
  it('NEGADA: una acción afirmada en la misma oración sigue cayendo', () => expect(preguntar('Tu pedido no está anulado y ya agregué otra billetera. ¿Seguimos?')).not.toContain('agregué'));
});

describe('la exención de pago', () => {
  it('«Hoy no, porque …» sale como en main', () => expect(red('Hoy no, porque trabajamos únicamente con pago total confirmado.')).toBe(false));
  const red = compileFunction(`${['cobro', 'texto-libre-del-modelo'].map((f) => readFileSync(join(__dirname, `../../../../Flujos/src/modulos/venta-digital/${f}.js`), 'utf8')).join('\n')}\nreturn vxAfirmaPagoRecibido;`)() as (t: string) => boolean;
  it('«Gracias por preguntar: …» sale como en main', () => expect(red('Gracias por preguntar: trabajamos con pago total confirmado antes del despacho.')).toBe(false));
  for (const cola of ['como hiciste', 'el tuyo', 'el suyo', 'así que']) {
    it(`«${cola}» no exime`, () => expect(red(`Con el pago total confirmado antes del despacho, ${cola} lo enviamos.`)).toBe(true));
  }
});
