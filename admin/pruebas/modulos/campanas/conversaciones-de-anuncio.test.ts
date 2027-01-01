/**
 * El lector de conversaciones llegadas desde un anuncio: lógica pura, argumentos y la lectura con una base falsa en memoria.
 * Cada regla con su caso que niega. Sin Firestore ni red.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

type Datos = Record<string, unknown>;
type Cfg = { proyecto: string; entorno: string; tenant: string; desdeMs: number | null; max: number; mensajes: number; soloResumen: boolean };
const L = await import('../../../scripts/modulos/campanas/conversaciones-de-anuncio-logica.mjs') as unknown as {
  TOPES: { max: number; maxTope: number; mensajes: number; mensajesTope: number; lectura: number };
  enmascararTelefono: (v: unknown) => string;
  instanteDesde: (t: string) => number | null;
  esDeAnuncio: (d: Datos, desdeMs?: number | null) => boolean;
  sanearTexto: (t: string, o?: { proyecto?: string }) => string;
};
const S = await import('../../../scripts/modulos/campanas/leer-conversaciones-de-anuncio.mjs') as unknown as {
  AYUDA: string;
  analizarArgumentos: (argv: string[], env?: Record<string, string>) => { ok: boolean; problemas?: string[]; cfg?: Cfg };
  ejecutar: (cfg: Cfg, deps: { db: unknown; log: (t: string) => void }) => Promise<number>;
};

const TELEFONO = '5917000' + '1234';
const ts = (iso: string) => ({ toMillis: () => Date.parse(iso) });
const ENV = { GCP_PROJECT_ID_STAGING: 'proyecto-de-ensayo', GCP_PROJECT_ID_PROD: 'proyecto-principal' };
const BASE = ['--entorno', 'staging', '--tenant', 'comercio-ficticio'];

const anuncio = (n: number, o: Datos = {}) => ({
  id: `wa_${TELEFONO}`, datos: { telefono: TELEFONO, adId: `anuncio-${n}`, origen: 'anuncio', ultimoEn: ts('2026-12-20T12:00:00Z'), ...o },
});

/** Base falsa: anota cada consulta hecha; no tiene ningún método de escritura. */
function baseFalsa(conversaciones: Array<{ id: string; datos: Datos }>, mensajes: Datos[] = []) {
  const consultas: Array<{ ruta: string; limite: number; pasos: unknown[][] }> = [];
  const consulta = (ruta: string, desde = 0, limite = 0, pasos: unknown[][] = []): Record<string, unknown> => ({
    orderBy: (...a: unknown[]) => consulta(ruta, desde, limite, [...pasos, ['orderBy', ...a]]),
    where: (...a: unknown[]) => consulta(ruta, desde, limite, [...pasos, ['where', ...a]]),
    select: (...a: unknown[]) => consulta(ruta, desde, limite, [...pasos, ['select', ...a]]),
    startAfter: (d: { indice: number }) => consulta(ruta, d.indice + 1, limite, pasos),
    limit: (n: number) => consulta(ruta, desde, n, [...pasos, ['limit', n]]),
    get: async () => {
      consultas.push({ ruta, limite, pasos });
      const docs = ruta.endsWith('/mensajes')
        ? mensajes.slice(0, limite).map((m) => ({ data: () => m }))
        : conversaciones.slice(desde, desde + limite).map((c, i) => ({ id: c.id, indice: desde + i, data: () => c.datos }));
      return { docs };
    },
  });
  return { consultas, db: { collection: (ruta: string) => consulta(ruta) } };
}

async function correr(cfg: Partial<Cfg>, base: ReturnType<typeof baseFalsa>) {
  const lineas: string[] = [];
  const codigo = await S.ejecutar(
    { proyecto: ENV.GCP_PROJECT_ID_STAGING, entorno: 'staging', tenant: 'comercio-ficticio', desdeMs: null, max: 10, mensajes: 30, soloResumen: false, ...cfg },
    { db: base.db, log: (t) => lineas.push(t) },
  );
  return { codigo, salida: lineas.join('\n') };
}

