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
const { cuerpoDeRetiro, formasDelTelefono, horarioDelLote, huellaDeTelefono, LOTE_POR_OMISION, leerRetiro, nuevoRetiro, siguienteLote } = await import('../../../functions/src/modulos/crm-externo/contrato.ts');
const { HojaDeMentira } = await import('./hoja-de-mentira.ts');
const { erroresDelReceptor } = await import('./esquema-receptor.ts');
const db = getFirestore();

const A = 'retiros-a';
const B = 'retiros-b';
const AHORA = Date.UTC(2026, 11, 28, 15); // lunes, 11:00 en La Paz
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
/** Pasa al minuto 17 de la hora del próximo lote. */
const alLote = () => { reloj = siguienteLote(reloj, LOTE_POR_OMISION) + 17 * 60_000; };
/** Una pasada que anota y, llegado el lote, la que envía. */
const anotarYEnviar = async () => { await pasada(); alLote(); return pasada(); };
const conteos = async () => (await db.doc('plataforma/crmExterno').get()).get('conteosDeRetiro') as Record<string, any> | undefined;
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
    const [x, y] = [nuevoRetiro(A, tel(1), 0, 1), nuevoRetiro(A, tel(1), 0, 1)];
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
  it('el lote: día y hora de La Paz, siempre después de ahora; un horario inválido vuelve al de omisión', () => {
    const martes4 = Date.UTC(2026, 11, 29, 8);
    expect(siguienteLote(AHORA, LOTE_POR_OMISION)).toBe(martes4);
    expect(siguienteLote(martes4 - 1, LOTE_POR_OMISION)).toBe(martes4);
    expect(siguienteLote(martes4, LOTE_POR_OMISION)).toBe(martes4 + 7 * 24 * HORA);
    // 23:30 del sábado en La Paz ya es domingo en UTC.
    expect(siguienteLote(Date.UTC(2027, 0, 3, 3, 30), { dia: 6, hora: 23 })).toBe(Date.UTC(2027, 0, 10, 3));
    expect(horarioDelLote({ retiroDia: 0, retiroHora: 0 })).toEqual({ dia: 0, hora: 0 });
    for (const x of [undefined, {}, { retiroDia: 7, retiroHora: 1 }, { retiroDia: 1, retiroHora: 24 }, { retiroDia: '1', retiroHora: 1 }, { retiroDia: 1.5, retiroHora: 1 }]) expect(horarioDelLote(x)).toEqual(LOTE_POR_OMISION);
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
    await pasada();
    for (let i = 0; i < 4; i++) await pasada(); // la baja ya entregada tampoco se junta como copiada
    expect(recibidos.map((x) => x.c.event_type)).toEqual(['lead.synced', 'lead.synced', 'consent.updated']);
    expect(await conteos()).toBeUndefined();
    expect((await db.collection(`tenants/${A}/retirosCrm`).get()).size).toBe(0);
    expect((await db.collection(`tenants/${A}/crmExterno`).get()).docs.map((x) => x.id).sort()).toEqual(['destino', 'planilla', 'replica']);
    expect(Object.keys((await replica())!).filter((k) => /retir/i.test(k))).toEqual([]);
  });
  it('lo ya retirado no vuelve a salir aunque se apague', async () => {
    await sembrar(A, [tel(1)]);
    await pasada();
    await proteger(tel(1));
    await anotarYEnviar();
    await interruptor(false);
    await db.doc(`tenants/${A}/conversaciones/wa_${tel(1)}`).delete();
    hojas.get(A)!.poner(4, 'nombre', 'Otro Nombre');
    const n = recibidos.length;
    expect((await pasada())[0]).toMatchObject({ enviadas: 0, sinCambios: 0 });
    expect(recibidos).toHaveLength(n);
  });
});

