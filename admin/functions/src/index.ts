// PRIMERO, antes que cualquier otro módulo propio: fija las opciones globales.
import './core/opcionesGlobales.js';
import { initializeApp } from 'firebase-admin/app';

initializeApp();

// Las opciones globales (región, instancias, cuenta sa-functions) se fijan en
// opcionesGlobales.ts, que es el PRIMER import de este archivo: ver ahí por qué.
// Este archivo es solo el punto de entrada: cada `export` es una Function
// desplegada, y su lista es el inventario de despliegue.

export { altaTenant, reactivarTenant, asignarNumero, liberarNumero, actualizarEstadoCuenta, fijarCortePrepago, otorgarAccesoSoporte, revocarAccesoSoporte } from './plataforma/tenants.js';
export { terminosProductoDeTenant } from './plataforma/aprobarTerminoProducto.js';
export { reiniciarTelefono } from './plataforma/reinicioTelefono/reiniciarTelefono.js';
export { invitarUsuario } from './central/usuarios.js';
export { moverReclamo } from './central/reclamos/moverReclamo.js';
export { registrarCambioConfig } from './central/registrarCambioConfig.js';
export { configuracionParaFlujo } from './central/negocio/configuracionParaFlujo.js';

export { ingesta, configuracionFlujo } from './ingesta.js';
// F3b-1b: el endpoint lo arma `ganchos.ts` con los ganchos de Cobros y de Agenda sobre el contrato de Core.
export { registrarCierre, aprobarTerminoProducto, quitarUsuario, bajaTenant, suspenderTenant } from './ganchos.js';
// EDICIÓN DEL miniCRM POR GMAIL (03/11/2026): tres callables nuevos; ver `modulos/crm/editoresCrm.ts`. `quitarUsuario` sale de
// `ganchos.ts` porque revoca además la edición de la hoja.
export { registrarEditorCrm, quitarEditorCrm, consultarMiEdicionCrm, revocarEditoresAlApagarCrm } from './modulos/crm/editoresCrm.js';
export { reconciliarEditoresCrm } from './ganchos.js';
export { emitirEventoCrm } from './modulos/crm-externo/disparador.js';
// «ABRIR CRM» (28/12/2026): callable, sin secreto nuevo (usa `CRM_SALIDA_CLAVES`). Apagada por comercio. Si tras desplegar
// Google responde 403, `scripts/nube-visor.sh --servicio abrircrmexterno`.
export { abrirCrmExterno } from './modulos/crm-externo/abrirCrm.js';
export { registrarQrDeCobro, imagenDeCobro } from './modulos/cobros/cobro.js';
// COMPROBANTE DE PAGO DE VENTA, REGLA 2 (C1b, `cobros.md` §4duodecies.6): el
// cotejo por plazo e intentos, la imagen guardada en Storage y la purga diaria.
// Desplegar esto no cambia ningún flujo vivo: la regla 2 la elige el flujo.
export { cotejarComprobanteVenta } from './modulos/cobros/cotejoVenta.js';
export { pedirAliasArs, cotejarAliasArs } from './modulos/cobros/cobroAliasArs.js';
export { guardarComprobante, purgarComprobantes } from './modulos/cobros/comprobantes.js';
export { verComprobante } from './modulos/cobros/verComprobante.js';
// SEÑA POR QR EN LAS RESERVAS (bloque 2). El cotejo del comprobante lo hace el
// servidor —el flujo manda lo que leyó el modelo y recibe `cuadra`,
// `no_cuadra` o `ilegible`— y la retención vencida se anota sin mandarle nada
// al paciente. El porqué de cada decisión está en `sena.ts`.
export { cotejarComprobante, senaVencida } from './modulos/agenda/sena.js';
// Las coordenadas del pin salen del enlace de Maps que pega el comercio: nadie
// carga latitud y longitud a mano (19/09/2026).
export { ubicacionDeEnlace } from './central/negocio/mapa.js';
// Recordatorio de solicitud pendiente (bloque 4, `Analisis/31` §4): el
// barrido de la hora pregunta a quién le toca y marca ANTES de enviar.
export { seguimientosPendientes, seguimientoEnviado } from './modulos/agenda/seguimientos.js';
// Rescate de 22 h (Pedidos): decide y marca; el envío es de un flujo de n8n por comercio.
export { reclamarRescates } from './modulos/pedidos/rescates.js';
// Confirmar un pedido de catálogo externo (NovuTienda): llamada firmada desde el servidor (B5b).
export { confirmarPedidoExterno } from './modulos/pedidos/confirmarExterno.js';
// Anular un pedido de catálogo externo ya confirmado (NovuTienda devuelve el stock; solo el administrador).
export { anularPedidoExterno } from './modulos/pedidos/anularExterno.js';
// Avisos al cliente por WhatsApp (agotado y anulación), con el botón del operador; encolan un texto del autor `sistema` (Core).
export { avisarAgotadoAlCliente, avisarAnulacionAlCliente } from './modulos/pedidos/avisosAlCliente.js';
// Foto exacta (Andres, 07/12/2026): compara la foto del cliente con las de referencia del comercio.
export { compararFotoDeReferencia } from './modulos/pedidos/fotoDeReferencia.js';
// CATÁLOGO WEB PROPIO. Tres endpoints públicos y una función de configuración;
// el porqué de cada uno está en `catalogoWeb.ts`. Se exportan desde acá, como
// todo lo demás, para que exista un solo inventario de lo que se despliega.
export {
  enlaceCatalogo, catalogoPublico, checkoutCatalogo, fijarWebhookCarrito,
  vistaPreviaCatalogo, fotoDeCatalogo,
} from './modulos/catalogo-web/catalogoWeb.js';
export { registrarCambioOperado } from './central/cambiosOperados.js';
export { asignarEjes, ejesDeCuenta } from './central/ejesDeCuenta.js';
// COBRANZA DEL PREPAGO: el barrido de la hora del número de NovuChat pregunta a
// qué comercios les toca un recordatorio y marca ANTES de enviar (molde de
// `seguimientos.ts`). El porqué en `cobranza.ts`.
export { recordatoriosPrepago, recordatorioPrepagoEnviado } from './central/pagar/cobranza.js';
// PAGOS DEL PREPAGO (bloque A-1, `DISENO.md` §4undecies.1): la carga manual del
// propietario con evidencia y auditoría, la anulación del pendiente, la
// consulta al abrir la pantalla y los teléfonos que pueden pagar. Lo que suma
// meses vive en `pagos.ts` y es una sola puerta; el porqué está ahí.
// Pagos del prepago (A-1) con el cobrador (A-2) enchufado: ver pagosConCobrador.ts.
export { registrarPagoManual, anularPagoPendiente, consultarPagoPendiente } from './central/pagar/pagosConCobrador.js';
export { fijarTelefonosPago } from './central/pagar/pagos.js';
export { notificarReclamo } from './central/reclamos/reclamos.js';
// COMPROBACIÓN DE LAS FOTOS DEL CATÁLOGO. Un disparador que se ocupa de las
// altas de a una y de las importaciones de doscientas por igual, y una función
// para reintentar cuando la primera vez falló por algo pasajero. El porqué de
// que avise en vez de bloquear está en `imagenCatalogo.ts`.
export { comprobarImagenDelCatalogo, recomprobarImagen } from './modulos/productos/imagenCatalogo.js';
export { registrarTerminoDeProducto } from './modulos/productos/terminoProducto.js';
// MINI INVENTARIO. El descuento por venta lo hace el checkout; acá van los dos
// movimientos que pide la consola. El comercio NO escribe `stock` a mano: si
// pudiera, el saldo y su historial discreparían y el reporte dejaría de servir.
export { ajustarStock, dejarDeControlarStock } from './modulos/inventario/inventario.js';
// FLUJO DE CAPTACIÓN. Comprueba, a pedido de la consola, que el archivo de
// planes que el asistente manda por WhatsApp se pueda mandar: responde, es del
// tipo declarado y cabe en los límites de Meta. El porqué en `captacion.ts`.
export { comprobarArchivoPlanes } from './modulos/captacion/captacion.js';
// COMPORTAMIENTO GENERAL DEL ASISTENTE, VERIFICADO ANTES DE APLICARSE (reglas de
// Andres del 17/09/2026). Lo propuesto (`instruccionesExtra`) pasa por dos capas
// del servidor y recién entonces se copia a `instruccionesVigentes`, que es lo
// único que lee el flujo. El contrato y el porqué en `comportamiento.ts`.
export { verificarComportamiento } from './central/asistente/verificarComportamiento.js';
// CAMPAÑAS DE META (Andres, 24/09/2026). El comercio las carga en la consola
// (`config/campanas.lista`); este disparador las verifica —fechas, duplicados,
// palabras de emergencia, inyección y, con el modelo, que sean de ESTE negocio—
// y copia las aprobadas a `vigentes`, lo único que viaja al flujo.
export { verificarCampanas } from './modulos/campanas/verificarCampanas.js';
// PREPAGO: EL CLIENTE DEL COBRADOR (bloque A-2, 20/09/2026). NovuChat le cobra
// al comercio por QR a través del proyecto de cobros; el aviso del cobrador
// solo dispara la consulta autenticada, que es la única que confirma. Dos
// secretos nuevos (`COBRADOR_TOKEN`, `COBRADOR_AVISO_SECRETO`) y el Scheduler
// del barrido esperan la compuerta del demo (.github/DESPLIEGUE-FIREBASE.md).
// El sondeo de cada 5 minutos acredita rápido mientras C no mande aviso.
export { crearCobroPrepago, avisoCobrador, sondeoCobros, barridoCobros, imagenDePago } from './central/pagar/cobroPrepago.js';
export { tipoCambioBcb } from './central/servicios/tipoCambioBcb.js';
export { importarCatalogo } from './modulos/productos/limiteCatalogo.js'; // límite de productos por plan: ver limiteCatalogo.ts
// BÚSQUEDA EN CONVERSACIONES (H1-6). Callable del Core: busca una palabra en los
// mensajes de UN comercio con los campos derivados que escribe la ingesta. Va
// DESPUÉS de las opciones globales (región y cuenta sa-functions, primer import
// de este archivo). Desde el 24/10/2026 la pantalla nueva es la de todos; el
// orden de puesta en producción (índices, etiqueta, invocador, bandera) está en el PR.
export { buscarConversaciones } from './core/conversacion/buscarConversaciones.js';
// INTERVENCIÓN DE UNA PERSONA (H2-1). Tomar y devolver una conversación: el turno que pausa al
// asistente. Core, autorización admin u oper del comercio (el soporte no), y solo con la bandera
// `consolaConversaciones: 'nueva'`, sin ser Bellido y (tomar/escribir) con `personaPuedeEscribir === true` (comprobado en el servidor). Agregan
// Functions: la etiqueta que las lleve exige rama de reversión hacia adelante lista.
export { tomarConversacion } from './core/conversacion/tomarConversacion.js';
export { devolverConversacion } from './core/conversacion/devolverConversacion.js';
// BLOQUEAR CONTACTO (31/10/2026, Andres, opción A): el asistente deja de responderle a un contacto, reversible. Core, solo el
// administrador del comercio con la pantalla nueva y sin ser Bellido; no exige la salida de persona. Agregan DOS Functions:
// la etiqueta que las lleve exige rama de reversión hacia adelante lista y el invocador público tras el despliegue.
export { bloquearContacto, desbloquearContacto } from './core/conversacion/bloquearContacto.js';
// ESCRIBIR COMO PERSONA (H2-3, solo TEXTO). `enviarComoPersona` valida, deja el mensaje `pendiente`
// y toca el timbre del flujo «Salida de persona»; el flujo llama a `reclamarSalidaPersona` y
// `confirmarSalidaPersona` con la credencial de la ingesta de su número. Core no importa Central: los
// topes (`limitesDePersona`), la tarifa y la titularidad entran inyectados desde `central/cuenta/enviarComoPersona.ts`. Agrega TRES
// Functions: antes de etiquetar hacen falta el índice COLLECTION_GROUP de `mensajes`, el secreto
// `SALIDA_PERSONA_RUTAS` con `secretAccessor` para sa-functions y la rama de reversión hacia adelante;
// el invocador público de las tres va tras el despliegue de la etiqueta (`scripts/nube-visor.sh` exige
// que las Functions ya existan) (detalle en el PR).
export { enviarComoPersona, enviarAdjuntoComoPersona } from './central/cuenta/enviarComoPersona.js';
// RETOMAR (R0 de «Retomar», 25/11/2026): la persona reabre una conversación con la ventana de 24 h cerrada mandando la
// plantilla de utilidad aprobada (0,0113 USD por envío; topes de `limitesDeRetomar` del plan). Agrega UNA Function, callable,
// que nace APAGADA: sin `personaPuedeRetomar` en ningún comercio responde «no habilitado» sin escribir ni tocar el timbre.
// Encenderla por comercio es un botón de Andres, después del ensayo en staging y de registrar la plantilla aprobada; el
// invocador público va con ese encendido, tras el despliegue de la etiqueta (`scripts/nube-visor.sh` ya lista
// `retomarconversacion`). Sin invocador, Cloud Run responde 403.
export { retomarConversacion } from './central/cuenta/enviarComoPersona.js';
export { reclamarSalidaPersona } from './core/conversacion/reclamarSalidaPersona.js';
// ADJUNTOS DE PERSONA (B2 de «Envío de medios por consola», 11/11/2026). `enviarAdjuntoComoPersona` (callable, 1 GiB, App Check
// en producción) guarda UN archivo en `tenants/{t}/mediosEnviados/**` y deja el mensaje `pendiente`; `leerAdjuntoPersona` (HTTP)
// entrega sus bytes al flujo «Salida de persona» con la credencial del número. Agregan DOS Functions que nacen sin invocador
// (`scripts/nube-visor.sh --servicio enviaradjuntocomopersona` y `leeradjuntopersona`, tras el despliegue de la etiqueta);
// con las banderas `personaPuedeEnviarMedios` apagadas no hay efecto. Además: colección cerrada `mediosEnviados` y su TTL.
export { leerAdjuntoPersona } from './core/medios/leerAdjuntoPersona.js';
export { confirmarSalidaPersona } from './core/conversacion/confirmarSalidaPersona.js';
// MEDIOS ENTRANTES GUARDADOS (H3, PR-1; Andres 20 a 23/10/2026). `guardarMedio` (HTTP, solo token, exige un
// mensaje entrante reciente) y `purgarMedios` (03:45 La Paz, 90 días y baja). Con la bandera `guardarMedios`
// APAGADA por defecto no guarda nada. Agregan DOS Functions: la HTTP nueva no nace invocable (paso de
// invocador tras el despliegue en staging) y la purga necesita `storage.objectUser` de sa-functions, que ya
// tiene por `purgarComprobantes`.
export { guardarMedio } from './core/medios/guardarMedio.js';
export { purgarMedios } from './core/medios/purgarMedios.js';
// Alerta operativa «envío incierto» del errorWorkflow de n8n (Plataforma): HTTP con firma HMAC propia + resumen diario 08:00 La Paz.
// Una Function HTTP nueva no nace invocable: tras el primer despliegue necesita `run.invoker` a mano (lo hace Claude con el «sí» de Andres).
export { alertaOperativa, resumenAlertasOperativas } from './plataforma/alertaOperativa.js';
// EL VISOR DE MEDIOS (M3a, 30/10/2026). `verMedio` (callable, 1 GiB, concurrencia 4 fuera de staging, App
// Check en producción) devuelve los bytes de un medio guardado a admin, operador y soporte con ventana, con
// auditoría fail-closed y tope por usuario en `topesDeMedios`. Una callable nueva no nace invocable: tras el
// despliegue, `scripts/nube-visor.sh --servicio vermedio`.
export { verMedio } from './core/medios/verMedio.js';
