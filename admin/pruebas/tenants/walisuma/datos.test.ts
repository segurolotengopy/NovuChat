/**
 * Etapa 2 de la migración de Walisuma (meta cerrada en `docs/arquitectura/modulos/venta-digital.md`, «2: datos del comercio»): los datos del comercio viven en
 * `admin/scripts/datos/walisuma/config-base.json`, los lee el lector común B0 y el código los toma de «Config base» al correr; ningún bloque de texto fijo queda como constante en `src/`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Flujo, J } from '../../lib/flujo';
import { leerDatosDelTenant } from '../../../../Flujos/src/core/datos/datos-del-tenant.mjs';
import { CARPETA, PRODUCCION } from './mundo';

const RAIZ_DATOS = join(CARPETA, '../../../admin/scripts/datos');
const FUENTE_MANIFIESTO = readFileSync(join(CARPETA, 'construir.mjs'), 'utf8');
const CLAVES = (/datosDelTenant: \[([^\]]*)\]/.exec(FUENTE_MANIFIESTO)?.[1] ?? '').split(',').map((c) => c.trim().replace(/^'|'$/g, '')).filter(Boolean);
const DATOS = leerDatosDelTenant({ tenant: 'walisuma', claves: CLAVES, raizDatos: RAIZ_DATOS }) as Record<string, unknown>;

const archivosDeSrc = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? archivosDeSrc(join(dir, e.name)) : [join(dir, e.name)]));
const SRC = archivosDeSrc(join(CARPETA, 'src')).map((f) => readFileSync(f, 'utf8')).join('\n');
const CONGELADO = JSON.parse(readFileSync(new URL('../../fixtures/walisuma.main-congelado-2026-11-29.json', import.meta.url), 'utf8')) as Flujo;
const CODIGO_CONGELADO = CONGELADO.nodes.map((n) => String((n.parameters as J)['jsCode'] ?? '')).join('\n');

/** Todos los textos del dato, de al menos 25 caracteres, en la forma en que se escribirían en el código (el salto de línea, como `\n`). */
function textosDe(v: unknown): string[] {
  if (typeof v === 'string') return v.length >= 25 ? [v.slice(0, 40).split('\n')[0] as string] : [];
  if (Array.isArray(v)) return v.flatMap(textosDe);
  if (v !== null && typeof v === 'object') return Object.values(v as J).flatMap(textosDe);
  return [];
}
const TEXTOS = textosDe(DATOS);

describe('Etapa 2 · los datos del comercio de Walisuma', () => {
  it('el manifiesto declara las claves y el archivo trae exactamente esas (el lector común las valida: sin teléfonos, sin marcadores, sin claves reservadas)', () => {
    expect(CLAVES).toHaveLength(9);
    expect(Object.keys(DATOS)).toEqual(CLAVES);
  });
  it('«Config base» de los dos flujos lleva cada clave, como texto JSON del dato', () => {
    for (const c of CLAVES) {
      const a = (((PRODUCCION.nodes.find((n) => n.name === 'Config base')!.parameters as J)['assignments'] as J)['assignments'] as { id: string; name: string; value: string }[]).find((x) => x.name === c);
      expect(a?.value, c).toBe(JSON.stringify(DATOS[c]));
      expect(a?.id, c).toBe(`dt-${c}`);
    }
  });
  it('control: el método de búsqueda encuentra esos textos en el código de ANTES (si no los hallara, la prueba de abajo pasaría en vacío)', () => {
    expect(TEXTOS.length).toBeGreaterThan(60);
    const hallados = TEXTOS.filter((t) => CODIGO_CONGELADO.includes(t.replace(/'/g, "\\'")) || CODIGO_CONGELADO.includes(t));
    expect(hallados.length / TEXTOS.length).toBeGreaterThan(0.95);
  });
  it('NEGADO: ningún texto movido queda en `Flujos/clientes/walisuma/src`', () => {
    const quedan = TEXTOS.filter((t) => SRC.includes(t) || SRC.includes(t.replace(/'/g, "\\'")));
    expect(quedan).toEqual([]);
  });
  it('NEGADO: `src` no define más los bloques de datos como constantes (queda solo el literal de comparación con la puerta común)', () => {
    expect(SRC).not.toMatch(/\bconst WL_(?:TEXTO_(?!USO_EXTENDIDO_COMUN\b)\w+|SALUDO_MINIMO|INTROS|MOTIVOS_AVISO|PROMPT_VOZ|PALABRAS|NO_SON_NOMBRES|PROHIBIDOS_VOZ|TEXTOS_FIJOS)\b/);
    expect(SRC).toMatch(/\bconst WL_TEXTO_USO_EXTENDIDO_COMUN\b/);
  });
  it('el código falla en voz alta sin el dato (nunca un texto vacío al cliente)', () => {
    expect(SRC).toMatch(/Falta el dato «/);
  });
});
