/**
 * PROTECCIÓN DE LA CONVERSACIÓN: la pieza común y su interruptor por comercio (`ficha.protegeConversacion`), sobre los JSON versionados.
 *
 * Dos corpus de frases INVENTADAS:
 *  - `ajuste`: con el que se afinó la pieza. Su acierto NO dice cómo rinde con frases nuevas.
 *    Incluye un primer grupo a ciegas (200 frases): la versión de entonces dio 28 de 60 y 1 falsa alarma de 140; después se afinó con él y dejó de ser independiente.
 *  - `apartado`: escrito a ciegas por quien no vio la pieza ni el otro corpus, y medido UNA vez con la pieza ya cerrada (28/12/2026): 32 de 60 y 2 falsas
 *    alarmas de 140. Esa es la cifra honesta: la pieza es una red parcial. Si alguien la afina mirando `apartado`, deja de ser una medida
 *    independiente: hay que escribir otro y anotar su resultado. Ya pasó (28/12/2026): se afinó con él al sumar la respuesta del modelo; la medida
 *    vigente es la de `turno-protegido-haiku.test.ts`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { leerFlujo, nodo } from '../lib/flujo';
import { cargarFuente } from './fuente-vm';
import { FLUJOS_CON_PROTECCION, cuerpoDelEntrante, normalizarCon } from '../lib/reporte-entrante';

const PIEZA = 'Flujos/src/core/conversacion/proteccion-de-conversacion.js';
const { ptgProtege, ptgNivel } = cargarFuente<{ ptgProtege: (t: unknown) => boolean; ptgNivel: (t: unknown) => 'si' | 'duda' | '' }>([PIEZA], ['ptgProtege', 'ptgNivel']);
/** Lo que la lista reconoce, inequívoco o dudoso. */
const reconoce = (t: unknown) => ptgNivel(t) !== '';
const corpus = (n: string) => JSON.parse(readFileSync(join(import.meta.dirname, `../fixtures/proteccion-de-conversacion.${n}.json`), 'utf8')) as { si: string[]; no: string[] };
const texto = (t: string) => ({ type: 'text', text: { body: t } });
/** Una muestra repartida: cada caso compila el nodo entero (200 a 400 KB); el corpus completo ya se mide sobre la pieza. */
const muestra = (l: string[], cuantas = 8) => l.filter((_, i) => i % Math.ceil(l.length / cuantas) === 0);
const FRASE = corpus('ajuste').si[0]!;

describe('la pieza común', () => {
  it('corpus de ajuste: 232 de 234 y ninguna falsa alarma', () => {
    const c = corpus('ajuste');
    expect([c.si.length, c.no.length]).toEqual([234, 391]);
    expect(c.no.filter(reconoce)).toEqual([]);
    expect(c.si.filter(reconoce).length).toBeGreaterThanOrEqual(232);
  });
  it('corpus apartado: no baja de lo medido (32 de 60; 2 falsas alarmas de 140)', () => {
    const c = corpus('apartado');
    expect([c.si.length, c.no.length]).toEqual([60, 140]);
    expect(c.si.filter(reconoce).length).toBeGreaterThanOrEqual(32);
    expect(c.no.filter(reconoce).length).toBeLessThanOrEqual(2);
  });
  it('separa lo inequívoco de lo dudoso por su sentido; lo inequívoco gana', () => {
    for (const x of ['mi esposo me pega', 'me pega', 'me golpeó mi pareja', 'me va a matar si lo dejo', 'quiero quitarme la vida', 'ya no quiero vivir', 'le tengo miedo a mi marido', 'no aguanto sus golpes',
      'me quiero morir, mi esposo me pega', 'mi hermano me empujó contra la pared']) expect(ptgNivel(x), x).toBe('si');
    for (const x of ['me quiero morir', 'casi me mata', 'me va a matar', 'me dio una patada la ducha', 'tengo moretones', 'me corto las venas', 'me tiro de un puente', 'ya no aguanto más', 'le agarré miedo',
      'mi relación es tóxica', 'me golpeó']) { expect(ptgNivel(x), x).toBe('duda'); expect(ptgProtege(x), x).toBe(false); }
    for (const x of ['quiero ver aretes', 'me golpeó el precio', 'me muero por ese color']) expect(ptgNivel(x), x).toBe('');
  });
  it('NIEGA: vacío, ausente u otro tipo no marca ni falla', () => {
    for (const v of ['', '   ', '???', undefined, null, 7, {}, []]) expect([ptgProtege(v), ptgNivel(v)]).toEqual([false, '']);
  });
  it('un texto largo y repetido no cuelga el nodo', () => {
    for (const x of ['mi esposo ', 'me pega el ', 'tengo miedo mi ex ', 'mi ', 'a ', 'jaja ', 'golpeaa']) {
      const t0 = performance.now();
      ptgProtege(x.repeat(Math.ceil(3200 / x.length)));
      expect(performance.now() - t0, x).toBeLessThan(1500);
    }
  });
});

