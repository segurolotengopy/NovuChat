/**
 * LA LISTA DE EXCEPCIONES DE LA MIGRACIÓN (etapa 0, 12/11/2026) SOLO PUEDE BAJAR.
 *
 * Esta suite vigila el mapa de `excepciones.ts` en sí: que no pase de su tope (total y por regla), que cada excepción tenga dueño, motivo y
 * vencimiento a no más de 90 días del alta, y que cada clave nombre un flujo que existe en el disco. Que cada excepción siga siendo una
 * violación (o sobre) y que cada violación tenga la suya lo comprueba cada prueba común, con `problemasDeRegla`.
 *
 * ATENCIÓN: cambiar `ALTA`, `TOPE` o un `vence` exige pasar por el agente `seguridad`.
 */
import { describe, expect, it } from 'vitest';
import { flujosDeProduccion } from '../../lib/flujos-de-cliente';
import { ALTA_FIJADA, RENOVACION_FIJADA, TANDAS_FIJADAS, TOPE_DE_RENOVADAS_FIJADO, TOPE_MAXIMO } from './tope-fijado';
import { LIMITE_DE_RENOVACION, RENOVACION, TANDAS, TANDA_DE_FLUJO, TOPE_DE_RENOVADAS, problemasDeRenovacion, renovar, renovarFlujo, tandaDeNombre, type Tanda } from './renovacion';
import { ALTA, EXCEPCIONES, REGLAS, idDeFlujo, TOPE, TOPE_POR_REGLA, excepcionesDe, partesDeClave, problemasDeForma, problemasDeRegla, type Excepcion } from './excepciones';

const e = (parcial: Partial<Excepcion> = {}): Excepcion => ({ dueno: 'por asignar (Principal)', vence: '2027-01-31', motivo: 'm', desde: ALTA, ...parcial });
const ANTES_DEL_VENCIMIENTO = new Date('2026-11-12T12:00:00Z');

