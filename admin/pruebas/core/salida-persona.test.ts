/**
 * H2-3: LA SALIDA DE UN MENSAJE DE PERSONA — timbre, `reclamarSalidaPersona` y `confirmarSalidaPersona`
 *
 * Contrato único de H2 (16/10/2026), §4 y §9. Los dos endpoints REALES (los que exporta `index.ts`)
 * contra el emulador, con la credencial de la ingesta de un número (Bearer, como la manda n8n). Lo que se
 * sostiene, negando:
 *
 *  1. Sin credencial, o con la de otro número, no hay nada (401); el comercio sale de la ruta, no del cuerpo.
 *  2. `pendiente -> enviando` es atómico: un mensaje se entrega UNA vez aunque el timbre suene dos veces.
 *  3. Un mensaje solo llega al flujo de SU número; un comercio o una ruta no activos no entregan nada.
 *  4. Un `enviando` de más de 2 minutos pasa a `incierto` y NO se reenvía.
 *  5. Las únicas transiciones del token de ingesta son las del contrato; el resto es 409.
 *  6. `mensajesPersona` cuenta aceptado e incierto una sola vez, no el rechazado; sin tocar `salientes`.
 *  7. El timbre: sin datos, con Bearer, número, marca de tiempo y firma; la ruta solo vive en el secreto.
 */
import { createHash, createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileFunction } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const PROYECTO = 'demo-novuchat-pruebas';
process.env['FIRESTORE_EMULATOR_HOST'] = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = PROYECTO;
process.env['MEDIOS_DOBLE'] = '1';
// Alias de esta suite: 08 y 09 (las suites corren una por una). Valores de prueba, no secretos.
const TOKEN_A = 'valor-de-prueba-salida-a';
const TOKEN_B = 'valor-de-prueba-salida-b';
process.env['INGESTA_CLIENTE08'] = TOKEN_A;
process.env['INGESTA_CLIENTE09'] = TOKEN_B;

const INDICE = await import('../../functions/src/index.ts');
const SALIDA = await import('../../functions/src/core/conversacion/salidaPersona.ts');
const CONF = await import('../../functions/src/core/conversacion/confirmarSalidaPersona.ts');
const { fijarAlmacenDeMediosDePrueba, objetoDeEnviado, rutaDeEnviado } = await import('../../functions/src/core/medios/almacen.ts');
const { getFirestore, Timestamp } = await import('firebase-admin/firestore');
const db = getFirestore();

const A = 'salida-a';
const B = 'salida-b';
const NUM_A = '1000000801';
const NUM_B = '1000000802';
const NUM_A2 = '1000000803';
const CONV1 = 'wa_59100000001';
const CONV2 = 'wa_59100000002';
const MIN = 60_000;
const periodo = () => new Date().toISOString().slice(0, 7);
const CLAVE = (n: number) => `clave-de-envio-${String(n).padStart(4, '0')}`;

interface Respuesta { codigo: number; cuerpo: unknown; cabeceras?: Record<string, string> }
async function llamar(funcion: unknown, numero: string | null, token: string | null, cuerpo: unknown, metodo = 'POST', extra: Record<string, string> = {}): Promise<Respuesta> {
  const cab: Record<string, string> = { 'content-type': 'application/json', ...extra };
  if (numero) cab['x-novuchat-numero'] = numero;
  if (token) cab['authorization'] = `Bearer ${token}`;
  const leer = (n: string) => cab[n.toLowerCase()];
  const peticion = { method: metodo, body: cuerpo, rawBody: Buffer.from(JSON.stringify(cuerpo ?? {})), headers: cab, get: leer, header: leer };
  const r: Respuesta = { codigo: 0, cuerpo: undefined };
  const respuesta = {
    status(c: number) { r.codigo = c; return respuesta; },
    send(b: unknown) { r.cuerpo = b; return respuesta; },
    json(b: unknown) { r.cuerpo = b; return respuesta; },
    setHeader() { return respuesta; }, getHeader() { return undefined; },
    set(h: Record<string, string>) { r.cabeceras = { ...(r.cabeceras ?? {}), ...h }; return respuesta; }, on() { return respuesta; },
    end(b: unknown) { if (b !== undefined) r.cuerpo = b; return respuesta; },
  };
  await (funcion as (q: unknown, s: unknown) => Promise<void>)(peticion, respuesta);
  return r;
}
interface Entregado { mensajeId: string; conversacionId: string; claveRele: string; to: string; texto: string; tipo: string; canal: string }
const reclamar = (numero = NUM_A, token: string | null = TOKEN_A, cuerpo: unknown = {}, extra: Record<string, string> = {}) =>
  llamar((INDICE as Record<string, unknown>)['reclamarSalidaPersona'], numero, token, cuerpo, 'POST', extra);
const confirmar = (cuerpo: unknown, numero = NUM_A, token: string | null = TOKEN_A) =>
  llamar((INDICE as Record<string, unknown>)['confirmarSalidaPersona'], numero, token, cuerpo);
const entregados = (r: Respuesta) => (r.cuerpo as { mensajes: Entregado[] }).mensajes;

type Datos = Record<string, unknown>;
const refMsg = (clave: string, t = A, conv = CONV1) => db.doc(`tenants/${t}/conversaciones/${conv}/mensajes/${clave}`);
const msg = async (clave: string, t = A, conv = CONV1): Promise<Datos> => (await refMsg(clave, t, conv).get()).data() ?? {};
async function sembrar(clave: string, o: Datos = {}, t = A, conv = CONV1) {
  await refMsg(clave, t, conv).set({
    direccion: 'saliente', tipo: 'text', texto: `texto ${clave}`, ts: Timestamp.fromMillis(Date.now() - 10_000), tenantId: t,
    autor: 'persona', autorUid: 'u-ana', estadoEnvio: 'pendiente', to: conv.slice(3), phoneNumberId: t === A ? NUM_A : NUM_B, huellaEnvio: 'h',
    ...o,
  });
}
const metricas = async (t = A): Promise<Datos> => (await db.doc(`tenants/${t}/metricas/${periodo()}`).get()).data() ?? {};

beforeEach(async () => {
  vi.useRealTimers();
  for (const t of [A, B]) await db.recursiveDelete(db.doc(`tenants/${t}`));
  for (const d of await db.collection('rutasWhatsApp').listDocuments()) await d.delete();
  await db.doc(`tenants/${A}`).set({ nombre: 'A', estado: 'activo' });
  await db.doc(`tenants/${B}`).set({ nombre: 'B', estado: 'activo' });
  await db.doc(`rutasWhatsApp/${NUM_A}`).set({ tenantId: A, estado: 'activo', aliasSecreto: 'cliente08', flujo: 'agendamiento' });
  await db.doc(`rutasWhatsApp/${NUM_B}`).set({ tenantId: B, estado: 'activo', aliasSecreto: 'cliente09', flujo: 'agendamiento' });
  for (const [t, conv] of [[A, CONV1], [A, CONV2], [B, CONV1]] as const) {
    await db.doc(`tenants/${t}/conversaciones/${conv}`).set({
      telefono: conv.slice(3), canal: 'whatsapp', ultimoEntranteEn: Timestamp.fromMillis(Date.now() - MIN),
    });
  }
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); delete process.env['SALIDA_PERSONA_RUTAS']; });

// ===========================================================================
describe('reclamar: quién puede y de qué comercio', () => {
  it('405 con otro método; 401 sin credencial, con token equivocado, con el de otro número o con un número sin ruta', async () => {
    await sembrar(CLAVE(1));
    expect((await llamar(INDICE.reclamarSalidaPersona, NUM_A, TOKEN_A, {}, 'GET')).codigo).toBe(405);
    expect((await reclamar(NUM_A, null)).codigo).toBe(401);
    expect((await reclamar(NUM_A, 'otro-valor')).codigo).toBe(401);
    expect((await reclamar(NUM_A, TOKEN_B)).codigo).toBe(401);
    expect((await reclamar('1000000899', TOKEN_A)).codigo).toBe(401);
    expect((await msg(CLAVE(1)))['estadoEnvio']).toBe('pendiente');
  });

  it('el comercio sale de la ruta: un `tenantId` en el cuerpo no trae mensajes de otro; y B nunca recibe lo de A', async () => {
    await sembrar(CLAVE(1), {}, A);
    const r = await reclamar(NUM_B, TOKEN_B, { tenantId: A, mensajes: 'todos' });
    expect(r.codigo).toBe(200);
    expect(entregados(r)).toEqual([]);
    expect((await msg(CLAVE(1), A))['estadoEnvio']).toBe('pendiente');
  });
});

describe('reclamar: el reclamo atómico', () => {
  it('entrega el contenido y el canal, y deja el mensaje `enviando` con la hora del reclamo', async () => {
    await sembrar(CLAVE(1), { texto: 'Hola, le escribo yo' });
    const r = await reclamar();
    expect(r.codigo).toBe(200);
    expect(entregados(r)).toEqual([{
      mensajeId: CLAVE(1), conversacionId: CONV1, claveRele: SALIDA.claveReleDe(A, CONV1, CLAVE(1)),
      to: '59100000001', texto: 'Hola, le escribo yo', tipo: 'text', canal: 'graph',
    }]);
    expect(entregados(r)[0]!.claveRele).toMatch(/^[0-9a-f]{48}$/);
    const m = await msg(CLAVE(1));
    expect(m['estadoEnvio']).toBe('enviando');
    expect(m['reclamadoEn']).toBeDefined();
    expect(m['texto']).toBe('Hola, le escribo yo');
  });

  it('el canal es el de la ruta: `rele` si lo dice `canalSalida`; cualquier otro valor, `graph`', async () => {
    await db.doc(`rutasWhatsApp/${NUM_A}`).update({ canalSalida: 'rele' });
    await sembrar(CLAVE(1));
    expect(entregados(await reclamar())[0]!.canal).toBe('rele');
    await db.doc(`rutasWhatsApp/${NUM_A}`).update({ canalSalida: 'cualquier-cosa' });
    await sembrar(CLAVE(2));
    expect(entregados(await reclamar())[0]!.canal).toBe('graph');
  });

  it('NEGATIVA: un segundo timbre no encuentra nada (el mensaje se entrega una sola vez)', async () => {
    await sembrar(CLAVE(1));
    expect(entregados(await reclamar())).toHaveLength(1);
    expect(entregados(await reclamar())).toEqual([]);
  });

  it('NEGATIVA: dos reclamos a la vez se reparten los mensajes y ninguno se repite', async () => {
    for (let i = 1; i <= 6; i++) await sembrar(CLAVE(i));
    const [x, y] = await Promise.all([reclamar(), reclamar()]);
    const ids = [...entregados(x), ...entregados(y)].map((m) => m.mensajeId);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.sort()).toEqual([1, 2, 3, 4, 5, 6].map(CLAVE));
  });

  it('entrega en orden de `ts` y hasta 10 por reclamo; el resto espera', async () => {
    const t0 = Date.now() - 60_000;
    for (let i = 1; i <= 12; i++) await sembrar(CLAVE(i), { ts: Timestamp.fromMillis(t0 + (13 - i) * 1000) }); // el 12 es el más viejo
    const ids = entregados(await reclamar()).map((m) => m.mensajeId);
    expect(ids).toEqual([12, 11, 10, 9, 8, 7, 6, 5, 4, 3].map(CLAVE));
    expect(entregados(await reclamar()).map((m) => m.mensajeId)).toEqual([2, 1].map(CLAVE));
  });

  it('NEGATIVA: no entrega lo que no es un mensaje de persona pendiente de ESTE comercio y ESTE número', async () => {
    await sembrar(CLAVE(1), { phoneNumberId: NUM_A2 });            // de otra línea del mismo comercio
    await sembrar(CLAVE(2), { autor: 'asistente' });              // no es de persona
    await sembrar(CLAVE(3), { direccion: 'entrante' });           // no es saliente
    await sembrar(CLAVE(4), { estadoEnvio: 'aceptado' });         // ya terminado
    await sembrar(CLAVE(5), { tenantId: B });                     // tenantId que no es el del camino
    await sembrar(CLAVE(6), {}, B);                               // de otro comercio
    await refMsg(CLAVE(7)).set({ direccion: 'saliente', texto: 'del asistente', tenantId: A, ts: Timestamp.now() }); // sin estado
    expect(entregados(await reclamar())).toEqual([]);
    for (const [n, t] of [[1, A], [2, A], [3, A], [4, A], [5, A], [6, B]] as const) {
      expect((await msg(CLAVE(n), t))['estadoEnvio'], `${n}`).not.toBe('enviando');
    }
  });

  it('NEGATIVA: comercio suspendido, ruta suspendida o ruta que apunta a otro comercio: no entrega y el mensaje sigue pendiente', async () => {
    await sembrar(CLAVE(1));
    await db.doc(`tenants/${A}`).update({ estado: 'suspendido' });
    expect(entregados(await reclamar())).toEqual([]);
    await db.doc(`tenants/${A}`).update({ estado: 'activo' });
    await db.doc(`rutasWhatsApp/${NUM_A}`).update({ estado: 'suspendido' });
    expect(entregados(await reclamar())).toEqual([]);
    await db.doc(`rutasWhatsApp/${NUM_A}`).update({ estado: 'activo', tenantId: B });
    expect(entregados(await reclamar())).toEqual([]);
    expect((await msg(CLAVE(1)))['estadoEnvio']).toBe('pendiente');
  });

  it('un mensaje sin `phoneNumberId` (de antes de que hubiera dos líneas) lo reclama el flujo del comercio', async () => {
    await sembrar(CLAVE(1));
    await refMsg(CLAVE(1)).update({ phoneNumberId: (await import('firebase-admin/firestore')).FieldValue.delete() });
    expect(entregados(await reclamar())).toHaveLength(1);
  });
});

