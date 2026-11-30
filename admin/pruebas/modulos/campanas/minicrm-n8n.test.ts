/**
 * La lectura del miniCRM por la API de n8n (campaña saliente, PR-C), contra un n8n de mentira: ningún fetch real, ningún .env.
 * Todos los ids, nombres y credenciales de aquí son ficticios.
 */
import { readFileSync } from 'node:fs';
import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';

type Pedido = { metodo: string; ruta: string; cuerpo: unknown };
const M = await import('../../../scripts/modulos/campanas/miniCrm-n8n.mjs') as unknown as {
  comprobarEntornoDeN8n: (entorno: string, env: Record<string, string>) => { ok: boolean; motivo?: string };
  flujoTemporal: (o: Record<string, unknown>) => { name: string; nodes: Array<{ name: string; type: string; parameters: Record<string, unknown>; credentials?: unknown }>; connections: Record<string, { main: Array<Array<{ node: string }>> }>; settings: Record<string, unknown> };
  crearLectorDeMiniCrmN8n: (o: Record<string, unknown>, d?: Record<string, unknown>) => (() => Promise<Array<Record<string, string>>>) & { estado: { limpiezaFallida: boolean } };
  extraerConfigDelFlujo: (f: unknown) => { planillaId: string; hoja: string; credencial: { id: string; name: string } };
};

const C = await import('../../../scripts/modulos/campanas/campana-saliente.mjs') as unknown as {
  instalarInterrupcion: (p: unknown, e: { estado: string }, l: unknown, escribir?: (t: string) => void) => void;
};

const PLANILLA = 'planilla-ficticia-0001';
const HOJA = 'hoja-ficticia';
const CRED = { id: 'cred-ficticia-1', name: 'credencial ficticia' };
const NOMBRE = 'flujo vivo ficticio';
const CLAVE_N8N = 'clave-ficticia-de-n8n';
const CRM = {
  filaEncabezados: 3,
  columnas: { telefono: { letra: 'E', titulo: 'Teléfono WhatsApp' }, fecha: { letra: 'B', titulo: 'Fecha Registro' }, etapaInicial: { letra: 'G', titulo: 'Etapa Funnel' }, resumen: { letra: 'J', titulo: 'Resumen' } },
};
const ENCABEZADOS = ['ID', 'Fecha Registro', 'Nombre', 'Empresa', 'Teléfono WhatsApp', 'Rubro', 'Etapa Funnel', 'Origen', 'Calificación', 'Resumen'];
const fila = (o: Record<string, string>) => Object.fromEntries(ENCABEZADOS.map((t) => [t, o[t] ?? '']));
/** Lo que devuelve el nodo nativo de Google Sheets: un ítem por fila, con claves = títulos de columna (la primera fila del rango son los encabezados). */
const ITEMS = [
  fila({ ID: 'L1', 'Fecha Registro': '2026-11-10', Nombre: 'x', 'Teléfono WhatsApp': '59170000001', 'Etapa Funnel': 'Nuevo' }),
  fila({ ID: 'L2', 'Fecha Registro': '2026-11-11', Nombre: 'x', 'Teléfono WhatsApp': '59170000002', 'Etapa Funnel': 'Ganado' }),
  fila({ ID: 'L3', 'Fecha Registro': '2026-11-12' }),
];

const flujoVivo = (cred = [CRED]) => ({
  nodes: [
    { name: 'Config base', parameters: { assignments: { assignments: [{ name: 'planillaProspectosId', value: PLANILLA }, { name: 'planillaProspectosHoja', value: HOJA }] } } },
    ...cred.map((c, i) => ({ name: `Hoja ${i}`, type: 'n8n-nodes-base.googleSheets', credentials: { googleApi: c } })),
  ],
});

