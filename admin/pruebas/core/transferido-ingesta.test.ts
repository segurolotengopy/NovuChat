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
    // El teléfono va enmascarado; el número solo aparece dentro del `conversacionId`, como en las demás líneas.
    const { conversacionId, ...resto } = l[0]!;
    expect(conversacionId).toBe(`wa_${TEL}`);
    expect(JSON.stringify(resto)).not.toContain(TEL);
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

  it('la marca y su línea se escriben juntas (misma transacción) y la línea lleva la conversación', async () => {
    await entrante(A);
    await transferido(A);
    const marca = await refConv(A).get();
    const l = (await db.collection(`tenants/${A.id}/bitacora`).where('tipo', '==', 'transferencia_humano').get()).docs;
    expect(l).toHaveLength(1);
    expect(l[0]!.get('conversacionId')).toBe(`wa_${TEL}`);
    expect(l[0]!.createTime.isEqual(marca.updateTime!)).toBe(true);
  });

  it('un entrante con el evento no marca, no anota y no cuenta', async () => {
    await entrante(A);
    const antes = await conv(A);
    for (const direccion of ['entrante', undefined, 'SALIENTE']) {
      const r = await transferido(A, { direccion });
      expect(r.cuerpo, String(direccion)).toEqual({ transferido: 'rechazada' });
    }
    expect((await conv(A))['necesitaHumano']).toBeUndefined();
    expect((await conv(A))['mensajesTotal']).toBe(antes['mensajesTotal']);
    expect(await mensajes(A)).toBe(1);
    expect(await lineas(A)).toHaveLength(0);
  });

  it('con una persona en la conversación no marca ni anota; con su turno vencido sí', async () => {
    await entrante(A);
    const turno = (ms: number) => ({ turno: { responde: 'persona', tomadoPor: 'u-ana', tomadoEn: Timestamp.fromMillis(ms), actividadPersonaEn: Timestamp.fromMillis(ms) } });
    await refConv(A).update(turno(Date.now()));
    expect((await transferido(A)).cuerpo).toEqual({ transferido: 'no_aplicado' });
    expect((await conv(A))['necesitaHumano']).toBeUndefined();
    expect(await lineas(A)).toHaveLength(0);
    await refConv(A).update(turno(Date.now() - 48 * 3_600_000));
    expect((await transferido(A)).cuerpo).toEqual({ transferido: 'marcada' });
  });

  it('un motivo de 40 caracteres llega entero a la Bitácora (por el evento y por el pase)', async () => {
    const motivo = `m${'a'.repeat(39)}`;
    await entrante(A);
    await transferido(A, { motivo });
    await refConv(A).update({ necesitaHumanoEn: Timestamp.fromMillis(Date.now() - 25 * 3_600_000) });
    await llamar(A, { telefono: TEL, direccion: 'saliente', tipo: 'text', texto: 'le paso con recepción', pase: { motivo } });
    expect((await lineas(A)).map((l) => l['codigo'])).toEqual([motivo, motivo]);
  });

  it('un entrante común no puede traer la marca por el cuerpo', async () => {
    await llamar(A, { telefono: TEL, direccion: 'entrante', tipo: 'text', texto: 'hola', necesitaHumano: true, motivo: 'x' });
    expect((await conv(A))['necesitaHumano']).toBeUndefined();
    expect(await lineas(A)).toHaveLength(0);
  });
});

