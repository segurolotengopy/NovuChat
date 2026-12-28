/** CRM externo: secuencias al azar con semilla fija. `CRM_SECUENCIAS=<n>` corre más por modo, con un resumen. */
import { describe, expect, it } from 'vitest';

for (const nivel of ['debug', 'info', 'log', 'warn', 'error'] as const) console[nivel] = () => {};
const { MODOS, correrSecuencia } = await import('./secuencia-al-azar.ts');

const POR_MODO = Number(process.env['CRM_SECUENCIAS'] ?? 200);

describe('secuencias al azar', () => {
  // Semillas que encontraron un defecto en una versión anterior de la regla.
  it.each([18, 1046, 1166, 4680, 15806])('semilla %i con muertes del proceso', async (semilla) => {
    expect((await correrSecuencia(semilla, 'muertes')).fallas).toEqual([]);
  });
  it.each(MODOS)('con pases a una persona, modo %s', async (modo) => {
    const fallidas: Array<[number, string]> = [];
    for (let semilla = 1; semilla <= POR_MODO; semilla++) {
      const r = await correrSecuencia(semilla, modo, true);
      if (r.fallas.length) fallidas.push([semilla, r.fallas[0]!]);
    }
    expect(fallidas).toEqual([]);
  }, 3_600_000);
  it.each(MODOS)('modo %s', async (modo) => {
    const fallidas: Array<[number, string]> = [];
    let comprobaciones = 0;
    let peticiones = 0;
    let falsos = 0;
    let muertes = 0;
    for (let semilla = 1; semilla <= POR_MODO; semilla++) {
      const r = await correrSecuencia(semilla, modo);
      comprobaciones += r.comprobaciones;
      peticiones += r.peticiones;
      falsos += r.falsos;
      muertes += r.muertes;
      if (r.fallas.length) fallidas.push([semilla, r.fallas[0]!]);
    }
    if (process.env['CRM_SECUENCIAS']) {
      process.stdout.write(`RESUMEN ${modo}: secuencias=${POR_MODO} fallidas=${fallidas.length} comprobaciones=${comprobaciones} peticiones=${peticiones} false=${falsos} muertes=${muertes} primeras=${JSON.stringify(fallidas.slice(0, 5))}\n`);
    }
    expect(fallidas).toEqual([]);
    expect(comprobaciones).toBeGreaterThan(POR_MODO / 2);
    expect(falsos).toBeGreaterThan(0);
  }, 3_600_000);
});
