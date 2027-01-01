/**
 * LA SEÑAL DE CRISIS (`no_contactar` + `riesgo: true`) ESCRIBE `riesgoEn`, NEGANDO.
 *
 * La función `ingesta` real contra el emulador. `riesgoEn` solo debe aparecer con las dos
 * cosas a la vez; cualquier otra forma lo deja ausente. Lo respeta `reclamarRescates`.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { FLUJOS_CON_PROTECCION, cuerpoDelEntrante } from './lib/reporte-entrante';

const PROYECTO = 'demo-novuchat-pruebas';
process.env['FIRESTORE_EMULATOR_HOST'] = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = PROYECTO;
const TOKEN = 'valor-de-prueba-del-riesgo';
process.env['INGESTA_CLIENTE19'] = TOKEN;

const { initializeApp, getApps } = await import('firebase-admin/app');
if (!getApps().some((a) => a.name === '[DEFAULT]')) initializeApp({ projectId: PROYECTO });
const { getFirestore } = await import('firebase-admin/firestore');
const db = getFirestore();
const { ingesta } = await import('../functions/src/ingesta.ts');
const { leerRafaga } = await import('../functions/src/core/conversacion/rafaga.ts');

const T = 'riesgo-ingesta';
const NUMERO = '1000000089';

async function llamar(cuerpo: Record<string, unknown>): Promise<number> {
  const cabeceras: Record<string, string> = {
    'x-novuchat-numero': NUMERO, authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json',
  };
  const leer = (n: string) => cabeceras[n.toLowerCase()];
  const peticion = {
    method: 'POST', body: cuerpo, rawBody: Buffer.from(JSON.stringify(cuerpo)),
    headers: cabeceras, get: leer, header: leer,
  };
  let codigo = 0;
  const respuesta = {
    status(c: number) { codigo = c; return respuesta; },
    send() { return respuesta; }, json() { return respuesta; },
    setHeader() { return respuesta; }, getHeader() { return undefined; },
    set() { return respuesta; }, on() { return respuesta; }, end() { return respuesta; },
  };
  await (ingesta as unknown as (q: unknown, s: unknown) => Promise<void>)(peticion, respuesta);
  return codigo;
}

let n = 0;
const tel = () => `5917000${String(6000 + ++n).padStart(4, '0')}`;
const conv = async (t: string) => (await db.doc(`tenants/${T}/conversaciones/wa_${t}`).get()).data() as Record<string, unknown>;
const entrante = (t: string, extra: Record<string, unknown>) =>
  llamar({ direccion: 'entrante', tipo: 'text', texto: 'hola', telefono: t, ...extra });

beforeAll(async () => {
  await db.recursiveDelete(db.doc(`tenants/${T}`));
  await db.doc(`rutasWhatsApp/${NUMERO}`).set({ tenantId: T, flujo: 'venta', aliasSecreto: 'cliente19', estado: 'activo' });
  await db.doc(`tenants/${T}`).set({ nombre: 'Riesgo', estado: 'activo', plan: 'basico', flujos: ['venta'], vertical: 'venta', modulos: ['productos', 'pedidos'] });
  await db.doc(`tenants/${T}/cuenta/estado`).set({ plan: 'impulso', estadoPago: 'al_dia' });
}, 120_000);

describe('señal de crisis en la ingesta', () => {
  it('`no_contactar` + `riesgo: true` deja noContactar y riesgoEn', async () => {
    const t = tel();
    expect(await entrante(t, { evento: 'no_contactar', riesgo: true })).toBe(200);
    const c = await conv(t);
    expect(c['noContactar']).toBe(true);
    expect(c['riesgoEn']).toBeDefined();
  });

  it('`no_contactar` sin `riesgo`, `riesgo` sin `no_contactar`, o `riesgo` con otro valor: NO escriben riesgoEn', async () => {
    for (const extra of [
      { evento: 'no_contactar' }, { riesgo: true }, { evento: 'no_contactar', riesgo: 'true' },
      { evento: 'no_contactar', riesgo: 1 }, { evento: 'horarios_ofrecidos', riesgo: true },
    ]) {
      const t = tel();
      expect(await entrante(t, extra)).toBe(200);
      expect((await conv(t))['riesgoEn'], JSON.stringify(extra)).toBeUndefined();
    }
  });

  it('un mensaje posterior sin la señal no borra riesgoEn', async () => {
    const t = tel();
    await entrante(t, { evento: 'no_contactar', riesgo: true });
    await entrante(t, { texto: 'otra cosa' });
    expect((await conv(t))['riesgoEn']).toBeDefined();
  });
});

describe.each(FLUJOS_CON_PROTECCION)('protección de la conversación con el cuerpo REAL de %s', (archivo) => {
  it('con la marca el servidor escribe noContactar y riesgoEn', async () => {
    const t = tel();
    expect(await llamar(cuerpoDelEntrante(archivo, { from: t, mensajeId: `wamid.A${t}`, riesgoEscrito: true }))).toBe(200);
    const c = await conv(t);
    expect(c['noContactar']).toBe(true);
    expect(c['riesgoEn']).toBeDefined();
  });

  it('NIEGA: un pedido de no ser contactado deja solo noContactar; un mensaje normal, ninguna', async () => {
    for (const [texto, noContactar] of [['no me escribas más', true], ['hola', undefined]] as const) {
      const t = tel();
      expect(await llamar(cuerpoDelEntrante(archivo, { from: t, mensajeId: `wamid.B${t}`, texto, textoReporte: texto, riesgoEscrito: false }))).toBe(200);
      const c = await conv(t);
      expect(c['noContactar'], texto).toBe(noContactar);
      expect(c['riesgoEn'], texto).toBeUndefined();
    }
  });
});

describe('el `adId` del mensaje entrante (ficha del anuncio en una ráfaga)', () => {
  const AD = '12345678';
  const guardado = async (t: string, idMeta: string) =>
    (await db.collection(`tenants/${T}/conversaciones/wa_${t}/mensajes`).where('idMeta', '==', idMeta).get()).docs[0]?.data();
  const fragmentos = async (t: string, idMeta: string) => (await leerRafaga(db, T, t, idMeta)).fragmentos;

  it('un entrante con `adId` válido lo guarda y el fragmento de la ráfaga lo lleva', async () => {
    const t = tel();
    await entrante(t, { idMeta: `wamid.OK${t}`, adId: AD });
    expect(await guardado(t, `wamid.OK${t}`)).toMatchObject({ adId: AD });
    expect((await fragmentos(t, `wamid.OK${t}`))[0]).toMatchObject({ adId: AD });
  });
  it('NIEGA: un saliente y una forma inválida no se guardan', async () => {
    const t = tel();
    await entrante(t, { idMeta: `wamid.MAL${t}`, adId: '1234abc8' });
    await llamar({ direccion: 'saliente', tipo: 'text', texto: 'respuesta', telefono: t, idMeta: `wamid.SAL${t}`, adId: AD });
    expect(await guardado(t, `wamid.MAL${t}`)).not.toHaveProperty('adId');
    expect(await guardado(t, `wamid.SAL${t}`)).not.toHaveProperty('adId');
  });
  it('NIEGA: el mensaje que trae la señal de crisis no guarda el `adId`', async () => {
    const t = tel();
    await entrante(t, { idMeta: `wamid.R${t}`, evento: 'no_contactar', riesgo: true, adId: AD });
    expect((await conv(t))['riesgoEn']).toBeDefined();
    expect(await guardado(t, `wamid.R${t}`)).not.toHaveProperty('adId');
    for (const f of await fragmentos(t, `wamid.R${t}`)) expect(f).not.toHaveProperty('adId');
  });
  it('NIEGA: en una conversación ya protegida el entrante con `adId` válido no lo guarda ni lo devuelve', async () => {
    const t = tel();
    await entrante(t, { evento: 'no_contactar', riesgo: true });
    await entrante(t, { idMeta: `wamid.P${t}`, adId: AD });
    expect(await guardado(t, `wamid.P${t}`)).not.toHaveProperty('adId');
    const f = await fragmentos(t, `wamid.P${t}`);
    expect(f.some((x) => x.idMeta === `wamid.P${t}`)).toBe(true);
    for (const x of f) expect(x).not.toHaveProperty('adId');
  });
});
