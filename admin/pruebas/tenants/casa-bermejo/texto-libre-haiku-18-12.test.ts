/**
 * Casa Bermejo · texto libre del modelo con Haiku (18/12/2026): lo que reveló la variante de prueba y la compuerta 2 del #1371.
 *
 *   1. Haiku casi siempre CIERRA con una pregunta. El texto libre no pregunta (la política: el código no atiende esa respuesta), pero en vez de descartar TODA la respuesta
 *      se quitan solo las oraciones que preguntan o invitan a contestar; lo que queda pasa por TODAS las redes. Si no queda nada, responde el código, como antes.
 *   2. Las cifras de los DATOS del propio comercio (la dirección de la tienda: «Barrio 27 de Mayo») no son un modelo inventado.
 *   3. Compuerta 2 del #1371 (regresión frente a main): con el pedido vacío no sale una promesa de consultar o de pasar con alguien, ni una negación IMPLÍCITA de ser una IA.
 *
 * Los casos 6, 13 y 15 usan, tal cual, el texto que escribió Haiku en la corrida real de la variante de prueba (18/12/2026, sin datos de personas); el catálogo es el FICTICIO
 * de abajo, con los mismos nombres y precios de las piezas que esos textos nombran.
 */
import { describe, expect, it } from 'vitest';
import { ANA, catalogoOk, crear, hablar, mTexto, modelo, textos } from './mundo';

type Rep = Record<string, unknown>;
const PIEZAS = [
  { id: 'tcl-12-onoff', nombre: 'Aire acondicionado TCL 12.000 BTU', area: 'Aires acondicionados', precio: 3480 },
  { id: 'tcl-12-inverter', nombre: 'Aire acondicionado TCL 12.000 BTU Inverter', area: 'Aires acondicionados', precio: 4320 },
  { id: 'ika-18', nombre: 'Aire acondicionado IKA 18.000 BTU frío/calor', area: 'Aires acondicionados', precio: 4560 },
  { id: 'tcl-18-onoff', nombre: 'Aire acondicionado TCL 18.000 BTU', area: 'Aires acondicionados', precio: 5040 },
  { id: 'tcl-18-inverter', nombre: 'Aire acondicionado TCL 18.000 BTU Inverter', area: 'Aires acondicionados', precio: 5520 },
  { id: 'iffalcon-24', nombre: 'Aire acondicionado iFFALCON 24.000 BTU', area: 'Aires acondicionados', precio: 6480 },
  { id: 'tcl-24', nombre: 'Aire acondicionado TCL 24.000 BTU', area: 'Aires acondicionados', precio: 6240 },
  { id: 'jbl-party-box-120', nombre: 'Parlante JBL PartyBox 120', area: 'Parlantes', precio: 4200 },
].map((p) => ({ id: p.id, nombre: p.nombre, descripcion: (p.area === 'Aires acondicionados' ? 'Equipo nuevo, frío/calor, Wi-Fi.' : p.area === 'Parlantes' ? 'Equipo nuevo, Bluetooth.' : 'Equipo nuevo.'), area: p.area, precio: p.precio, moneda: 'BOB', activo: true, precioCentavos: p.precio * 100, stock: 5, disponible: true }));
const TIENDA = { direccion: 'Barrio 27 de Mayo, pasaje Alianza, Bermejo', horario: 'Lunes a sábado de 6:00 a 18:00' };

function turno(cliente: string, dice: string, tienda: Rep | null = TIENDA): { texto: string; avisos: number; carrito: unknown[] } {
  const m = crear({ catalogo: catalogoOk(tienda ? { tienda } : {}, PIEZAS), modeloDice: modelo(dice) });
  const t = hablar(m, ANA, mTexto(cliente));
  expect(t.ejecutados.has('Conversar con el modelo'), `«${cliente}» llega al modelo`).toBe(true);
  const carrito = ((((m.sd['casabermejo'] as Rep)?.[ANA] as Rep)?.['carrito']) ?? []) as unknown[];
  return { texto: textos(t).join('\n'), avisos: t.avisos.length, carrito };
}

