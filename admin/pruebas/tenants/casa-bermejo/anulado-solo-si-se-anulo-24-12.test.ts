/** 24/12/2026 (botón de Andres): el cliente solo lee «anulado» o «cancelado» cuando el código anuló en ese turno. Las afirmaciones cortas con pregunta reciben respuesta. Teléfonos ficticios. */
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, CATALOGO, catalogoOk, conPedidoListo, crear, hablar, mTexto, modelo, panelConQr, sembrarEntrega, textos, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
const libre = { base: { textoLibreParaTodos: 'true' } };
const carrito = (m: Mund): number => ((m.sd['casabermejo'] as Record<string, { carrito?: unknown[] }>)[ANA]?.carrito ?? []).length;
const ORDENA = 'Despreocúpate, el pedido anterior queda anulado.';
const AFIRMA = /(?<!no (?:está |quedó )?)\b(?:anulad|cancelad)[oa]\b|queda sin efecto|Quité|anulé/i;

/** `sin`: pedido sin entrega; `listo`: pedido completo; `qr`: con el QR abierto. En el turno bajo prueba el modelo dice `dice`. */
const mundo = (estado: 'sin' | 'listo' | 'qr', dice: string): Mund => {
  let ya = false;
  const modeloDice = (() => (ya ? modelo(dice) : modelo('Buena elección.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] }))) as Opciones['modeloDice'];
  let m: Mund;
  if (estado === 'sin') { m = crear({ ...libre, modeloDice }); hablar(m, ANA, mTexto('quiero una billetera')); } else m = conPedidoListo({ ...libre, modeloDice });
  if (estado === 'qr') { expect(hablar(m, ANA, mTexto('quiero pagar')).mensajes.map((x) => x.tipo)).toContain('image'); m.dobles['Traer configuración'] = () => panelConQr(450); }
  expect(carrito(m)).toBe(1);
  ya = true;
  return m;
};

for (const estado of ['sin', 'listo', 'qr'] as const) {
  describe(`sin anular no se dice anulado (${estado})`, () => {
    for (const texto of ['mi esposo cancela el pedido', '¿cuándo se cancela el pedido?', '¿Se cancela el pedido al recoger?', 'mejor lo pienso']) {
      for (const dice of [ORDENA, `Claro. ${ORDENA} La billetera es de cuero.`, 'Tu pedido queda sin efecto.', 'Listo, cancelamos tu pedido.', 'Entendido, la compra quedó cancelada.', 'Ya quedó registrada tu solicitud de cancelación.']) {
        it(`«${texto}» con el modelo diciendo «${dice}»`, () => {
          const m = mundo(estado, dice);
          const x = textos(hablar(m, ANA, mTexto(texto))).join('\n');
          expect(carrito(m)).toBe(1);
          expect(x).not.toMatch(AFIRMA);
        });
      }
    }
    for (const dice of ['¿Quieres anular tu pedido?', 'Tu pedido no está anulado.', 'La pintura es anulable.']) {
      it(`NEGADA: «${dice}» sigue saliendo o la contesta el código sin afirmar`, () => {
        const x = textos(hablar(mundo('sin', dice), ANA, mTexto('mi esposo cancela el pedido'))).join('\n');
        if (!dice.startsWith('¿')) expect(x).toContain(dice);
      });
    }
  });
}

describe('«ya no lo quiero»', () => {
  for (const estado of ['sin', 'listo'] as const) {
    it(`${estado}: sin QR, pregunta con los dos botones y no toca el pedido`, () => {
      const m = mundo(estado, ORDENA);
      const x = textos(hablar(m, ANA, mTexto('ya no lo quiero'))).join('\n');
      expect(x).toContain('¿Quieres anular tu pedido o pagarlo?');
      expect(carrito(m)).toBe(1);
    });
  }
  it('con QR abierto se anula de verdad y ahí sí lo dice', () => {
    const m = mundo('qr', ORDENA);
    expect(textos(hablar(m, ANA, mTexto('ya no lo quiero'))).join('\n')).toMatch(/anulé/);
    expect(carrito(m)).toBe(0);
  });
});

describe('«anula mi pedido y dime qué televisores de 55 tienen»: anula y contesta', () => {
  const dice = `${ORDENA} En 55 pulgadas tenemos el LG NanoCell, con 24 meses de garantía.`;
  for (const estado of ['sin', 'listo', 'qr'] as const) {
    it(estado, () => {
      const m = mundo(estado, dice);
      const t = hablar(m, ANA, mTexto(estado === 'qr' ? 'anula mi pedido y dime qué billeteras tienen' : 'anula mi pedido y dime qué televisores de 55 tienen'));
      const x = textos(t).join('\n');
      console.log('ANULA', estado, JSON.stringify(x));
      expect(carrito(m)).toBe(0);
      expect(x).toMatch(estado === 'qr' ? /billetera de cuero.*450|450/is : /LG NanoCell/);
      expect(x).not.toContain('pedido anterior queda anulado');
    });
  }
});

describe('una afirmación corta con pregunta recibe la respuesta, no el resumen', () => {
  const RESP = 'La garantía es de 6 meses, en color café.';
  for (const texto of ['ok, ¿qué garantía tiene?', 'está bien, ¿y qué garantía tiene?', 'correcto, y que garantia tiene', 'de acuerdo. ¿Tiene garantía?', 'adelante, ¿qué colores hay?']) {
    it(texto, () => {
      const x = textos(hablar(mundo('listo', RESP), ANA, mTexto(texto))).join('\n');
      expect(x).toMatch(/garant/i);   // la del modelo, o el dato del comercio si el código ya la sabe
      expect(x).not.toContain('¿Quieres confirmar tu pedido?');
      expect(x).not.toContain('\n\n\n');
      expect(x).toContain('Pedido pendiente de confirmar');
    });
  }
  for (const texto of ['ok', 'está bien', '¿mis datos están bien?']) {
    it(`NEGADA: «${texto}» muestra el resumen`, () => {
      const x = textos(hablar(mundo('listo', 'Con gusto.'), ANA, mTexto(texto))).join('\n');
      expect(x).not.toContain('Pedido pendiente de confirmar');
    });
  }
});

describe('lo que midió Haiku', () => {
  it('«quedó sin efecto» detrás de «No hay problema,» también se quita', () => {
    const x = textos(hablar(mundo('sin', 'Listo. No hay problema, quedó sin efecto.'), ANA, mTexto('mi esposo cancela el pedido'))).join('\n');
    expect(x).not.toContain('sin efecto');
  });
  it('«anula mi pedido y dime qué televisores de 55 tienen» vacía aunque el modelo repita la línea', () => {
    const n = crear({ ...libre, modeloDice: modelo('En 55 pulgadas tenemos el LG NanoCell.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] }) });
    hablar(n, ANA, mTexto('quiero una billetera'));
    const x = textos(hablar(n, ANA, mTexto('anula mi pedido y dime qué televisores de 55 tienen'))).join('\n');
    expect(carrito(n)).toBe(0);
    expect(x).toContain('LG NanoCell');
  });
});

describe('AR con el pedido anotado: «ya no lo quiero» avisa a recepción y no se da por anulado', () => {
  it('aviso y «la anulación la confirma recepción»', () => {
    const PIEZA = { ...CATALOGO[1]!, moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
    const m = crear({ ...libre, catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA] as never), modeloDice: modelo('Entendido.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] }) });
    sembrarEntrega(m, ARGENTINO, { modo: 'Retiro en tienda', nombre: 'Ana Pérez', documento: '30123456', celular: ['11', '5555', '0101'].join('') });
    hablar(m, ARGENTINO, mTexto('quiero una billetera'));
    expect(textos(hablar(m, ARGENTINO, mTexto('quiero pagar')))[0]).toContain('Anoté tu pedido');
    const t = hablar(m, ARGENTINO, mTexto('ya no lo quiero'));
    expect(textos(t)[0]).toContain('la anulación la confirma recepción');
    expect(t.avisos).toHaveLength(1);
  });
});
