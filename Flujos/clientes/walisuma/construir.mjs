#!/usr/bin/env node
/**
 * =============================================================================
 * construir.mjs — arma los JSON del flujo de venta de Walisuma (tenant walisuma) desde la plantilla y los datos
 * =============================================================================
 *
 *   node Flujos/clientes/walisuma/construir.mjs               escribe walisuma.json y walisuma.prueba.json
 *   node Flujos/clientes/walisuma/construir.mjs --verificar   no escribe: sale 1 si un JSON versionado difiere de lo que se arma o viola una guardia
 *   node Flujos/clientes/walisuma/construir.mjs --publicable [--flujo <json>] [--datos <json>]
 *                                                       no escribe: sale 0 si se puede publicar, 1 si no, 2 si los argumentos están mal. HOY SALE 1: quedan marcadores REEMPLAZAR_*
 *   (cualquier otro argumento se rechaza)
 *
 * ESTADO: flujo completo (PR-3), 47 nodos: la entrada verificada del receptor, la entrada y la configuración, la puerta del turno (comercio no operativo, uso extendido y pausa por Tomar), los medios, la conversación
 * (una llamada al modelo que conversa y propone el pedido; el código valida contra el catálogo y calcula el total), el cobro REAL con el QR del comercio y su cotejo, los avisos al comercio y la salida.
 * `--publicable` sigue fallando mientras queden marcadores `REEMPLAZAR_*`, la plantilla `pedido_registrado` sin aprobar o el umbral de envío gratis (`envioGratisDesdeBs`) sin declarar.
 *
 * QUÉ HACE. `flujo.plantilla.json` es el flujo sin el código, sin los datos y sin la entrada del receptor. El código de los nodos lo arma el armador genérico `../../src/core/sin-agente/construir.mjs` (importado, no copiado):
 *   - `@@dato:a.b.c@@` por ese dato; `@@cred:ingesta|graph|entradaPrueba|gemini` por el nombre de credencial del archivo de datos;
 *   - `@@medio:<paquete>`: los módulos comunes de medios (`Flujos/src/core/medios/*.js`) se INCLUYEN desde su fuente, nunca se copian;
 *   - `@@vd:<nodo>`: un nodo común NEUTRO: cuatro salen de core (`core/sin-agente/turno` y `core/sin-agente/venta-digital`) y solo `resumen-del-turno` y `_comun` son de `../../src/modulos/venta-digital/nodos/`; con las librerías y `_comun.js` delante (lo mismo que el modo `todo` del armador genérico, pero leyendo de la base común);
 *   - LA ENTRADA VERIFICADA DEL RECEPTOR (6 nodos) se INCLUYE leyéndolos POR NOMBRE de `../../src/core/receptor/entrada-del-receptor.plantilla.json` (core, solo lectura): `--verificar` falla si difieren de su origen;
 *   - LA CADENA DE ENVÍO es común (`../../src/core/sin-agente/envio.mjs`, `injertar()`), con las credenciales por NOMBRE;
 *   - dos variantes: PRODUCCIÓN (con el receptor y sin «Entrada de prueba») y PRUEBA (al revés).
 *
 * LOS DATOS son `admin/scripts/datos/walisuma/walisuma.json` (zona Tenants: solo marcadores `REEMPLAZAR_*`, nunca un token, una ruta de webhook real, un teléfono ni un identificador de Meta).
 */
