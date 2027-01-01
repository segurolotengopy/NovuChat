/**
 * `Flujos/sonda-modelo-anthropic.json`: gemela de la sonda de Gemini para Claude Haiku 5.5, y las FALLAS de las dos sondas.
 *
 * Por qué existe (reclamo del 18/12/2026): un modelo caído sale como pase con recepción y nadie en NovuChat se entera.
 * Aquí se siembra cada tipo de falla con la forma que documenta cada proveedor y se recorre la sonda ronda por ronda
 * contra un chequeo SIMULADO. La regla del chequeo (avisa solo si cambia de estado) es la de `Check.ping()` de
 * Healthchecks, leída en su código el 01/01/2027: es un modelo de ese servicio, no una prueba contra él.
 */
import { describe, expect, it } from 'vitest';
import { codigoDe, destinos, ejecutar, entradas, expresion, leerFlujo, nodo, textoDeFlujo, type J } from '../lib/flujo';

const ARCHIVO = { claude: 'sonda-modelo-anthropic.json', gemini: 'sonda-modelo-gemini.json' } as const;
type Cual = keyof typeof ARCHIVO;
const LLAMADAS: Record<Cual, [string, string]> = {
  claude: ['Llamar a Claude', 'Reintentar Claude (una sola vez)'],
  gemini: ['Llamar a Gemini', 'Reintentar Gemini (una sola vez)'],
};
const SECRETO = 'CLAVE-SECRETA-DE-PRUEBA';
const f = leerFlujo(ARCHIVO.claude);
const texto = textoDeFlujo(ARCHIVO.claude);

const claude = (http: number, type: string, message = 'x', details?: J): J =>
  ({ statusCode: http, headers: { 'x-api-key': SECRETO }, body: { type: 'error', error: { type, message: `${message} ${SECRETO}`, ...(details ? { details } : {}) } } });
const gemini = (http: number, status: string, message = 'x'): J =>
  ({ statusCode: http, headers: { 'x-goog-api-key': SECRETO }, body: { error: { code: http, status, message: `${message} ${SECRETO}` } } });
const SIN_RED: J = { error: { message: `ETIMEDOUT ${SECRETO}` } };
const BIEN: Record<Cual, J> = {
  claude: { statusCode: 200, headers: {}, body: { type: 'message', content: [{ type: 'text', text: 'Hola' }], stop_reason: 'max_tokens' } },
  gemini: { statusCode: 200, headers: {}, body: { candidates: [{ finishReason: 'MAX_TOKENS' }] } },
};

/** Una corrida completa siguiendo las conexiones del JSON. `respuestas`: lo que contesta cada llamada, en orden. */
function ronda(cual: Cual, respuestas: J[]): { destino: string; cuerpo: string; llamadas: number } {
  const g = leerFlujo(ARCHIVO[cual]);
  const config = { 'Config base': { urlPing: 'https://ping.invalid/x', modelo: 'm' } };
  let item: J = {}; let llamadas = 0;
  let actual = destinos(g, 'Config base')[0] as string;
  for (let paso = 0; paso < 20; paso++) {
    if (actual === 'Avisar al monitor externo') return { destino: item['destino'], cuerpo: item['cuerpo'], llamadas };
    const n = nodo(g, actual);
    let salida = 0;
    if (n.type === 'n8n-nodes-base.httpRequest') {
      if (llamadas >= respuestas.length) throw new Error('una llamada de más al modelo');
      item = respuestas[llamadas++] as J;
    } else if (n.type === 'n8n-nodes-base.code') item = ejecutar(codigoDe(g, actual), [item], config)[0] as J;
    else if (n.type === 'n8n-nodes-base.if') salida = item['ok'] === true ? 0 : 1;
    actual = destinos(g, actual, salida)[0] as string;
  }
  throw new Error('la ronda no termina');
}
/** El chequeo simulado: un correo solo cuando cambia de estado. */
function correos(cual: Cual, rondas: J[][]): string[] {
  let estado = 'ok'; const salen: string[] = [];
  for (const r of rondas) {
    const x = ronda(cual, r);
    if (x.destino !== estado) { salen.push(x.destino === 'ok' ? 'volvió' : x.cuerpo); estado = x.destino; }
  }
  return salen;
}

