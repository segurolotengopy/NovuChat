/**
 * LA RED DE PARIDAD DE CASA BERMEJO (etapa E0b de su migración a la nueva arquitectura; meta cerrada en `PARIDAD.md`). Modelo: `../walisuma/paridad.test.ts`.
 *
 * Corre cada guion contra el flujo de ANTES (copia congelada de origin/main dc756498, 14/12/2026) y contra el de AHORA (el `casa-bermejo.json` del disco), con los mismos dobles y el mismo reloj, y compara
 * turno a turno lo que el cliente recibe, los avisos al comercio, lo que se reporta a la ingesta, las llamadas a servidores (catálogo, `pedirAliasArs`, `cotejarAliasArs`), las escrituras del miniCRM y la ficha.
 *
 * Esta suite dice, en este orden: (1) la copia congelada es la que se dice (sha256 fijo); (2) los guiones corren de verdad (cada uno con mensajes salientes) y ningún texto saliente dice «acreditado»;
 * (3) ANTES contra AHORA da 0 diferencias nuevas y 0 declaradas sin uso, y la corrida es determinista; (4) el comparador tiene DIENTES: tres mutaciones sembradas en una copia en memoria del AHORA
 * (un texto fijo, un botón y la moneda de un monto) lo hacen fallar; (5) la tabla de diferencias declaradas solo puede achicarse.
 */
import { sinProteccionNiAlerta } from '../../lib/reporte-entrante';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import type { Flujo } from '../../lib/flujo';
import { alOrdenViejo } from '../../modulos/crm/orden-de-lecturas';
import { hallazgosDeLaRafaga, NODOS_DE_LA_RAFAGA, quitarRafaga } from '../../../../Flujos/src/core/rafaga/rafaga.mjs';
// @ts-expect-error — el armador es un módulo .mjs sin tipos
import { OPCIONES_DE_LA_RAFAGA } from '../../../../Flujos/clientes/casa-bermejo/construir.mjs';
import { sinViaEnlace } from '../../lib/via-enlace-del-guardado';
import { PRODUCCION, sinElControl } from './mundo';
import {
  DIFERENCIAS_ANTERIORES, DIFERENCIAS_AUDITORIA_2312, DIFERENCIAS_CUERPO_DEL_MODELO, DIFERENCIAS_DECLARADAS, DIFERENCIAS_DOS_AVISOS, DIFERENCIAS_HAIKU, DIFERENCIAS_SILVANA_CODIGO, DIFERENCIAS_SILVANA_RECIBE, GUIONES, QR_POR_ENLACE, GUIONES_PENDIENTES, canonico, compararConDetalle, correrGuion, correrTodos, describirDiferencia,
  type DiferenciaDeclarada, type ResultadoGuion,
} from './paridad';

// ------------------------------------------------------------------------------------------------ las dos copias
const BYTES_CONGELADOS = readFileSync(new URL('../../fixtures/casa-bermejo.main-congelado-2026-12-14.json', import.meta.url));
/** El sha256 de `Flujos/clientes/casa-bermejo/casa-bermejo.json` en origin/main dc756498 (14/12/2026, 72 nodos, con la rama crm del miniCRM). La copia congelada NO se actualiza durante la migración. */
const SHA256_CONGELADO = '64412b1ccd9547d5b5653bd5ba5ecc3ce46fe0ab3f493a1069bdf227a4625d60';
const ANTES_F = JSON.parse(BYTES_CONGELADOS.toString('utf8')) as Flujo;
/** El flujo del disco SIN la ráfaga (tramo 3b, 18/12/2026): la ráfaga espera y consulta al servidor en cada texto, y eso cambia las llamadas y el reloj de TODOS los guiones por construcción; su conducta se prueba aparte (sección 6 de esta suite y `bateria-silvana-14.test.ts`, caso 14). El resto de la comparación es la de siempre. */
/** Deshace SOLO el nodo «Traer catálogo del otro mercado» (19/12/2026, excepción autorizada por Andres: +1 nodo para dar el precio en la otra moneda cuando el cliente la pide): lo quita y vuelve a conectar «Traer catálogo» con su destino de ANTES. Su conducta se prueba aparte (`catalogo-otro-mercado.test.ts`). */
const sinOtroMercado = (f: Flujo): Flujo => {
  const c = JSON.parse(JSON.stringify(f)) as Flujo;
  const NOMBRE = 'Traer catálogo del otro mercado';
  const conex = c.connections as Record<string, { main: { node: string; type: string; index: number }[][] }>;
  const destino = conex[NOMBRE]?.main[0] ?? [];
  c.nodes = c.nodes.filter((n) => n.name !== NOMBRE);
  delete conex[NOMBRE];
  if (conex['Traer catálogo'] && destino.length) conex['Traer catálogo'].main[0] = destino;
  return c;
};
/** Deshace SOLO los dos nodos de la ficha vigente del anuncio (24/12/2026): los quita y vuelve a conectar «¿Bajar medio?» (salida «no») con «Decidir turno». Su conducta se prueba aparte (`ficha-del-anuncio-flujo.test.ts`). En la variante sin ellos no hace nada. */
const sinFicha = (f: Flujo): Flujo => {
  const c = JSON.parse(JSON.stringify(f)) as Flujo;
  const [PREGUNTA, FICHA] = ['¿Pedir la ficha del anuncio?', 'Ficha del anuncio'] as const;
  const conex = c.connections as Record<string, { main: { node: string; type: string; index: number }[][] }>;
  const destino = conex[PREGUNTA]?.main[1]?.[0];
  if (!destino) return c;
  c.nodes = c.nodes.filter((n) => n.name !== PREGUNTA && n.name !== FICHA);
  delete conex[PREGUNTA];
  delete conex[FICHA];
  for (const salidas of Object.values(conex)) for (const lista of salidas.main ?? []) for (const d of lista ?? []) if (d.node === PREGUNTA) d.node = destino.node;
  return c;
};
// El control de respaldo (encendido el 26/12/2026, +7 nodos) también se quita: su conducta se prueba aparte (`control-de-respaldo-flujo.test.ts`).
const sinRafaga = (f: Flujo): Flujo => sinFicha(sinOtroMercado(quitarRafaga(sinElControl(f)) as Flujo));
/** Orden de Andres del 23/12/2026 (quitar el alias de pagos en Argentina): deshace SOLO su cambio de DATOS (los textos de Argentina vuelven a los de antes y `cobroPorAliasAr` se enciende) para que la red siga midiendo el CÓDIGO.
 * La conducta con el dato apagado y los textos nuevos se prueba en `argentina-pago-con-recepcion-23-12.test.ts`. Cada texto nuevo tiene que estar en «Config base»: si cambia, esto falla. */
