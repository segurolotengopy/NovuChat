/**
 * TEXTO DE RECHAZO EN POSITIVO (Andres, 10/12/2026): cuando el cliente manda un tipo que el flujo no lee (sticker, video, contactos…) la
 * respuesta dice lo que SÍ puede mandar, sin «solo», sin «no puedo» y sin «por ahora atiendes por texto». Se prueba negando:
 *  - los dos textos fijos (Walisuma con usted, Casa Bermejo tuteado) son los elegidos y no llevan las palabras prohibidas;
 *  - el AVISO_SISTEMA de los tres normalizadores del núcleo no las lleva y ofrece SOLO lo que el flujo lee (si no lee audio ni imagen, la
 *    lista queda en «escribirte»); en venta conserva «retoma la venta donde quedó».
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '../../..');
type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const PROHIBIDO = /\bsolo\b|\bsólo\b|no puedo|no podemos|no puedes|por ahora atiend|que no (?:puedes|podemos) leer/i;

const TEXTO_WALISUMA = 'Recibimos su mensaje. Puede escribirnos, mandarnos una nota de voz, una foto o un PDF, como prefiera.';
const TEXTO_BERMEJO = 'Recibí tu mensaje. Puedes escribirme, mandarme una nota de voz, una foto o un PDF, como prefieras.';

describe('los textos fijos de rechazo', () => {
  it('Walisuma: el dato `textos.cortes` es el texto elegido (con usted) y no lleva palabras prohibidas', () => {
    const base = JSON.parse(readFileSync(join(RAIZ, 'admin/scripts/datos/walisuma/config-base.json'), 'utf8')) as J;
    expect(base.textos.cortes).toBe(TEXTO_WALISUMA);
    expect(base.textos.cortes).not.toMatch(PROHIBIDO);
  });
  it('Casa Bermejo: el dato `textos.cortes` (antes `BM_TEXTO_CORTES`, movido a `config-base.json` en E2) es el texto elegido (tuteado) y no lleva palabras prohibidas', () => {
    const base = JSON.parse(readFileSync(join(RAIZ, 'admin/scripts/datos/casa-bermejo/config-base.json'), 'utf8')) as J;
    expect(base.textos.cortes).toBe(TEXTO_BERMEJO);
    expect(base.textos.cortes).not.toMatch(PROHIBIDO);
  });
  it('los flujos armados llevan el texto nuevo y ninguno el viejo', () => {
    const walisuma = readFileSync(join(RAIZ, 'Flujos/clientes/walisuma/walisuma.json'), 'utf8');
    const bermejo = readFileSync(join(RAIZ, 'Flujos/clientes/casa-bermejo/casa-bermejo.json'), 'utf8');
    expect(walisuma).toContain('Puede escribirnos, mandarnos una nota de voz');
    expect(bermejo).toContain('Puedes escribirme, mandarme una nota de voz');
    for (const t of [walisuma, bermejo]) expect(t).not.toMatch(/por este chat solo (?:podemos|puedo) leer/);
  });
});

describe('el AVISO_SISTEMA del núcleo para un tipo que el flujo no lee', () => {
  const correr = (ruta: string, tipo: string, cfg: J = {}): string => {
    const codigo = readFileSync(join(RAIZ, ruta), 'utf8');
    const f = vm.compileFunction(codigo, ['$input', '$', '$json', '$now', '$node']) as (...a: unknown[]) => { json: J }[];
    const item = { json: { messages: [{ from: '59100000011', id: 'wamid.X', timestamp: '1', type: tipo }], contacts: [{ profile: { name: 'Ana' } }], phoneNumberId: 'p1', ...cfg } };
    const salida = f({ all: () => [item], first: () => item, item }, () => ({ all: () => [item], first: () => item, item }), item.json, new Date(), {});
    return String(salida[0]!.json.userInput);
  };
  const NUCLEOS = [
    ['core/normalizar-entrada.js', false],
    ['core/venta/normalizar-entrada.js', true],
    ['core/captacion/normalizar-entrada.js', false],
  ] as const;

  for (const [archivo, esVenta] of NUCLEOS) {
    const ruta = `Flujos/src/${archivo}`;
    for (const tipo of ['sticker', 'contacts', 'video']) {
      it(`${archivo} («${tipo}»): en positivo, ofrece escribir y lo que el flujo lee`, () => {
        const t = correr(ruta, tipo);
        expect(t).not.toMatch(PROHIBIDO);
        expect(t).toMatch(/escribirte/);
        expect(t).toMatch(/nota de voz/);
        expect(t).toMatch(/una foto/);
        expect(t).toMatch(/un PDF/);
        if (esVenta) expect(t).toMatch(/retoma la venta donde quedó/);
      });
    }
    it(`${archivo}: si el flujo no lee audio, la lista no ofrece la nota de voz`, () => {
      const t = correr(ruta, 'sticker', { leeAudio: false });
      expect(t).not.toMatch(/nota de voz/);
      expect(t).toMatch(/una foto/);
      expect(t).not.toMatch(PROHIBIDO);
    });
    it(`${archivo}: si el flujo no lee imágenes, la lista no ofrece foto ni PDF`, () => {
      const t = correr(ruta, 'sticker', { leeImagenes: false });
      expect(t).not.toMatch(/foto|PDF/);
      expect(t).toMatch(/nota de voz/);
    });
    it(`${archivo}: si el flujo no lee audio ni imágenes, la lista queda en «escribirte»`, () => {
      const t = correr(ruta, 'sticker', { leeAudio: false, leeImagenes: false });
      expect(t).not.toMatch(/nota de voz|foto|PDF|mandarte/);
      expect(t).toMatch(/escribirte/);
      expect(t).not.toMatch(PROHIBIDO);
    });
  }
});
