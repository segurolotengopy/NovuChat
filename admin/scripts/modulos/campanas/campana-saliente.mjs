/**
 * CAMPAÑA SALIENTE DEL CHAT — el envío (módulo `campanas` v2, PR-C, 27/11/2026).
 *
 *   node scripts/modulos/campanas/campana-saliente.mjs <subcomando> --proyecto <id|prod> --tenant <id> --linea <4 últimos dígitos del id de la ruta (phone number id), no del teléfono> [opciones]
 *
 *   simular          --mapa-crm <ruta> --flujo-versionado <ruta>      SOLO conteos (nunca teléfonos); no escribe.
 *   crear            --campana <id> (--mapa-crm … --flujo-versionado … | --solo-prueba --telefono-prueba <4 dígitos>) [--aplicar …]
 *                    arma la lista y crea la campaña (`creada`) con sus destinatarios `pendiente`. NO envía nada.
 *   autorizar-tanda  --campana <id> --tanda <id> --cupo <n> --calidad VERDE --categoria-confirmada UTILITY [--aplicar …]   UNA tanda por corrida (un botón de Andres).
 *                    `--calidad` y `--categoria-confirmada` los informa la sesión de WhatsApp tras RELEER ambas en Meta en esa misma corrida. Sin
 *                    `--categoria-confirmada UTILITY` (o con otro valor) se niega con 5 y no escribe; la tanda guarda la categoría confirmada y la fecha.
 *                    Si un acuse «delivered» de la tanda anterior dice `pricing.category` marketing, NO se autoriza la siguiente (se degrada la plantilla).
 *   cerrar-tanda     --campana <id> --tanda <id> [--aplicar …] [--leer-minicrm --mapa-crm … --flujo-versionado …]
 *                    con `--leer-minicrm` (solo con `--aplicar`) escribe además, DESPUÉS de cerrar, el resultado de la tanda en la hoja del miniCRM.
 *   pausar           --campana <id> [--aplicar …]
 *   reanudar         --campana <id> [--aplicar …]           una campaña PAUSADA (manual, por errores o por «No»): muestra por qué se pausó y las cifras,
 *                    la deja sin pausa y quita el puntero, y deja la auditoría. NO autoriza ninguna tanda: la siguiente sigue pidiendo `autorizar-tanda`
 *                    (si había una tanda abierta, antes `cerrar-tanda`). No reanuda una campaña terminada ni cancelada. Guarda `baseDePausa` (los
 *                    contadores del momento): las pausas por errores y por «No» se evalúan solo sobre lo ocurrido DESPUÉS. No registra quién reanudó.
 *                    Muestra cuántas reanudaciones lleva la campaña; una pausa por `errores` se NIEGA (2) desde la segunda reanudación si entre las dos
 *                    no hubo ningún envío aceptado (cada reanudación vuelve a dar el margen mínimo): cree otra campaña o investigue la causa.
 *   estado           --campana <id>                         conteos, «Sí» y «No» conciliados y `plantillasCampana`; solo lectura.
 *
 * QUÉ HACE Y QUÉ NO. Este script NO escribe mensajes. Escribe destinatarios en `tenants/{t}/campanasSalientes/{c}/destinatarios` y
 * AUTORIZA una tanda (la tanda en la campaña y el puntero `rutasWhatsApp/{n}.campanaSalienteEnCurso`). Quien arma y envía los
 * mensajes, con los topes, es el servidor (Core): en cada reclamo de la cola de salida, después de las personas y con los lugares
 * que queden, materializa como máximo `porReclamo` mensajes. Sin tanda autorizada no sale nada.
 *
 * LAS CIFRAS (porTanda, porDia, porReclamo, ventanaDias, pausaErroresPct, pausaMinimoEnviados, pausaNoPct) se leen de
 * `tenants/{t}/config/campanaSaliente` con `leerConfigCampana` (la misma validación del servidor); aquí no hay ninguna.
 *
 * `--proyecto prod` toma el id de las credenciales de gcloud (como `respuesta-libre.mjs`) y nunca lo imprime.
 *
 * SIN `--aplicar` NO SE ESCRIBE NADA. Contra producción, `--aplicar` exige `--confirmo-produccion <tenant>` (el id del COMERCIO, igual a
 * `--tenant`; en `registrar-plantilla.mjs` esa misma opción es OTRA cosa: la línea de 4 dígitos o el `phoneNumberId`). Nada se ejecuta contra
 * n8n sin que el subcomando lo pida (solo `simular` y `crear` sin `--solo-prueba` leen el miniCRM, por la API de n8n).
 * La salida nunca trae un teléfono, un id de hoja ni un id de flujo.
 *
 * LA PRUEBA (`crear --solo-prueba --telefono-prueba <4 dígitos>`). Va a UN teléfono, que tiene que estar en `telefonosDePrueba` de
 * `config/campanaSaliente` (se carga ANTES con `plataforma/campana-saliente-config.mjs --telefonos-de-prueba`; si no está, sale con 2).
 * La campaña queda `prueba: true` y el SERVIDOR (no este script) levanta, solo para ella, las omisiones de 24 h, sin conversación,
 * teléfono de prueba y ventana: el teléfono puede haber escrito hoy o no tener conversación. Siguen rigiendo baja, `noContactar`,
 * bloqueada, riesgo, otra línea y todos los topes y pausas. Una campaña de prueba con más de un destinatario, o con un número fuera de
 * la lista, el servidor la pausa ENTERA (`motivoPausa: pruebaVariosDestinatarios | pruebaSinLista | pruebaFueraDeLista`).
 * El seco de `crear --solo-prueba` (sin `--aplicar`) es el simulacro de la prueba: `simular` no admite `--solo-prueba`.
 *
 * ENTORNO: `ENV_FILE` (el .env de n8n; se lee, nunca se imprime) y `TELEFONOS_DE_PRUEBA` (separados por coma; nunca se imprimen).
 * `--linea` son los 4 ÚLTIMOS DÍGITOS DEL ID DE LA RUTA (phone number id), NO los del teléfono; se resuelve en `rutasWhatsApp` (`tenantId == tenant`, `estado == 'activo'`, exactamente 1 coincidencia).
 *
 * SALIDA. 0: terminó. 1: en seco, queda algo por hacer. 2: uso, salvaguarda o precondición (nada escrito). 3: error de ejecución.
 * 4: campaña pausada por «No» (decidido por el servidor; el script ya no calcula el porcentaje). 5: autorizar-tanda sin `--categoria-confirmada UTILITY`.
 * 6: el `.env` de n8n (ENV_FILE) es de otro entorno que --proyecto (o no declara N8N_ENTORNO). 7: la campaña (o el cierre) SÍ quedó hecha en Firestore pero la
 * hoja del miniCRM no se pudo actualizar (nunca se revierte la campaña). 130: Ctrl-C.
 * LA HOJA (columnas O a R, la ÚLTIMA campaña de cada teléfono; el bloque `crm.campanaSaliente` del mapa trae letras y textos, son dato del tenant):
 * `crear --aplicar` deja «Pendiente de envío» o «No enviado: <motivo>» y el id; `cerrar-tanda --aplicar` deja «Enviado: …» con la fecha de envío (con «Sí»/«No» y su
 * fecha si ya respondió) o «No enviado: rechazado por Meta», y los omitidos por el servidor. Sin el bloque en el mapa no se escribe y se dice. Nunca A–N.
 * COSTO. Por entrega 1 plantilla (UTILITY: 0,0113 USD). 0 mensajes por conversación. Escrituras: crear ≈ 1 + una por destinatario;
 * autorizar, cerrar y reanudar, 2 cada una; n8n: 4 por `simular` o `crear`.
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { comprobarProyecto, ID_TENANT, esTenantExcluidoDeBandera, mensajeDeInterrupcion } from '../../plataforma/aplicar-consola-conversaciones.mjs';
import { plantillaCampanaValida } from '../../plataforma/registrar-plantilla.mjs';
import { entornoDeCredenciales, proyectoDesdeCredenciales } from '../../plataforma/respuesta-libre.mjs';
import { comprobarEntornoDeN8n, crearEscritorDeMiniCrmN8n, crearLectorDeMiniCrmN8n, leerEnv } from './miniCrm-n8n.mjs';
import {
  armarLista, celdasDeCampana, claveDeContacto, leerTelefonosDePrueba, milisegundosDe, partirEnLotes, partirEnTandas, telefonoValido, validarBloqueCampana,
} from './salientes-logica.mjs';

const AQUI = dirname(fileURLToPath(import.meta.url));
const DATOS = resolve(AQUI, '..', '..', 'datos');
const FLUJOS_CLIENTES = resolve(AQUI, '..', '..', '..', '..', 'Flujos', 'clientes');

export const SUBCOMANDOS = ['simular', 'crear', 'autorizar-tanda', 'cerrar-tanda', 'pausar', 'reanudar', 'estado'];
const ESCRIBEN = ['crear', 'autorizar-tanda', 'cerrar-tanda', 'pausar', 'reanudar'];
const CON_VALOR = ['proyecto', 'tenant', 'linea', 'campana', 'tanda', 'cupo', 'calidad', 'categoria-confirmada', 'mapa-crm', 'flujo-versionado', 'telefono-prueba', 'confirmo-produccion'];
const BANDERAS = ['aplicar', 'solo-prueba', 'leer-minicrm'];
/** Salida propia: el entorno del `.env` de n8n (ENV_FILE) no coincide con --proyecto. */
export const SALIDA_ENTORNO_CRUZADO = 6;
/** Salida propia: la campaña SÍ quedó hecha en Firestore, pero la hoja del miniCRM no se pudo actualizar (no se revierte nada). */
export const SALIDA_HOJA_SIN_ESCRIBIR = 7;
/** Copias de Core (`salidaCampana.ts`): `salientes.test.ts` las compara contra lo compilado cuando existe. */
export const CAMPANA_ID = /^[a-z0-9-]{3,40}$/;
export const TANDA_ID = /^[a-z0-9-]{1,20}$/;
/** Costo de una plantilla UTILITY entregada (USD), de `docs/base-comercial.md`. */
export const PLANTILLA_UTILIDAD_USD = 0.0113;
const TAMANO_DE_LOTE = 400;