interface Opciones {
  paginas?: Array<{ data: Array<{ id: string; name: string; active: boolean }>; nextCursor?: string | null }>;
  flujo?: unknown;
  /** Los ítems (json) que devuelve el nodo `Leer` en la ejecución; por defecto, ITEMS. */
  items?: unknown[];
  /** Reemplaza `main[0]` entero (para una salida ausente o rara). */
  main0?: unknown;
  /** `data.resultData` de una ejecución con error (nodo y mensaje de n8n). */
  errorN8n?: { message?: string; description?: string; nodo?: string };
  /** Estado de la ejecución guardada; `ninguna` = el Schedule nunca corre. */
  ejecucion?: 'success' | 'error' | 'ninguna' | 'running';
  /** Ejecución con `data` en vez de objeto (n8n puede devolverla como texto JSON). */
  datosComoTexto?: boolean;
  falloBorrado?: boolean;
  falloBorradoEjecucion?: boolean;
  alEjecuciones?: () => void;
  respuestaLista?: number;
}
function n8nDeMentira(o: Opciones = {}) {
  const pedidos: Pedido[] = [];
  const borradas: string[] = [];
  const paginas = o.paginas ?? [{ data: [{ id: 'wf-ficticio-1', name: NOMBRE, active: true }], nextCursor: null }];
  const fetch = vi.fn(async (url: string, init: { method: string; body?: string }) => {
    const u = new URL(url);
    const ruta = u.pathname + u.search;
    const cuerpo = init.body ? JSON.parse(init.body) : undefined;
    pedidos.push({ metodo: init.method, ruta, cuerpo });
    const json = (status: number, c: unknown) => ({ ok: status >= 200 && status < 300, status, text: async () => (c === undefined ? '' : JSON.stringify(c)) });
    if (u.pathname === '/api/v1/executions' && init.method === 'GET') {
      o.alEjecuciones?.();
      const estadoEj = o.ejecucion ?? 'success';
      if (estadoEj === 'ninguna' || borradas.includes('ej-ficticia-1')) return json(200, { data: [], nextCursor: null });
      const datos = estadoEj === 'error' && o.errorN8n
        ? { resultData: { error: { message: o.errorN8n.message, description: o.errorN8n.description, node: { name: o.errorN8n.nodo } }, runData: {} } }
        : { resultData: { runData: { Leer: [{ data: { main: [o.main0 !== undefined ? o.main0 : (o.items ?? ITEMS).map((json) => ({ json }))] } }] } } };
      const ej: Record<string, unknown> = { id: 'ej-ficticia-1', status: estadoEj, workflowId: u.searchParams.get('workflowId') };
      if (u.searchParams.get('includeData') === 'true') ej.data = o.datosComoTexto ? JSON.stringify(datos) : datos;
      return json(200, { data: [ej], nextCursor: null });
    }
    if (u.pathname.startsWith('/api/v1/executions/') && init.method === 'DELETE') { if (o.falloBorradoEjecucion) return json(500, {}); borradas.push(u.pathname.split('/').pop()!); return json(200, {}); }
    if (init.method === 'GET' && u.pathname === '/api/v1/workflows') {
      if (o.respuestaLista) return json(o.respuestaLista, {});
      const cursor = u.searchParams.get('cursor');
      return json(200, paginas[cursor ? Number(cursor) : 0]);
    }
    if (init.method === 'GET' && u.pathname.startsWith('/api/v1/workflows/')) return json(200, o.flujo ?? flujoVivo());
    if (init.method === 'POST' && u.pathname === '/api/v1/workflows') return json(200, { id: 'tmp-ficticio' });
    if (init.method === 'DELETE' && u.pathname.startsWith('/api/v1/workflows/')) return o.falloBorrado ? json(500, {}) : json(200, {});
    return json(200, {});
  });
  return { fetch, pedidos, borradas };
}

const proceso = () => {
  // Guarda VARIOS oyentes por señal (como un `process` real con `on`); `emitir` los llama a todos.
  const manejadores: Record<string, Array<() => void>> = {};
  return {
    manejadores,
    on: (e: string, f: () => void) => { (manejadores[e] ??= []).push(f); },
    off: (e: string, f: () => void) => { manejadores[e] = (manejadores[e] ?? []).filter((x) => x !== f); if (manejadores[e]!.length === 0) delete manejadores[e]; },
    emitir: (e: string) => { for (const f of [...(manejadores[e] ?? [])]) f(); },
    exit: vi.fn(),
  };
};
function lector(o: Opciones = {}, extra: Record<string, unknown> = {}, nombre: string = NOMBRE) {
  const n8n = n8nDeMentira(o);
  const avisos: string[] = [];
  const p = proceso();
  const leer = M.crearLectorDeMiniCrmN8n({ envFile: 'no-se-lee', nombreFlujo: nombre, crm: CRM, entorno: 'staging' }, {
    fetch: n8n.fetch, leerEnv: () => ({ N8N_BASE_URL: 'https://n8n.ejemplo.invalid', N8N_API_KEY: CLAVE_N8N, N8N_ENTORNO: 'staging' }), aleatorio: (n: number) => 'a'.repeat(n * 2), esperar: async () => {}, aviso: (t: string) => avisos.push(t), proceso: p, ...extra,
  });
  return { leer, n8n, avisos, p };
}
const rechazo = async (f: () => Promise<unknown>) => { try { await f(); } catch (e) { return e as Error & { code?: string }; } throw new Error('tenía que fallar'); };
const delFlujos = (n8n: { pedidos: Pedido[] }) => n8n.pedidos.filter((p) => p.metodo === 'DELETE' && p.ruta.startsWith('/api/v1/workflows/'));
const sinValores = (e: Error & { code?: string }) => {
  const t = `${e.message} ${e.code ?? ''} ${e.stack ?? ''}`;
  for (const v of [PLANILLA, HOJA, CRED.id, CRED.name, CLAVE_N8N, 'wf-ficticio-1', 'tmp-ficticio', '59170000001']) expect(t, v).not.toContain(v);
};

