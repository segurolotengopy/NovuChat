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
import { randomUUID } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue, Timestamp, type DocumentReference } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { tieneModulo, type FichaConCapacidades } from '../../registro.js';
import {
  MOTIVO_SUPRIMIDO, TIEMPO_MAXIMO_MS, VIGENCIA_SALIDA_MS, decidirTrasRespuesta, horarioDelLote, huellaDeTelefono, idDeEvento,
  nombreSaneado,
} from './contrato.js';
import { documentoDeSalida } from './salida.js';
import { ErrorDeReintento, procesarEventoCrm } from './emisor.js';
import { ESPERA_ENTRE_ENVIOS_MS, destinoDelComercio, enviarFirmado, type Destino } from './envio.js';
import { ErrorDeHoja, type LectorDeHoja } from './hoja.js';
import {
  COMERCIO_EXCLUIDO, MAX_FILAS_DE_LA_HOJA, cuerpoSincronizado, encabezadosCorrectos, filaParaElCrm, filasPorLetra,
  conNoContactar, rangosDe, validarPlanilla, type ConfigPlanilla, type FilaLista,
} from './planilla.js';
import { CAMPO_SIN_PEDIDO, pidioNoContactar } from './pedidoDeBaja.js';
import {
  abrirRetiros, cerrarTotales, revisarPendientes, sinRetiros, type OpcionesDeRetiro, type Retiros,
} from './retiros.js';

export const TOPE_POR_PASADA = 150;
export const PRESUPUESTO_MS = 300_000;
export const LIMITE_DE_LA_FUNCTION_MS = 420_000;
export const TOPE_DE_REINTENTOS = 20;
export const RECHAZOS_SEGUIDOS_MAXIMOS = 5;
export const REPETIR_RECHAZADA_MS = 86_400_000;
export const FALLAS_PARA_AVISAR = 3;
export const SEGUIDOS_5XX_MAXIMOS = 5;
/** Con menos fallas que estas, una baja conserva su prioridad. */
export const FALLAS_CON_PRIORIDAD = 3;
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
  /** Avisa a una persona que hay retiros trabados: recibe solo cuántos. */
  avisarViejos?: (cuantos: number) => Promise<void>;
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
  n?: number;          // cuándo se envió (o pudo llegar) `no_contactar: true`
  p?: string;          // huella del teléfono, mientras haya `n`
  i?: 1;               // envío incierto: se reenvía con otra revisión
  e?: 1;               // el CRM la aceptó, o pudo llegarle, alguna vez
  x?: number;          // rechazada (4xx): cuándo
  f?: number;          // falló (5xx, corte o espera agotada): cuándo
  k?: number;          // fallas seguidas
  s?: 1;               // el CRM no la aplicó: ya no guarda ese contacto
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

/**
 * Red de respaldo: la consola quita `noContactarSinPedido` al tocar la casilla, pero una pestaña con la versión anterior no.
 * Con «No contactar» apagado, el campo sobra. Si el documento cambió después de leerlo, o falla, lo ve la próxima pasada.
 */
async function olvidarApagadas(tenantId: string, conversaciones: FirebaseFirestore.CollectionReference): Promise<void> {
  const apagadas = await conversaciones.where('noContactar', '==', false).select(CAMPO_SIN_PEDIDO).get();
  for (const x of apagadas.docs) {
    if (x.get(CAMPO_SIN_PEDIDO) === undefined) continue;
    try {
      await x.ref.update({ [CAMPO_SIN_PEDIDO]: FieldValue.delete() }, { lastUpdateTime: x.updateTime });
    } catch {
      logger.warn('crm-externo: una marca apagada queda para la próxima pasada', { tenantId, codigo: 'marca_sin_quitar' });
    }
  }
}

