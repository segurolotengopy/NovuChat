/**
 * «PASAR SOLO SI ACEPTA» (botón de Andres, 28/12/2026): `Flujos/src/modulos/venta-digital/ofrecimiento-de-pase.js`. Un ofrecimiento con condición no es una promesa; el turno siguiente pasa solo si el cliente acepta o cumple la condición.
 * Datos neutros. 0 mensajes agregados.
 */
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any;
const O = cargarFuente<Record<string, Fn>>(
  ['carrito.js', 'montos-del-texto.js', 'detectores-de-venta.js', 'redaccion-ampliada.js', 'ofrecimiento-de-pase.js'].map((x) => join(RAIZ_REPO, 'Flujos/src/modulos/venta-digital', x)),
  ['opSinOfrecimientos', 'opRecuerdo', 'opDeFicha', 'opAcepta', 'opEsQuejaOPago', 'rxPrometeGestion'],
);
const PALABRAS = ['hola', 'tienda'];
const promete = (t: string, cliente = '¿qué precio tiene?'): boolean => O['rxPrometeGestion']!(O['opSinOfrecimientos']!(t, cliente, PALABRAS), PALABRAS);
const OFRECE = [
  'Si buscas compras al por mayor, te paso con nuestro equipo de recepción para cotizarte precios mayoristas según los productos y cantidades que busques.',
  'Si buscas compras por mayor, con precios mayoristas según cantidades, te paso con recepción.',
  'Si necesitas comprar en cantidad (para negocio), también vendemos al por mayor: te paso con nuestro equipo de recepción.',
  'Si quieres, te comunico con recepción.',
  'Si prefieres hablar con una persona del equipo, dímelo y te paso con recepción 😊',
  'Si tu espacio es muy grande, también te puedo pasar con nuestro equipo de recepción para evaluar otra opción.',
  'Si me dices a qué ciudad sería, te lo confirmo con recepción.',
  'El costo se confirma antes de pagar; si me dices a qué ciudad sería, te paso con recepción para confirmarte el monto exacto.',
  'Te paso con recepción si lo prefieres.',
  '¿Quieres que te pase con recepción?',
  'Si necesitas el equivalente en otra moneda, lo confirma nuestro equipo de recepción a la cotización del día.',
  'Si quieres el detalle, recepción te lo confirma.',
  '¿Te interesa alguno de estos o quieres que te pase con recepción para evaluar tu caso?',
];
const PROMETE = [
  'Te paso con recepción.',
  'Te paso con nuestro equipo de recepción para que te confirmen esa condición.',
  'Lo consulto y te aviso.',
  'Si necesitas el equivalente, recepción te escribirá.',
  'Si necesitas el equivalente, lo confirma recepción y te llamamos mañana.',
  'Sí, te paso con recepción.',
  'Si, te paso con recepción.',
  'Sí entiendo tu caso, te paso con recepción.',
  'También vendemos al por mayor: te paso con recepción para cotizarte precios mayoristas.',
  'Si quieres, te paso con recepción y te aviso mañana el precio.',
  'Si quieres, te paso con recepción para que te llamen hoy.',
  'Si quieres el modelo grande no hay problema, y como no figura su precio te paso con recepción.',
  'Si buscas por mayor, te paso con recepción. Mañana te confirmo el envío.',
  'Si buscas por mayor, te paso con recepción. Te paso con recepción ahora.',
];

describe('ofrecer con condición no es prometer', () => {
  it('sin el módulo, cada ofrecimiento con un pase pasaba (el defecto)', () => { expect(OFRECE.filter((t) => O['rxPrometeGestion']!(t, PALABRAS)).length).toBeGreaterThanOrEqual(10); });
  it('AFIRMA: el ofrecimiento no pasa en ese turno', () => { for (const t of OFRECE) expect(promete(t), t).toBe(false); });
  it('NEGADO: una promesa sin condición, o una junto a un ofrecimiento, sigue siendo promesa', () => { for (const t of PROMETE) expect(promete(t), t).toBe(true); });
  it('con lo que el cliente acaba de pedir, la condición ya se cumplió y pasa; NEGADO: si pide otra cosa, si solo pregunta, o si la condición es la ciudad', () => {
    const t = 'Si necesitas el equivalente en otra moneda, lo confirma nuestro equipo de recepción.';
    // «lo confirma recepción» lo reconoce como promesa la red del método libre (`vxPrometeGestion`), que mira lo que deja esta función: aquí se comprueba que la oración se queda o se aparta.
    const queda = (x: string, c = ''): boolean => O['opSinOfrecimientos']!(x, c, PALABRAS) === x;
    for (const c of ['¿me lo pasas en otra moneda?', 'necesito el precio en otra moneda']) expect(queda(t, c), c).toBe(true);
    for (const c of ['¿son nuevos?', 'quiero un parlante', '¿qué moneda usan?']) expect(queda(t, c), c).toBe(false);
    for (const x of ['El equivalente lo confirma nuestro equipo de recepción.', 'Sí, lo confirma nuestro equipo de recepción.', 'Si necesitas el equivalente, recepción te escribirá.']) expect(queda(x), x).toBe(true);
    expect(promete('Si me dices a qué ciudad sería, te lo confirmo con recepción.', 'quiero envío a mi ciudad')).toBe(false);
  });
  it('NEGADO: sin el dato, con una queja o un problema de pago, o con la condición ya cumplida, sigue pasando', () => {
    expect(promete('No tengo un dato confirmado sobre eso. Si quieres, te paso con recepción.')).toBe(true);
    expect(promete('No puedo confirmar ese plazo. Si quieres, te paso con recepción.')).toBe(true);
    for (const c of ['tengo una queja', 'mi equipo no funciona', 'nunca me llegó', 'ya pagué y no pasa nada', 'quiero la devolución']) expect(promete('Si quieres, te paso con recepción.', c), c).toBe(true);
    for (const c of ['¿precio por mayor?', 'necesito 20 unidades', 'es para mi negocio']) expect(promete('Si buscas por mayor, te paso con recepción.', c), c).toBe(true);
    expect(promete('Si buscas por mayor, te paso con recepción.', '¿hay un mínimo de unidades para comprar?')).toBe(false);
  });
});

