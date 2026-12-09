/**
 * VISOR DE MEDIOS DE CONVERSACIONES (M3b) — la parte pura, sin React.
 *
 * Los medios (foto, PDF, audio) que mandó el cliente los guarda el servidor 90 días y SOLO los entrega
 * la callable `verMedio` (auditada y con tope por usuario): `{tipo, mime, tamano, base64}`. Contrato:
 * `NOVUCHAT_contrato-visor-medios-M3` §1 y §2. La consola nunca manda una ruta: manda `{tenantId,
 * conversacionId, idMeta}`.
 *
 * COPIA DECLARADA de `modulos/cobros/visorComprobante.ts` (`MIMES_DE_IMAGEN`, `BASE64`, `srcDeImagen`,
 * `bytesDeBase64`): Central no puede importar de un módulo (fronteras.test.ts). Si cambia la lista
 * cerrada de imágenes, cambia en los dos sitios.
 *
 * Los errores se muestran por `code` (y `details` solo para `anotado`/`pendiente`), jamás por `message`.
 */

export const MIMES_DE_IMAGEN = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MIME_DE_PDF = 'application/pdf';
/** Los de `MIMES_ACEPTADOS` del servidor (core/medios/tipos.ts) para audio. */
export const MIMES_DE_AUDIO = [
  'audio/ogg', 'application/ogg', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac',
  'audio/mpeg', 'audio/mp3', 'audio/amr', 'audio/3gpp',
] as const;

export const TEXTO_PENDIENTE = 'Todavía se está guardando el archivo.';
export const TEXTO_VENCIDO = 'El archivo ya no está disponible (se guarda 90 días).';
/** Rótulo y aviso de una imagen que mandó el asistente. Verla aquí NO es prueba de ningún pago (prohibición de cobros). */
export const TEXTO_IMAGEN_DEL_ASISTENTE = 'Imagen enviada por el asistente. Verla aquí no es prueba de ningún pago.';
/** Los archivos que envía una persona desde la consola se guardan 30 días (no 90). */
export const TEXTO_VENCIDO_ENVIADO = 'El archivo ya no está disponible (los archivos enviados se guardan 30 días).';
export const AVISO_DESCARGA_ENVIADO = 'Archivo enviado desde la consola de su negocio.';
export const AVISO_WA_ME =
  'Lo que escribas por aquí queda FUERA del sistema (no aparece en la conversación ni cuenta como conversación del asistente) y no reemplaza a «Tomar».';
/** Alerta obligatoria ANTES de descargar un documento (nunca se abre en la consola). */
export const AVISO_DESCARGA = 'Archivo enviado por un cliente: no lo abra si no confía; puede contener virus.';
/** Tipo del Blob de una descarga: nunca el mime del archivo, para que no se pueda abrir inline. */
export const MIME_DE_DESCARGA = 'application/octet-stream';

/** Lista cerrada de extensiones de descarga (contrato v2 §7.8; mp4 y 3gp son los videos); lo desconocido es `bin`. */
export const EXTENSIONES = ['pdf', 'docx', 'xlsx', 'pptx', 'zip', 'doc', 'xls', 'ppt', 'txt', 'csv', 'mp4', '3gp', 'bin'] as const;
export function extensionSegura(ext: unknown): string {
  return typeof ext === 'string' && (EXTENSIONES as readonly string[]).includes(ext) ? ext : 'bin';
}
/** `archivo-<fecha>.<ext>`: nombre generado por la consola; la extensión sale de la respuesta de `verMedio`. */
export function nombreDeDescarga(extension: unknown, ahora: number): string {
  return `archivo-${new Date(ahora).toISOString().slice(0, 10)}.${extensionSegura(extension)}`;
}
export const AVISO_MACROS = 'Puede contener macros o fórmulas; no habilite contenido.';
const CON_MACROS = ['doc', 'docx', 'xls', 'xlsx', 'ppt', 'pptx', 'csv', 'zip'];
/** Alerta extra (además de la base) para ofimática, csv y zip. */
export const avisoExtraDe = (ext: unknown): string | null => (CON_MACROS.includes(extensionSegura(ext)) ? AVISO_MACROS : null);

/**
 * Qué se ofrece: imagen/audio de lista segura → «Ver»; todo lo demás (documento, video, desconocido) → «Descargar»,
 * La UI es la misma para admin, operador y soporte (contrato v2 §8.3): el servidor decide con su error fijo.
 */
