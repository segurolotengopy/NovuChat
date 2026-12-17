/**
 * ENSAYO DE «VENTA MÍNIMA» EN EL DEMO A, por `flujo-de-prueba.mjs --sobre-demo-a` y `--restaurar-respaldo`.
 *
 * Se corre la herramienta de verdad, como un proceso, contra un n8n de MENTIRA (un servidor HTTP local con GET, PUT, activate
 * y la lista de credenciales) cuyo flujo «vivo» es el Demo A versionado con credenciales con id. Nada toca producción.
 *
 * Lo que se prueba, sin n8n real (y es todo lo que se puede probar sin él):
 *   - el flujo de venta queda en el Demo A con TODAS sus credenciales resueltas por id y por nombre del Demo A: ningún nodo
 *     con credencial vacía, el Trigger es el del Demo A tal cual, y los cuatro envíos por Graph pasan a la credencial
 *     predefinida `whatsAppApi` (no se crea ninguna credencial con el token);
 *   - la vuelta atrás es el respaldo EXACTO del vivo (permisos 600): el Demo A queda como estaba, con sus credenciales;
 *   - se niega, sin ningún PUT, si el flujo del `.env` no es el Demo A, si una credencial no es una que el Demo A ya usa, o
 *     si quedan marcadores sin reponer.
 *
 * LO QUE NO SE PUEDE PROBAR ACÁ (se mira en el seco real, con n8n): que los nombres y tipos de credencial de la tabla de la
 * herramienta existan hoy en la instancia, que el `WhatsApp Trigger` vivo tenga la credencial de la app del Demo A, y que
 * Meta siga apuntando a la ruta del Demo A después del PUT (`webhook-meta.sh --ver-meta`). Ver `docs/ensayo/LEEME.md` §6.
 */
import { execFile } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { entornoDelEmulador } from './core/entorno-del-hijo.ts';

const aqui = dirname(fileURLToPath(import.meta.url));
const HERRAMIENTA = join(aqui, '../../Flujos/clientes/agenda-minima/herramientas/flujo-de-prueba.mjs');
const VENTA = join(aqui, '../../Flujos/clientes/venta-minima/venta-minima.ensayo-demo-a.json');
// El flujo VIVO del Demo A tiene el WhatsApp Trigger (la herramienta lo reutiliza tal cual). El JSON versionado desde el 03/12/2026 entra por el receptor (sin Trigger) y
// todavía no está publicado: el vivo de referencia es la copia congelada de `main` previa a la entrada por el receptor (con su Trigger).
const DEMO_A = join(aqui, 'fixtures/demo-a-agendamiento.main-congelado-2026-12-03.json');
const ejecutar = promisify(execFile);
const PHONE_ID = '100000000000042'; // el del Demo A, sintético
const RESTAURANTE = '59100000021'; // el teléfono del restaurante en el ensayo, sintético
const NOMBRE_DEMO_A = 'NovuChat Demo A — Agendamiento (Belleza y Salud)';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = Record<string, any>;
const leerJson = (ruta: string): J => JSON.parse(readFileSync(ruta, 'utf8')) as J;

// Las credenciales del Demo A: nombre, tipo e id. Hay DOS de Gemini (la de producción y la de pruebas): la herramienta elige por
// nombre, así que la de pruebas no se usa ni estorba.
const CREDENCIALES: { id: string; name: string; type: string }[] = [
  { id: 'c-gem', name: 'Google Gemini(PaLM) Api account', type: 'googlePalmApi' },
  { id: 'c-gem-pruebas', name: 'Gemini — pruebas (no producción)', type: 'googlePalmApi' },
  { id: 'c-cal', name: 'Google Calendar account', type: 'googleCalendarOAuth2Api' },
  { id: 'c-hdr', name: 'Cierres NovuChat A (auto)', type: 'httpHeaderAuth' },
  { id: 'c-wa', name: 'WhatsApp account', type: 'whatsAppApi' },
  { id: 'c-trg', name: 'WhatsApp OAuth account', type: 'whatsAppTriggerApi' },
];
const porTipo = (tipo: string): { id: string; name: string } => {
  const c = CREDENCIALES.find((x) => x.type === tipo && x.id !== 'c-gem-pruebas')!;
  return { id: c.id, name: c.name };
};
const TIPO_POR_NODO: Record<string, string> = {
  '@n8n/n8n-nodes-langchain.lmChatGoogleGemini': 'googlePalmApi',
  '@n8n/n8n-nodes-langchain.googleGemini': 'googlePalmApi',
  'n8n-nodes-base.googleCalendar': 'googleCalendarOAuth2Api',
  'n8n-nodes-base.googleCalendarTool': 'googleCalendarOAuth2Api',
  'n8n-nodes-base.whatsApp': 'whatsAppApi',
  'n8n-nodes-base.whatsAppTrigger': 'whatsAppTriggerApi',
};