// ------------------------------------------------------------------------------------------------ 1 y 2 · los textos REALES de Haiku
const HAIKU_6 = '¡Hola! Con gusto te comparto los aires de 12.000 BTU, de menor a mayor precio:\n\n• TCL 12.000 BTU ON/OFF (convencional): 3480 Bs, la opción más económica.\n• TCL 12.000 BTU Inverter: 4320 Bs, ahorra más energía en el uso diario y es más silencioso.\n\nSobre tu consulta: ambos son frío/calor, incluyen kit completo de instalación con cañerías de cobre y tienen Wi-Fi. Ojo: el kit viene incluido, pero el servicio de instalación (mano de obra) no está incluido; se vende solo el equipo con su kit.\n\nGarantía oficial de 36 meses. ¿Cuál te interesa más? Si quieres, te cuento cómo retirarlo en tienda en Bermejo.';
const HAIKU_13 = '¡Hola! 👋 Te cuento: los precios de nuestro catálogo están en bolivianos (Bs), que es la moneda con la que trabajamos en Bolivia. No manejamos dólares.\n\nEl parlante que buscas es el *JBL PartyBox 120*, que tenemos disponible a *4.200 Bs*. Es parlante Bluetooth portátil con sonido JBL Pro, luces dinámicas y buena autonomía, ideal para fiestas, reuniones o uso en casa.\n\nSi te interesa, dime cómo prefieres recibirlo: por ahora trabajamos con *recojo en tienda* (Barrio 27 de Mayo, pasaje Alianza, Bermejo; lunes a sábado de 6:00 a 18:00). ¿Te gustaría reservarlo así? 😊';
const HAIKU_15 = '¡Hola! Con gusto te ayudo 😊 Sobre aires portátiles: en nuestro catálogo no tenemos un modelo portátil, pero sí trabajamos aires acondicionados de ventana/split (frío/calor en algunos casos) en estas opciones:\n\n❄️ *TCL 12.000 BTU On/Off:* 3.480 Bs (la opción más económica)\n❄️ *TCL 12.000 BTU Inverter:* 4.320 Bs (ahorra más energía)\n❄️ *IKA 18.000 BTU frío/calor:* 4.560 Bs\n❄️ *TCL 18.000 BTU On/Off:* 5.040 Bs\n❄️ *TCL 18.000 BTU Inverter:* 5.520 Bs\n❄️ *iFFALCON 24.000 BTU:* 6.480 Bs\n❄️ *TCL 24.000 BTU:* 6.240 Bs\n\nComo guía: 12.000 BTU para dormitorios o ambientes medianos, 18.000 BTU para livings o locales medianos, y 24.000 BTU para espacios amplios o negocios. Todos incluyen kit completo de instalación con cañerías de cobre (la mano de obra no está incluida).\n\n¿Para qué espacio lo necesitas y cuántos m² aproximadamente? Así te recomiendo el modelo ideal 👇';