const TEXTOS_DEL_23_12: [nuevo: string, antes: string][] = [
  ['  - Argentina: en Pesos Argentinos (ARS), con el total antes del despacho; el pago lo coordina recepción con el botón.',
    '  - Argentina: únicamente transferencia por alias en Pesos Argentinos (ARS).'],
  // 24/12/2026 (batería con Haiku real, CB-21): la línea de Argentina pasó a ser la frase dictada, que la red de pago afirmado deja pasar.
  ['    «Sobre el pago: por este chat no manejamos tarjeta, cuotas ni pago contra entrega. Trabajamos en pesos argentinos, únicamente con pago total confirmado antes del despacho, y lo coordina nuestro equipo de recepción.»',
    '  - Si el cliente pide pago contra entrega (pagar al recibir), crédito o cuotas, pago con tarjeta, adelanto parcial o compra mayorista, aclara con calidez que por el chat trabajamos con transferencia por alias, con pago total confirmado y ofrece derivarlo directamente con nuestro equipo de recepción para evaluar su caso.'],
  ['> ¡Sí! En Argentina el pago es en pesos argentinos, el total antes del despacho, y lo coordina recepción: al confirmar tu pedido te sale el botón para escribirle. Sobre el TCL 12.000 BTU Inverter, trae el kit completo con cañerías de cobre, es frío/calor y tiene Wi-Fi, pero la mano de obra de instalación no está incluida.',
    '> ¡Sí! En Argentina el pago es por transferencia con alias en pesos (pago total confirmado antes del despacho). Sobre el TCL 12.000 BTU Inverter, trae el kit completo con cañerías de cobre, es frío/calor y tiene Wi-Fi, pero la mano de obra de instalación no está incluida.'],
  ['El plazo para pagar este pedido ya venció.',
    'El plazo para pagar por alias de este pedido ya venció.'],
  ['Tu pago quedó en revisión de recepción.',
    'Tu pago por alias quedó en revisión de recepción.'],
  ['No pude abrir el pago de tu pedido.',
    'No pude abrir el pago por alias de tu pedido.'],
  ['Recibí una imagen que parece un comprobante; el pago en Argentina lo revisa recepción.',
    'Recibí una imagen que parece un comprobante, pero no tengo un pago por alias abierto a tu nombre.'],
  ['el pago lo coordina recepción, con el botón',
    'al confirmar te indico cómo pagar'],
  ['el pago lo coordina recepción, con el botón',
    'al confirmar le indico cómo pagar'],
  ['¡Sí! Para Argentina el pago es en pesos argentinos (ARS), el total antes del despacho, y lo coordina recepción: al confirmar el pedido te doy el botón para escribirle.',
    '¡Sí! Para Argentina el pago es por transferencia a alias en pesos argentinos (ARS), con pago total antes del despacho (apenas confirmes el pedido te paso los datos para pagar).'],
  ['¡Sí! Para Argentina el pago es en pesos argentinos (ARS), el total antes del despacho, y lo coordina recepción: al confirmar el pedido le doy el botón para escribirle.',
    '¡Sí! Para Argentina el pago es por transferencia a alias en pesos argentinos (ARS), con pago total antes del despacho (apenas confirme el pedido le paso los datos para pagar).'],
];
const conAliasEncendido = (f: Flujo): Flujo => {
  const c = JSON.parse(JSON.stringify(f)) as Flujo;
  const asignaciones = ((c.nodes.find((n) => n.name === 'Config base')!.parameters as Record<string, Record<string, unknown>>)['assignments']!['assignments']) as { name: string; value: unknown }[];
  const dato = asignaciones.find((x) => x.name === 'cobroPorAliasAr');
  if (dato?.value !== false) throw new Error('paridad: «cobroPorAliasAr» tiene que estar apagado en «Config base»');
  dato.value = true;
  for (const [nuevo, antes] of TEXTOS_DEL_23_12) {
    const x = asignaciones.find((a) => typeof a.value === 'string' && a.value.includes(JSON.stringify(nuevo).slice(1, -1)));
    if (!x) throw new Error('paridad: falta en «Config base» el texto del 23/12: ' + nuevo.slice(0, 60));
    x.value = (x.value as string).replace(JSON.stringify(nuevo).slice(1, -1), () => JSON.stringify(antes).slice(1, -1));
  }
  return c;
};
const AHORA_F: Flujo = conAliasEncendido(sinViaEnlace(sinRafaga(PRODUCCION)));

