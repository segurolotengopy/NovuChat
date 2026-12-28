/** CRM externo: el retiro de contactos, contra el emulador, con hoja, CRM y DNS de mentira. Datos y teléfonos inventados. */
import { IP_PUBLICA } from './direccion-de-ejemplo.ts';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

process.env['FIRESTORE_EMULATOR_HOST'] = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = 'demo-novuchat-pruebas';
const { initializeApp, getApps } = await import('firebase-admin/app');
if (getApps().length === 0) initializeApp({ projectId: 'demo-novuchat-pruebas' });
const { getFirestore, FieldValue, Timestamp } = await import('firebase-admin/firestore');
const registro: string[] = [];
let capturando = false;
for (const nivel of ['debug', 'info', 'log', 'warn', 'error'] as const) {
  const previo = console[nivel].bind(console);
  console[nivel] = ((...a: unknown[]) => { if (capturando) registro.push(a.map(String).join(' ')); else previo(...a); }) as typeof console.info;
}
const { replicarTodos } = await import('../../../functions/src/modulos/crm-externo/replicar.ts');
const { procesarEventoCrm } = await import('../../../functions/src/modulos/crm-externo/emisor.ts');
const { configDePlanilla } = await import('../../../functions/src/modulos/crm-externo/planilla.ts');
const { cuerpoDeRetiro, formasDelTelefono, huellaDeTelefono, leerRetiro, nuevoRetiro } = await import('../../../functions/src/modulos/crm-externo/contrato.ts');
const { HojaDeMentira } = await import('./hoja-de-mentira.ts');
const { erroresDelReceptor } = await import('./esquema-receptor.ts');
const db = getFirestore();

const A = 'retiros-a';
const B = 'retiros-b';
const AHORA = Date.UTC(2026, 11, 28, 15);
const HORA = 3_600_000;
const tel = (n: number) => `591000${String(n).padStart(5, '0')}`;
const AR_CON_9 = '5491100000001';
const AR_SIN_9 = '541100000001';
const config = (() => {
  const c = configDePlanilla({
    filaEncabezados: 3,
    columnas: { id: { letra: 'A', titulo: 'ID' }, telefono: { letra: 'B', titulo: 'Teléfono' }, nombre: { letra: 'C', titulo: 'Nombre' } },
    equipo: { estado: { letra: 'D', titulo: 'Estado' } },
  }, 'Leads_CRM');
  if (!c.ok) throw new Error(c.motivo);
  return c.config;
})();

type Respuesta = { status: number; cuerpo?: unknown } | 'corte' | 'sin_respuesta';
let recibidos: Array<{ tenant: string; c: any }>;
let intentos: any[];
let responder: (c: any) => Respuesta;
let reloj: number;
let hojas: Map<string, InstanceType<typeof HojaDeMentira>>;
const normal = (c: any): Respuesta => (c.event_type === 'contact.withdrawn' ? { status: 200, cuerpo: { status: 'withdrawn', deleted: true } } : { status: 202 });

const deps = () => ({
  db, ahora: () => reloj, esperar: async (ms: number) => { reloj += ms; },
  fetch: (async (_u: unknown, init?: RequestInit) => {
    const c = JSON.parse(init!.body as string);
    intentos.push(c);
    const r = responder(c);
    if (r === 'corte') throw Object.assign(new Error('x'), { name: 'TimeoutError' });
    recibidos.push({ tenant: (init!.headers as Record<string, string>)['X-NovuChat-Key-Id']!.replace('clave-de-', ''), c });
    if (r === 'sin_respuesta') throw Object.assign(new Error('x'), { name: 'TimeoutError' });
    return new Response(JSON.stringify(r.cuerpo ?? {}), { status: r.status });
  }) as typeof fetch,
  resolverDns: async () => [IP_PUBLICA],
  secretoDe: () => 'clave-inventada-de-prueba-01',
  lectorDe: (t: string) => hojas.get(t)!.leer,
  archivoDeEnlace: () => 'archivo-inventado',
});
const pasada = async () => { const r = await replicarTodos(deps(), reloj); reloj += HORA; return r; };
const interruptor = (retiroActivo: boolean) => db.doc('plataforma/crmExterno').set({ urlBase: 'https://crm.ejemplo.test', retiroActivo });
const proteger = (t: string, tenant = A) => db.doc(`tenants/${tenant}/conversaciones/wa_${t}`).set({ riesgoEn: Timestamp.now() }, { merge: true });
const retiro = async (t: string, tenant = A) => (await db.doc(`tenants/${tenant}/retirosCrm/${huellaDeTelefono(tenant, t)}`).get()).data();
const retiros = () => recibidos.filter((x) => x.c.event_type === 'contact.withdrawn').map((x) => x.c);
const replica = async () => (await db.doc(`tenants/${A}/crmExterno/replica`).get()).data();