describe('limpieza: primero se DESACTIVA, después se borran las ejecuciones (carrera con el Schedule)', () => {
  it('una ejecución que se guardó al desactivar (la hoja dentro) también se borra, y /deactivate va ANTES del último DELETE de ejecuciones', async () => {
    const base = n8nDeMentira();
    let tardia = false;
    const borradasTardias: string[] = [];
    const fetch = vi.fn(async (url: string, init: { method: string; body?: string }) => {
      const u = new URL(url);
      if (init.method === 'POST' && u.pathname.endsWith('/deactivate')) tardia = true; // el Schedule alcanzó a guardar una ejecución justo antes de desactivar
      if (u.pathname === '/api/v1/executions' && init.method === 'GET' && !u.searchParams.get('includeData') && tardia && !borradasTardias.includes('ej-tardia')) {
        await base.fetch(url, init);
        return { ok: true, status: 200, text: async () => JSON.stringify({ data: [{ id: 'ej-tardia', status: 'success' }], nextCursor: null }) };
      }
      if (u.pathname === '/api/v1/executions/ej-tardia' && init.method === 'DELETE') { borradasTardias.push('ej-tardia'); }
      return base.fetch(url, init);
    });
    const { leer } = lector({}, { fetch });
    await leer();
    const metodos = base.pedidos.map((p) => `${p.metodo} ${p.ruta.split('?')[0]}`);
    expect(borradasTardias).toEqual(['ej-tardia']); // NIEGA: sin desactivar antes, la ejecución tardía se quedaba guardada con la hoja
    expect(metodos.indexOf('POST /api/v1/workflows/tmp-ficticio/deactivate')).toBeGreaterThan(-1);
    const ultimoDelEj = Math.max(...metodos.map((m, i) => (m.startsWith('DELETE /api/v1/executions/') ? i : -1)));
    expect(metodos.indexOf('POST /api/v1/workflows/tmp-ficticio/deactivate')).toBeLessThan(ultimoDelEj);
    expect(ultimoDelEj).toBeLessThan(metodos.indexOf('DELETE /api/v1/workflows/tmp-ficticio'));
  });
  it('NIEGA: si aún hay una ejecución en curso tras desactivar, se espera antes de borrar', async () => {
    const base = n8nDeMentira();
    let desactivado = false; let consultasEnCurso = 0;
    const fetch = vi.fn(async (url: string, init: { method: string; body?: string }) => {
      const u = new URL(url);
      if (init.method === 'POST' && u.pathname.endsWith('/deactivate')) desactivado = true;
      if (desactivado && u.pathname === '/api/v1/executions' && init.method === 'GET' && !u.searchParams.get('includeData') && consultasEnCurso < 2) {
        consultasEnCurso++;
        return { ok: true, status: 200, text: async () => JSON.stringify({ data: [{ id: 'ej-viva', status: 'running' }], nextCursor: null }) };
      }
      return base.fetch(url, init);
    });
    const { leer } = lector({}, { fetch });
    await leer();
    expect(consultasEnCurso).toBe(2); // consultó hasta que ya no había nada en curso
    const metodos = base.pedidos.map((p) => `${p.metodo} ${p.ruta.split('?')[0]}`);
    expect(metodos.indexOf('DELETE /api/v1/workflows/tmp-ficticio')).toBeGreaterThan(metodos.indexOf('POST /api/v1/workflows/tmp-ficticio/deactivate'));
  });
});