/** Deshace SOLO la cadena de Claude de la opción `modelo` (18/12/2026): quita «Preparar pedido (Conversar con el modelo)» y «Conversar con el modelo (Anthropic)», pone el nodo de Gemini de ANTES y vuelve a conectar su entrada. Lo demás queda como está. */
function alModeloViejo(f: Flujo, antes: Flujo): Flujo {
  const PREPARAR = 'Preparar pedido (Conversar con el modelo)';
  const HTTP = 'Conversar con el modelo (Anthropic)';
  const c = JSON.parse(JSON.stringify(f)) as Flujo;
  const viejo = antes.nodes.find((n) => n.name === 'Conversar con el modelo');
  if (!viejo) throw new Error('el ANTES no trae «Conversar con el modelo»');
  c.nodes = c.nodes.filter((n) => n.name !== PREPARAR && n.name !== HTTP).map((n) => (n.name === 'Conversar con el modelo' ? (JSON.parse(JSON.stringify(viejo)) as typeof n) : n));
  delete c.connections[PREPARAR];
  delete c.connections[HTTP];
  for (const salidas of Object.values(c.connections)) for (const lista of salidas['main'] ?? []) for (const d of lista ?? []) if (d.node === PREPARAR) d.node = 'Conversar con el modelo';
  return c;
}

/** Todos los textos de un valor JSON (cadenas), a cualquier profundidad. */
const cadenas = (v: unknown, salida: string[] = []): string[] => {
  if (typeof v === 'string') salida.push(v);
  else if (Array.isArray(v)) v.forEach((x) => cadenas(x, salida));
  else if (v !== null && typeof v === 'object') Object.values(v as Record<string, unknown>).forEach((x) => cadenas(x, salida));
  return salida;
};
/** Lo que el cliente y el comercio LEEN: el cuerpo completo de cada mensaje y de cada aviso enviado a Meta. */
const salientes = (r: ResultadoGuion): string[] => r.turnos.flatMap((t) => cadenas([t.mensajes, t.avisos]));
/** Las claves de `datosDelTenant` del manifiesto de Casa Bermejo (E2): las únicas asignaciones nuevas admitidas en «Config base». */
const DATOS_DEL_TENANT = ['esperaRafagaSeg', 'promptVoz', 'promptVozB', 'textos', 'derivacionIntros', 'motivosAviso', 'alertasCatalogo', 'departamentos', 'frases', 'frasesSalida', 'ficha', 'codigosDelPedido', 'redaccion', 'identidad', 'catalogoExterno', 'nombreYDocumento', 'entregaPorPasos', 'marcaParaNegacion', 'palabrasNoNombre', 'textoLibreParaTodos', 'cobroPorAliasAr', 'fichaDelAnuncio', 'vozDeConsola', 'ofrecimientoSinPase'];   // `marcaParaNegacion` y `palabrasNoNombre`: la negación implícita de ser una IA en el texto libre (compuerta 2 del #1371, 18/12/2026)
const NUNCA_ACREDITADO = /acreditad|verificad[oa] (el|tu|su) pago|recibimos (tu|su) pago/i;

let ANTES: ResultadoGuion[];
let AHORA: ResultadoGuion[];
/** 40 guiones contra dos flujos: unos 45 s en una máquina cargada (medido el 15/12/2026: 21,3 s el congelado y 21,9 s el del disco). El límite general (30 s por preparación, 20 s por prueba) no alcanza. */
const TIEMPO_MS = 180_000;
beforeAll(() => { ANTES = correrTodos(ANTES_F); AHORA = correrTodos(AHORA_F); }, TIEMPO_MS);

