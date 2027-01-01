/**
 * =============================================================================
 * construir-venta.mjs — el ARMADOR COMÚN de los flujos de venta digital (módulo `venta-digital`)
 * =============================================================================
 *
 * `crearArmadorDeVenta(manifiesto)` devuelve las funciones que arman, verifican y guardan las dos variantes (producción y prueba) del flujo de venta de UN negocio, a partir de su plantilla, de sus datos y de su manifiesto.
 * Lo que es igual para todo negocio vive aquí; lo que cambia entra por el MANIFIESTO (dato) o por una OPCIÓN (`null` = apagada). Ningún nombre de negocio, texto de negocio ni monto va en este archivo.
 *
 * MANIFIESTO (todas las claves son obligatorias; una que falte lanza `manifiesto incompleto`):
 *   tenant, nombreComercio, carpeta (la del flujo del negocio, con la plantilla), archivoDeDatos (ruta), flujos {produccion, prueba} (nombres de archivo), topeDeNodos,
 *   config (el config del armador genérico), formasConfig (forma de cada clave de `configBase`), credenciales (claves de nombre de credencial exigidas), camposObligatorios (claves de `configBase` que no pueden faltar),
 *   clavesExigidas ({ clave: qué es }: claves que `configBase` debe declarar), reporteSaliente (el cuerpo del reporte saliente), decisionDeAvisos (la función propia que decide el aviso),
 *   anfitrionesExtra, conMarcadorExtra, libresEnPruebaExtra (listas, pueden ir vacías), publicacion { aprobadas, umbralPositivo { clave, pendiente }, planillaId (solo con `crm` encendido; prohibido con `crm: null`) },
 *   crm { rama, vaciarEnPrueba } | null, rafaga (opciones de la pieza común) | null, enmascarado { archivo, constante, marca, nodo } | null.
 *   datosDelTenant (lista de claves de `admin/scripts/datos/<tenant>/config-base.json` que se escriben en «Config base» con el lector común B0). Debe incluir `identidad` ({ saludoConIA: false }): sin ella, o con otro valor, el armado falla en voz alta (E2, 15/12/2026: la guardia ya no es transitoria).
 *
 * OPCIONES NUEVAS (etapa E1 de la migración de una segunda venta digital, 14/12/2026): todas OPCIONALES y APAGADAS por omisión (ausente, `null` o `false`); apagadas, el armado es byte a byte el de antes.
 *   catalogoExterno { anfitriones, expresionMercado, expresionOtroMercado (opcional: el nodo «Traer catálogo del otro mercado») } | null: el nodo «Traer catálogo» (Bearer del tenant a la plataforma de la tienda): su URL solo puede ser la base (marcador o un anfitrión EXACTO de la lista) + la ruta v1 + `expresionMercado` literal; el dato `catalogoUrl`; las credenciales `catalogo` y `catalogoPrueba`.
 *   destinosDelAlias (true): «Cotejar en el servidor» y «Avisar al servidor» pueden llevar la expresión EXACTA de dos destinos fijos (`URL_COTEJAR_EXPR`, `URL_AVISAR_EXPR`).
 *   verificadorInterno (URL) | null: la URL interna del verificador del receptor (constante, no secreta): es el único valor admitido en «Verificar firma con el receptor» y no puede aparecer en ningún otro nodo.
 *   carritoEstricto (true): el dato `carritoMarcador`, la credencial del webhook del carrito igual a la de «Traer configuración» y, en `--publicable`, la ruta ya sustituida.
 *   exigirEnCodigo [{ cuando, exige: [..], texto }]: si el código de un nodo trae `cuando`, tiene que traer también todo `exige`.
 *   local { clavesLocales, formas } | null: `--local --datos <archivo>.local.json [--salida <directorio>]` (datos locales de producción, nunca versionados) y un `--publicable` que además corre las guardias de lo armado.
 *   publicacion.declarado { clave, pendiente } (en vez de `umbralPositivo`): un dato de `configBase` que no puede quedar vacío; publicacion.exigirEnlaceDelCatalogo (true); publicacion.leyendaDeclarado (texto del mensaje de éxito).
 *
 * OPCIÓN `errorWorkflow` (28/12/2026; `true`, apagada por omisión): la variante de PRODUCCIÓN lleva `settings.errorWorkflow` con el marcador `REEMPLAZAR_ID_ERROR_WORKFLOW` (la alerta de «envío incierto»), que `publicar-flujo.sh` y `preparar-import.sh` resuelven por NOMBRE o abortan. Un ajuste: 0 nodos, 0 mensajes. La de prueba nunca lo lleva.
 * OPCIÓN `controlDeRespaldo` (25/12/2026; necesita `modelo`): { reservados }. Declararla no cambia nada: el control se injerta (+7 nodos, 0 mensajes) solo si el dato del comercio `configBase.controlDeRespaldo` es "true" (`core/modelo/control-de-respaldo.mjs`).
 * OPCIÓN `modelo` (17/12/2026; Andres eligió por botón Claude Haiku 5.5 para Casa Bermejo). APAGADA por omisión (ausente o `null`): «Conversar con el modelo» sigue siendo la llamada HTTP a Gemini y el armado es byte a byte el de antes.
 *   modelo: { proveedor: 'anthropic', id: 'claude-…', credencial: '<NOMBRE de la credencial anthropicApi de n8n>', credencialPrueba?: '<NOMBRE>' }
 *   Encendida, la llamada se cambia por la cadena común del core (`core/modelo/modelo.mjs`, `injertarModeloClaude`, la misma del chat de NovuChat): +2 NODOS por variante
 *     «Preparar pedido (Conversar con el modelo)» (Code) → «Conversar con el modelo (Anthropic)» (HTTP, POST https://api.anthropic.com/v1/messages) → «Conversar con el modelo» (Code)
 *   El tope de nodos del manifiesto (`topeDeNodos`) tiene que subir 2 en el mismo cambio. 0 mensajes por conversación.
 *   LA RESPUESTA conserva la forma de Gemini: el Code final se llama igual que el nodo de antes y devuelve `{ candidates: [{ content: { parts: [{ text }] } }] }` (o `{ error }`);
 *     «Armar avisos» y «Armar mensajes» la leen con `cnPrimero('Conversar con el modelo')` y `cnJsonDeGemini(…)`, que toma `candidates[0].content.parts[0].text`. Ese código no cambia.
 *   CACHÉ DEL PROMPT: el sistema se parte en `CORTE_DEL_SISTEMA` («\n\nAHORA: »): el bloque ESTABLE (la voz y las reglas del negocio) lleva `cache_control: { type: 'ephemeral' }`; lo del turno (fecha, pedido, catálogo) va en un segundo bloque sin marca.
 *   El id del modelo va FIJO en el Code que prepara (el ítem sigue trayendo el id de Gemini de «Config base», que la lectura de imágenes y audio sigue usando: Claude no transcribe audio).
 *   La credencial va por NOMBRE con id vacío (nunca una clave); la de prueba es `credencialPrueba` si se declara, si no la misma. Reintentos y Continue on Fail: los del nodo de Gemini.
 *   GUARDIAS: con la opción, `api.anthropic.com` se admite SOLO en «Conversar con el modelo (Anthropic)» y con la URL exacta, y la cadena tiene que ser la común (`hallazgosDelModelo`) con la credencial pedida;
 *   sin la opción, ese anfitrión y toda credencial `anthropicApi` se rechazan.
 *
 * OPCIÓN `fichaDelAnuncio` (23/12/2026; módulo `campanas`). APAGADA por omisión (ausente o `null`): el armado es el de antes.
 *   fichaDelAnuncio: { credencial: 'AAB1 envío · <alias>', posicion: [x, y] }; `datosDelTenant` tiene que incluir `fichaDelAnuncio` (el interruptor, un booleano de «Config base»).
 *   Encendida, SOLO la variante de PRODUCCIÓN suma +2 NODOS («¿Pedir la ficha del anuncio?» y «Ficha del anuncio», pieza común `campanas/ficha-del-anuncio.mjs`) entre «¿Bajar medio?» (salida «no es un medio») y «Decidir turno»; la de prueba no los lleva.
 *   «Decidir turno» tiene que traer la pieza pura (`faBloque`). 0 mensajes por conversación.
 *
 * El armado conserva el orden del flujo original byte a byte: el miniCRM, el receptor, el carrito, los nodos, la cadena de envío, el reporte, los guardados, el indicador, la ráfaga y el mapa del miniCRM.
 */
