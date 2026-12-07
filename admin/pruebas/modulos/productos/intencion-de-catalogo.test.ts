/**
 * Intención de catálogo (`Flujos/src/modulos/productos/intencion-de-catalogo.js`, prefijo `ic`): pieza común y pura.
 * Pruebas NEGADAS: nunca más de 10 filas, ids válidos, un toque obsoleto no inventa un producto, respaldo con viñetas.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';

type Fila = { id: string; title: string; description: string };
type Msg = { tipo: string; payload: { interactive: { type: string; action: { sections: { rows: Fila[] }[] } } }; texto: string; respaldo: string; filas: Fila[]; hayMas: boolean; pag: number } | null;
type Ic = {
  icPideListado: (t: unknown) => boolean;
  icIntencion: (t: unknown, v: unknown[]) => { tipo: string; catIds: string[]; faltan: string[]; pedido: boolean };
  icMensajeLista: (v: unknown[], m: (c: number) => string, o?: { catId?: string; pag?: number; enlace?: string; faltan?: string[] }) => Msg;
  icTextoNoFigura: (f: unknown) => string;
  icAvisoNoFigura: (f: unknown) => string;
  icResolverToque: (id: unknown, v: unknown[], m: (c: number) => string) => { tipo: string; id?: string; mensaje?: NonNullable<Msg> };
};
const ic = cargarFuente<Ic>([
  'Flujos/src/core/sin-agente/mensajes.js', 'Flujos/src/core/texto/parrafos.js',
  'Flujos/src/modulos/productos/lista-de-catalogo.js', 'Flujos/src/modulos/productos/intencion-de-catalogo.js',
], ['icPideListado', 'icIntencion', 'icMensajeLista', 'icResolverToque', 'icTextoNoFigura', 'icAvisoNoFigura']);
const monto = (c: number) => 'Bs ' + c / 100;
const PATRON = /^[a-z0-9:_-]{1,200}$/;
const AREAS = ['Televisores · LED', 'Audio', 'Cocina', 'Hogar', 'Jardín', 'Deportes', 'Juguetes', 'Libros', 'Ropa', 'Zapatos', 'Mascotas', 'Oficina'];
const catalogo = (n: number, areas = AREAS) => Array.from({ length: n }, (_, i) => ({ id: `P${i}`, nombre: `Producto ${i}`, area: areas[i % areas.length], precioCentavos: (10 + i) * 100, moneda: 'BOB' }));

describe('icPideListado', () => {
  it('pide el listado', () => {
    for (const t of ['¿Qué tienen?', 'Qué venden', 'catálogo', 'lista', 'productos', 'todo', 'Quiero ver todos los productos que manejan', 'me muestras el catálogo por favor?']) expect(ic.icPideListado(t), t).toBe(true);
  });
  it('NIEGA: con cifras, negación, pago o sin objeto no es un pedido de listado', () => {
    for (const t of ['quiero 2 productos', 'no quiero el catálogo', 'ya pagué, te mando el comprobante de los productos', 'hola', '', 'cuánto cuesta el televisor de 50', 'Quiero comprar una cocina para mi casa en La Paz ahora']) expect(ic.icPideListado(t), t).toBe(false);
    expect(ic.icPideListado(undefined)).toBe(false);
    expect(ic.icPideListado('x'.repeat(500))).toBe(false);
  });
});

describe('icMensajeLista', () => {
  it('NIEGA: con 12 categorías nunca pasa de 10 filas, y todos los ids cumplen el patrón', () => {
    const m = ic.icMensajeLista(catalogo(60), monto)!;
    expect(m.filas.length).toBeLessThanOrEqual(10);
    expect(m.payload.interactive.action.sections[0]!.rows.length).toBeLessThanOrEqual(10);
    for (const f of m.filas) expect(f.id).toMatch(PATRON);
    expect(m.hayMas).toBe(true);
  });
  it('NIEGA: una categoría de 40 productos pagina, sin más de 10 filas por página', () => {
    const v = catalogo(40, ['Cocina']);
    for (let p = 0; p < 5; p++) {
      const m = ic.icMensajeLista(v, monto, { pag: p })!;
      expect(m.filas.length).toBeLessThanOrEqual(10);
      for (const f of m.filas) expect(f.id).toMatch(PATRON);
    }
  });
  it('una sola categoría lista productos con su precio del catálogo; el respaldo lleva viñetas «• Nombre — precio»', () => {
    const m = ic.icMensajeLista(catalogo(3, ['Cocina']), monto)!;
    expect(m.filas.map((f) => f.id)).toEqual(['pro:p0', 'pro:p1', 'pro:p2']);
    expect(m.respaldo).toContain('• Producto 0 — Bs 10');
    expect(m.payload.interactive.type).toBe('list');
  });
  it('2.2 NIEGA: si el texto no cabe, no recorta en silencio: dice cuántos productos faltan', () => {
    const v = Array.from({ length: 200 }, (_, i) => ({ id: `p${i}`, nombre: 'Producto de nombre bastante largo número ' + i, area: 'Única', precioCentavos: 100000 + i }));
    const m = ic.icMensajeLista(v, monto, { catId: 'cat:unica' })!;
    expect(m.respaldo).toMatch(/Hay \d+ productos más\./);
    expect(m.respaldo.length).toBeLessThanOrEqual(4000);
    const completo = ic.icMensajeLista(catalogo(3, ['Cocina']), monto)!;
    expect(completo.respaldo).not.toMatch(/productos? más/);
  });
  it('C2: con enlace https al catálogo el respaldo remite («Míralos en el catálogo»); sin enlace o con uno inválido sigue pidiendo que escriba', () => {
    const v = Array.from({ length: 200 }, (_, i) => ({ id: `p${i}`, nombre: 'Producto de nombre bastante largo número ' + i, area: 'Única', precioCentavos: 100000 + i }));
    const con = ic.icMensajeLista(v, monto, { catId: 'cat:unica', enlace: 'https://catalogo.ejemplo.test/c/x' })!;
    expect(con.respaldo).toMatch(/Hay \d+ productos más\. Míralos en el catálogo\./);
    expect(con.respaldo).not.toMatch(/Dime cuál buscas/);
    for (const e of [undefined, 'http://a.test/x', 'javascript:alert(1)', '']) expect(ic.icMensajeLista(v, monto, { catId: 'cat:unica', enlace: e })!.respaldo, String(e)).toMatch(/Dime cuál buscas/);
  });
  it('NIEGA: un toque obsoleto (categoría que ya no existe) o sin vendibles no inventa nada', () => {
    expect(ic.icMensajeLista(catalogo(5), monto, { catId: 'cat:fantasma' })).toBeNull();
    expect(ic.icMensajeLista([], monto)).toBeNull();
    expect(ic.icMensajeLista([{ id: 'a', nombre: 'Sin precio', area: 'X' }, { id: 'b', nombre: 'Agotado', area: 'X', precioCentavos: 100, disponible: false }], monto)).toBeNull();
    expect(ic.icMensajeLista(catalogo(5), monto, { catId: 'x'.repeat(300) })).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------------------------------------
// I4 (revisión del PR #1147): las frases de la batería de ataque de Bermejo (27/11/2026) que fallaban por la INTENCIÓN, y las de cierre
// que NO deben dispararla. Catálogo de electrodomésticos solo de prueba (sin datos de ningún comercio).
// ---------------------------------------------------------------------------------------------------------------------------
const ELECTRO: Array<[string, number]> = [['Televisores', 23], ['Aires acondicionados', 12], ['Heladeras', 6], ['Freezers', 4], ['Lavadoras', 8], ['Microondas', 5], ['Parlantes', 9]];
const electro = ELECTRO.flatMap(([area, n]) => Array.from({ length: n }, (_, i) => ({ id: `${area.slice(0, 3)}${i}`, nombre: `${area} modelo ${i}`, area, precioCentavos: 10000 + i, moneda: 'BOB' })));
const por = (t: string, v: unknown[] = electro) => ic.icIntencion(t, v);

describe('paginación: categoría de más de 10 productos = lista de 9 + «Ver más», el toque lo resuelve el CÓDIGO', () => {
  const ids = (m: NonNullable<Msg>) => m.filas.map((f) => f.id);
  it('23 televisores: tres páginas (9 + Ver más, 9 + Ver más, 5); ninguna pasa de 10 filas; los 23 salen una sola vez; cada «Ver más» se resuelve por código', () => {
    let t = ic.icResolverToque('cat:televisores', electro, monto);
    const vistos: string[] = [];
    let paginas = 0;
    while (t.tipo === 'lista') {
      paginas++;
      const m = t.mensaje!;
      expect(m.filas.length).toBeLessThanOrEqual(10);
      expect(m.payload.interactive.type).toBe('list');
      vistos.push(...ids(m).filter((i) => i.startsWith('pro:')));
      const mas = ids(m).find((i) => i.startsWith('mas:'));
      if (!mas) break;
      expect(m.filas).toHaveLength(10);
      expect(m.filas.filter((f) => f.id.startsWith('pro:'))).toHaveLength(9);
      t = ic.icResolverToque(mas, electro, monto);
    }
    expect(paginas).toBe(3);
    expect(vistos).toHaveLength(23);
    expect(new Set(vistos).size).toBe(23);
  });
  it('una categoría de 12 aires: primera página con 9 + «Ver más»; la segunda, los 3 que faltan sin «Ver más»', () => {
    const a = ic.icResolverToque('cat:aires-acondicionados', electro, monto).mensaje!;
    expect(a.filas).toHaveLength(10);
    expect(a.hayMas).toBe(true);
    const b = ic.icResolverToque(ids(a)[9]!, electro, monto).mensaje!;
    expect(b.filas).toHaveLength(3);
    expect(b.hayMas).toBe(false);
  });
  it('NIEGA: un toque viejo (categoría o producto que ya no está, página fuera de rango, id inventado o malformado) da una respuesta clara y las categorías vigentes; nunca un producto inventado', () => {
    const sin = electro.filter((p) => p.area !== 'Freezers');
    for (const id of ['cat:freezers', 'pro:fre0', 'mas:televisores:99', 'mas:fantasma:1', 'cat:xyz', 'MAS:X', '', null, 42, 'x'.repeat(300)]) {
      const t = ic.icResolverToque(id, sin, monto);
      expect(t.tipo, String(id)).toBe('obsoleto');
      expect(t.mensaje!.texto).toMatch(/ya no está vigente/);
      expect(t.mensaje!.payload.interactive.type).toBe('list');
      expect(t.mensaje!.filas.every((f) => !f.id.startsWith('pro:'))).toBe(true);
    }
    const vacio = ic.icResolverToque('cat:televisores', [], monto);
    expect(vacio.tipo).toBe('obsoleto');
    expect(vacio.mensaje!.texto).toMatch(/ya no está vigente/);
  });
  it('un toque de producto devuelve su id real (lo agrega el llamador); nunca pasa por el modelo', () => {
    expect(ic.icResolverToque('pro:tel5', electro, monto)).toEqual({ tipo: 'producto', id: 'Tel5' });
  });
  it('un id inventado que cumple el patrón no abre nada: «cat:aires-acondicionados» sí, «cat:aires» no', () => {
    expect(ic.icResolverToque('cat:aires', electro, monto).tipo).toBe('obsoleto');
  });
});

describe('icPideListado: la carta y las variantes de la batería', () => {
  it('reconoce «carta», «q tienen», «qué cosas venden», «catalogo», «mándenme la lista», «precios de todo», «ver el catálogo antes de pagar» y «el link del catálogo»', () => {
    for (const t of ['carta', '¿Qué es lo que tienen? la carta', 'q tienen', '¿Qué cosas venden?', 'que productos tienen', 'catalogo', 'mándenme la lista', 'precios de todo',
      'quiero ver el catálogo antes de pagar', 'me pasas el link del catálogo?', '¿Qué productos tienen? Quiero ver el catálogo completo con precios', 'lista', 'todo', 'todos']) expect(ic.icPideListado(t), t).toBe(true);
  });
  it('NIEGA: «eso es todo», «todo bien», «estoy lista», «gracias a todos» y las demás frases de cierre NO piden el listado', () => {
    for (const t of ['eso es todo', 'Eso es todo, gracias', 'todo bien', 'todo ok', 'ya está todo listo', 'estoy lista', 'ya estoy lista', 'ya estamos listos', 'gracias a todos', 'buenas tardes a todos',
      'lista para pagar', 'listo', 'nada más, eso es todo']) expect(ic.icPideListado(t), t).toBe(false);
  });
  it('NIEGA: un mensaje que además pide una pieza no se toma por un pedido de listado (el pedido no se pierde)', () => {
    expect(ic.icPideListado('quiero la heladera más barata y mándenme la lista de aires')).toBe(false);
    expect(ic.icPideListado('dame el televisor y el catálogo')).toBe(false);
  });
  it('NIEGA: pagar o el comprobante sigue anulando el pedido de listado (solo «antes de pagar» no es un pago)', () => {
    expect(ic.icPideListado('ya pagué, mando el comprobante del catálogo')).toBe(false);
    expect(ic.icPideListado('quiero pagar el catálogo')).toBe(false);
  });
});

describe('icIntencion: la categoría nombrada gana al listado genérico', () => {
  const cat = (t: string) => por(t);
  it('L2/A3/A4/A5: televisores, «tele», singular y mayúsculas llevan a la categoría', () => {
    for (const t of ['¿Qué televisores tienen y a qué precio?', 'tienen tele?', 'televisor', 'TELEVISORES PRECIOS', 'telebisores']) expect(cat(t), t).toMatchObject({ tipo: 'categoria', catIds: ['cat:televisores'] });
  });
  it('A12/A13/A7/L4: heladera, heladeras, refri, parlantes baratos y aire acondicionado', () => {
    for (const t of ['heladera', 'heladeras', 'refri']) expect(cat(t), t).toMatchObject({ tipo: 'categoria', catIds: ['cat:heladeras'] });
    expect(cat('parlantes bluetooth baratos')).toMatchObject({ tipo: 'categoria', catIds: ['cat:parlantes'] });
    expect(cat('aire acondisionado')).toMatchObject({ tipo: 'categoria', catIds: ['cat:aires-acondicionados'] });
    expect(cat('¿Y qué aires acondicionados tienen? Todos, con precio')).toMatchObject({ tipo: 'categoria', catIds: ['cat:aires-acondicionados'] });
  });
  it('L3: «otros televisores… quiero ver todos» es la categoría, no el listado genérico', () => {
    expect(cat('¿Qué otros televisores tienen? Quiero ver todos')).toMatchObject({ tipo: 'categoria', catIds: ['cat:televisores'] });
  });
  it('L5/2.4: varias categorías pedidas a la vez salen TODAS, en el orden del catálogo', () => {
    expect(cat('¿Qué heladeras, freezers, lavadoras, microondas y parlantes tienen? Todos con precio').catIds)
      .toEqual(['cat:heladeras', 'cat:freezers', 'cat:lavadoras', 'cat:microondas', 'cat:parlantes']);
  });
  it('«TV y video» del catálogo: «tele» y «tv» llegan a esa categoría (el sinónimo, no una lista de comercios)', () => {
    const v = [{ id: 'a', nombre: 'LED 50', area: 'TV y video', precioCentavos: 100, moneda: 'BOB' }, { id: 'b', nombre: 'Mate', area: 'Hogar', precioCentavos: 100, moneda: 'BOB' }];
    expect(por('tienen tele?', v).catIds).toEqual(['cat:tv-y-video']);
    expect(por('tv', v).catIds).toEqual(['cat:tv-y-video']);
  });
  it('L1/A1/A2/A8/A9/A10/A11: sin categoría, el listado genérico', () => {
    for (const t of ['¿Qué productos tienen? Quiero ver el catálogo completo con precios', 'que productos tienen', 'q tienen', 'mándenme la lista', 'precios de todo', 'catalogo', 'carta', 'me pasas el link del catálogo?']) expect(cat(t), t).toMatchObject({ tipo: 'listado', catIds: [] });
  });
  it('A14/A15: una categoría que no existe NO es una negación del catálogo: es «sin_categoria» con lo que faltó', () => {
    expect(cat('¿tienen bicicletas?')).toMatchObject({ tipo: 'sin_categoria', faltan: ['bicicletas'] });
    expect(cat('venden celulares?')).toMatchObject({ tipo: 'sin_categoria', faltan: ['celulares'] });
  });
  it('B-1 NIEGA: un servicio o condición (delivery, garantía, envío, stock, factura, tarjeta, horario, ubicación, local, sucursal) NO es una categoría y nunca se niega', () => {
    for (const t of ['¿tienen delivery?', '¿tienen garantía?', '¿tienen envío a Cochabamba?', '¿tienen stock?', 'hacen envíos?', 'tienen factura?', 'aceptan tarjeta?', 'tienen horario de atención?', 'tienen ubicación?', 'tienen local?', 'tienen sucursal en Sucre?', 'tienen entrega a domicilio?', 'tienen stock de bicicletas?']) {
      expect(cat(t), t).toMatchObject({ tipo: 'ninguna', faltan: [] });
    }
  });
  it('B-1: «fotos» y «fotografías» van al listado, no a una negación', () => {
    for (const t of ['¿tienen fotos?', 'tienen fotografías?', 'me mandan fotos?']) expect(cat(t), t).toMatchObject({ tipo: 'listado', faltan: [] });
    expect(cat('fotos de las heladeras')).toMatchObject({ tipo: 'categoria', catIds: ['cat:heladeras'] });
  });
  it('B-1: lo que parece un producto sigue siendo «sin_categoria» y una categoría real con servicio sigue ganando', () => {
    expect(cat('¿tienen mochilas?')).toMatchObject({ tipo: 'sin_categoria', faltan: ['mochilas'] });
    expect(cat('¿tienen televisores con garantía?')).toMatchObject({ tipo: 'categoria', catIds: ['cat:televisores'], faltan: [] });
  });
  it('A16: «bicis y teles» da la categoría que existe y lo que falta', () => {
    expect(cat('bicis y teles')).toMatchObject({ tipo: 'categoria', catIds: ['cat:televisores'], faltan: ['bicis'] });
  });
  it('A25: el pedido de una pieza no se pierde: se marca `pedido` y la lista de aires sigue pedida', () => {
    expect(cat('quiero la heladera más barata y mándenme la lista de aires')).toMatchObject({ tipo: 'categoria', pedido: true, catIds: ['cat:aires-acondicionados', 'cat:heladeras'] });
  });
  it('NIEGA: las frases de cierre, la negación, el pago y las cifras no nombran ninguna categoría', () => {
    for (const t of ['eso es todo', 'todo bien', 'estoy lista', 'gracias a todos', 'no quiero televisores', 'ya pagué el televisor', 'quiero 2 televisores', 'hola', '', 'listo']) expect(cat(t), t).toMatchObject({ tipo: 'ninguna', catIds: [] });
  });
  it('NIEGA: una palabra suelta que no es un producto ni una pregunta de «hay» no se vuelve «sin_categoria»', () => {
    expect(cat('rápido por favor')).toMatchObject({ tipo: 'ninguna' });
    expect(cat('heladeras y por favor rápido')).toMatchObject({ tipo: 'categoria', faltan: [] });
  });
  it('NIEGA: sin catálogo no hay categoría que nombrar; texto vacío o enorme no rompe', () => {
    expect(por('tienen tele?', [])).toMatchObject({ tipo: 'sin_categoria' });
    expect(por('x'.repeat(500))).toMatchObject({ tipo: 'ninguna' });
    expect(ic.icIntencion(undefined, electro)).toMatchObject({ tipo: 'ninguna' });
  });
});

// Mutaciones de #1147 (28/11/2026): un término por cada IC_SERVICIO, «imágenes», sinónimos, pantallas de X, enlaces, groserías por palabra y tildes.
describe('mutaciones de #1147: intención', () => {
  const EOSO = 'Esto es lo que ofrecemos: estas son las categorías que tenemos.';
  // Cada término de `IC_SERVICIO`: sin él, «¿tienen X?» sería `sin_categoria`; con él, nunca se niega.
  const SERVICIOS = ['envio', 'envios', 'envia', 'enviar', 'delivery', 'deliveri', 'entrega', 'entregas', 'despacho', 'despachos', 'domicilio', 'garantia', 'garantias', 'stock',
    'existencia', 'existencias', 'disponibilidad', 'facturacion', 'factura', 'facturas', 'tarjeta', 'tarjetas', 'credito', 'cuota', 'cuotas', 'horario', 'horarios', 'ubicacion',
    'ubicaciones', 'ubicado', 'direccion', 'local', 'locales', 'sucursal', 'sucursales', 'tienda fisica', 'abren', 'abierto', 'atienden', 'devolucion', 'devoluciones', 'retiro'];
  it('NIEGA: ningún término de servicio o condición de venta se niega («¿tienen X?» nunca es sin_categoria)', () => {
    for (const s of SERVICIOS) expect(por(`¿tienen ${s}?`), s).toMatchObject({ tipo: 'ninguna', faltan: [] });
    for (const t of ['¿tienen facturación?', '¿emiten facturas?', '¿tienen tarjeta?', '¿tienen devoluciones?', '¿tienen crédito?', '¿tienen cuotas?', '¿tienen retiro en tienda?', '¿tienen dirección?']) {
      expect(por(t), t).toMatchObject({ tipo: 'ninguna', faltan: [] });
    }
  });
  it('NIEGA: «imágenes» pide el catálogo (listado), igual que «fotos»', () => {
    for (const t of ['¿tienen imágenes?', 'tienen imagenes?', 'me mandan imágenes?']) expect(por(t), t).toMatchObject({ tipo: 'listado', faltan: [] });
  });
  it('NIEGA: refrigeradora(s) llegan a heladeras; notebook(s) y ordenador(es) a computadoras', () => {
    const v = [{ id: 'h', nombre: 'Heladera A', area: 'Heladeras', precioCentavos: 100, moneda: 'BOB' }, { id: 'c', nombre: 'Compu A', area: 'Computadoras', precioCentavos: 100, moneda: 'BOB' }];
    for (const t of ['¿tienen refrigeradora?', '¿tienen refrigeradoras?']) expect(por(t, v), t).toMatchObject({ tipo: 'categoria', catIds: ['cat:heladeras'], faltan: [] });
    for (const t of ['¿tienen notebook?', '¿tienen notebooks?', '¿tienen ordenador?', '¿tienen ordenadores?']) expect(por(t, v), t).toMatchObject({ tipo: 'categoria', catIds: ['cat:computadoras'], faltan: [] });
  });
  it('M-B NIEGA: «pantallas de monitor» y «de pc» (con sus artículos) tampoco llevan a televisores ni se niegan', () => {
    for (const t of ['¿tienen pantallas de monitor?', '¿tienen pantallas de pc?', 'pantalla para pc', 'pantallas del monitor', 'pantallas de la pc', 'pantallas de un monitor']) {
      const r = por(t);
      expect(r.catIds, t).toEqual([]);
      expect(r.tipo, t).toBe('ninguna');
    }
  });
  it('I-1 NIEGA: un enlace sin «http» («www.x.bo») no se cita, aunque tenga pocas palabras', () => {
    for (const x of ['www.x.bo', 'https://x.bo', 'http://x.bo']) {
      const t = ic.icTextoNoFigura([x]);
      expect(t, x).toBe(EOSO);
      expect(t, x).not.toMatch(/www|https?|\.bo/);
    }
  });
  it('M-C NIEGA: una grosería DENTRO de una frase («la mierda») o de una lista de groserías no se cita; sale «Eso no figura…»', () => {
    for (const x of ['la mierda', 'carajo', 'pendejo', 'pendejos', 'huevón', 'cojudo', 'imbécil', 'cabrón', 'la puta madre', 'joder', 'vaya basura']) {
      const t = ic.icTextoNoFigura([x]);
      expect(t, x).toBe(EOSO);
      expect(t, x).not.toContain(x);
    }
    expect(ic.icTextoNoFigura(['carajo', 'bicis'])).toBe('Sobre "bicis", esto es lo que ofrecemos: estas son las categorías que tenemos.');
  });
  it('M-A NIEGA: si el cliente escribió la palabra con y sin tilde, se cita la forma con tilde («técnico o tecnico»)', () => {
    for (const t of ['¿tienen técnico o tecnico?', '¿tienen tecnico o técnico?']) {
      const r = por(t);
      expect(r.tipo, t).toBe('sin_categoria');
      expect(r.faltan.length, t).toBeGreaterThan(0);
      for (const f of r.faltan) expect(f, t).toBe('técnico');
    }
  });
});

// Mutaciones de #1147 (28/11/2026): «Ver más» de categorías, aviso del toque viejo en el cuerpo que se envía y remisión cuando falta 1 producto.
describe('mutaciones de #1147: lista de categorías, toque viejo y remisión de 1 producto', () => {
  it('NIEGA: con 12 categorías, «mas:cats:1» devuelve las categorías 10 a 12, sin repetir ninguna de la página 0', () => {
    const v = catalogo(24);
    const p0 = ic.icMensajeLista(v, monto)!;
    const ids0 = p0.filas.map((f) => f.id);
    expect(ids0.filter((i) => i.startsWith('cat:'))).toHaveLength(9);
    expect(ids0[9]).toBe('mas:cats:1');
    const t = ic.icResolverToque('mas:cats:1', v, monto);
    expect(t.tipo).toBe('lista');
    const p1 = t.mensaje!;
    expect(p1.pag).toBe(1);
    expect(p1.hayMas).toBe(false);
    const ids1 = p1.filas.map((f) => f.id);
    expect(ids1).toHaveLength(3);
    expect(ids1.every((i) => i.startsWith('cat:'))).toBe(true);
    for (const i of ids1) expect(ids0, i).not.toContain(i);
    expect(new Set([...ids0.slice(0, 9), ...ids1]).size).toBe(12);
  });
  it('NIEGA: el aviso del toque viejo va en el cuerpo que SE ENVÍA (payload.interactive.body.text), no solo en `texto`, y mide ≤ 1024', () => {
    const sin = electro.filter((p) => p.area !== 'Freezers');
    const t = ic.icResolverToque('cat:freezers', sin, monto);
    expect(t.tipo).toBe('obsoleto');
    const cuerpo = (t.mensaje!.payload as unknown as { interactive: { body: { text: string } } }).interactive.body.text;
    expect(cuerpo).toContain('ya no está vigente');
    expect(cuerpo.length).toBeLessThanOrEqual(1024);
    expect(cuerpo.startsWith('Esa opción ya no está vigente.')).toBe(true);
  });
  it('NIEGA: cuando falta exactamente 1 producto el respaldo dice «Hay 1 producto más.», y con enlace «Míralos en el catálogo.»', () => {
    const de = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, nombre: 'Producto de nombre bastante largo número ' + i, area: 'Única', precioCentavos: 100000 + i }));
    let n = 1;
    let sin = ic.icMensajeLista(de(n), monto, { catId: 'cat:unica' })!;
    while (n < 200 && !/productos? más/.test(sin.respaldo)) sin = ic.icMensajeLista(de(++n), monto, { catId: 'cat:unica' })!;
    expect(n, 'el primer catálogo que no cabe en el respaldo').toBeLessThan(200);
    expect(sin.respaldo).toMatch(/\n\nHay 1 producto más\. Dime cuál buscas y te lo muestro\.$/);
    expect(sin.respaldo).not.toMatch(/productos más/);
    const con = ic.icMensajeLista(de(n), monto, { catId: 'cat:unica', enlace: 'https://catalogo.ejemplo.test/c/x' })!;
    expect(con.respaldo).toMatch(/\n\nHay 1 producto más\. Míralos en el catálogo\.$/);
    expect(con.respaldo.length).toBeLessThanOrEqual(4000);
  });
});

// Decisión de Andres (28/11/2026), revisión r3 B-1: lo nombrado que NO está en el catálogo se dice «Sobre "X", esto es lo que ofrecemos: estas son las
// categorías que tenemos», con la lista y el botón. NUNCA «no tenemos X» ni «No encuentro eso». Una lista negra de servicios no tiene fin: la garantía
// no es la lista, es lo que se afirma.
describe('B-1 (28/11): lo que no está en el catálogo «no figura»; jamás «no tenemos»', () => {
  const PROHIBIDO = /no tenemos|no tengo|no hay |no encuentro|no manejamos|no vendemos|no contamos/i;
  const VEINTE = [
    '¿tienen pantallas?', '¿tienen servicio técnico?', '¿tienen descuentos?', '¿tienen promociones?', '¿tienen repuestos?',
    '¿tienen otros colores?', '¿tienen tallas?', '¿tienen otros modelos?', '¿tienen instalación?', '¿venden por mayor?',
    '¿tienen mayoreo?', '¿tienen ofertas?', '¿tienen marcas?', '¿tienen marca Samsung?', '¿tienen WhatsApp?',
    '¿tienen Instagram?', '¿tienen página web?', '¿tienen estacionamiento?', '¿tienen atención los domingos?', '¿tienen envoltura para regalo?',
  ];
  it('las 20 frases de la revisión r3: nunca una negación de existencia (otra intención, o el texto «no figura…»)', () => {
    expect(VEINTE).toHaveLength(20);
    for (const t of VEINTE) {
      const r = por(t);
      if (r.tipo !== 'sin_categoria') continue;
      const m = ic.icMensajeLista(electro, monto, { faltan: r.faltan, enlace: 'https://catalogo.ejemplo.test/c/abc' })!;
      expect(m, t).not.toBeNull();
      for (const x of [m.texto, m.respaldo, JSON.stringify(m.payload)]) {
        expect(x, t).toContain('esto es lo que ofrecemos: estas son las categorías que tenemos.');
        expect(x, t).not.toMatch(PROHIBIDO);
      }
      expect(m.payload.interactive.type, t).toBe('list');
      expect(m.filas.every((f) => f.id.startsWith('cat:')), t).toBe(true);
    }
  });
  it('«pantallas» es televisores: con 23 televisores en el catálogo jamás se niega', () => {
    expect(electro.filter((p) => p.area === 'Televisores')).toHaveLength(23);
    for (const t of ['¿tienen pantallas?', 'pantalla', 'qué pantallas tienen y a qué precio', 'tienen pantallas?']) expect(por(t), t).toMatchObject({ tipo: 'categoria', catIds: ['cat:televisores'] });
  });
  it('los sinónimos obvios llegan a su categoría real, sin nombres de comercio', () => {
    const v = [{ id: 'c', nombre: 'Celular A', area: 'Celulares', precioCentavos: 100, moneda: 'BOB' }, { id: 'p', nombre: 'Lap', area: 'Computadoras', precioCentavos: 100, moneda: 'BOB' }, { id: 'l', nombre: 'Lav', area: 'Lavadoras', precioCentavos: 100, moneda: 'BOB' }];
    expect(por('tienen moviles?', v).catIds).toEqual(['cat:celulares']);
    expect(por('tienen laptops?', v).catIds).toEqual(['cat:computadoras']);
    expect(por('tienen lavarropa?', v).catIds).toEqual(['cat:lavadoras']);
  });
  it('el contrato: `icMensajeLista` con `faltan` arma el texto correcto (también con una sola categoría y con varias cosas) y nunca el prohibido', () => {
    const una = [{ id: 'a', nombre: 'LED 50', area: 'Televisores', precioCentavos: 100, moneda: 'BOB' }];
    const m = ic.icMensajeLista(una, monto, { faltan: ['bicicletas'] })!;
    expect(m.texto).toBe('Sobre "bicicletas", esto es lo que ofrecemos: estas son las categorías que tenemos.');
    expect(m.filas.map((f) => f.id)).toEqual(['cat:televisores']);
    expect(ic.icTextoNoFigura(['bicis', 'motos'])).toBe('Sobre "bicis" y "motos", esto es lo que ofrecemos: estas son las categorías que tenemos.');
    expect(ic.icTextoNoFigura([])).toBe('');
    expect(ic.icMensajeLista(una, monto, { faltan: ['x'] })!.respaldo).not.toMatch(PROHIBIDO);
    // Sin `faltan`, la lista de una sola categoría sigue siendo de productos.
    expect(ic.icMensajeLista(una, monto)!.filas[0]!.id).toBe('pro:a');
  });
  it('los 13 casos de servicio de la v3 siguen sin negarse', () => {
    for (const t of ['¿tienen delivery?', '¿tienen garantía?', '¿tienen envío a Cochabamba?', '¿tienen stock?', 'hacen envíos?', 'tienen factura?', 'aceptan tarjeta?', 'tienen horario de atención?', 'tienen ubicación?', 'tienen local?', 'tienen sucursal en Sucre?', 'tienen entrega a domicilio?', 'tienen stock de bicicletas?']) expect(por(t), t).toMatchObject({ tipo: 'ninguna', faltan: [] });
  });
});

// Revisión r4 (28/11): `icTextoNoFigura` se defiende sola (I-1), «bicis y teles» muestra los televisores más el aviso (I-2), y los menores M-A/B/C.
describe('r4: I-1, I-2 y menores', () => {
  const PROHIBIDO = /no tenemos|no tengo|no hay |no encuentro|no manejamos|no vendemos|no contamos/i;
  const EOSO = 'Esto es lo que ofrecemos: estas son las categorías que tenemos.';
  it('I-1 NIEGA: un llamador que pasa directo una URL, una marca de formato o una cita larga no la ve citada', () => {
    const url = ic.icTextoNoFigura(['https://mal.test/x']);
    expect(url).not.toContain('mal.test');
    expect(url).toBe(EOSO);
    const marca = ic.icTextoNoFigura(['*negrita* _cursiva_ www.mal.test']);
    expect(marca).not.toMatch(/[*_]|www|mal\.test/);
    expect(ic.icTextoNoFigura(['x'.repeat(60)])).not.toContain('xxxx');
    expect(ic.icTextoNoFigura(['una dos tres cuatro'])).toBe(EOSO);
    expect(ic.icTextoNoFigura(['*bicis*'])).toBe('Sobre "bicis", esto es lo que ofrecemos: estas son las categorías que tenemos.');
  });
  it('I-1 NIEGA: como máximo 3 elementos', () => {
    const t = ic.icTextoNoFigura(['a1', 'b2', 'c3', 'd4', 'e5']);
    expect(t).toContain('"c3"');
    expect(t).not.toMatch(/d4|e5/);
  });
  it('I-2: «bicis y teles» muestra los televisores MÁS el aviso de lo que no figura, no la lista de categorías', () => {
    const r = por('bicis y teles');
    const m = ic.icMensajeLista(electro, monto, { catId: r.catIds[0], faltan: r.faltan })!;
    expect(m.texto).toContain('Sobre "bicis", esto es lo que ofrecemos:');
    expect(m.texto).toContain('Estos son los productos de');
    expect(m.texto).not.toMatch(PROHIBIDO);
    expect(m.filas.some((f) => f.id.startsWith('cat:'))).toBe(false);
    expect(ic.icMensajeLista(electro, monto, { faltan: ['bicis'] })!.filas.every((f) => f.id.startsWith('cat:'))).toBe(true);
  });
  it('M-A: «X» se cita con sus tildes', () => {
    expect(por('¿tienen servicio técnico?').faltan).toEqual(['servicio técnico']);
    expect(por('¿tienen página web?').faltan).toEqual(['página web']);
  });
  it('M-B NIEGA: «pantallas de computadora» no lleva a televisores ni se niega', () => {
    for (const t of ['¿tienen pantallas de computadora?', 'pantallas para laptop', 'pantalla de celular']) {
      const r = por(t);
      expect(r.catIds, t).toEqual([]);
      expect(r.tipo, t).toBe('ninguna');
    }
    expect(por('¿tienen pantallas?')).toMatchObject({ tipo: 'categoria', catIds: ['cat:televisores'] });
  });
  it('M-C NIEGA: una grosería no se cita; sale la frase sin nombrar X', () => {
    const r = por('¿tienen mierda?');
    expect(r.tipo).toBe('sin_categoria');
    const m = ic.icMensajeLista(electro, monto, { faltan: r.faltan })!;
    expect(m.texto).toBe(EOSO);
    expect(JSON.stringify(m)).not.toMatch(/mierda/i);
  });
});

// En positivo (botón de Andres del 05/12/2026; regla del 01/12): el texto común de lo que no está en el catálogo cita lo pedido y muestra
// lo que hay, sin «no», «nunca», «ningún» ni «tampoco», y sin tú ni usted (vale para los dos tratos). Prueba negada: ninguna entrada lo vuelve negativo.
describe('«no figura» pasa a positivo (05/12/2026), negada', () => {
  const NEGACION = /\b(no|nunca|ning[uú]n\w*|tampoco|figuran?)\b/i;
  const TRATO = /\b(t[uú]|usted|te|le)\b/i;
  const entradas: unknown[] = [['bicis'], ['bicis', 'motos'], ['a1', 'b2', 'c3', 'd4'], ['carajo'], ['https://mal.test/x'], ['una dos tres cuatro'], ['*bicis*'], ['cámaras']];
  it('icTextoNoFigura e icAvisoNoFigura nunca llevan una negación ni un trato', () => {
    for (const f of entradas) {
      for (const t of [ic.icTextoNoFigura(f), ic.icAvisoNoFigura(f)]) {
        expect(t, JSON.stringify(f)).not.toMatch(NEGACION);
        expect(t, JSON.stringify(f)).not.toMatch(TRATO);
      }
    }
  });
  it('la forma exacta: cita lo pedido y remite a las categorías', () => {
    expect(ic.icTextoNoFigura(['bicis'])).toBe('Sobre "bicis", esto es lo que ofrecemos: estas son las categorías que tenemos.');
    expect(ic.icTextoNoFigura(['carajo'])).toBe('Esto es lo que ofrecemos: estas son las categorías que tenemos.');
    expect(ic.icTextoNoFigura([])).toBe('');
    expect(ic.icAvisoNoFigura(['bicis', 'motos'])).toBe('Sobre "bicis" y "motos", esto es lo que ofrecemos:');
  });
});