describe('1. la copia congelada es la que se dice', () => {
  it('su sha256 es el de origin/main dc756498 y tiene 72 nodos', () => {
    expect(createHash('sha256').update(BYTES_CONGELADOS).digest('hex')).toBe(SHA256_CONGELADO);
    expect(ANTES_F.nodes).toHaveLength(72);
  });
  // Byte a byte solo mientras ni el código embebido cambie (E2 en adelante) ni haya diferencias DECLARADAS (un reclamo con botón de Andres, §5); después, la red de paridad (§3) es la que gobierna.
  it('el `casa-bermejo.json` del DISCO es idéntico, byte a byte, a la copia congelada MIENTRAS el código de Casa Bermejo embebido no cambie; si cambia, solo difieren el código de los nodos y los datos NUEVOS de «Config base»', () => {
    const disco = readFileSync(new URL('../../../../Flujos/clientes/casa-bermejo/casa-bermejo.json', import.meta.url));
    if (disco.equals(BYTES_CONGELADOS)) {
      expect(createHash('sha256').update(disco).digest('hex')).toBe(SHA256_CONGELADO);
      return;
    }
    // El código embebido cambió: lo que garantiza que el cliente recibe lo mismo NO es la igualdad de bytes sino la comparación de los guiones (§3, 0 diferencias). Aquí solo se exige que el cambio sea ese y no otro:
    // mismos nodos, mismas conexiones y mismos parámetros, salvo el `jsCode` y las asignaciones de «Config base» (los datos del tenant que se mudan del código al archivo de datos).
    const sinCodigoNiDatos = (f: Flujo): unknown => JSON.parse(JSON.stringify({ ...f, nodes: f.nodes.map((n) => {
      const p = { ...(n.parameters as Record<string, unknown>) };
      delete p['jsCode'];
      if (n.name === 'Config base') delete p['assignments'];
      return { ...n, parameters: p };
    }) }));
    const ahoraF = JSON.parse(disco.toString('utf8')) as Flujo;
    // 17/12/2026: admite SOLO el nuevo orden de lecturas del miniCRM (conexiones de esos cuatro nodos, posición, executeOnce y los dos lookupValue); `alOrdenViejo` lo deshace y nada más.
    // 18/12/2026: sin los 4 nodos de la ráfaga (sección 6) y (Haiku 5.5) admitiendo SOLO la cadena de Claude en lugar de la llamada a Gemini (`alModeloViejo`).
    // 23/12/2026 (punto 7): el reporte saliente suma SOLO `pase` (contrato del servidor); `sinPase` quita esa sentencia y nada más.
    // 28/12/2026: `sinProteccionNiAlerta` quita SOLO el campo `riesgo` del reporte entrante y la alerta de envío incierto.
    const sinPase = (f: Flujo): Flujo => JSON.parse(JSON.stringify(f).split(' if (m.pase) r.pase = m.pase;').join('')) as Flujo;
    expect(sinCodigoNiDatos(alModeloViejo(alOrdenViejo(sinViaEnlace(sinRafaga(sinPase(sinProteccionNiAlerta(ahoraF))))), ANTES_F))).toEqual(sinCodigoNiDatos(ANTES_F));
    // «Config base»: cada asignación de ANTES sigue con el mismo nombre, tipo y valor; las únicas nuevas son los datos del tenant (`datosDelTenant` del manifiesto).
    const asignaciones = (f: Flujo): Record<string, unknown>[] => (((f.nodes.find((n) => n.name === 'Config base')!.parameters as Record<string, unknown>)['assignments'] as Record<string, unknown>)['assignments']) as Record<string, unknown>[];
    const sinId = (x: Record<string, unknown>): unknown => ({ name: x['name'], type: x['type'], value: x['value'] });
    const ahoraPorNombre = new Map(asignaciones(ahoraF).map((x) => [x['name'], x]));
    for (const x of asignaciones(ANTES_F)) expect(sinId(ahoraPorNombre.get(x['name']) ?? {}), String(x['name'])).toEqual(sinId(x));
    const antesNombres = new Set(asignaciones(ANTES_F).map((x) => x['name']));
    const nuevas = asignaciones(ahoraF).map((x) => String(x['name'])).filter((n) => !antesNombres.has(n)).sort();
    // 26/12/2026: además, el comercio propio que declara la vía de datos en vivo.
    // y el dato que enciende el control de respaldo.
    // 28/12/2026 (orden de Andres): las dos plantillas de los dos avisos al comercio, en PENDING; el 30/12/2026 Meta las aprobó (APPROVED).
    const DE_LOS_AVISOS: Record<string, string> = { avisoConsultaPlantilla: 'aviso_consulta_equipo', avisoConsultaEstado: 'APPROVED', avisoConfirmacionPlantilla: 'aviso_confirmacion_equipo', avisoConfirmacionEstado: 'APPROVED' };
    expect(nuevas).toEqual([...DATOS_DEL_TENANT, 'tenantId', 'controlDeRespaldo', ...Object.keys(DE_LOS_AVISOS)].sort());
    for (const [nombre, valor] of Object.entries(DE_LOS_AVISOS)) expect(ahoraPorNombre.get(nombre)?.['value'], nombre).toBe(valor);
    expect(ahoraPorNombre.get('controlDeRespaldo')?.['value']).toBe('true');
    expect(ahoraPorNombre.get('tenantId')?.['value']).toBe('casa-bermejo');
    expect(disco.equals(BYTES_CONGELADOS)).toBe(false);
  });
  it('lleva la rama crm del miniCRM (8 nodos) y el webhook «Carrito del catálogo»', () => {
    const nombres = ANTES_F.nodes.map((n) => n.name);
    for (const n of ['Prospecto para la planilla', 'Buscar teléfono en planilla', 'Leer IDs de la planilla', 'Leer encabezados de la planilla', 'Decidir fila de la planilla', '¿Acción de la planilla?', 'Agregar fila', 'Actualizar fila', 'Carrito del catálogo']) expect(nombres, n).toContain(n);
  });
});

