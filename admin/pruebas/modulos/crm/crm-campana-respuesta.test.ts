/**
 * miniCRM: la respuesta «Sí»/«No» a la campaña saliente se escribe sola en la planilla (PR-1 del plan campaña → miniCRM, 30/11/2026).
 *
 *   · el bloque opcional `crm.campanaSaliente` del mapa: contrato exacto en `novuchat.json`, validador y letras `bot: false` (nunca en el rango que se lee: A3:J);
 *   · `crmDecidirFila`: con la señal CONFIRMADA (`campanaResultado` 'si'|'no') escribe P y Q en TODAS las filas del teléfono; `soloCampana` nunca agrega fila;
 *     sin el bloque, la salida es idéntica a la de hoy;
 *   · `nodo-prospecto`: toma la señal de la respuesta de la ingesta (`campanaSaliente.resultado`), no de lo que dijo el cliente;
 *   · `nodo-releer-antes-de-agregar`: descarta los items `campana` (ya los emitió «Decidir fila»).
 * Mensajes por conversación: 0 (escribir en la hoja no envía WhatsApp). Nodos del chat: 78 (+0), sin los 4 de la cadena de Anthropic del core.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { compileFunction } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GLOBALES_FUERA_DEL_SANDBOX } from '../../lib/flujo.ts';
// @ts-expect-error módulo .mjs sin tipos
import { NODOS_DEL_MODELO_CLAUDE } from '../../../../Flujos/src/core/modelo/modelo.mjs';
import { inyectarMapa, validarMapaCrm } from '../../../../Flujos/src/modulos/crm/construir-crm.mjs';

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = join(AQUI, '..', '..', '..', '..');
const leer = (r: string) => readFileSync(join(RAIZ, 'Flujos', 'src', 'modulos', r), 'utf8');
type J = Record<string, unknown>;
type Item = { json: J; error?: unknown };
const clonar = <T,>(o: T): T => JSON.parse(JSON.stringify(o));

const DATOS = JSON.parse(readFileSync(join(RAIZ, 'admin', 'scripts', 'datos', 'chat-novuchat', 'novuchat.json'), 'utf8'));
const MAPA_CON: J & { campanaSaliente: J } = DATOS.crm;
const MAPA_SIN: J = (() => { const m = clonar(DATOS.crm); delete m.campanaSaliente; return m; })();

const CRM = leer('crm/crm.js');
const ADAPTADOR = leer('captacion/crm-captacion.js');
const NODO_PROSPECTO = leer('crm/nodo-prospecto.js');
const NODO_RELEER = leer('crm/nodo-releer-antes-de-agregar.js');
const modulo = (mapa: J) => compileFunction(`${inyectarMapa(CRM, mapa)}\n${ADAPTADOR}\nreturn { crmDecidirFila, crmEncabezadosEsperados, crmEncabezadosCola, capCalificar, capResumir, CAP_PRIORIDAD };`, [])();

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function correr(codigo: string, entrada: Item[], nodos: Record<string, Item[] | 'falla'> = {}): any {
  const $ = (n: string) => {
    const s = nodos[n];
    if (!s || s === 'falla') throw new Error(`nodo sin ejecutar: ${n}`);
    return { all: () => s, first: () => s[0] };
  };
  const $input = { all: () => entrada, first: () => entrada[0] };
  const nodo = compileFunction(codigo, ['$input', '$', ...GLOBALES_FUERA_DEL_SANDBOX]);
  return nodo($input, $, ...GLOBALES_FUERA_DEL_SANDBOX.map(() => undefined));
}

const AHORA = Date.UTC(2026, 10, 30, 15, 0, 0); // 11:00 en La Paz
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(AHORA); });
afterEach(() => { vi.useRealTimers(); });

const TEL = ['59', '17', '000', '001'].join('');
const OTRO = ['59', '17', '000', '002'].join('');
const TITULOS = ['ID Lead', 'Fecha Registro', 'Nombre y Apellido', 'Empresa / Cliente', 'Teléfono WhatsApp', 'Rubro', 'Etapa Funnel', 'Origen / Canal', 'Calificación IA', 'Resumen Chatbot IA'];
const fila = (n: number, tel: string, extra: J = {}): Item => ({ json: { row_number: n, ...Object.fromEntries(TITULOS.map((t) => [t, ''])), 'Teléfono WhatsApp': tel, ...extra } });
const P = 'Campaña: resultado';
const Q = 'Campaña: fecha de respuesta';
const QUIEN = '2026-11-30 11:00';

function decidir(mapa: J, prospectos: J[], busqueda: Item[], ids: Item[] = [{ json: { row_number: 2, 'ID Lead': 'LEAD-1003' } }]): J[] {
  const M = modulo(mapa);
  const r = M.crmDecidirFila({ prospectos: prospectos.map((json) => ({ json })), busqueda, lecturaIds: ids, mapa: clonar(mapa), adaptador: { calificar: M.capCalificar, resumir: M.capResumir, prioridad: M.CAP_PRIORIDAD }, ahoraMs: Date.now() });
  return r.map((x: Item) => x.json);
}
const campana = (r: J[]) => r.filter((x) => x.veredictoPlanilla === 'campana');

describe('el bloque `crm.campanaSaliente`: contrato y validador', () => {
  it('novuchat.json trae el bloque EXACTO del contrato y es válido', () => {
    const c = MAPA_CON.campanaSaliente as { columnas: Record<string, { letra: string; titulo: string }>; resultados: J };
    expect(Object.fromEntries(Object.entries(c.columnas).map(([k, v]) => [k, `${v.letra}|${v.titulo}`]))).toEqual({
      fechaEnvio: 'O|Campaña: fecha de envío', resultado: 'P|Campaña: resultado', fechaRespuesta: 'Q|Campaña: fecha de respuesta', nombre: 'R|Campaña: nombre' });
    expect(c.resultados).toMatchObject({ si: 'Enviado: Sí, contáctenme', no: 'Enviado: No, gracias', sinRespuesta: 'Enviado: Sin respuesta', pendiente: 'Pendiente de envío', rechazado: 'No enviado: rechazado por Meta' });
    expect(Object.keys((c.resultados as { noEnviado: J }).noEnviado)).toHaveLength(13);
    expect(validarMapaCrm(MAPA_CON)).toEqual([]);
    expect(validarMapaCrm(MAPA_SIN)).toEqual([]);
  });
  it('NEGADO: letra repetida, título repetido, columna que falta, campo ajeno y texto con fórmula se rechazan', () => {
    const malo = (f: (m: J & { campanaSaliente: { columnas: Record<string, { letra: string; titulo: string }>; resultados: Record<string, unknown> } }) => void) => { const m = clonar(MAPA_CON) as never; f(m); return validarMapaCrm(m).join(' | '); };
    expect(malo((m) => { m.campanaSaliente.columnas['nombre']!.letra = 'P'; })).toMatch(/la letra P ya la usa/);
    expect(malo((m) => { m.campanaSaliente.columnas['nombre']!.letra = 'N'; })).toMatch(/la letra N ya la usa/); // pisaría la próxima acción del equipo
    expect(malo((m) => { m.campanaSaliente.columnas['nombre']!.titulo = 'Responsable Comercial'; })).toMatch(/el titulo se repite/);
    expect(malo((m) => { delete m.campanaSaliente.columnas.resultado; })).toMatch(/falta campanaSaliente.columnas.resultado/);
    expect(malo((m) => { m.campanaSaliente.columnas.otra = { letra: 'S', titulo: 'x' }; })).toMatch(/otra no es una columna de campana/);
    expect(malo((m) => { m.campanaSaliente.resultados.si = '=cmd'; })).toMatch(/resultados.si no es un texto valido/);
    expect(malo((m) => { delete m.campanaSaliente.resultados.no; })).toMatch(/resultados.no no es un texto valido/);
    expect(malo((m) => { m.campanaSaliente.resultados.raro = 'x'; })).toMatch(/resultados.raro no es un resultado/);
    expect(malo((m) => { m.campanaSaliente.resultados.noEnviado = { raro: 'x' }; })).toMatch(/noEnviado.raro no es un motivo/);
    expect(malo((m) => { m.campanaSaliente.columnas['nombre']!.letra = 'T'; })).toMatch(/la columna R cae dentro del rango/);
    expect(validarMapaCrm({ ...clonar(MAPA_CON), campanaSaliente: 'x' }).join(' ')).toMatch(/campanaSaliente debe ser un objeto/);
  });
  it('las letras O–R son del equipo (`bot: false`): el rango que se lee sigue siendo A3:J y los encabezados esperados no cambian', () => {
    const con = modulo(MAPA_CON); const sin = modulo(MAPA_SIN);
    expect(con.crmEncabezadosEsperados(MAPA_CON)).toEqual(sin.crmEncabezadosEsperados(MAPA_SIN));
    expect(con.crmEncabezadosEsperados(MAPA_CON)).toEqual(TITULOS);
    expect(con.crmEncabezadosCola(MAPA_CON)).toEqual([...sin.crmEncabezadosCola(MAPA_SIN), 'Campaña: fecha de envío', P, Q, 'Campaña: nombre']);
    // El flujo ARMADO del chat: 80 nodos (+2 de la ficha del anuncio, sin los 4 del modelo de Claude), el rango de lectura sigue en A3:J y el mapa inyectado lleva el bloque.
    const armado = JSON.parse(readFileSync(join(RAIZ, 'Flujos', 'clientes', 'novuchat', 'chat-novuchat.novuchat.json'), 'utf8')) as { nodes: Array<{ name: string; parameters: { jsCode?: string; options?: { dataLocationOnSheet?: { values: { range: string } } } } }> };
    expect(armado.nodes.filter((n) => !NODOS_DEL_MODELO_CLAUDE.includes(n.name))).toHaveLength(80); // (sin los 4 de la cadena de Anthropic del core)
    expect(armado.nodes.find((n) => n.name === 'Buscar teléfono en planilla')?.parameters.options?.dataLocationOnSheet?.values.range).toBe('A3:J');
    expect(armado.nodes.find((n) => n.name === 'Releer teléfono antes de agregar')?.parameters.options?.dataLocationOnSheet?.values.range).toBe('A3:J');
    const conMapa = armado.nodes.filter((n) => (n.parameters.jsCode ?? '').includes('const CRM_MAPA = {'));
    expect(conMapa.length).toBeGreaterThan(0);
    for (const n of conMapa) expect(n.parameters.jsCode).toContain('"campanaSaliente":{"columnas"');
  });
  it('el bot no puede declarar una columna de campaña como suya (`columnas.fechaEnvio` se rechaza)', () => {
    const m = clonar(MAPA_CON); (m.columnas as J).fechaEnvio = { letra: 'O', titulo: 'x' };
    expect(validarMapaCrm(m).join(' ')).toMatch(/«fechaEnvio» no es una columna del bot/);
  });
});

describe('`crmDecidirFila`: la señal confirmada se escribe en TODAS las filas del teléfono', () => {
  const dos = [fila(5, TEL, { 'Nombre y Apellido': 'Ana' }), fila(9, TEL, { 'Nombre y Apellido': 'Ana' }), fila(7, OTRO)];
  it('«No» solo: un item por fila del teléfono (P y Q), nunca una fila nueva ni las de otro teléfono', () => {
    const r = decidir(MAPA_CON, [{ telefono: TEL, soloCampana: true, campanaResultado: 'no', campanaRespuestaMs: AHORA, senales: {} }], dos);
    expect(r).toEqual([
      { accionPlanilla: 'actualizar', veredictoPlanilla: 'campana', row_number: 7, [P]: 'Enviado: No, gracias', [Q]: QUIEN },
      { accionPlanilla: 'actualizar', veredictoPlanilla: 'campana', row_number: 11, [P]: 'Enviado: No, gracias', [Q]: QUIEN },
    ]);
    expect(r.some((x) => x.accionPlanilla === 'agregar')).toBe(false);
  });
  it('NEGADO: `soloCampana` sin filas del teléfono no agrega nada (ni fila ni celdas)', () => {
    for (const bus of [[], [fila(7, OTRO)]]) {
      const r = decidir(MAPA_CON, [{ telefono: TEL, soloCampana: true, campanaResultado: 'no', senales: {} }], bus);
      expect(r).toEqual([{ accionPlanilla: 'nada', veredictoPlanilla: 'campana_sin_fila' }]);
    }
    const r = decidir(MAPA_CON, [{ telefono: TEL, soloCampana: true, campanaResultado: 'si', senales: {} }], [], []);
    expect(r.map((x) => x.accionPlanilla)).toEqual(['nada']);
  });
  it('NEGADO: nunca se escribe una columna del equipo ni la de envío ni la de nombre de campaña', () => {
    const r = decidir(MAPA_CON, [{ telefono: TEL, soloCampana: true, campanaResultado: 'si', campanaRespuestaMs: AHORA, senales: {} }], dos);
    const prohibidas = ['Valor Estimado ($)', 'Próxima Acción / Fecha', 'Estado Comercial', 'Responsable Comercial', 'Campaña: fecha de envío', 'Campaña: nombre'];
    for (const x of r) for (const k of prohibidas) expect(x).not.toHaveProperty(k);
    expect(r.every((x) => Object.keys(x).sort().join() === ['accionPlanilla', 'veredictoPlanilla', 'row_number', P, Q].sort().join())).toBe(true);
    expect(r[0]).toHaveProperty(P, 'Enviado: Sí, contáctenme');
  });
  it('«Sí» con ficha: el item normal actualiza lo suyo y se suma un item de campaña por cada fila del teléfono', () => {
    const r = decidir(MAPA_CON, [{ telefono: TEL, nombre: 'Ana María', senales: {}, campanaSaliente: true, campanaResultado: 'si', campanaRespuestaMs: AHORA }], dos);
    expect(campana(r)).toHaveLength(2);
    expect(r.filter((x) => x.veredictoPlanilla === 'actualizar')).toHaveLength(1);
    expect(r.filter((x) => x.veredictoPlanilla === 'actualizar')[0]).not.toHaveProperty(P);
  });
  it('«Sí» que abre fila nueva: la fila lleva P y Q, y las filas anteriores del teléfono reciben su item', () => {
    const vieja = fila(5, TEL, { 'Nombre y Apellido': 'Ana' });
    const mapa = { ...clonar(MAPA_CON), alCrear: { ...(MAPA_CON.alCrear as J), fechaConHora: true } };
    const r = decidir(mapa, [{ telefono: TEL, nombre: 'Ana', senales: {}, conversacionDesdeMs: AHORA, campanaSaliente: true, campanaResultado: 'si', campanaRespuestaMs: AHORA }], [vieja]);
    const nueva = r.find((x) => x.accionPlanilla === 'agregar') as J;
    expect(nueva[P]).toBe('Enviado: Sí, contáctenme');
    expect(nueva[Q]).toBe("'" + QUIEN);
    expect(campana(r).map((x) => x.row_number)).toEqual([7]);
  });
  it('NEGADO: solo cuenta la señal exacta (`si` o `no`); cualquier otra no escribe nada', () => {
    for (const v of ['respuesta', 'baja', 'SI', 'Sí', true, 1, null, undefined, '']) {
      const r = decidir(MAPA_CON, [{ telefono: TEL, soloCampana: true, campanaResultado: v, senales: {} }], dos);
      expect(campana(r)).toHaveLength(0);
    }
    const sinSenal = decidir(MAPA_CON, [{ telefono: TEL, nombre: 'Ana', senales: {}, campanaResultado: 'quizas' }], dos);
    expect(campana(sinSenal)).toHaveLength(0);
  });
  it('SIN el bloque, la salida es idéntica a la de hoy (con o sin la señal) y `soloCampana` no escribe', () => {
    const base = { telefono: TEL, nombre: 'Ana María', senales: { pidioUbicacion: true }, conversacionDesdeMs: AHORA };
    for (const bus of [dos, []]) {
      const sin = decidir(MAPA_SIN, [base], bus);
      expect(decidir(MAPA_SIN, [{ ...base, campanaResultado: 'si', campanaRespuestaMs: AHORA }], bus)).toEqual(sin);
      expect(decidir(MAPA_SIN, [{ ...base, campanaResultado: 'no' }], bus)).toEqual(sin);
      // y con el bloque, un prospecto SIN señal sale igual que sin él
      expect(decidir(MAPA_CON, [base], bus)).toEqual(sin);
    }
    expect(decidir(MAPA_SIN, [{ telefono: TEL, soloCampana: true, campanaResultado: 'no', senales: {} }], dos)).toEqual([{ accionPlanilla: 'nada', veredictoPlanilla: 'campana_no_declarada' }]);
  });
  it('una falla de lectura de Google no escribe nada de campaña (cierra en falla)', () => {
    const r = decidir(MAPA_CON, [{ telefono: TEL, soloCampana: true, campanaResultado: 'no', senales: {} }], [{ json: { error: { name: 'NodeApiError', httpCode: '403' } }, error: {} }]);
    expect(r).toHaveLength(1);
    expect(String(r[0]?.['veredictoPlanilla'])).toMatch(/^no_leida/);
  });
});

describe('`nodo-prospecto`: la señal sale de la respuesta de la ingesta', () => {
  const CODIGO = [inyectarMapa(CRM, MAPA_CON), NODO_PROSPECTO].join('\n');
  const SIN_BLOQUE = [inyectarMapa(CRM, MAPA_SIN), NODO_PROSPECTO].join('\n');
  const reporte = (campanaSaliente?: J, atencion: J = { conversacionDesde: new Date(AHORA - 3600_000).toISOString().slice(0, 19) + 'Z', conversacionNueva: false }): Item => ({ json: { body: { atencion, ...(campanaSaliente ? { campanaSaliente } : {}) } } });
  const nodos = (rep: Item | 'falla', extra: Record<string, Item[]> = {}): Record<string, Item[] | 'falla'> => ({
    'Traer configuración': [{ json: { body: { crm: { activo: true } } } }], 'Reportar mensaje (entrante)': rep === 'falla' ? 'falla' : [rep],
    'Normalizar entrada': [{ json: { from: TEL } }], 'Config del negocio': [{ json: { planillaProspectosId: 'x', planillaProspectosHoja: 'y' } }], ...extra,
  });
  const salida = (codigo: string, entrada: Item[], n: Record<string, Item[] | 'falla'>): J[] => correr(codigo, entrada, n).map((x: Item) => x.json);
  const ficha: Item = { json: { guardarPlanilla: true, prospectoPlanilla: { telefono: TEL, nombre: 'Ana', senales: {} } } };

  it('«No» (`baja` y `ya_baja`): sale UN item `soloCampana` con el teléfono verificado y la fecha; sin ficha que guardar', () => {
    for (const resultado of ['baja', 'ya_baja']) {
      const r = salida(CODIGO, [{ json: {} }], nodos(reporte({ resultado })));
      expect(r).toEqual([{ telefono: TEL, soloCampana: true, campanaResultado: 'no', campanaRespuestaMs: AHORA, senales: {} }]);
    }
  });
  it('«Sí» (`respuesta`) con ficha: la ficha viaja marcada, sin item aparte; sin ficha, sale `soloCampana`', () => {
    const conFicha = salida(CODIGO, [ficha], nodos(reporte({ resultado: 'respuesta' })));
    expect(conFicha).toHaveLength(1);
    expect(conFicha[0]).toMatchObject({ telefono: TEL, nombre: 'Ana', campanaResultado: 'si', campanaRespuestaMs: AHORA });
    expect(conFicha[0]).not.toHaveProperty('soloCampana');
    const sinFicha = salida(CODIGO, [{ json: {} }], nodos(reporte({ resultado: 'respuesta' })));
    expect(sinFicha).toEqual([{ telefono: TEL, soloCampana: true, campanaResultado: 'si', campanaRespuestaMs: AHORA, senales: {} }]);
  });
  it('«Sí» que abre la conversación sin ficha: la fila mínima lleva la señal y no sale un item extra', () => {
    const desde = new Date(AHORA - 60_000).toISOString().slice(0, 19) + 'Z';
    const r = salida(CODIGO, [{ json: { from: TEL } }], nodos(reporte({ resultado: 'respuesta' }, { conversacionDesde: desde, conversacionNueva: true })));
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ telefono: TEL, minima: true, campanaResultado: 'si' });
  });
  it('NEGADO: sin señal confirmada no hay item: `no_aplica`, `invalida`, ausente, ilegible o la ingesta caída', () => {
    for (const cs of [{ resultado: 'no_aplica' }, { resultado: 'invalida' }, { resultado: 'otra' }, { resultado: 7 }, { resultado: undefined }, {}, undefined]) {
      expect(salida(CODIGO, [{ json: {} }], nodos(reporte(cs as J)))).toEqual([]);
      expect(salida(CODIGO, [ficha], nodos(reporte(cs as J)))[0]).not.toHaveProperty('campanaResultado');
    }
    expect(salida(CODIGO, [{ json: {} }], nodos('falla'))).toEqual([]);
    expect(salida(CODIGO, [{ json: {} }], nodos({ json: { body: '{no es json' } }))).toEqual([]);
  });
  it('NEGADO: lo que dijo el cliente no marca nada; solo la respuesta del servidor', () => {
    const r = salida(CODIGO, [{ json: { guardarPlanilla: true, prospectoPlanilla: { telefono: TEL, senales: {}, nombre: 'Ana' } } }], nodos(reporte({ resultado: 'no_aplica' })));
    expect(r).toHaveLength(1);
    expect(r[0]).not.toHaveProperty('campanaResultado');
    expect(r[0]).not.toHaveProperty('soloCampana');
  });
  it('NEGADO: sin teléfono verificado (o con crm apagado) no sale la señal', () => {
    const sinFrom = nodos(reporte({ resultado: 'baja' }), { 'Normalizar entrada': [{ json: { from: 'abc' } }] });
    expect(salida(CODIGO, [{ json: {} }], sinFrom)).toEqual([]);
    const sinNormalizar = nodos(reporte({ resultado: 'baja' })); delete sinNormalizar['Normalizar entrada'];
    expect(salida(CODIGO, [{ json: {} }], sinNormalizar)).toEqual([]);
    const apagado = nodos(reporte({ resultado: 'baja' }), { 'Traer configuración': [{ json: { body: { crm: { activo: false } } } }] });
    expect(salida(CODIGO, [{ json: {} }], apagado)).toEqual([]);
  });
  it('SIN el bloque en el mapa, la salida es la de hoy, con cualquier respuesta de la ingesta', () => {
    for (const rs of ['baja', 'ya_baja', 'respuesta']) {
      expect(salida(SIN_BLOQUE, [{ json: {} }], nodos(reporte({ resultado: rs })))).toEqual([]);
      expect(salida(SIN_BLOQUE, [ficha], nodos(reporte({ resultado: rs })))).toEqual(salida(SIN_BLOQUE, [ficha], nodos(reporte())));
    }
    expect(salida(SIN_BLOQUE, [ficha], nodos(reporte({ resultado: 'respuesta' })))[0]).not.toHaveProperty('campanaResultado');
  });
  it('de punta a punta: la respuesta «No» de la ingesta termina en un item de planilla por fila del teléfono', () => {
    const [prospecto = {}] = salida(CODIGO, [{ json: {} }], nodos(reporte({ resultado: 'baja' })));
    const r = decidir(MAPA_CON, [prospecto], [fila(5, TEL), fila(9, TEL)]);
    expect(r.map((x) => [x.veredictoPlanilla, x[P]])).toEqual([['campana', 'Enviado: No, gracias'], ['campana', 'Enviado: No, gracias']]);
  });
});

describe('`nodo-releer-antes-de-agregar`: descarta los items de campaña', () => {
  it('cuando otra ejecución se adelantó y el turno pasa a actualizar, los items `campana` no salen (ya los emitió «Decidir fila»)', () => {
    const codigo = [inyectarMapa(CRM, MAPA_CON), ADAPTADOR, NODO_RELEER].join('\n');
    const prospecto: Item = { json: { telefono: TEL, nombre: 'Ana María', senales: {}, campanaSaliente: true, campanaResultado: 'si', campanaRespuestaMs: AHORA } };
    const agregar = { json: { accionPlanilla: 'agregar', veredictoPlanilla: 'agregar', 'Teléfono WhatsApp': "'" + TEL }, pairedItem: { item: 0 } } as Item;
    const releidas = [fila(5, TEL, { 'Nombre y Apellido': 'Ana' }), fila(9, TEL, { 'Nombre y Apellido': 'Ana' })];
    const r = correr(codigo, releidas, { 'Decidir fila de la planilla': [agregar], 'Prospecto para la planilla': [prospecto] }).map((x: Item) => x.json);
    expect(r.length).toBeGreaterThan(0);
    expect(r.filter((x: J) => x.veredictoPlanilla === 'campana')).toEqual([]);
    expect(r.every((x: J) => x.accionPlanilla !== 'agregar')).toBe(true);
  });
});
