/**
 * 24/12/2026: «¿Cómo pago?» con el pedido ya confirmado volvía a pedir modelo y entrega. Argentina: lo coordina recepción, con botón. Bolivia con el QR abierto: el QR ya enviado, sin pedir confirmar otra vez.
 * 0 mensajes al cliente agregados. Teléfonos ficticios.
 */
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, CATALOGO, catalogoOk, conPedidoListo, crear, hablar, mTexto, mToque, modelo, panelConQr, sembrarEntrega, textos, type Opciones } from './mundo';

const PIEZA_AR = { ...CATALOGO[1]!, moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
const PREGUNTAS = ['¿Cómo pago?', 'como puedo pagar', '¿Cuál es la forma de pago?'];
const linea = () => modelo('Anotado.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] });

describe('AR · pedido anotado', () => {
  for (const pregunta of PREGUNTAS) {
    it(`AFIRMADA: «${pregunta}» → recepción con botón, sin modelo ni pedir datos`, () => {
      const m = crear({ base: { textoLibreParaTodos: 'true' }, catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never), modeloDice: linea as Opciones['modeloDice'] });
      hablar(m, ARGENTINO, mTexto('quiero una billetera'));
      sembrarEntrega(m, ARGENTINO, { modo: 'Retiro en tienda', nombre: 'Ana Pérez', documento: '30123456', celular: ['11', '5555', '0101'].join('') });
      expect(textos(hablar(m, ARGENTINO, mTexto('quiero pagar')))[0]).toContain('Anoté tu pedido');
      const t = hablar(m, ARGENTINO, mTexto(pregunta));
      expect(t.mensajes).toHaveLength(1);
      expect(textos(t)[0]).toContain('Tu pedido ya está anotado. El pago es en pesos argentinos y lo coordina recepción.');
      expect(textos(t)[0]).not.toMatch(/¿Cómo prefieres|Confirmar pedido/);
      expect(t.mensajes[0]!.payload).toHaveProperty('type', 'interactive');
      expect(t.avisos).toHaveLength(1);
    });
  }
});

describe('BO · QR abierto', () => {
  const abierto = () => {
    const o: Opciones = { base: { textoLibreParaTodos: 'true' } };
    const m = conPedidoListo(o);
    const id = 'confirmar';
    const r = hablar(m, ANA, mTexto('quiero pagar'));
    const boton = JSON.stringify(r.mensajes[0]!.payload).match(/"id":"([^"]*)","title":"Confirmar pedido"/);
    hablar(m, ANA, mToque(boton ? boton[1]! : id, 'Confirmar pedido'));
    o.panel = panelConQr(450);
    return m;
  };
  for (const pregunta of PREGUNTAS) {
    it(`AFIRMADA: «${pregunta}» → el QR ya enviado, sin confirmar de nuevo`, () => {
      const t = hablar(abierto(), ANA, mTexto(pregunta));
      expect(t.mensajes).toHaveLength(1);
      expect(textos(t)[0]).toContain('El pago es con el QR que ya te envié por este chat.');
      expect(textos(t)[0]).not.toMatch(/Confirmar pedido|recibimos|acreditad|verificad/i);
      expect(t.avisos).toHaveLength(0);
    });
  }
  it('NEGADA: sin QR abierto, no habla de un QR ya enviado', () => {
    const t = hablar(crear({ base: { textoLibreParaTodos: 'true' } }), ANA, mTexto('¿Cómo pago?'));
    expect(textos(t)[0]).not.toContain('que ya te envié');
  });
});
