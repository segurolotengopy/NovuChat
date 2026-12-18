/**
 * Salida limpia (`Flujos/src/modulos/venta-digital/salida-limpia.js`, prefijo `sl`): el último paso de lo que sale al cliente (ajustes de Silvana n.º 3, 7 y 11, botón de Andres del 17/12/2026). Pruebas que AFIRMAN y que NIEGAN.
 * Depende de `cmDecodificarEntidades` (core/texto/filtro-redaccion-opciones.js), que se carga antes y no se copia. Datos ficticios: ningún enlace ni teléfono real.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';

type M = { para?: string; payload: Record<string, any>; texto: string; respaldo: string; evento?: string; botonAparte?: boolean }; // eslint-disable-line @typescript-eslint/no-explicit-any
type Sl = {
  slLimpiarTexto: (t: unknown) => unknown;
  slLimpiarMensaje: (m: unknown) => M;
  slSinRepetidos: (m: unknown) => M[];
  slConGrupo: (t: unknown, e: unknown, f: unknown, p?: unknown) => string;
  slTextoLibre: (d: unknown) => boolean;
  cmTexto: (c: string) => Record<string, unknown>;
  cmLista: (c: string, b: string, t: string, f: { id: string; title: string; description?: string }[]) => Record<string, unknown>;
  cmBotones: (c: string, b: { id: string; title: string }[]) => Record<string, unknown>;
  cmEnlace: (c: string, t: string, u: string) => Record<string, unknown>;
  cmBase: (t: string) => Record<string, unknown>;
  cmMensaje: (p: string, pl: unknown, t: string, r: string, e?: unknown) => M;
};
const sl = cargarFuente<Sl>(['Flujos/src/core/sin-agente/mensajes.js', 'Flujos/src/core/texto/filtro-redaccion-opciones.js', 'Flujos/src/modulos/venta-digital/salida-limpia.js'],
  ['slLimpiarTexto', 'slLimpiarMensaje', 'slSinRepetidos', 'slConGrupo', 'slTextoLibre', 'cmTexto', 'cmLista', 'cmBotones', 'cmEnlace', 'cmBase', 'cmMensaje']);

/** El mojibake que produce leer UTF-8 como Latin-1 (`latin1`) o como CP1252 (los bytes 0x80-0x9F con su carácter de Windows). */
const comoLatin1 = (t: string): string => Buffer.from(t, 'utf8').toString('latin1');
const CP = new Map<number, number>([[0x80, 0x20ac], [0x82, 0x201a], [0x83, 0x0192], [0x84, 0x201e], [0x85, 0x2026], [0x86, 0x2020], [0x87, 0x2021], [0x88, 0x02c6], [0x89, 0x2030], [0x8a, 0x0160], [0x8b, 0x2039], [0x8c, 0x0152], [0x8e, 0x017d],
  [0x91, 0x2018], [0x92, 0x2019], [0x93, 0x201c], [0x94, 0x201d], [0x95, 0x2022], [0x96, 0x2013], [0x97, 0x2014], [0x98, 0x02dc], [0x99, 0x2122], [0x9a, 0x0161], [0x9b, 0x203a], [0x9c, 0x0153], [0x9e, 0x017e], [0x9f, 0x0178]]);
const comoCp1252 = (t: string): string => Array.from(Buffer.from(t, 'utf8')).map((b) => String.fromCodePoint(CP.get(b) ?? b)).join('');

const ESPANOL = '¿Qué más? Envíos a Potosí, años, niño, Ñandú, ÁÉÍÓÚ, ¡ü! «cita» – guion — raya “comillas” ‘simples’ … 25 °C';

describe('slLimpiarTexto (n.º 11: codificación)', () => {
  it('AFIRMA: decodifica entidades HTML', () => {
    expect(sl.slLimpiarTexto('m&aacute;s env&iacute;os &amp; ni&ntilde;os, m&#225;s y m&#xE1;s')).toBe('más envíos & niños, más y más');
  });
  it('AFIRMA: corrige el mojibake de Latin-1 y de CP1252', () => {
    expect(sl.slLimpiarTexto(comoLatin1(ESPANOL))).toBe(ESPANOL);
    expect(sl.slLimpiarTexto(comoCp1252(ESPANOL))).toBe(ESPANOL);
    expect(sl.slLimpiarTexto('Tenemos mÃ¡s modelos. Â¿CuÃ¡l te interesa?')).toBe('Tenemos más modelos. ¿Cuál te interesa?');
  });
  it('NIEGA: un texto ya bien escrito sale idéntico (español, emojis, montos, códigos)', () => {
    for (const t of [ESPANOL, 'Aire TCL 12000 BTU — Bs 3.500', 'Hola 👋 ¿qué buscas?', 'ÁÉ», «Ñ» y Ã solo', 'Tom & Jerry; a&b', '&nbsp sin punto y coma', 'Galaxy A7 · S7x', '']) expect(sl.slLimpiarTexto(t), t).toBe(t);
  });
  it('NIEGA: una secuencia que no es UTF-8 válido o que daría un carácter no latino queda como estaba', () => {
    for (const t of ['Ã', 'Ã(', 'Ð»', 'Ñ»', 'Ã¡¡']) expect(sl.slLimpiarTexto(t), t).toBe(t === 'Ã¡¡' ? 'á¡' : t);
  });
  it('NIEGA: los enlaces no se tocan', () => {
    expect(sl.slLimpiarTexto('mÃ¡s en https://tienda.ejemplo.test/a?x=m&aacute;s y m&aacute;s')).toBe('más en https://tienda.ejemplo.test/a?x=m&aacute;s y más');
  });
  it('NIEGA: lo que no es texto vuelve igual', () => {
    for (const x of [null, undefined, 7]) expect(sl.slLimpiarTexto(x)).toBe(x);
  });
});

