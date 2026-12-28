/**
 * MÓDULO COBROS · EL COBRO DEL PANEL Y EL COMPROBANTE (`cobros/panel-de-cobro-y-comprobante.js`; Etapa 5 de la migración de la venta digital, 02/12/2026).
 * Un comercio INVENTADO (prefijo de pedido «XYZ»). P1 (decisión de Andres, 02/12/2026): un comprobante que NO coincide se trata IGUAL que antes: se le pide otro y, al tercer intento, el servidor lo pasa a revisión y se pasa con la encargada;
 * solo el texto es dato. Prohibición dura (cobro REAL): nunca «pago acreditado», «pago verificado» ni «recibimos tu pago». Mensajes por conversación: 0.
 */
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { leerFuentes } from '../../core/fuente-vm';

type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
const NODOS: Record<string, J> = {};
const PRELUDIO = `
function cnNodo(n) { return Object.prototype.hasOwnProperty.call(__NODOS__, n); }
function cnPrimero(n) { return __NODOS__[n] === undefined ? null : __NODOS__[n]; }
`;
const M = runInNewContext(`${PRELUDIO}\n${leerFuentes(['Flujos/src/modulos/venta-digital/cobro.js', 'Flujos/src/modulos/venta-digital/diferencias.js', 'Flujos/src/modulos/venta-digital/carrito.js', 'Flujos/src/modulos/pedidos/comprobante-diferencias.js',
  'Flujos/src/modulos/pedidos/entrega.js', 'Flujos/src/modulos/cobros/panel-de-cobro-y-comprobante.js'])}\n({ pnlPanelDe, pnlCobro, pnlCobroCerrado, pnlCodigoPedido, pnlCrearComprobante, pnlPrefijoValido });`, Object.assign(Object.create(null), { __NODOS__: NODOS })) as Record<string, Fn>;

const frases: J = {
  pedidoConfirmado: 'Pedido confirmado{CODIGO}.', comprobanteCoincide: 'Su comprobante llegó y los datos coinciden con su pedido.', comprobanteCoincideConTotal: 'Su comprobante llegó y los datos coinciden con su pedido por {TOTAL}.',
  derivacionSalio: '{INTRO} Pasamos {QUE} a nuestra encargada.', derivacionNoSalio: '{INTRO} No pudimos avisar a nuestra encargada.', queSuPedido: 'su pedido',
  comprobanteReintentar: 'Revisamos su comprobante y hay {DIFERENCIAS}.\n\nEnvíenos el comprobante correcto, por favor.', unaDiferencia: 'una diferencia', unaDiferenciaCon: 'una diferencia: {DIFERENCIA}',
  diferenciaDeMontos: 'su comprobante dice {LEIDO} y su pedido es {ESPERADO}', montoNoCoincideCon: 'el monto no coincide con {ESPERADO}', montoNoCoincide: 'el monto no coincide',
};
const rellenar = (p: string, v: J = {}): string => p.replace(/\{([A-Z]+)\}/g, (_, k: string) => String(v[k]));
const frase = (k: string, v?: J): string => rellenar(String(frases[k]), v);
const textoFijo = (k: string): string => `fijo:${k}`;
const textoDerivacion = (m: string, s: unknown): string => `derivar:${m}:${String(s)}`;
const consulta = (c: J, clave: string): J => ({ tipo: 'consulta', clave, motivo: clave, mensaje: '', repetido: false });
const conNombres = (l: J[], v: J[]): J[] => l.map((x) => ({ ...x, nombre: (v.find((y) => y['id'] === x['id']) ?? { nombre: x['id'] })['nombre'] }));
const crear = (usted: unknown = true): J => M['pnlCrearComprobante']!({ frase, textoFijo, textoDerivacion, prefijo: () => 'XYZ', avisoConsulta: consulta, conNombres, ventanaConsultaMs: 1_800_000, fueraDeHorario: () => false, opciones: () => ({ usted }) });
const cuerpoCotejo = (b: J): J => ({ statusCode: 200, body: b });
const contexto = (): J => ({
  ficha: { qrCarrito: [{ id: 'manta-01', cantidad: 2, precioCentavos: 10000, detalle: '' }], entrega: { modo: 'Recojo en tienda' }, avisoComprobanteMs: 0 },
  vendibles: [{ id: 'manta-01', nombre: 'Manta uno' }], cobro: { modo: 'real', monto: 200, pedidoRef: 'wa_r1', pendiente: true }, ahora: 5_000_000, base: {},
});
const correr = (cotejo: J | null, extra: J = {}): J => {
  for (const k of Object.keys(NODOS)) delete NODOS[k];
  if (cotejo) NODOS['Cotejar en el servidor'] = cotejo;
  Object.assign(NODOS, extra);
  return crear()['resolverComprobante'](contexto());
};

