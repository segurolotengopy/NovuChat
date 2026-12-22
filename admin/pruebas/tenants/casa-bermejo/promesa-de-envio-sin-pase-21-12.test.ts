/**
 * «QUITAR LA FRASE, SIN PASE» (botón de Andres del 21/12/2026, ~22:05; con el método libre reemplaza el pase por promesa de gestión del 18/12). Mensajes por conversación: 0 agregados;
 * los turnos que antes pasaban con recepción por una promesa del modelo ya no mandan el aviso al comercio (un aviso menos por conversación en esos casos).
 *
 * Prueba real por WhatsApp del 21/12/2026 (21:54 a 21:56): «¿Cuánto cuesta el JBL PartyBox 130?» → «quiero 1 unidad» → «Envío a Cochabamba» → datos → «¿No me pasas QR?». Haiku
 * mencionó el costo del envío con una promesa («lo confirmamos con el equipo antes de pagar», «lo confirma recepción», «te paso con recepción») y CADA uno de esos turnos salió con el
 * pase a recepción y el botón «Escribir»; con el pedido vacío por «quiero 1 unidad» (el otro arreglo de este PR), nunca hubo QR. Ahora la oración de la promesa se QUITA y el turno sigue
 * hasta el QR. El pase queda cuando el cliente pide una persona, cuando el modelo dice que no sabe y cuando la promesa era todo el mensaje (al quitarla no queda nada).
 * Los textos de Haiku son los crudos de esa prueba.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import type { LlamadaDoble } from '../../lib/n8n-de-mentira';
import { ANA, catalogoOk, crear, hablar, mLista, modelo, mTexto, mToque, textoAlModelo, textos } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
const ID = 'parlante-jbl-partybox-130';
const PIEZA = { id: ID, nombre: 'Parlante JBL PartyBox 130', descripcion: '200 W RMS, hasta 15 h de batería, Bluetooth 6.0, luces LED, entradas para micrófono y guitarra, 11,3 kg. Garantía de 6 meses.', area: 'Parlantes', moneda: 'BOB', activo: true, precio: 3500, precioCentavos: 350000, stock: 5, disponible: true };
const LINEA = [{ id: ID, cantidad: 1 }];
const T1 = 'El JBL PartyBox 130 está disponible y cuesta Bs 3.500 (precio del equipo). Tiene 200 W RMS, hasta 15 h de batería, Bluetooth 6.0, luces LED y entradas para micrófono y guitarra, ideal para reuniones en casa y karaoke. Garantía: 6 meses.\n\nComo tu entrega es a La Paz, el costo del envío se suma aparte; lo confirmamos con el equipo antes de pagar.\n\n¿Quieres que lo agregue a tu pedido?';
const T2 = 'Sí, el JBL PartyBox 130 está disponible. Cuesta Bs 3.500, con garantía de 6 meses.\n\n¿Lo agregamos?';
const T3 = 'Sobre el envío a Cochabamba: enviamos a toda Bolivia desde Bermejo por flota o transportadora, y el costo exacto depende del tamaño del equipo y de la ciudad, así que lo confirma recepción antes de pagar. Si quieres, te paso con ellos para cotizarlo.\n\nDel JBL PartyBox 130 (Bs 3.500, garantía de 6 meses): tiene 200 W RMS, luces LED, Bluetooth 6.0, hasta 15 h de batería y entradas para micrófono y guitarra. Ideal para reuniones en casa.\n\nPara avanzar, ¿quieres que te pase con recepción para confirmar el envío a Cochabamba? ¿Qué priorizas más en el parlante?';
const T4 = '¡Gracias por tus datos! Ahora sí tenemos todo para coordinar la entrega en Cochabamba. Ojo: por el chat el pago va por QR en bolivianos (Bs) y el envío a Cochabamba se suma aparte, según el tamaño del equipo; su costo exacto lo confirma el equipo antes de pagar.';
const T5 = 'Sí, pero el envío de Tarija o La Paz no lo calculo yo: lo confirma nuestro equipo de recepción. Para tu pedido de PartyBox 130 en Bs 3.500 (garantía 6 meses), y para el QR, te paso con recepción. Mientras tanto, puedes escribirles directo con el botón.';
const DATOS = 'Cliente de Prueba, CI 1234567, celular 70012345, Cochabamba zona sur';
const PASE = /persona del equipo|recepci[oó]n|escr[ií]bele directo/i;
const PROMESA = /lo confirm\w* (?:con )?(?:el |nuestro )?(?:equipo|recepci)|te pas\w* con|te paso con|escrib\w* directo|mientras tanto/i;
const J_ = (x: unknown): string => JSON.stringify(x);
const cuerpo = (t: Turno): string => textos(t).join('\n');
const pagos = (t: Turno): string => t.mensajes.map((x) => J_(x.payload)).join(' ');
const carrito = (m: Mund): unknown => ((m.sd['casabermejo'] as Record<string, J>)[ANA] as J)['carrito'];

function mundoReal(propone: J[] = LINEA): Mund {
  return crear({
    catalogo: catalogoOk({}, [PIEZA] as never),
    base: { textoLibreParaTodos: 'true' },
    modeloDice: (ll: LlamadaDoble) => {
      const t = textoAlModelo(ll);
      if (/cuánto cuesta/i.test(t)) return modelo(T1, { lineas: [] });
      if (/^quiero 1 unidad/i.test(t)) return modelo(T2, { lineas: propone });
      if (/^envío a cochabamba/i.test(t)) return modelo(T3, { lineas: LINEA });
      if (/^cliente de prueba/i.test(t)) return modelo(T4, { lineas: LINEA });
      if (/qr/i.test(t)) return modelo(T5, { lineas: LINEA });
      return modelo('Listo.', { lineas: LINEA });
    },
  });
}

describe('los turnos reales del 21/12 (21:54): la promesa del modelo se quita y no hay pase', () => {
  it('turno 1 («¿Cuánto cuesta…?», pedido vacío): sale el precio, la ficha y «¿Quieres que lo agregue a tu pedido?», sin «lo confirmamos con el equipo», sin pase ni aviso', () => {
    const m = mundoReal();
    const t = hablar(m, ANA, mTexto('¿Cuánto cuesta el JBL PartyBox 130?'));
    expect(cuerpo(t)).toContain('cuesta Bs 3.500');
    expect(cuerpo(t)).toContain('¿Quieres que lo agregue a tu pedido?');
    expect(cuerpo(t)).not.toMatch(PROMESA);
    expect(cuerpo(t)).not.toMatch(PASE);
    expect(t.avisos).toHaveLength(0);
  });
  it('el recorrido completo de la prueba real llega al QR: ningún turno pasa con recepción, ningún mensaje lleva una promesa, y «¿No me pasas QR?» da el resumen con «Confirmar pedido»', () => {
    const m = mundoReal();
    const turnos: Turno[] = [];
    const paso = (msg: J): Turno => { const t = hablar(m, ANA, msg); turnos.push(t); return t; };
    paso(mTexto('¿Cuánto cuesta el JBL PartyBox 130?'));
    const t2 = paso(mTexto('quiero 1 unidad'));
    expect(carrito(m)).toEqual([{ id: ID, cantidad: 1, detalle: '' }]);
    expect(pagos(t2)).toMatch(/entrega:envio/);
    let t = paso(mTexto('Envío a Cochabamba'));
    for (let i = 0; i < 5 && !/"id":"pedido:confirmar/.test(pagos(t)); i++) {
      if (/"id":"entrega:envio/.test(pagos(t))) t = paso(mToque('entrega:envio', 'Envío'));
      else if (/"id":"dep:cb"/.test(pagos(t))) t = paso(mLista('dep:cb', 'Cochabamba'));
      else if (/ciudad/i.test(cuerpo(t))) t = paso(mTexto('Cochabamba, zona sur'));
      else if (/nombre/i.test(cuerpo(t))) t = paso(mTexto('Cliente de Prueba'));
      else t = paso(mTexto(DATOS));
    }
    expect(turnos.some((x) => /recogiendo|Cliente de Prueba/.test(cuerpo(x)))).toBe(true);
    expect(pagos(t)).toMatch(/"id":"pedido:confirmar/);
    const t5 = paso(mTexto('¿No me pasas QR?'));
    const id = /"id":"(pedido:confirmar:[a-z0-9]+)"/.exec(pagos(t5))?.[1];
    expect(id).toBeDefined();
    expect(t5.mensajes.some((x) => x.tipo === 'image')).toBe(false);   // antes de «Confirmar pedido» no sale el QR
    const t6 = paso(mToque(id!, 'Confirmar pedido'));
    expect(t6.mensajes.some((x) => x.tipo === 'image')).toBe(true);
    for (const x of turnos) { expect(x.avisos).toHaveLength(0); expect(cuerpo(x)).not.toMatch(PROMESA); expect(cuerpo(x)).not.toMatch(/persona del equipo/i); }
  });
});

describe('el pase sigue donde corresponde (como en main)', () => {
  const vacio = (dice: string): Turno => hablar(crear({ catalogo: catalogoOk({}, [PIEZA] as never), base: { textoLibreParaTodos: 'true' }, modeloDice: modelo(dice, { lineas: [] }) }), ANA, mTexto('¿Hacen envíos a Cochabamba?'));
  it('NEGADA: si la promesa del envío es TODO el mensaje («El costo del envío te lo confirma recepción antes de pagar.»), al quitarla no queda nada: pasa con recepción, con aviso', () => {
    const t = vacio('El costo del envío te lo confirma recepción antes de pagar.');
    expect(cuerpo(t)).toMatch(/persona del equipo/i);
    expect(t.avisos.length).toBeGreaterThan(0);
  });
  it('NEGADA: un pase directo del modelo («Te paso con recepción para que lo coordinen.») es que no sabe responder: pasa con recepción, con aviso', () => {
    const t = vacio('Te paso con recepción para que lo coordinen.');
    expect(cuerpo(t)).toMatch(/persona del equipo/i);
    expect(t.avisos.length).toBeGreaterThan(0);
  });
  it('NEGADA: una promesa de contacto («Te llamamos mañana para coordinar.») no se quita sin respaldo: pasa con recepción, con aviso, como en main', () => {
    const t = vacio('Sí, enviamos a Cochabamba por flota o transportadora. Te llamamos mañana para coordinar.');
    expect(cuerpo(t)).toMatch(/persona del equipo/i);
    expect(t.avisos.length).toBeGreaterThan(0);
  });
  for (const resto of ['La tienda se comunica contigo para coordinar.', 'Te mandamos la cotización por aquí.', 'Recepción se encarga de cotizarlo.']) {
    it(`NEGADA (revisión previa): junto a la promesa del envío, otra que el detector no ve («${resto}») sigue respaldada por el pase, como en main`, () => {
      const t = vacio('El PartyBox 130 cuesta Bs 3.500 y tiene 200 W RMS. El costo del envío lo confirma recepción antes de pagar. ' + resto);
      expect(cuerpo(t)).toMatch(/persona del equipo/i);
      expect(t.avisos.length).toBeGreaterThan(0);
    });
  }
  it('NEGADA: el cliente que pide una persona sigue pasando con recepción', () => {
    const m = mundoReal();
    hablar(m, ANA, mTexto('¿Cuánto cuesta el JBL PartyBox 130?'));
    const t = hablar(m, ANA, mTexto('quiero hablar con una persona'));
    expect(cuerpo(t)).toMatch(/recepci/i);
  });
  it('AFIRMADA: la cláusula de la promesa se quita y lo que informa queda («…se suma aparte y lo confirmamos con el equipo antes de pagar» → «…se suma aparte»)', () => {
    const t = vacio('El JBL PartyBox 130 está en Bs 3.500 (el precio corresponde al equipo; el costo del envío se suma aparte y lo confirmamos con el equipo antes de pagar).');
    expect(cuerpo(t)).toContain('El JBL PartyBox 130 está en Bs 3.500 (el precio corresponde al equipo; el costo del envío se suma aparte).');
    expect(t.avisos).toHaveLength(0);
  });
});

describe('revisión de la Principal del PR #1410: con dos o más piezas nombradas, «quiero 1 unidad» no elige por el cliente', () => {
  const P310 = { ...PIEZA, id: 'parlante-jbl-partybox-310', nombre: 'Parlante JBL PartyBox 310', precio: 5200, precioCentavos: 520000 };
  const FLIP = { ...PIEZA, id: 'parlante-jbl-flip-6', nombre: 'Parlante JBL Flip 6', precio: 1200, precioCentavos: 120000 };
  const caso = (dice: string, propone: J[]): unknown => {
    const m = crear({
      catalogo: catalogoOk({}, [PIEZA, P310, FLIP] as never),
      base: { textoLibreParaTodos: 'true' },
      modeloDice: (ll: LlamadaDoble) => (/^quiero 1 unidad/i.test(textoAlModelo(ll)) ? modelo('Perfecto.', { lineas: propone }) : modelo(dice, { lineas: [] })),
    });
    hablar(m, ANA, mTexto('¿Qué parlantes tienen?'));
    hablar(m, ANA, mTexto('quiero 1 unidad'));
    return carrito(m) ?? [];
  };
  it('NEGADA: «Tengo el JBL PartyBox 130 … y el JBL PartyBox 310 …» y el modelo propone el 310: no entra nada', () => {
    expect(caso('Tengo el JBL PartyBox 130 a Bs 3.500 y el JBL PartyBox 310 a Bs 5.200.', [{ id: P310.id, cantidad: 1 }])).toEqual([]);
  });
  it('NEGADA: una lista de tres parlantes y el modelo propone el Flip 6: no entra nada', () => {
    expect(caso('Tenemos estos parlantes:\n• JBL PartyBox 130: Bs 3.500\n• JBL PartyBox 310: Bs 5.200\n• JBL Flip 6: Bs 1.200', [{ id: FLIP.id, cantidad: 1 }])).toEqual([]);
  });
  it('NEGADA: «El Flip 6 … y el PartyBox 310 …» y el modelo propone los dos: no entra ninguno', () => {
    expect(caso('El JBL Flip 6 cuesta Bs 1.200 y el JBL PartyBox 310 cuesta Bs 5.200.', [{ id: FLIP.id, cantidad: 1 }, { id: P310.id, cantidad: 1 }])).toEqual([]);
  });
  it('AFIRMADA (sin bloquear): al quitar la cláusula del envío queda la del precio («El Flip 6 cuesta Bs 1.200; el envío cuesta Bs 50 y lo confirmamos con el equipo»)', () => {
    const t = hablar(crear({ catalogo: catalogoOk({}, [PIEZA, P310, FLIP] as never), base: { textoLibreParaTodos: 'true' }, modeloDice: modelo('El JBL Flip 6 cuesta Bs 1.200; el envío cuesta Bs 50 y lo confirmamos con el equipo.', { lineas: [] }) }), ANA, mTexto('¿Cuánto cuesta el Flip 6?'));
    expect(cuerpo(t)).toContain('El JBL Flip 6 cuesta Bs 1.200');
    expect(cuerpo(t)).not.toMatch(/Bs 50|lo confirmamos/);
    expect(t.avisos).toHaveLength(0);
  });
});
