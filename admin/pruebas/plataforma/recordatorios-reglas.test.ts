/**
 * REGLAS DE `/plataforma/recordatoriosConFecha`, PROBADAS NEGANDO (emulador).
 * No hay una regla propia: lo cubre la genérica `/plataforma/{documento}` (lee solo el propietario con Google; nadie escribe desde
 * el navegador). Esta prueba lo deja demostrado: si alguien afloja la genérica, el documento de recordatorios se abre y esto falla.
 * Lo escribe solo el script `recordatorios-con-fecha.mjs` (SDK Admin, que se salta las reglas).
 */
import { initializeTestEnvironment, assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { deleteDoc, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, it } from 'vitest';

const aqui = dirname(fileURLToPath(import.meta.url));
const REGLAS = readFileSync(join(aqui, '..', '..', 'firestore.rules'), 'utf8');
const PUERTO = Number(process.env['FIRESTORE_EMULATOR_PORT'] ?? 8231);
const RUTA = 'plataforma/recordatoriosConFecha';
let entorno: RulesTestEnvironment;

const claims = (tenants: Record<string, string>, propietario = false, proveedor = 'password') => ({
  nc: { t: tenants, ...(propietario ? { p: true } : {}), v: 1 },
  firebase: { sign_in_provider: proveedor, identities: {} },
  email_verified: true,
});

beforeAll(async () => {
  entorno = await initializeTestEnvironment({
    projectId: 'demo-novuchat-pruebas',
    firestore: { rules: REGLAS, host: '127.0.0.1', port: PUERTO },
  });
  await entorno.clearFirestore();
  await entorno.withSecurityRulesDisabled(async (c) => {
    await setDoc(doc(c.firestore(), RUTA), { items: { 'rec-uno': { que: 'Llave de prueba', vence: null, renovar: 'Rotarla', actualizadoEl: '2031-01-01' } } });
  });
});
afterAll(async () => { await entorno?.cleanup(); });

const propietario = () => entorno.authenticatedContext('u-novuchat', claims({}, true, 'google.com')).firestore();
const admin = () => entorno.authenticatedContext('u-admin', claims({ t1: 'admin' })).firestore();
const sinGoogle = () => entorno.authenticatedContext('u-n2', claims({}, true, 'password')).firestore();
const sinSesion = () => entorno.unauthenticatedContext().firestore();

describe('plataforma/recordatoriosConFecha', () => {
  it('el propietario con Google lee el documento (comportamiento de la regla genérica)', async () => {
    await assertSucceeds(getDoc(doc(propietario(), RUTA)));
  });
  it('un administrador de comercio, un propietario sin Google y un anónimo no leen', async () => {
    for (const db of [admin(), sinGoogle(), sinSesion()]) await assertFails(getDoc(doc(db, RUTA)));
  });
  it('nadie escribe desde el navegador, ni el propietario', async () => {
    for (const db of [propietario(), admin(), sinSesion()]) {
      await assertFails(setDoc(doc(db, 'plataforma/recordatoriosConFechaNuevo'), { items: {} }));
      await assertFails(setDoc(doc(db, RUTA), { items: {} }));
      await assertFails(updateDoc(doc(db, RUTA), { items: {} }));
      await assertFails(deleteDoc(doc(db, RUTA)));
    }
  });
});
