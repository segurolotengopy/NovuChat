/** CRM externo: el script que anota el retiro de un contacto. Teléfonos inventados. */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { chmodSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { entornoDelEmulador } from '../../core/entorno-del-hijo.ts';

process.env['FIRESTORE_EMULATOR_HOST'] = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = 'demo-novuchat-pruebas';
const { analizarArgumentos, ejecutar, leerArchivoPrivado, obtenerTelefono, pedirSinEco, telefonoValido } = await import('../../../scripts/modulos/crm-externo/retirar-contacto-logica.mjs');
const { huellaDeTelefono, LOTE_POR_OMISION, siguienteLote } = await import('../../../functions/src/modulos/crm-externo/contrato.ts');
const { initializeApp, getApps } = await import('firebase-admin/app');
if (getApps().length === 0) initializeApp({ projectId: 'demo-novuchat-pruebas' });
const { getFirestore } = await import('firebase-admin/firestore');
const db = getFirestore();

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'scripts', 'modulos', 'crm-externo', 'retirar-contacto.mjs');
const EMU = process.env['FIRESTORE_EMULATOR_HOST']!;
const ENV = { FIRESTORE_EMULATOR_HOST: EMU };
const DEMO = 'demo-novuchat-pruebas';
const T = 'retirar-a';
const TEL = '59100000071';
const BASE = ['--proyecto', DEMO, '--tenant', T, '--cuando', 'lote'];
const DIR = mkdtempSync(join(tmpdir(), 'retirar-'));
const archivo = (nombre: string, texto: string, modo = 0o600) => {
  const ruta = join(DIR, nombre);
  writeFileSync(ruta, texto);
  chmodSync(ruta, modo);
  return ruta;
};
const constancias = async () => (await db.collection(`tenants/${T}/retirosCrm`).get()).docs;
const limpiar = async () => { await db.recursiveDelete(db.doc(`tenants/${T}`)); await db.doc('plataforma/crmExterno').delete(); };
beforeEach(async () => {
  await limpiar();
  await db.doc(`tenants/${T}`).set({ estado: 'activo', modulos: ['crm-externo'] });
  await db.doc(`tenants/${T}/crmExterno/destino`).set({ keyId: 'clave-de-prueba-01', activo: true });
  await db.doc('plataforma/crmExterno').set({ urlBase: 'https://crm.ejemplo.com', retiroActivo: true });
});
afterAll(async () => { await limpiar(); rmSync(DIR, { recursive: true, force: true }); });

describe('argumentos', () => {
  const ok = (a: string[]) => analizarArgumentos(a, ENV).ok;
  it('simula por omisión; aplicar exige la confirmación exacta del comercio', () => {
    expect(analizarArgumentos(BASE, ENV)).toMatchObject({ ok: true, cfg: { aplicar: false } });
    expect(ok([...BASE, '--aplicar'])).toBe(false);
    expect(ok([...BASE, '--aplicar', '--confirmo-comercio', 'otro-comercio'])).toBe(false);
    expect(ok([...BASE, '--aplicar', '--confirmo-comercio', T])).toBe(true);
  });
  it('NIEGA: sin decir cuándo sale', () => {
    expect(ok(BASE.slice(0, 4))).toBe(false);
    expect(ok([...BASE.slice(0, 4), '--cuando', 'ya'])).toBe(false);
    expect(ok([...BASE.slice(0, 4), '--cuando', 'proxima'])).toBe(true);
  });
  it('NIEGA: CEAMI, y un teléfono como argumento sin repetirlo', () => {
    expect(ok(['--proyecto', DEMO, '--tenant', 'ceami', '--cuando', 'lote'])).toBe(false);
    for (const a of [[...BASE, TEL], [...BASE, '--telefono', TEL], [...BASE, `--telefono=${TEL}`]]) {
      const r = analizarArgumentos(a, ENV);
      expect(r.ok).toBe(false);
      expect(JSON.stringify(r)).not.toContain(TEL);
    }
  });
});

describe('el teléfono', () => {
  it('estricto', () => {
    expect(telefonoValido(`+${TEL}\n`)).toBe(TEL);
    for (const x of ['', '71234567', '591 00000071', `${TEL}\n${TEL}`, '0591000000']) expect(telefonoValido(x), x).toBeNull();
  });
  it('NIEGA: permisos abiertos, enlaces, carpetas y archivos dentro del repositorio', () => {
    const bueno = archivo('bueno', `${TEL}\n`);
    expect(leerArchivoPrivado(bueno).trim()).toBe(TEL);
    symlinkSync(bueno, join(DIR, 'enlace'));
    for (const ruta of [archivo('abierto', TEL, 0o644), archivo('grupo', TEL, 0o640), join(DIR, 'enlace'), DIR, join(DIR, 'no-esta')]) expect(() => leerArchivoPrivado(ruta), ruta).toThrow();
    expect(() => leerArchivoPrivado(bueno, DIR)).toThrow(/repositorio/);
  });
  it('por la terminal: sin eco, dos veces; NIEGA si no coinciden o si no hay terminal', async () => {
    const terminal = () => {
      const crudo: boolean[] = [];
      const e = Object.assign(new EventEmitter(), { isTTY: true, setRawMode: (v: boolean) => { crudo.push(v); }, resume() {}, pause() {} });
      return { e, crudo };
    };
    const { e, crudo } = terminal();
    const visto: string[] = [];
    const p = pedirSinEco('Teléfono: ', e as never, { write: (t: string) => { visto.push(t); } } as never);
    e.emit('data', `9\u007f${TEL.slice(0, 5)}`);
    e.emit('data', `${TEL.slice(5)}\r`);
    expect(await p).toBe(TEL);
    expect(crudo).toEqual([true, false]);
    expect(visto.join('')).toBe('Teléfono: \n');
    await expect(pedirSinEco('x', { isTTY: false } as never)).rejects.toThrow(/terminal/);
    const dados = [TEL, '59100000072'];
    await expect(obtenerTelefono({}, async () => dados.shift()!)).rejects.toThrow(/no coinciden/);
  });
});

