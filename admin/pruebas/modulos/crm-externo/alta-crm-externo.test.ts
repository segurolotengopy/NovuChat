/** CRM externo: el script de alta. Argumentos y lista blanca (puro) y las tres modalidades contra el emulador. */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { entornoDelEmulador } from '../../core/entorno-del-hijo.ts';

process.env['FIRESTORE_EMULATOR_HOST'] = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = 'demo-novuchat-pruebas';
const { analizarArgumentos, comprobarProyecto, ejecutar } = await import('../../../scripts/modulos/crm-externo/alta-crm-externo-logica.mjs');
const { initializeApp, getApps } = await import('firebase-admin/app');
if (getApps().length === 0) initializeApp({ projectId: 'demo-novuchat-pruebas' });
const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
const db = getFirestore();

const aqui = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(aqui, '..', '..', '..', 'scripts', 'modulos', 'crm-externo', 'alta-crm-externo.mjs');
const EMU = process.env['FIRESTORE_EMULATOR_HOST']!;
const ENV_EMU = { FIRESTORE_EMULATOR_HOST: EMU };
const DEMO = 'demo-novuchat-pruebas';
const STG = 'proyecto-staging-ficticio';
const PROD = 'proyecto-prod-ficticio';
const ENV_REAL = { GCP_PROJECT_ID_STAGING: STG, GCP_PROJECT_ID_PROD: PROD };
const T = 'alta-crm-a';
const OTRO = 'alta-crm-b';
const KEY = 'clave-de-prueba-01';

