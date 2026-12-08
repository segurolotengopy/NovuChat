/**
 * FOTO EXACTA (módulo Pedidos, 07/12/2026): `compararFotoDeReferencia`.
 *
 * Se escribe negando: firma → 401, sin token → 401, 6 MB → 413, PNG declarado JPEG → 415, sin documento
 * no se llama al modelo, el modelo caído da `ok:false`, el tope diario da 429 sin llamar al modelo, y
 * las piezas salen del DOCUMENTO aunque el modelo diga otras. Con un `Almacen` de mentira y `fetch`
 * sustituido: no hay red ni Storage.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const PROYECTO = 'demo-novuchat-pruebas';
process.env['FIRESTORE_EMULATOR_HOST'] = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = PROYECTO;
process.env['MEDIOS_DOBLE'] = '1';
const TOKEN = 'valor-de-prueba-de-fotos-uno';
process.env['INGESTA_CLIENTE15'] = TOKEN;
process.env['GEMINI_API_KEY'] = 'clave-de-prueba';

const { initializeApp, getApps } = await import('firebase-admin/app');
if (!getApps().some((a) => a.name === '[DEFAULT]')) initializeApp({ projectId: PROYECTO });
const { getFirestore } = await import('firebase-admin/firestore');
const db = getFirestore();
const al = await import('../functions/src/core/medios/almacen.ts');
const fr = await import('../functions/src/modulos/pedidos/fotoDeReferencia.ts');
const gm = await import('../functions/src/core/medios/guardarMedio.ts');

const T = 'fotos-tienda';
const NUMERO = '1000000015';
const TEL = '59100000095';

class AlmacenDeMentira implements al.Almacen {
  objetos = new Map<string, Buffer>();
  async existe(r: string) { return this.objetos.has(r); }
  async guardar(r: string, b: Buffer) { this.objetos.set(r, b); return 'creado' as const; }
  async subcarpetas() { return []; }
  async borrarPrefijo() { return 0; }
  async metadatos(r: string) { const o = this.objetos.get(r); return o ? { tamano: o.length } : null; }
  async leer(r: string) { return this.objetos.get(r) ?? null; }
}
const JPG = (n = 1024) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(n - 4)]);
const PNG = () => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100)]);

async function peticion(cuerpo: Buffer, cabeceras: Record<string, string> = {}, token: string | null = TOKEN, metodo = 'POST') {
  const h: Record<string, string> = {
    'x-novuchat-numero': NUMERO, 'x-novuchat-telefono': TEL, 'x-novuchat-idmeta': 'wamid.x',
    'content-type': 'application/octet-stream', 'x-novuchat-mime': 'image/jpeg', ...cabeceras,
  };
  if (token) h['authorization'] = `Bearer ${token}`;
  const leer = (n: string) => h[n.toLowerCase()];
  const q = { method: metodo, body: cuerpo, rawBody: cuerpo, headers: h, get: leer, header: leer };
  const r: { codigo: number; cuerpo: any } = { codigo: 0, cuerpo: null };
  const s = {
    status(c: number) { r.codigo = c; return s; }, send(b: unknown) { r.cuerpo = b; return s; },
    json(b: unknown) { r.cuerpo = b; return s; }, setHeader() { return s; }, set() { return s; }, on() { return s; }, end() { return s; },
  };
  await (fr.compararFotoDeReferencia as unknown as (q: unknown, s: unknown) => Promise<void>)(q, s);
  return r;
}

const REFS = [
  { id: 'individuales-tacana', objeto: 'Individuales', tipo: 'piezas', piezas: ['individuales-tacana', 'posavasos-tacana'], sugerencia: 'posavasos-tacana' },
  { id: 'tapiz', tipo: 'a_recepcion', piezas: [], motivo: 'tapiz' },
  { id: 'bolsa-kraft', tipo: 'empaque', piezas: [], texto: 'bolsaKraft' },
];
const docRef = () => db.doc(`tenants/${T}/config/fotosDeReferencia`);
const cupoRef = () => db.doc(`tenants/${T}/cuposDeComparacion/${al.diaDeLaPaz(Date.now())}`);
let almacen = new AlmacenDeMentira();
let fetchMock: ReturnType<typeof vi.fn>;

const respuestaDelModelo = (texto: string) => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: texto }] } }] }) });

beforeAll(async () => {
  await db.doc(`rutasWhatsApp/${NUMERO}`).set({ tenantId: T, flujo: 'venta', aliasSecreto: 'cliente15', estado: 'activo' });
});
beforeEach(async () => {
  almacen = new AlmacenDeMentira();
  for (const r of REFS) almacen.objetos.set(`tenants/${T}/fotosDeReferencia/${r.id}.jpg`, JPG(64));
  al.fijarAlmacenDeMediosDePrueba(almacen);
  await docRef().set({ version: Date.now() + Math.random(), refs: REFS });
  await cupoRef().delete();
  // Por omisión: la etapa 1 elige la referencia 1 y la etapa 2 (se la reconoce por su instrucción) confirma.
  fetchMock = vi.fn(async (_url: string, init: { body: string }) =>
    JSON.parse(init.body).systemInstruction.parts[0].text === fr.PROMPT_DE_CONFIRMACION
      ? respuestaDelModelo('{"misma":true,"seguridad":"alta"}')
      : respuestaDelModelo('{"referencia":1,"seguridad":"alta"}'));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('leerEleccion: el modelo solo elige un número', () => {
  it('{"referencia":3,"seguridad":"alta"} con 21 referencias da 3', () => {
    expect(fr.leerEleccion('{"referencia":3,"seguridad":"alta"}', 21)).toBe(3);
    expect(fr.leerEleccion(' {"referencia":21,"seguridad":"alta","x":1} ', 21)).toBe(21);
  });
  it.each([
    ['cero', '{"referencia":0,"seguridad":"alta"}'],
    ['fuera de rango', '{"referencia":22,"seguridad":"alta"}'],
    ['negativo', '{"referencia":-1,"seguridad":"alta"}'],
    ['texto', '{"referencia":"3","seguridad":"alta"}'],
    ['decimal', '{"referencia":2.5,"seguridad":"alta"}'],
    ['seguridad media', '{"referencia":3,"seguridad":"media"}'],
    ['seguridad baja', '{"referencia":3,"seguridad":"baja"}'],
    ['sin seguridad', '{"referencia":3}'],
    ['prosa con JSON', 'La referencia es 3 {"referencia":3,"seguridad":"alta"}'],
    ['dos objetos', '{"referencia":3,"seguridad":"alta"}{"referencia":4,"seguridad":"alta"}'],
    ['vacío', ''],
    ['arreglo', '[{"referencia":3,"seguridad":"alta"}]'],
    ['no es JSON', 'tres'],
  ])('%s da null', (_n, crudo) => {
    expect(fr.leerEleccion(crudo, 21)).toBeNull();
  });
  it('un valor que no es texto da null', () => {
    expect(fr.leerEleccion(undefined, 21)).toBeNull();
    expect(fr.leerEleccion({ referencia: 3, seguridad: 'alta' }, 21)).toBeNull();
  });
  it('lo que diga el modelo sobre piezas se ignora: el resultado es solo el número', () => {
    expect(fr.leerEleccion('{"referencia":3,"seguridad":"alta","piezas":["x"]}', 21)).toBe(3);
  });
});

describe('leerConfirmacion: solo `true` estricto con seguridad alta', () => {
  it('confirma', () => { expect(fr.leerConfirmacion('{"misma":true,"seguridad":"alta"}')).toBe(true); });
  it.each([
    ['falsa', '{"misma":false,"seguridad":"alta"}'], ['cadena', '{"misma":"true","seguridad":"alta"}'], ['uno', '{"misma":1,"seguridad":"alta"}'],
    ['media', '{"misma":true,"seguridad":"media"}'], ['sin seguridad', '{"misma":true}'], ['prosa', 'sí {"misma":true,"seguridad":"alta"}'],
    ['dos objetos', '{"misma":true,"seguridad":"alta"}{"misma":true,"seguridad":"alta"}'], ['vacío', ''], ['arreglo', '[true]'],
  ])('%s da falso', (_n, crudo) => { expect(fr.leerConfirmacion(crudo)).toBe(false); });
  it('lo que no es texto da falso', () => { expect(fr.leerConfirmacion(undefined)).toBe(false); expect(fr.leerConfirmacion({ misma: true, seguridad: 'alta' })).toBe(false); });
});

describe('armarCuerpo', () => {
  it('temperatura 0, JSON, 40 tokens, las referencias numeradas y la foto al final', () => {
    const c = fr.armarCuerpo([{ mime: 'image/jpeg', b64: 'AA' }, { mime: 'image/jpeg', b64: 'BB' }], { mime: 'image/png', b64: 'CC' }) as any;
    expect(c.systemInstruction.parts[0].text).toBe(fr.PROMPT);
    expect(c.generationConfig).toEqual({ temperature: 0, maxOutputTokens: 40, responseMimeType: 'application/json' });
    const p = c.contents[0].parts;
    expect(p.map((x: any) => x.text ?? x.inline_data.data)).toEqual(['REFERENCIA 1:', 'AA', 'REFERENCIA 2:', 'BB', 'FOTO DEL CLIENTE:', 'CC']);
    expect(p[5].inline_data.mime_type).toBe('image/png');
  });
});

describe('compararFotoDeReferencia: lo que se niega', () => {
  it('solo POST', async () => { expect((await peticion(JPG(), {}, TOKEN, 'GET')).codigo).toBe(405); });
  it('con firma presente: 401', async () => {
    expect((await peticion(JPG(), { 'x-novuchat-signature': 'sha256=abc', 'x-novuchat-timestamp': String(Date.now()) }, null)).codigo).toBe(401);
    expect((await peticion(JPG(), { 'x-novuchat-signature': 'sha256=abc' })).codigo).toBe(401);
  });
  it('sin token o con token ajeno: 401, y no se llama al modelo', async () => {
    expect((await peticion(JPG(), {}, null)).codigo).toBe(401);
    expect((await peticion(JPG(), {}, 'otro')).codigo).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('6 MB: 413', async () => { expect((await peticion(JPG(6 * 1024 * 1024))).codigo).toBe(413); expect(fetchMock).not.toHaveBeenCalled(); });
  it('PNG declarado como JPEG: 415', async () => { expect((await peticion(PNG())).codigo).toBe(415); expect(fetchMock).not.toHaveBeenCalled(); });
  it('un teléfono mal formado: 400', async () => { expect((await peticion(JPG(), { 'x-novuchat-telefono': 'abc' })).codigo).toBe(400); });
  it('sin documento no se llama al modelo', async () => {
    await docRef().delete();
    const r = await peticion(JPG());
    expect(r.codigo).toBe(200);
    expect(r.cuerpo).toMatchObject({ ok: true, ref: null, motivo: 'sin_referencias' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('con `refs` vacío no se llama al modelo', async () => {
    await docRef().set({ version: 1, refs: [] });
    expect((await peticion(JPG())).cuerpo).toMatchObject({ ok: true, ref: null, motivo: 'sin_referencias' });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('el modelo con error 500: ok:false', async () => {
    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({}) });
    const r = await peticion(JPG());
    expect(r.codigo).toBe(200);
    expect(r.cuerpo).toEqual({ ok: false, motivo: 'modelo' });
  });
  it('el modelo con tiempo agotado: ok:false', async () => {
    fetchMock.mockRejectedValueOnce(new Error('timeout'));
    expect((await peticion(JPG())).cuerpo).toEqual({ ok: false, motivo: 'modelo' });
  });
  it('el modelo con seguridad media: sin coincidencia', async () => {
    fetchMock.mockResolvedValueOnce(respuestaDelModelo('{"referencia":1,"seguridad":"media"}'));
    expect((await peticion(JPG())).cuerpo).toMatchObject({ ok: true, ref: null });
  });
  it('tope por teléfono: el 21.º da 429 y no llama al modelo', async () => {
    for (let i = 0; i < fr.TOPE_DIARIO_POR_TELEFONO_DE_COMPARACION; i++) expect((await peticion(JPG())).codigo).toBe(200);
    fetchMock.mockClear();
    expect((await peticion(JPG())).codigo).toBe(429);
    expect(fetchMock).not.toHaveBeenCalled();
    // Otro teléfono sigue pudiendo.
    expect((await peticion(JPG(), { 'x-novuchat-telefono': '59100000096' })).codigo).toBe(200);
  });
  it('tope por comercio: con 300 hechas, la siguiente da 429 sin llamar al modelo', async () => {
    await cupoRef().set({ n: fr.TOPE_DIARIO_POR_COMERCIO });
    expect((await peticion(JPG())).codigo).toBe(429);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('el teléfono no queda en claro en el contador', async () => {
    await peticion(JPG());
    const d = JSON.stringify((await cupoRef().get()).data());
    expect(d).not.toContain(TEL);
    expect(d).toContain(gm.claveDeTelefono(TEL));
  });
});

describe('compararFotoDeReferencia: dos etapas', () => {
  const etapa = (init: { body: string }) => JSON.parse(init.body).systemInstruction.parts[0].text === fr.PROMPT_DE_CONFIRMACION ? 2 : 1;
  it('la etapa 1 da candidata y la etapa 2 dice que no: ref null', async () => {
    fetchMock.mockImplementation(async (_u: string, init: { body: string }) => etapa(init) === 2
      ? respuestaDelModelo('{"misma":false,"seguridad":"alta"}') : respuestaDelModelo('{"referencia":1,"seguridad":"alta"}'));
    const r = await peticion(JPG());
    expect(r.cuerpo).toMatchObject({ ok: true, ref: null });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it('la etapa 2 con respuesta rara: ref null', async () => {
    for (const rara of ['no sé', '{"misma":"true","seguridad":"alta"}', '{"misma":true,"seguridad":"baja"}', '']) {
      fetchMock.mockImplementation(async (_u: string, init: { body: string }) => etapa(init) === 2
        ? respuestaDelModelo(rara) : respuestaDelModelo('{"referencia":1,"seguridad":"alta"}'));
      expect((await peticion(JPG())).cuerpo, rara).toMatchObject({ ok: true, ref: null });
    }
  });
  it('la etapa 2 con error del modelo: ok:false', async () => {
    fetchMock.mockImplementation(async (_u: string, init: { body: string }) => etapa(init) === 2
      ? { ok: false, json: async () => ({}) } : respuestaDelModelo('{"referencia":1,"seguridad":"alta"}'));
    expect((await peticion(JPG())).cuerpo).toEqual({ ok: false, motivo: 'modelo' });
  });
  it('la etapa 2 recibe la candidata a tamaño completo y la foto del cliente, y nada más', async () => {
    await peticion(JPG());
    const cuerpo = JSON.parse((fetchMock.mock.calls[1] as [string, { body: string }])[1].body);
    expect(cuerpo.contents[0].parts.map((p: any) => p.text ?? 'imagen')).toEqual(['REFERENCIA:', 'imagen', 'FOTO DEL CLIENTE:', 'imagen']);
  });
  it('el cupo se descuenta UNA vez por foto, con las dos etapas', async () => {
    await peticion(JPG());
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((await cupoRef().get()).get('n')).toBe(1);
  });
  describe('con hojas de contacto', () => {
    beforeEach(async () => {
      almacen.objetos.set(`tenants/${T}/fotosDeReferencia/hojas/1.jpg`, JPG(64));
      await docRef().set({ version: Date.now() + Math.random(), refs: REFS, hojas: [{ objeto: 'hojas/1.jpg', ids: ['individuales-tacana', 'tapiz', 'bolsa-kraft'] }] });
    });
    it('la etapa 1 manda las hojas y la foto (no las referencias sueltas); la casilla global se traduce a la referencia', async () => {
      fetchMock.mockImplementation(async (_u: string, init: { body: string }) => etapa(init) === 2
        ? respuestaDelModelo('{"misma":true,"seguridad":"alta"}') : respuestaDelModelo('{"referencia":2,"seguridad":"alta"}'));
      const r = await peticion(JPG());
      expect(r.cuerpo).toMatchObject({ ok: true, ref: 'tapiz', tipo: 'a_recepcion', motivo: 'tapiz' });
      const c1 = JSON.parse((fetchMock.mock.calls[0] as [string, { body: string }])[1].body);
      expect(c1.systemInstruction.parts[0].text).toBe(fr.PROMPT_DE_HOJAS(3));
      expect(c1.contents[0].parts.map((p: any) => p.text ?? 'imagen')).toEqual(['HOJA DE REFERENCIAS 1:', 'imagen', 'FOTO DEL CLIENTE:', 'imagen']);
    });
    it('una casilla fuera de rango: ref null y NO se llama a la etapa 2', async () => {
      fetchMock.mockResolvedValue(respuestaDelModelo('{"referencia":4,"seguridad":"alta"}'));
      expect((await peticion(JPG())).cuerpo).toMatchObject({ ok: true, ref: null });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    it('sin una hoja en Storage: ok:false y no se llama al modelo', async () => {
      almacen.objetos.delete(`tenants/${T}/fotosDeReferencia/hojas/1.jpg`);
      expect((await peticion(JPG())).cuerpo).toEqual({ ok: false, motivo: 'imagenes' });
      expect(fetchMock).not.toHaveBeenCalled();
    });
    it('una hoja mal formada en el documento se ignora entera: se usan las referencias sueltas', async () => {
      await docRef().set({ version: Date.now() + Math.random(), refs: REFS, hojas: [{ objeto: '../x.jpg', ids: ['tapiz'] }] });
      await peticion(JPG());
      const c1 = JSON.parse((fetchMock.mock.calls[0] as [string, { body: string }])[1].body);
      expect(c1.systemInstruction.parts[0].text).toBe(fr.PROMPT);
    });
  });
});

describe('compararFotoDeReferencia: lo que sale', () => {
  it('las piezas, la sugerencia, el motivo y el texto salen del DOCUMENTO, no del modelo', async () => {
    fetchMock.mockResolvedValueOnce(respuestaDelModelo('{"referencia":1,"seguridad":"alta","piezas":["pieza-falsa"]}'));
    const r = await peticion(JPG());
    expect(r.cuerpo).toEqual({
      ok: true, ref: 'individuales-tacana', tipo: 'piezas', piezas: ['individuales-tacana', 'posavasos-tacana'],
      sugerencia: 'posavasos-tacana', motivo: null, texto: null,
    });
  });
  it('a recepción lleva su motivo y empaque su texto', async () => {
    fetchMock.mockResolvedValueOnce(respuestaDelModelo('{"referencia":2,"seguridad":"alta"}'));
    expect((await peticion(JPG())).cuerpo).toMatchObject({ ref: 'tapiz', tipo: 'a_recepcion', motivo: 'tapiz' });
    fetchMock.mockResolvedValueOnce(respuestaDelModelo('{"referencia":3,"seguridad":"alta"}'));
    expect((await peticion(JPG())).cuerpo).toMatchObject({ ref: 'bolsa-kraft', tipo: 'empaque', texto: 'bolsaKraft' });
  });
  it('el modelo recibe las tres referencias y la foto, con la clave en la cabecera y no en la URL', async () => {
    await peticion(JPG());
    const [url, init] = fetchMock.mock.calls[0] as [string, { headers: Record<string, string>; body: string }];
    expect(url).not.toContain('clave-de-prueba');
    expect(init.headers['x-goog-api-key']).toBe('clave-de-prueba');
    expect(JSON.parse(init.body).contents[0].parts).toHaveLength(8);
  });
  it('una referencia sin imagen en Storage se omite y la numeración sigue a las que sí están', async () => {
    almacen.objetos.delete(`tenants/${T}/fotosDeReferencia/individuales-tacana.jpg`);
    fetchMock.mockResolvedValueOnce(respuestaDelModelo('{"referencia":1,"seguridad":"alta"}'));
    expect((await peticion(JPG())).cuerpo).toMatchObject({ ref: 'tapiz' });
  });
});