describe('contra el emulador', () => {
  const AHORA = 1_798_000_000_000;
  let salida = '';
  const correr = async (aplicar: boolean, telefono = TEL, cuando = 'lote') => {
    const lineas: string[] = [];
    const codigo = await ejecutar({ entorno: 'emulador', tenant: T, aplicar, cuando }, telefono, { db, ahora: () => AHORA, log: (t: string) => lineas.push(t) });
    salida = lineas.join('\n');
    expect(salida).not.toContain(telefono);
    return codigo;
  };
  it('simular no escribe; aplicar anota uno, idempotente; un retiro hecho no se reabre', async () => {
    expect(await correr(false)).toBe(1);
    expect(await constancias()).toHaveLength(0);
    expect(await correr(true)).toBe(0);
    const [d] = await constancias();
    expect(d!.id).toBe(huellaDeTelefono(T, TEL));
    expect(d!.data()).toMatchObject({ estado: 'pendiente', telefono: TEL });
    await d!.ref.update({ estado: 'hecho' });
    expect(await correr(true)).toBe(0);
    expect((await constancias()).map((x) => [x.get('estado'), x.get('eventId')])).toEqual([['hecho', d!.get('eventId')]]);
  });
  it('responde igual conste o no un retiro anterior, pendiente o hecho', async () => {
    const respuestas = async () => { const v: unknown[] = []; for (const a of [false, true]) { v.push(await correr(a), salida); } return v; };
    const nuevo = await respuestas();
    expect(await respuestas()).toEqual(nuevo);
    await (await constancias())[0]!.ref.update({ estado: 'hecho' });
    expect(await respuestas()).toEqual(nuevo);
  });
  it('en el lote o en la próxima pasada; el que espera se adelanta con el mismo id, uno ya vencido no se toca', async () => {
    await correr(true);
    const [uno] = await constancias();
    expect(uno!.get('saleEn').toMillis()).toBe(siguienteLote(AHORA, LOTE_POR_OMISION));
    await correr(true, TEL, 'proxima');
    const [dos] = await constancias();
    expect([dos!.get('saleEn').toMillis(), dos!.get('eventId')]).toEqual([AHORA, uno!.get('eventId')]);
    await dos!.ref.update({ saleEn: new Date(AHORA - 5) });
    await correr(true, TEL, 'proxima');
    expect((await constancias())[0]!.get('saleEn').toMillis()).toBe(AHORA - 5);
  });
  it('dos a la vez: un solo pedido, y los dos responden igual', async () => {
    expect(await Promise.all([correr(true), correr(true)])).toEqual([0, 0]);
    expect(await constancias()).toHaveLength(1);
  });
  it('en Argentina anota las dos formas', async () => {
    expect(await correr(true, '541100000001')).toBe(0);
    expect((await constancias()).map((x) => x.get('telefono')).sort()).toEqual(['541100000001', '5491100000001']);
  });
  it('NIEGA: interruptor apagado, comercio sin destino, sin módulo o inexistente', async () => {
    await db.doc('plataforma/crmExterno').update({ retiroActivo: false });
    expect(await correr(true)).toBe(2);
    await db.doc('plataforma/crmExterno').update({ retiroActivo: true });
    await db.doc(`tenants/${T}`).update({ modulos: [] });
    expect(await correr(true)).toBe(2);
    await db.doc(`tenants/${T}`).update({ modulos: ['crm-externo'] });
    await db.doc(`tenants/${T}/crmExterno/destino`).delete();
    expect(await correr(true)).toBe(2);
    await db.doc(`tenants/${T}`).delete();
    expect(await correr(true)).toBe(2);
    expect(await constancias()).toHaveLength(0);
  });
  it('el programa real, con el archivo: simula con 1 y aplica con 0, sin mostrar el teléfono', async () => {
    const real = (args: string[]) => spawnSync(process.execPath, [SCRIPT, ...BASE, '--archivo-telefono', archivo('tel', TEL), ...args], { env: entornoDelEmulador(EMU), encoding: 'utf8' });
    const seco = real([]);
    const hecho = real(['--aplicar', '--confirmo-comercio', T]);
    expect([seco.status, hecho.status]).toEqual([1, 0]);
    expect(seco.stdout + seco.stderr + hecho.stdout + hecho.stderr).not.toContain(TEL);
    expect(await constancias()).toHaveLength(1);
  });
});
