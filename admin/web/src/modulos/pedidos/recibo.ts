/**
 * Recibo por pedido confirmado (NovuTienda): lo que la pantalla decide, sin React, para probarlo aparte.
 * El servidor es quien decide y valida (`confirmarPedidoExterno` y `recibo.ts`); acá no se arma ningún precio,
 * total, moneda ni cliente para enviar: solo la forma de pago y las respuestas de la persona.
 */

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** El mismo criterio que el servidor: solo `true` estricto. */
export const reciboActivado = (configPedidos: unknown): boolean => esObjeto(configPedidos) && configPedidos['ventaANovuTienda'] === true;

export const FORMAS_DE_PAGO = [
  { valor: 'qr', rotulo: 'QR' },
  { valor: 'transferencia', rotulo: 'Transferencia' },
  { valor: 'efectivo', rotulo: 'Efectivo' },
] as const;
export type FormaDePago = typeof FORMAS_DE_PAGO[number]['valor'];

const ROTULO_DE_PAGO: Record<string, string> = { qr: 'QR', transferencia: 'Transferencia', efectivo: 'Efectivo', credito: 'Crédito', mixto: 'Mixto' };

export const TEXTO_SOLO_PRODUCTOS = 'El recibo registra solo los productos: el envío no está incluido en el total.';
export const TEXTO_NO_PRUEBA_EL_PAGO = 'El recibo registra la venta; no prueba que el dinero haya entrado.';

/** Lo que se muestra de un pedido que volvió a `recibido` sin saber si NovuTienda lo registró. */
export const TEXTO_CONFIRMACION_INCIERTA =
  'No se sabe si NovuTienda recibió la confirmación de este pedido. Vuelva a pulsar «Confirmar»: no se registra dos veces. Un pedido nuevo del cliente no reemplaza a este. Si el cliente ya no lo quiere, confírmelo y después anúlelo.';

/** La respuesta sobre ventas parecidas que se conserva, en palabras, o `null`. */
export function textoDeLaDecision(e: EstadoDeVenta): string | null {
  const r = e.parecidas;
  if (!r) return null;
  if (!('unirA' in r)) return 'Ninguna de las ventas mostradas es esta compra.';
  const numero = e.lista?.candidatas.find((c) => c.ventaId === r.unirA)?.numero;
  return `Se unirá al recibo ${numero ?? 'elegido'}.`;
}

/** Centavos enteros a «1234.50 BOB», sin pasar por decimales. */
export function montoEnCentavos(centavos: unknown, moneda: unknown): string {
  if (typeof centavos !== 'number' || !Number.isSafeInteger(centavos) || centavos < 0) return '—';
  const resto = centavos % 100;
  return `${(centavos - resto) / 100}.${String(resto).padStart(2, '0')} ${typeof moneda === 'string' ? moneda : ''}`.trim();
}

/** El total de productos del pedido, para mostrarlo antes de confirmar; `null` si alguna línea no alcanza. */
export function totalDeProductos(items: unknown): number | null {
  if (!Array.isArray(items) || items.length === 0) return null;
  let total = 0;
  for (const i of items) {
    if (!esObjeto(i)) return null;
    const { cantidad, precioCentavos } = i;
    if (typeof cantidad !== 'number' || !Number.isSafeInteger(cantidad) || typeof precioCentavos !== 'number' || !Number.isSafeInteger(precioCentavos)) return null;
    total += cantidad * precioCentavos;
  }
  return Number.isSafeInteger(total) && total > 0 ? total : null;
}

export interface VentaParecida {
  ventaId: string; numero: string | number; fecha: string; moneda: string; totalCentavos: number; exacta: boolean; mismoTelefono: boolean;
  items: Array<{ nombre: string; cantidad: number }>; totalItems: number;
  /** Lo pone el servidor: esa venta se muestra pero no se puede elegir para unir. */
  sinUnir?: boolean;
}
export interface LineaDePrecio { productoId: string; nombre: string; enviadoCentavos: number; listaCentavos: number | null }
export type RespuestaAParecidas = { unirA: string } | { ninguna: true; vistasHasta: string };

/** Lo que se sabe de un pedido mientras se confirma. Vive en `Pedidos()`, por `pedidoId`. */
export interface EstadoDeVenta {
  formaPago: FormaDePago | null;
  preciosAceptados: boolean;
  parecidas: RespuestaAParecidas | null;
  /** La última lista recibida (de un 409 «venta-parecida»). */
  lista: { vistasHasta: string; total: number; candidatas: VentaParecida[] } | null;
  pregunta: 'parecidas' | 'precio' | null;
  lineas: LineaDePrecio[];
  mensaje: string | null;
  /** No se puede confirmar este pedido con recibo: no se ofrece reintentar. */
  definitivo: boolean;
  enviando: boolean;
}

export const ESTADO_DE_VENTA_INICIAL: EstadoDeVenta = {
  formaPago: null, preciosAceptados: false, parecidas: null, lista: null, pregunta: null, lineas: [], mensaje: null, definitivo: false, enviando: false,
};

/** Lo que viaja a la callable: nunca precios, total, moneda ni cliente. */
export function datosDeConfirmacion(tenantId: string, pedidoId: string, e: EstadoDeVenta): Record<string, unknown> | null {
  if (e.formaPago === null) return null;
  return {
    tenantId, pedidoId, formaPago: e.formaPago,
    ...(e.preciosAceptados ? { preciosAceptados: true } : {}),
    ...(e.parecidas ? { parecidas: e.parecidas } : {}),
  };
}

/** El rechazo de stock e inventario ya queda escrito en el pedido y lo muestra su propio aviso. */
const MOTIVOS_GUARDADOS = ['stock_insuficiente', 'inventario_rechazo', 'pedido_anulado'];
const INCIERTO = 'No se sabe si NovuTienda recibió la confirmación. Vuelva a pulsar «Confirmar»: el pedido no se registra dos veces.';

