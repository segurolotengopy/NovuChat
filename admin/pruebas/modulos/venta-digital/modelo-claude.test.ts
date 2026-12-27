/**
 * LA OPCIÓN `modelo` DEL ARMADOR COMÚN DE VENTA DIGITAL (`Flujos/src/modulos/venta-digital/construir-venta.mjs`, 17/12/2026): «Conversar con el modelo» con Claude (Anthropic)
 * en vez de Gemini, con la cadena común del core (`Flujos/src/core/modelo/modelo.mjs`, la misma del chat de NovuChat).
 *
 * Qué se prueba, y cada cosa con su contraprueba:
 *  1. Con la opción: +2 nodos por variante, Claude con el id pedido FIJO en el código, la caché del prompt SOLO en el bloque estable del sistema, la credencial por NOMBRE
 *     (id vacío), los reintentos del nodo de Gemini, y una respuesta con la MISMA forma que leen «Armar avisos» y «Armar mensajes» (`cnJsonDeGemini`, del `_comun.js` real).
 *  2. Sin la opción: el flujo no cambia ni un byte (y los `construir.mjs --verificar` de los dos clientes del armador salen 0).
 *  3. La guardia: con la opción admite `api.anthropic.com` solo en su nodo y con la URL exacta, y solo la credencial pedida; sin la opción rechaza el anfitrión y la credencial.
 * Los flujos de partida son los JSON VERSIONADOS de los dos clientes del armador (llevan la llamada a Gemini). Mensajes por conversación: 0.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ejecutar } from '../../lib/flujo';
import { entornoDelEmulador } from '../../core/entorno-del-hijo.ts';
// @ts-expect-error módulo .mjs sin tipos
import { aplicarModeloDeVenta, CORTE_DEL_SISTEMA, crearArmadorDeVenta, NODOS_QUE_SUMA_EL_MODELO, opcionesDelModeloClaude } from '../../../../Flujos/src/modulos/venta-digital/construir-venta.mjs';
import { codigoDePreparar, esNodoModeloAnthropic, hallazgosDelModelo, URL_ANTHROPIC } from '../../../../Flujos/src/core/modelo/modelo.mjs';
import { sinControlDeRespaldo } from '../../../../Flujos/src/core/modelo/control-de-respaldo.mjs';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = Record<string, any>;
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const clonar = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const leer = (ruta: string): J => JSON.parse(readFileSync(join(RAIZ, ruta), 'utf8')) as J;
const nodo = (f: J, n: string): J => (f['nodes'] as J[]).find((x) => x['name'] === n) as J;

const MODELO = { proveedor: 'anthropic', id: 'claude-haiku-5-5', credencial: 'Anthropic NovuChat' };
const LLAMADA = 'Conversar con el modelo';
const PREPARAR = 'Preparar pedido (Conversar con el modelo)';
const HTTP = 'Conversar con el modelo (Anthropic)';
// Los flujos de PARTIDA (con la llamada a Gemini): Casa Bermejo (18/12/2026) y Walisuma (20/12/2026) ya encienden la opción (Haiku 5.5, orden de Andres), así que sus JSON versionados ya no son una partida.
// La partida de Walisuma se RECONSTRUYE del propio JSON versionado: se quitan los 2 nodos de Anthropic y vuelve la llamada HTTP a Gemini de la plantilla (`aGemini`). Queda en `TODOS` para «sin la opción nada cambia».
const WALISUMA = ['Flujos/clientes/walisuma/walisuma.json', 'Flujos/clientes/walisuma/walisuma.prueba.json'];
const FLUJOS = WALISUMA;
const BERMEJO = ['Flujos/clientes/casa-bermejo/casa-bermejo.json', 'Flujos/clientes/casa-bermejo/casa-bermejo.prueba.json'];
const TODOS = [...BERMEJO, ...WALISUMA];
const PLANTILLA_WALISUMA = leer('Flujos/clientes/walisuma/flujo.plantilla.json');
/** El flujo de Walisuma con la llamada a Gemini de antes de la orden del 20/12/2026: lo versionado sin los 2 nodos de Claude y con el nodo HTTP de la plantilla. */
const aGemini = (conClaude: J): J => {
  const f = clonar(conClaude);
  const http = clonar(nodo(PLANTILLA_WALISUMA, LLAMADA));
  http['credentials'] = { googlePalmApi: { id: '', name: 'REEMPLAZAR_CREDENCIAL_GEMINI' } };
  const quitar = new Set([PREPARAR, HTTP]);
  f['nodes'] = (f['nodes'] as J[]).filter((n) => !quitar.has(n['name'])).map((n) => (n['name'] === LLAMADA ? http : n));
  for (const q of quitar) delete f['connections'][q];
  for (const de of Object.keys(f['connections'])) for (const salida of f['connections'][de].main as J[][]) for (const e of salida) if (e['node'] === PREPARAR) e['node'] = LLAMADA;
  return f;
};
const variante = (ruta: string) => (/\.prueba\.json$/.test(ruta) ? 'prueba' : 'produccion');