describe('enmascarado', () => {
  it('muestra solo los últimos 4 dígitos', () => {
    expect(L.enmascararTelefono(TELEFONO)).toBe('****1234');
  });
  it('NEGATIVA: un valor corto, vacío o ausente no muestra ningún dígito', () => {
    for (const v of ['1234567', '', undefined, null]) expect(L.enmascararTelefono(v)).toBe('****');
  });
  it('NEGATIVA: la salida no trae el teléfono ni en la cabecera, ni dentro de un texto, ni por el id', async () => {
    const sinCampo = anuncio(2, { telefono: undefined });
    const base = baseFalsa([anuncio(1), sinCampo], [{ direccion: 'entrante', tipo: 'text', texto: `mi número es +${TELEFONO}`, ts: ts('2026-12-20T12:00:00Z') }]);
    const { salida } = await correr({}, base);
    expect(salida).toContain('****1234');
    expect(salida).not.toContain(TELEFONO);
  });
  it('enmascara dentro de un texto el número escrito de cualquier forma', () => {
    const local = '7000' + '1234';
    for (const forma of [local, `+591 7000 1234`, `+591 ${local}`, '(591) 7000-1234', '7.000.12.34', '700\u200b01234', '7000\t1234', '7000\u202e1234']) {
      const t = L.sanearTexto(`llámeme al ${forma} por favor`);
      expect(t).toBe('llámeme al ****1234 por favor');
    }
    expect(L.sanearTexto('código 98765' + '43210')).toBe('código ****3210');
  });
  it('NEGATIVA: menos de 7 dígitos no se tocan, y el adId de la cabecera sale completo', async () => {
    expect(L.sanearTexto('Bs 150.000, mesa 12, 123456')).toBe('Bs 150.000, mesa 12, 123456');
    const adId = '12021' + '00000' + '99999';
    const { salida } = await correr({}, baseFalsa([anuncio(1, { adId })]));
    expect(salida).toContain(`· adId ${adId}`);
    expect(salida).toContain(`adId ${adId}: 1 conversación`);
  });
  it('NEGATIVA: no salen los caracteres de formato ni los controles bidireccionales', async () => {
    expect(L.sanearTexto('a\u202eb\u2066c\u200fd\ufeffe')).toBe('abcde');
    const { salida } = await correr({}, baseFalsa([anuncio(1, { campanaId: 'cam\u202epana', campanaPor: 'adId' })]));
    expect(salida).toContain('campana (por adId)');
    expect(salida).not.toMatch(/\p{Cf}/u);
  });
  it('NEGATIVA: no salen la consulta de un enlace, el id del proyecto ni los caracteres de control', () => {
    const t = L.sanearTexto(`ver https://ejemplo.test/c?k=abc123 en proyecto-principal\u001b[31m\nya`, { proyecto: 'proyecto-principal' });
    expect(t).toContain('https://ejemplo.test/c?(recortado)');
    expect(t).not.toMatch(/abc123|proyecto-principal|\u001b|\n/);
  });
});

describe('filtro', () => {
  const desde = L.instanteDesde('2026-12-20') as number;
  it('la fecha empieza a las 00:00 de La Paz', () => {
    expect(new Date(desde).toISOString()).toBe('2026-12-20T04:00:00.000Z');
  });
  it('NEGATIVA: una fecha que no existe o con otro formato se rechaza', () => {
    for (const v of ['2026-02-30', '20/12/2026', '2026-12-1', '']) expect(L.instanteDesde(v)).toBeNull();
  });
  it('con adId y actividad desde la fecha, entra', () => {
    expect(L.esDeAnuncio(anuncio(1).datos, desde)).toBe(true);
  });
  it('NEGATIVA: actividad anterior (aunque en UTC sea el mismo día) o sin fecha, queda fuera', () => {
    expect(L.esDeAnuncio(anuncio(1, { ultimoEn: ts('2026-12-20T03:59:00Z') }).datos, desde)).toBe(false);
    expect(L.esDeAnuncio(anuncio(1, { ultimoEn: undefined }).datos, desde)).toBe(false);
  });
  it('NEGATIVA: una conversación sin adId queda fuera y no se leen sus mensajes', async () => {
    for (const adId of [undefined, '', 123]) expect(L.esDeAnuncio(anuncio(1, { adId }).datos)).toBe(false);
    const base = baseFalsa([anuncio(1, { adId: undefined })]);
    const { codigo, salida } = await correr({}, base);
    expect(codigo).toBe(1);
    expect(salida).not.toContain('****');
    expect(base.consultas.filter((c) => c.ruta.endsWith('/mensajes'))).toEqual([]);
  });
});

