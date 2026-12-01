/**
 * =============================================================================
 * AVISOS AL CLIENTE DE UN PEDIDO EXTERNO — `avisarAgotadoAlCliente` y `avisarAnulacionAlCliente` (PR-B, B2 a B4, D4)
 * =============================================================================
 *
 * Dos callables del módulo Pedidos. El operador pulsa «Avisar al cliente» (D1: nunca sale solo) y el SERVIDOR arma el texto
 * y lo encola con el autor `sistema` en la cola de «Salida de persona» (Core, `encolarMensajeDelSistema`): el flujo n8n
 * existente lo envía sin cambios y se cuenta como un mensaje de persona. El texto nunca viene del navegador.
 *
 *  - `avisarAgotadoAlCliente({tenantId, pedidoId})`: solo con un pedido externo `recibido` cuyo `ultimoRechazo.motivo` sea
 *    `stock_insuficiente`. Un rechazo = un aviso (clave por pedido y por instante del rechazo): si NovuTienda rechaza otra
 *    vez, hay un rechazo nuevo y se puede avisar de nuevo.
 *  - `avisarAnulacionAlCliente({tenantId, pedidoId})` (D4): solo con un pedido externo `anulado`. Un pedido, un aviso.
 *  - REINTENTO: si el mensaje de ese aviso terminó SIN SALIR (`estadoEnvio: 'rechazado'`: caducado, no enviado o rechazado por
 *    WhatsApp), el operador puede volver a avisar: la clave nueva lleva el sufijo del intento (`-r2`, `-r3`; en la anulación
 *    `:r2`) y sigue siendo idempotente. Si el anterior está pendiente, enviado/aceptado o incierto, NO se repite (`yaAvisado`).
 *  - TOPE: como máximo 3 avisos de agotado por pedido (sumando rechazos e intentos: `conteoAvisoAgotado`) y 3 de anulación
 *    (`conteoAvisoAnulacion`); el cuarto devuelve `ok:false, motivo:'tope_de_avisos'` y no encola nada.
 *
 * QUIÉN: administrador u operador DE ESE comercio (el soporte y un comercio ajeno no), con la cuenta vigente, el comercio
 * activo, habilitado para escribir como persona y con el módulo Pedidos.
 *
 * LA CLAVE (B3). La clave del mensaje es la idempotencia: el documento se crea con `tx.create` en Core, así que dos pulsaciones
 * producen UN solo mensaje.
 *   aviso de agotado:   aviso-agotado-{pedidoId}-{ms de ultimoRechazo.en}
 *   aviso de anulación: aviso-anulacion-{pedidoId}
 * Core exige 16 a 128 caracteres de [A-Za-z0-9_.:-]. Un `pedidoId` válido del contrato (`idExternoValido`: hasta 100
 * caracteres de [A-Za-z0-9._-]) cabe siempre; si algún día no cupiera, la clave se DERIVA de forma estable con la huella
 * del pedido: aviso-agotado-h{primeros 32 hex de sha256(pedidoId)}-{ms} (la misma entrada da siempre la misma clave).
 *
 * LO QUE SE GUARDA. El pedido guarda `avisoAgotado: {en, mensajeId}` (o `avisoAnulacion`) en la misma transacción que la
 * auditoría `aviso_agotado_creado` / `aviso_anulacion_creado` (`tenants/{id}/auditoria`: quién, cuándo y el pedido; NUNCA el
 * texto ni el teléfono). Si esa escritura falla tras encolar, un reintento encuentra el mensaje (`repetido`) y completa la marca.
 * Las reglas de Firestore cierran `pedidos` a todo cliente: estos campos los escribe solo el servidor.
 *
 * FUERA DE LA VENTANA DE 24 h (D3): Core no encola nada y devuelve `{ok:false, motivo:'fuera_de_ventana', mensaje}`; la
 * callable lo devuelve TAL CUAL (no es una excepción) para que la consola lo muestre al operador. La plantilla de Meta de D3
 * todavía no existe: pendiente.
 *
 * TEXTO (D2, literal) y sus reglas: no menciona pagos, acreditaciones ni verificaciones (prohibición 3 de CLAUDE.md) y
 * no promete nada que el flujo no cumpla (solo invita a responder, y la respuesta la recibe el asistente). Los nombres salen
 * del pedido —no de la respuesta de NovuTienda—, saneados, hasta 3 y «y N más».
 *
 * COSTO: +1 mensaje por aviso enviado (0,0113 USD; en BYOC lo paga el comercio). El registro declara `mensajes: 0`: el +1 es
 * condicional, por pedido avisado (D8, el mismo precedente de `rescates.ts`). El reintento es +1 solo si el operador lo pulsa
 * tras un aviso que NO salió (un mensaje `rechazado` no se cuenta: no se cobra doble por un mismo aviso entregado), y nunca
 * pasa de 3 por pedido y tipo.
 */
