/**
 * VERIFICAR LA «SALIDA DE PERSONA» DE UN NÚMERO — SOLO LECTURA.
 *
 * QUÉ ES. Antes de encender `tenants/{id}.personaPuedeEscribir` (el botón «Tomar» de la consola), la
 * salida de lo que escribe una persona tiene que estar COMPLETA de punta a punta: la ruta del número en
 * Firestore, el timbre en Secret Manager, las Functions activas y el flujo n8n «Salida de persona» de ese
 * alias, publicado y con sus credenciales. Hoy eso se comprobaba a mano en cinco lugares. Este script lo
 * comprueba por comercio y dice SÍ o NO por cada eslabón, sin mostrar nunca un valor.
 *
 *   node scripts/plataforma/verificar-salida-persona.mjs --proyecto <id> --alias <clienteNN> --tenant <id> \
 *        [--env <archivo>] [--probar-timbre] [--medios] [--plantillas] \
 *        [--encender [--aplicar --respaldo <ruta> --confirmo-produccion <tenant>]]
 *
 * CHEQUEOS (cada uno: OK / FALLA / NO SE PUDO, con una línea de porqué sin datos sensibles):
 *   1a ruta del número (`rutasWhatsApp`)        1b ficha del comercio
 *   2  secreto `SALIDA_PERSONA_RUTAS` (versión fijada de la Function)
 *   3  las cinco Functions ACTIVE
 *   4a flujo n8n activo y publicado  4b credenciales por rol y tipo  4c ingesta distinta de envío
 *   4h canal de la ruta (`canalSalida`) = canal del flujo de salida y del asistente publicado de ese número. En una ruta
 *      `rele` no se exige el nodo `Enviar por Graph` (4b, 4c). En una ruta
 *      `rele` es NO SE PUDO que no haya un asistente que decida (ninguno, ambos canales, cambios sin publicar o sin versión
 *      publicada informada); en una ruta `graph`, eso es OK con aviso.
 *   4d el timbre coincide con la ruta del secreto  4e phoneNumberId del flujo = id de la ruta
 *   5a ejecuciones recientes sin error (un flujo que no guarda ejecuciones da NO SE PUDO con ese motivo, informativo:
 *      no entra en el veredicto)
 *   5b sin 401 de reclamarSalidaPersona (10 min)
 *   4f el flujo publicado lleva la rama de adjuntos (cabecera `X-NovuChat-Adjuntos: 1` en `Reclamar` y los
 *      nodos `Leer adjunto` y `Subir a Meta` conectados). SIEMPRE se evalúa y se informa; solo con `--medios`
 *      su fallo hace fallar el veredicto (un comercio puede tener texto sin adjuntos). Con `--medios`, 1b
 *      informa además `personaPuedeEnviarMedios` de hoy. Antes de encender esa bandera
 *      (`aplicar-persona-puede-enviar-medios.mjs`), correr con `--medios`.
 *      En una ruta `rele` la cadena es otra: `Reclamar` manda además `X-NovuChat-Adjuntos-Rele: 1`; `Por canal`, `Leer
 *      adjunto`, `Subir al relé` y `Enviar adjunto por el relé` activos y encadenados (sin pasar por `Reclamar`) hasta el
 *      nodo final; y los dos nodos nuevos con la MISMA credencial (id y tipo) que `Enviar por el relé`.
 *   6  (solo con --probar-timbre) clave equivocada => 403
 *   4g la salida publicada admite plantillas (Retomar: cabecera `x-novuchat-plantillas: 1` en `Reclamar`). SIEMPRE se
 *      evalúa y se informa; solo con `--plantillas` su fallo hace fallar el veredicto. Antes de encender
 *      `personaPuedeRetomar` (`aplicar-persona-puede-retomar.mjs`), correr con `--plantillas`.
 *
 * Los chequeos 1 a 4e y 4h son OBLIGATORIOS para `--encender`; 4f, 4g, 5 y 6 informan.
 *
 * SOLO LECTURA. Cero escrituras en Firestore, n8n y Secret Manager. Las únicas llamadas con efecto son
 * (a) `--probar-timbre`: UN POST sin datos con la clave EQUIVOCADA (nunca la correcta: podría disparar un
 * envío real) y (b) `--encender`, que NO escribe aquí: invoca `aplicar-persona-puede-escribir.mjs`
 * (EN SECO si no se pasa `--aplicar`) con todas sus salvaguardas, sin duplicar su lógica.
 *
 * SECRETOS. El secreto se lee EN MEMORIA dentro de este proceso (como `rotar-ingesta.sh`) y de él solo
 * sale un booleano. Nunca se imprime la ruta, la clave, el id del proyecto, la clave de la API de n8n ni
 * una parte de ellas: todos los mensajes son texto fijo.
 *
 * SALIDA. 0: todo OK (y, con --encender, el seco o la escritura terminaron bien). 1: hay FALLAs.
 * 2: uso o salvaguarda (comercio excluido, proyecto fuera de la lista blanca). 3: error de ejecución, o no se pudo
 * verificar algo (NO SE PUDO) y nada falló. Un NO SE PUDO nunca cuenta como OK.
 *
 * COSTO. Lecturas: 1 consulta + 1 documento de Firestore, 2 a 3 llamadas a gcloud, 3 a 5 GET a n8n.
 * 0 mensajes por conversación.
 */
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { esTenantExcluidoDeBandera as esTenantExcluido, nombreExcluidoDeBandera as nombreExcluido, ID_TENANT } from './aplicar-consola-conversaciones.mjs';   // 08/11/2026 y 21/11/2026: Bellido ya no está excluido
import { comprobarProyecto } from './aplicar-consola-oculta.mjs';

export const OK = 'OK';
export const FALLA = 'FALLA';
export const NO_SE_PUDO = 'NO SE PUDO';

const REGION = 'us-east1';
const SECRETO = 'SALIDA_PERSONA_RUTAS';
export const FUNCIONES = Object.freeze(['enviarComoPersona', 'tomarConversacion', 'devolverConversacion', 'reclamarSalidaPersona', 'confirmarSalidaPersona']);
const ALIAS = /^[A-Za-z][A-Za-z0-9]{1,29}$/;
const CLAVE_MINIMA = 8;
const VENTANA_EJECUCIONES_MS = 60 * 60_000;
const ESPERA_MS = 30_000;
// La lista de flujos pesa decenas de MB y tarda hasta minutos según la carga de la VM.
const ESPERA_LISTA_MS = 300_000;
const CON_VALOR = ['proyecto', 'alias', 'tenant', 'env', 'respaldo', 'confirmo-produccion'];
const BANDERAS = ['probar-timbre', 'encender', 'aplicar', 'medios', 'plantillas', 'sin-redespliegue'];

export const USO = '  node scripts/plataforma/verificar-salida-persona.mjs --proyecto <id> --alias <clienteNN> --tenant <id> [--env <archivo>] '
  + '[--probar-timbre] [--medios] [--plantillas] [--sin-redespliegue] [--encender [--aplicar --respaldo <ruta> --confirmo-produccion <tenant>]]';

export const nombreDelFlujo = (alias) => `NovuChat — Salida de persona (${alias})`;
const sha = (s) => createHash('sha256').update(String(s)).digest('hex');
const hay = (o, k) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);