export const USO = '  node scripts/modulos/campanas/campana-saliente.mjs simular|crear|autorizar-tanda|cerrar-tanda|pausar|reanudar|estado --proyecto <id|prod> --tenant <id> --linea <4 últimos dígitos del id de la ruta (phone number id), no del teléfono> '
  + '[--campana <id>] [--tanda <id> --cupo <n> --calidad VERDE --categoria-confirmada UTILITY] [--mapa-crm <ruta> --flujo-versionado <ruta> --leer-minicrm] [--solo-prueba --telefono-prueba <4 dígitos>] [--aplicar --confirmo-produccion <tenant>]\n  (--leer-minicrm es obligatoria para leer la hoja por n8n y, con cerrar-tanda --aplicar, para escribir en ella; contra producción esa lectura exige también --confirmo-produccion, incluso en seco. --confirmo-produccion es el id del COMERCIO, igual a --tenant; en registrar-plantilla.mjs es la línea de 4 dígitos o el phoneNumberId)';

// ===========================================================================
// ARGUMENTOS (puro)
// ===========================================================================
/** Los teléfonos de prueba del entorno (solo los válidos); nunca se imprimen. */
export function telefonosDePruebaDe(env) {
  const lista = typeof env.TELEFONOS_DE_PRUEBA === 'string' ? env.TELEFONOS_DE_PRUEBA.split(',').map((x) => telefonoValido(x.trim())).filter(Boolean) : [];
  return new Set(lista);
}

/** La ruta absoluta de `ruta` si cae DENTRO de `base` y termina en .json; si no, `null`. */
export function rutaBajo(ruta, base) {
  if (typeof ruta !== 'string' || ruta === '' || ruta.includes('\u0000')) return null;
  const r = resolve(ruta);
  return r.startsWith(base + sep) && r.endsWith('.json') ? r : null;
}