async function borrar() {
  for (const t of [A, B]) { await db.recursiveDelete(db.doc(`tenants/${t}`)); await db.doc(`crmClaves/clave-de-${t}`).delete(); }
  await db.doc('plataforma/crmExterno').delete();
}
async function sembrar(t: string, telefonos: string[], conPlanilla = true) {
  await db.doc(`tenants/${t}`).set({ estado: 'activo', modulos: ['crm-externo'] });
  await db.doc(`tenants/${t}/crmExterno/destino`).set({ keyId: `clave-de-${t}`, activo: true });
  if (conPlanilla) await db.doc(`tenants/${t}/crmExterno/planilla`).set(config);
  await db.doc(`tenants/${t}/enlaces/minicrm`).set({ enlaceHoja: 'x' });
  await db.doc(`crmClaves/clave-de-${t}`).set({ tenantId: t });
  const hoja = new HojaDeMentira(config);
  telefonos.forEach((x, i) => hoja.agregar({ id: `LEAD-${i + 1}`, telefono: x, nombre: 'Persona Inventada' }));
  hojas.set(t, hoja);
}
/** Un evento como lo deja la ingesta; con `estado`, como lo deja el emisor. */
const evento = (id: string, t: string, extra: Record<string, unknown> = {}) => db.doc(`tenants/${A}/salidaCrm/${id}`).set({
  tipo: 'contact.seen', telefono: t, ocurridoEn: Timestamp.fromMillis(reloj), vence: Timestamp.fromMillis(reloj + 7 * 24 * HORA), ...extra,
});
const emitir = (id: string) => procesarEventoCrm({ ...deps(), tenantId: A, eventId: id, ahoraMs: reloj });

beforeEach(async () => {
  for (const d of (await db.collection('tenants').where('modulos', 'array-contains', 'crm-externo').get()).docs) await db.recursiveDelete(d.ref);
  await borrar();
  recibidos = []; intentos = []; registro.length = 0; capturando = false;
  hojas = new Map(); responder = normal; reloj = AHORA;
  await interruptor(true);
});
afterAll(borrar);

describe('contrato (puro)', () => {
  it('el cuerpo exacto: sin motivo ni nombre, y el receptor lo acepta', () => {
    const raw = cuerpoDeRetiro('e1', AHORA, tel(1));
    expect(JSON.parse(raw)).toEqual({ event_id: 'e1', event_type: 'contact.withdrawn', occurred_at: '2026-12-28T15:00:00.000Z', contact: { phone_e164: `+${tel(1)}` } });
    expect(erroresDelReceptor(raw)).toEqual([]);
  });
  it('dos pedidos del mismo teléfono llevan ids distintos: no se deduce del teléfono', () => {
    const [x, y] = [nuevoRetiro(A, tel(1), 0), nuevoRetiro(A, tel(1), 0)];
    expect(x.eventId).toMatch(/^[0-9a-f]{64}$/);
    expect(x.eventId).not.toBe(y.eventId);
  });
  it('solo confirma `withdrawn` y `duplicate_ignored` con 200', () => {
    const si = (s: number, t: string) => leerRetiro(s, t).confirmado;
    expect(si(200, '{"status":"withdrawn"}') && si(200, '{"status":"duplicate_ignored"}')).toBe(true);
    for (const [s, t] of [[202, '{"status":"withdrawn"}'], [200, '{}'], [200, 'null'], [200, '<html>'], [200, '{"status":"suppressed_ignored"}'], [400, '{}']] as const) expect(si(s, t), `${s} ${t}`).toBe(false);
    expect(leerRetiro(200, '{"status":"withdrawn"}').sinBorrar).toBe(false);
    expect(leerRetiro(200, '{"status":"withdrawn","deleted":false}').sinBorrar).toBe(true);
  });
  it('Argentina con y sin 9; los demás países, una sola forma', () => {
    expect(formasDelTelefono(AR_CON_9)).toEqual([AR_CON_9, AR_SIN_9]);
    expect(formasDelTelefono(AR_SIN_9)).toEqual([AR_SIN_9, AR_CON_9]);
    expect(formasDelTelefono(tel(1))).toEqual([tel(1)]);
  });
});

