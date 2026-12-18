/**
 * E4 · A2 · NOMBRE Y DOCUMENTO: la pieza de core `core/texto/nombre-y-documento.js` (`nd*`) hace lo MISMO que las funciones `bm*` de Casa Bermejo que reemplaza (16/12/2026, sobre origin/main 8ef54c7ba;
 * `bm-venta.js:216-264` y `:305-380`: los léxicos, `vxQuitarEntradas`, `vxEsControl`, `vxNombreRechazado`, `vxTextoLibreValido`, `vxNombreValido`, `vxNombreDeSaludo`, `vxCiDelTextoDet`).
 *
 * El «golden» (`a2.golden.json`) se grabó UNA SOLA VEZ con `GRABAR_E4=1`, ejecutando las `bm*` reales sobre un corpus de Bolivia y Argentina (trato de tú y de usted, nombres con tilde, en minúsculas, mezclados,
 * saludos, frases de entrega, documentos con letras, celulares). En el CI solo se LEE: la pieza nueva, con las dependencias reales del flujo (`vcNorm`, `cbLinea`, `vxSinConfirmacion`, `vxQuierePagar`,
 * `vxQuiereHablar`, `qdPideDescuento`, `vxPuntuarCoincidencias`, `vxFraseDeModo`) y con los datos de `a2.datos.json` (los rótulos del documento y las palabras de «no documento»: lo propio del tenant), tiene
 * que dar la misma salida, caso por caso. Además, valores LITERALES escritos a mano. Mensajes por conversación: 0. Datos ficticios: ningún nombre, documento ni teléfono es real.
 *
 * (E4, integración) El código viejo ya no existe en el flujo (las `bm*` quedaron como envolturas de la pieza): el golden NO se puede volver a grabar desde aquí; se grabó con el código de `origin/main 8ef54c7ba`.
 * Para grabar de nuevo (histórico): `GRABAR_E4=1 FIRESTORE_EMULATOR_HOST=127.0.0.1:1 npx vitest run --project emulador pruebas/tenants/casa-bermejo/e4/a2-equivalencia.test.ts` (desde `admin/`).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { cargarFuenteConDatos } from '../datos-del-comercio';
import { RUTAS_COMUNES_E3 } from '../librerias-comunes-e3';

const AQUI = dirname(fileURLToPath(import.meta.url));
const FLUJOS = join(AQUI, '../../../../../Flujos');
const GOLDEN = join(AQUI, 'a2.golden.json');
// E4 (integración): los datos de la pieza viven ya en la «Config base» del comercio (`nombreYDocumento`), no en un fragmento aparte.
const DATOS = { nombreYDocumento: (JSON.parse(readFileSync(join(AQUI, '../../../../scripts/datos/casa-bermejo/config-base.json'), 'utf8')) as Record<string, unknown>)['nombreYDocumento'] as Record<string, unknown> };

function armarRutas(base: string[]): string[] {
  const i = base.findIndex((r) => r.endsWith('/casa-bermejo/src/lib/externo-base.js'));
  const ya = new Set(base);
  return [...base.slice(0, i), ...RUTAS_COMUNES_E3.filter((r) => !ya.has(r)), ...base.slice(i)];
}
const RUTAS_BASE = [
  'src/modulos/venta-digital/cobro.js', 'src/modulos/venta-digital/diferencias.js', 'src/modulos/pedidos/comprobante-diferencias.js', 'src/modulos/venta-digital/avisos.js', 'src/modulos/venta-digital/conversacion.js', 'src/modulos/venta-digital/carrito.js', 'src/modulos/venta-digital/catalogo-externo.js',
  'src/core/sin-agente/mensajes.js', 'src/core/texto/filtro-redaccion.js', 'src/core/texto/negativa-sin-respaldo.js', 'src/core/texto/filtro-redaccion-opciones.js', 'src/modulos/venta-digital/texto-del-modelo.js', 'src/core/texto/identidad.js', 'src/modulos/pedidos/confirmar-pedido.js', 'src/modulos/productos/palabra-tolerante.js', 'src/core/texto/utilidades-de-texto.js', 'src/core/texto/celular.js', 'src/modulos/venta-digital/montos-del-texto.js', 'src/modulos/pedidos/pedido-con-qr-abierto.js', 'src/modulos/pedidos/destino-unico.js', 'src/modulos/catalogo-web/moneda-del-carrito.js', 'src/modulos/pedidos/envio.js', 'src/core/conversacion/respuesta-coherente.js', 'src/modulos/pedidos/consultas-del-cliente.js',
  'src/core/texto/nombre-y-documento.js', 'clientes/casa-bermejo/src/lib/externo-base.js', 'clientes/casa-bermejo/src/lib/externo-motor.js', 'clientes/casa-bermejo/src/lib/externo-pedido.js', 'clientes/casa-bermejo/src/lib/externo-resolver.js', 'clientes/casa-bermejo/src/lib/externo-modelo.js', 'src/modulos/venta-digital/nodos/_comun.js',
  'src/core/texto/frase.js', 'src/modulos/venta-digital/datos-del-comercio.js',
].map((r) => join(FLUJOS, r));
// E4: las piezas comunes del manifiesto (E3 y E4) van antes de `bm.js`, sin repetir las que la lista ya trae.
const RUTAS = armarRutas(RUTAS_BASE);

/** La función de la API → la `bm*` que reemplaza. */
const BM: Record<string, string> = {
  nombreValido: 'vxNombreValido', nombreDeSaludo: 'vxNombreDeSaludo', documentoDelTexto: 'vxCiDelTextoDet', textoLibreValido: 'vxTextoLibreValido', esControl: 'vxEsControl', nombreRechazado: 'vxNombreRechazado', quitarEntradas: 'vxQuitarEntradas',
};
const FUNCIONES = Object.keys(BM);

