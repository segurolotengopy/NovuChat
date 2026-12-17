/**
 * Intención de catálogo externa (`Flujos/src/modulos/productos/intencion-de-catalogo-externa.js`, prefijo `icx`, E4 pieza C-2): datos NEUTROS, sinónimos y frases de un «tenant» de prueba.
 * 1. EQUIVALENCIA con la opción apagada: `icxPideCatalogoConOpciones(n, op)` con `externa !== true` da LO MISMO que `icPideCatalogoConOpciones(n, op)` en todo el corpus de `intencion-de-catalogo-opciones.test.ts`.
 * 2. Con `externa: true` rige la regla del catálogo externo, con sus negados.
 * 3. `icxCrear`: los sinónimos son DATO del tenant (sin ellos «tele» no es nada); ningún texto ni nombre de comercio en el código.
 * La equivalencia con las `bm*` de Casa Bermejo está en `admin/pruebas/tenants/casa-bermejo/e4/c-equivalencia.test.ts`. Mensajes por conversación: 0.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';

type Fn = (...a: unknown[]) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
const FUENTES = ['Flujos/src/core/texto/frase.js', 'Flujos/src/core/sin-agente/mensajes.js', 'Flujos/src/core/texto/parrafos.js', 'Flujos/src/modulos/productos/lista-de-catalogo.js', 'Flujos/src/modulos/productos/intencion-de-catalogo.js', 'Flujos/src/modulos/productos/intencion-de-catalogo-opciones.js', 'Flujos/src/modulos/productos/palabra-tolerante.js', 'Flujos/src/modulos/productos/coincidencias.js', 'Flujos/src/modulos/productos/intencion-de-catalogo-externa.js'];
const K = cargarFuente<{ ctFrase: Fn; ctPlantilla: Fn; czCrear: Fn; icxCrear: Fn; icxPideCatalogoConOpciones: Fn; icPideCatalogoConOpciones: Fn; icPideListado: Fn }>(FUENTES, ['ctFrase', 'ctPlantilla', 'czCrear', 'icxCrear', 'icxPideCatalogoConOpciones', 'icPideCatalogoConOpciones', 'icPideListado']);
const norm = (t: unknown): string => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
const FRASES: Record<string, string> = {
  preguntaFijaTu: 'Que buscas?', preguntaFijaUsted: 'Que busca?', catalogoCategorias: 'Hay de {CATEGORIAS}. {PREGUNTA}', catalogoCategoriasMas: 'Hay de {CATEGORIAS} y otras. {PREGUNTA}', catalogoCategoriasUnion: '{PRIMERAS} e {ULTIMA}',
  coincidenciasTenemosUna: 'Hay {PIEZAS}.', coincidenciasPiezaUna: '{NOMBRE} a {MONTO}', coincidenciasTenemosVarias: 'Modelos:\n{LINEAS}\n\n{CIERRE}', coincidenciasVineta: '- {NOMBRE}: {MONTO}',
  coincidenciasMasTu: 'mas', coincidenciasMasUsted: 'mas', coincidenciasUnaTu: 'ok?', coincidenciasUnaUsted: 'ok?', coincidenciasVariasTu: 'cual?', coincidenciasVariasUsted: 'cual?', preguntaCualTu: 'cual?', preguntaCualUsted: 'cual?',
};
const frase = (clave: string, valores?: Record<string, unknown>): string => K.ctFrase(K.ctPlantilla(FRASES, clave), valores ?? {}) as string;
const monto = (c: number, m: string): string => `${m} ${c / 100}`;
const SINONIMOS: Record<string, string> = { mesita: 'muebles', foco: 'luces', focos: 'luces' };
const rolHumano = (n: unknown): boolean => /\b(?:persona|asesor|vendedor|humano)\b/.test(String(n || ''));
const cz = K.czCrear({ norm, frase, monto }) as Record<string, Fn>;
const crear = (sinonimos: () => unknown = () => SINONIMOS): Record<string, Fn> => K.icxCrear({ norm, frase, sinonimos, rolHumano, puntuar: cz['puntuar'], agotadoNombrado: cz['agotadoNombrado'] }) as Record<string, Fn>;
const icx = crear();
const P = (id: string, nombre: string, area: string, precioCentavos = 1000): Record<string, unknown> => ({ id, nombre, area, moneda: 'BOB', precioCentavos, disponible: true });
const CAT = [P('mesa-1', 'MESA ROBLE', 'Muebles'), P('silla-1', 'SILLA PINO', 'Muebles'), P('lampara-1', 'LAMPARA DE MESA', 'Luces'), P('alfombra-1', 'ALFOMBRA LANA', 'Textiles')];
const AGOTADOS = [P('plancha-1', 'PLANCHA DE VAPOR', 'Hogar')];
const I = (t: string, ficha: unknown = {}, v: unknown = CAT, agotados: unknown = AGOTADOS) => icx['intencion']!(t, v, ficha, agotados);

function corpusDeLaSuite(): string[] {
  const fuente = readFileSync(`${RAIZ_REPO}/admin/pruebas/modulos/productos/intencion-de-catalogo.test.ts`, 'utf8');
  const textos = new Set<string>();
  for (const m of fuente.matchAll(/'((?:[^'\\\n]|\\.){2,200})'|"((?:[^"\\\n]|\\.){2,200})"/g)) textos.add((m[1] ?? m[2] ?? '').replace(/\\(.)/g, '$1'));
  return [...textos];
}
const BORDES: unknown[] = ['', ' ', undefined, null, 0, 'x'.repeat(500), 'catalogo', 'fotos', 'quiero ver el catalogo', 'catalogo 2', 'no quiero el catalogo', 'ya vi el catalogo', 'que tienen', 'que venden', 'que ofrecen', 'que hay en la tienda', 'que productos tienen', 'ver fotos de todo'];

describe('icxPideCatalogoConOpciones con la opción externa APAGADA es icPideCatalogoConOpciones', () => {
  const corpus = [...corpusDeLaSuite(), ...BORDES];
  it('control: el corpus es grande y trae las dos respuestas', () => {
    expect(corpus.length).toBeGreaterThan(300);
    const r = corpus.map((t) => K.icPideCatalogoConOpciones(t, undefined));
    expect(r.filter(Boolean).length).toBeGreaterThan(20);
    expect(r.filter((x) => !x).length).toBeGreaterThan(100);
  });
  for (const [como, op] of [['sin opciones', undefined], ['{}', {}], ['externa false', { externa: false }], ['nulo', null], ['externa «true» como texto', { externa: 'true' }], ['estrecha', { estrecha: true }], ['estrecha y externa false', { estrecha: true, externa: false }]] as const) {
    it(`${como}: la misma respuesta que la pieza base en cada caso del corpus`, () => {
      const distintos = corpus.filter((t) => K.icxPideCatalogoConOpciones(t, op) !== K.icPideCatalogoConOpciones(t, op));
      expect(distintos).toEqual([]);
    });
  }
});

describe('icxPideCatalogoConOpciones con externa: true (regla del catálogo externo, sobre texto normalizado)', () => {
  const E = { externa: true };
  it('pide el catálogo con «catálogo» o con «qué venden / ofrecen / manejan / tienen»', () => {
    for (const t of ['catalogo', 'ver el catalogo', 'que venden', 'que ofrecen', 'que manejan', 'que tienen', 'que productos tienen', 'que hay en la tienda', 'hola que tienen']) expect(K.icxPideCatalogoConOpciones(t, E), t).toBe(true);
  });
  it('NEGADO: una pieza, un saludo, lo que no está normalizado o vacío no es pedir el catálogo', () => {
    for (const t of ['quiero una mesa', 'hola', 'que color tiene', 'catalogar', '', '   ']) expect(K.icxPideCatalogoConOpciones(t, E), t).toBe(false);
    expect(K.icxPideCatalogoConOpciones(undefined, E)).toBe(false);
    expect(K.icxPideCatalogoConOpciones(null, E)).toBe(false);
    expect(K.icxPideCatalogoConOpciones('Qué venden', E)).toBe(false);   // la pieza NO normaliza: el que llama lo hace
  });
  it('CONTRAPRUEBA: la regla externa difiere de la base en casos concretos', () => {
    expect(K.icPideListado('que venden')).toBe(true);
    expect(K.icxPideCatalogoConOpciones('no quiero el catalogo', E)).toBe(true);   // la regla externa es el «es avance y nunca deriva» de siempre: no pondera la negación
    expect(K.icxPideCatalogoConOpciones('no quiero el catalogo', {})).toBe(K.icPideListado('no quiero el catalogo'));
  });
});

describe('icxCrear: dependencias, sinónimos como dato y errores en voz alta', () => {
  const dep = { norm, frase, sinonimos: () => SINONIMOS, rolHumano, puntuar: cz['puntuar'], agotadoNombrado: cz['agotadoNombrado'] };
  it('NEGADO: falta de cualquier dependencia lanza', () => {
    for (const k of Object.keys(dep)) expect(() => K.icxCrear({ ...dep, [k]: undefined }), k).toThrow(/icxCrear/);
    expect(() => K.icxCrear(null)).toThrow(/icxCrear/);
  });
  it('NEGADO: sinónimos mal formados fallan en voz alta al usarse', () => {
    for (const malo of [null, [], 'x', 5, { tele: 3 }, { tele: '' }]) expect(() => crear(() => malo)['intencion']!('tienen mesas', CAT, {}, []), String(JSON.stringify(malo))).toThrow(/sinonimos|sinónimo/);
    expect(() => crear(() => null)['faltanDe']!('mesa', CAT)).toThrow(/sinonimos/);
  });
  it('los sinónimos son del tenant: con ellos «foco» pide las Luces; sin ellos no figura', () => {
    expect(I('tienen focos')).toEqual({ vista: 'categoria', cats: ['luces'], faltan: [], continuar: false, resto: '' });
    expect(crear(() => ({}))['intencion']!('tienen focos', CAT, {}, [])).toEqual({ vista: 'sin_pieza', cats: [], faltan: ['focos'], agotado: '', continuar: false, resto: '' });
  });
  it('el código no nombra a ningún comercio, ni llama a una `bm*`, ni usa `require`, ni trae un sinónimo de un comercio', () => {
    const f = readFileSync(`${RAIZ_REPO}/Flujos/src/modulos/productos/intencion-de-catalogo-externa.js`, 'utf8');
    expect(f).not.toMatch(/\bbm[A-Z]|\brequire\s*\(|Bermejo|Walisuma|Q'Taco|fetch\(|Date\.now|new Date|refrigerador|televisor|lavarropas/);
  });
});

describe('intencion: qué pide el cliente del catálogo', () => {
  it('enlace, categorías y una categoría', () => {
    expect(I('el link')).toMatchObject({ vista: 'enlace' });
    expect(I('qué tienen')).toMatchObject({ vista: 'categorias' });
    expect(I('catálogo')).toMatchObject({ vista: 'enlace' });
    expect(I('tienen muebles')).toEqual({ vista: 'categoria', cats: ['muebles'], faltan: [], continuar: false, resto: '' });
    expect(I('mesita')).toMatchObject({ vista: 'categoria', cats: ['muebles'] });
  });
  it('lo que no figura se cita como lo escribió el cliente, con sus tildes; lo agotado se dice con su nombre', () => {
    expect(I('tienen cámaras')).toMatchObject({ vista: 'sin_pieza', faltan: ['cámaras'], agotado: '' });
    expect(I('tienen plancha')).toMatchObject({ vista: 'sin_pieza', faltan: [], agotado: 'PLANCHA DE VAPOR' });
  });
  it('NEGADO: un servicio no es una pieza que no tenemos; un pago, una queja, una persona o un número de más no es consulta de catálogo', () => {
    for (const t of ['tienen delivery', 'tienen factura', 'ya vi la lista', 'mi comprobante', 'el televisor está roto', 'quiero hablar con un asesor', 'tienen un vendedor', '', 'x'.repeat(200)]) expect(I(t), t).toBeNull();
    expect(I('tienen 3 mesas')).toBeNull();
  });
  it('NEGADO: «Buenos Aires» no es un aire, y «pantallas para la compu» no es un televisor', () => {
    const v = [P('aire-1', 'AIRE SPLIT', 'Aires acondicionados'), P('tv-1', 'TELEVISOR', 'Televisores')];
    expect(I('tienen envios a Buenos Aires', {}, v)).toBeNull();
    const sin = crear(() => ({ pantallas: 'televisor' }));
    expect(sin['intencion']!('tienen pantallas para la compu', v, {}, [])).not.toMatchObject({ vista: 'categoria', cats: ['televisores'] });
    expect(sin['intencion']!('tienen pantallas', v, {}, [])).toMatchObject({ vista: 'categoria', cats: ['televisores'] });
  });
  it('NEGADO: con un dato de entrega pendiente, un nombre con una palabra de catálogo es el DATO, no la consulta', () => {
    const f = { pide: ['nombre'] };
    expect(I('María Carta', f)).toBeNull();
    expect(I('me llamo María Carta', f)).toBeNull();
    expect(I('Catálogo', f)).toMatchObject({ vista: 'enlace' });
    expect(I('Productos', f)).toMatchObject({ vista: 'categorias' });
    expect(I('ver el catálogo', f)).toMatchObject({ vista: 'enlace' });
    expect(I('Juan', f)).toBeNull();
  });
  it('seguir la última lista: «y los demás» con la categoría vigente', () => {
    expect(I('y los demás', { lista: { cat: 'muebles' } })).toEqual({ vista: 'categoria', cats: ['muebles'], faltan: [], continuar: true, resto: '' });
    expect(I('y los demás', { lista: { cat: 'inexistente' } })).toBeNull();
    expect(I('y los demás', {})).toBeNull();
  });
  it('un pedido CON una cláusula de lista: el pedido sigue al modelo y la lista se adjunta; NEGADO: «quiero todo» es un pedido', () => {
    expect(I('quiero la mesa y mándenme la lista de luces')).toMatchObject({ vista: 'categoria', cats: ['luces'], resto: 'quiero la mesa' });
    expect(I('quiero una mesa')).toBeNull();
    expect(I('quiero todo')).toBeNull();
  });
  it('varios tramos con categorías distintas son una consulta por tramo, y el tramo sin categoría se dice', () => {
    expect(I('muebles, luces')).toMatchObject({ vista: 'categoria', cats: ['muebles', 'luces'] });
    expect(I('tienen muebles y bicis')).toMatchObject({ vista: 'categoria', cats: ['muebles'], faltan: ['bicis'] });
  });
});

describe('faltanDe, textoCategorias, preguntaFija y pideCatalogo', () => {
  it('faltanDe cita lo que no figura; NEGADO: una categoría, una pieza, un servicio, una persona o 5 palabras no lo son', () => {
    expect(icx['faltanDe']!('tienen cámaras', CAT)).toEqual(['cámaras']);
    for (const t of ['muebles', 'mesa roble', 'delivery', 'el vendedor', 'uno dos tres cuatro cinco', '']) expect(icx['faltanDe']!(t, CAT), t).toEqual([]);
    expect(icx['faltanDe']!('luces', CAT.map((x) => ({ id: x['id'], cat: x['area'] })))).toEqual([]);
  });
  it('textoCategorias: lista corta con unión, una sola, con remisión (más de seis) y sin áreas', () => {
    expect(icx['textoCategorias']!({ vendibles: CAT })).toBe('Hay de Muebles, Luces e Textiles. Que buscas?');
    expect(icx['textoCategorias']!({ vendibles: CAT.slice(0, 1), base: { tratamiento: 'usted' } })).toBe('Hay de Muebles. Que busca?');
    const ocho = Array.from({ length: 8 }, (_, i) => P('p' + i, 'ARTICULO ' + i, 'Cat' + i));
    expect(icx['textoCategorias']!({ vendibles: ocho })).toBe('Hay de Cat0, Cat1, Cat2, Cat3, Cat4, Cat5 y otras. Que buscas?');
    expect(icx['textoCategorias']!({ vendibles: [P('z', 'X', '')] })).toBe('Que buscas?');
    expect(icx['textoCategorias']!(null)).toBe('Que buscas?');
  });
  it('preguntaFija de usted solo con el tratamiento «usted»', () => {
    expect(icx['preguntaFija']!({ base: { tratamiento: 'usted' } })).toBe('Que busca?');
    for (const c of [{ base: {} }, {}, null]) expect(icx['preguntaFija']!(c)).toBe('Que buscas?');
  });
  it('pideCatalogo normaliza y aplica la regla externa', () => {
    expect(icx['pideCatalogo']!('¿Qué venden?')).toBe(true);
    expect(icx['pideCatalogo']!('Catálogo')).toBe(true);
    expect(icx['pideCatalogo']!('quiero una mesa')).toBe(false);
  });
});
