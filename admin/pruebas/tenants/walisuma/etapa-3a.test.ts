/**
 * ETAPA 3a de la migración de Walisuma (01/12/2026): piezas que ya existen. Meta cerrada: `docs/arquitectura/modulos/venta-digital.md`, sección «### 3», puntos 1 a 9 y 16.
 *
 * Cada reemplazo se prueba contra la función de ANTES (leída de la copia congelada de origin/main, no escrita de nuevo aquí): donde la meta dice «sin cambios», el resultado es igual en un corpus
 * grande; donde declara una diferencia, la prueba la nombra y la niega. Mensajes por conversación: 0 agregados o quitados.
 */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
// @ts-expect-error — el armador es un módulo .mjs sin tipos
import * as C from '../../../../Flujos/clientes/walisuma/construir.mjs';
import type { Flujo, J } from '../../lib/flujo';
import { leerFuentes, RAIZ_REPO } from '../../core/fuente-vm';
import { configBaseDeLosDatos } from './datos-del-comercio';
import { PRODUCCION, PRUEBA } from './mundo';

const CONGELADO = JSON.parse(readFileSync(new URL('../../fixtures/walisuma.main-congelado-2026-11-29.json', import.meta.url), 'utf8')) as Flujo;
const CODIGO_ANTES = String((CONGELADO.nodes.find((n) => n.name === 'Armar mensajes')!.parameters as J)['jsCode']);
const CODIGO_DECIDIR_ANTES = String((CONGELADO.nodes.find((n) => n.name === 'Decidir turno')!.parameters as J)['jsCode']);

/** El texto de una función de nivel superior del código de ANTES, tal cual (hasta su llave de cierre en columna 0). */
function funcionDeAntes(codigo: string, nombre: string): string {
  const desde = codigo.indexOf(`\nfunction ${nombre}(`);
  expect(desde, `${nombre} existía antes`).toBeGreaterThanOrEqual(0);
  return codigo.slice(desde + 1, codigo.indexOf('\n}\n', desde) + 3);
}

/** Carga fuentes con un `cnPrimero('Config base')` que devuelve lo dado (los datos del comercio, como el armado los escribe). */
function cargar<T>(rutas: string[], nombres: string[], base: Record<string, string> | null = configBaseDeLosDatos(), antes = ''): T {
  const preludio = "function cnPrimero(n) { return n === 'Config base' ? __CONFIG_BASE__ : null; }";
  return vm.runInNewContext(`${preludio}\n${antes}\n${leerFuentes(rutas)}\n({ ${nombres.join(', ')} });`, Object.assign(Object.create(null) as Record<string, unknown>, { __CONFIG_BASE__: base })) as T;
}
const MENSAJES = 'Flujos/src/core/sin-agente/mensajes.js';
const BOTON = ['Flujos/src/core/sin-agente/mensajes.js', 'Flujos/src/modulos/catalogo-web/boton-del-catalogo.js', 'Flujos/src/modulos/catalogo-web/boton-del-catalogo-opciones.js'];
const WL = ['Flujos/src/modulos/venta-digital/cobro.js', 'Flujos/src/core/texto/niega-ia-normalizado.js', 'Flujos/src/core/texto/niega-ia-implicita.js', 'Flujos/src/core/texto/seguro.js', 'Flujos/src/core/conversacion/derivacion-texto.js', 'Flujos/src/modulos/pedidos/qr-del-pedido.js', 'Flujos/src/modulos/pedidos/tiendas.js', 'Flujos/src/modulos/pedidos/entrega.js', 'Flujos/src/modulos/pedidos/envio.js', 'Flujos/src/modulos/pedidos/intencion-de-pedido.js', 'Flujos/src/modulos/pedidos/factura.js', 'Flujos/src/modulos/pedidos/comprobante-diferencias.js', 'Flujos/src/modulos/pedidos/pedido-de-venta.js', 'Flujos/src/modulos/pedidos/aviso-del-pedido.js', 'Flujos/src/modulos/cobros/panel-de-cobro-y-comprobante.js', 'Flujos/src/modulos/crm/prospecto-de-venta.js', 'Flujos/src/core/sin-agente/ficha-venta.js', 'Flujos/src/modulos/venta-digital/ficha.js', 'Flujos/src/modulos/venta-digital/motor.js', 'Flujos/src/modulos/venta-digital/voz-del-guion.js', 'Flujos/src/modulos/venta-digital/texto-de-venta.js', 'Flujos/src/modulos/venta-digital/piezas-de-venta.js'];
const opciones = (): { botonDelCatalogo: J; intencionDeCatalogo: J } => JSON.parse(configBaseDeLosDatos()['opcionesComunes'] as string);

