/**
 * Los nodos Code se arman sin los comentarios de sus fuentes (`Flujos/src/core/sin-agente/sin-comentarios.mjs`), encendido por dato en el manifiesto de cada flujo.
 *
 * QUÉ SE PRUEBA AQUÍ: que un `//` o un `/*` que es TEXTO no se toca y que lo quitado no cambia el programa. La comparación del árbol en todos los nodos de un flujo armado va con el flujo que lo enciende
 * (`pruebas/tenants/casa-bermejo/sin-comentarios.test.ts`): el core no importa módulos.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as acorn from 'acorn';
import { describe, expect, it } from 'vitest';
import { pegar } from '../../../Flujos/src/core/sin-agente/construir.mjs';
import { esRotulo, ROTULOS, sinComentarios } from '../../../Flujos/src/core/sin-agente/sin-comentarios.mjs';

const OPCIONES = { ecmaVersion: 'latest', allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true } as const;
/** El árbol sin posiciones: dos códigos con el mismo árbol son el mismo programa. */
const arbol = (js: string): string => JSON.stringify(acorn.parse(js, OPCIONES), (k, v: unknown) => (k === 'start' || k === 'end' ? undefined : (typeof v === 'bigint' ? `${v}n` : v)));
const comentariosDe = (js: string): string[] => {
  const salida: string[] = [];
  acorn.parse(js, { ...OPCIONES, onComment: (_b: boolean, texto: string) => { salida.push(texto); } });
  return salida;
};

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

  it('los rótulos que lee el armado se quedan en su línea; el resto de la cabecera se va', () => {
    const js = '// =====\n// DECIDIR TURNO (algo)\n// =====\n// ARMAR AVISOS: x\n/* ARMAR MENSAJES */\nreturn 1;';
    expect(sinComentarios(js)).toBe('// DECIDIR TURNO (algo)\n// ARMAR AVISOS: x\nreturn 1;');
  });

  it('la lista exportada es la que se conserva', () => {
    expect(ROTULOS.length).toBe(3);
    for (const r of ROTULOS) expect(sinComentarios(`// ${r}: x\nreturn 1;`), r).toBe(`// ${r}: x\nreturn 1;`);
  });

  it('el armado dice en qué nodo falló', () => {
    expect(() => pegar({ limpiar: sinComentarios }, [], ['const = ;'], 'flujo.json · Un nodo')).toThrow(/^flujo\.json · Un nodo: no se pudieron quitar los comentarios/);
  });

  it('lo que no se puede analizar hace fallar el armado', () => {
    expect(() => sinComentarios('const = ;')).toThrow();
  });
});

describe('quién lo enciende', () => {
  it('solo Casa Bermejo lo enciende', () => {
    const clientes = fileURLToPath(new URL('../../../Flujos/clientes', import.meta.url));
    const encendidos = readdirSync(clientes).filter((c) => {
      try { return /\bsinComentarios\s*:\s*true\b/.test(readFileSync(join(clientes, c, 'construir.mjs'), 'utf8')); } catch { return false; }
    });
    expect(encendidos).toEqual(['casa-bermejo']);
  });
});
