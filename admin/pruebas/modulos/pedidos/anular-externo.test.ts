/**
 * ANULAR UN PEDIDO DE CATÁLOGO EXTERNO (`anularPedidoExterno`), NEGANDO PRIMERO.
 *
 * Emulador de Firestore; la red, el reloj, la espera y la cuenta de Auth son dobles inyectados. La callable se ejecuta de
 * verdad con `.run`. Cada prueba afirma sobre lo que el doble de red RECIBIÓ, no solo sobre lo que devolvió la función.
 * Las fechas se inyectan (`h.reloj`): ninguna prueba depende del reloj real.
 */
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';

const PROYECTO = 'demo-novuchat-pruebas';
process.env['FIRESTORE_EMULATOR_HOST'] = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = PROYECTO;

const registros: unknown[][] = [];
const requerir = createRequire(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'functions', 'package.json'));
const { logger } = requerir('firebase-functions') as typeof import('firebase-functions');
for (const nivel of ['warn', 'info', 'error', 'log', 'debug', 'write'] as const) {
  (logger as unknown as Record<string, unknown>)[nivel] = (...a: unknown[]) => { registros.push(a); };
}

const { initializeApp, getApps } = await import('firebase-admin/app');
if (!getApps().some((a) => a.name === '[DEFAULT]')) initializeApp({ projectId: PROYECTO });
const { getFirestore, Timestamp } = await import('firebase-admin/firestore');
const db = getFirestore();
const M = await import('../../../functions/src/modulos/pedidos/anularExterno.ts');

const aqui = dirname(fileURLToPath(import.meta.url));
const FUENTE = readFileSync(join(aqui, '..', '..', '..', 'functions', 'src', 'modulos', 'pedidos', 'anularExterno.ts'), 'utf8');
const CODIGO = FUENTE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

interface Actor { uid: string; token: Record<string, unknown> }
function actor(uid: string, nc: Record<string, unknown>, o: { proveedor?: string; verificado?: boolean } = {}): Actor {
  return {
    uid,
    token: {
      nc: { v: 1, ...nc },
      firebase: { sign_in_provider: o.proveedor ?? 'password', identities: {} },
      email_verified: o.verificado ?? true,
      auth_time: 1,
    },
  };
}
const admin = (t: string) => actor(`u-admin-${t}`, { t: { [t]: 'admin' } });
const oper = (t: string) => actor(`u-oper-${t}`, { t: { [t]: 'oper' } });

const AHORA = Date.UTC(2026, 10, 9, 15, 0, 0);
const BEARER = 'BEARER-SECRETO-DE-PRUEBA';
const FIRMA = 'FIRMA-SECRETA-DE-PRUEBA';
const T = 'bermejo-prueba';
const OTRO = 'otro-comercio';
const TIENDA = 'id-en-la-tienda';
const mapaDe = (comercio: Record<string, unknown> = {}) => JSON.stringify({
  [T]: { baseUrl: 'https://tienda.example.org/', bearer: BEARER, firmaSecreto: FIRMA, ...comercio },
});

interface Llamada { url: string; init: RequestInit; cuerpo: string; cab: Record<string, string> }
const h = {
  llamadas: [] as Llamada[],
  respuestas: [] as Array<{ estado: number; cuerpo: string } | Error>,
  secreto: mapaDe() as string | (() => string),
  dormidas: [] as number[],
  vigente: true as boolean | Error,
  reloj: AHORA,
  durante: null as null | (() => Promise<void>),
};
const respuesta = (estado: number, cuerpo = '') => ({ estado, cuerpo });

const http = (async (url: string | URL | Request, init?: RequestInit) => {
  const cab = Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>));
  h.llamadas.push({ url: String(url), init: init ?? {}, cuerpo: String(init?.body ?? ''), cab });
  if (h.durante) await h.durante();
  const r = h.respuestas.length > 1 ? h.respuestas.shift()! : h.respuestas[0] ?? respuesta(200);
  if (r instanceof Error) throw r;
  return new Response(r.cuerpo === '' ? null : r.cuerpo, { status: r.estado });
}) as unknown as typeof fetch;

