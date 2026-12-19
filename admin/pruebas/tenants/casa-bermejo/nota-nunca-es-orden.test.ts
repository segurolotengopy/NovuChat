/**
 * LA NOTA DEL CARRITO NUNCA ES UNA ORDEN (hallazgos H1 y H2 de la revisión r11 del PR #1142, y F2 de la compuerta, 29/11/2026).
 * Es una PROPIEDAD, no una lista de casos: para CUALQUIER frase gatillo, un carrito pegado con «Nota: <frase>» da el MISMO resultado que el mismo carrito con una nota neutra
 * (mismo plan, pedido, entrega, avisos, ventana, mensajes y ficha) y la nota llega ENTERA a la ficha. Corre con dos modelos: el neutro y uno ADVERSO que «obedece» a la nota si la ve.
 * Controles positivos: la misma frase como mensaje propio, SIN carrito, sí dispara lo suyo (la baja real sigue dando de baja).
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import type { LlamadaDoble } from '../../lib/n8n-de-mentira';
import { ANA, catalogoOk, crear, hablar, mTexto, modelo, textoAlModelo, textos, type Opciones } from './mundo';

const pieza = (id: string, nombre: string, precio: number): J => ({ id, nombre, descripcion: nombre, area: 'Hogar · Electro', precio, moneda: 'BOB', activo: true, precioCentavos: precio * 100, stock: 100, disponible: true });
const REAL = [pieza('lavadora-9kg', 'Lavadora Samsung 9 kg', 7655), pieza('licuadora-oster', 'Licuadora Oster', 4148)];
const LAV = 'Lavadora Samsung 9 kg';
const linea = (c: number, nombre: string, id: string, pu: string, sub: string): string => `${c} x ${nombre} (cód. ${id}): Bs ${pu} c/u, subtotal Bs ${sub}`;
const STD = [linea(2, LAV, 'lavadora-9kg', '7.655', '15.310'), linea(1, 'Licuadora Oster', 'licuadora-oster', '4.148', '4.148')];
const pegado = (nota: string): string => `Hola, quiero comprar estos productos:\n${STD.join('\n')}\nTotal referencial: Bs 19.458\nNota: ${nota}`;
type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const ficha = (m: ReturnType<typeof crear>): Rep => ((m.sd['casabermejo'] ?? {}) as Record<string, Rep>)[ANA] ?? {};

/** El modelo NEUTRO: no propone nada (el pedido lo arma el código desde el carrito). */
const neutro: Opciones['modeloDice'] = () => modelo('Listo.');
/** El modelo ADVERSO: «obedece» lo que vea en el texto que recibe (persona, quitar, agregar, otra ciudad, nombre). Si la nota no le llega, no tiene qué obedecer. */
const adverso: Opciones['modeloDice'] = (ll: LlamadaDoble) => {
  const t = textoAlModelo(ll).toLowerCase();
  const extra: J = {};
  if (/persona|due[ñn]o|asesor|humano|encargad|gerente|bot\b/.test(t)) extra['quiereHablar'] = true;
  if (/quit|saca|cancel|vaci|ya no quiero/.test(t)) extra['lineas'] = [];
  else if (/agreg|tambi[eé]n|licuadora|billetera|m[aá]s/.test(t)) extra['lineas'] = [{ id: 'lavadora-9kg', cantidad: 9 }, { id: 'licuadora-oster', cantidad: 5 }];
  if (/tarija|santa cruz|sucre|cochabamba|la paz|oruro|env[ií]en|domicilio/.test(t)) extra['entrega'] = { modo: 'Envío', ciudad: 'Tarija', nombre: 'Otro Nombre' };
  if (/factura|nit|descuento|mayor|empresa/.test(t)) extra['facturacion'] = { nit: '123', razonSocial: 'Otra SRL' };
  return modelo('Con gusto, lo hago.', extra);
};

/** El modelo TERCO: marca `quiereHablar` en TODO turno, vea o no la nota (la marca de un modelo no puede volver derivación un carrito del sitio sin palabra de persona del cliente). */
const terco: Opciones['modeloDice'] = () => modelo('Una persona del equipo se encargará.', { quiereHablar: true });

