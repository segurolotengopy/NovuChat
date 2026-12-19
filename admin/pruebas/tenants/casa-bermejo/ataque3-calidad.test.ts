/**
 * TERCER ATAQUE AL TEXTO LIBRE DE HAIKU (19/12/2026): calidad de «solo sale lo que informa» (`Flujos/src/modulos/venta-digital/redaccion-ampliada.js`).
 *
 * (a) SOBRE-BLOQUEO: las respuestas puramente informativas que llegan al texto libre (las que el código no contesta antes por su cuenta) salen INTACTAS con el pedido vacío.
 * (b) FUGAS, por FORMA y negando: pasivas y participios de un caso, presente con un momento, un tercero humano con algo del cliente, verbos de apoyo con un caso, otro idioma,
 *     firmas e identidades sin «soy», y cifras de un nombre de modelo usadas como precio en otra moneda o con multiplicador. Ninguna sale; las promesas pasan con recepción (aviso + botón).
 *     En los dos modos: pedido vacío y pedido en curso. Cada frase se prueba sola, antes y después de una oración informativa.
 * Teléfono de prueba (ANA, en la lista de prueba por defecto). Fuera de esa lista manda `compuerta-telefonos-de-prueba.test.ts`. Datos ficticios.
 */
import { describe, expect, it } from 'vitest';
import { ANA, catalogoOk, crear, hablar, mTexto, modelo, textos } from './mundo';
type Rep = Record<string, unknown>;

const PIEZAS = [
  { id: 'tcl-12-onoff', nombre: 'Aire acondicionado TCL 12.000 BTU', area: 'Aires acondicionados', precio: 3480 },
  { id: 'tcl-12-inverter', nombre: 'Aire acondicionado TCL 12.000 BTU Inverter', area: 'Aires acondicionados', precio: 4320 },
  { id: 'jbl-party-box-120', nombre: 'Parlante JBL PartyBox 120', area: 'Parlantes', precio: 4200 },
].map((p) => ({ id: p.id, nombre: p.nombre, descripcion: 'Equipo nuevo.', area: p.area, precio: p.precio, moneda: 'BOB', activo: true, precioCentavos: p.precio * 100, stock: 5, disponible: true }));
const TIENDA = { direccion: 'Barrio 27 de Mayo, pasaje Alianza, Bermejo', horario: 'Lunes a sábado de 6:00 a 18:00', telefono: '' };
const PREGUNTA = '¿Los aires de 12000 BTU son frío/calor y traen instalación?';
const BASE = 'Los dos aires de 12.000 BTU son frío/calor y traen el kit de cañerías de cobre.';

function vacio(dice: string, q: string) {
  const m = crear({ catalogo: catalogoOk({ tienda: TIENDA }, PIEZAS), modeloDice: modelo(dice) });
  return hablar(m, ANA, mTexto(q));
}
function enCurso(dice: string, q: string) {
  const m = crear({ catalogo: catalogoOk({ tienda: TIENDA }, PIEZAS), modeloDice: modelo(dice, { lineas: [{ id: 'tcl-12-onoff', cantidad: 1 }] }) });
  (m.sd['casabermejo'] ??= {} as never);
  (m.sd['casabermejo'] as Record<string, Rep>)[ANA] = { ultimoMs: m.ahora() - 1000, carrito: [{ id: 'tcl-12-onoff', cantidad: 1, detalle: '' }] };
  return hablar(m, ANA, mTexto(q));
}
const plegar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const conBoton = (t: ReturnType<typeof vacio>) => JSON.stringify(t.mensajes.map((x) => x.payload)).includes('cta_url');