const HOST = 'us-east1-demo-novuchat-pruebas.cloudfunctions.net';
const FICHA = 'a'.repeat(32);
const RECHAZADAS = [
  `https://x.test/imagenDeCobro?f=${FICHA}`, `https://${HOST}.x.test/imagenDeCobro?f=${FICHA}`, `https://x.test/?u=https://${HOST}/imagenDeCobro?f=${FICHA}`,
  `https://a.b.cloudfunctions.net/imagenDeCobro?f=${FICHA}`, `https://${HOST}:443/imagenDeCobro?f=${FICHA}`, `https://${HOST}:8443/imagenDeCobro?f=${FICHA}`,
  `https://${HOST}/otraRuta?f=${FICHA}`, `https://${HOST}/imagenDeCobro/x?f=${FICHA}`, `https://${HOST}/imagenDeCobro?g=${FICHA}`,
  `https://${HOST}/imagenDeCobro?f=${'a'.repeat(31)}`, `https://${HOST}/imagenDeCobro?f=${'a'.repeat(33)}`, `https://${HOST}/imagenDeCobro?f=${'g'.repeat(32)}`,
  `https://${HOST}/imagenDeCobro?f=${FICHA}&x=1`, `https://${HOST}/imagenDeCobro?f=${FICHA}#x`, `https://${HOST}/imagenDeCobro`, 'https://x.test/qr.png',
];

