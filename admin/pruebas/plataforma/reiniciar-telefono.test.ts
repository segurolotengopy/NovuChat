/**
 * `reiniciarTelefono` (functions/src/plataforma/reinicioTelefono/reiniciarTelefono.ts) — LA CALLABLE REAL CONTRA EL EMULADOR,
 * con un n8n de mentira (`fetch` sustituido) y un almacén de Storage en memoria. Datos sintéticos: el repositorio es público.
 *
 * Se escribe NEGANDO: primero lo que tiene que fallar (no propietario, sesión vieja, comercio inexistente / dado de baja / reservado /
 * excluido, teléfono inválido, token vencido / usado / de otro usuario / de otro teléfono, confirmación distinta, huella cambiada, flujo fuera de la
 * lista cerrada o con nodos prohibidos, n8n caído, PUT ambiguo, contacto bloqueado, respaldo que no se puede guardar) y recién después el camino feliz.
 * Cada negada comprueba además que NO se escribió lo que no debía.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const PROYECTO = 'demo-novuchat-pruebas';
process.env['FIRESTORE_EMULATOR_HOST'] = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = PROYECTO;
process.env['MEDIOS_DOBLE'] = '1';
process.env['REINICIO_DOBLE'] = '1';
const LLAVE = 'llave-ficticia-solo-para-pruebas-0001';
process.env['REINICIO_N8N_API_KEY'] = LLAVE;

const { initializeApp, getApps } = await import('firebase-admin/app');
if (getApps().length === 0) initializeApp({ projectId: PROYECTO });
const { reiniciarTelefono, fijarEsperaDePrueba } = await import('../../functions/src/plataforma/reinicioTelefono/reiniciarTelefono.ts');
const { fijarAlmacenDeMediosDePrueba } = await import('../../functions/src/core/medios/almacen.ts');
const { getFirestore, Timestamp } = await import('firebase-admin/firestore');
const db = getFirestore();

const T = 'reinicio-a';
const TEL = '59170000001';
const OTRO = '59170000002';
const PN = 'pn0001';
const BASE = 'https://n8n.ejemplo.invalid';
const ID_FLUJO = 'abc123XYZ';
const NOMBRE = `NovuChat — Prueba (${T})`;
const CONFIG = 'plataforma/reinicioTelefono';
const CONV = `tenants/${T}/conversaciones/wa_${TEL}`;
const SESION = `tenants/${T}/sesionesDeTurno/${PN}~venta-minima~wa_${TEL}`;
const SESION_AJENA = `tenants/${T}/sesionesDeTurno/${PN}~venta-minima~wa_${OTRO}`;
const SESION_OTRO_ESPACIO = `tenants/${T}/sesionesDeTurno/${PN}~chat~wa_${TEL}`;
const CUPO = `tenants/${T}/cuposDeTurno/${PN}~pedidos~wa_${TEL}~2026-12-10T10`;

const AHORA_S = () => Math.floor(Date.now() / 1000);
const propietario = (uid = 'prop-r', authTime = AHORA_S()) => ({ uid, token: { nc: { p: true }, firebase: { sign_in_provider: 'google.com' }, auth_time: authTime } });
const admin = { uid: `adm-${T}`, token: { nc: { t: { [T]: 'admin' } }, firebase: { sign_in_provider: 'password' }, email_verified: true, auth_time: AHORA_S() } };

type Peticion = Parameters<typeof reiniciarTelefono.run>[0];
const correr = (data: Record<string, unknown>, auth: object | null = propietario()) =>
  reiniciarTelefono.run({ data, auth, rawRequest: {} } as unknown as Peticion) as Promise<Record<string, any>>;
const verificar = (extra: Record<string, unknown> = {}, auth: object | null = propietario()) => correr({ modo: 'verificar', tenantId: T, tel: TEL, ...extra }, auth);
const confirmar = (token: string, extra: Record<string, unknown> = {}, auth: object | null = propietario()) =>
  correr({ modo: 'confirmar', tenantId: T, tel: TEL, confirmacionUltimos4: TEL.slice(-4), confirmacionTenant: T, token, ...extra }, auth);
const codigoDe = async (p: Promise<unknown>) => { try { await p; } catch (e: any) { return { code: e.code as string, detalle: e.details?.codigo as string | undefined }; } return null; };

// --- n8n de mentira ---------------------------------------------------------------------------------------------------------------
let flujo: Record<string, any>;
let flujosExtra: Array<{ id: string; name: string }>;
let alPut: (() => Promise<void>) | null = null;
let puts = 0; let caido = false; let romperTrasPut = false; let huboPut = false; let llaveIncorrecta = false;
const flujoSano = () => ({
  id: ID_FLUJO, name: NOMBRE, active: true, nodes: [{ name: 'Config', type: 'n8n-nodes-base.set' }], connections: {}, settings: { executionOrder: 'v1' },
  staticData: { global: { fichas: { [TEL]: { etapa: 'menu' }, [OTRO]: { etapa: 'pago' } }, otro: 7 } },
});
const respuesta = (status: number, cuerpo: unknown) => Promise.resolve({ ok: status < 400, status, json: async () => cuerpo });
function fetchFalso(url: string | URL, init?: RequestInit): Promise<unknown> {
  if (caido) return Promise.reject(new TypeError('red caída'));
  const u = String(url); const metodo = init?.method ?? 'GET';
  const cab = (init?.headers ?? {}) as Record<string, string>;
  if (llaveIncorrecta || cab['X-N8N-API-KEY'] !== LLAVE) return respuesta(401, {});
  const pedida = new URL(u);
  if (pedida.origin !== new URL(BASE).origin) return respuesta(404, {});
  const ruta = pedida.pathname + pedida.search;
  if (ruta.startsWith('/api/v1/workflows?')) return respuesta(200, { data: [{ id: ID_FLUJO, name: flujo['name'] }, ...flujosExtra] });
  if (ruta === `/api/v1/workflows/${ID_FLUJO}`) {
    if (metodo === 'PUT') {
      puts += 1; huboPut = true; const nuevo = JSON.parse(String(init?.body)).staticData;
      return (alPut ? alPut() : Promise.resolve()).then(() => { flujo = { ...flujo, staticData: nuevo }; return respuesta(200, flujo); });
    }
    if (romperTrasPut && huboPut) return Promise.reject(new Error('n8n cayó tras el PUT'));
    return respuesta(200, structuredClone(flujo));
  }
  return respuesta(404, {});
}

// --- Storage de mentira -----------------------------------------------------------------------------------------------------------
let guardados: Map<string, Buffer>; let fallaElAlmacen = false;
const almacen = {
  async guardar(ruta: string, bytes: Buffer) { if (fallaElAlmacen) throw Object.assign(new Error('storage'), { code: 500 }); if (guardados.has(ruta)) return 'existe' as const; guardados.set(ruta, bytes); return 'creado' as const; },
  async existe(ruta: string) { return guardados.has(ruta); },
  async subcarpetas() { return []; }, async borrarPrefijo() { return 0; }, async metadatos() { return null; },
  async leer(ruta: string) { return guardados.get(ruta) ?? null; },
};

async function sembrar(opciones: { config?: Record<string, unknown> | null; conv?: Record<string, unknown>; ficha?: Record<string, unknown> } = {}) {
  await db.doc(`tenants/${T}`).set({ nombre: 'Comercio de prueba', estado: 'activo', flujos: ['venta'], ...opciones.ficha });
  await db.doc(SESION).set({ phoneNumberId: PN, dato: 1 });
  await db.doc(SESION_AJENA).set({ phoneNumberId: PN, dato: 2 });
  await db.doc(SESION_OTRO_ESPACIO).set({ phoneNumberId: PN, dato: 3 });
  await db.doc(CUPO).set({ phoneNumberId: PN, n: 1 });
  await db.doc(CONV).set({ solicitud: { etapa: 'qr_enviado' }, atencionEstado: 'operador', mensajesVentana: 60, atencionDesde: Timestamp.now(), mensajes: 9, ...opciones.conv });
  if (opciones.config === null) await db.doc(CONFIG).delete();
  else {
    await db.doc(CONFIG).set({
      n8nBaseUrl: BASE, flujosPermitidos: { [T]: [ID_FLUJO] }, nombresDeFlujo: {}, soloVentaMinima: [], excluidos: ['reinicio-excluido'], ...opciones.config,
    });
  }
}
const existe = async (ruta: string) => (await db.doc(ruta).get()).exists;
const porHora = (a: Record<string, any>, b: Record<string, any>) => a['en'].toMillis() - b['en'].toMillis();
const ultimos = async () => (await db.collection(`tenants/${T}/auditoria`).where('accion', '==', 'reinicioTelefono').get()).docs.map((d) => d.data()).sort(porHora);

beforeEach(async () => {
  flujo = flujoSano(); flujosExtra = []; puts = 0; caido = false; romperTrasPut = false; huboPut = false; llaveIncorrecta = false;
  guardados = new Map(); fallaElAlmacen = false;
  vi.stubGlobal('fetch', fetchFalso);
  fijarAlmacenDeMediosDePrueba(almacen);
  fijarEsperaDePrueba(async () => {}); alPut = null;
  await sembrar();
});

/** Que nada del teléfono se haya tocado: lo que cada negada tiene que cumplir. */
async function nadaTocado() {
  expect(await existe(SESION)).toBe(true); expect(await existe(CUPO)).toBe(true);
  expect((await db.doc(CONV).get()).get('solicitud')).toEqual({ etapa: 'qr_enviado' });
  expect(puts).toBe(0); expect(guardados.size).toBe(0);
}