describe('reclamar: la caducidad del `pendiente`', () => {
  it('NEGATIVA: un pendiente de 10 min no se entrega: queda rechazado `caducado`, reintentable y SIN contar', async () => {
    await sembrar(CLAVE(1), { ts: Timestamp.fromMillis(Date.now() - 10 * MIN) });
    expect(entregados(await reclamar())).toEqual([]);
    expect(await msg(CLAVE(1))).toMatchObject({ estadoEnvio: 'rechazado', codigoEnvio: 'caducado', reintentable: true, contado: false });
    expect(await metricas()).toEqual({});
  });
  it('NEGATIVA: un pendiente reciente con la ventana de Meta ya cerrada no se entrega ni cuenta', async () => {
    await db.doc(`tenants/${A}/conversaciones/${CONV1}`).update({ ultimoEntranteEn: Timestamp.fromMillis(Date.now() - 25 * 3_600_000) });
    await sembrar(CLAVE(1));
    expect(entregados(await reclamar())).toEqual([]);
    expect(await msg(CLAVE(1))).toMatchObject({ estadoEnvio: 'rechazado', codigoEnvio: 'caducado', reintentable: true });
    expect(await metricas()).toEqual({});
  });
  it('NEGATIVA: sin `ultimoEntranteEn` (dato anómalo) tampoco se entrega', async () => {
    await db.doc(`tenants/${A}/conversaciones/${CONV1}`).update({ ultimoEntranteEn: (await import('firebase-admin/firestore')).FieldValue.delete() });
    await sembrar(CLAVE(1));
    expect(entregados(await reclamar())).toEqual([]);
    expect((await msg(CLAVE(1)))['codigoEnvio']).toBe('caducado');
  });
  it('un pendiente viejo de OTRA línea también caduca y no atasca el lote: los pendientes buenos salen', async () => {
    for (let i = 1; i <= 25; i++) await sembrar(CLAVE(i), { phoneNumberId: NUM_A2, ts: Timestamp.fromMillis(Date.now() - 20 * MIN + i) });
    await sembrar(CLAVE(90));
    for (let vuelta = 0; vuelta < 3; vuelta++) await reclamar(); // cada reclamo mira hasta 20
    const todos = (await db.collection(`tenants/${A}/conversaciones/${CONV1}/mensajes`).get()).docs;
    expect(todos.filter((d) => d.get('codigoEnvio') === 'caducado')).toHaveLength(25);
    expect((await msg(CLAVE(90)))['estadoEnvio']).toBe('enviando');
  });
  it('un pendiente de menos de 2 minutos con ventana abierta sigue entregándose', async () => {
    await sembrar(CLAVE(1), { ts: Timestamp.fromMillis(Date.now() - 100_000) });
    expect(entregados(await reclamar())).toHaveLength(1);
  });
});

describe('reclamar: el `enviando` viejo pasa a `incierto` y no se reenvía', () => {
  it('con más de 2 minutos: incierto, contado una vez en el mes, y NO se entrega', async () => {
    await sembrar(CLAVE(1), { estadoEnvio: 'enviando', reclamadoEn: Timestamp.fromMillis(Date.now() - 3 * MIN) });
    expect(entregados(await reclamar())).toEqual([]);
    const m = await msg(CLAVE(1));
    expect(m['estadoEnvio']).toBe('incierto');
    expect(m['contado']).toBe(true);
    expect((await metricas())['mensajesPersona']).toBe(1);
    expect(entregados(await reclamar())).toEqual([]);
    expect((await metricas())['mensajesPersona']).toBe(1); // no vuelve a contar
  });
  it('con menos de 2 minutos no se toca', async () => {
    await sembrar(CLAVE(1), { estadoEnvio: 'enviando', reclamadoEn: Timestamp.fromMillis(Date.now() - 30_000) });
    await reclamar();
    expect((await msg(CLAVE(1)))['estadoEnvio']).toBe('enviando');
    expect(await metricas()).toEqual({});
  });
});

// ===========================================================================
describe('confirmar: forma y credencial', () => {
  const ok = (o: Datos = {}) => ({ mensajeId: CLAVE(1), conversacionId: CONV1, resultado: 'aceptado', idMeta: 'wamid.HBgLNTkxMDAwMDAwMDEV', ...o });

  it('405, 401 y 400 (cada campo de más o de menos)', async () => {
    await sembrar(CLAVE(1), { estadoEnvio: 'enviando' });
    expect((await llamar(INDICE.confirmarSalidaPersona, NUM_A, TOKEN_A, ok(), 'GET')).codigo).toBe(405);
    expect((await confirmar(ok(), NUM_A, null)).codigo).toBe(401);
    expect((await confirmar(ok(), NUM_A, TOKEN_B)).codigo).toBe(401);
    for (const malo of [
      null, [], 'x', {}, ok({ mensajeId: 'corta' }), ok({ mensajeId: 7 }), ok({ conversacionId: 'wa_1' }), ok({ resultado: 'pendiente' }),
      ok({ resultado: 'enviando' }), ok({ resultado: 'aceptado', idMeta: undefined }), ok({ idMeta: '' }), ok({ idMeta: 'x'.repeat(121) }),
      ok({ idMeta: 'con espacios' }), ok({ resultado: 'rechazado', idMeta: undefined, codigo: undefined }),
      ok({ resultado: 'rechazado', idMeta: undefined, codigo: 'x'.repeat(41) }), ok({ resultado: 'rechazado', idMeta: undefined, codigo: '1 2' }),
      ok({ resultado: 'rechazado', idMeta: undefined, codigo: '131047', reintentable: 'si' }),
    ]) {
      expect((await confirmar(malo)).codigo, JSON.stringify(malo)).toBe(400);
    }
    expect((await msg(CLAVE(1)))['estadoEnvio']).toBe('enviando');
  });

  it('404: mensaje que no existe, de otro comercio, de otra línea, o que no es de persona', async () => {
    await sembrar(CLAVE(1), { estadoEnvio: 'enviando' }, B);
    expect((await confirmar(ok())).codigo).toBe(404);
    await sembrar(CLAVE(2), { estadoEnvio: 'enviando', phoneNumberId: NUM_A2 });
    expect((await confirmar(ok({ mensajeId: CLAVE(2) }))).codigo).toBe(404);
    await sembrar(CLAVE(3), { estadoEnvio: 'enviando', autor: 'asistente' });
    expect((await confirmar(ok({ mensajeId: CLAVE(3) }))).codigo).toBe(404);
    expect((await confirmar(ok({ mensajeId: CLAVE(9) }))).codigo).toBe(404);
    expect((await msg(CLAVE(1), B))['estadoEnvio']).toBe('enviando'); // el de B no se tocó
  });

  it('NEGATIVA: con el token de ingesta solo cambia el estado y sus campos: un `texto`, `autor` o `to` en el cuerpo no tocan nada', async () => {
    await sembrar(CLAVE(1), { estadoEnvio: 'enviando' });
    const antes = await msg(CLAVE(1));
    const r = await confirmar(ok({ texto: 'otro', autor: 'asistente', autorUid: 'x', to: '59100000099', tenantId: B, phoneNumberId: '1' }));
    expect(r.codigo).toBe(200);
    const d = await msg(CLAVE(1));
    for (const k of ['texto', 'autor', 'autorUid', 'to', 'tenantId', 'phoneNumberId', 'huellaEnvio', 'direccion', 'ts']) expect(d[k], k).toEqual(antes[k]);
  });
});

