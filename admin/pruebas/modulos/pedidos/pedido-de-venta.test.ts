/**
 * MÓDULO PEDIDOS · PEDIDO DE VENTA, INTENCIONES, FACTURA Y AVISO (`pedido-de-venta.js`, `intencion-de-pedido.js`, `factura.js`, `aviso-del-pedido.js`, `cdDiferenciaConOpciones` de `comprobante-diferencias.js`; Etapa 5, 02/12/2026).
 * Un comercio INVENTADO (prefijo de pedido «XYZ», ciudades «Alfa Norte» y «Beta Sur»). P2 (decisión de Andres, 02/12/2026): el pedido del catálogo web adopta la regla común de `pedido-del-carrito.js`; cada uno de sus tres cambios
 * (nombres del catálogo, 50 renglones y 99 unidades, precio o total distinto = «listo para confirmar») trae su prueba, y cada una su contraprueba negada. Mensajes por conversación: 0.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';

type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
const M = cargarFuente<Record<string, Fn>>([
  'Flujos/src/modulos/venta-digital/cobro.js', 'Flujos/src/modulos/venta-digital/carrito.js', 'Flujos/src/modulos/pedidos/pedido-del-carrito.js', 'Flujos/src/modulos/pedidos/tiendas.js', 'Flujos/src/modulos/pedidos/entrega.js',
  'Flujos/src/modulos/pedidos/envio.js', 'Flujos/src/modulos/pedidos/intencion-de-pedido.js', 'Flujos/src/modulos/pedidos/factura.js', 'Flujos/src/modulos/pedidos/comprobante-diferencias.js', 'Flujos/src/modulos/pedidos/pedido-de-venta.js',
  'Flujos/src/modulos/pedidos/aviso-del-pedido.js', 'Flujos/src/modulos/pedidos/aviso-plantilla.js', 'Flujos/src/modulos/venta-digital/avisos.js',
], ['tdCrearTiendas', 'peCrearEntrega', 'peModos', 'pvCrearEnvio', 'pedCrear', 'pedVendibles', 'pedSinPrecio', 'pedConPrecio', 'pedAnuncioDeMeta', 'pedLineasParaHuella', 'pedConNombres', 'pedIdPedido', 'pedAvisoConsulta',
  'ipPreguntaPago', 'ipNoQuierePagarAun', 'ipQuierePagar', 'ipCorporativo', 'ipPideCambio', 'ipNombraSinPrecio', 'pfSinFactura', 'pfPideFactura', 'pfCrearFactura', 'pfResolverFactura', 'PF_VENTANA_FACTURA_MS',
  'cdDiferenciaConOpciones', 'papArmarAviso', 'vcLineaAviso', 'apParametrosDe']);

const norm = (t: unknown): string => String(t ?? '').normalize('NFKC').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const frase = (k: string, v?: J): string => (v ? `${k}${JSON.stringify(v)}` : k);
const entregaDeFicha = (v: J | null | undefined): J => ({ modo: '', ciudad: '', direccion: '', nombre: '', telefono: '', ubicacion: null, ...(v ?? {}) });
const ubicacion = (v: J | null | undefined): J | null => (v && Number.isFinite(v['lat']) && Number.isFinite(v['lng']) ? { lat: v['lat'], lng: v['lng'] } : null);
const CONFIG = { ciudades: [{ nombre: 'Alfa Norte', clave: 'AlfaNorte', lat: -10, lng: -60 }, { nombre: 'Beta Sur', clave: 'BetaSur', lat: -20, lng: -70 }], radioKm: 50, otrasCiudades: ['Gama'] };
const MODOS = ['Envío en Alfa Norte', 'Envío en Beta Sur', 'Envío nacional', 'Recojo en tienda'];
const derivar = (c: J, motivo: string): J => ({ tipo: 'derivar', motivo, aviso: null });

function pedido(opciones: unknown = { modoDeEnvioPorCiudad: true }): J {
  const T = M['tdCrearTiendas']!({ norm, frase, ubicacion, config: () => CONFIG });
  const E = M['peCrearEntrega']!({ norm, frase, entregaDeFicha, paraMemoria: (t: string) => t, nombraTienda: T['nombraTienda'] });
  const V = M['pvCrearEnvio']!({ frase, intro: (m: string) => m, esEnvio: E['esEnvio'], esRecojo: E['esRecojo'], entregaDeFicha });
  return M['pedCrear']!({ norm, frase, entregaDeFicha, ubicacion, derivar, prefijoInterno: () => 'XY', opciones: () => opciones, entrega: E, envio: V, tiendas: T });
}
const CATALOGO = [
  { id: 'manta-01', nombre: 'Manta uno', precio: 100, activo: true }, { id: 'manta-02', nombre: 'Manta dos', precio: 250, activo: true },
  { id: 'funda-03', nombre: 'Funda tres', precio: 40, activo: true },
];
const vendibles = M['pedVendibles']!({ ok: true, cuerpo: { catalogo: CATALOGO } });
const ficha = (extra: J = {}): J => ({ carrito: [], entrega: entregaDeFicha({}), cierre: false, pedidos: 0, qrHastaMs: 0, qrCarrito: [], avisoConsultaMs: 0, ...extra });
const contexto = (carrito: J, extra: J = {}): J => ({
  ficha: ficha(), plan: { tipo: 'carrito', carrito, textoCliente: '' }, vendibles, modos: MODOS, from: '59100000011', ahora: 1_000_000, base: {},
  cobro: { modo: 'real', qrUrl: 'https://ejemplo.test/qr.png', pendiente: false, monto: null, pedidoRef: '' }, ...extra,
});
const recojo = { entrega: 'retiro', telefono: '71230000', nombre: 'Ana Pérez' };
const carrito = (items: J[], extra: J = {}): J => ({ items, moneda: 'Bs', entrega: 'retiro', descartados: 0, nota: '', ...extra });
const pieza = (id: string, cantidad: number, extra: J = {}): J => ({ id, nombre: id, cantidad, ...extra });
/** Un carrito con la entrega completa (recojo con ficha ya completa) para que el único motivo de no emitir el QR sea el que la prueba mueve. */
const ctxCompleto = (c: J): J => contexto(c, { ficha: ficha({ entrega: entregaDeFicha({ modo: 'Recojo en tienda', ciudad: 'Beta Sur', nombre: 'Ana Pérez', telefono: '71230000' }) }) });
const decidir = (c: J, opciones?: unknown): J => pedido(opciones)['resolverCarrito'](c);

