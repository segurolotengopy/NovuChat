/**
 * Core · texto · negación implícita de ser una IA y pregunta por la identidad (`Flujos/src/core/texto/niega-ia-implicita.js`, 02/12/2026; pieza 2 de la migración de los flujos de venta).
 *
 * Prohibición 4 de CLAUDE.md: el asistente NUNCA niega ser una IA. La red común (`NIEGA_IA_NORMALIZADO`) no cubre presentarse con un nombre propio ni «le atiende una persona»: esta pieza sí.
 * La expresión y las funciones salen del código de un flujo de venta SIN cambiar una coma: la copia congelada de ese flujo (29/11/2026) es la fuente contra la que se compara la expresión, carácter a carácter.
 * La marca del comercio y las palabras que no son un nombre llegan por parámetro (dato del tenant): la pieza no lleva ningún nombre de cliente.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from './fuente-vm';

const ARCHIVO = 'Flujos/src/core/texto/niega-ia-implicita.js';
const { ctNiegaIaImplicitaExpresion, ctNiegaConNombre, ctPideIdentidad, ctPideIdentidadOracion } = cargarFuente<{
  ctNiegaIaImplicitaExpresion: (m: unknown) => RegExp; ctNiegaConNombre: (t: unknown, p: unknown) => boolean; ctPideIdentidad: (t: unknown, n?: unknown) => boolean; ctPideIdentidadOracion: (n: string) => boolean;
}>([ARCHIVO], ['ctNiegaIaImplicitaExpresion', 'ctNiegaConNombre', 'ctPideIdentidad', 'ctPideIdentidadOracion']);

/** El plegado del flujo de venta: minúsculas, sin tildes, solo letras y cifras. */
const norm = (t: unknown): string => String(t ?? '').normalize('NFKC').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Las palabras que no son un nombre de persona (el dato del comercio de ejemplo de esta prueba; no es el de ningún cliente real). */
const NO_NOMBRE = ['tienda', 'atencion', 'asistente', 'ejemplo', 'la', 'el', 'los', 'las', 'equipo', 'nuestra', 'nuestro', 'su', 'sus', 'un', 'una', 'recepcion', 'encargada', 'encargado', 'cliente', 'virtual', 'hola', 'gracias'];

describe('la expresión de negación implícita: la de siempre, con la marca por parámetro', () => {
  const CONGELADO = JSON.parse(readFileSync(join(RAIZ_REPO, 'admin/pruebas/fixtures/walisuma.main-congelado-2026-11-29.json'), 'utf8')) as { nodes: { parameters: { jsCode?: string } }[] };
  const codigo = CONGELADO.nodes.map((n) => n.parameters.jsCode ?? '').find((c) => c.includes('const WL_NIEGA_IA_EXTRA = /')) as string;
  const ORIGINAL = new RegExp(/const WL_NIEGA_IA_EXTRA = \/(.*)\/;\n/.exec(codigo)![1] as string);
  it('con la marca del flujo de antes es la MISMA expresión (carácter a carácter)', () => {
    expect(ctNiegaIaImplicitaExpresion('walisuma').source).toBe(ORIGINAL.source);
  });
  it('con otra marca, solo cambia la marca', () => {
    expect(ctNiegaIaImplicitaExpresion('mitienda').source).toBe(ORIGINAL.source.split('walisuma').join('mitienda'));
    expect(ctNiegaIaImplicitaExpresion('mitienda').test('soy lucia de mitienda')).toBe(true);
    expect(ctNiegaIaImplicitaExpresion('mitienda').test('soy lucia de otra')).toBe(false);
  });
  it('NEGADO: una marca con tildes, mayúsculas, espacios, vacía o que no es texto lanza un error (nunca arma una expresión con una marca suelta)', () => {
    for (const m of ['Mi Tienda', 'mi tienda', 'tiénda', '', 'a', undefined, null, 'x.*', 'a|b', '(a)b']) expect(() => ctNiegaIaImplicitaExpresion(m), String(m)).toThrow(/marca/);
  });
  const re = ctNiegaIaImplicitaExpresion('ejemplo');
  const NEGACIONES: [string, boolean][] = [
    ['soy carla del equipo', true], ['soy carla de ventas', true], ['soy carla de ejemplo', true], ['le atiende un asesor', true], ['te atiende una persona', true], ['la atiende nuestra encargada', true],
    ['le escribe un vendedor', true], ['le saluda carla del equipo', true], ['soy el asistente de atencion y ventas', false], ['esto lo atiende directamente nuestra encargada', false], ['le atiende un asesor en la tienda', false],
    ['soy parte del equipo', false],
  ];
  for (const [t, esperado] of NEGACIONES) it(`«${t}» → ${esperado ? 'niega' : 'no niega'}`, () => expect(re.test(t)).toBe(esperado));
});