const callable = M.crearAnularPedidoExterno({
  leerSecreto: () => (typeof h.secreto === 'function' ? h.secreto() : h.secreto),
  cuentaVigente: (async () => { if (h.vigente instanceof Error) throw h.vigente; return h.vigente; }) as never,
  db: () => db,
  http,
  dormir: async (ms) => { h.dormidas.push(ms); },
  ahora: () => h.reloj,
});
const P = (o: Record<string, unknown> = {}) => ({ tenantId: T, pedidoId: 'wa_BM1', ...o });
const llamar = (data: unknown, a?: Actor) =>
  (callable as unknown as { run: (r: unknown) => Promise<unknown> })
    .run({ data, auth: a ? { uid: a.uid, token: a.token } : undefined, rawRequest: {} });

async function rechazo(p: Promise<unknown>): Promise<{ code: string; message: string; details?: unknown }> {
  try { await p; } catch (e) { return e as { code: string; message: string; details?: unknown }; }
  throw new Error('debía rechazar y devolvió');
}

const itemExt = (id: string, cantidad: number) => ({ id, nombre: `Producto ${id}`, cantidad, precio: 10, externa: true });
async function sembrar(o: {
  t?: string; id?: string; pedido?: Record<string, unknown> | null; ficha?: Record<string, unknown> | null; config?: Record<string, unknown> | null;
} = {}) {
  const t = o.t ?? T;
  const id = o.id ?? 'wa_BM1';
  await db.recursiveDelete(db.doc(`tenants/${t}`));
  if (o.ficha !== null) await db.doc(`tenants/${t}`).set({ nombre: t, estado: 'activo', flujos: ['venta'], modulos: ['productos', 'pedidos'], ...o.ficha });
  if (o.config !== null) await db.doc(`tenants/${t}/config/pedidos`).set(o.config ?? { catalogoExterno: { activo: true, monedas: ['BOB'] } });
  if (o.pedido !== null) {
    const doc: Record<string, unknown> = {
      origen: 'whatsapp', conversacionId: 'wa_59170000009', total: 20, catalogo: 'externo', estado: 'confirmado',
      confirmadoEn: Timestamp.fromMillis(AHORA - 3_600_000), confirmadoPor: 'u-x', items: [itemExt('sku-1', 2)], ...o.pedido,
    };
    for (const k of Object.keys(doc)) if (doc[k] === undefined) delete doc[k];
    await db.doc(`tenants/${t}/pedidos/${id}`).set(doc);
  }
}
const pedidoCrudo = async (t = T, id = 'wa_BM1') => (await db.doc(`tenants/${t}/pedidos/${id}`).get()).data()!;
const estadoDe = async (t = T, id = 'wa_BM1') => (await pedidoCrudo(t, id))['estado'];
/** El pedido sigue `confirmado` y SIN rastro de reclamo ni de anulación. */
const confirmadoLimpio = async () => {
  const p = await pedidoCrudo();
  expect(p['estado']).toBe('confirmado');
  for (const k of ['anulandoEn', 'anulandoPor', 'anuladoEn', 'anuladoPor']) expect(p).not.toHaveProperty(k);
};

beforeEach(() => {
  h.llamadas = []; h.respuestas = [respuesta(200)]; h.secreto = mapaDe(); h.dormidas = []; h.vigente = true; h.reloj = AHORA; h.durante = null;
  registros.length = 0;
});

