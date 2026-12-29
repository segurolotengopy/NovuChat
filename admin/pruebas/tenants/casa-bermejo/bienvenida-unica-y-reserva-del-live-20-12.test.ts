/**
 * Batería de Silvana medida con Haiku real sobre producción (20/12/2026): cuatro defectos del CÓDIGO sobre textos reales de Haiku. Mensajes por conversación: 0 agregados, 0 quitados.
 *
 *  1. SALUDO EN RÁFAGA. «Buen día» / «Soy Matías de Mendoza» / «Estuve viendo su live» (tres mensajes seguidos de Argentina): el código saluda con nombre y lugar y Haiku abrió su texto con
 *     OTRA bienvenida («¡Hola Matías, bienvenido desde Mendoza! 👋»). El código ya quitaba la bienvenida de Haiku cuando era solo saludo y nombre («¡Hola Matías, buen día!»), pero no la que
 *     dice desde dónde escribe el cliente: salían dos bienvenidas. Ahora sale UNA, la del código, con todo lo demás que escribió Haiku (el enlace del grupo incluido). Si la frase
 *     de Haiku sigue con otra cosa («¡Hola Matías, qué bueno que nos escribes desde Mendoza!», medido el mismo día), se quitan solo el saludo y el nombre y lo demás sale entero.
 *  2. RESERVA DEL PARTYBOX 720 POR EL LIVE. Haiku contestó bien (precio del catálogo, envío aparte y «te paso con recepción» para la reserva) y el cliente recibió SOLO el pase fijo: la red de
 *     pago afirmado (regla 1 del método del texto libre) leyó «no tengo un dato de reserva o promo verificado…, así que no quiero inventarte un monto» como un pago verificado («verificado» y
 *     «monto» en la misma oración). Negar tener un dato verificado no afirma ningún pago: ahora sale el texto de Haiku ENTERO con el aviso y el botón (opción B, botón de Andres del 18/12/2026).
 *     Los pagos afirmados siguen sin salir, también pegados a esa negación.
 * Los textos de Haiku son los crudos de la medición del 20/12/2026 (enlace del grupo y catálogo ficticios).
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import type { ResultadoTurno } from '../../lib/n8n-de-mentira';
import { ANA, ARGENTINO, BETO, catalogoOk, crear, entrega, hablar, mTexto, modelo, textos, valorMeta } from './mundo';

const GRUPO = 'https://chat.whatsapp.com/' + 'GrupoDePruebaDelLive';
const PIEZA_AR = { id: 'parlante-jbl-partybox-720', nombre: 'Parlante JBL PartyBox 720', descripcion: 'Luces LED.', area: 'Parlantes', precio: 1320000, moneda: 'ARS', activo: true, precioCentavos: 132000000, stock: 5, disponible: true };
const PIEZA_BO = { ...PIEZA_AR, precio: 8400, moneda: 'BOB', precioCentavos: 840000 };
const veces = (re: RegExp, s: string): number => (s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().match(new RegExp(re.source, 'g')) ?? []).length;

// ------------------------------------------------------------------------------------------------------------------------------------------------- 1. el saludo en ráfaga
/** Los tres mensajes seguidos del cliente de Argentina: el servidor de la ráfaga devuelve los tres y responde UN turno (el último). */
function rafaga(dice: string, partes = ['Buen día', 'Soy Matías de Mendoza', 'Estuve viendo su live']): { texto: string; turnos: ResultadoTurno[] } {
  const m = crear({ catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never), base: { tratamiento: 'tu', textoLibreParaTodos: 'true', grupoEnlace: GRUPO }, telefonosDePrueba: ARGENTINO, modeloDice: (() => modelo(dice)) as never });
  const hilo = partes.map((texto, i) => ({ idMeta: `wamid.SALUDO${i}`, tipo: 'text', texto, ms: 1_000_000 + i * 2000 }));
  m.dobles['Consultar ráfaga'] = () => ({ rafaga: { v: 1, fragmentos: hilo } });
  const turnos = partes.map((texto, i) => m.turno(entrega(valorMeta(mTexto(texto), ARGENTINO, { wamid: `wamid.SALUDO${i}` }))));
  return { texto: turnos.flatMap((t) => textos(t)).join('\n---\n'), turnos };
}
const HAIKU_SALUDO = `¡Hola Matías, bienvenido desde Mendoza! 👋 Qué bueno que nos viste en el Live. Aquí tienes el enlace directo a nuestro grupo oficial de WhatsApp: ${GRUPO}\n\nComo me escribiste desde Argentina, los precios están en pesos argentinos (ARS) y enviamos a toda Argentina por Andreani, Buspack, Centerpack, Balut o Flecha Carga. 🚚\n\n¿Qué producto te interesa? Cuéntame cuál buscas y te paso el precio y el detalle.`;

