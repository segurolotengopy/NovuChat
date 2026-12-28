/**
 * LA ENTRADA DEL RECEPTOR COMO CAPACIDAD DEL ENSAMBLADOR (29/11/2026): `Flujos/src/core/receptor/receptor.mjs` + la clave `receptor` del manifiesto.
 *
 *   A. Lo que arma: los 6 nodos desde la plantilla común (leídos, no copiados), sin WhatsApp Trigger, «Descartar repetidos» al destino (o al adaptador), idempotente.
 *   B. NEGADO: origen faltante, nodo faltante o duplicado, `wabaIdEsperado` no fijo, «Continue on Fail», destino inexistente o que no seguía al disparador, un
 *      Trigger que sigue presente, una ruta o URL literal (el marcador de ruta es `REEMPLAZAR_RUTA_RECEPTOR_<ID>` y único entre todos los manifiestos).
 *   C. El adaptador `evento-como-trigger.js`: entrega a «¿Es un mensaje?» el MISMO `$json` que daba el WhatsApp Trigger.
 *   D. El Demo B real, por el ensamblador: 106 nodos (105 + el «Menú por código»), ningún `whatsAppTrigger`, ninguna ruta ni URL literal (la condición 1 de CEAMI).
 */
import { afterEach, describe, expect, it } from 'vitest';
import vm from 'node:vm';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { sinValoresReales } from '../lib/copia-de-flujos';
import { ensamblarEnMemoria, RAIZ_FLUJOS, verificarFlujo } from '../../scripts/ensamblar-flujo.mjs';
import {
  FORMA_DEL_MARCADOR_DE_RUTA, NODOS_DEL_RECEPTOR, ORIGEN_DEL_RECEPTOR, injertarReceptor, leerReceptorDeOrigen, quitarReceptor, validarOpciones,
  type OpcionesDelReceptor,
} from '../../../Flujos/src/core/receptor/receptor.mjs';

type J = Record<string, any>;
const DEMO_B = 'clientes/demo-b/demo-b-venta-cobro.json';
const ADAPTADOR = join(RAIZ_FLUJOS, 'src/core/receptor/evento-como-trigger.js');
const dirs: string[] = [];
// Cada copia se borra al terminar su caso, no al final de la suite: en muchas máquinas `/tmp` es memoria (25/12/2026).
afterEach(() => { while (dirs.length) rmSync(dirs.pop()!, { recursive: true, force: true }); });
const copiarComunes = (dir: string): void => { for (const c of ['src', 'prompts', 'manifiestos']) cpSync(join(RAIZ_FLUJOS, c), join(dir, c), { recursive: true, filter: sinValoresReales }); };
const copia = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

const OPC: OpcionesDelReceptor = {
  quitar: 'WhatsApp Trigger', destino: '¿Es un mensaje?', marcadorRuta: 'REEMPLAZAR_RUTA_RECEPTOR_PRUEBA', wabaIdEsperado: 'REEMPLAZAR_WABA_ID_PRUEBA', adaptador: 'Evento del receptor',
};
const base = (): J => ({
  nodes: [
    { id: 't', name: 'WhatsApp Trigger', type: 'n8n-nodes-base.whatsAppTrigger', typeVersion: 1, position: [-300, 300], parameters: { updates: ['messages'] } },
    { id: 'm', name: '¿Es un mensaje?', type: 'n8n-nodes-base.if', typeVersion: 2.2, position: [-80, 300], parameters: {} },
  ],
  connections: { 'WhatsApp Trigger': { main: [[{ node: '¿Es un mensaje?', type: 'main', index: 0 }]] } },
});
const origen = () => leerReceptorDeOrigen();
const nombres = (f: J) => f.nodes.map((n: J) => n.name as string);
const conexion = (f: J, de: string) => (f.connections[de]?.main ?? []).map((l: J[]) => l.map((x) => x.node));