describe('excepciones de la migración: la lista solo puede bajar', () => {
  it('no excede el tope total ni el de cada regla, y el desglose suma el total', () => {
    expect(Object.keys(EXCEPCIONES).length).toBeLessThanOrEqual(TOPE);
    for (const r of REGLAS) expect(excepcionesDe(r).length, r).toBeLessThanOrEqual(TOPE_POR_REGLA[r]);
    expect(Object.values(TOPE_POR_REGLA).reduce((a, b) => a + b, 0)).toBe(TOPE);
  });

  it('el tope no sube en silencio: ALTA es la fijada y TOPE no pasa del máximo fijado en tope-fijado.ts (subirlo obliga a tocar dos archivos)', () => {
    expect(ALTA).toBe(ALTA_FIJADA);
    expect(TOPE).toBeLessThanOrEqual(TOPE_MAXIMO);
    // Contraprueba: un tope subido por encima del máximo, o un alta movida, no pasaría esas dos comparaciones.
    expect(TOPE_MAXIMO + 1 <= TOPE_MAXIMO).toBe(false);
    expect('2026-11-13' === ALTA_FIJADA).toBe(false);
  });

  it('toda excepción tiene dueño, motivo, desde y vence válidos, a no más de 90 días del alta (2026-11-12 → 2027-02-10) y sin vencer', () => {
    expect(problemasDeForma(EXCEPCIONES, ALTA, ANTES_DEL_VENCIMIENTO)).toEqual([]);
    for (const x of Object.values(EXCEPCIONES)) expect(x.desde).toBe(ALTA);
  });

  it('ninguna excepción está vencida hoy (si vence sin cerrarse, o se renueva con una decisión de Andres, o es un defecto)', () => {
    expect(problemasDeForma()).toEqual([]);
  });

  it('toda clave existe en el disco: nombra un flujo de producción (esté en experimental/ o en clientes/) y una regla conocida', () => {
    const ids = new Set(flujosDeProduccion().map(idDeFlujo));
    const huerfanas = Object.keys(EXCEPCIONES).filter((k) => !ids.has(idDeFlujo(partesDeClave(k)[0])));
    expect(huerfanas).toEqual([]);
  });

  it('contraprueba: dueño vacío, motivo vacío, regla desconocida y clave mal formada fallan', () => {
    expect(problemasDeForma({ 'a.json#niega-ia#N': e({ dueno: ' ' }) }, ALTA, ANTES_DEL_VENCIMIENTO)).toEqual([expect.stringContaining('sin dueño')]);
    expect(problemasDeForma({ 'a.json#niega-ia#N': e({ motivo: '' }) }, ALTA, ANTES_DEL_VENCIMIENTO)).toEqual([expect.stringContaining('sin motivo')]);
    expect(problemasDeForma({ 'a.json#inventada#N': e() }, ALTA, ANTES_DEL_VENCIMIENTO)).toEqual([expect.stringContaining('no es una de las conocidas')]);
    expect(problemasDeForma({ 'a.json#niega-ia': e() }, ALTA, ANTES_DEL_VENCIMIENTO).join('\n')).toContain('la clave no es <json>#<regla>#<nodo>');
  });

  it('contraprueba: un vencimiento a más de 90 días, sin fecha o ya pasado falla; el borde de 90 días pasa', () => {
    expect(problemasDeForma({ 'a.json#niega-ia#N': e({ vence: '2027-02-11' }) }, ALTA, ANTES_DEL_VENCIMIENTO)).toEqual([expect.stringContaining('a más de 90 días')]);
    expect(problemasDeForma({ 'a.json#niega-ia#N': e({ vence: '2027-02-10' }) }, ALTA, ANTES_DEL_VENCIMIENTO)).toEqual([]);
    expect(problemasDeForma({ 'a.json#niega-ia#N': e({ vence: 'pronto' }) }, ALTA, ANTES_DEL_VENCIMIENTO)).toEqual([expect.stringContaining('«vence» no es una fecha')]);
    expect(problemasDeForma({ 'a.json#niega-ia#N': e({ desde: 'ayer' }) }, ALTA, ANTES_DEL_VENCIMIENTO)).toEqual([expect.stringContaining('«desde» no es una fecha')]);
    expect(problemasDeForma({ 'a.json#niega-ia#N': e() }, ALTA, new Date('2027-02-01T00:00:00Z'))).toEqual([expect.stringContaining('VENCIÓ')]);
  });

  it('contraprueba: una renovada llega hasta 90 días desde la renovación y ni uno más; y también vence', () => {
    const r = (vence: string, ahora: string) => problemasDeForma({ 'a.json#niega-ia#N': e({ vence, renovada: 'demo-a' }) }, ALTA, new Date(ahora));
    expect(r(LIMITE_DE_RENOVACION, '2026-12-28T12:00:00Z')).toEqual([]);
    expect(r('2027-03-29', '2026-12-28T12:00:00Z')).toEqual([expect.stringContaining('a más de 90 días de la renovación')]);
    expect(r(LIMITE_DE_RENOVACION, '2027-03-28T00:00:01Z')).toEqual([expect.stringContaining('VENCIÓ')]);
  });

  it('contraprueba: el tope se excedería con una excepción más (el mapa real está exactamente en su tope hoy)', () => {
    expect(Object.keys(EXCEPCIONES).length + 1).toBeGreaterThan(TOPE);
    expect(Object.keys(EXCEPCIONES).length).toBe(TOPE);
    for (const r of REGLAS) expect(excepcionesDe(r).length, r).toBe(TOPE_POR_REGLA[r]);
  });

  it('contraprueba: una clave de un flujo que no existe no aparece entre los flujos de producción', () => {
    const ids = new Set(flujosDeProduccion().map(idDeFlujo));
    expect(ids.has(idDeFlujo('experimental/no-existe/no-existe.json'))).toBe(false);
  });

  it('la identidad de un flujo no depende de la carpeta: experimental/ y clientes/ son el mismo flujo', () => {
    expect(idDeFlujo('experimental/x/x.json')).toBe(idDeFlujo('clientes/x/x.json'));
    expect(idDeFlujo('demo-a-agendamiento.json')).toBe('demo-a-agendamiento.json');
  });
});

describe('la identidad por archivo sobrevive a una mudanza que cambia el nombre de la carpeta', () => {
  it('experimental/chat-novuchat/x.json y clientes/novuchat/x.json son el mismo flujo; dos JSON distintos nunca', () => {
    expect(idDeFlujo('experimental/chat-novuchat/chat-novuchat.novuchat.json')).toBe(idDeFlujo('clientes/novuchat/chat-novuchat.novuchat.json'));
    expect(idDeFlujo('experimental/a/a.json')).not.toBe(idDeFlujo('experimental/a/b.json'));
  });
  it('los JSON de producción tienen nombre único (la identidad por archivo no colisiona)', () => {
    const ids = flujosDeProduccion().map(idDeFlujo);
    expect(new Set(ids).size).toBe(ids.length);
  });
  it('contraprueba: dos flujos con el mismo JSON en carpetas distintas son «identidad ambigua»', () => {
    const hoy = new Map([['experimental/a/f.json', ['Carga de entrada']], ['clientes/b/f.json', ['Carga de entrada']]]);
    expect(problemasDeRegla('nucleo-comun', hoy, {}).some((x) => /identidad ambigua/.test(x))).toBe(true);
    expect(new Set(['experimental/a/f.json', 'clientes/b/f.json'].map(idDeFlujo)).size).toBe(1);
  });
  it('una excepción de la clave vieja cubre al flujo mudado y NO a otro', () => {
    const ex = { 'experimental/chat-novuchat/chat-novuchat.novuchat.json#nucleo-comun#Carga de entrada': { dueno: 'd', motivo: 'm', desde: ALTA, vence: ALTA } as unknown as Excepcion };
    expect(problemasDeRegla('nucleo-comun', new Map([['clientes/novuchat/chat-novuchat.novuchat.json', ['Carga de entrada']]]), ex)).toEqual([]);
    expect(problemasDeRegla('nucleo-comun', new Map([['clientes/novuchat/chat-novuchat.novuchat.json', ['Carga de entrada', 'Puerta del turno']]]), ex)).toHaveLength(1);
    expect(problemasDeRegla('nucleo-comun', new Map([['clientes/otro/otro.json', ['Carga de entrada']]]), ex)).toHaveLength(2);
  });
});

