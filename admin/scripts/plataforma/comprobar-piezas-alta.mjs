/**
 * COMPROBAR LAS PIEZAS DEL ALTA DE UN COMERCIO — SOLO LECTURA.
 *
 * POR QUÉ EXISTE. Varias altas se dieron por terminadas sin miniCRM, catálogo o botones (informe de los 203 reclamos,
 * 14/12/2026, mejora 1). La lista de piezas vive en `docs/alta-cliente/piezas-del-alta.json`; este script las comprueba
 * y sale con código distinto de 0 si falta alguna. EL ALTA NO SE DA POR TERMINADA SI ESTE SCRIPT FALLA.
 *
 *   node scripts/plataforma/comprobar-piezas-alta.mjs --entorno staging|produccion --tenant <id> [--env <.env del flujo>]
 *   node scripts/plataforma/comprobar-piezas-alta.mjs --proyecto <id> --tenant <id> [--env <.env del flujo>]
 *   node scripts/plataforma/comprobar-piezas-alta.mjs --simulado <hechos.json> --tenant <id>      (sin red ni Firebase)
 *
 * QUÉ LEE (nada se escribe: el archivo no importa ni llama a set, update, delete, create ni batch).
 *   · Firestore: la ficha del comercio (módulos y banderas, con máscara de campos), `config/crm.activo`, `enlaces/minicrm`
 *     (solo si el enlace es válido), `config/negocio` (si hay un par dirección + mapa https, del core o de venta digital), `config/venta` y
 *     `config/agendamiento` (si hay QR registrado), y dos conteos (productos y administradores). Los VALORES nunca se imprimen.
 *   · n8n (solo con `--env`): UN GET del flujo vivo con `leerFlujoVivo` (el mismo de `leer-config-base-vivo.mjs`); de él solo
 *     se usan los NOMBRES de los nodos, y antes se comprueba que el flujo es de ese `--tenant` (si no, sale con 2). Sin `--env`, las piezas que dependen del flujo quedan «sin comprobar».
 *
 * SALIDA. 0: ninguna pieza falta y ninguna quedó sin comprobar. 1: falta alguna pieza. 2: uso o salvaguarda (nada leído).
 * 3: error de lectura, o piezas sin comprobar y ninguna falta (lo no comprobado no es verde).
 *
 * SALVAGUARDA DE PROYECTO: la misma lista blanca que los demás scripts de plataforma (`GCP_PROJECT_ID_STAGING` y
 * `GCP_PROJECT_ID_PROD`); el id de un proyecto real nunca se imprime. NovuChat, los demos y el ensayo se rechazan.
 *
 * COSTO. Unas 8 lecturas de documentos y 2 conteos por comercio; un GET a n8n con `--env`. 0 escrituras. 0 mensajes por conversación.
 */
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { comprobarProyecto } from './aplicar-consola-oculta.mjs';
import { esEnlaceDeHoja } from '../../functions/src/central/enlace-minicrm.ts';
import { IDS_MODULOS } from '../../functions/src/registro.ts';
import { validarPiezas, evaluarComercio, codigoDeSalida, formatear, flujoEsDelTenant } from './comprobar-piezas-alta-logica.mjs';

const ID_TENANT = /^[a-z0-9][a-z0-9-]{2,59}$/;
const RESERVADO = /^(novuchat.*|ensayo|demo(-.*)?)$/;
const CON_VALOR = ['proyecto', 'entorno', 'tenant', 'env', 'simulado', 'piezas'];
const RUTA_PIEZAS = fileURLToPath(new URL('../../../docs/alta-cliente/piezas-del-alta.json', import.meta.url));

export const USO = '  node scripts/plataforma/comprobar-piezas-alta.mjs --entorno staging|produccion --tenant <id> [--env <.env del flujo>]\n'
  + '  node scripts/plataforma/comprobar-piezas-alta.mjs --simulado <hechos.json> --tenant <id>';

