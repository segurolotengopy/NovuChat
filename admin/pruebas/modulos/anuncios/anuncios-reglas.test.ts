/** Módulo anuncios: el clic no lo lee nadie desde un cliente; los diarios, solo el admin de SU comercio (emulador). */
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, collectionGroup, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const aqui = dirname(fileURLToPath(import.meta.url));
const A = 'anun-a';
const B = 'anun-b';
let entorno: RulesTestEnvironment;

const claims = (tenants: Record<string, string>, proveedor = 'password') => ({
  nc: { t: tenants, v: 1 }, firebase: { sign_in_provider: proveedor, identities: {} }, email_verified: true,
});
const adminA = () => entorno.authenticatedContext('u-admin-a', claims({ [A]: 'admin' })).firestore();
const operA = () => entorno.authenticatedContext('u-oper-a', claims({ [A]: 'oper' })).firestore();
const adminB = () => entorno.authenticatedContext('u-admin-b', claims({ [B]: 'admin' })).firestore();
const ingestaA = () => entorno.authenticatedContext(`svc_${A}`, claims({ [A]: 'ingesta' }, 'custom')).firestore();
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
    for (const t of [A, B]) await setDoc(doc(fs, 'tenants', t), { nombre: t, estado: 'activo', plan: 'crecimiento', modulos: ['anuncios'] });
    await setDoc(doc(fs, `tenants/${A}/clicsDeAnuncio/c1`), { conversacionId: 'wa_59100000081', adId: '120000000000001' });
    await setDoc(doc(fs, `tenants/${A}/anunciosDiarios/2026-12-30`), { conversaciones: 1 });
  });
});

type Contexto = () => ReturnType<typeof adminA>;
const todos: [string, Contexto][] = [
  ['el admin del comercio', adminA], ['el operador', operA], ['el admin de otro comercio', adminB],
  ['la ingesta', ingestaA], ['el propietario de NovuChat', propietario], ['un anónimo', sinSesion],
];
const CLIC = `tenants/${A}/clicsDeAnuncio/c1`;
const DIA = `tenants/${A}/anunciosDiarios/2026-12-30`;

describe('NIEGA: clicsDeAnuncio está cerrado a todos', () => {
  it.each(todos)('%s', async (_n, ctx) => {
    await assertFails(getDoc(doc(ctx(), CLIC)));
    await assertFails(getDocs(collection(ctx(), `tenants/${A}/clicsDeAnuncio`)));
    await assertFails(getDocs(collectionGroup(ctx(), 'clicsDeAnuncio')));
    await assertFails(setDoc(doc(ctx(), `${CLIC}-nuevo`), { adId: '120000000000002' }));
    await assertFails(updateDoc(doc(ctx(), CLIC), { adId: '120000000000002' }));
    await assertFails(deleteDoc(doc(ctx(), CLIC)));
  });
});

describe('anunciosDiarios: lo lee solo el admin del comercio y nadie lo escribe', () => {
  it('el admin del comercio lo lee y lo lista', async () => {
    await assertSucceeds(getDoc(doc(adminA(), DIA)));
    await assertSucceeds(getDocs(collection(adminA(), `tenants/${A}/anunciosDiarios`)));
  });
  it('NIEGA la lectura al admin si el comercio no tiene el módulo', async () => {
    await entorno.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', A), { modulos: [] });
    });
    await assertFails(getDoc(doc(adminA(), DIA)));
    await assertFails(getDocs(collection(adminA(), `tenants/${A}/anunciosDiarios`)));
  });
  it('NIEGA la lectura al admin de un comercio dado de baja', async () => {
    await entorno.withSecurityRulesDisabled(async (ctx) => {
      await updateDoc(doc(ctx.firestore(), 'tenants', A), { estado: 'baja' });
    });
    await assertFails(getDoc(doc(adminA(), DIA)));
    await assertFails(getDocs(collection(adminA(), `tenants/${A}/anunciosDiarios`)));
  });
  it.each(todos.filter(([, c]) => c !== adminA))('NIEGA la lectura: %s', async (_n, ctx) => {
    await assertFails(getDoc(doc(ctx(), DIA)));
    await assertFails(getDocs(collection(ctx(), `tenants/${A}/anunciosDiarios`)));
  });
  it.each(todos)('NIEGA la escritura: %s', async (_n, ctx) => {
    await assertFails(setDoc(doc(ctx(), `tenants/${A}/anunciosDiarios/2026-12-31`), { conversaciones: 9 }));
    await assertFails(updateDoc(doc(ctx(), DIA), { conversaciones: 9 }));
    await assertFails(deleteDoc(doc(ctx(), DIA)));
  });
});