import { createHash } from 'node:crypto';
import { logger } from 'firebase-functions';
import { HttpsError, onCall, type CallableOptions, type CallableRequest } from 'firebase-functions/v2/https';
import { Timestamp, getFirestore, type Firestore } from 'firebase-admin/firestore';
import { REGION } from '../../core/region.js';
import { ID_COMERCIO } from '../../core/conversacion/acceso.js';
import { exigirComercioHabilitado } from '../../core/conversacion/accesoPersona.js';
import { encolarMensajeDelSistema, type OpcionesDeEncolado, type MotivoDeNoEncolado } from '../../core/conversacion/encolarMensajeDelSistema.js';
import { CLAVE_DE_ENVIO } from '../../core/conversacion/salidaPersona.js';
import { ID_CONVERSACION } from '../../core/conversacion/turno.js';
import { esAdminDe, esOperDe, exigirAutenticado } from '../../core/seguridad/autorizacion.js';
import { cuentaVigenteDe, type RolVerificado } from '../../core/seguridad/vigencia.js';
import { tieneModulo, type FichaConCapacidades } from '../../registro.js';
import { APP_CHECK_DE_CONFIRMAR, CONCURRENCIA_DE_CONFIRMAR, estadoDelPedido } from './confirmarExterno.js';
import { idExternoValido } from './pedidoDelQr.js';

export const MENSAJES_DE_AVISO = {
  noAutorizado: 'No tiene permiso para avisar a clientes de este negocio.',
  invalido: 'La solicitud no es válida.',
  noExiste: 'El pedido no existe.',
  noElegibleAgotado: 'Este pedido no tiene un rechazo por falta de stock al que avisar.',
  noElegibleAnulacion: 'Este pedido no está anulado: no hay anulación que avisar.',
  sinProductos: 'No hay productos agotados que nombrar en este rechazo.',
  noDisponible: 'No se pudo enviar el aviso. Intente de nuevo en unos minutos.',
  topeAgotado: 'Ya se enviaron 3 avisos de falta de stock para este pedido: no se envían más.',
  topeAnulacion: 'Ya se enviaron 3 avisos de anulación para este pedido: no se envían más.',
} as const;

/**
 * El tope de costo: como máximo 3 avisos de agotado por pedido (sumando rechazos e intentos) y 3 de anulación. Cada aviso que
 * sale cuesta un mensaje; el tope acota lo que un pedido puede gastar aunque el operador insista.
 */
export const TOPE_DE_AVISOS_POR_PEDIDO = 3;

/**
 * Los textos literales: D2 para el agotado, con concordancia («se agotó» con un producto, «se agotaron» con varios; Andres por botón,
 * 01/12/2026), y el de la anulación (D4), aprobado por Andres por botón el 01/12/2026.
 */
export const textoDeAgotado = (lista: string, cantidad = 1): string =>
  `Hola. Lo sentimos: ${cantidad > 1 ? 'se agotaron' : 'se agotó'} ${lista} y su pedido todavía no está confirmado. Si quiere cambiarlo o tiene una consulta, responda a este mensaje.`;
export const TEXTO_DE_ANULACION =
  'Hola. Su pedido fue anulado por el negocio. Si tiene una consulta o quiere hacer otro pedido, responda a este mensaje.';

export const MAX_NOMBRES_EN_AVISO = 3;
export const MAX_LARGO_DE_NOMBRE = 40;

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const milisegundosDe = (v: unknown): number | null =>
  typeof v === 'object' && v !== null && typeof (v as { toMillis?: unknown }).toMillis === 'function' ? (v as { toMillis(): number }).toMillis() : null;

