/**
 * REUTILIZAR AL MÁXIMO; CÓDIGO PROPIO SOLO SI EL CLIENTE LO REQUIERE (Andres, 29/11/2026 por la noche; corrige la regla de la
 * tarde; regla en `CLAUDE.md`, «La regla de zonas»).
 *
 * El asistente de un cliente parte de los módulos y piezas comunes de `Flujos/src/` (sobre todo del core) más los
 * DATOS de su tenant. Un cliente PUEDE tener código propio cuando lo requiere: se declara, con su porqué, en el
 * presupuesto `docs/arquitectura/codigo-propio.json` (fuera de `Flujos/`: las pruebas que recorren los JSON de
 * `Flujos/` toman cada uno por un flujo de n8n). Subir un tope no pide botón de Andres: lo pide la revisión del PR,
 * que exige mostrar qué parte no se podía reutilizar de core o de un módulo. Esta barrera hace visible el crecimiento.
 * Tener código propio NO es «no usar la nueva arquitectura». Un cliente que NO USA la nueva arquitectura (se hace desde
 * cero, sin partir de las piezas comunes) es una EXCEPCIÓN que Andres aprueba con un botón que dice literalmente
 * «NO VOY A USAR LA NUEVA ARQUITECTURA»; su entrada lleva `"declaracion": "NO USA LA NUEVA ARQUITECTURA"` y `autorizadoPor`.
 * Origen: el 29/11/2026 Walisuma y Casa Bermejo se habían hecho desde cero, con miles de líneas propias.
 *
 * Esta barrera es PURA (lee el disco; sin emulador ni red) y falla si:
 *  (a) una carpeta `Flujos/clientes/<tenant>/src` con código no tiene entrada en el presupuesto;
 *  (b) las líneas de código propio de un cliente superan su `lineasMax`;
 *  (c) una entrada no tiene `motivo` (el porqué), o su `lineasMax` no es un entero de 0 en adelante;
 *  (d) una entrada trae `declaracion` y no es la frase fija exacta, o la trae sin `autorizadoPor`, o trae `autorizadoPor`
 *      sin `declaracion`;
 *  (e) un `autorizadoPor` que NIEGA el botón («SIN botón…») fuera de la lista cerrada EXCEPCIONES_DE_HECHO, o dentro de
 *      ella con un tope mayor que el congelado: el caso «no usa» sin botón no crece ni se repite.
 * Si las líneas BAJAN, pasa y avisa que se puede bajar el presupuesto (el tope solo sube en un PR que lo justifique).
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
/**
 * EXCEPCIONES DE HECHO (29/11/2026): las diez entradas marcadas «NO USA» SIN el botón de Andres (Walisuma salió el 05/12/2026, Etapa 7b: sin código propio, tope 0; quedan nueve). Lista CERRADA con su tope
 * CONGELADO: ninguna entra nueva ni sube; salen migrando a piezas comunes o pasando al caso de código propio (plan a decidir
 * por Andres, `CLAUDE.md`). Agregar una línea aquí es justo lo que la revisión debe rechazar.
 */
const EXCEPCIONES_DE_HECHO: Readonly<Record<string, number>> = {
  'agenda-minima': 3246,
  'casa-bermejo': 3572,
  'novuchat': 3067,
  'qtaco-redireccion': 63,
  'rroca-antonio': 2695,
  'rroca-emma': 2590,
  'rroca-evy': 2617,
  'rroca-ruben': 2822,
  'venta-minima': 9161,
};
const NIEGA_EL_BOTON = /sin\s+bot[oó]n/i;
const QUE_HACER =
  'Reutilizar al máximo (CLAUDE.md): lo general sube a `Flujos/src/` (core o un módulo común); lo que el cliente de verdad requiere ' +
  'se declara con su "motivo" y su "lineasMax" en docs/arquitectura/codigo-propio.json, y el PR muestra qué no se podía reutilizar. ' +
  'NO USAR la nueva arquitectura es otra cosa: solo con el botón de Andres «NO VOY A USAR LA NUEVA ARQUITECTURA», ' +
  '"declaracion": "NO USA LA NUEVA ARQUITECTURA" y "autorizadoPor" (nunca «flujo nuevo», «flujo propio» ni «adaptación»).';

