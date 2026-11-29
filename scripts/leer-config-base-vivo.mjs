#!/usr/bin/env node
/**
 * leer-config-base-vivo.mjs — SOLO LECTURA: comprueba UN dato público del nodo «Config base» del flujo VIVO de un comercio.
 *
 * POR QUÉ EXISTE. El botón «Ver catálogo» de los flujos con catálogo externo toma su enlace de «Config base» del FLUJO
 * (`enlaceCatalogo`), no de Firestore (`leer-config-negocio.mjs` lo avisa). Para saber qué valor tiene hoy el flujo vivo hacía falta leer
 * n8n sin abrir el editor y sin imprimir nada más del nodo.
 *
 *   node scripts/leer-config-base-vivo.mjs --env <.env del flujo> --clave enlaceCatalogo [--esperado <https://…>]
 *
 * LISTA CERRADA de claves (datos públicos): `enlaceCatalogo`. Solo hace UN GET del flujo (reutiliza `leerFlujoVivo`: https, sin
 * redirecciones, clave solo en la cabecera) y NO escribe nada. Imprime: si el nodo y la clave existen, si está VACÍA, la longitud y tres
 * comprobaciones (empieza por https://; no termina en barra; y, con --esperado, es EXACTAMENTE igual). El valor es una URL pública: se
 * imprime solo cuando la clave tiene valor. Del resto del nodo y del flujo no sale nada. Ningún secreto ni id se imprime.
 * SALIDA. 0: existe, no vacío y pasa las comprobaciones. 1: falta, está vacío o una comprobación falla. 2: uso. 3: error de lectura (solo un código).
 */
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { leerFlujoVivo } from './completar-marcadores-desde-vivo.mjs';

export const CLAVES_PERMITIDAS = Object.freeze(['enlaceCatalogo']);
const NODO = 'Config base';

/** Busca la clave entre los `assignments` del nodo «Config base». */
export function valorDeConfigBase(flujo, clave) {
  const nodo = (flujo?.nodes ?? []).find((n) => n?.name === NODO);
  if (!nodo) return { nodo: false, clave: false, valor: undefined };
  const lista = nodo.parameters?.assignments?.assignments;
  const par = Array.isArray(lista) ? lista.find((a) => a?.name === clave) : undefined;
  return { nodo: true, clave: par !== undefined, valor: par?.value };
}

export function comprobar(valor, esperado) {
  const s = typeof valor === 'string' ? valor : '';
  const r = [
    ['empieza por https://', s.startsWith('https://')],
    ['no termina en barra', s.length > 0 && !s.endsWith('/')],
  ];
  if (esperado !== undefined) r.push(['es EXACTAMENTE la URL esperada', s === esperado]);
  return r;
}

export async function ejecutar({ env, clave, esperado }, { log = console.log, buscar = fetch } = {}) {
  if (!CLAVES_PERMITIDAS.includes(clave)) { log('✗ --clave fuera de la lista cerrada: no se leyó nada.'); return 2; }
  if (esperado !== undefined && !/^https:\/\/[^\s]{1,290}$/.test(esperado)) { log('✗ --esperado: una URL https:// sin espacios.'); return 2; }
  let vivo;
  try { vivo = await leerFlujoVivo(env, buscar); } catch (e) { log(`✗ No se pudo leer el flujo vivo (${e?.code ?? e?.name ?? 'error'}).`); return 3; }
  const { nodo, clave: hay, valor } = valorDeConfigBase(vivo, clave);
  log(`\n  LECTURA · nodo «${NODO}» del flujo vivo · clave ${clave}\n`);
  if (!nodo) { log(`  ✗ El flujo vivo no tiene el nodo «${NODO}»\n`); return 1; }
  if (!hay) { log(`  ✗ La clave ${clave} no está en «${NODO}»\n`); return 1; }
  if (typeof valor !== 'string' || valor === '') { log(`  ✗ ${clave} está VACÍA en el flujo vivo (longitud 0)\n`); return 1; }
  log(`  longitud: ${valor.length}`);
  log(`  ${clave}: ${valor}`);
  let todas = true;
  for (const [txt, ok] of comprobar(valor, esperado)) { log(`  ${ok ? '✔' : '✗'} ${txt}`); if (!ok) todas = false; }
  log('');
  return todas ? 0 : 1;
}

function seEjecutaDirecto() {
  try { return Boolean(process.argv[1]) && fileURLToPath(import.meta.url) === realpathSync(process.argv[1]); } catch { return false; }
}
if (seEjecutaDirecto()) {
  const a = process.argv.slice(2);
  const val = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
  const conocidos = new Set(['--env', '--clave', '--esperado']);
  const raros = a.filter((x, i) => x.startsWith('--') ? !conocidos.has(x) : !conocidos.has(a[i - 1] ?? ''));
  if (!val('--env') || !val('--clave') || raros.length) {
    console.error('Uso: leer-config-base-vivo.mjs --env <.env del flujo> --clave enlaceCatalogo [--esperado <https://…>]');
    process.exit(2);
  }
  try { process.exit(await ejecutar({ env: val('--env'), clave: val('--clave'), esperado: val('--esperado') })); }
  catch (e) { console.error(`✗ Error de ejecución (${e?.code ?? e?.name ?? 'error'}).`); process.exit(3); }
}
