/**
 * 24/12/2026: la red de pago exime la CONDICIÓN «pago total confirmado … antes del despacho» sin abrir ninguna afirmación de pago recibido. La forma de pago especial la sigue redactando el modelo.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileFunction } from 'node:vm';
import { describe, expect, it } from 'vitest';

describe('la red de pago: la condición se exime; lo recibido, no', () => {
  const pieza = (n: string): string => readFileSync(join(__dirname, '../../../../Flujos/src/modulos/venta-digital', n), 'utf8');
  const red = compileFunction(`${pieza('cobro.js')}\n${pieza('texto-libre-del-modelo.js')}\nreturn vxAfirmaPagoRecibido;`)() as (t: string) => boolean;
  const CONDICIONES = [
    'Trabajamos con pago total confirmado en pesos argentinos antes del despacho.',
    'El pago total debe estar confirmado con recepción antes del despacho.',
    'Requerimos el pago total confirmado por transferencia antes del despacho.',
  ];
  const AFIRMACIONES = [
    'Con el pago total confirmado de tu pedido antes del despacho.',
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
