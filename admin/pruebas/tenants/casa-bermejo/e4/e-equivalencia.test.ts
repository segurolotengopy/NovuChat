/**
 * E4 · PIEZA E — EQUIVALENCIA del cobro por alias de Argentina: `Flujos/src/modulos/cobros/alias-ars.js` (`aa*`) contra lo que hacían las `bm*` de Casa Bermejo en 0627c8b9
 * (`bm-venta.js:772-779`, `:1546-1640` y `bm.js:251-265`).
 *
 * El golden (`e.golden.json`) guarda las ENTRADAS y las SALIDAS NORMALIZADAS de las `bm*`, sin el objeto de `vxDerivar` ni el de `vxAvisoConsulta` (que se sustituyen por un doble que solo nombra el motivo o la clave: esas dos
 * funciones siguen en el flujo hasta E5). Se graba UNA vez, con `GRABAR_E4=1` (es lo único que carga las `bm*`); en el CI solo se lee, y `aa*` debe devolver lo mismo, caso por caso.
 * Además hay valores LITERALES escritos a mano (el golden dice «igual que antes», no «correcto») y la prueba NEGADA de la prohibición 3: ninguna frase del módulo afirma un pago, contra `vxSeguro` (cargado con `cargarFuenteConDatos`) y contra `CB_PROHIBIDAS` directo.
 * La pieza no copia el filtro: Bermejo no tiene `vdSeguro`, su filtro es `vxSeguro`.
 *
 * Las frases salen de `e.datos.json` (el fragmento que el integrador une en `config-base.json`). Los literales de dinero y de alias son valores de prueba, no de un comercio.
 * Defecto previo, fuera de E4: el alias nombra una sola diferencia; aquí se conserva la conducta exacta.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../../core/fuente-vm';
import { cargarFuenteConDatos } from '../datos-del-comercio';
import { RUTAS_PROPIAS_E3 } from '../librerias-comunes-e3';

const GOLDEN = new URL('./e.golden.json', import.meta.url);
// El fragmento e.datos.json ya está unido en `config-base.json` (E4, integración): la prueba lee de allí SOLO las claves de la pieza.
const DATOS = new URL('../../../../scripts/datos/casa-bermejo/config-base.json', import.meta.url);
const CLAVES = ['aliasCoincide', 'aliasMontoDistintoLeido', 'aliasMontoDistintoLeidoSinPedido', 'aliasMontoDistinto', 'aliasMontoDistintoSinPedido', 'aliasNoMuestraAlias', 'aliasNoMuestraAliasSinAlias', 'avisoAliasOk', 'avisoAliasOkSinPedido'];
const GRABAR = process.env['GRABAR_E4'] === '1';
type Fn = (...a: unknown[]) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const J = <T>(x: T): T => JSON.parse(JSON.stringify(x === undefined ? null : x)) as T;

// ---- la pieza nueva y sus dependencias (como las arma el flujo: cobro.js, boton-del-catalogo.js, carrito.js, frase.js y textos-de-tienda.js antes de alias-ars.js)
const A = cargarFuente<Record<string, any>>([ // eslint-disable-line @typescript-eslint/no-explicit-any
  'Flujos/src/modulos/venta-digital/cobro.js', 'Flujos/src/modulos/catalogo-web/boton-del-catalogo.js', 'Flujos/src/modulos/venta-digital/carrito.js', 'Flujos/src/core/texto/frase.js', 'Flujos/src/core/texto/textos-de-tienda.js', 'Flujos/src/modulos/cobros/alias-ars.js',
], ['aaCuerpoPedir', 'aaCuerpoCotejar', 'aaResultadoPedir', 'aaResultadoCotejo', 'aaLectura', 'aaPideAlias', 'aaCrear', 'AA_ID_PAGAR', 'AA_CODIGOS_COTEJO', 'ctFrase', 'vcMonto', 'ttTextoDeAlias', 'CB_PROHIBIDAS']);
const a = (n: string): Fn => A[n] as Fn;
const FRASES = Object.fromEntries(CLAVES.map((k) => [k, (JSON.parse(readFileSync(DATOS, 'utf8')) as { frases: Record<string, string> }).frases[k] as string]));
const d = {
  frase: (clave: string, valores: Rep): string => a('ctFrase')(FRASES[clave], valores) as string,
  monto: (c: number, m: string): string => a('vcMonto')(c, m) as string,
  textoDeAlias: (o: Rep, usted: boolean): string => a('ttTextoDeAlias')(o, usted) as string,
};
const D = a('aaCrear')(d) as { decidirPedido: Fn; decidirComprobante: Fn };

// ---- la rejilla de entradas (solo se arma al grabar; en el CI el golden es la única fuente)
const AHORA = Date.parse('2026-12-16T12:00:00Z');
const MIN = 60000;
const PEDIDO = 'wa_abc123';
const FROM = ['54', '9', '11', '5550', '0001'].join('');
const ALIAS = 'casa.demo.pagos';
const MONTO = 4500000;
const abierto = (extra: Rep = {}): Rep => ({ statusCode: 200, body: { estado: 'abierto', alias: ALIAS, montoCentavos: MONTO, moneda: 'ARS', venceEn: new Date(AHORA + 30 * MIN).toISOString(), ...extra } });
const RESP_PEDIR: unknown[] = [
  { statusCode: 200, body: { estado: 'ok' } }, { statusCode: 200, body: { estado: 'vencido' } }, { statusCode: 200, body: { estado: 'en_revision' } }, { statusCode: 200, body: { estado: 'cerrado' } }, { statusCode: 200, body: { estado: 'otro' } }, { statusCode: 200, body: {} },
  abierto(), abierto({ venceEn: new Date(AHORA + 10 * MIN).toISOString() }), abierto({ venceEn: new Date(AHORA + 45 * MIN).toISOString() }), abierto({ venceEn: new Date(AHORA - 5 * MIN).toISOString() }), abierto({ venceEn: new Date(AHORA + 90 * 1000).toISOString() }),
  abierto({ titular: 'Casa Demo SRL' }), abierto({ titular: '  Ana M. Pérez  ' }), abierto({ titular: 'Ana.Pérez' }), abierto({ titular: 'S.R.L' }), abierto({ titular: 'Ab' }), abierto({ titular: 'Ana <b>' }), abierto({ titular: 'x'.repeat(61) }), abierto({ titular: 'María D\'Angelo-Ruiz' }), abierto({ titular: 42 }),
  abierto({ enlace: 'https://pago.ejemplo.test/x' }), abierto({ enlace: 'http://pago.ejemplo.test/x' }), abierto({ enlace: 'javascript:alert(1)' }), abierto({ enlace: 'https://' }), abierto({ enlace: 'https://a b' }), abierto({ enlace: 123 }), abierto({ enlace: '' }), abierto({ enlace: 'ftp://pago.ejemplo.test' }), abierto({ titular: 'Casa Demo SRL', enlace: 'https://pago.ejemplo.test/x?a=1' }),
  abierto({ alias: 'abc' }), abierto({ alias: 'con espacios aaaa' }), abierto({ alias: 'a'.repeat(31) }), abierto({ alias: 12345678 }), abierto({ alias: undefined }),
  abierto({ montoCentavos: 4500050 }), abierto({ montoCentavos: 0 }), abierto({ montoCentavos: -100 }), abierto({ montoCentavos: '4500000' }), abierto({ montoCentavos: 4500000.5 }),
  abierto({ venceEn: 'mañana' }), abierto({ venceEn: undefined }), abierto({ venceEn: 1766e9 }),
  { statusCode: 409, body: { error: 'cerrado' } }, { statusCode: 409, body: { error: 'otro' } }, { statusCode: 400, body: { error: 'cerrado' } }, { statusCode: 500, body: {} }, { statusCode: 502 }, { statusCode: '200', body: { estado: 'ok' } },
  { statusCode: 200, body: JSON.stringify({ estado: 'ok' }) }, { statusCode: 200, body: 'no es json' }, { statusCode: 200, body: [1, 2] }, { statusCode: 200, body: null }, { statusCode: 200 }, { body: { estado: 'ok' } }, {}, null, 'texto', 42,
];
const RESP_COTEJO: unknown[] = [
  ...(A['AA_CODIGOS_COTEJO'] as string[]).map((c) => ({ statusCode: 200, body: { codigo: c, intentosRestantes: 2, reintento: false } })),
  { statusCode: 200, body: { codigo: 'monto_distinto', montoLeidoCentavos: 4400000 } }, { statusCode: 200, body: { codigo: 'monto_distinto', montoLeidoCentavos: 0 } }, { statusCode: 200, body: { codigo: 'monto_distinto', montoLeidoCentavos: -5 } }, { statusCode: 200, body: { codigo: 'monto_distinto', montoLeidoCentavos: 1.5 } },
  { statusCode: 200, body: { codigo: 'monto_distinto', montoLeidoCentavos: '4400000' } }, { statusCode: 200, body: { codigo: 'monto_distinto', montoLeidoCentavos: null } },
  { statusCode: 200, body: { codigo: 'ok', montoLeidoCentavos: 4400000 } }, { statusCode: 200, body: { codigo: 'alias_distinto', montoLeidoCentavos: 4400000 } },
  { statusCode: 200, body: { codigo: 'OK' } }, { statusCode: 200, body: { codigo: 'acreditado' } }, { statusCode: 200, body: { codigo: 7 } }, { statusCode: 200, body: {} },
  { statusCode: 409, body: { error: 'cerrado' } }, { statusCode: 409, body: { codigo: 'ok' } }, { statusCode: 400, body: { codigo: 'ok' } }, { statusCode: 500, body: {} }, { statusCode: 502 },
  { statusCode: 200, body: JSON.stringify({ codigo: 'ok' }) }, { statusCode: 200, body: 'no es json' }, { statusCode: 200, body: null }, { body: { codigo: 'ok' } }, {}, null, 'texto',
];
const gem = (o: unknown): Rep => ({ candidates: [{ content: { parts: [{ text: typeof o === 'string' ? o : JSON.stringify(o) }] } }] });
const RESP_GEMINI: unknown[] = [
  gem({ monto: '45.000,00', alias: ALIAS, fecha: '16/12/2026', hora: '09:30', operacion: 'OP123456' }), gem({ monto: 45000, cuentaDestino: ALIAS, fecha: '16/12/2026' }), gem({ monto: '45000', alias: '', cuentaDestino: 'otra.cuenta.xx', operacion: 987654 }),
  gem({ monto: '45000', alias: 'a'.repeat(80), operacion: 'o'.repeat(80) }), gem({ monto: '45000', alias: 'con\ncontrol\u0007 y   espacios' }), gem({ alias: ALIAS }), gem({}), gem('sin objeto'), gem('{"monto":"1"} y otro {"monto":"2"}'), gem({ monto: '45000', alias: { x: 1 }, operacion: true }),
  { error: { message: 'x' } }, { content: JSON.stringify({ monto: '10', alias: ALIAS }) }, { text: JSON.stringify({ monto: '10', cuentaDestino: ALIAS }) }, null, undefined, 'texto', {},
];
const PEDIDOS_ID: unknown[] = [PEDIDO, 'wa_', 'abc', undefined, null, '', 'wa_' + 'a'.repeat(60), 'wa_' + 'a'.repeat(61), 'wa_a b', 'wa_ñ', 12345];
const FROMS: unknown[] = [FROM, '12345678', '1234567', '1'.repeat(15), '1'.repeat(16), 'abc', '+5491\x3155\x35\x30\x30\x30\x30\x31', undefined, null, '', Number(FROM)];
const IDS_META: unknown[] = ['wamid.HBg=+x', 'abc', '', undefined, 'con espacio', 'x'.repeat(120), 'x'.repeat(121), 'ñ'];
const LEIDOS: unknown[] = [
  { monto: '45.000,00', alias: ALIAS, fecha: '16/12/2026', hora: '09:30', operacion: 'OP1' }, { monto: 45000, alias: ALIAS }, { monto: null, alias: null }, { monto: undefined }, { monto: '', operacion: 99 }, {}, null, undefined, 'texto', [1], { monto: {} },
];
const PAGAR: { seleccionId?: unknown; n?: unknown; completoAntes?: unknown; crudo?: unknown }[] = [
  { seleccionId: 'pedido:alias', n: 'hola', crudo: 'Hola' }, { seleccionId: 'pedido:otro', n: 'pagar', crudo: 'Pagar' }, { seleccionId: 'otro:alias', n: 'pagar', crudo: 'Pagar' },
  { n: 'pagar', crudo: 'Pagar' }, { n: 'quiero pagar', crudo: 'Quiero pagar' }, { n: 'como puedo pagar', crudo: '¿Cómo puedo pagar?' }, { n: 'se puede pagar con tarjeta', crudo: 'se puede pagar con tarjeta' }, { n: 'mandame el qr', crudo: 'Mándame el QR' },
  { n: 'confirmo', crudo: 'Confirmo', completoAntes: true }, { n: 'confirmo', crudo: 'Confirmo', completoAntes: false }, { n: 'confirmo', crudo: 'Confirmo' }, { n: 'confirmo', crudo: 'Confirmo', completoAntes: 'true' }, { n: 'si confirmo', crudo: 'Sí, confirmo', completoAntes: true },
  { n: 'confirmado', crudo: 'Confirmado', completoAntes: true }, { n: 'confirmo mi direccion', crudo: 'Confirmo mi dirección', completoAntes: true }, { n: 'confirmo el pedido', crudo: 'Confirmo el pedido' }, { n: 'confirmo?', crudo: 'Confirmo?', completoAntes: true },
  { n: 'hola', crudo: 'Hola' }, { n: '', crudo: '' }, { n: null, crudo: null }, { n: undefined, crudo: undefined }, { seleccionId: '', n: 'pagar', crudo: 'pagar' }, { seleccionId: null, n: 'me lo llevo', crudo: 'me lo llevo' },
];
const MONTOS_CENT: unknown[] = [MONTO, 0, undefined, -1];
const ALIAS_AR: unknown[] = [ALIAS, '', undefined];

type Caso = { id: string; fn: string; entrada: Rep; salida?: unknown };
function rejilla(): Caso[] {
  const c: Caso[] = [];
  const add = (fn: string, entrada: Rep): void => { c.push({ id: fn + '#' + c.filter((x) => x.fn === fn).length, fn, entrada }); };
  for (const p of PEDIDOS_ID) for (const f of FROMS) add('cuerpoPedir', { pedidoId: p, from: f });
  for (const p of [PEDIDO, 'abc', undefined]) for (const f of [FROM, 'abc']) for (const i of IDS_META) for (const l of [true, 'true']) add('cuerpoCotejar', { pedidoId: p, from: f, idMeta: i, legible: l, leido: LEIDOS[0] });
  for (const l of [true, false, 'true', undefined]) for (const lei of LEIDOS) add('cuerpoCotejar', { pedidoId: PEDIDO, from: FROM, idMeta: 'wamid.HBg=+x', legible: l, leido: lei });
  for (const r of RESP_PEDIR) add('resultadoPedir', { resp: r });
  for (const r of RESP_COTEJO) add('resultadoCotejo', { resp: r });
  for (const r of RESP_GEMINI) add('lectura', { resp: r });
  for (const p of PAGAR) add('pideAlias', { ...p });
  for (const r of [undefined, ...RESP_PEDIR]) for (const usted of [false, true]) add('decidirPedido', { pedidoId: PEDIDO, from: FROM, aliasPedir: r, ahora: AHORA, usted });
  for (const [p, f] of [['abc', FROM], [PEDIDO, 'abc'], [undefined, undefined]] as const) for (const r of [undefined, { statusCode: 200, body: { estado: 'ok' } }]) add('decidirPedido', { pedidoId: p, from: f, aliasPedir: r, ahora: AHORA, usted: false });
  for (const r of [...RESP_COTEJO, null]) for (const m of MONTOS_CENT) for (const al of ALIAS_AR) add('decidirComprobante', { respCotejo: r, aliasMontoCent: m, aliasAr: al, ahora: AHORA });
  return c;
}

// ---- lo que hace la pieza nueva sobre una entrada (con la forma normalizada del golden)
function normalizarAa(r: Rep): Rep {
  if (r && r['tipo'] === 'derivar') return { tipo: 'derivar_stub', motivo: r['motivo'], ...r['extras'] };
  if (r && r['tipo'] === 'alias_pedir') { const { avisoMotivo, ...resto } = r; return { ...resto, aviso: { clave: avisoMotivo, repetido: true, motivo: '' } }; }
  return r;
}
function conAa(x: Caso): unknown {
  const e = x.entrada;
  const auxDe = (): Rep => ({ esPregunta: () => e['aux']['esPregunta'], quierePagar: () => e['aux']['quierePagar'], confirmoASecas: () => e['aux']['confirmoASecas'] });
  switch (x.fn) {
    case 'cuerpoPedir': return a('aaCuerpoPedir')(e['pedidoId'], e['from']);
    case 'cuerpoCotejar': return a('aaCuerpoCotejar')(e['pedidoId'], e['from'], e['idMeta'], e['legible'], e['leido']);
    case 'resultadoPedir': return a('aaResultadoPedir')(e['resp']);
    case 'resultadoCotejo': return a('aaResultadoCotejo')(e['resp']);
    case 'lectura': return a('aaLectura')(e['resp']);
    case 'pideAlias': return a('aaPideAlias')(e['seleccionId'], e['n'], e['completoAntes'], e['crudo'], auxDe());
    case 'decidirPedido': return normalizarAa(D.decidirPedido(e));
    case 'decidirComprobante': return normalizarAa(D.decidirComprobante(e));
    default: throw new Error('función desconocida en el golden: ' + x.fn);
  }
}

// ---- lo que hacían las bm* (solo con GRABAR_E4=1)
function grabar(): void {
  const RUTAS = [
    'Flujos/src/modulos/venta-digital/cobro.js', 'Flujos/src/modulos/venta-digital/diferencias.js', 'Flujos/src/modulos/pedidos/comprobante-diferencias.js', 'Flujos/src/modulos/venta-digital/avisos.js', 'Flujos/src/modulos/venta-digital/conversacion.js', 'Flujos/src/modulos/venta-digital/carrito.js', 'Flujos/src/modulos/venta-digital/catalogo-externo.js',
    'Flujos/src/core/sin-agente/mensajes.js', 'Flujos/src/core/texto/filtro-redaccion.js', 'Flujos/src/core/texto/negativa-sin-respaldo.js', 'Flujos/src/core/texto/filtro-redaccion-opciones.js', 'Flujos/src/modulos/venta-digital/texto-del-modelo.js', 'Flujos/src/core/texto/identidad.js', 'Flujos/src/modulos/pedidos/confirmar-pedido.js', 'Flujos/src/modulos/productos/palabra-tolerante.js', 'Flujos/src/modulos/catalogo-web/boton-del-catalogo.js', 'Flujos/src/core/texto/utilidades-de-texto.js', 'Flujos/src/core/texto/celular.js', 'Flujos/src/core/texto/textos-de-tienda.js', 'Flujos/src/modulos/venta-digital/montos-del-texto.js', 'Flujos/src/modulos/pedidos/pedido-con-qr-abierto.js', 'Flujos/src/modulos/pedidos/destino-unico.js', 'Flujos/src/modulos/catalogo-web/moneda-del-carrito.js', 'Flujos/src/modulos/pedidos/envio.js', 'Flujos/src/core/conversacion/respuesta-coherente.js', 'Flujos/src/modulos/pedidos/consultas-del-cliente.js', 'Flujos/clientes/casa-bermejo/src/lib/externo-base.js', 'Flujos/clientes/casa-bermejo/src/lib/externo-motor.js', 'Flujos/clientes/casa-bermejo/src/lib/externo-pedido.js', 'Flujos/clientes/casa-bermejo/src/lib/externo-resolver.js', 'Flujos/clientes/casa-bermejo/src/lib/externo-modelo.js', 'Flujos/src/modulos/venta-digital/nodos/_comun.js',
    'Flujos/src/core/texto/frase.js', 'Flujos/src/modulos/venta-digital/datos-del-comercio.js',
  ];
  // Dobles SOLO de lo que sigue fuera de la pieza: la derivación y el aviso (que nombran el motivo o la clave) y el nodo del cotejo. `__COT`: la respuesta del cotejo (null = el nodo no corrió).
  const dobles = '(__COT = null, vxDerivar = function (c, m) { return { tipo: "derivar_stub", motivo: m }; }, vxAvisoConsulta = function (c, k) { return { clave: k, repetido: true, motivo: "" }; }, cnNodo = function (n) { return n === "Cotejar en el servidor" && __COT !== null; }, cnPrimero = (function (previo) { return function (n) { return n === "Cotejar en el servidor" ? __COT : previo(n); }; })(cnPrimero), 1)';
  const B = cargarFuenteConDatos<Record<string, any>>(RUTAS, [ // eslint-disable-line @typescript-eslint/no-explicit-any
    'vxPideAlias', 'vxCuerpoPedirAlias', 'vxCuerpoCotejarAlias', 'vxAliasPedirResultado', 'vxAliasCotejoResultado', 'vxLecturaAlias', 'vxResolverAliasPedir', 'vxResolverComprobanteAlias', 'vxEsPregunta', 'vxQuierePagar', 'VX_CONFIRMO_A_SECAS', 'DOBLES=' + dobles, 'PONER_COT=function (v) { __COT = v; }',
  ]);
  const b = (n: string): Fn => B[n] as Fn;
  const casos = rejilla();
  for (const x of casos) {
    const e = x.entrada;
    switch (x.fn) {
      case 'cuerpoPedir': x.salida = J(b('vxCuerpoPedirAlias')(e['pedidoId'], e['from'])); break;
      case 'cuerpoCotejar': x.salida = J(b('vxCuerpoCotejarAlias')(e['pedidoId'], e['from'], e['idMeta'], e['legible'], e['leido'])); break;
      case 'resultadoPedir': x.salida = J(b('vxAliasPedirResultado')(e['resp'])); break;
      case 'resultadoCotejo': x.salida = J(b('vxAliasCotejoResultado')(e['resp'])); break;
      case 'lectura': x.salida = J(b('vxLecturaAlias')(e['resp'])); break;
      case 'pideAlias': {
        // Las tres decisiones del flujo, con sus valores REALES de las bm*, quedan en la entrada (la pieza las recibe por `aux`).
        e['aux'] = { esPregunta: b('vxEsPregunta')(e['crudo']) as boolean, quierePagar: b('vxQuierePagar')(e['n'], e['crudo']) as boolean, confirmoASecas: (B['VX_CONFIRMO_A_SECAS'] as RegExp).test(String(e['n'] || '')) };
        x.salida = J(b('vxPideAlias')(e['seleccionId'], e['n'], e['completoAntes'], e['crudo']));
        break;
      }
      case 'decidirPedido': {
        b('PONER_COT')(null);
        x.salida = J(b('vxResolverAliasPedir')({ ficha: { aliasPedidoId: e['pedidoId'] }, from: e['from'], aliasPedir: e['aliasPedir'], ahora: e['ahora'], base: { tratamiento: e['usted'] ? 'usted' : 'tu' } }));
        break;
      }
      case 'decidirComprobante': {
        b('PONER_COT')(e['respCotejo'] === undefined ? undefined : e['respCotejo']);
        x.salida = J(b('vxResolverComprobanteAlias')({ ficha: { aliasMontoCent: e['aliasMontoCent'], aliasAr: e['aliasAr'] }, ahora: e['ahora'] }));
        break;
      }
      default: throw new Error('función desconocida: ' + x.fn);
    }
    x.entrada = J(e);
  }
  writeFileSync(GOLDEN, JSON.stringify({ base: '0627c8b9', casos: casos.map((x) => ({ id: x.id, fn: x.fn, entrada: x.entrada, salida: x.salida })) }, null, 1) + '\n');
}
if (GRABAR) grabar();

// Un valor `undefined` no viaja por el golden (JSON): `J` lo vuelve null y un cuerpo sin ese campo se lee igual; lo que importa es que `aa*` reciba lo MISMO que las bm* recibieron al grabar.
const golden = JSON.parse(readFileSync(GOLDEN, 'utf8')) as { base: string; casos: Caso[] };

describe('E4 · E: aa* da exactamente lo que daban las bm* (golden de 0627c8b9)', () => {
  const fns = ['cuerpoPedir', 'cuerpoCotejar', 'resultadoPedir', 'resultadoCotejo', 'lectura', 'pideAlias', 'decidirPedido', 'decidirComprobante'];
  for (const fn of fns) {
    it(`${fn}: todos los casos del golden coinciden`, () => {
      const casos = golden.casos.filter((x) => x.fn === fn);
      expect(casos.length).toBeGreaterThan(10);
      // Se compara el contenido, sin importar el orden de las claves.
      const canon = (v: unknown): string => JSON.stringify(v, (_k, y: unknown) => (y !== null && typeof y === 'object' && !Array.isArray(y) ? Object.fromEntries(Object.entries(y as Rep).sort(([p], [q]) => (p < q ? -1 : 1))) : y));
      const malos = casos.filter((x) => canon(J(conAa(x))) !== canon(x.salida)).map((x) => x.id);
      expect(malos).toEqual([]);
    });
  }
  it('cubre cada código de cotejo, el 409 «cerrado», la caída del servicio y el cotejo que no corrió', () => {
    const codigos = new Set(golden.casos.filter((x) => x.fn === 'resultadoCotejo').map((x) => (x.salida as Rep)['codigo']));
    for (const c of [...(A['AA_CODIGOS_COTEJO'] as string[]), 'sin_cotejo']) expect(codigos.has(c)).toBe(true);
    const pedidos = new Set(golden.casos.filter((x) => x.fn === 'decidirPedido').map((x) => (x.salida as Rep)['tipo'] + ':' + ((x.salida as Rep)['motivo'] ?? '')));
    for (const t of ['alias_pedir:', 'alias_texto:', 'alias_cerrado:', 'derivar_stub:alias_problema', 'derivar_stub:alias_vencido', 'derivar_stub:alias_en_revision']) expect(pedidos.has(t)).toBe(true);
    const comprobantes = new Set(golden.casos.filter((x) => x.fn === 'decidirComprobante').map((x) => (x.salida as Rep)['tipo'] + ':' + ((x.salida as Rep)['resultado'] ?? (x.salida as Rep)['motivo'] ?? '')));
    for (const t of ['comprobante:cuadra', 'comprobante_pedir:reintentar', 'comprobante_pedir:ilegible', 'derivar_stub:comprobante_ya_visto', 'derivar_stub:alias_vencido', 'derivar_stub:alias_en_revision', 'derivar_stub:comprobante_sin_cotejo']) expect(comprobantes.has(t)).toBe(true);
  });
});

describe('E4 · E: valores literales, escritos a mano', () => {
  const abiertoOk = (extra: Rep = {}): Rep => abierto(extra);
  it('los cuerpos: solo con un pedido «wa_…» y un teléfono de 8 a 15 dígitos; el teléfono es el de `from`', () => {
    expect(J(a('aaCuerpoPedir')('wa_abc', FROM))).toEqual({ v: 1, pedidoId: 'wa_abc', telefono: FROM });
    expect(a('aaCuerpoPedir')('abc', FROM)).toBeNull();
    expect(a('aaCuerpoPedir')('wa_abc', '+' + FROM)).toBeNull();
    expect(a('aaCuerpoPedir')('wa_abc', '1234567')).toBeNull();
    expect(J(a('aaCuerpoCotejar')('wa_abc', FROM, 'wamid.X1', true, { monto: 45000, alias: 'a', fecha: 'f', hora: 'h', operacion: 'o' }))).toEqual({ v: 1, pedidoId: 'wa_abc', telefono: FROM, idMeta: 'wamid.X1', legible: true, leido: { monto: 45000, alias: 'a', fecha: 'f', hora: 'h', operacion: 'o' } });
    expect(a('aaCuerpoCotejar')('wa_abc', FROM, 'con espacio', true, {})).toBeNull();
    expect((a('aaCuerpoCotejar')('wa_abc', FROM, 'wamid.X1', 'true', null) as Rep)['legible']).toBe(false);
  });
  it('el resultado del pedido: abierto válido; titular con punto interno y enlace no https se descartan; 409 «cerrado»; la caída es «problema»', () => {
    expect(J(a('aaResultadoPedir')(abiertoOk({ titular: 'Casa Demo SRL', enlace: 'https://pago.ejemplo.test/x' })))).toEqual({ tipo: 'abierto', alias: ALIAS, montoCentavos: MONTO, venceMs: AHORA + 30 * MIN, titular: 'Casa Demo SRL', enlace: 'https://pago.ejemplo.test/x' });
    expect((a('aaResultadoPedir')(abiertoOk({ titular: 'Ana.Pérez' })) as Rep)['titular']).toBe('');
    expect((a('aaResultadoPedir')(abiertoOk({ titular: 'S.R.L' })) as Rep)['titular']).toBe('');
    expect((a('aaResultadoPedir')(abiertoOk({ titular: 'Ana M. Pérez' })) as Rep)['titular']).toBe('Ana M. Pérez');
    expect((a('aaResultadoPedir')(abiertoOk({ enlace: 'http://pago.ejemplo.test/x' })) as Rep)['enlace']).toBe('');
    expect((a('aaResultadoPedir')(abiertoOk({ enlace: 'javascript:alert(1)' })) as Rep)['enlace']).toBe('');
    expect(J(a('aaResultadoPedir')({ statusCode: 409, body: { error: 'cerrado' } }))).toEqual({ tipo: 'cerrado' });
    expect(J(a('aaResultadoPedir')({ statusCode: 409, body: { error: 'otro' } }))).toEqual({ tipo: 'problema' });
    expect(J(a('aaResultadoPedir')(null))).toEqual({ tipo: 'problema' });
    expect(J(a('aaResultadoPedir')(abiertoOk({ montoCentavos: 4500050 })))).toEqual({ tipo: 'problema' });
    expect(J(a('aaResultadoPedir')(abiertoOk({ alias: 'abc' })))).toEqual({ tipo: 'problema' });
  });
  it('el resultado del cotejo: cada código de la lista; todo lo demás es «sin_cotejo»; el monto leído solo viaja con «monto_distinto»', () => {
    for (const c of ['ok', 'monto_distinto', 'alias_distinto', 'vencido', 'repetido', 'ilegible', 'en_revision']) expect((a('aaResultadoCotejo')({ statusCode: 200, body: { codigo: c } }) as Rep)['codigo']).toBe(c);
    expect(J(a('aaResultadoCotejo')({ statusCode: 200, body: { codigo: 'monto_distinto', montoLeidoCentavos: 4400000 } }))).toEqual({ codigo: 'monto_distinto', montoLeidoCentavos: 4400000 });
    expect(J(a('aaResultadoCotejo')({ statusCode: 200, body: { codigo: 'ok', montoLeidoCentavos: 4400000 } }))).toEqual({ codigo: 'ok', montoLeidoCentavos: null });
    for (const r of [{ statusCode: 409, body: { error: 'cerrado' } }, { statusCode: 400, body: { codigo: 'ok' } }, { statusCode: 500 }, { statusCode: 200, body: { codigo: 'acreditado' } }, { statusCode: 200, body: 'no es json' }, null, undefined]) expect(J(a('aaResultadoCotejo')(r))).toEqual({ codigo: 'sin_cotejo', montoLeidoCentavos: null });
  });
  it('la lectura: sin alias usa la cuenta destino; dos objetos en el texto son ilegibles', () => {
    expect((a('aaLectura')(gem({ monto: '45000', cuentaDestino: ALIAS })) as Rep)['leido']['alias']).toBe(ALIAS);
    expect((a('aaLectura')(gem({ monto: '45000', alias: 'otro.alias.xx', cuentaDestino: ALIAS, operacion: 'OP1' })) as Rep)['leido']).toMatchObject({ alias: 'otro.alias.xx', operacion: 'OP1' });
    expect((a('aaLectura')(gem('{"monto":"1"} y otro {"monto":"2"}')) as Rep)['legible']).toBe(false);
  });
  it('pedir el alias: el botón con su id exacto, «pagar», y «confirmo» a secas solo con el pedido completo', () => {
    expect(a('AA_ID_PAGAR')).toBe('pedido:alias');
    const aux = (esP: boolean, pagar: boolean, secas: boolean): Rep => ({ esPregunta: () => esP, quierePagar: () => pagar, confirmoASecas: () => secas });
    expect(a('aaPideAlias')('pedido:alias', 'hola', false, 'Hola', aux(false, false, false))).toBe(true);
    expect(a('aaPideAlias')('pedido:otro', 'pagar', true, 'Pagar', aux(false, true, false))).toBe(false);
    expect(a('aaPideAlias')('', 'pagar', false, 'Pagar', aux(false, true, false))).toBe(true);
    expect(a('aaPideAlias')('', 'pagar', false, '¿Pagar?', aux(true, true, false))).toBe(false);
    expect(a('aaPideAlias')('', 'confirmo', true, 'Confirmo', aux(false, true, true))).toBe(true);
    expect(a('aaPideAlias')('', 'confirmo', false, 'Confirmo', aux(false, true, true))).toBe(false);
    expect(a('aaPideAlias')('', 'confirmo', 'true', 'Confirmo', aux(false, true, true))).toBe(false);
  });
  it('pedir: antes de la llamada se pide al servidor con el aviso planeado; con alias abierto el texto lleva alias y minutos; «cerrado» no promete nada; la caída pasa con recepción', () => {
    const base = { pedidoId: PEDIDO, from: FROM, ahora: AHORA, usted: false };
    expect(J(D.decidirPedido({ ...base, aliasPedir: undefined }))).toEqual({ tipo: 'alias_pedir', avisoMotivo: 'alias_problema', avisoSi: 'pedir_fallo', servidor: { ruta: 'pedirAliasArs', cuerpo: { v: 1, pedidoId: PEDIDO, telefono: FROM } }, cancelarCobro: false });
    const r = J(D.decidirPedido({ ...base, aliasPedir: abiertoOk({ venceEn: new Date(AHORA + 45 * MIN).toISOString() }) })) as Rep;
    expect(r['tipo']).toBe('alias_texto');
    expect(r['texto']).toContain(ALIAS);
    expect(r['texto']).toContain('ARS 45.000');
    expect(r['texto']).toContain('30 minutos');
    expect(r['patch']).toEqual({ aliasEstado: 'abierto', aliasVenceMs: AHORA + 45 * MIN, aliasMontoCent: MONTO, aliasAr: ALIAS });
    expect((J(D.decidirPedido({ ...base, aliasPedir: abiertoOk({ venceEn: new Date(AHORA - 5 * MIN).toISOString() }) })) as Rep)['texto']).toContain('1 minutos');
    expect((J(D.decidirPedido({ ...base, usted: true, aliasPedir: abiertoOk() })) as Rep)['texto']).toContain('transfiera');
    expect(J(D.decidirPedido({ ...base, aliasPedir: { statusCode: 409, body: { error: 'cerrado' } } }))).toEqual({ tipo: 'alias_cerrado', aviso: null, avisoSi: 'pedir_fallo' });
    expect(J(D.decidirPedido({ ...base, aliasPedir: null }))).toEqual({ tipo: 'derivar', motivo: 'alias_problema', extras: { avisoSi: 'pedir_fallo', patch: { aliasEstado: 'fin' } } });
    expect(J(D.decidirPedido({ ...base, pedidoId: 'abc' }))).toEqual({ tipo: 'derivar', motivo: 'alias_problema', extras: { patch: { aliasEstado: 'fin' } } });
    expect((J(D.decidirPedido({ ...base, aliasPedir: { statusCode: 200, body: { estado: 'ok' } } })) as Rep)['texto']).toBe(FRASES['aliasCoincide']);
  });
  it('el comprobante: coincide (sin decir que se acreditó), monto distinto con y sin lo leído, alias distinto, ilegible, y lo demás pasa con recepción', () => {
    const cot = (codigo: string, extra: Rep = {}): Rep => ({ statusCode: 200, body: { codigo, ...extra } });
    const base = { aliasMontoCent: MONTO, aliasAr: ALIAS, ahora: AHORA };
    const ok = J(D.decidirComprobante({ ...base, respCotejo: cot('ok') })) as Rep;
    expect(ok).toMatchObject({ tipo: 'comprobante', resultado: 'cuadra', diferencia: '', totalTexto: 'ARS 45.000', aviso: { clave: 'alias_ok', repetido: false, motivo: 'pago por alias: el comprobante llegó y los datos coinciden con el pedido (ARS 45.000); revisa tu cuenta' }, patch: { aliasEstado: 'fin', comprobanteMs: AHORA } });
    expect((J(D.decidirComprobante({ ...base, aliasMontoCent: 0, respCotejo: cot('ok') })) as Rep)['aviso']['motivo']).toBe('pago por alias: el comprobante llegó y los datos coinciden con el pedido; revisa tu cuenta');
    expect((J(D.decidirComprobante({ ...base, respCotejo: cot('monto_distinto', { montoLeidoCentavos: 4400000 }) })) as Rep)['diferencia']).toBe('el comprobante dice ARS 44.000 y tu pedido es de ARS 45.000');
    expect((J(D.decidirComprobante({ ...base, aliasMontoCent: 0, respCotejo: cot('monto_distinto', { montoLeidoCentavos: 4400000 }) })) as Rep)['diferencia']).toBe('el comprobante dice ARS 44.000');
    expect((J(D.decidirComprobante({ ...base, respCotejo: cot('monto_distinto') })) as Rep)['diferencia']).toBe('el monto no coincide con el de tu pedido (ARS 45.000)');
    expect((J(D.decidirComprobante({ ...base, aliasMontoCent: 0, respCotejo: cot('monto_distinto') })) as Rep)['diferencia']).toBe('el monto no coincide con el de tu pedido');
    expect((J(D.decidirComprobante({ ...base, respCotejo: cot('alias_distinto') })) as Rep)['diferencia']).toBe('el comprobante no muestra el alias al que debías transferir (' + ALIAS + ')');
    expect((J(D.decidirComprobante({ ...base, aliasAr: '', respCotejo: cot('alias_distinto') })) as Rep)['diferencia']).toBe('el comprobante no muestra el alias al que debías transferir');
    expect(J(D.decidirComprobante({ ...base, respCotejo: cot('ilegible') }))).toMatchObject({ tipo: 'comprobante_pedir', resultado: 'ilegible', diferencia: '' });
    expect(J(D.decidirComprobante({ ...base, respCotejo: cot('repetido') }))).toEqual({ tipo: 'derivar', motivo: 'comprobante_ya_visto', extras: { patch: {} } });
    expect((J(D.decidirComprobante({ ...base, respCotejo: cot('vencido') })) as Rep)['motivo']).toBe('alias_vencido');
    expect((J(D.decidirComprobante({ ...base, respCotejo: cot('en_revision') })) as Rep)['motivo']).toBe('alias_en_revision');
    for (const r of [null, undefined, { statusCode: 409, body: { error: 'cerrado' } }, { statusCode: 500 }, { statusCode: 200, body: { codigo: 'acreditado' } }]) expect((J(D.decidirComprobante({ ...base, respCotejo: r })) as Rep)['motivo']).toBe('comprobante_sin_cotejo');
  });
  it('NEGADO, errores en voz alta: sin dependencias, sin decisiones del flujo, sin entrada o sin hora, la pieza falla y no inventa', () => {
    expect(() => a('aaCrear')({})).toThrow(/faltan frase, monto o textoDeAlias/);
    expect(() => a('aaCrear')(null)).toThrow();
    expect(() => a('aaPideAlias')('', 'pagar', true, 'pagar')).toThrow(/aux/);
    expect(() => a('aaPideAlias')('', 'pagar', true, 'pagar', { esPregunta: () => false })).toThrow(/aux/);
    expect(() => D.decidirPedido(null)).toThrow();
    expect(() => D.decidirComprobante(undefined)).toThrow();
    expect(() => D.decidirPedido({ pedidoId: PEDIDO, from: FROM, aliasPedir: abierto() })).toThrow(/hora actual/);
    const sinFrase = a('aaCrear')({ ...d, frase: (c: string, v: Rep) => a('ctFrase')(({} as Rep)[c], v) }) as { decidirPedido: Fn };
    expect(() => sinFrase.decidirPedido({ pedidoId: PEDIDO, from: FROM, aliasPedir: { statusCode: 200, body: { estado: 'ok' } }, ahora: AHORA })).toThrow();
  });
});

describe('E4 · E: NEGADO, la prohibición 3: nunca «acreditado», «verificado» ni «recibimos tu pago»', () => {
  // Bermejo no tiene `vdSeguro`: su filtro de salida es `vxSeguro` (bm.js:37). Se carga con los datos del comercio; la pieza no lo copia.
  const S = cargarFuenteConDatos<Record<string, any>>([ // eslint-disable-line @typescript-eslint/no-explicit-any
    'Flujos/src/modulos/venta-digital/cobro.js', 'Flujos/src/modulos/venta-digital/montos-del-texto.js', 'Flujos/src/modulos/venta-digital/carrito.js', 'Flujos/src/core/texto/utilidades-de-texto.js', 'Flujos/src/core/texto/identidad.js', 'Flujos/src/core/texto/frase.js', 'Flujos/src/modulos/venta-digital/datos-del-comercio.js', ...RUTAS_PROPIAS_E3.map((r) => r.replace('../src/', 'Flujos/src/')), 'Flujos/clientes/casa-bermejo/src/lib/externo-base.js',
  ], ['vxSeguro', 'CB_PROHIBIDAS', 'cbCanon']);
  const seguro = S['vxSeguro'] as Fn;
  const minimo = seguro('El pago fue acreditado, gracias por su pago.') as string;
  const PROHIBIDAS = S['CB_PROHIBIDAS'] as RegExp;
  const AFIRMA_PAGO = /acredit|verificad|recib\w*\s+(?:tu|su|el)\s+pago|pago\s+(?:ya\s+)?(?:recibid|confirmad|aprobad)/i;
  // Todos los textos que la pieza puede escribir: las frases y lo que arman las decisiones en toda la rejilla del golden.
  const textos = new Set<string>(Object.values(FRASES).map((f) => f.replace(/\{[A-Z][A-Z0-9_]*\}/g, 'ARS 45.000')));
  for (const x of golden.casos.filter((y) => y.fn === 'decidirPedido' || y.fn === 'decidirComprobante')) {
    const s = conAa(x) as Rep;
    for (const t of [s['texto'], s['diferencia'], s['aviso']?.['motivo']]) if (typeof t === 'string' && t !== '') textos.add(t);
  }
  it('el control: el filtro SÍ reemplaza un texto que afirma el pago (si no, esta prueba no probaría nada)', () => {
    for (const malo of ['El pago fue acreditado', 'Tu pago fue verificado', 'Recibimos tu pago, gracias', 'pago acreditado']) {
      expect(PROHIBIDAS.test((S['cbCanon'] as Fn)(malo) as string)).toBe(true);
      expect(seguro(malo)).toBe(minimo);
    }
  });
  it('ninguna frase ni texto armado por la pieza afirma un pago: pasan intactos por vxSeguro (tú y usted) y no calzan con CB_PROHIBIDAS', () => {
    expect(textos.size).toBeGreaterThan(15);
    for (const t of textos) {
      expect(PROHIBIDAS.test(t), t).toBe(false);
      expect(PROHIBIDAS.test((S['cbCanon'] as Fn)(t) as string), t).toBe(false);
      expect(AFIRMA_PAGO.test(t), t).toBe(false);
      for (const usted of [false, true]) expect(seguro(t, usted), t).not.toBe(minimo);
    }
  });
  it('el código de la pieza no contiene una frase que afirme el pago (las frases son dato, no código)', () => {
    const fuente = readFileSync(new URL('../../../../../Flujos/src/modulos/cobros/alias-ars.js', import.meta.url), 'utf8');
    const codigo = fuente.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    expect(codigo).not.toMatch(/acreditad|recibimos|pago verificado/i);
    expect(codigo).not.toMatch(/require\(|Date\.now|new Date\(|fetch\(|Math\.random/);
  });
});
