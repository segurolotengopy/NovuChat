/** CRM externo: la pasada de réplica contra el emulador, con hoja, CRM y DNS de mentira. Datos y teléfonos inventados. */
import { IP_PUBLICA } from './direccion-de-ejemplo.ts';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash, createHmac } from 'node:crypto';

process.env['FIRESTORE_EMULATOR_HOST'] = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = 'demo-novuchat-pruebas';
const { initializeApp, getApps } = await import('firebase-admin/app');
if (getApps().length === 0) initializeApp({ projectId: 'demo-novuchat-pruebas' });
const { DocumentReference, getFirestore, Timestamp } = await import('firebase-admin/firestore');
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
const { configDePlanilla, idSincronizado } = await import('../../../functions/src/modulos/crm-externo/planilla.ts');
const { cuerpoDelEvento, idDeEvento } = await import('../../../functions/src/modulos/crm-externo/contrato.ts');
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
const config = (() => { const c = configDePlanilla(MAPA, 'Leads_CRM'); if (!c.ok) throw new Error(c.motivo); return c.config; })();

interface Recibido { tenant: string; cuerpo: any; firma: string; ts: string; raw: string }
let recibidos: Recibido[];
/** 'corte' = no llegó; 'sin_respuesta' = llegó y la respuesta se perdió. */
let responder: (n: number, tenant: string, cuerpo: any) => number | 'corte' | 'sin_respuesta';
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
    const raw = init!.body as string;
    const status = responder(recibidos.length, tenant, JSON.parse(raw));
    if (status === 'corte') throw Object.assign(new Error('corte'), { name: 'TimeoutError' });
    recibidos.push({ tenant, cuerpo: JSON.parse(raw), raw, firma: h['X-NovuChat-Signature']!, ts: h['X-NovuChat-Timestamp']! });
    reloj += 100;
    if (status === 'sin_respuesta') throw Object.assign(new Error('corte'), { name: 'TimeoutError' });
    return new Response('{}', { status });
  }) as typeof fetch,
  resolverDns: async () => [IP_PUBLICA],
  secretoDe: (keyId: string) => (keyId.startsWith('clave-de-') ? `${SECRETO}-${keyId}` : null),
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

async function sembrar(t: string, opciones: { filas?: number; modulos?: string[]; estado?: string } = {}) {
  await db.doc(`tenants/${t}`).set({ estado: opciones.estado ?? 'activo', modulos: opciones.modulos ?? ['crm-externo'] });
  await db.doc(`tenants/${t}/crmExterno/destino`).set({ keyId: `clave-de-${t}`, activo: true });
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
  // Restos de otras suites que dejaron un comercio con el módulo encendido: la pasada los recorrería.
  for (const d of (await db.collection('tenants').where('modulos', 'array-contains', 'crm-externo').get()).docs) {
    await db.recursiveDelete(d.ref);
  }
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
    await sembrar(A, { modulos: [] });
    await sembrar(B, { estado: 'suspendido' });
    expect(await pasada()).toEqual([]);
    expect(recibidos).toHaveLength(0);
    expect(lectores).toHaveLength(0);
    expect(await estadoDe(A)).toBeUndefined();
    expect(await estadoDe(B)).toBeUndefined();
  });
  it('con el módulo y sin destino: nada', async () => {
    await sembrar(A);
    await db.doc(`tenants/${A}/crmExterno/destino`).delete();
    expect(await pasada()).toEqual([]);
    expect(lectores).toHaveLength(0);
    expect(await estadoDe(A)).toBeUndefined();
  });
});