export function analizarArgumentos(argv, env = process.env) {
  const problemas = [];
  const sub = argv[0];
  if (!SUBCOMANDOS.includes(sub)) return { ok: false, codigo: 2, problemas: [`el subcomando tiene que ser uno de: ${SUBCOMANDOS.join(', ')}`] };
  const valores = { __proto__: null };
  const banderas = [];
  for (let i = 1; i < argv.length; i++) {
    const a = argv[i];
    if (typeof a !== 'string' || !a.startsWith('--')) { problemas.push('argumento suelto (sin su opción)'); continue; }
    const nombre = a.slice(2);
    if (BANDERAS.includes(nombre)) {
      if (banderas.includes(nombre)) problemas.push(`opción repetida: --${nombre}`);
      banderas.push(nombre);
    } else if (CON_VALOR.includes(nombre)) {
      if (nombre in valores) problemas.push(`opción repetida: --${nombre}`);
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) { problemas.push(`--${nombre} sin valor`); continue; }
      valores[nombre] = v; i += 1;
    } else problemas.push(`opción desconocida: ${a.split('=')[0].slice(0, 40).replace(/[^\w-]/g, '?')}`);
  }
  const aplicar = banderas.includes('aplicar');
  const soloPrueba = banderas.includes('solo-prueba');
  if (aplicar && !ESCRIBEN.includes(sub)) problemas.push(`${sub} no escribe: no admite --aplicar`);
  if (soloPrueba && sub !== 'crear') problemas.push('--solo-prueba solo vale con crear');
  const { proyecto, tenant, linea, campana, tanda, cupo, calidad } = valores;
  const categoriaConfirmada = valores['categoria-confirmada'];
  let problemaDeCategoria = false;
  const confirmo = valores['confirmo-produccion'];

  if (proyecto === undefined) problemas.push('falta --proyecto');
  let proy = { ok: false };
  let dirCredenciales = null;
  let proyectoReal = proyecto;
  if (proyecto === 'prod') {
    const c = proyectoDesdeCredenciales(env);
    if (!c.ok) problemas.push(c.motivo);
    else {
      proyectoReal = c.id; dirCredenciales = c.dir;
      proy = comprobarProyecto(c.id, c.env);
      if (!proy.ok) problemas.push(proy.motivo);
    }
  } else if (proyecto !== undefined) {
    proy = comprobarProyecto(proyecto, env);
    if (!proy.ok) problemas.push(proy.motivo);
  }
  if (tenant === undefined) problemas.push('falta --tenant');
  else if (!ID_TENANT.test(tenant)) problemas.push('--tenant inválido (UN comercio por corrida)');
  else if (esTenantExcluidoDeBandera(tenant, env)) problemas.push('este comercio está EXCLUIDO (NOVUCHAT_TENANTS_EXCLUIDOS)');
  if (linea === undefined) problemas.push('falta --linea (los 4 últimos dígitos del id de la ruta (phone number id), no los del teléfono)');
  else if (!/^[0-9]{4}$/.test(linea)) problemas.push('--linea tiene que ser de exactamente 4 dígitos (los 4 últimos del id de la ruta (phone number id), no los del teléfono)');
  // Leer el miniCRM por n8n (simular, o crear sin --solo-prueba) crea y borra un flujo temporal en n8n: tiene su propia bandera, y contra
  // producción exige --confirmo-produccion TAMBIÉN en seco (28/11/2026, revisión de seguridad).
  const leerMiniCrm = banderas.includes('leer-minicrm');
  const leePorN8n = sub === 'simular' || (sub === 'crear' && !soloPrueba);
  // `cerrar-tanda` ESCRIBE la hoja (no la lee) con la misma bandera, el mismo mapa y el mismo flujo versionado; solo con --aplicar.
  const escribeHoja = sub === 'cerrar-tanda' && leerMiniCrm;
  if (escribeHoja && !aplicar) problemas.push('--leer-minicrm con cerrar-tanda escribe la hoja del miniCRM: solo vale con --aplicar');
  if (leePorN8n && !leerMiniCrm) problemas.push(`${sub} lee el miniCRM por n8n (crea, activa y borra un flujo temporal): exige --leer-minicrm`);
  else if (!leePorN8n && leerMiniCrm && sub !== 'cerrar-tanda') problemas.push(`--leer-minicrm solo vale con simular o crear sin --solo-prueba (${sub}${soloPrueba ? ' --solo-prueba' : ''} no lee el miniCRM)`);
  if (confirmo !== undefined) {
    if (!aplicar && !leePorN8n) problemas.push('--confirmo-produccion solo acompaña a --aplicar (o a la lectura del miniCRM por n8n)');
    else if (proy.ok && proy.entorno !== 'produccion') problemas.push('--confirmo-produccion solo se usa contra producción');
    else if (proy.ok && confirmo !== tenant) problemas.push('--confirmo-produccion no coincide con --tenant');
  } else if (proy.ok && proy.entorno === 'produccion' && aplicar) problemas.push('contra producción, --aplicar exige --confirmo-produccion <tenant> (igual a --tenant)');
  else if (proy.ok && proy.entorno === 'produccion' && leePorN8n) problemas.push('contra producción, leer el miniCRM por n8n exige --confirmo-produccion <tenant> (igual a --tenant), también en seco');

  if (sub !== 'simular') {
    if (campana === undefined) problemas.push('falta --campana');
    else if (!CAMPANA_ID.test(campana)) problemas.push('--campana inválida (minúsculas, dígitos y guiones, de 3 a 40)');
  } else if (campana !== undefined) problemas.push('simular no admite --campana');

  // La tanda: un botón por tanda. Sin tanda, cupo y calidad no se autoriza nada.
  if (sub === 'autorizar-tanda') {
    if (tanda === undefined) problemas.push('falta --tanda'); else if (!TANDA_ID.test(tanda)) problemas.push('--tanda inválida (minúsculas, dígitos y guiones, hasta 20)');
    if (cupo === undefined) problemas.push('falta --cupo'); else if (!/^[0-9]{1,4}$/.test(cupo) || Number(cupo) < 1) problemas.push('--cupo tiene que ser un entero positivo');
    if (calidad === undefined) problemas.push('falta --calidad (la informa WAM antes de cada tanda)');
    else if (calidad !== 'VERDE') problemas.push('autorizar-tanda exige --calidad VERDE (sin ella no se autoriza)');
    // La compuerta de la categoría: la informa la sesión de WhatsApp tras RELEER la categoría en Meta en esa misma corrida (junto con la calidad).
    if (categoriaConfirmada === undefined) {
      problemaDeCategoria = true;
      problemas.push('falta --categoria-confirmada UTILITY (la informa la sesión de WhatsApp tras releer la categoría de la plantilla en Meta, junto con la calidad): sin ella no se autoriza');
    } else if (categoriaConfirmada !== 'UTILITY') {
      problemaDeCategoria = true;
      problemas.push(`autorizar-tanda exige --categoria-confirmada UTILITY; con «${categoriaConfirmada.slice(0, 20).replace(/[^\w-]/g, '?')}» no se autoriza (si Meta la reclasificó, degrade la plantilla con registrar-plantilla.mjs --uso campana --degradar)`);
    }
  } else if (sub === 'cerrar-tanda') {
    if (tanda === undefined) problemas.push('falta --tanda'); else if (!TANDA_ID.test(tanda)) problemas.push('--tanda inválida');
    if (cupo !== undefined) problemas.push(`${sub} no admite --cupo`);
    if (calidad !== undefined) problemas.push(`${sub} no admite --calidad`);
  } else {
    for (const [k, v] of [['tanda', tanda], ['cupo', cupo], ['calidad', calidad], ['categoria-confirmada', categoriaConfirmada]]) if (v !== undefined) problemas.push(`${sub} no admite --${k}`);
  }

  // La lista: del miniCRM (mapa de columnas y flujo versionado, solo bajo sus carpetas) o, con --solo-prueba, de UN teléfono de prueba.
  const conMiniCrm = sub === 'simular' || (sub === 'crear' && !soloPrueba) || escribeHoja;
  let mapaCrm = null; let flujoVersionado = null;
  if (conMiniCrm) {
    mapaCrm = rutaBajo(valores['mapa-crm'], DATOS);
    if (valores['mapa-crm'] === undefined) problemas.push('falta --mapa-crm'); else if (mapaCrm === null) problemas.push('--mapa-crm tiene que ser un .json bajo admin/scripts/datos/');
    flujoVersionado = rutaBajo(valores['flujo-versionado'], FLUJOS_CLIENTES);
    if (valores['flujo-versionado'] === undefined) problemas.push('falta --flujo-versionado'); else if (flujoVersionado === null) problemas.push('--flujo-versionado tiene que ser un .json bajo Flujos/clientes/');
  } else {
    for (const k of ['mapa-crm', 'flujo-versionado']) if (valores[k] !== undefined && !(sub === 'crear' && soloPrueba)) problemas.push(`${sub} no admite --${k}`);
  }

  const telefonosDePrueba = telefonosDePruebaDe(env);
  let telefonoPrueba = null;
  const filtro = valores['telefono-prueba'];
  if (soloPrueba && sub === 'crear') {
    // La prueba va SOLO a un teléfono: el que termina en esos 4 dígitos, y tiene que ser exactamente uno. Nunca se imprime ni el número ni el filtro.
    if (filtro === undefined) problemas.push('--solo-prueba exige --telefono-prueba <4 dígitos>: nunca se envía a la lista de prueba completa');
    else if (!/^[0-9]{4}$/.test(filtro)) problemas.push('--telefono-prueba tiene que ser de exactamente 4 dígitos');
    else {
      const coinciden = [...telefonosDePrueba].filter((t) => t.endsWith(filtro));
      if (coinciden.length !== 1) problemas.push(`--telefono-prueba tiene que coincidir con exactamente 1 teléfono de TELEFONOS_DE_PRUEBA (coinciden ${coinciden.length})`);
      else telefonoPrueba = new Set(coinciden);
    }
  } else if (filtro !== undefined) problemas.push('--telefono-prueba solo vale con crear --solo-prueba');

  // Código propio (5) cuando lo que falta o sobra es la confirmación de la categoría de autorizar-tanda.
  if (problemas.length) return { ok: false, codigo: problemaDeCategoria ? 5 : 2, problemas };
  return {
    ok: true,
    cfg: {
      sub, proyecto: proyectoReal, dirCredenciales, entorno: proy.entorno, tenant, linea, campana: campana ?? null, tanda: tanda ?? null, cupo: cupo === undefined ? null : Number(cupo),
      calidad: calidad ?? null, categoriaConfirmada: categoriaConfirmada ?? null, mapaCrm, flujoVersionado, leerMiniCrm, soloPrueba, telefonoPrueba, telefonosDePrueba, aplicar,
    },
  };
}

// ===========================================================================
// LECTURAS
// ===========================================================================
const lotesDe = (refs, n = 300) => partirEnLotes(refs, n);
const diaDeLaPaz = (ms) => new Date(ms - 4 * 3_600_000).toISOString().slice(0, 10);
const refCampana = (db, tenant, campana) => db.doc(`tenants/${tenant}/campanasSalientes/${campana}`);

/** `{ ok, numero, ruta }`: la ruta ACTIVA del comercio que termina en `linea`, exactamente una (DP4). Nunca se imprime el número. */
export async function resolverLinea(db, tenant, linea) {
  const q = await db.collection('rutasWhatsApp').where('tenantId', '==', tenant).where('estado', '==', 'activo').get();
  const coinciden = q.docs.filter((d) => d.id.endsWith(linea));
  if (coinciden.length !== 1) return { ok: false, motivo: `con --tenant y --linea (4 últimos dígitos del id de la ruta, no del teléfono) se esperaba exactamente 1 ruta activa y hay ${coinciden.length}` };
  return { ok: true, numero: coinciden[0].id, ruta: coinciden[0] };
}

/** La configuración de la campaña, validada por `leerConfigCampana` (la del servidor). `null` si falta o es ilegible. */
async function leerConfig(db, tenant, deps) {
  const s = await db.doc(`tenants/${tenant}/config/campanaSaliente`).get();
  return s.exists ? deps.leerConfigCampana(s.data()) : null;
}

/** La lista `telefonosDePrueba` de `config/campanaSaliente`, leída como la lee el servidor; `[]` si falta o es ilegible. Nunca se imprime. */
async function leerListaDePrueba(db, tenant) {
  const s = await db.doc(`tenants/${tenant}/config/campanaSaliente`).get();
  return s.exists ? leerTelefonosDePrueba(s.data()) : [];
}

/**
 * Por qué la plantilla de la ruta no sirve, o `null` si sirve. La categoría se lee del REGISTRO vigente de la ruta (Meta puede reclasificar
 * una plantilla ya aprobada): con cualquier cosa que no sea exactamente UTILITY la campaña no procede (Andres, 27/11/2026).
 */
export function motivoDePlantillaDeCampana(ruta) {
  const p = ruta.get('plantillas.campana');
  if (plantillaCampanaValida(p)) return null;
  if (p && typeof p === 'object' && p.categoria !== 'UTILITY') {
    const cat = p.categoria === 'MARKETING' || p.categoria === 'AUTHENTICATION' ? p.categoria : 'ausente o desconocida';
    return `la plantilla de campaña de la ruta no es UTILITY (categoría vigente: ${cat}): la campaña no procede con una plantilla que no sea UTILITY`;
  }
  return 'la ruta no tiene una plantilla de campaña válida';
}

/** `plantillas.campana` de la ruta, con el contrato exacto del registro. */
function plantillaDeLaRuta(ruta) {
  const p = ruta.get('plantillas.campana');
  if (!plantillaCampanaValida(p)) return null;
  return { nombre: p.nombre, idioma: p.idioma, categoria: p.categoria };
}

