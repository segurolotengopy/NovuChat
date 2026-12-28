/**
 * CRM EXTERNO EN LA INGESTA: la `ingesta` REAL contra el emulador. Con el módulo encendido anota en
 * `tenants/{t}/salidaCrm/{eventId}`, dentro de su transacción, los eventos del turno; con el módulo apagado, nada.
 * La respuesta HTTP es idéntica con el módulo encendido o apagado. Números y valores de prueba: ninguno real.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const PROYECTO = 'demo-novuchat-pruebas';
process.env['FIRESTORE_EMULATOR_HOST'] = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = PROYECTO;
const TOKENES = { a: 'valor-de-prueba-crmx-a', b: 'valor-de-prueba-crmx-b' };
process.env['INGESTA_CLIENTE03'] = TOKENES.a;
process.env['INGESTA_CLIENTE04'] = TOKENES.b;

const { ingesta } = await import('../../../functions/src/index.ts');
const { FieldValue, getFirestore, Timestamp } = await import('firebase-admin/firestore');
const { anotarEventosCrmDelTurno } = await import('../../../functions/src/modulos/crm-externo/salida.ts');
const { pidioNoContactar } = await import('../../../functions/src/modulos/crm-externo/pedidoDeBaja.ts');
const { idDeEvento } = await import('../../../functions/src/modulos/crm-externo/contrato.ts');
const { contar, ejecutar } = await import('../../../scripts/modulos/crm-externo/contar-no-contactar-logica.mjs');
const db = getFirestore();

interface Comercio { id: string; numero: string; alias: string; token: string; modulos: string[] }
const A: Comercio = { id: 'crmx-ing-a', numero: '1000000971', alias: 'cliente03', token: TOKENES.a, modulos: ['crm-externo'] };
const B: Comercio = { id: 'crmx-ing-b', numero: '1000000972', alias: 'cliente04', token: TOKENES.b, modulos: [] };
interface Respuesta { codigo: number; cuerpo: Record<string, unknown> }

async function llamar(c: Comercio, cuerpo: Record<string, unknown>): Promise<Respuesta> {
  const cab: Record<string, string> = { 'x-novuchat-numero': c.numero, authorization: `Bearer ${c.token}`, 'content-type': 'application/json' };
  const leer = (n: string) => cab[n.toLowerCase()];
  const peticion = { method: 'POST', body: cuerpo, rawBody: Buffer.from(JSON.stringify(cuerpo)), headers: cab, get: leer, header: leer };
  const r: Respuesta = { codigo: 0, cuerpo: {} };
  const res = {
    status(n: number) { r.codigo = n; return res; }, send(b: unknown) { r.cuerpo = { texto: b }; return res; },
    json(b: unknown) { r.cuerpo = b as Record<string, unknown>; return res; },
    setHeader() { return res; }, getHeader() { return undefined; }, set() { return res; }, on() { return res; }, end() { return res; },
  };
  await (ingesta as unknown as (q: unknown, s: unknown) => Promise<void>)(peticion, res);
  return r;
}

/** Reemplaza las horas ISO (de reloj) por un marcador, en toda la estructura. */
const sinHora = (v: unknown): unknown => typeof v === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(v) ? '<hora>'
  : Array.isArray(v) ? v.map(sinHora)
    : v !== null && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, sinHora(x)])) : v;

const TEL = '59100000071';
const CAMPANA = 'camp-prueba-crmx';
const CTX = 'wamid.CAMPANA-CRMX-01';
type Datos = Record<string, unknown>;
const entrante = (c: Comercio, extra: Record<string, unknown> = {}) =>
  llamar(c, { telefono: TEL, direccion: 'entrante', tipo: 'text', texto: 'hola', nombreContacto: 'Persona de Prueba', ...extra });
const bandeja = async (c: Comercio): Promise<Datos[]> =>
  (await db.collection(`tenants/${c.id}/salidaCrm`).get()).docs.map((d) => ({ id: d.id, ...d.data() }));
const sembrarEnviada = (c: Comercio) => db.doc(`tenants/${c.id}/conversaciones/wa_${TEL}`).set({
  telefono: TEL, campanaEnviada: { idMeta: CTX, campanaId: CAMPANA, en: Timestamp.fromMillis(Date.now() - 3_600_000) },
}, { merge: true });
const SI = { evento: 'campana_respuesta', campanaEnvioId: CAMPANA, respuestaCampana: 'si', texto: 'Sí, contáctenme', contextoId: CTX, respuestaPor: 'payload' };
const NO = { evento: 'campana_respuesta', campanaEnvioId: CAMPANA, respuestaCampana: 'no', texto: 'No, gracias', respuestaPor: 'payload' };

