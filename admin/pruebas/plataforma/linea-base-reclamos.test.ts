/**
 * `admin/scripts/plataforma/linea-base-reclamos.mjs`: SOLO LECTURA y SIN TEXTO.
 * Con un doble de Firestore (sin emulador ni nube). Se niega primero: sin proyecto, proyecto fuera de la lista blanca,
 * ninguna escritura posible, y la salida no trae asunto, texto, nombres, correos ni teléfonos.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const MJS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'scripts', 'plataforma', 'linea-base-reclamos.mjs');

type Cfg = Record<string, unknown>;
const mod = await import('../../scripts/plataforma/linea-base-reclamos.mjs') as unknown as {
  CAMPOS_LEIDOS: string[];
  analizarArgumentos: (argv: string[], env?: Record<string, string>) => { ok: boolean; problemas?: string[]; cfg?: Cfg };
  resumir: (filas: Array<Record<string, unknown>>, ahoraMs: number) => Record<string, any>;
  ejecutar: (cfg: Cfg, deps: Record<string, unknown>) => Promise<number>;
};

const ID_PROD = 'proy-prod-aaa1';
const ID_STG = 'proy-stg-bbb2';
const ENV = { GCP_PROJECT_ID_PROD: ID_PROD, GCP_PROJECT_ID_STAGING: ID_STG };
const HORA = 3_600_000;
const AHORA = Date.UTC(2026, 11, 4, 12, 0);
const ts = (horasAtras: number) => ({ toMillis: () => AHORA - horasAtras * HORA });

/** Un doc de Firestore que, como el servidor, solo devuelve los campos de la máscara. */
const TEXTOS = {
  asunto: 'ASUNTO-SECRETO', texto: 'TEXTO-SECRETO', nombre: 'NOMBRE-SECRETO',
  correo: 'secreto@ejemplo.com', telefono: '59170000000', creadoPor: 'UID-SECRETO',
};
function dobleDb(docs: Array<{ tenant: string; datos: Record<string, unknown> }>) {
  const consultas: string[][] = [];
  const db = {
    collectionGroup: (nombre: string) => ({
      select: (...campos: string[]) => {
        consultas.push([nombre, ...campos]);
        return {
          get: async () => ({
            docs: docs.map((d) => ({
              ref: { parent: { parent: { id: d.tenant } } },
              data: () => Object.fromEntries(Object.entries({ ...TEXTOS, ...d.datos }).filter(([k]) => campos.includes(k))),
            })),
          }),
        };
      },
    }),
  };
  return { db, consultas };
}

const DOCS = [
  { tenant: 'comercio-uno', datos: { estado: 'nuevo', categoria: 'falla', creadoEn: ts(30), correoNotificado: true } },
  { tenant: 'comercio-uno', datos: { estado: 'en_curso', categoria: 'facturacion', creadoEn: ts(5), primeraRespuestaEn: ts(2), correoNotificado: true } },
  { tenant: 'comercio-dos', datos: { estado: 'resuelto', categoria: 'otro', creadoEn: ts(100), primeraRespuestaEn: ts(90) } },
  { tenant: 'comercio-dos', datos: { estado: 'nuevo', categoria: 'sugerencia', creadoEn: ts(1) } },
];

describe('argumentos y salvaguarda de proyecto', () => {
  it('sin proyecto ni entorno no lee nada', () => {
    expect(mod.analizarArgumentos([], ENV).ok).toBe(false);
  });
  it('un proyecto fuera de la lista blanca se rechaza', () => {
    expect(mod.analizarArgumentos(['--proyecto', 'otro-proyecto-ccc3'], ENV).ok).toBe(false);
  });
  it('opciones desconocidas y sueltas se rechazan (no hay --aplicar ni --tenant)', () => {
    expect(mod.analizarArgumentos(['--entorno', 'staging', '--aplicar'], ENV).ok).toBe(false);
    expect(mod.analizarArgumentos(['--entorno', 'staging', 'suelto'], ENV).ok).toBe(false);
  });
  it('--entorno y --proyecto no se combinan', () => {
    expect(mod.analizarArgumentos(['--entorno', 'staging', '--proyecto', ID_STG], ENV).ok).toBe(false);
  });
  it('un entorno válido resuelve el proyecto de la lista blanca', () => {
    const r = mod.analizarArgumentos(['--entorno', 'produccion'], ENV);
    expect(r.ok).toBe(true);
    expect(r.cfg?.['entorno']).toBe('produccion');
  });
});

describe('solo lectura: el texto del script lo garantiza', () => {
  const codigo = readFileSync(MJS, 'utf8').split('\n').filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l)).join('\n');
  it('no llama a ninguna operación de escritura', () => {
    for (const m of ['.set(', '.update(', '.delete(', '.create(', 'runTransaction', 'batch(', 'bulkWriter', 'recursiveDelete']) {
      expect(codigo.includes(m), m).toBe(false);
    }
  });
  it('la máscara de lectura no incluye ningún campo de texto', () => {
    for (const prohibido of ['asunto', 'texto', 'nombre', 'correo', 'telefono', 'creadoPor']) {
      expect(mod.CAMPOS_LEIDOS).not.toContain(prohibido);
    }
  });
});

describe('resumen y salida', () => {
  it('cuenta por estado, categoría, abiertos, sin respuesta, antigüedad y sin correo', () => {
    const { db } = dobleDb(DOCS);
    const filas = DOCS.map((d) => ({ tenant: d.tenant, ...d.datos }));
    const r = mod.resumir(filas, AHORA);
    expect(r['total']).toBe(4);
    expect(r['porEstado']).toEqual({ nuevo: 2, en_curso: 1, resuelto: 1 });
    expect(r['porCategoria']).toEqual({ falla: 1, facturacion: 1, otro: 1, sugerencia: 1 });
    expect(r['abiertos']).toBe(3);
    expect(r['abiertosSinPrimeraRespuesta']).toBe(2);
    expect(r['antiguedadMaxAbiertoHoras']).toBe(30);
    expect(r['sinCorreoNotificado']).toBe(2);
    expect(r['porComercio']['comercio-dos']).toEqual({ total: 2, abiertos: 1, sinCorreoNotificado: 2 });
    expect(db).toBeDefined();
  });
  it('sin reclamos abiertos no inventa antigüedad', () => {
    expect(mod.resumir([], AHORA)['antiguedadMaxAbiertoHoras']).toBeNull();
  });
  it('un estado o categoría libres salen como (otro), nunca tal cual', () => {
    const r = mod.resumir([{ tenant: 'comercio-uno', estado: 'TEXTO-LIBRE', categoria: 'OTRO-LIBRE' }], AHORA);
    expect(Object.keys(r['porEstado'])).toEqual(['(otro)']);
    expect(Object.keys(r['porCategoria'])).toEqual(['(otro)']);
  });
  it('la salida impresa no contiene asunto, texto, nombres, correos ni teléfonos; la consulta no los pide', async () => {
    const { db, consultas } = dobleDb(DOCS);
    const salida: string[] = [];
    const codigo = await mod.ejecutar({ entorno: 'emulador' }, { db, log: (t: string) => salida.push(t), ahoraMs: AHORA });
    expect(codigo).toBe(0);
    const todo = salida.join('\n');
    for (const secreto of Object.values(TEXTOS)) expect(todo).not.toContain(secreto);
    expect(todo).toContain('comercio-uno');
    expect(todo).toContain('abiertos (nuevo o en_curso): 3');
    expect(consultas).toEqual([['reclamos', ...mod.CAMPOS_LEIDOS]]);
  });
});