async function reintentarBandeja(d: DepsReplica, tenantId: string, plazo: number, r: ResumenDeComercio): Promise<void> {
  const bandeja = d.db.collection(`tenants/${tenantId}/salidaCrm`);
  const marcados = await bandeja.where('porReintentar', '==', true).limit(200).get();
  // Los consentimientos pendientes se piden además aparte: el tope de arriba no los deja fuera.
  const consentimientos = await bandeja.where('porReintentar', '==', true).where('tipo', '==', 'consent.updated').limit(200).get();
  // `vence` = creación + la vigencia: sirve de fecha de alta sin escribir nada más en la ingesta.
  const ahora = d.ahora();
  const recientes = await bandeja.where('vence', '>', Timestamp.fromMillis(ahora - SIN_ESTADO_HASTA_MS + VIGENCIA_SALIDA_MS)).limit(500).get();
  const candidatos = new Map([...marcados.docs, ...consentimientos.docs].map((x) => [x.id, x.data()]));
  for (const x of recientes.docs) {
    const vence = x.get('vence') as Timestamp;
    if (x.get('estado') === undefined && vence.toMillis() - VIGENCIA_SALIDA_MS <= ahora - SIN_ESTADO_DESDE_MS) candidatos.set(x.id, x.data());
  }
  r.consentimientosPendientes = [...candidatos.values()].filter((x) => x['tipo'] === 'consent.updated').length;
  // Primero las bajas nuevas o con pocas fallas; el resto por intentos: una que siempre falla no deja sin salir a nadie.
  const sinPermiso = (x: Record<string, unknown>): number => (x['tipo'] === 'consent.updated' && x['optInMarketing'] !== true ? 0 : 1);
  const veces = (x: Record<string, unknown>): number => (typeof x['intentos'] === 'number' ? x['intentos'] : 0);
  const atras = (x: Record<string, unknown>): number => (sinPermiso(x) === 0 && veces(x) < FALLAS_CON_PRIORIDAD ? 0 : 1);
  const enOrden = [...candidatos].sort(([, a], [, b]) => atras(a) - atras(b) || veces(a) - veces(b) || sinPermiso(a) - sinPermiso(b))
    .slice(0, TOPE_DE_REINTENTOS);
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
  plazo: number, r: ResumenDeComercio, retiros: Retiros,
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
  // Las que solo pasaron a una persona (`noContactarSinPedido`) no son una baja del cliente.
  for (const x of (await comercio.where('noContactar', '==', true).select('noContactar', CAMPO_SIN_PEDIDO).get()).docs) {
    if (pidioNoContactar(x.data())) conBaja.add(x.id.replace(/\D/g, ''));
  }
  await olvidarApagadas(tenantId, comercio);
  const opciones = {
    moneda: cruda.length >= 1 && cruda.length <= 5 ? cruda : '',
    excluidos: destino.excluidos,
    enRiesgo: retiros.enRiesgo ?? await telefonos(comercio.orderBy('riesgoEn')),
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

  // Dos filas con el mismo ID y teléfono: vale la última de la hoja, sea cual sea su estado.
  const porRef = new Map<string, Record<string, unknown>>();
  for (const cruda_ of filas) {
    const f = filaParaElCrm(tenantId, config, cruda_, opciones);
    if ('ref' in f) {
      const t = 'contact' in f ? String(f.contact['phone_e164']).replace(/\D/g, '') : f.omitida === 'riesgo' ? f.telefono : null;
      if (t !== null && retiros.retirado(t) && !retiros.espera(t)) { retiros.totales.filasRetenidas++; continue; }
      if (porRef.has(f.ref)) r.repetidas++;
      porRef.set(f.ref, cruda_);
    } else if (f.omitida === 'sin_id') r.sinId++;
    else if (f.omitida === 'sin_telefono') r.sinTelefono++;
  }
  // El riesgo y el «no contactar» valen por TELÉFONO: lo que diga una fila vale para todas las suyas.
  const presentes = new Set<string>();
  const enRiesgo = new Set(opciones.enRiesgo);
  const refsDe = new Map<string, string[]>();
  for (const [ref, cruda_] of porRef) {
    presentes.add(corto(ref));
    const f = filaParaElCrm(tenantId, config, cruda_, opciones);
    if (!('omitida' in f)) {
      const t = String(f.contact['phone_e164']).replace(/\D/g, '');
      if (f.contact['no_contactar'] === true) conBaja.add(t);
      refsDe.set(t, [...(refsDe.get(t) ?? []), ref]);
    } else if (f.omitida === 'riesgo') {
      enRiesgo.add(f.telefono);
      if (f.noContactar) conBaja.add(f.telefono);
      refsDe.set(f.telefono, [...(refsDe.get(f.telefono) ?? []), ref]);
    }
  }
  // Lo que ya salió por filas también cuenta como copiado; con eso, se vuelve a mirar qué falta retirar.
  const aprender = (): void => {
    if (!retiros.activo) return;
    const pudoSalir = (m: Marca | undefined): boolean => m !== undefined && !m.s && Boolean(m.e || m.i);
    for (const [t, refs] of refsDe) if (refs.some((ref) => pudoSalir(marcas[corto(ref)]))) retiros.copiado(huellaDeTelefono(tenantId, t));
    for (const m of Object.values(marcas)) if (m.p && pudoSalir(m)) retiros.copiado(m.p);
  };
  aprender();
  await retiros.anotar();
  await retiros.guardar(); // antes de anotar una baja: el emisor mira esta constancia
  const listas = new Map<string, FilaLista>();
  for (const [ref, cruda_] of porRef) {
    const f = filaParaElCrm(tenantId, config, cruda_, { ...opciones, enRiesgo });
    if (!('omitida' in f)) listas.set(ref, f);
    else if (f.omitida === 'excluida') r.excluidas++;
    else if (f.omitida === 'riesgo') r.riesgo++;
  }
  const conteos = {
    sin_id: r.sinId, sin_telefono: r.sinTelefono, excluidas: r.excluidas, riesgo: r.riesgo,
    repetidas: r.repetidas, tope_de_filas: r.topeDeFilas,
  };
  const previos = (estado?.['conteos'] ?? {}) as Record<string, unknown>;
  if (Object.entries(conteos).some(([k, v]) => previos[k] !== v)) await refEstado.set({ conteos }, { merge: true });

  // `falsoEn[teléfono]` = cuándo se intentó decir `no_contactar: false`. Todo lo anterior a ese instante (una marca de
  // fila o un evento de la bandeja) deja de probar que el CRM sabe de la baja: ante la duda se vuelve a decir `true`.
  const falsoEn: Record<string, number> = { ...(estado?.['falsoEn'] as Record<string, number> | undefined) };
  const huellaTel = (t: string): string => huellaDeTelefono(tenantId, t);
  const desde = (t: string): number => falsoEn[huellaTel(t)] ?? 0;
  const guardarFalsos = (): Promise<unknown> => refEstado.set({ falsoEn }, { mergeFields: ['falsoEn'] });
  /** La fila prueba que el CRM sabe: un `true` confirmado y posterior a todo `false`. */
  const sabe = (m: Marca | undefined, t: string): boolean => m !== undefined && !m.i && (m.n ?? 0) > desde(t);

  // Eventos `noContactar` de la bandeja. `avisados`: pudieron llegar y todavía no se desdijeron (`desdicho` se anota solo
  // cuando ya terminaron: uno pendiente puede entregar su `true` después). `cubiertos`: llevan la baja actual.
  const bandeja = d.db.collection(`tenants/${tenantId}/salidaCrm`);
  const avisados = new Map<string, DocumentReference[]>();
  const conEvento = new Set<string>();
  const cubiertos = new Map<string, number>();
  const llegados = new Set<string>(); // con un evento que ya llegó y lleva la baja actual
  for (const x of (await bandeja.where('noContactar', '==', true).get()).docs) {
    const t = String(x.get('telefono'));
    conEvento.add(huellaTel(t));
    const estadoDelEvento = x.get('estado') as string | undefined;
    const entregado = estadoDelEvento === 'enviado' || estadoDelEvento === 'duplicado';
    const ocurrido = (x.get('ocurridoEn') as Timestamp | undefined)?.toMillis() ?? 0;
    const enCamino = estadoDelEvento === undefined
      && (x.get('porReintentar') === true || ocurrido > d.ahora() - SIN_ESTADO_HASTA_MS);
    if ((entregado || enCamino) && ocurrido > desde(t)) cubiertos.set(t, ocurrido);
    if (entregado && ocurrido > desde(t)) llegados.add(t);
    if ((!entregado && x.get('pudoLlegar') !== true) || x.get('desdicho') === true) continue;
    avisados.set(t, [...(avisados.get(t) ?? []), ...(estadoDelEvento !== undefined ? [x.ref] : [])]);
  }
  // Una fila que no sale, pero cuyo contacto el CRM ya tiene: la baja viaja como un `consent.updated` común.
  for (const [t, refs] of refsDe) {
    if (!enRiesgo.has(t) || !conBaja.has(t)) continue;
    // Con un retiro en camino, la baja sale igual mientras espera su lote; pero solo si consta la copia: no crea el contacto.
    if ((retiros.protegidos.has(t) || retiros.espera(t)) && !retiros.consta(t)) continue;
    const claves = refs.map((ref) => corto(ref));
    const conMarca = claves.filter((c) => marcas[c]?.e || marcas[c]?.i);
    // Tras intentar un `false`, el CRM pudo recibirlo aunque ninguna marca llegara a guardarse.
    const enviadas = conMarca.length > 0 || !desde(t) ? conMarca : claves;
    if (enviadas.length === 0 || enviadas.some((c) => sabe(marcas[c], t))) continue;
    const cuando = cubiertos.get(t) ?? d.ahora();
    if (!cubiertos.has(t)) {
      const nombre = nombreSaneado((await comercio.doc(`wa_${t}`).get()).data()?.['nombreContacto']);
      const eventId = idDeEvento(tenantId, 'consent.updated', t, `nc:${randomUUID()}`);
      await bandeja.doc(eventId).create(documentoDeSalida({
        eventId, tipo: 'consent.updated', ocurridoEnMs: cuando, venceMs: cuando + VIGENCIA_SALIDA_MS, telefono: t,
        noContactar: true, ...(nombre !== undefined ? { nombre } : {}),
      }));
    }
    // Queda anotado aunque el evento venza; al volver a salir, la fila va entera con otra revisión. Cierta solo si
    // el evento ya llegó: mientras tanto da fe el propio evento, y si se abandona se vuelve a decir.
    const i = llegados.has(t) ? undefined : 1;
    for (const c of enviadas) {
      if (marcas[c]?.n === cuando && marcas[c]?.i === i) continue;
      marcas[c] = { r: marcas[c]?.r ?? revBase, h: '', e: 1, n: cuando, p: huellaTel(t), ...(i ? { i } : {}) };
      porGuardar++;
    }
  }
  const telefonoDe = (f: FilaLista): string => String(f.contact['phone_e164']).replace(/\D/g, '');
  const marcada = (f: FilaLista): boolean => f.contact['no_contactar'] === true;
  /** Ya no está marcada, pero al CRM se le dijo (o pudo llegarle) que sí. */
  const porDesdecir = (f: FilaLista): boolean => !marcada(f) && (Boolean(marcas[corto(f.ref)]?.n) || avisados.has(telefonoDe(f)));
  const cambio = (f: FilaLista): boolean => porDesdecir(f) || (marcada(f) && !sabe(marcas[corto(f.ref)], telefonoDe(f)));
  // Lo que ya falló va al final: no tapa a las demás. Delante, las filas cuyo «no contactar» cambió, y una así
  // conserva su prioridad en sus primeras fallas.
  const orden = (f: FilaLista): [number, number, number] => {
    const m = marcas[corto(f.ref)];
    const primero = cambio(f);
    const atras = m?.f !== undefined && !(primero && (m.k ?? 1) < FALLAS_CON_PRIORIDAD);
    return [atras ? 1 : 0, primero ? 0 : 1, m?.f ?? 0];
  };
  const enOrden = [...listas.values()].map((f) => [orden(f), f] as const)
    .sort(([a], [b]) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]).map(([, f]) => f);
  let intentos = 0;
  let rechazosSeguidos = 0;
  let fallosSeguidos = 0;
  try {
    for (let f of enOrden) {
      const clave = corto(f.ref);
      let huella = corto(f.huella);
      const previa = marcas[clave];
      if (previa && !previa.i && previa.h === huella
        && (previa.x !== undefined ? d.ahora() - previa.x < REPETIR_RECHAZADA_MS
          : marcada(f) ? sabe(previa, telefonoDe(f)) : !avisados.has(telefonoDe(f)))) {
        if (previa.x === undefined) r.sinCambios++;
        else r.rechazadas++;
        continue;
      }
      if (r.codigo !== undefined || intentos >= TOPE_POR_PASADA
        || d.ahora() + ESPERA_ENTRE_ENVIOS_MS + TIEMPO_MAXIMO_MS > plazo) { r.pendientes++; continue; }
      if (intentos > 0) await d.esperar(ESPERA_ENTRE_ENVIOS_MS);
      // Justo antes de enviar se releen la conversación y la baja: pudo entrar en riesgo o darse de baja en la pasada.
      const tel = telefonoDe(f);
      const [baja, conversacion] = await d.db.getAll(d.db.doc(`tenants/${tenantId}/bajas/wa_${tel}`), comercio.doc(`wa_${tel}`));
      if (conversacion!.data()?.['riesgoEn']) { r.pendientes++; continue; } // la próxima pasada la trata como tal
      if (!marcada(f) && (baja!.exists || pidioNoContactar(conversacion!.data()))) {
        f = conNoContactar(f, true);
        huella = corto(f.huella);
      }
      intentos++;
      // Todo reenvío sube la revisión, también el de una rechazada a las 24 h.
      const rev = previa ? previa.r + 1 : revBase + 1;
      const desdecir = porDesdecir(f);
      const salio = previa?.e === 1 || previa?.i === 1 ? { e: 1 as const } : {};
      const envio_ = desdecir ? conNoContactar(f, false) : f;
      const fallo = { f: d.ahora(), k: (previa?.k ?? 0) + 1 };
      const cuando = d.ahora();
      // Se anota ANTES de enviar: si el proceso muere o la respuesta se pierde, ya consta que pudo llegar un `false`.
      if (desdecir) { falsoEn[huellaTel(tel)] = cuando; await guardarFalsos(); }
      await retiros.porSalir(tel);
      const envio = await enviarFirmado(d.fetch, destino, cuerpoSincronizado(tenantId, envio_, rev, cuando), cuando);
      // La marca de un `true` lleva su instante; la de un `false` conserva el anterior: hay que seguir desdiciendo.
      const n = marcada(f) ? cuando : previa?.n ?? (desdecir ? 1 : 0);
      const conN = n ? { n, p: huellaTel(tel) } : {};
      const incierta: Marca = { r: rev, h: huella, i: 1, e: 1, ...conN };
      if ('codigo' in envio) {
        // Sin conexión por la dirección no salió nada; un corte o una espera agotada deja la duda.
        // Además, va al final en la pasada siguiente y cuenta como atascada.
        if (envio.codigo !== 'DestinoPrivado' && envio.codigo !== 'DnsSinRespuesta') { marcas[clave] = { ...incierta, ...fallo }; porGuardar++; }
        r.codigo = envio.codigo; r.pendientes++; continue;
      }
      const decision = decidirTrasRespuesta(envio.status, envio.texto);
      if ('reintentar' in decision) {
        r.pendientes++;
        if (envio.status < 500) { r.codigo = decision.codigo; continue; }
        marcas[clave] = { ...incierta, ...fallo };
        if (++fallosSeguidos >= SEGUIDOS_5XX_MAXIMOS) r.codigo = `seguidos_http_${envio.status}`;
      } else if (decision.final === 'rechazado') {
        // La clave o la dirección no sirven: se detiene el comercio, sin marcar la fila.
        if (envio.status === 401 || envio.status === 403 || (envio.status >= 300 && envio.status < 400)) {
          r.codigo = `http_${envio.status}`; r.pendientes++; continue;
        }
        const antes = previa?.n ?? (desdecir ? 1 : 0);
        marcas[clave] = { r: rev, h: huella, x: d.ahora(), ...salio, ...(antes ? { n: antes, p: huellaTel(tel) } : {}) };
        r.rechazadas++;
        if (++rechazosSeguidos >= RECHAZOS_SEGUIDOS_MAXIMOS) r.codigo = `rechazos_http_${envio.status}`;
      } else {
        // `duplicado` no dice cuándo se aplicó: tras un `false`, ese `true` no prueba nada y sale con otra revisión.
        const vieja = decision.final === 'duplicado' && desde(tel) > 0;
        const suprimida = decision.motivo === MOTIVO_SUPRIMIDO;
        marcas[clave] = {
          r: rev, h: huella, e: 1, ...(marcada(f) ? { ...conN, ...(vieja ? { i: 1 as const } : {}) } : {}), ...(suprimida ? { s: 1 as const } : {}),
        };
        if (suprimida) retiros.totales.suprimidas++;
        if (desdecir) {
          await Promise.all((avisados.get(tel) ?? []).map((ref) => ref.update({ desdicho: true }).catch(() => {})));
        }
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
      // `falsoEn` se borra cuando ni un evento de la bandeja ni las filas del teléfono lo necesitan.
      const sinConstancia = new Set([...refsDe]
        .filter(([, refs]) => !refs.some((ref) => marcas[corto(ref)]?.e || marcas[corto(ref)]?.i)).map(([t]) => huellaTel(t)));
      const sobran = Object.entries(falsoEn).filter(([h, ms]) => !conEvento.has(h) && !sinConstancia.has(h)
        && !Object.values(marcas).some((m) => m.p === h && (m.n ?? 0) < ms));
      for (const [h] of sobran) delete falsoEn[h];
      // Primero las marcas: si el proceso muere en medio, sobra un `falsoEn`, no una marca vieja sin él.
      if (sobran.length > 0) { await guardar(); await guardarFalsos(); }
    }
  } finally {
    aprender();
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

async function replicarComercio(d: DepsReplica, tenantId: string, plazo: number, retiro: OpcionesDeRetiro): Promise<ResumenDeComercio | null> {
  const r: ResumenDeComercio = {
    tenantId, enviadas: 0, sinCambios: 0, sinId: 0, sinTelefono: 0, excluidas: 0, riesgo: 0, repetidas: 0, topeDeFilas: 0,
    rechazadas: 0, atascadas: 0, pendientes: 0, reintentados: 0, consentimientosPendientes: 0,
  };
  // Sin destino, no hay nada que hacer (ni reintentos ni hoja).
  const refDestino = await d.db.doc(`tenants/${tenantId}/crmExterno/destino`).get();
  if (refDestino.data()?.['activo'] !== true) return null;
  let retiros: Retiros | null = null;
  try {
    // Antes que nada: los retiros. Lo que aquí se anote ya no sale por la bandeja ni por la hoja.
    retiros = await abrirRetiros(d, tenantId, retiro, plazo);
    await retiros.anotar();
    await retiros.enviar();
    await reintentarBandeja(d, tenantId, plazo, r);
    const doc = await d.db.doc(`tenants/${tenantId}/crmExterno/planilla`).get();
    const config = validarPlanilla(doc.data());
    if (!doc.exists) return r;
    if (!config) r.codigo = 'planilla_invalida';
    else {
      const destino = await destinoDelComercio(d, tenantId);
      if (!destino.ok) r.codigo = destino.motivo ?? destino.estado;
      else await replicarPlanilla(d, tenantId, config, destino, plazo, r, retiros);
    }
  } catch (e) {
    r.codigo = e instanceof ErrorDeHoja ? e.codigo : 'error_interno';
  } finally {
    await retiros?.guardar().catch(() => { retiro.totales.porCodigo['copiados_sin_guardar'] = 1; });
  }
  await anotarFallas(d.db, r);
  return r;
}

export async function replicarTodos(d: DepsReplica, inicioMs: number): Promise<ResumenDeComercio[]> {
  // Antes de nada y sin mirar el módulo: un comercio desconectado también puede tener retiros pendientes.
  const revision = await revisarPendientes(d.db, d.ahora());
  if (revision && revision.viejos > 0) {
    await d.avisarViejos?.(revision.viejos).catch(() => { logger.error('crm-externo: no se pudo avisar de los retiros pendientes', { codigo: 'aviso_fallido' }); });
  }
  const fichas = await d.db.collection('tenants').where('modulos', 'array-contains', 'crm-externo').get();
  const comercios = fichas.docs.filter((t) => t.get('estado') === 'activo' && !COMERCIO_EXCLUIDO.test(t.id)
    && tieneModulo(t.data() as FichaConCapacidades, 'crm-externo')).map((t) => t.id).sort();
  if (comercios.length === 0) return [];
  const plataforma = (await d.db.doc('plataforma/crmExterno').get()).data();
  const retiro: OpcionesDeRetiro = { activo: plataforma?.['retiroActivo'] === true, horario: horarioDelLote(plataforma), totales: sinRetiros() };
  const fin = Math.min(d.ahora() + PRESUPUESTO_MS, inicioMs + LIMITE_DE_LA_FUNCTION_MS);
  const primero = Math.floor(d.ahora() / 3_600_000) % comercios.length;
  const enOrden = [...comercios.slice(primero), ...comercios.slice(0, primero)];
  const resumen: ResumenDeComercio[] = [];
  for (const [i, tenantId] of enOrden.entries()) {
    const ahora = d.ahora();
    if (ahora + 2 * TIEMPO_MAXIMO_MS > fin) break;
    try {
      const r = await replicarComercio(d, tenantId, ahora + Math.floor((fin - ahora) / (enOrden.length - i)), retiro);
      if (r) {
        resumen.push(r);
        logger.info('crm-externo: pasada de réplica', { ...r });
      }
    } catch {
      logger.error('crm-externo: la réplica de un comercio falló', { tenantId, codigo: 'error_interno' });
    }
  }
  await cerrarTotales(d.db, retiro.totales, retiro.activo, plataforma?.['conteosDeRetiro'], revision?.pendientes)
    .catch(() => { logger.error('crm-externo: no se pudieron guardar los conteos de retiros', { codigo: 'conteos_sin_guardar' }); });
  return resumen;
}
