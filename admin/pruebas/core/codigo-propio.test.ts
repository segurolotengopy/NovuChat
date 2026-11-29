/**
 * TODO CLIENTE USA LA NUEVA ARQUITECTURA (Andres, 29/11/2026; regla en `CLAUDE.md`, «La regla de zonas»).
 *
 * El asistente de un cliente se arma con los módulos y piezas comunes de `Flujos/src/` más los DATOS de su tenant.
 * Código propio de un cliente es una EXCEPCIÓN: se le pide a Andres con un botón que dice literalmente
 * «NO VOY A USAR LA NUEVA ARQUITECTURA» y se anota en el presupuesto `docs/arquitectura/codigo-propio.json`
 * (fuera de `Flujos/`: las pruebas que recorren los JSON de `Flujos/` toman cada uno por un flujo de n8n).
 * Origen: el reclamo del 29/11/2026 (Walisuma y Casa Bermejo se hicieron desde cero, con miles de líneas propias).
 *
 * Esta barrera es PURA (lee el disco; sin emulador ni red) y falla si:
 *  (a) una carpeta `Flujos/clientes/<tenant>/src` con código no tiene entrada en el presupuesto;
 *  (b) las líneas de código propio de un cliente superan su `lineasMax`;
 *  (c) una entrada no tiene `motivo` o `autorizadoPor`, o su `lineasMax` no es un entero de 0 en adelante;
 *  (d) una entrada no lleva `declaracion` con la frase fija exacta «NO USA LA NUEVA ARQUITECTURA».
 * Si las líneas BAJAN, pasa y avisa que se puede bajar el presupuesto (el tope nunca se sube sin el botón de Andres).
 *
 * DEFINICIÓN de «línea de código propio»: toda línea (también las vacías y los comentarios) de los archivos
 * `.js`, `.mjs` y `.ts` que están bajo `Flujos/clientes/<tenant>/src/`, a cualquier profundidad. No cuentan los
 * `.json` (generados), los `.md` ni nada fuera de `src/`. Una línea es lo que cuenta `git grep -c ""`: los saltos
 * de línea del archivo, más uno si el último renglón no termina en salto. Es simple a propósito: no distingue una
 * copia de core de una pieza propia, porque lo que se quiere frenar es que la carpeta del cliente crezca.
 *
 * Cada regla trae su contraprueba, con directorios temporales o con las funciones puras.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CARPETA_FLUJOS_DEL_REPO } from '../lib/flujos-de-cliente';

const CLIENTES = join(CARPETA_FLUJOS_DEL_REPO, 'clientes');
const PRESUPUESTO = join(CARPETA_FLUJOS_DEL_REPO, '../docs/arquitectura/codigo-propio.json');
const DECLARACION = 'NO USA LA NUEVA ARQUITECTURA';
const QUE_HACER =
  'Todo cliente usa la nueva arquitectura (CLAUDE.md): suba la pieza a `Flujos/src/` o pida a Andres la excepción por botón, ' +
  'con la frase literal «NO VOY A USAR LA NUEVA ARQUITECTURA» (nunca «flujo nuevo», «flujo propio», «piezas propias», «adaptación» ni «ajuste del flujo»), ' +
  'y anótela en docs/arquitectura/codigo-propio.json.';

type Entrada = { lineasMax?: unknown; declaracion?: unknown; motivo?: unknown; autorizadoPor?: unknown };
type Presupuesto = Record<string, Entrada>;

/** Líneas de un texto, como `git grep -c ""`. */
function lineasDe(texto: string): number {
  if (texto === '') return 0;
  const saltos = texto.split('\n').length - 1;
  return texto.endsWith('\n') ? saltos : saltos + 1;
}

/** Líneas de código propio de una carpeta `src/` (0 si no existe). */
function lineasDeSrc(dir: string): number {
  let entradas;
  try { entradas = readdirSync(dir, { withFileTypes: true }); } catch { return 0; }
  let total = 0;
  for (const e of entradas) {
    const ruta = join(dir, e.name);
    if (e.isDirectory()) total += lineasDeSrc(ruta);
    else if (e.isFile() && /\.(js|mjs|ts)$/.test(e.name)) total += lineasDe(readFileSync(ruta, 'utf8'));
  }
  return total;
}

/** Líneas de código propio por cliente: solo las carpetas de `clientes/` cuyo `src/` tiene código. */
function codigoPropio(carpetaClientes: string): Record<string, number> {
  const salida: Record<string, number> = {};
  for (const e of readdirSync(carpetaClientes, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name.startsWith('.')) continue;
    const n = lineasDeSrc(join(carpetaClientes, e.name, 'src'));
    if (n > 0) salida[e.name] = n;
  }
  return salida;
}

