/**
 * `scripts/plataforma/aplicar-variantes-asistente.mjs` — ESCRIBE `tenants/{id}.variantesAsistente` DE UN COMERCIO
 * (las variantes de su asistente; ver `docs/arquitectura/campos-del-asistente.md`, PR-H del plan «Consola honesta»).
 *
 * Sin emulador ni nube: lógica pura y una base en memoria. Las fichas son sintéticas.
 *
 *   E1. Argumentos y salvaguarda de proyecto (negando todo): ids fuera de la lista cerrada, comercios no tocados, un solo comercio,
 *       producción con confirmación, el respaldo fuera del repositorio.
 *   E2. Seco por omisión (no escribe), `--aplicar` con respaldo, UNA escritura de un campo con precondición, relectura.
 *   E3. Revertir (restaura o elimina el campo; no pisa un cambio ajeno).
 *   E4. El texto del script: su única escritura es `update` de `variantesAsistente`.
 *
 * Los respaldos de las pruebas van a carpetas temporales propias (`mkdtemp`), que se borran al terminar.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { chmodSync, closeSync, fstatSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validarListaVariantes } from '../../functions/src/central/campos-del-asistente';

const aqui = dirname(fileURLToPath(import.meta.url));
const ADMIN = join(aqui, '..', '..');
const sinComentarios = (f: string) => f
  .replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const SCRIPT = join(ADMIN, 'scripts', 'plataforma', 'aplicar-variantes-asistente.mjs');
type Cfg = Record<string, unknown>;
const mod = await import('../../scripts/plataforma/aplicar-variantes-asistente.mjs') as unknown as {
  analizarArgumentos: (argv: string[], env?: Record<string, string>, op?: { raiz?: string }) => { ok: boolean; problemas?: string[]; cfg?: Cfg };
  comprobarProyecto: (p: unknown, env?: Record<string, string>) => { ok: boolean; entorno?: string; motivo?: string };
  comprobarRespaldo: (r: unknown, o?: Record<string, unknown>) => { ok: boolean; motivo?: string };
  listaValida: (v: unknown) => boolean;
  leerRespaldo: (ruta: string, o: { entorno: string; tenant: string }) => { ok: boolean; motivo?: string };
  ejecutar: (cfg: Cfg, deps: Record<string, unknown>) => Promise<number>;
};

import { COMERCIOS_NO_TOCADOS as NO_TOCADOS } from '../../scripts/plataforma/comercios-no-tocados.mjs';

const HOST = '127.0.0.1:1';
const ENV_EMU = { FIRESTORE_EMULATOR_HOST: HOST };
const PROY = 'demo-novuchat-pruebas';
const ENV_REAL = { GCP_PROJECT_ID_STAGING: 'proyecto-ficticio-staging', GCP_PROJECT_ID_PROD: 'proyecto-ficticio-prod' };

const dirs: string[] = [];
const nuevoDir = () => { const d = mkdtempSync(join(tmpdir(), 'cons-ocu-')); chmodSync(d, 0o700); dirs.push(d); return d; };
afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const rutaRespaldo = () => join(nuevoDir(), 'respaldo.json');

/** Una Firestore en memoria con UNA ficha: cuenta las escrituras y puede cambiar entre la lectura y la escritura. */
function baseDe(ficha: Record<string, unknown> | null, opciones: { cambiaAntesDeEscribir?: boolean } = {}) {
  let datos = ficha === null ? null : { ...ficha };
  let hora = 1;
  const escrituras: { campos: Record<string, unknown>; precondicion: unknown }[] = [];
  const snap = () => ({ exists: datos !== null, data: () => (datos === null ? undefined : { ...datos }), updateTime: { toDate: () => new Date(hora * 1000), hora } });
  const ref = {
    update: async (campos: Record<string, unknown>, pre: { lastUpdateTime: { hora: number } }) => {
      if (opciones.cambiaAntesDeEscribir) { hora += 1; datos = { ...(datos ?? {}), otro: 'cambio-ajeno' }; }
      if (pre.lastUpdateTime.hora !== hora) throw Object.assign(new Error('precondición'), { code: 9 });
      for (const [k, v] of Object.entries(campos)) {
        if (v && typeof v === 'object' && (v as { __borrar?: boolean }).__borrar) delete (datos as Record<string, unknown>)[k];
        else (datos as Record<string, unknown>)[k] = v;
      }
      hora += 1;
      escrituras.push({ campos, precondicion: pre });
    },
  };
  return {
    escrituras, datos: () => datos,
    db: { doc: () => ref, getAll: async () => [snap()] },
    FieldValue: { delete: () => ({ __borrar: true }) },
  };
}
const correr = async (cfg: Cfg, b: ReturnType<typeof baseDe>) => {
  const salida: string[] = [];
  const codigo = await mod.ejecutar(cfg, { db: b.db, FieldValue: b.FieldValue, log: (t: string) => salida.push(t) });
  return { codigo, salida: salida.join('\n') };
};
const cfgDe = (extra: Cfg = {}): Cfg => ({
  proyecto: PROY, entorno: 'emulador', tenant: 'comercio-uno', variantes: ['venta-minima', 'solo-redireccion'],
  aplicar: false, revertir: false, respaldo: null, ...extra,
});
const FICHA = { nombre: 'dato-sintetico', flujos: ['venta'] };