// La lectura REAL de la respuesta en «Armar avisos» y «Armar mensajes»: `cnTextoDeGemini` y `cnJsonDeGemini` del `_comun.js` del módulo, tal cual.
const COMUN = readFileSync(join(RAIZ, 'Flujos/src/modulos/venta-digital/nodos/_comun.js'), 'utf8');
const fuenteDe = (nombre: string): string => {
  const m = new RegExp(`\\nfunction ${nombre}\\([\\s\\S]*?\\n\\}\\n`).exec(COMUN);
  if (!m) throw new Error(`no está ${nombre} en _comun.js`);
  return m[0];
};
const LECTURA = ejecutar(`${fuenteDe('cnTextoDeGemini')}\n${fuenteDe('cnJsonDeGemini')}\nreturn [{ json: { cnJsonDeGemini } }];`, [{}])[0] as unknown as { cnJsonDeGemini: (j: unknown) => J | null };

// El cuerpo con forma de Gemini que arma «Decidir turno» (`vdCuerpoModelo` / `vxCuerpoModelo`): voz estable + «AHORA: …» y lo del turno.
const VOZ = 'Eres el asistente virtual de la tienda. Reglas de la conversación.';
const TURNO = `${CORTE_DEL_SISTEMA}lunes 14 de diciembre de 2026, 10:00.\n\nPEDIDO ACTUAL (lo calculó el sistema): vacío\n\nCATÁLOGO (id|nombre|precio en Bs; solo estas piezas se venden):\nA1|Pieza|100`;
const CUERPO = {
  systemInstruction: { parts: [{ text: VOZ + TURNO }] },
  contents: [{ role: 'user', parts: [{ text: '<<<hola>>>' }] }],
  generationConfig: { temperature: 0.4, maxOutputTokens: 900, responseMimeType: 'application/json', responseSchema: { type: 'OBJECT', properties: { texto: { type: 'STRING' }, quiereHablar: { type: 'BOOLEAN' } }, required: ['texto', 'quiereHablar'] } },
};

