/**
 * `Flujos/sonda-modelo-gemini.json`: llama a Gemini cada 30 minutos con la credencial de producción y avisa a un
 * chequeo externo (Healthchecks) si falla.
 *
 * Por qué existe (18/12/2026): la credencial prepaga de Gemini se quedó sin saldo y los asistentes fallaron horas sin
 * que nada avisara. Decisión de Andres por botón, opción B de FinOps. Misma forma que el latido (`latido-n8n.test.ts`).
 *
 * Se prueba NEGANDO: ningún mensaje de WhatsApp ni credencial ajena; UN solo reintento y sin bucles; el cuerpo del
 * aviso es una lista cerrada (nunca clave, cabeceras ni URL); ningún id real en el repositorio.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { entornoDelEmulador } from './entorno-del-hijo.ts';
import { codigoDe, destinos, ejecutar, entradas, leerFlujo, nodo, textoDeFlujo } from '../lib/flujo';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const f = leerFlujo('sonda-modelo-gemini.json');
const texto = textoDeFlujo('sonda-modelo-gemini.json');
const EVAL = codigoDe(f, 'Evaluar respuesta');
const ARMAR = codigoDe(f, 'Armar aviso');
const PING = 'https://hc-ping.com/REEMPLAZAR_ID_PING_SONDA_GEMINI';
const hostDe = (u: string): string => { try { return new URL(u.replace(/^=/, '')).hostname; } catch { return ''; } };
const LLAMADAS = ['Llamar a Gemini', 'Reintentar Gemini (una sola vez)'];

const evaluar = (r: Record<string, unknown>) => ejecutar(EVAL, [r])[0] as { ok: boolean; http: number; status: string };
const armar = (e: Record<string, unknown>) => ejecutar(ARMAR, [e], { 'Config base': { urlPing: PING } })[0] as { urlPing: string; destino: string; cuerpo: string };
const gError = (http: number, status: string, extra: Record<string, unknown> = {}) => ({
  statusCode: http, headers: { 'x-goog-api-key': 'NO-DEBE-SALIR' },
  body: { error: { code: http, message: 'detalle con CLAVE-SECRETA-DE-PRUEBA y https://x.example/?key=CLAVE-SECRETA-DE-PRUEBA', status, ...extra } },
});
const BIEN = { statusCode: 200, headers: {}, body: { candidates: [{ content: { parts: [{ text: 'ok' }] }, finishReason: 'MAX_TOKENS' }] } };

describe('flujo «Sonda del modelo (Gemini)»: forma', () => {
  it('nodos y conexiones: un camino, una sola rama de reintento, sin vuelta atrás', () => {
    expect(f.nodes.map((n: { name: string }) => n.name)).toEqual([
      'Cada 30 minutos', 'Config base', 'Llamar a Gemini', 'Evaluar respuesta', '¿Respondió?', 'Esperar 60 s',
      'Reintentar Gemini (una sola vez)', 'Evaluar reintento', 'Armar aviso', 'Avisar al monitor externo',
    ]);
    expect(destinos(f, 'Cada 30 minutos')).toEqual(['Config base']);
    expect(destinos(f, 'Config base')).toEqual(['Llamar a Gemini']);
    expect(destinos(f, 'Llamar a Gemini')).toEqual(['Evaluar respuesta']);
    expect(destinos(f, '¿Respondió?', 0)).toEqual(['Armar aviso']);
    expect(destinos(f, '¿Respondió?', 1)).toEqual(['Esperar 60 s']);
    expect(destinos(f, 'Esperar 60 s')).toEqual(['Reintentar Gemini (una sola vez)']);
    expect(destinos(f, 'Reintentar Gemini (una sola vez)')).toEqual(['Evaluar reintento']);
    expect(destinos(f, 'Evaluar reintento')).toEqual(['Armar aviso']);
    expect(destinos(f, 'Armar aviso')).toEqual(['Avisar al monitor externo']);
    expect(destinos(f, 'Avisar al monitor externo')).toEqual([]);
  });

  it('corre cada 30 minutos', () => {
    expect(nodo(f, 'Cada 30 minutos').parameters.rule.interval).toEqual([{ field: 'minutes', minutesInterval: 30 }]);
  });

  it('TOPE DURO de un reintento: dos llamadas al modelo en total, el reintento solo cuelga de la espera y nada vuelve atrás', () => {
    const llamadas = f.nodes.filter((n: { parameters: { url?: string } }) => hostDe(String(n.parameters.url ?? '')) === 'generativelanguage.googleapis.com');
    expect(llamadas.map((n: { name: string }) => n.name)).toEqual(LLAMADAS);
    expect(entradas(f, 'Reintentar Gemini (una sola vez)')).toEqual(['Esperar 60 s']);
    expect(entradas(f, 'Llamar a Gemini')).toEqual(['Config base']);
    // Grafo sin ciclos: ningún nodo alcanza a sí mismo.
    for (const n of f.nodes as Array<{ name: string }>) {
      const vistos = new Set<string>(); const pila = [...destinos(f, n.name, 0), ...destinos(f, n.name, 1)];
      while (pila.length) { const x = pila.pop() as string; if (vistos.has(x)) continue; vistos.add(x); pila.push(...destinos(f, x, 0), ...destinos(f, x, 1)); }
      expect(vistos.has(n.name), `ciclo en ${n.name}`).toBe(false);
    }
    for (const n of f.nodes) { if (n.name !== 'Avisar al monitor externo') { expect(n.retryOnFail, n.name).toBeUndefined(); } }
    const espera = nodo(f, 'Esperar 60 s');
    expect(espera.type).toBe('n8n-nodes-base.wait');
    expect(espera.parameters).toMatchObject({ amount: 60, unit: 'seconds' });
  });

  it('las dos llamadas: googlePalmApi sin id real, modelo desde «Config base», respuesta completa, 20 s, error continuo, cuerpo mínimo', () => {
    for (const nombre of LLAMADAS) {
      const n = nodo(f, nombre);
      expect(n.type).toBe('n8n-nodes-base.httpRequest');
      expect(n.parameters.method).toBe('POST');
      expect(n.parameters.url).toBe("=https://generativelanguage.googleapis.com/v1beta/models/{{ $('Config base').first().json.modelo }}:generateContent");
      expect(n.parameters.authentication).toBe('predefinedCredentialType');
      expect(n.parameters.nodeCredentialType).toBe('googlePalmApi');
      expect(n.credentials).toEqual({ googlePalmApi: { id: '', name: '' } });
      expect(n.parameters.options.timeout).toBe(20000);
      expect(n.parameters.options.response.response).toEqual({ fullResponse: true, neverError: true });
      expect(n.onError).toBe('continueRegularOutput');
      expect(n.parameters.sendHeaders).toBeUndefined();
      expect(n.parameters.sendQuery).toBeUndefined();
      expect(n.parameters.jsonBody).toContain("text: 'ok'");
      expect(n.parameters.jsonBody).toContain('maxOutputTokens: 8');
    }
    const a = nodo(f, 'Config base').parameters.assignments.assignments as Array<{ name: string; value: string }>;
    expect(Object.fromEntries(a.map((x) => [x.name, x.value]))).toEqual({ urlPing: PING, modelo: 'gemini-3.5-flash-lite' });
  });

  it('sin id real: solo el marcador del ping, ningún UUID y los únicos hosts son Google y el servicio de ping', () => {
    expect(texto.match(/REEMPLAZAR_[A-Z0-9_]+/g)).toEqual(['REEMPLAZAR_ID_PING_SONDA_GEMINI']);
    expect(texto).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    expect([...new Set(texto.match(/https?:\/\/[^"/\s{]+/g))].sort()).toEqual(['https://generativelanguage.googleapis.com', 'https://hc-ping.com']);
    expect(texto).not.toMatch(/AIza|api[_-]?key|x-goog|Bearer|\bkey=/i);
  });

  it('0 mensajes de WhatsApp: ni WhatsApp, ni Graph, ni agente, ni webhook, ni credencial que no sea la de Gemini', () => {
    expect(texto).not.toMatch(/whatsApp|graph\.facebook|langchain|webhook|n8n-nodes-base\.googleSheets|firestore/i);
    for (const n of f.nodes) if (n.credentials) expect(Object.keys(n.credentials)).toEqual(['googlePalmApi']);
  });

  it('settings: sin guardar ejecuciones (los datos llevan la URL del ping) y con un tope de tiempo que cabe en dos llamadas y la espera', () => {
    expect(f.settings).toEqual({
      executionOrder: 'v1', timezone: 'America/La_Paz', executionTimeout: 180,
      saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none', saveExecutionProgress: false, saveManualExecutions: false,
    });
    expect(f.settings.executionTimeout).toBeGreaterThan(20 + 60 + 20 + 2 * 10 + 5);
    expect(f.settings.errorWorkflow).toBeUndefined();
  });
});

describe('veredicto y aviso', () => {
  it('200 con candidato = ok; 200 sin candidato, 429, 402 y respuesta ausente = fallo con código y estado', () => {
    expect(evaluar(BIEN)).toEqual({ ok: true, http: 200, status: '' });
    expect(evaluar({ statusCode: 200, body: { candidates: [] } })).toEqual({ ok: false, http: 200, status: 'SIN_MENSAJE' });
    expect(evaluar({ statusCode: 200, body: {} })).toEqual({ ok: false, http: 200, status: 'SIN_MENSAJE' });
    expect(evaluar(gError(429, 'RESOURCE_EXHAUSTED'))).toEqual({ ok: false, http: 429, status: 'RESOURCE_EXHAUSTED' });
    expect(evaluar(gError(402, 'FAILED_PRECONDITION'))).toEqual({ ok: false, http: 402, status: 'SALDO_AGOTADO' });
    expect(evaluar({ error: { message: 'ETIMEDOUT' } })).toEqual({ ok: false, http: 0, status: 'SIN_RESPUESTA' });
    expect(evaluar({ statusCode: 500, body: 'texto' })).toEqual({ ok: false, http: 500, status: 'OTRO_ERROR' });
  });

  it('el aviso: éxito = «ok» al ping; fallo = «http=… status=…» a /fail', () => {
    expect(armar({ ok: true, http: 200, status: '' })).toEqual({ urlPing: PING, destino: 'ok', cuerpo: 'ok' });
    expect(armar({ ok: false, http: 429, status: 'RESOURCE_EXHAUSTED' })).toEqual({ urlPing: PING, destino: 'fail', cuerpo: 'http=429 status=RESOURCE_EXHAUSTED' });
    const n = nodo(f, 'Avisar al monitor externo');
    expect(n.parameters.url).toBe("={{ $json.urlPing + ($json.destino === 'fail' ? '/fail' : '') }}");
    expect(n.parameters.body).toBe('={{ $json.cuerpo }}');
    expect(n.parameters.method).toBe('POST');
    expect(n.parameters.options.timeout).toBe(10000);
    expect(n.parameters.options.redirect.redirect.followRedirects).toBe(false);
    expect(n.credentials).toBeUndefined();
    expect(n.parameters.sendHeaders).toBeUndefined();
    expect(n.maxTries).toBe(2);
  });

  it('el cuerpo del aviso NO puede llevar la clave, cabeceras, mensajes ni la URL: lista cerrada aunque Google devuelva basura', () => {
    const peligros = [
      gError(403, 'PERMISSION_DENIED'), gError(429, 'RESOURCE_EXHAUSTED'),
      gError(400, 'x-goog-api-key: CLAVE-SECRETA-DE-PRUEBA'), gError(400, 'https://x.example/?key=CLAVE-SECRETA-DE-PRUEBA'),
      gError(400, 'lower case con espacios'), gError(999, 'ABC'),
    ];
    for (const r of peligros) {
      const aviso = armar(evaluar(r));
      expect(aviso.cuerpo, JSON.stringify(r.body.error.status)).toMatch(/^http=\d{1,3} status=[A-Z_]{3,40}$/);
      for (const prohibido of ['CLAVE-SECRETA', 'x-goog', 'generativelanguage', 'https', 'key=', 'detalle']) expect(aviso.cuerpo).not.toContain(prohibido);
    }
    // Aunque el nodo anterior entregara un estado malicioso, «Armar aviso» lo filtra otra vez.
    expect(armar({ ok: false, http: 400, status: 'a=b https://x?key=1' }).cuerpo).toBe('http=400 status=OTRO_ERROR');
    // El código no lee cabeceras ni variables de entorno; el mensaje del proveedor solo se compara (`dicho`) y nunca llega a la salida.
    for (const js of [EVAL, ARMAR]) expect(js).not.toMatch(/headers|\$env|credentials|\$vars/);
    expect(ARMAR).not.toMatch(/\.message|dicho/);
    expect(EVAL.slice(EVAL.lastIndexOf('return ['))).not.toMatch(/dicho|message/);
  });
});

describe('preparar-import.sh repone el id del chequeo de la sonda SOLO si es un UUID', () => {
  // Armado por partes: un UUID literal en el repositorio lo rechaza el saneo.
  const UUID = ['a'.repeat(8), 'b'.repeat(4), 'c'.repeat(4), 'd'.repeat(4), 'e'.repeat(12)].join('-');
  let dir: string; let raiz: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'sonda-import-'));
    raiz = join(dir, 'repo');
    mkdirSync(join(raiz, 'scripts'), { recursive: true });
    mkdirSync(join(raiz, 'Flujos'));
    copyFileSync(join(REPO, 'scripts', 'preparar-import.sh'), join(raiz, 'scripts', 'preparar-import.sh'));
    copyFileSync(join(REPO, 'Flujos', 'sonda-modelo-gemini.json'), join(raiz, 'Flujos', 'sonda-modelo-gemini.json'));
    writeFileSync(join(raiz, '.env.prueba'), 'N8N_BASE_URL=https://n8n.invalid\n');
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function correr(valor: string) {
    writeFileSync(join(raiz, 'tabla.md'), `| Marcador | Valor |\n|---|---|\n| \`REEMPLAZAR_ID_PING_SONDA_GEMINI\` | ${valor} |\n`);
    const r = spawnSync('bash', ['scripts/preparar-import.sh', 'Flujos/sonda-modelo-gemini.json', '.env.prueba'], {
      cwd: raiz, encoding: 'utf8',
      env: entornoDelEmulador(undefined, { CONFIG_LOCAL_MD: join(raiz, 'tabla.md'), BASH_ENV: '', ENV: '' }),
    });
    const local = join(raiz, 'Flujos', 'sonda-modelo-gemini.local.json');
    return { codigo: r.status, salida: `${r.stdout}${r.stderr}`, local: existsSync(local) ? readFileSync(local, 'utf8') : '' };
  }

  it('con un UUID: la URL queda en hc-ping.com y sin marcador; el valor no sale por pantalla', () => {
    const r = correr(UUID);
    expect(r.codigo, r.salida).toBe(0);
    expect(JSON.parse(r.local).nodes[1].parameters.assignments.assignments[0].value).toBe(`https://hc-ping.com/${UUID}`);
    expect(r.local).not.toContain('REEMPLAZAR_');
    expect(r.salida).not.toContain(UUID);
  });

  it('un valor que cambia el host o el significado del ping (/fail, consulta): aborta y no escribe', () => {
    for (const malo of [`${UUID}/fail`, `${UUID}?x=1`, '.otro-dominio.example/x']) {
      const r = correr(malo);
      expect(r.codigo, malo).toBe(1);
      expect(r.local).toBe('');
      expect(r.salida).toContain('REEMPLAZAR_ID_PING_SONDA_GEMINI no tiene forma de id de chequeo');
    }
  });
});