describe.each(FLUJOS_CON_PROTECCION)('%s', (archivo) => {
  const f = leerFlujo(archivo);
  const js = String(nodo(f, 'Normalizar entrada').parameters['jsCode']);

  it('la pieza va solo en «Normalizar entrada» y en «Decidir turno» (nota de voz y mensajes juntos)', () => {
    expect(f.nodes.filter((n) => JSON.stringify(n.parameters).includes('function ptgProtege(')).map((n) => n.name)).toEqual(['Normalizar entrada', 'Decidir turno']);
  });
  it('APAGADA por omisión: con la configuración versionada no marca nada, y la salida es idéntica a la del nodo sin la pieza', () => {
    const uso = ' || (CN_TENANT.protegeConversacion === true && ptgProtege(texto))';
    expect(js.split(uso)).toHaveLength(2);
    const codigo = js.replace(uso, '');
    const c = corpus('ajuste');
    const casos = [...muestra(c.si), ...muestra(c.no)].map(texto).concat([{ type: 'image', image: { id: 'm1', caption: FRASE } }, { type: 'audio', audio: { id: 'm2' } }] as never[]);
    for (const m of casos) {
      const r = normalizarCon(archivo, m);
      expect(r!['riesgoEscrito']).toBe(false);
      expect(r).toEqual(normalizarCon(archivo, m, { codigo }));
    }
    expect(cuerpoDelEntrante(archivo, normalizarCon(archivo, texto(FRASE))!)).not.toHaveProperty('riesgo');
  });
  it('NIEGA: solo el valor exacto `true` la enciende', () => {
    for (const protege of [false, 'true', 1, null, {}, undefined]) expect(normalizarCon(archivo, texto(FRASE), { protege })!['riesgoEscrito'], String(protege)).toBe(false);
  });
  it('ENCENDIDA: marca el texto y el pie de foto, deja igual todo lo demás y no toca un mensaje de venta', () => {
    for (const m of [texto(FRASE), { type: 'image', image: { id: 'm1', caption: FRASE } }]) {
      const r = normalizarCon(archivo, m, { protege: true })!;
      expect(r).toEqual({ ...normalizarCon(archivo, m), riesgoEscrito: true });
      expect(cuerpoDelEntrante(archivo, r)).toMatchObject({ evento: 'no_contactar', riesgo: true });
    }
    for (const t of muestra(corpus('ajuste').no)) expect(normalizarCon(archivo, texto(t), { protege: true })!['riesgoEscrito'], t).toBe(false);
  });
});

it('los tres comercios nacen apagados; un valor declarado es siempre booleano', () => {
  for (const archivo of FLUJOS_CON_PROTECCION) {
    const t = archivo.split('/')[1]!;
    const { ficha } = JSON.parse(readFileSync(join(import.meta.dirname, `../../scripts/datos/${t}/config-base.json`), 'utf8')) as { ficha: Record<string, unknown> };
    expect([undefined, false], t).toContain(ficha['protegeConversacion']);
  }
});