describe('NEGADO: quién y cómo puede llamar', () => {
  it('sin sesión, administrador del comercio o propietario sin Google: no', async () => {
    expect((await codigoDe(verificar({}, null)))?.code).toBe('unauthenticated');
    expect((await codigoDe(verificar({}, admin)))?.code).toBe('permission-denied');
    expect((await codigoDe(verificar({}, { uid: 'x', token: { nc: { p: true }, firebase: { sign_in_provider: 'password' }, auth_time: AHORA_S() } })))?.code).toBe('permission-denied');
    await nadaTocado();
  });
  it('sesión de hace más de media hora: no, ni en verificar ni en confirmar', async () => {
    const vieja = propietario('prop-r', AHORA_S() - 3600);
    expect(await codigoDe(verificar({}, vieja))).toEqual({ code: 'unauthenticated', detalle: 'sesion-vieja' });
    expect(await codigoDe(confirmar('x'.repeat(32), {}, vieja))).toEqual({ code: 'unauthenticated', detalle: 'sesion-vieja' });
    await nadaTocado();
  });
  it('modo desconocido: no', async () => {
    expect((await codigoDe(correr({ modo: 'borrar', tenantId: T, tel: TEL })))?.detalle).toBe('modo-invalido');
  });
});

describe('NEGADO: comercio y teléfono', () => {
  it('comercio inexistente, dado de baja, sin asistente, reservado, excluido o con id inválido: no', async () => {
    expect(await codigoDe(correr({ modo: 'verificar', tenantId: 'no-existe-xyz', tel: TEL }))).toEqual({ code: 'not-found', detalle: 'comercio-inexistente' });
    await db.doc(`tenants/${T}`).set({ nombre: 'Baja', estado: 'dado_de_baja', flujos: ['venta'] });
    expect(await codigoDe(verificar())).toEqual({ code: 'failed-precondition', detalle: 'comercio-sin-flujo' });
    await db.doc(`tenants/${T}`).set({ nombre: 'Sin flujo', estado: 'activo' });
    expect((await codigoDe(verificar()))?.detalle).toBe('comercio-sin-flujo');
    for (const t of ['ensayo', 'demo-venta', 'demo-agendamiento', 'demo-a', 'novuchat-prueba', 'reinicio-excluido']) {
      expect(await codigoDe(correr({ modo: 'verificar', tenantId: t, tel: TEL })), t).toEqual({ code: 'permission-denied', detalle: 'comercio-no-reiniciable' });
    }
    for (const t of ['a', '../x', 'REINICIO-A', '', 42]) expect((await codigoDe(correr({ modo: 'verificar', tenantId: t, tel: TEL })))?.detalle, String(t)).toBe('comercio-invalido');
  });
  it('sin configuración (o sin forma): no se reinicia nada', async () => {
    await sembrar({ config: null });
    expect((await codigoDe(verificar()))?.detalle).toBe('reinicio-sin-configurar');
    await nadaTocado();
  });
  it('teléfono inválido: letras, con «+», corto, largo o que empieza en 0', async () => {
    for (const tel of ['abc', '+59170000001', '5917000', '5917000000000000', '059170000001', '', 59170000001]) {
      expect((await codigoDe(correr({ modo: 'verificar', tenantId: T, tel })))?.detalle, String(tel)).toBe('telefono-invalido');
    }
  });
});

