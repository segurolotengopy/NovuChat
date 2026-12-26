/**
 * DATOS DEL ASISTENTE EN VIVO de UN comercio: sembrar, borrador, promover, volver y respaldar. Seco por omisión.
 *
 * QUÉ ES. La parte de operación de la vía para cambiar datos sin PR (`central/asistente/datosAsistente.ts`). Las versiones
 * viven en `tenants/{t}/versionesAsistente/{n}` y no se reescriben; la ficha solo apunta (`datosAsistente.vigente`,
 * `.borrador`, `.anterior`). Este script NUNCA escribe `activo` ni `telefonosDePrueba`: no enciende a nadie.
 *
 *   node scripts/plataforma/datos-asistente.mjs --proyecto <id> --tenant <id> --accion <acción> [opciones]
 *     ver                          estado, versiones y si la vigente y el borrador pasan el validador
 *     sembrar  --flujo <json>      versión 1 con los valores RESUELTOS de «Config base» (flujo vivo exportado o armado)
 *     borrador --datos <json>      versión nueva: la vigente más los cambios ({ "clave": valor }, null la quita)
 *     promover                     el borrador pasa a vigente
 *     volver   [--version <n>]     vuelve a la versión anterior (o a la que se diga)
 *     respaldar --respaldo <ruta>  copia local del interruptor y de todas las versiones (no escribe en la base)
 *
 * ESCRIBIR exige `--aplicar` y `--respaldo <ruta absoluta>`; contra producción, además `--confirmo-produccion <tenant>`.
 * `--aplicar` contra una base real lleva el botón de Andres. Antes de escribir se muestra la diferencia.
 * Opcionales al escribir: `--aprobado-por <texto>` y `--pruebas <texto>`, que quedan en la versión.
 *
 * REVISA EL TEXTO NUEVO de las cinco claves al sembrar, guardar borrador, promover y volver. Publicar un cambio de
 * `instruccionesExtra` (promover, o volver a una versión que nunca estuvo vigente) exige `--pruebas`.
 * EXCEPCIÓN, la primera siembra (`sembrar` sin versión vigente): sus textos son los del JSON de `--flujo`, así que los
 * hallazgos de esa revisión salen completos como AVISO y no frenan; el validador del servidor sigue frenando.
 * LÍMITE: `--flujo` es un archivo que se pasa por ruta. El script NO comprueba que sea el publicado: quien aprueba la
 * siembra lee los avisos y la diferencia completa.
 * LO QUE LA VIGENTE YA TRAE (`borrador`, `promover`, `volver`): un hallazgo en un texto nuevo no frena si TODAS sus
 * etiquetas ya salen al revisar los textos de esa misma clave en la vigente; se muestra completo como AVISO. Basta una
 * etiqueta nueva para frenar. No se heredan «tope» (con él no se revisa nada más) ni las fallas de forma de las claves
 * cortas. LÍMITE: una etiqueta que ya existía deja de frenar en esa clave, con todo lo que ella abarca (con «» en el
 * guion, «marcas de bloque» también cubre corchetes y llaves); lo que queda es la lectura de la diferencia por quien
 * aprueba.
 *
 * USA EL VALIDADOR DEL SERVIDOR (`functions/lib`, hay que haber corrido `pnpm functions:build`). Una versión inválida no se guarda.
 *
 * SALIDA. 0: hecho o sin diferencias. 1: seco con diferencias. 2: uso, salvaguarda o rechazo (nada escrito). 3: error.
 * COSTO. Seco: la ficha y las versiones (lecturas). `--aplicar`: hasta 3 escrituras (versión, ficha y auditoría).
 * Cero mensajes por conversación.
 */
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ID_TENANT, comprobarProyecto, comprobarRespaldo, guardarRespaldo } from './aplicar-consola-conversaciones.mjs';