const lit = (x: unknown): string => JSON.stringify(x);
// La fábrica, con las dependencias REALES del flujo y los datos de `a2.datos.json` (entran como literales JSON: son datos de la prueba, no del cliente).
const EXPR_ND = `ND=(function (T) {
  return ndCrear({
    norm: vcNorm, linea: cbLinea, sinConfirmacion: vxSinConfirmacion,
    intenciones: [(n) => vxQuierePagar(n), (n) => vxQuiereHablar(n), (n) => qdPideDescuento(n)],
    rotulos: T.rotulos, calificadoresNumero: T.calificadoresNumero,
  });
})(${lit(DATOS.nombreYDocumento)})`;
// Los léxicos de core contra los de `bm-venta.js`, y la pieza de catálogo que arma el `coincide` de cada llamada.
const EXPR_LEX = `LEXF=((ND) => ({
  core: { NO_NOMBRE: Array.from(ND_NO_NOMBRE), ENTRADAS: ND_NOMBRE_ENTRADAS, COLAS: ND_NOMBRE_COLAS, PARTICULAS: Array.from(ND_NOMBRE_PARTICULAS), FUERTE: Array.from(ND.fuerte), COMUN: Array.from(ND_NO_NOMBRE_COMUN), INICIO: Array.from(ND_NO_NOMBRE_INICIO), IGNORABLES: Array.from(ND.ignorables) },
  califica: ND_RE_CALIFICA_NUMERO.source,
}))`;
type Fn = (...a: unknown[]) => unknown;
const M = cargarFuenteConDatos<Record<string, any>>(RUTAS, ['vxPuntuarCoincidencias=vxCz.puntuar', 'vxFraseDeModo', EXPR_ND, EXPR_LEX]); // eslint-disable-line @typescript-eslint/no-explicit-any
const ND = M['ND'] as Record<string, Fn>;
const LEX = (M['LEXF'] as Fn)(ND) as { core: Record<string, unknown>; califica: string };

/** El `coincide` de A1: ¿hay coincidencias del catálogo para `t`? (lo que hacía `vxNombreRechazado` con `vendibles`). */
const coincideCatalogo = (vendibles: unknown) => (t: unknown): boolean => {
  if (!Array.isArray(vendibles) || vendibles.length === 0) return false;
  const co = (M['vxPuntuarCoincidencias'] as Fn)(t, vendibles);
  return Array.isArray(co) && co.length > 0;
};
/** El `coincide` del texto libre: ¿es la elección de un modo de entrega? */
const coincideModo = (t: unknown): boolean => (M['vxFraseDeModo'] as Fn)(t, true) !== '';

