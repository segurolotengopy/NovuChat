/**
 * CRM EXTERNO: retirar contactos del CRM (`contact.withdrawn`). Lo usa la pasada horaria (`replicar.ts`).
 *
 * `tenants/{t}/retirosCrm/{huella del teléfono}` es el pedido y, para siempre, la constancia: mientras exista, ese contacto
 * no vuelve a salir (ni filas ni eventos). El teléfono está solo hasta que el CRM confirma. Lo crean las reglas
 * de protección de datos, solo si el contacto PUDO haberse copiado, o un pedido (`scripts/modulos/crm-externo/retirar-contacto.mjs`).
 *
 * LOTE SEMANAL, para agrupar envíos: el pedido se anota de inmediato y sale en `saleEn`. Lo que falla sigue vencido, así que lo
 * toma la pasada de la hora siguiente.
 *
 * `crmExterno/copiados` guarda qué contactos pudieron llegar al CRM: `{ datos: huellas cortas, hasta, enVuelo? }`. Se junta de
 * la bandeja (que vence a los 7 días) y de las filas enviadas; `enVuelo` se escribe ANTES de enviar una fila de un contacto nuevo.
 *
 * INTERRUPTOR: `plataforma/crmExterno.retiroActivo`. Apagado no se envía, no se anota y no se junta nada; lo ya retirado se
 * sigue respetando. Los conteos son de TODA la plataforma (`TotalesDeRetiros`), nunca de un comercio.
 */
import type { DocumentData, Firestore } from 'firebase-admin/firestore';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { randomInt } from 'node:crypto';
import { logger } from 'firebase-functions';
import {
  RE_TELEFONO_RETIRO, TIEMPO_MAXIMO_MS, cuerpoDeRetiro, formasDelTelefono, huellaCorta, huellaDeTelefono, leerCopiados, leerRetiro,
  nuevoRetiro, pudoEntregarse, siguienteLote, type HorarioDelLote,
} from './contrato.js';
import { ESPERA_ENTRE_ENVIOS_MS, destinoDelComercio, enviarFirmado, type DepsDestino } from './envio.js';

export const TOPE_DE_RETIROS = 40;
export const FALLOS_SEGUIDOS_DE_RETIRO = 5;
export const TOPE_DE_COSECHA = 1000;
/** 17 bytes cada una: por debajo del MiB de un documento. */
export const TOPE_DE_COPIADOS = 50_000;
/** Más que un lote semanal con varios días de reintentos: algo está trabado. */
export const PENDIENTE_VIEJO_MS = 10 * 86_400_000;
const PASADAS_PARA_AVISAR = 3;

export interface DepsRetiros extends DepsDestino {
  db: Firestore;
  ahora: () => number;
  esperar: (ms: number) => Promise<void>;
  fetch: typeof fetch;
}

/** De toda la plataforma, en una pasada. */
export interface TotalesDeRetiros {
  enviados: number;
  /** Confirmados en los que el CRM dijo que no tenía nada que borrar. */
  sinBorrar: number;
  /** Filas de contactos retirados: no salen. */
  filasRetenidas: number;
  /** Filas que el CRM no aplicó porque ya no guarda ese contacto. */
  suprimidas: number;
  /** Respuestas o fallos que no confirmaron un retiro, por código. */
  porCodigo: Record<string, number>;
}
export const sinRetiros = (): TotalesDeRetiros => ({ enviados: 0, sinBorrar: 0, filasRetenidas: 0, suprimidas: 0, porCodigo: {} });
const sumarCodigo = (t: TotalesDeRetiros, codigo: string): void => { t.porCodigo[codigo] = (t.porCodigo[codigo] ?? 0) + 1; };

export interface OpcionesDeRetiro { activo: boolean; horario: HorarioDelLote; totales: TotalesDeRetiros }

export interface Retiros {
  activo: boolean;
  totales: TotalesDeRetiros;
  /** Teléfonos con `riesgoEn` y los que esperan su lote; sin leer con el interruptor apagado. */
  enRiesgo?: Set<string>;
  protegidos: Set<string>;
  retirado: (telefono: string) => boolean;
  /** Retirado, pero espera su lote: sus filas no salen, y una baja suya todavía sí. */
  espera: (telefono: string) => boolean;
  /** Consta que esa forma del teléfono pudo copiarse. */
  consta: (telefono: string) => boolean;
  /** Anota que ese contacto (su huella) pudo llegar al CRM. */
  copiado: (huella: string) => void;
  /** Deja constancia, ANTES de enviarla, de que sale una fila de ese contacto. */
  porSalir: (telefono: string) => Promise<void>;
  /** Anota los retiros que falten, para el próximo lote. */
  anotar: () => Promise<void>;
  /** Envía los que ya vencieron, en orden mezclado. Se llama una vez por pasada. */
  enviar: () => Promise<void>;
  /** Guarda la constancia de lo copiado. */
  guardar: () => Promise<void>;
}

