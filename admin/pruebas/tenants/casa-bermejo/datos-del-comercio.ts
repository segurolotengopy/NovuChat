/**
 * Los DATOS del comercio de Casa Bermejo (E2, 15/12/2026) para las pruebas que cargan las librerías `bm*` sueltas, fuera del flujo armado.
 *
 * En el flujo, el armado escribe `admin/scripts/datos/casa-bermejo/config-base.json` en «Config base» (cada clave, como texto JSON) y `vdDato` lo lee con `cnPrimero('Config base')`. Una prueba que carga
 * la librería en un contexto vacío no tiene ese nodo: este archivo le da un `cnPrimero` que devuelve EXACTAMENTE lo que el armado escribiría (las mismas claves, el mismo texto JSON). No inventa ningún dato.
 * Modelo: `../walisuma/datos-del-comercio.ts`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { leerFuentes, RAIZ_REPO } from '../../core/fuente-vm';

/** Lo que «Config base» lleva por el lector común: `{ clave: texto JSON }`. */
export function configBaseDeLosDatos(): Record<string, string> {
  const datos = JSON.parse(readFileSync(join(RAIZ_REPO, 'admin/scripts/datos/casa-bermejo/config-base.json'), 'utf8')) as Record<string, unknown>;
  return Object.fromEntries(Object.entries(datos).map(([c, v]) => [c, JSON.stringify(v)]));
}

/**
 * Como `cargarFuente`, con un `cnPrimero('Config base')` que trae los datos del comercio. Un nombre puede ser `llave=expresion` (devuelve `llave: expresion`, p. ej. `BM_PROMPT_VOZ=bmPromptVoz()`). Va DESPUÉS de las fuentes: algunas suites incluyen `_comun.js`, que declara su propio `cnPrimero` (el del n8n, que sin `$` devuelve null),
 * y una declaración posterior pisa a la anterior; el que manda es este, que solo conoce «Config base».
 */
export function cargarFuenteConDatos<T = Record<string, unknown>>(rutas: string[], nombres: string[]): T {
  // Los datos entran por el contexto (`__CONFIG_BASE__`), nunca pegados como texto dentro del código que se evalúa.
  const prelu = "cnPrimero = function (nombre) { return nombre === 'Config base' ? __CONFIG_BASE__ : null; };";
  const contexto = Object.assign(Object.create(null) as Record<string, unknown>, { __CONFIG_BASE__: configBaseDeLosDatos() });
  return vm.runInNewContext(`function cnPrimero() { return null; }\n${leerFuentes(rutas)}\n${prelu}\n({ ${nombres.map((n) => n.replace('=', ': ')).join(', ')} });`, contexto) as T;
}
