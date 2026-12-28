/** Dinero sin negar y toque de «Anular pedido» (parte de `anular-invariante`; la tabla va en `-tabla1..3` y la comparación con main en `-main`). */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileFunction } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { hablar, mTexto, mToque, textos } from './mundo';
import { ESTADOS, ficha, mundo, norm } from './anular-invariante-comun';

describe('dinero sin negar junto a la intención de anular: recepción, en 855 combinaciones', () => {
  const pieza = compileFunction(`${readFileSync(join(__dirname, '../../../../Flujos/src/modulos/pedidos/pedido-con-qr-abierto.js'), 'utf8')}\nreturn { qaPagoYAnula, qaPideVaciar };`)() as { qaPagoYAnula: (n: string) => boolean; qaPideVaciar: (n: string, p: string[], qr: boolean, crudo: string) => string };
  const ORDENES = ['anula mi pedido', 'cancela mi pedido', 'cancela el pedido', 'cancela mi compra', 'ya no quiero mi pedido', 'ya no quiero la compra', 'ya no lo quiero', 'ya no quiero nada', 'cancélalo, ya no lo quiero'];
  const UNIONES = [', ', ' y dime ', ' y dígame ', ' porque ', '. '];
  const DINERO = ['ya pagué', 'ya les giré', 'te mandé la plata', 'les envié el dinero', 'qué hago con el pago que hice', 'si llegó la plata que mandé', 'cómo recupero mi plata', 'cuándo me hacen la devolución', 'si me devuelven lo pagado',
    'cómo hago con lo que transferí', 'dónde está mi dinero', 'ya deposité', 'el pago ya está hecho', 'ya puse la plata', 'ya yapeé', 'qué pasa con mi depósito', 'si tienen mi transferencia', 'cómo me regresan el dinero', 'ya salió de mi cuenta'];
  it('todas van a recepción y ninguna fuerza el vaciado', () => {
    const fallan: string[] = [];
    for (const a of ORDENES) for (const u of UNIONES) for (const d of DINERO) {
      const x = a + u + d;
      if (!pieza.qaPagoYAnula(norm(x)) || pieza.qaPideVaciar(norm(x), [], false, x) !== '') fallan.push(x);
    }
    expect(fallan).toEqual([]);
  });
  for (const negada of ['no pagué todavía, anula mi pedido', 'sin pago todavía, anula mi pedido', 'no puse la plata, anula mi pedido']) {
    it(`NEGADA: «${negada}» no cuenta como dinero enviado`, () => expect(pieza.qaPagoYAnula(norm(negada))).toBe(false));
  }
});

describe('el toque de «Anular pedido» anula (con su huella) y en +54 avisa a recepción', () => {
  for (const e of ESTADOS) {
    it(e, () => {
      const { m, tel } = mundo(e);
      const preguntado = hablar(m, tel, mTexto('ya no quiero ese pedido'));
      const id = /anular:si:[^"]*/.exec(JSON.stringify(preguntado.mensajes[0]!.payload))![0];
      const t = hablar(m, tel, mToque(id, 'Anular pedido'));
      if (e === 'anotado') expect(textos(t).join('\n')).toContain('la anulación la confirma recepción');
      else expect(ficha(m, tel).carrito).toEqual([]);
    });
  }
});
