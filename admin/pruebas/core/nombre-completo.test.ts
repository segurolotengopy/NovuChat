/**
 * `Flujos/src/core/texto/nombre-completo.js` (prefijo `nc`, ajuste n.º 10 de Silvana, botón de Andres 17/12/2026): el NOMBRE que el cliente escribe cuando el asistente se lo pidió.
 * Un nombre de dos palabras o más vale con cualquier mezcla de mayúsculas; fuera del paso del nombre no se acepta nada; una frase, una pregunta o una pieza del catálogo nunca es un nombre.
 * Se prueba NEGANDO (cada regla trae primero lo que NO debe pasar). Los nombres son ficticios. 0 mensajes por conversación.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from './fuente-vm';
import { join } from 'node:path';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any;
const f = (r: string): string => join(RAIZ_REPO, 'Flujos', r);
const D = cargarFuente<Record<string, Fn>>([f('src/modulos/venta-digital/carrito.js'), f('src/core/texto/nombre-completo.js')], ['vcNorm', 'ncNombreCompleto']);
const norm = D['vcNorm']!;
const CATALOGO = /\b(?:aire|aires|parlante|parlantes|heladera|televisor)\b/;
const d = { norm: (t: string) => norm(t), rechaza: (t: string) => CATALOGO.test(norm(t)) };
const nombre = (t: string, pidio = true): string => D['ncNombreCompleto']!(t, pidio, d);

describe('lo que NO es un nombre', () => {
  it('fuera del paso del nombre no se acepta nada, aunque parezca un nombre', () => {
    expect(nombre('Nicolas Abel Pintos', false)).toBe('');
    expect(D['ncNombreCompleto']!('Nicolas Abel Pintos', undefined, d)).toBe('');
    expect(D['ncNombreCompleto']!('Nicolas Abel Pintos', 'si', d)).toBe('');
  });
  it('una frase, una orden, una cortesía o una pregunta no son un nombre', () => {
    for (const t of ['Quiero pagar ahora', 'hola buenas tardes', 'Muchas gracias', 'ya te paso', 'Lo recoge mi hermano', 'Cuanto cuesta el envio', '¿Cuánto cuesta?', 'quiero hablar con una persona', 'no gracias', 'esta bien']) expect(nombre(t), t).toBe('');
  });
  it('una palabra sola, o con cifras, signos o más de cinco palabras, no vale', () => {
    for (const t of ['Ana', 'Juan Perez 4412345', 'juan.perez.com mail', 'Ana Maria Luisa Carmen Rosa Elena', 'Ana @ Perez', 'Ana  ', '', '   ']) expect(nombre(t), JSON.stringify(t)).toBe('');
  });
  it('una pieza del catálogo no es un nombre', () => {
    expect(nombre('Aire acondicionado')).toBe('');
    expect(nombre('dos parlantes')).toBe('');
  });
  it('un nombre que empieza o termina en partícula, o con una sola palabra de nombre, no vale', () => {
    expect(nombre('de la Cruz')).toBe('');
    expect(nombre('Pablo de')).toBe('');
  });
});

describe('lo que SÍ es un nombre (los casos reales del 14 al 16/12/2026, con nombres ficticios)', () => {
  it('cualquier mezcla de mayúsculas de dos palabras o más vale, y sale con la inicial de cada palabra en mayúscula', () => {
    expect(nombre('Nicolas Abel pintos')).toBe('Nicolas Abel Pintos');
    expect(nombre('Paola monje')).toBe('Paola Monje');
    expect(nombre('silvana sasaki')).toBe('Silvana Sasaki');
    expect(nombre('SILVANA SASAKI')).toBe('Silvana Sasaki');
  });
  it('con tildes, apóstrofo, guion y partículas', () => {
    expect(nombre('María José Álvarez')).toBe('María José Álvarez');
    expect(nombre("Maria O'brien")).toBe("Maria O'Brien");
    expect(nombre('Jean-paul Sartre')).toBe('Jean-Paul Sartre');
    expect(nombre('Pablo de la Cruz')).toBe('Pablo de la Cruz');
  });
  it('con un rótulo delante («mi nombre es», «me llamo», «soy», «a nombre de»)', () => {
    expect(nombre('mi nombre es juan perez')).toBe('Juan Perez');
    expect(nombre('Me llamo Ana Rojas')).toBe('Ana Rojas');
    expect(nombre('soy Nicolas Pintos')).toBe('Nicolas Pintos');
    expect(nombre('a nombre de Ana Rojas')).toBe('Ana Rojas');
  });
});

describe('parámetros que faltan', () => {
  it('sin `norm` o sin `rechaza` lanza un error que dice cuál falta', () => {
    expect(() => D['ncNombreCompleto']!('Ana Rojas', true, { rechaza: () => false })).toThrow(/d\.norm/);
    expect(() => D['ncNombreCompleto']!('Ana Rojas', true, { norm: (t: string) => t })).toThrow(/d\.rechaza/);
    expect(() => D['ncNombreCompleto']!('Ana Rojas', true, null)).toThrow(/d\.norm/);
  });
});