/** Las conversaciones que EXISTEN y las bajas de una lista de teléfonos, por `claveDeContacto`. */
async function leerContexto(db, tenant, telefonos) {
  const conversaciones = new Map();
  const bajas = new Set();
  for (const lote of lotesDe(telefonos)) {
    const claves = lote.map(claveDeContacto);
    const snaps = await db.getAll(...claves.map((c) => db.doc(`tenants/${tenant}/conversaciones/${c}`)), { fieldMask: ['ultimoEntranteEn', 'bloqueada', 'noContactar', 'riesgoEn', 'phoneNumberId'] });
    snaps.forEach((s, i) => {
      if (!s.exists) return;
      conversaciones.set(claves[i], {
        ultimoEntranteEn: s.get('ultimoEntranteEn'), bloqueada: s.get('bloqueada'), noContactar: s.get('noContactar'), riesgoEn: s.get('riesgoEn'), phoneNumberId: s.get('phoneNumberId'),
      });
    });
    const sb = await db.getAll(...claves.map((c) => db.doc(`tenants/${tenant}/bajas/${c}`)), { fieldMask: ['canal'] });
    sb.forEach((s, i) => { if (s.exists) bajas.add(claves[i]); });
  }
  return { conversaciones, bajas };
}

async function construirLista(cfg, deps, numero, config) {
  let filas;
  let telefonosDePrueba = cfg.telefonosDePrueba;
  if (cfg.soloPrueba) {
    // La prueba: UN teléfono; pasa por las exclusiones de Firestore que el servidor SIGUE aplicando (baja, marcas, otra línea) y
    // levanta las que el servidor levanta para una campaña `prueba: true` (24 h, sin conversación, ventana, teléfono de prueba).
    const hoy = diaDeLaPaz(deps.ahoraMs());
    filas = [...cfg.telefonoPrueba].map((telefono) => ({ telefono, fecha: hoy, etapa: '' }));
    telefonosDePrueba = new Set();
  } else filas = await deps.leerFilasDelMiniCrm();
  const telefonos = [...new Set(filas.map((f) => telefonoValido(String(f.telefono ?? '').trim())).filter(Boolean))];
  const { conversaciones, bajas } = await leerContexto(deps.db, cfg.tenant, telefonos);
  return armarLista({ filas, conversaciones, bajas, telefonosDePrueba, ahoraMs: deps.ahoraMs(), ventanaDias: config.ventanaDias, numero, excepcionPrueba: cfg.soloPrueba });
}

const ROTULOS = {
  filas: 'filas del miniCRM', telefonos: 'teléfonos distintos', filasRepetidas: 'filas repetidas (un solo envío)', invalido: 'excluidos: teléfono inválido',
  cerrada: 'excluidos: Ganado o Perdido', fechaIlegible: 'excluidos: fecha ilegible', prueba: 'excluidos: teléfono de prueba', baja: 'excluidos: con baja',
  bloqueada: 'excluidos: bloqueada', noContactar: 'excluidos: no contactar', riesgo: 'excluidos: con marca de riesgo', fueraDeVentana: 'excluidos: fuera de la ventana de días',
  sinConversacion: 'excluidos: sin conversación', otraLinea: 'excluidos: conversación de otra línea', reciente: 'excluidos: escribió en las últimas 24 h', destinatarios: 'DESTINATARIOS',
  sinPhoneNumberId: 'AVISO: destinatarios con conversación SIN línea (cuentan como de esta)',
};
function imprimirConteos(log, conteos) { for (const [k, r] of Object.entries(ROTULOS)) log(`  ${r.padEnd(44)} ${conteos[k]}`); }

/** Respuestas conciliadas desde `campanaRespuesta` de las conversaciones. */
export async function conciliarRespuestas(db, tenant, campanaId) {
  const snap = await db.collection(`tenants/${tenant}/conversaciones`).where('campanaRespuesta.campanaId', '==', campanaId).select('campanaRespuesta.respuesta').get();
  let si = 0; let no = 0;
  for (const d of snap.docs) { const r = d.get('campanaRespuesta.respuesta'); if (r === 'si') si += 1; else if (r === 'no') no += 1; }
  return { si, no };
}

// ===========================================================================
// SUBCOMANDOS
// ===========================================================================
async function contexto(cfg, deps, log, { conConfig }) {
  const lin = await resolverLinea(deps.db, cfg.tenant, cfg.linea);
  if (!lin.ok) { log(`\n  ✗ ${lin.motivo}. No se escribió nada.\n`); return { codigo: 2 }; }
  let config = null;
  if (conConfig) {
    config = await leerConfig(deps.db, cfg.tenant, deps);
    if (config === null) { log('\n  ✗ Falta `config/campanaSaliente` del comercio o es ilegible (campana-saliente-config.mjs): la campaña queda cerrada. No se escribió nada.\n'); return { codigo: 2 }; }
  }
  return { numero: lin.numero, ruta: lin.ruta, config };
}

async function simular(cfg, deps, log) {
  const c = await contexto(cfg, deps, log, { conConfig: true });
  if (c.codigo) return c.codigo;
  const { destinatarios, conteos } = await construirLista(cfg, deps, c.numero, c.config);
  const tandas = partirEnTandas(destinatarios.length, c.config.porTanda);
  log('\n  SIMULACRO (solo conteos; no escribe en Firestore)\n');
  imprimirConteos(log, conteos);
  log(`  ${'tandas'.padEnd(44)} ${tandas.length} (de hasta ${c.config.porTanda})`);
  log(`  ${'días que lleva (tope diario)'.padEnd(44)} ${Math.ceil(destinatarios.length / c.config.porDia)} (hasta ${c.config.porDia} por día)`);
  log('');
  return 0;
}

async function crear(cfg, deps, log) {
  const { db, Timestamp } = deps;
  const c = await contexto(cfg, deps, log, { conConfig: true });
  if (c.codigo) return c.codigo;
  const plantilla = plantillaDeLaRuta(c.ruta);
  if (plantilla === null) { log(`\n  ✗ ${motivoDePlantillaDeCampana(c.ruta)} (registrar-plantilla.mjs --uso campana). No se escribió nada.\n`); return 2; }
  const ref = refCampana(db, cfg.tenant, cfg.campana);
  if ((await ref.get()).exists) { log('\n  ✗ Ya existe una campaña con ese id: use otro. No se escribió nada.\n'); return 2; }
  if (cfg.soloPrueba) {
    // La excepción de la prueba la hace cumplir el servidor con esta misma lista: si el teléfono no está, la campaña saldría pausada.
    const lista = await leerListaDePrueba(db, cfg.tenant);
    const esta = [...cfg.telefonoPrueba].every((t) => lista.includes(t));
    if (!esta) {
      log('\n  ✗ El teléfono de prueba no está en `telefonosDePrueba` de config/campanaSaliente (o la lista falta o es ilegible): cárguela con campana-saliente-config.mjs --telefonos-de-prueba antes de la prueba. No se escribió nada.\n');
      return 2;
    }
  }
  const { destinatarios, conteos, excluidos } = await construirLista(cfg, deps, c.numero, c.config);
  log(`\n  ${cfg.aplicar ? 'CREAR' : 'SECO (solo lecturas)'}${cfg.soloPrueba ? ' · PRUEBA (un solo teléfono)' : ''}\n`);
  imprimirConteos(log, conteos);
  if (destinatarios.length === 0) { log('\n  ✗ No quedó ningún destinatario: no se crea la campaña.\n'); return 2; }
  if (cfg.soloPrueba && destinatarios.length !== 1) { log('\n  ✗ La prueba tiene que quedar con exactamente 1 destinatario. No se escribió nada.\n'); return 2; }
  if (!cfg.aplicar) { log('\n  Seco: no se escribió nada. Agregue --aplicar para crear la campaña.\n'); return 1; }
  deps.marcarEscritura?.('escribiendo');
  await ref.create({
    estado: 'creada', phoneNumberId: c.numero, plantilla, prueba: cfg.soloPrueba, creadaEn: Timestamp.fromMillis(deps.ahoraMs()), total: destinatarios.length, conteos,
    tanda: null, tandasHechas: [], materializados: 0, aceptados: 0, rechazados: 0, inciertos: 0,
  });
  for (const lote of partirEnLotes(destinatarios, TAMANO_DE_LOTE)) {
    const b = db.batch();
    for (const d of lote) b.create(ref.collection('destinatarios').doc(claveDeContacto(d.telefono)), { estado: 'pendiente', fechaBase: Timestamp.fromMillis(d.fechaMaxMs) });
    await b.commit();
  }
  deps.marcarEscritura?.('escrito');
  log(`\n  ✓ Campaña creada con ${destinatarios.length} destinatario(s). No sale nada hasta autorizar una tanda (autorizar-tanda).\n`);
  // La hoja va DESPUÉS de Firestore y nunca lo revierte: si falla, la campaña queda hecha y se avisa (salida 7).
  const entradas = [
    ...destinatarios.map((d) => ({ telefono: d.telefono, estado: 'pendiente' })),
    ...excluidos.map((x) => ({ telefono: x.telefono, estado: 'excluido', motivo: x.motivo })),
  ];
  return escribirEnLaHoja(cfg, deps, log, entradas);
}