/**
 * Un dominio sin esquema («ejemplo.com/x», «algo.bo», «malo.ru»), que WhatsApp convertiría en enlace. CUALQUIER terminación de
 * 2 a 24 letras ASCII (no una lista cerrada: Seguridad, #1206), para no dejar pasar «.ru», «.ai» ni las que vengan. No rompe
 * «Mesa 1.5 m», «Sr. Pérez», «Tabla v2.0», «Vit.C» ni «Dr.Gómez» (dígitos, una sola letra o una letra con tilde tras el punto);
 * ni «Choc.Blanco», «Pack x2.Promo» o «Gral.Paz»: la terminación se quita si va toda en minúsculas o toda en mayúsculas («.com»,
 * «.RU»); una palabra con mayúscula inicial tras el punto es parte del nombre (compuerta del #1206, ronda 1).
 */
const DOMINIO_SIN_ESQUEMA = new RegExp(
  '[\\p{L}\\p{N}][\\p{L}\\p{N}-]*(?:[.\\u3002\\uFF61][\\p{L}\\p{N}-]+)*[.\\u3002\\uFF61]'
  + '(?:[a-z]{2,24}|[A-Z]{2,24})'
  + '(?![\\p{L}\\p{N}-])(?:[/?#:]\\S*)?',
  'gu',
);

/**
 * Un nombre de producto como texto para WhatsApp: sin controles, caracteres de formato invisibles ni saltos de línea, sin las
 * marcas de formato de WhatsApp, sin enlaces ni menciones, espacios colapsados y de hasta 40 caracteres. Vacío si no queda nada.
 */
