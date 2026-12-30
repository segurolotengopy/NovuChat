/**
 * ETAPA 7a de la migración de Walisuma (03/12/2026): la librería propia (`wl.js` y `wl-venta.js`) sube al módulo `venta-digital` (`texto-de-venta.js` y `piezas-de-venta.js`) y los nombres de transición `wl*` desaparecen.
 *
 * META CERRADA (lo único que esta prueba exige; lo demás es de la 7b y la 7c):
 *   1. Ningún `\bwl[A-Z]`, `WL_` ni `@@wl-` en el código ni en los JSON de `Flujos/` (con su negada).
 *   2. La expresión de «Pedido confirmado» sale del dato `codigosDelPedido.prefijo`, no de una letra fija.
 *   3. `vdEnmascarar` es `ctEnmascarar(…, 'wal')` con el prefijo del dato (el NIT o el CI nunca llega crudo al modelo).
 *   4. El dato `redaccion` se valida y falla en voz alta.
 *   5. El texto de uso extendido que compara el flujo es el literal de core.
 *   6. Ninguna función ni constante se declara dos veces en un mismo nodo.
 *   7. Sin `modelo` en «Config base», «Decidir turno» lanza.
 * Cero cambios de conducta y cero mensajes por conversación agregados o quitados: lo prueban la red de paridad (`paridad.test.ts`) y las suites de la carpeta.
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { RAIZ_REPO, cargarFuente, leerFuentes } from '../../core/fuente-vm';
import { verificarIdentidad } from '../../../../Flujos/src/modulos/venta-digital/construir-venta.mjs';
import { configBaseDeLosDatos } from './datos-del-comercio';
import { PRODUCCION, PRUEBA } from './mundo';

const R = (ruta: string): string => join(RAIZ_REPO, ruta);
const clonar = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const DATOS = JSON.parse(readFileSync(R('admin/scripts/datos/walisuma/config-base.json'), 'utf8')) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const LIBS = [
  'Flujos/src/modulos/venta-digital/cobro.js', 'Flujos/src/modulos/venta-digital/diferencias.js', 'Flujos/src/modulos/venta-digital/avisos.js', 'Flujos/src/modulos/venta-digital/conversacion.js', 'Flujos/src/modulos/venta-digital/carrito.js',
  'Flujos/src/core/texto/niega-ia-normalizado.js', 'Flujos/src/core/texto/niega-ia-implicita.js', 'Flujos/src/core/texto/seguro.js', 'Flujos/src/core/texto/enmascarar.js', 'Flujos/src/core/conversacion/derivacion-texto.js', 'Flujos/src/core/texto/frase.js',
  'Flujos/src/modulos/pedidos/qr-del-pedido.js', 'Flujos/src/core/texto/filtro-redaccion.js', 'Flujos/src/core/texto/filtro-redaccion-opciones.js',
  'Flujos/src/modulos/pedidos/tiendas.js', 'Flujos/src/modulos/pedidos/entrega.js', 'Flujos/src/modulos/pedidos/envio.js', 'Flujos/src/modulos/pedidos/intencion-de-pedido.js', 'Flujos/src/modulos/pedidos/factura.js', 'Flujos/src/modulos/pedidos/comprobante-diferencias.js',
  'Flujos/src/modulos/pedidos/pedido-de-venta.js', 'Flujos/src/modulos/pedidos/aviso-del-pedido.js', 'Flujos/src/modulos/pedidos/pedido-del-carrito.js', 'Flujos/src/modulos/cobros/panel-de-cobro-y-comprobante.js',
  'Flujos/src/core/sin-agente/ficha-venta.js', 'Flujos/src/modulos/venta-digital/ficha.js', 'Flujos/src/modulos/venta-digital/motor.js', 'Flujos/src/modulos/venta-digital/voz-del-guion.js', 'Flujos/src/modulos/venta-digital/texto-de-venta.js', 'Flujos/src/modulos/venta-digital/piezas-de-venta.js',
];
/** Los datos del comercio como los escribe el armado (cada clave, como texto JSON), con la modificación de la prueba. */
function baseCon(cambio: (d: Record<string, any>) => void = () => undefined): Record<string, string> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const d = clonar(DATOS); cambio(d);
  return Object.fromEntries(Object.entries(d).map(([c, v]) => [c, JSON.stringify(v)]));
}
function cargar<T = Record<string, any>>(nombres: string[], base: Record<string, string> = configBaseDeLosDatos()): T { // eslint-disable-line @typescript-eslint/no-explicit-any
  const preludio = "function cnPrimero(nombre) { return nombre === 'Config base' ? __CONFIG_BASE__ : null; }";
  const contexto = Object.assign(Object.create(null) as Record<string, unknown>, { __CONFIG_BASE__: base });
  return vm.runInNewContext(`${preludio}\n${leerFuentes(LIBS.map(R))}\n({ ${nombres.join(', ')} });`, contexto) as T;
}