import { closeSync, constants, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { soloLoAlcanzable } from '../../core/sin-agente/codigo-alcanzable.mjs';
import { sinComentarios as quitarComentarios } from '../../core/sin-agente/sin-comentarios.mjs';
import { armarVariante, leerProyecto, pegar } from '../../core/sin-agente/construir.mjs';
import { injertar } from '../../core/sin-agente/envio.mjs';
import { injertarReporteProtegido } from '../../core/sin-agente/reporte-protegido.mjs';
import { hallazgosDeLaRevision, injertarRevisionDeTexto, NODOS_DE_LA_REVISION, protegeEnFicha, sinRevisionDeTexto } from '../../core/sin-agente/revision-de-texto.mjs';
import { hallazgosCrm, injertarCrm, ramaCrm, rutasPaqueteCrmSenales, urlEncabezados, validarMapaCrm } from '../crm/construir-crm.mjs';
import { hallazgosDelGuardado, injertarGuardado, NODOS_DE_INGESTA_DEL_GUARDADO, URL_DESCARGA_GUARDADO } from '../../core/sin-agente/guardado.mjs';
import { hallazgosDelIndicador, injertarIndicador } from '../../core/indicador/indicador-escritura.mjs';
import { fuentesDeLaCadenaComun, hallazgosDelGuardadoSaliente, injertarGuardadoSaliente, NODOS_DE_INGESTA_DEL_GUARDADO_SALIENTE, URL_DESCARGA_SALIENTE } from '../../core/sin-agente/guardado-saliente.mjs';
import { hallazgosDeLaRafaga, injertarRafaga } from '../../core/rafaga/rafaga.mjs';
import { textosDeHallazgos as hallazgosDeExpresionesN8n } from '../../core/sin-agente/expresiones.mjs';
import { problemasDeReferencias } from '../../core/sin-agente/referencias.mjs';
import { aplicarDatosDelManifiesto, declararDatosEnVivo } from '../../core/datos/datos-del-tenant.mjs';
import { cargaConCarrito, hallazgosDelCarrito, injertarCarrito, marcadorDeRuta, WEBHOOK_DEL_CARRITO } from '../catalogo-web/carrito-del-catalogo.mjs';
import { hallazgosDelControl, injertarControlDeRespaldo, NODOS_DEL_CONTROL, sinControlDeRespaldo } from '../../core/modelo/control-de-respaldo.mjs';
import { NODO_REVISAR_TEXTO, NODOS_HTTP_DEL_CONTROL, hallazgosDelModelo, ID_DE_MODELO_CLAUDE, injertarModeloClaude, LLAMADA_DE_VENTA, nombreAnthropic, nombrePreparar, TIPO_CREDENCIAL_ANTHROPIC, URL_ANTHROPIC } from '../../core/modelo/modelo.mjs';
import { hallazgosDeLaFicha, injertarFichaDelAnuncio, MARCADOR_URL, NODO_FICHA, NODO_PREGUNTA, NODOS_DE_LA_FICHA, PREFIJO_CREDENCIAL, RUTA } from '../campanas/ficha-del-anuncio.mjs';

const AQUI_ARMADOR = dirname(fileURLToPath(import.meta.url));
export const ORIGEN_DEL_RECEPTOR = join(AQUI_ARMADOR, '../../core/receptor/entrada-del-receptor.plantilla.json');
/** Los 8 nodos de la rama del miniCRM (el módulo `crm` los genera). */
export const NODOS_DE_CRM = ['Prospecto para la planilla', 'Buscar teléfono en planilla', 'Leer IDs de la planilla', 'Leer encabezados de la planilla', 'Decidir fila de la planilla', '¿Acción de la planilla?', 'Agregar fila', 'Actualizar fila'];
export const CREDENCIAL_CRM = (tenant) => `Google Sheets miniCRM (crm-${tenant})`;

/** Los nodos que completa el PR-3 (conversación, cotejo del comprobante, derivación y avisos). Con ellos el flujo llega a 47. `--publicable` los exige. */
export const NODOS_DEL_PR3 = ['Decidir turno', 'Interpretar lectura', '¿Cotejar?', 'Cotejar en el servidor', '¿Conversar con el modelo?', 'Conversar con el modelo', '¿Avisar al servidor?', 'Avisar al servidor', 'Armar avisos', '¿Hay avisos?', 'Enviar aviso'];
/** Los empalmes del esqueleto que el PR-3 conectó (la guardia exige que cada arista exista): de qué nodo sale y adónde llega. */
export const EMPALMES_DEL_PR3 = [
  ['¿Bajar medio?', 'Decidir turno', 'la salida «no es un medio» (antes iba a «Armar mensajes»)'],
  ['Preparar transcripción', 'Decidir turno', 'la nota de voz es texto'],
  ['Medio no aceptado', 'Decidir turno', 'demasiado pesado o ilegible'],
  ['Preparar imagen', 'Interpretar lectura', 'la lectura del comprobante'],
  ['Interpretar lectura', '¿Cotejar?', ''],
  ['¿Cotejar?', 'Cotejar en el servidor', 'solo con un cobro real abierto'],
  ['¿Cotejar?', 'Decidir turno', 'sin cobro abierto'],
  ['Cotejar en el servidor', 'Decidir turno', ''],
  ['Decidir turno', '¿Conversar con el modelo?', ''],
  ['¿Conversar con el modelo?', 'Conversar con el modelo', 'solo la conversación libre con la puerta abierta'],
  ['¿Conversar con el modelo?', 'Armar avisos', 'sin modelo'],
  ['Conversar con el modelo', 'Armar avisos', ''],
  ['Armar avisos', '¿Avisar al servidor?', 'también la puerta en «operador» (uso extendido): avisa a recepción y «Armar mensajes» pone el botón'],
  ['¿Avisar al servidor?', 'Avisar al servidor', 'cerrar el cobro abierto antes de emitir otro QR'],
  ['¿Avisar al servidor?', '¿Hay avisos?', ''],
  ['Avisar al servidor', '¿Hay avisos?', ''],
  ['¿Hay avisos?', 'Enviar aviso', ''],
  ['¿Hay avisos?', 'Armar mensajes', 'sin aviso'],
  ['Enviar aviso', 'Armar mensajes', 'el aviso corre ANTES de armar el mensaje que dice si salió'],
];

/** Los nodos que los módulos comunes de medios leen por contrato. */
export const NODOS_CONTRATO_MEDIOS = ['Normalizar entrada', 'Config del negocio', 'Obtener URL del medio (general)', 'Preparar transcripción', 'Preparar imagen', 'Medio no aceptado'];
/** Opción `errorWorkflow`: el marcador EXACTO de `settings.errorWorkflow`, el mismo de los demás constructores. */
export const MARCADOR_ERROR_WORKFLOW = 'REEMPLAZAR_ID_ERROR_WORKFLOW';
const NODO_PRUEBA = 'Entrada de prueba';
const NODO_RECEPTOR = 'Entrega del receptor';
export const NODOS_DEL_RECEPTOR = [NODO_RECEPTOR, 'Verificar firma con el receptor', '¿Firma válida?', 'Aceptar (200)', 'Rechazar (401)', 'Descartar repetidos'];
export const ANFITRION_CONSOLA = 'us-east1-novuchat-demo.cloudfunctions.net';
const ANFITRIONES_COMUNES = ['graph.facebook.com', 'generativelanguage.googleapis.com', ANFITRION_CONSOLA];
/** Opción `destinosDelAlias`: las dos llamadas síncronas a la Function del servidor que hacen DOS nodos con destino fijo: la expresión EXACTA de cada URL (dos destinos cada una, ninguna ruta sale de datos). */
export const URL_COTEJAR_EXPR = `={{ $json.cuerpoAlias ? 'https://${ANFITRION_CONSOLA}/cotejarAliasArs' : 'https://${ANFITRION_CONSOLA}/cotejarComprobanteVenta' }}`;
/** Opción `modelo`: dónde termina el bloque ESTABLE del sistema (el prompt del turno sigue con «AHORA: <fecha>»): solo lo anterior lleva la marca de caché. */
export const CORTE_DEL_SISTEMA = '\n\nAHORA: ';
/** Opción `modelo`: los nodos que suma por variante. */
export const NODOS_QUE_SUMA_EL_MODELO = 2;
/** Opción `modelo`: lo que se le pasa a `injertarModeloClaude` y a `hallazgosDelModelo` (las mismas opciones, así la guardia exige exactamente lo que se injertó). */
export function opcionesDelModeloClaude(modelo, variante = 'produccion') {
  return { llamadas: [LLAMADA_DE_VENTA], credencial: variante === 'prueba' && modelo.credencialPrueba ? modelo.credencialPrueba : modelo.credencial, modelo: modelo.id, corte: CORTE_DEL_SISTEMA, conservarReintentos: true };
}
/**
 * Opción `modelo` sobre un flujo YA armado (lo que hace `armar`): sin la opción (`null` o ausente) devuelve el flujo SIN tocarlo; con ella cambia «Conversar con el modelo» por la cadena de Claude.
 * `variante`: 'produccion' | 'prueba' (elige la credencial). Muta y devuelve `flujo`.
 */
export function aplicarModeloDeVenta(flujo, modelo, variante = 'produccion') {
  if (!modelo) return flujo;
  return injertarModeloClaude(flujo, opcionesDelModeloClaude(modelo, variante));
}
export const URL_AVISAR_EXPR = `={{ ($('Armar avisos').first().json.servidor || {}).ruta === 'pedirAliasArs' ? 'https://${ANFITRION_CONSOLA}/pedirAliasArs' : 'https://${ANFITRION_CONSOLA}/ingesta' }}`;

// ----------------------------------------------------------------- lectura y escritura sin seguir enlaces simbólicos
const noExiste = (e) => e && (e.code === 'ENOENT' || e.code === 'ENOTDIR');
function leerSiExiste(ruta, nombre) {
  let fd;
  try {
    fd = openSync(ruta, constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch (e) {
    if (noExiste(e)) return null;
    if (e && e.code === 'ELOOP') throw new Error(`${nombre}: es un enlace simbólico y no se lee`);
    throw e;
  }
  try { return readFileSync(fd, 'utf8'); } finally { closeSync(fd); }
}
function escribirSinSeguirEnlaces(ruta, texto, nombre) {
  let fd;
  try {
    fd = openSync(ruta, constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW, 0o644);
  } catch (e) {
    if (e && e.code === 'ELOOP') throw new Error(`${nombre}: es un enlace simbólico y no se escribe`);
    throw e;
  }
  try { writeFileSync(fd, texto); } finally { closeSync(fd); }
}
/**
 * Opción `local`. Escribe un archivo LOCAL (con la ruta del receptor, una URL de capacidad) SIEMPRE nuevo: un archivo vecino creado con `O_CREAT|O_EXCL|O_NOFOLLOW` y modo 0o600 (falla si el nombre ya existe,
 * sin seguir enlaces) y luego `rename` sobre el destino, que reemplaza el archivo viejo —o un enlace— en vez de abrirlo. No hay comprobar-y-luego-abrir ni un modo heredado del archivo anterior.
 * El directorio de salida lo elige quien corre el comando; este código nunca usa el directorio temporal del sistema.
 */
function escribirLocalNuevo(ruta, texto, nombre) {
  const vecino = `${ruta}.${randomBytes(8).toString('hex')}.nuevo`;
  let fd;
  try {
    fd = openSync(vecino, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  } catch (e) {
    throw new Error(`${nombre}: no se pudo crear el archivo nuevo (${e && e.code ? e.code : 'error'})`);
  }
  try {
    try { writeFileSync(fd, texto); } finally { closeSync(fd); }
    renameSync(vecino, ruta);
  } catch (e) {
    try { unlinkSync(vecino); } catch { /* ya no está */ }
    throw new Error(`${nombre}: no se pudo escribir (${e && e.code ? e.code : 'error'})`);
  }
}

// ----------------------------------------------------------------- los datos LOCALES (opción `local`; valores reales de un ensayo o de una publicación; nunca versionados)
/** Sufijo obligatorio del archivo de datos local y de los JSON que arma: el `.gitignore` del repo ignora `*.local.json`. */
export const SUFIJO_LOCAL = '.local.json';
/** El nombre del JSON local de un flujo: `x.json` → `x.local.json`, `x.prueba.json` → `x.prueba.local.json`. */
export const nombreLocal = (archivo) => archivo.replace(/\.json$/, SUFIJO_LOCAL);
const FORMA_NOMBRE_CREDENCIAL = /^[^\u0000-\u001f"'\\{}]{3,100}$/u;
const PARECE_SECRETO = /^(Bearer\s|eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}|EAA[A-Za-z0-9]{10,}|AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9]{10,}|ghp_|xox[a-z]-)|^[A-Za-z0-9_+/=-]{32,}$/;
// El id de una hoja de Google es largo y alfanumérico: en la clave de la planilla solo se exime la rama genérica por largo; los prefijos de claves conocidas (Google, Meta, GitHub, JWT…) se siguen rechazando.
const PREFIJO_DE_SECRETO = /^(Bearer\s|eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}|EAA[A-Za-z0-9]{10,}|AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9]{10,}|ghp_|xox[a-z]-)/;
const CLAVE_DE_SECRETO = /token|secret|secreto|clave|password|contrase|apikey|api_key|bearer/i;
/** El enlace de Google Maps (misma regla que `utEnlaceDeMapaValido` (core/texto/utilidades-de-texto.js)): https a un anfitrión de Maps, ≤200, sin espacios, sin segmentos `.`/`..` ni codificados (`%2e`, `%2f`, `%5c`) y sin el recurso `/url`. Lo usan las `formas` de la opción `local`. */
const MAPA_GOOGLE = /^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|www\.google\.com\/maps|google\.com\/maps|maps\.google\.com)([/?][A-Za-z0-9._~:/?#@!$&()*+,;=%-]*)?$/;
export function mapaGoogleValido(v) {
  if (typeof v !== 'string' || v.length === 0 || v.length > 200 || !MAPA_GOOGLE.test(v) || /%2e|%2f|%5c/i.test(v)) return false;
  const ruta = v.replace(/^https:\/\/[^/?#]+/, '').split(/[?#]/)[0];
  if (ruta.split('/').some((x) => x === '.' || x === '..' || /^(?:local_)?url$/i.test(x)) || ruta.includes('//')) return false;
  if (/^https:\/\/(?:maps\.google\.com|(?:www\.)?google\.com)(?:[/?#]|$)/.test(v) && !(ruta === '' || ruta === '/' || /^\/maps(?:\/|$)/i.test(ruta))) return false;
  return true;
}

// ----------------------------------------------------------------- los datos
const MARCADOR = /^REEMPLAZAR_[A-Z0-9_]+$/;
const CARACTERES_PELIGROSOS = /["'\\{}\r\n]/;

function dato(datos, ruta, donde) {
  let x = datos;
  for (const p of ruta.split('.')) x = x && typeof x === 'object' ? x[p] : undefined;
  if (typeof x !== 'string' || x === '') throw new Error(`${donde}: falta el dato «${ruta}» en el archivo de datos`);
  if (CARACTERES_PELIGROSOS.test(x) && !ruta.startsWith('credenciales.') && !/^nombreFlujo/.test(ruta)) throw new Error(`${donde}: el dato «${ruta}» trae una comilla, una barra invertida, una llave o un salto de línea`);
  return x;
}
export function reemplazarTextos(valor, datos, donde) {
  if (typeof valor === 'string') return valor.replace(/@@dato:([A-Za-z0-9_.]+)@@/g, (_, ruta) => dato(datos, ruta, donde));
  if (Array.isArray(valor)) return valor.map((v) => reemplazarTextos(v, datos, donde));
  if (valor && typeof valor === 'object') return Object.fromEntries(Object.entries(valor).map(([c, v]) => [c, reemplazarTextos(v, datos, donde)]));
  return valor;
}
const asignaciones = (configBase) => Object.entries(configBase).map(([nombre, valor]) => ({ id: `cb_${nombre}`, name: nombre, type: typeof valor, value: valor }));

// Un marcador es CUALQUIER `REEMPLAZAR_` (sin distinguir mayúsculas, tras normalizar a NFKC). Se quitan antes de mirar SOLO las formas que son texto de comentario de los módulos copiados
// (`REEMPLAZAR_*`, `REEMPLAZAR_…`, `REEMPLAZAR_...`, `REEMPLAZAR_` entre comillas invertidas) y los literales de expresión regular `/^REEMPLAZAR_/` y `/reemplazar_/i` con los que el código descarta marcadores.
const sinComentarios = (t) => String(t).normalize('NFKC').replace(/\/\^?REEMPLAZAR_\/i?/gi, '').replace(/REEMPLAZAR_(?:\*|…|\.\.\.)/gi, '').replace(/`REEMPLAZAR_`/gi, '');
const marcasEn = (v) => (sinComentarios(JSON.stringify(v) || '').match(/reemplazar_[a-z0-9_-]*/gi) || []);
const sinMarcas = (v, esCodigo) => {
  if (typeof v === 'string') return esCodigo ? !v.startsWith('@@') : !v.includes('@@');
  if (Array.isArray(v)) return v.every((x) => sinMarcas(x, false));
  if (v && typeof v === 'object') return Object.entries(v).every(([c, x]) => sinMarcas(x, c === 'jsCode'));
  return true;
};
// ----------------------------------------------------------------- el manifiesto
const CLAVES_OBLIGATORIAS = ['tenant', 'nombreComercio', 'carpeta', 'archivoDeDatos', 'flujos', 'topeDeNodos', 'config', 'formasConfig', 'credenciales', 'camposObligatorios', 'clavesExigidas', 'reporteSaliente', 'decisionDeAvisos', 'anfitrionesExtra', 'conMarcadorExtra', 'libresEnPruebaExtra', 'publicacion'];
// Las opciones de comportamiento se DECLARAN siempre: `null` es «apagada»; omitirla es un manifiesto incompleto (una opción apagada por olvido no se nota).
const OPCIONES = ['crm', 'rafaga', 'enmascarado'];
const esTexto = (v) => typeof v === 'string' && v.trim() !== '';
const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function validarManifiesto(m) {
  if (!esObjeto(m)) throw new Error('manifiesto incompleto: tiene que ser un objeto');
  const falta = [...CLAVES_OBLIGATORIAS, ...OPCIONES].filter((c) => m[c] === undefined);
  if (falta.length) throw new Error(`manifiesto incompleto: falta ${falta.map((c) => `«${c}»`).join(', ')}`);
  for (const c of ['tenant', 'nombreComercio', 'carpeta', 'archivoDeDatos', 'reporteSaliente', 'decisionDeAvisos']) if (!esTexto(m[c])) throw new Error(`manifiesto incompleto: «${c}» tiene que ser un texto`);
  if (!esObjeto(m.flujos) || !esTexto(m.flujos.produccion) || !esTexto(m.flujos.prueba)) throw new Error('manifiesto incompleto: «flujos» necesita «produccion» y «prueba»');
  if (!Number.isInteger(m.topeDeNodos) || m.topeDeNodos < 1) throw new Error('manifiesto incompleto: «topeDeNodos» tiene que ser un entero positivo');
  for (const c of ['config', 'formasConfig', 'clavesExigidas', 'publicacion']) if (!esObjeto(m[c])) throw new Error(`manifiesto incompleto: «${c}» tiene que ser un objeto`);
  for (const c of ['credenciales', 'camposObligatorios', 'anfitrionesExtra', 'conMarcadorExtra', 'libresEnPruebaExtra']) if (!Array.isArray(m[c])) throw new Error(`manifiesto incompleto: «${c}» tiene que ser una lista`);
  const p = m.publicacion;
  // El dato que el comercio tiene que declarar: `umbralPositivo` (un número mayor que cero) o, opción `declarado`, un texto que no puede quedar vacío; uno solo de los dos.
  const exigido = p.umbralPositivo !== undefined ? p.umbralPositivo : p.declarado;
  if (!Array.isArray(p.aprobadas) || !p.aprobadas.length || !esObjeto(exigido) || !esTexto(exigido.clave) || !esTexto(exigido.pendiente) || (p.umbralPositivo !== undefined && p.declarado !== undefined)) throw new Error('manifiesto incompleto: «publicacion» necesita «aprobadas» y «umbralPositivo» {clave, pendiente} (o «declarado» {clave, pendiente}, no los dos)');
  if (p.exigirEnlaceDelCatalogo !== undefined && typeof p.exigirEnlaceDelCatalogo !== 'boolean') throw new Error('manifiesto incompleto: «publicacion.exigirEnlaceDelCatalogo» tiene que ser verdadero o falso');
  if (p.leyendaDeclarado !== undefined && !esTexto(p.leyendaDeclarado)) throw new Error('manifiesto incompleto: «publicacion.leyendaDeclarado» tiene que ser un texto');
  // H4 (Etapa 3a): la planilla del miniCRM es obligatoria solo con el miniCRM encendido, y está prohibida con `crm: null` (una planilla sin miniCRM no se usaría y daría una guardia falsa).
  if (m.crm !== null && !esTexto(p.planillaId)) throw new Error('manifiesto incompleto: «publicacion» necesita «planillaId» con el miniCRM encendido');
  if (m.crm === null && p.planillaId !== undefined) throw new Error('manifiesto incompleto: «publicacion.planillaId» está prohibido con «crm: null» (no hay miniCRM)');
  if (m.crm !== null && (!esObjeto(m.crm) || !esObjeto(m.crm.rama) || !Array.isArray(m.crm.vaciarEnPrueba))) throw new Error('manifiesto incompleto: «crm» tiene que ser null o { rama, vaciarEnPrueba }');
  if (m.rafaga !== null && !esObjeto(m.rafaga)) throw new Error('manifiesto incompleto: «rafaga» tiene que ser null o las opciones de la pieza común');
  // Las opciones de la etapa E1: ausentes, `null` o `false` = apagadas.
  const ce = m.catalogoExterno;
  if (ce != null && (!esObjeto(ce) || !Array.isArray(ce.anfitriones) || !ce.anfitriones.length || !ce.anfitriones.every((h) => /^[a-z0-9.-]+$/.test(h)) || !esTexto(ce.expresionMercado))) throw new Error('manifiesto incompleto: «catalogoExterno» tiene que ser null o { anfitriones (lista de dominios exactos), expresionMercado }');
  for (const c of ['destinosDelAlias', 'carritoEstricto', 'errorWorkflow']) if (m[c] != null && typeof m[c] !== 'boolean') throw new Error(`manifiesto incompleto: «${c}» tiene que ser verdadero, falso o null`);
  if (m.verificadorInterno != null && (!esTexto(m.verificadorInterno) || !/^http:\/\/[a-z0-9.-]+(:\d+)?\/\S*$/.test(m.verificadorInterno))) throw new Error('manifiesto incompleto: «verificadorInterno» tiene que ser null o la URL interna (http) del verificador');
  if (m.exigirEnCodigo != null && (!Array.isArray(m.exigirEnCodigo) || !m.exigirEnCodigo.every((e) => esObjeto(e) && esTexto(e.cuando) && Array.isArray(e.exige) && e.exige.length && e.exige.every(esTexto) && esTexto(e.texto)))) throw new Error('manifiesto incompleto: «exigirEnCodigo» tiene que ser null o una lista de { cuando, exige: [..], texto }');
  if (m.local != null) {
    if (!esObjeto(m.local) || !Array.isArray(m.local.clavesLocales) || !m.local.clavesLocales.every(esTexto) || !esObjeto(m.local.formas) || !Object.values(m.local.formas).every((f) => typeof f === 'function')) throw new Error('manifiesto incompleto: «local» tiene que ser null o { clavesLocales (lista), formas (funciones por clave) }');
  }
  if (m.modelo != null) {
    const o = m.modelo;
    // Un NOMBRE de credencial de n8n, nunca la clave: se rechaza lo que parece un secreto (y toda forma `sk-…`, la de las claves de Anthropic) y un marcador.
    const nombre = (v) => esTexto(v) && FORMA_NOMBRE_CREDENCIAL.test(v) && !PARECE_SECRETO.test(v) && !/^sk-/i.test(v) && !MARCADOR.test(v);
    const extra = esObjeto(o) ? Object.keys(o).filter((k) => !['proveedor', 'id', 'credencial', 'credencialPrueba'].includes(k)) : [];
    if (!esObjeto(o) || o.proveedor !== 'anthropic' || !ID_DE_MODELO_CLAUDE.test(String(o.id || '')) || !nombre(o.credencial) || (o.credencialPrueba !== undefined && !nombre(o.credencialPrueba)) || extra.length) {
      throw new Error("manifiesto incompleto: «modelo» tiene que ser null o { proveedor: 'anthropic', id: 'claude-…', credencial: <NOMBRE de la credencial anthropicApi de n8n>, credencialPrueba?: <NOMBRE> } (nunca una clave)");
    }
  }
  if (m.fichaDelAnuncio != null) {
    const f = m.fichaDelAnuncio;
    if (!esObjeto(f) || Object.keys(f).some((k) => !['credencial', 'posicion'].includes(k)) || !esTexto(f.credencial) || !f.credencial.startsWith(PREFIJO_CREDENCIAL) || f.credencial.slice(PREFIJO_CREDENCIAL.length).trim() === '' || !Array.isArray(f.posicion) || f.posicion.length !== 2 || !f.posicion.every(Number.isFinite)) {
      throw new Error(`manifiesto incompleto: «fichaDelAnuncio» tiene que ser null o { credencial: '${PREFIJO_CREDENCIAL}<alias>', posicion: [x, y] }`);
    }
    if (!Array.isArray(m.datosDelTenant) || !m.datosDelTenant.includes('fichaDelAnuncio')) throw new Error('manifiesto incompleto: con «fichaDelAnuncio», `datosDelTenant` tiene que incluir «fichaDelAnuncio»');
  }
  if (m.enmascarado !== null && (!esObjeto(m.enmascarado) || !['archivo', 'constante', 'marca', 'nodo'].every((c) => esTexto(m.enmascarado[c])))) throw new Error('manifiesto incompleto: «enmascarado» tiene que ser null o { archivo, constante, marca, nodo }');
}

/** La guardia de `identidad` (D2): el manifiesto declara el dato y «Config base» lo trae con `saludoConIA: false`. Exportada para su prueba. */
export function verificarIdentidad(datosDelTenant, flujo, donde = 'el armado') {
  if (!Array.isArray(datosDelTenant) || !datosDelTenant.includes('identidad')) throw new Error(`${donde}: falta el dato obligatorio «identidad» en \`datosDelTenant\` (identidad: { saludoConIA: false })`);
  const nodo = ((flujo && flujo.nodes) || []).find((n) => n.name === 'Config base');
  const a = nodo && nodo.parameters && nodo.parameters.assignments && (nodo.parameters.assignments.assignments || []).find((x) => x.name === 'identidad');
  let valor = null;
  try { valor = JSON.parse(a ? a.value : 'null'); } catch { valor = null; }
  if (!valor || typeof valor !== 'object' || valor.saludoConIA !== false) throw new Error(`${donde}: «identidad.saludoConIA» tiene que ser false: el saludo de venta-digital no dice «con IA» y la variante con \`true\` no está implementada`);
}

const escaparRegex = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ----------------------------------------------------------------- la fábrica
/** Devuelve el armador de UN negocio. Lanza `manifiesto incompleto` si falta algo. */
export function crearArmadorDeVenta(manifiesto) {
  validarManifiesto(manifiesto);
  const { tenant: TENANT, nombreComercio, carpeta: CARPETA, archivoDeDatos: ARCHIVO_DE_DATOS, topeDeNodos: TOPE_DE_NODOS, formasConfig: FORMAS_CONFIG, crm: CRM, rafaga: RAFAGA, enmascarado: ENMASCARADO, publicacion: PUBLICACION } = manifiesto;
  // Las opciones de E1: apagadas si faltan, son `null` o `false`.
  const CATALOGO = manifiesto.catalogoExterno || null;
  const ALIAS = manifiesto.destinosDelAlias === true;
  const VERIFICADOR = manifiesto.verificadorInterno || null;
  const CARRITO_ESTRICTO = manifiesto.carritoEstricto === true;
  const EXIGIR_EN_CODIGO = manifiesto.exigirEnCodigo || [];
  const LOCAL = manifiesto.local || null;
  const MODELO = manifiesto.modelo || null;
  const CONTROL = MODELO && manifiesto.controlDeRespaldo ? manifiesto.controlDeRespaldo : null;
  const opcionesDelControl = (variante) => ({ ...CONTROL, modelo: MODELO.id, credencial: opcionesDelModeloClaude(MODELO, variante).credencial });
  const FICHA = manifiesto.fichaDelAnuncio || null;
  const ALERTA = manifiesto.errorWorkflow === true;
  const NODO_ANTHROPIC = nombreAnthropic(LLAMADA_DE_VENTA.nodo);
  const EXIGIDO = PUBLICACION.umbralPositivo || PUBLICACION.declarado;
  const FLUJO_PRODUCCION = manifiesto.flujos.produccion;
  const FLUJO_PRUEBA = manifiesto.flujos.prueba;
  const NOMBRE_DE_DATOS = basename(ARCHIVO_DE_DATOS);
  const ANFITRIONES = [...ANFITRIONES_COMUNES, ...manifiesto.anfitrionesExtra];
  // El config del armador genérico. Vive en el manifiesto y no en un JSON: el saneo del repo público trata todo JSON bajo `Flujos/` como un export de n8n. Con el miniCRM encendido se le suman los paquetes de su adaptador de señales.
  const CONFIG = CRM
    ? { ...manifiesto.config, paquetes: { ...manifiesto.config.paquetes, ...Object.fromEntries(Object.entries(rutasPaqueteCrmSenales()).map(([k, rutas]) => [k, rutas.map((r) => relative(CARPETA, r))])) } }
    : manifiesto.config;

  /** Lee y valida el archivo de datos. Cada error nombra el campo. */
  function cargarDatos(ruta = ARCHIVO_DE_DATOS) {
    const texto = leerSiExiste(ruta, NOMBRE_DE_DATOS);
    if (texto === null) throw new Error(`no existe el archivo de datos ${ruta}`);
    let d;
    try { d = JSON.parse(texto); } catch (e) { throw new Error(`${NOMBRE_DE_DATOS}: no es un JSON válido`); }
    if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error(`${NOMBRE_DE_DATOS}: tiene que ser un objeto`);
    const errores = [];
    const cadena = (ruta2, v) => { if (typeof v !== 'string' || v.trim() === '') errores.push(`${ruta2}: falta`); };
    cadena('nombreFlujo', d.nombreFlujo);
    cadena('nombreFlujoPrueba', d.nombreFlujoPrueba);
    // Repo público: las credenciales van por NOMBRE y como marcador (el publicador las empareja con las de la instancia).
    for (const c of manifiesto.credenciales) {
      const v = (d.credenciales || {})[c];
      cadena(`credenciales.${c}`, v);
      if (typeof v === 'string' && v.trim() !== '' && !MARCADOR.test(v)) errores.push(`credenciales.${c}: tiene que ser un marcador REEMPLAZAR_*`);
    }
    for (const c of ['ruta', 'urlVerificador', 'wabaIdEsperado']) {
      const v = (d.receptor || {})[c];
      cadena(`receptor.${c}`, v);
      if (typeof v === 'string' && !MARCADOR.test(v) && !(c === 'wabaIdEsperado' && /^\d{6,25}$/.test(v))) errores.push(`receptor.${c}: tiene que ser un marcador REEMPLAZAR_*`);
    }
    if (typeof d.pruebaRuta !== 'string' || !MARCADOR.test(d.pruebaRuta)) errores.push('pruebaRuta: tiene que ser un marcador REEMPLAZAR_*');
    // La ruta del webhook del carrito es una URL de capacidad: en los datos versionados va SOLO su marcador (lo reemplaza `preparar-import.sh`); declararlo aquí lo hace exigible a `--publicable`.
    if (CARRITO_ESTRICTO && d.carritoMarcador !== marcadorDeRuta(TENANT)) errores.push(`carritoMarcador: tiene que ser exactamente ${marcadorDeRuta(TENANT)}`);
    if (CATALOGO && d.catalogoUrl !== 'REEMPLAZAR_URL_CATALOGO') errores.push('catalogoUrl: tiene que ser exactamente REEMPLAZAR_URL_CATALOGO (la dirección base de la tienda la pone quien publica y la guardia la valida contra la lista cerrada de anfitriones de la tienda)');
    const cb = d.configBase && typeof d.configBase === 'object' && !Array.isArray(d.configBase) ? d.configBase : null;
    if (!cb) errores.push('configBase: falta');
    else {
      for (const [c, v] of Object.entries(cb)) {
        if (!['string', 'number', 'boolean'].includes(typeof v)) errores.push(`configBase.${c}: solo texto, número o booleano`);
        if (FORMAS_CONFIG[c] && !FORMAS_CONFIG[c].test(String(v))) errores.push(`configBase.${c}: forma no válida`);
      }
      for (const c of manifiesto.camposObligatorios) if (cb[c] === undefined || cb[c] === '') errores.push(`configBase.${c}: falta`);
      // Etapa 7b: el modelo lo lee «Decidir turno» de `base.modelo` (ya no hay constante propia): sin él, o con un identificador inválido, el armado falla.
      if (typeof cb.modelo !== 'string' || !/^[a-z0-9][a-z0-9._-]{1,63}$/.test(cb.modelo)) errores.push('configBase.modelo: falta o no es un identificador de modelo válido (lo lee «Decidir turno»)');
      // Estas claves NO se inventan: las declara el comercio.
      for (const [c, que] of Object.entries(manifiesto.clavesExigidas)) if (cb[c] === undefined) errores.push(`configBase.${c}: falta la clave (${que})`);
    }
    // El mapa de columnas del miniCRM: lo valida el MISMO validador que corre en n8n.
    if (CRM) {
      if (d.crm === undefined) errores.push('crm: falta (el mapa de columnas de la planilla)');
      else for (const m of validarMapaCrm(d.crm)) errores.push(`crm: ${m}`);
    }
    if (errores.length) throw new Error(`${NOMBRE_DE_DATOS}: datos no válidos: ${errores.join('; ')}`);
    return d;
  }

  // ----------------------------------------------------------------- los datos LOCALES (opción `local`)
  const exigirLocal = () => { if (!LOCAL) throw new Error('la opción «local» está apagada en este manifiesto'); };
  /**
   * Lee el archivo de datos LOCAL y lo FUSIONA sobre los versionados (una clave local gana). Sirve para armar los JSON locales del ensayo o de la publicación.
   * Rechaza (los mensajes nombran claves CONOCIDAS, nunca valores ni nombres de clave que no están en los datos versionados): un archivo que no termina en `.local.json`
   * (el .gitignore no lo cubriría), claves que no existen en los datos versionados (en cualquier nivel), un texto libre que no está en la lista blanca (`local.formas`),
   * cualquier clave que parezca de un secreto, cualquier valor que parezca un token (Bearer, EAA…, AIza…, JWT, cadena larga), un nombre de credencial con forma de token
   * y cualquier valor de forma no válida (el host del catálogo y la URL del verificador, con las formas que declara el manifiesto). Un marcador que quede sin sustituir se acepta.
   */
  function cargarDatosLocal(ruta, versionados = ARCHIVO_DE_DATOS) {
    exigirLocal();
    const FORMAS_LOCALES = LOCAL.formas;
    const CLAVES_LOCALES = new Set(LOCAL.clavesLocales);
    const claveDePlanilla = `configBase.${PUBLICACION.planillaId}`;
    const esMarcador = (v) => typeof v === 'string' && MARCADOR.test(v);
    if (typeof ruta !== 'string' || !ruta.endsWith(SUFIJO_LOCAL)) throw new Error(`el archivo de datos local tiene que terminar en ${SUFIJO_LOCAL} (así lo ignora git)`);
    const texto = leerSiExiste(ruta, 'el archivo de datos local');
    if (texto === null) throw new Error('no existe el archivo de datos local');
    let l;
    try { l = JSON.parse(texto); } catch { throw new Error('el archivo de datos local: no es un JSON válido'); }
    if (!esObjeto(l)) throw new Error('el archivo de datos local: tiene que ser un objeto');
    const base = cargarDatos(versionados);
    // Los únicos nombres que un mensaje puede repetir: los de los datos VERSIONADOS. Cualquier otro se informa como «clave no reconocida» (el archivo local puede traer cualquier cosa, también un secreto como nombre).
    const conocidos = new Set([...CLAVES_LOCALES, ...Object.keys(base.credenciales), ...Object.keys(base.receptor), ...Object.keys(base.configBase)]);
    const nombre = (camino) => camino.split('.').map((x) => (conocidos.has(x) ? x : '«clave no reconocida»')).join('.');
    const errores = [];
    const nivel = new Map([['', new Set(CLAVES_LOCALES)], ['credenciales', new Set(Object.keys(base.credenciales))], ['receptor', new Set(Object.keys(base.receptor))], ['configBase', new Set(Object.keys(base.configBase))]]);
    // El id de la hoja del miniCRM (de 25 a 100 caracteres de id, 44 en Google) tiene la forma de un token por su largo, pero es un identificador y no un secreto: su forma exacta la valida FORMAS_CONFIG (como la ruta del receptor).
    const recorrer = (v, camino) => {
      if (esObjeto(v)) {
        for (const [c, x] of Object.entries(v)) {
          const cam = camino ? `${camino}.${c}` : c;
          if (CLAVE_DE_SECRETO.test(c)) errores.push(`${nombre(cam)}: nombre de clave de un secreto (los secretos no van en este archivo)`);
          else if (nivel.has(camino) && !nivel.get(camino).has(c)) errores.push(`${nombre(cam)}: no existe en los datos versionados`);
          recorrer(x, cam);
        }
      } else if (Array.isArray(v)) errores.push(`${nombre(camino)}: no se admiten listas`);
      else if (typeof v === 'string' && !MARCADOR.test(v) && (camino === claveDePlanilla ? PREFIJO_DE_SECRETO.test(v) : PARECE_SECRETO.test(v) && !/^(receptor\.ruta|pruebaRuta)$/.test(camino))) errores.push(`${nombre(camino)}: el valor parece un token o una clave`);
    };
    recorrer(l, '');
    // Un texto libre local solo es válido si está en la lista blanca (o tiene una forma cerrada en FORMAS_CONFIG); el resto del `configBase` versionado no se cambia desde un archivo local.
    if (esObjeto(l.configBase)) {
      for (const c of Object.keys(l.configBase)) {
        if (!nivel.get('configBase').has(c) || CLAVE_DE_SECRETO.test(c)) continue; // ya informado arriba
        if (!FORMAS_CONFIG[c] && !FORMAS_LOCALES[`configBase.${c}`]) errores.push(`configBase.${nombre(c)}: ese dato no se cambia desde un archivo local`);
      }
    }
    const datos = { ...base, ...l, credenciales: { ...base.credenciales, ...(esObjeto(l.credenciales) ? l.credenciales : {}) }, receptor: { ...base.receptor, ...(esObjeto(l.receptor) ? l.receptor : {}) }, configBase: { ...base.configBase, ...(esObjeto(l.configBase) ? l.configBase : {}) } };
    for (const c of Object.keys(base.credenciales)) {
      const v = datos.credenciales[c];
      if (typeof v !== 'string' || (!esMarcador(v) && !FORMA_NOMBRE_CREDENCIAL.test(v))) errores.push(`credenciales.${c}: forma de nombre no válida`);
    }
    for (const [clave, forma] of Object.entries(FORMAS_LOCALES)) {
      const v = clave.split('.').reduce((x, p) => (esObjeto(x) ? x[p] : undefined), datos);
      if (v === undefined) continue;
      if (typeof v !== 'string' || (!esMarcador(v) && !forma(v))) errores.push(`${clave}: forma no válida`);
    }
    for (const [c, v] of Object.entries(datos.configBase)) {
      if (!['string', 'number', 'boolean'].includes(typeof v)) errores.push(`configBase.${nombre(c)}: solo texto, número o booleano`);
      if (FORMAS_CONFIG[c] && !FORMAS_CONFIG[c].test(String(v))) errores.push(`configBase.${c}: forma no válida`);
    }
    if (errores.length) throw new Error(`datos locales no válidos: ${errores.join('; ')}`);
    return datos;
  }
  /** Los marcadores que siguen sin sustituir en lo ARMADO (los dos flujos), por su nombre fijo `REEMPLAZAR_*`; solo los que existen en los datos versionados. */
  function marcadoresDeLoArmado(flujos, versionados = ARCHIVO_DE_DATOS) {
    const conocidos = new Set(marcasEn(cargarDatos(versionados)).map((x) => x.toUpperCase()));
    const hallados = new Set(flujos.flatMap((f) => marcasEn(f).map((x) => x.toUpperCase())));
    return [...hallados].filter((m) => conocidos.has(m)).sort();
  }

  // ----------------------------------------------------------------- la entrada verificada del receptor: INCLUIDA desde su origen
  /** Los 6 nodos y sus conexiones, tal como están en `core/receptor/entrada-del-receptor.plantilla.json` (sin sustituir los datos). Solo lectura. */
  function leerReceptorDeOrigen(ruta = ORIGEN_DEL_RECEPTOR) {
    const texto = leerSiExiste(ruta, 'el origen del receptor');
    if (texto === null) throw new Error('no existe el origen de la entrada del receptor (core/receptor/entrada-del-receptor.plantilla.json)');
    let o;
    try { o = JSON.parse(texto); } catch { throw new Error('el origen de la entrada del receptor no es un JSON válido'); }
    const nodes = NODOS_DEL_RECEPTOR.map((nombre) => {
      const n = (o.nodes || []).find((x) => x.name === nombre);
      if (!n) throw new Error(`el origen de la entrada del receptor no trae el nodo «${nombre}»`);
      return JSON.parse(JSON.stringify(n));
    });
    const conexiones = {};
    for (const nombre of NODOS_DEL_RECEPTOR) {
      if (nombre === 'Descartar repetidos') continue; // su destino lo fija este flujo: «Config base»
      if (o.connections && o.connections[nombre]) conexiones[nombre] = JSON.parse(JSON.stringify(o.connections[nombre]));
    }
    return { nodes, conexiones };
  }

  /** Los nodos del receptor de un flujo armado, comparados con su origen (con los datos ya sustituidos). Devuelve los hallazgos. */
  function hallazgosDelReceptor(flujo, datos, origen = leerReceptorDeOrigen()) {
    const h = [];
    const nodos = Array.isArray(flujo && flujo.nodes) ? flujo.nodes : [];
    for (const esperado of origen.nodes) {
      const nombre = esperado.name;
      const real = nodos.find((n) => n.name === nombre);
      if (!real) { h.push(`falta el nodo «${nombre}» de la entrada verificada del receptor`); continue; }
      const igual = JSON.stringify(reemplazarTextos(esperado, datos, nombre));
      if (JSON.stringify(real) !== igual) h.push(`el nodo «${nombre}» difiere de su origen (core/receptor/entrada-del-receptor.plantilla.json): la entrada verificada del receptor se incluye, no se edita`);
    }
    // Las CONEXIONES de los nodos del receptor (menos «Descartar repetidos», cuyo destino fija este flujo) también son las de su origen: un atajo no pasa.
    const conex = (flujo && flujo.connections) || {};
    for (const [nombre, esperadas] of Object.entries(origen.conexiones)) {
      if (JSON.stringify(conex[nombre]) !== JSON.stringify(esperadas)) h.push(`las conexiones de «${nombre}» difieren de su origen (core/receptor/entrada-del-receptor.plantilla.json): la entrada verificada del receptor se incluye, no se edita`);
    }
    return h;
  }

  // ----------------------------------------------------------------- las guardias de lo armado
  function anfitrionPermitido(url, nombreDelNodo = '') {
    // Opción `fichaDelAnuncio`: el nodo de la ficha llama SOLO al relé, con el marcador y la ruta de anuncios (la forma completa la exige `hallazgosDeLaFicha`).
    if (FICHA && nombreDelNodo === NODO_FICHA) return url.startsWith(`=${MARCADOR_URL}${RUTA}`);
    if (MARCADOR.test(url)) return true;
    // La única excepción: «Descargar medio» baja el medio de la URL que le devuelve Meta (la anterior, «¿Tamaño aceptable?», exige https://lookaside.fbsbx.com/ y un tamaño).
    if (nombreDelNodo === 'Descargar medio' && url === '={{ $json.url }}') return true;
    // La descarga del GUARDADO: la URL del CDN de Meta solo si el tamaño que informó Meta cabe (la expresión exacta del módulo común).
    if (nombreDelNodo === 'Descargar medio (guardado)' && url === URL_DESCARGA_GUARDADO) return true;
    // El guardado de la imagen SALIENTE: la URL del CDN de Meta (expresión exacta del módulo común) y, solo en la vía por enlace, el MISMO enlace que se envió al cliente (sin credencial).
    if (nombreDelNodo === 'Descargar imagen de Meta (guardado saliente)' && url === URL_DESCARGA_SALIENTE) return true;
    if (nombreDelNodo === 'Descargar enlace (guardado saliente)' && url === '={{ $json.enlace }}') return true;
    // La consulta de SOLO la fila de encabezados del miniCRM (Google Sheets API, `values.get`): la URL exacta del módulo común, con un rango A<fila>:<letra><fila>.
    if (nombreDelNodo === 'Leer encabezados de la planilla') {
      const [antes, despues] = urlEncabezados('@@').split('@@');
      if (url.startsWith(antes) && url.endsWith(despues) && /^[A-Z]+\d+:[A-Z]+\d+$/.test(url.slice(antes.length, url.length - despues.length))) return true;
    }
    // Opción `catalogoExterno`: el catálogo de la plataforma de la tienda: UNA dirección fija (la base que pone quien publica) y la ruta del contrato v1, con el mercado calculado por UNA expresión fija; nada más.
    // El nodo «Traer catálogo del otro mercado» (opción `expresionOtroMercado`, orden de Andres del 19/12/2026) es el mismo contrato con la expresión del mercado invertido.
    if (CATALOGO && (nombreDelNodo === 'Traer catálogo' || (nombreDelNodo === 'Traer catálogo del otro mercado' && esTexto(CATALOGO.expresionOtroMercado)))) {
      const m = /^=(?:(REEMPLAZAR_URL_CATALOGO)|https:\/\/([a-z0-9.-]+))\/api\/novuchat\/v1\/catalogo\?mercado=(.*)$/is.exec(url);
      return m !== null && m[3] === (nombreDelNodo === 'Traer catálogo' ? CATALOGO.expresionMercado : CATALOGO.expresionOtroMercado) && (m[1] !== undefined || CATALOGO.anfitriones.includes(String(m[2]).toLowerCase()));
    }
    // Opción `verificadorInterno`: SOLO en su nodo y SOLO la constante exacta (el marcador ya pasó arriba).
    if (VERIFICADOR && nombreDelNodo === 'Verificar firma con el receptor') return url === VERIFICADOR;
    // Opción `modelo`: Anthropic SOLO en su nodo y SOLO con la URL exacta. Sin la opción, el anfitrión no está en la lista y se rechaza abajo.
    if (MODELO && (nombreDelNodo === NODO_ANTHROPIC || nombreDelNodo === NODO_REVISAR_TEXTO || (CONTROL && NODOS_HTTP_DEL_CONTROL.includes(nombreDelNodo)))) return url === URL_ANTHROPIC;
    // Opción `destinosDelAlias`: la expresión exacta de las dos llamadas con destino fijo.
    if (ALIAS && nombreDelNodo === 'Cotejar en el servidor' && url === URL_COTEJAR_EXPR) return true;
    if (ALIAS && nombreDelNodo === 'Avisar al servidor' && url === URL_AVISAR_EXPR) return true;
    const m = /^=?https:\/\/([^/?#\s]*)/i.exec(url);
    if (!m || !/^[a-z0-9.-]+$/i.test(m[1])) return false;
    return ANFITRIONES.includes(m[1].toLowerCase());
  }

  /** Lo que un JSON de este flujo no puede tener. `variante`: 'produccion' | 'prueba'. Devuelve la lista de hallazgos (vacía si está limpio). */
  function guardias(variante, flujo, opciones = {}) {
    const h = [];
    const nodos = Array.isArray(flujo && flujo.nodes) ? flujo.nodes : [];
    const nombres = new Set(nodos.map((n) => n.name));
    const por = (nombre) => nodos.find((n) => n.name === nombre);
    const p = (n) => (n && n.parameters) || {};
    const conControl = CONTROL !== null && nodos.some((n) => NODOS_DEL_CONTROL.includes(n.name));
    const tope = opciones.tope ?? TOPE_DE_NODOS + (conControl ? NODOS_DEL_CONTROL.length : 0);
    // La revisión de texto (`core/sin-agente/revision-de-texto.mjs`) solo existe con la protección encendida: sus 2 nodos se declaran aparte, como los del control.
    const enTope = nodos.filter((n) => !NODOS_DE_LA_REVISION.includes(n.name)).length;
    if (enTope > tope) h.push(`tiene ${enTope} nodos y el tope es ${tope}: si pasa, se rehace (el tope ya incluye los 9 del guardado de medios, excepción declarada por Andres el 29/10/2026 para el guardado de medios, +9 nodos: docs/versiones-por-cliente.md)`);
    // EL miniCRM (módulo `crm`): la rama completa, la credencial del tenant y las barreras del módulo (rangos que no llegan a la letra del diagnóstico del equipo, retención de ejecuciones en `none`).
    if (CRM) {
      for (const n of NODOS_DE_CRM) if (!nombres.has(n)) h.push(`miniCRM: falta el nodo «${n}»`);
      const conexCrm = (flujo && flujo.connections) || {};
      if (nombres.has('Prospecto para la planilla') && !((((conexCrm['Armar mensajes'] || {}).main || [])[0] || []).map((x) => x.node).includes('Prospecto para la planilla'))) h.push('miniCRM: «Armar mensajes» no está conectado a «Prospecto para la planilla»');
      const prosCrm = por('Prospecto para la planilla'); const resumenCrm = por('Resumen del turno'); const armadoCrm = por('Armar mensajes');
      if (prosCrm && resumenCrm && armadoCrm && !(prosCrm.position[1] < resumenCrm.position[1] && prosCrm.position[1] > armadoCrm.position[1])) h.push('miniCRM: «Prospecto para la planilla» tiene que ir debajo de «Armar mensajes» y encima de «Resumen del turno» en el lienzo (el resumen es la última rama)');
      for (const n of nodos) {
        const g = (n.credentials || {}).googleApi;
        if (g && g.name !== CREDENCIAL_CRM(TENANT)) h.push(`miniCRM: «${n.name}» usa una credencial de Google que no es la de este negocio (${CREDENCIAL_CRM(TENANT)})`);
      }
      let mapaDeCrm = opciones.mapaCrm;
      if (mapaDeCrm === undefined) { try { mapaDeCrm = JSON.parse(leerSiExiste(ARCHIVO_DE_DATOS, NOMBRE_DE_DATOS)).crm; } catch (e) { mapaDeCrm = undefined; } }
      if (!mapaDeCrm || !mapaDeCrm.columnas) h.push('miniCRM: faltan los datos `crm` (el mapa de columnas): sin él no se pueden comprobar los rangos de lectura');
      else h.push(...hallazgosCrm(flujo || {}, mapaDeCrm).map((x) => `miniCRM: ${x}`));
    }
    // El GUARDADO de medios (obligatorio en todo flujo con medios): la rama común completa, en su lugar y con las credenciales correctas.
    h.push(...hallazgosDelGuardado(flujo || {}));
    // Opción `exigirEnCodigo`: una pieza común que un nodo tiene que traer si usa cierta librería (un respaldo silencioso la dejaría sin ella sin que nadie lo vea).
    for (const n of nodos) {
      const codigo = typeof (n.parameters || {}).jsCode === 'string' ? n.parameters.jsCode : '';
      for (const e of EXIGIR_EN_CODIGO) if (codigo.includes(e.cuando) && !e.exige.every((x) => codigo.includes(x))) h.push(`«${n.name}» ${e.texto}`);
    }
    h.push(...hallazgosDelIndicador(flujo || {}, { exigir: true }));
    // La ráfaga (módulo común): los cuatro nodos canónicos, en línea entre «Puerta del turno» y «¿Bajar medio?», y «Reportar mensaje (entrante)» corriendo antes.
    if (RAFAGA) h.push(...hallazgosDeLaRafaga(flujo || {}, { exigir: true, campos: RAFAGA.campos, fuente: RAFAGA.fuente, consumidor: RAFAGA.consumidor }));
    // El guardado de la imagen SALIENTE del asistente: la rama común completa (vía media), debajo de todo y sin credencial ajena.
    h.push(...hallazgosDelGuardadoSaliente(flujo || {}, { exigir: true, vias: ['media', 'enlace'] }));
    // El sandbox de EXPRESIONES de n8n (07/11/2026): ninguna expresión lee prototype/__proto__/constructor ni usa Function, eval, process, require, globalThis o this.
    h.push(...hallazgosDeExpresionesN8n(flujo || {}));
    if (nodos.some((n) => n.type === 'n8n-nodes-base.whatsAppTrigger')) h.push('contiene un WhatsApp Trigger (prohibición 7: reescribe el webhook de toda la app)');
    if (/subscriptions|subscribed_apps/i.test(JSON.stringify(flujo))) h.push('menciona «subscriptions» o «subscribed_apps» (prohibición 7)');
    if (/langchain\.(agent|memory\w*|lmChat\w*|chain\w*)$/i.test(nodos.map((n) => n.type).join('\n'))) h.push('lleva un agente, memoria o modelo de chat de n8n: este flujo no los lleva');
    const conex = (flujo && flujo.connections) || {};
    const destinosDe = (nombre, salida) => (((conex[nombre] || {}).main || [])[salida] || []).map((x) => x.node);
    // Los nodos de medios comunes tienen que estar, con los nombres que esos módulos leen por contrato.
    for (const n of NODOS_CONTRATO_MEDIOS) if (!nombres.has(n)) h.push(`falta el nodo «${n}» (contrato con los módulos comunes de medios)`);
    // El reporte del entrante corre ANTES que la rama que responde: arriba de la «Puerta del turno», de toda la rama de medios y de la decisión.
    const rep = por('Reportar mensaje (entrante)');
    if (rep) {
      for (const n of nodos) {
        if (['Puerta del turno', '¿Bajar medio?', 'Obtener URL del medio (general)', 'Decidir turno', 'Armar mensajes'].includes(n.name) && !(rep.position[1] < n.position[1])) h.push(`«Reportar mensaje (entrante)» tiene que ir arriba de «${n.name}» en el lienzo`);
      }
    }
    // «Guardar comprobante»: rama TERMINAL, arriba de «¿Es un documento?» (corre antes) y colgada de la salida «no es audio».
    const guardar = por('Guardar comprobante');
    const doc = por('¿Es un documento?');
    if (!guardar) h.push('falta el nodo «Guardar comprobante»');
    else {
      if (destinosDe('Guardar comprobante', 0).length) h.push('«Guardar comprobante» tiene que ser terminal (sin salidas)');
      if (doc && !(guardar.position[1] < doc.position[1])) h.push('«Guardar comprobante» tiene que ir arriba de «¿Es un documento?» en el lienzo');
      if (!destinosDe('¿Es audio?', 1).includes('Guardar comprobante')) h.push('«Guardar comprobante» no cuelga de la salida «no es audio» de «¿Es audio?»');
    }
    // La PAUSA POR TOMAR y el comercio no operativo se resuelven en la puerta: ningún medio se baja si la puerta no dice «sigue».
    const bajar = por('¿Bajar medio?');
    if (bajar && !/ruta === 'sigue'/.test(JSON.stringify(p(bajar)))) h.push('«¿Bajar medio?» no exige que la puerta diga «sigue» (un cliente bloqueado no descarga medios)');
    // La variante de PRUEBA nunca usa credenciales de producción: ni la de Graph ni la de Gemini.
    if (variante === 'prueba') {
      const libres = new Set([NODO_PRUEBA, 'Traer configuración', 'Consultar ráfaga', 'Reportar mensaje (entrante)', 'Reportar mensaje (saliente)', 'Guardar comprobante', 'Cotejar en el servidor', 'Avisar al servidor', ...NODOS_DE_INGESTA_DEL_GUARDADO, ...NODOS_DE_INGESTA_DEL_GUARDADO_SALIENTE, ...manifiesto.libresEnPruebaExtra]);
      for (const n of nodos) {
        for (const [tipo, c] of Object.entries(n.credentials || {})) {
          const nombreCred = String((c || {}).name || '');
          if ((tipo === 'googlePalmApi' && !/prueba/i.test(nombreCred)) || (!libres.has(n.name) && tipo === 'httpHeaderAuth' && !/prueba/i.test(nombreCred))) {
            h.push(`la prueba usa una credencial de producción en «${n.name}» (${tipo})`);
          }
        }
      }
    }
    if (variante === 'produccion') {
      if (nombres.has(NODO_PRUEBA)) h.push(`contiene «${NODO_PRUEBA}» (activa el modo prueba): solo va en el JSON de prueba`);
      for (const n of NODOS_DEL_RECEPTOR) if (!nombres.has(n)) h.push(`falta el nodo «${n}» de la entrada verificada del receptor`);
    } else {
      for (const n of NODOS_DEL_RECEPTOR) if (nombres.has(n)) h.push(`la prueba contiene «${n}» (entrada del receptor): no va`);
      const ep = por(NODO_PRUEBA);
      if (!ep) h.push(`falta «${NODO_PRUEBA}»`);
      else if (p(ep).authentication !== 'headerAuth' || !((ep.credentials || {}).httpHeaderAuth || {}).name) h.push(`«${NODO_PRUEBA}» tiene que exigir una credencial de cabecera (httpHeaderAuth)`);
    }
    // Webhooks: en producción solo el del receptor; en la prueba solo la entrada de prueba.
    for (const n of nodos.filter((x) => x.type === 'n8n-nodes-base.webhook')) {
      if (variante === 'produccion' && n.name === WEBHOOK_DEL_CARRITO) continue; // su forma exacta la valida `hallazgosDelCarrito`
      if (n.name !== (variante === 'produccion' ? NODO_RECEPTOR : NODO_PRUEBA)) h.push(`el webhook «${n.name}» no corresponde a esta variante`);
    }
    // El carrito del catálogo web (módulo catalogo-web): solo en producción y con su forma exacta (POST, headerAuth de la ingesta, ruta como marcador, conectado solo a «Config base»).
    const hc = hallazgosDelCarrito(flujo || {}, { tenant: TENANT, credencialIngesta: opciones.credencialIngesta, variante });
    if (!CARRITO_ESTRICTO) h.push(...hc);
    else {
      // Con `rutaCarritoSustituida` (solo `--publicable`, que mira un flujo YA preparado por `preparar-import.sh`) se acepta que la ruta ya no sea el marcador, siempre que tenga la forma de una ruta (nunca otra cosa); y, con la credencial ya sustituida por su nombre real, que haya una (que falte sigue siendo un hallazgo).
      const rutaCarrito = (((flujo || {}).nodes || []).find((x) => x && x.name === WEBHOOK_DEL_CARRITO) || {}).parameters;
      const sustituida = opciones.rutaCarritoSustituida === true && variante === 'produccion' && rutaCarrito && /^[A-Za-z0-9_-]{8,120}$/.test(String(rutaCarrito.path || '')) && !/^REEMPLAZAR_/i.test(String(rutaCarrito.path));
      h.push(...(sustituida ? hc.filter((x) => !/ruta como marcador|marcador REEMPLAZAR_RUTA_CARRITO\S* debe aparecer/.test(x) && !(/credencial de cabecera de la ingesta/.test(x) && !/no «ninguna»/.test(x))) : hc));
      // Con la credencial ya sustituida (`--publicable`) el filtro de arriba aceptaría CUALQUIER nombre en el webhook del carrito: la credencial del carrito tiene que ser LA MISMA que usa «Traer configuración» (la de la ingesta del comercio).
      if (variante === 'produccion' && rutaCarrito) {
        const credDe = (nombre) => String((((((flujo || {}).nodes || []).find((x) => x && x.name === nombre) || {}).credentials || {}).httpHeaderAuth || {}).name || '');
        const delCarrito = credDe(WEBHOOK_DEL_CARRITO);
        const delPanel = credDe('Traer configuración');
        if (delCarrito === '' || delPanel === '' || delCarrito !== delPanel) h.push(`«${WEBHOOK_DEL_CARRITO}» debe usar la MISMA credencial de cabecera que «Traer configuración» (la de la ingesta del comercio), no «${delCarrito || 'ninguna'}»`);
      }
    }
    // Opción `verificadorInterno`: la URL del verificador interno solo puede estar en «Verificar firma con el receptor»: ni en «Config base» ni en ningún otro nodo (ni en sus notas), en ninguna variante.
    if (VERIFICADOR) {
      for (const n of nodos) {
        if (n.name === 'Verificar firma con el receptor') continue;
        const { credentials: _cr, ...sinCred } = n;
        if (/receptor-clientes|:8081|v1\/interno/i.test(JSON.stringify(sinCred))) h.push(`el nodo «${n.name}» menciona el verificador interno del receptor: esa URL solo va en «Verificar firma con el receptor»`);
      }
    }
    // Las rutas de los webhooks son URL de capacidad: nunca en las notas.
    for (const n of nodos) {
      if (/\/webhook(-test)?\/|webhook-test|\/rest\/|REEMPLAZAR_RUTA/i.test(String(n.notes || ''))) h.push(`las notas de «${n.name}» mencionan la ruta de un webhook`);
    }
    // La entrada verificada del receptor.
    if (variante === 'produccion') {
      const v = por('Verificar firma con el receptor');
      if (v) {
        if (v.onError !== undefined || v.continueOnFail !== undefined) h.push('«Verificar firma con el receptor» no puede llevar «Continue on Fail» ni `onError` (un 503 del verificador daría 401 y la entrega moriría en vez de reintentarse)');
        const cuerpo = String(p(v).jsonBody || '');
        if (!/wabaIdEsperado: "(REEMPLAZAR_[A-Z0-9_]+|\d{6,25})"/.test(cuerpo)) h.push('«Verificar firma con el receptor»: `wabaIdEsperado` tiene que ser un valor FIJO entre comillas (nunca una expresión)');
        if (VERIFICADOR) { if (!anfitrionPermitido(String(p(v).url || ''), 'Verificar firma con el receptor')) h.push('«Verificar firma con el receptor» llama a un anfitrión no permitido (solo el marcador o la URL interna exacta del verificador)'); }
        else if (!anfitrionPermitido(String(p(v).url || ''))) h.push('«Verificar firma con el receptor» llama a un anfitrión no permitido');
      }
      const f = por('¿Firma válida?');
      if (f && (f.onError !== undefined || f.continueOnFail !== undefined)) h.push('«¿Firma válida?» no puede llevar «Continue on Fail»');
      const d = por('Descartar repetidos');
      if (d && (p(d).operation !== 'removeItemsSeenInPreviousExecutions' || p(d).logic !== 'removeItemsWithAlreadySeenKeyValues')) h.push('«Descartar repetidos» tiene que descartar entre ejecuciones (removeItemsSeenInPreviousExecutions)');
      if (!destinosDe('Descartar repetidos', 0).includes('Config base')) h.push('«Descartar repetidos» no sigue a «Config base»');
      // «Config base» solo se alcanza después de verificar la firma y descartar repetidos; «Entrega del receptor» solo sale hacia el verificador.
      const entradasDeConfigBase = Object.entries(conex).filter(([, s]) => ((s && s.main) || []).some((o) => (o || []).some((x) => x.node === 'Config base'))).map(([de]) => de);
      // La segunda entrada es el carrito del catálogo web (autenticado por su propio nodo): «Config base» tiene que correr antes que «Carga de entrada», que lee su `phoneNumberIdEsperado`.
      const esperadas = ['Descartar repetidos', WEBHOOK_DEL_CARRITO];
      if (entradasDeConfigBase.length !== 2 || !esperadas.every((e) => entradasDeConfigBase.includes(e))) h.push(`«Config base» tiene que tener como únicas entradas a «Descartar repetidos» y «${WEBHOOK_DEL_CARRITO}» (hoy: ${entradasDeConfigBase.join(', ') || 'ninguna'})`);
      const salidasDeEntrega = [...new Set((((conex[NODO_RECEPTOR] || {}).main) || []).flat().map((x) => x.node))];
      if (salidasDeEntrega.length !== 1 || salidasDeEntrega[0] !== 'Verificar firma con el receptor') h.push('«Entrega del receptor» tiene que salir solo hacia «Verificar firma con el receptor»');
      if (!destinosDe('¿Firma válida?', 1).includes('Rechazar (401)')) h.push('«¿Firma válida?» no manda la firma inválida a «Rechazar (401)»');
      if (destinosDe('Rechazar (401)', 0).length) h.push('«Rechazar (401)» no puede tener salidas: una firma inválida corta ahí');
    }
    // ----- El flujo completo (PR-3): los nodos de la conversación, el cotejo y los avisos, y sus conexiones. -----
    if (nodos.some((n) => /Trigger$/i.test(String(n.type)))) h.push('contiene un nodo disparador (tipo «…Trigger»): la única entrada es el receptor (producción) o «Entrada de prueba»');
    // El ÚNICO nodo sin entradas es la entrada de la variante.
    const conEntrada = new Set();
    for (const s of Object.values(conex)) for (const o of ((s && s.main) || [])) for (const x of (o || [])) conEntrada.add(x.node);
    const sinEntradas = nodos.filter((n) => !conEntrada.has(n.name)).map((n) => n.name);
    // En producción, además del receptor, el webhook del carrito del catálogo web (la segunda y última entrada).
    const sinEntradasEsperadas = variante === 'produccion' ? [NODO_RECEPTOR, WEBHOOK_DEL_CARRITO].sort() : [NODO_PRUEBA];
    if (JSON.stringify([...sinEntradas].sort()) !== JSON.stringify(sinEntradasEsperadas)) h.push(`los únicos nodos sin entradas tienen que ser «${sinEntradasEsperadas.join('», «')}» (hoy: ${sinEntradas.join(', ') || 'ninguno'})`);
    for (const n of NODOS_DEL_PR3) if (!nombres.has(n)) h.push(`falta el nodo «${n}» de la conversación, el cotejo y los avisos`);
    // Opción `fichaDelAnuncio` (solo producción): la salida «no es un medio» pasa por «¿Pedir la ficha del anuncio?», y este por «no» sigue a «Decidir turno».
    const conFicha = FICHA !== null && variante === 'produccion';
    const trasBajarMedio = conFicha ? NODO_PREGUNTA : 'Decidir turno';
    // Con la protección encendida, entre «¿Conversar con el modelo?» y «Armar avisos» va la revisión de texto (la exige `hallazgosDeLaRevision`).
    const directas = sinRevisionDeTexto({ nodes: nodos, connections: conex }).connections;
    for (const [de, aOriginal] of EMPALMES_DEL_PR3) {
      // Opción `modelo`: lo que entraba a la llamada a Gemini ahora entra al Code que prepara el pedido a Anthropic (la cadena hasta «Conversar con el modelo» la exige `hallazgosDelModelo`).
      let a = MODELO && aOriginal === LLAMADA_DE_VENTA.nodo ? nombrePreparar(LLAMADA_DE_VENTA.nodo) : aOriginal;
      if (de === '¿Bajar medio?' && aOriginal === 'Decidir turno') a = trasBajarMedio;
      if (nombres.has(de) && nombres.has(a) && !(((directas[de] || {}).main) || []).some((o) => (o || []).some((x) => x.node === a))) h.push(`«${de}» no está conectado a «${a}»`);
    }
    const hay = (n) => nombres.has(n);
    if (hay('Armar mensajes') && hay('Decidir turno') && !destinosDe('¿Bajar medio?', 1).includes(trasBajarMedio)) h.push(`«¿Bajar medio?» (salida «no es un medio») tiene que ir a «${trasBajarMedio}»`);
    if (conFicha) {
      for (const n of NODOS_DE_LA_FICHA) if (!nombres.has(n)) h.push(`ficha del anuncio: falta el nodo «${n}»`);
      h.push(...hallazgosDeLaFicha(flujo || {}));
      const credFicha = (((por(NODO_FICHA) || {}).credentials || {}).httpHeaderAuth || {}).name;
      if (nombres.has(NODO_FICHA) && credFicha !== FICHA.credencial) h.push(`«${NODO_FICHA}» tiene que usar la credencial declarada en el manifiesto («${FICHA.credencial}»)`);
      if (nombres.has(NODO_PREGUNTA) && !destinosDe(NODO_PREGUNTA, 1).includes('Decidir turno')) h.push(`«${NODO_PREGUNTA}» (salida «no») tiene que ir a «Decidir turno»`);
    } else {
      // Sin la opción, y siempre en la variante de prueba (que no usa la llave real del relé), ninguno de los dos nodos.
      for (const n of NODOS_DE_LA_FICHA) if (nombres.has(n)) h.push(`ficha del anuncio: «${n}» no va en este flujo (${FICHA ? 'la variante de prueba no lo lleva' : 'el manifiesto no pide «fichaDelAnuncio»'})`);
    }
    // La llave del relé solo viaja en «Ficha del anuncio»: en cualquier otro nodo saldría hacia otro anfitrión.
    if (FICHA) for (const n of ((flujo || {}).nodes || [])) if (n && n.name !== NODO_FICHA && Object.values(n.credentials || {}).some((c) => String((c || {}).name || '').startsWith(PREFIJO_CREDENCIAL))) h.push(`ficha del anuncio: «${n.name}» usa una credencial del relé (solo va en «${NODO_FICHA}»)`);
    if (FICHA && nombres.has('Decidir turno') && !String(p(por('Decidir turno')).jsCode || '').includes('function faBloque(')) h.push('«Decidir turno» no lleva la pieza común de la ficha del anuncio (`faBloque`)');
    // Aunque la ficha esté apagada: un «Decidir turno» que llama a `faConBloque` sin traer la pieza lanzaría en cada turno al modelo.
    if (nombres.has('Decidir turno')) { const cod = String(p(por('Decidir turno')).jsCode || ''); if (cod.includes('faConBloque(') && !cod.includes('function faConBloque(')) h.push('«Decidir turno» llama a `faConBloque` y no trae la pieza común de la ficha del anuncio (paquete `ficha-anuncio`)'); }
    if (hay('Enviar aviso') && !destinosDe('Enviar aviso', 0).includes('Armar mensajes')) h.push('«Enviar aviso» no cuelga de «Armar mensajes»: el aviso tiene que correr ANTES de armar el mensaje que dice si salió');
    const enviarAviso = por('Enviar aviso');
    if (enviarAviso && !((enviarAviso.credentials || {}).httpHeaderAuth || {}).name) h.push('«Enviar aviso» no lleva credencial (httpHeaderAuth)');
    if (enviarAviso && enviarAviso.onError !== 'continueRegularOutput') h.push('«Enviar aviso» no lleva `onError: continueRegularOutput`: si Meta lo rechaza, el turno se cortaría y el cliente quedaría sin respuesta');
    if (enviarAviso && enviarAviso.retryOnFail) h.push('«Enviar aviso» no puede reintentar: un aviso repetido llegaría dos veces');
    const codigoAvisos = String(p(por('Armar avisos')).jsCode || '');
    if (hay('Armar avisos') && !(new RegExp(`${escaparRegex(manifiesto.decisionDeAvisos)}\\(`).test(codigoAvisos) && /apPlantillaAviso\(/.test(codigoAvisos) && /avPlantilla\(/.test(codigoAvisos))) h.push('«Armar avisos» no lleva la decisión ni la plantilla: el aviso fuera de la ventana no saldría');
    const cotejar = por('Cotejar en el servidor');
    if (cotejar && !/cotejarComprobanteVenta$/.test(String(p(cotejar).url || '')) && !(ALIAS && String(p(cotejar).url || '') === URL_COTEJAR_EXPR)) h.push('«Cotejar en el servidor» no llama a cotejarComprobanteVenta');
    const modelo = por('Conversar con el modelo');
    if (MODELO) {
      // Opción `modelo`: la cadena común de Claude, completa y sin editar, con la credencial PEDIDA (por nombre, id vacío); ninguna otra credencial anthropicApi en el flujo.
      if (modelo && modelo.type === 'n8n-nodes-base.httpRequest') h.push('la opción «modelo» pide Claude y «Conversar con el modelo» sigue llamando a Gemini');
      if (modelo) h.push(...hallazgosDelModelo(sinRevisionDeTexto(conControl ? sinControlDeRespaldo(flujo) : flujo), opcionesDelModeloClaude(MODELO, variante)));
      if (conControl) h.push(...hallazgosDelControl(flujo, opcionesDelControl(variante)));
      if (modelo) h.push(...hallazgosDeLaRevision(flujo, opcionesDelModeloClaude(MODELO, variante)));
      const llamada = por(NODO_ANTHROPIC);
      if (modelo && (!llamada || llamada.type !== 'n8n-nodes-base.httpRequest' || p(llamada).url !== URL_ANTHROPIC || String(p(llamada).method || '').toUpperCase() !== 'POST')) h.push(`«${NODO_ANTHROPIC}» tiene que ser un POST a ${URL_ANTHROPIC}`);
      for (const n of nodos) if (n.name !== NODO_ANTHROPIC && n.name !== NODO_REVISAR_TEXTO && !(conControl && NODOS_HTTP_DEL_CONTROL.includes(n.name)) && (Object.keys(n.credentials || {}).includes(TIPO_CREDENCIAL_ANTHROPIC) || p(n).nodeCredentialType === TIPO_CREDENCIAL_ANTHROPIC)) h.push(`«${n.name}» usa una credencial ${TIPO_CREDENCIAL_ANTHROPIC}: solo la lleva «${NODO_ANTHROPIC}»`);
    } else {
      if (modelo && !/^=?https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\//.test(String(p(modelo).url || ''))) h.push('«Conversar con el modelo» no llama a Gemini');
      // Sin la opción `modelo`, una credencial de Anthropic no tiene qué hacer en el flujo (nadie la pidió).
      for (const n of nodos) if (Object.keys(n.credentials || {}).includes(TIPO_CREDENCIAL_ANTHROPIC) || p(n).nodeCredentialType === TIPO_CREDENCIAL_ANTHROPIC) h.push(`«${n.name}» usa una credencial ${TIPO_CREDENCIAL_ANTHROPIC} y el manifiesto no pide la opción «modelo»`);
    }
    const avisar = por('Avisar al servidor');
    if (avisar) {
      const cuerpo = String(p(avisar).jsonBody || '');
      if ((!/ingesta$/.test(String(p(avisar).url || '')) && !(ALIAS && String(p(avisar).url || '') === URL_AVISAR_EXPR)) || p(avisar).method !== 'POST') h.push('«Avisar al servidor» no hace POST a la ingesta');
      if (!/evento: 'cobro_cancelado'/.test(cuerpo) || /evento: (?!'cobro_cancelado')/.test(cuerpo)) h.push('«Avisar al servidor»: el único evento permitido es `cobro_cancelado`');
      const opc = p(avisar).options || {};
      if (opc.timeout !== 8000 || !((opc.response || {}).response || {}).fullResponse || !((opc.response || {}).response || {}).neverError) h.push('«Avisar al servidor» tiene que llevar timeout 8000, fullResponse y neverError (la respuesta decide si se emite otro QR)');
      if (avisar.onError !== 'continueRegularOutput') h.push('«Avisar al servidor» no lleva `onError: continueRegularOutput`: si la ingesta cae, el turno no puede cortarse');
      if (avisar.retryOnFail) h.push('«Avisar al servidor» no puede reintentar: no es idempotente');
      if (!((avisar.credentials || {}).httpHeaderAuth || {}).name) h.push('«Avisar al servidor» no lleva credencial (httpHeaderAuth)');
      if (!destinosDe('¿Avisar al servidor?', 0).includes('Avisar al servidor') || !destinosDe('¿Avisar al servidor?', 1).includes('¿Hay avisos?') || !destinosDe('Avisar al servidor', 0).includes('¿Hay avisos?')) h.push('«¿Avisar al servidor?» / «Avisar al servidor» no desembocan en «¿Hay avisos?»: la llamada tiene que correr ANTES del aviso y del mensaje');
    }
    // El reporte saliente lleva el evento del QR (`qr_enviado` con la regla 2, el pedido y el monto) y el de protección.
    const repSal = por('Reportar mensaje (saliente)');
    if (repSal && !(/no_contactar/.test(String(p(repSal).jsonBody || '')) && /reglaCobro/.test(String(p(repSal).jsonBody || '')))) h.push('«Reportar mensaje (saliente)» no reporta el evento del QR (`reglaCobro`, `referencia`, `monto`) ni `no_contactar`');
    // Un nodo HTTP solo habla con Meta, con Gemini y con las Functions de la consola.
    for (const n of nodos.filter((x) => x.type === 'n8n-nodes-base.httpRequest')) {
      const url = String(p(n).url || '');
      if (!anfitrionPermitido(url, n.name)) h.push(`el nodo «${n.name}» llama a un anfitrión fuera de la lista (graph.facebook.com, generativelanguage.googleapis.com, las Functions de la consola)`);
    }
    // Las referencias a nodos del task runner de n8n (la lógica es la de `src/core/sin-agente/referencias.mjs`, importada y no copiada).
    for (const x of problemasDeReferencias(flujo || {})) h.push(x);
    // Retención de ejecuciones, orden y zona horaria.
    const st = (flujo && flujo.settings) || {};
    if (st.saveDataSuccessExecution !== 'none' || st.saveDataErrorExecution !== 'none' || st.saveExecutionProgress !== false) h.push('los ajustes de retención deben ser saveDataSuccessExecution «none», saveDataErrorExecution «none» y saveExecutionProgress false (con la rama del guardado de medios el binario quedaría en la ejecución: decisión de Andres del 30/10, contrato v2 §8.1)');
    // Con `errorWorkflowResuelto` (solo `--publicable`, que mira un flujo YA preparado) se acepta además un id con la forma de los de n8n: lo puso `preparar-import.sh` y `publicar-flujo.sh` lo vuelve a comprobar por nombre.
    if (!(ALERTA && variante === 'produccion')) { if (st.errorWorkflow !== undefined) h.push('no lleva `errorWorkflow`'); }
    else if (st.errorWorkflow !== MARCADOR_ERROR_WORKFLOW && !(opciones.errorWorkflowResuelto === true && typeof st.errorWorkflow === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(st.errorWorkflow))) h.push(`settings.errorWorkflow tiene que ser ${MARCADOR_ERROR_WORKFLOW} (la alerta de envío incierto se resuelve por nombre al publicar)`);
    if (st.executionOrder !== 'v1') h.push('executionOrder tiene que ser «v1» (el orden de las ramas es el del lienzo)');
    if (st.timezone !== 'America/La_Paz') h.push('timezone tiene que ser «America/La_Paz»');
    // `REEMPLAZAR_` solo en «Config base», en el receptor, en la ruta de la entrada de prueba y en los NOMBRES de credencial (`credentials`).
    const conMarcador = new Set(['Config base', NODO_RECEPTOR, 'Verificar firma con el receptor', NODO_PRUEBA, WEBHOOK_DEL_CARRITO, ...(conFicha ? [NODO_FICHA] : []), ...manifiesto.conMarcadorExtra]);
    for (const n of nodos) {
      if (conMarcador.has(n.name)) continue;
      const { credentials: _c, ...sinCredenciales } = n;
      if (/REEMPLAZAR_[A-Z0-9]/.test(JSON.stringify(sinCredenciales))) h.push(`el nodo «${n.name}» trae un marcador REEMPLAZAR_: solo va en «Config base», el receptor y la ruta de prueba`);
    }
    return h;
  }

  // ----------------------------------------------------------------- la guardia de publicación
  /**
   * Este flujo se publica solo completo: sin marcadores `REEMPLAZAR_*`, con la plantilla del aviso aprobada por Meta y con el umbral declarado.
   * Los mensajes nombran claves, marcadores y nodos, NUNCA valores de los datos ni fragmentos del flujo. Devuelve la lista de hallazgos (vacía si se puede publicar).
   */
  function guardiaDePublicacion({ flujo, datos }) {
    const h = [];
    const nodos = Array.isArray(flujo && flujo.nodes) ? flujo.nodes : [];
    if (!nodos.length) h.push('el flujo no trae nodos');
    const nombres = new Set(nodos.map((n) => n.name));
    const faltan = NODOS_DEL_PR3.filter((n) => !nombres.has(n));
    if (faltan.length) h.push(`es un ESQUELETO (PR-2) y no se puede publicar: faltan ${faltan.length} nodos de la conversación, el cotejo y los avisos (PR-3): ${faltan.map((n) => `«${n}»`).join(', ')}`);
    for (const m of new Set(marcasEn(flujo).map((x) => x.toUpperCase()))) h.push(`marcador sin sustituir: ${m}`);
    // Opción `catalogoExterno`: el nodo que lleva el Bearer no puede llevar nada que lo desvíe (ni query ni cabeceras propias, ni proxy, ni certificados sin validar, ni redirecciones seguidas) y su host es uno de la lista cerrada.
    if (CATALOGO) {
      const NOMBRES_CATALOGO = ['Traer catálogo', 'Traer catálogo del otro mercado'];
      for (const n of nodos.filter((x) => NOMBRES_CATALOGO.includes(x.name))) {
        const q = n.parameters || {};
        const o = q.options || {};
        if (q.sendQuery || q.sendHeaders || o.proxy || o.allowUnauthorizedCerts || (o.redirect && (o.redirect.redirect || {}).followRedirects !== false)) h.push(`«${n.name}» no puede llevar query, cabeceras propias, proxy, certificados sin validar ni redirecciones: el Bearer solo va a la URL fija`);
      }
      for (const n of nodos.filter((x) => NOMBRES_CATALOGO.includes(x.name))) if (!anfitrionPermitido(String((n.parameters || {}).url || ''), n.name)) h.push(`«${n.name}» apunta a un host que no está en la lista de anfitriones de la tienda`);
    }
    const base = nodos.find((n) => n.name === 'Config base');
    const lista = base && base.parameters && base.parameters.assignments && base.parameters.assignments.assignments;
    const cb = Array.isArray(lista) ? Object.fromEntries(lista.map((a) => [a.name, a.value])) : (datos && datos.configBase);
    if (!cb || typeof cb !== 'object') h.push('no se puede leer la configuración base');
    else {
      // «Código para las dos»: basta UNA aprobada.
      if (!PUBLICACION.aprobadas.some((c) => cb[c] === 'APPROVED')) h.push(`ni ${PUBLICACION.aprobadas.join(' ni ')} son APPROVED (Meta no aprobó ninguna plantilla del aviso de pedido)`);
      // Opción `publicacion.exigirEnlaceDelCatalogo`: el botón «Ver catálogo» es obligatorio; `catalogoUrl` es otra cosa (la dirección base de la tienda para «Traer catálogo»). El JSON versionado lo lleva vacío a propósito: solo `--publicable` (flujo ya sustituido) lo exige, `--verificar` no.
      if (PUBLICACION.exigirEnlaceDelCatalogo) {
        if (typeof cb.enlaceCatalogo !== 'string' || !/^https:\/\/[a-z0-9.-]+(\/[^\s"'\\{}]*)?$/.test(cb.enlaceCatalogo) || cb.enlaceCatalogo.length > 300) h.push('enlace del catálogo sin valor: `enlaceCatalogo` de «Config base» está vacío o no es un https válido (el botón «Ver catálogo» es obligatorio)');
        // Regla genérica (28/11/2026): un enlace que es solo el host (o el host con barras) apunta a la portada, no al catálogo. Una URL con ruta se acepta tal cual: no se agrega ni se quita su barra final.
        else if (/^https:\/\/[^/]+\/*$/.test(cb.enlaceCatalogo)) h.push('el enlace del catálogo apunta a la portada, no al catálogo: `enlaceCatalogo` de «Config base» no tiene ruta');
        // Regla derivada del comportamiento de la plataforma de la tienda (un dato del comercio, no un nombre en el código): el catálogo responde 404 con barra final. Solo se RECHAZA el valor al publicar; la URL nunca se altera.
        else if (cb.enlaceCatalogo.endsWith('/')) h.push('el enlace del catálogo termina en barra: el catálogo responde 404 con barra final');
      }
      if (PUBLICACION.umbralPositivo) { if (!(Number(cb[EXIGIDO.clave]) > 0)) h.push(`${EXIGIDO.clave} sin declarar: ${EXIGIDO.pendiente}`); }
      else if (String(cb[EXIGIDO.clave] === undefined ? '' : cb[EXIGIDO.clave]).trim() === '') h.push(`${EXIGIDO.clave} sin declarar: ${EXIGIDO.pendiente}`);
    }
    for (const n of ['Guardar comprobante']) if (!nombres.has(n)) h.push(`falta el nodo «${n}»`);
    // La planilla del miniCRM: sin id real de la hoja el flujo no guarda prospectos (el marcador ya se reporta arriba; aquí se nombra la causa).
    // Solo la variante de PRODUCCIÓN la exige: la de prueba lleva el id vacío a propósito (no escribe en ninguna planilla).
    if (CRM && !nombres.has(NODO_PRUEBA) && cb && typeof cb === 'object' && !/^[A-Za-z0-9_-]{25,100}$/.test(String(cb[PUBLICACION.planillaId] || ''))) h.push(`${PUBLICACION.planillaId} sin un id real de la hoja del miniCRM (marcador o vacío): sin la planilla de ${nombreComercio} el flujo no guarda prospectos`);
    return h;
  }

  // ----------------------------------------------------------------- armar
  /** Arma UNA variante del config con los datos ya validados. Devuelve el texto del JSON. */
  function armar(proyecto, datos, v, origenReceptor = leerReceptorDeOrigen()) {
    const prueba = v.archivo === FLUJO_PRUEBA;
    const donde = v.archivo;
    const plantilla = JSON.parse(JSON.stringify(proyecto.plantilla));
    const quitar = new Set(Array.isArray(v.quitar) ? v.quitar : (v.quitar ? [v.quitar] : []));
    plantilla.nodes = plantilla.nodes.filter((n) => !quitar.has(n.name));
    // LA RAMA DEL miniCRM se GENERA (módulo `crm`), no se copia: 8 nodos debajo de «Armar mensajes» y encima de «Resumen del turno», que sigue siendo el último. La credencial la calcula el tenant, no sale de los datos.
    if (CRM) {
      const rama = ramaCrm(CRM.rama);
      plantilla.nodes.push(...rama.nodes);
      Object.assign(plantilla.connections, rama.connections);
      const previoDeArmar = (plantilla.connections['Armar mensajes'] && plantilla.connections['Armar mensajes'].main && plantilla.connections['Armar mensajes'].main[0]) || [];
      plantilla.connections['Armar mensajes'] = { main: [[...previoDeArmar, { node: rama.entrada, type: 'main', index: 0 }]] };
    }
    // La entrada verificada del receptor se INCLUYE (solo en producción), leída por nombre de su origen; «Descartar repetidos» sigue a «Config base».
    if (!prueba) {
      plantilla.nodes.unshift(...JSON.parse(JSON.stringify(origenReceptor.nodes)));
      Object.assign(plantilla.connections, JSON.parse(JSON.stringify(origenReceptor.conexiones)));
      plantilla.connections['Descartar repetidos'] = { main: [[{ node: 'Config base', type: 'main', index: 0 }]] };
      // El carrito del catálogo web (módulo catalogo-web): el webhook y su conexión; el código de «Carga de entrada» lo incluye más abajo. La variante de prueba no lo lleva.
      injertarCarrito(plantilla, { tenant: TENANT, credencialIngesta: dato(datos, 'credenciales.ingesta', donde), prueba });
    }
    // El enmascarado de números del reporte entrante es la MISMA flecha de la librería propia del negocio (una sola fuente con el que va antes del modelo): se inyecta en la expresión.
    let flecha = null;
    if (ENMASCARADO) {
      const fuenteLib = readFileSync(join(CARPETA, ENMASCARADO.archivo), 'utf8');
      flecha = new RegExp(`\\nconst ${escaparRegex(ENMASCARADO.constante)} = (\\(texto, conservarCelular(?:, prefijoDeCodigo)?\\) => \\{[\\s\\S]*?\\n\\});\\n`).exec(fuenteLib);
      if (!flecha) throw new Error(`${donde}: no se encontró \`${ENMASCARADO.constante}\` en ${ENMASCARADO.archivo}`);
    }
    // Opción `soloLoQueUsa`: cada nodo lleva solo las declaraciones de las librerías y paquetes que su propio código alcanza (`pegar`, del core). Sin ella, las lleva todas.
    // La baja por texto va ENTERA donde se use: es del núcleo obligatorio y su barrera la busca byte a byte.
    const conPoda = { ...proyecto, podar: manifiesto.soloLoQueUsa === true ? soloLoAlcanzable : null, enteras: proyecto.paquetes.baja ?? [], limpiar: manifiesto.sinComentarios === true ? quitarComentarios : null };
    for (const n of plantilla.nodes) {
      if (ENMASCARADO && n.name === ENMASCARADO.nodo && typeof n.parameters.jsonBody === 'string') {
        if (!n.parameters.jsonBody.includes(ENMASCARADO.marca)) throw new Error(`${donde}: «${ENMASCARADO.nodo}» perdió la marca del enmascarado`);
        n.parameters.jsonBody = n.parameters.jsonBody.replace(ENMASCARADO.marca, () => flecha[1]);
      }
      n.parameters = reemplazarTextos(n.parameters, datos, `${donde} · ${n.name}`);
      for (const c of Object.values(n.credentials || {})) {
        const m = (CATALOGO ? /^@@cred:(ingesta|graph|entradaPrueba|gemini|catalogo|crm)$/ : /^@@cred:(ingesta|graph|entradaPrueba|gemini|crm)$/).exec(String(c.name));
        // EXCEPCIÓN DECLARADA a «la prueba nunca usa credenciales de producción»: la variante de prueba lleva el NOMBRE de la credencial del miniCRM del tenant (el id va vacío: no resuelve nada); sin id de planilla la rama no escribe.
        // H5 (Etapa 3a): con `crm: null` una credencial `@@cred:crm` no tiene a quién resolver: se rechaza en vez de dejarla como marcador.
        if (m && m[1] === 'crm' && !CRM) throw new Error(`${donde} · ${n.name}: la credencial «@@cred:crm» necesita el miniCRM encendido (el manifiesto declara crm: null)`);
        if (m && m[1] === 'crm') { c.name = CREDENCIAL_CRM(TENANT); continue; }
        // La variante de PRUEBA nunca usa las credenciales de producción de Meta ni de Gemini.
        const clave = prueba && m && m[1] === 'graph' ? 'graphPrueba' : (prueba && m && m[1] === 'gemini' ? 'geminiPrueba' : (prueba && m && m[1] === 'catalogo' ? 'catalogoPrueba' : (m ? m[1] : '')));
        if (m) c.name = dato(datos, `credenciales.${clave}`, `${donde} · ${n.name}`);
      }
      if (n.name === 'Config base') {
        n.parameters.assignments.assignments = asignaciones(datos.configBase || {});
        // La variante de PRUEBA no escribe en ninguna planilla: el id va vacío (nunca la hoja de un cliente real).
        if (prueba && CRM) for (const a of n.parameters.assignments.assignments) if (CRM.vaciarEnPrueba.includes(a.name)) a.value = '';
      }
      const js = n.parameters && n.parameters.jsCode;
      // Los módulos comunes de medios se INCLUYEN desde su fuente: el código queda tal cual, sin una sola edición.
      const medio = typeof js === 'string' ? /^@@medio:([a-z0-9-]+)$/.exec(js) : null;
      if (medio) {
        const fuente = proyecto.paquetes[medio[1]];
        if (!fuente || fuente.length < 1) throw new Error(`${donde} · ${n.name}: el config no declara el paquete «${medio[1]}»`);
        n.parameters.jsCode = fuente.join('\n\n') + '\n';
      }
      // Los nodos comunes NEUTROS (core y `venta-digital/nodos/`): librerías + `_comun.js` + el nodo, igual que el modo `todo` del armador genérico.
      const vd = typeof js === 'string' ? /^@@vd:([a-z0-9-]+)$/.exec(js) : null;
      if (vd) {
        const fuente = proyecto.paquetes[`vd-${vd[1]}`];
        if (!fuente || fuente.length < 1) throw new Error(`${donde} · ${n.name}: el config no declara el nodo común «${vd[1]}»`);
        // El ÚLTIMO archivo del paquete es el nodo; los de delante son piezas comunes que solo ese nodo lleva.
        const piezasDelNodo = fuente.slice(0, -1);
        const nodoComun = fuente[fuente.length - 1];
        // «Carga de entrada» lleva antepuesta la rama del carrito del catálogo web (módulo catalogo-web; el código común del core no se toca).
        const codigoNodo = vd[1] === 'carga-de-entrada' ? cargaConCarrito(nodoComun) : nodoComun;
        n.parameters.jsCode = pegar(conPoda, [...proyecto.librerias, ...proyecto.comun, ...piezasDelNodo], [codigoNodo], `${donde} · ${n.name}`);
      }
      // Los nodos del MÓDULO que traen sus paquetes: `@@vd+<paquete>(+<paquete>…):<nodo>` = librerías + comunes + los paquetes pedidos + `venta-digital/nodos/<nodo>.js` (Etapa 7b; antes `@@todo+…:nodos/<nodo>.js` desde el tenant).
      const vdp = typeof js === 'string' ? /^@@vd((?:\+[a-z][a-z0-9-]*)+):([a-z0-9-]+)$/.exec(js) : null;
      if (vdp) {
        const pedidos = vdp[1].slice(1).split('+');
        for (const pk of pedidos) if (!proyecto.paquetes[pk]) throw new Error(`${donde} · ${n.name}: el config no declara el paquete «${pk}»`);
        const codigo = leerSiExiste(join(AQUI_ARMADOR, 'nodos', `${vdp[2]}.js`), `nodos/${vdp[2]}.js`);
        if (codigo === null) throw new Error(`${donde} · ${n.name}: el módulo no trae el nodo «${vdp[2]}»`);
        n.parameters.jsCode = pegar(conPoda, [...proyecto.librerias, ...proyecto.comun, ...pedidos.flatMap((pk) => proyecto.paquetes[pk])], [codigo.trimEnd()], `${donde} · ${n.name}`);
      }
    }
    // La cadena de envío común (no se copia), con las credenciales por NOMBRE. Cuelga de «Armar mensajes»; el resumen cuelga aparte y corre al final.
    injertar(plantilla, {
      credenciales: { graph: dato(datos, prueba ? 'credenciales.graphPrueba' : 'credenciales.graph', donde), ingesta: dato(datos, 'credenciales.ingesta', donde), ...(CATALOGO ? { catalogo: dato(datos, 'credenciales.catalogo', donde) } : {}) },
      ingestaUrl: `https://${ANFITRION_CONSOLA}/ingesta`,
      entrada: 'Normalizar entrada',
      desde: [6200, 300],
    });
    // Puerta de la entrega (propia): el reporte saliente cuelga de «¿Meta aceptó?». Solo se reencamina la CONEXIÓN de la cadena común; sus nodos quedan intactos.
    const reporta = plantilla.connections['¿Reportar? (saliente)'];
    if (!reporta || !reporta.main[0] || reporta.main[0].length !== 1 || reporta.main[0][0].node !== 'Reportar mensaje (saliente)') throw new Error(`${donde}: la cadena común cambió: «¿Reportar? (saliente)» ya no cuelga de «Reportar mensaje (saliente)»`);
    reporta.main[0] = [{ node: '¿Meta aceptó?', type: 'main', index: 0 }];
    // El reporte saliente de ESTE flujo (el del manifiesto): igual al común, más el EVENTO. `qr_enviado` lleva `reglaCobro: 2` (QR REAL: abre el cobro de 15 minutos, 3 intentos), `referencia` (el pedido) y `monto` (el del carrito):
    // contra ese número coteja el servidor, y solo viaja si el envío de la imagen fue aceptado. `no_contactar` viaja SIEMPRE.
    const rep = plantilla.nodes.find((n) => n.name === 'Reportar mensaje (saliente)');
    if (!rep || typeof rep.parameters.jsonBody !== 'string' || !rep.parameters.jsonBody.includes('evento: m.evento')) throw new Error(`${donde}: la cadena común cambió: «Reportar mensaje (saliente)» ya no arma el cuerpo esperado`);
    rep.parameters.jsonBody = manifiesto.reporteSaliente;
    injertarReporteProtegido(plantilla);
    // El GUARDADO de medios (módulo común, nunca copiado): cuelga de «Reportar mensaje (entrante)», debajo de todo; credenciales tomadas por nombre del flujo ya armado.
    injertarGuardado(plantilla, { guardarUrl: `https://${ANFITRION_CONSOLA}/guardarMedio` });
    // El GUARDADO de la imagen que el asistente ENVÍA (QR por media id): módulo común, cuelga de «Reportar mensaje (saliente)» y va debajo de todo (plan del 16/11/2026, bloque 2a).
    injertarGuardadoSaliente(plantilla, { guardarUrl: `https://${ANFITRION_CONSOLA}/guardarMedio`, vias: ['media', 'enlace'], fuentes: fuentesDeLaCadenaComun() });
    // El INDICADOR de escritura (los tres puntos; módulo común, nunca copiado): rama lateral ANTES del modelo, con la credencial del envío por Graph, sin Continue on Fail fuera de ese nodo. Excepción a la prohibición 5 autorizada por Andres el 21/11/2026.
    injertarIndicador(plantilla, { ancla: { nodo: '¿Conversar con el modelo?' } });
    const texto = armarVariante({ ...conPoda, plantilla }, { archivo: v.archivo, nombre: dato(datos, prueba ? 'nombreFlujoPrueba' : 'nombreFlujo', donde), quitar: [] });
    let flujo = JSON.parse(texto);
    if (ALERTA && !prueba) flujo.settings = { ...flujo.settings, errorWorkflow: MARCADOR_ERROR_WORKFLOW };
    // Los DATOS del comercio (B0, `admin/scripts/datos/<tenant>/config-base.json`): opción del manifiesto (`datosDelTenant`: lista de claves). Sin ella, «Config base» queda como estaba.
    // Los lee y escribe la pieza común `core/datos/datos-del-tenant.mjs`, igual para todo tenant; este armador no tiene lector propio.
    if (manifiesto.datosDelTenant !== undefined) aplicarDatosDelManifiesto(flujo, { flujo: v.archivo, tenant: TENANT, datosDelTenant: manifiesto.datosDelTenant });
    // D2 (Andres, 03/12/2026): el saludo de este módulo NO dice «con IA». El dato `identidad: { saludoConIA: false }` es OBLIGATORIO; con `true` (la variante todavía no existe) o sin el dato, el armado falla en voz alta.
    // INCONDICIONAL (E2 de Casa Bermejo, 15/12/2026; antes se omitía sin `datosDelTenant` mientras un tenant no tenía datos B0): todo tenant del armador común declara `datosDelTenant` con `identidad`.
    verificarIdentidad(manifiesto.datosDelTenant, flujo, donde);
    declararDatosEnVivo(flujo, { tenant: TENANT, sinClaves: manifiesto.sinDatosEnVivo });
    // La RÁFAGA de textos (módulo común, nunca copiado): agrupa los textos seguidos del mismo teléfono para que responda UNA sola ejecución (quita n-1 mensajes por ráfaga de n, nunca agrega). Va DESPUÉS de «Reportar mensaje (entrante)» y de «Puerta del turno».
    // Se injerta sobre el flujo YA armado: la pieza valida por código que «Decidir turno» (el consumidor) lee `textoDelTurno`, y eso solo se ve con el código incluido (en la plantilla es una marca `@@`).
    if (RAFAGA) injertarRafaga(flujo, RAFAGA);
    // La FICHA VIGENTE DEL ANUNCIO (módulo `campanas`, opción `fichaDelAnuncio`): solo en producción, entre «¿Bajar medio?» y «Decidir turno». El id sale vacío (no se consulta) con la puerta cerrada, con el interruptor apagado
    // o sin un `referral` de tipo anuncio; `source_type` se lee de «Carga de entrada» («Normalizar entrada» no lo emite). La pieza devuelve una copia del flujo.
    if (FICHA && !prueba) {
      flujo = injertarFichaDelAnuncio(flujo, {
        antes: '¿Bajar medio?',
        salida: 1,
        despues: 'Decidir turno',
        expresionId: "={{ (() => { const m = ($('Carga de entrada').first().json.messages || [])[0] || {}; const r = m.referral || {}; const sigue = $('Puerta del turno').first().json.ruta === 'sigue'; return sigue && $('Config base').first().json.fichaDelAnuncio === true && r.source_type === 'ad' ? $('Normalizar entrada').first().json.anuncioId : ''; })() }}",
        credencial: FICHA.credencial,
        posicion: FICHA.posicion,
      });
    }
    // El mapa de columnas del tenant (dato, no código) dentro de los nodos del módulo y los rangos de lectura de los nodos de Google.
    if (CRM) injertarCrm(flujo, datos.crm);
    // Opción `modelo`: «Conversar con el modelo» pasa a Claude con la cadena común del core (+2 nodos); el Code final conserva el nombre y la forma de la respuesta de Gemini.
    aplicarModeloDeVenta(flujo, MODELO, prueba ? 'prueba' : 'produccion');
    // Opción `controlDeRespaldo` (25/12/2026): solo con el dato del comercio en "true". Ausente o con otro valor, el flujo queda igual (+0 nodos).
    if (CONTROL && datos.configBase.controlDeRespaldo === 'true') injertarControlDeRespaldo(flujo, opcionesDelControl(prueba ? 'prueba' : 'produccion'));
    // La protección de la conversación, encendida en los datos del comercio, revisa también lo que contesta el código. Apagada (lo de hoy), el flujo queda igual (+0 nodos).
    if (MODELO && protegeEnFicha(((flujo.nodes.find((n) => n.name === 'Config base') || {}).parameters.assignments.assignments.find((x) => x.name === 'ficha') || {}).value)) injertarRevisionDeTexto(flujo, opcionesDelModeloClaude(MODELO, prueba ? 'prueba' : 'produccion'));
    if (!sinMarcas(flujo, false)) throw new Error(`${donde}: quedó una marca @@ sin reemplazar`);
    return JSON.stringify(flujo, null, 2) + '\n';
  }

  /**
   * Arma (o verifica) las dos variantes. Devuelve un resultado por archivo. Lanza ante un dato inválido o una guardia violada en lo armado.
   *   opciones: { carpeta, datos (ruta), verificar, tope, origenReceptor }   (`tope` y `origenReceptor` son para las pruebas)
   */
  function construir({ carpeta = CARPETA, datos: rutaDatos = ARCHIVO_DE_DATOS, verificar = false, tope, origenReceptor } = {}) {
    const datos = cargarDatos(rutaDatos);
    const proyecto = leerProyecto(carpeta, CONFIG, tope ? { tope } : {});
    const origen = origenReceptor ?? leerReceptorDeOrigen();
    return proyecto.variantes.map((v) => {
      const texto = armar(proyecto, datos, v, origen);
      const variante = v.archivo === FLUJO_PRUEBA ? 'prueba' : 'produccion';
      const armado = JSON.parse(texto);
      const propios = [...guardias(variante, armado, { mapaCrm: datos.crm, credencialIngesta: datos.credenciales.ingesta }), ...(variante === 'produccion' ? hallazgosDelReceptor(armado, datos, origen) : [])];
      if (propios.length) throw new Error(`${v.archivo}: ${propios.join('; ')}`);
      const ruta = join(carpeta, v.archivo);
      const actual = leerSiExiste(ruta, v.archivo);
      // …y el archivo VERSIONADO tampoco las viola (aunque alguien lo haya tocado a mano).
      let versionado = [];
      if (actual !== null) {
        try {
          const j = JSON.parse(actual);
          versionado = [...guardias(variante, j, { mapaCrm: datos.crm, credencialIngesta: datos.credenciales.ingesta }), ...(variante === 'produccion' ? hallazgosDelReceptor(j, datos, origen) : [])];
        } catch (x) { versionado = ['no es un JSON válido']; }
      }
      if (!verificar) escribirSinSeguirEnlaces(ruta, texto, v.archivo);
      return { archivo: v.archivo, nodos: armado.nodes.length, existia: actual !== null, alDia: actual === texto, versionado };
    });
  }

  /**
   * Opción `local`. Arma los JSON LOCALES (`<flujo>.local.json` y `<flujo>.prueba.local.json`) con los datos locales sustituidos. NUNCA toca los versionados y escribe solo
   * con el sufijo `.local.json` (ignorado por git), con permisos 600 (siempre archivos nuevos: se reemplaza el viejo). Arma y pasa las MISMAS guardias de las DOS variantes ANTES de escribir
   * ninguna: si una falla, no se escribe nada. Devuelve, por archivo, los nodos y (igual en los dos) los marcadores que quedaron en lo armado.
   *   opciones: { carpeta (de dónde se lee el proyecto), salida (dónde se escribe; por defecto `carpeta`), datosLocal (ruta), versionados (ruta), tope, origenReceptor }
   */
  function construirLocal({ carpeta = CARPETA, salida = carpeta, datosLocal, versionados = ARCHIVO_DE_DATOS, tope, origenReceptor } = {}) {
    const datos = cargarDatosLocal(datosLocal, versionados);
    const proyecto = leerProyecto(carpeta, CONFIG, tope ? { tope } : {});
    const origen = origenReceptor ?? leerReceptorDeOrigen();
    const armados = proyecto.variantes.map((v) => {
      const texto = armar(proyecto, datos, v, origen);
      const variante = v.archivo === FLUJO_PRUEBA ? 'prueba' : 'produccion';
      const armado = JSON.parse(texto);
      const propios = [...guardias(variante, armado, { mapaCrm: datos.crm, credencialIngesta: datos.credenciales.ingesta }), ...(variante === 'produccion' ? hallazgosDelReceptor(armado, datos, origen) : [])];
      if (propios.length) throw new Error(`${v.archivo}: ${propios.join('; ')}`);
      return { texto, armado, archivo: nombreLocal(v.archivo) };
    });
    const pendientes = marcadoresDeLoArmado(armados.map((x) => x.armado), versionados);
    // Recién aquí, con las dos variantes ya armadas y aprobadas por las guardias, se escribe. Permisos 600: llevan la ruta del receptor, que es una URL de capacidad.
    for (const x of armados) escribirLocalNuevo(join(salida, x.archivo), x.texto, x.archivo);
    return armados.map((x) => ({ archivo: x.archivo, nodos: x.armado.nodes.length, pendientes }));
  }

  /**
   * Opción `fichaDelAnuncio`, solo para `--publicable`: el flujo ya preparado trae la base real del relé y la credencial con su alias. Devuelve una COPIA con «Ficha del anuncio» vuelta a la forma versionada
   * (marcador y credencial declarada) para que las guardias de lo armado la juzguen; cualquier otra forma queda como está y la guardia la rechaza. Sin la opción devuelve el mismo flujo.
   * La base solo se canoniza si es EXACTAMENTE una de `basesPermitidas` («esquema://host[:puerto]», la lista de `RELE_BASES_PERMITIDAS`, que no vive en el repositorio): la llave del relé
   * también permite enviar por la línea del comercio, así que una base que nadie declaró (o ninguna lista) queda como está y la guardia la rechaza.
   * PARA `--publicable` LA VARIABLE SE EXPORTA EN EL ENTORNO: aquí se lee solo del entorno del proceso y no del `.env` del cliente, al que `scripts/preparar-import.sh` sí da prioridad al preparar el JSON.
   */
  function conFichaCanonica(flujo, basesPermitidas) {
    if (FICHA === null) return flujo;
    const bases = (Array.isArray(basesPermitidas) ? basesPermitidas : []).map((b) => String(b).trim().toLowerCase()).filter((b) => b !== '');
    const copia = structuredClone(flujo);
    for (const n of (Array.isArray(copia && copia.nodes) ? copia.nodes : [])) {
      if (!n || n.name !== NODO_FICHA) continue;
      const url = /^=(https?:\/\/[A-Za-z0-9.-]+(?::\d{1,5})?)(\/v1\/envio\/anuncios\/\{\{ [\s\S]+ \}\})$/.exec(String((n.parameters || {}).url || ''));
      if (url && bases.includes(url[1].toLowerCase())) n.parameters.url = `=${MARCADOR_URL}${url[2]}`;
      const cred = (n.credentials || {}).httpHeaderAuth;
      const nombreCred = String((cred || {}).name || '');
      if (nombreCred.startsWith(PREFIJO_CREDENCIAL) && nombreCred.slice(PREFIJO_CREDENCIAL.length).trim() !== '' && FICHA.credencial.includes('REEMPLAZAR_')) cred.name = FICHA.credencial;
    }
    return copia;
  }

  // ----------------------------------------------------------------- línea de comandos
  /** `--verificar` | `--publicable [--flujo <json>] [--datos <json>]` | sin argumentos (escribe). Termina el proceso con su código de salida. */
  function lineaDeComandos(args = process.argv.slice(2)) {
    if (args.includes('--publicable')) {
      // --publicable [--flujo <json>] [--datos <json>]: solo lee. Sale 0 si se puede publicar, 1 si no, 2 si los argumentos están mal.
      const OPCIONES_CLI = ['--flujo', '--datos'];
      const opcion = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
      const resto = args.filter((a, i) => a !== '--publicable' && !OPCIONES_CLI.includes(a) && !OPCIONES_CLI.includes(args[i - 1]));
      if (resto.length || args.includes('--verificar') || OPCIONES_CLI.some((n) => args.includes(n) && !opcion(n))) {
        console.error('✗ uso: construir.mjs --publicable [--flujo <json>] [--datos <json>]'); process.exit(2);
      }
      // Un SyntaxError puede traer un fragmento del archivo: mensaje fijo, sin contenido.
      const leerJson = (ruta, que) => {
        const t = leerSiExiste(ruta, que);
        if (t === null) throw new Error(`no existe ${que}`);
        try { return JSON.parse(t); } catch { throw new Error(`JSON inválido en ${que}`); }
      };
      try {
        const flujoJson = leerJson(opcion('--flujo') || join(CARPETA, FLUJO_PRODUCCION), 'el flujo');
        const rutaDatos = opcion('--datos');
        // Con la opción `local`, `--datos <archivo>.local.json` lleva los valores locales, y el JSON que se publica pasa además las MISMAS guardias de lo armado: un JSON local editado a mano
        // (otra URL del verificador, `onError`/`continueOnFail`, un `wabaIdEsperado` como expresión) no pasa. La variante sale de «Entrada de prueba» (solo la de prueba la tiene). La comparación de la entrada
        // del receptor con su origen necesita los datos con los que se armó (`--datos <archivo>.local.json`) o el flujo versionado con los datos versionados; sin ellos solo corren las guardias.
        const datosLocales = LOCAL !== null && rutaDatos !== undefined && rutaDatos.endsWith(SUFIJO_LOCAL);
        const datos = datosLocales ? cargarDatosLocal(rutaDatos) : cargarDatos(rutaDatos || ARCHIVO_DE_DATOS);
        const hallazgos = guardiaDePublicacion({ flujo: flujoJson, datos });
        if (LOCAL) {
          const variante = Array.isArray(flujoJson && flujoJson.nodes) && flujoJson.nodes.some((n) => n && n.name === NODO_PRUEBA) ? 'prueba' : 'produccion';
          hallazgos.push(...guardias(variante, conFichaCanonica(flujoJson, String(process.env.RELE_BASES_PERMITIDAS || '').split(',')), { mapaCrm: datos.crm, credencialIngesta: datos.credenciales.ingesta, rutaCarritoSustituida: true, errorWorkflowResuelto: true }));
          if (variante === 'produccion' && (datosLocales || !opcion('--flujo'))) hallazgos.push(...hallazgosDelReceptor(flujoJson, datos));
        }
        if (hallazgos.length) {
          console.error(`✗ El flujo de ${nombreComercio} NO se puede publicar todavía:`);
          for (const x of hallazgos) console.error(`  - ${x}`);
          process.exit(1);
        }
        console.log(`✓ Completo, sin marcadores REEMPLAZAR_*, con la plantilla del aviso APPROVED y ${PUBLICACION.leyendaDeclarado || 'el umbral de envío gratis'} declarado: se puede publicar (con el «sí» de Andres por acción).`);
        process.exit(0);
      } catch (e) {
        console.error(e instanceof SyntaxError ? '✗ JSON inválido' : `✗ ${e instanceof Error ? e.message : String(e)}`);
        process.exit(1);
      }
    }
    if (LOCAL && args.includes('--local')) {
      // --local --datos <archivo>.local.json [--salida <directorio>]: arma los JSON locales (ignorados por git). No imprime ningún valor, solo nodos y marcadores pendientes.
      const valorDe = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
      const OPC = ['--datos', '--salida'];
      const resto = args.filter((a, k) => a !== '--local' && !OPC.includes(a) && !OPC.includes(args[k - 1]));
      const malo = (n) => args.includes(n) && (!valorDe(n) || valorDe(n).startsWith('--'));
      if (!args.includes('--datos') || malo('--datos') || malo('--salida') || resto.length) { console.error('✗ uso: construir.mjs --local --datos <archivo>.local.json [--salida <directorio>]'); process.exit(2); }
      try {
        const resultado = construirLocal({ datosLocal: valorDe('--datos'), ...(valorDe('--salida') ? { salida: valorDe('--salida') } : {}) });
        for (const r of resultado) console.log(`✓ ${r.archivo} escrito (${r.nodos} nodos, local: no se versiona)`);
        const pend = resultado[0].pendientes;
        console.log(pend.length ? `! Quedan ${pend.length} marcadores sin sustituir en lo armado (${pend.join(', ')}): --publicable los exigirá.` : '✓ Sin marcadores pendientes en lo armado.');
        process.exit(0);
      } catch (e) {
        console.error(`✗ ${e instanceof Error ? e.message : String(e)}`);
        process.exit(1);
      }
    }
    const desconocidos = args.filter((a) => a !== '--verificar');
    if (desconocidos.length) { console.error(`✗ argumento desconocido: ${desconocidos.join(' ').slice(0, 60)}. ${LOCAL ? 'Solo existen --verificar, --publicable y --local --datos <archivo>.local.json [--salida <directorio>]' : 'Solo existen --verificar y --publicable'}; sin argumentos escribe los JSON.`); process.exit(2); }
    const verificar = args.includes('--verificar');
    try {
      let difiere = false;
      for (const r of construir({ verificar })) {
        if (!verificar) { console.log(`✓ ${r.archivo} escrito (${r.nodos} nodos)`); continue; }
        if (r.versionado.length) { difiere = true; console.error(`✗ ${r.archivo} ${r.versionado.join('; ')}`); }
        else if (!r.alDia) { difiere = true; console.error(`✗ ${r.archivo} ${r.existia ? 'difiere de lo que arma la plantilla' : 'no existe'}: corra «node construir.mjs»`); }
        else console.log(`✓ ${r.archivo} al día (${r.nodos} nodos)`);
      }
      process.exit(difiere ? 1 : 0);
    } catch (e) {
      console.error(`✗ ${e instanceof Error ? e.message : String(e)}`);
      process.exit(1);
    }
  }

  return { CONFIG, cargarDatos, cargarDatosLocal, marcadoresDeLoArmado, reemplazarTextos, leerReceptorDeOrigen, hallazgosDelReceptor, anfitrionPermitido, guardias, conFichaCanonica, guardiaDePublicacion, armar, construir, construirLocal, lineaDeComandos };
}

/** Quien ejecuta el archivo como programa (no importado): lo usa el construir.mjs de cada negocio. */
export const esProgramaPrincipal = (urlDelModulo) => Boolean(process.argv[1]) && urlDelModulo === pathToFileURL(process.argv[1]).href;
