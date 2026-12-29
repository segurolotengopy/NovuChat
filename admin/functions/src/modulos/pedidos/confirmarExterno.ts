/**
 * =============================================================================
 * CONFIRMAR UN PEDIDO DE CATÁLOGO EXTERNO — `confirmarPedidoExterno` (B5b, NovuTienda)
 * =============================================================================
 *
 * Una callable del módulo Pedidos. Una persona del negocio (administrador u operador, con contraseña y correo
 * verificado) pulsa «Confirmar» sobre un pedido `recibido` de catálogo externo; el servidor llama FIRMADO a
 * NovuTienda para que descuente el stock y, solo si NovuTienda responde 200, pasa el pedido a `confirmado`.
 *
 * CONTRATO NovuTienda v1 (fijo):
 *   POST {baseUrl}/api/novuchat/v1/pedidos/confirmar
 *   cuerpo EXACTO  {"pedidoId":…, "items":[{"productoId":…, "cantidad":…}], "confirmadoEn":…}
 *   más `"nota"` OPCIONAL a nivel pedido (texto plano, 1 a 500 caracteres, sin control), SOLO si el comercio tiene
 *   `config/pedidos.notaANovuTienda === true` (apagada por omisión: NovuTienda rechaza claves desconocidas con 400).
 *   X-Marca-Tiempo (ms) y X-Firma = HMAC-SHA256 hex de "{marca}.{cuerpo exacto enviado}" (ventana de 5 min)
 *   SIN Bearer: NovuTienda no lo usa (si llega, lo ignora). Esta función lo envía solo si el mapa del secreto lo
 *   trae (`bearer` opcional). Idempotente por `pedidoId`. `confirmadoEn` es ISO 8601 UTC con Z.
 *   200 ok · 400, 401 (firma o credencial), 405 (no se reintentan) · 429, 503 (se reintentan; 503 = sin secreto allá).
 *   409: {ok:false, error:'stock-insuficiente', faltantes:[{productoId, pedido, disponible}]} es SIN stock (no se
 *   reintenta; se puede reintentar al reponer). Otros 409 de inventario traen {error, mensaje} SIN faltantes: es un
 *   rechazo distinto (`inventario_rechazo`), definitivo y sin inventar stock.
 *
 * LO QUE ESTA FUNCIÓN GARANTIZA, y cada línea tiene una prueba que la niega
 * (`pruebas/modulos/pedidos/confirmar-externo.test.ts`):
 *  - Entrada `{tenantId, pedidoId}` (ninguna otra clave; con el recibo encendido, además las de `recibo.ts`). Se exige `esAdminDe` / `esOperDe` de ESE `tenantId`
 *    (contraseña y correo verificado; el soporte no cuenta): un comercio ajeno es `permission-denied`. Además la
 *    cuenta se vuelve a leer (`cuentaVigenteDe`), el comercio debe estar activo, con el módulo Pedidos y con el
 *    catálogo externo habilitado. No se exige sesión reciente: esa barrera es para mover dinero a mano.
 *  - Lo que sale a NovuTienda se arma desde el pedido guardado y SOLO lleva `productoId` y `cantidad` por línea:
 *    nunca precios, nombres, teléfono ni nada del cliente. Una clave extra no puede salir.
 *  - Estados: `recibido` -> `confirmando` (transacción, ANTES de llamar) -> `confirmado` (solo tras un 200).
 *    Mientras está `confirmando`, `cerrarPedidoWa` (solo actúa sobre `recibido`) no puede reemplazarlo ni cancelarlo,
 *    y una segunda confirmación simultánea no llama (hace UNA sola llamada). 409, 429/503 agotados, red, tiempo o
 *    contrato devuelven el pedido a `recibido` en transacción. Un `confirmando` de más de 2 min (la Function murió a
 *    medias) se puede retomar. `confirmado` devuelve OK SIN llamar de nuevo; cualquier otro estado, y todo pedido
 *    que no sea de catálogo externo, se rechaza.
 *  - `confirmadoEn` guardado es EXACTAMENTE el instante enviado (se parsea del cuerpo). Si el pedido se borró
 *    durante la llamada, `not-found`. Si la escritura final falla tras el 200, queda `confirmando` y se puede
 *    retomar pasados 2 min; NovuTienda es idempotente por `pedidoId`, así que repetir no descuenta dos veces.
 *  - App Check por ambiente (producción sí, staging y emulador no) y concurrencia explícita baja (10).
 *  - SECRETO: un solo secreto de Secret Manager (`NOVUTIENDA_CONFIRMAR`) con el mapa
 *      { "<tenantId>": { "baseUrl": "https://…", "firmaSecreto": "…", "bearer"?: "…" } }
 *    (el secreto de firma es único de la plataforma hoy; el `bearer` es opcional y compatible hacia atrás).
 *    Nunca en el repositorio, en Firestore ni en un log. Ausente, ilegible o sin la entrada del comercio:
 *    falla CERRADO (nada sale). La URL debe ser https, sin usuario ni parámetros; no se siguen redirecciones
 *    (llevarían el Bearer, si lo hay, a otro destino).
 *  - Reintento acotado: hasta `MAX_INTENTOS` en 429/503, con espera creciente; cada intento lleva su propia marca
 *    de tiempo y su firma (el cuerpo es el mismo, byte a byte). Cada intento tiene un tope de tiempo.
 *  - Los logs llevan solo el código y el estado HTTP: ni cuerpo, ni URL, ni secreto, ni teléfono.
 *
 * RECIBO POR PEDIDO (`config/pedidos.ventaANovuTienda === true`, apagado por omisión): el cuerpo lleva además `venta`,
 * armada en `recibo.ts` desde el pedido guardado. Sin la bandera, todo lo de arriba es exactamente así.
 * Si el resultado es incierto, el pedido vuelve a `recibido` con `confirmacionIncierta: true` y `cerrarPedidoWa` no lo cierra.
 *
 * Mensajes de WhatsApp por conversación: 0. Escrituras: una transacción sobre el pedido.
 */
