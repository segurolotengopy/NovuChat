/**
 * LEER LAS CONVERSACIONES QUE LLEGARON DESDE UN ANUNCIO DE META — SOLO LECTURA.
 *
 * PARA QUÉ. Revisar qué respondió el asistente a los clientes que llegaron desde un anuncio (n8n no guarda esas conversaciones):
 * lista las conversaciones de un comercio que tienen `adId` y muestra sus mensajes. NO escribe nada, ni en Firestore ni en archivos:
 * solo hace `get` (lo verifica una prueba que lee este texto). La salida va únicamente a la pantalla.
 *
 * CORRERLO CONTRA PRODUCCIÓN PIDE EL BOTÓN DE ANDRES: muestra conversaciones de clientes. El script exige además
 * `--confirmo-produccion <tenant>`, con el mismo id que `--tenant`.
 *
 * A diferencia del script de referencia (`leer-config-negocio.mjs`), este SÍ admite el tenant del chat de NovuChat, los demos y el ensayo, a propósito.
 *
 *   node scripts/modulos/campanas/leer-conversaciones-de-anuncio.mjs --entorno staging|produccion --tenant <id> [opciones]
 *   node scripts/modulos/campanas/leer-conversaciones-de-anuncio.mjs --proyecto <id> --tenant <id> [opciones]
 *
 *   --desde <AAAA-MM-DD>   solo conversaciones con actividad desde las 00:00 (La Paz) de ese día.
 *   --max <n>              conversaciones a mostrar (por defecto 10, tope 50), las de actividad más reciente primero.
 *   --mensajes <n>         últimos mensajes de cada una (por defecto 30, tope 100).
 *   --solo-resumen         solo conteos por `adId` de TODAS las conversaciones con anuncio del recorrido (`--max` no aplica): no lee
 *                          ni imprime ningún mensaje.
 *   --confirmo-produccion <tenant>   obligatorio contra producción.
 *   --help                 esta ayuda.
 *
 * LECTURAS Y SU TOPE. No exige un índice nuevo: recorre `conversaciones` ordenadas por `ultimoEn` (índice simple, ya existe) y filtra
 * `adId` en memoria, hasta 500 conversaciones como máximo; las de más atrás quedan fuera y el script lo avisa. Costo máximo: 500
 * lecturas de conversaciones más `--max` × `--mensajes` de mensajes: 800 con los valores por defecto, 5.500 con los topes; con
 * `--solo-resumen`, 500 (recorre siempre hasta el final o hasta ese tope). 0 escrituras. 0 mensajes por conversación.
 *
 * `adId`, `campanaId` y `origen` describen la ÚLTIMA ventana de la conversación («ventana desde»): una ventana directa posterior los
 * borra, y los mensajes mostrados pueden incluir los de ventanas anteriores.
 *
 * PRIVACIDAD. El teléfono sale enmascarado (últimos 4 dígitos); el `adId`, completo. Dentro de los textos, todo número de 7 o más
 * dígitos (con o sin separadores) sale enmascarado, también montos o códigos largos. No se imprimen el nombre del contacto, el id del
 * proyecto ni la consulta de los enlaces. Los textos SÍ pueden traer otros datos que escribió el cliente.
 *
 * SALVAGUARDA DE PROYECTO: la de los demás scripts de plataforma (`comprobarProyecto`: lista blanca por `GCP_PROJECT_ID_STAGING` y
 * `GCP_PROJECT_ID_PROD`; `demo-*` solo contra el emulador), con las credenciales por defecto de gcloud.
 *
 * SALIDA. 0: hay conversaciones desde anuncio. 1: ninguna. 2: uso o salvaguarda (nada leído). 3: error de ejecución (solo
 * `e.code ?? e.name`).
 */
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ID_TENANT, comprobarProyecto } from '../../plataforma/aplicar-consola-conversaciones.mjs';
import { TOPES, esDeAnuncio, instanteDesde, lineasDeConversacion, lineasDeResumen } from './conversaciones-de-anuncio-logica.mjs';