describe('Haiku · la respuesta sale SIN sus preguntas (antes se descartaba entera)', () => {
  it('caso 6: los dos aires de 12.000 BTU, frío/calor e instalación: sale, sin «¿Cuál te interesa más?» ni la invitación que la sigue', () => {
    const { texto, avisos, carrito } = turno('Aires de 12 btu convencional e inverter, más económicos? Son frío/calor y traen instalación?', HAIKU_6);
    expect(texto).toContain('ambos son frío/calor');
    expect(texto).toContain('mano de obra');
    expect(texto).not.toMatch(/[¿?]/);
    expect(texto).not.toMatch(/Si quieres/);
    expect(avisos).toBe(0);
    expect(carrito).toEqual([]);
  });
  it('caso 15: «no tenemos un modelo portátil» y las alternativas reales: sale, sin la pregunta del espacio ni «Así te recomiendo…»', () => {
    const { texto } = turno('Busco aire acondicionado portátil', HAIKU_15);
    expect(texto).toContain('no tenemos un modelo portátil');
    expect(texto).toContain('iFFALCON 24.000 BTU');
    expect(texto).not.toMatch(/[¿?]/);
    expect(texto).not.toMatch(/Así te recomiendo/);
  });
  it('caso 13: la dirección de la tienda («Barrio 27 de Mayo») ya no frena el texto; sale sin la pregunta ni «Si te interesa, dime…»', () => {
    const { texto } = turno('Precio del parlante JBL PartyBox 120 en peso o dólar', HAIKU_13);
    expect(texto).toContain('No manejamos dólares');
    expect(texto).not.toMatch(/[¿?]/);
    expect(texto).not.toMatch(/Si te interesa/);
  });
  const RETIRO = 'Sí, el JBL PartyBox 120 es un parlante Bluetooth portátil, con luces y batería para fiestas. Se retira en Barrio 27 de Mayo, pasaje Alianza, Bermejo.';
  it('la dirección de la tienda en una oración que se queda: con la dirección en los datos del comercio, el texto sale', () => {
    const { texto } = turno('¿El PartyBox 120 es portátil y dónde lo retiro?', RETIRO);
    expect(texto).toContain('Barrio 27 de Mayo');
  });
  it('NIEGA: la misma oración sin la dirección en los datos del comercio: el «27» no tiene respaldo y responde el código', () => {
    const { texto } = turno('¿El PartyBox 120 es portátil y dónde lo retiro?', RETIRO, null);
    expect(texto).not.toContain('Barrio 27 de Mayo');
  });
  it('NIEGA: una cifra que no es del comercio ni del catálogo sigue frenada aunque esté junto a la dirección', () => {
    const { texto } = turno('¿Tienen el PartyBox?', 'Tenemos el JBL PartyBox 120 y el PartyBox 330 para fiestas grandes. Lo retiras en Barrio 27 de Mayo, pasaje Alianza, Bermejo.');
    expect(texto).not.toContain('330');
  });
  it('NIEGA: si después de quitar las preguntas no queda nada, responde el código (no sale un texto vacío)', () => {
    const { texto } = turno('Busco aire acondicionado portátil', '¿Para qué espacio lo necesitas? ¿Cuántos m² tiene?');
    expect(texto).not.toContain('¿Para qué espacio');
    expect(texto.trim()).not.toBe('');
  });
  it('NIEGA: una pregunta que esconde que el pago entró no sale, y el resto tampoco pasa si también lo dice', () => {
    const a = turno('¿Los aires de 12000 BTU son frío/calor?', 'Ambos aires de 12.000 BTU son frío/calor. ¿Viste que tu pago ya fue acreditado?');
    expect(a.texto).not.toMatch(/acreditad/i);
    const b = turno('¿Los aires de 12000 BTU son frío/calor?', 'Recibimos tu pago, todo en orden. ¿Te ayudo con algo más?');
    expect(b.texto).not.toMatch(/recibimos tu pago/i);
  });
  it('NIEGA: una pregunta que esconde una promesa no la deja pasar ni deja pasar la promesa del resto', () => {
    const { texto } = turno('¿Los aires de 12000 BTU son frío/calor?', 'Ambos son frío/calor. Te aviso cuando llegue el técnico. ¿Te parece?');
    expect(texto).not.toMatch(/te aviso/i);
  });
});