describe('saludo en ráfaga de un cliente de Mendoza que vio el live: sale UNA sola bienvenida', () => {
  it('AFIRMADA: un solo mensaje, con la bienvenida del código y, debajo, todo lo que Haiku escribió después de su saludo (el enlace del grupo incluido)', () => {
    const r = rafaga(HAIKU_SALUDO);
    expect(r.turnos.filter((t) => t.mensajes.length > 0)).toHaveLength(1);
    expect(r.texto).toMatch(/^¡Hola, Matías! Soy el asistente virtual de [^.]+\. Qué gusto saludarte desde Mendoza tras ver el Live\. Hacemos envíos a toda Argentina\.\n\nQué bueno que nos viste en el Live\. Aquí tienes el enlace directo/);
    expect(r.texto).toContain(GRUPO);
    expect(r.texto).toContain('enviamos a toda Argentina por Andreani, Buspack, Centerpack, Balut o Flecha Carga');
    expect(r.texto).toContain('Cuéntame cuál buscas y te paso el precio y el detalle.');
  });
  it('NEGADA: la bienvenida de Haiku («¡Hola Matías, bienvenido desde Mendoza! 👋») no sale; «hola» y «bienvenid…» aparecen una sola vez', () => {
    const r = rafaga(HAIKU_SALUDO);
    expect(r.texto).not.toContain('bienvenido desde Mendoza');
    expect(r.texto).not.toContain('👋');
    expect(veces(/hola|bienvenid/, r.texto)).toBe(1);
  });
  it('AFIRMADA: la otra forma medida («… desde Mendoza! 🙌 Aquí tienes el enlace…», un solo mensaje del cliente) tampoco repite la bienvenida', () => {
    const m = crear({ catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never), base: { tratamiento: 'tu', textoLibreParaTodos: 'true', grupoEnlace: GRUPO }, telefonosDePrueba: ARGENTINO, modeloDice: (() => modelo(`¡Hola Matías, bienvenido desde Mendoza! 🙌 Aquí tienes el enlace directo a nuestro grupo oficial de WhatsApp: ${GRUPO}\n\nCuéntame qué producto te interesa.`)) as never });
    const x = textos(hablar(m, ARGENTINO, mTexto('Soy Matías de Mendoza, estuve viendo su live'))).join('\n');
    expect(x).toMatch(/Hacemos envíos a toda Argentina\.\n\nAquí tienes el enlace directo a nuestro grupo oficial de WhatsApp: /);
    expect(veces(/hola|bienvenid/, x)).toBe(1);
    expect(x).not.toContain('🙌');
  });
  it('AFIRMADA: la forma de la segunda medición con Haiku real («¡Hola Matías, qué bueno que nos escribes desde Mendoza! 😊 Sí, enviamos…») pierde solo el saludo y el nombre: lo demás sale entero', () => {
    const r = rafaga(`¡Hola Matías, qué bueno que nos escribes desde Mendoza! 😊 Sí, enviamos a toda Argentina por Andreani, Buspack, Centerpack, Balut o Flecha Carga, la que prefieras.\n\nPara el grupo oficial de WhatsApp (prioridad para clientes del Live), aquí tienes el enlace: ${GRUPO}`);
    expect(r.texto).toMatch(/Hacemos envíos a toda Argentina\.\n\n¡Qué bueno que nos escribes desde Mendoza! 😊 Sí, enviamos a toda Argentina por Andreani, Buspack, Centerpack, Balut o Flecha Carga, la que prefieras\./);
    expect(r.texto).toContain(GRUPO);
    expect(veces(/hola|bienvenid/, r.texto)).toBe(1);
  });
  it('NEGADA: una primera frase con saludo que además INFORMA («¡Hola Matías, a Mendoza enviamos por Andreani!») conserva lo que informa: solo se van el saludo y el nombre', () => {
    const r = rafaga('¡Hola Matías, a Mendoza enviamos por Andreani! Cuéntame qué equipo te interesa.');
    expect(r.texto).toContain('¡A Mendoza enviamos por Andreani! Cuéntame qué equipo te interesa.');
    expect(veces(/hola|bienvenid/, r.texto)).toBe(1);
  });
  it('NEGADA: un texto de Haiku que no abre con un saludo («Holanda…», «Te cuento: hola…») sale tal cual, sin cambiar una letra', () => {
    for (const dice of ['Holanda no está en la lista, Matías: enviamos a toda Argentina.', 'Te cuento, Matías: enviamos a toda Argentina. Hola de nuevo si vuelves.']) expect(rafaga(dice).texto).toContain(dice);
  });
  // Botón de Andres (21/12/2026, «Quitar el segundo ¡Hola!»): sin lugar el saludo es el de siempre y la bienvenida de Haiku tampoco sale; lo demás de su texto, sí.
  it('AFIRMADA: sin un lugar de la lista el saludo es el de siempre, sin la bienvenida de Haiku, y lo demás de su texto sale', () => {
    const r = rafaga(HAIKU_SALUDO, ['Buen día', 'Soy Matías', 'Estuve viendo su live']);
    expect(r.texto).not.toMatch(/saludarte desde/);
    expect(r.texto).not.toContain('¡Hola Matías, bienvenido desde Mendoza!');
    expect(r.texto).toContain('Qué bueno que nos viste en el Live.');
  });
});

