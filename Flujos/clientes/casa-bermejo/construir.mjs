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
 * ESTE ARCHIVO ES SOLO EL MANIFIESTO de Casa Bermejo (E1 de su migración, 14/12/2026): el armador es el COMÚN del módulo `venta-digital` (`../../src/modulos/venta-digital/construir-venta.mjs`, importado y no copiado) y
 * reexporta sus funciones con los nombres de siempre. Sin lógica propia: lo propio del negocio es dato (el manifiesto y sus opciones: `catalogoExterno`, `destinosDelAlias`, `verificadorInterno`, `carritoEstricto`, `exigirEnCodigo`, `local`),
 * la plantilla (`flujo.plantilla.json`), la librería propia (`src/lib/`) y los datos del tenant.
 *
 * ESTADO: flujo completo (PR-3), 72 nodos: la entrada verificada del receptor, la entrada y la configuración, la puerta del turno (comercio no operativo, uso extendido y pausa por Tomar), los medios, la conversación
 * (una llamada al modelo que conversa y propone el pedido; el código valida contra el catálogo y calcula el total), el cobro REAL con el QR del comercio y su cotejo, los avisos al comercio y la salida.
 * `--publicable` sigue fallando mientras queden marcadores `REEMPLAZAR_*`, la plantilla `pedido_registrado` sin aprobar o el costo de entrega sin declarar.
 *
 * LOS DATOS son `admin/scripts/datos/casa-bermejo/casa-bermejo.json` (zona Tenants: solo marcadores `REEMPLAZAR_*`, nunca un token, una ruta de webhook real, un teléfono ni un identificador de Meta).
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crearArmadorDeVenta, CREDENCIAL_CRM, EMPALMES_DEL_PR3, esProgramaPrincipal, mapaGoogleValido, nombreLocal, NODOS_CONTRATO_MEDIOS, NODOS_DE_CRM, NODOS_DEL_PR3, NODOS_DEL_RECEPTOR, ORIGEN_DEL_RECEPTOR, SUFIJO_LOCAL, URL_AVISAR_EXPR, URL_COTEJAR_EXPR } from '../../src/modulos/venta-digital/construir-venta.mjs';

