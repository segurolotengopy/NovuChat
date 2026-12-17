/**
 * Módulo venta-digital · `vdQuiereHablar` (motor.js): deriva a recepción solo un PEDIDO de hablar con una persona, no una mención («la encargada me dijo que…»).
 * Función pura sobre el texto ya normalizado (minúsculas, sin tildes). Sin texto ni nombre de cliente.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { RAIZ_REPO } from '../../core/fuente-vm';

const MOTOR = readFileSync(join(RAIZ_REPO, 'Flujos/src/modulos/venta-digital/motor.js'), 'utf8');
// Solo la función y sus constantes (el resto de `motor.js` necesita las demás librerías): del primer `VD_QH_PERSONA` hasta el cierre de `vdQuiereHablar`.
const INICIO = MOTOR.indexOf('const VD_QH_PERSONA');
const FIN = MOTOR.indexOf('\n}\n', MOTOR.indexOf('function vdQuiereHablar')) + 3;
const quiere = vm.runInNewContext(`${MOTOR.slice(INICIO, FIN)}\n(vdQuiereHablar);`, Object.create(null)) as (n: unknown) => boolean;

const PIDEN = [
  'quiero hablar con un asesor', 'hablar con alguien', 'pasame con la encargada', 'necesito un asesor', 'comunicame con recepcion', 'que me llamen', 'llamenme',
  'atencion al cliente', 'asesor', 'recepcion por favor', 'un asesor?', 'encargada porfa', 'quiero hablar con una persona', 'hola, quiero hablar con la encargada',
  'quisiera hablar con un humano', 'pasenme con un asesor por favor', 'necesito hablar con recepcion', 'quiero una asesora', 'hola asesor', 'encargado', 'me pueden pasar con alguien? quiero hablar con una persona',
  'quiero que me llamen', 'conectame con un vendedor', 'quiero hablar con una persona real',
];
const NO_PIDEN = [
  'la encargada me dijo que el envio sale manana', 'ya hable con el asesor y me dio el precio', 'el asesor me paso este link', 'en recepcion me dijeron que tenian talla m',
  'mi encargado de compras quiere 3', 'la asesora me dijo que costaba 120', 'hable con la encargada ayer y quedamos en el precio', 'segun el asesor la talla m me queda bien',
  'me atendio la encargada y me dio el catalogo', 'el encargado de la tienda me envio la foto', 'dejo el paquete en recepcion', 'mi asesor dice que me conviene el rojo',
  'quiero 2 polleras como las que me mostro la encargada', 'la recepcion del edificio recibio mi paquete', 'necesito el link que me dio el asesor', 'me dijeron en recepcion que ya llego',
  'hola quiero 3 pares de la talla m', 'la encargada me dijo que pasaba por mi pedido el jueves', '', 'quiero comprar una chompa',
];

describe('venta-digital · vdQuiereHablar: solo un pedido real de hablar con una persona', () => {
  it.each(PIDEN)('deriva: «%s»', (t) => { expect(quiere(t)).toBe(true); });
  it.each(NO_PIDEN)('NEGADO, sigue al modelo: «%s»', (t) => { expect(quiere(t)).toBe(false); });
  it('tolera un valor que no es texto', () => { expect(quiere(undefined)).toBe(false); expect(quiere(null)).toBe(false); });
  it('hay al menos 15 casos de cada lado', () => { expect(PIDEN.length).toBeGreaterThanOrEqual(15); expect(NO_PIDEN.length).toBeGreaterThanOrEqual(15); });
});