describe('con la opción `modelo`: la conversación va a Claude', () => {
  for (const ruta of FLUJOS) {
    const gemini = aGemini(leer(ruta));
    const claude = aplicarModeloDeVenta(clonar(gemini), MODELO, variante(ruta)) as J;
    it(`${ruta}: suma EXACTAMENTE ${NODOS_QUE_SUMA_EL_MODELO} nodos y el resto queda igual`, () => {
      expect(NODOS_QUE_SUMA_EL_MODELO).toBe(2);
      expect(claude['nodes'].length).toBe(gemini['nodes'].length + 2);
      const nuevos = (claude['nodes'] as J[]).map((n) => n['name']).filter((n: string) => !(gemini['nodes'] as J[]).some((g) => g['name'] === n));
      expect(nuevos.sort()).toEqual([HTTP, PREPARAR].sort());
      for (const g of gemini['nodes'] as J[]) if (g['name'] !== LLAMADA) expect(nodo(claude, g['name']), g['name']).toEqual(g);
      // Las salidas de «Conversar con el modelo» son las de siempre; su única entrada es la llamada a Anthropic.
      expect(claude['connections'][LLAMADA]).toEqual(gemini['connections'][LLAMADA]);
      const desdeLaPuerta = (f: J) => (f['connections']['¿Conversar con el modelo?'].main[0] as J[]).map((e) => e['node']);
      expect(desdeLaPuerta(claude)).toEqual(desdeLaPuerta(gemini).map((n: string) => (n === LLAMADA ? PREPARAR : n)));
      expect(claude['connections'][PREPARAR].main[0][0].node).toBe(HTTP);
      expect(claude['connections'][HTTP].main[0][0].node).toBe(LLAMADA);
    });
    it(`${ruta}: la llamada es un POST a Anthropic con la credencial por NOMBRE (id vacío), la versión de la API, Continue on Fail y los reintentos de antes`, () => {
      const h = nodo(claude, HTTP);
      const g = nodo(gemini, LLAMADA);
      expect(h['parameters'].url).toBe(URL_ANTHROPIC);
      expect(h['parameters'].method).toBe('POST');
      expect(h['credentials']).toEqual({ anthropicApi: { id: '', name: 'Anthropic NovuChat' } });
      expect(h['parameters'].headerParameters.parameters).toEqual([{ name: 'anthropic-version', value: '2023-06-01' }]);
      expect(h['onError']).toBe('continueRegularOutput');
      expect(h['parameters'].options.timeout).toBe(g['parameters'].options.timeout);
      for (const k of ['retryOnFail', 'maxTries', 'waitBetweenTries']) expect(h[k], k).toBe(g[k]);
      expect(esNodoModeloAnthropic(h)).toBe(true);
      // Nunca una clave en el JSON: la credencial va solo por nombre (la clave la guarda n8n).
      expect(JSON.stringify(claude)).not.toMatch(/sk-ant|"x-api-key"\s*:|"value":\s*"sk-/i);
    });
    it(`${ruta}: la guardia común de la cadena da vacío con las mismas opciones`, () => {
      expect(hallazgosDelModelo(claude, opcionesDelModeloClaude(MODELO, variante(ruta)))).toEqual([]);
    });
  }

  const claude = aplicarModeloDeVenta(clonar(aGemini(leer(FLUJOS[0]!))), MODELO) as J;
  it('el pedido: el id de Claude FIJO (no el de Gemini del ítem), la herramienta forzada y la caché SOLO en el bloque estable del sistema', () => {
    const [salida] = ejecutar(nodo(claude, PREPARAR)['parameters'].jsCode, [{ cuerpoModelo: CUERPO, modelo: 'gemini-3.5-flash-lite', llamarModelo: true }]);
    const pedido = salida!['pedidoModelo'] as J;
    expect(pedido['model']).toBe('claude-haiku-5-5');
    expect(pedido['max_tokens']).toBe(900);
    expect(pedido['temperature']).toBeUndefined();
    expect(pedido['tool_choice']).toEqual({ type: 'tool', name: 'responder' });
    expect(pedido['system']).toEqual([
      { type: 'text', text: VOZ, cache_control: { type: 'ephemeral' } },
      { type: 'text', text: TURNO },
    ]);
    // El modelo lee el mismo texto, letra por letra.
    expect((pedido['system'] as J[]).map((b) => b['text']).join('')).toBe(CUERPO.systemInstruction.parts[0]!.text);
    expect(pedido['messages']).toEqual([{ role: 'user', content: [{ type: 'text', text: '<<<hola>>>' }] }]);
  });
  it('sin el corte en el sistema, todo el sistema lleva la marca (como en el chat): nunca se pierde la caché ni el texto', () => {
    const sinCorte = { ...CUERPO, systemInstruction: { parts: [{ text: VOZ }] } };
    const [salida] = ejecutar(nodo(claude, PREPARAR)['parameters'].jsCode, [{ cuerpoModelo: sinCorte }]);
    expect((salida!['pedidoModelo'] as J)['system']).toEqual([{ type: 'text', text: VOZ, cache_control: { type: 'ephemeral' } }]);
  });
  it('la respuesta tiene la forma de Gemini y la lee `cnJsonDeGemini` (lo que usan «Armar avisos» y «Armar mensajes»); un error sale como `{ error }`', () => {
    const resp = { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input: { texto: 'Hola, ¿qué pieza busca?', quiereHablar: false } }] };
    const [salida] = ejecutar(nodo(claude, LLAMADA)['parameters'].jsCode, [resp]);
    expect((salida!['candidates'] as J[])[0]!['content'].parts[0].text).toBe(JSON.stringify(resp.content[0]!.input));
    expect(LECTURA.cnJsonDeGemini(salida)).toEqual({ texto: 'Hola, ¿qué pieza busca?', quiereHablar: false });
    // Paridad: la misma respuesta de Gemini se lee igual.
    expect(LECTURA.cnJsonDeGemini({ candidates: [{ content: { parts: [{ text: JSON.stringify(resp.content[0]!.input) }] } }] })).toEqual(LECTURA.cnJsonDeGemini(salida));
    const [error] = ejecutar(nodo(claude, LLAMADA)['parameters'].jsCode, [{ error: { message: 'overloaded', httpCode: '529' } }]);
    expect(error!['error']).toBeDefined();
    expect(LECTURA.cnJsonDeGemini(error)).toBeNull();
  });
  it('la credencial de la prueba es `credencialPrueba` si se declara', () => {
    const f = aplicarModeloDeVenta(clonar(aGemini(leer(FLUJOS[1]!))), { ...MODELO, credencialPrueba: 'Anthropic NovuChat prueba' }, 'prueba') as J;
    expect(nodo(f, HTTP)['credentials']).toEqual({ anthropicApi: { id: '', name: 'Anthropic NovuChat prueba' } });
  });
  it('injertar dos veces lanza', () => {
    expect(() => aplicarModeloDeVenta(clonar(claude), MODELO)).toThrow(/no es la llamada HTTP a Gemini/);
  });
});

