/** CRM externo: las rutas están cerradas a todo cliente (get, list, create, update, delete), contra el emulador. */
import { assertFails, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const aqui = dirname(fileURLToPath(import.meta.url));
const A = 'crmx-a';
const B = 'crmx-b';
let entorno: RulesTestEnvironment;

const claims = (tenants: Record<string, string>, proveedor = 'password') => ({
  nc: { t: tenants, v: 1 }, firebase: { sign_in_provider: proveedor, identities: {} }, email_verified: true,
});
const adminA = () => entorno.authenticatedContext('u-admin-a', claims({ [A]: 'admin' })).firestore();
const operA = () => entorno.authenticatedContext('u-oper-a', claims({ [A]: 'oper' })).firestore();
const adminB = () => entorno.authenticatedContext('u-admin-b', claims({ [B]: 'admin' })).firestore();
const propietario = () => entorno.authenticatedContext('u-novuchat', {
  nc: { t: {}, p: true, v: 1 }, firebase: { sign_in_provider: 'google.com', identities: {} }, email_verified: true,
}).firestore();
const sinSesion = () => entorno.unauthenticatedContext().firestore();

beforeAll(async () => {
  entorno = await initializeTestEnvironment({
    projectId: 'demo-novuchat-pruebas',
    firestore: {
      rules: readFileSync(join(aqui, '..', '..', '..', 'firestore.rules'), 'utf8'),
      host: '127.0.0.1',
      port: Number(process.env['FIRESTORE_EMULATOR_PORT'] ?? 8231),
    },
  });
});
afterAll(async () => { await entorno.cleanup(); });
beforeEach(async () => {
  await entorno.clearFirestore();
  await entorno.withSecurityRulesDisabled(async (ctx) => {
    const fs = ctx.firestore();
    await setDoc(doc(fs, 'tenants', A), { nombre: A, estado: 'activo', plan: 'crecimiento', modulos: ['crm-externo'] });
    await setDoc(doc(fs, `tenants/${A}/salidaCrm/e1`), { tipo: 'contact.seen', telefono: '59100000001' });
    await setDoc(doc(fs, `tenants/${A}/crmExterno/destino`), { keyId: 'clave-de-prueba-01', activo: true });
    await setDoc(doc(fs, `tenants/${A}/crmExterno/copiados`), { datos: '' });
    await setDoc(doc(fs, `tenants/${A}/crmExterno/apertura_u-admin-a`), { hora: 'x', aperturas: 20 });
    await setDoc(doc(fs, `tenants/${A}/retirosCrm/r1`), { estado: 'pendiente', eventId: 'x', telefono: '59100000001', intentos: 0 });
    await setDoc(doc(fs, 'plataforma/crmExterno'), { retiroActivo: false });
    await setDoc(doc(fs, 'crmClaves/clave-de-prueba-01'), { tenantId: A });
    await setDoc(doc(fs, `tenants/${A}/crmExterno/planilla`), { version: 1, hoja: 'Leads_CRM' });
    await setDoc(doc(fs, `tenants/${A}/crmExterno/replica`), { datos: '{}', fallasSeguidas: 0 });
  });
});

const RUTAS = [`tenants/${A}/salidaCrm/e1`, `tenants/${A}/crmExterno/destino`, `tenants/${A}/crmExterno/planilla`, `tenants/${A}/crmExterno/replica`,
  `tenants/${A}/crmExterno/copiados`, `tenants/${A}/crmExterno/apertura_u-admin-a`, `tenants/${A}/retirosCrm/r1`, 'crmClaves/clave-de-prueba-01'];
const COLECCIONES = [`tenants/${A}/salidaCrm`, `tenants/${A}/crmExterno`, `tenants/${A}/retirosCrm`, 'crmClaves'];
const quienes: [string, () => ReturnType<typeof adminA>][] = [
  ['el admin del comercio', adminA], ['el operador', operA], ['el propietario de NovuChat', propietario],
  ['un anónimo', sinSesion], ['el miembro de otro comercio', adminB],
];

describe('NIEGA: las rutas del CRM externo están cerradas', () => {
  for (const [nombre, ctx] of quienes) {
    for (const ruta of RUTAS) {
      it(`${nombre}: get, update y delete de ${ruta.split('/').slice(-2).join('/')}`, async () => {
        await assertFails(getDoc(doc(ctx(), ruta)));
        await assertFails(updateDoc(doc(ctx(), ruta), { activo: false }));
        await assertFails(deleteDoc(doc(ctx(), ruta)));
      });
      it(`${nombre}: create de ${ruta.split('/').slice(-2).join('/')} (documento nuevo)`, async () => {
        await assertFails(setDoc(doc(ctx(), `${ruta}-nuevo`), { tenantId: A, keyId: 'clave-de-prueba-02' }));
      });
    }
    it(`${nombre}: list de las colecciones`, async () => {
      for (const c of COLECCIONES) await assertFails(getDocs(collection(ctx(), c)));
      await assertFails(getDocs(collectionGroup(ctx(), 'retirosCrm')));
    });
  }
  for (const [nombre, ctx] of quienes) {
    it(`${nombre}: el interruptor del retiro no se escribe desde un cliente`, async () => {
      const ref = doc(ctx(), 'plataforma/crmExterno');
      await assertFails(updateDoc(ref, { retiroActivo: true }));
      await assertFails(setDoc(ref, { retiroActivo: true }));
      await assertFails(updateDoc(ref, { retiroDia: 1, retiroHora: 1 }));
      await assertFails(updateDoc(ref, { conteosDeRetiro: {} }));
      await assertFails(deleteDoc(ref));
    });
  }
});