/** La función de core con los MISMOS argumentos de la `bm*` (la envoltura que arma el flujo: `vendibles` → `coincide`). */
const CORE: Record<string, Fn> = {
  nombreValido: (valor, texto, min, vend, conDato) => ND['nombreValido']!(valor, texto, min, coincideCatalogo(vend), conDato),
  nombreDeSaludo: (texto, vend) => ND['nombreDeSaludo']!(texto, coincideCatalogo(vend)),
  documentoDelTexto: (...a) => ND['documentoDelTexto']!(...a),
  textoLibreValido: (texto, max, esCiudad) => ND['textoLibreValido']!(texto, max, esCiudad, coincideModo),
  esControl: (t) => ND['esControl']!(t),
  nombreRechazado: (t, vend) => ND['nombreRechazado']!(t, coincideCatalogo(vend)),
  quitarEntradas: (...a) => ND['quitarEntradas']!(...a),
};

type Caso = { fn: string; args: unknown[]; out?: unknown };
/** Lo que una función devuelve, como JSON (un error se anota con su mensaje: el error en voz alta también es conducta). */
const salidaDe = (f: Fn, args: unknown[]): unknown => {
  try { const v = f(...args); return v === undefined ? { __indefinido: true } : JSON.parse(JSON.stringify(v)); } catch (e) { return { __error: (e as Error).message }; }
};

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
// EL CORPUS (solo se usa para GRABAR; en el CI se lee el golden)
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
const VENDIBLES = [{ id: 'billetera-cuero', nombre: 'Billetera de cuero', area: 'Accesorios · Billeteras' }, { id: 'llavero-llama', nombre: 'Llavero de llama', area: 'Hogar y oficina · Llaveros' }, { id: 'ana-lampara', nombre: 'Lámpara Ana', area: 'Hogar' }];

const VALORES = ['Ana Pérez', 'Ana', 'ana pérez', 'Ana pérez', 'ANA PÉREZ', 'Juan Pérez', 'Hacen Torrez', 'Gracias', 'Perfecto', 'Ok', 'Listo', 'Vale perfecto', 'Lo recoge mi hermano', 'ya te paso', 'está bien', 'Ana Pérez ABCDEF', 'Ana PÉREZ',
  'Ana Pérez 4412345', 'juan.perez.com', 'Juan P. Gómez', 'de La Paz', 'La Paz', 'Otro color', 'Juan puede recoger', 'Ahí va', 'Anote', 'Ese sería', 'Esteban', 'Clara', 'Lola', 'Oscar', 'María José Quispe', 'José', 'Sr', 'Ana Pérez por favor', 'soy Oscar Rojas',
  'me llamo Ana Pérez', 'a nombre de Ana', 'Pedro de la Cruz', 'Billetera de cuero', 'Billetera', 'Llavero Llama', 'Ana Lámpara', 'CI Pérez', 'Carlos DNI', 'Carnet Rojas', 'Cédula Torres', 'Luis Identidad', 'O\'Brien Pérez', 'Ana-María Soto', 'Quiero pagar',
  'Una persona', 'Hablar con un asesor', 'Descuento Pérez', 'Efectivo', 'Mi nombre es Ana Pérez', 'Hola Ana Pérez', 'Buenas tardes Ana', 'Ana Pérez gracias', 'Ya envio', 'Envío Pérez', 'Santa Cruz', 'San Martín', 'Pérez de', 'Ana Pérez Gómez López Rojas Soto', 'Ana  Pérez',
  '  Ana Pérez  ', '', ' ', 'x', 'Xy', 'Ñ Ñandú', 'Ana Pérez 71234567', 'Ana_Pérez', 'Ana, Pérez', 'Ahí', 'Esteban Quito', 'Va Pérez', 'Su Pérez', 'Mi hermano'];
const TEXTOS_BASE = ['', 'hola', 'Ana Pérez, CI 4412345', 'ana pérez 71234567', 'Hola, soy Oscar', 'Soy Oscar Rojas, gracias', 'Ana Pérez ¿está bien?', 'Es Ana Pérez DNI 30123456', 'Mi nombre es Ana, quiero pagar', 'quiero una billetera de cuero', 'Pedro de la Cruz',
  'Ana Pérez. Av. Sabattini 1200', 'Ana PÉREZ 4412345', 'Ana Pérez ABCDEF 4412345', 'Lo recoge mi hermano, Ana Pérez', 'Vale perfecto', 'Ya te paso mis datos', 'Ana Pérez, Quillacollo', 'CI 4412345 Ana Pérez', 'carnet de identidad 4412345, Juan Pérez', 'Juan Pérez\nCI 4412345\n71234567'];