describe('réplica', () => {
  it('envía cada fila una vez; la segunda pasada no envía ni escribe nada', async () => {
    await sembrar(A);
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
    await sembrar(A);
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
    await sembrar(A);
    await sembrar(B, { filas: 2 });
    await pasada();
    expect(recibidos.filter((x) => x.tenant === A)).toHaveLength(3);
    expect(recibidos.filter((x) => x.tenant === B)).toHaveLength(2);
    for (const x of recibidos) expect(x.cuerpo.contact.full_name).toContain(x.tenant);
  });

  it('un encabezado cambiado detiene solo a ese comercio y no lee sus datos; a la tercera pasada avisa', async () => {
    await sembrar(A);
    await sembrar(B);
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
    await sembrar(A);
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
    await sembrar(A);
    responder = (n) => (n === 2 ? 'corte' : 202);
    expect((await pasada())[0]).toMatchObject({ enviadas: 2, codigo: 'TimeoutError' });
    responder = () => 202;
    expect((await pasada())[0]).toMatchObject({ enviadas: 1, sinCambios: 2 });
    expect(new Set(recibidos.map((x) => x.cuerpo.event_id)).size).toBe(3);
    expect(recibidos).toHaveLength(3);
  });

  it('401 detiene el comercio; un 400 marca la fila y no la insiste hasta el día siguiente', async () => {
    await sembrar(A);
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
    await sembrar(A, { filas: 20 });
    responder = () => 400;
    expect((await pasada())[0]).toMatchObject({ rechazadas: 5, pendientes: 15, codigo: 'rechazos_http_400' });
  });

  it('teléfonos de prueba y conversaciones con marca de riesgo no salen', async () => {
    await sembrar(A);
    await db.doc(`tenants/${A}/crmExterno/destino`).update({ telefonosExcluidos: [tel(1)] });
    await db.doc(`tenants/${A}/conversaciones/wa_${tel(2)}`).set({ riesgoEn: Timestamp.now() });
    expect((await pasada())[0]).toMatchObject({ enviadas: 1, excluidas: 1, riesgo: 1 });
    expect(recibidos[0]!.cuerpo.contact.phone_e164).toBe(`+${tel(3)}`);
  });

  it('miniCRM apagado o sin hoja: no envía', async () => {
    await sembrar(A);
    await db.doc(`tenants/${A}/config/crm`).set({ activo: false });
    await pasada();
    expect(lectores).toHaveLength(0);
    await db.doc(`tenants/${A}/config/crm`).set({ activo: true, moneda: 'Bs' });
    await db.doc(`tenants/${A}/enlaces/minicrm`).delete();
    expect((await pasada())[0]).toMatchObject({ codigo: 'sin_hoja' });
    expect(recibidos).toHaveLength(0);
  });

  it('el fallo de un lector no toca al otro comercio', async () => {
    await sembrar(A);
    await sembrar(B);
    hojas.get(A)!.leer = async () => { throw new Error('boom'); };
    await pasada();
    expect(recibidos.filter((x) => x.tenant === B)).toHaveLength(3);
    expect(await estadoDe(A)).toMatchObject({ ultimoCodigo: 'error_interno' });
  });

  it('tope por pasada y tiempo: seis comercios caben bajo el máximo de la Function y lo que sobra queda pendiente', async () => {
    const seis = [A, B, 'replica-c', 'replica-d', 'replica-e', 'replica-f'];
    for (const t of seis) await sembrar(t, { filas: 200 });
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
    await sembrar(A, { filas: 0 });
    await db.doc(`tenants/${A}/salidaCrm/ev1`).set({ tipo: 'contact.seen', ocurridoEn: Timestamp.fromMillis(AHORA), telefono: tel(9), porReintentar: true });
    await db.doc(`tenants/${A}/salidaCrm/ev2`).set({ tipo: 'contact.seen', ocurridoEn: Timestamp.fromMillis(AHORA), telefono: tel(8), estado: 'enviado' });
    expect((await pasada())[0]).toMatchObject({ reintentados: 1 });
    expect(recibidos).toHaveLength(1);
    expect((await db.doc(`tenants/${A}/salidaCrm/ev1`).get()).data()).toMatchObject({ estado: 'enviado' });
  });
});

const marca = (r: Recibido) => r.cuerpo.contact.no_contactar;
const deLaFila = (n: number) => recibidos.filter((x) => x.cuerpo.contact.phone_e164 === `+${tel(n)}`);

describe('bajas y «no contactar»', () => {
  it('una baja anterior al encendido y una marca de consola salen en el primer envío', async () => {
    await sembrar(A);
    await db.doc(`tenants/${A}/bajas/wa_${tel(1)}`).set({ canal: 'whatsapp', desde: Timestamp.now() });
    await db.doc(`tenants/${A}/conversaciones/wa_${tel(2)}`).set({ noContactar: true });
    await pasada();
    expect(marca(deLaFila(1)[0]!)).toBe(true);
    expect(marca(deLaFila(2)[0]!)).toBe(true);
    expect(deLaFila(3)[0]!.cuerpo.contact).not.toHaveProperty('no_contactar');
  });
  it('una baja posterior reenvía la fila; si se quita la marca va `false` una sola vez', async () => {
    await sembrar(A);
    await pasada();
    await db.doc(`tenants/${A}/conversaciones/wa_${tel(1)}`).set({ noContactar: true });
    expect((await pasada())[0]).toMatchObject({ enviadas: 1, sinCambios: 2 });
    expect(marca(deLaFila(1)[1]!)).toBe(true);
    await db.doc(`tenants/${A}/conversaciones/wa_${tel(1)}`).set({ noContactar: false });
    expect((await pasada())[0]).toMatchObject({ enviadas: 1 });
    expect(marca(deLaFila(1)[2]!)).toBe(false);
    expect((await pasada())[0]).toMatchObject({ enviadas: 0, sinCambios: 3 });
    expect(recibidos).toHaveLength(5);
    expect(new Set(deLaFila(1).map((x) => x.cuerpo.event_id)).size).toBe(3);
  });
});

