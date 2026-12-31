/** «Abrir CRM»: quién puede, cuándo, qué se firma y qué no queda escrito. Contra el emulador; Auth y el secreto, con dobles. */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { canjear, huellaDelPortal, leerDireccion, type BaseDelCrm } from './verificador-de-tickets.ts';

const getUser = vi.hoisted(() => vi.fn());
vi.mock('firebase-admin/auth', () => ({ getAuth: () => ({ getUser }) }));

// Todo lo que se registra, por el `logger` de Functions o por `console`. El `logger` guarda las funciones de `console` al cargarse:
// se envuelven aquí, antes de los `import()` de abajo.
const lineas: string[] = [];
for (const n of ['debug', 'info', 'log', 'warn', 'error'] as const) console[n] = (...a: unknown[]) => { lineas.push(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); };
process.env['FIRESTORE_EMULATOR_HOST'] = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = 'demo-novuchat-pruebas';
const { initializeApp, getApps } = await import('firebase-admin/app');
if (getApps().length === 0) initializeApp({ projectId: 'demo-novuchat-pruebas' });
const { getFirestore } = await import('firebase-admin/firestore');
const { TOPE_DE_APERTURAS_POR_HORA, abrirCrmExterno, atenderAbrirCrm, opcionesDeAbrirCrm } = await import('../../../functions/src/modulos/crm-externo/abrirCrm.ts');
const { accesoDelMapa, firmarTicket } = await import('../../../functions/src/modulos/crm-externo/acceso.ts');
const { claveDelMapa } = await import('../../../functions/src/modulos/crm-externo/claves.ts');
const db = getFirestore();

const T = 'abrir-crm-a';
const OTRO = 'abrir-crm-b';
const UID = 'uid-admin';
const CORREO = 'admin@ejemplo.com';
const AHORA = Date.UTC(2026, 11, 28, 15, 0, 20, 400);
const AUTH_TIME = AHORA / 1000 - 600;
const WEB = 'https://crm.ejemplo.test';
const KID_WEBHOOK = 'webhook-de-prueba-a';
const KID_TICKET = 'ticket-de-prueba-a';
const CLAVE_WEBHOOK = 'w'.repeat(40);
const CLAVE_TICKET = 't'.repeat(40);
const PORTAL = 'portal_de-prueba_abcdefghijklmnop';
const ACCESO = { keyId: KID_TICKET, clave: CLAVE_TICKET, portal: PORTAL };
const mapa = (acceso: unknown = ACCESO, extra: Record<string, unknown> = {}) => JSON.stringify({ [KID_WEBHOOK]: CLAVE_WEBHOOK, [`acceso:${T}`]: acceso, ...extra });

const pedido = (rol: string | null, o: { tenant?: unknown; proveedor?: string; verificado?: boolean; propietario?: boolean; en?: string; datos?: object; uid?: string } = {}) => ({
  data: { tenantId: 'tenant' in o ? o.tenant : T, ...o.datos },
  auth: rol === null ? undefined : {
    uid: o.uid ?? UID,
    token: {
      nc: { v: 1, ...(o.propietario ? { p: true } : {}), t: rol === '' ? {} : { [o.en ?? T]: rol } }, email: 'del-token@ejemplo.com',
      email_verified: o.verificado ?? true, auth_time: AUTH_TIME, firebase: { sign_in_provider: o.proveedor ?? 'password' },
    },
  },
}) as never;
const cuenta = (o: object = {}) => async () => ({
  disabled: false, email: CORREO, emailVerified: true, customClaims: { nc: { t: { [T]: 'admin' } } }, tokensValidAfterTime: undefined, ...o,
}) as never;
const abrir = (p: never = pedido('admin'), o: { cuenta?: () => Promise<never>; claves?: string; ahoraMs?: number } = {}) => atenderAbrirCrm(p, {
  db, ahoraMs: o.ahoraMs ?? AHORA, leerCuenta: o.cuenta ?? cuenta(), claves: () => o.claves ?? mapa(),
});
const niega = async (codigo: string, intento: Promise<unknown>) => {
  await expect(intento).rejects.toMatchObject({ code: codigo });
  expect((await db.collection(`tenants/${T}/auditoria`).get()).size).toBe(0);
};
const elCrm = (): BaseDelCrm => ({
  comercios: [{ id: 'crm-1', novuchatTenantId: T, huellaDelPortal: huellaDelPortal(PORTAL) }, { id: 'crm-2', novuchatTenantId: OTRO, huellaDelPortal: huellaDelPortal('x'.repeat(32)) }],
  claves: {
    [KID_TICKET]: { comercio: 'crm-1', secreto: CLAVE_TICKET, uso: 'ticket' },
    [KID_WEBHOOK]: { comercio: 'crm-1', secreto: CLAVE_WEBHOOK, uso: 'webhook' },
  },
  usados: new Set(),
});

