/**
 * ZONA PLATAFORMA — REINICIAR UN TELÉFONO DESDE LA CONSOLA (Andres, 10/12/2026).
 *
 * Callable `reiniciarTelefono`: deja a UN teléfono de UN comercio «como cliente nuevo» (sesiones y cupos de turno, cobro pendiente, atención,
 * pausa por persona y la memoria del teléfono en el flujo de n8n). La lógica de limpieza es la del NÚCLEO (`nucleo.ts`), la misma que usa el
 * script `resetear-telefono-prueba.mjs`; acá van la autorización, la verificación con confirmación y el respaldo.
 *
 * DOS PASOS, siempre del propietario de NovuChat con sesión reciente (`exigirPropietario` + `exigirSesionReciente`):
 *   1. `modo: 'verificar'`: SOLO LECTURA. Devuelve conteos y banderas (nunca ids, contenido ni el teléfono) y un `token` de un solo uso que
 *      vale 5 minutos. La ficha del token (`plataforma/reinicioTelefono/verificaciones/{id}`) guarda quién lo pidió, el comercio, el hash del
 *      teléfono y la huella de lo leído (Firestore y n8n).
 *   2. `modo: 'confirmar'`: exige los últimos 4 dígitos del teléfono y el id del comercio escritos de nuevo, y el token vigente, no usado,
 *      del mismo usuario y del mismo teléfono. El token se consume en una transacción. Si lo leído cambió desde la verificación, NO escribe
 *      (`cambio`). Si no, guarda el respaldo en Storage (`respaldos-reinicio/{tenant}/{id}.json`, privado, 7 días) y limpia; si el PUT a n8n
 *      queda ambiguo, el veredicto es `ambiguo`, nunca `limpio`.
 *
 * n8n (D4): el flujo se resuelve por nombre (prefijo «NovuChat», exactamente uno) Y su id tiene que estar en la lista cerrada
 * `plataforma/reinicioTelefono.flujosPermitidos[tenant]`, que solo escribe un script. Un flujo con WhatsApp Trigger o llamadas a
 * `/subscriptions` (prohibiciones 5 y 7) nunca se toca. Si algo de esto falla, el paso de n8n queda «omitido» y el veredicto es `aviso`,
 * jamás `limpio`.
 *
 * COSTO: 0 mensajes por conversación. La consola NO ofrece «revertir» (el respaldo se restaura con el script, a mano).
 */
import { createHash, randomBytes } from 'node:crypto';
import { Timestamp, FieldValue } from 'firebase-admin/firestore';
import { HttpsError, onCall, type FunctionsErrorCode } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import * as logger from 'firebase-functions/logger';
import { exigirPropietario, exigirSesionReciente } from '../../core/seguridad/autorizacion.js';
import { almacenDeMedios } from '../../core/medios/almacen.js';
import { ID_TENANT, auditar, db, texto } from '../../central/comunes.js';
import {
  RESERVADO_CON_REINICIO, TENANTS_RESERVADOS, clave, esFlujoDelTenant, fichaConFlujo, leerTodo, limpiar, nodosProhibidos, resumen, validarBaseUrl,
  type CfgNucleo, type DatosRespaldo, type N8nNucleo, type ResultadoLimpieza, type VeredictoReinicio,
} from './nucleo.js';

/** La clave de la API de n8n, con prefijo `REINICIO_` (la condición de IAM de `desplegadorSecretos` lo cubre). */
export const REINICIO_N8N_API_KEY = defineSecret('REINICIO_N8N_API_KEY');

const TTL_TOKEN_MS = 5 * 60_000;
const DIAS_RESPALDO = 7;
const TEL = /^[1-9]\d{7,14}$/;
const ID_TOKEN = /^[A-Za-z0-9_-]{20,64}$/;
const ID_FLUJO = /^[A-Za-z0-9]{6,40}$/;
const RUTA_CONFIG = 'plataforma/reinicioTelefono';
const COLECCION_TOKENS = `${RUTA_CONFIG}/verificaciones`;
const COLECCION_HISTORIAL = `${RUTA_CONFIG}/historial`;

/** Las filas de auditoría e historial de UN reinicio, escritas «en_curso» antes de tocar nada. */
type Filas = { aud: { update(d: object): Promise<unknown> }; hist: { update(d: object): Promise<unknown> } };

