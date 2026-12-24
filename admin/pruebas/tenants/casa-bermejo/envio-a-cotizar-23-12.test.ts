/**
 * Auditoría de la comercial (23/12/2026), punto 4b: con el pedido YA confirmado (en Argentina, anotado y sin pieza en el carrito; en Bolivia, con el QR abierto), la pregunta por el costo del envío recibía «¿Qué producto buscas?».
 * Regla: el pedido sigue como está, lo cotiza recepción (un mensaje con el botón y un aviso, con freno de 30 minutos) y nunca se pregunta por un producto.
 * Mensajes por conversación al cliente: 0 agregados, 0 quitados. Teléfonos ficticios.
 */
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, CATALOGO, COMPROBANTE, ENVIO_BO, catalogoOk, crear, hablar, mTexto, mToque, modelo, panelConQr, sembrarEntrega, textos, type Opciones } from './mundo';

type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
const fichaDe = (m: Mund, tel: string): Rep => ((m.sd['casabermejo'] ?? {}) as Rep)[tel] ?? {};
const todo = (t: Turno): string => textos(t).join('\n') + '\n' + JSON.stringify(t.mensajes.map((x) => x.payload));
const PIEZA_AR = { ...CATALOGO[1]!, moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
const PROHIBIDO = /pago acreditado|pago verificado|recib[ií]mos? tu pago/i;
const NOTA = 'Tu pedido sigue anotado tal como está. El costo exacto del envío lo cotiza recepción.';
const PREGUNTAS = [
  '¿Cuánto cuesta el envío?',
  'cuanto me sale el envio a mi ciudad',
  '¿El envío cuánto sale?',
  '¿Cuánto sale puesto en Tartagal?',
  '¿Qué costo tiene enviarlo?',
  'precio del envío?',
];

function confirmadoAr(o: Opciones = {}): Mund {
  const m = crear({ catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never), modeloDice: (() => modelo('Con gusto, lo anoto.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] })) as Opciones['modeloDice'], medio: { clasificacion: COMPROBANTE }, ...o });
  hablar(m, ARGENTINO, mTexto('quiero una billetera'));
  hablar(m, ARGENTINO, mToque('entrega:envio', 'Envío'));
  sembrarEntrega(m, ARGENTINO, { modo: 'Envío', provincia: 'Salta', ciudad: 'Tartagal', direccion: 'Av. Uno 120', nombre: 'Ana Pérez', documento: '30123456', celular: ['11', '5555', '0101'].join('') });
  hablar(m, ARGENTINO, mTexto('quiero pagar'));
  return m;
}

describe('4b. Argentina: con el pedido anotado, el costo del envío lo cotiza recepción', () => {
  for (const pregunta of PREGUNTAS) {
    it(`AFIRMADA: «${pregunta}» → un mensaje, un aviso, el pedido anotado intacto y ninguna pregunta por un producto`, () => {
      const m = confirmadoAr();
      const antes = fichaDe(m, ARGENTINO);
      expect(antes['aliasEstado']).toBe('pedido');
      const t = hablar(m, ARGENTINO, mTexto(pregunta));
      expect(t.mensajes).toHaveLength(1);
      expect(t.avisos).toHaveLength(1);
      expect(todo(t)).toContain(NOTA);
      expect(todo(t)).not.toMatch(/¿Qué producto|Qué producto busca/);
      expect(todo(t)).not.toMatch(PROHIBIDO);
      expect(fichaDe(m, ARGENTINO)['aliasEstado']).toBe('pedido');
      expect(fichaDe(m, ARGENTINO)['aliasPedidoId']).toBe(antes['aliasPedidoId']);
      expect(fichaDe(m, ARGENTINO)['entrega']).toEqual(antes['entrega']);
      const otra = hablar(m, ARGENTINO, mTexto(pregunta));
      expect(otra.mensajes).toHaveLength(1);
      expect(otra.avisos).toHaveLength(0);
    });
  }

  it('NEGADA: «¿Hacen envíos?» con el pedido anotado no deriva ni pregunta qué producto', () => {
    const m = confirmadoAr();
    const t = hablar(m, ARGENTINO, mTexto('¿Hacen envíos?'));
    expect(t.mensajes).toHaveLength(1);
    expect(t.avisos).toHaveLength(0);
    expect(todo(t)).not.toContain(NOTA);
    expect(todo(t)).not.toMatch(/¿Qué producto/);
  });

  it('NEGADA: sin ningún pedido confirmado, la pregunta por el costo sigue como antes (sin aviso)', () => {
    const m = crear();
    hablar(m, ANA, mTexto('Hola'));
    const t = hablar(m, ANA, mTexto('¿Cuánto cuesta el envío?'));
    expect(t.avisos).toHaveLength(0);
    expect(todo(t)).not.toContain(NOTA);
  });
});

describe('4b. Bolivia: con el QR abierto, se deriva y el QR y el pedido quedan como estaban', () => {
  for (const pregunta of PREGUNTAS) {
    it(`AFIRMADA: «${pregunta}» → un mensaje con el recordatorio del QR y un aviso`, () => {
      const m = crear({ panel: panelConQr(450), entregaPrevia: ENVIO_BO, modeloDice: (() => modelo('Con gusto, lo anoto.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] })) as Opciones['modeloDice'] });
      hablar(m, ANA, mTexto('Hola'));
      const antes = JSON.stringify([fichaDe(m, ANA)['carrito'], fichaDe(m, ANA)['entrega']]);
      const t = hablar(m, ANA, mTexto(pregunta));
      expect(t.mensajes).toHaveLength(1);
      expect(t.avisos).toHaveLength(1);
      expect(todo(t)).toContain(NOTA);
      expect(todo(t)).toMatch(/QR/);
      expect(todo(t)).not.toMatch(PROHIBIDO);
      expect(JSON.stringify([fichaDe(m, ANA)['carrito'], fichaDe(m, ANA)['entrega']])).toBe(antes);
    });
  }
});