describe('argumentos y lista blanca (puro)', () => {
  const alta = ['--proyecto', DEMO, '--tenant', T, '--key-id', KEY];
  it('el emulador solo con demo-* y host local', () => {
    expect(comprobarProyecto(DEMO, ENV_EMU)).toEqual({ ok: true, entorno: 'emulador' });
    expect(comprobarProyecto(DEMO, {}).ok).toBe(false);
    expect(comprobarProyecto(DEMO, { FIRESTORE_EMULATOR_HOST: 'ejemplo.com:80' }).ok).toBe(false);
  });
  it('la lista blanca: staging, producción, ajeno, sin variables, iguales, con emulador puesto', () => {
    expect(comprobarProyecto(STG, ENV_REAL)).toEqual({ ok: true, entorno: 'staging' });
    expect(comprobarProyecto(PROD, ENV_REAL)).toEqual({ ok: true, entorno: 'produccion' });
    expect(comprobarProyecto('otro-proyecto-ajeno', ENV_REAL).ok).toBe(false);
    expect(comprobarProyecto(STG, {}).ok).toBe(false);
    expect(comprobarProyecto(STG, { GCP_PROJECT_ID_STAGING: STG, GCP_PROJECT_ID_PROD: STG }).ok).toBe(false);
    expect(comprobarProyecto(STG, { ...ENV_REAL, ...ENV_EMU }).ok).toBe(false);
    expect(comprobarProyecto(` ${STG}`, ENV_REAL).ok).toBe(false);
  });
  it('un alta válida', () => {
    const r = analizarArgumentos(alta, ENV_EMU);
    expect(r.ok).toBe(true);
    expect(r.cfg).toMatchObject({ modo: 'alta', tenant: T, keyId: KEY, aplicar: false, entorno: 'emulador' });
  });
  it('NIEGA: key-id y tenant mal formados, `--alias` ya no existe; opciones repetidas, sueltas y desconocidas', () => {
    expect(analizarArgumentos(['--proyecto', DEMO, '--tenant', T, '--key-id', 'corta'], ENV_EMU).ok).toBe(false);
    expect(analizarArgumentos(['--proyecto', DEMO, '--tenant', T, '--key-id', KEY, '--alias', 'crm00'], ENV_EMU).ok).toBe(false);
    expect(analizarArgumentos([...alta, '--alias', 'crm01'], ENV_EMU).ok).toBe(false);
    expect(analizarArgumentos(['--proyecto', DEMO, '--tenant', 'A,B', '--key-id', KEY], ENV_EMU).ok).toBe(false);
    expect(analizarArgumentos([...alta, '--tenant', OTRO], ENV_EMU).ok).toBe(false);
    expect(analizarArgumentos([...alta, 'suelto'], ENV_EMU).ok).toBe(false);
    expect(analizarArgumentos([...alta, '--inventada=x'], ENV_EMU).ok).toBe(false);
  });
  it('NIEGA: contra producción, --aplicar exige --confirmo-produccion igual al tenant', () => {
    const base = ['--proyecto', PROD, '--tenant', T, '--key-id', KEY];
    expect(analizarArgumentos(base, ENV_REAL).ok).toBe(true);
    expect(analizarArgumentos([...base, '--aplicar'], ENV_REAL).ok).toBe(false);
    expect(analizarArgumentos([...base, '--aplicar', '--confirmo-produccion', OTRO], ENV_REAL).ok).toBe(false);
    expect(analizarArgumentos([...base, '--aplicar', '--confirmo-produccion', T], ENV_REAL).ok).toBe(true);
    expect(analizarArgumentos([...alta, '--confirmo-produccion', T], ENV_EMU).ok).toBe(false);
  });
  it('NIEGA: los problemas no nombran el proyecto ni la dirección', () => {
    const r = analizarArgumentos(['--proyecto', 'proyecto-ajeno-secreto', '--url-base', 'http://crm.ejemplo.com'], ENV_REAL);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain('proyecto-ajeno-secreto');
    expect(JSON.stringify(r)).not.toContain('crm.ejemplo.com');
  });
  it('NIEGA: --url-base contra producción exige el literal crm-externo-url; otro valor se rechaza', () => {
    const base = ['--proyecto', PROD, '--url-base', 'https://crm.ejemplo.com'];
    expect(analizarArgumentos([...base, '--aplicar'], ENV_REAL).ok).toBe(false);
    for (const otro of ['crm-externo', T, 'CRM-EXTERNO-URL', 'crm-externo-url ']) {
      expect(analizarArgumentos([...base, '--aplicar', '--confirmo-produccion', otro], ENV_REAL).ok, otro).toBe(false);
    }
    expect(analizarArgumentos([...base, '--aplicar', '--confirmo-produccion', 'crm-externo-url'], ENV_REAL).ok).toBe(true);
    expect(analizarArgumentos([...base], ENV_REAL).ok).toBe(true);
  });
  it('url-base: valida con urlBaseValida y no se combina con tenant', () => {
    expect(analizarArgumentos(['--proyecto', DEMO, '--url-base', 'https://crm.ejemplo.com'], ENV_EMU).ok).toBe(true);
    for (const u of ['http://crm.ejemplo.com', 'https://127.0.0.1', 'https://crm.ejemplo.com/ruta']) {
      expect(analizarArgumentos(['--proyecto', DEMO, '--url-base', u], ENV_EMU).ok).toBe(false);
    }
    expect(analizarArgumentos(['--proyecto', DEMO, '--url-base', 'https://crm.ejemplo.com', '--tenant', T], ENV_EMU).ok).toBe(false);
  });
  it('revertir exige tenant y no admite key-id', () => {
    expect(analizarArgumentos(['--proyecto', DEMO, '--revertir', '--tenant', T], ENV_EMU).ok).toBe(true);
    expect(analizarArgumentos(['--proyecto', DEMO, '--revertir'], ENV_EMU).ok).toBe(false);
    expect(analizarArgumentos(['--proyecto', DEMO, '--revertir', '--tenant', T, '--key-id', KEY], ENV_EMU).ok).toBe(false);
  });
});

