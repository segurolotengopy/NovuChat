/**
 * LOS RECORRIDOS DE TODOS LOS COMERCIOS. Descubre `admin/scripts/datos/<tenant>/recorridos.json` y los corre sin modelo (guion y adversario) siempre.
 * El modo real solo con `RECORRIDOS_REAL=1`: INFORMA, no bloquea (falla solo si no pudo medir). Los comandos están en `LEEME.md`.
 */
import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { claveDeAnthropic } from '../../lib/clave-anthropic';
import { llamadorDeAnthropic } from './anthropic-sincrono';
import { comerciosConRecorridos, correr, informe, leerComercio } from './corredor';

/** Un error de tecleo (600 por 6) no puede multiplicar el gasto. */
const MAX_REPETICIONES = 20;
const COMERCIOS = comerciosConRecorridos();

describe('Recorridos sin modelo', () => {
  it('hay comercios con recorridos', () => { expect(COMERCIOS).toContain('ceami-demo'); });
  it('los dos adaptadores tienen al menos un comercio', () => {
    expect(new Set(COMERCIOS.map((t) => leerComercio(t).archivo.adaptador))).toEqual(new Set(['agente-demo-b', 'venta-digital']));
  });
  for (const tenant of COMERCIOS) {
    for (const modo of ['guion', 'adversario'] as const) {
      it(`${tenant}, ${modo}: todos pasan y no hay prohibiciones duras`, () => {
        const r = correr(leerComercio(tenant), modo);
        console.log(`${tenant}, ${modo}: ${r.primeraLinea}`);
        expect(r.aprobado, informe(r)).toBe(true);
        expect(r.conocidosSinUsar, 'fallos conocidos que ya no ocurren: bórrelos de recorridos.json').toEqual([]);
        if (modo === 'adversario') expect(r.llamadas, 'ningún recorrido llega al modelo: el adversario no midió nada').toBeGreaterThan(0);
      });
    }
  }
});

describe.runIf(process.env['RECORRIDOS_REAL'] === '1')('Recorridos con el modelo real (informa, no bloquea)', () => {
  it('corre y escribe el informe', () => {
    const llamar = llamadorDeAnthropic(claveDeAnthropic());
    const partes = COMERCIOS.map((tenant) => {
      const c = leerComercio(tenant);
      const n = Number(process.env['RECORRIDOS_N'] || c.archivo.repeticiones);
      expect(n, 'RECORRIDOS_N tiene tope').toBeLessThanOrEqual(MAX_REPETICIONES);
      const r = correr(c, 'real', n, { llamar });
      console.log(`${tenant}, real: ${r.primeraLinea}`);
      return { r, texto: informe(r) };
    });
    const texto = partes.map((p) => p.texto).join('\n\n---\n\n');
    const ruta = process.env['RECORRIDOS_INFORME'];
    if (ruta) writeFileSync(ruta, texto); else console.log(texto);
    for (const { r } of partes) expect(r.tokens.salida, `${r.tenant}: la API no contestó ninguna vez`).toBeGreaterThan(0);
  }, 3_600_000);
});