describe('2. los guiones corren de verdad', () => {
  it('hay guiones, con nombres únicos, y ninguno figura también como pendiente', () => {
    expect(GUIONES.length).toBeGreaterThanOrEqual(24);
    const nombres = GUIONES.map((g) => g.nombre);
    expect(new Set(nombres).size).toBe(nombres.length);
    for (const p of GUIONES_PENDIENTES) { expect(p.porque.length, p.guion).toBeGreaterThan(40); expect(nombres, p.guion).not.toContain(p.guion); }
  });
  it('cada guion, sobre el ANTES, saca al menos un mensaje al cliente y ningún turno cae por un fallo ajeno al guion', () => {
    for (const g of ANTES) {
      expect(g.turnos.reduce((n, t) => n + t.mensajes.length, 0), g.guion).toBeGreaterThan(0);
      const fallos = g.turnos.filter((t) => t.fallo !== null).map((t) => JSON.stringify(t.fallo));
      // el único fallo esperado es el de «la red cae en el envío» (el cliente no recibe respuesta y el turno lo dice)
      if (g.guion !== 'fallas-del-modelo') expect(fallos, g.guion).toEqual([]);
      else expect(fallos).toHaveLength(1);
    }
  });
  it('cada guion con planilla escribe en el miniCRM y los demás no', () => {
    const crm = ANTES.find((g) => g.guion === 'miniCRM')!;
    expect(crm.turnos.reduce((n, t) => n + t.crm.length, 0)).toBeGreaterThanOrEqual(6);
    const nodos = new Set(crm.turnos.flatMap((t) => t.crm.map((e) => e['nodo'])));
    expect([...nodos].sort()).toEqual(['Actualizar fila', 'Agregar fila']);
    for (const g of ANTES.filter((x) => x.guion !== 'miniCRM')) expect(g.turnos.flatMap((t) => t.crm), g.guion).toEqual([]);
  });
  it('los guiones tocan los planes que anuncian (cobertura medida sobre el ANTES)', () => {
    const planes = new Set(ANTES.flatMap((g) => g.planes));
    for (const p of ['qr', 'qr_pendiente', 'comprobante', 'comprobante_pedir', 'derivar', 'pedido_sin_cobro', 'alias_texto', 'alias_cerrado', 'catalogo', 'ubicacion_tienda', 'grupo', 'baja', 'identidad', 'audio_fijo', 'imagen_otra', 'cortes', 'suspendido', 'uso_extendido', 'bloqueado', 'modelo']) expect(planes, p).toContain(p);
  });
  it('los guiones llaman a los servidores que la huella dice: eventos de la ingesta, pedirAliasArs, cotejarAliasArs y el catálogo', () => {
    const urls = ANTES.flatMap((g) => g.turnos.flatMap((t) => t.llamadas.map((l) => String(l['url']))));
    for (const fin of ['/pedirAliasArs', '/cotejarAliasArs']) expect(urls.some((u) => u.endsWith(fin)), fin).toBe(true);
    expect(ANTES.flatMap((g) => g.turnos.flatMap((t) => t.llamadas.map((l) => l['nodo'])))).toEqual(expect.arrayContaining(['Traer catálogo', 'Avisar al servidor', 'Cotejar en el servidor', 'Reportar mensaje (entrante)']));
  });
  it('NEGADO: ningún texto que reciben el cliente o el comercio dice «acreditado», «verificado el pago» ni «recibimos tu pago» (en ningún guion, ni ANTES ni AHORA)', () => {
    for (const lado of [ANTES, AHORA]) for (const g of lado) for (const x of salientes(g)) expect(x, g.guion).not.toMatch(NUNCA_ACREDITADO);
  });
  it('el comprobante que no coincide nombra TODAS las diferencias (cuenta, monto y fecha), sin pedir otro comprobante', () => {
    const g = AHORA.find((x) => x.guion === 'venta-bo-comprobantes')!;
    const textos = g.turnos.flatMap((t) => t.mensajes.map((m) => JSON.stringify(m['payload'])));
    const tres = textos.find((x) => x.includes('Veo estas diferencias con tu pedido'))!;
    expect(tres).toBeTruthy();
    expect(tres.indexOf('la cuenta de destino no es la del QR')).toBeGreaterThanOrEqual(0);
    expect(tres.indexOf('el comprobante dice 50 Bs')).toBeGreaterThan(tres.indexOf('la cuenta de destino no es la del QR'));
    expect(tres.indexOf('la fecha del comprobante es anterior')).toBeGreaterThan(tres.indexOf('el comprobante dice 50 Bs'));
    expect(tres).not.toMatch(/otro comprobante|env[ií]ame/i);
  });
});

describe('3. ANTES contra AHORA: 0 diferencias nuevas', () => {
  it('con todos los guiones, el flujo del disco da 0 diferencias nuevas y 0 declaradas sin uso', () => {
    const c = compararConDetalle(ANTES, AHORA, DIFERENCIAS_DECLARADAS);
    expect(c.nuevas.map(describirDiferencia), 'diferencias nuevas').toEqual([]);
    expect(c.sinUso, 'declaradas que ya no ocurren').toEqual([]);
  });
  it('la corrida es determinista: el ANTES contra sí mismo, corrido de nuevo, da 0 diferencias', () => {
    const otra = correrTodos(ANTES_F);
    expect(compararConDetalle(ANTES, otra, []).nuevas.map(describirDiferencia)).toEqual([]);
    expect(JSON.stringify(canonico(ANTES.map((g) => g.turnos)))).toBe(JSON.stringify(canonico(otra.map((g) => g.turnos))));
  }, TIEMPO_MS);
});

