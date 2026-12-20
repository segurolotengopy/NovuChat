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