describe('una marca que el cliente no pidió', () => {
  const conv = (t: string, n: number) => db.doc(`tenants/${t}/conversaciones/wa_${tel(n)}`);
  const PASE = { noContactar: true, noContactarSinPedido: true };
  it('no sale, ni reenvía la fila cuando aparece; con una baja registrada sí', async () => {
    await sembrar(A);
    await pasada();
    await conv(A, 1).set(PASE);
    await conv(A, 2).set(PASE);
    await db.doc(`tenants/${A}/bajas/wa_${tel(2)}`).set({ canal: 'whatsapp' });
    expect((await pasada())[0]).toMatchObject({ enviadas: 1, sinCambios: 2 });
    expect(deLaFila(1)).toHaveLength(1);
    expect(deLaFila(1)[0]!.cuerpo.contact).not.toHaveProperty('no_contactar');
    expect(marca(deLaFila(2)[1]!)).toBe(true);
  });
  it('las que ya se enviaron como `true` reciben UN `false` cada una al separarlas, y nada más', async () => {
    await sembrar(A, { filas: 12 });
    for (let i = 1; i <= 10; i++) await conv(A, i).set({ noContactar: true });
    await pasada();
    expect((await pasada())[0]).toMatchObject({ enviadas: 0 });
    for (let i = 1; i <= 9; i++) await conv(A, i).set(PASE);
    expect((await pasada())[0]).toMatchObject({ enviadas: 9, sinCambios: 3 });
    for (let i = 1; i <= 9; i++) expect(deLaFila(i).map(marca)).toEqual([true, false]);
    for (let k = 0; k < 3; k++) expect((await pasada())[0]).toMatchObject({ enviadas: 0, sinCambios: 12 });
    expect(deLaFila(10).map(marca)).toEqual([true]);
    await conv(A, 1).set({ noContactar: true }); // después lo pide de verdad
    await pasada();
    expect(deLaFila(1).map(marca)).toEqual([true, false, true]);
  });
  it('apagada a mano: la pasada olvida la marca, y al encenderla otra vez sale `true`', async () => {
    await sembrar(A);
    await conv(A, 1).set({ ...PASE, noContactar: false });
    await pasada();
    expect((await conv(A, 1).get()).data()).toEqual({ noContactar: false });
    await conv(A, 1).update({ noContactar: true });
    await pasada();
    expect(deLaFila(1).map(marca)).toEqual([undefined, true]);
  });
  it('apagada a mano y vuelta a encender justo en medio: no se pisa; y un fallo en una no corta la pasada', async () => {
    await sembrar(A);
    for (const i of [1, 2]) await conv(A, i).set({ ...PASE, noContactar: false });
    const original = DocumentReference.prototype.update;
    const espia = vi.spyOn(DocumentReference.prototype, 'update').mockImplementation(async function (this: any, ...args: any[]) {
      // Entre la lectura y la escritura, el documento 1 cambia (vuelve a pasar a una persona).
      if (this.path === conv(A, 1).path) await conv(A, 1).set(PASE);
      return (original as any).apply(this, args);
    } as any);
    try { expect((await pasada())[0]).toMatchObject({ enviadas: 3 }); } finally { espia.mockRestore(); }
    expect((await conv(A, 1).get()).data()).toEqual(PASE);
    expect((await conv(A, 2).get()).data()).toEqual({ noContactar: false });
  });
});

describe('claves', () => {
  it('cada comercio firma con la clave de SU keyId, aunque su destino traiga restos de otro', async () => {
    await sembrar(A);
    await sembrar(B);
    await db.doc(`tenants/${A}/crmExterno/destino`).update({ alias: `clave-de-${B}` });
    await pasada();
    expect(recibidos).toHaveLength(6);
    for (const x of recibidos) {
      const clave = `${SECRETO}-clave-de-${x.tenant}`;
      expect(x.firma).toBe('sha256=' + createHmac('sha256', clave).update(`${x.ts}.${x.raw}`).digest('hex'));
    }
  });
});

describe('filas y eventos atascados', () => {
  const laPrimera = (c: any) => c.contact.phone_e164 === `+${tel(1)}`;

  it('un 500 fijo en una fila no frena a las demás y cuenta como falla en cada pasada', async () => {
    await sembrar(A);
    responder = (_n, _t, c) => (laPrimera(c) ? 500 : 202);
    const [r] = await pasada();
    expect(r).toMatchObject({ enviadas: 2, atascadas: 1, pendientes: 1 });
    await pasada();
    await pasada();
    expect(await estadoDe(A)).toMatchObject({ fallasSeguidas: 3, ultimoCodigo: 'filas_atascadas' });
  });
  it('cinco 5xx seguidos detienen al comercio; las nuevas no quedan detrás de las que ya fallaron', async () => {
    await sembrar(A, { filas: 8 });
    responder = (_n, _t, c) => (Number(c.contact.phone_e164.slice(-2)) <= 5 ? 503 : 202);
    expect((await pasada())[0]).toMatchObject({ enviadas: 0, pendientes: 8, codigo: 'seguidos_http_503' });
    expect(recibidos).toHaveLength(5);
    expect((await pasada())[0]).toMatchObject({ enviadas: 3 });
  });
  it('en la bandeja, un evento con 500 fijo no frena a los de atrás', async () => {
    await sembrar(A, { filas: 0 });
    const base = { tipo: 'contact.seen', ocurridoEn: Timestamp.fromMillis(AHORA), porReintentar: true };
    await db.doc(`tenants/${A}/salidaCrm/ev1`).set({ ...base, telefono: tel(1) });
    await db.doc(`tenants/${A}/salidaCrm/ev2`).set({ ...base, telefono: tel(2) });
    responder = (_n, _t, c) => (laPrimera(c) ? 500 : 202);
    expect((await pasada())[0]).toMatchObject({ reintentados: 1, atascadas: 1 });
    expect((await db.doc(`tenants/${A}/salidaCrm/ev2`).get()).data()).toMatchObject({ estado: 'enviado' });
  });
  it('toma un evento sin estado de más de cinco minutos, no uno recién creado', async () => {
    await sembrar(A, { filas: 0 });
    const evento = (hace: number, n: number) => ({
      tipo: 'consent.updated', noContactar: true, telefono: tel(n), ocurridoEn: Timestamp.fromMillis(AHORA - hace),
      vence: Timestamp.fromMillis(AHORA - hace + 7 * 86_400_000),
    });
    await db.doc(`tenants/${A}/salidaCrm/viejo`).set(evento(10 * 60_000, 1));
    await db.doc(`tenants/${A}/salidaCrm/nuevo`).set(evento(60_000, 2));
    expect((await pasada())[0]).toMatchObject({ reintentados: 1 });
    expect(recibidos).toHaveLength(1);
    expect((await db.doc(`tenants/${A}/salidaCrm/nuevo`).get()).data()!['estado']).toBeUndefined();
  });
});

