/**
 * Prueba real del 24/12/2026: con «Gracias» o una pregunta suelta salía el resumen completo cada vez. Visto el resumen, basta una línea del pendiente con sus botones; entero solo si el pedido cambia o el cliente va a confirmar.
 * Los dos mercados. 0 mensajes agregados. Teléfonos ficticios.
 */
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, CATALOGO, ENTREGA, catalogoOk, crear, hablar, mTexto, modelo, sembrarEntrega, textos, type Opciones } from './mundo';

const PIEZA_AR = { ...CATALOGO[1]!, moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
const PENDIENTE = 'Tu pedido sigue pendiente de confirmar: 1 × Billetera de cuero';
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