import { createHmac } from 'node:crypto';
import { logger } from 'firebase-functions';
import { defineSecret } from 'firebase-functions/params';
import { HttpsError, onCall, type CallableOptions, type CallableRequest } from 'firebase-functions/v2/https';
import { FieldValue, Timestamp, getFirestore, type Firestore } from 'firebase-admin/firestore';
import { REGION } from '../../core/region.js';
import { ID_COMERCIO } from '../../core/conversacion/acceso.js';
import { esAdminDe, esOperDe, exigirAutenticado } from '../../core/seguridad/autorizacion.js';
import { cuentaVigenteDe, type RolVerificado } from '../../core/seguridad/vigencia.js';
import { tieneModulo, type FichaConCapacidades } from '../../registro.js';
import { configExternaDe, idExternoValido } from './pedidoDelQr.js';
import {
  CLAVES_DE_VENTA, MENSAJES_DE_VENTA, armarVenta, decisionesDe, enviarVentaDe, errorDeNovuTienda, leerPregunta409, leerReciboDelExito,
  leerRespuestasDeVenta, type Venta,
} from './recibo.js';

/** Los estados que un pedido de Pedidos puede tener. `confirmado` lo escribe esta callable (B5b); `anulando` y `anulado`, `anularPedidoExterno`. */
export const ESTADOS_DE_PEDIDO = ['recibido', 'confirmando', 'confirmado', 'anulando', 'anulado', 'reemplazado', 'cancelado'] as const;
export type EstadoDePedido = typeof ESTADOS_DE_PEDIDO[number];
/** El estado guardado, o `null` si no es uno conocido (un valor ajeno nunca se confirma). */
export const estadoDelPedido = (v: unknown): EstadoDePedido | null =>
  ESTADOS_DE_PEDIDO.find((e) => e === v) ?? null;
/** Un `confirmando` más viejo que esto se da por abandonado (la Function murió a medias) y se puede retomar. */
export const CONFIRMANDO_MAXIMO_MS = 2 * 60_000;

export const SECRETO_NOVUTIENDA = defineSecret('NOVUTIENDA_CONFIRMAR');

export const RUTA_DE_CONFIRMACION = '/api/novuchat/v1/pedidos/confirmar';
export const RUTA_DE_ANULACION = '/api/novuchat/v1/pedidos/anular';
export const MAX_INTENTOS = 3;
export const ESPERAS_ENTRE_INTENTOS_MS: readonly number[] = [500, 1500];
export const ESPERA_POR_INTENTO_MS = 8000;
/** Lo máximo de una respuesta que se lee (409 siempre; con `venta`, además 200, 400 y 503). */
const MAX_RESPUESTA_409 = 16 * 1024;
export const MAX_CANTIDAD_CONTRATO = 1_000_000;
const MAX_FALTANTES = 30;

/** El contrato de NovuTienda: 1 a 100 caracteres, sin `__`. */
export const idDePedidoParaNovuTienda = (id: unknown): id is string => idExternoValido(id);

export const MENSAJES = {
  noAutorizado: 'No tiene permiso para confirmar pedidos de este negocio.',
  invalido: 'La solicitud no es válida.',
  noExiste: 'El pedido no existe.',
  noElegible: 'Este pedido no se puede confirmar.',
  noConfigurado: 'La confirmación con NovuTienda no está configurada para este negocio.',
  noDisponible: 'No se pudo completar la confirmación. Intente de nuevo en unos minutos.',
  rechazado: 'NovuTienda rechazó la confirmación. Avise a NovuChat.',
  anulado: 'Este pedido fue anulado en la tienda: no se puede confirmar.',
  inventarioRechazo: 'NovuTienda no pudo descontar el inventario de este pedido. Avise a NovuChat.',
  faltantes: 'NovuTienda no tiene stock suficiente para este pedido.',
  enCurso: 'Este pedido ya se está confirmando. Espere unos segundos.',
} as const;

// ---------------------------------------------------------------------------
// PIEZAS PURAS
// ---------------------------------------------------------------------------

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Milisegundos de un Timestamp de Firestore (o `null` si no lo es). */
const milisegundosDe = (v: unknown): number | null =>
  typeof v === 'object' && v !== null && typeof (v as { toMillis?: unknown }).toMillis === 'function' ? (v as { toMillis(): number }).toMillis() : null;

export interface ItemParaNovuTienda { productoId: string; cantidad: number }
export interface CuerpoDeConfirmacion { pedidoId: string; items: ItemParaNovuTienda[]; confirmadoEn: string; nota?: string; venta?: Venta }

/** El contrato admite una `nota` de hasta 500 CARACTERES (puntos de código, no bytes). */
export const MAX_NOTA_NOVUTIENDA = 500;