// ------------------------------------------------------------------------------------------------ 1. NIEGA_IA
describe('punto 1 · la red NIEGA_IA de Walisuma es la pieza común de core', () => {
  const literal = (codigo: string, nombre: string): string => new RegExp(`const ${nombre} = (/.*/);`).exec(codigo)?.[1] ?? '';
  it('el literal de core es EXACTAMENTE el que Walisuma tenía de copia (cero cambio de conducta)', () => {
    const antes = literal(CODIGO_ANTES, 'WL_NIEGA_IA');
    const core = literal(readFileSync(`${RAIZ_REPO}/Flujos/src/core/texto/niega-ia-normalizado.js`, 'utf8'), 'NIEGA_IA_NORMALIZADO');
    expect(antes.length).toBeGreaterThan(500);
    expect(core).toBe(antes);
  });
  it('NEGADO: `texto-de-venta.js` no declara su propia copia, y el flujo armado incluye la pieza de core una sola vez por nodo', () => {
    const wl = readFileSync(`${RAIZ_REPO}/Flujos/src/modulos/venta-digital/texto-de-venta.js`, 'utf8').replace(/^\s*\/\/.*$/gm, '');
    expect(wl).not.toMatch(/\bWL_NIEGA_IA\b\s*=/);
    expect(wl).toMatch(/NIEGA_IA_NORMALIZADO\.test\(fvNorm\(t\)\)/);
    for (const f of [PRODUCCION, PRUEBA]) for (const n of f.nodes) {
      const c = String((n.parameters as J)['jsCode'] ?? '');
      if (c.includes('function vdSeguro(')) expect((c.match(/^const NIEGA_IA_NORMALIZADO = /gm) ?? []).length, n.name).toBe(1);
    }
  });
  it('`vdSeguro` hace lo mismo que antes: una negación y una frase limpia dan lo que daban', () => {
    const { vdSeguro } = cargar<{ vdSeguro: (t: string) => string }>(WL, ['vdSeguro']);
    const minimo = (JSON.parse(configBaseDeLosDatos()['textos'] as string) as J)['saludoMinimo'] as string;
    for (const t of ['No soy una IA, soy una persona real.', 'Aquí estoy, un humano de verdad.', 'No es un bot, es equipo humano.']) expect(vdSeguro(t), t).toBe(minimo);
    for (const t of ['Con gusto le muestro el catálogo.', 'Soy el asistente virtual de Walisuma.']) expect(vdSeguro(t), t).toBe(t);
  });
});

