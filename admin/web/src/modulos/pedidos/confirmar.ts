/**
 * «Confirmar» un pedido de catálogo externo (B5b): lo que la pantalla decide, sin React, para probarlo aparte.
 * El servidor es quien valida todo (`confirmarPedidoExterno`); acá solo se decide cuándo mostrar el botón y cómo
 * leer el error. Un botón que se muestra de más no abre nada: el servidor lo vuelve a negar.
 */
export interface FaltanteVista { productoId: string; nombre: string; solicitado?: number; disponible?: number }
export interface ResultadoDeError { mensaje: string; faltantes: FaltanteVista[] }

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** El rol de la sesión en ESTE comercio (`rolEn`): solo `admin` y `oper` pueden confirmar. */
export const rolPuedeConfirmar = (rol: string | null | undefined): boolean => rol === 'admin' || rol === 'oper';

/** El mismo plazo que el servidor (`CONFIRMANDO_MAXIMO_MS`): pasado, un `confirmando` se puede retomar. */
export const CONFIRMANDO_MAXIMO_MS = 2 * 60_000;

/** Desde cuándo (ms) un `confirmando` ya se puede retomar, o `null` si no aplica. */
export function venceElConfirmando(p: { catalogo?: unknown; estado?: unknown; confirmandoEn?: unknown }): number | null {
  const en = p.confirmandoEn;
  if (p.catalogo !== 'externo' || p.estado !== 'confirmando' || !esObjeto(en) || typeof en['toMillis'] !== 'function') return null;
  return (en as unknown as { toMillis(): number }).toMillis() + CONFIRMANDO_MAXIMO_MS + 1;
}

/**
 * Solo un pedido de catálogo externo que sigue `recibido`, y solo para admin u oper de ese comercio, tiene botón.
 * Con `ahoraMs` (la pantalla lo pasa solo con el recibo encendido), también un `confirmando` abandonado.
 */
export function puedeConfirmarse(
  p: { catalogo?: unknown; estado?: unknown; confirmandoEn?: unknown }, rol: string | null | undefined, ahoraMs?: number,
): boolean {
  if (p.catalogo !== 'externo' || !rolPuedeConfirmar(rol)) return false;
  if (p.estado === 'recibido') return true;
  const vence = venceElConfirmando(p);
  return ahoraMs !== undefined && vence !== null && ahoraMs >= vence;
}

/** Un pedido externo `confirmando` se muestra como «Confirmando…», sin botón (otra persona, o esta, ya lo está confirmando). */
export const estaConfirmando = (p: { catalogo?: unknown; estado?: unknown }): boolean =>
  p.catalogo === 'externo' && p.estado === 'confirmando';

/** El error de la callable como lo muestra la pantalla: el 409 (stock) trae la lista; el resto, el mensaje del servidor. */
export function leerErrorDeConfirmar(e: unknown): ResultadoDeError {
  const code = esObjeto(e) && typeof e['code'] === 'string' ? e['code'] : '';
  const mensaje = esObjeto(e) && typeof e['message'] === 'string' && e['message'] !== ''
    ? e['message'] : 'No se pudo confirmar el pedido. Intente de nuevo.';
  const det = esObjeto(e) ? e['details'] : undefined;
  const lista = code.endsWith('failed-precondition') && esObjeto(det) && det['motivo'] === 'stock_insuficiente' && Array.isArray(det['faltantes'])
    ? det['faltantes'] : [];
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  const faltantes: FaltanteVista[] = [];
  for (const f of lista.slice(0, 30)) {
    if (!esObjeto(f) || typeof f['productoId'] !== 'string') continue;
    const solicitado = num(f['solicitado']);
    const disponible = num(f['disponible']);
    faltantes.push({
      productoId: f['productoId'],
      nombre: typeof f['nombre'] === 'string' && f['nombre'] !== '' ? f['nombre'] : f['productoId'],
      ...(solicitado !== undefined ? { solicitado } : {}),
      ...(disponible !== undefined ? { disponible } : {}),
    });
  }
  return { mensaje, faltantes };
}

// ---------------------------------------------------------------------------
// EL RECHAZO GUARDADO EN EL PEDIDO (`ultimoRechazo`) Y «ANULAR»
// ---------------------------------------------------------------------------