describe('confirmar: las transiciones y el conteo', () => {
  const aceptado = (n = 1) => ({ mensajeId: CLAVE(n), conversacionId: CONV1, resultado: 'aceptado', idMeta: `wamid.${n}` });
  const rechazado = (n = 1, o: Datos = {}) => ({ mensajeId: CLAVE(n), conversacionId: CONV1, resultado: 'rechazado', codigo: '131047', ...o });
  const incierto = (n = 1) => ({ mensajeId: CLAVE(n), conversacionId: CONV1, resultado: 'incierto' });

  it('enviando -> aceptado: idMeta, contado y mensajesPersona +1', async () => {
    await sembrar(CLAVE(1), { estadoEnvio: 'enviando' });
    const r = await confirmar(aceptado());
    expect(r).toEqual({ codigo: 200, cuerpo: { ok: true, estado: 'aceptado' } });
    const m = await msg(CLAVE(1));
    expect(m).toMatchObject({ estadoEnvio: 'aceptado', idMeta: 'wamid.1', contado: true });
    expect(m['confirmadoEn']).toBeDefined();
    expect((await metricas())['mensajesPersona']).toBe(1);
  });

  it('enviando -> rechazado: codigoEnvio y reintentable, y NO cuenta', async () => {
    await sembrar(CLAVE(1), { estadoEnvio: 'enviando' });
    expect((await confirmar(rechazado(1, { reintentable: false }))).codigo).toBe(200);
    expect(await msg(CLAVE(1))).toMatchObject({ estadoEnvio: 'rechazado', codigoEnvio: '131047', reintentable: false });
    expect(await metricas()).toEqual({});
  });

  it('enviando -> incierto: cuenta (pudo llegar)', async () => {
    await sembrar(CLAVE(1), { estadoEnvio: 'enviando' });
    expect((await confirmar(incierto())).codigo).toBe(200);
    expect(await msg(CLAVE(1))).toMatchObject({ estadoEnvio: 'incierto', contado: true });
    expect((await metricas())['mensajesPersona']).toBe(1);
  });

  it('incierto -> aceptado: sin doble conteo', async () => {
    await sembrar(CLAVE(1), { estadoEnvio: 'enviando' });
    await confirmar(incierto());
    expect((await confirmar(aceptado())).codigo).toBe(200);
    expect(await msg(CLAVE(1))).toMatchObject({ estadoEnvio: 'aceptado', resueltoDeIncierto: true, contado: true, idMeta: 'wamid.1' });
    expect((await metricas())['mensajesPersona']).toBe(1);
  });

  it('incierto -> rechazado: se resta el que ya se había contado', async () => {
    await sembrar(CLAVE(1), { estadoEnvio: 'enviando' });
    await confirmar(incierto());
    expect((await confirmar(rechazado())).codigo).toBe(200);
    expect(await msg(CLAVE(1))).toMatchObject({ estadoEnvio: 'rechazado', resueltoDeIncierto: true, contado: false });
    expect((await metricas())['mensajesPersona']).toBe(0);
  });

  it('NEGATIVA: un incierto se resuelve UNA sola vez; un aceptado o rechazado no cambia más', async () => {
    await sembrar(CLAVE(1), { estadoEnvio: 'enviando' });
    await confirmar(incierto());
    await confirmar(aceptado());
    expect((await confirmar(rechazado())).codigo).toBe(409);
    expect((await confirmar(incierto())).codigo).toBe(409);
    expect((await confirmar(aceptado(1))).codigo).toBe(200); // el mismo resultado repetido es inofensivo
    await sembrar(CLAVE(2), { estadoEnvio: 'enviando' });
    await confirmar(rechazado(2));
    expect((await confirmar(aceptado(2))).codigo).toBe(409);
    expect((await msg(CLAVE(2)))['estadoEnvio']).toBe('rechazado');
    expect((await metricas())['mensajesPersona']).toBe(1);
  });

  it('NEGATIVA: un `pendiente` no se confirma (nadie lo reclamó); tampoco un estado inventado', async () => {
    await sembrar(CLAVE(1));
    for (const c of [aceptado(), rechazado(), incierto()]) expect((await confirmar(c)).codigo).toBe(409);
    expect((await msg(CLAVE(1)))['estadoEnvio']).toBe('pendiente');
    await sembrar(CLAVE(2), { estadoEnvio: 'raro' });
    expect((await confirmar(aceptado(2))).codigo).toBe(409);
  });

  it('el mismo resultado repetido: 200 sin doble conteo; con otro idMeta o código: 409', async () => {
    await sembrar(CLAVE(1), { estadoEnvio: 'enviando' });
    await confirmar(aceptado());
    await confirmar(aceptado());
    expect((await confirmar({ ...aceptado(), idMeta: 'wamid.otro' })).codigo).toBe(409);
    expect((await metricas())['mensajesPersona']).toBe(1);
    await sembrar(CLAVE(2), { estadoEnvio: 'enviando' });
    await confirmar(rechazado(2));
    expect((await confirmar(rechazado(2))).codigo).toBe(200);
    expect((await confirmar(rechazado(2, { codigo: '130429' }))).codigo).toBe(409);
  });

  it('dos confirmaciones a la vez del mismo mensaje cuentan una sola vez', async () => {
    await sembrar(CLAVE(1), { estadoEnvio: 'enviando' });
    const [x, y] = await Promise.all([confirmar(aceptado()), confirmar(aceptado())]);
    expect([x.codigo, y.codigo]).toEqual([200, 200]);
    expect((await metricas())['mensajesPersona']).toBe(1);
  });

  it('NO toca `salientes`, `mensajes` ni el conteo de la conversación: solo `mensajesPersona`', async () => {
    await db.doc(`tenants/${A}/metricas/${periodo()}`).set({ salientes: 4, mensajes: 9 });
    await db.doc(`tenants/${A}/conversaciones/${CONV1}`).update({ mensajesVentana: 3, atencionEstado: 'normal' });
    await sembrar(CLAVE(1), { estadoEnvio: 'enviando' });
    await confirmar(aceptado());
    expect(await metricas()).toEqual({ salientes: 4, mensajes: 9, mensajesPersona: 1 });
    expect(await (await db.doc(`tenants/${A}/conversaciones/${CONV1}`).get()).data()).toMatchObject({ mensajesVentana: 3, atencionEstado: 'normal' });
  });

  it('el recorrido completo: reclamar y confirmar', async () => {
    await sembrar(CLAVE(1));
    const [m] = entregados(await reclamar());
    expect(m!.mensajeId).toBe(CLAVE(1));
    expect((await confirmar({ mensajeId: m!.mensajeId, conversacionId: m!.conversacionId, resultado: 'aceptado', idMeta: 'wamid.zzz' })).codigo).toBe(200);
    expect((await msg(CLAVE(1)))['estadoEnvio']).toBe('aceptado');
    expect(entregados(await reclamar())).toEqual([]);
  });
});

// ===========================================================================
describe('el timbre', () => {
  const RUTAS = JSON.stringify({ cliente08: { ruta: 'https://n8n.ejemplo.test/webhook/capacidad-de-prueba', clave: 'clave-de-prueba-del-timbre' } });

  it('`destinoDeTimbre` solo acepta https sin credenciales, clave de 8+ y un alias propio del mapa', () => {
    const d = SALIDA.destinoDeTimbre;
    expect(d(RUTAS, 'cliente08')).toEqual({ ruta: 'https://n8n.ejemplo.test/webhook/capacidad-de-prueba', clave: 'clave-de-prueba-del-timbre' });
    expect(d(RUTAS, 'cliente09')).toBeNull();
    expect(d(RUTAS, '__proto__')).toBeNull();
    expect(d(RUTAS, 'toString')).toBeNull();
    for (const malo of ['', 'no es json', '[]', '7', 'null',
      JSON.stringify({ cliente08: { ruta: 'http://n8n.ejemplo.test/x', clave: 'clave-de-prueba' } }),
      JSON.stringify({ cliente08: { ruta: ['https://u:p', 'n8n.ejemplo.test/x'].join('@'), clave: 'clave-de-prueba' } }),
      JSON.stringify({ cliente08: { ruta: 'javascript:alert(1)', clave: 'clave-de-prueba' } }),
      JSON.stringify({ cliente08: { ruta: 'https://n8n.ejemplo.test/x', clave: 'corta' } }),
      JSON.stringify({ cliente08: { ruta: 'https://n8n.ejemplo.test/x' } }),
      JSON.stringify({ cliente08: 'https://n8n.ejemplo.test/x' })]) {
      expect(d(malo, 'cliente08'), malo).toBeNull();
    }
  });

  it('POST sin datos con Bearer, número, marca de tiempo y firma HMAC de "<marca>."; sin seguir redirecciones', async () => {
    process.env['SALIDA_PERSONA_RUTAS'] = RUTAS;
    const fetchFalso = vi.fn(async () => new Response('', { status: 200 }));
    vi.stubGlobal('fetch', fetchFalso);
    expect(await SALIDA.tocarTimbre('cliente08', NUM_A, 1_790_000_000_000)).toBe(true);
    expect(fetchFalso).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFalso.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://n8n.ejemplo.test/webhook/capacidad-de-prueba');
    expect(init.method).toBe('POST');
    expect(init.body).toBeUndefined();
    expect(init.redirect).toBe('error');
    const h = init.headers as Record<string, string>;
    expect(h['Authorization']).toBe('Bearer clave-de-prueba-del-timbre');
    expect(h['X-NovuChat-Numero']).toBe(NUM_A);
    expect(h['X-NovuChat-Timestamp']).toBe('1790000000000');
    expect(h['X-NovuChat-Signature']).toBe(`sha256=${createHmac('sha256', 'clave-de-prueba-del-timbre').update('1790000000000.').digest('hex')}`);
  });

  it('falla sin lanzar: sin secreto, alias ausente, respuesta no 2xx o red caída dan `false`', async () => {
    const f = vi.fn(async () => new Response('', { status: 500 }));
    vi.stubGlobal('fetch', f);
    expect(await SALIDA.tocarTimbre('cliente08', NUM_A, 1)).toBe(false); // sin secreto
    process.env['SALIDA_PERSONA_RUTAS'] = RUTAS;
    expect(await SALIDA.tocarTimbre('cliente09', NUM_A, 1)).toBe(false); // alias que no está
    expect(f).not.toHaveBeenCalled();
    expect(await SALIDA.tocarTimbre('cliente08', NUM_A, 1)).toBe(false); // 500
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('red caída'); }));
    expect(await SALIDA.tocarTimbre('cliente08', NUM_A, 1)).toBe(false);
  });

  it('la ruta y la clave del timbre no están en el repositorio ni en ningún registro', async () => {
    process.env['SALIDA_PERSONA_RUTAS'] = RUTAS;
    const lineas: string[] = [];
    for (const n of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, n).mockImplementation((...a: unknown[]) => { lineas.push(a.join(' ')); });
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('https://n8n.ejemplo.test/webhook/capacidad-de-prueba clave-de-prueba-del-timbre'); }));
    await SALIDA.tocarTimbre('cliente08', NUM_A, 1);
    expect(lineas.join('\n')).not.toMatch(/capacidad-de-prueba|clave-de-prueba/);
  });
});

describe('claves y huellas', () => {
  it('la clave del relé: 48 hex, estable, distinta entre comercios, conversaciones y claves', () => {
    const k = SALIDA.claveReleDe(A, CONV1, CLAVE(1));
    expect(k).toMatch(/^[0-9a-f]{48}$/);
    expect(SALIDA.claveReleDe(A, CONV1, CLAVE(1))).toBe(k);
    for (const otra of [SALIDA.claveReleDe(B, CONV1, CLAVE(1)), SALIDA.claveReleDe(A, CONV2, CLAVE(1)), SALIDA.claveReleDe(A, CONV1, CLAVE(2))]) expect(otra).not.toBe(k);
    expect(k).not.toContain(CLAVE(1));
  });
  it('la huella ata (conversación, persona, texto): cambiar cualquiera la cambia', () => {
    const h = SALIDA.huellaDeEnvio(CONV1, 'u-ana', 'hola');
    expect(SALIDA.huellaDeEnvio(CONV1, 'u-ana', 'hola')).toBe(h);
    for (const otra of [SALIDA.huellaDeEnvio(CONV2, 'u-ana', 'hola'), SALIDA.huellaDeEnvio(CONV1, 'u-bruno', 'hola'), SALIDA.huellaDeEnvio(CONV1, 'u-ana', 'hola!')]) expect(otra).not.toBe(h);
  });
  it('`leerConfirmacion` es pura y rechaza lo que no es exactamente del contrato', () => {
    expect(CONF.leerConfirmacion({ mensajeId: CLAVE(1), conversacionId: CONV1, resultado: 'incierto' })).toEqual({ mensajeId: CLAVE(1), conversacionId: CONV1, resultado: 'incierto' });
    expect(CONF.leerConfirmacion({ mensajeId: CLAVE(1), conversacionId: CONV1, resultado: 'aceptado' })).toBeNull();
  });
});

