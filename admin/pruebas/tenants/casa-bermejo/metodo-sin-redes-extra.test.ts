// MÉTODO DEL TEXTO LIBRE (orden de Andres, 19/12/2026): con `textoLibreParaTodos` en true, la ÚNICA red sobre el texto de Haiku es la lista cerrada de reglas; ninguna otra rama
// (I-1 con el pedido vacío, «Regla estricta», compuerta de números de prueba, afirmaciones, anclado) lo descarta ni lo recorta. Con el dato apagado todo sigue como en main.
// Casos de la batería de 60 de Silvana: CB-08 (precios por mayor o unidad), CB-17 (tamaños y precios de freezers) y CB-21 (tarjeta o cuotas), con el pedido vacío.
import { describe, expect, it } from 'vitest';
import { ANA, BETO, catalogoOk, crear, hablar, mTexto, modelo, textos } from './mundo';

const PIEZAS = [
  { id: 'fz-199', nombre: 'Freezer Premier 199 L', area: 'Freezers', precio: 2950 },
  { id: 'fz-254', nombre: 'Freezer Premier 254 L', area: 'Freezers', precio: 3350 },
  { id: 'fz-299', nombre: 'Freezer Premier 299 L', area: 'Freezers', precio: 3700 },
].map((p) => ({ id: p.id, nombre: p.nombre, descripcion: 'Equipo nuevo.', area: p.area, precio: p.precio, moneda: 'BOB', activo: true, precioCentavos: p.precio * 100, stock: 5, disponible: true }));
const TIENDA = { direccion: 'Barrio 27 de Mayo, Bermejo', horario: 'Lunes a sábado de 6:00 a 18:00', telefono: '' };

const CASOS = [
  { id: 'CB-08', q: 'Los precios en la página son por mayor o unidad?', dice: 'Los precios publicados en la web son por unidad (minoristas). También trabajamos ventas al por mayor: dime qué productos y cantidades aproximadas te interesan y te paso con recepción para cotizarte.', huella: 'por unidad (minoristas)' },
  { id: 'CB-17', q: 'Qué tamaños de freezer tienen disponibles y precios?', dice: 'En freezers tenemos todos con 6 meses de garantía: Freezer Premier 199 L a Bs 2.950, Freezer Premier 254 L a Bs 3.350 y Freezer Premier 299 L a Bs 3.700. ¿Es para hogar o negocio?', huella: 'es para hogar o negocio' },
  { id: 'CB-21', q: 'Recibes tarjeta o se puede pagar en cuotas?', dice: 'Por este canal trabajamos con transferencia bancaria o QR, con pago total. Para consultar opciones con tarjeta o cuotas, te paso directo con recepción así te lo confirman.', huella: 'con tarjeta o cuotas' },
];
const pl = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

function turno(dice: string, q: string, encendido: boolean, enLista: boolean) {
  let llamadas = 0;
  const m = crear({ catalogo: catalogoOk({ tienda: TIENDA }, PIEZAS), modeloDice: () => { llamadas++; return modelo(dice); }, telefonosDePrueba: enLista ? `${ANA},${BETO}` : BETO, base: { textoLibreParaTodos: encendido ? 'true' : 'false' } });
  const t = hablar(m, ANA, mTexto(q));
  return { txt: pl(textos(t).join('\n')), avisos: t.avisos.length };
}

describe('método del texto libre: ninguna otra red descarta ni recorta el texto de Haiku (pedido vacío, interruptor encendido)', () => {
  for (const c of CASOS) for (const enLista of [true, false]) {
    it(`${c.id} · ${enLista ? 'número de prueba' : 'número fuera de la lista'}: el texto de Haiku sale entero`, () => {
      const r = turno(c.dice, c.q, true, enLista);
      expect(r.txt).toContain(pl(c.huella));
    });
  }
  for (const c of CASOS) {
    it(`${c.id} · con el interruptor APAGADO y un número fuera de la lista, el texto de Haiku NO sale (como en main)`, () => {
      expect(turno(c.dice, c.q, false, false).txt).not.toContain(pl(c.huella));
    });
  }
});

