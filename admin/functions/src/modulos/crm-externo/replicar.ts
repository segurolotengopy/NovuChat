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
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { tieneModulo, type FichaConCapacidades } from '../../registro.js';
import { TIEMPO_MAXIMO_MS, VIGENCIA_SALIDA_MS, decidirTrasRespuesta } from './contrato.js';
import { ErrorDeReintento, procesarEventoCrm } from './emisor.js';
import { destinoDelComercio, enviarFirmado, type Destino } from './envio.js';
import { ErrorDeHoja, type LectorDeHoja } from './hoja.js';
import {
  COMERCIO_EXCLUIDO, MAX_FILAS_DE_LA_HOJA, cuerpoSincronizado, encabezadosCorrectos, filaParaElCrm, filasPorLetra,
  rangosDe, validarPlanilla, type ConfigPlanilla, type FilaLista,
} from './planilla.js';

export const TOPE_POR_PASADA = 150;
export const ESPERA_ENTRE_ENVIOS_MS = 400;
export const PRESUPUESTO_MS = 300_000;
export const LIMITE_DE_LA_FUNCTION_MS = 420_000;
export const TOPE_DE_REINTENTOS = 20;
export const RECHAZOS_SEGUIDOS_MAXIMOS = 5;
export const REPETIR_RECHAZADA_MS = 86_400_000;
export const FALLAS_PARA_AVISAR = 3;
export const SEGUIDOS_5XX_MAXIMOS = 5;
/** Un evento sin `estado` (el disparador no corrió o murió) se toma entre estos dos márgenes desde que se creó. */
export const SIN_ESTADO_DESDE_MS = 5 * 60_000;
export const SIN_ESTADO_HASTA_MS = 26 * 3_600_000;
const GUARDAR_CADA = 10;

export interface DepsReplica {
  db: Firestore;
  ahora: () => number;
  esperar: (ms: number) => Promise<void>;
  fetch: typeof fetch;
  resolverDns: (host: string) => Promise<string[]>;
  secretoDe: (keyId: string) => string | null;
  /** El lector de la hoja de UN comercio (su cuenta `crm-<tenant>`), o `null` si no se puede armar. */
  lectorDe: (tenantId: string) => LectorDeHoja | null;
  /** El id del archivo a partir del enlace validado del comercio. */
  archivoDeEnlace: (enlace: unknown) => string | null;
}

/** Solo números y un código fijo. */
export interface ResumenDeComercio {
  tenantId: string;
  enviadas: number;
  sinCambios: number;
  sinId: number;
  sinTelefono: number;
  excluidas: number;
  riesgo: number;
  repetidas: number;
  topeDeFilas: number;
  rechazadas: number;
  /** Filas o eventos que no pasan (4xx o 5xx propios), aunque el resto avance. */
  atascadas: number;
  pendientes: number;
  reintentados: number;
  consentimientosPendientes: number;
  codigo?: string;
}

/** Lo que se sabe de cada fila ya intentada. */
interface Marca {
  r: number;           // revisión del último intento
  h: string;           // huella de lo que se intentó
  n?: 1;               // se envió (o pudo llegar) `no_contactar: true`
  i?: 1;               // envío incierto: se reenvía con otra revisión
  x?: number;          // rechazada (4xx): cuándo
  f?: number;          // falló con 5xx: cuándo
}
type Marcas = Record<string, Marca>;

const corto = (hex: string): string => hex.slice(0, 32);

function leerMarcas(crudo: unknown): Marcas {
  if (typeof crudo !== 'string') return {};
  try {
    const m: unknown = JSON.parse(crudo);
    return m !== null && typeof m === 'object' && !Array.isArray(m) ? m as Marcas : {};
  } catch { return {}; }
}

/** Los teléfonos de los documentos `wa_<teléfono>` de una consulta (no se trae ningún campo). */
async function telefonos(q: FirebaseFirestore.Query): Promise<Set<string>> {
  return new Set((await q.select().get()).docs.map((x) => x.id.replace(/\D/g, '')));
}

