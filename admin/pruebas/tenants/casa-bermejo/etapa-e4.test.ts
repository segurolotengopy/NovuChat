/**
 * CASA BERMEJO · ETAPA E4 (16/12/2026): ocho piezas comunes nuevas (D, E, C, B1, B2, A2, A1 y F) reemplazan lo que `bm*` hacía por su cuenta.
 * La barrera de punta a punta es `paridad.test.ts` (0 diferencias nuevas) y la equivalencia de cada pieza contra su golden está en `e4/*-equivalencia.test.ts`.
 * Esta suite cubre lo que esas no miran: el ORDEN del manifiesto, que `bm*.js` ya no declara lo que pasó a las piezas (con la copia de ANTES como contraprueba) y que los datos nuevos están en «Config base».
 * Mensajes por conversación: 0.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { RUTAS_PROPIAS_E3, RUTAS_RELATIVAS_E4 } from './librerias-comunes-e3';

const AQUI = dirname(fileURLToPath(import.meta.url));
const CARPETA = join(AQUI, '../../../../Flujos/clientes/casa-bermejo');
const ANTES = join(AQUI, '../../fixtures/casa-bermejo-e3-antes');
const leer = (r: string): string => readFileSync(r, 'utf8');
const { CONFIG } = (await import(join(CARPETA, 'construir.mjs'))) as { CONFIG: { librerias: string[] } };
const DATOS_DEL_TENANT = (/datosDelTenant: \[([^\]]*)\]/.exec(leer(join(CARPETA, 'construir.mjs')))?.[1] ?? '').split(',').map((x) => x.trim().replace(/'/g, '')).filter((x) => x !== '');
const alManifiesto = (r: string): string => r.replace('../src/', '../../src/');

describe('E4 · el orden de las rutas del manifiesto', () => {
  it('las piezas de E4 van seguidas, en el orden fijado, justo antes de las 7 de E3 y de `src/lib/externo-base.js`', () => {
    const lista = CONFIG.librerias;
    const i = lista.indexOf('src/lib/externo-base.js');
    const desde = i - RUTAS_PROPIAS_E3.length - RUTAS_RELATIVAS_E4.length;
    expect(desde).toBeGreaterThan(0);
    expect(lista.slice(desde, i - RUTAS_PROPIAS_E3.length)).toEqual(RUTAS_RELATIVAS_E4.map(alManifiesto));
  });
  it('negada: una pieza de E4 fuera de su lugar rompe el orden esperado', () => {
    const lista = CONFIG.librerias.slice();
    const a = lista.indexOf(alManifiesto(RUTAS_RELATIVAS_E4[0]!));
    const b = lista.indexOf(alManifiesto(RUTAS_RELATIVAS_E4[1]!));
    [lista[a], lista[b]] = [lista[b]!, lista[a]!];
    const i = lista.indexOf('src/lib/externo-base.js');
    const desde = i - RUTAS_PROPIAS_E3.length - RUTAS_RELATIVAS_E4.length;
    expect(lista.slice(desde, i - RUTAS_PROPIAS_E3.length)).not.toEqual(RUTAS_RELATIVAS_E4.map(alManifiesto));
  });
  it('los datos nuevos de las piezas son datos del comercio declarados en el manifiesto', () => {
    for (const clave of ['catalogoExterno', 'nombreYDocumento', 'entregaPorPasos']) expect(DATOS_DEL_TENANT, clave).toContain(clave);
  });
});

describe('E4 · los datos de las piezas están en la «Config base» del comercio', () => {
  const datos = JSON.parse(leer(join(AQUI, '../../../scripts/datos/casa-bermejo/config-base.json'))) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  it('catalogoExterno (sinónimos y enlaces ajenos), nombreYDocumento (rótulos) y entregaPorPasos (pasos, etiquetas, modos, títulos y lista)', () => {
    expect(Object.keys(datos['catalogoExterno'])).toEqual(expect.arrayContaining(['sinonimos', 'enlacesAjenos']));
    expect(datos['nombreYDocumento']['rotulos'].length).toBeGreaterThan(0);
    for (const k of ['pasos', 'etiquetas', 'modosPorOmision', 'titulos', 'listas']) expect(datos['entregaPorPasos'][k], k).toBeDefined();
  });
  it('las frases de las piezas (tienda, alias, coincidencias, sitio, entrega, procedimiento y tras derivar) existen en tuteo y en usted donde son un par', () => {
    const frases = Object.keys(datos['frases'] as Record<string, string>);
    for (const prefijo of ['tienda', 'alias', 'coincidencias', 'avisoSitio', 'entregaPregunta', 'procedimiento', 'trasDerivar']) expect(frases.some((k) => k.startsWith(prefijo)), prefijo).toBe(true);
    for (const k of frases.filter((x) => /Tu$/.test(x))) expect(frases, `${k} sin su par «Usted»`).toContain(k.replace(/Tu$/, 'Usted'));
  });
  it('negada: ningún fragmento `e4/*.datos.json` queda sin unir (los datos viven en un solo lugar)', () => {
    for (const f of ['d', 'e', 'c', 'b1', 'b2', 'a', 'a2', 'f']) expect(() => readFileSync(join(AQUI, 'e4', `${f}.datos.json`), 'utf8'), f).toThrow();
  });
});

describe('E4 · negada: `bm*.js` ya no declaran lo que pasó a las piezas comunes', () => {
  const nuevo = leer(join(CARPETA, 'src/lib/externo-base.js')) + '\n' + ['motor', 'pedido', 'resolver', 'modelo'].map((x) => leer(join(CARPETA, `src/lib/externo-${x}.js`))).join('\n');
  const viejo = leer(join(ANTES, 'bm.js')) + '\n' + leer(join(ANTES, 'bm-venta.js'));
  const BORRADAS = [
    // D, E, C, B1, B2
    'VX_LEYENDA_SITIO', 'VX_CAT_ORDEN', 'vxLecturaAlias', 'vxRespuestaHttp', 'vxAgotados', 'vxNotaMostrable', 'VX_ENLACE_AJENO', 'VX_VENTANA_ALERTA_CATALOGO_MS',
    // A2
    'VX_NO_NOMBRE', 'VX_NO_NOMBRE_FUERTE', 'VX_NO_NOMBRE_COMUN', 'VX_NO_NOMBRE_INICIO', 'VX_NOMBRE_ENTRADAS', 'VX_NOMBRE_COLAS', 'VX_NOMBRE_PARTICULAS', 'VX_RE_CALIFICA_NUMERO', 'vxQuitarEntradas',
    // A1
    'VX_PASOS_ENTREGA', 'VX_MODOS_DEFECTO', 'VX_ID_ENTREGA_RETIRO', 'VX_ID_ENTREGA_ENVIO', 'VX_ID_CORREGIR', 'VX_TITULO_CORREGIR', 'VX_RE_ENVIO', 'VX_RE_RETIRO', 'VX_RE_DATO_PEDIDO', 'VX_RE_VERBO_PEDIR', 'vxModoDeLista',
    // F
    'VX_PROMETE_ENLACE', 'VX_NIEGA_CATALOGO', 'VX_NIEGA_EXISTENCIA', 'VX_AFIRMA_PRECIOS', 'VX_PORCENTAJE', 'VX_RE_HECHO_PASADO', 'VX_RE_DA_POR_HECHO', 'VX_RE_DATO_NO_SE_PIDE',
  ];
  for (const nombre of BORRADAS) {
    it(nombre, () => {
      const declara = new RegExp(`^(?:function\\s+${nombre}\\s*\\(|(?:const|let|var)\\s+${nombre}\\s*=)`, 'm');
      expect(viejo, 'la copia de ANTES sí la declaraba').toMatch(new RegExp(declara.source.split(nombre).join(nombre.replace(/^vx/, 'bm').replace(/^VX_/, 'BM_')), 'm'));
      expect(nuevo).not.toMatch(declara);
    });
  }
  it('las `bm*` que las pruebas y los nodos aún nombran siguen, y son envolturas de una línea de la pieza', () => {
    for (const [bm, pieza] of [['vxEsEnvio', 'vxEp.esEnvio'], ['vxNombreValido', 'vxNd.nombreValido'], ['vxNiegaCatalogo', 'dvNiegaCatalogo'], ['vxTextoProcedimiento', 'vxDv.textoProcedimiento'], ['vxFilasDeLista', 'vxEp.filasDeLista']] as const) {
      const linea = nuevo.split('\n').find((l) => new RegExp(`^function ${bm}\\(`).test(l));
      expect(linea, bm).toBeDefined();
      expect(linea!, bm).toContain(pieza);
      expect(linea!.trim().endsWith('}'), `${bm} en una sola línea`).toBe(true);
    }
  });
});
