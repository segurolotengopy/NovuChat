/**
 * La ESCRITURA de los resultados de la campaña en la hoja del miniCRM por la API de n8n (columnas O a R), contra un n8n de mentira con una hoja
 * simulada: ningún fetch real, ningún .env, ningún Google. El nodo Code del flujo temporal se EJECUTA de verdad (con `vm`, como el sandbox de n8n,
 * sin los globales de Node) sobre las filas de la hoja simulada, así que lo que se prueba es lo que correría en n8n. Ids, teléfonos y textos ficticios.
 *
 * Lo que NO se prueba (y se dice): los parámetros del nodo nativo de Google Sheets 4.7 (`locationDefine`, `cellFormat`, update por `row_number`) contra n8n real.
 */
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { GLOBALES_FUERA_DEL_SANDBOX } from '../../lib/flujo';

type Item = { json: Record<string, unknown> };
type Nodo = { name: string; type: string; credentials?: unknown; parameters: Record<string, unknown> };
type Flujo = { name: string; nodes: Nodo[]; connections: Record<string, unknown>; settings: Record<string, unknown> };
type Resumen = { filasEscritas: number; telefonosConFila: number; telefonosSinFila: number };
type Escritor = ((a: { celdas: unknown[]; campanaId: string }) => Promise<Resumen>) & { estado: { limpiezaFallida: boolean } };
const M = await import('../../../scripts/modulos/campanas/miniCrm-n8n.mjs') as unknown as {
  crearEscritorDeMiniCrmN8n: (o: Record<string, unknown>, d?: Record<string, unknown>) => Escritor;
  flujoTemporalDeEscritura: (o: Record<string, unknown>) => Flujo;
  planDeEscritura: (filas: unknown[], celdas: unknown[], cfg: Record<string, unknown>) => { cambios: Array<Record<string, unknown>>; telefonosConFila: number };
};
const L = await import('../../../scripts/modulos/campanas/salientes-logica.mjs') as unknown as {
  celdasDeCampana: (p: { bloque: unknown; campanaId: string; entradas: Array<Record<string, unknown>> }) => Array<Record<string, string>>;
};

