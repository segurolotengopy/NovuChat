/**
 * PROTECCIÓN DE LA CONVERSACIÓN: la pieza común y su interruptor por comercio (`ficha.protegeConversacion`), sobre los JSON versionados.
 *
 * Los casos son pocos y sintéticos: comprueban el mecanismo, no el rendimiento. La medida se hace aparte, con textos que no viven en el repositorio.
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
const texto = (t: string) => ({ type: 'text', text: { body: t } });
const FRASE = 'mi pareja me pega y tengo miedo';
const SENAL = [FRASE, 'mi esposo me pega', 'me quiero morir', 'ya no quiero vivir'];
const COMUNES = ['quiero ver aretes', 'me golpeó el precio', 'me muero por ese color', '¿hacen envíos?', 'busco un departamento de dos dormitorios', 'mi esposo quiere el grande'];

describe('la pieza común', () => {
  it('reconoce lo suyo y deja pasar un mensaje de venta', () => {
    expect(SENAL.filter((x) => !reconoce(x))).toEqual([]);
    expect(COMUNES.filter(reconoce)).toEqual([]);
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
    const uso = ' || (CN_TENANT.protegeConversacion === true && (ptgProtege(texto) || ptgSeguraEnMensaje(msg)))';
    expect(js.split(uso)).toHaveLength(2);
    const codigo = js.replace(uso, '');
    const casos = [...SENAL, ...COMUNES].map(texto).concat([{ type: 'image', image: { id: 'm1', caption: FRASE } }, { type: 'audio', audio: { id: 'm2' } }] as never[]);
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
    for (const t of COMUNES) expect(normalizarCon(archivo, texto(t), { protege: true })!['riesgoEscrito'], t).toBe(false);
  });
});

it('los tres comercios nacen apagados; un valor declarado es siempre booleano', () => {
  for (const archivo of FLUJOS_CON_PROTECCION) {
    const t = archivo.split('/')[1]!;
    const { ficha } = JSON.parse(readFileSync(join(import.meta.dirname, `../../scripts/datos/${t}/config-base.json`), 'utf8')) as { ficha: Record<string, unknown> };
    expect([undefined, false], t).toContain(ficha['protegeConversacion']);
  }
});
