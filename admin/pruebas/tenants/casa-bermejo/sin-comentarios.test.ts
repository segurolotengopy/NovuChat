/**
 * Casa Bermejo · sus nodos Code se arman sin los comentarios de sus fuentes (`core/sin-agente/sin-comentarios.mjs`): el ÁRBOL SINTÁCTICO de cada nodo es el mismo con y sin el paso
 * y nada cambia fuera de `jsCode`. Las pruebas del paso en sí: `pruebas/core/sin-comentarios.test.ts`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as acorn from 'acorn';
import { describe, expect, it } from 'vitest';
import * as C from '../../../../Flujos/clientes/casa-bermejo/construir.mjs';
import { leerProyecto } from '../../../../Flujos/src/core/sin-agente/construir.mjs';
import { ROTULOS } from '../../../../Flujos/src/core/sin-agente/sin-comentarios.mjs';
import { crearArmadorDeVenta } from '../../../../Flujos/src/modulos/venta-digital/construir-venta.mjs';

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
      if (y !== x) { cambiados += 1; expect(comentariosDe(y).filter((c) => !ROTULOS.test(c)), n.name).toEqual([]); }
    });
    expect(cambiados).toBeGreaterThan(5);
  });
});