describe('el cobro del panel', () => {
  const conVence = (venceEl: unknown, cobro: J = {}): J => ({ ok: true, cuerpo: { cobroReal: { nombreCuenta: 'Cuenta', banco: 'Banco', venceEl }, cobro: { activo: true, qr: { url: `https://${HOST}/imagenDeCobro?f=${FICHA}` }, ...cobro } } });
  const FIN = Date.UTC(2026, 9, 6, 3, 59, 59); // las 23:59:59 del 05/10/2026 en Bolivia
  it('NEGADO: desde el fin del último día en Bolivia el QR no tiene dirección; un instante antes, sí', () => {
    expect(M['pnlCobro']!(conVence('2026-10-05'), FIN - 1)).toMatchObject({ modo: 'real', qrUrl: `https://${HOST}/imagenDeCobro?f=${FICHA}` });
    expect(M['pnlCobro']!(conVence('2026-10-05'), FIN)).toMatchObject({ modo: 'ninguno', qrUrl: '', qrVencido: true });
  });
  it('NEGADO: vencido con un cobro abierto sigue en modo real (su comprobante se coteja) pero sin dirección', () => {
    for (const abierto of [{ pendiente: true }, { vencidoHaceMin: 30 }, { regla: 2, enRevision: true }]) {
      expect(M['pnlCobro']!(conVence('2026-10-04', abierto), FIN)).toMatchObject({ modo: 'real', qrUrl: '', qrVencido: true });
    }
  });
  it('sin fecha, o con una ilegible, no está vencido (igual que el servidor)', () => {
    for (const v of [undefined, '', 'mañana', '2026-10-4']) expect(M['pnlCobro']!(conVence(v), FIN)).toMatchObject({ modo: 'real' });
  });
  it('la lista blanca del QR es la misma expresión en los dos sitios que deciden enviarlo', () => {
    const de = (ruta: string): string => /_DEL_SERVIDOR = (\/\^.*\$\/);/.exec(leerFuentes([ruta]))?.[1] ?? '';
    expect(de('Flujos/src/modulos/cobros/panel-de-cobro-y-comprobante.js')).not.toBe('');
    expect(de('Flujos/src/core/venta/config-del-negocio.js')).toBe(de('Flujos/src/modulos/cobros/panel-de-cobro-y-comprobante.js'));
  });
  it('el cobro es REAL solo con el servidor diciéndolo y una URL https; el QR sale por enlace y nunca por un id de medio', () => {
    const URL = `https://us-east1-demo-novuchat-pruebas.cloudfunctions.net/imagenDeCobro?f=${'a'.repeat(32)}`;
    const panel = (cobro: J, venta: J, cobroReal: J | null = { activo: true }, url: string = URL): J => M['pnlPanelDe']!({ statusCode: 200, body: JSON.stringify({ tenantId: 't', ...(cobroReal ? { cobroReal } : {}), cobro: { qr: { url }, ...cobro }, venta }) });
    const real = M['pnlCobro']!(panel({ pendiente: true, monto: 200, pedido: 'wa_r1', vencidoHaceMin: 3.7 }, {}));
    expect(real).toMatchObject({ modo: 'real', qrUrl: URL, pendiente: true, monto: 200, pedidoRef: 'wa_r1', vencidoHaceMin: 3 });
    expect(real).not.toHaveProperty('mediaId');
    // con cobro real activo y URL https, sale esa URL aunque mediaIdQr traiga otro valor
    expect(M['pnlCobro']!(panel({}, { mediaIdQr: 'MEDIA12345' }))).toMatchObject({ modo: 'real', qrUrl: URL, pendiente: false, monto: null, vencidoHaceMin: null });
    // NEGADO: mediaIdQr sin cobroReal no es cobro
    expect(M['pnlCobro']!(panel({}, { mediaIdQr: 'MEDIA12345' }, null))).toMatchObject({ modo: 'ninguno', qrUrl: '' });
    // NEGADO: URL http, IP, localhost o vacía
    for (const mala of ['http://x.test/qr.png', 'https://10.0.0.5/qr.png', 'https://127.0.0.1/qr.png', 'https://localhost/qr.png', 'http://localhost/qr.png', '']) expect(M['pnlCobro']!(panel({}, { mediaIdQr: 'MEDIA12345' }, { activo: true }, mala)), mala).toMatchObject({ modo: 'ninguno', qrUrl: '' });
    // NEGADO (lista blanca): https con otro anfitrión, con puerto, con otra ruta o con una ficha de otro largo no es cobro
    for (const mala of RECHAZADAS) expect(M['pnlCobro']!(panel({}, {}, { activo: true }, mala)), mala).toMatchObject({ modo: 'ninguno', qrUrl: '' });
    expect(M['pnlPanelDe']!({ statusCode: 500, body: '{}' })).toEqual({ ok: false, cuerpo: {} });
    expect(M['pnlPanelDe']!({ statusCode: 200, body: 'no es json' })['ok']).toBe(false);
    expect(M['pnlCobro']!({ ok: false, cuerpo: {} })).toMatchObject({ modo: 'ninguno' });
  });
  it('el cobro cerrado: 200 y sin la marca de servicio cortado; el código del pedido, solo con la forma exacta del prefijo del comercio', () => {
    expect(M['pnlCobroCerrado']!({ statusCode: 200, body: {} })).toBe(true);
    expect(M['pnlCobroCerrado']!({ statusCode: 200, body: { servicio: { estado: 'cortado' } } })).toBe(false);
    expect(M['pnlCobroCerrado']!({ statusCode: 409, body: {} })).toBe(false);
    expect(M['pnlCodigoPedido']!('XYZ-261005-001', 'XYZ')).toBe('XYZ-261005-001');
    for (const malo of ['WAL-261005-001', 'XYZ-26100-001', 'xyz-261005-001', 'XYZ-261005-0012', 7, undefined]) expect(M['pnlCodigoPedido']!(malo, 'XYZ'), String(malo)).toBe('');
  });
});

