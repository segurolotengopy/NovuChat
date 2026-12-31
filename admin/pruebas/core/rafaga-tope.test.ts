/** La espera de la ráfaga puede llegar a 8 s SOLO en el flujo que lo pide (`topeSeg`); sin la opción los nodos salen como antes. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { codigoDeLaRafaga, hallazgosDeLaRafaga } from '../../../Flujos/src/core/rafaga/rafaga.mjs';

const archivo = (r: string): string => readFileSync(resolve(__dirname, '../../../Flujos', r), 'utf8');
type Nodo = { name: string; parameters: { jsCode?: string; amount?: string } };
const nodo = (r: string, n: string): Nodo => (JSON.parse(archivo(r)) as { nodes: Nodo[] }).nodes.find((x) => x.name === n) as Nodo;

describe('tope de la espera de la ráfaga', () => {
  it('sin la opción el código es el del archivo común; con 8 solo cambia el número', () => {
    expect(codigoDeLaRafaga()).toBe(archivo('src/core/rafaga/agrupar-rafaga.js'));
    expect(codigoDeLaRafaga('Config base', {}, '', 8)).toBe(codigoDeLaRafaga().replace('Math.min(5, Math.max(1, segundos))', 'Math.min(8, Math.max(1, segundos))'));
  });
  it.each([4, 9, 30, 7.5, '8'])('NEGADO: topeSeg %s', (t) => {
    expect(() => codigoDeLaRafaga('Config base', {}, '', t as number)).toThrow(/topeSeg/);
  });
  it('Casa Bermejo espera 8 s y junta textos separados por 7,5 s o menos', () => {
    const esperar = nodo('clientes/casa-bermejo/casa-bermejo.json', 'Esperar ráfaga');
    expect(esperar.parameters.amount).toContain('Math.min(8, Math.max(1, s))');
    expect(nodo('clientes/casa-bermejo/casa-bermejo.json', 'Agrupar ráfaga').parameters.jsCode).toContain('Math.min(8, Math.max(1, segundos))');
    expect(hallazgosDeLaRafaga(JSON.parse(archivo('clientes/casa-bermejo/casa-bermejo.json')), { exigir: true, campos: { texto: 'texto' }, fuente: 'Normalizar entrada', consumidor: 'Decidir turno' })).toEqual([]);
  });
  it.each(['clientes/walisuma/walisuma.json', 'clientes/demo-a/demo-a-agendamiento.json', 'clientes/demo-b/demo-b-venta-cobro.json', 'clientes/shady-curi/shady-curi.json'])('NEGADO: %s sigue acotado a 5 s', (r) => {
    expect(nodo(r, 'Esperar ráfaga').parameters.amount).toContain('Math.min(5, Math.max(1, s))');
  });
});