describe('consulta', () => {
  it('ordena por ultimoEn descendente, acota por la fecha y pide los topes', async () => {
    const desdeMs = L.instanteDesde('2026-12-20') as number;
    const base = baseFalsa([anuncio(1)]);
    await correr({ desdeMs, mensajes: 7 }, base);
    const [conversaciones, mensajes] = base.consultas;
    expect(conversaciones?.ruta).toBe('tenants/comercio-ficticio/conversaciones');
    expect(conversaciones?.pasos).toEqual([
      ['orderBy', 'ultimoEn', 'desc'],
      ['where', 'ultimoEn', '>=', new Date(desdeMs)],
      ['select', 'telefono', 'adId', 'campanaId', 'campanaPor', 'origen', 'ultimoEn', 'atencionDesde'],
      ['limit', 100],
    ]);
    expect(mensajes?.pasos).toEqual([['orderBy', 'ts', 'desc'], ['select', 'direccion', 'tipo', 'texto', 'ts'], ['limit', 7]]);
  });
  it('NEGATIVA: sin --desde no hay rango por fecha', async () => {
    const base = baseFalsa([anuncio(1)]);
    await correr({}, base);
    expect(base.consultas[0]?.pasos.map((p) => p[0])).toEqual(['orderBy', 'select', 'limit']);
  });
});

describe('producción', () => {
  const PROD = ['--entorno', 'produccion', '--tenant', 'comercio-ficticio'];
  it('con la confirmación del mismo tenant, se admite', () => {
    expect(S.analizarArgumentos([...PROD, '--confirmo-produccion', 'comercio-ficticio'], ENV).cfg?.entorno).toBe('produccion');
  });
  it('NEGATIVA: sin confirmación, con otro id o entrando por --proyecto, se rechaza y nombra el botón', () => {
    const casos = [PROD, [...PROD, '--confirmo-produccion', 'otro-comercio'], ['--proyecto', ENV.GCP_PROJECT_ID_PROD, '--tenant', 'comercio-ficticio']];
    for (const argv of casos) {
      const r = S.analizarArgumentos(argv, ENV);
      expect(r.ok).toBe(false);
      expect(r.problemas?.join(' ')).toContain('pide el botón de Andres');
    }
  });
  it('admite el chat, los demos y el ensayo, a propósito; NEGATIVA: un id mal formado no', () => {
    for (const t of ['novuchat', 'demo-a', 'ensayo']) expect(S.analizarArgumentos(['--entorno', 'staging', '--tenant', t], ENV).ok).toBe(true);
    expect(S.analizarArgumentos(['--entorno', 'staging', '--tenant', 'Demo/../x'], ENV).ok).toBe(false);
  });
});

describe('--solo-resumen', () => {
  const mensajes = [{ direccion: 'saliente', tipo: 'text', texto: 'TEXTO-RESERVADO', ts: ts('2026-12-20T12:00:00Z') }];
  it('cuenta por adId sin leer mensajes', async () => {
    const base = baseFalsa([anuncio(1), anuncio(1), anuncio(2)], mensajes);
    const { codigo, salida } = await correr({ soloResumen: true }, base);
    expect(codigo).toBe(0);
    expect(salida).toContain('adId anuncio-1: 2 conversaciones');
    expect(salida).toContain('adId anuncio-2: 1 conversación');
    expect(salida).not.toMatch(/TEXTO-RESERVADO|\*\*\*\*/);
    expect(base.consultas.filter((c) => c.ruta.endsWith('/mensajes'))).toEqual([]);
  });
  it('NEGATIVA: no aplica --max; cuenta todo el recorrido y para en 500 lecturas', async () => {
    const base = baseFalsa(Array.from({ length: 700 }, () => anuncio(1)));
    const { salida } = await correr({ soloResumen: true, max: 2 }, base);
    expect(salida).toContain('adId anuncio-1: 500 conversaciones');
    expect(salida).not.toContain('--max');
    expect(salida).toContain('las más antiguas no se miraron');
    expect(base.consultas.reduce((s, c) => s + c.limite, 0)).toBe(L.TOPES.lectura);
  });
  it('sin la bandera, el texto sí se muestra', async () => {
    const { salida } = await correr({}, baseFalsa([anuncio(1)], mensajes));
    expect(salida).toContain('SALIENTE [text] TEXTO-RESERVADO');
  });
});

