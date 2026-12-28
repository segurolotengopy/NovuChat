/**
 * LA RÁFAGA — el injerto (`Flujos/src/core/rafaga/rafaga.mjs`) sobre un flujo SINTÉTICO (en el PR A ningún flujo real la lleva).
 *
 * Forma: ancla → ¿Esperar ráfaga? ─sí→ Esperar ráfaga → Consultar ráfaga → Agrupar ráfaga → destino, y ¿Esperar ráfaga? ─no→ destino.
 * Se prueba negando: sin ancla, sin destino, enlace inexistente, nombres repetidos, «Reportar mensaje (entrante)» que no corre antes, Continue on Fail
 * fuera del HTTP, tiempo mayor de 3000 ms, más de un reintento, credencial o URL cambiadas, código alterado, destinos que no coinciden; y que `quitar` devuelve el
 * flujo exacto (idempotencia que el ensamblador necesita).
 */
import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RAIZ_FLUJOS } from '../../scripts/ensamblar-flujo.mjs';
import { correr } from '../lib/flujo';
import { cablearBellido, cablearWalisuma } from './rafaga-cableado';
import {
  ANCLA_REPORTE, NODO_RAFAGA_AGRUPAR, NODO_RAFAGA_CONSULTAR, NODO_RAFAGA_ESPERAR, NODO_RAFAGA_SI, NODOS_DE_LA_RAFAGA, TIMEOUT_RAFAGA_MS,
  NORMALIZADORES_VERIFICADOS, codigoDeLaRafaga, emisionesDelCodigo, hallazgosDeLaRafaga, huellaDe, injertarRafaga, quitarRafaga,
} from '../../../Flujos/src/core/rafaga/rafaga.mjs';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Flujo = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Nodo = any;

/** Un normalizador que EMITE los campos (los comunes, `texto` y los nombres raros de las pruebas de `campos`): la ráfaga verifica el código del productor. */
const NORMALIZADOR_SINTETICO = "return [{ json: { tipo: 'text', mensajeId: 'x', from: '1', phoneNumberId: '2', userInput: 't', texto: 't', idEntrante: 'x', textoLimpio: 't', clase: 'text', telefono: '1', numeroId: '2', esComprobante: false, eleccion: '' } }];";
const URL_SERVIDOR = 'https://us-east1-novuchat-demo.cloudfunctions.net/configuracionFlujo';
const un = (name: string, position: [number, number], extra: Record<string, unknown> = {}): Nodo => ({ id: name, name, type: 'n8n-nodes-base.set', typeVersion: 3, position, parameters: {}, ...extra });
const enl = (...nombres: string[]) => ({ main: [nombres.map((node) => ({ node, type: 'main', index: 0 }))] });

