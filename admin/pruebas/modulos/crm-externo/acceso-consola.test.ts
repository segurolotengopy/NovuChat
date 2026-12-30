/** El interruptor de «Abrir CRM» por comercio y la dirección web: argumentos, seco, auditoría y salvaguardas. Emulador. */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { entornoDelEmulador } from '../../core/entorno-del-hijo.ts';

const EMU = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['FIRESTORE_EMULATOR_HOST'] = EMU;
const DEMO = 'demo-novuchat-pruebas';
process.env['GCLOUD_PROJECT'] = DEMO;
const { analizarArgumentos, ejecutar } = await import('../../../scripts/modulos/crm-externo/acceso-consola-logica.mjs');
const { initializeApp, getApps } = await import('firebase-admin/app');
if (getApps().length === 0) initializeApp({ projectId: DEMO });
const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
const db = getFirestore();
const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'scripts', 'modulos', 'crm-externo', 'acceso-consola.mjs');

const T = 'acceso-crm-a';
const WEB = 'https://crm.ejemplo.test';
const PROD = 'proyecto-prod-ficticio';
const ENV_REAL = { GCP_PROJECT_ID_STAGING: 'proyecto-staging-ficticio', GCP_PROJECT_ID_PROD: PROD };
const interruptor = async () => (await db.doc(`tenants/${T}/enlaces/crm-externo`).get()).data();
const auditoria = async () => (await db.collection(`tenants/${T}/auditoria`).get()).docs.map((d) => d.data());
const correr = async (...args: string[]) => {
  const a = analizarArgumentos(['--proyecto', DEMO, ...args], { FIRESTORE_EMULATOR_HOST: EMU });
  if (!a.ok) throw new Error(a.problemas.join(';'));
  const salida: string[] = [];
  return { codigo: await ejecutar(a.cfg, { db, FieldValue, log: (t: string) => salida.push(t) }), texto: salida.join('\n') };
};
const encender = ['--tenant', T, '--acceso', 'encender'];
const apagar = ['--tenant', T, '--acceso', 'apagar'];

const limpiar = async () => { await db.recursiveDelete(db.doc(`tenants/${T}`)); await db.doc('plataforma/crmExterno').delete(); };
beforeEach(async () => {
  await limpiar();
  await db.doc(`tenants/${T}`).set({ estado: 'activo' });
  await db.doc('plataforma/crmExterno').set({ urlBase: 'https://avisos.ejemplo.test', retiroActivo: true, urlWeb: WEB });
});
afterAll(limpiar);

describe('argumentos', () => {
  const ok = (args: string[], env: Record<string, string> = ENV_REAL) => analizarArgumentos(args, env).ok;
  it('contra producción, --aplicar exige la confirmación exacta de cada modo', () => {
    const acceso = ['--proyecto', PROD, ...encender];
    const url = ['--proyecto', PROD, '--url-web', WEB];
    expect(ok(acceso)).toBe(true);
    expect(ok([...acceso, '--aplicar'])).toBe(false);
    expect(ok([...acceso, '--aplicar', '--confirmo-produccion', 'otro'])).toBe(false);
    expect(ok([...acceso, '--aplicar', '--confirmo-produccion', T])).toBe(true);
    expect(ok([...url, '--aplicar', '--confirmo-produccion', T])).toBe(false);
    expect(ok([...url, '--aplicar', '--confirmo-produccion', 'crm-externo-url-web'])).toBe(true);
  });
  it('NIEGA: sin proyecto, ajeno, comercio excluido o mal formado, valor raro, modos mezclados, repetidas y sueltas', () => {
    for (const args of [
      encender, ['--proyecto', 'proyecto-ajeno-x', ...encender], ['--proyecto', PROD, '--tenant', 'ceami', '--acceso', 'encender'],
      ['--proyecto', PROD, '--tenant', 'a,b', '--acceso', 'encender'], ['--proyecto', PROD, '--tenant', T, '--acceso', 'si'], ['--proyecto', PROD, '--tenant', T],
      ['--proyecto', PROD, '--url-web', WEB, '--tenant', T], ['--proyecto', PROD, '--url-web', 'http://crm.ejemplo.test'], ['--proyecto', PROD, '--url-web', `${WEB}/p/algo`],
      ['--proyecto', PROD, ...encender, '--tenant', T], ['--proyecto', PROD, ...encender, 'suelto'], ['--proyecto', PROD, ...encender, '--rara'],
    ]) expect(ok(args), args.join(' ')).toBe(false);
    expect(JSON.stringify(analizarArgumentos(['--proyecto', 'proyecto-ajeno-x', '--url-web', 'http://secreta.test'], ENV_REAL))).not.toMatch(/ajeno-x|secreta/);
  });
  it('un comercio excluido sí se puede apagar', () => expect(ok(['--proyecto', PROD, '--tenant', 'ceami', '--acceso', 'apagar'])).toBe(true));
});

describe('contra el emulador', () => {
  it('seco no escribe; aplicar enciende y audita; repetir no cambia nada; apagar audita', async () => {
    expect((await correr(...encender)).codigo).toBe(1);
    expect(await interruptor()).toBeUndefined();
    expect((await correr(...encender, '--aplicar')).codigo).toBe(0);
    expect(await interruptor()).toEqual({ accesoConsola: true });
    expect((await correr(...encender, '--aplicar')).codigo).toBe(0);
    expect(await auditoria()).toMatchObject([{ accion: 'crm_externo_acceso_encendido', uid: 'script:acceso-consola' }]);
    await db.doc(`tenants/${T}`).set({ estado: 'suspendido' });
    await db.doc('plataforma/crmExterno').delete();
    expect((await correr(...apagar, '--aplicar')).codigo).toBe(0);
    expect(await interruptor()).toEqual({ accesoConsola: false });
    expect((await auditoria()).map((a) => a['accion']).sort()).toEqual(['crm_externo_acceso_apagado', 'crm_externo_acceso_encendido']);
  });
  it('NIEGA encender: comercio que no existe, no activo, o sin la dirección web', async () => {
    await db.doc('plataforma/crmExterno').set({ urlBase: WEB });
    expect((await correr(...encender, '--aplicar')).codigo).toBe(2);
    await db.doc('plataforma/crmExterno').set({ urlWeb: WEB });
    await db.doc(`tenants/${T}`).set({ estado: 'suspendido' });
    expect((await correr(...encender, '--aplicar')).codigo).toBe(2);
    await db.doc(`tenants/${T}`).delete();
    expect((await correr(...encender, '--aplicar')).codigo).toBe(2);
    expect(await interruptor()).toBeUndefined();
  });
  it('--url-web escribe solo su campo y no muestra la dirección', async () => {
    const r = await correr('--url-web', 'https://otra.ejemplo.test', '--aplicar');
    expect(r.codigo).toBe(0);
    expect(r.texto).not.toContain('otra.ejemplo.test');
    expect((await db.doc('plataforma/crmExterno').get()).data()).toMatchObject({ urlWeb: 'https://otra.ejemplo.test', urlBase: 'https://avisos.ejemplo.test', retiroActivo: true });
  });
  it('por la línea de comandos: uso 2, seco 1', () => {
    const lanzar = (...a: string[]) => spawnSync(process.execPath, [SCRIPT, ...a], { env: entornoDelEmulador(EMU), encoding: 'utf8' }).status;
    expect(lanzar()).toBe(2);
    expect(lanzar('--proyecto', DEMO, ...encender)).toBe(1);
  });
});