describe('Casa Bermejo con la opción encendida (18/12/2026): el JSON versionado lleva la cadena común de Claude, completa y con la credencial por nombre', () => {
  for (const ruta of BERMEJO) {
    const f = leer(ruta);
    it(`${ruta}: Claude Haiku 5.5, +2 nodos sobre los 76 y 70 de antes (72 y 66 más los 4 de la ráfaga, tramo 3b), y la guardia común no halla nada`, () => {
      expect((f['nodes'] as J[]).length).toBe(variante(ruta) === 'prueba' ? 82 : 90);   // +7 el control de respaldo encendido (26/12/2026); +2 la ficha vigente del anuncio en producción (24/12/2026); +1 «Traer catálogo del otro mercado» (19/12/2026, excepción autorizada por Andres)
      expect(nodo(f, LLAMADA)['type']).toBe('n8n-nodes-base.code');
      expect(nodo(f, HTTP)['parameters'].url).toBe(URL_ANTHROPIC);
      expect(nodo(f, HTTP)['credentials']).toEqual({ anthropicApi: { id: '', name: 'Anthropic NovuChat' } });
      // La guardia de la cadena de Claude se mide sin el control (como en el armador); el control tiene la suya.
      expect(hallazgosDelModelo(sinControlDeRespaldo(f as never), opcionesDelModeloClaude(MODELO, variante(ruta)))).toEqual([]);
      expect(String(nodo(f, PREPARAR)['parameters'].jsCode)).toContain('"claude-haiku-5-5"');
    });
    it(`${ruta}: NEGADO: con otra credencial la guardia lo rechaza`, () => {
      const otra = clonar(f);
      nodo(otra, HTTP)['credentials'] = { anthropicApi: { id: '', name: 'Otra credencial' } };
      expect(hallazgosDelModelo(otra, opcionesDelModeloClaude(MODELO, variante(ruta))).join('\n')).toMatch(/no es la pedida/);
    });
  }
});

describe('Walisuma con la opción encendida (20/12/2026, orden de Andres): el JSON versionado lleva Claude Haiku 5.5 con reintento y la credencial por nombre', () => {
  for (const ruta of WALISUMA) {
    const f = leer(ruta);
    it(`${ruta}: ${variante(ruta) === 'prueba' ? 81 : 89} nodos (con los 2 de la cadena de Claude), Claude Haiku 5.5 y la guardia común no halla nada`, () => {
      expect((f['nodes'] as J[]).length).toBe(variante(ruta) === 'prueba' ? 81 : 89); // producción: +2 la ficha vigente del anuncio (23/12/2026); +7 el control de respaldo encendido (27/12/2026)
      expect(nodo(f, LLAMADA)['type']).toBe('n8n-nodes-base.code');
      expect(nodo(f, HTTP)['parameters'].url).toBe(URL_ANTHROPIC);
      // La guardia de la cadena de Claude se mide sin el control (como en el armador); el control tiene la suya.
      expect(hallazgosDelModelo(sinControlDeRespaldo(f as never), opcionesDelModeloClaude(MODELO, variante(ruta)))).toEqual([]);
      expect(String(nodo(f, PREPARAR)['parameters'].jsCode)).toContain('"claude-haiku-5-5"');
    });
    it(`${ruta}: el nodo de Anthropic reintenta 2 veces con 1000 ms y la credencial va por NOMBRE con id vacío`, () => {
      const h = nodo(f, HTTP);
      expect(h['retryOnFail']).toBe(true);
      expect(h['maxTries']).toBe(2);
      expect(h['waitBetweenTries']).toBe(1000);
      expect(h['credentials']).toEqual({ anthropicApi: { id: '', name: 'Anthropic NovuChat' } });
      expect(h['onError']).toBe('continueRegularOutput');
      expect(JSON.stringify(f)).not.toMatch(/sk-ant|"x-api-key"\s*:/i);
    });
    it(`${ruta}: NEGADO: con otra credencial la guardia lo rechaza`, () => {
      const otra = clonar(f);
      nodo(otra, HTTP)['credentials'] = { anthropicApi: { id: 'abc', name: 'Otra credencial' } };
      expect(hallazgosDelModelo(otra, opcionesDelModeloClaude(MODELO, variante(ruta))).join('\n')).toMatch(/no es la pedida|id vacío/);
    });
  }
  it('la plantilla de Walisuma reintenta la llamada a Gemini 2 veces con 1000 ms (el nodo de Anthropic lo hereda)', () => {
    const g = nodo(PLANTILLA_WALISUMA, LLAMADA);
    expect([g['retryOnFail'], g['maxTries'], g['waitBetweenTries']]).toEqual([true, 2, 1000]);
  });
});

