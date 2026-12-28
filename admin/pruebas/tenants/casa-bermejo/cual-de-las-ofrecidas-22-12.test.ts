/**
 * «¿CUÁL DE LAS DOS?» TRAS EL TEXTO LIBRE QUE NOMBRA VARIAS PIEZAS (prueba real del 22/12/2026, 07:29). Mensajes por conversación: 0 agregados, 0 quitados.
 *
 * El cliente pregunta la diferencia entre dos piezas, el modelo las compara con sus precios y el cliente responde «quiero 1 unidad» sin nombrar ninguna.
 * Antes: el código no anotaba nada (bien) pero salía el texto del modelo, que elegía por el cliente («¡Perfecto! Tenemos el JBL PartyBox 330…
 * ¿cómo prefieres recibirlo?») con el pedido VACÍO: el mismo corte de venta del reclamo del 21/12. Ahora el CÓDIGO pregunta cuál, listando las piezas
 * ofrecidas con su precio, y el texto del modelo de ese turno no sale; la respuesta («la segunda», «el 330») se anota.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import type { LlamadaDoble } from '../../lib/n8n-de-mentira';
import { ANA, catalogoOk, crear, hablar, mLista, modelo, mTexto, mToque, textoAlModelo, textos } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
const PIEZA = { id: 'parlante-jbl-partybox-130', nombre: 'Parlante JBL PartyBox 130', descripcion: '200 W RMS, hasta 15 h de batería. Garantía de 6 meses.', area: 'Parlantes', moneda: 'BOB', activo: true, precio: 3500, precioCentavos: 350000, stock: 5, disponible: true };
const P330 = { ...PIEZA, id: 'parlante-jbl-partybox-330', nombre: 'Parlante JBL PartyBox 330', descripcion: '280 W RMS, hasta 18 h de batería. Garantía de 6 meses.', precio: 5100, precioCentavos: 510000 };
const BOOM = { ...PIEZA, id: 'parlante-jbl-boombox-4', nombre: 'Parlante JBL Boombox 4', descripcion: 'IP68, hasta 34 h. Garantía de 6 meses.', precio: 4100, precioCentavos: 410000 };
// Los textos REALES del modelo en producción (22/12/2026, 07:29).
const COMPARA = '¡Buena pregunta! Te comparo ambos para que elijas fácil\n• PartyBox 130: 200 W RMS (2 woofers de 5,2" + 2 tweeters de 1"), hasta 15 h de batería, Bluetooth 6.0, pesa 11,3 kg. Ideal para reuniones en casa. Precio: Bs 3.500.\n• PartyBox 330: 280 W RMS (2 woofers de 6,5" + 2 tweeters de 1"), hasta 18 h de batería, Bluetooth 6.0, pesa 17,1 kg. Ideal para fiestas medianas y karaoke. Precio: Bs 5.100.\nEn resumen, el 330 tiene más potencia, graves más profundos y más batería, pero pesa bastante más.\nGarantía: 6 meses.\n¿Qué priorizas más: el precio y la movilidad, o la potencia para fiestas grandes?';
const ELIGE = '¡Perfecto! Tenemos el JBL PartyBox 330 disponible Sus datos: 280 W RMS, hasta 18 h de batería, Bluetooth 6.0 y pesa 17,1 kg. Su precio es Bs 5.100 (solo el equipo; el envío se suma aparte y se confirma antes de pagar).\nGarantía: 6 meses.\nPara avanzar, ¿cómo prefieres recibirlo: recojo en tienda en Bermejo o envío?';
const UNO = 'El JBL PartyBox 130 está disponible y cuesta Bs 3.500. Garantía: 6 meses.\n\n¿Cómo prefieres recibirlo?';
const L330 = [{ id: P330.id, cantidad: 1 }];
const J_ = (x: unknown): string => JSON.stringify(x);
const cuerpo = (t: Turno): string => textos(t).join('\n');
const pagos = (t: Turno): string => t.mensajes.map((x) => J_(x.payload)).join(' ');
const carrito = (m: Mund): unknown => ((m.sd['casabermejo'] as Record<string, J>)[ANA] as J)['carrito'] ?? [];

/** Producción: el modelo compara ante «diferencia» (o describe una sola ante «cuánto»); desde ahí, elige el 330 y lo propone como línea. */
function mundo(primero = COMPARA): Mund {
  return crear({
    catalogo: catalogoOk({}, [PIEZA, P330, BOOM] as never),
    base: { textoLibreParaTodos: 'true' },
    modeloDice: (ll: LlamadaDoble) => (/diferencia|cuánto/i.test(textoAlModelo(ll)) ? modelo(primero, { lineas: [] }) : modelo(ELIGE, { lineas: primero === UNO ? [{ id: PIEZA.id, cantidad: 1 }] : L330 })),
  });
}
const PREGUNTA = '¿Qué diferencia hay entre el JBL PartyBox 130 y el JBL PartyBox 330?';

