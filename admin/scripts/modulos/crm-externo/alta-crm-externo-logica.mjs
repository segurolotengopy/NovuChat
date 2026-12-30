/**
 * ALTA DEL CRM EXTERNO: la lógica del script (pura, o con la base inyectada). Seco por omisión.
 *
 * Seis modos (ver `alta-crm-externo.mjs`):
 *   · `--tenant <id> --key-id <k> [--excluidos <archivo>]`   destino de un comercio + dueño de la clave
 *     (`--excluidos`: teléfonos de prueba, uno por línea, en un archivo FUERA del repositorio; sin él se conservan)
 *   · `--tenant <id> --planilla <datos.json> [--hoja <nombre>]`   mapa de columnas de su miniCRM para la réplica
 *     (nunca guarda `equipo.diagnostico`; sin este documento no hay réplica)
 *   · `--url-base <url>`                           dirección del CRM en `plataforma/crmExterno`
 *   · `--retiro <encender|apagar>`               interruptor del retiro de contactos (`plataforma/crmExterno.retiroActivo`)
 *   · `--lote <dia>-<HH>`                        cuándo sale el lote semanal, hora de La Paz (p. ej. `martes-04`); vale para los pedidos nuevos
 *   · `--revertir --tenant <id>`                   borra el destino, la clave, la planilla y las marcas de la réplica (conserva `revBase`,
 *     la constancia de contactos copiados y los contactos retirados). Con retiros pendientes se niega, salvo
 *     `--confirmo-pendientes <cuántos>`: sin destino no salen, y su teléfono queda guardado
 *
 * El CEAMI no se da de alta. La CLAVE de webhook no pasa por aquí: va al secreto con `scripts/nube-crm-claves.sh`.
 *
 * Salvaguardas copiadas de `scripts/plataforma/aplicar-modulos-tenant.mjs`: lista blanca de proyectos por
 * `GCP_PROJECT_ID_STAGING` y `GCP_PROJECT_ID_PROD`; el emulador solo con `demo-*` y `FIRESTORE_EMULATOR_HOST`
 * local; contra producción, `--aplicar` exige `--confirmo-produccion <tenant>`. NUNCA imprime el id del proyecto,
 * la dirección del CRM ni un secreto. Salidas: 0 (hecho o sin cambios), 1 (el seco encontró cambios),
 * 2 (uso o salvaguarda), 3 (error de ejecución).
 */
import { readFileSync } from 'node:fs';
import { RE_KEY_ID, horarioDelLote, urlBaseValida } from '../../../functions/src/modulos/crm-externo/contrato.ts';
import { COMERCIO_EXCLUIDO, configDePlanilla } from '../../../functions/src/modulos/crm-externo/planilla.ts';

const ID_TENANT = /^[a-z0-9][a-z0-9-]{2,59}$/;
const ID_PROYECTO_REAL = /^[a-z][a-z0-9-]{4,28}[a-z0-9]$/;
const ID_PROYECTO_DEMO = /^demo-[a-z0-9-]{1,40}$/;
const HOST_LOCAL = /^(127\.0\.0\.1|localhost|\[::1\]):[0-9]{1,5}$/;
const VARIABLES_DE_EMULADOR = [
  'FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST',
  'STORAGE_EMULATOR_HOST', 'FIREBASE_EMULATOR_HUB',
];
const CON_VALOR = ['proyecto', 'tenant', 'key-id', 'url-base', 'confirmo-produccion', 'planilla', 'hoja', 'excluidos', 'retiro', 'lote', 'confirmo-pendientes'];
const DIAS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const BANDERAS = ['aplicar', 'revertir'];