/** El Demo A «vivo»: el JSON versionado, con el Trigger con su credencial y su webhookId, y toda credencial con su id. */
function demoAVivo(cambios: (w: J) => void = () => undefined): J {
  const w = leerJson(DEMO_A);
  w.id = 'wf1'; w.active = true; w.versionId = 'v1'; w.activeVersionId = 'v1';
  w.settings = { executionOrder: 'v1', timezone: 'America/La_Paz' };
  for (const n of w.nodes as J[]) {
    const tipo = TIPO_POR_NODO[n.type as string];
    if (tipo && !(n.credentials && n.credentials[tipo])) n.credentials = { ...(n.credentials ?? {}), [tipo]: {} };
    for (const [t, c] of Object.entries((n.credentials ?? {}) as J)) {
      const nombre = String((c as J).name ?? '');
      const hallada = CREDENCIALES.find((x) => x.type === t && x.name === nombre) ?? { ...porTipo(t), type: t };
      n.credentials[t] = { id: hallada.id, name: hallada.name };
    }
    if (n.type === 'n8n-nodes-base.whatsAppTrigger') n.webhookId = 'webhook-del-demo-a';
  }
  cambios(w);
  return w;
}

// ---------------------------------------------------------------------------------- n8n de mentira
interface Mundo { flujo: J; puts: J[]; credenciales: typeof CREDENCIALES; activarAlGuardar: boolean; activarNoArregla: boolean; corrompe: boolean }
let mundo: Mundo;
let servidor: Server;
let carpeta = '';
// Se juntan los BYTES y se decodifica una vez: decodificar por fragmento parte los caracteres de varios bytes (««», «ó») y el cuerpo llega roto.
const leerCuerpo = (r: IncomingMessage): Promise<string> => new Promise((ok) => { const trozos: Buffer[] = []; r.on('data', (c: Buffer) => { trozos.push(c); }); r.on('end', () => ok(Buffer.concat(trozos).toString('utf8'))); });

beforeAll(async () => {
  carpeta = mkdtempSync(join(tmpdir(), 'herramienta-demo-a-'));
  servidor = createServer((req, res) => {
    void (async () => {
      const cuerpo = await leerCuerpo(req);
      const enviar = (cod: number, datos: unknown): void => { res.writeHead(cod, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(datos)); };
      if (req.method === 'GET' && req.url === '/api/v1/workflows/wf1') return enviar(200, mundo.flujo);
      if (req.method === 'GET' && String(req.url).startsWith('/api/v1/credentials')) return enviar(200, { data: mundo.credenciales });
      if (req.method === 'PUT' && req.url === '/api/v1/workflows/wf1') {
        const b = JSON.parse(cuerpo) as J;
        mundo.puts.push(b);
        const version = 'v' + String(mundo.puts.length + 1);
        mundo.flujo = { ...mundo.flujo, name: b.name, nodes: b.nodes, connections: b.connections, settings: b.settings, versionId: version, activeVersionId: mundo.activarAlGuardar ? version : mundo.flujo.activeVersionId };
        // Un n8n que dice «200» pero guarda otra cosa: la restauración tiene que LEER de vuelta y notarlo.
        if (mundo.corrompe) mundo.flujo.nodes = (mundo.flujo.nodes as J[]).slice(0, -1);
        return enviar(200, mundo.flujo);
      }
      if (req.method === 'POST' && req.url === '/api/v1/workflows/wf1/activate') { mundo.flujo.active = true; if (!mundo.activarNoArregla) mundo.flujo.activeVersionId = mundo.flujo.versionId; return enviar(200, mundo.flujo); }
      return enviar(404, { message: 'no existe' });
    })();
  });
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
  const puerto = (servidor.address() as { port: number }).port;
  writeFileSync(join(carpeta, '.env.falso'), `N8N_BASE_URL=http://127.0.0.1:${puerto}\nN8N_API_KEY=clave-falsa-de-prueba\nN8N_WORKFLOW_ID=wf1\nWA_PHONE_ID=${PHONE_ID}\n`);
  chmodSync(join(carpeta, '.env.falso'), 0o600);
  // El JSON de venta «preparado»: lo que deja `preparar-import.sh` (los dos marcadores ya reemplazados).
  const preparado = readFileSync(VENTA, 'utf8').replaceAll('REEMPLAZAR_PHONE_NUMBER_ID', PHONE_ID).replaceAll('REEMPLAZAR_NUMERO_AVISO_ENSAYO', RESTAURANTE);
  writeFileSync(join(carpeta, 'venta.local.json'), preparado);
  writeFileSync(join(carpeta, 'venta-con-marcadores.json'), readFileSync(VENTA, 'utf8'));
});
afterAll(async () => { await new Promise<void>((ok) => servidor.close(() => ok())); rmSync(carpeta, { recursive: true, force: true }); });