function corpus(): Caso[] {
  const casos: Caso[] = [];
  const c = (fn: string, ...args: unknown[]): void => { casos.push({ fn, args }); };

  // El nombre: cada valor, con varios textos del cliente (el suyo, con saludo, con documento, con celular, con entrada), con 1 o 2 palabras mínimas, con y sin dato, con y sin catálogo.
  VALORES.forEach((v, i) => {
    const textos = [v, 'Hola, ' + v, v + ', CI 4412345', v + ' 71234567', 'Me llamo ' + v, TEXTOS_BASE[i % TEXTOS_BASE.length], TEXTOS_BASE[(i * 7 + 3) % TEXTOS_BASE.length], v + ' ¿está bien?'];
    textos.forEach((t, j) => { for (const min of [1, 2]) for (const dato of [false, true]) c('nombreValido', v, t, min, (i + j) % 2 === 0 ? VENDIBLES : [], dato); });
  });
  for (const t of TEXTOS_BASE) for (const v of ['Ana Pérez', 'Oscar', 'Juan Pérez', 'ana pérez', 'Pedro de la Cruz']) for (const min of [1, 2]) c('nombreValido', v, t, min, VENDIBLES, true);
  c('nombreValido', undefined, 'Ana Pérez', 2, []); c('nombreValido', null, null, null, null, null); c('nombreValido', 5, 5, 1, undefined); c('nombreValido', 'Ana Pérez', undefined, 2, undefined);
  c('nombreValido', 'Ana Pérez', 'Ana Pérez', 2); c('nombreValido', 'Ana Pérez', 'Ana Pérez', 2, [], 'sí');

  // El saludo
  for (const t of ['Hola, soy Oscar', 'soy oscar', 'Soy Oscar', 'me llamo Ana', 'Me llamo Ana Pérez', 'mi nombre es Lola', 'Mi nombre es Lola, quiero pagar', 'Hola, soy Gracias', 'Hola soy Ok', 'soy Ana, tienen billeteras', 'Soy Ana. Quiero un llavero', 'Hola soy José!', 'hola', '', undefined, null,
    'soy Ana Lámpara', 'Soy Billetera', 'me llamo Pérez de', 'Hola, me llamo Ñusta', 'Buenas, soy Mateo y quiero pagar', 'Soy CI', 'Soy Carnet', 'Soy Sr', 'SOY OSCAR', 'Soy O\'Brien', 'hola\nsoy Oscar', '¡Soy Camila!']) for (const v of [VENDIBLES, [], null]) c('nombreDeSaludo', t, v);

  // El documento
  const DOCS = ['CI 4412345', 'ci: 4412345', 'C.I. 4412345', 'c.i 4412345', 'DNI 30123456', 'dni 30.123.456', 'carnet 4412345', 'Carnet de identidad 4412345', 'carnet de identidad es 4412345', 'cedula 4412345', 'cédula 4412345', 'mi CI es LP4412345', 'CI 4412345-1A', 'CI LP-4412345', 'ci 123', 'CI 1234\x3567\x3890\x3123456',
    '4412345', 'LP4412345-1A', '4.412.345', '71234567', '591 71234567', '+591 71234567', 'celular 71234567', 'cel 71234567', 'tel 71234567', 'teléfono: 4412345', 'WhatsApp 4412345', 'NIT 4412345', 'nit 1234567', 'bs 10500', 'Bs. 10500', 'monto 4412345', 'total 105000', 'pedido 4412345', 'orden 33445566', 'código 4412345', 'número 4412345', 'nro 4412345', 'referencia 4412345',
    'factura 4412345', 'comprobante 4412345', '10500', '591712345', '1155\x3551234', '30123456', '3012\x3345678', '12345', '1234', '1234\x3567\x389012345', 'Ana Pérez 4412345', 'Ana Pérez, 71234567, 4412345', '71234567 4412345', '4412345 71234567', 'mi celular es 71234567 y mi CI 4412345', 'mi celular es 71234567', 'CI 71234567',
    'DNI 11555512', 'sin datos', '', undefined, null, 'carnet', 'CI', 'ci4412345', 'C.I.4412345', 'DNI: 30123456 y cel 1155\x3551234', '4412345-1', '4412345 -1A', 'ABCD4412345', 'x4412345y', '44-123-45', '4412345.', '(4412345)', 'documento 4412345', 'el número es 4412345', 'mi dni es 30123456 y vivo en Córdoba', 'ci: LP 4412345', 'ci lp4412345', 'CI 4412345 CI 1234567'];
  for (const t of DOCS) for (const s of [true, false, null]) for (const m of ['BO', 'AR', undefined, 'XX']) for (const cl of [false, true]) c('documentoDelTexto', t, s, m, cl);
  c('documentoDelTexto', '4412345'); c('documentoDelTexto', 'CI 4412345', true); c('documentoDelTexto', '71234567', true, 'BO', undefined);

  // El texto libre
  const LIBRES = ['Cochabamba', 'Cochabamba, oficina Zona Sur', 'oficina Zona Sur', 'Departamento', 'Santa Cruz 123', 'Efectivo', 'Gracias', 'Cuero', 'envío', 'flota', 'La Paz\nagencia Centro', 'Tarija, 4412345', 'quiero pagar', 'una persona', 'Quillacollo', 'Río Cuarto', 'Cochabamba, envío por flota', 'Sucre, retiro', '', ' ', 'x', 'xy', 'Cochabamba sucursal Norte', 'Ciudad',
    'Santa Cruz de la Sierra, Av. Banzer km 5', 'tarjeta', 'Montero, gracias', 'Av. Sabattini 1200', 'Av. Sabattini 12345678', 'calle 4412345', '71234567', '123', '!!!', 'quiero un descuento', 'dame una rebaja', 'envío por flota o terminal', 'retiro en tienda', 'domicilio', 'terminal', 'Terminal de buses', 'Adiós', 'Chau', 'porfa', 'Ok', 'Listo', 'Bien', 'ya', 'Ahí', 'a'.repeat(130), 'ab '.repeat(40), '<b>Zona</b> & Norte', undefined, null, 'Calle  Sucre   12'];
  for (const t of LIBRES) for (const max of [120, 20, 5]) for (const e of [true, false, undefined]) c('textoLibreValido', t, max, e);

  // La palabra de control y el nombre rechazado
  for (const t of [...LIBRES, ...VALORES, 'quiero pagar con tarjeta', 'quiero hablar con una persona', 'quiero un vendedor', 'descuento', 'precio especial', 'dame un descuento por favor', 'gracias por todo', 'perfecto gracias', 'ok ok', 'si', 'no', 'Sí, perfecto', 'bien listo', 'chau y gracias', 'hasta luego', 'adiós']) { c('esControl', t); for (const v of [VENDIBLES, [], null]) c('nombreRechazado', t, v); }

  // Quitar las entradas conocidas
  for (const toks of [[], ['soy'], ['soy', 'ana'], ['me', 'llamo', 'ana'], ['mi', 'nombre', 'es', 'ana'], ['hola', 'buenos', 'dias', 'ana'], ['a', 'nombre', 'de', 'ana', 'perez'], ['ana', 'por', 'favor'], ['ana', 'gracias'], ['por', 'favor'], ['hola', 'hola', 'soy', 'ana'], ['ana', 'por', 'favor', 'gracias'], ['buenas', 'tardes', 'soy', 'ana', 'porfa']]) {
    c('quitarEntradas', toks, ['mi nombre es', 'el nombre es', 'a nombre de', 'me llamo', 'buenos dias', 'buenas tardes', 'buenas noches', 'buen dia', 'soy', 'nombre', 'hola', 'buenas'], false);
    c('quitarEntradas', toks, ['por favor', 'porfa', 'gracias'], true); c('quitarEntradas', toks, ['por favor', 'porfa', 'gracias'], false); c('quitarEntradas', toks, [], false);
  }
  return casos;
}