// ===========================================================================
// ADJUNTOS DE PERSONA (B2 de «Envío de medios por consola», 11/11/2026)
// ===========================================================================
const aqui = dirname(fileURLToPath(import.meta.url));
const CON_ADJUNTOS = { 'x-novuchat-adjuntos': '1' };
const BYTES = Buffer.from('bytes-de-un-adjunto-de-prueba-abcdefghij');
const SHA = createHash('sha256').update(BYTES).digest('hex');
const objetos = new Map<string, Buffer>();
const almacenDoble = {
  async guardar(ruta: string, bytes: Buffer) { objetos.set(ruta, bytes); return 'creado' as const; },
  async existe(ruta: string) { return objetos.has(ruta); },
  async subcarpetas() { return []; },
  async borrarPrefijo() { return 0; },
  async metadatos(ruta: string) { const o = objetos.get(ruta); return o ? { tamano: o.length } : null; },
  async leer(ruta: string) { return objetos.get(ruta) ?? null; },
};
fijarAlmacenDeMediosDePrueba(almacenDoble);
beforeEach(() => { objetos.clear(); });

/** Un mensaje de adjunto en el estado pedido, con su metadato y su objeto en el almacén doble. */
async function sembrarAdjunto(clave: string, o: Datos = {}, t = A, conv = CONV1, meta: Datos = {}, bytes: Buffer = BYTES) {
  const objeto = objetoDeEnviado(conv, clave);
  const ruta = rutaDeEnviado(t, '2026-11-11', objeto, 'jpg');
  objetos.set(ruta, bytes);
  await db.doc(`tenants/${t}/mediosEnviados/${objeto}`).set({
    conversacionId: conv, mensajeId: clave, autorUid: 'u-ana', tipo: 'image', categoria: 'image', mime: 'image/jpeg', ext: 'jpg',
    tamano: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex'), ruta, voz: false, estado: 'guardado',
    en: Timestamp.now(), vence: Timestamp.fromMillis(Date.now() + 30 * 86_400_000), ...meta,
  });
  await sembrar(clave, {
    tipo: 'image', texto: 'LEYENDA-DE-PRUEBA',
    medio: { estado: 'guardado', origen: 'enviado', mime: 'image/jpeg', tamano: bytes.length, vence: Timestamp.fromMillis(Date.now() + 30 * 86_400_000), voz: false, objeto },
    ...o,
  }, t, conv);
  return { objeto, ruta };
}
const leerAdj = (cuerpo: unknown, numero: string | null = NUM_A, token: string | null = TOKEN_A, metodo = 'POST') =>
  llamar((INDICE as Record<string, unknown>)['leerAdjuntoPersona'], numero, token, cuerpo, metodo);
const pedido = (n = 1, conv = CONV1) => ({ mensajeId: CLAVE(n), conversacionId: conv });

describe('reclamar con adjuntos: solo con la cabecera del flujo nuevo, uno por lote, texto vacío', () => {
  it('SIN la cabecera `X-NovuChat-Adjuntos: 1` el adjunto NO se entrega y queda `pendiente`; el texto sí sale', async () => {
    await sembrarAdjunto(CLAVE(1));
    await sembrar(CLAVE(2), { texto: 'un texto' }, A, CONV2); // de OTRA conversación: no queda detrás del adjunto
    const r = await reclamar();
    expect(entregados(r).map((m) => m.mensajeId)).toEqual([CLAVE(2)]);
    expect((await msg(CLAVE(1)))['estadoEnvio']).toBe('pendiente');
    // y si nadie lo reclama a tiempo caduca como cualquier pendiente (rechazado, reintentable)
    await refMsg(CLAVE(1)).update({ ts: Timestamp.fromMillis(Date.now() - 10 * MIN) });
    await reclamar();
    expect(await msg(CLAVE(1))).toMatchObject({ estadoEnvio: 'rechazado', codigoEnvio: 'caducado', reintentable: true });
  });
  it('con una cabecera distinta de «1» tampoco', async () => {
    await sembrarAdjunto(CLAVE(1));
    for (const v of ['0', 'true', '', '2']) expect(entregados(await reclamar(NUM_A, TOKEN_A, {}, { 'x-novuchat-adjuntos': v }))).toEqual([]);
    expect((await msg(CLAVE(1)))['estadoEnvio']).toBe('pendiente');
  });
  it('CON la cabecera: sale `texto:\'\'`, el tipo, el canal y `adjunto` sin bytes, y pasa a `enviando`', async () => {
    await sembrarAdjunto(CLAVE(1));
    const [m] = entregados(await reclamar(NUM_A, TOKEN_A, {}, CON_ADJUNTOS)) as unknown as Array<Record<string, unknown>>;
    expect(m).toEqual({
      mensajeId: CLAVE(1), conversacionId: CONV1, claveRele: SALIDA.claveReleDe(A, CONV1, CLAVE(1)), to: CONV1.slice(3), texto: '',
      tipo: 'image', canal: 'graph', adjunto: { mime: 'image/jpeg', tamano: BYTES.length, sha256: SHA, voz: false, leyenda: 'LEYENDA-DE-PRUEBA' },
    });
    expect((await msg(CLAVE(1)))['estadoEnvio']).toBe('enviando');
  });
  it('máximo UN adjunto por respuesta (D-A3), mientras los textos siguen hasta 10; el segundo sale en el reclamo siguiente', async () => {
    await sembrarAdjunto(CLAVE(1), { ts: Timestamp.fromMillis(Date.now() - 40_000) });
    await sembrarAdjunto(CLAVE(2), { ts: Timestamp.fromMillis(Date.now() - 30_000) });
    for (let i = 3; i <= 12; i++) await sembrar(CLAVE(i), { ts: Timestamp.fromMillis(Date.now() - 20_000 + i) }, A, CONV2);
    const primero = entregados(await reclamar(NUM_A, TOKEN_A, {}, CON_ADJUNTOS));
    expect(primero.filter((m) => m.tipo !== 'text').map((m) => m.mensajeId)).toEqual([CLAVE(1)]);
    expect(primero).toHaveLength(10); // 1 adjunto + 9 textos: hasta 10 por reclamo
    expect((await msg(CLAVE(2)))['estadoEnvio']).toBe('pendiente');
    const segundo = entregados(await reclamar(NUM_A, TOKEN_A, {}, CON_ADJUNTOS));
    expect(segundo.filter((m) => m.tipo !== 'text').map((m) => m.mensajeId)).toEqual([CLAVE(2)]);
  });
  it('NEGATIVA: sin metadato guardado y vigente el adjunto no se entrega (queda pendiente y caduca)', async () => {
    const { objeto } = await sembrarAdjunto(CLAVE(1));
    await db.doc(`tenants/${A}/mediosEnviados/${objeto}`).update({ estado: 'pendiente' });
    expect(entregados(await reclamar(NUM_A, TOKEN_A, {}, CON_ADJUNTOS))).toEqual([]);
    await db.doc(`tenants/${A}/mediosEnviados/${objeto}`).update({ estado: 'guardado', vence: Timestamp.fromMillis(Date.now() - 1000) });
    expect(entregados(await reclamar(NUM_A, TOKEN_A, {}, CON_ADJUNTOS))).toEqual([]);
    await db.doc(`tenants/${A}/mediosEnviados/${objeto}`).delete();
    expect(entregados(await reclamar(NUM_A, TOKEN_A, {}, CON_ADJUNTOS))).toEqual([]);
    expect((await msg(CLAVE(1)))['estadoEnvio']).toBe('pendiente');
  });
  it('un adjunto de OTRA línea no sale por esta', async () => {
    await sembrarAdjunto(CLAVE(1), { phoneNumberId: NUM_A2 });
    expect(entregados(await reclamar(NUM_A, TOKEN_A, {}, CON_ADJUNTOS))).toEqual([]);
  });
  it('el flujo (planificar-lote.js) planifica el adjunto reclamado por la ruta `adjunto`: sin cuerpo de texto ni `link`', async () => {
    await sembrarAdjunto(CLAVE(1));
    const [m] = entregados(await reclamar(NUM_A, TOKEN_A, {}, CON_ADJUNTOS));
    const codigo = readFileSync(join(aqui, '..', '..', '..', 'Flujos', 'src', 'core', 'salida-persona', 'planificar-lote.js'), 'utf8');
    const ejecutar = compileFunction(codigo, ['$', '$input']) as (a: unknown, b: unknown) => Array<{ json: Record<string, unknown> }>;
    const [item] = ejecutar(() => ({ first: () => ({ json: {} }) }), { all: () => [{ json: { mensajes: [m] } }] });
    expect(item!.json['sinEnvio']).toBe('');
    expect(item!.json['ruta']).toBe('adjunto');
    expect(item!.json).not.toHaveProperty('cuerpoEnvio');
    expect(JSON.stringify(item!.json)).not.toMatch(/"link"/);
  });
});

