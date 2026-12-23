/**
 * HORARIO PROPIO VACÍO DE UN FUNCIONARIO: hereda el del negocio.
 * La consola escribía `horarioTrabajo: {}` al crear un funcionario y ese mapa vacío
 * ganaba sobre los horarios del negocio. Se niega: nada que no sea un mapa con días gana.
 */
import { describe, expect, it } from 'vitest';
import { resolverFuncionarios } from '../../functions/src/core/prompt/prompt.ts';

const NEGOCIO = { nombreNegocio: 'N', calendarioId: 'cal@x', horarios: { lun: '09:00-19:00' } };
const horarioDe = (datos: Record<string, unknown>): Record<string, unknown> => {
  const [f] = resolverFuncionarios([{ id: 'f1', datos: { activo: true, nombre: 'Ana', ...datos } }], NEGOCIO, new Set());
  return (f as { horarioTrabajo: Record<string, unknown> }).horarioTrabajo;
};

describe('resolverFuncionarios: un horario propio que no es un mapa con días hereda el del negocio', () => {
  it.each([['{}', {}], ['null', null], ['[]', []], ['texto', 'texto']])('%s hereda', (_n, v) => {
    expect(horarioDe({ horarioTrabajo: v }).lun).toBe('09:00-19:00');
  });
  it('ausente hereda', () => {
    expect(horarioDe({}).lun).toBe('09:00-19:00');
  });
  it('un mapa con días gana', () => {
    const h = horarioDe({ horarioTrabajo: { mar: '10:00-12:00' } });
    expect(h.mar).toBe('10:00-12:00');
    expect(h.lun).not.toBe('09:00-19:00');
  });
});