async function limpiar() {
  for (const t of [T, OTRO]) {
    await db.doc(`tenants/${t}/crmExterno/destino`).delete();
    await db.doc(`tenants/${t}`).delete();
  }
  await db.doc(`crmClaves/${KEY}`).delete();
  await db.doc('plataforma/crmExterno').delete();
}
const correr = async (args: string[]) => {
  const a = analizarArgumentos(['--proyecto', DEMO, ...args], ENV_EMU);
  if (!a.ok) throw new Error(a.problemas.join(';'));
  const salida: string[] = [];
  const codigo = await ejecutar(a.cfg, { db, FieldValue, log: (t: string) => salida.push(t) });
  return { codigo, texto: salida.join('\n') };
};
beforeEach(async () => {
  await limpiar();
  for (const t of [T, OTRO]) await db.doc(`tenants/${t}`).set({ nombre: t, estado: 'activo', modulos: [] });
});
afterAll(limpiar);

describe('contra el emulador', () => {
  const ALTA = ['--tenant', T, '--key-id', KEY];
  it('el modo seco no escribe y sale con 1', async () => {
    const r = await correr(ALTA);
    expect(r.codigo).toBe(1);
    expect((await db.doc(`crmClaves/${KEY}`).get()).exists).toBe(false);
    expect((await db.doc(`tenants/${T}/crmExterno/destino`).get()).exists).toBe(false);
  });
  it('--aplicar escribe la clave y el destino; repetir da 0 sin cambios', async () => {
    expect((await correr([...ALTA, '--aplicar'])).codigo).toBe(0);
    expect((await db.doc(`crmClaves/${KEY}`).get()).data()).toMatchObject({ tenantId: T });
    expect((await db.doc(`tenants/${T}/crmExterno/destino`).get()).data()).toMatchObject({ keyId: KEY, activo: true });
    expect((await correr(ALTA)).codigo).toBe(0);
  });
  it('NIEGA: un keyId de otro tenant sale con 2 y no escribe', async () => {
    await db.doc(`crmClaves/${KEY}`).set({ tenantId: OTRO });
    const r = await correr([...ALTA, '--aplicar']);
    expect(r.codigo).toBe(2);
    expect((await db.doc(`crmClaves/${KEY}`).get()).data()).toMatchObject({ tenantId: OTRO });
    expect((await db.doc(`tenants/${T}/crmExterno/destino`).get()).exists).toBe(false);
  });
  it('--revertir borra el destino y la clave de ese tenant, y no toca la de otro', async () => {
    await correr([...ALTA, '--aplicar']);
    expect((await correr(['--revertir', '--tenant', T, '--aplicar'])).codigo).toBe(0);
    expect((await db.doc(`crmClaves/${KEY}`).get()).exists).toBe(false);
    expect((await db.doc(`tenants/${T}/crmExterno/destino`).get()).exists).toBe(false);
    await db.doc(`crmClaves/${KEY}`).set({ tenantId: OTRO });
    await db.doc(`tenants/${T}/crmExterno/destino`).set({ keyId: KEY, activo: true });
    await correr(['--revertir', '--tenant', T, '--aplicar']);
    expect((await db.doc(`crmClaves/${KEY}`).get()).exists).toBe(true);
    expect((await db.doc(`tenants/${T}/crmExterno/destino`).get()).exists).toBe(false);
  });
  it('al cambiar la keyId se borra la clave anterior de ESE comercio y nunca la de otro', async () => {
    const NUEVA = 'clave-de-prueba-02';
    await correr([...ALTA, '--aplicar']);
    expect((await correr(['--tenant', T, '--key-id', NUEVA, '--aplicar'])).codigo).toBe(0);
    expect((await db.doc(`crmClaves/${KEY}`).get()).exists).toBe(false);
    expect((await db.doc(`crmClaves/${NUEVA}`).get()).data()).toMatchObject({ tenantId: T });
    expect((await db.doc(`tenants/${T}/crmExterno/destino`).get()).data()).toMatchObject({ keyId: NUEVA });
    // La clave anterior pertenece a otro comercio: no se borra.
    await db.doc(`crmClaves/${KEY}`).set({ tenantId: OTRO });
    await db.doc(`tenants/${T}/crmExterno/destino`).set({ keyId: KEY, activo: true });
    expect((await correr(['--tenant', T, '--key-id', NUEVA, '--aplicar'])).codigo).toBe(0);
    expect((await db.doc(`crmClaves/${KEY}`).get()).data()).toMatchObject({ tenantId: OTRO });
    await db.doc(`crmClaves/${NUEVA}`).delete();
  });
  it('un comercio inexistente sale con 2', async () => {
    expect((await correr(['--tenant', 'no-existe-nunca', '--key-id', KEY, '--aplicar'])).codigo).toBe(2);
  });
  it('--url-base escribe plataforma/crmExterno y la salida no imprime la dirección', async () => {
    const r1 = await correr(['--url-base', 'https://crm.ejemplo.com/']);
    expect(r1.codigo).toBe(1);
    expect((await db.doc('plataforma/crmExterno').get()).exists).toBe(false);
    const r2 = await correr(['--url-base', 'https://crm.ejemplo.com/', '--aplicar']);
    expect(r2.codigo).toBe(0);
    expect((await db.doc('plataforma/crmExterno').get()).data()?.['urlBase']).toBe('https://crm.ejemplo.com');
    expect(r1.texto + r2.texto).not.toContain('crm.ejemplo.com');
    expect((await correr(['--url-base', 'https://crm.ejemplo.com'])).codigo).toBe(0);
  });
  it('--retiro: seco, encender, sin cambios, apagar; no toca la dirección, ni la dirección al interruptor', async () => {
    const doc = async () => (await db.doc('plataforma/crmExterno').get()).data();
    await correr(['--url-base', 'https://crm.ejemplo.com', '--aplicar']);
    expect((await correr(['--retiro', 'apagar'])).codigo).toBe(0); // nace apagado
    expect((await correr(['--retiro', 'encender'])).codigo).toBe(1);
    expect((await doc())?.['retiroActivo']).toBeUndefined();
    expect((await correr(['--retiro', 'encender', '--aplicar'])).codigo).toBe(0);
    await correr(['--url-base', 'https://otro.ejemplo.com', '--aplicar']);
    expect(await doc()).toMatchObject({ urlBase: 'https://otro.ejemplo.com', retiroActivo: true });
    expect((await correr(['--retiro', 'apagar', '--aplicar'])).codigo).toBe(0);
    expect((await doc())?.['retiroActivo']).toBe(false);
  });
  it('--lote: escribe día y hora, sin tocar el interruptor; el de omisión no cambia nada', async () => {
    expect((await correr(['--lote', 'martes-04'])).codigo).toBe(0);
    expect((await correr(['--lote', 'viernes-22'])).codigo).toBe(1);
    expect((await correr(['--lote', 'viernes-22', '--aplicar'])).codigo).toBe(0);
    const d = (await db.doc('plataforma/crmExterno').get()).data()!;
    expect(d).toMatchObject({ retiroDia: 5, retiroHora: 22 });
    expect(d['retiroActivo']).toBeUndefined();
    for (const x of ['martes', 'martes-24', 'martes-4', 'Martes-04', 'hoy-04']) expect(analizarArgumentos(['--proyecto', DEMO, '--lote', x], ENV_EMU).ok, x).toBe(false);
    expect(analizarArgumentos(['--proyecto', DEMO, '--lote', 'martes-04', '--tenant', T], ENV_EMU).ok).toBe(false);
    expect(analizarArgumentos(['--proyecto', PROD, '--lote', 'martes-04', '--aplicar'], ENV_REAL).ok).toBe(false);
    expect(analizarArgumentos(['--proyecto', PROD, '--lote', 'martes-04', '--aplicar', '--confirmo-produccion', 'crm-externo-lote'], ENV_REAL).ok).toBe(true);
  });
  it('--revertir con retiros pendientes se niega, salvo que se confirme cuántos; nunca borra el pedido', async () => {
    await correr([...ALTA, '--aplicar']);
    const retiros = db.collection(`tenants/${T}/retirosCrm`);
    await retiros.doc('uno').set({ estado: 'pendiente', telefono: '59100000041' });
    await retiros.doc('dos').set({ estado: 'hecho' });
    const base = ['--revertir', '--tenant', T];
    const destino = async () => (await db.doc(`tenants/${T}/crmExterno/destino`).get()).exists;
    for (const x of [[...base], [...base, '--aplicar'], [...base, '--aplicar', '--confirmo-pendientes', '2']]) {
      const r = await correr(x);
      expect(r.codigo).toBe(2);
      expect(r.texto).not.toContain('59100000041');
    }
    expect(await destino()).toBe(true);
    expect((await correr([...base, '--aplicar', '--confirmo-pendientes', '1'])).codigo).toBe(0);
    expect(await destino()).toBe(false);
    expect((await retiros.doc('uno').get()).get('telefono')).toBe('59100000041');
    await db.recursiveDelete(retiros);
    expect(analizarArgumentos(['--proyecto', DEMO, ...ALTA, '--confirmo-pendientes', '1'], ENV_EMU).ok).toBe(false);
  });
  it('NIEGA: --retiro con otro valor, combinado, o contra producción sin su literal', () => {
    expect(analizarArgumentos(['--proyecto', DEMO, '--retiro', 'si'], ENV_EMU).ok).toBe(false);
    expect(analizarArgumentos(['--proyecto', DEMO, '--retiro', 'encender', '--tenant', T], ENV_EMU).ok).toBe(false);
    const prod = ['--proyecto', PROD, '--retiro', 'encender', '--aplicar'];
    expect(analizarArgumentos(prod, ENV_REAL).ok).toBe(false);
    expect(analizarArgumentos([...prod, '--confirmo-produccion', 'crm-externo-url'], ENV_REAL).ok).toBe(false);
    expect(analizarArgumentos([...prod, '--confirmo-produccion', 'crm-externo-retiro'], ENV_REAL).ok).toBe(true);
  });
  it('el programa real: sin argumentos sale con 2; en seco contra el emulador sale con 1 y no imprime la dirección', () => {
    const sin = spawnSync(process.execPath, [SCRIPT], { env: entornoDelEmulador(EMU), encoding: 'utf8' });
    expect(sin.status).toBe(2);
    const seco = spawnSync(process.execPath, [SCRIPT, '--proyecto', DEMO, '--url-base', 'https://crm.ejemplo.com'], { env: entornoDelEmulador(EMU), encoding: 'utf8' });
    expect(seco.status).toBe(1);
    expect(seco.stdout + seco.stderr).not.toContain('crm.ejemplo.com');
    expect(seco.stdout).toContain('emulador');
  });
});

