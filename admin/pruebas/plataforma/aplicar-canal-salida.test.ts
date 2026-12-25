/**
 * `scripts/plataforma/aplicar-canal-salida.mjs` — CAMBIA `rutasWhatsApp/{n}.canalSalida` de UN número. Contra el
 * emulador de Firestore, con el script como PROCESO y `ejecutar` en proceso para la carrera de la precondición.
 * Fichas y rutas sintéticas, proyecto `demo-*`.
 *
 * Se niega: alias de otro comercio, cero o dos rutas, ruta o ficha inactiva, cada una de las banderas de persona en
 * `true` (también al revertir), valor previo desconocido, producción sin confirmación, comercio excluido o no tocado,
 * un respaldo de otra ruta, comercio o entorno. Se afirma: seco no escribe, aplicar cambia SOLO `canalSalida` de esa
 * ruta y deja UNA auditoría (lote atómico), revertir restaura la ausencia sin pisar cambios ajenos, y ni la salida ni
 * el respaldo contienen el número.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { chmodSync, closeSync, fstatSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { entornoDelEmulador } from '../core/entorno-del-hijo.ts';

const aqui = dirname(fileURLToPath(import.meta.url));
const ADMIN = join(aqui, '..', '..');
const SCRIPT = join(ADMIN, 'scripts', 'plataforma', 'aplicar-canal-salida.mjs');
const PROYECTO = 'demo-novuchat-pruebas';
const HOST = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8281'}`;
process.env['FIRESTORE_EMULATOR_HOST'] = HOST;

const { initializeApp, getApps } = await import('firebase-admin/app');
const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
const app = getApps().find((a) => a.name === 'canal-salida') ?? initializeApp({ projectId: PROYECTO }, 'canal-salida');
const db = getFirestore(app);

type Cfg = Record<string, unknown>;
const mod = await import('../../scripts/plataforma/aplicar-canal-salida.mjs') as unknown as {
  analizarArgumentos: (argv: string[], env?: Record<string, string>, op?: Record<string, unknown>) => { ok: boolean; problemas?: string[]; cfg?: Cfg };
  ejecutar: (cfg: Cfg, deps: Record<string, unknown>) => Promise<number>;
  validarValor: (t: unknown) => { ok: boolean; valor?: string };
};
const base = await import('../../scripts/plataforma/aplicar-consola-conversaciones.mjs') as unknown as {
  comprobarRespaldo: (r: string, o?: Record<string, unknown>) => { ok: boolean; real?: string };
};

const dirs: string[] = [];
const nuevoDir = () => { const d = mkdtempSync(join('/tmp', 'canal-salida-')); chmodSync(d, 0o700); dirs.push(d); return d; };
afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const rutaRespaldo = () => join(nuevoDir(), 'respaldo.json');

let contador = 0;
const nuevoTenant = (p = 'prueba') => `${p}-${Date.now().toString(36)}-${contador++}`;
/** Id sintético de una ruta (hace de número): solo dígitos, irrepetible, y fácil de buscar en una salida. */
const nuevoNumero = () => `${'9'.repeat(4)}${Date.now()}${contador++}`;
const ALIAS = 'cliente99';
const FICHA = { nombre: 'Tienda Sintetica', estado: 'activo', consolaConversaciones: 'nueva', plan: 'impulso' };
const RUTA = { estado: 'activo', aliasSecreto: ALIAS, flujo: 'agenda', titularidad: 'novuchat' };

async function montar(t: string, ficha: Record<string, unknown> = {}, ruta: Record<string, unknown> = {}) {
  await db.doc(`tenants/${t}`).set({ ...FICHA, ...ficha });
  const n = nuevoNumero();
  await db.doc(`rutasWhatsApp/${n}`).set({ ...RUTA, tenantId: t, ...ruta });
  return n;
}
const rutaHoy = async (n: string) => db.doc(`rutasWhatsApp/${n}`).get();
const hora = async (n: string) => (await rutaHoy(n)).updateTime?.toMillis();
const auditorias = async (t: string) => (await db.collection(`tenants/${t}/auditoria`).get()).docs.map((d) => d.data());