// ------------------------------------------------------------------------------------------------ 1. ningún nombre de transición
describe('7a · 1 · ningún nombre `wl*` ni `WL_*` ni marca `@@wl-` en `Flujos/` (código y JSON)', () => {
  const NOMBRE_WL = /\bwl[A-Z]|\bWL_|@@wl-/;
  const archivos = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.name === 'node_modules' ? [] : e.isDirectory() ? archivos(join(dir, e.name)) : /\.(js|mjs|json)$/.test(e.name) && !/\.local\.json$/.test(e.name) ? [join(dir, e.name)] : []));
  const FLUJOS = archivos(R('Flujos'));
  it('hay archivos que revisar, entre ellos los dos JSON de Walisuma', () => {
    expect(FLUJOS.length).toBeGreaterThan(100);
    expect(FLUJOS.some((f) => f.endsWith('clientes/walisuma/walisuma.json'))).toBe(true);
    expect(FLUJOS.some((f) => f.endsWith('clientes/walisuma/walisuma.prueba.json'))).toBe(true);
  });
  it('ningún archivo de `Flujos/` lleva uno', () => {
    const con = FLUJOS.filter((f) => NOMBRE_WL.test(readFileSync(f, 'utf8'))).map((f) => f.slice(RAIZ_REPO.length + 1));
    expect(con).toEqual([]);
  });
  it('NEGADO: el detector ve un nombre, una constante y una marca sembrados', () => {
    for (const t of ['const x = wlSeguro(t);', 'const WL_MODELO = 1;', "'@@wl-enmascarar@@'", 'function wlResolver(c) {}']) expect(t).toMatch(NOMBRE_WL);
    for (const t of ['const x = vdSeguro(t);', 'const VD_MODELO = 1;', "'@@vd-enmascarar@@'", 'const showlist = 1; // Wlan']) expect(t).not.toMatch(NOMBRE_WL);
  });
  it('NEGADO: un nombre sembrado en el código de un nodo de un JSON se delata', () => {
    const f = clonar(PRODUCCION);
    const n = f.nodes.find((x) => x.name === 'Armar mensajes')!;
    (n.parameters as J)['jsCode'] = `${String((n.parameters as J)['jsCode'])}\nconst x = wlSeguro('hola');`;
    expect(JSON.stringify(f)).toMatch(NOMBRE_WL);
    expect(JSON.stringify(PRODUCCION)).not.toMatch(NOMBRE_WL);
    expect(JSON.stringify(PRUEBA)).not.toMatch(NOMBRE_WL);
  });
  it('`motor.js` y `ficha.js` no los llevan, ni siquiera en un comentario', () => {
    for (const f of ['motor.js', 'ficha.js']) expect(readFileSync(R(`Flujos/src/modulos/venta-digital/${f}`), 'utf8'), f).not.toMatch(NOMBRE_WL);
  });
});