interface Pendiente { eventId: string; saleEnMs: number; telefono: string; intentos: number }

/** `null` si al pedido le falta algo o el teléfono no es el de su huella: así no se envía. */
function leerPendiente(tenantId: string, id: string, x: DocumentData): Pendiente | null {
  const { eventId, saleEn, pedidoEn, telefono, intentos } = x;
  if (typeof eventId !== 'string' || eventId === '' || !(saleEn instanceof Timestamp) || !(pedidoEn instanceof Timestamp)) return null;
  if (typeof telefono !== 'string' || !RE_TELEFONO_RETIRO.test(telefono) || huellaDeTelefono(tenantId, telefono) !== id) return null;
  return { eventId, saleEnMs: saleEn.toMillis(), telefono, intentos: Number(intentos) || 0 };
}

/** Un retiro anotado que todavía espera su lote: nunca se intentó, y el CRM conserva el contacto. */
export const esperaSuLote = (x: DocumentData, ahoraMs: number): boolean => x['estado'] === 'pendiente'
  && x['saleEn'] instanceof Timestamp && x['saleEn'].toMillis() > ahoraMs;

/** La forma del teléfono que consta copiada (la dada, si es esa), o `null`. Mira lo juntado y, por lo que aún no se juntó, la bandeja. */
export async function formaCopiada(db: Firestore, tenantId: string, telefono: string): Promise<string | null> {
  const formas = formasDelTelefono(telefono);
  const copiados = leerCopiados((await db.doc(`tenants/${tenantId}/crmExterno/copiados`).get()).data());
  const eventos = await db.collection(`tenants/${tenantId}/salidaCrm`).where('telefono', 'in', formas).select('telefono', 'estado', 'motivo', 'pudoLlegar', 'noLlego').get();
  const entregados = new Set(eventos.docs.filter((x) => pudoEntregarse(x.data())).map((x) => x.get('telefono')));
  return formas.find((t) => entregados.has(t) || copiados.has(huellaCorta(huellaDeTelefono(tenantId, t)))) ?? null;
}