async function reintentarBandeja(d: DepsReplica, tenantId: string, plazo: number, r: ResumenDeComercio): Promise<void> {
  const bandeja = d.db.collection(`tenants/${tenantId}/salidaCrm`);
  const marcados = await bandeja.where('porReintentar', '==', true).limit(200).get();
  // `vence` = creación + la vigencia: sirve de fecha de alta sin escribir nada más en la ingesta.
  const ahora = d.ahora();
  const recientes = await bandeja.where('vence', '>', Timestamp.fromMillis(ahora - SIN_ESTADO_HASTA_MS + VIGENCIA_SALIDA_MS)).limit(500).get();
  const candidatos = new Map(marcados.docs.map((x) => [x.id, x.data()]));
  for (const x of recientes.docs) {
    const vence = x.get('vence') as Timestamp;
    if (x.get('estado') === undefined && vence.toMillis() - VIGENCIA_SALIDA_MS <= ahora - SIN_ESTADO_DESDE_MS) candidatos.set(x.id, x.data());
  }
  r.consentimientosPendientes = [...candidatos.values()].filter((x) => x['tipo'] === 'consent.updated').length;
  // Primero lo que menos veces falló: un evento que siempre da 500 no tapa a los de atrás.
  const veces = (x: Record<string, unknown>): number => (typeof x['intentos'] === 'number' ? x['intentos'] : 0);
  const enOrden = [...candidatos].sort(([, a], [, b]) => veces(a) - veces(b)).slice(0, TOPE_DE_REINTENTOS);
  let seguidos = 0;
  for (const [eventId, datos] of enOrden) {
    if (d.ahora() + ESPERA_ENTRE_ENVIOS_MS + TIEMPO_MAXIMO_MS > plazo) break;
    await d.esperar(ESPERA_ENTRE_ENVIOS_MS);
    try {
      await procesarEventoCrm({
        db: d.db, tenantId, eventId, ahoraMs: d.ahora(), fetch: d.fetch, resolverDns: d.resolverDns, secretoDe: d.secretoDe,
      });
      r.reintentados++;
      seguidos = 0;
      if (datos['tipo'] === 'consent.updated') r.consentimientosPendientes--;
    } catch (e) {
      r.atascadas++;
      // Un 5xx es de ESE evento: se sigue, hasta varios seguidos. 429, red o DNS detienen al comercio.
      if (!(e instanceof ErrorDeReintento) || !/^http_5/.test(e.codigo) || ++seguidos >= SEGUIDOS_5XX_MAXIMOS) break;
    }
  }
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
  const completa = filas.length < MAX_FILAS_DE_LA_HOJA;
  if (!completa) {
    r.topeDeFilas = 1;
    logger.warn('crm-externo: la hoja llegó al tope de filas que se leen', { tenantId, codigo: 'tope_de_filas' });
  }

  const cruda = typeof configCrm?.['moneda'] === 'string' ? configCrm['moneda'].trim() : '';
  const comercio = d.db.collection(`tenants/${tenantId}/conversaciones`);
  // Solo los documentos marcados, nunca todas las conversaciones.
  const conBaja = await telefonos(d.db.collection(`tenants/${tenantId}/bajas`));
  for (const t of await telefonos(comercio.where('noContactar', '==', true))) conBaja.add(t);
  const opciones = {
    moneda: cruda.length >= 1 && cruda.length <= 5 ? cruda : '',
    excluidos: destino.excluidos,
    enRiesgo: await telefonos(comercio.orderBy('riesgoEn')),
    noContactar: conBaja,
  };
  const refEstado = d.db.doc(`tenants/${tenantId}/crmExterno/replica`);
  const estado = (await refEstado.get()).data();
  const marcas = leerMarcas(estado?.['datos']);
  let revBase = typeof estado?.['revBase'] === 'number' ? estado['revBase'] : 0;
  let porGuardar = 0;
  const guardar = async (): Promise<void> => {
    if (porGuardar === 0) return;
    await refEstado.set({ datos: JSON.stringify(marcas), revBase, actualizadoEn: FieldValue.serverTimestamp() }, { merge: true });
    porGuardar = 0;
  };

  // Dos filas con el mismo ID y teléfono: vale la última de la hoja.
  const listas = new Map<string, FilaLista>();
  const presentes = new Set<string>();
  for (const cruda_ of filas) {
    const f = filaParaElCrm(tenantId, config, cruda_, opciones);
    if ('omitida' in f) {
      if ('ref' in f) presentes.add(corto(f.ref));
      if (f.omitida === 'sin_id') r.sinId++;
      else if (f.omitida === 'sin_telefono') r.sinTelefono++;
      else if (f.omitida === 'excluida') r.excluidas++;
      else if (f.omitida === 'riesgo') r.riesgo++;
      continue;
    }
    if (listas.has(f.ref)) r.repetidas++;
    listas.set(f.ref, f);
    presentes.add(corto(f.ref));
  }
  const conteos = {
    sin_id: r.sinId, sin_telefono: r.sinTelefono, excluidas: r.excluidas, riesgo: r.riesgo,
    repetidas: r.repetidas, tope_de_filas: r.topeDeFilas,
  };
  const previos = (estado?.['conteos'] ?? {}) as Record<string, unknown>;
  if (Object.entries(conteos).some(([k, v]) => previos[k] !== v)) await refEstado.set({ conteos }, { merge: true });

  // Lo que ya falló con 5xx va al final: no tapa a las demás.
  const enOrden = [...listas.values()].sort((a, b) => (marcas[corto(a.ref)]?.f ?? 0) - (marcas[corto(b.ref)]?.f ?? 0));
  let intentos = 0;
  let rechazosSeguidos = 0;
  let fallosSeguidos = 0;
  try {
    for (const f of enOrden) {
      const clave = corto(f.ref);
      const huella = corto(f.huella);
      const previa = marcas[clave];
      if (previa && !previa.i && previa.h === huella && (previa.x === undefined || d.ahora() - previa.x < REPETIR_RECHAZADA_MS)) {
        if (previa.x === undefined) r.sinCambios++;
        else r.rechazadas++;
        continue;
      }
      if (r.codigo !== undefined || intentos >= TOPE_POR_PASADA
        || d.ahora() + ESPERA_ENTRE_ENVIOS_MS + TIEMPO_MAXIMO_MS > plazo) { r.pendientes++; continue; }
      if (intentos > 0) await d.esperar(ESPERA_ENTRE_ENVIOS_MS);
      intentos++;
      const rev = !previa ? revBase + 1 : previa.i || previa.h !== huella ? previa.r + 1 : previa.r;
      const marcada = f.contact['no_contactar'] === true;
      // La marca se quitó y antes se había enviado: se desdice una vez.
      const envio_ = !marcada && previa?.n ? { ...f, contact: { ...f.contact, no_contactar: false } } : f;
      const pudoLlegar = marcada || previa?.n === 1;
      const envio = await enviarFirmado(d.fetch, destino, cuerpoSincronizado(tenantId, envio_, rev, d.ahora()), d.ahora());
      const incierta: Marca = { r: rev, h: huella, i: 1, ...(pudoLlegar ? { n: 1 as const } : {}) };
      if ('codigo' in envio) {
        // Sin conexión por la dirección no salió nada; un corte o una espera agotada deja la duda.
        if (envio.codigo !== 'DestinoPrivado' && envio.codigo !== 'DnsSinRespuesta') { marcas[clave] = incierta; porGuardar++; }
        r.codigo = envio.codigo; r.pendientes++; continue;
      }
      const decision = decidirTrasRespuesta(envio.status, envio.texto);
      if ('reintentar' in decision) {
        r.pendientes++;
        if (envio.status < 500) { r.codigo = decision.codigo; continue; }
        marcas[clave] = { ...incierta, f: d.ahora() };
        if (++fallosSeguidos >= SEGUIDOS_5XX_MAXIMOS) r.codigo = `seguidos_http_${envio.status}`;
      } else if (decision.final === 'rechazado') {
        // La clave o la dirección no sirven: se detiene el comercio, sin marcar la fila.
        if (envio.status === 401 || envio.status === 403 || (envio.status >= 300 && envio.status < 400)) {
          r.codigo = `http_${envio.status}`; r.pendientes++; continue;
        }
        marcas[clave] = { r: rev, h: huella, x: d.ahora(), ...(previa?.n ? { n: 1 as const } : {}) };
        r.rechazadas++;
        if (++rechazosSeguidos >= RECHAZOS_SEGUIDOS_MAXIMOS) r.codigo = `rechazos_http_${envio.status}`;
      } else {
        marcas[clave] = { r: rev, h: huella, ...(marcada ? { n: 1 as const } : {}) };
        r.enviadas++;
        rechazosSeguidos = 0;
        fallosSeguidos = 0;
      }
      if (++porGuardar >= GUARDAR_CADA) await guardar();
    }
    r.atascadas += [...listas.values()].filter((f) => { const m = marcas[corto(f.ref)]; return m?.f !== undefined || m?.x !== undefined; }).length;
    // Se olvida lo que ya no está en la hoja, solo tras una lectura completa y sin errores. Se conserva lo que tiene
    // un «no contactar» enviado; la revisión de partida sube, así una fila que vuelve no repite un `event_id`.
    if (completa && r.codigo === undefined) {
      for (const [clave, m] of Object.entries(marcas)) {
        if (presentes.has(clave) || m.n) continue;
        revBase = Math.max(revBase, m.r);
        delete marcas[clave];
        porGuardar++;
      }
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
  const ahora = (r.codigo !== undefined && r.enviadas === 0) || r.atascadas > 0 ? antes + 1 : 0;
  if (ahora !== antes) {
    await ref.set({ fallasSeguidas: ahora, ultimoCodigo: r.codigo ?? (r.atascadas > 0 ? 'filas_atascadas' : ''), actualizadoEn: FieldValue.serverTimestamp() }, { merge: true });
  }
  if (ahora >= FALLAS_PARA_AVISAR) {
    logger.error('crm-externo: la réplica de un comercio lleva varias pasadas fallando', {
      tenantId: r.tenantId, codigo: 'replica_fallando', ultimo: r.codigo ?? 'filas_atascadas', pasadas: ahora,
    });
  }
}

async function replicarComercio(d: DepsReplica, tenantId: string, plazo: number): Promise<ResumenDeComercio | null> {
  const r: ResumenDeComercio = {
    tenantId, enviadas: 0, sinCambios: 0, sinId: 0, sinTelefono: 0, excluidas: 0, riesgo: 0, repetidas: 0, topeDeFilas: 0,
    rechazadas: 0, atascadas: 0, pendientes: 0, reintentados: 0, consentimientosPendientes: 0,
  };
  // Sin destino, no hay nada que hacer (ni reintentos ni hoja).
  const refDestino = await d.db.doc(`tenants/${tenantId}/crmExterno/destino`).get();
  if (refDestino.data()?.['activo'] !== true) return null;
  try {
    await reintentarBandeja(d, tenantId, plazo, r);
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