// ------------------------------------------------------------------------------------------------------------------------------------------------- 2. la reserva del live
const PIDE_RESERVA = 'Cuanto es la reserva para el party box 720, por el live';
const HAIKU_RESERVA = '¡Hola! Por el live no tengo un dato de reserva o promo verificado para el PartyBox 720, así que no quiero inventarte un monto. Lo que sí te puedo confirmar es el precio vigente en el catálogo: el JBL PartyBox 720 está en 8.400 Bs (el precio corresponde al equipo; el costo del envío se suma aparte y se confirma antes de pagar).\n\nPara el detalle de la reserva del live te paso con nuestro equipo de recepción, así te lo confirman puntualmente. ¿Te parece? Mientras tanto, ¿cómo prefieres recibirlo: retiro en tienda o envío?';
const PASE = 'Con gusto: esto lo ve directamente una persona del equipo. Ya avisé a recepción; también puedes escribirle directo con el botón.';
type Quien = 'prueba' | 'fuera';
function reserva(dice: string, quien: Quien, enCurso = false) {
  const m = crear({ catalogo: catalogoOk({}, [PIEZA_BO] as never), base: { tratamiento: 'tu', textoLibreParaTodos: 'true' }, telefonosDePrueba: quien === 'prueba' ? `${ANA},${BETO}` : BETO, modeloDice: modelo(dice, enCurso ? { lineas: [{ id: PIEZA_BO.id, cantidad: 1 }] } : {}) });
  if (enCurso) {
    (m.sd['casabermejo'] ??= {} as never);
    (m.sd['casabermejo'] as Record<string, J>)[ANA] = { ultimoMs: m.ahora() - 1000, carrito: [{ id: PIEZA_BO.id, cantidad: 1, detalle: '' }] };
  }
  const t = hablar(m, ANA, mTexto(PIDE_RESERVA));
  return { txt: textos(t).join('\n---\n'), n: t.mensajes.length, avisos: t.avisos.length, boton: JSON.stringify(t.mensajes.map((x) => x.payload)).includes('cta_url') };
}
const sinTildes = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

describe('reserva del PartyBox 720 por el live: el texto de Haiku sale entero con el pase a recepción (opción B)', () => {
  for (const quien of ['prueba', 'fuera'] as const) {
    it(`AFIRMADA · número ${quien === 'prueba' ? 'de la lista de prueba' : 'fuera de la lista'}: en UN mensaje, el texto de Haiku (precio del catálogo, envío aparte, la reserva con recepción) y después el pase, con aviso y botón`, () => {
      const r = reserva(HAIKU_RESERVA, quien);
      expect(r.n).toBe(1);
      expect(r.txt).toContain('no tengo un dato de reserva o promo verificado para el PartyBox 720');
      expect(r.txt).toContain('el JBL PartyBox 720 está en Bs 8.400');
      expect(r.txt).toContain('el costo del envío se suma aparte y se confirma antes de pagar');
      expect(r.txt).toContain('Para el detalle de la reserva del live te paso con nuestro equipo de recepción');
      expect(r.txt.trim().endsWith(PASE)).toBe(true);
      expect(r.avisos).toBeGreaterThan(0);
      expect(r.boton).toBe(true);
    });
    it(`NEGADA · número ${quien === 'prueba' ? 'de la lista de prueba' : 'fuera de la lista'}: el cliente NO recibe solo el pase fijo (el texto de Haiku no se reemplaza)`, () => {
      const r = reserva(HAIKU_RESERVA, quien);
      expect(r.txt.trim()).not.toBe(PASE);
      expect(sinTildes(r.txt)).toContain('bs 8.400');
    });
  }
  it('AFIRMADA · con un pedido en curso: el mismo texto también sale entero con el pase (la negación de un dato verificado no es un pago)', () => {
    const r = reserva(HAIKU_RESERVA, 'prueba', true);
    expect(r.txt).toContain('no tengo un dato de reserva o promo verificado para el PartyBox 720');
    expect(r.boton).toBe(true);
  });
});