describe('una despedida o una guía que nombra el equipo que se vende no es una promesa (textos reales, 28/12/2026)', () => {
  it('no pasa', () => {
    for (const t of ['¡Perfecto, que tengas un buen día! 😊 Cuando quieras retomar, aquí estaré para ayudarte a elegir tu equipo.', '¿Cuántos m² tiene el espacio que quieres climatizar? Así te recomiendo el equipo exacto.']) expect(promete(t, 'no, gracias'), t).toBe(false);
  });
  it('NEGADO: si otro hará algo, o la frase trae algo más, sigue siendo promesa', () => {
    for (const t of ['Te ayudará nuestro equipo de recepción.', 'Recepción te escribirá.', 'Ya te ayudan.', 'Aquí estará el equipo para ayudarte.', 'Aquí estaré para ayudarte a elegir con nuestro equipo.', 'Aquí estaré para ayudarte a elegir tu equipo con recepción.', 'Aquí estaré para ayudarte a elegir tu equipo y te aviso mañana.', 'Aquí estaré para ayudarte a elegir tu equipo y darte respuesta.', 'Así te recomienda el equipo de recepción.', 'Te recomiendo el equipo exacto y mañana te llamo.']) expect(promete(t, 'no, gracias'), t).toBe(true);
  });
});

const MAYOR = 'El precio es Bs 100. Si buscas por mayor, te paso con recepción.';
const acepta = (dicho: string, cliente: string, o = {}): boolean => O['opAcepta']!(O['opDeFicha']!(JSON.parse(JSON.stringify(O['opRecuerdo']!(dicho, PALABRAS)))), cliente, o);
describe('el turno siguiente', () => {
  it('sin ofrecimiento no hay recuerdo, y sin recuerdo un «sí» no pasa', () => {
    for (const t of ['El precio es Bs 100.', 'Te paso con recepción.', 'Con gusto.']) expect(O['opRecuerdo']!(t, PALABRAS)).toBeNull();
    for (const x of [null, undefined, 'si', {}, { f: 1, c: '' }]) expect(O['opAcepta']!(O['opDeFicha']!(x), 'sí', {})).toBe(false);
  });
  it('AFIRMA: acepta', () => { for (const c of ['sí', 'Si', 'dale', 'por favor', 'sí, por favor', 'claro', 'Sí gracias', 'ok', 'me gustaría', 'pásame', 'sí, para mi empresa']) expect(acepta(MAYOR, c), c).toBe(true); });
  it('AFIRMA: cumple la condición', () => {
    for (const c of ['sí, son 20 unidades', 'son 20 unidades', 'es por mayor', 'sí, 3 equipos', 'es para revender']) expect(acepta(MAYOR, c), c).toBe(true);
    const ciudad = 'Si me dices a qué ciudad sería, te lo confirmo con recepción.';
    expect(acepta(ciudad, 'Rafaela')).toBe(true);
    expect(acepta(ciudad, 'Buenos Aires', { nombraLugar: true, nombraPieza: true })).toBe(true);
    expect(acepta('Si tu espacio es muy grande, te paso con recepción.', 'es grande, unos 80 m²')).toBe(true);
  });
  it('NEGADO: rechaza, agradece, pregunta o pide otra cosa', () => {
    for (const c of ['no', 'no, gracias', 'gracias', 'ok gracias', 'todavía no', '¿qué garantía tiene?', 'cuánto cuesta el envío', 'sí, pero ¿cuánto cuesta?', 'claro, ¿y en azul?', 'quiero el de 12.000', 'sí, el precio del chico', 'muéstrame televisores', 'hola', '2 unidades', '👍']) expect(acepta(MAYOR, c), c).toBe(false);
    expect(acepta(MAYOR, 'sí, el parlante', { nombraPieza: true })).toBe(false);
    for (const c of ['hola', 'gracias', 'no, gracias', 'no por ahora', '¿qué garantía tiene?', 'quiero un televisor']) expect(acepta('Si me dices a qué ciudad sería, te lo confirmo con recepción.', c, { nombraPieza: /televisor/.test(c) }), c).toBe(false);
  });
  it('NEGADO: un «sí» que contesta otra pregunta no pasa; con «¿cuál…?» no hay a qué más contestar', () => {
    for (const t of [MAYOR + ' ¿Te interesa este equipo?', '¿Te interesa este equipo? ' + MAYOR, '¿Te interesa alguno o quieres que te pase con recepción?']) { expect(acepta(t, 'sí'), t).toBe(false); expect(acepta(t, 'sí, pásame con recepción'), t).toBe(true); }
    expect(acepta(MAYOR + ' ¿Te interesa este equipo?', 'sí, son 20 unidades')).toBe(true);
    expect(acepta(MAYOR + ' ¿Cuál prefieres?', 'sí')).toBe(true);
  });
});
