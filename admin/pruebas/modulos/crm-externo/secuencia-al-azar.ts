/**
 * Una secuencia al azar, con semilla: bajas, riesgo, avisos del asistente, filas que cambian y pasadas con respuestas
 * perdidas, cortes, 5xx y muertes del proceso, contra un CRM de mentira que ignora los `event_id` repetidos.
 *
 * Comprueba: (a) con baja vigente y en riesgo, lo último que recibió el CRM es `true`; (b) ningún `false` con baja
 * vigente; (c) ningún `event_id` con dos contenidos. Datos y teléfonos inventados.
 */
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { BaseDeMentira } from './base-de-mentira.ts';
import { HojaDeMentira } from './hoja-de-mentira.ts';
import { IP_PUBLICA } from './direccion-de-ejemplo.ts';

const { replicarTodos } = await import('../../../functions/src/modulos/crm-externo/replicar.ts');
const { procesarEventoCrm } = await import('../../../functions/src/modulos/crm-externo/emisor.ts');
const { configDePlanilla } = await import('../../../functions/src/modulos/crm-externo/planilla.ts');

export const MODOS = ['limpio', 'perdidas', 'cinco', 'muertes', 'mezcla'] as const;
export type Modo = (typeof MODOS)[number];

const MAPA = {
  filaEncabezados: 1,
  columnas: { id: { letra: 'A', titulo: 'ID' }, telefono: { letra: 'B', titulo: 'Teléfono' } },
  equipo: { estado: { letra: 'C', titulo: 'Estado' } },
};
const T = 'azar-a';
const TEL = `591000${'00909'}`;

