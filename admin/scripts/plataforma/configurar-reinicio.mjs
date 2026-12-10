/**
 * CONFIGURAR EL REINICIO DE TELÉFONOS DE LA CONSOLA — EN SECO POR OMISIÓN.
 *
 * Escribe `plataforma/reinicioTelefono`, el documento que lee la Function `reiniciarTelefono` (consola de Plataforma, 10/12/2026) y que NINGÚN
 * cliente puede escribir (`firestore.rules`: `/plataforma/{documento}` cerrado a escritura). Es la ÚNICA vía para cambiarlo:
 *   · `n8nBaseUrl`: la dirección de n8n (validada con `validarBaseUrl`: https, sin credenciales ni ruta);
 *   · `flujosPermitidos`: la LISTA CERRADA de ids de flujo de n8n que el reinicio puede reescribir, por tenant (un flujo fuera de ella nunca se toca);
 *   · `nombresDeFlujo`: el nombre exacto del flujo de los tenants que lo tienen fijo (sale de `FLUJO_DE_TENANT` de `resetear-telefono-prueba.mjs`);
 *   · `soloVentaMinima`: los tenants que conservan sus espacios y claves de cupo (los de `soloVentaMinima` de ese mismo script);
 *   · `excluidos`: los comercios que no se tocan (`COMERCIOS_NO_TOCADOS`).
 * El repositorio es público: la dirección y los ids NO están en el código; llegan por el ENTORNO.
 *
 *   REINICIO_N8N_BASE_URL=https://… REINICIO_FLUJOS_PERMITIDOS=<tenant>:<id>,<tenant>:<id> GCP_PROJECT_ID_STAGING=… GCP_PROJECT_ID_PROD=… \
 *     node scripts/plataforma/configurar-reinicio.mjs --proyecto <id> [--aplicar --confirmo-produccion reinicio]
 *
 * SECO: dice qué cambiaría (cuántos tenants, si cambia la dirección) sin imprimir direcciones ni ids. `--aplicar` escribe el documento con
 * `set` (lo reemplaza entero: este script define toda la configuración) y lo relee. Contra producción exige `--confirmo-produccion reinicio`.
 * SALIDA. 0 hecho o sin cambios · 1 el seco encontró cambios · 2 uso o salvaguarda · 3 error. COSTO: 1 lectura y, con --aplicar, 1 escritura.
 */
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { comprobarProyecto } from './aplicar-consola-oculta.mjs';
import { COMERCIOS_NO_TOCADOS } from './comercios-no-tocados.mjs';
import { FLUJO_DE_TENANT, ID_TENANT, TENANTS_RESERVADOS, soloVentaMinima } from './resetear-telefono-prueba.mjs';
import { validarBaseUrl } from './resetear-ficha-flujo.mjs';

const CON_VALOR = ['proyecto', 'confirmo-produccion'];
const BANDERAS = ['aplicar'];
const ID_FLUJO = /^[A-Za-z0-9]{6,40}$/;
export const USO = '  REINICIO_N8N_BASE_URL=… REINICIO_FLUJOS_PERMITIDOS=<tenant>:<id>,… GCP_PROJECT_ID_STAGING=… GCP_PROJECT_ID_PROD=… node scripts/plataforma/configurar-reinicio.mjs '
  + '--proyecto <id> [--aplicar --confirmo-produccion reinicio]';

/** Puro: de `tenant:id,tenant:id` a `{ tenant: [id, …] }`. Rechaza formas raras, ids repetidos y tenants reservados o no tocados. */
export function analizarFlujos(crudo) {
  const problemas = [];
  const flujos = {};
  if (typeof crudo !== 'string' || crudo.trim() === '') return { ok: false, problemas: ['falta REINICIO_FLUJOS_PERMITIDOS en el entorno (<tenant>:<id>, separados por coma)'] };
  for (const par of crudo.split(',').map((s) => s.trim())) {
    const m = /^([^:]+):([^:]+)$/.exec(par);
    if (!m) { problemas.push('REINICIO_FLUJOS_PERMITIDOS: cada par es <tenant>:<id>'); continue; }
    const [, tenant, id] = m;
    if (!ID_TENANT.test(tenant) || TENANTS_RESERVADOS.includes(tenant) || /^(novuchat.*|ensayo|demo(-.*)?)$/.test(tenant) || COMERCIOS_NO_TOCADOS.includes(tenant)) { problemas.push('REINICIO_FLUJOS_PERMITIDOS: un tenant es inválido, reservado o no se toca'); continue; }
    if (!ID_FLUJO.test(id)) { problemas.push('REINICIO_FLUJOS_PERMITIDOS: un id de flujo no tiene la forma alfanumérica de n8n'); continue; }
    if ((flujos[tenant] ?? []).includes(id)) { problemas.push('REINICIO_FLUJOS_PERMITIDOS: id repetido'); continue; }
    (flujos[tenant] ??= []).push(id);
  }
  return problemas.length ? { ok: false, problemas } : { ok: true, flujos };
}