const hijo = (args: string[], extra: Record<string, string> = {}) =>
  spawnSync(process.execPath, [SCRIPT, ...args], { env: entornoDelEmulador(HOST, extra), encoding: 'utf8' });
const args = (t: string, valor: string, extra: string[] = [], alias = ALIAS) =>
  ['--proyecto', PROYECTO, '--tenant', t, '--alias', alias, '--valor', valor, ...extra];
const aplicar = () => ['--aplicar', '--respaldo', rutaRespaldo()];
const revertir = (t: string, ruta: string, extra: string[] = [], alias = ALIAS) =>
  ['--revertir', '--respaldo', ruta, '--tenant', t, '--alias', alias, '--proyecto', PROYECTO, ...extra];
const leerTexto = (ruta: string) => {
  const fd = openSync(ruta, 'r');
  try { return { modo: fstatSync(fd).mode & 0o777, texto: readFileSync(fd, 'utf8') }; } finally { closeSync(fd); }
};

/** Se niega: salida 2, la ruta sin tocar y sin auditoría, en seco y aplicando. */
async function seNiega(t: string, numeros: string[], argv: (extra: string[]) => string[], motivo: RegExp) {
  const antes = await Promise.all(numeros.map(hora));
  const nAud = (await auditorias(t)).length;
  for (const extra of [[], aplicar()]) {
    const r = hijo(argv(extra));
    expect(r.status, r.stdout + r.stderr).toBe(2);
    expect(r.stdout + r.stderr).toMatch(motivo);
  }
  expect(await Promise.all(numeros.map(hora))).toEqual(antes);
  expect(await auditorias(t)).toHaveLength(nAud);
}

describe('argumentos (puros)', () => {
  const ENV_EMU = { FIRESTORE_EMULATOR_HOST: '127.0.0.1:1' };
  const ENV_REAL = { GCP_PROJECT_ID_STAGING: 'proyecto-ficticio-staging', GCP_PROJECT_ID_PROD: 'proyecto-ficticio-prod' };
  const problemas = (argv: string[], env: Record<string, string> = ENV_EMU) => {
    const r = mod.analizarArgumentos(argv, env);
    expect(r.ok, JSON.stringify(r)).toBe(false);
    return (r.problemas ?? []).join(' | ');
  };

  it('la invocación completa es válida y queda en seco', () => {
    const r = mod.analizarArgumentos(args('tienda-prueba', 'rele'), ENV_EMU);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(r.cfg).toMatchObject({ tenant: 'tienda-prueba', alias: ALIAS, valor: 'rele', aplicar: false, revertir: false, entorno: 'emulador' });
  });

  it('NEGATIVAS: --valor solo rele o graph; falta --alias; alias con forma inválida; un solo comercio', () => {
    for (const v of ['Rele', 'relé', 'GRAPH', 'true', '', 'rele,graph', '__proto__', ' graph']) {
      expect(problemas(args('tienda-prueba', v)), JSON.stringify(v)).toMatch(/--valor/);
    }
    expect(mod.validarValor(undefined).ok).toBe(false);
    expect(problemas(['--proyecto', PROYECTO, '--tenant', 'tienda-prueba', '--valor', 'rele'])).toContain('falta --alias');
    expect(problemas(args('tienda-prueba', 'rele', [], 'a/b'))).toContain('--alias inválido');
    expect(problemas(args('tienda-a,tienda-b', 'rele'))).toContain('UN solo comercio');
  });

  it('NEGATIVAS: comercio de COMERCIOS_NO_TOCADOS o de NOVUCHAT_TENANTS_EXCLUIDOS', () => {
    for (const t of ['rroca-ruben', 'platinum', 'platinum-2']) expect(problemas(args(t, 'rele')), t).toContain('COMERCIOS_NO_TOCADOS');
    expect(problemas(args('tienda-prueba', 'rele'), { ...ENV_EMU, NOVUCHAT_TENANTS_EXCLUIDOS: 'tienda-prueba' })).toContain('EXCLUIDO');
  });

  it('NEGATIVAS: producción sin confirmación; --aplicar sin --respaldo; --revertir con --valor', () => {
    const prod = ['--proyecto', 'proyecto-ficticio-prod', '--tenant', 'tienda-prueba', '--alias', ALIAS, '--valor', 'rele'];
    expect(problemas([...prod, ...aplicar()], ENV_REAL)).toContain('--confirmo-produccion');
    expect(problemas([...prod, '--confirmo-produccion', 'otra-tienda'], ENV_REAL)).toContain('no coincide');
    expect(mod.analizarArgumentos(prod, ENV_REAL).ok).toBe(true); // el seco no pide confirmación
    expect(problemas(args('tienda-prueba', 'rele', ['--aplicar']))).toContain('--aplicar exige --respaldo');
    expect(problemas(['--revertir', '--tenant', 'tienda-prueba', '--alias', ALIAS, '--proyecto', PROYECTO])).toContain('--revertir exige --respaldo');
    expect(problemas([...revertir('tienda-prueba', rutaRespaldo()), '--valor', 'rele'])).toContain('no admite --valor');
  });
});