/**
 * La nota lista para enviar, o `null` (entonces NO se manda; la confirmación sigue). Contrato confirmado por NovuTienda
 * (27/11/2026): de 1 a 500 PUNTOS DE CÓDIGO (`Array.from(nota).length`; un emoji cuenta 1), y rechaza con 400 (no recorta)
 * cualquier control U+0000–001F, U+007F–009F, U+2028 y U+2029 (incluidos \n y \t). Aquí, defensa en profundidad: no sale
 * si hay `\p{Cc}`, U+2028, U+2029, un sustituto suelto (`\p{Cs}`) o un `\p{Cf}` que NO sea el ZWJ (U+200D, que une los
 * emojis compuestos; las marcas bidireccionales no salen), ni si es solo espacios o pasa de 500 puntos. No se modifica ni
 * se recorta: sale tal cual. `notaLimpia` ya deja la nota así al guardarla.
 */
export function notaParaNovuTienda(v: unknown): string | null {
  // Una nota «invisible» (vacía, solo espacios o solo ZWJ) no sale: el ZWJ no cuenta como contenido.
  if (typeof v !== 'string' || v.replace(/\u200d/g, '').trim() === '') return null;
  if (/[\p{Cc}\u2028\u2029\p{Cs}]|(?!\u200d)\p{Cf}/u.test(v)) return null; // `\p{Cs}` con `u` solo casa los sustitutos SUELTOS
  const largo = Array.from(v).length;
  return largo >= 1 && largo <= MAX_NOTA_NOVUTIENDA ? v : null;
}

/**
 * ¿Este comercio envía la nota a NovuTienda? Dato `notaANovuTienda` de `config/pedidos`, APAGADO por omisión: solo el
 * booleano `true` estricto lo enciende (`'true'`, `1`, ausente o cualquier otra forma = apagado). Nace apagado porque
 * NovuTienda rechaza con 400 una clave desconocida: no se enciende hasta que avise que ya acepta `nota`.
 */
export const enviarNotaDe = (config: unknown): boolean =>
  typeof config === 'object' && config !== null && (config as Record<string, unknown>)['notaANovuTienda'] === true;

/**
 * El cuerpo EXACTO del contrato, armado desde el pedido guardado. Devuelve `null` si algo no cumple el
 * contrato (id, cantidad, ítems repetidos o vacíos, ítem que no es externo). Solo `productoId` y `cantidad`
 * salen por línea: se copian a mano, jamás se esparce el ítem guardado.
 * `confirmadoEn` es ISO 8601 en UTC con Z (`toISOString()`), como fija el contrato de NovuTienda.
 */
export function armarCuerpo(pedidoId: string, items: unknown, ahoraMs: number, nota?: string | null): CuerpoDeConfirmacion | null {
  if (!idDePedidoParaNovuTienda(pedidoId)) return null;
  if (!Array.isArray(items) || items.length === 0) return null;
  const vistos = new Set<string>();
  const salida: ItemParaNovuTienda[] = [];
  for (const i of items) {
    if (!esObjeto(i) || i['externa'] !== true) return null;
    const id = i['id'];
    const cant = i['cantidad'];
    if (!idExternoValido(id) || vistos.has(id)) return null;
    if (typeof cant !== 'number' || !Number.isInteger(cant) || cant < 1 || cant > MAX_CANTIDAD_CONTRATO) return null;
    vistos.add(id);
    salida.push({ productoId: id, cantidad: cant });
  }
  // `nota` es opcional: sin nota válida la clave NO existe (ni vacía). Se vuelve a validar aquí por si quien llama no lo hizo.
  const notaOk = notaParaNovuTienda(nota);
  return { pedidoId, items: salida, confirmadoEn: new Date(ahoraMs).toISOString(), ...(notaOk !== null ? { nota: notaOk } : {}) };
}

/** `HMAC-SHA256(firmaSecreto, "{marca}." + cuerpo exacto)` en hexa. */
export const firmaDeConfirmacion = (secreto: string, marcaMs: number | string, cuerpoExacto: string): string =>
  createHmac('sha256', secreto).update(`${marcaMs}.`).update(cuerpoExacto).digest('hex');

export interface DestinoNovuTienda {
  /** La ruta de confirmar. */
  url: string;
  /** La ruta de anular: misma base, mismo secreto y misma firma. */
  urlAnular: string;
  bearer?: string;
  firmaSecreto: string;
  /** El `tenantId` que NovuTienda conoce, si difiere del de NovuChat (clave opcional `tenantTienda` del mapa). */
  tenantTienda?: string;
}

/**
 * El destino de un comercio, o `null`. No se fía de la forma del secreto: JSON roto, comercio ausente, URL que
 * no sea https (o con usuario, contraseña, parámetros o ancla) o claves cortas dan `null`. El `bearer` es OPCIONAL:
 * ausente es válido (no se enviará Authorization); presente, debe ser texto de 8 o más caracteres.
 */
export function destinoDeNovuTienda(secretoCrudo: unknown, tenantId: string): DestinoNovuTienda | null {
  if (typeof secretoCrudo !== 'string' || secretoCrudo === '') return null;
  let mapa: unknown;
  try { mapa = JSON.parse(secretoCrudo); } catch { return null; }
  if (!esObjeto(mapa) || !Object.hasOwn(mapa, tenantId)) return null;
  const d = mapa[tenantId];
  if (!esObjeto(d)) return null;
  if (Object.keys(d).some((k) => k !== 'baseUrl' && k !== 'firmaSecreto' && k !== 'bearer' && k !== 'tenantTienda')) return null; // una clave mal escrita (p. ej. «Bearer») no se acepta en silencio
  const { baseUrl, bearer, firmaSecreto, tenantTienda } = d;
  if (typeof baseUrl !== 'string' || baseUrl.length > 2048) return null;
  if (typeof firmaSecreto !== 'string' || firmaSecreto.length < 8) return null;
  if (bearer !== undefined && (typeof bearer !== 'string' || bearer.length < 8)) return null;
  if (tenantTienda !== undefined && !idExternoValido(tenantTienda)) return null;
  let u: URL;
  try { u = new URL(baseUrl); } catch { return null; }
  if (u.protocol !== 'https:' || u.username !== '' || u.password !== '' || u.hostname === '' || u.search !== '' || u.hash !== '') return null;
  const base = `${u.origin}${u.pathname.replace(/\/+$/, '')}`;
  return {
    url: `${base}${RUTA_DE_CONFIRMACION}`, urlAnular: `${base}${RUTA_DE_ANULACION}`, firmaSecreto,
    ...(bearer !== undefined ? { bearer } : {}),
    ...(tenantTienda !== undefined ? { tenantTienda } : {}),
  };
}

