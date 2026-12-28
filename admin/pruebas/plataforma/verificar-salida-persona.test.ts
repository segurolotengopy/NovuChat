/**
 * `scripts/plataforma/verificar-salida-persona.mjs` — verificador de SOLO LECTURA de la «Salida de persona».
 * Sin red ni emulador: Firestore, gcloud, n8n y el timbre son dobles inyectados. Se afirma que cada chequeo
 * da OK / FALLA / NO SE PUDO, que NUNCA se imprime un valor (se siembra el secreto con marcadores y se
 * revisa la salida completa), que Bellido se niega, que `--encender` no invoca nada sin todo OK y no escribe
 * sin `--aplicar`, y que con n8n inaccesible el resultado es NO SE PUDO con salida distinta de 0.
 */
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { entornoDelEmulador } from '../core/entorno-del-hijo.ts';

const aqui = dirname(fileURLToPath(import.meta.url));
const ADMIN = join(aqui, '..', '..');
const RAIZ = join(ADMIN, '..');
const SCRIPT = join(ADMIN, 'scripts', 'plataforma', 'verificar-salida-persona.mjs');
const ENVOLTORIO = join(RAIZ, 'scripts', 'verificar-salida-persona.sh');

type R = { id: string; estado: string; motivo: string; aviso?: string; tipoEnvio?: string };
const mod = await import('../../scripts/plataforma/verificar-salida-persona.mjs') as unknown as {
  chequeoAdjuntos: (nodos: unknown[], conexiones: unknown, medios: boolean, canal?: string) => Record<string, unknown>;
  analizarArgumentos: (a: string[], env?: Record<string, string>) => { ok: boolean; problemas?: string[]; cfg?: Record<string, unknown> };
  verificar: (cfg: Record<string, unknown>, deps: Record<string, unknown>) => Promise<number>;
  chequeoTimbre: (ruta: string | null, post: (u: string, c: string) => Promise<number>, real?: string) => Promise<R>;
  leerEntornoN8n: (a: string | null, e?: Record<string, string>) => { base: string; clave: string };
  nombreDelFlujo: (a: string) => string;
  crearLectorN8n: (e: { base: string; clave: string }, f: typeof fetch, esperas?: { corta: number; lista: number }) => (ruta: string) => Promise<{ status: number; json: unknown }>;
};

// ---- marcadores: NINGUNO debe aparecer en la salida ----
const M = {
  capacidad: 'CAPACIDAD-MARCADOR-XYZ123',
  clave: 'CLAVE-MARCADOR-ABCDEF99',
  claveN8n: 'N8NKEYMARCADOR',
  proyProd: 'proyecto-prod-marcador',
  proyStg: 'proyecto-stg-marcador',
  host: 'n8n.ejemplo.test',
};
const HOST_EMU = '127.0.0.1:1';
const PROY_DEMO = 'demo-novuchat-pruebas';
const ALIAS = 'cliente09';
const TENANT = 'tienda-prueba';
const PHONE = '999999000000777'; // sintético: solo dígitos, como un phoneNumberId
const ENV = { GCP_PROJECT_ID_PROD: M.proyProd, GCP_PROJECT_ID_STAGING: M.proyStg };
const RUTA = `https://${M.host}/webhook/${M.capacidad}`;
const MAPA = JSON.stringify({ [ALIAS]: { ruta: RUTA, clave: M.clave } });

const cfgBase = (extra: Record<string, unknown> = {}) => ({
  proyecto: M.proyProd, entorno: 'produccion', alias: ALIAS, tenant: TENANT, envArchivo: null,
  probarTimbre: false, encender: false, aplicar: false, respaldo: null, confirmo: null, ...extra,
});

// ---- dobles ----
type Over = {
  ruta?: Record<string, unknown> | null; rutas?: number; ficha?: Record<string, unknown> | null; dbFalla?: boolean;
  funciones?: Record<string, string>; gcloudFalla?: boolean; versionSecreto?: string; mapa?: string; mapaLatest?: string; logs?: string; totales?: string;
  workflow?: Record<string, unknown>; n8nCaido?: boolean; ejecuciones?: unknown; n8nEntorno?: { base: string; clave: string };
  timbre?: number; encenderCodigo?: number; asistentes?: unknown[];
};
const nodosOk = () => [
  { name: 'Timbre', parameters: { path: M.capacidad, authentication: 'headerAuth' }, credentials: { httpHeaderAuth: { id: 'c1', name: 'Timbre cred' } } },
  { name: 'Config base', parameters: { assignments: { assignments: [{ name: 'phoneNumberId', value: PHONE }] } } },
  { name: 'Reclamar', credentials: { httpHeaderAuth: { id: 'c2', name: 'Ingesta cred' } } },
  { name: 'Confirmar', credentials: { httpHeaderAuth: { id: 'c2', name: 'Ingesta cred' } } },
  { name: 'Enviar por el relé', credentials: { httpHeaderAuth: { id: 'c3', name: 'Rele cred' } } },
  { name: 'Enviar por Graph', credentials: { whatsAppApi: { id: 'c4', name: 'Graph cred' } } },
];
// El asistente PUBLICADO del número (lo que 4h coteja contra la ruta): un Set con el número y un HTTP que envía.
const URL_RELE = 'http://rele.interno.test:8080';
const URLS = { rele: `${URL_RELE}/v1/envio/mensajes/123`, graph: 'https://graph.facebook.com/v26.0/123/messages' };
const asistente = (canal: 'rele' | 'graph', o: { phone?: string; active?: boolean; id?: string; nombre?: string; desactivado?: boolean } = {}) => ({
  id: o.id ?? 'a1', name: o.nombre ?? 'Asistente sintetico', active: o.active ?? true, versionId: 'av1', activeVersionId: 'av1',
  nodes: [
    { name: 'Config base', type: 'n8n-nodes-base.set', parameters: { assignments: { assignments: [{ name: 'phoneNumberIdEsperado', value: o.phone ?? PHONE }] } } },
    { name: 'Enviar', type: 'n8n-nodes-base.httpRequest', ...(o.desactivado ? { disabled: true } : {}), parameters: { url: URLS[canal] } },
  ],
});
const nodosRele = () => [
  ...nodosOk().filter((n) => !['Enviar por Graph', 'Config base'].includes(n.name)),
  { name: 'Config base', parameters: { assignments: { assignments: [{ name: 'phoneNumberId', value: PHONE }, { name: 'releBaseUrl', value: URL_RELE }] } } },
];
const flujoOk = () => ({ id: 'w1', name: `NovuChat — Salida de persona (${ALIAS})`, active: true, versionId: 'v9', activeVersionId: 'v9', nodes: nodosOk() });
const reciente = (status: string) => ({ status, startedAt: new Date(Date.now() - 60_000).toISOString() });

function mundo(o: Over = {}) {
  const llamadas = { gcloud: [] as string[][], n8n: [] as string[], timbre: [] as string[], encender: [] as string[][], escrituras: 0 };
  const rutaDoc = o.ruta === null ? null : { tenantId: TENANT, estado: 'activo', aliasSecreto: ALIAS, ...(o.ruta ?? {}) };
  const ficha = o.ficha === null ? null : { nombre: 'Tienda Sintetica', estado: 'activo', consolaConversaciones: 'nueva', ...(o.ficha ?? {}) };
  const db = {
    collection: () => ({
      where: () => ({
        get: async () => {
          if (o.dbFalla) throw Object.assign(new Error(M.clave), { code: 'unavailable' });
          const n = o.rutas ?? (rutaDoc ? 1 : 0);
          return { docs: Array.from({ length: n }, () => ({ id: PHONE, data: () => rutaDoc })) };
        },
      }),
    }),
    doc: () => ({ get: async () => ({ exists: ficha !== null, data: () => ficha }) }),
    set: () => { llamadas.escrituras++; }, update: () => { llamadas.escrituras++; },
  };
  const funciones = o.funciones ?? {};
  const gcloud = (args: string[]) => {
    llamadas.gcloud.push(args);
    if (o.gcloudFalla) return { code: 1, stdout: '' };
    if (args[0] === 'functions') {
      const nombre = args[2]!;
      const j: Record<string, unknown> = { state: funciones[nombre] ?? 'ACTIVE', serviceConfig: {} };
      if (nombre === 'enviarComoPersona') (j['serviceConfig'] as Record<string, unknown>)['secretEnvironmentVariables'] = [{ key: 'SALIDA_PERSONA_RUTAS', secret: 'SALIDA_PERSONA_RUTAS', version: o.versionSecreto ?? '3' }];
      return { code: 0, stdout: JSON.stringify(j) };
    }
    if (args[0] === 'secrets') return { code: 0, stdout: args[3] === 'latest' ? (o.mapaLatest ?? o.mapa ?? MAPA) : (o.mapa ?? MAPA) };
    if (args[0] === 'logging') return { code: 0, stdout: args[2]!.includes('status=401') ? (o.logs ?? '[]') : (o.totales ?? '[{},{}]') };
    return { code: 1, stdout: '' };
  };
  const n8n = async (ruta: string) => {
    llamadas.n8n.push(ruta);
    if (o.n8nCaido) return { status: 0, json: null };
    if (ruta.startsWith('/workflows?')) return { status: 200, json: { data: [{ id: 'w1', name: `NovuChat — Salida de persona (${ALIAS})` }, ...(o.asistentes ?? [asistente(o.ruta?.['canalSalida'] === 'rele' ? 'rele' : 'graph')])], nextCursor: null } };
    if (ruta.startsWith('/workflows/')) return { status: 200, json: { ...flujoOk(), ...(o.workflow ?? {}) } };
    if (ruta.startsWith('/executions')) return { status: 200, json: { data: o.ejecuciones ?? [reciente('success'), reciente('success')] } };
    return { status: 404, json: null };
  };
  const salida: string[] = [];
  const deps = {
    db, gcloud, n8n,
    n8nEntorno: o.n8nEntorno ?? { base: `https://${M.host}`, clave: M.claveN8n },
    postTimbre: async (u: string, c: string) => { llamadas.timbre.push(c); void u; return o.timbre ?? 403; },
    encender: (args: string[]) => { llamadas.encender.push(args); return o.encenderCodigo ?? 1; },
    env: ENV, log: (t: string) => salida.push(t),
  };
  return { deps, llamadas, texto: () => salida.join('\n') };
}