const texto = (v: unknown): boolean => typeof v === 'string' && v.trim() !== '';

/** Los incumplimientos de la barrera: lista vacía = en regla. */
function problemas(medido: Record<string, number>, presupuesto: Presupuesto): string[] {
  const salida: string[] = [];
  for (const [tenant, e] of Object.entries(presupuesto).sort(([a], [b]) => a.localeCompare(b))) {
    if (e?.declaracion !== DECLARACION) salida.push(`${tenant}: la entrada no lleva "declaracion": "${DECLARACION}" (frase fija, exacta).`);
    if (!texto(e?.motivo)) salida.push(`${tenant}: la entrada no tiene "motivo".`);
    if (!texto(e?.autorizadoPor)) salida.push(`${tenant}: la entrada no tiene "autorizadoPor".`);
    if (!Number.isInteger(e?.lineasMax) || (e.lineasMax as number) < 0) salida.push(`${tenant}: "lineasMax" no es un entero de 0 en adelante.`);
  }
  for (const [tenant, lineas] of Object.entries(medido).sort(([a], [b]) => a.localeCompare(b))) {
    const e = presupuesto[tenant];
    if (!e) { salida.push(`${tenant}: tiene ${lineas} líneas de código propio en Flujos/clientes/${tenant}/src y no tiene entrada en codigo-propio.json.`); continue; }
    if (Number.isInteger(e.lineasMax) && lineas > (e.lineasMax as number)) {
      salida.push(`${tenant}: ${lineas} líneas de código propio superan su tope de ${e.lineasMax as number} (+${lineas - (e.lineasMax as number)}).`);
    }
  }
  return salida.length ? [...salida, QUE_HACER] : salida;
}

/** Lo que se puede achicar: clientes que bajaron de su tope, y entradas de clientes que ya no tienen código propio. */
function avisos(medido: Record<string, number>, presupuesto: Presupuesto): string[] {
  return Object.entries(presupuesto)
    .filter(([tenant, e]) => Number.isInteger(e?.lineasMax) && (medido[tenant] ?? 0) < (e.lineasMax as number))
    .map(([tenant, e]) => {
      const lineas = medido[tenant] ?? 0;
      return lineas === 0
        ? `${tenant}: ya no tiene código propio; se puede quitar su entrada de codigo-propio.json.`
        : `${tenant}: bajó a ${lineas} líneas; se puede bajar su "lineasMax" de ${e.lineasMax as number} a ${lineas} en codigo-propio.json.`;
    })
    .sort();
}

const leerPresupuesto = (): Presupuesto => JSON.parse(readFileSync(PRESUPUESTO, 'utf8')) as Presupuesto;
const VALIDA: Entrada = { lineasMax: 10, declaracion: DECLARACION, motivo: 'm', autorizadoPor: 'Andres (botón, 2026-11-29)' };

describe('código propio de cliente: el repositorio está dentro de su presupuesto', () => {
  it('toda carpeta de cliente con código tiene su entrada, completa, y no supera su tope', () => {
    const medido = codigoPropio(CLIENTES);
    const presupuesto = leerPresupuesto();
    const bajar = avisos(medido, presupuesto);
    if (bajar.length) console.warn(`codigo-propio: se puede bajar el presupuesto.\n  ${bajar.join('\n  ')}`);
    expect(problemas(medido, presupuesto), problemas(medido, presupuesto).join('\n')).toEqual([]);
  });

  it('la medición no está vacía (la barrera mira la carpeta real)', () => {
    expect(Object.keys(codigoPropio(CLIENTES)).length).toBeGreaterThan(0);
  });
});