/** Un código de error sin nada que identifique: solo letras, dígitos y guiones, hasta 40. */
const codigoSaneado = (e) => String(e?.code ?? e?.name ?? 'error').replace(/[^\w-]/g, '?').slice(0, 40);

/**
 * Escribe en la hoja del miniCRM (columnas O a R) lo que pasó con cada teléfono: `0` si se escribió o no correspondía escribir, `SALIDA_HOJA_SIN_ESCRIBIR`
 * si falló (la campaña no se toca). Solo con `--leer-minicrm` (el mapa y el flujo versionado ya validados) y con el bloque `crm.campanaSaliente`
 * del mapa (`deps.bloqueCampana` y `deps.escribirResultadosEnMiniCrm`); sin el bloque dice que no escribió la hoja. Nunca imprime un teléfono.
 */
async function escribirEnLaHoja(cfg, deps, log, entradas) {
  if (!cfg.leerMiniCrm) {
    if (cfg.sub === 'cerrar-tanda') log('  La hoja del miniCRM NO se actualizó (falta --leer-minicrm con --mapa-crm y --flujo-versionado).\n');
    return 0;
  }
  if (!deps.escribirResultadosEnMiniCrm || !deps.bloqueCampana) {
    log('  La hoja del miniCRM NO se actualizó: el mapa crm no trae el bloque `campanaSaliente` (columnas O a R y sus textos).\n');
    return 0;
  }
  try {
    const celdas = celdasDeCampana({ bloque: deps.bloqueCampana, campanaId: cfg.campana, entradas });
    const r = await deps.escribirResultadosEnMiniCrm({ celdas, campanaId: cfg.campana });
    log(`  ✓ Hoja del miniCRM actualizada: ${r.filasEscritas} fila(s) de ${r.telefonosConFila} teléfono(s); ${r.telefonosSinFila} sin fila en la hoja.\n`);
    return 0;
  } catch (e) {
    log(`\n  ✗ La hoja del miniCRM NO se actualizó (código ${codigoSaneado(e)}). La campaña SÍ quedó hecha en Firestore y NO se revirtió: no repita el subcomando; avise a la sesión del chat.\n`);
    return SALIDA_HOJA_SIN_ESCRIBIR;
  }
}

/** Las respuestas «Sí»/«No» por contacto (`wa_<tel>`): `Map<id, { valor, en }>`. */
export async function leerRespuestas(db, tenant, campanaId) {
  const snap = await db.collection(`tenants/${tenant}/conversaciones`).where('campanaRespuesta.campanaId', '==', campanaId).select('campanaRespuesta.respuesta', 'campanaRespuesta.en').get();
  const mapa = new Map();
  for (const d of snap.docs) {
    const r = d.get('campanaRespuesta.respuesta');
    if (r === 'si' || r === 'no') mapa.set(d.id, { valor: r, en: d.get('campanaRespuesta.en') });
  }
  return mapa;
}

/**
 * Las entradas de la hoja al cerrar una tanda: los enviados de ESTA tanda (con su respuesta si ya llegó; `rechazado` si Meta rechazó el mensaje) y todos los
 * omitidos por el servidor. Un mensaje `incierto` o sin resolver no se escribe (la hoja sigue diciendo «Pendiente de envío»): se cuenta en `sinResolver`.
 */
export async function entradasDeCierre(db, tenant, campanaId, tandaId) {
  const ref = refCampana(db, tenant, campanaId);
  const dest = await ref.collection('destinatarios').select('estado', 'tandaId', 'mensajeId', 'en').get();
  const respuestas = await leerRespuestas(db, tenant, campanaId);
  const enviados = dest.docs.filter((d) => d.get('estado') === 'enviado' && d.get('tandaId') === tandaId);
  const estadoDeEnvio = new Map();
  for (const lote of lotesDe(enviados)) {
    const snaps = await db.getAll(...lote.map((d) => db.doc(`tenants/${tenant}/conversaciones/${d.id}/mensajes/${d.get('mensajeId')}`)), { fieldMask: ['estadoEnvio'] });
    snaps.forEach((s, i) => estadoDeEnvio.set(lote[i].id, s.exists ? s.get('estadoEnvio') : null));
  }
  const entradas = [];
  let sinResolver = 0;
  for (const d of dest.docs) {
    const telefono = d.id.replace(/^wa_/, '');
    const estado = d.get('estado');
    if (estado === 'omitido') { entradas.push({ telefono, estado: 'omitido' }); continue; }
    if (estado !== 'enviado' || d.get('tandaId') !== tandaId) continue;
    const envio = estadoDeEnvio.get(d.id);
    if (envio === 'rechazado') entradas.push({ telefono, estado: 'rechazado' });
    else if (envio === 'aceptado') entradas.push({ telefono, estado: 'enviado', enviadoEn: milisegundosDe(d.get('en')), respuesta: respuestas.get(d.id) });
    else sinResolver += 1;
  }
  return { entradas, sinResolver };
}

const yaHecha = (hechas, id) => Array.isArray(hechas) && hechas.some((t) => t === id || t?.id === id);
const enVuelo = (camp) => (camp.get('materializados') ?? 0) - (camp.get('aceptados') ?? 0) - (camp.get('rechazados') ?? 0) - (camp.get('inciertos') ?? 0);

/** Lo que se comprueba antes de autorizar una tanda: `{ codigo, motivo }` si no se puede, `null` si sí. Puro sobre los datos leídos. */
export function motivoDeRechazoDeTanda({ camp, numero, ruta, cfg, config, pendientes, destinatariosTotal }) {
  if (!camp.exists) return { codigo: 2, motivo: 'la campaña no existe' };
  if (camp.get('phoneNumberId') !== numero) return { codigo: 2, motivo: 'la campaña es de otra línea' };
  const estado = camp.get('estado');
  // LA PAUSA POR «NO» ES DEL SERVIDOR (28/11/2026): el script no calcula el porcentaje, lee el estado que dejó el servidor.
  if (estado === 'pausada' && camp.get('motivoPausa') === 'no') return { codigo: 4, motivo: 'la campaña está pausada por «No» (la proporción superó el límite, decidido por el servidor): no se autoriza una tanda (revise el mensaje con Andres y use reanudar)' };
  if (estado !== 'creada' && estado !== 'enCurso') return { codigo: 2, motivo: `la campaña está ${estado}: no se autoriza una tanda` };
  if (camp.get('tanda') !== null && camp.get('tanda') !== undefined) return { codigo: 2, motivo: 'la tanda anterior no se cerró (cerrar-tanda)' };
  if (yaHecha(camp.get('tandasHechas'), cfg.tanda)) return { codigo: 2, motivo: 'esa tanda ya se hizo: use otro id' };
  if (cfg.cupo > config.porTanda) return { codigo: 2, motivo: 'el cupo supera porTanda de la configuración' };
  if (plantillaDeLaRuta(ruta) === null) return { codigo: 2, motivo: motivoDePlantillaDeCampana(ruta) };
  const otra = ruta.get('campanaSalienteEnCurso');
  if (otra !== undefined && otra !== null && otra !== cfg.campana) return { codigo: 2, motivo: 'otra campaña está en curso en este número' };
  if (destinatariosTotal !== camp.get('total')) return { codigo: 2, motivo: 'la campaña está incompleta (faltan destinatarios): no se autoriza' };
  if (pendientes === 0) return { codigo: 2, motivo: 'no quedan destinatarios pendientes' };
  return null;
}