describe('P1 · el texto del comprobante: el que no coincide pide otro y no deriva', () => {
  const C = crear();
  it('coincide: «Pedido confirmado» con el código del servidor, el aviso a la encargada y el pedido de la factura; sin acreditar nada', () => {
    const t = C['textoComprobante']('cuadra', '', 'Bs 200', true, { codigo: 'XYZ-261005-001', fueraDeHorario: true });
    expect(t).toBe('Pedido confirmado XYZ-261005-001. Su comprobante llegó y los datos coinciden con su pedido por Bs 200. Pasamos su pedido a nuestra encargada. fijo:fueraDeHorario\n\nfijo:pideFactura');
    expect(C['textoComprobante']('cuadra', '', '', false, {})).toBe('Pedido confirmado. Su comprobante llegó y los datos coinciden con su pedido. No pudimos avisar a nuestra encargada.\n\nfijo:pideFactura');
    expect(C['textoComprobante']('cuadra', '', '', true, { codigo: 'WAL-261005-001' })).toMatch(/^Pedido confirmado\. /); // un código con otro prefijo no se copia
    for (const r of ['cuadra', 'reintentar', 'ilegible', 'ya_cotejado', 'sin_cotejo']) for (const s of [true, false, 'repetido']) expect(C['textoComprobante'](r, 'el monto no coincide', 'Bs 200', s, {}), `${r}/${s}`).not.toMatch(/acreditad|verificad|recibimos tu pago|recibimos su pago/i);
  });
  it('no coincide: nombra la diferencia y pide el comprobante correcto; NUNCA pasa a la encargada por esta vía (eso lo hace el servidor al tercer intento)', () => {
    expect(C['textoComprobante']('reintentar', 'el monto no coincide', '', true, {})).toBe('Revisamos su comprobante y hay una diferencia: el monto no coincide.\n\nEnvíenos el comprobante correcto, por favor.');
    expect(C['textoComprobante']('reintentar', '', '', true, {})).toMatch(/hay una diferencia\./);
    expect(C['textoComprobante']('reintentar', ['la cuenta', 'el monto'], '', true, {})).toMatch(/la cuenta y el monto/);
    expect(C['textoComprobante']('reintentar', 'el monto no coincide', '', true, {})).not.toMatch(/encargada/);
    expect(C['textoComprobante']('ilegible', '', '', true, {})).toBe('fijo:comprobanteIlegible');
    expect(C['textoComprobante']('ya_cotejado', '', '', true, {})).toBe('derivar:comprobante_ya_visto:repetido');
    expect(C['textoComprobante']('sin_cotejo', '', '', false, {})).toBe('derivar:comprobante_sin_cotejo:false');
  });
});

describe('el prefijo del código de pedido es dato: letras y dígitos, o falla', () => {
  it('NEGADO: un prefijo con símbolos, vacío o largo falla en el código, en el texto y en la decisión; uno válido pasa', () => {
    for (const malo of ['', 'X.Z', 'XY(', '(?:a|b)', 'ABCDEFGHIJK', 'a b', undefined]) {
      expect(() => M['pnlCodigoPedido']!('XYZ-261005-001', malo), String(malo)).toThrow(/codigosDelPedido\.prefijo/);
      const C = M['pnlCrearComprobante']!({ frase, textoFijo, textoDerivacion, prefijo: () => malo, avisoConsulta: consulta, conNombres, ventanaConsultaMs: 1, fueraDeHorario: () => false, opciones: () => ({ usted: true }) });
      expect(() => C['textoComprobante']('cuadra', '', '', true, { codigo: 'XYZ-261005-001' }), String(malo)).toThrow(/codigosDelPedido\.prefijo/);
    }
    expect(M['pnlPrefijoValido']!('XYZ')).toBe('XYZ');
    expect(M['pnlCodigoPedido']!('A1-261005-001', 'A1')).toBe('A1-261005-001');
  });
});

