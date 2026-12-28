/**
 * Cada nodo Code lleva solo el código que usa (`Flujos/src/core/sin-agente/codigo-alcanzable.mjs`).
 *
 * UN NOMBRE DE MENOS FALLA RECIÉN EN VIVO. Por eso la comprobación sobre los JSON armados NO usa el analizador de la poda: resuelve alcances
 * por su cuenta y exige que todo identificador de cada nodo esté declarado en él o sea un global que el sandbox de n8n tiene.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as acorn from 'acorn';
import { describe, expect, it } from 'vitest';
import { soloLoAlcanzable } from '../../../Flujos/src/core/sin-agente/codigo-alcanzable.mjs';
import { GLOBALES_FUERA_DEL_SANDBOX } from '../lib/flujo';

type N = { type: string; [k: string]: unknown };
const parsear = (c: string): N => acorn.parse(c, { ecmaVersion: 'latest', allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true }) as unknown as N;
const FLUJOS = fileURLToPath(new URL('../../../Flujos', import.meta.url));

const esNodo = (x: unknown): x is N => !!x && typeof x === 'object' && typeof (x as N).type === 'string';
const hijos = (n: N): N[] => Object.values(n).flatMap((v) => (Array.isArray(v) ? v.filter(esNodo) : (esNodo(v) ? [v] : [])));
const esFuncion = (n: N): boolean => /^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(n.type);

function delPatron(p: N | null, s: Set<string>): void {
  if (!p) return;
  if (p.type === 'Identifier') s.add(p['name'] as string);
  else if (p.type === 'ObjectPattern') for (const x of p['properties'] as N[]) delPatron((x.type === 'RestElement' ? x['argument'] : x['value']) as N, s);
  else if (p.type === 'ArrayPattern') for (const x of p['elements'] as (N | null)[]) delPatron(x, s);
  else if (p.type === 'AssignmentPattern') delPatron(p['left'] as N, s);
  else if (p.type === 'RestElement') delPatron(p['argument'] as N, s);
}
/** `var` sube hasta la función; `let`, `const`, `class` y `function` quedan en su bloque. */
function delBloque(sentencias: N[], s: Set<string>): void {
  for (const x of sentencias) {
    if (x.type === 'FunctionDeclaration' || x.type === 'ClassDeclaration') delPatron(x['id'] as N, s);
    if (x.type === 'VariableDeclaration' && x['kind'] !== 'var') for (const d of x['declarations'] as N[]) delPatron(d['id'] as N, s);
  }
}
function varDeFuncion(n: N, s: Set<string>): void {
  for (const h of hijos(n)) {
    if (esFuncion(h)) continue;
    if (h.type === 'VariableDeclaration' && h['kind'] === 'var') for (const d of h['declarations'] as N[]) delPatron(d['id'] as N, s);
    varDeFuncion(h, s);
  }
}

/** Los identificadores que el código usa y no declara. */
function libres(codigo: string): Set<string> {
  const salida = new Set<string>();
  const andar = (n: N, alcance: ReadonlySet<string>): void => {
    let dentro = alcance;
    const abrir = (s: Set<string>): void => { dentro = new Set([...dentro, ...s]); };
    if (n.type === 'Program') { const s = new Set<string>(['arguments']); delBloque(n['body'] as N[], s); varDeFuncion(n, s); abrir(s); }
    if (esFuncion(n)) {
      const s = new Set<string>(['arguments']);
      delPatron((n['id'] as N | null) ?? null, s);
      for (const p of n['params'] as N[]) delPatron(p, s);
      varDeFuncion(n, s);
      abrir(s);
    }
    if (n.type === 'BlockStatement' || n.type === 'StaticBlock') { const s = new Set<string>(); delBloque(n['body'] as N[], s); abrir(s); }
    if (n.type === 'SwitchStatement') { const s = new Set<string>(); delBloque((n['cases'] as N[]).flatMap((c) => c['consequent'] as N[]), s); abrir(s); }
    if (n.type === 'CatchClause') { const s = new Set<string>(); delPatron((n['param'] as N | null) ?? null, s); abrir(s); }
    if (/^For(In|Of)?Statement$/.test(n.type)) { const i = (n['init'] ?? n['left']) as N | null; if (i && i.type === 'VariableDeclaration') { const s = new Set<string>(); for (const d of i['declarations'] as N[]) delPatron(d['id'] as N, s); abrir(s); } }
    if (n.type === 'Identifier') { if (!dentro.has(n['name'] as string)) salida.add(n['name'] as string); return; }
    if (n.type === 'MemberExpression') { andar(n['object'] as N, dentro); if (n['computed']) andar(n['property'] as N, dentro); return; }
    if (n.type === 'Property' || n.type === 'PropertyDefinition' || n.type === 'MethodDefinition') { if (n['computed']) andar(n['key'] as N, dentro); if (n['value']) andar(n['value'] as N, dentro); return; }
    if (n.type === 'LabeledStatement') { andar(n['body'] as N, dentro); return; }
    if (n.type === 'BreakStatement' || n.type === 'ContinueStatement') return;
    for (const h of hijos(n)) andar(h, dentro);
  };
  andar(parsear(codigo), new Set());
  return salida;
}

