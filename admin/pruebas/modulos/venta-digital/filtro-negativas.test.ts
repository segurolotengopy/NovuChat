/** El filtro de salida conserva las negativas correctas (25/12/2026): exime solo la cláusula negada, nunca un envío gratis ni una anulación que vengan pegados a ella. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileFunction } from 'node:vm';
import { describe, expect, it } from 'vitest';

const COMUN = join(__dirname, '../../../../Flujos/src/modulos/venta-digital');
const red = compileFunction(`var vdDato = () => [];\n${['carrito', 'redaccion-ampliada', 'texto-libre-del-modelo'].map((f) => readFileSync(join(COMUN, `${f}.js`), 'utf8')).join('\n')}\nreturn { vxSinEnvioInventado, vxSinAnulacionAfirmada, vxSinPromesasDeEnvio };`)() as
  { vxSinEnvioInventado: (t: string) => string; vxSinAnulacionAfirmada: (t: string) => string; vxSinPromesasDeEnvio: (t: string) => { texto: string; ok: boolean } };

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

// Prueba real del 25/12/2026 («¿Envían a Sucre? ¿Y qué garantía tienen?»): se quitaba «te confirmo…» y quedaba «; si quieres el monto exacto para Sucre.».
describe('envío: al quitar la cláusula se va también la condicional que la esperaba', () => {
  const BASE = 'El costo exacto del envío depende del equipo y la localidad destino, y se confirma antes de pagar';
  for (const cola of ['; si quieres el monto exacto para Sucre, te confirmaremos el monto del envío.', '; si quieres el monto exacto para Sucre, déjame confirmar el costo del envío.', ', si quieres el monto exacto para Sucre, recepción te confirma el monto del envío.',
    '; si eliges envío a domicilio, te lo consulto para el envío.', ' y si quieres el monto exacto, voy a confirmarte el costo del envío.']) {
    it(`«${cola}»`, () => expect(red.vxSinPromesasDeEnvio(BASE + cola).texto).toBe(`${BASE}.`));
  }
  it('una afirmación con «sí» no es una condicional', () => expect(red.vxSinPromesasDeEnvio('Hacemos envíos a Sucre; sí llegamos por flota, y te confirmaremos el costo del envío.').texto).toBe('Hacemos envíos a Sucre; sí llegamos por flota.'));
});