describe('A. Lo que arma', () => {
  it('reemplaza el WhatsApp Trigger por los 6 nodos y el adaptador; «Descartar repetidos» → adaptador → destino', () => {
    const f = injertarReceptor(base(), OPC);
    expect(nombres(f)).toEqual([...NODOS_DEL_RECEPTOR, 'Evento del receptor', '¿Es un mensaje?']);
    expect(f.nodes.some((n: J) => n.type === 'n8n-nodes-base.whatsAppTrigger')).toBe(false);
    expect(f.connections['WhatsApp Trigger']).toBeUndefined();
    expect(conexion(f, 'Descartar repetidos')).toEqual([['Evento del receptor']]);
    expect(conexion(f, 'Evento del receptor')).toEqual([['¿Es un mensaje?']]);
    expect(conexion(f, 'Entrega del receptor')).toEqual([['Verificar firma con el receptor']]);
    expect(f.nodes.find((n: J) => n.name === 'Evento del receptor').position).toEqual([-300, 300]); // el lugar del disparador
  });

  it('sin `adaptador`: «Descartar repetidos» va directo al destino (el flujo ya lee el evento del receptor)', () => {
    const { adaptador: _a, ...sin } = OPC;
    const f = injertarReceptor(base(), sin);
    expect(nombres(f)).toEqual([...NODOS_DEL_RECEPTOR, '¿Es un mensaje?']);
    expect(conexion(f, 'Descartar repetidos')).toEqual([['¿Es un mensaje?']]);
  });

  it('los 6 nodos son los de la plantilla común, con solo los datos sustituidos (se leen, no se copian)', () => {
    const f = injertarReceptor(base(), OPC);
    const o = origen();
    for (const n of o.nodes) {
      const texto = JSON.stringify(n).split('@@dato:receptor.ruta@@').join(OPC.marcadorRuta)
        .split('@@dato:receptor.urlVerificador@@').join('REEMPLAZAR_URL_VERIFICADOR_RECEPTOR').split('@@dato:receptor.wabaIdEsperado@@').join(OPC.wabaIdEsperado);
      expect(f.nodes.find((x: J) => x.name === n.name), n.name).toEqual(JSON.parse(texto));
    }
    expect(JSON.stringify(f)).not.toContain('@@dato:');
  });

  it('el verificador queda sin «Continue on Fail», con `wabaIdEsperado` fijo entre comillas; «Descartar repetidos» descarta entre ejecuciones; la ruta es un marcador', () => {
    const f = injertarReceptor(base(), OPC);
    const v = f.nodes.find((n: J) => n.name === 'Verificar firma con el receptor');
    expect(v.onError).toBeUndefined();
    expect(v.continueOnFail).toBeUndefined();
    expect(v.parameters.jsonBody).toContain('wabaIdEsperado: "REEMPLAZAR_WABA_ID_PRUEBA"');
    expect(f.nodes.find((n: J) => n.name === 'Descartar repetidos').parameters.operation).toBe('removeItemsSeenInPreviousExecutions');
    expect(f.nodes.find((n: J) => n.name === 'Entrega del receptor').parameters.path).toBe('REEMPLAZAR_RUTA_RECEPTOR_PRUEBA');
  });

  it('es idempotente: injertar sobre lo ya injertado da lo mismo (y quitar deja el resto intacto)', () => {
    const una = injertarReceptor(base(), OPC);
    const dos = injertarReceptor(copia(una), OPC);
    expect(JSON.stringify(dos)).toBe(JSON.stringify(una));
    const sin = quitarReceptor(copia(una), OPC);
    expect(nombres(sin)).toEqual(['¿Es un mensaje?']);
  });
});

