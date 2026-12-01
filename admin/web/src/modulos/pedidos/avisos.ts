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

type Pedido = {
  catalogo?: unknown; estado?: unknown; ultimoRechazo?: unknown; avisoAgotado?: unknown; avisoAnulacion?: unknown;
  conteoAvisoAgotado?: unknown; conteoAvisoAnulacion?: unknown;
};

/** El tope de costo por pedido y por tipo de aviso (el mismo del servidor, `TOPE_DE_AVISOS_POR_PEDIDO`; una prueba exige que sean iguales). */
export const TOPE_DE_AVISOS = 3;

/** Los avisos ya hechos de un tipo: el contador del servidor, o 1 si hay marca de antes del contador. */
const avisosHechos = (conteo: unknown, marca: unknown): number =>
  Math.max(typeof conteo === 'number' && Number.isFinite(conteo) ? conteo : 0, esObjeto(marca) ? 1 : 0);
export const avisosDeAgotadoHechos = (p: Pedido): number => avisosHechos(p.conteoAvisoAgotado, p.avisoAgotado);
export const avisosDeAnulacionHechos = (p: Pedido): number => avisosHechos(p.conteoAvisoAnulacion, p.avisoAnulacion);

/** El mensaje del aviso, leído de la cola: `null` si no existe, `undefined` si todavía no se leyó. */
export type MensajeDeAviso = { estadoEnvio?: unknown; codigoEnvio?: unknown; ts?: unknown; reclamadoEn?: unknown };
/** Lo que se sabe del mensaje: el documento, o que no se pudo leer (error, sin permiso o inexistente). */
export type EstadoLeido = { msg: MensajeDeAviso } | 'no_leido';

/** El mensaje del aviso terminó SIN SALIR (`rechazado`: caducado, no enviado o rechazado por WhatsApp): se puede volver a avisar. */
export const mensajeNoSalio = (e: EstadoLeido | null | undefined): boolean =>
  e !== null && e !== undefined && e !== 'no_leido' && e.msg.estadoEnvio === 'rechazado';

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
  rolPuedeAvisar(rol) && conRechazoPorStock(p) && avisoDeAgotadoHecho(p) === null && avisosDeAgotadoHechos(p) < TOPE_DE_AVISOS;

/** «Volver a avisar»: el aviso de este rechazo NO salió, y no se llegó al tope de 3. El servidor lo vuelve a decidir. */
export const puedeReintentarAgotado = (p: Pedido, rol: string | null | undefined, e: EstadoLeido | null | undefined): boolean =>
  rolPuedeAvisar(rol) && conRechazoPorStock(p) && avisoDeAgotadoHecho(p) !== null && mensajeNoSalio(e) && avisosDeAgotadoHechos(p) < TOPE_DE_AVISOS;

/** El aviso de anulación ya hecho (su `mensajeId`), o `null`. Solo existe en un pedido externo `anulado`. */
export function avisoDeAnulacionHecho(p: Pedido): string | null {
  if (p.catalogo !== 'externo' || p.estado !== 'anulado') return null;
  return mensajeIdDe(p.avisoAnulacion);
}

/** «Avisar al cliente» tras anular: solo un pedido externo `anulado`, admin u oper, y una sola vez. */
export const puedeAvisarAnulacion = (p: Pedido, rol: string | null | undefined): boolean =>
  rolPuedeAvisar(rol) && p.catalogo === 'externo' && p.estado === 'anulado' && avisoDeAnulacionHecho(p) === null
  && avisosDeAnulacionHechos(p) < TOPE_DE_AVISOS;

/** «Volver a avisar» tras anular: el aviso de anulación NO salió y no se llegó al tope de 3. */
export const puedeReintentarAnulacion = (p: Pedido, rol: string | null | undefined, e: EstadoLeido | null | undefined): boolean =>
  rolPuedeAvisar(rol) && p.catalogo === 'externo' && p.estado === 'anulado' && avisoDeAnulacionHecho(p) !== null
  && mensajeNoSalio(e) && avisosDeAnulacionHechos(p) < TOPE_DE_AVISOS;

export interface ResultadoDeAviso { tipo: 'en_cola' | 'ya_avisado' | 'no_salio'; mensaje: string }

export const TEXTO_AVISO_EN_COLA = 'Aviso en cola: se enviará en unos segundos.';
export const TEXTO_AVISO_NO_SALIO = 'No se pudo enviar el aviso.';
export const TEXTO_AVISO_SIN_ESTADO = 'No se pudo leer el estado del aviso.';

/**
 * La respuesta de la callable: `{ok:true, yaAvisado:false}` queda en cola; `{ok:true, yaAvisado:true}` (o sin el dato) NO dice
 * «en cola»: muestra el estado real del mensaje (`estado`, leído por quien llama) o, si no se pudo leer, que no se pudo leer;
 * `{ok:false, mensaje}` muestra el motivo que dio el servidor.
 */
export function leerRespuestaDeAviso(r: unknown, estado?: EstadoLeido, ahoraMs: number = Date.now()): ResultadoDeAviso {
  if (esObjeto(r) && r['ok'] === true) {
    if (r['yaAvisado'] === false) return { tipo: 'en_cola', mensaje: TEXTO_AVISO_EN_COLA };
    if (estado === undefined || estado === 'no_leido') return { tipo: 'ya_avisado', mensaje: TEXTO_AVISO_SIN_ESTADO };
    return { tipo: 'ya_avisado', mensaje: `Este aviso ya estaba hecho: ${textoDelEstadoDelAviso(estado.msg, ahoraMs)}` };
  }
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
 * WhatsApp, no salió. Sin documento o sin estado legible NO se inventa «en cola»: se dice que no se pudo leer.
 */
export function textoDelEstadoDelAviso(msg: MensajeDeAviso | null, ahoraMs: number): string {
  if (msg === null) return TEXTO_AVISO_SIN_ESTADO;
  const estado = estadoDeMensaje(msg.estadoEnvio);
  if (estado === null) return TEXTO_AVISO_SIN_ESTADO;
  const venc = vencidoDeEnvio(msg.estadoEnvio, msDe(msg.ts) ?? 0, ahoraMs, msDe(msg.reclamadoEn));
  return textoEstadoMensaje(estado, venc, msg.codigoEnvio);
}
