/**
 * CRM EXTERNO: el emisor, que lleva un evento de la bandeja al CRM propio (21/12/2026).
 *
 * Sin parámetros ni secretos declarados aquí: todo llega inyectado (`DepsEmisor`), así que se prueba en el emulador con
 * `fetch` y DNS falsos. El disparador que lo invoca y el secreto van en el PR 1b.
 *
 * Registro: solo `tenantId`, `tipo`, el estado y el código. Nunca el teléfono,
 * el nombre, el cuerpo ni la dirección.
 */
import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { esDestinoPublico } from '../../central/servicios/pedidoSeguro.js';
import {
  CADUCIDAD_MS, RE_ALIAS, RE_KEY_ID, RUTA_WEBHOOK, TIEMPO_MAXIMO_MS,
  cabecerasCrm, cuerpoDelEvento, decidirTrasRespuesta, firmarCrm, urlBaseValida,
  type DocumentoDeSalida,
} from './contrato.js';

export interface DepsEmisor {
  db: Firestore;
  tenantId: string;
  eventId: string;
  ahoraMs: number;
  fetch: typeof fetch;
  resolverDns: (host: string) => Promise<string[]>;
  secretoDe: (alias: string) => string | null;
}

const TOPE_CUERPO = 4096;

/** Lee como máximo `tope` bytes del cuerpo; el resto no se descarga. */
async function leerHasta(r: Response, tope: number): Promise<string> {
  if (!r.body) return '';
  const lector = r.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < tope) {
      const { done, value } = await lector.read();
      if (done || !value) break;
      partes.push(value.subarray(0, tope - total));
      total += Math.min(value.length, tope - total);
    }
  } catch { /* un cuerpo ilegible se trata como vacío */ } finally {
    await lector.cancel().catch(() => {});
  }
  return Buffer.concat(partes).toString('utf8');
}

const ESTADOS_FINALES = ['enviado', 'duplicado', 'rechazado', 'caducado', 'sin_destino', 'clave_ajena', 'sin_secreto', 'superado'];

export async function procesarEventoCrm(d: DepsEmisor): Promise<void> {
  const { db, tenantId, eventId } = d;
  const ref = db.doc(`tenants/${tenantId}/salidaCrm/${eventId}`);
  const snap = await ref.get();
  if (!snap.exists) return;
  const doc = snap.data() ?? {};
  if (typeof doc['estado'] === 'string' && ESTADOS_FINALES.includes(doc['estado'])) return;
  const tipo = String(doc['tipo'] ?? '');

  const marcar = async (estado: string, motivo?: string): Promise<void> => {
    await ref.update({ estado, ...(motivo !== undefined ? { motivo } : {}), actualizadoEn: FieldValue.serverTimestamp() });
    logger.info('crm-externo: evento procesado', { tenantId, tipo, estado, ...(motivo !== undefined ? { codigo: motivo } : {}) });
  };

  const ocurridoEn = doc['ocurridoEn'];
  const ocurridoEnMs = ocurridoEn instanceof Timestamp ? ocurridoEn.toMillis() : NaN;
  if (!Number.isFinite(ocurridoEnMs) || d.ahoraMs - ocurridoEnMs > CADUCIDAD_MS) return marcar('caducado');

  const destino = (await db.doc(`tenants/${tenantId}/crmExterno/destino`).get()).data();
  const keyId = destino?.['keyId'];
  const alias = destino?.['alias'];
  if (!destino || destino['activo'] !== true || typeof keyId !== 'string' || !RE_KEY_ID.test(keyId)
    || typeof alias !== 'string' || !RE_ALIAS.test(alias)) return marcar('sin_destino');

  const clave = (await db.doc(`crmClaves/${keyId}`).get()).data();
  if (!clave || clave['tenantId'] !== tenantId) return marcar('clave_ajena');

  const url = urlBaseValida((await db.doc('plataforma/crmExterno').get()).data()?.['urlBase']);
  if (!url.ok) return marcar('sin_destino');

  let ips: string[];
  try { ips = await d.resolverDns(url.host); } catch { ips = []; }
  if (ips.length === 0 || !ips.every((ip) => esDestinoPublico(ip))) return marcar('rechazado', 'destino_privado');

  const telefono = String(doc['telefono'] ?? '');
  if (doc['optInMarketing'] === true) {
    const baja = await db.doc(`tenants/${tenantId}/bajas/wa_${telefono}`).get();
    if (baja.exists) return marcar('superado');
  }

  const secreto = d.secretoDe(alias);
  if (secreto === null) return marcar('sin_secreto');

  const salida: DocumentoDeSalida = {
    tipo: tipo as DocumentoDeSalida['tipo'],
    ocurridoEnMs,
    telefono,
    ...(typeof doc['nombre'] === 'string' ? { nombre: doc['nombre'] } : {}),
    ...(doc['fuente'] === 'whatsapp' || doc['fuente'] === 'meta_ad' ? { fuente: doc['fuente'] } : {}),
    ...(typeof doc['adId'] === 'string' ? { adId: doc['adId'] } : {}),
    ...(doc['noContactar'] === true ? { noContactar: true as const } : {}),
    ...(typeof doc['optInMarketing'] === 'boolean' ? { optInMarketing: doc['optInMarketing'] } : {}),
    ...(doc['motivo'] === 'uso_extendido' ? { motivo: 'uso_extendido' as const } : {}),
  };
  const raw = cuerpoDelEvento(salida, eventId);
  const ts = String(Math.floor(d.ahoraMs / 1000));
  const firma = firmarCrm(secreto, ts, raw);

  let status: number;
  let texto: string;
  try {
    const r = await d.fetch(url.base + RUTA_WEBHOOK, {
      method: 'POST',
      body: raw,
      headers: cabecerasCrm(keyId, ts, firma),
      redirect: 'manual',
      signal: AbortSignal.timeout(TIEMPO_MAXIMO_MS),
    });
    status = r.status;
    texto = await leerHasta(r, TOPE_CUERPO);
  } catch (e) {
    // No se relanza el error crudo de `fetch` (podría llevar la dirección o los datos en su `cause`): solo un código fijo.
    const codigo = String((e as { name?: unknown })?.name ?? 'error_de_red').replace(/[^A-Za-z0-9_]/g, '').slice(0, 40) || 'error_de_red';
    await reintento(ref, tenantId, tipo, eventId, codigo);
    throw new Error(`crm-externo: ${codigo}`);
  }

  const decision = decidirTrasRespuesta(status, texto);
  if ('reintentar' in decision) {
    await reintento(ref, tenantId, tipo, eventId, decision.codigo);
    throw new Error(`crm-externo: ${decision.codigo}`);
  }
  await marcar(decision.final, decision.motivo);
}

async function reintento(
  ref: FirebaseFirestore.DocumentReference, tenantId: string, tipo: string, eventId: string, codigo: string,
): Promise<void> {
  await ref.update({ intentos: FieldValue.increment(1), ultimoCodigo: codigo, actualizadoEn: FieldValue.serverTimestamp() });
  logger.warn('crm-externo: reintento', { tenantId, tipo, estado: 'reintentar', codigo });
}
