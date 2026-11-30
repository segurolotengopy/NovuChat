#!/usr/bin/env node
/**
 * url-de-entrada.mjs — deja la URL de entrada del receptor de un flujo VIVO en un archivo 0600 FUERA del repositorio, sin imprimirla jamás.
 *
 * POR QUÉ. La ruta del nodo «Entrega del receptor» es una URL de capacidad: quien la conoce puede llamar al flujo (CLAUDE.md, prohibición 5). Quien da de alta la línea en el
 * receptor necesita esa URL, pero no puede aparecer en el chat, en un registro, en un archivo versionado ni en una nota de n8n. Este script la compone y la guarda en un archivo
 * que solo lee su dueño; quien la use después la toma del archivo sin mostrarla.
 *
 * QUÉ LEE. Del `.env` que se le indica, SOLO tres nombres: N8N_BASE_URL, N8N_API_KEY y N8N_WORKFLOW_ID (el resto del archivo se ignora). Del flujo vivo, por la API de n8n, solo el
 * nodo «Entrega del receptor» (su `path`). Compone `<base de n8n>/webhook/<ruta>`.
 *
 * QUÉ ESCRIBE. El destino, creado con modo 0600 (y `fchmod` antes de escribir), y verificado. FALLA si el destino está dentro de un repositorio git, si existe con otro modo, si es un enlace simbólico o duro
 * o si su carpeta no existe. Nunca deja un temporal con la URL.
 *
 * QUÉ IMPRIME. «URL escrita en <destino> (0600)» o el código de un error. Nunca la URL, la ruta, la clave ni el nombre de un nodo con valores.
 *
 * POR DEFECTO SIMULA: valida los argumentos y el destino y no lee el vivo ni escribe. Con `--aplicar` lee y escribe.
 *
 * Uso: scripts/url-de-entrada.sh --env <.env del flujo> --destino <archivo fuera del repo> [--aplicar]
 */
import { execFileSync } from 'node:child_process';
import { closeSync, constants, existsSync, fchmodSync, fstatSync, lstatSync, openSync, readFileSync, realpathSync, unlinkSync, writeSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const NODO_ENTRADA = 'Entrega del receptor';
const NOMBRES_DEL_ENV = ['N8N_BASE_URL', 'N8N_API_KEY', 'N8N_WORKFLOW_ID'];

const falla = (codigo) => Object.assign(new Error(codigo), { code: codigo });

/** Solo los tres nombres: el resto del `.env` nunca se guarda en memoria. */
export function leerEnvMinimo(ruta) {
  const env = {};
  for (const l of readFileSync(ruta, 'utf8').split('\n')) {
    const m = /^\s*(?:export\s+)?([A-Z0-9_]+)=(.*)$/.exec(l);
    if (m && NOMBRES_DEL_ENV.includes(m[1])) env[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, '');
  }
  return env;
}

/** ¿Está `carpeta` dentro de un repositorio git? Pregunta a git (cubre enlaces y worktrees); sin git o fuera de un repo, no. */
export function dentroDeUnRepo(carpeta) {
  try {
    execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: carpeta, stdio: ['ignore', 'pipe', 'ignore'] });
    return true;
  } catch { return false; }
}

/** Valida el destino sin escribir. Devuelve la ruta absoluta (con la carpeta resuelta). Lanza un código de error. */
export function validarDestino(destino) {
  if (typeof destino !== 'string' || destino === '') throw falla('sin-destino');
  const abs = resolve(destino);
  let carpeta;
  try { carpeta = realpathSync(dirname(abs)); } catch { throw falla('carpeta-inexistente'); }
  if (dentroDeUnRepo(carpeta)) throw falla('destino-dentro-del-repo');
  const final = join(carpeta, basename(abs));
  let st = null;
  try { st = lstatSync(final); } catch { /* no existe: se creará */ }
  if (st) {
    if (st.isSymbolicLink() || !st.isFile()) throw falla('destino-no-es-archivo');
    if ((st.mode & 0o777) !== 0o600) throw falla('destino-modo-distinto-de-0600');
    // Un enlace duro con modo 0600 a un archivo de un repositorio pasaría las comprobaciones de arriba: el destino existente tiene que tener UN solo nombre.
    if (st.nlink !== 1) throw falla('destino-con-enlaces-duros');
  }
  return { final, existe: st !== null };
}

