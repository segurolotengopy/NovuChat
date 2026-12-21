/**
 * `Flujos/vigilancia-numero-demos.json`: avisa si el número del Demo A deja de existir en Meta.
 * (21/12/2026, decisión de Andres: el Demo B salió de la vigilancia: está fuera de servicio y su aviso en rojo tapaba una falla real del Demo A.)
 *
 * Por qué existe (decisión de Andres, 14/11/2026, sobre la sección 8 del diseño del monitor de n8n): el 13/11 un
 * número de prueba de Meta dejó de existir y nada lo avisó. n8n sigue respondiendo; lo que cambia es el registro del
 * número en Meta. Lee `GET /{phone-number-id}?fields=status` con la credencial PROPIA del Demo A (la misma que el
 * flujo del demo ya usa para enviar) y avisa a un chequeo externo: «bien», «falló» (con la causa) o silencio.
 *
 * Se prueba NEGANDO:
 *  - solo LEE: el único POST del flujo es el aviso al chequeo externo; ningún nodo de WhatsApp ni envío (0 mensajes);
 *  - consulta UN solo número, el del Demo A, con SU credencial y ninguna otra: ningún nodo, credencial ni id del Demo B;
 *  - un error temporal de Meta o de la red no es un veredicto: ni «falló» ni «bien», solo silencio;
 *  - lo que dice Meta (cuerpos, mensajes, ids, trazas) nunca llega al texto que sale a un tercero;
 *  - ningún id, host ni UUID real en el repositorio público.
 */
import { describe, expect, it } from 'vitest';
import { codigoDe, destinos, ejecutar, leerFlujo, nodo, textoDeFlujo } from '../lib/flujo';

const f = leerFlujo('vigilancia-numero-demos.json');
const texto = textoDeFlujo('vigilancia-numero-demos.json');
const codigo = codigoDe(f, 'Evaluar números');
const A = 'Consultar número Demo A';
const PING = 'https://hc-ping.com/REEMPLAZAR_ID_PING_NUMERO_DEMOS';

type Resp = Record<string, unknown>;
const respuesta = (statusCode: number, body: unknown): Resp => ({ statusCode, body, headers: {} });
// Armados por partes: una secuencia larga de dígitos en el repositorio público la rechaza el saneo.
const ID_A = ['1010', '1010', '1010', '10'].join('');
const ID_OTRO = ['2020', '2020', '2020', '20'].join('');
const ID_FALSO = ID_A;
const TEL_FALSO = ['5491', '1000', '0000'].join('');
/** Respuesta conectada: el `id` se completa con el del demo al que se le entrega (ver `evaluar`). */
const BIEN = respuesta(200, { status: 'CONNECTED', id: '__demo__' });
const eMeta = (http: number, code: number, extra: Record<string, unknown> = {}): Resp =>
  respuesta(http, { error: { message: 'Unsupported get request. Object with ID does not exist', type: 'GraphMethodException', code, ...extra } });

/** Corre el nodo con la respuesta de cada demo y devuelve los items que emite (vacío = silencio). */
const conId = (r: Resp | undefined, id: string): Resp | undefined => {
  const body = r?.body as Record<string, unknown> | undefined;
  return r && body && typeof body === 'object' && body.id === '__demo__' ? { ...r, body: { ...body, id } } : r;
};
const evaluar = (a: Resp | undefined) => {
  const referencias: Record<string, Record<string, unknown>> = {
    'Config base': { urlPing: PING, phoneNumberIdA: ID_A },
  };
  const ra = conId(a, ID_A);
  if (ra !== undefined) referencias[A] = ra;
  return ejecutar(codigo, [{}], referencias);
};

