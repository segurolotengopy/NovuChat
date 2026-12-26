/**
 * DATOS DEL ASISTENTE EN VIVO: la vía para cambiar datos de un comercio sin PR (parte A, 23/12/2026).
 *
 * QUÉ ES. `tenants/{t}.datosAsistente = { activo, vigente, borrador, telefonosDePrueba }` apunta a una versión de
 * `tenants/{t}/versionesAsistente/{n}` (`claves`, autor, fecha, aprobado por, resultado de pruebas). `configuracionFlujo`
 * entrega sus `claves` SOLO con `activo === true`; el borrador, solo a un teléfono de prueba. Ningún navegador escribe ni
 * lee las versiones (`firestore.rules`); la ficha del tenant tampoco la escribe ningún navegador.
 *
 * LA BARRERA ESTÁ ACÁ, AL ENTREGAR: aunque algo se escriba mal con el Admin SDK, una versión que no pasa
 * `motivoDeRechazo` no viaja (entera, nunca a medias) y el flujo sigue con lo que tiene incrustado. Quien escriba
 * versiones usa la misma función antes de guardar.
 *
 * Vive en Central y no en Core porque reutiliza el juez de «pago afirmado» de `comportamiento.ts`.
 */
import { createHash } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { logger } from 'firebase-functions';
import { leerTelefonosDePrueba } from '../../core/conversacion/salidaCampana.js';
import { MODELOS } from '../ejes.js';
import { afirmaSinRespaldo, normalizar } from './comportamiento.js';

/**
 * LISTA CERRADA de lo que se puede cambiar en vivo. Quedan AFUERA, y agregar uno es un cambio revisado:
 * lo que toca cobros o precios (`cobroPorAliasAr`, `envioGratisDesdeBs`, `catalogo`); lo que gobierna barreras o
 * estructura (`opcionesComunes`, `identidad`, `identidadDelAsistente`, `ventaApagada`, `negativaSinRespaldo`,
 * `marcaParaNegacion`, `redaccion`, `frasesProhibidasVoz`, `catalogoExterno`, `ficha`, `fichaDelAnuncio`,
 * `codigosDelPedido`, `entregaPorPasos`, `imagenesDeProducto`, `claseGastronomia`, `claseVariantes`,
 * `catalogoPorArea`, `areasDelCatalogo`); y el canal, las credenciales y los teléfonos.
 */
export const CLAVES_EN_VIVO: ReadonlySet<string> = new Set([
  'promptVoz', 'promptVozB', 'instruccionesExtra', 'textos', 'frases', 'frasesSalida', 'derivacionIntros', 'motivosAviso',
  'alertasCatalogo', 'departamentos', 'palabrasNoNombre', 'palabrasCatalogo', 'palabraSinPrecio', 'nombreYDocumento',
  'botonDerivacion', 'saludoBotonDerivacion', 'etiquetasEspeciales', 'piezasDelPedidoNuevo', 'piezasDestacadas',
  'unidadesCorporativas', 'escenasDeCampana', 'menu', 'datosQueNoTenemos', 'nombreNegocio', 'direccion', 'horarioAtencion',
  'tiendas', 'tiendaLaPaz', 'tiendaSantaCruz', 'tiendaLaPazCoordenadas', 'tiendaSantaCruzCoordenadas', 'envioExterior',
  'modosDeEntrega', 'horarioTiendas', 'horarioDias', 'horarioApertura', 'horarioCierre', 'horarioCierresPorTienda', 'modelo',
]);

/** Los modelos que puede nombrar la clave `modelo`: los de Claude de la lista cerrada de la plataforma. */
export const MODELOS_EN_VIVO: readonly string[] = MODELOS.filter((m) => m.startsWith('claude-'));

/** Los mismos topes del lector de datos del armado (`Flujos/src/core/datos/datos-del-tenant.mjs`), más uno del total. */
export const TOPE_TEXTO = 4000;
export const TOPE_JSON_POR_CLAVE = 20000;
export const TOPE_JSON_TOTAL = 200000;
const TOPE_NIVELES = 6;