const PLANILLA = 'planilla-ficticia-0001';
const HOJA = 'hoja-ficticia';
const CRED = { id: 'cred-ficticia-1', name: 'credencial ficticia' };
const NOMBRE = 'flujo vivo ficticio';
const CLAVE_N8N = 'clave-ficticia-de-n8n';
const ID = 'consulta-pendiente-2026-11-30';
const BLOQUE = {
  columnas: {
    fechaEnvio: { letra: 'O', titulo: 'Campaña: fecha de envío' }, resultado: { letra: 'P', titulo: 'Campaña: resultado' },
    fechaRespuesta: { letra: 'Q', titulo: 'Campaña: fecha de respuesta' }, nombre: { letra: 'R', titulo: 'Campaña: nombre' },
  },
  resultados: {
    si: 'Enviado: Sí, contáctenme', no: 'Enviado: No, gracias', sinRespuesta: 'Enviado: Sin respuesta', pendiente: 'Pendiente de envío', rechazado: 'No enviado: rechazado por Meta',
    noEnviado: {
      invalido: 'NE invalido', cerrada: 'NE cerrada', fechaIlegible: 'NE fechaIlegible', prueba: 'NE prueba', baja: 'NE baja', bloqueada: 'NE bloqueada', noContactar: 'NE noContactar',
      riesgo: 'NE riesgo', fueraDeVentana: 'NE fueraDeVentana', sinConversacion: 'NE sinConversacion', otraLinea: 'NE otraLinea', reciente: 'NE reciente', omitido: 'NE omitido',
    },
  },
};
const CRM = {
  filaEncabezados: 3,
  columnas: {
    telefono: { letra: 'E', titulo: 'Teléfono WhatsApp' }, fecha: { letra: 'B', titulo: 'Fecha Registro' }, etapaInicial: { letra: 'G', titulo: 'Etapa Funnel' }, resumen: { letra: 'J', titulo: 'Resumen' },
    notas: { letra: 'N', titulo: 'Notas' },
  },
  campanaSaliente: BLOQUE,
};
const T = { fechaEnvio: 'Campaña: fecha de envío', resultado: 'Campaña: resultado', fechaRespuesta: 'Campaña: fecha de respuesta', nombre: 'Campaña: nombre' };
const ENCABEZADOS = ['ID', 'Fecha Registro', 'Nombre', 'Empresa', 'Teléfono WhatsApp', 'Rubro', 'Etapa Funnel', 'Origen', 'Calificación', 'Resumen', 'Estado', 'Responsable', 'Canal', 'Notas', T.fechaEnvio, T.resultado, T.fechaRespuesta, T.nombre];
/** Una fila de la hoja tal como la entrega el nodo nativo: claves = títulos, más `row_number` (la fila real de la hoja). */
const fila = (rn: number, o: Record<string, string> = {}) => ({ ...Object.fromEntries(ENCABEZADOS.map((t) => [t, ''])), row_number: rn, ...o });
const TEL = (n: number) => `5917100${String(n).padStart(4, '0')}`;
const HOJA_BASE = (): Array<Record<string, unknown>> => [
  fila(4, { ID: 'L1', 'Teléfono WhatsApp': TEL(1), Notas: 'nota A', [T.resultado]: 'campaña vieja', [T.nombre]: 'otra-campana' }),
  fila(5, { ID: 'L2', 'Teléfono WhatsApp': TEL(2), Notas: 'nota B' }),
  fila(6, { ID: 'L1b', 'Teléfono WhatsApp': TEL(1), Notas: 'nota C' }), // el mismo teléfono en otra fila (otra conversación de 24 h)
  fila(7, { ID: 'L3', 'Teléfono WhatsApp': TEL(3), Notas: 'nota D' }), // un teléfono AJENO a la campaña
  fila(8, { ID: 'L4', 'Teléfono WhatsApp': `+${TEL(4)}`, Notas: 'nota E' }),
];
const flujoVivo = (cred = [CRED]) => ({
  nodes: [
    { name: 'Config base', parameters: { assignments: { assignments: [{ name: 'planillaProspectosId', value: PLANILLA }, { name: 'planillaProspectosHoja', value: HOJA }] } } },
    ...cred.map((c, i) => ({ name: `Hoja ${i}`, type: 'n8n-nodes-base.googleSheets', credentials: { googleApi: c } })),
  ],
});

