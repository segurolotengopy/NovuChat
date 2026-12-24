/**
 * LA ELECCIÓN ENTRE LAS PIEZAS OFRECIDAS (prueba real del 22/12/2026, 10:19 y 10:20; orden de Andres a la Principal: «Sí, corrígelas»). Mensajes por conversación: 0 agregados, 0 quitados.
 *
 * (1) El cliente preguntó por UNA pieza («¿Cuánto cuesta el JBL PartyBox 130?») y el modelo, además, ofreció otras dos. Antes, «quiero 1 unidad» preguntaba cuál;
 *     ahora anota la que el cliente nombró, con su cantidad. Si el cliente había nombrado dos o ninguna, se sigue preguntando (las pruebas A, E y B del PR #1415 no cambian).
 * (2) Con VARIAS ofrecidas y «¿Cuál te interesa?» abierta, la respuesta se resuelve PRIMERO entre las ofrecidas: «el 130» es el parlante ofrecido, no un refrigerador
 *     de 130 litros del catálogo; solo si no coincide con ninguna ofrecida (o otra pieza coincide MEJOR) se busca en todo el catálogo. La lista sale en tú, como el chat.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import type { LlamadaDoble } from '../../lib/n8n-de-mentira';
import { ANA, catalogoOk, crear, hablar, mLista, modelo, mTexto, mToque, textoAlModelo, textos } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
const P130 = { id: 'parlante-jbl-partybox-130', nombre: 'Parlante JBL PartyBox 130', descripcion: '200 W RMS, hasta 15 h de batería. Garantía de 6 meses.', area: 'Parlantes', moneda: 'BOB', activo: true, precio: 3500, precioCentavos: 350000, stock: 5, disponible: true };
const P330 = { ...P130, id: 'parlante-jbl-partybox-330', nombre: 'Parlante JBL PartyBox 330', descripcion: '280 W RMS, hasta 18 h de batería. Garantía de 6 meses.', precio: 5100, precioCentavos: 510000 };
const BOOM = { ...P130, id: 'parlante-jbl-boombox-4', nombre: 'Parlante JBL Boombox 4', descripcion: 'IP68, hasta 34 h. Garantía de 6 meses.', precio: 4100, precioCentavos: 410000 };
// Un producto AJENO con «130» en el nombre (en producción el catálogo lo tiene; en la prueba del PR #1415 no estaba).
const TCL = { ...P130, id: 'refrigerador-tcl-130-litros', nombre: 'Refrigerador TCL 130 litros', descripcion: 'Frío seco. Garantía de 1 año.', area: 'Refrigeración', precio: 2800, precioCentavos: 280000 };
// Los textos REALES del modelo en producción (22/12/2026).
const R1019 = 'El JBL PartyBox 130 está disponible en Bs 3.500. Es un parlante de fiesta con 200 W RMS, luces LED, Bluetooth 6.0, Auracast y entradas para micrófono y guitarra (ideal para karaoke), con hasta 15 h de reproducción.\nGarantía: 6 meses.\nSi priorizas viajes y exteriores, el JBL Boombox 4 (desde Bs 4.100) pesa solo 5,9 kg, es IP68 y dura hasta 34 h. Si prefieres algo más potente para fiestas medianas, el PartyBox 330 está en Bs 5.100.\n¿Qué priorizas más: reuniones en casa o uso en exteriores? Y dime si prefieres recojo en tienda o envío.';
const COMPARA = '¡Buena pregunta! Te resumo la diferencia entre ambos parlantes\n• PartyBox 130: 200 W RMS, hasta 15 h de batería, pesa 11,3 kg. Ideal para reuniones en casa.\n• PartyBox 330: 280 W RMS, hasta 18 h de batería, pesa 17,1 kg.\nPrecios vigentes en Bs:\n• PartyBox 130: Bs 3.500\n• PartyBox 330: Bs 5.100\nGarantía: 6 meses.\n¿Qué priorizas más, el precio o la potencia para tus fiestas?';
const NINGUNA = 'Para una fiesta te sirven el JBL PartyBox 130 (Bs 3.500), el JBL PartyBox 330 (Bs 5.100) o el JBL Boombox 4 (Bs 4.100). ¿Para cuántas personas lo buscas?';
// El modelo, adversario: desde el segundo turno ELIGE el 330 y lo propone como línea, diga lo que diga el cliente.
const ELIGE = '¡Perfecto! Tenemos el JBL PartyBox 330 disponible. Su precio es Bs 5.100.\nPara avanzar, ¿cómo prefieres recibirlo: recojo en tienda o envío?';
const J_ = (x: unknown): string => JSON.stringify(x);
const cuerpo = (t: Turno): string => textos(t).join('\n');
const pagos = (t: Turno): string => t.mensajes.map((x) => J_(x.payload)).join(' ');
const ficha = (m: Mund): J => (m.sd['casabermejo'] as Record<string, J>)[ANA] as J;
const carrito = (m: Mund): unknown => ficha(m)['carrito'] ?? [];
const idConfirmar = (t: Turno): string => /"id":"(pedido:confirmar:[a-z0-9]+)"/.exec(pagos(t))?.[1] ?? 'sin-boton';
const PASE = /recepci[oó]n|persona del equipo|escr[ií]bele directo/i;
const LISTA_2 = /Tenemos estos modelos:\s*• Parlante JBL PartyBox 130 — Bs 3\.500\s*• Parlante JBL PartyBox 330 — Bs 5\.100\s*¿Cuál te interesa\?/;

function mundo(primero: string): Mund {
  return crear({
    catalogo: catalogoOk({}, [P130, P330, BOOM, TCL] as never),
    base: { textoLibreParaTodos: 'true' },
    modeloDice: (ll: LlamadaDoble) => {
      const t = textoAlModelo(ll);
      if (/diferencia|cuánto|recomiendas/i.test(t)) return modelo(primero, { lineas: [] });
      // En los pasos de la entrega el modelo repite el pedido sin tocarlo (con un pedido en curso sus líneas se toman como en main).
      if (/Cochabamba|Cliente de Prueba/.test(t)) return modelo('Perfecto.', { lineas: [] });
      return modelo(ELIGE, { lineas: [{ id: P330.id, cantidad: 1 }] });
    },
  });
}

/** De la pieza anotada al QR: envío a Cochabamba, ciudad, datos de prueba, «Confirmar pedido». Devuelve el turno del QR. */
function hastaElQr(m: Mund): Turno {
  hablar(m, ANA, mTexto('Envío a Cochabamba'));
  hablar(m, ANA, mLista('dep:cb', 'Cochabamba'));
  hablar(m, ANA, mTexto('Cochabamba, oficina Zona Sur'));
  const t = hablar(m, ANA, mTexto('Cliente de Prueba, CI 1234567, celular 70012345'));
  expect(idConfirmar(t)).toMatch(/^pedido:confirmar:/);
  return hablar(m, ANA, mToque(idConfirmar(t), 'Confirmar pedido'));
}

