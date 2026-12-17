/**
 * LÍNEA BASE DE RECLAMOS — SOLO LECTURA (P-07, punto 18 del plan).
 *
 * QUÉ ES. Cuántos reclamos hay, por estado y por categoría, cuántos están abiertos, cuántos sin primera respuesta, qué tan viejo es el
 * abierto más antiguo y cuántos no llegaron a avisarse por correo. Es la medida «antes» para saber si el monitor mejora algo.
 *
 *   node scripts/plataforma/linea-base-reclamos.mjs --entorno staging|produccion
 *   node scripts/plataforma/linea-base-reclamos.mjs --proyecto <id>
 *
 * NO ESCRIBE NADA, ni tiene forma de hacerlo: solo hace una consulta `select` y no importa ni llama a `set`, `update`, `delete`,
 * `runTransaction` ni `batch` (lo verifica una prueba que lee este texto). NO tiene modo `--aplicar`: no hay nada que aplicar.
 *
 * PRIVACIDAD. La consulta lleva una máscara de CINCO campos (estado, categoria, creadoEn, primeraRespuestaEn, correoNotificado):
 * el asunto, el texto, los nombres y los correos NUNCA salen del servidor. Por comercio se imprime solo el id del tenant y conteos.
 * Una prueba comprueba que la salida no contiene los campos de texto.
 *
 * SALVAGUARDA DE PROYECTO: la misma que los demás scripts de plataforma (lista blanca por `GCP_PROJECT_ID_STAGING` y
 * `GCP_PROJECT_ID_PROD`; `demo-*` solo contra el emulador). El id de un proyecto real NUNCA se imprime.
 *
 * SALIDA. 0: se leyó. 2: uso o salvaguarda (nada leído). 3: error de ejecución (solo `e.code ?? e.name`).
 *
 * COSTO. Una lectura por reclamo (todos los comercios, una sola vez, a mano). 0 escrituras. 0 mensajes por conversación.
 */
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { comprobarProyecto } from './aplicar-consola-oculta.mjs';

/** Los ÚNICOS campos que la consulta trae. Ninguno es texto libre. */
export const CAMPOS_LEIDOS = Object.freeze(['estado', 'categoria', 'creadoEn', 'primeraRespuestaEn', 'correoNotificado']);
export const ESTADOS_ABIERTOS = Object.freeze(['nuevo', 'en_curso']);
const MS_HORA = 3_600_000;
const CON_VALOR = ['proyecto', 'entorno'];

export const USO = '  node scripts/plataforma/linea-base-reclamos.mjs --entorno staging|produccion\n'
  + '  node scripts/plataforma/linea-base-reclamos.mjs --proyecto <id>';

export function analizarArgumentos(argv, env = process.env) {
  const problemas = [];
  const valores = { __proto__: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (typeof a !== 'string' || !a.startsWith('--')) { problemas.push('argumento suelto (sin su opción)'); continue; }
    const nombre = a.slice(2);
    if (!CON_VALOR.includes(nombre)) { problemas.push(`opción desconocida: ${a.split('=')[0].slice(0, 40)}`); continue; }
    if (nombre in valores) problemas.push(`opción repetida: --${nombre}`);
    const valor = argv[i + 1];
    if (valor === undefined || valor.startsWith('--')) { problemas.push(`--${nombre} sin valor`); continue; }
    valores[nombre] = valor;
    i += 1;
  }
  let { proyecto } = valores;
  if (valores['entorno'] !== undefined) {
    const VARIABLE = { staging: 'GCP_PROJECT_ID_STAGING', produccion: 'GCP_PROJECT_ID_PROD' }[valores['entorno']];
    if (proyecto !== undefined) problemas.push('--entorno no se combina con --proyecto');
    else if (VARIABLE === undefined) problemas.push('--entorno admite solo staging o produccion');
    else {
      const id = typeof env[VARIABLE] === 'string' ? env[VARIABLE].trim() : '';
      if (id === '') problemas.push(`--entorno ${valores['entorno']}: falta ${VARIABLE} en el entorno`);
      else proyecto = id;
    }
  }
  if (proyecto === undefined && valores['entorno'] === undefined) problemas.push('falta --proyecto (o --entorno)');
  const proy = proyecto === undefined ? { ok: false } : comprobarProyecto(proyecto, env);
  if (proyecto !== undefined && !proy.ok) problemas.push(proy.motivo);
  if (problemas.length) return { ok: false, problemas };
  return { ok: true, cfg: { proyecto, entorno: proy.entorno } };
}