const roundtrip = (x: unknown): unknown[] => JSON.parse(JSON.stringify(x, (_k, v) => (v === undefined ? null : v))) as unknown[];

type Golden = { base: string; lexicos: unknown; casos: { fn: string; args: unknown[]; out: unknown }[] };
function grabar(): void {
  throw new Error('El golden de A2 ya no se puede regrabar: las bm* originales fueron reemplazadas por envolturas de la pieza (se grabó con origin/main 8ef54c7ba).');
  // eslint-disable-next-line no-unreachable
  const casos = corpus().map((cs) => {
    const args = roundtrip(cs.args);   // lo que se graba es lo que se reproduce: un `undefined` suelto queda `null`
    return { fn: cs.fn, args, out: salidaDe(M[BM[cs.fn]!] as Fn, args) };
  });
  const lineas = casos.map((x) => '    ' + JSON.stringify(x));
  writeFileSync(GOLDEN, '{\n  "base": "origin/main 8ef54c7ba (bm-venta.js 2291 líneas)",\n  "lexicos": ' + 'null' + ',\n  "casos": [\n' + lineas.join(',\n') + '\n  ]\n}\n');
}
if (process.env['GRABAR_E4'] === '1') grabar();
const G = JSON.parse(readFileSync(GOLDEN, 'utf8')) as Golden;

