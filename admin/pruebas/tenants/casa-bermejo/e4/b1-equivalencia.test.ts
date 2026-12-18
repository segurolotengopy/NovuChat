/**
 * EQUIVALENCIA de la pieza B1 de la etapa E4 (`catalogo-externo-complemento.js`, prefijo `cx`) contra las `bm*` de Casa Bermejo que reemplaza:
 * `vxRespuestaHttp`, `vxCatalogo`, `vxAgotados`, `vxEnlaceCatalogo`, `vxAlertasDe`, `vxAlertaCatalogoLibre` y `vxAnotarAlerta`
 * (`bm-venta.js:25-54`, `:806-816` y `:1414-1432`; `bm.js:69-76`).
 *
 * `b1.golden.json` se grabó UNA sola vez con las `bm*` de `origin/main` 8ef54c7b (`GRABAR_E4=1`); en el CI solo se lee, y la pieza nueva debe dar EXACTAMENTE lo mismo, caso por caso.
 * Además hay valores LITERALES escritos a mano: el golden dice «igual que antes», no «correcto». Los datos (`enlacesAjenos`, `alertasCatalogo`, `claveFicha`) salen de `e4/b1.datos.json` y de `config-base.json`.
 * Mensajes por conversación: 0.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cargarFuenteConDatos, configBaseDeLosDatos } from '../datos-del-comercio';

const R = 'Flujos/src/';
const RUTAS = [
  `${R}modulos/venta-digital/cobro.js`, `${R}modulos/venta-digital/diferencias.js`, `${R}modulos/pedidos/comprobante-diferencias.js`, `${R}modulos/venta-digital/avisos.js`, `${R}modulos/venta-digital/conversacion.js`, `${R}modulos/venta-digital/carrito.js`, `${R}modulos/venta-digital/catalogo-externo.js`,
  `${R}core/sin-agente/mensajes.js`, `${R}core/texto/filtro-redaccion.js`, `${R}core/texto/negativa-sin-respaldo.js`, `${R}core/texto/filtro-redaccion-opciones.js`, `${R}modulos/venta-digital/texto-del-modelo.js`, `${R}core/texto/identidad.js`, `${R}modulos/pedidos/confirmar-pedido.js`, `${R}modulos/productos/palabra-tolerante.js`, `${R}core/texto/utilidades-de-texto.js`, `${R}core/texto/celular.js`, `${R}modulos/venta-digital/montos-del-texto.js`, `${R}modulos/pedidos/pedido-con-qr-abierto.js`, `${R}modulos/pedidos/destino-unico.js`, `${R}modulos/catalogo-web/moneda-del-carrito.js`, `${R}modulos/pedidos/envio.js`, `${R}core/conversacion/respuesta-coherente.js`, `${R}modulos/pedidos/consultas-del-cliente.js`,
  `${R}modulos/venta-digital/nodos/_comun.js`, // (E4, integración: las bm* ya no existen; el golden se grabó con ellas y en el CI solo se lee)
  `${R}core/texto/frase.js`, `${R}modulos/venta-digital/datos-del-comercio.js`,
  `${R}modulos/catalogo-web/boton-del-catalogo.js`, `${R}modulos/venta-digital/catalogo-externo-complemento.js`,
];
type Fn = (...a: unknown[]) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
const NOMBRES = [
  'cxRespuestaHttp', 'cxCatalogo', 'cxAgotados', 'cxEnlaceCatalogo', 'cxAlertasDe', 'cxAlertaLibre', 'cxAnotarAlerta', 'cxClaveAlertas', 'CX_VENTANA_ALERTA_MS'];
const M = cargarFuenteConDatos<Record<string, unknown>>(RUTAS, NOMBRES);
const f = (n: string): Fn => { if (!(n in M)) throw new Error(`«${n}» ya no existe: era una bm* de Casa Bermejo, solo se cargaba al grabar el golden`); return M[n] as Fn; };

const GOLDEN = new URL('./b1.golden.json', import.meta.url);
// El fragmento b1.datos.json ya está unido en `config-base.json` (E4, integración).
const DATOS = JSON.parse(readFileSync(new URL('../../../../scripts/datos/casa-bermejo/config-base.json', import.meta.url), 'utf8')) as { catalogoExterno: { enlacesAjenos: string[] } };
const CONFIG = configBaseDeLosDatos();
const CAUSAS = JSON.parse(CONFIG['alertasCatalogo']!) as Record<string, string>;
const CLAVE = (JSON.parse(CONFIG['ficha']!) as { claveFicha: string }).claveFicha;
const AJENOS = DATOS.catalogoExterno.enlacesAjenos;

const T = Date.parse('2026-12-01T12:00:00Z');
const H = 60 * 60 * 1000;
const iso = (ms: number) => new Date(ms).toISOString();
const item = (id: string, extra: Record<string, unknown> = {}) => ({ id, nombre: `Pieza ${id}`, area: 'Área uno', descripcion: 'Detalle', precio: 10, precioCentavos: 1000, moneda: 'BOB', activo: true, disponible: true, stock: 5, ...extra });
const cuerpo = (items: unknown[], extra: Record<string, unknown> = {}) => ({ version: 1, mercado: 'BO', moneda: 'BOB', generadoEn: iso(T - H), cotizacion: { estado: 'vigente' }, items, ...extra });
const ok = (items: unknown[], extra: Record<string, unknown> = {}) => ({ statusCode: 200, body: cuerpo(items, extra) });
const ITEMS = [item('p-uno', { foto: 'https://fotos.ejemplo.test/a.jpg' }), item('p-dos', { disponible: false }), item('p-tres', { stock: 0 }), item('p-cuatro', { nombre: 'Pago acreditado', disponible: false }), item('p-cinco', { nombre: 'Pieza «grande»', disponible: false, area: 'Área dos' }), item('p-seis', { id: 'p-seis', nombre: '' , disponible: false }), { nombre: 'Sin id', disponible: false }, 'basura', item('p-uno')];
const ITEMS_LIMPIOS = [item('p-uno', { foto: 'https://fotos.ejemplo.test/a.jpg' }), item('p-dos', { disponible: false }), item('p-tres', { stock: 0 }), item('p-cinco', { nombre: 'Pieza «grande»', disponible: false, area: 'Área dos' })];

interface Caso { id: string; viejo: () => unknown; nuevo: () => unknown }
const CASOS: Caso[] = [];
const caso = (id: string, viejo: () => unknown, nuevo: () => unknown) => CASOS.push({ id, viejo, nuevo });

// Respuestas HTTP.
const RESPUESTAS: Record<string, unknown> = {
  ok: ok(ITEMS_LIMPIOS),
  okConBasura: ok(ITEMS),
  okTexto: { statusCode: 200, body: JSON.stringify(cuerpo(ITEMS_LIMPIOS)) },
  okStatusClave: { status: 200, body: cuerpo(ITEMS_LIMPIOS) },
  textoRoto: { statusCode: 200, body: '{no es json' },
  s401: { statusCode: 401, body: {} }, s404: { statusCode: 404, body: {} }, s429: { statusCode: 429, body: {} }, s400: { statusCode: 400, body: {} }, s503: { statusCode: 503, body: {} }, s500: { statusCode: 500, body: cuerpo(ITEMS_LIMPIOS) },
  statusTexto: { statusCode: '200', body: cuerpo(ITEMS_LIMPIOS) },
  vacia: ok([]), sinItems: { statusCode: 200, body: { version: 1 } }, version2: ok(ITEMS_LIMPIOS, { version: 2 }), monedaDistinta: ok(ITEMS_LIMPIOS, { moneda: 'ARS' }),
  cotizacionVieja: ok(ITEMS_LIMPIOS, { cotizacion: { estado: 'ultimo_verificado' } }),
  generado24h: ok(ITEMS_LIMPIOS, { generadoEn: iso(T - 24 * H) }), generado24hMas1: ok(ITEMS_LIMPIOS, { generadoEn: iso(T - 24 * H - 1) }), generadoFuturo5: ok(ITEMS_LIMPIOS, { generadoEn: iso(T + 5 * 60 * 1000) }), generadoFuturo5Mas1: ok(ITEMS_LIMPIOS, { generadoEn: iso(T + 5 * 60 * 1000 + 1) }),
  sinZona: ok(ITEMS_LIMPIOS, { generadoEn: '2026-12-01T11:00:00' }),
  repetidos: ok([item('p-uno'), item('p-uno'), item('p-dos')]),
  null: null, texto: 'x', numero: 5,
};
const HOSTS: unknown[] = ['', 'fotos.ejemplo.test', 'otro.test, fotos.ejemplo.test', 'REEMPLAZAR_HOST', 'a.test;fotos.ejemplo.test fotos2.test'];
for (const [n, r] of Object.entries(RESPUESTAS)) {
  for (const mercado of ['BO', 'AR', 'XX']) {
    for (const [i, h] of HOSTS.entries()) {
      for (const [m, ahora] of [['t', T], ['cero', 0], ['frac', 1.5]] as const) {
        caso(`catalogo|${n}|${mercado}|h${i}|${m}`, () => f('vxCatalogo')(r, ahora, { hostsFoto: h }, mercado), () => f('cxCatalogo')(r, ahora, h, mercado));
      }
    }
  }
  caso(`http|${n}`, () => f('vxRespuestaHttp')(r), () => f('cxRespuestaHttp')(r));
  const vend = [{ id: 'p-uno' }];
  caso(`agotados|${n}|sinVendibles`, () => f('vxAgotados')(r, []), () => f('cxAgotados')(r, []));
  caso(`agotados|${n}|conVendibles`, () => f('vxAgotados')(r, vend), () => f('cxAgotados')(r, vend));
  caso(`agotados|${n}|vendiblesNoLista`, () => f('vxAgotados')(r, undefined), () => f('cxAgotados')(r, undefined));
}
caso('baseHostsFotoNoTexto', () => f('vxCatalogo')(RESPUESTAS['ok'], T, { hostsFoto: 5 }, 'BO'), () => f('cxCatalogo')(RESPUESTAS['ok'], T, 5, 'BO'));
caso('baseNula', () => f('vxCatalogo')(RESPUESTAS['ok'], T, null, 'BO'), () => f('cxCatalogo')(RESPUESTAS['ok'], T, undefined, 'BO'));

// Enlace del catálogo.
const DIRS = ['https://catalogo.ejemplo.test/lista', '  https://catalogo.ejemplo.test/lista  ', 'http://catalogo.ejemplo.test', 'https://WEGIC.ejemplo.test/x', 'https://x.test/wegic', 'https://x.test/WeGiC', '', 'sin esquema', undefined, null, 5, 'https://x.test/' + 'a'.repeat(500), 'https://x.test/a b'];
const PANELES: unknown[] = [null, undefined, { ok: false }, { ok: true, cuerpo: {} }, { ok: true, cuerpo: { catalogoWeb: { activo: true, enlace: 'https://panel.ejemplo.test/x' } } }, { ok: true, cuerpo: { catalogoWeb: { activo: false, enlace: 'https://panel.ejemplo.test/x' } } }, { ok: true, cuerpo: { catalogoWeb: { activo: true, enlace: 'https://panel.wegic.test/x' } } }, { ok: true, cuerpo: { catalogoWeb: { activo: true, enlace: 5 } } }, { ok: true, cuerpo: { catalogoWeb: [] } }];
for (const [i, d] of DIRS.entries()) {
  for (const [j, p] of PANELES.entries()) {
    caso(`enlace|d${i}|p${j}`, () => f('vxEnlaceCatalogo')({ enlaceCatalogo: d }, p), () => f('cxEnlaceCatalogo')(d, p, AJENOS));
  }
}
caso('enlace|baseNula', () => f('vxEnlaceCatalogo')(null, PANELES[4]), () => f('cxEnlaceCatalogo')(undefined, PANELES[4], AJENOS));

// Alertas: clave hermana, lectura, ventana de 6 h y anotación.
const CLAVE_A = `${CLAVE}Alertas`;
const CAUSA = Object.keys(CAUSAS)[0]!;
const OTRA = Object.keys(CAUSAS)[1]!;
const SDS: Record<string, unknown> = {
  vacio: {}, nulo: null, texto: 'x', fichas: { [CLAVE]: { a: 1 } },
  conMarca: { [CLAVE_A]: { [CAUSA]: T } }, dos: { [CLAVE_A]: { [CAUSA]: T, [OTRA]: T - 1 } },
  desconocida: { [CLAVE_A]: { inventada: T, [CAUSA]: T } }, negativa: { [CLAVE_A]: { [CAUSA]: -5 } }, decimal: { [CLAVE_A]: { [CAUSA]: 1.5 } }, texto2: { [CLAVE_A]: { [CAUSA]: '5' } }, arreglo: { [CLAVE_A]: [T] }, nula: { [CLAVE_A]: null }, heredada: { [CLAVE_A]: Object.create({ [CAUSA]: T }) },
};
const copia = <V>(v: V): V => (v === undefined ? v : (JSON.parse(JSON.stringify(v)) as V));
for (const [n, sd] of Object.entries(SDS)) {
  caso(`alertasDe|${n}`, () => f('vxAlertasDe')(sd), () => f('cxAlertasDe')(sd, CLAVE, CAUSAS));
  for (const [m, ahora] of [['t', T], ['mas1', T + 1], ['menos1', T - 1], ['cero', 0]] as const) {
    for (const motivo of [...Object.keys(CAUSAS), 'inventada', 'toString', '', 5, undefined]) {
      caso(`anotar|${n}|${m}|${String(motivo)}`, () => { const x = copia(sd); f('vxAnotarAlerta')(x, motivo, ahora); return x; }, () => { const x = copia(sd); f('cxAnotarAlerta')(x, CLAVE, motivo, ahora, CAUSAS); return x; });
    }
  }
}
for (const marca of [undefined, 0, -1, 1, T, T - 6 * H, T - 6 * H + 1, T - 6 * H - 1, T + 1, T + 6 * H]) {
  for (const motivo of [...Object.keys(CAUSAS), 'inventada', 'toString', 5, undefined]) {
    for (const [m, ahora] of [['t', T], ['borde-', T - 1]] as const) {
      const al = marca === undefined ? {} : { [CAUSA]: marca };
      caso(`libre|${String(marca)}|${String(motivo)}|${m}`, () => f('vxAlertaCatalogoLibre')(al, motivo, ahora), () => f('cxAlertaLibre')(al, motivo, ahora, CAUSAS));
    }
  }
}
caso('libre|alertasNulas', () => f('vxAlertaCatalogoLibre')(null, CAUSA, T), () => f('cxAlertaLibre')(null, CAUSA, T, CAUSAS));
caso('clave', () => f('vxClaveAlertas')(), () => f('cxClaveAlertas')(CLAVE));
caso('ventana', () => f('VX_VENTANA_ALERTA_CATALOGO_MS'), () => f('CX_VENTANA_ALERTA_MS'));

// `undefined` no existe en JSON: se compara y se guarda la forma JSON de cada salida.
const forma = (v: unknown): unknown => (v === undefined ? '«undefined»' : JSON.parse(JSON.stringify(v)));

describe('B1 (catálogo externo): la pieza nueva da exactamente lo mismo que las bm* de antes', () => {
  if (process.env['GRABAR_E4'] === '1') {
    it('graba el golden con las bm* (solo a propósito, una vez)', () => {
      const g: Record<string, unknown> = {};
      for (const c of CASOS) g[c.id] = forma(c.viejo());
      writeFileSync(GOLDEN, JSON.stringify(g, null, 1) + '\n');
      expect(Object.keys(g).length).toBe(CASOS.length);
    });
    return;
  }
  const golden = existsSync(GOLDEN) ? (JSON.parse(readFileSync(GOLDEN, 'utf8')) as Record<string, unknown>) : null;
  it('hay golden y cubre todos los casos', () => {
    expect(golden, 'falta b1.golden.json: grabarlo con GRABAR_E4=1').not.toBeNull();
    expect(Object.keys(golden!).sort()).toEqual(CASOS.map((c) => c.id).sort());
  });
  it('los casos no son triviales (hay respuestas ok y pases, enlaces y alertas)', () => {
    const v = Object.values(golden!).map((x) => JSON.stringify(x));
    expect(v.some((x) => x.includes('"ok":true'))).toBe(true);
    expect(v.some((x) => x.includes('"pase":true'))).toBe(true);
    // Con expresión anclada a la comilla del JSON (no un includes de URL, que CodeQL toma por saneo de URL).
    expect(v.some((x) => /"https:\/\/catalogo\.ejemplo\.test\/lista/.test(x))).toBe(true);
    expect(CASOS.length).toBeGreaterThan(1500);
  });
  for (const c of CASOS) {
    it(c.id, () => { expect(forma(c.nuevo())).toEqual(golden![c.id]); });
  }
});

describe('B1: valores literales (escritos a mano; el golden dice «igual», estos dicen «correcto»)', () => {
  const lista = (r: unknown) => (f('cxCatalogo')(r, T, 'fotos.ejemplo.test', 'BO') as { vendibles?: { id: string }[] }).vendibles?.map((v) => v.id);
  it('lo vendible y lo agotado', () => {
    expect(lista(RESPUESTAS['ok'])).toEqual(['p-uno']);
    expect(f('cxAgotados')(RESPUESTAS['ok'], [{ id: 'p-uno' }]).map((a: { id: string }) => a.id)).toEqual(['p-dos', 'p-tres', 'p-cinco']);
  });
  it('el borde de las 24 h de la cotización: exacto sirve, un milisegundo más no', () => {
    expect(lista(RESPUESTAS['generado24h'])).toEqual(['p-uno']);
    expect(f('cxCatalogo')(RESPUESTAS['generado24hMas1'], T, '', 'BO')).toMatchObject({ ok: false, motivo: 'cotizacion_vencida' });
  });
  it('el enlace ajeno del dato nunca sale', () => {
    expect(f('cxEnlaceCatalogo')('https://x.test/wegic', null, AJENOS)).toBe('');
    expect(f('cxEnlaceCatalogo')('https://x.test/lista', null, AJENOS)).toBe('https://x.test/lista');
  });
  it('la ventana de 6 h y sus bordes', () => {
    expect(f('CX_VENTANA_ALERTA_MS')).toBe(6 * H);
    expect(f('cxAlertaLibre')({ [CAUSA]: T - 6 * H + 1 }, CAUSA, T, CAUSAS)).toBe(false);
    expect(f('cxAlertaLibre')({ [CAUSA]: T - 6 * H }, CAUSA, T, CAUSAS)).toBe(true);
    expect(f('cxAlertaLibre')({}, 'inventada', T, CAUSAS)).toBe(false);
    expect(f('cxClaveAlertas')(CLAVE)).toBe(`${CLAVE}Alertas`);
  });
});