const DE_JAVASCRIPT = ['Array', 'ArrayBuffer', 'BigInt', 'Boolean', 'Date', 'Error', 'Infinity', 'Intl', 'JSON', 'Map', 'Math', 'NaN', 'Number', 'Object', 'Promise', 'Proxy', 'RangeError', 'RegExp', 'Set', 'String', 'Symbol', 'SyntaxError', 'TypeError', 'WeakMap', 'WeakSet', 'decodeURI', 'decodeURIComponent', 'encodeURI', 'encodeURIComponent', 'isFinite', 'isNaN', 'parseFloat', 'parseInt', 'undefined'];
const DE_N8N = ['$', '$execution', '$getWorkflowStaticData', '$input', '$json', '$node', '$now', '$runIndex', '$itemIndex', '$prevNode', '$today', '$workflow', '$items'];
const PERMITIDOS = new Set([...DE_JAVASCRIPT, ...DE_N8N]);
/**
 * Lo que un nodo menciona y NO trae porque su pieza no es de ese nodo: está detrás de `typeof` o en una rama que este comercio no recorre (la delegación del catálogo sin `externa`,
 * el adaptador de captación del miniCRM). Ya era así antes de la poda, con todas las librerías puestas. Lista cerrada por nodo: un nombre nuevo significa que se perdió una pieza.
 */
const OPCIONALES: Record<string, string[]> = {
  'Armar mensajes': ['icPideCatalogoConOpciones'],
  'Decidir turno': ['icPideCatalogoConOpciones'],
  'Armar avisos': ['VM_PROHIBIDAS', 'icPideCatalogoConOpciones', 'icPideListado', 'lcCategorias'],
  'Decidir fila de la planilla': ['CAP_PRIORIDAD', 'capCalificar', 'capResumir'],
};

type Nodo = { name: string; parameters?: { jsCode?: unknown } };
const nodosDeCodigo = (archivo: string): { nombre: string; js: string }[] =>
  (JSON.parse(readFileSync(join(FLUJOS, archivo), 'utf8')) as { nodes: Nodo[] }).nodes
    .flatMap((n) => (typeof n.parameters?.jsCode === 'string' ? [{ nombre: n.name, js: n.parameters.jsCode }] : []));

describe('soloLoAlcanzable', () => {
  const lib = [
    '// encabezado de usada', 'function usada(x) { return deAbajo(x) + TABLA.a; }', '',
    'function sobra() { return usada(1); }', '', '// la tabla', 'const TABLA = { a: 1 }; // al costado',
    'function deAbajo(x) { return x; }', 'const PEREZOSA = () => usada(2);',
  ].join('\n');
  const podar = (raiz: string, librerias = [lib]) => soloLoAlcanzable([...librerias.map((codigo) => ({ codigo, raiz: false })), { codigo: raiz, raiz: true }]);

  it('conserva lo alcanzado, en su orden y con sus comentarios, y quita lo demás', () => {
    const [recortada, raiz] = podar('return usada(1);');
    expect(recortada).toBe(['// encabezado de usada', 'function usada(x) { return deAbajo(x) + TABLA.a; }', '', '// la tabla', 'const TABLA = { a: 1 }; // al costado', 'function deAbajo(x) { return x; }'].join('\n'));
    expect(raiz).toBe('return usada(1);');
  });
  it('una librería de la que no se usa nada desaparece; una clave de objeto o un nombre de propiedad no cuentan como uso', () => {
    expect(podar('return { sobra: 1 }.sobra;')).toEqual(['return { sobra: 1 }.sobra;']);
  });
  it('cuentan `typeof`, la propiedad abreviada, la clave calculada y la plantilla de texto', () => {
    for (const raiz of ['return typeof sobra;', 'return { sobra };', 'return ({})[sobra];', 'return `${sobra}`;']) expect(podar(raiz).join('\n')).toContain('function sobra()');
  });
  it('una sentencia con efecto se conserva con lo que usa', () => {
    expect(podar('return 1;', ['function a() { return 1; }\nfunction b() {}\nObject.freeze(a);'])[0]).toBe('function a() { return 1; }\nObject.freeze(a);');
  });
  it('una pieza `entera` va completa si se usa algo de ella, y no va si no se usa nada', () => {
    const pieza = 'function a() { return 1; }\nfunction b() { return 2; }';
    const con = (raiz: string) => soloLoAlcanzable([{ codigo: pieza, raiz: false, entero: true }, { codigo: raiz, raiz: true }]);
    expect(con('return a();')).toEqual([pieza, 'return a();']);
    expect(con('return 0;')).toEqual(['return 0;']);
  });
  it('lo que no se puede analizar hace fallar el armado', () => {
    for (const raiz of ['return eval("sobra()");', 'return globalThis.sobra;', 'return this["so" + "bra"];', 'return Function("return 1");']) expect(() => podar(raiz), raiz).toThrow(/no se puede analizar/);
  });
});