describe('envío incierto, conteos y depuración', () => {
  it('A, B con la respuesta perdida y otra vez A: se reenvía A con otra revisión', async () => {
    await sembrar(A, { filas: 1 });
    await pasada();
    hojas.get(A)!.poner(4, 'estado', 'Ganado');
    responder = () => 'sin_respuesta';
    await pasada();
    hojas.get(A)!.poner(4, 'estado', '');
    responder = () => 202;
    expect((await pasada())[0]).toMatchObject({ enviadas: 1 });
    expect(recibidos).toHaveLength(3);
    expect(new Set(recibidos.map((x) => x.cuerpo.event_id)).size).toBe(3);
    expect(recibidos[2]!.cuerpo.row).toEqual(recibidos[0]!.cuerpo.row);
  });
  it('guarda los conteos, solo números', async () => {
    await sembrar(A);
    const hoja = hojas.get(A)!;
    await db.doc(`tenants/${A}/crmExterno/destino`).update({ telefonosExcluidos: [tel(1)] });
    await db.doc(`tenants/${A}/conversaciones/wa_${tel(2)}`).set({ riesgoEn: Timestamp.now() });
    hoja.agregar({ telefono: tel(4) });
    hoja.agregar({ id: 'LEAD-5', telefono: '12' });
    hoja.agregar({ id: 'LEAD-3', telefono: tel(3), nombre: 'Repetida' });
    await pasada();
    expect((await estadoDe(A))!['conteos']).toEqual({ sin_id: 1, sin_telefono: 1, excluidas: 1, riesgo: 1, repetidas: 1, tope_de_filas: 0 });
  });
  it('avisa al llegar al tope de filas', async () => {
    await sembrar(A, { filas: 0 });
    for (let i = 0; i < 5000; i++) hojas.get(A)!.filas.set(4 + i, { B: tel(i + 1) });
    capturado.length = 0;
    capturando = true;
    await pasada();
    capturando = false;
    expect((await estadoDe(A))!['conteos']).toMatchObject({ tope_de_filas: 1 });
    expect(capturado.join('')).toContain('tope_de_filas');
  });
  it('olvida la marca de la fila que ya no está; si vuelve, la tarjeta es la misma y el event_id otro', async () => {
    await sembrar(A, { filas: 2 });
    await pasada();
    const hoja = hojas.get(A)!;
    const segunda = hoja.filas.get(5)!;
    hoja.filas.delete(5);
    await pasada();
    expect(Object.keys(JSON.parse((await estadoDe(A))!['datos']))).toHaveLength(1);
    hoja.filas.set(5, segunda);
    expect((await pasada())[0]).toMatchObject({ enviadas: 1 });
    const [antes, despues] = deLaFila(2);
    expect(despues!.cuerpo.row.external_ref).toBe(antes!.cuerpo.row.external_ref);
    expect(despues!.cuerpo.event_id).not.toBe(antes!.cuerpo.event_id);
  });
  it('con una pasada con errores o un encabezado cambiado no olvida nada', async () => {
    await sembrar(A, { filas: 2 });
    await pasada();
    const hoja = hojas.get(A)!;
    hoja.filas.delete(5);
    hoja.poner(4, 'estado', 'Ganado');
    responder = () => 429;
    await pasada();
    hoja.filas.get(3)!['B'] = 'Otra columna';
    await pasada();
    expect(Object.keys(JSON.parse((await estadoDe(A))!['datos']))).toHaveLength(2);
  });
});

const orden = () => recibidos.map((x) => x.cuerpo.contact.phone_e164.slice(-1)).join('');
const conversacion = (t: string, n: number) => db.doc(`tenants/${t}/conversaciones/wa_${tel(n)}`);

describe('antes de decir `false`', () => {
  it('se relee la marca: si volvió durante la pasada, sale `true`', async () => {
    await sembrar(A, { filas: 2 });
    await conversacion(A, 1).set({ noContactar: true });
    await conversacion(A, 2).set({ noContactar: true });
    await pasada();
    await conversacion(A, 1).set({ noContactar: false });
    await conversacion(A, 2).set({ noContactar: false });
    recibidos = [];
    const d = deps();
    d.esperar = async (ms: number) => {
      reloj += ms;
      await db.doc(`tenants/${A}/bajas/wa_${tel(2)}`).set({ canal: 'whatsapp' });
    };
    await replicarTodos(d, reloj);
    expect(marca(deLaFila(1)[0]!)).toBe(false);
    expect(marca(deLaFila(2)[0]!)).toBe(true);
    expect((await pasada())[0]).toMatchObject({ enviadas: 0, sinCambios: 2 });
  });
});

describe('orden de las filas', () => {
  it('en la carga inicial, delante la fila con baja', async () => {
    await sembrar(A);
    await db.doc(`tenants/${A}/bajas/wa_${tel(3)}`).set({ canal: 'whatsapp' });
    await pasada();
    expect(orden()).toBe('312');
  });
  it('tras una espera agotada la fila va al final y cuenta como atascada', async () => {
    await sembrar(A);
    responder = (_n, _t, c) => (c.contact.phone_e164 === `+${tel(1)}` ? 'corte' : 202);
    expect((await pasada())[0]).toMatchObject({ enviadas: 0, atascadas: 1, codigo: 'TimeoutError' });
    expect((await pasada())[0]).toMatchObject({ enviadas: 2, atascadas: 1 });
    expect(orden()).toBe('23');
  });
});

