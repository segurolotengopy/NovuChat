/**
 * RECORDATORIOS CON FECHA (llaves, claves, excepciones, promociones) — EN SECO POR OMISIÓN.
 *
 * Escribe SOLO el campo `items` de `plataforma/recordatoriosConFecha` (más `actualizadoEn` y `actualizadoPor`), el documento que lee el
 * barrido diario de vencimientos (`functions/src/plataforma/vencimientos.ts`) para avisar por correo: vence en 7 días o menos, ya venció,
 * falta la fecha o está mal escrito. Ningún cliente puede escribirlo (`firestore.rules`: `/plataforma/{documento}` cerrado a escritura):
 * este script es la ÚNICA vía. Trabaja por partes (`--poner`, `--quitar`) o por lote (`--archivo`) y nunca reemplaza el documento
 * entero: un recordatorio que no viene en la orden no se borra; para borrar hay que usar `--quitar`.
 *
 *   GCP_PROJECT_ID_STAGING=… GCP_PROJECT_ID_PROD=… node scripts/plataforma/recordatorios-con-fecha.mjs --proyecto <id>
 *     [--poner <id> --que "<texto>" --vence <aaaa-mm-dd|sin-fecha> --renovar "<texto>"]
 *     [--quitar <id>]  [--archivo <ruta.json>]
 *     [--aplicar [--confirmo-produccion recordatorios]]
 *
 * Sin operación, lista los recordatorios (id, fecha y estado; nunca los textos). Contra producción, `--aplicar` exige
 * `--confirmo-produccion recordatorios`. `--archivo` debe estar FUERA del repositorio, terminar en `.json`, pesar a lo sumo 64 KiB y
 * contener un arreglo de `{ id, que, vence: 'aaaa-mm-dd' | null, renovar }`; un solo elemento inválido rechaza el archivo entero.
 *
 * PRIVACIDAD. El repositorio es público y el correo sale por un proveedor externo: los recordatorios reales son DATOS y nunca van al
 * repositorio. Un `id`, `que` o `renovar` con una URL, un `@`, 7 o más dígitos, forma de secreto o una cadena de `avisosDenegar`
 * (se lee de `plataforma/alertas` y nunca se imprime) se rechaza sin escribir. El log nunca lleva los textos.
 *
 * SALIDA. 0 hecho, sin cambios o listado · 1 el seco encontró cambios · 2 uso, validación o salvaguarda · 3 error o relectura distinta.
 * COSTO. Listar: 2 lecturas. Seco: 2 lecturas. `--aplicar`: 3 lecturas (alertas, transacción, relectura) y 1 escritura.
 */
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { comprobarProyecto } from './aplicar-consola-oculta.mjs';
import {
  DOC_RECORDATORIOS, MAX_RECORDATORIOS, evaluarRecordatorios, esFechaDeCalendario, problemasDeRecordatorio,
} from '../../functions/src/plataforma/recordatoriosConFecha.ts';

const CON_VALOR = ['proyecto', 'poner', 'quitar', 'archivo', 'que', 'vence', 'renovar', 'confirmo-produccion'];
const BANDERAS = ['aplicar'];
const MAX_ARCHIVO = 64 * 1024;
const FECHA_MARCADOR = '2000-01-01';
export const USO = '  GCP_PROJECT_ID_STAGING=… GCP_PROJECT_ID_PROD=… node scripts/plataforma/recordatorios-con-fecha.mjs --proyecto <id> '
  + '[--poner <id> --que "<texto>" --vence <aaaa-mm-dd|sin-fecha> --renovar "<texto>"] [--quitar <id>] [--archivo <ruta.json>] '
  + '[--aplicar [--confirmo-produccion recordatorios]]';

const esPlano = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const normalizar = (t) => String(t).normalize('NFKC').toLowerCase();

/** Puro: valida los recordatorios nuevos de la orden. Devuelve códigos fijos, nunca textos. */
function validarNuevos(lista) {
  const problemas = [];
  lista.forEach((n, i) => {
    const p = problemasDeRecordatorio(n.id, { que: n.que, vence: n.vence, renovar: n.renovar, actualizadoEl: FECHA_MARCADOR });
    if (p.length) problemas.push(`recordatorio ${i + 1}: ${p.join(', ')}`);
  });
  return problemas;
}