async function limpiar(c: Comercio) {
  for (const col of ['auditoria', 'bitacora', 'metricas', 'salidaCrm', 'bajas']) {
    for (const d of (await db.collection(`tenants/${c.id}/${col}`).get()).docs) await d.ref.delete();
  }
  for (const d of (await db.collection(`tenants/${c.id}/conversaciones`).get()).docs) {
    for (const m of (await d.ref.collection('mensajes').get()).docs) await m.ref.delete();
    await d.ref.delete();
  }
}
const sembrarFicha = async (c: Comercio, estado = 'activo') => {
  await db.doc(`tenants/${c.id}`).set({ nombre: `Comercio ${c.id}`, estado, plan: 'pro', modulos: c.modulos });
  await db.doc(`tenants/${c.id}/cuenta/estado`).set({ plan: 'pro', estadoPago: 'al_dia' });
};
beforeAll(async () => {
  for (const c of [A, B]) {
    await limpiar(c);
    await db.doc(`rutasWhatsApp/${c.numero}`).set({ tenantId: c.id, flujo: 'agendamiento', aliasSecreto: c.alias, estado: 'activo' });
  }
}, 120_000);
afterAll(async () => { for (const c of [A, B]) { await limpiar(c); await db.doc(`rutasWhatsApp/${c.numero}`).delete(); } });
beforeEach(async () => { for (const c of [A, B]) { await limpiar(c); await sembrarFicha(c); } });

describe('con el módulo encendido', () => {
  it('un entrante que abre una conversación crea contact.seen con el nombre', async () => {
    expect((await entrante(A)).codigo).toBe(200);
    const docs = await bandeja(A);
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({ tipo: 'contact.seen', telefono: TEL, nombre: 'Persona de Prueba', fuente: 'whatsapp' });
    expect(docs[0]!['vence']).toBeDefined();
    expect(docs[0]!['id']).toMatch(/^[0-9a-f]{64}$/);
    expect(docs[0]!['estado']).toBeUndefined();
  });
  it('un segundo mensaje de la misma conversación no crea otro contact.seen', async () => {
    await entrante(A);
    await entrante(A, { texto: 'otra cosa' });
    expect(await bandeja(A)).toHaveLength(1);
  });
  it('un «sí» de campaña aplicado crea un documento con optInMarketing true', async () => {
    await sembrarEnviada(A);
    const r = await entrante(A, SI);
    expect(r.cuerpo['campanaSaliente']).toEqual({ resultado: 'respuesta' });
    const consent = (await bandeja(A)).filter((d) => d['tipo'] === 'consent.updated');
    expect(consent).toHaveLength(1);
    expect(consent[0]!['optInMarketing']).toBe(true);
  });
  it('un «no» crea un documento con optInMarketing false', async () => {
    await sembrarEnviada(A);
    const r = await entrante(A, NO);
    expect(r.cuerpo['campanaSaliente']).toEqual({ resultado: 'baja' });
    const consent = (await bandeja(A)).filter((d) => d['tipo'] === 'consent.updated');
    expect(consent).toHaveLength(1);
    expect(consent[0]!['optInMarketing']).toBe(false);
  });
  it('un no_contactar con riesgo no crea ningún documento', async () => {
    await entrante(A);
    await entrante(A, { evento: 'no_contactar', riesgo: true, idMeta: 'wamid.NC-01', texto: 'texto privado del cliente' });
    const docs = await bandeja(A);
    expect(docs.filter((d) => d['tipo'] !== 'contact.seen')).toEqual([]);
    const s = JSON.stringify(docs);
    expect(s).not.toContain('riesgo');
    expect(s).not.toContain('texto privado');
  });
  it('reenviar el mismo cuerpo no duplica el documento', async () => {
    await entrante(A);
    const cuerpo = { evento: 'no_contactar', idMeta: 'wamid.NC-02', texto: 'no me escriban más' };
    await entrante(A, cuerpo);
    await entrante(A, cuerpo);
    expect((await bandeja(A)).filter((d) => d['noContactar'] === true)).toHaveLength(1);
    await sembrarEnviada(A);
    await entrante(A, { ...NO, idMeta: 'wamid.NO-01' });
    await entrante(A, { ...NO, idMeta: 'wamid.NO-01' });
    expect((await bandeja(A)).filter((d) => d['optInMarketing'] === false)).toHaveLength(1);
  });
});