describe('interruptor apagado', () => {
  it.each([[false], [undefined]])('con %s: ni retiros, ni documentos nuevos; la baja de una conversación protegida sale como hoy', async (v) => {
    await db.doc('plataforma/crmExterno').set({ urlBase: 'https://crm.ejemplo.test', ...(v === undefined ? {} : { retiroActivo: v }) });
    await sembrar(A, [tel(1), tel(2)]);
    await pasada();
    await proteger(tel(1));
    await db.doc(`tenants/${A}/bajas/wa_${tel(1)}`).set({ canal: 'whatsapp' });
    const [r] = await pasada();
    for (let i = 0; i < 4; i++) await pasada(); // la baja ya entregada tampoco se junta como copiada
    expect(recibidos.map((x) => x.c.event_type)).toEqual(['lead.synced', 'lead.synced', 'consent.updated']);
    expect(Object.keys(r!).filter((k) => /retir|suprim/.test(k))).toEqual([]);
    expect((await db.collection(`tenants/${A}/retirosCrm`).get()).size).toBe(0);
    expect((await db.collection(`tenants/${A}/crmExterno`).get()).docs.map((x) => x.id).sort()).toEqual(['destino', 'planilla', 'replica']);
    expect(Object.keys((await replica())!).filter((k) => /retir/i.test(k))).toEqual([]);
  });
  it('lo ya retirado no vuelve a salir aunque se apague', async () => {
    await sembrar(A, [tel(1)]);
    await pasada();
    await proteger(tel(1));
    await pasada();
    await interruptor(false);
    await db.doc(`tenants/${A}/conversaciones/wa_${tel(1)}`).delete();
    hojas.get(A)!.poner(4, 'nombre', 'Otro Nombre');
    const n = recibidos.length;
    expect((await pasada())[0]).toMatchObject({ retiradas: 1, enviadas: 0 });
    expect(recibidos).toHaveLength(n);
  });
});

