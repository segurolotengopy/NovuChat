/**
 * CAMBIAR `rutasWhatsApp/{n}.canalSalida` DE UN SOLO NÚMERO (por relé o por Graph) — seco por omisión.
 *
 * QUÉ ES. El campo que dice por dónde sale lo que escribe una persona desde la consola: `graph` (n8n llama a
 * Meta; es también lo que vale la AUSENCIA del campo) o `rele` (una línea que solo envía por el relé). Lo lee el
 * servidor (`canalDeSalidaDe`, `core/conversacion/salidaPersona.ts`); este script es el único camino que lo
 * escribe. Calcado de `aplicar-persona-puede-enviar-medios.mjs`: mismas salvaguardas, mismo tipo de respaldo,
 * mismos códigos de salida.
 *
 *   node scripts/plataforma/aplicar-canal-salida.mjs --proyecto <id> --tenant <id> --alias <alias> \
 *        --valor rele|graph [--aplicar --respaldo <ruta> --confirmo-produccion <tenant>]
 *   node scripts/plataforma/aplicar-canal-salida.mjs --revertir --respaldo <ruta> --tenant <id> \
 *        --alias <alias> --proyecto <id> [--aplicar] [--confirmo-produccion <tenant>]
 *
 * QUÉ RUTA. Las de `rutasWhatsApp` con `tenantId == --tenant`, y de ellas EXACTAMENTE una con
 * `aliasSecreto === --alias`. Con cero o más de una, no se elige: salida 2.
 *
 * PRECONDICIONES (todas antes de escribir, también al revertir; si falla una, salida 2 y nada escrito):
 *   · el comercio NO está excluido (`NOVUCHAT_TENANTS_EXCLUIDOS`) ni en `COMERCIOS_NO_TOCADOS`, por id ni por el
 *     nombre de la ficha;
 *   · la ficha existe y está `activo`; la ruta está `activo`;
 *   · NINGUNA bandera de `JUEGO_CON_INFRA` está en `true`: el canal solo cambia con las banderas de persona
 *     apagadas (se apagan antes, se verifica la salida y recién entonces se vuelven a encender);
 *   · el `canalSalida` previo es ausente, `graph` o `rele`: otro valor no se pisa.
 *
 * QUÉ HACE.
 *   · SECO: lee, imprime valor actual → nuevo, no escribe.
 *   · `--aplicar`: exige `--respaldo`; guarda el valor previo (o su AUSENCIA), lo relee y recién entonces escribe,
 *     en UN lote atómico, SOLO `canalSalida` de esa ruta (con la precondición de la hora leída) y UN documento de
 *     auditoría en `tenants/{id}/auditoria` (`accion: canal_salida_cambiado`), sin número ni alias. Relee.
 *   · `--revertir --aplicar`: restaura desde el respaldo (si no existía, ELIMINA el campo) y audita igual. Exige
 *     que el respaldo sea de la misma ruta (huella del id). No pisa un cambio ajeno.
 *   · DESPUÉS DE ESCRIBIR (aplicar o revertir) relee la ficha: si una bandera de persona se encendió entre medio,
 *     devuelve la ruta a lo que tenía antes de esta corrida (con auditoría) y sale con 3.
 *   · IDEMPOTENTE: si el valor ya es el pedido, sale con 0 sin escribir (tampoco audita).
 *
 * EL NÚMERO NUNCA SE IMPRIME NI SE GUARDA: el id de la ruta es el identificador del número; en el respaldo va
 * solo su sha256.
 *
 * SALVAGUARDA DE PROYECTO Y RESPALDO: las de `aplicar-consola-conversaciones.mjs`.
 *
 * SALIDA. 0: seco sin diferencias, o escritura hecha y comprobada. 1: el seco encontró diferencias.
 * 2: uso, salvaguarda o precondición (nada escrito). 3: error de ejecución, o bandera encendida entre medio (se deshace). 130: Ctrl-C.
 *
 * COSTO. Seco: una lectura de la ficha y las rutas del comercio. `--aplicar`: además una relectura y dos
 * escrituras (campo y auditoría) en un lote. 0 mensajes por conversación. NO se corre contra producción sin el
 * «sí» de Andres.
 */
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { JUEGO_CON_INFRA } from '../../functions/src/core/conversacion/juego.ts';
import {
  ID_TENANT, comprobarProyecto, comprobarRespaldo, esTenantExcluidoDeBandera as esTenantExcluido, guardarRespaldo,
  leerRespaldoGenerico, mensajeDeInterrupcion, nombreExcluidoDeBandera as nombreExcluido, rutaDelRespaldoSigueIgual, sinTildes,
} from './aplicar-consola-conversaciones.mjs';
import { COMERCIOS_NO_TOCADOS } from './comercios-no-tocados.mjs';

