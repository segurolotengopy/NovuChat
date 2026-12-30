/**
 * `scripts/plataforma/datos-asistente.mjs --accion consola`, con una base EN MEMORIA y un flujo FICTICIO (sin emulador).
 * Se escribe negando: el seco no escribe, lo que el flujo no soporta no se enciende y la auditoría no lleva valores.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import * as validador from '../../functions/src/central/asistente/datosAsistente.js';
import { CAMPOS_DE_CONSOLA, datosDeConsolaParaElFlujo, huellaDeTexto } from '../../functions/src/central/asistente/datosDeConsola.js';
import { IDS_RESPUESTAS } from '../../functions/src/central/campos-del-asistente.js';
import { leerTelefonosDePrueba } from '../../functions/src/core/conversacion/salidaCampana.js';
// @ts-expect-error script sin tipos
import { CAMPOS_DE_CONSOLA as DEL_SCRIPT, RESPUESTAS_EN_EL_FLUJO, analizarArgumentos, diasQuePisanElCierrePorTienda, ejecutar } from '../../scripts/plataforma/datos-asistente.mjs';

const T = 'consola-ficticia';
const dir = mkdtempSync(join(tmpdir(), 'consola-script-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const BORRAR = Symbol('borrar');
const FieldValue = { delete: () => BORRAR, serverTimestamp: () => 'ahora' };
type Doc = Record<string, unknown>;
let docs: Map<string, Doc>;
let auditoria = 0;
const foto = (ruta: string) => {
  const d = docs.get(ruta);
  return { exists: d !== undefined, id: ruta.split('/').at(-1), data: () => d, get: (k: string) => d?.[k] };
};
const ref = (ruta: string): unknown => ({
  ruta,
  get: async () => foto(ruta),
  collection: (nombre: string) => ({
    doc: (id?: string) => ref(`${ruta}/${nombre}/${id ?? `auto${auditoria++}`}`),
    get: async () => ({ docs: [...docs.keys()].filter((k) => k.startsWith(`${ruta}/${nombre}/`)).map(foto) }),
  }),
});
const db = {
  doc: ref,
  runTransaction: async (fn: (tx: unknown) => Promise<void>) => fn({
    get: async (r: { ruta: string }) => foto(r.ruta),
    create: (r: { ruta: string }, d: Doc) => docs.set(r.ruta, d),
    update: (r: { ruta: string }, cambios: Doc) => {
      const d = structuredClone(docs.get(r.ruta)!);
      for (const [campo, v] of Object.entries(cambios)) {
        const [a, b] = campo.split('.') as [string, string];
        const dentro = (d[a] ??= {}) as Doc;
        if (v === BORRAR) delete dentro[b]; else dentro[b] = v;
      }
      docs.set(r.ruta, d);
    },
  }),
};

const NEGOCIO = {
  horarios: { lun: '10:00-19:00', mar: '10:00-19:00', mie: '10:00-19:00', jue: '10:00-19:00', vie: '10:00-19:00', sab: '10:00-17:00', dom: 'cerrado' },
  tratamiento: 'usted', estiloEmojis: 'ninguno', mensajeCierre: 'Gracias por escribirnos.', mensajeErrorTemporal: 'Tuvimos un inconveniente.',
  mensajeSaludo: 'Hola, soy el asistente de la tienda.',
  mensajes: { hablarConPersona: 'Le paso con el equipo.', imagen: 'Cuénteme por escrito qué busca.' },
};
const APROBADOS = Object.fromEntries((['mensajeCierre', 'mensajeErrorTemporal', 'mensajeSaludo'] as const).map((c) => [c, huellaDeTexto(NEGOCIO[c])]).concat(Object.entries(NEGOCIO.mensajes).map(([k, v]) => [k, huellaDeTexto(v)])));
const BASE: Record<string, unknown> = {
  tenantId: T,
  promptVoz: 'Atiendes la tienda ficticia.\n{TRATO}\n{EMOJIS}',
  frasesSalida: JSON.stringify({ 'g.despedidaTu': 'Chao', 'g.despedidaUsted': 'Hasta luego' }),
  derivacionIntros: JSON.stringify({ modelo_caido: 'Hubo un inconveniente.', quiere_hablar: 'Lo ve el equipo.' }),
  textos: JSON.stringify({ imagen: 'No veo la imagen.' }),
  vozDeConsola: JSON.stringify({ trato: { base: 'A', tu: 'B', usted: 'C' }, emojis: { base: 'D', ninguno: 'E', pocos: 'F', muchos: 'G' } }),
  horarioCierresPorTienda: '6:Centro:17:00,6:Sur:15:00',
};
let n = 0;
const flujo = (cambios: Record<string, unknown> = {}, codigo = 'const DC_RESPUESTAS = {}; function datosDeConsola() {} function vdSaludo() {}') => {
  const ruta = join(dir, `f${n++}.json`);
  const base = Object.entries({ ...BASE, ...cambios }).filter(([, v]) => v !== undefined).map(([name, value]) => ({ name, value }));
  writeFileSync(ruta, JSON.stringify({ nodes: [
    { name: 'Config base', parameters: { assignments: { assignments: base } } },
    { name: 'Config del negocio', parameters: { jsCode: codigo } },
  ] }));
  return ruta;
};

let salida: string[] = [];
const texto = () => salida.join('\n');
const consola = async (campos: string, extra: Record<string, unknown> = {}): Promise<number> => {
  salida = [];
  return ejecutar({ tenant: T, accion: 'consola', entorno: 'emulador', campos, flujo: flujo(), respaldo: join(dir, `r${n++}`, 'r.json'), ...extra }, {
    db, FieldValue, validador, leerTelefonos: leerTelefonosDePrueba, datosDeConsola: datosDeConsolaParaElFlujo, huellaDeTexto,
    log: (l: string) => salida.push(l), cargar: async () => { throw new Error('consola no carga Flujos/'); },
  }) as Promise<number>;
};
const interruptor = () => docs.get(`tenants/${T}`)!['datosAsistente'] as Doc | undefined;
const asientos = () => [...docs.entries()].filter(([k]) => k.includes('/auditoria/')).map(([, v]) => v);
const negocio = (cambios: Doc) => docs.set(`tenants/${T}/config/negocio`, { ...NEGOCIO, ...cambios });
beforeEach(() => { docs = new Map([[`tenants/${T}`, { estado: 'activo' }]]); negocio({}); });

/** Como se opera: el seco muestra la huella de los textos y esa huella va en `--aplicar`. */
const encender = async (campos: string, extra: Record<string, unknown> = {}): Promise<number> => {
  await consola(campos);
  const textos = /se aprueban: ([0-9a-f]{32})/.exec(texto())?.[1];
  return consola(campos, { aplicar: true, 'aprobado-por': 'prueba', textos, ...extra });
};

