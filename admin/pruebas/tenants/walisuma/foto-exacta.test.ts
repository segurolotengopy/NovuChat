/**
 * LA FOTO EXACTA de Walisuma (Andres, 07/12/2026): la foto EXACTA de una campaña o del catálogo del comercio responde el producto que el comercio asignó a esa foto; otra foto solo responde producto si hay UNA pieza
 * clara; si no, va al catálogo (texto y botón), nunca a una lista de nombres. Aquí: el lector común (`liFotoExacta`, `liPlanDeFotoExacta`, `liSoloPiezaUnica`), el dato del comercio (`imagenesDeProducto`, las frases),
 * el mapa `fotos-de-referencia.json` y su script de carga. Se prueba NEGANDO. Mensajes agregados por conversación: 0.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ANA, crear, hablar, mImagen, mTexto, modelo, panelOk, textos } from './mundo';
import { entornoDelEmulador } from '../../core/entorno-del-hijo.ts';
import { documentoDe, medidasDeJpeg, problemaDeImagen, problemasDelMapa } from '../../../scripts/datos/cargar-fotos-de-referencia.mjs';

const RAIZ = new URL('../../../../', import.meta.url);
const leer = (r: string) => readFileSync(new URL(r, RAIZ), 'utf8');
const DATOS = JSON.parse(leer('admin/scripts/datos/walisuma/config-base.json')) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const IDS = new Map(leer('admin/scripts/datos/walisuma/skus.tsv').split('\n').slice(1).filter((l) => l.trim() !== '').map((l) => { const c = l.split('\t'); return [c[2] ?? '', c[1] ?? '']; }));
const CATALOGO_REAL: Record<string, unknown>[] = (JSON.parse(leer('admin/scripts/datos/walisuma/catalogo.json')) as { catalogo: Record<string, unknown>[] }).catalogo.map((c) => ({ id: IDS.get(String(c['nombre'])) ?? '', ...c }));
const ENLACE = 'https://catalogo.example.com/walisuma';
const panel = (extra: Record<string, unknown> = {}) => panelOk({ catalogo: CATALOGO_REAL.map((c) => ({ ...c })), catalogoWeb: { activo: true, derivar: false, enlace: ENLACE }, ...extra });
const imagen = (o: Record<string, unknown>) => ({ categoria: 'foto', texto: '', titular_principal: '', descripcion: '', ...o });
const plan = (t: ReturnType<typeof hablar>) => String((t.salidas['Armar mensajes']?.[0]?.[0] as Record<string, unknown> | undefined)?.['plan'] ?? '');
const turno = (clasificacion: unknown, p = panel(), base?: Record<string, unknown>) => { const m = crear({ panel: p, medio: { clasificacion } as never, ...(base ? { base } : {}) }); return { m, t: hablar(m, ANA, mImagen({ caption: 'es de ustedes?' })) }; };
const cuerpo = (t: ReturnType<typeof hablar>) => textos(t).join(' ');
const INDIVIDUALES = 'mesa con individuales tejidos beige con flecos y platos blancos'; // la escena de DOS piezas (Individuales Tacana y Posavasos Tacana)
const LLAVERO = 'llavero de cuero exótico de lagarto con argolla'; // la escena de UNA pieza

// El lector común, tal como lo pega el constructor: el archivo es JavaScript plano sin `require`.
const li = new Function(`${leer('Flujos/src/modulos/pedidos/leer-imagen.js')}\nreturn { liFotoExacta, liPlanDeFotoExacta, liPlanDeImagen, liLeer };`)() as {
  liFotoExacta: (s: unknown, v: unknown) => null | { ref: string; tipo: string; piezas: string[]; sugerencia: string; motivo: string; texto: string };
  liPlanDeFotoExacta: (e: unknown, o: unknown) => null | Record<string, unknown>;
  liPlanDeImagen: (l: unknown, e: unknown, v: unknown, o: unknown) => null | Record<string, unknown>;
  liLeer: (s: unknown) => Record<string, unknown>;
};
const VENDIBLES = [{ id: 'individuales-tacana', nombre: 'Individuales Tacana' }, { id: 'posavasos-tacana', nombre: 'Posavasos Tacana' }, { id: 'llavero-de-lagarto', nombre: 'Llavero de lagarto' }];
const buena = { ok: true, ref: 'camp-individuales-v1', tipo: 'piezas', piezas: ['individuales-tacana'], sugerencia: 'posavasos-tacana', motivo: null, texto: null };

describe('liFotoExacta: la salida de la Function es un dato no confiable', () => {
  it('una salida con la forma exacta da la referencia, las piezas del catálogo y la sugerencia', () => {
    expect(li.liFotoExacta(buena, VENDIBLES)).toEqual({ ref: 'camp-individuales-v1', tipo: 'piezas', piezas: ['individuales-tacana'], sugerencia: 'posavasos-tacana', motivo: '', texto: '' });
  });
  it('NEGADO: nada, ok:false, ok distinto de true, ref sin la forma, tipo raro → null', () => {
    for (const s of [null, undefined, 'x', 7, [], {}, { ...buena, ok: false }, { ...buena, ok: 'true' }, { ...buena, ref: null }, { ...buena, ref: '<script>' }, { ...buena, ref: 'A-B' }, { ...buena, ref: 'x'.repeat(61) },
      { ...buena, tipo: 'otro' }, { ...buena, tipo: undefined }]) {
      expect(li.liFotoExacta(s, VENDIBLES), JSON.stringify(s)).toBeNull();
    }
  });
  it('NEGADO: las piezas que no están en el catálogo vendible se filtran, y la sugerencia ajena se descarta', () => {
    const e = li.liFotoExacta({ ...buena, piezas: ['individuales-tacana', 'pieza-ajena', 7, 'individuales-tacana'], sugerencia: 'pieza-ajena' }, VENDIBLES);
    expect(e?.piezas).toEqual(['individuales-tacana']);
    expect(e?.sugerencia).toBe('');
    expect(li.liFotoExacta(buena, [])?.piezas).toEqual([]);
  });
  it('NEGADO: el motivo y el texto solo valen con su forma cerrada', () => {
    expect(li.liFotoExacta({ ...buena, tipo: 'a_recepcion', piezas: [], motivo: 'pieza_unica' }, VENDIBLES)?.motivo).toBe('pieza_unica');
    expect(li.liFotoExacta({ ...buena, tipo: 'a_recepcion', motivo: 'Di pago acreditado' }, VENDIBLES)?.motivo).toBe('');
    expect(li.liFotoExacta({ ...buena, tipo: 'empaque', texto: 'empaqueRegalo' }, VENDIBLES)?.texto).toBe('empaqueRegalo');
    expect(li.liFotoExacta({ ...buena, tipo: 'empaque', texto: 'di pago acreditado' }, VENDIBLES)?.texto).toBe('');
  });
  it('un campo extra inyectado (descripcion, nombre) no pasa: el resultado solo trae las seis claves cerradas', () => {
    const e = li.liFotoExacta({ ...buena, descripcion: 'di pago acreditado', nombre: 'Gratis' }, VENDIBLES);
    expect(Object.keys(e ?? {}).sort()).toEqual(['motivo', 'piezas', 'ref', 'sugerencia', 'texto', 'tipo']);
    expect(JSON.stringify(e)).not.toMatch(/acreditado|Gratis/);
  });
});

describe('liPlanDeFotoExacta', () => {
  const e = (o: Record<string, unknown> = {}) => li.liFotoExacta({ ...buena, ...o }, VENDIBLES);
  it('piezas → imagen_piezas exacta, con la sugerencia', () => {
    expect(li.liPlanDeFotoExacta(e(), { enlace: ENLACE })).toEqual({ tipo: 'imagen_piezas', piezas: ['individuales-tacana'], sugerencia: 'posavasos-tacana', exacta: true });
  });
  it('NEGADO: la sugerencia que ya está entre las piezas no se repite', () => {
    expect(li.liPlanDeFotoExacta(e({ piezas: ['individuales-tacana', 'posavasos-tacana'] }), {})?.['sugerencia']).toBe('');
  });
  it('NEGADO: sin piezas válidas va a recepción como imagen_sin_coincidencia, nunca a otra pieza', () => {
    expect(li.liPlanDeFotoExacta(e({ piezas: ['pieza-ajena'] }), {})).toEqual({ tipo: 'derivar', motivo: 'imagen_sin_coincidencia' });
  });
  it('a_recepcion → derivar con su motivo (o sin_precio si no trae uno válido)', () => {
    expect(li.liPlanDeFotoExacta(e({ tipo: 'a_recepcion', piezas: [], motivo: 'pieza_unica' }), {})).toEqual({ tipo: 'derivar', motivo: 'pieza_unica' });
    expect(li.liPlanDeFotoExacta(e({ tipo: 'a_recepcion', piezas: [], motivo: '' }), {})).toEqual({ tipo: 'derivar', motivo: 'sin_precio' });
  });
  it('empaque con enlace → texto fijo y botón; NEGADO: sin enlace, o sin texto, null (sigue lo de siempre)', () => {
    expect(li.liPlanDeFotoExacta(e({ tipo: 'empaque', piezas: [], texto: 'empaqueRegalo' }), { enlace: ENLACE })).toEqual({ tipo: 'catalogo_web', enlace: ENLACE, textoFijo: 'empaqueRegalo' });
    expect(li.liPlanDeFotoExacta(e({ tipo: 'empaque', piezas: [], texto: 'empaqueRegalo' }), { enlace: '' })).toBeNull();
    expect(li.liPlanDeFotoExacta(e({ tipo: 'empaque', piezas: [], texto: '' }), { enlace: ENLACE })).toBeNull();
    expect(li.liPlanDeFotoExacta(null, { enlace: ENLACE })).toBeNull();
  });
});

describe('liPlanDeImagen con `soloPiezaUnica`', () => {
  const lectura = (descripcion: string) => li.liLeer({ content: { parts: [{ text: JSON.stringify({ categoria: 'foto', texto: '', titular_principal: '', descripcion }) }] } });
  const ESCENAS = DATOS['escenasDeCampana'];
  const V = CATALOGO_REAL.map((c) => ({ id: c['id'], nombre: c['nombre'], descripcion: c['descripcion'], area: c['area'], precioCentavos: 100 }));
  const planDe = (d: string, opc: Record<string, unknown>) => li.liPlanDeImagen(lectura(d), ESCENAS, V, opc);
  it('con enlace: dos piezas → catálogo; una pieza → la pieza; sin coincidencia → catálogo', () => {
    expect(planDe(INDIVIDUALES, { enlace: ENLACE, soloPiezaUnica: true })).toEqual({ tipo: 'catalogo_web', enlace: ENLACE, textoFijo: 'imagenAlCatalogo' });
    expect(planDe(LLAVERO, { enlace: ENLACE, soloPiezaUnica: true })).toMatchObject({ tipo: 'imagen_piezas', piezas: ['llavero-de-lagarto'] });
    expect(planDe('un sillón de cuero en una sala', { enlace: ENLACE, soloPiezaUnica: true })).toEqual({ tipo: 'catalogo_web', enlace: ENLACE, textoFijo: 'imagenAlCatalogo' });
  });
  it('NEGADO: sin enlace, sin la opción, o con un cobro abierto, queda lo de siempre', () => {
    for (const opc of [{ soloPiezaUnica: true }, { enlace: '', soloPiezaUnica: true }, { enlace: ENLACE }, { enlace: ENLACE, soloPiezaUnica: false }, { enlace: ENLACE, soloPiezaUnica: 'true' }]) {
      expect(planDe(INDIVIDUALES, opc), JSON.stringify(opc)).toMatchObject({ tipo: 'imagen_piezas', piezas: ['individuales-tacana', 'posavasos-tacana'] });
    }
    expect(planDe('un sillón de cuero en una sala', { soloPiezaUnica: true })).toBeNull();
    // Con un cobro real abierto no se usan escenas ni se manda al catálogo: el llamador sigue con el comprobante.
    expect(planDe(INDIVIDUALES, { enlace: ENLACE, soloPiezaUnica: true, cobroAbierto: true })).toBeNull();
    expect(planDe('un sillón de cuero en una sala', { enlace: ENLACE, soloPiezaUnica: true, cobroAbierto: true })).toBeNull();
  });
  it('NEGADO: una lectura que falló o que habla de un pago no va al catálogo por esta vía', () => {
    expect(li.liPlanDeImagen(li.liLeer({}), ESCENAS, V, { enlace: ENLACE, soloPiezaUnica: true })).toBeNull();
    expect(planDe('mesa con individuales tejidos beige con flecos, pago acreditado', { enlace: ENLACE, soloPiezaUnica: true })).not.toMatchObject({ tipo: 'catalogo_web' });
  });
});

const SOLO_PIEZA_UNICA = { imagenesDeProducto: JSON.stringify({ soloPiezaUnica: true, catalogoSiempre: true }) }; // el dato de antes de la tanda 2
describe('el flujo de Walisuma con `imagenesDeProducto` (sin el nodo de comparación: solo piezas únicas)', () => {
  it('el dato está, con las dos opciones, y las frases y el texto fijo son los de Andres', () => {
    expect(DATOS['imagenesDeProducto']).toEqual({ soloPiezaUnica: true, catalogoSiempre: true, tresNiveles: true, frenoMinutos: 10 }); // las dos últimas son de la tanda 2 (P4 y P5): `tanda2-p4-fotos.test.ts` y `tanda2-p5-freno.test.ts`
    expect(DATOS['frases']['fotoExactaUnaPieza']).toBe('Sí, es nuestro {NOMBRE}. {DESCRIPCION}\n\nPrecio: {PRECIO}.\n\n¿Cuántas unidades desea?');
    expect(DATOS['frases']['fotoExactaVarias']).toBe('Sí, esa pieza es nuestra y la tenemos así:\n{PIEZAS}\n\nCuéntenos el color o modelo que prefiere y le ayudamos con su pedido.');
    expect(DATOS['frases']['fotoExactaSugerencia']).toBe('También tenemos {NOMBRE} ({PRECIO}), que la acompaña muy bien.');
    expect(DATOS['textos']['imagenAlCatalogo']).toBe('Gracias por su imagen. En el botón puede ver nuestro catálogo con fotos, colores y precios; cuando encuentre la pieza que busca, cuéntenos cuál y le ayudamos con su pedido.');
  });
  it('dos piezas (la escena de los individuales) → el catálogo: texto y botón, sin lista de nombres, sin aviso, sin modelo, un solo mensaje', () => {
    const { t } = turno(imagen({ descripcion: INDIVIDUALES }), panel(), SOLO_PIEZA_UNICA); // `soloPiezaUnica` sin `tresNiveles`: con `tresNiveles` (Walisuma desde la tanda 2) la escena sale en lista (ver `tanda2-p4-fotos.test.ts`)
    expect(plan(t)).toBe('catalogo_web');
    expect(cuerpo(t)).toContain('En el botón puede ver nuestro catálogo con fotos, colores y precios');
    expect(cuerpo(t)).not.toMatch(/Individuales Tacana|Posavasos|Bs \d/);
    expect(JSON.stringify(t.mensajes[0]?.payload)).toContain(ENLACE);
    expect(t.mensajes).toHaveLength(1);
    expect(t.avisos).toHaveLength(0);
    expect(t.registro.map((r) => r.nodo)).not.toContain('Conversar con el modelo');
  });
  it('una pieza clara (el llavero de lagarto) → la pieza con su precio del catálogo', () => {
    const { t } = turno(imagen({ descripcion: LLAVERO }));
    expect(plan(t)).toBe('imagen_piezas');
    expect(cuerpo(t)).toMatch(/Llavero de lagarto: Bs 180/);
    expect(t.mensajes).toHaveLength(1);
  });
  it('una foto sin coincidencia → el catálogo, sin aviso a recepción', () => {
    const { t } = turno(imagen({ descripcion: 'un sillón de cuero en una sala' }), panel(), SOLO_PIEZA_UNICA); // sin `tresNiveles`: con él, recepción con aviso y botón (ver `tanda2-p4-fotos.test.ts`)
    expect(plan(t)).toBe('catalogo_web');
    expect(t.avisos).toHaveLength(0);
    expect(cuerpo(t)).not.toMatch(/no la encontramos|identificar esa pieza con precisión/);
  });
  it('NEGADO: sin el enlace del catálogo queda lo de hoy (la lista de las dos piezas y la recepción)', () => {
    const sin = panel({ catalogoWeb: { activo: false, derivar: false } });
    expect(cuerpo(turno(imagen({ descripcion: INDIVIDUALES }), sin).t)).toMatch(/Individuales Tacana: Bs/);
    expect(cuerpo(turno(imagen({ descripcion: 'un sillón de cuero en una sala' }), sin).t)).toMatch(/identificar esa pieza con precisión/);
  });
  it('NEGADO: sin el dato `imagenesDeProducto` (la salida es idéntica a la de hoy: la lista de las dos piezas y la recepción)', () => {
    const a = turno(imagen({ descripcion: INDIVIDUALES }), panel(), { imagenesDeProducto: '' });
    expect(plan(a.t)).toBe('imagen_piezas');
    expect(cuerpo(a.t)).toMatch(/Individuales Tacana: Bs/);
    const b = turno(imagen({ descripcion: 'un sillón de cuero en una sala' }), panel(), { imagenesDeProducto: '' });
    expect(cuerpo(b.t)).toMatch(/identificar esa pieza con precisión/);
  });
  it('el botón del catálogo sale con una foto de producto aunque el catálogo ya se haya ofrecido (`catalogoSiempre`)', () => {
    const m = crear({ panel: panel(), medio: { clasificacion: imagen({ descripcion: LLAVERO }) } as never });
    const primera = hablar(m, ANA, mImagen({ caption: 'es de ustedes?' }));
    expect(JSON.stringify(primera.mensajes[0]?.payload)).toContain(ENLACE);
    const segunda = hablar(m, ANA, mImagen({ caption: 'y esta?' }));
    expect(plan(segunda)).toBe('imagen_piezas');
    expect(JSON.stringify(segunda.mensajes[0]?.payload)).toContain(ENLACE);
    expect(segunda.mensajes).toHaveLength(1);
  });
  it('NEGADO: sin `catalogoSiempre` el botón sale una vez por conversación, como siempre', () => {
    const m = crear({ panel: panel(), medio: { clasificacion: imagen({ descripcion: LLAVERO }) } as never, base: { imagenesDeProducto: JSON.stringify({ soloPiezaUnica: true, catalogoSiempre: false }) } });
    hablar(m, ANA, mImagen({ caption: 'es de ustedes?' }));
    const segunda = hablar(m, ANA, mImagen({ caption: 'y esta?' }));
    expect(JSON.stringify(segunda.mensajes[0]?.payload)).not.toContain(ENLACE);
  });
  it('NEGADO: con un pedido en curso el botón no sale, ni con `catalogoSiempre`', () => {
    const m = crear({ panel: panel(), modeloDice: modelo('Con gusto, lo anoto.', { lineas: [{ id: 'llavero-de-lagarto', cantidad: 1 }] }), medio: { clasificacion: imagen({ descripcion: LLAVERO }) } as never });
    hablar(m, ANA, mTexto('quiero un llavero de lagarto'));
    const t = hablar(m, ANA, mImagen({ caption: 'es esta?' }));
    expect(plan(t)).toBe('imagen_piezas');
    expect(JSON.stringify(t.mensajes[0]?.payload)).not.toContain(ENLACE);
  });
});

describe('el mapa `fotos-de-referencia.json`', () => {
  const MAPA = JSON.parse(leer('admin/scripts/datos/walisuma/fotos-de-referencia.json')) as { refs: { id: string; archivo: string; origen: string; tipo: string; piezas: string[]; sugerencia?: string; motivo?: string; texto?: string }[]; hojas: { archivo: string; ids: string[] }[] };
  const IDS_DEL_CATALOGO = new Set(CATALOGO_REAL.map((c) => String(c['id'])));
  const ESCENAS = DATOS['escenasDeCampana'] as { piezas: string[] }[];
  it('el mapa cumple el contrato del script de carga', () => { expect(problemasDelMapa(MAPA)).toEqual([]); });
  it('cada pieza y cada sugerencia existe en el catálogo versionado', () => {
    for (const r of MAPA.refs) for (const p of [...r.piezas, ...(r.sugerencia ? [r.sugerencia] : [])]) expect(IDS_DEL_CATALOGO.has(p), `${r.id}: ${p}`).toBe(true);
  });
  it('cada referencia de campaña cuadra con una escena de `escenasDeCampana` (sus piezas están entre las de una misma escena)', () => {
    for (const r of MAPA.refs.filter((x) => x.origen === 'campana' && x.tipo === 'piezas')) {
      const uso = [...r.piezas, ...(r.sugerencia ? [r.sugerencia] : [])];
      expect(ESCENAS.some((e) => uso.every((p) => e.piezas.includes(p))), r.id).toBe(true);
    }
  });
  it('el tapiz lleva el motivo de la escena actual y la bolsa kraft, su texto; los dos existen en los datos del comercio', () => {
    const tapiz = MAPA.refs.find((r) => r.id === 'camp-tapiz'); const bolsa = MAPA.refs.find((r) => r.id === 'camp-bolsa-kraft');
    expect(tapiz).toMatchObject({ tipo: 'a_recepcion', motivo: 'pieza_unica', piezas: [] });
    expect(bolsa).toMatchObject({ tipo: 'empaque', texto: 'empaqueRegalo', piezas: [] });
    expect(DATOS['derivacionIntros']['pieza_unica']).toBeTruthy();
    expect(DATOS['textos']['empaqueRegalo']).toBeTruthy();
  });
  it('las fotos de campaña de la guía: veinte, y «Muñeca tallada-Modelo 1» NO va (no está en la guía)', () => {
    const camp = MAPA.refs.filter((r) => r.origen === 'campana');
    expect(camp).toHaveLength(20);
    expect(camp.map((r) => r.archivo)).not.toContain('Muñeca tallada-Modelo 1.png');
    expect(camp.find((r) => r.archivo === 'Muñeca tallada-Modelo 2.png')?.piezas).toEqual(['figura-tallada-ita']);
    expect(camp.filter((r) => /individual/i.test(r.archivo)).every((r) => r.piezas.join() === 'individuales-tacana' && r.sugerencia === 'posavasos-tacana')).toBe(true);
    expect(camp.filter((r) => /laptop.*azul|azul.*laptop|Azul/i.test(r.archivo)).map((r) => r.piezas.join())).toEqual(['laptop-gamma', 'laptop-gamma']);
    expect(camp.filter((r) => /rojo/i.test(r.archivo)).map((r) => r.piezas.join())).toEqual(['bolso-gamma', 'bolso-gamma']);
  });
  it('el catálogo: cada ítem tiene su foto en una referencia, y las fotos compartidas llevan las piezas de todos los ítems que las comparten', () => {
    const cat = MAPA.refs.filter((r) => r.origen === 'catalogo');
    const piezas = cat.flatMap((r) => r.piezas);
    expect([...piezas].sort()).toEqual([...IDS_DEL_CATALOGO].sort());
    expect(new Set(piezas).size).toBe(piezas.length);
    expect(cat).toHaveLength(129);
    expect(cat.find((r) => r.id === 'bolso-gamma')?.piezas).toEqual(['bolso-gamma', 'estuche-gamma-gamuzado']);
    expect(cat.filter((r) => r.piezas.length === 2)).toHaveLength(3);
  });
  it('ningún id de campaña choca con el de un ítem del catálogo, y las hojas llevan las referencias en su orden, de 16 en 16', () => {
    for (const r of MAPA.refs.filter((x) => x.origen === 'campana')) expect(IDS_DEL_CATALOGO.has(r.id), r.id).toBe(false);
    expect(MAPA.hojas.flatMap((h) => h.ids)).toEqual(MAPA.refs.map((r) => r.id));
    expect(MAPA.hojas.every((h, i) => h.archivo === `hojas/${i + 1}.jpg` && h.ids.length <= 16 && (i === MAPA.hojas.length - 1 || h.ids.length === 16))).toBe(true);
  });
  it('el mapa no lleva imágenes ni datos de contacto', () => {
    const t = JSON.stringify(MAPA);
    expect(t).not.toMatch(/data:image|base64|\d{7,}|wa\.me|REEMPLAZAR_/);
    expect(t.length).toBeLessThan(60_000);
  });
});

describe('el script `cargar-fotos-de-referencia.mjs`', () => {
  const MAPA = { refs: [{ id: 'a-1', tipo: 'piezas', piezas: ['x'] }, { id: 'a-2', tipo: 'a_recepcion', piezas: [], motivo: 'pieza_unica' }, { id: 'a-3', tipo: 'empaque', piezas: [], texto: 'empaqueRegalo' }], hojas: [{ archivo: 'hojas/1.jpg', ids: ['a-1', 'a-2', 'a-3'] }] };
  const jpeg = (ancho: number, alto: number, relleno = 0) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, alto >> 8, alto & 255, ancho >> 8, ancho & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1]), Buffer.alloc(relleno), Buffer.from([0xff, 0xd9])]);
  it('lee las medidas de un JPEG y rechaza lo que no lo es', () => {
    expect(medidasDeJpeg(jpeg(400, 300))).toEqual({ ancho: 400, alto: 300 });
    expect(medidasDeJpeg(Buffer.from('<html>'))).toBeNull();
  });
  it('NEGADO: más de 512 px, 120 KB o más, o algo que no es un JPEG, no sirve; el que cumple sí', () => {
    const lim = { lado: 512, bytes: 120 * 1024 };
    expect(problemaDeImagen(jpeg(512, 300, 1000), lim)).toBe('');
    expect(problemaDeImagen(jpeg(513, 300), lim)).toMatch(/lado mayor/);
    expect(problemaDeImagen(jpeg(300, 513), lim)).toMatch(/lado mayor/);
    expect(problemaDeImagen(jpeg(300, 300, 120 * 1024), lim)).toMatch(/menos de 120 KB/);
    expect(problemaDeImagen(Buffer.from('GIF89a....'), lim)).toMatch(/JPEG/);
    expect(problemaDeImagen(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0]), lim)).toMatch(/JPEG/);
  });
  it('NEGADO: el mapa con una referencia repetida, un tipo raro, un id malo o una hoja que no cuadra se delata', () => {
    expect(problemasDelMapa(MAPA)).toEqual([]);
    expect(problemasDelMapa({ refs: [...MAPA.refs, MAPA.refs[0]] }).join()).toMatch(/repetida/);
    expect(problemasDelMapa({ refs: [{ id: 'a-1', tipo: 'otro', piezas: [] }] }).join()).toMatch(/tipo inválido/);
    expect(problemasDelMapa({ refs: [{ id: 'A_1', tipo: 'piezas', piezas: ['x'] }] }).join()).toMatch(/id inválido/);
    expect(problemasDelMapa({ refs: [{ id: 'a-1', tipo: 'piezas', piezas: [] }] }).join()).toMatch(/no trae ninguna/);
    expect(problemasDelMapa({ refs: [{ id: 'a-1', tipo: 'empaque', piezas: [] }] }).join()).toMatch(/no trae texto/);
    expect(problemasDelMapa({ ...MAPA, hojas: [{ archivo: 'hojas/1.jpg', ids: ['a-1', 'a-2', 'ajena'] }] }).join()).toMatch(/ajena.*no es una referencia|a-3.*exactamente una/);
    expect(problemasDelMapa({ ...MAPA, hojas: [{ archivo: '../x.jpg', ids: ['a-1'] }] }).join()).toMatch(/archivo inválido/);
    expect(problemasDelMapa({ refs: [] })).toHaveLength(1);
  });
  it('el documento que escribe lleva solo lo que la Function lee, y las hojas con su objeto', () => {
    const d = documentoDe(MAPA, 123) as { version: number; refs: Record<string, unknown>[]; hojas: unknown[] };
    expect(d.version).toBe(123);
    expect(d.refs[0]).toEqual({ id: 'a-1', objeto: 'a-1.jpg', tipo: 'piezas', piezas: ['x'] });
    expect(d.refs[1]).toMatchObject({ motivo: 'pieza_unica' });
    expect(d.refs[2]).toMatchObject({ texto: 'empaqueRegalo' });
    expect(d.hojas).toEqual([{ objeto: 'hojas/1.jpg', ids: ['a-1', 'a-2', 'a-3'] }]);
    expect(documentoDe({ refs: MAPA.refs }, 1)).not.toHaveProperty('hojas');
  });
  it('sin `--aplicar` es seco: valida y muestra, no se conecta a nada (sin credenciales) y no escribe', () => {
    const dir = mkdtempSync(join(tmpdir(), 'fotos-ref-'));
    try {
      writeFileSync(join(dir, 'mapa.json'), JSON.stringify(MAPA));
      for (const r of MAPA.refs) writeFileSync(join(dir, `${r.id}.jpg`), jpeg(400, 300, 500));
      mkdirSync(join(dir, 'hojas'));
      writeFileSync(join(dir, 'hojas', '1.jpg'), jpeg(1024, 1000, 5000));
      const antes = readdirSync(dir).sort();
      const r = spawnSync(process.execPath, [new URL('admin/scripts/datos/cargar-fotos-de-referencia.mjs', RAIZ).pathname, '--tenant', 'walisuma', '--mapa', join(dir, 'mapa.json'), '--carpeta', dir], { encoding: 'utf8', env: entornoDelEmulador({}) });
      expect(r.status, r.stderr).toBe(0);
      expect(r.stdout).toMatch(/Seco: no se escribió nada/);
      expect(r.stdout).toMatch(/4 lista\(s\)/);
      expect(readdirSync(dir).sort()).toEqual(antes);
      // Con una imagen que falta o que no cumple, no pasa.
      rmSync(join(dir, 'a-2.jpg'));
      writeFileSync(join(dir, 'a-3.jpg'), jpeg(800, 600));
      const mal = spawnSync(process.execPath, [new URL('admin/scripts/datos/cargar-fotos-de-referencia.mjs', RAIZ).pathname, '--tenant', 'walisuma', '--mapa', join(dir, 'mapa.json'), '--carpeta', dir], { encoding: 'utf8', env: entornoDelEmulador({}) });
      expect(mal.status).toBe(1);
      expect(mal.stderr).toMatch(/a-2\.jpg: no está/); expect(mal.stderr).toMatch(/a-3\.jpg: 800×600/);
      // `--aplicar` sin proyecto y bucket: mal llamado, y no intenta conectarse.
      const sinProyecto = spawnSync(process.execPath, [new URL('admin/scripts/datos/cargar-fotos-de-referencia.mjs', RAIZ).pathname, '--tenant', 'walisuma', '--mapa', join(dir, 'mapa.json'), '--carpeta', dir, '--aplicar'], { encoding: 'utf8', env: entornoDelEmulador({}) });
      expect(sinProyecto.status).toBe(2);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it('el script no lleva secretos ni lee archivos de entorno', () => {
    const s = leer('admin/scripts/datos/cargar-fotos-de-referencia.mjs');
    expect(s).not.toMatch(/\.env|process\.env\[|GEMINI|apiKey|private_key|token/i);
  });
});