// ------------------------------------------------------------------------------------------------ 2. «Pedido confirmado» desde el dato
describe('7a · 2 · la expresión de «Pedido confirmado» sale del dato `codigosDelPedido.prefijo`', () => {
  const CON_CODIGO = (p: string): string => `Pedido confirmado ${p}-261005-001. Su comprobante llegó y los datos coinciden con su pedido.`;
  const seguro = (base: Record<string, string>): { vdSeguro: (t: string, p?: unknown) => string; VD_PERMISO_CONFIRMADO: unknown; vdQuitarConfirmado: () => RegExp; vdPrefijoDelCodigo: () => string } =>
    cargar(['vdSeguro', 'VD_PERMISO_CONFIRMADO', 'vdQuitarConfirmado', 'vdPrefijoDelCodigo'], base);
  it('con el dato de hoy, la expresión es la de siempre: `^pedido confirmado(?: wal-\\d{6}-\\d{3})?`', () => {
    const s = seguro(baseCon());
    expect(s.vdQuitarConfirmado().source).toBe('^pedido confirmado(?: wal-\\d{6}-\\d{3})?');
    expect(s.vdPrefijoDelCodigo()).toBe('WAL');
    expect(s.vdSeguro(CON_CODIGO('WAL'), s.VD_PERMISO_CONFIRMADO)).toBe(CON_CODIGO('WAL'));
    expect(s.vdSeguro(CON_CODIGO('WAL'))).toBe(DATOS['textos'].saludoMinimo); // sin el permiso del código, «confirmad» lo rechaza la red de pagos
  });
  it('con otro prefijo en el dato, la expresión cambia con él (no queda una letra fija en el código)', () => {
    const s = seguro(baseCon((d) => { d['codigosDelPedido'].prefijo = 'ABC'; }));
    expect(s.vdQuitarConfirmado().source).toBe('^pedido confirmado(?: abc-\\d{6}-\\d{3})?');
    expect(s.vdSeguro(CON_CODIGO('ABC'), s.VD_PERMISO_CONFIRMADO)).toBe(CON_CODIGO('ABC'));
  });
  it('NEGADO: un prefijo inválido o ausente lanza (de 2 a 6 letras mayúsculas), y el código no lo escribe a mano', () => {
    for (const malo of ['w', 'abc', 'ABCDEFG', 'WA1', '', 7]) expect(() => seguro(baseCon((d) => { d['codigosDelPedido'].prefijo = malo; })).vdQuitarConfirmado(), String(malo)).toThrow(/codigosDelPedido\.prefijo/);
    expect(() => seguro(baseCon((d) => { delete d['codigosDelPedido']; })).vdPrefijoDelCodigo()).toThrow(/Falta el dato «codigosDelPedido»/);
    expect(readFileSync(R('Flujos/src/modulos/venta-digital/texto-de-venta.js'), 'utf8').replace(/^\s*\/\/.*$/gm, '')).not.toMatch(/wal-|'wal'|"wal"/i);
  });
});

// ------------------------------------------------------------------------------------------------ 3. el enmascarado
describe('7a · 3 · `vdEnmascarar` es `ctEnmascarar` con el prefijo del dato, en minúsculas', () => {
  const TEXTOS = ['NIT 482910301 y mi cel 71234567', 'mi cel 71234567', 'NIT 482910301 WAL-261005-001', 'CI 1234567 LP', 'mi cédula es 4829103 y el pedido wal-261005-001', ''];
  it('da lo mismo que `ctEnmascarar(texto, conservarCelular, \'wal\')` con y sin conservar el celular', () => {
    const f = cargar<{ vdEnmascarar: (t: string, c: boolean) => string; ctEnmascarar: (t: string, c: boolean, p: string) => string }>(['vdEnmascarar', 'ctEnmascarar']);
    for (const t of TEXTOS) for (const c of [true, false]) expect(f.vdEnmascarar(t, c), `${t} · ${String(c)}`).toBe(f.ctEnmascarar(t, c, 'wal'));
    expect(f.vdEnmascarar('NIT 482910301 y mi cel 71234567', true)).toBe('NIT [nº] y mi cel [nº]');
  });
  it('NEGADO: con otro prefijo en el dato, deja de dar lo del prefijo `wal` (el prefijo viene del dato)', () => {
    const f = cargar<{ vdEnmascarar: (t: string, c: boolean) => string; ctEnmascarar: (t: string, c: boolean, p: string) => string }>(['vdEnmascarar', 'ctEnmascarar'], baseCon((d) => { d['codigosDelPedido'].prefijo = 'ABC'; }));
    const t = 'NIT 482910301 ABC-261005-001';
    expect(f.vdEnmascarar(t, false)).toBe(f.ctEnmascarar(t, false, 'abc'));
    expect(f.vdEnmascarar(t, false)).not.toBe(f.ctEnmascarar(t, false, 'wal'));
  });
  it('el reporte entrante lleva la MISMA flecha: la marca `@@vd-enmascarar@@` se resolvió y no queda en los JSON', () => {
    for (const f of [PRODUCCION, PRUEBA]) {
      const n = f.nodes.find((x) => x.name === 'Reportar mensaje (entrante)')!;
      const cuerpo = JSON.stringify(n.parameters);
      expect(cuerpo).not.toContain('@@vd-enmascarar@@');
      expect(cuerpo).toContain('ctEnmascarar');
    }
  });
});