describe('reglas de protección de datos', () => {
  it('copiada por una fila: UN retiro en el lote siguiente, y no vuelve a copiarse', async () => {
    await sembrar(A, [tel(1), tel(2)]);
    await pasada();
    await proteger(tel(1));
    hojas.get(A)!.poner(4, 'nombre', 'Mientras Espera');
    await pasada();
    await pasada();
    expect(recibidos).toHaveLength(2); // deja de copiarse de inmediato; su retiro espera
    expect(await retiro(tel(1))).toMatchObject({ estado: 'pendiente', telefono: tel(1) });
    alLote();
    expect((await pasada())[0]).toMatchObject({ atascadas: 0 });
    expect(await conteos()).toMatchObject({ enviados: 1, fallasSeguidas: 0 });
    expect(retiros()).toHaveLength(1);
    expect(retiros()[0].contact).toEqual({ phone_e164: `+${tel(1)}` });
    const d = (await retiro(tel(1)))!;
    expect(Object.keys(d).sort()).toEqual(['estado', 'eventId', 'pedidoEn', 'saleEn']); // sin teléfono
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
    await anotarYEnviar();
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
    await anotarYEnviar();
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
    await anotarYEnviar();
    expect(intentos).toHaveLength(0);
    expect((await db.collection(`tenants/${A}/retirosCrm`).get()).size).toBe(0);
    expect((await replica())?.['consentimientosSinEntregar']).toBeUndefined();
  });
  it('un evento que no salió (excluido, caducado) no cuenta como copiado', async () => {
    await sembrar(A, [], false);
    await evento('x', tel(1), { estado: 'excluido', actualizadoEn: FieldValue.serverTimestamp() });
    await evento('y', tel(1), { estado: 'caducado', actualizadoEn: FieldValue.serverTimestamp() });
    await proteger(tel(1));
    await anotarYEnviar();
    expect(intentos).toHaveLength(0);
  });
  it('una fila marcada solo en la hoja no se retira', async () => {
    await sembrar(A, [tel(1)]);
    await pasada();
    hojas.get(A)!.poner(4, 'estado', 'Riesgo');
    await anotarYEnviar();
    expect(retiros()).toHaveLength(0);
  });
  it('un evento posterior de un contacto retirado no sale', async () => {
    await sembrar(A, [tel(1)]);
    await pasada();
    await proteger(tel(1));
    await anotarYEnviar();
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
    await anotarYEnviar();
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
    await anotarYEnviar();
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
    await anotarYEnviar();
    expect(retiros().map((c) => c.contact.phone_e164).sort()).toEqual([`+${AR_SIN_9}`, `+${AR_CON_9}`].sort());
  });
});

describe('fallos', () => {
  const copiarYProteger = async (n: number) => {
    await sembrar(A, Array.from({ length: n }, (_, i) => tel(i + 1)));
    await pasada();
    for (let i = 1; i <= n; i++) await proteger(tel(i));
    await pasada();
    alLote();
    intentos = [];
  };
  it.each([['corte' as Respuesta, 'TimeoutError'], ['sin_respuesta' as Respuesta, 'TimeoutError'], [{ status: 400 }, 'http_400'], [{ status: 503 }, 'http_503'], [{ status: 401 }, 'http_401'], [{ status: 200, cuerpo: '<html>' }, 'http_200']])(
    'tras %j sigue pendiente, contado, y se repite a la hora siguiente con el mismo event_id', async (r, codigo) => {
      await copiarYProteger(1);
      responder = () => r;
      await pasada();
      await pasada();
      expect(await conteos()).toMatchObject({ porCodigo: { [codigo]: 2 }, fallasSeguidas: 2 });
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
    expect((await pasada())[0]).toMatchObject({ enviadas: 1, atascadas: 0 });
    expect(await conteos()).toMatchObject({ enviados: 2, porCodigo: { http_400: 1 } });
  });
  it('con el CRM caído se detiene a los cinco, no frena las filas, y a la tercera pasada queda como falla', async () => {
    await copiarYProteger(7);
    hojas.get(A)!.agregar({ id: 'LEAD-9', telefono: tel(9), nombre: 'Persona' });
    responder = (c) => (c.event_type === 'contact.withdrawn' ? { status: 400 } : normal(c));
    expect((await pasada())[0]).toMatchObject({ enviadas: 1 });
    expect(await conteos()).toMatchObject({ porCodigo: { http_400: 5 } });
    await pasada();
    capturando = true;
    await pasada();
    capturando = false;
    expect((await conteos())!['fallasSeguidas']).toBe(3);
    expect(registro.join('\n')).toContain('retiros_fallando');
  });
  it('confirmado sin nada que borrar: se cuenta aparte y no se repite', async () => {
    await copiarYProteger(1);
    responder = () => ({ status: 200, cuerpo: { status: 'withdrawn', deleted: false } });
    await pasada();
    await pasada();
    expect(intentos).toHaveLength(1);
    expect(await conteos()).toMatchObject({ enviados: 1, sinBorrar: 1 });
  });
  it('el registro no lleva teléfonos, nombres ni ids, y cuenta los retiros sin decir el comercio', async () => {
    await copiarYProteger(2);
    responder = (c) => (c.contact.phone_e164 === `+${tel(1)}` ? 'corte' : normal(c));
    capturando = true;
    await pasada();
    capturando = false;
    const todo = registro.join('\n');
    const total = registro.filter((x) => x.includes('retiros de la pasada'));
    expect(total).toHaveLength(1);
    expect(total[0]).not.toContain(A);
    for (const x of registro.filter((l) => l.includes(A))) expect(x.replaceAll(A, '')).not.toMatch(/retir|suprim/i);
    for (const x of [tel(1), tel(2), 'Persona Inventada', ...intentos.map((c) => c.event_id), huellaDeTelefono(A, tel(1))]) expect(todo).not.toContain(x);
  });
});