describe('E1. argumentos y salvaguarda (puros)', () => {
  const base = ['--proyecto', PROY, '--tenant', 'comercio-uno', '--variantes', 'venta-minima,solo-redireccion'];
  const problemas = (argv: string[], env = ENV_EMU) => {
    const r = mod.analizarArgumentos(argv, env);
    expect(r.ok, JSON.stringify(r)).toBe(false);
    return (r.problemas ?? []).join(' | ');
  };

  it('la invocación completa es válida y queda en seco', () => {
    const r = mod.analizarArgumentos(base, ENV_EMU);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(r.cfg).toMatchObject({ tenant: 'comercio-uno', aplicar: false, revertir: false, entorno: 'emulador' });
    expect(r.cfg?.['variantes']).toEqual(['venta-minima', 'solo-redireccion']);
  });

  it('rechaza ids fuera de la lista cerrada, vacíos, repetidos, __proto__ y mayúsculas', () => {
    const con = (m: string) => problemas(['--proyecto', PROY, '--tenant', 'comercio-uno', '--variantes', m]);
    expect(con('venta-minima,inventado')).toContain('id desconocido');
    expect(con('venta-minima,')).toContain('elemento vacío');
    expect(con('venta-minima,,agenda-minima')).toContain('elemento vacío');
    expect(con('venta-minima,venta-minima')).toContain('id repetido');
    expect(con('__proto__')).toContain('id desconocido');
    expect(con('constructor')).toContain('id desconocido');
    expect(con('Venta-Minima')).toContain('id desconocido');
    expect(con('venta-minima, agenda-minima')).toContain('id desconocido');
    expect(problemas(['--proyecto', PROY, '--tenant', 'comercio-uno'])).toContain('falta --variantes');
    expect(validarListaVariantes('').ok).toBe(false);
  });

  it('UN comercio por corrida y sin formas raras', () => {
    const con = (t: string) => problemas(['--proyecto', PROY, '--tenant', t, '--variantes', 'venta-minima']);
    expect(con('comercio-uno,otro')).toContain('UN solo comercio');
    expect(con('QTaco')).toContain('--tenant inválido');
    expect(con('../otro')).toContain('--tenant inválido');
    expect(problemas(['--proyecto', PROY, '--variantes', 'venta-minima'])).toContain('falta --tenant');
  });

  it('un comercio de la lista de no tocados se rechaza (la lista viene de comercios-no-tocados.mjs, no del script)', () => {
    const r = mod.analizarArgumentos(['--proyecto', PROY, '--tenant', NO_TOCADOS[0]!, '--variantes', 'venta-minima'], ENV_EMU);
    expect(r.ok).toBe(false);
    expect((r.problemas ?? []).join(' | ')).toContain('COMERCIOS_NO_TOCADOS');
    expect(NO_TOCADOS.length).toBeGreaterThan(0);
  });

  it('opciones desconocidas, repetidas o sin valor se rechazan; no devuelve el valor de una desconocida', () => {
    expect(problemas([...base, '--forzar'])).toContain('opción desconocida: --forzar');
    expect(problemas([...base, '--aplicar=si-quiero-secreto'])).not.toContain('si-quiero-secreto');
    expect(problemas([...base, '--aplicar', '--aplicar'])).toContain('opción repetida: --aplicar');
    expect(problemas(['--proyecto', PROY, '--tenant', 'comercio-uno', '--variantes'])).toContain('--variantes sin valor');
    expect(problemas(['suelto', ...base])).toContain('argumento suelto');
  });

  it('--aplicar exige --respaldo (no hay uno por omisión); --revertir exige --respaldo y no admite --variantes', () => {
    expect(problemas([...base, '--aplicar'])).toContain('--aplicar exige --respaldo');
    expect(problemas(['--revertir', '--proyecto', PROY, '--tenant', 'comercio-uno'])).toContain('--revertir exige --respaldo');
    expect(problemas(['--revertir', '--proyecto', PROY, '--tenant', 'comercio-uno', '--variantes', 'venta-minima', '--respaldo', '/x'])).toContain('--revertir no admite --variantes');
  });

  it('la salvaguarda de proyecto: demo solo con emulador local; real solo de la lista blanca; producción con confirmación', () => {
    expect(mod.comprobarProyecto(PROY, {}).ok).toBe(false);
    expect(mod.comprobarProyecto(PROY, ENV_EMU)).toMatchObject({ ok: true, entorno: 'emulador' });
    expect(mod.comprobarProyecto('proyecto-ficticio-staging', ENV_REAL)).toMatchObject({ ok: true, entorno: 'staging' });
    expect(mod.comprobarProyecto('proyecto-ficticio-prod', ENV_REAL)).toMatchObject({ ok: true, entorno: 'produccion' });
    expect(mod.comprobarProyecto('otro-proyecto-real', ENV_REAL).ok).toBe(false);
    expect(mod.comprobarProyecto('proyecto-ficticio-prod', { ...ENV_REAL, FIRESTORE_EMULATOR_HOST: HOST }).ok).toBe(false);
    expect(mod.comprobarProyecto('Proyecto-Ficticio-Prod', ENV_REAL).ok).toBe(false);
    // Contra producción, --aplicar exige --confirmo-produccion igual al tenant; el respaldo va primero.
    const dir = nuevoDir();
    const prod = ['--proyecto', 'proyecto-ficticio-prod', '--tenant', 'comercio-uno', '--variantes', 'venta-minima', '--aplicar', '--respaldo', join(dir, 'r.json')];
    expect(mod.analizarArgumentos(prod, ENV_REAL).problemas?.join(' | ')).toContain('--confirmo-produccion');
    expect(mod.analizarArgumentos([...prod, '--confirmo-produccion', 'otro'], ENV_REAL).problemas?.join(' | ')).toContain('no coincide');
    expect(mod.analizarArgumentos([...prod, '--confirmo-produccion', 'comercio-uno'], ENV_REAL).ok).toBe(true);
    expect(mod.analizarArgumentos([...base, '--confirmo-produccion', 'comercio-uno'], ENV_EMU).problemas?.join(' | ')).toContain('solo se usa contra producción');
  });

  it('el id de un proyecto real nunca aparece en los problemas', () => {
    const r = mod.analizarArgumentos(['--proyecto', 'proyecto-ficticio-prod', '--tenant', 'comercio-uno', '--variantes', 'venta-minima', '--aplicar'], { ...ENV_REAL });
    expect((r.problemas ?? []).join(' ')).not.toContain('proyecto-ficticio-prod');
  });

  it('el respaldo: ruta absoluta, fuera del repositorio y nunca pisado', () => {
    expect(mod.comprobarRespaldo('relativo/r.json').ok).toBe(false);
    expect(mod.comprobarRespaldo(join(ADMIN, 'r.json')).motivo).toContain('repositorio');
    const dir = nuevoDir();
    const ruta = join(dir, 'r.json');
    expect(mod.comprobarRespaldo(ruta).ok).toBe(true);
    writeFileSync(ruta, '{}', { mode: 0o600 });
    expect(mod.comprobarRespaldo(ruta).motivo).toContain('nunca se pisa');
    expect(mod.comprobarRespaldo(ruta, { lectura: true }).ok).toBe(true);
    chmodSync(ruta, 0o644);
    expect(mod.comprobarRespaldo(ruta, { lectura: true }).motivo).toContain('0600');
  });
});