const SEMBRADAS: [Cual, string, J, string][] = [
  ['claude', '402 billing_error', claude(402, 'billing_error'), 'http=402 status=SALDO_AGOTADO'],
  ['claude', '400 por saldo bajo', claude(400, 'invalid_request_error', 'Your credit balance is too low to access the Anthropic API'), 'http=400 status=SALDO_AGOTADO'],
  ['claude', '400 por el límite de gasto propio', claude(400, 'invalid_request_error', 'You have reached your specified API usage limits'), 'http=400 status=SALDO_AGOTADO'],
  ['claude', '429 por el tope mensual', claude(429, 'rate_limit_error', 'x', { error_code: 'enforced_spend_limit_reached' }), 'http=429 status=SALDO_AGOTADO'],
  ['claude', '401 clave vencida', claude(401, 'authentication_error'), 'http=401 status=AUTHENTICATION_ERROR'],
  ['claude', '403 sin permiso', claude(403, 'permission_error'), 'http=403 status=PERMISSION_ERROR'],
  ['claude', '404 modelo retirado', claude(404, 'not_found_error'), 'http=404 status=NOT_FOUND_ERROR'],
  ['claude', '429 por ritmo', claude(429, 'rate_limit_error'), 'http=429 status=RATE_LIMIT_ERROR'],
  ['claude', '500', claude(500, 'api_error'), 'http=500 status=API_ERROR'],
  ['claude', '500 de tipo extraño', claude(500, 'clave_secreta_de_prueba'), 'http=500 status=OTRO_ERROR'],
  ['claude', '529', claude(529, 'overloaded_error'), 'http=529 status=OVERLOADED_ERROR'],
  ['claude', '400 común', claude(400, 'invalid_request_error'), 'http=400 status=INVALID_REQUEST_ERROR'],
  ['claude', 'sin respuesta', SIN_RED, 'http=0 status=SIN_RESPUESTA'],
  ['claude', '200 que no es JSON', { statusCode: 200, body: `<html>${SECRETO}</html>` }, 'http=200 status=SIN_MENSAJE'],
  ['claude', '200 con type: error', claude(200, 'overloaded_error'), 'http=200 status=SIN_MENSAJE'],
  ['gemini', '402 prepago', gemini(402, 'FAILED_PRECONDITION', 'Your prepayment credits are depleted'), 'http=402 status=SALDO_AGOTADO'],
  ['gemini', '429 que nombra el prepago', gemini(429, 'RESOURCE_EXHAUSTED', 'Your prepayment credits are depleted'), 'http=429 status=SALDO_AGOTADO'],
  ['gemini', '403 por facturación', gemini(403, 'PERMISSION_DENIED', 'billing is disabled'), 'http=403 status=SALDO_AGOTADO'],
  ['gemini', '429 de cuota, ambiguo', gemini(429, 'RESOURCE_EXHAUSTED', 'You exceeded your current quota, please check your plan and billing details'), 'http=429 status=RESOURCE_EXHAUSTED'],
  ['gemini', '400 clave vencida', gemini(400, 'INVALID_ARGUMENT', 'API key expired. Please renew the API key.'), 'http=400 status=UNAUTHENTICATED'],
  ['gemini', '403 clave filtrada', gemini(403, 'PERMISSION_DENIED', 'Your API key was reported as leaked'), 'http=403 status=PERMISSION_DENIED'],
  ['gemini', '404 modelo retirado', gemini(404, 'NOT_FOUND'), 'http=404 status=NOT_FOUND'],
  ['gemini', '500', gemini(500, 'INTERNAL'), 'http=500 status=INTERNAL'],
  ['gemini', '500 de tipo extraño', gemini(500, 'CLAVE_SECRETA_DE_PRUEBA'), 'http=500 status=OTRO_ERROR'],
  ['gemini', '503', gemini(503, 'UNAVAILABLE'), 'http=503 status=UNAVAILABLE'],
  ['gemini', '400 común', gemini(400, 'INVALID_ARGUMENT'), 'http=400 status=INVALID_ARGUMENT'],
  ['gemini', 'sin respuesta', SIN_RED, 'http=0 status=SIN_RESPUESTA'],
  ['gemini', '200 que no es JSON', { statusCode: 200, body: `<html>${SECRETO}</html>` }, 'http=200 status=SIN_MENSAJE'],
];

describe('cada falla sembrada llega con su palabra, y con nada más', () => {
  // La igualdad exacta es la prueba de que ningún texto del proveedor (ni la clave sembrada en él) llega al aviso.
  it.each(SEMBRADAS)('%s: %s', (cual, _que, respuesta, cuerpo) => {
    expect(ronda(cual, [respuesta, respuesta])).toEqual({ destino: 'fail', cuerpo, llamadas: 2 });
  });
  it('Claude: 200 con contenido vacío es una respuesta correcta', () => {
    expect(ronda('claude', [{ statusCode: 200, body: { type: 'message', content: [], stop_reason: 'max_tokens' } }])).toEqual({ destino: 'ok', cuerpo: 'ok', llamadas: 1 });
  });
  it.each(['claude', 'gemini'] as const)('%s: «Armar aviso» vuelve a filtrar una palabra que no es de la lista', (cual) => {
    const r = ejecutar(codigoDe(leerFlujo(ARCHIVO[cual]), 'Armar aviso'), [{ ok: false, http: 400, status: 'CLAVE_SECRETA' }], { 'Config base': { urlPing: 'u' } })[0];
    expect(r?.['cuerpo']).toBe('http=400 status=OTRO_ERROR');
  });
});

