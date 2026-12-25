/**
 * MEDICIÓN de Q'Taco contra el estándar del asistente de venta (encargo de la Principal, 28/11/2026). Sus dos flujos están registrados en `ADAPTADORES` desde el 25/12/2026
 * y `ux-catalogo.test.ts` los mide con excepciones por punto; esta suite es más estricta: corre `medir` y `PUNTOS` y deja cada incumplimiento a la vista, sin taparlo. Un punto que incumple se imprime con su mensaje exacto
 * y la prueba lo EXIGE tal cual (`INCUMPLE`): si el flujo se arregla, la prueba lo dice (SOBRA) y se borra la línea, como con `EXCEPCIONES`.
 */
import { describe, expect, it } from 'vitest';
import { ADAPTADORES, PUNTOS, medir, type Medicion } from '../../core/ux/estandar-venta';
import { adaptadorQtaco, adaptadorQtaco3727 } from './adaptador-estandar';

/**
 * Punto → los problemas exactos que el flujo TODAVÍA tiene (28/11/2026, tras las funcionalidades F1 a F4 y F6 de `claude/qtaco-estandar-aux4`). Antes del arreglo también fallaban 1.1 («productos», «todo», «lista»), 1.2 (el saludo y la pieza
 * inexistente sin botón) y 2.3 («¿qué tienen?» sin lista ni toque); hoy cumplen. Lo que queda NO es del flujo sino de la medición, y se deja a la vista (no se tapa):
 *   - 2.2: el punto está atado a los productos de otro comercio («Bufanda de vicuña», «Billetera de cuero») y a la palabra «catálogo»; Q'Taco no vende accesorios y su término es «carta» (decisión de Andres, 28/11/2026).
 *     La respuesta real de Q'Taco a una categoría pedida («¿qué bebidas tienen?») está probada en `venta-minima-estandar.test.ts`.
 *   - 3.2: `problemasDeVinetas` corta el nombre en el primer «(»: «Tacos de Birria (orden de 3)» no coincide con el catálogo; y no entiende la línea de resumen «• 2 × Nachos Supremos: Bs 116» (cantidad por subtotal);
 *     Q'Taco no tiene un modelo de texto libre, así que el texto del modelo con pedido no puede pasar (por diseño).
 */
export const INCUMPLE: Record<string, string[]> = {
  '2.2': ['«¿qué accesorios tienen?» ni muestra todos los productos de la categoría ni remite expresamente al catálogo'],
  '3.2': [
    '«¿qué bebidas y qué birria tienen?»: viñeta con un producto que no está en el catálogo vigente: «• Tacos de Birria (orden de 3) — Bs 55»',
    '«¿qué bebidas y qué birria tienen?»: viñeta con un producto que no está en el catálogo vigente: «• Taco de Birria (unidad) — Bs 21»',
    '«cuánto cuesta nachos supremos»: viñeta con un producto que no está en el catálogo vigente: «• 2 × Nachos Supremos: Bs 116»',
    '3.2 no se puede medir: el flujo no deja pasar texto del modelo con pedido',
  ],
};

describe.each([['venta-minima.qtaco.json', adaptadorQtaco], ['venta-minima.qtaco-3727.json', adaptadorQtaco3727]] as const)("Q'Taco frente al estándar del asistente de venta: %s", (nombre, adaptador) => {
  let m: Medicion;
  it('está registrado en ADAPTADORES con este mismo adaptador', () => { expect(ADAPTADORES[nombre]).toBe(adaptador); });
  it('la medición corre sobre el JSON de producción sin romperse', () => { m = medir(adaptador); expect(m.catalogo.length).toBeGreaterThan(0); });
  for (const p of PUNTOS) {
    it(`${p.id} ${p.titulo}`, () => {
      const problemas = p.evaluar(m ?? medir(adaptador));
      if (process.env['VER_MEDICION'] === '1') console.log(`[${p.id}] ${problemas.length ? problemas.join('\n   ') : 'cumple'}`);
      expect(problemas).toEqual(INCUMPLE[p.id] ?? []);
    });
  }
});
