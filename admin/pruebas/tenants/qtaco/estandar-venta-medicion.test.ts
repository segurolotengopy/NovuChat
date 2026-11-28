/**
 * MEDICIÓN de Q'Taco contra el estándar del asistente de venta (encargo de la Principal, 28/11/2026). NO registra el flujo en `ADAPTADORES` (eso lo hace el agente del core
 * tras fusionar #1142): corre `medir` y `PUNTOS` con el adaptador propio y deja cada incumplimiento a la vista, sin taparlo. Un punto que incumple se imprime con su mensaje exacto
 * y la prueba lo EXIGE tal cual (`INCUMPLE`): si el flujo se arregla, la prueba lo dice (SOBRA) y se borra la línea, como con `EXCEPCIONES`.
 */
import { describe, expect, it } from 'vitest';
import { PUNTOS, medir, type Medicion } from '../../core/ux/estandar-venta';
import { adaptadorQtaco } from './adaptador-estandar';

/** Punto → los problemas exactos que el flujo tiene hoy (se llena tras la primera medición). */
export const INCUMPLE: Record<string, string[]> = {
  '1.1': [
    '«productos» no responde con el catálogo (ni lista, ni botón, ni viñetas)',
    '«todo» no responde con el catálogo (ni lista, ni botón, ni viñetas)',
    '«lista» no responde con el catálogo (ni lista, ni botón, ni viñetas)',
  ],
  '1.2': ['el saludo no trae el botón del catálogo', 'una pieza que no existe no remite al botón del catálogo'],
  '2.2': ['«¿qué accesorios tienen?» ni muestra todos los productos de la categoría ni remite expresamente al catálogo'],
  '2.3': ['«¿qué tienen?» no sale como lista interactiva', 'sin lista no hay toque que resolver'],
  '3.2': ['«cuánto cuesta nachos supremos»: viñeta sin precio: «• 2 × Nachos Supremos: 116 Bs»', '3.2 no se puede medir: el flujo no deja pasar texto del modelo con pedido'],
};

describe("Q'Taco frente al estándar del asistente de venta (sin registrar)", () => {
  let m: Medicion;
  it('la medición corre sobre el JSON de producción sin romperse', () => { m = medir(adaptadorQtaco); expect(m.catalogo.length).toBeGreaterThan(0); });
  for (const p of PUNTOS) {
    it(`${p.id} ${p.titulo}`, () => {
      const problemas = p.evaluar(m ?? medir(adaptadorQtaco));
      if (process.env['VER_MEDICION'] === '1') console.log(`[${p.id}] ${problemas.length ? problemas.join('\n   ') : 'cumple'}`);
      expect(problemas).toEqual(INCUMPLE[p.id] ?? []);
    });
  }
});
