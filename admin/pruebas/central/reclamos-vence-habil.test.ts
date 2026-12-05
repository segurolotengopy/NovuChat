/**
 * P-07, punto 2: el vencimiento de un reclamo en 4 horas hábiles (lunes a sábado, 08:00 a 20:00, La Paz).
 * Función pura: sin emulador ni red. Calendario de referencia de diciembre de 2026:
 * martes 1, miércoles 2, jueves 3, viernes 4, sábado 5, domingo 6, lunes 7.
 */
import { describe, expect, it } from 'vitest';
import {
  DESFASE_LA_PAZ_HORAS, HORA_APERTURA, HORA_CIERRE, venceEnParaReclamo, venceHabil,
} from '../../functions/src/central/reclamos/venceHabil.ts';

const MS_HORA = 3_600_000;
/** Instante real de una hora de reloj de La Paz. */
const lp = (d: number, h: number, min = 0): number =>
  Date.UTC(2026, 11, d, h, min) - DESFASE_LA_PAZ_HORAS * MS_HORA;
/** Cómo se lee un instante en La Paz: «AAAA-MM-DD HH:MM». */
const leer = (ms: number): string =>
  new Date(ms + DESFASE_LA_PAZ_HORAS * MS_HORA).toISOString().slice(0, 16).replace('T', ' ');

describe('venceHabil: casos del plan', () => {
  it('martes 10:00 vence a las 14:00 del mismo día', () => {
    expect(leer(venceHabil(lp(1, 10)))).toBe('2026-12-01 14:00');
  });
  it('martes 18:30 vence el miércoles a las 10:30', () => {
    expect(leer(venceHabil(lp(1, 18, 30)))).toBe('2026-12-02 10:30');
  });
  it('sábado 19:00 vence el lunes a las 11:00 (el domingo no cuenta)', () => {
    expect(leer(venceHabil(lp(5, 19)))).toBe('2026-12-07 11:00');
  });
  it('domingo a cualquier hora cuenta desde el lunes 08:00 y vence a las 12:00', () => {
    for (const h of [0, 9, 15, 23]) expect(leer(venceHabil(lp(6, h)))).toBe('2026-12-07 12:00');
  });
  it('a las 03:00 cuenta desde la apertura y vence a las 12:00 del mismo día', () => {
    expect(leer(venceHabil(lp(2, 3)))).toBe('2026-12-02 12:00');
  });
  it('exactamente a las 20:00 ya no hay horas ese día: vence al día hábil siguiente a las 12:00', () => {
    expect(leer(venceHabil(lp(1, 20)))).toBe('2026-12-02 12:00');
  });
  it('un viernes a las 20:00 salta al sábado, no al domingo', () => {
    expect(leer(venceHabil(lp(4, 20)))).toBe('2026-12-05 12:00');
  });
  it('4 horas que terminan justo al cierre vencen a las 20:00 (límite inclusivo)', () => {
    expect(leer(venceHabil(lp(1, 16)))).toBe('2026-12-01 20:00');
  });
});

describe('venceHabil: cierre, plazos largos y plazo inválido', () => {
  it('martes 22:00 (ya cerrado) cuenta desde el miércoles 08:00 y vence a las 12:00', () => {
    expect(leer(venceHabil(lp(1, 22)))).toBe('2026-12-02 12:00');
  });
  it('sábado 21:00 salta el domingo y vence el lunes a las 12:00', () => {
    expect(leer(venceHabil(lp(5, 21)))).toBe('2026-12-07 12:00');
  });
  it('30 horas desde el martes 10:00 cruzan tres días sin feriados', () => {
    // Martes 10:00 a 20:00 = 10 h (quedan 20); miércoles 08:00 a 20:00 = 12 h (quedan 8); jueves 08:00 + 8 h = 16:00.
    expect(leer(venceHabil(lp(1, 10), { horasPlazo: 30 }))).toBe('2026-12-03 16:00');
  });
  it('30 horas desde el sábado 19:00 pasan por el domingo', () => {
    // Sábado 19:00 a 20:00 = 1 h (quedan 29); lunes 12 h (17); martes 12 h (5); miércoles 08:00 + 5 h = 13:00.
    expect(leer(venceHabil(lp(5, 19), { horasPlazo: 30 }))).toBe('2026-12-09 13:00');
  });
  it('horasPlazo inválido lanza: 0, negativo, NaN, infinito', () => {
    for (const h of [0, -4, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => venceHabil(lp(1, 10), { horasPlazo: h }), String(h)).toThrow();
    }
  });
});