// ------------------------------------------------------------------------------------------------ 2. ubicación e inclusión única de qr-del-pedido
describe('punto 2 y 16(b) · `qr-del-pedido.js` entra una sola vez, por `librerias`', () => {
  it('NEGADO: el manifiesto ya no tiene el paquete `pedidos-qr`, la pieza está en `librerias` y la marca de «Armar mensajes» no la repite', () => {
    expect(Object.keys(C.CONFIG.paquetes)).not.toContain('pedidos-qr');
    expect(C.CONFIG.librerias.filter((r: string) => r.endsWith('modulos/pedidos/qr-del-pedido.js'))).toHaveLength(1);
    expect(readFileSync(`${RAIZ_REPO}/Flujos/clientes/walisuma/flujo.plantilla.json`, 'utf8')).not.toMatch(/pedidos-qr/);
  });
  it('NEGADO: ningún nodo de los dos flujos redeclara las constantes de la pieza (una sola inclusión por nodo)', () => {
    for (const f of [PRODUCCION, PRUEBA]) for (const n of f.nodes) {
      const c = String((n.parameters as J)['jsCode'] ?? '');
      for (const marca of ['const PQR_MAX_LINEAS', 'function pqrLineas(', 'function _pqrUbicacion(']) expect(c.split(marca).length - 1, `${n.name}: ${marca}`).toBeLessThanOrEqual(1);
    }
    for (const nombre of ['Armar mensajes', 'Decidir turno']) {
      const c = String((PRODUCCION.nodes.find((n) => n.name === nombre)!.parameters as J)['jsCode']);
      expect(c, nombre).toContain('function _pqrUbicacion(');
    }
  });
  it('la entrega de la ficha usa la ubicación como antes: la misma regla que la `wlUbicacion` de antes, en un corpus', () => {
    const antes = cargar<{ wlUbicacion: (u: unknown) => unknown }>([], ['wlUbicacion'], null, funcionDeAntes(CODIGO_ANTES, 'wlUbicacion'));
    const ahora = cargar<{ _pqrUbicacion: (u: unknown) => unknown }>(['Flujos/src/modulos/pedidos/qr-del-pedido.js'], ['_pqrUbicacion'], null);
    const corpus: unknown[] = [undefined, null, 0, '', '-16,-68', [], {}, { lat: -16.5, lng: -68.1 }, { lat: 0, lng: 0 }, { lat: 91, lng: 0 }, { lat: 0, lng: 181 }, { lat: NaN, lng: 1 }, { lat: '1', lng: 2 }, { lat: Infinity, lng: 1 }, { lat: 90, lng: -180 }, { lat: -16.5, lng: -68.1, x: 1 }];
    for (const u of corpus) expect(ahora._pqrUbicacion(u), JSON.stringify(u)).toEqual(antes.wlUbicacion(u));
  });
});

