/**
 * LAS REGLAS DE `config/crm` (miniCRM, PR-A). Se escriben NEGANDO: otro
 * comercio, el operador, los campos del servidor, los tipos y topes, el
 * módulo apagado y el comercio no operativo.
 */
import {
  assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, Timestamp, updateDoc } from 'firebase/firestore';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const aqui = dirname(fileURLToPath(import.meta.url));
const A = 'crm-a';
const B = 'crm-b';
const S = 'crm-suspendido';
const SIN = 'crm-sin-modulo';
let entorno: RulesTestEnvironment;

const claims = (tenants: Record<string, string>) => ({
  nc: { t: tenants, v: 1 }, firebase: { sign_in_provider: 'password', identities: {} }, email_verified: true,
});
const adminA = () => entorno.authenticatedContext('u-admin-a', claims({ [A]: 'admin' })).firestore();
const operA = () => entorno.authenticatedContext('u-oper-a', claims({ [A]: 'oper' })).firestore();
const adminB = () => entorno.authenticatedContext('u-admin-b', claims({ [B]: 'admin' })).firestore();
const operB = () => entorno.authenticatedContext('u-oper-b', claims({ [B]: 'oper' })).firestore();
const adminS = () => entorno.authenticatedContext('u-admin-s', claims({ [S]: 'admin' })).firestore();
const adminSin = () => entorno.authenticatedContext('u-admin-sin', claims({ [SIN]: 'admin' })).firestore();
const sello = (uid = 'u-admin-a') => ({ actualizadoPor: uid, actualizadoEn: serverTimestamp() });
const ruta = (t: string) => `tenants/${t}/config/crm`;
const valido = () => ({ activo: true, moneda: 'Bs', listas: { etapas: ['Nuevo', 'Contactado'], origenes: ['Anuncio'] }, ...sello() });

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
    for (const [t, estado] of [[A, 'activo'], [B, 'activo'], [S, 'suspendido']] as const) {
      await setDoc(doc(fs, 'tenants', t), { nombre: t, estado, plan: 'crecimiento', flujos: ['agendamiento'] });
    }
    // Con lista `modulos` que no incluye crm: no importa, el único interruptor es `config/crm.activo`.
    await setDoc(doc(fs, 'tenants', SIN), { nombre: SIN, estado: 'activo', plan: 'crecimiento', flujos: ['agendamiento'], modulos: ['agenda'] });
    await setDoc(doc(fs, ruta(A)), {
      activo: true, hoja: 'hoja-1', filaEncabezados: 1, mapaColumnas: { nombre: 'C' },
      cuentaServicio: 'crm-crm-a', recordatorios: { activo: false },
      actualizadoPor: 'seed', actualizadoEn: Timestamp.now(),
    });
  });
});

describe('config/crm: quién escribe', () => {
  it('el admin del comercio edita lo suyo, aunque el documento traiga campos del servidor', async () => {
    await assertSucceeds(updateDoc(doc(adminA(), ruta(A)), { moneda: 'USD', activo: false, ...sello() }));
  });
  it('el admin crea el documento si falta', async () => {
    await assertSucceeds(setDoc(doc(adminB(), ruta(B)), valido2('u-admin-b')));
  });
  it('NIEGA: otro comercio ni lee ni escribe', async () => {
    await assertFails(getDoc(doc(adminB(), ruta(A))));
    await assertFails(updateDoc(doc(adminB(), ruta(A)), { moneda: 'USD', ...sello('u-admin-b') }));
    await assertFails(setDoc(doc(adminB(), ruta(A)), valido2('u-admin-b')));
  });
  it('NIEGA: el operador lee pero no escribe', async () => {
    await assertSucceeds(getDoc(doc(operA(), ruta(A))));
    await assertFails(updateDoc(doc(operA(), ruta(A)), { moneda: 'USD', ...sello('u-oper-a') }));
  });
  it('NIEGA: sin sesión', async () => {
    const anon = entorno.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anon, ruta(A))));
    await assertFails(updateDoc(doc(anon, ruta(A)), { moneda: 'USD' }));
  });
  it('NIEGA: comercio suspendido no escribe', async () => {
    await assertFails(setDoc(doc(adminS(), ruta(S)), valido2('u-admin-s')));
  });
  it('un admin cuya lista de módulos NO incluye crm escribe igual (un solo interruptor)', async () => {
    await assertSucceeds(setDoc(doc(adminSin(), ruta(SIN)), valido2('u-admin-sin')));
  });
  it('create con activo:false entra (apagar es un dato)', async () => {
    await assertSucceeds(setDoc(doc(adminSin(), ruta(SIN)), { activo: false, ...sello('u-admin-sin') }));
  });
});

const valido2 = (uid: string) => ({ ...valido(), ...sello(uid) });