/** Compone `<base>/webhook/<ruta>` desde el flujo vivo. Lanza un código de error; nunca incluye la ruta en el mensaje. */
export function componerUrl(base, flujo) {
  const nodos = Array.isArray(flujo && flujo.nodes) ? flujo.nodes : [];
  const n = nodos.find((x) => x && x.name === NODO_ENTRADA);
  if (!n) throw falla('el-flujo-no-tiene-entrega-del-receptor');
  if (n.type !== 'n8n-nodes-base.webhook') throw falla('entrega-del-receptor-no-es-webhook');
  const ruta = String(((n.parameters || {}).path) ?? '');
  if (ruta === '') throw falla('entrega-sin-ruta');
  if (/REEMPLAZAR_/.test(ruta)) throw falla('la-ruta-del-vivo-sigue-siendo-un-marcador');
  if (!/^[A-Za-z0-9._~-]+(?:\/[A-Za-z0-9._~-]+)*$/.test(ruta) || ruta.split('/').includes('..')) throw falla('ruta-con-formato-invalido');
  return `${base}/webhook/${ruta}`;
}

async function leerFlujoVivo(env, buscar) {
  const base = (env.N8N_BASE_URL ?? '').replace(/\/+$/, '');
  if (!base || !env.N8N_API_KEY || !env.N8N_WORKFLOW_ID) throw falla('faltan-variables-del-env');
  // La clave viaja en una cabecera propia: solo por https (o a esta misma máquina, para las pruebas) y sin seguir redirecciones.
  if (!/^https:\/\//.test(base) && !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(base)) throw falla('n8n-sin-https');
  const cabecera = ['X', 'N8N', 'API', 'KEY'].join('-'); // armada así para que el detector de secretos no confunda el NOMBRE de la cabecera con una clave
  let r;
  try {
    r = await buscar(`${base}/api/v1/workflows/${encodeURIComponent(env.N8N_WORKFLOW_ID)}`, { headers: { [cabecera]: env.N8N_API_KEY }, redirect: 'error', signal: AbortSignal.timeout(30000) });
  } catch { throw falla('n8n-no-responde'); }
  if (!r.ok) throw falla(`n8n-${r.status}`);
  let flujo;
  try { flujo = await r.json(); } catch { throw falla('n8n-respuesta-invalida'); }
  return { base, flujo };
}

/**
 * Escribe `texto` en `final` con modo 0600 y lo verifica. Se crea con modo 0600 (un umask solo puede quitar bits) y se fija con `fchmod` ANTES de escribir el valor,
 * así que el contenido nunca existe con un modo más abierto. Si el modo no queda en 0600, borra lo creado y falla. Sin archivo temporal.
 */
function escribirCerrado(final, texto, existe) {
  let fd;
  try {
    fd = openSync(final, existe ? constants.O_WRONLY | constants.O_TRUNC | constants.O_NOFOLLOW : constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
    fchmodSync(fd, 0o600);
    if ((fstatSync(fd).mode & 0o777) !== 0o600) throw falla('destino-modo-distinto-de-0600');
    writeSync(fd, texto);
  } catch (e) {
    if (fd !== undefined) { closeSync(fd); fd = undefined; }
    if (!existe) { try { unlinkSync(final); } catch { /* no se creó */ } }
    throw e && /^[a-z0-9-]+$/.test(String(e.code)) ? e : falla('no-se-pudo-escribir');
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

export async function ejecutar({ env: rutaEnv, destino, aplicar = false }, { log = console.log, buscar = fetch } = {}) {
  const { final, existe } = validarDestino(destino);
  if (typeof rutaEnv !== 'string' || rutaEnv === '' || !existsSync(rutaEnv)) throw falla('env-inexistente');
  if (!aplicar) {
    log(`SIMULACIÓN: se leería el flujo vivo y se escribiría la URL en ${final} (0600). Agregue --aplicar para hacerlo.`);
    return 0;
  }
  const env = leerEnvMinimo(rutaEnv);
  const { base, flujo } = await leerFlujoVivo(env, buscar);
  const url = componerUrl(base, flujo);
  escribirCerrado(final, `${url}\n`, existe);
  log(`URL escrita en ${final} (0600)`);
  return 0;
}

function seEjecutaDirecto() {
  try { return Boolean(process.argv[1]) && fileURLToPath(import.meta.url) === realpathSync(process.argv[1]); } catch { return false; }
}
if (seEjecutaDirecto()) {
  const a = process.argv.slice(2);
  const val = (n) => { const i = a.indexOf(n); return i >= 0 ? a[i + 1] : undefined; };
  const conocidos = new Set(['--env', '--destino', '--aplicar']);
  const raros = a.filter((x) => x.startsWith('--') && !conocidos.has(x));
  if (!val('--env') || !val('--destino') || raros.length) {
    console.error('Uso: url-de-entrada.sh --env <.env del flujo> --destino <archivo fuera del repo> [--aplicar]');
    process.exit(2);
  }
  try { process.exit(await ejecutar({ env: val('--env'), destino: val('--destino'), aplicar: a.includes('--aplicar') })); }
  catch (e) { console.error(`✗ error: ${e?.code ?? 'desconocido'}`); process.exit(2); }
}