describe('lectura del miniCRM por n8n', () => {
  it('lee las filas por TÍTULO de columna y borra el flujo temporal', async () => {
    const { leer, n8n } = lector();
    const filas = await leer();
    expect(filas).toEqual([
      { telefono: '59170000001', fecha: '2026-11-10', etapa: 'Nuevo' },
      { telefono: '59170000002', fecha: '2026-11-11', etapa: 'Ganado' },
      { telefono: '', fecha: '2026-11-12', etapa: '' },
    ]);
    const metodos = n8n.pedidos.map((p) => `${p.metodo} ${p.ruta.split('?')[0]}`);
    expect(metodos).toContain('DELETE /api/v1/workflows/tmp-ficticio');
    expect(n8n.borradas).toEqual(['ej-ficticia-1']); // la ejecución con los datos de la hoja se borra
    // La ejecución se borra ANTES que el flujo, y la lectura va después de activar.
    expect(metodos.indexOf('DELETE /api/v1/executions/ej-ficticia-1')).toBeLessThan(metodos.indexOf('DELETE /api/v1/workflows/tmp-ficticio'));
    expect(metodos.findIndex((m) => m.startsWith('GET /api/v1/executions'))).toBeGreaterThan(metodos.indexOf('POST /api/v1/workflows/tmp-ficticio/activate'));
    expect(n8n.pedidos.some((p) => p.ruta.startsWith('/webhook'))).toBe(false);
    const sondeo = n8n.pedidos.find((p) => p.ruta.includes('includeData=true'))!;
    expect(sondeo.ruta).toContain('workflowId=tmp-ficticio');
    expect(sondeo.ruta).toContain('limit=5');
  });
  it('acepta también la ejecución con los datos como texto JSON', async () => {
    expect(await lector({ datosComoTexto: true }).leer()).toHaveLength(3);
  });

  it('el flujo temporal GUARDA la ejecución (saveDataSuccessExecution all), usa la credencial del flujo vivo y pide FORMATTED_VALUE de A3:J', async () => {
    const { leer, n8n } = lector();
    await leer();
    const creado = n8n.pedidos.find((p) => p.metodo === 'POST' && p.ruta === '/api/v1/workflows')?.cuerpo as { settings: Record<string, unknown>; nodes: Array<{ credentials?: unknown; parameters: Record<string, unknown> }> };
    expect(creado.settings).toMatchObject({ saveDataSuccessExecution: 'all', saveManualExecutions: false });
    const hoja = creado.nodes.find((n) => n.parameters['operation'] === 'read') as unknown as { credentials: unknown; parameters: Record<string, unknown> };
    expect(hoja.credentials).toEqual({ googleApi: CRED });
    expect(hoja.parameters['documentId']).toEqual({ __rl: true, mode: 'id', value: PLANILLA });
    expect(hoja.parameters['sheetName']).toEqual({ __rl: true, mode: 'name', value: HOJA });
    expect(hoja.parameters['options']).toEqual({
      dataLocationOnSheet: { values: { rangeDefinition: 'specifyRangeA1', range: 'A3:J' } },
      outputFormatting: { values: { general: 'FORMATTED_VALUE', date: 'FORMATTED_STRING' } },
    });
  });

  it('NEGATIVA: la ejecución con error → error claro, y el flujo temporal y la ejecución se borran igual; el error no trae ids ni valores', async () => {
    const { leer, n8n } = lector({ ejecucion: 'error' });
    const e = await rechazo(leer);
    expect(e.code).toBe('n8n-ejecucion-con-error');
    sinValores(e);
    expect(delFlujos(n8n)).toHaveLength(1);
    expect(n8n.borradas).toEqual(['ej-ficticia-1']);
    expect(n8n.pedidos.some((p) => p.ruta.endsWith('/tmp-ficticio/deactivate'))).toBe(true);
  });
  it('NEGATIVA: sin ejecución exitosa en el tiempo máximo → n8n-sin-ejecucion, sondeando cada 5 s hasta 150 s, con la limpieza hecha', async () => {
    const esperas: number[] = [];
    const { leer, n8n } = lector({ ejecucion: 'ninguna' }, { esperar: async (ms: number) => { esperas.push(ms); } });
    const e = await rechazo(leer);
    expect(e.code).toBe('n8n-sin-ejecucion');
    sinValores(e);
    expect(esperas.every((ms) => ms === 5000)).toBe(true);
    expect(esperas.length).toBe(30);
    expect(delFlujos(n8n)).toHaveLength(1);
    expect(n8n.pedidos.some((p) => p.ruta.endsWith('/tmp-ficticio/deactivate'))).toBe(true);
  });
  it('NEGATIVA: una ejecución todavía en curso no se toma por exitosa (se espera hasta agotar el tiempo)', async () => {
    const { leer, n8n } = lector({ ejecucion: 'running' }, { sondeoMs: 50_000, maximoEsperaMs: 100_000 });
    expect((await rechazo(leer)).code).toBe('n8n-sin-ejecucion');
    expect(delFlujos(n8n)).toHaveLength(1);
  });
  it('el intervalo de sondeo y el máximo se configuran por deps', async () => {
    const esperas: number[] = [];
    const { leer } = lector({ ejecucion: 'ninguna' }, { esperar: async (ms: number) => { esperas.push(ms); }, sondeoMs: 1000, maximoEsperaMs: 3000 });
    await rechazo(leer);
    expect(esperas).toEqual([1000, 1000, 1000]);
  });
  it('NEGATIVA: si la ejecución llega sin la salida del nodo de lectura → n8n-ejecucion-sin-datos, y la ejecución se borra igual', async () => {
    for (const main0 of [null, 'texto', {}]) {
      const { leer, n8n } = lector({ main0 });
      const e = await rechazo(leer);
      expect(e.code).toBe('n8n-ejecucion-sin-datos');
      sinValores(e);
      expect(n8n.borradas).toEqual(['ej-ficticia-1']);
      expect(delFlujos(n8n)).toHaveLength(1);
    }
  });
  it('NEGATIVA: si el borrado de la ejecución falla, avisa SIN datos (con el sufijo), deja limpiezaFallida y aun así borra el flujo', async () => {
    const { leer, avisos, n8n } = lector({ falloBorradoEjecucion: true });
    await leer();
    expect(avisos.length).toBeGreaterThan(0);
    expect(avisos.join(' ')).toMatch(/ejecuciones guardadas/);
    for (const v of ['tmp-ficticio', 'ej-ficticia-1', PLANILLA, '59170000001']) expect(avisos.join(' '), v).not.toContain(v);
    expect(leer.estado.limpiezaFallida).toBe(true);
    expect(delFlujos(n8n)).toHaveLength(1);
  });
  it('NEGATIVA: un 500 al pedir las ejecuciones se informa solo por su código, y se limpia', async () => {
    const n8n = n8nDeMentira();
    const fetch = vi.fn(async (url: string, init: { method: string; body?: string }) => (new URL(url).pathname === '/api/v1/executions' && new URL(url).searchParams.get('includeData') ? { ok: false, status: 500, text: async () => '{}' } : n8n.fetch(url, init)));
    const leer = M.crearLectorDeMiniCrmN8n({ envFile: 'x', nombreFlujo: NOMBRE, crm: CRM, entorno: 'staging' }, {
      fetch, leerEnv: () => ({ N8N_BASE_URL: 'https://n8n.ejemplo.invalid', N8N_API_KEY: CLAVE_N8N, N8N_ENTORNO: 'staging' }), aleatorio: (n: number) => 'a'.repeat(n * 2), esperar: async () => {}, proceso: proceso(),
    });
    const e = await rechazo(leer);
    expect(e.code).toBe('n8n-ejecuciones-500');
    sinValores(e);
    expect(delFlujos(n8n)).toHaveLength(1);
  });

  it('NEGATIVA: si el borrado falla, avisa SIN ids y deja limpiezaFallida (la corrida sale con 3)', async () => {
    const { leer, avisos } = lector({ falloBorrado: true });
    await leer();
    expect(avisos).toHaveLength(1);
    for (const v of ['tmp-ficticio', PLANILLA]) expect(avisos[0]).not.toContain(v);
    expect(leer.estado.limpiezaFallida).toBe(true);
  });

  it('NEGATIVA: ante SIGINT durante la espera se borra el flujo temporal y se sale con 130 (una sola vez)', async () => {
    const o: Opciones = {};
    const { leer, n8n, p } = lector(o);
    o.alEjecuciones = () => { o.alEjecuciones = undefined; p.emitir('SIGINT'); };
    await leer().catch(() => null);
    await vi.waitFor(() => expect(p.exit).toHaveBeenCalledWith(130));
    expect(delFlujos(n8n)).toHaveLength(1);
    expect(Object.keys(p.manejadores)).toHaveLength(0);
  });

  it('NEGATIVA: dos credenciales de Google distintas en el flujo vivo → credencial-ambigua, sin crear nada', async () => {
    const { leer, n8n } = lector({ flujo: flujoVivo([CRED, { id: 'cred-ficticia-2', name: 'otra' }]) });
    const e = await rechazo(leer);
    expect(e.code).toBe('credencial-ambigua');
    sinValores(e);
    expect(n8n.pedidos.some((p) => p.metodo === 'POST' && p.ruta === '/api/v1/workflows')).toBe(false);
  });
  it('la misma credencial repetida en varios nodos NO es ambigua', () => {
    expect(M.extraerConfigDelFlujo(flujoVivo([CRED, CRED, CRED])).credencial).toEqual(CRED);
  });

  it('NEGATIVA: 0 flujos activos con ese nombre → flujo-no-encontrado; un flujo inactivo no cuenta', async () => {
    for (const paginas of [[{ data: [], nextCursor: null }], [{ data: [{ id: 'a', name: NOMBRE, active: false }], nextCursor: null }], [{ data: [{ id: 'a', name: 'otro', active: true }], nextCursor: null }]]) {
      const e = await rechazo(lector({ paginas }).leer);
      expect(e.code).toBe('flujo-no-encontrado');
      sinValores(e);
    }
  });
  it('NEGATIVA: 2 flujos activos con ese nombre → flujo-ambiguo (no se elige uno)', async () => {
    const { leer, n8n } = lector({ paginas: [{ data: [{ id: 'a', name: NOMBRE, active: true }, { id: 'b', name: NOMBRE, active: true }], nextCursor: null }] });
    expect((await rechazo(leer)).code).toBe('flujo-ambiguo');
    expect(n8n.pedidos.some((p) => p.metodo === 'POST')).toBe(false);
  });
  it('la paginación: encuentra el flujo en la página 2, y lo duplicado entre páginas también es ambiguo', async () => {
    const otro = { id: 'x', name: 'otro', active: true };
    const ok = await lector({ paginas: [{ data: [otro], nextCursor: '1' }, { data: [{ id: 'wf-ficticio-1', name: NOMBRE, active: true }], nextCursor: null }] }).leer();
    expect(ok).toHaveLength(3);
    const dup = await rechazo(lector({ paginas: [{ data: [{ id: 'a', name: NOMBRE, active: true }], nextCursor: '1' }, { data: [{ id: 'b', name: NOMBRE, active: true }], nextCursor: null }] }).leer);
    expect(dup.code).toBe('flujo-ambiguo');
  });

  it('NEGATIVA: si un título de columna no coincide → encabezados (no se adivina), y el temporal y la ejecución se borran', async () => {
    const mal = ITEMS.map((i) => { const { 'Teléfono WhatsApp': t, ...resto } = i; return { ...resto, Celular: t }; });
    const { leer, n8n } = lector({ items: mal });
    const e = await rechazo(leer);
    expect(e.code).toBe('encabezados');
    sinValores(e);
    expect(delFlujos(n8n)).toHaveLength(1);
    expect(n8n.borradas).toEqual(['ej-ficticia-1']);
    // Sin ningún ítem no se pueden verificar los encabezados: falla claro (hoja vacía) y limpia igual.
    const vacia = lector({ items: [] });
    const ev = await rechazo(vacia.leer);
    expect(ev.code).toBe('hoja-vacia');
    sinValores(ev);
    expect(delFlujos(vacia.n8n)).toHaveLength(1);
    expect(vacia.n8n.borradas).toEqual(['ej-ficticia-1']);
  });

  it('NEGATIVA: el flujo vivo sin planilla o con un marcador no se usa', async () => {
    for (const valor of ['', 'REEMPLAZAR_PLANILLA', '={{ $json.x }}']) {
      const flujo = { nodes: [{ name: 'Config base', parameters: { assignments: { assignments: [{ name: 'planillaProspectosId', value: valor }, { name: 'planillaProspectosHoja', value: HOJA }] } } }, { type: 'x', credentials: { googleApi: CRED } }] };
      const e = await rechazo(lector({ flujo }).leer);
      expect(e.code).toBe('n8n-sin-planilla');
      sinValores(e);
    }
  });

  it('NEGATIVA: sin https (salvo esta máquina) o sin clave no se llama a n8n', async () => {
    for (const env of [{ N8N_BASE_URL: 'http://n8n.ejemplo.invalid', N8N_API_KEY: CLAVE_N8N, N8N_ENTORNO: 'staging' }, { N8N_BASE_URL: 'https://n8n.ejemplo.invalid', N8N_ENTORNO: 'staging' }, { N8N_ENTORNO: 'staging' }]) {
      const { leer, n8n } = lector({}, { leerEnv: () => env });
      const e = await rechazo(leer);
      expect(['n8n-sin-https', 'sin-n8n']).toContain(e.code);
      expect(n8n.fetch).not.toHaveBeenCalled();
    }
  });
  it('NEGATIVA: un 401 de n8n se informa solo por su código', async () => {
    const e = await rechazo(lector({ respuestaLista: 401 }).leer);
    expect(e.code).toBe('n8n-http-401');
    sinValores(e);
  });
  it('NEGATIVA: un mapa crm sin las columnas de teléfono, fecha o etapa no crea el lector', () => {
    expect(() => M.crearLectorDeMiniCrmN8n({ envFile: 'x', nombreFlujo: NOMBRE, crm: { filaEncabezados: 3, columnas: { telefono: CRM.columnas.telefono } } })).toThrow();
    expect(() => M.crearLectorDeMiniCrmN8n({ envFile: 'x', nombreFlujo: '', crm: CRM })).toThrow();
  });
});