const limpiar = async () => {
  for (const t of [T, OTRO, 'ceami']) await db.recursiveDelete(db.doc(`tenants/${t}`));
  await db.doc('plataforma/crmExterno').delete();
};
beforeEach(async () => {
  await limpiar();
  lineas.length = 0;
  for (const t of [T, OTRO, 'ceami']) {
    await db.doc(`tenants/${t}`).set({ nombre: t, estado: 'activo' });
    await db.doc(`tenants/${t}/enlaces/crm-externo`).set({ accesoConsola: true });
  }
  await db.doc('plataforma/crmExterno').set({ urlWeb: WEB, urlBase: 'https://avisos.ejemplo.test' });
});
afterAll(limpiar);

describe('contrato con el CRM', () => {
  it('el CRM acepta el ticket una sola vez, con los claims exactos', async () => {
    const r = await abrir();
    expect(Object.keys(r)).toEqual(['direccion']);
    expect(r.direccion.startsWith(`${WEB}/p/${PORTAL}#ticket=${KID_TICKET}.`)).toBe(true);
    expect(new URL(r.direccion).search).toBe('');
    const { portal, ticket } = leerDireccion(r.direccion)!;
    const crm = elCrm();
    const iat = Math.floor(AHORA / 1000);
    expect(canjear(crm, portal, ticket, AHORA)).toEqual({ ok: true, claims: {
      iss: 'novuchat', aud: 'novuchat-crm', tenantId: T, jti: expect.stringMatching(/^[A-Za-z0-9_-]{32}$/), uid: UID, email: CORREO, role: 'admin', iat, exp: iat + 60,
    } });
    expect(canjear(crm, portal, ticket, AHORA)).toEqual({ ok: false, razon: 'usado' });
    expect(canjear(elCrm(), portal, ticket, AHORA + 60_000)).toEqual({ ok: false, razon: 'vigencia' });
  });
  it('dos aperturas llevan distinto `jti`', async () => {
    const [a, b] = [await abrir(), await abrir()].map((r) => leerDireccion(r.direccion)!);
    const crm = elCrm();
    expect(canjear(crm, a!.portal, a!.ticket, AHORA).ok).toBe(true);
    expect(canjear(crm, b!.portal, b!.ticket, AHORA).ok).toBe(true);
  });
  it('quien llama no agrega ni cambia claims', async () => {
    const r = await abrir(pedido('admin', { datos: { role: 'owner', uid: 'otro', email: 'otro@ejemplo.com', isPlatformOwner: true, exp: 9e9, urlWeb: 'https://malo.test' } }));
    const { portal, ticket } = leerDireccion(r.direccion)!;
    expect(canjear(elCrm(), portal, ticket, AHORA)).toMatchObject({ ok: true, claims: { role: 'admin', uid: UID, email: CORREO } });
    expect(r.direccion).not.toContain('malo.test');
  });
  it('NIEGA: el CRM rechaza un ticket firmado con la clave de webhook, con otra clave o alterado', () => {
    const quien = { tenantId: T, uid: UID, email: CORREO, role: 'admin' as const };
    expect(canjear(elCrm(), PORTAL, firmarTicket({ keyId: KID_WEBHOOK, clave: CLAVE_WEBHOOK, portal: PORTAL }, quien, AHORA), AHORA)).toEqual({ ok: false, razon: 'clave' });
    expect(canjear(elCrm(), PORTAL, firmarTicket({ ...ACCESO, clave: CLAVE_WEBHOOK }, quien, AHORA), AHORA)).toEqual({ ok: false, razon: 'firma' });
    expect(canjear(elCrm(), PORTAL, firmarTicket(ACCESO, { ...quien, tenantId: OTRO }, AHORA), AHORA)).toEqual({ ok: false, razon: 'comercio' });
    const [k, , f] = firmarTicket(ACCESO, quien, AHORA).split('.');
    expect(canjear(elCrm(), PORTAL, `${k}.${Buffer.from('{"role":"admin"}').toString('base64url')}.${f}`, AHORA)).toEqual({ ok: false, razon: 'firma' });
  });
});

