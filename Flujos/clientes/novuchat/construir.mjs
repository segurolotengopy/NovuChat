#!/usr/bin/env node
/**
 * =============================================================================
 * construir.mjs — arma los JSON de «Chat NovuChat v2 (Kenji)» desde la plantilla y los datos propios
 * =============================================================================
 *
 *   node construir.mjs               escribe chat-novuchat.novuchat.json, chat-novuchat.prueba.json y chat-novuchat.ensayo-demo-a.json
 *   node construir.mjs --verificar   no escribe: sale 1 si un JSON versionado difiere de lo que se arma, si viola una guardia o si hay un JSON sin archivo de datos (huérfano)
 *   (NUNCA con --help ni --ayuda: cualquier argumento que no sea --verificar escribe los JSON)
 *
 * QUÉ HACE. `flujo.plantilla.json` es el flujo sin el código y sin los datos. Este archivo NO arma el código de los nodos: lo hace el armador genérico
 * `../../src/core/sin-agente/construir.mjs` (importado), con el config de `CONFIG_BASE` (librería `src/lib/chat.js`, comunes `src/nodos/_comun.js` y los paquetes `mensajes` y `filtro`,
 * en una marca como `"jsCode": "@@todo+mensajes+filtro:nodos/armar-mensajes.js"`). Lo propio de este archivo:
 *
 *   - `@@dato:a.b.c@@` (en cualquier texto de la plantilla) por ese dato; `@@cred:trigger|ingesta|graph|planilla|entradaPrueba` (nombre de credencial) por el del archivo de datos;
 *   - «Config base» se llena con `configBase` (texto, número o booleano);
 *   - LA INYECCIÓN: la línea `const CH_DATOS = null; // @@datos` (en «Config del negocio») se reemplaza por `datos.datos` (las instrucciones del documento comercial, los rubros, los cierres
 *     exactos, los respaldos, los textos fijos y el modelo) como literal JS. Tiene que aparecer EXACTAMENTE una vez en todo el flujo;
 *   - las VALIDACIONES de los datos (cada error nombra el campo) y las GUARDIAS de lo armado.
 *
 * LOS DATOS son `admin/scripts/datos/chat-novuchat/<archivo>.json` (zona Tenants: solo marcadores `REEMPLAZAR_*` para los identificadores, nunca un token, un teléfono, una ruta de webhook ni
 * un id de planilla reales). UNA SALIDA POR ARCHIVO: `novuchat.json` → `chat-novuchat.novuchat.json` (con «WhatsApp Trigger»); `ensayo.json` → `chat-novuchat.prueba.json` (con «Entrada de
 * prueba», sin «WhatsApp Trigger»: activar un disparador de WhatsApp en n8n registra el webhook en Meta y se lo quita al flujo vivo); `ensayo-demo-a.json` → `chat-novuchat.ensayo-demo-a.json` (con «WhatsApp Trigger», que la herramienta cambia por el del Demo A; miniCRM contra una hoja de prueba; nunca se publica como flujo de un cliente).
 *
 * Node sin dependencias. No lee ningún .env ni llama a la red.
 */
