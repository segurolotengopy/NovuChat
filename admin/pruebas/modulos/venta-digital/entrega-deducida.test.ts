/**
 * `Flujos/src/modulos/venta-digital/entrega-deducida.js` (prefijo `ed`, ajuste n.º 10 de Silvana, botón de Andres 17/12/2026): deducir el modo de lo que el cliente ya dijo, «recibe» no es «retira», limpiar lo del envío al pasar a retiro y
 * retomar solo lo que falta. Se prueba NEGANDO. Los lugares son una lista ficticia de la prueba (en el flujo son dato del comercio). 0 mensajes por conversación.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';
import { join } from 'node:path';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any;
const f = (r: string): string => join(RAIZ_REPO, 'Flujos', r);
const D = cargarFuente<Record<string, Fn>>([f('src/core/texto/frase.js'), f('src/modulos/venta-digital/carrito.js'), f('src/modulos/venta-digital/entrega-deducida.js')], ['vcNorm', 'ctFrase', 'edModoDeTexto', 'edLimpiarAlRetiro', 'edTextoRetomar', 'edLugarEnTexto']);
const LUGARES = ['norteña', 'sureña', 'villa alta', 'puerto bajo', 'santa elena'].map((x) => D['vcNorm']!(x));
const modo = (t: string, pidioModo = false) => D['edModoDeTexto']!(t, D['vcNorm']!(t), { lugares: LUGARES, pidioModo });

describe('edModoDeTexto: el retiro', () => {
  it('«lo recojo en tienda» y sus formas deducen el retiro (sin volver a preguntar)', () => {
    for (const t of ['lo recojo en tienda', 'Lo recojo en la tienda', 'retiro en tienda', 'paso por la tienda mañana', 'voy a la tienda', 'prefiero retirar']) expect(modo(t).modo, t).toBe('retiro');
  });
  it('NEGADO: «recibe X» no es «retira»; quien RECIBE no retira', () => {
    for (const t of ['lo recibe mi hermano', 'lo recibe Juan Perez', 'recibe mi tía']) expect(modo(t).modo, t).toBe('');
  });
  it('NEGADO: una pregunta o una negación no deducen nada', () => {
    for (const t of ['¿puedo recoger en tienda?', 'se puede retirar en tienda', 'no puedo ir a la tienda', 'no lo recojo, mándenlo']) expect(modo(t).modo, t).toBe('');
  });
  it('«tienda» a secas solo vale cuando el asistente acaba de preguntar el modo', () => {
    expect(modo('tienda', true).modo).toBe('retiro');
    expect(modo('en la tienda', true).modo).toBe('retiro');
    expect(modo('tienda', false).modo).toBe('');
  });
});

describe('edModoDeTexto: el envío', () => {
  it('«soy de X», «para X», «envío a X» deducen el envío y dicen el lugar', () => {
    expect(modo('Soy de Norteña')).toEqual({ modo: 'envio', lugar: 'norteña'.normalize('NFD').replace(/[̀-ͯ]/g, '') });
    expect(modo('para Villa Alta').modo).toBe('envio');
    expect(modo('hola, soy de santa elena').lugar).toBe('santa elena');
    expect(modo('envío a Puerto Bajo').modo).toBe('envio');
    expect(modo('mándalo por flota').modo).toBe('envio');
  });
  it('tolera el plural y el error de tipeo de un lugar de varias palabras', () => {
    expect(D['edLugarEnTexto']!(D['vcNorm']!('envio a pueto bajos'), LUGARES).lugar).toBe('');
    expect(D['edLugarEnTexto']!(D['vcNorm']!('envio a puertos bajos'), LUGARES).lugar).toBe('puerto bajo');
  });
  it('un lugar solo («Villa Alta») vale únicamente cuando el asistente preguntó el modo', () => {
    expect(modo('Villa Alta', true)).toEqual({ modo: 'envio', lugar: 'villa alta' });
    expect(modo('Villa Alta', false).modo).toBe('');
  });
  it('NEGADO: un lugar dentro de otra frase («mi tía de Villa Alta me lo lleva», «dos aires para Villa Alta») no deduce el envío', () => {
    expect(modo('mi tia de villa alta me lo lleva').modo).toBe('');
    expect(modo('quiero 2 aires para villa alta').modo).toBe('');
  });
  it('NEGADO: señales que chocan (retiro y envío), un texto vacío o sin señal no deducen nada', () => {
    for (const t of ['lo recojo o lo envian', 'lo recojo y envio', '', 'hola', 'gracias']) expect(modo(t).modo, t).toBe('');
  });
  it('sin la lista de lugares falla en voz alta', () => {
    expect(() => D['edModoDeTexto']!('hola', 'hola', {})).toThrow(/d\.lugares/);
    expect(() => D['edModoDeTexto']!('hola', 'hola', null)).toThrow(/d\.lugares/);
  });
});

describe('edLimpiarAlRetiro', () => {
  const PASOS = { retiro: [['nombre', 'documento', 'celular']], envio_BO: [['departamento'], ['ciudad', 'aclaracion'], ['nombre', 'documento', 'celular']], envio_AR: [['provincia', 'ciudad', 'direccion'], ['nombre', 'documento', 'celular']] };
  const ENTREGA = { modo: 'retiro', departamento: 'dep:cb', provincia: 'P', ciudad: 'C', direccion: 'Calle 1', aclaracion: 'oficina', nombre: 'Ana Rojas', documento: '1234567', celular: '71234567', transporte: 'Flota X' };
  it('borra lo que solo pide el envío y conserva el modo y lo que el retiro también pide', () => {
    const r = D['edLimpiarAlRetiro']!(ENTREGA, PASOS, ['transporte']);
    expect(r).toEqual({ modo: 'retiro', departamento: '', provincia: '', ciudad: '', direccion: '', aclaracion: '', nombre: 'Ana Rojas', documento: '1234567', celular: '71234567', transporte: '' });
  });
  it('NEGADO: sin `extra` no toca un campo que los pasos no declaran; no muta la entrega original', () => {
    const r = D['edLimpiarAlRetiro']!(ENTREGA, PASOS);
    expect(r['transporte']).toBe('Flota X');
    expect(ENTREGA.ciudad).toBe('C');
  });
  it('NEGADO: nunca agrega un campo que la entrega no tenía', () => {
    expect(Object.keys(D['edLimpiarAlRetiro']!({ modo: 'retiro', nombre: 'Ana Rojas' }, PASOS))).toEqual(['modo', 'nombre']);
  });
  it('sin entrega o sin pasos falla en voz alta', () => {
    expect(() => D['edLimpiarAlRetiro']!(null, PASOS)).toThrow(/entrega/);
    expect(() => D['edLimpiarAlRetiro']!({}, { retiro: [] })).toThrow(/pasos/);
  });
});

describe('edTextoRetomar', () => {
  const frase = (p: string, v: Record<string, string>) => D['ctFrase']!(p, v);
  const PLANTILLA = 'Para seguir con tu pedido me falta: {FALTA}.';
  it('retoma solo lo que falta, con comas y «y» antes de la última', () => {
    expect(D['edTextoRetomar']!(['el celular'], PLANTILLA, frase)).toBe('Para seguir con tu pedido me falta: el celular.');
    expect(D['edTextoRetomar']!(['el nombre', 'el documento', 'el celular'], PLANTILLA, frase)).toBe('Para seguir con tu pedido me falta: el nombre, el documento y el celular.');
  });
  it('NEGADO: sin nada pendiente no se repite nada; sin repetidos ni vacíos', () => {
    expect(D['edTextoRetomar']!([], PLANTILLA, frase)).toBe('');
    expect(D['edTextoRetomar']!(['', '  '], PLANTILLA, frase)).toBe('');
    expect(D['edTextoRetomar']!(['el nombre', 'el nombre'], PLANTILLA, frase)).toBe('Para seguir con tu pedido me falta: el nombre.');
  });
  it('sin la función `frase` falla en voz alta', () => {
    expect(() => D['edTextoRetomar']!(['el nombre'], PLANTILLA)).toThrow(/frase/);
  });
});