// EL PASE EN UN SALIENTE NORMAL (`pase: { motivo }`; auditoría de producción, punto 7): el mensaje se cuenta como
// siempre y, en la misma transacción, queda la marca; la Bitácora recibe una sola línea por pase.
describe('pase en un saliente contado', () => {
  const saliente = (c: Comercio, extra: Record<string, unknown> = {}) =>
    llamar(c, { telefono: TEL, direccion: 'saliente', tipo: 'text', texto: 'le paso con recepción', ...extra });
  const PASE = { pase: { motivo: 'consulta_precio' } };
  const vencerVentana = () => refConv(A).update({ atencionDesde: Timestamp.fromMillis(Date.now() - 25 * 3_600_000) });

  it('deja la marca, UNA línea de Bitácora con conversacionId y el mensaje contado una vez; repetido, no suma línea', async () => {
    await entrante(A);
    const antes = await conv(A);
    expect((await saliente(A, PASE)).codigo).toBe(200);
    const d = await conv(A);
    expect(d['necesitaHumano']).toBe(true);
    expect(d['necesitaHumanoEn']).toBeDefined();
    expect(d['mensajesTotal']).toBe((antes['mensajesTotal'] as number) + 1);
    expect(d['mensajesVentana']).toBe((antes['mensajesVentana'] as number) + 1);
    expect(d['ultimoMensaje']).toBe('le paso con recepción');
    expect(await mensajes(A)).toBe(2);
    const l = await lineas(A);
    expect(l).toHaveLength(1);
    expect(l[0]).toMatchObject({ codigo: 'consulta_precio', conversacionId: `wa_${TEL}`, resultado: 'ok' });
    // El teléfono va enmascarado; el número solo aparece dentro del `conversacionId`, como en las demás líneas.
    expect(l[0]!['destinoEnmascarado']).toContain('****');
    expect((await saliente(A, PASE)).codigo).toBe(200);
    expect(await lineas(A)).toHaveLength(1);
    expect((await conv(A))['necesitaHumanoEn']).toEqual(d['necesitaHumanoEn']);
  });

  it('en un entrante se ignora', async () => {
    await llamar(A, { telefono: TEL, direccion: 'entrante', tipo: 'text', texto: 'hola', ...PASE });
    expect((await conv(A))['necesitaHumano']).toBeUndefined();
    expect((await conv(A))['mensajesTotal']).toBe(1);
    expect(await lineas(A)).toHaveLength(0);
  });

  it('motivo inválido o forma rara: se ignora el pase y el mensaje se cuenta igual', async () => {
    await entrante(A);
    for (const pase of [{ motivo: 'Con Espacios' }, { motivo: 7 }, {}, 'consulta', ['x'], null, true]) {
      expect((await saliente(A, { pase })).codigo).toBe(200);
    }
    expect((await conv(A))['necesitaHumano']).toBeUndefined();
    expect((await conv(A))['mensajesTotal']).toBe(8);
    expect(await lineas(A)).toHaveLength(0);
  });

  it('contacto bloqueado: el saliente se cuenta como siempre y no se marca', async () => {
    await entrante(A);
    await refConv(A).update({ bloqueada: true });
    expect((await saliente(A, PASE)).codigo).toBe(200);
    expect((await conv(A))['necesitaHumano']).toBeUndefined();
    expect(await lineas(A)).toHaveLength(0);
  });

  const marcadaHace = (ms: number) => refConv(A).update({ necesitaHumano: true, necesitaHumanoEn: Timestamp.fromMillis(Date.now() - ms) });

  it('la marca vencida (24 h) se limpia con el siguiente mensaje contado, entrante o saliente', async () => {
    await entrante(A);
    for (const contar of [() => entrante(A), () => saliente(A)]) {
      await marcadaHace(25 * 3_600_000);
      await contar();
      const d = await conv(A);
      expect(d['necesitaHumano']).toBeUndefined();
      expect(d['necesitaHumanoEn']).toBeUndefined();
    }
  });

  it('NEGATIVA: un pase de hace 15 minutos sobrevive a una ventana nueva', async () => {
    await entrante(A);
    await marcadaHace(15 * 60_000);
    await vencerVentana();
    await entrante(A);
    expect((await conv(A))['necesitaHumano']).toBe(true);
    await saliente(A);
    expect((await conv(A))['necesitaHumano']).toBe(true);
  });

  it('NEGATIVA: con el turno vigente de una persona, el pase no marca ni anota', async () => {
    await entrante(A);
    const ahora = Timestamp.now();
    await refConv(A).update({ turno: { responde: 'persona', tomadoPor: 'u-ana', tomadoEn: ahora, actividadPersonaEn: ahora } });
    expect((await saliente(A, PASE)).codigo).toBe(200);
    expect((await conv(A))['necesitaHumano']).toBeUndefined();
    expect(await lineas(A)).toHaveLength(0);
  });
});