export function nombreSaneado(v: unknown): string {
  if (typeof v !== 'string') return '';
  // Recorte previo (defensa contra entradas largas: el nombre real llega con 80 como máximo). Las marcas se quitan ANTES de buscar
  // enlaces, para que «h_ttps://…» o «w*ww.…» no rearmen un esquema después (Seguridad, #1206). Las IPv4 también salen.
  const limpio = v.slice(0, 200).normalize('NFKC')
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/[*_~`<>[\]{}|\\@#]/g, '')
    .replace(/(?:https?:\/\/|www\.)\S*/gi, ' ')
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b(?:[/:]\S*)?/g, ' ')
    .replace(DOMINIO_SIN_ESQUEMA, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return Array.from(limpio).slice(0, MAX_LARGO_DE_NOMBRE).join('').trim();
}

/** «A», «A y B», «A, B y C», «A, B, C y 2 más». */
export function listaDeNombres(nombres: readonly string[]): string {
  const unicos = Array.from(new Set(nombres.filter((n) => n !== '')));
  const primeros = unicos.slice(0, MAX_NOMBRES_EN_AVISO);
  const mas = unicos.length - primeros.length;
  if (primeros.length === 0) return '';
  if (mas > 0) return `${primeros.join(', ')} y ${mas} más`;
  if (primeros.length === 1) return primeros[0]!;
  return `${primeros.slice(0, -1).join(', ')} y ${primeros[primeros.length - 1]!}`;
}

/** Los nombres de lo que falta: salen de las líneas del PEDIDO (por id), nunca de la respuesta de NovuTienda. */
export function nombresDeLoAgotado(items: unknown, faltantes: unknown): string[] {
  const porId = new Map<string, string>();
  for (const i of Array.isArray(items) ? items : []) {
    if (esObjeto(i) && typeof i['id'] === 'string') porId.set(i['id'], nombreSaneado(i['nombre']));
  }
  const nombres: string[] = [];
  for (const f of (Array.isArray(faltantes) ? faltantes : []).slice(0, 30)) {
    if (!esObjeto(f) || typeof f['productoId'] !== 'string') continue;
    const n = porId.get(f['productoId']);
    if (n) nombres.push(n);
  }
  return nombres;
}

const huella = (pedidoId: string): string => createHash('sha256').update(`aviso-pedido\n${pedidoId}`).digest('hex').slice(0, 32);

function claveSegura(prefijo: string, pedidoId: string, sufijo: string): string {
  const directa = `${prefijo}-${pedidoId}${sufijo}`;
  return CLAVE_DE_ENVIO.test(directa) ? directa : `${prefijo}-h${huella(pedidoId)}${sufijo}`;
}
/**
 * `aviso-agotado-{pedidoId}-{ms del rechazo}` (derivada de forma estable si el id no cupiera); el intento 2 en adelante
 * agrega `-r2`, `-r3` (el reintento de un aviso que no salió: la misma clave siempre da el mismo intento, así que sigue
 * siendo idempotente). Tras `-{ms}` el sufijo no puede confundirse con un id: el id va antes.
 */
export const claveDeAvisoAgotado = (pedidoId: string, rechazoMs: number, intento = 1): string =>
  claveSegura('aviso-agotado', pedidoId, `-${rechazoMs}${intento > 1 ? `-r${intento}` : ''}`);
/**
 * `aviso-anulacion-{pedidoId}` (derivada de forma estable si el id no cupiera); el intento 2 en adelante agrega `:r2`, `:r3`.
 * Se usa «:» (válido en la clave de Core, imposible en un id de pedido) para que `{id}-r2` nunca choque con el reintento de `{id}`.
 */
export const claveDeAvisoAnulacion = (pedidoId: string, intento = 1): string =>
  claveSegura('aviso-anulacion', pedidoId, intento > 1 ? `:r${intento}` : '');

export interface DependenciasDeAviso {
  cuentaVigente: typeof cuentaVigenteDe;
  db: () => Firestore;
  ahora: () => number;
  /** Solo para las pruebas: el timbre del encolado. */
  tocarTimbre?: OpcionesDeEncolado['tocarTimbre'];
}
export const dependenciasRealesDeAviso = (): DependenciasDeAviso => ({
  cuentaVigente: cuentaVigenteDe, db: () => getFirestore(), ahora: () => Date.now(),
});

export type RespuestaDeAviso =
  | { ok: true; mensajeId: string; yaAvisado: boolean }
  | { ok: false; motivo: MotivoDeNoEncolado | 'sin_productos' | 'tope_de_avisos'; mensaje: string };

function registrar(codigo: string, funcion: string): void {
  // Solo códigos: jamás texto, teléfono, comercio ni cuerpo.
  logger.warn(funcion, { codigo });
}
const rechazo = (funcion: string, codigo: ConstructorParameters<typeof HttpsError>[0], mensaje: string, motivo: string): HttpsError => {
  registrar(motivo, funcion);
  return new HttpsError(codigo, mensaje);
};

interface Contexto { uid: string; tenantId: string; pedidoId: string; db: Firestore; pedido: Record<string, unknown> }

/** Quién (rol, cuenta vigente), el comercio (activo, habilitado, módulo) y el pedido (existe). */
async function prepararContexto(p: CallableRequest, d: DependenciasDeAviso, funcion: string): Promise<Contexto> {
  const uid = exigirAutenticado(p);
  const datos = p.data;
  if (!esObjeto(datos) || Object.keys(datos).some((k) => k !== 'tenantId' && k !== 'pedidoId')
    || typeof datos['tenantId'] !== 'string' || !ID_COMERCIO.test(datos['tenantId']) || !idExternoValido(datos['pedidoId'])) {
    throw rechazo(funcion, 'invalid-argument', MENSAJES_DE_AVISO.invalido, 'entrada_invalida');
  }
  const tenantId = datos['tenantId'];
  const pedidoId = datos['pedidoId'];
  const rol: 'admin' | 'oper' | null = esAdminDe(p, tenantId) ? 'admin' : esOperDe(p, tenantId) ? 'oper' : null;
  if (rol === null) throw rechazo(funcion, 'permission-denied', MENSAJES_DE_AVISO.noAutorizado, 'sin_rol_en_el_comercio');
  const authTime = p.auth?.token?.['auth_time'];
  let vigente: boolean;
  try {
    vigente = await d.cuentaVigente(uid, typeof authTime === 'number' ? authTime : Number.NaN, rol as RolVerificado, tenantId);
  } catch {
    throw rechazo(funcion, 'unavailable', MENSAJES_DE_AVISO.noDisponible, 'cuenta_no_verificable');
  }
  if (!vigente) throw rechazo(funcion, 'permission-denied', MENSAJES_DE_AVISO.noAutorizado, 'cuenta_no_vigente');

  const db = d.db();
  let ficha;
  try { ficha = await exigirComercioHabilitado(tenantId, db); } catch (e) {
    if (e instanceof HttpsError) { registrar('comercio_no_habilitado', funcion); throw e; }
    throw rechazo(funcion, 'unavailable', MENSAJES_DE_AVISO.noDisponible, 'comercio_no_verificable');
  }
  if (!tieneModulo(ficha as FichaConCapacidades, 'pedidos')) {
    throw rechazo(funcion, 'permission-denied', MENSAJES_DE_AVISO.noAutorizado, 'sin_modulo_pedidos');
  }
  let snap;
  try { snap = await db.doc(`tenants/${tenantId}/pedidos/${pedidoId}`).get(); } catch {
    throw rechazo(funcion, 'unavailable', MENSAJES_DE_AVISO.noDisponible, 'lectura_fallida');
  }
  if (!snap.exists) throw rechazo(funcion, 'not-found', MENSAJES_DE_AVISO.noExiste, 'pedido_inexistente');
  return { uid, tenantId, pedidoId, db, pedido: snap.data() as Record<string, unknown> };
}

interface Marca {
  campo: 'avisoAgotado' | 'avisoAnulacion';
  /** Cuántos avisos de este tipo se han encolado para el pedido (el tope de costo); lo escribe solo el servidor. */
  conteo: 'conteoAvisoAgotado' | 'conteoAvisoAnulacion';
  accion: 'aviso_agotado_creado' | 'aviso_anulacion_creado';
}

/** Los avisos ya hechos de un tipo: el contador, o 1 si hay marca de antes del contador. */
const avisosHechos = (pedido: Record<string, unknown>, marca: Marca): number => {
  const n = pedido[marca.conteo];
  return Math.max(typeof n === 'number' && Number.isFinite(n) ? n : 0, esObjeto(pedido[marca.campo]) ? 1 : 0);
};

const SIN_CONVERSACION: RespuestaDeAviso = {
  ok: false, motivo: 'datos_invalidos', mensaje: 'El pedido no tiene una conversación de WhatsApp a la que avisar.',
};

type Decision ={ tipo: 'ya'; mensajeId: string } | { tipo: 'tope' } | { tipo: 'nuevo'; intento: number };

/**
 * Qué hacer con el pedido: avisar por primera vez para este rechazo (o esta anulación), dejar el aviso como está o reintentar.
 *  - La marca apunta a un intento (1 a 3) de ESTE rechazo: se lee su mensaje; solo si TERMINÓ SIN SALIR (`rechazado`: caducado,
 *    no enviado o rechazado por WhatsApp) se permite el intento siguiente. Pendiente, enviado/aceptado, incierto o ilegible
 *    (no existe): `ya`, sin tocar nada (un incierto pudo llegar; repetirlo cobraría dos veces).
 *  - Sin marca de este rechazo: intento 1. En todo caso, con 3 avisos ya hechos del tipo: `tope`.
 */
async function decidir(
  c: Contexto, funcion: string, marca: Marca, conversacionId: string, claveDe: (intento: number) => string,
): Promise<Decision> {
  const m = c.pedido[marca.campo];
  const id = esObjeto(m) ? m['mensajeId'] : null;
  let previo = 0;
  for (let k = 1; k <= TOPE_DE_AVISOS_POR_PEDIDO; k += 1) if (id === claveDe(k)) previo = k;
  let intento = 1;
  if (previo > 0) {
    let msg;
    try { msg = await c.db.doc(`tenants/${c.tenantId}/conversaciones/${conversacionId}/mensajes/${claveDe(previo)}`).get(); } catch {
      throw rechazo(funcion, 'unavailable', MENSAJES_DE_AVISO.noDisponible, 'lectura_del_aviso_fallida');
    }
    if (!msg.exists || msg.get('estadoEnvio') !== 'rechazado') return { tipo: 'ya', mensajeId: claveDe(previo) };
    intento = previo + 1;
  }
  if (avisosHechos(c.pedido, marca) >= TOPE_DE_AVISOS_POR_PEDIDO) return { tipo: 'tope' };
  return { tipo: 'nuevo', intento };
}

/**
 * Encola y deja la marca. `sigueElegible(pedido)` dice si el pedido SIGUE siendo elegible dentro de la transacción de la
 * marca y `yaMarcado(pedido)` si ese aviso ya tiene su marca (doble pulsación, reintento).
 */
async function avisar(
  c: Contexto, d: DependenciasDeAviso, funcion: string, texto: string, clave: string, marca: Marca,
  yaMarcado: (pedido: Record<string, unknown>) => boolean, sigueElegible: (pedido: Record<string, unknown>) => boolean,
  conversacionId: string,
): Promise<RespuestaDeAviso> {
  const ahoraMs = d.ahora();
  let r;
  try {
    r = await encolarMensajeDelSistema(c.db, { tenantId: c.tenantId, conversacionId, texto, clave }, {
      ahoraMs, ...(d.tocarTimbre ? { tocarTimbre: d.tocarTimbre } : {}),
    });
  } catch {
    throw rechazo(funcion, 'unavailable', MENSAJES_DE_AVISO.noDisponible, 'encolado_fallido');
  }
  // Un motivo de negocio (fuera de ventana, bloqueado…) no es una excepción: vuelve tal cual para que el operador lo lea.
  if (!r.ok) { registrar(`no_encolado_${r.motivo}`, funcion); return r; }

  // La marca y la auditoría, en UNA transacción, solo si nadie la dejó antes y el pedido sigue siendo elegible.
  const refPedido = c.db.doc(`tenants/${c.tenantId}/pedidos/${c.pedidoId}`);
  try {
    await c.db.runTransaction(async (tx) => {
      const s = await tx.get(refPedido);
      if (!s.exists) return;
      const pedido = s.data() as Record<string, unknown>;
      if (yaMarcado(pedido) || !sigueElegible(pedido)) return;
      tx.update(refPedido, {
        [marca.campo]: { en: Timestamp.fromMillis(ahoraMs), mensajeId: r.mensajeId },
        [marca.conteo]: avisosHechos(pedido, marca) + 1,
      });
      // Sin texto ni teléfono: quién, cuándo y de qué pedido.
      tx.create(c.db.collection(`tenants/${c.tenantId}/auditoria`).doc(), {
        accion: marca.accion, uid: c.uid, en: Timestamp.fromMillis(ahoraMs), pedidoId: c.pedidoId,
      });
    });
  } catch {
    // El mensaje ya está en la cola; el reintento lo encuentra (`repetido`) y completa la marca.
    throw rechazo(funcion, 'unavailable', MENSAJES_DE_AVISO.noDisponible, 'marca_no_escrita');
  }
  return { ok: true, mensajeId: r.mensajeId, yaAvisado: r.repetido };
}

export const opcionesDeAvisoAlCliente = (env: Record<string, string | undefined>): CallableOptions => {
  const staging = env['CPU_FRACCIONARIA'] === 'si';
  const emulador = env['FUNCTIONS_EMULATOR'] === 'true';
  return {
    region: REGION,
    memory: '256MiB',
    maxInstances: 3,
    ...(staging ? {} : { concurrency: CONCURRENCIA_DE_CONFIRMAR }),
    timeoutSeconds: 60,
    enforceAppCheck: emulador ? false : staging ? APP_CHECK_DE_CONFIRMAR.staging : APP_CHECK_DE_CONFIRMAR.produccion,
  };
};

// ---------------------------------------------------------------------------
// AGOTADO
// ---------------------------------------------------------------------------
const FN_AGOTADO = 'avisarAgotadoAlCliente';

export async function atenderAvisoDeAgotado(p: CallableRequest, d: DependenciasDeAviso): Promise<RespuestaDeAviso> {
  const c = await prepararContexto(p, d, FN_AGOTADO);
  const pedido = c.pedido;
  const rech = pedido['ultimoRechazo'];
  const rechazoMs = esObjeto(rech) ? milisegundosDe(rech['en']) : null;
  if (pedido['catalogo'] !== 'externo' || estadoDelPedido(pedido['estado']) !== 'recibido'
    || !esObjeto(rech) || rech['motivo'] !== 'stock_insuficiente' || rechazoMs === null) {
    throw rechazo(FN_AGOTADO, 'failed-precondition', MENSAJES_DE_AVISO.noElegibleAgotado, 'sin_rechazo_por_stock');
  }
  const nombres = nombresDeLoAgotado(pedido['items'], rech['faltantes']);
  const lista = listaDeNombres(nombres);
  const cantidad = new Set(nombres.filter((n) => n !== '')).size;
  if (lista === '') return { ok: false, motivo: 'sin_productos', mensaje: MENSAJES_DE_AVISO.sinProductos };
  const conversacionId = pedido['conversacionId'];
  if (typeof conversacionId !== 'string' || !ID_CONVERSACION.test(conversacionId)) return SIN_CONVERSACION;
  const marca: Marca = { campo: 'avisoAgotado', conteo: 'conteoAvisoAgotado', accion: 'aviso_agotado_creado' };
  const claveDe = (intento: number): string => claveDeAvisoAgotado(c.pedidoId, rechazoMs, intento);
  // El aviso de ESTE rechazo ya salió o va en camino: responde sin tocar nada. Si terminó sin salir, el siguiente intento
  // lleva otra clave (`-r2`); un rechazo nuevo trae otra clave. Tope: 3 avisos por pedido.
  const decision = await decidir(c, FN_AGOTADO, marca, conversacionId, claveDe);
  if (decision.tipo === 'ya') return { ok: true, mensajeId: decision.mensajeId, yaAvisado: true };
  if (decision.tipo === 'tope') { registrar('tope_de_avisos', FN_AGOTADO); return { ok: false, motivo: 'tope_de_avisos', mensaje: MENSAJES_DE_AVISO.topeAgotado }; }
  const clave = claveDe(decision.intento);
  const mismoRechazo = (q: Record<string, unknown>): boolean => {
    const r = q['ultimoRechazo'];
    return q['catalogo'] === 'externo' && estadoDelPedido(q['estado']) === 'recibido'
      && esObjeto(r) && r['motivo'] === 'stock_insuficiente' && milisegundosDe(r['en']) === rechazoMs;
  };
  return avisar(c, d, FN_AGOTADO, textoDeAgotado(lista, cantidad), clave, marca,
    (q) => { const m = q['avisoAgotado']; return esObjeto(m) && m['mensajeId'] === clave; }, mismoRechazo, conversacionId);
}

// ---------------------------------------------------------------------------
// ANULACIÓN (D4)
// ---------------------------------------------------------------------------
const FN_ANULACION = 'avisarAnulacionAlCliente';

export async function atenderAvisoDeAnulacion(p: CallableRequest, d: DependenciasDeAviso): Promise<RespuestaDeAviso> {
  const c = await prepararContexto(p, d, FN_ANULACION);
  const pedido = c.pedido;
  if (pedido['catalogo'] !== 'externo' || estadoDelPedido(pedido['estado']) !== 'anulado') {
    throw rechazo(FN_ANULACION, 'failed-precondition', MENSAJES_DE_AVISO.noElegibleAnulacion, 'pedido_no_anulado');
  }
  const conversacionId = pedido['conversacionId'];
  if (typeof conversacionId !== 'string' || !ID_CONVERSACION.test(conversacionId)) return SIN_CONVERSACION;
  const marca: Marca = { campo: 'avisoAnulacion', conteo: 'conteoAvisoAnulacion', accion: 'aviso_anulacion_creado' };
  const claveDe = (intento: number): string => claveDeAvisoAnulacion(c.pedidoId, intento);
  const decision = await decidir(c, FN_ANULACION, marca, conversacionId, claveDe);
  if (decision.tipo === 'ya') return { ok: true, mensajeId: decision.mensajeId, yaAvisado: true };
  if (decision.tipo === 'tope') { registrar('tope_de_avisos', FN_ANULACION); return { ok: false, motivo: 'tope_de_avisos', mensaje: MENSAJES_DE_AVISO.topeAnulacion }; }
  const clave = claveDe(decision.intento);
  return avisar(c, d, FN_ANULACION, TEXTO_DE_ANULACION, clave, marca,
    (q) => { const m = q['avisoAnulacion']; return esObjeto(m) && m['mensajeId'] === clave; },
    (q) => q['catalogo'] === 'externo' && estadoDelPedido(q['estado']) === 'anulado', conversacionId);
}

// ---------------------------------------------------------------------------
// LAS CALLABLES
// ---------------------------------------------------------------------------
function envolver(funcion: string, atender: (p: CallableRequest, d: DependenciasDeAviso) => Promise<RespuestaDeAviso>, d: DependenciasDeAviso) {
  return onCall(opcionesDeAvisoAlCliente(process.env), async (p: CallableRequest) => {
    try {
      return await atender(p, d);
    } catch (e) {
      if (e instanceof HttpsError) throw e;
      registrar('error_no_previsto', funcion);
      throw new HttpsError('unavailable', MENSAJES_DE_AVISO.noDisponible);
    }
  });
}
export const crearAvisarAgotadoAlCliente = (d: DependenciasDeAviso) => envolver(FN_AGOTADO, atenderAvisoDeAgotado, d);
export const crearAvisarAnulacionAlCliente = (d: DependenciasDeAviso) => envolver(FN_ANULACION, atenderAvisoDeAnulacion, d);

export const avisarAgotadoAlCliente = crearAvisarAgotadoAlCliente(dependenciasRealesDeAviso());
export const avisarAnulacionAlCliente = crearAvisarAnulacionAlCliente(dependenciasRealesDeAviso());