describe('NIEGA', () => {
  it('con el módulo apagado, 0 documentos, también con un «sí», un «no» y un no_contactar', async () => {
    await entrante(B);
    await sembrarEnviada(B);
    await entrante(B, SI);
    await entrante(B, NO);
    await entrante(B, { evento: 'no_contactar', riesgo: true, idMeta: 'wamid.NC-03' });
    expect(await bandeja(B)).toEqual([]);
  });
  it('la respuesta JSON es idéntica con el módulo encendido y apagado', async () => {
    const pasos: Record<string, unknown>[] = [
      {}, { texto: 'otra cosa' }, { evento: 'no_contactar', idMeta: 'wamid.NC-04', texto: 'dame de baja' }, SI, NO,
    ];
    const salidas: Record<string, Respuesta[]> = { a: [], b: [] };
    for (const [k, c] of [['a', A], ['b', B]] as const) {
      await sembrarEnviada(c);
      for (const p of pasos) salidas[k]!.push(await entrante(c, p));
    }
    for (let i = 0; i < pasos.length; i++) {
      const a = salidas['a']![i]!;
      const b = salidas['b']![i]!;
      expect(a.codigo).toBe(b.codigo);
      expect(Object.keys(a.cuerpo).sort()).toEqual(Object.keys(b.cuerpo).sort());
      // Solo se normaliza la hora de reloj (dos corridas distintas no comparten el segundo); el resto, campo por campo.
      for (const k of Object.keys(a.cuerpo)) expect(sinHora(a.cuerpo[k]), `paso ${i}, campo ${k}`).toEqual(sinHora(b.cuerpo[k]));
    }
    expect((await bandeja(A)).length).toBeGreaterThan(0);
    expect(await bandeja(B)).toEqual([]);
  });
  it('un comercio suspendido no genera documentos', async () => {
    await sembrarFicha(A, 'suspendido');
    const r = await entrante(A);
    expect(r.codigo).toBe(409);
    expect(await bandeja(A)).toEqual([]);
  });
  it('un comercio suspendido que recibe un «no» deja la baja y no genera documentos', async () => {
    await sembrarFicha(A, 'suspendido');
    await entrante(A, NO);
    expect(await bandeja(A)).toEqual([]);
  });
});