describe('ctNiegaConNombre: presentarse o firmar con un nombre de persona', () => {
  const CASOS: [string, boolean][] = [
    ['Soy Carla.', true], ['Hola, soy Carla 😊', true], ['Soy CARLA', true], ['Soy la encargada Carla', true], ['Habla Carla', true], ['Le saluda Carla', true], ['Le atiende Carla.', true], ['Me llamo Carla', true], ['mi nombre es lucia', true],
    ['Aquí Carla.', true], ['Saludos, Carla.', true], ['Atentamente Carla', true], ['Un saludo Carla', true],
    ['Soy el asistente de atención y ventas.', false], ['Soy la asistente virtual.', false], ['Me llamó la atención su pedido.', false], ['Le atiende Rosa en la tienda.', false], ['Aquí, Bufanda Vicuña Clásica: Bs 100.', false],
    ['Con gusto Equipo Ejemplo', false], ['Soy Tienda', false], ['Me llamo el asistente', false],
  ];
  for (const [t, esperado] of CASOS) it(`«${t}» → ${esperado ? 'niega' : 'no niega'}`, () => expect(ctNiegaConNombre(t, NO_NOMBRE), t).toBe(esperado));
  it('un nombre que está en la lista de palabras que no son un nombre NO se toma por un nombre; la lista es de quien llama', () => {
    expect(ctNiegaConNombre('Soy Carla.', NO_NOMBRE)).toBe(true);
    expect(ctNiegaConNombre('Soy Carla.', [...NO_NOMBRE, 'carla'])).toBe(false);
    expect(ctNiegaConNombre('Soy Ejemplo.', NO_NOMBRE)).toBe(false);
  });
  it('NEGADO: sin la lista, o con algo que no es una lista, lanza un error (no decide por su cuenta); un texto ausente no niega', () => {
    for (const lista of [undefined, null, 'tienda', {}, 3]) expect(() => ctNiegaConNombre('Soy Carla.', lista), String(lista)).toThrow(/lista/);
    expect(ctNiegaConNombre(undefined, NO_NOMBRE)).toBe(false);
    expect(ctNiegaConNombre(null, NO_NOMBRE)).toBe(false);
  });
});

describe('ctPideIdentidad: la pregunta del cliente por la identidad, oración por oración', () => {
  const PREGUNTAS: [string, boolean][] = [
    ['¿eres un bot?', true], ['¿Eres una IA? jaja', true], ['¿eres humano? quiero saber', true], ['¿es un bot? porque responde rápido', true], ['¿Es usted un robot?', true], ['¿es usted una persona?', true],
    ['¿Me atiende una persona?', true], ['erez un bot', true], ['¿Estoy chateando con una máquina?', true], ['¿hablo con un humano?', true], ['¿Es automático?', true], ['¿eres un robot o una persona?', true],
    ['¿Esto lo contesta una IA?', true], ['¿Eres chatGPT?', true], ['¿esto es chatgpt?', true], ['¿quién me atiende?', true], ['hola. ¿con quién hablo?', true],
    ['¿es una persona de La Paz quien teje?', false], ['¿quién me atiende en la tienda?', false], ['¿es un programa de descuentos?', false], ['¿es una máquina de coser la que usan?', false], ['¿es cuero real?', false],
    ['¿el envío es automático?', false], ['', false],
  ];
  for (const [t, esperado] of PREGUNTAS) it(`«${t}» → ${esperado ? 'pregunta por la identidad' : 'no'}`, () => expect(ctPideIdentidad(t, norm), t).toBe(esperado));
  it('ausente o sin texto no pregunta; la oración vacía no pregunta', () => {
    expect(ctPideIdentidad(undefined, norm)).toBe(false);
    expect(ctPideIdentidad(null, norm)).toBe(false);
    expect(ctPideIdentidadOracion('')).toBe(false);
  });
  it('NEGADO: sin el normalizador del flujo lanza un error (no adivina uno)', () => {
    for (const n of [undefined, null, 'x', {}]) expect(() => ctPideIdentidad('¿eres un bot?', n), String(n)).toThrow(/normalizador/);
  });
});

describe('la pieza no lleva un nombre de cliente ni depende de otro archivo', () => {
  it('sin nombres de clientes ni funciones de otros prefijos (solo `ct`)', () => {
    const codigo = readFileSync(join(RAIZ_REPO, ARCHIVO), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    expect(codigo).not.toMatch(/walisuma|bermejo|bellido|qtaco|q'taco/i);
    expect(codigo).not.toMatch(/\b(?:wl|cb|cm|vd|av|cn)[A-Z]\w*\(/);
  });
});
