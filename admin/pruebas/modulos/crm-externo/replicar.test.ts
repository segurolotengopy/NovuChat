/** CRM externo: la pasada de réplica contra el emulador, con hoja, CRM y DNS de mentira. Datos y teléfonos inventados. */
import { IP_PUBLICA } from './direccion-de-ejemplo.ts';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

process.env['FIRESTORE_EMULATOR_HOST'] = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = 'demo-novuchat-pruebas';
const { initializeApp, getApps } = await import('firebase-admin/app');
if (getApps().length === 0) initializeApp({ projectId: 'demo-novuchat-pruebas' });
const { getFirestore, Timestamp } = await import('firebase-admin/firestore');
const capturado: string[] = [];
let capturando = false;
for (const nivel of ['debug', 'info', 'log', 'warn', 'error'] as const) {
  const previo = console[nivel].bind(console);
  console[nivel] = ((...args: unknown[]) => {
    if (capturando) { capturado.push(args.map((a) => String(a)).join(' ')); return; }
    previo(...args);
  }) as typeof console.info;
}
const { TOPE_POR_PASADA, replicarTodos } = await import('../../../functions/src/modulos/crm-externo/replicar.ts');
const { configDePlanilla } = await import('../../../functions/src/modulos/crm-externo/planilla.ts');
const { HojaDeMentira } = await import('./hoja-de-mentira.ts');
const db = getFirestore();

const A = 'replica-a';
const B = 'replica-b';
const AHORA = Date.UTC(2026, 11, 26, 15);
const SECRETO = 'clave-inventada-de-prueba-01';
const tel = (n: number) => `591000${String(n).padStart(5, '0')}`;

const MAPA = {
  filaEncabezados: 3,
  columnas: {
    id: { letra: 'A', titulo: 'ID' }, telefono: { letra: 'B', titulo: 'Teléfono' }, nombre: { letra: 'C', titulo: 'Nombre' },
    resumen: { letra: 'D', titulo: 'Resumen' },
  },
  equipo: { valor: { letra: 'E', titulo: 'Valor' }, responsable: null, estado: { letra: 'F', titulo: 'Estado' }, proximaAccion: null, diagnostico: { letra: 'G', titulo: 'Diagnóstico' } },
};
const config = (() => { const c = configDePlanilla(MAPA); if (!c.ok) throw new Error(c.motivo); return c.config; })();

interface Recibido { tenant: string; cuerpo: any }
let recibidos: Recibido[];
let responder: (n: number, tenant: string) => number | 'corte';
let reloj: number;
let hojas: Map<string, InstanceType<typeof HojaDeMentira>>;
let lectores: string[];

const deps = () => ({
  db,
  ahora: () => reloj,
  esperar: async (ms: number) => { reloj += ms; },
  fetch: (async (_url: unknown, init?: RequestInit) => {
    const h = init!.headers as Record<string, string>;
    const tenant = h['X-NovuChat-Key-Id']!.replace('clave-de-', '');
    const status = responder(recibidos.length, tenant);
    if (status === 'corte') throw Object.assign(new Error('corte'), { name: 'TimeoutError' });
    recibidos.push({ tenant, cuerpo: JSON.parse(init!.body as string) });
    reloj += 100;
    return new Response('{}', { status });
  }) as typeof fetch,
  resolverDns: async () => [IP_PUBLICA],
  secretoDe: (alias: string) => (alias === 'crm01' || alias === 'crm02' ? SECRETO : null),
  lectorDe: (t: string) => { lectores.push(t); return hojas.get(t)!.leer; },
  archivoDeEnlace: (e: unknown) => (typeof e === 'string' ? 'archivo-inventado' : null),
});
const pasada = () => replicarTodos(deps(), reloj);

async function borrar() {
  for (const t of [A, B]) {
    await db.recursiveDelete(db.doc(`tenants/${t}`));
    await db.doc(`crmClaves/clave-de-${t}`).delete();
  }
  await db.doc('plataforma/crmExterno').delete();
}