const CON_VALOR = ['proyecto', 'entorno', 'tenant', 'desde', 'max', 'mensajes', 'confirmo-produccion'];
const CAMPOS_DE_CONVERSACION = ['telefono', 'adId', 'campanaId', 'campanaPor', 'origen', 'ultimoEn', 'atencionDesde'];
const CAMPOS_DE_MENSAJE = ['direccion', 'tipo', 'texto', 'ts'];

export const USO = '  node scripts/modulos/campanas/leer-conversaciones-de-anuncio.mjs --entorno staging|produccion --tenant <id> '
  + '[--desde <AAAA-MM-DD>] [--max <n>] [--mensajes <n>] [--solo-resumen] [--confirmo-produccion <tenant>]\n'
  + '  (en lugar de --entorno vale --proyecto <id>)';

export const AYUDA = `${USO}\n
  SOLO LECTURA. Contra producción pide el botón de Andres: muestra conversaciones de clientes.
  Contra producción es obligatorio --confirmo-produccion <tenant>, con el mismo id que --tenant.
  --max: por defecto ${TOPES.max}, tope ${TOPES.maxTope}. --mensajes: por defecto ${TOPES.mensajes}, tope ${TOPES.mensajesTope}.
  Dentro de los textos, todo número de 7 o más dígitos sale enmascarado (también montos o códigos largos).
  --solo-resumen cuenta todas las conversaciones con anuncio del recorrido: --max no aplica.
  Recorre como máximo ${TOPES.lectura} conversaciones (de actividad más reciente a más antigua) y filtra el adId en memoria.
  Lecturas como máximo: ${TOPES.lectura} + --max x --mensajes (${TOPES.lectura + TOPES.max * TOPES.mensajes} por defecto, ${TOPES.lectura + TOPES.maxTope * TOPES.mensajesTope} con los topes); con --solo-resumen, ${TOPES.lectura}.`;

export function analizarArgumentos(argv, env = process.env) {
  const problemas = [];
  const valores = { __proto__: null };
  let soloResumen = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--solo-resumen') { soloResumen = true; continue; }
    if (typeof a !== 'string' || !a.startsWith('--')) { problemas.push('argumento suelto (sin su opción)'); continue; }
    const nombre = a.slice(2);
    if (!CON_VALOR.includes(nombre)) { problemas.push(`opción desconocida: ${a.split('=')[0].slice(0, 40)}`); continue; }
    if (nombre in valores) problemas.push(`opción repetida: --${nombre}`);
    const valor = argv[i + 1];
    if (valor === undefined || valor.startsWith('--')) { problemas.push(`--${nombre} sin valor`); continue; }
    valores[nombre] = valor;
    i += 1;
  }
  const { tenant, desde, entorno } = valores;
  let { proyecto } = valores;
  if (entorno !== undefined) {
    const VARIABLE = { staging: 'GCP_PROJECT_ID_STAGING', produccion: 'GCP_PROJECT_ID_PROD' }[entorno];
    if (proyecto !== undefined) problemas.push('--entorno no se combina con --proyecto');
    else if (VARIABLE === undefined) problemas.push('--entorno admite solo staging o produccion');
    else {
      const id = typeof env[VARIABLE] === 'string' ? env[VARIABLE].trim() : '';
      if (id === '') problemas.push(`--entorno ${entorno}: falta ${VARIABLE} en el entorno`);
      else proyecto = id;
    }
  }
  if (proyecto === undefined && entorno === undefined) problemas.push('falta --proyecto (o --entorno)');
  const proy = proyecto === undefined ? { ok: false } : comprobarProyecto(proyecto, env);
  if (proyecto !== undefined && !proy.ok) problemas.push(proy.motivo);

  if (tenant === undefined) problemas.push('falta --tenant');
  else if (!ID_TENANT.test(tenant)) problemas.push('--tenant inválido (minúsculas, dígitos y guiones, de 3 a 60)');

  const desdeMs = desde === undefined ? null : instanteDesde(desde);
  if (desde !== undefined && desdeMs === null) problemas.push('--desde tiene que ser una fecha AAAA-MM-DD que exista');

  const entero = (nombre, porDefecto, tope) => {
    const v = valores[nombre];
    if (v === undefined) return porDefecto;
    const n = /^[0-9]{1,4}$/.test(v) ? Number(v) : 0;
    if (n < 1 || n > tope) problemas.push(`--${nombre} tiene que ser un entero de 1 a ${tope}`);
    return n;
  };
  const max = entero('max', TOPES.max, TOPES.maxTope);
  const mensajes = entero('mensajes', TOPES.mensajes, TOPES.mensajesTope);

  // Por el entorno que resultó y no por la opción usada: `--proyecto <id de producción>` no lo esquiva.
  if (proy.entorno === 'produccion' && (tenant === undefined || valores['confirmo-produccion'] !== tenant)) {
    problemas.push('leer conversaciones reales pide el botón de Andres: contra producción falta --confirmo-produccion <tenant> con el mismo id que --tenant');
  }

  if (problemas.length) return { ok: false, problemas };
  return { ok: true, cfg: { proyecto, entorno: proy.entorno, tenant, desdeMs, max, mensajes, soloResumen } };
}