describe('diagnóstico del error de n8n y nodo igual al del flujo vivo', () => {
  it('NEGATIVA: la ejecución con error imprime el nodo y el mensaje SANEADOS (sin token, dígitos largos ni URL) antes de borrar la ejecución', async () => {
    const mensaje = 'Credential scopes missing for 1AbCdEfGhIjKlMnOpQrStUvWxYz0123 at https://sheets.example.invalid/v4/x?key=zzz id 59170000001';
    const { leer, avisos, n8n } = lector({ ejecucion: 'error', errorN8n: { nodo: 'Leer', message: mensaje, description: 'd'.repeat(500) } });
    const e = await rechazo(leer);
    expect(e.code).toBe('n8n-ejecucion-con-error');
    const t = avisos.join('\n');
    expect(t).toContain('«Leer»');
    expect(t).toContain('Credential scopes missing');
    expect(t).toContain('<url>');
    for (const v of ['1AbCdEfGhIjKlMnOpQrStUvWxYz0123', '59170000001', 'sheets.example.invalid', CLAVE_N8N, PLANILLA, CRED.id]) expect(t, v).not.toContain(v);
    expect(t.length).toBeLessThan(450);
    expect(n8n.borradas).toEqual(['ej-ficticia-1']);
  });
  it('NEGATIVA: el diagnóstico nunca trae un ítem de la hoja con teléfono', async () => {
    const { leer, avisos } = lector({ ejecucion: 'error' });
    await rechazo(leer);
    const t = avisos.join('\n');
    expect(t).not.toContain('59170000001');
    expect(t).not.toContain('Nuevo');
    expect(t).toContain('sin mensaje');
  });
  it('el nodo de lectura es igual en tipo, versión, autenticación y forma al de «Leer IDs de la planilla» del flujo vivo del chat', () => {
    const vivo = JSON.parse(readFileSync(new URL('../../../../Flujos/clientes/novuchat/chat-novuchat.novuchat.json', import.meta.url), 'utf8')) as { nodes: Array<{ name: string; type: string; typeVersion: number; parameters: Record<string, unknown>; credentials?: Record<string, unknown> }> };
    const ref = vivo.nodes.find((n) => n.name === 'Leer IDs de la planilla')!;
    expect(ref).toBeDefined();
    const mio = M.flujoTemporal({ planillaId: PLANILLA, hoja: HOJA, credencial: CRED, fila: 3, ultima: 'J' }).nodes.find((n) => n.name === 'Leer')! as unknown as typeof ref;
    expect(mio.type).toBe(ref.type);
    expect(mio.typeVersion).toBe(ref.typeVersion);
    for (const k of ['authentication', 'resource', 'operation']) expect(mio.parameters[k], k).toBe(ref.parameters[k]);
    // Misma forma de documentId y sheetName (recurso por id / por nombre), con literal en vez de expresión.
    for (const k of ['documentId', 'sheetName']) {
      const a = mio.parameters[k] as Record<string, unknown>; const b = ref.parameters[k] as Record<string, unknown>;
      expect(Object.keys(a).sort(), k).toEqual(Object.keys(b).sort());
      expect(a['__rl']).toBe(b['__rl']); expect(a['mode']).toBe(b['mode']);
      expect(String(a['value']).startsWith('='), k).toBe(false);
    }
    expect(Object.keys(mio.credentials ?? {})).toEqual(Object.keys(ref.credentials ?? {}));
    expect((mio.parameters['options'] as Record<string, unknown>)['outputFormatting']).toEqual((ref.parameters['options'] as Record<string, unknown>)['outputFormatting']);
  });
});