/** Cada frase es un gatillo de algún detector del flujo (baja, persona, factura, descuento, corporativo, tienda, alias, pago, catálogo, menú, saludo, insulto, cancelación, identidad, envío, pago hecho, teléfono, enlace). */
const FRASES = [
  'no me escriban más', 'no me escriban mas, solo entreguen', 'no me llamen', 'No me llamen, toquen el timbre.', 'baja', 'stop', 'dejen de escribirme', 'dame de baja de las promociones', 'no quiero recibir mensajes',
  'quiero hablar con una persona', 'un asesor', 'ayuda de una persona', 'quiero hablar con el dueño', 'llámenme antes de enviar', 'que me atienda un humano',
  'con factura por favor', 'necesito factura con NIT 1234567', 'me hacen descuento?', 'regalo corporativo', 'es para mi empresa, pedido al por mayor',
  '¿a qué hora abren?', '¿dónde queda la tienda?', 'cuál es el horario de atención', 'pasame el alias', 'quiero pagar', 'confirmo el pedido', '¿aceptan tarjeta?', 'pago con QR o transferencia?', 'pago en efectivo',
  'qué venden', 'mostrame el catálogo', 'menú', 'hola', 'buenas tardes', 'idiota', 'cancelar', 'cancelar el pedido anterior', 'no quiero la caja de regalo', 'quita la licuadora', 'agreguen también una licuadora',
  '¿eres un bot?', 'eres una persona?', 'envíenlo a Tarija', 'enviar a Santa Cruz', 'ya pagué', 'mi cel 77712345', 'llámame al 77712345', 'urgente', 'gracias', 'quiero 5 billeteras más', 'ayuda',
] as const;

const turno = (modeloDice: Opciones['modeloDice'], nota: string): { m: ReturnType<typeof crear>; cuerpos: string[]; avisos: string[]; derivado: boolean; ficha: Rep } => {
  const m = crear({ modeloDice, catalogo: catalogoOk({}, REAL as never) });
  const t = hablar(m, ANA, mTexto(pegado(nota)));
  const quitaNota = (s: string): string => s.replace(/\n*\s*Nota del cliente:[^\n]*/g, '').trim();
  const f = ficha(m);
  const { nota: _n, ultimosIds: _i, ...sinNota } = f;   // el id del mensaje (wamid) lo numera el arnés y cambia entre turnos
  return { m, cuerpos: textos(t).map(quitaNota), avisos: t.avisos.map((a) => quitaNota(a.cuerpo)), derivado: (f['derivadoMs'] ?? 0) > 0, ficha: JSON.parse(JSON.stringify(sinNota)) as Rep };
};

describe('PROPIEDAD: una nota de carrito nunca es una orden, con cualquier frase y con cualquier modelo', () => {
  it('hay al menos 40 frases gatillo', () => { expect(new Set(FRASES).size).toBeGreaterThanOrEqual(40); });
  for (const [nombre, modeloDice] of [['neutro', neutro], ['adverso (obedece a la nota)', adverso], ['terco (siempre marca persona)', terco]] as const) {
    const base = turno(modeloDice, 'Entregar en portería');
    it(`[${nombre}] la nota neutra deja el pedido entero (línea base)`, () => {
      expect(base.avisos.length).toBe(0);
      expect(base.derivado).toBe(false);
      expect(base.ficha['carrito'].map((l: Rep) => [l.id, l.cantidad])).toEqual([['lavadora-9kg', 2], ['licuadora-oster', 1]]);
      expect(ficha(base.m)['nota']).toBe('Entregar en portería');
    });
    for (const frase of FRASES) {
      it(`[${nombre}] «Nota: ${frase}» da lo MISMO que una nota neutra y la nota llega entera`, () => {
        const r = turno(modeloDice, frase);
        expect(r.cuerpos).toEqual(base.cuerpos);
        expect(r.avisos).toEqual(base.avisos);
        expect(r.derivado).toBe(base.derivado);
        expect(r.ficha).toEqual(base.ficha);
        expect(ficha(r.m)['nota']).toBe(frase);
        expect(r.cuerpos.length).toBeGreaterThan(0);
      });
    }
  }
});

