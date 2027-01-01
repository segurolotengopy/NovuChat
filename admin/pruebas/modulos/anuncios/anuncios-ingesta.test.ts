/**
 * MÓDULO ANUNCIOS EN LA INGESTA: la `ingesta` REAL contra el emulador. Con el módulo encendido queda un documento por
 * clic; con el módulo apagado, nada, y lo demás que se escribe es igual. Números y valores de prueba: ninguno real.
 */
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const PROYECTO = 'demo-novuchat-pruebas';
process.env['FIRESTORE_EMULATOR_HOST'] = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = PROYECTO;
const TOKENES = { a: 'valor-de-prueba-anun-a', b: 'valor-de-prueba-anun-b' };
process.env['INGESTA_CLIENTE03'] = TOKENES.a;
process.env['INGESTA_CLIENTE04'] = TOKENES.b;

const { ingesta } = await import('../../../functions/src/index.ts');
const { DocumentReference, getFirestore, Timestamp } = await import('firebase-admin/firestore');
type Referencia = FirebaseFirestore.DocumentReference;
const db = getFirestore();

interface Comercio { id: string; numero: string; alias: string; token: string; modulos: string[] }
const CON: Comercio = { id: 'anun-ing-a', numero: '1000000981', alias: 'cliente03', token: TOKENES.a, modulos: ['anuncios'] };
const SIN: Comercio = { id: 'anun-ing-b', numero: '1000000982', alias: 'cliente04', token: TOKENES.b, modulos: [] };
type Datos = Record<string, unknown>;

async function llamar(c: Comercio, cuerpo: Datos): Promise<{ codigo: number; cuerpo: Datos }> {
  const cab: Record<string, string> = { 'x-novuchat-numero': c.numero, authorization: `Bearer ${c.token}`, 'content-type': 'application/json' };
  const leer = (n: string) => cab[n.toLowerCase()];
  const peticion = { method: 'POST', body: cuerpo, rawBody: Buffer.from(JSON.stringify(cuerpo)), headers: cab, get: leer, header: leer };
  const r = { codigo: 0, cuerpo: {} as Datos };
  const res = {
    status(n: number) { r.codigo = n; return res; }, send(b: unknown) { r.cuerpo = { texto: b }; return res; },
    json(b: unknown) { r.cuerpo = b as Datos; return res; },
    setHeader() { return res; }, getHeader() { return undefined; }, set() { return res; }, on() { return res; }, end() { return res; },
  };
  await (ingesta as unknown as (q: unknown, s: unknown) => Promise<void>)(peticion, res);
  return r;
}

const TEL = '59100000081';
const AD = '120000000000001';
const TEXTO = 'texto reservado del cliente';
const entrante = (c: Comercio, extra: Datos = {}) => llamar(c, {
  telefono: TEL, direccion: 'entrante', tipo: 'text', texto: TEXTO, nombreContacto: 'Persona de Prueba',
  origen: 'anuncio', adId: AD, idMeta: 'wamid.ANUN-01', ...extra,
});
const clics = async (c: Comercio) => (await db.collection(`tenants/${c.id}/clicsDeAnuncio`).get()).docs;

/** Todo lo escrito bajo el comercio, sin las horas, los id al azar ni lo que distingue a un comercio del otro. */
async function arbol(c: Comercio): Promise<string[]> {
  const filas: string[] = [];
  const normal = (v: unknown): unknown => v instanceof Timestamp ? '<hora>'
    : typeof v === 'string' ? (/^\d{4}-\d\d-\d\dT/.test(v) ? '<hora>' : v.replaceAll(c.id, '<comercio>').replaceAll(c.numero, '<numero>'))
      : Array.isArray(v) ? v.map(normal)
        : v !== null && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, normal(x)]))
          : v;
  const bajar = async (ref: Referencia, camino: string) => {
    for (const col of await ref.listCollections()) {
      for (const d of await col.listDocuments()) {
        const s = await d.get();
        const azar = ['mensajes', 'bitacora', 'auditoria'].includes(col.id);
        const aqui = `${camino}/${col.id}/${azar ? '*' : d.id}`;
        if (s.exists) filas.push(`${aqui} ${JSON.stringify(normal(s.data()))}`);
        await bajar(d, aqui);
      }
    }
  };
  await bajar(db.doc(`tenants/${c.id}`), '');
  return filas.sort();
}