const LISTA = /Tenemos estos modelos:\s*• Parlante JBL PartyBox 130 — Bs 3\.500\s*• Parlante JBL PartyBox 330 — Bs 5\.100\s*¿Cuál te interesa\?/;
const idConfirmar = (t: Turno): string => /"id":"(pedido:confirmar:[a-z0-9]+)"/.exec(pagos(t))?.[1] ?? 'sin-boton';
const PASE = /recepci[oó]n|persona del equipo|escr[ií]bele directo/i;

describe('el turno real de las 07:29: «quiero 1 unidad» tras comparar dos piezas', () => {
  it('AFIRMADA (fallaba en main b5ea1c17): el CÓDIGO pregunta cuál, con las dos piezas y su precio; el texto del modelo («¡Perfecto! Tenemos el JBL PartyBox 330…») no sale; un solo mensaje, sin pase', () => {
    const m = mundo();
    hablar(m, ANA, mTexto(PREGUNTA));
    const t2 = hablar(m, ANA, mTexto('quiero 1 unidad'));
    expect(cuerpo(t2)).toMatch(LISTA);
    expect(cuerpo(t2)).not.toMatch(/Perfecto|Para avanzar|c[oó]mo prefieres recibirlo/);
    expect(carrito(m)).toEqual([]);
    expect(t2.mensajes).toHaveLength(1);
    expect(t2.avisos).toHaveLength(0);
    expect(cuerpo(t2)).not.toMatch(PASE);
  });
  for (const cant of ['dame 2', 'me llevo uno', 'necesito dos unidades']) {
    it(`NEGADA: «${cant}» sin nombrar la pieza tampoco elige por el cliente`, () => {
      const m = mundo();
      hablar(m, ANA, mTexto(PREGUNTA));
      const t2 = hablar(m, ANA, mTexto(cant));
      expect(carrito(m)).toEqual([]);
      expect(cuerpo(t2)).toMatch(LISTA);
    });
  }
  it('NEGADA (como en main: el texto libre con dos o más no dejaba ninguna ofrecida; H1 del 28/11 vale para las ofrecidas por el CÓDIGO): «sí» tras comparar dos no anota la que propone el modelo; se pregunta con la lista', () => {
    const m = mundo();
    hablar(m, ANA, mTexto(PREGUNTA));
    const t2 = hablar(m, ANA, mTexto('sí'));
    expect(carrito(m)).toEqual([]);
    expect(cuerpo(t2)).toMatch(LISTA);
  });
  it('NEGADA (caso A del revisor, en el PR 7e7aa77e anotaba 1 × 330): comparar dos → «quiero 1 unidad» (la lista) → «envío»: el pedido sigue VACÍO y se vuelve a preguntar con la lista', () => {
    const m = mundo();
    hablar(m, ANA, mTexto(PREGUNTA));
    expect(cuerpo(hablar(m, ANA, mTexto('quiero 1 unidad')))).toMatch(LISTA);
    const t3 = hablar(m, ANA, mTexto('envío'));
    expect(carrito(m)).toEqual([]);
    expect(cuerpo(t3)).toMatch(LISTA);
    expect(cuerpo(t3)).not.toMatch(/1 × /);
  });
  it('NEGADA (caso E del revisor, como en main): comparar dos → «envío» directo: el pedido sigue VACÍO', () => {
    const m = mundo();
    hablar(m, ANA, mTexto(PREGUNTA));
    const t2 = hablar(m, ANA, mTexto('envío'));
    expect(carrito(m)).toEqual([]);
    expect(cuerpo(t2)).not.toMatch(/1 × /);
    const t3 = hablar(m, ANA, mTexto('envío'));
    expect(carrito(m)).toEqual([]);
    expect(cuerpo(t3)).not.toMatch(/1 × /);
  });
  it('AFIRMADA: una PREGUNTA del cliente tras la comparación («¿hacen envíos a Cochabamba?») no recibe la lista: sigue su camino', () => {
    const m = mundo();
    hablar(m, ANA, mTexto(PREGUNTA));
    const t2 = hablar(m, ANA, mTexto('¿Hacen envíos a Cochabamba?'));
    expect(cuerpo(t2)).not.toMatch(LISTA);
    expect(carrito(m)).toEqual([]);
  });
});