export const USO = '  node scripts/modulos/crm-externo/alta-crm-externo.mjs --proyecto <id> --tenant <id> --key-id <k> [--excluidos <archivo>] [--aplicar] [--confirmo-produccion <tenant>]\n'
  + '  node scripts/modulos/crm-externo/alta-crm-externo.mjs --proyecto <id> --tenant <id> --planilla <datos.json> [--hoja <nombre>] [--aplicar] [--confirmo-produccion <tenant>]\n'
  + '  node scripts/modulos/crm-externo/alta-crm-externo.mjs --proyecto <id> --url-base <url> [--aplicar] [--confirmo-produccion crm-externo-url]\n'
  + '  node scripts/modulos/crm-externo/alta-crm-externo.mjs --proyecto <id> --retiro <encender|apagar> [--aplicar] [--confirmo-produccion crm-externo-retiro]\n'
  + '  node scripts/modulos/crm-externo/alta-crm-externo.mjs --proyecto <id> --lote <dia>-<HH> [--aplicar] [--confirmo-produccion crm-externo-lote]\n'
  + '  node scripts/modulos/crm-externo/alta-crm-externo.mjs --proyecto <id> --revertir --tenant <id> [--confirmo-pendientes <n>] [--aplicar] [--confirmo-produccion <tenant>]';

/** Devuelve `{ ok, entorno, motivo }`; `entorno` es `staging`, `produccion` o `emulador`. Nunca imprime el id. */
export function comprobarProyecto(proyecto, env = process.env) {
  if (typeof proyecto !== 'string' || proyecto === '') return { ok: false, motivo: 'falta --proyecto' };
  const v = (k) => (typeof env[k] === 'string' ? env[k].trim() : '');
  const hayEmulador = VARIABLES_DE_EMULADOR.some((k) => env[k] !== undefined);
  if (proyecto.startsWith('demo-')) {
    if (!ID_PROYECTO_DEMO.test(proyecto)) return { ok: false, motivo: 'el id del proyecto demo no tiene la forma exacta' };
    if (!HOST_LOCAL.test(v('FIRESTORE_EMULATOR_HOST'))) return { ok: false, motivo: 'un proyecto demo-* solo se usa contra el emulador: falta FIRESTORE_EMULATOR_HOST local' };
    return { ok: true, entorno: 'emulador' };
  }
  if (!ID_PROYECTO_REAL.test(proyecto)) return { ok: false, motivo: 'el id del proyecto no tiene la forma exacta' };
  if (hayEmulador) return { ok: false, motivo: 'hay variables de emulador puestas y el proyecto no es demo-*: se rechaza por ambiguo' };
  const staging = v('GCP_PROJECT_ID_STAGING');
  const prod = v('GCP_PROJECT_ID_PROD');
  if (!staging) return { ok: false, motivo: 'falta GCP_PROJECT_ID_STAGING: la lista blanca de proyectos está incompleta' };
  if (!prod) return { ok: false, motivo: 'falta GCP_PROJECT_ID_PROD: la lista blanca de proyectos está incompleta' };
  if (!ID_PROYECTO_REAL.test(staging) || !ID_PROYECTO_REAL.test(prod)) return { ok: false, motivo: 'la lista blanca de proyectos no tiene la forma de un id de proyecto' };
  if (staging === prod) return { ok: false, motivo: 'GCP_PROJECT_ID_STAGING y GCP_PROJECT_ID_PROD son iguales' };
  if (proyecto === prod) return { ok: true, entorno: 'produccion' };
  if (proyecto === staging) return { ok: true, entorno: 'staging' };
  return { ok: false, motivo: 'el proyecto no es ninguno de la lista blanca' };
}

