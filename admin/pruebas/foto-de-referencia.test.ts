/**
 * FOTO EXACTA (módulo Pedidos, 07/12/2026): `compararFotoDeReferencia`.
 *
 * Se escribe negando: firma → 401, sin token → 401, 6 MB → 413, PNG declarado JPEG → 415, sin documento
 * no se llama al modelo, el modelo caído da `ok:false`, el tope diario da 429 sin llamar al modelo, y
 * las piezas salen del DOCUMENTO aunque el modelo diga otras.
 * Ajuste del 09/12/2026: la etapa 1 da hasta 3 candidatas y la etapa 2 elige entre ellas. Ajuste del 13/12/2026 (fotos 42 y
 * 121 de la batería real): la etapa 1 llega a 18 s, la etapa 2 usa lo que quede hasta 27 s, y una respuesta NO FIRME de la
 * etapa 2 se consulta una segunda vez; un «no» firme nunca. Con un `Almacen` de mentira y `fetch`
 * sustituido: no hay red ni Storage.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// El registro se sustituye por un espía (la Function lo importa desde su propio node_modules).
const { info } = vi.hoisted(() => ({ info: vi.fn() }));
vi.mock('../functions/node_modules/firebase-functions/lib/logger/index.js', async (orig) => ({
  ...(await orig() as object), info,
}));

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
  // Por omisión: la etapa 1 da la candidata 1 y la etapa 2 (se la reconoce por su instrucción) elige la referencia 1.
  fetchMock = vi.fn(async (_url: string, init: { body: string }) =>
    JSON.parse(init.body).systemInstruction.parts[0].text === fr.PROMPT_DE_CONFIRMACION
      ? respuestaDelModelo('{"referencia":1,"seguridad":"alta"}')
      : respuestaDelModelo('{"candidatas":[1]}'));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('leerCandidatas: el modelo solo propone números', () => {
  it('toma hasta 3 enteros en rango, en el orden dado', () => {
    expect(fr.leerCandidatas('{"candidatas":[3,7,21]}', 21)).toEqual([3, 7, 21]);
    expect(fr.leerCandidatas(' {"candidatas":[5],"x":1} ', 21)).toEqual([5]);
    expect(fr.leerCandidatas('{"candidatas":[]}', 21)).toEqual([]);
  });
  it('más de 3: se usan las 3 primeras válidas', () => {
    expect(fr.leerCandidatas('{"candidatas":[1,2,3,4,5]}', 21)).toEqual([1, 2, 3]);
    expect(fr.leerCandidatas('{"candidatas":[0,1,99,2,2,3,4]}', 21)).toEqual([1, 2, 3]);
  });
  it('fuera de rango, negativos, decimales y repetidos se descartan', () => {
    expect(fr.leerCandidatas('{"candidatas":[0,22,-1,2.5,4,4]}', 21)).toEqual([4]);
  });
  it('texto no numérico se descarta; texto solo de dígitos vale', () => {
    expect(fr.leerCandidatas('{"candidatas":["tres","3a"," 3","","12345",null,true,{},[1]]}', 21)).toEqual([]);
    expect(fr.leerCandidatas('{"candidatas":["3","07",4]}', 21)).toEqual([3, 7, 4]);
    expect(fr.leerCandidatas('{"candidatas":["22"]}', 21)).toEqual([]);
  });
  it.each([
    ['prosa con JSON', 'Candidatas {"candidatas":[1]}'],
    ['dos objetos', '{"candidatas":[1]}{"candidatas":[2]}'],
    ['arreglo', '[1,2]'],
    ['candidatas no es arreglo', '{"candidatas":1}'],
    ['campo del formato viejo', '{"referencia":1,"seguridad":"alta"}'],
    ['vacío', ''],
    ['no es JSON', 'uno'],
  ])('%s da []', (_n, crudo) => { expect(fr.leerCandidatas(crudo, 21)).toEqual([]); });
  it('un valor que no es texto da []', () => {
    expect(fr.leerCandidatas(undefined, 21)).toEqual([]);
    expect(fr.leerCandidatas({ candidatas: [1] }, 21)).toEqual([]);
  });
});

describe('leerConfirmacion: la etapa 2 solo vale con una referencia en rango y seguridad alta', () => {
  it('elige', () => {
    expect(fr.leerConfirmacion('{"referencia":2,"seguridad":"alta"}', 3)).toBe(2);
    expect(fr.leerConfirmacion('{"referencia":"3","seguridad":"alta","piezas":["x"]}', 3)).toBe(3);
  });
  it.each([
    ['cero', '{"referencia":0,"seguridad":"alta"}'],
    ['fuera de rango', '{"referencia":4,"seguridad":"alta"}'],
    ['negativo', '{"referencia":-1,"seguridad":"alta"}'],
    ['decimal', '{"referencia":2.5,"seguridad":"alta"}'],
    ['texto no numérico', '{"referencia":"dos","seguridad":"alta"}'],
    ['texto de dos dígitos', '{"referencia":"01","seguridad":"alta"}'],
    ['seguridad media', '{"referencia":2,"seguridad":"media"}'],
    ['seguridad baja', '{"referencia":2,"seguridad":"baja"}'],
    ['sin seguridad', '{"referencia":2}'],
    ['formato viejo', '{"misma":true,"seguridad":"alta"}'],
    ['prosa con JSON', 'sí {"referencia":2,"seguridad":"alta"}'],
    ['dos objetos', '{"referencia":2,"seguridad":"alta"}{"referencia":2,"seguridad":"alta"}'],
    ['vacío', ''],
    ['arreglo', '[2]'],
  ])('%s da null', (_n, crudo) => { expect(fr.leerConfirmacion(crudo, 3)).toBeNull(); });
  it('con una sola candidata, la 2 está fuera de rango', () => { expect(fr.leerConfirmacion('{"referencia":2,"seguridad":"alta"}', 1)).toBeNull(); });
  it('lo que no es texto da null', () => {
    expect(fr.leerConfirmacion(undefined, 3)).toBeNull();
    expect(fr.leerConfirmacion({ referencia: 1, seguridad: 'alta' }, 3)).toBeNull();
  });
});

describe('prompts y cuerpos', () => {
  const FRASE = 'Responde solo JSON: {"candidatas": [los números de las 3 referencias más parecidas, de la más a la menos probable; '
    + 'da siempre 3 salvo que ninguna se parezca en nada, y entonces la lista vacía]}.';
  it('los dos prompts de la etapa 1 piden candidatas con el texto exacto', () => {
    expect(fr.PROMPT.endsWith(FRASE)).toBe(true);
    expect(fr.PROMPT_DE_HOJAS(3).endsWith(FRASE)).toBe(true);
    expect(fr.PROMPT).not.toContain('"seguridad"');
  });
  it('etapa 1: temperatura 0, JSON, 60 tokens, las referencias numeradas y la foto al final', () => {
    const c = fr.armarCuerpo([{ mime: 'image/jpeg', b64: 'AA' }, { mime: 'image/jpeg', b64: 'BB' }], { mime: 'image/png', b64: 'CC' }) as any;
    expect(c.systemInstruction.parts[0].text).toBe(fr.PROMPT);
    expect(c.generationConfig).toEqual({ temperature: 0, maxOutputTokens: 60, responseMimeType: 'application/json' });
    const p = c.contents[0].parts;
    expect(p.map((x: any) => x.text ?? x.inline_data.data)).toEqual(['REFERENCIA 1:', 'AA', 'REFERENCIA 2:', 'BB', 'FOTO DEL CLIENTE:', 'CC']);
    expect(p[5].inline_data.mime_type).toBe('image/png');
  });
  it('etapa 2: 40 tokens, candidatas numeradas y la foto al final', () => {
    const c = fr.armarCuerpoDeConfirmacion([{ mime: 'image/jpeg', b64: 'AA' }, { mime: 'image/jpeg', b64: 'BB' }], { mime: 'image/png', b64: 'CC' }) as any;
    expect(c.systemInstruction.parts[0].text).toBe(fr.PROMPT_DE_CONFIRMACION);
    expect(c.generationConfig).toEqual({ temperature: 0, maxOutputTokens: 40, responseMimeType: 'application/json' });
    expect(c.contents[0].parts.map((x: any) => x.text ?? x.inline_data.data)).toEqual(['REFERENCIA 1:', 'AA', 'REFERENCIA 2:', 'BB', 'FOTO DEL CLIENTE:', 'CC']);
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
    // Con respaldo, el error debe repetirse en las dos llamadas para que falle la etapa.
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({}) });
    const r = await peticion(JPG());
    expect(r.codigo).toBe(200);
    expect(r.cuerpo).toEqual({ ok: false, motivo: 'modelo' });
  });
  it('el modelo con tiempo agotado: ok:false', async () => {
    fetchMock.mockRejectedValue(new Error('timeout'));
    expect((await peticion(JPG())).cuerpo).toEqual({ ok: false, motivo: 'modelo' });
  });
  it('la etapa 2 con seguridad media: sin coincidencia', async () => {
    fetchMock.mockImplementation(async (_u: string, init: { body: string }) => JSON.parse(init.body).systemInstruction.parts[0].text === fr.PROMPT_DE_CONFIRMACION
      ? respuestaDelModelo('{"referencia":1,"seguridad":"media"}') : respuestaDelModelo('{"candidatas":[1]}'));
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
  /** Fija lo que responde cada etapa; el resto del intercambio no cambia. */
  const modelo = (e1: string, e2: string | { ok: false; json: () => Promise<object> }) =>
    fetchMock.mockImplementation(async (_u: string, init: { body: string }) => {
      if (etapa(init) === 1) return respuestaDelModelo(e1);
      return typeof e2 === 'string' ? respuestaDelModelo(e2) : e2;
    });
  const cuerpoDe = (i: number) => JSON.parse((fetchMock.mock.calls[i] as [string, { body: string }])[1].body);

  it('la etapa 1 da tres candidatas y la etapa 2 elige la segunda', async () => {
    modelo('{"candidatas":[1,2,3]}', '{"referencia":2,"seguridad":"alta"}');
    const r = await peticion(JPG());
    expect(r.cuerpo).toMatchObject({ ok: true, ref: 'tapiz', tipo: 'a_recepcion', motivo: 'tapiz' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it('la elección de la etapa 2 se traduce por el orden de las candidatas, no por la lista completa', async () => {
    modelo('{"candidatas":[3,1]}', '{"referencia":2,"seguridad":"alta"}');
    expect((await peticion(JPG())).cuerpo).toMatchObject({ ref: 'individuales-tacana' });
  });
  it('números como texto de dígitos valen', async () => {
    modelo('{"candidatas":["2"]}', '{"referencia":"1","seguridad":"alta"}');
    expect((await peticion(JPG())).cuerpo).toMatchObject({ ref: 'tapiz' });
  });
  it('candidatas repetidas y más de 3: la etapa 2 recibe 3 como máximo, sin repetir', async () => {
    modelo('{"candidatas":[1,1,2,2,3,3,4,5]}', '{"referencia":3,"seguridad":"alta"}');
    expect((await peticion(JPG())).cuerpo).toMatchObject({ ref: 'bolsa-kraft' });
    expect(cuerpoDe(1).contents[0].parts.map((p: any) => p.text ?? 'imagen'))
      .toEqual(['REFERENCIA 1:', 'imagen', 'REFERENCIA 2:', 'imagen', 'REFERENCIA 3:', 'imagen', 'FOTO DEL CLIENTE:', 'imagen']);
  });
  it.each([
    ['fuera de rango', '{"candidatas":[0,4,99,-1]}'],
    ['texto no numérico', '{"candidatas":["uno","dos"]}'],
    ['lista vacía', '{"candidatas":[]}'],
    ['formato viejo', '{"referencia":1,"seguridad":"alta"}'],
    ['basura', 'no sé'],
  ])('etapa 1 con %s: sin coincidencia y NO hay etapa 2', async (_n, e1) => {
    modelo(e1, '{"referencia":1,"seguridad":"alta"}');
    expect((await peticion(JPG())).cuerpo).toEqual({ ok: true, ref: null, motivo: 'sin_coincidencia' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it.each([
    ['0', '{"referencia":0,"seguridad":"alta"}'],
    ['fuera de rango', '{"referencia":2,"seguridad":"alta"}'],
    ['seguridad media', '{"referencia":1,"seguridad":"media"}'],
    ['seguridad baja', '{"referencia":1,"seguridad":"baja"}'],
    ['formato viejo', '{"misma":true,"seguridad":"alta"}'],
    ['respuesta rara', 'no sé'],
    ['vacía', ''],
  ])('etapa 2 con %s (una sola candidata): sin coincidencia', async (_n, e2) => {
    modelo('{"candidatas":[1]}', e2);
    expect((await peticion(JPG())).cuerpo).toEqual({ ok: true, ref: null, motivo: 'sin_coincidencia' });
    // Un «no» firme (referencia 0, seguridad alta) se consulta una vez; cualquier otra respuesta, dos (13/12/2026).
    expect(fetchMock).toHaveBeenCalledTimes(fr.veredictoDeEleccion(e2, 1).firme ? 2 : 3);
  });
  it('la etapa 2 con error del modelo: ok:false', async () => {
    modelo('{"candidatas":[1]}', { ok: false, json: async () => ({}) });
    expect((await peticion(JPG())).cuerpo).toEqual({ ok: false, motivo: 'modelo' });
  });
  it('la etapa 2 recibe solo las candidatas a tamaño completo y la foto del cliente', async () => {
    modelo('{"candidatas":[2,3]}', '{"referencia":1,"seguridad":"alta"}');
    await peticion(JPG());
    const c2 = cuerpoDe(1);
    expect(c2.systemInstruction.parts[0].text).toBe(fr.PROMPT_DE_CONFIRMACION);
    expect(c2.contents[0].parts.map((p: any) => p.text ?? 'imagen')).toEqual(['REFERENCIA 1:', 'imagen', 'REFERENCIA 2:', 'imagen', 'FOTO DEL CLIENTE:', 'imagen']);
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
      modelo('{"candidatas":[2]}', '{"referencia":1,"seguridad":"alta"}');
      const r = await peticion(JPG());
      expect(r.cuerpo).toMatchObject({ ok: true, ref: 'tapiz', tipo: 'a_recepcion', motivo: 'tapiz' });
      const c1 = cuerpoDe(0);
      expect(c1.systemInstruction.parts[0].text).toBe(fr.PROMPT_DE_HOJAS(3));
      expect(c1.generationConfig.maxOutputTokens).toBe(60);
      expect(c1.contents[0].parts.map((p: any) => p.text ?? 'imagen')).toEqual(['HOJA DE REFERENCIAS 1:', 'imagen', 'FOTO DEL CLIENTE:', 'imagen']);
    });
    it('una casilla fuera de rango: ref null y NO se llama a la etapa 2', async () => {
      fetchMock.mockResolvedValue(respuestaDelModelo('{"candidatas":[4]}'));
      expect((await peticion(JPG())).cuerpo).toMatchObject({ ok: true, ref: null });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    it('una candidata sin imagen completa se omite y la numeración de la etapa 2 sigue a las que sí están', async () => {
      almacen.objetos.delete(`tenants/${T}/fotosDeReferencia/individuales-tacana.jpg`);
      modelo('{"candidatas":[1,2,3]}', '{"referencia":1,"seguridad":"alta"}');
      expect((await peticion(JPG())).cuerpo).toMatchObject({ ok: true, ref: 'tapiz' });
      expect(cuerpoDe(1).contents[0].parts.map((p: any) => p.text ?? 'imagen'))
        .toEqual(['REFERENCIA 1:', 'imagen', 'REFERENCIA 2:', 'imagen', 'FOTO DEL CLIENTE:', 'imagen']);
    });
    it('si ninguna candidata tiene imagen completa: ok:false imagenes y no hay etapa 2', async () => {
      almacen.objetos.delete(`tenants/${T}/fotosDeReferencia/tapiz.jpg`);
      modelo('{"candidatas":[2]}', '{"referencia":1,"seguridad":"alta"}');
      expect((await peticion(JPG())).cuerpo).toEqual({ ok: false, motivo: 'imagenes' });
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
  const modelo2 = (e1: string, e2: string) => fetchMock.mockImplementation(async (_u: string, init: { body: string }) =>
    respuestaDelModelo(JSON.parse(init.body).systemInstruction.parts[0].text === fr.PROMPT_DE_CONFIRMACION ? e2 : e1));
  it('las piezas, la sugerencia, el motivo y el texto salen del DOCUMENTO, no del modelo', async () => {
    modelo2('{"candidatas":[1]}', '{"referencia":1,"seguridad":"alta","piezas":["pieza-falsa"]}');
    const r = await peticion(JPG());
    expect(r.cuerpo).toEqual({
      ok: true, ref: 'individuales-tacana', tipo: 'piezas', piezas: ['individuales-tacana', 'posavasos-tacana'],
      sugerencia: 'posavasos-tacana', motivo: null, texto: null,
    });
  });
  it('a recepción lleva su motivo y empaque su texto', async () => {
    modelo2('{"candidatas":[2]}', '{"referencia":1,"seguridad":"alta"}');
    expect((await peticion(JPG())).cuerpo).toMatchObject({ ref: 'tapiz', tipo: 'a_recepcion', motivo: 'tapiz' });
    modelo2('{"candidatas":[3]}', '{"referencia":1,"seguridad":"alta"}');
    expect((await peticion(JPG())).cuerpo).toMatchObject({ ref: 'bolsa-kraft', tipo: 'empaque', texto: 'bolsaKraft' });
  });
  it('la etapa 1 recibe las tres referencias y la foto, con la clave en la cabecera y no en la URL', async () => {
    await peticion(JPG());
    const [url, init] = fetchMock.mock.calls[0] as [string, { headers: Record<string, string>; body: string }];
    expect(url).not.toContain('clave-de-prueba');
    expect(init.headers['x-goog-api-key']).toBe('clave-de-prueba');
    expect(JSON.parse(init.body).contents[0].parts).toHaveLength(8);
  });
  it('una referencia sin imagen en Storage se omite y la numeración sigue a las que sí están', async () => {
    almacen.objetos.delete(`tenants/${T}/fotosDeReferencia/individuales-tacana.jpg`);
    modelo2('{"candidatas":[1,2]}', '{"referencia":1,"seguridad":"alta"}');
    expect((await peticion(JPG())).cuerpo).toMatchObject({ ref: 'tapiz' });
  });
});

describe('compararFotoDeReferencia: el registro', () => {
  beforeEach(() => { info.mockClear(); });
  const registros = () => info.mock.calls.map((c) => c[1] as Record<string, unknown>);

  it('un registro por petición, con tenant, desenlace, etapa y candidatas', async () => {
    await peticion(JPG());
    expect(registros()).toEqual([{ tenant: T, desenlace: 'coincide', etapa: 2, candidatas: 1, ms: expect.any(Number), respaldos: 0, eleccion: 'si', segundas: 0 }]);
    expect(Number.isInteger(registros()[0]?.['ms'])).toBe(true);
  });
  it('sin candidatas: sin_coincidencia en la etapa 1', async () => {
    fetchMock.mockResolvedValue(respuestaDelModelo('{"candidatas":[]}'));
    await peticion(JPG());
    expect(registros()).toEqual([{ tenant: T, desenlace: 'sin_coincidencia', etapa: 1, candidatas: 0, ms: expect.any(Number), respaldos: 0, segundas: 0 }]);
  });
  it('modelo caído en la etapa 1, tope y sin_referencias tras el cupo', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({}) });
    await peticion(JPG());
    await cupoRef().set({ n: fr.TOPE_DIARIO_POR_COMERCIO });
    await peticion(JPG());
    expect(registros().map((r) => [r['desenlace'], r['etapa']])).toEqual([['modelo', 1], ['tope', 1]]);
  });
  it('nada del registro contiene el teléfono, el id del mensaje, bytes ni el texto del modelo', async () => {
    fetchMock.mockImplementation(async (_u: string, init: { body: string }) =>
      respuestaDelModelo(JSON.parse(init.body).systemInstruction.parts[0].text === fr.PROMPT_DE_CONFIRMACION
        ? '{"referencia":1,"seguridad":"alta","nota":"TEXTO-DEL-MODELO"}' : '{"candidatas":[1],"nota":"TEXTO-DEL-MODELO"}'));
    await peticion(JPG());
    const todo = JSON.stringify(info.mock.calls);
    for (const prohibido of [TEL, gm.claveDeTelefono(TEL), 'wamid.x', 'TEXTO-DEL-MODELO', JPG(64).toString('base64').slice(0, 20)]) {
      expect(todo).not.toContain(prohibido);
    }
  });
});

describe('compararFotoDeReferencia: llamada de respaldo', () => {
  const original = structuredClone(fr.PLAZOS);
  beforeEach(() => {
    info.mockClear();
    // Plazos cortos para no volver lentas las pruebas; la lógica es la misma.
    fr.PLAZOS.etapa1 = { totalMs: 700, respaldoMs: 150 };
    fr.PLAZOS.etapa2 = { totalMs: 500, respaldoMs: 120 };
  });
  afterEach(() => { fr.PLAZOS.etapa1 = original.etapa1; fr.PLAZOS.etapa2 = original.etapa2; });

  const colgada = () => new Promise<never>(() => { /* nunca responde */ });
  const etapaDe = (init: { body: string }) => JSON.parse(init.body).systemInstruction.parts[0].text === fr.PROMPT_DE_CONFIRMACION ? 2 : 1;
  const respuesta = (e: 1 | 2) => respuestaDelModelo(e === 1 ? '{"candidatas":[2]}' : '{"referencia":1,"seguridad":"alta"}');
  /** La N-ésima llamada de cada etapa (desde 1) se comporta según `comportamiento`; las demás responden bien. */
  const conLlamadas = (comportamiento: (e: 1 | 2, n: number) => 'colgada' | 'error' | 'bien') => {
    const vistas = { 1: 0, 2: 0 };
    fetchMock.mockImplementation(async (_u: string, init: { body: string }) => {
      const e = etapaDe(init) as 1 | 2;
      const c = comportamiento(e, ++vistas[e]);
      if (c === 'colgada') return colgada();
      if (c === 'error') return { ok: false, json: async () => ({}) };
      return respuesta(e);
    });
  };
  const ultimoRegistro = () => info.mock.calls.at(-1)?.[1] as Record<string, unknown>;

  it('sin demora no hay respaldo: 2 llamadas en total y respaldos 0', async () => {
    await new Promise((r) => setTimeout(r, 0));
    const r = await peticion(JPG());
    expect(r.cuerpo).toMatchObject({ ok: true, ref: 'individuales-tacana' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(ultimoRegistro()).toMatchObject({ respaldos: 0 });
    // Pasado el plazo del respaldo no sale ninguna llamada tardía.
    await new Promise((res) => setTimeout(res, 250));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it('etapa 1 con la primera llamada colgada: vale el respaldo', async () => {
    conLlamadas((e, n) => (e === 1 && n === 1 ? 'colgada' : 'bien'));
    const r = await peticion(JPG());
    expect(r.cuerpo).toMatchObject({ ok: true, ref: 'tapiz' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(ultimoRegistro()).toMatchObject({ desenlace: 'coincide', respaldos: 1 });
  });
  it('primera llamada con error inmediato: el respaldo sale sin esperar el plazo', async () => {
    fr.PLAZOS.etapa1 = { totalMs: 60_000, respaldoMs: 60_000 };
    fr.PLAZOS.etapa2 = { totalMs: 60_000, respaldoMs: 60_000 };
    conLlamadas((e, n) => (e === 1 && n === 1 ? 'error' : 'bien'));
    const t0 = Date.now();
    const r = await peticion(JPG());
    expect(Date.now() - t0).toBeLessThan(5_000);
    expect(r.cuerpo).toMatchObject({ ok: true, ref: 'tapiz' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(ultimoRegistro()).toMatchObject({ respaldos: 1 });
  });
  it('las dos llamadas colgadas: ok:false modelo al agotarse el plazo total', async () => {
    conLlamadas((e) => (e === 1 ? 'colgada' : 'bien'));
    const r = await peticion(JPG());
    expect(r.cuerpo).toEqual({ ok: false, motivo: 'modelo' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(ultimoRegistro()).toMatchObject({ desenlace: 'modelo', etapa: 1, respaldos: 1 });
  });
  it('las dos llamadas en error: ok:false modelo', async () => {
    conLlamadas((e) => (e === 1 ? 'error' : 'bien'));
    expect((await peticion(JPG())).cuerpo).toEqual({ ok: false, motivo: 'modelo' });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
  it('etapa 2 colgada con respaldo que responde: coincide', async () => {
    conLlamadas((e, n) => (e === 2 && n === 1 ? 'colgada' : 'bien'));
    const r = await peticion(JPG());
    expect(r.cuerpo).toMatchObject({ ok: true, ref: 'tapiz' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(ultimoRegistro()).toMatchObject({ desenlace: 'coincide', etapa: 2, respaldos: 1 });
  });
  it('etapa 2 con las dos colgadas: ok:false modelo en la etapa 2', async () => {
    conLlamadas((e) => (e === 2 ? 'colgada' : 'bien'));
    expect((await peticion(JPG())).cuerpo).toEqual({ ok: false, motivo: 'modelo' });
    expect(ultimoRegistro()).toMatchObject({ desenlace: 'modelo', etapa: 2, respaldos: 1 });
  });
  it('un respaldo en cada etapa suma respaldos 2', async () => {
    conLlamadas((_e, n) => (n === 1 ? 'colgada' : 'bien'));
    expect((await peticion(JPG())).cuerpo).toMatchObject({ ok: true, ref: 'tapiz' });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(ultimoRegistro()).toMatchObject({ respaldos: 2 });
  });
  it('el cupo se descuenta UNA vez aunque haya respaldos', async () => {
    conLlamadas((_e, n) => (n === 1 ? 'colgada' : 'bien'));
    await peticion(JPG());
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect((await cupoRef().get()).get('n')).toBe(1);
  });
  it('el registro trae ms entero y respaldos, y nada sensible', async () => {
    conLlamadas((e, n) => (e === 1 && n === 1 ? 'colgada' : 'bien'));
    await peticion(JPG());
    const reg = ultimoRegistro();
    expect(Number.isInteger(reg['ms'])).toBe(true);
    expect(reg['ms'] as number).toBeGreaterThanOrEqual(0);
    expect(Object.keys(reg).sort()).toEqual(['candidatas', 'desenlace', 'eleccion', 'etapa', 'ms', 'respaldos', 'segundas', 'tenant']);
    const todo = JSON.stringify(info.mock.calls);
    for (const prohibido of [TEL, gm.claveDeTelefono(TEL), 'wamid.x', JPG(64).toString('base64').slice(0, 20)]) {
      expect(todo).not.toContain(prohibido);
    }
  });
});

describe('veredictoDeEleccion y claseDeEleccion: qué es un veredicto firme', () => {
  it.each([
    ['{"referencia":2,"seguridad":"alta"}', { ref: 2, firme: true }, 'si'],
    ['{"referencia":0,"seguridad":"alta"}', { ref: null, firme: true }, 'no'],
    ['{"referencia":"0","seguridad":"alta"}', { ref: null, firme: true }, 'no'],
    ['{"referencia":2,"seguridad":"media"}', { ref: null, firme: false }, 'dudosa'],
    ['{"referencia":0,"seguridad":"baja"}', { ref: null, firme: false }, 'dudosa'],
    ['{"referencia":7,"seguridad":"alta"}', { ref: null, firme: false }, 'dudosa'],
    ['{"referencia":-1,"seguridad":"alta"}', { ref: null, firme: false }, 'dudosa'],
    ['{"seguridad":"alta"}', { ref: null, firme: false }, 'dudosa'],
    ['no es json', { ref: null, firme: false }, 'invalida'],
    [null, { ref: null, firme: false }, 'invalida'],
  ])('%s', (crudo, veredicto, clase) => {
    expect(fr.veredictoDeEleccion(crudo, 3)).toEqual(veredicto);
    expect(fr.claseDeEleccion(crudo, 3)).toBe(clase);
  });
});

describe('compararFotoDeReferencia: segunda consulta de la etapa 2 y tiempo de la petición', () => {
  const original = structuredClone(fr.PLAZOS);
  beforeEach(() => { info.mockClear(); });
  afterEach(() => { Object.assign(fr.PLAZOS, structuredClone(original)); });
  const etapaDe = (init: { body: string }) => JSON.parse(init.body).systemInstruction.parts[0].text === fr.PROMPT_DE_CONFIRMACION ? 2 : 1;
  /** La etapa 1 propone la casilla 2; la etapa 2 responde, en orden, los textos dados (el último se repite). */
  const conEleccion = (...textos: string[]) => {
    let n = 0;
    fetchMock.mockImplementation(async (_u: string, init: { body: string }) => {
      if (etapaDe(init) === 1) return respuestaDelModelo('{"candidatas":[2]}');
      const t = textos[Math.min(n, textos.length - 1)]; n++;
      return respuestaDelModelo(t as string);
    });
  };
  const llamadasDeEtapa2 = () => fetchMock.mock.calls.filter((c: unknown[]) => etapaDe(c[1] as { body: string }) === 2).length;
  const ultimoRegistro = () => info.mock.calls.at(-1)?.[1] as Record<string, unknown>;

  it('foto 121: una respuesta dudosa y luego «alta»: coincide, con una segunda consulta', async () => {
    conEleccion('{"referencia":1,"seguridad":"media"}', '{"referencia":1,"seguridad":"alta"}');
    expect((await peticion(JPG())).cuerpo).toMatchObject({ ok: true, ref: 'tapiz' });
    expect(llamadasDeEtapa2()).toBe(2);
    expect(ultimoRegistro()).toMatchObject({ desenlace: 'coincide', segundas: 1, eleccion: 'si' });
  });
  it('una respuesta inválida también se consulta otra vez', async () => {
    conEleccion('{"referencia":', '{"referencia":1,"seguridad":"alta"}');
    expect((await peticion(JPG())).cuerpo).toMatchObject({ ok: true, ref: 'tapiz' });
    expect(llamadasDeEtapa2()).toBe(2);
  });
  it('un «no» firme NO se vuelve a consultar, aunque la segunda diría que sí', async () => {
    conEleccion('{"referencia":0,"seguridad":"alta"}', '{"referencia":1,"seguridad":"alta"}');
    expect((await peticion(JPG())).cuerpo).toEqual({ ok: true, ref: null, motivo: 'sin_coincidencia' });
    expect(llamadasDeEtapa2()).toBe(1);
    expect(ultimoRegistro()).toMatchObject({ desenlace: 'sin_coincidencia', segundas: 0, eleccion: 'no' });
  });
  it('un «sí» firme no se vuelve a consultar', async () => {
    conEleccion('{"referencia":1,"seguridad":"alta"}');
    await peticion(JPG());
    expect(llamadasDeEtapa2()).toBe(1);
    expect(ultimoRegistro()).toMatchObject({ segundas: 0, eleccion: 'si' });
  });
  it('dos respuestas dudosas: sin coincidencia y nunca más de una segunda consulta', async () => {
    conEleccion('{"referencia":1,"seguridad":"media"}');
    expect((await peticion(JPG())).cuerpo).toEqual({ ok: true, ref: null, motivo: 'sin_coincidencia' });
    expect(llamadasDeEtapa2()).toBe(2);
    expect(ultimoRegistro()).toMatchObject({ segundas: 1, eleccion: 'dudosa' });
  });
  it('el cupo se descuenta UNA vez aunque haya segunda consulta', async () => {
    conEleccion('{"referencia":1,"seguridad":"media"}', '{"referencia":1,"seguridad":"alta"}');
    await peticion(JPG());
    expect((await cupoRef().get()).get('n')).toBe(1);
  });
  it('sin tiempo para la etapa 2 no se la lanza: ok:false modelo en la etapa 2', async () => {
    fr.PLAZOS.peticionMs = 0;
    conEleccion('{"referencia":1,"seguridad":"alta"}');
    expect((await peticion(JPG())).cuerpo).toEqual({ ok: false, motivo: 'modelo' });
    expect(llamadasDeEtapa2()).toBe(0);
    expect(ultimoRegistro()).toMatchObject({ desenlace: 'modelo', etapa: 2 });
  });
  it('sin tiempo para la segunda consulta, una dudosa queda en sin coincidencia', async () => {
    fr.PLAZOS.minimoEtapa2Ms = 0;
    let n = 0;
    fetchMock.mockImplementation(async (_u: string, init: { body: string }) => {
      if (etapaDe(init) === 1) return respuestaDelModelo('{"candidatas":[2]}');
      n++;
      fr.PLAZOS.minimoEtapa2Ms = 1_000_000; // después de la primera consulta ya no alcanza el tiempo
      return respuestaDelModelo('{"referencia":1,"seguridad":"media"}');
    });
    expect((await peticion(JPG())).cuerpo).toEqual({ ok: true, ref: null, motivo: 'sin_coincidencia' });
    expect(n).toBe(1);
  });
  it('los plazos de producción: etapa 1 hasta 18 s y la petición entera bajo los 30 s del nodo', () => {
    expect(original.etapa1.totalMs).toBe(18_000);
    expect(original.peticionMs).toBeLessThan(30_000);
    expect(original.etapa1.totalMs + original.minimoEtapa2Ms).toBeLessThanOrEqual(original.peticionMs);
  });
});