describe('E4 A2. el golden tiene con qué comparar', () => {
  it('cada función de la API tiene casos, de Bolivia y de Argentina', () => {
    for (const fn of FUNCIONES) expect(G.casos.filter((x) => x.fn === fn).length, fn).toBeGreaterThan(10);
    const doc = G.casos.filter((x) => x.fn === 'documentoDelTexto');
    for (const m of ['BO', 'AR']) expect(doc.some((x) => x.args[2] === m), m).toBe(true);
    expect(G.casos.length).toBeGreaterThan(3000);
  });
  it('NEGADO: el golden no está vacío ni lleno de errores, y trae nombres aceptados y rechazados', () => {
    const errores = G.casos.filter((x) => typeof x.out === 'object' && x.out !== null && '__error' in (x.out as object));
    expect(errores.length).toBeLessThan(G.casos.length / 10);
    const nombres = G.casos.filter((x) => x.fn === 'nombreValido');
    expect(nombres.filter((x) => x.out !== '').length).toBeGreaterThan(50);
    expect(nombres.filter((x) => x.out === '').length).toBeGreaterThan(200);
    const doc = G.casos.filter((x) => x.fn === 'documentoDelTexto');
    expect(doc.filter((x) => (x.out as { valor: string }).valor !== '').length).toBeGreaterThan(100);
  });
});

describe('E4 A2. la pieza `nd*` da EXACTAMENTE lo que daban las `bm*` de Casa Bermejo (golden)', () => {
  for (const fn of FUNCIONES) {
    it(`${fn}: ${G.casos.filter((x) => x.fn === fn).length} casos`, () => {
      for (const cs of G.casos.filter((x) => x.fn === fn)) expect(salidaDe(CORE[fn] as Fn, cs.args), `${fn}(${JSON.stringify(cs.args)})`).toEqual(cs.out);
    });
  }
  it('los léxicos de core son los de Bermejo (la lista de rótulos es el único dato que viene del tenant)', () => {
    const k = G.lexicos as Record<string, unknown[]>;
    const e = LEX.core as Record<string, unknown[]>;
    for (const n of ['NO_NOMBRE', 'ENTRADAS', 'COLAS', 'PARTICULAS', 'FUERTE', 'COMUN', 'INICIO']) expect([...(e[n] as string[])].sort(), n).toEqual([...(k[n] as string[])].sort());
    // Sin los rótulos del tenant, el léxico fuerte de core no los trae: la unión de los dos es la de Bermejo.
    expect(LEX.core['IGNORABLES']).toEqual(expect.arrayContaining(['ci', 'dni', 'carnet', 'identidad', 'cedula']));
  });
});