describe('el analizador de la prueba ve lo que falta', () => {
  it('marca un nombre sin declarar y respeta los alcances', () => {
    expect([...libres('function f(a) { const b = a; return b + c; }\nreturn f(1) + b;')].sort()).toEqual(['b', 'c']);
    expect([...libres('try { x(); } catch (e) { e.y; }\nfor (const i of []) i;\nif (1) { var v; }\nv;')]).toEqual(['x']);
  });
});

/** Los flujos que se arman con la poda. Un flujo nuevo que la encienda se agrega aquí. */
const PODADOS = ['clientes/casa-bermejo/casa-bermejo.json', 'clientes/casa-bermejo/casa-bermejo.prueba.json'];
/** Tope de peso (bytes del código) por nodo: lo que mide hoy más un margen. Si un nodo lo pasa porque de verdad usa más, se sube aquí con su porqué. */
// 26/12/2026: «Config del negocio» sube de 20.000 a 25.000: incluye `core/datos/datos-de-consola.js` (datos de Configuración en cada turno, apagados), que el nodo usa de verdad.
// 28/12/2026: de 25.000 a 27.000: la misma pieza traduce además las respuestas fijas de Configuración y la despedida (unos 800 bytes que el nodo usa).
const TOPE_POR_NODO: Record<string, number> = {
  'Armar mensajes': 960_000, 'Armar avisos': 830_000, 'Decidir turno': 500_000, 'Interpretar lectura': 210_000,
  'Normalizar entrada': 210_000, 'Resumen del turno': 200_000, 'Carga de entrada': 30_000, 'Config del negocio': 27_000, 'Puerta del turno': 10_000,
};
const TOPE_DE_LOS_DEMAS = 60_000;
const TOPE_DEL_FLUJO = 3_400_000;

describe.each(PODADOS)('%s', (archivo) => {
  const nodos = nodosDeCodigo(archivo);

  it('ningún nodo usa un identificador que no declara ni tiene el sandbox de n8n', () => {
    const faltan = nodos.flatMap(({ nombre, js }) => [...libres(js)]
      .filter((x) => !PERMITIDOS.has(x) && !(OPCIONALES[nombre] ?? []).includes(x))
      .map((x) => `${nombre}: ${x}`));
    expect(faltan).toEqual([]);
    for (const g of GLOBALES_FUERA_DEL_SANDBOX) expect(PERMITIDOS.has(g), g).toBe(false);
  });

  it('ningún nodo podado vuelve a cargar lo que no usa: desde sus sentencias se alcanza toda declaración', () => {
    // La pieza de la baja va entera (núcleo obligatorio): sus declaraciones no cuentan como peso muerto.
    const enteras = new Set(['BJ_BAJA', 'bjPlegar', 'bjPideBaja', 'BJ_TEXTO_BAJA', 'bjTextoBaja']);
    const muertas = nodos.filter(({ nombre }) => nombre in TOPE_POR_NODO).flatMap(({ nombre, js }) => {
      const cuerpo = parsear(js)['body'] as N[];
      const declara = (x: N): string[] => { const d = new Set<string>(); if (x.type === 'FunctionDeclaration') delPatron(x['id'] as N, d); if (x.type === 'VariableDeclaration') for (const v of x['declarations'] as N[]) delPatron(v['id'] as N, d); return [...d]; };
      const enCual = new Map(cuerpo.flatMap((x, i) => declara(x).map((n) => [n, i] as const)));
      // Las raíces son las sentencias que no declaran: el código propio del nodo (lo que declara y nadie usa también sería peso muerto).
      const vivas = new Set<number>(cuerpo.flatMap((x, i) => (declara(x).length ? [] : [i])));
      for (const i of vivas) for (const n of libres(js.slice(cuerpo[i]!['start'] as number, cuerpo[i]!['end'] as number))) { const j = enCual.get(n); if (j !== undefined) vivas.add(j); }
      return cuerpo.flatMap((x, i) => (vivas.has(i) ? [] : declara(x).map((n) => `${nombre}: ${n}`)));
    });
    expect(muertas.filter((m) => !enteras.has(m.split(': ')[1]!))).toEqual([]);
  });

  it('el peso de cada nodo y del flujo no pasa su tope', () => {
    const pasados = nodos.filter(({ nombre, js }) => Buffer.byteLength(js) > (TOPE_POR_NODO[nombre] ?? TOPE_DE_LOS_DEMAS)).map(({ nombre, js }) => `${nombre}: ${Buffer.byteLength(js)}`);
    expect(pasados).toEqual([]);
    expect(Buffer.byteLength(readFileSync(join(FLUJOS, archivo), 'utf8'))).toBeLessThan(TOPE_DEL_FLUJO);
  });
});