// ------------------------------------------------------------------------------------------------ 4. el dato `redaccion`
describe('7a · 4 · el dato `redaccion` se valida y falla en voz alta', () => {
  const leer = (base: Record<string, string>): { maximo: number; maxOraciones: number; piezas: RegExp | null } => cargar<{ vdRedaccionDelComercio: () => { maximo: number; maxOraciones: number; piezas: RegExp | null } }>(['vdRedaccionDelComercio'], base).vdRedaccionDelComercio();
  const con = (r: unknown): Record<string, string> => baseCon((d) => { d['redaccion'] = r; });
  const BUENO = { maximo: 700, maxOraciones: 4, piezasQueParecenPago: ['billetera'] };
  it('el dato de Walisuma es 700 caracteres, 4 oraciones y la palabra «billetera»', () => {
    expect(DATOS['redaccion']).toEqual({ ...BUENO, negacionesFueraDeCatalogo: expect.any(Array), // 21/12/2026, tanda 5 (botones de Andres del 21/12/2026): `temasAdicionales` (regateo en positivo) y `promesaAPase` (pase real).
    negativaSinRespaldo: { respaldos: [], formasAdicionales: ['\\bno disponemos\\b'], temasAdicionales: ['\\bprecios?\\b', '\\bdescuentos?\\b', '\\brebaj\\w*', '\\bregate\\w*'] }, promesaAPase: true, piezaNegada: true, sinCantidadesEnPalabras: true, existencias: { consulta: expect.any(Array), conPieza: expect.any(String), sinPieza: expect.any(String) } });
    const r = leer(baseCon());
    expect([r.maximo, r.maxOraciones]).toEqual([700, 4]);
    expect(r.piezas).not.toBeNull();
    expect(r.piezas?.flags).toBe('gi');
  });
  it('la expresión enmascara la pieza y deja pasar el resto: «billetera» y «billeteras», sí; «billetera digital», no', () => {
    const re = (leer(baseCon()).piezas as RegExp);
    expect('Tenemos billeteras y una Billetera clásica.'.replace(re, 'pieza')).toBe('Tenemos pieza y una pieza clásica.');
    expect('Sin billetera digital ni billetera electronica.'.replace(re, 'pieza')).toBe('Sin billetera digital ni billetera electronica.');
  });
  it('sin la lista de piezas, no hay expresión (nada se enmascara)', () => {
    expect(leer(con({ ...BUENO, piezasQueParecenPago: [] })).piezas).toBeNull();
  });
  it('NEGADO: sin el dato, o con un valor fuera de rango o de otra forma, lanza', () => {
    expect(() => leer(baseCon((d) => { delete d['redaccion']; }))).toThrow(/Falta el dato «redaccion»/);
    for (const r of [null, 5, 'x', []]) expect(() => leer(con(r)), JSON.stringify(r)).toThrow(/redaccion/);
    for (const m of [99, 4097, 700.5, '700', null]) expect(() => leer(con({ ...BUENO, maximo: m })), `maximo ${String(m)}`).toThrow(/redaccion\.maximo/);
    for (const m of [0, 21, 4.5, '4', null]) expect(() => leer(con({ ...BUENO, maxOraciones: m })), `maxOraciones ${String(m)}`).toThrow(/redaccion\.maxOraciones/);
    for (const p of ['billetera', null, [1], ['Billetera'], ['ab'], ['a'.repeat(31)], ['bille tera'], ['billetera|x(']]) expect(() => leer(con({ ...BUENO, piezasQueParecenPago: p })), JSON.stringify(p)).toThrow(/redaccion\.piezasQueParecenPago/);
  });
  it('la redacción usa el dato: con `maxOraciones: 1` el filtro común deja una oración, y con 4 deja las dos', () => {
    const t = 'Con gusto le ayudamos con su pedido. Cuéntenos qué pieza le interesa.';
    const f = (base: Record<string, string>): string => cargar<{ vdRedaccion: (t: string, c: string, v: unknown[]) => string }>(['vdRedaccion'], base).vdRedaccion(t, 'hola', []);
    expect(f(baseCon())).toBe(t);
    expect(f(con({ ...BUENO, maxOraciones: 1 }))).toBe('Con gusto le ayudamos con su pedido.');
  });
});