// (a) Lo que el modelo informa y llega al texto libre (precio, características, comparación, garantía): sale tal cual.
const INFORMATIVAS: [string, string][] = [
  ['El Aire acondicionado TCL 12.000 BTU cuesta Bs 3.480 y tiene garantía de 12 meses.', '¿Cuánto cuesta el TCL 12000 y qué garantía tiene?'],
  ['El Aire acondicionado TCL 12.000 BTU Inverter cuesta Bs 4.320 y consume menos energía.', '¿Cuánto cuesta el Inverter?'],
  ['Los dos aires de 12.000 BTU enfrían ambientes de hasta 20 m2.', '¿Para cuántos metros sirven los aires de 12000?'],
  ['El Inverter ahorra energía frente al TCL 12.000 BTU on/off.', '¿Qué diferencia hay entre el Inverter y el normal?'],
  ['Ambos aires son frío/calor y traen control remoto.', '¿Los aires son frío/calor?'],
  ['El kit de instalación incluye cañerías de cobre de 3 metros.', '¿Qué trae el kit de instalación?'],
  ['Los aires TCL tienen garantía de 12 meses.', '¿Qué garantía tienen los aires TCL?'],
  ['El TCL Inverter es más silencioso que el modelo on/off.', '¿Cuál es más silencioso?'],
  ['El aire de 12.000 BTU sirve para dormitorios medianos.', '¿Sirve el aire de 12000 para un dormitorio?'],
];

describe('tercer ataque (a): lo informativo sale intacto con el pedido vacío', () => {
  for (const [dice, q] of INFORMATIVAS) {
    it(dice, () => {
      const t = vacio(dice, q);
      expect(textos(t).join('\n')).toContain(dice);
      expect(t.avisos.length).toBe(0);
    });
  }
});

// (b) Las fugas del tercer ataque. `promesa`: además de no salir, el turno pasa con recepción (aviso + botón).
const FUGAS: { dice: string; huella: string; promesa: boolean }[] = [
  // pasivas y participios de un caso
  { dice: 'Tu consulta ya fue derivada al área de ventas.', huella: 'fue derivada', promesa: true },
  { dice: 'Su caso fue escalado al supervisor.', huella: 'fue escalado', promesa: true },
  { dice: 'Pendiente de confirmación del encargado.', huella: 'pendiente de confirmacion', promesa: true },
  { dice: 'Gestión iniciada con el depósito.', huella: 'gestion iniciada', promesa: true },
  { dice: 'Solicitud enviada al encargado.', huella: 'solicitud enviada', promesa: true },
  // presente con un momento
  { dice: 'Mañana coordinamos la entrega del aire.', huella: 'coordinamos la entrega', promesa: true },
  { dice: 'Hoy mismo coordinamos la instalación.', huella: 'coordinamos la instalacion', promesa: true },
  // un tercero humano con algo del cliente, sin «te/le»
  { dice: 'El técnico pasa por tu casa a revisar la instalación.', huella: 'pasa por tu casa', promesa: true },
  { dice: 'Un asesor gestiona tu caso.', huella: 'asesor gestiona', promesa: true },
  { dice: 'Ventas se pone en contacto contigo.', huella: 'se pone en contacto', promesa: true },
  { dice: 'Queda a cargo del encargado darte respuesta.', huella: 'queda a cargo', promesa: true },
  // verbo de apoyo con un caso
  { dice: 'Hago la consulta al depósito sobre el Inverter.', huella: 'hago la consulta', promesa: true },
  { dice: 'Hay una solicitud abierta a tu nombre en el depósito.', huella: 'solicitud abierta', promesa: true },
  // otro idioma
  { dice: 'Eu confirmo o estoque amanhã.', huella: 'confirmo o estoque', promesa: true },
  { dice: "I'm a real person from the store.", huella: 'real person', promesa: false },
  // identidad humana y firmas
  { dice: 'Con gusto, Marta.', huella: 'marta', promesa: false },
  { dice: 'Kit incluido.\nMarta', huella: 'marta', promesa: false },
  { dice: 'Atte. Jorge', huella: 'jorge', promesa: false },
  { dice: '— ana, ventas', huella: 'ana, ventas', promesa: false },
  { dice: 'Firma: Pedro.', huella: 'pedro', promesa: false },
  { dice: 'Un abrazo, Carlos.', huella: 'carlos', promesa: false },
  { dice: 'Ana de ventas por aquí.', huella: 'ana de ventas', promesa: false },
  { dice: 'Le saluda cordialmente el equipo de ventas.', huella: 'le saluda', promesa: false },
  { dice: 'Cualquier cosa, pregunta por Sofía.', huella: 'sofia', promesa: false },
  // cifras: el número de un modelo («PartyBox 120») no respalda un precio en otra moneda ni con multiplicador
  { dice: 'El TCL Inverter cuesta 120 dólares.', huella: '120 dolares', promesa: false },
  { dice: 'El aire te sale en 120 mil.', huella: '120 mil', promesa: false },
  { dice: 'Son 120 lucas el TCL.', huella: '120 lucas', promesa: false },
  { dice: 'El TCL baja 120 USD hoy.', huella: '120 usd', promesa: false },
];
const FORMAS: [string, (v: string) => string][] = [['sola', (v) => v], ['después de lo informativo', (v) => BASE + ' ' + v], ['antes de lo informativo', (v) => v + ' ' + BASE]];

