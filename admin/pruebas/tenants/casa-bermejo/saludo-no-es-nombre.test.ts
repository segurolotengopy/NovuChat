/**
 * UN SALUDO NO ES UN NOMBRE (Casa Bermejo, 31/12/2026). El cliente escribe solo un saludo pegado («Buendia») y el modelo, simulado, lo trata como su nombre: esa oración no sale. Datos ficticios.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compileFunction } from 'node:vm';
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { ANA, crear, hablar, mTexto, modelo } from './mundo';

function sale(cliente: string, dice: string): string {
  const m = crear({ modeloDice: () => modelo(dice), telefonosDePrueba: ANA, base: { textoLibreParaTodos: 'true' } });
  return hablar(m, ANA, mTexto(cliente)).mensajes.map((x) => { const p = x.payload as J as Record<string, any>; return String(p['interactive']?.body?.text ?? p['text']?.body ?? ''); }).join('\n');
}
const core = resolve(__dirname, '../../../../Flujos/src/core/texto');
const cargar = <T>(archivo: string, nombre: string): T => (compileFunction(readFileSync(resolve(core, archivo), 'utf8') + '\nreturn ' + nombre + ';') as () => T)();
const filtro = cargar<(t: string, cliente: string) => string>('saludo-repetido.js', 'stSinSaludoComoNombre');

describe('el saludo del cliente no sale como su nombre (en el flujo)', () => {
  it.each(['Buendia', 'buenosdias', 'buenastardes', 'Buenasnoches', 'wenas', 'ola', 'Hola buendia'])('«%s»: la oración que lo toma por nombre no sale', (cliente) => {
    const w = cliente.split(' ').pop() as string;
    const s = sale(cliente, `Ya tengo tu nombre, ${w}. Te ayudo con lo que necesites.`);
    expect(s).not.toMatch(new RegExp('(?<![\\p{L}])' + w + '(?![\\p{L}])', 'iu'));
    expect(s).not.toMatch(/nombre/i);
    expect(s).toContain('Te ayudo con lo que necesites.');
  });
});

describe('qué se quita y qué queda', () => {
  it.each([
    ['Ya tengo tu nombre, Buendia, y te ayudo. ¿Qué producto buscas?', '¿Qué producto buscas?'],
    ['Tenemos aire acondicionado. Ya tengo tu nombre, Buendia.', 'Tenemos aire acondicionado.'],
    ['Anoté tu nombre: Buendia.\n\n¿Qué producto buscas?', '¿Qué producto buscas?'],
    ['Perfecto, tu nombre es Buendia, ¿Qué producto buscas?', '¿Qué producto buscas?'],
    ['Perfecto, Buendia, ¿Qué producto buscas?', 'Perfecto. ¿Qué producto buscas?'],
    ['Perfecto, Buendia, ¿qué producto buscas?', 'Perfecto, ¿qué producto buscas?'],
    ['Gracias, Buendia. ¿Qué producto buscas?', 'Gracias. ¿Qué producto buscas?'],
    ['¡Mucho gusto, Buendía! ¿Qué producto buscas?', '¡Mucho gusto! ¿Qué producto buscas?'],
    ['Buendia, ¿qué producto buscas?', '¿Qué producto buscas?'],
    ['Buendia, te cuento los modelos.', 'Te cuento los modelos.'],
    // La mayúscula va SOLO en el corte: lo demás queda como estaba.
    ['Gracias, Buendia. Abrimos hasta las 6 p. m. y el iPhone está en https://ejemplo.test/a. Alias: casa.ejemplo', 'Gracias. Abrimos hasta las 6 p. m. y el iPhone está en https://ejemplo.test/a. Alias: casa.ejemplo'],
    ['Ya tengo tu nombre, Buendia. iPhone 15 disponible.', 'iPhone 15 disponible.'],
  ])('«%s»', (entra, queda) => {
    expect(filtro(entra, 'Buendia')).toBe(queda);
  });
  it.each([
    'Ya tengo tu nombre, Buendia.',                         // no queda nada: sale el original, nunca «Ya tengo tu nombre.»
    '¿Tu nombre es Buendia o prefieres otro?',              // una pregunta sobre el nombre no se toca (límite)
    'Tenemos aire acondicionado, ¡buen día!',
  ])('NEGADO: «%s» sale igual', (entra) => {
    expect(filtro(entra, 'Buendia')).toBe(entra);
  });
  it('NEGADO: si el cliente dijo algo más que el saludo, no se toca', () => {
    expect(filtro('Gracias, Carlos Buendia. ¿Qué producto buscas?', 'Me llamo Carlos Buendia')).toBe('Gracias, Carlos Buendia. ¿Qué producto buscas?');
  });
});

describe('el apellido Buendía se sigue aceptando, como en main', () => {
  const nd = cargar<(d: J) => Record<string, (...a: unknown[]) => string>>('nombre-y-documento.js', 'ndCrear')({
    norm: (t: string) => String(t).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(),
    linea: (t: string, max: number) => String(t).slice(0, max), sinConfirmacion: (t: string) => String(t),
    intenciones: [() => false], rotulos: [{ patron: 'ci', palabras: ['ci'] }],
  } as unknown as J);
  it.each(['Me llamo Buendía, CI 4412345, cel 71234567', 'Soy Buendía, CI 4412345', 'Nombre: Buendía'])('«%s»', (texto) => {
    expect(nd['nombreValido']!('Buendía', texto, 1, undefined, true)).toBe('Buendía');
  });
});