export { comprobarProyecto, guardarRespaldo, mensajeDeInterrupcion };

const CAMPO = 'canalSalida';
export const ACCION_AUDITORIA = 'canal_salida_cambiado';
const VALORES = Object.freeze(['rele', 'graph']);
/** La misma forma que acepta `verificar-salida-persona.mjs`. */
const ALIAS = /^[A-Za-z][A-Za-z0-9]{1,29}$/;
const CON_VALOR = ['proyecto', 'tenant', 'alias', 'valor', 'respaldo', 'confirmo-produccion'];
const BANDERAS = ['aplicar', 'revertir'];

export const USO = '  node scripts/plataforma/aplicar-canal-salida.mjs --proyecto <id> --tenant <id> --alias <alias> --valor rele|graph '
  + '[--aplicar] [--respaldo <ruta>] [--confirmo-produccion <tenant>]\n'
  + '  node scripts/plataforma/aplicar-canal-salida.mjs --revertir --respaldo <ruta> --tenant <id> --alias <alias> --proyecto <id> '
  + '[--aplicar] [--confirmo-produccion <tenant>]';

/** `--valor` solo acepta los textos exactos `rele` y `graph`. */
export function validarValor(texto) {
  if (VALORES.includes(texto)) return { ok: true, valor: texto };
  return { ok: false, problemas: ['--valor tiene que ser exactamente rele o graph'] };
}

/** ¿El id o el nombre contiene un comercio que no se toca? Por inclusión, sin tildes ni mayúsculas. */
const noTocado = (idONombre) => typeof idONombre === 'string'
  && COMERCIOS_NO_TOCADOS.some((x) => sinTildes(idONombre).includes(sinTildes(x)));

// ===========================================================================
// ARGUMENTOS
// ===========================================================================
export function analizarArgumentos(argv, env = process.env, opciones = {}) {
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
  const { proyecto, tenant, alias, respaldo } = valores;
  const confirmo = valores['confirmo-produccion'];

  if (proyecto === undefined) problemas.push('falta --proyecto');
  const proy = proyecto === undefined ? { ok: false } : comprobarProyecto(proyecto, env);
  if (proyecto !== undefined && !proy.ok) problemas.push(proy.motivo);

  if (tenant === undefined) problemas.push('falta --tenant');
  else if (tenant.includes(',')) problemas.push('--tenant admite UN solo comercio por corrida (sin comas)');
  else if (!ID_TENANT.test(tenant)) problemas.push('--tenant inválido (minúsculas, dígitos y guiones, de 3 a 60)');
  else if (esTenantExcluido(tenant, env)) problemas.push('este comercio está EXCLUIDO (NOVUCHAT_TENANTS_EXCLUIDOS): no se cambia su canal de salida');
  else if (noTocado(tenant)) problemas.push('este comercio está en COMERCIOS_NO_TOCADOS: no se toca sin una orden expresa de Andres');

  if (alias === undefined) problemas.push('falta --alias');
  else if (!ALIAS.test(alias)) problemas.push('--alias inválido (letras y dígitos, de 2 a 30, empieza con letra)');

  if (confirmo !== undefined) {
    if (proy.ok && proy.entorno !== 'produccion') problemas.push('--confirmo-produccion solo se usa contra producción');
    else if (proy.ok && confirmo !== tenant) problemas.push('--confirmo-produccion no coincide con --tenant');
  } else if (proy.ok && proy.entorno === 'produccion' && aplicar) {
    problemas.push('contra producción, --aplicar exige --confirmo-produccion <tenant> (igual a --tenant)');
  }

  let valor = null;
  if (revertir) {
    if ('valor' in valores) problemas.push('--revertir no admite --valor: restaura lo del respaldo');
    if (respaldo === undefined) problemas.push('--revertir exige --respaldo <ruta>');
  } else {
    if (!('valor' in valores)) problemas.push('falta --valor');
    else {
      const r = validarValor(valores['valor']);
      if (r.ok) valor = r.valor; else problemas.push(...r.problemas);
    }
    if (aplicar && respaldo === undefined) problemas.push('--aplicar exige --respaldo <ruta> (por omisión no hay respaldo)');
  }
  let respaldoReal = null;
  let respaldoResuelto = null;
  if (respaldo !== undefined) {
    const r = comprobarRespaldo(respaldo, { ...opciones, lectura: revertir, permitirExistente: !revertir });
    if (r.ok) { respaldoReal = respaldo; respaldoResuelto = r.real; } else problemas.push(r.motivo);
  }
  if (problemas.length) return { ok: false, problemas };
  return { ok: true, cfg: { proyecto, entorno: proy.entorno, tenant, alias, valor, aplicar, revertir, respaldo: respaldoReal, respaldoResuelto } };
}