describe('seguridad de la lectura (28/11/2026, rehecha por ejecución el 29/11): sin endpoint expuesto, entorno y sufijo para borrar a mano', () => {
  const flujoDe = (n8n: { pedidos: Pedido[] }) => n8n.pedidos.find((p) => p.metodo === 'POST' && p.ruta === '/api/v1/workflows')?.cuerpo as ReturnType<typeof M.flujoTemporal>;
  it('GUARDIA POR ESTRUCTURA: el flujo temporal NO tiene ningún nodo webhook ni IF; solo Schedule Trigger -> Leer, y Leer solo la alimenta el Schedule', async () => {
    const { leer, n8n } = lector();
    await leer();
    const f = flujoDe(n8n);
    for (const n of f.nodes) {
      expect(n.type.toLowerCase(), n.name).not.toContain('webhook');
      expect(n.type, n.name).not.toBe('n8n-nodes-base.if');
    }
    expect(JSON.stringify(f)).not.toMatch(/webhook|x-novuchat-lectura|"path"|responseMode/i);
    expect(f.nodes.map((n) => n.type)).toEqual(['n8n-nodes-base.scheduleTrigger', 'n8n-nodes-base.googleSheets']);
    for (const n of f.nodes) expect(n.type, n.name).not.toBe('n8n-nodes-base.httpRequest');
    const sched = f.nodes[0]!;
    expect(sched).toMatchObject({ typeVersion: 1.2, parameters: { rule: { interval: [{ field: 'minutes', minutesInterval: 1 }] } } });
    expect(Object.keys(f.connections)).toEqual([sched.name]);
    expect(f.connections[sched.name]!.main[0]!.map((c) => c.node)).toEqual(['Leer']);
    // Solo lectura: el único nodo de Sheets es de lectura, con cuenta de servicio y versión 4.7.
    const sheets = f.nodes.filter((n) => n.type === 'n8n-nodes-base.googleSheets');
    expect(sheets).toHaveLength(1);
    expect(sheets[0]).toMatchObject({ typeVersion: 4.7, parameters: { authentication: 'serviceAccount', resource: 'sheet', operation: 'read' } });
    expect(sheets.every((n) => n.parameters['operation'] === 'read')).toBe(true);
  });
  it('la lectura no hace ninguna petición fuera de /api/v1 (nada de /webhook) y los avisos no traen datos', async () => {
    const { leer, n8n, avisos } = lector();
    await leer();
    for (const p of n8n.pedidos) expect(p.ruta.startsWith('/api/v1/'), p.ruta).toBe(true);
    expect(avisos).toEqual([]);
  });
  it('flujoTemporal ya no pide camino, webhook ni secreto', () => {
    const f = M.flujoTemporal({ planillaId: 'p', hoja: 'h', credencial: CRED, fila: 3, ultima: 'J' });
    expect(f.nodes).toHaveLength(2);
    expect(f.settings).toMatchObject({ saveDataSuccessExecution: 'all' });
  });
  it('NEGATIVA: entorno cruzado (n8n de staging con --proyecto de producción y al revés), sin N8N_ENTORNO o con un valor raro: no se llama a n8n', async () => {
    for (const [entorno, declarado] of [['produccion', 'staging'], ['staging', 'produccion'], ['produccion', undefined], ['staging', 'cualquiera'], ['emulador', 'produccion']] as const) {
      const n8n = n8nDeMentira();
      const leer = M.crearLectorDeMiniCrmN8n({ envFile: 'x', nombreFlujo: NOMBRE, crm: CRM, entorno }, {
        fetch: n8n.fetch, leerEnv: () => ({ N8N_BASE_URL: 'https://n8n.ejemplo.invalid', N8N_API_KEY: CLAVE_N8N, ...(declarado ? { N8N_ENTORNO: declarado } : {}) }), proceso: proceso(),
      });
      const e = await rechazo(leer);
      expect(e.code, `${entorno}/${declarado}`).toBe('entorno-cruzado');
      sinValores(e);
      expect(n8n.fetch).not.toHaveBeenCalled();
    }
  });
  it('comprobarEntornoDeN8n: producción con producción, staging con staging y emulador con staging valen; el resto se niega', () => {
    expect(M.comprobarEntornoDeN8n('produccion', { N8N_ENTORNO: 'produccion' }).ok).toBe(true);
    expect(M.comprobarEntornoDeN8n('staging', { N8N_ENTORNO: 'staging' }).ok).toBe(true);
    expect(M.comprobarEntornoDeN8n('emulador', { N8N_ENTORNO: 'staging' }).ok).toBe(true);
    expect(M.comprobarEntornoDeN8n('emulador', { N8N_ENTORNO: 'produccion' }).ok).toBe(false);
    expect(M.comprobarEntornoDeN8n('produccion', {}).ok).toBe(false);
    expect(M.comprobarEntornoDeN8n('otro', { N8N_ENTORNO: 'staging' }).ok).toBe(false);
  });
  it('si la limpieza falla el aviso trae el sufijo único del nombre (para borrarlo a mano), sin el camino del webhook, el secreto, ids ni la URL', async () => {
    const { leer, avisos, n8n } = lector({ falloBorrado: true }, { aleatorio: (n: number) => (n === 4 ? 'f00dcafe' : 'a'.repeat(n * 2)) });
    await leer();
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toContain('f00dcafe');
    const nombreCreado = (flujoDe(n8n) as unknown as { name: string }).name;
    expect(nombreCreado).toMatch(/f00dcafe$/);
    for (const v of ['a'.repeat(48), 'tmp-ficticio', PLANILLA, 'https://', '/webhook']) expect(avisos[0], v).not.toContain(v);
  });
});