import { closeSync, constants, openSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { armarVariante, leerProyecto } from '../../src/core/sin-agente/construir.mjs';
import { injertar } from '../../src/core/sin-agente/envio.mjs';
import { hallazgosCrm, injertarCrm, ramaCrm, rutasPaqueteCrmSenales, urlEncabezados, validarMapaCrm } from '../../src/modulos/crm/construir-crm.mjs';
import { hallazgosDelGuardado, injertarGuardado, NODOS_DE_INGESTA_DEL_GUARDADO, URL_DESCARGA_GUARDADO } from '../../src/core/sin-agente/guardado.mjs';
import { hallazgosDelIndicador, injertarIndicador } from '../../src/core/indicador/indicador-escritura.mjs';
import { fuentesDeLaCadenaComun, hallazgosDelGuardadoSaliente, injertarGuardadoSaliente, NODOS_DE_INGESTA_DEL_GUARDADO_SALIENTE, URL_DESCARGA_SALIENTE } from '../../src/core/sin-agente/guardado-saliente.mjs';
import { hallazgosDeLaRafaga, injertarRafaga } from '../../src/core/rafaga/rafaga.mjs';
import { textosDeHallazgos as hallazgosDeExpresionesN8n } from '../../src/core/sin-agente/expresiones.mjs';
import { problemasDeReferencias } from '../../src/core/sin-agente/referencias.mjs';
import { cargaConCarrito, hallazgosDelCarrito, injertarCarrito, WEBHOOK_DEL_CARRITO } from '../../src/modulos/catalogo-web/carrito-del-catalogo.mjs';

export const AQUI = dirname(fileURLToPath(import.meta.url));
export const ARCHIVO_DE_DATOS = join(AQUI, '../../../admin/scripts/datos/walisuma/walisuma.json');
export const ORIGEN_DEL_RECEPTOR = join(AQUI, '../../src/core/receptor/entrada-del-receptor.plantilla.json');
// 47 + los 9 de la rama común del GUARDADO de medios (Flujos/src/core/sin-agente/guardado.mjs, contrato M1↔M2 del 29/10/2026 y v2 del 30/10):
// excepción declarada por Andres el 29/10/2026 para el guardado de medios, +9 nodos desde el contrato v2 del 30/10 (eran 11): docs/versiones-por-cliente.md.
// 56 + los 8 de la rama del miniCRM (`ramaCrm`, generada por el módulo `crm`): 56 → 64, excepción de tope aprobada por Andres (D2, 10/11/2026) y declarada en docs/versiones-por-cliente.md.
// +4: la rama del guardado de la IMAGEN SALIENTE del asistente (QR por media id; plan del 16/11/2026, bloque 2a): «Preparar guardado (saliente)», «Pedir imagen a Meta…», «Descargar imagen de Meta…» y «Guardar imagen enviada». 64 → 68: aprobación de Andres pendiente (docs/versiones-por-cliente.md).
// +1 el webhook «Carrito del catálogo» (módulo catalogo-web; tope 71 autorizado por Andres el 23/11/2026, «común, tope 71»): solo en la variante de producción.
// +4 la RÁFAGA (pieza común `Flujos/src/core/rafaga/`: «¿Esperar ráfaga?», «Esperar ráfaga», «Consultar ráfaga» y «Agrupar ráfaga»): 71 → 75, autorizado por Andres el 25/11/2026 («Sí, +4 nodos por flujo»); docs/versiones-por-cliente.md.
export const TOPE_DE_NODOS = 75; // +2 el indicador de escritura (21/11/2026, Andres)
/** La ráfaga: el ancla es «Puerta del turno» (tras ella solo quedan los medios y «Decidir turno»); el item sale de «Normalizar entrada», que emite `texto` (no `userInput`) y corre una vez por mensaje. */
export const OPCIONES_DE_LA_RAFAGA = {
  ancla: { nodo: 'Puerta del turno', salida: 0, destino: '¿Bajar medio?' },
  fuente: 'Normalizar entrada',
  campos: { texto: 'texto' },
  // El nodo que lee `textoDelTurno` de «Agrupar ráfaga» (la pieza lo valida por código).
  consumidor: 'Decidir turno',
  puerta: "$('Puerta del turno').first().json.ruta === 'sigue'",
  // Debajo de todo el flujo de conversación y encima del guardado (el lienzo no se pisa; el orden de ejecución no depende de este dibujo: la ráfaga es una cadena en línea).
  posicion: [1640, 1000],
};
/** Los 8 nodos de la rama del miniCRM (el módulo `crm` los genera). */
export const NODOS_DE_CRM = ['Prospecto para la planilla', 'Buscar teléfono en planilla', 'Leer IDs de la planilla', 'Leer encabezados de la planilla', 'Decidir fila de la planilla', '¿Acción de la planilla?', 'Agregar fila', 'Actualizar fila'];
export const CREDENCIAL_CRM = (tenant) => `Google Sheets miniCRM (crm-${tenant})`;
const TENANT = 'walisuma';
export const FLUJO_PRODUCCION = 'walisuma.json';
export const FLUJO_PRUEBA = 'walisuma.prueba.json';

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
  // La base común de las ventas digitales (cobro, avisos, el motor de la conversación y el carrito: prefijos `cb`, `av`, `vd` y `vc`) y, al final, lo PROPIO de Walisuma (`wl.js`: datos, textos y `CN_TENANT`; `wl-venta.js`: la decisión de la venta).
  librerias: ['../../src/modulos/venta-digital/cobro.js', '../../src/modulos/venta-digital/diferencias.js', '../../src/modulos/venta-digital/avisos.js', '../../src/modulos/venta-digital/conversacion.js', '../../src/modulos/venta-digital/carrito.js', '../../src/modulos/pedidos/confirmar-pedido.js', 'src/lib/wl.js', 'src/lib/wl-venta.js'],
  comun: ['../../src/modulos/venta-digital/nodos/_comun.js'],
  paquetes: {
    mensajes: ['../../src/core/sin-agente/mensajes.js'],
    filtro: ['../../src/core/texto/filtro-redaccion.js'],
    // Pedido de baja por texto (pieza común del core): `bjPideBaja` en «Decidir turno» y `bjTextoBaja` en «Armar mensajes».
    baja: ['../../src/core/conversacion/baja.js'],
    // Sin la pieza común `identidad.js`: Walisuma dice que es una IA solo si le preguntan (decisión 2; excepción permanente en `admin/pruebas/core/ux/identidad.ts`).
    // El anuncio por su TITULAR (`referral.headline`, campañas vigentes de la consola): la misma pieza común que usa «Preparar imagen», ahora también en «Decidir turno».
    titular: ['../../src/core/medios/anuncio-por-titular.js'],
    'm-transcripcion': ['../../src/core/medios/preparar-transcripcion.js'],
    'm-imagen': ['../../src/core/medios/anuncio-por-titular.js', '../../src/core/medios/preparar-imagen.js'],
    'm-no-aceptado': ['../../src/core/medios/medio-no-aceptado.js'],
    // Leer la imagen de una pieza o de un anuncio y cruzarla con el catálogo POR CÓDIGO (módulo común de Pedidos; `li*`): lo usa «Decidir turno».
    'leer-imagen': ['../../src/modulos/pedidos/leer-imagen.js'],
    // Módulo común de Pedidos: lo que el flujo reporta con `qr_enviado` para que el servidor cree el pedido `wa_<referencia>` (solo ids, cantidades y entrega; nunca precios).
    'pedidos-qr': ['../../src/modulos/pedidos/qr-del-pedido.js'],
    // La plantilla del aviso fuera de la ventana («código para las dos», común con Casa Bermejo): `apPlantillaAviso`, `apParametrosConsulta`.
    'aviso-plantilla': ['../../src/modulos/pedidos/aviso-plantilla.js'],
    // Los nodos comunes neutros (zona venta-digital): se piden con `@@vd:<nodo>`.
    'vd-carga-de-entrada': ['../../src/core/sin-agente/turno/carga-de-entrada.js'],
    'vd-config-del-negocio': ['../../src/core/sin-agente/venta-digital/config-del-negocio.js'],
    'vd-normalizar-entrada': ['../../src/core/sin-agente/venta-digital/normalizar-entrada.js'],
    'vd-puerta-del-turno': ['../../src/core/sin-agente/turno/puerta-del-turno.js'],
    'vd-resumen-del-turno': ['../../src/modulos/venta-digital/nodos/resumen-del-turno.js'],
    // El miniCRM es un módulo (nunca se copia): los paquetes de código del adaptador general de señales.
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

// ----------------------------------------------------------------- los datos
const MARCADOR = /^REEMPLAZAR_[A-Z0-9_]+$/;
const FORMAS_CONFIG = {
  waGraphVersion: /^v\d{1,2}\.\d{1,2}$/,
  phoneNumberIdEsperado: /^(\d{6,25}|REEMPLAZAR_[A-Z0-9_]+)$/,
  numeroRecepcion: /^(\d{6,20}|REEMPLAZAR_[A-Z0-9_]+)$/,
  contactoAviso: /^(\d{6,20}|REEMPLAZAR_[A-Z0-9_]+)$/,
  prefijosPermitidos: /^\d{1,4}(,\d{1,4})*$/,
  // El envío es gratis desde este monto en Bs (entero, incluido el umbral); lo declara el comercio.
  envioGratisDesdeBs: /^\d{1,6}$/,
  telefonosDePrueba: /^(\d{6,20}(,\d{6,20})*|REEMPLAZAR_[A-Z0-9_]+)$/,
  // El ÚNICO modelo de este flujo: gemini-3.5-flash-lite.
  modelo: /^gemini-3\.5-flash-lite$/,
  temperatura: /^(0|1|0\.\d{1,2})$/,
  avisoPedidoPlantilla: /^([a-z0-9_]{1,100}|REEMPLAZAR_[A-Z0-9_]+)$/,
  avisoPedidoEstado: /^(APPROVED|PENDING|REJECTED|PAUSED|DISABLED|IN_APPEAL|REEMPLAZAR_[A-Z0-9_]+)$/,
  avisoPlantillaIdioma: /^[a-z]{2,3}(_[A-Z]{2})?$/,
  // La plantilla de RESPALDO (4 variables): se usa cuando la del aviso (10 variables) no está APPROVED («código para las dos», Andres 18/11/2026).
  avisoRespaldoPlantilla: /^([a-z0-9_]{1,100}|REEMPLAZAR_[A-Z0-9_]+)$/,
  avisoRespaldoEstado: /^(APPROVED|PENDING|REJECTED|PAUSED|DISABLED|IN_APPEAL|REEMPLAZAR_[A-Z0-9_]+)$/,
  // El horario de las tiendas (texto para el cliente) y su forma para el reloj de «fuera de horario» (días 0=domingo … 6=sábado; HH:MM de La Paz).
  horarioTiendas: /^[\p{L}\p{N} :,.-]{1,80}$/u,
  // La ubicación de cada tienda: coordenadas «lat,lng» (el código arma el enlace de Google Maps; el repositorio no guarda enlaces).
  tiendaLaPazCoordenadas: /^-?\d{1,3}\.\d{1,8},-?\d{1,3}\.\d{1,8}$/,
  tiendaSantaCruzCoordenadas: /^-?\d{1,3}\.\d{1,8},-?\d{1,3}\.\d{1,8}$/,
  horarioDias: /^[0-6](,[0-6]){0,6}$/,
  horarioApertura: /^([01]\d|2[0-3]):[0-5]\d$/,
  horarioCierre: /^([01]\d|2[0-3]):[0-5]\d$/,
  // El saludo precargado del botón de derivación. (Sin enlace del catálogo: decisión de Andres del 19/11/2026, «sin enlace por ahora».)
  saludoBotonDerivacion: /^[\p{L}\p{N} ,.¿?¡!-]{1,120}$/u,
  // Los anuncios de Meta por su `source_id`: «id:pieza,pieza|id:general|…». El id es un MARCADOR en el repositorio (repo público); las piezas, ids del catálogo.
  anunciosMeta: /^((REEMPLAZAR_[A-Z0-9_]+|\d{6,25}):(general|[a-z0-9-]{1,60}(,[a-z0-9-]{1,60}){0,9}))(\|(REEMPLAZAR_[A-Z0-9_]+|\d{6,25}):(general|[a-z0-9-]{1,60}(,[a-z0-9-]{1,60}){0,9})){0,29}$/,
  // La planilla del miniCRM: el id de la hoja de Google (un marcador en el repositorio) y el nombre de su pestaña.
  planillaProspectosId: /^(REEMPLAZAR_[A-Z0-9_]+|[A-Za-z0-9_-]{25,100})$/,
  planillaProspectosHoja: /^[\p{L}\p{N}_ .-]{1,100}$/u,
};
const CARACTERES_PELIGROSOS = /["'\\{}\r\n]/;

/** Lee y valida el archivo de datos. Cada error nombra el campo. */
export function cargarDatos(ruta = ARCHIVO_DE_DATOS) {
  const texto = leerSiExiste(ruta, 'walisuma.json');
  if (texto === null) throw new Error(`no existe el archivo de datos ${ruta}`);
  let d;
  try { d = JSON.parse(texto); } catch (e) { throw new Error('walisuma.json: no es un JSON válido'); }
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('walisuma.json: tiene que ser un objeto');
  const errores = [];
  const cadena = (ruta2, v) => { if (typeof v !== 'string' || v.trim() === '') errores.push(`${ruta2}: falta`); };
  cadena('nombreFlujo', d.nombreFlujo);
  cadena('nombreFlujoPrueba', d.nombreFlujoPrueba);
  // Repo público: las credenciales van por NOMBRE y como marcador (el publicador las empareja con las de la instancia).
  for (const c of ['ingesta', 'graph', 'graphPrueba', 'entradaPrueba', 'gemini', 'geminiPrueba']) {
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
  const cb = d.configBase && typeof d.configBase === 'object' && !Array.isArray(d.configBase) ? d.configBase : null;
  if (!cb) errores.push('configBase: falta');
  else {
    for (const [c, v] of Object.entries(cb)) {
      if (!['string', 'number', 'boolean'].includes(typeof v)) errores.push(`configBase.${c}: solo texto, número o booleano`);
      if (FORMAS_CONFIG[c] && !FORMAS_CONFIG[c].test(String(v))) errores.push(`configBase.${c}: forma no válida`);
    }
    for (const c of ['phoneNumberIdEsperado', 'numeroRecepcion', 'nombreNegocio', 'planillaProspectosId', 'planillaProspectosHoja']) if (cb[c] === undefined || cb[c] === '') errores.push(`configBase.${c}: falta`);
    // El umbral de envío gratis NO se inventa: lo declara el comercio (entero en Bs, mayor que cero).
    if (cb.envioGratisDesdeBs === undefined) errores.push('configBase.envioGratisDesdeBs: falta la clave (el monto desde el cual el envío es gratis)');
  }
  // El mapa de columnas del miniCRM: lo valida el MISMO validador que corre en n8n.
  if (d.crm === undefined) errores.push('crm: falta (el mapa de columnas de la planilla)');
  else for (const m of validarMapaCrm(d.crm)) errores.push(`crm: ${m}`);
  if (errores.length) throw new Error(`walisuma.json: datos no válidos: ${errores.join('; ')}`);
  return d;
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
  if (mapaDeCrm === undefined) { try { mapaDeCrm = JSON.parse(leerSiExiste(ARCHIVO_DE_DATOS, 'walisuma.json')).crm; } catch (e) { mapaDeCrm = undefined; } }
  if (!mapaDeCrm || !mapaDeCrm.columnas) h.push('miniCRM: faltan los datos `crm` (el mapa de columnas): sin él no se pueden comprobar los rangos de lectura');
  else h.push(...hallazgosCrm(flujo || {}, mapaDeCrm).map((x) => `miniCRM: ${x}`));
  // El GUARDADO de medios (obligatorio en todo flujo con medios): la rama común completa, en su lugar y con las credenciales correctas.
  h.push(...hallazgosDelGuardado(flujo || {}));
  h.push(...hallazgosDelIndicador(flujo || {}, { exigir: true }));
  // La ráfaga (módulo común): los cuatro nodos canónicos, en línea entre «Puerta del turno» y «¿Bajar medio?», y «Reportar mensaje (entrante)» corriendo antes.
  h.push(...hallazgosDeLaRafaga(flujo || {}, { exigir: true, campos: OPCIONES_DE_LA_RAFAGA.campos, fuente: OPCIONES_DE_LA_RAFAGA.fuente, consumidor: OPCIONES_DE_LA_RAFAGA.consumidor }));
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
    const libres = new Set([NODO_PRUEBA, 'Traer configuración', 'Consultar ráfaga', 'Reportar mensaje (entrante)', 'Reportar mensaje (saliente)', 'Guardar comprobante', 'Cotejar en el servidor', 'Avisar al servidor', ...NODOS_DE_INGESTA_DEL_GUARDADO, ...NODOS_DE_INGESTA_DEL_GUARDADO_SALIENTE]);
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
  h.push(...hallazgosDelCarrito(flujo || {}, { tenant: TENANT, credencialIngesta: opciones.credencialIngesta, variante }));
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
      if (!anfitrionPermitido(String(p(v).url || ''))) h.push('«Verificar firma con el receptor» llama a un anfitrión no permitido');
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
  const unica = variante === 'produccion' ? NODO_RECEPTOR : NODO_PRUEBA;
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
  if (hay('Armar avisos') && !(/wlResolver\(/.test(codigoAvisos) && /apPlantillaAviso\(/.test(codigoAvisos) && /avPlantilla\(/.test(codigoAvisos))) h.push('«Armar avisos» no lleva la decisión ni la plantilla: el aviso fuera de la ventana no saldría');
  const cotejar = por('Cotejar en el servidor');
  if (cotejar && !/cotejarComprobanteVenta$/.test(String(p(cotejar).url || ''))) h.push('«Cotejar en el servidor» no llama a cotejarComprobanteVenta');
  const modelo = por('Conversar con el modelo');
  if (modelo && !/^=?https:\/\/generativelanguage\.googleapis\.com\/v1beta\/models\//.test(String(p(modelo).url || ''))) h.push('«Conversar con el modelo» no llama a Gemini');
  const avisar = por('Avisar al servidor');
  if (avisar) {
    const cuerpo = String(p(avisar).jsonBody || '');
    if (!/ingesta$/.test(String(p(avisar).url || '')) || p(avisar).method !== 'POST') h.push('«Avisar al servidor» no hace POST a la ingesta');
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
  const conMarcador = new Set(['Config base', NODO_RECEPTOR, 'Verificar firma con el receptor', NODO_PRUEBA, WEBHOOK_DEL_CARRITO]);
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
 * Este flujo es un ESQUELETO (PR-2): no se publica hasta que el PR-3 lo complete. Además, como los demás: sin marcadores `REEMPLAZAR_*`, con la plantilla del aviso aprobada por Meta y con el umbral de envío gratis declarado.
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
  const base = nodos.find((n) => n.name === 'Config base');
  const lista = base && base.parameters && base.parameters.assignments && base.parameters.assignments.assignments;
  const cb = Array.isArray(lista) ? Object.fromEntries(lista.map((a) => [a.name, a.value])) : (datos && datos.configBase);
  if (!cb || typeof cb !== 'object') h.push('no se puede leer la configuración base');
  else {
    // «Código para las dos»: basta UNA aprobada, la del aviso (10 variables) o la de respaldo (4 variables).
    if (cb.avisoPedidoEstado !== 'APPROVED' && cb.avisoRespaldoEstado !== 'APPROVED') h.push('ni avisoPedidoEstado ni avisoRespaldoEstado son APPROVED (Meta no aprobó ninguna plantilla del aviso de pedido)');
    if (!(Number(cb.envioGratisDesdeBs) > 0)) h.push('envioGratisDesdeBs sin declarar: el comercio todavía no dijo desde qué monto el envío es gratis');
  }
  for (const n of ['Guardar comprobante']) if (!nombres.has(n)) h.push(`falta el nodo «${n}»`);
  // La planilla del miniCRM: sin id real de la hoja el flujo no guarda prospectos (el marcador ya se reporta arriba; aquí se nombra la causa).
  if (cb && typeof cb === 'object' && !/^[A-Za-z0-9_-]{25,100}$/.test(String(cb.planillaProspectosId || ''))) h.push('planillaProspectosId sin un id real de la hoja del miniCRM (marcador o vacío): sin la planilla de Walisuma el flujo no guarda prospectos');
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
export function armarWalisuma(proyecto, datos, v, origenReceptor = leerReceptorDeOrigen()) {
  const prueba = v.archivo === FLUJO_PRUEBA;
  const donde = v.archivo;
  const plantilla = JSON.parse(JSON.stringify(proyecto.plantilla));
  const quitar = new Set(Array.isArray(v.quitar) ? v.quitar : (v.quitar ? [v.quitar] : []));
  plantilla.nodes = plantilla.nodes.filter((n) => !quitar.has(n.name));
  // LA RAMA DEL miniCRM se GENERA (módulo `crm`), no se copia: 8 nodos debajo de «Armar mensajes» y encima de «Resumen del turno», que sigue siendo el último. La credencial la calcula el tenant, no sale de los datos.
  const rama = ramaCrm({ credencial: '@@cred:crm', desde: 'Armar mensajes', paquete: 'crm-decidir-senales', x: 6200, y: 600 });
  plantilla.nodes.push(...rama.nodes);
  Object.assign(plantilla.connections, rama.connections);
  const previoDeArmar = (plantilla.connections['Armar mensajes'] && plantilla.connections['Armar mensajes'].main && plantilla.connections['Armar mensajes'].main[0]) || [];
  plantilla.connections['Armar mensajes'] = { main: [[...previoDeArmar, { node: rama.entrada, type: 'main', index: 0 }]] };
  // La entrada verificada del receptor se INCLUYE (solo en producción), leída por nombre de su origen; «Descartar repetidos» sigue a «Config base».
  if (!prueba) {
    plantilla.nodes.unshift(...JSON.parse(JSON.stringify(origenReceptor.nodes)));
    Object.assign(plantilla.connections, JSON.parse(JSON.stringify(origenReceptor.conexiones)));
    plantilla.connections['Descartar repetidos'] = { main: [[{ node: 'Config base', type: 'main', index: 0 }]] };
    // El carrito del catálogo web (módulo catalogo-web): el webhook y su conexión; el código de «Carga de entrada» lo incluye más abajo. La variante de prueba no lo lleva.
    injertarCarrito(plantilla, { tenant: TENANT, credencialIngesta: dato(datos, 'credenciales.ingesta', donde), prueba });
  }
  // El enmascarado de números del reporte entrante es la MISMA flecha `wlEnmascarar` de `src/lib/wl.js` (una sola fuente con el que va antes del modelo): se inyecta en la expresión.
  const fuenteWl = readFileSync(join(AQUI, 'src/lib/wl.js'), 'utf8');
  const flecha = /\nconst wlEnmascarar = (\(texto, conservarCelular\) => \{[\s\S]*?\n\});\n/.exec(fuenteWl);
  if (!flecha) throw new Error(`${donde}: no se encontró \`wlEnmascarar\` en src/lib/wl.js`);
  for (const n of plantilla.nodes) {
    if (n.name === 'Reportar mensaje (entrante)' && typeof n.parameters.jsonBody === 'string') {
      if (!n.parameters.jsonBody.includes('@@wl-enmascarar@@')) throw new Error(`${donde}: «Reportar mensaje (entrante)» perdió la marca del enmascarado`);
      n.parameters.jsonBody = n.parameters.jsonBody.replace('@@wl-enmascarar@@', () => flecha[1]);
    }
    n.parameters = reemplazarTextos(n.parameters, datos, `${donde} · ${n.name}`);
    for (const c of Object.values(n.credentials || {})) {
      const m = /^@@cred:(ingesta|graph|entradaPrueba|gemini|crm)$/.exec(String(c.name));
      // EXCEPCIÓN DECLARADA a «la prueba nunca usa credenciales de producción» (la misma de Antonio, Evy, Emma y Rubén): la variante de prueba lleva el NOMBRE de la credencial del miniCRM del tenant (el id va vacío: no resuelve nada); sin id de planilla la rama no escribe.
      if (m && m[1] === 'crm') { c.name = CREDENCIAL_CRM(TENANT); continue; }
      // La variante de PRUEBA nunca usa las credenciales de producción de Meta ni de Gemini.
      const clave = prueba && m && m[1] === 'graph' ? 'graphPrueba' : (prueba && m && m[1] === 'gemini' ? 'geminiPrueba' : (m ? m[1] : ''));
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
    credenciales: { graph: dato(datos, prueba ? 'credenciales.graphPrueba' : 'credenciales.graph', donde), ingesta: dato(datos, 'credenciales.ingesta', donde) },
    ingestaUrl: `https://${ANFITRION_CONSOLA}/ingesta`,
    entrada: 'Normalizar entrada',
    desde: [6200, 300],
  });
  // Puerta de la entrega (propia): el reporte saliente cuelga de «¿Meta aceptó?». Solo se reencamina la CONEXIÓN de la cadena común; sus nodos quedan intactos.
  const reporta = plantilla.connections['¿Reportar? (saliente)'];
  if (!reporta || !reporta.main[0] || reporta.main[0].length !== 1 || reporta.main[0][0].node !== 'Reportar mensaje (saliente)') throw new Error(`${donde}: la cadena común cambió: «¿Reportar? (saliente)» ya no cuelga de «Reportar mensaje (saliente)»`);
  reporta.main[0] = [{ node: '¿Meta aceptó?', type: 'main', index: 0 }];
  // El reporte saliente de ESTE flujo (propio): igual al común, más el EVENTO. `qr_enviado` lleva `reglaCobro: 2` (QR REAL: abre el cobro de 15 minutos, 3 intentos), `referencia` (el pedido) y `monto` (el del carrito):
  // contra ese número coteja el servidor, y solo viaja si el envío de la imagen fue aceptado. `no_contactar` viaja SIEMPRE.
  const rep = plantilla.nodes.find((n) => n.name === 'Reportar mensaje (saliente)');
  if (!rep || typeof rep.parameters.jsonBody !== 'string' || !rep.parameters.jsonBody.includes('evento: m.evento')) throw new Error(`${donde}: la cadena común cambió: «Reportar mensaje (saliente)» ya no arma el cuerpo esperado`);
  rep.parameters.jsonBody = "={{ (() => { const m = $('Armar mensajes').item.json; let principal = true; try { principal = !($('Enviar a WhatsApp').item.json || {}).error; } catch (e) { principal = true; } const r = { telefono: m.para, direccion: 'saliente', tipo: m.tipoReporte, texto: m.texto || '', idMeta: ((($json || {}).messages || [])[0] || {}).id || '' }; if (m.evento === 'no_contactar') { r.evento = 'no_contactar'; } else if (typeof m.evento === 'string' && m.evento && principal) { r.evento = m.evento; if (m.reglaCobro === 2) r.reglaCobro = 2; if (m.referencia) r.referencia = m.referencia; if (m.monto !== undefined && m.monto !== null) r.monto = m.monto; if (m.evento === 'qr_enviado' && Array.isArray(m.lineas) && m.lineas.length) { r.lineas = m.lineas; if (m.entrega) r.entrega = m.entrega; } } return JSON.stringify(r); })() }}";
  // El GUARDADO de medios (módulo común, nunca copiado): cuelga de «Reportar mensaje (entrante)», debajo de todo; credenciales tomadas por nombre del flujo ya armado.
  injertarGuardado(plantilla, { guardarUrl: `https://${ANFITRION_CONSOLA}/guardarMedio` });
  // El GUARDADO de la imagen que el asistente ENVÍA (QR por media id): módulo común, cuelga de «Reportar mensaje (saliente)» y va debajo de todo (plan del 16/11/2026, bloque 2a).
  injertarGuardadoSaliente(plantilla, { guardarUrl: `https://${ANFITRION_CONSOLA}/guardarMedio`, vias: ['media'], fuentes: fuentesDeLaCadenaComun() });
  // El INDICADOR de escritura (los tres puntos; módulo común, nunca copiado): rama lateral ANTES del modelo, con la credencial del envío por Graph, sin Continue on Fail fuera de ese nodo. Excepción a la prohibición 5 autorizada por Andres el 21/11/2026.
  injertarIndicador(plantilla, { ancla: { nodo: '¿Conversar con el modelo?' } });
  const texto = armarVariante({ ...proyecto, plantilla }, { archivo: v.archivo, nombre: dato(datos, prueba ? 'nombreFlujoPrueba' : 'nombreFlujo', donde), quitar: [] });
  const flujo = JSON.parse(texto);
  // La RÁFAGA de textos (módulo común, nunca copiado): agrupa los textos seguidos del mismo teléfono para que responda UNA sola ejecución (quita n-1 mensajes por ráfaga de n, nunca agrega). Va DESPUÉS de «Reportar mensaje (entrante)» y de «Puerta del turno».
  // Se injerta sobre el flujo YA armado: la pieza valida por código que «Decidir turno» (el consumidor) lee `textoDelTurno`, y eso solo se ve con el código incluido (en la plantilla es una marca `@@`).
  injertarRafaga(flujo, OPCIONES_DE_LA_RAFAGA);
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
    const texto = armarWalisuma(proyecto, datos, v, origen);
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
      const hallazgos = guardiaDePublicacion({ flujo: flujoJson, datos: cargarDatos(opcion('--datos') || ARCHIVO_DE_DATOS) });
      if (hallazgos.length) {
        console.error('✗ El flujo de Walisuma NO se puede publicar todavía:');
        for (const x of hallazgos) console.error(`  - ${x}`);
        process.exit(1);
      }
      console.log('✓ Completo, sin marcadores REEMPLAZAR_*, con la plantilla del aviso APPROVED y el umbral de envío gratis declarado: se puede publicar (con el «sí» de Andres por acción).');
      process.exit(0);
    } catch (e) {
      console.error(e instanceof SyntaxError ? '✗ JSON inválido' : `✗ ${e instanceof Error ? e.message : String(e)}`);
      process.exit(1);
    }
  }
  const desconocidos = args.filter((a) => a !== '--verificar');
  if (desconocidos.length) { console.error(`✗ argumento desconocido: ${desconocidos.join(' ').slice(0, 60)}. Solo existen --verificar y --publicable; sin argumentos escribe los JSON.`); process.exit(2); }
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