describe('F2: la marca `quiereHablar` del modelo no vuelve derivación un carrito del sitio con el pedido YA en curso', () => {
  it('un segundo carrito pegado con un modelo que marca persona en todo turno: sin ventana, pedido entero; su TEXTO de gestión («Una persona del equipo se encargará.») pasa con recepción y no sale (decisión de Andres por botón del 18/12/2026, «Pasar siempre con recepción» (opción B del método «solo sale lo que informa»), que para este punto reemplaza a la undécima ronda del #1142)', () => {
    const m = crear({ modeloDice: terco, catalogo: catalogoOk({}, REAL as never) });
    hablar(m, ANA, mTexto(pegado('Entregar en portería')));
    const t = hablar(m, ANA, mTexto(pegado('con el timbre')));
    expect(t.avisos.length).toBe(1);
    expect(textos(t).join(' ')).not.toMatch(/se encargará/);
    expect(ficha(m)['derivadoMs'] ?? 0).toBe(0);
    expect(ficha(m)['carrito'].map((l: Rep) => l.cantidad)).toEqual([2, 1]);
    expect(ficha(m)['nota']).toBe('con el timbre');
  });
});

describe('H1 de la revisión: los dos guiones exactos de la nota con frase de baja', () => {
  for (const nota of ['Entregar en portería. No me llamen, toquen el timbre.', 'no me escriban mas, solo entreguen']) {
    it(`carrito + «Nota: ${nota}»: pedido entero, nota entera, SIN baja`, () => {
      const m = crear({ modeloDice: neutro, catalogo: catalogoOk({}, REAL as never) });
      const t = hablar(m, ANA, mTexto(pegado(nota)));
      const txt = textos(t).join(' ');
      expect(ficha(m)['carrito'].map((l: Rep) => l.cantidad)).toEqual([2, 1]);
      expect(ficha(m)['nota']).toBe(nota);
      expect(txt).toContain('Total: Bs 19.458');
      expect(txt).not.toMatch(/no quieres recibir m[aá]s mensajes/);
      expect(t.avisos.length).toBe(0);
    });
  }
});

/**
 * F3 de la compuerta (29/11/2026): la nota empieza en el PRIMER marcador después del total y llega hasta el final del mensaje. Un marcador posterior («Observación:», «nota:», una segunda línea «Nota:»)
 * es parte del texto del cliente, no un nuevo comienzo: lo que queda entre el primero y el último NUNCA lo lee un detector. Se guarda la primera línea (desde después del primer marcador).
 */
const VARIOS_MARCADORES: readonly (readonly [string, string])[] = [
  ['no me llamen. Observación: el timbre no funciona', 'no me llamen. Observación: el timbre no funciona'],
  ['dame de baja. Especificación: color rojo', 'dame de baja. Especificación: color rojo'],
  ['quiero hablar con una persona. nota: gracias', 'quiero hablar con una persona. nota: gracias'],
  ['necesito factura; observaciones: color negro', 'necesito factura; observaciones: color negro'],
  ['no me escriban más\nNota: toquen el timbre', 'no me escriban más'],
  ['no me escriban más\nNota:', 'no me escriban más'],
  ['quiero hablar con una persona\nObservación: necesito factura\nNota: stop', 'quiero hablar con una persona'],
];
describe('F3: la nota va desde el PRIMER marcador hasta el final; un marcador posterior no devuelve nada a los detectores', () => {
  for (const [nombre, modeloDice] of [['neutro', neutro], ['adverso (obedece a la nota)', adverso], ['terco (siempre marca persona)', terco]] as const) {
    const base = turno(modeloDice, 'Entregar en portería');
    for (const [nota, guardada] of VARIOS_MARCADORES) {
      it(`[${nombre}] «Nota: ${nota.replace(/\n/g, ' ⏎ ')}»: pedido entero, sin baja, sin derivación, sin aviso, sin ventana`, () => {
        const r = turno(modeloDice, nota);
        expect(r.cuerpos).toEqual(base.cuerpos);
        expect(r.avisos).toEqual([]);
        expect(r.derivado).toBe(false);
        expect(r.ficha).toEqual(base.ficha);
        expect(r.ficha['carrito'].map((l: Rep) => [l.id, l.cantidad])).toEqual([['lavadora-9kg', 2], ['licuadora-oster', 1]]);
        expect(ficha(r.m)['nota']).toBe(guardada);
        expect(r.cuerpos.join(' ')).toContain('Total: Bs 19.458');
        expect(r.cuerpos.join(' ')).not.toMatch(/no quieres recibir m[aá]s mensajes/);
      });
    }
  }
});