export const TEXTO_SIN_STOCK = 'NovuTienda no tiene stock suficiente para este pedido.';
/** Lo que el operador hace ante un rechazo por stock. «Avisar al cliente» existe (PR-B): el botón sale junto a este aviso. */
export const QUE_HACER_SIN_STOCK = 'Qué hacer: reponga el stock en NovuTienda y vuelva a pulsar «Confirmar», o avise al cliente.';
const TEXTO_INVENTARIO = 'NovuTienda no pudo descontar el inventario de este pedido. Avise a NovuChat.';
const TEXTO_ANULADO_EN_TIENDA = 'Este pedido fue anulado en la tienda: no se puede confirmar.';

export interface AvisoDeRechazo extends ResultadoDeError { queHacer?: string }

/**
 * El rechazo que el servidor dejó en el documento del pedido (`ultimoRechazo`), listo para pintar, o `null`. Lectura
 * defensiva: el dato viene de Firestore y solo se muestra mientras el pedido sigue `recibido` (un pedido confirmado
 * no conserva su rechazo). Solo el motivo `stock_insuficiente` produce una lista, y de forma acotada; cualquier otra
 * forma, sin lista. Vive en el documento, así que se ve al recargar y para otro operador.
 */
export function rechazoDelPedido(p: { estado?: unknown; ultimoRechazo?: unknown }): AvisoDeRechazo | null {
  if (p.estado !== 'recibido') return null;
  const r = p.ultimoRechazo;
  if (!esObjeto(r)) return null;
  if (r['motivo'] === 'inventario_rechazo') return { mensaje: TEXTO_INVENTARIO, faltantes: [] };
  if (r['motivo'] === 'pedido_anulado') return { mensaje: TEXTO_ANULADO_EN_TIENDA, faltantes: [] };
  if (r['motivo'] !== 'stock_insuficiente') return null;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
  const faltantes: FaltanteVista[] = [];
  for (const f of (Array.isArray(r['faltantes']) ? r['faltantes'] : []).slice(0, 30)) {
    if (!esObjeto(f) || typeof f['productoId'] !== 'string') continue;
    const solicitado = num(f['solicitado']);
    const disponible = num(f['disponible']);
    faltantes.push({
      productoId: f['productoId'],
      nombre: typeof f['nombre'] === 'string' && f['nombre'] !== '' ? f['nombre'] : f['productoId'],
      ...(solicitado !== undefined ? { solicitado } : {}),
      ...(disponible !== undefined ? { disponible } : {}),
    });
  }
  return { mensaje: TEXTO_SIN_STOCK, faltantes, queHacer: QUE_HACER_SIN_STOCK };
}

/** Anular deshace una venta sin vuelta atrás: solo el administrador de ESE comercio (decisión D5). */
export const rolPuedeAnular = (rol: string | null | undefined): boolean => rol === 'admin';

/** Solo un pedido externo `confirmado`, y solo para el administrador, tiene «Anular pedido». */
export const puedeAnularse = (p: { catalogo?: unknown; estado?: unknown }, rol: string | null | undefined): boolean =>
  p.catalogo === 'externo' && p.estado === 'confirmado' && rolPuedeAnular(rol);

export const estaAnulando = (p: { catalogo?: unknown; estado?: unknown }): boolean =>
  p.catalogo === 'externo' && p.estado === 'anulando';
export const estaAnulado = (p: { catalogo?: unknown; estado?: unknown }): boolean =>
  p.catalogo === 'externo' && p.estado === 'anulado';

export const TEXTO_CONFIRMAR_ANULACION =
  '¿Anular este pedido? NovuTienda devolverá el stock a la tienda. No se puede deshacer: el pedido no se podrá volver a confirmar.';

/** El error de la callable de anular: el mensaje del servidor, sin lista. */
export function leerErrorDeAnular(e: unknown): ResultadoDeError {
  const mensaje = esObjeto(e) && typeof e['message'] === 'string' && e['message'] !== ''
    ? e['message'] : 'No se pudo anular el pedido. Intente de nuevo.';
  return { mensaje, faltantes: [] };
}