export interface Faltante { productoId: string; nombre?: string; solicitado?: number; disponible?: number }

const entero = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 && v <= MAX_CANTIDAD_CONTRATO * 10 ? v : undefined;

/** Qué significa un 409 de NovuTienda. */
export type Conflicto409 =
  | { tipo: 'stock'; faltantes: Faltante[] }
  | { tipo: 'anulado' }
  | { tipo: 'inventario' };

/**
 * Clasifica el cuerpo de un 409. Es SIN STOCK solo si trae `error === 'stock-insuficiente'` Y una lista
 * `faltantes` (contrato NovuTienda: `{ok:false, error:'stock-insuficiente', faltantes:[{productoId, pedido, disponible}]}`).
 * Todo lo demás (cuerpo ilegible, `{error, mensaje}` sin faltantes, otro `error` aunque traiga `faltantes`) es un
 * rechazo de inventario distinto: no se inventan faltantes.
 * De cada faltante se leen solo ids que ESTE pedido tiene (el nombre sale del pedido, no de la respuesta) y números
 * acotados; la cantidad pedida es `pedido` (se acepta `solicitado` como alias) y sale como `solicitado` hacia la consola.
 */
export function clasificar409(crudo: string, items: unknown): Conflicto409 {
  let r: unknown;
  try { r = JSON.parse(crudo.slice(0, MAX_RESPUESTA_409)); } catch { return { tipo: 'inventario' }; }
  // `pedido-anulado` (contrato NovuTienda, 25/11/2026): el pedido se anuló en la tienda; definitivo, sin reintento.
  if (esObjeto(r) && r['error'] === 'pedido-anulado') return { tipo: 'anulado' };
  if (!esObjeto(r) || r['error'] !== 'stock-insuficiente' || !Array.isArray(r['faltantes'])) return { tipo: 'inventario' };
  const nombres = new Map<string, string>();
  for (const i of Array.isArray(items) ? items : []) {
    if (esObjeto(i) && typeof i['id'] === 'string') nombres.set(i['id'], typeof i['nombre'] === 'string' ? i['nombre'] : '');
  }
  const faltantes: Faltante[] = [];
  for (const f of r['faltantes'].slice(0, MAX_FALTANTES)) {
    if (!esObjeto(f)) continue;
    const id = f['productoId'];
    if (typeof id !== 'string' || !nombres.has(id)) continue;
    const nombre = nombres.get(id);
    const solicitado = entero(f['pedido']) ?? entero(f['solicitado']);
    const disponible = entero(f['disponible']);
    faltantes.push({
      productoId: id,
      ...(nombre ? { nombre } : {}),
      ...(solicitado !== undefined ? { solicitado } : {}),
      ...(disponible !== undefined ? { disponible } : {}),
    });
  }
  return { tipo: 'stock', faltantes };
}

// ---------------------------------------------------------------------------
// LA LLAMADA FIRMADA
// ---------------------------------------------------------------------------

export type ResultadoDeLlamada =
  | { tipo: 'ok'; crudo?: string }
  | { tipo: 'conflicto'; crudo: string }
  | { tipo: 'rechazado'; estado: number; crudo?: string }
  | { tipo: 'agotado'; estado: number; crudo?: string }
  | { tipo: 'red' };

export interface DependenciasDeLlamada {
  http: typeof fetch;
  dormir: (ms: number) => Promise<void>;
  ahora: () => number;
}

/**
 * Llama a NovuTienda. 429/503 se reintentan hasta `MAX_INTENTOS`; todo lo demás se responde de inmediato.
 * Nunca lanza: un error de red o un tiempo agotado es `red`. Con `leerCuerpos` (solo al enviar `venta`) devuelve
 * además el cuerpo de 200, de los rechazos y del último 429/503.
 */
