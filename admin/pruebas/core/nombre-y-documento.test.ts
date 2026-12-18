/**
 * Core · texto · nombre y documento (`Flujos/src/core/texto/nombre-y-documento.js`, prefijo `nd`; E4 A2, 16/12/2026).
 *
 * La pieza valida POR CÓDIGO el nombre de una persona, su documento y un texto libre corto. Es core opcional: lo propio de un mercado o de un comercio (los rótulos del documento, las palabras que
 * califican una cifra, las intenciones) entra por `ndCrear(d)`; aquí se arma con datos NEUTROS inventados para la prueba (ningún cliente, ninguna frase de un comercio). Cada regla trae su prueba NEGADA.
 * La equivalencia con el código de Casa Bermejo que reemplaza está en `tenants/casa-bermejo/e4/a2-equivalencia.test.ts`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from './fuente-vm';

type Fn = (...a: unknown[]) => unknown;
const RUTA = 'Flujos/src/core/texto/nombre-y-documento.js';
const C = cargarFuente<{ ndCrear: Fn; ND_NO_NOMBRE: Set<string>; ND_NO_NOMBRE_FUERTE: Set<string>; ND_NO_NOMBRE_COMUN: Set<string>; ND_NO_NOMBRE_INICIO: Set<string>; ND_NOMBRE_ENTRADAS: string[]; ND_NOMBRE_COLAS: string[]; ND_NOMBRE_PARTICULAS: Set<string>; ND_RE_CALIFICA_NUMERO: RegExp }>(
  ['Flujos/src/core/texto/utilidades-de-texto.js', RUTA],
  ['ndCrear', 'ND_NO_NOMBRE', 'ND_NO_NOMBRE_FUERTE', 'ND_NO_NOMBRE_COMUN', 'ND_NO_NOMBRE_INICIO', 'ND_NOMBRE_ENTRADAS', 'ND_NOMBRE_COLAS', 'ND_NOMBRE_PARTICULAS', 'ND_RE_CALIFICA_NUMERO'],
);

const norm = (t: unknown): string => String(t ?? '').normalize('NFKC').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const linea = (t: unknown, max: number): string => { const s = String(t ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/[<>&]/g, '').replace(/\s+/g, ' ').trim(); return s.length > max ? s.slice(0, max).trimEnd() : s; };
const sinConfirmacion = (t: unknown): string => String(t ?? '').replace(/(?<!\s)[,;.]?\s*(?:está bien|correcto)\s*\?+\s*$/i, '');
// Datos NEUTROS de la prueba: dos rótulos de documento y una intención.
const DATOS = {
  norm, linea, sinConfirmacion,
  intenciones: [(n: string) => /\b(?:pagar|abonar)\b/.test(n)],
  rotulos: [{ patron: 'doc(?:umento)?', palabras: ['doc', 'documento'] }, { patron: 'ced\\.?', palabras: ['ced'], tambienIgnora: ['identidad'] }],
  calificadoresNumero: ['ruc'],
};
const crear = (extra: Record<string, unknown> = {}) => C.ndCrear({ ...DATOS, ...extra }) as Record<string, Fn> & { fuerte: Set<string>; ignorables: Set<string> };
const ND = crear();
const nunca = (): boolean => false;
const piezas = (t: string): boolean => /\bcuaderno\b/i.test(t);

describe('ndNombreValido: el nombre sale de lo que escribió el cliente', () => {
  const nv = (valor: string, texto: string, min = 2, coincide: unknown = nunca, dato = false): unknown => ND['nombreValido']!(valor, texto, min, coincide, dato);
  it('un nombre completo, con o sin entrada y cola, vale', () => {
    expect(nv('Ana Pérez', 'Ana Pérez')).toBe('Ana Pérez');
    expect(nv('Ana Pérez', 'Me llamo Ana Pérez, por favor')).toBe('Ana Pérez');
    expect(nv('Oscar', 'Hola, soy Oscar', 1)).toBe('Oscar');
    expect(nv('Pedro de la Cruz', 'Pedro de la Cruz')).toBe('Pedro de la Cruz');
  });
  it('NEGADO: un saludo o una frase común no es un nombre', () => {
    for (const t of ['Hola', 'Gracias', 'Buenos días', 'Perfecto', 'Ok', 'Listo']) expect(nv(t, t, 1), t).toBe('');
    for (const t of ['Vale perfecto', 'Lo recoge mi hermano', 'ya te paso', 'está bien']) expect(nv(t, t, 2, nunca, true), t).toBe('');
  });
  it('NEGADO: una orden de una intención no es un nombre', () => {
    expect(nv('Quiero pagar', 'Quiero pagar')).toBe('');
    expect(nv('Voy a abonar', 'Voy a abonar')).toBe('');
  });
  it('NEGADO: una pieza del catálogo (`coincide`) no es un nombre; sin catálogo sí podría serlo', () => {
    expect(nv('Cuaderno Rojo', 'Cuaderno Rojo', 2, piezas)).toBe('');
    expect(nv('Cuaderno Rojo', 'Cuaderno Rojo', 2, nunca)).toBe('Cuaderno Rojo');
  });
  it('NEGADO: lo que el cliente no escribió no vale, ni un nombre con cifras, ni uno con punto interno', () => {
    expect(nv('Ana Pérez', 'quiero un cuaderno')).toBe('');
    expect(nv('Ana Pérez 4412345', 'Ana Pérez 4412345')).toBe('');
    expect(nv('juan.perez.com', 'juan.perez.com')).toBe('');
  });
  it('NEGADO: una palabra suelta sin mayúscula, o con un rótulo del documento, no es un nombre; el rótulo viene de `d`', () => {
    expect(nv('ana', 'ana', 1)).toBe('');
    expect(nv('Luis Documento', 'Luis Documento')).toBe('');
    expect(ND.fuerte.has('documento')).toBe(true);
    expect(crear({ rotulos: [{ patron: 'otro', palabras: ['otro'] }] }).fuerte.has('documento')).toBe(false);
  });
  it('una mezcla de mayúsculas solo vale con un dato en el mensaje', () => {
    expect(nv('Ana pérez', 'Ana pérez')).toBe('');
    expect(nv('Ana pérez', 'Ana pérez doc 4412345', 2, nunca, true)).toBe('Ana pérez');
  });
  it('el rótulo del documento y su cifra no cuentan como «lo que queda fuera» del nombre', () => {
    expect(nv('Ana Pérez', 'Ana Pérez doc 4412345')).toBe('Ana Pérez');
    expect(nv('Ana Pérez', 'ced 4412345 Ana Pérez')).toBe('Ana Pérez');
  });
});

describe('ndNombreDeSaludo', () => {
  it('toma el nombre con que se presenta y lo capitaliza; una cortesía no es nombre', () => {
    expect(ND['nombreDeSaludo']!('Hola, soy Oscar', nunca)).toBe('Oscar');
    expect(ND['nombreDeSaludo']!('Hola soy Gracias', nunca)).toBe('');
    expect(ND['nombreDeSaludo']!('hola', nunca)).toBe('');
  });
});

describe('ndDocumentoDelTexto: el documento, y solo el documento', () => {
  const doc = (t: unknown, suelto: unknown, m?: string, cel?: boolean): unknown => ND['documentoDelTexto']!(t, suelto, m, cel);
  it('con rótulo vale, con o sin pregunta previa; trae letras y complemento tal cual', () => {
    expect(doc('doc 4412345', false)).toEqual({ valor: '4412345', rotulado: true });
    expect(doc('ced. LP4412345-1A', false)).toEqual({ valor: 'LP4412345-1A', rotulado: true });
  });
  it('NEGADO: un número suelto no es documento si `aceptaSuelto` no es verdadero', () => {
    for (const s of [false, null, undefined, 'true', 1]) expect(doc('4412345', s), String(s)).toEqual({ valor: '', rotulado: false });
    expect(doc('4412345', true)).toEqual({ valor: '4412345', rotulado: false });
  });
  it('NEGADO: un celular no se toma por documento (por mercado), salvo que el celular ya esté', () => {
    expect(doc('71234567', true, 'BO')).toEqual({ valor: '', rotulado: false });
    expect(doc('71234567', true, undefined)).toEqual({ valor: '', rotulado: false });
    expect(doc('71234567', true, 'BO', true)).toEqual({ valor: '71234567', rotulado: false });
    expect(doc('1155\x3551234', true, 'AR')).toEqual({ valor: '1155\x3551234', rotulado: false });
  });
  it('NEGADO: una cifra calificada como otra cosa (teléfono, monto, factura, las palabras de `d`) no es documento', () => {
    for (const t of ['teléfono 4412345', 'monto 4412345', 'factura 4412345', 'pedido 4412345', 'ruc 4412345']) expect(doc(t, true), t).toEqual({ valor: '', rotulado: false });
    expect(crear({ calificadoresNumero: [] })['documentoDelTexto']!('ruc 4412345', true)).toEqual({ valor: '4412345', rotulado: false });
  });
  it('NEGADO: demasiado corto, demasiado largo o sin cifras no es documento', () => {
    for (const t of ['doc 123', 'doc 1234\x3567\x3890\x3123456', 'doc', 'sin datos', '', undefined, null]) expect(doc(t, true), String(t)).toEqual({ valor: '', rotulado: false });
  });
  it('NEGADO: un rótulo que `d` no declara no se reconoce', () => {
    expect(doc('carnet 4412345', false)).toEqual({ valor: '', rotulado: false });
  });
});

describe('ndTextoLibreValido y ndEsControl', () => {
  const modo = (t: string): boolean => /\benvio\b/.test(norm(t));
  it('una ciudad o una aclaración vale; una orden, una cortesía, un número largo o un modo no', () => {
    expect(ND['textoLibreValido']!('Villa Clara', 120, true, modo)).toBe('Villa Clara');
    expect(ND['textoLibreValido']!('quiero pagar', 120, true, modo)).toBe('');
    expect(ND['textoLibreValido']!('Gracias', 120, true, modo)).toBe('');
    expect(ND['textoLibreValido']!('Calle 4412\x3345678', 120, true, modo)).toBe('');
    expect(ND['textoLibreValido']!('x', 120, true, modo)).toBe('');
    expect(ND['textoLibreValido']!('Villa Clara', 5, true, modo)).toBe('');
    expect(ND['textoLibreValido']!('envío', 120, true, modo)).toBe('');
    expect(ND['textoLibreValido']!('envío', 120, false, modo)).toBe('envío');
  });
  it('la palabra de control: vacío, cortesía en cualquier lugar o intención', () => {
    for (const t of ['', '   ', 'gracias', 'ok', 'perfecto, gracias', 'quiero abonar', 'adiós']) expect(ND['esControl']!(t), t).toBe(true);
    expect(ND['esControl']!('Villa Clara')).toBe(false);
  });
});

describe('ndCrear falla en voz alta si falta algo de `d`', () => {
  it('sin fábrica, sin funciones, sin intenciones, sin rótulos o con un patrón roto', () => {
    expect(() => C.ndCrear(undefined)).toThrow(/falta la fábrica/);
    for (const k of ['norm', 'linea', 'sinConfirmacion']) expect(() => crear({ [k]: undefined }), k).toThrow(new RegExp('falta d\\.' + k));
    expect(() => crear({ intenciones: [] })).toThrow(/intenciones/);
    expect(() => crear({ intenciones: ['no'] })).toThrow(/intenciones/);
    expect(() => crear({ rotulos: [] })).toThrow(/rotulos/);
    expect(() => crear({ rotulos: [{ patron: '', palabras: ['x'] }] })).toThrow(/rotulos/);
    expect(() => crear({ rotulos: [{ patron: '(', palabras: ['x'] }] })).toThrow();
    expect(() => crear({ calificadoresNumero: ['a|b'] })).toThrow(/calificadoresNumero/);
  });
});

describe('la pieza es core: sin nada de un cliente ni de un solo país', () => {
  const fuente = readFileSync(join(RAIZ_REPO, RUTA), 'utf8');
  it('NEGADO: el código no nombra a un comercio, ni los rótulos de un país, ni llama a una función `bm*` o de otro módulo', () => {
    expect(fuente).not.toMatch(/bermejo|walisuma|qtaco|bellido/i);
    const codigo = fuente.replace(/\/\/.*$/gm, '');   // salvo en comentarios, ningún rótulo ni moneda fijos
    expect(codigo).not.toMatch(/\b(?:carnet|nit|bs)\b/i);
    expect(codigo).not.toMatch(/\b(?:bm|vd|vc|cb|qd|cm|ep)[A-Z]\w*\(/);
  });
  it('los léxicos son español genérico: ninguno es un rótulo de documento ni una palabra de un solo comercio', () => {
    for (const w of ['ci', 'dni', 'carnet', 'cedula', 'nit', 'bs']) {
      expect(C.ND_NO_NOMBRE_FUERTE.has(w), w).toBe(false);
      expect(C.ND_NO_NOMBRE_COMUN.has(w), w).toBe(false);
    }
    expect(C.ND_RE_CALIFICA_NUMERO.test('nit 123456')).toBe(false);
    expect(C.ND_RE_CALIFICA_NUMERO.test('teléfono 123456')).toBe(true);
  });
  it('los léxicos son Sets de palabras normalizadas (A1 los lee como globales)', () => {
    for (const s of [C.ND_NO_NOMBRE, C.ND_NO_NOMBRE_FUERTE, C.ND_NO_NOMBRE_COMUN, C.ND_NO_NOMBRE_INICIO, C.ND_NOMBRE_PARTICULAS]) {
      expect(typeof s.has).toBe('function');
      for (const w of s) expect(norm(w), w).toBe(w);
    }
  });
});