describe('planilla, excluidos y comercio fuera de la réplica', () => {
  const DIR = mkdtempSync(join(tmpdir(), 'alta-crm-'));
  const MAPA = join(aqui, '..', '..', '..', 'scripts', 'datos', 'shady-curi', 'shady-curi.json');
  const EXCLUIDOS = join(DIR, 'excluidos.txt');
  writeFileSync(EXCLUIDOS, '+59100000031\n59100000032\n');
  const salida: string[] = [];
  const correr = async (args: string[]) => {
    const r = analizarArgumentos(['--proyecto', DEMO, ...args], ENV_EMU);
    if (!r.ok) return 2;
    return ejecutar(r.cfg, { db, FieldValue, log: (t: string) => salida.push(t) });
  };
  const doc = async (n: string) => (await db.doc(`tenants/${T}/crmExterno/${n}`).get()).data();
  beforeEach(async () => {
    await db.doc(`tenants/${T}`).set({ estado: 'activo' });
    for (const n of ['destino', 'planilla', 'replica']) await db.doc(`tenants/${T}/crmExterno/${n}`).delete();
    await db.doc(`crmClaves/${KEY}`).delete();
  });

  it('seco no escribe; aplicar guarda el mapa sin el diagnóstico; repetir no cambia', async () => {
    expect(await correr(['--tenant', T, '--planilla', MAPA])).toBe(1);
    expect(await doc('planilla')).toBeUndefined();
    expect(await correr(['--tenant', T, '--planilla', MAPA, '--aplicar'])).toBe(0);
    const p = (await doc('planilla'))!;
    expect(p['hoja']).toBe('Leads_CRM');
    expect(Object.keys(p['columnas'])).not.toContain('diagnostico');
    expect(Object.values(p['columnas'] as Record<string, { letra: string }>).map((c) => c.letra)).not.toContain('V');
    expect(p['campoDeEtapa']).toBe('quePidio');
    expect(await correr(['--tenant', T, '--planilla', MAPA])).toBe(0);
  });
  it('los excluidos se guardan y un alta repetida sin el archivo los conserva; no se imprimen', async () => {
    const alta = ['--tenant', T, '--key-id', KEY, '--aplicar'];
    expect(await correr([...alta, '--excluidos', EXCLUIDOS])).toBe(0);
    expect((await doc('destino'))!['telefonosExcluidos']).toEqual(['59100000031', '59100000032']);
    expect(await correr(['--tenant', T, '--key-id', KEY, '--aplicar'])).toBe(0);
    expect((await doc('destino'))!['telefonosExcluidos']).toEqual(['59100000031', '59100000032']);
    expect(salida.join('\n')).not.toContain('59100000031');
  });
  it('revertir borra destino, clave, planilla y las marcas de la réplica', async () => {
    await correr(['--tenant', T, '--planilla', MAPA, '--aplicar']);
    await correr(['--tenant', T, '--key-id', KEY, '--aplicar']);
    await db.doc(`tenants/${T}/crmExterno/replica`).set({ datos: '{}' });
    // (sin revisiones usadas, el documento se borra entero)
    expect(await correr(['--revertir', '--tenant', T, '--aplicar'])).toBe(0);
    expect(await doc('destino')).toBeUndefined();
    expect(await doc('planilla')).toBeUndefined();
    expect(await doc('replica')).toBeUndefined();
  });
  it('revertir conserva solo `revBase`, con la mayor revisión usada, y repetirlo no cambia nada', async () => {
    await correr(['--tenant', T, '--key-id', KEY, '--aplicar']);
    await db.doc(`tenants/${T}/crmExterno/replica`).set({ revBase: 3, datos: JSON.stringify({ a: { r: 7 }, b: { r: 2 } }), conteos: {} });
    expect(await correr(['--revertir', '--tenant', T, '--aplicar'])).toBe(0);
    expect(await doc('replica')).toEqual({ revBase: 7 });
    expect(await correr(['--revertir', '--tenant', T])).toBe(0);
  });
  it('NIEGA: CEAMI, un archivo ilegible y un mapa inválido', async () => {
    for (const t of ['ceami', 'ceami-demo']) {
      expect(analizarArgumentos(['--proyecto', DEMO, '--tenant', t, '--planilla', MAPA], ENV_EMU).ok).toBe(false);
      expect(analizarArgumentos(['--proyecto', DEMO, '--tenant', t, '--key-id', KEY], ENV_EMU).ok).toBe(false);
    }
    expect(await correr(['--tenant', T, '--planilla', join(DIR, 'no-esta.json')])).toBe(2);
    expect(await correr(['--tenant', T, '--planilla', EXCLUIDOS])).toBe(2);
    rmSync(DIR, { recursive: true, force: true });
  });
});