describe('E2. el seco no escribe; --aplicar guarda respaldo, escribe una vez y relee', () => {
  it('seco (por omisión): lee, dice qué cambiaría, sale 1 y no escribe', async () => {
    const b = baseDe(FICHA);
    const { codigo, salida } = await correr(cfgDe(), b);
    expect(codigo).toBe(1);
    expect(b.escrituras).toHaveLength(0);
    expect(salida).toContain('SECO');
    expect(salida).toContain('AUSENTE');
    expect(salida).toContain('venta-minima, solo-redireccion');
    expect(b.datos()).toEqual(FICHA);
  });

  it('el seco imprime el valor actual, consolaOculta y modulos, y no toca nada más', async () => {
    const b = baseDe({ ...FICHA, variantesAsistente: ['agenda-minima'], consolaOculta: ['horario'], modulos: { agenda: true } });
    const { codigo, salida } = await correr(cfgDe(), b);
    expect(codigo).toBe(1);
    expect(salida).toContain('«variantesAsistente» hoy');
    expect(salida).toContain('agenda-minima');
    expect(salida).toMatch(/«consolaOculta» \(solo lectura\)\s*: \["horario"\]/);
    expect(salida).toMatch(/«modulos» \(solo lectura\)\s*: \{"agenda":true\}/);
    expect(b.escrituras).toHaveLength(0);
  });

  it('una ficha que no existe: sale 1 y no escribe', async () => {
    const b = baseDe(null);
    expect((await correr(cfgDe({ aplicar: true, respaldo: rutaRespaldo() }), b)).codigo).toBe(1);
    expect(b.escrituras).toHaveLength(0);
  });

  it('--aplicar: respaldo 0600 con el valor previo (ausente), UNA escritura solo de variantesAsistente, con precondición, y relectura', async () => {
    const b = baseDe(FICHA);
    const ruta = rutaRespaldo();
    const { codigo, salida } = await correr(cfgDe({ aplicar: true, respaldo: ruta }), b);
    expect(codigo, salida).toBe(0);
    expect(b.escrituras).toHaveLength(1);
    expect(Object.keys(b.escrituras[0]!.campos)).toEqual(['variantesAsistente']);
    expect(b.escrituras[0]!.precondicion).toHaveProperty('lastUpdateTime');
    expect(b.datos()).toEqual({ ...FICHA, variantesAsistente: ['venta-minima', 'solo-redireccion'] });
    // Se abre UNA vez: el modo y el contenido salen del mismo descriptor (sin «comprobar y luego leer»).
    const fd = openSync(ruta, 'r');
    let texto: string;
    try {
      expect((fstatSync(fd).mode & 0o777).toString(8)).toBe('600');
      texto = readFileSync(fd, 'utf8');
    } finally {
      closeSync(fd);
    }
    const r = JSON.parse(texto);
    expect(r.previo).toEqual({ presente: false, valor: null });
    expect(JSON.stringify(r)).not.toContain('dato-sintetico');
    expect(salida).toContain('Escrito y releído');
  });

  it('es idempotente: la misma lista otra vez sale 0 sin escribir', async () => {
    const b = baseDe({ ...FICHA, variantesAsistente: ['venta-minima'] });
    const { codigo, salida } = await correr(cfgDe({ variantes: ['venta-minima'], aplicar: true, respaldo: rutaRespaldo() }), b);
    expect(codigo).toBe(0);
    expect(b.escrituras).toHaveLength(0);
    expect(salida).toContain('nada que hacer');
  });

  it('con respaldo previo ya existente en la ruta, no lo pisa ni escribe', async () => {
    const ruta = rutaRespaldo();
    writeFileSync(ruta, 'no-tocar', { mode: 0o600 });
    const b = baseDe(FICHA);
    const { codigo } = await correr(cfgDe({ aplicar: true, respaldo: ruta }), b);
    expect(codigo).toBe(2);
    expect(b.escrituras).toHaveLength(0);
    expect(readFileSync(ruta, 'utf8')).toBe('no-tocar');
  });

  it('un valor previo que no es una lista válida: no se escribe encima (no se podría restaurar con fidelidad)', async () => {
    for (const previo of ['venta-minima', ['inventado'], [], { 'venta-minima': true }]) {
      const b = baseDe({ ...FICHA, variantesAsistente: previo });
      const { codigo } = await correr(cfgDe({ aplicar: true, respaldo: rutaRespaldo() }), b);
      expect(codigo).toBe(2);
      expect(b.escrituras).toHaveLength(0);
    }
  });

  it('la precondición: si la ficha cambia entre la lectura y la escritura, no se escribe', async () => {
    const b = baseDe(FICHA, { cambiaAntesDeEscribir: true });
    const { codigo, salida } = await correr(cfgDe({ aplicar: true, respaldo: rutaRespaldo() }), b);
    expect(codigo).toBe(3);
    expect(b.escrituras).toHaveLength(0);
    expect(b.datos()).not.toHaveProperty('variantesAsistente');
    expect(salida).toContain('no se escribió nada');
  });

  it('otro comercio: el script solo toca la ficha del --tenant dado', async () => {
    const rutas: string[] = [];
    const b = baseDe(FICHA);
    const db = { ...b.db, doc: (r: string) => { rutas.push(r); return b.db.doc(); } };
    await mod.ejecutar(cfgDe({ tenant: 'otro-comercio', aplicar: true, respaldo: rutaRespaldo() }), { db, FieldValue: b.FieldValue, log: () => {} });
    expect(rutas.length).toBeGreaterThan(0);
    expect(rutas.every((r) => r === 'tenants/otro-comercio')).toBe(true);
  });
});