describe('topes', () => {
  it('valores por defecto', () => {
    const r = S.analizarArgumentos(BASE, ENV);
    expect(r.cfg).toMatchObject({ max: 10, mensajes: 30, desdeMs: null, soloResumen: false, entorno: 'staging' });
  });
  it('los topes se admiten', () => {
    expect(S.analizarArgumentos([...BASE, '--max', '50', '--mensajes', '100'], ENV).ok).toBe(true);
  });
  it('NEGATIVA: por encima del tope, cero, o algo que no es un entero, se rechaza', () => {
    for (const extra of [['--max', '51'], ['--max', '0'], ['--max', '2.5'], ['--mensajes', '101'], ['--mensajes', '-1']]) {
      expect(S.analizarArgumentos([...BASE, ...extra], ENV).ok).toBe(false);
    }
  });
  it('NEGATIVA: sin --tenant, sin proyecto, o con un proyecto fuera de la lista blanca', () => {
    expect(S.analizarArgumentos(['--entorno', 'staging'], ENV).ok).toBe(false);
    expect(S.analizarArgumentos(['--tenant', 'comercio-ficticio'], ENV).ok).toBe(false);
    expect(S.analizarArgumentos(['--proyecto', 'otro-proyecto', '--tenant', 'comercio-ficticio'], ENV).ok).toBe(false);
  });
  it('NEGATIVA: recorre como máximo 500 conversaciones y avisa', async () => {
    const base = baseFalsa(Array.from({ length: 700 }, () => anuncio(1, { adId: undefined })));
    const { salida } = await correr({}, base);
    expect(base.consultas.reduce((s, c) => s + c.limite, 0)).toBe(L.TOPES.lectura);
    expect(salida).toContain('las más antiguas no se miraron');
  });
  it('NEGATIVA: no muestra más de --max conversaciones ni pide más de --mensajes', async () => {
    const base = baseFalsa(Array.from({ length: 5 }, () => anuncio(1)));
    const { salida } = await correr({ max: 2, mensajes: 7 }, base);
    expect(salida.match(/── Teléfono/g)).toHaveLength(2);
    expect(base.consultas.filter((c) => c.ruta.endsWith('/mensajes')).map((c) => c.limite)).toEqual([7, 7]);
  });
  it('la ayuda declara el costo en lecturas', () => {
    expect(S.AYUDA).toMatch(/800 por defecto, 5500 con los topes/);
  });
});

describe('solo lectura', () => {
  const ESCRITURA = /\.(set|update|delete|add|create|batch|bulkWriter|recursiveDelete)\s*\(|runTransaction|writeBatch|writeFile|appendFile|createWriteStream/;
  it.each(['leer-conversaciones-de-anuncio.mjs', 'conversaciones-de-anuncio-logica.mjs'])('%s no escribe en Firestore ni en archivos', (archivo) => {
    const fuente = readFileSync(fileURLToPath(new URL(`../../../scripts/modulos/campanas/${archivo}`, import.meta.url)), 'utf8');
    expect(fuente).not.toMatch(ESCRITURA);
  });
  it('NEGATIVA: el patrón detecta cada forma de escribir', () => {
    for (const malo of ['ref.set({})', 'ref.update ({})', 'ref.delete()', 'col.add({})', 'db.batch()', 'db.runTransaction(f)', 'writeFileSync(r, t)']) {
      expect(malo).toMatch(ESCRITURA);
    }
  });
});
