/**
 * CUATRO TEXTOS SEGUIDOS con los saltos vistos (2,2 · 5,8 · 9,4 s) y la espera de 8 s: dos respuestas y una sola presentación. Datos ficticios; cada ejecución corre con SU copia de la ficha.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { ANA, crear, hablar, mTexto, modelo } from './mundo';

const TEXTOS = ['Hola buenas noches', 'Que le queda en smart', 'De 60 o 65?', 'Marca y precio? Por favor'];
const HORAS = [0, 2_200, 8_000, 17_400];
function conversar(esperaSeg: number): string[] {
  return TEXTOS.map((texto, i) => {
    const visibles = TEXTOS.map((t, j) => ({ idMeta: 'wamid.T' + j, tipo: 'text', texto: t, ms: 1_000_000 + (HORAS[j] as number) })).filter((_, j) => (HORAS[j] as number) <= (HORAS[i] as number) + esperaSeg * 1000);
    const m = crear({
      modeloDice: () => modelo('Tenemos televisores de 60 y 65 pulgadas.'), telefonosDePrueba: ANA, base: { textoLibreParaTodos: 'true', ...(esperaSeg === 8 ? {} : { esperaRafagaSeg: esperaSeg }) },
      dobles: { 'Consultar ráfaga': () => ({ rafaga: { v: 1, fragmentos: visibles } }) },
    });
    const t = hablar(m, ANA, mTexto(texto), { wamid: 'wamid.T' + i });
    return t.mensajes.map((x) => { const p = x.payload as J as Record<string, any>; return String(p['interactive']?.body?.text ?? p['text']?.body ?? ''); }).join('\n');
  });
}
const presentaciones = (r: string[]): number => (r.join('\n').match(/asistente virtual/g) ?? []).length;

describe('los saltos reales con la espera de 8 s', () => {
  it('dos respuestas (la del grupo y la del último) y una sola presentación', () => {
    const r = conversar(8);   // 8 = el dato del flujo
    expect(r.map((x) => x !== '')).toEqual([false, false, true, true]);
    expect(presentaciones(r)).toBe(1);
  });
  it('NEGADO: con los 5 s de antes salían tres respuestas', () => {
    expect(conversar(5).filter((x) => x !== '')).toHaveLength(3);
  });
});