function azar(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

export interface Resultado {
  fallas: string[];
  comprobaciones: number;
  peticiones: number;
  falsos: number;
  muertes: number;
  traza: string[];
}

/** `derivaciones`: además, la conversación pasa a una persona en momentos al azar; sin baja, el CRM nunca debe ver `true` por eso. */
export async function correrSecuencia(semilla: number, modo: Modo, derivaciones = false): Promise<Resultado> {
  const rnd = azar(semilla);
  const rndDerivacion = azar(semilla + 7_919);
  const entre = (n: number) => Math.floor(rnd() * n);
  const r: Resultado = { fallas: [], comprobaciones: 0, peticiones: 0, falsos: 0, muertes: 0, traza: [] };
  let reloj = Date.UTC(2026, 11, 1);
  const base = new BaseDeMentira(() => reloj);
  const db = base as unknown as Firestore;
  const c = configDePlanilla(MAPA, 'Leads_CRM');
  if (!c.ok) throw new Error(c.motivo);

  const poner = (ruta: string, d: Record<string, unknown>) => db.doc(ruta).set(d);
  await poner(`tenants/${T}`, { estado: 'activo', modulos: ['crm-externo'] });
  await poner(`tenants/${T}/crmExterno/destino`, { keyId: 'clave-de-azar-01', activo: true });
  await poner(`tenants/${T}/crmExterno/planilla`, c.config as unknown as Record<string, unknown>);
  await poner(`tenants/${T}/enlaces/minicrm`, { enlaceHoja: 'enlace-inventado' });
  await poner('crmClaves/clave-de-azar-01', { tenantId: T });
  await poner('plataforma/crmExterno', { urlBase: 'https://crm.ejemplo.test' });

  const hoja = new HojaDeMentira(c.config);
  const filas = 1 + entre(3);
  for (let i = 1; i <= filas; i++) hoja.agregar({ id: `LEAD-${i}`, telefono: TEL });
  const borradas = new Map<number, Record<string, unknown>>();

  // El estado de la persona, como lo ve el servidor.
  let conBaja = false;
  let enRiesgo = false;
  let derivada = false;
  let huboBaja = false;
  const conversacion = async () => poner(`tenants/${T}/conversaciones/wa_${TEL}`, {
    ...(conBaja || derivada ? { noContactar: true } : {}), ...(derivada && !conBaja ? { noContactarSinPedido: true } : {}), ...(enRiesgo ? { riesgoEn: Timestamp.fromMillis(reloj) } : {}),
  });
  const darBaja = async (v: boolean) => {
    conBaja = v;
    huboBaja ||= v;
    if (!v) derivada = false; // la persona del comercio la apagó
    if (v && rnd() < 0.5) await poner(`tenants/${T}/bajas/wa_${TEL}`, { canal: 'whatsapp' });
    if (!v) await db.doc(`tenants/${T}/bajas/wa_${TEL}`).delete();
    await conversacion();
  };

  // El CRM: aplica cada `event_id` una sola vez.
  const contenidos = new Map<string, string>();
  let ultimo: boolean | undefined;
  let fallar = true;
  const recibir = (cuerpo: any): boolean => {
    const { occurred_at: _hora, ...resto } = cuerpo;
    const texto = JSON.stringify(resto);
    const marca = cuerpo.contact.no_contactar as boolean | undefined;
    r.peticiones++;
    r.traza.push(`${cuerpo.event_type}:${String(marca)}`);
    if (marca === true && !huboBaja) r.fallas.push('true sin ninguna baja');
    if (marca === false) {
      r.falsos++;
      if (conBaja) r.fallas.push('false con baja vigente');
    }
    const previo = contenidos.get(cuerpo.event_id);
    if (previo !== undefined) {
      if (previo !== texto) r.fallas.push('un event_id con dos contenidos');
      return false;
    }
    contenidos.set(cuerpo.event_id, texto);
    if (marca !== undefined) ultimo = marca;
    return true;
  };
  const respuesta = (): 'ok' | 'perdida' | 'corte' | 'cinco' => {
    if (!fallar || modo === 'limpio' || modo === 'muertes' || rnd() >= 0.35) return 'ok';
    if (modo === 'perdidas') return rnd() < 0.7 ? 'perdida' : 'corte';
    if (modo === 'cinco') return 'cinco';
    return (['perdida', 'corte', 'cinco'] as const)[entre(3)]!;
  };
  const corte = () => Object.assign(new Error('corte'), { name: 'TimeoutError' });
  const pedir = (async (_url: unknown, init?: RequestInit) => {
    reloj += 100;
    const muere = base.paso();
    const cuerpo = JSON.parse(init!.body as string);
    if (muere) { if (rnd() < 0.5) recibir(cuerpo); throw corte(); }
    const como = respuesta();
    if (como === 'corte') throw corte();
    if (como === 'cinco') return new Response('{}', { status: 503 });
    const nuevo = recibir(cuerpo);
    if (como === 'perdida') throw corte();
    return nuevo ? new Response('{}', { status: 202 }) : new Response('{"status":"duplicate_ignored"}', { status: 200 });
  }) as typeof fetch;

  const comunes = { db, fetch: pedir, resolverDns: async () => [IP_PUBLICA], secretoDe: () => 'clave-inventada-de-azar-0001' };
  const conMuerte = async (f: () => Promise<unknown>) => {
    if (fallar && (modo === 'muertes' || modo === 'mezcla') && rnd() < 0.3) base.programarMuerte(1 + entre(8));
    try { await f(); } catch { /* el proceso murió o el evento quedó para reintentar */ }
    if (base.muerto) r.muertes++;
    base.revivir();
  };
  const pasada = async (minutos: number) => {
    reloj += minutos * 60_000;
    // El TTL de la bandeja.
    for (const [ruta, d] of base.docs) {
      if (ruta.includes('/salidaCrm/') && (d['vence'] as Timestamp).toMillis() < reloj) base.docs.delete(ruta);
    }
    await conMuerte(() => replicarTodos({
      ...comunes, ahora: () => reloj, esperar: async (ms: number) => { reloj += ms; },
      lectorDe: () => hoja.leer, archivoDeEnlace: () => 'archivo-inventado',
    }, reloj));
  };

  let avisos = 0;
  const avisoDelAsistente = async () => {
    await darBaja(true);
    const id = `aviso-${++avisos}`;
    await poner(`tenants/${T}/salidaCrm/${id}`, {
      tipo: 'consent.updated', noContactar: true, telefono: TEL,
      ocurridoEn: Timestamp.fromMillis(reloj), vence: Timestamp.fromMillis(reloj + 7 * 86_400_000),
    });
    reloj += 100;
    // Casi siempre corre el disparador; si no, lo toma la pasada.
    if (rnd() < 0.8) await conMuerte(() => procesarEventoCrm({ ...comunes, tenantId: T, eventId: id, ahoraMs: reloj }));
  };

  const comprobar = async (cuando: string) => {
    if (!conBaja || !enRiesgo || borradas.size === filas) return;
    fallar = false;
    for (let i = 0; i < 3; i++) await pasada(10);
    fallar = true;
    r.comprobaciones++;
    if (ultimo === false) r.fallas.push(`baja en riesgo y el CRM quedó en false (${cuando})`);
  };

  const pasos = 8 + entre(14);
  for (let i = 0; i < pasos && r.fallas.length === 0; i++) {
    if (derivaciones && rndDerivacion() < 0.4) { derivada = true; await conversacion(); }
    const que = entre(20);
    r.traza.push(`op${que}`);
    if (que < 3) await darBaja(true);
    else if (que < 6) await darBaja(false);
    else if (que < 8) { enRiesgo = true; await conversacion(); }
    else if (que < 10) { enRiesgo = false; await conversacion(); }
    else if (que === 10) await avisoDelAsistente();
    else if (que === 11) {
      const fila = hoja.filas.get(2 + entre(filas));
      if (fila) fila['C'] = `paso-${i}`;
    }
    else if (que === 12 && filas > 1) {
      const n = 2 + entre(filas);
      const fila = hoja.filas.get(n);
      if (fila) { borradas.set(n, fila); hoja.filas.delete(n); } else { hoja.filas.set(n, borradas.get(n)!); borradas.delete(n); }
    } else if (que === 13) await pasada(27 * 60);
    else if (que < 18) await pasada(10);
    else await comprobar(`paso ${i}`);
  }
  if (r.fallas.length === 0) {
    enRiesgo = true;
    await darBaja(true);
    await comprobar('al final');
  }
  return r;
}