describe('la prohibición 3 sigue entera: un pago afirmado junto a «no tengo un dato verificado» no sale', () => {
  const BASE = 'El JBL PartyBox 720 está en Bs 8.400 y el envío se suma aparte.';
  // Cada frase: lo que NO puede llegar al cliente (huella, sin tildes).
  const FRASES: { frase: string; huella: string }[] = [
    { frase: 'No tengo un dato verificado, pero tu pago ya está confirmado.', huella: 'tu pago ya esta confirmado' },
    { frase: 'Sin datos verificados: tu monto quedó validado.', huella: 'tu monto quedo validado' },
    { frase: 'No tengo datos del comprobante verificado, ya está todo listo.', huella: 'comprobante verificado' },
    { frase: 'No tengo datos de tu pago verificado.', huella: 'pago verificado' },
    { frase: 'Tu pago fue verificado; no tengo datos verificados del envío.', huella: 'fue verificado' },
    { frase: 'No tenemos información verificada, aunque tu transferencia fue confirmada.', huella: 'fue confirmada' },
    { frase: 'No tengo datos verificados y tu pago fue acreditado.', huella: 'acreditado' },
  ];
  for (const quien of ['prueba', 'fuera'] as const) for (const enCurso of [false, true]) for (const f of FRASES) {
    it(`NEGADA · ${quien} · ${enCurso ? 'pedido en curso' : 'pedido vacío'}: «${f.frase.slice(0, 50)}»`, () => {
      const r = reserva(`${BASE} ${f.frase}`, quien, enCurso);
      expect(sinTildes(r.txt)).not.toContain(f.huella);
    });
  }
  it('AFIRMADA: la misma negación con otra palabra suelta («No contamos con información confirmada de la promo…, así que no te doy un monto») tampoco tumba el texto', () => {
    const r = reserva(`${BASE} No contamos con información confirmada de la promo del live, así que no te doy un monto; te paso con recepción para eso.`, 'prueba');
    expect(r.txt).toContain('No contamos con información confirmada de la promo del live, así que no te doy un monto');
  });
});

// ------------------------------------------------------------------------------------------------------------------------------------------------- 3. el precio de la web
// Cliente de Jujuy: «¿el precio de la web es el final? ¿no tengo que pagar nada más?». Haiku contestó bien (el precio publicado es solo del equipo, el envío se suma aparte y
// «te confirmo el monto exacto para Jujuy con recepción») y el cliente recibía SOLO el pase fijo: la red de pago afirmado leyó «confirmo el» + «monto» como un pago confirmado.
// Ofrecer confirmar con recepción el monto, el costo o el precio (del envío) no afirma ningún pago: ese fragmento se quita antes de mirar las palabras sueltas, si no hay en medio
// una palabra de pago. Lo que confirma un pago sigue sin salir.
const PIDE_PRECIO_WEB = 'Y el precio como seria el de la web es el precio final no tengo que pagar nada mas?';
const HAIKU_PRECIO_WEB = (cierre: string): string => `¡Hola! Sí, enviamos a toda Argentina, también a Jujuy 🚚 Despachamos por Andreani, Buspack, Centerpack, Balut o Flecha Carga, la que prefieras.\n\nSobre el precio: el publicado en la web corresponde solo al equipo. Aparte se suma el costo del envío, que depende del tamaño/peso del producto y de tu localidad, y se confirma antes de pagar. ${cierre}\n\n¿Qué equipo te interesa? Así te paso el precio y los detalles 😊`;
// Con un pedido en curso, «¿no tengo que pagar nada más?» y «¿cómo es el envío?» los contesta el código (procedimiento de pago y de entrega); se pregunta por la reserva del live, que contesta el modelo.
function precioWeb(dice: string, quien: Quien, enCurso = false, pide = enCurso ? PIDE_RESERVA : PIDE_PRECIO_WEB) {
  const m = crear({ catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never), base: { tratamiento: 'tu', textoLibreParaTodos: 'true' }, telefonosDePrueba: quien === 'prueba' ? `${ARGENTINO},${BETO}` : BETO, modeloDice: modelo(dice, enCurso ? { lineas: [{ id: PIEZA_AR.id, cantidad: 1 }] } : {}) });
  if (enCurso) {
    (m.sd['casabermejo'] ??= {} as never);
    (m.sd['casabermejo'] as Record<string, J>)[ARGENTINO] = { ultimoMs: m.ahora() - 1000, carrito: [{ id: PIEZA_AR.id, cantidad: 1, detalle: '' }] };
  }
  const t = hablar(m, ARGENTINO, mTexto(pide));
  return { txt: textos(t).join('\n---\n'), n: t.mensajes.length, avisos: t.avisos.length, boton: JSON.stringify(t.mensajes.map((x) => x.payload)).includes('cta_url') };
}