export function modoDeMedio(mime: string): 'ver' | 'descargar' {
  if ((MIMES_DE_IMAGEN as readonly string[]).includes(mime) || (MIMES_DE_AUDIO as readonly string[]).includes(mime)) return 'ver';
  return 'descargar';
}

export interface MedioDeMensaje {
  estado: 'guardado' | 'anotado' | 'pendiente' | 'otro';
  mime: string;
  tamano: number | null;
  /** Hasta cuándo se guarda (ms); `null` si no consta. */
  vence: number | null;
  /** `enviado` = lo mandó una persona desde la consola; `asistente` = lo mandó el asistente (control de calidad); `recibido` = lo mandó el cliente. */
  origen: 'recibido' | 'enviado' | 'asistente';
  /** Nota de voz enviada por una persona. */
  voz: boolean;
  /** Nombre del documento enviado (cortado a 240); `''` si no consta. */
  nombre: string;
}

/** Lee el campo `medio` de un mensaje, tolerante; `null` si no hay (el mensaje se queda como hoy). */
export function medioDeDatos(x: unknown): MedioDeMensaje | null {
  if (typeof x !== 'object' || x === null) return null;
  const m = x as Record<string, unknown>;
  const estado = m['estado'] === 'guardado' || m['estado'] === 'anotado' || m['estado'] === 'pendiente' ? m['estado'] : 'otro';
  const v = m['vence'] as { toMillis?: unknown } | number | null | undefined;
  const vence = typeof v === 'number' ? v
    : v && typeof v === 'object' && typeof v.toMillis === 'function' ? (v.toMillis as () => number)() : null;
  return {
    estado,
    mime: typeof m['mime'] === 'string' ? m['mime'].slice(0, 100) : '',
    tamano: typeof m['tamano'] === 'number' ? m['tamano'] : null,
    vence,
    origen: m['origen'] === 'enviado' ? 'enviado' : m['origen'] === 'asistente' ? 'asistente' : 'recibido',
    voz: m['voz'] === true,
    nombre: typeof m['nombre'] === 'string' ? m['nombre'].slice(0, 240) : '',
  };
}

export type AccionDeMedio = 'ninguna' | 'ver' | 'vencido' | 'anotado' | 'pendiente';

/** Qué dibuja la burbuja: sin `medio`, nada; `guardado` vigente, botón; `guardado` vencido, texto; `anotado`, texto. */
export function accionDeMedio(medio: MedioDeMensaje | null, ahora: number): AccionDeMedio {
  if (!medio) return 'ninguna';
  if (medio.estado === 'anotado') return 'anotado';
  if (medio.estado === 'pendiente') return 'pendiente';
  if (medio.estado !== 'guardado') return 'ninguna';
  if (medio.vence !== null && medio.vence <= ahora) return 'vencido';
  return 'ver';
}

/** «Archivo recibido (Word); no se guarda». */
export function textoAnotado(mime: string): string {
  const m = mime.toLowerCase();
  const tipo = m.includes('wordprocessingml') ? 'Word (docx)'
    : m.includes('spreadsheetml') ? 'Excel (xlsx)' : 'documento';
  return `Archivo recibido (${tipo}); no se guarda`;
}

const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

export function srcDeImagen(mime: unknown, base64: unknown): string | null {
  if (typeof mime !== 'string' || typeof base64 !== 'string') return null;
  if (!(MIMES_DE_IMAGEN as readonly string[]).includes(mime)) return null;
  return BASE64.test(base64) ? `data:${mime};base64,${base64}` : null;
}

export function bytesDeBase64(base64: unknown): Uint8Array | null {
  if (typeof base64 !== 'string' || !BASE64.test(base64)) return null;
  try {
    const bin = atob(base64);
    const b = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    return b;
  } catch { return null; }
}

/** `tipo` y `mime` tienen que ir de acuerdo y estar en la lista cerrada; si no, el visor no dibuja nada. */
export function claseDeMedio(tipo: unknown, mime: unknown): 'imagen' | 'descarga' | 'audio' | 'invalida' {
  if (typeof mime !== 'string') return 'invalida';
  if (tipo === 'image' && (MIMES_DE_IMAGEN as readonly string[]).includes(mime)) return 'imagen';
  if (tipo === 'audio' && (MIMES_DE_AUDIO as readonly string[]).includes(mime)) return 'audio';
  // Lo demás (PDF y todo documento) no se incrusta: se ofrece descarga con alerta.
  return tipo === 'document' || tipo === 'video' || tipo === 'image' || tipo === 'audio' ? 'descarga' : 'invalida';
}