describe.each(['claude', 'gemini'] as const)('cuándo sale un correo: %s', (cual) => {
  const caida = cual === 'claude' ? claude(529, 'overloaded_error') : gemini(503, 'UNAVAILABLE');
  const saldo = cual === 'claude' ? claude(402, 'billing_error') : gemini(402, 'FAILED_PRECONDITION');
  const ok = [BIEN[cual]];
  it('todo bien: una sola llamada y ningún correo', () => {
    expect(ronda(cual, ok)).toEqual({ destino: 'ok', cuerpo: 'ok', llamadas: 1 });
    expect(correos(cual, [ok, ok, ok])).toEqual([]);
  });
  it('un fallo aislado que se recupera en el reintento no avisa', () => {
    expect(correos(cual, [ok, [caida, BIEN[cual]], ok])).toEqual([]);
  });
  it('un día entero caído (48 rondas) es UN correo, y otro al volver', () => {
    expect(correos(cual, [ok, ...Array.from({ length: 48 }, () => [saldo, saldo]), ok, ok])).toEqual(['http=402 status=SALDO_AGOTADO', 'volvió']);
  });
  it('LÍMITE conocido: si la causa cambia sin recuperarse, no sale otro correo', () => {
    expect(correos(cual, [[caida, caida], [saldo, saldo]])).toEqual([cual === 'claude' ? 'http=529 status=OVERLOADED_ERROR' : 'http=503 status=UNAVAILABLE']);
  });
});

describe('forma de la sonda de Claude', () => {
  it('es la misma que la de Gemini: nodos, conexiones, ajustes y código común, salvo el proveedor', () => {
    const g = leerFlujo(ARCHIVO.gemini);
    const igualar = (x: unknown): unknown => JSON.parse(JSON.stringify(x).replaceAll('Llamar a Claude', 'Llamar a Gemini').replaceAll('Reintentar Claude', 'Reintentar Gemini'));
    expect(igualar(f.nodes.map((n) => [n.name, n.type]))).toEqual(g.nodes.map((n) => [n.name, n.type]));
    expect(igualar(f.connections)).toEqual(g.connections);
    expect(f.settings).toEqual(g.settings);
    expect(f.settings).toMatchObject({ saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none', saveExecutionProgress: false, saveManualExecutions: false });
    for (const n of ['Cada 30 minutos', '¿Respondió?', 'Esperar 60 s', 'Avisar al monitor externo']) expect(nodo(f, n).parameters, n).toEqual(nodo(g, n).parameters);
    for (const x of [f, g]) expect(codigoDe(x, 'Evaluar reintento')).toBe(codigoDe(x, 'Evaluar respuesta'));
    expect(entradas(f, LLAMADAS.claude[1])).toEqual(['Esperar 60 s']);
  });

  it('las dos llamadas: URL fija, credencial por nombre y sin id, 16 tokens de salida', () => {
    for (const nombre of LLAMADAS.claude) {
      const n = nodo(f, nombre);
      expect(n.parameters.method).toBe('POST');
      expect(n.parameters.url).toBe('https://api.anthropic.com/v1/messages');
      expect(n.parameters.nodeCredentialType).toBe('anthropicApi');
      expect(n.credentials).toEqual({ anthropicApi: { id: '', name: 'Anthropic NovuChat' } });
      expect(n.parameters.headerParameters).toEqual({ parameters: [{ name: 'anthropic-version', value: '2023-06-01' }] });
      expect(n.parameters.options).toEqual({ timeout: 20000, redirect: { redirect: { followRedirects: false } }, response: { response: { fullResponse: true, neverError: true } } });
      expect(n.onError).toBe('continueRegularOutput');
      expect(n.retryOnFail).toBeUndefined();
      expect(JSON.parse(String(expresion(n.parameters.jsonBody, {}, { 'Config base': { modelo: 'claude-haiku-5-5' } })))).toEqual({
        model: 'claude-haiku-5-5', max_tokens: 16, messages: [{ role: 'user', content: 'ok' }],
      });
    }
  });

  it('vigila el modelo y la credencial que usan los flujos vivos con Claude', () => {
    const modelo = (nodo(f, 'Config base').parameters.assignments.assignments as J[]).find((x) => x['name'] === 'modelo')?.['value'];
    for (const archivo of ['clientes/casa-bermejo/casa-bermejo.json', 'clientes/walisuma/walisuma.json', 'clientes/shady-curi/shady-curi.json', 'clientes/novuchat/chat-novuchat.novuchat.json']) {
      expect(textoDeFlujo(archivo), archivo).toContain(modelo);
      const nombres = new Set(leerFlujo(archivo).nodes.map((n) => (n.credentials as J | undefined)?.['anthropicApi']?.name).filter(Boolean));
      expect([...nombres], archivo).toEqual(['Anthropic NovuChat']);
    }
  });

  it('sin secretos ni WhatsApp: un marcador propio, dos hosts y una sola credencial', () => {
    expect(texto.match(/REEMPLAZAR_[A-Z0-9_]+/g)).toEqual(['REEMPLAZAR_ID_PING_SONDA_ANTHROPIC']);
    expect(texto).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    expect([...new Set(texto.match(/https?:\/\/[^"/\s{]+/g))].sort()).toEqual(['https://api.anthropic.com', 'https://hc-ping.com']);
    expect(texto).not.toMatch(/sk-ant|x-api-key|Bearer|whatsApp|graph\.facebook|langchain|webhook/i);
    for (const n of f.nodes) if (n.credentials) expect(Object.keys(n.credentials)).toEqual(['anthropicApi']);
  });
});
