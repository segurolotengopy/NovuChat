/**
 * `encolarMensajeDelSistema` (B1, 30/11/2026): el autor `sistema` en la cola de «Salida de persona», ESCRITO NEGANDO.
 * Dos comercios ficticios, teléfonos con seis ceros, el reloj y el timbre por parámetro.
 * Firestore: el emulador (puerto `FIRESTORE_EMULATOR_PORT`, 8231 por defecto).
 */
import {
  assertFails, initializeTestEnvironment, type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc as docCliente, setDoc as escribirDoc, Timestamp as TsCliente } from 'firebase/firestore';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROYECTO = 'demo-novuchat-pruebas';
process.env['FIRESTORE_EMULATOR_HOST'] = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = PROYECTO;

await import('../../functions/src/index.ts'); // inicializa la app de Admin
const { getFirestore, Timestamp } = await import('firebase-admin/firestore');
const { encolarMensajeDelSistema } = await import('../../functions/src/core/conversacion/encolarMensajeDelSistema.ts');
const { reclamarSalida } = await import('../../functions/src/core/conversacion/reclamarSalidaPersona.ts');
const { confirmarSalida } = await import('../../functions/src/core/conversacion/confirmarSalidaPersona.ts');
const db = getFirestore();
const aqui = dirname(fileURLToPath(import.meta.url));

const A = 'tienda-a';
const TEL = '59100000001';
const CONV = `wa_${TEL}`;
const NUMERO = '1000000701';
const AHORA = Date.UTC(2026, 10, 30, 15, 0, 0);
const MIN = 60_000;
const HORA = 3_600_000;
const ts = (ms: number) => Timestamp.fromMillis(ms);
const CLAVE = `aviso-agotado-ped1-${Date.UTC(2025, 10, 30, 15)}`; // sin literales de 10+ dígitos (repo público)
const RUTA = { phoneNumberId: NUMERO, tenantId: A, flujo: 'venta', estado: 'activo' } as const;
const refMsg = (clave = CLAVE) => db.doc(`tenants/${A}/conversaciones/${CONV}/mensajes/${clave}`);
const mensajes = async () => (await db.collection(`tenants/${A}/conversaciones/${CONV}/mensajes`).get()).docs;
const periodo = new Date(AHORA).toISOString().slice(0, 7);
const contador = async () => (await db.doc(`tenants/${A}/metricas/${periodo}`).get()).get('mensajesPersona') ?? 0;
let timbres = 0;
const timbre = async () => { timbres += 1; return true; };
const datos = (o: Record<string, unknown> = {}) => ({ tenantId: A, conversacionId: CONV, texto: 'Tu pedido tiene un producto agotado.', clave: CLAVE, ...o });
const encolar = (o: Record<string, unknown> = {}, ahoraMs = AHORA) => encolarMensajeDelSistema(db, datos(o) as never, { ahoraMs, tocarTimbre: timbre });

beforeEach(async () => {
  await db.recursiveDelete(db.doc(`tenants/${A}`));
  for (const d of await db.collection('rutasWhatsApp').listDocuments()) await d.delete();
  await db.doc(`tenants/${A}`).set({ nombre: A, estado: 'activo' });
  await db.doc(`tenants/${A}/conversaciones/${CONV}`).set({
    telefono: TEL, canal: 'whatsapp', ultimoMensaje: 'Hola', phoneNumberId: NUMERO, ultimoEntranteEn: ts(AHORA - 10 * MIN),
    turno: { responde: 'asistente' },
  });
  await db.doc(`rutasWhatsApp/${NUMERO}`).set({ tenantId: A, estado: 'activo', aliasSecreto: 'cliente09', flujo: 'venta' });
  timbres = 0;
});

describe('encolarMensajeDelSistema: lo que sí', () => {
  it('crea un mensaje `sistema` pendiente, de texto, con destino de la conversación, y toca el timbre una vez', async () => {
    const r = await encolar();
    expect(r).toEqual({ ok: true, mensajeId: CLAVE, repetido: false, timbre: 'ok' });
    expect(timbres).toBe(1);
    const [m] = await mensajes();
    expect(m!.data()).toMatchObject({ direccion: 'saliente', tipo: 'text', autor: 'sistema', estadoEnvio: 'pendiente', to: TEL, phoneNumberId: NUMERO, tenantId: A });
    expect((await db.doc(`tenants/${A}/conversaciones/${CONV}`).get()).get('ultimoSalientePersonaEn')).toBeUndefined();
  });

  it('el consumidor existente lo reclama como texto, y al confirmarse `aceptado` suma UNA vez a mensajesPersona (sin contador nuevo)', async () => {
    await encolar();
    const rec = await reclamarSalida(RUTA as never, db, AHORA + 10_000, true, true);
    expect(rec.mensajes).toHaveLength(1);
    expect(rec.mensajes[0]).toMatchObject({ mensajeId: CLAVE, conversacionId: CONV, tipo: 'text', to: TEL, texto: 'Tu pedido tiene un producto agotado.' });
    expect(await contador()).toBe(0);
    const c = await confirmarSalida(RUTA as never, { mensajeId: CLAVE, conversacionId: CONV, resultado: 'aceptado', idMeta: 'wamid.ABC' }, db, AHORA + 12_000);
    expect(c).toEqual({ codigo: 200, estado: 'aceptado' });
    expect(await contador()).toBe(1);
    // repetir la confirmación no cuenta dos veces
    await confirmarSalida(RUTA as never, { mensajeId: CLAVE, conversacionId: CONV, resultado: 'aceptado', idMeta: 'wamid.ABC' }, db, AHORA + 13_000);
    expect(await contador()).toBe(1);
  });

  it('un `rechazado` no cuenta', async () => {
    await encolar();
    await reclamarSalida(RUTA as never, db, AHORA + 10_000, true, true);
    await confirmarSalida(RUTA as never, { mensajeId: CLAVE, conversacionId: CONV, resultado: 'rechazado', codigo: '131047', reintentable: false }, db, AHORA + 12_000);
    expect(await contador()).toBe(0);
  });
});

