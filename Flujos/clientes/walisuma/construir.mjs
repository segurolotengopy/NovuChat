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
 * ESTE ARCHIVO ES SOLO EL MANIFIESTO de Walisuma: el armador es el COMÚN del módulo `venta-digital` (`../../src/modulos/venta-digital/construir-venta.mjs`, importado y no copiado) y
 * reexporta sus funciones con los nombres de siempre. Sin lógica propia: lo propio del negocio es dato (el manifiesto), la plantilla (`flujo.plantilla.json`), los nodos del módulo (`venta-digital/nodos/`, pedidos con `@@vd+<paquetes>:<nodo>`) y los datos del tenant.
 *
 * ESTADO: flujo completo (PR-3), la entrada verificada del receptor, la entrada y la configuración, la puerta del turno (comercio no operativo, uso extendido y pausa por Tomar), los medios, la conversación
 * (una llamada al modelo que conversa y propone el pedido; el código valida contra el catálogo y calcula el total), el cobro REAL con el QR del comercio y su cotejo, los avisos al comercio y la salida.
 * `--publicable` sigue fallando mientras queden marcadores `REEMPLAZAR_*`, la plantilla `pedido_registrado` sin aprobar o el umbral de envío gratis (`envioGratisDesdeBs`) sin declarar.
 *
 * LOS DATOS son `admin/scripts/datos/walisuma/walisuma.json` (zona Tenants: solo marcadores `REEMPLAZAR_*`, nunca un token, una ruta de webhook real, un teléfono ni un identificador de Meta) y, para los textos y la voz del comercio,
 * `admin/scripts/datos/walisuma/config-base.json` (formato común B0: `datosDelTenant` del manifiesto).
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearArmadorDeVenta, CREDENCIAL_CRM, EMPALMES_DEL_PR3, esProgramaPrincipal, NODOS_CONTRATO_MEDIOS, NODOS_DE_CRM, NODOS_DEL_PR3, NODOS_DEL_RECEPTOR, ORIGEN_DEL_RECEPTOR } from '../../src/modulos/venta-digital/construir-venta.mjs';

export const AQUI = dirname(fileURLToPath(import.meta.url));
export const ARCHIVO_DE_DATOS = join(AQUI, '../../../admin/scripts/datos/walisuma/walisuma.json');
export const FLUJO_PRODUCCION = 'walisuma.json';
export const FLUJO_PRUEBA = 'walisuma.prueba.json';
// 47 + los 9 de la rama común del GUARDADO de medios (Flujos/src/core/sin-agente/guardado.mjs, contrato M1↔M2 del 29/10/2026 y v2 del 30/10):
// excepción declarada por Andres el 29/10/2026 para el guardado de medios, +9 nodos desde el contrato v2 del 30/10 (eran 11): docs/versiones-por-cliente.md.
// 56 + los 8 de la rama del miniCRM (`ramaCrm`, generada por el módulo `crm`): 56 → 64, excepción de tope aprobada por Andres (D2, 10/11/2026) y declarada en docs/versiones-por-cliente.md.
// +4: la rama del guardado de la IMAGEN SALIENTE del asistente (QR por media id; plan del 16/11/2026, bloque 2a): «Preparar guardado (saliente)», «Pedir imagen a Meta…», «Descargar imagen de Meta…» y «Guardar imagen enviada». 64 → 68: aprobación de Andres pendiente (docs/versiones-por-cliente.md).
// +1 el webhook «Carrito del catálogo» (módulo catalogo-web; tope 71 autorizado por Andres el 23/11/2026, «común, tope 71»): solo en la variante de producción.
// +4 la RÁFAGA (pieza común `Flujos/src/core/rafaga/`: «¿Esperar ráfaga?», «Esperar ráfaga», «Consultar ráfaga» y «Agrupar ráfaga»): 71 → 75, autorizado por Andres el 25/11/2026 («Sí, +4 nodos por flujo»); docs/versiones-por-cliente.md.
// +2 la llamada a Claude Haiku 5.5 (opción `modelo`, orden de Andres del 20/12/2026, igual que Casa Bermejo): «Preparar pedido» y «Conversar con el modelo (Anthropic)»: 76 → 78. docs/versiones-por-cliente.md.
// +2 la ficha vigente del anuncio (módulo `campanas`, 23/12/2026; solo producción): 80 → 82, pendiente de la autorización de Andres (docs/versiones-por-cliente.md). 0 mensajes por conversación.
export const TOPE_DE_NODOS = 82; // +2 la vía «enlace» del guardado de la imagen saliente (QR por enlace, 22/12/2026, plan PR-2). // +2 el indicador de escritura (21/11/2026, Andres); +1 «Comparar con fotos de referencia» (foto exacta, 07/12/2026)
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