describe('protección de la conversación', () => {
  it('copiada por una fila: UN retiro en la pasada siguiente, y no vuelve a copiarse', async () => {
    await sembrar(A, [tel(1), tel(2)]);
    await pasada();
    await proteger(tel(1));
    expect((await pasada())[0]).toMatchObject({ retirosEnviados: 1, atascadas: 0 });
    expect(retiros()).toHaveLength(1);
    expect(retiros()[0].contact).toEqual({ phone_e164: `+${tel(1)}` });
    const d = (await retiro(tel(1)))!;
    expect(Object.keys(d).sort()).toEqual(['estado', 'eventId', 'pedidoEn']); // sin teléfono
    // Ni con la marca quitada, ni con la fila cambiada, ni con una fila nueva del mismo teléfono.
    await db.doc(`tenants/${A}/conversaciones/wa_${tel(1)}`).delete();
    hojas.get(A)!.poner(4, 'nombre', 'Otro Nombre');
    hojas.get(A)!.agregar({ id: 'LEAD-9', telefono: tel(1), nombre: 'Persona' });
    await pasada();
    await pasada();
    expect(recibidos).toHaveLength(3);
  });
  it('copiada por un evento: también sin planilla y aunque el evento ya haya vencido', async () => {
    await sembrar(A, [], false);
    await evento('visto', tel(1));
    await emitir('visto');
    await pasada();
    await db.doc(`tenants/${A}/salidaCrm/visto`).delete();
    await proteger(tel(1));
    await pasada();
    await pasada();
    expect(retiros().map((c) => c.contact.phone_e164)).toEqual([`+${tel(1)}`]);
  });
  it('un evento cuya respuesta se perdió cuenta como copiado', async () => {
    await sembrar(A, [], false);
    responder = () => 'sin_respuesta';
    await evento('visto', tel(1));
    await emitir('visto').catch(() => {});
    responder = normal;
    await proteger(tel(1));
    await pasada();
    expect(retiros()).toHaveLength(1);
  });
  it('nunca copiada: no sale NADA, tampoco su baja, y no queda ningún pedido', async () => {
    await sembrar(A, [tel(1)]);
    await proteger(tel(1));
    await proteger(tel(2));
    await db.doc(`tenants/${A}/bajas/wa_${tel(1)}`).set({ canal: 'whatsapp' });
    await evento('visto', tel(1));
    await evento('baja', tel(2), { tipo: 'consent.updated', noContactar: true });
    await emitir('visto');
    await emitir('baja');
    await pasada();
    await pasada();
    expect(intentos).toHaveLength(0);
    expect((await db.collection(`tenants/${A}/retirosCrm`).get()).size).toBe(0);
    expect((await replica())?.['consentimientosSinEntregar']).toBeUndefined();
  });
  it('un evento que no salió (excluido, caducado) no cuenta como copiado', async () => {
    await sembrar(A, [], false);
    await evento('x', tel(1), { estado: 'excluido', actualizadoEn: FieldValue.serverTimestamp() });
    await evento('y', tel(1), { estado: 'caducado', actualizadoEn: FieldValue.serverTimestamp() });
    await proteger(tel(1));
    await pasada();
    expect(intentos).toHaveLength(0);
  });
  it('una fila marcada solo en la hoja no se retira', async () => {
    await sembrar(A, [tel(1)]);
    await pasada();
    hojas.get(A)!.poner(4, 'estado', 'Riesgo');
    await pasada();
    expect(retiros()).toHaveLength(0);
  });
  it('un evento posterior de un contacto retirado no sale', async () => {
    await sembrar(A, [tel(1)]);
    await pasada();
    await proteger(tel(1));
    await pasada();
    await db.doc(`tenants/${A}/conversaciones/wa_${tel(1)}`).delete();
    const n = intentos.length;
    await evento('visto', tel(1));
    await evento('baja', tel(1), { tipo: 'consent.updated', noContactar: true });
    await emitir('visto');
    await emitir('baja');
    expect(intentos).toHaveLength(n);
    expect((await db.doc(`tenants/${A}/salidaCrm/baja`).get()).get('estado')).toBe('excluido');
  });
  it('dos comercios no se cruzan', async () => {
    await sembrar(A, [tel(1)]);
    await sembrar(B, [tel(1)]);
    await pasada();
    await proteger(tel(1));
    await pasada();
    expect(recibidos.filter((x) => x.c.event_type === 'contact.withdrawn').map((x) => x.tenant)).toEqual([A]);
    expect(await retiro(tel(1), B)).toBeUndefined();
  });
});

describe('Argentina, con y sin el 9', () => {
  it.each([[AR_SIN_9, AR_CON_9], [AR_CON_9, AR_SIN_9]])('la hoja trae %s y la conversación es %s: se retira la forma que se copió', async (hoja, conversacion) => {
    await sembrar(A, [hoja]);
    await pasada();
    const copiado = recibidos[0]!.c.contact.phone_e164;
    await proteger(conversacion);
    await pasada();
    expect(retiros().map((c) => c.contact.phone_e164)).toEqual([copiado]);
    // La otra forma tampoco vuelve a salir.
    hojas.get(A)!.agregar({ id: 'LEAD-9', telefono: conversacion, nombre: 'Persona' });
    await db.doc(`tenants/${A}/conversaciones/wa_${conversacion}`).delete();
    await evento('visto', conversacion);
    await emitir('visto');
    await pasada();
    expect(recibidos).toHaveLength(2);
  });
  it('si se copiaron las dos formas, se retiran las dos', async () => {
    await sembrar(A, [AR_CON_9, AR_SIN_9]);
    await pasada();
    await proteger(AR_CON_9);
    await pasada();
    expect(retiros().map((c) => c.contact.phone_e164).sort()).toEqual([`+${AR_SIN_9}`, `+${AR_CON_9}`].sort());
  });
});