export const AQUI = dirname(fileURLToPath(import.meta.url));
export const ARCHIVO_DE_DATOS = join(AQUI, '../../../admin/scripts/datos/casa-bermejo/casa-bermejo.json');
// 47 + los 9 de la rama común del GUARDADO de medios (Flujos/src/core/sin-agente/guardado.mjs, contrato M1↔M2 del 29/10/2026 y v2 del 30/10):
// +1 nodo (`Traer catálogo`, 57): excepción APROBADA por Andres el 12/11/2026 (docs/versiones-por-cliente.md, «Estado al 12/11/2026 (Casa Bermejo)»). Excepción declarada por Andres el 29/10/2026 para el guardado de medios, +9 nodos desde el contrato v2 del 30/10 (eran 11): docs/versiones-por-cliente.md.
// +4: la rama del guardado de la IMAGEN SALIENTE del asistente (QR por media id; plan del 16/11/2026, bloque 2a): «Preparar guardado (saliente)», «Pedir imagen a Meta…», «Descargar imagen de Meta…» y «Guardar imagen enviada». 57 → 61: aprobación de Andres pendiente (docs/versiones-por-cliente.md).
// +1 el webhook «Carrito del catálogo» (B4; excepción de tope aprobada por Andres, D9-a, 24/11/2026: 63 → 64): solo en la variante de producción (la de prueba queda en 58). docs/versiones-por-cliente.md.
// +8 la rama del miniCRM (`ramaCrm`, módulo `crm`; 14/12/2026, reclamo de Andres: Casa Bermejo estaba en producción sin miniCRM, y todos los comercios lo llevan; mismo caso que Walisuma, 56 → 64): 64 → 72, declarado en docs/versiones-por-cliente.md.
// +4 la RÁFAGA (pieza común `Flujos/src/core/rafaga/`; E5/E6 tramo 3b, 18/12/2026; ajuste n.º 1 de Silvana, «Sí, en E6» de Andres el 17/12/2026 y su orden del 18/12/2026 de terminar Bermejo con los ajustes, ráfaga incluida): 72 → 76; docs/versiones-por-cliente.md.
// +2 la llamada a Claude Haiku 5.5 (opción `modelo`, 18/12/2026, orden de Andres): «Preparar pedido» y «Conversar con el modelo (Anthropic)» por variante: 76 → 78 en producción y 70 → 72 en prueba.
// +1 «Traer catálogo del otro mercado» (19/12/2026): EXCEPCIÓN AUTORIZADA por Andres el 19/12/2026 («Agregar el nodo»): su regla de precios es +54 → ARS, otro → Bs y, si el cliente pide cambiar de moneda, la otra; sin este nodo el modelo no tiene el precio de la otra moneda (el contrato v1 da un solo mercado por llamada). 78 → 79 en producción y 72 → 73 en prueba. docs/versiones-por-cliente.md.
// +2 la ficha vigente del anuncio (módulo `campanas`, 24/12/2026; solo producción): 81 → 83, autorizado por Andres por botón el 24/12/2026. 0 mensajes por conversación.
export const TOPE_DE_NODOS = 83; // +2 la vía «enlace» del guardado de la imagen saliente (QR por enlace, 22/12/2026, plan PR-2). // +2 el indicador de escritura (21/11/2026, Andres)
// El tenant de este flujo para el marcador de la ruta del webhook del carrito (`REEMPLAZAR_RUTA_CARRITO_CASA_BERMEJO`).
export const TENANT = 'casa-bermejo';
/** La ráfaga: el ancla es «Puerta del turno» (antes de «Traer catálogo»: la ejecución que calla no lee el catálogo); el item sale de «Normalizar entrada», que emite `texto`, y corre una vez por mensaje. «Decidir turno» lee `textoDelTurno` de «Agrupar ráfaga». */
export const OPCIONES_DE_LA_RAFAGA = {
  ancla: { nodo: 'Puerta del turno', salida: 0, destino: 'Traer catálogo' },
  fuente: 'Normalizar entrada',
  campos: { texto: 'texto' },
  consumidor: 'Decidir turno',
  puerta: "$('Puerta del turno').first().json.ruta === 'sigue'",
  posicion: [1640, 760],
  topeSeg: 8,   // botón de Andres, 31/12/2026: la espera de este comercio llega a 8 s (dato `esperaRafagaSeg`)
};
/** El control de respaldo de lo que dice el modelo (se enciende con `controlDeRespaldo: "true"` en los datos del comercio; apagado o ausente, el flujo no cambia). */
// `reservados`: las líneas del contexto del turno con datos del CLIENTE, que no viajan a la revisión (los rótulos `b.promptEntrega`, `b.promptNotas` y `b.promptNotaCarrito`; una prueba los compara) y la nota del pase anterior (`b.promptPaseAtendido`), que no es un dato del comercio.
export const OPCIONES_DEL_CONTROL = { reservados: ['DATOS DE ENTREGA ya conocidos', 'NOTAS del cliente', 'NOTA DEL CARRITO DEL SITIO', 'PASE ANTERIOR: lo que el cliente pidió antes'], comprobacionPrevia: true, introsDelPase: true };
export const FLUJO_PRODUCCION = 'casa-bermejo.json';
export const FLUJO_PRUEBA = 'casa-bermejo.prueba.json';
export const FLUJO_PRODUCCION_LOCAL = nombreLocal(FLUJO_PRODUCCION);
export const FLUJO_PRUEBA_LOCAL = nombreLocal(FLUJO_PRUEBA);