describe('verificar', () => {
  it('SOLO LECTURA: devuelve conteos y banderas, un token, y no escribe nada del teléfono; ni el teléfono ni ids en la respuesta', async () => {
    const r = await verificar();
    expect(r).toMatchObject({
      sesiones: 2, cupos: 1, cobroPendiente: true, atencion: { estado: 'operador', respuestas: 60 }, pausaTomar: false, n8n: 1, bloqueada: false, otros: 0, posiblesRestos: 0,
    });
    expect(typeof r['token']).toBe('string'); expect(Date.parse(r['expira'])).toBeGreaterThan(Date.now());
    const texto = JSON.stringify({ ...r, token: undefined });
    for (const prohibido of [TEL, OTRO, PN, ID_FLUJO, T, 'wa_']) expect(texto, prohibido).not.toContain(prohibido);
    await nadaTocado();
    const ficha = (await db.doc(`${CONFIG}/verificaciones/${r['token']}`).get()).data()!;
    expect(ficha).toMatchObject({ uid: 'prop-r', tenant: T, usado: false });
    expect(JSON.stringify(ficha)).not.toContain(TEL);
    expect(ficha['expira'].toMillis() - Date.now()).toBeLessThanOrEqual(5 * 60_000);
  });
  it('n8n caído: «omitido», no un número', async () => {
    caido = true;
    expect((await verificar())['n8n']).toBe('omitido');
  });
});