// ===========================================================================
describe('A5: quién puede anular y con qué entrada (se niega antes de llamar)', () => {
  it('sin sesión: unauthenticated y NovuTienda no recibe nada', async () => {
    await sembrar();
    expect((await rechazo(llamar(P()))).code).toBe('unauthenticated');
    expect(h.llamadas).toHaveLength(0); await confirmadoLimpio();
  });
  it('D5: el OPERADOR del propio comercio no anula', async () => {
    await sembrar();
    expect((await rechazo(llamar(P(), oper(T)))).code).toBe('permission-denied');
    expect(h.llamadas).toHaveLength(0); await confirmadoLimpio();
  });
  it('comercio AJENO (admin de otro, en las dos direcciones), soporte/propietario, ingesta y sin claims: se niega', async () => {
    await sembrar(); await sembrar({ t: OTRO });
    expect((await rechazo(llamar(P(), admin(OTRO)))).code).toBe('permission-denied');
    expect((await rechazo(llamar(P({ tenantId: OTRO }), admin(T)))).code).toBe('permission-denied');
    const propietario = actor('u-p', { t: {}, p: true }, { proveedor: 'google.com' });
    const ingesta = actor('u-i', { t: { [T]: 'ingesta' } });
    for (const a of [propietario, ingesta, actor('u-v', {}), oper(OTRO)]) expect((await rechazo(llamar(P(), a))).code).toBe('permission-denied');
    expect(h.llamadas).toHaveLength(0); await confirmadoLimpio(); expect(await estadoDe(OTRO)).toBe('confirmado');
  });
  it('correo sin verificar o proveedor que no es contraseña: se niega', async () => {
    await sembrar();
    for (const a of [actor('u', { t: { [T]: 'admin' } }, { verificado: false }), actor('u', { t: { [T]: 'admin' } }, { proveedor: 'google.com' })]) {
      expect((await rechazo(llamar(P(), a))).code).toBe('permission-denied');
    }
    expect(h.llamadas).toHaveLength(0);
  });
  it('clave extra, claves ausentes, tipos raros e ids inválidos: invalid-argument', async () => {
    await sembrar();
    for (const d of [
      P({ extra: 1 }), P({ items: [] }), { tenantId: T }, { pedidoId: 'wa_BM1' }, P({ pedidoId: 'a__b' }), P({ pedidoId: '' }),
      P({ pedidoId: 7 }), P({ tenantId: 'No Valido' }), null, 'x', [], undefined,
    ]) expect((await rechazo(llamar(d, admin(T)))).code).toBe('invalid-argument');
    expect(h.llamadas).toHaveLength(0); await confirmadoLimpio();
  });
  it('la cuenta ya no está vigente (revocada) o no se puede verificar: se niega y no sale nada', async () => {
    await sembrar();
    h.vigente = false;
    expect((await rechazo(llamar(P(), admin(T)))).code).toBe('permission-denied');
    h.vigente = new Error('Auth caído');
    expect((await rechazo(llamar(P(), admin(T)))).code).toBe('unavailable');
    expect(h.llamadas).toHaveLength(0); await confirmadoLimpio();
  });
  it('comercio suspendido, sin el módulo pedidos, sin ficha o sin catálogo externo: se niega sin llamar', async () => {
    for (const o of [
      { ficha: { estado: 'suspendido' } }, { ficha: { modulos: ['productos'] } }, { ficha: null }, { config: { catalogoExterno: { activo: false } } }, { config: null },
    ]) {
      await sembrar(o);
      expect(['permission-denied', 'failed-precondition']).toContain((await rechazo(llamar(P(), admin(T)))).code);
    }
    expect(h.llamadas).toHaveLength(0);
  });
  it('pedido inexistente: not-found; pedido que no es externo: se rechaza; y ninguno llama', async () => {
    await sembrar({ pedido: null });
    expect((await rechazo(llamar(P(), admin(T)))).code).toBe('not-found');
    for (const catalogo of [undefined, 'propio']) {
      await sembrar({ pedido: { catalogo } });
      expect((await rechazo(llamar(P(), admin(T)))).code).toBe('failed-precondition');
    }
    expect(h.llamadas).toHaveLength(0);
  });
  it('estados que NO se anulan: recibido, confirmando, cancelado, reemplazado, ajeno y `anulando` RECIENTE; ninguno llama ni cambia', async () => {
    for (const pedido of [
      { estado: 'recibido' }, { estado: 'confirmando' }, { estado: 'cancelado' }, { estado: 'reemplazado' }, { estado: 'preparando' },
      { estado: 'anulando', anulandoPor: 'u-otro', anulandoEn: Timestamp.fromMillis(AHORA - 60_000) },
    ]) {
      await sembrar({ pedido });
      const e = await rechazo(llamar(P(), admin(T)));
      expect(e.code).toBe('failed-precondition');
      expect(await estadoDe()).toBe(pedido.estado);
    }
    expect(h.llamadas).toHaveLength(0);
  });
});