async function autorizarTanda(cfg, deps, log) {
  const { db, Timestamp } = deps;
  const c = await contexto(cfg, deps, log, { conConfig: true });
  if (c.codigo) return c.codigo;
  const ref = refCampana(db, cfg.tenant, cfg.campana);
  const leer = async () => {
    const camp = await ref.get();
    const ruta = await db.doc(`rutasWhatsApp/${c.numero}`).get();
    if (!camp.exists) return { camp, ruta, pendientes: 0, destinatariosTotal: 0 };
    const pend = await ref.collection('destinatarios').where('estado', '==', 'pendiente').limit(1).get();
    const total = await ref.collection('destinatarios').count().get();
    return { camp, ruta, pendientes: pend.size, destinatariosTotal: total.data().count };
  };
  const previo = await leer();
  const rechazo = motivoDeRechazoDeTanda({ ...previo, numero: c.numero, cfg, config: c.config });
  log(`\n  ${cfg.aplicar ? 'AUTORIZAR TANDA' : 'SECO (solo lecturas)'} · cupo ${cfg.cupo} de ${c.config.porTanda} · calidad ${cfg.calidad}`);
  if (rechazo) { log(`\n  ✗ ${rechazo.motivo}. No se escribió nada.\n`); return rechazo.codigo; }
  if (!cfg.aplicar) { log('\n  Seco: no se escribió nada. Agregue --aplicar para autorizar esta tanda.\n'); return 1; }
  deps.marcarEscritura?.('escribiendo');
  const hecho = await db.runTransaction(async (tx) => {
    // Precondición: nada cambió desde la lectura (la campaña y la ruta se vuelven a leer dentro de la transacción).
    const camp = await tx.get(ref);
    const refRuta = db.doc(`rutasWhatsApp/${c.numero}`);
    const ruta = await tx.get(refRuta);
    const r = motivoDeRechazoDeTanda({ camp, numero: c.numero, ruta, cfg, config: c.config, pendientes: previo.pendientes, destinatariosTotal: previo.destinatariosTotal });
    if (r) return r;
    tx.update(ref, { estado: 'enCurso', tanda: {
      id: cfg.tanda, cupo: cfg.cupo, usados: 0, calidad: cfg.calidad, autorizadaEn: Timestamp.fromMillis(deps.ahoraMs()),
      // Quién/cuándo informó la categoría: la bandera que se pasó y la fecha (el script no conoce ningún identificador del operador).
      categoriaConfirmada: cfg.categoriaConfirmada, categoriaConfirmadaEn: Timestamp.fromMillis(deps.ahoraMs()),
    } });
    tx.update(refRuta, { campanaSalienteEnCurso: cfg.campana });
    return null;
  });
  if (hecho) { log(`\n  ✗ ${hecho.motivo}. No se escribió nada.\n`); return hecho.codigo; }
  deps.marcarEscritura?.('escrito');
  log('\n  ✓ Tanda autorizada. El servidor la materializa de a pocos mensajes por reclamo; siga con `estado` y cierre con cerrar-tanda.');
  log('  Tras una reanudación pueden salir hasta `porReclamo` mensajes antes de que el servidor evalúe de nuevo la pausa por errores.\n');
  return 0;
}

async function cerrarTanda(cfg, deps, log) {
  const { db, FieldValue, Timestamp } = deps;
  const lin = await resolverLinea(db, cfg.tenant, cfg.linea);
  if (!lin.ok) { log(`\n  ✗ ${lin.motivo}. No se escribió nada.\n`); return 2; }
  const ref = refCampana(db, cfg.tenant, cfg.campana);
  const refRuta = db.doc(`rutasWhatsApp/${lin.numero}`);
  const camp = await ref.get();
  const malo = (m) => { log(`\n  ✗ ${m}. No se escribió nada.\n`); return 2; };
  if (!camp.exists) return malo('la campaña no existe');
  if (camp.get('phoneNumberId') !== lin.numero) return malo('la campaña es de otra línea');
  const tanda = camp.get('tanda');
  if (!tanda || tanda.id !== cfg.tanda) return malo('esa no es la tanda abierta de la campaña');
  if (enVuelo(camp) > 0) return malo('todavía hay mensajes en vuelo: espere a que el servidor los confirme');
  const pend = await ref.collection('destinatarios').where('estado', '==', 'pendiente').limit(1).get();
  log(`\n  ${cfg.aplicar ? 'CERRAR TANDA' : 'SECO (solo lecturas)'} · ${tanda.usados} de ${tanda.cupo} usados · ${pend.empty ? 'no quedan pendientes: la campaña terminaría' : 'quedan pendientes'}`);
  if (!cfg.aplicar) { log('\n  Seco: no se escribió nada. Agregue --aplicar para cerrar la tanda.\n'); return 1; }
  deps.marcarEscritura?.('escribiendo');
  const r = await db.runTransaction(async (tx) => {
    const c2 = await tx.get(ref);
    const ruta = await tx.get(refRuta);
    const t = c2.get('tanda');
    if (!t || t.id !== cfg.tanda || enVuelo(c2) > 0) return false;
    tx.update(ref, {
      tanda: null, tandasHechas: [...(c2.get('tandasHechas') ?? []), { ...t, cerradaEn: Timestamp.fromMillis(deps.ahoraMs()) }],
      ...(pend.empty ? { estado: 'terminada' } : {}),
    });
    if (ruta.get('campanaSalienteEnCurso') === cfg.campana) tx.update(refRuta, { campanaSalienteEnCurso: FieldValue.delete() });
    return true;
  });
  if (!r) return malo('la campaña cambió durante el cierre');
  deps.marcarEscritura?.('escrito');
  log(pend.empty ? '\n  ✓ Tanda cerrada y campaña TERMINADA.\n' : '\n  ✓ Tanda cerrada. Para la siguiente: calidad de WAM y autorizar-tanda.\n');
  if (!cfg.leerMiniCrm) return escribirEnLaHoja(cfg, deps, log, []);
  // La hoja va DESPUÉS de cerrar en Firestore y nunca lo revierte (ni las lecturas que la arman).
  try {
    const { entradas, sinResolver } = await entradasDeCierre(db, cfg.tenant, cfg.campana, cfg.tanda);
    if (sinResolver > 0) log(`  ${sinResolver} mensaje(s) sin resolver (inciertos): la hoja no los toca y sigue diciendo «Pendiente de envío».`);
    return await escribirEnLaHoja(cfg, deps, log, entradas);
  } catch (e) {
    log(`\n  ✗ La hoja del miniCRM NO se actualizó (código ${codigoSaneado(e)}). La tanda SÍ quedó cerrada y NO se revirtió.\n`);
    return SALIDA_HOJA_SIN_ESCRIBIR;
  }
}

async function pausar(cfg, deps, log) {
  const { db, FieldValue } = deps;
  const lin = await resolverLinea(db, cfg.tenant, cfg.linea);
  if (!lin.ok) { log(`\n  ✗ ${lin.motivo}. No se escribió nada.\n`); return 2; }
  const ref = refCampana(db, cfg.tenant, cfg.campana);
  const refRuta = db.doc(`rutasWhatsApp/${lin.numero}`);
  const camp = await ref.get();
  if (!camp.exists) { log('\n  ✗ La campaña no existe. No se escribió nada.\n'); return 2; }
  if (camp.get('phoneNumberId') !== lin.numero) { log('\n  ✗ La campaña es de otra línea. No se escribió nada.\n'); return 2; }
  const estado = camp.get('estado');
  if (estado === 'terminada') { log('\n  ✗ La campaña ya terminó. No se escribió nada.\n'); return 2; }
  const punteroAqui = (await refRuta.get()).get('campanaSalienteEnCurso') === cfg.campana;
  if (estado === 'pausada' && !punteroAqui) { log('\n  ✓ La campaña ya está pausada: nada que hacer.\n'); return 0; }
  if (!cfg.aplicar) { log(`\n  SECO: la campaña está ${estado}. Agregue --aplicar para pausarla.\n`); return 1; }
  deps.marcarEscritura?.('escribiendo');
  await db.runTransaction(async (tx) => {
    const c2 = await tx.get(ref);
    const ruta = await tx.get(refRuta);
    if (c2.get('estado') !== 'pausada') tx.update(ref, { estado: 'pausada', motivoPausa: 'manual' });
    if (ruta.get('campanaSalienteEnCurso') === cfg.campana) tx.update(refRuta, { campanaSalienteEnCurso: FieldValue.delete() });
  });
  deps.marcarEscritura?.('escrito');
  log('\n  ✓ Campaña pausada y puntero quitado. Lo que ya estaba en vuelo termina de confirmarse; no se materializa nada más.\n');
  return 0;
}

const reanudacionesDe = (camp) => { const r = camp.get('reanudaciones'); return Array.isArray(r) ? r.length : 0; };
/**
 * Tope absoluto de reanudaciones de una campaña tras una pausa por `errores` (el plan/configuración no trae un campo equivalente: es una
 * constante del script, declarada solo aquí y documentada en `campanas.md`).
 */