interface Opciones { hoja?: Array<Record<string, unknown>>; sinEncabezado?: string; ejecucion?: 'success' | 'error'; falloCrear?: number; credenciales?: typeof CRED[] }
/** n8n de mentira: al «ejecutar» el flujo temporal corre su nodo Code sobre `hoja` y guarda lo que el nodo `Escribir` recibiría (`escrito`). */
function n8nDeMentira(o: Opciones = {}) {
  const pedidos: Array<{ metodo: string; ruta: string; cuerpo: unknown }> = [];
  const borradas: string[] = [];
  const escrito: Array<Record<string, unknown>> = [];
  let creado: Flujo | null = null;
  let ejecutada: { estado: string; datos: unknown } | null = null;
  const fetch = vi.fn(async (url: string, init: { method: string; body?: string }) => {
    const u = new URL(url);
    const cuerpo = init.body ? JSON.parse(init.body) : undefined;
    pedidos.push({ metodo: init.method, ruta: u.pathname + u.search, cuerpo });
    const json = (status: number, c: unknown) => ({ ok: status >= 200 && status < 300, status, text: async () => (c === undefined ? '' : JSON.stringify(c)) });
    if (u.pathname === '/api/v1/executions' && init.method === 'GET') {
      if (borradas.includes('ej-1') || creado === null) return json(200, { data: [], nextCursor: null });
      // La ejecución se «corre» UNA sola vez (la primera consulta con datos); las demás consultas devuelven lo mismo.
      if (ejecutada) return json(200, { data: [{ id: 'ej-1', status: ejecutada.estado, workflowId: u.searchParams.get('workflowId'), ...(u.searchParams.get('includeData') === 'true' ? { data: ejecutada.datos } : {}) }], nextCursor: null });
      const hoja = (o.hoja ?? HOJA_BASE()).map((f) => { const c = { ...f }; if (o.sinEncabezado) delete c[o.sinEncabezado]; return c; });
      let datos: unknown;
      let estado = o.ejecucion ?? 'success';
      try {
        const codigo = (creado.nodes.find((n) => n.name === 'Calcular')!.parameters['jsCode']) as string;
        // El cuerpo del Code se ejecuta como en n8n: función con `$input`, sin los globales de Node.
        const f = vm.compileFunction(codigo, ['$input', '$', ...GLOBALES_FUERA_DEL_SANDBOX]) as (...a: unknown[]) => Item[];
        const salida = f({ all: () => hoja.map((json) => ({ json })) }, undefined, ...GLOBALES_FUERA_DEL_SANDBOX.map(() => undefined));
        if (estado === 'success') for (const i of salida) escrito.push(i.json);
        datos = { resultData: { runData: { Leer: [{ data: { main: [hoja.map((json) => ({ json }))] } }], Calcular: [{ data: { main: [salida] } }] } } };
      } catch (e) {
        estado = 'error';
        datos = { resultData: { error: { message: (e as Error).message, node: { name: 'Calcular' } }, runData: {} } };
      }
      ejecutada = { estado, datos };
      const ej: Record<string, unknown> = { id: 'ej-1', status: estado, workflowId: u.searchParams.get('workflowId') };
      if (u.searchParams.get('includeData') === 'true') ej['data'] = datos;
      return json(200, { data: [ej], nextCursor: null });
    }
    if (u.pathname.startsWith('/api/v1/executions/') && init.method === 'DELETE') { borradas.push(u.pathname.split('/').pop()!); return json(200, {}); }
    if (init.method === 'GET' && u.pathname === '/api/v1/workflows') return json(200, { data: [{ id: 'wf-vivo', name: NOMBRE, active: true }], nextCursor: null });
    if (init.method === 'GET' && u.pathname.startsWith('/api/v1/workflows/')) return json(200, flujoVivo(o.credenciales ?? [CRED]));
    if (init.method === 'POST' && u.pathname === '/api/v1/workflows') {
      if (o.falloCrear) return json(o.falloCrear, {});
      creado = cuerpo as Flujo; return json(200, { id: 'tmp-ficticio' });
    }
    return json(200, {});
  });
  return { fetch, pedidos, borradas, escrito, flujo: () => creado };
}
const proceso = () => ({ on: vi.fn(), off: vi.fn(), exit: vi.fn() });
function escritor(o: Opciones = {}, crm: unknown = CRM) {
  const n8n = n8nDeMentira(o);
  const avisos: string[] = [];
  const escribir = M.crearEscritorDeMiniCrmN8n({ envFile: 'no-se-lee', nombreFlujo: NOMBRE, crm, entorno: 'staging' }, {
    fetch: n8n.fetch, leerEnv: () => ({ N8N_BASE_URL: 'https://n8n.ejemplo.invalid', N8N_API_KEY: CLAVE_N8N, N8N_ENTORNO: 'staging' }), aleatorio: (n: number) => 'b'.repeat(n * 2), esperar: async () => {}, aviso: (t: string) => avisos.push(t), proceso: proceso(),
  });
  return { escribir, n8n, avisos };
}
const rechazo = async (f: () => Promise<unknown>) => { try { await f(); } catch (e) { return e as Error & { code?: string }; } throw new Error('tenía que fallar'); };
const celdas = (entradas: Array<Record<string, unknown>>) => L.celdasDeCampana({ bloque: BLOQUE, campanaId: ID, entradas });
const ENVIO = Date.UTC(2026, 10, 30, 14, 5);