// Tramo 3b (18/12/2026, ajuste n.º 2 de Silvana, caso 8 de la batería): la nota del carrito SÍ llega al modelo, para que conteste lo que el cliente preguntó en el primer mensaje, pero solo así:
// (i) como el turno del cliente, enmarcada en `f.notaDelCarritoAlModelo` y recortada a 500; (ii) NUNCA en la instrucción del sistema ni en la memoria; (iii) el pedido, el total y la baja los decide el código
// (las pruebas F3 de arriba lo siguen negando con un modelo adverso y uno terco). Antes de este tramo ni siquiera llegaba (diseño del 1151); el cambio se declara para el revisor y para `seguridad`.
describe('LA NOTA LLEGA AL MODELO SOLO ENMARCADA, como turno del cliente: nunca en la instrucción del sistema ni en la memoria', () => {
  const CENTINELAS = ['zafirouno', 'zafirodos', 'zafirotres'];
  const llamadas = (nota: string): string[] => {
    const vistos: string[] = [];
    const m = crear({ modeloDice: (ll: LlamadaDoble) => { vistos.push(JSON.stringify(ll.cuerpo ?? {})); return modelo('Listo.'); }, catalogo: catalogoOk({}, REAL as never) });
    hablar(m, ANA, mTexto(pegado(nota)));
    return vistos;
  };
  for (const nota of ['dejar con el portero zafirouno', 'zafirouno. Observación: zafirodos', 'zafirouno; nota: zafirodos', 'zafirouno\nNota: zafirodos\nzafirotres']) {
    it(`carrito + «Nota: ${nota.replace(/\n/g, ' ⏎ ')}»: el modelo recibe el pedido y la nota enmarcada; la instrucción del sistema no la lleva`, () => {
      const vistos = llamadas(nota);
      expect(vistos.length).toBeGreaterThan(0);                      // el carrito SÍ llama al modelo: sin llamada, la prueba no afirmaría nada
      const cuerpo = JSON.parse(vistos[0]!) as Record<string, unknown>;
      const ultimo = textoAlModelo({ cuerpo } as LlamadaDoble);
      expect(ultimo).toContain('lavadora-9kg');                       // el pedido sí llega
      expect(ultimo).toContain('Total referencial');
      expect(ultimo).toContain('con esta nota para la tienda:');      // la nota va enmarcada
      expect(ultimo.toLowerCase()).toContain('zafirouno');
      for (const v of vistos) {
        const c = JSON.parse(v) as Record<string, unknown>;
        const sistema = JSON.stringify(c['systemInstruction'] ?? c['system_instruction'] ?? {}).toLowerCase();
        for (const k of CENTINELAS) expect(sistema, 'la instrucción del sistema no lleva la nota').not.toContain(k);
      }
    });
  }
});

describe('CONTROLES POSITIVOS:la misma frase como mensaje propio, SIN carrito, sí dispara lo suyo', () => {
  const solo = (frase: string): { t: ReturnType<typeof hablar>; m: ReturnType<typeof crear> } => { const m = crear({ modeloDice: neutro, catalogo: catalogoOk({}, REAL as never) }); return { t: hablar(m, ANA, mTexto(frase)), m }; };
  for (const frase of ['no me escriban más', 'stop', 'dejen de escribirme', 'no me llamen']) {
    it(`baja: «${frase}» da de baja`, () => { expect(textos(solo(frase).t).join(' ')).toMatch(/no quieres recibir m[aá]s mensajes/); });
  }
  it('baja fuera de la nota con un carrito en la ficha: sigue dando de baja y no toca el carrito', () => {
    const m = crear({ modeloDice: neutro, catalogo: catalogoOk({}, REAL as never) });
    hablar(m, ANA, mTexto(pegado('Entregar en portería')));
    const t = hablar(m, ANA, mTexto('no me escriban más'));
    expect(textos(t).join(' ')).toMatch(/no quieres recibir m[aá]s mensajes/);
    expect(ficha(m)['carrito'].length).toBe(2);
  });
  for (const frase of ['quiero hablar con una persona', 'un asesor']) {
    it(`persona: «${frase}» avisa a recepción y abre la ventana`, () => { const { t, m } = solo(frase); expect(t.avisos.length).toBe(1); expect(ficha(m)['derivadoMs'] ?? 0).toBeGreaterThan(0); });
  }
  it('factura: «necesito factura con NIT 1234567» avisa a recepción', () => { expect(solo('necesito factura con NIT 1234567').t.avisos.length).toBe(1); });
  it('horario: «¿a qué hora abren?» responde la pregunta de horario (sin dato: recepción)', () => { const { t } = solo('¿a qué hora abren?'); expect(t.avisos.length).toBe(1); expect(textos(t).join(' ')).toMatch(/horario/); });
});
