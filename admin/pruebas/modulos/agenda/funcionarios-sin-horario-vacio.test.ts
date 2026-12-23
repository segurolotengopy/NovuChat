/**
 * La consola NO escribe `horarioTrabajo: {}` al crear ni al activar un funcionario:
 * un mapa vacío ganaba sobre el horario del negocio. Prueba de fuente, negando.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const fuente = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../../../web/src/modulos/agenda/Funcionarios.tsx'), 'utf8');

describe('Funcionarios.tsx no escribe un horario vacío', () => {
  it('el archivo no contiene `horarioTrabajo: {}`', () => {
    expect(fuente).not.toMatch(/horarioTrabajo:\s*\{\s*\}/);
  });
  it('al alternar el estado solo conserva un horario que es un mapa con días', () => {
    expect(fuente).toContain('esMapaConDias(f.horarioTrabajo)');
  });
});