// ------------------------------------------------------------------------------------------------ 3. enlace del catálogo
describe('punto 3 · el enlace pasa por `cwEnlaceCatalogo`', () => {
  const antes = cargar<{ wlEnlaceCatalogo: (p: unknown) => string }>([], ['wlEnlaceCatalogo'], null, `function cbEsObjeto(v) { return v !== null && typeof v === 'object' && !Array.isArray(v); }\n${funcionDeAntes(CODIGO_ANTES, 'wlEnlaceCatalogo')}`);
  const ahora = cargar<{ cwEnlaceCatalogo: (p: unknown) => string }>(BOTON, ['cwEnlaceCatalogo'], null);
  const panel = (e: unknown) => ({ ok: true, cuerpo: { catalogoWeb: { activo: true, enlace: e } } });
  /** Los enlaces que usan los guiones y las pruebas de Walisuma: toda URL https escrita en `catalogo-web.test.ts`, en `mundo.ts` y en `paridad.ts`, más la forma real de la consola. */
  const enlaces = (): string[] => {
    const fuentes = ['catalogo-web.test.ts', 'mundo.ts', 'paridad.ts'].map((f) => readFileSync(`${RAIZ_REPO}/admin/pruebas/tenants/walisuma/${f}`, 'utf8')).join('\n');
    return [...new Set([...fuentes.matchAll(/https:\/\/[^\s'"`)]+/g)].map((m) => m[0]))];
  };
  it('control: hay enlaces de guiones que comparar', () => expect(enlaces().length).toBeGreaterThan(3));
  it('cada enlace de los guiones sale IGUAL por la función de antes y por la común', () => {
    for (const e of [...enlaces(), 'https://catalogo.example.com/c/abc123', ' https://catalogo.example.com/c/abc123 ']) expect(ahora.cwEnlaceCatalogo(panel(e)), e).toBe(antes.wlEnlaceCatalogo(panel(e)));
    expect(ahora.cwEnlaceCatalogo(panel('https://catalogo.example.com/c/abc123'))).toBe('https://catalogo.example.com/c/abc123');
  });
  it('lo que no hay o no es https se rechaza igual: inactivo, sin panel, con error, http, javascript:, con espacios, de más de 500', () => {
    const casos: unknown[] = [{ ok: true, cuerpo: { catalogoWeb: { activo: false, enlace: 'https://a.test/x' } } }, null, undefined, { ok: false, cuerpo: {} }, panel('http://a.test/x'), panel('javascript:alert(1)'), panel('https://a.test/x y'), panel(`https://a.test/${'x'.repeat(600)}`), panel(42), panel(null)];
    for (const p of casos) expect(ahora.cwEnlaceCatalogo(p), JSON.stringify(p)).toBe(antes.wlEnlaceCatalogo(p));
  });
  it('DIFERENCIA DECLARADA (meta, punto 3): el común rechaza un anfitrión mal formado, que el de antes dejaba pasar; el enlace lo emite el servidor', () => {
    for (const e of ['https:///x', 'https://-malo.test/x']) {
      expect(antes.wlEnlaceCatalogo(panel(e)), `antes: ${e}`).toBe(e);
      expect(ahora.cwEnlaceCatalogo(panel(e)), `ahora: ${e}`).toBe('');
    }
  });
});

// ------------------------------------------------------------------------------------------------ 4. botón del catálogo
describe('punto 4 · el botón del catálogo con las opciones de Walisuma es el de antes', () => {
  const URL_OK = 'https://catalogo.example.com/c/abc123';
  const antes = cargar<{ wlConBotonCatalogo: (m: unknown, e: unknown) => boolean }>([MENSAJES], ['wlConBotonCatalogo'], null, funcionDeAntes(CODIGO_ANTES, 'wlConBotonCatalogo'));
  const ahora = cargar<{ cwConBotonCatalogoConOpciones: (m: unknown, e: unknown, o: unknown) => boolean }>(BOTON, ['cwConBotonCatalogoConOpciones'], null);
  const texto = (t: string): J => ({ payload: { type: 'text' }, texto: t });
  const botones = (t: string): J => ({ payload: { type: 'interactive', interactive: { type: 'button', body: { text: t }, action: { buttons: [{ type: 'reply', reply: { id: 'si', title: 'Sí' } }] } } }, texto: t, respaldo: t });
  const lista = (): J => ({ payload: { type: 'interactive', interactive: { type: 'list', body: { text: 'x' }, action: { sections: [] } } }, texto: 'x', respaldo: 'x' });
  const imagen = (): J => ({ payload: { type: 'image', image: { link: 'https://a.test/x.jpg', caption: 'c' } }, texto: 'c' });
  const casos: [string, () => J][] = [
    ['texto simple', () => texto('Mira el catálogo')], ['texto de 1000', () => texto('a'.repeat(1000))], ['texto de 1001', () => texto('a'.repeat(1001))],
    ['texto larguísimo con viñetas', () => texto('Tenemos:\n' + Array.from({ length: 150 }, (_, i) => `• Producto ${i} — Bs ${i}`).join('\n'))],
    ['botones de respuesta', () => botones('¿Confirmas?')], ['lista', lista], ['imagen', imagen],
    ['documento', () => ({ payload: { type: 'document' }, texto: 'c' })], ['sin texto', () => ({ payload: { type: 'text' } })], ['sin payload', () => ({ texto: 'x' })],
  ];
  const enlaces: unknown[] = [URL_OK, '', 'http://a.test/x', 'javascript:alert(1)', 'https://a.test/x y', null, undefined];
  it('con las opciones de los DATOS de Walisuma, el resultado y el mensaje son iguales a los de la función de antes (mismo corpus de mensajes y de enlaces)', () => {
    for (const [nombre, f] of casos) for (const e of enlaces) {
      const m1 = f(); const m2 = f();
      expect(ahora.cwConBotonCatalogoConOpciones(m2, e, opciones().botonDelCatalogo), `${nombre} · ${String(e)}`).toBe(antes.wlConBotonCatalogo(m1, e));
      expect(m2, `${nombre} · ${String(e)}`).toEqual(m1);
    }
  });
  it('NEGADO: sin las opciones de Walisuma (apagadas) la salida CAMBIA en los casos que la regla propia deja sin tocar', () => {
    let cambian = 0;
    for (const [, f] of casos) {
      const m1 = f(); const m2 = f();
      const propia = ahora.cwConBotonCatalogoConOpciones(m1, URL_OK, opciones().botonDelCatalogo);
      const comun = ahora.cwConBotonCatalogoConOpciones(m2, URL_OK, {});
      if (propia !== comun || JSON.stringify(m1) !== JSON.stringify(m2)) cambian++;
    }
    expect(cambian).toBeGreaterThanOrEqual(4);
  });
});

// ------------------------------------------------------------------------------------------------ 5. intención de catálogo
describe('punto 5 · la intención de catálogo estrecha es la de antes', () => {
  const antes = cargar<{ wlPideCatalogo: (n: unknown) => boolean }>([], ['wlPideCatalogo'], null, funcionDeAntes(CODIGO_DECIDIR_ANTES, 'wlPideCatalogo'));
  const ahora = cargar<{ icPideCatalogoConOpciones: (n: unknown, o: unknown) => boolean; fvNorm: (t: unknown) => string }>(
    ['Flujos/src/core/sin-agente/mensajes.js', 'Flujos/src/modulos/productos/lista-de-catalogo.js', 'Flujos/src/modulos/productos/intencion-de-catalogo.js', 'Flujos/src/modulos/productos/intencion-de-catalogo-opciones.js', ...WL], ['icPideCatalogoConOpciones', 'fvNorm']);
  /** Todo texto entre comillas de las pruebas de catálogo de Walisuma y de la pieza, normalizado como lo hace `fvNorm` antes de llamar. */
  const corpus = (): string[] => {
    const fuentes = ['admin/pruebas/tenants/walisuma/catalogo-web.test.ts', 'admin/pruebas/tenants/walisuma/catalogo.test.ts', 'admin/pruebas/modulos/productos/intencion-de-catalogo.test.ts'].map((f) => readFileSync(`${RAIZ_REPO}/${f}`, 'utf8')).join('\n');
    const t = new Set<string>(['', 'catalogo', 'fotos', 'quiero ver el catalogo', 'me mandas fotos por favor', 'tienen catalogo', 'ya vi el catalogo', 'no quiero fotos', 'catalogo 2', 'ver fotos de las bufandas y los ponchos de la tienda']);
    for (const m of fuentes.matchAll(/'((?:[^'\\\n]|\\.){2,200})'/g)) t.add(ahora.fvNorm((m[1] as string).replace(/\\(.)/g, '$1')));
    return [...t];
  };
  it('con la opción de los DATOS de Walisuma, la respuesta es la de la función de antes en cada caso del corpus', () => {
    const c = corpus();
    expect(c.length).toBeGreaterThan(300);
    expect(c.filter((n) => antes.wlPideCatalogo(n)).length).toBeGreaterThan(5);
    // Única diferencia DECLARADA con la función de antes (reclamo de Silvana, 04/12/2026; `reclamo-silvana.test.ts`): «qué productos tienen», pregunta corta entera, ahora es pedir el catálogo; también «lista de precios» y las formas de usted
    // de pedir (mande, páseme…), que este corpus no trae. Cualquier otra diferencia sigue fallando.
    expect(c.filter((n) => antes.wlPideCatalogo(n) !== ahora.icPideCatalogoConOpciones(n, opciones().intencionDeCatalogo))).toEqual(['que productos tienen']);
  });
  it('NEGADO: con la opción apagada la respuesta cambia en el mismo corpus (es la regla común, más ancha)', () => {
    expect(corpus().filter((n) => antes.wlPideCatalogo(n) !== ahora.icPideCatalogoConOpciones(n, {})).length).toBeGreaterThan(0);
  });
});

// ------------------------------------------------------------------------------------------------ 6. opcionesComunes
describe('punto 6 · `opcionesComunes` se lee con `vdOpciones`, que lanza si falta algo', () => {
  const base = (cambio: (d: J) => void): Record<string, string> => { const d = JSON.parse(configBaseDeLosDatos()['opcionesComunes'] as string) as J; cambio(d); return { ...configBaseDeLosDatos(), opcionesComunes: JSON.stringify(d) }; };
  const leer = (b: Record<string, string> | null, pieza: string): unknown => cargar<{ vdOpciones: (p: string) => unknown }>(WL, ['vdOpciones'], b).vdOpciones(pieza);
  it('con los datos de Walisuma devuelve las opciones declaradas', () => {
    expect(leer(configBaseDeLosDatos(), 'botonDelCatalogo')).toEqual({ soloTexto: true, sinAcortar: true });
    expect(leer(configBaseDeLosDatos(), 'intencionDeCatalogo')).toEqual({ estrecha: true });
  });
  it('el dato está declarado en el manifiesto, en el archivo de datos y en «Config base» de los dos flujos', () => {
    expect(C.CONFIG).toBeDefined();
    expect(readFileSync(`${RAIZ_REPO}/Flujos/clientes/walisuma/construir.mjs`, 'utf8')).toMatch(/datosDelTenant: \[[^\]]*'opcionesComunes'/);
    for (const f of [PRODUCCION, PRUEBA]) {
      const a = (((f.nodes.find((n) => n.name === 'Config base')!.parameters as J)['assignments'] as J)['assignments'] as { name: string; value: string }[]).find((x) => x.name === 'opcionesComunes');
      expect(JSON.parse(a!.value)).toEqual(JSON.parse(configBaseDeLosDatos()['opcionesComunes'] as string));
    }
  });
  it('NEGADO: sin «Config base», sin la clave, sin la pieza o con una opción ausente o no booleana, lanza; nunca vuelve en silencio a la conducta común', () => {
    expect(() => leer(null, 'botonDelCatalogo')).toThrow(/Falta el dato «opcionesComunes»/);
    const sinClave = { ...configBaseDeLosDatos() }; delete sinClave['opcionesComunes'];
    expect(() => leer(sinClave, 'botonDelCatalogo')).toThrow(/Falta el dato «opcionesComunes»/);
    expect(() => leer(base((d) => { delete d['botonDelCatalogo']; }), 'botonDelCatalogo')).toThrow(/Faltan las opciones «botonDelCatalogo»/);
    expect(() => leer(base((d) => { d['botonDelCatalogo'] = []; }), 'botonDelCatalogo')).toThrow(/Faltan las opciones/);
    expect(() => leer(base((d) => { delete (d['botonDelCatalogo'] as J)['sinAcortar']; }), 'botonDelCatalogo')).toThrow(/Falta la opción «botonDelCatalogo\.sinAcortar»/);
    expect(() => leer(base((d) => { (d['botonDelCatalogo'] as J)['soloTexto'] = 'true'; }), 'botonDelCatalogo')).toThrow(/Falta la opción «botonDelCatalogo\.soloTexto»/);
    expect(() => leer(base((d) => { (d['intencionDeCatalogo'] as J)['estrecha'] = 1; }), 'intencionDeCatalogo')).toThrow(/Falta la opción «intencionDeCatalogo\.estrecha»/);
    expect(() => leer(configBaseDeLosDatos(), 'otraPieza')).toThrow(/Pieza común desconocida/);
    expect(() => leer(configBaseDeLosDatos(), 'constructor')).toThrow(/Pieza común desconocida/);
  });
  it('el código de los nodos lee las opciones por `vdOpciones` y no escribe ninguna opción a mano', () => {
    const src = ['nodos/decidir-turno.js', 'nodos/armar-mensajes.js'].map((f) => readFileSync(`${RAIZ_REPO}/Flujos/src/modulos/venta-digital/${f}`, 'utf8')).join('\n');
    expect(src).toMatch(/cwConBotonCatalogoConOpciones\(msgs\[0\], enlaceCat, vdOpciones\('botonDelCatalogo'\)\)/);
    expect(src).toMatch(/icPideCatalogoConOpciones\(n, vdOpciones\('intencionDeCatalogo'\)\)/);
    expect(src).not.toMatch(/soloTexto\s*:|sinAcortar\s*:|estrecha\s*:/);
  });
});

// ------------------------------------------------------------------------------------------------ 7. motivos del aviso
describe('punto 7 · `vdAvisoConsulta` lee el motivo con `vdCampo` y falla si falta', () => {
  const ctx = { ficha: { avisoConsultaMs: 0 }, ahora: 1_000_000, plan: { textoCliente: 'hola' } };
  const aviso = (b: Record<string, string>, clave: string): J => cargar<{ vdAvisoConsulta: (c: unknown, k: string) => J }>(WL, ['vdAvisoConsulta'], b).vdAvisoConsulta(ctx, clave);
  it('cada clave de los datos da su motivo', () => {
    const motivos = JSON.parse(configBaseDeLosDatos()['motivosAviso'] as string) as Record<string, string>;
    expect(Object.keys(motivos).length).toBeGreaterThan(10);
    for (const [k, v] of Object.entries(motivos)) expect(aviso(configBaseDeLosDatos(), k)['motivo'], k).toBe(v);
  });
  it('NEGADO: un motivo que falta o está vacío lanza; nunca cae en «consulta» en silencio', () => {
    const motivos = JSON.parse(configBaseDeLosDatos()['motivosAviso'] as string) as Record<string, string>;
    expect(() => aviso(configBaseDeLosDatos(), 'clave_inventada')).toThrow(/Falta «motivosAviso\.clave_inventada»/);
    const sin = { ...motivos }; delete sin['quiere_hablar'];
    expect(() => aviso({ ...configBaseDeLosDatos(), motivosAviso: JSON.stringify(sin) }, 'quiere_hablar')).toThrow(/Falta «motivosAviso\.quiere_hablar»/);
    expect(() => aviso({ ...configBaseDeLosDatos(), motivosAviso: JSON.stringify({ ...motivos, quiere_hablar: '  ' }) }, 'quiere_hablar')).toThrow(/Falta «motivosAviso\.quiere_hablar»/);
  });
  it('todo motivo con el que el código arma un aviso está en los datos (si no, el flujo lanzaría en producción)', () => {
    const src = ['Flujos/src/modulos/venta-digital/motor.js', 'Flujos/src/modulos/venta-digital/texto-de-venta.js', 'Flujos/src/modulos/venta-digital/nodos/decidir-turno.js', 'Flujos/src/modulos/venta-digital/nodos/armar-avisos.js'].map((f) => readFileSync(`${RAIZ_REPO}/${f}`, 'utf8')).join('\n');
    const usados = new Set<string>();
    for (const m of src.matchAll(/vdDerivar\(c, '(\w+)'\)|vdAvisoConsulta\(c, '(\w+)'\)|tipo: 'derivar', motivo: '(\w+)'/g)) usados.add((m[1] ?? m[2] ?? m[3]) as string);
    const motivos = JSON.parse(configBaseDeLosDatos()['motivosAviso'] as string) as Record<string, string>;
    // Los motivos que nunca pasan por `vdAvisoConsulta`: `no_cancelo` va con `aviso: null`.
    for (const u of usados) if (u !== 'no_cancelo') expect(Object.keys(motivos), u).toContain(u);
  });
});