describe('NEGADO: la confirmación', () => {
  it('últimos 4 o comercio escritos distinto: no, y el token NO se gasta', async () => {
    const { token } = await verificar();
    expect((await codigoDe(confirmar(token, { confirmacionUltimos4: '9999' })))?.detalle).toBe('confirmacion-no-coincide');
    expect((await codigoDe(confirmar(token, { confirmacionTenant: 'otro-comercio' })))?.detalle).toBe('confirmacion-no-coincide');
    expect((await codigoDe(confirmar(token, { confirmacionUltimos4: undefined })))?.detalle).toBe('confirmacion-no-coincide');
    await nadaTocado();
    expect((await db.doc(`${CONFIG}/verificaciones/${token}`).get()).get('usado')).toBe(false);
  });
  it('sin token, con un token inventado o con forma rara: no', async () => {
    for (const token of ['', 'corto', 'x'.repeat(40), '../../tenants/x', 7]) expect((await codigoDe(confirmar(token as string)))?.detalle, String(token)).toMatch(/verificacion-invalida/);
    await nadaTocado();
  });
  it('token vencido: no', async () => {
    const { token } = await verificar();
    await db.doc(`${CONFIG}/verificaciones/${token}`).update({ expira: Timestamp.fromMillis(Date.now() - 1000) });
    expect(await codigoDe(confirmar(token))).toEqual({ code: 'failed-precondition', detalle: 'verificacion-vencida' });
    await nadaTocado();
  });
  it('token de otro usuario o de otro teléfono: no', async () => {
    const { token } = await verificar();
    expect((await codigoDe(confirmar(token, {}, propietario('otro-prop'))))?.detalle).toBe('verificacion-ajena');
    expect((await codigoDe(correr({ modo: 'confirmar', tenantId: T, tel: OTRO, confirmacionUltimos4: OTRO.slice(-4), confirmacionTenant: T, token })))?.detalle).toBe('verificacion-ajena');
    await nadaTocado();
  });
  it('token ya usado: no se puede reiniciar dos veces con la misma verificación', async () => {
    const { token } = await verificar();
    expect((await confirmar(token))['veredicto']).toBe('limpio');
    expect(await codigoDe(confirmar(token))).toEqual({ code: 'failed-precondition', detalle: 'verificacion-usada' });
  });
  it('la huella cambió entre la verificación y la confirmación: NO escribe y dice «cambio»', async () => {
    const { token } = await verificar();
    await db.doc(CONV).update({ mensajes: 10 }); // llegó un mensaje de ese teléfono
    const r = await confirmar(token);
    expect(r['veredicto']).toBe('cambio');
    await nadaTocado();
    expect((await ultimos()).at(-1)).toMatchObject({ ultimos4: '0001', veredicto: 'cambio' });
  });
  it('la ficha de ESTE teléfono cambió en n8n entre verificar y confirmar: NO escribe y dice «cambio»', async () => {
    const { token } = await verificar();
    const sd = structuredClone(flujo['staticData']); sd.global.fichas[TEL].etapa = 'pago';
    flujo = { ...flujo, staticData: sd };
    expect((await confirmar(token))['veredicto']).toBe('cambio');
    await nadaTocado();
  });
  it('tráfico de OTRO teléfono (o del resto del flujo) en n8n entre verificar y confirmar NO da «cambio»: se reinicia y lo ajeno queda', async () => {
    const { token } = await verificar();
    const sd = structuredClone(flujo['staticData']); sd.global.fichas[OTRO].etapa = 'listo'; sd.global.otro = 99;
    flujo = { ...flujo, staticData: sd };
    const r = await confirmar(token);
    expect(r['veredicto']).toBe('limpio');
    expect(flujo['staticData']).toEqual({ global: { fichas: { [OTRO]: { etapa: 'listo' } }, otro: 99 } });
  });
});