export async function abrirRetiros(d: DepsRetiros, tenantId: string, { activo, horario, totales }: OpcionesDeRetiro, plazo: number): Promise<Retiros> {
  const coleccion = d.db.collection(`tenants/${tenantId}/retirosCrm`);
  const retirados = new Set<string>();
  const pendientes = new Map<string, Pendiente>();
  const esperan = new Set<string>();
  const huellasEnEspera = new Set<string>();
  for (const x of (await coleccion.get()).docs) {
    retirados.add(x.id);
    if (!activo || x.get('estado') !== 'pendiente') continue;
    const p = leerPendiente(tenantId, x.id, x.data());
    if (p) {
      pendientes.set(x.id, p);
      if (esperaSuLote(x.data(), d.ahora())) {
        huellasEnEspera.add(x.id);
        formasDelTelefono(p.telefono).forEach((t) => esperan.add(t));
      }
    } else sumarCodigo(totales, 'pendiente_malformado');
  }
  const retirado = (t: string): boolean => formasDelTelefono(t).some((x) => retirados.has(huellaDeTelefono(tenantId, x)));
  /** Si una de sus formas ya salió, o venció, no espera: no sale nada más. */
  const espera = (t: string): boolean => {
    const suyas = formasDelTelefono(t).map((x) => huellaDeTelefono(tenantId, x)).filter((h) => retirados.has(h));
    return suyas.length > 0 && suyas.every((h) => huellasEnEspera.has(h));
  };
  const nada = async (): Promise<void> => {};
  if (!activo) return { activo, totales, protegidos: new Set(), retirado, espera: () => false, consta: () => false, copiado: () => {}, porSalir: nada, anotar: nada, enviar: nada, guardar: nada };

  const enRiesgo = new Set<string>(esperan);
  const protegidos = new Set<string>();
  for (const x of (await d.db.collection(`tenants/${tenantId}/conversaciones`).orderBy('riesgoEn').select('riesgoEn').get()).docs) {
    for (const t of formasDelTelefono(x.id.replace(/\D/g, ''))) {
      enRiesgo.add(t);
      if (x.get('riesgoEn') && RE_TELEFONO_RETIRO.test(t)) protegidos.add(t);
    }
  }

  const refCopiados = d.db.doc(`tenants/${tenantId}/crmExterno/copiados`);
  const guardado = (await refCopiados.get()).data();
  const copiados = leerCopiados(guardado);
  const consta = (t: string): boolean => copiados.has(huellaCorta(huellaDeTelefono(tenantId, t)));
  let hasta = guardado?.['hasta'] as Timestamp | undefined;
  // Una pasada que murió dejó filas en vuelo: pudieron llegar, ya cuentan como copiadas.
  let cambio = guardado?.['enVuelo'] !== undefined;
  const copiado = (huella: string): void => {
    const h = huellaCorta(huella);
    if (copiados.has(h)) return;
    if (copiados.size >= TOPE_DE_COPIADOS) {
      logger.error('crm-externo: no cabe la constancia de más contactos copiados', { tenantId, codigo: 'copiados_al_tope' });
      return;
    }
    copiados.add(h);
    cambio = true;
  };
  // Lo que la bandeja entregó (o pudo entregar) desde la pasada anterior. Lo recién tocado se vuelve a leer: no se pierde un empate.
  let consulta = d.db.collection(`tenants/${tenantId}/salidaCrm`).orderBy('actualizadoEn');
  if (hasta) consulta = consulta.startAt(hasta);
  const cosecha = (await consulta.limit(TOPE_DE_COSECHA).select('telefono', 'estado', 'motivo', 'pudoLlegar', 'noLlego', 'actualizadoEn').get()).docs;
  if (cosecha.length >= TOPE_DE_COSECHA) {
    logger.warn('crm-externo: la lectura de la bandeja llegó al tope; sigue en la próxima pasada', { tenantId, codigo: 'cosecha_al_tope' });
  }
  for (const x of cosecha) {
    if (pudoEntregarse(x.data())) copiado(huellaDeTelefono(tenantId, String(x.get('telefono'))));
    const visto = x.get('actualizadoEn') as Timestamp;
    if (!hasta || !visto.isEqual(hasta)) { hasta = visto; cambio = true; }
  }

  const enVuelo = new Set<string>();
  const porSalir = async (telefono: string): Promise<void> => {
    const h = huellaCorta(huellaDeTelefono(tenantId, telefono));
    if (copiados.has(h) || enVuelo.has(h)) return;
    await refCopiados.set({ enVuelo: FieldValue.arrayUnion(h) }, { merge: true });
    enVuelo.add(h);
  };

  const anotar = async (): Promise<void> => {
    for (const t of protegidos) {
      const h = huellaDeTelefono(tenantId, t);
      if (retirados.has(h) || !copiados.has(huellaCorta(h))) continue;
      const ahora = d.ahora();
      const nuevo = nuevoRetiro(tenantId, t, ahora, siguienteLote(ahora, horario));
      try {
        await coleccion.doc(h).create(nuevo);
      } catch (e) {
        if ((e as { code?: unknown }).code === 6) retirados.add(h); // lo acaba de pedir el script
        else sumarCodigo(totales, 'sin_anotar');
        continue;
      }
      retirados.add(h);
      huellasEnEspera.add(h);
    }
  };

  const enviar = async (): Promise<void> => {
    const vencidos = [...pendientes].filter(([, p]) => p.saleEnMs <= d.ahora());
    for (let i = vencidos.length - 1; i > 0; i--) {
      const j = randomInt(i + 1);
      [vencidos[i], vencidos[j]] = [vencidos[j]!, vencidos[i]!];
    }
    // Mezclados, y primero los que menos fallaron: uno que siempre falla no deja sin salir a los demás.
    vencidos.sort(([, a], [, b]) => a.intentos - b.intentos);
    if (vencidos.length === 0) return;
    const destino = await destinoDelComercio(d, tenantId);
    if (!destino.ok) { sumarCodigo(totales, destino.motivo ?? destino.estado); return; }
    let seguidos = 0;
    for (const [h, p] of vencidos.slice(0, TOPE_DE_RETIROS)) {
      if (d.ahora() + ESPERA_ENTRE_ENVIOS_MS + TIEMPO_MAXIMO_MS > plazo) break;
      await d.esperar(ESPERA_ENTRE_ENVIOS_MS);
      const envio = await enviarFirmado(d.fetch, destino, cuerpoDeRetiro(p.eventId, p.saleEnMs, p.telefono), d.ahora());
      const { confirmado: hecho, sinBorrar } = 'status' in envio ? leerRetiro(envio.status, envio.texto) : { confirmado: false, sinBorrar: false };
      const codigo = 'codigo' in envio ? envio.codigo : `http_${envio.status}`;
      if (hecho) {
        seguidos = 0;
        totales.enviados++;
        if (sinBorrar) totales.sinBorrar++;
      } else {
        seguidos++;
        sumarCodigo(totales, codigo);
      }
      try {
        await coleccion.doc(h).update(hecho
          ? { estado: 'hecho', telefono: FieldValue.delete(), ultimoCodigo: FieldValue.delete() }
          : { intentos: FieldValue.increment(1), ultimoCodigo: codigo });
      } catch {
        sumarCodigo(totales, 'sin_guardar'); // se repite con el mismo id, y el CRM lo descarta por repetido
      }
      // La clave, la dirección o el ritmo no sirven para ninguno: los demás quedan para la próxima pasada.
      if (seguidos >= FALLOS_SEGUIDOS_DE_RETIRO || (!hecho && /^http_(3\d\d|401|403|429)$/.test(codigo))) break;
    }
  };

  const guardar = async (): Promise<void> => {
    if (!cambio && enVuelo.size === 0) return;
    // Entero, sin `enVuelo`: lo que salió ya está en `datos`; lo que consta que no llegó, no.
    await refCopiados.set({ datos: [...copiados].join(','), ...(hasta ? { hasta } : {}) });
    cambio = false;
    enVuelo.clear();
  };

  return { activo, totales, enRiesgo, protegidos, retirado, espera, consta, copiado, porSalir, anotar, enviar, guardar };
}