// Reclamo de Andres del 30/12/2026: su cuenta es propietaria y administradora, entra con contraseña y el botón la rechazaba.
describe('cuenta propietaria que además es administradora', () => {
  const ambas = (rol = 'admin') => cuenta({ customClaims: { nc: { p: true, t: { [T]: rol } } } });
  it('con contraseña abre el CRM como administradora, y nada le dice al CRM que es propietaria', async () => {
    const { direccion } = await abrir(pedido('admin', { propietario: true }), { cuenta: ambas() });
    const [portal, ticket] = direccion.slice(direccion.indexOf('/p/') + 3).split('#ticket=') as [string, string];
    const canje = canjear(elCrm(), portal, ticket, AHORA);
    expect(canje).toMatchObject({ ok: true, claims: { role: 'admin', uid: UID, email: CORREO, tenantId: T } });
    const claims = JSON.parse(Buffer.from(ticket.split('.')[1]!, 'base64url').toString('utf8')) as object;
    expect(Object.keys(claims).sort()).toEqual(['aud', 'email', 'exp', 'iat', 'iss', 'jti', 'role', 'tenantId', 'uid']);
  });
  it('NIEGA si le retiraron el rol después del token: ser propietaria no lo reemplaza', () =>
    niega('permission-denied', abrir(pedido('admin', { propietario: true }), { cuenta: ambas('oper') })));
});

describe('NIEGA por persona', () => {
  it('sin sesión', () => niega('unauthenticated', abrir(pedido(null))));
  it.each([
    ['operador', pedido('oper')],
    ['administrador de otro comercio', pedido('admin', { en: OTRO })],
    ['propietario o soporte de NovuChat', pedido('', { propietario: true, proveedor: 'google.com' })],
    ['propietario de NovuChat que además es administrador, con sesión de Google', pedido('admin', { propietario: true, proveedor: 'google.com' })],
    ['propietario de NovuChat con contraseña, administrador solo de otro comercio', pedido('admin', { propietario: true, en: OTRO })],
    ['propietario de NovuChat con contraseña, solo operador', pedido('oper', { propietario: true })],
    ['administrador con sesión de Google', pedido('admin', { proveedor: 'google.com' })],
    ['correo sin verificar en el token', pedido('admin', { verificado: false })],
    ['rol inventado', pedido('owner')],
  ])('%s', (_n, p) => niega('permission-denied', abrir(p, { cuenta: async () => { throw new Error('no debía leer Auth'); } })));
  it.each([
    ['cuenta deshabilitada', { disabled: true }],
    ['rol retirado después del token', { customClaims: { nc: { t: {} } } }],
    ['rebajado a operador', { customClaims: { nc: { t: { [T]: 'oper' } } } }],
    ['sesiones cerradas', { tokensValidAfterTime: new Date(AHORA).toUTCString() }],
    ['correo de la cuenta sin verificar', { emailVerified: false }],
    ['cuenta sin correo', { email: undefined }],
  ])('%s', (_n, o) => niega('permission-denied', abrir(pedido('admin'), { cuenta: cuenta(o) })));
  it('un comercio con forma inválida', async () => {
    for (const tenant of [undefined, '', 'A', '../x', `${T}/enlaces`, '__proto__', { a: 1 }]) await niega('invalid-argument', abrir(pedido('admin', { tenant })));
  });
  it('si Auth no responde, no se abre', () => expect(abrir(pedido('admin'), { cuenta: async () => { throw new Error('caído'); } })).rejects.toThrow());
});