describe('B. NEGADO', () => {
  const rechaza = (fn: () => unknown, patron: RegExp) => expect(fn).toThrow(patron);

  it('falta el origen (la plantilla común)', () => {
    rechaza(() => leerReceptorDeOrigen(join(tmpdir(), 'no-existe-origen.json')), /no existe el origen/);
  });

  it('un nodo de la plantilla falta o está duplicado', () => {
    const dir = mkdtempSync(join(tmpdir(), 'receptor-')); dirs.push(dir);
    const o = JSON.parse(readFileSync(ORIGEN_DEL_RECEPTOR, 'utf8')) as J;
    const sin = copia(o); sin.nodes = sin.nodes.filter((n: J) => n.name !== 'Rechazar (401)');
    writeFileSync(join(dir, 'sin.json'), JSON.stringify(sin));
    rechaza(() => leerReceptorDeOrigen(join(dir, 'sin.json')), /no trae el nodo «Rechazar \(401\)»/);
    const dup = copia(o); dup.nodes.push(copia(o.nodes.find((n: J) => n.name === 'Aceptar (200)')));
    writeFileSync(join(dir, 'dup.json'), JSON.stringify(dup));
    rechaza(() => leerReceptorDeOrigen(join(dir, 'dup.json')), /más de una vez/);
  });

  it('`wabaIdEsperado` no fijo: ni 6 a 25 dígitos ni un marcador REEMPLAZAR_WABA_ID_*', () => {
    for (const malo of ['={{ $json.waba }}', '12345', '1'.repeat(26), 'reemplazar_waba_id_x', 'REEMPLAZAR_OTRA_COSA', '123456"; x', '']) {
      rechaza(() => injertarReceptor(base(), { ...OPC, wabaIdEsperado: malo }), /wabaIdEsperado/);
    }
    // 6 a 25 dígitos sí vale (la guardia es la de Walisuma); lo que no puede estar en el repositorio es un id real (lo frena el saneo).
    expect(() => injertarReceptor(base(), { ...OPC, wabaIdEsperado: '123456' })).not.toThrow();
  });

  it('el origen trae `wabaIdEsperado` como expresión en vez de fijo entre comillas', () => {
    const o = origen();
    const v = o.nodes.find((n: J) => n.name === 'Verificar firma con el receptor')!;
    v.parameters.jsonBody = v.parameters.jsonBody.replace('wabaIdEsperado: "@@dato:receptor.wabaIdEsperado@@"', 'wabaIdEsperado: ($json.waba)');
    rechaza(() => injertarReceptor(base(), OPC, o), /FIJO entre comillas/);
  });

  it('«Continue on Fail» u `onError` en el verificador', () => {
    for (const clave of ['onError', 'continueOnFail']) {
      const o = origen();
      o.nodes.find((n: J) => n.name === 'Verificar firma con el receptor')![clave] = clave === 'onError' ? 'continueRegularOutput' : true;
      rechaza(() => injertarReceptor(base(), OPC, o), /Continue on Fail/);
    }
  });

  it('«Descartar repetidos» que no descarta entre ejecuciones', () => {
    const o = origen();
    o.nodes.find((n: J) => n.name === 'Descartar repetidos')!.parameters.operation = 'removeDuplicateInputItems';
    rechaza(() => injertarReceptor(base(), OPC, o), /entre ejecuciones/);
  });

  it('el destino no existe, o no es el que seguía al disparador', () => {
    rechaza(() => injertarReceptor(base(), { ...OPC, destino: 'No existe' }), /no tiene el destino/);
    const f = base(); f.nodes.push({ id: 'o', name: 'Otro', type: 'n8n-nodes-base.set', parameters: {} });
    rechaza(() => injertarReceptor(f, { ...OPC, destino: 'Otro' }), /no es el nodo que seguía/);
  });

  it('un Trigger que sigue presente tras ensamblar (el manifiesto nombra otro nodo en `quitar`)', () => {
    const f = base(); f.nodes[0].name = 'Disparador de Meta'; f.connections['Disparador de Meta'] = f.connections['WhatsApp Trigger']; delete f.connections['WhatsApp Trigger'];
    rechaza(() => injertarReceptor(f, OPC), /sigue teniendo un nodo whatsAppTrigger/);
    // Y `quitar` nunca borra un nodo que no es un disparador de WhatsApp.
    const g = base(); g.nodes[0].type = 'n8n-nodes-base.set';
    rechaza(() => injertarReceptor(g, OPC), /no es un WhatsApp Trigger/);
  });

  it('el marcador de ruta es un marcador, nunca una ruta ni una URL reales', () => {
    expect(FORMA_DEL_MARCADOR_DE_RUTA.test('REEMPLAZAR_RUTA_RECEPTOR_DEMO_B')).toBe(true);
    for (const malo of ['una-ruta-real-abc', 'https://n8n.ejemplo.tld/webhook/abc', 'REEMPLAZAR_RUTA_X', 'REEMPLAZAR_RUTA_RECEPTOR_', 'REEMPLAZAR_RUTA_RECEPTOR_x', 'REEMPLAZAR_RUTA_RECEPTOR_A/ruta', ' REEMPLAZAR_RUTA_RECEPTOR_A', 'REEMPLAZAR_RUTA_RECEPTOR_A\n']) {
      expect(FORMA_DEL_MARCADOR_DE_RUTA.test(malo), malo).toBe(false);
      rechaza(() => validarOpciones({ ...OPC, marcadorRuta: malo }), /marcadorRuta/);
    }
  });

  it('el marcador de ruta es ÚNICO entre todos los manifiestos (la ruta es de la línea, no del comercio)', () => {
    const duplicados = (lista: { manifiesto: string; marcador: string }[]): string[] => {
      const vistos = new Map<string, string>(); const dup: string[] = [];
      for (const { manifiesto, marcador } of lista) { if (vistos.has(marcador)) dup.push(`${marcador}: ${vistos.get(marcador)} y ${manifiesto}`); else vistos.set(marcador, manifiesto); }
      return dup;
    };
    const archivos = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? archivos(p) : p.endsWith('.json') ? [p] : []; });
    const reales = archivos(join(RAIZ_FLUJOS, 'manifiestos')).flatMap((p) => {
      const m = JSON.parse(readFileSync(p, 'utf8')) as J;
      return m.receptor ? [{ manifiesto: String(m.flujo), marcador: String(m.receptor.marcadorRuta) }] : [];
    });
    expect(reales.length).toBeGreaterThanOrEqual(1);
    for (const r of reales) expect(FORMA_DEL_MARCADOR_DE_RUTA.test(r.marcador), r.manifiesto).toBe(true);
    expect(duplicados(reales)).toEqual([]);
    // La contraprueba: dos manifiestos con el mismo marcador FALLAN.
    expect(duplicados([...reales, { manifiesto: 'otro.json', marcador: reales[0]!.marcador }])).toHaveLength(1);
  });

  it('clave desconocida, falta de `destino` y adaptador con nombre de un nodo de la entrada', () => {
    rechaza(() => validarOpciones({ ...OPC, ruta: 'x' }), /clave desconocida/);
    rechaza(() => validarOpciones({ ...OPC, destino: '' }), /falta `destino`/);
    rechaza(() => validarOpciones({ ...OPC, adaptador: 'Descartar repetidos' }), /adaptador/);
    rechaza(() => validarOpciones({ ...OPC, urlVerificador: 'https://interno.ejemplo.tld/v' }), /urlVerificador/);
  });

  it('una nota con la ruta o una URL de webhook en la plantilla', () => {
    const o = origen();
    o.nodes.find((n: J) => n.name === 'Aceptar (200)')!.notes = 'ver https://n8n.ejemplo.tld/webhook/abc';
    rechaza(() => injertarReceptor(base(), OPC, o), /mencionan una URL/);
  });
});