export const MAXIMO_REANUDACIONES_POR_ERRORES = 3;
const reanudacionesPorErrores = (camp) => {
  const r = camp.get('reanudaciones');
  return Array.isArray(r) ? r.filter((x) => x && x.motivoPausa === 'errores').length : 0;
};
/** ¿Hubo al menos un envío aceptado después de la última reanudación (`baseDePausa.aceptados`)? Base ilegible: no. */
function huboAceptadoDesdeLaBase(camp) {
  const b = camp.get('baseDePausa');
  const a = camp.get('aceptados');
  const cont = (v) => Number.isInteger(v) && v >= 0;
  if (typeof b !== 'object' || b === null || Array.isArray(b) || !cont(b.aceptados) || !cont(a)) return false;
  return a > b.aceptados;
}

/** Lo que se comprueba antes de reanudar: `{ codigo, motivo }` si no se puede, `null` si sí. Puro sobre los datos leídos. */
export function motivoDeRechazoDeReanudar({ camp, numero }) {
  if (!camp.exists) return { codigo: 2, motivo: 'la campaña no existe' };
  if (camp.get('phoneNumberId') !== numero) return { codigo: 2, motivo: 'la campaña es de otra línea' };
  const estado = camp.get('estado');
  if (estado === 'terminada' || estado === 'cancelada') return { codigo: 2, motivo: `la campaña está ${estado}: no se reanuda` };
  if (estado !== 'pausada') return { codigo: 2, motivo: `la campaña no está pausada (está ${estado})` };
  // Cada reanudación vuelve a dar el margen mínimo antes de la pausa por errores: desde la SEGUNDA, una pausa por errores solo se reanuda si
  // entre las dos hubo un envío aceptado (más aceptados que en la `baseDePausa` de la reanudación anterior). Una base ilegible = no hubo.
  if (camp.get('motivoPausa') === 'errores' && reanudacionesDe(camp) >= 1 && !huboAceptadoDesdeLaBase(camp)) {
    return { codigo: 2, motivo: 'la campaña se pausó por errores otra vez y desde la reanudación anterior no hubo ningún envío aceptado: no se reanuda de nuevo (cree otra campaña o investigue la causa de los errores)' };
  }
  // TOPE ABSOLUTO: aunque entre medias haya aceptados, una campaña no se reanuda por `errores` más de MAXIMO_REANUDACIONES_POR_ERRORES veces.
  if (camp.get('motivoPausa') === 'errores' && reanudacionesPorErrores(camp) >= MAXIMO_REANUDACIONES_POR_ERRORES) {
    return { codigo: 2, motivo: `la campaña ya se reanudó ${MAXIMO_REANUDACIONES_POR_ERRORES} veces tras una pausa por errores: no se reanuda de nuevo (cree otra campaña o investigue la causa de los errores)` };
  }
  // Una tanda abierta con mensajes sin resolver no se deja «abierta y sin puntero»: primero se espera a que el servidor los confirme.
  if (camp.get('tanda') != null && enVuelo(camp) > 0) {
    return { codigo: 2, motivo: 'la tanda abierta todavía tiene mensajes en vuelo: espere a que el servidor los confirme antes de reanudar' };
  }
  return null;
}

async function reanudar(cfg, deps, log) {
  const { db, FieldValue, Timestamp } = deps;
  const lin = await resolverLinea(db, cfg.tenant, cfg.linea);
  if (!lin.ok) { log(`\n  ✗ ${lin.motivo}. No se escribió nada.\n`); return 2; }
  const ref = refCampana(db, cfg.tenant, cfg.campana);
  const refRuta = db.doc(`rutasWhatsApp/${lin.numero}`);
  const camp = await ref.get();
  const rechazo = motivoDeRechazoDeReanudar({ camp, numero: lin.numero });
  if (rechazo) { log(`\n  ✗ ${rechazo.motivo}. No se escribió nada.\n`); return rechazo.codigo; }
  const n = (k) => camp.get(k) ?? 0;
  const tanda = camp.get('tanda');
  log(`\n  ${cfg.aplicar ? 'REANUDAR' : 'SECO (solo lecturas)'} · pausada por: ${camp.get('motivoPausa') ?? 'motivo no registrado'}${camp.get('prueba') ? ' · PRUEBA' : ''}`);
  log(`  materializados ${n('materializados')} · aceptados ${n('aceptados')} · rechazados ${n('rechazados')} · inciertos ${n('inciertos')} · en vuelo ${enVuelo(camp)} de ${n('total')} destinatarios`);
  log(`  reanudaciones previas: ${reanudacionesDe(camp)}`);
  log(`  tanda abierta: ${tanda ? `${tanda.usados} de ${tanda.cupo} (al reanudar se CIERRA, si no tiene mensajes en vuelo; después autorizar-tanda pide una nueva)` : 'ninguna'} · tandas hechas ${(camp.get('tandasHechas') ?? []).length}`);
  if (!cfg.aplicar) { log('\n  Seco: no se escribió nada. Agregue --aplicar para reanudar (no autoriza ninguna tanda).\n'); return 1; }
  deps.marcarEscritura?.('escribiendo');
  const r = await db.runTransaction(async (tx) => {
    const c2 = await tx.get(ref);
    const ruta = await tx.get(refRuta);
    const otra = motivoDeRechazoDeReanudar({ camp: c2, numero: lin.numero });
    if (otra) return otra;
    const arrancada = (c2.get('materializados') ?? 0) > 0 || c2.get('tanda') != null || (c2.get('tandasHechas') ?? []).length > 0;
    // La tanda abierta (sin mensajes en vuelo, ya comprobado) se CIERRA al reanudar: la reanudación nunca deja una tanda abierta sin puntero,
    // y la siguiente autorización pide una tanda nueva (`autorizar-tanda`).
    const tandaAbierta = c2.get('tanda');
    const cierre = tandaAbierta != null
      ? { tanda: null, tandasHechas: [...(c2.get('tandasHechas') ?? []), { ...tandaAbierta, cerradaEn: Timestamp.fromMillis(deps.ahoraMs()) }] }
      : {};
    tx.update(ref, {
      ...cierre,
      estado: arrancada ? 'enCurso' : 'creada', motivoPausa: FieldValue.delete(),
      // `reanudaciones` registra cuándo y por qué motivo, NO quién: este script no conoce ningún identificador del operador (declarado, PR-C ronda 4).
      reanudaciones: [...(c2.get('reanudaciones') ?? []), { en: Timestamp.fromMillis(deps.ahoraMs()), motivoPausa: c2.get('motivoPausa') ?? null }],
      // Las pausas (errores y «No») se evalúan en el servidor solo desde esta reanudación: se guarda la base de sus contadores (`no` es el del servidor).
      baseDePausa: { aceptados: c2.get('aceptados') ?? 0, rechazados: c2.get('rechazados') ?? 0, inciertos: c2.get('inciertos') ?? 0, no: c2.get('no') ?? 0 },
    });
    // Sin puntero el servidor no materializa nada: reanudar nunca autoriza. Una pausa por errores lo deja puesto (solo cambia el estado), por eso se quita aquí.
    if (ruta.get('campanaSalienteEnCurso') === cfg.campana) tx.update(refRuta, { campanaSalienteEnCurso: FieldValue.delete() });
    return null;
  });
  if (r) { log(`\n  ✗ ${r.motivo}. No se escribió nada.\n`); return r.codigo; }
  deps.marcarEscritura?.('escrito');
  log('\n  ✓ Campaña reanudada (sin pausa, sin puntero, con auditoría y con la base de las pausas). NO se autorizó ninguna tanda: la siguiente pide cerrar-tanda (si había una abierta) y autorizar-tanda.');
  log('  Ojo: tras autorizar-tanda pueden salir hasta `porReclamo` mensajes antes de que el servidor evalúe de nuevo la pausa por errores.\n');
  return 0;
}

