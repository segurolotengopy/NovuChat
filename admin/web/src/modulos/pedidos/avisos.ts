/**
 * «Avisar al cliente» (PR-B, B5 y D4): lo que la pantalla decide sin React, para probarlo aparte.
 *
 * El servidor es quien valida todo (`avisarAgotadoAlCliente`, `avisarAnulacionAlCliente`) y quien arma el texto: acá nunca
 * se escribe ni se envía un texto. Un botón que se muestre de más no abre nada: el servidor lo vuelve a negar.
 */
import { estadoDeMensaje, textoEstadoMensaje, vencidoDeEnvio } from '../../central/lib/turno';

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const msDe = (v: unknown): number | null =>
  esObjeto(v) && typeof v['toMillis'] === 'function' ? Number((v as { toMillis(): number }).toMillis()) : null;

/** Administrador u operador de ESE comercio (el mismo criterio de «Confirmar»). */
export const rolPuedeAvisar = (rol: string | null | undefined): boolean => rol === 'admin' || rol === 'oper';

type Pedido = { catalogo?: unknown; estado?: unknown; ultimoRechazo?: unknown; avisoAgotado?: unknown; avisoAnulacion?: unknown };

const mensajeIdDe = (v: unknown): string | null =>
  esObjeto(v) && typeof v['mensajeId'] === 'string' && v['mensajeId'] !== '' ? v['mensajeId'].slice(0, 128) : null;

/** ¿El pedido es externo, sigue `recibido` y su último rechazo es por falta de stock? */
const conRechazoPorStock = (p: Pedido): boolean =>
  p.catalogo === 'externo' && p.estado === 'recibido' && esObjeto(p.ultimoRechazo) && p.ultimoRechazo['motivo'] === 'stock_insuficiente';

/**
 * El aviso de agotado YA enviado para el rechazo actual (su `mensajeId`), o `null`. Vale para este rechazo si se dejó
 * después de él: un rechazo nuevo (otro `en`) vuelve a permitir avisar.
 */
export function avisoDeAgotadoHecho(p: Pedido): string | null {
  if (!conRechazoPorStock(p)) return null;
  const marca = p.avisoAgotado;
  const id = mensajeIdDe(marca);
  const aviso = esObjeto(marca) ? msDe(marca['en']) : null;
  const rechazo = msDe((p.ultimoRechazo as Record<string, unknown>)['en']);
  if (id === null || aviso === null || rechazo === null || aviso < rechazo) return null;
  return id;
}

/** «Avisar al cliente» junto a un rechazo por stock: solo admin u oper, y solo si ese rechazo todavía no se avisó. */
export const puedeAvisarAgotado = (p: Pedido, rol: string | null | undefined): boolean =>
  rolPuedeAvisar(rol) && conRechazoPorStock(p) && avisoDeAgotadoHecho(p) === null;

/** El aviso de anulación ya hecho (su `mensajeId`), o `null`. Solo existe en un pedido externo `anulado`. */
export function avisoDeAnulacionHecho(p: Pedido): string | null {
  if (p.catalogo !== 'externo' || p.estado !== 'anulado') return null;
  return mensajeIdDe(p.avisoAnulacion);
}

/** «Avisar al cliente» tras anular: solo un pedido externo `anulado`, admin u oper, y una sola vez. */
export const puedeAvisarAnulacion = (p: Pedido, rol: string | null | undefined): boolean =>
  rolPuedeAvisar(rol) && p.catalogo === 'externo' && p.estado === 'anulado' && avisoDeAnulacionHecho(p) === null;

export interface ResultadoDeAviso { tipo: 'en_cola' | 'no_salio'; mensaje: string }

export const TEXTO_AVISO_EN_COLA = 'Aviso en cola: se enviará en unos segundos.';
export const TEXTO_AVISO_NO_SALIO = 'No se pudo enviar el aviso.';

/** La respuesta de la callable: `{ok:true,…}` queda en cola; `{ok:false, mensaje}` muestra el motivo que dio el servidor. */
export function leerRespuestaDeAviso(r: unknown): ResultadoDeAviso {
  if (esObjeto(r) && r['ok'] === true) return { tipo: 'en_cola', mensaje: TEXTO_AVISO_EN_COLA };
  const mensaje = esObjeto(r) && typeof r['mensaje'] === 'string' && r['mensaje'] !== '' ? r['mensaje'].slice(0, 200) : TEXTO_AVISO_NO_SALIO;
  return { tipo: 'no_salio', mensaje };
}

/** El error de la callable (permiso, estado del pedido, red): el mensaje del servidor o uno genérico. */
export function leerErrorDeAviso(e: unknown): ResultadoDeAviso {
  const mensaje = esObjeto(e) && typeof e['message'] === 'string' && e['message'] !== '' ? e['message'].slice(0, 200) : TEXTO_AVISO_NO_SALIO;
  return { tipo: 'no_salio', mensaje };
}

/**
 * El estado del mensaje del aviso, tal como lo muestra la consola de conversaciones (mismos textos): pendiente, enviado a
 * WhatsApp, no salió. Sin documento legible, «en cola» (no se inventa un estado).
 */
export function textoDelEstadoDelAviso(msg: { estadoEnvio?: unknown; codigoEnvio?: unknown; ts?: unknown; reclamadoEn?: unknown } | null, ahoraMs: number): string {
  if (msg === null) return TEXTO_AVISO_EN_COLA;
  const estado = estadoDeMensaje(msg.estadoEnvio);
  if (estado === null) return TEXTO_AVISO_EN_COLA;
  const venc = vencidoDeEnvio(msg.estadoEnvio, msDe(msg.ts) ?? 0, ahoraMs, msDe(msg.reclamadoEn));
  return textoEstadoMensaje(estado, venc, msg.codigoEnvio);
}