type Entrada = { lineasMax?: unknown; motivo?: unknown; declaracion?: unknown; autorizadoPor?: unknown };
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
    if (!texto(e?.motivo)) salida.push(`${tenant}: la entrada no tiene "motivo".`);
    if (e?.declaracion !== undefined) {
      if (e.declaracion !== DECLARACION) salida.push(`${tenant}: "declaracion" no es la frase fija exacta "${DECLARACION}".`);
      if (!texto(e.autorizadoPor)) salida.push(`${tenant}: declara que no usa la nueva arquitectura y no tiene "autorizadoPor".`);
      else if (NIEGA_EL_BOTON.test(e.autorizadoPor as string)) {
        const congelado = Object.hasOwn(EXCEPCIONES_DE_HECHO, tenant) ? EXCEPCIONES_DE_HECHO[tenant] : undefined;
        if (congelado === undefined) salida.push(`${tenant}: "autorizadoPor" niega el botón de Andres y no es una excepción de hecho de la lista cerrada.`);
        else if (Number.isInteger(e.lineasMax) && (e.lineasMax as number) > congelado) salida.push(`${tenant}: excepción de hecho sin botón: su tope no sube de ${congelado}.`);
      }
    } else if (e?.autorizadoPor !== undefined) {
      salida.push(`${tenant}: trae "autorizadoPor" sin "declaracion": el código propio no lleva autorización; el caso «no usa» lleva las dos.`);
    }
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
const VALIDA: Entrada = { lineasMax: 10, motivo: 'm' };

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
    expect(p[p.length - 1]).toContain('Reutilizar al máximo (CLAUDE.md)');
    expect(p[p.length - 1]).toContain('qué no se podía reutilizar');
    expect(p[p.length - 1]).toContain('Flujos/src/');
    expect(p[p.length - 1]).toContain('docs/arquitectura/codigo-propio.json');
    // Con su entrada, pasa.
    expect(problemas(codigoPropio(tmp), { nuevo: { ...VALIDA, lineasMax: 6 } })).toEqual([]);
  });

  it('(b) superar el tope por una sola línea FALLA; quedar justo en el tope pasa', () => {
    expect(problemas({ x: 11 }, { x: VALIDA }).join('\n')).toContain('x: 11 líneas de código propio superan su tope de 10 (+1)');
    expect(problemas({ x: 10 }, { x: VALIDA })).toEqual([]);
  });

  it('(c) una entrada sin motivo o sin tope válido FALLA', () => {
    expect(problemas({ x: 1 }, { x: { ...VALIDA, motivo: '' } }).join('\n')).toContain('no tiene "motivo"');
    expect(problemas({ x: 1 }, { x: { ...VALIDA, motivo: undefined } }).join('\n')).toContain('no tiene "motivo"');
    expect(problemas({ x: 1 }, { x: { ...VALIDA, motivo: '   ' } }).join('\n')).toContain('no tiene "motivo"');
    for (const malo of [undefined, null, '10', 1.5, -1, Infinity]) {
      expect(problemas({ x: 1 }, { x: { ...VALIDA, lineasMax: malo } }).join('\n')).toContain('"lineasMax" no es un entero');
    }
    // También una entrada de un cliente que hoy no tiene código: no hay entradas a medio llenar.
    expect(problemas({}, { x: { ...VALIDA, motivo: '' } }).join('\n')).toContain('no tiene "motivo"');
  });

  it('tener código propio no exige frase ni botón: con tope y motivo, la entrada es válida (Andres, 29/11/2026)', () => {
    expect(problemas({ x: 1 }, { x: VALIDA })).toEqual([]);
    expect(problemas({ x: 1 }, { x: { lineasMax: 10, motivo: 'requiere su propio cálculo de tarifas' } })).toEqual([]);
  });

  it('(d) NO USAR la arquitectura: frase exacta y autorización, o FALLA; las formas ambiguas no valen', () => {
    const NO_USA: Entrada = { ...VALIDA, declaracion: DECLARACION, autorizadoPor: 'Andres (botón, 2026-11-29)' };
    expect(problemas({ x: 1 }, { x: NO_USA })).toEqual([]);
    const ambiguas = ['', 'flujo nuevo', 'flujo propio', 'piezas propias', 'adaptación', 'ajuste del flujo',
      'no usa la nueva arquitectura', 'NO USA LA NUEVA ARQUITECTURA.', ' NO USA LA NUEVA ARQUITECTURA', 'USA LA NUEVA ARQUITECTURA', null];
    for (const d of ambiguas) {
      const p = problemas({ x: 1 }, { x: { ...NO_USA, declaracion: d } });
      expect(p.join('\n'), String(d)).toContain('no es la frase fija exacta "NO USA LA NUEVA ARQUITECTURA"');
      expect(p[p.length - 1]).toContain('«NO VOY A USAR LA NUEVA ARQUITECTURA»');
    }
    for (const a of [undefined, '', '   ']) {
      expect(problemas({ x: 1 }, { x: { ...NO_USA, autorizadoPor: a } }).join('\n')).toContain('no tiene "autorizadoPor"');
    }
    expect(problemas({ x: 1 }, { x: { ...VALIDA, autorizadoPor: 'Andres' } }).join('\n')).toContain('trae "autorizadoPor" sin "declaracion"');
  });

  it('(e) «SIN botón» solo vale para la lista cerrada de excepciones de hecho, y sin subir su tope', () => {
    const sinBoton = (lineasMax: number): Entrada =>
      ({ lineasMax, motivo: 'm', declaracion: DECLARACION, autorizadoPor: 'SIN botón explícito de Andres; excepción de hecho' });
    // Un cliente nuevo no puede entrar al caso «no usa» sin el botón, escriba como escriba la negación.
    expect(problemas({ x: 1 }, { x: sinBoton(10) }).join('\n')).toContain('niega el botón de Andres');
    expect(problemas({ x: 1 }, { x: { ...sinBoton(10), autorizadoPor: 'sin boton' } }).join('\n')).toContain('niega el botón de Andres');
    expect(problemas({ toString: 1 }, { toString: sinBoton(10) }).join('\n')).toContain('niega el botón de Andres');
    // Una excepción de hecho pasa con su tope congelado o menor, y falla si sube.
    const [t, tope] = Object.entries(EXCEPCIONES_DE_HECHO)[0];
    expect(problemas({ [t]: tope }, { [t]: sinBoton(tope) })).toEqual([]);
    expect(problemas({ [t]: tope }, { [t]: sinBoton(tope - 1) }).join('\n')).toContain('superan su tope');
    expect(problemas({ [t]: tope }, { [t]: sinBoton(tope + 1) }).join('\n')).toContain(`su tope no sube de ${tope}`);
    // La lista es cerrada: no crece.
    expect(Object.keys(EXCEPCIONES_DE_HECHO).length).toBeLessThanOrEqual(9);
  });

  it('si las líneas bajan, pasa y avisa que se puede bajar el presupuesto', () => {
    expect(problemas({ x: 4 }, { x: VALIDA })).toEqual([]);
    expect(avisos({ x: 4 }, { x: VALIDA })).toEqual(['x: bajó a 4 líneas; se puede bajar su "lineasMax" de 10 a 4 en codigo-propio.json.']);
    expect(avisos({}, { x: VALIDA })).toEqual(['x: ya no tiene código propio; se puede quitar su entrada de codigo-propio.json.']);
    expect(avisos({ x: 10 }, { x: VALIDA })).toEqual([]);
  });

  it('el presupuesto versionado: todas sus entradas llevan su motivo', () => {
    for (const [tenant, e] of Object.entries(leerPresupuesto())) expect(texto(e.motivo), tenant).toBe(true);
  });
});
