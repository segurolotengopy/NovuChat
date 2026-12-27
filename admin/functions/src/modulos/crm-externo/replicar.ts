/**
 * CRM EXTERNO: la pasada horaria que replica la planilla del miniCRM y reintenta la bandeja. Cuelga de
 * `reconciliarEditoresCrm` (la une `ganchos.ts`), DESPUÉS de la reconciliación de editores.
 *
 * Gente y datos por comercio: cada vuelta usa solo el destino, la clave, la hoja y la cuenta de ESE comercio, sin
 * estado compartido. Sin el módulo encendido el costo es UNA consulta. Registro: comercio, conteos y códigos fijos.
 *
 * TIEMPO. La Function tiene 540 s. La pasada se corta a los `PRESUPUESTO_MS` (y nunca después de
 * `LIMITE_DE_LA_FUNCTION_MS` desde el inicio de la invocación); el tiempo que queda se reparte entre los comercios que
 * faltan, y el primero rota cada hora. Lo que no entra queda para la pasada siguiente: el estado se guarda por fila.
 */
import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { tieneModulo, type FichaConCapacidades } from '../../registro.js';
import { TIEMPO_MAXIMO_MS, decidirTrasRespuesta } from './contrato.js';
import { procesarEventoCrm } from './emisor.js';
import { destinoDelComercio, enviarFirmado, type Destino } from './envio.js';
import { ErrorDeHoja, type LectorDeHoja } from './hoja.js';
import {
  COMERCIO_EXCLUIDO, MAX_FILAS_DE_LA_HOJA, cuerpoSincronizado, encabezadosCorrectos, filaParaElCrm, filasPorLetra,
  rangosDe, validarPlanilla, type ConfigPlanilla,
} from './planilla.js';

export const TOPE_POR_PASADA = 150;
export const ESPERA_ENTRE_ENVIOS_MS = 400;
export const PRESUPUESTO_MS = 300_000;
export const LIMITE_DE_LA_FUNCTION_MS = 420_000;
export const TOPE_DE_REINTENTOS = 20;
export const RECHAZOS_SEGUIDOS_MAXIMOS = 5;
export const REPETIR_RECHAZADA_MS = 86_400_000;
export const FALLAS_PARA_AVISAR = 3;
const GUARDAR_CADA = 10;

export interface DepsReplica {
  db: Firestore;
  ahora: () => number;
  esperar: (ms: number) => Promise<void>;
  fetch: typeof fetch;
  resolverDns: (host: string) => Promise<string[]>;
  secretoDe: (alias: string) => string | null;
  /** El lector de la hoja de UN comercio (su cuenta `crm-<tenant>`), o `null` si no se puede armar. */
  lectorDe: (tenantId: string) => LectorDeHoja | null;
  /** El id del archivo a partir del enlace validado del comercio. */
  archivoDeEnlace: (enlace: unknown) => string | null;
}

export interface ResumenDeComercio {
  tenantId: string;
  enviadas: number;
  sinCambios: number;
  omitidas: number;
  rechazadas: number;
  pendientes: number;
  reintentados: number;
  codigo?: string;
}

/** `[rev, huella, rechazadaEnMs?]` por fila. */
type Marcas = Record<string, [number, string, number?]>;

const corto = (hex: string): string => hex.slice(0, 32);

function leerMarcas(crudo: unknown): Marcas {
  if (typeof crudo !== 'string') return {};
  try {
    const m: unknown = JSON.parse(crudo);
    return m !== null && typeof m === 'object' && !Array.isArray(m) ? m as Marcas : {};
  } catch { return {}; }
}

/** Teléfonos con marca de crisis en sus conversaciones (`riesgoEn`, solo la escribe el servidor). */
async function telefonosEnRiesgo(db: Firestore, tenantId: string): Promise<Set<string>> {
  const q = await db.collection(`tenants/${tenantId}/conversaciones`).orderBy('riesgoEn').select('riesgoEn').get();
  return new Set(q.docs.map((x) => x.id.replace(/\D/g, '')));
}