describe('NEGADO: n8n', () => {
  it('flujo fuera de la lista cerrada: nunca se toca; el paso queda «omitido» y el veredicto es «aviso», no «limpio»', async () => {
    await sembrar({ config: { flujosPermitidos: { [T]: ['otroFlujo99'] } } });
    const v = await verificar();
    expect(v['n8n']).toBe('omitido');
    const r = await confirmar(v['token']);
    expect(r['veredicto']).toBe('aviso'); expect(r['despues']['n8n']).toBe('omitido');
    expect(puts).toBe(0); expect(flujo['staticData']['global']['fichas'][TEL]).toBeDefined();
    expect(await existe(SESION)).toBe(false); // lo de Firestore sí se limpió
  });
  it('dos flujos con el mismo nombre, o un nombre que no empieza por «NovuChat»: se omite', async () => {
    flujosExtra = [{ id: 'dup99999', name: NOMBRE }];
    expect((await verificar())['n8n']).toBe('omitido');
    flujosExtra = []; flujo = { ...flujo, name: `Otro (${T})` };
    expect((await verificar())['n8n']).toBe('omitido');
  });
  it('flujo con un WhatsApp Trigger o una llamada a /subscriptions: nunca se reescribe', async () => {
    for (const nodo of [{ name: 'T', type: 'n8n-nodes-base.whatsAppTrigger' }, { name: 'H', type: 'n8n-nodes-base.httpRequest', parameters: { url: 'https://graph.example/v1/app/subscriptions' } }]) {
      flujo = { ...flujoSano(), nodes: [nodo] }; puts = 0;
      const v = await verificar();
      expect(v['n8n']).toBe('omitido');
      const r = await confirmar(v['token']);
      expect(r['veredicto']).toBe('aviso'); expect(puts).toBe(0);
      await sembrar();
    }
  });
  it('sin llave, llave rechazada o dirección sin https: se omite', async () => {
    llaveIncorrecta = true;
    expect((await verificar())['n8n']).toBe('omitido');
    llaveIncorrecta = false;
    await sembrar({ config: { n8nBaseUrl: 'http://n8n.ejemplo.invalid' } });
    expect((await verificar())['n8n']).toBe('omitido');
  });
  it('n8n caído al verificar y al confirmar: se limpia Firestore y el veredicto es «aviso», NUNCA «limpio»', async () => {
    caido = true;
    const v = await verificar();
    expect(v['n8n']).toBe('omitido');
    const r = await confirmar(v['token']);
    expect(r['veredicto']).toBe('aviso'); expect(r['despues']['n8n']).toBe('omitido');
    expect(await existe(SESION)).toBe(false); expect(puts).toBe(0);
  });
  it('n8n que se cae entre la verificación y la confirmación: NO escribe y dice «cambio» (lo confirmado incluía a n8n)', async () => {
    const v = await verificar();
    caido = true;
    const r = await confirmar(v['token']);
    expect(r['veredicto']).toBe('cambio');
    caido = false;
    await nadaTocado();
  });
  it('el PUT a n8n queda ambiguo (se envió y la relectura falla): «ambiguo», nunca «limpio», y Firestore no se toca', async () => {
    const v = await verificar();
    romperTrasPut = true;
    const r = await confirmar(v['token']);
    expect(r['veredicto']).toBe('ambiguo');
    expect(puts).toBe(1);
    expect(await existe(SESION)).toBe(true);
    expect((await ultimos()).at(-1)).toMatchObject({ veredicto: 'ambiguo' });
  });
});

