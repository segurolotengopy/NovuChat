/**
 * =============================================================================
 * RECIBO POR PEDIDO CONFIRMADO — la clave `venta` de «confirmar» (NovuTienda)
 * =============================================================================
 *
 * Piezas PURAS de `confirmarPedidoExterno`: qué se envía en `venta`, qué respuestas de la persona se aceptan y cómo
 * se lee lo que NovuTienda contesta. NACE APAGADO: solo `config/pedidos.ventaANovuTienda === true` lo enciende.
 *
 *  - Precios, total, moneda y cliente salen del PEDIDO GUARDADO. Del navegador solo llegan `formaPago`,
 *    `preciosAceptados` y la respuesta a «parecidas», con claves exactas.
 *  - Dinero en centavos ENTEROS. `totalCentavos` = suma de cantidad × precio, solo productos (el envío no se suma).
 *    Moneda del pedido: BOB o ARS; nunca USD.
 *  - Lo que contesta NovuTienda es texto ajeno: se valida campo por campo; lo que no calza no se adivina.
 *
 * El recibo registra la venta: no prueba que haya entrado el dinero.
 */
import { idExternoValido } from './pedidoDelQr.js';

export const FORMAS_DE_PAGO = ['qr', 'transferencia', 'efectivo'] as const;
export type FormaDePago = typeof FORMAS_DE_PAGO[number];
/** Un recibo de caja (pedido unido) puede traer además `credito` o `mixto`. */
export const FORMAS_DE_PAGO_DEL_RECIBO = [...FORMAS_DE_PAGO, 'credito', 'mixto'] as const;

export const MOTIVOS_SIN_RECIBO = ['modulo-apagado', 'configuracion-no-soportada', 'confirmado-sin-venta'] as const;
/** Lo que se guarda cuando el 200 no trae un recibo ni un motivo que se puedan leer. */
export const RECIBO_NO_LEGIBLE = 'respuesta-no-legible';
export const MOTIVOS_NO_UNIBLE = ['inexistente', 'anulada', 'ya-unida', 'no-coincide'] as const;

export const MAX_PRECIO_CENTAVOS = 10_000_000_000;
export const MAX_TOTAL_CENTAVOS = 100_000_000_000;
const MAX_CANTIDAD = 1_000_000;
const MAX_PARECIDAS = 3;
const MAX_ITEMS_POR_PARECIDA = 10;

export const MENSAJES_DE_VENTA = {
  faltaFormaDePago: 'Elija la forma de pago para confirmar. Si no ve las opciones, recargue la página.',
  moneda: 'El recibo solo admite pedidos en BOB o ARS. Este pedido no se puede confirmar con recibo.',
  preciosDistintos: 'El pedido tiene el mismo producto con precios distintos: no se puede armar el recibo. Avise a NovuChat.',
  sinPrecios: 'El pedido no tiene precios válidos para armar el recibo. Avise a NovuChat.',
  parecida: 'NovuTienda encontró ventas de caja parecidas. Revise si alguna es esta compra.',
  precio: 'Hay precios del pedido muy distintos a los de lista.',
  noUnible: {
    'inexistente': 'Esa venta ya no existe o el comercio no puede unir pedidos. Elija de nuevo.',
    'anulada': 'Esa venta fue anulada. Elija de nuevo.',
    'ya-unida': 'Esa venta ya está unida a otro pedido. Elija de nuevo.',
    'no-coincide': 'Esa venta no contiene todos los productos del pedido. Elija de nuevo.',
  },
  ilegible: 'No se pudo leer la respuesta de NovuTienda. El pedido no se confirmó. Intente de nuevo.',
  sinCotizacion: 'NovuTienda no tiene la cotización del día en este momento. El pedido no cambió: intente de nuevo en unos minutos.',
  monedaNoAdmitida: 'NovuTienda no admite la moneda de este pedido: no se puede confirmar con recibo. Avise a NovuChat.',
  incierto: 'No se sabe si NovuTienda recibió la confirmación. Vuelva a pulsar «Confirmar»: el pedido no se registra dos veces.',
  inciertoAlGuardar: 'NovuTienda respondió, pero no se pudo guardar aquí. Espere dos minutos y vuelva a pulsar «Confirmar»: el pedido no se registra dos veces.',
} as const;

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const sinControles = (v: unknown, max: number): v is string =>
  typeof v === 'string' && v.trim() !== '' && v.length <= max && !/[\p{Cc}\u2028\u2029]/u.test(v);
const enteroEntre = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;
const unoDe = <T extends string>(lista: readonly T[], v: unknown): T | null => lista.find((x) => x === v) ?? null;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clavesExactas = (v: Record<string, unknown>, claves: string[]): boolean =>
  Object.keys(v).length === claves.length && claves.every((k) => Object.hasOwn(v, k));

