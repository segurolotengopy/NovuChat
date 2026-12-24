/**
 * Prueba real del 24/12/2026: con «Gracias» o una pregunta suelta salía el resumen completo cada vez. Visto el resumen, basta una línea del pendiente con sus botones; entero solo si el pedido cambia o el cliente va a confirmar.
 * Los dos mercados. 0 mensajes agregados. Teléfonos ficticios.
 */
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, CATALOGO, ENTREGA, catalogoOk, crear, hablar, mTexto, modelo, panelConQr, sembrarEntrega, textos, type Opciones } from './mundo';

const PIEZA_AR = { ...CATALOGO[1]!, moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
const PENDIENTE = 'Pedido pendiente de confirmar: 1 × Billetera de cuero';
const mundo = (mercado: string) => {
  let n = 0;
  const m = crear({ base: { textoLibreParaTodos: 'true' }, ...(mercado === 'AR' ? { catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never) } : {}),
    modeloDice: (() => (n++ === 0 ? modelo('Anotado.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] }) : modelo('Con gusto.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] }))) as Opciones['modeloDice'] });
  return m;
};

for (const [mercado, tel] of [['BO', ANA], ['AR', ARGENTINO]] as const) {
  describe(`resumen una sola vez (${mercado})`, () => {
    const armar = () => {
      const m = mundo(mercado);
      sembrarEntrega(m, tel, mercado === 'BO' ? ENTREGA : { modo: 'Retiro en tienda', nombre: 'Ana Pérez', documento: '30123456', celular: ['11', '5555', '0101'].join('') });
      const primero = hablar(m, tel, mTexto('quiero una billetera'));
      expect(JSON.stringify(primero.mensajes[0]!.payload)).toContain('Confirmar pedido');
      return m;
    };
    for (const suelto of ['Gracias', '¿es de cuero?']) {
      it(`AFIRMADA: «${suelto}» → respuesta y una línea del pendiente, con botones`, () => {
        const t = hablar(armar(), tel, mTexto(suelto));
        expect(t.mensajes).toHaveLength(1);
        expect(textos(t)[0]!.startsWith('Con gusto.')).toBe(true);
        expect(textos(t)[0]).toContain(PENDIENTE);
        expect(textos(t)[0]).not.toContain('Total:');
        expect(JSON.stringify(t.mensajes[0]!.payload)).toContain('Confirmar pedido');
      });
    }
    it('NEGADA: quien pide el resumen o va a confirmar lo recibe entero', () => {
      const t = hablar(armar(), tel, mTexto('quiero confirmar'));
      expect(textos(t)[0]).not.toContain(PENDIENTE);
    });
  });
}

const conRespuesta = (respuesta: string) => {
  const L = [{ id: 'billetera-cuero', cantidad: 1 }];
  const o: Opciones = { base: { textoLibreParaTodos: 'true' }, modeloDice: ((ll: unknown) => (JSON.stringify(ll).includes('PREGUNTA_FINAL') ? modelo(respuesta) : modelo('Anotado.', { lineas: L }))) as Opciones['modeloDice'] };
  const m = crear(o);
  sembrarEntrega(m, ANA, ENTREGA);
  expect(JSON.stringify(hablar(m, ANA, mTexto('quiero una billetera')).mensajes[0]!.payload)).toContain('Confirmar pedido');
  return { o, m };
};

describe('el pedido no cambia: sale la respuesta del modelo, sin afirmar un cambio que no se hizo', () => {
  it('AFIRMADA: el precio y el color salen aunque la oración nombre el envío', () => {
    const t = hablar(conRespuesta('Cuesta Bs 450 (el envío se suma aparte). Es de cuero curtido.').m, ANA, mTexto('¿Qué color tiene? PREGUNTA_FINAL'));
    expect(textos(t)[0]).toContain('Bs 450');
    expect(textos(t)[0]).toContain('Es de cuero curtido.');
    expect(textos(t)[0]).toContain('Pedido pendiente de confirmar: 1 × Billetera de cuero');
  });
  for (const dicho of ['Entendido, cancelo tu pedido.', 'Listo, agregué otra billetera a tu pedido.', 'Tu pedido queda cancelado.']) {
    it(`NEGADA: «${dicho}» no sale si el carrito no cambió`, () => {
      const t = hablar(conRespuesta(dicho).m, ANA, mTexto('mmm PREGUNTA_FINAL'));
      expect(textos(t).join('\n')).not.toContain(dicho);
    });
  }
  it('con el QR vigente, «Gracias» recibe la respuesta del modelo, sin el resumen', () => {
    const { o, m } = conRespuesta('¡Gracias a ti!');
    expect(hablar(m, ANA, mTexto('quiero pagar')).mensajes.map((x) => x.tipo)).toContain('image');
    m.dobles['Traer configuración'] = () => panelConQr(450);
    const t = hablar(m, ANA, mTexto('Gracias PREGUNTA_FINAL'));
    expect(textos(t).join('\n')).not.toContain('Este es el resumen');
    expect(textos(t)[0]).toContain('¡Gracias a ti!');
  });
});