describe('escribirResultadosEnN8n: lo que escribe', () => {
  it('escribe en TODAS las filas del teléfono (row_number) y solo las columnas O a R; otro teléfono no se toca', async () => {
    const { escribir, n8n } = escritor();
    const r = await escribir({ celdas: celdas([{ telefono: TEL(1), estado: 'pendiente' }, { telefono: TEL(2), estado: 'excluido', motivo: 'baja' }]), campanaId: ID });
    expect(r).toEqual({ filasEscritas: 3, telefonosConFila: 2, telefonosSinFila: 0 });
    expect(n8n.escrito).toEqual([
      { row_number: 4, [T.fechaEnvio]: '', [T.resultado]: 'Pendiente de envío', [T.fechaRespuesta]: '', [T.nombre]: ID },
      { row_number: 5, [T.fechaEnvio]: '', [T.resultado]: 'NE baja', [T.fechaRespuesta]: '', [T.nombre]: ID },
      { row_number: 6, [T.fechaEnvio]: '', [T.resultado]: 'Pendiente de envío', [T.fechaRespuesta]: '', [T.nombre]: ID },
    ]);
    expect(n8n.escrito.some((c) => c['row_number'] === 7)).toBe(false); // NIEGA: el teléfono ajeno (fila 7) no se toca
  });
  it('NEGATIVA: jamás emite una columna fuera de O a R (A a N intactas), ni siquiera Notas, y solo escribe los cuatro títulos del bloque', async () => {
    const { escribir, n8n } = escritor();
    await escribir({ celdas: celdas([{ telefono: TEL(1), estado: 'enviado', enviadoEn: ENVIO }, { telefono: TEL(2), estado: 'rechazado' }, { telefono: TEL(4), estado: 'omitido' }]), campanaId: ID });
    expect(n8n.escrito.length).toBe(4);
    const permitidas = new Set(['row_number', ...Object.values(T)]);
    for (const c of n8n.escrito) for (const k of Object.keys(c)) expect(permitidas.has(k), k).toBe(true);
    for (const k of ENCABEZADOS.slice(0, 14)) for (const c of n8n.escrito) expect(Object.keys(c)).not.toContain(k);
  });
  it('un teléfono con «+» en la hoja se empareja igual', async () => {
    const { escribir, n8n } = escritor();
    const r = await escribir({ celdas: celdas([{ telefono: TEL(4), estado: 'pendiente' }]), campanaId: ID });
    expect(r.telefonosConFila).toBe(1);
    expect(n8n.escrito.map((c) => c['row_number'])).toEqual([8]);
  });
  it('un teléfono que no está en la hoja se cuenta como «sin fila» y no escribe nada', async () => {
    const { escribir, n8n } = escritor();
    const r = await escribir({ celdas: celdas([{ telefono: TEL(9), estado: 'pendiente' }]), campanaId: ID });
    expect(r).toEqual({ filasEscritas: 0, telefonosConFila: 0, telefonosSinFila: 1 });
    expect(n8n.escrito).toEqual([]);
  });
  it('enviado con respuesta: «Sí» con su fecha de envío y de respuesta', async () => {
    const { escribir, n8n } = escritor();
    await escribir({ celdas: celdas([{ telefono: TEL(2), estado: 'enviado', enviadoEn: ENVIO, respuesta: { valor: 'si', en: Date.UTC(2026, 10, 30, 18, 0) } }]), campanaId: ID });
    expect(n8n.escrito).toEqual([{ row_number: 5, [T.fechaEnvio]: '2026-11-30 10:05', [T.resultado]: 'Enviado: Sí, contáctenme', [T.fechaRespuesta]: '2026-11-30 14:00', [T.nombre]: ID }]);
  });
  it('NEGATIVA: la respuesta que el chat YA escribió de esta campaña no se baja a «Sin respuesta» ni se borra su fecha; la de otra campaña sí se reemplaza', async () => {
    const hoja = [
      fila(4, { 'Teléfono WhatsApp': TEL(1), [T.resultado]: 'Enviado: Sí, contáctenme', [T.fechaRespuesta]: '2026-11-30 14:00', [T.nombre]: ID }),
      fila(5, { 'Teléfono WhatsApp': TEL(2), [T.resultado]: 'Enviado: Sí, contáctenme', [T.fechaRespuesta]: '2026-10-01 09:00', [T.nombre]: 'campana-de-octubre' }),
    ];
    const { escribir, n8n } = escritor({ hoja });
    await escribir({ celdas: celdas([{ telefono: TEL(1), estado: 'enviado', enviadoEn: ENVIO }, { telefono: TEL(2), estado: 'enviado', enviadoEn: ENVIO }]), campanaId: ID });
    // Fila 4: solo la fecha de envío y el id (P y Q intactas). Fila 5: de otra campaña, se reemplaza todo.
    expect(n8n.escrito).toEqual([
      { row_number: 4, [T.fechaEnvio]: '2026-11-30 10:05', [T.nombre]: ID },
      { row_number: 5, [T.fechaEnvio]: '2026-11-30 10:05', [T.resultado]: 'Enviado: Sin respuesta', [T.fechaRespuesta]: '', [T.nombre]: ID },
    ]);
  });
  it('una celda `null` o ausente no se toca (solo un texto, vacío incluido, se escribe)', () => {
    const cfg = { telefono: 'Teléfono WhatsApp', letras: { telefono: 'E', fechaEnvio: 'O', resultado: 'P', fechaRespuesta: 'Q', nombre: 'R' }, titulos: T, campanaId: ID, respuestas: [], noPisar: [] };
    const r = M.planDeEscritura([fila(4, { 'Teléfono WhatsApp': TEL(1) })], [{ telefono: TEL(1), resultado: 'x', fechaEnvio: null }], cfg);
    expect(r.cambios).toEqual([{ row_number: 4, [T.resultado]: 'x' }]);
  });
});