let secuencia = 0;
const nuevo = (flujo: J = demoAVivo(), credenciales = CREDENCIALES, extra: Partial<Mundo> = {}): void => { mundo = { flujo, puts: [], credenciales, activarAlGuardar: true, activarNoArregla: false, corrompe: false, ...extra }; };
/** Una ruta de respaldo nueva (fuera del repositorio) por prueba. */
const respaldoNuevo = (): string => join(carpeta, `respaldo-${++secuencia}.json`);

async function correr(args: string[]): Promise<{ codigo: number; salida: string }> {
  try {
    const r = await ejecutar(process.execPath, [HERRAMIENTA, '--env', join(carpeta, '.env.falso'), '--estado', join(carpeta, 'estado.json'), ...args], { env: entornoDelEmulador(undefined), encoding: 'utf8' });
    return { codigo: 0, salida: r.stdout + r.stderr };
  } catch (e) {
    const x = e as { code: number; stdout: string; stderr: string };
    return { codigo: x.code, salida: x.stdout + x.stderr };
  }
}
// La autorización de Gemini de producción es por ensayo: `--aplicar` exige `--autorizo-gemini-produccion`; las pruebas la pasan salvo que prueben su ausencia.
const sobreDemoA = (respaldo: string, extra: string[] = [], flujo = 'venta.local.json', autoriza = true) =>
  correr(['--sobre-demo-a', '--respaldo', respaldo, '--flujo', join(carpeta, flujo), ...(autoriza && extra.includes('--aplicar') ? ['--autorizo-gemini-produccion'] : []), ...extra]);
const nodo = (w: J, n: string): J => (w.nodes as J[]).find((x) => x.name === n)!;
const cuerpoPut = (w: J): J => ({ name: w.name, nodes: w.nodes, connections: w.connections, settings: w.settings ?? {} });
const ENVIOS_POR_GRAPH = ['Enviar a WhatsApp', 'Enviar respaldo', 'Enviar aviso', 'Aviso de respaldo'];

describe('en seco', () => {
  it('lista las credenciales nodo por nodo, guarda el respaldo exacto del vivo (600) y NO escribe en n8n', async () => {
    nuevo();
    const original = JSON.parse(JSON.stringify(mundo.flujo)) as J;
    const respaldo = respaldoNuevo();
    const r = await sobreDemoA(respaldo);
    expect(r.codigo, r.salida).toBe(0);
    expect(mundo.puts).toHaveLength(0);
    expect(r.salida).toMatch(/En seco: no se escribió nada en n8n/);
    expect(r.salida).toContain('WhatsApp Trigger: el del Demo A, tal cual («WhatsApp OAuth account»)');
    for (const n of ENVIOS_POR_GRAPH) expect(r.salida).toContain(`${n}: PARÁMETROS CAMBIADOS genericCredentialType/httpHeaderAuth → predefinedCredentialType/whatsAppApi`);
    // El respaldo es el vivo entero, con permisos 600.
    expect(statSync(respaldo).mode & 0o777).toBe(0o600);
    expect(cuerpoPut(leerJson(respaldo))).toEqual(cuerpoPut(original));
    // Ni el teléfono del restaurante ni el phone id salen por pantalla.
    expect(r.salida).not.toContain(RESTAURANTE);
    expect(r.salida).not.toContain(PHONE_ID);
  });
});