/** Solo el booleano `true` estricto lo enciende (ausente, `'true'`, `1` o cualquier otra forma = apagado). */
export const enviarVentaDe = (config: unknown): boolean => esObjeto(config) && config['ventaANovuTienda'] === true;

// ---------------------------------------------------------------------------
// LO QUE LLEGA DEL NAVEGADOR
// ---------------------------------------------------------------------------

export type RespuestaAParecidas = { unirA: string } | { ninguna: true; vistasHasta: string };
export interface RespuestasDeVenta { formaPago?: FormaDePago; preciosAceptados?: true; parecidas?: RespuestaAParecidas }
export const CLAVES_DE_VENTA: readonly string[] = ['formaPago', 'preciosAceptados', 'parecidas'];

/** ISO 8601 en UTC. Se valida pero NO se reescribe: NovuTienda pide que vuelva tal cual. */
const esInstanteUtc = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?(Z|\+00:00)$/.test(v) && Number.isFinite(Date.parse(v));

/** Las respuestas de la persona, o `null` si alguna no tiene la forma exacta. Las demás claves las revisa quien llama. */
export function leerRespuestasDeVenta(datos: Record<string, unknown>): RespuestasDeVenta | null {
  const salida: RespuestasDeVenta = {};
  if (Object.hasOwn(datos, 'formaPago')) {
    const f = unoDe(FORMAS_DE_PAGO, datos['formaPago']);
    if (f === null) return null;
    salida.formaPago = f;
  }
  if (Object.hasOwn(datos, 'preciosAceptados')) {
    if (datos['preciosAceptados'] !== true) return null;
    salida.preciosAceptados = true;
  }
  if (Object.hasOwn(datos, 'parecidas')) {
    const p = datos['parecidas'];
    if (!esObjeto(p)) return null;
    const { unirA, vistasHasta } = p;
    if (clavesExactas(p, ['unirA']) && typeof unirA === 'string' && UUID.test(unirA)) salida.parecidas = { unirA };
    else if (clavesExactas(p, ['ninguna', 'vistasHasta']) && p['ninguna'] === true && esInstanteUtc(vistasHasta)) {
      salida.parecidas = { ninguna: true, vistasHasta };
    } else return null;
  }
  return salida;
}

// ---------------------------------------------------------------------------
// LO QUE SE ENVÍA (desde el pedido guardado)
// ---------------------------------------------------------------------------

export interface Venta {
  formaPago: FormaDePago;
  moneda: 'BOB' | 'ARS';
  precios: Array<{ productoId: string; precioCentavos: number }>;
  totalCentavos: number;
  cliente?: { nombre?: string; celular?: string };
  preciosAceptados?: true;
  parecidas?: RespuestaAParecidas;
}

export type VentaArmada =
  | { ok: true; venta: Venta; items: Array<{ externa: true; id: string; cantidad: number }> }
  | { ok: false; motivo: 'moneda' | 'preciosDistintos' | 'sinPrecios' };

/** El cliente del pedido guardado (`contacto`), o `undefined`. Nunca se toma del navegador. */
function clienteDe(contacto: unknown): Venta['cliente'] {
  if (!esObjeto(contacto)) return undefined;
  const nombre = contacto['nombre'];
  const celular = contacto['celular'];
  const salida: NonNullable<Venta['cliente']> = {
    ...(sinControles(nombre, 80) ? { nombre } : {}),
    ...(typeof celular === 'string' && /^\d{8,15}$/.test(celular) ? { celular } : {}),
  };
  return Object.keys(salida).length > 0 ? salida : undefined;
}

/**
 * `venta` y sus ítems desde el pedido guardado. Las líneas repetidas del mismo producto se agrupan si tienen el mismo
 * precio; con precios distintos no se envía nada. Todo en centavos enteros.
 */