import { closeSync, constants, openSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { contarDeclaraciones, hallazgosDelCodigo, TEXTOS as TEXTOS_GUARDA } from './guarda-ast.mjs';
const TEXTO_NO_ANALIZABLE = TEXTOS_GUARDA.noAnalizable;
import { armarVariante, leerProyecto } from '../../src/core/sin-agente/construir.mjs';
import { hallazgosDelGuardado, injertarGuardado, URL_DESCARGA_GUARDADO } from '../../src/core/sin-agente/guardado.mjs';
import { hallazgosDelIndicador, injertarIndicador } from '../../src/core/indicador/indicador-escritura.mjs';
import { ANFITRION_ANTHROPIC, esModeloClaude, hallazgosDelModelo, ID_DE_MODELO, injertarModeloClaude } from '../../src/core/modelo/modelo.mjs';
import { textosDeHallazgos as hallazgosDeExpresionesN8n } from '../../src/core/sin-agente/expresiones.mjs';
// LA CADENA DE ENVÍO ES COMÚN (no se copia): se injerta desde `Flujos/src/core/sin-agente/envio.mjs` (enviar, respaldo en texto, reporte saliente).
import { injertar } from '../../src/core/sin-agente/envio.mjs';
// LA FICHA DEL ANUNCIO ES DEL MÓDULO `campanas` (no se copia): sus dos nodos se injertan y su lógica (`fa*`) se incluye desde la fuente común.
import { hallazgosDeLaFicha, injertarFichaDelAnuncio, MARCADOR_URL, NODO_FICHA, PREFIJO_CREDENCIAL, RUTA } from '../../src/modulos/campanas/ficha-del-anuncio.mjs';
// EL miniCRM ES UN MÓDULO (no se copia): los paquetes `crm-prospecto` y `crm-decidir`, y el injerto del mapa de columnas del tenant (dato `crm`).
import { injertarCrm, rutasPaquetesCrm, validarMapaCrm } from '../../src/modulos/crm/construir-crm.mjs';

export const AQUI = dirname(fileURLToPath(import.meta.url));
export const DATOS = join(AQUI, '../../../admin/scripts/datos/chat-novuchat');
const RUTA_ADAPTADOR_CRM = join(AQUI, '..', '..', 'src', 'modulos', 'captacion', 'crm-captacion.js');

/** El config del armador genérico, sin las variantes (esas salen de los archivos de datos). */
export const CONFIG_BASE = {
  plantilla: 'flujo.plantilla.json',
  raiz: '../..',
  librerias: ['src/lib/chat.js'],
  comun: ['src/nodos/_comun.js', 'src/nodos/_registro.js'],
  paquetes: {
    mensajes: ['../../src/core/sin-agente/mensajes.js'],
    filtro: ['../../src/core/texto/filtro-redaccion.js'],
    tipeo: ['../../src/core/texto/tipeo.js'],
    // La baja por texto es una pieza COMÚN (se incluye byte a byte): `BJ_BAJA`, `bjPlegar`, `bjPideBaja`, `bjTextoBaja`.
    baja: ['../../src/core/conversacion/baja.js'],
    'ficha-anuncio': ['../../src/modulos/campanas/ficha-del-anuncio.js'],
    // «Asistente virtual con IA» en el primer mensaje (pieza común del core): lo usa `chLista` aunque el saludo sea un dato del negocio.
    identidad: ['../../src/core/texto/identidad.js'],
    // Los PÁRRAFOS (Estándar 3.1, pieza común `parrafos.js`: `ctParrafos`, una idea por párrafo, máximo 2 oraciones, separados por línea en blanco): se INCLUYE byte a byte; la aplica «Armar mensajes» al texto de todo mensaje al cliente.
    parrafos: ['../../src/core/texto/parrafos.js'],
    // La NEGATIVA SIN RESPALDO (pieza común `negativa-sin-respaldo.js`, 10/12/2026): se INCLUYE byte a byte; la aplica «Armar mensajes» a la respuesta libre del modelo, con el dato opcional `datos.negativaSinRespaldo`.
    negativa: ['../../src/core/texto/negativa-sin-respaldo.js'],
    // El estado de la conversación en el servidor es un MÓDULO COMÚN (PR-4a0): se INCLUYE, no se copia. Sus parámetros (`SS_CONFIG`) los declara `src/nodos/_registro.js`.
    sesion: ['../../src/core/sin-agente/sesion.js'],
    // B4 (08/12/2026): tres nodos son VARIANTES DECLARADAS o piezas de core, INCLUIDAS tal cual con `@@<modo><+paquetes>><paquete>` (el nodo armado TERMINA en el archivo de core; lo reconoce M4):
    // «Carga de entrada» es la de core (`sin-agente/turno/`), «Config del negocio» y «Puerta del turno» las del chat (`sin-agente/chat/`). `chat-datos` es la línea del dato que se inyecta (`MARCA_DATOS`), delante de la variante.
    'turno-carga': ['../../src/core/sin-agente/turno/carga-de-entrada.js'],
    'chat-datos': ['src/nodos/_datos.js'],
    'chat-config': ['../../src/core/sin-agente/chat/config-del-negocio.js'],
    'chat-puerta': ['../../src/core/sin-agente/chat/puerta-del-turno.js'],
    // Reclamo 62: la relectura antes de agregar una fila (crm.js + su nodo). Solo el chat la usa por ahora; el resto de los flujos no cambia.
    'crm-releer': ['../../src/modulos/crm/crm.js', relative(AQUI, RUTA_ADAPTADOR_CRM), '../../src/modulos/crm/nodo-releer-antes-de-agregar.js'], // (el MISMO adaptador que «Decidir fila»)
    ...Object.fromEntries(Object.entries(rutasPaquetesCrm(RUTA_ADAPTADOR_CRM)).map(([k, rutas]) => [k, rutas.map((r) => relative(AQUI, r))])),
  },
};

export const MARCA_DATOS = 'const CH_DATOS = null; // @@datos';
const NODO_TRIGGER = 'WhatsApp Trigger';
const NODO_PRUEBA = 'Entrada de prueba';

// ----------------------------------------------------------------- lectura y escritura sin seguir enlaces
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

// ----------------------------------------------------------------- los datos
const esEnsayo = (archivo) => /^ensayo[\w-]*\.json$/.test(archivo);
/** `novuchat.json` → `chat-novuchat.novuchat.json`; `ensayo.json` → `chat-novuchat.prueba.json`; `ensayo-demo-a.json` → `chat-novuchat.ensayo-demo-a.json`. */
// ALERTA DE «ENVÍO INCIERTO» (M6, `settings.errorWorkflow`): SOLO la salida de producción lleva el marcador EXACTO, que `publicar-flujo.sh` y `preparar-import.sh` resuelven por el nombre
// «NovuChat — Error de envío incierto» y FALLAN si no existe. Es un ajuste: 0 nodos y 0 mensajes por conversación (corre solo cuando una ejecución falla). La prueba y el ensayo no lo llevan.
const MARCADOR_ERROR_WORKFLOW = 'REEMPLAZAR_ID_ERROR_WORKFLOW';
const llevaErrorWorkflow = (destino) => destino === 'chat-novuchat.novuchat.json';
export const salidaDe = (archivo) => (archivo === 'ensayo.json' ? 'chat-novuchat.prueba.json' : `chat-novuchat.${archivo.replace(/\.json$/, '')}.json`);
export const archivosDeDatos = (dir = DATOS) => readdirSync(dir).filter((f) => f.endsWith('.json')).sort();

/** Lee un archivo de datos y resuelve `hereda` (un nombre de archivo, nunca una ruta; sin vueltas). */
export function cargarDatos(archivo, dir = DATOS, pila = []) {
  if (pila.includes(archivo)) throw new Error(`${archivo}: «hereda» da una vuelta`);
  const texto = leerSiExiste(join(dir, archivo), archivo);
  if (texto === null) throw new Error(`${archivo}: no existe en ${dir}`);
  let d;
  try { d = JSON.parse(texto); } catch (e) { throw new Error(`${archivo}: no es un JSON válido`); }
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error(`${archivo}: tiene que ser un objeto`);
  if (d.hereda === undefined) return d;
  if (typeof d.hereda !== 'string' || !/^[a-z0-9-]+$/.test(d.hereda)) throw new Error(`${archivo}: «hereda» no es un nombre válido (solo a-z, 0-9 y guion)`);
  if (!resolve(dir, `${d.hereda}.json`).startsWith(resolve(dir) + sep)) throw new Error(`${archivo}: «hereda» sale de la carpeta de datos`);
  const base = cargarDatos(`${d.hereda}.json`, dir, [...pila, archivo]);
  const { hereda, ...propio } = d;
  return {
    ...base, ...propio,
    credenciales: { ...base.credenciales, ...(propio.credenciales || {}) },
    configBase: { ...base.configBase, ...(propio.configBase || {}) },
  };
}

// ----------------------------------------------------------------- las expresiones de la librería (UNA fuente: `src/lib/chat.js`)
const FUENTE = leerSiExiste(join(AQUI, 'src/lib/chat.js'), 'src/lib/chat.js') || '';
// El módulo común del estado de la conversación (PR-4a0): los nodos lo INCLUYEN tal cual; la guardia compara con esta fuente.
const FUENTE_SESION = leerSiExiste(join(AQUI, '../../src/core/sin-agente/sesion.js'), 'Flujos/src/core/sin-agente/sesion.js') || '';
// (`_registro.js`, propio del chat y presente en todo nodo, llama a `ssResultadoDeCompromiso` dentro de una función: eso no cuenta como usar el módulo)
const FUENTE_REGISTRO = leerSiExiste(join(AQUI, 'src/nodos/_registro.js'), 'src/nodos/_registro.js') || '';
function regexDeLaLibreria(nombre) {
  const m = new RegExp(`^const ${nombre} = \\/(.+)\\/([a-z]*);`, 'm').exec(FUENTE);
  if (!m) throw new Error(`src/lib/chat.js: no se encontró la línea «const ${nombre} = /…/;»`);
  return new RegExp(m[1], m[2]);
}
const PROMESA = regexDeLaLibreria('CH_PROMESA_DEL_MODELO');
const OFERTA = regexDeLaLibreria('CH_OFERTA_DEL_MODELO');
const YO = regexDeLaLibreria('CH_YO_DEL_MODELO');
const ENLACE = regexDeLaLibreria('CH_ENLACE');
const ACREDITA_MODELO = regexDeLaLibreria('CH_ACREDITA_MODELO');
const SISTEMA_CONOCIDO = regexDeLaLibreria('CH_SISTEMA_CONOCIDO');
const CIFRA_DE_CONSUMO = regexDeLaLibreria('CH_CIFRA_DE_CONSUMO');
const BLOQUEO_COMUN = regexDeLaLibreria('CH_BLOQUEO_COMUN');
const NOMBRE_DE_PERSONA = regexDeLaLibreria('CH_NOMBRE_DE_PERSONA');
export const PRECIO = regexDeLaLibreria('CH_PRECIO');
// Contexto aislado (node:vm), sin los globales de Node: igual que el Code de n8n.
const LIB = runInNewContext(`${FUENTE}\n({ chSistemaAjeno, chContar, chNorm, chSinNombrar })`, {});
const CONTROLES = /[\u0000-\u001f\u007f\u2028\u2029]/;
const INVISIBLES = /[\u0080-\u009f\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/;
// Lo que NINGÚN texto que ve el cliente puede decir (decisión de Andres, 09/10/2026): que alguien «se comunique», «contacte» o «llame», ni una llamada o una hora.
const CONTACTO_PROHIBIDO = /\b(?:se )?comuniqu(?:e|en|a|an|ara|aran|amos)\b|\bcontact(?:e|en|a|ara|aran|amos|ar[eé]|arte|arlo|arla)\b|\bllam(?:ada|adas|ar|are|aremos|amos|ara|aran|en|ame|enme)\b|\bte escrib(?:e|ir[aá]|iremos|iran)\b/;

// ----------------------------------------------------------------- validaciones (cada error nombra el campo)
const o = (re) => new RegExp(`^(${re.source}|REEMPLAZAR_[A-Z0-9_]+)$`);
const FORMAS_CONFIG = {
  waGraphVersion: /^v\d{1,2}\.\d{1,2}$/,
  phoneNumberIdEsperado: o(/\d{6,25}/),
  numeroRecepcion: o(/\d{6,20}/),
  plantillaAviso: /^[a-z0-9_]{1,64}$/,
  idiomaPlantillaAviso: /^[a-z]{2}(_[A-Z]{2})?$/,
  // Vacío solo para el ensayo (S7): sin planilla, la prueba no puede escribir en la de nadie.
  planillaProspectosId: o(/[A-Za-z0-9_-]{25,100}|/),
  prefijosPermitidos: /^\d{1,4}(,\d{1,4})*$/,
  nivelEmojis: /^(ninguno|pocos|muchos)$/,
  telefonosDePrueba: o(/\d{6,20}(,\d{6,20})*/),
};
const CAMPOS_CONFIG = ['waGraphVersion', 'phoneNumberIdEsperado', 'numeroRecepcion', 'nombreNegocio', 'plantillaAviso', 'idiomaPlantillaAviso', 'planillaProspectosId',
  'planillaProspectosHoja', 'prefijosPermitidos', 'nivelEmojis', 'mensajeComercioSuspendido'];
// LA FICHA SE LEE ANTES de registrar el evento: su tope tiene que ser MENOR que la espera de la ráfaga (`CH_ESPERA_SEG`, 2,5 s); con más, un segundo mensaje se responde aparte.
export const TIMEOUT_FICHA_DEL_CHAT_MS = 2000;
const CREDENCIALES = ['trigger', 'ingesta', 'graph', 'planilla', 'rele'];
const ID_RUBRO = /^[a-z0-9_-]{1,40}$/;
const CIERRE_RUBRO_EXACTO = '¿Te gustaría ver nuestros planes? 🤝'; // (el equipo ya no se ofrece junto a «Ver planes»: solo cuando hace falta o se acabaron las preguntas; decisión de Andres del 11/10)
const CIERRE_PRECIOS_EXACTO = '¿Te gustaría hablar con alguien de nuestro equipo para evaluar juntos qué plan es el ideal para empezar? 🤝';
const MARCADORES = ['asistente', 'negocio', 'cierreRubro', 'cierrePrecios', 'cierreEquipo'];
const CLAVES_INSTRUCCIONES = ['rol', 'tono', 'rubros', 'cierreRubro', 'otros', 'precios', 'limites', 'restricciones', 'ambiguedad', 'abierta', 'salida', 'seguridad'];
const CLAVES_CIERRES = ['rubro', 'precios', 'equipo', 'costoMeta', 'integracion'];
const CLAVES_RESPUESTAS = ['consumo', 'banco', 'costoMeta', 'integracion', 'descuento', 'disponibilidad', 'numeroActual', 'coexistencia'];
const CLAVES_RESPALDOS = ['multiple', 'otroElegido', 'otroLibre', 'fuera', 'equipo', 'generico', 'identidad', 'cortesia', 'datosAmbos', 'datosSoloNombre', 'datosSoloEmpresa', 'datosNinguno', 'empresa', 'complemento', 'noDocumentado', 'sinDato', 'reintento'];
const CLAVES_TEXTOS = ['saludo', 'listaBoton', 'listaTitulo', 'planesIntro', 'planesIntroRepite', 'planesIntroTopes', 'planesSinPrecios', 'traspasoConPregunta', 'traspasoSinPregunta',
  'traspasoRepite', 'traspasoSinRecepcion', 'recepcion', 'botonTraspaso', 'saludoWa', 'estadoAviso', 'falla', 'medioIlegible', 'invitaOtroRubro', 'invitaRubro', 'listaPedida', 'planesAgotado', 'planesPideDatos', 'campanaSi', 'campanaNo', 'campanaNoSinConfirmar'];
const DESCARTES = ['numero_equivocado', 'vende_o_busca_trabajo', 'sin_negocio', 'spam_o_prueba'];

// EL ENSAYO EN EL DEMO A (`ensayo-demo-a.json` → `chat-novuchat.ensayo-demo-a.json`): el mismo flujo, con el miniCRM CONECTADO, pero contra una HOJA DE PRUEBA y con los marcadores PROPIOS del ensayo.
// Es un archivo de ensayo y nunca producción: los marcadores y la credencial de hoja de abajo solo pueden estar ahí, y ahí no puede quedar ninguno de producción (ni heredado).
export const DATOS_ENSAYO_DEMO_A = 'ensayo-demo-a.json';
export const SALIDA_ENSAYO_DEMO_A = 'chat-novuchat.ensayo-demo-a.json';
export const CRED_PLANILLA_ENSAYO = 'Google Sheets miniCRM (crm-ensayo-chat)';
const MARCADOR_PLANILLA_ENSAYO = { planillaProspectosId: 'REEMPLAZAR_PLANILLA_ENSAYO_ID', planillaProspectosHoja: 'REEMPLAZAR_PLANILLA_ENSAYO_HOJA' };
// Los cuatro marcadores EXACTOS del ensayo (la hoja de prueba, el teléfono de quien prueba y el phone id del Demo A): ni otro marcador ni un valor literal.
const MARCADORES_EXACTOS_ENSAYO = { ...MARCADOR_PLANILLA_ENSAYO, numeroRecepcion: 'REEMPLAZAR_NUMERO_AVISO_ENSAYO', phoneNumberIdEsperado: 'REEMPLAZAR_PHONE_NUMBER_ID' };
// Credenciales del Demo A: solo el ensayo en el Demo A puede nombrarlas; en cualquier otra salida son un hallazgo.
const CREDENCIALES_DEL_DEMO_A = ['WhatsApp OAuth account', 'Cierres NovuChat A (auto)', 'Graph WhatsApp Demo A (Bearer)'];
// Marcadores del ensayo (el aviso al teléfono de quien prueba, la hoja de prueba y el phone id del Demo A, sin sufijo de cliente).
const ES_MARCADOR_DE_ENSAYO = /REEMPLAZAR_(?:PLANILLA_ENSAYO_[A-Z0-9_]+|NUMERO_AVISO_ENSAYO|PHONE_NUMBER_ID(?![A-Z0-9_]))/;
// Marcadores de PRODUCCIÓN de la hoja de prospectos de NovuChat y de su número: nunca en el ensayo.
const ES_MARCADOR_DE_PRODUCCION = /REEMPLAZAR_(?:PLANILLA_PROSPECTOS_[A-Z0-9_]+|PHONE_NUMBER_ID_[A-Z0-9_]+|NUMERO_RECEPCION_[A-Z0-9_]+)/;

/** Lo que un texto que VE EL CLIENTE no puede tener. Devuelve el motivo o ''. `libre`: textos que sí pueden tener cifras o una pregunta (los valida el llamador). */
function errorDeTextoDelCliente(v, opc = {}) {
  if (typeof v !== 'string' || v.trim() === '') return 'tiene que ser un texto no vacío';
  if (INVISIBLES.test(v)) return 'trae un carácter invisible o de control';
  if (/\{\{|<|>|REEMPLAZAR_|@@/.test(v)) return 'trae «{{», «<», «>», «@@» o un marcador REEMPLAZAR_';
  if (ENLACE.test(v)) return 'trae un enlace o un dominio';
  const n = LIB.chSinNombrar(LIB.chNorm(v));
  if (CONTACTO_PROHIBIDO.test(n)) return 'promete o menciona que alguien se comunica, contacta o llama: siempre «hablar con alguien de nuestro equipo» con el botón';
  if (PROMESA.test(n)) return 'promete que alguien llamará, escribirá o responderá («solo se ofrece lo que se cumple»)';
  if (NOMBRE_DE_PERSONA.test(n)) return 'nombra a una persona del equipo: se dice «alguien de nuestro equipo»';
  if (OFERTA.test(n) || /%|\bgratis\b|\bdescuento/.test(n)) return 'trae una oferta, un regalo, una rebaja, un descuento o un porcentaje';
  // El complemento de los planes (R6) trae a propósito la moneda, los tamaños de agendas y de catálogo y las categorías «ERP, CRM»: se revisa aparte.
  if (opc.complemento === true) {
    if (/\d+\s+(?:conversaciones?|mensajes?|interacciones?|respuestas?|chats?)\b|\bilimitad|\bsin (?:ningun )?(?:limite|tope)|\bgratis\b|\bgratuit/.test(n)) return 'trae una cifra de consumo, «ilimitado», «sin límite» o una gratuidad (§5)';
    return '';
  }
  if (BLOQUEO_COMUN.test(n)) return 'trae una gratuidad, una garantía, que no hay límites, una moneda o la minimización de un costo';
  if (CIFRA_DE_CONSUMO.test(n)) return 'trae una cifra de consumo o de capacidad: los topes los muestra la imagen de planes';
  if (opc.sinAcredita !== true && ACREDITA_MODELO.test(n)) return 'afirma que el servicio valida, verifica o acredita pagos o que consulta al banco';
  if (SISTEMA_CONOCIDO.test(n) || LIB.chSistemaAjeno(v.replace(/(WhatsApp Business) \(la API\)(?= y, con la conexión que usamos hoy)/g, '$1').replace(/(WhatsApp Business y) la API(?= conviven, con limitaciones)/g, '$1'), ['NovuChat', 'Kenji', 'Impulso', 'Crecimiento', 'Pro', 'Setups', 'Setup'], false)) return 'nombra un sistema, plataforma, banco o pasarela que el servicio no nombra';
  if (/\d/.test(v.replace(/\b24\s*\/\s*7\b|\b24\s+horas\b/gi, ' '))) return 'trae un número (solo «24/7» y «24 horas»): las cifras de precios las pone el código desde la consola';
  if (opc.permitirPreguntas === false && /[?¿]/.test(v)) return 'no lleva «?» ni «¿»: el código agrega la pregunta';
  return '';
}
/** Lo que una instrucción para el MODELO no puede tener (puede decir «nunca prometas…», pero no una frase prohibida como si fuera suya). */
function errorDeInstruccion(v) {
  if (typeof v !== 'string' || v.trim() === '') return 'tiene que ser un texto no vacío';
  if (v.length > 3500) return 'pasa de 3.500 caracteres';
  if (INVISIBLES.test(v) || CONTROLES.test(v.replace(/\n/g, ''))) return 'trae un carácter invisible o de control';
  if (/REEMPLAZAR_|@@/.test(v)) return 'trae «@@» o un marcador REEMPLAZAR_';
  if (NOMBRE_DE_PERSONA.test(LIB.chNorm(v))) return 'nombra a una persona del equipo';
  if (/\bse comunique\b|\bte contacte\b|\bcontacte contigo\b/i.test(v)) return 'dice que alguien «se comunique» o «te contacte»: siempre «hablar con alguien de nuestro equipo»';
  if (/(?:sk-|AIza|ya29\.|EAA[A-Za-z0-9]{10,}|Bearer\s)/.test(v)) return 'parece traer una clave o un token';
  for (const m of v.matchAll(/\{([A-Za-z]+)\}/g)) if (!MARCADORES.includes(m[1])) return `trae un marcador {${m[1]}} desconocido (solo ${MARCADORES.join(', ')})`;
  return '';
}

/** Valida los datos YA mezclados con lo que hereda. Lanza un error que nombra cada campo malo. */
export function validarDatos(datos, archivo) {
  const errores = [];
  const e = (campo, msg) => errores.push(`«${campo}» ${msg}`);
  const d = datos && typeof datos === 'object' ? datos : {};

  // --- el flujo y la entrada
  if (typeof d.nombreFlujo !== 'string' || !d.nombreFlujo.trim() || d.nombreFlujo.length > 120 || CONTROLES.test(d.nombreFlujo)) e('nombreFlujo', 'tiene que ser un texto de una línea, de 1 a 120 caracteres');
  if (!['trigger', 'prueba'].includes(d.entrada)) e('entrada', 'tiene que ser «trigger» o «prueba»');
  else if (d.entrada === 'prueba' && !esEnsayo(archivo)) e('entrada', '«prueba» solo puede estar en ensayo*.json: los demás archivos de datos usan «trigger»');
  if (typeof d.pruebaRuta !== 'string' || !/^[A-Za-z0-9_/-]+$/.test(d.pruebaRuta)) e('pruebaRuta', 'no tiene la forma esperada /^[A-Za-z0-9_/-]+$/');

  // --- credenciales: nombres, nunca valores
  const cred = d.credenciales && typeof d.credenciales === 'object' ? d.credenciales : {};
  for (const k of d.entrada === 'prueba' ? [...CREDENCIALES, 'entradaPrueba'] : CREDENCIALES) if (cred[k] === undefined) e(`credenciales.${k}`, 'falta');
  for (const [k, v] of Object.entries(cred)) {
    if (typeof v !== 'string' || !v || v.length > 100 || v.startsWith('=') || /["\\]|\{\{/.test(v) || CONTROLES.test(v)) e(`credenciales.${k}`, 'no es un nombre de credencial válido');
    else if (k === 'trigger' && /aab1|wa-prod/i.test(v)) e('credenciales.trigger', 'es una credencial de AAB1-WA-Prod: un WhatsApp Trigger con ella reescribe el webhook de toda la app (prohibición 7)');
    else if (k === 'rele' && (!v.startsWith(PREFIJO_CREDENCIAL) || v.length <= PREFIJO_CREDENCIAL.length)) e('credenciales.rele', `tiene que ser «${PREFIJO_CREDENCIAL}<alias>» (Header Auth)`);
  }

  // --- configBase
  const cb = d.configBase && typeof d.configBase === 'object' ? d.configBase : null;
  if (!cb) e('configBase', 'falta');
  else {
    for (const k of CAMPOS_CONFIG) if (cb[k] === undefined) e(`configBase.${k}`, 'falta');
    for (const [k, v] of Object.entries(cb)) {
      if (!['string', 'number', 'boolean'].includes(typeof v)) { e(`configBase.${k}`, 'solo puede ser texto, número o booleano'); continue; }
      if (typeof v === 'string') {
        if (v.startsWith('=')) e(`configBase.${k}`, 'empieza con «=» (n8n lo evaluaría como expresión)');
        if (/["\\{}]/.test(v)) e(`configBase.${k}`, 'trae una comilla doble, una barra invertida o una llave');
        if (CONTROLES.test(v)) e(`configBase.${k}`, 'trae un salto de línea o un carácter de control');
      }
      const forma = FORMAS_CONFIG[k];
      if (forma && (typeof v !== 'string' || !forma.test(v))) e(`configBase.${k}`, `no tiene la forma esperada ${forma}`);
    }
    if (typeof cb.nombreNegocio === 'string' && (cb.nombreNegocio.trim() === '' || cb.nombreNegocio.length > 60)) e('configBase.nombreNegocio', 'tiene que tener de 1 a 60 caracteres');
    if (typeof cb.planillaProspectosHoja === 'string' && (cb.planillaProspectosHoja.trim() === '' || cb.planillaProspectosHoja.length > 100)) e('configBase.planillaProspectosHoja', 'tiene que tener de 1 a 100 caracteres (o el marcador)');
    if (typeof cb.mensajeComercioSuspendido === 'string' && (cb.mensajeComercioSuspendido.trim() === '' || cb.mensajeComercioSuspendido.length > 300)) e('configBase.mensajeComercioSuspendido', 'tiene que tener de 1 a 300 caracteres');
  }

  // --- el ensayo en el Demo A: marcadores y credencial de hoja PROPIOS, y ninguno de producción; y a la inversa en los demás archivos
  if (cb) {
    const textoCb = JSON.stringify(cb) + JSON.stringify(cred.planilla || '');
    if (archivo === DATOS_ENSAYO_DEMO_A) {
      for (const [c, m] of Object.entries(MARCADORES_EXACTOS_ENSAYO)) if (cb[c] !== m) e(`configBase.${c}`, `en ${DATOS_ENSAYO_DEMO_A} tiene que ser el marcador de ensayo «${m}» (la hoja de prueba; nunca la hoja real de prospectos)`);
      if (ES_MARCADOR_DE_PRODUCCION.test(textoCb)) e('configBase', 'el ensayo en el Demo A trae un marcador de producción (REEMPLAZAR_PLANILLA_PROSPECTOS_*, REEMPLAZAR_PHONE_NUMBER_ID_* o REEMPLAZAR_NUMERO_RECEPCION_*): usa solo los del ensayo');
      if (cred.planilla !== CRED_PLANILLA_ENSAYO) e('credenciales.planilla', `en ${DATOS_ENSAYO_DEMO_A} tiene que ser «${CRED_PLANILLA_ENSAYO}» (la de la hoja de prueba)`);
      if (d.entrada !== 'trigger') e('entrada', `en ${DATOS_ENSAYO_DEMO_A} tiene que ser «trigger» (la herramienta lo cambia por el del Demo A)`);
    } else if (ES_MARCADOR_DE_ENSAYO.test(textoCb) || cred.planilla === CRED_PLANILLA_ENSAYO) {
      e('configBase', `trae un marcador o la credencial de hoja del ensayo en el Demo A (REEMPLAZAR_PLANILLA_ENSAYO_*, REEMPLAZAR_NUMERO_AVISO_ENSAYO, REEMPLAZAR_PHONE_NUMBER_ID o «${CRED_PLANILLA_ENSAYO}»): solo ${DATOS_ENSAYO_DEMO_A} puede llevarlos`);
    }
  }

  // --- el mapa de columnas de la hoja de prospectos (módulo crm): lo valida el MISMO validador que corre en n8n
  if (d.crm === undefined) e('crm', 'falta (el mapa de columnas de la hoja de prospectos)');
  else for (const m of validarMapaCrm(d.crm)) e('crm', m);

  // --- los datos propios del chat
  const k = d.datos && typeof d.datos === 'object' && !Array.isArray(d.datos) ? d.datos : null;
  if (!k) { e('datos', 'falta'); if (errores.length) throw new Error(`${archivo}: datos no válidos: ${errores.join('; ')}`); return; }
  if (typeof k.modelo !== 'string' || !ID_DE_MODELO.test(k.modelo)) e('datos.modelo', 'tiene que ser un id de modelo de Gemini (gemini-…) o de Claude (claude-…), solo minúsculas, números, puntos y guiones');
  if (typeof k.asistente !== 'string' || !/^\p{L}{2,30}$/u.test(k.asistente)) e('datos.asistente', 'tiene que ser un nombre de 2 a 30 letras');

  const ins = k.instrucciones && typeof k.instrucciones === 'object' ? k.instrucciones : null;
  if (!ins) e('datos.instrucciones', 'falta');
  else {
    for (const c of CLAVES_INSTRUCCIONES) { const m = errorDeInstruccion(ins[c]); if (m) e(`datos.instrucciones.${c}`, m); }
    for (const c of Object.keys(ins)) if (!CLAVES_INSTRUCCIONES.includes(c) && c !== 'escenarios') e(`datos.instrucciones.${c}`, 'no es un campo conocido');
    if (!Array.isArray(ins.escenarios) || ins.escenarios.length < 1 || ins.escenarios.length > 6) e('datos.instrucciones.escenarios', 'tiene que ser una lista de 1 a 6 escenarios');
    else ins.escenarios.forEach((x, i) => {
      for (const c of ['titulo', 'cliente', 'kenji']) { const m = errorDeInstruccion(x && x[c]); if (m) e(`datos.instrucciones.escenarios[${i}].${c}`, m); }
      const m2 = errorDeTextoDelCliente(x && x.kenji, { sinAcredita: true });
      if (m2) e(`datos.instrucciones.escenarios[${i}].kenji`, m2);
    });
  }

  // --- los cierres exactos del documento comercial
  const ci = k.cierres && typeof k.cierres === 'object' ? k.cierres : null;
  if (!ci) e('datos.cierres', 'falta');
  else {
    for (const c of CLAVES_CIERRES) {
      const v = ci[c];
      const m = errorDeTextoDelCliente(v, { sinAcredita: c === 'banco' });
      if (m) e(`datos.cierres.${c}`, m);
      else if ((v.match(/\?/g) || []).length !== 1 || !/\?\s*\p{Extended_Pictographic}?\uFE0F?\s*$/u.test(v)) e(`datos.cierres.${c}`, 'tiene que ser UNA pregunta y terminar con ella (y su emoji)');
    }
    if (ci.rubro !== CIERRE_RUBRO_EXACTO) e('datos.cierres.rubro', `tiene que ser EXACTAMENTE la pregunta del documento comercial: «${CIERRE_RUBRO_EXACTO}»`);
    if (ci.precios !== CIERRE_PRECIOS_EXACTO) e('datos.cierres.precios', `tiene que ser EXACTAMENTE el cierre de precios de la decisión D2: «${CIERRE_PRECIOS_EXACTO}»`);
  }

  // --- los rubros de la lista (propios: NO se leen de la consola)
  const rubros = Array.isArray(k.rubros) ? k.rubros : null;
  if (!rubros) e('datos.rubros', 'falta o no es una lista');
  else {
    if (rubros.length < 2 || rubros.length > 10) e('datos.rubros', `tiene ${rubros.length} rubros (de 2 a 10: la lista de WhatsApp admite 10 filas)`);
    if (!rubros.some((r) => r && r.id === 'otro')) e('datos.rubros', 'tiene que incluir «otro» (la salida abierta de la lista)');
    else if (rubros[rubros.length - 1].id !== 'otro') e('datos.rubros', '«otro» tiene que ir al final de la lista');
    const ids = new Set();
    rubros.forEach((r, i) => {
      const ruta = `datos.rubros[${i}]`;
      if (!r || typeof r !== 'object' || Array.isArray(r)) { e(ruta, 'tiene que ser un objeto'); return; }
      if (typeof r.id !== 'string' || !ID_RUBRO.test(r.id) || /^(__proto__|constructor|prototype)$/.test(r.id)) { e(`${ruta}.id`, 'no cumple /^[a-z0-9_-]{1,40}$/ ni evita el prototipo'); return; }
      if (ids.has(r.id)) e(`${ruta}.id`, `«${r.id}» está repetido`);
      ids.add(r.id);
      if (typeof r.nombre !== 'string' || r.nombre.length < 2 || r.nombre.length > 60) e(`${ruta}.nombre`, 'tiene que ser un texto de 2 a 60 caracteres');
      if (typeof r.titulo !== 'string' || r.titulo.length < 2 || r.titulo.length > 24) e(`${ruta}.titulo`, 'tiene que ser un texto de 2 a 24 caracteres (título de una fila de lista de WhatsApp)');
      if (typeof r.descripcion !== 'string' || r.descripcion.length < 3 || r.descripcion.length > 72) e(`${ruta}.descripcion`, 'tiene que ser un texto de 3 a 72 caracteres (TODA fila lleva descripción)');
      if (typeof r.flujo !== 'string' || !/^[a-z_]{3,30}$/.test(r.flujo)) e(`${ruta}.flujo`, 'tiene que ser un texto en minúsculas (agendamiento, venta, captacion, a_medida)');
      for (const c of ['nombre', 'titulo', 'descripcion']) { const m = errorDeTextoDelCliente(r[c], { sinAcredita: true }); if (typeof r[c] === 'string' && m) e(`${ruta}.${c}`, m); }
      if (!Array.isArray(r.puntosClave)) { e(`${ruta}.puntosClave`, 'tiene que ser una lista'); return; }
      if (r.id === 'otro') {
        if (r.puntosClave.length || r.explicacion !== '') e(ruta, '«otro» no lleva puntos clave ni explicación fija: sigue la regla de «Otros rubros»');
        return;
      }
      if (r.puntosClave.length < 2 || r.puntosClave.length > 8) e(`${ruta}.puntosClave`, 'tiene que ser una lista de 2 a 8 puntos');
      const m = errorDeTextoDelCliente(r.explicacion, { permitirPreguntas: false });
      if (m) e(`${ruta}.explicacion`, m);
      else {
        const c = LIB.chContar(r.explicacion);
        if (c.palabras < 25 || c.palabras > 90) e(`${ruta}.explicacion`, `tiene ${c.palabras} palabras (de 25 a 90)`);
        if (r.explicacion.length + 1 + CIERRE_RUBRO_EXACTO.length > 1000) e(`${ruta}.explicacion`, 'con la pregunta de cierre pasa de 1.000 caracteres');
      }
      r.puntosClave.forEach((p, j) => {
        const donde = `${ruta}.puntosClave[${j}]`;
        if (!p || typeof p !== 'object' || typeof p.texto !== 'string' || p.texto.length < 3 || p.texto.length > 160) { e(donde, 'tiene que ser un objeto { texto, palabras } con un texto de 3 a 160 caracteres'); return; }
        for (const c of Object.keys(p)) if (!['texto', 'palabras'].includes(c)) e(donde, `no tiene el campo «${c}»`);
        const t = errorDeInstruccion(p.texto);
        if (t) { e(`${donde}.texto`, t); return; }
        if (typeof p.palabras !== 'string' || p.palabras.length < 2 || p.palabras.length > 240 || !/^[a-z0-9 |()?.*]+$/.test(p.palabras)) { e(`${donde}.palabras`, 'tiene que ser una familia de palabras (minúsculas sin tildes, números, espacios y | ( ) ? . *) de hasta 240 caracteres'); return; }
        // Sin cuantificadores anidados (ReDoS): una familia de palabras no puede ser una expresión que se cuelgue.
        if (/\)[*+]|[*+]\)[*+]/.test(p.palabras) || (p.palabras.match(/\.\*/g) || []).length > 2 || /(?<!\.)\*/.test(p.palabras) || /(?<!\))\?/.test(p.palabras) || (p.palabras.match(/[*?]/g) || []).length > 4) { e(`${donde}.palabras`, 'trae cuantificadores anidados o demasiados: una familia de palabras no puede ser una expresión que se cuelgue (ReDoS)'); return; }
        let re = null;
        try { re = new RegExp(p.palabras); } catch (x) { e(`${donde}.palabras`, 'no compila como expresión regular'); return; }
        if (typeof r.explicacion === 'string' && !re.test(LIB.chNorm(r.explicacion))) e(`${donde}.palabras`, `la explicación fija del rubro no la cubre («${p.texto}»): el respaldo tiene que decir todos sus puntos clave`);
      });
    });
  }

  // --- los precios (frases; las cifras las pone el código desde la consola) y las respuestas fijas
  const p = k.precios && typeof k.precios === 'object' ? k.precios : null;
  if (!p) e('datos.precios', 'falta');
  else {
    for (const c of Object.keys(p)) if (!['estandar', 'detalleEstandar', 'aMedida', 'mensual', 'incluye'].includes(c)) e(`datos.precios.${c}`, 'no es un campo (estandar, detalleEstandar, aMedida, mensual, incluye)');
    for (const [c, max] of [['estandar', 40], ['detalleEstandar', 120], ['aMedida', 40], ['mensual', 40], ['incluye', 300]]) {
      const v = p[c];
      if (typeof v !== 'string' || v.length < 1 || v.length > max) { e(`datos.precios.${c}`, `tiene que ser un texto de 1 a ${max} caracteres`); continue; }
      const m = errorDeTextoDelCliente(v, { permitirPreguntas: false });
      if (m) e(`datos.precios.${c}`, m);
    }
  }
  const rs = k.respuestas && typeof k.respuestas === 'object' ? k.respuestas : null;
  if (!rs) e('datos.respuestas', 'falta');
  else for (const c of CLAVES_RESPUESTAS) {
    const v = rs[c];
    const m = errorDeTextoDelCliente(v, { permitirPreguntas: false, sinAcredita: c === 'banco' });
    if (m) e(`datos.respuestas.${c}`, m);
    else if (c === 'banco' && !(/\bno (?:lo |la |los |las )?(?:valida|verifica|confirma|comprueba|acredita)\w*/.test(LIB.chNorm(v)) && /\bbanco\b/.test(LIB.chNorm(v)))) e('datos.respuestas.banco', 'tiene que decir en forma NEGADA, con el «no» pegado al verbo, que no se valida con el banco («no lo valida con el banco»): es la prohibición 3');
  }

  // --- los textos de respaldo y los fijos
  const rp = k.respaldos && typeof k.respaldos === 'object' ? k.respaldos : null;
  if (!rp) e('datos.respaldos', 'falta');
  else {
    for (const c of CLAVES_RESPALDOS) { const m = errorDeTextoDelCliente(chSust(rp[c]), { sinAcredita: c.startsWith('datos') }); if (m) e(`datos.respaldos.${c}`, m); }
    const ab = rp.abierta && typeof rp.abierta === 'object' ? rp.abierta : null;
    if (!ab) e('datos.respaldos.abierta', 'falta');
    else {
      for (const c of ['pitch', 'cierreSinRubro', 'cierreConRubro']) { const m = errorDeTextoDelCliente(chSust(ab[c])); if (m) e(`datos.respaldos.abierta.${c}`, m); }
      if (typeof ab.pitch === 'string') {
        if (!/el primer empleado de tu negocio que nunca duerme/i.test(ab.pitch)) e('datos.respaldos.abierta.pitch', 'tiene que decir «el primer empleado de tu negocio que nunca duerme»');
        if (ab.pitch.split('\n').filter((l) => /^\s*(?:[-•*▪]|\p{Extended_Pictographic})/u.test(l)).length < 4) e('datos.respaldos.abierta.pitch', 'tiene que traer las 4 viñetas del documento (una por línea, cada una con su emoji)');
        if (/menos de un minuto/i.test(ab.pitch)) e('datos.respaldos.abierta.pitch', 'no puede afirmar «menos de un minuto»: se dice «en segundos, las 24 horas»');
      }
      for (const c of ['cierreSinRubro', 'cierreConRubro']) if (typeof ab[c] === 'string' && !/\?\s*$/.test(ab[c])) e(`datos.respaldos.abierta.${c}`, 'tiene que terminar con una pregunta');
    }
    const ds = rp.descartes && typeof rp.descartes === 'object' ? rp.descartes : null;
    if (!ds) e('datos.respaldos.descartes', 'falta');
    else for (const c of DESCARTES) { const m = errorDeTextoDelCliente(chSust(ds[c])); if (m) e(`datos.respaldos.descartes.${c}`, m); }
  }
  const tx = k.textos && typeof k.textos === 'object' ? k.textos : null;
  if (!tx) e('datos.textos', 'falta');
  else {
    for (const c of CLAVES_TEXTOS) { const m = errorDeTextoDelCliente(chSust(tx[c]), { sinAcredita: true }); if (m) e(`datos.textos.${c}`, m); }
    if (typeof tx.listaBoton === 'string' && tx.listaBoton.length > 20) e('datos.textos.listaBoton', 'pasa de 20 caracteres (el botón de una lista)');
    if (typeof tx.listaTitulo === 'string' && tx.listaTitulo.length > 24) e('datos.textos.listaTitulo', 'pasa de 24 caracteres');
    // La campaña saliente («retomar»): las dos respuestas fijas (con párrafos, tuteo o «usted» según el tenant) y los textos EXACTOS de los dos botones de la plantilla, que reconocen la respuesta si Meta devuelve la etiqueta en lugar del payload.
    for (const c of ['campanaSi', 'campanaNo']) if (typeof tx[c] === 'string' && (tx[c].length > 500 || !/\n\n/.test(tx[c]))) e(`datos.textos.${c}`, 'tiene que tener párrafos separados por una línea en blanco y no pasar de 500 caracteres');
    // I-B1 («solo se ofrece lo que se cumple»): `campanaSi` sale ANTES de intentar el aviso a recepción, así que NO puede afirmar que se avisó ni que alguien lo sabe; el botón es la acción. `campanaNoSinConfirmar` sale cuando la ingesta
    // no confirmó la baja: no puede prometer que no habrá más mensajes ni mencionar la baja (solo `campanaNo`, respaldada por la baja escrita, lo dice).
    const plano = (v) => String(v === undefined || v === null ? '' : v).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (typeof tx.campanaSi === 'string' && /\b(avis\w*|notific\w*|informad\w*|inform\w*|enter\w*|comunic\w*|le llegar\w*|hicimos saber|hemos hecho)\b/.test(plano(tx.campanaSi))) e('datos.textos.campanaSi', 'afirma o promete un aviso a recepción (sale antes de intentarlo): el botón es la acción, el texto no afirma ningún aviso');
    if (typeof tx.campanaNoSinConfirmar === 'string' && (/\b(no (le |lo |te )?(enviar|escribir|mandar|contactar|molestar|llamar)\w*|ya no|nunca|baja|lista|desuscrib\w*|eliminar\w*|borrar\w*|dejar\w*|mas mensajes|recibir\w*)\b/.test(plano(tx.campanaNoSinConfirmar)) || /\n\n/.test(tx.campanaNoSinConfirmar) || tx.campanaNoSinConfirmar.length > 200)) e('datos.textos.campanaNoSinConfirmar', 'promete algo (que no habrá más mensajes, una baja) o es largo: sale cuando la baja NO se confirmó, así que solo agradece la respuesta');
    const cs = k.campanaSaliente;
    if (cs === undefined || cs === null || typeof cs !== 'object' || Array.isArray(cs)) e('datos.campanaSaliente', 'falta: { botonSi, botonNo } (los textos exactos de los dos botones de la plantilla)');
    else {
      for (const c of ['botonSi', 'botonNo']) if (typeof cs[c] !== 'string' || cs[c].trim() === '' || cs[c].length > 25 || CONTROLES.test(cs[c]) || INVISIBLES.test(cs[c])) e(`datos.campanaSaliente.${c}`, 'tiene que ser un texto de una línea de 1 a 25 caracteres (el título de un botón de respuesta rápida)');
      if (typeof cs.botonSi === 'string' && typeof cs.botonNo === 'string' && cs.botonSi.normalize('NFC') === cs.botonNo.normalize('NFC')) e('datos.campanaSaliente', 'los dos botones no pueden tener el mismo texto');
      for (const c of Object.keys(cs)) if (!['botonSi', 'botonNo'].includes(c)) e(`datos.campanaSaliente.${c}`, 'no es un campo conocido');
    }
    if (typeof tx.botonTraspaso === 'string' && tx.botonTraspaso.length > 20) e('datos.textos.botonTraspaso', 'pasa de 20 caracteres (el título de un botón de enlace)');
    if (typeof tx.saludo === 'string' && !/inteligencia artificial/i.test(tx.saludo)) e('datos.textos.saludo', 'tiene que decir que es un asistente con inteligencia artificial (prohibición 4)');
    for (const c of Object.keys(tx)) if (!CLAVES_TEXTOS.includes(c) && c !== 'sitioFrase') e(`datos.textos.${c}`, 'no es un texto conocido');
    // El sitio web (opcional; lo anexa SOLO el código): un único dominio, sin esquema, sin arroba, sin ruta ni «..»; su frase, corta y con UN {sitio}.
    if (k.sitioWeb !== undefined) {
      const sw = k.sitioWeb;
      if (typeof sw !== 'string' || sw.length > 60 || !/^(?:www\.)?[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i.test(sw) || sw.includes('..')) e('datos.sitioWeb', 'tiene que ser UN dominio visible («www.ejemplo.site»): sin esquema, sin arroba, sin ruta, sin «..», de a lo más 60 caracteres');
      const fr = tx.sitioFrase;
      if (typeof fr !== 'string' || fr.split('{sitio}').length !== 2 || fr.length > 120) e('datos.textos.sitioFrase', 'con sitioWeb tiene que haber una frase de a lo más 120 caracteres con UN {sitio}');
      else if (!/\{sitio\}(?=[\s.,;!?]|$)/.test(fr)) e('datos.textos.sitioFrase', 'el {sitio} no puede llevar nada pegado (ni «/precios» ni «:8080»): solo un espacio o un signo de puntuación después');
      else {
        const m2 = errorDeTextoDelCliente(fr.replace('{sitio}', 'nuestro sitio'), { permitirPreguntas: false, sinAcredita: true });
        if (m2) e('datos.textos.sitioFrase', m2);
        // Con el dominio REAL puesto, lo único que parece un enlace es el dominio mismo.
        const hallados = (typeof sw === 'string' ? fr.replace('{sitio}', sw) : fr).match(new RegExp(ENLACE.source, 'gi')) || [];
        if (hallados.length !== 1 || hallados[0].replace(/[.,;!?]+$/, '') !== sw) e('datos.textos.sitioFrase', 'con el dominio puesto, la frase tiene que contener UN solo enlace y ser exactamente sitioWeb');
      }
    }
  }

  // --- la negativa sin respaldo (opcional): `{ temas, respaldos }`, listas de expresiones no vacías y compilables
  if (k.negativaSinRespaldo !== undefined) {
    const ns = k.negativaSinRespaldo;
    if (ns === null || typeof ns !== 'object' || Array.isArray(ns)) e('datos.negativaSinRespaldo', 'tiene que ser { temas, respaldos }');
    else for (const c of ['temas', 'respaldos']) {
      if (!Array.isArray(ns[c]) || ns[c].length < 1) { e(`datos.negativaSinRespaldo.${c}`, 'tiene que ser una lista de expresiones'); continue; }
      ns[c].forEach((x, i) => { try { if (typeof x !== 'string' || x.trim() === '') throw new Error('vacía'); new RegExp(x); } catch { e(`datos.negativaSinRespaldo.${c}[${i}]`, 'tiene que ser una expresión regular válida y no vacía'); } });
    }
  }

  // --- R4: pedir el nombre y el negocio, cordialmente y una sola vez
  const pd = k.pedirDatos && typeof k.pedirDatos === 'object' && !Array.isArray(k.pedirDatos) ? k.pedirDatos : null;
  if (!pd) e('datos.pedirDatos', 'falta');
  else {
    const conNegocio = (v, ruta, pideNombre, pideNegocio) => {
      const m = errorDeTextoDelCliente(v, { sinAcredita: true });
      if (m) { e(ruta, m); return; }
      const n = LIB.chNorm(v);
      if ((v.match(/\?/g) || []).length !== 1) e(ruta, 'tiene que traer UNA sola pregunta');
      if (pideNombre && !/\bcomo te llamas\b/.test(n)) e(ruta, 'tiene que preguntar «¿cómo te llamas…?»');
      if (pideNegocio && !/\bcomo se llama tu (?:negocio|empresa)\b/.test(n)) e(ruta, 'tiene que preguntar «¿cómo se llama tu negocio?» (o «tu empresa»)');
      if ((n.match(/\bnegocio\b/g) || []).length > 1) e(ruta, 'dice «negocio» más de una vez');
      if (v.length > 200) e(ruta, 'pasa de 200 caracteres');
    };
    if (!Array.isArray(pd.ambos) || pd.ambos.length < 2 || pd.ambos.length > 5) e('datos.pedirDatos.ambos', 'tiene que ser una lista de 2 a 5 variantes');
    else pd.ambos.forEach((v, i) => conNegocio(v, `datos.pedirDatos.ambos[${i}]`, true, true));
    conNegocio(pd.soloEmpresa, 'datos.pedirDatos.soloEmpresa', false, true);
    conNegocio(pd.soloNombre, 'datos.pedirDatos.soloNombre', true, false);
    conNegocio(pd.cortoAmbos, 'datos.pedirDatos.cortoAmbos', true, true);
    conNegocio(pd.cortoSoloEmpresa, 'datos.pedirDatos.cortoSoloEmpresa', false, true);
    conNegocio(pd.cortoSoloNombre, 'datos.pedirDatos.cortoSoloNombre', true, false);
    conNegocio(pd.planesAmbos, 'datos.pedirDatos.planesAmbos', true, true);
    conNegocio(pd.planesSoloEmpresa, 'datos.pedirDatos.planesSoloEmpresa', false, true);
    conNegocio(pd.planesSoloNombre, 'datos.pedirDatos.planesSoloNombre', true, false);
    for (const c of Object.keys(pd)) if (!['ambos', 'soloEmpresa', 'soloNombre', 'cortoAmbos', 'cortoSoloEmpresa', 'cortoSoloNombre', 'planesAmbos', 'planesSoloEmpresa', 'planesSoloNombre'].includes(c)) e(`datos.pedirDatos.${c}`, 'no es un texto conocido');
  }
  // --- R6: el complemento de los planes (hechos del documento y de la imagen; sin cifras de conversaciones ni de consumo)
  const cp = k.complementoPlanes && typeof k.complementoPlanes === 'object' && !Array.isArray(k.complementoPlanes) ? k.complementoPlanes : null;
  if (!cp) e('datos.complementoPlanes', 'falta');
  else if (!Array.isArray(cp.partes) || cp.partes.length < 1 || cp.partes.length > 4) e('datos.complementoPlanes.partes', 'tiene que ser una lista de 1 a 4 frases');
  else {
    // El resumen de una línea (3.ª vez): frases con `{usd}`, sin otra cifra; la mensualidad puede traer, en su lugar, `{mensualidades}` (la de CADA plan, de la consola: QA 1 del 18/12/2026).
    const rs0 = cp.resumen && typeof cp.resumen === 'object' && !Array.isArray(cp.resumen) ? cp.resumen : null;
    if (!rs0) e('datos.complementoPlanes.resumen', 'falta');
    else for (const c of ['intro', 'estandar', 'aMedida', 'mensual']) {
      const marca = c === 'mensual' ? /\{usd\}|\{mensualidades\}/g : /\{usd\}/g;
      const m = errorDeTextoDelCliente(typeof rs0[c] === 'string' ? rs0[c].replace(marca, 'USD') : rs0[c], { complemento: true, sinAcredita: true });
      if (m) e(`datos.complementoPlanes.resumen.${c}`, m);
      else if (c !== 'intro' && (rs0[c].match(marca) || []).length !== 1) e(`datos.complementoPlanes.resumen.${c}`, c === 'mensual' ? 'tiene que traer UN {usd} o UN {mensualidades}' : 'tiene que traer UN {usd}');
      else if (/\d/.test(rs0[c])) e(`datos.complementoPlanes.resumen.${c}`, 'no lleva cifras escritas: el precio sale de la consola');
    }
    cp.partes.forEach((v, i) => {
      const m = errorDeTextoDelCliente(v.replace(/\{usdEstandar\}|\{usdMedida\}/g, 'USD').replace(/\{planesLineas\}/g, 'planes'), { complemento: true, sinAcredita: true });
      if (m) e(`datos.complementoPlanes.partes[${i}]`, m);
      for (const mm of v.matchAll(/\{([A-Za-z]+)\}/g)) if (!['usdEstandar', 'usdMedida', 'planesLineas'].includes(mm[1])) e(`datos.complementoPlanes.partes[${i}]`, `trae un marcador {${mm[1]}} desconocido (solo usdEstandar, usdMedida, planesLineas)`);
    });
    // La línea de cada plan y la forma de sus topes (17/12/2026): sin cifras escritas, solo los marcadores {nombre}, {usd}, {detalle} y {n}: las cifras salen de la consola (`chTopesDePlanes`).
    if (cp.partes.some((v) => /\{planesLineas\}/.test(v))) {
      const lin = typeof cp.planLinea === 'string' ? cp.planLinea : '';
      if (!/\{nombre\}/.test(lin) || !/\{usd\}/.test(lin) || !/\{detalle\}/.test(lin)) e('datos.complementoPlanes.planLinea', 'tiene que traer {nombre}, {usd} y {detalle}');
      else { const m = errorDeTextoDelCliente(lin.replace(/\{nombre\}|\{usd\}|\{detalle\}/g, 'x'), { complemento: true, sinAcredita: true }); if (m) e('datos.complementoPlanes.planLinea', m); }
      const tp = cp.topes && typeof cp.topes === 'object' && !Array.isArray(cp.topes) ? cp.topes : null;
      if (!tp) e('datos.complementoPlanes.topes', 'falta');
      else for (const c of ['conversaciones', 'agenda', 'agendas', 'productos', 'consola', 'soporte']) {
        const v = tp[c];
        if (typeof v !== 'string' || v.trim() === '') { e(`datos.complementoPlanes.topes.${c}`, 'tiene que ser un texto no vacío'); continue; }
        if (c !== 'consola' && c !== 'soporte' && (v.match(/\{n\}/g) || []).length !== 1) e(`datos.complementoPlanes.topes.${c}`, 'tiene que traer UN {n}');
        else if (/\d/.test(v)) e(`datos.complementoPlanes.topes.${c}`, 'no lleva cifras escritas: el tope sale de la consola');
        else { const m = errorDeTextoDelCliente(v.replace(/\{n\}/g, 'x'), { complemento: true, sinAcredita: true }); if (m) e(`datos.complementoPlanes.topes.${c}`, m); }
      }
    }
    // Los topes de cada plan que la consola no trae (opcional): { <nombre del plan>: { conversaciones, agendas, productos, soporte? } }.
    if (k.topesPlanes !== undefined) {
      const tp = k.topesPlanes;
      if (tp === null || typeof tp !== 'object' || Array.isArray(tp)) e('datos.topesPlanes', 'tiene que ser un objeto { <plan>: { conversaciones, agendas, productos } }');
      else for (const [nombre, v] of Object.entries(tp)) {
        if (nombre === '_nota') continue;
        if (!v || typeof v !== 'object' || Array.isArray(v)) { e(`datos.topesPlanes.${nombre}`, 'tiene que ser un objeto'); continue; }
        for (const c of Object.keys(v)) if (!['conversaciones', 'agendas', 'productos', 'soporte'].includes(c)) e(`datos.topesPlanes.${nombre}.${c}`, 'no es un campo conocido');
        for (const c of ['conversaciones', 'agendas', 'productos']) if (v[c] !== undefined && !(Number.isInteger(v[c]) && v[c] > 0 && v[c] <= 1000000)) e(`datos.topesPlanes.${nombre}.${c}`, 'tiene que ser un entero positivo');
        if (v.soporte !== undefined && typeof v.soporte !== 'boolean') e(`datos.topesPlanes.${nombre}.soporte`, 'tiene que ser true o false');
      }
    }
    if (cp.partes.join(' ').length > 800) e('datos.complementoPlanes.partes', 'juntas pasan de 800 caracteres (con el cierre tienen que caber en un mensaje)');
  }
  // --- R2: los hechos verificados de la empresa (los usa el modelo) y sus puntos clave
  const em = k.empresa && typeof k.empresa === 'object' && !Array.isArray(k.empresa) ? k.empresa : null;
  if (!em) e('datos.empresa', 'falta');
  else {
    if (!Array.isArray(em.hechos) || em.hechos.length < 2 || em.hechos.length > 8) e('datos.empresa.hechos', 'tiene que ser una lista de 2 a 8 hechos');
    else em.hechos.forEach((v, i) => { const m = errorDeInstruccion(v); if (m) e(`datos.empresa.hechos[${i}]`, m); else if (v.length > 300) e(`datos.empresa.hechos[${i}]`, 'pasa de 300 caracteres'); });
    if (!Array.isArray(em.puntosClave) || em.puntosClave.length < 1 || em.puntosClave.length > 6) e('datos.empresa.puntosClave', 'tiene que ser una lista de 1 a 6 puntos');
    else em.puntosClave.forEach((pc, j) => {
      const donde = `datos.empresa.puntosClave[${j}]`;
      if (!pc || typeof pc.texto !== 'string' || typeof pc.palabras !== 'string' || !/^[a-z0-9 |()]+$/.test(pc.palabras) || pc.palabras.length > 120) { e(donde, 'tiene que ser { texto, palabras } con una familia de palabras en minúsculas, números, espacios y | ( )'); return; }
      let re = null;
      try { re = new RegExp(pc.palabras); } catch (x) { e(`${donde}.palabras`, 'no compila'); return; }
      if (rp && typeof rp.empresa === 'string' && !re.test(LIB.chNorm(rp.empresa))) e(`${donde}.palabras`, 'el respaldo de la empresa no cubre este punto clave');
    });
  }
  if (errores.length) throw new Error(`${archivo}: datos no válidos: ${errores.join('; ')}`);
}
/** Los marcadores `{asistente}` y `{negocio}` se sustituyen por nombres para revisar el texto como lo vería el cliente. */
function chSust(t) {
  return typeof t === 'string' ? t.replace(/\{asistente\}/g, 'Kenji').replace(/\{negocio\}/g, 'NovuChat') : t;
}

// ----------------------------------------------------------------- los datos dentro de la plantilla
const CARACTERES_PELIGROSOS = /["'\\{}\r\n]/;
function dato(datos, ruta, donde) {
  let x = datos;
  for (const p of ruta.split('.')) x = x && typeof x === 'object' ? x[p] : undefined;
  if (typeof x !== 'string' || x === '') throw new Error(`${donde}: falta el dato «${ruta}» en el archivo de datos`);
  if (CARACTERES_PELIGROSOS.test(x) && !ruta.startsWith('credenciales.') && ruta !== 'nombreFlujo') throw new Error(`${donde}: el dato «${ruta}» trae una comilla, una barra invertida, una llave o un salto de línea`);
  return x;
}
function reemplazarTextos(valor, datos, donde) {
  if (typeof valor === 'string') return valor.replace(/@@dato:([A-Za-z0-9_.]+)@@/g, (_, ruta) => dato(datos, ruta, donde));
  if (Array.isArray(valor)) return valor.map((v) => reemplazarTextos(v, datos, donde));
  if (valor && typeof valor === 'object') return Object.fromEntries(Object.entries(valor).map(([c, v]) => [c, reemplazarTextos(v, datos, donde)]));
  return valor;
}
function asignaciones(configBase) {
  return Object.entries(configBase).map(([nombre, valor]) => {
    if (!['string', 'number', 'boolean'].includes(typeof valor)) throw new Error(`configBase.${nombre}: solo texto, número o booleano`);
    return { id: `cb_${nombre}`, name: nombre, type: typeof valor, value: valor };
  });
}

/**
 * Reemplaza UNA línea marcadora por `const <nombre> = <literal>;` en el código de los nodos de un flujo armado. La línea tiene que aparecer exactamente una vez en TODO el flujo:
 * 0 o 2 apariciones es un error (un nodo sin datos, o dos con ellos).
 */
export function inyectar(flujo, marca, nombre, valor) {
  // JSON es JS válido; los separadores de línea y de párrafo se escapan igual (un literal de una sola línea).
  const literal = JSON.stringify(valor).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  let veces = 0;
  for (const n of flujo.nodes) {
    const js = n.parameters && n.parameters.jsCode;
    if (typeof js !== 'string') continue;
    const lineas = js.split('\n');
    let toco = false;
    for (let i = 0; i < lineas.length; i++) {
      if (lineas[i].trimEnd() === marca) { lineas[i] = `const ${nombre} = ${literal}; // generado por construir.mjs desde el archivo de datos`; veces += 1; toco = true; }
    }
    if (toco) n.parameters.jsCode = lineas.join('\n');
  }
  if (veces !== 1) throw new Error(`«${marca}» aparece ${veces} veces en el flujo: tiene que aparecer exactamente una`);
}

// ----------------------------------------------------------------- las guardias de lo armado
const ANFITRION_CONSOLA = 'us-east1-novuchat-demo.cloudfunctions.net';
const ANFITRIONES = ['graph.facebook.com', 'generativelanguage.googleapis.com', ANFITRION_ANTHROPIC, ANFITRION_CONSOLA];
// Una URL por expresión (`={{ … }}`) solo vale para la descarga del medio (la URL que devuelve Meta): las del modelo llevan el host fijo y solo el id del modelo por expresión.
const URL_POR_EXPRESION = { 'Descargar medio': '={{ $json.url }}', 'Descargar medio (guardado)': URL_DESCARGA_GUARDADO };
// «Ficha del anuncio» (pieza común) llama SOLO al relé, con el marcador que repone `preparar-import.sh`; su forma completa la exige `hallazgosDeLaFicha`.
const BASE_FICHA = `=${MARCADOR_URL}${RUTA}`;
export function anfitrionPermitido(nombreDelNodo, url) {
  if (/^REEMPLAZAR_[A-Z0-9_]+$/.test(url)) return true;
  if (URL_POR_EXPRESION[nombreDelNodo] === url) return true;
  if (nombreDelNodo === NODO_FICHA) return url.startsWith(BASE_FICHA);
  // El «anfitrión» es todo lo que va entre «https://» y la primera barra, `?` o `#`: con un usuario (arroba) o un puerto, no es un anfitrión permitido.
  const m = /^=?https:\/\/([^/?#\s]*)/i.exec(url);
  if (!m || !/^[a-z0-9.-]+$/i.test(m[1])) return false;
  return ANFITRIONES.includes(m[1].toLowerCase());
}

/**
 * Lo que un JSON de este flujo no puede tener, aunque alguien lo haya agregado a mano al archivo versionado. Devuelve la lista de hallazgos (vacía si está limpio).
 * `entrada`: 'trigger' | 'prueba'.
 */
// Quita los comentarios de un código JS respetando cadenas, plantillas (con su pila de `${ }`) y literales de regex (un «/*» dentro de una cadena NO abre un comentario: borrar código real ocultaría una mutación).
// Solo se BORRAN comentarios: cadenas y regex se conservan, así que un error de lectura de una regex nunca oculta código; en la duda un «/» se toma como regex solo tras las palabras clave y los signos que la admiten sin ambigüedad.
const ANTES_DE_REGEX = new Set(['return', 'typeof', 'case', 'do', 'else', 'in', 'of', 'new', 'delete', 'void', 'throw', 'instanceof', 'yield', 'await']);
// `modo`: 'auto' decide por el contexto; 'regex' lee TODO «/» ambiguo como inicio de regex; 'division' lo lee siempre como división. La guardia aplica las reglas a las TRES lecturas y reporta la unión: ninguna lectura equivocada puede esconder código a las otras.
const MEMO_SC = new Map();  // memo por modo + texto: la guardia relee los mismos nodos muchas veces
export function sinComentarios(texto, modo = 'auto') {
  const clave = modo + '\u0000' + texto;
  let r = MEMO_SC.get(clave);
  if (r === undefined) { r = sinComentariosSinMemo(texto, modo); if (MEMO_SC.size > 400) MEMO_SC.clear(); MEMO_SC.set(clave, r); }
  return r;
}
function sinComentariosSinMemo(texto, modo) {
  const t = String(texto);
  let salida = '';
  let i = 0;
  let ultimo = '';     // último carácter significativo fuera de cadenas y comentarios
  let palabra = '';    // la palabra completa que termina en `ultimo` (si es de identificador)
  const plantillas = [];   // por cada `${` abierto: la profundidad de llaves dentro
  const parens = [];       // por cada «(»: si la abre if/while/for/with
  let ultimaPalabra = '';
  const leerPlantilla = () => {  // desde el acento grave de apertura o desde el «}» que cierra un `${`: copia el texto hasta el cierre o hasta el próximo `${`
    let j = i + 1;
    while (j < t.length && t[j] !== '`') {
      if (t[j] === '\\') { j += 2; continue; }
      if (t[j] === '$' && t[j + 1] === '{') { salida += t.slice(i, j + 2); i = j + 2; plantillas.push(0); ultimo = '{'; palabra = ''; return; }
      j++;
    }
    salida += t.slice(i, j + 1); i = j + 1; ultimo = '`'; palabra = '';
  };
  while (i < t.length) {
    const c = t[i];
    const d = t[i + 1];
    if (c === '/' && d === '/') { while (i < t.length && t[i] !== '\n') i++; continue; }
    if (c === '/' && d === '*') { const fin = t.indexOf('*/', i + 2); i = fin < 0 ? t.length : fin + 2; salida += ' '; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < t.length && t[j] !== c && t[j] !== '\n') j += t[j] === '\\' ? 2 : 1;
      salida += t.slice(i, j + 1); i = j + 1; ultimo = c; palabra = ''; continue;
    }
    if (c === '`') { leerPlantilla(); continue; }
    if (c === '{' && plantillas.length) { plantillas[plantillas.length - 1]++; }
    if (c === '}' && plantillas.length) {
      if (plantillas[plantillas.length - 1] === 0) { plantillas.pop(); leerPlantilla(); continue; }
      plantillas[plantillas.length - 1]--;
    }
    if (c === '(') parens.push(/^(?:if|while|for|with)$/.test(palabra));
    let condicion = false;
    if (c === ')') condicion = parens.pop() === true;
    if (c === '/') {
      const admite = modo === 'regex' || (modo === 'auto' && (ultimo === '' || '(,=:[!&|?{};+-*%<>~^}'.includes(ultimo) || ANTES_DE_REGEX.has(palabra) || (ultimo === ')' && ultimaPalabra === 'cond')));
      if (admite) {
        let j = i + 1; let clase = false;
        while (j < t.length && (clase || t[j] !== '/') && t[j] !== '\n') { if (t[j] === '\\') j++; else if (t[j] === '[') clase = true; else if (t[j] === ']') clase = false; j++; }
        salida += t.slice(i, j + 1); i = j + 1; ultimo = '/'; palabra = ''; ultimaPalabra = ''; continue;
      }
    }
    salida += c;
    if (!/\s/.test(c)) {
      ultimo = c;
      if (/[\w$]/.test(c)) { palabra = /[\w$]/.test(t[i - 1] || '') ? palabra + c : c; } else palabra = '';
      ultimaPalabra = c === ')' && condicion ? 'cond' : '';
    }
    i++;
  }
  return salida;
}

export function guardias(entrada, flujo, datos = {}, destino = '') {
  const h = [];
  const nodos = Array.isArray(flujo && flujo.nodes) ? flujo.nodes : [];
  const nombres = new Set(nodos.map((n) => n.name));
  const parametros = (n) => (n && n.parameters) || {};
  // El GUARDADO de medios (obligatorio en todo flujo con medios): la rama común completa, en su lugar y con las credenciales correctas.
  if (nodos.length) h.push(...hallazgosDelGuardado(flujo));
  if (nodos.length) h.push(...hallazgosDelIndicador(flujo, { exigir: true }));
  // El PROVEEDOR del modelo: la clave de uno nunca va al anfitrión del otro, y la cadena de Claude (si la hay) es la común.
  if (nodos.length) h.push(...hallazgosDelModelo(flujo));
  // El sandbox de EXPRESIONES de n8n (07/11/2026): ninguna expresión lee prototype/__proto__/constructor ni usa Function, eval, process, require, globalThis o this.
  h.push(...hallazgosDeExpresionesN8n(flujo || {}));
  // «Entrada de prueba» nunca en producción: es el único nodo que activa el modo prueba. «WhatsApp Trigger» nunca en la prueba.
  if (entrada !== 'prueba' && nombres.has(NODO_PRUEBA)) h.push(`contiene el nodo «${NODO_PRUEBA}» (activa el modo prueba): solo va en el JSON de prueba`);
  if (entrada === 'prueba' && nombres.has(NODO_TRIGGER)) h.push(`contiene el nodo «${NODO_TRIGGER}» en la prueba: activarlo registra el webhook en Meta y se lo quita al flujo vivo`);
  if (entrada !== 'prueba' && !nodos.some((n) => n.type === 'n8n-nodes-base.whatsAppTrigger')) h.push(`no tiene el nodo «${NODO_TRIGGER}»`);
  // El disparador, con credencial explícita y nunca la de AAB1-WA-Prod (prohibición 7).
  for (const n of nodos.filter((x) => x.type === 'n8n-nodes-base.whatsAppTrigger')) {
    const nombre = String(((n.credentials || {}).whatsAppTriggerApi || {}).name || '');
    if (!nombre) h.push(`el «${n.name}» no trae una credencial explícita (whatsAppTriggerApi)`);
    else if (/aab1|wa-prod/i.test(nombre)) h.push(`el «${n.name}» usa una credencial de AAB1-WA-Prod (prohibición 7)`);
  }
  // Los webhooks: en producción ninguno; en la prueba, uno solo —«Entrada de prueba»— con su credencial de cabecera.
  for (const n of nodos.filter((x) => x.type === 'n8n-nodes-base.webhook')) {
    if (entrada !== 'prueba') h.push(`el webhook «${n.name}» no va en producción`);
    else if (n.name !== NODO_PRUEBA) h.push(`el webhook «${n.name}» no es la «${NODO_PRUEBA}»`);
    else if (parametros(n).authentication !== 'headerAuth' || !((n.credentials || {}).httpHeaderAuth || {}).name) h.push(`la «${NODO_PRUEBA}» tiene que exigir una credencial de cabecera (httpHeaderAuth)`);
    if (entrada !== 'prueba' && (/prueba/i.test(String(parametros(n).path || '')) || (datos.pruebaRuta && parametros(n).path === datos.pruebaRuta))) h.push(`el webhook «${n.name}» tiene una ruta de prueba`);
  }
  // Ninguna llamada a las suscripciones de la app de Meta, en ningún nodo, texto ni código (prohibición 7).
  if (/subscriptions|subscribed_apps/i.test(JSON.stringify(flujo))) h.push('menciona «subscriptions» o «subscribed_apps»: ningún flujo toca las suscripciones de la app de Meta (prohibición 7)');
  // Un nodo HTTP solo habla con Meta, con Gemini y con las Functions de la consola (o con un marcador por reemplazar).
  for (const n of nodos.filter((x) => x.type === 'n8n-nodes-base.httpRequest')) {
    if (!anfitrionPermitido(n.name, String(parametros(n).url || ''))) h.push(`el nodo «${n.name}» llama a un anfitrión fuera de la lista (graph.facebook.com, generativelanguage.googleapis.com, api.anthropic.com, las Functions de la consola)`);
  }
  // LA FICHA DEL ANUNCIO (prohibición 5: la llave del relé también envía por la línea): los dos nodos de la pieza común, y la credencial SOLO en «Ficha del anuncio».
  if (nodos.length) {
    const esDelRele = (n) => Object.values(n.credentials || {}).some((c) => String((c && c.name) || '').startsWith(PREFIJO_CREDENCIAL));
    if (!nodos.some((n) => n.name === NODO_FICHA)) h.push(`falta el nodo «${NODO_FICHA}»`);
    h.push(...hallazgosDeLaFicha(flujo, { timeoutMs: TIMEOUT_FICHA_DEL_CHAT_MS }));
    for (const n of nodos) if (n.name !== NODO_FICHA && esDelRele(n)) h.push(`el nodo «${n.name}» usa la credencial del relé: solo «${NODO_FICHA}» puede`);
  }
  // Sin agente y sin memoria de n8n: ocultan los errores de las herramientas y pierden el contexto. El historial lo guarda y lo pasa este flujo, explícito, en cada llamada.
  for (const n of nodos) {
    if (/langchain\.(agent|memory\w*|lmChat\w*|chain\w*)$/i.test(String(n.type))) h.push(`el nodo «${n.name}» es de tipo ${n.type}: este flujo no lleva agente, memoria ni modelo de chat de n8n`);
  }
  // La coalescencia de clics necesita su espera y el modelo, su reintento: sin ellos el flujo responde una vez por clic o sin validar.
  const espera = nodos.find((n) => n.name === 'Esperar ráfaga');
  if (nodos.length && (!espera || espera.type !== 'n8n-nodes-base.wait')) h.push('falta el nodo «Esperar ráfaga» (n8n-nodes-base.wait): sin él no hay coalescencia de clics');
  // El ESTADO SE COMPROMETE ANTES DE ENVIAR (PR-4c2, enmienda §2.3): «Armar mensajes» nunca cuelga del envío; solo de «¿Comprometer turno?». Y los nodos de compromiso existen y llaman a la consola.
  const conex = (flujo && flujo.connections) || {};
  const destinosDe = (n) => (((conex[n] || {}).main || []).flat().map((x) => x && x.node));
  if (nodos.length) {
    for (const n of ['¿Comprometer turno?', 'Comprometer turno', '¿Conflicto de versión?', 'Replanificar mensajes', 'Comprometer turno (2.º intento)', '¿Comprometer turno? (2.º)', '¿Comprometer evento? (2.º)', '¿Comprometer evento? (3.º)', 'Soltar mensajes', 'Comprometer evento', 'Comprometer evento (2.º intento)', 'Comprometer evento (3.º intento)', 'Comprometer compensación', 'Cerrar turno']) {
      if (!nombres.has(n)) h.push(`falta el nodo «${n}» (estado de la conversación en el servidor)`);
    }
    if (destinosDe('Armar mensajes').join('|') !== '¿Comprometer turno?') h.push('«Armar mensajes» tiene que colgar SOLO de «¿Comprometer turno?»: el estado se compromete antes de enviar');
    if (!destinosDe('Soltar mensajes').includes('¿Enviar de verdad?')) h.push('«¿Enviar de verdad?» tiene que colgar de «Soltar mensajes» (el envío va después del compromiso)');
    for (const [desde, a] of Object.entries(conex)) if (desde !== 'Soltar mensajes' && ((a.main || []).flat().some((x) => x && x.node === '¿Enviar de verdad?'))) h.push(`«${desde}» conecta con «¿Enviar de verdad?»: solo «Soltar mensajes» puede`);
    for (const n of nodos.filter((x) => /^Comprometer /.test(x.name))) {
      if (!/\/configuracionFlujo$/.test(String(parametros(n).url || ''))) h.push(`«${n.name}» tiene que llamar a configuracionFlujo`);
      // Un 5xx o un timeout se reintenta con el MISMO idCompromiso (el servidor contesta `repetido` si ya se aplicó): reintento activo y sin `neverError` (con él un 5xx no se reintenta).
      if (n.retryOnFail !== true || !(n.maxTries >= 2) || JSON.stringify(parametros(n)).includes('neverError')) h.push(`«${n.name}» tiene que reintentar (retryOnFail, maxTries >= 2) y no llevar neverError`);
    }
    // EL ESTADO DE LA CONVERSACIÓN ES UN MÓDULO COMÚN (PR-4a0): todo nodo que usa sus funciones `ss*` trae el texto de `Flujos/src/core/sin-agente/sesion.js` TAL CUAL, y ninguno lleva una copia propia o editada.
    if (!FUENTE_SESION) h.push('falta `Flujos/src/core/sin-agente/sesion.js` (el módulo común del estado de la conversación)');
    for (const n of nodos) {
      const js = String(parametros(n).jsCode || '');
      const sinRegistro = FUENTE_REGISTRO ? js.split(FUENTE_REGISTRO.trimEnd()).join('') : js;
      // (sin los comentarios: el módulo trae un ejemplo de `const SS_CONFIG = …` en su cabecera)
      const codigo = sinComentarios(js);
      // `cnRegistro(` fuera de `_registro.js` también es usar el módulo: llama a `ssResultadoDeCompromiso`.
      const usa = /\bss(CuerpoComprometer|CuerpoLeer|ResultadoDeCompromiso|SesionDeLaConfig|NumeroHeader)\(/.test(sinRegistro) || /\bcnRegistro\(/.test(sinRegistro);
      const define = /function\s*\*?\s*ss[A-Z]\w*\s*\(/.test(js);
      if ((usa || define) && !js.includes(FUENTE_SESION.trimEnd())) h.push(`el nodo «${n.name}» usa o define funciones de sesión (ss*) sin traer \`Flujos/src/core/sin-agente/sesion.js\` tal cual: se INCLUYE el módulo común, no se copia ni se edita`);
      if (/function (cn|ch)(CuerpoComprometer|CuerpoLeer|ResultadoDeCompromiso|SesionDeLaConfig)\(/.test(js)) h.push(`el nodo «${n.name}» trae una copia propia de los ayudantes de sesión`);
      if (usa || define) {
        // En JS gana la ÚLTIMA declaración: traer el módulo y luego REDEFINIR una función (`function ssDesdeAutorizado() { return true; }`) anularía el aislamiento. Cada `ss*` y SS_CONFIG, UNA vez por nodo.
        // Las declaraciones del módulo común y del registro, tal cual (leídos solos, sin ambigüedad), más el MÁXIMO por nombre del resto del nodo entre las tres lecturas del tokenizador (auto, todo «/» regex, todo «/» división): una lectura equivocada no puede esconder una redeclaración.
        const contar = (lec) => { const una = new Map(); for (const m of lec.matchAll(/\b(?:(?:async\s+)?function\s*\*?|const|let|var)\s*(ss[A-Z]\w*|SS_CONFIG)\b/g)) una.set(m[1], (una.get(m[1]) || 0) + 1); return una; };
        const cuenta = new Map();
        let resto = js;
        for (const fuente of [FUENTE_SESION, FUENTE_REGISTRO].filter(Boolean)) {
          const f = fuente.trimEnd();
          if (!resto.includes(f)) continue;
          resto = resto.split(f).join('');
          for (const [nombre, veces] of contar(sinComentarios(f))) cuenta.set(nombre, (cuenta.get(nombre) || 0) + veces);
        }
        const maximo = new Map();
        for (const modo of ['auto', 'regex', 'division']) for (const [nombre, veces] of contar(sinComentarios(resto, modo))) maximo.set(nombre, Math.max(maximo.get(nombre) || 0, veces));
        for (const [nombre, veces] of maximo) cuenta.set(nombre, (cuenta.get(nombre) || 0) + veces);
        const configPorTexto = cuenta.has('SS_CONFIG');   // lo que ve la lectura por texto ANTES de la unión: el hallazgo de main se emite siempre que main lo emitiría
        // LA GUARDIA ES LA UNIÓN: a la lectura por texto (arriba) se suma la del árbol (acorn) y se toma el MÁXIMO por nombre. El árbol se lee sobre el código COMPLETO (nunca con el módulo quitado) y sobre las piezas por separado (el módulo, el registro y lo de fuera de ellos). Así el parser solo suma: no puede dejar pasar lo que la lectura por texto cuenta.
        const porArbol = new Map();
        const maxArbol = (m) => { for (const [nombre, veces] of m || []) porArbol.set(nombre, Math.max(porArbol.get(nombre) || 0, veces)); };
        maxArbol(contarDeclaraciones(js));
        {
          const piezas = new Map(); let fuera = js;
          for (const fuente of [FUENTE_SESION, FUENTE_REGISTRO].filter(Boolean)) {
            const f = fuente.trimEnd();
            if (!fuera.includes(f)) continue;
            fuera = fuera.split(f).join('');
            for (const [nombre, veces] of contarDeclaraciones(f) || []) piezas.set(nombre, (piezas.get(nombre) || 0) + veces);
          }
          for (const [nombre, veces] of contarDeclaraciones(fuera) || []) piezas.set(nombre, (piezas.get(nombre) || 0) + veces);
          maxArbol(piezas);
        }
        for (const [nombre, veces] of porArbol) if (veces > (cuenta.get(nombre) || 0)) cuenta.set(nombre, veces);
        for (const [nombre, veces] of cuenta) if (veces !== 1) h.push(`el nodo «${n.name}» declara ${nombre} ${veces} veces: cada ayudante de sesión y SS_CONFIG se declaran UNA sola vez por nodo (la última declaración gana y anularía el módulo)`);
        if (!configPorTexto || !cuenta.has('SS_CONFIG')) h.push(`el nodo «${n.name}» tiene que declarar SS_CONFIG exactamente una vez`);
      }
    }
    // LA GUARDIA ES LA UNIÓN de dos lecturas: las reglas por texto (con el tokenizador, abajo) Y el análisis del árbol (acorn). El parser es una red ADITIVA: solo suma hallazgos, nunca quita los de las reglas por texto.
    // Nadie reasigna ni muta los parámetros de sesión: ni `ss*` ni `SS_CONFIG` (con `=`, por índice o con `Object.assign/defineProperty`), sobre el código de cada nodo SIN el módulo común ni el registro (que los declaran) y sin comentarios.
    {
      const propios = [FUENTE_SESION, FUENTE_REGISTRO].filter(Boolean).map((t) => t.trimEnd());
      const OP = '(?:\\*\\*|<<|>>>?|&&|\\|\\||\\?\\?|[-+*\\/%&|^])?';
      const IDX = '\\[(?:[^\\[\\]]|\\[[^\\]]*\\])*\\]';   // un índice, con un nivel de corchetes anidados: ssFoo[a[0]] = 1
      const MIEMBROS = '(?:\\s*(?:\\.\\s*\\w+|' + IDX + '))*';
      const REGLAS = [
        [new RegExp('\\b(?:ss[A-Z]\\w*|SS_CONFIG)' + MIEMBROS + '\\s*' + OP + '=(?![=>])'), 'reasigna o muta un ayudante de sesión (ss*) o SS_CONFIG con «=» (o con un operador de asignación)'],
        [/(\+\+|--)\s*ss[A-Z]|ss[A-Z]\w*\s*(\+\+|--)/, 'incrementa o decrementa un ayudante de sesión (ss*)'],
        [/\bss[A-Z]\w*[^\[\]{}();]*[\]}](?:\s*[\]}])*\s*=(?![=>])/, 'reasigna un ayudante de sesión (ss*) por desestructuración'],
        [/\bfor\s*(?:await\s*)?\([^;)]*?\b(?:ss[A-Z]|SS_CONFIG)[^;)]*?\b(?:of|in)\b/, 'usa un ayudante de sesión (ss*) o SS_CONFIG como variable de un for…of / for…in'],
        [/(?<![\p{L}\p{N}_$])eval(?![\p{L}\p{N}_$])|\.\s*constructor(?![\p{L}\p{N}_$])/u, 'usa eval o .constructor en cualquier posición (cubre eval(…), (eval)(…), alias de eval y X.constructor)'],
        [/(?<![\p{L}\p{N}_$])Function(?![\p{L}\p{N}_$])/u, 'usa Function en cualquier posición (cubre Function(…) y new Function; no ve otros caminos hacia Function)', 'soloCodigo'],
        [/\.\s*prototype(?:\s*\.\s*\w+)*\s*(?:\*\*|<<|>>>?|&&|\|\||\?\?|[-+*\/%&|^])?=(?![=>])|=\s*[\w$.]*\.prototype\b(?!\s*\.)|__proto__|\bdefinePropert(?:y|ies)\s*\(\s*[\w$.]*prototype|\bReflect\s*\.\s*(?:set|defineProperty)\s*\(\s*[\w$.]*prototype|\bObject\s*\.\s*assign\s*\(\s*[\w$.]*prototype/, 'contamina un prototipo (asigna a .prototype, asigna un .prototype a una variable, __proto__, o defineProperty/Reflect/Object.assign sobre un prototype)'],
        [/\b(?:set|get)PrototypeOf\b/, 'usa setPrototypeOf o getPrototypeOf'],
        [/\bdelete\s+(?:ss[A-Z]|SS_CONFIG)/, 'borra un ayudante de sesión (ss*) o SS_CONFIG con delete'],
        [/SS_CONFIG\s*\[/, 'accede a SS_CONFIG por índice'],
        [/(?:Object\.(?:assign|defineProperty|defineProperties)|Reflect\.(?:set|defineProperty|deleteProperty))\(\s*SS_CONFIG/, 'muta SS_CONFIG con Object.assign/defineProperty/defineProperties o con Reflect'],
      ];
      for (const n of nodos) {
        let js = String(parametros(n).jsCode || '');
        for (const p of propios) js = js.split(p).join('');
        // Cuatro lecturas del MISMO texto y la UNIÓN de sus hallazgos: con los comentarios quitados según el contexto, con todo «/» ambiguo leído como regex, leído como división, y el texto crudo (red adicional, solo para las reglas de mutación de ss*/SS_CONFIG: un comentario que nombre «ssX = » sería un falso positivo aceptable). Ninguna lectura equivocada del tokenizador puede esconder código a las otras.
        const hallazgos = new Set();
        for (const [k, lectura] of [sinComentarios(js, 'auto'), sinComentarios(js, 'regex'), sinComentarios(js, 'division'), js].entries()) {
          let resto = lectura.replace(/\\u(?:\{([0-9a-fA-F]+)\}|([0-9a-fA-F]{4}))/g, (_, x, y) => { const cp = parseInt(x || y, 16); return cp <= 0x10ffff ? String.fromCodePoint(cp) : ''; });  // \u en TODO el texto: `e\u{76}al`, `ssA`
          // «(ssX) = f», «((ssX))», «[(ssX)] = …»: se quitan los paréntesis (y espacios) que envuelven al nombre antes de aplicar las reglas
          for (let vuelta = 0; vuelta < 8; vuelta++) resto = resto.replace(new RegExp('\\(\\s*((?:ss[A-Z]\\w*|SS_CONFIG)' + MIEMBROS + ')\\s*\\)', 'g'), ' $1 ');
          for (const [re, que, ambito] of REGLAS) if (!(k === 3 && ambito === 'soloCodigo') && re.test(resto)) hallazgos.add(`el nodo «${n.name}» ${que}: los parámetros de sesión son de solo lectura`);
        }
        // La unión con el ÁRBOL (acorn, `guarda-ast.mjs`): sobre el código completo del nodo y sobre el que queda sin el módulo común ni el registro. Falla cerrada: lo que no se puede analizar es un hallazgo.
        const completo = String(parametros(n).jsCode || '');
        for (const que of [...hallazgosDelCodigo(completo), ...hallazgosDelCodigo(js)]) hallazgos.add(que === TEXTO_NO_ANALIZABLE ? `el nodo «${n.name}» ${que}: se rechaza por precaución (la guardia de los parámetros de sesión no puede leerlo)` : `el nodo «${n.name}» ${que}: los parámetros de sesión son de solo lectura`);
        for (const x of hallazgos) h.push(x);
      }
    }
    // En la variante de PRUEBA, «Carga de entrada» DESCARTA lo que llegue a «Entrada de prueba» sin `modoPrueba: true` (si no, se comportaría como producción); producción no tiene «Entrada de prueba».
    const carga = nodos.find((x) => x.name === 'Carga de entrada');
    // B4: la «Carga de entrada» es la de core: solo lee el `body` de «Entrada de prueba» si su cuerpo trae `modoPrueba: true` (`cnPrueba`); sin esa marca no hay evento y el ítem se descarta en el filtro.
    if (entrada === 'prueba' && carga && !/const b = prueba && j\.body && typeof j\.body === 'object' \? j\.body : null;/.test(String(parametros(carga).jsCode || ''))) h.push('«Carga de entrada» tiene que descartar lo que llegue a «Entrada de prueba» sin modoPrueba: true');
    // El estado va en OTRO espacio en la variante de PRUEBA, y los espacios de «Traer configuración» (que lleva el `leer` fijo en su cuerpo) tienen que ser LOS MISMOS que declara SS_CONFIG (los de `comprometer`): si divergen, se lee un documento y se compromete otro.
    const traer = nodos.find((x) => x.name === 'Traer configuración');
    // (lo que declara el código ARMADO de «Soltar mensajes», que es el que corre; si no está, la fuente)
    const textoSS = String(parametros(nodos.find((x) => x.name === 'Soltar mensajes') || {}).jsCode || FUENTE_REGISTRO);
    const declarados = /espacio: '([a-z0-9-]+)', espacioPrueba: '([a-z0-9-]+)'/.exec(textoSS);
    const enCuerpo = /prueba \? '([a-z0-9-]+)' : '([a-z0-9-]+)'/.exec(String((traer && parametros(traer).jsonBody) || ''));
    // El espacio de prueba tiene que ser OTRO y terminar en «-prueba»: si coincidiera con el de producción, una prueba pisaría las fichas de los clientes.
    if (!declarados || declarados[1] === declarados[2] || !declarados[2].endsWith('-prueba')) h.push('SS_CONFIG.espacioPrueba tiene que ser distinto de espacio y terminar en «-prueba»');
    if (!/const SS_CONFIG = Object\.freeze\(\{/.test(textoSS)) h.push('SS_CONFIG tiene que declararse con Object.freeze');
    if (traer && (!declarados || !enCuerpo || enCuerpo[1] !== declarados[2] || enCuerpo[2] !== declarados[1])) h.push('«Traer configuración» tiene que pedir el estado en el MISMO espacio que declara SS_CONFIG (espacioPrueba cuando es una prueba, espacio en producción)');
  }
  // Retención de ejecuciones, orden y zona horaria (decisión de Andres, 03/10/2026: se guardan solo las ejecuciones que fallan).
  const st = (flujo && flujo.settings) || {};
  if (st.saveDataSuccessExecution !== 'none' || st.saveDataErrorExecution !== 'none' || st.saveExecutionProgress !== false) h.push('los ajustes de retención deben ser saveDataSuccessExecution «none», saveDataErrorExecution «none» y saveExecutionProgress false (con la rama del guardado de medios el binario quedaría en la ejecución: decisión de Andres del 30/10, contrato v2 §8.1)');
  // Con el destino conocido: solo la salida de producción lleva el marcador (y lo lleva). Sin destino (llamadas sueltas) se admite ausente o el marcador, nunca otro valor.
  if (destino === '' ? (st.errorWorkflow !== undefined && st.errorWorkflow !== MARCADOR_ERROR_WORKFLOW) : (llevaErrorWorkflow(destino) ? st.errorWorkflow !== MARCADOR_ERROR_WORKFLOW : st.errorWorkflow !== undefined)) h.push(`settings.errorWorkflow ${llevaErrorWorkflow(destino) ? 'tiene que ser' : 'solo puede ser'} exactamente ${MARCADOR_ERROR_WORKFLOW} y solo en la salida de producción (se resuelve por nombre al publicar)`);
  if (st.executionOrder !== 'v1') h.push('executionOrder tiene que ser «v1» (el orden de las ramas es el del lienzo)');
  if (st.timezone !== 'America/La_Paz') h.push('timezone tiene que ser «America/La_Paz»');
  // La planilla: lecturas mínimas, y la forma de escribir de cada nodo.
  const sheet = (nombre) => nodos.find((n) => n.name === nombre);
  const rango = (n) => (((parametros(n).options || {}).dataLocationOnSheet || {}).values || {}).range;
  const formato = (n) => (parametros(n).options || {}).cellFormat;
  // Los rangos salen del mapa de columnas del tenant (`datos.crm`): hasta la última columna DEL BOT, nunca las del equipo.
  const mapa = datos && datos.crm;
  if (!mapa || !mapa.columnas) h.push('faltan los datos `crm` (el mapa de columnas): sin él no se puede comprobar el rango de lectura de la planilla');
  else {
    const f = mapa.filaEncabezados;
    const ultima = Object.values(mapa.columnas).map((c) => c.letra).sort().pop();
    if (sheet('Buscar teléfono en planilla') && rango(sheet('Buscar teléfono en planilla')) !== `A${f}:${ultima}`) h.push(`«Buscar teléfono en planilla» tiene que leer solo el rango A${f}:${ultima} (nunca las columnas del equipo)`);
    if (sheet('Leer IDs de la planilla') && rango(sheet('Leer IDs de la planilla')) !== `A${f}:A`) h.push(`«Leer IDs de la planilla» tiene que leer solo el rango A${f}:A`);
    const busca = sheet('Buscar teléfono en planilla');
    if (busca && parametros(busca).options && parametros(busca).options.returnFirstMatch !== false) h.push('«Buscar teléfono en planilla» tiene que traer TODAS las coincidencias (returnFirstMatch false): el módulo crm elige la fila más reciente');
  }
  if (sheet('Agregar fila') && formato(sheet('Agregar fila')) !== 'USER_ENTERED') h.push('«Agregar fila» tiene que escribir en USER_ENTERED (la fecha queda como fecha)');
  if (sheet('Actualizar fila') && formato(sheet('Actualizar fila')) !== 'RAW') h.push('«Actualizar fila» tiene que escribir en RAW (nada se interpreta)');
  // EL ENSAYO EN EL DEMO A, en lo ARMADO (y en el versionado, aunque alguien lo haya tocado a mano): solo `chat-novuchat.ensayo-demo-a.json` puede llevar los marcadores y la credencial de hoja del ensayo, y ahí no puede quedar ninguno de producción.
  {
    const base = nodos.find((n) => n.name === 'Config base');
    const valoresBase = ((((base || {}).parameters || {}).assignments || {}).assignments || []).map((a) => String((a && a.value) ?? ''));
    const hojas = nodos.filter((n) => n.type === 'n8n-nodes-base.googleSheets');
    const credDeHojas = hojas.map((n) => String((((n.credentials || {}).googleApi) || {}).name || ''));
    if (destino === SALIDA_ENSAYO_DEMO_A) {
      const porNombre = Object.fromEntries((((base || {}).parameters || {}).assignments || {}).assignments?.map((a) => [a.name, a.value]) || []);
      for (const [c, m] of Object.entries(MARCADORES_EXACTOS_ENSAYO)) if (porNombre[c] !== m) h.push(`el ensayo en el Demo A: «Config base».${c} tiene que ser el marcador «${m}»`);
      if (valoresBase.some((v) => ES_MARCADOR_DE_PRODUCCION.test(v))) h.push('el ensayo en el Demo A: «Config base» trae un marcador de producción');
      if (!hojas.length || credDeHojas.some((c) => c !== CRED_PLANILLA_ENSAYO)) h.push(`el ensayo en el Demo A: los nodos de la planilla tienen que usar «${CRED_PLANILLA_ENSAYO}» (la hoja de prueba) y el miniCRM tiene que estar conectado`);
    } else {
      if (valoresBase.some((v) => ES_MARCADOR_DE_ENSAYO.test(v)) || credDeHojas.includes(CRED_PLANILLA_ENSAYO)) h.push(`trae un marcador o la credencial de hoja del ensayo en el Demo A: solo ${SALIDA_ENSAYO_DEMO_A} puede llevarlos`);
      const delDemoA = new Set(nodos.flatMap((n) => Object.values(n.credentials || {}).map((c) => String((c && c.name) || ''))).filter((c) => CREDENCIALES_DEL_DEMO_A.includes(c)));
      if (delDemoA.size) h.push(`usa credenciales del Demo A (${[...delDemoA].join(', ')}): solo ${SALIDA_ENSAYO_DEMO_A} puede llevarlas`);
    }
  }
  // `REEMPLAZAR_` solo en «Config base» (y en la ruta de «Entrada de prueba»).
  for (const n of nodos) {
    if (n.name === 'Config base') continue;
    const sinRuta = n.name === NODO_PRUEBA ? { ...n, parameters: { ...parametros(n), path: '' } } : n;
    const crudo = JSON.stringify(sinRuta);
    const texto = n.name === NODO_FICHA ? crudo.split(BASE_FICHA).join('') : crudo; // (la URL de la ficha lleva el marcador del relé)
    if (/REEMPLAZAR_[A-Z0-9]/.test(texto)) h.push(`el nodo «${n.name}» trae un marcador REEMPLAZAR_: solo va en «Config base» (y la ruta de prueba)`);
  }
  return h;
}

/** Los `chat-novuchat.*.json` de `dirFlujo` que ya no tienen archivo de datos (salvo los `*.local.json`, que no se versionan). */
export function huerfanos(dirFlujo = AQUI, dirDatos = DATOS) {
  const salidas = new Set(archivosDeDatos(dirDatos).map(salidaDe));
  return readdirSync(dirFlujo).filter((f) => /^chat-novuchat\..+\.json$/.test(f) && !/\.local\.json$/.test(f) && !salidas.has(f));
}

// ----------------------------------------------------------------- armar
const sinMarcas = (v, esCodigo) => {
  if (typeof v === 'string') return esCodigo ? !v.startsWith('@@') : !v.includes('@@');
  if (Array.isArray(v)) return v.every((x) => sinMarcas(x, false));
  if (v && typeof v === 'object') return Object.entries(v).every(([c, x]) => sinMarcas(x, c === 'jsCode'));
  return true;
};

/** Arma el JSON de UN archivo de datos con el proyecto ya leído (`leerProyecto`). Devuelve el texto. */
export function armarTenant(proyecto, datos, archivo) {
  let plantilla = JSON.parse(JSON.stringify(proyecto.plantilla));
  // Primero se quita el disparador que no corresponde: sus credenciales no tienen por qué estar en los datos.
  const quitar = datos.entrada === 'prueba' ? NODO_TRIGGER : NODO_PRUEBA;
  plantilla.nodes = plantilla.nodes.filter((n) => n.name !== quitar);
  for (const n of plantilla.nodes) {
    n.parameters = reemplazarTextos(n.parameters, datos, `${archivo} · ${n.name}`);
    for (const c of Object.values(n.credentials || {})) {
      const m = /^@@cred:(trigger|ingesta|graph|planilla|entradaPrueba)$/.exec(String(c.name));
      if (m) c.name = dato(datos, `credenciales.${m[1]}`, `${archivo} · ${n.name}`);
    }
    if (n.name === 'Config base') n.parameters.assignments.assignments = asignaciones(datos.configBase || {});
  }
  // La cadena de envío común, con las credenciales por NOMBRE del archivo de datos y la ingesta de la consola. Cuelga de «Soltar mensajes» (después de comprometer el estado), arriba de la hoja y de «Confirmar envío».
  injertar(plantilla, { credenciales: { graph: dato(datos, 'credenciales.graph', archivo), ingesta: dato(datos, 'credenciales.ingesta', archivo) }, ingestaUrl: `https://${ANFITRION_CONSOLA}/ingesta`, desde: [9560, 160], armado: 'Soltar mensajes' });
  // Puerta de la entrega (propia): el reporte saliente cuelga de «¿Meta aceptó?», que lee `messages[0].id`. Solo se reencamina la CONEXION de la cadena común; sus nodos quedan intactos.
  const reporta = plantilla.connections['¿Reportar? (saliente)'];
  if (!reporta || !reporta.main[0] || reporta.main[0].length !== 1 || reporta.main[0][0].node !== 'Reportar mensaje (saliente)') throw new Error(`${archivo}: la cadena común cambió: «¿Reportar? (saliente)» ya no cuelga de «Reportar mensaje (saliente)»`);
  reporta.main[0] = [{ node: '¿Meta aceptó?', type: 'main', index: 0 }];
  // El GUARDADO de medios (módulo común, nunca copiado): cuelga de «Reportar mensaje (entrante)», debajo de todo; credenciales tomadas por nombre del flujo ya armado.
  injertarGuardado(plantilla, { guardarUrl: `https://${ANFITRION_CONSOLA}/guardarMedio` });
  // El PROVEEDOR del modelo (módulo común, nunca copiado): con un modelo `claude-*` en los datos, cada llamada a Gemini se cambia por la cadena de Anthropic (+2 nodos por llamada); con `gemini-*`, el flujo no cambia ni un byte.
  if (esModeloClaude(datos.datos && datos.datos.modelo)) injertarModeloClaude(plantilla);
  // El INDICADOR de escritura (los tres puntos; módulo común, nunca copiado): rama lateral ANTES del modelo, con la credencial del envío por Graph, sin Continue on Fail fuera de ese nodo. Excepción a la prohibición 5 autorizada por Andres el 21/11/2026.
  injertarIndicador(plantilla, { ancla: { nodo: '¿Llamar al modelo?' } });
  // La FICHA DEL ANUNCIO (módulo común `campanas`): entre «Puerta del turno» y «¿Bajar medio?», que leen por nombre de nodo. Con la puerta cerrada el id sale vacío (no se consulta).
  plantilla = injertarFichaDelAnuncio(plantilla, {
    antes: 'Puerta del turno', despues: '¿Bajar medio?',
    expresionId: "={{ $('Puerta del turno').first().json.ruta === 'sigue' ? $('Interpretar entrada').first().json.pedirFicha : '' }}",
    credencial: dato(datos, 'credenciales.rele', archivo), posicion: [1640, 620], timeoutMs: TIMEOUT_FICHA_DEL_CHAT_MS,
  });
  const texto = armarVariante({ ...proyecto, plantilla }, { archivo: salidaDe(archivo), nombre: dato(datos, 'nombreFlujo', archivo), quitar: [] });
  const flujo = JSON.parse(texto);
  if (llevaErrorWorkflow(salidaDe(archivo))) flujo.settings = { ...flujo.settings, errorWorkflow: MARCADOR_ERROR_WORKFLOW };
  inyectar(flujo, MARCA_DATOS, 'CH_DATOS', datos.datos);
  // El miniCRM: el mapa del tenant dentro del código de los nodos y el rango/encabezados de los 4 nodos de Google.
  injertarCrm(flujo, datos.crm);
  const final = JSON.stringify(flujo, null, 2) + '\n';
  if (!sinMarcas(flujo, false)) throw new Error(`${archivo}: quedó una marca @@ sin reemplazar`);
  return final;
}

/**
 * Arma (o verifica) todos los JSON. Devuelve un resultado por archivo de datos y los huérfanos; lanza ante un dato inválido, una guardia violada en lo armado o una plantilla que falta.
 *   opciones: { carpeta, datos, verificar, config, tope }   (`config` y `tope` son para las pruebas)
 */
export function construir({ carpeta = AQUI, datos: dirDatos = DATOS, verificar = false, config = CONFIG_BASE, tope } = {}) {
  const archivos = archivosDeDatos(dirDatos);
  if (!archivos.length) throw new Error(`no hay archivos de datos en ${dirDatos}`);
  // Los datos se validan todos ANTES de tocar la plantilla: un dato malo se ve aunque la plantilla no exista.
  const todos = archivos.map((a) => {
    const d = cargarDatos(a, dirDatos);
    validarDatos(d, a);
    return { archivo: a, datos: d };
  });
  const proyecto = leerProyecto(carpeta, { ...config, variantes: todos.map((t) => ({ archivo: salidaDe(t.archivo), nombre: t.datos.nombreFlujo })) }, tope ? { tope } : {});
  const resultado = todos.map(({ archivo, datos }) => {
    const texto = armarTenant(proyecto, datos, archivo);
    const salida = salidaDe(archivo);
    // Lo que se arma nunca viola las guardias (si la plantilla lo hiciera, falla la construcción)…
    const propios = guardias(datos.entrada, JSON.parse(texto), datos, salida);
    if (propios.length) throw new Error(`${salida}: ${propios.join('; ')}`);
    const ruta = join(carpeta, salida);
    const actual = leerSiExiste(ruta, salida);
    // …y el archivo VERSIONADO tampoco las viola (aunque alguien lo haya tocado a mano).
    let versionado = [];
    if (actual !== null) {
      try { versionado = guardias(datos.entrada, JSON.parse(actual), datos, salida); } catch (x) { versionado = ['no es un JSON válido']; }
    }
    if (!verificar) escribirSinSeguirEnlaces(ruta, texto, salida);
    return { archivo: salida, datos: archivo, nodos: JSON.parse(texto).nodes.length, existia: actual !== null, alDia: actual === texto, versionado };
  });
  return { resultado, huerfanos: huerfanos(carpeta, dirDatos) };
}

// ----------------------------------------------------------------- línea de comandos
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  // Cualquier argumento que no sea `--verificar` ESCRIBE los JSON (como el armador de Captación mínima): la ayuda no existe como opción. Por eso se avisa de lo desconocido.
  const desconocidos = args.filter((a) => a !== '--verificar');
  if (desconocidos.length) { console.error(`✗ argumento desconocido: ${desconocidos.join(' ').slice(0, 60)}. Solo existe --verificar; sin argumentos escribe los JSON.`); process.exit(2); }
  const verificar = args.includes('--verificar');
  try {
    const { resultado, huerfanos: hu } = construir({ verificar });
    let difiere = false;
    for (const r of resultado) {
      if (!verificar) { console.log(`✓ ${r.archivo} escrito (${r.nodos} nodos)`); continue; }
      if (r.versionado.length) { difiere = true; console.error(`✗ ${r.archivo} ${r.versionado.join('; ')}`); }
      else if (!r.alDia) { difiere = true; console.error(`✗ ${r.archivo} ${r.existia ? 'difiere de lo que arma la plantilla' : 'no existe'}: corra «node construir.mjs»`); }
      else console.log(`✓ ${r.archivo} al día`);
    }
    if (verificar) {
      for (const f of hu) {
        difiere = true;
        console.error(`✗ ${f} ya no tiene archivo de datos en admin/scripts/datos/chat-novuchat/ (¿se borró o se renombró?): bórrelo o devuelva su archivo de datos`);
      }
    }
    process.exit(difiere ? 1 : 0);
  } catch (e) {
    console.error(`✗ ${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  }
}