// ------------------------------------------------------------------------------------------------ dientes
/** Una copia en memoria del AHORA con UNA sustitución de texto en su JSON; falla si la sustitución no encuentra nada (una mutación que no muta no prueba nada). */
function mutar(buscado: string, cambio: string): Flujo {
  const texto = JSON.stringify(AHORA_F);
  expect(texto.split(buscado).length - 1, `la mutación «${buscado.slice(0, 40)}» tiene dónde caer`).toBeGreaterThan(0);
  return JSON.parse(texto.split(buscado).join(cambio)) as Flujo;
}
const guionesDe = (...nombres: string[]) => GUIONES.filter((g) => nombres.includes(g.nombre));
const diferenciasDe = (mutado: Flujo, ...nombres: string[]) => {
  const gs = guionesDe(...nombres);
  return compararConDetalle(ANTES.filter((a) => nombres.includes(a.guion)), gs.map((g) => correrGuion(mutado, g)), []).nuevas;
};

describe('4. el comparador tiene dientes (cada mutación sembrada en el AHORA lo hace fallar)', () => {
  it('cambiar un texto fijo saliente («Ya tienes un QR abierto por…») se detecta, en el turno y el campo del mensaje', () => {
    const d = diferenciasDe(mutar('Ya tienes un QR abierto por', 'Ya tienes un QR vigente por'), 'entrega-recojo-y-confirmo');
    expect(d.length).toBeGreaterThan(0);
    expect(d.some((x) => x.campo.startsWith('mensajes[0]'))).toBe(true);
  });
  it('quitar el botón «Corregir datos» del resumen se detecta', () => {
    const d = diferenciasDe(mutar(", { id: EP_ID_CORREGIR, title: vdDato('entregaPorPasos').titulos.corregir }]), reportado", ']), reportado'), 'venta-bo-valido');
    expect(d.length).toBeGreaterThan(0);
    expect(d.some((x) => x.campo.includes('buttons'))).toBe(true);
  });
  it('cambiar la moneda de los montos («Bs» por «BOB») se detecta en el aviso al comercio', () => {
    const d = diferenciasDe(mutar("'ARS ' : 'Bs '", "'ARS ' : 'BOB '"), 'venta-bo-valido');
    expect(d.length).toBeGreaterThan(0);
    expect(d.some((x) => x.campo.startsWith('avisos[0]'))).toBe(true);
  });
  it('y la misma mutación SÍ se descuenta si se declara (la declaración exige el porqué y quién la autorizó), pero no las demás', () => {
    const mutado = mutar('Ya tienes un QR abierto por', 'Ya tienes un QR vigente por');
    const g = guionesDe('entrega-recojo-y-confirmo');
    const sin = compararConDetalle(ANTES.filter((a) => a.guion === 'entrega-recojo-y-confirmo'), g.map((x) => correrGuion(mutado, x)), []);
    const declarada: DiferenciaDeclarada[] = sin.nuevas.map((d) => ({ guion: d.guion, turno: d.turno, campo: d.campo, porque: 'prueba de la tabla', autorizadoPor: 'la prueba' }));
    const con = compararConDetalle(ANTES.filter((a) => a.guion === 'entrega-recojo-y-confirmo'), g.map((x) => correrGuion(mutado, x)), declarada);
    expect(con.nuevas).toEqual([]);
    expect(con.sinUso).toEqual([]);
    expect(compararConDetalle(ANTES.filter((a) => a.guion === 'entrega-recojo-y-confirmo'), g.map((x) => correrGuion(mutado, x)), [{ ...declarada[0]!, guion: 'otro-guion' }]).nuevas.length).toBeGreaterThan(0);
  });
});