describe('venceHabil: feriados', () => {
  it('por defecto los feriados cuentan como hábiles (decisión de Andres, 04/12/2026)', () => {
    expect(leer(venceHabil(lp(1, 10)))).toBe('2026-12-01 14:00');
  });
  it('con un feriado en la lista, ese día se salta', () => {
    expect(leer(venceHabil(lp(1, 18, 30), { feriados: ['2026-12-02'] }))).toBe('2026-12-03 10:30');
  });
  it('un feriado en sábado y el domingo se saltan juntos: vence el lunes', () => {
    expect(leer(venceHabil(lp(4, 19), { feriados: ['2026-12-05'] }))).toBe('2026-12-07 11:00');
  });
  it('si el mismo día creado es feriado, cuenta desde el siguiente hábil a las 08:00', () => {
    expect(leer(venceHabil(lp(1, 10), { feriados: ['2026-12-01'] }))).toBe('2026-12-02 12:00');
  });
  it('un feriado de otro día no altera el cálculo', () => {
    expect(leer(venceHabil(lp(1, 10), { feriados: ['2026-12-25'] }))).toBe('2026-12-01 14:00');
  });
  it('todo feriado: lanza en vez de buscar sin fin', () => {
    const todos: string[] = [];
    for (let i = 0; i < 400; i++) todos.push(new Date(Date.UTC(2026, 11, 1) + i * 86_400_000).toISOString().slice(0, 10));
    expect(() => venceHabil(lp(1, 10), { feriados: todos })).toThrow();
  });
});

describe('venceHabil: nunca fuera del horario ni antes de la creación', () => {
  it('barrido de dos semanas cada 7 minutos', () => {
    const inicio = lp(1, 0);
    for (let t = inicio; t < inicio + 14 * 24 * MS_HORA; t += 7 * 60_000) {
      const v = venceHabil(t);
      expect(v).toBeGreaterThan(t);
      const local = new Date(v + DESFASE_LA_PAZ_HORAS * MS_HORA);
      expect(local.getUTCDay()).not.toBe(0);
      const minutos = local.getUTCHours() * 60 + local.getUTCMinutes();
      expect(minutos).toBeGreaterThanOrEqual(HORA_APERTURA * 60);
      expect(minutos).toBeLessThanOrEqual(HORA_CIERRE * 60);
    }
  });
  it('rechaza una hora de creación inválida', () => {
    expect(() => venceHabil(Number.NaN)).toThrow();
    expect(() => venceHabil(Number.POSITIVE_INFINITY)).toThrow();
  });
});

describe('venceEnParaReclamo: lo que escribe el servidor al crear', () => {
  const creadoEn = (ms: number) => ({ toMillis: () => ms });
  it('calcula desde creadoEn', () => {
    expect(leer(venceEnParaReclamo({ creadoEn: creadoEn(lp(1, 10)) }, 0) ?? 0)).toBe('2026-12-01 14:00');
  });
  it('idempotente: si ya trae venceEn no devuelve nada que escribir', () => {
    expect(venceEnParaReclamo({ venceEn: { cualquiera: 1 }, creadoEn: creadoEn(lp(1, 10)) }, 0)).toBeNull();
  });
  it('sin creadoEn legible usa el reloj recibido', () => {
    expect(leer(venceEnParaReclamo({}, lp(1, 10)) ?? 0)).toBe('2026-12-01 14:00');
  });
});
