/** CRM externo: la simulación que cuenta qué pasaría al encender el retiro. Solo lectura. Teléfonos inventados. */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { entornoDelEmulador } from '../../core/entorno-del-hijo.ts';

const EMU = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['FIRESTORE_EMULATOR_HOST'] = EMU;
process.env['GCLOUD_PROJECT'] = 'demo-novuchat-pruebas';
const { analizarArgumentos, contar } = await import('../../../scripts/modulos/crm-externo/simular-retiros-logica.mjs');
const { huellaCorta, huellaDeTelefono } = await import('../../../functions/src/modulos/crm-externo/contrato.ts');
const { initializeApp, getApps } = await import('firebase-admin/app');
if (getApps().length === 0) initializeApp({ projectId: 'demo-novuchat-pruebas' });
const { getFirestore, Timestamp } = await import('firebase-admin/firestore');
const db = getFirestore();
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SCRIPT = join(RAIZ, 'scripts', 'modulos', 'crm-externo', 'simular-retiros.mjs');
const T = 'simular-retiros-a';
const DEMO = 'demo-novuchat-pruebas';
const tel = (n: number) => `5910000008${n}`;
const de = (ruta: string) => db.doc(`tenants/${T}/${ruta}`);
const limpiar = () => db.recursiveDelete(db.doc(`tenants/${T}`));
beforeEach(limpiar);
afterAll(limpiar);

describe('simular-retiros', () => {
  it('separa lo ya pedido, lo que consta copiado y lo que no; solo cantidades, y no escribe', async () => {
    for (const n of [1, 2, 3, 4, 5, 6]) await de(`conversaciones/wa_${tel(n)}`).set({ riesgoEn: Timestamp.now() });
    await de(`conversaciones/wa_${tel(7)}`).set({ nombreContacto: 'Sin Marca' });
    await de(`retirosCrm/${huellaDeTelefono(T, tel(1))}`).set({ estado: 'hecho' });
    await de('salidaCrm/x').set({ telefono: tel(2), estado: 'enviado' });
    await de('salidaCrm/y').set({ telefono: tel(6), estado: 'excluido' });
    await de('salidaCrm/z').set({ telefono: tel(5), pudoLlegar: true, noLlego: true });
    await de('crmExterno/copiados').set({ datos: huellaCorta(huellaDeTelefono(T, tel(3))) });
    await de('crmExterno/replica').set({ datos: JSON.stringify({ a: { r: 1, e: 1, n: 5, p: huellaDeTelefono(T, tel(4)) } }) });
    const foto = async () => JSON.stringify((await Promise.all((await db.doc(`tenants/${T}`).listCollections()).map((c) => c.get()))).flatMap((q) => q.docs.map((x) => [x.ref.path, x.updateTime.toMillis()])));
    const antes = await foto();
    expect(await contar(db, T)).toEqual({ retirados: 1, conConstancia: 3, sinConstancia: 2 });
    const r = spawnSync(process.execPath, [SCRIPT, '--proyecto', DEMO, '--tenant', T], { env: entornoDelEmulador(EMU), encoding: 'utf8' });
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/ 1 {2}con el retiro ya pedido[^]* 3 {2}los retira[^]* 2 {2}sin constancia/);
    expect(r.stdout + r.stderr).not.toMatch(/591000|simular-retiros-a/);
    expect(await foto()).toBe(antes);
  });
  it('NIEGA: CEAMI, opciones repetidas o desconocidas, y sin proyecto', () => {
    const ok = (a: string[]) => analizarArgumentos(a, { FIRESTORE_EMULATOR_HOST: EMU }).ok;
    expect(ok(['--proyecto', DEMO])).toBe(true);
    for (const a of [[], ['--proyecto', DEMO, '--tenant', 'ceami'], ['--proyecto', DEMO, '--proyecto', DEMO], ['--proyecto', DEMO, '--aplicar']]) expect(ok(a)).toBe(false);
  });
});

it('el índice de los retiros pendientes de todos los comercios está declarado', () => {
  const { fieldOverrides } = JSON.parse(readFileSync(join(RAIZ, 'firestore.indexes.json'), 'utf8')) as { fieldOverrides: Array<{ collectionGroup: string; fieldPath: string; indexes: unknown[] }> };
  const de_ = fieldOverrides.filter((x) => x.collectionGroup === 'retirosCrm');
  expect(de_.map((x) => x.fieldPath)).toEqual(['estado']);
  expect(de_[0]!.indexes).toEqual(expect.arrayContaining([{ order: 'ASCENDING', queryScope: 'COLLECTION_GROUP' }, { order: 'ASCENDING', queryScope: 'COLLECTION' }]));
});