/** Lee y valida los argumentos. Los problemas nunca incluyen el proyecto, la dirección ni valores desconocidos. */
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
      problemas.push(`opción desconocida: ${a.split('=')[0].slice(0, 40)}`);
    }
  }
  const aplicar = banderas.includes('aplicar');
  const revertir = banderas.includes('revertir');
  const proyecto = valores['proyecto'];
  const tenant = valores['tenant'];
  const keyId = valores['key-id'];
  const urlBase = valores['url-base'];
  const confirmo = valores['confirmo-produccion'];
  const planilla = valores['planilla'];
  const hoja = valores['hoja'];
  const excluidos = valores['excluidos'];
  const retiro = valores['retiro'];
  const lote = valores['lote'];
  const pendientes = valores['confirmo-pendientes'];

  const proy = proyecto === undefined ? { ok: false } : comprobarProyecto(proyecto, env);
  if (proyecto === undefined) problemas.push('falta --proyecto');
  else if (!proy.ok) problemas.push(proy.motivo);

  let modo;
  let horario;
  if (pendientes !== undefined && (!revertir || !/^[1-9][0-9]{0,5}$/.test(pendientes))) problemas.push('--confirmo-pendientes va con --revertir y lleva cuántos retiros quedan pendientes');
  if (lote !== undefined) {
    modo = 'lote';
    const m = /^([a-z]+)-([01][0-9]|2[0-3])$/.exec(lote);
    if (!m || !DIAS.includes(m[1])) problemas.push('--lote inválido: <dia>-<HH>, sin tildes, por ejemplo martes-04');
    else horario = { retiroDia: DIAS.indexOf(m[1]), retiroHora: Number(m[2]) };
    if (revertir || [tenant, keyId, urlBase, planilla, hoja, excluidos, retiro].some((v) => v !== undefined)) problemas.push('--lote va solo: es de toda la plataforma');
  } else if (retiro !== undefined) {
    modo = 'retiro';
    if (retiro !== 'encender' && retiro !== 'apagar') problemas.push('--retiro solo admite encender o apagar');
    if (revertir || [tenant, keyId, urlBase, planilla, hoja, excluidos].some((v) => v !== undefined)) problemas.push('--retiro va solo: es de toda la plataforma');
  } else if (urlBase !== undefined) {
    modo = 'url';
    if (revertir) problemas.push('--revertir no se combina con --url-base');
    if (tenant !== undefined || keyId !== undefined) problemas.push('--url-base no se combina con --tenant ni --key-id');
    if (planilla !== undefined || hoja !== undefined || excluidos !== undefined) problemas.push('--url-base no se combina con --planilla, --hoja ni --excluidos');
    if (!urlBaseValida(urlBase).ok) problemas.push('--url-base inválida (https, sin IP literal, puerto, credenciales, ruta ni consulta)');
  } else if (revertir) {
    modo = 'revertir';
    if (keyId !== undefined) problemas.push('--revertir no admite --key-id');
    if (planilla !== undefined || hoja !== undefined || excluidos !== undefined) problemas.push('--revertir no admite --planilla, --hoja ni --excluidos');
  } else if (planilla !== undefined) {
    modo = 'planilla';
    if (keyId !== undefined || excluidos !== undefined) problemas.push('--planilla no se combina con --key-id ni --excluidos');
  } else {
    modo = 'alta';
    if (hoja !== undefined) problemas.push('--hoja solo va con --planilla');
    if (keyId === undefined) problemas.push('falta --key-id');
    else if (!RE_KEY_ID.test(keyId)) problemas.push('--key-id inválido (8 a 64 letras, dígitos, guion o guion bajo)');
  }
  const global = { url: 'crm-externo-url', retiro: 'crm-externo-retiro', lote: 'crm-externo-lote' }[modo];
  if (global === undefined) {
    if (tenant === undefined) problemas.push('falta --tenant');
    else if (tenant.includes(',')) problemas.push('--tenant admite UN solo comercio por corrida');
    else if (!ID_TENANT.test(tenant)) problemas.push('--tenant inválido');
    else if (!revertir && COMERCIO_EXCLUIDO.test(tenant)) problemas.push('ese comercio está excluido de la réplica hacia el CRM');
  }
  // Con `--url-base`, `--retiro` y `--lote` no hay comercio: contra producción se exige un literal, y cualquier otro valor se rechaza.
  const confirmoEsperado = global ?? tenant;
  if (confirmo !== undefined) {
    if (proy.ok && proy.entorno !== 'produccion') problemas.push('--confirmo-produccion solo se usa contra producción');
    else if (proy.ok && confirmo !== confirmoEsperado) {
      problemas.push(global ? `--confirmo-produccion debe ser exactamente ${global}` : '--confirmo-produccion no coincide con --tenant');
    }
  } else if (proy.ok && proy.entorno === 'produccion' && aplicar) {
    problemas.push(global
      ? `contra producción, --aplicar exige --confirmo-produccion ${global}`
      : 'contra producción, --aplicar exige --confirmo-produccion <tenant> (igual a --tenant)');
  }
  if (problemas.length) return { ok: false, problemas };
  return { ok: true, cfg: { proyecto, entorno: proy.entorno, modo, tenant, keyId, urlBase, planilla, hoja, excluidos, retiro, horario, pendientes: Number(pendientes) || 0, aplicar, revertir } };
}