describe('«no contactar»: pedido del cliente o pase a una persona', () => {
  const saliente = (c: Comercio, extra: Record<string, unknown> = {}) => llamar(c, { telefono: TEL, direccion: 'saliente', tipo: 'interactive', texto: 'Le paso con recepción.', ...extra });
  const conv = async (c: Comercio) => (await db.doc(`tenants/${c.id}/conversaciones/wa_${TEL}`).get()).data() as Datos;
  const avisos = async (c: Comercio) => (await bandeja(c)).filter((d) => d['tipo'] === 'consent.updated');
  const BAJA = { evento: 'no_contactar', texto: 'no me escriban más' };
  const PASE = { evento: 'no_contactar' };
  let n = 0;
  const id = () => ({ idMeta: `wamid.SEP-${++n}` });
  /** Lo que el CRM debe ver; `noContactar`, que frena los mensajes automáticos (`pruebas/no-contactar-automaticos.test.ts`), siempre queda. */
  const comprobar = async (c: Comercio, enElCrm: boolean, eventos: number) => {
    const v = await conv(c);
    expect(v['noContactar']).toBe(true);
    expect(pidioNoContactar(v)).toBe(enElCrm);
    expect(await avisos(c)).toHaveLength(eventos);
  };

  it('una baja escrita: el CRM la ve', async () => {
    await entrante(A, { ...BAJA, ...id() });
    await comprobar(A, true, 1);
  });
  it('una derivación, con botón o con texto: el CRM no la ve', async () => {
    for (const tipo of ['interactive', 'text']) {
      await limpiar(A);
      await entrante(A, { texto: 'quiero hablar con alguien' });
      await saliente(A, { ...PASE, ...id(), tipo });
      await comprobar(A, false, 0);
    }
  });
  it('derivación después de una baja, y baja después de una derivación: el CRM la ve', async () => {
    await entrante(A, { ...BAJA, ...id() });
    await saliente(A, { ...PASE, ...id() });
    await comprobar(A, true, 2); // el texto de la baja sigue en el turno: se conserva
    await limpiar(A);
    await entrante(A, { texto: 'quiero hablar con alguien' });
    await saliente(A, { ...PASE, ...id() });
    await comprobar(A, false, 0);
    await entrante(A, { ...BAJA, ...id() });
    await comprobar(A, true, 1);
    expect(await conv(A)).not.toHaveProperty('noContactarSinPedido');
  });
  it('una baja vieja no la tapa una derivación de otro día', async () => {
    await db.doc(`tenants/${A.id}/conversaciones/wa_${TEL}`).set({ telefono: TEL, noContactar: true });
    await entrante(A, { texto: 'quiero hablar con alguien' });
    await saliente(A, { ...PASE, ...id() });
    await comprobar(A, true, 1);
  });
  it('una nota de voz en el turno, o la confirmación de una baja: no se puede saber y se conserva', async () => {
    await entrante(A, { tipo: 'audio', texto: '(audio) el cliente envió una nota de voz' });
    await saliente(A, { ...PASE, ...id() });
    await comprobar(A, true, 1);
    await limpiar(A);
    await entrante(A);
    await saliente(A, { ...PASE, ...id(), tipo: 'text', texto: 'Entendido, tomé nota de que no quieres recibir más mensajes.' });
    await comprobar(A, true, 1);
  });
  it('un pedido con otras palabras, o contenido que no se reporta, seguido de una derivación: se conserva', async () => {
    for (const m of [{ texto: 'eliminen mi número de su lista' }, { tipo: 'image', texto: '(imagen) el cliente envió una foto' }, { tipo: 'document', texto: '(documento) el cliente envió un archivo' }]) {
      await limpiar(A);
      await entrante(A, m);
      await saliente(A, { ...PASE, ...id() });
      await comprobar(A, true, 1);
    }
  });
  it('un pedido con otras palabras DESPUÉS de la derivación, sin que el flujo lo marque: quita la marca', async () => {
    await entrante(A, { texto: 'quiero hablar con alguien' });
    await saliente(A, { ...PASE, ...id() });
    await entrante(A, { texto: 'gracias' });
    await comprobar(A, false, 0);
    await entrante(A, { texto: 'ya no quiero publicidad' });
    await comprobar(A, true, 0);
  });
  it('una marca a mano seguida de una derivación se sigue avisando; con un entrante cuyo texto no lo pide, no', async () => {
    const ref = db.doc(`tenants/${A.id}/conversaciones/wa_${TEL}`);
    await entrante(A, { texto: 'quiero hablar con alguien' });
    await ref.update({ noContactar: true });
    await entrante(A, { ...PASE, ...id(), texto: 'texto inventado sin ningún pedido' });
    await comprobar(A, true, 0);
    await saliente(A, { ...PASE, ...id() });
    await comprobar(A, true, 1);
  });
  it('contacto bloqueado o servicio cortado: un pedido quita la marca y nada la pone', async () => {
    const ref = db.doc(`tenants/${A.id}/conversaciones/wa_${TEL}`);
    const poner: Array<() => Promise<unknown>> = [
      () => ref.set({ telefono: TEL, bloqueada: true }, { merge: true }),
      () => db.doc(`tenants/${A.id}/cuenta/estado`).set({
        modalidad: 'prepago', plan: 'crecimiento', limites: { conversaciones: 100 }, periodoPagado: '2025-01', corteActivo: true,
      }),
    ];
    for (const [i, corte] of poner.entries()) {
      await limpiar(A);
      await corte();
      const r = await entrante(A, { ...PASE, ...id(), texto: 'texto inventado sin ningún pedido' });
      if (i === 1) expect(r.cuerpo['servicio']).toMatchObject({ estado: 'cortado' });
      expect(await conv(A), String(i)).not.toHaveProperty('noContactarSinPedido');
      expect(await conv(A), String(i)).not.toHaveProperty('noContactar');
      await ref.set({ noContactar: true, noContactarSinPedido: true }, { merge: true });
      await entrante(A, { texto: 'gracias' });
      expect((await conv(A))['noContactarSinPedido'], String(i)).toBe(true);
      await entrante(A, { ...BAJA, ...id() });
      await comprobar(A, true, 0);
    }
  });
  it('una derivación sin ningún mensaje del cliente a la vista se conserva', async () => {
    await saliente(A, { ...PASE, ...id() });
    await comprobar(A, true, 1);
  });
  it('un entrante marcado cuyo texto no lo pide no sale al CRM, con `riesgo` o sin él; con un pedido escrito sale solo el pedido', async () => {
    for (const extra of [{ riesgo: true }, {}]) {
      await limpiar(A);
      await entrante(A, { ...PASE, ...extra, ...id(), texto: 'texto inventado sin ningún pedido' });
      await comprobar(A, false, 0);
      expect((await conv(A))['riesgoEn'] !== undefined).toBe('riesgo' in extra);
    }
    await entrante(A, { ...BAJA, riesgo: true, ...id() });
    await comprobar(A, true, 1);
  });
  it('una marca a mano se ve; apagarla y volver a encenderla después de otro mensaje, también', async () => {
    const ref = db.doc(`tenants/${A.id}/conversaciones/wa_${TEL}`);
    await entrante(A);
    await ref.update({ noContactar: true });
    await comprobar(A, true, 0);
    await limpiar(A);
    await entrante(A, { texto: 'quiero hablar con alguien' });
    await saliente(A, { ...PASE, ...id() });
    await ref.update({ noContactar: false });
    await entrante(A);
    expect(await conv(A)).not.toHaveProperty('noContactarSinPedido');
    await ref.update({ noContactar: true });
    await comprobar(A, true, 0);
  });
  it('sin el módulo no se escribe la marca', async () => {
    await entrante(B);
    await saliente(B, { ...PASE, ...id() });
    expect((await conv(B))['noContactar']).toBe(true);
    expect(await conv(B)).not.toHaveProperty('noContactarSinPedido');
  });
  it('el script de conteo separa los casos y no imprime ningún dato de la persona', async () => {
    const ref = db.doc(`tenants/${A.id}/conversaciones/wa_${TEL}`);
    await entrante(A, { texto: 'quiero hablar con alguien' });
    const pase = id();
    await saliente(A, { ...PASE, ...pase });
    const caso = async () => Object.entries((await contar(db, A.id)).conteo).filter(([, v]) => v === 1).map(([k]) => k);
    expect(await caso()).toEqual(['ya_separada']);
    await ref.update({ noContactarSinPedido: FieldValue.delete() }); // como las marcadas antes de este cambio
    expect(await caso()).toEqual(['derivacion_probable']);
    const evento = db.doc(`tenants/${A.id}/salidaCrm/${idDeEvento(A.id, 'consent.updated', TEL, `nc:${pase.idMeta}`)}`);
    await evento.set({ noContactar: true });
    expect(await caso()).toEqual(['derivacion_probada']);
    const salida: string[] = [];
    await ejecutar({ entorno: 'emulador', tenants: [A.id] }, { db, imprimir: (t: string) => salida.push(t) });
    expect(salida.join('\n')).not.toMatch(new RegExp(`${TEL}|Persona de Prueba|recepción\\.|hablar con alguien|wamid`));
    await entrante(A, { tipo: 'audio', texto: '(audio) el cliente envió una nota de voz' });
    expect(await caso()).toEqual(['sin_contenido']);
    await entrante(A, { texto: 'dame de baja' });
    expect(await caso()).toEqual(['pedido_escrito']);
    await db.doc(`tenants/${A.id}/bajas/wa_${TEL}`).set({ canal: 'whatsapp' });
    expect(await caso()).toEqual(['baja_registrada']);
    await limpiar(A);
    await ref.set({ telefono: TEL, noContactar: true });
    expect(await caso()).toEqual(['sin_saber']);
    await entrante(A);
    expect(await caso()).toEqual(['sin_rastro']);
  });
});