// ===========================================================================
// RESPALDO
// ===========================================================================
const esCanal = (v) => VALORES.includes(v);
const huellaDeRuta = (id) => createHash('sha256').update(id).digest('hex');
const tiene = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

/** Lo que se guarda: el valor previo (o su ausencia), el escrito, el entorno y la HUELLA de la ruta (nunca su id). */
export function contenidoDelRespaldo({ entorno, tenant, rutaId, ruta, escrito }) {
  const presente = tiene(ruta, CAMPO);
  return {
    version: 1, campo: CAMPO, entorno, tenant, rutaSha256: huellaDeRuta(rutaId),
    previo: { presente, valor: presente ? ruta[CAMPO] : null }, escrito,
  };
}

export function leerRespaldo(ruta, { entorno, tenant }) {
  const l = leerRespaldoGenerico(ruta, { limite: 64 * 1024 });
  if (!l.ok) return l;
  const r = l.respaldo;
  if (r?.version !== 1 || r.campo !== CAMPO || typeof r.previo !== 'object' || r.previo === null) return { ok: false, motivo: 'el respaldo no tiene la forma esperada' };
  if (r.tenant !== tenant) return { ok: false, motivo: 'el respaldo es de otro comercio' };
  if (r.entorno !== entorno) return { ok: false, motivo: 'el respaldo es de otro entorno (staging, produccion o emulador)' };
  if (typeof r.rutaSha256 !== 'string' || !/^[0-9a-f]{64}$/.test(r.rutaSha256)) return { ok: false, motivo: 'el respaldo no dice de qué ruta es' };
  if (typeof r.previo.presente !== 'boolean') return { ok: false, motivo: `el respaldo no dice si «${CAMPO}» existía` };
  if (r.previo.presente ? !esCanal(r.previo.valor) : r.previo.valor !== null) {
    return { ok: false, motivo: 'el respaldo no guardó el valor previo con fidelidad (rele o graph)' };
  }
  if (!esCanal(r.escrito)) return { ok: false, motivo: 'el respaldo no dice qué valor se escribió' };
  return { ok: true, respaldo: r };
}

// ===========================================================================
// EJECUCIÓN
// ===========================================================================
const esPrecondicion = (e) => e?.code === 9 || e?.code === 'failed-precondition' || e?.code === 'FAILED_PRECONDITION';
const mostrar = (ruta) => (tiene(ruta, CAMPO) ? (esCanal(ruta[CAMPO]) ? ruta[CAMPO] : '(valor desconocido)') : 'AUSENTE (equivale a graph)');

/**
 * LA ÚNICA ESCRITURA A FIRESTORE DE TODO EL ARCHIVO: UN lote atómico con (1) `update` de solo `canalSalida` de la
 * ruta, con la precondición de la hora leída, y (2) UN documento de auditoría. Si la precondición falla, el lote
 * entero falla: no queda ni el campo ni la auditoría. `anterior` y `nuevo` van como canal o `null` (= ausente).
 * Sin número, alias, id de ruta ni proyecto.
 */