describe('`suppressed_ignored`', () => {
  it('una fila: atendida, contada, sin reintento cada hora, y no prueba que el CRM la tenga', async () => {
    await sembrar(A, [tel(1)]);
    responder = () => ({ status: 200, cuerpo: { status: 'suppressed_ignored' } });
    expect((await pasada())[0]).toMatchObject({ enviadas: 1, atascadas: 0 });
    await pasada();
    await proteger(tel(1));
    await anotarYEnviar();
    expect(intentos).toHaveLength(1);
  });
  it('un evento: queda enviado con su motivo y no se reintenta', async () => {
    await sembrar(A, [], false);
    responder = () => ({ status: 200, cuerpo: { status: 'suppressed_ignored' } });
    await evento('visto', tel(1));
    await emitir('visto');
    expect((await db.doc(`tenants/${A}/salidaCrm/visto`).get()).data()).toMatchObject({ estado: 'enviado', motivo: 'suppressed_ignored' });
    await proteger(tel(1));
    await anotarYEnviar();
    expect(intentos).toHaveLength(1);
  });
});

describe('el lote semanal', () => {
  it('todos juntos: el mismo occurred_at (el del lote), en otro orden que el anotado, y solo desde su hora', async () => {
    const N = 20;
    await sembrar(A, Array.from({ length: N }, (_, i) => tel(i + 1)));
    await pasada();
    for (let i = 1; i <= N; i++) { await proteger(tel(i)); if (i === N / 2) await pasada(); }
    await pasada();
    const lote = siguienteLote(reloj, LOTE_POR_OMISION);
    reloj = lote - 1;
    await pasada();
    expect(retiros()).toHaveLength(0);
    const guardados = (await db.collection(`tenants/${A}/retirosCrm`).get()).docs.map((x) => `+${x.get('telefono')}`);
    reloj = lote;
    await pasada();
    expect(retiros()).toHaveLength(N);
    expect(new Set(retiros().map((c) => c.occurred_at))).toEqual(new Set([new Date(lote).toISOString()]));
    const salida = retiros().map((c) => c.contact.phone_e164);
    expect([...salida].sort()).toEqual([...guardados].sort());
    expect(salida).not.toEqual(guardados);
  });
  it('el horario sale de la configuración del servidor', async () => {
    await db.doc('plataforma/crmExterno').update({ retiroDia: 5, retiroHora: 22 });
    await sembrar(A, [tel(1)]);
    await pasada();
    await proteger(tel(1));
    await pasada();
    expect((await retiro(tel(1)))!['saleEn'].toMillis()).toBe(Date.UTC(2027, 0, 2, 2)); // viernes 22:00
  });
  it('si el CRM no responde en el lote, sale a la hora siguiente, no a la otra semana', async () => {
    await sembrar(A, [tel(1)]);
    await pasada();
    await proteger(tel(1));
    await pasada();
    alLote();
    responder = () => 'corte';
    await pasada();
    responder = normal;
    await pasada();
    expect(retiros()).toHaveLength(1);
    expect(retiros()[0].occurred_at).toBe('2026-12-29T08:00:00.000Z');
  });
});