describe('config/crm: el comercio NO escribe los campos del servidor', () => {
  const casos: Record<string, unknown> = {
    hoja: 'otra-hoja', filaEncabezados: 2, mapaColumnas: { nombre: 'A' },
    cuentaServicio: 'crm-b', recordatorios: { activo: true },
  };
  for (const [campo, valor] of Object.entries(casos)) {
    it(`NIEGA editar ${campo}`, async () => {
      await assertFails(updateDoc(doc(adminA(), ruta(A)), { [campo]: valor, ...sello() }));
    });
    it(`NIEGA crear con ${campo}`, async () => {
      await assertFails(setDoc(doc(adminB(), ruta(B)), { ...valido2('u-admin-b'), [campo]: valor }));
    });
  }
  it('NIEGA una clave desconocida', async () => {
    await assertFails(updateDoc(doc(adminA(), ruta(A)), { token: 'x', ...sello() }));
  });
});

describe('config/crm: tipos y topes', () => {
  const malos: Array<[string, Record<string, unknown>]> = [
    ['activo no booleano', { activo: 'si' }],
    ['moneda no cadena', { moneda: 5 }],
    ['moneda vacía', { moneda: '' }],
    ['moneda de más de 5', { moneda: 'ABCDEF' }],
    ['listas no mapa', { listas: ['a'] }],
    ['listas con clave extra', { listas: { etapas: [], otra: [] } }],
    ['etapas no lista', { listas: { etapas: 'Nuevo' } }],
    ['etapas con 21', { listas: { etapas: Array.from({ length: 21 }, (_, i) => `e${i}`) } }],
    ['origenes con 21', { listas: { origenes: Array.from({ length: 21 }, (_, i) => `o${i}`) } }],
  ];
  for (const [nombre, parche] of malos) {
    it(`NIEGA ${nombre}`, async () => {
      await assertFails(updateDoc(doc(adminA(), ruta(A)), { ...parche, ...sello() }));
    });
  }
  it('NIEGA un sello que no es del que escribe', async () => {
    await assertFails(updateDoc(doc(adminA(), ruta(A)), { moneda: 'USD', actualizadoPor: 'otro', actualizadoEn: serverTimestamp() }));
  });
  it('el tope exacto (20) sí entra', async () => {
    await assertSucceeds(updateDoc(doc(adminA(), ruta(A)),
      { listas: { etapas: Array.from({ length: 20 }, (_, i) => `e${i}`) }, ...sello() }));
  });
});

// -----------------------------------------------------------------------------
// enlaces/minicrm — el enlace a la hoja (03/11/2026): solo lo lee el admin de ESE comercio; nadie lo escribe.
// -----------------------------------------------------------------------------
describe('enlaces/minicrm: quién lee y nadie escribe', () => {
  const enlace = (t: string) => `tenants/${t}/enlaces/minicrm`;
  const URL_HOJA = 'https://docs.google.com/spreadsheets/d/AbCdEfGhIjKlMnOpQrSt/edit';
  const propietarioNc = () => entorno.authenticatedContext('u-novuchat', {
    nc: { t: {}, v: 1, owner: true }, firebase: { sign_in_provider: 'google.com', identities: {} }, email_verified: true,
  }).firestore();
  beforeEach(async () => {
    await entorno.withSecurityRulesDisabled(async (ctx) => {
      for (const t of [A, B]) await setDoc(doc(ctx.firestore(), enlace(t)), { enlaceHoja: URL_HOJA });
    });
  });
  it('el admin del comercio lo lee', async () => {
    await assertSucceeds(getDoc(doc(adminA(), enlace(A))));
  });
  it('NIEGA: el operador del mismo comercio no lo lee (sí lee config/crm)', async () => {
    await assertFails(getDoc(doc(operA(), enlace(A))));
    await assertSucceeds(getDoc(doc(operA(), ruta(A))));
  });
  it('NIEGA: el admin de otro comercio no lo lee', async () => {
    await assertFails(getDoc(doc(adminB(), enlace(A))));
  });
  it('NIEGA: sin sesión no lo lee; el propietario de NovuChat tampoco desde la consola', async () => {
    await assertFails(getDoc(doc(entorno.unauthenticatedContext().firestore(), enlace(A))));
    await assertFails(getDoc(doc(propietarioNc(), enlace(A))));
  });
  it('NIEGA: ni su admin lista la colección enlaces (solo se lee el documento por su nombre)', async () => {
    await assertFails(getDocs(collection(adminA(), `tenants/${A}/enlaces`)));
  });
  it('NIEGA: nadie lo escribe desde un cliente — ni su admin, ni el de otro, ni el operador; ni crear, editar ni borrar', async () => {
    for (const db of [adminA(), operA(), adminB()]) {
      await assertFails(setDoc(doc(db, enlace(A)), { enlaceHoja: URL_HOJA }));
      await assertFails(updateDoc(doc(db, enlace(A)), { enlaceHoja: 'https://docs.google.com/spreadsheets/d/OtraHojaOtraHoja01' }));
      await assertFails(deleteDoc(doc(db, enlace(A))));
    }
    await entorno.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), enlace(SIN)), { enlaceHoja: URL_HOJA }); });
    await assertFails(setDoc(doc(adminSin(), enlace(SIN)), { enlaceHoja: URL_HOJA }));
  });
  it('NIEGA: el admin no puede colar el enlace en config/crm (campo del servidor, ni ese ni otro)', async () => {
    await assertFails(updateDoc(doc(adminA(), ruta(A)), { enlaceHoja: URL_HOJA, ...sello() }));
  });
});


