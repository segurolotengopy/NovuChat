/** El filtro de salida conserva las negativas correctas (25/12/2026): exime solo la cláusula negada, nunca un envío gratis ni una anulación que vengan pegados a ella. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileFunction } from 'node:vm';
import { describe, expect, it } from 'vitest';

const COMUN = join(__dirname, '../../../../Flujos/src/modulos/venta-digital');
const red = compileFunction(`var vdDato = () => [];\n${['carrito', 'redaccion-ampliada', 'texto-libre-del-modelo'].map((f) => readFileSync(join(COMUN, `${f}.js`), 'utf8')).join('\n')}\nreturn { vxSinEnvioInventado, vxSinAnulacionAfirmada };`)() as
  { vxSinEnvioInventado: (t: string) => string; vxSinAnulacionAfirmada: (t: string) => string };

describe('envío y promoción: la negativa correcta sale', () => {
  for (const t of ['El envío no es gratis.', 'No tenemos envío gratis a domicilio.', 'No hay envío gratis, el costo del envío se suma aparte.', 'No te puedo confirmar que el envío llegue mañana.', 'No puedo asegurar que el envío sea hoy mismo.',
    'No tengo una promoción de envío sin costo.', 'El envío no es sin costo.']) {
    it(`SALE: «${t}»`, () => expect(red.vxSinEnvioInventado(t)).toBe(t));
  }
  for (const t of ['El envío es gratis.', 'No tengo promociones, pero el envío es gratis.', 'No tenemos ninguna promo y el envío va por nuestra cuenta.', 'No puedo confirmar el día, aunque el envío es sin costo.', 'No hay ninguna demora: el envío llega mañana.', 'No puedo confirmar el día porque el envío es gratis.', 'No tengo información de la hora así que el envío llega mañana.']) {
    it(`CAE: «${t}»`, () => expect(red.vxSinEnvioInventado(t)).toBe(''));
  }
});

describe('anulación: la negación exime solo su parte', () => {
  for (const t of ['Tu pedido no está anulado.', 'Tu pedido no está anulado, sigue activo.', 'Tu pedido sigue igual, nunca se anuló.', 'Entendido, no anulamos nada: tu pedido sigue tal cual.']) {
    it(`SALE: «${t}»`, () => expect(red.vxSinAnulacionAfirmada(t)).toBe(t));
  }
  for (const t of ['Tu pedido no está anulado, pero ya lo eliminé.', 'No se anuló antes; ahora tu pedido queda anulado.', 'Tu pedido no estaba anulado y ya lo anulé.']) {
    it(`CAE: «${t}»`, () => expect(red.vxSinAnulacionAfirmada(t)).toBe(''));
  }
});