/** Lee y valida el archivo de lote. Devuelve `{ ok, nuevos }` o `{ ok: false, problemas }`. */
function leerArchivo(ruta) {
  const problemas = [];
  let real;
  try { real = realpathSync(ruta); } catch { return { ok: false, problemas: ['--archivo: no se puede leer la ruta'] }; }
  const raiz = realpathSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..'));
  if (real === raiz || real.startsWith(raiz + sep)) problemas.push('--archivo: debe estar fuera del repositorio');
  if (!real.endsWith('.json')) problemas.push('--archivo: debe terminar en .json');
  if (problemas.length) return { ok: false, problemas };
  let tam;
  try { tam = statSync(real).size; } catch { return { ok: false, problemas: ['--archivo: no se puede leer la ruta'] }; }
  if (tam > MAX_ARCHIVO) return { ok: false, problemas: ['--archivo: pesa más de 64 KiB'] };
  let datos;
  try { datos = JSON.parse(readFileSync(real, 'utf8')); } catch { return { ok: false, problemas: ['--archivo: no es un JSON válido'] }; }
  if (!Array.isArray(datos)) return { ok: false, problemas: ['--archivo: debe contener un arreglo'] };
  const nuevos = [];
  const vistos = new Set();
  datos.forEach((e, i) => {
    if (!esPlano(e) || Object.keys(e).some((k) => !['id', 'que', 'vence', 'renovar'].includes(k))) {
      problemas.push(`--archivo: el elemento ${i + 1} no es { id, que, vence, renovar }`); return;
    }
    if (typeof e.id === 'string' && vistos.has(e.id)) problemas.push(`--archivo: el elemento ${i + 1} repite un id`);
    if (typeof e.id === 'string') vistos.add(e.id);
    nuevos.push({ id: e.id, que: e.que, vence: e.vence, renovar: e.renovar });
  });
  if (!problemas.length) problemas.push(...validarNuevos(nuevos).map((p) => `--archivo: ${p}`));
  return problemas.length ? { ok: false, problemas } : { ok: true, nuevos };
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
    else if (confirmo !== 'recordatorios') problemas.push('--confirmo-produccion se escribe «recordatorios»');
  } else if (proy.ok && proy.entorno === 'produccion' && aplicar) problemas.push('contra producción, --aplicar exige --confirmo-produccion recordatorios');

  const ops = ['poner', 'quitar', 'archivo'].filter((o) => o in valores);
  if (ops.length > 1) problemas.push('las operaciones son excluyentes: a lo sumo una de --poner, --quitar y --archivo');
  const operacion = ops.length === 1 ? ops[0] : 'listar';
  if (operacion === 'listar' && aplicar) problemas.push('--aplicar no aplica a listar');
  const campos = ['que', 'vence', 'renovar'];
  if (operacion === 'poner') {
    for (const c of campos) if (!(c in valores)) problemas.push(`--poner exige --${c}`);
  } else {
    for (const c of campos) if (c in valores) problemas.push(`--${c} solo se usa con --poner`);
  }
  let nuevos = [];
  let quitar = null;
  if (operacion === 'poner' && campos.every((c) => c in valores)) {
    const vence = valores.vence === 'sin-fecha' ? null : valores.vence;
    nuevos = [{ id: valores.poner, que: valores.que, vence, renovar: valores.renovar }];
    if (vence !== null && !esFechaDeCalendario(vence)) problemas.push('--vence: use aaaa-mm-dd (una fecha que exista) o sin-fecha');
    else problemas.push(...validarNuevos(nuevos));
  } else if (operacion === 'quitar') quitar = valores.quitar;
  else if (operacion === 'archivo') {
    const r = leerArchivo(valores.archivo);
    if (r.ok) nuevos = r.nuevos; else problemas.push(...r.problemas);
  }
  if (problemas.length) return { ok: false, problemas };
  return { ok: true, cfg: { proyecto, entorno: proy.entorno, aplicar, operacion, nuevos, quitar } };
}

const igualesItems = (a, b) => a?.que === b.que && a?.vence === b.vence && a?.renovar === b.renovar;

function estable(v) {
  if (Array.isArray(v)) return `[${v.map(estable).join(',')}]`;
  if (esPlano(v)) return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${estable(v[k])}`).join(',')}}`;
  return JSON.stringify(v) ?? 'null';
}