async function corre(o: Over = {}, cfg: Record<string, unknown> = {}) {
  const m = mundo(o);
  const codigo = await mod.verificar(cfgBase(cfg), m.deps);
  const texto = m.texto();
  const estado = (id: string) => {
    const l = texto.split('\n').find((x) => new RegExp(`^\\s+\\[[A-Z ]+\\]\\s+${id}\\s`).test(x)) ?? '';
    return /\[(OK|FALLA|NO SE PUDO)\s*\]/.exec(l)?.[1] ?? 'AUSENTE';
  };
  return { ...m, codigo, texto, estado };
}

const SECRETOS = [M.capacidad, M.clave, M.claveN8n, M.proyProd, M.proyStg, PHONE];
const sinSecretos = (texto: string) => { for (const s of SECRETOS) expect(texto).not.toContain(s); };

// ===========================================================================
describe('argumentos hostiles', () => {
  const buenos = ['--proyecto', M.proyProd, '--alias', ALIAS, '--tenant', TENANT];
  it('los buenos pasan y producción se etiqueta sin id', () => {
    const r = mod.analizarArgumentos(buenos, ENV);
    expect(r.ok).toBe(true);
    expect(r.cfg?.['entorno']).toBe('produccion');
  });
  it.each([
    ['sin nada', []],
    ['suelto', [...buenos, 'sobra']],
    ['opción desconocida', [...buenos, '--rm']],
    ['opción repetida', [...buenos, '--alias', 'otro1']],
    ['valor faltante', ['--proyecto', '--alias', ALIAS, '--tenant', TENANT]],
    ['alias con ruta', ['--proyecto', M.proyProd, '--alias', '../x', '--tenant', TENANT]],
    ['alias con espacio', ['--proyecto', M.proyProd, '--alias', 'a b', '--tenant', TENANT]],
    ['tenant con comas', ['--proyecto', M.proyProd, '--alias', ALIAS, '--tenant', 'a-b,c-d']],
    ['tenant con mayúsculas', ['--proyecto', M.proyProd, '--alias', ALIAS, '--tenant', 'Tienda']],
    ['proyecto fuera de la lista blanca', ['--proyecto', 'otro-proyecto-x', '--alias', ALIAS, '--tenant', TENANT]],
    ['aplicar sin encender', [...buenos, '--aplicar']],
    ['respaldo sin encender', [...buenos, '--respaldo', '/tmp/x']],
    ['aplicar sin respaldo', [...buenos, '--encender', '--aplicar', '--confirmo-produccion', TENANT]],
    ['aplicar a producción sin confirmo', [...buenos, '--encender', '--aplicar', '--respaldo', '/tmp/x']],
    ['confirmo que no coincide', [...buenos, '--encender', '--aplicar', '--respaldo', '/tmp/x', '--confirmo-produccion', 'otro-comercio']],
  ])('se niega: %s', (_n, argv) => {
    expect(mod.analizarArgumentos(argv as string[], ENV).ok).toBe(false);
  });
  it('un comercio de NOVUCHAT_TENANTS_EXCLUIDOS se niega (el mecanismo sigue; Bellido ya no está en la lista, 08/11/2026)', () => {
    const exc = { ...ENV, NOVUCHAT_TENANTS_EXCLUIDOS: 'tienda-excluida' };
    for (const t of ['tienda-excluida', 'clinica-tienda-excluida-2']) {
      expect(mod.analizarArgumentos(['--proyecto', M.proyProd, '--alias', ALIAS, '--tenant', t], exc).ok).toBe(false);
    }
    expect(mod.analizarArgumentos(['--proyecto', M.proyProd, '--alias', ALIAS, '--tenant', 'bellido'], ENV).ok).toBe(true);
  });
  it('sin la lista blanca en el entorno se niega', () => {
    expect(mod.analizarArgumentos(buenos, {}).ok).toBe(false);
  });
  it('--encender seco y --probar-timbre son válidos', () => {
    expect(mod.analizarArgumentos([...buenos, '--encender', '--probar-timbre'], ENV).ok).toBe(true);
  });
  it('--encender --aplicar completo es válido', () => {
    const r = mod.analizarArgumentos([...buenos, '--encender', '--aplicar', '--respaldo', '/tmp/x', '--confirmo-produccion', TENANT], ENV);
    expect(r.ok).toBe(true);
  });
  it('el entorno de n8n exige https sin ruta y una clave de forma simple', () => {
    expect(mod.leerEntornoN8n(null, { N8N_BASE_URL: 'https://x.test/api', N8N_API_KEY: 'abc' }).base).toBe('');
    expect(mod.leerEntornoN8n(null, { N8N_BASE_URL: 'http://x.test', N8N_API_KEY: 'abc' }).base).toBe('');
    expect(mod.leerEntornoN8n(null, { N8N_BASE_URL: 'https://x.test', N8N_API_KEY: 'a b' }).clave).toBe('');
    expect(mod.leerEntornoN8n(null, { N8N_BASE_URL: 'https://x.test', N8N_API_KEY: 'abc' })).toEqual({ base: 'https://x.test', clave: 'abc' });
  });
});

describe('el proceso (sin red: los argumentos malos salen antes de tocar nada)', () => {
  const corrida = (args: string[]) => spawnSync(process.execPath, [SCRIPT, ...args], { env: entornoDelEmulador(HOST_EMU), encoding: 'utf8' });
  it('un comercio excluido por NOVUCHAT_TENANTS_EXCLUIDOS: salida 2 y sin id de proyecto', () => {
    const r = spawnSync(process.execPath, [SCRIPT, '--proyecto', PROY_DEMO, '--alias', ALIAS, '--tenant', 'tienda-excluida'], { env: entornoDelEmulador(HOST_EMU, { NOVUCHAT_TENANTS_EXCLUIDOS: 'tienda-excluida' }), encoding: 'utf8' });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('EXCLUIDO');
    sinSecretos(r.stdout + r.stderr);
  });
  it('proyecto fuera de la lista blanca: salida 2', () => {
    const r = corrida(['--proyecto', 'proyecto-ajeno-zzz', '--alias', ALIAS, '--tenant', TENANT]);
    expect(r.status).toBe(2);
    expect(r.stderr).not.toContain('proyecto-ajeno-zzz');
  });
  it('sin argumentos: salida 2 con uso', () => {
    const r = corrida([]);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('verificar-salida-persona');
  });
});

describe('todo en orden', () => {
  it('todos OK, salida 0, y NINGÚN valor sembrado aparece en la salida', async () => {
    const r = await corre();
    for (const id of ['1a', '1b', '2', '3', '4a', '4b', '4c', '4d', '4e', '4h', '5a', '5b']) expect(r.estado(id), id).toBe('OK');
    expect(r.codigo).toBe(0);
    sinSecretos(r.texto);
    expect(r.texto).toContain('produccion');
  });
  it('no escribe: nada del doble de Firestore se llama y n8n solo recibe rutas de lectura', async () => {
    const r = await corre();
    expect(r.llamadas.escrituras).toBe(0);
    expect(r.llamadas.timbre).toHaveLength(0);
    expect(r.llamadas.encender).toHaveLength(0);
    expect(r.llamadas.n8n.every((x) => x.startsWith('/workflows') || x.startsWith('/executions'))).toBe(true);
    expect(r.llamadas.gcloud.every((a) => ['functions', 'secrets', 'logging'].includes(a[0]!) && !a.includes('create') && !a.includes('add'))).toBe(true);
  });
  it('informa el tipo de la credencial del rol envío', async () => {
    expect((await corre()).texto).toContain('whatsAppApi');
    const w = flujoOk();
    w.nodes = w.nodes.map((n) => (n.name === 'Enviar por Graph' ? { ...n, credentials: { httpHeaderAuth: { id: 'c4', name: 'Graph cred' } } } : n));
    const r = await corre({ workflow: { nodes: w.nodes } });
    expect(r.estado('4b')).toBe('OK');
    expect(r.texto).toContain('httpHeaderAuth');
  });
});

