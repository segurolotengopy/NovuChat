/**
 * B10 y B13 (primer caso) de la auditoría de venta (14/12/2026), 15/12/2026.
 *  - B10: un mensaje con VARIOS productos separados por puntos o saltos de línea («precio de parlantes .bicicletas. tv 55tcl») responde por cada categoría y dice lo que no figura, en el MISMO mensaje y sin modelo.
 *    Una cifra de un modelo («55tcl») ya no anula la consulta cuando el mensaje trae varios tramos; con un dato de entrega pendiente, sí (una dirección no es un pedido de catálogo).
 *  - B13: la pieza que el código OFRECIÓ no entra al pedido si el cliente solo PREGUNTA («¿cuántos watts tiene?»); con un verbo de compra o un asentimiento, sí.
 * Mensajes por conversación: 0 agregados. Se prueba NEGANDO.
 */
import { describe, expect, it } from 'vitest';
import { electro } from './catalogo-electro';
import { ANA, catalogoOk, crear, hablar, mLista, mTexto, mToque, modelo, modeloSano, textos, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const fichaDe = (m: Mund): Rep => ((m.sd['casabermejo'] ?? {}) as Rep)[ANA] ?? {};
const conModelo = (t: Turno): boolean => t.ejecutados.has('Conversar con el modelo');
const CAT = catalogoOk({}, electro());

describe('B10: varios productos en un mensaje', () => {
  it('«precio de parlantes .bicicletas. tv 55tcl» con el pedido vacío: va al modelo (Silvana prevalece, 18/12/2026) y, si su texto no pasa, un mensaje con Parlantes, Televisores y «"bicicletas"» (no figura)', () => {
    const m = crear({ catalogo: CAT, modeloDice: modelo('No encuentro eso en nuestro catálogo.') });   // desde el 18/12/2026 va primero al modelo (Silvana prevalece); su texto no pasa y responde el código, como antes
    const t = hablar(m, ANA, mTexto('precio de parlantes .bicicletas. tv 55tcl'));
    const cuerpo = textos(t).join(' ') + JSON.stringify(t.mensajes.map((x) => x.payload));
    expect(t.mensajes).toHaveLength(1);
    expect(cuerpo).toMatch(/PARLANTE/);
    expect(cuerpo).toMatch(/TELEVISOR/);
    expect(cuerpo).toMatch(/bicicletas/);
    expect(conModelo(t)).toBe(true);
  });
  it('NEGADO: «quiero 2 aires, 1 tv» sigue con el modelo (es un pedido)', () => {
    const m = crear({ catalogo: CAT, modeloDice: modelo('Con gusto.') });
    const t = hablar(m, ANA, mTexto('quiero 2 aires, 1 tv'));
    expect(conModelo(t)).toBe(true);
  });
  it('NEGADO: «tv 55» en un solo tramo queda como estaba (la cifra anula la consulta de catálogo)', () => {
    const m = crear({ catalogo: CAT, modeloDice: modelo('Con gusto.') });
    const t = hablar(m, ANA, mTexto('tv 55'));
    expect(conModelo(t)).toBe(true);
  });
  it('NEGADO: con la ciudad pendiente, «Santa Cruz, calle 12» se guarda como dato, sin lista de catálogo', () => {
    const m = crear({ modeloDice: modeloSano((t) => ({ nombre: t })) as Opciones['modeloDice'] });
    hablar(m, ANA, mTexto('quiero una billetera'));
    hablar(m, ANA, mToque('entrega:envio', 'Envío'));
    hablar(m, ANA, mLista('dep:sc', 'Santa Cruz'));
    const t = hablar(m, ANA, mTexto('Santa Cruz, calle 12'));
    expect(fichaDe(m)['entrega']['ciudad']).toBe('Santa Cruz');
    expect(textos(t).join(' ')).not.toMatch(/no figura/);
  });
});

describe('B13 (primer caso): lo ofrecido no se empuja al pedido ante una pregunta', () => {
  /** Ofrece UNA pieza (la coincidencia de «parlante sony») y deja que el modelo proponga su id en el turno siguiente. */
  const ofrecida = (): { m: Mund; id: string } => {
    const items = electro();
    const id = String(items.find((x) => /PARLANTE BLUETOOTH SONY/.test(String(x['nombre'])))?.['id']);
    const m = crear({ catalogo: CAT, modeloDice: ((ll: never) => modelo('Tiene 20 W.', { lineas: [{ id, cantidad: 1 }] })) as Opciones['modeloDice'] });
    m.sd['casabermejo'] = { [ANA]: { ultimoMs: m.ahora() - 1000, ultimoMensajeMs: m.ahora() - 1000, pasoPedido: true, ofrecidos: [id] } };
    return { m, id };
  };
  for (const pregunta of ['¿cuántos watts tiene?', '¿realizan envíos a Tarija?']) {
    it(`«${pregunta}» con una pieza ofrecida y el modelo proponiéndola: el carrito queda vacío`, () => {
      const { m } = ofrecida();
      hablar(m, ANA, mTexto(pregunta));
      expect(fichaDe(m)['carrito'] ?? []).toEqual([]);
    });
  }
  for (const frase of ['sí, ese', 'quiero ese', '¿me lo llevo?']) {
    it(`NEGADO: «${frase}» sí la agrega`, () => {
      const { m, id } = ofrecida();
      hablar(m, ANA, mTexto(frase));
      expect((fichaDe(m)['carrito'] as Rep[]).map((l) => l.id)).toEqual([id]);
    });
  }
});

describe('compuerta del 15/12/2026: la compra y la pregunta del mismo mensaje se atienden las dos', () => {
  for (const [frase, dato] of [['quiero una billetera, ¿hacen envíos a Tarija?', /Realizamos envíos a toda Bolivia|enviamos a Potosí, La Paz y a toda Bolivia/], ['¿Hacen envíos a Tarija? quiero una billetera', /Realizamos envíos a toda Bolivia|enviamos a Potosí, La Paz y a toda Bolivia/], ['¿es seguro? quiero comprar la billetera', /Puedes comprar con tranquilidad/], ['¿Tienen garantía las billeteras? quiero 2', /Puedes comprar con tranquilidad/], ['me interesa la billetera, ¿envían a Oruro?', /Realizamos envíos a toda Bolivia|enviamos a Potosí, La Paz y a toda Bolivia/], ['la billetera, ¿hacen envíos?', /Realizamos envíos a toda Bolivia|enviamos a Potosí, La Paz y a toda Bolivia/], ['2 billeteras, ¿envían a Potosí?', /Realizamos envíos a toda Bolivia|enviamos a Potosí, La Paz y a toda Bolivia/], ['Hola, me gustaría la billetera de cuero, ¿tienen garantía?', /Puedes comprar con tranquilidad/]] as [string, RegExp][]) {
    it(`«${frase}»: un mensaje con el dato, y la pieza en el pedido`, () => {
      const m = crear({ modeloDice: modeloSano((t) => ({ nombre: t })) as Opciones['modeloDice'] });
      const t = hablar(m, ANA, mTexto(frase));
      expect((fichaDe(m)['carrito'] as Rep[]).map((l) => l['id'])).toEqual(['billetera-cuero']);
      expect(t.mensajes).toHaveLength(1);
      expect(textos(t).join(' ') + JSON.stringify(t.mensajes[0]!.payload)).toMatch(dato);
    });
  }
  it('con un pedido en curso, «y un llavero, ¿tiene garantía?» suma el llavero y responde la garantía', () => {
    let n = 0;
    const m = crear({ modeloDice: (() => modelo('Listo.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }, ...(n++ === 0 ? [] : [{ id: 'llavero-llama', cantidad: 1 }])] })) as unknown as Opciones['modeloDice'] });
    hablar(m, ANA, mTexto('quiero una billetera'));
    const t = hablar(m, ANA, mTexto('y un llavero, ¿tiene garantía?'));
    expect((fichaDe(m)['carrito'] as Rep[]).map((l) => l['id']).sort()).toEqual(['billetera-cuero', 'llavero-llama']);
    expect(textos(t).join(' ') + JSON.stringify(t.mensajes[0]!.payload)).toMatch(/Puedes comprar con tranquilidad/);
  });
  it('«Hola, el tv de 55" cuánto cuesta»: lo atiende el modelo, no la lista genérica', () => {
    const m = crear({ catalogo: CAT, modeloDice: modelo('Con gusto.') });
    expect(conModelo(hablar(m, ANA, mTexto('Hola, el tv de 55" cuánto cuesta')))).toBe(true);
  });
});