// -----------------------------------------------------------------------------
// enlaces/manual-operador y enlaces/manual-admin — manuales de uso (10/11/2026).
// El operador lee SOLO el suyo; el admin lee los dos; nadie escribe desde un cliente.
// -----------------------------------------------------------------------------
describe('enlaces/manual-operador y enlaces/manual-admin: el operador NO ve el manual del admin', () => {
  const op = (t: string) => `tenants/${t}/enlaces/manual-operador`;
  const ad = (t: string) => `tenants/${t}/enlaces/manual-admin`;
  const URL_DOC = 'https://docs.google.com/document/d/AbCdEfGhIjKlMnOpQrSt/edit';
  beforeEach(async () => {
    await entorno.withSecurityRulesDisabled(async (ctx) => {
      for (const t of [A, B]) {
        await setDoc(doc(ctx.firestore(), op(t)), { enlace: URL_DOC });
        await setDoc(doc(ctx.firestore(), ad(t)), { enlace: URL_DOC });
      }
    });
  });
  it('el admin lee los dos; el operador lee el suyo', async () => {
    await assertSucceeds(getDoc(doc(adminA(), op(A))));
    await assertSucceeds(getDoc(doc(adminA(), ad(A))));
    await assertSucceeds(getDoc(doc(operA(), op(A))));
  });
  it('NIEGA: el operador no lee el manual del administrador', async () => {
    await assertFails(getDoc(doc(operA(), ad(A))));
  });
  it('NIEGA: otro comercio, sin sesión y el propietario de NovuChat no leen ninguno de los dos', async () => {
    const propietario = entorno.authenticatedContext('u-novuchat', {
      nc: { t: {}, v: 1, owner: true }, firebase: { sign_in_provider: 'google.com', identities: {} }, email_verified: true,
    }).firestore();
    for (const db of [adminB(), operB(), entorno.unauthenticatedContext().firestore(), propietario]) {
      await assertFails(getDoc(doc(db, op(A))));
      await assertFails(getDoc(doc(db, ad(A))));
    }
  });
  it('NIEGA: nadie escribe ninguno desde un cliente (ni su admin) y nadie lista la colección', async () => {
    for (const db of [adminA(), operA(), adminB()]) {
      for (const r of [op(A), ad(A)]) {
        await assertFails(setDoc(doc(db, r), { enlace: URL_DOC }));
        await assertFails(updateDoc(doc(db, r), { enlace: 'https://docs.google.com/document/d/OtroOtroOtroOtro1' }));
        await assertFails(deleteDoc(doc(db, r)));
      }
    }
    await assertFails(getDocs(collection(operA(), `tenants/${A}/enlaces`)));
  });
});

// -----------------------------------------------------------------------------
// enlaces/crm-externo — el interruptor de «Abrir CRM» (28/12/2026): lo lee solo el admin de ESE comercio; nadie lo escribe.
// -----------------------------------------------------------------------------
describe('enlaces/crm-externo: quién lee y nadie escribe', () => {
  const ruta0 = `tenants/${A}/enlaces/crm-externo`;
  const propietarioNc = () => entorno.authenticatedContext('u-novuchat', {
    nc: { t: {}, v: 1, p: true }, firebase: { sign_in_provider: 'google.com', identities: {} }, email_verified: true,
  }).firestore();
  const sinSesion = () => entorno.unauthenticatedContext().firestore();
  const sembrar = () => entorno.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), ruta0), { accesoConsola: false }); });
  it('el admin del comercio lo lee', async () => {
    await sembrar();
    await assertSucceeds(getDoc(doc(adminA(), ruta0)));
  });
  it('NIEGA: ni el operador, ni otro comercio, ni el propietario de NovuChat, ni sin sesión', async () => {
    await sembrar();
    for (const db of [operA(), adminB(), propietarioNc(), sinSesion()]) await assertFails(getDoc(doc(db, ruta0)));
  });
  it('NIEGA: nadie lo crea, lo enciende ni lo borra desde un cliente, tampoco su admin', async () => {
    const todos = [adminA(), operA(), adminB(), propietarioNc(), sinSesion()];
    for (const db of todos) await assertFails(setDoc(doc(db, ruta0), { accesoConsola: true }));
    await sembrar();
    for (const db of todos) {
      await assertFails(updateDoc(doc(db, ruta0), { accesoConsola: true }));
      await assertFails(deleteDoc(doc(db, ruta0)));
    }
  });
});