/** El config del armador genérico. Vive aquí y no en un `construir.config.json`: el saneo del repo público trata todo JSON bajo `Flujos/` como un export de n8n. Los paquetes del adaptador de señales del miniCRM los suma el armador común. */
const CONFIG_BASE = {
  plantilla: 'flujo.plantilla.json',
  raiz: '../..',
  // La base común de las ventas digitales (cobro, avisos, el motor de la conversación y el carrito: prefijos `cb`, `av`, `vd` y `vc`) y, al final, lo PROPIO de Casa Bermejo (`bm.js`: datos, textos y `CN_TENANT`; `bm-venta.js`: la decisión de la venta).
  // Etapa E3 (16/12/2026): las piezas comunes que reemplazan lo idéntico de `bm*` (NIEGA_IA, ficha `fv`, derivación `cv`, cobro `pnl`, entrega `pe`, pedido `ped` y su complemento de id con sello); van justo antes de `bm.js`.
  // Reclamos de la auditoría (15/12/2026): pedido con QR abierto (`qa`), destino único (`du`), moneda del carrito (`mc`) y las consultas del cliente (`qd`, con sus dependencias `pv` y `rc`).
  // E5/E6, agente F (18/12/2026): la identidad sin palabra clave (`ct`) y la decisión del turno (`dt`: grupo, pago especial, menú puro), detrás de las consultas del cliente y antes de las piezas de E4.
  librerias: ['../../src/modulos/venta-digital/cobro.js', '../../src/modulos/venta-digital/voz-del-guion.js', '../../src/modulos/venta-digital/detalle-del-modelo.js', '../../src/modulos/venta-digital/diferencias.js', '../../src/modulos/pedidos/comprobante-diferencias.js', '../../src/modulos/venta-digital/avisos.js', '../../src/modulos/venta-digital/conversacion.js', '../../src/modulos/venta-digital/carrito.js', '../../src/modulos/venta-digital/catalogo-externo.js', '../../src/modulos/pedidos/confirmar-pedido.js', '../../src/modulos/pedidos/pedido-del-carrito.js', '../../src/modulos/productos/palabra-tolerante.js', '../../src/modulos/catalogo-web/boton-del-catalogo.js', '../../src/core/texto/utilidades-de-texto.js', '../../src/core/texto/celular.js', '../../src/core/texto/textos-de-tienda.js', '../../src/modulos/venta-digital/montos-del-texto.js', '../../src/modulos/venta-digital/redaccion-ampliada.js', '../../src/modulos/venta-digital/ofrecimiento-de-pase.js', '../../src/modulos/pedidos/paso-de-pedido.js', '../../src/core/texto/frase.js', '../../src/modulos/venta-digital/datos-del-comercio.js', '../../src/modulos/pedidos/pedido-con-qr-abierto.js', '../../src/modulos/pedidos/destino-unico.js', '../../src/modulos/catalogo-web/moneda-del-carrito.js', '../../src/modulos/pedidos/envio.js', '../../src/core/conversacion/respuesta-coherente.js', '../../src/modulos/pedidos/consultas-del-cliente.js', '../../src/core/texto/niega-ia-implicita.js', '../../src/modulos/venta-digital/decision-del-turno.js', '../../src/modulos/pedidos/tienda-del-catalogo.js', '../../src/modulos/cobros/alias-ars.js', '../../src/modulos/productos/coincidencias.js', '../../src/modulos/productos/intencion-de-catalogo-externa.js', '../../src/modulos/venta-digital/catalogo-externo-complemento.js', '../../src/modulos/catalogo-web/nota-del-sitio.js', '../../src/core/texto/nombre-y-documento.js', '../../src/modulos/pedidos/entrega-por-pasos.js', '../../src/modulos/venta-digital/detectores-de-venta.js', '../../src/modulos/venta-digital/detectores-de-venta-variantes.js', '../../src/core/texto/niega-ia-implicita-amplia.js', '../../src/modulos/venta-digital/salida-del-qr-abierto.js', '../../src/modulos/venta-digital/entrega-deducida.js', '../../src/modulos/venta-digital/envio-por-destino.js', '../../src/core/texto/nombre-completo.js', '../../src/modulos/venta-digital/entrega-del-turno.js', '../../src/modulos/venta-digital/solo-gracias.js', '../../src/modulos/venta-digital/atajos-de-turno.js', '../../src/modulos/venta-digital/texto-libre-del-modelo.js', '../../src/modulos/venta-digital/comprobante-en-revision.js', '../../src/modulos/venta-digital/contexto-del-modelo.js', '../../src/modulos/venta-digital/catalogo-del-turno.js', '../../src/modulos/venta-digital/atributos-de-ficha.js', '../../src/core/texto/niega-ia-normalizado.js', '../../src/core/sin-agente/ficha-venta.js', '../../src/core/conversacion/derivacion-texto.js', '../../src/modulos/cobros/panel-de-cobro-y-comprobante.js', '../../src/modulos/pedidos/entrega.js', '../../src/modulos/pedidos/pedido-de-venta.js', '../../src/modulos/pedidos/pedido-de-venta-opciones.js', 'src/lib/externo-base.js', 'src/lib/externo-motor.js', 'src/lib/externo-pedido.js', 'src/lib/externo-resolver.js', 'src/lib/externo-modelo.js', '../../src/modulos/venta-digital/pase-a-recepcion.js'],
  comun: ['../../src/modulos/venta-digital/nodos/_comun.js'],
  paquetes: {
    mensajes: ['../../src/core/sin-agente/mensajes.js', '../../src/modulos/venta-digital/salida-limpia.js'],   // E5 · G (18/12/2026): la salida limpia de «Armar mensajes» (`sl`)
    // Con la negativa sin respaldo (pieza común del core, 09/12/2026): lo que el modelo niega o dice no saber pasa con recepción (`vxModeloNoSabe`). «Armar mensajes» resuelve la redacción del modelo.
    // B5 y B6 (15/12/2026): `tmLimpiar` (entidades HTML y «env7os») limpia el texto del modelo ANTES del filtro; necesita `cmDecodificarEntidades` del complemento del filtro, que va antes.
    filtro: ['../../src/core/texto/filtro-redaccion.js', '../../src/core/texto/negativa-sin-respaldo.js', '../../src/core/texto/promesa-diferida.js', '../../src/core/texto/filtro-redaccion-opciones.js', '../../src/modulos/venta-digital/texto-del-modelo.js'],
    // Pedido de baja por texto (pieza común del core): `bjPideBaja` en «Decidir turno» y `bjTextoBaja` en «Armar mensajes».
    baja: ['../../src/core/conversacion/baja.js'],
    // «Asistente virtual con IA» en todo texto que lo nombra (pieza común del core): lo usa `vxSeguro` en «Armar mensajes».
    identidad: ['../../src/core/texto/identidad.js'],
    // El catálogo por código (B2, comunes del módulo Productos y del core de texto): la lista de categorías y productos con «Ver más» (`lc*`, `ic*`) y los párrafos (`ctParrafos`). El botón «Ver catálogo» (`cw*`) va con las librerías (lo usa `vxEnlaceCatalogo` en todo nodo).
    'lista-catalogo': ['../../src/core/texto/parrafos.js', '../../src/core/texto/saludo-repetido.js', '../../src/modulos/productos/lista-de-catalogo.js', '../../src/modulos/productos/intencion-de-catalogo.js', '../../src/modulos/productos/campana-de-area.js'],
    'm-transcripcion': ['../../src/core/medios/preparar-transcripcion.js'],
    'm-imagen': ['../../src/core/medios/anuncio-por-titular.js', '../../src/core/medios/preparar-imagen.js'],
    'm-no-aceptado': ['../../src/core/medios/medio-no-aceptado.js'],
    // Módulo común de Pedidos: lo que el flujo reporta con `qr_enviado` para que el servidor cree el pedido `wa_<referencia>` (solo ids, cantidades y entrega; nunca precios).
    'pedidos-qr': ['../../src/modulos/pedidos/qr-del-pedido.js', '../../src/modulos/pedidos/contacto-del-pedido.js'],
    // La plantilla del aviso fuera de la ventana («código para las dos», común con Walisuma): `apPlantillaAviso`.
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
    // El miniCRM (módulo `crm`, comunes): lo que usa «Armar mensajes» para decidir y armar el prospecto (`crmPlanillaDeVenta`, `crmProspectoDeVenta`) y el código de los nodos de la rama (`crm.js`, el adaptador de señales y los nodos de prospecto y de decidir fila).
    'crm-venta': ['../../src/modulos/crm/prospecto-de-venta.js', '../../src/modulos/crm/planilla-de-venta.js'],
    // La ficha vigente del anuncio (pieza pura del módulo `campanas`, `fa*`): lo usa «Decidir turno» para entregarla al modelo como dato.
    'ficha-anuncio': ['../../src/modulos/campanas/ficha-del-anuncio.js'],
  },
  variantes: [
    { archivo: FLUJO_PRODUCCION, quitar: 'Entrada de prueba', nombre: 'se toma de los datos' },
    { archivo: FLUJO_PRUEBA, quitar: [], nombre: 'se toma de los datos' },
  ],
};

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
/** El mercado INVERTIDO (591 → AR, 54 → BO) del nodo «Traer catálogo del otro mercado»: la misma expresión, envuelta; la guardia del armador la compara literal. */
export const EXPRESION_OTRO_MERCADO = "{{ ((m) => (m === 'BO' ? 'AR' : (m === 'AR' ? 'BO' : m)))(" + EXPRESION_MERCADO.slice(3, -3) + ") }}";