async function reintentarBandeja(d: DepsReplica, tenantId: string, plazo: number): Promise<number> {
  const q = await d.db.collection(`tenants/${tenantId}/salidaCrm`).where('porReintentar', '==', true).limit(TOPE_DE_REINTENTOS).get();
  let hechos = 0;
  for (const doc of q.docs) {
    if (d.ahora() + ESPERA_ENTRE_ENVIOS_MS + TIEMPO_MAXIMO_MS > plazo) break;
    await d.esperar(ESPERA_ENTRE_ENVIOS_MS);
    try {
      await procesarEventoCrm({
        db: d.db, tenantId, eventId: doc.id, ahoraMs: d.ahora(), fetch: d.fetch, resolverDns: d.resolverDns, secretoDe: d.secretoDe,
      });
      hechos++;
    } catch {
      break; // el CRM no responde: el resto queda para la pasada siguiente
    }
  }
  return hechos;
}

async function replicarPlanilla(
  d: DepsReplica, tenantId: string, config: ConfigPlanilla, destino: Extract<Destino, { ok: true }>,
  plazo: number, r: ResumenDeComercio,
): Promise<void> {
  const configCrm = (await d.db.doc(`tenants/${tenantId}/config/crm`).get()).data();
  if (configCrm?.['activo'] === false) return;
  const archivo = d.archivoDeEnlace((await d.db.doc(`tenants/${tenantId}/enlaces/minicrm`).get()).data()?.['enlaceHoja']);
  const leer = archivo === null ? null : d.lectorDe(tenantId);
  if (archivo === null || leer === null) { r.codigo = 'sin_hoja'; return; }

  // Primero SOLO la fila de encabezados: si alguien movió columnas, no se llega a leer ningún dato.
  const fila = config.filaEncabezados;
  const cabecera = filasPorLetra(config, await leer(archivo, rangosDe(config, fila, fila)))[0];
  if (!encabezadosCorrectos(config, cabecera)) { r.codigo = 'encabezado_cambiado'; return; }
  const filas = filasPorLetra(config, await leer(archivo, rangosDe(config, fila + 1, fila + MAX_FILAS_DE_LA_HOJA)));

  const cruda = typeof configCrm?.['moneda'] === 'string' ? configCrm['moneda'].trim() : '';
  const opciones = {
    moneda: cruda.length >= 1 && cruda.length <= 5 ? cruda : '',
    excluidos: destino.excluidos,
    enRiesgo: await telefonosEnRiesgo(d.db, tenantId),
  };
  const refEstado = d.db.doc(`tenants/${tenantId}/crmExterno/replica`);
  const marcas = leerMarcas((await refEstado.get()).data()?.['datos']);
  let porGuardar = 0;
  const guardar = async (): Promise<void> => {
    if (porGuardar === 0) return;
    await refEstado.set({ datos: JSON.stringify(marcas), actualizadoEn: FieldValue.serverTimestamp() }, { merge: true });
    porGuardar = 0;
  };

  // Dos filas con el mismo ID y teléfono: vale la última de la hoja.
  const listas = new Map<string, Exclude<ReturnType<typeof filaParaElCrm>, { omitida: string }>>();
  for (const cruda_ of filas) {
    const f = filaParaElCrm(tenantId, config, cruda_, opciones);
    if ('omitida' in f) { if (f.omitida !== 'vacia') r.omitidas++; continue; }
    listas.set(f.ref, f);
  }

  let intentos = 0;
  let rechazosSeguidos = 0;
  try {
    for (const f of listas.values()) {
      const clave = corto(f.ref);
      const huella = corto(f.huella);
      const previa = marcas[clave];
      const rechazada = previa?.[2];
      if (previa && previa[1] === huella && (rechazada === undefined || d.ahora() - rechazada < REPETIR_RECHAZADA_MS)) {
        if (rechazada === undefined) r.sinCambios++;
        else r.rechazadas++;
        continue;
      }
      if (r.codigo !== undefined || intentos >= TOPE_POR_PASADA
        || d.ahora() + ESPERA_ENTRE_ENVIOS_MS + TIEMPO_MAXIMO_MS > plazo) { r.pendientes++; continue; }
      if (intentos > 0) await d.esperar(ESPERA_ENTRE_ENVIOS_MS);
      intentos++;
      const rev = previa ? (previa[1] === huella ? previa[0] : previa[0] + 1) : 1;
      const envio = await enviarFirmado(d.fetch, destino, cuerpoSincronizado(tenantId, f, rev, d.ahora()), d.ahora());
      if ('codigo' in envio) { r.codigo = envio.codigo; r.pendientes++; continue; }
      const decision = decidirTrasRespuesta(envio.status, envio.texto);
      if ('reintentar' in decision) { r.codigo = decision.codigo; r.pendientes++; continue; }
      if (decision.final === 'rechazado') {
        // La clave o la dirección no sirven: se detiene el comercio, sin marcar la fila.
        if (envio.status === 401 || envio.status === 403 || (envio.status >= 300 && envio.status < 400)) {
          r.codigo = `http_${envio.status}`; r.pendientes++; continue;
        }
        marcas[clave] = [rev, huella, d.ahora()];
        r.rechazadas++;
        if (++rechazosSeguidos >= RECHAZOS_SEGUIDOS_MAXIMOS) r.codigo = `rechazos_http_${envio.status}`;
      } else {
        marcas[clave] = [rev, huella];
        r.enviadas++;
        rechazosSeguidos = 0;
      }
      if (++porGuardar >= GUARDAR_CADA) await guardar();
    }
  } finally {
    await guardar();
  }
}