describe('la renovación única (`renovacion.ts`): una vez, escalonada y con tope', () => {
  it('RENOVACION es la fijada en tope-fijado.ts y su límite son 90 días exactos', () => {
    expect(RENOVACION).toBe(RENOVACION_FIJADA);
    expect(Date.parse(LIMITE_DE_RENOVACION) - Date.parse(RENOVACION)).toBe(90 * 86_400_000);
  });
  it('las fechas de las tandas y los topes de renovadas son los fijados en tope-fijado.ts (84 en total)', () => {
    expect(Object.fromEntries(Object.entries(TANDAS).map(([n, t]) => [n, t.vence]))).toEqual(TANDAS_FIJADAS);
    expect(TOPE_DE_RENOVADAS).toEqual(TOPE_DE_RENOVADAS_FIJADO);
    expect(Object.values(TOPE_DE_RENOVADAS_FIJADO).reduce((a, b) => a + b, 0)).toBe(84);
  });
  it('cada tanda vence otro día, dentro del límite y después del 31/01/2027, y dice por qué', () => {
    const fechas = Object.values(TANDAS).map((t) => t.vence);
    expect(new Set(fechas).size).toBe(fechas.length);
    for (const [n, t] of Object.entries(TANDAS)) {
      expect(new Date(`${t.vence}T00:00:00Z`).toISOString().slice(0, 10), n).toBe(t.vence);
      expect(t.vence > '2027-01-31' && t.vence <= LIMITE_DE_RENOVACION, n).toBe(true);
      expect(t.motivo.length, n).toBeGreaterThan(40);
    }
  });
  it('las del mapa de la migración llevan la fecha de su tanda y no pasan de su tope; todo flujo con tanda existe', () => {
    expect(problemasDeRenovacion(EXCEPCIONES, TOPE_DE_RENOVADAS.migracion)).toEqual([]);
    const ids = new Set(flujosDeProduccion().map(idDeFlujo));
    expect(Object.keys(TANDA_DE_FLUJO).filter((j) => !ids.has(j))).toEqual([]);
  });
  it('contraprueba: tanda desconocida, fecha distinta de la de su tanda y una de más fallan; un flujo sin tanda no se puede renovar', () => {
    expect(problemasDeRenovacion({ 'demo-a-agendamiento.json': { vence: '2027-03-02', renovada: 'inventada' as Tanda } }, 1)).toEqual([expect.stringContaining('no existe')]);
    expect(problemasDeRenovacion({ 'demo-a-agendamiento.json': { vence: '2027-03-20', renovada: 'demo-a' } }, 1)).toEqual([expect.stringContaining('su tanda «demo-a» vence 2027-03-02')]);
    expect(problemasDeRenovacion({ 'demo-a-agendamiento.json#x': renovar('demo-a'), 'demo-a-agendamiento.json#y': renovar('demo-a') }, 1)).toEqual([expect.stringContaining('el tope solo baja')]);
    expect(problemasDeRenovacion({ a: { vence: '2099-01-01' } }, 0)).toEqual([]);
    // La fecha es la de una tanda de verdad, pero no la que le toca a ese flujo; y un flujo o un nombre desconocido no se renueva con ninguna.
    expect(problemasDeRenovacion({ 'clientes/demo-a/demo-a-agendamiento.json|2.2': renovar('utilidades-de-nodo') }, 1)).toEqual([expect.stringContaining('le toca demo-a')]);
    expect(problemasDeRenovacion({ 'nuevo.json#x': renovar('demo-a') }, 1)).toEqual([expect.stringContaining('le toca ninguna')]);
    expect(problemasDeRenovacion({ avAlgo: renovar('venta-digital-datos') }, 1, tandaDeNombre)).toEqual([expect.stringContaining('le toca venta-digital-avisos')]);
    expect(problemasDeRenovacion({ otroNombre: renovar('venta-digital-datos') }, 1, tandaDeNombre)).toEqual([expect.stringContaining('le toca ninguna')]);
    expect(() => renovarFlujo('clientes/x/nuevo.json')).toThrow(/no tiene tanda/);
    expect(renovarFlujo('clientes/demo-a/demo-a-agendamiento.json')).toEqual(renovar('demo-a'));
  });
});