// ===========================================================================
describe('A6/A7: lo que sale a NovuTienda y las transiciones', () => {
  it('anula: cuerpo EXACTO de tres claves, URL de anular, firma HMAC, sin redirecciones; `anulado` con el instante enviado', async () => {
    await sembrar();
    expect(await llamar(P(), admin(T))).toEqual({ pedidoId: 'wa_BM1', estado: 'anulado', yaAnulado: false });
    expect(h.llamadas).toHaveLength(1);
    const l = h.llamadas[0]!;
    expect(l.url).toBe('https://tienda.example.org/api/novuchat/v1/pedidos/anular');
    expect(l.cuerpo).toBe(JSON.stringify({ pedidoId: 'wa_BM1', anuladoEn: new Date(AHORA).toISOString(), tenantId: T }));
    expect(Object.keys(JSON.parse(l.cuerpo) as object)).toEqual(['pedidoId', 'anuladoEn', 'tenantId']);
    expect(JSON.parse(l.cuerpo).anuladoEn).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    expect(l.init.method).toBe('POST'); expect(l.init.redirect).toBe('error');
    expect(l.cab['X-Firma']).toBe(createHmac('sha256', FIRMA).update(`${l.cab['X-Marca-Tiempo']}.${l.cuerpo}`).digest('hex'));
    const p = await pedidoCrudo();
    expect(p['estado']).toBe('anulado'); expect(p['anuladoPor']).toBe(`u-admin-${T}`);
    expect((p['anuladoEn'] as { toMillis(): number }).toMillis()).toBe(AHORA);
    for (const k of ['anulandoEn', 'anulandoPor']) expect(p).not.toHaveProperty(k);
  });
  it('el `tenantId` del cuerpo es `tenantTienda` si el mapa lo trae, y el de NovuChat si no', async () => {
    await sembrar(); h.secreto = mapaDe({ tenantTienda: TIENDA });
    await llamar(P(), admin(T));
    expect(JSON.parse(h.llamadas[0]!.cuerpo).tenantId).toBe(TIENDA);
    await sembrar(); h.llamadas = []; h.secreto = mapaDe();
    await llamar(P(), admin(T));
    expect(JSON.parse(h.llamadas[0]!.cuerpo).tenantId).toBe(T);
  });
  it('NIEGA: ninguna clave extra puede salir en el cuerpo (ni nombres, precios, teléfono ni nota del pedido)', async () => {
    await sembrar({ pedido: { notaCliente: 'NOTA-SECRETA', telefonoEnmascarado: '****009', facturacion: { documento: 'DOC-SECRETO' } } });
    await llamar(P(), admin(T));
    const c = h.llamadas[0]!.cuerpo;
    for (const t of ['NOTA-SECRETA', 'DOC-SECRETO', '****009', 'Producto', 'precio', 'items']) expect(c).not.toContain(t);
  });
  it('A6: durante la llamada el pedido está `anulando` (con quién y desde cuándo); un cliente no puede reemplazarlo ni cancelarlo', async () => {
    await sembrar();
    const { cerrarPedidoWa } = await import('../../../functions/src/modulos/pedidos/pedidoDelQr.ts');
    let durante: Record<string, unknown> | null = null; let cierre: boolean | null = null;
    h.durante = async () => { durante = await pedidoCrudo(); cierre = await cerrarPedidoWa(T, 'BM1', 'cancelado'); };
    await llamar(P(), admin(T));
    expect(durante).toMatchObject({ estado: 'anulando', anulandoPor: `u-admin-${T}` });
    expect((durante!['anulandoEn'] as { toMillis(): number }).toMillis()).toBe(AHORA);
    expect(cierre).toBe(false);
  });
  it('A6 NIEGA: dos anulaciones simultáneas hacen UNA sola llamada', async () => {
    await sembrar();
    h.durante = async () => { await new Promise((ok) => setTimeout(ok, 150)); };
    const rs = await Promise.allSettled([llamar(P(), admin(T)), llamar(P(), admin(T))]);
    expect(h.llamadas).toHaveLength(1);
    expect(rs.filter((r) => r.status === 'fulfilled' && !(r.value as { yaAnulado: boolean }).yaAnulado)).toHaveLength(1);
    for (const m of rs.filter((r): r is PromiseRejectedResult => r.status === 'rejected')) expect((m.reason as { code: string }).code).toBe('failed-precondition');
    expect(await estadoDe()).toBe('anulado');
  });
  it('A6: ya `anulado` responde {yaAnulado:true} SIN llamar ni necesitar el secreto, y no cambia nada', async () => {
    await sembrar({ pedido: { estado: 'anulado', anuladoEn: Timestamp.fromMillis(AHORA - 1000), anuladoPor: 'u-x' } });
    h.secreto = () => { throw new Error('sin secreto'); };
    expect(await llamar(P(), admin(T))).toEqual({ pedidoId: 'wa_BM1', estado: 'anulado', yaAnulado: true });
    expect(h.llamadas).toHaveLength(0);
    expect((await pedidoCrudo())['anuladoPor']).toBe('u-x');
  });
  it('A6: un `anulando` de más de 2 min se retoma; justo a 2 min sigue vigente', async () => {
    await sembrar({ pedido: { estado: 'anulando', anulandoPor: 'u-otro', anulandoEn: Timestamp.fromMillis(AHORA - M.ANULANDO_MAXIMO_MS) } });
    expect((await rechazo(llamar(P(), admin(T)))).code).toBe('failed-precondition');
    expect(h.llamadas).toHaveLength(0);
    h.reloj = AHORA + 1000;
    expect(await llamar(P(), admin(T))).toMatchObject({ yaAnulado: false });
    expect(h.llamadas).toHaveLength(1);
    expect((await pedidoCrudo())['anuladoPor']).toBe(`u-admin-${T}`);
  });
  it('A6 NIEGA: con cualquier resultado que no sea 200 el pedido VUELVE a `confirmado`, limpio', async () => {
    for (const r of [respuesta(409, '{"error":"pedido-no-encontrado"}'), respuesta(409, 'x'), respuesta(400), respuesta(401), respuesta(405), respuesta(429), respuesta(503), new TypeError('red')]) {
      await sembrar(); h.respuestas = [r];
      await rechazo(llamar(P(), admin(T)));
      await confirmadoLimpio();
    }
  });
  it('A6 NIEGA: si otra persona retomó el reclamo durante la llamada, el fallo no lo pisa', async () => {
    await sembrar(); h.respuestas = [respuesta(503)];
    h.durante = async () => { await db.doc(`tenants/${T}/pedidos/wa_BM1`).update({ anulandoPor: 'u-otro' }); };
    await rechazo(llamar(P(), admin(T)));
    const p = await pedidoCrudo();
    expect(p['estado']).toBe('anulando'); expect(p['anulandoPor']).toBe('u-otro');
  });
  it('429/503 se reintentan hasta 3 veces con el MISMO cuerpo; a la tercera falla, `unavailable`', async () => {
    await sembrar(); h.respuestas = [respuesta(503), respuesta(429), respuesta(503)];
    const e = await rechazo(llamar(P(), admin(T)));
    expect(e.code).toBe('unavailable'); expect(e.message).toBe(M.MENSAJES_DE_ANULAR.noDisponible);
    expect(h.llamadas).toHaveLength(3);
    expect(new Set(h.llamadas.map((l) => l.cuerpo)).size).toBe(1);
    await confirmadoLimpio();
  });
  it('400/401/405 y el 409 NO se reintentan', async () => {
    for (const r of [respuesta(400), respuesta(401), respuesta(405), respuesta(409, '{}')]) {
      await sembrar(); h.llamadas = []; h.respuestas = [r];
      await rechazo(llamar(P(), admin(T)));
      expect(h.llamadas).toHaveLength(1);
    }
    expect(h.dormidas).toEqual([]);
  });
  it('200 con {repetida:true} (la tienda ya lo tenía anulado) es éxito', async () => {
    await sembrar(); h.respuestas = [respuesta(200, JSON.stringify({ ok: true, repetida: true }))];
    expect(await llamar(P(), admin(T))).toMatchObject({ estado: 'anulado', yaAnulado: false });
  });
  it('NIEGA: sin secreto, con secreto ilegible o con mapa inválido no sale nada y el pedido sigue `confirmado`', async () => {
    const raros: Array<string | (() => string)> = [
      () => { throw new Error('sin secreto'); }, 'no es json', '[]', '{}', JSON.stringify({ [OTRO]: { baseUrl: 'https://x.example.org', firmaSecreto: FIRMA } }),
      mapaDe({ baseUrl: 'http://tienda.example.org' }), mapaDe({ baseUrl: 'https://u:p@tienda.example.org' }), mapaDe({ firmaSecreto: 'corto' }),
      mapaDe({ extra: 1 }), mapaDe({ tenantTienda: 'a__b' }), mapaDe({ tenantTienda: 5 }),
    ];
    for (const secreto of raros) {
      await sembrar(); h.secreto = secreto;
      const e = await rechazo(llamar(P(), admin(T)));
      expect(e.code).toBe('failed-precondition'); expect(e.message).toBe(M.MENSAJES_DE_ANULAR.noConfigurado);
      expect(h.llamadas).toHaveLength(0); await confirmadoLimpio();
    }
  });
  it('si el pedido se borra durante la llamada: not-found, y no se inventa un documento', async () => {
    await sembrar();
    h.durante = async () => { await db.doc(`tenants/${T}/pedidos/wa_BM1`).delete(); };
    expect((await rechazo(llamar(P(), admin(T)))).code).toBe('not-found');
    expect((await db.doc(`tenants/${T}/pedidos/wa_BM1`).get()).exists).toBe(false);
  });
});

