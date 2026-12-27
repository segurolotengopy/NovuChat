/** CRM externo: `procesarEventoCrm` contra el emulador, con `fetch` y DNS falsos. Números y valores de prueba: ninguno real. */
import { IP_PUBLICA } from './direccion-de-ejemplo.ts';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHmac } from 'node:crypto';

process.env['FIRESTORE_EMULATOR_HOST'] = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = 'demo-novuchat-pruebas';
const { initializeApp, getApps } = await import('firebase-admin/app');
if (getApps().length === 0) initializeApp({ projectId: 'demo-novuchat-pruebas' });
const { getFirestore, Timestamp } = await import('firebase-admin/firestore');
// LA CONSOLA SE INTERVIENE ANTES DE IMPORTAR EL EMISOR: firebase-functions guarda una copia de los métodos de
// `console` al cargarse, y intervenir después no atrapa nada. Fuera de la captura todo se reenvía tal cual.
const capturado: string[] = [];
let capturando = false;
for (const nivel of ['debug', 'info', 'log', 'warn', 'error'] as const) {
  const previo = console[nivel].bind(console);
  console[nivel] = ((...args: unknown[]) => {
    if (capturando) { capturado.push(args.map((a) => String(a)).join(' ')); return; }
    previo(...args);
  }) as typeof console.info;
}
const { procesarEventoCrm } = await import('../../../functions/src/modulos/crm-externo/emisor.ts');
const db = getFirestore();

const T = 'emisor-a';
const OTRO = 'emisor-b';
const KEY = 'clave-de-prueba-01';
const EV = 'e'.repeat(64);
const TEL = '59100000077';
const AHORA = Date.UTC(2026, 11, 21, 15);
const SECRETO = 'secreto-de-prueba-no-real';
const ref = () => db.doc(`tenants/${T}/salidaCrm/${EV}`);

type Llamada = { url: string; init: RequestInit };
function falso(status: number, cuerpo = '{}', llamadas: Llamada[] = []) {
  const f = vi.fn(async (url: unknown, init?: RequestInit) => {
    llamadas.push({ url: String(url), init: init ?? {} });
    return new Response(cuerpo, { status });
  });
  return { f: f as unknown as typeof fetch, llamadas };
}
const dns = async () => [IP_PUBLICA];
const deps = (f: typeof fetch, extra: Record<string, unknown> = {}) => ({
  db, tenantId: T, eventId: EV, ahoraMs: AHORA + 1000, fetch: f, resolverDns: dns, secretoDe: (a: string) => (a === 'crm01' ? SECRETO : null), ...extra,
});

async function sembrar(doc: Record<string, unknown> = {}) {
  await ref().set({
    tipo: 'contact.seen', ocurridoEn: Timestamp.fromMillis(AHORA), vence: Timestamp.fromMillis(AHORA + 7 * 86_400_000),
    telefono: TEL, nombre: 'Persona de Prueba', fuente: 'whatsapp', ...doc,
  });
}
const estado = async () => (await ref().get()).data() ?? {};

async function limpiar() {
  for (const t of [T, OTRO]) {
    for (const d of (await db.collection(`tenants/${t}/salidaCrm`).get()).docs) await d.ref.delete();
    await db.doc(`tenants/${t}/crmExterno/destino`).delete();
    await db.doc(`tenants/${t}/bajas/wa_${TEL}`).delete();
  }
  await db.doc(`crmClaves/${KEY}`).delete();
  await db.doc('plataforma/crmExterno').delete();
}
beforeEach(async () => {
  await limpiar();
  await db.doc(`tenants/${T}/crmExterno/destino`).set({ keyId: KEY, alias: 'crm01', activo: true });
  await db.doc(`crmClaves/${KEY}`).set({ tenantId: T });
  await db.doc('plataforma/crmExterno').set({ urlBase: 'https://crm.ejemplo.com' });
});
afterAll(limpiar);