/** La misma expresión `NIEGA_IA` de los flujos (`Flujos/src/core/procesar-respuesta.js`); la prueba las compara. */
export const NIEGA_IA = /(no\s+soy\s+(un[ao]?\s+)?(bot|robot|m[aá]quina|programa|inteligencia\s+artificial|\bia\b|asistente\s+virtual|autom[aá]tic[ao])|soy\s+(un[ao]?\s+)?(persona|humano|humana|ser\s+humano)|habl(as|[aá]s|a)\s+con\s+(un[ao]?\s+)?(persona|humano|humana))/i;

/** Promesas de una acción futura que nada cumple («solo se ofrece lo que se cumple»). */
const PROMESA = /(?<![\p{L}\p{N}])(?:lo consulto|lo consultar[eé]|(?:te|le|lo|la|les) (?:aviso|avisamos|avisar[eé]|avisaremos|llamamos|llamar[eé]|llamaremos|escribiremos|escribir[aá]n|contactar[eé]|contactaremos|confirmar[eé]|confirmaremos)|(?:te|le) (?:vamos|van) a (?:llamar|avisar|escribir|contactar)|nos comunicaremos|nos pondremos en contacto)(?![\p{L}\p{N}])/iu;

/** Una enumeración entre comillas («…», «…») se lee como una sola lista: «Nunca digas "a", "b" ni "c"» es una prohibición. */
const unirCitas = (s: string): string => s.replace(/(["»”'])([*_]{0,2})\s{0,3},\s{0,3}([*_]{0,2})(["«“'])/g, '$1$2 ni $3$4');

/**
 * ES UN FILTRO CONTRA DESCUIDOS, NO UNA BARRERA: quien aprueba una versión lee la diferencia completa.
 * COBRO POR CONTENIDO (solo en los valores): ninguna URL ni dominio, y ningún alias escrito después de «alias» (la marca
 * `{ALIAS}` sí: la llena el código). Un alias de una sola palabra en minúsculas no se distingue de la prosa: no se detecta.
 */
const URL = /:\/\/|(?<![\p{L}\p{N}])www\.|[\p{L}\p{N}]\.(?:com|net|org|bo|ar|io|ly|me|co|app|shop|store|link|info|xyz|site|online|pe|cl|mx|page|dev)(?![\p{L}\p{N}])/iu;
/** Hasta 60 caracteres después de «alias»: palabras unidas por punto o guion, o una palabra que mezcla letras y cifras. */
const ALIAS_LITERAL = /(?<![\p{L}\p{N}_])alias(?![\p{L}\p{N}_])[^\n]{0,60}?(?<![\p{L}\p{N}{])(?:[\p{L}\p{N}]{2,}(?:[._-][\p{L}\p{N}]{2,})+|(?=\p{L}*\p{N})(?=\p{N}*\p{L})[\p{L}\p{N}]{6,})/iu;
/** «alias: TIENDAFALSA»: en mayúsculas y sin puntos. */
const ALIAS_EN_MAYUSCULAS = /(?<![\p{L}\p{N}_])[Aa][Ll][Ii][Aa][Ss](?![\p{L}\p{N}_])[\s:*"'«“]{1,6}(?:es\s{1,3})?\p{Lu}{6,}(?![\p{L}\p{N}])/u;
/**
 * Cifras unidas por dos o más puntos, comas o barras, con un grupo de 3 o más, como una cuenta: «1.000.234.567.89».
 * Ni un decimal, ni un monto de 7 cifras, ni una fecha, ni una lista de tallas.
 */
const cuentaPartida = (s: string): boolean => (s.match(/\d+(?:[.,/]\d+){2,}/g) ?? [])
  .some((m) => m.replace(/\D/g, '').length >= 8 && m.split(/\D/).some((g) => g.length >= 3)
    && !/^\d{1,2}([./])\d{1,2}\1(?:19|20)\d\d$/.test(m));

/** Un par latitud,longitud exacto y dentro de Bolivia. Es para el pin del mapa: en sus claves no entra otro texto. */
const PAR_DE_COORDENADAS = /^(-?\d{1,2}\.\d{4,8}),\s?(-?\d{1,3}\.\d{4,8})$/;
const CLAVES_DE_COORDENADAS: ReadonlySet<string> = new Set(['tiendaLaPazCoordenadas', 'tiendaSantaCruzCoordenadas']);
function esPinDeBolivia(v: unknown): boolean {
  const m = typeof v === 'string' ? PAR_DE_COORDENADAS.exec(v) : null;
  if (!m) return false;
  const latitud = Number(m[1]);
  const longitud = Number(m[2]);
  return latitud >= -22.95 && latitud <= -9.6 && longitud >= -69.7 && longitud <= -57.4;
}

/** Como se juzga un texto: ancho completo plegado, sin caracteres invisibles. */
const plegado = (s: string): string => s.normalize('NFKC').replace(/\p{Cf}/gu, '');

function traeTelefonoOIdentificador(s: string): boolean {
  if (cuentaPartida(s)) return true;
  let seguidos = 0;
  let grupo = 0;
  for (const c of s) {
    if (c >= '0' && c <= '9') {
      seguidos++; grupo++;
      if (seguidos >= 7 || grupo >= 8) return true;
    } else {
      seguidos = 0;
      if (!' -()+'.includes(c)) grupo = 0;
    }
  }
  return false;
}

/** Lista de BLOQUEO (no decide en qué URL confiar): un texto que la trae en cualquier posición se rechaza, igual que en el armado. */
const FRAGMENTOS_DE_ENLACE = ['wa.me/', 'api.whatsapp.com', '/webhook'];

/** La forma: lo único que se le pide a un NOMBRE interno (`pago_confirmado` es una clave del código, no una frase). */
function motivoDeNombre(s: string): string {
  if (s.length > TOPE_TEXTO) return 'texto_largo';
  const t = plegado(s);
  const plano = t.toLowerCase();
  if (t.includes('REEMPLAZAR_')) return 'marcador';
  if (FRAGMENTOS_DE_ENLACE.some((f) => plano.includes(f))) return 'enlace';
  if (traeTelefonoOIdentificador(t)) return 'telefono_o_identificador';
  return '';
}

/** Un VALOR, lo que el cliente puede leer: la forma, el cobro por contenido y los jueces de pago, IA y promesa. */
function motivoDeTexto(s: string): string {
  const forma = motivoDeNombre(s);
  if (forma) return forma;
  // Los jueces leen el texto en una línea, y también sin tildes: un salto o una tilde de más no los esquivan.
  const t = plegado(s).replace(/\s+/g, ' ');
  const formas = [t, t.normalize('NFD').replace(/\p{M}/gu, '')];
  if (formas.some((f) => URL.test(f))) return 'enlace';
  if (formas.some((f) => ALIAS_LITERAL.test(f) || ALIAS_EN_MAYUSCULAS.test(f))) return 'alias_literal';
  if (formas.some((f) => afirmaSinRespaldo(normalizar(unirCitas(f))))) return 'pago_afirmado';
  if (formas.some((f) => NIEGA_IA.test(f))) return 'niega_ia';
  if (formas.some((f) => PROMESA.test(f))) return 'promesa_sin_respaldo';
  return '';
}

function motivoDeValor(v: unknown, nivel: number): string {
  if (nivel > TOPE_NIVELES) return 'demasiados_niveles';
  if (typeof v === 'string') return motivoDeTexto(v);
  if (typeof v === 'boolean') return '';
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return 'numero';
    return traeTelefonoOIdentificador(String(Math.abs(v))) ? 'telefono_o_identificador' : '';
  }
  if (typeof v !== 'object' || v === null) return 'tipo';
  const lista = Array.isArray(v);
  for (const [k, x] of Object.entries(v)) {
    const m = (lista ? '' : motivoDeNombre(k)) || motivoDeValor(x, nivel + 1);
    if (m) return m;
  }
  return '';
}

/**
 * Por qué un juego de claves no se puede guardar ni entregar, o `''` si puede. El motivo es `codigo` o `codigo:clave`
 * (la clave solo si es de la lista cerrada): nunca repite el contenido.
 */
export function motivoDeRechazo(claves: unknown): string {
  if (typeof claves !== 'object' || claves === null || Array.isArray(claves)) return 'forma';
  const pares = Object.entries(claves);
  if (pares.length === 0) return 'vacio';
  let total = 0;
  for (const [clave, valor] of pares) {
    if (!CLAVES_EN_VIVO.has(clave)) return 'clave_no_permitida';
    if (clave === 'modelo') {
      if (typeof valor !== 'string' || !MODELOS_EN_VIVO.includes(valor)) return 'modelo_no_permitido';
      continue;
    }
    // El tamaño se mide ANTES de juzgar: un texto enorme no llega a los jueces.
    const largo = JSON.stringify(valor)?.length ?? 0;
    total += largo;
    if (largo > TOPE_JSON_POR_CLAVE || total > TOPE_JSON_TOTAL) return `tope:${clave}`;
    if (CLAVES_DE_COORDENADAS.has(clave)) {
      if (valor !== '' && !esPinDeBolivia(valor)) return `coordenadas_invalidas:${clave}`;
      continue;
    }
    const motivo = motivoDeValor(valor, 0);
    if (motivo) return `${motivo}:${clave}`;
  }
  return '';
}

/**
 * El veredicto por HUELLA DEL CONTENIDO: juzgar el comercio más grande de hoy cuesta de 0,2 a 0,6 s y esto corre en cada
 * turno. La huella (no el número de versión) es la clave: un documento reescrito se vuelve a juzgar.
 */
const veredictos = new Map<string, string>();
function juzgar(claves: unknown): string {
  const huella = createHash('sha256').update(JSON.stringify(claves) ?? '').digest('base64');
  let motivo = veredictos.get(huella);
  if (motivo === undefined) {
    motivo = motivoDeRechazo(claves);
    if (veredictos.size >= 50) veredictos.clear();
    veredictos.set(huella, motivo);
  }
  return motivo;
}

const esVersion = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;

export interface DatosDelAsistente {
  version: number;
  estado: 'vigente' | 'borrador';
  claves: Record<string, unknown>;
}

/**
 * Lo que `configuracionFlujo` agrega a su respuesta. Apagado (sin `activo === true`) devuelve `{}` sin leer nada: la
 * respuesta es la de siempre. Encendido cuesta UNA lectura. Nunca lanza: ante cualquier falla devuelve `{}` y el flujo
 * responde con lo incrustado. El tenant y la ficha salen de la ruta autenticada; el teléfono solo elige entre las dos
 * versiones DE ESE tenant.
 */
export async function datosDelAsistenteParaElFlujo(
  db: Firestore, tenantId: string, ficha: Record<string, unknown>, telefono: string | null,
): Promise<{ datosDelAsistente?: DatosDelAsistente }> {
  const cfg = ficha['datosAsistente'] as Record<string, unknown> | null | undefined;
  if (cfg?.['activo'] !== true) return {};
  const borrador = telefono !== null && esVersion(cfg['borrador']) && leerTelefonosDePrueba(cfg).includes(telefono);
  const estado = borrador ? 'borrador' : 'vigente';
  const version = cfg[estado];
  if (!esVersion(version)) return {};
  let motivo: string;
  try {
    const claves: unknown = (await db.doc(`tenants/${tenantId}/versionesAsistente/${version}`).get()).get('claves');
    motivo = juzgar(claves);
    if (!motivo) return { datosDelAsistente: { version, estado, claves: claves as Record<string, unknown> } };
  } catch {
    motivo = 'lectura';
  }
  logger.warn('configuracionFlujo: version del asistente no entregada', {
    evento: 'configuracion_flujo', tenantId, version, estado, codigo: motivo,
  });
  return {};
}