describe('con --aplicar', () => {
  it('pone el flujo de venta en el Demo A con TODAS las credenciales resueltas por id y por nombre del Demo A (ningún nodo con credencial vacía)', async () => {
    nuevo();
    const vivo = JSON.parse(JSON.stringify(mundo.flujo)) as J;
    const r = await sobreDemoA(respaldoNuevo(), ['--aplicar']);
    expect(r.codigo, r.salida).toBe(0);
    expect(mundo.puts).toHaveLength(1);
    const b = mundo.puts[0]!;
    expect(b.name).toBe(NOMBRE_DEMO_A);
    // El flujo es el de venta (con sus nodos), con el nombre del Demo A y la retención en «none».
    expect(nodo(b, 'Plan del turno')).toBeTruthy();
    expect(b.settings).toMatchObject({ saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none', saveExecutionProgress: false });
    // El Trigger es el del Demo A TAL CUAL: mismo id, mismo webhookId, misma credencial.
    expect(nodo(b, 'WhatsApp Trigger')).toEqual(nodo(vivo, 'WhatsApp Trigger'));
    // Ningún nodo con credencial vacía, y cada credencial es una de las que el Demo A vivo ya usa.
    const delDemoA = new Set((vivo.nodes as J[]).flatMap((n) => Object.values((n.credentials ?? {}) as J).map((c) => (c as J).id)));
    const conCredencial = (b.nodes as J[]).filter((n) => n.credentials);
    expect(conCredencial.length).toBeGreaterThan(10);
    for (const n of conCredencial) {
      for (const [tipo, c] of Object.entries(n.credentials as J)) {
        expect((c as J).id, `${n.name} (${tipo})`).toBeTruthy();
        expect((c as J).name, `${n.name} (${tipo})`).toBeTruthy();
        expect(delDemoA.has((c as J).id), `${n.name} (${tipo})`).toBe(true);
        const registrada = CREDENCIALES.find((x) => x.id === (c as J).id)!;
        expect(registrada.type, `${n.name}`).toBe(tipo);
        expect(registrada.name).toBe((c as J).name);
      }
    }
    // Gemini: la de PRODUCCIÓN del Demo A (por nombre), nunca la de pruebas ni la «primera del tipo».
    for (const n of ['Transcribir audio', 'Leer comprobante (PDF)', 'Leer comprobante (imagen)', 'Extraer']) {
      expect(nodo(b, n).credentials.googlePalmApi, n).toEqual({ id: 'c-gem', name: 'Google Gemini(PaLM) Api account' });
    }
    // La ingesta y los cierres, con la del Demo A; los medios, con «WhatsApp account».
    for (const n of ['Traer configuración', 'Reportar mensaje (entrante)', 'Reportar mensaje (saliente)', 'Registrar cierre', 'Cotejar en el servidor']) {
      expect(nodo(b, n).credentials.httpHeaderAuth, n).toEqual({ id: 'c-hdr', name: 'Cierres NovuChat A (auto)' });
    }
    for (const n of ['Obtener URL del medio', 'Descargar medio']) expect(nodo(b, n).credentials.whatsAppApi, n).toEqual({ id: 'c-wa', name: 'WhatsApp account' });
    // Los cuatro envíos por Graph pasan a la credencial predefinida whatsAppApi: no queda ninguna «Graph … (Bearer)» ni se crea una.
    for (const n of ENVIOS_POR_GRAPH) {
      expect(nodo(b, n).parameters.authentication, n).toBe('predefinedCredentialType');
      expect(nodo(b, n).parameters.nodeCredentialType, n).toBe('whatsAppApi');
      expect(nodo(b, n).parameters.genericAuthType, n).toBeUndefined();
      expect(nodo(b, n).credentials, n).toEqual({ whatsAppApi: { id: 'c-wa', name: 'WhatsApp account' } });
    }
    const texto = JSON.stringify(b);
    expect(texto).not.toMatch(/\(Bearer\)/);
    // Los dos marcadores quedaron repuestos en «Config base» (el código de los nodos nombra `REEMPLAZAR_` para descartarlo: no cuenta).
    const base = Object.fromEntries((nodo(b, 'Config base').parameters.assignments.assignments as J[]).map((x) => [x.name, x.value]));
    expect(base['phoneNumberIdEsperado']).toBe(PHONE_ID);
    expect(base['destinatariosAviso']).toBe(`completo:${RESTAURANTE}`);
    expect(base['respaldoNumeroRecepcion']).toBe(RESTAURANTE);
    expect(Object.values(base).filter((v) => /^REEMPLAZAR_/.test(String(v)))).toEqual([]);
    // Ningún nombre de cliente ni de sistema ajeno en ninguna credencial.
    for (const n of conCredencial) for (const c of Object.values(n.credentials as J)) expect((c as J).name).not.toMatch(/bellido|platinum|q'?taco|segurolo|otp|aab1|receptor/i);
  });

  it('la VUELTA ATRÁS es el respaldo exacto: el Demo A queda como estaba, con las credenciales de todos sus nodos', async () => {
    nuevo();
    const original = JSON.parse(JSON.stringify(mundo.flujo)) as J;
    const respaldo = respaldoNuevo();
    expect((await sobreDemoA(respaldo, ['--aplicar'])).codigo).toBe(0);
    expect(mundo.flujo.nodes.length).not.toBe(original.nodes.length); // ya es el flujo de venta
    // Seco de la restauración: dice que difiere y no escribe.
    const seco = await correr(['--restaurar-respaldo', '--respaldo', respaldo]);
    expect(seco.codigo, seco.salida).toBe(0);
    expect(seco.salida).toMatch(/El vivo difiere del respaldo/);
    expect(mundo.puts).toHaveLength(1);
    const r = await correr(['--restaurar-respaldo', '--respaldo', respaldo, '--aplicar']);
    expect(r.codigo, r.salida).toBe(0);
    expect(mundo.puts).toHaveLength(2);
    expect(cuerpoPut(mundo.puts[1]!)).toEqual(cuerpoPut(original));
    // Y por nodo: cada credencial que el Demo A tenía sigue ahí (lo que `ensayo-flujo.sh --restaurar` no garantizaba).
    const antes = (original.nodes as J[]).filter((n) => n.credentials).length;
    const despues = (mundo.flujo.nodes as J[]).filter((n) => n.credentials && Object.values(n.credentials as J).every((c) => (c as J).id)).length;
    expect(despues).toBe(antes);
    expect(antes).toBeGreaterThan(10);
    // Otra restauración no tiene nada que reponer.
    const otra = await correr(['--restaurar-respaldo', '--respaldo', respaldo, '--aplicar']);
    expect(otra.salida).toMatch(/YA es igual al respaldo/);
    expect(mundo.puts).toHaveLength(2);
  });

  it('un segundo `--sobre-demo-a` con el mismo respaldo NO pisa el respaldo del Demo A original', async () => {
    nuevo();
    const original = JSON.parse(JSON.stringify(mundo.flujo)) as J;
    const respaldo = respaldoNuevo();
    expect((await sobreDemoA(respaldo, ['--aplicar'])).codigo).toBe(0);
    expect((await sobreDemoA(respaldo, ['--aplicar'])).codigo).toBe(0); // cambio directo entre candidatos
    expect(cuerpoPut(leerJson(respaldo))).toEqual(cuerpoPut(original));
  });
});

describe('se NIEGA sin escribir (ningún PUT)', () => {
  it('si el flujo del .env no es el Demo A (otro cliente, o un nombre que solo parece)', async () => {
    for (const nombre of ['NovuChat Bellido — Agendamiento (Pediatría)', 'NovuChat — Venta mínima (v0) — Q\'Taco', 'Demo Agendamiento de otro negocio', 'NovuChat Platinum — Demo A', 'NovuChat Bellido — Demo A', 'Bellido Demo A']) {
      nuevo(demoAVivo((w) => { w.name = nombre; }));
      const r = await sobreDemoA(respaldoNuevo(), ['--aplicar']);
      expect(r.codigo, nombre).toBe(1);
      expect(r.salida, nombre).toMatch(/no es el del Demo A/);
      expect(mundo.puts, nombre).toHaveLength(0);
    }
    // Negativo: con el nombre del Demo A, sí.
    nuevo();
    expect((await sobreDemoA(respaldoNuevo(), ['--aplicar'])).codigo).toBe(0);
  });

  it('si una credencial de la tabla no es una que el Demo A vivo ya usa (aunque exista con ese nombre)', async () => {
    nuevo(demoAVivo((w) => { for (const n of w.nodes as J[]) if (n.credentials?.whatsAppApi) n.credentials.whatsAppApi = { id: 'c-otra', name: 'WhatsApp otra' }; }));
    const r = await sobreDemoA(respaldoNuevo(), ['--aplicar']);
    expect(r.codigo).toBe(1);
    expect(r.salida).toMatch(/no es una credencial que el Demo A vivo ya use/);
    expect(mundo.puts).toHaveLength(0);
  });

  it('si la credencial no existe en n8n, o existe dos veces con el mismo nombre (no se elige por nombre)', async () => {
    nuevo(demoAVivo(), CREDENCIALES.filter((c) => c.name !== 'WhatsApp account'));
    const falta = await sobreDemoA(respaldoNuevo(), ['--aplicar']);
    expect(falta.codigo).toBe(1);
    expect(falta.salida).toMatch(/no existe en n8n la credencial «WhatsApp account»/);
    nuevo(demoAVivo(), [...CREDENCIALES, { id: 'c-gem-2', name: 'Google Gemini(PaLM) Api account', type: 'googlePalmApi' }]);
    const doble = await sobreDemoA(respaldoNuevo(), ['--aplicar']);
    expect(doble.codigo).toBe(1);
    expect(doble.salida).toMatch(/más de una credencial llamada «Google Gemini\(PaLM\) Api account»/);
    expect(mundo.puts).toHaveLength(0);
  });

  it('si el JSON trae marcadores sin reponer (el de venta sin pasar por `preparar-import.sh`)', async () => {
    nuevo();
    const r = await sobreDemoA(respaldoNuevo(), ['--aplicar'], 'venta-con-marcadores.json');
    expect(r.codigo).toBe(1);
    expect(r.salida).toMatch(/marcadores que el flujo necesitaría y nadie repone: .*REEMPLAZAR_(PHONE_NUMBER_ID|NUMERO_AVISO_ENSAYO)/);
    expect(mundo.puts).toHaveLength(0);
  });

  it('si el respaldo estaría DENTRO del repositorio (lleva ids)', async () => {
    nuevo();
    const r = await sobreDemoA(join(aqui, 'respaldo-que-no-debe-existir.json'), ['--aplicar']);
    expect(r.codigo).toBe(1);
    expect(r.salida).toMatch(/FUERA del repositorio/);
    expect(mundo.puts).toHaveLength(0);
  });
});

describe('endurecimientos de la revisión de seguridad (todos niegan sin escribir, salvo los que se dicen)', () => {
  it('`--aplicar` exige `--autorizo-gemini-produccion` (la autorización de Andres es por ensayo); el seco no lo necesita', async () => {
    nuevo();
    const sin = await sobreDemoA(respaldoNuevo(), ['--aplicar'], 'venta.local.json', false);
    expect(sin.codigo).toBe(1);
    expect(sin.salida).toMatch(/exige --autorizo-gemini-produccion/);
    expect(mundo.puts).toHaveLength(0);
    expect((await sobreDemoA(respaldoNuevo())).codigo).toBe(0); // seco, sin la bandera
    expect((await sobreDemoA(respaldoNuevo(), ['--aplicar'])).codigo).toBe(0); // con la bandera
    expect(mundo.puts).toHaveLength(1);
  });

  it('se niega a escribir sobre un Demo A INACTIVO (el seco, en cambio, lo muestra)', async () => {
    nuevo(demoAVivo((w) => { w.active = false; }));
    const seco = await sobreDemoA(respaldoNuevo());
    expect(seco.codigo, seco.salida).toBe(0);
    expect(seco.salida).toContain('flujo vivo activo=false');
    const r = await sobreDemoA(respaldoNuevo(), ['--aplicar']);
    expect(r.codigo).toBe(1);
    expect(r.salida).toMatch(/NO está activo/);
    expect(mundo.puts).toHaveLength(0);
  });

  it('el seco imprime SOLO los últimos 4 del `webhookId` del Trigger vivo (para cotejar con `webhook-meta.sh --ver-meta`), nunca el completo', async () => {
    nuevo();
    const r = await sobreDemoA(respaldoNuevo());
    expect(r.salida).toContain('Trigger vivo: webhookId …mo-a');
    expect(r.salida).not.toContain('webhook-del-demo-a');
  });

  it('`--restaurar-respaldo` rechaza un respaldo cuyo `id` es de otro flujo, sin ningún PUT', async () => {
    nuevo();
    const respaldo = respaldoNuevo();
    writeFileSync(respaldo, JSON.stringify({ ...demoAVivo(), id: 'wf-ajeno' }));
    const r = await correr(['--restaurar-respaldo', '--respaldo', respaldo, '--aplicar']);
    expect(r.codigo).toBe(1);
    expect(r.salida).toMatch(/el respaldo no es del flujo de este \.env/);
    expect(mundo.puts).toHaveLength(0);
  });

  it('se niega si un nodo que llama a graph.facebook.com conserva una credencial de cabecera (el token de ingesta a Meta: la trampa del 15/09), con el anfitrión ANCLADO y sin escaparse una expresión', async () => {
    const f0 = JSON.parse(readFileSync(join(carpeta, 'venta.local.json'), 'utf8')) as J;
    const conUrl = (url: string): string => {
      const f = JSON.parse(JSON.stringify(f0)) as J;
      const n = (f.nodes as J[]).find((x) => x.name === 'Enviar aviso')!;
      // El envío con la credencial de la INGESTA (la del Demo A, que la herramienta acepta por nombre): antes pasaba el resto de las guardias.
      n.credentials = { httpHeaderAuth: { id: '', name: 'Cierres NovuChat A (auto)' } };
      n.parameters.url = url;
      const archivo = `venta-url-${++secuencia}.local.json`;
      writeFileSync(join(carpeta, archivo), JSON.stringify(f));
      return archivo;
    };
    // Las cuatro URL reales de los envíos del JSON de ensayo son expresiones que EMPIEZAN con `=`: el caso principal.
    for (const n of ['Enviar a WhatsApp', 'Enviar respaldo', 'Enviar aviso', 'Aviso de respaldo']) {
      expect(String(nodo(f0, n).parameters.url), n).toMatch(/^=https:\/\/graph\.facebook\.com\//);
    }
    // Se niegan: con y sin `=`, con mayúsculas, con espacios, con puerto, en una expresión que no se puede analizar.
    for (const url of [
      'https://graph.facebook.com/v26.0/x/messages', '=https://graph.facebook.com/{{ $json.waGraphVersion }}/x/messages', '=HTTPS://GRAPH.FACEBOOK.COM/v26.0/x',
      '  =  https://graph.facebook.com/v26.0/x', 'https://graph.facebook.com:443/x', 'https://graph.facebook.com', 'http://graph.facebook.com?x=1',
      '={{ $json.base }}/graph.facebook.com/x', '={{ "https://" + "graph.facebook.com" }}/v26.0/x',
    ]) {
      nuevo();
      const r = await sobreDemoA(respaldoNuevo(), ['--aplicar'], conUrl(url));
      expect(r.codigo, url).toBe(1);
      expect(r.salida, url).toContain('conservan una credencial de cabecera');
      expect(r.salida, url).toContain('Enviar aviso');
      expect(mundo.puts, url).toHaveLength(0);
    }
    // NO cuentan como Graph (y no rompen nada): otro anfitrión que solo MENCIONA graph.facebook.com en la ruta o en la consulta.
    for (const url of ['https://otro.dominio/?x=graph.facebook.com', 'https://graph.facebook.com.otro.dominio/x', 'https://otro.dominio/graph.facebook.com']) {
      nuevo();
      const r = await sobreDemoA(respaldoNuevo(), ['--aplicar'], conUrl(url));
      expect(r.salida, url).not.toContain('conservan una credencial de cabecera');
      expect(r.codigo, `${url}: ${r.salida}`).toBe(0);
    }
    // Negativo: el JSON de venta normal (los envíos pasan a whatsAppApi) no lo dispara.
    nuevo();
    expect((await sobreDemoA(respaldoNuevo(), ['--aplicar'])).codigo).toBe(0);
  });

  it('`--restaurar-respaldo` RELEE el vivo y lo compara con el respaldo: si n8n guardó otra cosa, sale con error y lo dice', async () => {
    nuevo();
    const respaldo = respaldoNuevo();
    expect((await sobreDemoA(respaldo, ['--aplicar'])).codigo).toBe(0);
    mundo.corrompe = true;
    const r = await correr(['--restaurar-respaldo', '--respaldo', respaldo, '--aplicar']);
    expect(r.codigo).toBe(1);
    expect(r.salida).toMatch(/leído de vuelta DIFIERE del respaldo/);
    // Negativo: sin corrupción, lo confirma.
    mundo.corrompe = false;
    const ok = await correr(['--restaurar-respaldo', '--respaldo', respaldo, '--aplicar']);
    expect(ok.codigo, ok.salida).toBe(0);
    expect(ok.salida).toContain('leído de vuelta es igual al respaldo');
  });

  it('`--restaurar-respaldo` comprueba que la versión ACTIVA sea la escrita: la activa si hace falta, y si no se arregla, sale con error', async () => {
    nuevo();
    const respaldo = respaldoNuevo();
    expect((await sobreDemoA(respaldo, ['--aplicar'])).codigo).toBe(0);
    mundo.activarAlGuardar = false; // n8n guarda pero la versión activa se queda atrás hasta activar
    const arregla = await correr(['--restaurar-respaldo', '--respaldo', respaldo, '--aplicar']);
    expect(arregla.codigo, arregla.salida).toBe(0);
    expect(mundo.flujo.activeVersionId).toBe(mundo.flujo.versionId);
    // Otra vuelta de ida y vuelta, ahora con una activación que no arregla nada.
    expect((await sobreDemoA(respaldo, ['--aplicar'])).codigo).toBe(0);
    mundo.activarAlGuardar = false;
    mundo.activarNoArregla = true;
    const noArregla = await correr(['--restaurar-respaldo', '--respaldo', respaldo, '--aplicar']);
    expect(noArregla.codigo).toBe(1);
    expect(noArregla.salida).toMatch(/versión ACTIVA no es la que se acaba de escribir/);
  });
});

// ---------------------------------------------------------------------------------- Agenda mínima v0 con el miniCRM (04/11/2026)
// El ensayo en el Demo A no escribe en ninguna planilla: los 8 nodos del miniCRM SALEN del candidato (71 → 63), con sus conexiones; ninguna credencial de Bellido llega al Demo A.
// Motivo (07/11/2026): n8n 2.36.5 no publica nodos con credencial requerida vacía («Missing required credential: googleApi»).
describe('Agenda mínima v0 (71 nodos, con miniCRM) sobre el Demo A: el ensayo quita la rama del miniCRM', () => {
  const V0 = join(aqui, '../../Flujos/clientes/agenda-minima/agenda-minima.v0.json');
  // Se repite a propósito (construir.mjs corre al importarse); la prueba compara con el candidato real.
  const NODOS_CRM = ['Prospecto para la planilla', 'Esperar la otra fila', 'Buscar teléfono en planilla', 'Leer IDs de la planilla', 'Leer encabezados de la planilla', 'Decidir fila de la planilla', '¿Acción de la planilla?', 'Agregar fila', 'Actualizar fila'];
  it('el candidato (para Bellido) tiene 78 nodos (71 + los 2 del indicador de escritura, 21/11/2026, + los 4 de la ráfaga, 25/11/2026, + «Esperar la otra fila», 16/12/2026), los 9 del miniCRM y su credencial', () => {
    const w = leerJson(V0);
    expect(w.nodes).toHaveLength(78);
    for (const n of NODOS_CRM) expect((w.nodes as J[]).some((x) => x.name === n), n).toBe(true);
    expect(JSON.stringify(w)).toContain('Google Sheets miniCRM (crm-bellido)');
  });
  it('en seco: pasa, dice cuántos nodos quita y por qué, y no escribe en n8n', async () => {
    nuevo();
    const r = await correr(['--sobre-demo-a', '--respaldo', respaldoNuevo(), '--flujo', V0]);
    expect(r.codigo, r.salida).toBe(0);
    expect(mundo.puts).toHaveLength(0);
    expect(r.salida).toContain('Nodos quitados del candidato: 9');
    expect(r.salida).toMatch(/no escribe en ninguna planilla/);
    expect(r.salida).toMatch(/69 nodos/);
    expect(r.salida).toMatch(/En seco: no se escribió nada en n8n/);
  });
  it('con --aplicar simulado: 69 nodos, sin los 9 del miniCRM, sin credencial de Bellido, ninguna credencial vacía y conexiones sin nodos ausentes', async () => {
    nuevo();
    const r = await correr(['--sobre-demo-a', '--respaldo', respaldoNuevo(), '--flujo', V0, '--aplicar', '--autorizo-gemini-produccion']);
    expect(r.codigo, r.salida).toBe(0);
    const p = mundo.puts[0]!;
    expect(p.nodes).toHaveLength(69);
    const nombresDeNodos = new Set((p.nodes as J[]).map((n) => String(n.name)));
    for (const n of NODOS_CRM) expect(nombresDeNodos.has(n), n).toBe(false);
    const creds = (p.nodes as J[]).flatMap((n) => Object.values(n.credentials ?? {}) as J[]);
    expect(creds.every((c) => c && c.id), 'credencial vacía').toBe(true);
    expect(creds.map((c) => String(c.name)).join('|')).not.toMatch(/bellido|miniCRM/i);
    expect(JSON.stringify(p)).not.toMatch(/crm-bellido/);
    // conexiones: ni origen ni destino ausentes
    for (const [origen, salidas] of Object.entries(p.connections as J)) {
      expect(nombresDeNodos.has(origen), `origen ${origen}`).toBe(true);
      for (const grupos of Object.values(salidas as J)) for (const g of grupos as J[][]) for (const c of g) expect(nombresDeNodos.has(String(c.node)), `destino ${c.node}`).toBe(true);
    }
    // «Armar mensajes» conserva su salida al envío y ya no apunta a la planilla
    expect(JSON.stringify(p.connections['Armar mensajes'])).toContain('¿Enviar de verdad?');
    expect(JSON.stringify(p.connections['Armar mensajes'])).not.toContain('planilla');
  });
  it('--sobre-bellido sigue con 78 nodos y los 9 del miniCRM (la herramienta no los quita allí)', () => {
    const w = leerJson(V0);
    expect((w.nodes as J[]).filter((n) => NODOS_CRM.includes(String(n.name)))).toHaveLength(9);
  });
  it('NIEGA: un nodo FUERA del miniCRM con la credencial de Bellido sigue sin pasar', async () => {
    nuevo();
    const w = leerJson(V0);
    nodo(w, 'Leer agenda').credentials = { googleApi: { id: '', name: 'Google Sheets miniCRM (crm-bellido)' } };
    writeFileSync(join(carpeta, 'v0-torcido.json'), JSON.stringify(w));
    const r = await correr(['--sobre-demo-a', '--respaldo', respaldoNuevo(), '--flujo', join(carpeta, 'v0-torcido.json')]);
    expect(r.codigo).not.toBe(0);
    expect(r.salida).toMatch(/googleApi|no está en la tabla/);
  });
});