describe('5. la tabla de diferencias declaradas solo puede achicarse', () => {
  it('hoy tiene la fila del reclamo del nombre (14/12) y las de los reclamos de la auditoría (15/12), y cada fila exige guion, turno, campo, porqué y quién la autorizó', () => {
    // E5/E6 (integrador, 18/12/2026): a las filas de antes se suman las del prompt nuevo de Silvana (agente H: solo `systemInstruction`, turno «*») y las de los ajustes del nodo «Decidir turno» (agente F).
    const delPrompt = DIFERENCIAS_ANTERIORES.filter((d) => d.porque.startsWith('Prompt nuevo de Silvana'));
    expect(delPrompt).toHaveLength(31);   // 63 − 32: con Haiku 5.5 (18/12/2026) las filas `modelo[0].systemInstruction` ya no ocurren y las cubre `DIFERENCIAS_HAIKU`; quedan las `llamadas[N].cuerpo.systemInstruction`
    for (const d of delPrompt) { expect(d.turno).toBe('*'); expect(d.campo).toMatch(/^llamadas\[\d+\]\.cuerpo\.systemInstruction$/); }
    const deF = DIFERENCIAS_ANTERIORES.filter((d) => /^(?:Ajuste de Silvana n\.º [25],|«Persona real»)/.test(d.porque));
    expect(deF).toHaveLength(12);   // − 3 del n.º 5 en b13 (ingesta, mensajes, estado): compuerta «solo números de prueba», 19/12/2026   // agente F (18/12/2026): n.º 2, n.º 5 y «persona real» (17, menos 2 que la variante amplia de la identidad, del integrador, dejó sin uso)
    const silvanaPrevalece = DIFERENCIAS_ANTERIORES.filter((d) => d.porque.startsWith('Casos 3 y 4 de Silvana n.º 5'));
    expect(silvanaPrevalece).toHaveLength(4);
    for (const d of silvanaPrevalece) expect(['llamadas', 'modelo']).toContain(d.campo);   // solo la llamada al modelo: los mensajes son los de antes (la red del código)   // integrador (18/12/2026): «¿tienen X?» de algo que no figura va al modelo (orden de Andres, «Silvana prevalece»)
    const compuerta2 = DIFERENCIAS_ANTERIORES.filter((d) => d.porque.startsWith('Compuerta 2 del #1371'));
    expect(compuerta2).toEqual([]);   // compuerta «solo números de prueba» (19/12/2026): los guiones de paridad no son teléfonos de prueba; la compuerta 2 ya no difiere de main   // la promesa de gestión pasa con recepción: solo ese turno
    const DE_ANTES = DIFERENCIAS_ANTERIORES.filter((d) => !delPrompt.includes(d) && !deF.includes(d) && !silvanaPrevalece.includes(d) && !compuerta2.includes(d));
    // Reclamos de la auditoría (botones e instrucción de Andres del 15/12/2026): un guion nuevo por punto, más «derivacion-por-motivo» (B13, segundo caso: el corporativo abre la ventana; decisión directa del 15/12).
    expect([...new Set(DE_ANTES.map((d) => d.guion))].sort()).toEqual(['consultas-confianza-b15', 'consultas-envios-b9', 'corporativo-abre-ventana-b13', 'derivacion-por-motivo', 'destino-unico-b19', 'especificaciones-b11', 'estado-del-pedido-b20', 'moneda-del-carrito-b18', 'nombre-pedido-sin-bucle-14-12', 'pregunta-en-datos-b4', 'qr-abierto-anular-b3a', 'qr-abierto-consulta-b3b', 'recojo-limpia-destino-b8a', 'sitio-reemplaza-armado-b8b', 'texto-del-modelo-b5-b6', 'varios-productos-b10']);
    expect(DE_ANTES).toHaveLength(4 + 79);   // − 1 de B3a (`avisos`): botón de Andres del 18/12/2026, «Anula el asistente» (agente F)
    // De los guiones que ya existían, solo «derivacion-por-motivo» cambia, y solo en el estado final (derivadoMs).
    expect(DE_ANTES.filter((d) => d.guion === 'derivacion-por-motivo').map((d) => `${d.turno}·${d.campo}`)).toEqual(['final·estado']);
    for (const d of DIFERENCIAS_ANTERIORES) { expect(d.porque.length).toBeGreaterThan(20); expect(d.autorizadoPor.length).toBeGreaterThan(3); expect(GUIONES.map((g) => g.nombre)).toContain(d.guion); }
  });
  it('los ajustes de Silvana n.º 6 y n.º 2 (18/12/2026) declaran SOLO el cuerpo del modelo (`llamadas` y `modelo`), en 130 turnos, y nada de lo que reciben el cliente o el comercio', () => {
    expect(DIFERENCIAS_CUERPO_DEL_MODELO).toHaveLength(130 * 2);
    expect(DIFERENCIAS_DECLARADAS).toHaveLength(DIFERENCIAS_ANTERIORES.length + DIFERENCIAS_CUERPO_DEL_MODELO.length + DIFERENCIAS_HAIKU.length + DIFERENCIAS_SILVANA_CODIGO.length + DIFERENCIAS_SILVANA_RECIBE.length + DIFERENCIAS_AUDITORIA_2312.length + QR_POR_ENLACE.length + DIFERENCIAS_DOS_AVISOS.length);
    for (const d of DIFERENCIAS_DOS_AVISOS) expect(d.campo).toMatch(/^(avisos\[\d+\]\.payload|llamadas\[\d+\]\.cuerpo)\.(template|text)$/);   // solo el aviso al comercio y la llamada que lo envía
    expect(DIFERENCIAS_SILVANA_RECIBE).toHaveLength(24);   // batería de Silvana CB-34: «Recibe:» en el resumen de Argentina (12 turnos × 2 campos)
    expect(DIFERENCIAS_SILVANA_CODIGO).toHaveLength(0);   // el saludo del Live solo sale con señal del Live: sin diferencias del grupo
    expect([...new Set(DIFERENCIAS_CUERPO_DEL_MODELO.map((d) => d.campo))].sort()).toEqual(['llamadas', 'modelo']);
    for (const d of DIFERENCIAS_CUERPO_DEL_MODELO) { expect(typeof d.turno).toBe('number'); expect(d.porque).toMatch(/Ajuste de Silvana n\.º 6 y n\.º 2, botón de Andres 17\/12\/2026/); expect(GUIONES.map((g) => g.nombre)).toContain(d.guion); }
  });
  it('Claude Haiku 5.5 (18/12/2026, orden de Andres) declara SOLO la llamada al modelo (`llamadas` y `modelo`), en los mismos 130 turnos, con su motivo y su autor, y nada de lo que reciben el cliente o el comercio', () => {
    expect(DIFERENCIAS_HAIKU).toHaveLength(130 * 2);
    expect([...new Set(DIFERENCIAS_HAIKU.map((d) => d.campo))].sort()).toEqual(['llamadas', 'modelo']);
    for (const d of DIFERENCIAS_HAIKU) { expect(typeof d.turno).toBe('number'); expect(d.porque).toMatch(/^Haiku 5\.5, orden de Andres 18\/12\/2026/); expect(d.autorizadoPor).toMatch(/Andres, orden del 18\/12\/2026/); expect(GUIONES.map((g) => g.nombre)).toContain(d.guion); }
    expect(new Set(DIFERENCIAS_HAIKU.map((d) => `${d.guion}|${d.turno}`))).toEqual(new Set(DIFERENCIAS_CUERPO_DEL_MODELO.map((d) => `${d.guion}|${d.turno}`)));
  });
  it('NEGADO: una declarada que NO ocurre se delata como «sin uso» (la tabla no puede acumular filas muertas)', () => {
    const c = compararConDetalle(ANTES, AHORA, [{ guion: 'venta-bo-valido', turno: 1, campo: 'mensajes[0].payload.text.body', porque: 'prueba de una fila muerta de la tabla', autorizadoPor: 'la prueba' }]);
    expect(c.sinUso).toHaveLength(1);
  });
});