describe('NIEGA por estado del comercio', () => {
  it.each([[undefined], [{}], [{ accesoConsola: false }], [{ accesoConsola: 'true' }], [{ accesoConsola: 1 }]])('interruptor %j', async (doc) => {
    const ref = db.doc(`tenants/${T}/enlaces/crm-externo`);
    if (doc === undefined) await ref.delete(); else await ref.set(doc);
    await niega('failed-precondition', abrir());
  });
  it('el interruptor de otro comercio no sirve', async () => {
    await db.doc(`tenants/${T}/enlaces/crm-externo`).delete();
    await niega('failed-precondition', abrir());
  });
  it.each([['suspendido'], ['baja'], [undefined]])('comercio %s', async (estado) => {
    await db.doc(`tenants/${T}`).set(estado === undefined ? { nombre: T } : { estado });
    await niega('failed-precondition', abrir());
  });
  it('comercio excluido, aunque esté encendido', async () => {
    const c = { nc: { t: { ceami: 'admin' } } };
    const claves = JSON.stringify({ 'acceso:ceami': ACCESO });
    await expect(abrir(pedido('admin', { tenant: 'ceami', en: 'ceami' }), { cuenta: cuenta({ customClaims: c }), claves })).rejects.toMatchObject({ code: 'failed-precondition' });
  });
  it.each([[undefined], ['http://crm.ejemplo.test'], ['https://10.0.0.1'], ['https://u:p@crm.ejemplo.com'], ['https://crm.ejemplo.test/ruta'], ['https://crm.ejemplo.test?x=1'], ['javascript:alert(1)']])('dirección web %s', async (urlWeb) => {
    await db.doc('plataforma/crmExterno').set({ urlBase: WEB, ...(urlWeb === undefined ? {} : { urlWeb }) });
    await niega('unavailable', abrir());
  });
});

describe('NIEGA por claves', () => {
  it.each<[string, string]>([
    ['secreto vacío', '{}'], ['ilegible', 'no es json'], ['lista', '[]'], ['texto en vez de objeto', mapa(CLAVE_TICKET)], ['nulo', mapa(null)],
    ['sin portal', mapa({ keyId: KID_TICKET, clave: CLAVE_TICKET })], ['portal con ruta', mapa({ ...ACCESO, portal: `${PORTAL}/../x` })],
    ['clave corta', mapa({ ...ACCESO, clave: 'corta' })], ['keyId con punto', mapa({ ...ACCESO, keyId: 'a.b.c' })], ['clave igual a la keyId', mapa({ ...ACCESO, keyId: CLAVE_TICKET })],
    ['la CLAVE del webhook', mapa({ ...ACCESO, clave: CLAVE_WEBHOOK })], ['la KEYID del webhook', mapa({ ...ACCESO, keyId: KID_WEBHOOK })],
    ['la clave de otro comercio', mapa(ACCESO, { [`acceso:${OTRO}`]: { keyId: 'ticket-b', clave: CLAVE_TICKET, portal: 'p'.repeat(32) } })],
    ['el portal de otro comercio', mapa(ACCESO, { [`acceso:${OTRO}`]: { keyId: 'ticket-b', clave: 'b'.repeat(40), portal: PORTAL } })],
    ['solo otro comercio tiene acceso', JSON.stringify({ [`acceso:${OTRO}`]: ACCESO })],
  ])('%s', async (_n, claves) => {
    expect(accesoDelMapa(claves, T)).toBeNull();
    await niega('unavailable', abrir(pedido('admin'), { claves }));
  });
});

describe('los lectores de webhook conviven con la entrada `acceso:<tenant>`', () => {
  it('siguen leyendo su clave y nunca devuelven el acceso', () => {
    expect(claveDelMapa(mapa(), KID_WEBHOOK)).toBe(CLAVE_WEBHOOK);
    for (const k of [`acceso:${T}`, KID_TICKET, T]) expect(claveDelMapa(mapa(), k)).toBeNull();
    expect(claveDelMapa(JSON.stringify({ 'objeto-con-forma': ACCESO }), 'objeto-con-forma')).toBeNull();
  });
});