describe('contra el emulador, como proceso', () => {
  it('el seco no escribe; aplicar cambia SOLO canalSalida de esa ruta y deja una auditoría; las otras rutas quedan idénticas; revertir restaura la ausencia', async () => {
    const t = nuevoTenant();
    const n = await montar(t);
    const hermana = nuevoNumero();
    await db.doc(`rutasWhatsApp/${hermana}`).set({ ...RUTA, tenantId: t, aliasSecreto: 'cliente98' });
    const otro = nuevoTenant();
    const ajena = await montar(otro); // mismo alias, otro comercio
    const antes = (await rutaHoy(n)).data();
    const quietas = [await hora(hermana), await hora(ajena)];
    const h0 = await hora(n);

    const seco = hijo(args(t, 'rele'));
    expect(seco.status, seco.stdout + seco.stderr).toBe(1);
    expect(seco.stdout).toContain('AUSENTE → rele');
    expect(await hora(n)).toBe(h0);
    expect(await auditorias(t)).toHaveLength(0);

    const ruta = rutaRespaldo();
    const ap = hijo(args(t, 'rele', ['--aplicar', '--respaldo', ruta]));
    expect(ap.status, ap.stdout + ap.stderr).toBe(0);
    expect((await rutaHoy(n)).data()).toEqual({ ...antes, canalSalida: 'rele' });
    expect([await hora(hermana), await hora(ajena)]).toEqual(quietas);
    expect((await db.doc(`tenants/${t}`).get()).data()).toEqual(FICHA);
    let a = await auditorias(t);
    expect(a).toHaveLength(1);
    expect(a[0]).toMatchObject({ accion: 'canal_salida_cambiado', anterior: null, nuevo: 'rele', origen: 'script', script: 'aplicar-canal-salida', entorno: 'emulador', operacion: 'aplicar' });
    expect(await auditorias(otro)).toHaveLength(0);

    const { modo, texto } = leerTexto(ruta);
    expect(modo.toString(8)).toBe('600');
    expect(JSON.parse(texto)).toMatchObject({ version: 1, campo: 'canalSalida', tenant: t, previo: { presente: false, valor: null }, escrito: 'rele' });
    expect(JSON.parse(texto).rutaSha256).toMatch(/^[0-9a-f]{64}$/);

    const otra = hijo(args(t, 'rele', aplicar()));
    expect(otra.status).toBe(0);
    expect(otra.stdout).toContain('nada que hacer');
    expect(await auditorias(t)).toHaveLength(1);

    const revSeco = hijo(revertir(t, ruta));
    expect(revSeco.status).toBe(1);
    expect((await rutaHoy(n)).get('canalSalida')).toBe('rele');
    const rev = hijo(revertir(t, ruta, ['--aplicar']));
    expect(rev.status, rev.stdout + rev.stderr).toBe(0);
    expect((await rutaHoy(n)).data()).toEqual(antes);
    a = await auditorias(t);
    expect(a).toHaveLength(2);
    expect(a.find((x) => x['operacion'] === 'revertir')).toMatchObject({ anterior: 'rele', nuevo: null });

    // Ni la salida, ni el respaldo, ni la auditoría contienen el número (ni la auditoría el alias).
    const todo = [seco, ap, otra, revSeco, rev].map((r) => r.stdout + r.stderr).join('') + texto + JSON.stringify(a);
    expect(todo).not.toContain(n);
    expect(JSON.stringify(a)).not.toContain(ALIAS);
  });

  it('de rele a graph, y revertir restaura rele', async () => {
    const t = nuevoTenant();
    const n = await montar(t, {}, { canalSalida: 'rele' });
    const ruta = rutaRespaldo();
    expect(hijo(args(t, 'graph', ['--aplicar', '--respaldo', ruta])).status).toBe(0);
    expect((await rutaHoy(n)).get('canalSalida')).toBe('graph');
    expect(hijo(revertir(t, ruta, ['--aplicar'])).status).toBe(0);
    expect((await rutaHoy(n)).get('canalSalida')).toBe('rele');
  });

  it('NEGATIVA: alias de otro comercio, y comercio sin ruta con ese alias (cero rutas)', async () => {
    const t = nuevoTenant();
    const n = await montar(t);
    const otro = nuevoTenant();
    const ajena = await montar(otro, {}, { aliasSecreto: 'cliente97' });
    await seNiega(t, [n, ajena], (e) => args(t, 'rele', e, 'cliente97'), /no tiene una ruta con ese alias/);
  });

  it('NEGATIVA: dos rutas del comercio con el mismo alias', async () => {
    const t = nuevoTenant();
    const n = await montar(t);
    const n2 = nuevoNumero();
    await db.doc(`rutasWhatsApp/${n2}`).set({ ...RUTA, tenantId: t });
    await seNiega(t, [n, n2], (e) => args(t, 'rele', e), /más de una ruta/);
  });

  it('NEGATIVA: ruta inactiva, ficha inactiva o inexistente, nombre de un comercio que no se toca', async () => {
    const t1 = nuevoTenant();
    const n1 = await montar(t1, {}, { estado: 'suspendido' });
    await seNiega(t1, [n1], (e) => args(t1, 'rele', e), /la ruta no está activa/);
    const t2 = nuevoTenant();
    const n2 = await montar(t2, { estado: 'suspendido' });
    await seNiega(t2, [n2], (e) => args(t2, 'rele', e), /el comercio no está activo/);
    const t3 = nuevoTenant();
    const n3 = await montar(t3);
    await db.doc(`tenants/${t3}`).delete();
    await seNiega(t3, [n3], (e) => args(t3, 'rele', e), /no existe la ficha/);
    expect((await db.doc(`tenants/${t3}`).get()).exists).toBe(false);
    const t4 = nuevoTenant();
    const n4 = await montar(t4, { nombre: 'Gimnasio Plátinum' });
    await seNiega(t4, [n4], (e) => args(t4, 'rele', e), /EXCLUIDO/);
  });

  it('NEGATIVA: cada bandera de persona en true, al aplicar y al revertir', async () => {
    for (const bandera of ['personaPuedeEscribir', 'personaPuedeEnviarMedios', 'personaPuedeRetomar']) {
      const t = nuevoTenant();
      const n = await montar(t, { [bandera]: true });
      await seNiega(t, [n], (e) => args(t, 'rele', e), new RegExp(bandera));

      const t2 = nuevoTenant();
      const n2 = await montar(t2);
      const ruta = rutaRespaldo();
      expect(hijo(args(t2, 'rele', ['--aplicar', '--respaldo', ruta])).status).toBe(0);
      await db.doc(`tenants/${t2}`).update({ [bandera]: true });
      const h = await hora(n2);
      for (const extra of [[], ['--aplicar']]) {
        const r = hijo(revertir(t2, ruta, extra));
        expect(r.status, r.stdout).toBe(2);
        expect(r.stdout).toContain(bandera);
      }
      expect(await hora(n2)).toBe(h);
      expect(await auditorias(t2)).toHaveLength(1);
    }
  });

  it('NEGATIVA: un valor previo desconocido no se pisa', async () => {
    for (const previo of ['RELE', '', true, null]) {
      const t = nuevoTenant();
      const n = await montar(t, {}, { canalSalida: previo });
      await seNiega(t, [n], (e) => args(t, 'rele', e), /valor desconocido/);
      expect((await rutaHoy(n)).get('canalSalida')).toBe(previo);
    }
  });

  it('NEGATIVA: revertir NO pisa un cambio ajeno', async () => {
    const t = nuevoTenant();
    const n = await montar(t);
    const ruta = rutaRespaldo();
    expect(hijo(args(t, 'rele', ['--aplicar', '--respaldo', ruta])).status).toBe(0);
    await db.doc(`rutasWhatsApp/${n}`).update({ canalSalida: 'graph' });
    const r = hijo(revertir(t, ruta, ['--aplicar']));
    expect(r.status).toBe(2);
    expect((await rutaHoy(n)).get('canalSalida')).toBe('graph');
    expect(await auditorias(t)).toHaveLength(1);
  });

  it('NEGATIVA: respaldo de otra ruta, de otro comercio o de otro entorno', async () => {
    const t = nuevoTenant();
    const n = await montar(t);
    const ruta = rutaRespaldo();
    expect(hijo(args(t, 'rele', ['--aplicar', '--respaldo', ruta])).status).toBe(0);

    const otro = nuevoTenant();
    const ajena = await montar(otro, {}, { canalSalida: 'rele' });
    const r1 = hijo(revertir(otro, ruta, ['--aplicar']));
    expect(r1.status).toBe(2);
    expect(r1.stdout).toContain('otro comercio');
    expect((await rutaHoy(ajena)).get('canalSalida')).toBe('rele');

    // Otra ruta del MISMO comercio.
    const hermana = nuevoNumero();
    await db.doc(`rutasWhatsApp/${hermana}`).set({ ...RUTA, tenantId: t, aliasSecreto: 'cliente98', canalSalida: 'rele' });
    const r2 = hijo(revertir(t, ruta, ['--aplicar'], 'cliente98'));
    expect(r2.status).toBe(2);
    expect(r2.stdout).toContain('otra ruta');
    expect((await rutaHoy(hermana)).get('canalSalida')).toBe('rele');

    const deProduccion = rutaRespaldo();
    writeFileSync(deProduccion, JSON.stringify({ ...JSON.parse(leerTexto(ruta).texto), entorno: 'produccion' }), { mode: 0o600 });
    const r3 = hijo(revertir(t, deProduccion, ['--aplicar']));
    expect(r3.status).toBe(2);
    expect(r3.stdout).toContain('otro entorno');
    expect((await rutaHoy(n)).get('canalSalida')).toBe('rele');
    expect(await auditorias(t)).toHaveLength(1);
  });

  it('NEGATIVA: carrera de lastUpdateTime (aplicar y revertir): ni campo ni auditoría', async () => {
    for (const enReversa of [false, true]) {
      const t = nuevoTenant();
      const n = await montar(t);
      const ruta = rutaRespaldo();
      if (enReversa) expect(hijo(args(t, 'rele', ['--aplicar', '--respaldo', ruta])).status).toBe(0);
      const n0 = (await auditorias(t)).length;
      const cfg: Cfg = {
        proyecto: PROYECTO, entorno: 'emulador', tenant: t, alias: ALIAS, valor: enReversa ? null : 'rele', aplicar: true, revertir: enReversa,
        respaldo: ruta, respaldoResuelto: base.comprobarRespaldo(ruta, { lectura: enReversa }).real ?? null,
      };
      const dbCarrera = {
        doc: db.doc.bind(db), batch: db.batch.bind(db), getAll: db.getAll.bind(db),
        collection: (nombre: string) => ({
          where: (campo: string, op: '==', valor: string) => ({
            get: async () => {
              const r = await db.collection(nombre).where(campo, op, valor).get();
              await db.doc(`rutasWhatsApp/${n}`).update({ otro: 'cambio-ajeno' });
              return r;
            },
          }),
        }),
      };
      const salida: string[] = [];
      const codigo = await mod.ejecutar(cfg, { db: dbCarrera, FieldValue, log: (x: string) => salida.push(x) });
      expect(codigo, salida.join('\n')).toBe(3);
      expect(salida.join('\n')).toContain('cambió entre la lectura y la escritura');
      expect((await rutaHoy(n)).get('canalSalida')).toBe(enReversa ? 'rele' : undefined);
      expect(await auditorias(t)).toHaveLength(n0);
    }
  });

  it('NEGATIVA: una bandera encendida ENTRE la comprobación y la escritura: la ruta vuelve a como estaba y sale con 3 (aplicar y revertir)', async () => {
    for (const enReversa of [false, true]) {
      for (const bandera of ['personaPuedeEscribir', 'personaPuedeEnviarMedios', 'personaPuedeRetomar']) {
        const t = nuevoTenant();
        const n = await montar(t);
        const ruta = rutaRespaldo();
        if (enReversa) expect(hijo(args(t, 'rele', ['--aplicar', '--respaldo', ruta])).status).toBe(0);
        const antes = (await rutaHoy(n)).data();
        const n0 = (await auditorias(t)).length;
        const cfg: Cfg = {
          proyecto: PROYECTO, entorno: 'emulador', tenant: t, alias: ALIAS, valor: enReversa ? null : 'rele', aplicar: true, revertir: enReversa,
          respaldo: ruta, respaldoResuelto: base.comprobarRespaldo(ruta, { lectura: enReversa }).real ?? null,
        };
        let lecturas = 0;
        const dbCarrera = {
          doc: db.doc.bind(db), batch: db.batch.bind(db), collection: db.collection.bind(db),
          getAll: async (...a: Parameters<typeof db.getAll>) => {
            lecturas += 1;
            if (lecturas === 2) await db.doc(`tenants/${t}`).update({ [bandera]: true });
            return db.getAll(...a);
          },
        };
        const salida: string[] = [];
        const codigo = await mod.ejecutar(cfg, { db: dbCarrera, FieldValue, log: (x: string) => salida.push(x) });
        expect(codigo, salida.join('\n')).toBe(3);
        expect(salida.join('\n')).toContain(bandera);
        expect(salida.join('\n')).not.toContain('Escrito y releído');
        expect(salida.join('\n')).not.toContain(n);
        expect((await rutaHoy(n)).data()).toEqual(antes);
        expect(await auditorias(t)).toHaveLength(n0 + 2); // el cambio y su deshacer
      }
    }
  });

  it('el texto del script: un solo lote (update del campo + create de la auditoría) y nunca imprime el id de la ruta', () => {
    const f = readFileSync(SCRIPT, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const escrituras = f.replaceAll('FieldValue.delete()', '').replace(/createHash\('sha256'\)\.update\(/g, '')
      .match(/\.(update|set|create|delete|add|batch|bulkWriter|runTransaction)\(/g) ?? [];
    expect(escrituras).toEqual(['.batch(', '.update(', '.create(']);
    expect(f).toContain('lote.update(ref, { [CAMPO]: valor }, { lastUpdateTime: ultimaActualizacion })');
    expect(f).not.toMatch(/log\([^\n]*(snap\.id|rutaId|ref\.path)/);
  });
});