/** Puro: de los items actuales y la orden, los items nuevos y la lista de cambios. No toca el documento. */
export function calcular(actual, cfg, hoy, denegar) {
  const items = esPlano(actual) ? { ...actual } : {};
  const problemas = [];
  const agrega = []; const cambia = []; const quita = [];
  if (cfg.operacion === 'quitar') {
    if (Object.hasOwn(items, cfg.quitar)) { delete items[cfg.quitar]; quita.push(cfg.quitar); } else problemas.push('--quitar: el id no existe');
  } else {
    for (const n of cfg.nuevos) {
      const previo = Object.hasOwn(items, n.id) ? items[n.id] : undefined;
      if (previo !== undefined && igualesItems(previo, n)) continue;   // sin cambios: no se toca `actualizadoEl`
      for (const campo of ['id', 'que', 'renovar']) {
        const t = normalizar(n[campo]);
        if (denegar.some((d) => t.includes(d))) { problemas.push('denegado_por_proyecto'); break; }
      }
      items[n.id] = { que: n.que, vence: n.vence, renovar: n.renovar, actualizadoEl: hoy };
      (previo === undefined ? agrega : cambia).push(n.id);
    }
  }
  if (Object.keys(items).length > MAX_RECORDATORIOS) problemas.push(`más de ${MAX_RECORDATORIOS} recordatorios`);
  Object.keys(items).sort().forEach((id, i) => {
    const p = problemasDeRecordatorio(id, items[id]);
    if (p.length) problemas.push(`recordatorio ${i + 1} (en orden de id): ${p.join(', ')}`);   // por posición: un id raro no se imprime
  });
  return { items, agrega, cambia, quita, problemas: [...new Set(problemas)] };
}

const diaLaPaz = () => new Date(Date.now() - 4 * 3_600_000).toISOString().slice(0, 10);

/** deps = { db, FieldValue, log?, hoy? }. Devuelve el código de salida. Nunca imprime textos de recordatorios ni la lista de vetados. */
export async function ejecutar(cfg, deps) {
  const log = deps.log ?? ((t) => console.log(t));
  const hoy = (deps.hoy ?? diaLaPaz)();
  const ref = deps.db.doc(DOC_RECORDATORIOS);
  const alertas = (await deps.db.doc('plataforma/alertas').get()).data() ?? {};
  const denegar = typeof alertas.avisosDenegar === 'string'
    ? alertas.avisosDenegar.split(',').map((x) => normalizar(x.trim())).filter(Boolean) : [];

  if (cfg.operacion === 'listar') {
    const items = (await ref.get()).data()?.items;
    const estados = new Map(evaluarRecordatorios(items, Date.now()).alertas.map((a) => [a.id, a.estado]));
    const ids = esPlano(items) ? Object.keys(items).sort() : [];
    log(`\n  LISTAR · ${cfg.entorno} · ${DOC_RECORDATORIOS}`);
    for (const id of ids) {
      const v = items[id]?.vence;
      const vence = v === null ? 'sin fecha' : esFechaDeCalendario(v) ? v : '(ilegible)';
      log(`  ${id} · vence ${vence} · ${estados.get(id) ?? 'al día'}`);
    }
    log(`  total: ${ids.length}\n`);
    return 0;
  }

  const informar = (r) => {
    log(`\n  ${cfg.aplicar ? 'APLICAR' : 'SECO (solo lecturas)'} · ${cfg.entorno} · ${DOC_RECORDATORIOS}`);
    log(`  agrega: [${r.agrega.join(', ')}] · cambia: [${r.cambia.join(', ')}] · quita: [${r.quita.join(', ')}]`);
  };
  const rechazar = (r) => { log(`\n  ✗ ${r.problemas.join('\n  ✗ ')}\n`); return 2; };
  const hayCambios = (r) => r.agrega.length + r.cambia.length + r.quita.length > 0;

  if (!cfg.aplicar) {
    const r = calcular((await ref.get()).data()?.items, cfg, hoy, denegar);
    if (r.problemas.length) return rechazar(r);
    informar(r);
    if (!hayCambios(r)) { log('\n  ✓ Sin cambios.\n'); return 0; }
    log('\n  Seco: no se escribió nada. Agregue --aplicar (y --confirmo-produccion recordatorios contra producción).\n');
    return 1;
  }

  const hecho = await deps.db.runTransaction(async (tx) => {
    const r = calcular((await tx.get(ref)).data()?.items, cfg, hoy, denegar);
    if (r.problemas.length || !hayCambios(r)) return r;
    tx.set(ref, { items: r.items, actualizadoEn: deps.FieldValue.serverTimestamp(), actualizadoPor: 'recordatorios-con-fecha' });
    return r;
  });
  if (hecho.problemas.length) return rechazar(hecho);
  informar(hecho);
  if (!hayCambios(hecho)) { log('\n  ✓ Sin cambios.\n'); return 0; }
  const despues = (await ref.get()).data()?.items;
  if (estable(despues) !== estable(hecho.items)) { log('\n  ✗ Al releer, el documento no quedó como se pidió.\n'); return 3; }
  log('\n  ✓ Recordatorios escritos y releídos.\n');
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