const sha = (s: string): string => createHash('sha256').update(s).digest('hex');
const hashTelefono = (tel: string): string => sha(`reinicio-telefono-consola|${tel}`);
const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// La espera de 150 s tras el PUT a n8n se sustituye solo en las pruebas (con `REINICIO_DOBLE` en el entorno), como el almacén de medios.
let esperaDePrueba: ((ms: number) => Promise<void>) | null = null;
export function fijarEsperaDePrueba(f: ((ms: number) => Promise<void>) | null): void {
  if (!process.env['REINICIO_DOBLE']) throw new Error('fijarEsperaDePrueba exige REINICIO_DOBLE en el entorno');
  esperaDePrueba = f;
}
const esperar = (ms: number): Promise<void> => (esperaDePrueba ? esperaDePrueba(ms) : new Promise((r) => { setTimeout(r, ms); }));

interface Configuracion {
  n8nBaseUrl: string;
  flujosPermitidos: Record<string, string[]>;
  nombresDeFlujo: Record<string, string>;
  soloVentaMinima: string[];
  excluidos: string[];
}

/** El documento `plataforma/reinicioTelefono`, con forma garantizada. Sin él (o sin forma) no se reinicia nada: falla cerrado. */
function leerConfiguracion(d: unknown): Configuracion | null {
  if (!esObjeto(d)) return null;
  const lista = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  const porTenant = (v: unknown): Record<string, string[]> => (esObjeto(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, lista(x)])) : {});
  const nombres = esObjeto(d['nombresDeFlujo'])
    ? Object.fromEntries(Object.entries(d['nombresDeFlujo']).filter((e): e is [string, string] => typeof e[1] === 'string')) : {};
  return {
    n8nBaseUrl: typeof d['n8nBaseUrl'] === 'string' ? d['n8nBaseUrl'] : '',
    flujosPermitidos: porTenant(d['flujosPermitidos']),
    nombresDeFlujo: nombres,
    soloVentaMinima: lista(d['soloVentaMinima']),
    excluidos: lista(d['excluidos']),
  };
}

const SIN_N8N = { n8n: null as N8nNucleo | null, workflow: null as string | null };

/**
 * Resuelve el flujo de n8n del comercio (D4: nombre con prefijo «NovuChat», exactamente uno, y su id en la lista cerrada) y arma el adaptador.
 * CUALQUIER problema (sin clave, dirección inválida, n8n caído, flujo no permitido o con nodos prohibidos) devuelve «sin n8n»: el paso queda omitido.
 */
async function resolverN8n(cfg: Configuracion, tenantId: string): Promise<typeof SIN_N8N> {
  try {
    let apiKey = '';
    try { apiKey = REINICIO_N8N_API_KEY.value(); } catch { apiKey = ''; }
    const v = validarBaseUrl(cfg.n8nBaseUrl);
    const permitidos = cfg.flujosPermitidos[tenantId] ?? [];
    if (!apiKey || !v.ok || permitidos.length === 0) return SIN_N8N;
    const cab = { [['X', 'N8N', 'API', 'KEY'].join('-')]: apiKey, 'Content-Type': 'application/json' };
    const llamar = async (metodo: string, ruta: string, cuerpo?: unknown): Promise<{ status: number; json: unknown }> => {
      const r = await fetch(`${v.origen}${ruta}`, {
        method: metodo, headers: cab, redirect: 'error', signal: AbortSignal.timeout(30_000),
        ...(cuerpo === undefined ? {} : { body: JSON.stringify(cuerpo) }),
      });
      if (!r.ok) throw Object.assign(new Error('n8n'), { code: `n8n-${metodo}-${r.status}` });
      return { status: r.status, json: await r.json() };
    };
    const lista = (await llamar('GET', '/api/v1/workflows?limit=250')).json;
    const datos = esObjeto(lista) && Array.isArray(lista['data']) ? lista['data'] : [];
    const hallados = datos.filter((w): w is Record<string, unknown> => esObjeto(w) && typeof w['name'] === 'string'
      && w['name'].startsWith('NovuChat') && esFlujoDelTenant(w['name'], tenantId, cfg.nombresDeFlujo));
    const id = hallados.length === 1 ? hallados[0]?.['id'] : undefined;
    if (typeof id !== 'string' || !ID_FLUJO.test(id) || !permitidos.includes(id)) return SIN_N8N;
    const n8n: N8nNucleo = {
      leer: async () => (await llamar('GET', `/api/v1/workflows/${id}`)).json as Record<string, unknown>,
      esperar,
      escribir: async (vivo, staticData) => (await llamar('PUT', `/api/v1/workflows/${id}`, {
        name: vivo['name'], nodes: vivo['nodes'], connections: vivo['connections'], settings: vivo['settings'] ?? {}, staticData,
      })).status,
    };
    const vivo = await n8n.leer();
    if (nodosProhibidos(vivo['nodes'], tenantId)) return SIN_N8N;
    return { n8n, workflow: id };
  } catch (e) {
    logger.warn('reiniciarTelefono: n8n omitido', { tenant: tenantId, causa: (e as { code?: unknown } | null)?.code ?? 'desconocida' });
    return SIN_N8N;
  }
}