describe('(1) el cliente preguntó por UNA pieza y el modelo ofreció otras: «quiero 1 unidad» es esa', () => {
  it('AFIRMADA (fallaba en main 9c3d651e, prueba real 2 de las 10:19, turno por turno hasta el QR): «¿Cuánto cuesta el JBL PartyBox 130?» → «quiero 1 unidad» anota 1 × PartyBox 130 sin preguntar cuál → envío → datos → «Confirmar pedido» → QR de Bs 3.500', () => {
    const m = mundo(R1019);
    const t1 = hablar(m, ANA, mTexto('¿Cuánto cuesta el JBL PartyBox 130?'));
    expect(cuerpo(t1)).toContain('PartyBox 130 está disponible en Bs 3.500');
    const t2 = hablar(m, ANA, mTexto('quiero 1 unidad'));
    expect(carrito(m)).toEqual([{ id: P130.id, cantidad: 1, detalle: '' }]);
    expect(cuerpo(t2)).toContain('1 × Parlante JBL PartyBox 130 — Bs 3.500');
    expect(cuerpo(t2)).not.toMatch(/¿Cuál te interesa|PartyBox 330|Perfecto/);
    expect(t2.mensajes).toHaveLength(1);
    expect(t2.avisos).toHaveLength(0);
    const tq = hastaElQr(m);
    expect(tq.mensajes.some((x) => x.tipo === 'image')).toBe(true);
    expect(pagos(tq)).toContain('Bs 3.500');
    expect(carrito(m)).toEqual([{ id: P130.id, cantidad: 1, detalle: '' }]);
    expect(tq.avisos).toHaveLength(0);
    expect(cuerpo(tq)).not.toMatch(PASE);
  });
  it('AFIRMADA: «dame 2» tras preguntar por el PartyBox 130 anota 2 × PartyBox 130 (la cantidad la dice el cliente)', () => {
    const m = mundo(R1019);
    hablar(m, ANA, mTexto('¿Cuánto cuesta el JBL PartyBox 130?'));
    hablar(m, ANA, mTexto('dame 2'));
    expect(carrito(m)).toEqual([{ id: P130.id, cantidad: 2, detalle: '' }]);
  });
  it('NEGADA (como en el PR #1415, caso A): el cliente comparó DOS piezas → «quiero 1 unidad» pregunta cuál, con la lista; «envío» no anota nada', () => {
    const m = mundo(COMPARA);
    hablar(m, ANA, mTexto('¿Qué diferencia hay entre el JBL PartyBox 130 y el JBL PartyBox 330?'));
    expect(cuerpo(hablar(m, ANA, mTexto('quiero 1 unidad')))).toMatch(LISTA_2);
    expect(carrito(m)).toEqual([]);
    expect(cuerpo(hablar(m, ANA, mTexto('envío')))).toMatch(LISTA_2);
    expect(carrito(m)).toEqual([]);
  });
  it('NEGADA: el cliente no nombró ninguna pieza («¿Qué me recomiendas para una fiesta?») → «quiero 1 unidad» pregunta cuál, sin anotar', () => {
    const m = mundo(NINGUNA);
    hablar(m, ANA, mTexto('¿Qué me recomiendas para una fiesta?'));
    const t2 = hablar(m, ANA, mTexto('quiero 1 unidad'));
    expect(carrito(m)).toEqual([]);
    expect(cuerpo(t2)).toMatch(/Tenemos estos modelos:[\s\S]*¿Cuál te interesa\?/);
  });
});