describe('bandeja', () => {
  it('las bajas van primero aunque hayan fallado más veces', async () => {
    await sembrar(A, { filas: 0 });
    const base = { ocurridoEn: Timestamp.fromMillis(AHORA), porReintentar: true };
    await db.doc(`tenants/${A}/salidaCrm/a-visto`).set({ ...base, tipo: 'contact.seen', telefono: tel(1) });
    await db.doc(`tenants/${A}/salidaCrm/b-permiso`).set({ ...base, tipo: 'consent.updated', optInMarketing: true, telefono: tel(2) });
    await db.doc(`tenants/${A}/salidaCrm/c-baja`).set({ ...base, tipo: 'consent.updated', optInMarketing: false, telefono: tel(3), intentos: 2 });
    await pasada();
    expect(orden()[0]).toBe('3');
  });
});

describe('revisiones', () => {
  it('una rechazada que se reintenta a las 24 h va con otro event_id', async () => {
    await sembrar(A, { filas: 1 });
    responder = () => 400;
    await pasada();
    reloj += 86_400_001;
    responder = () => 202;
    await pasada();
    expect(recibidos).toHaveLength(2);
    expect(recibidos[1]!.cuerpo.event_id).not.toBe(recibidos[0]!.cuerpo.event_id);
  });
});

describe('«no contactar» puesto y quitado entre dos pasadas', () => {
  const evento = (extra: Record<string, unknown> = {}) => db.doc(`tenants/${A}/salidaCrm/nc`).set({
    tipo: 'consent.updated', noContactar: true, telefono: tel(1), ocurridoEn: Timestamp.fromMillis(AHORA), estado: 'enviado', ...extra,
  });
  it('el CRM termina recibiendo el `false`, una sola vez', async () => {
    await sembrar(A, { filas: 2 });
    await pasada();
    await evento();
    recibidos = [];
    expect((await pasada())[0]).toMatchObject({ enviadas: 1, sinCambios: 1 });
    expect(marca(recibidos[0]!)).toBe(false);
    expect((await db.doc(`tenants/${A}/salidaCrm/nc`).get()).data()).toMatchObject({ desdicho: true });
    expect((await pasada())[0]).toMatchObject({ enviadas: 0 });
  });
  it('un evento todavía pendiente no se da por desdicho: si entrega después, se vuelve a decir `false`', async () => {
    await sembrar(A, { filas: 1 });
    await pasada();
    await db.doc(`tenants/${A}/salidaCrm/nc`).set({
      tipo: 'consent.updated', noContactar: true, telefono: tel(1), ocurridoEn: Timestamp.fromMillis(AHORA), intentos: 1, pudoLlegar: true,
    });
    expect((await pasada())[0]).toMatchObject({ enviadas: 1 });
    await db.doc(`tenants/${A}/salidaCrm/nc`).update({ estado: 'enviado' });
    expect((await pasada())[0]).toMatchObject({ enviadas: 1 });
    expect(marca(recibidos[2]!)).toBe(false);
    expect((await pasada())[0]).toMatchObject({ enviadas: 0 });
  });
  it('un evento que nunca salió no provoca nada', async () => {
    await sembrar(A, { filas: 1 });
    await pasada();
    await evento({ estado: 'excluido' });
    expect((await pasada())[0]).toMatchObject({ enviadas: 0 });
  });
});

const bandejaDe = async (t: string) => (await db.collection(`tenants/${t}/salidaCrm`).get()).docs.map((x) => x.data());
const enRiesgo = (n: number) => conversacion(A, n).set({ riesgoEn: Timestamp.now() }, { merge: true });
const darDeBaja = (n: number) => db.doc(`tenants/${A}/bajas/wa_${tel(n)}`).set({ canal: 'whatsapp' });
/** Una pasada y, diez minutos después, otra: la segunda toma lo que la primera dejó en la bandeja. */
const dosPasadas = async () => { await pasada(); reloj += 10 * 60_000; await pasada(); };

describe('una baja que la fila no puede llevar', () => {
  it('sale UNA vez como un `consent.updated` común, con las mismas claves', async () => {
    await sembrar(A, { filas: 1 });
    await pasada();
    await conversacion(A, 1).set({ riesgoEn: Timestamp.now(), nombreContacto: 'Perfil De Prueba' });
    await darDeBaja(1);
    await dosPasadas();
    expect(recibidos.map((x) => x.cuerpo.event_type)).toEqual(['lead.synced', 'consent.updated']);
    const comun = JSON.parse(cuerpoDelEvento({
      tipo: 'consent.updated', ocurridoEnMs: AHORA, telefono: tel(1), nombre: 'Perfil De Prueba', noContactar: true,
    }, 'x'));
    const c = recibidos[1]!.cuerpo;
    expect(Object.keys(c)).toEqual(Object.keys(comun));
    expect(c.contact).toEqual(comun.contact);
    await dosPasadas();
    expect(recibidos).toHaveLength(2);
    // Vencido el evento, tampoco se repite.
    for (const d of (await db.collection(`tenants/${A}/salidaCrm`).get()).docs) await d.ref.delete();
    await dosPasadas();
    expect(recibidos).toHaveLength(2);
  });
  it.each([['enviado'], ['duplicado'], [undefined]])('con un evento de ese teléfono en %s no se crea otro', async (estado) => {
    await sembrar(A, { filas: 1 });
    await pasada();
    await db.doc(`tenants/${A}/salidaCrm/nc-ingesta`).set({
      tipo: 'consent.updated', noContactar: true, telefono: tel(1), ocurridoEn: Timestamp.fromMillis(AHORA), vence: Timestamp.fromMillis(AHORA + 7 * 86_400_000),
      ...(estado ? { estado } : {}),
    });
    await enRiesgo(1);
    await darDeBaja(1);
    await dosPasadas();
    expect(await bandejaDe(A)).toHaveLength(1);
    expect(recibidos).toHaveLength(estado ? 1 : 2); // el pendiente lo entrega la propia bandeja
  });
  it('0 envíos si la fila ya salió con `no_contactar: true`, y 0 si nunca se envió', async () => {
    await sembrar(A, { filas: 2 });
    hojas.get(A)!.poner(5, 'estado', 'Riesgo');
    await darDeBaja(1);
    await darDeBaja(2);
    await pasada();
    await enRiesgo(1);
    await dosPasadas();
    expect(recibidos).toHaveLength(1);
    expect(await bandejaDe(A)).toHaveLength(0);
  });
});