const sembrarFicha = async (c: Comercio, estado = 'activo') => {
  await db.doc(`tenants/${c.id}`).set({ nombre: 'Comercio de prueba', estado, plan: 'pro', modulos: c.modulos });
  await db.doc(`tenants/${c.id}/cuenta/estado`).set({ plan: 'pro', estadoPago: 'al_dia' });
};
beforeAll(async () => {
  for (const c of [CON, SIN]) {
    await db.doc(`rutasWhatsApp/${c.numero}`).set({ tenantId: c.id, flujo: 'agendamiento', aliasSecreto: c.alias, estado: 'activo' });
  }
}, 120_000);
afterAll(async () => {
  for (const c of [CON, SIN]) { await db.recursiveDelete(db.doc(`tenants/${c.id}`)); await db.doc(`rutasWhatsApp/${c.numero}`).delete(); }
});
beforeEach(async () => { for (const c of [CON, SIN]) { await db.recursiveDelete(db.doc(`tenants/${c.id}`)); await sembrarFicha(c); } });

describe('con el módulo encendido', () => {
  it('un entrante desde un anuncio deja un clic, sin texto ni nombre, y vence a los 15 días', async () => {
    expect((await entrante(CON, { campanaId: 'camp-1', campanaPor: 'adId' })).codigo).toBe(200);
    const docs = await clics(CON);
    expect(docs.map((d) => d.id)).toEqual([createHash('sha256').update('wamid.ANUN-01').digest('hex')]);
    const d = docs[0]!.data();
    expect(d).toMatchObject({ conversacionId: `wa_${TEL}`, adId: AD, campanaId: 'camp-1' });
    expect(Object.keys(d).sort()).toEqual(['adId', 'campanaId', 'conversacionId', 'hora', 'vence']);
    expect((d['vence'] as InstanceType<typeof Timestamp>).toMillis() - (d['hora'] as InstanceType<typeof Timestamp>).toMillis()).toBe(15 * 86_400_000);
    expect(JSON.stringify(d)).not.toContain(TEXTO);
    expect(JSON.stringify(d)).not.toContain('Persona');
    expect(JSON.stringify(d)).not.toContain('wamid');
  });
  it('un idMeta repetido deja un solo registro y no corre la hora', async () => {
    await entrante(CON);
    const primera = (await clics(CON))[0]!.data();
    await entrante(CON);
    const docs = await clics(CON);
    expect(docs).toHaveLength(1);
    expect(docs[0]!.data()).toEqual(primera);
  });
  it('dos clics distintos en la misma conversación quedan los dos (la ventana no reemplaza el historial)', async () => {
    await entrante(CON);
    await entrante(CON, { idMeta: 'wamid.ANUN-02', adId: '120000000000002' });
    expect((await clics(CON)).map((d) => d.get('adId')).sort()).toEqual([AD, '120000000000002']);
  });
  it('NIEGA: saliente, adId inválido, sin adId o sin idMeta no guardan', async () => {
    await entrante(CON, { adId: undefined, idMeta: 'wamid.ANUN-03' });
    await entrante(CON, { direccion: 'saliente' });
    await entrante(CON, { adId: 'no-es-un-id', idMeta: 'wamid.ANUN-04' });
    await entrante(CON, { idMeta: undefined });
    expect(await clics(CON)).toEqual([]);
  });
  it('NIEGA: un contacto bloqueado no guarda', async () => {
    await db.doc(`tenants/${CON.id}/conversaciones/wa_${TEL}`).set({ telefono: TEL, bloqueada: true });
    const r = await entrante(CON);
    expect(r.cuerpo['bloqueadoPorContacto']).toBe(true);
    expect(await clics(CON)).toEqual([]);
  });
  it('NIEGA: con protección de la conversación no guarda', async () => {
    await db.doc(`tenants/${CON.id}/conversaciones/wa_${TEL}`).set({ telefono: TEL, riesgoEn: Timestamp.now() });
    expect((await entrante(CON)).codigo).toBe(200);
    expect(await clics(CON)).toEqual([]);
  });
  it('NIEGA: el mismo mensaje que enciende la protección no guarda, y los siguientes tampoco', async () => {
    expect((await entrante(CON, { evento: 'no_contactar', riesgo: true })).codigo).toBe(200);
    expect((await db.doc(`tenants/${CON.id}/conversaciones/wa_${TEL}`).get()).get('riesgoEn')).toBeInstanceOf(Timestamp);
    expect((await entrante(CON, { idMeta: 'wamid.ANUN-02' })).codigo).toBe(200);
    expect(await clics(CON)).toEqual([]);
  });
  it.each(['suspendido', 'baja'])('NIEGA: un comercio en estado «%s» no guarda', async (estado) => {
    await sembrarFicha(CON, estado);
    expect((await entrante(CON)).codigo).toBe(409);
    expect(await clics(CON)).toEqual([]);
  });
  it('una respuesta de campaña con adId no rompe la transacción', async () => {
    const r = await entrante(CON, { evento: 'campana_respuesta', campanaEnvioId: 'camp-prueba', respuestaCampana: 'no', respuestaPor: 'payload' });
    expect(r.codigo).toBe(200);
    expect(await clics(CON)).toHaveLength(1);
  });
});