describe('sin la opción `modelo`: nada cambia', () => {
  for (const ruta of TODOS) {
    it(`${ruta}: \`null\`, \`undefined\` o \`false\` devuelven el flujo byte a byte`, () => {
      const texto = readFileSync(join(RAIZ, ruta), 'utf8');
      for (const apagada of [null, undefined, false]) expect(JSON.stringify(aplicarModeloDeVenta(JSON.parse(texto), apagada), null, 2) + '\n').toBe(texto);
    });
  }
  it('el código que prepara sin opciones es el del chat (sin id fijo ni corte)', () => {
    expect(codigoDePreparar('cuerpoModelo')).not.toMatch(/mdSistemaEnDos|claude-/);
    expect(codigoDePreparar('cuerpoModelo', {})).toBe(codigoDePreparar('cuerpoModelo'));
  });
  for (const cliente of ['casa-bermejo', 'walisuma']) {
    it(`${cliente}: \`construir.mjs --verificar\` sale 0 (lo versionado es lo que arma el armador sin la opción)`, () => {
      const r = spawnSync(process.execPath, [join(RAIZ, `Flujos/clientes/${cliente}/construir.mjs`), '--verificar'], { encoding: 'utf8', env: entornoDelEmulador(process.env['FIRESTORE_EMULATOR_HOST']) });
      expect(r.status, r.stderr || r.stdout).toBe(0);
    });
  }
});

// ------------------------------------------------------------------------------ la guardia del armador
type M = Record<string, unknown>;
const manifiesto = (cambios: M = {}): M => ({
  tenant: 'comercio-de-prueba', nombreComercio: 'Comercio de Prueba', carpeta: '/ruta/que/no/se/lee', archivoDeDatos: '/ruta/que/no/se/lee/datos.json',
  flujos: { produccion: 'flujo.json', prueba: 'flujo.prueba.json' }, topeDeNodos: 200,
  config: { plantilla: 'flujo.plantilla.json', raiz: '../..', librerias: [], comun: [], paquetes: {}, variantes: [] },
  formasConfig: {}, credenciales: ['ingesta', 'graph'], camposObligatorios: [], clavesExigidas: {},
  reporteSaliente: "={{ JSON.stringify({ evento: 'no_contactar', reglaCobro: 2 }) }}", decisionDeAvisos: 'decidirAviso',
  anfitrionesExtra: [], conMarcadorExtra: [], libresEnPruebaExtra: [],
  publicacion: { aprobadas: ['plantillaA'], umbralPositivo: { clave: 'umbral', pendiente: 'pendiente' } },
  crm: null, rafaga: null, enmascarado: null,
  ...cambios,
});
// Solo los hallazgos de esta opción (el manifiesto de mentira no describe el resto del flujo real).
const DEL_MODELO = /Anthropic|anthropic|Conversar con el modelo|^modelo:/;
const delModelo = (h: string[]) => h.filter((x) => DEL_MODELO.test(x));

