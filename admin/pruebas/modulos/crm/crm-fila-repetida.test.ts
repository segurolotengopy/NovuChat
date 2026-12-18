/**
 * miniCRM · EL TELÉFONO SE BUSCA AL FINAL (17/12/2026; dos contactos con la fila repetida, mismo ID y mismo minuto).
 * Dos mensajes seguidos corren cada uno su ejecución: si los dos buscan el teléfono antes de que el otro agregue, los dos agregan. Por eso «Buscar teléfono en planilla» es la ÚLTIMA lectura,
 * pegada a «Decidir fila», corre una sola vez y toma el teléfono del prospecto por nombre. Esto REDUCE la ventana, no la cierra (Sheets no tiene escritura condicional). Mensajes por conversación: 0.
 *
 * Tres capas: (1) el JSON de producción de los cuatro flujos tiene el orden exacto; (2) NEGADA: `hallazgosCrm` rechaza el orden viejo, el `$json.telefono` y la falta de `executeOnce`;
 * (3) la conversación de punta a punta en el arnés: con fila previa ACTUALIZA, sin fila AGREGA, y la búsqueda recibe el teléfono ya evaluado.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Doble } from '../../lib/n8n-de-mentira';
// @ts-expect-error módulo de construcción en JavaScript, sin tipos
import { hallazgosCrm, ORDEN_DE_LECTURAS } from '../../../../Flujos/src/modulos/crm/construir-crm.mjs';
import { ANA, crear as crearBase, hablar, mTexto } from '../../tenants/casa-bermejo/mundo';
import { alOrdenViejo, TELEFONO_NUEVO } from './orden-de-lecturas';

type J = Record<string, any>;
const raiz = (r: string): string => fileURLToPath(new URL(`../../../../${r}`, import.meta.url));
const leer = (r: string): J => JSON.parse(readFileSync(raiz(r), 'utf8')) as J;
const copia = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const FLUJOS = [
  'Flujos/clientes/casa-bermejo/casa-bermejo.json',
  'Flujos/clientes/walisuma/walisuma.json',
  'Flujos/clientes/venta-minima/venta-minima.qtaco-3727.json',
  'Flujos/clientes/agenda-minima/agenda-minima.v0.json',
];
const BUSCAR = 'Buscar teléfono en planilla';
const MAPA = { columnas: { telefono: { letra: 'E', titulo: 'Teléfono WhatsApp' } }, equipo: {}, filaEncabezados: 3 };
/** Solo los hallazgos de ESTA regla (los otros dependen del mapa de cada tenant y los cubren sus propias suites). */
const deOrden = (f: J): string[] => (hallazgosCrm(f, MAPA) as string[]).filter((h) => /conectado solo a|correr una vez y tomar el telefono/.test(h));
const nodo = (f: J, n: string): J => (f['nodes'] as J[]).find((x) => x['name'] === n)!;
const hacia = (f: J, n: string): string[] => ((f['connections'][n]?.main?.[0] ?? []) as J[]).map((x) => x['node'] as string);

describe('el orden exacto de la rama, en el JSON de producción de los cuatro flujos', () => {
  it('ORDEN_DE_LECTURAS es el orden nuevo', () => {
    expect(ORDEN_DE_LECTURAS).toEqual(['Prospecto para la planilla', 'Leer encabezados de la planilla', 'Leer IDs de la planilla', BUSCAR, 'Decidir fila de la planilla']);
  });
  describe.each(FLUJOS)('%s', (ruta) => {
    const f = leer(ruta);
    it('Prospecto > Encabezados > IDs > Buscar teléfono > Decidir fila, y la búsqueda va conectada SOLO a Decidir fila', () => {
      for (let k = 0; k + 1 < ORDEN_DE_LECTURAS.length; k++) expect(hacia(f, ORDEN_DE_LECTURAS[k] as string), ORDEN_DE_LECTURAS[k]).toEqual([ORDEN_DE_LECTURAS[k + 1]]);
      expect(f['connections'][BUSCAR].main).toHaveLength(1);
    });
    it('la búsqueda corre una vez y toma el teléfono del prospecto por nombre', () => {
      const b = nodo(f, BUSCAR);
      expect(b['executeOnce']).toBe(true);
      expect(b['parameters']['filtersUI']['values'].map((v: J) => v['lookupValue'])).toEqual([`={{ ${TELEFONO_NUEVO} }}`, `={{ '+' + ${TELEFONO_NUEVO} }}`]);
    });
    it('el flujo entero no da hallazgos de esta regla', () => expect(deOrden(f)).toEqual([]));
  });
});

