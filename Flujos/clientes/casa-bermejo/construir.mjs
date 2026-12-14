#!/usr/bin/env node
/**
 * =============================================================================
 * construir.mjs — arma los JSON del flujo de venta de Casa Bermejo (tenant casa-bermejo) desde la plantilla y los datos
 * =============================================================================
 *
 *   node Flujos/clientes/casa-bermejo/construir.mjs               escribe casa-bermejo.json y casa-bermejo.prueba.json
 *   node Flujos/clientes/casa-bermejo/construir.mjs --verificar   no escribe: sale 1 si un JSON versionado difiere de lo que se arma o viola una guardia
 *   node Flujos/clientes/casa-bermejo/construir.mjs --publicable [--flujo <json>] [--datos <json>]
 *                                                       no escribe: sale 0 si se puede publicar, 1 si no, 2 si los argumentos están mal. HOY SALE 1: quedan marcadores REEMPLAZAR_*. Además corre las guardias de lo armado (`guardias`) y, con `--datos <archivo>.local.json`, la comparación del receptor con su origen
 *   node Flujos/clientes/casa-bermejo/construir.mjs --local --datos <archivo>.local.json [--salida <directorio>]
 *                                                       arma casa-bermejo.local.json y casa-bermejo.prueba.local.json con los valores de un archivo LOCAL (ignorado por git, nunca versionado); no toca los versionados ni imprime valores
 *   (cualquier otro argumento se rechaza)
 *
 * ESTADO: flujo completo (PR-3), 47 nodos: la entrada verificada del receptor, la entrada y la configuración, la puerta del turno (comercio no operativo, uso extendido y pausa por Tomar), los medios, la conversación
 * (una llamada al modelo que conversa y propone el pedido; el código valida contra el catálogo y calcula el total), el cobro REAL con el QR del comercio y su cotejo, los avisos al comercio y la salida.
 * `--publicable` sigue fallando mientras queden marcadores `REEMPLAZAR_*`, la plantilla `pedido_registrado` sin aprobar o el costo de entrega sin declarar.
 *
 * QUÉ HACE. `flujo.plantilla.json` es el flujo sin el código, sin los datos y sin la entrada del receptor. El código de los nodos lo arma el armador genérico `../../src/core/sin-agente/construir.mjs` (importado, no copiado):
 *   - `@@dato:a.b.c@@` por ese dato; `@@cred:ingesta|graph|entradaPrueba|gemini` por el nombre de credencial del archivo de datos;
 *   - `@@medio:<paquete>`: los módulos comunes de medios (`Flujos/src/core/medios/*.js`) se INCLUYEN desde su fuente, nunca se copian;
 *   - `@@vd:<nodo>`: un nodo común NEUTRO: cuatro salen de core (`core/sin-agente/turno` y `core/sin-agente/venta-digital`) y solo `resumen-del-turno` y `_comun` son de `../../src/modulos/venta-digital/nodos/`; con las librerías y `_comun.js` delante (lo mismo que el modo `todo` del armador genérico, pero leyendo de la base común);
 *   - LA ENTRADA VERIFICADA DEL RECEPTOR (6 nodos) se INCLUYE leyéndolos POR NOMBRE de `../../src/core/receptor/entrada-del-receptor.plantilla.json` (core, solo lectura): `--verificar` falla si difieren de su origen;
 *   - LA CADENA DE ENVÍO es común (`../../src/core/sin-agente/envio.mjs`, `injertar()`), con las credenciales por NOMBRE;
 *   - dos variantes: PRODUCCIÓN (con el receptor y sin «Entrada de prueba») y PRUEBA (al revés).
 *
 * LOS DATOS son `admin/scripts/datos/casa-bermejo/casa-bermejo.json` (zona Tenants: solo marcadores `REEMPLAZAR_*`, nunca un token, una ruta de webhook real, un teléfono ni un identificador de Meta).
 */