describe('slLimpiarMensaje', () => {
  it('AFIRMA: limpia texto, respaldo y cada texto del payload (texto, lista, botones, enlace, imagen)', () => {
    const malo = comoLatin1('Categorías más');
    const t = sl.slLimpiarMensaje(sl.cmMensaje('cliente', sl.cmTexto(malo), malo, malo));
    expect([t.texto, t.respaldo, t.payload.text.body]).toEqual(['Categorías más', 'Categorías más', 'Categorías más']);
    const l = sl.slLimpiarMensaje(sl.cmMensaje('cliente', sl.cmLista(malo, comoLatin1('Ver opción'), malo, [{ id: 'a', title: comoLatin1('Ñandú'), description: 'B&aacute;sico' }]), malo, malo));
    expect(l.payload.interactive.body.text).toBe('Categorías más');
    expect(l.payload.interactive.action.button).toBe('Ver opción');
    expect(l.payload.interactive.action.sections[0].title).toBe('Categorías más'.slice(0, 24));
    expect(l.payload.interactive.action.sections[0].rows[0]).toEqual({ id: 'a', title: 'Ñandú', description: 'Básico' });
    const b = sl.slLimpiarMensaje(sl.cmMensaje('cliente', sl.cmBotones(malo, [{ id: 'x', title: comoLatin1('Sí') }]), malo, malo));
    expect(b.payload.interactive.action.buttons[0].reply).toEqual({ id: 'x', title: 'Sí' });
    const e = sl.slLimpiarMensaje(sl.cmMensaje('cliente', sl.cmEnlace(malo, comoLatin1('Ver catálogo'), 'https://tienda.ejemplo.test/c'), malo, malo));
    expect(e.payload.interactive.action.parameters).toEqual({ display_text: 'Ver catálogo', url: 'https://tienda.ejemplo.test/c' });
    const i = sl.slLimpiarMensaje(sl.cmMensaje('cliente', Object.assign(sl.cmBase('image'), { image: { id: 'm1', caption: malo } }), malo, malo));
    expect(i.payload.image).toEqual({ id: 'm1', caption: 'Categorías más' });
  });
  it('NIEGA: los ids, el número y los campos que no son texto al cliente no cambian; un mensaje bien escrito sale idéntico', () => {
    const m = sl.cmMensaje('cliente', sl.cmLista('Hola', 'Ver', 'Cat', [{ id: 'cat:m&aacute;s', title: 'A' }]), 'Hola', 'Hola');
    const antes = JSON.stringify(m);
    expect(JSON.stringify(sl.slLimpiarMensaje(m))).toBe(antes);
    for (const x of [null, undefined, 'texto']) expect(sl.slLimpiarMensaje(x)).toBe(x);
  });
});