const FORMAS_CONFIG = {
  waGraphVersion: /^v\d{1,2}\.\d{1,2}$/,
  phoneNumberIdEsperado: /^(\d{6,25}|REEMPLAZAR_[A-Z0-9_]+)$/,
  numeroRecepcion: /^(\d{6,20}|REEMPLAZAR_[A-Z0-9_]+)$/,
  contactoAviso: /^(\d{6,20}|REEMPLAZAR_[A-Z0-9_]+)$/,
  prefijosPermitidos: /^\d{1,4}(,\d{1,4})*$/,
  telefonosDePrueba: /^(\d{6,20}(,\d{6,20})*|REEMPLAZAR_[A-Z0-9_]+)$/,
  // Método del texto libre de Haiku para TODO número (orden de Andres, 19/12/2026): `true` lo enciende; `false` o ausente, la compuerta de `telefonosDePrueba` como en main. Se apaga republicando el dato.
  textoLibreParaTodos: /^(true|false)$/,
  // Control de respaldo de lo que dice el modelo (25/12/2026): solo "true" lo enciende; ausente = apagado y el flujo no cambia. Encenderlo lleva el botón de Andres (+7 nodos, 0 mensajes).
  controlDeRespaldo: /^(true|false)$/,
  // «Pasar solo si acepta» (botón de Andres, 28/12/2026): un ofrecimiento con condición no pasa con recepción hasta que el cliente acepta. Ausente o "false", pasa en el mismo turno.
  ofrecimientoSinPase: /^(true|false)$/,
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
  // Los DOS avisos al comercio (orden de Andres, 28/12/2026): consulta (5 variables) y confirmación (7).
  avisoConsultaPlantilla: /^([a-z0-9_]{1,100}|REEMPLAZAR_[A-Z0-9_]+)$/,
  avisoConsultaEstado: /^(APPROVED|PENDING|REJECTED|PAUSED|DISABLED|IN_APPEAL|REEMPLAZAR_[A-Z0-9_]+)$/,
  avisoConfirmacionPlantilla: /^([a-z0-9_]{1,100}|REEMPLAZAR_[A-Z0-9_]+)$/,
  avisoConfirmacionEstado: /^(APPROVED|PENDING|REJECTED|PAUSED|DISABLED|IN_APPEAL|REEMPLAZAR_[A-Z0-9_]+)$/,
  avisoPedidoPlantilla: /^([a-z0-9_]{1,100}|REEMPLAZAR_[A-Z0-9_]+)$/,
  avisoPedidoEstado: /^(APPROVED|PENDING|REJECTED|PAUSED|DISABLED|IN_APPEAL|REEMPLAZAR_[A-Z0-9_]+)$/,
  avisoRespaldoPlantilla: /^([a-z0-9_]{1,100}|REEMPLAZAR_[A-Z0-9_]+)$/,
  avisoRespaldoEstado: /^(APPROVED|PENDING|REJECTED|PAUSED|DISABLED|IN_APPEAL|REEMPLAZAR_[A-Z0-9_]+)$/,
  avisoPlantillaIdioma: /^[a-z]{2,3}(_[A-Z]{2})?$/,
  // La planilla del miniCRM: el id de la hoja de Google (un marcador en el repositorio público; el real llega por la tabla local o el archivo de datos local) y el nombre de su pestaña.
  planillaProspectosId: /^(REEMPLAZAR_[A-Z0-9_]+|[A-Za-z0-9_-]{25,100})$/,
  planillaProspectosHoja: /^[\p{L}\p{N}_ .-]{1,100}$/u,
};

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

