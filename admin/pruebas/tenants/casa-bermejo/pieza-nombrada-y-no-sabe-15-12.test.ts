/**
 * Casa Bermejo, última revisión del 15/12/2026 (botón de Andres, «Quitarlas y seguir»): el cliente nombra una pieza y pregunta por la garantía o el envío, y el modelo contesta que no sabe.
 * El turno pasa con recepción (aviso y botón), con el texto del comercio antepuesto en el MISMO mensaje; nunca sale el «no sé» del modelo ni se pierde el pedido o el QR.
 */
import { describe, expect, it } from 'vitest';
import { ANA, BILLETERA, crear, hablar, mTexto, mToque, modelo, modeloSano, panelConQr, textos, type Opciones } from './mundo';

type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const J = (x: unknown): string => JSON.stringify(x);

/** Una billetera en el pedido (y el QR abierto si `qr`); después, el modelo contesta `dice`. */
function conPedido(qr: boolean, dice: string): ReturnType<typeof crear> {
  const sano = modeloSano((t) => ({ nombre: t }));
  let listo = false;
  const m = crear({ modeloDice: ((ll: never) => (listo ? modelo(dice, { lineas: BILLETERA }) : sano(ll))) as unknown as Opciones['modeloDice'] });
  hablar(m, ANA, mTexto('quiero una billetera'));
  if (qr) {
    hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
    const resumen = hablar(m, ANA, mTexto('Ana Pérez 4412345 71234567'));
    hablar(m, ANA, mToque(/"id":"(pedido:confirmar:[a-z0-9]+)"/.exec(resumen.mensajes.map((x) => J(x.payload)).join(' '))?.[1] ?? 'sin-boton', 'Confirmar pedido'));
    m.dobles['Traer configuración'] = () => panelConQr(450);
  }
  listo = true;
  return m;
}

describe('pieza nombrada + pregunta, y el modelo no sabe: recepción con el texto del comercio', () => {
  for (const qr of [false, true]) for (const dice of ['No tengo esa información.', 'No sé si tiene garantía.']) {
    for (const [frase, dato] of [['la billetera, ¿tiene garantía?', /Puedes comprar con tranquilidad/], ['la billetera, ¿hacen envíos a Oruro?', /Realizamos envíos a toda Bolivia|enviamos a Potosí, La Paz y a toda Bolivia/], ['billetera de cuero, ¿llega a Sucre?', /Realizamos envíos a toda Bolivia|enviamos a Potosí, La Paz y a toda Bolivia/]] as [string, RegExp][]) {
      it(`${qr ? 'con el QR abierto' : 'con pedido'}, «${dice}»: ${frase}`, () => {
        const m = conPedido(qr, dice);
        const ficha = (): Rep => (m.sd['casabermejo'] as Rep)[ANA];
        const qrAntes = ficha()['qrHastaMs'];
        if (qr) expect(qrAntes).toBeGreaterThan(0);
        const t = hablar(m, ANA, mTexto(frase));
        expect(t.avisos).toHaveLength(1);
        expect(t.mensajes).toHaveLength(1);
        expect(J(t.mensajes[0]!.payload)).toContain('cta_url');
        expect(textos(t).join(' ')).toMatch(dato);
        expect(textos(t).join(' ')).not.toMatch(/No sé si|No tengo esa|Qué producto buscas/);
        expect(ficha()['carrito']).toHaveLength(1);
        expect(ficha()['qrHastaMs']).toBe(qrAntes);
      });
    }
  }
});