describe('encolarMensajeDelSistema: lo que NO', () => {
  it('clave repetida con el mismo texto: un solo documento y un solo timbre', async () => {
    await encolar();
    const r = await encolar();
    expect(r).toMatchObject({ ok: true, repetido: true });
    expect(await mensajes()).toHaveLength(1);
    expect(timbres).toBe(1);
  });

  it('clave repetida con otro texto: se rechaza y no cambia lo guardado', async () => {
    await encolar();
    const r = await encolar({ texto: 'Otro texto distinto.' });
    expect(r).toMatchObject({ ok: false, motivo: 'clave_usada' });
    expect((await refMsg().get()).get('texto')).toBe('Tu pedido tiene un producto agotado.');
  });

  it('fuera de la ventana de 24 h: resultado claro y NO se encola ni se toca el timbre', async () => {
    const r = await encolar({}, AHORA + 25 * HORA);
    expect(r).toMatchObject({ ok: false, motivo: 'fuera_de_ventana' });
    expect((r as { mensaje: string }).mensaje).toMatch(/24 h/);
    expect(await mensajes()).toHaveLength(0);
    expect(timbres).toBe(0);
  });

  it('sin entrante registrado la ventana está cerrada', async () => {
    await db.doc(`tenants/${A}/conversaciones/${CONV}`).update({ ultimoEntranteEn: (await import('firebase-admin/firestore')).FieldValue.delete() });
    expect(await encolar()).toMatchObject({ ok: false, motivo: 'fuera_de_ventana' });
    expect(await mensajes()).toHaveLength(0);
  });

  it('texto vacío, solo espacios, largo o con controles: se rechaza sin escribir', async () => {
    for (const texto of ['', '   ', 'a'.repeat(1001), 'hola\u0000mundo', 7 as unknown as string]) {
      expect(await encolar({ texto })).toMatchObject({ ok: false, motivo: 'texto_invalido' });
    }
    expect(await mensajes()).toHaveLength(0);
    expect(timbres).toBe(0);
  });

  it('clave inválida, conversación mal formada o inexistente, contacto bloqueado, sin canal: no encola', async () => {
    expect(await encolar({ clave: 'corta' })).toMatchObject({ ok: false, motivo: 'clave_invalida' });
    expect(await encolar({ conversacionId: 'wa_abc' })).toMatchObject({ ok: false, motivo: 'datos_invalidos' });
    expect(await encolar({ conversacionId: 'wa_59100000099' })).toMatchObject({ ok: false, motivo: 'sin_conversacion' });
    await db.doc(`tenants/${A}/conversaciones/${CONV}`).update({ bloqueada: true });
    expect(await encolar()).toMatchObject({ ok: false, motivo: 'bloqueada' });
    await db.doc(`tenants/${A}/conversaciones/${CONV}`).update({ bloqueada: (await import('firebase-admin/firestore')).FieldValue.delete() });
    await db.doc(`rutasWhatsApp/${NUMERO}`).update({ estado: 'inactivo' });
    expect(await encolar()).toMatchObject({ ok: false, motivo: 'sin_canal' });
    expect(await mensajes()).toHaveLength(0);
  });

  it('el reclamo NO entrega un `sistema` que no sea texto, ni un autor desconocido', async () => {
    const base = { direccion: 'saliente', texto: '', ts: ts(AHORA), estadoEnvio: 'pendiente', to: TEL, phoneNumberId: NUMERO, tenantId: A };
    const sub = `tenants/${A}/conversaciones/${CONV}/mensajes`;
    await db.doc(`${sub}/sistema-plantilla-0001`).set({ ...base, tipo: 'plantilla', autor: 'sistema', plantilla: { nombre: 'x', idioma: 'es', parametros: ['a'] } });
    await db.doc(`${sub}/sistema-imagen-00000001`).set({ ...base, tipo: 'image', autor: 'sistema' });
    await db.doc(`${sub}/autor-desconocido-0001`).set({ ...base, texto: 'hola', tipo: 'text', autor: 'asistente' });
    const rec = await reclamarSalida(RUTA as never, db, AHORA + 10_000, true, true);
    expect(rec.mensajes).toHaveLength(0);
    for (const id of ['sistema-plantilla-0001', 'sistema-imagen-00000001', 'autor-desconocido-0001']) {
      expect((await db.doc(`${sub}/${id}`).get()).get('estadoEnvio')).not.toBe('enviando');
      const c = await confirmarSalida(RUTA as never, { mensajeId: id, conversacionId: CONV, resultado: 'aceptado', idMeta: 'wamid.X' }, db, AHORA + 11_000);
      expect(c.codigo).toBe(404);
    }
    expect(await contador()).toBe(0);
  });

  it('un `sistema` con más de 2 minutos caduca sin contar; con la ventana cerrada también', async () => {
    await encolar();
    const rec = await reclamarSalida(RUTA as never, db, AHORA + 3 * MIN, true, true);
    expect(rec.mensajes).toHaveLength(0);
    expect(rec.caducados).toBe(1);
    expect(await refMsg().get().then((s) => [s.get('estadoEnvio'), s.get('codigoEnvio')])).toEqual(['rechazado', 'caducado']);
    expect(await contador()).toBe(0);
  });

  it('REGRESIÓN: persona y campaña siguen igual (la persona de texto sale; la campaña a mano en `pendiente` no)', async () => {
    const sub = `tenants/${A}/conversaciones/${CONV}/mensajes`;
    const base = { direccion: 'saliente', ts: ts(AHORA), estadoEnvio: 'pendiente', to: TEL, phoneNumberId: NUMERO, tenantId: A };
    await db.doc(`${sub}/persona-texto-0000001`).set({ ...base, tipo: 'text', texto: 'hola', autor: 'persona', autorUid: 'u-ana' });
    await db.doc(`${sub}/campana-texto-0000001`).set({ ...base, tipo: 'text', texto: 'hola', autor: 'campana' });
    const rec = await reclamarSalida(RUTA as never, db, AHORA + 10_000, true, true);
    expect(rec.mensajes.map((m) => m.mensajeId)).toEqual(['persona-texto-0000001']);
    const c = await confirmarSalida(RUTA as never, { mensajeId: 'campana-texto-0000001', conversacionId: CONV, resultado: 'aceptado', idMeta: 'wamid.X' }, db, AHORA + 11_000);
    expect(c.codigo).toBe(404);
  });
});