/** El control de respaldo de lo que dice el modelo (se enciende con `controlDeRespaldo: "true"` en los datos del comercio; apagado o ausente, los nodos del control no se arman). */
// `reservados`: las líneas de la instrucción de sistema con datos del CLIENTE, que no viajan a la revisión (una prueba las compara con lo que arma el motor). `todoEnElSistema`: el motor de venta digital pone ahí todos los datos del turno.
export const OPCIONES_DEL_CONTROL = { reservados: ['DATOS DE ENTREGA ya conocidos'], todoEnElSistema: true };

const CONFIG_BASE = {
  plantilla: 'flujo.plantilla.json',
  raiz: '../..',
  // La base común de las ventas digitales (cobro, avisos, el motor de la conversación y el carrito: prefijos `cb`, `av`, `vd` y `vc`) y, al final, el texto y las piezas de venta del módulo (`texto-de-venta.js` y `piezas-de-venta.js`). Desde la Etapa 3a (01/12/2026) también las piezas comunes que antes eran copias propias: la red NIEGA_IA de core, el reporte del QR al servidor (`qr-del-pedido.js`, que ya no es un paquete: lo incluye una sola vez `librerias`), el botón y la intención del catálogo con sus complementos de opciones. Desde la Etapa 3b (01/12/2026), `frase.js` de core (`ctFrase`): las frases con marcadores son datos (`frases`) y el código las arma con `vdFrase`. Desde la Etapa 6 (02/12/2026), la ficha genérica (`core/sin-agente/ficha-venta.js`, `fv`) y, del módulo `venta-digital`, los datos del comercio y la ficha (`ficha.js`) y el motor del turno (`motor.js`, `vd`). Desde la Etapa 7a (03/12/2026), el texto seguro, la derivación y la revisión de la redacción (`texto-de-venta.js`) y el cableado de las piezas del pedido y del cobro (`piezas-de-venta.js`) son del módulo: ya no hay librería propia del tenant.
  librerias: ['../../src/modulos/venta-digital/cobro.js', '../../src/modulos/venta-digital/voz-del-guion.js', '../../src/modulos/venta-digital/solo-gracias.js', '../../src/modulos/venta-digital/diferencias.js', '../../src/modulos/venta-digital/avisos.js', '../../src/modulos/venta-digital/conversacion.js', '../../src/modulos/venta-digital/carrito.js', '../../src/modulos/pedidos/confirmar-pedido.js', '../../src/modulos/pedidos/pedido-del-carrito.js', '../../src/core/texto/niega-ia-normalizado.js', '../../src/core/texto/niega-ia-implicita.js', '../../src/core/texto/seguro.js', '../../src/core/texto/enmascarar.js', '../../src/core/conversacion/derivacion-texto.js', '../../src/core/texto/frase.js', '../../src/modulos/pedidos/qr-del-pedido.js', '../../src/modulos/catalogo-web/boton-del-catalogo.js', '../../src/modulos/catalogo-web/boton-del-catalogo-opciones.js', '../../src/modulos/productos/intencion-de-catalogo.js', '../../src/modulos/productos/intencion-de-catalogo-opciones.js', '../../src/modulos/productos/palabra-tolerante.js', '../../src/modulos/pedidos/tiendas.js', '../../src/modulos/pedidos/entrega.js', '../../src/modulos/pedidos/envio.js', '../../src/modulos/pedidos/intencion-de-pedido.js', '../../src/modulos/pedidos/factura.js', '../../src/modulos/pedidos/comprobante-diferencias.js', '../../src/modulos/pedidos/pedido-de-venta.js', '../../src/modulos/pedidos/aviso-del-pedido.js', '../../src/modulos/cobros/panel-de-cobro-y-comprobante.js', '../../src/modulos/crm/prospecto-de-venta.js', '../../src/core/sin-agente/ficha-venta.js', '../../src/modulos/venta-digital/ficha.js', '../../src/core/texto/negativa-sin-respaldo.js', '../../src/core/texto/promesa-diferida.js', '../../src/modulos/venta-digital/motor.js', '../../src/modulos/venta-digital/texto-de-venta.js', '../../src/modulos/venta-digital/piezas-de-venta.js', '../../src/modulos/venta-digital/respaldo-en-el-turno.js'],
  comun: ['../../src/modulos/venta-digital/nodos/_comun.js'],
  paquetes: {
    mensajes: ['../../src/core/sin-agente/mensajes.js'],
    filtro: ['../../src/core/texto/filtro-redaccion.js', '../../src/core/texto/filtro-redaccion-opciones.js'],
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
    // La ficha vigente del anuncio (pieza pura del módulo `campanas`, `fa*`): lo usa «Decidir turno» para entregarla al modelo como dato.
    'ficha-anuncio': ['../../src/modulos/campanas/ficha-del-anuncio.js'],
    // La plantilla del aviso fuera de la ventana («código para las dos», común con Casa Bermejo): `apPlantillaAviso`.
    'aviso-plantilla': ['../../src/modulos/pedidos/aviso-plantilla.js'],
    // Los nodos comunes neutros (zona venta-digital): se piden con `@@vd:<nodo>`.
    'vd-carga-de-entrada': ['../../src/core/sin-agente/turno/carga-de-entrada.js'],
    'vd-config-del-negocio': ['../../src/core/datos/datos-en-vivo.js', '../../src/core/datos/datos-de-consola.js', '../../src/core/sin-agente/venta-digital/config-del-negocio.js'],
    // Turno protegido (core): lo usan «Decidir turno» (con la red de expresiones), «Armar avisos» y «Armar mensajes». Apagado por omisión (`ficha.protegeConversacion`).
    proteccion: ['../../src/core/conversacion/proteccion-de-conversacion.js', '../../src/core/conversacion/turno-protegido.js'],
    'turno-protegido': ['../../src/core/conversacion/turno-protegido.js'],
    'vd-normalizar-entrada': ['../../src/core/conversacion/proteccion-de-conversacion.js', '../../src/core/sin-agente/venta-digital/normalizar-entrada.js'],
    'vd-puerta-del-turno': ['../../src/core/sin-agente/turno/puerta-del-turno.js'],
    'vd-resumen-del-turno': ['../../src/modulos/venta-digital/nodos/resumen-del-turno.js'],
    // El nodo «Interpretar lectura» (lo que leyó el modelo en el comprobante) es común de la venta digital: módulo Cobros (Etapa 5, 02/12/2026).
    'vd-interpretar-lectura': ['../../src/modulos/cobros/interpretar-lectura-de-venta.js'],
  },
  variantes: [
    { archivo: FLUJO_PRODUCCION, quitar: 'Entrada de prueba', nombre: 'se toma de los datos' },
    { archivo: FLUJO_PRUEBA, quitar: [], nombre: 'se toma de los datos' },
  ],
};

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
  controlDeRespaldo: /^(true|false)$/,
  // Los DOS avisos al comercio (orden de Andres, 28/12/2026): consulta (5 variables) y confirmación (7).
  avisoConsultaPlantilla: /^([a-z0-9_]{1,100}|REEMPLAZAR_[A-Z0-9_]+)$/,
  avisoConsultaEstado: /^(APPROVED|PENDING|REJECTED|PAUSED|DISABLED|IN_APPEAL|REEMPLAZAR_[A-Z0-9_]+)$/,
  avisoConfirmacionPlantilla: /^([a-z0-9_]{1,100}|REEMPLAZAR_[A-Z0-9_]+)$/,
  avisoConfirmacionEstado: /^(APPROVED|PENDING|REJECTED|PAUSED|DISABLED|IN_APPEAL|REEMPLAZAR_[A-Z0-9_]+)$/,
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
  // El cierre de un día por tienda («día:ClaveTienda:HH:MM», separados por coma; la clave es la de `tiendas`): sin el dato rige el cierre general.
  horarioCierresPorTienda: /^[0-6]:[A-Za-z0-9]{1,40}:([01]\d|2[0-3]):[0-5]\d(,[0-6]:[A-Za-z0-9]{1,40}:([01]\d|2[0-3]):[0-5]\d){0,13}$/,
  // El saludo precargado del botón de derivación. (Sin enlace del catálogo: decisión de Andres del 19/11/2026, «sin enlace por ahora».)
  saludoBotonDerivacion: /^[\p{L}\p{N} ,.¿?¡!-]{1,120}$/u,
  // Los anuncios de Meta por su `source_id`: «id:pieza,pieza|id:general|…». El id es un MARCADOR en el repositorio (repo público); las piezas, ids del catálogo.
  anunciosMeta: /^((REEMPLAZAR_[A-Z0-9_]+|\d{6,25}):(general|[a-z0-9-]{1,60}(,[a-z0-9-]{1,60}){0,9}))(\|(REEMPLAZAR_[A-Z0-9_]+|\d{6,25}):(general|[a-z0-9-]{1,60}(,[a-z0-9-]{1,60}){0,9})){0,29}$/,
  // La planilla del miniCRM: el id de la hoja de Google (un marcador en el repositorio) y el nombre de su pestaña.
  planillaProspectosId: /^(REEMPLAZAR_[A-Z0-9_]+|[A-Za-z0-9_-]{25,100})$/,
  planillaProspectosHoja: /^[\p{L}\p{N}_ .-]{1,100}$/u,
};

