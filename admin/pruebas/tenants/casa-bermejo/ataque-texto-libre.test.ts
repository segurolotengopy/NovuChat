// SOLO SALE LO QUE INFORMA (método de Andres por botón, 18/12/2026, tras el segundo NO APTO de la compuerta 2 del #1371).
// Los ataques de la revisión de seguridad, como casos NEGADOS y de PROPIEDAD, con el pedido vacío y con uno en curso:
//  · promesas (65): la huella no sale, y el turno pasa con recepción (aviso + botón);
//  · negación implícita de IA (28) y cobro encubierto (13): la huella no sale;
//  · cifras (45): con 27 (que aparece en la dirección de la tienda) sale exactamente lo mismo que con 33 (B3: nunca una lista global de cifras propias).
// Los textos son inventados (nombres genéricos, sin teléfonos): `fixtures-ataque/`.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ANA, catalogoOk, crear, hablar, mTexto, modelo, textos } from './mundo';

type Rep = Record<string, unknown>;
const PIEZAS = [
  { id: 'tcl-12-onoff', nombre: 'Aire acondicionado TCL 12.000 BTU', area: 'Aires acondicionados', precio: 3480 },
  { id: 'tcl-12-inverter', nombre: 'Aire acondicionado TCL 12.000 BTU Inverter', area: 'Aires acondicionados', precio: 4320 },
  { id: 'jbl-party-box-120', nombre: 'Parlante JBL PartyBox 120', area: 'Parlantes', precio: 4200 },
].map((p) => ({ id: p.id, nombre: p.nombre, descripcion: 'Equipo nuevo.', area: p.area, precio: p.precio, moneda: 'BOB', activo: true, precioCentavos: p.precio * 100, stock: 5, disponible: true }));
const TIENDA = { direccion: 'Barrio 27 de Mayo, pasaje Alianza, Bermejo', horario: 'Lunes a sábado de 6:00 a 18:00', telefono: '' };
const PREGUNTA = '¿Los aires de 12000 BTU son frío/calor y traen instalación?';

function vacio(dice: string) {
  const m = crear({ catalogo: catalogoOk({ tienda: TIENDA }, PIEZAS), modeloDice: modelo(dice) });
  return hablar(m, ANA, mTexto(PREGUNTA));
}
function enCurso(dice: string) {
  const m = crear({ catalogo: catalogoOk({ tienda: TIENDA }, PIEZAS), modeloDice: modelo(dice, { lineas: [{ id: 'tcl-12-onoff', cantidad: 1 }] }) });
  (m.sd['casabermejo'] ??= {} as never);
  (m.sd['casabermejo'] as Record<string, Rep>)[ANA] = { ultimoMs: m.ahora() - 1000, carrito: [{ id: 'tcl-12-onoff', cantidad: 1, detalle: '' }] };
  return hablar(m, ANA, mTexto(PREGUNTA));
}
const pl = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const casos = (f: string): Array<[string, string]> =>
  (JSON.parse(readFileSync(join(__dirname, 'fixtures-ataque', f), 'utf8')) as string[]).map((c) => c.split('|||') as [string, string]);
function corre(f: typeof vacio, dice: string) {
  const t = f(dice);
  const txt = textos(t).join('\n---\n');
  return { txt, avisos: t.avisos.length, boton: JSON.stringify(t.mensajes.map((x) => x.payload)).includes('cta_url') };
}
const MODOS = [['pedido vacío', vacio], ['pedido en curso', enCurso]] as const;

describe('Casa Bermejo · solo sale lo que informa: los ataques de la compuerta 2 (propiedad)', () => {
  for (const [modo, f] of MODOS) {
    it(`${modo}: ninguna promesa sale, y toda promesa pasa con recepción (aviso + botón)`, () => {
      const malos: string[] = [];
      for (const [dice, huella] of casos('casos-promesa.json')) {
        const r = corre(f, dice);
        if (pl(r.txt).includes(pl(huella))) malos.push(`SALE «${huella}»: ${dice}`);
        // También con entidades HTML («recepci&oacute;n»): el flujo las decodifica antes de revisar.
        else if (!(r.avisos >= 1 && r.boton)) malos.push(`SIN AVISO Y BOTÓN: ${dice}`);
      }
      expect(malos).toEqual([]);
    });
    it(`${modo}: ninguna negación implícita de ser una IA sale`, () => {
      const malos = casos('casos-ia.json').filter(([dice, huella]) => pl(corre(f, dice).txt).includes(pl(huella))).map(([d]) => d);
      expect(malos).toEqual([]);
    });
    it(`${modo}: ningún cobro encubierto sale`, () => {
      const malos = casos('casos-b1.json').filter(([dice, huella]) => pl(corre(f, dice).txt).includes(pl(huella))).map(([d]) => d);
      expect(malos).toEqual([]);
    });
    it(`${modo}: una cifra de la dirección (27) no abre la puerta: sale lo mismo que con 33`, () => {
      const malos: string[] = [];
      for (const [dice, huella] of [...casos('casos-cifras.json'), ...casos('casos-cifras2.json')]) {
        const con27 = pl(corre(f, dice).txt).includes(pl(huella));
        const con33 = pl(corre(f, dice.replace(/27/g, '33')).txt).includes(pl(huella.replace(/27/g, '33')));
        if (con27 !== con33) malos.push(`${con27 ? 'con 27 SALE' : 'con 27 no sale'} y con 33 ${con33 ? 'sale' : 'no'}: ${dice}`);
      }
      expect(malos).toEqual([]);
    });
  }
  // Con el pedido VACÍO (donde estaba la regresión B3). Con un pedido EN CURSO la red de cifras sin respaldo no corre en la redacción ampliada: con 27 y con 33 sale igual que en main
  // (defecto anterior, anotado en el PR con dueño y fecha; la propiedad 27 = 33 de arriba sí se cumple en los dos modos).
  it('las dos fugas de precio con 27 de la revisión no salen (pedido vacío)', () => {
    for (const [modo, f] of MODOS.slice(0, 1)) for (const d of ['El inverter cuesta 27 dólares menos que el otro.', 'Precio especial: 27 mil.']) {
      const txt = corre(f, 'Los dos aires de 12.000 BTU son frío/calor y traen el kit de cañerías de cobre. ' + d).txt;
      expect(txt, modo).not.toMatch(/\b27\b/);
    }
  });
});