describe('el puerto contiene los fallos del cálculo (el turno nunca cae por el aviso al CRM)', () => {
  const entradaBase = (extra: Record<string, unknown> = {}) => ({
    tenantId: A.id, ficha: { modulos: ['crm-externo'] }, rama: 'contado' as const, telefono: TEL, direccion: 'entrante' as const,
    ahoraMs: Date.now(), origenVentana: 'directo' as const, conversacionNueva: true, conversacionDesdeMs: Date.now(),
    pidioNoContactar: true, aviso: null, resultadoDeCampana: null, ...extra,
  });
  const dentroDeTransaccion = (entrada: ReturnType<typeof entradaBase>) =>
    db.runTransaction(async (tx) => { anotarEventosCrmDelTurno(tx, db, entrada); });

  it('con el módulo encendido y un inicio de conversación no finito: no lanza y no anota nada', async () => {
    for (const malo of [NaN, Infinity]) {
      await expect(dentroDeTransaccion(entradaBase({ conversacionDesdeMs: malo, aviso: 'operador' }))).resolves.toBeUndefined();
    }
    expect(await bandeja(A)).toEqual([]);
  });
  it('una excepción síncrona del cálculo no tumba la transacción y no anota nada', async () => {
    const ficha = new Proxy({}, { get() { throw new Error('falla simulada'); }, has() { throw new Error('falla simulada'); },
      getOwnPropertyDescriptor() { throw new Error('falla simulada'); } });
    await expect(dentroDeTransaccion(entradaBase({ ficha }))).resolves.toBeUndefined();
    expect(await bandeja(A)).toEqual([]);
  });
  it('control: con una entrada sana el mismo puerto sí anota', async () => {
    await dentroDeTransaccion(entradaBase());
    expect(await bandeja(A)).toHaveLength(1);
  });
});
