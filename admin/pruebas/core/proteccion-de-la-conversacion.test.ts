/**
 * LA PROTECCIÓN DE LA CONVERSACIÓN VIAJA AL SERVIDOR (28/12/2026), sobre los JSON versionados.
 *
 * «Reportar mensaje (entrante)» manda `riesgo: true` junto a `evento: 'no_contactar'` cuando «Normalizar entrada» lo marcó (`riesgoEscrito`), y solo
 * entonces: pedir no ser contactado lleva el evento a secas. La ingesta exige las dos cosas a la vez; su prueba, con estos mismos cuerpos, es
 * `ingesta-riesgo.test.ts`. 0 nodos y 0 mensajes: es un campo del mismo reporte.
 */
import { describe, expect, it } from 'vitest';
import { flujosDeProduccion } from '../lib/flujos-de-cliente';
import { leerFlujo } from '../lib/flujo';
import { FLUJOS_CON_PROTECCION, cuerpoDelEntrante, expresionDelEntrante } from '../lib/reporte-entrante';

describe.each(FLUJOS_CON_PROTECCION)('%s', (archivo) => {
  it('con la marca: `no_contactar` y `riesgo: true`', () => {
    expect(cuerpoDelEntrante(archivo, { riesgoEscrito: true })).toMatchObject({ evento: 'no_contactar', riesgo: true });
  });
  it.each(['no me escribas más', 'dame de baja', 'stop'])('NIEGA: «%s» sin la marca lleva `no_contactar` y NO `riesgo`', (texto) => {
    const c = cuerpoDelEntrante(archivo, { texto, textoReporte: texto, riesgoEscrito: false });
    expect(c['evento']).toBe('no_contactar');
    expect(c).not.toHaveProperty('riesgo');
  });
  it('NIEGA: un mensaje normal, o una marca que no es exactamente `true`, no lleva ni evento ni `riesgo`', () => {
    for (const riesgoEscrito of [false, undefined, null, 'true', 1, {}]) {
      const c = cuerpoDelEntrante(archivo, { riesgoEscrito });
      expect(c, String(riesgoEscrito)).not.toHaveProperty('evento');
      expect(c, String(riesgoEscrito)).not.toHaveProperty('riesgo');
    }
  });
});

describe('invariante: todo flujo que lee la marca la manda al servidor', () => {
  const leen = flujosDeProduccion().filter((a) => {
    const f = leerFlujo(a);
    return f.nodes.some((n) => n.name === 'Reportar mensaje (entrante)') && expresionDelEntrante(f).includes('riesgoEscrito');
  });
  it('la lista de arriba cubre a todos los de producción', () => {
    expect(leen.length).toBeGreaterThan(0);
    expect(leen.filter((a) => !FLUJOS_CON_PROTECCION.includes(a))).toEqual([]);
  });
});