export function armarVenta(pedido: Record<string, unknown>, formaPago: FormaDePago, r: RespuestasDeVenta): VentaArmada {
  const moneda = unoDe(['BOB', 'ARS'] as const, pedido['moneda']);
  if (moneda === null) return { ok: false, motivo: 'moneda' };
  const lineas = pedido['items'];
  if (!Array.isArray(lineas) || lineas.length === 0) return { ok: false, motivo: 'sinPrecios' };
  const porProducto = new Map<string, { cantidad: number; precio: number }>();
  for (const l of lineas) {
    if (!esObjeto(l) || l['externa'] !== true) return { ok: false, motivo: 'sinPrecios' };
    const id = l['id'];
    const cantidad = l['cantidad'];
    const precio = l['precioCentavos'];
    if (!idExternoValido(id) || !enteroEntre(cantidad, 1, MAX_CANTIDAD) || !enteroEntre(precio, 1, MAX_PRECIO_CENTAVOS)) {
      return { ok: false, motivo: 'sinPrecios' };
    }
    if (l['moneda'] !== moneda) return { ok: false, motivo: 'moneda' };
    const ya = porProducto.get(id);
    if (ya === undefined) porProducto.set(id, { cantidad, precio });
    else if (ya.precio !== precio) return { ok: false, motivo: 'preciosDistintos' };
    else ya.cantidad += cantidad;
  }
  let totalCentavos = 0;
  const items: Array<{ externa: true; id: string; cantidad: number }> = [];
  const precios: Venta['precios'] = [];
  for (const [id, { cantidad, precio }] of porProducto) {
    // Un producto pasado del tope total ya es mayor que `MAX_TOTAL_CENTAVOS`: la comparación vale aunque pierda precisión.
    totalCentavos += cantidad * precio;
    if (cantidad > MAX_CANTIDAD || totalCentavos > MAX_TOTAL_CENTAVOS) return { ok: false, motivo: 'sinPrecios' };
    items.push({ externa: true, id, cantidad });
    precios.push({ productoId: id, precioCentavos: precio });
  }
  // Al unir valen los datos del recibo de caja: el cliente del pedido no viaja.
  const cliente = r.parecidas && 'unirA' in r.parecidas ? undefined : clienteDe(pedido['contacto']);
  return {
    ok: true,
    items,
    venta: {
      formaPago, moneda, precios, totalCentavos,
      ...(cliente ? { cliente } : {}),
      ...(r.preciosAceptados ? { preciosAceptados: true as const } : {}),
      ...(r.parecidas ? { parecidas: r.parecidas } : {}),
    },
  };
}

/** Lo que la persona decidió, para dejarlo en el pedido. Sin datos personales. */
export function decisionesDe(v: Venta): { formaPago: FormaDePago; preciosAceptados?: true; ninguna?: true } {
  return {
    formaPago: v.formaPago,
    ...(v.preciosAceptados ? { preciosAceptados: true as const } : {}),
    ...(v.parecidas && 'ninguna' in v.parecidas ? { ninguna: true as const } : {}),
  };
}

// ---------------------------------------------------------------------------
// LO QUE CONTESTA NOVUTIENDA
// ---------------------------------------------------------------------------

export interface Recibo {
  numero: string | number;
  ventaId: string;
  unido: boolean;
  formaPago: typeof FORMAS_DE_PAGO_DEL_RECIBO[number];
  moneda: string;
  totalCentavos: number;
}

const esNumeroDeRecibo = (v: unknown): v is string | number => sinControles(v, 40) || enteroEntre(v, 0, Number.MAX_SAFE_INTEGER);

const leerJson = (crudo: string): Record<string, unknown> | null => {
  try {
    const r: unknown = JSON.parse(crudo);
    return esObjeto(r) ? r : null;
  } catch { return null; }
};

/** El campo `error` de un cuerpo de error, o `null`. */
export const errorDeNovuTienda = (crudo: string): string | null => {
  const e = leerJson(crudo)?.['error'];
  return typeof e === 'string' ? e : null;
};

/** Lo que se guarda en el pedido tras un 200 con `venta`: el recibo validado, o por qué no hay uno. Nunca se inventa. */
export function leerReciboDelExito(crudo: string): { recibo: Recibo } | { motivoSinRecibo: string } {
  const r = leerJson(crudo);
  const sin = { motivoSinRecibo: RECIBO_NO_LEGIBLE };
  if (r === null) return sin;
  const c = r['recibo'];
  if (c === null) return { motivoSinRecibo: unoDe(MOTIVOS_SIN_RECIBO, r['motivoSinRecibo']) ?? RECIBO_NO_LEGIBLE };
  if (!esObjeto(c)) return sin;
  const { numero, ventaId, unido, moneda, totalCentavos } = c;
  const formaPago = unoDe(FORMAS_DE_PAGO_DEL_RECIBO, c['formaPago']);
  if (!esNumeroDeRecibo(numero) || !sinControles(ventaId, 200) || typeof unido !== 'boolean' || formaPago === null
    || typeof moneda !== 'string' || !/^[A-Z]{3}$/.test(moneda) || !enteroEntre(totalCentavos, 0, Number.MAX_SAFE_INTEGER)) return sin;
  return { recibo: { numero, ventaId, unido, formaPago, moneda, totalCentavos } };
}

/** Una pregunta (o explicación) de un 409 propio de `venta`: el mensaje y el detalle que viaja a la consola. */
export interface Pregunta409 { mensaje: string; detalle: Record<string, unknown> & { motivo: string } }

