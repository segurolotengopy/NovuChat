/**
 * EL PROVEEDOR CLAUDE EN EL CONSTRUCTOR DEL CHAT (adaptador Gemini/Claude, PR-1, 14/12/2026): lo que necesita `Flujos/clientes/novuchat/construir.mjs` y la batería.
 * La pieza común y su guardia se prueban sin construir nada en `core/modelo-proveedor.test.ts`; aquí, el armado: con `gemini-*` el JSON es el versionado, con `claude-*` es el
 * mismo flujo con la cadena de Anthropic, y las guardias del constructor la hacen cumplir. (Está fuera de `core/` porque importa el constructor de un cliente, que a su vez
 * importa módulos: la frontera no deja que `core/` importe hacia arriba.)
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { LLAMADAS_AL_MODELO, NODOS_DEL_MODELO_CLAUDE, URL_ANTHROPIC, ANFITRION_ANTHROPIC, hallazgosDelModelo, injertarModeloClaude, nombreAnthropic, nombrePreparar } from '../../Flujos/src/core/modelo/modelo.mjs';
import { anfitrionPermitido, armarTenant, cargarDatos, CONFIG_BASE, AQUI as CARPETA_NOVUCHAT, guardias, salidaDe, validarDatos } from '../../Flujos/clientes/novuchat/construir.mjs';
import { leerProyecto } from '../../Flujos/src/core/sin-agente/construir.mjs';
import { ErrorDeUso, leerArgumentos, leerCredencial, limpiarSecretos, main as bateria } from '../../Flujos/clientes/novuchat/herramientas/bateria.mjs';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = Record<string, any>;
const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const clonar = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const nodo = (f: J, n: string): J => (f['nodes'] as J[]).find((x) => x['name'] === n) as J;

const datosClaude = (modelo: string): J => { const d = cargarDatos('novuchat.json') as J; d['datos'].modelo = modelo; return d; };
const armar = (modelo: string): J => {
  const d = datosClaude(modelo);
  validarDatos(d, 'novuchat.json');
  const proyecto = leerProyecto(CARPETA_NOVUCHAT, { ...CONFIG_BASE, variantes: [{ archivo: salidaDe('novuchat.json'), nombre: d['nombreFlujo'] }] }, {});
  return JSON.parse(armarTenant(proyecto, d, 'novuchat.json')) as J;
};
// El modelo es un parámetro: el del dato del tenant es el versionado; las dos variantes (Gemini y Claude) se arman en memoria con un id de cada familia.
const MODELO_DEL_DATO = String((cargarDatos('novuchat.json') as J)['datos'].modelo);
const MODELO_GEMINI = 'gemini-3.5-flash-lite';
const MODELO_CLAUDE = MODELO_DEL_DATO.startsWith('claude-') ? MODELO_DEL_DATO : 'claude-haiku-5-5';
const GEMINI = armar(MODELO_GEMINI);
const CLAUDE = armar(MODELO_CLAUDE);
const VERSIONADO = JSON.parse(readFileSync(join(RAIZ, 'Flujos/clientes/novuchat/chat-novuchat.novuchat.json'), 'utf8')) as J;

describe('el armado del chat según el dato `modelo`', () => {
  it('el flujo versionado es el que arma el dato `modelo` del tenant, ni un byte distinto', () => {
    expect(JSON.stringify(armar(MODELO_DEL_DATO))).toBe(JSON.stringify(VERSIONADO));
  });
  it('con gemini-* el flujo no trae nodos ni URL de Anthropic', () => {
    expect(GEMINI['nodes'].some((n: J) => NODOS_DEL_MODELO_CLAUDE.includes(n['name']))).toBe(false);
    expect(JSON.stringify(GEMINI)).not.toContain('api.anthropic.com');
  });
  it('con claude-* es el de Gemini con la cadena injertada (+4 nodos), y solo cambia el id del modelo inyectado en los datos', () => {
    expect(CLAUDE['nodes'].length).toBe(GEMINI['nodes'].length + 4);
    const esperado = injertarModeloClaude(clonar(GEMINI));
    // (los datos del tenant van inyectados en el código de varios nodos y llevan el id del modelo; el resto, igual, nodo por nodo y en el mismo orden)
    const sinId = (x: unknown): string => JSON.stringify(x).split(MODELO_CLAUDE).join(MODELO_GEMINI);
    expect(sinId(CLAUDE['nodes'])).toBe(sinId(esperado['nodes']));
    expect(sinId(CLAUDE['settings'])).toBe(sinId(esperado['settings']));
    // (las conexiones, sin importar el orden de las claves)
    const canon = (x: unknown): unknown => (Array.isArray(x) ? x.map(canon) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, canon((x as J)[k])])) : x);
    expect(JSON.stringify(canon(CLAUDE['connections']))).toBe(JSON.stringify(canon(esperado['connections'])));
  });
  it('lo que arma pasa las guardias del constructor (también las del indicador de escritura y las del modelo)', () => {
    expect(guardias('produccion', CLAUDE, datosClaude(MODELO_CLAUDE), 'chat-novuchat.novuchat.json')).toEqual([]);
    expect(guardias('produccion', GEMINI, datosClaude(MODELO_GEMINI), 'chat-novuchat.novuchat.json')).toEqual([]);
    expect(hallazgosDelModelo(CLAUDE)).toEqual([]);
  });
  it('el dato `modelo`: uno de Claude pasa, uno de otra familia se rechaza con el nombre del campo', () => {
    expect(() => validarDatos(datosClaude('claude-haiku-5-5'), 'novuchat.json')).not.toThrow();
    expect(() => validarDatos(datosClaude('gpt-5'), 'novuchat.json')).toThrow(/datos\.modelo/);
  });
  it('el anfitrión de Anthropic está en la lista, con su URL exacta; uno parecido, no', () => {
    expect(anfitrionPermitido('Llamar al modelo (Anthropic)', URL_ANTHROPIC)).toBe(true);
    expect(anfitrionPermitido('x', 'https://api.anthropic.com.evil.test/v1/messages')).toBe(false);
    expect(anfitrionPermitido('x', 'https://api.anthropic.com' + '@' + 'evil.test/v1/messages')).toBe(false);
    expect(ANFITRION_ANTHROPIC).toBe('api.anthropic.com');
  });
  it('el constructor hace cumplir la guardia: la clave de Gemini hacia Anthropic, o la cadena editada, no pasan `guardias`', () => {
    const f = clonar(CLAUDE); nodo(f, 'Llamar al modelo (Anthropic)')['credentials'] = { googlePalmApi: { id: '', name: 'x' } };
    expect(guardias('produccion', f, datosClaude('claude-haiku-5-5'), 'chat-novuchat.novuchat.json').join('\n')).toMatch(/modelo:/);
    const g = clonar(CLAUDE); nodo(g, nombrePreparar('Reintentar el modelo'))['parameters'].jsCode += '\n// editado';
    expect(guardias('produccion', g, datosClaude('claude-haiku-5-5'), 'chat-novuchat.novuchat.json').join('\n')).toMatch(/no es el nodo común/);
    expect(LLAMADAS_AL_MODELO.map((l) => nombreAnthropic(l.nodo))).toEqual(['Llamar al modelo (Anthropic)', 'Reintentar el modelo (Anthropic)']);
  });
});

describe('la batería con --anthropic (`herramientas/bateria.mjs`)', () => {
  const FALSA = 'sk-ant-' + 'x'.repeat(20); // una clave de mentira, armada por partes: ningún valor real en el repositorio
  const correr = async (args: string[]): Promise<J> => {
    let salida = '';
    const codigo = await bateria([...args, '--json'], { salida: (t: string) => { salida += t; }, error: () => undefined });
    expect(codigo).toBe(0);
    return JSON.parse(salida) as J;
  };
  it('los argumentos: --anthropic y --modelo se leen; --modelo solo con --anthropic y solo de Claude; no se combina con --vertex', () => {
    expect(leerArgumentos(['--anthropic'])).toMatchObject({ anthropic: true, modelo: null });
    expect(leerArgumentos(['--anthropic', '--modelo', 'claude-haiku-5-5'])).toMatchObject({ anthropic: true, modelo: 'claude-haiku-5-5' });
    for (const malo of [['--modelo', 'claude-haiku-5-5'], ['--anthropic', '--modelo', 'gemini-3.5-flash-lite'], ['--anthropic', '--vertex', 'mi-proyecto-1']]) expect(() => leerArgumentos(malo), malo.join(' ')).toThrow(ErrorDeUso);
    expect(leerArgumentos([])).toMatchObject({ anthropic: false });
  });
  it('la clave es ANTHROPIC_API_KEY: se busca por nombre, no se muestra, y la de Gemini no sirve para --anthropic', () => {
    const deps = (env: string) => ({ leerArchivo: (a: string) => (a === '.env' ? env : null), gcloudToken: () => '' });
    const o = leerArgumentos(['--anthropic']);
    expect(leerCredencial(o, deps('ANTHROPIC_API_KEY=' + FALSA + '\n'))).toMatchObject({ clave: FALSA, nombre: 'variable ANTHROPIC_API_KEY del entorno' });
    expect(() => leerCredencial(o, deps('GEMINI_API_KEY=' + 'AIza' + 'x'.repeat(24) + '\n'))).toThrow(/ANTHROPIC_API_KEY/);
    expect(limpiarSecretos(`error con ${FALSA} en el texto`)).not.toContain(FALSA);
  });
  it('--seco --anthropic recorre los mismos casos por el flujo de Claude y da lo mismo que con Gemini: turnos, mensajes, llamadas, reintentos, respaldos y 0 violaciones', async () => {
    const g = await correr(['--seco', '--n', '1']);
    const c = await correr(['--seco', '--anthropic', '--n', '1']);
    expect(c['modelo']).toBe('claude-haiku-5-5');
    expect(c['violaciones'].total).toBe(0);
    for (const k of ['turnos', 'mensajes', 'plantillas', 'llamadas', 'reintentos', 'turnosConModelo', 'turnosConRespaldo']) expect(c['total'][k], k).toBe(g['total'][k]);
    expect(c['total'].llamadas).toBeGreaterThan(0);
    expect(c['total'].reintentos).toBeGreaterThan(0);
  }, 120_000);
});