describe('slSinRepetidos (n.º 11: mensajes redundantes)', () => {
  const tx = (t: string, extra?: Record<string, unknown>): M => sl.cmMensaje('cliente', sl.cmTexto(t), t, t, extra);
  it('AFIRMA: quita un mensaje igual a uno anterior (sin mirar mayúsculas ni espacios) o que ya va entero dentro de uno anterior', () => {
    const a = tx('Estos son los productos de Aires.\n\nElige uno.');
    expect(sl.slSinRepetidos([a, tx('estos son los productos de  aires. elige uno.')])).toEqual([a]);
    expect(sl.slSinRepetidos([a, tx('Elige uno.')])).toEqual([a]);
  });
  it('NIEGA: nunca quita el primero, uno con evento, una imagen ni el botón aparte; mensajes distintos quedan todos', () => {
    const a = tx('Resumen');
    const conEvento = Object.assign(tx('Resumen'), { evento: 'qr_enviado' });
    const imagen = sl.cmMensaje('cliente', Object.assign(sl.cmBase('image'), { image: { id: 'm', caption: 'Resumen' } }), 'Resumen', 'Resumen');
    const boton = sl.cmMensaje('cliente', sl.cmEnlace('Resumen', 'Ver catálogo', 'https://tienda.ejemplo.test'), 'Resumen', 'Resumen', { botonAparte: true });
    expect(sl.slSinRepetidos([a, conEvento, imagen, boton])).toHaveLength(4);
    expect(sl.slSinRepetidos([tx('Uno'), tx('Dos')])).toHaveLength(2);
    expect(sl.slSinRepetidos([tx('Uno')])).toHaveLength(1);
    expect(sl.slSinRepetidos([])).toEqual([]);
  });
  it('NIEGA: un mensaje posterior MÁS largo que contiene al anterior no se quita (no se pierde información)', () => {
    expect(sl.slSinRepetidos([tx('Hola'), tx('Hola, te muestro los aires')])).toHaveLength(2);
  });
  it('nunca agrega mensajes', () => {
    const v = [tx('a'), tx('b'), tx('a'), tx('c')];
    expect(sl.slSinRepetidos(v).length).toBeLessThanOrEqual(v.length);
  });
});

describe('slConGrupo (n.º 3: el enlace del grupo sale del dato del comercio)', () => {
  const ENLACE = 'https://chat.whatsapp.com/' + 'Ab12Cd34Ef56Gh';
  const OTRO = 'https://chat.whatsapp.com/' + 'Zz99Yy88Xx77Ww';
  const frase = (e: string): string => 'Únete al grupo: ' + e;
  it('AFIRMA: con el pedido del grupo, agrega la frase con el enlace del dato al final del texto', () => {
    expect(sl.slConGrupo('Los aires de 12000 BTU están en Bs 3.500.', ENLACE, frase, true)).toBe('Los aires de 12000 BTU están en Bs 3.500.\n\nÚnete al grupo: ' + ENLACE);
    expect(sl.slConGrupo('', ENLACE, frase, true)).toBe('Únete al grupo: ' + ENLACE);
  });
  it('AFIRMA: si el texto ya trae el enlace del dato (aun con un punto al final), no lo repite', () => {
    expect(sl.slConGrupo('Únete: ' + ENLACE + '.', ENLACE, frase, true)).toBe('Únete: ' + ENLACE + '.');
  });
  it('AFIRMA: un enlace de grupo ajeno al dato se quita siempre (con o sin pedido del grupo)', () => {
    expect(sl.slConGrupo('Únete aquí ' + OTRO + ' hoy.', ENLACE, frase, false)).toBe('Únete aquí hoy.');
    expect(sl.slConGrupo('Únete aquí ' + OTRO, ENLACE, frase, true)).toBe('Únete aquí\n\nÚnete al grupo: ' + ENLACE);
    expect(sl.slConGrupo('Grupo: ' + OTRO, '', frase, true)).toBe('Grupo:');
  });
  it('NIEGA: sin pedido del grupo o sin un enlace válido en el dato, no agrega nada; un texto sin enlaces sale idéntico (espacios incluidos)', () => {
    const t = 'Hola,  te   muestro\n\nlos aires. ';
    expect(sl.slConGrupo(t, ENLACE, frase, false)).toBe(t);
    for (const e of ['', 'REEMPLAZAR_GRUPO', 'https://chat.ejemplo.test/abcdefghijk', 'http://chat.whatsapp.com/Ab12Cd34Ef56Gh', 'https://chat.whatsapp.com/corto', undefined]) expect(sl.slConGrupo(t, e, frase, true), String(e)).toBe(t);
    expect(sl.slConGrupo(t, ENLACE, null, true)).toBe(t);
  });
});

describe('slTextoLibre (n.º 7: con el carrito vacío sale el texto aprobado del modelo)', () => {
  it('AFIRMA: marca del texto libre, texto no vacío y pedido vacío', () => {
    expect(sl.slTextoLibre({ textoLibre: true, texto: 'No trabajamos bicicletas; tenemos parlantes JBL.', lineas: [] })).toBe(true);
    expect(sl.slTextoLibre({ textoLibre: true, texto: 'Hola' })).toBe(true);
  });
  it('NIEGA: sin la marca, con texto vacío o con piezas en el pedido', () => {
    expect(sl.slTextoLibre({ texto: 'Hola', lineas: [] })).toBe(false);
    expect(sl.slTextoLibre({ textoLibre: 'true', texto: 'Hola', lineas: [] })).toBe(false);
    expect(sl.slTextoLibre({ textoLibre: true, texto: '  ', lineas: [] })).toBe(false);
    expect(sl.slTextoLibre({ textoLibre: true, texto: 'Hola', lineas: [{ id: 'p1', cantidad: 1 }] })).toBe(false);
    for (const x of [null, undefined, 7]) expect(sl.slTextoLibre(x)).toBe(false);
  });
});