// ------------------------------------------------------------------------------------------------ 5. el texto de uso extendido
describe('7a · 5 · el texto de uso extendido que compara el flujo es el literal de core', () => {
  const LITERAL = /const FIJO = '([^']+)';/;
  it('`VD_TEXTO_USO_EXTENDIDO_COMUN` es igual al de `puerta-del-turno.js` de core', () => {
    const core = LITERAL.exec(readFileSync(R('Flujos/src/core/sin-agente/turno/puerta-del-turno.js'), 'utf8'))?.[1] ?? '';
    expect(core.length).toBeGreaterThan(50);
    expect(cargar<{ VD_TEXTO_USO_EXTENDIDO_COMUN: string }>(['VD_TEXTO_USO_EXTENDIDO_COMUN']).VD_TEXTO_USO_EXTENDIDO_COMUN).toBe(core);
  });
  it('NEGADO: la comparación detecta un texto distinto (cualquier cambio en core rompe la igualdad)', () => {
    const core = LITERAL.exec(readFileSync(R('Flujos/src/core/sin-agente/turno/puerta-del-turno.js'), 'utf8'))?.[1] ?? '';
    expect(cargar<{ VD_TEXTO_USO_EXTENDIDO_COMUN: string }>(['VD_TEXTO_USO_EXTENDIDO_COMUN']).VD_TEXTO_USO_EXTENDIDO_COMUN).not.toBe(`${core} `);
  });
});