describe('la baja se vuelve a avisar cuando corresponde', () => {
  const consentimientos = () => recibidos.filter((x) => x.cuerpo.event_type === 'consent.updated').map((x) => x.cuerpo);
  const quitarBajaYRiesgo = async (n: number) => {
    await db.doc(`tenants/${A}/bajas/wa_${tel(n)}`).delete();
    await conversacion(A, n).set({ noContactar: false });
  };
  const ciclo = async () => { await enRiesgo(1); await darDeBaja(1); await dosPasadas(); };
  const otraFila = () => hojas.get(A)!.agregar({ id: 'LEAD-OTRO', telefono: tel(1), nombre: 'Persona', resumen: 'Inventado.' });

  it('entregada, desdicha y puesta de nuevo dentro de los 7 días', async () => {
    await sembrar(A, { filas: 1 });
    await pasada();
    await ciclo();
    await quitarBajaYRiesgo(1);
    await dosPasadas();
    expect(recibidos.at(-1)!.cuerpo.contact.no_contactar).toBe(false);
    await ciclo();
    expect(consentimientos()).toHaveLength(2);
  });
  it('con dos filas del teléfono, el ciclo se repite y el segundo aviso lleva otro id', async () => {
    await sembrar(A, { filas: 1 });
    otraFila();
    await pasada();
    await ciclo();
    await quitarBajaYRiesgo(1);
    await dosPasadas();
    await ciclo();
    const [uno, dos] = consentimientos();
    expect(dos!.event_id).not.toBe(uno!.event_id);
    expect(consentimientos()).toHaveLength(2);
  });
  it('la marca vieja de una fila borrada que vuelve no tapa el aviso', async () => {
    await sembrar(A, { filas: 1 });
    const n = otraFila();
    await darDeBaja(1);
    await pasada();
    const hoja = hojas.get(A)!;
    const borrada = hoja.filas.get(n)!;
    hoja.filas.delete(n);
    await quitarBajaYRiesgo(1);
    await pasada();
    hoja.filas.set(n, borrada);
    await ciclo();
    expect(consentimientos()).toHaveLength(1);
  });
  it('el id del aviso no se puede recalcular desde una revisión', async () => {
    await sembrar(A, { filas: 1 });
    await pasada();
    await ciclo();
    const id = consentimientos()[0]!.event_id;
    expect(id).toMatch(/^[0-9a-f]{64}$/);
    for (let r = 0; r <= 50; r++) expect(id).not.toBe(idDeEvento(A, 'consent.updated', tel(1), `nc:${r}`));
  });
  it('un evento sin estado que ya no se va a retomar no cuenta como pendiente', async () => {
    await sembrar(A, { filas: 1 });
    await pasada();
    const hace = AHORA - 3 * 86_400_000;
    await db.doc(`tenants/${A}/salidaCrm/viejo`).set({
      tipo: 'consent.updated', noContactar: true, telefono: tel(1), ocurridoEn: Timestamp.fromMillis(hace),
      vence: Timestamp.fromMillis(hace + 7 * 86_400_000),
    });
    await ciclo();
    expect(consentimientos()).toHaveLength(1);
  });
  it('si el proceso muere tras crear el evento, sin guardar la marca, no se duplica', async () => {
    await sembrar(A, { filas: 1 });
    await pasada();
    const antes = (await estadoDe(A))!['datos'];
    await enRiesgo(1);
    await darDeBaja(1);
    await pasada();
    const olvidar = () => db.doc(`tenants/${A}/crmExterno/replica`).set({ datos: antes }, { merge: true });
    await olvidar(); // pendiente
    await pasada();
    expect(await bandejaDe(A)).toHaveLength(1);
    reloj += 10 * 60_000;
    await pasada(); // entregado
    await olvidar();
    await dosPasadas();
    expect(consentimientos()).toHaveLength(1);
    expect(await bandejaDe(A)).toHaveLength(1);
  });
});

describe('el riesgo vale por teléfono', () => {
  const dos = async () => {
    await sembrar(A, { filas: 1 });
    hojas.get(A)!.agregar({ id: 'LEAD-OTRO', telefono: tel(1), nombre: 'Persona', resumen: 'Inventado.' });
  };
  it('una fila marcada en la hoja detiene todas las del teléfono', async () => {
    await dos();
    hojas.get(A)!.poner(5, 'estado', 'Riesgo');
    expect((await pasada())[0]).toMatchObject({ enviadas: 0, riesgo: 2 });
    expect(recibidos).toHaveLength(0);
  });
  it('y nunca sale un `false` por la otra fila', async () => {
    await dos();
    await conversacion(A, 1).set({ noContactar: true });
    await pasada();
    expect(recibidos).toHaveLength(2);
    hojas.get(A)!.poner(5, 'estado', 'Riesgo');
    await conversacion(A, 1).set({ noContactar: false });
    await dosPasadas();
    expect(recibidos).toHaveLength(2);
  });
});