// Ctrl-C y SIGTERM con los DOS oyentes reales (el de la corrida, `instalarInterrupcion`, y el del lector) sobre un `proceso` compartido.
describe('interrupción: el flujo temporal se borra ANTES de salir', () => {
  const compuerta = () => { let abrir!: () => void; const espera = new Promise<void>((r) => { abrir = r; }); return { espera, abrir }; };

  /** n8n de mentira con compuertas en el POST de creación y en el DELETE, y el proceso compartido con los dos oyentes reales. */
  function montaje(o: Opciones & { retenerPost?: boolean; retenerDelete?: boolean; falloPost?: boolean; existentes?: Array<{ id: string; name: string; active: boolean }> } = {}) {
    const postG = compuerta(); const delG = compuerta();
    const n8n = n8nDeMentira(o);
    const llamadas: string[] = [];
    const fetch = vi.fn(async (url: string, init: { method: string; body?: string }) => {
      const u = new URL(url);
      llamadas.push(`${init.method} ${u.pathname}${u.searchParams.get('includeData') ? '?includeData' : ''}`);
      if (init.method === 'POST' && u.pathname === '/api/v1/workflows') {
        if (o.falloPost) { await n8n.fetch(url, init); throw new Error('red caída'); }
        if (o.retenerPost) await postG.espera;
      }
      if (init.method === 'DELETE' && u.pathname.startsWith('/api/v1/workflows/') && o.retenerDelete) await delG.espera;
      if (init.method === 'GET' && u.pathname === '/api/v1/workflows' && o.existentes && n8n.pedidos.some((q) => q.metodo === 'POST' && q.ruta === '/api/v1/workflows')) {
        const creado = n8n.pedidos.find((q) => q.metodo === 'POST' && q.ruta === '/api/v1/workflows')?.cuerpo as { name: string };
        return { ok: true, status: 200, text: async () => JSON.stringify({ data: [{ id: 'huerfano-ficticio', name: creado.name, active: true }, ...o.existentes!], nextCursor: null }) };
      }
      return n8n.fetch(url, init);
    });
    const proceso = Object.assign(new EventEmitter(), { exit: vi.fn(), off: undefined as unknown });
    proceso.off = (e: string, f: (...a: unknown[]) => void) => proceso.removeListener(e, f);
    const avisos: string[] = [];
    const leer = M.crearLectorDeMiniCrmN8n({ envFile: 'no-se-lee', nombreFlujo: NOMBRE, crm: CRM, entorno: 'staging' }, {
      fetch, leerEnv: () => ({ N8N_BASE_URL: 'https://n8n.ejemplo.invalid', N8N_API_KEY: CLAVE_N8N, N8N_ENTORNO: 'staging' }), aleatorio: (n: number) => 'a'.repeat(n * 2), esperar: async () => {}, aviso: (t: string) => avisos.push(t), proceso,
    });
    // El oyente de la corrida se instala ANTES que el del lector (como en `principal`): es el orden que dejaba salir antes de limpiar.
    const escritos: string[] = [];
    C.instalarInterrupcion(proceso, { estado: 'antes' }, leer, (t: string) => escritos.push(t));
    return { leer, proceso, n8n, postG, delG, llamadas, avisos, escritos };
  }
  const borrados = (m: { n8n: { pedidos: Pedido[] } }) => m.n8n.pedidos.filter((q) => q.metodo === 'DELETE').length;

  for (const senal of ['SIGINT', 'SIGTERM']) {
    it(`NEGATIVA: ${senal} durante la espera NO sale hasta que el flujo temporal se borró (una sola vez)`, async () => {
      const m = montaje({ retenerDelete: true });
      const p = m.leer().catch(() => null);
      await vi.waitFor(() => expect(m.llamadas.some((l) => l.startsWith('GET /api/v1/executions?includeData'))).toBe(true));
      m.proceso.emit(senal);
      await vi.waitFor(() => expect(m.llamadas).toContain('DELETE /api/v1/workflows/tmp-ficticio'));
      expect(m.proceso.exit).not.toHaveBeenCalled(); // con el borrado en vuelo, salir sería dejar el flujo temporal vivo
      m.delG.abrir();
      await vi.waitFor(() => expect(m.proceso.exit).toHaveBeenCalledWith(130));
      await p;
      expect(m.llamadas.filter((l) => l.startsWith('DELETE /api/v1/workflows/'))).toHaveLength(1);
      expect(m.proceso.listenerCount(senal)).toBe(1); // el del lector se quitó; el de la corrida (`instalarInterrupcion`) es del proceso y queda hasta que sale
    });
  }

  for (const senal of ['SIGINT', 'SIGTERM']) {
    it(`NEGATIVA: una SEGUNDA ${senal} durante la limpieza se ignora con aviso «espere»: no sale antes, no limpia dos veces y el flujo temporal no queda vivo`, async () => {
      const m = montaje({ retenerDelete: true });
      const p = m.leer().catch(() => null);
      await vi.waitFor(() => expect(m.llamadas.some((l) => l.startsWith('GET /api/v1/executions?includeData'))).toBe(true));
      m.proceso.emit(senal);
      await vi.waitFor(() => expect(m.llamadas).toContain('DELETE /api/v1/workflows/tmp-ficticio'));
      m.proceso.emit(senal); // la segunda Ctrl-C, con el borrado en vuelo
      m.proceso.emit(senal);
      expect(m.proceso.exit).not.toHaveBeenCalled();
      expect(m.escritos.some((t) => /espere/i.test(t))).toBe(true);
      expect(m.avisos.some((t) => /espere/i.test(t))).toBe(true);
      expect(m.proceso.listenerCount(senal)).toBeGreaterThan(0); // los oyentes siguen puestos: nada deja morir al proceso
      m.delG.abrir();
      await vi.waitFor(() => expect(m.proceso.exit).toHaveBeenCalledWith(130));
      await p;
      for (const llamada of m.proceso.exit.mock.calls) expect(llamada).toEqual([130]); // los dos oyentes salen con 130, ya con el borrado hecho
      expect(m.llamadas.filter((l) => l.startsWith('DELETE /api/v1/workflows/'))).toHaveLength(1);
    });
  }

  it('NEGATIVA: la señal durante el POST /workflows espera la creación, borra el flujo creado y no lo activa', async () => {
    const m = montaje({ retenerPost: true });
    const p = m.leer().catch(() => null);
    await vi.waitFor(() => expect(m.llamadas).toContain('POST /api/v1/workflows'));
    m.proceso.emit('SIGINT');
    m.postG.abrir();
    await vi.waitFor(() => expect(m.proceso.exit).toHaveBeenCalledWith(130));
    await p;
    expect(m.llamadas).toContain('DELETE /api/v1/workflows/tmp-ficticio');
    expect(m.llamadas.some((l) => l.includes('/activate'))).toBe(false);
    expect(m.llamadas.some((l) => l.startsWith('GET /api/v1/executions?includeData'))).toBe(false);
  });

  it('NEGATIVA: si la creación queda en duda (sin respuesta), se borra POR NOMBRE, que es único por corrida', async () => {
    const m = montaje({ falloPost: true, existentes: [{ id: 'otro-ficticio', name: 'otro flujo', active: true }] });
    const e = await rechazo(m.leer);
    expect(e.message).toBe('red caída');
    const creado = m.n8n.pedidos.find((q) => q.metodo === 'POST' && q.ruta === '/api/v1/workflows')?.cuerpo as { name: string };
    expect(creado.name).toMatch(/^TEMPORAL lectura miniCRM campaña \(borrar\) [a-f0-9]{8}$/);
    expect(m.llamadas).toContain('DELETE /api/v1/workflows/huerfano-ficticio');
    expect(m.llamadas).not.toContain('DELETE /api/v1/workflows/otro-ficticio');
  });
});