async function estado(cfg, deps, log) {
  const { db } = deps;
  const lin = await resolverLinea(db, cfg.tenant, cfg.linea);
  if (!lin.ok) { log(`\n  ✗ ${lin.motivo}.\n`); return 2; }
  const ref = refCampana(db, cfg.tenant, cfg.campana);
  const camp = await ref.get();
  if (!camp.exists) { log('\n  ✗ La campaña no existe.\n'); return 2; }
  if (camp.get('phoneNumberId') !== lin.numero) { log('\n  ✗ La campaña es de otra línea.\n'); return 2; }
  const dest = await ref.collection('destinatarios').select('estado').get();
  const porEstado = {};
  for (const d of dest.docs) { const e = d.get('estado'); porEstado[e] = (porEstado[e] ?? 0) + 1; }
  const resp = await conciliarRespuestas(db, cfg.tenant, cfg.campana);
  const periodo = new Date(deps.ahoraMs()).toISOString().slice(0, 7);
  const metricas = await db.doc(`tenants/${cfg.tenant}/metricas/${periodo}`).get();
  const n = (k) => camp.get(k) ?? 0;
  const tanda = camp.get('tanda');
  log(`\n  ESTADO · ${camp.get('estado')}${camp.get('motivoPausa') ? ` (${camp.get('motivoPausa')})` : ''}${camp.get('prueba') ? ' · PRUEBA' : ''}`);
  log(`  destinatarios: total ${n('total')} · ${JSON.stringify(porEstado)}`);
  log(`  materializados ${n('materializados')} · aceptados ${n('aceptados')} · rechazados ${n('rechazados')} · inciertos ${n('inciertos')} · en vuelo ${enVuelo(camp)}`);
  log(`  tanda abierta: ${tanda ? `${tanda.usados} de ${tanda.cupo}` : 'ninguna'} · tandas hechas ${(camp.get('tandasHechas') ?? []).length}`);
  log(`  respuestas conciliadas: ${resp.si} «Sí» · ${resp.no} «No»`);
  log(`  plantillasCampana del mes (${periodo}, UTC): ${metricas.get('plantillasCampana') ?? 0}`);
  const categoria = camp.get('plantilla.categoria');
  const entregas = n('aceptados') + n('inciertos');
  if (categoria === 'UTILITY') log(`  categoría UTILITY · costo estimado: ${entregas} × ${PLANTILLA_UTILIDAD_USD} USD = ${(entregas * PLANTILLA_UTILIDAD_USD).toFixed(4)} USD`);
  else log(`  categoría ${categoria === 'MARKETING' ? categoria : 'ausente o desconocida'}: NO procede (la campaña solo sale con una plantilla UTILITY); no se estima costo.`);
  log('');
  return 0;
}

/**
 * Corre el subcomando ya validado. `deps`: { db, Timestamp, FieldValue, log, ahoraMs, leerFilasDelMiniCrm, leerConfigCampana, marcarEscritura }.
 */
export async function ejecutar(cfg, deps) {
  const log = deps.log ?? ((t) => console.log(t));
  const d = { ahoraMs: () => Date.now(), ...deps };
  switch (cfg.sub) {
    case 'simular': return simular(cfg, d, log);
    case 'crear': return crear(cfg, d, log);
    case 'autorizar-tanda': return autorizarTanda(cfg, d, log);
    case 'cerrar-tanda': return cerrarTanda(cfg, d, log);
    case 'pausar': return pausar(cfg, d, log);
    case 'reanudar': return reanudar(cfg, d, log);
    case 'estado': return estado(cfg, d, log);
    default: return 2;
  }
}

// ===========================================================================
// PUNTO DE ENTRADA
// ===========================================================================
const corrida = { estado: 'antes' };

/**
 * Ctrl-C (SIGINT) y SIGTERM: ESPERA a que el lector borre el flujo temporal de n8n y recién entonces sale con 130. Si saliera antes,
 * quedaría vivo un flujo temporal que lee la hoja cada minuto y guarda sus datos en una ejecución. `proceso` y `lector` se inyectan en las pruebas.
 */
export function instalarInterrupcion(proceso, estadoCorrida, lector, escribir = (t) => console.error(t)) {
  let atendida = false;
  const alSenal = () => {
    // Una segunda señal durante la limpieza se ignora y se avisa: con `once` el proceso moría con el flujo temporal vivo.
    if (atendida) { escribir('Limpiando, espere (la señal repetida se ignora).'); return; }
    atendida = true;
    escribir(mensajeDeInterrupcion(estadoCorrida.estado));
    Promise.resolve().then(() => lector?.limpiar?.()).catch(() => {}).finally(() => proceso.exit(130));
  };
  proceso.on('SIGINT', alSenal);
  proceso.on('SIGTERM', alSenal);
}

function leerJsonBajo(ruta, base) {
  const real = realpathSync(ruta);
  if (!real.startsWith(`${realpathSync(base)}${sep}`)) throw Object.assign(new Error('ruta fuera de su carpeta'), { code: 'ruta-fuera' });
  return JSON.parse(readFileSync(real, 'utf8'));
}

async function principal() {
  const analisis = analizarArgumentos(process.argv.slice(2));
  if (!analisis.ok) {
    console.error(`\n  ✗ ${analisis.problemas.join('\n  ✗ ')}\n\n${USO}\n`);
    process.exit(analisis.codigo ?? 2);
  }
  const { cfg } = analisis;
  const { initializeApp } = await import('firebase-admin/app');
  const { getFirestore, Timestamp, FieldValue } = await import('firebase-admin/firestore');
  // La validación de la configuración es la del servidor, compilada (como en migrar-prepago.mjs): si falta, se pide compilar.
  let leerConfigCampana;
  try {
    ({ leerConfigCampana } = await import('../../../functions/lib/core/conversacion/salidaCampana.js'));
  } catch (e) {
    const falta = !existsSync(new URL('../../../functions/lib/core/conversacion/salidaCampana.js', import.meta.url));
    console.error(falta ? '\n  ✗ No se encuentra functions/lib/core/conversacion/salidaCampana.js. Compile primero: pnpm functions:build\n' : `\n  ✗ No se pudo cargar salidaCampana.js: ${e?.code ?? e?.name ?? 'error'}\n`);
    process.exit(2);
  }
  Object.assign(process.env, entornoDeCredenciales(cfg));
  initializeApp({ projectId: cfg.proyecto });
  const db = getFirestore();
  let leerFilasDelMiniCrm;
  let escribirResultadosEnMiniCrm;
  let bloqueCampana;
  if (cfg.mapaCrm !== null) {
    if (!process.env.ENV_FILE) { console.error('\n  ✗ falta ENV_FILE en el entorno (el .env de n8n)\n'); process.exit(2); }
    const crm = leerJsonBajo(cfg.mapaCrm, DATOS).crm;
    const nombreFlujo = leerJsonBajo(cfg.flujoVersionado, FLUJOS_CLIENTES).name;
    // El n8n del ENV_FILE tiene que ser del mismo entorno que --proyecto: si no, salida 6 sin tocar n8n ni Firestore.
    const mismo = comprobarEntornoDeN8n(cfg.entorno, leerEnv(process.env.ENV_FILE));
    if (!mismo.ok) { console.error(`\n  ✗ ${mismo.motivo}\n`); process.exit(SALIDA_ENTORNO_CRUZADO); }
    const aviso = (t) => console.error(`\n  ⚠ ${t}\n`);
    if (cfg.sub !== 'cerrar-tanda') leerFilasDelMiniCrm = crearLectorDeMiniCrmN8n({ envFile: process.env.ENV_FILE, nombreFlujo, crm, entorno: cfg.entorno }, { aviso });
    // El escritor solo con --aplicar y con el bloque `campanaSaliente` en el mapa (lo agrega el chat); sin el bloque no se escribe la hoja y se dice.
    if (cfg.aplicar && ['crear', 'cerrar-tanda'].includes(cfg.sub) && crm?.campanaSaliente !== undefined) {
      bloqueCampana = validarBloqueCampana(crm.campanaSaliente);
      escribirResultadosEnMiniCrm = crearEscritorDeMiniCrmN8n({ envFile: process.env.ENV_FILE, nombreFlujo, crm, entorno: cfg.entorno }, { aviso });
    }
  }
  // Una sola limpieza para Ctrl-C: la del lector y la del escritor (el que esté corriendo).
  instalarInterrupcion(process, corrida, { limpiar: () => Promise.all([leerFilasDelMiniCrm, escribirResultadosEnMiniCrm].map((x) => x?.limpiar?.())) });
  const codigo = await ejecutar(cfg, { db, Timestamp, FieldValue, leerFilasDelMiniCrm, escribirResultadosEnMiniCrm, bloqueCampana, leerConfigCampana, marcarEscritura: (v) => { corrida.estado = v; } });
  await db.terminate().catch(() => {});
  process.exit([leerFilasDelMiniCrm, escribirResultadosEnMiniCrm].some((x) => x?.estado?.limpiezaFallida) ? 3 : codigo);
}

function seEjecutaDirecto() {
  try { return Boolean(process.argv[1]) && fileURLToPath(import.meta.url) === realpathSync(process.argv[1]); } catch { return false; }
}
if (seEjecutaDirecto()) {
  try { await principal(); } catch (e) {
    console.error(`\n  ✗ error de ejecución: ${e?.code ?? e?.name ?? 'desconocido'}\n`);
    if (corrida.estado !== 'antes') console.error(mensajeDeInterrupcion(corrida.estado, 'Falló con un error'));
    process.exit(e?.code === 'entorno-cruzado' ? SALIDA_ENTORNO_CRUZADO : 3);
  }
}