describe('las reglas de Firestore: ningún cliente escribe autor `sistema`', () => {
  let entorno: RulesTestEnvironment;
  beforeAll(async () => {
    entorno = await initializeTestEnvironment({
      projectId: PROYECTO,
      firestore: { rules: readFileSync(join(aqui, '..', '..', 'firestore.rules'), 'utf8'), host: '127.0.0.1', port: Number(process.env['FIRESTORE_EMULATOR_PORT'] ?? 8231) },
    });
  }, 60_000);
  afterAll(async () => { await entorno?.cleanup(); });
  const claims = (nc: Record<string, unknown>, proveedor = 'password') => ({ nc: { v: 1, ...nc }, firebase: { sign_in_provider: proveedor, identities: {} }, email_verified: true });
  const msg = { direccion: 'saliente', tipo: 'text', texto: 'hola', ts: TsCliente.now(), tenantId: A, autor: 'sistema', estadoEnvio: 'pendiente' };

  it('NEGATIVA: ni el admin, ni el operador, ni la ingesta, ni el propietario, ni un anónimo crean un mensaje con autor `sistema`', async () => {
    await entorno.withSecurityRulesDisabled(async (c) => {
      await escribirDoc(docCliente(c.firestore(), `tenants/${A}`), { nombre: 'A', estado: 'activo', consolaConversaciones: 'nueva' });
    });
    const clientes = [
      entorno.authenticatedContext('u-admin', claims({ t: { [A]: 'admin' } })).firestore(),
      entorno.authenticatedContext('u-ana', claims({ t: { [A]: 'oper' } })).firestore(),
      entorno.authenticatedContext('svc-a', claims({ t: { [A]: 'ingesta' } }, 'custom')).firestore(),
      entorno.authenticatedContext('u-p', claims({ t: {}, p: true }, 'google.com')).firestore(),
      entorno.unauthenticatedContext().firestore(),
    ];
    for (const fs of clientes) {
      await assertFails(escribirDoc(docCliente(fs, `tenants/${A}/conversaciones/${CONV}/mensajes/${CLAVE}`), msg));
      await assertFails(escribirDoc(docCliente(fs, `tenants/${A}/conversaciones/${CONV}/mensajes/otra-clave-0000001`), { ...msg, tipo: 'plantilla' }));
    }
  });
});