const GENERICO = 'No se pudo abrir el archivo. Intente de nuevo en unos minutos.';

/** Texto fijo por `code` (y `details` para failed-precondition). Nunca el mensaje del servidor. */
export function textoDeErrorMedio(code: unknown, details?: unknown, origen: 'recibido' | 'enviado' | 'asistente' = 'recibido'): string {
  switch (code) {
    case 'functions/unauthenticated':
      return 'No se pudo comprobar su sesión. Recargue la página e inicie sesión de nuevo.';
    case 'functions/permission-denied':
      return 'No tiene permiso para ver este archivo.';
    case 'functions/not-found':
      return origen === 'enviado'
        ? 'No hay un archivo guardado para este mensaje. Los archivos enviados se conservan 30 días.'
        : 'No hay un archivo guardado para este mensaje. Se conserva hasta 90 días desde que llegó.';
    case 'functions/failed-precondition':
      if (details === 'anotado') return 'Este archivo solo se anotó: no se guardó y no se puede mostrar.';
      if (details === 'pendiente') return 'El archivo todavía se está guardando. Intente de nuevo en unos minutos.';
      return 'Este archivo no se puede mostrar desde la consola.';
    case 'functions/invalid-argument':
      return 'Este archivo no se puede mostrar desde la consola.';
    case 'functions/resource-exhausted':
      return 'Alcanzó el máximo de archivos que se pueden ver por ahora. Vuelva a intentar más tarde.';
    case 'functions/unavailable':
      return 'El archivo no está disponible en este momento. Intente de nuevo en unos minutos.';
    default:
      return GENERICO;
  }
}

export type RespuestaVerMedio = { tipo?: unknown; extension?: unknown; mime?: unknown; tamano?: unknown; base64?: unknown };
/** La callable, inyectada: la pantalla pasa `httpsCallable(funciones, 'verMedio')`; las pruebas, una simulada. */
export type LlamarVerMedio = (a: { tenantId: string; conversacionId: string; accion: 'ver' | 'descargar' } & ({ idMeta: string } | { mensajeId: string })) => Promise<{ data: RespuestaVerMedio }>;

export type ResultadoMedio =
  | { ok: true; clase: 'imagen'; src: string }
  | { ok: true; clase: 'audio'; bytes: Uint8Array; mime: string }
  | { ok: true; clase: 'descarga'; bytes: Uint8Array; mime: string; extension: string }
  | { ok: false; texto: string };

/**
 * Pide el medio y lo deja listo para dibujar. Un medio `anotado` o vencido NO llama a la callable.
 * Un tipo o mime fuera de la lista, o un base64 roto, es el error genérico de «no se puede mostrar».
 */
export async function pedirMedio(
  llamar: LlamarVerMedio,
  a: { tenantId: string; conversacionId: string; idMeta: string; mensajeId?: string; accion: 'ver' | 'descargar'; medio: MedioDeMensaje | null; ahora: number },
): Promise<ResultadoMedio> {
  const accion = accionDeMedio(a.medio, a.ahora);
  const origen = a.medio?.origen ?? 'recibido';
  if (accion === 'vencido') return { ok: false, texto: origen === 'enviado' ? TEXTO_VENCIDO_ENVIADO : TEXTO_VENCIDO };
  if (accion !== 'ver') return { ok: false, texto: textoDeErrorMedio('functions/failed-precondition', 'anotado') };
  try {
    // Un archivo enviado por una persona se pide por el id del mensaje (no tiene `idMeta` en `mediosRecibidos`).
    const base = { tenantId: a.tenantId, conversacionId: a.conversacionId, accion: a.accion };
    const r = (await llamar(a.mensajeId ? { ...base, mensajeId: a.mensajeId } : { ...base, idMeta: a.idMeta })).data;
    const clase = claseDeMedio(r.tipo, r.mime);
    const mal = { ok: false as const, texto: textoDeErrorMedio('functions/failed-precondition') };
    if (clase === 'invalida') return mal;
    if (clase === 'imagen') {
      const src = srcDeImagen(r.mime, r.base64);
      return src && a.accion === 'ver' ? { ok: true, clase, src } : mal;
    }
    const bytes = bytesDeBase64(r.base64);
    if (!bytes) return mal;
    // Descargar pide descarga y ver pide vista: si el servidor devuelve otra clase de la pedida, no se dibuja.
    if (clase === 'audio') return a.accion === 'ver' ? { ok: true, clase, bytes, mime: r.mime as string } : mal;
    if (a.accion !== 'descargar') return mal;
    return { ok: true, clase, bytes, mime: r.mime as string, extension: extensionSegura(r.extension) };
  } catch (e) {
    const x = e as { code?: unknown; details?: unknown } | null;
    return { ok: false, texto: textoDeErrorMedio(x?.code, x?.details, origen) };
  }
}