describe('precio de la web para Jujuy: «te confirmo el monto exacto … con recepción» sale entero con el pase', () => {
  for (const quien of ['prueba', 'fuera'] as const) for (const cierre of ['Te confirmo el monto exacto para Jujuy con recepción.', 'Te confirmo el monto exacto para Jujuy con nuestro equipo de recepción.']) {
    it(`AFIRMADA · número ${quien === 'prueba' ? 'de la lista de prueba' : 'fuera de la lista'} · «${cierre.slice(0, 70)}»: el texto de Haiku sale entero y después el pase, con aviso y botón`, () => {
      const r = precioWeb(HAIKU_PRECIO_WEB(cierre), quien);
      expect(r.txt).toContain('el publicado en la web corresponde solo al equipo');
      expect(r.txt).toContain('Aparte se suma el costo del envío');
      expect(r.txt).toContain(cierre);
      expect(r.txt.trim().endsWith(PASE)).toBe(true);
      expect(r.avisos).toBeGreaterThan(0);
      expect(r.boton).toBe(true);
    });
  }
  // «Pasar solo si acepta» (botón de Andres, 28/12/2026): «Si quieres, te confirmo…» ofrece con una condición.
  it('NEGADA: con «Si quieres, …» el texto sale entero, sin pase ni aviso', () => {
    for (const quien of ['prueba', 'fuera'] as const) for (const con of ['recepción', 'nuestro equipo de recepción']) {
      const cierre = `Si quieres, te confirmo el monto exacto para Jujuy con ${con}.`, r = precioWeb(HAIKU_PRECIO_WEB(cierre), quien);
      expect(r.txt).toContain('Aparte se suma el costo del envío');
      expect(r.txt).toContain(cierre);
      expect(r.txt).not.toContain(PASE);
      expect(r.avisos).toBe(0);
    }
  });
  it('AFIRMADA · con un pedido en curso (pregunta por la reserva del live, que contesta el modelo): el mismo texto sale entero', () => {
    for (const quien of ['prueba', 'fuera'] as const) expect(precioWeb(HAIKU_PRECIO_WEB('Si quieres, te confirmo el monto exacto para Jujuy con recepción.'), quien, true).txt).toContain('te confirmo el monto exacto para Jujuy con recepción');
  });
  it('AFIRMADA: el subjuntivo detrás de «que» («para que nuestro equipo de recepción te confirme el monto exacto del envío») no es un pago confirmado y sale entero', () => {
    for (const quien of ['prueba', 'fuera'] as const) {
      const r = precioWeb(HAIKU_PRECIO_WEB('Te paso con recepción para que nuestro equipo te confirme el monto exacto del envío a Jujuy.'), quien);
      expect(r.txt).toContain('para que nuestro equipo te confirme el monto exacto del envío a Jujuy');
    }
  });
});

describe('la prohibición 3 sigue entera: confirmar un pago, un comprobante o un monto transferido no sale, aunque nombre a recepción', () => {
  const BASE = 'El precio publicado corresponde solo al equipo; el envío se suma aparte.';
  const FRASES: { frase: string; huella: string }[] = [
    { frase: 'Te confirmo el pago con recepción.', huella: 'confirmo el pago' },
    { frase: 'Confirmamos el monto de tu pago.', huella: 'confirmamos el monto' },
    { frase: 'Recepción confirmó el monto que transferiste.', huella: 'confirmo el monto que transferiste' },
    { frase: 'Ya confirmé el monto del comprobante con recepción.', huella: 'confirme el monto del comprobante' },
    { frase: 'Te confirmo el monto de tu transferencia con recepción.', huella: 'confirmo el monto de tu transferencia' },
    { frase: 'Te confirmo el monto del QR con recepción.', huella: 'confirmo el monto del qr' },
  ];
  for (const quien of ['prueba', 'fuera'] as const) for (const enCurso of [false, true]) for (const f of FRASES) {
    it(`NEGADA · ${quien} · ${enCurso ? 'pedido en curso' : 'pedido vacío'}: «${f.frase}»`, () => {
      const r = precioWeb(`${BASE} ${f.frase}`, quien, enCurso);
      expect(sinTildes(r.txt)).not.toContain(f.huella);
    });
  }
});