describe('1 · Firestore', () => {
  it.each([
    ['la ruta es de otro comercio', { ruta: { tenantId: 'otro-comercio' } }],
    ['la ruta no está activa', { ruta: { estado: 'suspendido' } }],
    ['canalSalida desconocido', { ruta: { canalSalida: 'paloma' } }],
  ])('1a FALLA: %s', async (_n, o) => {
    const r = await corre(o as Over);
    expect(r.estado('1a')).toBe('FALLA');
    expect(r.codigo).toBe(1);
  });
  it('1a FALLA sin ruta y con dos rutas', async () => {
    expect((await corre({ ruta: null })).estado('1a')).toBe('FALLA');
    expect((await corre({ rutas: 2 })).estado('1a')).toBe('FALLA');
  });
  it('canal relé: OK con aviso', async () => {
    const r = await corre({ ruta: { canalSalida: 'rele' }, workflow: { nodes: nodosRele() } });
    expect(r.estado('1a')).toBe('OK');
    expect(r.estado('4h')).toBe('OK');
    expect(r.texto).toContain('aviso');
    expect(r.texto).toContain('relé');
  });
  it('canal graph explícito: OK sin aviso', async () => {
    const r = await corre({ ruta: { canalSalida: 'graph' } });
    expect(r.estado('1a')).toBe('OK');
    expect(r.texto).not.toContain('aviso');
  });
  it.each([
    ['comercio inactivo', { ficha: { estado: 'suspendido' } }],
    ['consola clásica', { ficha: { consolaConversaciones: 'clasica' } }],
    ['consola ausente', { ficha: { consolaConversaciones: undefined } }],
  ])('1b FALLA: %s', async (_n, o) => {
    const r = await corre(o as Over);
    expect(r.estado('1b')).toBe('FALLA');
  });
  it('1b FALLA sin ficha; informa el valor actual de la bandera', async () => {
    expect((await corre({ ficha: null })).estado('1b')).toBe('FALLA');
    expect((await corre()).texto).toContain('personaPuedeEscribir hoy: ausente');
    expect((await corre({ ficha: { personaPuedeEscribir: true } })).texto).toContain('hoy: true');
  });
  it('Firestore caído: NO SE PUDO (no OK) y el error no se imprime', async () => {
    const r = await corre({ dbFalla: true });
    expect(r.estado('1a')).toBe('NO SE PUDO');
    expect(r.estado('1b')).toBe('NO SE PUDO');
    expect(r.codigo).not.toBe(0);
    sinSecretos(r.texto);
  });
  it('un comercio excluido por id: el verificador se niega con salida 2 sin leer nada', async () => {
    const m = mundo();
    (m.deps as Record<string, unknown>)['env'] = { ...ENV, NOVUCHAT_TENANTS_EXCLUIDOS: 'tienda-excluida' };
    const c = await mod.verificar(cfgBase({ tenant: 'tienda-excluida' }), m.deps);
    expect(c).toBe(2);
    expect(m.llamadas.gcloud).toHaveLength(0);
    expect(m.llamadas.n8n).toHaveLength(0);
  });
});

describe('2 · secreto', () => {
  const mapa = (e: unknown, alias = ALIAS) => JSON.stringify({ [alias]: e });
  it.each([
    ['alias ausente', mapa({ ruta: RUTA, clave: M.clave }, 'otro1')],
    ['no es JSON', 'esto no es json CLAVE-MARCADOR-ABCDEF99'],
    ['ruta http', mapa({ ruta: `http://${M.host}/webhook/${M.capacidad}`, clave: M.clave })],
    ['host ajeno', mapa({ ruta: `https://ajeno.ejemplo.test/webhook/${M.capacidad}`, clave: M.clave })],
    ['clave corta', mapa({ ruta: RUTA, clave: 'corta' })],
    ['sin clave', mapa({ ruta: RUTA })],
    ['entrada no objeto', mapa('texto')],
  ])('FALLA: %s', async (_n, m) => {
    const r = await corre({ mapa: m });
    expect(r.estado('2')).toBe('FALLA');
    expect(r.codigo).toBe(1);
    sinSecretos(r.texto);
  });
  it('hasOwn: un alias heredado (__proto__) no cuenta', async () => {
    const r = await corre({ mapa: '{}' });
    expect(r.estado('2')).toBe('FALLA');
  });
  it('versión fijada distinta de latest: OK con aviso', async () => {
    const r = await corre({ mapaLatest: mapa({ ruta: RUTA, clave: 'OTRA-CLAVE-MARCADOR-ZZ' }) });
    expect(r.estado('2')).toBe('OK');
    expect(r.texto).toContain('DIFIERE de latest');
    sinSecretos(r.texto);
    expect(r.texto).not.toContain('OTRA-CLAVE-MARCADOR-ZZ');
  });
  it('versión fijada igual a latest: sin aviso', async () => {
    expect((await corre()).texto).not.toContain('DIFIERE');
  });
  it('lee la versión FIJADA de la Function, no latest', async () => {
    const r = await corre({ versionSecreto: '7' });
    const accesos = r.llamadas.gcloud.filter((a) => a[0] === 'secrets').map((a) => a[3]);
    expect(accesos[0]).toBe('7');
  });
  it('sin versión fijada conocida: NO SE PUDO', async () => {
    const r = await corre({ versionSecreto: '' });
    expect(r.estado('2')).toBe('NO SE PUDO');
  });
  it('gcloud caído: 2 y 3 dan NO SE PUDO', async () => {
    const r = await corre({ gcloudFalla: true });
    expect(r.estado('2')).toBe('NO SE PUDO');
    expect(r.estado('3')).toBe('NO SE PUDO');
    expect(r.codigo).not.toBe(0);
  });
  it('sin N8N_BASE_URL no se puede comparar el host: NO SE PUDO, no OK', async () => {
    const r = await corre({ n8nEntorno: { base: '', clave: '' } });
    expect(r.estado('2')).toBe('NO SE PUDO');
  });
});

describe('3 · Functions', () => {
  it('una Function que no está ACTIVE es FALLA y se nombra', async () => {
    const r = await corre({ funciones: { reclamarSalidaPersona: 'DEPLOYING' } });
    expect(r.estado('3')).toBe('FALLA');
    expect(r.texto).toContain('reclamarSalidaPersona');
  });
  it('se consultan las cinco', async () => {
    const r = await corre();
    const nombres = r.llamadas.gcloud.filter((a) => a[0] === 'functions').map((a) => a[2]);
    expect(nombres.sort()).toEqual(['confirmarSalidaPersona', 'devolverConversacion', 'enviarComoPersona', 'reclamarSalidaPersona', 'tomarConversacion']);
  });
});

describe('4 · n8n', () => {
  it('n8n inaccesible: todo el bloque NO SE PUDO (nunca OK) y salida distinta de 0', async () => {
    const r = await corre({ n8nCaido: true });
    for (const id of ['4a', '4b', '4c', '4d', '4e', '5a']) expect(r.estado(id), id).toBe('NO SE PUDO');
    expect(r.codigo).not.toBe(0);
  });
  describe('la clave de la API solo viaja a un host apto', () => {
    const dir = mkdtempSync(join(tmpdir(), 'verif-env-'));
    const archivo = (txt: string) => { const f = join(dir, `e${Math.random().toString(36).slice(2)}`); writeFileSync(f, txt, { mode: 0o600 }); return f; };
    it('--env hostil + clave del entorno: no se mezclan (vacío por falta de clave en el archivo)', () => {
      const f = archivo('N8N_BASE_URL=https://hostil.ejemplo.test\n');
      expect(mod.leerEntornoN8n(f, { N8N_API_KEY: 'CLAVE-REAL-DEL-ENTORNO', N8N_BASE_URL: `https://${M.host}` })).toEqual({ base: '', clave: '' });
    });
    it('--env con base y clave propias: se usan juntas; sin --env, ambas del entorno', () => {
      const f = archivo('N8N_BASE_URL=https://a.ejemplo.test\nN8N_API_KEY=clave-del-archivo\n');
      expect(mod.leerEntornoN8n(f, { N8N_API_KEY: 'otra', N8N_BASE_URL: 'https://b.ejemplo.test' })).toEqual({ base: 'https://a.ejemplo.test', clave: 'clave-del-archivo' });
      expect(mod.leerEntornoN8n(null, { N8N_API_KEY: 'otra', N8N_BASE_URL: 'https://b.ejemplo.test' })).toEqual({ base: 'https://b.ejemplo.test', clave: 'otra' });
    });
    it.each(['https://127.0.0.1', 'https://10.0.0.5:5678', 'https://0x7f000001', 'https://localhost', 'https://x.localhost', 'https://[::1]', 'http://n8n.ejemplo.test'])('host no apto: %s', (base) => {
      expect(mod.leerEntornoN8n(null, { N8N_BASE_URL: base, N8N_API_KEY: 'abc' })).toEqual({ base: '', clave: '' });
    });
    it('el host de N8N_BASE_URL distinto del de la ruta del secreto: no se llama a n8n (NO SE PUDO)', async () => {
      const r = await corre({ n8nEntorno: { base: 'https://hostil.ejemplo.test', clave: M.claveN8n } });
      expect(r.llamadas.n8n).toHaveLength(0);
      for (const id of ['4a', '4b', '4c', '4d', '4e', '5a']) expect(r.estado(id), id).toBe('NO SE PUDO');
      expect(r.estado('2')).toBe('FALLA');
      sinSecretos(r.texto);
      rmSync(dir, { recursive: true, force: true });
    });
  });
  it('sin credenciales de n8n: NO SE PUDO sin llamar', async () => {
    const r = await corre({ n8nEntorno: { base: '', clave: '' } });
    for (const id of ['4a', '4b', '4c', '4d', '4e', '5a']) expect(r.estado(id), id).toBe('NO SE PUDO');
    expect(r.llamadas.n8n).toHaveLength(0);
  });
  it('inactivo: 4a FALLA', async () => {
    expect((await corre({ workflow: { active: false } })).estado('4a')).toBe('FALLA');
  });
  it('borrador distinto de la versión publicada: 4a FALLA', async () => {
    expect((await corre({ workflow: { versionId: 'v10' } })).estado('4a')).toBe('FALLA');
  });
  it('sin activeVersionId: 4a FALLA', async () => {
    expect((await corre({ workflow: { activeVersionId: null } })).estado('4a')).toBe('FALLA');
  });
  it('credencial con tipo inesperado o marcador sin reponer: 4b FALLA', async () => {
    const mal = nodosOk().map((n) => (n.name === 'Reclamar' ? { ...n, credentials: { whatsAppApi: { id: 'c2', name: 'x' } } } : n));
    expect((await corre({ workflow: { nodes: mal } })).estado('4b')).toBe('FALLA');
    const marc = nodosOk().map((n) => (n.name === 'Timbre' ? { ...n, credentials: { httpHeaderAuth: { id: 'c1', name: 'timbre REEMPLAZAR_ALIAS' } } } : n));
    expect((await corre({ workflow: { nodes: marc } })).estado('4b')).toBe('FALLA');
  });
  it('falta un nodo: 4b FALLA', async () => {
    const sin = nodosOk().filter((n) => n.name !== 'Confirmar');
    expect((await corre({ workflow: { nodes: sin } })).estado('4b')).toBe('FALLA');
  });
  it('el relé con la credencial de ingesta: 4c FALLA', async () => {
    const mal = nodosOk().map((n) => (n.name === 'Enviar por el relé' ? { ...n, credentials: { httpHeaderAuth: { id: 'c2', name: 'Ingesta cred' } } } : n));
    expect((await corre({ workflow: { nodes: mal } })).estado('4c')).toBe('FALLA');
  });
  it('Graph con la credencial de ingesta (httpHeaderAuth): 4c FALLA', async () => {
    const mal = nodosOk().map((n) => (n.name === 'Enviar por Graph' ? { ...n, credentials: { httpHeaderAuth: { id: 'c2', name: 'Ingesta cred' } } } : n));
    expect((await corre({ workflow: { nodes: mal } })).estado('4c')).toBe('FALLA');
  });
  it('Reclamar y Confirmar con credenciales distintas: 4c FALLA', async () => {
    const mal = nodosOk().map((n) => (n.name === 'Confirmar' ? { ...n, credentials: { httpHeaderAuth: { id: 'c9', name: 'Otra' } } } : n));
    expect((await corre({ workflow: { nodes: mal } })).estado('4c')).toBe('FALLA');
  });
  it('el path del Timbre no coincide con la ruta del secreto: 4d FALLA y no se imprime ninguno', async () => {
    const mal = nodosOk().map((n) => (n.name === 'Timbre' ? { ...n, parameters: { path: 'OTRO-PATH-MARCADOR' } } : n));
    const r = await corre({ workflow: { nodes: mal } });
    expect(r.estado('4d')).toBe('FALLA');
    expect(r.texto).not.toContain('OTRO-PATH-MARCADOR');
    sinSecretos(r.texto);
  });
  it('path con marcador sin reponer: 4d FALLA', async () => {
    const mal = nodosOk().map((n) => (n.name === 'Timbre' ? { ...n, parameters: { path: 'REEMPLAZAR_RUTA_TIMBRE' } } : n));
    expect((await corre({ workflow: { nodes: mal } })).estado('4d')).toBe('FALLA');
  });
  it('4d sin ruta del secreto: NO SE PUDO', async () => {
    expect((await corre({ mapa: '{}' })).estado('4d')).toBe('NO SE PUDO');
  });
  it('phoneNumberId distinto del id de la ruta: 4e FALLA', async () => {
    const mal = nodosOk().map((n) => (n.name === 'Config base' ? { ...n, parameters: { assignments: { assignments: [{ name: 'phoneNumberId', value: 'OTRO-ID' }] } } } : n));
    const r = await corre({ workflow: { nodes: mal } });
    expect(r.estado('4e')).toBe('FALLA');
    expect(r.texto).not.toContain('OTRO-ID');
  });
  it('4e sin ruta (1a falló): NO SE PUDO', async () => {
    expect((await corre({ ruta: null })).estado('4e')).toBe('NO SE PUDO');
  });
  it('el flujo no existe: 4a FALLA', async () => {
    const m = mundo();
    const base = m.deps.n8n;
    m.deps.n8n = async (ruta: string) => (ruta.startsWith('/workflows?') ? { status: 200, json: { data: [], nextCursor: null } } : base(ruta));
    await mod.verificar(cfgBase(), m.deps);
    expect(m.texto()).toMatch(/\[FALLA\s*\]\s+4a/);
  });
});