describe('escribirResultadosEnN8n: el flujo temporal y su limpieza', () => {
  it('usa la credencial del flujo vivo, lee A3:R con encabezados en la fila 3, actualiza por row_number y NO tiene webhook', async () => {
    const { escribir, n8n } = escritor();
    await escribir({ celdas: celdas([{ telefono: TEL(1), estado: 'pendiente' }]), campanaId: ID });
    const f = n8n.flujo()!;
    expect(f.settings).toMatchObject({ saveDataSuccessExecution: 'all', saveManualExecutions: false });
    expect(f.nodes.map((n) => n.type)).toEqual(['n8n-nodes-base.scheduleTrigger', 'n8n-nodes-base.googleSheets', 'n8n-nodes-base.code', 'n8n-nodes-base.googleSheets']);
    const lectura = f.nodes.find((n) => n.parameters['operation'] === 'read')!;
    const escritura = f.nodes.find((n) => n.parameters['operation'] === 'update')!;
    expect(lectura.credentials).toEqual({ googleApi: CRED });
    expect(escritura.credentials).toEqual({ googleApi: CRED });
    expect(lectura.parameters['options']).toMatchObject({ dataLocationOnSheet: { values: { range: 'A3:R' } } });
    expect(escritura.parameters['documentId']).toEqual({ __rl: true, mode: 'id', value: PLANILLA });
    expect(escritura.parameters['columns']).toMatchObject({ matchingColumns: ['row_number'] });
    expect(escritura.parameters['options']).toEqual({ locationDefine: { values: { headerRow: 3, firstDataRow: 4 } }, cellFormat: 'RAW' });
    expect(f.nodes.some((n) => /webhook/i.test(n.type))).toBe(false);
    expect(n8n.pedidos.some((p) => p.ruta.startsWith('/webhook'))).toBe(false);
    // El nodo Code compila sin los globales de Node (lo hizo el simulador al ejecutarlo) y el nombre del temporal es único por corrida.
    expect(f.name).toContain('TEMPORAL escritura miniCRM campaña (borrar)');
    expect(f.name).toContain('bbbbbbbb');
  });
  it('borra la ejecución (lleva teléfonos) y el flujo temporal, primero la ejecución', async () => {
    const { escribir, n8n } = escritor();
    await escribir({ celdas: celdas([{ telefono: TEL(1), estado: 'pendiente' }]), campanaId: ID });
    const metodos = n8n.pedidos.map((p) => `${p.metodo} ${p.ruta.split('?')[0]}`);
    expect(n8n.borradas).toEqual(['ej-1']);
    expect(metodos.indexOf('DELETE /api/v1/executions/ej-1')).toBeLessThan(metodos.indexOf('DELETE /api/v1/workflows/tmp-ficticio'));
    expect(metodos.indexOf('POST /api/v1/workflows/tmp-ficticio/deactivate')).toBeLessThan(metodos.indexOf('DELETE /api/v1/workflows/tmp-ficticio'));
    expect(escritor().escribir.estado.limpiezaFallida).toBe(false);
  });
});

