/**
 * `datosDelAsistente` EN `configuracionFlujo` (vía sin PR, parte A), contra el emulador de Firestore.
 *
 * Se llama a la Function como lo hace n8n y se mira el cuerpo REAL, escribiendo negando: apagado, el cuerpo es IDÉNTICO
 * byte a byte; el borrador solo llega a un teléfono de prueba; nunca se entrega la versión de otro comercio ni una
 * versión que no pasa el validador.
 */
import { beforeAll, describe, expect, it } from 'vitest';

const PROYECTO = 'demo-novuchat-pruebas';
process.env['FIRESTORE_EMULATOR_HOST'] = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = PROYECTO;
// Valor de prueba, no un secreto.
const TOKEN = 'valor-de-prueba-de-datos-en-vivo';
process.env['INGESTA_CLIENTE04'] = TOKEN;

const { configuracionFlujo } = await import('../../functions/src/index.ts');
const { getFirestore } = await import('firebase-admin/firestore');
const db = getFirestore();

const T = 'datos-en-vivo-uno';
const OTRO = 'datos-en-vivo-dos';
const NUMERO = '1000000097';
const DE_PRUEBA = '59170000001';
const CLIENTE = '59170000002';

async function configuracion(telefono?: string): Promise<{ codigo: number; texto: string; cuerpo: Record<string, unknown> }> {
  const cuerpoPeticion = telefono === undefined ? {} : { telefono };
  const cabeceras: Record<string, string> = { 'x-novuchat-numero': NUMERO, authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' };
  const leer = (n: string) => cabeceras[n.toLowerCase()];
  const peticion = { method: 'POST', body: cuerpoPeticion, rawBody: Buffer.from(JSON.stringify(cuerpoPeticion)), headers: cabeceras, get: leer, header: leer };
  let codigo = 0;
  let cuerpo: Record<string, unknown> = {};
  const respuesta = {
    status(c: number) { codigo = c; return respuesta; },
    send() { return respuesta; },
    json(b: Record<string, unknown>) { cuerpo = b; return respuesta; },
    setHeader() { return respuesta; }, getHeader() { return undefined; }, set() { return respuesta; }, on() { return respuesta; }, end() { return respuesta; },
  };
  await (configuracionFlujo as unknown as (q: unknown, s: unknown) => Promise<void>)(peticion, respuesta);
  return { codigo, texto: JSON.stringify(cuerpo), cuerpo };
}

const FICHA = { nombre: 'Datos en vivo', estado: 'activo', flujos: ['venta'] };
const ficha = (datosAsistente?: unknown) =>
  db.doc(`tenants/${T}`).set(datosAsistente === undefined ? FICHA : { ...FICHA, datosAsistente });
const version = (t: string, n: number, saludo: string, extra: Record<string, unknown> = {}) =>
  db.doc(`tenants/${t}/versionesAsistente/${n}`).set({ claves: { textos: { saludo }, ...extra }, autor: 'prueba' });
const ENCENDIDO = { activo: true, vigente: 1, borrador: 2, telefonosDePrueba: [DE_PRUEBA] };
const entregado = async (telefono?: string) => (await configuracion(telefono)).cuerpo['datosDelAsistente'];

beforeAll(async () => {
  await db.doc(`rutasWhatsApp/${NUMERO}`).set({ tenantId: T, flujo: 'venta', aliasSecreto: 'cliente04', estado: 'activo' });
  await ficha();
  await db.doc(`tenants/${T}/cuenta/estado`).set({ plan: 'impulso', estadoPago: 'al_dia' });
  await db.doc(`tenants/${T}/config/negocio`).set({ nombreNegocio: 'Datos en vivo', zonaHoraria: 'America/La_Paz', moneda: 'BOB' });
  await version(T, 1, 'Vigente');
  await version(T, 2, 'Borrador');
  await version(T, 3, 'Su pago fue acreditado');
  await version(T, 4, 'Hola', { envioGratisDesdeBs: 0 });
  await version(OTRO, 1, 'De otro comercio');
  await version(OTRO, 9, 'De otro comercio');
});

describe('apagado: idéntico byte a byte', () => {
  it('sin el campo, apagado, o con `activo` que no es `true`: el mismo cuerpo, sin la clave', async () => {
    for (const telefono of [DE_PRUEBA, CLIENTE, undefined]) {
      await ficha();
      const base = await configuracion(telefono);
      expect(base.codigo).toBe(200);
      expect('datosDelAsistente' in base.cuerpo).toBe(false);
      for (const cfg of [{ ...ENCENDIDO, activo: false }, { ...ENCENDIDO, activo: 'true' }, { ...ENCENDIDO, activo: 1 }, null]) {
        await ficha(cfg);
        expect((await configuracion(telefono)).texto, `${telefono} ${JSON.stringify(cfg)}`).toBe(base.texto);
      }
    }
  });

  it('encendido solo AGREGA la clave: el resto del cuerpo no cambia', async () => {
    await ficha();
    const base = await configuracion(CLIENTE);
    await ficha(ENCENDIDO);
    const { datosDelAsistente, ...resto } = (await configuracion(CLIENTE)).cuerpo;
    expect(datosDelAsistente).toBeDefined();
    expect(JSON.stringify(resto)).toBe(base.texto);
  });
});

describe('quién recibe qué', () => {
  it('el cliente recibe la vigente; el teléfono de prueba, el borrador; sin teléfono, la vigente', async () => {
    await ficha(ENCENDIDO);
    expect(await entregado(CLIENTE)).toEqual({ version: 1, estado: 'vigente', claves: { textos: { saludo: 'Vigente' } } });
    expect(await entregado(DE_PRUEBA)).toEqual({ version: 2, estado: 'borrador', claves: { textos: { saludo: 'Borrador' } } });
    expect(await entregado()).toMatchObject({ version: 1, estado: 'vigente' });
  });

  it('NEGADO: con la lista de prueba mal formada o sin borrador, nadie recibe el borrador', async () => {
    for (const cfg of [
      { ...ENCENDIDO, telefonosDePrueba: DE_PRUEBA }, { ...ENCENDIDO, telefonosDePrueba: [DE_PRUEBA, 'x'] },
      { ...ENCENDIDO, telefonosDePrueba: Array.from({ length: 6 }, (_, i) => `5917000000${i}`) }, { ...ENCENDIDO, borrador: null },
    ]) {
      await ficha(cfg);
      expect(await entregado(DE_PRUEBA), JSON.stringify(cfg)).toMatchObject({ estado: 'vigente' });
    }
  });

  it('NEGADO: nunca la versión de otro comercio', async () => {
    for (const vigente of [9, `../../${OTRO}/versionesAsistente/1`]) {
      await ficha({ activo: true, vigente });
      expect(await entregado(CLIENTE), String(vigente)).toBeUndefined();
    }
    await ficha(ENCENDIDO);
    expect((await configuracion(CLIENTE)).texto).not.toContain('De otro comercio');
  });

  it('NEGADO: una versión que no pasa el validador (pago afirmado, clave de cobros) o que no existe no viaja', async () => {
    for (const vigente of [3, 4, 77]) {
      await ficha({ activo: true, vigente });
      const r = await configuracion(CLIENTE);
      expect(r.codigo).toBe(200);
      expect('datosDelAsistente' in r.cuerpo, String(vigente)).toBe(false);
    }
  });

  it('NEGADO: un comercio suspendido sigue en 409, sin datos', async () => {
    await db.doc(`tenants/${T}`).set({ ...FICHA, estado: 'suspendido', datosAsistente: ENCENDIDO });
    const r = await configuracion(CLIENTE);
    expect(r.codigo).toBe(409);
    expect('datosDelAsistente' in r.cuerpo).toBe(false);
  });
});

describe('datosDeConsola (`datosAsistente.consola`)', () => {
  const consola = (soloPrueba: boolean) => ({ consola: { campos: ['tratamiento'], soloPrueba } });
  const negocio = (extra: Record<string, unknown>) => db.doc(`tenants/${T}/config/negocio`)
    .set({ nombreNegocio: 'Datos en vivo', zonaHoraria: 'America/La_Paz', moneda: 'BOB', ...extra });

  it('NEGADO: sin el campo, el cuerpo es idéntico byte a byte aunque Configuración tenga el dato', async () => {
    await negocio({ tratamiento: 'usted' });
    await ficha();
    const base = await configuracion(CLIENTE);
    expect('datosDeConsola' in base.cuerpo).toBe(false);
    for (const cfg of [null, ENCENDIDO.activo, { consola: null }, { consola: { campos: [] } }, consola(true)]) {
      await ficha(cfg);
      const r = (await configuracion(CLIENTE)).cuerpo;
      expect('datosDeConsola' in r, JSON.stringify(cfg)).toBe(false);
      expect(JSON.stringify(r), JSON.stringify(cfg)).toBe(base.texto);
    }
  });

  it('encendido solo AGREGA la clave, sin depender de `activo`', async () => {
    await negocio({ tratamiento: 'usted' });
    await ficha();
    const base = await configuracion(CLIENTE);
    await ficha(consola(false));
    const { datosDeConsola, ...resto } = (await configuracion(CLIENTE)).cuerpo;
    expect(datosDeConsola).toEqual({ tratamiento: 'usted' });
    expect(JSON.stringify(resto)).toBe(base.texto);
  });
});
