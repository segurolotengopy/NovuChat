/**
 * `scripts/plataforma/cambiar-dato-consola.mjs` con una base falsa en memoria. Se escribe negando: el seco no escribe,
 * lo que está fuera de la lista no abre la base y ninguna salvaguarda se salta. Todos los datos son inventados.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { motivoDeRechazo } from '../../functions/src/central/asistente/datosAsistente.js';
import { CAMPOS_DE_TEXTO, datosDeConsolaParaElFlujo, huellaDeTexto, motivoDeMensaje } from '../../functions/src/central/asistente/datosDeConsola.js';
import { IDS_RESPUESTAS } from '../../functions/src/central/campos-del-asistente.ts';
import { entornoDelEmulador } from '../core/entorno-del-hijo.ts';
// @ts-expect-error script sin tipos
import { CAMPOS, CON_APROBACION, analizarArgumentos, ejecutar, lecturaDelCampo } from '../../scripts/plataforma/cambiar-dato-consola.mjs';

const validador = { motivoDeRechazo, huellaDeTexto, motivoDeMensaje };
const ENV = { FIRESTORE_EMULATOR_HOST: '127.0.0.1:1' };
const PRODUCCION = { GCP_PROJECT_ID_STAGING: 'proyecto-de-ensayo', GCP_PROJECT_ID_PROD: 'proyecto-de-produccion' };
const T = 'comercio-inventado';
const BORRAR = Symbol('borrar');
const FieldValue = { delete: () => BORRAR, serverTimestamp: () => 'ahora' };
const dir = mkdtempSync(join(tmpdir(), 'cambiar-dato-'));
let n = 0;
const ruta = () => join(dir, `respaldo-${++n}.json`);
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const SEMANA = { lun: '09:00-18:00', mar: '09:00-18:00', mie: '09:00-18:00', jue: '09:00-18:00', vie: '09:00-18:00', sab: '09:00-13:00', dom: 'cerrado' };

type Doc = Record<string, unknown>;
function baseFalsa({ ficha = {}, negocio = {} }: { ficha?: Doc | null; negocio?: Doc | null } = {}) {
  const docs = new Map<string, Doc>();
  if (ficha) docs.set(`tenants/${T}`, { estado: 'activo', variantesAsistente: ['reservas-con-agente'], ...ficha });
  if (negocio) docs.set(`tenants/${T}/config/negocio`, { nombreNegocio: 'Tienda Inventada', horarios: { ...SEMANA }, ...negocio });
  const auditoria: Doc[] = [];
  let lecturas = 0;
  const foto = (ruta: string) => { lecturas++; const d = docs.get(ruta); return { exists: d !== undefined, data: () => structuredClone(d) }; };
  const db = {
    doc: (r: string) => ({ ruta: r, get: async () => foto(r) }),
    collection: (c: string) => ({ doc: () => ({ ruta: `${c}/nuevo` }) }),
    antesDeLaTransaccion: undefined as undefined | (() => void),
    async runTransaction(f: (tx: unknown) => Promise<void>) {
      db.antesDeLaTransaccion?.();
      const pendientes: (() => void)[] = [];
      await f({
        get: async (ref: { ruta: string }) => foto(ref.ruta),
        update: (ref: { ruta: string }, cambios: Doc) => pendientes.push(() => {
          const d = docs.get(ref.ruta)!;
          for (const [k, v] of Object.entries(cambios)) {
            // Como `update` de Firestore: un punto es un camino.
            const camino = k.split('.');
            const hoja = camino.pop()!;
            const en = camino.reduce((o, c) => (o[c] ??= {}) as Doc, d);
            if (v === BORRAR) delete en[hoja]; else en[hoja] = v;
          }
        }),
        create: (_: unknown, dato: Doc) => pendientes.push(() => auditoria.push(dato)),
      });
      pendientes.forEach((p) => p());
    },
  };
  return { db, auditoria, ficha: () => docs.get(`tenants/${T}`)!, negocio: () => docs.get(`tenants/${T}/config/negocio`)!, lecturas: () => lecturas };
}

const args = (accion: string, extra: Record<string, string | true> = {}, proyecto = 'demo-pruebas', tenant = T) => [
  '--proyecto', proyecto, '--tenant', tenant, '--accion', accion,
  ...Object.entries(extra).flatMap(([k, v]) => (v === true ? [`--${k}`] : [`--${k}`, v])),
];
const analizar = (accion: string, extra: Record<string, string | true> = {}) => analizarArgumentos(args(accion, extra), ENV);
let salida: string[] = [];
async function correr(base: ReturnType<typeof baseFalsa>, accion: string, extra: Record<string, string | true> = {}) {
  const a = analizar(accion, extra);
  expect(a.ok, a.motivo).toBe(true);
  salida = [];
  return ejecutar(a.cfg, { db: base.db, FieldValue, validador, log: (t: string) => salida.push(t) });
}
const aplicar = () => ({ aplicar: true as const, respaldo: ruta(), 'aprobado-por': 'Andres' });
const archivo = (v: unknown) => { const r = join(dir, `valor-${++n}.json`); writeFileSync(r, JSON.stringify(v)); return r; };

describe('cambiar-dato-consola: lo que se rechaza antes de abrir la base', () => {
  it.each(['numeroRecepcion', 'calendarioId', 'prefijosPermitidos', 'moneda', 'ubicacion', 'mensajes', 'catalogoWebActivo', 'constructor'])(
    'campo fuera de la lista: %s', (campo) => {
      const a = analizar('cambiar', { campo, valor: 'x' });
      expect(a.ok).toBe(false);
      expect(a.motivo).toMatch(/fuera de la lista/);
      expect(CAMPOS).not.toContain(campo);
    });

  it('instruccionesExtra tiene su propio motivo', () => {
    expect(analizar('cambiar', { campo: 'instruccionesExtra', valor: 'x' }).motivo).toMatch(/su propia revisión/);
  });

  it.each([
    ['texto demasiado largo', { campo: 'descripcion', valor: 'a'.repeat(401) }],
    ['nombre vacío', { campo: 'nombreNegocio', valor: '' }],
    ['nombre del asistente en dos líneas', { campo: 'nombreAsistente', valor: 'uno\ndos' }],
    ['mensaje demasiado largo', { campo: 'mensajeCierre', valor: 'a'.repeat(301) }],
    ['enumerado', { campo: 'tratamiento', valor: 'compadre' }],
    ['emojis', { campo: 'estiloEmojis', valor: 'todos' }],
    ['enlace que no es de mapas', { campo: 'direccionMaps', valor: 'https://ejemplo.com/a' }],
    ['lista escrita como texto', { campo: 'datosQueNoTenemos', valor: 'parqueo' }],
    ['horario escrito como texto', { campo: 'horarios', valor: '09:00-18:00' }],
    ['día con la hora al revés', { campo: 'horarios', dia: 'lun', valor: '18:00-09:00' }],
    ['día desconocido', { campo: 'horarios', dia: 'feriado', valor: 'cerrado' }],
    ['día en otro campo', { campo: 'direccion', dia: 'lun', valor: 'x' }],
  ])('valor inválido: %s', (_, extra) => {
    expect(analizar('cambiar', extra as Record<string, string>).ok).toBe(false);
  });

  it('una semana incompleta por archivo se rechaza', () => {
    expect(analizar('cambiar', { campo: 'horarios', 'valor-archivo': archivo({ lun: 'cerrado' }) }).motivo).toMatch(/falta/);
  });

  it('producción sin --confirmo-produccion', () => {
    const base = { campo: 'direccion', valor: 'Calle Uno', aplicar: true as const, respaldo: ruta(), 'aprobado-por': 'Andres' };
    const a = analizarArgumentos(args('cambiar', base, 'proyecto-de-produccion'), PRODUCCION);
    expect(a.motivo).toMatch(/--confirmo-produccion/);
    expect(analizarArgumentos(args('cambiar', { ...base, 'confirmo-produccion': T }, 'proyecto-de-produccion'), PRODUCCION).ok).toBe(true);
  });

  it('--aplicar sin respaldo y sin --aprobado-por', () => {
    const base = { campo: 'direccion', valor: 'Calle Uno', aplicar: true as const };
    expect(analizar('cambiar', { ...base, 'aprobado-por': 'Andres' }).motivo).toMatch(/--respaldo/);
    expect(analizar('cambiar', { ...base, respaldo: ruta() }).motivo).toMatch(/--aprobado-por/);
  });

  it('--aprobado-por con forma de teléfono, sin repetir el número', () => {
    const numero = '1'.repeat(10);
    const a = analizar('ver', { 'aprobado-por': numero });
    expect(a.ok).toBe(false);
    expect(a.motivo).not.toContain(numero);
  });

  it('el comercio que no se toca, en toda acción, y también en `ejecutar`', async () => {
    const a = analizarArgumentos(args('ver', {}, 'demo-pruebas', 'ceami-demo'), ENV);
    expect(a.motivo).toMatch(/no se toca.*26\/12\/2026/);
    const base = baseFalsa();
    expect(await ejecutar({ tenant: 'ceami-demo', accion: 'ver' }, { db: base.db, FieldValue, log: () => {} })).toBe(2);
    expect(base.lecturas()).toBe(0);
  });

  it('el archivo invocado sale con 2 sin base', () => {
    const r = spawnSync(process.execPath, [join(import.meta.dirname, '../../scripts/plataforma/cambiar-dato-consola.mjs'),
      ...args('cambiar', { campo: 'numeroRecepcion', valor: 'x' })], { env: entornoDelEmulador(ENV.FIRESTORE_EMULATOR_HOST), encoding: 'utf8' });
    expect(r.status).toBe(2);
    expect(r.stderr).toMatch(/fuera de la lista/);
  });
});

describe('cambiar-dato-consola: cambiar', () => {
  it('el seco muestra y no escribe', async () => {
    const base = baseFalsa();
    expect(await correr(base, 'cambiar', { campo: 'direccion', valor: 'Calle Uno' })).toBe(1);
    expect(base.negocio()['direccion']).toBeUndefined();
    expect(base.auditoria).toEqual([]);
  });

  it('aplica solo ese campo y el sello; la auditoría no lleva el texto y el respaldo queda', async () => {
    const base = baseFalsa();
    const extra = aplicar();
    expect(await correr(base, 'cambiar', { campo: 'direccion', valor: 'Calle Uno', ...extra })).toBe(0);
    expect(base.negocio()).toEqual({ nombreNegocio: 'Tienda Inventada', horarios: SEMANA, direccion: 'Calle Uno', actualizadoPor: 'cambiar-dato-consola', actualizadoEn: 'ahora' });
    expect(base.auditoria).toEqual([expect.objectContaining({ campo: 'direccion', aprobadoPor: 'Andres', operacion: 'cambiar' })]);
    expect(JSON.stringify(base.auditoria)).not.toContain('Calle Uno');
    expect(JSON.parse(readFileSync(extra.respaldo, 'utf8')).previo).toEqual({ presente: false, valor: null });
  });

  it('un día de horario conserva los otros seis', async () => {
    const base = baseFalsa();
    expect(await correr(base, 'cambiar', { campo: 'horarios', dia: 'sab', valor: 'cerrado', ...aplicar() })).toBe(0);
    expect(base.negocio()['horarios']).toEqual({ ...SEMANA, sab: 'cerrado' });
  });

  it('un día sin semana guardada se rechaza', async () => {
    const base = baseFalsa({ negocio: { horarios: undefined } });
    expect(await correr(base, 'cambiar', { campo: 'horarios', dia: 'sab', valor: 'cerrado' })).toBe(2);
  });

  it('el texto que el servidor rechaza no llega a la base', async () => {
    const base = baseFalsa();
    expect(await correr(base, 'cambiar', { campo: 'descripcion', valor: 'No soy un bot', ...aplicar() })).toBe(2);
    expect(base.lecturas()).toBe(0);
  });

  it('un cambio concurrente frena la escritura', async () => {
    const base = baseFalsa();
    base.db.antesDeLaTransaccion = () => { base.negocio()['direccion'] = 'Otra'; };
    expect(await correr(base, 'cambiar', { campo: 'direccion', valor: 'Calle Uno', ...aplicar() })).toBe(2);
    expect(base.negocio()['direccion']).toBe('Otra');
    expect(base.auditoria).toEqual([]);
  });

  it.each([
    ['no existe', { ficha: null }],
    ['está suspendido', { ficha: { estado: 'suspendido' } }],
    ['no tiene config/negocio', { negocio: null }],
  ])('se niega si el comercio %s', async (_, forma) => {
    const base = baseFalsa(forma);
    const extra = aplicar();
    expect(await correr(base, 'cambiar', { campo: 'direccion', valor: 'Calle Uno', ...extra })).toBe(2);
    expect(existsSync(extra.respaldo)).toBe(false);
  });

  it('un campo que el asistente no lee: el seco lo dice y --aplicar se niega sin --aunque-no-lo-lea', async () => {
    const ficha = { variantesAsistente: ['chat-captacion'] };
    const base = baseFalsa({ ficha });
    const cambio = { campo: 'horarios', dia: 'sab', valor: 'cerrado' };
    expect(await correr(base, 'cambiar', cambio)).toBe(1);
    expect(salida.join('\n')).toMatch(/NO LO LEE/);
    expect(await correr(base, 'cambiar', { ...cambio, ...aplicar() })).toBe(2);
    expect(base.auditoria).toEqual([]);
    expect(await correr(base, 'cambiar', { ...cambio, ...aplicar(), 'aunque-no-lo-lea': true })).toBe(0);
  });

  it('lo que el manifiesto no dice no se niega', async () => {
    expect(lecturaDelCampo('datosQueNoTenemos', {})).toEqual({ lee: null, texto: 'el manifiesto no dice si se lee' });
    const base = baseFalsa();
    expect(await correr(base, 'cambiar', { campo: 'datosQueNoTenemos', 'valor-archivo': archivo(['parqueo']), ...aplicar() })).toBe(0);
  });

  it('`ver` lista los campos admitidos y no muestra un teléfono escrito dentro de un texto', async () => {
    const numero = '1111 - 1111';
    const base = baseFalsa({ negocio: { descripcion: `Escriba al ${numero}` } });
    expect(await correr(base, 'ver')).toBe(0);
    for (const c of CAMPOS) expect(salida.join('\n')).toContain(c);
    expect(salida.join('\n')).not.toContain(numero);
    expect(base.auditoria).toEqual([]);
  });
});

describe('cambiar-dato-consola: volver', () => {
  async function cambiado(campo = 'direccion', negocio: Doc = { direccion: 'Calle Vieja' }) {
    const base = baseFalsa({ negocio });
    const extra = aplicar();
    expect(await correr(base, 'cambiar', { campo, valor: 'Calle Nueva', ...extra })).toBe(0);
    return { base, desde: extra.respaldo };
  }

  it('restaura el valor anterior; sin --aplicar no escribe', async () => {
    const { base, desde } = await cambiado();
    expect(await correr(base, 'volver', { desde })).toBe(1);
    expect(base.negocio()['direccion']).toBe('Calle Nueva');
    expect(await correr(base, 'volver', { desde, ...aplicar() })).toBe(0);
    expect(base.negocio()['direccion']).toBe('Calle Vieja');
  });

  it('quita el campo que antes no existía', async () => {
    const { base, desde } = await cambiado('direccion', {});
    expect(await correr(base, 'volver', { desde, ...aplicar() })).toBe(0);
    expect(base.negocio()).not.toHaveProperty('direccion');
  });

  it('no pisa un cambio posterior salvo --forzar-volver', async () => {
    const { base, desde } = await cambiado();
    base.negocio()['direccion'] = 'Calle Ajena';
    expect(await correr(base, 'volver', { desde, ...aplicar() })).toBe(2);
    expect(base.negocio()['direccion']).toBe('Calle Ajena');
    expect(await correr(base, 'volver', { desde, ...aplicar(), 'forzar-volver': true })).toBe(0);
    expect(base.negocio()['direccion']).toBe('Calle Vieja');
  });

  it('se niega con un respaldo alterado que no cumple el contrato', async () => {
    const { desde } = await cambiado();
    const r = JSON.parse(readFileSync(desde, 'utf8'));
    r.previo.valor = { a: 1 };
    const otro = ruta();
    writeFileSync(otro, JSON.stringify(r), { mode: 0o600 });
    expect(analizar('volver', { desde: otro }).motivo).toMatch(/otra forma/);
  });

  it('una semana guardada sin algún día también se repone', async () => {
    const base = baseFalsa({ negocio: { horarios: { lun: '09:00-12:00,12:00-18:00' } } });
    const extra = aplicar();
    expect(await correr(base, 'cambiar', { campo: 'horarios', dia: 'sab', valor: 'cerrado', ...extra })).toBe(0);
    expect(await correr(base, 'volver', { desde: extra.respaldo, ...aplicar() })).toBe(0);
    expect(base.negocio()['horarios']).toEqual({ lun: '09:00-12:00,12:00-18:00' });
  });

  it('se niega con un respaldo de otro comercio', async () => {
    const { desde } = await cambiado();
    const a = analizarArgumentos(args('volver', { desde }, 'demo-pruebas', 'otro-comercio'), ENV);
    expect(a.ok).toBe(false);
    expect(a.motivo).toMatch(/otro comercio/);
  });
});

describe('cambiar-dato-consola: los textos que esperan aprobación', () => {
  const VIEJO = 'Hola, soy el asistente de siempre.';
  const NUEVO = 'Hola, soy su asistente virtual. ¿En qué le ayudo?';
  const conConsola = (consola: Doc | null, negocio: Doc = { mensajeSaludo: VIEJO }) => baseFalsa({
    ficha: { variantesAsistente: ['venta-digital'], datosAsistente: { activo: true, ...(consola ? { consola } : {}) } }, negocio,
  });
  const encendida = () => conConsola({ campos: ['mensajeSaludo'], soloPrueba: false, aprobados: { mensajeSaludo: huellaDeTexto(VIEJO) } });
  const viaja = (b: ReturnType<typeof baseFalsa>) => datosDeConsolaParaElFlujo(b.ficha(), b.negocio(), null).datosDeConsola?.mensajeSaludo;

  it('la lista es la del servidor', () => { expect([...CON_APROBACION].sort()).toEqual([...CAMPOS_DE_TEXTO, ...IDS_RESPUESTAS.map((id) => `mensajes.${id}`)].sort()); });

  it('encendido: el texto nuevo viaja al aplicar y el anterior al volver', async () => {
    const base = encendida();
    const extra = aplicar();
    expect(await correr(base, 'cambiar', { campo: 'mensajeSaludo', valor: NUEVO })).toBe(1);
    expect(viaja(base)).toBe(VIEJO);
    expect(await correr(base, 'cambiar', { campo: 'mensajeSaludo', valor: NUEVO, ...extra })).toBe(0);
    expect(viaja(base)).toBe(NUEVO);
    expect((base.ficha()['datosAsistente'] as Doc)['activo']).toBe(true);
    expect(base.auditoria.at(-1)).toMatchObject({ apruebaTexto: true, aprobadoPor: 'Andres' });
    expect(await correr(base, 'volver', { desde: extra.respaldo, ...aplicar() })).toBe(0);
    expect(viaja(base)).toBe(VIEJO);
  });

  it('volver a un texto que nadie había aprobado no lo aprueba', async () => {
    const base = conConsola({ campos: ['mensajeSaludo'], soloPrueba: false, aprobados: {} });
    const extra = aplicar();
    expect(await correr(base, 'cambiar', { campo: 'mensajeSaludo', valor: NUEVO, ...extra })).toBe(0);
    expect(await correr(base, 'volver', { desde: extra.respaldo, ...aplicar() })).toBe(0);
    expect(base.negocio()['mensajeSaludo']).toBe(VIEJO);
    expect(viaja(base)).toBeUndefined();
  });

  it('el mismo texto, editado por el comercio y sin aprobar, se aprueba', async () => {
    const base = encendida();
    base.negocio()['mensajeSaludo'] = NUEVO;
    expect(viaja(base)).toBeUndefined();
    expect(await correr(base, 'cambiar', { campo: 'mensajeSaludo', valor: NUEVO, ...aplicar() })).toBe(0);
    expect(viaja(base)).toBe(NUEVO);
  });

  it('volver a un texto que el comercio cambió sin aprobar: lo dice y la auditoría no lo da por aprobado', async () => {
    const base = encendida();
    base.negocio()['mensajeSaludo'] = 'Hola, soy el asistente editado.';
    const extra = aplicar();
    expect(await correr(base, 'cambiar', { campo: 'mensajeSaludo', valor: NUEVO, ...extra })).toBe(0);
    expect(await correr(base, 'volver', { desde: extra.respaldo, ...aplicar() })).toBe(0);
    expect(salida.join('\n')).toMatch(/NO queda aprobado/);
    expect(base.auditoria.at(-1)).toMatchObject({ operacion: 'volver', apruebaTexto: false });
    expect(viaja(base)).toBeUndefined();
  });

  it('lo que se va a escribir se muestra entero', async () => {
    const valor = 'Hola, soy su asistente. Atendemos 09.00-18.00.';
    expect(await correr(encendida(), 'cambiar', { campo: 'mensajeSaludo', valor })).toBe(1);
    expect(salida.join('\n')).toContain(valor);
    expect(salida.join('\n')).not.toContain('oculto');
  });

  it('un texto vacío retira la aprobación', async () => {
    const base = encendida();
    expect(await correr(base, 'cambiar', { campo: 'mensajeSaludo', valor: '', ...aplicar() })).toBe(0);
    expect(((base.ficha()['datosAsistente'] as Doc)['consola'] as Doc)['aprobados']).toEqual({});
  });

  it('NEGADO: apagado no aprueba nada, lo dice y exige --aunque-no-lo-lea', async () => {
    for (const consola of [null, { campos: ['horario'], soloPrueba: false }]) {
      const base = conConsola(consola);
      const antes = structuredClone(base.ficha());
      expect(await correr(base, 'cambiar', { campo: 'mensajeSaludo', valor: NUEVO, ...aplicar() })).toBe(2);
      expect(salida.join('\n')).toMatch(/APAGADO/);
      expect(await correr(base, 'cambiar', { campo: 'mensajeSaludo', valor: NUEVO, 'aunque-no-lo-lea': true, ...aplicar() })).toBe(0);
      expect(base.negocio()['mensajeSaludo']).toBe(NUEVO);
      expect(base.ficha()).toEqual(antes);
    }
  });

  it('solo en prueba se puede cambiar y lo dice', async () => {
    const base = conConsola({ campos: ['mensajeSaludo'], soloPrueba: true, aprobados: {} });
    expect(await correr(base, 'cambiar', { campo: 'mensajeSaludo', valor: NUEVO, ...aplicar() })).toBe(0);
    expect(salida.join('\n')).toMatch(/teléfonos de prueba/);
  });

  it.each(['Hola, bienvenido.', 'No soy un asistente, soy Carla.', 'Hola {nombre}, soy su asistente.'])('NEGADO con el motivo en palabras: %s', async (valor) => {
    const base = encendida();
    expect(await correr(base, 'cambiar', { campo: 'mensajeSaludo', valor, ...aplicar() })).toBe(2);
    expect(salida.join('\n')).toMatch(/tiene que decir que es un «asistente»|no admite/);
    expect(viaja(base)).toBe(VIEJO);
  });

  it('NEGADO: si el interruptor cambia después de leerlo, no escribe', async () => {
    const base = encendida();
    base.db.antesDeLaTransaccion = () => { ((base.ficha()['datosAsistente'] as Doc)['consola'] as Doc)['campos'] = []; };
    expect(await correr(base, 'cambiar', { campo: 'mensajeSaludo', valor: NUEVO, ...aplicar() })).toBe(2);
    expect(base.negocio()['mensajeSaludo']).toBe(VIEJO);
  });
});

describe('cambiar-dato-consola: las respuestas fijas (`mensajes.<id>`)', () => {
  const VIEJA = 'No pude abrir el archivo.';
  const NUEVA = 'Reenvíe el archivo, por favor.';
  const conRespuestas = (campos: string[]) => baseFalsa({
    ficha: { variantesAsistente: ['venta-digital'], datosAsistente: { consola: { campos, soloPrueba: false, aprobados: { archivoNoAbierto: huellaDeTexto(VIEJA), mensajeCierre: 'x' } } } },
    negocio: { mensajes: { archivoNoAbierto: VIEJA, documento: 'Otro.' } },
  });
  const aprobados = (b: ReturnType<typeof baseFalsa>) => ((b.ficha()['datosAsistente'] as Doc)['consola'] as Doc)['aprobados'];
  const cfgDe = (accion: string, o: Record<string, string | true>) => {
    const a = analizar(accion, o);
    expect(a.motivo).toBeUndefined();
    return a.cfg;
  };

  it('encendidas: cambia solo ese texto y aprueba solo su huella; volver repone las dos', async () => {
    const b = conRespuestas(['mensajes']);
    const respaldo = ruta();
    const deps = { db: b.db, FieldValue, validador, log: () => {} };
    expect(await ejecutar(cfgDe('cambiar', { campo: 'mensajes.archivoNoAbierto', valor: NUEVA, ...aplicar(), respaldo }), deps)).toBe(0);
    expect(b.negocio()['mensajes']).toEqual({ archivoNoAbierto: NUEVA, documento: 'Otro.' });
    expect(aprobados(b)).toEqual({ archivoNoAbierto: huellaDeTexto(NUEVA), mensajeCierre: 'x' });
    expect(await ejecutar(cfgDe('volver', { desde: respaldo, ...aplicar() }), deps)).toBe(0);
    expect(b.negocio()['mensajes']).toEqual({ archivoNoAbierto: VIEJA, documento: 'Otro.' });
    expect(aprobados(b)).toEqual({ archivoNoAbierto: huellaDeTexto(VIEJA), mensajeCierre: 'x' });
  });
  it('NEGADO: apagadas no escribe; una respuesta desconocida, o el mapa entero, no se admite', async () => {
    const b = conRespuestas(['mensajeCierre']);
    expect(await ejecutar(cfgDe('cambiar', { campo: 'mensajes.documento', valor: NUEVA, ...aplicar() }), { db: b.db, FieldValue, validador, log: () => {} })).toBe(2);
    expect(b.negocio()['mensajes']).toEqual({ archivoNoAbierto: VIEJA, documento: 'Otro.' });
    for (const campo of ['mensajes', 'mensajes.otra', 'mensajes.imagen.x']) expect(analizar('cambiar', { campo, valor: 'x' }).motivo).toMatch(/fuera de la lista/);
  });
});