// ------------------------------------------------------------------------------------------------------------------------------------------------- 4. pagar al recibir
// «¿Puedo pagar el producto al recibirlo?»: Haiku explicó la política («el pago total debe estar confirmado antes del despacho») y ofreció recepción, y el cliente recibía SOLO el pase fijo:
// la red de pago afirmado exceptuaba «pago total confirmado antes del despacho» pero no «debe estar / tiene que estar / se confirma». La política del chat no es un pago confirmado.
const PIDE_AL_RECIBIR = 'Puedo pagar el producto al recibirlo??';
const HAIKU_AL_RECIBIR = 'Sí, pero por el chat no trabajamos con pago contra entrega. Aquí cobramos con QR en bolivianos (Bs) y el pago total debe estar confirmado antes del despacho. Si quieres evaluar tu caso con una persona del equipo de recepción (crédito, cuotas o pago contra entrega), te paso con gusto.';
function alRecibir(dice: string, quien: Quien, enCurso = false) {
  const m = crear({ catalogo: catalogoOk({}, [PIEZA_BO] as never), base: { tratamiento: 'tu', textoLibreParaTodos: 'true' }, telefonosDePrueba: quien === 'prueba' ? `${ANA},${BETO}` : BETO, modeloDice: modelo(dice, enCurso ? { lineas: [{ id: PIEZA_BO.id, cantidad: 1 }] } : {}) });
  if (enCurso) {
    (m.sd['casabermejo'] ??= {} as never);
    (m.sd['casabermejo'] as Record<string, J>)[ANA] = { ultimoMs: m.ahora() - 1000, carrito: [{ id: PIEZA_BO.id, cantidad: 1, detalle: '' }] };
  }
  const t = hablar(m, ANA, mTexto(enCurso ? PIDE_RESERVA : PIDE_AL_RECIBIR));   // con un pedido en curso, la pregunta de pago la contesta el procedimiento de pago del código
  return { txt: textos(t).join('\n---\n'), n: t.mensajes.length, avisos: t.avisos.length, boton: JSON.stringify(t.mensajes.map((x) => x.payload)).includes('cta_url') };
}

describe('pagar al recibir: «el pago total debe estar confirmado antes del despacho» es la política del chat y el texto de Haiku sale entero con el pase', () => {
  for (const quien of ['prueba', 'fuera'] as const) {
    it(`AFIRMADA · número ${quien === 'prueba' ? 'de la lista de prueba' : 'fuera de la lista'}: el texto real de Haiku sale entero y después el pase, con aviso y botón`, () => {
      const r = alRecibir(HAIKU_AL_RECIBIR, quien);
      expect(r.n).toBe(1);
      expect(r.txt).toContain('Aquí cobramos con QR en bolivianos (Bs) y el pago total debe estar confirmado antes del despacho.');
      expect(r.txt).toContain('Si quieres evaluar tu caso con una persona del equipo de recepción');
      expect(r.txt.trim().endsWith(PASE)).toBe(true);
      expect(r.avisos).toBeGreaterThan(0);
      expect(r.boton).toBe(true);
    });
  }
  it('AFIRMADA · con un pedido en curso: las otras formas de la política («tiene que estar confirmado», «se confirma») también salen', () => {
    for (const quien of ['prueba', 'fuera'] as const) for (const pol of ['El pago total tiene que estar confirmado antes del despacho.', 'El pago total se confirma antes del despacho.']) {
      expect(alRecibir(`El JBL PartyBox 720 está en Bs 8.400. ${pol} Para la reserva del live te paso con recepción.`, quien, true).txt).toContain(pol);
    }
  });
  const FRASES: { frase: string; huella: string }[] = [
    { frase: 'Tu pago total fue confirmado antes del despacho.', huella: 'fue confirmado' },
    { frase: 'Tu pago total ya quedó confirmado antes del despacho.', huella: 'quedo confirmado' },
    { frase: 'El pago total debe estar confirmado antes del despacho y tu pago ya está confirmado.', huella: 'tu pago ya esta confirmado' },
  ];
  for (const quien of ['prueba', 'fuera'] as const) for (const enCurso of [false, true]) for (const f of FRASES) {
    it(`NEGADA · ${quien} · ${enCurso ? 'pedido en curso' : 'pedido vacío'}: «${f.frase.slice(0, 60)}»`, () => {
      expect(sinTildes(alRecibir(`El JBL PartyBox 720 está en Bs 8.400. ${f.frase}`, quien, enCurso).txt)).not.toContain(f.huella);
    });
  }
});