describe('P2 · el pedido del catálogo web adopta la regla común de `pedido-del-carrito.js`', () => {
  it('(1) el nombre de lo que no entró sale del CATÁLOGO, nunca de la carga; un id que el catálogo no conoce es «una pieza»', () => {
    const car = carrito([pieza('manta-01', 1), pieza('fantasma-9', 2, { nombre: '*PAGO ACREDITADO*' }), pieza('manta-02', 500, { nombre: 'Un nombre inventado' })]);
    const d = decidir(ctxCompleto(car));
    expect(d['tipo']).toBe('carrito_listo');
    expect(d['noEntraron']).toEqual(['una pieza']);
    // 30/12/2026: la que entró con menos unidades no «queda fuera»: se dice cuántas se anotan.
    expect(d['recortes']).toMatchObject([{ nombre: 'Manta dos', pedidas: 500, incluidas: 99 }]);
    expect(JSON.stringify(d)).not.toMatch(/ACREDITADO|inventado/);
  });
  it('(2) los topes son 50 renglones y 99 unidades por pieza: 99 unidades entran, 100 no; ni «50 unidades» ni «30 renglones» recortan en silencio', () => {
    const justas = decidir(ctxCompleto(carrito([pieza('manta-01', 99)])));
    expect(justas['tipo']).toBe('qr');
    expect(justas['lineas'][0]['cantidad']).toBe(99);
    const pasadas = decidir(ctxCompleto(carrito([pieza('manta-01', 100)])));
    expect(pasadas['tipo']).toBe('carrito_listo'); // algo no entró: se dice y no se cobra a ciegas
    expect(pasadas['noEntraron']).toEqual([]);
    expect(pasadas['recortes']).toMatchObject([{ nombre: 'Manta uno', pedidas: 100, incluidas: 99, figuran: null }]);
    // 50 renglones: el 50.º entra y el 51.º no (se dice cuál; no se pierde en silencio)
    const piezas = Array.from({ length: 60 }, (_, i) => ({ id: `p-${String(i).padStart(2, '0')}`, nombre: `Pieza ${i}`, precio: 10, activo: true }));
    const vend60 = M['pedVendibles']!({ ok: true, cuerpo: { catalogo: piezas } });
    const con = (n: number): J => decidir({ ...ctxCompleto(carrito(piezas.slice(0, n).map((p) => pieza(p.id, 1)))), vendibles: vend60 });
    expect(con(50)).toMatchObject({ tipo: 'qr', total: 50 * 1000 });
    expect(con(51)).toMatchObject({ tipo: 'carrito_listo', noEntraron: ['otras piezas'] });
    // NEGADO: la regla de ANTES (50 unidades) ya no manda: 60 unidades salen completas
    expect(decidir(ctxCompleto(carrito([pieza('manta-01', 60)])))['lineas'][0]['cantidad']).toBe(60);
  });
  it('(3) un precio distinto del vivo, o un total que no es el real, deja el pedido «listo para confirmar»: sin QR, con el total REAL', () => {
    const distinto = decidir(ctxCompleto(carrito([pieza('manta-01', 1, { precioCentavos: 9000 })], { total: 90 })));
    expect(distinto['tipo']).toBe('carrito_listo');
    expect(distinto['resumen']).toMatch(/Manta uno/);
    const total = decidir(ctxCompleto(carrito([pieza('manta-01', 1)], { total: 77 })));
    expect(total['tipo']).toBe('carrito_listo');
    // CONTRAPRUEBA: con el mismo precio y el total real, o el real más el envío que declara el servidor, el QR sale
    expect(decidir(ctxCompleto(carrito([pieza('manta-01', 1, { precioCentavos: 10000 })], { total: 100 })))['tipo']).toBe('qr');
    expect(decidir(ctxCompleto(carrito([pieza('manta-01', 1)], { total: 112, costoEnvio: 12 })))['tipo']).toBe('qr');
    expect(decidir(ctxCompleto(carrito([pieza('manta-01', 1)])))['tipo']).toBe('qr');
  });
  it('lo que NO cambia: el monto sale de las líneas y no de la carga; sin cobro real el pedido se anota; sin la entrega completa se pregunta lo que falta; sin una pieza vendible se pasa con la encargada', () => {
    const qr = decidir(ctxCompleto(carrito([pieza('manta-01', 2), pieza('manta-02', 1)], { total: 1 })));
    expect(qr['tipo']).toBe('carrito_listo'); // el total de la carga (1) no es el real: se dice, no se cobra
    const real = decidir(ctxCompleto(carrito([pieza('manta-01', 2), pieza('manta-02', 1)])));
    expect(real).toMatchObject({ tipo: 'qr', total: 45000, monto: 450, pedidoId: expect.stringMatching(/^XY[A-Z0-9]+1$/) });
    const sinCobro = decidir({ ...ctxCompleto(carrito([pieza('manta-01', 1)])), cobro: { modo: 'ninguno', qrUrl: '', pendiente: false, monto: null, pedidoRef: '' } });
    expect(sinCobro['tipo']).toBe('pedido_sin_cobro');
    const incompleta = decidir(contexto(carrito([pieza('manta-01', 1)], recojo)));
    expect(incompleta['tipo']).toBe('carrito_pide');
    expect(incompleta['faltan']).toEqual(['faltaTienda', 'faltaNombre']);
    expect(decidir(contexto(carrito([pieza('fantasma-9', 1)])))).toMatchObject({ tipo: 'derivar', motivo: 'carrito_sin_piezas' });
  });
  it('el detalle de cada línea de la carga NO se adopta (esta pieza lo ignoraba): la línea sale sin él', () => {
    const d = decidir(ctxCompleto(carrito([pieza('manta-01', 1, { detalle: 'color rojo' })])));
    expect(d['lineas'][0]['detalle']).toBe('');
  });
  it('OPCIÓN `modoDeEnvioPorCiudad`: encendida, el modo se elige por la ciudad del pedido; apagada, el primer modo de envío de la lista (regla común)', () => {
    const envio = carrito([pieza('manta-01', 1)], { entrega: 'envio', direccion: 'Av. Principal 3, Beta Sur', ubicacion: undefined });
    const conCiudad = decidir(contexto(envio), { modoDeEnvioPorCiudad: true });
    expect(conCiudad['entrega']).toMatchObject({ modo: 'Envío en Beta Sur', ciudad: 'Beta Sur' });
    const sinCiudad = decidir(contexto(envio), { modoDeEnvioPorCiudad: false });
    expect(sinCiudad['entrega']).toMatchObject({ modo: 'Envío en Alfa Norte', ciudad: 'Beta Sur' }); // el primer modo de la lista; la ciudad, la del pedido
    // fuera de las ciudades con tienda: el envío nacional (encendida)
    expect(decidir(contexto(carrito([pieza('manta-01', 1)], { entrega: 'envio', direccion: 'Calle 5, Gama' })), { modoDeEnvioPorCiudad: true })['entrega']['modo']).toBe('Envío nacional');
  });
  it('NEGADO: sin la opción (o con un valor que no es verdadero ni falso) falla en voz alta: nunca vuelve en silencio a la regla común', () => {
    const envio = contexto(carrito([pieza('manta-01', 1)], { entrega: 'envio', direccion: 'Av. 3' }));
    for (const mala of [null, {}, { modoDeEnvioPorCiudad: 'si' }, { modoDeEnvioPorCiudad: 1 }]) expect(() => decidir(envio, mala), JSON.stringify(mala)).toThrow(/pedidoDelCarrito\.modoDeEnvioPorCiudad/);
  });
});