describe('pendientes', () => {
  const pendiente = (t: string, extra: Record<string, unknown> = {}, tenant = A) => db.doc(`tenants/${tenant}/retirosCrm/${huellaDeTelefono(tenant, t)}`)
    .set({ ...nuevoRetiro(tenant, t, reloj, reloj), ...extra });
  it('uno malformado se salta y se cuenta; los demás salen', async () => {
    await sembrar(A, [], false);
    await pendiente(tel(1), { saleEn: 'ayer' });
    await pendiente(tel(2), { telefono: tel(9) }); // no es el de su huella
    await pendiente(tel(3), { eventId: '' });
    await pendiente(tel(4));
    await pasada();
    expect(retiros().map((c) => c.contact.phone_e164)).toEqual([`+${tel(4)}`]);
    expect(await conteos()).toMatchObject({ enviados: 1, porCodigo: { pendiente_malformado: 3 } });
  });
  it.each([['interruptor apagado', () => interruptor(false)], ['comercio desconectado', () => db.doc(`tenants/${A}/crmExterno/destino`).delete()], ['sin el módulo', () => db.doc(`tenants/${A}`).update({ modulos: [] })]])(
    'con más de 10 días avisa, sin decir de quién ni borrar nada: %s', async (_n, cambiar) => {
      await sembrar(A, [], false);
      await pendiente(tel(1));
      await cambiar();
      const avisos: number[] = [];
      const correr = () => replicarTodos({ ...deps(), avisarViejos: async (n: number) => { avisos.push(n); } }, reloj);
      reloj += 10 * 24 * HORA;
      await correr();
      expect(avisos).toEqual([]);
      reloj += 1;
      capturando = true;
      await correr();
      capturando = false;
      expect(avisos).toEqual([1]);
      const linea = registro.find((x) => x.includes('retiros_viejos'))!;
      expect(linea).not.toContain(A);
      expect(await retiro(tel(1))).toMatchObject({ telefono: tel(1), estado: 'pendiente' });
    });
  it('el aviso entra al resumen diario una vez por día, solo con el número', async () => {
    const { avisarRetirosViejos } = await import('../../../functions/src/modulos/crm-externo/pasada.ts');
    const { validarEntrada } = await import('../../../functions/src/plataforma/alertaContenido.ts');
    const ref = db.doc('plataforma/alertas/eventos/crm-retiros-viejos-2026-12-28');
    await ref.delete();
    await avisarRetirosViejos(2, AHORA);
    await avisarRetirosViejos(3, AHORA + HORA);
    const d = (await ref.get()).data()!;
    expect(d).toMatchObject({ estado: 'en_resumen', resumido_en: null, nivel: 'aviso' });
    expect(d['que_paso']).toContain('Hay 2 retiros');
    // Cumple el mismo contrato que se le exige a todo aviso.
    const { nivel, proyecto, asunto, que_paso, que_se_espera_de_andres, ocurrido_en, id_unico, tipo_error } = d;
    expect(() => validarEntrada({ nivel, proyecto, asunto, que_paso, que_se_espera_de_andres, ocurrido_en, id_unico, tipo_error }, { hosts: [], denegar: [], ahoraMs: AHORA })).not.toThrow();
    await ref.delete();
  });
  it('la lectura de la bandeja avisa al llegar al tope', async () => {
    await sembrar(A, [], false);
    for (let i = 0; i < 1000; i += 500) {
      const lote = db.batch();
      for (let j = i; j < i + 500; j++) lote.set(db.doc(`tenants/${A}/salidaCrm/e${j}`), { telefono: tel(j), estado: 'enviado', actualizadoEn: Timestamp.fromMillis(j) });
      await lote.commit();
    }
    capturando = true;
    await pasada();
    capturando = false;
    expect(registro.join('\n')).toContain('cosecha_al_tope');
  });
});