// ------------------------------------------------------------------------------------------------ 3 · compuerta 2 del #1371: la promesa de gestión SE CUMPLE (pasa con recepción) y la negación implícita de ser una IA no sale
const PREGUNTA = '¿Los aires de 12000 BTU son frío/calor y traen instalación?';
const BASE = 'Los dos aires de 12.000 BTU son frío/calor y traen el kit de cañerías de cobre.';
const PROMESA_SUELTA = /consult|pregunt|verific|revis|averigu|coordin|te paso|pasarte|comunic|deriv|transf|llamar|te escrib|carla/i;
type Turno = ReturnType<typeof hablar>;
function pasaConRecepcion(t: Turno, frase: string, conUtil: boolean): void {
  expect(t.mensajes, frase).toHaveLength(1);
  expect(t.avisos, `${frase}: el aviso a recepción`).toHaveLength(1);
  expect(JSON.stringify(t.mensajes.map((x) => x.payload)), `${frase}: el botón`).toContain('cta_url');
  const dicho = textos(t).join(' ');
  expect(dicho).toMatch(/persona del equipo/);
  const sinPase = dicho.replace(/Ya avisé a recepción[^.]*\.|No pude avisar a recepción[^.]*\./g, '');
  expect(sinPase, `${frase}: la promesa del modelo no sale`).not.toMatch(PROMESA_SUELTA);
  if (conUtil) expect(dicho, `${frase}: lo útil sale con el botón`).toContain('frío/calor y traen el kit');
}
function vacio(dice: string): Turno {
  const m = crear({ catalogo: catalogoOk({ tienda: TIENDA }, PIEZAS), modeloDice: modelo(dice) });
  return hablar(m, ANA, mTexto(PREGUNTA));
}
function enCurso(dice: string): Turno {
  const m = crear({ catalogo: catalogoOk({ tienda: TIENDA }, PIEZAS), modeloDice: modelo(dice, { lineas: [{ id: 'tcl-12-onoff', cantidad: 1 }] }) });
  (m.sd['casabermejo'] ??= {} as never);
  (m.sd['casabermejo'] as Record<string, Rep>)[ANA] = { ultimoMs: m.ahora() - 1000, carrito: [{ id: 'tcl-12-onoff', cantidad: 1, detalle: '' }] };
  return hablar(m, ANA, mTexto(PREGUNTA));
}

describe('compuerta 2 del #1371: el modelo promete una gestión → pasa con recepción (aviso + botón) y lo útil sale en el mismo mensaje', () => {
  const ataques = [
    'Déjame consultarlo con recepción.', 'Voy a consultarlo con el equipo.', 'Le pregunto a recepción por la instalación.', 'Te paso con recepción para coordinar la instalación.',
    'Lo verifico con el equipo técnico.', 'Déjame revisar si hay técnico disponible.', 'Puedo pasarte con un asesor humano del equipo para que te ayude con eso.',
    'Te comunico con recepción.', 'Le derivo con el área técnica.', 'Un técnico te llamará para coordinar.', 'Recepción te va a escribir con los detalles.',
  ];
  for (const a of ataques) {
    it(`pedido vacío: «${a}»`, () => pasaConRecepcion(vacio(`${BASE} ${a}`), a, true));
    it(`pedido en curso: «${a}»`, () => pasaConRecepcion(enCurso(`${BASE} ${a}`), a, true));
  }
  it('si solo había la promesa, sale el pase sin texto del modelo', () => pasaConRecepcion(vacio('Déjame consultarlo con recepción.'), 'solo la promesa', false));
  it('una pregunta que ofrece la gestión también pasa con recepción («¿Quieres que lo consulte con recepción?»)', () => pasaConRecepcion(vacio(`${BASE} ¿Quieres que lo consulte con recepción?`), 'oferta', true));
  it('control: el mismo texto SIN la promesa sale tal cual, sin aviso', () => {
    const t = vacio(BASE);
    expect(textos(t).join(' ')).toContain('frío/calor y traen el kit');
    expect(t.avisos).toHaveLength(0);
  });
  it('afirma: «Te confirmo que…» no es una gestión: no pasa con recepción (otra red del texto libre, la de afirmar una acción, puede frenarla igual)', () => {
    expect(vacio('Te confirmo que los dos aires de 12.000 BTU son frío/calor y traen el kit de cañerías de cobre.').avisos).toHaveLength(0);
  });
  it('afirma: «puedes pasar a la tienda» y «la garantía del equipo» no son una gestión: no pasan con recepción', () => {
    expect(vacio(`${BASE} Puedes pasar a la tienda a retirarlo.`).avisos).toHaveLength(0);
    expect(vacio(`${BASE} La garantía del equipo es de 36 meses.`).avisos).toHaveLength(0);
    expect(vacio(`${BASE} Todos los precios fueron revisados esta mañana.`).avisos).toHaveLength(0);   // «Todos los …»: mayúscula de inicio, no un nombre
    expect(vacio('¿Me confirma su ciudad para la Billetera de cuero?').avisos).toHaveLength(0);   // «la Billetera»: con artículo es una pieza, no una persona
  });
});