describe('C. El adaptador: el `$json` que llega al destino es IDÉNTICO al del WhatsApp Trigger', () => {
  const codigo = readFileSync(ADAPTADOR, 'utf8');
  /** Corre el código del nodo con un `$('Entrega del receptor')` de mentira. Devuelve lo que emite. */
  const correr = (cuerpo: unknown, fuente = codigo): { json: unknown }[] => {
    const nodo = (nombre: string) => { if (nombre !== 'Entrega del receptor') throw new Error('nodo inesperado'); return { first: () => ({ json: { body: cuerpo, headers: {} } }) }; };
    // `vm.compileFunction` (el camino de `pruebas/lib/flujo.ts`), nunca `new Function`: lista cerrada de `new-function-permitidos.json`.
    return vm.compileFunction(fuente, ['$'])(nodo) as { json: unknown }[];
  };
  const valor = (extra: J = {}): J => ({
    messaging_product: 'whatsapp', metadata: { display_phone_number: '59100000000', phone_number_id: 'PHONE_SINTETICO' },
    contacts: [{ profile: { name: 'Prueba' }, wa_id: '59100000001' }],
    messages: [{ from: '59100000001', id: 'wamid.SINTETICO', timestamp: '1700000000', type: 'text', text: { body: 'hola' } }], ...extra,
  });
  const eventos: [string, J][] = [
    ['un texto', valor()],
    ['un botón interactivo', valor({ messages: [{ from: '59100000001', id: 'wamid.2', type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: 'b1', title: 'Sí' } } }] })],
    ['una imagen', valor({ messages: [{ from: '59100000001', id: 'wamid.3', type: 'image', image: { id: 'MEDIA', mime_type: 'image/jpeg' } }] })],
    ['un acuse de estado', { messaging_product: 'whatsapp', metadata: { phone_number_id: 'PHONE_SINTETICO' }, statuses: [{ id: 'wamid.4', status: 'delivered', recipient_id: '59100000001' }] }],
  ];

  it.each(eventos)('%s: sale el mismo objeto `value`, sin agregar ni quitar claves', (_n, v) => {
    for (const cuerpo of [{ field: 'messages', value: v }, { value: v }]) {
      const salida = correr(cuerpo);
      expect(salida).toHaveLength(1);
      expect(salida[0]!.json).toEqual(v); // lo que el Trigger ponía en `$json`
      expect(Object.keys(salida[0]!.json as J).sort()).toEqual(Object.keys(v).sort());
    }
  });

  it('lo que el Trigger tampoco habría entregado se descarta: otro `field`, sin `value`, `value` que no es un objeto', () => {
    expect(correr({ field: 'message_template_status_update', value: valor() })).toEqual([]);
    expect(correr({ field: 'messages' })).toEqual([]);
    expect(correr({ value: 'texto' })).toEqual([]);
    expect(correr({ value: [valor()] })).toEqual([]);
    expect(correr(null)).toEqual([]);
  });

  it('MUTACIÓN: un adaptador que altera una clave, o que devuelve el veredicto, ya no es idéntico', () => {
    const v = eventos[0]![1];
    const sinMessages = codigo.replace('return ectEvento ? [{ json: ectEvento }] : [];', 'return ectEvento ? [{ json: { ...ectEvento, messages: [] } }] : [];');
    expect(sinMessages).not.toBe(codigo);
    expect(correr({ field: 'messages', value: v }, sinMessages)[0]!.json).not.toEqual(v);
    const conExtra = codigo.replace('[{ json: ectEvento }]', '[{ json: { ...ectEvento, extra: 1 } }]');
    expect(correr({ field: 'messages', value: v }, conExtra)[0]!.json).not.toEqual(v);
  });

  it('el destino de «Descartar repetidos» ES el adaptador, y quitarlo deja al destino sin `messages` (la mutación falla)', () => {
    const con = injertarReceptor(base(), OPC);
    expect(conexion(con, 'Descartar repetidos')).toEqual([['Evento del receptor']]);
    const { adaptador: _a, ...sin } = OPC;
    const sinAdaptador = injertarReceptor(base(), sin);
    // Sin el adaptador, lo que entra a «¿Es un mensaje?» es el veredicto del verificador: no trae `messages`.
    expect(conexion(sinAdaptador, 'Descartar repetidos')).toEqual([['¿Es un mensaje?']]);
    expect(conexion(sinAdaptador, 'Descartar repetidos')).not.toEqual(conexion(con, 'Descartar repetidos'));
  });
});