async function sembrar(t: string, alias: string, opciones: { filas?: number; modulos?: string[]; estado?: string } = {}) {
  await db.doc(`tenants/${t}`).set({ estado: opciones.estado ?? 'activo', modulos: opciones.modulos ?? ['crm-externo'] });
  await db.doc(`tenants/${t}/crmExterno/destino`).set({ keyId: `clave-de-${t}`, alias, activo: true });
  await db.doc(`tenants/${t}/crmExterno/planilla`).set(config);
  await db.doc(`tenants/${t}/enlaces/minicrm`).set({ enlaceHoja: 'enlace-inventado' });
  await db.doc(`crmClaves/clave-de-${t}`).set({ tenantId: t });
  const hoja = new HojaDeMentira(config);
  for (let i = 1; i <= (opciones.filas ?? 3); i++) {
    hoja.agregar({ id: `LEAD-${i}`, telefono: tel(i), nombre: `Persona ${t} ${i}`, resumen: 'Inventado.', G: 'SECRETO-DIAGNOSTICO' });
  }
  hojas.set(t, hoja);
}

beforeEach(async () => {
  await borrar();
  recibidos = [];
  lectores = [];
  hojas = new Map();
  responder = () => 202;
  reloj = AHORA;
  await db.doc('plataforma/crmExterno').set({ urlBase: 'https://crm.ejemplo.test' });
});
afterAll(borrar);

const estadoDe = async (t: string) => (await db.doc(`tenants/${t}/crmExterno/replica`).get()).data();

describe('apagado', () => {
  it('sin el módulo: ni lee la hoja, ni envía, ni escribe', async () => {
    await sembrar(A, 'crm01', { modulos: [] });
    await sembrar(B, 'crm02', { estado: 'suspendido' });
    expect(await pasada()).toEqual([]);
    expect(recibidos).toHaveLength(0);
    expect(lectores).toHaveLength(0);
    expect(await estadoDe(A)).toBeUndefined();
    expect(await estadoDe(B)).toBeUndefined();
  });
  it('con el módulo y sin destino: nada', async () => {
    await sembrar(A, 'crm01');
    await db.doc(`tenants/${A}/crmExterno/destino`).delete();
    expect(await pasada()).toEqual([]);
    expect(lectores).toHaveLength(0);
    expect(await estadoDe(A)).toBeUndefined();
  });
});