export function analizarArgumentos(argv, env = process.env) {
  const problemas = [];
  const valores = { __proto__: null };
  const banderas = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (typeof a !== 'string' || !a.startsWith('--')) { problemas.push('argumento suelto (sin su opción)'); continue; }
    const n = a.slice(2);
    if (BANDERAS.includes(n)) { if (banderas.includes(n)) problemas.push(`opción repetida: --${n}`); banderas.push(n); }
    else if (CON_VALOR.includes(n)) {
      if (n in valores) problemas.push(`opción repetida: --${n}`);
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) { problemas.push(`--${n} sin valor`); continue; }
      valores[n] = v; i += 1;
    } else problemas.push(`opción desconocida: ${a.split('=')[0].slice(0, 40)}`);
  }
  const aplicar = banderas.includes('aplicar');
  const proyecto = valores.proyecto;
  const proy = proyecto === undefined ? { ok: false } : comprobarProyecto(proyecto, env);
  if (proyecto === undefined) problemas.push('falta --proyecto');
  else if (!proy.ok) problemas.push(proy.motivo);
  const confirmo = valores['confirmo-produccion'];
  if (confirmo !== undefined) {
    if (proy.ok && proy.entorno !== 'produccion') problemas.push('--confirmo-produccion solo se usa contra producción');
    else if (confirmo !== 'reinicio') problemas.push('--confirmo-produccion se escribe «reinicio»');
  } else if (proy.ok && proy.entorno === 'produccion' && aplicar) problemas.push('contra producción, --aplicar exige --confirmo-produccion reinicio');
  const v = validarBaseUrl(env.REINICIO_N8N_BASE_URL);
  if (!v.ok) problemas.push(`REINICIO_N8N_BASE_URL: ${v.codigo}`);
  const f = analizarFlujos(env.REINICIO_FLUJOS_PERMITIDOS);
  if (!f.ok) problemas.push(...f.problemas);
  if (problemas.length) return { ok: false, problemas };
  return { ok: true, cfg: { proyecto, entorno: proy.entorno, aplicar, n8nBaseUrl: v.origen, flujosPermitidos: f.flujos } };
}

/** Puro: el documento completo que se escribe (sin la hora). */
export function documentoDeConfiguracion(cfg) {
  const tenants = Object.keys(cfg.flujosPermitidos).sort();
  return {
    n8nBaseUrl: cfg.n8nBaseUrl,
    flujosPermitidos: Object.fromEntries(tenants.map((t) => [t, [...cfg.flujosPermitidos[t]].sort()])),
    nombresDeFlujo: Object.fromEntries(Object.entries(FLUJO_DE_TENANT).filter(([t]) => tenants.includes(t))),
    soloVentaMinima: tenants.filter((t) => soloVentaMinima(t)),
    excluidos: [...COMERCIOS_NO_TOCADOS],
  };
}

const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const CAMPOS = ['n8nBaseUrl', 'flujosPermitidos', 'nombresDeFlujo', 'soloVentaMinima', 'excluidos'];

/** deps = { db, FieldValue, log? }. Devuelve el código de salida. Nunca imprime la dirección ni los ids. */
export async function ejecutar(cfg, deps) {
  const log = deps.log ?? ((t) => console.log(t));
  const ref = deps.db.doc('plataforma/reinicioTelefono');
  const nuevo = documentoDeConfiguracion(cfg);
  const actual = (await ref.get()).data() ?? null;
  const cambian = CAMPOS.filter((c) => !igual(actual?.[c], nuevo[c]));
  log(`\n  ${cfg.aplicar ? 'APLICAR' : 'SECO (solo lecturas)'} · ${cfg.entorno} · plataforma/reinicioTelefono`);
  log(`  tenants con flujo permitido: ${Object.keys(nuevo.flujosPermitidos).length} · con nombre fijo: ${Object.keys(nuevo.nombresDeFlujo).length} · excluidos: ${nuevo.excluidos.length}`);
  log(`  documento actual: ${actual ? 'existe' : 'no existe'} · campos que cambian: ${cambian.length ? cambian.join(', ') : 'ninguno'}`);
  if (cambian.length === 0) { log('\n  ✓ Sin cambios.\n'); return 0; }
  if (!cfg.aplicar) { log('\n  Seco: no se escribió nada. Agregue --aplicar (y --confirmo-produccion reinicio contra producción).\n'); return 1; }
  await ref.set({ ...nuevo, actualizadoEn: deps.FieldValue.serverTimestamp(), actualizadoPor: 'configurar-reinicio' });
  const despues = (await ref.get()).data() ?? null;
  if (CAMPOS.some((c) => !igual(despues?.[c], nuevo[c]))) { log('\n  ✗ Al releer, el documento no quedó como se pidió.\n'); return 3; }
  log('\n  ✓ Configuración escrita y releída.\n');
  return 0;
}

export async function principal(argv = process.argv.slice(2)) {
  const a = analizarArgumentos(argv);
  if (!a.ok) { console.error(`\n  ✗ ${a.problemas.join('\n  ✗ ')}\n\n${USO}\n`); process.exit(2); }
  const { initializeApp } = await import('firebase-admin/app');
  const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
  initializeApp({ projectId: a.cfg.proyecto });
  const db = getFirestore();
  const codigo = await ejecutar(a.cfg, { db, FieldValue });
  await db.terminate().catch(() => {});
  process.exit(codigo);
}

function seEjecutaDirecto() {
  try { return Boolean(process.argv[1]) && fileURLToPath(import.meta.url) === realpathSync(process.argv[1]); } catch { return false; }
}
if (seEjecutaDirecto()) {
  try { await principal(); } catch (e) { console.error(`\n  ✗ error de ejecución: ${e?.code ?? e?.name ?? 'desconocido'}\n`); process.exit(3); }
}
