/** Prueba real del 25/12/2026 («¿Envían a Sucre? ¿Y qué garantía tienen?»): se quitaba la promesa del envío y quedaba «; si quieres el monto exacto para Sucre.». */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileFunction } from 'node:vm';
import { describe, expect, it } from 'vitest';

const COMUN = join(__dirname, '../../../../Flujos/src/modulos/venta-digital');
const red = compileFunction(`var vdDato = () => [];\n${['carrito', 'redaccion-ampliada', 'texto-libre-del-modelo'].map((f) => readFileSync(join(COMUN, `${f}.js`), 'utf8')).join('\n')}\nreturn vxSinPromesasDeEnvio;`)() as (t: string) => { texto: string };

describe('envío: al quitar la cláusula se va también la condicional que la esperaba', () => {
  const BASE = 'El costo exacto del envío depende del equipo y la localidad destino, y se confirma antes de pagar';
  for (const cola of ['; si quieres el monto exacto para Sucre, te confirmaremos el monto del envío.', '; si quieres el monto exacto para Sucre, déjame confirmar el costo del envío.', ', si quieres el monto exacto para Sucre, recepción te confirma el monto del envío.',
    '; si eliges envío a domicilio, te lo consulto para el envío.']) {
    it(`«${cola}»`, () => expect(red(BASE + cola).texto).toBe(`${BASE}.`));
  }
  it('una afirmación con «sí» no es una condicional', () => expect(red('Hacemos envíos a Sucre; sí llegamos por flota, y te confirmaremos el costo del envío.').texto).toBe('Hacemos envíos a Sucre; sí llegamos por flota.'));
  // La condición es real cuando la promesa venía unida con «y»: no se toca.
  for (const t of ['Hay cambios del envío dentro de 7 días, si el equipo está sellado, y te confirmaremos el costo del envío.', 'El envío va por flota, si tu ciudad tiene terminal y te confirmaremos el costo del envío.']) {
    it(`conserva la condición: «${t}»`, () => expect(red(t).texto).toMatch(/, si (?:el equipo está sellado|tu ciudad tiene terminal)\.$/));
  }
});