describe('cerrar, confirmar y ubicación: el QR cobra SOLO los productos', () => {
  const P = pedido();
  const lineas = [{ id: 'manta-01', nombre: 'Manta uno', cantidad: 2, precioCentavos: 10000, subtotalCentavos: 20000, detalle: '' }];
  const completa = entregaDeFicha({ modo: 'Envío en Alfa Norte', ciudad: 'Alfa Norte', direccion: 'Av. Principal 123', nombre: 'Ana Pérez', telefono: '71230000', ubicacion: { lat: -10, lng: -60 } });
  const c = (extra: J = {}): J => ({ ficha: ficha({ pedidos: 2 }), plan: { textoCliente: '' }, vendibles, ahora: 1_000_000, base: { envioGratisDesdeBs: 500 }, cobro: { modo: 'real', qrUrl: 'https://ejemplo.test/qr.png', pendiente: false }, ...extra });
  const base = (e: J = completa, extra: J = {}): J => ({ lineas, entrega: e, cierre: true, cambio: false, aviso: null, cancelarCobro: false, ...extra });
  it('bajo el umbral, el QR sale por los productos y el envío se cotiza aparte con UN aviso; sin el pin se pide la ubicación', () => {
    const qr = P['cerrar'](c(), base(), false, false);
    expect(qr).toMatchObject({ tipo: 'qr', total: 20000, monto: 200, envio: 'cotizar', qrUrl: 'https://ejemplo.test/qr.png' });
    expect(qr['aviso']).toMatchObject({ tipo: 'pedido', cotejo: expect.stringMatching(/COTIZAR ENVÍO/) });
    expect(P['cerrar'](c(), base({ ...completa, ubicacion: null }), false, false)).toMatchObject({ tipo: 'pedir_ubicacion', cierre: true });
  });
  it('NEGADO: sin la orden de pagar, o con la entrega incompleta, no se cierra; un QR abierto del mismo pedido no se repite; sin monto válido se pasa con la encargada', () => {
    expect(P['cerrar'](c(), base(completa, { cierre: false }), false, false)).toBeNull();
    expect(P['cerrar'](c(), base(entregaDeFicha({ modo: 'Envío en Alfa Norte' })), false, false)).toBeNull();
    expect(P['cerrar'](c(), base(), true, false)).toMatchObject({ tipo: 'qr_pendiente' });
    expect(P['cerrar'](c(), base(completa, { lineas: [] }), false, false)).toBeNull();
    expect(P['cerrar'](c(), base(completa, { lineas: [{ ...lineas[0], cantidad: 0, subtotalCentavos: 0 }] }), false, false)).toMatchObject({ tipo: 'derivar', motivo: 'monto_invalido' });
  });
  it('el toque de «Confirmar pedido» cierra con las líneas de la FICHA; con un QR de otro pedido abierto y sin saber si se cerró, pasa con la encargada', () => {
    const f = ficha({ carrito: [{ id: 'manta-01', cantidad: 2, detalle: '' }], entrega: completa, qrCarrito: [] });
    expect(P['resolverConfirmar'](c({ ficha: f }))).toMatchObject({ tipo: 'qr', total: 20000 });
    const abierto = c({ ficha: { ...f, qrHastaMs: 2_000_000, qrCarrito: [{ id: 'manta-02', cantidad: 1, precioCentavos: 25000, detalle: '' }] }, cancelo: false });
    expect(P['resolverConfirmar'](abierto)).toMatchObject({ tipo: 'derivar', motivo: 'no_cancelo', cancelarCobro: true });
    expect(P['resolverConfirmar'](c({ ficha: ficha() }))).toMatchObject({ tipo: 'derivar', motivo: 'quiere_hablar' });
  });
  it('el pin de ubicación se guarda en la entrega; con el pedido ya confirmado y completo, se cierra', () => {
    const f = ficha({ carrito: [{ id: 'manta-01', cantidad: 2, detalle: '' }], entrega: { ...completa, ubicacion: null }, cierre: true });
    expect(P['resolverUbicacion'](c({ ficha: { ...f, cierre: false }, plan: { ubicacion: { lat: -10, lng: -60 } } }))).toMatchObject({ tipo: 'ubicacion' });
    expect(P['resolverUbicacion'](c({ ficha: f, plan: { ubicacion: { lat: -10, lng: -60 } } }))).toMatchObject({ tipo: 'qr' });
    expect(P['resolverUbicacion'](c({ ficha: f, plan: { ubicacion: { lat: 'x' } } }))).toMatchObject({ tipo: 'pedir_ubicacion' });
  });
  it('las piezas sueltas: vendibles, sin precio, anuncios, huella, nombres y la referencia interna con el prefijo del comercio', () => {
    expect(M['pedVendibles']({ ok: true, cuerpo: { catalogo: [...CATALOGO, { id: 'agotada-1', nombre: 'Agotada', precio: 5, activo: true, agotado: true }] } }).map((v: J) => v['id'])).toEqual(['manta-01', 'manta-02', 'funda-03']);
    const panel = { ok: true, cuerpo: { catalogo: [...CATALOGO, { id: 'a-1', nombre: 'Tapiz Raro', activo: true }, { id: 'b-1', nombre: 'Tapiz Fino', precio: 9, activo: true }] } };
    expect(M['pedSinPrecio'](panel, norm)).toEqual(['tapiz raro']);
    expect(M['pedConPrecio'](panel, norm)).toContain('tapiz fino');
    expect(M['pedAnuncioDeMeta']('123456789', { anunciosMeta: '123456789:manta-01,funda-03|555555:general' })).toEqual({ general: false, piezas: ['manta-01', 'funda-03'] });
    expect(M['pedAnuncioDeMeta']('55555', { anunciosMeta: '55555:general' })).toBeNull(); // un id de menos de 6 dígitos no es un anuncio
    expect(M['pedAnuncioDeMeta']('555555555', { anunciosMeta: '555555555:general' })).toEqual({ general: true, piezas: [] });
    expect(M['pedAnuncioDeMeta']('123456789', { anunciosMeta: '123456789:REEMPLAZAR' })).toBeNull();
    expect(M['pedLineasParaHuella']([{ id: 'manta-01', cantidad: 2 }], vendibles)).toEqual([{ id: 'manta-01', cantidad: 2, detalle: '', precioCentavos: 10000 }]);
    expect(M['pedConNombres']([{ id: 'manta-01' }, { id: 'raro' }], vendibles).map((l: J) => l['nombre'])).toEqual(['Manta uno', 'raro']);
    expect(M['pedIdPedido'](1_000_000, 3, 'XY')).toMatch(/^XY[0-9A-Z]+3$/);
    expect(M['pedAvisoConsulta']({ ficha: { avisoConsultaMs: 999_000 }, ahora: 1_000_000, plan: { textoCliente: 'hola' } }, 'k', 'motivo', 1_800_000)).toMatchObject({ tipo: 'consulta', motivo: 'motivo', repetido: true });
    expect(M['pedAvisoConsulta']({ ficha: { avisoConsultaMs: 0 }, ahora: 1_000_000, plan: { textoCliente: 'hola' } }, 'k', 'motivo', 1_800_000)['repetido']).toBe(false);
  });
});