describe('qué queda escrito', () => {
  it('auditoría con uid, rol y hora; ni el ticket, ni el portal, ni la dirección, ni el correo en registros o Firestore', async () => {
    const { direccion } = await abrir();
    await niegaSinAuditar(abrir(pedido('oper')));
    await niegaSinAuditar(abrir(pedido('admin'), { claves: '{}' }));
    const audit = (await db.collection(`tenants/${T}/auditoria`).get()).docs.map((d) => d.data());
    expect(audit).toHaveLength(1);
    expect(Object.keys(audit[0]!).sort()).toEqual(['accion', 'en', 'rol', 'uid']);
    expect(audit[0]).toMatchObject({ accion: 'crm_externo_abierto', uid: UID, rol: 'admin' });
    const escrito: unknown[] = [audit];
    for (const c of await db.doc(`tenants/${T}`).listCollections()) escrito.push((await c.get()).docs.map((d) => [d.id, d.data()]));
    const todo = JSON.stringify(escrito) + lineas.join('\n');
    expect(lineas.length).toBeGreaterThanOrEqual(3);
    const [, claims, firma] = leerDireccion(direccion)!.ticket.split('.');
    for (const secreto of [claims!, firma!, PORTAL, CLAVE_TICKET, CLAVE_WEBHOOK, 'crm.ejemplo.test', CORREO, '#ticket']) expect(todo).not.toContain(secreto);
  });
  it('un error ajeno sale como `unavailable`; su texto no va ni al mensaje ni a los registros, solo su código', async () => {
    getUser.mockRejectedValueOnce(Object.assign(new Error('TEXTO-MARCADO del servicio'), { code: 'auth/internal-error' }));
    const e = await abrirCrmExterno.run(pedido('admin')).then(() => null, (x: unknown) => x as { code: string; message: string });
    expect(e).toMatchObject({ code: 'unavailable', message: 'No se pudo abrir el CRM. Intente de nuevo en unos minutos.' });
    expect(getUser).toHaveBeenCalledWith(UID);
    expect(lineas.join('\n')).toContain('error_auth/internal-error');
    expect(lineas.join('\n')).not.toContain('TEXTO-MARCADO');
  });
  const niegaSinAuditar = (p: Promise<unknown>) => expect(p).rejects.toMatchObject({ code: expect.any(String) });
});

describe('tope por hora', () => {
  const ref = db.doc(`tenants/${T}/crmExterno/apertura_${UID}`);
  it('llega al tope, no escribe más, y se libera a la hora siguiente y para otra persona', async () => {
    const hora = new Date(AHORA).toISOString().slice(0, 13);
    await ref.set({ hora, aperturas: TOPE_DE_APERTURAS_POR_HORA - 1 });
    await abrir();
    await expect(abrir()).rejects.toMatchObject({ code: 'resource-exhausted' });
    expect((await ref.get()).get('aperturas')).toBe(TOPE_DE_APERTURAS_POR_HORA);
    expect((await db.collection(`tenants/${T}/auditoria`).get()).size).toBe(1);
    await abrir(pedido('admin', { uid: 'uid-otra' }));
    await abrir(pedido('admin'), { ahoraMs: AHORA + 3_600_000 });
  });
  it('40 aperturas a la vez: nunca salen más que el tope, y cada una tiene su cuenta y su auditoría', async () => {
    const r = await Promise.allSettled(Array.from({ length: 40 }, () => abrir()));
    const cumplidas = r.filter((x) => x.status === 'fulfilled').length;
    // 10 es ABORTED: con contención, Firestore agota los reintentos de una transacción, que no escribe nada.
    for (const x of r) if (x.status === 'rejected') expect(['resource-exhausted', 10]).toContain((x.reason as { code?: unknown }).code);
    expect(cumplidas).toBeGreaterThan(0);
    expect(cumplidas).toBeLessThanOrEqual(TOPE_DE_APERTURAS_POR_HORA);
    expect((await ref.get()).get('aperturas')).toBe(cumplidas);
    expect((await db.collection(`tenants/${T}/auditoria`).get()).size).toBe(cumplidas);
  }, 60_000);
  it('NIEGA con un contador ilegible', async () => {
    await ref.set({ hora: new Date(AHORA).toISOString().slice(0, 13), aperturas: 'x' });
    await niega('resource-exhausted', abrir());
  });
});

describe('despliegue', () => {
  it('exige App Check en producción, no en staging ni en el emulador, y no declara ningún secreto nuevo', () => {
    expect(opcionesDeAbrirCrm({}).enforceAppCheck).toBe(true);
    expect(opcionesDeAbrirCrm({ CPU_FRACCIONARIA: 'si' }).enforceAppCheck).toBe(false);
    expect(opcionesDeAbrirCrm({ FUNCTIONS_EMULATOR: 'true' }).enforceAppCheck).toBe(false);
    const e = (abrirCrmExterno as unknown as { __endpoint: Record<string, unknown> }).__endpoint;
    expect(e['secretEnvironmentVariables']).toEqual([{ key: 'CRM_SALIDA_CLAVES' }]);
    expect(e['callableTrigger']).toBeDefined();
  });
});