/**
 * Los pendientes de TODOS los comercios, también los desconectados o sin el módulo, y con el interruptor apagado. No se borra
 * nada: un teléfono pendiente es lo único que permite completar su retiro. `null` si no se pudo mirar.
 */
export async function revisarPendientes(db: Firestore, ahoraMs: number): Promise<{ pendientes: number; viejos: number } | null> {
  let docs;
  try {
    docs = (await db.collectionGroup('retirosCrm').where('estado', '==', 'pendiente').select('pedidoEn').get()).docs;
  } catch {
    logger.error('crm-externo: no se pudieron revisar los retiros pendientes', { codigo: 'pendientes_sin_revisar' });
    return null;
  }
  // Uno sin fecha no dice cuánto lleva: cuenta como viejo.
  const viejos = docs.filter((x) => { const p: unknown = x.get('pedidoEn'); return !(p instanceof Timestamp) || ahoraMs - p.toMillis() > PENDIENTE_VIEJO_MS; }).length;
  if (viejos > 0) logger.error('crm-externo: hay retiros pendientes hace más de 10 días', { codigo: 'retiros_viejos', total: viejos });
  return { pendientes: docs.length, viejos };
}

/** Suma los totales en `plataforma/crmExterno.conteosDeRetiro` y los registra, sin decir de qué comercio son. */
export async function cerrarTotales(db: Firestore, t: TotalesDeRetiros, activo: boolean, previos: DocumentData | undefined, pendientes?: number): Promise<void> {
  const { porCodigo, ...numeros } = t;
  const conFallas = Object.keys(porCodigo).length > 0;
  const huboAlgo = conFallas || Object.values(numeros).some((n) => n > 0);
  if (!activo && !huboAlgo) return;
  const antes = Number(previos?.['fallasSeguidas']) || 0;
  const fallasSeguidas = conFallas ? antes + 1 : 0;
  logger.info('crm-externo: retiros de la pasada, toda la plataforma', {
    ...t, ...(pendientes !== undefined ? { pendientes } : {}), bajasSinConstancia: Number(previos?.['bajasSinConstancia']) || 0,
  });
  if (fallasSeguidas >= PASADAS_PARA_AVISAR) {
    logger.error('crm-externo: los retiros llevan varias pasadas fallando', { codigo: 'retiros_fallando', pasadas: fallasSeguidas });
  }
  if (!conFallas && antes === 0 && t.enviados === 0) return;
  const sumar = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, n]) => [k, FieldValue.increment(n)]));
  await db.doc('plataforma/crmExterno').set({
    conteosDeRetiro: { ...sumar({ enviados: t.enviados, sinBorrar: t.sinBorrar }), ...(conFallas ? { porCodigo: sumar(porCodigo) } : {}), fallasSeguidas },
  }, { merge: true });
}