describe('envío', () => {
  it('correcto: enviado, con la firma verificable contra el cuerpo enviado', async () => {
    await sembrar();
    const { f, llamadas } = falso(202);
    await procesarEventoCrm(deps(f));
    expect((await estado())['estado']).toBe('enviado');
    expect(llamadas).toHaveLength(1);
    const { url, init } = llamadas[0]!;
    expect(url).toBe('https://crm.ejemplo.com/v1/webhooks/novuchat');
    expect(init.redirect).toBe('manual');
    const h = init.headers as Record<string, string>;
    expect(h['X-NovuChat-Key-Id']).toBe(KEY);
    const esperada = 'sha256=' + createHmac('sha256', SECRETO).update(`${h['X-NovuChat-Timestamp']}.${init.body as string}`).digest('hex');
    expect(h['X-NovuChat-Signature']).toBe(esperada);
    const c = JSON.parse(init.body as string);
    expect(c.event_id).toBe(EV);
    expect(c.contact.phone_e164).toBe(`+${TEL}`);
    expect(c.contact.full_name).toBe('Persona de Prueba');
  });
  it('un 200 duplicate_ignored queda duplicado', async () => {
    await sembrar();
    await procesarEventoCrm(deps(falso(200, '{"status":"duplicate_ignored"}').f));
    expect((await estado())['estado']).toBe('duplicado');
  });
});

describe('errores y cuerpo acotado', () => {
  it('el error de red no se relanza crudo: sin cause y con un código fijo', async () => {
    await sembrar();
    const crudo = Object.assign(new Error(`fallo hacia https://crm.ejemplo.com con ${TEL}`), { name: 'TypeError', cause: new Error('detalle') });
    const f = (async () => { throw crudo; }) as unknown as typeof fetch;
    const e = await procesarEventoCrm(deps(f)).then(() => null, (x: Error) => x);
    expect(e).not.toBeNull();
    expect(e!.message).toBe('crm-externo: TypeError');
    expect(e!.cause).toBeUndefined();
    expect(e!.message).not.toContain(TEL);
  });
  it('lee como máximo 4 KB del cuerpo de la respuesta', async () => {
    await sembrar();
    let leidos = 0;
    const trozo = new TextEncoder().encode('x'.repeat(1024));
    const cuerpo = new ReadableStream<Uint8Array>({ pull(c) { leidos += 1; c.enqueue(trozo); if (leidos > 100) c.close(); } });
    const f = (async () => new Response(cuerpo, { status: 202 })) as unknown as typeof fetch;
    await procesarEventoCrm(deps(f));
    expect((await estado())['estado']).toBe('enviado');
    expect(leidos).toBeLessThan(20);
  });
});