/**
 * Ejecuta el modo. `deps`: `{ db, FieldValue, log }`. Devuelve el código de salida. No imprime la dirección ni
 * el id del proyecto: solo el entorno (`staging`, `produccion` o `emulador`).
 */
export async function ejecutar(cfg, deps) {
  const { db, FieldValue } = deps;
  const log = deps.log ?? ((t) => process.stdout.write(`${t}\n`));
  log(`\n  Entorno: ${cfg.entorno}. Modo: ${cfg.modo}. ${cfg.aplicar ? 'APLICAR' : 'SECO (no escribe)'}.`);

  if (cfg.modo === 'url') {
    const v = urlBaseValida(cfg.urlBase);
    if (!v.ok) { log('  ✗ dirección inválida'); return 2; }
    const ref = db.doc('plataforma/crmExterno');
    const actual = (await ref.get()).data()?.urlBase;
    const igual = actual === v.base;
    log(igual ? '  La dirección del CRM ya es esa: sin cambios.' : '  Se escribiría la dirección del CRM (no se muestra).');
    if (igual) return 0;
    if (!cfg.aplicar) return 1;
    await ref.set({ urlBase: v.base, actualizadoEn: FieldValue.serverTimestamp() }, { merge: true });
    log('  ✓ Dirección del CRM escrita.');
    return 0;
  }

  if (cfg.modo === 'retiro') {
    const ref = db.doc('plataforma/crmExterno');
    const encender = cfg.retiro === 'encender';
    const igual = ((await ref.get()).data()?.retiroActivo === true) === encender;
    log(igual ? '  El interruptor ya está así: sin cambios.' : `  Se ${encender ? 'encendería' : 'apagaría'} el retiro de contactos, para todos los comercios.`);
    if (igual) return 0;
    if (!cfg.aplicar) return 1;
    await ref.set({ retiroActivo: encender, actualizadoEn: FieldValue.serverTimestamp() }, { merge: true });
    log('  ✓ Interruptor escrito.');
    return 0;
  }

  if (cfg.modo === 'lote') {
    const ref = db.doc('plataforma/crmExterno');
    const { dia, hora } = horarioDelLote((await ref.get()).data());
    const igual = dia === cfg.horario.retiroDia && hora === cfg.horario.retiroHora;
    log(igual ? '  El lote semanal ya sale en ese horario: sin cambios.' : '  Se cambiaría el horario del lote semanal; los pedidos ya anotados conservan el suyo.');
    if (igual) return 0;
    if (!cfg.aplicar) return 1;
    await ref.set({ ...cfg.horario, actualizadoEn: FieldValue.serverTimestamp() }, { merge: true });
    log('  ✓ Horario escrito.');
    return 0;
  }

  const refDestino = db.doc(`tenants/${cfg.tenant}/crmExterno/destino`);
  const refPlanilla = db.doc(`tenants/${cfg.tenant}/crmExterno/planilla`);

  if (cfg.modo === 'planilla') {
    if (COMERCIO_EXCLUIDO.test(cfg.tenant)) { log('  ✗ ese comercio está excluido de la réplica.'); return 2; }
    let datos;
    try { datos = JSON.parse(readFileSync(cfg.planilla, 'utf8')); } catch { log('  ✗ no se pudo leer el archivo de --planilla (tiene que ser JSON).'); return 2; }
    const c = configDePlanilla(datos, cfg.hoja);
    if (!c.ok) { log(`  ✗ ${c.motivo}: no se escribe nada.`); return 2; }
    if (!(await db.doc(`tenants/${cfg.tenant}`).get()).exists) { log('  ✗ el comercio no existe en este entorno.'); return 2; }
    const actual = (await refPlanilla.get()).data();
    const iguales = actual !== undefined && canonico(sinMarca(actual)) === canonico(c.config);
    log(`  Columnas que se leerán: ${Object.keys(c.config.columnas).length}.`);
    if (iguales) { log('  La planilla ya está así: sin cambios.'); return 0; }
    log('  Se escribiría la configuración de la planilla.');
    if (!cfg.aplicar) return 1;
    await refPlanilla.set({ ...c.config, actualizadoEn: FieldValue.serverTimestamp() });
    log('  ✓ Planilla escrita.');
    return 0;
  }

  if (cfg.modo === 'revertir') {
    const destino = (await refDestino.get()).data();
    const keyId = destino?.keyId;
    const claveRef = typeof keyId === 'string' && RE_KEY_ID.test(keyId) ? db.doc(`crmClaves/${keyId}`) : null;
    const clave = claveRef ? (await claveRef.get()) : null;
    const claveEsDelTenant = Boolean(clave?.exists && clave.data()?.tenantId === cfg.tenant);
    const hayPlanilla = (await refPlanilla.get()).exists;
    const refReplica = db.doc(`tenants/${cfg.tenant}/crmExterno/replica`);
    // De la réplica solo sobrevive `revBase`: así un alta posterior no repite un `event_id` ya usado.
    const replica = (await refReplica.get()).data();
    const hayReplica = replica !== undefined && Object.keys(replica).some((k) => k !== 'revBase');
    if (!destino && !claveEsDelTenant && !hayPlanilla && !hayReplica) { log('  Nada que revertir: sin cambios.'); return 0; }
    log(`  Se borraría el destino${claveEsDelTenant ? ' y la clave de este comercio' : ''}${hayPlanilla ? ', y la planilla' : ''}${hayReplica ? ', y las marcas de la réplica' : ''}.`);
    // Sin destino los retiros pendientes no salen, y su teléfono queda guardado: hay que completarlos antes, o decir que se sabe.
    const pendientes = db.collection(`tenants/${cfg.tenant}/retirosCrm`).where('estado', '==', 'pendiente').select();
    const quedan = (await pendientes.get()).size;
    const cfgPendientes = cfg.pendientes ?? 0;
    if (quedan > 0) log(`  Quedan ${quedan} retiros pendientes: sin el destino no salen, y el CRM conserva esos contactos.`);
    if (quedan !== cfgPendientes) {
      log(quedan > 0 ? `  ✗ No se revierte. Espere a que terminen, o repita con --confirmo-pendientes ${quedan}.` : '  ✗ --confirmo-pendientes no coincide: no queda ninguno.');
      return 2;
    }
    if (!cfg.aplicar) return 1;
    let cambio = false;
    await db.runTransaction(async (tx) => {
      cambio = (await tx.get(pendientes)).size !== quedan;
      if (cambio) return;
      const previa = (await tx.get(refReplica)).data();
      if (claveRef && claveEsDelTenant) {
        const c = await tx.get(claveRef);
        if (c.exists && c.data()?.tenantId === cfg.tenant) tx.delete(claveRef);
      }
      tx.delete(refDestino);
      tx.delete(refPlanilla);
      const revBase = revisionMasAlta(previa);
      if (revBase > 0) tx.set(refReplica, { revBase });
      else tx.delete(refReplica);
    });
    if (cambio) { log('  ✗ cambió la cantidad de retiros pendientes: no se revirtió nada. Vuelva a correrlo.'); return 2; }
    log('  ✓ Revertido.');
    return 0;
  }

  // alta
  const ficha = (await db.doc(`tenants/${cfg.tenant}`).get());
  if (!ficha.exists) { log('  ✗ el comercio no existe en este entorno.'); return 2; }
  const claveRef = db.doc(`crmClaves/${cfg.keyId}`);
  const clave = (await claveRef.get()).data();
  if (clave && clave.tenantId !== cfg.tenant) { log('  ✗ esa clave ya pertenece a otro comercio: no se escribe nada.'); return 2; }
  const destino = (await refDestino.get()).data();
  const anterior = typeof destino?.keyId === 'string' && destino.keyId !== cfg.keyId && RE_KEY_ID.test(destino.keyId) ? destino.keyId : null;
  let excluidos = Array.isArray(destino?.telefonosExcluidos) ? destino.telefonosExcluidos : [];
  if (cfg.excluidos !== undefined) {
    let texto;
    try { texto = readFileSync(cfg.excluidos, 'utf8'); } catch { log('  ✗ no se pudo leer el archivo de --excluidos.'); return 2; }
    const lineas = texto.split('\n').map((l) => l.trim()).filter((l) => l !== '');
    if (lineas.some((l) => !/^\+?[1-9][0-9]{9,14}$/.test(l))) { log('  ✗ --excluidos: hay líneas que no son un teléfono con código de país.'); return 2; }
    excluidos = [...new Set(lineas.map((l) => l.replace('+', '')))].sort();
  }
  const mismosExcluidos = canonico(excluidos) === canonico(destino?.telefonosExcluidos ?? []);
  const igual = Boolean(clave) && destino?.keyId === cfg.keyId && destino?.activo === true && mismosExcluidos;
  log(`  Teléfonos excluidos (de prueba): ${excluidos.length}.`);
  log(igual ? '  El destino ya está así: sin cambios.' : '  Se escribiría la clave y el destino del comercio.');
  if (igual) return 0;
  if (!cfg.aplicar) return 1;
  let ajena = false;
  await db.runTransaction(async (tx) => {
    const c = (await tx.get(claveRef)).data();
    if (c && c.tenantId !== cfg.tenant) { ajena = true; return; }
    // Al cambiar la keyId del comercio, su clave anterior se borra en la misma transacción (nunca la de otro comercio).
    if (anterior !== null) {
      const refAnterior = db.doc(`crmClaves/${anterior}`);
      const ant = (await tx.get(refAnterior)).data();
      if (ant && ant.tenantId === cfg.tenant) tx.delete(refAnterior);
    }
    if (!c) tx.set(claveRef, { tenantId: cfg.tenant, creadoEn: FieldValue.serverTimestamp() });
    tx.set(refDestino, {
      keyId: cfg.keyId, activo: true, actualizadoEn: FieldValue.serverTimestamp(),
      ...(excluidos.length ? { telefonosExcluidos: excluidos } : {}),
    });
  });
  if (ajena) { log('  ✗ esa clave ya pertenece a otro comercio: no se escribió nada.'); return 2; }
  log('  ✓ Clave y destino escritos.');
  return 0;
}

/** La mayor revisión usada: `revBase` o la de cualquier marca. */
function revisionMasAlta(replica) {
  let marcas = {};
  try { marcas = JSON.parse(replica?.datos ?? '{}'); } catch { /* sin marcas legibles queda `revBase` */ }
  return Math.max(Number(replica?.revBase) || 0, ...Object.values(marcas ?? {}).map((m) => Number(m?.r) || 0));
}

const sinMarca = ({ actualizadoEn: _, ...resto }) => resto;
/** JSON con las claves ordenadas: Firestore no promete devolver un mapa en el orden en que se escribió. */
function canonico(v) {
  return JSON.stringify(v, (_k, x) => (x !== null && typeof x === 'object' && !Array.isArray(x)
    ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));
}