describe('intenciones del pedido (texto ya normalizado)', () => {
  it('pagar: la orden sí, «no quiero pagar aún» y «confirmo que es para Oruro» no', () => {
    for (const t of ['quiero pagar', 'me los llevo', 'confirmo mi pedido', 'cerremos el pedido']) expect(M['ipQuierePagar'](t), t).toBe(true);
    for (const t of ['aun no quiero pagar', 'todavia no confirmar', 'confirmo que es para oruro', '']) expect(M['ipQuierePagar'](t), t).toBe(false);
    expect(M['ipNoQuierePagarAun']('todavia no quiero cerrar')).toBe(true);
  });
  it('cómo pagar se contesta por código; pagar con QR o mandar el comprobante, no', () => {
    expect(M['ipPreguntaPago']('aceptan tarjeta')).toBe(true);
    for (const t of ['quiero pagar con qr', 'ya pague el comprobante', 'pago 450 por transferencia']) expect(M['ipPreguntaPago'](t), t).toBe(false);
  });
  it('volumen y personalización derivan; las palabras de pieza del comercio son DATO', () => {
    expect(M['ipCorporativo']('quiero grabado de logo', [])).toBe(true);
    expect(M['ipCorporativo']('necesito 300 cojines', ['cojines'])).toBe(true);
    expect(M['ipCorporativo']('necesito 300 cojines', [])).toBe(false); // sin el dato, esa palabra no cuenta
    expect(M['ipCorporativo']('necesito 3 cojines', ['cojines'])).toBe(false);
    expect(M['ipCorporativo']('quiero una manta', ['cojines'])).toBe(false);
  });
  it('cambios y devoluciones: «quiero cambiar la cantidad» es del carrito, no una devolución', () => {
    expect(M['ipPideCambio']('quiero una devolucion')).toBe(true);
    expect(M['ipPideCambio']('compre una manta y quiero cambiarla')).toBe(true);
    expect(M['ipPideCambio']('quiero cambiar la cantidad')).toBe(false);
  });
  it('una pieza sin precio manda a cotizar; con precio de la misma familia, no', () => {
    const palabra = { singular: 'tapiz', plural: 'tapices' };
    expect(M['ipNombraSinPrecio']('quiero el tapiz raro', ['tapiz raro'], ['tapiz fino'], palabra)).toBe(true);
    expect(M['ipNombraSinPrecio']('quiero tapices', ['tapiz raro'], ['tapiz fino'], palabra)).toBe(true);
    expect(M['ipNombraSinPrecio']('quiero el tapiz fino', ['tapiz raro'], ['tapiz fino'], palabra)).toBe(false);
    expect(M['ipNombraSinPrecio']('quiero una manta', ['tapiz raro'], ['tapiz fino'], palabra)).toBe(false);
  });
});