export async function llamarANovuTienda(
  destino: DestinoNovuTienda, cuerpoExacto: string, d: DependenciasDeLlamada, opciones: { leerCuerpos?: boolean } = {},
): Promise<ResultadoDeLlamada> {
  let ultimo = 0;
  let ultimoCrudo: string | undefined;
  /** El cuerpo, solo si se pidió; si no, se libera la conexión sin leerlo. */
  const cuerpoDe = async (r: Response): Promise<{ crudo?: string }> => {
    if (!opciones.leerCuerpos) { vaciar(r); return {}; }
    return { crudo: await leerAcotado(r) };
  };
  for (let intento = 0; intento < MAX_INTENTOS; intento++) {
    if (intento > 0) await d.dormir(ESPERAS_ENTRE_INTENTOS_MS[Math.min(intento - 1, ESPERAS_ENTRE_INTENTOS_MS.length - 1)]!);
    const marca = String(d.ahora());
    let r: Response;
    try {
      r = await d.http(destino.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(destino.bearer !== undefined ? { 'Authorization': `Bearer ${destino.bearer}` } : {}),
          'X-Marca-Tiempo': marca,
          'X-Firma': firmaDeConfirmacion(destino.firmaSecreto, marca, cuerpoExacto),
        },
        body: cuerpoExacto,
        redirect: 'error', // un redirect llevaría la firma (y el Bearer, si lo hay) a otro destino
        signal: AbortSignal.timeout(ESPERA_POR_INTENTO_MS),
      });
    } catch {
      return { tipo: 'red' };
    }
    const estado = r.status;
    if (estado === 200) return { tipo: 'ok', ...await cuerpoDe(r) };
    if (estado === 409) {
      let crudo = '';
      if (opciones.leerCuerpos) crudo = await leerAcotado(r);
      else try { crudo = (await r.text()).slice(0, MAX_RESPUESTA_409); } catch { /* sin detalle */ }
      return { tipo: 'conflicto', crudo };
    }
    const cuerpo = await cuerpoDe(r);
    if (estado === 429 || estado === 503) { ultimo = estado; ultimoCrudo = cuerpo.crudo; continue; }
    return { tipo: 'rechazado', estado, ...cuerpo };
  }
  return { tipo: 'agotado', estado: ultimo, ...(ultimoCrudo !== undefined ? { crudo: ultimoCrudo } : {}) };
}

/** Lee por partes hasta `MAX_RESPUESTA_409` bytes y corta: una respuesta enorme no entra en memoria. Nunca lanza. */
async function leerAcotado(r: Response): Promise<string> {
  const lector = r.body?.getReader();
  if (!lector) return '';
  const decodificador = new TextDecoder();
  let texto = '';
  let leidos = 0;
  try {
    while (leidos < MAX_RESPUESTA_409) {
      const { done, value } = await lector.read();
      if (done) break;
      const parte = value.subarray(0, MAX_RESPUESTA_409 - leidos);
      leidos += parte.byteLength;
      texto += decodificador.decode(parte, { stream: true });
    }
  } catch {
    return '';
  }
  void lector.cancel().catch(() => undefined);
  return texto + decodificador.decode();
}

/** Libera la conexión sin esperar: no hace falta leer el cuerpo de una respuesta que no se usa. */
function vaciar(r: Response): void {
  try { void r.body?.cancel().catch(() => undefined); } catch { /* nada que liberar */ }
}

// ---------------------------------------------------------------------------
// LA CALLABLE
// ---------------------------------------------------------------------------

export interface DependenciasDeConfirmacion extends DependenciasDeLlamada {
  leerSecreto: () => string;
  cuentaVigente: typeof cuentaVigenteDe;
  db: () => Firestore;
}

export const dependenciasReales = (): DependenciasDeConfirmacion => ({
  leerSecreto: () => SECRETO_NOVUTIENDA.value(),
  cuentaVigente: cuentaVigenteDe,
  db: () => getFirestore(),
  http: (...a) => fetch(...a),
  dormir: (ms) => new Promise((ok) => setTimeout(ok, ms)),
  ahora: () => Date.now(),
});

function registrar(codigo: string, extra: { estado?: number } = {}): void {
  // Solo códigos y estados HTTP: jamás cuerpo, URL, secreto, comercio ni teléfono.
  logger.warn('confirmarPedidoExterno', { codigo, ...(extra.estado !== undefined ? { estado: extra.estado } : {}) });
}

const rechazo = (codigo: ConstructorParameters<typeof HttpsError>[0], mensaje: string, motivo: string, extra?: { estado?: number }): HttpsError => {
  registrar(motivo, extra);
  return new HttpsError(codigo, mensaje);
};

/** Lo que se guarda en el pedido ante un 409 definitivo (`en` lo pone `devolver`, con el reloj inyectado). */
export type UltimoRechazo =
  | { motivo: 'stock_insuficiente'; faltantes: Faltante[] }
  | { motivo: 'inventario_rechazo' | 'pedido_anulado' };

export interface RespuestaDeConfirmacion { pedidoId: string; estado: 'confirmado'; yaConfirmado: boolean }

/** Lo que la transacción de reclamo entrega: el cuerpo ya armado y el instante (ms) que lo ata al reclamo. */
interface Reclamo { cuerpo: CuerpoDeConfirmacion; instanteMs: number; items: unknown; destino: DestinoNovuTienda }
type ResultadoDeReclamo = { ya: true } | ({ ya: false } & Reclamo);

