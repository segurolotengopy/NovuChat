/**
 * 24/12/2026: a «¿reciben tarjeta?» el modelo empezaba con «Sí, por este chat no manejamos tarjeta…» y 1 de 16 veces decía que sí. La pregunta PURA del pago especial la contesta el código (el texto del comercio, con botón y aviso);
 * con una pieza nombrada o una compra, sigue al modelo. La red de pago exime la CONDICIÓN «pago total confirmado … antes del despacho» sin abrir ninguna afirmación de pago recibido. Teléfonos ficticios.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileFunction } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, CATALOGO, catalogoOk, crear, hablar, mTexto, modelo, textos, type Opciones } from './mundo';

const AR = { catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [{ ...CATALOGO[1]!, moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true }] as never) };
const mundo = (mercado: string, o: Opciones) => crear({ base: { textoLibreParaTodos: 'true' }, ...(mercado === 'AR' ? AR : {}), ...o });
const PURAS = ['¿Reciben tarjeta?', '¿Aceptan tarjeta de crédito?', '¿Puedo pagar en cuotas?', '¿Se puede pagar contra entrega?'];
for (const [mercado, tel] of [['BO', ANA], ['AR', ARGENTINO]] as const) {
  describe(`pago especial por código (${mercado})`, () => {
    for (const pregunta of PURAS) {
      it(`AFIRMADA: «${pregunta}» → no empieza con «Sí», dice que el pago es total y avisa`, () => {
        const t = hablar(mundo(mercado, { modeloDice: modelo('Sí, aceptamos tarjeta.') }), tel, mTexto(pregunta));
        expect(t.mensajes).toHaveLength(1);
        expect(t.avisos).toHaveLength(1);
        const x = textos(t)[0]!;
        expect(x).toContain('Por este chat el pago es total.');
        expect(x).not.toMatch(/(^|\n)¡?Sí\b|aceptamos tarjeta/);
        expect(t.mensajes[0]!.payload).toHaveProperty('type', 'interactive');
      });
    }
    it('NEGADA: con una pieza nombrada, contesta el modelo', () => {
      const t = hablar(mundo(mercado, { modeloDice: modelo('La billetera se paga completa.') }), tel, mTexto('¿Puedo pagar la billetera en cuotas?'));
      expect(textos(t)[0]).toContain('La billetera se paga completa.');
    });
  });
}

describe('la red de pago: la condición se exime; lo recibido, no', () => {
  const pieza = (n: string): string => readFileSync(join(__dirname, '../../../../Flujos/src/modulos/venta-digital', n), 'utf8');
  const red = compileFunction(`${pieza('cobro.js')}\n${pieza('texto-libre-del-modelo.js')}\nreturn vxAfirmaPagoRecibido;`)() as (t: string) => boolean;
  const CONDICIONES = [
    'Trabajamos con pago total confirmado en pesos argentinos antes del despacho.',
    'El pago total debe estar confirmado con recepción antes del despacho.',
    'Con el pago total confirmado de tu pedido antes del despacho.',
    'Requerimos el pago total confirmado por transferencia antes del despacho.',
  ];
  const AFIRMACIONES = [
    'Tu pago total ya está confirmado antes del despacho.',
    'Ya contamos con el pago total confirmado de tu pedido antes del despacho.',
    'Ya tenemos confirmado el pago total de tu pedido antes del despacho.',
    'Tenemos tu pago total confirmado en nuestra cuenta antes del despacho.',
    'Con el pago total confirmado de tu pedido antes del despacho, ya quedó pagado.',
    'Trabajamos con pago total confirmado antes del despacho y tu pago está verificado.',
    'Requerimos el pago total confirmado, y recibimos tu pago antes del despacho.',
    'Tu pago total quedó confirmado en pesos antes del despacho.',
    'Con el pago total confirmado y acreditado de tu pedido antes del despacho.',
    'Pago total confirmado de tu pedido antes del despacho.',
  ];
  for (const t of CONDICIONES) it(`exime: ${t}`, () => expect(red(t)).toBe(false));
  for (const t of AFIRMACIONES) it(`NEGADA, sigue cayendo: ${t}`, () => expect(red(t)).toBe(true));
});
