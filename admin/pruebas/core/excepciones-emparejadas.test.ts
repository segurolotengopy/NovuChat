/**
 * B3a (29/11/2026, decisión de la dueña del core, opción A): CEAMI entra en las CINCO guardas como excepción EMPAREJADA con el Demo B
 * (mismo lienzo: `ceami-demo.json` se genera del JSON del Demo B). Esta prueba recorre los cinco registros y exige, en cada uno:
 *   - la excepción de CEAMI existe SOLO si existe la del Demo B (si se quita la del Demo B y queda la de CEAMI, falla);
 *   - su motivo es, textual, `MOTIVO_LIENZO_DEMO_B`;
 *   - su vencimiento es el MISMO de la fila del Demo B.
 * Contraprueba: quitando la del Demo B en cada registro (en una copia), el problema aparece y nombra el registro.
 */
import { describe, expect, it } from 'vitest';
import { MOTIVO_LIENZO_DEMO_B } from './migracion/comprobaciones';
import { CEAMI_DEMO, EXCEPCIONES, clave } from './migracion/excepciones';
import { EXCEPCIONES_DE_IDENTIDAD } from './ux/identidad';
import { EXCEPCIONES_DE_BAJA } from './ux/baja';
import { SIN_ADAPTADOR } from './ux/estandar-venta';

type Fila = { motivo?: string; vence?: string };
interface Registro { nombre: string; filas: Record<string, Fila>; ceami: string; demoB: string }

const registros = (): Registro[] => [
  { nombre: 'ux-catalogo (SIN_ADAPTADOR)', filas: { ...SIN_ADAPTADOR }, ceami: 'ceami-demo.json', demoB: 'demo-b-venta-cobro.json' },
  { nombre: 'error-workflow-por-nombre', filas: { ...EXCEPCIONES }, ceami: clave(CEAMI_DEMO, 'error-workflow-por-nombre', 'settings.errorWorkflow'), demoB: clave('demo-b-venta-cobro.json', 'error-workflow-por-nombre', 'settings.errorWorkflow') },
  { nombre: 'ux-derivacion', filas: { ...EXCEPCIONES }, ceami: clave(CEAMI_DEMO, 'ux-derivacion', 'tabla de derivación'), demoB: clave('demo-b-venta-cobro.json', 'ux-derivacion', 'tabla de derivación') },
  { nombre: 'ux-identidad', filas: { ...EXCEPCIONES_DE_IDENTIDAD } as Record<string, Fila>, ceami: 'ceami-demo/ceami-demo.json', demoB: 'demo-b/demo-b-venta-cobro.json' },
  { nombre: 'ux-baja', filas: { ...EXCEPCIONES_DE_BAJA } as Record<string, Fila>, ceami: 'ceami-demo/ceami-demo.json', demoB: 'demo-b/demo-b-venta-cobro.json' },
];

/** Lo que incumple el emparejamiento en cada registro. */
function problemasDeEmparejamiento(lista: Registro[]): string[] {
  const p: string[] = [];
  for (const r of lista) {
    const c = r.filas[r.ceami];
    const d = r.filas[r.demoB];
    if (!c) continue; // sin la de CEAMI no hay nada que emparejar
    if (!d) { p.push(`${r.nombre}: la excepción de CEAMI existe sin la del Demo B`); continue; }
    if (c.motivo !== MOTIVO_LIENZO_DEMO_B) p.push(`${r.nombre}: el motivo de CEAMI no es el textual del emparejamiento`);
    if (c.vence !== d.vence) p.push(`${r.nombre}: el vencimiento de CEAMI (${c.vence}) no es el del Demo B (${d.vence})`);
  }
  return p;
}

describe('B3a: las excepciones de CEAMI están EMPAREJADAS con las del Demo B en las cinco guardas', () => {
  it('en los cinco registros existen las dos, con el motivo textual y el mismo vencimiento', () => {
    const lista = registros();
    expect(lista).toHaveLength(5);
    for (const r of lista) {
      expect(r.filas[r.ceami], `${r.nombre}: falta la excepción de CEAMI`).toBeDefined();
      expect(r.filas[r.demoB], `${r.nombre}: falta la excepción del Demo B`).toBeDefined();
    }
    expect(problemasDeEmparejamiento(lista)).toEqual([]);
  });

  it('CONTRAPRUEBA: quitar la del Demo B y dejar la de CEAMI falla en cada registro, nombrándolo', () => {
    for (let i = 0; i < 5; i++) {
      const lista = registros();
      const r = lista[i]!;
      delete r.filas[r.demoB];
      expect(problemasDeEmparejamiento(lista), r.nombre).toEqual([`${r.nombre}: la excepción de CEAMI existe sin la del Demo B`]);
    }
  });

  it('CONTRAPRUEBA: otro motivo u otro vencimiento en la de CEAMI también fallan', () => {
    const lista = registros();
    const r = lista[3]!;
    r.filas[r.ceami] = { ...r.filas[r.ceami], motivo: 'otro motivo' };
    expect(problemasDeEmparejamiento(lista).join(' ')).toMatch(/motivo de CEAMI/);
    const lista2 = registros();
    const r2 = lista2[0]!;
    r2.filas[r2.ceami] = { ...r2.filas[r2.ceami], vence: '2099-01-01' };
    expect(problemasDeEmparejamiento(lista2).join(' ')).toMatch(/vencimiento de CEAMI/);
  });
});