describe('una caída entre enviar y guardar', () => {
  it('evento: la reserva vencida dice que pudo llegar, aunque ya no se pueda reenviar', async () => {
    await sembrar(A, [], false);
    // Como lo deja un proceso que murió: reservado, sin resultado.
    await evento('visto', tel(1), { reservadoHasta: Timestamp.fromMillis(reloj - 1), porReintentar: true, idEnvio: 'a'.repeat(64) });
    await proteger(tel(1));
    await pasada();
    expect((await db.doc(`tenants/${A}/salidaCrm/visto`).get()).data()).toMatchObject({ estado: 'excluido', pudoLlegar: true });
    await anotarYEnviar();
    expect(intentos.map((c) => c.event_type)).toEqual(['contact.withdrawn']);
  });
  it('fila: la constancia queda ANTES de enviar, y la pasada siguiente la respeta', async () => {
    await sembrar(A, [tel(1), tel(2)]);
    const h = huellaDeTelefono(A, tel(1)).slice(0, 16);
    let durante: unknown;
    const d = deps();
    const muere = { ...d, fetch: (async () => {
      durante = (await db.doc(`tenants/${A}/crmExterno/copiados`).get()).get('enVuelo');
      return new Promise(() => {}); // el proceso muere aquí: nunca vuelve
    }) as unknown as typeof fetch };
    void replicarTodos(muere, reloj);
    await expect.poll(() => durante, { timeout: 10_000 }).toEqual([h]);
    reloj += HORA;
    // La fila ya no está en la hoja: solo queda la constancia.
    hojas.set(A, new HojaDeMentira(config));
    await proteger(tel(1));
    await proteger(tel(2));
    await anotarYEnviar();
    expect(retiros().map((c) => c.contact.phone_e164)).toEqual([`+${tel(1)}`]);
    expect((await db.doc(`tenants/${A}/crmExterno/copiados`).get()).get('enVuelo')).toBeUndefined();
  });
  it('una fila que consta que NO llegó no queda como copiada', async () => {
    await sembrar(A, [tel(1)]);
    responder = () => ({ status: 400 });
    await pasada();
    await proteger(tel(1));
    responder = normal;
    await anotarYEnviar();
    expect(retiros()).toHaveLength(0);
  });
});