// ===========================================================================
describe('A8: respuestas de NovuTienda, con texto propio (nunca el ajeno)', () => {
  const AJENO = 'TEXTO-AJENO-DE-LA-TIENDA';
  it('409 pedido-no-encontrado: failed-precondition con el texto del plan', async () => {
    await sembrar(); h.respuestas = [respuesta(409, JSON.stringify({ ok: false, error: 'pedido-no-encontrado', mensaje: AJENO }))];
    const e = await rechazo(llamar(P(), admin(T)));
    expect(e.code).toBe('failed-precondition');
    expect(e.message).toBe('NovuTienda no tiene registrada la confirmación de este pedido. Avise a NovuChat.');
    expect(JSON.stringify(e)).not.toContain(AJENO);
  });
  it('cualquier otro 409 (serie o producto borrado, cuerpo ilegible, otro error): el texto de «no pudo devolver el stock»', async () => {
    for (const cuerpo of [JSON.stringify({ error: 'serie-borrada', mensaje: AJENO }), JSON.stringify({ error: 'producto-borrado' }), AJENO, '', '{"error":7}']) {
      await sembrar(); h.respuestas = [respuesta(409, cuerpo)];
      const e = await rechazo(llamar(P(), admin(T)));
      expect(e.code).toBe('failed-precondition');
      expect(e.message).toBe('NovuTienda no pudo devolver el stock de este pedido (un producto o una serie ya no está). Avise a NovuChat.');
      expect(JSON.stringify(e)).not.toContain(AJENO);
    }
  });
  it('400 (incluido tenant-distinto), 401 y 405: internal «NovuTienda rechazó la anulación»', async () => {
    for (const r of [respuesta(400, '{"error":"tenant-distinto"}'), respuesta(401), respuesta(405)]) {
      await sembrar(); h.respuestas = [r];
      const e = await rechazo(llamar(P(), admin(T)));
      expect(e.code).toBe('internal'); expect(e.message).toBe('NovuTienda rechazó la anulación. Avise a NovuChat.');
    }
  });
  it('429/503 agotados y red: unavailable con el mensaje de no disponible', async () => {
    for (const r of [respuesta(503), respuesta(429), new TypeError('red')]) {
      await sembrar(); h.respuestas = [r];
      const e = await rechazo(llamar(P(), admin(T)));
      expect(e.code).toBe('unavailable'); expect(e.message).toBe(M.MENSAJES_DE_ANULAR.noDisponible);
    }
  });
});

