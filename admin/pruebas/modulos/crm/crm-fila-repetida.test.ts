/**
 * miniCRM · DOS MENSAJES SEGUIDOS NO REPITEN LA FILA (16/12/2026: dos contactos de un comercio con la fila repetida, mismo ID y mismo minuto).
 * Solo un mensaje recibe de la ingesta `conversacionNueva: true`; el que no abrió una conversación recién abierta espera antes de leer la hoja.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
// @ts-expect-error módulo de construcción en JavaScript, sin tipos
import { ESPERA_OTRA_FILA, hallazgosCrm, NODO_ESPERA } from '../../../../Flujos/src/modulos/crm/construir-crm.mjs';

type J = Record<string, any>;
const raiz = (r: string): string => fileURLToPath(new URL(`../../../../${r}`, import.meta.url));
const leer = (r: string): J => JSON.parse(readFileSync(raiz(r), 'utf8')) as J;
const FLUJOS = [
  'Flujos/clientes/casa-bermejo/casa-bermejo.json',
  'Flujos/clientes/walisuma/walisuma.json',
  'Flujos/clientes/venta-minima/venta-minima.qtaco-3727.json',
  'Flujos/clientes/agenda-minima/agenda-minima.v0.json',
];
/** Evalúa la expresión del nodo como n8n: `$` por nombre y `$json` del prospecto. `reporte` undefined = el nodo no corrió. */
const espera = (reporte: unknown, edadMs: number | null): number => {
  const cuerpo = (ESPERA_OTRA_FILA as string).replace(/^=\{\{/, '').replace(/\}\}$/, '');
  const $ = (): unknown => { if (reporte === undefined) throw new Error('no corrió'); return { first: () => ({ json: reporte }) }; };
  return new Function('$', '$json', `return (${cuerpo});`)($, { telefono: '59100000000', conversacionDesdeMs: edadMs === null ? null : Date.now() - edadMs }) as number;
};
const atencion = (nueva: boolean): J => ({ body: { atencion: { conversacionNueva: nueva } } });

describe('miniCRM · la espera que evita la fila repetida', () => {
  it('el mensaje que ABRIÓ la conversación no espera a nadie', () => expect(espera(atencion(true), 5_000)).toBe(1));
  it('el que NO la abrió espera, si se abrió hace menos de 2 minutos', () => {
    expect(espera(atencion(false), 3_000)).toBe(8);
    expect(espera({ body: JSON.stringify({ atencion: { conversacionNueva: false } }) }, 119_000)).toBe(8);
    expect(espera({ atencion: { conversacionNueva: false } }, 3_000)).toBe(8);
  });
  it('un turno normal, sin ancla o sin respuesta de la ingesta no se demora', () => {
    expect(espera(atencion(false), 121_000)).toBe(1);
    expect(espera(atencion(false), null)).toBe(1);
    expect(espera(undefined, 3_000)).toBe(1);
    expect(espera({ body: 'no es json' }, 3_000)).toBe(1);
  });

  describe.each(FLUJOS)('%s', (ruta) => {
    const f = leer(ruta);
    const hacia = (n: string): string[] => ((f['connections'][n]?.main?.[0] ?? []) as J[]).map((x) => x['node'] as string);
    it('la espera va entre el prospecto y la primera lectura, y la rama corre DESPUÉS del envío al cliente', () => {
      expect(hacia('Prospecto para la planilla')).toEqual([NODO_ESPERA]);
      expect(hacia(NODO_ESPERA)).toEqual(['Buscar teléfono en planilla']);
      const y = (n: string): number => (f['nodes'] as J[]).find((x) => x['name'] === n)!['position'][1] as number;
      const otras = hacia('Armar mensajes').filter((n) => n !== 'Prospecto para la planilla' && n !== 'Resumen del turno');
      expect(otras.length).toBeGreaterThan(0);
      for (const n of otras) expect(y(n), n).toBeLessThan(y('Prospecto para la planilla'));
    });
    it('la comprobación del módulo RECHAZA el flujo sin la espera o con otra cantidad', () => {
      const mapa = { columnas: { telefono: { letra: 'E', titulo: 'Teléfono WhatsApp' } }, equipo: {}, filaEncabezados: 3 };
      const falla = (g: J): boolean => (hallazgosCrm(g, mapa) as string[]).some((h) => h.includes(NODO_ESPERA));
      expect(falla(f)).toBe(false);
      const sin = structuredClone(f);
      sin['connections']['Prospecto para la planilla'].main[0][0].node = 'Buscar teléfono en planilla';
      expect(falla(sin)).toBe(true);
      const otra = structuredClone(f);
      (otra['nodes'] as J[]).find((x) => x['name'] === NODO_ESPERA)!['parameters'].amount = 0;
      expect(falla(otra)).toBe(true);
    });
  });
});