describe('réplica', () => {
  it('envía cada fila una vez; la segunda pasada no envía ni escribe nada', async () => {
    await sembrar(A, 'crm01');
    const [r] = await pasada();
    expect(r).toMatchObject({ enviadas: 3, sinCambios: 0, pendientes: 0 });
    const escrito = (await db.doc(`tenants/${A}/crmExterno/replica`).get()).updateTime!.toMillis();
    const [s] = await pasada();
    expect(s).toMatchObject({ enviadas: 0, sinCambios: 3 });
    expect(recibidos).toHaveLength(3);
    expect((await db.doc(`tenants/${A}/crmExterno/replica`).get()).updateTime!.toMillis()).toBe(escrito);
    expect(recibidos[0]!.cuerpo.event_type).toBe('lead.synced');
    expect(JSON.stringify(recibidos)).not.toContain('SECRETO-DIAGNOSTICO');
    expect(hojas.get(A)!.pidio('G')).toBe(false);
  });

  it('solo reenvía la fila cambiada, con otro event_id; A-B-A no repite identificador', async () => {
    await sembrar(A, 'crm01');
    await pasada();
    const n = 4; // primera fila de datos
    hojas.get(A)!.poner(n, 'estado', 'Ganado');
    await pasada();
    hojas.get(A)!.poner(n, 'estado', '');
    await pasada();
    expect(recibidos).toHaveLength(5);
    const deLaFila = recibidos.filter((x) => x.cuerpo.row.external_ref === recibidos[0]!.cuerpo.row.external_ref);
    expect(new Set(deLaFila.map((x) => x.cuerpo.event_id)).size).toBe(3);
  });

  it('dos comercios no se cruzan', async () => {
    await sembrar(A, 'crm01');
    await sembrar(B, 'crm02', { filas: 2 });
    await pasada();
    expect(recibidos.filter((x) => x.tenant === A)).toHaveLength(3);
    expect(recibidos.filter((x) => x.tenant === B)).toHaveLength(2);
    for (const x of recibidos) expect(x.cuerpo.contact.full_name).toContain(x.tenant);
  });

  it('un encabezado cambiado detiene solo a ese comercio y no lee sus datos; a la tercera pasada avisa', async () => {
    await sembrar(A, 'crm01');
    await sembrar(B, 'crm02');
    hojas.get(A)!.filas.get(3)!['B'] = 'Otra columna';
    capturado.length = 0;
    capturando = true;
    for (let i = 0; i < 3; i++) await pasada();
    capturando = false;
    expect(recibidos.every((x) => x.tenant === B)).toBe(true);
    expect(recibidos).toHaveLength(3);
    expect(hojas.get(A)!.pedidos.every((p) => p.endsWith('3'))).toBe(true);
    expect(await estadoDe(A)).toMatchObject({ fallasSeguidas: 3, ultimoCodigo: 'encabezado_cambiado' });
    expect(capturado.join('')).toContain('replica_fallando');
    for (const dato of ['Persona', tel(1), 'Inventado.', 'crm.ejemplo.test', SECRETO]) expect(capturado.join('')).not.toContain(dato);
  });

  it('429: se detiene ese comercio sin marcar la fila, y la retoma después', async () => {
    await sembrar(A, 'crm01');
    responder = (n) => (n === 1 ? 429 : 202);
    const [r] = await pasada();
    expect(r).toMatchObject({ enviadas: 1, pendientes: 2, codigo: 'http_429' });
    expect(recibidos).toHaveLength(2);
    responder = () => 202;
    const [s] = await pasada();
    expect(s).toMatchObject({ enviadas: 2, sinCambios: 1 });
    expect(recibidos[2]!.cuerpo.event_id).toBe(recibidos[1]!.cuerpo.event_id);
  });

  it('corte a mitad: lo ya enviado no se repite', async () => {
    await sembrar(A, 'crm01');
    responder = (n) => (n === 2 ? 'corte' : 202);
    expect((await pasada())[0]).toMatchObject({ enviadas: 2, codigo: 'TimeoutError' });
    responder = () => 202;
    expect((await pasada())[0]).toMatchObject({ enviadas: 1, sinCambios: 2 });
    expect(new Set(recibidos.map((x) => x.cuerpo.event_id)).size).toBe(3);
    expect(recibidos).toHaveLength(3);
  });

  it('401 detiene el comercio; un 400 marca la fila y no la insiste hasta el día siguiente', async () => {
    await sembrar(A, 'crm01');
    responder = () => 401;
    expect((await pasada())[0]).toMatchObject({ enviadas: 0, pendientes: 3, codigo: 'http_401' });
    expect(recibidos).toHaveLength(1);
    responder = (n) => (n === 1 ? 400 : 202);
    expect((await pasada())[0]).toMatchObject({ enviadas: 2, rechazadas: 1 });
    const antes = recibidos.length;
    expect((await pasada())[0]).toMatchObject({ enviadas: 0, rechazadas: 1 });
    expect(recibidos).toHaveLength(antes);
    reloj += 86_400_001;
    responder = () => 202;
    expect((await pasada())[0]).toMatchObject({ enviadas: 1 });
  });

  it('un CRM que rechaza todo se corta a los cinco seguidos', async () => {
    await sembrar(A, 'crm01', { filas: 20 });
    responder = () => 400;
    expect((await pasada())[0]).toMatchObject({ rechazadas: 5, pendientes: 15, codigo: 'rechazos_http_400' });
  });

  it('teléfonos de prueba y conversaciones con marca de riesgo no salen', async () => {
    await sembrar(A, 'crm01');
    await db.doc(`tenants/${A}/crmExterno/destino`).update({ telefonosExcluidos: [tel(1)] });
    await db.doc(`tenants/${A}/conversaciones/wa_${tel(2)}`).set({ riesgoEn: Timestamp.now() });
    await db.doc(`tenants/${A}/conversaciones/wa_${tel(3)}`).set({ noContactar: true });
    expect((await pasada())[0]).toMatchObject({ enviadas: 1, omitidas: 2 });
    expect(recibidos[0]!.cuerpo.contact.phone_e164).toBe(`+${tel(3)}`);
  });

  it('miniCRM apagado o sin hoja: no envía', async () => {
    await sembrar(A, 'crm01');
    await db.doc(`tenants/${A}/config/crm`).set({ activo: false });
    await pasada();
    expect(lectores).toHaveLength(0);
    await db.doc(`tenants/${A}/config/crm`).set({ activo: true, moneda: 'Bs' });
    await db.doc(`tenants/${A}/enlaces/minicrm`).delete();
    expect((await pasada())[0]).toMatchObject({ codigo: 'sin_hoja' });
    expect(recibidos).toHaveLength(0);
  });

  it('el fallo de un lector no toca al otro comercio', async () => {
    await sembrar(A, 'crm01');
    await sembrar(B, 'crm02');
    hojas.get(A)!.leer = async () => { throw new Error('boom'); };
    await pasada();
    expect(recibidos.filter((x) => x.tenant === B)).toHaveLength(3);
    expect(await estadoDe(A)).toMatchObject({ ultimoCodigo: 'error_interno' });
  });

  it('tope por pasada y tiempo: seis comercios caben bajo el máximo de la Function y lo que sobra queda pendiente', async () => {
    const seis = [A, B, 'replica-c', 'replica-d', 'replica-e', 'replica-f'];
    for (const t of seis) await sembrar(t, 'crm01', { filas: 200 });
    const lento = deps();
    const original = lento.fetch;
    lento.fetch = (async (u: unknown, i?: RequestInit) => { reloj += 1_000; return original(u as string, i); }) as typeof fetch;
    const inicio = reloj;
    const r = await replicarTodos(lento, inicio);
    expect(reloj - inicio).toBeLessThanOrEqual(300_000);
    expect(r).toHaveLength(6);
    for (const x of r) {
      expect(x.enviadas).toBeGreaterThan(20);
      expect(x.enviadas).toBeLessThanOrEqual(TOPE_POR_PASADA);
      expect(x.enviadas + x.pendientes).toBe(200);
    }
    for (const t of seis.slice(2)) { await db.recursiveDelete(db.doc(`tenants/${t}`)); await db.doc(`crmClaves/clave-de-${t}`).delete(); }
  }, 120_000);

  it('reintenta la bandeja marcada `porReintentar`', async () => {
    await sembrar(A, 'crm01', { filas: 0 });
    await db.doc(`tenants/${A}/salidaCrm/ev1`).set({ tipo: 'contact.seen', ocurridoEn: Timestamp.fromMillis(AHORA), telefono: tel(9), porReintentar: true });
    await db.doc(`tenants/${A}/salidaCrm/ev2`).set({ tipo: 'contact.seen', ocurridoEn: Timestamp.fromMillis(AHORA), telefono: tel(8), estado: 'enviado' });
    expect((await pasada())[0]).toMatchObject({ reintentados: 1 });
    expect(recibidos).toHaveLength(1);
    expect((await db.doc(`tenants/${A}/salidaCrm/ev1`).get()).data()).toMatchObject({ estado: 'enviado' });
  });
});