export function analizarArgumentos(argv, env = process.env) {
  const problemas = [];
  const v = { __proto__: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (typeof a !== 'string' || !a.startsWith('--')) { problemas.push('argumento suelto (sin su opción)'); continue; }
    const n = a.slice(2);
    if (!CON_VALOR.includes(n)) { problemas.push(`opción desconocida: ${a.split('=')[0].slice(0, 40)}`); continue; }
    if (n in v) problemas.push(`opción repetida: --${n}`);
    const valor = argv[i + 1];
    if (valor === undefined || valor.startsWith('--')) { problemas.push(`--${n} sin valor`); continue; }
    v[n] = valor; i += 1;
  }
  const { tenant } = v;
  if (tenant === undefined) problemas.push('falta --tenant');
  else if (!ID_TENANT.test(tenant)) problemas.push('--tenant inválido (minúsculas, dígitos y guiones, de 3 a 60)');
  else if (RESERVADO.test(tenant) && v.simulado === undefined) problemas.push('--tenant: NovuChat, los demos y el ensayo no se leen con este script');
  if (v.simulado !== undefined) {
    if (v.proyecto !== undefined || v.entorno !== undefined || v.env !== undefined) problemas.push('--simulado no se combina con --proyecto, --entorno ni --env');
    return problemas.length ? { ok: false, problemas } : { ok: true, cfg: { tenant, simulado: v.simulado, piezas: v.piezas ?? RUTA_PIEZAS } };
  }
  let { proyecto } = v;
  if (v.entorno !== undefined) {
    const VARIABLE = { staging: 'GCP_PROJECT_ID_STAGING', produccion: 'GCP_PROJECT_ID_PROD' }[v.entorno];
    if (proyecto !== undefined) problemas.push('--entorno no se combina con --proyecto');
    else if (VARIABLE === undefined) problemas.push('--entorno admite solo staging o produccion');
    else {
      const id = typeof env[VARIABLE] === 'string' ? env[VARIABLE].trim() : '';
      if (id === '') problemas.push(`--entorno ${v.entorno}: falta ${VARIABLE} en el entorno`); else proyecto = id;
    }
  }
  if (proyecto === undefined && v.entorno === undefined) problemas.push('falta --proyecto, --entorno o --simulado');
  const proy = proyecto === undefined ? { ok: false } : comprobarProyecto(proyecto, env);
  if (proyecto !== undefined && !proy.ok) problemas.push(proy.motivo);
  if (problemas.length) return { ok: false, problemas };
  return { ok: true, cfg: { tenant, proyecto, entorno: proy.entorno, envFlujo: v.env ?? null, piezas: v.piezas ?? RUTA_PIEZAS } };
}

const intentar = async (f) => { try { return await f(); } catch { return undefined; } };

/**
 * Lee los hechos de un comercio. SOLO `getAll` con máscara, `count()` y, con `--env`, un GET del flujo.
 * Lo que no se puede leer queda `undefined` (= sin comprobar); nunca se inventa un valor.
 */
export async function leerHechos(db, tenant, { leerFlujo = null } = {}) {
  const t = db.doc(`tenants/${tenant}`);
  const doc = (ruta, campos) => intentar(async () => (await db.getAll(db.doc(ruta), { fieldMask: campos }))[0]);
  const [ficha, crm, enlace, negocio, venta, agenda, pedidos] = await Promise.all([
    doc(`tenants/${tenant}`, ['modulos', 'guardarMedios', 'personaPuedeEscribir', 'personaPuedeEnviarMedios', 'consolaConversaciones']),
    doc(`tenants/${tenant}/config/crm`, ['activo']),
    doc(`tenants/${tenant}/enlaces/minicrm`, ['enlaceHoja']),
    doc(`tenants/${tenant}/config/negocio`, ['direccion', 'direccionMaps', 'ubicacionTienda', 'mapaTienda']),
    doc(`tenants/${tenant}/config/venta`, ['mediaIdQr']),
    doc(`tenants/${tenant}/config/agendamiento`, ['mediaIdQr']),
    doc(`tenants/${tenant}/config/pedidos`, ['catalogoExterno']),
  ]);
  const cuenta = (armar) => intentar(async () => (await armar().count().get()).data().count);
  const [productos, admins] = await Promise.all([
    cuenta(() => t.collection('catalogo')),
    cuenta(() => t.collection('miembros').where('rol', '==', 'admin').where('estado', '==', 'activo')),
  ]);
  const texto = (d, c) => d.exists && typeof d.get(c) === 'string' && d.get(c).trim() !== '';
  const mapa = (d, c) => d.exists && typeof d.get(c) === 'string' && /^https:\/\/[^\s/][^\s]*$/.test(d.get(c));
  // Dos pares válidos: el del core (direccion + direccionMaps) y el de venta digital (ubicacionTienda + mapaTienda). Basta uno.
  const direccionConMapa = negocio === undefined ? undefined
    : (texto(negocio, 'direccion') && mapa(negocio, 'direccionMaps')) || (texto(negocio, 'ubicacionTienda') && mapa(negocio, 'mapaTienda'));
  // guardarMedios: true, false EXPLÍCITO (exclusión declarada) o 'ausente' (que cuenta como falta).
  const bandera = (v) => (v === true ? true : v === false ? false : 'ausente');
  const qr = venta === undefined && agenda === undefined ? undefined
    : [venta, agenda].some((d) => d?.exists && typeof d.get('mediaIdQr') === 'string' && d.get('mediaIdQr') !== '');
  let flujo = null;
  let flujoAjeno = false;
  if (leerFlujo) {
    try {
      const vivo = await leerFlujo();
      if (flujoEsDelTenant(vivo, tenant)) flujo = (vivo?.nodes ?? []).map((n) => n?.name).filter((n) => typeof n === 'string');
      else flujoAjeno = true;
    } catch { flujo = null; }
  }
  return {
    tenant: ficha === undefined ? { existe: undefined } : {
      existe: ficha.exists,
      modulos: ficha.exists && Array.isArray(ficha.get('modulos')) ? ficha.get('modulos') : [],
      guardarMedios: ficha.exists ? bandera(ficha.get('guardarMedios')) : 'ausente',
      consolaConversaciones: ficha.exists ? (ficha.get('consolaConversaciones') ?? 'ausente') : 'ausente',
      personaPuedeEscribir: ficha.exists ? ficha.get('personaPuedeEscribir') === true : false,
      personaPuedeEnviarMedios: ficha.exists ? ficha.get('personaPuedeEnviarMedios') === true : false,
    },
    crm: { activo: crm?.exists ? crm.get('activo') : undefined, enlaceValido: enlace === undefined ? undefined : enlace.exists && esEnlaceDeHoja(enlace.get('enlaceHoja')) },
    negocio: { direccionConMapa },
    cobros: { qrRegistrado: qr },
    // Catálogo externo: solo el booleano `catalogoExterno.activo`; nada más del documento.
    catalogo: { cantidad: productos, externoActivo: pedidos === undefined ? undefined : pedidos.exists && pedidos.get('catalogoExterno')?.activo === true },
    miembros: { admins },
    flujo,
    flujoAjeno,
  };
}