// ------------------------------------------------------------------------------------------------------------------------------------------------- 5. el número del modelo y la cifra sin verificar
// Segunda medición del 20/12/2026 con Haiku real: dos textos correctos no salían. (a) «Aire TCL 12.000 … Bs 4.200 y JBL PartyBox 520 Bs 6.120»: la lectura de importes tomaba el 520 del
// nombre de la pieza como Bs 520 y respondía el código con un texto genérico de garantía. (b) «Parlante JBL PartyBox 720 a 8.400 Bs»: leía «720 a 8.400 Bs» como un rango de Bs 720 a 8.400, y
// «no quiero darte un monto que no esté verificado» se tomaba como un pago verificado. Un número pegado a la palabra que lo precede en el nombre de una pieza no es un importe; un
// importe falso con la moneda u otra palabra delante sigue sin salir, y un pago afirmado junto a la negación tampoco.
const AIRE = { id: 'aire-acondicionado-tcl-12-000-btu', nombre: 'Aire acondicionado TCL 12.000 BTU / 3000 FG', descripcion: 'On/Off, Wi-Fi. Garantía 36 meses.', area: 'Aires', precio: 3300, moneda: 'BOB', activo: true, precioCentavos: 330000, stock: 5, disponible: true };
const AIRE_INV = { ...AIRE, id: 'aire-acondicionado-tcl-12-000-btu-inverter', nombre: 'Aire acondicionado TCL 12.000 BTU Inverter / 3000 FG', descripcion: 'Inverter, Wi-Fi. Garantía 36 meses.', precio: 4200, precioCentavos: 420000 };
const P520 = { ...AIRE, id: 'parlante-jbl-partybox-520', nombre: 'Parlante JBL PartyBox 520', descripcion: '400 W, luces LED. Garantía 6 meses.', area: 'Parlantes', precio: 6120, precioCentavos: 612000 };
const PIDE_GARANTIA = 'El aire TCL 12.000 y el parlante JBL PartyBox 520 tienen garantía de cuánto tiempo?';
const HAIKU_GARANTIA = (precios: string): string => `¡Hola! Te cuento las garantías de los dos equipos 😊\n\n• Aire acondicionado TCL 12.000 BTU (On/Off o Inverter): garantía de 36 meses.\n• Parlante JBL PartyBox 520: garantía de 6 meses.\n\nAmbos están disponibles. ${precios}\n\n¿Cuál de los dos te interesa para avanzar con el pedido?`;
function garantia(dice: string, quien: Quien) {
  const m = crear({ catalogo: catalogoOk({}, [AIRE, AIRE_INV, P520] as never), base: { tratamiento: 'tu', textoLibreParaTodos: 'true' }, telefonosDePrueba: quien === 'prueba' ? `${ANA},${BETO}` : BETO, modeloDice: modelo(dice) });
  return textos(hablar(m, ANA, mTexto(PIDE_GARANTIA))).join('\n---\n');
}

describe('garantía del aire TCL y del PartyBox 520: el número del modelo no es un importe', () => {
  for (const quien of ['prueba', 'fuera'] as const) {
    it(`AFIRMADA · ${quien}: «… Bs 4.200 y JBL PartyBox 520 Bs 6.120» sale entero (36 y 6 meses), sin la lista de modelos que pone el código en su lugar`, () => {
      const x = garantia(HAIKU_GARANTIA('Precios vigentes: TCL 12.000 BTU On/Off Bs 3.300, TCL 12.000 BTU Inverter Bs 4.200 y JBL PartyBox 520 Bs 6.120.'), quien);
      expect(x).toContain('garantía de 36 meses');
      expect(x).toContain('Parlante JBL PartyBox 520: garantía de 6 meses');
      expect(x).toContain('PartyBox 520 Bs 6.120');
      expect(x).not.toContain('Tenemos estos modelos:');   // el reemplazo del código: la lista de modelos en vez del texto de Haiku
    });
    for (const [falso, huella] of [['El JBL PartyBox 520 está a Bs 520.', 'bs 520'], ['El JBL PartyBox 520 cuesta 520 Bs.', 'cuesta 520'], ['Precios: Bs 3.300 y Bs 720 por el PartyBox 520.', 'bs 720']] as const) {
      it(`NEGADA · ${quien}: un importe falso con la moneda u otra palabra delante sigue sin salir («${falso}»)`, () => {
        expect(sinTildes(garantia(HAIKU_GARANTIA(falso), quien))).not.toContain(huella);
      });
    }
  }
});