// ===========================================================================
// ARGUMENTOS (puros)
// ===========================================================================
export function analizarArgumentos(argv, env = process.env) {
  const problemas = [];
  const valores = { __proto__: null };
  const banderas = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (typeof a !== 'string' || !a.startsWith('--')) { problemas.push('argumento suelto (sin su opción)'); continue; }
    const nombre = a.slice(2);
    if (BANDERAS.includes(nombre)) {
      if (banderas.includes(nombre)) problemas.push(`opción repetida: --${nombre}`);
      banderas.push(nombre);
    } else if (CON_VALOR.includes(nombre)) {
      if (nombre in valores) problemas.push(`opción repetida: --${nombre}`);
      const valor = argv[i + 1];
      if (valor === undefined || valor.startsWith('--')) { problemas.push(`--${nombre} sin valor`); continue; }
      valores[nombre] = valor;
      i += 1;
    } else {
      problemas.push(`opción desconocida: ${a.split('=')[0].slice(0, 40).replace(/[^\w-]/g, '?')}`);
    }
  }
  const encender = banderas.includes('encender');
  const aplicar = banderas.includes('aplicar');
  const probarTimbre = banderas.includes('probar-timbre');
  const medios = banderas.includes('medios');
  const plantillas = banderas.includes('plantillas');
  const sinRedespliegue = banderas.includes('sin-redespliegue');
  const { proyecto, alias, tenant, respaldo } = valores;
  const confirmo = valores['confirmo-produccion'];

  const proy = proyecto === undefined ? { ok: false } : comprobarProyecto(proyecto, env);
  if (proyecto === undefined) problemas.push('falta --proyecto');
  else if (!proy.ok) problemas.push(proy.motivo);

  if (alias === undefined) problemas.push('falta --alias');
  else if (!ALIAS.test(alias)) problemas.push('--alias inválido (letras y dígitos, de 2 a 30, empieza con letra)');

  if (tenant === undefined) problemas.push('falta --tenant');
  else if (tenant.includes(',')) problemas.push('--tenant admite UN solo comercio por corrida (sin comas)');
  else if (!ID_TENANT.test(tenant)) problemas.push('--tenant inválido (minúsculas, dígitos y guiones, de 3 a 60)');
  else if (esTenantExcluido(tenant, env)) problemas.push('este comercio está EXCLUIDO (NOVUCHAT_TENANTS_EXCLUIDOS)');

  if (aplicar && !encender) problemas.push('--aplicar solo acompaña a --encender');
  if (!encender && (respaldo !== undefined || confirmo !== undefined)) problemas.push('--respaldo y --confirmo-produccion solo acompañan a --encender --aplicar');
  if (aplicar && respaldo === undefined) problemas.push('--aplicar exige --respaldo <ruta>');
  if (encender && !aplicar && (respaldo !== undefined || confirmo !== undefined)) problemas.push('--respaldo y --confirmo-produccion solo se usan con --aplicar');
  if (aplicar && proy.ok && proy.entorno === 'produccion' && confirmo !== tenant) problemas.push('contra producción, --aplicar exige --confirmo-produccion <tenant> (igual a --tenant)');
  if (confirmo !== undefined && proy.ok && proy.entorno !== 'produccion') problemas.push('--confirmo-produccion solo se usa contra producción');

  if (problemas.length) return { ok: false, problemas };
  return {
    ok: true,
    cfg: { proyecto, entorno: proy.entorno, alias, tenant, envArchivo: valores['env'] ?? null, probarTimbre, medios, plantillas, sinRedespliegue, encender, aplicar, respaldo: respaldo ?? null, confirmo: confirmo ?? null },
  };
}

/** ¿El host es apto para recibir la clave de la API? https, ni IP literal ni localhost. */
export function hostAptoParaClave(base) {
  let u;
  try { u = new URL(base); } catch { return false; }
  if (u.protocol !== 'https:') return false;
  const h = u.hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost')) return false;
  if (h.includes(':') || h.startsWith('[')) return false; // IPv6 literal
  if (/^[0-9.]+$/.test(h) || /^0x[0-9a-f]+$/i.test(h)) return false; // IPv4 literal (decimal, octal o hex)
  return true;
}

/**
 * Lee SOLO N8N_BASE_URL y N8N_API_KEY por nombre (sin ejecutar el archivo). Los DOS valores salen de la MISMA
 * fuente: el archivo `--env` si se pasó, o el entorno del proceso si no; nunca mezclados (si no, un `--env`
 * ajeno mandaría la clave real del entorno a otro host). Si falta uno o el host no es apto, devuelve vacíos.
 */