export const MANIFIESTO = {
  tenant: TENANT,
  nombreComercio: 'Casa Bermejo',
  carpeta: AQUI,
  archivoDeDatos: ARCHIVO_DE_DATOS,
  flujos: { produccion: FLUJO_PRODUCCION, prueba: FLUJO_PRUEBA },
  topeDeNodos: TOPE_DE_NODOS,
  // Cada nodo lleva solo el código que usa (25/12/2026): el JSON repetía todas las librerías en nueve nodos. 0 mensajes por conversación.
  soloLoQueUsa: true,
  // Y sale sin los comentarios de sus fuentes (29/12/2026): pesaban en el tope por nodo. El código es el mismo. 0 mensajes por conversación.
  sinComentarios: true,
  // Claude Haiku 5.5 (orden de Andres, 18/12/2026). La credencial va por NOMBRE (la misma del chat de NovuChat y de CEAMI); el modelo de Gemini de «Config base» sigue para la lectura de imágenes y audio.
  modelo: { proveedor: 'anthropic', id: 'claude-haiku-5-5', credencial: 'Anthropic NovuChat' },
  controlDeRespaldo: OPCIONES_DEL_CONTROL,
  config: CONFIG_BASE,
  formasConfig: FORMAS_CONFIG,
  credenciales: ['ingesta', 'graph', 'graphPrueba', 'entradaPrueba', 'gemini', 'geminiPrueba', 'catalogo', 'catalogoPrueba'],
  camposObligatorios: ['phoneNumberIdEsperado', 'numeroRecepcion', 'nombreNegocio', 'planillaProspectosId', 'planillaProspectosHoja'],
  // El costo de entrega NO se inventa: viaja vacío hasta que el comercio lo declare.
  clavesExigidas: { costoDeEntrega: 'vacía hasta que el comercio declare el costo' },
  // El reporte saliente de ESTE flujo: igual al común, más el EVENTO. `qr_enviado` y `pedido_sin_cobro` (Argentina, sin QR ni monto) llevan `lineas` y `entrega`; `qr_enviado` lleva `reglaCobro: 2` (QR REAL: abre el cobro de 15 minutos, 3 intentos), `referencia` (el pedido) y `monto` (el del carrito).
  reporteSaliente: "={{ (() => { const m = $('Armar mensajes').item.json; let principal = true; try { principal = !($('Enviar a WhatsApp').item.json || {}).error; } catch (e) { principal = true; } const r = { telefono: m.para, direccion: 'saliente', tipo: m.tipoReporte, texto: m.texto || '', idMeta: ((($json || {}).messages || [])[0] || {}).id || '' }; if (m.pase) r.pase = m.pase; if (m.evento === 'no_contactar') { r.evento = 'no_contactar'; } else if (typeof m.evento === 'string' && m.evento && principal) { r.evento = m.evento; if (m.reglaCobro === 2) r.reglaCobro = 2; if (m.referencia) r.referencia = m.referencia; if (m.monto !== undefined && m.monto !== null) r.monto = m.monto; if ((m.evento === 'qr_enviado' || m.evento === 'pedido_sin_cobro') && Array.isArray(m.lineas) && m.lineas.length) { r.lineas = m.lineas; if (m.entrega) r.entrega = m.entrega; if (typeof m.nota === 'string' && m.nota !== '') r.nota = Array.from(m.nota).slice(0, 500).join(''); if (m.evento === 'qr_enviado' && typeof m.reemplaza === 'string' && /^cat_[A-Za-z0-9_-]{1,56}$/.test(m.reemplaza)) r.reemplaza = m.reemplaza; if (m.evento === 'qr_enviado' && m.aparte === true) r.aparte = true; } } return JSON.stringify(r); })() }}",
  decisionDeAvisos: 'vxResolver',
  // Los DATOS del comercio (E2, 15/12/2026): `admin/scripts/datos/casa-bermejo/config-base.json`, leídos por el lector común (B0) y escritos en «Config base»; el código propio los lee de ahí al correr, con los accesores comunes de `datos-del-comercio.js`.
  datosDelTenant: ['promptVoz', 'promptVozB', 'textos', 'derivacionIntros', 'motivosAviso', 'alertasCatalogo', 'departamentos', 'frases', 'frasesSalida', 'ficha', 'codigosDelPedido', 'redaccion', 'identidad', 'catalogoExterno', 'nombreYDocumento', 'entregaPorPasos', 'marcaParaNegacion', 'palabrasNoNombre', 'cobroPorAliasAr', 'fichaDelAnuncio', 'vozDeConsola'],
  // La ficha vigente del anuncio (opción `fichaDelAnuncio`): dos nodos solo en producción; la credencial del relé va por NOMBRE (el alias lo da la sesión de WhatsApp-Modular).
  fichaDelAnuncio: { credencial: 'AAB1 envío · REEMPLAZAR_ALIAS_RELE_CASA_BERMEJO', posicion: [4220, 380] },
  anfitrionesExtra: [],
  conMarcadorExtra: ['Traer catálogo', 'Traer catálogo del otro mercado'],
  libresEnPruebaExtra: [],
  publicacion: {
    aprobadas: ['avisoPedidoEstado', 'avisoRespaldoEstado'],
    // Andres decidió «catálogo con botón»: sin el enlace del catálogo (https) no es publicable.
    exigirEnlaceDelCatalogo: true,
    declarado: { clave: 'costoDeEntrega', pendiente: 'el comercio todavía no dijo cuánto cuesta cada modo de entrega' },
    leyendaDeclarado: 'el costo de entrega',
    planillaId: 'planillaProspectosId',
  },
  // La rama del miniCRM (módulo `crm`): 8 nodos debajo de «Armar mensajes» y encima de «Resumen del turno»; la variante de prueba no escribe en ninguna planilla.
  crm: { rama: { credencial: '@@cred:crm', desde: 'Armar mensajes', paquete: 'crm-decidir-senales', x: 6200, y: 600 }, vaciarEnPrueba: ['planillaProspectosId'] },
  rafaga: OPCIONES_DE_LA_RAFAGA,
  errorWorkflow: true, // la alerta de «envío incierto», solo en producción (se resuelve por nombre al publicar)
  enmascarado: null,
  // OPCIONES del armador común (E1): el catálogo de la plataforma de la tienda, los destinos del alias, el verificador interno, el carrito con su credencial única, el buscador tolerante y los datos locales.
  catalogoExterno: { anfitriones: ANFITRIONES_TIENDA, expresionMercado: EXPRESION_MERCADO, expresionOtroMercado: EXPRESION_OTRO_MERCADO },
  destinosDelAlias: true,
  verificadorInterno: URL_VERIFICADOR_INTERNO,
  carritoEstricto: true,
  // El buscador TOLERANTE común (`palabra-tolerante.js`: erratas, plural, fonética) es OBLIGATORIO en todo nodo que use `bm-venta.js`: un respaldo silencioso dejaría al flujo sin tolerancia sin que nadie lo vea.
  exigirEnCodigo: [{ cuando: 'function czCrear', exige: ['function ptNombra(', 'function ptCasiIgual('], texto: 'usa la pieza común coincidencias.js (czCrear) pero no trae la pieza común palabra-tolerante.js (ptNombra, ptCasiIgual): es obligatoria' }],
  local: { clavesLocales: ['nombreFlujo', 'nombreFlujoPrueba', 'credenciales', 'receptor', 'catalogoUrl', 'pruebaRuta', 'configBase'], formas: FORMAS_LOCALES },
};
const armador = crearArmadorDeVenta(MANIFIESTO);

export { CREDENCIAL_CRM, EMPALMES_DEL_PR3, NODOS_CONTRATO_MEDIOS, NODOS_DE_CRM, NODOS_DEL_PR3, NODOS_DEL_RECEPTOR, ORIGEN_DEL_RECEPTOR, SUFIJO_LOCAL, URL_AVISAR_EXPR, URL_COTEJAR_EXPR };
export const { CONFIG, cargarDatos, cargarDatosLocal, marcadoresDeLoArmado, reemplazarTextos, leerReceptorDeOrigen, hallazgosDelReceptor, anfitrionPermitido, guardias, guardiaDePublicacion, armar: armarCasaBermejo, construir, construirLocal } = armador;

if (esProgramaPrincipal(import.meta.url)) armador.lineaDeComandos();
