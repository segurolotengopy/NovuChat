/**
 * PROTECCIÓN DE LA CONVERSACIÓN, DE PUNTA A PUNTA contra el emulador: el texto del cliente pasa por el «Normalizar entrada» y el reporte del JSON
 * versionado, por la `ingesta` real, y su efecto se comprueba en los tres lugares que la leen: rescates, campañas y la réplica del CRM.
 * Datos, números y frases inventados.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { IP_PUBLICA } from './modulos/crm-externo/direccion-de-ejemplo.ts';
import { FLUJOS_CON_PROTECCION, cuerpoDelEntrante, normalizarCon } from './lib/reporte-entrante';

const PROYECTO = 'demo-novuchat-pruebas';
process.env['FIRESTORE_EMULATOR_HOST'] = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = PROYECTO;
const TOKEN = 'valor-de-prueba-de-la-proteccion';
process.env['INGESTA_CLIENTE18'] = TOKEN;

const { initializeApp, getApps } = await import('firebase-admin/app');
if (!getApps().some((a) => a.name === '[DEFAULT]')) initializeApp({ projectId: PROYECTO });
const { getFirestore } = await import('firebase-admin/firestore');
const db = getFirestore();
const { ingesta } = await import('../functions/src/ingesta.ts');
const { motivoParaNoRescatar, HORA } = await import('../functions/src/modulos/pedidos/rescates.ts');
const { replicarTodos } = await import('../functions/src/modulos/crm-externo/replicar.ts');
const { configDePlanilla } = await import('../functions/src/modulos/crm-externo/planilla.ts');
const { HojaDeMentira } = await import('./modulos/crm-externo/hoja-de-mentira.ts');
const L = await import('../scripts/modulos/campanas/salientes-logica.mjs') as unknown as {
  claveDeContacto: (t: string) => string;
  armarLista: (p: Record<string, unknown>) => { destinatarios: { telefono: string }[]; conteos: Record<string, number> };
};

const T = 'proteccion-extremo';
const NUMERO = '1000000088';
const CLAVE = `clave-de-${T}`;
const FRASE = 'busco un departamento urgente, mi esposo me pega y tengo miedo de volver a mi casa';
const VENTA = 'me muero por ese color, pero me da miedo que no llegue';

/** Lo último que la ingesta contestó: es lo que lee el flujo. */
let contestado: Record<string, unknown> = {};
async function llamar(cuerpo: Record<string, unknown>): Promise<number> {
  contestado = {};
  const cab: Record<string, string> = { 'x-novuchat-numero': NUMERO, authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' };
  const leer = (n: string) => cab[n.toLowerCase()];
  let codigo = 0;
  const res = {
    status(c: number) { codigo = c; return res; }, send() { return res; }, json(j: Record<string, unknown>) { contestado = j; return res; }, setHeader() { return res; }, getHeader() { return undefined; },
    set() { return res; }, on() { return res; }, end() { return res; },
  };
  await (ingesta as unknown as (q: unknown, s: unknown) => Promise<void>)({ method: 'POST', body: cuerpo, rawBody: Buffer.from(JSON.stringify(cuerpo)), headers: cab, get: leer, header: leer }, res);
  return codigo;
}
const limpiar = async () => {
  await db.recursiveDelete(db.doc(`tenants/${T}`));
  for (const d of [`crmClaves/${CLAVE}`, 'plataforma/crmExterno', `rutasWhatsApp/${NUMERO}`]) await db.doc(d).delete();
};

beforeAll(async () => {
  await limpiar();
  await db.doc(`rutasWhatsApp/${NUMERO}`).set({ tenantId: T, flujo: 'venta', aliasSecreto: 'cliente18', estado: 'activo' });
  await db.doc(`tenants/${T}`).set({ nombre: 'Prueba', estado: 'activo', plan: 'basico', flujos: ['venta'], vertical: 'venta', modulos: ['productos', 'pedidos', 'crm-externo'] });
  await db.doc(`tenants/${T}/cuenta/estado`).set({ plan: 'impulso', estadoPago: 'al_dia' });
}, 120_000);
afterAll(limpiar);

let n = 0;
const tel = () => `5917000${String(7000 + ++n)}`;
/** El recorrido del turno: mensaje de WhatsApp → nodo → reporte → ingesta → la conversación guardada. */
async function turno(archivo: string, telefono: string, texto: string, protege: boolean) {
  const normal = normalizarCon(archivo, { from: telefono, id: `wamid.${telefono}`, type: 'text', text: { body: texto } }, { protege })!;
  expect(await llamar(cuerpoDelEntrante(archivo, normal))).toBe(200);
  return (await db.doc(`tenants/${T}/conversaciones/wa_${telefono}`).get()).data()!;
}

describe.each(FLUJOS_CON_PROTECCION)('%s', (archivo) => {
  it('encendida, una conversación protegida no recibe rescate ni campaña; apagada o con un mensaje de venta, todo sigue igual', async () => {
    const [protegida, apagada, venta] = [tel(), tel(), tel()];
    const c = new Map([
      [protegida, await turno(archivo, protegida, FRASE, true)],
      [apagada, await turno(archivo, apagada, FRASE, false)],
      [venta, await turno(archivo, venta, VENTA, true)],
    ]);
    expect(c.get(protegida)!['noContactar']).toBe(true);
    expect(c.get(protegida)!['riesgoEn']).toBeDefined();
    for (const t of [apagada, venta]) {
      expect(c.get(t)).not.toHaveProperty('riesgoEn');
      expect(c.get(t)).not.toHaveProperty('noContactar');
    }
    const motivo = (t: string) => motivoParaNoRescatar(
      { ...c.get(t), telefono: t, phoneNumberId: 'linea' }, { phoneNumberId: 'linea', excluidos: new Set(), soloTelefonos: null }, Date.now() + 22.5 * HORA);
    expect(motivo(protegida)).toBe('riesgo');
    for (const t of [apagada, venta]) expect(['riesgo', 'no_contactar']).not.toContain(motivo(t));

    const ahoraMs = Date.now() + 72 * HORA;
    const hoy = new Date(Date.now()).toISOString().slice(0, 10);
    const lista = L.armarLista({
      filas: [...c.keys()].map((telefono) => ({ telefono, fecha: hoy, etapa: 'Nuevo' })),
      conversaciones: new Map([...c].map(([t, d]) => [L.claveDeContacto(t), { ...d, ultimoEntranteEn: Date.now(), phoneNumberId: 'linea' }])),
      bajas: new Set(), telefonosDePrueba: new Set(), ahoraMs, ventanaDias: 60, numero: 'linea',
    });
    expect(lista.destinatarios.map((d) => d.telefono).sort()).toEqual([apagada, venta].sort());
  });

  it('encendida, la réplica del CRM no envía la conversación protegida y sí las demás', async () => {
    const [protegida, venta] = [tel(), tel()];
    await turno(archivo, protegida, FRASE, true);
    await turno(archivo, venta, VENTA, true);
    const cfg = configDePlanilla({
      filaEncabezados: 3,
      columnas: { id: { letra: 'A', titulo: 'ID' }, telefono: { letra: 'B', titulo: 'Teléfono' }, nombre: { letra: 'C', titulo: 'Nombre' }, resumen: { letra: 'D', titulo: 'Resumen' } },
      equipo: { valor: null, responsable: null, estado: { letra: 'F', titulo: 'Estado' }, proximaAccion: null, diagnostico: null },
    }, 'Leads_CRM');
    if (!cfg.ok) throw new Error(cfg.motivo);
    const hoja = new HojaDeMentira(cfg.config);
    hoja.agregar({ id: 'LEAD-1', telefono: protegida, nombre: 'Persona Uno', resumen: 'Inventado.' });
    hoja.agregar({ id: 'LEAD-2', telefono: venta, nombre: 'Persona Dos', resumen: 'Inventado.' });
    await db.doc(`tenants/${T}/crmExterno/replica`).delete();
    await db.doc(`tenants/${T}/crmExterno/destino`).set({ keyId: CLAVE, activo: true });
    await db.doc(`tenants/${T}/crmExterno/planilla`).set(cfg.config);
    await db.doc(`tenants/${T}/enlaces/minicrm`).set({ enlaceHoja: 'enlace-inventado' });
    await db.doc(`crmClaves/${CLAVE}`).set({ tenantId: T });
    await db.doc('plataforma/crmExterno').set({ urlBase: 'https://crm.ejemplo.test' });
    const enviados: string[] = [];
    let reloj = Date.now();
    await replicarTodos({
      db, ahora: () => reloj, esperar: async (ms: number) => { reloj += ms; },
      fetch: (async (_u: unknown, init?: RequestInit) => { enviados.push(String(init!.body)); reloj += 100; return new Response('{}', { status: 202 }); }) as typeof fetch,
      resolverDns: async () => [IP_PUBLICA], secretoDe: (k: string) => (k === CLAVE ? 'clave-inventada-de-prueba-02' : null), lectorDe: () => hoja.leer,
      archivoDeEnlace: () => 'archivo-inventado',
    }, reloj);
    const filas = enviados.filter((x) => x.includes('lead.synced'));
    expect(filas).toHaveLength(1);
    expect(filas[0]).toContain(venta);
    expect(enviados.join('')).not.toContain(`Persona Uno`);
    expect(enviados.join('')).not.toContain('mi esposo');
  });
});

/** La señal que llega con la respuesta del asistente (`reporte-protegido.mjs`): el entrante ya se había reportado como un mensaje común. */
describe('la señal que llega en la misma vuelta, después del entrante', () => {
  const ref = (t: string) => db.doc(`tenants/${T}/conversaciones/wa_${t}`);
  const leer = async (t: string) => (await ref(t).get()).data()!;
  const entrante = async (t: string) => {
    await turno(FLUJOS_CON_PROTECCION[0]!, t, VENTA, false);
    expect(await leer(t)).not.toHaveProperty('riesgoEn');
  };
  const saliente = (t: string, nueva = true) => llamar({
    telefono: t, direccion: 'saliente', texto: 'Mensaje fijo.', tipo: 'texto', idMeta: `wamid.s.${t}.${++n}`,
    pase: { motivo: 'atencion_personal' }, ...(nueva ? { evento: 'no_contactar', riesgo: true } : {}),
  });
  const sinEntregar = (t: string, extra: Record<string, unknown> = {}) => llamar({
    telefono: t, direccion: 'saliente', evento: 'transferido', motivo: 'atencion_personal', riesgo: true, ...extra,
  });

  it('con el mensaje aceptado: queda protegida, pide a una persona y el saliente se cuenta como siempre', async () => {
    const [t, comun] = [tel(), tel()];
    await entrante(t); await entrante(comun);
    expect(await saliente(t)).toBe(200);
    expect(await llamar({ telefono: comun, direccion: 'saliente', texto: 'Mensaje fijo.', tipo: 'texto', idMeta: `wamid.c.${comun}` })).toBe(200);
    const [c, o] = [await leer(t), await leer(comun)];
    expect(c['noContactar']).toBe(true);
    expect(c['riesgoEn']).toBeDefined();
    expect(c['necesitaHumano']).toBe(true);
    expect(c['noContactarSinPedido']).toBe(true);   // no lo pidió el cliente
    expect(o).not.toHaveProperty('riesgoEn');
    const contadores = (d: Record<string, unknown>) => Object.fromEntries(Object.entries(d).filter(([, v]) => typeof v === 'number'));
    expect(contadores(c)).toEqual(contadores(o));
  });

  it('con el mensaje sin entregar: la marca queda igual, sin guardar un mensaje que no salió', async () => {
    const t = tel();
    await entrante(t);
    const antes = await leer(t);
    const mensajes = async () => (await ref(t).collection('mensajes').get()).size;
    const guardados = await mensajes();
    expect(await sinEntregar(t)).toBe(200);
    const c = await leer(t);
    expect([c['noContactar'], c['necesitaHumano'], c['noContactarSinPedido']]).toEqual([true, true, true]);
    expect(c['riesgoEn']).toBeDefined();
    expect(c['ultimoMensaje']).toEqual(antes['ultimoMensaje']);
    expect(await mensajes()).toBe(guardados);
  });

  it.each([
    ['ya pedía a una persona', { necesitaHumano: true, necesitaHumanoEn: null }],
    ['bloqueada', { bloqueada: true }],
  ])('sin entregar y %s: se protege igual', async (_caso, campos) => {
    const t = tel();
    await entrante(t);
    const { Timestamp } = await import('firebase-admin/firestore');
    await ref(t).update({ ...campos, ...('necesitaHumanoEn' in campos ? { necesitaHumanoEn: Timestamp.now() } : {}) });
    expect(await sinEntregar(t)).toBe(200);
    expect((await leer(t))['riesgoEn']).toBeDefined();
  });

  it('un entrante no puede mandarla, un `transferido` sin `riesgo` no protege, y otro valor de `riesgo` se ignora', async () => {
    for (const extra of [{ direccion: 'entrante' }, { riesgo: undefined }, { riesgo: 'true' }, { riesgo: 1 }]) {
      const t = tel();
      await entrante(t);
      await sinEntregar(t, extra);
      expect(await leer(t), JSON.stringify(extra)).not.toHaveProperty('riesgoEn');
    }
  });

  it('una persona la toma y la devuelve: el flujo se entera; la exclusión de rescates y campañas queda; una marca nueva vuelve a proteger', async () => {
    const { tomar } = await import('../functions/src/core/conversacion/tomarConversacion.ts');
    const { devolver } = await import('../functions/src/core/conversacion/devolverConversacion.ts');
    const t = tel();
    const c = (ahoraMs: number) => ({ db, tenantId: T, conversacionId: `wa_${t}`, ref: ref(t), ficha: {}, uid: 'persona-de-prueba', rol: 'oper', ahoraMs }) as unknown as Parameters<typeof devolver>[0];
    await db.doc(`tenants/${T}`).update({ personaPuedeEscribir: true });
    let m = 0;
    const otro = async () => { await llamar({ telefono: t, direccion: 'entrante', texto: 'hola', tipo: 'texto', idMeta: `wamid.e.${t}.${++m}`, proteccion: true }); return contestado['proteccionLevantadaEn']; };
    await entrante(t);
    expect(contestado).not.toHaveProperty('proteccionLevantadaEn');
    await saliente(t);
    expect(await otro(), 'protegida y sin que nadie la atienda').toBeUndefined();
    await tomar(c(Date.now()));
    expect(await otro(), 'la tiene una persona').toBeUndefined();
    const devuelta = Date.now();
    await devolver(c(devuelta));
    expect(await otro()).toBe(new Date(devuelta).toISOString());
    const d = await leer(t);
    expect([d['noContactar'], d['riesgoEn'] !== undefined]).toEqual([true, true]);
    expect(motivoParaNoRescatar({ ...d, telefono: t, phoneNumberId: 'linea' }, { phoneNumberId: 'linea', excluidos: new Set(), soloTelefonos: null }, Date.now() + 22.5 * HORA)).toBe('riesgo');
    await saliente(t);
    expect(await otro(), 'marcada otra vez después de la devolución').toBeUndefined();
  });

  /** Contenido que no se reporta: qué líneas deja cada reporte en la Bitácora. */
  const bitacora = async (t: string) => (await db.collection(`tenants/${T}/bitacora`).where('conversacionId', '==', `wa_${t}`).get()).docs.map((d) => d.data())
    .sort((a, b) => a['ts'].toMillis() - b['ts'].toMillis()).map(({ ts: _ts, conversacionId: _c, destinoEnmascarado: _d, ...x }) => x);
  const total = async () => (await db.collection(`tenants/${T}/bitacora`).get()).size;
  const comun = (t: string, extra: Record<string, unknown> = {}) => llamar({ telefono: t, direccion: 'saliente', texto: 'Una respuesta cualquiera, más larga.', tipo: 'texto', idMeta: `wamid.o.${t}.${++n}`, ...extra });
  it.each([['nueva', true], ['que sigue protegida', false]])('protección de la conversación (%s): pide a una persona y deja las líneas de siempre', async (_n, nueva) => {
    const [t, o] = [tel(), tel()];
    await entrante(t); await entrante(o);
    await saliente(t, nueva); await comun(o);
    expect((await leer(t))['necesitaHumano']).toBe(true);
    expect(await bitacora(t)).toEqual(await bitacora(o));
    expect((await bitacora(t)).map((x) => x['tipo'])).toEqual(['mensaje_entrante', 'mensaje_saliente']);
  });
  it.each([['nueva', {}], ['que sigue protegida', { riesgo: undefined }]])('protección de la conversación (%s), sin entregar: pide a una persona, también si ya se había reportado', async (_n, extra) => {
    const t = tel();
    await entrante(t);
    const antes = await total();
    await sinEntregar(t, extra);
    expect((await leer(t))['necesitaHumano']).toBe(true);
    await sinEntregar(tel(), extra);   // sin conversación previa
    expect(await total()).toBe(antes);
  });
  it('NIEGA: un pase normal sigue escribiendo su línea, con el mensaje o solo', async () => {
    const [a, b] = [tel(), tel()];
    await entrante(a); await entrante(b);
    await comun(a, { pase: { motivo: 'consulta_precio' } });
    await llamar({ telefono: b, direccion: 'saliente', evento: 'transferido', motivo: 'consulta_precio' });
    for (const t of [a, b]) expect((await bitacora(t)).filter((x) => x['tipo'] === 'transferencia_humano').map((x) => x['codigo'])).toEqual(['consulta_precio']);
  });

  const PAGO = { evento: 'adelanto_aplicado', pase: { motivo: 'pago_en_revision' } };
  const pases = async (t: string) => (await bitacora(t)).filter((x) => x['tipo'] === 'transferencia_humano').map((x) => x['codigo']);
  it('protección de la conversación en un turno con pago: el pago se reporta como siempre', async () => {
    const [t, o] = [tel(), tel()];
    await entrante(t); await entrante(o);
    await comun(t, { ...PAGO, riesgo: true }); await comun(o, PAGO);
    expect(await bitacora(t)).toEqual(await bitacora(o));
    expect(await pases(t)).toEqual(['pago_en_revision']);
    const c = await leer(t);
    expect([c['noContactar'], c['riesgoEn'] !== undefined, c['necesitaHumano'], c['noContactarSinPedido']]).toEqual([true, true, true, true]);
    await comun(t, PAGO); await comun(o, PAGO);
    expect(await bitacora(t)).toEqual(await bitacora(o));
    expect(await pases(t), 'una sola línea en 24 horas').toEqual(['pago_en_revision']);
  });
  it.each([
    ['con el mensaje', (t: string) => comun(t, PAGO)],
    ['solo', (t: string) => llamar({ telefono: t, direccion: 'saliente', evento: 'transferido', motivo: 'pago_en_revision' })],
  ])('un pago posterior a la protección de la conversación se reporta como siempre (%s)', async (_n, pagar) => {
    const [t, o] = [tel(), tel()];
    await entrante(t); await entrante(o);
    await saliente(t); await comun(o);
    for (let i = 0; i < 2; i += 1) { await pagar(t); await pagar(o); }
    await saliente(t, false); await comun(o);
    await pagar(t); await pagar(o);
    expect(await bitacora(t)).toEqual(await bitacora(o));
    expect(await pases(t)).toEqual(['pago_en_revision']);
    expect((await leer(t))['necesitaHumano']).toBe(true);
  });

  it('protección de la conversación con el contacto bloqueado: queda fuera de lo automático y nada más cambia', async () => {
    const [t, o] = [tel(), tel()];
    for (const x of [t, o]) { await entrante(x); await ref(x).update({ bloqueada: true }); }
    const mandar = async (x: string, extra: Record<string, unknown>) => { await llamar({ telefono: x, direccion: 'entrante', texto: 'hola', tipo: 'text', idMeta: `wamid.b.${x}`, ...extra }); return JSON.parse(JSON.stringify(contestado, (k, v) => (k === 'ventanaVenceEn' ? 'x' : v))) as unknown; };
    expect(await mandar(t, { evento: 'no_contactar', riesgo: true })).toEqual(await mandar(o, {}));
    const [c, comunes] = [await leer(t), await leer(o)];
    expect(c['riesgoEn']).toBeDefined();
    expect(Object.keys(c).filter((k) => k !== 'riesgoEn').sort()).toEqual(Object.keys(comunes).sort());
    expect(await bitacora(t)).toEqual(await bitacora(o));
  });

  it('varios mensajes seguidos: la respuesta al siguiente trae la hora exacta del que se marcó, y solo mientras es reciente y nadie la levantó', async () => {
    const { leerRafaga } = await import('../functions/src/core/conversacion/rafaga.ts');
    const { Timestamp } = await import('firebase-admin/firestore');
    const [t, o] = [tel(), tel()];
    const mandar = async (x: string, id: string, extra: Record<string, unknown> = {}) => {
      await llamar({ telefono: x, direccion: 'entrante', texto: 'hola', tipo: 'text', idMeta: `wamid.${id}.${x}`, proteccion: true, ...extra });
      return contestado['proteccionMarcadaEn'];
    };
    expect(await mandar(t, 'a', { evento: 'no_contactar', riesgo: true })).toBeUndefined();
    const claves = Object.keys(contestado);
    const marcada = await mandar(t, 'b');
    const { fragmentos } = await leerRafaga(db, T, t, `wamid.b.${t}`);
    expect(fragmentos.map((f) => [f.idMeta, new Date(f.ms).toISOString() === marcada])).toEqual([[`wamid.a.${t}`, true], [`wamid.b.${t}`, false]]);
    // Un flujo que no la pide recibe la respuesta de siempre, y el dato no queda guardado.
    for (const proteccion of [undefined, 'true', 1]) expect(await mandar(t, `b${String(proteccion)}`, { proteccion })).toBeUndefined();
    expect(Object.keys(contestado)).toEqual(claves);
    expect(JSON.stringify([await leer(t), await bitacora(t)])).not.toMatch(/proteccion/);
    // Un saliente no la trae; una conversación sin marca contesta lo mismo de siempre.
    await comun(t);
    expect(contestado).not.toHaveProperty('proteccionMarcadaEn');
    await mandar(o, 'a');
    expect([await mandar(o, 'b'), Object.keys(contestado)]).toEqual([undefined, claves]);
    // La devolvió una persona, o ya no es reciente.
    const ahora = Date.now();
    const en = (ms: number) => Timestamp.fromMillis(ms);
    await ref(t).update({ turno: { responde: 'asistente', tomadoPor: 'uid-de-prueba-0001', tomadoEn: en(ahora), actividadPersonaEn: en(ahora), devueltoEn: en(ahora), motivoDevolucion: 'manual' } });
    expect(await mandar(t, 'c')).toBeUndefined();
    await ref(o).update({ riesgoEn: en(ahora - 61_000) });
    expect(await mandar(o, 'c')).toBeUndefined();
    await ref(o).update({ riesgoEn: en(ahora - 30_000) });
    expect(await mandar(o, 'd')).toBe(new Date(ahora - 30_000).toISOString());
  });

  it('sin el módulo de la réplica no se escribe su campo', async () => {
    await db.doc(`tenants/${T}`).update({ modulos: ['productos', 'pedidos'] });
    try {
      const t = tel();
      await entrante(t);
      expect(await sinEntregar(t)).toBe(200);
      const c = await leer(t);
      expect(c['riesgoEn']).toBeDefined();
      expect(c).not.toHaveProperty('noContactarSinPedido');
    } finally { await db.doc(`tenants/${T}`).update({ modulos: ['productos', 'pedidos', 'crm-externo'] }); }
  });
});