/** Recorre las conversaciones por páginas y filtra en memoria; se detiene al llegar a `max` (el resumen no lo aplica) o al tope de lectura. */
async function buscar(cfg, db) {
  let base = db.collection(`tenants/${cfg.tenant}/conversaciones`).orderBy('ultimoEn', 'desc');
  if (cfg.desdeMs !== null) base = base.where('ultimoEn', '>=', new Date(cfg.desdeMs));
  base = base.select(...CAMPOS_DE_CONVERSACION);
  const max = cfg.soloResumen ? Infinity : cfg.max;
  const halladas = [];
  let leidas = 0;
  let ultima = null;
  let agotadas = false;
  while (halladas.length < max && leidas < TOPES.lectura && !agotadas) {
    const pedido = Math.min(TOPES.pagina, TOPES.lectura - leidas);
    const consulta = ultima === null ? base : base.startAfter(ultima);
    const { docs } = await consulta.limit(pedido).get();
    leidas += docs.length;
    agotadas = docs.length < pedido;
    ultima = docs[docs.length - 1] ?? null;
    for (const d of docs) {
      const datos = d.data();
      if (halladas.length < max && esDeAnuncio(datos, cfg.desdeMs)) halladas.push({ id: d.id, datos });
    }
  }
  return { halladas, leidas, agotadas };
}

/** Corre la lectura ya validada. `deps`: `{ db, log }`. Devuelve el código de salida. */
export async function ejecutar(cfg, deps) {
  const { db } = deps;
  const log = deps.log ?? ((t) => console.log(t));
  const { halladas, leidas, agotadas } = await buscar(cfg, db);
  log(`\n  LECTURA · ${cfg.entorno} · tenant ${cfg.tenant} · conversaciones desde anuncio: ${halladas.length} (recorridas: ${leidas})`);
  if (!cfg.soloResumen && halladas.length === cfg.max) log(`  Se llegó a --max ${cfg.max}: puede haber más.`);
  else if (!agotadas) log(`  Se llegó al tope de ${TOPES.lectura} conversaciones recorridas: las más antiguas no se miraron.`);
  log('');
  for (const linea of lineasDeResumen(halladas)) log(linea);
  if (!cfg.soloResumen) {
    for (const c of halladas) {
      const { docs } = await db.collection(`tenants/${cfg.tenant}/conversaciones/${c.id}/mensajes`)
        .orderBy('ts', 'desc').select(...CAMPOS_DE_MENSAJE).limit(cfg.mensajes).get();
      const mensajes = docs.map((d) => d.data()).reverse();
      for (const linea of lineasDeConversacion(c, mensajes, { proyecto: cfg.proyecto })) log(linea);
    }
  }
  log('');
  return halladas.length ? 0 : 1;
}

async function principal() {
  const argv = process.argv.slice(2);
  if (argv.includes('--help')) { console.log(`\n${AYUDA}\n`); process.exit(0); }
  const analisis = analizarArgumentos(argv);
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
  process.exitCode = codigo;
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