/** Milisegundos de un Timestamp de Firestore, de un Date o de un número; `null` si no es ninguno. */
export function aMs(v) {
  if (v === null || v === undefined) return null;
  if (typeof v.toMillis === 'function') return v.toMillis();
  if (v instanceof Date) return v.getTime();
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

const cuenta = (obj, clave) => { obj[clave] = (obj[clave] ?? 0) + 1; };
/** Solo ids de tenant con forma de id: cualquier otra cosa sale como «(id inválido)». */
const idSeguro = (t) => (typeof t === 'string' && /^[a-z0-9][a-z0-9-]{1,59}$/.test(t) ? t : '(id inválido)');
/** Valores de estado y categoría: lista conocida o «otro»; así un valor libre jamás se imprime. */
const CATEGORIAS = Object.freeze(['facturacion', 'falla', 'configuracion', 'sugerencia', 'otro']);
const ESTADOS = Object.freeze(['nuevo', 'en_curso', 'resuelto']);
const acotar = (v, lista) => (lista.includes(v) ? v : '(otro)');

/**
 * PURA. `filas`: `{ tenant, estado, categoria, creadoEn, primeraRespuestaEn, correoNotificado }`.
 * Devuelve solo conteos y horas.
 */
export function resumir(filas, ahoraMs) {
  const r = {
    total: 0, porEstado: {}, porCategoria: {}, abiertos: 0, abiertosSinPrimeraRespuesta: 0,
    antiguedadMaxAbiertoHoras: null, sinCorreoNotificado: 0, porComercio: {},
  };
  for (const f of filas) {
    r.total += 1;
    cuenta(r.porEstado, acotar(f.estado, ESTADOS));
    cuenta(r.porCategoria, acotar(f.categoria, CATEGORIAS));
    const abierto = ESTADOS_ABIERTOS.includes(f.estado);
    const sinCorreo = f.correoNotificado !== true;
    const sinRespuesta = f.primeraRespuestaEn === undefined || f.primeraRespuestaEn === null;
    const t = idSeguro(f.tenant);
    const c = (r.porComercio[t] ??= { total: 0, abiertos: 0, sinCorreoNotificado: 0 });
    c.total += 1;
    if (abierto) {
      r.abiertos += 1; c.abiertos += 1;
      if (sinRespuesta) r.abiertosSinPrimeraRespuesta += 1;
      const creado = aMs(f.creadoEn);
      if (creado !== null) {
        const h = Math.max(0, (ahoraMs - creado) / MS_HORA);
        if (r.antiguedadMaxAbiertoHoras === null || h > r.antiguedadMaxAbiertoHoras) r.antiguedadMaxAbiertoHoras = h;
      }
    }
    if (sinCorreo) { r.sinCorreoNotificado += 1; c.sinCorreoNotificado += 1; }
  }
  return r;
}

const linea = (obj) => Object.entries(obj).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join('  ') || '(ninguno)';

/** Corre la lectura. `deps`: `{ db, log, ahoraMs }`. Devuelve el código de salida. */
export async function ejecutar(cfg, deps) {
  const { db } = deps;
  const log = deps.log ?? ((t) => console.log(t));
  const ahoraMs = deps.ahoraMs ?? Date.now();
  const snap = await db.collectionGroup('reclamos').select(...CAMPOS_LEIDOS).get();
  const filas = snap.docs.map((d) => {
    const x = d.data();
    return {
      tenant: d.ref.parent?.parent?.id,
      estado: x.estado, categoria: x.categoria, creadoEn: x.creadoEn,
      primeraRespuestaEn: x.primeraRespuestaEn, correoNotificado: x.correoNotificado,
    };
  });
  const r = resumir(filas, ahoraMs);
  log(`\n  LÍNEA BASE DE RECLAMOS · ${cfg.entorno} · SOLO LECTURA\n`);
  log(`  total: ${r.total}`);
  log(`  por estado:    ${linea(r.porEstado)}`);
  log(`  por categoría: ${linea(r.porCategoria)}`);
  log(`  abiertos (nuevo o en_curso): ${r.abiertos}`);
  log(`  abiertos sin primera respuesta: ${r.abiertosSinPrimeraRespuesta}`);
  log(`  antigüedad del abierto más viejo (horas): ${r.antiguedadMaxAbiertoHoras === null ? 'no hay abiertos' : r.antiguedadMaxAbiertoHoras.toFixed(1)}`);
  log(`  sin correo notificado: ${r.sinCorreoNotificado}`);
  log('\n  por comercio (id del tenant y conteos):');
  for (const [t, c] of Object.entries(r.porComercio).sort(([a], [b]) => a.localeCompare(b))) {
    log(`    ${t}: total=${c.total}  abiertos=${c.abiertos}  sinCorreo=${c.sinCorreoNotificado}`);
  }
  log('');
  return 0;
}

async function principal() {
  const analisis = analizarArgumentos(process.argv.slice(2));
  if (!analisis.ok) {
    console.error(`\n  ✗ ${analisis.problemas.join('\n  ✗ ')}\n\n${USO}\n`);
    process.exit(2);
  }
  const { cfg } = analisis;
  const { initializeApp } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  initializeApp({ projectId: cfg.proyecto });
  const db = getFirestore();
  const codigo = await ejecutar(cfg, { db });
  await db.terminate().catch(() => {});
  process.exit(codigo);
}

function seEjecutaDirecto() {
  try {
    return Boolean(process.argv[1]) && fileURLToPath(import.meta.url) === realpathSync(process.argv[1]);
  } catch {
    return false;
  }
}

if (seEjecutaDirecto()) {
  try {
    await principal();
  } catch (e) {
    console.error(`\n  ✗ error de ejecución: ${e?.code ?? e?.name ?? 'desconocido'}\n`);
    process.exit(3);
  }
}