// ------------------------------------------------------------------------------------------------ 6. sin duplicados por nodo
describe('7a · 6 · ninguna función ni constante se declara dos veces en un mismo nodo', () => {
  const DECLARA = /^(?:function\s+([A-Za-z_$][\w$]*)\s*\(|(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=)/gm;
  const duplicadas = (codigo: string): string[] => {
    const vistas = new Map<string, number>();
    for (const m of codigo.matchAll(DECLARA)) { const n = (m[1] ?? m[2]) as string; vistas.set(n, (vistas.get(n) ?? 0) + 1); }
    return [...vistas].filter(([, k]) => k > 1).map(([n]) => n).sort();
  };
  for (const [nombre, flujo] of [['producción', PRODUCCION], ['prueba', PRUEBA]] as const) {
    it(`en ${nombre}: ningún nodo Code repite una declaración de nivel superior (los nombres \`vd*\` de las librerías no chocan con los de \`conversacion.js\`)`, () => {
      const malos = flujo.nodes.map((n) => ({ n: n.name, d: duplicadas(String((n.parameters as J)['jsCode'] ?? '')) })).filter((x) => x.d.length > 0);
      expect(malos).toEqual([]);
    });
  }
  it('NEGADO: una función declarada dos veces se delata, y una sola vez no', () => {
    expect(duplicadas('function vdA() {}\nfunction vdA() {}\nconst B = 1;')).toEqual(['vdA']);
    expect(duplicadas('function vdA() {}\nconst B = 1;\nlet C = 2;')).toEqual([]);
    expect(duplicadas('const X = 1;\nconst X = 2;')).toEqual(['X']);
  });
});

// ------------------------------------------------------------------------------------------------ 7. sin `modelo`, el nodo lanza
describe('7a · 7 · sin `modelo` en «Config base», «Decidir turno» lanza (nunca sigue con un modelo inventado)', () => {
  const correr = (modelo: unknown): unknown => {
    const n = PRODUCCION.nodes.find((x) => x.name === 'Decidir turno')!;
    const base = { ...configBaseDeLosDatos(), ...(modelo === undefined ? {} : { modelo }) } as Record<string, unknown>;
    const sinModelo = modelo === undefined ? Object.fromEntries(Object.entries(base).filter(([k]) => k !== 'modelo')) : base;
    const ctx = Object.assign(Object.create(null) as Record<string, unknown>, {
      $: (nombre: string) => (nombre === 'Config base' ? { isExecuted: true, first: () => ({ json: sinModelo }) } : { isExecuted: false }),
      Date,
    });
    return vm.runInNewContext(`(function () {\n${String((n.parameters as J)['jsCode'])}\n})()`, ctx);
  };
  it('sin el campo, o vacío, lanza «Falta «modelo» en «Config base»»', () => {
    expect(() => correr(undefined)).toThrow(/Falta «modelo» en «Config base»/);
    expect(() => correr('')).toThrow(/Falta «modelo» en «Config base»/);
    expect(() => correr('   ')).toThrow(/Falta «modelo» en «Config base»/);
  });
  it('con el modelo del dato, el nodo no lanza por eso y lo propaga en cada plan (la puerta cerrada, aquí)', () => {
    const r = correr('gemini-3.5-flash-lite') as { json: J }[];
    expect(r[0]!.json['modelo']).toBe('gemini-3.5-flash-lite');
  });
  it('el modelo sigue siendo un dato de «Config base» en los dos flujos y el nodo no lleva el nombre de un modelo escrito', () => {
    for (const f of [PRODUCCION, PRUEBA]) {
      const a = (((f.nodes.find((x) => x.name === 'Config base')!.parameters as J)['assignments'] as J)['assignments'] as { name: string; value: string }[]).find((x) => x.name === 'modelo');
      expect(a?.value).toBe('gemini-3.5-flash-lite');
    }
    expect(readFileSync(R('Flujos/src/modulos/venta-digital/nodos/decidir-turno.js'), 'utf8')).not.toMatch(/gemini/i);
  });
});

// ------------------------------------------------------------------------------------------------ ETAPA 7b (05/12/2026): los nodos suben al módulo y el cierre
describe('7b · 1 · `Flujos/clientes/walisuma/src` ya no existe y los tres nodos viven en el módulo', () => {
  it('la carpeta `src` del cliente no existe', () => {
    expect(existsSync(R('Flujos/clientes/walisuma/src'))).toBe(false);
  });
  it('los tres nodos están en `venta-digital/nodos/`', () => {
    const nodos = readdirSync(R('Flujos/src/modulos/venta-digital/nodos'));
    for (const n of ['armar-avisos.js', 'armar-mensajes.js', 'decidir-turno.js']) expect(nodos, n).toContain(n);
  });
  it('NEGADO: el detector de carpetas ve una `src` sembrada', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'wl7b-'));
    try {
      mkdirSync(join(tmp, 'src'));
      expect(existsSync(join(tmp, 'src'))).toBe(true);
    } finally { rmSync(tmp, { recursive: true, force: true }); }
  });
  it('los nodos no nombran al cliente (ni Walisuma ni el prefijo de sus pedidos) en el código común', () => {
    for (const n of ['armar-avisos.js', 'armar-mensajes.js', 'decidir-turno.js']) {
      expect(readFileSync(R(`Flujos/src/modulos/venta-digital/nodos/${n}`), 'utf8'), n).not.toMatch(/walisuma|\bWAL\b/i);
    }
  });
});

describe('7b · 2 · la guardia de `identidad` (D2): `saludoConIA` solo puede ser false', () => {
  const flujoCon = (valor: unknown) => ({ nodes: [{ name: 'Config base', parameters: { assignments: { assignments: valor === undefined ? [] : [{ name: 'identidad', value: JSON.stringify(valor) }] } } }] });
  it('el dato de Walisuma es `{ saludoConIA: false }` y el manifiesto lo declara', () => {
    expect(DATOS['identidad']).toEqual({ saludoConIA: false });
    expect(readFileSync(R('Flujos/clientes/walisuma/construir.mjs'), 'utf8')).toMatch(/datosDelTenant: \[[^\]]*'identidad'/);
  });
  it('con `false` pasa', () => {
    expect(() => verificarIdentidad(['identidad'], flujoCon({ saludoConIA: false }))).not.toThrow();
  });
  it('NEGADO: con `true`, sin el dato en «Config base», con otra forma o sin declararlo en el manifiesto, el armado falla en voz alta', () => {
    expect(() => verificarIdentidad(['identidad'], flujoCon({ saludoConIA: true }))).toThrow(/saludoConIA/);
    expect(() => verificarIdentidad(['identidad'], flujoCon(undefined))).toThrow(/saludoConIA/);
    expect(() => verificarIdentidad(['identidad'], flujoCon({}))).toThrow(/saludoConIA/);
    expect(() => verificarIdentidad(['identidad'], flujoCon('false'))).toThrow(/saludoConIA/);
    expect(() => verificarIdentidad(['promptVoz'], flujoCon({ saludoConIA: false }))).toThrow(/identidad/);
  });
});