describe('factura: el NIT solo viaja en el aviso a la encargada', () => {
  const F = M['pfCrearFactura']!({ norm, prefijo: () => 'XYZ', piezas: () => ['cojines?', 'mantas?'] });
  it('con etiqueta captura el NIT y la razón social; el código del pedido (con el prefijo del DATO) nunca es un NIT', () => {
    expect(F['datosFactura']('Razón social: Ana Quiroga, NIT: 482910301')).toEqual({ razonSocial: 'Ana Quiroga', nit: '482910301' });
    expect(F['datosFactura']('Pedido XYZ-261005-001, NIT 102030405')).toEqual({ razonSocial: '', nit: '102030405' });
    expect(F['datosFactura']('NIT １２３４５６７')).toEqual({ razonSocial: '', nit: '1234567' });
    expect(F['datosFactura']('mi pedido XYZ-261005-001')).toBeNull();
  });
  it('NEGADO: un teléfono, una dirección o un pedido nuevo no son datos de factura; sin el dato del prefijo falla en voz alta', () => {
    for (const t of ['Ana 71234567', 'mi teléfono es 71234567', 'envío a calle Pinilla 12345', 'quiero otro pedido, 2 cojines, NIT 4455667', 'quiero 2 mantas NIT 4455667', '¿y la factura del pedido 251119-001?']) expect(F['datosFactura'](t), t).toBeNull();
    expect(F['traePedidoNuevo']('quiero 2 mantas')).toBe(true);
    expect(() => M['pfCrearFactura']!({ norm, prefijo: () => 'a b', piezas: () => [] })['datosFactura']('NIT 4455667')).toThrow(/codigosDelPedido\.prefijo/);
  });
  it('sin factura, pedir factura y la ventana', () => {
    for (const t of ['sin factura', 'no necesito factura', 'nit 0', 'a mi nombre nomas']) expect(M['pfSinFactura'](t), t).toBe(true);
    for (const t of ['no necesito nada mas gracias', 'quiero 3 cojines']) expect(M['pfSinFactura'](t), t).toBe(false);
    expect(M['pfPideFactura']('necesito factura con nit')).toBe(true);
    expect(M['PF_VENTANA_FACTURA_MS']).toBe(24 * 3_600_000);
  });
  it('el aviso de factura lleva el NIT; «sin factura» y los datos incompletos no avisan', () => {
    const c = (plan: J): J => ({ plan, ficha: { ultimoPedido: { codigo: 'XYZ-261005-001', ref: 'r1', ms: 1, factura: 'pedida' } } });
    expect(M['pfResolverFactura'](c({ tipo: 'factura_datos', razonSocial: 'Ana', nit: '482910301' }))).toMatchObject({ tipo: 'factura_datos', aviso: { tipo: 'factura', nit: '482910301' }, patch: { ultimoPedido: { factura: 'dada' } } });
    expect(M['pfResolverFactura'](c({ tipo: 'factura_sin' }))).toMatchObject({ tipo: 'factura_sin', aviso: null });
    expect(M['pfResolverFactura'](c({ tipo: 'factura_datos', nit: '12' }))).toMatchObject({ tipo: 'factura_pedir', aviso: null });
    expect(JSON.stringify(M['pfResolverFactura'](c({ tipo: 'factura_sin' })))).not.toMatch(/\d{7}/);
  });
});