/** Un flujo mínimo con la forma de los reales: el reporte del entrante arriba, y la rama del agente más abajo. */
function sinTipos(): Flujo {
  return {
    name: 'sintetico',
    nodes: [
      un('Webhook', [0, 300]),
      un('Normalizar entrada', [240, 300], { type: 'n8n-nodes-base.code', typeVersion: 2, parameters: { jsCode: NORMALIZADOR_SINTETICO } }),
      un('Config del negocio', [480, 300]),
      un('Config base', [480, 100]),
      {
        id: 'traer', name: 'Traer configuración', type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, position: [240, 100], onError: 'continueRegularOutput',
        credentials: { httpHeaderAuth: { id: '', name: 'REEMPLAZAR_credencial_ingesta' } },
        parameters: { method: 'POST', url: URL_SERVIDOR, authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', sendHeaders: true, headerParameters: { parameters: [{ name: 'X-NovuChat-Numero', value: '={{ $json.phoneNumberId }}' }] } },
      },
      un('Reportar mensaje (entrante)', [960, 100]),
      un('¿Atención normal?', [960, 300]),
      un('Agente', [1200, 400], { parameters: { texto: "={{ $('Agrupar ráfaga').first().json.textoDelTurno }}" } }),
    ],
    connections: {
      Webhook: enl('Normalizar entrada'),
      'Normalizar entrada': enl('Config base', 'Reportar mensaje (entrante)'),
      'Config base': enl('Config del negocio'),
      'Config del negocio': enl('¿Atención normal?'),
      '¿Atención normal?': enl('Agente'),
    },
  };
}
/**
 * Como los flujos reales de los demos, el item del ancla sale del normalizador por nodos que LO DEJAN PASAR (IF, Switch, Filter, Wait, NoOp): aquí las dos
 * configuraciones y el ancla son NoOp / IF. Un Code, un Set o un HTTP en ese camino exige `fuente` (lista blanca; ver «con un Code o un HTTP» abajo).
 */
function sintetico(): Flujo {
  const f = sinTipos();
  for (const n of ['Config del negocio', 'Config base']) nodo(f, n).type = 'n8n-nodes-base.noOp';
  nodo(f, '¿Atención normal?').type = 'n8n-nodes-base.if';
  return f;
}
/**
 * El injerto con lo OBLIGATORIO resuelto: el consumidor sintético («Agente» lee `textoDelTurno`) y `campos.texto` explícito (`userInput`, el del normalizador sintético).
 * Las pruebas que niegan algo de esto llaman a `injertarRafaga` directamente.
 */
const injertar = (flujo: Flujo, o: Record<string, unknown>): Flujo => injertarRafaga(flujo, { consumidor: 'Agente', ...o, campos: { texto: 'userInput', ...((o.campos as Record<string, string> | undefined) ?? {}) } });
const ANCLA = { nodo: '¿Atención normal?', salida: 0, destino: 'Agente' };
const nodo = (f: Flujo, nombre: string): Nodo => f.nodes.find((n: Nodo) => n.name === nombre);
const armado = (opciones: Record<string, unknown> = {}): Flujo => injertar(sintetico(), { ancla: ANCLA, ...opciones });
const destinos = (f: Flujo, de: string, i = 0): string[] => (((f.connections[de] || {}).main || [])[i] || []).map((e: Nodo) => e.node);

describe('rafaga: la forma', () => {
  it('agrega exactamente los cuatro nodos y los conecta en línea; «no» y «Agrupar» van al destino original', () => {
    const f = armado();
    expect(f.nodes).toHaveLength(sintetico().nodes.length + 4);
    expect(NODOS_DE_LA_RAFAGA.every((n) => nodo(f, n))).toBe(true);
    expect(destinos(f, '¿Atención normal?')).toEqual([NODO_RAFAGA_SI]);
    expect(destinos(f, NODO_RAFAGA_SI, 0)).toEqual([NODO_RAFAGA_ESPERAR]);
    expect(destinos(f, NODO_RAFAGA_SI, 1)).toEqual(['Agente']);
    expect(destinos(f, NODO_RAFAGA_ESPERAR)).toEqual([NODO_RAFAGA_CONSULTAR]);
    expect(destinos(f, NODO_RAFAGA_CONSULTAR)).toEqual([NODO_RAFAGA_AGRUPAR]);
    expect(destinos(f, NODO_RAFAGA_AGRUPAR)).toEqual(['Agente']);
    expect(hallazgosDeLaRafaga(f)).toEqual([]);
  });

  it('tipos y versiones de n8n: IF 2.2, Wait 1.1 (timeInterval, segundos), HTTP 4.2 y Code 2', () => {
    const f = armado();
    expect(nodo(f, NODO_RAFAGA_SI)).toMatchObject({ type: 'n8n-nodes-base.if', typeVersion: 2.2 });
    expect(nodo(f, NODO_RAFAGA_ESPERAR)).toMatchObject({ type: 'n8n-nodes-base.wait', typeVersion: 1.1 });
    expect(nodo(f, NODO_RAFAGA_ESPERAR).parameters).toMatchObject({ resume: 'timeInterval', unit: 'seconds' });
    expect(nodo(f, NODO_RAFAGA_CONSULTAR)).toMatchObject({ type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2 });
    expect(nodo(f, NODO_RAFAGA_AGRUPAR)).toMatchObject({ type: 'n8n-nodes-base.code', typeVersion: 2 });
    expect(nodo(f, NODO_RAFAGA_AGRUPAR).parameters.jsCode).toBe(codigoDeLaRafaga());
  });

  it('la consulta: misma URL y credencial que «Traer configuración», cabecera por número, cuerpo con el idMeta, Continue on Fail y 3000 ms', () => {
    const c = nodo(armado(), NODO_RAFAGA_CONSULTAR);
    expect(c.parameters.url).toBe(URL_SERVIDOR);
    expect(c.credentials).toEqual({ httpHeaderAuth: { id: '', name: 'REEMPLAZAR_credencial_ingesta' } });
    expect(c.onError).toBe('continueRegularOutput');
    expect(c.parameters.options.timeout).toBe(TIMEOUT_RAFAGA_MS);
    expect(TIMEOUT_RAFAGA_MS).toBe(3000);
    expect(c).toMatchObject({ retryOnFail: true, maxTries: 2, waitBetweenTries: 300 }); // H2: un reintento
    expect(c.parameters.headerParameters.parameters[0].name).toBe('X-NovuChat-Numero');
    expect(c.parameters.jsonBody).toContain("rafaga: { v: 1, idMeta: String($('¿Esperar ráfaga?').first().json.mensajeId) }");
  });

  it('Continue on Fail solo en el HTTP', () => {
    const f = armado();
    for (const n of [NODO_RAFAGA_SI, NODO_RAFAGA_ESPERAR, NODO_RAFAGA_AGRUPAR]) expect(nodo(f, n).onError).toBeUndefined();
  });

  it('el diseño del lienzo: los cuatro nodos van más abajo que «Reportar mensaje (entrante)»', () => {
    const f = armado();
    const rep = nodo(f, ANCLA_REPORTE).position[1];
    for (const n of NODOS_DE_LA_RAFAGA) expect(nodo(f, n).position[1]).toBeGreaterThan(rep);
  });
});

describe('rafaga: la condición del IF (la expresión, evaluada)', () => {
  const evaluar = (f: Flujo, ctx: Record<string, unknown>, corrioReporte = true): unknown => {
    const cuerpo = nodo(f, NODO_RAFAGA_SI).parameters.conditions.conditions[0].leftValue.replace(/^=\{\{/, '').replace(/\}\}$/, '').trim();
    const $ = (nombre: string) => ({
      first: () => { if (!(nombre in ctx)) throw new Error(`sin datos de ${nombre}`); return { json: ctx[nombre] }; },
      isExecuted: nombre === ANCLA_REPORTE ? corrioReporte : true,
    });
    return vm.compileFunction(`return (${cuerpo});`, ['$', '$json', 'String'])($, ctx.item, String);
  };
  const item = { tipo: 'text', mensajeId: 'wamid.X', from: '59170000000' };
  const base = { 'Config base': {}, 'Config del negocio': {}, item };

  it('texto, con id y teléfono, reporte corrido y sin apagar → espera', () => {
    expect(evaluar(armado(), base)).toBe(true);
  });
  it('NEGADO: el interruptor apagado en «Config base» (false o "false")', () => {
    for (const v of [false, 'false']) expect(evaluar(armado(), { ...base, 'Config base': { rafagaActiva: v } })).toBe(false);
    expect(evaluar(armado(), { ...base, 'Config base': { rafagaActiva: true } })).toBe(true);
  });
  it('NEGADO: el comercio la apagó en el servidor (rafagaApagada)', () => {
    expect(evaluar(armado(), { ...base, 'Config del negocio': { rafagaApagada: true } })).toBe(false);
  });
  it('NEGADO: audio, imagen, botón o cualquier tipo que no es texto', () => {
    for (const tipo of ['audio', 'image', 'document', 'interactive', 'order', 'sticker']) {
      expect(evaluar(armado(), { ...base, item: { tipo, mensajeId: 'wamid.X', from: '59170000000' } })).toBe(false);
    }
  });
  it('NEGADO: sin mensajeId o sin teléfono', () => {
    expect(evaluar(armado(), { ...base, item: { tipo: 'text', from: '59170000000' } })).toBe(false);
    expect(evaluar(armado(), { ...base, item: { tipo: 'text', mensajeId: 'wamid.X' } })).toBe(false);
  });
  it('NEGADO: «Reportar mensaje (entrante)» no corrió', () => {
    expect(evaluar(armado(), base, false)).toBe(false);
  });
  it('la puerta del flujo se suma y también niega', () => {
    const f = armado({ puerta: "n.esComprobante !== true && n.eleccion === ''" });
    expect(evaluar(f, { ...base, item: { ...item, eleccion: '' } })).toBe(true);
    expect(evaluar(f, { ...base, item: { ...item, esComprobante: true, eleccion: '' } })).toBe(false);
    expect(hallazgosDeLaRafaga(f)).toEqual([]);
    expect(() => armado({ puerta: 'true /* x */' })).toThrow(/una línea/);
  });
  it('I1: una lectura fallida (un nodo sin ejecutar) NO rompe el turno: la condición da false', () => {
    const { 'Config base': _omitido, ...sinBase } = base;
    expect(evaluar(armado(), sinBase)).toBe(false);
    const { 'Config del negocio': _otro, ...sinConfig } = base;
    expect(evaluar(armado(), sinConfig)).toBe(false);
    expect(evaluar(armado(), { ...base, item: undefined })).toBe(false);
  });
  it('I2: el IF, la consulta y el Code leen del MISMO item (el del ancla) y con los mismos nombres de campo', () => {
    const f = armado({ campos: { mensajeId: 'idEntrante', texto: 'textoLimpio', tipo: 'clase', from: 'telefono', phoneNumberId: 'numeroId' } });
    const si = nodo(f, NODO_RAFAGA_SI).parameters.conditions.conditions[0].leftValue;
    expect(si).toContain('const n = $json;');
    expect(si).toContain("n.clase === 'text' && !!n.idEntrante && !!n.telefono");
    const http = nodo(f, NODO_RAFAGA_CONSULTAR).parameters;
    expect(http.jsonBody).toContain("$('¿Esperar ráfaga?').first().json.telefono");
    expect(http.jsonBody).toContain("$('¿Esperar ráfaga?').first().json.idEntrante");
    expect(http.headerParameters.parameters[0].value).toContain("$('¿Esperar ráfaga?').first().json.numeroId");
    const codigo = nodo(f, NODO_RAFAGA_AGRUPAR).parameters.jsCode;
    expect(codigo).toContain("const CAMPO_ID = 'idEntrante';");
    expect(codigo).toContain("const CAMPO_TEXTO = 'textoLimpio';");
    expect(hallazgosDeLaRafaga(f, { campos: { mensajeId: 'idEntrante', texto: 'textoLimpio', tipo: 'clase', from: 'telefono', phoneNumberId: 'numeroId' } })).toEqual([]);
    expect(hallazgosDeLaRafaga(f).join('|')).toMatch(/no es el nodo común/); // sin decir los campos, lo ve distinto
    expect(() => armado({ campos: { texto: 'a b' } })).toThrow(/nombre inválido/);
    expect(() => armado({ campos: { texto: "x'; process" } })).toThrow(/nombre inválido/);
  });
  it('con «Interpretar entrada» como normalizador (ascendiente) se arma y la guardia lo acepta', () => {
    const f = sintetico();
    nodo(f, 'Normalizar entrada').name = 'Interpretar entrada';
    f.connections['Interpretar entrada'] = f.connections['Normalizar entrada'];
    delete f.connections['Normalizar entrada'];
    f.connections.Webhook = enl('Interpretar entrada');
    injertar(f, { ancla: ANCLA });
    expect(hallazgosDeLaRafaga(f)).toEqual([]);
  });
  it('la espera sale de «Config base» y se acota de 1 a 5 s con 2 por defecto', () => {
    const cuerpo = nodo(armado(), NODO_RAFAGA_ESPERAR).parameters.amount.replace(/^=\{\{/, '').replace(/\}\}$/, '').trim();
    const esperar = (v: unknown) => vm.compileFunction(`return (${cuerpo});`, ['$', 'Number', 'Math'])(() => ({ first: () => ({ json: { esperaRafagaSeg: v } }) }), Number, Math);
    expect([undefined, 2, 3, 99, 0, -1, 'x', 0.2].map(esperar)).toEqual([2, 2, 3, 5, 2, 2, 2, 1]);
  });
});

describe('rafaga: se niega a armar (NEGATIVAS)', () => {
  it('sin el ancla, sin el destino o con un enlace que no existe', () => {
    expect(() => injertar(sintetico(), { ancla: { ...ANCLA, nodo: 'No existe' } })).toThrow(/no tiene «No existe»/);
    expect(() => injertar(sintetico(), { ancla: { ...ANCLA, destino: 'No existe' } })).toThrow(/no tiene «No existe»/);
    expect(() => injertar(sintetico(), { ancla: { nodo: '¿Atención normal?', destino: 'Config base' } })).toThrow(/no va a/);
    expect(() => injertar(sintetico(), { ancla: { ...ANCLA, salida: 1 } })).toThrow(/no va a/);
  });
  it('si ya tiene uno de los cuatro nombres (el chat de NovuChat ya tiene «Esperar ráfaga»)', () => {
    const f = sintetico();
    f.nodes.push(un(NODO_RAFAGA_ESPERAR, [0, 0]));
    expect(() => injertar(f, { ancla: ANCLA })).toThrow(/ya tiene un nodo «Esperar ráfaga»/);
    const g = armado();
    expect(() => injertar(g, { ancla: ANCLA })).toThrow(/ya tiene un nodo/);
  });
  it('si «Reportar mensaje (entrante)» no existe o no corre antes', () => {
    const sin = sintetico();
    sin.nodes = sin.nodes.filter((n: Nodo) => n.name !== ANCLA_REPORTE);
    expect(() => injertar(sin, { ancla: ANCLA })).toThrow(/Reportar mensaje/);
    const abajo = sintetico();
    nodo(abajo, ANCLA_REPORTE).position = [960, 900]; // más abajo que el destino y sin ser ascendiente: correría DESPUÉS
    expect(() => injertar(abajo, { ancla: ANCLA })).toThrow(/ANTES de la ráfaga/);
  });
  it('si el reporte es ascendiente del ancla, vale aunque esté más abajo en el lienzo', () => {
    const f = sintetico();
    nodo(f, ANCLA_REPORTE).position = [960, 900];
    f.connections['Config del negocio'] = enl('Reportar mensaje (entrante)');
    f.connections[ANCLA_REPORTE] = enl('¿Atención normal?');
    expect(() => injertar(f, { ancla: ANCLA, fuente: 'Normalizar entrada' })).not.toThrow();
  });
  it('sin normalizador, sin «Config base», sin «Config del negocio» o sin «Traer configuración»', () => {
    for (const [faltante, patron] of [['Normalizar entrada', /normaliza/], ['Config base', /Config base/], ['Config del negocio', /Config del negocio/], ['Traer configuración', /Traer configuración/]] as const) {
      const f = sintetico();
      f.nodes = f.nodes.filter((n: Nodo) => n.name !== faltante);
      expect(() => injertar(f, { ancla: ANCLA }), faltante).toThrow(patron);
    }
  });
  it('I1: el normalizador, «Config del negocio» y «Config base» tienen que ser ASCENDIENTES del ancla', () => {
    for (const aislado of ['Config base', 'Config del negocio', 'Normalizar entrada']) {
      const f = sintetico();
      for (const lista of Object.keys(f.connections)) f.connections[lista].main = f.connections[lista].main.map((l: Nodo[]) => l.filter((e: Nodo) => e.node !== aislado));
      delete f.connections[aislado];
      if (aislado === 'Config del negocio') f.connections['Config base'] = enl('¿Atención normal?');
      if (aislado === 'Config base') f.connections['Normalizar entrada'] = enl('Config del negocio', 'Reportar mensaje (entrante)');
      if (aislado === 'Normalizar entrada') { f.connections.Webhook = enl('Config base'); f.connections['Config base'] = enl('Config del negocio'); }
      expect(() => injertar(f, { ancla: ANCLA }), aislado).toThrow(new RegExp(`«${aislado}» tiene que ser ascendiente`));
    }
    // y la guardia lo vuelve a exigir en un flujo ya armado
    const armadoOk = armado();
    armadoOk.connections['Config base'] = enl('Agente');
    expect(hallazgosDeLaRafaga(armadoOk).join('|')).toMatch(/«Config base» tiene que ser ascendiente/);
  });
  it('M1: con nombres no predeterminados, la guardia no da falsos «alterado» si se los pasan por opciones', () => {
    const f = sintetico();
    const renombrar = (de: string, a: string) => {
      nodo(f, de).name = a;
      if (f.connections[de]) { f.connections[a] = f.connections[de]; delete f.connections[de]; }
      for (const o of Object.values(f.connections) as Nodo[]) o.main = o.main.map((l: Nodo[]) => l.map((e: Nodo) => (e.node === de ? { ...e, node: a } : e)));
    };
    renombrar('Config base', 'Ajustes base'); renombrar('Config del negocio', 'Datos del comercio'); renombrar('Traer configuración', 'Pedir configuración');
    const opciones = { configBase: 'Ajustes base', config: 'Datos del comercio', traerConfiguracion: 'Pedir configuración' };
    injertar(f, { ancla: ANCLA, ...opciones });
    expect(nodo(f, NODO_RAFAGA_AGRUPAR).parameters.jsCode).toContain("$('Ajustes base')");
    expect(hallazgosDeLaRafaga(f, opciones)).toEqual([]);
    expect(hallazgosDeLaRafaga(f).length).toBeGreaterThan(0); // sin las opciones no puede saber los nombres: lo dice, no lo da por bueno
  });
  it('M2: la consulta usa el mismo número que «Traer configuración»: sin cabecera X-NovuChat-Numero, o que no sale de phoneNumberId, no se arma', () => {
    for (const cambio of [
      (t: Nodo) => { t.parameters.headerParameters.parameters = []; },
      (t: Nodo) => { t.parameters.headerParameters.parameters[0].value = '={{ $json.otro }}'; },
      (t: Nodo) => { t.parameters.headerParameters.parameters[0].value = '={{ $json.modoPrueba ? 1 : $json.phoneNumberId }}'; },
      (t: Nodo) => { delete t.parameters.headerParameters; },
    ]) {
      const f = sintetico();
      cambio(nodo(f, 'Traer configuración'));
      expect(() => injertar(f, { ancla: ANCLA })).toThrow(/X-NovuChat-Numero/);
    }
    const prueba = sintetico();
    nodo(prueba, 'Traer configuración').parameters.headerParameters.parameters[0].value = "={{ $json.prueba && $json.prueba.modoPrueba === true ? String($('Config base').first().json.phoneNumberIdEsperado || '') : String($json.phoneNumberId || '') }}";
    expect(() => injertar(prueba, { ancla: ANCLA })).not.toThrow();
  });
  it('«Traer configuración» con otra URL, sin credencial o con credencial doble', () => {
    for (const cambio of [
      (t: Nodo) => { t.parameters.url = 'https://otro.example.com/otra'; },
      (t: Nodo) => { delete t.credentials; },
      (t: Nodo) => { t.credentials.otra = { id: '', name: 'x' }; },
      (t: Nodo) => { t.parameters.authentication = 'none'; },
    ]) {
      const f = sintetico();
      cambio(nodo(f, 'Traer configuración'));
      expect(() => injertar(f, { ancla: ANCLA })).toThrow(/rafaga:/);
    }
  });
});

describe('rafaga: las guardias detectan lo alterado (NEGATIVAS)', () => {
  const alterar = (cambio: (f: Flujo) => void): string[] => { const f = armado(); cambio(f); return hallazgosDeLaRafaga(f); };

  it('sin la pieza y sin exigir: no aplica; con exigir: pide los cuatro nodos', () => {
    expect(hallazgosDeLaRafaga(sintetico())).toEqual([]);
    expect(hallazgosDeLaRafaga(sintetico(), { exigir: true })).toEqual(NODOS_DE_LA_RAFAGA.map((n) => `rafaga: falta el nodo «${n}»`));
  });
  it('el ancla en la salida 2 de un Switch cuenta como padre; con dos padres, NEGADO', () => {
    const f = sintetico();
    nodo(f, '¿Atención normal?').type = 'n8n-nodes-base.switch';
    f.connections['¿Atención normal?'] = { main: [[], [], enl('Agente').main[0]] };
    injertar(f, { ancla: { ...ANCLA, salida: 2 } });
    expect(destinos(f, '¿Atención normal?', 2)).toEqual([NODO_RAFAGA_SI]);
    expect(hallazgosDeLaRafaga(f)).toEqual([]);
    f.connections['Config base'].main.push([], enl(NODO_RAFAGA_SI).main[0]); // segundo padre, por una salida que no es la 0 ni la 1
    expect(hallazgosDeLaRafaga(f).join('|')).toMatch(/tiene que colgar de UN solo nodo \(cuelga de 2\)/);
  });
  it('falta uno solo de los nodos', () => {
    for (const n of NODOS_DE_LA_RAFAGA) expect(alterar((f) => { f.nodes = f.nodes.filter((x: Nodo) => x.name !== n); })).toContain(`rafaga: falta el nodo «${n}»`);
  });
  it('Continue on Fail en otro nodo, o sin él en el HTTP', () => {
    expect(alterar((f) => { nodo(f, NODO_RAFAGA_AGRUPAR).onError = 'continueRegularOutput'; }).join('|')).toMatch(/Agrupar ráfaga/);
    expect(alterar((f) => { nodo(f, NODO_RAFAGA_ESPERAR).continueOnFail = true; }).join('|')).toMatch(/Esperar ráfaga/);
    expect(alterar((f) => { delete nodo(f, NODO_RAFAGA_CONSULTAR).onError; }).join('|')).toMatch(/tiene que llevar Continue on Fail/);
  });
  it('tiempo mayor de 3000 ms o reintentos', () => {
    expect(alterar((f) => { nodo(f, NODO_RAFAGA_CONSULTAR).parameters.options.timeout = 60000; }).join('|')).toMatch(/tiempo máximo de 3000/);
    expect(alterar((f) => { nodo(f, NODO_RAFAGA_CONSULTAR).maxTries = 5; }).join('|')).toMatch(/reintentar UNA vez/);
    expect(alterar((f) => { delete nodo(f, NODO_RAFAGA_CONSULTAR).retryOnFail; }).join('|')).toMatch(/reintentar UNA vez/);
    expect(alterar((f) => { nodo(f, NODO_RAFAGA_CONSULTAR).waitBetweenTries = 10000; }).join('|')).toMatch(/reintentar UNA vez/);
  });
  it('credencial, URL o código cambiados a mano', () => {
    expect(alterar((f) => { nodo(f, NODO_RAFAGA_CONSULTAR).credentials.httpHeaderAuth.name = 'otra'; }).join('|')).toMatch(/no es el nodo común/);
    expect(alterar((f) => { nodo(f, NODO_RAFAGA_CONSULTAR).parameters.url = 'https://x.example.com/configuracionFlujo'; }).join('|')).toMatch(/no es el nodo común/);
    expect(alterar((f) => { nodo(f, NODO_RAFAGA_AGRUPAR).parameters.jsCode += '\n// retocado'; }).join('|')).toMatch(/Agrupar ráfaga».*no es el nodo común/);
    expect(alterar((f) => { nodo(f, NODO_RAFAGA_SI).parameters.conditions.conditions[0].leftValue = '={{ true }}'; }).join('|')).toMatch(/¿Esperar ráfaga\?».*no es el nodo común/);
  });
  it('conexiones: «no» y «Agrupar» a destinos distintos, un salto de nodo, o un segundo padre', () => {
    expect(alterar((f) => { f.connections[NODO_RAFAGA_AGRUPAR] = enl('Config base'); }).join('|')).toMatch(/MISMO destino/);
    expect(alterar((f) => { f.connections[NODO_RAFAGA_SI].main[0] = [{ node: NODO_RAFAGA_AGRUPAR, type: 'main', index: 0 }]; }).join('|')).toMatch(/tiene que ir solo a «Esperar ráfaga»/);
    expect(alterar((f) => { f.connections[NODO_RAFAGA_ESPERAR] = enl(NODO_RAFAGA_AGRUPAR); }).join('|')).toMatch(/tiene que ir solo a «Consultar ráfaga»/);
    expect(alterar((f) => { f.connections['Config del negocio'].main[0].push({ node: NODO_RAFAGA_SI, type: 'main', index: 0 }); }).join('|')).toMatch(/UN solo nodo/);
  });
  it('el reporte pasa a correr después', () => {
    expect(alterar((f) => { nodo(f, ANCLA_REPORTE).position = [0, 2000]; f.connections['Normalizar entrada'] = enl('Config del negocio'); }).join('|')).toMatch(/ANTES de la ráfaga/);
  });
});

describe('rafaga: quitar e injertar son idempotentes (lo que el ensamblador necesita)', () => {
  it('quitar devuelve el flujo original exacto', () => {
    const f = armado();
    expect(quitarRafaga(f)).toEqual(sintetico());
    expect(JSON.stringify(f)).toBe(JSON.stringify(sintetico()));
  });
  it('quitar sobre un flujo sin la pieza no cambia nada', () => {
    expect(JSON.stringify(quitarRafaga(sintetico()))).toBe(JSON.stringify(sintetico()));
  });
  it('quitar + injertar reproduce el JSON canónico byte a byte, aunque alguien lo haya retocado', () => {
    const canonico = JSON.stringify(armado(), null, 2);
    const retocado = armado();
    nodo(retocado, NODO_RAFAGA_AGRUPAR).parameters.jsCode = 'return [];';
    nodo(retocado, NODO_RAFAGA_CONSULTAR).parameters.options.timeout = 99999;
    expect(JSON.stringify(injertar(quitarRafaga(retocado), { ancla: ANCLA }), null, 2)).toBe(canonico);
  });
  it('con una puerta propia también se reproduce (la lee del propio nodo)', () => {
    const op = { ancla: ANCLA, puerta: 'n.eleccion === ""' };
    const canonico = JSON.stringify(armado(op), null, 2);
    expect(JSON.stringify(injertar(quitarRafaga(armado(op)), op), null, 2)).toBe(canonico);
  });
  it('con varias conexiones en la misma salida solo se toca la del destino', () => {
    const f = sintetico();
    f.connections['¿Atención normal?'] = enl('Config base', 'Agente');
    injertar(f, { ancla: ANCLA });
    expect(destinos(f, '¿Atención normal?')).toEqual(['Config base', NODO_RAFAGA_SI]);
    quitarRafaga(f);
    expect(destinos(f, '¿Atención normal?')).toEqual(['Config base', 'Agente']);
  });
});

describe('rafaga: `fuente` (el ancla viene tras un nodo que NO trae los campos del mensaje)', () => {
  /** Normalizar → Config base → Config del negocio → «Puerta del turno» (Code que solo emite {ruta, texto…}) → ancla (IF) → Agente. */
  function tras(tipo: 'code' | 'http' = 'code', codigo = "return $input.all().map(() => ({ json: { ruta: 'sigue', texto: 'x', responder: false } }));"): Flujo {
    const f = sintetico();
    const puerta = tipo === 'code'
      ? { ...un('Puerta del turno', [720, 300]), type: 'n8n-nodes-base.code', typeVersion: 2, parameters: { jsCode: codigo } }
      : { ...un('Puerta del turno', [720, 300]), type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2 };
    f.nodes.push(puerta);
    nodo(f, '¿Atención normal?').type = 'n8n-nodes-base.if';
    f.connections['Config del negocio'] = enl('Puerta del turno');
    f.connections['Puerta del turno'] = enl('¿Atención normal?');
    return f;
  }
  const CAMPOS = { texto: 'texto' };

  it('sin fuente y con un ancla que viene tras un Code o un HTTP que no traen los campos: se niega (no queda apagada en silencio)', () => {
    expect(() => injertar(tras('code'), { ancla: ANCLA, campos: CAMPOS }), 'code').toThrow(/lo impide «Puerta del turno».*apagada en silencio.*fuente/);
    expect(() => injertar(tras('http'), { ancla: ANCLA, campos: CAMPOS }), 'http').toThrow(/lo impide «Puerta del turno»/);
    expect(() => injertar(tras('http'), { ancla: { nodo: 'Puerta del turno', destino: '¿Atención normal?' }, campos: CAMPOS }), 'ancla http').toThrow(/lo impide «Puerta del turno»/);
  });

  it('LISTA BLANCA: sin `fuente` NINGÚN Code, Set, HTTP o Merge entre el normalizador y el ancla se tolera, aunque copie la entrada o mencione el id', () => {
    for (const codigo of ["return $input.all().map((i) => ({ json: { ...i.json, ruta: 'sigue' } }));", "return $input.all().map((i) => ({ json: Object.assign({}, i.json, { ruta: 'sigue' }) }));", "return [{ json: { mensajeId: $('Normalizar entrada').first().json.mensajeId } }];", 'return $input.all();']) {
      expect(() => injertar(tras('code', codigo), { ancla: ANCLA }), codigo).toThrow(/lo impide «Puerta del turno».*apagada en silencio/);
      expect(() => injertar(tras('code', codigo), { ancla: ANCLA, fuente: 'Normalizar entrada' }), `${codigo} con fuente`).not.toThrow();
    }
    for (const tipo of ['n8n-nodes-base.set', 'n8n-nodes-base.merge', 'n8n-nodes-base.httpRequest', 'n8n-nodes-base.code']) {
      const f = tras('code');
      nodo(f, 'Puerta del turno').type = tipo;
      expect(() => injertar(f, { ancla: ANCLA }), tipo).toThrow(/apagada en silencio/);
    }
  });

  it('se arma sin `fuente` solo si TODO camino del ancla al normalizador pasa por IF, Switch, Filter, Wait o NoOp', () => {
    for (const tipo of ['n8n-nodes-base.if', 'n8n-nodes-base.switch', 'n8n-nodes-base.filter', 'n8n-nodes-base.wait', 'n8n-nodes-base.noOp']) {
      const f = tras('code');
      nodo(f, 'Puerta del turno').type = tipo;
      expect(() => injertar(f, { ancla: ANCLA }), tipo).not.toThrow();
    }
    expect(() => injertar(sintetico(), { ancla: ANCLA })).not.toThrow();
    // Un solo camino con un nodo no transparente basta para negarse (la otra rama sí llega limpia).
    const f = sintetico();
    f.nodes.push({ ...un('Desvio', [600, 500]), type: 'n8n-nodes-base.code', typeVersion: 2, parameters: { jsCode: 'return [];' } });
    f.connections['Normalizar entrada'].main[0].push({ node: 'Desvio', type: 'main', index: 0 });
    f.connections.Desvio = enl('¿Atención normal?');
    expect(() => injertar(f, { ancla: ANCLA })).toThrow(/lo impide «Desvio»/);
  });

  it('con fuente, se arma, y el IF, la consulta y el Code leen de ESA fuente; la guardia lo acepta (la infiere del propio nodo)', () => {
    const f = injertar(tras('code'), { ancla: ANCLA, fuente: 'Normalizar entrada', campos: CAMPOS });
    expect(nodo(f, NODO_RAFAGA_SI).parameters.conditions.conditions[0].leftValue).toContain("const n = $('Normalizar entrada').first().json;");
    const http = nodo(f, NODO_RAFAGA_CONSULTAR).parameters;
    expect(http.jsonBody).toContain("$('Normalizar entrada').first().json.from");
    expect(http.jsonBody).toContain("$('Normalizar entrada').first().json.mensajeId");
    expect(http.headerParameters.parameters[0].value).toContain("$('Normalizar entrada').first().json.phoneNumberId");
    expect(nodo(f, NODO_RAFAGA_AGRUPAR).parameters.jsCode).toContain("const FUENTE = 'Normalizar entrada';");
    expect(hallazgosDeLaRafaga(f, { campos: CAMPOS })).toEqual([]);
    expect(JSON.stringify(injertar(quitarRafaga(structuredClone(f)), { ancla: ANCLA, fuente: 'Normalizar entrada', campos: CAMPOS }))).toBe(JSON.stringify(f));
  });

  it('sin `fuente` el comportamiento sigue igual: lee `$json` y `FUENTE` queda vacía', () => {
    const f = armado();
    expect(nodo(f, NODO_RAFAGA_SI).parameters.conditions.conditions[0].leftValue).toContain('const n = $json;');
    expect(nodo(f, NODO_RAFAGA_AGRUPAR).parameters.jsCode).toContain("const FUENTE = '';");
  });

  it('NEGATIVAS: una fuente que no existe, que no es ascendiente del ancla o con nombre peligroso', () => {
    expect(() => injertar(tras(), { ancla: ANCLA, fuente: 'No existe' })).toThrow(/no tiene «No existe»/);
    expect(() => injertar(tras(), { ancla: ANCLA, fuente: 'Agente' })).toThrow(/«Agente» tiene que ser ascendiente/);
    expect(() => injertar(tras(), { ancla: ANCLA, fuente: 'Traer configuración' })).toThrow(/«Traer configuración» tiene que ser ascendiente/);
    for (const mala of ["x'); process", 'a\\b', 'a\nb']) expect(() => injertar(tras(), { ancla: ANCLA, fuente: mala })).toThrow();
    // armado con una fuente y luego movida a un nodo que no es ascendiente: la guardia lo ve
    const f = injertar(tras(), { ancla: ANCLA, fuente: 'Normalizar entrada', campos: CAMPOS });
    f.connections['Normalizar entrada'] = enl('Reportar mensaje (entrante)');
    expect(hallazgosDeLaRafaga(f, { campos: CAMPOS }).join('|')).toMatch(/tiene que ser ascendiente/);
  });

  it('la puerta puede leer OTRO nodo: se valida que exista y sea ascendiente del ancla', () => {
    const puerta = "$('Puerta del turno').first().json.ruta === 'sigue'";
    const f = injertar(tras(), { ancla: ANCLA, fuente: 'Normalizar entrada', campos: CAMPOS, puerta });
    expect(hallazgosDeLaRafaga(f, { campos: CAMPOS })).toEqual([]);
    expect(() => injertar(tras(), { ancla: ANCLA, fuente: 'Normalizar entrada', puerta: "$('Agente').first().json.ruta === 'sigue'" })).toThrow(/«Agente» tiene que ser ascendiente/);
    expect(() => injertar(tras(), { ancla: ANCLA, fuente: 'Normalizar entrada', puerta: "$('No existe').first().json.ok" })).toThrow(/la puerta lee «No existe»/);
    const roto = injertar(tras(), { ancla: ANCLA, fuente: 'Normalizar entrada', campos: CAMPOS, puerta });
    roto.nodes = roto.nodes.filter((n: Nodo) => n.name !== 'Puerta del turno');
    expect(hallazgosDeLaRafaga(roto, { campos: CAMPOS }).join('|')).toMatch(/la puerta lee «Puerta del turno»/);
  });

  describe('ejecutados con ítems reales', () => {
    const puerta = "$('Puerta del turno').first().json.ruta === 'sigue'";
    const f = injertar(tras(), { ancla: ANCLA, fuente: 'Normalizar entrada', campos: CAMPOS, puerta });
    const ancla = { ruta: 'sigue', texto: 'hola', responder: false, transferir: false, motivo: '', from: '59170000000' }; // lo que emite «Puerta del turno»: sin tipo, sin mensajeId, sin phoneNumberId
    const mensaje = { tipo: 'text', mensajeId: 'wamid.X', from: '59170000000', phoneNumberId: '123456789', texto: 'hola' };
    const evaluar = (ctx: Record<string, unknown>, item: unknown = ancla, corrio = true): unknown => {
      const cuerpo = nodo(f, NODO_RAFAGA_SI).parameters.conditions.conditions[0].leftValue.replace(/^=\{\{/, '').replace(/\}\}$/, '').trim();
      const $ = (n: string) => ({ first: () => { if (!(n in ctx)) throw new Error(`sin ${n}`); return { json: ctx[n] }; }, isExecuted: n === ANCLA_REPORTE ? corrio : true });
      return vm.compileFunction(`return (${cuerpo});`, ['$', '$json', 'String'])($, item, String);
    };
    const ctx = { 'Config base': {}, 'Config del negocio': {}, 'Normalizar entrada': mensaje, 'Puerta del turno': ancla };

    it('el ítem del ancla NO trae los campos y aun así la ráfaga espera (la fuente sí los trae)', () => {
      expect(evaluar(ctx)).toBe(true);
    });
    it('sin la fuente, esos mismos ítems habrían dado siempre «no» (el caso que se evita)', () => {
      const sin = injertar(sintetico(), { ancla: ANCLA });
      const cuerpo = nodo(sin, NODO_RAFAGA_SI).parameters.conditions.conditions[0].leftValue.replace(/^=\{\{/, '').replace(/\}\}$/, '').trim();
      const $ = (n: string) => ({ first: () => ({ json: (ctx as Record<string, unknown>)[n] }), isExecuted: true });
      expect(vm.compileFunction(`return (${cuerpo});`, ['$', '$json', 'String'])($, ancla, String)).toBe(false);
    });
    it('NEGADO: la puerta (otro nodo) dice que no sigue, o el mensaje de la fuente no es texto', () => {
      expect(evaluar({ ...ctx, 'Puerta del turno': { ...ancla, ruta: 'transferir' } })).toBe(false);
      expect(evaluar({ ...ctx, 'Normalizar entrada': { ...mensaje, tipo: 'audio' } })).toBe(false);
      expect(evaluar({ ...ctx, 'Normalizar entrada': { ...mensaje, mensajeId: '' } })).toBe(false);
      expect(evaluar(ctx, ancla, false)).toBe(false);
      const { 'Normalizar entrada': _quitado, ...sinFuente } = ctx;
      expect(evaluar(sinFuente)).toBe(false);
    });
    it('«Agrupar ráfaga» decide con id y texto de la fuente y emite el ítem DEL ANCLA más textoDelTurno', () => {
      const codigo = nodo(f, NODO_RAFAGA_AGRUPAR).parameters.jsCode;
      const frag = (idMeta: string, texto: string, ms: number) => ({ idMeta, tipo: 'text', texto, ms });
      const salida = correr(codigo, [{ rafaga: { v: 1, fragmentos: [frag('wamid.A', 'buenas', 1000), frag('wamid.X', 'hola', 1800)] } }], {
        '¿Esperar ráfaga?': ancla, 'Normalizar entrada': { ...mensaje, texto: 'hola crudo' }, 'Config base': {},
      }).map((i) => i.json);
      expect(salida).toHaveLength(1);
      expect(salida[0]).toMatchObject({ ...ancla, rafaga: { accion: 'agrupado', ids: ['wamid.A', 'wamid.X'] }, textoDelTurno: 'buenas\nhola crudo' });
      // El anterior calla y un aislado responde solo, sin textoDelTurno.
      expect(correr(codigo, [{ rafaga: { v: 1, fragmentos: [frag('wamid.X', 'hola', 1000), frag('wamid.Z', 'otro', 1800)] } }], { '¿Esperar ráfaga?': ancla, 'Normalizar entrada': mensaje, 'Config base': {} })).toEqual([]);
      const solo = correr(codigo, [{ error: { message: 'x' } }], { '¿Esperar ráfaga?': ancla, 'Normalizar entrada': mensaje, 'Config base': {} }).map((i) => i.json);
      expect(solo[0]).toMatchObject({ ...ancla, rafaga: { accion: 'solo', ids: ['wamid.X'] } });
      expect('textoDelTurno' in solo[0]).toBe(false);
    });
  });
});

describe('rafaga: referencias a nodos que n8n puede precargar (`problemasDeReferencias`)', () => {
  const CAMPOS = { texto: 'texto' };
  const conFuente = (): Flujo => {
    const f = sintetico();
    f.nodes.push({ ...un('Puerta del turno', [720, 300]), type: 'n8n-nodes-base.code', typeVersion: 2, parameters: { jsCode: "return $input.all().map(() => ({ json: { ruta: 'sigue' } }));" } });
    nodo(f, '¿Atención normal?').type = 'n8n-nodes-base.if';
    f.connections['Config del negocio'] = enl('Puerta del turno');
    f.connections['Puerta del turno'] = enl('¿Atención normal?');
    return injertar(f, { ancla: ANCLA, fuente: 'Normalizar entrada', campos: CAMPOS });
  };

  it('sin fuente y con fuente: ninguna referencia dinámica ni a un nodo que no es antecesor', async () => {
    const { problemasDeReferencias } = await import('../../../Flujos/src/core/sin-agente/referencias.mjs');
    // `¿Esperar ráfaga?` pregunta `$('Reportar mensaje (entrante)').isExecuted`: en el lienzo el reporte es una rama hermana (corre antes, no es antecesor), y es lo
    // que la pieza exige a propósito; el verificador lo objeta en ese fixture, y es lo ÚNICO que se tolera aquí.
    const sinElReporte = (p: string[]) => p.filter((x) => !x.includes('«Reportar mensaje (entrante)», que existe pero NO es su antecesor'));
    expect(sinElReporte(problemasDeReferencias(armado()))).toEqual([]);
    expect(sinElReporte(problemasDeReferencias(conFuente()))).toEqual([]);
  });

  it('con fuente, el Code escribe `$(\'<fuente>\').first().json` LITERAL y sin fuente `mensaje = entrada`', () => {
    const codigo = nodo(conFuente(), NODO_RAFAGA_AGRUPAR).parameters.jsCode;
    expect(codigo).toContain("const mensaje = $('Normalizar entrada').first().json;");
    expect(codigo).not.toContain('$(FUENTE)');
    expect(nodo(armado(), NODO_RAFAGA_AGRUPAR).parameters.jsCode).toContain('const mensaje = entrada;');
  });

  it('NEGATIVA: la versión vieja (`$(FUENTE)` dinámico junto a literales) la rechaza el verificador', async () => {
    const { problemasDeReferencias } = await import('../../../Flujos/src/core/sin-agente/referencias.mjs');
    const f = conFuente();
    const code = nodo(f, NODO_RAFAGA_AGRUPAR);
    code.parameters.jsCode = code.parameters.jsCode.replace("const mensaje = $('Normalizar entrada').first().json;", 'const mensaje = FUENTE !== \'\' ? $(FUENTE).first().json : entrada;');
    expect(problemasDeReferencias(f).join('|')).toMatch(/Agrupar ráfaga».*mezcla referencias literales con referencias dinámicas/);
    expect(hallazgosDeLaRafaga(f, { campos: CAMPOS }).join('|')).toMatch(/Agrupar ráfaga».*no es el nodo común/); // y la guardia de la pieza también lo ve
  });
});

/**
 * Sin los 2 nodos de la ficha del anuncio (23/12/2026), que un flujo puede llevar entre «¿Bajar medio?» y «Decidir turno»: el injerto de la ráfaga se prueba sobre esa arista.
 * Quien entraba a la pregunta vuelve a ir al destino de su salida «no». Sin la ficha, devuelve el flujo igual.
 */
const sinFichaDelAnuncio = (f: Flujo): Flujo => {
  const [pregunta, ficha] = ['¿Pedir la ficha del anuncio?', 'Ficha del anuncio'];
  if (!f.nodes.some((n: Nodo) => n.name === pregunta)) return f;
  const despues = f.connections[pregunta].main[1][0].node as string;
  f.nodes = f.nodes.filter((n: Nodo) => n.name !== pregunta && n.name !== ficha);
  delete f.connections[pregunta];
  delete f.connections[ficha];
  for (const de of Object.values(f.connections) as { main: { node: string }[][] }[]) for (const salida of de.main) for (const e of salida ?? []) if (e.node === pregunta) e.node = despues;
  return f;
};

describe('rafaga: la guardia contra el apagado silencioso sobre los JSON REALES (el productor del mensaje tiene que EMITIR los campos)', () => {
  /** El JSON real SIN la ráfaga (`quitarRafaga` es idempotente): vale lo mismo antes y después de que cada flujo adopte la pieza. */
  const real = (ruta: string): Flujo => quitarRafaga(JSON.parse(readFileSync(join(RAIZ_FLUJOS, ruta), 'utf8')));
  /** Demo A vive en `clientes/demo-a/` desde #1114; se admite también la ubicación antigua. */
  const demoA = ['clientes/demo-a/demo-a-agendamiento.json', 'demo-a-agendamiento.json'].find((r) => existsSync(join(RAIZ_FLUJOS, r))) as string;
  const WALISUMA = 'clientes/walisuma/walisuma.json';
  const BELLIDO = 'clientes/agenda-minima/agenda-minima.v0.json';
  const ANCLA_WALISUMA = { nodo: '¿Bajar medio?', salida: 1, destino: 'Decidir turno' }; // tras «Puerta del turno» (un Code que solo emite {ruta, texto, from…})
  const ANCLA_BELLIDO = { nodo: '¿Atención normal?', salida: 0, destino: '¿Bajar medio?' };
  const ANCLA_DEMO = { nodo: '¿Atención normal?', salida: 0, destino: '¿Es un comprobante?' };
  const TEXTO = { texto: 'texto' }; // Walisuma y Bellido emiten `texto`
  const USER_INPUT = { texto: 'userInput' }; // los demos emiten `userInput`
  const walisuma = (): Flujo => cablearWalisuma(sinFichaDelAnuncio(real(WALISUMA)));
  const bellido = (): Flujo => cablearBellido(real(BELLIDO));

  it('sin `fuente` se NIEGA a armar en Walisuma y en Bellido, y el que lo impide es «Puerta del turno» / el primer nodo no transparente (nunca un Code aceptado)', () => {
    expect(() => injertarRafaga(walisuma(), { ancla: ANCLA_WALISUMA, campos: TEXTO, consumidor: 'Decidir turno' })).toThrow(/lo impide «Puerta del turno».*apagada en silencio/);
    expect(() => injertarRafaga(bellido(), { ancla: ANCLA_BELLIDO, campos: TEXTO, consumidor: 'Decidir turno' })).toThrow(/apagada en silencio/);
  });

  it.each(['Puerta del turno', 'Reportar mensaje (entrante)', 'Config del negocio', 'Traer configuración'])('Walisuma con fuente «%s» (un nodo que NO trae el mensaje): ERROR, no queda apagada en silencio', (fuente) => {
    const patron = new RegExp(`«${fuente.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}» no emite`);
    expect(() => injertarRafaga(walisuma(), { ancla: ANCLA_WALISUMA, fuente, campos: TEXTO, consumidor: 'Decidir turno' })).toThrow(patron);
    // la misma guardia sobre un flujo ya armado a mano (sin pasar por el injerto)
    const f = injertarRafaga(walisuma(), { ancla: ANCLA_WALISUMA, fuente: 'Normalizar entrada', campos: TEXTO, consumidor: 'Decidir turno' });
    expect(hallazgosDeLaRafaga(f, { fuente, campos: TEXTO }).join('|')).toMatch(patron);
  });

  it('Walisuma con fuente «Normalizar entrada», campos {texto:\'texto\'} y consumidor «Decidir turno»: arma y la guardia queda en verde; con otro campo de texto da ERROR nombrando el campo', () => {
    const f = injertarRafaga(walisuma(), { ancla: ANCLA_WALISUMA, fuente: 'Normalizar entrada', campos: TEXTO, consumidor: 'Decidir turno' });
    expect(hallazgosDeLaRafaga(f, { campos: TEXTO })).toEqual([]);
    expect(hallazgosDeLaRafaga(f)).toEqual([]); // sin opciones: infiere campos, fuente y consumidor del propio flujo
    expect(hallazgosDeLaRafaga(f, { campos: TEXTO, exigir: true })).toEqual([]);
    expect(nodo(f, NODO_RAFAGA_SI).parameters.conditions.conditions[0].leftValue).toContain("const n = $('Normalizar entrada').first().json;");
    expect(nodo(f, NODO_RAFAGA_AGRUPAR).parameters.jsCode).toContain("const CAMPO_TEXTO = 'texto';");
    // `userInput` y `ruta` NO son claves que emita «Normalizar entrada» de Walisuma (`ruta` es de «Puerta del turno»)
    for (const campo of ['userInput', 'ruta', 'textoo']) {
      expect(() => injertarRafaga(walisuma(), { ancla: ANCLA_WALISUMA, fuente: 'Normalizar entrada', campos: { texto: campo }, consumidor: 'Decidir turno' }), campo).toThrow(new RegExp(`«Normalizar entrada» no emite texto \\(«${campo}»\\)`));
    }
  });

  it('un campo que el productor no emite (nombre inexistente) es ERROR y nombra cuál falta; una clave desconocida en `campos` también', () => {
    for (const campos of [{ texto: 'noExiste' }, { mensajeId: 'idInventado' }, { tipo: 'clase' }, { from: 'celular' }]) {
      const [nombre, valor] = Object.entries(campos)[0];
      expect(() => injertarRafaga(walisuma(), { ancla: ANCLA_WALISUMA, fuente: 'Normalizar entrada', campos: { texto: 'texto', ...campos }, consumidor: 'Decidir turno' })).toThrow(new RegExp(`no emite .*${nombre} \\(«${valor}»\\)`));
    }
    expect(() => injertarRafaga(walisuma(), { ancla: ANCLA_WALISUMA, fuente: 'Normalizar entrada', campos: { texto: 'texto', textoo: 'texto' }, consumidor: 'Decidir turno' })).toThrow(/clave desconocida «textoo»/);
    expect(() => injertarRafaga(walisuma(), { ancla: ANCLA_WALISUMA, fuente: 'Normalizar entrada', consumidor: 'Decidir turno' })).toThrow(/falta `campos.texto`/);
  });

  it('Bellido: «Normalizar entrada» NO es el que emite el mensaje (lo hace «Interpretar entrada»): con la primera ERROR, con la segunda arma', () => {
    expect(() => injertarRafaga(bellido(), { ancla: ANCLA_BELLIDO, fuente: 'Normalizar entrada', campos: TEXTO, consumidor: 'Decidir turno' })).toThrow(/«Normalizar entrada» no emite/);
    const f = injertarRafaga(bellido(), { ancla: ANCLA_BELLIDO, fuente: 'Interpretar entrada', campos: TEXTO, consumidor: 'Decidir turno' });
    expect(hallazgosDeLaRafaga(f, { campos: TEXTO })).toEqual([]);
  });

  it.each([['demo-a'], ['clientes/demo-b/demo-b-venta-cobro.json']])('%s: el item del ancla SÍ sale del normalizador por IF; arma con `campos: {texto: \'userInput\'}` (y `consumidor: null`: sin cableado en #1117)', (ruta) => {
    // Se quita la pieza antes: si el flujo ya la adoptó (el Demo A y el Demo B), la prueba es del armado desde cero.
    const f = injertarRafaga(quitarRafaga(real(ruta === 'demo-a' ? demoA : ruta)), { ancla: ANCLA_DEMO, campos: USER_INPUT, consumidor: null });
    expect(hallazgosDeLaRafaga(f, { consumidor: null })).toEqual([]);
    // Sin consumidor declarado, la guardia lo dice... salvo en los flujos cuyo agente YA lee `textoDelTurno` (el Demo A, por el prompt del agente y «Retomar respuesta»; el Demo B desde el 25/11/2026).
    if (ruta === 'demo-a') expect(hallazgosDeLaRafaga(f)).toEqual([]);
    else expect(hallazgosDeLaRafaga(f, { consumidor: 'AI Agent NovuChat' })).toEqual([]);
  });

  it.each([['demo-a'], ['clientes/demo-b/demo-b-venta-cobro.json']])('%s: con `campos: {texto: \'texto\'}` NO arma (su normalizador emite `userInput`, no `texto`)', (ruta) => {
    expect(() => injertarRafaga(quitarRafaga(real(ruta === 'demo-a' ? demoA : ruta)), { ancla: ANCLA_DEMO, campos: TEXTO, consumidor: null })).toThrow(/«Normalizar entrada» no emite texto \(«texto»\)/);
    expect(() => injertarRafaga(quitarRafaga(real(ruta === 'demo-a' ? demoA : ruta)), { ancla: ANCLA_DEMO, consumidor: null })).toThrow(/falta `campos.texto`/);
  });

  it('el `phoneNumberId` de los normalizadores de los demos (un spread de la entrada) solo se acepta por la huella verificada: si el código cambia, deja de armar', () => {
    const f = quitarRafaga(real('clientes/demo-b/demo-b-venta-cobro.json'));
    expect(Object.keys(NORMALIZADORES_VERIFICADOS)).toContain(huellaDe(nodo(f, 'Normalizar entrada').parameters.jsCode));
    nodo(f, 'Normalizar entrada').parameters.jsCode += '\n// retocado';
    expect(() => injertarRafaga(f, { ancla: ANCLA_DEMO, campos: USER_INPUT, consumidor: null })).toThrow(/phoneNumberId \(«phoneNumberId»\) \[llega por un spread que no se puede resolver/);
  });

  it('el chat de NovuChat tiene su PROPIO «Esperar ráfaga»: `quitarRafaga` no toca nada (ni nodos ni aristas) y el injerto se niega por choque de nombre', () => {
    const original = JSON.parse(readFileSync(join(RAIZ_FLUJOS, 'clientes/novuchat/chat-novuchat.novuchat.json'), 'utf8'));
    expect(original.nodes.some((n: Nodo) => n.name === 'Esperar ráfaga')).toBe(true);
    const copia = structuredClone(original);
    quitarRafaga(copia);
    expect(JSON.stringify(copia)).toBe(JSON.stringify(original));
    expect(() => injertarRafaga(structuredClone(original), { ancla: { nodo: '¿Atención normal?', salida: 0, destino: '¿Bajar medio?' }, campos: TEXTO, consumidor: null })).toThrow(/ya tiene un nodo «Esperar ráfaga»|no tiene/);
  });

  it('`quitarRafaga` quita la pieza solo si el IF lleva a Esperar → Consultar → Agrupar (y deja el resto)', () => {
    const f = sintetico();
    f.nodes.push(un(NODO_RAFAGA_ESPERAR, [0, 0]));
    f.connections[NODO_RAFAGA_ESPERAR] = enl('Agente');
    const antes = JSON.stringify(f);
    quitarRafaga(f);
    expect(JSON.stringify(f)).toBe(antes); // un «Esperar ráfaga» propio sin la pieza: no se toca
  });
});

describe('rafaga: el CONSUMIDOR de `textoDelTurno` es obligatorio y se verifica', () => {
  const sin = (extra: Record<string, unknown>) => () => injertarRafaga(sintetico(), { ancla: ANCLA, campos: { texto: 'userInput' }, ...extra });

  it('sin `consumidor` se NIEGA a armar: sin él, la ráfaga pierde los mensajes agrupados (no hay valor por defecto ni opt-out silencioso)', () => {
    expect(sin({})).toThrow(/falta `consumidor`.*PIERDE los mensajes agrupados/);
    expect(sin({ consumidor: undefined })).toThrow(/falta `consumidor`/);
  });
  it('`consumidor: null` es explícito (solo fixtures de prueba) y arma; la guardia del flujo armado SÍ dice que nadie lee `textoDelTurno`', () => {
    const f = sin({ consumidor: null })();
    expect(f.nodes.some((n: Nodo) => n.name === NODO_RAFAGA_AGRUPAR)).toBe(true);
    nodo(f, 'Agente').parameters = {};
    expect(hallazgosDeLaRafaga(f).join('|')).toMatch(/ningún nodo que descienda de «Agrupar ráfaga» lee `textoDelTurno`/);
    expect(hallazgosDeLaRafaga(f, { consumidor: null })).toEqual([]);
  });
  it('NEGATIVAS: un consumidor que no existe, que no lee `textoDelTurno`, que corre ANTES del destino o mal tipado', () => {
    expect(sin({ consumidor: 'No existe' })).toThrow(/el consumidor «No existe» no existe/);
    expect(sin({ consumidor: 'Config base' })).toThrow(/«Config base» tiene que ser el destino \(«Agente»\) o descender de él.*no lee `textoDelTurno`/s);
    const sinLeer = sintetico();
    nodo(sinLeer, 'Agente').parameters = { texto: "={{ $('Normalizar entrada').first().json.texto }}" };
    expect(() => injertarRafaga(sinLeer, { ancla: ANCLA, campos: { texto: 'userInput' }, consumidor: 'Agente' })).toThrow(/«Agente» no lee `textoDelTurno` de «Agrupar ráfaga»/);
    const soloNombre = sintetico();
    nodo(soloNombre, 'Agente').parameters = { texto: "={{ $json.textoDelTurno }}" }; // lee un `textoDelTurno` de cualquier cosa, no de la ráfaga
    expect(() => injertarRafaga(soloNombre, { ancla: ANCLA, campos: { texto: 'userInput' }, consumidor: 'Agente' })).toThrow(/no lee `textoDelTurno` de «Agrupar ráfaga»/);
    for (const malo of ['', [], [''], 5, {}]) expect(sin({ consumidor: malo }), JSON.stringify(malo)).toThrow(/consumidor/);
  });
  it('acepta una lista, y un descendiente del destino (no solo el destino)', () => {
    const f = sintetico();
    f.nodes.push(un('Responder', [1400, 400], { parameters: { cuerpo: "={{ $('Agrupar ráfaga').first().json.textoDelTurno }}" } }));
    f.connections.Agente = enl('Responder');
    expect(() => injertarRafaga(f, { ancla: ANCLA, campos: { texto: 'userInput' }, consumidor: ['Agente', 'Responder'] })).not.toThrow();
    expect(hallazgosDeLaRafaga(f, { consumidor: ['Agente', 'Responder'] })).toEqual([]);
    expect(hallazgosDeLaRafaga(f, { consumidor: ['Agente', 'Responder', 'Config base'] }).join('|')).toMatch(/«Config base» tiene que ser el destino/);
  });
  it('los flujos reales, sin el cableado, dan ERROR al armar con la pieza y SIN `consumidor`', () => {
    for (const [ruta, ancla, campos, fuente] of [
      ['clientes/walisuma/walisuma.json', { nodo: '¿Bajar medio?', salida: 1, destino: 'Decidir turno' }, { texto: 'texto' }, 'Normalizar entrada'],
      ['clientes/agenda-minima/agenda-minima.v0.json', { nodo: '¿Atención normal?', salida: 0, destino: '¿Bajar medio?' }, { texto: 'texto' }, 'Interpretar entrada'],
      ['clientes/demo-b/demo-b-venta-cobro.json', { nodo: '¿Atención normal?', salida: 0, destino: '¿Es un comprobante?' }, { texto: 'userInput' }, undefined],
    ] as const) {
      const f = sinFichaDelAnuncio(quitarRafaga(JSON.parse(readFileSync(join(RAIZ_FLUJOS, ruta), 'utf8'))));
      expect(() => injertarRafaga(f, { ancla, campos, fuente }), ruta).toThrow(/falta `consumidor`/);
      // y con un consumidor declarado pero que NO lee el texto agrupado (el flujo sin cablear) también
      // (Walisuma ya trae su cableado desde su PR: «Decidir turno» SÍ lee el texto agrupado, así que ahí el consumidor declarado es válido.)
      if (ruta.includes('walisuma')) expect(() => injertarRafaga(f, { ancla, campos, fuente, consumidor: ancla.destino }), ruta).not.toThrow();
      else expect(() => injertarRafaga(f, { ancla, campos, fuente, consumidor: ancla.destino }), ruta).toThrow(/no lee `textoDelTurno`/);
    }
  });
});

describe('rafaga: «emite» se decide con el ÁRBOL del código (acorn), no con el texto', () => {
  /** Un flujo sintético cuyo «Normalizar entrada» lleva este código. */
  const con = (codigo: string, campos: Record<string, string> = { texto: 'userInput' }) => () => {
    const f = sintetico();
    nodo(f, 'Normalizar entrada').parameters.jsCode = codigo;
    return injertarRafaga(f, { ancla: ANCLA, campos, consumidor: 'Agente' });
  };
  const CAMPOS_OK = "tipo: 'text', mensajeId: 'x', from: '1', phoneNumberId: '2', userInput: 't'";

  it('un código que emite los cinco campos como claves de nivel superior arma (literal, identificador resuelto, Object.assign y asignaciones)', () => {
    expect(con(`return [{ json: { ${CAMPOS_OK} } }];`)).not.toThrow();
    expect(con(`const o = { ${CAMPOS_OK} }; return [{ json: o }];`)).not.toThrow();
    expect(con(`const o = {}; o.tipo = 'text'; o['mensajeId'] = 'x'; Object.assign(o, { from: '1', phoneNumberId: '2' }); o.userInput = 't'; return [{ json: o }];`)).not.toThrow();
    expect(con(`const base = { tipo: 'text', mensajeId: 'x', from: '1', phoneNumberId: '2' }; return [{ json: { ...base, userInput: 't' } }];`)).not.toThrow();
    expect(con(`const out = []; out.push({ json: Object.assign({}, { ${CAMPOS_OK} }) }); return out;`)).not.toThrow();
  });

  it('NEGATIVAS: lo que antes pasaba por «aparecer en el texto» ya no cuenta como emitido', () => {
    const faltaTexto = /no emite texto \(«userInput»\)/;
    // una desestructuración que solo LEE
    expect(con(`const { userInput } = $input.first().json; return [{ json: { tipo: 'text', mensajeId: 'x', from: '1', phoneNumberId: '2' } }];`)).toThrow(faltaTexto);
    // un comentario y una cadena
    expect(con(`// userInput: 'x'\nreturn [{ json: { tipo: 'text', mensajeId: 'x', from: '1', phoneNumberId: '2' } }];`)).toThrow(faltaTexto);
    expect(con(`const nota = "userInput: 1, "; return [{ json: { tipo: 'text', mensajeId: 'x', from: '1', phoneNumberId: '2' } }];`)).toThrow(faltaTexto);
    // un objeto ANIDADO: la clave no es de nivel superior
    expect(con(`return [{ json: { tipo: 'text', mensajeId: 'x', from: '1', phoneNumberId: '2', extra: { userInput: 't' } } }];`)).toThrow(faltaTexto);
    // `o.userInput =` sobre OTRO objeto que no es el que sale
    expect(con(`const o = {}; o.userInput = 't'; return [{ json: { tipo: 'text', mensajeId: 'x', from: '1', phoneNumberId: '2' } }];`)).toThrow(faltaTexto);
    // un `{ json: … }` que NO es el que sale pero sí otro item sin el campo: TODA emisión tiene que traerlo
    expect(con(`return [{ json: { ${CAMPOS_OK} } }, { json: { tipo: 'x' } }];`)).toThrow(/no emite mensajeId/);
  });

  it('NEGATIVAS: `phoneNumberId` solo vale como clave explícita o spread resoluble; cualquier `...x` de la entrada no cuenta', () => {
    const sinPhone = "tipo: 'text', mensajeId: 'x', from: '1', userInput: 't'";
    expect(con(`const src = $input.first().json; return [{ json: { ...src, ${sinPhone} } }];`)).toThrow(/phoneNumberId \(«phoneNumberId»\) \[llega por un spread que no se puede resolver/);
    expect(con(`return [{ json: { ...$input.first().json, ${sinPhone} } }];`)).toThrow(/phoneNumberId/);
    expect(con(`const c = { phoneNumberId: '2' }; return [{ json: { ...c, ${sinPhone} } }];`)).not.toThrow(); // resoluble: sí vale
  });

  it('un código que no se puede analizar, un nodo que no es Code o que no emite ningún `{ json }` no se da por bueno', () => {
    expect(con('return [{ json: { tipo: ')).toThrow(/no emite .*no se pudo analizar/);
    expect(con('return $input.all();')).toThrow(/no se encontró ningún `\{ json: … \}`/);
    const f = sintetico();
    nodo(f, 'Normalizar entrada').type = 'n8n-nodes-base.set';
    expect(() => injertarRafaga(f, { ancla: ANCLA, campos: { texto: 'userInput' }, consumidor: 'Agente' })).toThrow(/no es un nodo Code/);
  });

  it('`emisionesDelCodigo` entrega las claves de nivel superior y si la emisión queda abierta', () => {
    const e = emisionesDelCodigo("const x = $input.first().json; return [{ json: { ...x, a: 1, 'b': 2, ['c']: 3 } }];");
    expect(e.emisiones).toHaveLength(1);
    expect([...e.emisiones[0].claves].sort()).toEqual(['a', 'b', 'c']);
    expect(e.emisiones[0].abierto).toBe(true);
    expect(emisionesDelCodigo("return [{ json: { a: 1 } }];").emisiones[0].abierto).toBe(false);
  });
});

describe('rafaga: una clave cuenta como emitida solo si TODAS las rutas la emiten con un valor (intersección, no unión)', () => {
  const con = (codigo: string) => () => {
    const f = sintetico();
    nodo(f, 'Normalizar entrada').parameters.jsCode = codigo;
    return injertarRafaga(f, { ancla: ANCLA, campos: { texto: 'userInput' }, consumidor: 'Agente' });
  };
  const RESTO = "tipo: 'text', from: '1', phoneNumberId: '2', userInput: 't'";
  const SIN_ID = /no emite .*mensajeId \(«mensajeId»\)/;

  it('control: con `mensajeId` en todas las rutas arma (ternario con la clave en las dos ramas, if/else, `||` con objeto a la izquierda)', () => {
    expect(con(`const a = c ? { ${RESTO}, mensajeId: 'x' } : { ${RESTO}, mensajeId: 'y' }; return [{ json: a }];`)).not.toThrow();
    expect(con(`let a; if (c) { a = { ${RESTO}, mensajeId: 'x' }; } else { a = { ${RESTO}, mensajeId: 'y' }; } return [{ json: a }];`)).not.toThrow();
    expect(con(`const o = { ${RESTO} }; o.mensajeId = 'x'; return [{ json: o }];`)).not.toThrow();
  });
  it('NEGADA: un ternario con una rama SIN la clave no arma (antes la unión daba por emitido el campo)', () => {
    expect(con(`const a = c ? { ${RESTO}, mensajeId: 'x' } : { ${RESTO} }; return [{ json: a }];`)).toThrow(SIN_ID);
    expect(con(`return [{ json: c ? { ${RESTO}, mensajeId: 'x' } : { ${RESTO} } }];`)).toThrow(/no la emiten TODAS las rutas/);
    expect(con(`let a = { ${RESTO} }; if (c) { a = { ${RESTO}, mensajeId: 'x' }; } return [{ json: a }];`)).toThrow(SIN_ID);
  });
  it('NEGADA: `||` / `??` con un operando que no la emite no arma', () => {
    // izquierda indecidible: ninguna clave cuenta (se pide `fuente`)
    expect(con(`const a = $input.first().json || { ${RESTO}, mensajeId: 'x' }; return [{ json: a }];`)).toThrow(SIN_ID);
    expect(con(`const a = known ?? { ${RESTO} }; return [{ json: a }];`)).toThrow(SIN_ID);
    // las dos rutas son objetos conocidos y una no la emite
    expect(con(`const a = x && { ${RESTO}, mensajeId: 'x' } || { ${RESTO} }; return [{ json: a }];`)).toThrow(SIN_ID);
    expect(con(`const a = { ${RESTO}, mensajeId: 'x' } || { ${RESTO} }; return [{ json: a }];`)).not.toThrow(); // un literal de objeto a la izquierda es siempre verdadero: manda él
  });
  it('NEGADA: `delete x.mensajeId` la anula, esté antes, después o dentro de un if', () => {
    expect(con(`const o = { ${RESTO}, mensajeId: 'x' }; delete o.mensajeId; return [{ json: o }];`)).toThrow(/mensajeId.*la anula/);
    expect(con(`const o = { ${RESTO}, mensajeId: 'x' }; if (c) { delete o['mensajeId']; } return [{ json: o }];`)).toThrow(SIN_ID);
  });
  it('NEGADA: `mensajeId: undefined` / `null` / `void 0`, o asignarlo así, no es emitirlo', () => {
    expect(con(`return [{ json: { ${RESTO}, mensajeId: undefined } }];`)).toThrow(/mensajeId.*la anula/);
    expect(con(`return [{ json: { ${RESTO}, mensajeId: null } }];`)).toThrow(SIN_ID);
    expect(con(`return [{ json: { ${RESTO}, mensajeId: void 0 } }];`)).toThrow(SIN_ID);
    expect(con(`return [{ json: { ${RESTO}, mensajeId: c ? undefined : 'x' } }];`)).toThrow(SIN_ID);
    expect(con(`const o = { ${RESTO} }; o.mensajeId = undefined; return [{ json: o }];`)).toThrow(SIN_ID);
    expect(con(`const o = { ${RESTO}, mensajeId: 'x' }; Object.assign(o, { mensajeId: undefined }); return [{ json: o }];`)).toThrow(SIN_ID);
  });
  it('NEGADA: una asignación o un Object.assign condicionales (dentro de if, bucle o función) no cuentan; `||=` tampoco', () => {
    expect(con(`const o = { ${RESTO} }; if (c) { o.mensajeId = 'x'; } return [{ json: o }];`)).toThrow(SIN_ID);
    expect(con(`const o = { ${RESTO} }; c && (o.mensajeId = 'x'); return [{ json: o }];`)).toThrow(SIN_ID);
    expect(con(`const o = { ${RESTO} }; o.mensajeId ||= 'x'; return [{ json: o }];`)).toThrow(SIN_ID);
    expect(con(`const o = { ${RESTO} }; if (c) { Object.assign(o, { mensajeId: 'x' }); } return [{ json: o }];`)).toThrow(SIN_ID);
  });
  it('`emisionesDelCodigo`: intersección en las claves, y `vistas` guarda lo que aparece solo en alguna ruta', () => {
    const e = emisionesDelCodigo("const a = c ? { x: 1, y: 2 } : { x: 1 }; return [{ json: a }];").emisiones[0];
    expect([...e.claves]).toEqual(['x']);
    expect([...e.vistas].sort()).toEqual(['x', 'y']);
    expect([...emisionesDelCodigo("return [{ json: { x: 1, y: undefined } }];").emisiones[0].claves]).toEqual(['x']);
  });
});

describe('rafaga: el consumidor LEE `textoDelTurno` de «Agrupar ráfaga» en código real, no solo lo nombra', () => {
  const con = (jsCode: string) => () => {
    const f = sintetico();
    f.nodes.push(un('Responder', [1400, 400], { type: 'n8n-nodes-base.code', parameters: { jsCode } }));
    f.connections.Agente = enl('Responder');
    return injertarRafaga(f, { ancla: ANCLA, campos: { texto: 'userInput' }, consumidor: 'Responder' });
  };
  it('lo lee: acceso directo, por una variable, por desestructuración, con `$node` o con el ayudante `cnPrimero`', () => {
    expect(con("return [{ json: { t: $('Agrupar ráfaga').first().json.textoDelTurno } }];")).not.toThrow();
    expect(con("const a = $('Agrupar ráfaga').first().json; return [{ json: { t: a['textoDelTurno'] } }];")).not.toThrow();
    expect(con("const { textoDelTurno } = $('Agrupar ráfaga').item.json; return [{ json: { textoDelTurno } }];")).not.toThrow();
    expect(con("return [{ json: { t: $node['Agrupar ráfaga'].json.textoDelTurno } }];")).not.toThrow();
    expect(con("const r = cnPrimero('Agrupar ráfaga') || {}; return [{ json: { t: r.textoDelTurno } }];")).not.toThrow();
  });
  it('NEGADA: un Code cuya única mención es un comentario o una cadena NO lo lee', () => {
    const no = /no lee `textoDelTurno` de «Agrupar ráfaga»/;
    expect(con("// lee $('Agrupar ráfaga').first().json.textoDelTurno\nreturn [{ json: {} }];")).toThrow(no);
    expect(con("/* textoDelTurno de Agrupar ráfaga */ return [{ json: {} }];")).toThrow(no);
    expect(con("const nota = \"$('Agrupar ráfaga').first().json.textoDelTurno\"; return [{ json: { nota } }];")).toThrow(no);
    expect(con("const a = $('Agrupar ráfaga').first().json; return [{ json: { t: a.rafaga, x: $json.textoDelTurno } }];")).toThrow(no); // lee otra cosa de la ráfaga y `textoDelTurno` de otro lado
    expect(con("const t = $('Otro nodo').first().json.textoDelTurno; const n = 'Agrupar ráfaga'; return [{ json: { t, n } }];")).toThrow(no);
    expect(con('return [{ json: { ')).toThrow(no); // no se puede analizar: no se da por bueno
  });
  it('en un nodo que no es Code, solo cuenta lo que va dentro de `{{ }}` de una expresión (`=`), no el texto del parámetro', () => {
    const arma = (parameters: Record<string, unknown>) => () => {
      const f = sintetico();
      nodo(f, 'Agente').parameters = parameters;
      return injertarRafaga(f, { ancla: ANCLA, campos: { texto: 'userInput' }, consumidor: 'Agente' });
    };
    const no = /«Agente» no lee `textoDelTurno` de «Agrupar ráfaga»/;
    expect(arma({ text: "={{ $('Agrupar ráfaga').first().json.textoDelTurno }}" })).not.toThrow();
    expect(arma({ opciones: { prompt: "=Hola {{ $json.nombre }}, dijo: {{ $('Agrupar ráfaga').item.json.textoDelTurno || '' }}" } })).not.toThrow();
    expect(arma({ text: "=El texto del turno sale de Agrupar ráfaga: textoDelTurno" })).toThrow(no); // texto del prompt, no expresión
    expect(arma({ text: "Agrupar ráfaga textoDelTurno {{ $('Agrupar ráfaga').first().json.textoDelTurno }}" })).toThrow(no); // no empieza con `=`: n8n no la evalúa
    expect(arma({ text: "={{ 'Agrupar ráfaga textoDelTurno' }}" })).toThrow(no); // una cadena dentro de la expresión
    expect(arma({ text: "={{ $('Agrupar ráfaga').first().json.rafaga }} y {{ $json.textoDelTurno }}" })).toThrow(no);
  });
});

describe('rafaga: la `puerta` no puede apagar la ráfaga en silencio (constante falsa, campo que el productor no emite)', () => {
  const con = (puerta: string) => () => armado({ puerta });
  it('control: una puerta que lee campos que el productor SÍ emite arma (y `true`, la de por defecto)', () => {
    expect(con("n.eleccion === ''")).not.toThrow();
    expect(con("n['esComprobante'] !== true && n.tipo === 'text'")).not.toThrow();
    expect(con("n?.eleccion === ''")).not.toThrow();
    expect(con('true')).not.toThrow();
    expect(con("$('Config base').first().json.ok === true")).not.toThrow();
  });
  it('NEGADA: una puerta constante falsa («false», 0, null, undefined, !1, una comparación constante, `x && false`) es ERROR al armar', () => {
    for (const p of ['false', '0', 'null', 'undefined', '!1', "''", '1 === 2', "'a' === 'b'", "n.tipo === 'text' && false", '!true']) expect(con(p), p).toThrow(/constante falsa.*apagada en silencio/);
  });
  it('NEGADA: un campo que el productor no emite, `n.a.b.c`, `n` entero, `n[clave calculada]` o una expresión que no se analiza', () => {
    expect(con('n.noExiste === "x"')).toThrow(/la puerta lee n\.noExiste y «Normalizar entrada» no lo emite/);
    expect(con('n.a.b.c')).toThrow(/la puerta lee n\.a /);
    expect(con("n['otroInexistente'] === 1")).toThrow(/n\.otroInexistente/);
    expect(con("n.eleccion === '' && n.fantasma")).toThrow(/n\.fantasma/);
    expect(con('Object.keys(n).length > 0')).toThrow(/`n` usado entero/);
    expect(con('n[c] === 1')).toThrow(/clave calculada/);
    expect(con('n.tipo ===')).toThrow(/no es una expresión JS válida/);
    expect(con('1); (process')).toThrow(/una sola expresión/);
  });
  it('NEGADA con un productor que no declara el campo: lo mismo con `fuente` y con un campo que desaparece del normalizador', () => {
    const f = armado({ puerta: "n.eleccion === ''" });
    nodo(f, 'Normalizar entrada').parameters.jsCode = NORMALIZADOR_SINTETICO.replace(", eleccion: ''", '');
    expect(hallazgosDeLaRafaga(f).join('|')).toMatch(/la puerta lee n\.eleccion y «Normalizar entrada» no lo emite/);
    const g = sintetico();
    nodo(g, 'Normalizar entrada').parameters.jsCode = NORMALIZADOR_SINTETICO.replace(", eleccion: ''", '');
    expect(() => injertar(g, { ancla: ANCLA, fuente: 'Normalizar entrada', puerta: "n.eleccion === ''" })).toThrow(/la puerta lee n\.eleccion/);
  });
  it('la guardia sobre un flujo ya armado repite la verificación: una puerta retocada a mano a `false` o a un campo inexistente se ve', () => {
    for (const [mala, patron] of [['false', /constante falsa/], ['n.noExiste === 1', /la puerta lee n\.noExiste/]] as const) {
      const f = armado({ puerta: "n.eleccion === ''" });
      const si = nodo(f, NODO_RAFAGA_SI).parameters.conditions.conditions[0];
      si.leftValue = si.leftValue.replace("/*puerta*/(n.eleccion === '')/*fin*/", `/*puerta*/(${mala})/*fin*/`);
      expect(hallazgosDeLaRafaga(f).join('|'), mala).toMatch(patron);
    }
  });
});

describe('rafaga: M1, un retorno que no es un arreglo de `{ json }` resoluble es una emisión ABIERTA y sin claves (se niega); reasignación, homónimas y claves calculadas', () => {
  const R = "tipo: 'text', from: '1', phoneNumberId: '2', userInput: 't'";
  const con = (codigo: string) => () => {
    const f = sintetico();
    nodo(f, 'Normalizar entrada').parameters.jsCode = codigo;
    return injertarRafaga(f, { ancla: ANCLA, campos: { texto: 'userInput' }, consumidor: 'Agente' });
  };
  const NO_EMITE = /no emite /;

  it('controles: los patrones legítimos siguen armando (arreglo literal, lista con push, map con `{ json }`, retorno vacío, asignaciones de miembro sin reasignar)', () => {
    expect(con(`if (c) return []; return [{ json: { ${R}, mensajeId: 'x' } }];`)).not.toThrow();
    expect(con(`const out = []; for (const i of $input.all()) out.push({ json: { ${R}, mensajeId: 'x' } }); return out;`)).not.toThrow();
    expect(con(`return $input.all().map((i) => ({ json: { ${R}, mensajeId: 'x' } }));`)).not.toThrow();
    expect(con(`return $input.all().map((i) => { if (c) return { json: { ${R}, mensajeId: 'x' } }; return { json: { ${R}, mensajeId: 'y' } }; });`)).not.toThrow();
    expect(con(`const o = { ${R} }; o.mensajeId = 'x'; return [{ json: o }];`)).not.toThrow();
    expect(con(`const o = { ${R} }; o['mensajeId'] = 'x'; if (c) { return []; } return [{ json: o }];`)).not.toThrow();
  });
  it('NEGADA: un retorno temprano que pasa la entrada (`$input.all()`, una variable, o items sin envoltura `{ json }`) no se da por emitido', () => {
    expect(con(`if (c) return $input.all(); return [{ json: { ${R}, mensajeId: 'x' } }];`)).toThrow(NO_EMITE);
    expect(con(`const items = $input.all(); if (c) return items; return [{ json: { ${R}, mensajeId: 'x' } }];`)).toThrow(NO_EMITE);
    expect(con(`if (c) return [{ ${R}, mensajeId: 'x' }]; return [{ json: { ${R}, mensajeId: 'x' } }];`)).toThrow(NO_EMITE);
    expect(con(`if (c) { return [...$input.all()]; } return [{ json: { ${R}, mensajeId: 'x' } }];`)).toThrow(NO_EMITE);
    expect(con(`const out = []; out.push(...$input.all()); out.push({ json: { ${R}, mensajeId: 'x' } }); return out;`)).toThrow(NO_EMITE);
    expect(con(`return $input.all().map((i) => i);`)).toThrow(/no se encontró ningún|no emite/);
    // un retorno dentro de una función anidada es de esa función, no del código: no cuenta como retorno temprano
    expect(con(`const f = () => { return $input.all(); }; return [{ json: { ${R}, mensajeId: 'x' } }];`)).not.toThrow();
  });
  it('NEGADA: un `{ json }` fantasma que no sale (la plantilla existe, lo que se devuelve es la entrada) o que nunca se devuelve', () => {
    expect(con(`const plantilla = { json: { ${R}, mensajeId: 'x' } }; return $input.all();`)).toThrow(NO_EMITE);
    expect(con(`const plantilla = { json: { ${R}, mensajeId: 'x' } };`)).toThrow(/no se encontró ningún `\{ json: … \}`/);
  });
  it('NEGADA: reasignar el objeto DESPUÉS de una asignación de miembro la deja sin efecto (no se sabe a cuál objeto pertenece)', () => {
    expect(con(`let o = { ${R} }; o.mensajeId = 'x'; o = { ${R} }; return [{ json: o }];`)).toThrow(/no emite .*mensajeId/);
    expect(con(`let o = { ${R} }; Object.assign(o, { mensajeId: 'x' }); o = { ${R} }; return [{ json: o }];`)).toThrow(/no emite .*mensajeId/);
  });
  it('NEGADA (E5 y bloque): una variable homónima en OTRA función o en un bloque con la asignación de miembro no cuenta para el objeto que sale', () => {
    expect(con(`function g() { const o = { ${R} }; o.mensajeId = 'x'; return o; } const o = { ${R} }; return [{ json: o }];`)).toThrow(/no emite .*mensajeId/);
    expect(con(`const g = () => { const o = {}; o.mensajeId = 'x'; return o; }; const o = { ${R} }; return [{ json: o }];`)).toThrow(/no emite .*mensajeId/);
    expect(con(`const o = { ${R} }; { const o = { ${R} }; o.mensajeId = 'x'; } return [{ json: o }];`)).toThrow(/no emite .*mensajeId/);
  });
  it('NEGADA: `delete o[k]` u `o[k] = …` con una clave que no se pliega vacían las claves ya dadas', () => {
    expect(con(`const k = 'mensajeId'; const o = { ${R}, mensajeId: 'x' }; delete o[k]; return [{ json: o }];`)).toThrow(/no emite .*mensajeId/);
    expect(con(`const k = 'mensajeId'; const o = { ${R}, mensajeId: 'x' }; o[k] = undefined; return [{ json: o }];`)).toThrow(/no emite .*mensajeId/);
    expect(con(`const o = { ${R}, mensajeId: 'x' }; for (const k of Object.keys(o)) o[k] = null; return [{ json: o }];`)).toThrow(/no emite .*mensajeId/);
  });
  it('`emisionesDelCodigo`: el retorno no resoluble agrega una emisión abierta y sin claves', () => {
    const e = emisionesDelCodigo('if (c) return $input.all(); return [{ json: { a: 1 } }];').emisiones;
    expect(e).toHaveLength(2);
    expect(e[1].abierto).toBe(true);
    expect([...e[1].claves]).toEqual([]);
  });
});