describe('NEGADO: el contacto bloqueado y el respaldo', () => {
  it('contacto bloqueado en la Consola: se limpia lo demás, NO se desbloquea y el veredicto es «bloqueada»', async () => {
    await sembrar({ conv: { bloqueada: true } });
    const v = await verificar();
    expect(v['bloqueada']).toBe(true);
    const r = await confirmar(v['token']);
    expect(r['veredicto']).toBe('bloqueada');
    expect((await db.doc(CONV).get()).get('bloqueada')).toBe(true);
  });
  it('si el respaldo no se puede guardar, NO se escribe nada', async () => {
    const v = await verificar();
    fallaElAlmacen = true;
    const r = await confirmar(v['token']);
    expect(r['veredicto']).toBe('sucio');
    await nadaTocado();
  });
});

describe('el reinicio completo', () => {
  it('limpia sesiones, cupos, cobro pendiente, atención y la ficha de n8n; respalda; audita; y NO toca al vecino ni al resto del flujo', async () => {
    const v = await verificar();
    const r = await confirmar(v['token']);
    expect(r['veredicto']).toBe('limpio');
    expect(r['antes']).toMatchObject({ sesiones: 2, cupos: 1, cobroPendiente: true, n8n: 1 });
    expect(r['despues']).toEqual({
      sesiones: 0, cupos: 0, cobroPendiente: false, atencion: { estado: 'normal', respuestas: 0 }, pausaTomar: false, n8n: 0, bloqueada: false, otros: 0, posiblesRestos: 0,
    });
    // Firestore: lo del teléfono se fue; lo del vecino y la conversación quedan.
    expect(await existe(SESION)).toBe(false); expect(await existe(CUPO)).toBe(false); expect(await existe(SESION_OTRO_ESPACIO)).toBe(false);
    expect(await existe(SESION_AJENA)).toBe(true);
    const conv = (await db.doc(CONV).get()).data()!;
    expect(conv['solicitud']).toBeUndefined(); expect(conv['atencionDesde']).toBeUndefined();
    expect(conv).toMatchObject({ atencionEstado: 'normal', mensajesVentana: 0, mensajes: 9 });
    // n8n: solo la ficha de ese teléfono; el vecino y lo demás igual.
    expect(puts).toBe(1);
    expect(flujo['staticData']).toEqual({ global: { fichas: { [OTRO]: { etapa: 'pago' } }, otro: 7 } });
    expect(flujo['nodes']).toEqual(flujoSano().nodes); expect(flujo['active']).toBe(true);
    // Respaldo en Storage con el estado de antes.
    const ruta = `respaldos-reinicio/${T}/${v['token']}.json`;
    expect([...guardados.keys()]).toEqual([ruta]);
    const resp = JSON.parse(guardados.get(ruta)!.toString('utf8'));
    expect(resp).toMatchObject({ version: 1, campo: 'reinicio-telefono-consola', tenant: T });
    expect(resp.docs).toHaveLength(3);
    // El respaldo guarda SOLO lo de ese teléfono: nunca el staticData completo ni la ficha de otro teléfono.
    expect(resp.n8n.staticData).toBeUndefined();
    expect(resp.n8n.entradasDelTelefono).toEqual([['global.fichas', { etapa: 'menu' }]]);
    expect(guardados.get(ruta)!.toString('utf8')).not.toContain(OTRO);
    expect(guardados.get(ruta)!.toString('utf8')).not.toContain('"otro":7');
    expect(Date.parse(resp.expira) - Date.parse(resp.creadoEn)).toBe(7 * 24 * 60 * 60 * 1000);
    expect(resp.telHash).not.toContain(TEL);
    // Auditoría e historial, con los últimos 4 y nunca el teléfono.
    const aud = (await ultimos()).at(-1)!;
    expect(aud).toMatchObject({ uid: 'prop-r', ultimos4: '0001', veredicto: 'limpio', n8n: 0 });
    const hist = (await db.collection(`${CONFIG}/historial`).where('tenant', '==', T).get()).docs.map((d) => d.data()).sort(porHora);
    expect(hist.at(-1)).toMatchObject({ uid: 'prop-r', ultimos4: '0001', veredicto: 'limpio' });
    for (const x of [aud, ...hist]) expect(JSON.stringify(x)).not.toContain(TEL);
    // La respuesta no trae el teléfono ni ids.
    const texto = JSON.stringify(r);
    for (const prohibido of [TEL, OTRO, PN, ID_FLUJO, 'wa_']) expect(texto, prohibido).not.toContain(prohibido);
  });
  it('la fila de auditoría y la del historial existen «en_curso» ANTES del PUT a n8n y se actualizan al final', async () => {
    const v = await verificar();
    let vistas: string[] = [];
    alPut = async () => {
      vistas = [...(await ultimos()).map((f) => f['veredicto']), ...(await db.collection(`${CONFIG}/historial`).where('tenant', '==', T).get()).docs.map((d) => d.get('veredicto'))];
    };
    const r = await confirmar(v['token']);
    // Los reinicios de otras pruebas ya quedaron cerrados: solo este tiene filas «en_curso» (una en auditoría y una en el historial).
    expect(vistas.filter((x) => x === 'en_curso')).toHaveLength(2);
    expect(r['veredicto']).toBe('limpio');
    expect((await ultimos()).some((f) => f['veredicto'] === 'en_curso')).toBe(false);
    expect((await db.collection(`${CONFIG}/historial`).where('veredicto', '==', 'en_curso').get()).size).toBe(0);
  });
  it('un comercio que conserva sus espacios (soloVentaMinima) deja los de otro espacio; los demás se limpian', async () => {
    await sembrar({ config: { soloVentaMinima: [T] } });
    const v = await verificar();
    expect(v).toMatchObject({ sesiones: 1, otros: 1 });
    const r = await confirmar(v['token']);
    expect(r['veredicto']).toBe('limpio');
    expect(await existe(SESION)).toBe(false); expect(await existe(SESION_OTRO_ESPACIO)).toBe(true);
  });
  it('con un teléfono que no tiene nada: «limpio» sin escribir ni respaldar', async () => {
    const VACIO = TEL.replace(/1$/, '9'); // un teléfono distinto, sin nada guardado
    const v = await correr({ modo: 'verificar', tenantId: T, tel: VACIO });
    const r = await correr({ modo: 'confirmar', tenantId: T, tel: VACIO, confirmacionUltimos4: VACIO.slice(-4), confirmacionTenant: T, token: v['token'] });
    expect(r['veredicto']).toBe('limpio'); expect(puts).toBe(0); expect(guardados.size).toBe(0);
  });
});

describe('el chat de NovuChat: la misma excepción única del script (15/12/2026)', () => {
  const CHAT = 'novuchat';
  const pedir = () => correr({ modo: 'verificar', tenantId: CHAT, tel: TEL });
  const ficha = () => db.doc(`tenants/${CHAT}`);

  it('se admite en la consola; excluido o dado de baja sigue negado, y lo parecido también', async () => {
    await ficha().set({ nombre: 'Chat de prueba', estado: 'activo', flujos: ['venta'] });
    try {
      await db.doc(`${CONV.replace(T, CHAT)}`).set({ atencionEstado: 'operador' });
      expect(await pedir()).toHaveProperty('token');
      expect((await codigoDe(correr({ modo: 'verificar', tenantId: 'novuchat-prueba', tel: TEL })))?.detalle).toBe('comercio-no-reiniciable');
      await db.doc(CONFIG).update({ excluidos: [CHAT] });
      expect((await codigoDe(pedir()))?.detalle).toBe('comercio-no-reiniciable');
      expect(puts).toBe(0);
    } finally {
      await db.recursiveDelete(ficha());
    }
  });
});