describe('leerAdjuntoPersona: los bytes al flujo, con la credencial del número', () => {
  it('405, 401 (sin credencial, token ajeno, número sin ruta) y 400 (forma)', async () => {
    await sembrarAdjunto(CLAVE(1), { estadoEnvio: 'enviando' });
    expect((await leerAdj(pedido(), NUM_A, TOKEN_A, 'GET')).codigo).toBe(405);
    expect((await leerAdj(pedido(), NUM_A, null)).codigo).toBe(401);
    expect((await leerAdj(pedido(), NUM_A, 'otro-valor')).codigo).toBe(401);
    expect((await leerAdj(pedido(), NUM_A, TOKEN_B)).codigo).toBe(401); // la credencial de OTRO número
    expect((await leerAdj(pedido(), '1000000899', TOKEN_A)).codigo).toBe(401);
    for (const malo of [null, [], {}, { mensajeId: CLAVE(1) }, { ...pedido(), extra: 1 }, { mensajeId: 'corta', conversacionId: CONV1 }, { mensajeId: CLAVE(1), conversacionId: 'wa_1' }]) {
      expect((await leerAdj(malo)).codigo, JSON.stringify(malo)).toBe(400);
    }
  });
  it('200: bytes crudos, con mime y sha256 en cabeceras', async () => {
    await sembrarAdjunto(CLAVE(1), { estadoEnvio: 'enviando' });
    const r = await leerAdj(pedido());
    expect(r.codigo).toBe(200);
    expect(Buffer.isBuffer(r.cuerpo) && r.cuerpo.equals(BYTES)).toBe(true);
    expect(r.cabeceras).toMatchObject({
      'Content-Type': 'application/octet-stream', 'Content-Length': String(BYTES.length), 'X-NovuChat-Mime': 'image/jpeg', 'X-NovuChat-Sha256': SHA,
    });
  });
  it('409 si el mensaje no está `enviando` (pendiente, aceptado, rechazado, incierto)', async () => {
    for (const [i, estado] of (['pendiente', 'aceptado', 'rechazado', 'incierto'] as const).entries()) {
      await sembrarAdjunto(CLAVE(i + 1), { estadoEnvio: estado });
      expect((await leerAdj(pedido(i + 1))).codigo, estado).toBe(409);
    }
  });
  it('404: otro comercio, otra línea, un mensaje de texto, de asistente, inexistente, metadato vencido o ausente', async () => {
    await sembrarAdjunto(CLAVE(1), { estadoEnvio: 'enviando' }, B);
    expect((await leerAdj(pedido())).codigo).toBe(404); // el mensaje es de B
    await sembrarAdjunto(CLAVE(7), { estadoEnvio: 'enviando' });
    expect((await leerAdj(pedido(7), NUM_B, TOKEN_B)).codigo).toBe(404); // y B no pide el de A con su propia credencial
    await sembrarAdjunto(CLAVE(2), { estadoEnvio: 'enviando', phoneNumberId: NUM_A2 });
    expect((await leerAdj(pedido(2))).codigo).toBe(404);
    await sembrar(CLAVE(3), { estadoEnvio: 'enviando' });
    expect((await leerAdj(pedido(3))).codigo).toBe(404);
    await sembrarAdjunto(CLAVE(4), { estadoEnvio: 'enviando', autor: 'asistente' });
    expect((await leerAdj(pedido(4))).codigo).toBe(404);
    expect((await leerAdj(pedido(9))).codigo).toBe(404);
    const v = await sembrarAdjunto(CLAVE(5), { estadoEnvio: 'enviando' }, A, CONV1, { vence: Timestamp.fromMillis(Date.now() - 1000) });
    expect((await leerAdj(pedido(5))).codigo).toBe(404);
    await db.doc(`tenants/${A}/mediosEnviados/${v.objeto}`).delete();
    expect((await leerAdj(pedido(5))).codigo).toBe(404);
    await sembrarAdjunto(CLAVE(6), { estadoEnvio: 'enviando' });
    objetos.clear();
    expect((await leerAdj(pedido(6))).codigo).toBe(404); // el objeto ya no está
  });
  it('un comercio suspendido o una ruta inactiva no entregan bytes', async () => {
    await sembrarAdjunto(CLAVE(1), { estadoEnvio: 'enviando' });
    await db.doc(`tenants/${A}`).update({ estado: 'suspendido' });
    expect((await leerAdj(pedido())).codigo).toBe(404);
    await db.doc(`tenants/${A}`).update({ estado: 'activo' });
    await db.doc(`rutasWhatsApp/${NUM_A}`).update({ estado: 'inactivo' });
    expect((await leerAdj(pedido())).codigo).toBe(404);
  });
  it('INTEGRIDAD: bytes alterados en Storage (otro sha256 u otro tamaño) no salen: 503', async () => {
    const v = await sembrarAdjunto(CLAVE(1), { estadoEnvio: 'enviando' });
    objetos.set(v.ruta, Buffer.from('bytes-de-un-adjunto-de-prueba-jihgfedcba')); // mismo largo, otro contenido
    expect((await leerAdj(pedido())).codigo).toBe(503);
    objetos.set(v.ruta, Buffer.concat([BYTES, Buffer.from('+')]));
    expect((await leerAdj(pedido())).codigo).toBe(503);
  });
  it('una ruta del metadato fuera de `mediosEnviados` (o de otro comercio) no se lee', async () => {
    for (const [i, ruta] of ['tenants/salida-b/mediosEnviados/2026-11-11/x.jpg', `tenants/${A}/medios/2026-11-11/x.jpg`, `tenants/${A}/mediosEnviados/../x.jpg`].entries()) {
      await sembrarAdjunto(CLAVE(i + 1), { estadoEnvio: 'enviando' }, A, CONV1, { ruta });
      expect((await leerAdj(pedido(i + 1))).codigo, ruta).toBe(404);
    }
  });
  it('el registro lleva solo {tenantId, codigo, tamano}: nada del mensaje, la conversación, la ruta ni la leyenda', async () => {
    const lineas: string[] = [];
    for (const n of ['log', 'info', 'warn', 'error'] as const) vi.spyOn(console, n).mockImplementation((...a: unknown[]) => { lineas.push(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); });
    const { default: logger } = await import('../../functions/node_modules/firebase-functions/lib/logger/index.js') as unknown as { default: Record<string, (...a: unknown[]) => void> };
    for (const n of ['log', 'info', 'warn', 'error']) vi.spyOn(logger, n).mockImplementation((...a: unknown[]) => { lineas.push(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); });
    const v = await sembrarAdjunto(CLAVE(1), { estadoEnvio: 'enviando' });
    await leerAdj(pedido());
    const todo = lineas.join('\n');
    expect(todo).toContain('leerAdjuntoPersona');
    for (const prohibido of [CLAVE(1), CONV1, CONV1.slice(3), CONV1.slice(-4), v.objeto, 'mediosEnviados', 'LEYENDA-DE-PRUEBA', NUM_A]) expect(todo, prohibido).not.toContain(prohibido);
  });
});

describe('adjuntos: confirmar y contar igual que un texto', () => {
  it('un adjunto `aceptado` suma UN mensaje de persona al mes, como un texto', async () => {
    await sembrarAdjunto(CLAVE(1), { estadoEnvio: 'enviando' });
    expect((await confirmar({ mensajeId: CLAVE(1), conversacionId: CONV1, resultado: 'aceptado', idMeta: 'wamid.ADJ' })).codigo).toBe(200);
    expect((await metricas())['mensajesPersona']).toBe(1);
  });
  it('la huella de un adjunto ata (conversación, persona, bytes, tipo, leyenda, nombre) y no coincide con la de un texto', () => {
    const h = SALIDA.huellaDeAdjunto(CONV1, 'u-ana', SHA, 'image', 'hola', '');
    expect(SALIDA.huellaDeAdjunto(CONV1, 'u-ana', SHA, 'image', 'hola', '')).toBe(h);
    for (const otra of [
      SALIDA.huellaDeAdjunto(CONV2, 'u-ana', SHA, 'image', 'hola', ''), SALIDA.huellaDeAdjunto(CONV1, 'u-bruno', SHA, 'image', 'hola', ''),
      SALIDA.huellaDeAdjunto(CONV1, 'u-ana', 'f'.repeat(64), 'image', 'hola', ''), SALIDA.huellaDeAdjunto(CONV1, 'u-ana', SHA, 'document', 'hola', ''),
      SALIDA.huellaDeAdjunto(CONV1, 'u-ana', SHA, 'image', 'hola!', ''), SALIDA.huellaDeAdjunto(CONV1, 'u-ana', SHA, 'image', 'hola', 'a.pdf'),
      SALIDA.huellaDeEnvio(CONV1, 'u-ana', 'hola'),
    ]) expect(otra).not.toBe(h);
    expect(h).not.toContain('hola');
  });
});

// ===========================================================================
// Correcciones de la revisión de B2
// ===========================================================================
describe('reclamar: el relé exige las dos cabeceras para un adjunto, y el orden dentro de una conversación se respeta', () => {
  const SOLO_RELE = { 'x-novuchat-adjuntos-rele': '1' };
  const LAS_DOS = { ...CON_ADJUNTOS, ...SOLO_RELE };
  const porRele = () => db.doc(`rutasWhatsApp/${NUM_A}`).update({ canalSalida: 'rele' });

  it('NEGATIVA: en una ruta `rele`, solo la cabecera vieja NO entrega el adjunto (queda pendiente y caduca); los textos de otra conversación salen', async () => {
    await sembrarAdjunto(CLAVE(1), { ts: Timestamp.fromMillis(Date.now() - 30_000) });
    await sembrar(CLAVE(2), { ts: Timestamp.fromMillis(Date.now() - 20_000) }, A, CONV2);
    await porRele();
    const r = entregados(await reclamar(NUM_A, TOKEN_A, {}, CON_ADJUNTOS));
    expect(r.map((m) => m.mensajeId)).toEqual([CLAVE(2)]);
    expect((await msg(CLAVE(1)))['estadoEnvio']).toBe('pendiente');
    await refMsg(CLAVE(1)).update({ ts: Timestamp.fromMillis(Date.now() - 10 * MIN) });
    await reclamar(NUM_A, TOKEN_A, {}, CON_ADJUNTOS);
    expect(await msg(CLAVE(1))).toMatchObject({ estadoEnvio: 'rechazado', codigoEnvio: 'caducado', reintentable: true });
  });

  it('NEGATIVA: solo la cabecera nueva, o la nueva con otro valor que «1», tampoco', async () => {
    await sembrarAdjunto(CLAVE(1));
    await porRele();
    expect(entregados(await reclamar(NUM_A, TOKEN_A, {}, SOLO_RELE))).toEqual([]);
    for (const v of ['0', 'true', '', '2']) {
      expect(entregados(await reclamar(NUM_A, TOKEN_A, {}, { ...CON_ADJUNTOS, 'x-novuchat-adjuntos-rele': v })), v).toEqual([]);
    }
    expect((await msg(CLAVE(1)))['estadoEnvio']).toBe('pendiente');
  });

  it('con LAS DOS en «1» sale UNO por lote, con `canal: rele` y `claveRele` de 48 hex', async () => {
    await sembrarAdjunto(CLAVE(1), { ts: Timestamp.fromMillis(Date.now() - 40_000) });
    await sembrarAdjunto(CLAVE(2), { ts: Timestamp.fromMillis(Date.now() - 30_000) });
    await porRele();
    const r = entregados(await reclamar(NUM_A, TOKEN_A, {}, LAS_DOS)) as unknown as Array<Record<string, unknown>>;
    expect(r.map((m) => m['mensajeId'])).toEqual([CLAVE(1)]);
    expect(r[0]).toMatchObject({ tipo: 'image', canal: 'rele', texto: '' });
    expect(r[0]!['claveRele']).toMatch(/^[0-9a-f]{48}$/);
    expect((await msg(CLAVE(1)))['estadoEnvio']).toBe('enviando');
    expect((await msg(CLAVE(2)))['estadoEnvio']).toBe('pendiente');
  });

  it('la ruta `graph` no necesita la cabecera nueva', async () => {
    await sembrarAdjunto(CLAVE(1));
    const [m] = entregados(await reclamar(NUM_A, TOKEN_A, {}, CON_ADJUNTOS)) as unknown as Array<Record<string, unknown>>;
    expect(m).toMatchObject({ mensajeId: CLAVE(1), canal: 'graph' });
  });

  it('A1, A2, T3 en una conversación: el lote 1 entrega A1 (y no A2 ni T3); el 2, A2 y T3 EN ORDEN; los textos de OTRA conversación salen en el lote 1', async () => {
    await sembrarAdjunto(CLAVE(1), { ts: Timestamp.fromMillis(Date.now() - 50_000) });
    await sembrarAdjunto(CLAVE(2), { ts: Timestamp.fromMillis(Date.now() - 40_000) });
    await sembrar(CLAVE(3), { ts: Timestamp.fromMillis(Date.now() - 30_000) });
    await sembrar(CLAVE(4), { ts: Timestamp.fromMillis(Date.now() - 20_000) }, A, CONV2);
    const lote1 = entregados(await reclamar(NUM_A, TOKEN_A, {}, CON_ADJUNTOS)).map((m) => m.mensajeId);
    expect(lote1).toEqual([CLAVE(1), CLAVE(4)]);
    expect((await msg(CLAVE(3)))['estadoEnvio']).toBe('pendiente');
    const lote2 = entregados(await reclamar(NUM_A, TOKEN_A, {}, CON_ADJUNTOS)).map((m) => m.mensajeId);
    expect(lote2).toEqual([CLAVE(2), CLAVE(3)]); // A2 y T3, en ese orden
  });

  it('SIN la cabecera: los textos detrás de un adjunto de ESA conversación esperan; sin adjuntos pendientes el texto sale como siempre', async () => {
    await sembrarAdjunto(CLAVE(1), { ts: Timestamp.fromMillis(Date.now() - 50_000) });
    await sembrar(CLAVE(2), { ts: Timestamp.fromMillis(Date.now() - 40_000) });
    await sembrar(CLAVE(3), { ts: Timestamp.fromMillis(Date.now() - 30_000) }, A, CONV2);
    expect(entregados(await reclamar()).map((m) => m.mensajeId)).toEqual([CLAVE(3)]);
    expect((await msg(CLAVE(2)))['estadoEnvio']).toBe('pendiente');
    // sin ningún adjunto pendiente nada se retiene
    await refMsg(CLAVE(1)).delete();
    expect(entregados(await reclamar()).map((m) => m.mensajeId)).toEqual([CLAVE(2)]);
  });
});