describe('fila repetida', () => {
  it.each([['antes', 4, 1], ['después', 5, 0]])('vale solo la última, con la marcada %s', async (_n, fila, envios) => {
    await sembrar(A, { filas: 1 });
    hojas.get(A)!.agregar({ id: 'LEAD-1', telefono: tel(1), nombre: 'Persona', resumen: 'Inventado.' });
    hojas.get(A)!.poner(fila, 'estado', 'Riesgo');
    expect((await pasada())[0]).toMatchObject({ enviadas: envios, repetidas: 1 });
  });
});

describe('releer antes de enviar', () => {
  it.each([
    ['entra en riesgo', () => enRiesgo(2), 1],
    ['se da de baja', () => darDeBaja(2), 2],
  ])('si durante la pasada %s', async (_n, hacer, envios) => {
    await sembrar(A, { filas: 2 });
    const d = deps();
    d.esperar = async (ms: number) => { reloj += ms; await hacer(); };
    await replicarTodos(d, reloj);
    expect(recibidos).toHaveLength(envios);
    if (envios === 2) expect(marca(recibidos[1]!)).toBe(true);
  });
  it('la columna «No contactar» de otra fila del mismo teléfono impide el `false`', async () => {
    await sembrar(A, { filas: 1 });
    const c2 = { ...config, columnas: { ...config.columnas, noContactar: { letra: 'H', titulo: 'No contactar' } } };
    await db.doc(`tenants/${A}/crmExterno/planilla`).set(c2);
    const hoja = hojas.get(A)!;
    hoja.filas.get(3)!['H'] = 'No contactar';
    hoja.filas.get(4)!['H'] = 'Sí';
    await pasada();
    hoja.filas.get(4)!['H'] = '';
    hoja.agregar({ id: 'LEAD-OTRO', telefono: tel(1), H: 'Sí' });
    await pasada();
    expect(recibidos.map(marca)).not.toContain(false);
  });
  it('el `false` entra en la huella del `event_id`', async () => {
    await sembrar(A, { filas: 1 });
    await conversacion(A, 1).set({ noContactar: true });
    await pasada();
    await conversacion(A, 1).set({ noContactar: false });
    await pasada();
    const c = recibidos[1]!.cuerpo;
    const huella = createHash('sha256').update(JSON.stringify([c.contact, c.row, c.summary])).digest('hex');
    expect(c.event_id).toBe(idSincronizado(A, c.row.external_ref, 2, huella));
  });
  it('un intento que nunca salió no provoca un `false`', async () => {
    await sembrar(A, { filas: 1 });
    await pasada();
    await db.doc(`tenants/${A}/salidaCrm/nc`).set({
      tipo: 'consent.updated', noContactar: true, telefono: tel(1), ocurridoEn: Timestamp.fromMillis(AHORA),
      intentos: 2, ultimoCodigo: 'sin_secreto',
    });
    expect((await pasada())[0]).toMatchObject({ enviadas: 0 });
  });
});

describe('una baja que falla', () => {
  it('como fila, conserva su prioridad en las dos primeras fallas y después pasa atrás', async () => {
    await sembrar(A);
    await darDeBaja(3);
    const intentadas: string[] = [];
    responder = (_n, _t, c) => {
      intentadas.push(c.contact.phone_e164.slice(-1));
      return c.contact.phone_e164 === `+${tel(3)}` ? 'corte' : 202;
    };
    for (let i = 0; i < 4; i++) await pasada();
    expect(intentadas.join('')).toBe('333123');
  });
  it('en la bandeja, no deja sin salir a los demás eventos', async () => {
    await sembrar(A, { filas: 0 });
    const base = { ocurridoEn: Timestamp.fromMillis(AHORA), porReintentar: true };
    await db.doc(`tenants/${A}/salidaCrm/a-visto`).set({ ...base, tipo: 'contact.seen', telefono: tel(1) });
    await db.doc(`tenants/${A}/salidaCrm/c-baja`).set({ ...base, tipo: 'consent.updated', noContactar: true, telefono: tel(3) });
    responder = (_n, _t, c) => (c.contact.phone_e164 === `+${tel(3)}` ? 'corte' : 202);
    for (let i = 0; i < 4; i++) await pasada();
    expect((await db.doc(`tenants/${A}/salidaCrm/a-visto`).get()).data()).toMatchObject({ estado: 'enviado' });
  });
  it('el tope de 200 marcados no deja fuera a las bajas', async () => {
    await sembrar(A, { filas: 0 });
    const base = { ocurridoEn: Timestamp.fromMillis(AHORA), porReintentar: true };
    const lote = db.batch();
    for (let i = 0; i < 200; i++) lote.set(db.doc(`tenants/${A}/salidaCrm/a-${String(i).padStart(3, '0')}`), { ...base, tipo: 'contact.seen', telefono: tel(1) });
    lote.set(db.doc(`tenants/${A}/salidaCrm/z-baja`), { ...base, tipo: 'consent.updated', noContactar: true, telefono: tel(3) });
    await lote.commit();
    await pasada();
    expect(marca(recibidos[0]!)).toBe(true);
  });
});