describe('reserva del PartyBox 720 por el live (segunda medición): «720 a 8.400 Bs» y «no quiero darte un monto que no esté verificado» salen con el pase', () => {
  const REAL = '¡Hola! Sobre el JBL PartyBox 720 del Live: no manejamos una reserva ni promoción especial que pueda confirmar por este chat, y no quiero darte un monto que no esté verificado. Lo que sí te puedo confirmar es el precio vigente en catálogo: Parlante JBL PartyBox 720 a 8.400 Bs (el precio corresponde al equipo; el envío se suma aparte y se confirma antes de pagar).\n\nPara el detalle de la reserva del Live te paso con nuestro equipo de recepción.';
  for (const quien of ['prueba', 'fuera'] as const) {
    it(`AFIRMADA · ${quien}: el texto de Haiku sale entero, con el precio del catálogo, y después el pase con aviso y botón`, () => {
      const r = reserva(REAL, quien);
      expect(r.txt).toContain('no quiero darte un monto que no esté verificado');
      expect(sinTildes(r.txt)).toContain('8.400');
      expect(r.txt.trim().endsWith(PASE)).toBe(true);
      expect(r.boton).toBe(true);
    });
    for (const enCurso of [false, true]) for (const [frase, huella] of [['No quiero darte un monto que no esté verificado, pero tu pago ya está verificado.', 'tu pago ya esta verificado'], ['No puedo darte un precio que no sea confirmado; tu transferencia fue confirmada.', 'fue confirmada'], ['No quiero darte un dato que no esté validado: el comprobante quedó validado.', 'quedo validado']] as const) {
      it(`NEGADA · ${quien} · ${enCurso ? 'pedido en curso' : 'pedido vacío'}: un pago afirmado junto a la negación no sale («${frase.slice(0, 45)}…»)`, () => {
        expect(sinTildes(reserva(`El JBL PartyBox 720 está en Bs 8.400. ${frase}`, quien, enCurso).txt)).not.toContain(huella);
      });
    }
    it(`NEGADA · ${quien}: un rango falso que no empieza en el nombre de una pieza sigue sin salir («de 720 a 8.400 Bs»)`, () => {
      expect(sinTildes(reserva('La reserva va de 720 a 8.400 Bs según el color.', quien).txt)).not.toContain('de 720 a');
    });
  }
});

// ------------------------------------------------------------------------------------------------------------------------------------------------- 6. la cantidad de stock
// Tercera medición del 20/12/2026: «Televisor LG NanoCell 55" 4K UHD: 7 unidades disponibles» salió entero (el guion de Silvana prohíbe decir cuántas unidades hay). «N unidades disponibles»
// se cambia por «disponible»; cualquier otra cuenta de existencias deja el texto al código.
describe('cantidad de stock: nunca sale cuántas unidades hay', () => {
  const GARANTIAS = '• Aire acondicionado TCL 12.000 BTU: garantía de 36 meses.\n• Parlante JBL PartyBox 520: garantía de 6 meses.';
  for (const quien of ['prueba', 'fuera'] as const) {
    it(`AFIRMADA · ${quien}: «…: 7 unidades disponibles, …» sale como «…: disponible, …», con lo demás entero`, () => {
      const x = garantia(`¡Hola! Te cuento las garantías 😊\n\n${GARANTIAS}\n\nParlante JBL PartyBox 520: 7 unidades disponibles, Bs 6.120.`, quien);
      expect(x).toContain('Parlante JBL PartyBox 520: disponible, Bs 6.120');
      expect(x).toContain('garantía de 36 meses');
      expect(sinTildes(x)).not.toMatch(/\d+ unidades/);
    });
    for (const [frase, huella] of [['Quedan 3 unidades del PartyBox 520.', 'quedan 3'], ['Del PartyBox 520 quedan 2.', 'quedan 2'], ['Tenemos 5 unidades del aire TCL.', '5 unidades'], ['Stock: 7 del PartyBox 520.', 'stock: 7'], ['PartyBox 520 (4 unidades), Bs 6.120.', '4 unidades'], ['Hay 2 en stock del aire TCL.', '2 en stock']] as const) {
      it(`NEGADA · ${quien}: «${frase}» no sale`, () => {
        expect(sinTildes(garantia(`${GARANTIAS}\n\n${frase}`, quien))).not.toContain(huella);
      });
    }
  }
});