describe('(2) la respuesta a «¿Cuál te interesa?» se resuelve primero entre las ofrecidas', () => {
  it('AFIRMADA (fallaba en main 9c3d651e: salía «PartyBox 130 / Refrigerador TCL 130 litros… ¿Cuál le interesa?»): comparar dos → «quiero 1 unidad» (la lista, en tú) → «el 130» anota el parlante → envío → datos → QR de Bs 3.500', () => {
    const m = mundo(COMPARA);
    hablar(m, ANA, mTexto('¿Qué diferencia hay entre el JBL PartyBox 130 y el JBL PartyBox 330?'));
    expect(cuerpo(hablar(m, ANA, mTexto('quiero 1 unidad')))).toMatch(LISTA_2);
    const t3 = hablar(m, ANA, mTexto('el 130'));
    expect(carrito(m)).toEqual([{ id: P130.id, cantidad: 1, detalle: '' }]);
    expect(cuerpo(t3)).not.toMatch(/Refrigerador|le interesa/);
    expect(cuerpo(t3)).toContain('Total: Bs 3.500');
    const tq = hastaElQr(m);
    expect(tq.mensajes.some((x) => x.tipo === 'image')).toBe(true);
    expect(pagos(tq)).toContain('Bs 3.500');
    expect(tq.avisos).toHaveLength(0);
  });
  it('AFIRMADA (prueba real 1, caso B del PR #1415, con el refrigerador en el catálogo): comparar dos → «quiero 1 unidad» → «el 330» → QR de Bs 5.100', () => {
    const m = mundo(COMPARA);
    hablar(m, ANA, mTexto('¿Qué diferencia hay entre el JBL PartyBox 130 y el JBL PartyBox 330?'));
    hablar(m, ANA, mTexto('quiero 1 unidad'));
    hablar(m, ANA, mTexto('el 330'));
    expect(carrito(m)).toEqual([{ id: P330.id, cantidad: 1, detalle: '' }]);
    const tq = hastaElQr(m);
    expect(pagos(tq)).toContain('Bs 5.100');
  });
  it('AFIRMADA: si OTRA pieza del catálogo coincide mejor («el refrigerador TCL 130»), se busca en todo el catálogo y no se toma el parlante', () => {
    const m = crear({
      catalogo: catalogoOk({}, [P130, P330, BOOM, TCL] as never),
      base: { textoLibreParaTodos: 'true' },
      modeloDice: (ll: LlamadaDoble) => (/diferencia/i.test(textoAlModelo(ll)) ? modelo(COMPARA, { lineas: [] }) : modelo('Listo.', { lineas: [{ id: TCL.id, cantidad: 1 }] })),
    });
    hablar(m, ANA, mTexto('¿Qué diferencia hay entre el JBL PartyBox 130 y el JBL PartyBox 330?'));
    hablar(m, ANA, mTexto('quiero 1 unidad'));
    hablar(m, ANA, mTexto('el refrigerador TCL 130'));
    expect(carrito(m)).not.toEqual([{ id: P130.id, cantidad: 1, detalle: '' }]);
    expect(J_(carrito(m))).not.toContain(P130.id);
  });
  it('AFIRMADA (tratamiento): sin nada ofrecido, «quiero el 130» lista las dos piezas con 130 en el nombre EN TÚ («¿Cuál te interesa?»), como el resto del chat', () => {
    const m = crear({
      catalogo: catalogoOk({}, [P130, P330, BOOM, TCL] as never),
      base: { textoLibreParaTodos: 'true' },
      modeloDice: () => modelo('¡Perfecto! Anoto el PartyBox 130.', { lineas: [{ id: P130.id, cantidad: 1 }] }),
    });
    const t = hablar(m, ANA, mTexto('quiero el 130'));
    expect(carrito(m)).toEqual([]);
    expect(cuerpo(t)).toMatch(/Parlante JBL PartyBox 130[\s\S]*Refrigerador TCL 130 litros[\s\S]*¿Cuál te interesa\?/);
    expect(cuerpo(t)).not.toMatch(/le interesa/);
  });
});