const ilegible: Pregunta409 = { mensaje: MENSAJES_DE_VENTA.ilegible, detalle: { motivo: 'respuesta_ilegible' } };

/** Una candidata validada entera, o `null`. Si una no se puede leer, no se muestra la lista a medias. */
function leerParecida(c: unknown): Record<string, unknown> | null {
  if (!esObjeto(c)) return null;
  const { ventaId, numero, fecha, moneda, totalCentavos, exacta, mismoTelefono, items, totalItems } = c;
  if (!sinControles(ventaId, 200) || !esNumeroDeRecibo(numero) || !sinControles(fecha, 40) || !sinControles(moneda, 3)
    || !enteroEntre(totalCentavos, 0, Number.MAX_SAFE_INTEGER) || !Array.isArray(items)) return null;
  const lineas: Array<{ nombre: string; cantidad: number }> = [];
  for (const i of items.slice(0, MAX_ITEMS_POR_PARECIDA)) {
    if (!esObjeto(i) || typeof i['nombre'] !== 'string' || !enteroEntre(i['cantidad'], 0, Number.MAX_SAFE_INTEGER)) return null;
    lineas.push({ nombre: i['nombre'].slice(0, 80), cantidad: i['cantidad'] });
  }
  return {
    ventaId, numero, fecha, moneda, totalCentavos, exacta: exacta === true, mismoTelefono: mismoTelefono === true,
    items: lineas, totalItems: enteroEntre(totalItems, lineas.length, Number.MAX_SAFE_INTEGER) ? totalItems : lineas.length,
    // Se muestra igual, pero no se ofrece unir: `unirA` se rechazaría.
    ...(UUID.test(ventaId as string) ? {} : { sinUnir: true }),
  };
}

/**
 * Los 409 propios de `venta`, y el que no se puede leer. `null` = no es uno de ellos (stock, pedido anulado u otro: los clasifica `clasificar409`).
 * De las líneas de precio solo se aceptan productos de ESTE pedido; el nombre sale del pedido.
 */
export function leerPregunta409(crudo: string, itemsDelPedido: unknown): Pregunta409 | null {
  const r = leerJson(crudo);
  // Sin JSON (o cortado) no se sabe qué pasó: no se guarda un rechazo que no se leyó.
  if (r === null) return ilegible;
  if (r['error'] === 'venta-parecida') {
    const lista = r['parecidas'];
    if (!esInstanteUtc(r['vistasHasta']) || !Array.isArray(lista) || lista.length === 0) return ilegible;
    const parecidas = lista.slice(0, MAX_PARECIDAS).map(leerParecida);
    if (parecidas.some((p) => p === null)) return ilegible;
    const total = r['totalParecidas'];
    return {
      mensaje: MENSAJES_DE_VENTA.parecida,
      detalle: {
        motivo: 'venta_parecida', vistasHasta: r['vistasHasta'], parecidas,
        totalParecidas: enteroEntre(total, parecidas.length, Number.MAX_SAFE_INTEGER) ? total : parecidas.length,
      },
    };
  }
  if (r['error'] === 'precio-fuera-de-rango') {
    const nombres = new Map<string, string>();
    for (const i of Array.isArray(itemsDelPedido) ? itemsDelPedido : []) {
      if (esObjeto(i) && typeof i['id'] === 'string') nombres.set(i['id'], typeof i['nombre'] === 'string' ? i['nombre'] : '');
    }
    const lineas: Array<Record<string, unknown>> = [];
    for (const l of Array.isArray(r['lineas']) ? r['lineas'].slice(0, 100) : []) {
      if (!esObjeto(l)) return ilegible;
      const { productoId, enviadoCentavos, listaCentavos } = l;
      if (typeof productoId !== 'string' || !nombres.has(productoId) || !enteroEntre(enviadoCentavos, 1, MAX_PRECIO_CENTAVOS)
        || (listaCentavos !== null && !enteroEntre(listaCentavos, 0, Number.MAX_SAFE_INTEGER))) return ilegible;
      lineas.push({ productoId, nombre: nombres.get(productoId) || productoId, enviadoCentavos, listaCentavos });
    }
    if (lineas.length === 0) return ilegible;
    return { mensaje: MENSAJES_DE_VENTA.precio, detalle: { motivo: 'precio_fuera_de_rango', lineas } };
  }
  if (r['error'] === 'venta-no-unible') {
    const motivoNoUnible = unoDe(MOTIVOS_NO_UNIBLE, r['motivo']);
    if (motivoNoUnible === null) return ilegible;
    return { mensaje: MENSAJES_DE_VENTA.noUnible[motivoNoUnible], detalle: { motivo: 'venta_no_unible', motivoNoUnible } };
  }
  return null;
}