export async function atenderConfirmacion(p: CallableRequest, d: DependenciasDeConfirmacion): Promise<RespuestaDeConfirmacion> {
  // 1. Quién: sesión, forma de la entrada y rol DE ESE comercio (esAdminDe / esOperDe; el soporte no cuenta).
  const uid = exigirAutenticado(p);
  const datos = p.data;
  const respuestas = esObjeto(datos) ? leerRespuestasDeVenta(datos) : null;
  if (!esObjeto(datos) || respuestas === null || Object.keys(datos).some((k) => k !== 'tenantId' && k !== 'pedidoId' && !CLAVES_DE_VENTA.includes(k))
    || typeof datos['tenantId'] !== 'string' || !ID_COMERCIO.test(datos['tenantId']) || !idDePedidoParaNovuTienda(datos['pedidoId'])) {
    throw rechazo('invalid-argument', MENSAJES.invalido, 'entrada_invalida');
  }
  const tenantId = datos['tenantId'];
  const pedidoId = datos['pedidoId'];
  const rol: 'admin' | 'oper' | null = esAdminDe(p, tenantId) ? 'admin' : esOperDe(p, tenantId) ? 'oper' : null;
  if (rol === null) throw rechazo('permission-denied', MENSAJES.noAutorizado, 'sin_rol_en_el_comercio');

  // 2. El token no basta: la cuenta sigue habilitada, con el rol, y la sesión es posterior a la última revocación.
  // No se exige SESIÓN RECIENTE (`exigirSesionReciente`): esa barrera es para mover dinero a mano; acá el operador
  // confirma el pedido de su propio comercio y NovuTienda es idempotente por `pedidoId`, así que repetir no daña.
  const authTime = p.auth?.token?.['auth_time'];
  let vigente: boolean;
  try {
    vigente = await d.cuentaVigente(uid, typeof authTime === 'number' ? authTime : Number.NaN, rol as RolVerificado, tenantId);
  } catch {
    throw rechazo('unavailable', MENSAJES.noDisponible, 'cuenta_no_verificable');
  }
  if (!vigente) throw rechazo('permission-denied', MENSAJES.noAutorizado, 'cuenta_no_vigente');

  // 3. El destino se resuelve DENTRO del reclamo, después de las comprobaciones de estado y ANTES de escribir: sin
  // destino válido no sale nada ni cambia nada (falla cerrado), y un pedido ya confirmado responde sin necesitarlo.
  const destinoDeEsteComercio = (): DestinoNovuTienda => {
    let secreto: string;
    try { secreto = d.leerSecreto(); } catch { throw rechazo('failed-precondition', MENSAJES.noConfigurado, 'secreto_ausente'); }
    const destino = destinoDeNovuTienda(secreto, tenantId);
    if (!destino) throw rechazo('failed-precondition', MENSAJES.noConfigurado, 'destino_invalido');
    return destino;
  };

  // 4. El reclamo: en UNA transacción se relee todo y el pedido pasa de `recibido` a `confirmando`. Mientras está
  // `confirmando`, `cerrarPedidoWa` (solo actúa sobre `recibido`) no puede reemplazarlo ni cancelarlo, y una segunda
  // confirmación simultánea no pasa. Un `confirmando` de más de `CONFIRMANDO_MAXIMO_MS` se puede retomar.
  const db = d.db();
  const refPedido = db.doc(`tenants/${tenantId}/pedidos/${pedidoId}`);
  let reclamo: ResultadoDeReclamo;
  try {
    reclamo = await db.runTransaction(async (tx): Promise<ResultadoDeReclamo> => {
      const [ficha, config, snap] = await Promise.all([
        tx.get(db.doc(`tenants/${tenantId}`)), tx.get(db.doc(`tenants/${tenantId}/config/pedidos`)), tx.get(refPedido),
      ]);
      if (!ficha.exists || ficha.get('estado') !== 'activo' || !tieneModulo(ficha.data() as FichaConCapacidades, 'pedidos')) {
        throw rechazo('permission-denied', MENSAJES.noAutorizado, 'comercio_no_habilitado');
      }
      if (configExternaDe(config.exists ? config.data() : undefined) === null) {
        throw rechazo('failed-precondition', MENSAJES.noElegible, 'sin_catalogo_externo');
      }
      // Sin la bandera, las claves del recibo son tan ajenas como cualquier otra: la entrada es la de siempre.
      const conVenta = enviarVentaDe(config.exists ? config.data() : undefined);
      if (!conVenta && Object.keys(respuestas).length > 0) throw rechazo('invalid-argument', MENSAJES.invalido, 'entrada_invalida');
      if (!snap.exists) throw rechazo('not-found', MENSAJES.noExiste, 'pedido_inexistente');
      const pedido = snap.data() as Record<string, unknown>;
      if (pedido['catalogo'] !== 'externo') throw rechazo('failed-precondition', MENSAJES.noElegible, 'pedido_no_externo');
      const ahora = d.ahora();
      const estado = estadoDelPedido(pedido['estado']);
      if (estado === 'confirmado') return { ya: true };
      if (estado === 'confirmando') {
        const desde = milisegundosDe(pedido['confirmandoEn']);
        if (desde !== null && ahora - desde <= CONFIRMANDO_MAXIMO_MS) throw rechazo('failed-precondition', MENSAJES.enCurso, 'ya_se_esta_confirmando');
      } else if (estado !== 'recibido') {
        throw rechazo('failed-precondition', MENSAJES.noElegible, 'estado_no_confirmable');
      }
      // La nota solo sale con la bandera del comercio en `true` y si pasa la validación; si no, el cuerpo es el de siempre.
      const nota = enviarNotaDe(config.exists ? config.data() : undefined) ? notaParaNovuTienda(pedido['notaCliente']) : null;
      let venta: Venta | undefined;
      let itemsDelCuerpo: unknown = pedido['items'];
      if (conVenta) {
        // La forma de pago la elige quien confirma: sin elegir no se confirma ni se llama.
        if (!respuestas.formaPago) throw rechazo('invalid-argument', MENSAJES_DE_VENTA.faltaFormaDePago, 'falta_forma_de_pago');
        const armada = armarVenta(pedido, respuestas.formaPago, respuestas);
        if (!armada.ok) throw rechazo('failed-precondition', MENSAJES_DE_VENTA[armada.motivo], `venta_no_armable_${armada.motivo}`);
        venta = armada.venta;
        itemsDelCuerpo = armada.items;
      }
      const base = armarCuerpo(pedidoId, itemsDelCuerpo, ahora, nota);
      if (!base) throw rechazo('failed-precondition', MENSAJES.noElegible, 'pedido_fuera_de_contrato');
      const cuerpo: CuerpoDeConfirmacion = venta ? { ...base, venta } : base;
      const destino = destinoDeEsteComercio();
      // El instante que se ENVÍA es el que se guarda: se toma del propio cuerpo.
      const instanteMs = Date.parse(cuerpo.confirmadoEn);
      // Retomar un `confirmando` abandonado con recibo: aquel envío pudo llegar a NovuTienda.
      const abandonado = venta !== undefined && estado === 'confirmando';
      tx.update(refPedido, {
        estado: 'confirmando', confirmandoEn: Timestamp.fromMillis(instanteMs), confirmandoPor: uid,
        ...(abandonado ? { confirmacionIncierta: true } : {}),
      });
      return { ya: false, cuerpo, instanteMs, items: pedido['items'], destino };
    });
  } catch (e) {
    if (e instanceof HttpsError) throw e;
    throw rechazo('unavailable', MENSAJES.noDisponible, 'lectura_fallida');
  }
  if (reclamo.ya) return { pedidoId, estado: 'confirmado', yaConfirmado: true };
  const { cuerpo, instanteMs, items, destino } = reclamo;
  const conVenta = cuerpo.venta !== undefined;
  /** Con `venta`, un envío sin respuesta clara no es «falló»: NovuTienda pudo registrarlo. */
  let resultadoIncierto = false;
  /** NovuTienda contestó algo legible que solo responde si el pedido no estaba registrado. */
  let noRegistrado = false;
  const incierto = (motivo: string, extra?: { estado?: number }, mensaje: string = MENSAJES_DE_VENTA.incierto): HttpsError => {
    resultadoIncierto = true;
    registrar(motivo, extra);
    return new HttpsError('unavailable', mensaje, { motivo: 'resultado_incierto' });
  };
  let reciboLeido: ReturnType<typeof leerReciboDelExito> | undefined;

  // 5. Desde acá el pedido está `confirmando`: TODO camino que no termine en 200 lo devuelve a `recibido`.
  // Con un 409 DEFINITIVO se guarda `ultimoRechazo` en la MISMA escritura que devuelve el pedido a `recibido`
  // (cero escrituras extra): así la Consola lo muestra al recargar y a otro operador. 429/503, red y 400/401/405
  // no lo escriben: no son un rechazo de NovuTienda sobre este pedido.
  const devolver = async (rechazoDefinitivo?: UltimoRechazo): Promise<void> => {
    try {
      await db.runTransaction(async (tx) => {
        const s = await tx.get(refPedido);
        // Solo el reclamo propio: si otro lo retomó (pasados 2 min) o ya está confirmado, no se toca.
        if (!s.exists || s.get('estado') !== 'confirmando' || s.get('confirmandoPor') !== uid || milisegundosDe(s.get('confirmandoEn')) !== instanteMs) return;
        tx.update(refPedido, {
          estado: 'recibido', confirmandoEn: FieldValue.delete(), confirmandoPor: FieldValue.delete(),
          ...(rechazoDefinitivo ? { ultimoRechazo: { en: Timestamp.fromMillis(d.ahora()), ...rechazoDefinitivo } } : {}),
          // En la MISMA escritura: entre una y otra el pedido no puede quedar cerrable.
          ...(resultadoIncierto ? { confirmacionIncierta: true } : noRegistrado ? { confirmacionIncierta: FieldValue.delete() } : {}),
        });
      });
    } catch {
      // Si ni esto se pudo, el pedido queda `confirmando` y se puede retomar pasados CONFIRMANDO_MAXIMO_MS.
      registrar('no_se_pudo_devolver_a_recibido');
    }
  };

  let fallo: HttpsError | null = null;
  let rechazoDefinitivo: UltimoRechazo | undefined;
  try {
    const r = await llamarANovuTienda(destino, JSON.stringify(cuerpo), d, { leerCuerpos: conVenta });
    const pregunta = conVenta && r.tipo === 'conflicto' ? leerPregunta409(r.crudo, items) : null;
    if (r.tipo === 'ok') {
      if (conVenta) reciboLeido = leerReciboDelExito(r.crudo ?? '');
    } else if (pregunta) {
      // Una pregunta a la persona no es un rechazo del pedido: no se guarda `ultimoRechazo`.
      noRegistrado = pregunta.detalle.motivo !== 'respuesta_ilegible';
      registrar(pregunta.detalle.motivo, { estado: 409 });
      fallo = new HttpsError('failed-precondition', pregunta.mensaje, pregunta.detalle);
    } else if (conVenta && r.tipo === 'rechazado' && r.estado === 400 && errorDeNovuTienda(r.crudo ?? '') === 'moneda-no-admitida') {
      registrar('moneda_no_admitida', { estado: 400 });
      noRegistrado = true;
      fallo = new HttpsError('failed-precondition', MENSAJES_DE_VENTA.monedaNoAdmitida, { motivo: 'moneda_no_admitida' });
    } else if (conVenta && r.tipo === 'agotado' && r.estado === 503 && errorDeNovuTienda(r.crudo ?? '') === 'sin_cotizacion') {
      registrar('sin_cotizacion', { estado: 503 });
      noRegistrado = true;
      fallo = new HttpsError('unavailable', MENSAJES_DE_VENTA.sinCotizacion, { motivo: 'sin_cotizacion' });
    } else if (conVenta && r.tipo === 'agotado') {
      // Cualquier otro 429 o 503: un intento anterior pudo llegar.
      fallo = incierto('novutienda_no_disponible', { estado: r.estado });
    } else if (conVenta && r.tipo === 'rechazado' && r.estado >= 500) {
      fallo = incierto('novutienda_error_tras_enviar', { estado: r.estado });
    } else if (r.tipo === 'conflicto') {
      const c = clasificar409(r.crudo, items);
      noRegistrado = c.tipo !== 'inventario';
      if (c.tipo === 'stock') {
        registrar('stock_insuficiente', { estado: 409 });
        fallo = new HttpsError('failed-precondition', MENSAJES.faltantes, { motivo: 'stock_insuficiente', faltantes: c.faltantes });
        rechazoDefinitivo = { motivo: 'stock_insuficiente', faltantes: c.faltantes.slice(0, MAX_FALTANTES) };
      } else if (c.tipo === 'anulado') {
        registrar('pedido_anulado', { estado: 409 });
        fallo = new HttpsError('failed-precondition', MENSAJES.anulado, { motivo: 'pedido_anulado' });
        rechazoDefinitivo = { motivo: 'pedido_anulado' };
      } else {
        // Otro 409 de inventario: definitivo, sin faltantes inventados y sin copiar el texto ajeno.
        registrar('inventario_rechazo', { estado: 409 });
        fallo = new HttpsError('failed-precondition', MENSAJES.inventarioRechazo, { motivo: 'inventario_rechazo' });
        rechazoDefinitivo = { motivo: 'inventario_rechazo' };
      }
    } else if (r.tipo === 'rechazado') fallo = rechazo('internal', MENSAJES.rechazado, 'novutienda_rechazo', { estado: r.estado });
    else if (r.tipo === 'agotado') fallo = rechazo('unavailable', MENSAJES.noDisponible, 'novutienda_no_disponible', { estado: r.estado });
    else if (r.tipo === 'red') {
      fallo = conVenta ? incierto('novutienda_sin_respuesta') : rechazo('unavailable', MENSAJES.noDisponible, 'novutienda_sin_respuesta');
    }
  } catch {
    fallo = conVenta ? incierto('error_no_previsto_en_la_llamada') : rechazo('unavailable', MENSAJES.noDisponible, 'error_no_previsto_en_la_llamada');
  }
  if (fallo) {
    await devolver(rechazoDefinitivo);
    throw fallo;
  }

  // 6. NovuTienda aceptó (200): `confirmando` pasa a `confirmado` con EXACTAMENTE el instante enviado.
  // Si el pedido ya no existe (borrado durante la llamada), not-found: no se inventa un documento.
  try {
    await db.runTransaction(async (tx) => {
      const s = await tx.get(refPedido);
      if (!s.exists) throw rechazo('not-found', MENSAJES.noExiste, 'pedido_borrado_tras_el_200');
      const estado = estadoDelPedido(s.get('estado'));
      if (estado === 'confirmado') return;
      if (estado !== 'confirmando' && estado !== 'recibido') throw rechazo('failed-precondition', MENSAJES.noElegible, 'estado_cambio_durante_la_llamada');
      tx.update(refPedido, {
        estado: 'confirmado', confirmadoEn: Timestamp.fromMillis(Date.parse(cuerpo.confirmadoEn)), confirmadoPor: uid,
        confirmandoEn: FieldValue.delete(), confirmandoPor: FieldValue.delete(),
        ultimoRechazo: FieldValue.delete(), // un pedido confirmado no conserva faltantes viejos
        ...(reciboLeido ?? {}), // `recibo` o `motivoSinRecibo`, solo si se envió `venta`
        confirmacionIncierta: FieldValue.delete(),
        ...(cuerpo.venta ? { decisionesDeVenta: decisionesDe(cuerpo.venta) } : {}),
      });
    });
  } catch (e) {
    // Con la escritura caída el pedido queda `confirmando`: se puede volver a pulsar pasados 2 min (o antes no:
    // otro intento ve «se está confirmando»). NovuTienda es idempotente por `pedidoId`.
    if (e instanceof HttpsError) throw e;
    if (conVenta) throw incierto('escritura_fallida', undefined, MENSAJES_DE_VENTA.inciertoAlGuardar);
    throw rechazo('unavailable', MENSAJES.noDisponible, 'escritura_fallida');
  }
  return { pedidoId, estado: 'confirmado', yaConfirmado: false };
}