/** Lee todo; si n8n falla a mitad de la lectura (o aparece un flujo prohibido), se vuelve a leer SIN n8n: el paso queda omitido. */
async function leerConN8n(cfg: CfgNucleo, firestore: ReturnType<typeof db>, n8n: N8nNucleo | null) {
  if (!n8n) return { t: await leerTodo(cfg, firestore, null), conN8n: false };
  try {
    const t = await leerTodo(cfg, firestore, n8n);
    if (!t.n?.prohibido) return { t, conN8n: true };
  } catch (e) {
    logger.warn('reiniciarTelefono: n8n omitido en la lectura', { tenant: cfg.tenant, causa: (e as { code?: unknown } | null)?.code ?? 'desconocida' });
  }
  return { t: await leerTodo(cfg, firestore, null), conN8n: false };
}

/** Lo leído que ata la confirmación a la verificación: Firestore (documentos y hora de la conversación) y, si hay, el flujo de n8n. */
const huellasDe = (t: Awaited<ReturnType<typeof leerTodo>>): { fs: string; n8n: string | null } => ({
  fs: sha(`${clave(t.e.borrar)}|${t.s.sucia}|${t.s.sucia ? t.s.sello : ''}`),
  // Solo las entradas de ESE teléfono en el staticData: el tráfico de otros clientes no cambia esta huella. La del flujo completo y el
  // límite de ~500 ms rigen solo entre el GET inmediato y el PUT (`limpiar`, en el núcleo).
  n8n: t.n ? sha(t.n.entradas) : null,
});

const error = (codigo: FunctionsErrorCode, detalle: string, mensaje: string): HttpsError => new HttpsError(codigo, mensaje, { codigo: detalle });