describe('5 · barrido vivo', () => {
  it('ejecuciones con error en la última hora: 5a FALLA', async () => {
    const r = await corre({ ejecuciones: [reciente('success'), reciente('error')] });
    expect(r.estado('5a')).toBe('FALLA');
  });
  it('un error viejo (de hace más de una hora) no cuenta', async () => {
    const viejo = { status: 'error', startedAt: new Date(Date.now() - 3 * 3_600_000).toISOString() };
    const r = await corre({ ejecuciones: [reciente('success'), viejo] });
    expect(r.estado('5a')).toBe('OK');
  });
  it('sin ejecuciones recientes: NO SE PUDO', async () => {
    expect((await corre({ ejecuciones: [] })).estado('5a')).toBe('NO SE PUDO');
  });
  it('sin ejecuciones porque el flujo no las guarda: NO SE PUDO con ese motivo, no «el barrido corre cada minuto»', async () => {
    const ninguna = { saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none' };
    const r = await corre({ ejecuciones: [], workflow: { settings: ninguna } });
    expect(r.estado('5a')).toBe('NO SE PUDO');
    expect(r.texto).toMatch(/5a.*el flujo no guarda ejecuciones/);
    // Si guarda las fallidas, el motivo sigue siendo el de siempre; y una falla listada sigue siendo FALLA.
    const guarda = await corre({ ejecuciones: [], workflow: { settings: { saveDataSuccessExecution: 'none' } } });
    expect(guarda.texto).toMatch(/5a.*el barrido corre cada minuto/);
    expect((await corre({ ejecuciones: [reciente('error')], workflow: { settings: ninguna } })).estado('5a')).toBe('FALLA');
  });
  it('401 de reclamarSalidaPersona: 5b FALLA, solo el conteo', async () => {
    const r = await corre({ logs: JSON.stringify([{ textPayload: M.clave }, { textPayload: M.clave }]) });
    expect(r.estado('5b')).toBe('FALLA');
    expect(r.texto).toContain('2 respuestas 401');
    sinSecretos(r.texto);
  });
  it('cero solicitudes totales: el filtro no sirve, NO SE PUDO y nunca OK', async () => {
    const r = await corre({ totales: '[]', logs: '[]' });
    expect(r.estado('5b')).toBe('NO SE PUDO');
    expect(r.codigo).not.toBe(0);
  });
  it('con solicitudes totales y cero 401: OK', async () => {
    expect((await corre({ totales: '[{},{},{}]', logs: '[]' })).estado('5b')).toBe('OK');
  });
  it('Cloud Logging inaccesible: 5b NO SE PUDO', async () => {
    const m = mundo();
    const g = m.deps.gcloud;
    m.deps.gcloud = (a: string[]) => (a[0] === 'logging' ? { code: 1, stdout: '' } : g(a));
    await mod.verificar(cfgBase(), m.deps);
    expect(m.texto()).toMatch(/\[NO SE PUDO\]\s+5b/);
  });
  it('5a y 5b no son obligatorios para --encender', async () => {
    const r = await corre({ ejecuciones: [reciente('error')], logs: '[{}]' }, { encender: true });
    expect(r.llamadas.encender).toHaveLength(1);
    expect(r.codigo).toBe(1);
  });
});

describe('6 · prueba de timbre', () => {
  it('sin --probar-timbre no se llama', async () => {
    expect((await corre()).llamadas.timbre).toHaveLength(0);
  });
  it('con --probar-timbre manda UNA clave equivocada y espera 403', async () => {
    const r = await corre({}, { probarTimbre: true });
    expect(r.llamadas.timbre).toHaveLength(1);
    expect(r.llamadas.timbre[0]).not.toBe(M.clave);
    expect(r.estado('6')).toBe('OK');
    sinSecretos(r.texto);
  });
  it('200 con clave equivocada: FALLA (abierto); 404: FALLA; sin respuesta: NO SE PUDO', async () => {
    expect((await corre({ timbre: 200 }, { probarTimbre: true })).estado('6')).toBe('FALLA');
    expect((await corre({ timbre: 404 }, { probarTimbre: true })).estado('6')).toBe('FALLA');
    expect((await mod.chequeoTimbre(RUTA, async () => { throw new Error(M.clave); })).estado).toBe('NO SE PUDO');
    expect((await mod.chequeoTimbre(null, async () => 403)).estado).toBe('NO SE PUDO');
  });
  it('la clave falsa nunca es la real', async () => {
    let enviada = '';
    await mod.chequeoTimbre(RUTA, async (_u, c) => { enviada = c; return 403; });
    expect(enviada).not.toBe(M.clave);
  });
});

describe('--encender', () => {
  it('sin --encender no invoca nada, aunque todo esté OK', async () => {
    expect((await corre()).llamadas.encender).toHaveLength(0);
  });
  it('con todo OK invoca EN SECO: sin --aplicar, sin respaldo; salida 0 si el seco dejó un cambio pendiente', async () => {
    const r = await corre({ encenderCodigo: 1 }, { encender: true });
    expect(r.llamadas.encender).toEqual([['--proyecto', M.proyProd, '--tenant', TENANT, '--valor', 'true']]);
    expect(r.codigo).toBe(0);
    sinSecretos(r.texto.replace(M.proyProd, ''));
  });
  it('con --aplicar pasa tal cual respaldo y confirmación', async () => {
    const r = await corre({ encenderCodigo: 0 }, { encender: true, aplicar: true, respaldo: '/ruta/respaldo.json', confirmo: TENANT });
    expect(r.llamadas.encender[0]).toEqual(['--proyecto', M.proyProd, '--tenant', TENANT, '--valor', 'true', '--aplicar', '--respaldo', '/ruta/respaldo.json', '--confirmo-produccion', TENANT]);
    expect(r.codigo).toBe(0);
  });
  it.each([
    ['ruta con FALLA', { ruta: { estado: 'suspendido' } }],
    ['secreto con FALLA', { mapa: '{}' }],
    ['Function caída', { funciones: { tomarConversacion: 'FAILED' } }],
    ['n8n con FALLA', { workflow: { active: false } }],
    ['n8n inaccesible', { n8nCaido: true }],
    ['gcloud caído', { gcloudFalla: true }],
    ['Firestore caído', { dbFalla: true }],
  ])('no invoca nada si falla un obligatorio: %s (ni siquiera con --aplicar)', async (_n, o) => {
    const r = await corre(o as Over, { encender: true, aplicar: true, respaldo: '/r.json', confirmo: TENANT });
    expect(r.llamadas.encender).toHaveLength(0);
    expect(r.codigo).not.toBe(0);
    expect(r.texto).toContain('NO se invoca nada');
  });
  it('si el script de escritura falla (2), la salida es 2; si da error (3), 3', async () => {
    expect((await corre({ encenderCodigo: 2 }, { encender: true })).codigo).toBe(2);
    expect((await corre({ encenderCodigo: 3 }, { encender: true })).codigo).toBe(3);
  });
  it('el verificador en sí no escribe: ninguna llamada de escritura en su código', () => {
    const fuente = readFileSync(SCRIPT, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/createHash\('sha256'\)\.update\(/g, 'hash(');
    for (const prohibido of [/\.set\(/, /\.update\(/, /\.delete\(/, /\.add\(/, /\.create\(/, /method:\s*'(PUT|PATCH|DELETE)'/, /writeFile|appendFile|unlink|rmSync/, /'POST'/]) {
      if (prohibido.source === "'POST'") continue;
      expect(fuente, String(prohibido)).not.toMatch(prohibido);
    }
    // el único POST es el del timbre con clave equivocada
    expect((fuente.match(/method:\s*'POST'/g) ?? []).length).toBe(1);
  });
});

describe('envoltorio .sh', () => {
  it('bash -n pasa', () => {
    expect(spawnSync('bash', ['-n', ENVOLTORIO], { encoding: 'utf8', env: entornoDelEmulador(undefined) }).status).toBe(0);
  });
  it('shellcheck pasa (si está instalado)', () => {
    const hay = spawnSync('shellcheck', ['--version'], { encoding: 'utf8', env: entornoDelEmulador(undefined) });
    if (hay.status !== 0) return;
    expect(spawnSync('shellcheck', [ENVOLTORIO], { encoding: 'utf8', env: entornoDelEmulador(undefined) }).status).toBe(0);
  });
  it('sin credenciales de gcloud y sin --proyecto: salida 2', () => {
    const r = spawnSync('bash', [ENVOLTORIO, '--alias', ALIAS, '--tenant', TENANT], { encoding: 'utf8', env: entornoDelEmulador(undefined) });
    expect(r.status).toBe(2);
  });
  it('un comercio excluido por el envoltorio: salida 2', () => {
    const r = spawnSync('bash', [ENVOLTORIO, '--proyecto', PROY_DEMO, '--alias', ALIAS, '--tenant', 'tienda-excluida'], { encoding: 'utf8', env: entornoDelEmulador(HOST_EMU, { NOVUCHAT_TENANTS_EXCLUIDOS: 'tienda-excluida' }) });
    expect(r.status).toBe(2);
    sinSecretos(r.stdout + r.stderr);
  });
});

describe('lector de n8n: la lista de flujos espera más y se repite una vez', () => {
  const ENT = { base: 'https://n8n.ejemplo.test', clave: 'k' };
  const respuesta = (status: number) => ({ status, json: async () => ({ data: [] }) }) as unknown as Response;
  const armar = (pasos: Array<'caida' | number>) => {
    const pedidos: Array<{ url: string; metodo: string }> = [];
    const f = (async (url: string, init: RequestInit) => {
      pedidos.push({ url, metodo: String(init.method) });
      const p = pasos[pedidos.length - 1];
      if (p === undefined || p === 'caida') throw new Error('timeout');
      return respuesta(p);
    }) as unknown as typeof fetch;
    return { pedidos, lector: mod.crearLectorN8n(ENT, f) };
  };
  it('un timeout en la lista se repite UNA vez y el segundo intento vale', async () => {
    const t = armar(['caida', 200]);
    expect((await t.lector('/workflows?limit=250')).status).toBe(200);
    expect(t.pedidos).toHaveLength(2);
  });
  it('dos caídas seguidas: sin respuesta (status 0), nunca más de dos pedidos', async () => {
    const t = armar(['caida', 'caida', 200]);
    expect((await t.lector('/workflows?limit=250')).status).toBe(0);
    expect(t.pedidos).toHaveLength(2);
  });
  it.each([401, 404, 500, 503])('HTTP %i en la lista: un solo pedido, sin reintento', async (c) => {
    const t = armar([c, 200]);
    expect((await t.lector('/workflows?limit=250')).status).toBe(c);
    expect(t.pedidos).toHaveLength(1);
  });
  it('los demás pedidos no se repiten ante una caída', async () => {
    for (const ruta of ['/workflows/w1', '/executions?workflowId=w1&limit=50']) {
      const t = armar(['caida', 200]);
      expect((await t.lector(ruta)).status).toBe(0);
      expect(t.pedidos).toHaveLength(1);
    }
  });
  it('los plazos: 300 s la lista y 30 s el resto, y siempre GET', async () => {
    const plazos: number[] = [];
    const orig = AbortSignal.timeout;
    AbortSignal.timeout = ((ms: number) => { plazos.push(ms); return orig.call(AbortSignal, ms); }) as typeof AbortSignal.timeout;
    try {
      const t = armar([200, 200]);
      await t.lector('/workflows?limit=250');
      await t.lector('/workflows/w1');
      expect(plazos).toEqual([300_000, 30_000]);
      expect(t.pedidos.every((x) => x.metodo === 'GET')).toBe(true);
    } finally { AbortSignal.timeout = orig; }
  });
  it('con la lista caída dos veces, el bloque 4 sigue siendo NO SE PUDO (nunca OK)', async () => {
    const t = armar(['caida', 'caida']);
    const r = await (await import('../../scripts/plataforma/verificar-salida-persona.mjs') as unknown as { chequeoN8n: (c: unknown, n: unknown, r: string | null, p: string | null) => Promise<{ resultados: R[] }> })
      .chequeoN8n({ alias: 'demoA' }, t.lector, null, null);
    expect(r.resultados.every((x) => x.estado !== 'OK')).toBe(true);
    expect(r.resultados.length).toBe(9); // 4a a 4h y 5a
  });
});

// ===========================================================================
describe('4f · la rama de adjuntos (B5)', () => {
  type Nodo = Record<string, unknown> & { name: string };
  const INTERMEDIOS = ['Por canal', 'Preparar subida', '¿Se sube?', 'Preparar envío del adjunto', '¿Se envía el adjunto?', 'Enviar adjunto por Graph', 'Juntar salidas', 'Resultado del envío'];
  const reclamar = (o: { cabecera?: string | null; sendHeaders?: boolean; disabled?: boolean } = {}): Nodo => ({
    name: 'Reclamar', credentials: { httpHeaderAuth: { id: 'c2', name: 'Ingesta cred' } },
    ...(o.disabled ? { disabled: true } : {}),
    parameters: { sendHeaders: o.sendHeaders ?? true, headerParameters: { parameters: [
      { name: 'X-NovuChat-Numero', value: '={{ x }}' },
      ...(o.cabecera === null ? [] : [{ name: 'X-NovuChat-Adjuntos', value: o.cabecera ?? '1' }]),
    ] } },
  });
  const nodosAdj = (o: { cabecera?: string | null; sendHeaders?: boolean; sin?: string[]; desactivar?: string[] } = {}): Nodo[] => {
    const lista: Nodo[] = [
      ...(nodosOk().filter((n) => n.name !== 'Reclamar') as Nodo[]),
      reclamar({ cabecera: o.cabecera === undefined ? '1' : o.cabecera, ...(o.sendHeaders === undefined ? {} : { sendHeaders: o.sendHeaders }), disabled: (o.desactivar ?? []).includes('Reclamar') }),
      ...['Leer adjunto', 'Subir a Meta', ...INTERMEDIOS].map((name) => ({ name })),
    ];
    return lista.filter((n) => !(o.sin ?? []).includes(n.name)).map((n) => ((o.desactivar ?? []).includes(n.name) && n.name !== 'Reclamar' ? { ...n, disabled: true } : n));
  };
  const un = (a: string, b: string) => ({ main: [[{ node: b, type: 'main', index: 0 }]] });
  const cadena = (): Record<string, unknown> => ({
    'Por canal': un('', 'Leer adjunto'), 'Leer adjunto': un('', 'Preparar subida'), 'Preparar subida': un('', '¿Se sube?'),
    '¿Se sube?': un('', 'Subir a Meta'), 'Subir a Meta': un('', 'Preparar envío del adjunto'),
    'Preparar envío del adjunto': un('', '¿Se envía el adjunto?'), '¿Se envía el adjunto?': un('', 'Enviar adjunto por Graph'),
    'Enviar adjunto por Graph': un('', 'Juntar salidas'), 'Juntar salidas': un('', 'Resultado del envío'), 'Resultado del envío': un('', 'Confirmar'),
  });
  const sinClave = (...ks: string[]) => { const c = cadena(); for (const k of ks) delete c[k]; return c; };
  const flujo = (nodes: unknown[], connections: unknown, extra: Record<string, unknown> = {}) => ({ workflow: { nodes, connections, ...extra } }) as Over;
  const MEDIOS = { medios: true };

  it('flujo con la cadena completa: 4f OK con y sin --medios', async () => {
    for (const cfg of [{}, MEDIOS]) {
      const r = await corre(flujo(nodosAdj(), cadena()), cfg);
      expect(r.estado('4f')).toBe('OK');
      expect(r.codigo).toBe(0);
    }
  });

  const rotos: Array<[string, Nodo[], unknown]> = [
    ['falta la cabecera', nodosAdj({ cabecera: null }), cadena()],
    ['cabecera con otro valor (0)', nodosAdj({ cabecera: '0' }), cadena()],
    ['cabecera con otro valor (vacío)', nodosAdj({ cabecera: '' }), cadena()],
    ['sendHeaders:false', nodosAdj({ sendHeaders: false }), cadena()],
    ['Reclamar desactivado', nodosAdj({ desactivar: ['Reclamar'] }), cadena()],
    ['Leer adjunto desactivado', nodosAdj({ desactivar: ['Leer adjunto'] }), cadena()],
    ['Subir a Meta desactivado', nodosAdj({ desactivar: ['Subir a Meta'] }), cadena()],
    ['falta el nodo Leer adjunto', nodosAdj({ sin: ['Leer adjunto'] }), cadena()],
    ['falta el nodo Subir a Meta', nodosAdj({ sin: ['Subir a Meta'] }), cadena()],
    ['falta el nodo de reparto Por canal', nodosAdj({ sin: ['Por canal'] }), cadena()],
    ['Leer adjunto suelto (sin conexiones)', nodosAdj(), sinClave('Por canal', 'Leer adjunto')],
    ['Subir a Meta suelto', nodosAdj(), sinClave('¿Se sube?', 'Subir a Meta')],
    ['sin ninguna conexión', nodosAdj(), {}],
    ['la conexión viene de un nodo inexistente', nodosAdj(), { ...sinClave('Por canal'), Fantasma: un('', 'Leer adjunto') }],
    ['cadena cortada en un intermedio (Preparar subida)', nodosAdj(), sinClave('Preparar subida')],
    ['cadena cortada en un intermedio inexistente', nodosAdj({ sin: ['¿Se sube?'] }), cadena()],
    ['intermedio desactivado', nodosAdj({ desactivar: ['¿Se sube?'] }), cadena()],
    ['la salida de Subir a Meta se corta antes del envío', nodosAdj(), sinClave('Subir a Meta')],
    ['la salida de Subir a Meta se corta a mitad (Preparar envío)', nodosAdj(), sinClave('Preparar envío del adjunto')],
  ];
  it.each(rotos)('4f FALLA: %s', async (_n, nodes, connections) => {
    const r = await corre(flujo(nodes, connections), MEDIOS);
    expect(r.estado('4f')).toBe('FALLA');
    sinSecretos(r.texto);
  });

  it.each(rotos)('CON --medios, 4f fallido hace fallar el veredicto (salida 1): %s', async (_n, nodes, connections) => {
    expect((await corre(flujo(nodes, connections), MEDIOS)).codigo).toBe(1);
  });

  it('SIN --medios un 4f fallido se informa con su nota pero NO cambia el veredicto ni el resumen', async () => {
    const r = await corre();
    expect(r.estado('4f')).toBe('FALLA');
    expect(r.texto).toContain('informativo: sin --medios no cuenta');
    expect(r.codigo).toBe(0);
    expect(r.texto).toContain('Resumen: 12 OK, 0 FALLA, 0 NO SE PUDO.');
  });

  it('4f depende de 4a: borrador distinto de lo publicado, o sin versión publicada => NO SE PUDO (aunque la cadena esté bien)', async () => {
    for (const extra of [{ versionId: 'v10' }, { activeVersionId: '' }, { activeVersionId: undefined }]) {
      const r = await corre(flujo(nodosAdj(), cadena(), extra), MEDIOS);
      expect(r.estado('4a')).toBe('FALLA');
      expect(r.estado('4f')).toBe('NO SE PUDO');
      expect(r.texto).toContain('el borrador no es lo publicado (ver 4a)');
      expect(r.codigo).toBe(1);
    }
  });

  it('un 4f en NO SE PUDO sin --medios lleva la nota informativa y no cuenta', async () => {
    const r = await corre(flujo(nodosAdj(), cadena(), { versionId: 'v10' }));
    expect(r.estado('4f')).toBe('NO SE PUDO');
    expect(r.texto).toMatch(/4f .*informativo: sin --medios no cuenta/);
    expect(r.texto).toContain('Resumen: 11 OK, 1 FALLA, 0 NO SE PUDO.');   // solo 4a falla; 4f no entra
  });

  it('con n8n caído: sin --medios, código 3 y resumen SIN 4f; con --medios el NO SE PUDO de 4f cuenta', async () => {
    const sin = await corre({ n8nCaido: true });
    expect(sin.codigo).toBe(3);
    expect(sin.estado('4f')).toBe('NO SE PUDO');
    const conteoSin = /Resumen: (\d+) OK, (\d+) FALLA, (\d+) NO SE PUDO/.exec(sin.texto)!;
    const con = await corre({ n8nCaido: true }, MEDIOS);
    expect(con.codigo).toBe(3);
    const conteoCon = /Resumen: (\d+) OK, (\d+) FALLA, (\d+) NO SE PUDO/.exec(con.texto)!;
    expect(Number(conteoCon[3])).toBe(Number(conteoSin[3]) + 1);
  });

  it('--encender --medios con 4f en FALLA: 4f no es obligatorio para --encender (que solo enciende personaPuedeEscribir) y la salida lo dice', async () => {
    const r = await corre({}, { encender: true, medios: true });
    expect(r.estado('4f')).toBe('FALLA');
    expect(r.llamadas.encender).toHaveLength(1);
    expect(r.llamadas.encender[0]).toContain('--valor');
    expect(r.texto).toContain('--encender solo enciende personaPuedeEscribir');
    expect(r.codigo).toBe(1);                                           // el FALLA de 4f cuenta en el código
  });

  it('1b informa personaPuedeEnviarMedios solo con --medios', async () => {
    expect((await corre()).texto).not.toContain('personaPuedeEnviarMedios hoy');
    expect((await corre({}, MEDIOS)).texto).toContain('personaPuedeEnviarMedios hoy: ausente');
    expect((await corre({ ficha: { personaPuedeEnviarMedios: true } }, MEDIOS)).texto).toContain('personaPuedeEnviarMedios hoy: true');
    expect((await corre({ ficha: { personaPuedeEnviarMedios: 'true' } }, MEDIOS)).texto).toContain('personaPuedeEnviarMedios hoy: no booleano');
  });

  it('--medios es una opción válida (sin valor) y no se repite', () => {
    const buenos = ['--proyecto', M.proyProd, '--alias', ALIAS, '--tenant', TENANT];
    const r = mod.analizarArgumentos([...buenos, '--medios'], ENV);
    expect(r.ok).toBe(true);
    expect(r.cfg?.['medios']).toBe(true);
    expect(mod.analizarArgumentos(buenos, ENV).cfg?.['medios']).toBe(false);
    expect(mod.analizarArgumentos([...buenos, '--medios', '--medios'], ENV).ok).toBe(false);
  });

  it('el flujo real versionado (Flujos/salida-de-persona.json) pasa 4f con su cadena real', async () => {
    const j = JSON.parse(readFileSync(join(RAIZ, 'Flujos', 'salida-de-persona.json'), 'utf8')) as { nodes: Nodo[]; connections: unknown };
    const base = nodosOk().filter((n) => !['Reclamar', 'Confirmar'].includes(n.name)) as Nodo[];
    const r = await corre(flujo([...base, ...j.nodes.filter((n) => !base.some((b) => b.name === n.name))], j.connections), MEDIOS);
    expect(r.estado('4f')).toBe('OK');
  });
});

// ===========================================================================
describe('4g · la salida publicada admite plantillas (Retomar, contrato C5)', () => {
  type Nodo = Record<string, unknown> & { name: string };
  const reclamar = (o: { cabecera?: string | null; sendHeaders?: boolean; disabled?: boolean } = {}): Nodo => ({
    name: 'Reclamar', credentials: { httpHeaderAuth: { id: 'c2', name: 'Ingesta cred' } },
    ...(o.disabled ? { disabled: true } : {}),
    parameters: { sendHeaders: o.sendHeaders ?? true, headerParameters: { parameters: [
      { name: 'X-NovuChat-Numero', value: '={{ x }}' },
      ...(o.cabecera === null ? [] : [{ name: 'X-NovuChat-Plantillas', value: o.cabecera ?? '1' }]),
    ] } },
  });
  const flujo = (r: Nodo | null) => ({ workflow: { nodes: [...(nodosOk().filter((n) => n.name !== 'Reclamar') as Nodo[]), ...(r ? [r] : [])], connections: {} } }) as Over;
  const PLANT = { plantillas: true };

  it('con la cabecera x-novuchat-plantillas: 1 en Reclamar activo, 4g OK con y sin --plantillas', async () => {
    for (const cfg of [{}, PLANT]) expect((await corre(flujo(reclamar()), cfg)).estado('4g')).toBe('OK');
  });

  const rotos: Array<[string, Nodo | null]> = [
    ['falta la cabecera', reclamar({ cabecera: null })],
    ['cabecera con otro valor (0)', reclamar({ cabecera: '0' })],
    ['cabecera con otro valor (vacío)', reclamar({ cabecera: '' })],
    ['sendHeaders:false', reclamar({ sendHeaders: false })],
    ['Reclamar desactivado', reclamar({ disabled: true })],
    ['falta el nodo Reclamar', null],
  ];
  it.each(rotos)('4g FALLA: %s', async (_n, nodo) => {
    const r = await corre(flujo(nodo), PLANT);
    expect(r.estado('4g')).toBe('FALLA');
    sinSecretos(r.texto);
  });

  it.each(rotos)('CON --plantillas, 4g fallido hace fallar el veredicto (salida 1): %s', async (_n, nodo) => {
    expect((await corre(flujo(nodo), PLANT)).codigo).toBe(1);
  });

  // Sin el nodo Reclamar fallan además 4a y las demás: el veredicto cambia por ELLAS, no por 4g.
  it.each(rotos.filter(([, n]) => n !== null))('SIN --plantillas, 4g fallido se informa con su nota pero NO cambia el veredicto: %s', async (_n, nodo) => {
    const r = await corre(flujo(nodo), {});
    expect(r.estado('4g')).toBe('FALLA');
    expect(r.texto).toContain('informativo: sin --plantillas no cuenta');
    expect(r.codigo).toBe(0);
  });

  it('--plantillas se acepta una sola vez y queda en la configuración', () => {
    const buenos = ['--proyecto', M.proyProd, '--alias', ALIAS, '--tenant', TENANT];
    expect(mod.analizarArgumentos([...buenos, '--plantillas'], ENV).cfg?.['plantillas']).toBe(true);
    expect(mod.analizarArgumentos(buenos, ENV).cfg?.['plantillas']).toBe(false);
    expect(mod.analizarArgumentos([...buenos, '--plantillas', '--plantillas'], ENV).ok).toBe(false);
  });
});

// ===========================================================================
describe('4h · canal de la ruta = canal del flujo (línea que solo envía por el relé)', () => {
  const RELE = { canalSalida: 'rele' };
  const rele = (o: Over = {}, cfg: Record<string, unknown> = {}) => corre({ ruta: RELE, workflow: { nodes: nodosRele() }, ...o }, cfg);
  const conConfig = (valor: string | null) => nodosRele().map((n) => (n.name === 'Config base'
    ? { name: 'Config base', parameters: { assignments: { assignments: [{ name: 'phoneNumberId', value: PHONE }, ...(valor === null ? [] : [{ name: 'releBaseUrl', value: valor }])] } } } : n));

  it('ruta y flujo de acuerdo en los dos canales: 4h OK, salida 0; en el relé 4b y 4c no exigen Graph', async () => {
    for (const r of [await corre(), await rele()]) {
      for (const id of ['4b', '4c', '4h']) expect(r.estado(id), id).toBe('OK');
      expect(r.codigo).toBe(0);
      expect(r.texto).not.toContain(URL_RELE);
      sinSecretos(r.texto);
    }
  });
  it('NEGATIVA: en ruta graph, un flujo sin Enviar por Graph falla en 4b y 4h', async () => {
    const r = await corre({ workflow: { nodes: nodosRele() } });
    expect(r.estado('4b')).toBe('FALLA');
    expect(r.estado('4h')).toBe('FALLA');
  });
  it.each([
    ['relé inerte', conConfig('http://relay-inerte.invalid')],
    ['URL con marcador', conConfig('REEMPLAZAR_URL_INTERNA_DEL_RELE')],
    ['sin URL del relé', conConfig(null)],
    ['sin el nodo del relé', nodosRele().filter((n) => n.name !== 'Enviar por el relé')],
    ['credencial inerte', nodosRele().map((n) => (n.name === 'Enviar por el relé' ? { ...n, credentials: { httpHeaderAuth: { id: 'c3', name: 'Relé inerte (cliente09)' } } } : n))],
  ])('NEGATIVA: ruta rele con %s: 4h FALLA', async (_n, nodes) => {
    const r = await rele({ workflow: { nodes } });
    expect(r.estado('4h')).toBe('FALLA');
    expect(r.codigo).toBe(1);
  });
  it('NEGATIVA: ruta rele con un nodo de Graph que usa la credencial del relé: 4c FALLA', async () => {
    const nodes = [...nodosRele(), { name: 'Enviar por Graph', credentials: { httpHeaderAuth: { id: 'c3', name: 'Rele cred' } } }];
    expect((await rele({ workflow: { nodes } })).estado('4c')).toBe('FALLA');
  });
  it('EL CASO REAL: ruta sin canal, Graph con la credencial del relé y asistente por el relé: 4h FALLA y --encender no invoca nada', async () => {
    const nodes = nodosOk().map((n) => (n.name === 'Enviar por Graph' ? { ...n, credentials: { httpHeaderAuth: { id: 'c3', name: 'Rele cred' } } } : n));
    const r = await corre({ workflow: { nodes }, asistentes: [asistente('rele')] }, { encender: true, aplicar: true, respaldo: '/r.json', confirmo: TENANT });
    expect(r.estado('4h')).toBe('FALLA');
    for (const id of ['1a', '1b', '2', '3', '4a', '4b', '4c', '4d', '4e']) expect(r.estado(id), id).toBe('OK');
    expect(r.llamadas.encender).toHaveLength(0);
    expect(r.codigo).not.toBe(0);
  });
  it('NEGATIVAS: asistente por relé con ruta graph, y asistente por Graph con ruta rele', async () => {
    expect((await corre({ asistentes: [asistente('rele')] })).estado('4h')).toBe('FALLA');
    expect((await rele({ asistentes: [asistente('graph')] })).estado('4h')).toBe('FALLA');
  });
  const queNoDeciden = () => [asistente('rele', { active: false }), asistente('rele', { phone: '111111' }), asistente('rele', { desactivado: true }),
    asistente('rele', { nombre: 'NovuChat — Salida de persona (otro)' }), asistente('rele', { id: 'w1' })];
  it('ruta graph: un asistente inactivo, de otro número, con el envío desactivado o que es una «Salida de persona» no decide: OK con aviso', async () => {
    for (const a of [...queNoDeciden(), []].map((x) => [x].flat())) {
      const r = await corre({ asistentes: a });
      expect(r.estado('4h')).toBe('OK');
      expect(r.texto).toContain('no decide el canal');
    }
    const ambos = await corre({ asistentes: [asistente('rele'), asistente('graph', { id: 'a2' })] });
    expect(ambos.estado('4h')).toBe('OK');
    expect(ambos.texto).toContain('no decide el canal');
  });
  it('NEGATIVAS: en ruta rele, lo que no decide (nada, inactivo, otro número, «ambos») es NO SE PUDO y --encender no invoca nada', async () => {
    const casos = [[], ...queNoDeciden().map((a) => [a]), [asistente('rele'), asistente('graph', { id: 'a2' })]];
    for (const asistentes of casos) {
      const r = await rele({ asistentes }, { encender: true });
      expect(r.estado('4h')).toBe('NO SE PUDO');
      expect(r.llamadas.encender).toHaveLength(0);
      expect(r.codigo).toBe(3);
    }
  });
  const BORRADORES = [{ versionId: 'av2' }, { activeVersionId: null }, { versionId: undefined }];
  it('ruta graph: cambios sin publicar (del asistente o de otro flujo activo del número) NO cortan: OK con aviso', async () => {
    for (const cambio of BORRADORES) {
      for (const asistentes of [[{ ...asistente('graph'), ...cambio }], [asistente('graph'), { ...asistente('graph', { id: 'a2' }), ...cambio }]]) {
        const r = await corre({ asistentes }, { encender: true });
        expect(r.estado('4h'), JSON.stringify(cambio)).toBe('OK');
        expect(r.texto).toContain('el asistente tiene cambios sin publicar; no se pudo cotejar el canal');
        expect(r.llamadas.encender).toHaveLength(1);
        expect(r.codigo).toBe(0);
      }
    }
  });
  it('NEGATIVAS: en ruta rele, cambios sin publicar es NO SE PUDO y --encender no invoca nada', async () => {
    for (const cambio of BORRADORES) {
      const r = await rele({ asistentes: [{ ...asistente('rele'), ...cambio }] }, { encender: true });
      expect(r.estado('4h'), JSON.stringify(cambio)).toBe('NO SE PUDO');
      expect(r.texto).toContain('el asistente tiene cambios sin publicar');
      expect(r.llamadas.encender).toHaveLength(0);
      expect(r.codigo).toBe(3);
    }
  });
  it('n8n que no informa activeVersionId en la lista: ruta graph OK con aviso (no corta a un comercio sano); ruta rele NO SE PUDO', async () => {
    const viejo = (canal: 'rele' | 'graph') => { const { versionId: _v, activeVersionId: _a, ...w } = asistente(canal); return [w]; };
    const g = await corre({ asistentes: viejo('graph') });
    expect(g.estado('4h')).toBe('OK');
    expect(g.codigo).toBe(0);
    expect(g.texto).toContain('n8n no informa la versión publicada');
    expect((await rele({ asistentes: viejo('rele') })).estado('4h')).toBe('NO SE PUDO');
  });
  it('el número se lee como en el cargador («=», espacios, entero); un texto que no son dígitos no cuenta', async () => {
    for (const phone of [`=${PHONE}`, `  = ${PHONE} `, Number(PHONE)]) {
      expect((await corre({ asistentes: [asistente('rele', { phone: phone as string })] })).estado('4h'), String(phone)).toBe('FALLA');
    }
    for (const phone of [`${PHONE}x`, `==${PHONE}`, `={{ '${PHONE}' }}`]) {
      expect((await corre({ asistentes: [asistente('rele', { phone })] })).estado('4h'), phone).toBe('OK');
    }
  });
  it('sin ruta utilizable (1a falla): 4h NO SE PUDO', async () => {
    expect((await corre({ ruta: null })).estado('4h')).toBe('NO SE PUDO');
  });
  it('NEGATIVA: ruta rele con --medios y un flujo SIN la cadena de adjuntos: 4f FALLA y la salida es 1', async () => {
    const r = await rele({}, { medios: true });
    expect(r.estado('4f')).toBe('FALLA');
    expect(r.texto).toContain('falta el nodo Subir al relé');
    expect(r.codigo).toBe(1);
  });
});

// ===========================================================================
describe('4f · adjuntos por el relé (ruta «rele»)', () => {
  type Nodo = Record<string, unknown> & { name: string };
  const RELE = { canalSalida: 'rele' };
  const CRED = { httpHeaderAuth: { id: 'c3', name: 'Rele cred' } };
  type Opc = { cabeceras?: Record<string, string | null>; sin?: string[]; desactivar?: string[]; cred?: Record<string, unknown> };
  const nodos = (o: Opc = {}): Nodo[] => {
    const cab = { 'X-NovuChat-Adjuntos': '1', 'X-NovuChat-Adjuntos-Rele': '1', ...(o.cabeceras ?? {}) };
    const lista: Nodo[] = [
      ...(nodosRele().filter((n) => n.name !== 'Reclamar') as Nodo[]),
      { name: 'Reclamar', credentials: { httpHeaderAuth: { id: 'c2', name: 'Ingesta cred' } }, parameters: { sendHeaders: true, headerParameters: { parameters:
        Object.entries(cab).filter(([, v]) => v !== null).map(([name, value]) => ({ name, value })) } } },
      { name: 'Subir al relé', credentials: CRED }, { name: 'Enviar adjunto por el relé', credentials: CRED },
      ...['Planificar lote', 'Por canal', 'Leer adjunto', 'Preparar subida', '¿Se sube?', 'Preparar envío del adjunto', '¿Se envía el adjunto?', 'Juntar salidas', 'Resultado del envío'].map((name) => ({ name })),
    ];
    return lista.filter((n) => !(o.sin ?? []).includes(n.name)).map((n) => ({
      ...n,
      ...((o.desactivar ?? []).includes(n.name) ? { disabled: true } : {}),
      ...(o.cred && n.name in o.cred ? { credentials: o.cred[n.name] } : {}),
    }));
  };
  const a = (b: string) => ({ main: [[{ node: b, type: 'main', index: 0 }]] });
  // Con el bucle del barrido entero (Confirmar → Reclamar → Planificar lote → Por canal), como el flujo real.
  const cadena = (cambios: Record<string, string | null> = {}) => {
    const c: Record<string, string | null> = {
      Reclamar: 'Planificar lote', 'Planificar lote': 'Por canal', 'Por canal': 'Leer adjunto', 'Leer adjunto': 'Preparar subida',
      'Preparar subida': '¿Se sube?', '¿Se sube?': 'Subir al relé', 'Subir al relé': 'Preparar envío del adjunto',
      'Preparar envío del adjunto': '¿Se envía el adjunto?', '¿Se envía el adjunto?': 'Enviar adjunto por el relé',
      'Enviar adjunto por el relé': 'Juntar salidas', 'Juntar salidas': 'Resultado del envío', 'Resultado del envío': 'Confirmar', Confirmar: 'Reclamar', ...cambios,
    };
    return Object.fromEntries(Object.entries(c).filter(([, v]) => v !== null).map(([k, v]) => [k, a(v as string)]));
  };
  const rele = (n: Nodo[], c: unknown, cfg: Record<string, unknown> = { medios: true }) => corre({ ruta: RELE, workflow: { nodes: n, connections: c } }, cfg);

  it('cadena completa: 4f OK con y sin --medios, y con --medios la salida es 0', async () => {
    for (const cfg of [{}, { medios: true }]) {
      const r = await rele(nodos(), cadena(), cfg);
      expect(r.estado('4f'), r.texto).toBe('OK');
      expect(r.codigo, r.texto).toBe(0);
      sinSecretos(r.texto);
    }
  });

  const rotos: Array<[string, Nodo[], unknown]> = [
    ['sin la cabecera X-NovuChat-Adjuntos', nodos({ cabeceras: { 'X-NovuChat-Adjuntos': null } }), cadena()],
    ['sin la cabecera X-NovuChat-Adjuntos-Rele', nodos({ cabeceras: { 'X-NovuChat-Adjuntos-Rele': null } }), cadena()],
    ['cabecera del relé en 0', nodos({ cabeceras: { 'X-NovuChat-Adjuntos-Rele': '0' } }), cadena()],
    ['cabecera del relé en true', nodos({ cabeceras: { 'X-NovuChat-Adjuntos-Rele': 'true' } }), cadena()],
    ...['Por canal', 'Leer adjunto', 'Subir al relé', 'Enviar adjunto por el relé'].flatMap((n): Array<[string, Nodo[], unknown]> => [
      [`falta ${n}`, nodos({ sin: [n] }), cadena()], [`${n} desactivado`, nodos({ desactivar: [n] }), cadena()]]),
    ...['Por canal', 'Leer adjunto', 'Preparar subida', '¿Se sube?', 'Subir al relé', 'Preparar envío del adjunto', '¿Se envía el adjunto?', 'Enviar adjunto por el relé']
      .map((n): [string, Nodo[], unknown] => [`cortada la salida de ${n}`, nodos(), cadena({ [n]: null })]),
    ['la subida salta directo a Juntar salidas (el bucle no la salva)', nodos(), cadena({ 'Subir al relé': 'Juntar salidas' })],
    ['Por canal salta directo al envío (el bucle no la salva)', nodos(), cadena({ 'Por canal': 'Juntar salidas' })],
    ['la cadena sube a Meta y no al relé', [...nodos(), { name: 'Subir a Meta' }], cadena({ '¿Se sube?': 'Subir a Meta', 'Subir a Meta': 'Preparar envío del adjunto' })],
    ...['Subir al relé', 'Enviar adjunto por el relé'].flatMap((n): Array<[string, Nodo[], unknown]> => [
      [`${n} con otra credencial`, nodos({ cred: { [n]: { httpHeaderAuth: { id: 'c2', name: 'Ingesta cred' } } } }), cadena()],
      [`${n} con el mismo id y otro tipo`, nodos({ cred: { [n]: { whatsAppApi: { id: 'c3', name: 'Rele cred' } } } }), cadena()],
      [`${n} sin credencial`, nodos({ cred: { [n]: undefined } }), cadena()],
    ]),
  ];
  it.each(rotos)('NEGATIVA: 4f FALLA y con --medios la salida es 1: %s', async (_n, n, c) => {
    const r = await rele(n, c);
    expect(r.estado('4f'), r.texto).toBe('FALLA');
    expect(r.codigo).toBe(1);
    sinSecretos(r.texto);
  });

  it('SIN --medios un 4f roto por el relé es informativo y no cambia el veredicto', async () => {
    const r = await rele(nodos({ cabeceras: { 'X-NovuChat-Adjuntos-Rele': null } }), cadena(), {});
    expect(r.estado('4f')).toBe('FALLA');
    expect(r.texto).toContain('informativo: sin --medios no cuenta');
    expect(r.codigo).toBe(0);
  });

  it('el flujo real versionado, entero y sin los nodos de Graph, pasa 4f por el relé con la credencial puesta', () => {
    const j = JSON.parse(readFileSync(join(RAIZ, 'Flujos', 'salida-de-persona.json'), 'utf8')) as { nodes: Nodo[]; connections: Record<string, unknown> };
    const conId = j.nodes.map((n) => {
      const c = n['credentials'] as Record<string, { name: string }> | undefined;
      return c ? { ...n, credentials: Object.fromEntries(Object.entries(c).map(([t, v]) => [t, { ...v, id: v.name }])) } : n;
    });
    const sinGraph = conId.filter((n) => !['Enviar por Graph', 'Subir a Meta', 'Enviar adjunto por Graph'].includes(n.name));
    for (const lista of [conId, sinGraph]) expect(mod.chequeoAdjuntos(lista, j.connections, true, 'rele')).toMatchObject({ estado: 'OK' });
    const sinCabecera = conId.map((n) => (n.name === 'Reclamar' ? { ...n, parameters: { sendHeaders: true, headerParameters: { parameters: [{ name: 'X-NovuChat-Adjuntos', value: '1' }] } } } : n));
    expect(mod.chequeoAdjuntos(sinCabecera, j.connections, true, 'rele')).toMatchObject({ estado: 'FALLA' });
  });
});

describe('5a · flujo que no guarda ejecuciones', () => {
  const ninguna = { saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none' };
  it('«none» sin ejecuciones no corta: NO SE PUDO informativo, código 0', async () => {
    const r = await corre({ ejecuciones: [], workflow: { settings: ninguna } });
    expect(r.estado('5a')).toBe('NO SE PUDO');
    expect(r.codigo).toBe(0);
    expect(r.texto).toContain('0 NO SE PUDO');
  });
  it('NEGATIVAS: con una ejecución en error es FALLA; con un solo «none» o un HTTP 500 sigue cortando', async () => {
    expect((await corre({ ejecuciones: [reciente('error')], workflow: { settings: ninguna } })).codigo).toBe(1);
    expect((await corre({ ejecuciones: [], workflow: { settings: { saveDataSuccessExecution: 'none' } } })).codigo).toBe(3);
    const m = mundo({ workflow: { settings: ninguna } });
    const base = m.deps.n8n;
    m.deps.n8n = async (ruta: string) => (ruta.startsWith('/executions') ? { status: 500, json: null } : base(ruta));
    expect(await mod.verificar(cfgBase(), m.deps)).toBe(3);
  });
});
