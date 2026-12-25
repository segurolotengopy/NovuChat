/** Prueba real del 25/12/2026 («¿Envían a Sucre? ¿Y qué garantía tienen?»): se quitaba la promesa del envío y quedaba «; si quieres el monto exacto para Sucre.». */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileFunction } from 'node:vm';
import { describe, expect, it } from 'vitest';

const COMUN = join(__dirname, '../../../../Flujos/src/modulos/venta-digital');
const red = compileFunction(`var vdDato = () => [];\n${['carrito', 'redaccion-ampliada', 'texto-libre-del-modelo'].map((f) => readFileSync(join(COMUN, `${f}.js`), 'utf8')).join('\n')}\nreturn vxSinPromesasDeEnvio;`)() as (t: string) => { texto: string };

describe('envío: al quitar la cláusula se va también la condicional que la esperaba', () => {
  const BASE = 'El costo exacto del envío depende del equipo y la localidad destino, y se confirma antes de pagar';
  // Lista cerrada: solo la cortesía al cliente, de tú y de usted.
  for (const forma of ['si quieres', 'si deseas', 'si gustas', 'si prefieres', 'si te interesa', 'si necesitas', 'si quiere', 'si desea', 'si gusta', 'si prefiere', 'si le interesa', 'si necesita']) {
    for (const cola of [`; ${forma} el monto exacto para Sucre, te confirmaremos el monto del envío.`, `, ${forma} el monto exacto, y te confirmaremos el monto del envío.`]) {
      it(`«${cola}»`, () => expect(red(BASE + cola).texto).toBe(`${BASE}.`));
    }
  }
  it('una afirmación con «sí» no es una condicional', () => expect(red('Hacemos envíos a Sucre; sí llegamos por flota, y te confirmaremos el costo del envío.').texto).toBe('Hacemos envíos a Sucre; sí llegamos por flota.'));
  // Cualquier otra condición es del comercio y se conserva, como en main.
  for (const [t, queda] of [
    ['Hay cambios del envío dentro de 7 días, si el equipo está sellado, te confirmaremos el costo del envío.', ', si el equipo está sellado.'],
    ['Hay cambios del envío dentro de 7 días, si el equipo está sellado, y te confirmaremos el costo del envío.', ', si el equipo está sellado.'],
    ['El envío incluye factura, si envías tu NIT antes de pagar, te confirmaremos el costo del envío.', ', si envías tu NIT antes de pagar.'],
    ['El envío va por flota; si eliges envío a domicilio, te lo consulto para el envío.', '; si eliges envío a domicilio.'],
  ] as const) {
    it(`conserva la condición: «${t}»`, () => expect(red(t).texto.endsWith(queda), red(t).texto).toBe(true));
  }
});
