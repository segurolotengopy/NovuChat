/**
 * Casa Bermejo, bloque 2 (16/12/2026, botón de Andres «Sí, corrígelas»): lo que el comercio mostró en el grupo el 15/12 y lo visto en la prueba real del 16/12.
 *  1. «Asén envío a bueno aire» (con errores de tipeo) recibe el texto de envíos del comercio.
 *  2. «¿Cómo es el tema del pago?» mientras se piden los datos se contesta y se conserva el paso.
 *  3. «No anules mi pedido» no vacía el pedido, aunque el modelo devuelva la lista vacía.
 *  4. «Quiero 1 …, lo recojo en tienda» no vuelve a preguntar recojo o envío.
 *  5. «Retira en:» sale en su propio párrafo.
 */
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, BILLETERA, CATALOGO, catalogoOk, conPedidoListo, crear, hablar, mTexto, mToque, modelo, textos, type Opciones } from './mundo';

type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const CAT_AR = catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [{ ...CATALOGO[1], moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true }] as never);
const PIEZA = [{ id: CATALOGO[1]!.id, cantidad: 1 }];
const fichaDe = (m: ReturnType<typeof crear>, tel: string): Rep => (m.sd['casabermejo'] as Rep)[tel];

function enPaso(tel: string, datos: boolean, dice: string): ReturnType<typeof crear> {
  let n = 0;
  const m = crear({ ...(tel === ARGENTINO ? { catalogo: CAT_AR } : {}), modeloDice: (() => modelo(n++ === 0 ? 'Listo.' : dice, { lineas: PIEZA })) as unknown as Opciones['modeloDice'] });
  hablar(m, tel, mTexto('quiero ' + CATALOGO[1]!.nombre));
  if (datos) hablar(m, tel, mToque('entrega:retiro', 'Recojo en tienda'));
  expect(fichaDe(m, tel)['carrito']).toHaveLength(1);
  return m;
}

describe('envíos y pago, como los escribe un cliente real', () => {
  for (const [tel, pago] of [[ARGENTINO, /en pesos argentinos \(ARS\), el total antes del despacho, y lo coordina recepción/], [ANA, /El pago se hace con un QR/]] as [string, RegExp][]) for (const datos of [false, true]) {
    const donde = `${tel === ARGENTINO ? 'Argentina' : 'Bolivia'}, ${datos ? 'pidiendo los datos' : 'eligiendo la entrega'}`;
    for (const frase of ['Asén envío a bueno aire', 'hasen embios a Buenos Aires', 'Hacen envíos a Buenos Aires?']) it(`${donde}: «${frase}» → el texto de envíos, sin «solo dentro de Bolivia»`, () => {
      const m = enPaso(tel, datos, 'Por el momento realizamos envíos dentro de Bolivia.');
      const t = hablar(m, tel, mTexto(frase));
      expect(textos(t).join(' ')).toMatch(/toda Bolivia y a toda Argentina|enviamos a (?:Buenos Aires y a )?toda Argentina/);
      expect(textos(t).join(' ')).not.toMatch(/dentro de Bolivia/);
      // Punto 5 de la revisión del 19/12: el destino sale de lo que escribió el cliente, nunca «Buenos Aires» ni «Potosí, La Paz» por defecto.
      if (/bueno aire/.test(frase)) expect(textos(t).join(' ')).not.toMatch(/Potosí, La Paz/);
      expect(t.mensajes).toHaveLength(1);
      expect(fichaDe(m, tel)['carrito']).toHaveLength(1);
    });
    for (const frase of ['Como es el tema del pago?', 'cómo se paga', 'cuáles son las formas de pago?']) it(`${donde}: «${frase}» → cómo se paga, y sigue el paso`, () => {
      const m = enPaso(tel, datos, 'Algo del modelo.');
      const t = hablar(m, tel, mTexto(frase));
      expect(textos(t).join(' ')).toMatch(pago);
      expect(textos(t).join(' ')).toMatch(datos ? /Nombre completo/ : /recojo en tienda o envío|Retiro en tienda o Envío/i);
      expect(textos(t).join(' ')).not.toMatch(/acreditad|verificad|alias\s*(?:es|:)|alias\s+[\w-]+\.[\w.-]+/i);
      expect(t.avisos).toHaveLength(0);
      expect(t.mensajes).toHaveLength(1);
    });
  }
  it('Argentina: «¿aceptan transferencia?» se contesta; Bolivia, que cobra con QR, pasa con recepción', () => {
    expect(textos(hablar(enPaso(ARGENTINO, true, 'x'), ARGENTINO, mTexto('aceptan transferencia?'))).join(' ')).toMatch(/en pesos argentinos \(ARS\), el total antes del despacho, y lo coordina recepción/);   // Orden de Andres del 23/12/2026 (quitar el alias; el pago en Argentina lo coordina recepción)
    const t = hablar(enPaso(ANA, true, 'x'), ANA, mTexto('aceptan transferencia?'));
    expect(t.avisos).toHaveLength(1);
    expect(textos(t).join(' ')).not.toMatch(/en pesos argentinos/);
  });
});