// Revisión del PR #1417 (Principal, segunda ronda): una PREGUNTA no anota; las dos marcas del turno anterior caducan de verdad.
const POT330 = 'El JBL PartyBox 330 tiene 280 W RMS, frente a los 200 W RMS del PartyBox 130. ¿Para cuántas personas lo buscas?';
const POT130 = 'El JBL PartyBox 130 tiene 200 W RMS; el PartyBox 330 llega a 280 W RMS. ¿Para cuántas personas lo buscas?';
/** El modelo responde las preguntas SIN proponer líneas y, en todo lo demás, propone `adversario` (la pieza que el cliente no eligió). */
function mundoR(adversario: string): Mund {
  return crear({
    catalogo: catalogoOk({}, [P130, P330, BOOM, TCL] as never),
    base: { textoLibreParaTodos: 'true' },
    modeloDice: (ll: LlamadaDoble) => {
      const t = textoAlModelo(ll);
      if (/diferencia/i.test(t)) return modelo(COMPARA, { lineas: [] });
      if (/330 qué potencia/i.test(t)) return modelo(POT330, { lineas: [] });
      if (/130 qué potencia/i.test(t)) return modelo(POT130, { lineas: [] });
      if (/cuánto/i.test(t)) return modelo(R1019, { lineas: [] });
      if (/horario/i.test(t)) return modelo('Atendemos de lunes a sábado, de 9:00 a 19:00.', { lineas: [] });
      if (/Cochabamba|Cliente de Prueba/.test(t)) return modelo('Perfecto.', { lineas: [] });
      return modelo('¡Perfecto! Anoto ese modelo.', { lineas: [{ id: adversario, cantidad: 1 }] });
    },
  });
}