/** ¿Se exige App Check? Producción sí; staging no (el build de staging no lleva la clave del sitio); emulador tampoco. */
export const APP_CHECK_DE_CONFIRMAR = { produccion: true, staging: false } as const;
/** Concurrencia explícita y baja; en staging (CPU fraccionaria) no se fija. */
export const CONCURRENCIA_DE_CONFIRMAR = 10;

export function opcionesDeConfirmar(env: Record<string, string | undefined>): CallableOptions {
  const staging = env['CPU_FRACCIONARIA'] === 'si';
  const emulador = env['FUNCTIONS_EMULATOR'] === 'true';
  return {
    region: REGION,
    memory: '256MiB',
    maxInstances: 3,
    ...(staging ? {} : { concurrency: CONCURRENCIA_DE_CONFIRMAR }),
    timeoutSeconds: 60,
    enforceAppCheck: emulador ? false : staging ? APP_CHECK_DE_CONFIRMAR.staging : APP_CHECK_DE_CONFIRMAR.produccion,
    secrets: [SECRETO_NOVUTIENDA],
  };
}

export function crearConfirmarPedidoExterno(d: DependenciasDeConfirmacion) {
  return onCall(opcionesDeConfirmar(process.env), async (p: CallableRequest) => {
    try {
      return await atenderConfirmacion(p, d);
    } catch (e) {
      if (e instanceof HttpsError) throw e;
      registrar('error_no_previsto');
      throw new HttpsError('unavailable', MENSAJES.noDisponible);
    }
  });
}

export const confirmarPedidoExterno = crearConfirmarPedidoExterno({
  ...dependenciasReales(),
});