describe('bajas, con el interruptor encendido', () => {
  const baja = async (n: number) => {
    await evento('baja', tel(n), { tipo: 'consent.updated', noContactar: true });
    await emitir('baja');
  };
  it('sin protección, sale como siempre', async () => {
    await sembrar(A, [], false);
    await baja(1);
    expect(recibidos.map((x) => [x.c.event_type, x.c.contact.no_contactar])).toEqual([['consent.updated', true]]);
    expect((await conteos())?.['bajasSinConstancia']).toBeUndefined();
  });
  it('una fila marcada solo en la hoja, con baja: la baja sale, y no hay retiro', async () => {
    await sembrar(A, [tel(1)]);
    await pasada();
    hojas.get(A)!.poner(4, 'estado', 'Riesgo');
    await db.doc(`tenants/${A}/bajas/wa_${tel(1)}`).set({ canal: 'whatsapp' });
    await pasada(); // la anota en la bandeja
    const id = (await db.collection(`tenants/${A}/salidaCrm`).get()).docs[0]!.id;
    await emitir(id);
    await anotarYEnviar();
    expect(recibidos.map((x) => x.c.event_type)).toEqual(['lead.synced', 'consent.updated']);
    expect(recibidos[1]!.c.contact.no_contactar).toBe(true);
    expect((await db.collection(`tenants/${A}/retirosCrm`).get()).size).toBe(0);
  });
  it('protegida y sin constancia de copia: no sale, pero se cuenta sin decir de quién', async () => {
    await sembrar(A, [], false);
    await proteger(tel(1));
    capturando = true;
    await baja(1);
    await pasada();
    capturando = false;
    expect(intentos).toHaveLength(0);
    expect(await conteos()).toEqual({ bajasSinConstancia: 1 });
    expect(registro.find((x) => x.includes('retiros de la pasada'))).toMatch(/"bajasSinConstancia":1/);
    expect(registro.join('\n')).not.toContain(tel(1));
  });
  const bajas = () => recibidos.filter((x) => x.c.event_type === 'consent.updated').map((x) => x.c);
  /** Corre los eventos que la pasada dejó en la bandeja, como el disparador. */
  const disparar = async () => { for (const x of (await db.collection(`tenants/${A}/salidaCrm`).get()).docs) if (x.get('estado') === undefined) await emitir(x.id); };
  it.each([['antes de que se anote el retiro', false], ['con el retiro en espera', true]])('protegida y copiada, %s: la baja sale una vez, igual a cualquier otra', async (_n, anotado) => {
    await sembrar(A, [tel(1), tel(2)]);
    await pasada();
    await baja(2);
    await db.doc(`tenants/${A}/salidaCrm/baja`).delete();
    await proteger(tel(1));
    if (anotado) { await pasada(); expect(await retiro(tel(1))).toMatchObject({ estado: 'pendiente' }); }
    await db.doc(`tenants/${A}/bajas/wa_${tel(1)}`).set({ canal: 'whatsapp' });
    await baja(1);
    for (let i = 0; i < 3; i++) { await pasada(); await disparar(); }
    const [comun, suya, ...mas] = bajas();
    expect(mas).toEqual([]);
    const sinLoPropio = (c: any) => ({ ...c, event_id: '', occurred_at: '', contact: { ...c.contact, phone_e164: '' } });
    expect(sinLoPropio(suya)).toEqual(sinLoPropio(comun));
    expect(suya.contact.phone_e164).toBe(`+${tel(1)}`);
    expect((await conteos())?.['bajasSinConstancia']).toBeUndefined();
    // Llegado el lote, sale su retiro; después, nada más.
    alLote();
    await pasada();
    expect(retiros()).toHaveLength(1);
    const n = intentos.length;
    await db.doc(`tenants/${A}/salidaCrm/baja`).delete();
    await baja(1);
    await pasada();
    await disparar();
    expect(intentos).toHaveLength(n);
  });
  it('la baja que solo ve la pasada (sin evento) también sale una vez mientras espera; la fila no', async () => {
    await sembrar(A, [tel(1)]);
    await pasada();
    await proteger(tel(1));
    await pasada();
    await db.doc(`tenants/${A}/conversaciones/wa_${tel(1)}`).set({ noContactar: true }); // ya sin la marca: sigue en espera
    hojas.get(A)!.poner(4, 'nombre', 'Otro Nombre');
    for (let i = 0; i < 3; i++) { await pasada(); await disparar(); }
    expect(recibidos.map((x) => x.c.event_type)).toEqual(['lead.synced', 'consent.updated']);
    alLote();
    await pasada();
    await pasada();
    await disparar();
    expect(recibidos.map((x) => x.c.event_type)).toEqual(['lead.synced', 'consent.updated', 'contact.withdrawn']);
  });
  it('la constancia está guardada antes de que la baja entre a la bandeja', async () => {
    await sembrar(A, [tel(1)]);
    await interruptor(false);
    await pasada(); // copiada con el interruptor apagado: consta solo en las marcas de la hoja
    await interruptor(true);
    await proteger(tel(1));
    await db.doc(`tenants/${A}/bajas/wa_${tel(1)}`).set({ canal: 'whatsapp' });
    let habia: boolean | undefined;
    const fin = db.collection(`tenants/${A}/salidaCrm`).onSnapshot((q) => {
      if (!q.empty && habia === undefined) { habia = false; void db.doc(`tenants/${A}/crmExterno/copiados`).get().then((x) => { habia = x.exists; }); }
    });
    await pasada();
    await expect.poll(() => habia, { timeout: 5000 }).toBe(true);
    fin();
  });
  it('NIEGA: vencido el lote, aunque el retiro no se haya confirmado, la baja no sale', async () => {
    await sembrar(A, [tel(1)]);
    await pasada();
    await proteger(tel(1));
    await pasada();
    alLote();
    responder = () => 'corte';
    await pasada();
    responder = normal;
    await baja(1);
    expect(bajas()).toEqual([]);
    expect((await db.doc(`tenants/${A}/salidaCrm/baja`).get()).get('estado')).toBe('excluido');
  });
  it('NIEGA: pedido por script sin constancia de copia: la baja no crea el contacto', async () => {
    await sembrar(A, [], false);
    await db.doc(`tenants/${A}/retirosCrm/${huellaDeTelefono(A, tel(1))}`).set(nuevoRetiro(A, tel(1), reloj, reloj + HORA));
    await baja(1);
    expect(intentos).toEqual([]);
    expect((await conteos())?.['bajasSinConstancia']).toBeUndefined();
  });
  it('en Argentina va con la forma que el CRM tiene: con la otra crearía un segundo contacto', async () => {
    await sembrar(A, [AR_SIN_9]);
    await pasada();
    await proteger(AR_CON_9);
    await pasada();
    await evento('baja', AR_CON_9, { tipo: 'consent.updated', noContactar: true });
    await emitir('baja');
    expect(bajas().map((c) => c.contact.phone_e164)).toEqual([recibidos[0]!.c.contact.phone_e164]);
  });
  const consentir = (id: string, extra: Record<string, unknown> = {}) => evento(id, tel(1), { tipo: 'consent.updated', noContactar: true, ...extra });
  const previoYBaja = async (tipo: 'visto' | 'consentimiento', respuestas: Respuesta[], cosechar: boolean) => {
    await sembrar(A, [], false);
    if (tipo === 'visto') await evento('previo', tel(1)); else await consentir('previo');
    for (const r of respuestas) { responder = () => r; await emitir('previo').catch(() => {}); }
    responder = normal;
    await proteger(tel(1));
    if (cosechar) await pasada();
    intentos = [];
    await baja(1);
  };
  it.each([
    ['contact.seen con 429', 'visto', 429, false], ['contact.seen con 429, ya cosechado', 'visto', 429, true],
    ['contact.seen con 401', 'visto', 401, false], ['contact.seen con 403', 'visto', 403, false],
    ['una baja con 429', 'consentimiento', 429, false], ['una baja con 401', 'consentimiento', 401, true], ['una baja con 403', 'consentimiento', 403, true],
  ] as const)('NIEGA: lo único previo fue %s: la baja no crea el contacto, ni hay retiro', async (_n, tipo, status, cosechar) => {
    await previoYBaja(tipo, [{ status }, { status }], cosechar);
    await anotarYEnviar();
    expect(intentos).toEqual([]);
    expect((await db.collection(`tenants/${A}/retirosCrm`).get()).size).toBe(0);
  });
  it.each([
    ['corte y después 429', ['corte', { status: 429 }]], ['503 y después 429', [{ status: 503 }, { status: 429 }]], ['429 y después 503', [{ status: 429 }, { status: 503 }]],
    ['503, 429 y 429', [{ status: 503 }, { status: 429 }, { status: 429 }]],
  ] as Array<[string, Respuesta[]]>)('un envío previo de resultado incierto pesa más: %s', async (_n, respuestas) => {
    await previoYBaja('visto', respuestas, false);
    expect(intentos.map((c) => c.event_type)).toEqual(['consent.updated']);
    await anotarYEnviar();
    expect(retiros()).toHaveLength(1);
  });
  it('un proceso que murió tras un 429 vuelve a dejar la duda, también si el intento siguiente da 429', async () => {
    await sembrar(A, [], false);
    const muerto = { reservadoHasta: Timestamp.fromMillis(reloj - 1), porReintentar: true, pudoLlegar: true, noLlego: true };
    await evento('previo', tel(1), muerto);
    responder = () => ({ status: 429 });
    await emitir('previo').catch(() => {});
    expect((await db.doc(`tenants/${A}/salidaCrm/previo`).get()).data()).toMatchObject({ pudoLlegar: true, noLlego: false });
    // Y si ya no puede reenviarse, la reserva sola alcanza.
    await evento('otro', tel(2), muerto);
    await proteger(tel(2));
    await emitir('otro');
    const d = (await db.doc(`tenants/${A}/salidaCrm/otro`).get()).data()!;
    expect([d['estado'], d['pudoLlegar'], d['noLlego']]).toEqual(['excluido', true, undefined]);
  });
  it('una falla de DNS después de un 429 no crea una duda que no había', async () => {
    await sembrar(A, [], false);
    await evento('previo', tel(1));
    responder = () => ({ status: 429 });
    await emitir('previo').catch(() => {});
    await procesarEventoCrm({ ...deps(), resolverDns: async () => [], tenantId: A, eventId: 'previo', ahoraMs: reloj }).catch(() => {});
    expect((await db.doc(`tenants/${A}/salidaCrm/previo`).get()).data()).toMatchObject({ intentos: 2, noLlego: true });
  });
  it('con el interruptor apagado, `noLlego` no cambia la réplica: tras una baja con 429 y quitar la marca, se desdice igual', async () => {
    const salida = async (sinCampo: boolean) => {
      await borrar();
      await interruptor(false);
      reloj = AHORA; recibidos = [];
      await sembrar(A, [tel(1)]);
      await consentir('previo');
      responder = () => ({ status: 429 });
      await emitir('previo').catch(() => {});
      responder = normal;
      recibidos = []; // ese intento lleva un id al azar
      // `sinCampo`: el documento tal como lo dejaba la versión anterior.
      if (sinCampo) await db.doc(`tenants/${A}/salidaCrm/previo`).update({ noLlego: FieldValue.delete() });
      await db.doc(`tenants/${A}/salidaCrm/previo`).update({ estado: 'caducado', porReintentar: FieldValue.delete() });
      await pasada();
      return recibidos.map((x) => x.c);
    };
    const [antes, ahora] = [await salida(true), await salida(false)];
    expect(ahora).toEqual(antes);
    expect(ahora.map((c) => [c.event_type, c.contact.no_contactar])).toEqual([['lead.synced', false]]);
  });
});