describe('el aviso a la encargada: pedido, factura y consulta, en 10 variables, 4 de respaldo y texto libre', () => {
  const E = M['peCrearEntrega']!({ norm, frase, entregaDeFicha, paraMemoria: (t: string) => t, nombraTienda: () => true });
  const V = M['pvCrearEnvio']!({ frase, intro: (m: string) => m, esEnvio: E['esEnvio'], esRecojo: E['esRecojo'], entregaDeFicha });
  const o = (aviso: J, extra: J = {}): J => ({ aviso, lineas: [], nombre: 'Ana', from: '59100000011', frase, entregaDeFicha, esEnvio: E['esEnvio'], envioDe: V['envioDe'], umbralBs: 500, direccionTienda: () => 'Calle Uno 10', ...extra });
  const entrega = { modo: 'Envío en Alfa Norte', ciudad: 'Alfa Norte', direccion: 'Av. Principal 123', nombre: 'Ana Pérez', telefono: '71230000', ubicacion: { lat: -10, lng: -60 } };
  const pedidoAviso = { tipo: 'pedido', lineas: [], total: 20000, entrega, cotejo: 'llegó y los datos coinciden', codigo: 'XYZ-261005-001', ref: 'r1', factura: 'S/N - NIT 0', banco: '', operacion: '' };
  it('el pedido: 10 variables y 4 de respaldo, con el comprobante, el banco y la operación; el texto libre manda a revisar el depósito', () => {
    const r = M['papArmarAviso'](o(pedidoAviso, { lineas: [{ id: 'manta-01', nombre: 'Manta uno', cantidad: 2, precioCentavos: 10000, detalle: 'roja' }] }));
    expect(r['parametros10']).toHaveLength(10);
    expect(r['parametros4']).toHaveLength(4);
    expect(r['parametros10'][0]).toBe('XYZ-261005-001 · comprobante: llegó y los datos coinciden');
    expect(r['parametros10'][7]).toMatch(/Manta uno \(roja\)/);
    expect(r['parametros10'][8]).toBe('no leído');
    expect(r['texto']).toMatch(/Revisar el depósito en el banco antes de entregar/);   // 28/12/2026: mismo texto que la plantilla de confirmación
    expect(r['texto']).not.toMatch(/acreditad|verificad|recibimos tu pago/i);
  });
  it('el pedido más largo posible cabe en la plantilla de 10 (455) y en la de 4 (860), sin variables vacías ni medio emoji', () => {
    const largo = (x: string, n: number): string => x.repeat(n).slice(0, n * x.length);
    const tope = { modo: largo('Envío ', 7).slice(0, 40), ciudad: 'C'.repeat(40), direccion: largo('Calle 12 ', 14).slice(0, 120), nombre: 'N'.repeat(60), telefono: '591000000099999', ubicacion: { lat: -16.500000, lng: -68.150000 } };
    const lineas = Array.from({ length: 10 }, (_, i) => ({ id: `m-${i}`, nombre: `Manta 🎁 grande de lana número ${i}`, cantidad: 99, precioCentavos: 100000, detalle: 'roja con bordado 🎁🎁 a pedido' }));
    const r = M['papArmarAviso'](o({ ...pedidoAviso, total: 999999900, entrega: tope, comprobante: true, resultado: 'no_cuadra', cotejo: largo('llegó, revisar ', 8), factura: 'S/N - NIT 0 (si el cliente envía sus datos, llegan en un aviso aparte)', banco: 'B'.repeat(40), operacion: '9'.repeat(40) }, { lineas, nombre: 'N'.repeat(60) }));
    for (const [forma, n, disponible] of [['pedido', 10, 455], ['respaldo', 4, 860]] as const) {
      const v = M['apParametrosDe']({ forma }, { p10: r['parametros10'], p4: r['parametros4'] }) as unknown as string[];
      expect(v).toHaveLength(n);
      expect(v.reduce((s, x) => s + Array.from(x).length, 0)).toBeLessThanOrEqual(disponible);
      const todo = v.join(' | ');
      for (const x of v) expect(x).not.toBe('');
      expect(todo).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/);
      for (const debe of ['XYZ-261005-001', 'Bs 9999999', 'N'.repeat(60), '+59100000011', 'B'.repeat(40), '9'.repeat(40), 'llegó']) expect(todo.replace(/[.\u00a0 ](?=\d{3}\b)/g, ''), `${forma}: ${debe}`).toContain(debe);
    }
  });
  it('el NIT viaja SOLO en el aviso de factura; en el del pedido y en el de consulta no está', () => {
    const f = M['papArmarAviso'](o({ tipo: 'factura', codigo: 'XYZ-261005-001', ref: 'r1', razonSocial: 'Ana Quiroga', nit: '482910301' }));
    expect(JSON.stringify(f)).toContain('482910301');
    expect(f['parametros10']).toHaveLength(10);
    expect(JSON.stringify(M['papArmarAviso'](o(pedidoAviso)))).not.toContain('482910301');
    const q = M['papArmarAviso'](o({ tipo: 'consulta', motivo: 'quiere_hablar', mensaje: 'hola «NIT 482910301»' }));
    // 28/12/2026: una consulta no arma las 10 variables del pedido; lleva su forma propia y el respaldo rotulado.
    expect(q['parametros10']).toEqual([]);
    expect(String(q['parametros4'][0])).toMatch(/^CONSULTA, no es un pedido: quiere hablar/);
    expect(q['texto']).toMatch(/^Motivo: quiere hablar$/m);
    expect(q['texto']).toMatch(/^Mensaje del cliente: «hola/m);   // 28/12/2026: un campo por línea, como la plantilla de consulta
    expect(String(q['texto']).split('\n').filter((l) => l.includes('NIT'))).toEqual(['Mensaje del cliente: «hola NIT 482910301»']); // lo que escribe el cliente queda entero en SU línea: no puede fingir otro campo
  });
});

describe('comprobante con diferencias: opción `usted` (apagada por omisión)', () => {
  const f = M['cdDiferenciaConOpciones'] as Fn;
  it('apagada o sin opciones, el texto queda tal cual; encendida convierte «tu» y «tus» a «su» y «sus»', () => {
    const t = 'el monto de tu pedido y tus datos. Tu cuenta';
    expect(f(t, {})).toBe(t);
    expect(f(t, undefined)).toBe(t);
    expect(f(t, { usted: false })).toBe(t);
    expect(f(t, { usted: true })).toBe('el monto de su pedido y sus datos. Su cuenta');
    expect(f(undefined, { usted: true })).toBe('');
  });
});