/**
 * Enlace `wa.me` del teléfono de la conversación. Solo con 8 a 15 dígitos y solo para quien ve
 * conversaciones; si no cumple, `null` y no se pinta nada. No envía ni registra nada.
 */
export function enlaceWaMe(telefono: unknown): string | null {
  if (typeof telefono !== 'string') return null;
  const d = telefono.replace(/^\+/, '');
  return /^[0-9]{8,15}$/.test(d) ? `https://wa.me/${d}` : null;
}

/** Dependencias de una descarga; las pruebas pasan unas simuladas. */
export interface DepsDescarga {
  crearUrl: (b: Blob) => string;
  revocar: (u: string) => void;
  /** Un ancla que NUNCA se inserta en el DOM. */
  ancla: () => { href: string; download: string; click: () => void };
  esperar: (f: () => void, ms: number) => unknown;
}
export const MS_REVOCAR = 4000;

/**
 * Descargador de UNA sola vez (un doble clic no baja dos archivos): arma la URL del Blob (ya de tipo
 * octet-stream), hace `click()` en un ancla fuera del DOM y revoca la URL 4 s después (Safari y Firefox
 * pueden cortar la descarga si se revoca al instante).
 */
export function descargadorUnico(d: DepsDescarga) {
  let hecho = false;
  return (blob: Blob, extension: unknown, ahora: number): boolean => {
    if (hecho) return false;
    hecho = true;
    const url = d.crearUrl(blob);
    const a = d.ancla();
    a.href = url;
    a.download = nombreDeDescarga(extension, ahora);
    a.click();
    d.esperar(() => d.revocar(url), MS_REVOCAR);
    return true;
  };
}

/**
 * LO QUE LLEGÓ Y NO ERA TEXTO. El comprobante de pago es lo más importante de
 * una conversación de venta; la imagen no se muestra (NovuChat no la guarda,
 * vive en Meta), pero el mensaje se marca como adjunto para que se encuentre.
 * Mostrar la imagen son tres cosas más (guardar el `media id`, una función que
 * la sirva, el permiso): prometerla con una miniatura rota sería peor.
 */
const ADJUNTOS: Record<string, string> = {
  image: '🖼 Imagen recibida',
  document: '📄 Documento recibido',
  audio: '🎤 Audio',
  location: '📍 Ubicación',
  order: '🛒 Pedido del catálogo',
  interactive: '👆 Respuesta a una lista o botón',
};

/** Lo que se ve en un mensaje de PERSONA con archivo: era enviado, no «el comprobante» del cliente. */
const ADJUNTOS_DE_PERSONA: Record<string, string> = {
  image: '🖼 Imagen enviada',
  document: '📄 Documento enviado',
  audio: '🎤 Audio enviado',
};

/**
 * La etiqueta de un adjunto. Lo que manda el cliente es «recibido»; lo que mandó el negocio (una persona o el asistente,
 * p. ej. su QR) es «enviado». NINGÚN rótulo dice «comprobante»: no toda imagen lo es (en un salón es la foto de un peinado), y
 * llamar comprobante a lo que mandó el negocio choca con la prohibición de cobros. Los comprobantes viven en Cobros. Una imagen
 * del asistente guardada ya lleva su rótulo propio debajo y aquí no repite nada.
 */
export function etiquetaDeAdjunto(direccion: string, esPersona: boolean, tipo: string, voz: boolean, delAsistenteGuardada: boolean): string {
  if (esPersona) return voz ? '🎤 Nota de voz enviada' : (ADJUNTOS_DE_PERSONA[tipo] ?? '');
  if (direccion === 'saliente') {
    if (delAsistenteGuardada) return '';
    return tipo === 'image' ? '🖼 Imagen enviada por el asistente' : tipo === 'document' ? '📄 Documento enviado por el asistente' : (ADJUNTOS[tipo] ?? '');
  }
  return ADJUNTOS[tipo] ?? '';
}

