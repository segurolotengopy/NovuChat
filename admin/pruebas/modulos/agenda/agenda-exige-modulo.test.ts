/**
 * LA AGENDA EXIGE SU MÓDULO EN LA CONSOLA (suite pura, sin emulador).
 *
 * Antes, `Funcionarios.tsx` abría lecturas en tiempo real (funcionarios, catálogo, cuenta, contadores)
 * sin mirar si el negocio tenía el módulo `agenda`: la dirección `/negocio/{id}/funcionarios` se abría
 * igual. Misma guarda que Inventario (`inventario-exige-modulo.test.ts`). Es cosmético, como todo el
 * menú: el servidor es quien manda.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { capacidadesDeConsola, modulosDe } from '../../../web/src/central/lib/flujos.ts';

/** La fachada importa `core/lib/firebase` (para `useModulos`); acá no hay navegador ni claves. */
vi.mock('../../../web/src/core/lib/firebase', () => ({ db: {} }));

const aqui = dirname(fileURLToPath(import.meta.url));

describe('Consola: la capacidad de agenda sale del módulo `agenda`, y de nada más', () => {
  const TABLA: Array<[string, Record<string, unknown> | undefined, boolean]> = [
    ['con el módulo agenda', { modulos: ['agenda'] }, true],
    ['con agenda y otros', { modulos: ['productos', 'agenda'] }, true],
    ['sin agenda (productos)', { modulos: ['productos'] }, false],
    ['lista vacía', { modulos: [] }, false],
    ['sin lista', {}, false],
    ['sin ficha', undefined, false],
  ];
  it.each(TABLA)('%s', (_n, ficha, abre) => {
    expect(capacidadesDeConsola(modulosDe(ficha)).conAgenda).toBe(abre);
  });
});

describe('Funcionarios: la ruta redirige y no abre lecturas antes de saber si hay módulo (guarda de fuente)', () => {
  const src = readFileSync(join(aqui, '..', '..', '..', 'web', 'src', 'modulos', 'agenda', 'Funcionarios.tsx'), 'utf8');
  const sinComentarios = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[\s;{])\/\/.*$/gm, '$1');
  const guarda = sinComentarios.slice(
    sinComentarios.indexOf('export function Funcionarios()'),
    sinComentarios.indexOf('function AgendaDelNegocio'));

  it('la guarda existe, espera la ficha y manda al inicio sin el módulo', () => {
    expect(guarda).toContain('const modulos = useModulos(tenantId);');
    expect(guarda).toMatch(/modulos === null\) return <section>/);
    expect(guarda).toContain('capacidadesDeConsola(modulos).conAgenda');
    expect(guarda).toContain('<Navigate to="/" replace />');
  });

  it('la guarda no abre ninguna lectura', () => {
    expect(guarda).not.toContain('onSnapshot');
    expect(guarda).not.toContain('collection(');
    expect(guarda).not.toContain('doc(');
  });

  it('la pantalla de verdad solo se monta después de la guarda', () => {
    expect(guarda.indexOf('<Navigate to="/" replace />')).toBeGreaterThan(-1);
    expect(guarda.indexOf('<AgendaDelNegocio')).toBeGreaterThan(guarda.indexOf('<Navigate to="/" replace />'));
  });

  it('las lecturas viven en AgendaDelNegocio y la ruta sigue apuntando a Funcionarios', () => {
    expect(sinComentarios.slice(sinComentarios.indexOf('function AgendaDelNegocio'))).toContain('onSnapshot(');
    const app = readFileSync(join(aqui, '..', '..', '..', 'web', 'src', 'App.tsx'), 'utf8');
    expect(app).toMatch(/<Funcionarios \/>/);
  });
});