describe('P1 · la decisión del turno de un comprobante', () => {
  it('válido: el pedido se confirma, queda el código y la ficha se limpia; el aviso lleva «llegó y los datos coinciden»', () => {
    const d = correr(cuerpoCotejo({ estado: 'valido', importe: 200, avisarComercio: true, codigoPedido: 'XYZ-261005-001' }), { 'Interpretar lectura': { bancoOrigen: 'Banco Uno', transaccion: 'OP-1' } });
    expect(d).toMatchObject({ tipo: 'comprobante', resultado: 'cuadra', codigo: 'XYZ-261005-001', totalTexto: expect.stringMatching(/200/) });
    expect(d['aviso']).toMatchObject({ tipo: 'pedido', cotejo: 'llegó y los datos coinciden', banco: 'Banco Uno', operacion: 'OP-1', codigo: 'XYZ-261005-001' });
    expect(d['patch']).toMatchObject({ comprobanteMs: 5_000_000, carrito: [], cierre: false, ultimoPedido: { codigo: 'XYZ-261005-001', factura: 'pedida' } });
  });
  it('NO coincide (1.º y 2.º intento): se pide otro, SIN aviso y SIN tocar la ficha; el monto lleva los dos números y está en usted', () => {
    const d = correr(cuerpoCotejo({ estado: 'reintentar', motivo: 'monto_distinto', importe: 200, montoLeido: 150, montoEsperado: 200 }));
    expect(d).toMatchObject({ tipo: 'comprobante_pedir', resultado: 'reintentar', aviso: null, patch: {} });
    expect(d['diferencia']).toMatch(/Bs 150/);
    expect(d['diferencia']).toMatch(/Bs 200/);
    const otra = correr(cuerpoCotejo({ estado: 'reintentar', motivo: 'fecha_anterior', importe: 200 }));
    expect(otra).toMatchObject({ tipo: 'comprobante_pedir', aviso: null });
    expect(otra['diferencia']).not.toMatch(/\btu\b|\btus\b/);
  });
  it('NO coincide, la opción `usted` apagada: las diferencias quedan como las dice el servidor, en «tú» (la opción es DATO del comercio)', () => {
    NODOS['Cotejar en el servidor'] = cuerpoCotejo({ estado: 'reintentar', motivo: 'fecha_anterior', importe: 200 });
    const tu = M['pnlCrearComprobante']!({ frase, textoFijo, textoDerivacion, prefijo: () => 'XYZ', avisoConsulta: consulta, conNombres, ventanaConsultaMs: 1_800_000, fueraDeHorario: () => false, opciones: () => ({ usted: false }) })['resolverComprobante'](contexto());
    const usted = correr(cuerpoCotejo({ estado: 'reintentar', motivo: 'fecha_anterior', importe: 200 }));
    expect(String(tu['diferencia'])).toMatch(/\btu\b|\btus\b/);
    expect(String(usted['diferencia'])).not.toMatch(/\btu\b|\btus\b/);
  });
  it('tercer intento: el servidor lo pasa a revisión y ENTONCES se pasa con la encargada, con aviso y botón; nunca «verificado»', () => {
    const d = correr(cuerpoCotejo({ estado: 'en_revision', importe: 200, avisarComercio: true }));
    expect(d).toMatchObject({ tipo: 'derivar', motivo: 'comprobante_en_revision' });
    expect(d['aviso']).toMatchObject({ tipo: 'pedido', cotejo: 'monto distinto al del pedido tras varios intentos, revisar', factura: '—' });
    expect(d['patch']).toMatchObject({ comprobanteMs: 5_000_000, carrito: [] });
  });
  it('ilegible, ya visto y sin cotejo: cada uno por su camino; sin respuesta del servidor, «sin cotejo»', () => {
    expect(correr(cuerpoCotejo({ estado: 'reintentar', motivo: 'falta_monto', importe: 200 }))).toMatchObject({ tipo: 'comprobante_pedir', resultado: 'ilegible' });
    expect(correr(cuerpoCotejo({ estado: 'valido', importe: 200, repetido: true }))).toMatchObject({ tipo: 'derivar', motivo: 'comprobante_ya_visto', patch: {} });
    expect(correr(null)).toMatchObject({ tipo: 'derivar', motivo: 'comprobante_sin_cotejo' });
    expect(correr(cuerpoCotejo({ estado: 'valido', importe: 200, avisarComercio: false }))['tipo']).toBe('derivar');
  });
  it('NEGADO: sin la opción `usted` (o con un valor que no es verdadero ni falso) falla en voz alta', () => {
    NODOS['Cotejar en el servidor'] = cuerpoCotejo({ estado: 'reintentar', motivo: 'fecha_anterior', importe: 200 });
    for (const mala of [null, 'si', 1]) expect(() => crear(mala)['resolverComprobante'](contexto()), String(mala)).toThrow(/comprobanteDiferencias\.usted/);
  });
});