describe('leerAdjuntoPersona con firma HMAC', () => {
  const firmado = (cuerpo: unknown, secreto: string, marcaMs: number, numero = NUM_A) => {
    const marca = String(marcaMs);
    const firma = createHmac('sha256', secreto).update(`${marca}.`).update(Buffer.from(JSON.stringify(cuerpo))).digest('hex');
    return llamar((INDICE as Record<string, unknown>)['leerAdjuntoPersona'], numero, null, cuerpo, 'POST',
      { 'x-novuchat-timestamp': marca, 'x-novuchat-signature': `sha256=${firma}` });
  };
  it('firma válida: 200 con los bytes', async () => {
    await sembrarAdjunto(CLAVE(1), { estadoEnvio: 'enviando' });
    const r = await firmado(pedido(), TOKEN_A, Date.now());
    expect(r.codigo).toBe(200);
    expect(Buffer.isBuffer(r.cuerpo) && r.cuerpo.equals(BYTES)).toBe(true);
  });
  it('firma de OTRO número, vencida, de cuerpo alterado o sin marca: 401', async () => {
    await sembrarAdjunto(CLAVE(1), { estadoEnvio: 'enviando' });
    expect((await firmado(pedido(), TOKEN_B, Date.now())).codigo).toBe(401);
    expect((await firmado(pedido(), TOKEN_A, Date.now() - 10 * MIN)).codigo).toBe(401);
    expect((await firmado(pedido(), TOKEN_A, Date.now() + 10 * MIN)).codigo).toBe(401);
    const marca = String(Date.now());
    const firmaOtroCuerpo = createHmac('sha256', TOKEN_A).update(`${marca}.`).update(Buffer.from(JSON.stringify(pedido(2)))).digest('hex');
    const r = await llamar((INDICE as Record<string, unknown>)['leerAdjuntoPersona'], NUM_A, null, pedido(), 'POST',
      { 'x-novuchat-timestamp': marca, 'x-novuchat-signature': `sha256=${firmaOtroCuerpo}` });
    expect(r.codigo).toBe(401);
  });
});

// ===========================================================================
// RETOMAR (plan 23/11/2026, C5 y C8): la PLANTILLA en el reclamo y en la métrica
// ===========================================================================
describe('reclamar plantillas (C5): solo con la cabecera `x-novuchat-plantillas: 1`; la caducidad no mira la ventana', () => {
  const CON_PLANTILLAS = { 'x-novuchat-plantillas': '1' };
  const HORA = 3_600_000;
  const cerrarVentana = (conv = CONV1) => db.doc(`tenants/${A}/conversaciones/${conv}`).update({ ultimoEntranteEn: Timestamp.fromMillis(Date.now() - 30 * HORA) });
  const sembrarPlantilla = (clave: string, o: Datos = {}, conv = CONV1) => sembrar(clave, {
    tipo: 'plantilla', texto: '', plantilla: { nombre: 'retomar_consulta', idioma: 'es', parametros: ['Comercio de Prueba'] }, huella: 'h', ...o,
  }, A, conv);
  const entregadosLibres = (r: Respuesta) => entregados(r) as unknown as Array<Record<string, unknown>>;

  it('CON la cabecera y la ventana CERRADA se entrega, con `texto:\'\'`, el tipo y `plantilla`, y pasa a `enviando`', async () => {
    await cerrarVentana();
    await sembrarPlantilla(CLAVE(1));
    const [m] = entregadosLibres(await reclamar(NUM_A, TOKEN_A, {}, CON_PLANTILLAS));
    expect(m).toEqual({
      mensajeId: CLAVE(1), conversacionId: CONV1, claveRele: SALIDA.claveReleDe(A, CONV1, CLAVE(1)), to: CONV1.slice(3), texto: '',
      tipo: 'plantilla', canal: 'graph', plantilla: { nombre: 'retomar_consulta', idioma: 'es', parametros: ['Comercio de Prueba'] },
    });
    expect((await msg(CLAVE(1)))['estadoEnvio']).toBe('enviando');
  });

  it('NEGATIVA: SIN la cabecera (o con otro valor) no se entrega: queda `pendiente` y a los 2 min caduca', async () => {
    await cerrarVentana();
    await sembrarPlantilla(CLAVE(1));
    expect(entregados(await reclamar())).toEqual([]);
    for (const v of ['0', 'true', '', '2']) expect(entregados(await reclamar(NUM_A, TOKEN_A, {}, { 'x-novuchat-plantillas': v }))).toEqual([]);
    expect(entregados(await reclamar(NUM_A, TOKEN_A, {}, { 'x-novuchat-adjuntos': '1' }))).toEqual([]); // la de adjuntos no vale
    expect((await msg(CLAVE(1)))['estadoEnvio']).toBe('pendiente');
    await refMsg(CLAVE(1)).update({ ts: Timestamp.fromMillis(Date.now() - 10 * MIN) });
    await reclamar();
    expect(await msg(CLAVE(1))).toMatchObject({ estadoEnvio: 'rechazado', codigoEnvio: 'caducado', reintentable: false });
    expect(await metricas()).toEqual({});
  });

  it('el TEXTO con la ventana cerrada sigue caducando (la excepción es solo de la plantilla)', async () => {
    await cerrarVentana();
    await sembrar(CLAVE(1));
    expect(entregados(await reclamar(NUM_A, TOKEN_A, {}, CON_PLANTILLAS))).toEqual([]);
    expect(await msg(CLAVE(1))).toMatchObject({ estadoEnvio: 'rechazado', codigoEnvio: 'caducado' });
  });

  it('la plantilla de más de 2 minutos caduca aunque lleve la cabecera', async () => {
    await cerrarVentana();
    await sembrarPlantilla(CLAVE(1), { ts: Timestamp.fromMillis(Date.now() - 3 * MIN) });
    expect(entregados(await reclamar(NUM_A, TOKEN_A, {}, CON_PLANTILLAS))).toEqual([]);
    expect(await msg(CLAVE(1))).toMatchObject({ estadoEnvio: 'rechazado', codigoEnvio: 'caducado', reintentable: false });
  });

  it('NEGATIVA: una plantilla guardada con la forma rota no sale (nombre, idioma, parámetros), y caduca', async () => {
    await cerrarVentana();
    const malas: Datos[] = [
      { plantilla: { nombre: 'Retomar', idioma: 'es', parametros: ['x'] } }, { plantilla: { nombre: 'retomar_consulta', idioma: 'ES', parametros: ['x'] } },
      { plantilla: { nombre: 'retomar_consulta', idioma: 'es', parametros: [] } }, { plantilla: { nombre: 'retomar_consulta', idioma: 'es', parametros: ['a\nb'] } },
      { plantilla: { nombre: 'retomar_consulta', idioma: 'es', parametros: ['a\tb'] } }, { plantilla: { nombre: 'retomar_consulta', idioma: 'es', parametros: ['a    b'] } },
      { plantilla: { nombre: 'retomar_consulta', idioma: 'es', parametros: ['x'.repeat(61)] } }, { plantilla: { nombre: 'retomar_consulta', idioma: 'es', parametros: [7] } },
      { plantilla: { nombre: 'retomar_consulta', idioma: 'es', parametros: Array(11).fill('x') } }, { plantilla: 'retomar_consulta' },
    ];
    for (const [i, mala] of malas.entries()) {
      await sembrarPlantilla(CLAVE(i + 1), mala);
      expect(entregados(await reclamar(NUM_A, TOKEN_A, {}, CON_PLANTILLAS)), JSON.stringify(mala)).toEqual([]);
      expect((await msg(CLAVE(i + 1)))['estadoEnvio']).toBe('pendiente');
    }
  });

  it('una plantilla de OTRA línea no sale por esta', async () => {
    await cerrarVentana();
    await sembrarPlantilla(CLAVE(1), { phoneNumberId: NUM_A2 });
    expect(entregados(await reclamar(NUM_A, TOKEN_A, {}, CON_PLANTILLAS))).toEqual([]);
  });

  it('lote mixto: el orden dentro de una conversación se respeta (una plantilla retenida corta lo posterior de ella; otras conversaciones siguen)', async () => {
    await cerrarVentana();
    await db.doc(`tenants/${A}/conversaciones/${CONV2}`).update({ ultimoEntranteEn: Timestamp.fromMillis(Date.now() - MIN) });
    await sembrarPlantilla(CLAVE(1), { ts: Timestamp.fromMillis(Date.now() - 40_000) });
    await sembrar(CLAVE(2), { ts: Timestamp.fromMillis(Date.now() - 30_000) });          // texto posterior en CONV1 (ventana cerrada)
    await sembrar(CLAVE(3), { ts: Timestamp.fromMillis(Date.now() - 20_000) }, A, CONV2); // otra conversación, abierta
    expect(entregados(await reclamar()).map((m) => m.mensajeId)).toEqual([CLAVE(3)]);     // sin cabecera: solo CONV2
    expect((await msg(CLAVE(1)))['estadoEnvio']).toBe('pendiente');
    const r = await reclamar(NUM_A, TOKEN_A, {}, CON_PLANTILLAS);
    expect(entregados(r).map((m) => m.mensajeId)).toEqual([CLAVE(1)]);                    // el texto posterior ya caducó por la ventana
    expect(await msg(CLAVE(2))).toMatchObject({ estadoEnvio: 'rechazado', codigoEnvio: 'caducado' });
  });
});

describe('plantillas: confirmar y contar en `plantillasPersona` (C8), aparte de `mensajesPersona`', () => {
  const plantilla = (clave: string, o: Datos = {}) => sembrar(clave, { tipo: 'plantilla', texto: '', plantilla: { nombre: 'retomar_consulta', idioma: 'es', parametros: ['x'] }, estadoEnvio: 'enviando', ...o });
  const c = (n: number, resultado: string, extra: Datos = {}) => ({ mensajeId: CLAVE(n), conversacionId: CONV1, resultado, ...extra });

  it('`aceptado` suma una vez en `plantillasPersona` y NO en `mensajesPersona`', async () => {
    await plantilla(CLAVE(1));
    expect((await confirmar(c(1, 'aceptado', { idMeta: 'wamid.1' }))).codigo).toBe(200);
    expect(await metricas()).toEqual({ plantillasPersona: 1 });
    expect(await msg(CLAVE(1))).toMatchObject({ estadoEnvio: 'aceptado', contado: true });
    expect((await confirmar(c(1, 'aceptado', { idMeta: 'wamid.1' }))).codigo).toBe(200); // repetido: sin efecto
    expect(await metricas()).toEqual({ plantillasPersona: 1 });
  });
  it('`rechazado` no suma', async () => {
    await plantilla(CLAVE(1));
    expect((await confirmar(c(1, 'rechazado', { codigo: 'NV-PLANTILLA-FORMA' }))).codigo).toBe(200);
    expect(await msg(CLAVE(1))).toMatchObject({ estadoEnvio: 'rechazado', codigoEnvio: 'NV-PLANTILLA-FORMA' });
    expect(await metricas()).toEqual({});
  });
  it('`incierto` suma; si pasa a `rechazado` resta UNA vez; si pasa a `aceptado` no suma de nuevo', async () => {
    await plantilla(CLAVE(1)); await plantilla(CLAVE(2));
    await confirmar(c(1, 'incierto')); await confirmar(c(2, 'incierto'));
    expect(await metricas()).toEqual({ plantillasPersona: 2 });
    await confirmar(c(1, 'rechazado', { codigo: '132001' }));
    await confirmar(c(2, 'aceptado', { idMeta: 'wamid.2' }));
    expect(await metricas()).toEqual({ plantillasPersona: 1 });
    expect(await confirmar(c(1, 'aceptado', { idMeta: 'wamid.1' }))).toMatchObject({ codigo: 409 }); // una sola resolución del incierto
    expect(await metricas()).toEqual({ plantillasPersona: 1 });
  });
  it('un `enviando` viejo de plantilla pasa a `incierto` y cuenta en `plantillasPersona`', async () => {
    await plantilla(CLAVE(1), { reclamadoEn: Timestamp.fromMillis(Date.now() - 5 * MIN) });
    await reclamar();
    expect(await msg(CLAVE(1))).toMatchObject({ estadoEnvio: 'incierto', contado: true });
    expect(await metricas()).toEqual({ plantillasPersona: 1 });
  });
  it('un TEXTO sigue contando en `mensajesPersona` (sin regresión)', async () => {
    await sembrar(CLAVE(1), { estadoEnvio: 'enviando' });
    await confirmar(c(1, 'aceptado', { idMeta: 'wamid.1' }));
    expect(await metricas()).toEqual({ mensajesPersona: 1 });
  });
});