describe('7b · 3 · el modelo de «Config base» se valida en el armado', () => {
  it('el armado de Walisuma lleva `modelo` y la guardia está en el armador común', () => {
    expect(readFileSync(R('Flujos/src/modulos/venta-digital/construir-venta.mjs'), 'utf8')).toMatch(/configBase\.modelo: falta o no es un identificador de modelo válido/);
  });
});

describe('7b · 4 · el campo `noEs` de las escenas de campaña: una pieza que la foto NUNCA es', () => {
  const { liLeer, liPlanDeImagen } = cargarFuente<{ liLeer: (s: unknown) => unknown; liPlanDeImagen: (l: unknown, e: unknown, v: unknown, o: unknown) => { tipo: string; piezas?: string[] } | null }>(['Flujos/src/modulos/pedidos/leer-imagen.js'], ['liLeer', 'liPlanDeImagen']);
  const vendibles = [{ id: 'figura-michiq', nombre: 'Michiq figura tallada', descripcion: '', area: '' }, { id: 'figura-ita', nombre: 'Ita figura tallada', descripcion: '', area: '' }, { id: 'muneca', nombre: 'Muñeca Tallada', descripcion: '', area: '' }];
  const escena = (extra: Record<string, unknown>) => ({ id: 'muneca', tipo: 'piezas', palabras: { todas: [['muneca', 'nina'], ['llama', 'llamita']] }, piezas: ['muneca'], ...extra });
  const lectura = (texto: string, descripcion: string) => liLeer({ content: JSON.stringify({ categoria: 'foto', texto, titular_principal: '', descripcion }) });
  it('con `noEs`, si el texto escrito trae varias piezas y entre ellas la prohibida, gana la escena', () => {
    const l = lectura('Figura tallada', 'muñeca con una llamita');
    expect(liPlanDeImagen(l, [escena({ noEs: ['figura-michiq'] })], vendibles, {})).toEqual({ tipo: 'imagen_piezas', piezas: ['muneca'] });
  });
  it('NEGADO: sin `noEs`, el mismo texto escrito manda y salen las piezas del cruce (entre ellas la que no debía)', () => {
    const l = lectura('Figura tallada', 'muñeca con una llamita');
    const plan = liPlanDeImagen(l, [escena({})], vendibles, {});
    expect(plan?.tipo).toBe('imagen_piezas');
    expect(plan?.piezas).toContain('figura-michiq');
    expect(plan?.piezas).not.toContain('muneca');
  });
  it('NEGADO: un nombre propio escrito (una sola pieza) sigue mandando aunque la escena declare `noEs`', () => {
    const l = lectura('Ita figura', 'muñeca con una llamita');
    const plan = liPlanDeImagen(l, [escena({ noEs: ['figura-michiq'] })], vendibles, {});
    expect(plan?.piezas).toEqual(['figura-ita']);
  });
  it('NEGADO: un `noEs` que no es lista se ignora sin romper', () => {
    const l = lectura('Figura tallada', 'muñeca con una llamita');
    expect(() => liPlanDeImagen(l, [escena({ noEs: 'figura-michiq' })], vendibles, {})).not.toThrow();
  });
  it('el dato de Walisuma declara `noEs` para la muñeca', () => {
    const e = (DATOS['escenasDeCampana'] as { id: string; noEs?: string[] }[]).find((x) => x.id === 'muneca-tallada');
    expect(e?.noEs).toEqual(['figura-tallada-michiq']);
  });
});