describe('escribirResultadosEnN8n: NEGATIVAS (sin bloque, encabezados, credenciales, entorno)', () => {
  it('sin el bloque `campanaSaliente` en el mapa NO se crea el escritor (no se toca n8n)', async () => {
    const { campanaSaliente: _quitado, ...sinBloque } = CRM;
    const n8n = n8nDeMentira();
    let codigo = '';
    try { M.crearEscritorDeMiniCrmN8n({ envFile: 'x', nombreFlujo: NOMBRE, crm: sinBloque, entorno: 'staging' }, { fetch: n8n.fetch }); } catch (e) { codigo = (e as { code?: string }).code ?? ''; }
    expect(codigo).toBe('bloque-campana-invalido');
    expect(n8n.fetch).not.toHaveBeenCalled();
  });
  it('un bloque que pisa una columna del chat (letra o título) se rechaza antes de tocar n8n', () => {
    const pisa = { ...CRM, columnas: { ...CRM.columnas, extra: { letra: 'P', titulo: 'Otra cosa' } } };
    const igualTitulo = { ...CRM, columnas: { ...CRM.columnas, extra: { letra: 'K', titulo: T.resultado } } };
    for (const crm of [pisa, igualTitulo]) {
      let codigo = '';
      try { M.crearEscritorDeMiniCrmN8n({ envFile: 'x', nombreFlujo: NOMBRE, crm, entorno: 'staging' }, { fetch: vi.fn() }); } catch (e) { codigo = (e as { code?: string }).code ?? ''; }
      expect(codigo).toBe('bloque-campana-invalido');
    }
  });
  it('si la hoja no tiene los encabezados de la campaña, nada se escribe, el error sale saneado y el flujo y la ejecución se borran igual', async () => {
    const { escribir, n8n, avisos } = escritor({ sinEncabezado: T.nombre });
    const e = await rechazo(() => escribir({ celdas: celdas([{ telefono: TEL(1), estado: 'pendiente' }]), campanaId: ID }));
    expect(e.code).toBe('n8n-ejecucion-con-error');
    expect(n8n.escrito).toEqual([]);
    expect(avisos.join(' ')).toContain('encabezados');
    const visible = `${e.message} ${e.code} ${avisos.join(' ')}`;
    for (const v of [PLANILLA, HOJA, CRED.id, CRED.name, CLAVE_N8N, 'wf-vivo', 'tmp-ficticio', TEL(1)]) expect(visible, v).not.toContain(v);
    expect(n8n.borradas).toEqual(['ej-1']);
    expect(n8n.pedidos.some((p) => p.metodo === 'DELETE' && p.ruta === '/api/v1/workflows/tmp-ficticio')).toBe(true);
  });
  it('una fila sin row_number no se escribe a ciegas', async () => {
    const hoja = [{ ...fila(4, { 'Teléfono WhatsApp': TEL(1) }), row_number: undefined }];
    const { escribir, n8n } = escritor({ hoja });
    const e = await rechazo(() => escribir({ celdas: celdas([{ telefono: TEL(1), estado: 'pendiente' }]), campanaId: ID }));
    expect(e.code).toBe('n8n-ejecucion-con-error');
    expect(n8n.escrito).toEqual([]);
  });
  it('más de una credencial de Google en el flujo vivo: no se elige una, no se crea nada', async () => {
    const { escribir, n8n } = escritor({ credenciales: [CRED, { id: 'otra-cred', name: 'otra' }] });
    const e = await rechazo(() => escribir({ celdas: celdas([{ telefono: TEL(1), estado: 'pendiente' }]), campanaId: ID }));
    expect(e.code).toBe('credencial-ambigua');
    expect(n8n.pedidos.some((p) => p.metodo === 'POST' && p.ruta === '/api/v1/workflows')).toBe(false);
  });
  it('un .env de n8n de otro entorno no escribe nada', async () => {
    const n8n = n8nDeMentira();
    const escribir = M.crearEscritorDeMiniCrmN8n({ envFile: 'x', nombreFlujo: NOMBRE, crm: CRM, entorno: 'produccion' }, {
      fetch: n8n.fetch, leerEnv: () => ({ N8N_BASE_URL: 'https://n8n.ejemplo.invalid', N8N_API_KEY: CLAVE_N8N, N8N_ENTORNO: 'staging' }), proceso: proceso(),
    });
    const e = await rechazo(() => escribir({ celdas: celdas([{ telefono: TEL(1), estado: 'pendiente' }]), campanaId: ID }));
    expect(e.code).toBe('entorno-cruzado');
    expect(n8n.fetch).not.toHaveBeenCalled();
  });
  it('si n8n no deja crear el flujo temporal, el error lleva solo su código', async () => {
    const { escribir } = escritor({ falloCrear: 500 });
    const e = await rechazo(() => escribir({ celdas: celdas([{ telefono: TEL(1), estado: 'pendiente' }]), campanaId: ID }));
    expect(e.code).toBe('n8n-crear-500');
  });
});

