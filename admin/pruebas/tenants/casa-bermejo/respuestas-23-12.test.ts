/**
 * Auditoría de la comercial (23/12/2026), puntos 4a, 6a, 6c y 6d. Mensajes por conversación al cliente: 0 agregados, 0 quitados. Teléfonos ficticios.
 * 4a: con una compra y una consulta en el mismo mensaje no salen dos respuestas pegadas sobre lo mismo. 6a: «el 130» con UNA sola pieza ofrecida. 6c: «gracias» con la charla ya empezada se despide.
 * 6d: «Cochabamba, oficina Zona Sur» adelantado cuenta como departamento y aclaración.
 */
import { describe, expect, it } from 'vitest';
import type { LlamadaDoble } from '../../lib/n8n-de-mentira';
import { ANA, catalogoOk, crear, hablar, mTexto, mToque, modelo, textoAlModelo, textos, type Opciones } from './mundo';

type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Mund = ReturnType<typeof crear>;
const ficha = (m: Mund): Rep => ((m.sd['casabermejo'] ?? {}) as Rep)[ANA] ?? {};
const P130 = { id: 'parlante-jbl-partybox-130', nombre: 'Parlante JBL PartyBox 130', descripcion: '200 W RMS.', area: 'Parlantes', moneda: 'BOB', activo: true, precio: 3500, precioCentavos: 350000, stock: 5, disponible: true };
const TCL = { ...P130, id: 'refrigerador-tcl-130-litros', nombre: 'Refrigerador TCL 130 litros', descripcion: 'Frío seco.', area: 'Refrigeración', precio: 2800, precioCentavos: 280000 };

describe('4a. una compra con una consulta en el mismo mensaje', () => {
  const conModelo = (texto: string): Mund => crear({ modeloDice: modelo(texto, { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] }) as Opciones['modeloDice'] });
  it('AFIRMADA: si el modelo ya contesta que sí envían, el dato fijo del comercio no sale además', () => {
    const m = conModelo('Anoté la billetera. Sí, enviamos a toda Bolivia por flota o transportadora.');
    hablar(m, ANA, mTexto('Hola'));
    const t = hablar(m, ANA, mTexto('quiero una billetera, hacen envíos?'));
    expect(t.mensajes).toHaveLength(1);
    expect((textos(t).join(' ').match(/enviamos/gi) ?? []).length).toBe(1);
  });
  it('NEGADA: si el modelo no contesta la consulta, sale el dato fijo (y no dos respuestas sobre lo mismo)', () => {
    const m = conModelo('Anoté la billetera. ¿Prefieres recojo o envío?');
    hablar(m, ANA, mTexto('Hola'));
    const t = hablar(m, ANA, mTexto('quiero una billetera, hacen envíos?'));
    expect(t.mensajes).toHaveLength(1);
    expect(textos(t)[0]).toMatch(/enviamos a toda Bolivia/i);
  });
});

describe('6a. con UNA sola pieza ofrecida o por el tema, «el 130» es esa', () => {
  const mundo = (): Mund => crear({
    catalogo: catalogoOk({}, [P130, TCL] as never), base: { textoLibreParaTodos: 'true' },
    modeloDice: (ll: LlamadaDoble) => (/cuánto|horario/i.test(textoAlModelo(ll)) ? modelo('El JBL PartyBox 130 está en Bs 3.500.', { lineas: [] }) : modelo('Listo.', { lineas: [] })),
  });
  it('AFIRMADA: preguntar por el PartyBox 130 → «quiero el 130» anota el parlante, no el refrigerador', () => {
    const m = mundo();
    hablar(m, ANA, mTexto('¿Cuánto cuesta el JBL PartyBox 130?'));
    hablar(m, ANA, mTexto('quiero el 130'));
    expect(ficha(m)['carrito']).toEqual([{ id: P130.id, cantidad: 1, detalle: '' }]);
  });
  it('NEGADA: una pregunta («¿el 130 qué potencia tiene?») no anota', () => {
    const m = mundo();
    hablar(m, ANA, mTexto('¿Cuánto cuesta el JBL PartyBox 130?'));
    hablar(m, ANA, mTexto('¿el 130 qué potencia tiene?'));
    expect(ficha(m)['carrito'] ?? []).toEqual([]);
  });
});

describe('6c. «gracias» con la charla ya empezada se despide', () => {
  for (const dice of ['Gracias', 'muchas gracias amigo', 'ok gracias por la info', 'gracias por la atención']) {
    it(`AFIRMADA: «${dice}» tras un saludo → despedida, sin menú ni modelo`, () => {
      const m = crear();
      hablar(m, ANA, mTexto('Hola'));
      const t = hablar(m, ANA, mTexto(dice));
      expect(t.mensajes).toHaveLength(1);
      expect(textos(t)[0]).toMatch(/De nada/);
    });
  }
  it('NEGADA: con carrito, «gracias» no se despide', () => {
    const m = crear({ modeloDice: modelo('Anoté la billetera.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] }) as Opciones['modeloDice'] });
    hablar(m, ANA, mTexto('quiero una billetera'));
    const t = hablar(m, ANA, mTexto('gracias'));
    expect(textos(t)[0]).not.toMatch(/De nada/);
  });
  it('NEGADA: «gracias, quiero la billetera» no es una despedida', () => {
    const m = crear();
    hablar(m, ANA, mTexto('Hola'));
    const t = hablar(m, ANA, mTexto('gracias, quiero una billetera'));
    expect(textos(t)[0]).not.toMatch(/De nada/);
  });
});

describe('6d. el departamento con su aclaración, adelantado', () => {
  const conPedido = (): Mund => {
    const m = crear({ modeloDice: modelo('Anoté la billetera.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] }) as Opciones['modeloDice'] });
    hablar(m, ANA, mTexto('quiero una billetera'));
    hablar(m, ANA, mToque('entrega:envio', 'Envío'));
    return m;
  };
  it('AFIRMADA: «Cochabamba, oficina Zona Sur» sin tocar la lista guarda el departamento, la ciudad y la aclaración', () => {
    const m = conPedido();
    hablar(m, ANA, mTexto('Cochabamba, oficina Zona Sur'));
    expect(ficha(m)['entrega']).toMatchObject({ departamento: 'dep:cb', ciudad: 'Cochabamba', aclaracion: 'oficina Zona Sur' });
  });
  for (const dice of ['Santa Cruz, Potosí', 'calle Cochabamba, oficina 3']) {
    it(`NEGADA: «${dice}» no fija un departamento`, () => {
      const m = conPedido();
      hablar(m, ANA, mTexto(dice));
      expect(ficha(m)['entrega']['departamento'] ?? '').toBe('');
    });
  }
});
