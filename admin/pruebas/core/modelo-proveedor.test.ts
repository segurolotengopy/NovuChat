/**
 * EL PROVEEDOR DEL MODELO (Gemini o Claude), `Flujos/src/core/modelo/` (plan del 14/12/2026, PR-1).
 *
 * Qué se prueba, y cada cosa con su contraprueba:
 *  1. La conversión: el cuerpo con forma de Gemini pasa a POST /v1/messages (sistema, turnos que alternan, herramienta forzada, `max_tokens`, temperatura solo si viene).
 *  2. El esquema: tipos en minúscula, `nullable` pasa a [t, 'null'], `enum`, `required`, anidados.
 *  3. La respuesta: vuelve con la forma de Gemini; 429, 5xx, 529 y fallos de red salen como `{ error }`; `max_tokens` y `refusal` salen vacíos (= «formato»).
 *  4. Paridad de lectura: `chLeerModelo` da LO MISMO con los dos proveedores.
 *  5. El injerto: con `gemini-*` el flujo no cambia ni un byte; con `claude-*` suma 2 nodos por llamada, conserva los nombres y las conexiones, y el código es el del módulo.
 *  6. La guardia: la clave de un proveedor no va al anfitrión del otro; la cadena alterada se rechaza.
 *  7. Los nodos Code corren sin los globales que el sandbox de n8n no tiene (`correr` de `lib/flujo`).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ejecutar } from '../lib/flujo';
import {
  CREDENCIAL_ANTHROPIC, FUENTE_PROVEEDOR, ID_DE_MODELO, LLAMADAS_AL_MODELO, NODOS_DEL_MODELO_CLAUDE, URL_ANTHROPIC, codigoDePreparar, codigoDeRespuesta,
  esModeloClaude, esNodoModeloAnthropic, hallazgosDelModelo, injertarModeloClaude, nombreAnthropic, nombrePreparar,
} from '../../../Flujos/src/core/modelo/modelo.mjs';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = Record<string, any>;
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const clonar = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

// Las funciones del módulo, tal como las corre el Code de n8n.
const M = ejecutar(`${FUENTE_PROVEEDOR}\nreturn [{ json: { mdPedido, mdRespuesta, mdEsquema } }];`, [{}])[0] as unknown as { mdPedido: (c: unknown, m: string) => J; mdRespuesta: (j: unknown) => J; mdEsquema: (s: unknown) => J };

const ESQUEMA: J = {
  type: 'OBJECT', required: ['mensaje', 'accion', 'nota'],
  properties: {
    mensaje: { type: 'STRING' }, accion: { type: 'STRING', enum: ['ninguna', 'mostrar_planes'] },
    nota: { type: 'STRING', nullable: true }, lista: { type: 'ARRAY', items: { type: 'OBJECT', properties: { n: { type: 'INTEGER', minimum: 1 } } } },
  },
};
const CUERPO: J = {
  systemInstruction: { parts: [{ text: 'Eres Kenji.' }] },
  contents: [
    { role: 'model', parts: [{ text: 'respuesta suelta del asistente' }] },
    { role: 'user', parts: [{ text: '<<<hola>>>' }] },
    { role: 'user', parts: [{ text: 'turno' }] },
    { role: 'model', parts: [{ text: 'respuesta' }] },
    { role: 'user', parts: [{ text: '<<<precio?>>>' }, { text: '' }] },
  ],
  generationConfig: { responseMimeType: 'application/json', responseSchema: ESQUEMA, maxOutputTokens: 1000 },
};

describe('conversión del pedido (Gemini → Anthropic)', () => {
  const p = M.mdPedido(CUERPO, 'claude-haiku-5-5');
  it('modelo, sistema y max_tokens vienen del cuerpo de hoy', () => {
    expect(p['model']).toBe('claude-haiku-5-5');
    expect(p['system']).toEqual([{ type: 'text', text: 'Eres Kenji.', cache_control: { type: 'ephemeral' } }]);
    expect(p['max_tokens']).toBe(1000);
  });
  it('los turnos alternan, empiezan por el usuario, juntan los consecutivos y no mandan bloques vacíos', () => {
    expect(p['messages'].map((m: J) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(p['messages'][0].content).toEqual([{ type: 'text', text: '<<<hola>>>' }, { type: 'text', text: 'turno' }]);
    expect(p['messages'][2].content).toEqual([{ type: 'text', text: '<<<precio?>>>' }]);
  });
  it('la salida JSON es una herramienta con tool_choice forzado', () => {
    expect(p['tools']).toHaveLength(1);
    expect(p['tool_choice']).toEqual({ type: 'tool', name: p['tools'][0].name });
  });
  it('la temperatura nunca se manda (Haiku 5.5 rechaza todo valor distinto del de omisión)', () => {
    expect('temperature' in p).toBe(false);
    for (const t of [1.7, 0.2, 0, 1]) { const c = clonar(CUERPO); c['generationConfig'].temperature = t; expect('temperature' in M.mdPedido(c, 'claude-haiku-5-5')).toBe(false); }
  });
  it('caché de prompt: una sola marca, en el sistema, de 5 minutos; sin sistema no hay marca', () => {
    expect(JSON.stringify(p).match(/cache_control/g)).toHaveLength(1);
    const c = clonar(CUERPO); delete c['systemInstruction'];
    const q = M.mdPedido(c, 'claude-haiku-5-5');
    expect(q['system']).toBeUndefined(); expect(JSON.stringify(q)).not.toContain('cache_control');
  });
  it('sin esquema no hay herramienta; sin maxOutputTokens hay un tope por omisión; el cuerpo no se muta', () => {
    const c = clonar(CUERPO); delete c['generationConfig'].responseSchema; delete c['generationConfig'].maxOutputTokens;
    const q = M.mdPedido(c, 'claude-haiku-5-5');
    expect(q['tools']).toBeUndefined(); expect(q['tool_choice']).toBeUndefined(); expect(q['max_tokens']).toBeGreaterThan(0);
    const antes = JSON.stringify(CUERPO); M.mdPedido(CUERPO, 'claude-haiku-5-5'); expect(JSON.stringify(CUERPO)).toBe(antes);
  });
  it('un cuerpo sin forma no rompe', () => {
    for (const x of [undefined, null, {}, 'x', []]) expect(() => M.mdPedido(x, 'claude-haiku-5-5')).not.toThrow();
    expect(M.mdPedido(undefined, 'claude-haiku-5-5')['messages']).toEqual([]);
  });
});

describe('el esquema pasa a JSON Schema', () => {
  const s = M.mdEsquema(ESQUEMA);
  it('tipos en minúscula, required y enum intactos', () => {
    expect(s['type']).toBe('object');
    expect(s['required']).toEqual(['mensaje', 'accion', 'nota']);
    expect(s['properties'].accion).toEqual({ type: 'string', enum: ['ninguna', 'mostrar_planes'] });
  });
  it('nullable pasa a [t, "null"]; lo que no es nullable, no', () => {
    expect(s['properties'].nota.type).toEqual(['string', 'null']);
    expect(s['properties'].mensaje.type).toBe('string');
    expect(JSON.stringify(s)).not.toContain('nullable');
  });
  it('los anidados y las cotas se conservan; el esquema original no se muta', () => {
    expect(s['properties'].lista.items.properties.n).toEqual({ type: 'integer', minimum: 1 });
    expect(ESQUEMA['properties'].nota.nullable).toBe(true);
    expect(ESQUEMA['type']).toBe('OBJECT');
  });
});

describe('la respuesta vuelve con la forma de Gemini', () => {
  const OBJ = { mensaje: 'Hola', accion: 'ninguna' };
  const texto = (g: J): string => g['candidates'][0].content.parts[0].text;
  it('una herramienta usada: su entrada es el texto JSON', () => {
    const r = M.mdRespuesta({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input: OBJ }] });
    expect(JSON.parse(texto(r))).toEqual(OBJ);
  });
  it('sin herramienta, el texto de los bloques', () => {
    expect(texto(M.mdRespuesta({ stop_reason: 'end_turn', content: [{ type: 'text', text: '{"a":' }, { type: 'text', text: '1}' }] }))).toBe('{"a":1}');
  });
  it('max_tokens y refusal salen vacíos (el flujo los cuenta como «formato»), aunque traigan contenido', () => {
    for (const stop of ['max_tokens', 'refusal']) expect(texto(M.mdRespuesta({ stop_reason: stop, content: [{ type: 'tool_use', name: 'responder', input: { mensaje: 'x' } }] }))).toBe('');
  });
  it('429, 5xx, 529, un error de red y lo que no es una respuesta salen como { error }', () => {
    for (const x of [
      { error: { message: 'rate limit', httpCode: '429' } }, { error: { message: 'boom', httpCode: '500' } }, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } },
      { error: { message: 'ECONNRESET' } }, undefined, null, [], 'x', {}, { content: 'no es lista' },
    ]) expect(M.mdRespuesta(x), JSON.stringify(x)).toHaveProperty('error');
  });
  it('un error nunca trae candidates (no se confunde con una respuesta)', () => {
    expect(M.mdRespuesta({ type: 'error', error: { type: 'x', message: 'y' } })['candidates']).toBeUndefined();
  });
});

describe('paridad de lectura: chLeerModelo da lo mismo con los dos proveedores', () => {
  const LIB = readFileSync(join(RAIZ, 'Flujos/clientes/novuchat/src/lib/chat.js'), 'utf8');
  const decl = [...LIB.matchAll(/^function (ch\w+)/gm)].map((m) => m[1]);
  const consts = [...LIB.matchAll(/^const (CH_\w+)/gm)].map((m) => m[1]);
  const MENSAJES = readFileSync(join(RAIZ, 'Flujos/src/core/sin-agente/mensajes.js'), 'utf8');
  const FILTRO = readFileSync(join(RAIZ, 'Flujos/src/core/texto/filtro-redaccion.js'), 'utf8');
  const TIPEO = readFileSync(join(RAIZ, 'Flujos/src/core/texto/tipeo.js'), 'utf8');
  const IDENTIDAD = readFileSync(join(RAIZ, 'Flujos/src/core/texto/identidad.js'), 'utf8');
  const BAJA = readFileSync(join(RAIZ, 'Flujos/src/core/conversacion/baja.js'), 'utf8');
  const L = ejecutar(`${LIB}\n${MENSAJES}\n${FILTRO}\n${TIPEO}\n${IDENTIDAD}\n${BAJA}\nreturn [{ json: { ${decl.join(', ')}, ${consts.join(', ')} } }];`, [{}])[0] as unknown as J;
  const datos = (JSON.parse(readFileSync(join(RAIZ, 'admin/scripts/datos/chat-novuchat/novuchat.json'), 'utf8')) as J)['datos'] as J;
  const cfg: J = { nombreNegocio: 'NovuChat', nombreAsistente: 'Kenji', datos };
  const bueno = { mensaje: 'Hola, ¿cómo atiendes hoy a tus clientes?', accion: 'ninguna', rubro: 'ninguno', necesidad: '', nombre: '', empresa: '', descarte: 'ninguno' };
  const gem = (t: string): J => ({ candidates: [{ content: { parts: [{ text: t }] } }] });
  const ant = (o: J): J => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input: o }] });
  const leer = (j: unknown): J => L['chLeerModelo'](j, { cfg, textos: ['quiero información'] });
  it('un JSON bueno', () => {
    expect(leer(M.mdRespuesta(ant(bueno)))).toEqual(leer(gem(JSON.stringify(bueno))));
    expect(leer(M.mdRespuesta(ant(bueno)))['ok']).toBe(true);
  });
  it('los fallos: error de la llamada, tope de tokens y rechazo dan el mismo motivo que con Gemini', () => {
    expect(leer(M.mdRespuesta({ error: { message: 'x', httpCode: '529' } }))).toMatchObject({ ok: false, motivo: 'error' });
    expect(leer(M.mdRespuesta({ stop_reason: 'max_tokens', content: [{ type: 'tool_use', name: 'responder', input: {} }] }))).toMatchObject({ ok: false, motivo: 'formato' });
    expect(leer(M.mdRespuesta({ stop_reason: 'refusal', content: [] }))).toMatchObject({ ok: false, motivo: 'formato' });
    expect(leer(gem(''))).toMatchObject({ ok: false, motivo: 'formato' });
  });
  it('un campo que falta es «formato», igual que con Gemini', () => {
    const { rubro: _r, ...sinRubro } = bueno;
    expect(leer(M.mdRespuesta(ant(sinRubro)))).toEqual(leer(gem(JSON.stringify(sinRubro))));
  });
});

// ------------------------------------------------------------------------------ el injerto
// La base es la PLANTILLA del chat (siempre con las llamadas HTTP a Gemini): el JSON versionado ya lleva la cadena de Claude desde que el dato `modelo` del tenant es de Claude (15/12/2026).
const VERSIONADO = JSON.parse(readFileSync(join(RAIZ, 'Flujos/clientes/novuchat/flujo.plantilla.json'), 'utf8')) as J;
// El chat con dato Gemini es la base; con dato Claude, el mismo flujo con la cadena injertada (lo que arma `construir.mjs`: `chat-novuchat-modelo.test.ts` lo compara).
const GEMINI = clonar(VERSIONADO);
const CLAUDE = injertarModeloClaude(clonar(VERSIONADO));
const nodo = (f: J, n: string): J => (f['nodes'] as J[]).find((x) => x['name'] === n) as J;

describe('el injerto en el chat de NovuChat', () => {
  it('el flujo con dato Gemini (el versionado) no trae nodos de Anthropic ni el anfitrión', () => {
    expect(GEMINI['nodes'].some((n: J) => NODOS_DEL_MODELO_CLAUDE.includes(n['name']))).toBe(false);
    expect(JSON.stringify(GEMINI)).not.toContain('api.anthropic.com');
  });
  it('con claude-* suma EXACTAMENTE 4 nodos (2 por llamada) y no cambia ningún otro', () => {
    expect(CLAUDE['nodes'].length).toBe(GEMINI['nodes'].length + 4);
    const nuevos = (CLAUDE['nodes'] as J[]).map((n) => n['name']).filter((n) => !(GEMINI['nodes'] as J[]).some((g) => g['name'] === n));
    expect(nuevos.sort()).toEqual([...NODOS_DEL_MODELO_CLAUDE].sort());
    for (const g of GEMINI['nodes'] as J[]) if (!LLAMADAS_AL_MODELO.some((l) => l.nodo === g['name'])) // (los nodos que llevan los datos inyectados difieren solo en el id del modelo)
      expect(JSON.stringify(nodo(CLAUDE, g['name'])).split('claude-haiku-5-5').join('gemini-3.5-flash-lite'), g['name']).toBe(JSON.stringify(g));
  });
  it('el Code final conserva el nombre del nodo original y sus salidas; la entrada pasa por el Code que prepara', () => {
    for (const l of LLAMADAS_AL_MODELO) {
      expect(nodo(CLAUDE, l.nodo)['type']).toBe('n8n-nodes-base.code');
      expect(CLAUDE['connections'][l.nodo]).toEqual(GEMINI['connections'][l.nodo]);
      expect(CLAUDE['connections'][nombrePreparar(l.nodo)].main[0][0].node).toBe(nombreAnthropic(l.nodo));
      expect(CLAUDE['connections'][nombreAnthropic(l.nodo)].main[0][0].node).toBe(l.nodo);
      const entradas = Object.entries(CLAUDE['connections'] as J).filter(([, v]) => (v['main'] as J[][]).some((s) => s.some((e) => e['node'] === l.nodo))).map(([k]) => k);
      expect(entradas).toEqual([nombreAnthropic(l.nodo)]);
    }
  });
  it('el nodo HTTP: URL fija de Anthropic, credencial anthropicApi por nombre con id vacío, anthropic-version, Continue on Fail y el mismo tiempo máximo', () => {
    for (const l of LLAMADAS_AL_MODELO) {
      const h = nodo(CLAUDE, nombreAnthropic(l.nodo));
      expect(h['parameters'].url).toBe(URL_ANTHROPIC);
      expect(h['parameters'].nodeCredentialType).toBe('anthropicApi');
      expect(h['credentials']).toEqual({ anthropicApi: { id: '', name: CREDENCIAL_ANTHROPIC } });
      expect(h['parameters'].headerParameters.parameters).toEqual([{ name: 'anthropic-version', value: '2023-06-01' }]);
      expect(h['onError']).toBe('continueRegularOutput');
      expect(h['parameters'].options.timeout).toBe(nodo(GEMINI, l.nodo)['parameters'].options.timeout);
    }
  });
  it('el código de los dos Code es el del módulo, tal cual, y no usa globales que n8n no tiene', () => {
    for (const l of LLAMADAS_AL_MODELO) {
      expect(nodo(CLAUDE, nombrePreparar(l.nodo))['parameters'].jsCode).toBe(codigoDePreparar(l.campo));
      expect(nodo(CLAUDE, l.nodo)['parameters'].jsCode).toBe(codigoDeRespuesta());
    }
    expect(FUENTE_PROVEEDOR.replace(/^\s*\/\/.*$/gm, '')).not.toMatch(/\b(require|Buffer|process|URL|crypto|fetch|atob|btoa)\b/);
  });
  it('de punta a punta con los nodos reales: el pedido sale del cuerpo del turno y la respuesta vuelve con la forma de Gemini', () => {
    const l = LLAMADAS_AL_MODELO[0]!;
    const [salida] = ejecutar(nodo(CLAUDE, nombrePreparar(l.nodo))['parameters'].jsCode, [{ cuerpoModelo: CUERPO, modelo: 'claude-haiku-5-5', otro: 1 }]);
    const pedido = salida!['pedidoModelo'] as J;
    expect(pedido['model']).toBe('claude-haiku-5-5');
    expect(pedido['tool_choice']).toBeDefined();
    const [resp] = ejecutar(nodo(CLAUDE, l.nodo)['parameters'].jsCode, [{ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input: { mensaje: 'Hola' } }] }]);
    expect(JSON.parse((resp!['candidates'] as J[])[0]!['content'].parts[0].text)).toEqual({ mensaje: 'Hola' });
    const [reint] = ejecutar(nodo(CLAUDE, nombrePreparar('Reintentar el modelo'))['parameters'].jsCode, [{ cuerpoReintento: CUERPO, modelo: 'claude-haiku-5-5' }]);
    expect((reint!['pedidoModelo'] as J)['messages']).toHaveLength(3);
  });
  it('la guardia del módulo da vacío con los dos proveedores', () => {
    expect(hallazgosDelModelo(CLAUDE)).toEqual([]);
    expect(hallazgosDelModelo(GEMINI)).toEqual([]);
  });
  it('injertar dos veces, o sobre un flujo sin la llamada a Gemini, lanza', () => {
    expect(() => injertarModeloClaude(clonar(CLAUDE))).toThrow(/no es la llamada HTTP a Gemini/);
    expect(() => injertarModeloClaude({ nodes: [], connections: {} })).toThrow(/no tiene/);
  });
});

describe('el id de modelo', () => {
  it('Claude se reconoce; uno de otra familia o con forma peligrosa se rechaza', () => {
    expect(esModeloClaude('claude-haiku-5-5')).toBe(true);
    expect(esModeloClaude('gemini-3.5-flash-lite')).toBe(false);
    expect(ID_DE_MODELO.test('gemini-3.5-flash-lite')).toBe(true);
    for (const malo of ['claude-', 'Claude-haiku', 'claude haiku', 'gpt-5', "claude-x'; drop", '']) expect(ID_DE_MODELO.test(malo), malo).toBe(false);
  });
});

describe('la guardia: la clave de un proveedor no va al anfitrión del otro', () => {
  const mal = (cambia: (f: J) => void): string[] => { const f = clonar(CLAUDE); cambia(f); return hallazgosDelModelo(f); };
  it('anthropicApi hacia Gemini, googlePalmApi hacia Anthropic y anthropicApi hacia Graph se rechazan', () => {
    expect(mal((f) => { nodo(f, 'Reintentar el modelo (Anthropic)')['parameters'].url = 'https://generativelanguage.googleapis.com/v1beta/models/x:generateContent'; }).join('\n')).toMatch(/solo va a api\.anthropic\.com|URL fija|anthropicApi hacia/);
    expect(mal((f) => { const n = nodo(f, 'Llamar al modelo (Anthropic)'); n['credentials'] = { googlePalmApi: { id: '', name: 'x' } }; n['parameters'].nodeCredentialType = 'googlePalmApi'; }).join('\n')).toMatch(/otro proveedor/);
    expect(mal((f) => { nodo(f, 'Obtener URL del medio (general)')['credentials'] = { ...nodo(f, 'Obtener URL del medio (general)')['credentials'], anthropicApi: { id: '', name: 'x' } }; }).join('\n')).toMatch(/solo va a api\.anthropic\.com/);
    const gem = clonar(GEMINI); nodo(gem, 'Llamar al modelo')['credentials'] = { anthropicApi: { id: '', name: 'x' } };
    expect(hallazgosDelModelo(gem).join('\n')).toMatch(/solo va a api\.anthropic\.com/);
  });
  it('la cadena alterada o incompleta se rechaza', () => {
    expect(mal((f) => { nodo(f, nombrePreparar('Llamar al modelo'))['parameters'].jsCode += '\n// editado'; }).join('\n')).toMatch(/no es el nodo común/);
    expect(mal((f) => { nodo(f, 'Llamar al modelo')['parameters'].jsCode += '\n// editado'; }).join('\n')).toMatch(/no es el nodo común de la respuesta/);
    expect(mal((f) => { delete nodo(f, 'Llamar al modelo (Anthropic)')['onError']; }).join('\n')).toMatch(/Continue on Fail/);
    expect(mal((f) => { nodo(f, 'Llamar al modelo (Anthropic)')['parameters'].headerParameters.parameters = []; }).join('\n')).toMatch(/anthropic-version/);
    expect(mal((f) => { nodo(f, 'Llamar al modelo (Anthropic)')['parameters'].url = 'https://api.anthropic.com/v1/messages?x=1'; }).join('\n')).toMatch(/URL fija/);
    expect(mal((f) => { f['nodes'] = f['nodes'].filter((n: J) => n['name'] !== nombrePreparar('Llamar al modelo')); }).join('\n')).toMatch(/incompleta/);
    expect(mal((f) => { nodo(f, 'Llamar al modelo (Anthropic)')['credentials'] = { anthropicApi: { id: 'ABC', name: 'x' } }; }).join('\n')).toMatch(/por nombre y con id vacío/);
  });
});


describe('las guardias de entrega no toman la llamada a Anthropic por un envío de WhatsApp (15/12/2026)', () => {
  const llamada = (): J => ({ name: 'Llamar al modelo (Anthropic)', type: 'n8n-nodes-base.httpRequest', parameters: { method: 'POST', url: URL_ANTHROPIC } });
  it('se reconoce por nombre, tipo, método y URL exacta', () => {
    expect(esNodoModeloAnthropic(llamada())).toBe(true);
    expect(esNodoModeloAnthropic({ ...llamada(), name: 'Reintentar el modelo (Anthropic)' })).toBe(true);
  });
  it('NIEGA: un envío a Graph con ese nombre, otra URL, otro método u otro nombre siguen siendo envíos', () => {
    const graph = clonar(llamada()); graph['parameters'].url = 'https://graph.facebook.com/v26.0/123/messages';
    expect(esNodoModeloAnthropic(graph)).toBe(false);
    const parecida = clonar(llamada()); parecida['parameters'].url = URL_ANTHROPIC + '/../x/messages';
    expect(esNodoModeloAnthropic(parecida)).toBe(false);
    const get = clonar(llamada()); get['parameters'].method = 'GET';
    expect(esNodoModeloAnthropic(get)).toBe(false);
    expect(esNodoModeloAnthropic({ ...llamada(), name: 'Enviar a WhatsApp' })).toBe(false);
    expect(esNodoModeloAnthropic(null)).toBe(false);
  });
});