describe('E4 A2. valores LITERALES escritos a mano (no salen de ninguna función)', () => {
  const nv = (valor: string, texto: string, min = 2, vend: unknown = [], dato = false): unknown => CORE['nombreValido']!(valor, texto, min, vend, dato);
  it('un nombre sigue siendo un tramo de lo que escribió el cliente, en Bolivia y en Argentina', () => {
    expect(nv('Ana Pérez', 'Me llamo Ana Pérez')).toBe('Ana Pérez');
    expect(nv('Ana Pérez', 'Ana Pérez, CI 4412345')).toBe('Ana Pérez');
    expect(nv('Ana PÉREZ', 'Ana PÉREZ 4412345')).toBe('Ana PÉREZ');
    expect(nv('Pedro de la Cruz', 'Pedro de la Cruz')).toBe('Pedro de la Cruz');
    expect(nv('Oscar', 'Hola, soy Oscar', 1)).toBe('Oscar');
    expect(nv('ana pérez', 'ana pérez 71234567', 2, [], true)).toBe('ana pérez');
  });
  it('NEGADO: un saludo, una cortesía o una frase común no es un nombre', () => {
    expect(nv('Gracias', 'Gracias', 1)).toBe('');
    expect(nv('Hola', 'Hola', 1)).toBe('');
    expect(nv('Vale perfecto', 'Vale perfecto', 2, [], true)).toBe('');
    expect(nv('Lo recoge mi hermano', 'Lo recoge mi hermano', 2, [], true)).toBe('');
    expect(nv('ya te paso', 'ya te paso mis datos', 2, [], true)).toBe('');
    expect(nv('Quiero pagar', 'Quiero pagar')).toBe('');
    expect(nv('Una persona', 'Una persona')).toBe('');
    expect(nv('Billetera de cuero', 'Billetera de cuero', 2, VENDIBLES)).toBe('');
  });
  it('NEGADO: un nombre que el cliente no escribió, o con cifras, o con rótulo, no vale', () => {
    expect(nv('Ana Pérez', 'quiero una billetera')).toBe('');
    expect(nv('Ana Pérez 4412345', 'Ana Pérez 4412345')).toBe('');
    expect(nv('CI Pérez', 'CI Pérez')).toBe('');
    expect(nv('juan.perez.com', 'juan.perez.com')).toBe('');
  });
  it('el documento: con rótulo, con letras, suelto solo si se pidió, y un celular no es documento', () => {
    const doc = (t: string, suelto: boolean, m?: string, cel?: boolean): unknown => CORE['documentoDelTexto']!(t, suelto, m, cel);
    expect(doc('CI 4412345', false)).toEqual({ valor: '4412345', rotulado: true });
    expect(doc('DNI 30.123.456', false, 'AR')).toEqual({ valor: '30.123.456', rotulado: true });
    expect(doc('mi carnet de identidad es 4412345', false)).toEqual({ valor: '4412345', rotulado: true });
    expect(doc('LP4412345-1A', true)).toEqual({ valor: 'LP4412345-1A', rotulado: false });
    expect(doc('4412345', true)).toEqual({ valor: '4412345', rotulado: false });
    expect(doc('4412345', false)).toEqual({ valor: '', rotulado: false });
    expect(doc('71234567', true, 'BO')).toEqual({ valor: '', rotulado: false });
    expect(doc('71234567', true, 'BO', true)).toEqual({ valor: '71234567', rotulado: false });
    expect(doc('celular 4412345', true)).toEqual({ valor: '', rotulado: false });
    expect(doc('NIT 4412345', true)).toEqual({ valor: '', rotulado: false });
  });
  it('el texto libre y la palabra de control', () => {
    expect(CORE['textoLibreValido']!('Quillacollo', 120, true)).toBe('Quillacollo');
    expect(CORE['textoLibreValido']!('Tarija, 4412345', 120, true)).toBe('');
    expect(CORE['textoLibreValido']!('envío por flota', 120, true)).toBe('');
    expect(CORE['textoLibreValido']!('envío por flota', 120, false)).toBe('envío por flota');
    expect(CORE['esControl']!('quiero pagar')).toBe(true);
    expect(CORE['esControl']!('Quillacollo')).toBe(false);
    expect(CORE['esControl']!('gracias por todo')).toBe(true);
  });
  it('el saludo da el nombre capitalizado, y una cortesía no se toma por nombre', () => {
    expect(CORE['nombreDeSaludo']!('Hola, soy Oscar', [])).toBe('Oscar');
    expect(CORE['nombreDeSaludo']!('Hola soy Gracias', [])).toBe('');
  });
});
