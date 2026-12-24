/**
 * Prueba real del 24/12/2026: «Ya no quiero ese pedido, cancélalo por favor» volvía a mandar el resumen y «Cancelar pedido» pasaba a recepción. «Cancelar» también es pagar (Bolivia): solo vacía sin ambigüedad y sin señal de pago;
 * en la duda se pregunta con dos botones. Los dos mercados; con el QR abierto y sin él. Teléfonos ficticios.
 */
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, CATALOGO, catalogoOk, conPedidoListo, crear, hablar, mTexto, mToque, modelo, panelConQr, sembrarEntrega, textos, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
const carritoDe = (m: Mund, tel: string): unknown[] => ((m.sd['casabermejo'] as Record<string, { carrito?: unknown[] }>)[tel]?.carrito ?? []);
const PIEZA_AR = { ...CATALOGO[1]!, moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
const libre = { base: { textoLibreParaTodos: 'true' } };

const conCarritoAr = (): Mund => {
  const m = crear({ ...libre, catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never), modeloDice: (() => modelo('Anotado.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] })) as Opciones['modeloDice'] });
  sembrarEntrega(m, ARGENTINO, { modo: 'Retiro en tienda' });
  hablar(m, ARGENTINO, mTexto('quiero una billetera'));
  return m;
};
const conCarritoBo = (): Mund => conPedidoListo({ ...libre });
const conQrBo = (): Mund => {
  const o: Opciones = { ...libre };
  const m = conPedidoListo(o);
  expect(hablar(m, ANA, mTexto('quiero pagar')).mensajes.map((x) => x.tipo)).toContain('image');
  o.panel = panelConQr(450);
  return m;
};

const ANULAN = ['Ya no quiero ese pedido, cancélalo por favor', 'ya no quiero este pedido', 'cancela mi pedido', 'Ya no lo quiero, cancélalo'];
const DUDAS = ['cancelar', 'Cancélalo por favor', 'quiero cancelar', 'Quiero cancelar el pedido', 'Cancelar pedido'];
const PAGOS = ['quiero cancelar el pedido con QR', 'ya cancelé', '¿cómo cancelo?', '¿puedo cancelar con tarjeta?', 'ya cancelé el pedido, mando el comprobante'];

for (const [nombre, hacer, tel] of [['BO con carrito', conCarritoBo, ANA], ['AR con carrito', conCarritoAr, ARGENTINO], ['BO con QR abierto', conQrBo, ANA]] as const) {
  describe(`cancelar · ${nombre}`, () => {
    for (const texto of ANULAN) {
      it(`AFIRMADA: «${texto}» vacía el pedido y no vuelve a mandar el resumen`, () => {
        const m = hacer();
        const t = hablar(m, tel, mTexto(texto));
        expect(carritoDe(m, tel)).toEqual([]);
        expect(textos(t).join('\n')).not.toMatch(/Confirmar pedido|confirmar tu pedido/i);
      });
    }
    for (const texto of DUDAS) {
      it(`DUDA: «${texto}» pregunta con dos botones y no toca el pedido`, () => {
        const m = hacer();
        const antes = carritoDe(m, tel).length;
        const t = hablar(m, tel, mTexto(texto));
        expect(t.mensajes).toHaveLength(1);
        expect(textos(t)[0]).toContain('¿Quieres anular tu pedido o pagarlo?');
        const carga = JSON.stringify(t.mensajes[0]!.payload);
        expect(carga).toContain('anular:si');
        expect(carga).toContain('anular:no');
        expect(carritoDe(m, tel)).toHaveLength(antes);
      });
    }
    for (const texto of PAGOS) {
      it(`NEGADA: «${texto}» no vacía ni pregunta si anular`, () => {
        const m = hacer();
        const antes = carritoDe(m, tel).length;
        const t = hablar(m, tel, mTexto(texto));
        expect(textos(t).join('\n')).not.toContain('anular tu pedido o pagarlo');
        expect(carritoDe(m, tel)).toHaveLength(antes);
      });
    }
    it('el botón «Anular pedido» vacía el pedido', () => {
      const m = hacer();
      hablar(m, tel, mTexto('cancelar'));
      hablar(m, tel, mToque('anular:si', 'Anular pedido'));
      expect(carritoDe(m, tel)).toEqual([]);
    });
    it('el botón «Pagar pedido» no anula: sigue el cobro', () => {
      const m = hacer();
      hablar(m, tel, mTexto('cancelar'));
      const t = hablar(m, tel, mToque('anular:no', 'Pagar pedido'));
      console.log('PAGAR', nombre, carritoDe(m, tel).length, JSON.stringify(textos(t)), t.mensajes.map((x) => x.tipo));
      expect(textos(t).join('\n')).not.toMatch(/Quité|anular tu pedido/);
    });
  });
}