describe('NIEGA', () => {
  it('un keyId de otro comercio no llama a fetch', async () => {
    await sembrar();
    await db.doc(`crmClaves/${KEY}`).set({ tenantId: OTRO });
    const { f, llamadas } = falso(202);
    await procesarEventoCrm(deps(f));
    expect(llamadas).toHaveLength(0);
    expect((await estado())['estado']).toBe('clave_ajena');
  });
  it('un DNS privado no llama a fetch', async () => {
    await sembrar();
    const { f, llamadas } = falso(202);
    await procesarEventoCrm(deps(f, { resolverDns: async () => [IP_PUBLICA, '10.0.0.5'] }));
    expect(llamadas).toHaveLength(0);
    const e = await estado();
    expect(e['estado']).toBe('rechazado');
    expect(e['motivo']).toBe('destino_privado');
  });
  it('un DNS que falla o no devuelve nada no llama a fetch', async () => {
    await sembrar();
    const { f, llamadas } = falso(202);
    await procesarEventoCrm(deps(f, { resolverDns: async () => { throw new Error('x'); } }));
    expect(llamadas).toHaveLength(0);
    expect((await estado())['estado']).toBe('rechazado');
  });
  it.each([[401, '{"reason":"signature_mismatch"}', 'signature_mismatch'], [400, '{}', 'http_400']])('%i: rechazado sin lanzar error', async (st, cuerpo, motivo) => {
    await sembrar();
    await procesarEventoCrm(deps(falso(st, cuerpo).f));
    const e = await estado();
    expect(e['estado']).toBe('rechazado');
    expect(e['motivo']).toBe(motivo);
  });
  it.each([429, 503])('%i: lanza error y suma intentos', async (st) => {
    await sembrar();
    await expect(procesarEventoCrm(deps(falso(st).f))).rejects.toThrow();
    let e = await estado();
    expect(e['intentos']).toBe(1);
    expect(e['estado']).toBeUndefined();
    await expect(procesarEventoCrm(deps(falso(st).f))).rejects.toThrow();
    e = await estado();
    expect(e['intentos']).toBe(2);
  });
  it('tiempo agotado: lanza error y suma intentos', async () => {
    await sembrar();
    const f = (async () => { throw Object.assign(new Error('tiempo'), { name: 'TimeoutError' }); }) as unknown as typeof fetch;
    await expect(procesarEventoCrm(deps(f))).rejects.toThrow();
    const e = await estado();
    expect(e['intentos']).toBe(1);
    expect(e['ultimoCodigo']).toBe('TimeoutError');
  });
  it('caducado (25 h) no llama a fetch', async () => {
    await sembrar();
    const { f, llamadas } = falso(202);
    await procesarEventoCrm(deps(f, { ahoraMs: AHORA + 25 * 3_600_000 }));
    expect(llamadas).toHaveLength(0);
    expect((await estado())['estado']).toBe('caducado');
  });
  it('un estado final ya escrito no llama a fetch ni cambia', async () => {
    await sembrar({ estado: 'enviado' });
    const { f, llamadas } = falso(202);
    await procesarEventoCrm(deps(f));
    expect(llamadas).toHaveLength(0);
    expect((await estado())['estado']).toBe('enviado');
  });
  it('un documento inexistente no hace nada', async () => {
    const { f, llamadas } = falso(202);
    await procesarEventoCrm(deps(f));
    expect(llamadas).toHaveLength(0);
  });
  it('un 3xx no se sigue: queda rechazado y hay una sola llamada', async () => {
    await sembrar();
    const { f, llamadas } = falso(302);
    await procesarEventoCrm(deps(f));
    expect(llamadas).toHaveLength(1);
    const e = await estado();
    expect(e['estado']).toBe('rechazado');
    expect(e['motivo']).toBe('redireccion');
  });
  it('permiso true con una baja existente: superado y sin fetch', async () => {
    await sembrar({ tipo: 'consent.updated', optInMarketing: true });
    await db.doc(`tenants/${T}/bajas/wa_${TEL}`).set({ creadoEn: Timestamp.now() });
    const { f, llamadas } = falso(202);
    await procesarEventoCrm(deps(f));
    expect(llamadas).toHaveLength(0);
    expect((await estado())['estado']).toBe('superado');
  });
  it('el permiso sin baja sí se envía', async () => {
    await sembrar({ tipo: 'consent.updated', optInMarketing: true });
    const { f, llamadas } = falso(202);
    await procesarEventoCrm(deps(f));
    expect(llamadas).toHaveLength(1);
  });
  it('sin secreto: sin_secreto y sin fetch', async () => {
    await sembrar();
    const { f, llamadas } = falso(202);
    await procesarEventoCrm(deps(f, { secretoDe: () => null }));
    expect(llamadas).toHaveLength(0);
    expect((await estado())['estado']).toBe('sin_secreto');
  });
  it('sin destino, destino inactivo o dirección inválida: sin_destino y sin fetch', async () => {
    const { f, llamadas } = falso(202);
    await sembrar();
    await db.doc(`tenants/${T}/crmExterno/destino`).set({ keyId: KEY, alias: 'crm01', activo: false });
    await procesarEventoCrm(deps(f));
    expect((await estado())['estado']).toBe('sin_destino');
    await ref().delete();
    await sembrar();
    await db.doc(`tenants/${T}/crmExterno/destino`).set({ keyId: KEY, alias: 'crm01', activo: true });
    await db.doc('plataforma/crmExterno').set({ urlBase: 'http://127.0.0.1' });
    await procesarEventoCrm(deps(f));
    expect((await estado())['estado']).toBe('sin_destino');
    expect(llamadas).toHaveLength(0);
  });
  it('el registro no contiene el teléfono ni el nombre', async () => {
    await sembrar();
    capturado.length = 0;
    capturando = true;
    await procesarEventoCrm(deps(falso(202).f));
    await ref().set({ tipo: 'contact.seen', ocurridoEn: Timestamp.fromMillis(AHORA), telefono: TEL, nombre: 'Persona de Prueba' });
    await expect(procesarEventoCrm(deps(falso(503).f))).rejects.toThrow();
    capturando = false;
    const texto = capturado.join('');
    expect(texto.length).toBeGreaterThan(10);
    expect(texto).not.toContain(TEL);
    expect(texto).not.toContain('Persona de Prueba');
    expect(texto).not.toContain('crm.ejemplo.com');
  });
});
