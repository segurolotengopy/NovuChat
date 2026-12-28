/**
 * `rxPrometeGestion` / `rxClaseDeOracion` (`Flujos/src/modulos/venta-digital/redaccion-ampliada.js`): tres falsos positivos de la «gestión por su forma» vistos en la batería de 60 casos con Haiku real
 * (21/12/2026). Una oración que es gestión hace pasar el turno con recepción (aviso + botón + «Ya avisé a recepción…»); estas no prometen nada y el cliente recibía igual el pase.
 *   1. «… y luego el X a N» ENUMERA (lo más económico, y luego el siguiente): no es un plazo. «luego» sigue siendo plazo sin «y» delante y con «y luego» + otra cosa.
 *   2. Verbos de GUSTO («¿qué equipo te interesa?», «¿qué color del Viajero te gusta?», «¿cuál te llamó la atención?»): el sujeto es la cosa que gusta, no alguien que actúa hacia el cliente.
 *   3. «enviarte a Mendoza», «los envíos a Mendoza»: tras un verbo que lleva el equipo al cliente, «a» + mayúscula es un lugar, no una persona.
 * Datos neutros (ningún comercio real). Mensajes por conversación: 0 agregados (se QUITAN pases a recepción que no correspondían).
 */
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any;
const f = (r: string): string => join(RAIZ_REPO, 'Flujos', r);
const R = cargarFuente<Record<string, Fn>>(
  [f('src/modulos/venta-digital/carrito.js'), f('src/modulos/venta-digital/montos-del-texto.js'), f('src/modulos/venta-digital/detectores-de-venta.js'), f('src/modulos/venta-digital/redaccion-ampliada.js')],
  ['rxPrometeGestion', 'rxClaseDeOracion'],
);
const PALABRAS = ['hola', 'tienda'];
const gestion = (t: string): boolean => R['rxPrometeGestion']!(t, PALABRAS);

describe('«y luego el …» enumera: no es un plazo', () => {
  it('AFIRMADA: «lo más económico es el X, y luego el Y a N» no es una gestión (antes pasaba con recepción)', () => {
    for (const t of [
      'Lo más económico en 12.000 BTU es el Aire Marca Uno On/Off a 458.000 ARS, y luego el Aire Marca Uno Inverter a 616.000 ARS.',
      'El más barato es el modelo chico, y luego la versión grande a Bs 4.200.',
      'Primero va el de 12.000 BTU y luego los de 18.000 BTU, de menor a mayor precio.',
    ]) expect(gestion(t), t).toBe(false);
  });
  it('NEGADA: «luego» como plazo sigue siendo una gestión (sin «y» delante, o «y luego» con un verbo o un tercero detrás)', () => {
    for (const t of [
      'Te aviso luego.', 'Luego te confirmo el envío.', 'Te paso luego el detalle.', 'Luego el equipo te confirma.', 'y luego te paso el costo del envío',
      'Elige el modelo y luego coordinamos la entrega.', 'Elige el modelo y luego el lunes te confirmo el envío.', 'y luego un asesor te escribe.', 'y luego la tienda te confirma el costo.',
    ]) expect(gestion(t), t).toBe(true);
  });
});

describe('verbos de gusto: el sujeto es la cosa, no alguien que actúa', () => {
  it('AFIRMADA: «¿qué equipo te interesa?», «¿qué color del Viajero te gusta?», «¿cuál te llamó la atención?» no son una gestión', () => {
    for (const t of [
      '¿Qué equipo te interesa?', 'Cuéntame qué equipo te interesa y te ayudo con precios y datos.', 'Para ayudarte mejor, ¿qué equipo te interesa?',
      '¿Y cuál color del Viajero te gusta?', '¿Cuál te llamó la atención en el Live?', '¿Qué modelo le conviene más?', 'Dime qué equipo te sirve para tu sala.',
    ]) expect(gestion(t), t).toBe(false);
  });
  it('AFIRMADA: «Si me dices cuál te llamó la atención, te paso los precios…» (crudo de Haiku, CB-46): «atención» no es un tercero que actúa', () => {
    expect(gestion('Si me dices cuál te llamó la atención, te paso los precios y las características.')).toBe(false);
  });
  it('NEGADA: un tercero que ACTÚA hacia el cliente sigue siendo una gestión (el equipo, recepción, un nombre)', () => {
    for (const t of [
      'El equipo te confirma el costo del envío.', 'Recepción te escribe mañana.', 'El encargado te llama.', 'Así Carla te avisa cuando llegue.',
      'Te atiende el encargado.', 'Te atiende la atención al cliente.', 'Te llamo luego.', 'Así Carla te agradece la compra.', 'El equipo te agradece y te escribe.', 'La atención te llama luego.', 'El encargado de la atención te escribe.',
    ]) expect(gestion(t), t).toBe(true);
  });
});

describe('«enviarte a Mendoza»: tras un verbo que lleva el equipo al cliente, «a» + mayúscula es un lugar', () => {
  it('AFIRMADA: «Para enviarte a Mendoza, también te puedo contar cómo funcionan los envíos…» (crudo de Haiku, CB-46) no es una gestión', () => {
    for (const t of ['Para enviarte a Mendoza, también te puedo contar cómo funcionan los envíos a Argentina.', 'Si quieres, te puedo contar cuánto tarda; los envíos a Mendoza salen por Andreani.']) expect(gestion(t), t).toBe(false);
  });
  it('NEGADA: con una persona sigue siendo una gestión («puedo pasarte con Carla», «puedo enviarle a Carla tu consulta», «le envío a Carla tu consulta»)', () => {
    for (const t of ['Puedo pasarte con Carla.', 'Puedo enviarle a Carla tu consulta.', 'Le envío a Carla tu consulta y te escribe.', 'Puedo consultarlo a Carla.']) expect(gestion(t), t).toBe(true);
  });
});

// Prueba real por WhatsApp del 21/12/2026: «Tu pedido es … (el precio es del equipo; el envío se suma aparte y se confirma antes de pagar)» pasó con recepción en medio del cierre:
// «equipo» era el APARATO, no una persona del comercio.
describe('«el precio es del equipo»: el equipo que se vende no es una persona', () => {
  it('AFIRMADA: las formas del aparato no son una gestión', () => {
    for (const t of [
      'Tu pedido es el parlante negro, con precio de Bs 4.200 (el precio es del equipo; el envío se suma aparte y se confirma antes de pagar).',
      'Tu pedido es el parlante (el precio corresponde al equipo).', 'Tu pedido es el televisor; el precio del equipo no incluye la instalación.',
    ]) expect(gestion(t), t).toBe(false);
  });
  it('NEGADA: el equipo del comercio que actúa sigue siendo una gestión, también junto al aparato', () => {
    for (const t of [
      'El equipo te confirma el costo del envío.', 'El precio es del equipo y tu pedido lo revisa el equipo de recepción.', 'Tu pedido lo confirma el equipo de ventas.',
    ]) expect(gestion(t), t).toBe(true);
  });
});