/** Cuenta las pasadas seguidas sin avanzar y avisa a la tercera. No escribe si no cambió nada. */
async function anotarFallas(db: Firestore, r: ResumenDeComercio): Promise<void> {
  const ref = db.doc(`tenants/${r.tenantId}/crmExterno/replica`);
  const previas = (await ref.get()).data()?.['fallasSeguidas'];
  const antes = typeof previas === 'number' ? previas : 0;
  const ahora = r.codigo !== undefined && r.enviadas === 0 ? antes + 1 : 0;
  if (ahora !== antes) {
    await ref.set({ fallasSeguidas: ahora, ultimoCodigo: r.codigo ?? '', actualizadoEn: FieldValue.serverTimestamp() }, { merge: true });
  }
  if (ahora >= FALLAS_PARA_AVISAR) {
    logger.error('crm-externo: la réplica de un comercio lleva varias pasadas fallando', {
      tenantId: r.tenantId, codigo: 'replica_fallando', ultimo: r.codigo, pasadas: ahora,
    });
  }
}

async function replicarComercio(d: DepsReplica, tenantId: string, plazo: number): Promise<ResumenDeComercio | null> {
  const r: ResumenDeComercio = { tenantId, enviadas: 0, sinCambios: 0, omitidas: 0, rechazadas: 0, pendientes: 0, reintentados: 0 };
  // Sin destino, no hay nada que hacer (ni reintentos ni hoja).
  const refDestino = await d.db.doc(`tenants/${tenantId}/crmExterno/destino`).get();
  if (refDestino.data()?.['activo'] !== true) return null;
  try {
    r.reintentados = await reintentarBandeja(d, tenantId, plazo);
    const doc = await d.db.doc(`tenants/${tenantId}/crmExterno/planilla`).get();
    if (!doc.exists) return r;
    const config = validarPlanilla(doc.data());
    if (!config) r.codigo = 'planilla_invalida';
    else {
      const destino = await destinoDelComercio(d, tenantId);
      if (!destino.ok) r.codigo = destino.motivo ?? destino.estado;
      else await replicarPlanilla(d, tenantId, config, destino, plazo, r);
    }
  } catch (e) {
    r.codigo = e instanceof ErrorDeHoja ? e.codigo : 'error_interno';
  }
  await anotarFallas(d.db, r);
  return r;
}

export async function replicarTodos(d: DepsReplica, inicioMs: number): Promise<ResumenDeComercio[]> {
  const fichas = await d.db.collection('tenants').where('modulos', 'array-contains', 'crm-externo').get();
  const comercios = fichas.docs.filter((t) => t.get('estado') === 'activo' && !COMERCIO_EXCLUIDO.test(t.id)
    && tieneModulo(t.data() as FichaConCapacidades, 'crm-externo')).map((t) => t.id).sort();
  if (comercios.length === 0) return [];
  const fin = Math.min(d.ahora() + PRESUPUESTO_MS, inicioMs + LIMITE_DE_LA_FUNCTION_MS);
  const primero = Math.floor(d.ahora() / 3_600_000) % comercios.length;
  const enOrden = [...comercios.slice(primero), ...comercios.slice(0, primero)];
  const resumen: ResumenDeComercio[] = [];
  for (const [i, tenantId] of enOrden.entries()) {
    const ahora = d.ahora();
    if (ahora + 2 * TIEMPO_MAXIMO_MS > fin) break;
    try {
      const r = await replicarComercio(d, tenantId, ahora + Math.floor((fin - ahora) / (enOrden.length - i)));
      if (r) {
        resumen.push(r);
        logger.info('crm-externo: pasada de réplica', { ...r });
      }
    } catch {
      logger.error('crm-externo: la réplica de un comercio falló', { tenantId, codigo: 'error_interno' });
    }
  }
  return resumen;
}
