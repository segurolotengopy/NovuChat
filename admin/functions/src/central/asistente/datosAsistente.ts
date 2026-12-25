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

function traeTelefonoOIdentificador(s: string): boolean {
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

function motivoDeTexto(s: string): string {
  if (s.length > TOPE_TEXTO) return 'texto_largo';
  const plano = s.toLowerCase();
  if (s.includes('REEMPLAZAR_')) return 'marcador';
  if (FRAGMENTOS_DE_ENLACE.some((f) => plano.includes(f))) return 'enlace';
  if (traeTelefonoOIdentificador(s)) return 'telefono_o_identificador';
  if (afirmaSinRespaldo(normalizar(unirCitas(s)))) return 'pago_afirmado';
  if (NIEGA_IA.test(s)) return 'niega_ia';
  if (PROMESA.test(s)) return 'promesa_sin_respaldo';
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
    const m = (lista ? '' : motivoDeTexto(k)) || motivoDeValor(x, nivel + 1);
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
    const motivo = motivoDeValor(valor, 0);
    if (motivo) return `${motivo}:${clave}`;
    const largo = JSON.stringify(valor).length;
    total += largo;
    if (largo > TOPE_JSON_POR_CLAVE || total > TOPE_JSON_TOTAL) return `tope:${clave}`;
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