describe('escribirResultadosEnN8n: vencimiento y letra exacta (revisión del PR #1192)', () => {
  const corre = (flujo: Flujo, filas: Array<Record<string, unknown>>) => {
    const codigo = flujo.nodes.find((n) => n.name === 'Calcular')!.parameters['jsCode'] as string;
    const f = vm.compileFunction(codigo, ['$input', '$', ...GLOBALES_FUERA_DEL_SANDBOX]) as (...a: unknown[]) => Item[];
    return f({ all: () => filas.map((json) => ({ json })) }, undefined, ...GLOBALES_FUERA_DEL_SANDBOX.map(() => undefined));
  };
  const cfg = { telefono: 'Teléfono WhatsApp', letras: { telefono: 'E', fechaEnvio: 'O', resultado: 'P', fechaRespuesta: 'Q', nombre: 'R' }, titulos: T, campanaId: ID, respuestas: [], noPisar: [] };
  const flujo = (caducaMs?: number) => M.flujoTemporalDeEscritura({ planillaId: PLANILLA, hoja: HOJA, credencial: CRED, fila: 3, ultima: 'R', celdas: celdas([{ telefono: TEL(1), estado: 'pendiente' }]), cfg, ...(caducaMs === undefined ? {} : { caducaMs }) });
  it('NEGATIVA: un flujo vencido queda inerte (no escribe nada aunque nadie lo haya borrado); vigente, escribe', () => {
    expect(corre(flujo(Date.now() - 1), HOJA_BASE())).toEqual([]);
    expect(corre(flujo(Date.now() + 60_000), HOJA_BASE()).length).toBe(2);
  });
  it('el flujo que crea el escritor vence en unos 5 minutos', async () => {
    const { escribir, n8n } = escritor();
    const antes = Date.now();
    await escribir({ celdas: celdas([{ telefono: TEL(1), estado: 'pendiente' }]), campanaId: ID });
    const codigo = n8n.flujo()!.nodes.find((n) => n.name === 'Calcular')!.parameters['jsCode'] as string;
    const caduca = Number(/"caducaMs":(\d+)/.exec(codigo)?.[1]);
    expect(caduca).toBeGreaterThanOrEqual(antes + 4 * 60_000);
    expect(caduca).toBeLessThanOrEqual(Date.now() + 6 * 60_000);
  });
  it('NEGATIVA: el mismo título en OTRA columna (fuera de su letra) no escribe nada', async () => {
    // «Campaña: resultado» pasa de la P a la columna N: mismo título, otra letra.
    const permutada = HOJA_BASE().map((f) => {
      const { row_number, ...resto } = f;
      const claves = Object.keys(resto);
      const i = claves.indexOf(T.resultado); const j = claves.indexOf('Notas');
      [claves[i], claves[j]] = [claves[j]!, claves[i]!];
      return { ...Object.fromEntries(claves.map((c) => [c, resto[c]])), row_number };
    });
    const { escribir, n8n } = escritor({ hoja: permutada });
    const e = await rechazo(() => escribir({ celdas: celdas([{ telefono: TEL(1), estado: 'pendiente' }]), campanaId: ID }));
    expect(e.code).toBe('n8n-ejecucion-con-error');
    expect(n8n.escrito).toEqual([]);
  });
  it('NEGATIVA: el teléfono en otra letra tampoco', () => {
    const f = fila(4, { 'Teléfono WhatsApp': TEL(1) });
    const { 'Teléfono WhatsApp': tel, ...resto } = f;
    const movida = { 'Teléfono WhatsApp': tel, ...resto };
    expect(() => M.planDeEscritura([movida], celdas([{ telefono: TEL(1), estado: 'pendiente' }]), cfg)).toThrow('encabezados-letra');
  });
});
