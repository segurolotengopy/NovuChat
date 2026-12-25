/** El filtro del envío inventado no borra la negativa correcta (25/12/2026): se quita solo la FRASE negada y el invento se busca en el resto; con una palabra de excepción no se exime nada. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileFunction } from 'node:vm';
import { describe, expect, it } from 'vitest';

const COMUN = join(__dirname, '../../../../Flujos/src/modulos/venta-digital');
const red = compileFunction(`var vdDato = () => [];\n${['carrito', 'redaccion-ampliada', 'texto-libre-del-modelo'].map((f) => readFileSync(join(COMUN, `${f}.js`), 'utf8')).join('\n')}\nreturn vxSinEnvioInventado;`)() as (t: string) => string;

describe('la negativa correcta sale', () => {
  for (const t of ['El envío no es gratis.', 'No tenemos envío gratis.', 'No hay envío gratis, el costo del envío se suma aparte.', 'No puedo confirmar que el envío llegue mañana.', 'No puedo garantizarte que llegue mañana, el envío depende de la flota.',
    'No te puedo asegurar que tu pedido llegue hoy mismo por envío.', 'El envío no es sin costo.']) {
    it(`«${t}»`, () => expect(red(t)).toBe(t));
  }
});

describe('el invento sigue cayendo', () => {
  for (const t of ['No tengo promociones salvo el envío gratis.', 'El envío no es gratis salvo que compres dos.', 'No te puedo confirmar la hora del envío que llega mañana.', 'No tengo promo 🎉 el envío es gratis.', 'El envío es gratis no tengo promo.',
    'El envío no es gratis excepto a Tarija.', 'El envío no es gratis a menos que pagues hoy.', 'No tenemos envío gratis, solo a Bermejo es sin costo.', 'No es gratis sino que va por nuestra cuenta el envío.', 'El envío no es gratis si compras uno.',
    'No es gratis el envío - el de La Paz es gratis.', 'No es gratis el envío / el de La Paz es gratis.', 'El envío no es gratis eso sí a La Paz es gratis.', 'El envío no es gratis igual mañana llega.', 'El envío no es gratis, de todos modos llega mañana.',
    'El envío no es gratis, sin embargo llega hoy mismo.', 'No hay envío gratis entonces el envío va por nuestra cuenta.', 'Claro que no, es gratis el envío.', 'Cómo no! El envío es gratis.', 'No puedo asegurar que no llegue mañana el envío.',
    'No puedo confirmar que llegue hoy, el envío llega mañana.', 'No puedo confirmar el día porque el envío es gratis.']) {
    it(`«${t}»`, () => expect(red(t)).not.toMatch(/gratis|sin costo|nuestra cuenta|llega|llegue/));
  }
});