describe('6. la ráfaga (tramo 3b, 18/12/2026) se declara aparte: es la única diferencia estructural y se quita limpia', () => {
  it('el flujo del disco lleva los 4 nodos de la ráfaga, sin hallazgos, y quitarla devuelve los 76 nodos (los 72 de la copia congelada más los 2 de Claude Haiku 5.5, sección HAIKU, y los 2 de la vía «enlace» del QR, 22/12/2026)', () => {
    const nombres = PRODUCCION.nodes.map((n) => n.name);
    for (const n of NODOS_DE_LA_RAFAGA as string[]) expect(nombres, n).toContain(n);
    // Con las mismas opciones con que lo arma `construir.mjs` (sin ellas la pieza común no termina: anotado para el revisor).
    expect(hallazgosDeLaRafaga(PRODUCCION, { exigir: true, campos: OPCIONES_DE_LA_RAFAGA.campos, fuente: OPCIONES_DE_LA_RAFAGA.fuente, consumidor: OPCIONES_DE_LA_RAFAGA.consumidor })).toEqual([]);
    expect(sinRafaga(PRODUCCION).nodes).toHaveLength(76);
    expect(PRODUCCION.nodes).toHaveLength(90);   // + los 7 del control de respaldo (26/12/2026), + los dos de la ficha del anuncio (24/12/2026) y + «Traer catálogo del otro mercado» (19/12/2026), que `sinRafaga` también deshace
  });
});

describe('7. el QR por enlace (22/12/2026): la declaración es angosta', () => {
  const imagenDelQr = (g: ResultadoGuion[], nombre: string, t: number): Record<string, unknown> => (((g.find((x) => x.guion === nombre)!.turnos[t - 1]!.mensajes[1] as Record<string, unknown>)['payload'] as Record<string, unknown>)['image']) as Record<string, unknown>;
  const nuevas = (g: ResultadoGuion[]): string[] => compararConDetalle(ANTES, g, DIFERENCIAS_DECLARADAS).nuevas.map((d) => `${d.guion}·${d.turno}·${d.campo}`);
  it('lo declarado es SOLO la referencia al QR (image.id y image.link), autorizado por Andres, y el AHORA la cambia de verdad (id → link)', () => {
    expect(QR_POR_ENLACE.length).toBeGreaterThan(0);
    for (const d of QR_POR_ENLACE) {
      expect(d.campo, d.guion).toMatch(/^(mensajes\[1\]\.payload|llamadas\[\d+\]\.cuerpo)\.image\.(id|link)$/);
      expect(d.autorizadoPor).toBe('Andres (botón, 22/12/2026)');
    }
    expect(imagenDelQr(ANTES, 'venta-bo-valido', 5)['id']).toBe('media-qr-1');
    expect(imagenDelQr(AHORA, 'venta-bo-valido', 5)['link']).toBe('https://us-east1-demo-novuchat-pruebas.cloudfunctions.net/imagenDeCobro?f=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    expect(imagenDelQr(AHORA, 'venta-bo-valido', 5)['id']).toBeUndefined();
  });
  it('NEGADO: una diferencia distinta de la declarada sigue haciendo fallar la paridad (otra hoja del mismo mensaje, otro guion)', () => {
    expect(nuevas(AHORA)).toEqual([]);
    const x = JSON.parse(JSON.stringify(AHORA)) as ResultadoGuion[];
    imagenDelQr(x, 'venta-bo-valido', 5)['caption'] = 'otro pie';
    expect(nuevas(x)).toEqual(['venta-bo-valido·5·mensajes[1].payload.image.caption']);
    const y = JSON.parse(JSON.stringify(AHORA)) as ResultadoGuion[];
    (y.find((g) => g.guion === 'medios')!.turnos[0]!.mensajes[0] as Record<string, unknown>)['payload'] = { type: 'image', image: { link: 'https://x.example.com/otro.png' } };
    expect(nuevas(y).length).toBeGreaterThan(0);
  });
  it('sin la declaración, la referencia al QR sí es una diferencia (la declaración hace algo y cada fila ocurre)', () => {
    const c = compararConDetalle(ANTES, AHORA, DIFERENCIAS_DECLARADAS.filter((d) => !QR_POR_ENLACE.includes(d)));
    expect(c.nuevas.length).toBe(QR_POR_ENLACE.length);
    expect(c.nuevas.every((d) => /image\.(id|link)$/.test(d.campo))).toBe(true);
  });
});
