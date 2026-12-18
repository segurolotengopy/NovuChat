/**
 * El nuevo orden de las lecturas de la rama del miniCRM (17/12/2026), para las comparaciones contra una copia congelada o contra los guiones de ANTES.
 *
 *   ANTES:  Prospecto > Buscar teléfono > Leer IDs > Leer encabezados > Decidir fila
 *   AHORA:  Prospecto > Leer encabezados > Leer IDs > Buscar teléfono > Decidir fila   (la búsqueda corre UNA vez y toma el teléfono por nombre)
 *
 * `alOrdenViejo` deshace EXACTAMENTE ese cambio y nada más: las conexiones de esos cuatro nodos, la posición de la búsqueda y de los encabezados, el `executeOnce` de la búsqueda y los dos
 * `lookupValue`. Cada deshacer solo se aplica si el flujo tiene la forma NUEVA exacta; si la forma es otra, no se toca y la comparación muestra la diferencia.
 *
 * `normalizarLecturasDelCrm` es la normalización ACOTADA para comparar las llamadas registradas de un turno: reordena ÚNICAMENTE las tres lecturas de la planilla (Buscar teléfono, Leer IDs y
 * Leer encabezados) a un orden canónico, en ambos lados; todo lo demás se compara exacto y en su orden.
 */
import type { Flujo } from '../../lib/flujo';

type J = Record<string, any>;
export const TELEFONO_NUEVO = "$('Prospecto para la planilla').first().json.telefono";
const DESTINOS = (f: J, de: string): string[] | null => {
  const c = f['connections']?.[de]?.main;
  if (!Array.isArray(c) || c.length !== 1 || !Array.isArray(c[0]) || c[0].length !== 1) return null;
  return [c[0][0].node];
};
const enlace = (a: string) => ({ main: [[{ node: a, type: 'main', index: 0 }]] });

export function alOrdenViejo(f: Flujo): Flujo {
  const g = JSON.parse(JSON.stringify(f)) as J;
  const nodos = g['nodes'] as J[];
  const nodo = (n: string): J | undefined => nodos.find((x) => x['name'] === n);
  const BUSCAR = 'Buscar teléfono en planilla', IDS = 'Leer IDs de la planilla', ENC = 'Leer encabezados de la planilla', PRO = 'Prospecto para la planilla', DEC = 'Decidir fila de la planilla';
  const b = nodo(BUSCAR), e = nodo(ENC);
  if (!b || !e) return g as Flujo;
  const nuevo = DESTINOS(g, PRO)?.[0] === ENC && DESTINOS(g, ENC)?.[0] === IDS && DESTINOS(g, IDS)?.[0] === BUSCAR && DESTINOS(g, BUSCAR)?.[0] === DEC;
  if (nuevo) {
    g['connections'][PRO] = enlace(BUSCAR);
    g['connections'][BUSCAR] = enlace(IDS);
    g['connections'][IDS] = enlace(ENC);
    g['connections'][ENC] = enlace(DEC);
    // El orden de las llaves de `connections` sigue al de la generación: los cuatro nombres ocupan los mismos huecos, ahora en el orden viejo (PRO, BUSCAR, IDS, ENC).
    const viejo = [PRO, BUSCAR, IDS, ENC];
    const llaves = Object.keys(g['connections']);
    const huecos = llaves.map((k, i) => (viejo.includes(k) ? i : -1)).filter((i) => i >= 0);
    if (huecos.length === 4) {
      huecos.forEach((h, k) => { llaves[h] = viejo[k] as string; });
      g['connections'] = Object.fromEntries(llaves.map((k) => [k, g['connections'][k]]));
    }
    if (b['position'][0] === e['position'][0] + 480 && b['position'][1] === e['position'][1]) { const p = b['position']; b['position'] = e['position']; e['position'] = p; }
  }
  if (b['executeOnce'] === true) delete b['executeOnce'];
  const vals = b['parameters']?.['filtersUI']?.['values'] as J[] | undefined;
  if (vals && vals.length === 2) {
    if (vals[0]!['lookupValue'] === `={{ ${TELEFONO_NUEVO} }}`) vals[0]!['lookupValue'] = '={{ $json.telefono }}';
    if (vals[1]!['lookupValue'] === `={{ '+' + ${TELEFONO_NUEVO} }}`) vals[1]!['lookupValue'] = "={{ '+' + $json.telefono }}";
  }
  return g as Flujo;
}

const LECTURAS = ['Buscar teléfono en planilla', 'Leer IDs de la planilla', 'Leer encabezados de la planilla'];
/**
 * Reordena, dentro de una lista de llamadas registradas (con `nodo`), SOLO las llamadas a las tres lecturas de la planilla: ocupan los mismos huecos de la lista, en el orden canónico
 * (Buscar, IDs, Encabezados) y, dentro de cada una, en el orden en que llegaron. Las demás llamadas no se mueven.
 */
export function normalizarLecturasDelCrm<T extends { nodo?: unknown }>(llamadas: T[]): T[] {
  const huecos = llamadas.map((l, i) => (LECTURAS.includes(String(l.nodo)) ? i : -1)).filter((i) => i >= 0);
  const canonicas = LECTURAS.flatMap((n) => llamadas.filter((l) => l.nodo === n));
  const salida = [...llamadas];
  huecos.forEach((h, k) => { salida[h] = canonicas[k] as T; });
  return salida;
}