const TODOS = CAMPOS_DE_CONSOLA.join(',');

describe('consola', () => {
  it('la lista del script es la del servidor', () => {
    expect(DEL_SCRIPT).toEqual([...CAMPOS_DE_CONSOLA]);
  });

  it('el seco muestra por campo lo guardado, lo que viaja y lo de hoy, y no escribe', async () => {
    expect(await consola(TODOS)).toBe(1);
    for (const t of ['guardado: "usted"', 'viajaría: "usted"', 'el flujo usa hoy:', 'Seco']) expect(texto()).toContain(t);
    expect(interruptor()).toBeUndefined();
    expect(asientos()).toEqual([]);
  });

  it('aplicar escribe solo `consola`, con los nombres en la auditoría y sin valores', async () => {
    docs.set(`tenants/${T}`, { datosAsistente: { activo: false, telefonosDePrueba: ['59170000001'] } });
    expect(await encender(TODOS, { soloPrueba: true })).toBe(0);
    expect(interruptor()).toEqual({ activo: false, telefonosDePrueba: ['59170000001'], consola: { campos: [...CAMPOS_DE_CONSOLA], soloPrueba: true, aprobados: APROBADOS } });
    expect(asientos()).toHaveLength(1);
    expect(asientos()[0]).toMatchObject({ operacion: 'consola', campos: [...CAMPOS_DE_CONSOLA], soloPrueba: true });
    const asiento = JSON.stringify(asientos()[0]);
    for (const valor of [NEGOCIO.mensajeCierre, NEGOCIO.mensajeErrorTemporal, NEGOCIO.mensajeSaludo, '10:00', 'usted', '5917']) expect(asiento).not.toContain(valor);
  });

  it.each([
    ['campo sin guardar', 'tratamiento', { tratamiento: undefined }, {}],
    ['`vos`', 'tratamiento', { tratamiento: 'vos' }, {}],
    ['mensaje inválido', 'mensajeCierre', { mensajeCierre: 'Su pago fue acreditado.' }, {}],
    ['sin despedida', 'mensajeCierre', {}, { frasesSalida: '{}' }],
    ['sin introducción de error', 'mensajeErrorTemporal', {}, { derivacionIntros: '{}' }],
    ['respuesta inválida', 'mensajes', { mensajes: { imagen: 'Su pago fue acreditado.' } }, {}],
    ['respuesta que el flujo no tiene', 'mensajes', { mensajes: { audioLargo: 'Muy largo.' } }, {}],
    ['respuestas sin escribir', 'mensajes', { mensajes: {} }, {}],
    ['saludo sin presentarse', 'mensajeSaludo', { mensajeSaludo: 'Hola, soy Carla.' }, {}],
    ['sin {TRATO}', 'tratamiento', {}, { promptVoz: '{EMOJIS}' }],
    ['sin {EMOJIS}', 'estiloEmojis', {}, { promptVoz: '{TRATO}' }],
    ['sin la opción', 'tratamiento', {}, { vozDeConsola: undefined }],
    ['de otro comercio', 'horario', {}, { tenantId: 'otro-comercio' }],
  ])('NEGADO: %s', async (_que, campo, guardado, base) => {
    negocio(guardado);
    expect(await consola(`horario,${campo}`.replace('horario,horario', 'horario'), { flujo: flujo(base), aplicar: true })).toBe(2);
    expect(interruptor()).toBeUndefined();
    expect(asientos()).toEqual([]);
  });

  it('un texto editado después de encender se aprueba repitiendo la acción', async () => {
    expect(await encender('mensajeSaludo')).toBe(0);
    expect(await encender('mensajeSaludo')).toBe(0);
    expect(texto()).toContain('Sin diferencias');
    negocio({ mensajeSaludo: 'Buenas, soy el asistente nuevo.' });
    expect(await encender('mensajeSaludo')).toBe(0);
    expect((interruptor()!['consola'] as Doc)['aprobados']).toEqual({ mensajeSaludo: huellaDeTexto('Buenas, soy el asistente nuevo.') });
    expect(asientos()).toHaveLength(2);
  });

  it('NEGADO: aplicar un texto sin su huella, o cambiado después del seco', async () => {
    const op = { aplicar: true, 'aprobado-por': 'prueba' };
    expect(await consola('mensajeSaludo', op)).toBe(2);
    expect(await consola('mensajeSaludo')).toBe(1);
    const textos = /se aprueban: ([0-9a-f]{32})/.exec(texto())![1];
    negocio({ mensajeSaludo: 'Hola, soy el asistente cambiado.' });
    expect(await consola('mensajeSaludo', { ...op, textos })).toBe(2);
    expect(interruptor()).toBeUndefined();
  });

  it('NEGADO: el saludo, en un flujo que todavía no lo usa', async () => {
    expect(await consola('mensajeSaludo', { flujo: flujo({}, 'function datosDeConsola() {}'), aplicar: true, 'aprobado-por': 'prueba' })).toBe(2);
    expect(interruptor()).toBeUndefined();
  });

  it('NEGADO: las respuestas, en un flujo que todavía no las usa', async () => {
    expect(await consola('mensajes', { flujo: flujo({}, 'function datosDeConsola() {}'), aplicar: true, 'aprobado-por': 'prueba' })).toBe(2);
    expect(interruptor()).toBeUndefined();
  });

  it('la despedida se admite sin frase propia si el flujo la decide por código', async () => {
    const con = flujo({ frasesSalida: undefined }, "function datosDeConsola() {} salir({ tipo: 'despedida' });");
    expect(await consola('mensajeCierre', { flujo: con })).toBe(1);
  });

  it('la tabla de respuestas del script es la del servidor y la del flujo', () => {
    expect(Object.keys(RESPUESTAS_EN_EL_FLUJO)).toEqual([...IDS_RESPUESTAS]);
    const fuente = readFileSync(new URL('../../../Flujos/src/core/datos/datos-de-consola.js', import.meta.url), 'utf8');
    expect({ ...(runInNewContext(`${fuente};DC_RESPUESTAS`) as object) }).toEqual(RESPUESTAS_EN_EL_FLUJO);
  });

  it('NEGADO: un flujo que no lee datos de Configuración', async () => {
    expect(await consola('horario', { flujo: flujo({}, 'return [];'), aplicar: true })).toBe(2);
    expect(interruptor()).toBeUndefined();
  });

  it('con datos en vivo encendidos, la marca se busca en la versión vigente', async () => {
    docs.set(`tenants/${T}`, { datosAsistente: { activo: true, vigente: 1 } });
    docs.set(`tenants/${T}/versionesAsistente/1`, { claves: { promptVoz: 'Guion vivo sin marcas.' } });
    expect(await consola('tratamiento')).toBe(2);
    expect(texto()).toContain('no trae la marca {TRATO}');
  });

  it('horario: avisa los días en que Configuración vale para todas las tiendas', async () => {
    expect(await consola('horario')).toBe(1);
    expect(texto()).not.toContain('⚠ horario');
    negocio({ horarios: { ...NEGOCIO.horarios, sab: '10:00-19:00' } });
    expect(await consola('horario')).toBe(1);
    expect(texto()).toContain('⚠ horario (sab)');
    expect(diasQuePisanElCierrePorTienda({ dom: 'cerrado' }, '')).toEqual([]);
  });

  it('`ninguno` funciona siempre: sin validador, sin flujo y con lo guardado mal formado', async () => {
    docs.set(`tenants/${T}`, { datosAsistente: { consola: { campos: 'roto' }, vigente: 7 } });
    salida = [];
    expect(await ejecutar({ tenant: T, accion: 'consola', entorno: 'emulador', campos: 'ninguno', aplicar: true, respaldo: join(dir, 'n', 'r.json') },
      { db, FieldValue, log: (l: string) => salida.push(l) })).toBe(0);
    expect(interruptor()).toEqual({ vigente: 7 });
    expect(texto()).toContain('Sin --aprobado-por');
    expect(await consola('ninguno')).toBe(0);
    expect(texto()).toContain('Sin diferencias');
  });

  it('NEGADO: argumentos', () => {
    const env = { FIRESTORE_EMULATOR_HOST: '127.0.0.1:1' };
    const base = ['--proyecto', 'demo-novuchat-pruebas', '--tenant', T, '--accion', 'consola'];
    const ok = (...extra: string[]) => analizarArgumentos([...base, ...extra], env).ok;
    expect(ok('--campos', 'ninguno')).toBe(true);
    expect(ok('--campos', 'horario', '--flujo', 'f.json', '--solo-prueba')).toBe(true);
    for (const malo of [
      [], ['--campos', 'horario'], ['--campos', 'otro', '--flujo', 'f'], ['--campos', 'horario,horario', '--flujo', 'f'],
      ['--campos', 'ninguno,horario', '--flujo', 'f'], ['--campos', 'ninguno', '--solo-prueba'],
      ['--campos', 'horario', '--flujo', 'f', '--aplicar', '--respaldo', join(dir, 'x.json')],
    ]) expect(ok(...malo), malo.join(' ')).toBe(false);
    expect(analizarArgumentos(['--proyecto', 'demo-novuchat-pruebas', '--tenant', T, '--accion', 'ver', '--solo-prueba'], env).ok).toBe(false);
  });
});