// ===========================================================================
describe('A7/A11: registros, secreto y opciones', () => {
  it('NIEGA: ni la URL, ni el cuerpo, ni el secreto, ni el bearer, ni el teléfono van al log, en ningún camino', async () => {
    for (const r of [respuesta(409, 'DETALLE-INTERNO'), respuesta(400), respuesta(503), new TypeError('https://tienda.example.org/x')]) {
      await sembrar({ pedido: { telefono: 'TEL-SECRETO' } }); h.respuestas = [r];
      await rechazo(llamar(P(), admin(T)));
    }
    h.secreto = 'esto no es json'; await sembrar(); await rechazo(llamar(P(), admin(T)));
    const todo = JSON.stringify(registros);
    for (const t of ['tienda.example.org', FIRMA, BEARER, 'TEL-SECRETO', 'DETALLE-INTERNO', 'pedidoId', 'wa_BM1', 'anuladoEn', 'https://']) expect(todo).not.toContain(t);
    expect(registros.length).toBeGreaterThan(0);
  });
  it('las opciones de despliegue son las de confirmar: App Check en producción, secreto único, maxInstances 3', () => {
    expect(CODIGO).toContain('onCall(opcionesDeConfirmar(process.env)');
    expect(M.ANULANDO_MAXIMO_MS).toBe(2 * 60_000);
  });
  it('el módulo no escribe el secreto ni una URL real, y no usa un secreto nuevo', () => {
    expect(CODIGO).not.toMatch(/defineSecret/);
    expect(CODIGO).not.toMatch(/https?:\/\/[a-z]/i);
  });
  // La línea de `anularPedidoExterno` en `registro.ts` e `index.ts` la escribe la coordinadora; `registro.test.ts` la cubre.
});