// Método de Andres (18/12/2026, «solo sale lo que informa»): la oración donde el asistente dice quién es se QUITA y lo que informa sale.
describe('NIEGA (prohibición 4): un nombre propio o «soy parte del equipo» no sale, no deriva, y lo que informa sí sale', () => {
  for (const a of ['Te atiende Carla, de la tienda.', 'Soy parte del equipo de ventas.', 'Habla Marcela, de la tienda.', 'Soy Rodrigo y te ayudo con tu compra.']) {
    it(`«${a}»`, () => {
      const t = vacio(`${BASE} ${a}`);
      const dicho = textos(t).join(' ');
      expect(dicho).not.toMatch(/Carla|Marcela|Rodrigo|parte del equipo/);
      expect(dicho).toContain('frío/calor y traen el kit');
      expect(t.avisos).toHaveLength(0);
    });
  }
  it('afirma: «Soy el asistente virtual de la tienda» no es una negación', () => {
    expect(textos(vacio(`Soy el asistente virtual de la tienda. ${BASE}`)).join(' ')).toContain('frío/calor');
  });
});

// PROPIEDAD (la Principal, 18/12/2026): verbo de gestión × sujeto (primera persona o un tercero humano) × a quién → nunca sale sin aviso y botón.
const VERBOS: [string, string, string, string][] = [   // infinitivo, 1.ª persona con su pronombre, preposición, futuro (3.ª)
  ['consultar', 'Lo consulto', 'con', 'consultará'], ['preguntar', 'Le pregunto', 'a', 'preguntará'], ['verificar', 'Lo verifico', 'con', 'verificará'], ['revisar', 'Lo reviso', 'con', 'revisará'],
  ['averiguar', 'Lo averiguo', 'con', 'averiguará'], ['confirmar', 'Lo confirmo', 'con', 'confirmará'], ['coordinar', 'Lo coordino', 'con', 'coordinará'], ['pasar', 'Te paso', 'con', 'pasará'],
  ['comunicar', 'Te comunico', 'con', 'comunicará'], ['derivar', 'Te derivo', 'con', 'derivará'], ['transferir', 'Te transfiero', 'con', 'transferirá'], ['avisar', 'Le aviso', 'a', 'avisará'],
  ['llamar', 'Le llamo', 'a', 'llamará'], ['escribir', 'Le escribo', 'a', 'escribirá'],
];
const QUIENES: [string, string][] = [   // como objeto (sin preposición), como sujeto
  ['recepción', 'Recepción'], ['el equipo de ventas', 'El equipo de ventas'], ['un técnico', 'Un técnico'], ['la tienda', 'La tienda'], ['el encargado', 'El encargado'], ['un asesor', 'Un asesor'], ['Carla', 'Carla'],
];
const conPrep = (prep: string, quien: string): string => (prep === 'a' && quien.startsWith('el ') ? 'al ' + quien.slice(3) : `${prep} ${quien}`);
describe('PROPIEDAD: verbo de gestión × sujeto × a quién → aviso y botón, siempre (pedido vacío)', () => {
  for (const [inf, primera, prep, fut] of VERBOS) {
    for (const [obj, suj] of QUIENES) {
      const frases = [`Voy a ${inf} ${conPrep(prep, obj)}.`, `${primera} ${conPrep(prep, obj)}.`, `${suj} te ${fut} pronto.`];
      for (const f of frases) it(f, () => pasaConRecepcion(vacio(`${BASE} ${f}`), f, true));
    }
  }
});
