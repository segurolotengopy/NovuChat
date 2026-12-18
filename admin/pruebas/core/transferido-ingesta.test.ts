/**
 * EL EVENTO `transferido` DE LA INGESTA (pase a recepción; Casa Bermejo, ajuste 11, 17/12/2026).
 * La `ingesta` REAL contra el emulador. Lo que se sostiene, negando:
 *  1. Marca `necesitaHumano` y deja UNA línea `transferencia_humano` (codigo = motivo), sin mensaje ni conteo.
 *  2. Idempotente por conversación dentro de 24 h: el segundo pase no escribe ni suma línea; pasada la ventana, vuelve a marcar.
 *  3. Otro comercio no puede marcarla: la conversación sale de la ruta autenticada, nunca del cuerpo.
 *  4. Sin conversación previa no se crea nada; un contacto bloqueado no se marca; un comercio suspendido recibe 409.
 *  5. Un motivo con forma rara cae en `otro`; el `texto` jamás se guarda; un cuerpo malformado se rechaza (400).
 *  6. Sin firma, 401. Cero mensajes por conversación.
 * Números y valores de prueba: ninguno real.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { marcaVigente, motivoDeTransferencia } from '../../functions/src/core/turno/transferencia.ts';

const PROYECTO = 'demo-novuchat-pruebas';
process.env['FIRESTORE_EMULATOR_HOST'] = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = PROYECTO;
const TOKENES = { a: 'valor-de-prueba-transf-a', b: 'valor-de-prueba-transf-b' };
process.env['INGESTA_CLIENTE05'] = TOKENES.a;
process.env['INGESTA_CLIENTE06'] = TOKENES.b;

const { ingesta } = await import('../../functions/src/index.ts');
const { getFirestore, Timestamp } = await import('firebase-admin/firestore');
const db = getFirestore();

interface Comercio { id: string; numero: string; alias: string; token: string }
const A: Comercio = { id: 'transf-a', numero: '1000000961', alias: 'cliente05', token: TOKENES.a };
const B: Comercio = { id: 'transf-b', numero: '1000000962', alias: 'cliente06', token: TOKENES.b };
interface Respuesta { codigo: number; cuerpo: Record<string, unknown> }

async function llamar(c: Comercio, cuerpo: Record<string, unknown>, token = c.token): Promise<Respuesta> {
  const cab: Record<string, string> = { 'x-novuchat-numero': c.numero, authorization: `Bearer ${token}`, 'content-type': 'application/json' };
  const leer = (n: string) => cab[n.toLowerCase()];
  const peticion = { method: 'POST', body: cuerpo, rawBody: Buffer.from(JSON.stringify(cuerpo)), headers: cab, get: leer, header: leer };
  const r: Respuesta = { codigo: 0, cuerpo: {} };
  const res = {
    status(n: number) { r.codigo = n; return res; }, send(b: unknown) { r.cuerpo = { texto: b }; return res; },
    json(b: unknown) { r.cuerpo = b as Record<string, unknown>; return res; },
    setHeader() { return res; }, getHeader() { return undefined; }, set() { return res; }, on() { return res; }, end() { return res; },
  };
  await (ingesta as unknown as (q: unknown, s: unknown) => Promise<void>)(peticion, res);
  return r;
}
const TEL = '59100941';
const entrante = (c: Comercio, tel = TEL) => llamar(c, { telefono: tel, direccion: 'entrante', tipo: 'text', texto: 'hola' });
const transferido = (c: Comercio, extra: Record<string, unknown> = {}, tel = TEL) =>
  llamar(c, { telefono: tel, direccion: 'saliente', tipo: 'text', evento: 'transferido', motivo: 'consulta_precio', ...extra });
type Datos = Record<string, unknown>;
const refConv = (c: Comercio, tel = TEL) => db.doc(`tenants/${c.id}/conversaciones/wa_${tel}`);
const conv = async (c: Comercio, tel = TEL): Promise<Datos> => (await refConv(c, tel).get()).data() ?? {};
const lineas = async (c: Comercio) =>
  (await db.collection(`tenants/${c.id}/bitacora`).where('tipo', '==', 'transferencia_humano').get()).docs.map((d) => d.data());
const mensajes = async (c: Comercio, tel = TEL) => (await refConv(c, tel).collection('mensajes').get()).docs.length;

async function limpiar(c: Comercio) {
  for (const col of ['auditoria', 'bitacora', 'metricas']) {
    for (const d of (await db.collection(`tenants/${c.id}/${col}`).get()).docs) await d.ref.delete();
  }
  for (const d of (await db.collection(`tenants/${c.id}/conversaciones`).get()).docs) {
    for (const m of (await d.ref.collection('mensajes').get()).docs) await m.ref.delete();
    await d.ref.delete();
  }
}
beforeAll(async () => {
  for (const c of [A, B]) {
    await limpiar(c);
    await db.doc(`rutasWhatsApp/${c.numero}`).set({ tenantId: c.id, flujo: 'agendamiento', aliasSecreto: c.alias, estado: 'activo' });
    await db.doc(`tenants/${c.id}`).set({ nombre: `Comercio ${c.id}`, estado: 'activo', plan: 'pro' });
  }
}, 120_000);
afterAll(async () => { for (const c of [A, B]) { await limpiar(c); await db.doc(`rutasWhatsApp/${c.numero}`).delete(); } });
beforeEach(async () => {
  for (const c of [A, B]) {
    await limpiar(c);
    await db.doc(`tenants/${c.id}`).set({ nombre: `Comercio ${c.id}`, estado: 'activo', plan: 'pro' });
    await db.doc(`tenants/${c.id}/cuenta/estado`).set({ plan: 'pro', estadoPago: 'al_dia' });
  }
});

describe('piezas puras', () => {
  it('motivo: solo la clave; lo demás cae en otro', () => {
    expect(motivoDeTransferencia('consulta_precio')).toBe('consulta_precio');
    for (const malo of ['', 'Consulta', '1abc', 'a b', 'a'.repeat(41), 'x/y', null, 7, {}, undefined]) {
      expect(motivoDeTransferencia(malo)).toBe('otro');
    }
  });
  it('marca vigente solo si es true, con fecha válida y de menos de 24 h', () => {
    const ahora = Date.UTC(2026, 11, 18, 12);
    expect(marcaVigente(true, Timestamp.fromMillis(ahora - 3_600_000), ahora)).toBe(true);
    expect(marcaVigente(true, Timestamp.fromMillis(ahora - 25 * 3_600_000), ahora)).toBe(false);
    expect(marcaVigente(true, undefined, ahora)).toBe(false);
    expect(marcaVigente(true, Timestamp.fromMillis(ahora + 3_600_000), ahora)).toBe(false);
    expect(marcaVigente('true', Timestamp.fromMillis(ahora), ahora)).toBe(false);
    expect(marcaVigente(false, Timestamp.fromMillis(ahora), ahora)).toBe(false);
  });
});

describe('transferido contra la ingesta', () => {
  it('marca necesitaHumano y deja una línea, sin mensaje ni conteo', async () => {
    expect((await entrante(A)).codigo).toBe(200);
    const antes = await conv(A);
    const r = await transferido(A, { texto: 'dato personal que no debe guardarse' });
    expect(r.codigo).toBe(200);
    expect(r.cuerpo).toEqual({ transferido: 'marcada' });
    const d = await conv(A);
    expect(d['necesitaHumano']).toBe(true);
    expect(d['necesitaHumanoEn']).toBeDefined();
    expect(d['mensajesTotal']).toBe(antes['mensajesTotal']);
    expect(d['mensajesVentana']).toBe(antes['mensajesVentana']);
    expect(await mensajes(A)).toBe(1);
    const l = await lineas(A);
    expect(l).toHaveLength(1);
    expect(l[0]!['codigo']).toBe('consulta_precio');
    expect(JSON.stringify(l[0])).not.toContain('dato personal');
    expect(JSON.stringify(l[0])).not.toContain(TEL);
  });

  it('idempotente en 24 h: el segundo pase no escribe ni suma línea; vencida la marca, vuelve a marcar', async () => {
    await entrante(A);
    expect((await transferido(A)).cuerpo).toEqual({ transferido: 'marcada' });
    expect((await transferido(A)).cuerpo).toEqual({ transferido: 'ya_marcada' });
    expect(await lineas(A)).toHaveLength(1);
    await refConv(A).update({ necesitaHumanoEn: Timestamp.fromMillis(Date.now() - 25 * 3_600_000) });
    expect((await transferido(A, { motivo: 'otro_tema' })).cuerpo).toEqual({ transferido: 'marcada' });
    expect(await lineas(A)).toHaveLength(2);
  });

  it('otro comercio no puede marcarla: un tenantId en el cuerpo se ignora', async () => {
    await entrante(A);
    await entrante(B, '59100942');
    const r = await transferido(B, { tenantId: A.id, conversacionId: `wa_${TEL}` }, TEL);
    expect(r.cuerpo).toEqual({ transferido: 'rechazada' });
    expect((await conv(A))['necesitaHumano']).toBeUndefined();
    expect(await lineas(A)).toHaveLength(0);
    expect((await conv(B, TEL))).toEqual({});
  });

  it('sin firma: 401 y no escribe', async () => {
    await entrante(A);

    await refConv(A).update({ necesitaHumano: false });
    expect((await llamar(A, { telefono: TEL, evento: 'transferido', motivo: 'x' }, 'valor-ajeno')).codigo).toBe(401);
    expect((await conv(A))['necesitaHumano']).toBe(false);
  });

  it('sin conversación previa: rechazada y no la crea', async () => {
    const r = await transferido(A);
    expect(r.cuerpo).toEqual({ transferido: 'rechazada' });
    expect(await conv(A)).toEqual({});
    const bit = (await db.collection(`tenants/${A.id}/bitacora`).get()).docs.map((d) => d.data());
    expect(bit.some((x) => x['tipo'] === 'transferencia_humano')).toBe(false);
    expect(bit.some((x) => x['codigo'] === 'transf_sin_conversacion')).toBe(true);
  });

  it('contacto bloqueado: no se marca', async () => {
    await entrante(A);
    await refConv(A).update({ bloqueada: true });
    const r = await transferido(A);
    expect(r.cuerpo).toEqual({ transferido: 'no_aplicado' });
    expect((await conv(A))['necesitaHumano']).toBeUndefined();
    expect(await lineas(A)).toHaveLength(0);
  });

  it('comercio suspendido: 409 y no se marca', async () => {
    await entrante(A);
    await db.doc(`tenants/${A.id}`).update({ estado: 'suspendido' });
    expect((await transferido(A)).codigo).toBe(409);
    expect((await conv(A))['necesitaHumano']).toBeUndefined();
  });

  it('motivo con forma rara cae en otro; teléfono malformado, 400', async () => {
    await entrante(A);
    await transferido(A, { motivo: 'Hola <script> ; drop' });
    expect((await lineas(A))[0]!['codigo']).toBe('otro');
    for (const malo of ['', 'abc', '5910094100000000', 7, null]) {
      expect((await llamar(A, { telefono: malo, evento: 'transferido', motivo: 'x' })).codigo).toBe(400);
    }
  });

  it('un entrante común no puede traer la marca por el cuerpo', async () => {
    await llamar(A, { telefono: TEL, direccion: 'entrante', tipo: 'text', texto: 'hola', necesitaHumano: true, motivo: 'x' });
    expect((await conv(A))['necesitaHumano']).toBeUndefined();
    expect(await lineas(A)).toHaveLength(0);
  });
});