export function leerEntornoN8n(archivo, env = process.env) {
  let base = (env['N8N_BASE_URL'] ?? '').trim();
  let clave = (env['N8N_API_KEY'] ?? '').trim();
  if (archivo) {
    base = '';
    clave = '';
    const texto = readFileSync(archivo, 'utf8');
    const ultimo = (k) => texto.split('\n').filter((l) => l.startsWith(`${k}=`)).pop();
    const lb = ultimo('N8N_BASE_URL');
    const lc = ultimo('N8N_API_KEY');
    if (lb !== undefined) base = lb.slice('N8N_BASE_URL='.length).trim().replace(/^["']|["']$/g, '');
    if (lc !== undefined) clave = lc.slice('N8N_API_KEY='.length).trim().replace(/^["']|["']$/g, '');
  }
  const baseOk = /^https:\/\/[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]{2,5})?$/.test(base) && hostAptoParaClave(base);
  const claveOk = /^[A-Za-z0-9._-]+$/.test(clave);
  return baseOk && claveOk ? { base, clave } : { base: '', clave: '' };
}

// ===========================================================================
// CHEQUEOS
// ===========================================================================
const res = (id, titulo, estado, motivo, extra = {}) => ({ id, titulo, estado, motivo, obligatorio: /^[1-4]/.test(id), ...extra });
const noSePudo = (id, titulo, motivo) => res(id, titulo, NO_SE_PUDO, motivo);

/** 1a y 1b. Devuelve también el id del documento de la ruta (es el phoneNumberId; no es un secreto, pero no se imprime). */
export async function chequeoFirestore(cfg, db, env = process.env) {
  const salida = { resultados: [], phoneId: null, canal: null };
  let rutas;
  let ficha;
  try {
    rutas = await db.collection('rutasWhatsApp').where('aliasSecreto', '==', cfg.alias).get();
    ficha = await db.doc(`tenants/${cfg.tenant}`).get();
  } catch (e) {
    salida.resultados.push(noSePudo('1a', 'Ruta del número', `Firestore no respondió (${e?.code ?? e?.name ?? 'error'})`));
    salida.resultados.push(noSePudo('1b', 'Ficha del comercio', 'Firestore no respondió'));
    return salida;
  }
  // 1a
  const docs = rutas.docs ?? [];
  if (docs.length === 0) salida.resultados.push(res('1a', 'Ruta del número', FALLA, 'no existe una ruta con ese alias'));
  else if (docs.length > 1) salida.resultados.push(res('1a', 'Ruta del número', FALLA, 'hay más de una ruta con ese alias: no se elige una'));
  else {
    const d = docs[0].data() ?? {};
    const fallas = [];
    if (d.tenantId !== cfg.tenant) fallas.push('la ruta es de otro comercio');
    if (d.estado !== 'activo') fallas.push('la ruta no está activa');
    if (d.aliasSecreto !== cfg.alias) fallas.push('el alias no coincide');
    const canal = d.canalSalida;
    if (canal !== undefined && canal !== 'graph' && canal !== 'rele') fallas.push('canalSalida tiene un valor desconocido');
    if (fallas.length) salida.resultados.push(res('1a', 'Ruta del número', FALLA, fallas.join('; ')));
    else {
      salida.phoneId = docs[0].id;
      salida.canal = canal === 'rele' ? 'rele' : 'graph';
      salida.resultados.push(res('1a', 'Ruta del número', OK, `tenant coincide, activa, alias coincide, canal de salida ${canal === 'rele' ? 'relé' : 'graph'}`,
        canal === 'rele' ? { aviso: 'el canal de salida es el relé, no graph: confirme que es lo deseado' } : {}));
    }
  }
  // 1b
  if (!ficha.exists) { salida.resultados.push(res('1b', 'Ficha del comercio', FALLA, 'no existe la ficha del comercio')); return salida; }
  const f = ficha.data() ?? {};
  const fallas = [];
  if (f.estado !== 'activo') fallas.push('el comercio no está activo');
  if (f.consolaConversaciones !== 'nueva') fallas.push('consolaConversaciones no es "nueva"');
  if (esTenantExcluido(cfg.tenant, env) || nombreExcluido(f.nombre, env)) fallas.push('comercio EXCLUIDO (NOVUCHAT_TENANTS_EXCLUIDOS)');
  const medios = cfg.medios === true
    ? `; personaPuedeEnviarMedios hoy: ${hay(f, 'personaPuedeEnviarMedios') ? (typeof f.personaPuedeEnviarMedios === 'boolean' ? String(f.personaPuedeEnviarMedios) : 'no booleano') : 'ausente'}`
    : '';
  const actual = hay(f, 'personaPuedeEscribir') ? (typeof f.personaPuedeEscribir === 'boolean' ? String(f.personaPuedeEscribir) : 'no booleano') : 'ausente';
  if (fallas.length) salida.resultados.push(res('1b', 'Ficha del comercio', FALLA, fallas.join('; ')));
  else salida.resultados.push(res('1b', 'Ficha del comercio', OK, `activo, consola nueva, no excluido; personaPuedeEscribir hoy: ${actual}${medios}`));
  return salida;
}

function ejecutarGcloud(deps, args) {
  try {
    const r = deps.gcloud(args);
    return r && r.code === 0 ? { ok: true, stdout: String(r.stdout ?? '') } : { ok: false, stdout: '' };
  } catch {
    return { ok: false, stdout: '' };
  }
}

/** 3. Las cinco Functions ACTIVE. Devuelve también la versión fijada del secreto en `enviarComoPersona`. */
export function chequeoFunciones(cfg, deps) {
  const salida = { resultado: null, versionSecreto: null, descripcion: null };
  const inactivas = [];
  let noLeidas = 0;
  for (const nombre of FUNCIONES) {
    const r = ejecutarGcloud(deps, ['functions', 'describe', nombre, '--gen2', '--region', REGION, '--project', cfg.proyecto, '--format=json']);
    let j = null;
    if (r.ok) { try { j = JSON.parse(r.stdout); } catch { j = null; } }
    if (!j) { noLeidas += 1; continue; }
    if (j.state !== 'ACTIVE') inactivas.push(nombre);
    if (nombre === 'enviarComoPersona') {
      salida.descripcion = j;
      const v = (j.serviceConfig?.secretEnvironmentVariables ?? []).find((x) => x?.key === SECRETO || x?.secret === SECRETO);
      salida.versionSecreto = typeof v?.version === 'string' && v.version !== '' ? v.version : null;
    }
  }
  if (inactivas.length) salida.resultado = res('3', 'Functions activas', FALLA, `no están ACTIVE: ${inactivas.join(', ')}`);
  else if (noLeidas) salida.resultado = noSePudo('3', 'Functions activas', `no pude leer ${noLeidas} de las ${FUNCIONES.length} Functions (gcloud)`);
  else salida.resultado = res('3', 'Functions activas', OK, `las ${FUNCIONES.length} están ACTIVE`);
  return salida;
}

const MOTIVO_SIN_ALIAS = 'el secreto no tiene la clave del alias';
function entradaDelAlias(texto, alias) {
  let m;
  try { m = JSON.parse(texto); } catch { return { ok: false, motivo: 'el secreto no es JSON' }; }
  if (m === null || typeof m !== 'object' || Array.isArray(m)) return { ok: false, motivo: 'el secreto no es un objeto' };
  if (!hay(m, alias)) return { ok: false, motivo: MOTIVO_SIN_ALIAS };
  const e = m[alias];
  if (e === null || typeof e !== 'object') return { ok: false, motivo: 'la entrada del alias no es un objeto' };
  return { ok: true, ruta: e.ruta, clave: e.clave };
}

/** 2. El secreto de la versión fijada. Devuelve la ruta (en memoria) para 4d y 6; nunca se imprime. */
export function chequeoSecreto(cfg, deps, versionFijada, base) {
  const salida = { resultado: null, ruta: null, hostAjeno: false };
  if (versionFijada === null) {
    salida.resultado = noSePudo('2', 'Secreto del timbre', 'no pude saber qué versión del secreto tiene fijada enviarComoPersona');
    return salida;
  }
  const leer = (version) => ejecutarGcloud(deps, ['secrets', 'versions', 'access', version, '--secret', SECRETO, '--project', cfg.proyecto]);
  const fijada = leer(versionFijada);
  if (!fijada.ok) { salida.resultado = noSePudo('2', 'Secreto del timbre', 'no pude leer la versión fijada del secreto'); return salida; }
  let e = entradaDelAlias(fijada.stdout, cfg.alias);
  // D1 (Andres, 21/11/2026): sin redespliegue, la versión fijada de la Function todavía no trae el alias nuevo. Con
  // `--sin-redespliegue`, y SOLO por esa causa, se acepta el alias presente en `latest`: el timbre llega con la próxima
  // etiqueta y mientras tanto entra el barrido del flujo. Cualquier otra falla del secreto sigue siendo FALLA.
  let soloEnLatest = false;
  if (!e.ok && cfg.sinRedespliegue === true && versionFijada !== 'latest' && e.motivo === MOTIVO_SIN_ALIAS) {
    const ult = leer('latest');
    const u = ult.ok ? entradaDelAlias(ult.stdout, cfg.alias) : { ok: false };
    if (u.ok) { e = u; soloEnLatest = true; }
  }
  if (!e.ok) { salida.resultado = res('2', 'Secreto del timbre', FALLA, e.motivo); return salida; }
  const fallas = [];
  let url = null;
  try { url = new URL(String(e.ruta)); } catch { url = null; }
  if (!url || url.protocol !== 'https:') fallas.push('la ruta no es https');
  if (typeof e.clave !== 'string' || e.clave.length < CLAVE_MINIMA) fallas.push(`la clave tiene menos de ${CLAVE_MINIMA} caracteres`);
  let hostOk = null;
  if (url && base) { hostOk = url.host === new URL(base).host; if (!hostOk) { fallas.push('el host de la ruta no es el de N8N_BASE_URL'); salida.hostAjeno = true; } }
  if (fallas.length) { salida.resultado = res('2', 'Secreto del timbre', FALLA, fallas.join('; ')); return salida; }
  salida.ruta = url.toString();
  const avisos = [];
  if (hostOk === null) avisos.push('no se pudo comparar el host (falta N8N_BASE_URL válido)');
  if (soloEnLatest) avisos.push('AVISO: el timbre llega con la próxima etiqueta; mientras tanto, el barrido (el alias está en latest, no en la versión fijada de la Function)');
  else if (versionFijada !== 'latest') {
    const ultima = leer('latest');
    if (!ultima.ok) avisos.push('no pude leer latest para compararla');
    else {
      const u = entradaDelAlias(ultima.stdout, cfg.alias);
      const igual = u.ok && sha(u.ruta) === sha(e.ruta) && sha(u.clave) === sha(e.clave);
      if (!igual) avisos.push('la versión fijada DIFIERE de latest para este alias (un despliegue nuevo la cambiaría)');
    }
  }
  salida.resultado = res('2', 'Secreto del timbre', hostOk === null ? NO_SE_PUDO : OK,
    hostOk === null ? 'alias presente, ruta https y clave suficiente, pero no se pudo comparar el host con n8n'
      : 'alias presente, ruta https del host de n8n y clave suficiente',
    avisos.length ? { aviso: avisos.join('; ') } : {});
  return salida;
}

const nodoPor = (nodos, nombre) => nodos.find((n) => n?.name === nombre);
const credDe = (nodo) => {
  const c = nodo?.credentials;
  if (!c || typeof c !== 'object') return null;
  const tipos = Object.keys(c);
  if (tipos.length !== 1) return null;
  const ref = c[tipos[0]];
  return { tipo: tipos[0], id: String(ref?.id ?? ''), nombre: String(ref?.name ?? '') };
};

/** La lista completa de flujos (solo GET, con paginación). `{ ok: true, lista }` o `{ ok: false, motivo }`. */
export async function leerListaDeFlujos(n8n) {
  let lista = [];
  let cursor = null;
  try {
    for (let pagina = 0; pagina < 10; pagina++) {
      const r = await n8n(`/workflows?limit=250${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
      if (r.status !== 200 || !Array.isArray(r.json?.data)) return { ok: false, motivo: `n8n no respondió como se esperaba (HTTP ${r.status || 'sin respuesta'})` };
      lista = lista.concat(r.json.data);
      cursor = r.json.nextCursor ?? null;
      if (!cursor) break;
    }
    if (cursor) return { ok: false, motivo: 'la lista de flujos de n8n no terminó en 10 páginas' };
  } catch {
    return { ok: false, motivo: 'n8n no es accesible' };
  }
  return { ok: true, lista };
}

const PREFIJO_SALIDA = 'NovuChat — Salida de persona';

/** El número como lo lee `_digitos` del cargador: quita espacios y un `=` inicial de n8n, admite enteros; si no son dígitos, null. */
function digitos(valor) {
  let v;
  if (typeof valor === 'number') { if (!Number.isSafeInteger(valor)) return null; v = String(valor); }
  else if (typeof valor === 'string') { v = valor.trim(); if (v.startsWith('=')) v = v.slice(1).trim(); }
  else return null;
  return /^[0-9]+$/.test(v) ? v : null;
}

/** ¿Algún nodo Set del flujo fija un `phoneNumberId*` / `phone_number_id` IGUAL a `phoneId`? */
function fijaElNumero(nodos, phoneId) {
  const buscado = digitos(phoneId);
  if (buscado === null) return false;
  return nodos.some((n) => {
    if (!String(n?.type ?? '').endsWith('.set')) return false;
    const asig = [n.parameters?.assignments?.assignments, n.parameters?.values?.string].filter(Array.isArray).flat();
    return asig.some((a) => (/^phonenumberid/i.test(String(a?.name ?? '')) || a?.name === 'phone_number_id') && digitos(a?.value) === buscado);
  });
}

/**
 * Por dónde envía el asistente PUBLICADO (activo) de un número: 'rele' | 'graph' | 'ambos' | null. Puro. No mira el flujo de
 * salida (`idSalida`) ni ninguna «Salida de persona».
 *
 * La lista de n8n trae el BORRADOR: si un asistente activo del número tiene `versionId` distinto de `activeVersionId` (o le
 * falta alguno) devuelve 'sin-publicar'. Si la lista no trae `activeVersionId` en ningún flujo (n8n viejo), no se puede saber
 * si lo leído es lo publicado: 'sin-version'.
 */
export function canalDelAsistente(lista, phoneId, idSalida) {
  const flujos = Array.isArray(lista) ? lista : [];
  const delNumero = flujos.filter((w) => w?.active === true && !(idSalida !== null && idSalida !== undefined && w.id === idSalida)
    && !String(w.name ?? '').startsWith(PREFIJO_SALIDA) && Array.isArray(w.nodes) && Boolean(phoneId) && fijaElNumero(w.nodes, phoneId));
  if (!delNumero.length) return null;
  if (!flujos.some((w) => hay(w, 'activeVersionId'))) return 'sin-version';
  if (delNumero.some((w) => !w.versionId || !w.activeVersionId || w.versionId !== w.activeVersionId)) return 'sin-publicar';
  let rele = false;
  let graph = false;
  for (const n of delNumero.flatMap((w) => w.nodes)) {
    if (n?.disabled === true || !String(n?.type ?? '').endsWith('.httpRequest')) continue;
    const url = String(n.parameters?.url ?? '');
    if (url.includes('/v1/envio/mensajes/')) rele = true;
    // El host se compara anclado al inicio de la URL (o de la expresión `=https://…`), no por subcadena: este script solo LEE flujos, nunca llama a Graph.
    else if (/^=?https:\/\/graph\.facebook\.com\//i.test(url.trim()) && url.includes('/messages')) graph = true;
  }
  if (rele && graph) return 'ambos';
  return rele ? 'rele' : graph ? 'graph' : null;
}

/** Por qué `canalDelAsistente` no decide el canal; null si decide ('rele' o 'graph'). */
export function motivoSinDecidir(asistente) {
  if (asistente === 'rele' || asistente === 'graph') return null;
  if (asistente === 'sin-publicar') return 'el asistente tiene cambios sin publicar';
  if (asistente === 'sin-version') return 'n8n no informa la versión publicada del asistente: no decide el canal';
  if (asistente === 'ambos') return 'el asistente de este número envía por el relé y por Graph: no decide el canal';
  return 'no encontré un asistente activo de este número que envíe: no decide el canal';
}

const RELE_INERTE = 'relay-inerte.invalid';

/** 4h. Puro. El canal de la ruta, el del flujo de salida y el del asistente publicado tienen que decir lo mismo. */
export function chequeoCanal({ canal, nodos, lista, phoneId, idSalida }) {
  const t = TITULOS_N8N['4h'];
  if (canal !== 'rele' && canal !== 'graph') return noSePudo('4h', t, 'sin el canal de la ruta (ver 1a)');
  if (!phoneId) return noSePudo('4h', t, 'sin el id de la ruta (ver 1a)');
  const f = [];
  const porRele = nodoPor(nodos, 'Enviar por el relé');
  const porGraph = nodoPor(nodos, 'Enviar por Graph');
  if (canal === 'rele') {
    const asig = nodoPor(nodos, 'Config base')?.parameters?.assignments?.assignments;
    const base = Array.isArray(asig) ? asig.find((a) => a?.name === 'releBaseUrl')?.value : undefined;
    if (!porRele || porRele.disabled === true) f.push('la ruta es «rele» y el flujo de salida no tiene activo el nodo Enviar por el relé');
    if (typeof base !== 'string' || base === '') f.push('la ruta es «rele» y Config base no tiene la URL del relé');
    else if (base.includes(RELE_INERTE)) f.push('la ruta es «rele» y el relé del flujo de salida es el INERTE');
    else if (/REEMPLAZAR/.test(base)) f.push('la ruta es «rele» y la URL del relé conserva un marcador');
    const cred = credDe(porRele);
    if (cred && /^Relé inerte/.test(cred.nombre)) f.push('la ruta es «rele» y Enviar por el relé usa la credencial inerte');
    else if (cred && /REEMPLAZAR/.test(cred.nombre)) f.push('la ruta es «rele» y la credencial del relé conserva un marcador');
  } else {
    if (!porGraph || porGraph.disabled === true) f.push('la ruta es «graph» y el flujo de salida no tiene activo el nodo Enviar por Graph');
    else {
      const g = credDe(porGraph);
      const r = credDe(porRele);
      if (g && r && ((g.id !== '' && g.id === r.id) || (g.nombre !== '' && g.nombre === r.nombre))) f.push('la ruta es «graph» y Enviar por Graph usa la MISMA credencial que el relé');
    }
  }
  const asistente = canalDelAsistente(lista, phoneId, idSalida);
  if (asistente === 'rele' && canal === 'graph') f.push('el asistente de este número envía por el relé y la ruta dice «graph»');
  if (asistente === 'graph' && canal === 'rele') f.push('el asistente de este número envía por Graph y la ruta dice «rele»');
  const sinDecidir = motivoSinDecidir(asistente);
  const aviso = sinDecidir === null ? {} : { aviso: asistente === 'sin-publicar' && canal === 'graph' ? `${sinDecidir}; no se pudo cotejar el canal` : sinDecidir };
  if (f.length) return res('4h', t, FALLA, f.join('; '), aviso);
  // Solo una ruta «rele» exige un asistente que decida: por Graph, un borrador sin publicar no corta a un comercio sano.
  if (sinDecidir !== null && canal === 'rele') return noSePudo('4h', t, sinDecidir);
  return res('4h', t, OK, `la ruta es «${canal}» y el flujo de salida${asistente === canal ? ' y el asistente publicado coinciden' : ' coincide'}`, aviso);
}

/** 4a a 4e, 4h y 5a. `n8n(ruta)` devuelve `{ status, json }` (solo GET). */
export async function chequeoN8n(cfg, n8n, rutaDelSecreto, phoneId, ahora = Date.now(), canal = null) {
  const R = [];
  const todos = (motivo) => IDS_N8N.map((id) => noSePudo(id, TITULOS_N8N[id], motivo));
  const leida = await leerListaDeFlujos(n8n);
  if (!leida.ok) return { resultados: todos(leida.motivo), flujoId: null };
  const { lista } = leida;
  const nombre = nombreDelFlujo(cfg.alias);
  const coinciden = lista.filter((w) => w?.name === nombre);
  if (coinciden.length !== 1) {
    const m = coinciden.length === 0 ? 'no existe el flujo de este alias' : 'hay más de un flujo con ese nombre';
    return { resultados: [res('4a', TITULOS_N8N['4a'], FALLA, m), ...IDS_N8N.filter((id) => id !== '4a').map((id) => noSePudo(id, TITULOS_N8N[id], 'sin flujo que revisar'))], flujoId: null };
  }
  let w;
  try {
    const r = await n8n(`/workflows/${encodeURIComponent(String(coinciden[0].id))}`);
    if (r.status !== 200 || !r.json || !Array.isArray(r.json.nodes)) return { resultados: todos(`no pude leer el flujo (HTTP ${r.status || 'sin respuesta'})`), flujoId: null };
    w = r.json;
  } catch {
    return { resultados: todos('n8n dejó de responder al leer el flujo'), flujoId: null };
  }
  const nodos = w.nodes;
  // 4a
  const f4a = [];
  if (w.active !== true) f4a.push('el flujo no está activo');
  if (typeof w.activeVersionId !== 'string' || w.activeVersionId === '') f4a.push('no hay versión publicada (activeVersionId)');
  else if (w.versionId !== w.activeVersionId) f4a.push('el borrador es distinto de la versión publicada (falta Publish)');
  R.push(f4a.length ? res('4a', TITULOS_N8N['4a'], FALLA, f4a.join('; ')) : res('4a', TITULOS_N8N['4a'], OK, 'existe una vez, activo y versionId igual a activeVersionId'));
  // 4b
  const esperado = [['Timbre', ['httpHeaderAuth']], ['Reclamar', ['httpHeaderAuth']], ['Confirmar', ['httpHeaderAuth']],
    ['Enviar por el relé', ['httpHeaderAuth']], ['Enviar por Graph', ['whatsAppApi', 'httpHeaderAuth']]];
  const f4b = [];
  const creds = {};
  // Una línea que solo envía por el relé se carga SIN los nodos de Graph: no se exige lo que no debe estar.
  const sinGraph = canal === 'rele' && !nodoPor(nodos, 'Enviar por Graph');
  for (const [nom, tipos] of esperado.filter(([nom]) => !(sinGraph && nom === 'Enviar por Graph'))) {
    const n = nodoPor(nodos, nom);
    if (!n) { f4b.push(`falta el nodo ${nom}`); continue; }
    const c = credDe(n);
    if (!c || c.id === '' || c.nombre === '') f4b.push(`${nom} no tiene exactamente una credencial con id y nombre`);
    else if (!tipos.includes(c.tipo)) f4b.push(`${nom} usa una credencial de tipo inesperado`);
    else if (/REEMPLAZAR/.test(c.nombre)) f4b.push(`${nom} conserva un marcador sin reponer`);
    else creds[nom] = c;
  }
  const tipoEnvio = creds['Enviar por Graph']?.tipo;
  R.push(f4b.length ? res('4b', TITULOS_N8N['4b'], FALLA, f4b.join('; '))
    : sinGraph ? res('4b', TITULOS_N8N['4b'], OK, 'las cuatro credenciales por nombre y tipo; sin rol de envío por Graph (la ruta es «rele»)')
      : res('4b', TITULOS_N8N['4b'], OK, `las cinco credenciales por nombre y tipo; tipo de la del rol envío: ${tipoEnvio}`, { tipoEnvio }));
  // 4c
  if (!creds['Reclamar'] || !creds['Confirmar'] || (!sinGraph && !creds['Enviar por Graph']) || !creds['Enviar por el relé']) R.push(noSePudo('4c', TITULOS_N8N['4c'], 'faltan credenciales que comparar (ver 4b)'));
  else {
    const ing = creds['Reclamar'];
    const f = [];
    if (creds['Confirmar'].id !== ing.id) f.push('Reclamar y Confirmar no usan la misma credencial de ingesta');
    for (const rol of ['Enviar por Graph', 'Enviar por el relé', 'Timbre']) {
      if (creds[rol] && (creds[rol].id === ing.id || creds[rol].nombre === ing.nombre)) f.push(`${rol} usa la credencial de ingesta`);
    }
    const g = creds['Enviar por Graph'];
    const rl = creds['Enviar por el relé'];
    if (canal === 'rele' && g && (g.id === rl.id || g.nombre === rl.nombre)) f.push('Enviar por Graph usa la credencial del relé');
    R.push(f.length ? res('4c', TITULOS_N8N['4c'], FALLA, f.join('; ')) : res('4c', TITULOS_N8N['4c'], OK, 'la credencial de ingesta no es la de envío, ni la del relé, ni la del timbre'));
  }
  // 4d
  const timbre = nodoPor(nodos, 'Timbre');
  const path = timbre?.parameters?.path;
  if (rutaDelSecreto === null) R.push(noSePudo('4d', TITULOS_N8N['4d'], 'sin la ruta del secreto (ver 2)'));
  else if (typeof path !== 'string' || path === '' || /REEMPLAZAR/.test(path)) R.push(res('4d', TITULOS_N8N['4d'], FALLA, 'el nodo Timbre no tiene un path real'));
  else {
    const cola = new URL(rutaDelSecreto).pathname.replace(/^\/webhook\//, '').replace(/^\/+|\/+$/g, '');
    const limpio = path.replace(/^\/+|\/+$/g, '');
    R.push(sha(cola) === sha(limpio) && new URL(rutaDelSecreto).pathname.startsWith('/webhook/')
      ? res('4d', TITULOS_N8N['4d'], OK, 'el path del Timbre coincide con la ruta del secreto (sha256 en memoria)')
      : res('4d', TITULOS_N8N['4d'], FALLA, 'el path del Timbre NO coincide con la ruta del secreto'));
  }
  // 4e
  const config = nodoPor(nodos, 'Config base');
  const asig = config?.parameters?.assignments?.assignments;
  const idFlujo = Array.isArray(asig) ? asig.find((a) => a?.name === 'phoneNumberId')?.value : undefined;
  if (phoneId === null) R.push(noSePudo('4e', TITULOS_N8N['4e'], 'sin el id de la ruta (ver 1a)'));
  else if (typeof idFlujo !== 'string' || idFlujo === '' || /REEMPLAZAR/.test(idFlujo)) R.push(res('4e', TITULOS_N8N['4e'], FALLA, 'Config base no tiene un phoneNumberId real'));
  else R.push(idFlujo === phoneId ? res('4e', TITULOS_N8N['4e'], OK, 'el phoneNumberId del flujo coincide con la ruta')
    : res('4e', TITULOS_N8N['4e'], FALLA, 'el phoneNumberId del flujo NO coincide con la ruta'));
  // 4f
  if (f4a.some((m) => /versión publicada|borrador/.test(m))) R.push(noSePudo('4f', TITULOS_N8N['4f'], 'el borrador no es lo publicado (ver 4a)'));
  else R.push(chequeoAdjuntos(nodos, w.connections, cfg.medios === true, canal));
  // 4g
  if (f4a.some((m) => /versión publicada|borrador/.test(m))) R.push(noSePudo('4g', TITULOS_N8N['4g'], 'el borrador no es lo publicado (ver 4a)'));
  else R.push(chequeoPlantillas(nodos, cfg.plantillas === true));
  // 4h
  R.push(chequeoCanal({ canal, nodos, lista, phoneId, idSalida: coinciden[0].id }));
  // 5a
  try {
    const r = await n8n(`/executions?workflowId=${encodeURIComponent(String(coinciden[0].id))}&limit=50`);
    if (r.status !== 200 || !Array.isArray(r.json?.data)) R.push(noSePudo('5a', TITULOS_N8N['5a'], `no pude leer las ejecuciones (HTTP ${r.status || 'sin respuesta'})`));
    else {
      const recientes = r.json.data.filter((x) => { const t = Date.parse(x?.startedAt ?? ''); return Number.isFinite(t) && ahora - t <= VENTANA_EJECUCIONES_MS; });
      const malas = recientes.filter((x) => x.status === 'error' || x.status === 'crashed').length;
      // Un flujo con éxitos y fallas en «none» (D-B3-1, 13/11/2026) no deja ejecución que listar: no es que el barrido esté detenido.
      const sinRegistro = w?.settings?.saveDataSuccessExecution === 'none' && w?.settings?.saveDataErrorExecution === 'none';
      // Sin registro posible no hay nada que comprobar: se muestra como NO SE PUDO pero no entra en el veredicto.
      if (recientes.length === 0) R.push(sinRegistro
        ? res('5a', TITULOS_N8N['5a'], NO_SE_PUDO, 'el flujo no guarda ejecuciones (ajustes «none»): una falla se busca en el registro del contenedor de n8n y en el estado del mensaje', { informativo: true })
        : noSePudo('5a', TITULOS_N8N['5a'], 'no hay ejecuciones en la última hora (el barrido corre cada minuto)'));
      else R.push(malas ? res('5a', TITULOS_N8N['5a'], FALLA, `${malas} de ${recientes.length} ejecuciones de la última hora terminaron en error`)
        : res('5a', TITULOS_N8N['5a'], OK, `${recientes.length} ejecuciones en la última hora, ninguna con error`));
    }
  } catch {
    R.push(noSePudo('5a', TITULOS_N8N['5a'], 'n8n dejó de responder al leer las ejecuciones'));
  }
  return { resultados: R, flujoId: coinciden[0].id };
}

const CABECERA_ADJUNTOS = 'X-NovuChat-Adjuntos';
const CABECERA_ADJUNTOS_RELE = 'X-NovuChat-Adjuntos-Rele';
const NODOS_ADJUNTO_RELE = ['Subir al relé', 'Enviar adjunto por el relé'];
const NODO_REPARTO = 'Por canal';
const NODOS_FINALES = ['Resultado del envío', 'Confirmar'];
const nota4f = ' (informativo: sin --medios no cuenta para el veredicto)';

/** Nodos alcanzables desde `origen` recorriendo `connections` SOLO por nodos que existen y no están desactivados. */
function alcanzables(nodos, conexiones, origen) {
  const vivos = new Set(nodos.filter((n) => typeof n?.name === 'string' && n.disabled !== true).map((n) => n.name));
  const vistos = [];
  if (!vivos.has(origen) || conexiones === null || typeof conexiones !== 'object') return vistos;
  const cola = [origen];
  while (cola.length) {
    const actual = cola.shift();
    if (!hay(conexiones, actual)) continue;
    for (const rama of conexiones[actual]?.main ?? []) {
      for (const c of Array.isArray(rama) ? rama : []) {
        if (typeof c?.node === 'string' && vivos.has(c.node) && !vistos.includes(c.node)) { vistos.push(c.node); cola.push(c.node); }
      }
    }
  }
  return vistos;
}

/**
 * 4f. Puro. Informativo salvo que se pida `--medios`: sin esa opción su fallo no cambia el veredicto.
 * Exige: `Reclamar` activo con `sendHeaders === true` y `X-NovuChat-Adjuntos: 1`; `Leer adjunto` y `Subir a Meta` activos;
 * y la cadena real: `Leer adjunto` alcanzable desde `Por canal`, `Subir a Meta` alcanzable desde `Leer adjunto` y,
 * desde `Subir a Meta`, el envío y la confirmación (`Resultado del envío` o `Confirmar`), todo por nodos existentes y activos.
 * Con `canal === 'rele'` exige además `X-NovuChat-Adjuntos-Rele: 1`, la cadena por el relé (`Por canal` → `Leer adjunto` →
 * `Subir al relé` → `Enviar adjunto por el relé` → nodo final) y la credencial de `Enviar por el relé` en los dos nodos nuevos.
 */
export function chequeoAdjuntos(nodos, conexiones, medios, canal = null) {
  const porRele = canal === 'rele';
  const [subida, envio] = porRele ? NODOS_ADJUNTO_RELE : ['Subir a Meta', null];
  const f = [];
  const reclamar = nodoPor(nodos, 'Reclamar');
  if (!reclamar) f.push('falta el nodo Reclamar');
  else {
    if (reclamar.disabled === true) f.push('el nodo Reclamar está desactivado');
    if (reclamar.parameters?.sendHeaders !== true) f.push('Reclamar no envía cabeceras (sendHeaders no es true)');
    const cab = reclamar.parameters?.headerParameters?.parameters;
    for (const nombre of porRele ? [CABECERA_ADJUNTOS, CABECERA_ADJUNTOS_RELE] : [CABECERA_ADJUNTOS]) {
      const h = Array.isArray(cab) ? cab.find((x) => String(x?.name ?? '').toLowerCase() === nombre.toLowerCase()) : undefined;
      if (!h) f.push(`Reclamar no manda la cabecera ${nombre}`);
      else if (String(h.value) !== '1') f.push(`la cabecera ${nombre} de Reclamar no vale 1`);
    }
  }
  for (const nom of [NODO_REPARTO, 'Leer adjunto', subida, ...(envio ? [envio] : [])]) {
    const n = nodoPor(nodos, nom);
    if (!n) f.push(`falta el nodo ${nom}`);
    else if (n.disabled === true) f.push(`el nodo ${nom} está desactivado`);
  }
  if (porRele) {
    const base = credDe(nodoPor(nodos, 'Enviar por el relé'));
    if (!base || base.id === '') f.push('Enviar por el relé no tiene una credencial con la que comparar');
    else {
      for (const nom of NODOS_ADJUNTO_RELE) {
        const n = nodoPor(nodos, nom);
        const c = credDe(n);
        if (n && (!c || c.id !== base.id || c.tipo !== base.tipo)) f.push(`${nom} no usa la misma credencial que Enviar por el relé`);
      }
    }
  }
  if (!f.length) {
    // Por el relé la cadena se recorre sin `Reclamar`: el bucle del barrido volvería a `Por canal` y un corte no se notaría.
    const red = porRele ? nodos.filter((n) => n?.name !== 'Reclamar') : nodos;
    const llega = (de, a) => alcanzables(red, conexiones, de).includes(a);
    if (!llega(NODO_REPARTO, 'Leer adjunto')) f.push(`Leer adjunto no es alcanzable desde ${NODO_REPARTO}`);
    else if (!llega('Leer adjunto', subida)) f.push(`${subida} no es alcanzable desde Leer adjunto`);
    else if (envio && !llega(subida, envio)) f.push(`${envio} no es alcanzable desde ${subida}`);
    else if (!NODOS_FINALES.some((x) => llega(envio ?? subida, x))) f.push(`la salida de ${envio ?? subida} no llega al ${envio ? 'nodo final' : 'envío ni a la confirmación'}`);
  }
  const t = TITULOS_N8N['4f'];
  const extra = { obligatorio: false, informativo: !medios };
  const cadena = [NODO_REPARTO, 'Leer adjunto', subida, ...(envio ? [envio] : [])].join(' → ');
  const cabeceras = porRele ? `${CABECERA_ADJUNTOS}: 1 y ${CABECERA_ADJUNTOS_RELE}: 1` : `${CABECERA_ADJUNTOS}: 1`;
  return f.length ? res('4f', t, FALLA, f.join('; '), extra)
    : res('4f', t, OK, `Reclamar manda ${cabeceras} y la cadena ${cadena} → confirmación está conectada y activa`, extra);
}

const CABECERA_PLANTILLAS = 'x-novuchat-plantillas';
const nota4g = ' (informativo: sin --plantillas no cuenta para el veredicto)';

/**
 * 4g. Puro. Informativo salvo que se pida `--plantillas` (Retomar): la salida publicada admite plantillas si `Reclamar`
 * está activo y manda la cabecera `x-novuchat-plantillas: 1` (contrato C5). Sin ella el servidor nunca entrega una
 * plantilla a ese flujo (queda pendiente y caduca), así que `personaPuedeRetomar` no debe encenderse.
 */
export function chequeoPlantillas(nodos, plantillas) {
  const f = [];
  const reclamar = nodoPor(nodos, 'Reclamar');
  if (!reclamar) f.push('falta el nodo Reclamar');
  else {
    if (reclamar.disabled === true) f.push('el nodo Reclamar está desactivado');
    if (reclamar.parameters?.sendHeaders !== true) f.push('Reclamar no envía cabeceras (sendHeaders no es true)');
    const cab = reclamar.parameters?.headerParameters?.parameters;
    const h = Array.isArray(cab) ? cab.find((x) => String(x?.name ?? '').toLowerCase() === CABECERA_PLANTILLAS) : undefined;
    if (!h) f.push(`Reclamar no manda la cabecera ${CABECERA_PLANTILLAS}`);
    else if (String(h.value) !== '1') f.push(`la cabecera ${CABECERA_PLANTILLAS} de Reclamar no vale 1`);
  }
  const t = TITULOS_N8N['4g'];
  const extra = { obligatorio: false, informativo: !plantillas };
  return f.length ? res('4g', t, FALLA, f.join('; '), extra)
    : res('4g', t, OK, `Reclamar manda ${CABECERA_PLANTILLAS}: 1; la salida publicada admite plantillas`, extra);
}

const IDS_N8N = ['4a', '4b', '4c', '4d', '4e', '4f', '4g', '4h', '5a'];
const TITULOS_N8N = {
  '4a': 'Flujo n8n activo y publicado', '4b': 'Credenciales por rol y tipo', '4c': 'Ingesta distinta de envío',
  '4d': 'Timbre = ruta del secreto', '4e': 'phoneNumberId del flujo = ruta', '4f': 'El flujo publicado lleva la rama de adjuntos', '4g': 'El flujo publicado admite plantillas (Retomar)', '4h': 'Canal de la ruta = canal del flujo', '5a': 'Ejecuciones recientes sin error',
};

/** 5b. Solo conteos. Primero las solicitudes TOTALES (el barrido corre cada minuto): con 0 el filtro no sirve. */
export function chequeoLogs(cfg, deps) {
  const T = 'Sin 401 de reclamarSalidaPersona (10 min)';
  const base = 'resource.type="cloud_run_revision" AND resource.labels.service_name="reclamarsalidapersona" AND httpRequest.status>=100';
  const contar = (filtro) => {
    const r = ejecutarGcloud(deps, ['logging', 'read', filtro, '--project', cfg.proyecto, '--freshness=10m', '--limit=1000', '--format=json']);
    if (!r.ok) return null;
    try { const j = JSON.parse(r.stdout || '[]'); return Array.isArray(j) ? j.length : null; } catch { return null; }
  };
  const total = contar(base);
  if (total === null) return noSePudo('5b', T, 'Cloud Logging no es accesible o su respuesta no se entendió');
  if (total === 0) return noSePudo('5b', T, 'cero solicitudes totales en 10 minutos: el filtro o el servicio no coinciden (no se puede afirmar que no hay 401)');
  const n = contar(`${base} AND httpRequest.status=401`);
  if (n === null) return noSePudo('5b', T, 'no pude contar los 401');
  return n === 0 ? res('5b', T, OK, `cero 401 de ${total} solicitudes en los últimos 10 minutos`)
    : res('5b', T, FALLA, `${n} respuestas 401 de ${total} solicitudes en los últimos 10 minutos (la ingesta del flujo no autentica)`);
}

/** 6. Clave EQUIVOCADA => 403. Nunca la correcta. */
export async function chequeoTimbre(rutaDelSecreto, post) {
  const t = 'Timbre rechaza la clave equivocada';
  if (rutaDelSecreto === null) return noSePudo('6', t, 'sin la ruta del secreto (ver 2)');
  const falsa = `incorrecta-${randomBytes(12).toString('hex')}`;
  try {
    const status = await post(rutaDelSecreto, falsa);
    if (status === 403) return res('6', t, OK, 'respondió 403 a una clave equivocada');
    if (status === 200 || status === 201 || status === 204) return res('6', t, FALLA, 'el timbre ACEPTÓ una clave equivocada: está abierto');
    return res('6', t, FALLA, `respondió HTTP ${status} en vez de 403 (¿flujo inactivo o ruta distinta?)`);
  } catch {
    return noSePudo('6', t, 'el timbre no respondió');
  }
}

// ===========================================================================
// ORQUESTA
// ===========================================================================
/**
 * `deps`: `{ db, gcloud(args)->{code,stdout}, n8n(ruta)->{status,json}, n8nEntorno:{base,clave}, postTimbre(url,clave)->status,
 *            encender(args)->codigo, env, log, ahora }`. Devuelve el código de salida.
 */
export async function verificar(cfg, deps) {
  const log = deps.log ?? ((t) => console.log(t));
  const env = deps.env ?? process.env;
  if (esTenantExcluido(cfg.tenant, env)) { log('\n  ✗ Este comercio está EXCLUIDO (NOVUCHAT_TENANTS_EXCLUIDOS).\n'); return 2; }
  log(`\n  VERIFICAR SALIDA DE PERSONA (solo lectura) · ${cfg.entorno} · alias ${cfg.alias} · tenant ${cfg.tenant}\n`);

  const R = [];
  const fs = await chequeoFirestore(cfg, deps.db, env);
  R.push(...fs.resultados);
  const fn = chequeoFunciones(cfg, deps);
  const sec = chequeoSecreto(cfg, deps, fn.versionSecreto, deps.n8nEntorno?.base ?? '');
  R.push(sec.resultado, fn.resultado);

  let rN8n;
  if (!deps.n8nEntorno?.base || !deps.n8nEntorno?.clave) {
    rN8n = { resultados: IDS_N8N.map((id) => noSePudo(id, TITULOS_N8N[id], 'faltan N8N_BASE_URL o N8N_API_KEY válidas')) };
  } else if (sec.hostAjeno === true || (sec.ruta !== null && new URL(sec.ruta).host !== new URL(deps.n8nEntorno.base).host)) {
    rN8n = { resultados: IDS_N8N.map((id) => noSePudo(id, TITULOS_N8N[id], 'el host de N8N_BASE_URL no es el de la ruta del secreto: no se envía la clave de la API')) };
  } else {
    rN8n = await chequeoN8n(cfg, deps.n8n, sec.ruta, fs.phoneId, deps.ahora ?? Date.now(), fs.canal);
  }
  R.push(...rN8n.resultados);
  R.push(chequeoLogs(cfg, deps));
  if (cfg.probarTimbre) R.push(await chequeoTimbre(sec.ruta, deps.postTimbre));

  for (const r of R) {
    if (r.id !== '4f' && r.id !== '4g') continue;
    const pedido = r.id === '4f' ? cfg.medios === true : cfg.plantillas === true;
    r.obligatorio = false; r.informativo = !pedido;
    if (r.informativo && r.estado !== OK && !r.motivo.includes('informativo')) r.motivo += r.id === '4f' ? nota4f : nota4g;
  }   // también si quedó en NO SE PUDO
  R.sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const r of R) {
    log(`  [${r.estado.padEnd(10)}] ${r.id.padEnd(3)} ${r.titulo}: ${r.motivo}`);
    if (r.aviso) log(`                   aviso: ${r.aviso}`);
  }
  // Lo informativo (4f sin --medios) se muestra pero no entra en el veredicto ni en el resumen.
  const V = R.filter((r) => r.informativo !== true);
  const hayFallas = V.some((r) => r.estado === FALLA);
  const hayNoPudo = V.some((r) => r.estado === NO_SE_PUDO);
  const obligatoriosOk = V.filter((r) => r.obligatorio).every((r) => r.estado === OK);
  log(`\n  Resumen: ${V.filter((r) => r.estado === OK).length} OK, ${V.filter((r) => r.estado === FALLA).length} FALLA, ${V.filter((r) => r.estado === NO_SE_PUDO).length} NO SE PUDO.`);
  let codigo = hayFallas ? 1 : hayNoPudo ? 3 : 0;

  if (cfg.encender) {
    if (!obligatoriosOk) {
      log('  --encender: NO se invoca nada, porque los chequeos obligatorios (1 a 4) no están todos en OK.\n');
      return codigo === 0 ? 1 : codigo;
    }
    log(`  --encender: los chequeos obligatorios están en OK; se invoca aplicar-persona-puede-escribir ${cfg.aplicar ? 'CON --aplicar' : 'EN SECO'}.\n`);
    if (cfg.medios) log('  nota: --encender solo enciende personaPuedeEscribir; 4f (adjuntos) no es obligatorio para eso. Su resultado cuenta en el código de salida, no en esta invocación. personaPuedeEnviarMedios se enciende aparte (aplicar-persona-puede-enviar-medios.mjs).');
    const args = ['--proyecto', cfg.proyecto, '--tenant', cfg.tenant, '--valor', 'true'];
    if (cfg.aplicar) args.push('--aplicar', '--respaldo', cfg.respaldo, ...(cfg.confirmo ? ['--confirmo-produccion', cfg.confirmo] : []));
    const c = deps.encender(args);
    if (c === 0 || (c === 1 && !cfg.aplicar)) { /* el seco con un cambio pendiente (1) es lo esperado */ } else codigo = codigo === 0 ? (c === 2 ? 2 : 3) : codigo;
    log(`\n  aplicar-persona-puede-escribir terminó con salida ${c}.\n`);
  } else log('');
  return codigo;
}

// ===========================================================================
// PROCESO
// ===========================================================================
/**
 * GET de solo lectura a n8n. El pedido que LISTA los flujos espera 300 s y se repite UNA vez si no hubo
 * respuesta (timeout o fallo de red); jamás ante un HTTP distinto de 200 ni en otras rutas.
 * `fetchFn` y los plazos se inyectan para probarlo sin red.
 */
export function crearLectorN8n(entorno, fetchFn = fetch, esperas = { corta: ESPERA_MS, lista: ESPERA_LISTA_MS }) {
  return async (ruta) => {
    const esLista = ruta.startsWith('/workflows?');
    const intentos = esLista ? 2 : 1;
    for (let i = 0; i < intentos; i++) {
      try {
        const r = await fetchFn(`${entorno.base}/api/v1${ruta}`, { method: 'GET', headers: { 'X-N8N-API-KEY': entorno.clave, Accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(esLista ? esperas.lista : esperas.corta) });
        let json = null;
        try { json = await r.json(); } catch { json = null; }
        return { status: r.status, json };
      } catch { /* sin respuesta: se reintenta solo la lista, una vez */ }
    }
    return { status: 0, json: null };
  };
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
  const n8nEntorno = leerEntornoN8n(cfg.envArchivo);
  const aqui = dirname(fileURLToPath(import.meta.url));
  const deps = {
    db,
    n8nEntorno,
    gcloud: (args) => {
      const r = spawnSync('gcloud', [...args, '--quiet'], { encoding: 'utf8', timeout: 60_000, maxBuffer: 16 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
      return { code: r.status ?? 1, stdout: r.stdout ?? '' };
    },
    n8n: crearLectorN8n(n8nEntorno),
    postTimbre: async (url, clave) => {
      const r = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${clave}` }, redirect: 'manual', signal: AbortSignal.timeout(ESPERA_MS) });
      return r.status;
    },
    encender: (args) => spawnSync(process.execPath, [join(aqui, 'aplicar-persona-puede-escribir.mjs'), ...args], { stdio: 'inherit', env: process.env }).status ?? 3,
  };
  const codigo = await verificar(cfg, deps);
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