// B3a (29/11/2026): las comprobaciones D corren también sobre CEAMI, GENERADO desde el lienzo del Demo B con su propio receptor.
const CEAMI = 'clientes/ceami-demo/ceami-demo.json';
describe.each([
  { flujo: CEAMI, ruta: 'REEMPLAZAR_RUTA_RECEPTOR_CEAMI_DEMO', waba: 'REEMPLAZAR_WABA_ID_CEAMI_DEMO', ajena: 'REEMPLAZAR_RUTA_RECEPTOR_DEMO_B' },
])('D. $flujo (generado desde el lienzo), por el ensamblador', ({ flujo, ruta, waba, ajena }) => {
  const real = (): J => JSON.parse(ensamblarEnMemoria(flujo).texto) as J;
  it('106 nodos, ningún whatsAppTrigger, «Entrega del receptor» como única entrada de WhatsApp y el adaptador entre «Descartar repetidos» y «¿Es un mensaje?»', () => {
    const f = real();
    expect(f.nodes).toHaveLength(106);
    expect(f.nodes.filter((n: J) => /whatsAppTrigger/i.test(String(n.type)))).toEqual([]);
    expect(f.nodes.filter((n: J) => n.type === 'n8n-nodes-base.webhook').map((n: J) => n.name).sort()).toEqual(['Carrito del catálogo', 'Entrega del receptor']);
    expect(conexion(f, 'Descartar repetidos')).toEqual([['Evento del receptor']]);
    expect(conexion(f, 'Evento del receptor')).toEqual([['¿Es un mensaje?']]);
    expect(f.nodes.find((n: J) => n.name === 'Evento del receptor').parameters.jsCode).toBe(readFileSync(ADAPTADOR, 'utf8').replace(/\n$/, ''));
    const v = f.nodes.find((n: J) => n.name === 'Verificar firma con el receptor');
    expect(v.onError).toBeUndefined();
    expect(v.continueOnFail).toBeUndefined();
    expect(String(v.parameters.jsonBody)).toContain(`wabaIdEsperado: "${waba}"`);
  });
  it('ninguna ruta ni URL literal: la ruta de entrada es SU marcador (no el del lienzo) y el verificador un marcador', () => {
    const f = real(); const texto = JSON.stringify(f);
    expect(f.nodes.find((n: J) => n.name === 'Entrega del receptor').parameters.path).toBe(ruta);
    expect(texto).not.toContain(ajena);
    expect(f.nodes.find((n: J) => n.name === 'Verificar firma con el receptor').parameters.url).toBe('REEMPLAZAR_URL_VERIFICADOR_RECEPTOR');
    expect(texto).not.toMatch(/\/webhook(-test)?\//);
    const propios = f.nodes.filter((n: J) => [...NODOS_DEL_RECEPTOR, 'Evento del receptor'].includes(n.name));
    expect(propios).toHaveLength(7);
    expect(JSON.stringify(propios)).not.toMatch(/https?:\/\//);
    expect(texto).not.toContain('@@dato:');
  });
  it('el JSON versionado es idéntico a lo generado; editarlo a mano (un «Continue on Fail» en el verificador) lo hace diferir', () => {
    expect(verificarFlujo(flujo).estado).toBe('identico');
    const dir = mkdtempSync(join(tmpdir(), 'receptor-raiz-')); dirs.push(dir);
    // Lo que lee el ensamblador para ESTE flujo: las tres carpetas comunes, el flujo y su lienzo (el Demo B).
    copiarComunes(dir);
    for (const f of [flujo, DEMO_B]) { mkdirSync(dirname(join(dir, f)), { recursive: true }); cpSync(join(RAIZ_FLUJOS, f), join(dir, f)); }
    const j = JSON.parse(readFileSync(join(RAIZ_FLUJOS, flujo), 'utf8')) as J;
    j.nodes.find((n: J) => n.name === 'Verificar firma con el receptor').onError = 'continueRegularOutput';
    writeFileSync(join(dir, flujo), JSON.stringify(j, null, 2) + '\n');
    expect(verificarFlujo(flujo, dir).estado).toBe('difiere');
  });
});

describe('D. El Demo B real, por el ensamblador', () => {
  const real = (): J => JSON.parse(ensamblarEnMemoria(DEMO_B).texto) as J;

  it('106 nodos (105 + «Menú por código», B2), ningún whatsAppTrigger, «Entrega del receptor» como única entrada de WhatsApp y el adaptador entre «Descartar repetidos» y «¿Es un mensaje?»', () => {
    const f = real();
    expect(f.nodes).toHaveLength(106);
    expect(f.nodes.filter((n: J) => /whatsAppTrigger/i.test(String(n.type)))).toEqual([]);
    expect(f.nodes.filter((n: J) => n.type === 'n8n-nodes-base.webhook').map((n: J) => n.name).sort()).toEqual(['Carrito del catálogo', 'Entrega del receptor']);
    expect(conexion(f, 'Descartar repetidos')).toEqual([['Evento del receptor']]);
    expect(conexion(f, 'Evento del receptor')).toEqual([['¿Es un mensaje?']]);
    expect(f.nodes.find((n: J) => n.name === 'Evento del receptor').parameters.jsCode).toBe(readFileSync(ADAPTADOR, 'utf8').replace(/\n$/, ''));
  });

  it('ninguna ruta ni URL literal: la ruta de entrada es el marcador del manifiesto y el verificador un marcador', () => {
    const f = real(); const texto = JSON.stringify(f);
    expect(f.nodes.find((n: J) => n.name === 'Entrega del receptor').parameters.path).toBe('REEMPLAZAR_RUTA_RECEPTOR_DEMO_B');
    expect(f.nodes.find((n: J) => n.name === 'Verificar firma con el receptor').parameters.url).toBe('REEMPLAZAR_URL_VERIFICADOR_RECEPTOR');
    expect(texto).not.toMatch(/\/webhook(-test)?\//);
    // Los 6 nodos de la entrada y el adaptador no llevan ninguna URL literal (ni las notas): solo marcadores.
    const propios = f.nodes.filter((n: J) => [...NODOS_DEL_RECEPTOR, 'Evento del receptor'].includes(n.name));
    expect(propios).toHaveLength(7);
    expect(JSON.stringify(propios)).not.toMatch(/https?:\/\//);
    expect(texto).not.toContain('@@dato:');
  });

  it('el JSON versionado es idéntico a lo ensamblado; editarlo a mano (un «Continue on Fail» en el verificador) lo hace diferir', () => {
    expect(verificarFlujo(DEMO_B).estado).toBe('identico');
    const dir = mkdtempSync(join(tmpdir(), 'receptor-raiz-')); dirs.push(dir);
    copiarComunes(dir);
    mkdirSync(join(dir, 'clientes/demo-b'), { recursive: true });
    const j = JSON.parse(readFileSync(join(RAIZ_FLUJOS, DEMO_B), 'utf8')) as J;
    j.nodes.find((n: J) => n.name === 'Verificar firma con el receptor').onError = 'continueRegularOutput';
    writeFileSync(join(dir, DEMO_B), JSON.stringify(j, null, 2) + '\n');
    const r = verificarFlujo(DEMO_B, dir);
    expect(r.estado).toBe('difiere');
    expect(r.diferencias).toContain('receptor');
  });
});

// 03/12/2026: el Demo A entra por el receptor (86 → 92), mismo patrón que el Demo B; versionado, sin publicar.
const DEMO_A = 'clientes/demo-a/demo-a-agendamiento.json';
describe('E. El Demo A real, por el ensamblador', () => {
  const real = (): J => JSON.parse(ensamblarEnMemoria(DEMO_A).texto) as J;

  it('92 nodos, ningún whatsAppTrigger, «Entrega del receptor» como único webhook y el adaptador entre «Descartar repetidos» y «¿Es un mensaje?»', () => {
    const f = real();
    expect(f.nodes).toHaveLength(92);
    expect(f.nodes.filter((n: J) => /whatsAppTrigger/i.test(String(n.type)))).toEqual([]);
    expect(f.nodes.filter((n: J) => n.type === 'n8n-nodes-base.webhook').map((n: J) => n.name)).toEqual(['Entrega del receptor']);
    expect(conexion(f, 'Descartar repetidos')).toEqual([['Evento del receptor']]);
    expect(conexion(f, 'Evento del receptor')).toEqual([['¿Es un mensaje?']]);
    expect(f.nodes.find((n: J) => n.name === 'Evento del receptor').parameters.jsCode).toBe(readFileSync(ADAPTADOR, 'utf8').replace(/\n$/, ''));
  });

  it('ruta y waba son los marcadores del Demo A; ninguna URL literal; sin «Continue on Fail»', () => {
    const f = real(); const texto = JSON.stringify(f);
    expect(f.nodes.find((n: J) => n.name === 'Entrega del receptor').parameters.path).toBe('REEMPLAZAR_RUTA_RECEPTOR_DEMO_A');
    const v = f.nodes.find((n: J) => n.name === 'Verificar firma con el receptor');
    expect(v.parameters.url).toBe('REEMPLAZAR_URL_VERIFICADOR_RECEPTOR');
    expect(String(v.parameters.jsonBody)).toContain('wabaIdEsperado: "REEMPLAZAR_WABA_ID_DEMO_A"');
    expect(v.onError).toBeUndefined();
    expect(v.continueOnFail).toBeUndefined();
    expect(texto).not.toMatch(/\/webhook(-test)?\//);
    const propios = f.nodes.filter((n: J) => [...NODOS_DEL_RECEPTOR, 'Evento del receptor'].includes(n.name));
    expect(propios).toHaveLength(7);
    expect(JSON.stringify(propios)).not.toMatch(/https?:\/\//);
    expect(texto).not.toContain('@@dato:');
  });

  it('el JSON versionado es idéntico a lo ensamblado; un `onError` puesto a mano en el verificador lo hace diferir por «receptor»', () => {
    expect(verificarFlujo(DEMO_A).estado).toBe('identico');
    const dir = mkdtempSync(join(tmpdir(), 'receptor-raiz-a-')); dirs.push(dir);
    copiarComunes(dir);
    mkdirSync(join(dir, 'clientes/demo-a'), { recursive: true });
    const j = JSON.parse(readFileSync(join(RAIZ_FLUJOS, DEMO_A), 'utf8')) as J;
    j.nodes.find((n: J) => n.name === 'Verificar firma con el receptor').onError = 'continueRegularOutput';
    writeFileSync(join(dir, DEMO_A), JSON.stringify(j, null, 2) + '\n');
    const r = verificarFlujo(DEMO_A, dir);
    expect(r.estado).toBe('difiere');
    expect(r.diferencias).toContain('receptor');
  });
});