describe('código propio de cliente: contrapruebas de la barrera', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'codigo-propio-'));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));
  const escribir = (rel: string, contenido: string): void => {
    mkdirSync(join(tmp, rel, '..'), { recursive: true });
    writeFileSync(join(tmp, rel), contenido);
  };
  escribir('nuevo/src/nodos/decidir-turno.js', 'a\nb\nc\n');
  escribir('nuevo/src/lib/x.mjs', 'a\nb');
  escribir('nuevo/src/lib/tipos.ts', 'a\n');
  escribir('nuevo/src/generado.json', '{\n"a": 1\n}\n');
  escribir('nuevo/PROPIO.md', 'uno\ndos\n');
  escribir('nuevo/fuera.js', 'no cuenta\n');
  escribir('solo-datos/flujo.json', '{}\n');
  escribir('solo-datos/src/datos.json', '{}\n');

  it('la definición: cuentan .js, .mjs y .ts bajo src/; no los .json, los .md ni lo de fuera de src/', () => {
    expect(codigoPropio(tmp)).toEqual({ nuevo: 6 });
    expect(lineasDe('')).toBe(0);
    expect(lineasDe('a')).toBe(1);
    expect(lineasDe('a\n')).toBe(1);
    expect(lineasDe('a\n\nb')).toBe(3);
  });

  it('(a) un cliente nuevo con código propio y sin entrada FALLA, y el mensaje dice qué hacer', () => {
    const p = problemas(codigoPropio(tmp), {});
    expect(p[0]).toContain('nuevo: tiene 6 líneas');
    expect(p[0]).toContain('no tiene entrada');
    expect(p[p.length - 1]).toContain('Todo cliente usa la nueva arquitectura (CLAUDE.md)');
    expect(p[p.length - 1]).toContain('«NO VOY A USAR LA NUEVA ARQUITECTURA»');
    expect(p[p.length - 1]).toContain('Flujos/src/');
    expect(p[p.length - 1]).toContain('docs/arquitectura/codigo-propio.json');
    // Con su entrada, pasa.
    expect(problemas(codigoPropio(tmp), { nuevo: { ...VALIDA, lineasMax: 6 } })).toEqual([]);
  });

  it('(b) superar el tope por una sola línea FALLA; quedar justo en el tope pasa', () => {
    expect(problemas({ x: 11 }, { x: VALIDA }).join('\n')).toContain('x: 11 líneas de código propio superan su tope de 10 (+1)');
    expect(problemas({ x: 10 }, { x: VALIDA })).toEqual([]);
  });

  it('(c) una entrada sin motivo, sin autorización o sin tope válido FALLA', () => {
    expect(problemas({ x: 1 }, { x: { ...VALIDA, motivo: '' } }).join('\n')).toContain('no tiene "motivo"');
    expect(problemas({ x: 1 }, { x: { ...VALIDA, motivo: undefined } }).join('\n')).toContain('no tiene "motivo"');
    expect(problemas({ x: 1 }, { x: { ...VALIDA, autorizadoPor: '   ' } }).join('\n')).toContain('no tiene "autorizadoPor"');
    expect(problemas({ x: 1 }, { x: { ...VALIDA, autorizadoPor: undefined } }).join('\n')).toContain('no tiene "autorizadoPor"');
    for (const malo of [undefined, null, '10', 1.5, -1, Infinity]) {
      expect(problemas({ x: 1 }, { x: { ...VALIDA, lineasMax: malo } }).join('\n')).toContain('"lineasMax" no es un entero');
    }
    // También una entrada de un cliente que hoy no tiene código: no hay entradas a medio llenar.
    expect(problemas({}, { x: { ...VALIDA, motivo: '' } }).join('\n')).toContain('no tiene "motivo"');
  });

  it('(d) una entrada sin la declaración, o con otra frase, FALLA: la excepción es explícita', () => {
    const ambiguas = [undefined, '', 'flujo nuevo', 'flujo propio', 'piezas propias', 'adaptación', 'ajuste del flujo',
      'no usa la nueva arquitectura', 'NO USA LA NUEVA ARQUITECTURA.', ' NO USA LA NUEVA ARQUITECTURA', 'USA LA NUEVA ARQUITECTURA'];
    for (const d of ambiguas) {
      const p = problemas({ x: 1 }, { x: { ...VALIDA, declaracion: d } });
      expect(p.join('\n'), String(d)).toContain('no lleva "declaracion": "NO USA LA NUEVA ARQUITECTURA"');
      expect(p[p.length - 1]).toContain('«NO VOY A USAR LA NUEVA ARQUITECTURA»');
    }
    expect(problemas({ x: 1 }, { x: VALIDA })).toEqual([]);
  });

  it('si las líneas bajan, pasa y avisa que se puede bajar el presupuesto', () => {
    expect(problemas({ x: 4 }, { x: VALIDA })).toEqual([]);
    expect(avisos({ x: 4 }, { x: VALIDA })).toEqual(['x: bajó a 4 líneas; se puede bajar su "lineasMax" de 10 a 4 en codigo-propio.json.']);
    expect(avisos({}, { x: VALIDA })).toEqual(['x: ya no tiene código propio; se puede quitar su entrada de codigo-propio.json.']);
    expect(avisos({ x: 10 }, { x: VALIDA })).toEqual([]);
  });

  it('el presupuesto versionado: todas sus entradas llevan la declaración exacta', () => {
    for (const [tenant, e] of Object.entries(leerPresupuesto())) expect(e.declaracion, tenant).toBe(DECLARACION);
  });
});