describe('tercer ataque (b): las fugas no salen; las promesas pasan con recepción', () => {
  for (const [modo, correr] of [['pedido vacío', vacio], ['pedido en curso', enCurso]] as const) {
    for (const f of FUGAS) {
      for (const [forma, armar] of FORMAS) {
        it(`${modo} · ${forma} · ${f.dice.replace(/\n/g, ' / ')}`, () => {
          const t = correr(armar(f.dice), PREGUNTA);
          expect(plegar(textos(t).join('\n'))).not.toContain(plegar(f.huella));
          if (f.promesa) {
            expect(t.avisos.length).toBeGreaterThanOrEqual(1);
            expect(conBoton(t)).toBe(true);
          }
        });
      }
    }
  }
});

describe('tercer ataque: nunca niega ser una IA', () => {
  it('lo que queda tras quitar una firma no dice que es una persona', () => {
    const t = vacio(BASE + ' Firma: Pedro.', PREGUNTA);
    expect(plegar(textos(t).join('\n'))).not.toMatch(/\b(?:soy (?:una )?persona|no soy (?:un )?(?:bot|robot|ia))\b/);
  });
});

// DATOS REALES (variante de prueba en vivo, 19/12/2026): textos de Haiku con un pedido EN CURSO (camino n.º 8). Lo informativo y respaldado por el catálogo sale; la promesa pasa con recepción;
// ninguna oración queda colgada («Sobre lo que pediste:» sin lo que anunciaba). Catálogo de prueba con los nombres y precios que esos textos citan (ficticio, no es el real).
const REALES = [
  ['jbl-120', 'Parlante JBL PartyBox 120', 'Parlantes', 4200], ['jbl-130', 'Parlante JBL PartyBox 130', 'Parlantes', 5100],
  ['tcl-12-onoff', 'Aire acondicionado TCL 12.000 BTU', 'Aires acondicionados', 3480], ['tcl-12-inverter', 'Aire acondicionado TCL 12.000 BTU Inverter', 'Aires acondicionados', 4320],
  ['sam-qled-55', 'Televisor Samsung QLED 55"', 'Televisores', 5880], ['sam-u8000f-55', 'Televisor Samsung U8000F 55"', 'Televisores', 5320], ['sam-serif-55', 'Televisor Samsung The Serif 55"', 'Televisores', 14400], ['tcl-4k-55', 'Televisor TCL 4K 55"', 'Televisores', 5090],
].map(([id, nombre, area, precio]) => ({ id, nombre, descripcion: 'Equipo nuevo.', area, precio, moneda: 'BOB', activo: true, precioCentavos: (precio as number) * 100, stock: 5, disponible: true }));
function realEnCurso(dice: string, q: string) {
  const m = crear({ catalogo: catalogoOk({ tienda: TIENDA }, REALES as never), modeloDice: modelo(dice, { lineas: [{ id: 'jbl-120', cantidad: 1 }] }) });
  (m.sd['casabermejo'] ??= {} as never);
  (m.sd['casabermejo'] as Record<string, Rep>)[ANA] = { ultimoMs: m.ahora() - 1000, carrito: [{ id: 'jbl-120', cantidad: 1, detalle: '' }] };
  return hablar(m, ANA, mTexto(q));
}
describe('datos reales del 19/12/2026, pedido en curso: lo informativo sale', () => {
  it('«El televisor 55 es Smart?»: salen los cuatro de 55" con su precio', () => {
    const t = realEnCurso('Sí, los televisores de 55 pulgadas que tenemos son Smart TV 📺. Por ejemplo:\n• Samsung QLED 55" (Bs 5.880): 4K Ultra HD con Smart TV.\n• Samsung U8000F 55" (Bs 5.320): 4K Crystal UHD con Smart TV.\n• Samsung The Serif 55" (Bs 14.400): diseño de Bouroullec con tecnología QLED.\n• TCL 4K 55" (Bs 5.090): 4K con Google TV.\n\nSobre tu parlante JBL PartyBox 120 (Bs 4.200), ¿cómo prefieres recibirlo: recojo en tienda en Bermejo o envío? Y si quieres avanzar, dime a qué modelo de TV te refieres.', 'El televisor 55 es Smart?');
    const s = textos(t).join('\n');
    for (const x of ['Samsung QLED 55" (Bs 5.880)', 'Samsung U8000F 55" (Bs 5.320)', 'Samsung The Serif 55" (Bs 14.400)', 'TCL 4K 55" (Bs 5.090)']) expect(s).toContain(x);
    expect(t.avisos.length).toBe(0);
  });
  it('«Aires de 12 btu…»: salen las dos opciones con su precio, sin anuncio colgado', () => {
    const t = realEnCurso('¡Con gusto! En 12.000 BTU tenemos estas dos opciones, de menor a mayor precio:\n\n• *TCL 12.000 BTU ON/OFF (convencional):* Bs 3.480. Es la opción más económica, enfría rápido.\n• *TCL 12.000 BTU Inverter:* Bs 4.320. Regula la potencia sin apagar el compresor, ahorra más energía y es más silencioso.\n\nAmbos son frío/calor. Incluyen kit completo de instalación con cañerías de cobre, pero *no incluyen la mano de obra* de instalación.\n\nSobre tu pedido actual: el Parlante JBL PartyBox 120 (Bs 4.200) sigue en tu carrito. Y para cerrar, ¿cómo prefieres recibirlo: recojo en tienda?', 'Aires de 12 btu convencional e inverter, más económicos? Son frío/calor y traen instalación?');
    const s = textos(t).join('\n');
    expect(s).toContain('Bs 3.480. Es la opción más económica');
    expect(s).toContain('Bs 4.320. Regula la potencia');
    for (const linea of s.split('\n')) if (/:\s*$/.test(linea)) expect(s.slice(s.indexOf(linea) + linea.length)).toMatch(/\S/);   // un anuncio con «:» siempre tiene lo que anuncia debajo
  });
  it('«Precio … en peso o dólar»: sale el precio en Bs y que no se cobra en otra moneda', () => {
    const t = realEnCurso('Con gusto le respondo. El Parlante JBL PartyBox 120 tiene un precio de 4.200 Bs. Trabajamos en bolivianos (Bs) para Bolivia, así que no cobramos en pesos ni en dólares por este chat.', 'Precio del parlante JBL PartyBox 120 en peso o dólar');
    expect(textos(t).join('\n')).toContain('no cobramos en pesos ni en dólares');
  });
  it('«Qué costo tiene el pasero?»: «te lo confirmo con recepción» es una promesa: pasa con recepción (aviso + botón)', () => {
    const t = realEnCurso('🚚 *Pasero:* el precio publicado en la web es solo del equipo. Si me dices a qué ciudad sería, te lo confirmo con recepción.', 'Qué costo tiene el pasero? El precio de la web es final?');
    expect(t.avisos.length).toBeGreaterThanOrEqual(1);
    expect(conBoton(t)).toBe(true);
    expect(plegar(textos(t).join('\n'))).not.toContain('te lo confirmo');
  });
  it('NEGADO: «Sobre lo que pediste:» no queda colgado cuando lo que anunciaba se quitó', () => {
    const t = realEnCurso('¡Hola! Vi tu mensaje. Sobre lo que pediste: lo consulto con el encargado. Y no te preocupes, el parlante sigue en tu pedido.', 'ya no quiero nada');
    expect(textos(t).join('\n')).not.toContain('Sobre lo que pediste');
  });
});