async function escribirCampoYAuditar(db, ref, valor, ultimaActualizacion, { FieldValue, tenant, entorno, operacion, anterior }) {
  const lote = db.batch();
  lote.update(ref, { [CAMPO]: valor }, { lastUpdateTime: ultimaActualizacion });
  lote.create(db.doc(`tenants/${tenant}`).collection('auditoria').doc(), {
    accion: ACCION_AUDITORIA, uid: 'script', script: 'aplicar-canal-salida', en: FieldValue.serverTimestamp(),
    campo: CAMPO, anterior, nuevo: esCanal(valor) ? valor : null, origen: 'script', entorno, operacion,
  });
  await lote.commit();
}

/** Las banderas de persona que la ficha tiene en `true` AHORA (lectura nueva). */
async function banderasEncendidas(db, tenant) {
  const banderas = Object.keys(JUEGO_CON_INFRA);
  const [ficha] = await db.getAll(db.doc(`tenants/${tenant}`), { fieldMask: banderas });
  return banderas.filter((b) => ficha.data()?.[b] === true);
}

/** La ficha y la ruta, con las precondiciones comunes a aplicar y revertir. `motivo` = no se puede seguir. */
async function leerYComprobar(db, cfg, env) {
  const banderas = Object.keys(JUEGO_CON_INFRA);
  const [ficha] = await db.getAll(db.doc(`tenants/${cfg.tenant}`), { fieldMask: ['nombre', 'estado', ...banderas] });
  if (!ficha.exists) return { motivo: `${cfg.tenant}: no existe la ficha (${cfg.entorno})` };
  const f = ficha.data() ?? {};
  if (nombreExcluido(f.nombre, env) || noTocado(f.nombre)) return { motivo: 'El nombre de la ficha corresponde a un comercio EXCLUIDO (no se toca)' };
  if (f.estado !== 'activo') return { motivo: 'el comercio no está activo (estado === "activo")' };
  const encendidas = banderas.filter((b) => f[b] === true);
  if (encendidas.length) return { motivo: `el canal solo cambia con las banderas de persona apagadas; están encendidas: ${encendidas.join(', ')}` };
  const rutas = await db.collection('rutasWhatsApp').where('tenantId', '==', cfg.tenant).get();
  const delAlias = rutas.docs.filter((d) => d.get('aliasSecreto') === cfg.alias);
  if (delAlias.length === 0) return { motivo: 'el comercio no tiene una ruta con ese alias' };
  if (delAlias.length > 1) return { motivo: 'el comercio tiene más de una ruta con ese alias: no se elige una' };
  const [snap] = delAlias;
  const ruta = snap.data() ?? {};
  if (ruta.tenantId !== cfg.tenant) return { motivo: 'la ruta es de otro comercio' };
  if (ruta.estado !== 'activo') return { motivo: 'la ruta no está activa' };
  if (tiene(ruta, CAMPO) && !esCanal(ruta[CAMPO])) return { motivo: `la ruta ya tiene «${CAMPO}» con un valor desconocido: no se pisa` };
  return { snap, ruta };
}

/**
 * Corre la operación ya validada. `deps`: `{ db, FieldValue, log, marcarEscritura, env }`. Devuelve el código de salida.
 */