// ===========================================================================
describe('campaña saliente (PR-A): `autor: campana` solo con plantilla, 0 parámetros y botones', () => {
  const CON_PLANTILLAS = { 'x-novuchat-plantillas': '1' };
  const BOTONES = [{ indice: 0, payload: 'cs:si:camp-prueba' }, { indice: 1, payload: 'cs:no:camp-prueba' }];
  const PLANTILLA = { nombre: 'campana_prueba', idioma: 'es', parametros: [] as string[], botones: BOTONES };
  const sembrarCampana = (clave: string, o: Datos = {}, conv = CONV1) => sembrar(clave, {
    autor: 'campana', tipo: 'plantilla', texto: '', plantilla: PLANTILLA, huella: 'h', ...o,
  }, A, conv);
  const libres = (r: Respuesta) => entregados(r) as unknown as Array<Record<string, unknown>>;
  const cerrarVentana = () => db.doc(`tenants/${A}/conversaciones/${CONV1}`).update({ ultimoEntranteEn: Timestamp.fromMillis(Date.now() - 30 * 3_600_000) });

  // PR-C: la campaña ya NO pasa por un `pendiente` en la cola de las personas. El script escribe DESTINATARIOS y autoriza una tanda; el
  // reclamo materializa el mensaje directamente en `enviando` (`salidaCampana.ts`). Estas pruebas (baja, marcas, botones, conteo) corren
  // ahora sobre esa materialización; los topes y la cola propia están en `salida-campana.test.ts`.
  const CAMPANA = 'camp-prueba';
  const CONFIG = { porTanda: 45, porDia: 200, porReclamo: 3, ventanaDias: 60, pausaErroresPct: 10, pausaMinimoEnviados: 10, pausaNoPct: 25 };
  const CLAVE_CAMPANA = (conv: string) => `camp_${CAMPANA}_${conv.slice(3)}`;
  /** Ruta con puntero y plantilla, cifras, campaña `enCurso` y los destinatarios, con la ventana de las conversaciones CERRADA (30 h). */
  const prepararCampana = async (destinatarios: string[] = [CONV1]) => {
    await db.doc(`rutasWhatsApp/${NUM_A}`).update({
      campanaSalienteEnCurso: CAMPANA,
      plantillas: { campana: { nombre: 'campana_prueba', idioma: 'es', categoria: 'UTILITY', estado: 'APPROVED', variables: 0, cabecera: 'ninguna', botones: 2 } },
    });
    await db.doc(`tenants/${A}/config/campanaSaliente`).set(CONFIG);
    await db.doc(`tenants/${A}/campanasSalientes/${CAMPANA}`).set({
      estado: 'enCurso', phoneNumberId: NUM_A, plantilla: { nombre: 'campana_prueba', idioma: 'es', categoria: 'UTILITY' }, prueba: false, creadaEn: Timestamp.now(),
      total: destinatarios.length, conteos: {}, tanda: { id: 't1', cupo: 45, usados: 0, calidad: 'VERDE', autorizadaEn: Timestamp.now() }, tandasHechas: [],
      materializados: 0, aceptados: 0, rechazados: 0, inciertos: 0,
    });
    for (const d of destinatarios) {
      await db.doc(`tenants/${A}/conversaciones/${d}`).update({ ultimoEntranteEn: Timestamp.fromMillis(Date.now() - 30 * 3_600_000) });
      await db.doc(`tenants/${A}/campanasSalientes/${CAMPANA}/destinatarios/${d}`).set({ estado: 'pendiente', fechaBase: Timestamp.fromMillis(Date.now() - 2 * 86_400_000) });
    }
  };
  const destino = async (conv: string) => (await db.doc(`tenants/${A}/campanasSalientes/${CAMPANA}/destinatarios/${conv}`).get()).data() ?? {};

  it('se materializa con sus botones y 0 parámetros, con la ventana cerrada, directamente en `enviando`', async () => {
    await prepararCampana();
    const [m] = libres(await reclamar(NUM_A, TOKEN_A, {}, CON_PLANTILLAS));
    expect(m).toMatchObject({ mensajeId: CLAVE_CAMPANA(CONV1), tipo: 'plantilla', texto: '', plantilla: { nombre: 'campana_prueba', idioma: 'es', parametros: [], botones: BOTONES } });
    expect(await msg(CLAVE_CAMPANA(CONV1))).toMatchObject({ estadoEnvio: 'enviando', autor: 'campana', contado: false });
    expect(await destino(CONV1)).toMatchObject({ estado: 'enviado', mensajeId: CLAVE_CAMPANA(CONV1) });
  });

  it('NIEGA: campaña con tipo TEXTO no se entrega (autor campana solo con plantilla)', async () => {
    await sembrar(CLAVE(1), { autor: 'campana', tipo: 'text', texto: 'hola' });
    expect(libres(await reclamar(NUM_A, TOKEN_A, {}, CON_PLANTILLAS))).toEqual([]);
    expect((await msg(CLAVE(1)))['estadoEnvio']).toBe('pendiente');
  });

  it('NIEGA: un autor ajeno (`otro`) no se entrega, ni siquiera como plantilla', async () => {
    await sembrarCampana(CLAVE(1), { autor: 'otro' });
    expect(libres(await reclamar(NUM_A, TOKEN_A, {}, CON_PLANTILLAS))).toEqual([]);
    expect((await msg(CLAVE(1)))['estadoEnvio']).toBe('pendiente');
  });

  it('NIEGA: Retomar (autor persona) con 0 parámetros no sale, ni con botones', async () => {
    await sembrarCampana(CLAVE(1), { autor: 'persona', plantilla: { nombre: 'campana_prueba', idioma: 'es', parametros: [] } });
    await sembrarCampana(CLAVE(2), { autor: 'persona' }, CONV2);
    expect(libres(await reclamar(NUM_A, TOKEN_A, {}, CON_PLANTILLAS))).toEqual([]);
    expect((await msg(CLAVE(1)))['estadoEnvio']).toBe('pendiente');
    expect((await msg(CLAVE(2), A, CONV2))['estadoEnvio']).toBe('pendiente');
  });

  it.each([
    ['3 botones', { ...PLANTILLA, botones: [...BOTONES, { indice: 1, payload: 'cs:x:camp-prueba' }] }],
    ['índice repetido', { ...PLANTILLA, botones: [BOTONES[0], { indice: 0, payload: 'cs:no:camp-prueba' }] }],
    ['índice 2', { ...PLANTILLA, botones: [{ indice: 2, payload: 'cs:si:camp-prueba' }] }],
    ['payload con espacio', { ...PLANTILLA, botones: [{ indice: 0, payload: 'cs si' }] }],
    ['payload de 129', { ...PLANTILLA, botones: [{ indice: 0, payload: 'a'.repeat(129) }] }],
    ['botones vacíos', { ...PLANTILLA, botones: [] }],
    ['campo extra en un botón', { ...PLANTILLA, botones: [{ indice: 0, payload: 'cs:si:camp-prueba', url: 'x' }] }],
    ['11 parámetros', { ...PLANTILLA, parametros: Array(11).fill('x') }],
  ])('NIEGA (PR-C): un `pendiente` de campaña a mano con %s no sale: se cancela `fueraDeCola` (la campaña solo sale por su cola)', async (_n, plantilla) => {
    await sembrarCampana(CLAVE(1), { plantilla });
    expect(libres(await reclamar(NUM_A, TOKEN_A, {}, CON_PLANTILLAS))).toEqual([]);
    expect(await msg(CLAVE(1))).toMatchObject({ estadoEnvio: 'rechazado', codigoEnvio: 'fueraDeCola', reintentable: false, contado: false });
  });

  it('NIEGA (PR-C): un `pendiente` de campaña válido y reciente, a mano, tampoco sale (antes sí salía): `fueraDeCola`, sin timbre ni conteo', async () => {
    const timbre = vi.fn(async () => true);
    vi.stubGlobal('fetch', timbre);
    await sembrarCampana(CLAVE(1));
    expect(libres(await reclamar(NUM_A, TOKEN_A, {}, CON_PLANTILLAS))).toEqual([]);
    expect(await msg(CLAVE(1))).toMatchObject({ estadoEnvio: 'rechazado', codigoEnvio: 'fueraDeCola' });
    expect(timbre).not.toHaveBeenCalled();
    expect(await metricas()).toEqual({});
  });

  it.each([
    ['una baja del contacto (`bajas/wa_591…`)', 'baja', () => db.doc(`tenants/${A}/bajas/${CONV1}`).set({ canal: 'whatsapp', origen: 'boton_campana', campanaId: 'camp-prueba', desde: Timestamp.now() })],
    ['`noContactar`', 'marcas', () => db.doc(`tenants/${A}/conversaciones/${CONV1}`).update({ noContactar: true })],
    ['`bloqueada`', 'marcas', () => db.doc(`tenants/${A}/conversaciones/${CONV1}`).update({ bloqueada: true })],
  ])('NIEGA: una campaña a un contacto con %s no se materializa: queda `omitido/%s`, sin mensaje, sin timbre', async (_n, motivo, marcar) => {
    const timbre = vi.fn(async () => true);
    vi.stubGlobal('fetch', timbre);
    await prepararCampana();
    await marcar();
    expect(libres(await reclamar(NUM_A, TOKEN_A, {}, CON_PLANTILLAS))).toEqual([]);
    expect(await destino(CONV1)).toMatchObject({ estado: 'omitido', motivo });
    expect((await refMsg(CLAVE_CAMPANA(CONV1)).get()).exists).toBe(false);
    expect(timbre).not.toHaveBeenCalled();
    expect(await metricas()).toEqual({});
  });

  it('control: la misma campaña a un contacto sin baja ni marcas SÍ se materializa; y otra baja (otro teléfono) no la frena', async () => {
    await prepararCampana();
    await db.doc(`tenants/${A}/bajas/${CONV2}`).set({ canal: 'whatsapp', origen: 'boton_campana', campanaId: 'camp-prueba', desde: Timestamp.now() });
    expect(libres(await reclamar(NUM_A, TOKEN_A, {}, CON_PLANTILLAS))).toHaveLength(1);
  });

  it.each([
    ['\'true\' (texto)', 'noContactar', 'true'], ['1', 'noContactar', 1], ['null', 'noContactar', null], ['un mapa', 'bloqueada', { x: 1 }],
    ['\'true\' (texto)', 'bloqueada', 'true'], ['1', 'bloqueada', 1],
  ])('M1, NIEGA: la campaña cierra ante la duda: `%s` en `%s` frena (no solo `true`)', async (_n, campo, valor) => {
    const timbre = vi.fn(async () => true);
    vi.stubGlobal('fetch', timbre);
    await prepararCampana();
    await db.doc(`tenants/${A}/conversaciones/${CONV1}`).update({ [campo]: valor });
    expect(libres(await reclamar(NUM_A, TOKEN_A, {}, CON_PLANTILLAS))).toEqual([]);
    expect(await destino(CONV1)).toMatchObject({ estado: 'omitido', motivo: 'marcas' });
    expect(timbre).not.toHaveBeenCalled();
  });

  it.each([
    ['una marca de tiempo', () => Timestamp.now()], ['`true`', () => true], ['`null`', () => null],
  ])('RIESGO, NIEGA: `riesgoEn` (%s) frena la campaña aunque `noContactar` esté ausente o en false', async (_n, valor) => {
    const timbre = vi.fn(async () => true);
    vi.stubGlobal('fetch', timbre);
    await prepararCampana();
    await db.doc(`tenants/${A}/conversaciones/${CONV1}`).update({ noContactar: false, riesgoEn: valor() });
    expect(libres(await reclamar(NUM_A, TOKEN_A, {}, CON_PLANTILLAS))).toEqual([]);
    expect(await destino(CONV1)).toMatchObject({ estado: 'omitido', motivo: 'marcas' });
    expect(timbre).not.toHaveBeenCalled();
  });

  it('RIESGO, control: `riesgoEn` solo frena a la campaña; un Retomar de persona con `riesgoEn` sigue como hoy', async () => {
    await db.doc(`tenants/${A}/conversaciones/${CONV1}`).update({ riesgoEn: Timestamp.now() });
    await sembrarCampana(CLAVE(1), { autor: 'persona', plantilla: RETOMAR });
    expect(libres(await reclamar(NUM_A, TOKEN_A, {}, CON_PLANTILLAS))).toHaveLength(1);
  });

  it('M1, control: `false` en `noContactar` y `bloqueada` NO frena la campaña', async () => {
    await prepararCampana();
    await db.doc(`tenants/${A}/conversaciones/${CONV1}`).update({ noContactar: false, bloqueada: false });
    expect(libres(await reclamar(NUM_A, TOKEN_A, {}, CON_PLANTILLAS))).toHaveLength(1);
  });

  it('el conteo de la campaña materializada va en `plantillasCampana` (no en `plantillasPersona` ni `mensajesPersona`) y suma `aceptados` en la campaña', async () => {
    await prepararCampana();
    const [m] = libres(await reclamar(NUM_A, TOKEN_A, {}, CON_PLANTILLAS));
    expect((await confirmar({ mensajeId: m!['mensajeId'], conversacionId: CONV1, resultado: 'aceptado', idMeta: 'wamid.MAT-1' })).codigo).toBe(200);
    expect(await metricas()).toEqual({ plantillasCampana: 1 });
    expect((await db.doc(`tenants/${A}/campanasSalientes/${CAMPANA}`).get()).data()).toMatchObject({ materializados: 1, aceptados: 1 });
  });

  const BAJA = () => db.doc(`tenants/${A}/bajas/${CONV1}`).set({ canal: 'whatsapp', origen: 'boton_campana', campanaId: 'camp-prueba', desde: Timestamp.now() });
  const RETOMAR = { nombre: 'retomar_consulta', idioma: 'es', parametros: ['Comercio'] };

  it('M3, NIEGA: Retomar (plantilla de persona) a un contacto con baja NO se entrega, se cancela y no hay timbre', async () => {
    const timbre = vi.fn(async () => true);
    vi.stubGlobal('fetch', timbre);
    await BAJA();
    await sembrarCampana(CLAVE(1), { autor: 'persona', plantilla: RETOMAR });
    expect(libres(await reclamar(NUM_A, TOKEN_A, {}, CON_PLANTILLAS))).toEqual([]);
    expect(await msg(CLAVE(1))).toMatchObject({ estadoEnvio: 'rechazado', codigoEnvio: 'caducado', contado: false });
    expect(timbre).not.toHaveBeenCalled();
    expect(await metricas()).toEqual({});
  });

  it('M3, control: Retomar con `noContactar` (sin baja) sigue saliendo como hoy; la baja de OTRO teléfono no la frena', async () => {
    await db.doc(`tenants/${A}/conversaciones/${CONV1}`).update({ noContactar: true });
    await db.doc(`tenants/${A}/bajas/${CONV2}`).set({ canal: 'whatsapp', origen: 'boton_campana', campanaId: 'camp-prueba', desde: Timestamp.now() });
    await sembrarCampana(CLAVE(1), { autor: 'persona', plantilla: RETOMAR });
    expect(libres(await reclamar(NUM_A, TOKEN_A, {}, CON_PLANTILLAS))).toHaveLength(1);
  });

  it('M3: un TEXTO de persona dentro de la ventana, con baja, SÍ sale (solo se le responde si él escribe)', async () => {
    await BAJA();
    await sembrar(CLAVE(1), { autor: 'persona', tipo: 'text', texto: 'hola' });
    expect(libres(await reclamar(NUM_A, TOKEN_A, {}, CON_PLANTILLAS))).toHaveLength(1);
    expect((await msg(CLAVE(1)))['estadoEnvio']).toBe('enviando');
  });

  it('un rechazo de campaña NO libera a Retomar ni toca los topes; el conteo va en `plantillasCampana`', async () => {
    const ultima = Timestamp.fromMillis(Date.now() - MIN);
    await db.doc(`tenants/${A}/conversaciones/${CONV1}`).update({ ultimaRetomadaEn: ultima, ultimaRetomadaMensajeId: CLAVE(1) });
    await db.doc(`topesDeEnvio/r_${A}`).set({ dia: '2026-11-26', mes: '2026-11', nDia: 3, nMes: 3 });
    await sembrarCampana(CLAVE(1), { estadoEnvio: 'enviando', cupoRetomarDia: '2026-11-26', cupoRetomarMes: '2026-11' });
    expect((await confirmar({ mensajeId: CLAVE(1), conversacionId: CONV1, resultado: 'rechazado', codigo: '132001' })).codigo).toBe(200);
    const conv = (await db.doc(`tenants/${A}/conversaciones/${CONV1}`).get()).data()!;
    expect(conv['ultimaRetomadaMensajeId']).toBe(CLAVE(1));
    expect((await db.doc(`topesDeEnvio/r_${A}`).get()).data()).toMatchObject({ nDia: 3, nMes: 3 });
    expect(await metricas()).toEqual({});
    await sembrarCampana(CLAVE(2), { estadoEnvio: 'enviando' });
    expect((await confirmar({ mensajeId: CLAVE(2), conversacionId: CONV1, resultado: 'aceptado', idMeta: 'wamid.C' })).codigo).toBe(200);
    expect(await metricas()).toEqual({ plantillasCampana: 1 });
  });

  it('NIEGA: confirmar una campaña de tipo texto o de autor ajeno da 404', async () => {
    await sembrar(CLAVE(1), { autor: 'campana', tipo: 'text', estadoEnvio: 'enviando' });
    await sembrarCampana(CLAVE(2), { autor: 'otro', estadoEnvio: 'enviando' });
    expect((await confirmar({ mensajeId: CLAVE(1), conversacionId: CONV1, resultado: 'aceptado', idMeta: 'wamid.1' })).codigo).toBe(404);
    expect((await confirmar({ mensajeId: CLAVE(2), conversacionId: CONV1, resultado: 'aceptado', idMeta: 'wamid.2' })).codigo).toBe(404);
    expect(await metricas()).toEqual({});
  });

  describe('PR-B (E1): `campanaEnviada` en la conversación al aceptar la plantilla de campaña', () => {
    const convDe = async (conv = CONV1) => (await db.doc(`tenants/${A}/conversaciones/${conv}`).get()).data() ?? {};
    const aceptar = (n: number, idMeta: string, conv = CONV1) =>
      confirmar({ mensajeId: CLAVE(n), conversacionId: conv, resultado: 'aceptado', idMeta });

    it('aceptada: escribe { idMeta, campanaId (de los payload de los botones), en }', async () => {
      await sembrarCampana(CLAVE(1), { estadoEnvio: 'enviando' });
      expect((await aceptar(1, 'wamid.CAMP-1')).codigo).toBe(200);
      expect((await convDe())['campanaEnviada']).toEqual({ idMeta: 'wamid.CAMP-1', campanaId: 'camp-prueba', en: expect.anything() });
    });

    it('NIEGA: rechazada o incierta no escriben `campanaEnviada` (no hay idMeta confiable)', async () => {
      await sembrarCampana(CLAVE(1), { estadoEnvio: 'enviando' });
      await sembrarCampana(CLAVE(2), { estadoEnvio: 'enviando' });
      await confirmar({ mensajeId: CLAVE(1), conversacionId: CONV1, resultado: 'rechazado', codigo: '132001' });
      await confirmar({ mensajeId: CLAVE(2), conversacionId: CONV1, resultado: 'incierto' });
      expect((await convDe())['campanaEnviada']).toBeUndefined();
    });

    it('NIEGA: Retomar (autor persona) y un texto aceptados no escriben `campanaEnviada`', async () => {
      await sembrarCampana(CLAVE(1), { autor: 'persona', plantilla: RETOMAR, estadoEnvio: 'enviando' });
      await sembrar(CLAVE(2), { estadoEnvio: 'enviando' });
      await aceptar(1, 'wamid.R1');
      await aceptar(2, 'wamid.T1');
      expect((await convDe())['campanaEnviada']).toBeUndefined();
    });

    it('NIEGA: si la conversación no existe, no la crea', async () => {
      const SIN = 'wa_59100000077';
      await sembrarCampana(CLAVE(1), { estadoEnvio: 'enviando' }, SIN);
      expect((await aceptar(1, 'wamid.X', SIN)).codigo).toBe(200);
      expect((await db.doc(`tenants/${A}/conversaciones/${SIN}`).get()).exists).toBe(false);
    });

    it('NIEGA: una campaña más NUEVA ya registrada no se pisa (confirmaciones fuera de orden); una más vieja sí se reemplaza', async () => {
      const ahora = Date.now();
      await sembrarCampana(CLAVE(1), { estadoEnvio: 'enviando', ts: Timestamp.fromMillis(ahora - 60_000) });
      await sembrarCampana(CLAVE(2), { estadoEnvio: 'enviando', ts: Timestamp.fromMillis(ahora - 30_000) });
      await aceptar(2, 'wamid.NUEVA');
      await aceptar(1, 'wamid.VIEJA');
      expect((await convDe())['campanaEnviada']).toMatchObject({ idMeta: 'wamid.NUEVA' });
      await sembrarCampana(CLAVE(3), { estadoEnvio: 'enviando', ts: Timestamp.fromMillis(ahora - 5_000) });
      await aceptar(3, 'wamid.MAS-NUEVA');
      expect((await convDe())['campanaEnviada']).toMatchObject({ idMeta: 'wamid.MAS-NUEVA' });
    });

    it('la confirmación repetida (mismo idMeta) es inofensiva y no cambia la marca', async () => {
      await sembrarCampana(CLAVE(1), { estadoEnvio: 'enviando' });
      await aceptar(1, 'wamid.CAMP-1');
      const antes = (await convDe())['campanaEnviada'];
      expect((await aceptar(1, 'wamid.CAMP-1')).codigo).toBe(200);
      expect((await convDe())['campanaEnviada']).toEqual(antes);
    });
  });
});