describe('flujo «Vigilancia del número de los demos»: forma', () => {
  it('son exactamente cinco nodos, en fila: disparar, configurar, consultar el Demo A, evaluar, avisar', () => {
    expect(f.nodes.map((n: { name: string }) => n.name)).toEqual([
      'Cada 6 horas', 'Config base', A, 'Evaluar números', 'Avisar al monitor externo',
    ]);
    expect(destinos(f, 'Cada 6 horas')).toEqual(['Config base']);
    expect(destinos(f, 'Config base')).toEqual([A]);
    expect(destinos(f, A)).toEqual(['Evaluar números']);
    expect(destinos(f, 'Evaluar números')).toEqual(['Avisar al monitor externo']);
    expect(destinos(f, 'Avisar al monitor externo')).toEqual([]);
  });

  it('corre cada 6 horas', () => {
    expect(nodo(f, 'Cada 6 horas').parameters.rule.interval).toEqual([{ field: 'hours', hoursInterval: 6 }]);
  });

  it('«Config base» lleva SOLO marcadores: el ping, la versión de Graph y el id del número del Demo A', () => {
    const a = nodo(f, 'Config base').parameters.assignments.assignments as Array<{ name: string; value: string }>;
    expect(Object.fromEntries(a.map((x) => [x.name, x.value]))).toEqual({
      urlPing: PING,
      waGraphVersion: 'v26.0',
      phoneNumberIdA: 'REEMPLAZAR_PHONE_NUMBER_ID',
    });
    // Lo mismo que usa el flujo del Demo A: la misma versión de Graph y el mismo marcador.
    expect(configDe('clientes/demo-a/demo-a-agendamiento.json')).toMatchObject({ waGraphVersion: 'v26.0', phoneNumberId: 'REEMPLAZAR_PHONE_NUMBER_ID' });
  });

  it('ningún valor real en el repositorio: solo marcadores, ningún UUID y solo dos hosts', () => {
    expect([...new Set(texto.match(/REEMPLAZAR_[A-Z0-9_]+/g))].sort()).toEqual([
      'REEMPLAZAR_ID_PING_NUMERO_DEMOS', 'REEMPLAZAR_PHONE_NUMBER_ID',
    ]);
    expect(texto).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
    expect(texto).not.toMatch(/[0-9]{10,}/);
    expect([...new Set(texto.match(/https?:\/\/[^"/\s{]+/g))].sort()).toEqual(['https://graph.facebook.com', 'https://hc-ping.com']);
  });
});

function configDe(archivo: string): Record<string, string> {
  const a = nodo(leerFlujo(archivo), 'Config base')
    .parameters.assignments.assignments as Array<{ name: string; value: string }>;
  return Object.fromEntries(a.map((x) => [x.name, x.value]));
}

describe('flujo «Vigilancia del número de los demos»: solo lee, con la credencial del Demo A', () => {
  it('cada consulta es un GET a graph.facebook.com pidiendo solo `status`, sin cuerpo, sin redirecciones y sin fallar por el código HTTP', () => {
    for (const [nombre, idvar] of [[A, 'phoneNumberIdA']] as const) {
      const n = nodo(f, nombre);
      expect(n.parameters.method).toBe('GET');
      expect(n.parameters.url).toBe(
        `=https://graph.facebook.com/{{ $('Config base').first().json.waGraphVersion }}/{{ $('Config base').first().json.${idvar} }}`,
      );
      expect(n.parameters.queryParameters.parameters).toEqual([{ name: 'fields', value: 'status' }]);
      expect(n.parameters.sendBody).toBeUndefined();
      expect(n.parameters.sendHeaders).toBeUndefined();
      expect(n.parameters.options.redirect.redirect.followRedirects).toBe(false);
      expect(n.parameters.options.response.response).toEqual({ fullResponse: true, neverError: true });
      expect(n.parameters.options.timeout).toBe(10000);
      // Un error de red no corta el flujo: sale como «sin veredicto».
      expect(n.onError).toBe('continueRegularOutput');
      // Con `neverError` el nodo atrapa por dentro los errores de red y no lanza: un reintento sería inerte.
      expect(n.retryOnFail).toBeUndefined();
    }
  });

  it('el Demo A usa SU credencial de WhatsApp (por nombre, sin id) y ninguna otra', () => {
    expect(nodo(f, A).credentials).toEqual({ whatsAppApi: { id: '', name: 'WhatsApp account' } });
    expect(nodo(f, A).parameters.nodeCredentialType).toBe('whatsAppApi');
    // El Demo A deja el nombre vacío (se resuelve por tipo de su flujo de referencia): su nombre vivo es «WhatsApp account».
    const usa = (archivo: string, nombre: string) =>
      leerFlujo(archivo).nodes.some((n: { credentials?: Record<string, { name?: string }> }) => n.credentials?.whatsAppApi?.name === nombre);
    expect(usa('clientes/demo-a/demo-a-agendamiento.json', 'WhatsApp account 2')).toBe(false);
  });

  it('consulta UN solo número: un único nodo de consulta, sin nada del Demo B (nodo, credencial, id ni texto)', () => {
    const consultas = f.nodes.filter((n: { type: string; parameters: { method?: string } }) => n.type === 'n8n-nodes-base.httpRequest' && n.parameters.method === 'GET');
    expect(consultas.map((n: { name: string }) => n.name)).toEqual([A]);
    // Ninguna credencial de WhatsApp aparte de la del Demo A.
    const credenciales = f.nodes.flatMap((n: { credentials?: Record<string, { name?: string }> }) => Object.values(n.credentials ?? {}).map((c) => c.name));
    expect(credenciales).toEqual(['WhatsApp account']);
    expect(texto).not.toMatch(/Demo B|NumberIdB|PHONE_NUMBER_ID_B|WhatsApp account 2/);
    expect(codigo).not.toMatch(/Demo B|NumberIdB/);
    // El id del número que se consulta se lee de UNA sola variable de «Config base».
    expect(texto.match(/phoneNumberId[A-Za-z]*/g)?.every((x) => x === 'phoneNumberIdA')).toBe(true);
  });

  it('0 mensajes de WhatsApp: ningún nodo de WhatsApp, ningún envío, y el ÚNICO POST es el aviso al chequeo externo', () => {
    for (const n of f.nodes) expect(n.type, n.name).not.toMatch(/whatsApp|langchain|webhook/i);
    expect(texto).not.toMatch(/messaging_product|\/messages|subscribed_apps|\/subscriptions|register|message_templates/);
    const posts = f.nodes.filter((n: { parameters: { method?: string } }) => n.parameters.method === 'POST').map((n: { name: string }) => n.name);
    expect(posts).toEqual(['Avisar al monitor externo']);
    const ping = nodo(f, 'Avisar al monitor externo');
    expect(ping.credentials).toBeUndefined();
    expect(ping.parameters.url).toBe("={{ $json.urlPing + ($json.destino === 'fail' ? '/fail' : '') }}");
    expect(ping.parameters.body).toBe('={{ $json.cuerpo }}');
    expect(ping.parameters.options.redirect.redirect.followRedirects).toBe(false);
  });

  it('no guarda ejecuciones (el token y el cuerpo de Meta no quedan), no cuelga del errorWorkflow y cabe en su tiempo', () => {
    expect(f.settings).toEqual({
      executionOrder: 'v1', timezone: 'America/La_Paz', executionTimeout: 180,
      saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none', saveManualExecutions: false, saveExecutionProgress: false,
    });
    // Peor caso: 1 consulta de 10 s + aviso (3 intentos × 10 s + 2 esperas × 5 s) = 50 s.
    expect(f.settings.executionTimeout).toBeGreaterThanOrEqual(10 + (3 * 10 + 2 * 5));
  });
});

describe('«Evaluar números»: qué es un veredicto y qué no', () => {
  it('CONNECTED: «ok», con el texto fijo y la URL de ping de «Config base»', () => {
    expect(evaluar(BIEN)).toEqual([{ destino: 'ok', cuerpo: 'Demo A: ok', urlPing: PING }]);
  });

  it('el número no existe: error 100 de Meta (código y subcódigo 33) => falla, con la causa', () => {
    const r = evaluar(eMeta(400, 100, { error_subcode: 33 }));
    expect(r).toEqual([{ destino: 'fail', cuerpo: 'Demo A: no_existe_o_sin_acceso', urlPing: PING }]);
    // Meta usa el mismo código si el token no puede leerlo: el texto lo dice, no afirma que «no existe».
    expect(r[0]?.cuerpo).toContain('no_existe_o_sin_acceso');
  });

  it('otro estado distinto de CONNECTED: falla con el estado, pero solo si es una palabra en mayúsculas', () => {
    for (const estado of ['DISCONNECTED', 'PENDING', 'DELETED', 'MIGRATED', 'BANNED', 'RESTRICTED', 'FLAGGED', 'RATE_LIMITED', 'UNKNOWN']) {
      expect(evaluar(respuesta(200, { status: estado }))[0]).toMatchObject({ destino: 'fail', cuerpo: `Demo A: estado_${estado}` });
    }
    for (const raro of ['connected', 'CONNECTED ', 'X', 'A'.repeat(31), 'CONNECTED\n- @todos', '<b>', 'ok; rm -rf']) {
      expect(evaluar(respuesta(200, { status: raro }))[0]?.cuerpo, raro).toBe('Demo A: estado_otro');
    }
  });

  it('200 sin `status` o con un cuerpo que no es un objeto: falla como «respuesta_sin_estado»', () => {
    for (const body of [{}, { id: '1' }, { status: 7 }, { status: null }, 'CONNECTED', [], null]) {
      expect(evaluar(respuesta(200, body))[0]?.cuerpo, JSON.stringify(body)).toBe('Demo A: respuesta_sin_estado');
    }
  });

  it('token vencido o inválido (190) y errores de permiso (10, 200 a 299) tienen su causa; un 401/403 sin código es «token»', () => {
    expect(evaluar(eMeta(400, 190))[0]?.cuerpo).toBe('Demo A: token');
    expect(evaluar(eMeta(401, 190))[0]?.cuerpo).toBe('Demo A: token');
    for (const c of [10, 200, 283, 299]) expect(evaluar(eMeta(403, c))[0]?.cuerpo, String(c)).toBe('Demo A: permiso');
    for (const h of [401, 403]) expect(evaluar(respuesta(h, {}))[0]?.cuerpo, String(h)).toBe('Demo A: token');
  });

  it('un error de Meta que no se reconoce falla como «error_de_meta», sin copiar su mensaje', () => {
    expect(evaluar(respuesta(404, { error: { code: 803, message: 'mensaje-que-no-sale' } }))[0]?.cuerpo).toBe('Demo A: error_de_meta');
    expect(evaluar(respuesta(400, 'texto'))[0]?.cuerpo).toBe('Demo A: error_de_meta');
  });

  it('un error TEMPORAL no es un veredicto: no sale NADA (el silencio lo vigila el chequeo externo)', () => {
    const temporales: Array<[string, Resp | undefined]> = [
      ['500', respuesta(500, {})], ['502', respuesta(502, '<html>')], ['503', respuesta(503, {})], ['429', respuesta(429, {})],
      ['código 1', eMeta(400, 1)], ['código 2', eMeta(500, 2)], ['código 4', eMeta(400, 4)], ['código 17', eMeta(400, 17)],
      ['código 32', eMeta(400, 32)], ['código 613', eMeta(400, 613)], ['código 80007', eMeta(400, 80007)],
      ['red (sin código HTTP)', { error: 'ECONNRESET' }], ['red con texto', { error: 'getaddrinfo ENOTFOUND' }],
      // («el nodo no corrió»: en n8n `$('X').first()` LANZA y el Code lo atrapa como «sin veredicto»; el ayudante de esta suite devuelve `{}`, que sí es un veredicto, así que no se modela acá.)
      // Texto de n8n para un 404 de una URL: NO es un error de la credencial.
      ['404 de la URL (texto)', { error: 'The resource you are requesting could not be found' }],
      ['404 de la URL (objeto)', { error: { message: 'The resource you are requesting could not be found', name: 'NodeApiError' } }],
      ['red (objeto)', { error: { message: 'getaddrinfo ENOTFOUND graph.facebook.com', name: 'NodeApiError', description: 'The connection cannot be established' } }],
      ['red (objeto sin mensaje)', { error: {} }],
    ];
    for (const [nombre, t] of temporales) expect(evaluar(t), nombre).toEqual([]);
  });

  it('nada de lo que dice Meta llega al texto: ni mensajes, ni ids, ni trazas, ni tokens', () => {
    const SECRETOS = ['EAAB-token-falso', TEL_FALSO, 'fbtrace-falso', 'mensaje-de-meta', 'Nombre del negocio', 'GraphMethodException'];
    const sucia = respuesta(400, {
      status: 'CONNECTED-no',
      error: { message: 'mensaje-de-meta EAAB-token-falso', type: 'GraphMethodException', code: 100, error_subcode: 33, fbtrace_id: 'fbtrace-falso', error_data: { phone: TEL_FALSO } },
      verified_name: 'Nombre del negocio', display_phone_number: TEL_FALSO,
    });
    const r = evaluar(sucia);
    const salida = JSON.stringify(r);
    for (const s of SECRETOS) expect(salida, s).not.toContain(s);
    // Solo el vocabulario cerrado y el nombre fijo.
    expect(r[0]?.cuerpo).toMatch(/^Demo A: [a-zA-Z_]+$/);
    expect(Object.keys(r[0] ?? {}).sort()).toEqual(['cuerpo', 'destino', 'urlPing']);
  });

  it('un «ok» PRESTADO no vale: CONNECTED con el id de OTRO número es una falla explícita, no un «bien»', () => {
    // Un nodo que falla por dentro puede dejar pasar su ENTRADA o la respuesta de otro número.
    const deOtro = respuesta(200, { status: 'CONNECTED', id: ID_OTRO });
    expect(evaluar(deOtro)[0]).toMatchObject({ destino: 'fail', cuerpo: 'Demo A: id_no_coincide' });
    // Sin id, o con un id de otro tipo, tampoco.
    for (const id of [undefined, null, 7, '', {}, `${ID_A}0`]) {
      expect(evaluar(respuesta(200, { status: 'CONNECTED', id }))[0]?.cuerpo, String(id)).toBe('Demo A: id_no_coincide');
    }
    // El id puede venir como número en JSON: se compara como texto.
    expect(evaluar(respuesta(200, { status: 'CONNECTED', id: Number(ID_A) }))[0]?.cuerpo).toBe('Demo A: ok');
  });

  it('un error de n8n sin respuesta de Meta: de la credencial => falla con palabra fija; de red o tiempo => sin veredicto', () => {
    const mensajes = ['Node does not have any credentials set', 'Credentials for WhatsApp API are not set', 'Unauthorized', 'Credential with ID does not exist'];
    for (const msg of mensajes) {
      // n8n lo entrega como texto o como objeto con `message` o `description`.
      for (const error of [msg, { message: msg, name: 'NodeOperationError' }, { message: 'x', description: msg }]) {
        const r = evaluar({ error });
        expect(r[0], msg).toMatchObject({ destino: 'fail', cuerpo: 'Demo A: error_del_nodo' });
        expect(JSON.stringify(r), msg).not.toContain(msg);
      }
    }
    // El nodo falló por dentro y n8n dejó pasar su ENTRADA (el item de «Config base»): ni respuesta ni error.
    for (const entrada of [{}, { urlPing: PING, phoneNumberIdA: ID_A, waGraphVersion: 'v26.0' }, { error: null }]) {
      expect(evaluar(entrada)[0], JSON.stringify(entrada)).toMatchObject({ destino: 'fail', cuerpo: 'Demo A: error_del_nodo' });
    }
    for (const msg of ['ECONNRESET', 'getaddrinfo ENOTFOUND graph.facebook.com', 'timeout of 10000ms exceeded', 'socket hang up', 'algo raro']) {
      expect(evaluar({ error: msg }), msg).toEqual([]);
    }
  });

  it('un error de Meta marcado `is_transient` no es una falla', () => {
    expect(evaluar(respuesta(400, { error: { code: 131000, is_transient: true } }))).toEqual([]);
    expect(evaluar(respuesta(400, { error: { code: 131000, is_transient: false } }))[0]?.cuerpo).toBe('Demo A: error_de_meta');
  });

  it('si faltara el id del número en «Config base», un CONNECTED sin id NO es «ok» (no «undefined» igual a «undefined»)', () => {
    const referencias = { 'Config base': { urlPing: PING }, [A]: respuesta(200, { status: 'CONNECTED' }) };
    expect(ejecutar(codigo, [{}], referencias)[0]).toMatchObject({ destino: 'fail', cuerpo: 'Demo A: id_no_coincide' });
  });

  it('solo se consulta un número: un nodo «Consultar número Demo B» que apareciera en la ejecución no entra al aviso', () => {
    const referencias = {
      'Config base': { urlPing: PING, phoneNumberIdA: ID_A },
      [A]: respuesta(200, { status: 'CONNECTED', id: ID_A }),
      'Consultar número Demo B': respuesta(200, { status: 'DISCONNECTED' }),
    };
    expect(ejecutar(codigo, [{}], referencias)).toEqual([{ destino: 'ok', cuerpo: 'Demo A: ok', urlPing: PING }]);
  });
});
