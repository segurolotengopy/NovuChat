/**
 * Etapa 2 de la migración de Walisuma (meta cerrada en `docs/arquitectura/modulos/venta-digital.md`, «2: datos del comercio»): los datos del comercio viven en
 * `admin/scripts/datos/walisuma/config-base.json`, los lee el lector común B0 y el código los toma de «Config base» al correr; ningún bloque de texto fijo queda como constante en `src/`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Flujo, J } from '../../lib/flujo';
import { leerDatosDelTenant } from '../../../../Flujos/src/core/datos/datos-del-tenant.mjs';
import vm from 'node:vm';
import { leerFuentes } from '../../core/fuente-vm';
import { configBaseDeLosDatos } from './datos-del-comercio';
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
/** Cómo se ve un texto dentro de un literal de comillas simples del código: barra invertida y comilla simple, escapadas. Solo se usa para BUSCAR. */
const comoLiteralSimple = (t: string): string => t.replace(/[\\']/g, (m) => `\\${m}`);

describe('Etapa 2 · los datos del comercio de Walisuma', () => {
  it('el manifiesto declara las claves y el archivo trae exactamente esas (el lector común las valida: sin teléfonos, sin marcadores, sin claves reservadas)', () => {
    expect(CLAVES).toHaveLength(10);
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
    const hallados = TEXTOS.filter((t) => CODIGO_CONGELADO.includes(comoLiteralSimple(t)) || CODIGO_CONGELADO.includes(t));
    expect(hallados.length / TEXTOS.length).toBeGreaterThan(0.95);
  });
  it('NEGADO: ningún texto movido queda en `Flujos/clientes/walisuma/src`', () => {
    const quedan = TEXTOS.filter((t) => SRC.includes(t) || SRC.includes(comoLiteralSimple(t)));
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

// ------------------------------------------------------------------------------------------------ un dato que falta nunca llega al cliente como «undefined»
/** Cada lectura de un dato del comercio que hace `src/`: `wlTextoFijo('x')`, `wlIntro('x')`, `wlCampo('clave', 'sub')` y `wlDato('clave').x`. */
function lecturasDe(codigo: string): { tipo: string; clave: string; sub?: string }[] {
  const salida: { tipo: string; clave: string; sub?: string }[] = [];
  for (const m of codigo.matchAll(/\bwlTextoFijo\('(\w+)'\)/g)) salida.push({ tipo: 'texto', clave: m[1] as string });
  for (const m of codigo.matchAll(/\bwlIntro\('(\w+)'\)/g)) salida.push({ tipo: 'intro', clave: m[1] as string });
  for (const m of codigo.matchAll(/\bwlCampo\('(\w+)', '(\w+)'\)/g)) salida.push({ tipo: 'campo', clave: m[1] as string, sub: m[2] as string });
  for (const m of codigo.matchAll(/\bwlDato\('(\w+)'\)\.(\w+)/g)) if (!Array.isArray(DATOS[m[1] as string])) salida.push({ tipo: 'campo', clave: m[1] as string, sub: m[2] as string });
  return salida;
}
/** Las lecturas que NO tienen su dato (o lo tienen vacío) en `datos`. */
function lecturasSinDato(lecturas: ReturnType<typeof lecturasDe>, datos: Record<string, unknown>): string[] {
  const lleno = (v: unknown): boolean => typeof v === 'string' && v.trim() !== '';
  return lecturas.filter((l) => {
    if (l.tipo === 'texto') return !lleno(((datos['textos'] ?? {}) as J)[l.clave]);
    if (l.tipo === 'intro') return !lleno(((datos['derivacionIntros'] ?? {}) as J)[l.clave]);
    return !lleno(((datos[l.clave] ?? {}) as J)[l.sub as string]);
  }).map((l) => `${l.tipo}:${l.clave}${l.sub ? '.' + l.sub : ''}`);
}
describe('Etapa 2 · un dato que falte no produce «undefined» hacia el cliente (punto 7b)', () => {
  const LECTURAS = lecturasDe(SRC);
  it('cada lectura de `src/` tiene su dato en config-base.json y no está vacío', () => {
    expect(LECTURAS.length).toBeGreaterThan(40);
    expect(new Set(LECTURAS.map((l) => l.tipo))).toEqual(new Set(['texto', 'intro', 'campo']));
    expect(lecturasSinDato(LECTURAS, DATOS)).toEqual([]);
  });
  it('NEGADO: quitar un dato, vaciarlo o dejarlo en espacios lo delata', () => {
    const copia = (): Record<string, any> => JSON.parse(JSON.stringify(DATOS)) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    const a = copia(); delete a['textos'].saludo;
    expect(lecturasSinDato(LECTURAS, a)).toContain('texto:saludo');
    const b = copia(); b['derivacionIntros'].quiere_hablar = '';
    expect(lecturasSinDato(LECTURAS, b)).toContain('intro:quiere_hablar');
    const c = copia(); c['botonDerivacion'].texto = '   ';
    expect(lecturasSinDato(LECTURAS, c)).toContain('campo:botonDerivacion.texto');
    const d = copia(); delete d['palabraSinPrecio'];
    expect(lecturasSinDato(LECTURAS, d)).toContain('campo:palabraSinPrecio.singular');
  });
  /** `wl.js` en un contexto vacío, con `cnPrimero('Config base')` que devuelve lo dado. */
  // Los datos entran por el contexto (`__CONFIG_BASE__`), nunca pegados como texto dentro del código que se evalúa.
  const cargar = (base: Record<string, string> | null): Record<string, (...a: unknown[]) => unknown> =>
    vm.runInNewContext(`function cnPrimero(n) { return n === 'Config base' ? __CONFIG_BASE__ : null; }\n${leerFuentes([join(CARPETA, 'src/lib/wl.js')])}\n({ wlDato, wlTextoFijo, wlIntro, wlCampo });`,
      Object.assign(Object.create(null) as Record<string, unknown>, { __CONFIG_BASE__: base })) as Record<string, (...a: unknown[]) => unknown>;
  it('en ejecución: con los datos, las lecturas devuelven el texto; sin «Config base» o con una clave vacía, lanzan error', () => {
    const ok = cargar(configBaseDeLosDatos());
    expect(ok['wlTextoFijo']!('saludo')).toBe((DATOS['textos'] as J)['saludo']);
    expect(ok['wlIntro']!('quiere_hablar')).toBe((DATOS['derivacionIntros'] as J)['quiere_hablar']);
    expect(ok['wlCampo']!('botonDerivacion', 'texto')).toBe((DATOS['botonDerivacion'] as J)['texto']);
    const sin = cargar(null);
    expect(() => sin['wlTextoFijo']!('saludo')).toThrow(/Falta el dato «textos»/);
    expect(() => sin['wlIntro']!('quiere_hablar')).toThrow(/Falta el dato/);
    expect(() => sin['wlCampo']!('botonDerivacion', 'texto')).toThrow(/Falta el dato/);
    const vacia = cargar({ ...configBaseDeLosDatos(), textos: '' });
    expect(() => vacia['wlTextoFijo']!('saludo')).toThrow(/Falta el dato «textos»/);
    const textos = { ...(DATOS['textos'] as J), saludo: '   ', baja: '' };
    const enBlanco = cargar({ ...configBaseDeLosDatos(), textos: JSON.stringify(textos) });
    expect(() => enBlanco['wlTextoFijo']!('saludo')).toThrow(/vacío/);
    expect(() => enBlanco['wlTextoFijo']!('baja')).toThrow(/vacío/);
    expect(() => enBlanco['wlTextoFijo']!('noExiste')).toThrow(/Falta el texto/);
    const sinIntro = cargar({ ...configBaseDeLosDatos(), derivacionIntros: JSON.stringify({ ...(DATOS['derivacionIntros'] as J), quiere_hablar: '' }) });
    expect(() => sinIntro['wlIntro']!('quiere_hablar')).toThrow(/Falta la intro/);
    const sinCampo = cargar({ ...configBaseDeLosDatos(), botonDerivacion: JSON.stringify({ texto: '' }) });
    expect(() => sinCampo['wlCampo']!('botonDerivacion', 'texto')).toThrow(/Falta «botonDerivacion\.texto»/);
    expect(() => sinCampo['wlCampo']!('botonDerivacion', 'sinNumero')).toThrow(/Falta/);
  });
});