describe('fallos', () => {
  const copiarYProteger = async (n: number) => {
    await sembrar(A, Array.from({ length: n }, (_, i) => tel(i + 1)));
    await pasada();
    for (let i = 1; i <= n; i++) await proteger(tel(i));
    intentos = [];
  };
  it.each([['corte' as Respuesta, 'TimeoutError'], ['sin_respuesta' as Respuesta, 'TimeoutError'], [{ status: 400 }, 'http_400'], [{ status: 503 }, 'http_503'], [{ status: 401 }, 'http_401'], [{ status: 200, cuerpo: '<html>' }, 'http_200']])(
    'tras %j sigue pendiente, contado, y se repite con el mismo event_id', async (r, codigo) => {
      await copiarYProteger(1);
      responder = () => r;
      expect((await pasada())[0]).toMatchObject({ retirosPendientes: 1, retirosPorCodigo: { [codigo]: 1 } });
      await pasada();
      expect((await replica())!['retirosPorCodigo']).toEqual({ [codigo]: 2 });
      expect(await retiro(tel(1))).toMatchObject({ estado: 'pendiente', intentos: 2, ultimoCodigo: codigo });
      responder = () => ({ status: 200, cuerpo: { status: 'duplicate_ignored' } });
      await pasada();
      await pasada();
      expect(intentos).toHaveLength(3);
      expect(new Set(intentos.map((c) => c.event_id)).size).toBe(1);
      expect(new Set(intentos.map((c) => c.occurred_at)).size).toBe(1);
      expect((await retiro(tel(1)))!['estado']).toBe('hecho');
    });
  it('uno que falla no frena a los otros retiros ni a las filas', async () => {
    await copiarYProteger(3);
    hojas.get(A)!.agregar({ id: 'LEAD-9', telefono: tel(9), nombre: 'Persona' });
    responder = (c) => (c.contact.phone_e164 === `+${tel(1)}` ? { status: 400 } : normal(c));
    expect((await pasada())[0]).toMatchObject({ retirosEnviados: 2, retirosPendientes: 1, enviadas: 1, atascadas: 1 });
  });
  it('con el CRM caído se detiene a los cinco, no frena las filas, y a la tercera pasada queda como falla', async () => {
    await copiarYProteger(7);
    hojas.get(A)!.agregar({ id: 'LEAD-9', telefono: tel(9), nombre: 'Persona' });
    responder = (c) => (c.event_type === 'contact.withdrawn' ? { status: 400 } : normal(c));
    expect((await pasada())[0]).toMatchObject({ retirosPendientes: 7, retirosPorCodigo: { http_400: 5 }, enviadas: 1 });
    await pasada();
    await pasada();
    expect((await replica())!['fallasSeguidas']).toBe(3);
  });
  it('confirmado sin nada que borrar: se cuenta aparte y no se repite', async () => {
    await copiarYProteger(1);
    responder = () => ({ status: 200, cuerpo: { status: 'withdrawn', deleted: false } });
    expect((await pasada())[0]).toMatchObject({ retirosEnviados: 1, retirosSinBorrar: 1, atascadas: 0 });
    await pasada();
    expect(intentos).toHaveLength(1);
    expect((await replica())!['retirosSinBorrar']).toBe(1);
  });
  it('el registro no lleva teléfonos, nombres ni ids', async () => {
    await copiarYProteger(2);
    responder = (c) => (c.contact.phone_e164 === `+${tel(1)}` ? 'corte' : normal(c));
    capturando = true;
    await pasada();
    capturando = false;
    const todo = registro.join('\n');
    expect(todo).toContain('retirosPorCodigo');
    for (const x of [tel(1), tel(2), 'Persona Inventada', ...intentos.map((c) => c.event_id), huellaDeTelefono(A, tel(1))]) expect(todo).not.toContain(x);
  });
});

describe('`suppressed_ignored`', () => {
  it('una fila: atendida, contada, sin reintento cada hora, y no prueba que el CRM la tenga', async () => {
    await sembrar(A, [tel(1)]);
    responder = () => ({ status: 200, cuerpo: { status: 'suppressed_ignored' } });
    expect((await pasada())[0]).toMatchObject({ enviadas: 1, suprimidas: 1, atascadas: 0 });
    await pasada();
    await proteger(tel(1));
    await pasada();
    expect(intentos).toHaveLength(1);
  });
  it('un evento: queda enviado con su motivo y no se reintenta', async () => {
    await sembrar(A, [], false);
    responder = () => ({ status: 200, cuerpo: { status: 'suppressed_ignored' } });
    await evento('visto', tel(1));
    await emitir('visto');
    expect((await db.doc(`tenants/${A}/salidaCrm/visto`).get()).data()).toMatchObject({ estado: 'enviado', motivo: 'suppressed_ignored' });
    await proteger(tel(1));
    await pasada();
    expect(intentos).toHaveLength(1);
  });
});