describe('NEGADA: hallazgosCrm rechaza lo que reabre la fila repetida', () => {
  const f = leer(FLUJOS[0] as string);
  it('el orden viejo (la búsqueda primera)', () => {
    const g = alOrdenViejo(f as never) as J;
    // Se vuelve al orden viejo SOLO en las conexiones; el resto del nodo queda como producción para que el único hallazgo sea el orden.
    nodo(g, BUSCAR)['executeOnce'] = true;
    for (const v of nodo(g, BUSCAR)['parameters']['filtersUI']['values'] as J[]) v['lookupValue'] = String(v['lookupValue']).replace('$json.telefono', TELEFONO_NUEVO);
    expect(hacia(g, 'Prospecto para la planilla')).toEqual([BUSCAR]);
    expect(deOrden(g).join(' ')).toMatch(/conectado solo a/);
  });
  it('una conexión de más desde la búsqueda', () => {
    const g = copia(f);
    g['connections'][BUSCAR].main[0].push({ node: 'Leer IDs de la planilla', type: 'main', index: 0 });
    expect(deOrden(g).join(' ')).toMatch(/conectado solo a/);
  });
  it('$json.telefono en el filtro (ya no recibe al prospecto)', () => {
    const g = copia(f);
    nodo(g, BUSCAR)['parameters']['filtersUI']['values'][0]['lookupValue'] = '={{ $json.telefono }}';
    expect(deOrden(g).join(' ')).toMatch(/correr una vez y tomar el telefono/);
    const h = copia(f);
    nodo(h, BUSCAR)['parameters']['filtersUI']['values'][1]['lookupValue'] = "={{ '+' + $json.telefono }}";
    expect(deOrden(h).join(' ')).toMatch(/correr una vez y tomar el telefono/);
  });
  it('sin executeOnce', () => {
    const g = copia(f);
    delete nodo(g, BUSCAR)['executeOnce'];
    expect(deOrden(g).join(' ')).toMatch(/correr una vez y tomar el telefono/);
  });
  it('contraprueba: el flujo de producción intacto no da hallazgos', () => expect(deOrden(f)).toEqual([]));
});

// ------------------------------------------------------------------------------------------------ la conversación en el arnés (Casa Bermejo)
const ID_PLANILLA = 'PlanillaDePruebaDeCasaBermejoParaElMiniCrm01';
const BASE = { planillaProspectosId: ID_PLANILLA, planillaProspectosHoja: 'Leads_CRM' };
const MAPA_REAL = (JSON.parse(readFileSync(raiz('admin/scripts/datos/casa-bermejo/casa-bermejo.json'), 'utf8')) as J)['crm'] as J;
const TITULOS: string[] = [...Object.values(MAPA_REAL['columnas'] as Record<string, J>), ...Object.values(MAPA_REAL['equipo'] as Record<string, J>)]
  .filter((c) => c['letra'] <= 'T').sort((a, b) => String(a['letra']).localeCompare(String(b['letra']))).map((c) => String(c['titulo']));
interface Planilla { dobles: Record<string, Doble>; agregadas: J[]; actualizadas: J[]; busquedas: string[] }
/** Una planilla de mentira cuya búsqueda responde según el teléfono que recibe YA EVALUADO (el `lookupValue` del primer filtro), como lo haría n8n. */
function planilla(conFilaDe: string | null): Planilla {
  const p: Planilla = { dobles: {}, agregadas: [], actualizadas: [], busquedas: [] };
  const previa: J = { ...Object.fromEntries(TITULOS.map((t) => [t, ''])), row_number: 7, 'ID Lead': 'LEAD-0900', 'Fecha Registro': '2026-10-01', 'Teléfono WhatsApp': conFilaDe, 'Clasificación': 'Frío', 'Estado Comercial': 'Sin seguimiento', 'Origen / Canal': 'Chatbot WhatsApp IA' };
  p.dobles[BUSCAR] = (ll) => {
    const tel = String((((ll.parametros['filtersUI'] as J)['values'] as J[])[0] ?? {})['lookupValue'] ?? '');
    p.busquedas.push(tel);
    return conFilaDe !== null && tel === conFilaDe ? [{ ...previa }] : [];
  };
  p.dobles['Leer IDs de la planilla'] = () => [{ row_number: 4, 'ID Lead': 'LEAD-1010' }];
  p.dobles['Leer encabezados de la planilla'] = () => [{ values: [TITULOS] }];
  p.dobles['Agregar fila'] = (ll) => { p.agregadas.push(ll.item); return {}; };
  p.dobles['Actualizar fila'] = (ll) => { p.actualizadas.push(ll.item); return {}; };
  return p;
}
const conversar = (pl: Planilla) => {
  const m = crearBase({ base: BASE });
  for (const [k, v] of Object.entries(pl.dobles)) m.dobles[k] = v;
  return hablar(m, ANA, mTexto('hola'));
};

describe('la conversación: la búsqueda por el teléfono nuevo decide entre actualizar y agregar', () => {
  it('el prospecto YA tiene fila: la búsqueda lo encuentra por la expresión nueva y ACTUALIZA esa fila (no agrega)', () => {
    const pl = planilla(ANA);
    const t = conversar(pl);
    expect(t.ejecutados.has('Decidir fila de la planilla')).toBe(true);
    expect(pl.busquedas).toEqual([ANA]);
    expect(pl.actualizadas).toHaveLength(1);
    expect(pl.agregadas).toHaveLength(0);
    expect((t.porNodo['Decidir fila de la planilla'] ?? [])[0]?.['accionPlanilla']).toBe('actualizar');
  });
  it('el prospecto NO tiene fila: AGREGA una (con el ID siguiente) y no actualiza', () => {
    const pl = planilla(null);
    const t = conversar(pl);
    expect(pl.busquedas).toEqual([ANA]);
    expect(pl.agregadas).toHaveLength(1);
    expect(pl.actualizadas).toHaveLength(0);
    expect(pl.agregadas[0]!['ID Lead']).toBe('LEAD-1011');
    expect((t.porNodo['Decidir fila de la planilla'] ?? [])[0]?.['accionPlanilla']).toBe('agregar');
  });
  it('NEGADO: la fila de OTRO teléfono no se toma por la del prospecto (la búsqueda sí recibe el teléfono, no vacío)', () => {
    const pl = planilla(['591', '9999', '9999'].join(''));
    conversar(pl);
    expect(pl.busquedas[0]).toBe(ANA);
    expect(pl.agregadas).toHaveLength(1);
    expect(pl.actualizadas).toHaveLength(0);
  });
});