const ACCIONES = ['ver', 'sembrar', 'borrador', 'promover', 'volver', 'respaldar'];
const ESCRIBEN = ['sembrar', 'borrador', 'promover', 'volver'];
const CON_VALOR = ['proyecto', 'tenant', 'accion', 'flujo', 'datos', 'version', 'aprobado-por', 'pruebas', 'respaldo', 'confirmo-produccion'];
export const ACCION_AUDITORIA = 'datos_asistente_cambiados';
export const AVISO_INVALIDO = 'el teléfono de prueba recibiría lo INCRUSTADO en el flujo sin saberlo';

export const USO = 'node scripts/plataforma/datos-asistente.mjs --proyecto <id> --tenant <id> --accion '
  + `${ACCIONES.join('|')} [--flujo <json>] [--datos <json>] [--version <n>] [--respaldo <ruta>] [--aplicar] [--confirmo-produccion <tenant>]`;

export function analizarArgumentos(argv, env = process.env) {
  const valores = {};
  let aplicar = false;
  for (let i = 0; i < argv.length; i++) {
    const nombre = String(argv[i]).replace(/^--/, '');
    if (argv[i] === '--aplicar') { aplicar = true; continue; }
    if (!String(argv[i]).startsWith('--') || !CON_VALOR.includes(nombre)) return { ok: false, motivo: `opción desconocida: ${String(argv[i]).slice(0, 40)}` };
    if (nombre in valores || argv[i + 1] === undefined) return { ok: false, motivo: `--${nombre} repetida o sin valor` };
    valores[nombre] = argv[++i];
  }
  const proyecto = comprobarProyecto(valores.proyecto, env);
  if (!proyecto.ok) return { ok: false, motivo: proyecto.motivo };
  if (!ID_TENANT.test(valores.tenant ?? '')) return { ok: false, motivo: 'falta --tenant o no tiene forma de id' };
  const accion = valores.accion;
  if (!ACCIONES.includes(accion)) return { ok: false, motivo: `--accion es una de ${ACCIONES.join(', ')}` };
  if (accion === 'sembrar' && !valores.flujo) return { ok: false, motivo: 'sembrar exige --flujo <json del flujo vivo o armado>' };
  if (accion === 'borrador' && !valores.datos) return { ok: false, motivo: 'borrador exige --datos <json con los cambios>' };
  if (aplicar && !ESCRIBEN.includes(accion)) return { ok: false, motivo: `«${accion}» no escribe en la base: quite --aplicar` };
  if (valores.version !== undefined && !/^[1-9]\d{0,5}$/.test(valores.version)) return { ok: false, motivo: '--version es un número de versión' };
  if ((aplicar || accion === 'respaldar')) {
    const r = comprobarRespaldo(valores.respaldo);
    if (!r.ok) return { ok: false, motivo: r.motivo };
  }
  if (aplicar && proyecto.entorno === 'produccion' && valores['confirmo-produccion'] !== valores.tenant) {
    return { ok: false, motivo: 'contra producción falta --confirmo-produccion <tenant> (el mismo id)' };
  }
  return { ok: true, cfg: { ...valores, aplicar, entorno: proyecto.entorno } };
}

