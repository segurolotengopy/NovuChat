/**
 * Los nodos Code se arman sin los comentarios de sus fuentes (`Flujos/src/core/sin-agente/sin-comentarios.mjs`), encendido por dato en el manifiesto de cada flujo.
 *
 * QUÉ SE PRUEBA: que el ÁRBOL SINTÁCTICO de cada nodo es el mismo con y sin el paso, que nada fuera de `jsCode` cambia y que un `//` o un `/*` que es TEXTO no se toca.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as acorn from 'acorn';
import { describe, expect, it } from 'vitest';
import * as C from '../../../Flujos/clientes/casa-bermejo/construir.mjs';
import { leerProyecto } from '../../../Flujos/src/core/sin-agente/construir.mjs';
import { sinComentarios } from '../../../Flujos/src/core/sin-agente/sin-comentarios.mjs';
import { crearArmadorDeVenta } from '../../../Flujos/src/modulos/venta-digital/construir-venta.mjs';

const OPCIONES = { ecmaVersion: 'latest', allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true } as const;
/** El árbol sin posiciones: dos códigos con el mismo árbol son el mismo programa. */
const arbol = (js: string): string => JSON.stringify(acorn.parse(js, OPCIONES), (k, v: unknown) => (k === 'start' || k === 'end' ? undefined : (typeof v === 'bigint' ? `${v}n` : v)));
const comentariosDe = (js: string): string[] => {
  const salida: string[] = [];
  acorn.parse(js, { ...OPCIONES, onComment: (_b: boolean, texto: string) => { salida.push(texto); } });
  return salida;
};

describe('el árbol de cada nodo es el mismo con y sin comentarios', () => {
  type F = { nodes: { name: string; parameters: Record<string, unknown> }[] };
  const M = (C as unknown as { MANIFIESTO: Record<string, unknown> }).MANIFIESTO;
  const armarCon = (sin: boolean): F[] => {
    const armador = crearArmadorDeVenta({ ...M, sinComentarios: sin });
    const proyecto = leerProyecto(C.AQUI, armador.CONFIG);
    const datos = armador.cargarDatos(C.ARCHIVO_DE_DATOS);
    return proyecto.variantes.map((v: unknown) => JSON.parse(armador.armar(proyecto, datos, v)) as F);
  };
  const antes = armarCon(false);
  const despues = armarCon(true);

  it('Casa Bermejo lo tiene encendido y sus JSON versionados son los armados así', () => {
    expect(M['sinComentarios']).toBe(true);
    [C.FLUJO_PRODUCCION, C.FLUJO_PRUEBA].forEach((a, i) => expect(JSON.parse(readFileSync(join(C.AQUI, a), 'utf8')), a).toEqual(despues[i]));
  });

  it.each([0, 1])('variante %i: mismos nodos, mismo árbol, y nada cambia fuera del código', (i) => {
    const a = antes[i]!;
    const d = despues[i]!;
    const sinCodigo = (f: F) => ({ ...f, nodes: f.nodes.map((n) => ({ ...n, parameters: { ...n.parameters, jsCode: undefined } })) });
    expect(sinCodigo(d)).toEqual(sinCodigo(a));
    let cambiados = 0;
    a.nodes.forEach((n, j) => {
      const x = n.parameters['jsCode'];
      if (typeof x !== 'string') return;
      const y = d.nodes[j]!.parameters['jsCode'] as string;
      expect(arbol(y), n.name).toBe(arbol(x));
      if (y !== x) { cambiados += 1; expect(comentariosDe(y), n.name).toEqual([]); }
    });
    expect(cambiados).toBeGreaterThan(5);
  });

  it('solo Casa Bermejo lo enciende', () => {
    const clientes = fileURLToPath(new URL('../../../Flujos/clientes', import.meta.url));
    const encendidos = readdirSync(clientes).filter((c) => {
      try { return /\bsinComentarios\s*:\s*true\b/.test(readFileSync(join(clientes, c, 'construir.mjs'), 'utf8')); } catch { return false; }
    });
    expect(encendidos).toEqual(['casa-bermejo']);
  });
});

describe('lo que parece comentario y es texto no se toca', () => {
  const TEXTOS = [
    'const u = "https://ejemplo.com/a"; return u;',
    "const s = '/* no es comentario */'; return s;",
    'const t = `uno // dos\n  /* tres */\n// cuatro\n  ${1 + 1} /* cinco */`; return t;',
    'const r = /\\/\\/ x|\\/\\*[^*]*\\*\\//g; return "a//b".replace(r, "");',
    'const c = /[/*]+/; const d = 4 / 2 / 1; return [c, d];',
    'return { "//": 1, "/*": 2 };',
  ];

  it.each(TEXTOS)('%s', (js) => {
    expect(sinComentarios(js)).toBe(js);
  });

  it('quita los de verdad que están al lado, sin tocar el texto', () => {
    for (const js of TEXTOS) expect(sinComentarios(`// antes\n/* bloque\n * de dos líneas\n */\n${js} // al final\n`), js).toBe(`${js}\n`);
    expect(sinComentarios('const a = `${ /* x */ "//y" }`; // z\nreturn a;')).toBe('const a = `${   "//y" }`;\nreturn a;');
  });

  it('no junta símbolos ni cambia dónde se inserta el «;»', () => {
    for (const js of ['return typeof/* x */a;', 'let a = 1, b = 2\nreturn a +/* x */+b', 'const f = () => {\n  return /* uno\n  dos */ 5\n}', 'let a = 1\na/* x\n */++a', 'x = 1 /* a */ /* b */ // c\nreturn x', 'return 1 //\r\n']) {
      expect(arbol(sinComentarios(js)), js).toBe(arbol(js));
      expect(comentariosDe(sinComentarios(js)), js).toEqual([]);
    }
  });

  it('lo que no se puede analizar hace fallar el armado', () => {
    expect(() => sinComentarios('const = ;')).toThrow();
  });
});
