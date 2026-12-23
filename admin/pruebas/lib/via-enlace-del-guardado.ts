import type { Flujo, J } from './flujo';

/**
 * LA VÍA «ENLACE» DEL GUARDADO SALIENTE (22/12/2026, autorizada por Andres, botón del 22/12/2026: «QR de cobro real por enlace (image.link desde la consola) en lugar de media id; vía enlace del guardado saliente, +2 nodos por flujo»).
 * El flujo versionado trae 2 nodos más en la rama del guardado de la imagen saliente: «¿Por enlace? (guardado saliente)» y «Descargar enlace (guardado saliente)». Para que la paridad siga comparando código contra código, el AHORA se corre
 * sin esos 2 nodos y con «Preparar guardado (saliente)» conectado otra vez a «Pedir imagen a Meta (guardado saliente)», como en la copia congelada. Lo ÚNICO que queda sin deshacer es la referencia al QR (`image.id` → `image.link`),
 * declarada en `DIFERENCIAS_DECLARADAS` de cada cliente (`QR_POR_ENLACE`). Cualquier otra diferencia que aparezca sigue fallando la paridad.
 */
const PREPARAR_SALIENTE = 'Preparar guardado (saliente)';
const PEDIR_SALIENTE = 'Pedir imagen a Meta (guardado saliente)';
const NODOS_VIA_ENLACE = ['¿Por enlace? (guardado saliente)', 'Descargar enlace (guardado saliente)'];
const CORRIDOS = [PEDIR_SALIENTE, 'Descargar imagen de Meta (guardado saliente)', 'Guardar imagen enviada'];
export function sinViaEnlace(f: Flujo): Flujo {
  const g = JSON.parse(JSON.stringify(f)) as Flujo;
  if (!g.nodes.some((n) => n.name === NODOS_VIA_ENLACE[0])) return g;
  g.nodes = g.nodes.filter((n) => !NODOS_VIA_ENLACE.includes(String(n.name)));
  const c = g.connections as J;
  for (const q of NODOS_VIA_ENLACE) delete c[q];
  for (const e of (c[PREPARAR_SALIENTE].main as J[][])[0]) if (e['node'] === NODOS_VIA_ENLACE[0]) e['node'] = PEDIR_SALIENTE;
  // Lo demás que el flujo cambia por la vía enlace, deshecho al revés exacto: la lista de vías del código de «Preparar guardado (saliente)» y el corrimiento de 240 en x de los 3 nodos que siguen a la bifurcación.
  const preparar = g.nodes.find((n) => n.name === PREPARAR_SALIENTE) as J;
  preparar['parameters']['jsCode'] = String(preparar['parameters']['jsCode']).replace('const GS_VIAS = ["enlace","media"];', 'const GS_VIAS = ["media"];');
  for (const n of g.nodes) if (CORRIDOS.includes(String(n.name))) (n['position'] as number[])[0] -= 240;
  return g;
}