describe('revisión del PR #1417: una pregunta no anota y lo ofrecido caduca', () => {
  it('NEGADA (bloqueo A, en 29f2ed86 anotaba 1 × 330): preguntar por el 130 → «¿y el 330 qué potencia tiene?» no anota nada; «quiero 1 unidad» anota la ÚLTIMA nombrada (330) → envío → datos → QR de Bs 5.100', () => {
    const m = mundoR(P130.id);
    hablar(m, ANA, mTexto('¿Cuánto cuesta el JBL PartyBox 130?'));
    const t2 = hablar(m, ANA, mTexto('¿y el 330 qué potencia tiene?'));
    expect(carrito(m)).toEqual([]);
    expect(cuerpo(t2)).toContain('280 W RMS');
    expect(cuerpo(t2)).not.toMatch(/c[oó]mo prefieres recibir|Total:/);
    hablar(m, ANA, mTexto('quiero 1 unidad'));
    expect(carrito(m)).toEqual([{ id: P330.id, cantidad: 1, detalle: '' }]);
    const tq = hastaElQr(m);
    expect(pagos(tq)).toContain('Bs 5.100');
    expect(tq.avisos).toHaveLength(0);
  });
  it('NEGADA (bloqueo A, en 29f2ed86 anotaba 1 × 130): preguntar por el 130 → «¿y el 130 qué potencia tiene?» no anota nada; «quiero 1 unidad» anota el 130 → QR de Bs 3.500', () => {
    const m = mundoR(P330.id);
    hablar(m, ANA, mTexto('¿Cuánto cuesta el JBL PartyBox 130?'));
    const t2 = hablar(m, ANA, mTexto('¿y el 130 qué potencia tiene?'));
    expect(carrito(m)).toEqual([]);
    expect(cuerpo(t2)).not.toMatch(/c[oó]mo prefieres recibir|Total:/);
    hablar(m, ANA, mTexto('quiero 1 unidad'));
    expect(carrito(m)).toEqual([{ id: P130.id, cantidad: 1, detalle: '' }]);
    const tq = hastaElQr(m);
    expect(pagos(tq)).toContain('Bs 3.500');
  });
  it('NEGADA (bloqueo B, en 29f2ed86 anotaba el 130 por la marca vieja): preguntar por el 130 → comparar el 130 y el 330 → «quiero 1 unidad» pregunta cuál, sin anotar → «el 330» → QR de Bs 5.100', () => {
    const m = mundoR(P130.id);
    hablar(m, ANA, mTexto('¿Cuánto cuesta el JBL PartyBox 130?'));
    hablar(m, ANA, mTexto('¿Qué diferencia hay entre el 130 y el 330?'));
    expect(ficha(m)['ofrecidaNombrada']).toBeUndefined();
    const t3 = hablar(m, ANA, mTexto('quiero 1 unidad'));
    expect(carrito(m)).toEqual([]);
    expect(cuerpo(t3)).toMatch(LISTA_2);
    hablar(m, ANA, mTexto('el 330'));
    expect(carrito(m)).toEqual([{ id: P330.id, cantidad: 1, detalle: '' }]);
    const tq = hastaElQr(m);
    expect(pagos(tq)).toContain('Bs 5.100');
  });
  // CAMBIO DE CONDUCTA (decisión 3 de Andres, 23/12/2026: «sí, recordar el tema»). Antes, tras un turno intermedio, «quiero el 130» listaba el parlante y el refrigerador de 130 litros; ahora, viniendo de parlantes, es el parlante.
  it('AFIRMADA (decisión 3): comparar dos → «¿cuál es su horario?» (la marca se borra, el TEMA queda) → «quiero el 130» anota el parlante, aunque el modelo proponga otra → QR de Bs 3.500', () => {
    const m = mundoR(P330.id);
    hablar(m, ANA, mTexto('¿Qué diferencia hay entre el JBL PartyBox 130 y el JBL PartyBox 330?'));
    expect(ficha(m)['ofrecidosSinEleccion']).toBe(true);
    hablar(m, ANA, mTexto('¿cuál es su horario?'));
    expect(ficha(m)['ofrecidosSinEleccion']).toBeUndefined();
    expect(ficha(m)['tema']).toBe('parlantes');
    const t3 = hablar(m, ANA, mTexto('quiero el 130'));
    expect(carrito(m)).toEqual([{ id: P130.id, cantidad: 1, detalle: '' }]);
    expect(cuerpo(t3)).not.toMatch(/Refrigerador/);
    const tq = hastaElQr(m);
    expect(pagos(tq)).toContain('Bs 3.500');
  });
  it('NEGADA (decisión 3): si el cliente CAMBIA de tema nombrando otro rubro, el tema se suelta y «quiero el 130» ya no es el parlante', () => {
    const m = mundoR(P330.id);
    hablar(m, ANA, mTexto('¿Qué diferencia hay entre el JBL PartyBox 130 y el JBL PartyBox 330?'));
    hablar(m, ANA, mTexto('¿tienen refrigeradores?'));
    expect(ficha(m)['tema']).toBe('refrigeracion');
    hablar(m, ANA, mTexto('quiero el 130'));
    expect(J_(carrito(m))).not.toContain(P130.id);
  });
});

// Revisión del PR #1417, tercera ronda (botón de Andres «Una ronda más, solo eso»): un mensaje que NIEGA o RECHAZA la pieza o la orden no elige nada por esta vía (como en main).
describe('revisión del PR #1417 (ronda 3): la negación no anota la pieza que el cliente rechaza', () => {
  for (const dice of ['no quiero el 330', 'no quiero el 130', 'no, el 330 no', 'ese no', 'ni el 330', 'tampoco', 'ya no', 'mejor no', 'el 330 no, el otro']) {
    it(`NEGADA (en 82c635ec «no quiero el 330» anotaba 1 × 330): preguntar por el 130 → «${dice}» deja el pedido VACÍO, con el modelo sin proponer`, () => {
      const m = crear({
        catalogo: catalogoOk({}, [P130, P330, BOOM, TCL] as never),
        base: { textoLibreParaTodos: 'true' },
        modeloDice: (ll: LlamadaDoble) => (/cuánto/i.test(textoAlModelo(ll)) ? modelo(R1019, { lineas: [] }) : modelo('Entendido. ¿Qué uso le darías al parlante?', { lineas: [] })),
      });
      hablar(m, ANA, mTexto('¿Cuánto cuesta el JBL PartyBox 130?'));
      const t2 = hablar(m, ANA, mTexto(dice));
      expect(carrito(m)).toEqual([]);
      expect(cuerpo(t2)).not.toMatch(/Total:|c[oó]mo prefieres recibir/);
    });
  }
});