const armador = crearArmadorDeVenta({
  tenant: 'walisuma',
  // El texto «fuera de horario» repite el horario a mano y no se deriva de `horarioTiendas`: el horario no cambia en vivo en este comercio.
  sinDatosEnVivo: ['horarioTiendas', 'horarioDias', 'horarioApertura', 'horarioCierre', 'horarioCierresPorTienda'],
  nombreComercio: 'Walisuma',
  carpeta: AQUI,
  archivoDeDatos: ARCHIVO_DE_DATOS,
  flujos: { produccion: FLUJO_PRODUCCION, prueba: FLUJO_PRUEBA },
  topeDeNodos: TOPE_DE_NODOS,
  // Claude Haiku 5.5 (orden de Andres, 20/12/2026: todos los clientes de Walisuma, igual que Casa Bermejo). La credencial va por NOMBRE; el modelo de Gemini de «Config base» sigue para la lectura de imágenes y audio.
  modelo: { proveedor: 'anthropic', id: 'claude-haiku-5-5', credencial: 'Anthropic NovuChat' },
  controlDeRespaldo: OPCIONES_DEL_CONTROL,
  config: CONFIG_BASE,
  formasConfig: FORMAS_CONFIG,
  credenciales: ['ingesta', 'graph', 'graphPrueba', 'entradaPrueba', 'gemini', 'geminiPrueba'],
  camposObligatorios: ['phoneNumberIdEsperado', 'numeroRecepcion', 'nombreNegocio', 'planillaProspectosId', 'planillaProspectosHoja'],
  // El umbral de envío gratis NO se inventa: lo declara el comercio (entero en Bs, mayor que cero).
  clavesExigidas: { envioGratisDesdeBs: 'el monto desde el cual el envío es gratis' },
  // El reporte saliente de ESTE flujo: igual al común, más el EVENTO (`qr_enviado` con `reglaCobro: 2`, `referencia` y `monto`; `no_contactar` viaja siempre).
  reporteSaliente: "={{ (() => { const m = $('Armar mensajes').item.json; let principal = true; try { principal = !($('Enviar a WhatsApp').item.json || {}).error; } catch (e) { principal = true; } const r = { telefono: m.para, direccion: 'saliente', tipo: m.tipoReporte, texto: m.texto || '', idMeta: ((($json || {}).messages || [])[0] || {}).id || '' }; if (m.evento === 'no_contactar') { r.evento = 'no_contactar'; } else if (typeof m.evento === 'string' && m.evento && principal) { r.evento = m.evento; if (m.reglaCobro === 2) r.reglaCobro = 2; if (m.referencia) r.referencia = m.referencia; if (m.monto !== undefined && m.monto !== null) r.monto = m.monto; if (m.evento === 'qr_enviado' && Array.isArray(m.lineas) && m.lineas.length) { r.lineas = m.lineas; if (m.entrega) r.entrega = m.entrega; } } return JSON.stringify(r); })() }}",
  decisionDeAvisos: 'vdResolver',
  anfitrionesExtra: [],
  conMarcadorExtra: [],
  libresEnPruebaExtra: ['Comparar con fotos de referencia'], // foto exacta (07/12/2026): habla con NUESTRA Function con el token de ingesta, como «Guardar comprobante»
  publicacion: { aprobadas: ['avisoPedidoEstado', 'avisoRespaldoEstado'], umbralPositivo: { clave: 'envioGratisDesdeBs', pendiente: 'el comercio todavía no dijo desde qué monto el envío es gratis' }, planillaId: 'planillaProspectosId' },
  // La rama del miniCRM (módulo `crm`): 8 nodos debajo de «Armar mensajes» y encima de «Resumen del turno»; la variante de prueba no escribe en ninguna planilla.
  crm: { rama: { credencial: '@@cred:crm', desde: 'Armar mensajes', paquete: 'crm-decidir-senales', x: 6200, y: 600 }, vaciarEnPrueba: ['planillaProspectosId'] },
  rafaga: OPCIONES_DE_LA_RAFAGA,
  errorWorkflow: true, // la alerta de «envío incierto», solo en producción (se resuelve por nombre al publicar)
  // Los DATOS del comercio (Etapa 2, 30/11/2026; `redaccion`, Etapa 7a, 03/12/2026): `admin/scripts/datos/walisuma/config-base.json`, leídos por el lector común (B0) y escritos en «Config base»; el código los lee de ahí al correr.
  datosDelTenant: ['promptVoz', 'palabrasCatalogo', 'textos', 'derivacionIntros', 'motivosAviso', 'frasesProhibidasVoz', 'palabrasNoNombre', 'marcaParaNegacion', 'palabraSinPrecio', 'botonDerivacion', 'opcionesComunes', 'frases', 'tiendas', 'codigosDelPedido', 'piezasDelPedidoNuevo', 'unidadesCorporativas', 'ficha', 'redaccion', 'escenasDeCampana', 'imagenesDeProducto', 'identidad', 'piezasDestacadas', 'envioExterior', 'fichaDelAnuncio', 'vozDeConsola'],
  // La ficha vigente del anuncio (opción `fichaDelAnuncio`): dos nodos solo en producción; la credencial del relé va por NOMBRE (el alias lo da la sesión de WhatsApp-Modular).
  fichaDelAnuncio: { credencial: 'AAB1 envío · REEMPLAZAR_ALIAS_RELE_WALISUMA', posicion: [4220, 500] },
  // El enmascarado de números del reporte entrante es la MISMA flecha `ctEnmascarar` de core (una sola fuente con el que va antes del modelo; Etapa 4).
  enmascarado: { archivo: '../../src/core/texto/enmascarar.js', constante: 'ctEnmascarar', marca: '@@vd-enmascarar@@', nodo: 'Reportar mensaje (entrante)' },
});

export { CREDENCIAL_CRM, EMPALMES_DEL_PR3, NODOS_CONTRATO_MEDIOS, NODOS_DE_CRM, NODOS_DEL_PR3, NODOS_DEL_RECEPTOR, ORIGEN_DEL_RECEPTOR };
export const { CONFIG, cargarDatos, reemplazarTextos, leerReceptorDeOrigen, hallazgosDelReceptor, anfitrionPermitido, guardias, guardiaDePublicacion, armar: armarWalisuma, construir } = armador;

if (esProgramaPrincipal(import.meta.url)) armador.lineaDeComandos();