describe('E3. revertir', () => {
  it('restaura la AUSENCIA del campo (lo elimina) y es idempotente', async () => {
    const b = baseDe(FICHA);
    const ruta = rutaRespaldo();
    expect((await correr(cfgDe({ aplicar: true, respaldo: ruta }), b)).codigo).toBe(0);
    const rev = { revertir: true, respaldo: ruta, variantes: null };
    const seco = await correr(cfgDe({ ...rev }), b);
    expect(seco.codigo).toBe(1);
    expect(b.datos()).toHaveProperty('variantesAsistente');
    const real = await correr(cfgDe({ ...rev, aplicar: true }), b);
    expect(real.codigo, real.salida).toBe(0);
    expect(b.datos()).toEqual(FICHA);
    expect((await correr(cfgDe({ ...rev, aplicar: true }), b)).codigo).toBe(0);
  });

  it('restaura el valor previo cuando existía', async () => {
    const b = baseDe({ ...FICHA, variantesAsistente: ['venta-minima'] });
    const ruta = rutaRespaldo();
    expect((await correr(cfgDe({ variantes: ['venta-minima', 'agenda-minima'], aplicar: true, respaldo: ruta }), b)).codigo).toBe(0);
    expect(b.datos()?.['variantesAsistente']).toEqual(['venta-minima', 'agenda-minima']);
    expect((await correr(cfgDe({ revertir: true, aplicar: true, respaldo: ruta, variantes: null }), b)).codigo).toBe(0);
    expect(b.datos()?.['variantesAsistente']).toEqual(['venta-minima']);
  });

  it('la salida del revertir dice si restaura el valor previo o elimina la clave', async () => {
    const b1 = baseDe({ ...FICHA, variantesAsistente: ['agenda-minima'] });
    const r1 = rutaRespaldo();
    await correr(cfgDe({ variantes: ['venta-minima'], aplicar: true, respaldo: r1 }), b1);
    expect((await correr(cfgDe({ revertir: true, respaldo: r1, variantes: null }), b1)).salida).toContain('se RESTAURA el valor previo (agenda-minima)');
    const b2 = baseDe(FICHA);
    const r2 = rutaRespaldo();
    await correr(cfgDe({ aplicar: true, respaldo: r2 }), b2);
    expect((await correr(cfgDe({ revertir: true, respaldo: r2, variantes: null }), b2)).salida).toContain('se ELIMINA la clave');
  });

  it('no pisa un cambio ajeno: si la lista de hoy no es la que escribió el script, sale 2 sin escribir', async () => {
    const b = baseDe(FICHA);
    const ruta = rutaRespaldo();
    await correr(cfgDe({ aplicar: true, respaldo: ruta }), b);
    const antes = b.escrituras.length;
    (b.datos() as Record<string, unknown>)['variantesAsistente'] = ['agenda-minima'];
    const { codigo } = await correr(cfgDe({ revertir: true, aplicar: true, respaldo: ruta, variantes: null }), b);
    expect(codigo).toBe(2);
    expect(b.escrituras).toHaveLength(antes);
  });

  it('un respaldo de otro comercio o de otro entorno se rechaza', async () => {
    const b = baseDe(FICHA);
    const ruta = rutaRespaldo();
    await correr(cfgDe({ aplicar: true, respaldo: ruta }), b);
    expect(mod.leerRespaldo(ruta, { entorno: 'emulador', tenant: 'otro' }).motivo).toContain('otro comercio');
    expect(mod.leerRespaldo(ruta, { entorno: 'produccion', tenant: 'comercio-uno' }).motivo).toContain('otro entorno');
  });
});

describe('E4. el texto del script', () => {
  const f = sinComentarios(readFileSync(SCRIPT, 'utf8'));
  it('su única escritura a Firestore es `update` del campo variantesAsistente', () => {
    expect(f.match(/\.update\(/g)).toHaveLength(1);
    expect(f).toContain('await ref.update({ [CAMPO]: valor }, { lastUpdateTime: ultimaActualizacion });');
    expect(f).toContain("const CAMPO = 'variantesAsistente';");
    expect(f.replace(/FieldValue\.delete\(\)/g, '')).not.toMatch(/\.(set|create|delete|add)\(/);
    expect(f).not.toMatch(/\bbatch\b|runTransaction/);
  });
  it('el respaldo se abre sin pisar ni seguir enlaces (O_EXCL, O_NOFOLLOW) y no imprime el proyecto', () => {
    expect(f).toContain('constants.O_EXCL');
    expect(f).toContain('constants.O_NOFOLLOW');
    expect(f).not.toMatch(/console\.(log|error)\([^)]*proyecto\b(?!s)/);
  });
  it('importa la lista cerrada del mismo archivo que la consola', () => {
    expect(f).toContain("functions/src/central/campos-del-asistente.ts");
  });
});