/** Los valores RESUELTOS de las claves en vivo en «Config base». Un marcador o una expresión frenan la siembra. */
export function clavesDesdeFlujo(flujo, validador) {
  const nodo = (flujo?.nodes ?? []).find((n) => n?.name === 'Config base');
  const lista = nodo?.parameters?.assignments?.assignments;
  if (!Array.isArray(lista)) throw new Error('el flujo no tiene el nodo «Config base» con asignaciones');
  const claves = {};
  const omitidas = [];
  for (const a of lista) {
    if (!validador.CLAVES_EN_VIVO.has(a.name)) continue;
    const v = a.value;
    if (typeof v === 'string') {
      if (v.includes('REEMPLAZAR_')) throw new Error(`«${a.name}» trae un marcador sin resolver: siembre desde el flujo vivo o el armado con los valores puestos`);
      if (v.startsWith('=')) throw new Error(`«${a.name}» es una expresión de n8n, no un valor resuelto`);
      if (v.trim() === '') { omitidas.push(`${a.name} (vacía)`); continue; }
    }
    if (a.name === 'modelo' && !validador.MODELOS_EN_VIVO.includes(v)) { omitidas.push('modelo (no es de la lista en vivo)'); continue; }
    let valor = v;
    if (typeof v === 'string' && /^\s*[[{]/.test(v)) { try { valor = JSON.parse(v); } catch { valor = v; } }
    claves[a.name] = valor;
  }
  return { claves, omitidas };
}

const hojas = (v, ruta, salida) => {
  if (v !== null && typeof v === 'object' && Object.keys(v).length) for (const [k, x] of Object.entries(v)) hojas(x, `${ruta}.${k}`, salida);
  else salida.set(ruta, JSON.stringify(v));
  return salida;
};
// Lo que no se ve (marcas invisibles y de dirección) se muestra con su código: quien aprueba tiene que verlo.
const visible = (t) => t.replace(/\p{Cf}/gu, (c) => `\\u{${c.codePointAt(0).toString(16)}}`);

/** La diferencia legible y COMPLETA, hoja por hoja, sin recortar. Vacía si no cambia nada. */
export function diferencia(antes = {}, despues = {}) {
  const a = new Map();
  const d = new Map();
  for (const [k, v] of Object.entries(antes)) hojas(v, k, a);
  for (const [k, v] of Object.entries(despues)) hojas(v, k, d);
  const lineas = [];
  for (const k of [...new Set([...a.keys(), ...d.keys()])].sort()) {
    if (a.has(k) && d.has(k) && a.get(k) === d.get(k)) continue;
    if (a.has(k)) lineas.push(visible(`  - ${k}: ${a.get(k)}`));
    if (d.has(k)) lineas.push(visible(`  + ${k}: ${d.get(k)}`));
  }
  return lineas;
}

/** Las claves de texto libre que llegan al asistente. Las cuatro cortas van en una línea, con el tope de la consola. */
const CORTAS = ['nombreNegocio', 'horarioAtencion', 'direccion', 'datosQueNoTenemos'];
const REVISADAS = [...CORTAS, 'instruccionesExtra'];
const TOPES_DE_CONSOLA = { nombreNegocio: 80, direccion: 200 };
// Las marcas que llena el código no son corchetes escritos por una persona.
const MARCAS_DEL_CODIGO = /\{(?:NEGOCIO|DIRECCION|HORARIO|ALIAS|MONTO)\}/g;

const textosDe = (v) => (typeof v === 'string' ? [v] : v !== null && typeof v === 'object' ? Object.values(v).flatMap(textosDe) : []);
const parrafos = (t) => t.split(/\n+/).map((p) => p.trim()).filter(Boolean);

/**
 * Lo NUEVO de las cinco claves frente a la vigente: la forma (línea, corchetes, tope) y las reglas de comportamiento de
 * la consola (`verificarPatrones`). Devuelve `{ clave, nivel, detalle, texto }`, más `etiquetas` en los hallazgos de las
 * reglas de comportamiento (los de forma no la traen); un texto limpio no aparece.
 */
export function revisarTextos(antes = {}, despues = {}, revision) {
  const hallazgos = [];
  for (const clave of REVISADAS) {
    const corta = CORTAS.includes(clave);
    const partes = (v) => textosDe(v).flatMap((t) => (corta ? [t] : parrafos(t)));
    const viejos = new Set(partes(antes[clave]));
    const nuevos = partes(despues[clave]).filter((t) => !viejos.has(t));
    for (const texto of nuevos) {
      if (corta) {
        const falla = /[\r\n\u2028\u2029]/.test(texto) ? 'salto de línea'
          : /[[\]]/.test(texto.replace(MARCAS_DEL_CODIGO, '')) ? 'corchetes'
            : texto.length > (TOPES_DE_CONSOLA[clave] ?? Infinity) ? `supera los ${TOPES_DE_CONSOLA[clave]} caracteres de la consola` : '';
        if (falla) hallazgos.push({ clave, nivel: 'rechazado', detalle: falla, texto });
      }
    }
    // Cada párrafo nuevo y, si caben en el tope de la revisión, todos juntos: una orden partida en líneas se ve.
    const juntos = nuevos.join(' ');
    for (const texto of nuevos.length > 1 && juntos.length <= 1500 ? [...nuevos, juntos] : nuevos) {
      const r = revision(texto.replace(MARCAS_DEL_CODIGO, ' '));
      if (r.nivel !== 'limpio') hallazgos.push({ clave, nivel: r.nivel, detalle: r.coincidencias.join(', '), etiquetas: r.coincidencias, texto });
    }
  }
  return hallazgos;
}

/** Las versiones que ya fueron la vigente, según la auditoría de este script. */
async function yaVigentes(ficha) {
  const docs = (await ficha.collection('auditoria').where('accion', '==', ACCION_AUDITORIA).get()).docs.map((d) => d.data());
  return new Set(docs.filter((d) => d.operacion !== 'borrador').flatMap((d) => [d.version, d.versionAnterior]));
}

export async function ejecutar(cfg, { db, FieldValue, validador, revision, log = console.log }) {
  const ficha = db.doc(`tenants/${cfg.tenant}`);
  const snap = await ficha.get();
  if (!snap.exists) { log(`✗ No existe el comercio «${cfg.tenant}».`); return 2; }
  const interruptor = snap.get('datosAsistente') ?? {};
  const docs = (await ficha.collection('versionesAsistente').get()).docs;
  const versiones = new Map(docs.map((d) => [Number(d.id), d.data()]));
  const clavesDe = (n) => versiones.get(n)?.claves;
  const estadoDe = (n) => {
    if (n === undefined) return 'no hay';
    const m = clavesDe(n) === undefined ? 'no existe' : validador.motivoDeRechazo(clavesDe(n));
    return m ? `${n}: INVÁLIDA (${m})` : `${n}: válida`;
  };

  log(`Comercio ${cfg.tenant} · encendido: ${interruptor.activo === true ? 'SÍ' : 'no'} · versiones guardadas: ${versiones.size}`);
  log(`  vigente ${estadoDe(interruptor.vigente)} · borrador ${estadoDe(interruptor.borrador)} · anterior ${interruptor.anterior ?? 'no hay'}`);
  if (interruptor.borrador !== undefined && estadoDe(interruptor.borrador).includes('INVÁLIDA')) {
    log(`  ⚠ El borrador es inválido: ${AVISO_INVALIDO}.`);
  }
  if (cfg.accion === 'ver') return 0;
  if (cfg.accion === 'respaldar') {
    guardarRespaldo(cfg.respaldo, { tenant: cfg.tenant, datosAsistente: interruptor, versiones: Object.fromEntries(versiones) });
    log(`✓ Respaldo escrito en ${cfg.respaldo}.`);
    return 0;
  }

  const vigente = interruptor.vigente;
  const siguiente = Math.max(0, ...versiones.keys()) + 1;
  let claves;
  let destino; // la versión que se crea (`nueva`) o a la que se apunta
  let cambios; // campos de la ficha
  if (cfg.accion === 'sembrar') {
    if (versiones.size > 0) { log('✗ Ya hay versiones: se siembra una sola vez. Use «borrador».'); return 2; }
    const r = clavesDesdeFlujo(JSON.parse(readFileSync(cfg.flujo, 'utf8')), validador);
    claves = r.claves;
    if (r.omitidas.length) log(`  omitidas: ${r.omitidas.join(', ')}`);
    destino = { n: 1, nueva: true };
    cambios = { vigente: 1 };
  } else if (cfg.accion === 'borrador') {
    if (clavesDe(vigente) === undefined) { log('✗ No hay versión vigente: primero «sembrar».'); return 2; }
    const pedidos = JSON.parse(readFileSync(cfg.datos, 'utf8'));
    if (pedidos === null || typeof pedidos !== 'object' || Array.isArray(pedidos)) { log('✗ --datos es un objeto { "clave": valor }.'); return 2; }
    claves = Object.fromEntries(Object.entries({ ...clavesDe(vigente), ...pedidos }).filter(([, v]) => v !== null));
    destino = { n: siguiente, nueva: true };
    cambios = { borrador: siguiente };
  } else {
    const n = cfg.accion === 'promover' ? interruptor.borrador : Number(cfg.version ?? interruptor.anterior);
    if (!Number.isInteger(n) || clavesDe(n) === undefined) {
      log(cfg.accion === 'promover' ? '✗ No hay borrador que promover.' : '✗ No hay versión a la que volver (use --version).');
      return 2;
    }
    if (cfg.accion === 'volver' && n === vigente) { log(`✗ La versión ${n} ya es la vigente.`); return 2; }
    claves = clavesDe(n);
    destino = { n, nueva: false };
    cambios = { vigente: n, anterior: vigente ?? null, ...(cfg.accion === 'promover' ? { borrador: null } : {}) };
  }

  const motivo = validador.motivoDeRechazo(claves);
  if (motivo) {
    log(`✗ La versión es inválida (${motivo}): no se guarda. El servidor no la entregaría y ${AVISO_INVALIDO}.`);
    return 2;
  }
  const antes = clavesDe(vigente) ?? {};
  // Volver a lo que ya estuvo vigente es la salida de emergencia: avisa y no frena.
  const emergencia = cfg.accion === 'volver' && (await yaVigentes(ficha)).has(destino.n);
  const hallazgos = revisarTextos(antes, claves, revision);
  // La primera siembra copia lo que trae el JSON indicado: sus hallazgos se avisan. Lo demás frena como siempre.
  const primeraSiembra = cfg.accion === 'sembrar' && vigente === undefined;
  if (primeraSiembra) log('  Origen: el JSON de --flujo. NO se comprueba que sea el publicado: verifíquelo antes de aplicar.');
  // Las etiquetas que la vigente ya trae, por clave.
  const heredadas = new Set(revisarTextos({}, antes, revision)
    .flatMap((h) => (h.etiquetas ?? []).filter((e) => e !== 'tope').map((e) => `${h.clave}|${e}`)));
  let frena = false;
  for (const h of hallazgos) {
    const nuevas = h.etiquetas?.filter((e) => !heredadas.has(`${h.clave}|${e}`)) ?? [h.detalle];
    const rechazado = h.nivel === 'rechazado';
    const esteFrena = rechazado && !primeraSiembra && nuevas.length > 0;
    frena ||= esteFrena;
    log(`  ${primeraSiembra || (rechazado && !esteFrena) ? 'AVISO de ' : ''}revisión (${h.clave}, ${h.nivel}: ${h.detalle}`
      + `${esteFrena ? `; frena por: ${nuevas.join(', ')}` : ''}): «${visible(h.texto)}»`);
  }
  if (frena) {
    if (!emergencia) { log('✗ El texto no pasa la revisión: no se guarda ni se publica.'); return 2; }
    log('  ⚠ Esa versión ya estuvo vigente: se avisa y se permite volver.');
  }
  // Precios, cobro, pagos o identidad no se distinguen sin listas de frases: CUALQUIER cambio del guion pide la batería.
  const publica = cfg.accion === 'promover' || (cfg.accion === 'volver' && !emergencia);
  if (publica && antes.instruccionesExtra !== claves.instruccionesExtra && !String(cfg.pruebas ?? '').trim()) {
    log(`✗ Cambia \`instruccionesExtra\`: ${cfg.accion} exige --pruebas con la referencia de la batería.`);
    return 2;
  }

  const lineas = diferencia(clavesDe(vigente), claves);
  log(`\nDe la vigente (${vigente ?? 'ninguna'}) a la versión ${destino.n}:`);
  log(lineas.length ? lineas.join('\n') : '  sin diferencias de contenido');
  log('  Quien aprueba lee TODAS las líneas: el validador es un filtro contra descuidos, no una barrera.');
  if (!cfg.aplicar) { log('\nSeco: no se escribió nada. Para escribir: --aplicar --respaldo <ruta>.'); return lineas.length ? 1 : 0; }

  guardarRespaldo(cfg.respaldo, { tenant: cfg.tenant, datosAsistente: interruptor, versiones: Object.fromEntries(versiones) });
  await db.runTransaction(async (tx) => {
    const ahora = (await tx.get(ficha)).get('datosAsistente') ?? {};
    if (JSON.stringify(ahora) !== JSON.stringify(interruptor)) throw new Error('la ficha cambió mientras tanto: vuelva a mirar el seco');
    if (destino.nueva) {
      tx.create(ficha.collection('versionesAsistente').doc(String(destino.n)), {
        claves, autor: 'script', accion: cfg.accion, fecha: FieldValue.serverTimestamp(),
        aprobadoPor: cfg['aprobado-por'] ?? null, pruebas: cfg.pruebas ?? null,
      });
    }
    tx.update(ficha, Object.fromEntries(Object.entries(cambios)
      .map(([k, v]) => [`datosAsistente.${k}`, v === null ? FieldValue.delete() : v])));
    tx.create(ficha.collection('auditoria').doc(), {
      accion: ACCION_AUDITORIA, operacion: cfg.accion, version: destino.n, versionAnterior: vigente ?? null,
      origen: 'script', script: 'datos-asistente.mjs', entorno: cfg.entorno, pruebas: cfg.pruebas ?? null, fecha: FieldValue.serverTimestamp(),
    });
  });
  log(`\n✓ Escrito: ${Object.entries(cambios).map(([k, v]) => `${k} = ${v ?? '(quitado)'}`).join(', ')}. No se cambió el encendido.`);
  return 0;
}

/** El validador COMPILADO del servidor. Se niega si el compilado falta o es más viejo que el fuente. */
async function cargarValidador() {
  const viejo = (lib, fuente) => !existsSync(lib) || statSync(lib).mtimeMs < statSync(fuente).mtimeMs;
  if (viejo(new URL('../../functions/lib/central/asistente/datosAsistente.js', import.meta.url), new URL('../../functions/src/central/asistente/datosAsistente.ts', import.meta.url))
    || viejo(new URL('../../functions/lib/central/asistente/comportamiento.js', import.meta.url), new URL('../../functions/src/central/asistente/comportamiento.ts', import.meta.url))) {
    throw new Error('falta compilar el validador: corra pnpm functions:build');
  }
  const validador = await import('../../functions/lib/central/asistente/datosAsistente.js');
  const comportamiento = await import('../../functions/lib/central/asistente/comportamiento.js');
  return { validador, revision: (t) => comportamiento.verificarPatrones(t) };
}

async function principal() {
  const a = analizarArgumentos(process.argv.slice(2));
  if (!a.ok) { console.error(`\n  ✗ ${a.motivo}\n\n  ${USO}\n`); process.exit(2); }
  const { validador, revision } = await cargarValidador();
  const { initializeApp } = await import('firebase-admin/app');
  const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
  initializeApp({ projectId: a.cfg.proyecto });
  const db = getFirestore();
  const codigo = await ejecutar(a.cfg, { db, FieldValue, validador, revision });
  await db.terminate().catch(() => {});
  process.exit(codigo);
}

const directo = () => {
  try { return Boolean(process.argv[1]) && fileURLToPath(import.meta.url) === realpathSync(process.argv[1]); } catch { return false; }
};
if (directo()) principal().catch((e) => { console.error(`\n  ✗ ${e.message}\n`); process.exit(3); });