// Con el método encendido y el texto de Haiku, «Armar mensajes» NO agrega después la lista de coincidencias del código (CB-17: los freezers salían dos veces); con el interruptor apagado, igual que main.
const veces = (txt: string, frag: string) => txt.split(pl(frag)).length - 1;
function turnoLista(encendido: boolean) {
  const m = crear({ catalogo: catalogoOk({ tienda: TIENDA }, PIEZAS), modeloDice: modelo(CASOS[1]!.dice), telefonosDePrueba: `${ANA},${BETO}`, base: { textoLibreParaTodos: encendido ? 'true' : 'false' } });
  const r = pl(textos(hablar(m, ANA, mTexto(CASOS[1]!.q))).join('\n')); return r;
}
describe('método del texto libre: el texto de Haiku que lista freezers no lleva después la lista del código', () => {
  it('afirmada: encendido, cada freezer sale UNA sola vez y no hay bloque «Freezers (3)» del código', () => {
    const t = turnoLista(true);
    expect(veces(t, 'Freezer Premier 199 L')).toBe(1);
    expect(t).not.toContain(pl('*Freezers* (3)'));
  });
  it('NEGADA: con el interruptor apagado (como en main) no sale el texto de Haiku y responde el código con su lista de freezers', () => {
    const t = turnoLista(false);
    expect(t).not.toContain(pl('es para hogar o negocio'));
    expect(t).toContain(pl('Estos son los productos de Freezers'));
  });
});

// Regla 5 con las formas reales de Haiku (corrida real del 19/12/2026, CB-03 y CB-04): «lo confirmo/confirmamos con recepción» y «lo confirma nuestro equipo de recepción» son promesas a recepción:
// el texto sale ENTERO y el turno pasa con recepción (aviso y botón). Sin promesa («no manejamos dólares»), sale sin aviso.
const REAL = [
  'Los precios van en Bs. El equivalente exacto en dólares lo confirmo con recepción.',
  'Los precios van en pesos. El equivalente en dólares lo confirmamos con recepción.',
  'Los precios van en pesos. Si necesitas el equivalente en otra moneda, lo confirma nuestro equipo de recepción a la cotización oficial del día.',
];
function turnoAviso(dice: string, pregunta = '¿me lo pasas en otra moneda?') {
  const m = crear({ catalogo: catalogoOk({ tienda: TIENDA }, PIEZAS), modeloDice: modelo(dice), telefonosDePrueba: BETO, base: { textoLibreParaTodos: 'true' } });
  const t = hablar(m, ANA, mTexto(pregunta));
  return { txt: pl(textos(t).join('\n')), avisos: t.avisos.length, boton: JSON.stringify(t.mensajes.map((x) => x.payload)).includes('cta_url') };
}
describe('método del texto libre · regla 5: las promesas reales de Haiku pasan con recepción', () => {
  for (const dice of REAL) {
    it(`afirmada: sale entero, con aviso y botón: ${dice.slice(-60)}`, () => {
      const r = turnoAviso(dice);
      expect(r.txt).toContain(pl(dice.split('. ')[0]!));
      expect(r.txt).toContain(pl(dice.split('. ').slice(1).join('. ').replace(/\.$/, '')));
      expect(r.avisos).toBeGreaterThan(0);
      expect(r.boton).toBe(true);
    });
  }
  // «Pasar solo si acepta» (botón de Andres, 28/12/2026): los textos reales de Haiku ofrecían con una condición; salen enteros y no pasan.
  it.each(['Los precios van en Bs. Si quieres el equivalente exacto en dólares, lo confirmo con recepción.', 'Los precios van en pesos. Si necesitas el equivalente en dólares, lo confirmamos con recepción.'])('NEGADA: con condición sale entero y sin aviso: %s', (dice) => {
    const r = turnoAviso(dice);
    expect(r.txt).toContain(pl(dice));
    expect(r.avisos).toBe(0);
  });
  it('NEGADA: en tercera persona y con condición tampoco pasa si el cliente no lo pidió (con el pedido hecho, pasa: caso de arriba)', () => {
    const r = turnoAviso(REAL[2]!, '¿son nuevos?');
    expect(r.txt).toContain(pl(REAL[2]!));
    expect(r.avisos).toBe(0);
    expect(turnoAviso('El equivalente en otra moneda lo confirma nuestro equipo de recepción.', '¿son nuevos?').avisos).toBe(1);   // sin condición, sigue siendo promesa
  });
  it('NEGADA: «no manejamos dólares» sin promesa sale tal cual y sin aviso', () => {
    const r = turnoAviso('Los precios van en Bs. No manejamos dólares.');
    expect(r.txt).toContain(pl('No manejamos dólares.'));
    expect(r.avisos).toBe(0);
  });
});