export const reiniciarTelefono = onCall({ timeoutSeconds: 540, secrets: [REINICIO_N8N_API_KEY] }, async (peticion) => {
  const uid = exigirPropietario(peticion);
  try { exigirSesionReciente(peticion, Date.now()); } catch {
    throw error('unauthenticated', 'sesion-vieja', 'Por seguridad, vuelva a iniciar sesión para reiniciar un teléfono.');
  }
  const datos = esObjeto(peticion.data) ? peticion.data : {};
  const modo = datos['modo'];
  if (modo !== 'verificar' && modo !== 'confirmar') throw error('invalid-argument', 'modo-invalido', 'Operación inválida.');
  const tenantId = typeof datos['tenantId'] === 'string' ? texto(datos['tenantId'], 60) : '';
  const tel = typeof datos['tel'] === 'string' ? datos['tel'] : '';
  if (!ID_TENANT.test(tenantId)) throw error('invalid-argument', 'comercio-invalido', 'Comercio inválido.');
  if (!TEL.test(tel)) throw error('invalid-argument', 'telefono-invalido', 'Teléfono inválido: solo dígitos, con código de país.');

  const firestore = db();
  const conf = leerConfiguracion((await firestore.doc(RUTA_CONFIG).get()).data());
  if (!conf) throw error('failed-precondition', 'reinicio-sin-configurar', 'El reinicio de teléfonos no está configurado.');
  const reservado = tenantId !== RESERVADO_CON_REINICIO
    && (TENANTS_RESERVADOS.includes(tenantId) || /^(novuchat.*|ensayo|demo(-.*)?)$/.test(tenantId));
  if (reservado || conf.excluidos.includes(tenantId)) {
    throw error('permission-denied', 'comercio-no-reiniciable', 'Ese comercio no admite reinicio de teléfonos.');
  }
  const ficha = await firestore.doc(`tenants/${tenantId}`).get();
  if (!ficha.exists) throw error('not-found', 'comercio-inexistente', 'No existe ese comercio.');
  if (!fichaConFlujo(ficha.data())) throw error('failed-precondition', 'comercio-sin-flujo', 'El comercio está dado de baja o no tiene un asistente.');

  const ult4 = tel.slice(-4);
  const telHash = hashTelefono(tel);
  const cfgNucleo = (workflow: string | null): CfgNucleo => ({
    tenant: tenantId, tel, workflow, aplicar: true, entorno: 'servidor', soloVentaMinima: conf.soloVentaMinima.includes(tenantId),
  });

  // ---------------------------------------------------------------- verificar (solo lectura)
  if (modo === 'verificar') {
    const { n8n, workflow } = await resolverN8n(conf, tenantId);
    const { t } = await leerConN8n(cfgNucleo(workflow), firestore, n8n);
    const h = huellasDe(t);
    const token = randomBytes(24).toString('base64url');
    const expira = Timestamp.fromMillis(Date.now() + TTL_TOKEN_MS);
    await firestore.doc(`${COLECCION_TOKENS}/${token}`).create({
      uid, tenant: tenantId, telHash, huellaFs: h.fs, huellaN8n: h.n8n ? sha(h.n8n) : null, creadoEn: Timestamp.now(), expira, usado: false,
    });
    logger.info('reiniciarTelefono: verificado', { tenant: tenantId, ultimos4: ult4 });
    return { ...resumen(t), token, expira: new Date(expira.toMillis()).toISOString() };
  }

  // ---------------------------------------------------------------- confirmar
  if (datos['confirmacionUltimos4'] !== ult4 || datos['confirmacionTenant'] !== tenantId) {
    throw error('failed-precondition', 'confirmacion-no-coincide', 'La confirmación no coincide: escriba los últimos 4 dígitos del teléfono y el id del comercio.');
  }
  const tokenId = typeof datos['token'] === 'string' && ID_TOKEN.test(datos['token']) ? datos['token'] : '';
  if (!tokenId) throw error('failed-precondition', 'verificacion-invalida', 'Falta la verificación: verifique el teléfono primero.');
  const refToken = firestore.doc(`${COLECCION_TOKENS}/${tokenId}`);
  const consumo = await firestore.runTransaction(async (tx) => {
    const s = await tx.get(refToken);
    const d = s.data();
    if (!s.exists || !d) return { motivo: 'verificacion-invalida' as const };
    if (d['usado'] === true) return { motivo: 'verificacion-usada' as const };
    const vence = d['expira'] instanceof Timestamp ? d['expira'].toMillis() : 0;
    if (vence <= Date.now()) return { motivo: 'verificacion-vencida' as const };
    if (d['uid'] !== uid || d['tenant'] !== tenantId || d['telHash'] !== telHash) return { motivo: 'verificacion-ajena' as const };
    tx.update(refToken, { usado: true, usadoEn: Timestamp.now() });
    return { motivo: null, huellaFs: String(d['huellaFs']), huellaN8n: typeof d['huellaN8n'] === 'string' ? d['huellaN8n'] : null };
  });
  if (consumo.motivo !== null) {
    const textos = {
      'verificacion-invalida': 'La verificación no existe: verifique el teléfono de nuevo.',
      'verificacion-usada': 'Esa verificación ya se usó: verifique el teléfono de nuevo.',
      'verificacion-vencida': 'La verificación venció (vale 5 minutos): verifique el teléfono de nuevo.',
      'verificacion-ajena': 'Esa verificación no corresponde a este teléfono o a este usuario.',
    } as const;
    throw error('failed-precondition', consumo.motivo, textos[consumo.motivo]);
  }

  /** Cierra con auditoría e historial, y devuelve solo conteos, banderas y el veredicto. */
  const cerrar = async (veredicto: VeredictoReinicio, antes: ResultadoLimpieza['antes'], despues: ResultadoLimpieza['despues'], avisos: string[], previas?: Filas) => {
    const n8nFinal = despues.n8n;
    try {
      if (previas) {
        // Las filas «en_curso» se escribieron ANTES de tocar nada: se actualizan con el veredicto final.
        await previas.aud.update({ veredicto, n8n: n8nFinal });
        await previas.hist.update({ veredicto, n8n: n8nFinal });
      } else {
        await auditar(tenantId, 'reinicioTelefono', uid, { ultimos4: ult4, veredicto, n8n: n8nFinal });
        await firestore.collection(COLECCION_HISTORIAL).add({ uid, tenant: tenantId, ultimos4: ult4, veredicto, n8n: n8nFinal, en: Timestamp.now() });
      }
    } catch (e) {
      logger.error('reiniciarTelefono: no se pudo auditar', { tenant: tenantId, ultimos4: ult4, causa: (e as { code?: unknown } | null)?.code ?? 'desconocida' });
    }
    logger.info('reiniciarTelefono: confirmado', { tenant: tenantId, ultimos4: ult4, veredicto });
    return { veredicto, antes, despues, avisos };
  };

  // n8n entra solo si la verificación lo tenía: lo que la persona confirmó es lo que se hace.
  const { n8n, workflow } = consumo.huellaN8n !== null ? await resolverN8n(conf, tenantId) : SIN_N8N;
  const cfgN = cfgNucleo(workflow);
  const { t: t0 } = await leerConN8n(cfgN, firestore, n8n);
  const h = huellasDe(t0);
  const igualN8n = consumo.huellaN8n === null ? h.n8n === null : h.n8n !== null && sha(h.n8n) === consumo.huellaN8n;
  if (h.fs !== consumo.huellaFs || !igualN8n) {
    const r0 = resumen(t0);
    return cerrar('cambio', r0, r0, ['El estado cambió desde la verificación (hay tráfico de ese teléfono): no se escribió nada. Verifique de nuevo.']);
  }

  // La fila de auditoría y la del historial nacen «en_curso» ANTES de escribir nada: si la Function muere a mitad (la espera final de n8n
  // es larga), queda la huella de que se empezó. Si no se pueden escribir, no se toca nada.
  let filas: Filas;
  try {
    const enCurso = { ultimos4: ult4, veredicto: 'en_curso', n8n: null };
    const aud = await auditar(tenantId, 'reinicioTelefono', uid, enCurso);
    const hist = await firestore.collection(COLECCION_HISTORIAL).add({ uid, tenant: tenantId, ...enCurso, en: Timestamp.now() });
    filas = { aud, hist };
  } catch (e) {
    logger.error('reiniciarTelefono: no se pudo registrar el inicio', { tenant: tenantId, ultimos4: ult4, causa: (e as { code?: unknown } | null)?.code ?? 'desconocida' });
    throw error('internal', 'reinicio-sin-auditoria', 'No se pudo registrar el reinicio: no se tocó nada.');
  }

  const respaldar = async (d: DatosRespaldo, extra: { entradas: unknown[] }) => {
    const ahora = Date.now();
    // Solo lo de ESE teléfono: los documentos de Firestore y las entradas suyas en n8n. NUNCA el staticData completo (trae datos de todos los teléfonos).
    const { n8n: n8nCompleto, ...resto } = d;
    const cuerpo = Buffer.from(JSON.stringify({
      version: 1, campo: 'reinicio-telefono-consola', tenant: tenantId, telHash, creadoEn: new Date(ahora).toISOString(),
      expira: new Date(ahora + DIAS_RESPALDO * 24 * 60 * 60 * 1000).toISOString(), ...resto,
      ...(n8nCompleto ? { n8n: { workflow: n8nCompleto.workflow, entradasDelTelefono: extra.entradas } } : {}),
    }));
    try {
      const r = await almacenDeMedios().guardar(`respaldos-reinicio/${tenantId}/${tokenId}.json`, cuerpo, 'application/json');
      return r === 'creado' ? { ok: true as const } : { ok: false as const, codigo: 2, texto: 'respaldo-ya-existe' };
    } catch (e) {
      logger.error('reiniciarTelefono: no se pudo guardar el respaldo', { tenant: tenantId, ultimos4: ult4, causa: (e as { code?: unknown } | null)?.code ?? 'desconocida' });
      return { ok: false as const, codigo: 2, texto: 'respaldo-fallo' };
    }
  };

  let r: ResultadoLimpieza;
  try {
    r = await limpiar(cfgN, firestore, FieldValue, n8n, () => {}, () => {}, Date.now, respaldar);
  } catch (e) {
    // Algo falló sin saber hasta dónde se escribió: queda registrado como ambiguo y se avisa.
    logger.error('reiniciarTelefono: fallo inesperado', { tenant: tenantId, ultimos4: ult4, causa: (e as { code?: unknown } | null)?.code ?? 'desconocida' });
    const r0 = resumen(t0);
    await cerrar('ambiguo', r0, r0, ['Falló algo durante el reinicio: pudo hacerse en parte. Verifique el teléfono de nuevo.'], filas);
    throw error('internal', 'reinicio-fallo', 'El reinicio falló y pudo quedar a medias: verifique el teléfono de nuevo.');
  }
  return cerrar(r.veredicto, r.antes, r.despues, r.avisos, filas);
});