describe('la respuesta a «¿Cuál de ellas?» se anota y el recorrido llega al QR', () => {
  it('AFIRMADA: «la segunda» → 1 × PartyBox 330 → envío a Cochabamba → datos → «Confirmar pedido» → QR', () => {
    const m = mundo();
    hablar(m, ANA, mTexto(PREGUNTA));
    hablar(m, ANA, mTexto('quiero 1 unidad'));
    const t3 = hablar(m, ANA, mTexto('la segunda'));
    expect(carrito(m)).toEqual([{ id: P330.id, cantidad: 1, detalle: '' }]);
    expect(cuerpo(t3)).toContain('Total: Bs 5.100');
    hablar(m, ANA, mTexto('Envío a Cochabamba'));
    hablar(m, ANA, mLista('dep:cb', 'Cochabamba'));
    hablar(m, ANA, mTexto('Cochabamba, zona sur'));
    const t7 = hablar(m, ANA, mTexto('Cliente de Prueba, CI 1234567, celular 70012345'));
    expect(idConfirmar(t7)).toMatch(/^pedido:confirmar:/);
    const t8 = hablar(m, ANA, mToque(idConfirmar(t7), 'Confirmar pedido'));
    expect(t8.mensajes.some((x) => x.tipo === 'image')).toBe(true);
    expect(t8.avisos).toHaveLength(0);
  });
  it('AFIRMADA (caso B del revisor): comparar dos → «quiero 1 unidad» → «el 330» → envío a Cochabamba → datos → «Confirmar pedido» → QR', () => {
    const m = mundo();
    hablar(m, ANA, mTexto(PREGUNTA));
    hablar(m, ANA, mTexto('quiero 1 unidad'));
    const t3 = hablar(m, ANA, mTexto('el 330'));
    expect(carrito(m)).toEqual([{ id: P330.id, cantidad: 1, detalle: '' }]);
    expect(cuerpo(t3)).toContain('Total: Bs 5.100');
    hablar(m, ANA, mTexto('Envío a Cochabamba'));
    hablar(m, ANA, mLista('dep:cb', 'Cochabamba'));
    hablar(m, ANA, mTexto('Cochabamba, zona sur'));
    const t7 = hablar(m, ANA, mTexto('Cliente de Prueba, CI 1234567, celular 70012345'));
    const t8 = hablar(m, ANA, mToque(idConfirmar(t7), 'Confirmar pedido'));
    expect(t8.mensajes.some((x) => x.tipo === 'image')).toBe(true);
    expect(t8.avisos).toHaveLength(0);
  });
  for (const [dice, id] of [['el primero', PIEZA.id], ['el 330', P330.id], ['quiero el PartyBox 330', P330.id]] as const) {
    it(`AFIRMADA: «${dice}» anota esa pieza`, () => {
      const m = crear({
        catalogo: catalogoOk({}, [PIEZA, P330, BOOM] as never),
        base: { textoLibreParaTodos: 'true' },
        modeloDice: (ll: LlamadaDoble) => (/diferencia/i.test(textoAlModelo(ll)) ? modelo(COMPARA, { lineas: [] }) : modelo('Listo.', { lineas: [{ id, cantidad: 1 }] })),
      });
      hablar(m, ANA, mTexto(PREGUNTA));
      hablar(m, ANA, mTexto('quiero 1 unidad'));
      hablar(m, ANA, mTexto(dice));
      expect(carrito(m)).toEqual([{ id, cantidad: 1, detalle: '' }]);
    });
  }
});

describe('con UNA pieza nombrada sigue igual (como en main)', () => {
  it('AFIRMADA: el texto nombra solo el PartyBox 130 y «quiero 1 unidad» lo anota, sin preguntar cuál', () => {
    const m = mundo(UNO);
    hablar(m, ANA, mTexto('¿Cuánto cuesta el JBL PartyBox 130?'));
    const t2 = hablar(m, ANA, mTexto('quiero 1 unidad'));
    expect(carrito(m)).toEqual([{ id: PIEZA.id, cantidad: 1, detalle: '' }]);
    expect(cuerpo(t2)).not.toMatch(/¿Cuál de ellas/);
  });
});