/** El estado tras un error de la callable. Las respuestas ya dadas se conservan, salvo la que dejó de valer. */
export function estadoTrasError(previo: EstadoDeVenta, e: unknown): EstadoDeVenta {
  const base: EstadoDeVenta = { ...previo, enviando: false, pregunta: null, mensaje: null, lineas: [], definitivo: false };
  const code = esObjeto(e) && typeof e['code'] === 'string' ? e['code'] : '';
  const texto = esObjeto(e) && typeof e['message'] === 'string' ? e['message'] : '';
  const det = esObjeto(e) && esObjeto(e['details']) ? e['details'] : {};
  const motivo = typeof det['motivo'] === 'string' ? det['motivo'] : '';
  if (motivo === 'venta_parecida' && typeof det['vistasHasta'] === 'string' && Array.isArray(det['parecidas'])) {
    // Lista y valor nuevos reemplazan a los anteriores y se vuelve a preguntar: nunca se decide por la persona.
    const candidatas = det['parecidas'] as VentaParecida[];
    return {
      ...base, parecidas: null, pregunta: 'parecidas', mensaje: texto,
      lista: { vistasHasta: det['vistasHasta'], total: typeof det['totalParecidas'] === 'number' ? det['totalParecidas'] : candidatas.length, candidatas },
    };
  }
  if (motivo === 'precio_fuera_de_rango' && Array.isArray(det['lineas'])) {
    return { ...base, preciosAceptados: false, pregunta: 'precio', mensaje: texto, lineas: det['lineas'] as LineaDePrecio[] };
  }
  if (motivo === 'venta_no_unible') {
    return { ...base, parecidas: null, pregunta: previo.lista ? 'parecidas' : null, mensaje: texto };
  }
  if (motivo === 'moneda_no_admitida') return { ...base, mensaje: texto, definitivo: true };
  if (MOTIVOS_GUARDADOS.includes(motivo)) return base;
  // El propio navegador sin respuesta de la Function (tiempo agotado o red): tampoco se sabe qué pasó.
  if (code.endsWith('deadline-exceeded') || (code.endsWith('internal') && texto === 'internal') || texto === 'unavailable') {
    return { ...base, mensaje: INCIERTO };
  }
  return { ...base, mensaje: texto !== '' ? texto : 'No se pudo confirmar el pedido. Intente de nuevo.' };
}

const SIN_RECIBO: Record<string, string> = {
  'modulo-apagado': 'Sin recibo: el punto de venta está apagado en NovuTienda.',
  'configuracion-no-soportada': 'Sin recibo: la configuración del comercio en NovuTienda todavía no lo admite.',
  'confirmado-sin-venta': 'Sin recibo: el pedido ya estaba confirmado en NovuTienda sin venta registrada.',
};
const RECIBO_NO_LEGIBLE = 'No se pudo leer el recibo que respondió NovuTienda. Revíselo en NovuTienda.';

interface PedidoConRecibo { estado?: unknown; recibo?: unknown; motivoSinRecibo?: unknown }

/** La línea del recibo de un pedido confirmado o anulado, o `null` (un pedido sin estos campos se ve como siempre). */
export function textoDelRecibo(p: PedidoConRecibo): string | null {
  if (p.estado !== 'confirmado' && p.estado !== 'anulando' && p.estado !== 'anulado') return null;
  const r = p.recibo;
  if (esObjeto(r)) {
    const numero = typeof r['numero'] === 'string' || typeof r['numero'] === 'number' ? String(r['numero']) : '—';
    if (p.estado === 'anulado') {
      return r['unido'] === true
        ? `Se quitó la unión con el recibo ${numero} de caja: ni el stock ni la venta de caja cambiaron.`
        : `Recibo ${numero} anulado.`;
    }
    const forma = ROTULO_DE_PAGO[String(r['formaPago'])] ?? '—';
    return `Recibo ${numero}${r['unido'] === true ? ' (unido a una venta de caja)' : ''} · ${montoEnCentavos(r['totalCentavos'], r['moneda'])} · ${forma}`;
  }
  if (p.estado !== 'confirmado' || typeof p.motivoSinRecibo !== 'string') return null;
  return SIN_RECIBO[p.motivoSinRecibo] ?? RECIBO_NO_LEGIBLE;
}

export const TEXTO_ANULAR_UNIDO =
  '¿Anular este pedido? Solo se quitará la unión con la venta de caja: ni el stock ni la venta de caja cambian. No se puede deshacer: el pedido no se podrá volver a confirmar.';
export const TEXTO_ANULAR_CON_RECIBO =
  '¿Anular este pedido? NovuTienda devolverá el stock a la tienda y el recibo quedará anulado. No se puede deshacer: el pedido no se podrá volver a confirmar.';
export const TEXTO_ANULAR_SIN_LEER_RECIBO =
  '¿Anular este pedido? No se pudo leer su recibo: si está unido a una venta de caja, solo se quitará la unión; si no, NovuTienda devolverá el stock y anulará el recibo. No se puede deshacer: el pedido no se podrá volver a confirmar.';

/** El texto de «Anular» de un pedido con recibo, o `null` (vale el de siempre). */
export function textoDeAnulacionConRecibo(p: PedidoConRecibo): string | null {
  if (esObjeto(p.recibo)) return p.recibo['unido'] === true ? TEXTO_ANULAR_UNIDO : TEXTO_ANULAR_CON_RECIBO;
  return p.motivoSinRecibo === 'respuesta-no-legible' ? TEXTO_ANULAR_SIN_LEER_RECIBO : null;
}