describe('la guardia del armador', () => {
  const con = crearArmadorDeVenta(manifiesto({ modelo: MODELO }));
  const sin = crearArmadorDeVenta(manifiesto());
  // El manifiesto de mentira no pide el control de respaldo: el flujo de partida va sin él.
  const gemini = aGemini(sinControlDeRespaldo(leer(FLUJOS[0]!) as never) as never);
  const claude = aplicarModeloDeVenta(clonar(gemini), MODELO) as J;

  it('con la opción: el flujo con Claude pasa; sin la opción: el de Gemini pasa', () => {
    expect(delModelo(con.guardias('produccion', claude))).toEqual([]);
    expect(delModelo(sin.guardias('produccion', gemini))).toEqual([]);
  });
  it('sin la opción, el flujo con Claude se rechaza: el anfitrión, la credencial y la llamada', () => {
    const h = delModelo(sin.guardias('produccion', claude)).join('\n');
    expect(h).toMatch(/«Conversar con el modelo» no llama a Gemini/);
    expect(h).toMatch(/«Conversar con el modelo \(Anthropic\)» llama a un anfitrión fuera de la lista/);
    expect(h).toMatch(/usa una credencial anthropicApi y el manifiesto no pide la opción «modelo»/);
    expect(sin.anfitrionPermitido(URL_ANTHROPIC, HTTP)).toBe(false);
  });
  it('con la opción, el anfitrión de Anthropic vale SOLO en su nodo y SOLO con la URL exacta', () => {
    expect(con.anfitrionPermitido(URL_ANTHROPIC, HTTP)).toBe(true);
    expect(con.anfitrionPermitido(URL_ANTHROPIC, 'Otro nodo')).toBe(false);
    expect(con.anfitrionPermitido('https://api.anthropic.com/v1/complete', HTTP)).toBe(false);
    expect(con.anfitrionPermitido('https://api.anthropic.com.otro.example/v1/messages', HTTP)).toBe(false);
    const otro = clonar(claude);
    otro['nodes'].push({ ...clonar(nodo(claude, HTTP)), name: 'Otra llamada', id: 'otra' });
    const h = (con.guardias('produccion', otro) as string[]).filter((x) => /Otra llamada/.test(x)).join('\n');
    expect(h).toMatch(/«Otra llamada» llama a un anfitrión fuera de la lista/);
    expect(h).toMatch(/«Otra llamada» usa una credencial anthropicApi: solo la lleva «Conversar con el modelo \(Anthropic\)»/);
  });
  it('con la opción, una credencial que no es la pedida se rechaza', () => {
    const otra = clonar(claude);
    nodo(otra, HTTP)['credentials'] = { anthropicApi: { id: '', name: 'Otra credencial' } };
    expect(delModelo(con.guardias('produccion', otra)).join('\n')).toMatch(/usa una credencial anthropicApi que no es la pedida/);
    const conId = clonar(claude);
    nodo(conId, HTTP)['credentials'] = { anthropicApi: { id: 'abc123', name: 'Anthropic NovuChat' } };
    expect(delModelo(con.guardias('produccion', conId)).join('\n')).toMatch(/por nombre y con id vacío/);
  });
  it('con la opción, la URL cambiada o el código que prepara editado se rechazan; y el flujo de Gemini (sin injertar) también', () => {
    const url = clonar(claude);
    nodo(url, HTTP)['parameters'].url = 'https://api.anthropic.com/v1/complete';
    expect(delModelo(con.guardias('produccion', url)).join('\n')).toMatch(/tiene que ser un POST a https:\/\/api\.anthropic\.com\/v1\/messages|URL fija/);
    const codigo = clonar(claude);
    nodo(codigo, PREPARAR)['parameters'].jsCode += '\n// editado';
    expect(delModelo(con.guardias('produccion', codigo)).join('\n')).toMatch(/no es el nodo común/);
    expect(delModelo(con.guardias('produccion', gemini)).join('\n')).toMatch(/la opción «modelo» pide Claude y «Conversar con el modelo» sigue llamando a Gemini/);
  });
  it('la opción mal formada lanza: otro proveedor, otro id, una clave o un marcador en vez del nombre, o una clave de más', () => {
    const clave = ['sk', 'ant', 'x'.repeat(24)].join('-');
    for (const malo of [
      { ...MODELO, proveedor: 'gemini' }, { ...MODELO, id: 'gemini-3.5-flash-lite' }, { ...MODELO, id: "claude-x'; drop" },
      { ...MODELO, credencial: clave }, { ...MODELO, credencial: 'REEMPLAZAR_CREDENCIAL_ANTHROPIC' }, { ...MODELO, credencial: '' },
      { ...MODELO, credencialPrueba: clave }, { ...MODELO, apiKey: 'x' }, 'claude-haiku-5-5',
    ]) expect(() => crearArmadorDeVenta(manifiesto({ modelo: malo })), JSON.stringify(malo)).toThrow(/«modelo» tiene que ser null/);
    expect(() => crearArmadorDeVenta(manifiesto({ modelo: null }))).not.toThrow();
  });
});
