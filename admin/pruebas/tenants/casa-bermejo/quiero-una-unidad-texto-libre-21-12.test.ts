/**
 * «QUIERO 1 UNIDAD» TRAS EL TEXTO LIBRE DEL MODELO (recorrido de Silvana, 21/12/2026). Mensajes por conversación: 0 agregados, 0 quitados.
 *
 * Con el texto libre encendido (`textoLibreParaTodos`, como está en producción), el cliente pregunta por una pieza, el modelo contesta nombrándola con su precio
 * («¡Sí! La Billetera de cuero está en Bs 450. ¿Cuántas unidades quieres?») y el cliente responde «quiero 1 unidad». El código solo acepta la línea del modelo si el
 * cliente NOMBRA la pieza o si la pieza fue OFRECIDA en el turno anterior, y lo ofrecido se anotaba solo con el texto del código («Tenemos …»): con el texto del modelo no
 * quedaba nada ofrecido, el pedido seguía VACÍO, salía «Perfecto, anoto 1 …» y nunca había resumen ni QR. Ahora lo ofrecido, con el texto libre, son las piezas que ese
 * texto nombra (las que el cliente leyó; el texto ya pasó la revisión de piezas y precios del catálogo).
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import type { LlamadaDoble } from '../../lib/n8n-de-mentira';
import { ANA, BILLETERA, crear, hablar, mLista, modelo, mTexto, mToque, textoAlModelo, textos } from './mundo';

type Mund = ReturnType<typeof crear>;
const carrito = (m: Mund): unknown => ((m.sd['casabermejo'] as Record<string, J>)[ANA] as J)['carrito'];
const J_ = (x: unknown): string => JSON.stringify(x);
const idConfirmar = (t: ReturnType<typeof hablar>): string => /"id":"(pedido:confirmar:[a-z0-9]+)"/.exec(t.mensajes.map((x) => J_(x.payload)).join(' '))?.[1] ?? 'sin-boton';

/** El modelo: ante la pregunta por la pieza contesta `respuesta` sin líneas; desde «quiero 1 unidad» propone `propone`. */
function mundo(respuesta: string, propone: J[] = BILLETERA): Mund {
  return crear({
    base: { textoLibreParaTodos: 'true' },
    modeloDice: (ll: LlamadaDoble) => (/^quiero|^envio|^envío|ana|qr/i.test(textoAlModelo(ll)) ? modelo('Perfecto, lo anoto.', { lineas: propone }) : modelo(respuesta, { lineas: [] })),
  });
}
const NOMBRA = '¡Sí! La Billetera de cuero está en Bs 450. ¿Cuántas unidades quieres?';

describe('«quiero 1 unidad» después del texto libre del modelo', () => {
  it('AFIRMADA: la pieza que el texto del modelo nombró entra al pedido y el recorrido llega al QR (producto → «quiero 1 unidad» → envío a Cochabamba → datos → «Confirmar pedido»)', () => {
    const m = mundo(NOMBRA);
    const t1 = hablar(m, ANA, mTexto('Hola, ¿tienen billeteras de cuero?'));
    expect(textos(t1).join(' ')).toContain('La Billetera de cuero está en Bs 450');
    const t2 = hablar(m, ANA, mTexto('quiero 1 unidad'));
    expect(carrito(m)).toEqual([{ id: 'billetera-cuero', cantidad: 1, detalle: '' }]);
    expect(t2.mensajes.map((x) => J_(x.payload)).join(' ')).toMatch(/entrega:envio/);
    expect(textos(t2).join(' ')).toContain('Total: Bs 450');
    hablar(m, ANA, mTexto('Envío a Cochabamba'));
    hablar(m, ANA, mLista('dep:cb', 'Cochabamba'));
    hablar(m, ANA, mTexto('Cochabamba, zona sur'));
    const t6 = hablar(m, ANA, mTexto('Ana Pérez 4412345 71234567'));
    expect(idConfirmar(t6)).toMatch(/^pedido:confirmar:/);
    const t7 = hablar(m, ANA, mToque(idConfirmar(t6), 'Confirmar pedido'));
    expect(t7.mensajes.some((x) => x.tipo === 'image')).toBe(true);
    expect(t7.avisos).toHaveLength(0);
  });
  it('NEGADA: si el texto del modelo no nombró ninguna pieza («Sí, contamos con varios modelos, ¿cuál buscas?»), «quiero 1 unidad» no agrega la que el modelo proponga', () => {
    const m = mundo('Sí, contamos con varios modelos en cuero y en tela. ¿Cuál buscas?');
    hablar(m, ANA, mTexto('Hola, ¿tienen billeteras?'));
    hablar(m, ANA, mTexto('quiero 1 unidad'));
    expect(carrito(m)).toEqual([]);
  });
  it('NEGADA: el modelo no puede meter una pieza que su texto no nombró (nombró la billetera y propone el llavero)', () => {
    const m = mundo(NOMBRA, [{ id: 'llavero-llama', cantidad: 1 }]);
    hablar(m, ANA, mTexto('Hola, ¿tienen billeteras de cuero?'));
    hablar(m, ANA, mTexto('quiero 1 unidad'));
    expect(carrito(m)).toEqual([]);
  });
});