export async function ejecutar(cfg, deps) {
  const { db, FieldValue } = deps;
  const log = deps.log ?? ((t) => console.log(t));
  const marcar = deps.marcarEscritura ?? (() => {});
  const rotulo = `${cfg.entorno} · tenant ${cfg.tenant}`;
  const negar = (motivo) => { log(`\n  ✗ ${motivo}. No se escribió nada.\n`); return 2; };

  // Segunda barrera de exclusión, antes de leer: el id también se comprueba aquí.
  if (esTenantExcluido(cfg.tenant, deps.env) || noTocado(cfg.tenant)) return negar('Este comercio está EXCLUIDO (no se toca)');

  const leido = await leerYComprobar(db, cfg, deps.env);
  if (leido.motivo) return negar(leido.motivo);
  const { snap, ruta } = leido;
  const hoyPresente = tiene(ruta, CAMPO);
  const anterior = hoyPresente ? ruta[CAMPO] : null;
  const releer = async () => (await snap.ref.get()).data() ?? {};
  // Las banderas pueden encenderse entre la comprobación y la escritura (son dos documentos). Si pasó, se deshace.
  const deshacerSiSeEncendio = async (escrito) => {
    const encendidas = await banderasEncendidas(db, cfg.tenant);
    if (!encendidas.length) return false;
    log(`\n  ✗ Mientras se escribía se encendieron banderas de persona: ${encendidas.join(', ')}. Se devuelve la ruta a como estaba.`);
    let cambioAjeno = false;
    try {
      const actual = await snap.ref.get();
      const d = actual.data() ?? {};
      cambioAjeno = escrito === null ? tiene(d, CAMPO) : d[CAMPO] !== escrito;
      if (cambioAjeno) throw new Error('cambio ajeno');
      await escribirCampoYAuditar(db, snap.ref, hoyPresente ? anterior : FieldValue.delete(), actual.updateTime, {
        FieldValue, tenant: cfg.tenant, entorno: cfg.entorno, operacion: 'revertir', anterior: escrito,
      });
      log(`  La ruta quedó como antes («${CAMPO}»: ${hoyPresente ? anterior : 'AUSENTE'}). Apague las banderas y repita.\n`);
    } catch {
      log(cambioAjeno ? '  ✗ NO se devolvió la ruta: otro cambió su valor después de esta escritura y no se pisa. Revise la ruta con el seco.\n'
        : `  ✗ NO se pudo devolver la ruta: quedó cambiada con las banderas encendidas. Apague las banderas y revierta con el respaldo ${cfg.respaldo}.\n`);
    }
    return true;
  };

  // ------------------------------------------------------------------ revertir
  if (cfg.revertir) {
    const lectura = leerRespaldo(cfg.respaldo, cfg);
    if (!lectura.ok) return negar(lectura.motivo);
    const { previo, escrito, rutaSha256 } = lectura.respaldo;
    if (rutaSha256 !== huellaDeRuta(snap.id)) return negar('el respaldo es de otra ruta');
    log(`\n  ${cfg.aplicar ? 'REVERTIR' : 'SECO (solo lectura)'} · ${rotulo}\n`);
    log(`  «${CAMPO}» antes del respaldo : ${previo.presente ? previo.valor : 'AUSENTE (se eliminaría el campo)'}`);
    log(`  «${CAMPO}» hoy                : ${mostrar(ruta)}`);
    const yaIgual = previo.presente ? hoyPresente && ruta[CAMPO] === previo.valor : !hoyPresente;
    if (yaIgual) { log('\n  ✓ La ruta ya está como el respaldo: nada que revertir.\n'); return 0; }
    if (!hoyPresente || ruta[CAMPO] !== escrito) {
      log('\n  ✗ La ruta ya no tiene el valor que escribió este script: alguien lo cambió después (o este script no llegó a escribirlo). '
        + 'Revertir pisaría ese cambio. No se escribe nada; revise la ruta y corríjala a propósito.\n');
      return 2;
    }
    if (!cfg.aplicar) {
      log('\n  Seco: no se escribió nada. Queda un cambio pendiente; agregue --aplicar para revertir.\n');
      return 1;
    }
    marcar('escribiendo');
    try {
      await escribirCampoYAuditar(db, snap.ref, previo.presente ? previo.valor : FieldValue.delete(), snap.updateTime, {
        FieldValue, tenant: cfg.tenant, entorno: cfg.entorno, operacion: 'revertir', anterior,
      });
      marcar('escrito');
    } catch (e) {
      if (esPrecondicion(e)) { marcar('antes'); log('\n  ✗ La ruta cambió entre la lectura y la escritura: no se escribió nada. Vuelva a correr el seco.\n'); return 3; }
      throw e;
    }
    if (await deshacerSiSeEncendio(previo.presente ? previo.valor : null)) return 3;
    const d = await releer();
    const bien = previo.presente ? d[CAMPO] === previo.valor : !tiene(d, CAMPO);
    if (!bien) { log('\n  ✗ La relectura no coincide con lo esperado. Revise la ruta con el seco.\n'); return 3; }
    log(`\n  ✓ Revertido: «${CAMPO}» ${previo.presente ? 'restaurado' : 'eliminado (no existía)'}.\n`);
    return 0;
  }

  // -------------------------------------------------------- seco y aplicar
  log(`\n  ${cfg.aplicar ? 'APLICAR' : 'SECO (solo lectura)'} · ${rotulo}\n`);
  log(`  «${CAMPO}» hoy      : ${mostrar(ruta)}`);
  log(`  «${CAMPO}» después  : ${cfg.valor}`);
  log(`  cambio              : ${hoyPresente ? ruta[CAMPO] : 'AUSENTE'} → ${cfg.valor}`);

  if (hoyPresente && ruta[CAMPO] === cfg.valor) { log(`\n  ✓ «${CAMPO}» ya está escrita con ese valor: nada que hacer.\n`); return 0; }
  if (!cfg.aplicar) { log('\n  Seco: no se escribió nada. Agregue --aplicar (y --respaldo) para escribir.\n'); return 1; }

  try {
    guardarRespaldo(cfg.respaldo, contenidoDelRespaldo({ entorno: cfg.entorno, tenant: cfg.tenant, rutaId: snap.id, ruta, escrito: cfg.valor }));
  } catch (e) {
    if (e?.code === 'EEXIST') { log('\n  ✗ Ya existe un archivo en esa ruta de respaldo: un respaldo nunca se pisa; elija otro nombre. No se escribe nada.\n'); return 2; }
    throw e;
  }
  marcar('respaldo');
  // El respaldo tiene que poder LEERSE de vuelta con la forma que --revertir exige, ANTES de tocar la ruta.
  const comprobado = (deps.leerRespaldo ?? leerRespaldo)(cfg.respaldo, cfg);
  if (!comprobado.ok) {
    log(`\n  ✗ El respaldo recién guardado no sirve para revertir (${comprobado.motivo}). No se escribe nada en la ruta; para repetir use OTRA ruta de --respaldo.\n`);
    return 2;
  }
  if (!rutaDelRespaldoSigueIgual(cfg, deps.comprobarRespaldo)) {
    log('\n  ✗ La ruta del respaldo cambió durante la corrida. No se escribe nada.\n');
    return 2;
  }
  log(`\n  Respaldo guardado y releído: ${cfg.respaldo}`);

  marcar('escribiendo');
  try {
    await escribirCampoYAuditar(db, snap.ref, cfg.valor, snap.updateTime, {
      FieldValue, tenant: cfg.tenant, entorno: cfg.entorno, operacion: 'aplicar', anterior,
    });
    marcar('escrito');
  } catch (e) {
    if (esPrecondicion(e)) { marcar('respaldo'); log('\n  ✗ La ruta cambió entre la lectura y la escritura: no se escribió nada. Vuelva a correr el seco y repita --aplicar con OTRA ruta de --respaldo (la anterior ya existe y no se pisa).\n'); return 3; }
    throw e;
  }
  if (await deshacerSiSeEncendio(cfg.valor)) return 3;
  const d = await releer();
  if (d[CAMPO] !== cfg.valor) {
    log('\n  ✗ La relectura no coincide con lo escrito. Revise la ruta con el seco; el respaldo permite revertir.\n');
    return 3;
  }
  log(`\n  ✓ Escrito y releído: «${CAMPO}» = ${d[CAMPO]}.`);
  log('  Para deshacer: --revertir con el mismo respaldo, tenant, alias y proyecto.\n');
  return 0;
}

/** En qué punto está la corrida: 'antes' (nada guardado), 'respaldo', 'escribiendo', 'escrito'. */
const corrida = { estado: 'antes' };

async function principal() {
  const analisis = analizarArgumentos(process.argv.slice(2));
  if (!analisis.ok) {
    console.error(`\n  ✗ ${analisis.problemas.join('\n  ✗ ')}\n\n${USO}\n`);
    process.exit(2);
  }
  const { cfg } = analisis;
  const { initializeApp } = await import('firebase-admin/app');
  const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
  initializeApp({ projectId: cfg.proyecto });
  const db = getFirestore();
  process.on('SIGINT', () => {
    console.error(mensajeDeInterrupcion(corrida.estado));
    process.exit(130);
  });
  const codigo = await ejecutar(cfg, { db, FieldValue, marcarEscritura: (v) => { corrida.estado = v; } });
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
    if (corrida.estado !== 'antes') console.error(mensajeDeInterrupcion(corrida.estado, 'Falló con un error'));
    process.exit(3);
  }
}