describe('NIEGA: un fallo al guardar el clic no toca el mensaje', () => {
  it('el mensaje queda una vez, el conteo es el mismo y la respuesta es la normal', async () => {
    const crear = DocumentReference.prototype.create;
    let fallos = 0;
    const espia = vi.spyOn(DocumentReference.prototype, 'create').mockImplementation(function (this: Referencia, datos) {
      if (!this.path.includes('/clicsDeAnuncio/')) return crear.call(this, datos);
      fallos += 1;
      return Promise.reject(Object.assign(new Error('falla sembrada'), { code: 14 }));
    });
    try {
      const con = await entrante(CON);
      const sin = await entrante(SIN);
      expect(fallos).toBe(1);
      expect(con.codigo).toBe(200);
      const sinHoras = (v: unknown) => JSON.stringify(v).replace(/\d{4}-\d\d-\d\dT[0-9:.]+Z/g, '<hora>');
      expect(sinHoras(con.cuerpo)).toBe(sinHoras(sin.cuerpo));
      expect(await clics(CON)).toEqual([]);
      // Mensajes, contadores y todo lo demás: igual que en el comercio sin el módulo.
      expect(await arbol(CON)).toEqual(await arbol(SIN));
      expect((await db.collection(`tenants/${CON.id}/conversaciones/wa_${TEL}/mensajes`).get()).size).toBe(1);
    } finally { espia.mockRestore(); }
  });
});

describe('NIEGA: con el módulo apagado no cambia nada', () => {
  const PASOS: Datos[] = [
    {}, {}, { idMeta: 'wamid.ANUN-02', texto: 'otra cosa' }, { direccion: 'saliente', idMeta: 'wamid.ANUN-03' },
  ];
  it('no guarda clics, y la respuesta y todo lo escrito son iguales salvo el clic del comercio que lo tiene', async () => {
    for (const p of PASOS) {
      const con = await entrante(CON, p);
      const sin = await entrante(SIN, p);
      expect(sin.codigo).toBe(con.codigo);
      expect(JSON.stringify(sin.cuerpo).replace(/\d{4}-\d\d-\d\dT[0-9:.]+Z/g, '<hora>'))
        .toBe(JSON.stringify(con.cuerpo).replace(/\d{4}-\d\d-\d\dT[0-9:.]+Z/g, '<hora>'));
    }
    const sin = await arbol(SIN);
    const con = await arbol(CON);
    expect(sin.filter((f) => f.startsWith('/clicsDeAnuncio'))).toEqual([]);
    expect(con.filter((f) => f.startsWith('/clicsDeAnuncio'))).toHaveLength(2);
    expect(sin.length).toBeGreaterThan(5);
    expect(con.filter((f) => !f.startsWith('/clicsDeAnuncio'))).toEqual(sin);
  });
});

describe('NIEGA: el CRM externo no recibe el clic', () => {
  it('con los dos módulos, la bandeja de salida es la misma que sin anuncios', async () => {
    for (const [c, modulos] of [[CON, ['crm-externo', 'anuncios']], [SIN, ['crm-externo']]] as const) {
      await db.doc(`tenants/${c.id}`).set({ modulos }, { merge: true });
      await entrante(c);
    }
    const bandeja = async (c: Comercio) => (await db.collection(`tenants/${c.id}/salidaCrm`).get()).docs
      .map((d) => { const { ocurridoEn: _o, vence: _v, ...resto } = d.data(); return resto; });
    expect(await clics(CON)).toHaveLength(1);
    expect(await bandeja(CON)).toEqual(await bandeja(SIN));
    expect(JSON.stringify(await bandeja(CON))).not.toContain('wamid.ANUN-01');
  });
});
