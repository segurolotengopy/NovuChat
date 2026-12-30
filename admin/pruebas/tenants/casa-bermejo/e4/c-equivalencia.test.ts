/**
 * E4, pieza C (16/12/2026): EQUIVALENCIA de `coincidencias.js` (cz) e `intencion-de-catalogo-externa.js` (icx) con las `bm*` de `bm-venta.js` que reemplazan.
 *
 * Las salidas de las `bm*` (base 8ef54c7b) se grabaron UNA sola vez en `c.golden.json` con `GRABAR_E4=1`; ese modo es el único que carga las `bm*`. En el CI solo se lee el archivo, de modo que borrar las `bm*` en la integración no rompe esta suite.
 * Cada llamada de las piezas comunes, con los datos del tenant (`c.datos.json`: frases y sinónimos de Casa Bermejo), tiene que dar EXACTAMENTE lo grabado. Además van valores literales escritos a mano.
 * Mensajes por conversación: 0 agregados ni quitados (solo decide texto que otro nodo ya envía).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../../core/fuente-vm';
import { cargarFuenteConDatos } from '../datos-del-comercio';

const AQUI = dirname(fileURLToPath(import.meta.url));
const GOLDEN = join(AQUI, 'c.golden.json');
// El fragmento c.datos.json ya está unido en `config-base.json` (E4, integración): se leen de allí SOLO las claves de la pieza.
const BASE = JSON.parse(readFileSync(join(AQUI, '../../../../scripts/datos/casa-bermejo/config-base.json'), 'utf8')) as { frases: Record<string, string>; catalogoExterno: { sinonimos: Record<string, string> } };
const CLAVES = ['coincidenciasTenemosUna', 'coincidenciasPiezaUna', 'coincidenciasTenemosVarias', 'coincidenciasVineta', 'coincidenciasMasTu', 'coincidenciasMasUsted', 'coincidenciasUnaTu', 'coincidenciasUnaUsted', 'coincidenciasVariasTu', 'coincidenciasVariasUsted', 'preguntaCualTu', 'preguntaCualUsted', 'preguntaFijaTu', 'preguntaFijaUsted', 'catalogoCategorias', 'catalogoCategoriasMas', 'catalogoCategoriasUnion'];
const DATOS = { frases: Object.fromEntries(CLAVES.map((k) => [k, BASE.frases[k] as string])), catalogoExterno: { sinonimos: BASE.catalogoExterno.sinonimos } };
const GRABAR = process.env['GRABAR_E4'] === '1';

type Fn = (...a: unknown[]) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
type V = { id: string; nombre: string; area: string; precioCentavos?: number; moneda: string; disponible?: boolean };
const J = <T>(x: T): T => JSON.parse(JSON.stringify(x === undefined ? null : x)) as T;

// ---------------------------------------------------------------------------- los catálogos de prueba (contrato v1 de NovuTienda)
const GRUPOS: [string, string, number, number][] = [['Televisores', 'TELEVISOR', 8, 1800], ['Aires acondicionados', 'AIRE ACONDICIONADO', 6, 2600], ['Heladeras', 'HELADERA', 4, 3200], ['Freezers', 'FREEZER', 3, 2900], ['Lavadoras', 'LAVADORA', 4, 2400], ['Microondas', 'MICROONDAS', 3, 700], ['Parlantes', 'PARLANTE BLUETOOTH', 4, 300]];
const MARCAS = ['SAMSUNG', 'LG', 'TCL', 'PHILIPS'];
const unidad = (area: string, base: string, precio: number, i: number): V => ({ id: area.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + (i + 1), nombre: `${base} ${MARCAS[i % 4]} ${9 + 3 * i} ${base.startsWith('LAVADORA') ? 'KG' : 'PULGADAS'} MODELO ${100 + i}X`, area, moneda: 'BOB', precioCentavos: (precio + 150 * i) * 100, disponible: true });
const V1: V[] = GRUPOS.flatMap(([area, base, n, precio]) => Array.from({ length: n }, (_, i) => unidad(area, base, precio, i)));
// Dos piezas con las MISMAS palabras (ambigüedad), una sin precio, una en pesos argentinos y una de otra marca con 18 BTU.
V1.push({ id: 'aire-x1', nombre: 'AIRE SPLIT 18000 BTU INVERTER', area: 'Aires acondicionados', moneda: 'BOB', precioCentavos: 410000, disponible: true });
V1.push({ id: 'aire-x2', nombre: 'AIRE SPLIT 18000 BTU INVERTER', area: 'Aires acondicionados', moneda: 'BOB', precioCentavos: 390000, disponible: true });
V1.push({ id: 'aire-x3', nombre: 'AIRE SPLIT 18000 BTU', area: 'Aires acondicionados', moneda: 'BOB', precioCentavos: 380000, disponible: true });
V1.push({ id: 'heladera-sin-precio', nombre: 'HELADERA SIN PRECIO', area: 'Heladeras', moneda: 'BOB', disponible: true });
V1.push({ id: 'cocina-ars', nombre: 'COCINA INDUSTRIAL', area: 'Cocinas', moneda: 'ARS', precioCentavos: 120000, disponible: true });
const AGOTADOS: V[] = [{ id: 'heladera-agotada', nombre: 'HELADERA AGOTADA', area: 'Heladeras', moneda: 'BOB', precioCentavos: 100000, disponible: false }, { id: 'plancha-agotada', nombre: 'PLANCHA DE VAPOR', area: 'Hogar', moneda: 'BOB', precioCentavos: 50000, disponible: false }];
const V8: V[] = Array.from({ length: 8 }, (_, i) => ({ id: 'p' + i, nombre: 'ARTICULO ' + ['UNO', 'DOS', 'TRES', 'CUATRO', 'CINCO', 'SEIS', 'SIETE', 'OCHO'][i], area: 'Categoria ' + ['uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho'][i] + ' · sub', moneda: 'BOB', precioCentavos: 1000 + i, disponible: true }));
const V1CAT: V[] = [{ id: 'a1', nombre: 'LAMPARA', area: 'Luces', moneda: 'BOB', precioCentavos: 5000, disponible: true }];
const V2CAT: V[] = [{ id: 'a1', nombre: 'LAMPARA', area: 'Luces', moneda: 'BOB', precioCentavos: 5000, disponible: true }, { id: 'b1', nombre: 'SILLA', area: 'Muebles', moneda: 'BOB', precioCentavos: 9000, disponible: true }];
const SIN_AREA: V[] = [{ id: 'z1', nombre: 'LAMPARA', area: '', moneda: 'BOB', precioCentavos: 5000, disponible: true }];
const CATALOGOS: Record<string, V[]> = { V1, V8, V1CAT, V2CAT, SIN_AREA, VACIO: [] };

const TEXTOS = ['quiero una heladera', 'televisor samsung 12 pulgadas', 'tv lg 12', 'aire acondicionado 18 btu', 'aire de 18 btu', 'la mas barata aire split', 'el aire normal 18 btu', 'liquadora', 'lavadora 9 kg', 'lavadora de 9kg', 'televisores', 'Buenos Aires', 'quiero un aire en Buenos Aires', '', 'hola', 'xyz', 'biletera', 'agrega una heladera', 'agrega dos lavadoras', 'agrega una cocina', 'sí', 'dale', 'deme dos', 'la quiero', 'quiero 2', '¿cuánto cuesta?', 'la primera', 'segunda', '4to', 'el tercero', 'ok la llevo', 'aire split', 'parlante bluetooth', 'cocina industrial', 'cuanto cuesta el freezer', 'microondas 700'];
const FICHAS = [{}, { pide: ['nombre'] }, { pide: [] }, { lista: { cat: 'televisores' } }, { lista: { cat: 'lavadoras' }, pide: ['ciudad'] }];
const TEXTOS_I = [...TEXTOS, 'catálogo', 'catalogo', 'ver el catálogo', 'qué venden', 'que tienen', '¿qué cosas manejan?', 'lista', 'la lista', 'todo', 'quiero todo', 'dame todo', 'carta', 'el link', 'el enlace del catálogo', 'productos', 'ver todos los productos', 'tienen bicicletas', '¿tienen bicis y teles?', 'bicis y teles', 'bicicletas, tv 55', 'parlantes .bicicletas. tv', 'tienen televisores', 'televisores', 'qué televisores tienen', 'tele', 'teles', 'refri', 'tienen refrigeradores', 'telebisores', 'acondisionado', 'pantallas para la compu', 'pantalla', 'los demás', 'y otros?', 'otras', 'más', 'quiero la heladera y mándenme la lista de aires', 'quiero un televisor y la lista de lavadoras', 'quiero una lavadora', 'mándenme la lista de precios', 'quiero saber si venden cocinas', 'tienen delivery', 'tienen envío', 'tienen factura', 'tienen una heladera agotada', 'tienen heladera agotada', 'tienen plancha', 'tienen plancha de vapor', 'venden planchas', 'tienen cámaras', 'tienen cámaras fotográficas de colección rara', 'el vendedor', 'quiero hablar con un asesor', 'tienen un vendedor', 'no quiero el catálogo', 'ya vi el catálogo', 'mi comprobante', 'está roto el televisor', 'garantía del televisor', 'quiero ver televisores', 'quiero saber televisores', 'cuánto cuestan los televisores', 'tienen 3 televisores', 'María Carta', 'Villa Catálogo', 'me llamo María Carta', 'x'.repeat(200), 'tienen heladeras y lavadoras', 'microonda', 'tienen micros', 'hay aires', 'tienen aire', 'buenos aires', 'tienen bolsas en Buenos Aires', 'Juan', 'La Paz', 'catálogo por favor', 'hola catálogo', 'qué productos tienen', 'los productos', 'fotos'];
const TRATOS = [{ base: { tratamiento: 'usted' } }, { base: { tratamiento: 'tu' } }, { base: {} }, {}, null];
const PALABRAS_AGOTADO = [['heladera', 'agotada'], ['heladera'], ['plancha'], ['plancha', 'vapor'], ['bicicleta'], ['liquadora'], ['xx'], []];
const TEXTOS_ID = ['Santa Cruz', 'santa cruz', 'SANTA CRUZ', 'vivo cerca de Santa Cruz', 'La Paz', 'la paz', 'Oruro', 'Tarija', 'cochabamba', 'Cochabamba ', '', '   ', 'Beni', 'pando', 'Potosí', 'potosi', 'Chuquisaca', 'Sucre', 'Neverland'];

// ---------------------------------------------------------------------------- las piezas comunes con los datos del tenant
const CARGAR = ['Flujos/src/modulos/venta-digital/cobro.js', 'Flujos/src/modulos/venta-digital/carrito.js', 'Flujos/src/core/texto/frase.js', 'Flujos/src/core/sin-agente/mensajes.js', 'Flujos/src/core/texto/parrafos.js', 'Flujos/src/modulos/productos/lista-de-catalogo.js', 'Flujos/src/modulos/productos/intencion-de-catalogo.js', 'Flujos/src/modulos/productos/intencion-de-catalogo-opciones.js', 'Flujos/src/modulos/productos/palabra-tolerante.js', 'Flujos/src/modulos/productos/coincidencias.js', 'Flujos/src/modulos/productos/intencion-de-catalogo-externa.js'];
type Comunes = { vcNorm: Fn; vcMonto: Fn; ctFrase: Fn; ctPlantilla: Fn; czCrear: Fn; icxCrear: Fn };
const K = cargarFuente<Comunes>(CARGAR, ['vcNorm', 'vcMonto', 'ctFrase', 'ctPlantilla', 'czCrear', 'icxCrear']);
const frase = (clave: string, valores?: Record<string, unknown>): string => K.ctFrase(K.ctPlantilla(DATOS.frases, clave), valores ?? {}) as string;
// `vxRolHumano` llega a la pieza por inyección (E3a); aquí va su copia exacta como doble y el golden prueba que da lo mismo que el original.
const rolHumano = (n: unknown): boolean => {
  const t = String(n || '');
  return /\b(?:persona|personas|humano|humana|asesor|asesora|vendedor|vendedora|dueno|duena|encargado|encargada|gerente|jefe|ventas|recepcion|llamar|llamarme|llamen|llamenme|llaman|llamada|atender|atienda|atiende|atienden|atencion|ayuda|hablar|comunicar|comunicas|comunicame|telefono)\b/.test(t)
    || (/\balguien\b/.test(t) && /\b(?:atienda|atiende|atender|hable|hablar|llame|llamar|comunic\w*|responda|ayude|ayuda|pase|pasa\w*)\b/.test(t));
};
const cz = K.czCrear({ norm: K.vcNorm, frase, monto: K.vcMonto }) as Record<string, Fn>;
const icx = K.icxCrear({ norm: K.vcNorm, frase, sinonimos: () => DATOS.catalogoExterno.sinonimos, rolHumano, puntuar: cz['puntuar'], agotadoNombrado: cz['agotadoNombrado'] }) as Record<string, Fn>;

// ---------------------------------------------------------------------------- lo que graba (solo con GRABAR_E4=1) el original, y lo que calculan las piezas comunes
type Calculo = Record<string, unknown>;
type Lados = { puntuar: Fn; fijar: Fn; agregar: Fn; nombradas: Fn; asiente: Fn; ordinal: Fn; cual: Fn; ids: Fn; coinc: Fn; selec: Fn; ofrecidos: Fn; texto: Fn; idNombre: (filas: unknown, t: string) => unknown; agotado: Fn; pideCat: Fn; textoCat: Fn; fija: Fn; intencion: Fn; faltan: Fn; rol: Fn };
function calcular(L: Lados, filas: unknown): Calculo {
  const g: Calculo = {};
  const lineasDe = (v: V[]) => [...new Set(v.map((x) => x.area))].slice(0, 4).map((a) => ({ id: v.find((x) => x.area === a)!.id, cantidad: 1, detalle: '' }));
  for (const [nc, v] of Object.entries(CATALOGOS)) {
    for (const t of TEXTOS) {
      const k = nc + '|' + t;
      g['puntuar|' + k] = J(L.puntuar(t, v));
      g['puntuarSinTope|' + k] = J(L.puntuar(t, v, true));
      g['fijar|' + k] = J(L.fijar(t, [], lineasDe(v), v));
      g['fijarConAntes|' + k] = J(L.fijar(t, lineasDe(v).slice(0, 1), lineasDe(v), v));
      g['agregar|' + k] = J(L.agregar(t, v));
      g['nombradas|' + k] = J(L.nombradas(t, v));
      g['ids|' + k] = J(L.ids(t, v));
      g['coinc|' + k] = J(L.coinc(t, v));
      g['selec|' + k] = J(L.selec(t, v));
      g['ofrecidos|' + k] = J(L.ofrecidos(t, v));
      for (const usted of [undefined, true, false]) for (const minimo of [undefined, 1, 2, 3]) g['texto|' + k + '|' + String(usted) + '|' + String(minimo)] = J(L.texto(t, v, minimo, usted));
    }
    for (const c of TRATOS) g['textoCat|' + nc + '|' + JSON.stringify(c)] = J(L.textoCat({ ...(c ?? {}), vendibles: v }));
    g['textoCat|' + nc + '|sinC'] = J(L.textoCat({ vendibles: v }));
  }
  for (const t of TEXTOS) { g['asiente|' + t] = L.asiente(t); g['ordinal|' + t] = L.ordinal(t); g['rol|' + t] = L.rol(K.vcNorm(t)); }
  for (const c of TRATOS) { g['cual|' + JSON.stringify(c)] = L.cual(c); g['fija|' + JSON.stringify(c)] = L.fija(c); }
  for (const t of TEXTOS_ID) g['idNombre|' + t] = J(L.idNombre(filas, t));
  for (const p of PALABRAS_AGOTADO) for (const [na, a] of [['A', AGOTADOS], ['SIN', []], ['V1', V1]] as const) g['agotado|' + JSON.stringify(p) + '|' + na] = J(L.agotado(p, a));
  for (const t of TEXTOS_I) {
    g['pideCat|' + t] = L.pideCat(t);
    g['rol|' + t] = L.rol(K.vcNorm(t));
    for (const [nc, v] of [['V1', V1], ['V8', V8], ['V2CAT', V2CAT], ['VACIO', [] as V[]]] as const) {
      g['faltan|' + nc + '|' + t] = J(L.faltan(t, v));
      for (const [nf, f] of FICHAS.entries()) g['intencion|' + nc + '|' + nf + '|' + t] = J(L.intencion(t, v, f, AGOTADOS));
      g['intencionSinAgotados|' + nc + '|' + t] = J(L.intencion(t, v, {}, []));
    }
  }
  return g;
}
const LADO_COMUN: Lados = {
  puntuar: cz['puntuar']!, fijar: cz['fijarPieza']!, agregar: cz['agregarPorOrden']!, nombradas: cz['nombradas']!, asiente: cz['asiente']!, ordinal: cz['ordinalDe']!, cual: cz['preguntaCual']!, ids: cz['idsCoincidencias']!, coinc: cz['coincidencias']!, selec: cz['seleccion']!,
  ofrecidos: cz['idsOfrecidos']!, texto: cz['textoDeCoincidencias']!, idNombre: (f, t) => cz['idPorNombreExacto']!(f, t), agotado: cz['agotadoNombrado']!, pideCat: icx['pideCatalogo']!, textoCat: icx['textoCategorias']!, fija: icx['preguntaFija']!, intencion: icx['intencion']!, faltan: icx['faltanDe']!, rol: rolHumano,
};

if (GRABAR) {
  // Solo con GRABAR_E4=1: las `bm*` originales (las mismas RUTAS de `septima-ronda.test.ts`, más las piezas comunes que `vxIntencionCatalogo` llama).
  const RUTAS = [
    'Flujos/src/modulos/venta-digital/cobro.js', 'Flujos/src/modulos/venta-digital/diferencias.js', 'Flujos/src/modulos/pedidos/comprobante-diferencias.js', 'Flujos/src/modulos/venta-digital/avisos.js', 'Flujos/src/modulos/venta-digital/conversacion.js', 'Flujos/src/modulos/venta-digital/carrito.js', 'Flujos/src/modulos/venta-digital/catalogo-externo.js',
    'Flujos/src/core/sin-agente/mensajes.js', 'Flujos/src/core/texto/filtro-redaccion.js', 'Flujos/src/core/texto/negativa-sin-respaldo.js', 'Flujos/src/core/texto/filtro-redaccion-opciones.js', 'Flujos/src/modulos/venta-digital/texto-del-modelo.js', 'Flujos/src/core/texto/identidad.js', 'Flujos/src/modulos/pedidos/confirmar-pedido.js', 'Flujos/src/modulos/productos/palabra-tolerante.js', 'Flujos/src/core/texto/utilidades-de-texto.js', 'Flujos/src/core/texto/celular.js', 'Flujos/src/modulos/venta-digital/montos-del-texto.js', 'Flujos/src/modulos/pedidos/pedido-con-qr-abierto.js', 'Flujos/src/modulos/pedidos/destino-unico.js', 'Flujos/src/modulos/catalogo-web/moneda-del-carrito.js', 'Flujos/src/modulos/pedidos/envio.js', 'Flujos/src/core/conversacion/respuesta-coherente.js', 'Flujos/src/modulos/pedidos/consultas-del-cliente.js', 'Flujos/clientes/casa-bermejo/src/lib/externo-base.js', 'Flujos/clientes/casa-bermejo/src/lib/externo-motor.js', 'Flujos/clientes/casa-bermejo/src/lib/externo-pedido.js', 'Flujos/clientes/casa-bermejo/src/lib/externo-resolver.js', 'Flujos/clientes/casa-bermejo/src/lib/externo-modelo.js', 'Flujos/src/modulos/venta-digital/nodos/_comun.js', 'Flujos/src/core/texto/frase.js', 'Flujos/src/modulos/venta-digital/datos-del-comercio.js',
    'Flujos/src/core/texto/parrafos.js', 'Flujos/src/modulos/productos/lista-de-catalogo.js', 'Flujos/src/modulos/productos/intencion-de-catalogo.js', 'Flujos/src/modulos/productos/intencion-de-catalogo-opciones.js',
  ];
  describe('GRABAR_E4=1: se graba el golden con las `bm*` originales', () => {
    it('graba c.golden.json', () => {
      const nombres = ['vxPuntuarCoincidencias', 'vxFijarPieza', 'vxAgregarPorOrden', 'vxNombradas', 'vxAsiente', 'vxOrdinalDe', 'vxPreguntaCual', 'vxIdsCoincidencias', 'vxCoincidencias', 'vxSeleccionCoincidencias', 'vxIdsOfrecidos', 'vxTextoDeCoincidencias', 'vxIdPorNombreExacto', 'vxFilasDeLista', 'vxAgotadoNombrado', 'vxPideCatalogo', 'vxTextoCategorias', 'vxPreguntaFija', 'vxIntencionCatalogo', 'vxCatFaltanDe', 'vxRolHumano'];
      const B = cargarFuenteConDatos<Record<string, Fn>>(RUTAS, nombres);
      const filas = B['vxFilasDeLista']!('departamento');
      const L: Lados = { puntuar: B['vxPuntuarCoincidencias']!, fijar: B['vxFijarPieza']!, agregar: B['vxAgregarPorOrden']!, nombradas: B['vxNombradas']!, asiente: B['vxAsiente']!, ordinal: B['vxOrdinalDe']!, cual: B['vxPreguntaCual']!, ids: B['vxIdsCoincidencias']!, coinc: B['vxCoincidencias']!, selec: B['vxSeleccionCoincidencias']!, ofrecidos: B['vxIdsOfrecidos']!, texto: B['vxTextoDeCoincidencias']!, idNombre: (_f, t) => B['vxIdPorNombreExacto']!('departamento', t), agotado: B['vxAgotadoNombrado']!, pideCat: B['vxPideCatalogo']!, textoCat: B['vxTextoCategorias']!, fija: B['vxPreguntaFija']!, intencion: B['vxIntencionCatalogo']!, faltan: B['vxCatFaltanDe']!, rol: B['vxRolHumano']! };
      writeFileSync(GOLDEN, JSON.stringify({ filas: J(filas), salidas: calcular(L, filas) }, null, 1) + '\n');
      expect(Object.keys(calcular(L, filas)).length).toBeGreaterThan(1000);
    });
  });
}

const golden = (GRABAR ? { filas: null, salidas: {} } : JSON.parse(readFileSync(GOLDEN, 'utf8'))) as { filas: unknown; salidas: Record<string, unknown> };
/** El texto del caso (la clave es `clase|catálogo|texto`) pide un tamaño en pulgadas: diferencia DECLARADA frente al golden (ver la prueba «DECLARADA» de abajo). */
const PULGADAS_DECLARADA = (clave: string): boolean => /^(?:puntuar|puntuarSinTope|nombradas)\|/.test(clave) && /(?:^|[^\d.,])\d{2,3}\s*(?:"|''|pulgadas?\b|pulg\b|plg\b)/i.test(clave.split('|').slice(2).join('|'));
/** Diferencia DECLARADA (30/12/2026, «nunca anotar una marca o un modelo que la pieza no es»): el texto nombra una heladera, un aire o un microondas y la pieza propuesta no lo es; no se anota. SOLO estos casos, con lo que queda. */
const NO_ES_ESO = ['quiero una heladera', 'aire de 18 btu', 'el aire normal 18 btu', 'quiero un aire en Buenos Aires', 'microondas 700'];
const DECLARADAS: Record<string, string[]> = Object.fromEntries([
  ...['V8', 'V1CAT', 'V2CAT', 'SIN_AREA'].flatMap((c) => NO_ES_ESO.map((t) => [`fijar|${c}|${t}`, []] as [string, string[]])),
  ...NO_ES_ESO.map((t) => [`fijarConAntes|V8|${t}`, ['p0']] as [string, string[]]),
  ...NO_ES_ESO.map((t) => [`fijarConAntes|V2CAT|${t}`, ['a1']] as [string, string[]]),
  // «dos lavadoras»: la pieza propuesta es «ARTICULO DOS» (coincide solo por el número).
  ['fijar|V8|agrega dos lavadoras', []], ['fijarConAntes|V8|agrega dos lavadoras', ['p0']], ['agregar|V8|agrega dos lavadoras', []],
]);
const ids = (x: unknown): string[] => (Array.isArray(x) ? x : ((x as { lineas?: unknown[] } | null)?.lineas ?? [])).map((l) => (l as { id: string }).id);
const esLaDeclarada = (clave: string, ahora: unknown): boolean => Object.hasOwn(DECLARADAS, clave) && JSON.stringify(ids(ahora)) === JSON.stringify(DECLARADAS[clave]);
describe.skipIf(GRABAR)('C. equivalencia con las `bm*` originales (golden grabado con GRABAR_E4=1)', () => {
  const nuevo = GRABAR ? {} : calcular(LADO_COMUN, golden.filas);
  it('control: el golden es grande y trae resultados de todas las clases (si no, la igualdad pasaría en vacío)', () => {
    const claves = Object.keys(golden.salidas);
    expect(claves.length).toBeGreaterThan(1000);
    for (const pref of ['puntuar|', 'fijar|', 'agregar|', 'nombradas|', 'texto|', 'textoCat|', 'idNombre|', 'agotado|', 'intencion|', 'faltan|', 'pideCat|', 'cual|', 'fija|']) expect(claves.some((c) => c.startsWith(pref)), pref).toBe(true);
    const intenciones = claves.filter((c) => c.startsWith('intencion|')).map((c) => golden.salidas[c] as { vista?: string } | null);
    for (const vista of ['enlace', 'categorias', 'categoria', 'sin_pieza']) expect(intenciones.some((i) => i !== null && i.vista === vista), vista).toBe(true);
    expect(intenciones.some((i) => i === null)).toBe(true);
    expect(claves.filter((c) => c.startsWith('texto|')).some((c) => /Tenemos estos modelos/.test(String(golden.salidas[c])))).toBe(true);
    expect(claves.filter((c) => c.startsWith('idNombre|')).some((c) => golden.salidas[c] !== '')).toBe(true);
  });
  it('las diferencias declaradas existen tal cual: ni una de más, ni una que ya no pase', () => {
    const vigentes = Object.keys(DECLARADAS).filter((c) => JSON.stringify(nuevo[c]) !== JSON.stringify(golden.salidas[c]) && esLaDeclarada(c, nuevo[c]));
    expect(vigentes.sort()).toEqual(Object.keys(DECLARADAS).sort());
  });
  it('mismas claves', () => expect(Object.keys(nuevo).sort()).toEqual(Object.keys(golden.salidas).sort()));
  for (const clase of ['puntuar|', 'puntuarSinTope|', 'fijar|', 'fijarConAntes|', 'agregar|', 'nombradas|', 'ids|', 'coinc|', 'selec|', 'ofrecidos|', 'texto|', 'textoCat|', 'asiente|', 'ordinal|', 'rol|', 'cual|', 'fija|', 'idNombre|', 'agotado|', 'pideCat|', 'faltan|', 'intencion|', 'intencionSinAgotados|']) {
    it(`${clase} idéntico al original en todos sus casos (salvo la diferencia DECLARADA de las pulgadas)`, () => {
      const distintos = Object.keys(golden.salidas).filter((c) => c.startsWith(clase) && JSON.stringify(nuevo[c]) !== JSON.stringify(golden.salidas[c]) && !PULGADAS_DECLARADA(c) && !esLaDeclarada(c, nuevo[c]));
      expect(distintos.slice(0, 5).map((c) => [c, nuevo[c], golden.salidas[c]])).toEqual([]);
    });
  }
  // DIFERENCIA DECLARADA (calidad del catálogo, autorizadoPor: Andres, orden del 19/12/2026 «Mientras hay las pruebas sigue mejorando la calidad de las respuestas»): con un tamaño en pulgadas pedido
  // («televisor samsung 12 pulgadas»), `puntuar` deja fuera las piezas cuyo nombre dice OTRO tamaño en pulgadas (`czTamanoCompatible`, `productos/coincidencias.js`). Por qué: «55 pulgadas» traía los de 32".
  // Lo que se exige de esos casos: el resultado nuevo es un SUBCONJUNTO del original (nada se inventa ni cambia de orden), y lo que sale es solo lo de otro tamaño.
  it('DECLARADA: con pulgadas pedidas, el resultado es el original sin las piezas de otro tamaño (subconjunto, mismo orden)', () => {
    const pulg = (t: string): number[] => [...String(t).matchAll(/(?:^|[^\d.,])(\d{2,3})\s*(?:"|''|pulgadas?\b|pulg\b|plg\b)/gi)].map((m) => Number(m[1]));
    const casos = Object.keys(golden.salidas).filter((c) => /^(?:puntuar|puntuarSinTope)\|/.test(c) && PULGADAS_DECLARADA(c) && JSON.stringify(nuevo[c]) !== JSON.stringify(golden.salidas[c]));
    expect(casos.length).toBeGreaterThan(0);
    for (const c of casos) {
      const viejo = (golden.salidas[c] ?? []) as { v: { id: string; nombre: string } }[];
      const ids = ((nuevo[c] ?? []) as { v: { id: string } }[]).map((x) => x.v.id);
      expect(ids, c).toEqual(viejo.map((x) => x.v.id).filter((id) => ids.includes(id)));
      const pedidas = pulg(c.split('|').slice(2).join('|'));
      for (const x of viejo.filter((y) => !ids.includes(y.v.id))) expect(pulg(x.v.nombre).length > 0 && !pulg(x.v.nombre).some((n) => pedidas.includes(n)), `${c}: ${x.v.nombre}`).toBe(true);
    }
  });
});

describe('C. valores literales escritos a mano (no dependen del golden)', () => {
  it('textos de coincidencias en usted y en tú, con viñetas y con remisión', () => {
    const v = V1.filter((x) => /^lavadoras/.test(x.id));
    const t = cz['textoDeCoincidencias']!('lavadora', v, 2, true) as string;
    expect(t.startsWith('Tenemos estos modelos:\n• LAVADORA ')).toBe(true);
    expect(t).toMatch(/ — Bs [\d.]+/);
    expect(t.endsWith('¿Cuál le interesa?')).toBe(true);
    expect((cz['textoDeCoincidencias']!('lavadora', v, 2, false) as string).endsWith('¿Cuál te interesa?')).toBe(true);
    expect(cz['textoDeCoincidencias']!('lavadora', v, 2) as string).toContain('¿Cuál le interesa?');
    expect(cz['textoDeCoincidencias']!('cocina industrial', V1, 1, false)).toBe('Tenemos COCINA INDUSTRIAL a ARS 1.200. ¿Te interesa?');
  });
  it('la pregunta fija y las categorías por trato', () => {
    expect(icx['preguntaFija']!({ base: { tratamiento: 'usted' } })).toBe('¿Qué producto busca?');
    expect(icx['preguntaFija']!({ base: { tratamiento: 'tu' } })).toBe('¿Qué producto buscas?');
    expect(cz['preguntaCual']!({ base: { tratamiento: 'usted' } })).toBe('¿Cuál de ellas le interesa?');
    expect(cz['preguntaCual']!({})).toBe('¿Cuál de ellas te interesa?');
    expect(icx['textoCategorias']!({ vendibles: V2CAT })).toBe('Tenemos productos de Luces y Muebles. ¿Qué producto buscas?');
    expect(icx['textoCategorias']!({ vendibles: V1CAT, base: { tratamiento: 'usted' } })).toBe('Tenemos productos de Luces. ¿Qué producto busca?');
    expect(icx['textoCategorias']!({ vendibles: V8 })).toBe('Tenemos productos de Categoria uno, Categoria dos, Categoria tres, Categoria cuatro, Categoria cinco, Categoria seis y otras categorías. ¿Qué producto buscas?');
    expect(icx['textoCategorias']!({ vendibles: [] })).toBe('¿Qué producto buscas?');
  });
  it('ids y orden: «Santa Cruz» exacto sí, «vivo cerca de Santa Cruz» no', () => {
    const filas = [{ id: 'SC', title: 'Santa Cruz' }, { id: 'LP', title: 'La Paz' }];
    expect(cz['idPorNombreExacto']!(filas, 'santa cruz')).toBe('SC');
    expect(cz['idPorNombreExacto']!(filas, 'vivo cerca de Santa Cruz')).toBe('');
    expect(cz['idPorNombreExacto']!(filas, '')).toBe('');
    expect(cz['ordinalDe']!('la segunda')).toBe(1);
    expect(cz['asiente']!('sí, deme dos')).toBe(true);
    expect(cz['asiente']!('sí, deme dos?')).toBe(false);
  });
  it('la regla de pedir catálogo con la opción externa y con ella apagada', () => {
    expect(icx['pideCatalogo']!('¿Qué venden?')).toBe(true);
    expect(icx['pideCatalogo']!('quiero una heladera')).toBe(false);
  });
});