export async function ejecutar(cfg, { hechos, log = console.log }) {
  let datos;
  try { datos = JSON.parse(readFileSync(cfg.piezas, 'utf8')); } catch { log('\n  ✗ No se pudo leer el archivo de piezas.\n'); return 2; }
  const problemas = validarPiezas(datos, { idsModulos: IDS_MODULOS });
  if (problemas.length) { log(`\n  ✗ El archivo de piezas es inválido:\n    - ${problemas.join('\n    - ')}\n`); return 2; }
  if (hechos?.flujoAjeno === true) { log('\n  ✗ El flujo vivo leído con --env NO es de este --tenant (ni su nombre ni «Config del negocio» lo nombran): no se da nada por comprobado. Revise el --env.\n'); return 2; }
  const resultado = evaluarComercio(datos, hechos);
  log(formatear(cfg.tenant, resultado));
  return codigoDeSalida([resultado]);
}

async function principal() {
  const a = analizarArgumentos(process.argv.slice(2));
  if (!a.ok) { console.error(`\n  ✗ ${a.problemas.join('\n  ✗ ')}\n\n${USO}\n`); process.exit(2); }
  const { cfg } = a;
  if (cfg.simulado) {
    let hechos;
    try { hechos = JSON.parse(readFileSync(cfg.simulado, 'utf8')); } catch { console.error('\n  ✗ No se pudo leer el archivo simulado.\n'); process.exit(2); }
    console.log('\n  MODO SIMULADO: no se leyó ninguna fuente real.');
    process.exit(await ejecutar(cfg, { hechos }));
  }
  const { initializeApp } = await import('firebase-admin/app');
  const { getFirestore } = await import('firebase-admin/firestore');
  initializeApp({ projectId: cfg.proyecto });
  const db = getFirestore();
  let leerFlujo = null;
  if (cfg.envFlujo) {
    const { leerFlujoVivo } = await import('../../../scripts/completar-marcadores-desde-vivo.mjs');
    leerFlujo = () => leerFlujoVivo(cfg.envFlujo);
  }
  console.log(`\n  LECTURA · ${cfg.entorno} · tenant ${cfg.tenant}${cfg.envFlujo ? '' : ' · sin --env: el flujo vivo no se lee'}`);
  const hechos = await leerHechos(db, cfg.tenant, { leerFlujo });
  const codigo = await ejecutar(cfg, { hechos });
  await db.terminate().catch(() => {});
  process.exit(codigo);
}

function seEjecutaDirecto() {
  try { return Boolean(process.argv[1]) && fileURLToPath(import.meta.url) === realpathSync(process.argv[1]); } catch { return false; }
}

if (seEjecutaDirecto()) {
  try { await principal(); } catch (e) { console.error(`\n  ✗ error de ejecución: ${e?.code ?? e?.name ?? 'desconocido'}\n`); process.exit(3); }
}