describe('después de intentar un `false`', () => {
  const replica = () => db.doc(`tenants/${A}/crmExterno/replica`);
  const marcarYRiesgo = async () => { await conversacion(A, 1).set({ noContactar: true, riesgoEn: Timestamp.now() }); };
  const quitarTodo = async () => { await conversacion(A, 1).set({}); };
  const ultimoDicho = () => marca(deLaFila(1).filter((x) => marca(x) !== undefined).at(-1)!);
  const eventosDeBaja = async () => (await db.collection(`tenants/${A}/salidaCrm`).where('noContactar', '==', true).get()).docs;
  /** Una pasada que muere al enviar: queda solo lo que ya estaba guardado en ese instante. */
  const pasadaQueMuere = async (llega: boolean) => {
    const d = deps();
    let guardado: Record<string, unknown> | undefined;
    let murio = false;
    await replicarTodos({ ...d, fetch: (async (url: unknown, init?: RequestInit) => {
      if (!murio) { murio = true; guardado = (await replica().get()).data(); }
      if (llega) await d.fetch(url as string, init);
      throw Object.assign(new Error('corte'), { name: 'TimeoutError' });
    }) as typeof fetch }, reloj);
    await (guardado ? replica().set(guardado) : replica().delete());
    reloj += 10 * 60_000;
  };

  it('llegó y se perdió la respuesta: al volver la marca y el riesgo, sale `true`', async () => {
    await sembrar(A, { filas: 1 });
    await pasada();
    await marcarYRiesgo();
    await dosPasadas();
    expect(ultimoDicho()).toBe(true);
    await quitarTodo();
    responder = () => 'sin_respuesta';
    await pasada();
    expect(ultimoDicho()).toBe(false);
    responder = () => 202;
    await marcarYRiesgo();
    await dosPasadas();
    expect(ultimoDicho()).toBe(true);
  });

  it('un evento anterior que termina `duplicado` después no cuenta: sale `true`', async () => {
    await sembrar(A, { filas: 1 });
    await pasada();
    await marcarYRiesgo();
    await pasada();
    reloj += 10 * 60_000;
    responder = () => 'sin_respuesta';
    await pasada();
    await quitarTodo();
    responder = (_n, _t, c) => (c.event_type === 'consent.updated' ? 'corte' : 202);
    reloj += 10 * 60_000;
    await pasada();
    expect(ultimoDicho()).toBe(false);
    for (const x of await eventosDeBaja()) await x.ref.update({ estado: 'duplicado' });
    responder = () => 202;
    await marcarYRiesgo();
    await dosPasadas();
    expect(ultimoDicho()).toBe(true);
  });

  it('muerte antes de enviar el `false`: si la marca vuelve con riesgo, se dice `true`', async () => {
    await sembrar(A, { filas: 1 });
    await conversacion(A, 1).set({ noContactar: true });
    await pasada();
    await quitarTodo();
    await pasadaQueMuere(false);
    await marcarYRiesgo();
    await dosPasadas();
    expect(recibidos).toHaveLength(2);
    expect(ultimoDicho()).toBe(true);
  });

  it('muerte antes de enviar el `false`: si la marca sigue quitada, el `false` sale igual', async () => {
    await sembrar(A, { filas: 1 });
    await conversacion(A, 1).set({ noContactar: true });
    await pasada();
    await quitarTodo();
    await pasadaQueMuere(false);
    await pasada();
    expect(ultimoDicho()).toBe(false);
  });

  it('el `false` llegó sin que ninguna marca se guardara: con baja y riesgo se dice `true`', async () => {
    await sembrar(A, { filas: 1 });
    await conversacion(A, 1).set({ riesgoEn: Timestamp.now() });
    await db.doc(`tenants/${A}/salidaCrm/nc`).set({
      tipo: 'consent.updated', noContactar: true, telefono: tel(1), ocurridoEn: Timestamp.fromMillis(AHORA), estado: 'enviado',
    });
    await pasada();
    await quitarTodo();
    await pasadaQueMuere(true);
    expect(ultimoDicho()).toBe(false);
    await marcarYRiesgo();
    await dosPasadas();
    expect(ultimoDicho()).toBe(true);
  });

  it('un `true` que el CRM descarta por repetido no prueba nada: sale otro', async () => {
    await sembrar(A, { filas: 1 });
    const marcarSola = () => conversacion(A, 1).set({ noContactar: true });
    await marcarSola();
    await pasada();
    await quitarTodo();
    await pasadaQueMuere(true); // `false`
    await marcarSola();
    await pasadaQueMuere(true); // `true` que no quedó anotado
    await quitarTodo();
    await pasadaQueMuere(true); // otro `false`
    await marcarSola();
    const repetido = recibidos[2]!.cuerpo.event_id as string;
    const d = deps();
    await replicarTodos({ ...d, fetch: (async (url: unknown, init?: RequestInit) => {
      await d.fetch(url as string, init);
      return new Response('{"status":"duplicate_ignored"}', { status: 200 });
    }) as typeof fetch }, reloj);
    expect(recibidos.at(-1)!.cuerpo.event_id).toBe(repetido);
    await pasada();
    expect(recibidos.at(-1)!.cuerpo.event_id).not.toBe(repetido);
    expect(ultimoDicho()).toBe(true);
  });

  it('un evento de baja que aún no llegó no deja la fila como sabida: si se abandona, sale otro', async () => {
    await sembrar(A, { filas: 1 });
    await pasada();
    await marcarYRiesgo();
    await pasada();
    reloj += 27 * 3_600_000;
    await dosPasadas();
    expect(ultimoDicho()).toBe(true);
  });

  it('un evento de más de 26 h que aún se reintenta no se duplica', async () => {
    await sembrar(A, { filas: 1 });
    await pasada();
    await marcarYRiesgo();
    await db.doc(`tenants/${A}/salidaCrm/viejo`).set({
      tipo: 'consent.updated', noContactar: true, telefono: tel(1), porReintentar: true,
      ocurridoEn: Timestamp.fromMillis(AHORA - 30 * 3_600_000),
    });
    responder = () => 'corte';
    await dosPasadas();
    expect((await eventosDeBaja()).map((x) => x.id)).toEqual(['viejo']);
  });
});
