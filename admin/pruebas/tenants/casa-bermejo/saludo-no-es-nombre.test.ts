/**
 * UN SALUDO NO ES UN NOMBRE (Casa Bermejo, 31/12/2026). El cliente escribe solo un saludo pegado («Buendia») y el modelo, simulado, lo trata como su nombre: esa frase no sale. Datos ficticios.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { ANA, crear, hablar, mTexto, modelo } from './mundo';

function sale(cliente: string, dice: string): string {
  const m = crear({ modeloDice: () => modelo(dice), telefonosDePrueba: ANA, base: { textoLibreParaTodos: 'true' } });
  return hablar(m, ANA, mTexto(cliente)).mensajes.map((x) => { const p = x.payload as J as Record<string, any>; return String(p['interactive']?.body?.text ?? p['text']?.body ?? ''); }).join('\n');
}

describe('el saludo del cliente no sale como su nombre', () => {
  it.each(['Buendia', 'buenosdias', 'buenastardes', 'Buenasnoches', 'wenas', 'ola', 'Hola buendia'])('«%s»: la frase con el nombre no sale', (cliente) => {
    const w = cliente.split(' ').pop() as string;
    const s = sale(cliente, `Ya tengo tu nombre, ${w}, y te ayudo con lo que necesites.`);
    expect(s).not.toMatch(new RegExp('(?<![\\p{L}])' + w + '(?![\\p{L}])', 'iu'));
    expect(s).not.toMatch(/nombre/i);
    expect(s).toContain('Te ayudo con lo que necesites.');
  });
  it.each([
    ['¡Mucho gusto, Buendía! ¿Qué producto buscas?', '¿Qué producto buscas?'],
    ['Gracias, Buendia. ¿Qué producto buscas?', '¿Qué producto buscas?'],
    ['Buendia, ¿qué producto buscas?', '¿Qué producto buscas?'],
    ['Anoté tu nombre: Buendia. ¿Qué producto buscas?', '¿Qué producto buscas?'],
  ])('«%s»', (dice, queda) => {
    const s = sale('Buendia', dice);
    expect(s).not.toMatch(/Buend[ií]a/);
    expect(s).toContain(queda);
  });
  it('NEGADO: «¡Buen día!» del modelo se queda, y un apellido dicho con su nombre también', () => {
    expect(sale('Buendia', 'Tenemos aire acondicionado, ¡buen día!')).toContain('buen día');
    expect(sale('Me llamo Carlos Buendia', 'Gracias, Carlos Buendia. ¿Qué producto buscas?')).toContain('Carlos Buendia');
  });
});

// La validación del nombre (lo que se guarda cuando el código lo pidió).
const raiz = resolve(__dirname, '../../../../Flujos/src/core/texto');
const nd = (new Function(readFileSync(resolve(raiz, 'nombre-y-documento.js'), 'utf8') + '\nreturn ndCrear;')() as (d: J) => Record<string, (...a: unknown[]) => string>)({
  norm: (t: string) => String(t).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(),
  linea: (t: string, max: number) => String(t).slice(0, max), sinConfirmacion: (t: string) => String(t),
  intenciones: [() => false], rotulos: [{ patron: 'ci', palabras: ['ci'] }],
} as unknown as J);
describe('un saludo nunca vale como nombre', () => {
  it.each(['Buendia', 'Buenosdias', 'Buenastardes', 'Buenasnoches', 'Wenas', 'Ola', 'Buendía'])('«%s» no es un nombre', (w) => {
    expect(nd['nombreValido']!(w, w, 1)).toBe('');
    expect(nd['nombreValido']!(w, 'Hola ' + w, 1)).toBe('');
  });
  it.each([['Juan Buendía', 'Me llamo Juan Buendía'], ['Carlos Buendia', 'Carlos Buendia'], ['Ana Ola', 'soy Ana Ola']])('«%s» sigue siendo un nombre', (n, texto) => {
    expect(nd['nombreValido']!(n, texto, 2)).toBe(n);
  });
});