import { closeSync, constants, openSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { armarVariante, leerProyecto } from '../../src/core/sin-agente/construir.mjs';
import { injertar } from '../../src/core/sin-agente/envio.mjs';
import { hallazgosDelGuardado, injertarGuardado, NODOS_DE_INGESTA_DEL_GUARDADO, URL_DESCARGA_GUARDADO } from '../../src/core/sin-agente/guardado.mjs';
import { hallazgosDelIndicador, injertarIndicador } from '../../src/core/indicador/indicador-escritura.mjs';
import { fuentesDeLaCadenaComun, hallazgosDelGuardadoSaliente, injertarGuardadoSaliente, NODOS_DE_INGESTA_DEL_GUARDADO_SALIENTE, URL_DESCARGA_SALIENTE } from '../../src/core/sin-agente/guardado-saliente.mjs';
import { textosDeHallazgos as hallazgosDeExpresionesN8n } from '../../src/core/sin-agente/expresiones.mjs';
import { problemasDeReferencias } from '../../src/core/sin-agente/referencias.mjs';
// El miniCRM (módulo `crm`, 14/12/2026): la rama de 8 nodos se GENERA con `ramaCrm` (no se copia), con el mismo armado que Walisuma; los nombres de sus nodos y de su credencial salen del módulo de venta digital.
import { hallazgosCrm, injertarCrm, ramaCrm, rutasPaqueteCrmSenales, urlEncabezados, validarMapaCrm } from '../../src/modulos/crm/construir-crm.mjs';
import { CREDENCIAL_CRM, NODOS_DE_CRM } from '../../src/modulos/venta-digital/construir-venta.mjs';
// B4 (24/11/2026): el carrito del catálogo web (módulo catalogo-web, común): el webhook, su guardia y la rama que lo lee en «Carga de entrada».
import { cargaConCarrito, hallazgosDelCarrito, injertarCarrito, marcadorDeRuta, WEBHOOK_DEL_CARRITO } from '../../src/modulos/catalogo-web/carrito-del-catalogo.mjs';


export const AQUI = dirname(fileURLToPath(import.meta.url));
export const ARCHIVO_DE_DATOS = join(AQUI, '../../../admin/scripts/datos/casa-bermejo/casa-bermejo.json');
export const ORIGEN_DEL_RECEPTOR = join(AQUI, '../../src/core/receptor/entrada-del-receptor.plantilla.json');
// 47 + los 9 de la rama común del GUARDADO de medios (Flujos/src/core/sin-agente/guardado.mjs, contrato M1↔M2 del 29/10/2026 y v2 del 30/10):
// +1 nodo (`Traer catálogo`, 57): excepción APROBADA por Andres el 12/11/2026 (docs/versiones-por-cliente.md, «Estado al 12/11/2026 (Casa Bermejo)»). Excepción declarada por Andres el 29/10/2026 para el guardado de medios, +9 nodos desde el contrato v2 del 30/10 (eran 11): docs/versiones-por-cliente.md.
// +4: la rama del guardado de la IMAGEN SALIENTE del asistente (QR por media id; plan del 16/11/2026, bloque 2a): «Preparar guardado (saliente)», «Pedir imagen a Meta…», «Descargar imagen de Meta…» y «Guardar imagen enviada». 57 → 61: aprobación de Andres pendiente (docs/versiones-por-cliente.md).
// +1 el webhook «Carrito del catálogo» (B4; excepción de tope aprobada por Andres, D9-a, 24/11/2026: 63 → 64): solo en la variante de producción (la de prueba queda en 58). docs/versiones-por-cliente.md.
// +8 la rama del miniCRM (`ramaCrm`, módulo `crm`; 14/12/2026, reclamo de Andres: Casa Bermejo estaba en producción sin miniCRM, y todos los comercios lo llevan; mismo caso que Walisuma, 56 → 64): 64 → 72, declarado en docs/versiones-por-cliente.md.
export const TOPE_DE_NODOS = 72; // +2 el indicador de escritura (21/11/2026, Andres)
// El tenant de este flujo para el marcador de la ruta del webhook del carrito (`REEMPLAZAR_RUTA_CARRITO_CASA_BERMEJO`).
export const TENANT = 'casa-bermejo';
export const FLUJO_PRODUCCION = 'casa-bermejo.json';
export const FLUJO_PRUEBA = 'casa-bermejo.prueba.json';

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

/** El config del armador genérico. Vive aquí y no en un `construir.config.json`: el saneo del repo público trata todo JSON bajo `Flujos/` como un export de n8n. */
export const CONFIG = {
  plantilla: 'flujo.plantilla.json',
  raiz: '../..',
  // La base común de las ventas digitales (cobro, avisos, el motor de la conversación y el carrito: prefijos `cb`, `av`, `vd` y `vc`) y, al final, lo PROPIO de Casa Bermejo (`bm.js`: datos, textos y `CN_TENANT`; `bm-venta.js`: la decisión de la venta).
  librerias: ['../../src/modulos/venta-digital/cobro.js', '../../src/modulos/venta-digital/diferencias.js', '../../src/modulos/pedidos/comprobante-diferencias.js', '../../src/modulos/venta-digital/avisos.js', '../../src/modulos/venta-digital/conversacion.js', '../../src/modulos/venta-digital/carrito.js', '../../src/modulos/venta-digital/catalogo-externo.js', '../../src/modulos/pedidos/confirmar-pedido.js', '../../src/modulos/pedidos/pedido-del-carrito.js', '../../src/modulos/productos/palabra-tolerante.js', '../../src/modulos/catalogo-web/boton-del-catalogo.js', '../../src/core/texto/utilidades-de-texto.js', '../../src/core/texto/celular.js', '../../src/core/texto/textos-de-tienda.js', '../../src/modulos/venta-digital/montos-del-texto.js', '../../src/modulos/pedidos/paso-de-pedido.js', 'src/lib/bm.js', 'src/lib/bm-venta.js'],
  comun: ['../../src/modulos/venta-digital/nodos/_comun.js'],
  paquetes: {
    mensajes: ['../../src/core/sin-agente/mensajes.js'],
    // Con la negativa sin respaldo (pieza común del core, 09/12/2026): lo que el modelo niega o dice no saber pasa con recepción (`bmModeloNoSabe`). «Armar mensajes» resuelve la redacción del modelo.
    filtro: ['../../src/core/texto/filtro-redaccion.js', '../../src/core/texto/negativa-sin-respaldo.js'],
    // Pedido de baja por texto (pieza común del core): `bjPideBaja` en «Decidir turno» y `bjTextoBaja` en «Armar mensajes».
    baja: ['../../src/core/conversacion/baja.js'],
    // «Asistente virtual con IA» en todo texto que lo nombra (pieza común del core): lo usa `bmSeguro` en «Armar mensajes».
    identidad: ['../../src/core/texto/identidad.js'],
    // El catálogo por código (B2, comunes del módulo Productos y del core de texto): la lista de categorías y productos con «Ver más» (`lc*`, `ic*`) y los párrafos (`ctParrafos`). El botón «Ver catálogo» (`cw*`) va con las librerías (lo usa `bmEnlaceCatalogo` en todo nodo).
    'lista-catalogo': ['../../src/core/texto/parrafos.js', '../../src/modulos/productos/lista-de-catalogo.js', '../../src/modulos/productos/intencion-de-catalogo.js', '../../src/modulos/productos/campana-de-area.js'],
    'm-transcripcion': ['../../src/core/medios/preparar-transcripcion.js'],
    'm-imagen': ['../../src/core/medios/anuncio-por-titular.js', '../../src/core/medios/preparar-imagen.js'],
    'm-no-aceptado': ['../../src/core/medios/medio-no-aceptado.js'],
    // Módulo común de Pedidos: lo que el flujo reporta con `qr_enviado` para que el servidor cree el pedido `wa_<referencia>` (solo ids, cantidades y entrega; nunca precios).
    'pedidos-qr': ['../../src/modulos/pedidos/qr-del-pedido.js', '../../src/modulos/pedidos/contacto-del-pedido.js'],
    // La plantilla del aviso fuera de la ventana («código para las dos», común con Walisuma): `apPlantillaAviso`, `apParametrosConsulta`.
    'aviso-plantilla': ['../../src/modulos/pedidos/aviso-plantilla.js'],
    // Los nodos comunes neutros (zona venta-digital): se piden con `@@vd:<nodo>`.
    'vd-carga-de-entrada': ['../../src/core/sin-agente/turno/carga-de-entrada.js'],
    'vd-config-del-negocio': ['../../src/core/sin-agente/venta-digital/config-del-negocio.js'],
    'vd-normalizar-entrada': ['../../src/core/sin-agente/venta-digital/normalizar-entrada.js'],
    'vd-puerta-del-turno': ['../../src/core/sin-agente/turno/puerta-del-turno.js'],
    'vd-resumen-del-turno': ['../../src/modulos/venta-digital/nodos/resumen-del-turno.js'],
    // El miniCRM (módulo `crm`, comunes): lo que usa «Armar mensajes» para decidir y armar el prospecto (`crmPlanillaDeVenta`, `crmProspectoDeVenta`) y el código de los nodos de la rama (`crm.js`, el adaptador de señales y los nodos de prospecto y de decidir fila).
    'crm-venta': ['../../src/modulos/crm/prospecto-de-venta.js', '../../src/modulos/crm/planilla-de-venta.js'],
    ...Object.fromEntries(Object.entries(rutasPaqueteCrmSenales()).map(([k, rutas]) => [k, rutas.map((r) => relative(AQUI, r))])),
  },
  variantes: [
    { archivo: FLUJO_PRODUCCION, quitar: 'Entrada de prueba', nombre: 'se toma de los datos' },
    { archivo: FLUJO_PRUEBA, quitar: [], nombre: 'se toma de los datos' },
  ],
};

/** Los nodos que los módulos comunes de medios leen por contrato. */
export const NODOS_CONTRATO_MEDIOS = ['Normalizar entrada', 'Config del negocio', 'Obtener URL del medio (general)', 'Preparar transcripción', 'Preparar imagen', 'Medio no aceptado'];
const NODO_PRUEBA = 'Entrada de prueba';
const NODO_RECEPTOR = 'Entrega del receptor';
export const NODOS_DEL_RECEPTOR = [NODO_RECEPTOR, 'Verificar firma con el receptor', '¿Firma válida?', 'Aceptar (200)', 'Rechazar (401)', 'Descartar repetidos'];
const ANFITRION_CONSOLA = 'us-east1-novuchat-demo.cloudfunctions.net';
/** Los anfitriones de la plataforma de la tienda a los que «Traer catálogo» puede llevar el Bearer del tenant: dominio EXACTO, sin puerto ni comodín. Ampliarlo (la producción de NovuTienda) es un cambio revisado, no un dato que ponga quien publica. */
// El dominio propio de la tienda de producción (NovuTienda, 13/12/2026: mismas rutas /api, mismo Bearer y misma clave de firma) entra con y sin «www»; el .web.app de producción se queda.
export const ANFITRIONES_TIENDA = ['novutienda-sitio-stg.web.app', 'casabermejo-prod.web.app', 'casasmartbermejo.com', 'www.casasmartbermejo.com'];
/**
 * La URL del VERIFICADOR INTERNO del receptor de WhatsApp-Modular: una CONSTANTE (no secreta), documentada en `WhatsApp-Modular/docs/25-receptor-de-clientes.md` §B7.
 * Vive en un segundo puerto del receptor que el proxy NO publica: solo la alcanza la red interna de Docker. Es el ÚNICO valor, distinto del marcador, que se acepta para
 * `receptor.urlVerificador` y para la URL del nodo «Verificar firma con el receptor»; comparación EXACTA (ni otro host, ni `https`, ni otro puerto, ni otra ruta, ni consulta, ni mayúsculas).
 * Los datos VERSIONADOS conservan el marcador: la constante entra solo por el archivo de datos local o por la guardia de lo armado.
 */
export const URL_VERIFICADOR_INTERNO = 'http://receptor-clientes:8081/v1/interno/verificar';
/** El mercado del catálogo (BO o AR) según el prefijo del remitente: la MISMA regla que `ceMercadoDePrefijo`; una prueba compara las dos. */
export const EXPRESION_MERCADO = "{{ ((d) => d.length < 10 || d.length > 15 ? 'X' : (d.indexOf('591') === 0 ? 'BO' : (d.indexOf('54') === 0 ? 'AR' : 'BO')))(String(((($('Normalizar entrada').first().json) || {}).from) || '').replace(/\\D/g, '').replace(/^0+/, '')) }}";
/** Las dos llamadas síncronas a la Function del servidor que hacen DOS nodos con destino fijo (B9, Argentina): la expresión EXACTA de cada URL (dos destinos cada una, ninguna ruta sale de datos). Una prueba las ejecuta. */
export const URL_COTEJAR_EXPR = `={{ $json.cuerpoAlias ? 'https://${ANFITRION_CONSOLA}/cotejarAliasArs' : 'https://${ANFITRION_CONSOLA}/cotejarComprobanteVenta' }}`;
export const URL_AVISAR_EXPR = `={{ ($('Armar avisos').first().json.servidor || {}).ruta === 'pedirAliasArs' ? 'https://${ANFITRION_CONSOLA}/pedirAliasArs' : 'https://${ANFITRION_CONSOLA}/ingesta' }}`;
const ANFITRIONES = ['graph.facebook.com', 'generativelanguage.googleapis.com', ANFITRION_CONSOLA];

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
 * Escribe un archivo LOCAL (con la ruta del receptor, una URL de capacidad) SIEMPRE nuevo: un archivo vecino creado con `O_CREAT|O_EXCL|O_NOFOLLOW` y modo 0o600 (falla si el nombre ya existe,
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

// ----------------------------------------------------------------- los datos
const MARCADOR = /^REEMPLAZAR_[A-Z0-9_]+$/;
const FORMAS_CONFIG = {
  waGraphVersion: /^v\d{1,2}\.\d{1,2}$/,
  phoneNumberIdEsperado: /^(\d{6,25}|REEMPLAZAR_[A-Z0-9_]+)$/,
  numeroRecepcion: /^(\d{6,20}|REEMPLAZAR_[A-Z0-9_]+)$/,
  contactoAviso: /^(\d{6,20}|REEMPLAZAR_[A-Z0-9_]+)$/,
  prefijosPermitidos: /^\d{1,4}(,\d{1,4})*$/,
  telefonosDePrueba: /^(\d{6,20}(,\d{6,20})*|REEMPLAZAR_[A-Z0-9_]+)$/,
  // El ÚNICO modelo de este flujo: gemini-3.5-flash-lite.
  modelo: /^gemini-3\.5-flash-lite$/,
  temperatura: /^(0|1|0\.\d{1,2})$/,
  // Cuántos emojis a lo más lleva un mensaje del modelo (dato del comercio; la pieza común `utLimitarEmojis` usa 2 por omisión).
  topeEmojis: /^[0-9]$/,
  // Cómo se presenta el asistente y qué dice la tienda de sí misma en el saludo (dato del comercio; Andres, 01/12/2026): `saludoConIA: false` = «asistente virtual» a secas (ante «¿eres un bot?» siempre dice que es una IA); la presentación lleva las marcas y «envíos a Bolivia y Argentina».
  saludoConIA: /^(true|false)$/,
  presentacionTienda: /^[^"'\\{}\r\n<>=][^"'\\{}\r\n<>]{0,499}$/,
  // La campaña de una categoría y una marca (dato del comercio; PR-3, 03/12/2026): el texto exacto del anuncio, el área (categoría del catálogo), la marca, la guía y la línea de entrega. Todos opcionales; sin ellos, nada dispara.
  campanaTexto: /^[^"'\\{}\r\n<>=][^"'\\{}\r\n<>]{0,299}$/,
  campanaArea: /^[^"'\\{}\r\n<>=][^"'\\{}\r\n<>]{0,59}$/,
  campanaMarca: /^[\p{L}\p{N} ]{1,30}$/u,
  campanaGuia: /^[^"'\\{}\r\n<>=][^"'\\{}\r\n<>]{0,499}$/,
  campanaEntrega: /^[^"'\\{}\r\n<>=][^"'\\{}\r\n<>]{0,199}$/,
  avisoPedidoPlantilla: /^([a-z0-9_]{1,100}|REEMPLAZAR_[A-Z0-9_]+)$/,
  avisoPedidoEstado: /^(APPROVED|PENDING|REJECTED|PAUSED|DISABLED|IN_APPEAL|REEMPLAZAR_[A-Z0-9_]+)$/,
  avisoRespaldoPlantilla: /^([a-z0-9_]{1,100}|REEMPLAZAR_[A-Z0-9_]+)$/,
  avisoRespaldoEstado: /^(APPROVED|PENDING|REJECTED|PAUSED|DISABLED|IN_APPEAL|REEMPLAZAR_[A-Z0-9_]+)$/,
  avisoPlantillaIdioma: /^[a-z]{2,3}(_[A-Z]{2})?$/,
  // La planilla del miniCRM: el id de la hoja de Google (un marcador en el repositorio público; el real llega por la tabla local o el archivo de datos local) y el nombre de su pestaña.
  planillaProspectosId: /^(REEMPLAZAR_[A-Z0-9_]+|[A-Za-z0-9_-]{25,100})$/,
  planillaProspectosHoja: /^[\p{L}\p{N}_ .-]{1,100}$/u,
};
const CARACTERES_PELIGROSOS = /["'\\{}\r\n]/;

/** Lee y valida el archivo de datos. Cada error nombra el campo. */
export function cargarDatos(ruta = ARCHIVO_DE_DATOS) {
  const texto = leerSiExiste(ruta, 'casa-bermejo.json');
  if (texto === null) throw new Error(`no existe el archivo de datos ${ruta}`);
  let d;
  try { d = JSON.parse(texto); } catch (e) { throw new Error('casa-bermejo.json: no es un JSON válido'); }
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('casa-bermejo.json: tiene que ser un objeto');
  const errores = [];
  const cadena = (ruta2, v) => { if (typeof v !== 'string' || v.trim() === '') errores.push(`${ruta2}: falta`); };
  cadena('nombreFlujo', d.nombreFlujo);
  cadena('nombreFlujoPrueba', d.nombreFlujoPrueba);
  // Repo público: las credenciales van por NOMBRE y como marcador (el publicador las empareja con las de la instancia).
  for (const c of ['ingesta', 'graph', 'graphPrueba', 'entradaPrueba', 'gemini', 'geminiPrueba', 'catalogo', 'catalogoPrueba']) {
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
  if (d.carritoMarcador !== marcadorDeRuta(TENANT)) errores.push(`carritoMarcador: tiene que ser exactamente ${marcadorDeRuta(TENANT)}`);
  if (d.catalogoUrl !== 'REEMPLAZAR_URL_CATALOGO') errores.push('catalogoUrl: tiene que ser exactamente REEMPLAZAR_URL_CATALOGO (la dirección base de NovuTienda la pone quien publica y la guardia la valida contra ANFITRIONES_TIENDA)');
  const cb = d.configBase && typeof d.configBase === 'object' && !Array.isArray(d.configBase) ? d.configBase : null;
  if (!cb) errores.push('configBase: falta');
  else {
    for (const [c, v] of Object.entries(cb)) {
      if (!['string', 'number', 'boolean'].includes(typeof v)) errores.push(`configBase.${c}: solo texto, número o booleano`);
      if (FORMAS_CONFIG[c] && !FORMAS_CONFIG[c].test(String(v))) errores.push(`configBase.${c}: forma no válida`);
    }
    for (const c of ['phoneNumberIdEsperado', 'numeroRecepcion', 'nombreNegocio', 'planillaProspectosId', 'planillaProspectosHoja']) if (cb[c] === undefined || cb[c] === '') errores.push(`configBase.${c}: falta`);
    // El costo de entrega NO se inventa: viaja vacío hasta que el comercio lo declare.
    if (cb.costoDeEntrega === undefined) errores.push('configBase.costoDeEntrega: falta la clave (vacía hasta que el comercio declare el costo)');
  }
  // El mapa de columnas del miniCRM: lo valida el MISMO validador que corre en n8n.
  if (d.crm === undefined) errores.push('crm: falta (el mapa de columnas de la planilla)');
  else for (const m of validarMapaCrm(d.crm)) errores.push(`crm: ${m}`);
  if (errores.length) throw new Error(`casa-bermejo.json: datos no válidos: ${errores.join('; ')}`);
  return d;
}

// ----------------------------------------------------------------- los datos LOCALES (valores reales de un ensayo o de una publicación; nunca versionados)
/** Sufijo obligatorio del archivo de datos local y de los JSON que arma: el `.gitignore` del repo ignora `*.local.json`. */
export const SUFIJO_LOCAL = '.local.json';
export const FLUJO_PRODUCCION_LOCAL = 'casa-bermejo.local.json';
export const FLUJO_PRUEBA_LOCAL = 'casa-bermejo.prueba.local.json';
const FORMA_NOMBRE_CREDENCIAL = /^[^\u0000-\u001f"'\\{}]{3,100}$/u;
const PARECE_SECRETO = /^(Bearer\s|eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}|EAA[A-Za-z0-9]{10,}|AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9]{10,}|ghp_|xox[a-z]-)|^[A-Za-z0-9_+/=-]{32,}$/;
// El id de una hoja de Google es largo y alfanumérico: en `configBase.planillaProspectosId` solo se exime la rama
// genérica por largo; los prefijos de claves conocidas (Google, Meta, GitHub, JWT…) se siguen rechazando.
const PREFIJO_DE_SECRETO = /^(Bearer\s|eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}|EAA[A-Za-z0-9]{10,}|AIza[0-9A-Za-z_-]{20,}|sk-[A-Za-z0-9]{10,}|ghp_|xox[a-z]-)/;
const CLAVE_DE_SECRETO = /token|secret|secreto|clave|password|contrase|apikey|api_key|bearer/i;
const CLAVES_LOCALES = new Set(['nombreFlujo', 'nombreFlujoPrueba', 'credenciales', 'receptor', 'catalogoUrl', 'pruebaRuta', 'configBase']);
const esMarcador = (v) => typeof v === 'string' && MARCADOR.test(v);
const esObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/** El enlace de Google Maps de la tienda (misma regla que `utEnlaceDeMapaValido` (core/texto/utilidades-de-texto.js)): https a un anfitrión de Maps, ≤200, sin espacios, sin segmentos `.`/`..` ni codificados (`%2e`, `%2f`, `%5c`) y sin el recurso `/url`. */
const MAPA_GOOGLE = /^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|www\.google\.com\/maps|google\.com\/maps|maps\.google\.com)([/?][A-Za-z0-9._~:/?#@!$&()*+,;=%-]*)?$/;
function mapaGoogleValido(v) {
  if (typeof v !== 'string' || v.length === 0 || v.length > 200 || !MAPA_GOOGLE.test(v) || /%2e|%2f|%5c/i.test(v)) return false;
  const ruta = v.replace(/^https:\/\/[^/?#]+/, '').split(/[?#]/)[0];
  if (ruta.split('/').some((x) => x === '.' || x === '..' || /^(?:local_)?url$/i.test(x)) || ruta.includes('//')) return false;
  if (/^https:\/\/(?:maps\.google\.com|(?:www\.)?google\.com)(?:[/?#]|$)/.test(v) && !(ruta === '' || ruta === '/' || /^\/maps(?:\/|$)/i.test(ruta))) return false;
  return true;
}
/**
 * La forma de cada valor LOCAL (un marcador siempre es válido: queda sin sustituir y la guardia de publicación lo exige). Es una LISTA BLANCA: un texto libre solo se puede
 * poner desde aquí y con un largo máximo; lo que no figura (por ejemplo `mensajeComercioSuspendido`, que dice lo que el asistente le promete al cliente) NO se cambia por un archivo local.
 */
const FORMAS_LOCALES = {
  'nombreFlujo': (v) => v.length >= 3 && v.length <= 100,
  'nombreFlujoPrueba': (v) => v.length >= 3 && v.length <= 100,
  'receptor.ruta': (v) => /^[A-Za-z0-9_-]{8,120}$/.test(v),
  'pruebaRuta': (v) => /^[A-Za-z0-9_-]{8,120}$/.test(v),
  // El ÚNICO valor distinto del marcador es la constante interna del verificador (red de Docker, sin exponer): comparación exacta. Cualquier otra URL se rechaza.
  'receptor.urlVerificador': (v) => v === URL_VERIFICADOR_INTERNO,
  'receptor.wabaIdEsperado': (v) => /^\d{6,25}$/.test(v),
  // Solo la base (sin ruta ni consulta) y de un anfitrión de la lista cerrada: el Bearer del tenant no sale a otro dominio.
  'catalogoUrl': (v) => { const m = /^https:\/\/([a-z0-9.-]+)$/.exec(v); return m !== null && ANFITRIONES_TIENDA.includes(m[1]); },
  'configBase.hostsFoto': (v) => v.length <= 200 && /^[a-z0-9.-]+(,[a-z0-9.-]+)*$/.test(v),
  'configBase.tratamiento': (v) => /^(usted|tú|tu)$/.test(v),
  'configBase.modosDeEntrega': (v) => v.length <= 200,
  'configBase.costoDeEntrega': (v) => v.length <= 200,
  // Dónde queda la tienda y su horario: dato del comercio que el asistente puede decir tal cual (nunca se inventa: vacío = pasa con recepción).
  'configBase.ubicacionTienda': (v) => v.length <= 200,
  // El enlace del catálogo web del comercio (https): sale como botón «Ver catálogo».
  'configBase.enlaceCatalogo': (v) => v === '' || v.length <= 300 && /^https:\/\/[a-z0-9.-]+(\/[^\s"'\\{}]*)?$/.test(v) && !v.endsWith('/'), // sin barra final: el catálogo de NovuTienda responde 404 con ella (el host solo lo rechaza `--publicable`)
  'configBase.horarioTienda': (v) => v.length <= 200,
  // GRUPO DE WHATSAPP del comercio (Emil, 09/12/2026): el enlace de invitación (solo chat.whatsapp.com) y la imagen del QR (https con ruta, en un anfitrión de la tienda). Vacíos = sin grupo.
  'configBase.grupoEnlace': (v) => v === '' || /^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]{10,40}$/.test(v),
  // La imagen vive en el almacén público de medios de la tienda (lo publica NovuTienda; el sitio web se reconstruye y la borraría).
  // El nombre del almacén llega solo por el archivo local: aquí se valida la forma, nunca un nombre real.
  'configBase.grupoImagen': (v) => v === '' || /^https:\/\/storage\.googleapis\.com\/[a-z0-9][a-z0-9_-]{1,61}[a-z0-9]\/[A-Za-z0-9._/-]{1,200}\.(png|jpg|jpeg)$/.test(v),
  // UBICACIÓN DE LA TIENDA (25/11/2026): el enlace de Google Maps de la tienda (dato del comercio). Solo https a Google Maps (mismos anfitriones que `enlaceDeMapaValido` de la consola); vacío = sin dato.
  'configBase.mapaTienda': (v) => v === '' || mapaGoogleValido(v),
  'configBase.nombreNegocio': (v) => v.length >= 2 && v.length <= 80,
};

/**
 * Lee el archivo de datos LOCAL y lo FUSIONA sobre los versionados (una clave local gana). Sirve para armar los JSON locales del ensayo.
 * Rechaza (los mensajes nombran claves CONOCIDAS, nunca valores ni nombres de clave que no están en los datos versionados): un archivo que no termina en `.local.json`
 * (el .gitignore no lo cubriría), claves que no existen en los datos versionados (en cualquier nivel), un texto libre que no está en la lista blanca `FORMAS_LOCALES`,
 * cualquier clave que parezca de un secreto, cualquier valor que parezca un token (Bearer, EAA…, AIza…, JWT, cadena larga), un nombre de credencial con forma de token,
 * un host de catálogo fuera de ANFITRIONES_TIENDA, una URL del verificador distinta de la constante exacta URL_VERIFICADOR_INTERNO (o del marcador) y cualquier valor de forma no válida.
 * Un marcador que quede sin sustituir se acepta.
 */
export function cargarDatosLocal(ruta, versionados = ARCHIVO_DE_DATOS) {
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
    else if (typeof v === 'string' && !MARCADOR.test(v) && (camino === 'configBase.planillaProspectosId' ? PREFIJO_DE_SECRETO.test(v) : PARECE_SECRETO.test(v) && !/^(receptor\.ruta|pruebaRuta)$/.test(camino))) errores.push(`${nombre(camino)}: el valor parece un token o una clave`);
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
export function marcadoresDeLoArmado(flujos, versionados = ARCHIVO_DE_DATOS) {
  const conocidos = new Set(marcasEn(cargarDatos(versionados)).map((x) => x.toUpperCase()));
  const hallados = new Set(flujos.flatMap((f) => marcasEn(f).map((x) => x.toUpperCase())));
  return [...hallados].filter((m) => conocidos.has(m)).sort();
}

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

// ----------------------------------------------------------------- la entrada verificada del receptor: INCLUIDA desde su origen
/** Los 6 nodos y sus conexiones, tal como están en `core/receptor/entrada-del-receptor.plantilla.json` (sin sustituir los datos). Solo lectura. */
export function leerReceptorDeOrigen(ruta = ORIGEN_DEL_RECEPTOR) {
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
export function hallazgosDelReceptor(flujo, datos, origen = leerReceptorDeOrigen()) {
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
export function anfitrionPermitido(url, nombreDelNodo = '') {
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
  // El catálogo de la plataforma de la tienda: UNA dirección fija (la base que pone quien publica) y la ruta del contrato v1, solo del mercado de Bolivia, sin nada más.
  if (nombreDelNodo === 'Traer catálogo') {
    // La dirección base (marcador o un host de la lista cerrada) + la ruta del contrato v1 + el mercado calculado por UNA expresión fija (EXPRESION_MERCADO): nada más.
    const m = /^=(?:(REEMPLAZAR_URL_CATALOGO)|https:\/\/([a-z0-9.-]+))\/api\/novuchat\/v1\/catalogo\?mercado=(.*)$/is.exec(url);
    return m !== null && m[3] === EXPRESION_MERCADO && (m[1] !== undefined || ANFITRIONES_TIENDA.includes(String(m[2]).toLowerCase()));
  }
  // El verificador interno del receptor: SOLO en su nodo y SOLO la constante exacta (el marcador ya pasó arriba).
  if (nombreDelNodo === 'Verificar firma con el receptor') return url === URL_VERIFICADOR_INTERNO;
  if (nombreDelNodo === 'Cotejar en el servidor' && url === URL_COTEJAR_EXPR) return true;
  if (nombreDelNodo === 'Avisar al servidor' && url === URL_AVISAR_EXPR) return true;
  const m = /^=?https:\/\/([^/?#\s]*)/i.exec(url);
  if (!m || !/^[a-z0-9.-]+$/i.test(m[1])) return false;
  return ANFITRIONES.includes(m[1].toLowerCase());
}

/** Lo que un JSON de este flujo no puede tener. `variante`: 'produccion' | 'prueba'. Devuelve la lista de hallazgos (vacía si está limpio). */
export function guardias(variante, flujo, opciones = {}) {
  const h = [];
  const nodos = Array.isArray(flujo && flujo.nodes) ? flujo.nodes : [];
  const nombres = new Set(nodos.map((n) => n.name));
  const por = (nombre) => nodos.find((n) => n.name === nombre);
  const p = (n) => (n && n.parameters) || {};
  const tope = opciones.tope ?? TOPE_DE_NODOS;
  if (nodos.length > tope) h.push(`tiene ${nodos.length} nodos y el tope es ${tope}: si pasa, se rehace (el tope ya incluye los 9 del guardado de medios, excepción declarada por Andres el 29/10/2026 para el guardado de medios, +9 nodos: docs/versiones-por-cliente.md)`);
  // EL miniCRM (módulo `crm`): la rama completa, la credencial del tenant y las barreras del módulo (rangos que no llegan a la letra del diagnóstico del equipo, retención de ejecuciones en `none`).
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
  if (mapaDeCrm === undefined) { try { mapaDeCrm = JSON.parse(leerSiExiste(ARCHIVO_DE_DATOS, 'casa-bermejo.json')).crm; } catch (e) { mapaDeCrm = undefined; } }
  if (!mapaDeCrm || !mapaDeCrm.columnas) h.push('miniCRM: faltan los datos `crm` (el mapa de columnas): sin él no se pueden comprobar los rangos de lectura');
  else h.push(...hallazgosCrm(flujo || {}, mapaDeCrm).map((x) => `miniCRM: ${x}`));
  // El GUARDADO de medios (obligatorio en todo flujo con medios): la rama común completa, en su lugar y con las credenciales correctas.
  h.push(...hallazgosDelGuardado(flujo || {}));
  // El buscador TOLERANTE común (`palabra-tolerante.js`: erratas, plural, fonética) es OBLIGATORIO en todo nodo que use `bm-venta.js`: un respaldo silencioso dejaría al flujo sin tolerancia sin que nadie lo vea.
  for (const n of nodos) {
    const codigo = typeof (n.parameters || {}).jsCode === 'string' ? n.parameters.jsCode : '';
    if (codigo.includes('function bmNombradas') && !(codigo.includes('function ptNombra(') && codigo.includes('function ptCasiIgual('))) h.push(`«${n.name}» usa bm-venta.js pero no trae la pieza común palabra-tolerante.js (ptNombra, ptCasiIgual): es obligatoria`);
  }
  h.push(...hallazgosDelIndicador(flujo || {}, { exigir: true }));
  // El guardado de la imagen SALIENTE del asistente: la rama común completa (vía media), debajo de todo y sin credencial ajena.
  h.push(...hallazgosDelGuardadoSaliente(flujo || {}, { exigir: true, vias: ['media'] }));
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
    const libres = new Set([NODO_PRUEBA, 'Traer configuración', 'Reportar mensaje (entrante)', 'Reportar mensaje (saliente)', 'Guardar comprobante', 'Cotejar en el servidor', 'Avisar al servidor', ...NODOS_DE_INGESTA_DEL_GUARDADO, ...NODOS_DE_INGESTA_DEL_GUARDADO_SALIENTE]);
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
  // Con `rutaCarritoSustituida` (solo `--publicable`, que mira un flujo YA preparado por `preparar-import.sh`) se acepta que la ruta ya no sea el marcador, siempre que tenga la forma de una ruta (nunca otra cosa); y, con la credencial ya sustituida por su nombre real, que haya una (que falte sigue siendo un hallazgo).
  const hc = hallazgosDelCarrito(flujo || {}, { tenant: TENANT, credencialIngesta: opciones.credencialIngesta, variante });
  const rutaCarrito = (((flujo || {}).nodes || []).find((x) => x && x.name === WEBHOOK_DEL_CARRITO) || {}).parameters;
  const sustituida = opciones.rutaCarritoSustituida === true && variante === 'produccion' && rutaCarrito && /^[A-Za-z0-9_-]{8,120}$/.test(String(rutaCarrito.path || '')) && !/^REEMPLAZAR_/i.test(String(rutaCarrito.path));
  h.push(...(sustituida ? hc.filter((x) => !/ruta como marcador|marcador REEMPLAZAR_RUTA_CARRITO\S* debe aparecer/.test(x) && !(/credencial de cabecera de la ingesta/.test(x) && !/no «ninguna»/.test(x))) : hc));
  // LOW de seguridad (ronda 2): con la credencial ya sustituida (`--publicable`) el filtro de arriba aceptaba CUALQUIER nombre en el webhook del carrito. La credencial del carrito tiene que ser LA MISMA que usa «Traer configuración» (la de la ingesta del comercio).
  if (variante === 'produccion' && rutaCarrito) {
    const credDe = (nombre) => String((((((flujo || {}).nodes || []).find((x) => x && x.name === nombre) || {}).credentials || {}).httpHeaderAuth || {}).name || '');
    const delCarrito = credDe(WEBHOOK_DEL_CARRITO);
    const delPanel = credDe('Traer configuración');
    if (delCarrito === '' || delPanel === '' || delCarrito !== delPanel) h.push(`«${WEBHOOK_DEL_CARRITO}» debe usar la MISMA credencial de cabecera que «Traer configuración» (la de la ingesta del comercio), no «${delCarrito || 'ninguna'}»`);
  }
  // La URL del verificador interno solo puede estar en «Verificar firma con el receptor»: ni en «Config base» ni en ningún otro nodo (ni en sus notas), en ninguna variante.
  for (const n of nodos) {
    if (n.name === 'Verificar firma con el receptor') continue;
    const { credentials: _cr, ...sinCred } = n;
    if (/receptor-clientes|:8081|v1\/interno/i.test(JSON.stringify(sinCred))) h.push(`el nodo «${n.name}» menciona el verificador interno del receptor: esa URL solo va en «Verificar firma con el receptor»`);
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
      if (!anfitrionPermitido(String(p(v).url || ''), 'Verificar firma con el receptor')) h.push('«Verificar firma con el receptor» llama a un anfitrión no permitido (solo el marcador o la URL interna exacta del verificador)');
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
  for (const [de, a] of EMPALMES_DEL_PR3) {
    if (nombres.has(de) && nombres.has(a) && !(((conex[de] || {}).main) || []).some((o) => (o || []).some((x) => x.node === a))) h.push(`«${de}» no está conectado a «${a}»`);
  }
  const hay = (n) => nombres.has(n);
  if (hay('Armar mensajes') && hay('Decidir turno') && !destinosDe('¿Bajar medio?', 1).includes('Decidir turno')) h.push('«¿Bajar medio?» (salida «no es un medio») tiene que ir a «Decidir turno»');
  if (hay('Enviar aviso') && !destinosDe('Enviar aviso', 0).includes('Armar mensajes')) h.push('«Enviar aviso» no cuelga de «Armar mensajes»: el aviso tiene que correr ANTES de armar el mensaje que dice si salió');
  const enviarAviso = por('Enviar aviso');
  if (enviarAviso && !((enviarAviso.credentials || {}).httpHeaderAuth || {}).name) h.push('«Enviar aviso» no lleva credencial (httpHeaderAuth)');
  if (enviarAviso && enviarAviso.onError !== 'continueRegularOutput') h.push('«Enviar aviso» no lleva `onError: continueRegularOutput`: si Meta lo rechaza, el turno se cortaría y el cliente quedaría sin respuesta');
  if (enviarAviso && enviarAviso.retryOnFail) h.push('«Enviar aviso» no puede reintentar: un aviso repetido llegaría dos veces');
  const codigoAvisos = String(p(por('Armar avisos')).jsCode || '');
  if (hay('Armar avisos') && !(/bmResolver\(/.test(codigoAvisos) && /apPlantillaAviso\(/.test(codigoAvisos) && /avPlantilla\(/.test(codigoAvisos))) h.push('«Armar avisos» no lleva la decisión ni la plantilla: el aviso fuera de la ventana no saldría');
  const cotejar = por('Cotejar en el servidor');
  if (cotejar && !/cotejarComprobanteVenta$/.test(String(p(cotejar).url || '')) && String(p(cotejar).url || '') !== URL_COTEJAR_EXPR) h.push('«Cotejar en el servidor» no llama a cotejarComprobanteVenta');
  const modelo = por('Conversar con el modelo');
  if (modelo && !/^=?https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\//.test(String(p(modelo).url || ''))) h.push('«Conversar con el modelo» no llama a Gemini');
  const avisar = por('Avisar al servidor');
  if (avisar) {
    const cuerpo = String(p(avisar).jsonBody || '');
    if ((!/ingesta$/.test(String(p(avisar).url || '')) && String(p(avisar).url || '') !== URL_AVISAR_EXPR) || p(avisar).method !== 'POST') h.push('«Avisar al servidor» no hace POST a la ingesta');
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
  if (st.errorWorkflow !== undefined) h.push('no lleva `errorWorkflow`');
  if (st.executionOrder !== 'v1') h.push('executionOrder tiene que ser «v1» (el orden de las ramas es el del lienzo)');
  if (st.timezone !== 'America/La_Paz') h.push('timezone tiene que ser «America/La_Paz»');
  // `REEMPLAZAR_` solo en «Config base», en el receptor, en la ruta de la entrada de prueba y en los NOMBRES de credencial (`credentials`).
  const conMarcador = new Set(['Config base', NODO_RECEPTOR, 'Verificar firma con el receptor', NODO_PRUEBA, 'Traer catálogo', WEBHOOK_DEL_CARRITO]);
  for (const n of nodos) {
    if (conMarcador.has(n.name)) continue;
    const { credentials: _c, ...sinCredenciales } = n;
    if (/REEMPLAZAR_[A-Z0-9]/.test(JSON.stringify(sinCredenciales))) h.push(`el nodo «${n.name}» trae un marcador REEMPLAZAR_: solo va en «Config base», el receptor y la ruta de prueba`);
  }
  return h;
}

// ----------------------------------------------------------------- la guardia de publicación
// Un marcador es CUALQUIER `REEMPLAZAR_` (sin distinguir mayúsculas, tras normalizar a NFKC). Se quitan antes de mirar SOLO las formas que son texto de comentario de los módulos copiados
// (`REEMPLAZAR_*`, `REEMPLAZAR_…`, `REEMPLAZAR_...`, `REEMPLAZAR_` entre comillas invertidas) y los literales de expresión regular `/^REEMPLAZAR_/` y `/reemplazar_/i` con los que el código descarta marcadores.
const sinComentarios = (t) => String(t).normalize('NFKC').replace(/\/\^?REEMPLAZAR_\/i?/gi, '').replace(/REEMPLAZAR_(?:\*|…|\.\.\.)/gi, '').replace(/`REEMPLAZAR_`/gi, '');
const marcasEn = (v) => (sinComentarios(JSON.stringify(v) || '').match(/reemplazar_[a-z0-9_-]*/gi) || []);

/**
 * Este flujo es un ESQUELETO (PR-2): no se publica hasta que el PR-3 lo complete. Además, como los demás: sin marcadores `REEMPLAZAR_*`, con la plantilla del aviso aprobada por Meta y con el costo de entrega declarado.
 * Los mensajes nombran claves, marcadores y nodos, NUNCA valores de los datos ni fragmentos del flujo. Devuelve la lista de hallazgos (vacía si se puede publicar).
 */
export function guardiaDePublicacion({ flujo, datos }) {
  const h = [];
  const nodos = Array.isArray(flujo && flujo.nodes) ? flujo.nodes : [];
  if (!nodos.length) h.push('el flujo no trae nodos');
  const nombres = new Set(nodos.map((n) => n.name));
  const faltan = NODOS_DEL_PR3.filter((n) => !nombres.has(n));
  if (faltan.length) h.push(`es un ESQUELETO (PR-2) y no se puede publicar: faltan ${faltan.length} nodos de la conversación, el cotejo y los avisos (PR-3): ${faltan.map((n) => `«${n}»`).join(', ')}`);
  for (const m of new Set(marcasEn(flujo).map((x) => x.toUpperCase()))) h.push(`marcador sin sustituir: ${m}`);
  // Con los datos ya sustituidos, el host del catálogo tiene que ser uno de la lista cerrada (el Bearer del tenant no sale a otro dominio).
  // El nodo que lleva el Bearer no puede llevar nada que lo desvíe: ni query ni cabeceras propias, ni proxy, ni certificados sin validar, ni redirecciones seguidas.
  for (const n of nodos.filter((x) => x.name === 'Traer catálogo')) {
    const q = n.parameters || {};
    const o = q.options || {};
    if (q.sendQuery || q.sendHeaders || o.proxy || o.allowUnauthorizedCerts || (o.redirect && (o.redirect.redirect || {}).followRedirects !== false)) h.push('«Traer catálogo» no puede llevar query, cabeceras propias, proxy, certificados sin validar ni redirecciones: el Bearer solo va a la URL fija');
  }
  for (const n of nodos.filter((x) => x.name === 'Traer catálogo')) if (!anfitrionPermitido(String((n.parameters || {}).url || ''), 'Traer catálogo')) h.push('«Traer catálogo» apunta a un host que no está en ANFITRIONES_TIENDA');
  const base = nodos.find((n) => n.name === 'Config base');
  const lista = base && base.parameters && base.parameters.assignments && base.parameters.assignments.assignments;
  const cb = Array.isArray(lista) ? Object.fromEntries(lista.map((a) => [a.name, a.value])) : (datos && datos.configBase);
  if (!cb || typeof cb !== 'object') h.push('no se puede leer la configuración base');
  else {
    if (cb.avisoPedidoEstado !== 'APPROVED' && cb.avisoRespaldoEstado !== 'APPROVED') h.push('ni avisoPedidoEstado ni avisoRespaldoEstado son APPROVED (Meta aún no aprobó ninguna plantilla del aviso de pedido)');
    // Andres decidió «catálogo con botón»: un Bermejo sin el enlace del catálogo (https) no es publicable. `catalogoUrl` es otra cosa (la dirección base de NovuTienda para «Traer catálogo»). El JSON versionado lo lleva vacío a propósito: solo `--publicable` (flujo ya sustituido) lo exige, `--verificar` no.
    if (typeof cb.enlaceCatalogo !== 'string' || !/^https:\/\/[a-z0-9.-]+(\/[^\s"'\\{}]*)?$/.test(cb.enlaceCatalogo) || cb.enlaceCatalogo.length > 300) h.push('enlace del catálogo sin valor: `enlaceCatalogo` de «Config base» está vacío o no es un https válido (el botón «Ver catálogo» es obligatorio)');
    // Regla genérica (28/11/2026): un enlace que es solo el host (o el host con barras) apunta a la portada, no al catálogo. Una URL con ruta se acepta tal cual: no se agrega ni se quita su barra final.
    else if (/^https:\/\/[^/]+\/*$/.test(cb.enlaceCatalogo)) h.push('el enlace del catálogo apunta a la portada, no al catálogo: `enlaceCatalogo` de «Config base» no tiene ruta');
    // Regla derivada del comportamiento de NovuTienda (un dato del comercio, no un nombre en el código): el catálogo responde 404 con barra final. Solo se RECHAZA el valor al publicar; la URL nunca se altera.
    else if (cb.enlaceCatalogo.endsWith('/')) h.push('el enlace del catálogo termina en barra: el catálogo responde 404 con barra final');
    if (String(cb.costoDeEntrega === undefined ? '' : cb.costoDeEntrega).trim() === '') h.push('costoDeEntrega sin declarar: el comercio todavía no dijo cuánto cuesta cada modo de entrega');
  }
  for (const n of ['Guardar comprobante']) if (!nombres.has(n)) h.push(`falta el nodo «${n}»`);
  // La planilla del miniCRM: sin id real de la hoja el flujo no guarda prospectos (el marcador ya se reporta arriba; aquí se nombra la causa). Solo la variante de PRODUCCIÓN la exige: la de prueba lleva el id vacío a propósito (no escribe en ninguna planilla).
  if (!nombres.has(NODO_PRUEBA) && cb && typeof cb === 'object' && !/^[A-Za-z0-9_-]{25,100}$/.test(String(cb.planillaProspectosId || ''))) h.push('planillaProspectosId sin un id real de la hoja del miniCRM (marcador o vacío): sin la planilla de Casa Bermejo el flujo no guarda prospectos');
  return h;
}

// ----------------------------------------------------------------- armar
const sinMarcas = (v, esCodigo) => {
  if (typeof v === 'string') return esCodigo ? !v.startsWith('@@') : !v.includes('@@');
  if (Array.isArray(v)) return v.every((x) => sinMarcas(x, false));
  if (v && typeof v === 'object') return Object.entries(v).every(([c, x]) => sinMarcas(x, c === 'jsCode'));
  return true;
};

/** Arma UNA variante del config con los datos ya validados. Devuelve el texto del JSON. */
export function armarCasaBermejo(proyecto, datos, v, origenReceptor = leerReceptorDeOrigen()) {
  const prueba = v.archivo === FLUJO_PRUEBA;
  const donde = v.archivo;
  const plantilla = JSON.parse(JSON.stringify(proyecto.plantilla));
  const quitar = new Set(Array.isArray(v.quitar) ? v.quitar : (v.quitar ? [v.quitar] : []));
  plantilla.nodes = plantilla.nodes.filter((n) => !quitar.has(n.name));
  // LA RAMA DEL miniCRM se GENERA (módulo `crm`), no se copia: 8 nodos debajo de «Armar mensajes» y encima de «Resumen del turno», que sigue siendo el último. La credencial la calcula el tenant, no sale de los datos.
  {
    const rama = ramaCrm({ credencial: '@@cred:crm', desde: 'Armar mensajes', paquete: 'crm-decidir-senales', x: 6200, y: 600 });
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
  for (const n of plantilla.nodes) {
    n.parameters = reemplazarTextos(n.parameters, datos, `${donde} · ${n.name}`);
    for (const c of Object.values(n.credentials || {})) {
      const m = /^@@cred:(ingesta|graph|entradaPrueba|gemini|catalogo|crm)$/.exec(String(c.name));
      // EXCEPCIÓN DECLARADA a «la prueba nunca usa credenciales de producción»: la variante de prueba lleva el NOMBRE de la credencial del miniCRM del tenant (el id va vacío: no resuelve nada); sin id de planilla la rama no escribe.
      if (m && m[1] === 'crm') { c.name = CREDENCIAL_CRM(TENANT); continue; }
      // La variante de PRUEBA nunca usa las credenciales de producción de Meta ni de Gemini.
      const clave = prueba && m && m[1] === 'graph' ? 'graphPrueba' : (prueba && m && m[1] === 'gemini' ? 'geminiPrueba' : (prueba && m && m[1] === 'catalogo' ? 'catalogoPrueba' : (m ? m[1] : '')));
      if (m) c.name = dato(datos, `credenciales.${clave}`, `${donde} · ${n.name}`);
    }
    if (n.name === 'Config base') {
      n.parameters.assignments.assignments = asignaciones(datos.configBase || {});
      // La variante de PRUEBA no escribe en ninguna planilla: el id va vacío (nunca la hoja de un cliente real).
      if (prueba) for (const a of n.parameters.assignments.assignments) if (a.name === 'planillaProspectosId') a.value = '';
    }
    const js = n.parameters && n.parameters.jsCode;
    // Los módulos comunes de medios se INCLUYEN desde su fuente: el código queda tal cual, sin una sola edición.
    const medio = typeof js === 'string' ? /^@@medio:([a-z0-9-]+)$/.exec(js) : null;
    if (medio) {
      const fuente = proyecto.paquetes[medio[1]];
      if (!fuente || fuente.length < 1) throw new Error(`${donde} · ${n.name}: el config no declara el paquete «${medio[1]}»`);
      n.parameters.jsCode = fuente.join('\n\n') + '\n';
    }
    // Los nodos comunes NEUTROS (`src/modulos/venta-digital/nodos/`): librerías + `_comun.js` + el nodo, igual que el modo `todo` del armador genérico.
    const vd = typeof js === 'string' ? /^@@vd:([a-z0-9-]+)$/.exec(js) : null;
    if (vd) {
      const fuente = proyecto.paquetes[`vd-${vd[1]}`];
      if (!fuente || fuente.length !== 1) throw new Error(`${donde} · ${n.name}: el config no declara el nodo común «${vd[1]}»`);
      // «Carga de entrada» lleva antepuesta la rama del carrito del catálogo web (módulo catalogo-web; el código común del core no se toca).
      const codigoNodo = vd[1] === 'carga-de-entrada' ? cargaConCarrito(fuente[0]) : fuente[0];
      n.parameters.jsCode = [...proyecto.librerias, ...proyecto.comun, codigoNodo].join('\n\n') + '\n';
    }
  }
  // La cadena de envío común (no se copia), con las credenciales por NOMBRE. Cuelga de «Armar mensajes»; el resumen cuelga aparte y corre al final.
  injertar(plantilla, {
    credenciales: { graph: dato(datos, prueba ? 'credenciales.graphPrueba' : 'credenciales.graph', donde), ingesta: dato(datos, 'credenciales.ingesta', donde), catalogo: dato(datos, 'credenciales.catalogo', donde) },
    ingestaUrl: `https://${ANFITRION_CONSOLA}/ingesta`,
    entrada: 'Normalizar entrada',
    desde: [6200, 300],
  });
  // Puerta de la entrega (propia): el reporte saliente cuelga de «¿Meta aceptó?». Solo se reencamina la CONEXIÓN de la cadena común; sus nodos quedan intactos.
  const reporta = plantilla.connections['¿Reportar? (saliente)'];
  if (!reporta || !reporta.main[0] || reporta.main[0].length !== 1 || reporta.main[0][0].node !== 'Reportar mensaje (saliente)') throw new Error(`${donde}: la cadena común cambió: «¿Reportar? (saliente)» ya no cuelga de «Reportar mensaje (saliente)»`);
  reporta.main[0] = [{ node: '¿Meta aceptó?', type: 'main', index: 0 }];
  // El reporte saliente de ESTE flujo (propio): igual al común, más el EVENTO. `qr_enviado` y `pedido_sin_cobro` (Argentina, sin QR ni monto) llevan `lineas` y `entrega`; `qr_enviado` lleva `reglaCobro: 2` (QR REAL: abre el cobro de 15 minutos, 3 intentos), `referencia` (el pedido) y `monto` (el del carrito):
  // contra ese número coteja el servidor, y solo viaja si el envío de la imagen fue aceptado. `no_contactar` viaja SIEMPRE.
  const rep = plantilla.nodes.find((n) => n.name === 'Reportar mensaje (saliente)');
  if (!rep || typeof rep.parameters.jsonBody !== 'string' || !rep.parameters.jsonBody.includes('evento: m.evento')) throw new Error(`${donde}: la cadena común cambió: «Reportar mensaje (saliente)» ya no arma el cuerpo esperado`);
  rep.parameters.jsonBody = "={{ (() => { const m = $('Armar mensajes').item.json; let principal = true; try { principal = !($('Enviar a WhatsApp').item.json || {}).error; } catch (e) { principal = true; } const r = { telefono: m.para, direccion: 'saliente', tipo: m.tipoReporte, texto: m.texto || '', idMeta: ((($json || {}).messages || [])[0] || {}).id || '' }; if (m.evento === 'no_contactar') { r.evento = 'no_contactar'; } else if (typeof m.evento === 'string' && m.evento && principal) { r.evento = m.evento; if (m.reglaCobro === 2) r.reglaCobro = 2; if (m.referencia) r.referencia = m.referencia; if (m.monto !== undefined && m.monto !== null) r.monto = m.monto; if ((m.evento === 'qr_enviado' || m.evento === 'pedido_sin_cobro') && Array.isArray(m.lineas) && m.lineas.length) { r.lineas = m.lineas; if (m.entrega) r.entrega = m.entrega; if (typeof m.nota === 'string' && m.nota !== '') r.nota = Array.from(m.nota).slice(0, 500).join(''); if (m.evento === 'qr_enviado' && typeof m.reemplaza === 'string' && /^cat_[A-Za-z0-9_-]{1,56}$/.test(m.reemplaza)) r.reemplaza = m.reemplaza; if (m.evento === 'qr_enviado' && m.aparte === true) r.aparte = true; } } return JSON.stringify(r); })() }}";
  // El GUARDADO de medios (módulo común, nunca copiado): cuelga de «Reportar mensaje (entrante)», debajo de todo; credenciales tomadas por nombre del flujo ya armado.
  injertarGuardado(plantilla, { guardarUrl: `https://${ANFITRION_CONSOLA}/guardarMedio` });
  // El GUARDADO de la imagen que el asistente ENVÍA (QR por media id): módulo común, cuelga de «Reportar mensaje (saliente)» y va debajo de todo (plan del 16/11/2026, bloque 2a).
  injertarGuardadoSaliente(plantilla, { guardarUrl: `https://${ANFITRION_CONSOLA}/guardarMedio`, vias: ['media'], fuentes: fuentesDeLaCadenaComun() });
  // El INDICADOR de escritura (los tres puntos; módulo común, nunca copiado): rama lateral ANTES del modelo, con la credencial del envío por Graph, sin Continue on Fail fuera de ese nodo. Excepción a la prohibición 5 autorizada por Andres el 21/11/2026.
  injertarIndicador(plantilla, { ancla: { nodo: '¿Conversar con el modelo?' } });
  const texto = armarVariante({ ...proyecto, plantilla }, { archivo: v.archivo, nombre: dato(datos, prueba ? 'nombreFlujoPrueba' : 'nombreFlujo', donde), quitar: [] });
  const flujo = JSON.parse(texto);
  // El mapa de columnas del tenant (dato, no código) dentro de los nodos del módulo y los rangos de lectura de los nodos de Google.
  injertarCrm(flujo, datos.crm);
  if (!sinMarcas(flujo, false)) throw new Error(`${donde}: quedó una marca @@ sin reemplazar`);
  return JSON.stringify(flujo, null, 2) + '\n';
}

/**
 * Arma (o verifica) las dos variantes. Devuelve un resultado por archivo. Lanza ante un dato inválido o una guardia violada en lo armado.
 *   opciones: { carpeta, datos (ruta), verificar, tope, origenReceptor }   (`tope` y `origenReceptor` son para las pruebas)
 */
export function construir({ carpeta = AQUI, datos: rutaDatos = ARCHIVO_DE_DATOS, verificar = false, tope, origenReceptor } = {}) {
  const datos = cargarDatos(rutaDatos);
  const proyecto = leerProyecto(carpeta, CONFIG, tope ? { tope } : {});
  const origen = origenReceptor ?? leerReceptorDeOrigen();
  return proyecto.variantes.map((v) => {
    const texto = armarCasaBermejo(proyecto, datos, v, origen);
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
 * Arma los JSON LOCALES (`casa-bermejo.local.json` y `casa-bermejo.prueba.local.json`) con los datos locales sustituidos. NUNCA toca los versionados y escribe solo
 * con el sufijo `.local.json` (ignorado por git), con permisos 600 (siempre archivos nuevos: se reemplaza el viejo). Arma y pasa las MISMAS guardias de las DOS variantes ANTES de escribir
 * ninguna: si una falla, no se escribe nada. Devuelve, por archivo, los nodos y (igual en los dos) los marcadores que quedaron en lo armado.
 *   opciones: { carpeta (de dónde se lee el proyecto), salida (dónde se escribe; por defecto `carpeta`), datosLocal (ruta), versionados (ruta), tope, origenReceptor }
 */
export function construirLocal({ carpeta = AQUI, salida = carpeta, datosLocal, versionados = ARCHIVO_DE_DATOS, tope, origenReceptor } = {}) {
  const datos = cargarDatosLocal(datosLocal, versionados);
  const proyecto = leerProyecto(carpeta, CONFIG, tope ? { tope } : {});
  const origen = origenReceptor ?? leerReceptorDeOrigen();
  const armados = proyecto.variantes.map((v) => {
    const texto = armarCasaBermejo(proyecto, datos, v, origen);
    const variante = v.archivo === FLUJO_PRUEBA ? 'prueba' : 'produccion';
    const armado = JSON.parse(texto);
    const propios = [...guardias(variante, armado, { mapaCrm: datos.crm, credencialIngesta: datos.credenciales.ingesta }), ...(variante === 'produccion' ? hallazgosDelReceptor(armado, datos, origen) : [])];
    if (propios.length) throw new Error(`${v.archivo}: ${propios.join('; ')}`);
    return { texto, armado, archivo: variante === 'prueba' ? FLUJO_PRUEBA_LOCAL : FLUJO_PRODUCCION_LOCAL };
  });
  const pendientes = marcadoresDeLoArmado(armados.map((x) => x.armado), versionados);
  // Recién aquí, con las dos variantes ya armadas y aprobadas por las guardias, se escribe. Permisos 600: llevan la ruta del receptor, que es una URL de capacidad.
  for (const x of armados) escribirLocalNuevo(join(salida, x.archivo), x.texto, x.archivo);
  return armados.map((x) => ({ archivo: x.archivo, nodos: x.armado.nodes.length, pendientes }));
}

// ----------------------------------------------------------------- línea de comandos
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.includes('--publicable')) {
    // --publicable [--flujo <json>] [--datos <json>]: solo lee. Sale 0 si se puede publicar, 1 si no, 2 si los argumentos están mal.
    const OPCIONES = ['--flujo', '--datos'];
    const opcion = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
    const resto = args.filter((a, i) => a !== '--publicable' && !OPCIONES.includes(a) && !OPCIONES.includes(args[i - 1]));
    if (resto.length || args.includes('--verificar') || OPCIONES.some((n) => args.includes(n) && !opcion(n))) {
      console.error('✗ uso: construir.mjs --publicable [--flujo <json>] [--datos <json>]'); process.exit(2);
    }
    // Un SyntaxError puede traer un fragmento del archivo: mensaje fijo, sin contenido.
    const leerJson = (ruta, que) => {
      const t = leerSiExiste(ruta, que);
      if (t === null) throw new Error(`no existe ${que}`);
      try { return JSON.parse(t); } catch { throw new Error(`JSON inválido en ${que}`); }
    };
    try {
      const flujoJson = leerJson(opcion('--flujo') || join(AQUI, FLUJO_PRODUCCION), 'el flujo');
      const rutaDatos = opcion('--datos');
      const datosLocales = rutaDatos !== undefined && rutaDatos.endsWith(SUFIJO_LOCAL);
      const datos = datosLocales ? cargarDatosLocal(rutaDatos) : cargarDatos(rutaDatos || ARCHIVO_DE_DATOS);
      const hallazgos = guardiaDePublicacion({ flujo: flujoJson, datos });
      // Además de lo anterior, el JSON que se publica pasa las MISMAS guardias de lo armado que al construirlo: un JSON local editado a mano (otra URL del verificador, `onError`/`continueOnFail`,
      // un `wabaIdEsperado` como expresión) no pasa. La variante sale de «Entrada de prueba» (solo la de prueba la tiene). La comparación de la entrada del receptor con su origen necesita los datos
      // con los que se armó (`--datos <archivo>.local.json`) o el flujo versionado con los datos versionados; sin ellos el valor armado no se puede cotejar y solo corren las guardias.
      const variante = Array.isArray(flujoJson && flujoJson.nodes) && flujoJson.nodes.some((n) => n && n.name === NODO_PRUEBA) ? 'prueba' : 'produccion';
      hallazgos.push(...guardias(variante, flujoJson, { mapaCrm: datos.crm, credencialIngesta: datos.credenciales.ingesta, rutaCarritoSustituida: true }));
      if (variante === 'produccion' && (datosLocales || !opcion('--flujo'))) hallazgos.push(...hallazgosDelReceptor(flujoJson, datos));
      if (hallazgos.length) {
        console.error('✗ El flujo de Casa Bermejo NO se puede publicar todavía:');
        for (const x of hallazgos) console.error(`  - ${x}`);
        process.exit(1);
      }
      console.log('✓ Completo, sin marcadores REEMPLAZAR_*, con la plantilla del aviso APPROVED y el costo de entrega declarado: se puede publicar (con el «sí» de Andres por acción).');
      process.exit(0);
    } catch (e) {
      console.error(e instanceof SyntaxError ? '✗ JSON inválido' : `✗ ${e instanceof Error ? e.message : String(e)}`);
      process.exit(1);
    }
  }
  if (args.includes('--local')) {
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
  if (desconocidos.length) { console.error(`✗ argumento desconocido: ${desconocidos.join(' ').slice(0, 60)}. Solo existen --verificar, --publicable y --local --datos <archivo>.local.json [--salida <directorio>]; sin argumentos escribe los JSON.`); process.exit(2); }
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