describe('compuerta previa del 16/12: la pregunta del pago no tapa una compra ni un pedido del QR', () => {
  for (const frase of ['quiero también un llavero de llama, ¿cómo pago?', 'agrega un llavero de llama, como se paga?']) it(`«${frase}»: la pieza entra al pedido y el pago se contesta en el mismo mensaje`, () => {
    let n = 0;
    const llavero = CATALOGO.find((p) => /llavero/i.test(p.nombre))!;
    const m = crear({ modeloDice: (() => modelo('Listo.', { lineas: n++ === 0 ? BILLETERA : [...BILLETERA, { id: llavero.id, cantidad: 1 }] })) as unknown as Opciones['modeloDice'] });
    hablar(m, ANA, mTexto('quiero una billetera'));
    const t = hablar(m, ANA, mTexto(frase));
    expect(fichaDe(m, ANA)['carrito']).toHaveLength(2);
    expect(textos(t).join(' ')).toMatch(/El pago se hace con un QR/);
    expect(t.mensajes).toHaveLength(1);
  });
  it('con el pedido listo, «ok, que me mandes el qr para pagar» saca el QR, como antes', () => {
    const m = conPedidoListo();
    const t = hablar(m, ANA, mTexto('ok, que me mandes el qr para pagar'));
    expect(textos(t).join(' ')).not.toMatch(/El pago se hace con un QR que/);
    expect(JSON.stringify(t.mensajes)).toMatch(/"type":"image"/);
  });
  for (const frase of ['No, anula mi pedido', 'no. anula todo']) it(`«${frase}» sí vacía: la negación es del «no», no del verbo`, () => {
    let n = 0;
    const m = crear({ modeloDice: (() => modelo('Entendido.', { lineas: n++ === 0 ? BILLETERA : [] })) as unknown as Opciones['modeloDice'] });
    hablar(m, ANA, mTexto('quiero una billetera'));
    hablar(m, ANA, mTexto(frase));
    expect(fichaDe(m, ANA)['carrito']).toHaveLength(0);
  });
});

describe('el pedido y la entrega', () => {
  for (const frase of ['no anules mi pedido', '¿puedo anular mi pedido?']) it(`NEGADO: «${frase}» no vacía el pedido, aunque el modelo devuelva la lista vacía`, () => {
    let n = 0;
    const m = crear({ modeloDice: (() => modelo('Entendido.', { lineas: n++ === 0 ? BILLETERA : [] })) as unknown as Opciones['modeloDice'] });
    hablar(m, ANA, mTexto('quiero una billetera'));
    hablar(m, ANA, mTexto(frase));
    expect(fichaDe(m, ANA)['carrito']).toHaveLength(1);
  });
  it('«quiero una billetera, lo recojo en tienda»: no vuelve a preguntar; pide los datos y «Retira en:» va en su párrafo', () => {
    const m = crear({ modeloDice: (() => modelo('Listo.', { lineas: BILLETERA })) as unknown as Opciones['modeloDice'] });
    const t = hablar(m, ANA, mTexto('quiero una billetera, lo recojo en tienda'));
    expect(fichaDe(m, ANA)['entrega'].modo).toMatch(/retiro|recojo/i);
    expect(textos(t).join(' ')).toMatch(/Nombre completo/);
    expect(textos(t).join(' ')).not.toMatch(/celular Retira en/);
  });
  it('NEGADO: sin compra en el mensaje, un tramo suelto no elige el modo («Ana Pérez, lo recojo en tienda» con el pedido vacío)', () => {
    const m = crear({ modeloDice: (() => modelo('Listo.', { lineas: [] })) as unknown as Opciones['modeloDice'] });
    hablar(m, ANA, mTexto('Ana Pérez, lo recojo en tienda'));
    expect(fichaDe(m, ANA)['entrega']?.modo ?? '').toBe('');
  });
  it('NEGADO: una pregunta no elige el modo («quiero una billetera, ¿lo recojo en tienda?»)', () => {
    const m = crear({ modeloDice: (() => modelo('Listo.', { lineas: BILLETERA })) as unknown as Opciones['modeloDice'] });
    hablar(m, ANA, mTexto('quiero una billetera, ¿lo recojo en tienda?'));
    expect(fichaDe(m, ANA)['entrega'].modo ?? '').toBe('');
  });
});
