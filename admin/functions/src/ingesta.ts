import { REGION } from './core/region.js';
// Etapa 3 G-3: este archivo ya no importa de `./modulos/`; todo lo de los módulos le llega por los
// puertos de `ganchos.ts` (el único archivo coordinador que los conoce).
import {
  alTurnoCampanas, crmParaElFlujo, alTurnoCaptacion, alTurnoCobroDeVenta, alTurnoSena, alTurnoInventario,
  despuesDelTurnoPedidos, solicitudDelTurno, montoUtilizable, enlaceDeLaCartaDelTurno, catalogoParaElModelo,
  sigueVigente, vigentesParaElPrompt, anotarEventosCrmDelTurno, camposSinPedido, separarNoContactar, type ContextoDeCobro,
} from './ganchos.js';
// F3b-1a y F3b-1b (05/10/2026): la solicitud, el tiempo y los predicados de cobro se
// mudaron a `modulos/agenda/`, `core/turno/tiempo.ts` y `modulos/cobros/alCierre.ts`
// sin cambiar lógica. Etapa 3 G-1: este archivo ya no los reexporta; quien los
// necesita los importa de su módulo de origen.
import { respuestaLibreParaElFlujo } from './core/conversacion/respuestaLibre.js';
import { modulosDelTurno, type ContextoDelTurno } from './core/turno/ganchosDelTurno.js';
import { clicDelTurno, guardarClicDeAnuncio, type ClicDeAnuncio } from './ganchos.js';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { onRequest } from 'firebase-functions/v2/https';
import { logger } from 'firebase-functions';
import { defineInt } from 'firebase-functions/params';
import { SECRETOS_POR_ALIAS, rutaAutenticada } from './core/seguridad/firma.js';
import { vozFija, tratamientoClave, tratamientoEfectivo, quienAtiende } from './core/prompt/prompt.js';
import { registrar } from './core/turno/bitacora.js';
import { numeroPublicoDesdeMeta } from './core/conversacion/numeroPublico.js';
import { atenderSesion } from './core/turno/sesionFirestore.js';
import { validarSesion } from './core/turno/sesion.js';
import { validarRafaga, leerRafaga, tomarCupoDeRafaga } from './core/conversacion/rafaga.js';
// H1-6: los campos derivados de Conversaciones (búsqueda y no leídos). Son más
// campos en los MISMOS create/set de la transacción: cero lecturas ni escrituras
// nuevas y cero mensajes. Los escribe el Core para todos los comercios, inertes.
import { inactividadMsDeFicha, turnoEfectivo } from './core/conversacion/turno.js';
import { decidirPausa, persistirVencimientoDeIngesta, conPausa, estaBloqueada, camposDeRenovacion, proteccionLevantadaEn, proteccionMarcadaEn } from './core/conversacion/pausa.js';
import { BLOQUEO_DE_CARRERA_MS } from './core/conversacion/salidaPersona.js';
import { camposDeConversacionPorMensaje, camposDeMensajeIndexado } from './core/conversacion/derivados.js';
import {
  HORAS_VENTANA_ATENCION, RESPUESTAS_POR_CONVERSACION, avisoDeTransicion,
  estadoDeAtencion, umbralesDeAtencion, ventanaVencida, conversacionDelMensaje, isoSinFracciones,
} from './core/conteo/atencion.js';
// Los valores comerciales viven en `atencion.ts` (puro, compartido con la
// consola). Se reexportan para que quien ya los importaba de acá no cambie.
export { HORAS_VENTANA_ATENCION, RESPUESTAS_POR_CONVERSACION };
// El aviso de consumo al 80 % se decide en `planes.ts`, también puro.
import { avisoConsumoPendiente, avisoDeConsumo, periodoDe } from './central/cuenta/planes.js';
// EL PREPAGO se decide en `prepago.ts`, puro: cobertura del mes, gracia,
// saldo de conversaciones y si el corte SE APLICA o solo se observa. Acá se
// aplica lo que decidió, dentro de la transacción que ya existía.
import {
  camposDerivados, consumidasDe, consumoDeConversacion, corteAplicable, corteDe, estadoDeServicio,
  mensajeCortesia, modalidadDe, periodosIncoherentes, rechazoPorPrepago, type CuentaCruda,
  type EstadoServicio, type MotivoCorte,
} from './central/cuenta/prepago.js';
import {
  CAMPOS_LIBRES_AL_PROMPT, datosQueNoTenemos, horarioAtencion, instruccionesDeVoz,
  resolverFuncionarios, documentoDeVertical,
  resumirCatalogo, UMBRAL_CATALOGO_AL_PROMPT, enlaceDeMapaValido, ubicacionDe,
} from './core/prompt/prompt.js';
export { sigueVigente };
// Términos de producto registrados (Andres, 24/10/2026): se leen una vez por turno, y solo si lo que
// va al prompt contiene «prompt»; el sistema los cita entre « » y revalida lo ya aprobado.
import { citarTerminos } from './central/asistente/terminos.js';
import { datosDelAsistenteParaElFlujo } from './central/asistente/datosAsistente.js';
import { datosDeConsolaParaElFlujo } from './central/asistente/datosDeConsola.js';
import {
  aplicarRespuestaDeCampana, campanaIdValido, contextoIdValido, hechosDeCampana, normalizarRespuestaDeCampana, respuestaPorValida,
} from './core/conversacion/bajas.js';
import {
  aplicarTransferencia, limpiezaDePase, marcaDePase, marcaVigente, motivoDelPase, motivoDeTransferencia, paseSinLinea, tocaMarcar,
} from './core/turno/transferencia.js';
import { aplicarEventoDeFactura, codigoDePedidoValido, ultimoPedidoParaElFlujo } from './core/turno/facturaPedido.js';

/**
 * =========================================================================
 * PUENTE n8n -> FIRESTORE
 * =========================================================================
 *
 * EL PROBLEMA
 * -----------
 * n8n corre en una VM propia en OCI, fuera de Google Cloud. Necesita escribir
 * las conversaciones de cada negocio en Firestore. La salida "fácil" sería
 * darle una clave JSON de cuenta de servicio: PROHIBIDO. Esa clave es de larga
 * duración, no caduca sola, tiene alcance de PROYECTO ENTERO —o sea, todos los
 * tenants— y si la VM se compromete se lleva puestos a todos los clientes de
 * una. Es exactamente la credencial compartida que el diseño debe evitar.
 *
 * LA SALIDA, EN DOS TRAMOS
 * ------------------------
 * 1) n8n firma cada petición con HMAC-SHA256 usando un secreto POR NÚMERO DE
 *    WHATSAPP que vive en Secret Manager y en las credenciales de n8n.
 *    El secreto NO viaja en la petición: viaja una firma. Un `Authorization:
 *    Bearer <clave>` quedaría en los logs del proxy inverso; una firma, no.
 *    La verificación NO vive acá: vive en `firma.ts`, y este archivo la usa a
 *    través de `rutaAutenticada()`. Ver ahí por qué el secreto se nombra por un
 *    ALIAS (`demoA`) y no por el identificador del número.
 *
 * 2) El tenant se DERIVA de la clave que valida la firma, nunca del cuerpo de la
 *    petición. Este es el control anti-"diputado confundido": aunque n8n mande
 *    `{"tenantId": "otro-negocio"}`, ese campo se ignora: el comercio sale del
 *    índice /rutasWhatsApp, resuelto desde el número que valida la firma.
 *    Sin esto, cualquier tenant con una clave válida escribiría en cualquier
 *    otro, y el aislamiento se cae por el lado del backend.
 *
 * 3) La escritura no la hace el SDK Admin a lo bruto: la función emite un token
 *    de Firebase Auth EFÍMERO (1 h) para el principal `svc_<tenantId>`, con el
 *    claim `{ nc: { t: { "<tenantId>": "ingesta" } } }`. Así la escritura pasa
 *    igual por `firestore.rules` y queda acotada por la misma regla que protege
 *    al navegador. Es defensa en profundidad: un error de programación en esta
 *    función no puede cruzar tenants, porque el token no alcanza.
 *
 * Por qué HMAC y no OIDC: la federación de identidades (Workload Identity
 * Federation) necesita que el emisor tenga una identidad OIDC propia. GitHub
 * Actions la tiene, y por eso el despliegue SÍ usa OIDC. Una VM de OCI corriendo
 * n8n no la tiene sin montar un emisor adicional. Ver admin/DISENO.md,
 * §Alternativas descartadas para la ingesta.
 */

// LA AUTENTICACIÓN VIVE EN `firma.ts`, NO ACÁ.
//
// Este archivo tenía su propia copia de todo: el mapa de secretos, la ventana de
// tolerancia, el tope de cuerpo, la comparación en tiempo constante y la
// verificación de la firma. Esa copia quedó INSERVIBLE: el mapa se indexaba por
// `phone_number_id`, `defineSecret` exige un nombre fijo escrito en el código, y
// un identificador de número no puede escribirse en un repositorio público. El
// mapa nunca se pudo llenar, así que ningún número autenticaba y la ingesta no
// recibía nada. `firma.ts` lo resolvió con un ALIAS guardado en
// /rutasWhatsApp/{numero}; acá se usa esa implementación y se borra la propia.
//
// Un comercio con dos números (por ejemplo agendamiento y venta) sigue teniendo
// dos secretos: comprometer uno no alcanza al otro ni a ningún otro comercio.

interface Entrante {
  telefono: string;
  direccion: 'entrante' | 'saliente';
  tipo: string;
  texto: string;
  idMeta?: string;
  nombreContacto?: string;
  /** `anuncio` o `directo` (`ORIGENES`). Solo se guarda al ABRIR la ventana. */
  origen?: string;
  /**
   * SIN CONTEO: solo un saliente de imagen (fotos de catálogo que el asistente manda por media id).
   * Se guarda en el hilo, pero no mueve ningún contador ni la conversación. Ver `normalizar`.
   */
  sinConteo?: true;
  /**
   * LA CAMPAÑA QUE TRAJO LA VENTANA (contrato Ad ID, 17/11/2026). `adId` es el
   * `referral.source_id` de Meta; `campanaId` y `campanaPor` los decide el flujo
   * contra las campañas vigentes. Solo se guardan al ABRIR la ventana, como `origen`.
   */
  adId?: string;
  campanaId?: string;
  campanaPor?: 'adId' | 'texto';
  /**
   * HECHO DEL FLUJO que acompaña al mensaje, además del mensaje en sí. Hoy el
   * único es `qr_enviado` —el flujo de reservas mandó el QR de la seña—, y
   * con él viajan `referencia` (el evento del calendario que quedó retenido)
   * y `calendario` (en cuál). Se reporta en la MISMA petición que el mensaje
   * saliente del QR para que el estado de la seña y el conteo del mensaje se
   * escriban en la misma transacción: si uno entra, el otro también.
   *
   * BLOQUE 4 (seguimientos, `Analisis/31` §4) agrega dos hechos más:
   *  - `horarios_ofrecidos` (saliente): en este turno corrió
   *    `consultar_disponibilidad` y NO corrió `agendar_cita`. Es el paciente
   *    que recibió horarios y todavía no eligió: abre (o mantiene) la
   *    solicitud en etapa `horarios`, que es lo que el flujo de seguimientos
   *    busca. Por hecho, no por lo que el modelo escribió.
   *  - `no_contactar` (entrante o saliente): el paciente pidió que no le
   *    escriban (regex fija en el flujo sobre su texto, en el reporte del
   *    entrante) o el turno terminó pasando a una persona (`transferir`, en
   *    el reporte del saliente). Marca `noContactar: true` en la conversación
   *    y desde ahí ningún seguimiento automático le llega. Es UN solo hecho
   *    con dos orígenes; la dirección del mensaje que lo trae no importa (salvo
   *    para el CRM externo, que solo ve el pedido: `separarNoContactar`).
   */
  evento?: 'qr_enviado' | 'horarios_ofrecidos' | 'no_contactar' | 'cita_cancelada' | 'adelanto_aplicado' | 'reprogramada'
    | 'cobro_cancelado' | 'anulacion_avisada' | 'pedido_sin_cobro'
    // LA FACTURA QUE LLEGA TARDE (PR-F, Walisuma): el cliente dio sus datos de factura (`factura_dada`) o
    // no la quiere (`factura_sin`). Viaja con `codigoPedido` y SIN los datos: la razón social y el NIT van
    // solo en el aviso a la encargada. Marca `ultimoPedido.factura` de ESTA conversación (`facturaPedido.ts`).
    | 'factura_dada' | 'factura_sin'
    // EL PASE A RECEPCIÓN (Casa Bermejo, ajuste 11 de Silvana, 17/12/2026): el asistente pasó al cliente con una persona.
    // No es un mensaje. Marca `necesitaHumano` en ESTA conversación y deja UNA línea `transferencia_humano` en la Bitácora
    // (`core/turno/transferencia.ts`). Viaja con `motivo` (clave corta) y SIN texto: el `texto` se descarta en `normalizar`.
    | 'transferido'
    // LA RESPUESTA A LA CAMPAÑA SALIENTE (PR-A, 26/11/2026): el entrante es el toque de «Sí, contáctenme» / «No, gracias».
    // Viaja con `campanaEnvioId` y `respuestaCampana`; el «no» crea la baja, el «sí» y el «no» anotan `campanaRespuesta`,
    // en la MISMA transacción que el mensaje (`core/conversacion/bajas.ts`).
    | 'campana_respuesta';
  /** Solo con `campana_respuesta`: la campaña (`^[a-z0-9-]{3,40}$`) y la respuesta (`si` | `no`). */
  campanaEnvioId?: string;
  respuestaCampana?: 'si' | 'no';
  /** Solo con `campana_respuesta` (PR-B): cómo llegó (`payload` del botón, su `etiqueta` o `texto` escrito; sin él, `texto`) y el `context.id` de Meta. */
  respuestaPor?: 'payload' | 'etiqueta' | 'texto';
  contextoId?: string;
  /** Solo con `factura_dada` / `factura_sin`: el código del pedido (`<PREFIJO>-AAMMDD-NNN`). */
  codigoPedido?: string;
  /** Solo con `transferido`: la clave corta del motivo del pase (`motivoDeTransferencia`). */
  motivo?: string;
  /**
   * Solo en un SALIENTE: el motivo de `pase: { motivo }` (este mensaje pasa el chat a recepción). Marca
   * `necesitaHumano` en la misma transacción que lo cuenta (`core/turno/transferencia.ts`).
   */
  pase?: string;
  /**
   * LA REGLA DEL COBRO QUE ELIGE EL FLUJO (D1, `cobros.md` §4duodecies.6). Solo
   * `2` con `qr_enviado`: plazo de 15 min, prórroga única y 3 intentos. Cualquier
   * otro valor, o un `reglaCobro` que acompañe a otro evento, se toma como
   * regla 1 (la de 24 h de siempre) y NO se responde 400: un flujo viejo o con
   * un campo raro sigue funcionando como hoy. `cobro_cancelado` y
   * `anulacion_avisada` son hechos del flujo de regla 2 (el cliente canceló; se
   * le avisó que el pedido se anuló).
   */
  reglaCobro?: 2;
  /**
   * SEÑAL DE CRISIS (05/11/2026), con `no_contactar` o en cualquier saliente: el flujo detectó una posible crisis
   * emocional de la persona. La ingesta escribe `riesgoEn` en la conversación (solo el servidor la
   * escribe; la consola no la apaga) y `reclamarRescates` nunca le escribe a ese contacto. Cualquier otro
   * valor, o un `riesgo` en un entrante con otro evento, se ignora sin error.
   */
  riesgo?: true;
  /** El flujo lleva la protección de la conversación: la respuesta a este entrante puede traer `proteccionMarcadaEn` y `proteccionLevantadaEn`. Sin esto, es la de siempre. */
  proteccion?: true;
  referencia?: string;
  calendario?: string;
  /**
   * EL TOTAL QUE SE COTIZÓ AL MANDAR EL QR, solo con `qr_enviado` y solo en
   * venta (`cobroVenta.ts`). En una reserva el importe es fijo y vive en la
   * configuración; en una venta cambia con cada pedido, así que se fija acá,
   * en el mismo mensaje que reporta el QR, y se guarda en `solicitud.monto`.
   *
   * Es lo que hace que el cotejo sea «por hecho, no por dicho»: el número
   * contra el que se compara el comprobante quedó escrito cuando salió el QR,
   * y nada de lo que el modelo escriba después lo mueve.
   */
  monto?: number;
  /**
   * EL PEDIDO TOMADO POR WHATSAPP (PR-4), solo con `qr_enviado`: las líneas
   * `{id, cantidad, detalle}`, la entrega y, si aplica, la facturación. Dato no
   * confiable: el precio y el total salen del catálogo (`pedidoDelQr.ts`), no de
   * acá. Sin `lineas` todo sigue como antes y no se crea ningún pedido.
   */
  lineas?: unknown[];
  entrega?: unknown;
  facturacion?: unknown;
  /** La nota del cliente a nivel de pedido: solo texto, y solo con `qr_enviado`/`pedido_sin_cobro` y líneas. Pedidos la sanea. */
  nota?: string;
  /** Solo con `qr_enviado` y líneas: el pedido `cat_…` del checkout web que este QR reemplaza (Pedidos lo revalida). */
  reemplaza?: string;
  /** Solo con `qr_enviado`: `true` = pedido nuevo APARTE; el `wa_` del QR anterior no se marca `reemplazado` (queda como está). */
  aparte?: true;
  /**
   * EL ADELANTO A FAVOR (Andres, 21/09/2026). `cita_cancelada` trae en
   * `referencia` la cita que se canceló y en `inicio` cuándo era (ISO): con eso
   * el servidor decide si hubo anticipación suficiente. `adelanto_aplicado`
   * trae en `referencia` la cita nueva a la que se aplicó. `reprogramada` es
   * las dos cosas en el MISMO turno —«cambiá mi cita al martes»: cancela y
   * agenda a la vez—: `referencia` e `inicio` de la cancelada, `nueva` la nueva.
   */
  inicio?: string;
  nueva?: string;
}

/**
 * LISTA CERRADA de tipos del mensaje. `video` y `sticker` entran el 30/10/2026
 * (contrato de medios v2): `guardarMedio` exige un mensaje entrante del MISMO
 * tipo, y con ambos en `otro` un video o un sticker nunca se podían guardar.
 * Las mismas dos listas de `firestore.rules` (tipo del mensaje y claves de
 * `entrantesPorTipo`) llevan exactamente estos valores: si cambia una, cambian
 * las tres. Un tipo fuera de la lista sigue cayendo en `otro`.
 */
const TIPOS = new Set([
  'text', 'interactive', 'image', 'audio', 'video', 'sticker', 'document', 'order', 'location', 'otro',
]);

/**
 * DE DÓNDE NACIÓ LA CONVERSACIÓN (`Analisis/38` §2, `Analisis/39`).
 *
 * `anuncio` = el cliente escribió desde un anuncio de clic a WhatsApp, que es
 * lo que Meta avisa mandando `referral` en el mensaje. Esa conversación abre la
 * VENTANA DE PUNTO DE ENTRADA GRATUITO: Meta no cobra ningún mensaje de la
 * empresa durante 72 horas, y esos mensajes tampoco gastan franquicia.
 *
 * POR QUÉ SE MIDE. El margen de un contrato como el de Dhermacore depende de
 * qué fracción del tráfico entra por campaña —a 14 mensajes por conversación,
 * con 30 % no se pierde y con 0 % se pierden 38 USD al mes—, y hasta hoy ese
 * número NO SE PODÍA SABER: el flujo leía el `referral` y no lo reportaba. Un
 * contrato cuyo margen depende de un supuesto que no se mide es un contrato que
 * se renegocia a ciegas. En la modalidad BYOC (`Analisis/39`) importa todavía
 * más, porque esa varianza la absorbe el comercio y no NovuChat.
 *
 * LISTA CERRADA, como `TIPOS`: lo manda el flujo, o sea dato no confiable. Un
 * valor desconocido —o ausente— cae en `directo`, que es el caso conservador:
 * ante la duda se cuenta como tráfico que SÍ le cuesta a alguien. Nunca al
 * revés, porque sobreestimar la fracción por anuncio infla el margen esperado.
 */
const ORIGENES = new Set(['anuncio', 'directo']);

/** Los hechos del flujo que la ingesta entiende. Uno desconocido se ignora:
 *  el mensaje se cuenta igual y el campo no se guarda. */
const EVENTOS = new Set(['transferido', 'qr_enviado', 'horarios_ofrecidos', 'no_contactar', 'cita_cancelada', 'adelanto_aplicado', 'reprogramada',
  'cobro_cancelado', 'anulacion_avisada', 'pedido_sin_cobro', 'factura_dada', 'factura_sin', 'campana_respuesta']);

/**
 * Normaliza el mensaje entrante. TODO lo de acá es DATO NO CONFIABLE: lo escribió
 * un cliente final de WhatsApp. No se interpola en ninguna consulta, no se
 * evalúa, no se usa para armar una ruta. Solo se valida, se recorta y se guarda.
 */
function normalizar(cuerpo: unknown): Entrante | null {
  if (typeof cuerpo !== 'object' || cuerpo === null) return null;
  const c = cuerpo as Record<string, unknown>;

  const telefono = typeof c['telefono'] === 'string' ? c['telefono'].trim() : '';
  if (!/^[0-9]{8,15}$/.test(telefono)) return null;

  const direccion = c['direccion'] === 'saliente' ? 'saliente' : 'entrante';
  const tipo = typeof c['tipo'] === 'string' && TIPOS.has(c['tipo']) ? c['tipo'] : 'otro';
  // Un evento de factura (PR-F) no es un mensaje: su `texto` (podría traer el NIT) se descarta acá mismo.
  const esFactura = c['evento'] === 'factura_dada' || c['evento'] === 'factura_sin';
  const texto = !esFactura && c['evento'] !== 'transferido' && typeof c['texto'] === 'string' ? c['texto'].slice(0, 4096) : '';
  const idMeta = typeof c['idMeta'] === 'string' ? c['idMeta'].slice(0, 120) : undefined;
  const nombreContacto = typeof c['nombreContacto'] === 'string'
    ? c['nombreContacto'].slice(0, 120) : undefined;
  // Lista cerrada: lo desconocido cae en `directo`, no en `anuncio` (`ORIGENES`).
  const origen = typeof c['origen'] === 'string' && ORIGENES.has(c['origen'])
    ? c['origen'] : 'directo';
  // Campaña de la ventana: valor con otra forma se ignora (el mensaje se cuenta igual).
  const adId = typeof c['adId'] === 'string' && /^[0-9]{8,32}$/.test(c['adId']) ? c['adId'] : undefined;
  const campanaId = typeof c['campanaId'] === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(c['campanaId'])
    ? c['campanaId'] : undefined;
  const campanaPor = c['campanaPor'] === 'adId' || c['campanaPor'] === 'texto' ? c['campanaPor'] : undefined;
  // El hecho del flujo y sus identificadores. Los dos son datos que n8n copia
  // de la respuesta de Google Calendar; igual se recortan y no se interpolan.
  const evento = typeof c['evento'] === 'string' && EVENTOS.has(c['evento'])
    ? (c['evento'] as Entrante['evento']) : undefined;
  const referencia = typeof c['referencia'] === 'string'
    ? c['referencia'].trim().slice(0, 200) : '';
  const calendario = typeof c['calendario'] === 'string'
    ? c['calendario'].trim().slice(0, 200) : '';
  const inicio = typeof c['inicio'] === 'string' ? c['inicio'].trim().slice(0, 40) : '';
  const nueva = typeof c['nueva'] === 'string' ? c['nueva'].trim().slice(0, 200) : '';
  // EL TOTAL DEL PEDIDO. Dato no confiable como todo lo de acá: se acepta solo
  // como número finito y positivo dentro de un techo. Lo que no pase no se
  // guarda, y sin total el cotejo no compara nada (no lo toma por cero).
  const monto = montoUtilizable(c['monto']);
  // LA REGLA DEL COBRO (D5): solo el número 2, y solo junto a `qr_enviado`. Todo
  // lo demás es regla 1, sin error.
  const reglaCobro = evento === 'qr_enviado' && c['reglaCobro'] === 2 ? 2 as const : undefined;

  // Solo con `transferido`: una clave corta; con otra forma cae en 'otro' (el pase igual se anota).
  const motivo = evento === 'transferido' ? motivoDeTransferencia(c['motivo']) : undefined;
  // El pase de un saliente: en un entrante se ignora y con otra forma también (el mensaje se cuenta igual).
  const pase = direccion === 'saliente' ? motivoDelPase(c['pase']) : undefined;
  // En un saliente vale con cualquier evento, o sin ninguno: el del turno (un pago) queda como está.
  const riesgo = (evento === 'no_contactar' || direccion === 'saliente') && c['riesgo'] === true ? true as const : undefined;
  const proteccion = direccion === 'entrante' && c['proteccion'] === true ? true as const : undefined;
  // Solo el código: cualquier otro campo del cuerpo (razón social, NIT) se ignora y no se guarda.
  const codigoPedido = evento === 'factura_dada' || evento === 'factura_sin'
    ? codigoDePedidoValido(c['codigoPedido']) ?? undefined : undefined;
  // Respuesta a la campaña saliente: ambos campos válidos o ninguno (un `campana_respuesta` mal formado se cuenta como un mensaje cualquiera).
  // El id de campaña no es obligatorio, pero lo que decide si hay baja es `respuestaPor` (`resolverRespuestaDeCampana`): un «no» con
  // `respuestaPor` AUSENTE (el chat vivo, solo botones) o 'payload' da de baja siempre; con 'etiqueta' o 'texto', solo con cita o como
  // primera respuesta; y un `respuestaPor` PRESENTE pero inválido se trata como 'texto' (el camino estricto), nunca como ausente.
  const respuestaNormal = evento === 'campana_respuesta' ? normalizarRespuestaDeCampana(c['respuestaCampana']) : null;
  const respuestaCampana = respuestaNormal !== null
    ? { respuestaCampana: respuestaNormal,
        ...(campanaIdValido(c['campanaEnvioId']) ? { campanaEnvioId: c['campanaEnvioId'] } : {}),
        ...(respuestaPorValida(c['respuestaPor']) ? { respuestaPor: c['respuestaPor'] } : c['respuestaPor'] !== undefined ? { respuestaPor: 'texto' as const } : {}),
        ...(contextoIdValido(c['contextoId']) ? { contextoId: c['contextoId'] } : {}) } : undefined;

  // SIN CONTEO (16/11/2026): solo el booleano exacto `true`, y solo en un saliente de imagen. Cualquier
  // otra combinación o valor se ignora y el mensaje se cuenta como siempre (ante la duda, se cuenta).
  const sinConteo = c['sinConteo'] === true && direccion === 'saliente' && tipo === 'image' ? true as const : undefined;

  // El pedido de WhatsApp (PR-4): solo con `qr_enviado`, hasta 30 líneas, y solo objetos planos.
  // El saneo fino (ids, cantidades, tope de unidades) lo hace `armarPedidoWa`.
  // `pedido_sin_cobro` (Argentina, catálogo externo sin QR) trae el mismo carrito pero no abre cobro:
  // `solicitudDelTurno` no lo conoce, así que no escribe solicitud ni cuenta seña (conteo intacto).
  const esQr = evento === 'qr_enviado' || evento === 'pedido_sin_cobro';
  const lineas = esQr && Array.isArray(c['lineas']) && c['lineas'].length > 0
    ? (c['lineas'] as unknown[]).slice(0, 30) : undefined;
  const objetoPlano = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v);
  const entrega = esQr && lineas && (objetoPlano(c['entrega']) || typeof c['entrega'] === 'string')
    ? c['entrega'] : undefined;
  const facturacion = esQr && lineas && objetoPlano(c['facturacion']) ? c['facturacion'] : undefined;
  const nota = esQr && lineas && typeof c['nota'] === 'string' ? c['nota'].slice(0, 2000) : undefined;
  const reemplaza = evento === 'qr_enviado' && lineas && typeof c['reemplaza'] === 'string' && /^cat_[A-Za-z0-9_-]{1,56}$/.test(c['reemplaza'])
    ? c['reemplaza'] : undefined;
  // «Pedido nuevo, el viejo sigue» (decisión de Andres, 29/11): SOLO el booleano `true` y solo con `qr_enviado`.
  // «true», 1, false o cualquier otra cosa se ignoran: el comportamiento es el de siempre.
  const aparte = evento === 'qr_enviado' && c['aparte'] === true ? true as const : undefined;

  return { telefono, direccion, tipo, texto, origen, ...(idMeta ? { idMeta } : {}),
           ...(sinConteo ? { sinConteo } : {}),
           ...(adId ? { adId } : {}),
           ...(campanaId ? { campanaId } : {}),
           ...(campanaId && campanaPor ? { campanaPor } : {}),
           ...(lineas ? { lineas } : {}),
           ...(entrega !== undefined ? { entrega } : {}),
           ...(facturacion !== undefined ? { facturacion } : {}),
           ...(nota !== undefined ? { nota } : {}),
           ...(reemplaza ? { reemplaza } : {}),
           ...(aparte ? { aparte } : {}),
           ...(nombreContacto ? { nombreContacto } : {}),
           ...(evento ? { evento } : {}),
           ...(reglaCobro ? { reglaCobro } : {}),
           ...(riesgo ? { riesgo } : {}),
           ...(proteccion ? { proteccion } : {}),
           ...(codigoPedido ? { codigoPedido } : {}),
           ...(motivo ? { motivo } : {}),
           ...(pase ? { pase } : {}),
           ...(respuestaCampana ?? {}),
           ...(referencia ? { referencia } : {}),
           ...(calendario ? { calendario } : {}),
           ...(inicio ? { inicio } : {}),
           ...(nueva ? { nueva } : {}),
           ...(monto !== null ? { monto } : {}) };
}

/** Solo para pruebas: la API pública del módulo no cambia (no se re-exporta desde `index.ts`). */
export const normalizarParaPruebas = normalizar;

/** Forma que exige un identificador de comercio. Se comprueba ANTES de armar
 *  ninguna ruta con él: `tenantId` viene de un documento, y un documento con un
 *  valor raro no debe poder desviar una escritura a otra parte del árbol. */
const ID_TENANT = /^[a-z0-9][a-z0-9-]{2,59}$/;

/**
 * Estado del comercio, leído de SU FICHA y no de la copia propagada en la ruta.
 *
 * POR QUÉ NO SE USA `ruta.estado`, que ya viene resuelto y saldría gratis. Esa
 * copia la mantiene `marcarRutasDelTenant`, que hoy corre al SUSPENDER y al
 * REACTIVAR, pero NO al dar de baja: una ruta de un comercio dado de baja sigue
 * diciendo `activo`. Leer la ficha cuesta una lectura más y es la única fuente
 * que no puede quedar desfasada. Acá se guardan datos personales de clientes
 * finales, así que el lado seguro del error es dejar de guardarlos.
 */
async function estadoDelComercio(
  tenantId: string,
): Promise<{ estado: string; ficha: Record<string, unknown> }> {
  const tenant = await getFirestore().doc(`tenants/${tenantId}`).get();
  // La ficha viaja con el estado (F3b-2a): el coordinador la usa para decidir los modulos del turno
  // (`modulosDelTurno`) sin leerla otra vez. Cero lecturas nuevas.
  return { estado: String(tenant.get('estado') ?? 'desconocido'), ficha: tenant.data() ?? {} };
}

/**
 * Los ÚLTIMOS CUATRO dígitos del teléfono, y nada más. Es lo único del cliente
 * final que puede viajar al registro de ejecución (Cloud Logging).
 *
 * POR QUÉ NO SE REUSA `enmascarar()`, que ya existe. Esa función es para la
 * BITÁCORA del comercio, cuya regla EXIGE el patrón `5917****001`, o sea el
 * prefijo más los últimos tres: siete dígitos. Cloud Logging es otra cosa —lo
 * lee NovuChat, no el comercio, y se retiene por meses— así que ahí va MENOS,
 * no lo mismo: cuatro dígitos alcanzan para reconocer dos renglones de la misma
 * conversación en una investigación y no alcanzan para reconstruir el número.
 * Un número boliviano tiene ocho dígitos: con el prefijo y los últimos tres ya
 * quedarían solo dos por adivinar.
 */
export function ultimos4(telefono: unknown): string {
  const t = typeof telefono === 'string' ? telefono.replace(/[^0-9]/g, '') : '';
  return t.length < 4 ? '****' : t.slice(-4);
}

/**
 * ===========================================================================
 * REGISTRO DE EJECUCIÓN CON EL COMERCIO ADENTRO — tráfico y costo por cliente
 * ===========================================================================
 *
 * EL PROBLEMA, del 17/09/2026. La pregunta «cuánto tráfico y cuánto costo
 * generó cada cliente» no se podía contestar mirando los registros: las dos
 * Functions que atienden a n8n escribían solo lo que imprime el envoltorio de
 * Cloud Run —método, ruta, latencia—, sin decir de qué comercio era el mensaje.
 * Con un flujo por cliente y un número por flujo, la única forma de atribuir
 * era leer Firestore comercio por comercio.
 *
 * Desde ahora cada ejecución deja UN renglón estructurado. `logger.info` con un
 * objeto y no texto concatenado: en Cloud Logging el objeto queda en
 * `jsonPayload` y se puede filtrar y agrupar por campo. Un texto armado con
 * plantillas obliga a expresiones regulares sobre el mensaje, que es
 * exactamente lo que hace que nadie consulte los registros.
 *
 * NO CUESTA NI UN MENSAJE MÁS. Un renglón de registro no envía nada por
 * WhatsApp: el cambio agrega CERO mensajes por conversación (CLAUDE.md, base
 * comercial §1, que obliga a declararlo).
 *
 * QUÉ CONSULTAS CONTESTA (Cloud Logging, `jsonPayload.…`):
 *
 *   MENSAJES DEL ASISTENTE EN EL MES POR COMERCIO — la cifra que predice la
 *   factura de Meta y que la consola todavía no muestra (base comercial §4):
 *     evento="ingesta_mensaje" AND direccion="saliente"  → agrupar por tenantId
 *   y contrastarla con los 1.000 mensajes gratis del número de cada comercio.
 *
 *   CONVERSACIONES FACTURADAS POR COMERCIO — la unidad de cobro:
 *     evento="ingesta_mensaje" AND conversacion=true     → agrupar por tenantId
 *   y, dentro de esas, `bloqueNuevo=true` son las que vinieron de exceder las
 *   25 respuestas de una misma ventana.
 *
 *   MENSAJES POR CONVERSACIÓN COMO DISTRIBUCIÓN, no como promedio (§4):
 *     el histograma de `mensajesVentana` sobre los salientes.
 *
 *   TURNOS QUE COSTARON MODELO PERO NO TERMINARON EN MENSAJE:
 *     `configuracion_flujo` por comercio contra `ingesta_mensaje` saliente.
 *
 * QUÉ NO VA, Y POR QUÉ ESOS CAMPOS Y NO OTROS. Cada campo está porque alguna de
 * esas preguntas lo necesita para agrupar o para medir. NUNCA el texto del
 * mensaje, el teléfono completo, el nombre del contacto, el identificador de
 * conversación (`wa_<telefono>`, que ES el teléfono), el `phoneNumberId` del
 * comercio ni ningún secreto: el registro es para contar, no para leer
 * conversaciones, y vale el mismo criterio que la bitácora —si llevara el
 * contenido sería una puerta trasera a lo que T-5 impide—. El teléfono va solo
 * por sus últimos cuatro dígitos (`ultimos4`).
 */
const EVENTO_INGESTA = 'ingesta_mensaje';
const EVENTO_CONFIGURACION = 'configuracion_flujo';

/**
 * ===========================================================================
 * ATENCIONES E INTERACCIONES — dos de las tres cifras de la oferta comercial
 * ===========================================================================
 *
 * Las definiciones son las de `web/src/central/paginas/Consumo.tsx` y no se
 * reinterpretan acá:
 *
 *   ATENCIÓN     una conversación iniciada con un cliente. Cuenta el arranque,
 *                haya terminado bien o no.
 *   INTERACCIÓN  una conversación en la que el cliente recibió MÁS DE UNA
 *                respuesta. Mide las que pasaron de un saludo suelto a un ida y
 *                vuelta de verdad.
 *
 * POR QUÉ ESTA FUNCIÓN ES PURA Y NO TOCA FIRESTORE. Sobre estos números se
 * factura, así que un incremento de más es cobrarle de más a un cliente. La
 * decisión de sumar o no sumar es lo único que puede equivocarse, y separada de
 * la base se puede probar exhaustivamente sin emulador ni red: la suite recorre
 * el mes entero de una conversación mensaje por mensaje. Quien la llama solo
 * aplica lo que esta función decidió, dentro de la transacción.
 *
 * LA DEDUPLICACIÓN, que es la parte difícil. Un `FieldValue.increment(1)` no
 * sabe deduplicar: cuenta mensajes. Se usa la misma clase de marca que ya
 * resolvía `personasAtendidas` —un campo en el documento de la conversación, que
 * ya está indexado por teléfono y ya se escribe en cada mensaje—, con una marca
 * por cifra:
 *
 *   `periodoContado`       último período en que esta conversación ya sumó su
 *                          atención. Si no es el actual, es el primer mensaje
 *                          del mes: suma UNA atención y se actualiza la marca.
 *   `respuestasDelPeriodo` cuántas respuestas salientes lleva la conversación en
 *                          el período. Arranca de cero al cambiar de mes.
 *   `periodoInteraccion`   último período en que esta conversación ya sumó su
 *                          interacción. Se pone al llegar a la SEGUNDA
 *                          respuesta, y por eso la tercera y la cuarta no suman
 *                          nada: es exactamente el caso que cobraría de más.
 *
 * POR QUÉ `personasAtendidas` Y `atenciones` COMPARTEN LA MARCA. Hoy disparan
 * con el mismo hecho —el primer mensaje del período en una conversación cuyo
 * identificador ES el teléfono (`wa_<telefono>`)—, así que una persona y una
 * conversación son la misma cosa y dos marcas idénticas solo podrían
 * desincronizarse. Si algún día una persona pudiera tener más de una
 * conversación abierta, las dos cifras dejarían de coincidir y ahí sí harían
 * falta dos marcas: es el momento de partir esto, y no antes.
 *
 * NO SE CREA NINGÚN REGISTRO NUEVO DE TELÉFONOS y no se agrega ni una lectura:
 * los tres campos viajan en el documento que la transacción ya leía y ya
 * escribía. El costo de las dos cifras nuevas es cero lecturas y cero
 * escrituras extra, salvo el documento de métricas que ya se escribía igual.
 */
export interface MarcasDeConteo {
  periodoContado?: unknown;
  respuestasDelPeriodo?: unknown;
  periodoInteraccion?: unknown;
  /**
   * Cuándo EMPEZÓ la atención vigente. Es el ancla de la ventana de 24 horas,
   * no la marca del último mensaje.
   *
   * La diferencia con medir el silencio entre mensajes es la que decidió
   * Andres, y cambia la factura: con el ancla, una conversación que se estira
   * todo el día es UNA atención por más idas y vueltas que tenga, y a las 24
   * horas de haber empezado se renueva. Con el silencio, en cambio, una charla
   * larga con pausas se habría partido en varias.
   */
  atencionDesde?: { toMillis?: () => number } | unknown;
  /**
   * Respuestas del asistente enviadas dentro de la ventana vigente. Es lo que
   * decide cuándo empieza un bloque nuevo (`RESPUESTAS_POR_CONVERSACION`).
   * Vuelve a cero cuando un mensaje del cliente abre una ventana nueva; no se
   * toca en ningún otro caso. Mismo nombre que en la rama del prepago, para
   * que al reaplicarla el dato ya esté escrito.
   */
  mensajesVentana?: unknown;
  /**
   * Último estado de atención que la ingesta dejó anotado (`normal`,
   * `operador`, `bloqueado`). Es la marca que evita avisar dos veces a
   * recepción por el mismo umbral en la misma ventana. Ver `atencion.ts`.
   */
  atencionEstado?: unknown;
  /**
   * De dónde nació la VENTANA vigente (`ORIGENES`). Se escribe al abrirla y no
   * se vuelve a tocar: el segundo mensaje de una conversación no trae
   * `referral` —Meta lo manda solo en el primero—, así que refrescarlo con
   * cada mensaje convertiría en `directo` a toda conversación que vino de un
   * anuncio. Es el mismo motivo por el que `atencionDesde` tampoco se refresca.
   */
  origen?: unknown;
}

/**
 * CUÁNTAS RESPUESTAS DEL ASISTENTE ENTRAN EN UNA CONVERSACIÓN.
 *
 * Decidido por Andres el 13/09/2026 (`Analisis/27`): la conversación es un
 * BLOQUE de hasta 25 respuestas del asistente a un mismo teléfono dentro de la
 * ventana de 24 horas. La respuesta 26 abre un bloque nuevo y se factura OTRA
 * conversación; a las 24 horas la ventana se renueva y el conteo vuelve a
 * cero. Un cliente con 26 respuestas en el día son dos conversaciones; uno con
 * 20 hoy y 2 mañana, también dos —pero por dos ventanas, no por el bloque—.
 *
 * Reemplaza al tope de 25 con corte: el asistente ya no deja de responder al
 * llegar a 25, sigue, y lo que sigue se cobra. El costo de un bloque lleno es
 * el mismo que tenía una conversación en el tope (0,3051 USD), así que el
 * precio mínimo de la bolsa de `Analisis/23` no cambia.
 *
 * ES UN VALOR COMERCIAL: subirlo cobra menos y bajarlo cobra más. Se cambia
 * con Andres y Silvana, junto con la «Base comercial» de `CLAUDE.md` y con
 * `novuchat.site/precios`, que lo publica. El número vive en `atencion.ts`,
 * junto con los umbrales de corte que lo acompañan (`UMBRALES_ATENCION`).
 */

/**
 * SEPARACIÓN ENTRE UNA ATENCIÓN Y LA SIGUIENTE.
 *
 * Una ATENCIÓN es un inicio de flujo, no una persona ni un mes: el mismo
 * teléfono que consulta tres veces son TRES atenciones y UNA persona atendida.
 * Pero WhatsApp no marca dónde termina una consulta y empieza otra —no hay
 * "colgar"—, así que el corte lo tiene que poner el sistema, y el único dato
 * disponible es el silencio entre mensajes.
 *
 * VEINTICUATRO HORAS DESDE LA PRIMERA INTERACCIÓN, decidido por Andres.
 *
 * Una atención se abre con la primera consulta del cliente y dura un día
 * entero: todo lo que pase dentro de esa ventana es la misma atención, y
 * recién el mensaje que llega pasadas las 24 horas abre otra.
 *
 * No es un número arbitrario: es exactamente la ventana de atención al cliente
 * de WhatsApp, la misma con la que Meta factura sus conversaciones. Que
 * nuestra unidad coincida con la suya hace que la factura que recibimos y la
 * que emitimos se puedan comparar renglón por renglón, en vez de tener que
 * explicar por qué no coinciden.
 *
 * ES UN VALOR COMERCIAL: subirlo cobra menos y bajarlo cobra más, así que se
 * cambia con Andres y no en una revisión de código. Vive en `atencion.ts`.
 */

/**
 * ¿Este mensaje es SOLO una cortesía?
 *
 * Un «gracias» o un «ok» después del recordatorio no es una consulta: el
 * cliente no vino a pedir nada, está acusando recibo. Contarlo abriría una
 * atención por cada persona educada, y encima justamente por un mensaje que
 * provocamos nosotros. Sería cobrar por nuestra propia notificación.
 *
 * EL RIESGO DE ESTO ES PASARSE, no quedarse corto. Si el filtro fuera amplio se
 * tragaría consultas reales y cobraríamos de menos sin enterarnos, que es un
 * error invisible. Por eso es deliberadamente estrecho: el mensaje entero,
 * quitados los emojis y los signos, tiene que ser UNA de estas fórmulas. Basta
 * que agregue cualquier otra cosa —«gracias, quiero otra cita»— para que cuente
 * como atención.
 */
const CORTESIAS = new Set([
  'gracias', 'muchas gracias', 'mil gracias', 'gracias!', 'graciass',
  'ok', 'oka', 'okey', 'okay', 'listo', 'listo gracias', 'perfecto',
  'perfecto gracias', 'dale', 'bueno', 'buenisimo', 'excelente', 'genial',
  'de nada', 'ya', 'ya esta', 'entendido', 'enterado', 'copiado',
  'si', 'no', 'confirmado', 'buenas', 'saludos', 'chau', 'adios', 'hasta luego',
  'ok gracias', 'ok listo', 'muy bien', 'barbaro', 'joya',
]);

export function esCortesia(texto: string): boolean {
  const limpio = texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')          // tildes
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')        // emojis, signos y puntuación
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

  // Un mensaje vacío tras la limpieza es un emoji suelto: un pulgar arriba.
  if (limpio === '') return true;
  // Corte por largo antes de mirar el diccionario: una consulta de verdad no
  // entra en veinticinco caracteres, y esto evita que una frase larga que
  // empiece con «gracias» se cuele por alguna coincidencia.
  if (limpio.length > 25) return false;
  return CORTESIAS.has(limpio);
}

export interface Conteo {
  /** ¿Este mensaje abre una atención nueva? (inicio de flujo) */
  atencion: boolean;
  /** ¿Es un mensaje del cliente con contenido, y no una cortesía? */
  esConsulta: boolean;
  /** ¿Es la primera vez que esta persona escribe en el período? */
  personaNueva: boolean;
  /** ¿Con este mensaje el cliente llega a su segunda respuesta del período? */
  interaccion: boolean;
  /** Valor que hay que dejar guardado en la conversación. */
  respuestasDelPeriodo: number;
  /**
   * Respuestas del asistente en la ventana vigente, ya contando este mensaje.
   * Se guarda tal cual. Cero al abrir una ventana nueva.
   */
  mensajesVentana: number;
  /**
   * ¿Esta respuesta es la primera de un bloque nuevo dentro de la ventana
   * vigente? Ocurre con la respuesta 26, la 51, la 76… Solo un mensaje
   * SALIENTE puede abrir un bloque, y solo dentro de una ventana abierta: una
   * respuesta sobre una ventana vencida —un recordatorio, la respuesta a una
   * cortesía tardía— no abre nada, igual que no abre una atención.
   */
  bloqueNuevo: boolean;
  /**
   * ¿Este mensaje suma UNA conversación facturada? Es `atencion || bloqueNuevo`:
   * la ventana que se abre y cada bloque de 25 que se excede. Es lo único que
   * mueve el contador `conversaciones` del agregado del mes.
   */
  conversacion: boolean;
}

/**
 * Decide qué contadores mueve UN mensaje, a partir de las marcas que trae la
 * conversación. `marcas` es lo que hay guardado; todo lo demás se deriva.
 */
export function contadoresDelMensaje(
  marcas: MarcasDeConteo,
  periodo: string,
  direccion: 'entrante' | 'saliente',
  ahoraMs: number = Date.now(),
  texto = '',
): Conteo {
  const mismoPeriodo = marcas.periodoContado === periodo;

  // PERSONA ATENDIDA y ATENCIÓN son cifras distintas y se cuentan distinto.
  // Un teléfono que consulta tres veces es UNA persona atendida y TRES
  // atenciones, siempre que esas tres veces caigan en ventanas distintas.
  // Sin ancla es la primera consulta de esta conversación, así que abre. Una
  // sola definición de la ventana, en `atencion.ts`: tenerla dos veces es
  // pedir que un día el bloque corte con un criterio y los umbrales con otro.
  const vencida = ventanaVencida(marcas, ahoraMs);

  // Solo un mensaje ENTRANTE abre una atención. Una respuesta nuestra no inicia
  // nada: si contara, un recordatorio saliente inventaría una consulta que el
  // cliente nunca hizo, y eso es cobrar por algo que no ocurrió.
  // Una cortesía no abre nada: ver `esCortesia`.
  const consulta = direccion === 'entrante' && !esCortesia(texto);
  const atencion = consulta && vencida;

  // Al cambiar de mes el contador de respuestas vuelve a cero: la definición es
  // POR PERÍODO, y arrastrar el saldo del mes anterior haría que la primera
  // respuesta de enero cobrara la interacción de diciembre.
  const guardadas = marcas.respuestasDelPeriodo;
  const previas = mismoPeriodo && typeof guardadas === 'number' && Number.isFinite(guardadas)
    ? Math.max(0, Math.trunc(guardadas))
    : 0;
  const respuestasDelPeriodo = previas + (direccion === 'saliente' ? 1 : 0);

  // RESPUESTAS EN LA VENTANA, para el bloque. Se reinicia SOLO cuando este
  // mensaje abre una atención nueva. Si la ventana venció pero este mensaje no
  // abre (una cortesía, o una respuesta nuestra sobre una ventana vieja), el
  // contador viejo se descarta igual: lo que se mida contra el bloque es
  // siempre de la ventana vigente, nunca de la de ayer.
  const guardadoVentana = marcas.mensajesVentana;
  const previasVentana = !vencida && typeof guardadoVentana === 'number'
    && Number.isFinite(guardadoVentana)
    ? Math.max(0, Math.trunc(guardadoVentana))
    : 0;
  const mensajesVentana = atencion ? 0 : previasVentana + (direccion === 'saliente' ? 1 : 0);

  // EL BLOQUE NUEVO. La respuesta que hace 26 (o 51, o 76…) dentro de una
  // ventana abierta se factura como otra conversación. Se mira `previasVentana`
  // y no el valor guardado crudo: sobre una ventana vencida `previasVentana`
  // es cero y ninguna respuesta abre bloque, que es lo correcto, porque sin
  // consulta del cliente no hay conversación que cobrar. El `%` y no `===`
  // cubre el bloque tercero y los siguientes con la misma regla.
  const bloqueNuevo = direccion === 'saliente' && !vencida
    && previasVentana > 0 && previasVentana % RESPUESTAS_POR_CONVERSACION === 0;

  return {
    atencion,
    mensajesVentana,
    bloqueNuevo,
    conversacion: atencion || bloqueNuevo,
    /**
     * Una cortesía tampoco mueve la marca de silencio. Si la moviera, un
     * «gracias» dejaría la conversación como recién activa y la consulta de
     * verdad que llegara una hora después NO se contaría — el filtro terminaría
     * haciendo perder atenciones en vez de evitar las falsas.
     */
    esConsulta: consulta,
    personaNueva: !mismoPeriodo,
    // La marca manda sobre el conteo. Que `respuestasDelPeriodo` llegue a tres o
    // a treinta no vuelve a sumar: la interacción ya está anotada en este
    // período. El `>= 2` y no `== 2` es para que un recuento manual o un
    // arreglo de datos que dejara el contador adelantado tampoco se pierda la
    // interacción; la marca sigue impidiendo que se cuente dos veces.
    interaccion: marcas.periodoInteraccion !== periodo && respuestasDelPeriodo >= 2,
    respuestasDelPeriodo,
  };
}

// INSTANCIAS MÍNIMAS POR AMBIENTE (26/09/2026). Las dos Functions que el flujo
// llama en serie tienen una instancia siempre despierta en producción (decisión
// de Andres del 15/09, ver abajo). En staging esa instancia cuesta lo mismo
// (~8,1 USD al mes cada una) para un ambiente sin tráfico: tres veces su
// presupuesto. Por eso es un parámetro, con valor por defecto 1: el job
// `desplegar-produccion` escribe INSTANCIAS_MINIMAS=1 y `desplegar-staging`,
// INSTANCIAS_MINIMAS=0 (con --non-interactive, firebase-tools no usa el valor
// por defecto de un parámetro ausente: falla). `instancias-minimas.test.ts`
// vigila las dos mitades.
const INSTANCIAS_MINIMAS = defineInt('INSTANCIAS_MINIMAS', { default: 1 });

export const ingesta = onRequest(
  {
    region: REGION,
    secrets: Object.values(SECRETOS_POR_ALIAS),
    // Sin CORS: este endpoint es servidor a servidor. Que un navegador no pueda
    // llamarlo elimina de raíz el abuso desde una página cualquiera.
    cors: false,
    maxInstances: 10,
    // UNA INSTANCIA SIEMPRE DESPIERTA (decisión de Andres, 15/09/2026). Sin ella,
    // el primer mensaje después de un rato sin tráfico esperaba el arranque en
    // frío de esta Function y de la otra que el flujo llama en serie
    // (`configuracionFlujo` → `ingesta`): 8 a 12 s de los ~20 que tardaba la
    // primera respuesta. Costo medido en el catálogo de Google (us-east1,
    // facturación por pedido, instancia mínima inactiva): 2,5e-6 USD por
    // vCPU·s y por GiB·s → ~8,1 USD al mes por Function con 1 vCPU y 256 MiB,
    // compartidos por todos los comercios. `pruebas/instancias-minimas.test.ts`
    // impide que se pierda sin querer.
    minInstances: INSTANCIAS_MINIMAS,
  },
  async (peticion, respuesta) => {
    if (peticion.method !== 'POST') { respuesta.status(405).send('metodo'); return; }

    // RESOLUCIÓN NÚMERO → COMERCIO, EN UN SOLO PASO. La firma (o el token) se
    // verifica contra el secreto de ESE número y el comercio sale del índice
    // /rutasWhatsApp, NUNCA del cuerpo: aunque n8n mandara
    // `{"tenantId": "otro-negocio"}`, ese campo se ignora por completo.
    const ruta = await rutaAutenticada(peticion);
    if (!ruta) { respuesta.status(401).send('no autorizado'); return; }

    const { tenantId } = ruta;
    // Un identificador con forma rara no arma ninguna ruta de escritura.
    if (!ID_TENANT.test(tenantId)) { respuesta.status(404).send('numero no asignado'); return; }

    const mensaje = normalizar(peticion.body);
    if (!mensaje) {
      // Entrada descartada: queda registrada para poder responder «nunca nos
      // llegó» con evidencia, sin guardar lo que vino.
      await registrar(tenantId, {
        tipo: 'entrada_descartada', resultado: 'rechazado',
        detalle: 'payload no valido',
      });
      respuesta.status(400).send('mensaje invalido'); return;
    }

    const db = getFirestore();

    // ESTADO DEL COMERCIO. Uno suspendido o dado de baja deja de acumular
    // conversaciones. No es solo la palanca de cobranza: es dejar de guardar
    // datos personales de terceros de un servicio que ya no se presta. El 409 le
    // dice a n8n que mande el mensaje de cortesía —neutro, sin revelar el motivo
    // comercial— y corte el turno.
    const { estado, ficha } = await estadoDelComercio(tenantId);
    if (estado !== 'activo') {
      // UN «NO» A LA CAMPAÑA NUNCA SE PIERDE, ni con el comercio suspendido: la baja es un derecho de la persona y, si se
      // descartara, al reactivarse el comercio le seguirían llegando campañas. SOLO con el comercio `suspendido` (reversible);
      // en `baja` o `desconocido` no se escribe nada. Escribe ÚNICAMENTE `bajas/{wa_tel}` (`soloBaja`): ni conversación, ni
      // mensaje, ni conteo. Un «sí» no escribe nada. Un fallo de la transacción no cambia la respuesta: sigue el 409.
      if (estado === 'suspendido' && mensaje.evento === 'campana_respuesta' && mensaje.direccion === 'entrante'
          && mensaje.respuestaCampana === 'no') {
        const refConv = db.doc(`tenants/${tenantId}/conversaciones/wa_${mensaje.telefono}`);
        try {
          const resultado = await db.runTransaction((tx) => aplicarRespuestaDeCampana(tx, refConv,
            { campanaId: mensaje.campanaEnvioId, respuesta: 'no', por: mensaje.respuestaPor, contextoId: mensaje.contextoId,
              texto: mensaje.texto, idMetaEntrante: mensaje.idMeta },
            Timestamp.now(), { soloBaja: true }));
          logger.info('ingesta: baja de campaña con el comercio suspendido', { tenantId, resultado });
        } catch {
          // Sin el teléfono ni el texto del error: solo el hecho.
          await registrar(tenantId, { tipo: 'error_flujo', resultado: 'fallo', codigo: 'campana_baja_fallida' });
        }
      }
      // SE REGISTRA IGUAL. La bitácora admite escrituras con el comercio
      // suspendido justamente para esto: el tramo del corte de servicio es el
      // más conflictivo y es donde la evidencia no puede tener agujeros.
      await registrar(tenantId, {
        tipo: 'entrada_descartada', resultado: 'rechazado',
        telefono: mensaje.telefono, codigo: '409', detalle: estado,
      });
      respuesta.status(409).json({ estado });
      return;
    }

    // ACÁ HABÍA UN `createCustomToken` QUE NO SERVÍA PARA NADA, con un comentario
    // que decía que la escritura quedaba sujeta a firestore.rules «igual que la
    // del navegador». Era falso: el token se creaba, se descartaba, y las
    // escrituras de abajo van con el SDK Admin, que se salta las reglas por
    // definición. O sea que el comentario describía una garantía inexistente,
    // que es peor que no tener comentario.
    //
    // Además rompía el endpoint entero: la cuenta de servicio del entorno de
    // ejecución no tiene `iam.serviceAccounts.signBlob`, así que la llamada
    // lanzaba y devolvía 500 en TODOS los mensajes. Se descubrió probando la
    // ingesta de verdad, no leyendo el código.
    //
    // Lo que protege hoy: el tenant sale de la ruta autenticada y nunca del
    // cuerpo, y las reglas cubren a cualquier OTRO cliente. Que la ingesta
    // escriba sujeta a reglas es la Fase 2 de DISENO.md, y cuando se haga hay
    // que usar el token, no solo emitirlo.

    const idConversacion = `wa_${mensaje.telefono}`;
    const refConversacion = db.doc(`tenants/${tenantId}/conversaciones/${idConversacion}`);

    // -----------------------------------------------------------------------
    // LA FACTURA DEL ÚLTIMO PEDIDO (PR-F, Walisuma): `factura_dada` / `factura_sin` NO SON UN MENSAJE.
    // Camino corto y separado: no se guarda ningún mensaje, no se toca `ultimoMensaje`, no se suma a
    // `mensajesTotal`, `noLeidos` ni a las métricas, no abre ventana ni cuenta conversación. El `texto` que
    // traiga el cuerpo se descarta en `normalizar` (podría ser «… NIT …» del cliente): el servidor nunca
    // guarda razón social ni NIT. Solo marca `ultimoPedido.factura` de ESTA conversación, una vez.
    // Respuesta: 200 `{ factura: 'marcada' | 'ya_marcada' | 'rechazada' | 'no_aplicado' }`
    // (`no_aplicado` = contacto bloqueado). Un corte por prepago no lo frena: no es un mensaje ni cuesta.
    // Un rechazo (código ajeno, sin pedido, código inválido) queda en la bitácora, sin el código.
    // -----------------------------------------------------------------------
    if (mensaje.evento === 'factura_dada' || mensaje.evento === 'factura_sin') {
      const r = await aplicarEventoDeFactura(db, refConversacion, mensaje.evento, mensaje.codigoPedido, Date.now());
      if (r.resultado === 'rechazada') {
        await registrar(tenantId, {
          tipo: 'entrada_descartada', resultado: 'rechazado', canal: 'sistema',
          telefono: mensaje.telefono, conversacionId: idConversacion, codigo: `factura_${r.motivo}`,
        });
      }
      respuesta.status(200).json({ factura: r.resultado });
      return;
    }
    // EL PASE A RECEPCIÓN: tampoco es un mensaje. Mismo camino corto que la factura: sin conteo, sin ventana, sin
    // mensaje guardado. Respuesta 200 `{ transferido: 'marcada' | 'ya_marcada' | 'no_aplicado' | 'rechazada' }`.
    // La línea de Bitácora de una marca la escribe la misma transacción. Solo vale en un saliente.
    if (mensaje.evento === 'transferido') {
      const r = mensaje.direccion === 'saliente'
        ? await aplicarTransferencia(db, refConversacion, mensaje.motivo, Date.now(), inactividadMsDeFicha(ficha),
          mensaje.riesgo ? (conv) => ({ noContactar: true, riesgoEn: Timestamp.now(), ...camposSinPedido(ficha, conv) }) : undefined)
        : { resultado: 'rechazada', motivo: 'no_saliente' } as const;
      if (r.resultado === 'rechazada' && !paseSinLinea(mensaje.motivo)) {
        await registrar(tenantId, {
          tipo: 'entrada_descartada', resultado: 'rechazado', canal: 'sistema',
          telefono: mensaje.telefono, codigo: `transf_${r.motivo}`,
        });
      }
      respuesta.status(200).json({ transferido: r.resultado });
      return;
    }
    // 'aaaa-mm' en UTC. `periodoDe` (planes.ts) es la misma cuenta que usa la
    // consola para saber si el aviso de consumo es de este período.
    const periodo = periodoDe();
    const refMetricas = db.doc(`tenants/${tenantId}/metricas/${periodo}`);

    // -----------------------------------------------------------------------
    // CONTEO DE PERSONAS ATENDIDAS (ÚNICOS)
    //
    // EL PROBLEMA. `FieldValue.increment(1)` no sabe deduplicar: cuenta
    // mensajes, no personas. Una persona que escribe treinta veces en el mes
    // sumaría treinta.
    //
    // LO QUE NO SE HIZO, Y POR QUÉ. La solución de manual es un conjunto de
    // hashes de teléfono por período (`/metricas/{p}/vistos/{hash}`). Se
    // descartó por dos motivos:
    //
    //  a) PRIVACIDAD. Un hash de teléfono NO es anonimización. El espacio de
    //     números bolivianos es del orden de 10^8: enumerarlo entero y comparar
    //     hashes es cuestión de segundos en una laptop. Sin sal secreta, ese
    //     conjunto es una segunda copia de los teléfonos, disfrazada. Y con sal
    //     secreta hay que custodiar y rotar la sal, que es otro secreto más.
    //  b) COSTO Y BASURA. Crea un documento por persona y por mes que después
    //     hay que purgar.
    //
    // LO QUE SÍ SE HACE. Se aprovecha que el documento de la conversación YA
    // ESTÁ indexado por teléfono (`wa_<telefono>`) y YA SE ESCRIBE en cada
    // mensaje. Se le agrega un campo `periodoContado`. Si el período que trae no
    // es el actual, esta persona todavía no fue contada este mes: se incrementa
    // `personasAtendidas` y se actualiza la marca. Todo dentro de una
    // transacción, para que dos mensajes simultáneos de la misma persona no la
    // cuenten dos veces.
    //
    // LAS ATENCIONES Y LAS INTERACCIONES VIAJAN EN LA MISMA TRANSACCIÓN, con
    // marcas de la misma clase y por el mismo motivo. Quién decide qué se suma
    // está en `contadoresDelMensaje`, arriba, que es pura y está probada aparte.
    // Que las marcas y los contadores se muevan en una sola transacción es lo
    // que impide que queden desfasados: si se escribiera la marca y fallara el
    // contador, la conversación quedaría contada y la cifra que se factura, no.
    //
    // NO SE CREA NINGÚN REGISTRO NUEVO DE TELÉFONOS. Es minimización de datos:
    // se reutiliza el identificador personal que ya existía en vez de sembrar
    // una segunda copia en la colección de métricas.
    //
    // COSTO EN FIRESTORE, por mensaje entrante:
    //   +1 lectura   (el documento de la conversación, dentro de la transacción)
    //   +0 escrituras en el caso común (la conversación ya se escribía; solo se
    //      le agrega un campo)
    //   +1 escritura SOLO la primera vez que esa persona escribe en el mes
    //
    // Para un comercio con 500 mensajes/mes de 80 personas distintas: 500
    // lecturas y 80 escrituras extra al mes. A la tarifa de Firestore eso es del
    // orden de una milésima de dólar. El conteo exacto sale prácticamente gratis.
    //
    // RECUENTO. Si alguna vez hay que recalcular un período (por una corrección
    // o una disputa de factura), se recorre /conversaciones filtrando por
    // `ultimoEn` dentro del mes. Es caro pero puntual, y no exige haber guardado
    // ninguna estructura extra.
    // -----------------------------------------------------------------------
    // -----------------------------------------------------------------------
    // EL ESTADO DE ATENCIÓN VIAJA EN LA MISMA TRANSACCIÓN. Con la conversación
    // se lee `cuenta/estado` (los umbrales del comercio) y se decide en qué
    // estado queda el teléfono —normal, operador o bloqueado— con lo que YA se
    // envió. El estado se anota en la conversación: es la marca que permite
    // avisar a recepción una sola vez por umbral y por ventana. Una lectura
    // más por mensaje; a la tarifa de Firestore, nada.
    // -----------------------------------------------------------------------
    const refCuenta = db.doc(`tenants/${tenantId}/cuenta/estado`);
    // La bandera global del modo observación del prepago (`DISENO.md`
    // §4undecies.4). Se lee en la misma transacción, +1 lectura por mensaje:
    // más barato que un caché cuya invalidación habría que probar.
    const refPlataformaPrepago = db.doc('plataforma/prepago');
    const refAuditoria = db.collection(`tenants/${tenantId}/auditoria`);
    const ahoraMs = Date.now();

    // El resultado de la respuesta a la campaña (se reasigna si la transacción se reintenta); se registra abajo, sin teléfono.
    let resultadoDeCampana: string | null = null;
    // El clic de anuncio que este turno deja (también se reasigna en cada reintento); se guarda tras la transacción.
    let clicDeAnuncio: ClicDeAnuncio | null = null;
    const veredicto = await db.runTransaction(async (tx) => {
      resultadoDeCampana = null;
      clicDeAnuncio = null;
      // SALIENTE DE IMAGEN SIN CONTEO (16/11/2026, `docs/arquitectura/medios.md`): la foto de catálogo que manda
      // el asistente queda en el hilo (la consola y `guardarMedio` la hallan por `idMeta`) y NADA MÁS. No toca
      // contadores (`mensajesTotal`, `respuestasDelPeriodo`, `mensajesVentana`), ni métricas, ni bloques, ni
      // ventana, ni corte, ni aviso de umbral o de consumo, ni `ultimoMensaje`/`ultimoEn`/origen. Va ANTES de leer
      // la cuenta y las métricas: lo que no se lee no se puede mover. Solo lee la conversación para devolver el
      // estado de atención vigente, sin escribirlo. No crea el documento de la conversación si no existe.
      if (mensaje.sinConteo) {
        const [convSc, cuentaSc] = await Promise.all([tx.get(refConversacion), tx.get(refCuenta)]);
        const marcasSc = (convSc.data() ?? {}) as MarcasDeConteo;
        const atencionSc = estadoDeAtencion(marcasSc, umbralesDeAtencion(cuentaSc.data()), ahoraMs);
        // Sin conversación no se escribe nada (revisión del PR #1016): un mensaje colgado de un documento que no
        // existe no se vería en la consola y serviría de llave para `guardarMedio` sin haber pasado por el conteo.
        // El rótulo se recorta a 60 caracteres: el flujo manda «Foto de apoyo: » más 30 como máximo.
        if (convSc.exists) {
          const rotuloSc = mensaje.texto.slice(0, 60);
          tx.create(refConversacion.collection('mensajes').doc(), {
            direccion: mensaje.direccion,
            tipo: mensaje.tipo,
            texto: rotuloSc,
            ts: Timestamp.now(),
            ...(mensaje.idMeta ? { idMeta: mensaje.idMeta } : {}),
            ...camposDeMensajeIndexado(rotuloSc, tenantId),
          });
        }
        return { sinConteo: true as const, atencion: atencionSc };
      }
      const [conversacion, cuentaDoc, plataformaDoc] = await Promise.all([
        tx.get(refConversacion), tx.get(refCuenta), tx.get(refPlataformaPrepago),
      ]);
      const marcas = (conversacion.data() ?? {}) as MarcasDeConteo;
      // CONTACTO BLOQUEADO (31/10/2026): un entrante de una conversación con `bloqueada === true` NO se cuenta.
      // Se decide ANTES de cualquier conteo, corte, aviso o métrica; ver la rama `bloqueadoPorContacto` más abajo.
      const bloqueadoPorContacto = mensaje.direccion === 'entrante' && estaBloqueada(conversacion.get('bloqueada'));
      const conteo = contadoresDelMensaje(marcas, periodo, mensaje.direccion, ahoraMs, mensaje.texto);

      // Se mira lo guardado ANTES de aplicar este mensaje: el estado describe
      // qué hacer con la consulta que acaba de llegar, no con la siguiente.
      const cuenta = cuentaDoc.data();
      const cuentaCruda = (cuenta ?? {}) as CuentaCruda;
      const umbrales = umbralesDeAtencion(cuenta);
      const atencion = estadoDeAtencion(marcas, umbrales, ahoraMs);
      const aviso = mensaje.direccion === 'entrante'
        ? avisoDeTransicion(marcas.atencionEstado, atencion.estado) : null;

      // AVISO DE CONSUMO AL 80 % (decisión de Andres, 15/09/2026). Cuando las
      // conversaciones del mes llegan al 80 % de las incluidas en el plan
      // (`cuenta.limites.conversaciones`, o las del plan si la cuenta es vieja,
      // `planes.ts`), se anota `avisoConsumo` en la cuenta UNA vez por mes. La
      // consola lo muestra; NO se manda ningún WhatsApp: 0 mensajes agregados.
      //
      // CUÁNTO CUESTA. La cuenta ya se leía en esta transacción (umbrales). El
      // agregado del mes no: se lee SOLO si este mensaje suma una conversación
      // Y (el aviso del mes todavía no salió O la cuenta tiene modalidad de
      // prepago, porque solo un mensaje que ABRIRÍA una conversación puede
      // chocar con `sin_conversaciones`). Para un demo es exactamente lo de
      // antes: una lectura por conversación facturada hasta el día del aviso.
      // Leerlo dentro de la transacción es lo que impide que dos conversaciones
      // simultáneas avisen (o corten) dos veces: la segunda se reintenta y ve
      // la marca.
      const conModalidad = modalidadDe(cuentaCruda) !== 'demostracion';
      const corteGuardado = corteDe(cuentaCruda);
      // Con un corte guardado también se lee: hay que saber con exactitud si
      // sigue vigente para borrarlo o no, y sin el agregado `sin_conversaciones`
      // no se puede juzgar.
      const necesitaMetricas = !bloqueadoPorContacto && ((conteo.conversacion
        && (avisoConsumoPendiente(cuenta, periodo) || conModalidad))
        || (conModalidad && corteGuardado !== null));
      const metricasDoc = necesitaMetricas ? await tx.get(refMetricas) : null;
      // Módulo `anuncios`: aquí solo se DECIDE, con lo leído en la transacción; el clic se guarda después de confirmada.
      clicDeAnuncio = clicDelTurno({
        tenantId, ficha, direccion: mensaje.direccion, bloqueado: bloqueadoPorContacto, conversacionId: idConversacion,
        protegida: mensaje.riesgo === true || (conversacion.get('riesgoEn') ?? false) !== false,
        idMeta: mensaje.idMeta, adId: mensaje.adId, campanaId: mensaje.campanaId, ahoraMs,
      });
      // RESPUESTA A LA CAMPAÑA SALIENTE: lee la baja y escribe baja + `campanaRespuesta` en ESTA transacción. Va aquí porque
      // es la última lectura y la primera escritura de la transacción viene después (Firestore exige lecturas primero).
      if (mensaje.evento === 'campana_respuesta' && mensaje.direccion === 'entrante') {
        resultadoDeCampana = await aplicarRespuestaDeCampana(tx, refConversacion,
          { campanaId: mensaje.campanaEnvioId, respuesta: mensaje.respuestaCampana, por: mensaje.respuestaPor,
            contextoId: mensaje.contextoId, texto: mensaje.texto, idMetaEntrante: mensaje.idMeta },
          Timestamp.fromMillis(ahoraMs), { conversacion: conversacion.data() });
      }
      // «NO CONTACTAR», PARA EL CRM (28/12/2026): ¿lo pidió el cliente o el turno pasó a una persona? Lee antes de escribir, y solo
      // con un saliente que trae la marca. No cambia qué mensajes automáticos se frenan.
      const { pedido: pidioNoContactar, campos: camposDelPedido } = await separarNoContactar(tx, refConversacion, {
        tenantId, ficha, conversacion: conversacion.data(), evento: mensaje.riesgo ? 'no_contactar' : mensaje.evento, direccion: mensaje.direccion,
        tipo: mensaje.tipo, texto: mensaje.texto, riesgo: mensaje.riesgo, ahoraMs,
      });
      const previasDelMes = Number(metricasDoc?.get('conversaciones'));
      const avisoConsumo = metricasDoc
        ? avisoDeConsumo(cuenta, (Number.isFinite(previasDelMes) ? previasDelMes : 0) + 1, periodo)
        : null;

      // -------------------------------------------------------------------
      // EL PREPAGO (bloque A-0, `DISENO.md` §4undecies.3). Sin modalidad, o
      // en demostración, `servicio` es operativo, `rechazo` es nulo y nada de
      // este bloque escribe: los contadores son idénticos a los de hoy, y
      // `pruebas/plataforma/prepago-ingesta.test.ts` lo exige negando.
      //
      // `sin_pago` rechaza todo; `sin_conversaciones` rechaza solo lo que
      // ABRIRÍA una conversación (una ventana ya abierta se atiende hasta el
      // final: ya se pagó). Y el rechazo SE APLICA solo si la bandera del modo
      // observación está encendida (`corteAplicable`): apagada, se calcula, se
      // anota con `aplicado: false`, se cuenta lo que se habría perdido, y se
      // atiende igual. Encenderla es una decisión de Andres.
      // -------------------------------------------------------------------
      const servicio: EstadoServicio = estadoDeServicio(cuentaCruda, consumidasDe(metricasDoc?.data()), ahoraMs);
      const aplica = corteAplicable(cuentaCruda, plataformaDoc.data());
      const rechazo: MotivoCorte | null = rechazoPorPrepago(servicio.motivo, conteo.atencion);
      const cortado = rechazo !== null && aplica;
      const derivados = () => {
        const d = camposDerivados(servicio, cuentaCruda);
        return {
          estadoPago: d.estadoPago, montoMensual: d.montoMensual, moneda: d.moneda,
          proximoVencimiento: d.proximoVencimientoMs === null
            ? FieldValue.delete() : Timestamp.fromMillis(d.proximoVencimientoMs),
        };
      };
      // Lo que esta transacción decidió sobre el corte, para la bitácora de
      // afuera: `nuevo` = empezó (o cambió de modo) con este mensaje.
      const corte = { nuevo: false, aplicado: cortado, reanudado: false, motivo: rechazo };

      // CUENTA INCOHERENTE (período presente y mal formado): se atiende, y
      // queda en la auditoría UNA vez por cuenta, no por mensaje: la marca
      // `incoherencia` en la cuenta es lo que evita repetirla, y se borra sola
      // cuando el dato se corrige (si vuelve a romperse, vuelve a avisar).
      if (bloqueadoPorContacto) {
        // Un entrante bloqueado no evalúa el servicio (no leyó métricas): no escribe ni borra la marca `incoherencia`.
      } else if (servicio.incoherente) {
        if (cuentaCruda.incoherencia === undefined) {
          const campos = periodosIncoherentes(cuentaCruda);
          tx.set(refCuenta, { incoherencia: { en: Timestamp.now(), campos } }, { merge: true });
          tx.create(refAuditoria.doc(), {
            accion: 'cuenta_incoherente', uid: 'ingesta', en: Timestamp.now(),
            modalidad: servicio.modalidad, campos,
          });
        }
      } else if (cuentaCruda.incoherencia !== undefined) {
        tx.set(refCuenta, { incoherencia: FieldValue.delete() }, { merge: true });
      }

      if (bloqueadoPorContacto) {
        // Sin conteo de corte: el mensaje de un contacto bloqueado no se pierde ni se cobra (se resuelve más abajo).
      } else if (rechazo !== null) {
        // UN CORTE ES NUEVO si no había ninguno, si cambió el motivo, o si
        // cambió de observado a aplicado (o al revés): la fecha «desde» y las
        // pérdidas describen ESE corte. Al pasar de observación a corte real,
        // «desde» es ahora —desde ahora se deja de atender de verdad— y las
        // pérdidas observadas no se mezclan con las reales.
        const esNuevo = corteGuardado === null || corteGuardado.motivo !== rechazo
          || corteGuardado.aplicado !== aplica;
        const desdeMs = !esNuevo ? corteGuardado!.desdeMs
          : corteGuardado?.motivo === rechazo ? ahoraMs
          : (servicio.corteDesdeMs ?? ahoraMs);
        // PERDIDAS = teléfonos distintos que CONSULTARON durante este corte:
        // la marca `corteVisto` en la conversación (cero lecturas extra) hace
        // que cada teléfono cuente una vez por corte. MENSAJES PERDIDOS = cada
        // entrante.
        const yaVisto = conversacion.get('corteVisto') === desdeMs;
        const perdida = mensaje.direccion === 'entrante' && conteo.esConsulta && !yaVisto ? 1 : 0;
        const perdidoMsj = mensaje.direccion === 'entrante' ? 1 : 0;
        tx.set(refCuenta, {
          corte: esNuevo
            ? { motivo: rechazo, desde: Timestamp.fromMillis(desdeMs), aplicado: aplica,
                perdidas: perdida, mensajesPerdidos: perdidoMsj }
            : { perdidas: FieldValue.increment(perdida), mensajesPerdidos: FieldValue.increment(perdidoMsj) },
          ...derivados(),
        }, { merge: true });
        if (esNuevo) {
          // La auditoría la lee el propietario; en observación es la ÚNICA
          // constancia del corte (la bitácora, que lee el comercio, no recibe
          // un corte que no se aplicó).
          tx.create(refAuditoria.doc(), {
            accion: aplica ? 'corte_servicio' : 'corte_observado', uid: 'ingesta', en: Timestamp.now(),
            motivo: rechazo, desde: Timestamp.fromMillis(desdeMs), aplicado: aplica,
          });
        }
        corte.nuevo = esNuevo;
        // La marca del teléfono va en la conversación, se aplique o no el corte.
        tx.set(refConversacion, { corteVisto: desdeMs }, { merge: true });
      } else if (corteGuardado !== null && servicio.operativo) {
        // El servicio volvió a estar operativo (pagó, compró una bolsa, o
        // cambió el mes): el corte se borra. Se mira `servicio.operativo` y no
        // «no hubo rechazo»: un mensaje dentro de una ventana abierta no se
        // rechaza por `sin_conversaciones`, y no por eso el corte terminó. La
        // reanudación se avisa solo si el corte era real.
        tx.set(refCuenta, { corte: FieldValue.delete(), ...derivados() }, { merge: true });
        corte.reanudado = corteGuardado.aplicado;
      }

      // LA PAUSA POR PERSONA (H2-2, `core/conversacion/pausa.ts`). Solo con un entrante: es el
      // mensaje que el asistente tendría que contestar. Se decide con lo que esta transacción ya
      // leyó (cero lecturas extra). Un turno vencido se persiste devuelto aquí mismo. El cuerpo
      // que manda n8n nunca decide nada de esto: el turno solo lo escribe el servidor.
      // Un entrante BLOQUEADO manda sobre la pausa: no se decide ni se persiste ningún vencimiento de turno (esta rama
      // no escribe más que el mensaje y lo mínimo para listarlo) y la respuesta lleva solo `bloqueadoPorContacto`.
      const pausa = mensaje.direccion === 'entrante' && !bloqueadoPorContacto
        ? decidirPausa(conversacion.get('turno'), conversacion.get('ultimoEntranteEn'), ahoraMs, inactividadMsDeFicha(ficha)) : null;
      if (pausa) persistirVencimientoDeIngesta(tx, db, tenantId, refConversacion, idConversacion, pausa, ahoraMs);
      const pausadaPorPersona = pausa?.pausada === true;
      // Una persona atendió y devolvió una conversación protegida: el asistente vuelve a atender. `riesgoEn` y `noContactar` quedan como estaban.
      const levantadaEn = mensaje.proteccion && !pausadaPorPersona ? proteccionLevantadaEn(conversacion.get('turno'), conversacion.get('riesgoEn')) : null;
      // Una marca reciente, de un mensaje anterior a este: el flujo decide si es de la misma ráfaga.
      const marcadaEn = mensaje.proteccion && !pausadaPorPersona ? proteccionMarcadaEn(conversacion.get('turno'), conversacion.get('riesgoEn'), ahoraMs) : null;
      // D-R1 (`pausa.ts`): el primer entrante tras Retomar renueva `turno.actividadPersonaEn`. Se suma a la
      // escritura de la conversación de la rama de corte y de la normal (la del contacto bloqueado no decide pausa).
      const renovacionDeRetomada = camposDeRenovacion(pausa, ahoraMs);

      // EL PASE A RECEPCIÓN de este saliente. Con la marca ya vigente no se reescribe ni se anota otra línea; a
      // un contacto bloqueado no se le marca (igual que con el evento `transferido`), ni a una conversación que
      // ya tiene una persona (turno vigente). Sin lecturas nuevas.
      const marcaDelPaseVigente = marcaVigente(conversacion.get('necesitaHumano'), conversacion.get('necesitaHumanoEn'), ahoraMs);
      const paseNuevo = mensaje.pase !== undefined && !estaBloqueada(conversacion.get('bloqueada')) && tocaMarcar(conversacion, mensaje.pase, ahoraMs)
        && turnoEfectivo(conversacion.get('turno'), { ultimoEntranteEn: conversacion.get('ultimoEntranteEn') },
          ahoraMs, inactividadMsDeFicha(ficha)).veredicto.motivo !== 'tomado'
        ? mensaje.pase : null;
      const camposDelPase = paseNuevo !== null ? marcaDePase(ahoraMs, paseNuevo, conversacion) : {};

      // `riesgoEn` se escribe en las tres ramas (contacto bloqueado, corte y normal): solo excluye a la conversación de lo automático.
      // Lleva la misma hora que el mensaje: así se sabe cuál la trajo (`proteccionMarcadaEn`).
      const tsDelMensaje = Timestamp.now();
      const camposDeRiesgo = mensaje.riesgo ? { riesgoEn: tsDelMensaje } : {};

      // EL MENSAJE SE GUARDA SIEMPRE, también cortado: el comercio tiene que
      // ver QUIÉN le escribió mientras el asistente no atendía.
      // LOS CAMPOS DERIVADOS DE LA CONVERSACIÓN (H1-6), en un solo lugar para las dos
      // ramas (corte y normal). Sin lecturas nuevas: usa el documento que la
      // transacción ya leyó.
      //  - LA DIRECCIÓN. La protección de `derivados.ts` para direcciones raras NO
      //    actúa por este camino: `normalizar` ya convirtió todo lo que no es
      //    exactamente 'saliente' en 'entrante' (comportamiento de siempre, que
      //    mueve la facturación y por eso no se toca). Un 'SALIENTE' mal escrito
      //    cuenta, pues, como entrante: suma un no leído, igual que suma un
      //    mensaje entrante a las métricas.
      //  - EL RELOJ NO RETROCEDE. `ahoraMs` se toma antes de la transacción y no
      //    cambia al reintentarla: si otro mensaje concurrente ya escribió un
      //    `ultimoEntranteEn` más nuevo, se conserva ese (el máximo de los dos), y
      //    `ventanaVenceEn` sale del mismo instante, así que los dos siguen
      //    cuadrando.
      //  - EL NOMBRE NUEVO SIN PALABRAS BORRA EL VIEJO. Con `merge: true`, un
      //    contacto que cambia de «María Pérez» a «😀» dejaría `nombrePalabras`
      //    con las palabras de antes y la búsqueda hallaría a la persona por un
      //    nombre que ya no tiene. Si el mensaje trae nombre y no deja palabras,
      //    se borra el campo (ausente = igual que nunca escrito, que es lo que
      //    deja el relleno). Va acá y no en `derivados.ts` para no romper la
      //    paridad de ese archivo con el relleno de H1-5.
      const MARGEN_RELOJ_MS = 5 * 60_000;
      const derivadosDeConversacion = (): Record<string, unknown> => {
        // Solo un `Timestamp` de verdad: un mapa como `{ toMillis: 5 }` (o cualquier
        // valor raro) NO debe lanzar acá, porque abortaría la transacción y el
        // mensaje del cliente no se guardaría. Y un previo que adelanta más de 5
        // minutos al reloj no es un choque entre mensajes simultáneos sino un dato
        // malo (un Timestamp futuro por error dejaría el reloj fijo para siempre): se ignora.
        const previo = conversacion.get('ultimoEntranteEn');
        const previoMs = previo instanceof Timestamp ? previo.toMillis() : undefined;
        const reloj = previoMs !== undefined && previoMs > ahoraMs && previoMs <= ahoraMs + MARGEN_RELOJ_MS
          ? previoMs : ahoraMs;
        // H2-3b: la línea del ÚLTIMO ENTRANTE (de la ruta autenticada, nunca del cuerpo). Solo un
        // entrante la escribe: se mueve junto con `ultimoEntranteEn`, porque la ventana de Meta es
        // por par número-cliente. Un saliente (p. ej. un seguimiento por otra línea) no la toca ni
        // la borra. Va en la misma escritura: cero lecturas y cero escrituras extra. Solo si es de
        // dígitos 6 a 25 (lo que las reglas aceptan): un id raro no debe tirar abajo la transacción.
        const campos = {
          ...camposDeConversacionPorMensaje(mensaje, reloj),
          ...(mensaje.direccion === 'entrante' && /^[0-9]{6,25}$/.test(ruta.phoneNumberId) ? { phoneNumberId: ruta.phoneNumberId } : {}),
        };
        const conNombre: Record<string, unknown> = mensaje.nombreContacto && !('nombrePalabras' in campos)
          ? { ...campos, nombrePalabras: FieldValue.delete() } : campos;
        // «ESTE ENTRANTE FUE CALLADO» (14/12/2026, `pausa.ts`): con pausa por persona, el instante de este entrante
        // queda también en `ultimoEntrantePausadoEn`; `enviarComoPersona` salta su bloqueo de 45 s solo si coincide
        // con `ultimoEntranteEn`. La marca se escribe solo si, además, el entrante ANTERIOR no deja una respuesta del
        // asistente en vuelo: (a) no había entrante previo, (b) el previo también fue callado (su marca era igual a su
        // `ultimoEntranteEn`) o (c) pasaron al menos 45 s (`BLOQUEO_DE_CARRERA_MS`) desde el previo. Si no, se borra: el
        // asistente puede estar contestando el primero (A sin pausa, se toma, B se calla) y el bloqueo debe seguir.
        // Todo sale del documento que la transacción ya leyó: 0 lecturas, 0 escrituras y 0 mensajes de más.
        const instante = conNombre['ultimoEntranteEn'];
        if (mensaje.direccion !== 'entrante' || instante === undefined) return conNombre;
        const previoCallado = conversacion.get('ultimoEntrantePausadoEn');
        const sinRespuestaEnVuelo = previoMs === undefined
          || (previoCallado instanceof Timestamp && previoCallado.toMillis() === previoMs)
          || (instante instanceof Timestamp && instante.toMillis() - previoMs >= BLOQUEO_DE_CARRERA_MS);
        return { ...conNombre, ultimoEntrantePausadoEn: pausadaPorPersona && sinRespuestaEnVuelo ? instante : FieldValue.delete() };
      };

      const escribirMensaje = () => tx.create(refConversacion.collection('mensajes').doc(), {
        direccion: mensaje.direccion,
        tipo: mensaje.tipo,
        texto: mensaje.texto,
        ts: tsDelMensaje,
        ...(mensaje.idMeta ? { idMeta: mensaje.idMeta } : {}),
        // `tenantId` es el MISMO que arma la ruta `tenants/${tenantId}/...` de
        // `refConversacion` (sale de la ruta autenticada, nunca del cuerpo): la
        // búsqueda entre comercios se acota por este campo y por el prefijo del
        // camino, y los dos tienen que coincidir. `palabras`, hasta 30, sin texto.
        ...camposDeMensajeIndexado(mensaje.texto, tenantId),
      });

      if (bloqueadoPorContacto) {
        // CONTACTO BLOQUEADO (`core/conversacion/bloquearContacto.ts`): el asistente calla del todo y el mensaje NO
        // CUENTA para el plan. Igual que en un corte aplicado se guarda el mensaje y lo mínimo para listarlo (la
        // persona del comercio tiene que ver que le escribieron), pero NO se toca ningún contador: ni la ventana de
        // 24 h ni el bloque de 25, ni `atencionEstado`, `periodoContado`, métricas, bolsa, corte, aviso de consumo ni
        // seña. No hay conversación que facturar ni respuesta que contar: el flujo no responde (atencion
        // 'bloqueado', aviso vacío). Los salientes de esta conversación (p. ej. un envío ya en curso) siguen su
        // camino normal. Este es el ÚNICO lugar de la ingesta que decide que un entrante no se cuenta.
        tx.set(refConversacion, {
          telefono: mensaje.telefono,
          canal: 'whatsapp',
          ultimoMensaje: mensaje.texto.slice(0, 300),
          ultimoEn: FieldValue.serverTimestamp(),
          ...(mensaje.nombreContacto ? { nombreContacto: mensaje.nombreContacto } : {}),
          ...derivadosDeConversacion(),
          // Aquí no se enciende `noContactar`: solo se acepta quitar `noContactarSinPedido` ante un pedido.
          ...(pidioNoContactar ? camposDelPedido : {}),
          ...camposDeRiesgo,
        }, { merge: true });
        escribirMensaje();
        const sinConteo = {
          ...conteo, atencion: false, bloqueNuevo: false, conversacion: false, esConsulta: false,
          personaNueva: false, interaccion: false,
        };
        // CRM externo: el aviso a la bandeja de salida, en esta misma transacción (solo escribe; con el módulo apagado no hace nada).
        anotarEventosCrmDelTurno(tx, db, {
          tenantId, ficha, rama: 'bloqueado', telefono: mensaje.telefono, direccion: mensaje.direccion, ahoraMs,
          idMeta: mensaje.idMeta, nombreContacto: mensaje.nombreContacto, origenVentana: 'directo', adId: mensaje.adId,
          conversacionNueva: false, conversacionDesdeMs: null, evento: mensaje.evento, pidioNoContactar, aviso: null,
          respuestaCampana: mensaje.respuestaCampana, campanaEnvioId: mensaje.campanaEnvioId, resultadoDeCampana,
        });
        return { atencion, aviso: null, avisoConsumo: null, conteo: sinConteo, servicio, corte, cortado: false, conModalidad,
          pausadaPorPersona, bloqueadoPorContacto: true,
          conversacion: { desdeMs: null, nueva: false } };
      }

      if (cortado) {
        // CORTE APLICADO: se escribe el mensaje y lo mínimo de la conversación
        // para listarla (quién y cuándo), y NINGÚN contador de facturación:
        // ni marcas de ventana, ni métricas, ni aviso. La respuesta a n8n es
        // 200 con `servicio.estado: 'cortado'`; el 409 de esta Function
        // significa «ficha no activa», que es otra cosa.
        tx.set(refConversacion, {
          telefono: mensaje.telefono,
          canal: 'whatsapp',
          ultimoMensaje: mensaje.texto.slice(0, 300),
          ultimoEn: FieldValue.serverTimestamp(),
          ...(mensaje.nombreContacto ? { nombreContacto: mensaje.nombreContacto } : {}),
          // Aunque el corte no cuente nada para la facturación, la persona del
          // negocio sí tiene que ver que le escribieron (no leídos y búsqueda).
          ...derivadosDeConversacion(),
          ...renovacionDeRetomada,
          ...camposDelPase,
          ...(pidioNoContactar ? camposDelPedido : {}), // como en la rama de contacto bloqueado
          ...camposDeRiesgo,
        }, { merge: true });
        escribirMensaje();
        // CRM externo: el aviso a la bandeja de salida, en esta misma transacción (solo escribe; con el módulo apagado no hace nada).
        anotarEventosCrmDelTurno(tx, db, {
          tenantId, ficha, rama: 'cortado', telefono: mensaje.telefono, direccion: mensaje.direccion, ahoraMs,
          idMeta: mensaje.idMeta, nombreContacto: mensaje.nombreContacto, origenVentana: 'directo', adId: mensaje.adId,
          conversacionNueva: false, conversacionDesdeMs: null, evento: mensaje.evento, pidioNoContactar, aviso: null,
          respuestaCampana: mensaje.respuestaCampana, campanaEnvioId: mensaje.campanaEnvioId, resultadoDeCampana,
        });
        return { atencion, aviso: null, avisoConsumo: null, conteo, servicio, corte, cortado: true, conModalidad, pausadaPorPersona, pedidos: null, bloqueadoPorContacto: false, paseNuevo,
          conversacion: { desdeMs: null, nueva: false } };
      }

      // LA BOLSA (§4undecies.3, punto 6): abrir una conversación con las
      // incluidas agotadas descuenta una de la bolsa (o de la de prueba), y si
      // con esta se acaba el saldo, el corte por conversaciones queda anotado
      // desde ya —este mensaje SÍ se atiende—. Solo con modalidad.
      if (conteo.atencion && conModalidad) {
        const consumo = consumoDeConversacion(servicio);
        if (consumo.campoBolsa) {
          tx.set(refCuenta, { [consumo.campoBolsa]: FieldValue.increment(-1) }, { merge: true });
        }
        if (consumo.cortaDespues && corteGuardado?.motivo !== 'sin_conversaciones') {
          tx.set(refCuenta, {
            corte: { motivo: 'sin_conversaciones', desde: Timestamp.fromMillis(ahoraMs), aplicado: aplica,
                     perdidas: 0, mensajesPerdidos: 0 },
          }, { merge: true });
          tx.create(refAuditoria.doc(), {
            accion: aplica ? 'corte_servicio' : 'corte_observado', uid: 'ingesta', en: Timestamp.now(),
            motivo: 'sin_conversaciones', desde: Timestamp.fromMillis(ahoraMs), aplicado: aplica,
          });
          corte.nuevo = true;
          corte.aplicado = aplica;
          corte.motivo = 'sin_conversaciones';
        }
      }

      // LA SEÑA EN CURSO, si este mensaje trae un hecho del flujo (el QR de la
      // seña recién enviado). Va en la misma transacción que el conteo: un QR
      // contado sin solicitud dejaría al paciente mandando un comprobante que
      // nadie lee, y una solicitud sin QR contado sería un mensaje regalado.
      const solicitudPrevia = conversacion.get('solicitud');
      //
      // EL COBRO (regla 2, `cobroVenta.ts`): `solicitudDeCobroTras` se llama en
      // TODO `qr_enviado` —agenda y venta comparten esta solicitud— y en los
      // dos eventos del cobro. `referencia` es el PEDIDO y `monto` su total:
      // con ellos decide si un QR es reenvío o cobro nuevo. Los `cambios` se
      // mezclan DESPUÉS de lo que arma `solicitudTras` (obligación (a)). Con
      // efecto `ignorado` o `sin_id_meta` no se escribe solicitud ni se cuenta
      // el QR. Sin `reglaCobro` y sin restos de regla 2, el resultado es
      // idéntico al de siempre.
      // Con regla 2, una `referencia` vacía o igual al `idMeta` no identifica un
      // pedido (cada reenvío sería un cobro nuevo con plazo nuevo): se trata
      // como `sin_id_meta` y no abre cobro.
      const { solicitud, hayBase, reactivada, cobro, metricas: metricasDeLaSolicitud } = solicitudDelTurno(solicitudPrevia, mensaje, ahoraMs);
      // REACTIVADA (bloque 4): el primer mensaje del paciente dentro de las 24 h
      // de un seguimiento. Se anota en la solicitud y se cuenta en el mes, en
      // la misma transacción que cuenta el mensaje. Cero lecturas extra.

      // EL ORIGEN ES DE LA VENTANA, NO DEL MENSAJE. Al abrirla manda lo que
      // reportó el flujo; después manda lo guardado, porque Meta solo pone
      // `referral` en el PRIMER mensaje. Así un bloque adicional —la respuesta
      // 26, que factura otra conversación— se atribuye a la campaña que trajo
      // la ventana, que es donde de verdad nació el tráfico.
      const origenVentana = conteo.atencion
        ? (mensaje.origen === 'anuncio' ? 'anuncio' : 'directo')
        : (marcas.origen === 'anuncio' ? 'anuncio' : 'directo');

      tx.set(refConversacion, {
        // La marca del estado se escribe con cada mensaje: cuando la ventana se
        // renueva vuelve a `normal` sola, y el próximo umbral vuelve a avisar.
        atencionEstado: atencion.estado,
        telefono: mensaje.telefono,
        canal: 'whatsapp',
        ultimoMensaje: mensaje.texto.slice(0, 300),
        ultimoEn: FieldValue.serverTimestamp(),
        // La ventana de FACTURACIÓN (`atencionDesde`) y la ventana que ve la consola
        // (`ultimoEntranteEn`, `ventanaVenceEn`, al final de este objeto) son cosas
        // distintas: la segunda la mueve cada mensaje del cliente; la primera no.
        // El ancla de facturación se escribe SOLO al abrir una atención. Refrescarla con cada
        // mensaje convertiría la ventana fija en una ventana deslizante, y una
        // conversación activa nunca se renovaría: el cliente que escribe todos
        // los días quedaría contado una sola vez, para siempre.
        ...(conteo.atencion ? { atencionDesde: FieldValue.serverTimestamp() } : {}),
        // Se escribe con el mismo hecho y por el mismo motivo que el ancla.
        ...(conteo.atencion ? { origen: origenVentana } : {}),
        // La campaña, con el mismo hecho y el mismo motivo que `origen`: Meta pone
        // `referral` solo en el primer mensaje. Mismo documento y misma escritura:
        // 0 escrituras nuevas, 0 mensajes.
        // El documento es el mismo en todas las ventanas (`merge: true`): al ABRIR una ventana
        // los campos que no llegan se BORRAN, para que una ventana directa no herede la
        // campaña de la anterior (revisión del PR #1012).
        ...(conteo.atencion ? {
          adId: mensaje.adId ? mensaje.adId : FieldValue.delete(),
          campanaId: mensaje.campanaId ? mensaje.campanaId : FieldValue.delete(),
          campanaPor: mensaje.campanaId && mensaje.campanaPor ? mensaje.campanaPor : FieldValue.delete(),
        } : {}),
        mensajesTotal: FieldValue.increment(1),
        periodoContado: periodo,
        // El contador de respuestas se calcula, no se incrementa: dentro de la
        // transacción el valor leído es el que vale, y así el número guardado y
        // la decisión que se tomó con él no pueden discrepar.
        respuestasDelPeriodo: conteo.respuestasDelPeriodo,
        // Igual que el anterior: calculado dentro de la transacción, no
        // incrementado. Es lo que decide el bloque en el mensaje siguiente.
        mensajesVentana: conteo.mensajesVentana,
        ...(conteo.interaccion ? { periodoInteraccion: periodo } : {}),
        ...(mensaje.nombreContacto ? { nombreContacto: mensaje.nombreContacto } : {}),
        // Una solicitud nueva trae TODOS sus campos (los nulos también): con
        // `merge: true` los mapas se fusionan campo a campo, y un campo que no
        // viniera sobreviviría de la solicitud anterior.
        // Si la solicitud viene de `cambios` PARCIALES del cobro (sin base), y el
        // mensaje reactiva, se escribe también `reactivadaEn`: si no, la marca
        // faltaría y `reactivadas` contaría dos veces.
        ...(solicitud ? { solicitud: !hayBase && reactivada
          ? { ...solicitud, reactivadaEn: Timestamp.fromMillis(ahoraMs) } : solicitud }
          : reactivada ? { solicitud: { reactivadaEn: Timestamp.fromMillis(ahoraMs) } } : {}),
        // NO CONTACTAR (bloque 4): el paciente pidió que no le escriban, o el
        // turno pasó a una persona. Solo se ENCIENDE desde acá; apagarlo es un
        // acto de una persona del negocio, desde la consola.
        ...(mensaje.evento === 'no_contactar' || mensaje.riesgo ? { noContactar: true } : {}),
        // Al lado, `noContactarSinPedido` si consta que el cliente no lo pidió: solo la lee la réplica al CRM.
        ...camposDelPedido,
        // Con la señal de crisis, además, `riesgoEn`: solo se ENCIENDE o se renueva desde acá.
        ...camposDeRiesgo,
        // Derivados de Conversaciones (H1): trozos del teléfono y palabras del
        // nombre siempre; ultimoEntranteEn, ventanaVenceEn, noLeidos y sinLeer
        // SOLO con un entrante. Van al final y no pisan ningún campo de arriba
        // (los nombres no se repiten con los de la facturación). Ver
        // `derivadosDeConversacion` arriba: la dirección ya viene cerrada por
        // `normalizar`, el reloj no retrocede y un nombre sin palabras borra el viejo.
        ...derivadosDeConversacion(),
        ...renovacionDeRetomada,
        // La marca se apaga sola cuando ya no está vigente (24 h desde que se puso), no al abrir una ventana:
        // un pase de hace minutos que nadie atendió sobrevive al cambio de ventana.
        ...(marcaDelPaseVigente ? {} : limpiezaDePase(conversacion)),
        ...camposDelPase,
      }, { merge: true });

      escribirMensaje();

      tx.set(refMetricas, {
        mensajes: FieldValue.increment(1),
        // ENTRANTES POR TIPO (bloque 3, 17/09/2026). `entrantes` ya decía
        // cuántos mensajes mandaron los clientes; no decía DE QUÉ CLASE. La
        // clínica sostiene que en la vida real llegan muchos audios e
        // imágenes, y hasta hoy no había ninguna cifra para confirmarlo o
        // desmentirlo: el flujo contestaba «por ahora atiendo por texto» —un
        // mensaje pagado que no avanza nada— y nadie sabía cuántas veces.
        //
        // Es un MAPA y no siete campos sueltos porque los tipos los fija Meta
        // y pueden crecer: un campo nuevo por tipo obligaría a tocar las
        // reglas, la consola y esta lista cada vez. La clave es el tipo YA
        // NORMALIZADO (`TIPOS`, arriba), así que un tipo desconocido cae en
        // `otro` y nunca siembra una clave arbitraria; las reglas lo vuelven
        // a exigir, porque un límite que solo existe acá no existe.
        //
        // `FieldValue.increment` sobre la clave anidada: con `merge: true` un
        // objeto anidado se fusiona campo por campo, así que esto suma 1 a
        // `entrantesPorTipo.<tipo>` sin pisar los demás tipos y sin una
        // lectura previa. Va en la MISMA transacción que `entrantes`: si uno
        // sube y el otro no, la suma de los tipos deja de dar el total y la
        // consola miente.
        ...(mensaje.direccion === 'entrante'
          ? {
            entrantes: FieldValue.increment(1),
            entrantesPorTipo: { [mensaje.tipo]: FieldValue.increment(1) },
          }
          : {}),
        // Son los números que sostienen la facturación por uso.
        // LOS NOMBRES SON LOS DE LA PAGINA DE PRECIOS, no los de la primera
        // versión de esto, y la diferencia importa porque el cliente lee esa
        // página y después mira esta consola: si los dos números no se llaman
        // igual, la discusión no es sobre la factura sino sobre el vocabulario.
        //
        //   CONVERSACION  = bloque de hasta 25 respuestas del asistente dentro
        //                   de la ventana de 24 h desde el primer mensaje. ES LA
        //                   UNIDAD QUE SE FACTURA. Suma una al abrir la ventana
        //                   y otra por cada bloque de 25 que se excede
        //                   (`RESPUESTAS_POR_CONVERSACION`). Antes se llamaba
        //                   `atenciones` acá adentro.
        //   BLOQUES ADIC. = de esas conversaciones, cuántas vinieron de exceder
        //                   los 25 en una misma ventana. Es lo que le permite al
        //                   comercio ver por qué `conversaciones` es mayor que
        //                   la cantidad de clientes que le escribieron, y a
        //                   NovuChat medir la cola larga que pide `Analisis/16`.
        //   ATENCION      = personas distintas del período. En el código sigue
        //                   siendo `personasAtendidas`, que es más explícito y
        //                   ya tiene datos; el rótulo se traduce en la pantalla.
        //   CIERRE        = cita o pedido concreto. YA NO SE FACTURA: quedó como
        //                   indicador de si el asistente vende o solo responde.
        ...(conteo.personaNueva ? { personasAtendidas: FieldValue.increment(1) } : {}),
        ...(conteo.conversacion ? { conversaciones: FieldValue.increment(1) } : {}),
        ...(conteo.bloqueNuevo ? { bloquesAdicionales: FieldValue.increment(1) } : {}),
        //   POR ANUNCIO   = de esas conversaciones, cuántas nacieron de un
        //                   anuncio de clic a WhatsApp (`ORIGENES`). Es un
        //                   SUBCONJUNTO de `conversaciones`, nunca mayor, y la
        //                   fracción se calcula contra ella: la misma unidad
        //                   que se factura, así que las dos cifras se comparan
        //                   sin traducir nada. Lo que no vino por anuncio no
        //                   necesita su propio contador: es la resta.
        ...(conteo.conversacion && origenVentana === 'anuncio'
          ? { conversacionesPorAnuncio: FieldValue.increment(1) } : {}),
        ...(conteo.interaccion ? { interacciones: FieldValue.increment(1) } : {}),
        //   DERIVADAS      = ventanas que pasaron al operador por uso extendido.
        //   BLOQUEADAS     = ventanas que llegaron al bloqueo. Las dos son la
        //                    cola larga que `Analisis/16` pide medir, ya contada.
        ...(aviso === 'operador' ? { derivadasAOperador: FieldValue.increment(1) } : {}),
        ...(aviso === 'bloqueado' ? { bloqueadas: FieldValue.increment(1) } : {}),
        //   SEÑAS ENVIADAS = QR de seña que salieron. Con `senasCotejadas` y
        //                    `senasVencidas` (que escribe `sena.ts`) es el
        //                    embudo de la reserva con seña.
        //                    Lo decide `solicitudDelTurno` (`metricas`); aquí no se cuenta otra vez.
        ...Object.fromEntries(Object.entries(metricasDeLaSolicitud).map(([k, n]) => [k, FieldValue.increment(n)])),
        //   COBROS (regla 2): los contadores que devuelve `solicitudDeCobroTras`,
        //   en la misma escritura de métricas (0 escrituras extra). Los nombres
        //   son fijos de esa función, nunca del cuerpo.
        ...Object.fromEntries(Object.entries(cobro?.metricas ?? {}).map(([k, n]) => [k, FieldValue.increment(n)])),
        //   REACTIVADAS   = conversaciones en las que el paciente volvió a
        //                   escribir dentro de las 24 h de un seguimiento
        //                   (bloque 4). Con `seguimientos` (que escribe
        //                   `seguimientoEnviado`) es la tasa del recordatorio.
        ...(reactivada ? { reactivadas: FieldValue.increment(1) } : {}),
      }, { merge: true });

      // La marca del aviso y su constancia en la auditoría van en la MISMA
      // transacción que cuenta la conversación: si una se escribe, la otra
      // también. La auditoría la lee el propietario para el historial del
      // comercio; la bitácora recibe el hecho más abajo, como los demás eventos.
      if (avisoConsumo) {
        tx.set(refCuenta, {
          avisoConsumo: { ...avisoConsumo, en: FieldValue.serverTimestamp() },
        }, { merge: true });
        tx.create(db.collection(`tenants/${tenantId}/auditoria`).doc(), {
          accion: 'aviso_consumo', uid: 'ingesta', en: Timestamp.now(), ...avisoConsumo,
        });
      }

      // Para el gancho de Pedidos (PR-4): el efecto del cobro y, solo si la etapa previa era
      // `qr_enviado`, la referencia del QR que quedó atrás. No agrega lecturas ni escrituras.
      const previaEvento = (solicitudPrevia as { etapa?: unknown; evento?: { id?: unknown } | null } | undefined);
      const refAnterior = previaEvento?.etapa === 'qr_enviado' && typeof previaEvento.evento?.id === 'string'
        ? previaEvento.evento.id : undefined;
      const pedidos = { efecto: cobro?.efecto as string | undefined, refAnterior };
      const conversacionDelTurno = conversacionDelMensaje(marcas, conteo, ahoraMs, mensaje.direccion);
      // CRM externo: el aviso a la bandeja de salida, en esta misma transacción (solo escribe; con el módulo apagado no hace nada).
      anotarEventosCrmDelTurno(tx, db, {
        tenantId, ficha, rama: 'contado', telefono: mensaje.telefono, direccion: mensaje.direccion, ahoraMs,
        idMeta: mensaje.idMeta, nombreContacto: mensaje.nombreContacto, origenVentana, adId: mensaje.adId,
        conversacionNueva: conversacionDelTurno.nueva, conversacionDesdeMs: conversacionDelTurno.desdeMs,
        evento: mensaje.evento, pidioNoContactar, aviso,
        respuestaCampana: mensaje.respuestaCampana, campanaEnvioId: mensaje.campanaEnvioId, resultadoDeCampana,
      });
      return { atencion, aviso, avisoConsumo, conteo, servicio, corte, cortado: false, conModalidad, pausadaPorPersona, levantadaEn, marcadaEn, bloqueadoPorContacto: false, pedidos,
        paseNuevo, conversacion: conversacionDelTurno };
    });

    if (clicDeAnuncio !== null) await guardarClicDeAnuncio(db, tenantId, clicDeAnuncio);

    if (mensaje.evento === 'campana_respuesta') {
      // Constancia sin teléfono: qué pasó con la respuesta. Un «no» o un «sí» que no se aplicó (respuesta fuera de la lista, o «sí»
      // sin id válido) no se ignora en silencio.
      const r = resultadoDeCampana as string | null;
      const normal = r === 'baja' || r === 'ya_baja' || r === 'respuesta';
      (normal && mensaje.campanaEnvioId ? logger.info : logger.warn)('ingesta: respuesta a la campaña saliente', {
        tenantId, resultado: r ?? (mensaje.direccion === 'entrante' ? 'sin_aplicar' : 'saliente_ignorado'),
        campanaIdValido: mensaje.campanaEnvioId !== undefined,
      });
    }
    if ('sinConteo' in veredicto) {
      // Sin conteo no hay renglón de «mensaje contado» (ese log es lo que se agrupa para costo), ni bitácora de
      // mensaje, ni gancho de pedidos. Solo queda constancia de que se guardó, sin teléfono ni texto.
      logger.info('ingesta: saliente de imagen sin conteo', { tenantId, flujo: ruta.flujo || 'agendamiento', periodo });
      respuesta.status(200).json({
        atencion: {
          ...veredicto.atencion,
          ventanaVenceEn: veredicto.atencion.ventanaVenceEn === null
            ? null : new Date(veredicto.atencion.ventanaVenceEn).toISOString(),
          conversacionDesde: null, conversacionNueva: false,
        },
        avisarRecepcion: '',
        sinConteo: true,
      });
      return;
    }

    // Lo que viaja a n8n y al registro sobre el prepago: el estado del
    // servicio con el que se juzgó ESTE mensaje. `cortado` = no se atendió;
    // `observado` = debería estar cortado pero se atendió (modo observación, o
    // ventana abierta con `sin_conversaciones`); `operativo` = todo en orden.
    // `disponibles` no va: solo es exacto cuando se leyó el agregado, y el
    // flujo no decide con él.
    const servicio = {
      estado: veredicto.cortado ? 'cortado' as const
        : veredicto.servicio.operativo ? 'operativo' as const : 'observado' as const,
      motivo: veredicto.servicio.motivo,
      fase: veredicto.servicio.fase,
      graciaHasta: veredicto.servicio.graciaHasta === null
        ? null : new Date(veredicto.servicio.graciaHasta).toISOString(),
    };

    // El renglón que permite atribuir tráfico y costo a este comercio. Ver el
    // bloque «REGISTRO DE EJECUCIÓN CON EL COMERCIO ADENTRO», arriba.
    logger.info('ingesta: mensaje contado', {
      evento: EVENTO_INGESTA,
      // A QUIÉN se le atribuye. Es el campo que faltaba.
      tenantId,
      // Un comercio puede tener más de un flujo, y cada flujo tiene su propio
      // número: la franquicia de 1.000 mensajes gratis de Meta es POR NÚMERO,
      // así que el costo se mira por flujo, no solo por comercio.
      flujo: ruta.flujo || 'agendamiento',
      // El mismo corte mensual que usa la facturación (`periodoDe`).
      periodo,
      // 'saliente' es lo que Meta cobra a 0,0113 USD; 'entrante' no.
      direccion: mensaje.direccion,
      tipo: mensaje.tipo,
      telefonoUlt4: ultimos4(mensaje.telefono),
      // Lo que ya se contaba de esta ventana, para no volver a calcularlo al
      // consultar: respuestas del asistente en la ventana vigente, si este
      // mensaje facturó una conversación, y si esa conversación vino de
      // exceder el bloque de 25.
      mensajesVentana: veredicto.conteo.mensajesVentana,
      conversacion: veredicto.conteo.conversacion,
      bloqueNuevo: veredicto.conteo.bloqueNuevo,
      // El estado con el que se juzgó esta consulta: entre los umbrales de
      // operador y bloqueo cada consulta cuesta un mensaje fijo y se factura
      // igual, y eso explica una ventana cara sin ninguna venta.
      atencionEstado: veredicto.atencion.estado,
      // El prepago: si este mensaje se atendió, se cortó, o se habría cortado
      // (modo observación). Es lo que permite mirar un ciclo entero antes de
      // encender el corte.
      // Contacto bloqueado: no se leyó nada del servicio, así que ni el log ni la respuesta lo afirman.
      ...(veredicto.bloqueadoPorContacto ? {} : { servicio: servicio.estado, servicioMotivo: servicio.motivo }),
      // El TAMAÑO del texto, nunca el texto, y solo el del cliente: el de un saliente es contenido que no se reporta.
      ...(mensaje.direccion === 'entrante' ? { tamanoTexto: mensaje.texto.length } : {}),
    });

    await registrar(tenantId, {
      tipo: mensaje.direccion === 'entrante' ? 'mensaje_entrante' : 'mensaje_saliente',
      // Durante un corte aplicado el mensaje queda registrado como RECHAZADO
      // con `codigo: 'cortado'`: es la evidencia de que llegó y no se atendió.
      resultado: veredicto.cortado || veredicto.bloqueadoPorContacto ? 'rechazado' : 'ok',
      ...(veredicto.cortado ? { codigo: 'cortado' } : veredicto.bloqueadoPorContacto ? { codigo: 'bloqueado' } : {}),
      telefono: mensaje.telefono,
      conversacionId: idConversacion,
      // El TAMAÑO del texto, nunca el texto, y solo el del cliente: igual en TODOS los salientes, sin excepciones.
      ...(mensaje.direccion === 'entrante' ? { tamanoTexto: mensaje.texto.length } : {}),
      ...(typeof peticion.body === 'object' && peticion.body !== null
          && typeof (peticion.body as Record<string, unknown>)['latenciaMs'] === 'number'
        ? { latenciaMs: (peticion.body as Record<string, number>)['latenciaMs'] } : {}),
    });
    if ('paseNuevo' in veredicto && veredicto.paseNuevo && !paseSinLinea(veredicto.paseNuevo)) {
      // Una línea por pase: solo la transacción que puso la marca llega aquí.
      await registrar(tenantId, {
        tipo: 'transferencia_humano', resultado: 'ok', canal: 'whatsapp',
        telefono: mensaje.telefono, conversacionId: idConversacion, codigo: veredicto.paseNuevo,
      });
    }
    if (veredicto.corte.nuevo && veredicto.corte.aplicado) {
      // El comercio ve en su bitácora que el asistente dejó de atender, y por
      // qué (`codigo`). Un corte solo observado NO llega acá: para el comercio
      // no existe (queda en la auditoría, que lee NovuChat).
      await registrar(tenantId, {
        tipo: 'corte_servicio', resultado: 'ok', canal: 'sistema',
        codigo: veredicto.corte.motivo ?? undefined,
      });
    }
    if (veredicto.corte.reanudado) {
      await registrar(tenantId, { tipo: 'reanudacion_servicio', resultado: 'ok', canal: 'sistema' });
    }
    if (veredicto.aviso) {
      // Queda en la bitácora del comercio: es el hecho que explica por qué una
      // persona tuvo que tomar la conversación, o por qué un teléfono dejó de
      // recibir respuestas hasta el día siguiente.
      await registrar(tenantId, {
        tipo: veredicto.aviso === 'operador' ? 'derivacion_operador' : 'bloqueo_ventana',
        resultado: 'ok', telefono: mensaje.telefono, conversacionId: idConversacion,
      });
    }
    if (veredicto.avisoConsumo) {
      // Sin teléfono: el aviso es del comercio, no de quien escribió.
      await registrar(tenantId, {
        tipo: 'aviso_consumo', resultado: 'ok', canal: 'sistema',
        detalle: `${veredicto.avisoConsumo.conversaciones}/${veredicto.avisoConsumo.limite}`,
      });
    }

    // EL PEDIDO DE WHATSAPP (PR-4): DESPUÉS de la transacción, solo si el turno se atendió. El gancho
    // nunca lanza ni cambia la respuesta de abajo.
    if (veredicto.pedidos && (mensaje.evento === 'qr_enviado' || mensaje.evento === 'cobro_cancelado'
      || mensaje.evento === 'pedido_sin_cobro')) {
      await despuesDelTurnoPedidos({
        tenantId, ficha, evento: mensaje.evento, efectoDeCobro: veredicto.pedidos.efecto,
        referencia: mensaje.referencia, // Un pedido sin cobro no cierra el pedido de un QR anterior; qr_enviado y cobro_cancelado sí lo usan.
        // Con `aparte: true` tampoco se pasa: el pedido anterior sigue abierto (decisión de Andres del 29/11).
        referenciaAnterior: mensaje.evento === 'pedido_sin_cobro' || mensaje.aparte === true ? undefined : veredicto.pedidos.refAnterior,
        telefono: mensaje.telefono, monto: mensaje.monto,
        lineas: mensaje.lineas, entrega: mensaje.entrega, facturacion: mensaje.facturacion,
        reemplaza: mensaje.reemplaza, nota: mensaje.nota,
      });
    }

    // Antes era un 204 vacío. Ahora viaja el estado de atención, para que un
    // flujo que reporte el entrante ANTES de llamar al modelo pueda decidir con
    // él. El flujo vivo ignora el cuerpo y sigue funcionando igual.
    respuesta.status(200).json({
      atencion: {
        ...conPausa(veredicto.atencion, veredicto.pausadaPorPersona || veredicto.bloqueadoPorContacto),
        ventanaVenceEn: veredicto.atencion.ventanaVenceEn === null
          ? null : new Date(veredicto.atencion.ventanaVenceEn).toISOString(),
        // Conversación a la que pertenece ESTE mensaje, ya aplicado (aditivo; el CRM crea su fila
        // cuando `conversacionNueva` es true). Ver `conversacionDelMensaje`. Solo un ENTRANTE abre
        // ventana; el saliente solo es `true` en la respuesta 26/51/76 (bloque nuevo).
        conversacionDesde: veredicto.conversacion.desdeMs === null
          ? null : isoSinFracciones(veredicto.conversacion.desdeMs),
        conversacionNueva: veredicto.conversacion.nueva,
      },
      // Con la pausa de una persona (H2-2) el aviso va vacío y se agrega `pausadoPorPersona`;
      // sin pausa, las claves son las de siempre.
      avisarRecepcion: veredicto.pausadaPorPersona || veredicto.bloqueadoPorContacto ? '' : veredicto.aviso,
      ...(veredicto.pausadaPorPersona ? { pausadoPorPersona: true } : {}),
      // Solo si una persona devolvió la conversación después de la marca (28/12/2026); lo lee `core/conversacion/revision-de-texto.js`.
      ...(veredicto.levantadaEn ? { proteccionLevantadaEn: new Date(veredicto.levantadaEn).toISOString() } : {}),
      ...(veredicto.marcadaEn ? { proteccionMarcadaEn: new Date(veredicto.marcadaEn).toISOString() } : {}),
      // Contacto bloqueado (31/10/2026): silencio total. Solo la clave se agrega, y solo con bloqueo.
      ...(veredicto.bloqueadoPorContacto ? { bloqueadoPorContacto: true } : {}),
      // PR-B (E1): lo que la ingesta decidió de la respuesta a la campaña. Solo con `campana_respuesta` entrante; sin él, la respuesta
      // es la de siempre. El flujo manda `campanaNo` («no le enviaremos más») solo si el resultado es `baja` o `ya_baja`.
      ...(mensaje.evento === 'campana_respuesta' && mensaje.direccion === 'entrante'
        ? { campanaSaliente: { resultado: (resultadoDeCampana as string | null) ?? 'no_aplica' } } : {}),
      // El prepago (bloque A-0): `cortado` si este mensaje no se atendió. El
      // flujo vivo ignora el cuerpo; el corte real entra por el 409 de
      // `configuracionFlujo`, que los tres flujos ya obedecen. SOLO con
      // modalidad: para una demostración, y para los comercios de hoy, la
      // respuesta es byte a byte la de siempre (lo exigen `aviso-consumo` y
      // `entrantes-por-tipo`, y es la negativa de este bloque).
      ...(veredicto.conModalidad && !veredicto.bloqueadoPorContacto ? { servicio } : {}),
    });
  },
);

/**
 * ===========================================================================
 * CONFIGURACIÓN DEL COMERCIO PARA n8n, RESUELTA POR NÚMERO
 * ===========================================================================
 *
 * Es lo que reemplaza a los valores escritos a mano en el nodo `Config del
 * negocio`. n8n llama acá al empezar cada turno con el `phone_number_id` que
 * viene en el webhook, y recibe con qué comercio está hablando, con qué flujo y
 * con qué datos.
 *
 * TRES COSAS QUE CONVIENE ENTENDER:
 *
 * 1. LA RESPUESTA VIENE ROTULADA. `instruccionesExtra` va en su propia clave,
 *    separada del resto, para que el flujo la inserte en una sección delimitada
 *    del prompt marcada como DATO DEL NEGOCIO. Nunca concatenada por delante de
 *    las reglas de comportamiento del agente. Sin esa separación, lo que un
 *    comercio escribe en el panel se convierte en instrucciones para el modelo
 *    (inyección de segundo orden; ver SEGURIDAD.md §3).
 *
 * 2. EL ESTADO VIAJA EN CADA RESPUESTA. Si el comercio no está activo se
 *    devuelve 409 con el estado y un `mensajeCortesia` NEUTRO. n8n debe enviar
 *    ese texto y cortar el turno. **PROHIBIDO revelarle al cliente final que el
 *    comercio debe dinero**: quien escribe por WhatsApp es un tercero que no
 *    tiene nada que ver con la relación comercial, y enterarlo dañaría al
 *    comercio y a NovuChat por igual.
 *
 * 3. n8n NO DEBE CACHEAR ESTO MÁS DE 60 SEGUNDOS. La suspensión es una palanca
 *    comercial y tiene que surtir efecto ya. Un caché largo la vuelve inútil.
 */
/**
 * Registro estructurado de lo anómalo del estado de la conversación: una sesión `corrupta`
 * (puede venir en cualquier acción), un `datos_invalidos` o un fallo del servidor. Nunca lleva el
 * teléfono ni el cuerpo: solo el comercio, la acción y el resultado.
 */
function registrarAnomaliaDeSesion(
  tenantId: string, accion: string, status: number, json: Record<string, unknown>,
): void {
  const conv = json['conversacion'] as { corrupta?: unknown } | undefined;
  const corrupta = conv?.corrupta === true;
  const invalidos = json['resultado'] === 'datos_invalidos';
  if (!corrupta && !invalidos && status < 500) return;
  logger.warn('configuracionFlujo: estado de la conversacion anomalo', {
    evento: EVENTO_CONFIGURACION, tenantId, accion, status,
    resultado: typeof json['resultado'] === 'string' ? json['resultado'] : null, corrupta,
  });
}

export const TOPE_NUMERO_PUBLICO_MS = 1500;

/**
 * Fija `rutasWhatsApp/<phoneNumberId>.numeroPublico` con el número que Meta informa para la línea
 * (`lineaVisible = {id, numero}` en el cuerpo). Solo si la ruta autenticada no lo tiene, el `id` coincide con
 * la cabecera firmada y el número cumple las reglas del script de fijado a mano. La transacción RELEE la ruta
 * y escribe solo si sigue sin campo, es del mismo comercio y no fue quitado a mano. Todo en try/catch: un
 * fallo se registra y el turno sigue igual.
 */
export async function fijarNumeroPublicoDesdeMeta(
  ruta: { phoneNumberId: string; tenantId: string; tieneNumeroPublico: boolean; numeroPublicoAutoApagado: boolean },
  lineaVisible: unknown,
): Promise<void> {
  try {
    // ATAJO: con el campo (cualquier valor) o con la marca de «quitado a mano», ni siquiera se abre la
    // transacción. Sale del documento que la autenticación ya leyó: 0 lecturas y 0 escrituras por mensaje.
    if (ruta.tieneNumeroPublico || ruta.numeroPublicoAutoApagado) return;
    if (typeof lineaVisible !== 'object' || lineaVisible === null) return;
    const { id, numero } = lineaVisible as Record<string, unknown>;
    if (typeof id !== 'string' || id !== ruta.phoneNumberId) return;
    const publico = numeroPublicoDesdeMeta(numero);
    if (publico === '') return;

    const db = getFirestore();
    const refRuta = db.doc(`rutasWhatsApp/${ruta.phoneNumberId}`);
    const transaccion = db.runTransaction(async (tx) => {
      const actual = await tx.get(refRuta);
      if (!actual.exists) return;
      if (actual.get('tenantId') !== ruta.tenantId) return;
      if (actual.get('numeroPublico') !== undefined) return;
      if (actual.get('numeroPublicoAuto') === false) return;
      // `actualizadoPor` es el sello del ÚLTIMO que escribió la ruta: se sobrescribe a propósito (igual que
      // en el script); el autor de cada cambio queda en `tenants/{t}/auditoria`, que es el historial.
      tx.update(refRuta, {
        numeroPublico: publico,
        actualizadoPor: 'meta:ingesta',
        actualizadoEn: Timestamp.now(),
      });
      tx.create(db.collection(`tenants/${ruta.tenantId}/auditoria`).doc(), {
        accion: 'fijar_numero_publico_auto', uid: 'ingesta', origen: 'ingesta',
        en: Timestamp.now(), phoneNumberId: `…${ruta.phoneNumberId.slice(-4)}`,
        despues: `…${publico.slice(-4)}`,
      });
    }).catch((e: unknown) => {
      // La falla se registra UNA vez, aquí; la promesa que se espera nunca rechaza (tampoco si vence el tope).
      logger.warn('configuracionFlujo: no se pudo fijar el numero publico', {
        error: e instanceof Error ? e.message : String(e),
      });
    });
    // TOPE DE ESPERA: el turno no espera más de 1,5 s. Si vence, el turno sigue y la escritura no se cancela.
    let reloj: ReturnType<typeof setTimeout> | undefined;
    const tope = new Promise<void>((resolver) => { reloj = setTimeout(resolver, TOPE_NUMERO_PUBLICO_MS); });
    try { await Promise.race([transaccion, tope]); } finally { clearTimeout(reloj); }
  } catch (e) {
    logger.warn('configuracionFlujo: no se pudo fijar el numero publico', {
      error: e instanceof Error ? e.message : String(e),
    });
  }
}

export const configuracionFlujo = onRequest(
  {
    region: REGION,
    secrets: Object.values(SECRETOS_POR_ALIAS),
    cors: false,
    maxInstances: 10,
    // UNA INSTANCIA SIEMPRE DESPIERTA (decisión de Andres, 15/09/2026). Sin ella,
    // el primer mensaje después de un rato sin tráfico esperaba el arranque en
    // frío de esta Function y de la otra que el flujo llama en serie
    // (`configuracionFlujo` → `ingesta`): 8 a 12 s de los ~20 que tardaba la
    // primera respuesta. Costo medido en el catálogo de Google (us-east1,
    // facturación por pedido, instancia mínima inactiva): 2,5e-6 USD por
    // vCPU·s y por GiB·s → ~8,1 USD al mes por Function con 1 vCPU y 256 MiB,
    // compartidos por todos los comercios. `pruebas/instancias-minimas.test.ts`
    // impide que se pierda sin querer.
    minInstances: INSTANCIAS_MINIMAS,
  },
  async (peticion, respuesta) => {
    if (peticion.method !== 'POST') { respuesta.status(405).send('metodo'); return; }

    const ruta = await rutaAutenticada(peticion);
    if (!ruta) { respuesta.status(401).send('no autorizado'); return; }
    if (!ID_TENANT.test(ruta.tenantId)) {
      respuesta.status(404).send('numero no asignado'); return;
    }

    // TOPE DE LA RAMA `rafaga` (`core/conversacion/rafaga.ts`): por comercio+teléfono y por comercio, en
    // memoria, antes de leer la ficha y antes de cualquier consulta de mensajes. Orden: firma (401, no gasta
    // cupo) -> forma del pedido (400, no gasta cupo) -> cupo (429). La ruta autenticada ya costó UNA lectura
    // (`rutasWhatsApp`), y no se puede evitar: el `tenantId` sale de ahí. Una llamada de más responde 429 y
    // no lee nada más.
    const cuerpoTope = (typeof peticion.body === 'object' && peticion.body !== null ? peticion.body : {}) as Record<string, unknown>;
    if (cuerpoTope['rafaga'] !== undefined) {
      const telCrudo = cuerpoTope['telefono'];
      const telTope = typeof telCrudo === 'string' && /^[0-9]{8,15}$/.test(telCrudo.trim()) ? telCrudo.trim() : null;
      if (cuerpoTope['sesion'] !== undefined) { respuesta.status(400).json({ error: 'rafaga_con_sesion' }); return; }
      const forma = validarRafaga(cuerpoTope['rafaga'], telTope);
      if (!forma.ok) { respuesta.status(forma.status).json({ error: forma.error }); return; }
      if (!tomarCupoDeRafaga(ruta.tenantId, telTope, Date.now())) {
        respuesta.status(429).json({ error: 'rafaga_tope' }); return;
      }
    }

    // `flujo` cae en `agendamiento` si la ruta no lo trae. Es el vertical que ya
    // tenían las rutas viejas, escritas antes de que hubiera un segundo: dejarlo
    // vacío haría que el comercio no recibiera NINGUNA configuración de vertical
    // y el flujo se quedaría sin datos sin decir por qué.
    const phoneNumberId = ruta.phoneNumberId;
    const { estado: estadoDeLaFicha, ficha: fichaDelComercio } = await estadoDelComercio(ruta.tenantId);
    const comercio = {
      tenantId: ruta.tenantId,
      flujo: ruta.flujo || 'agendamiento',
      estado: estadoDeLaFicha,
      // La ficha del tenant, leida una sola vez junto con el estado. F3b-2b..2e la pasan a `modulosDelTurno`.
      ficha: fichaDelComercio,
    };

    const db = getFirestore();

    // EL TELÉFONO DEL CLIENTE ES OPCIONAL, y con él viaja el estado de atención
    // del teléfono (`atencion`): cuántas respuestas lleva en la ventana, en qué
    // bloque va y si el flujo tiene que pasar al operador o callar. El flujo lo
    // manda en el cuerpo (`telefono`); sin él, la respuesta es la de siempre y
    // el flujo no puede aplicar los umbrales, que es exactamente el estado de
    // un flujo viejo.
    const cuerpo = (typeof peticion.body === 'object' && peticion.body !== null
      ? peticion.body : {}) as Record<string, unknown>;
    const telefonoCrudo = typeof cuerpo['telefono'] === 'string' ? cuerpo['telefono'].trim() : '';
    const telefono = /^[0-9]{8,15}$/.test(telefonoCrudo) ? telefonoCrudo : null;

    // NÚMERO PÚBLICO DESDE META (27/11/2026): la primera vez que llega un mensaje verificado a una línea
    // sin `numeroPublico`, se fija con el que Meta informa. Una sola vez por línea; nunca pisa uno fijado ni
    // uno quitado a mano (`numeroPublicoAuto: false`). Nunca cambia la respuesta del turno.
    // Con `rafaga` se ignora `lineaVisible`: esa rama es de solo lectura.
    if (cuerpo['rafaga'] === undefined) await fijarNumeroPublicoDesdeMeta(ruta, cuerpo['lineaVisible']);

    // RÁFAGA DE MENSAJES (`core/conversacion/rafaga.ts`, `docs/arquitectura/rafagas.md`): el flujo pregunta
    // cuáles son los últimos entrantes de ESTE teléfono para decidir si responde o calla. Corta antes de
    // leer config o negocio. Lecturas por consulta, TODAS (`MAX_LECTURAS` = 12): la ruta (1) + la ficha (1) +
    // mi documento (hasta 2 con un reintento de Meta) + hasta 5 anteriores + hasta 3 posteriores. Cero escrituras (`lineaVisible` se ignora en esta rama). Con `sesion` a la vez es un pedido mal formado.
    if (cuerpo['rafaga'] !== undefined) {
      if (cuerpo['sesion'] !== undefined) { respuesta.status(400).json({ error: 'rafaga_con_sesion' }); return; }
      const vr = validarRafaga(cuerpo['rafaga'], telefono);
      if (!vr.ok) { respuesta.status(vr.status).json({ error: vr.error }); return; }
      if (comercio.estado !== 'activo') { respuesta.status(409).json({ estado: comercio.estado }); return; }
      try {
        const leida = await leerRafaga(db, comercio.tenantId, telefono as string, vr.idMeta);
        respuesta.status(200).json({ rafaga: leida });
      } catch {
        // Sin teléfono ni ruta en el registro: solo el comercio y la acción. El flujo falla abierto.
        logger.warn('configuracionFlujo: lectura de rafaga fallida', {
          evento: EVENTO_CONFIGURACION, tenantId: comercio.tenantId, accion: 'rafaga',
        });
        respuesta.status(500).json({ error: 'rafaga_lectura' });
      }
      return;
    }

    // `config/negocio` se lee ANTES de decidir el 409: la cortesía lleva el
    // teléfono de recepción del comercio (`Analisis/36` §3.2), también cuando
    // el comercio está suspendido.
    const config = await db.doc(`tenants/${comercio.tenantId}/config/negocio`).get();
    const negocio = (config.data() ?? {}) as Record<string, unknown>;
    const cortesia = mensajeCortesia(negocio['numeroRecepcion']);

    if (comercio.estado !== 'activo') {
      respuesta.status(409).json({
        estado: comercio.estado,
        // Texto neutro. No menciona pagos, deudas ni suspensiones.
        mensajeCortesia: cortesia,
      });
      return;
    }

    // EL ESTADO DE LA CONVERSACIÓN ENTRE TURNOS (F3b, `docs/arquitectura/estado-de-conversacion.md`).
    // Solo si el cuerpo trae `sesion`; sin ella nada de esto corre y la respuesta es la de siempre.
    // La clave de aislamiento es `tenantId` + `phoneNumberId` de la ruta autenticada: nada del
    // cuerpo elige tenant. Se valida acá, antes de leer nada más, para que un cuerpo inválido sea 400.
    // `comprometer` y `asentar` responden por este camino corto; `leer` sigue más abajo y agrega
    // `conversacion` y `visto` a la respuesta. Este camino no escribe en `conversaciones/*` ni en
    // `metricas/*` (de ahí sale el conteo facturado): 0 mensajes por conversación.
    const pideSesion = cuerpo['sesion'] !== undefined;
    let accionSesion: string | null = null;
    if (pideSesion) {
      const v = validarSesion(cuerpo['sesion'], telefono);
      if (!v.ok) { respuesta.status(v.status).json({ error: v.error }); return; }
      accionSesion = v.peticion.accion;
      if (accionSesion !== 'leer') {
        const rutaSesion = { tenantId: comercio.tenantId, phoneNumberId, flujo: comercio.flujo };
        const resultado = await atenderSesion(db, rutaSesion, { ...cuerpo, telefono }, Date.now());
        registrarAnomaliaDeSesion(comercio.tenantId, accionSesion, resultado.status, resultado.json);
        respuesta.status(resultado.status).json(resultado.json);
        return;
      }
    }

    // Lecturas en paralelo. n8n resuelve «quién atiende una limpieza
    // facial» EN MEMORIA sobre estas listas, sin consultas adicionales: son
    // colecciones chicas (200 servicios, 50 funcionarios como tope) y traerlas
    // enteras cuesta menos que cualquier consulta con índice por servicio.
    // Documento específico del vertical, si le corresponde uno. Un comercio de
    // gastronomía no lee configuración de agenda y viceversa: no hace falta
    // filtrar después porque directamente no se pide.
    const docVertical = documentoDeVertical(comercio.flujo);
    const ahoraMs = Date.now();

    const [catalogo, funcionarios, especifica, rotulos, docConversacion, cuenta, metricas, plataformaPrepago, campanas, configCrm, configRespuestaLibre, datosEnVivo] =
      await Promise.all([
        db.collection(`tenants/${comercio.tenantId}/catalogo`)
          .where('activo', '==', true).limit(200).get(),
        db.collection(`tenants/${comercio.tenantId}/funcionarios`)
          .where('activo', '==', true).limit(50).get(),
        docVertical
          ? db.doc(`tenants/${comercio.tenantId}/config/${docVertical}`).get()
          : Promise.resolve(null),
        // Rótulos del cobro simulado: los mismos para TODOS los comercios.
        comercio.flujo === 'venta'
          ? db.doc('plataforma/cobroSimulado').get()
          : Promise.resolve(null),
        // Solo con teléfono hay conversación que mirar.
        telefono
          ? db.doc(`tenants/${comercio.tenantId}/conversaciones/wa_${telefono}`).get()
          : Promise.resolve(null),
        // LA CUENTA, EL AGREGADO DEL MES Y LA BANDERA DEL PREPAGO SE LEEN SIEMPRE
        // (bloque A-0): el corte por falta de pago o de conversaciones se decide
        // acá, ANTES del modelo, con o sin teléfono. La cuenta trae además los
        // umbrales del comercio; sin ella rigen los de respaldo.
        db.doc(`tenants/${comercio.tenantId}/cuenta/estado`).get(),
        db.doc(`tenants/${comercio.tenantId}/metricas/${periodoDe(ahoraMs)}`).get(),
        db.doc('plataforma/prepago').get(),
        // LAS CAMPAÑAS (24/09/2026): capa común, un documento por comercio.
        // Solo se usan las `vigentes` (las aprobó `verificarCampanas`).
        db.doc(`tenants/${comercio.tenantId}/config/campanas`).get(),
        // EL INTERRUPTOR DEL miniCRM (PR-B3): `config/crm.activo`. Una lectura por turno; el flujo
        // que lleva la rama lo lee en «Prospecto para la planilla», los demás ignoran la clave.
        db.doc(`tenants/${comercio.tenantId}/config/crm`).get(),
        // LA RESPUESTA LIBRE (PR B / P2): `config/respuestaLibre`, solo del servidor. +1 lectura por turno.
        db.doc(`tenants/${comercio.tenantId}/config/respuestaLibre`).get(),
        // DATOS DEL ASISTENTE EN VIVO (vía sin PR): +1 lectura solo con `datosAsistente.activo` en la ficha; apagado, ninguna.
        datosDelAsistenteParaElFlujo(db, comercio.tenantId, comercio.ficha, telefono),
      ]);

    // LOS ANUNCIOS COMO DATO DEL TENANT (PR-1 de Campañas): las campañas vigentes
    // que traen titulares, con el producto y su precio leídos del catálogo activo
    // que este turno YA trajo (cero lecturas nuevas). El tenant sale de la ruta
    // autenticada. Va en la respuesta solo si hay alguno: un comercio sin anuncios
    // recibe la respuesta de siempre, byte a byte (`despacho-sesion.test.ts`).
    // Lo que el modelo lee del catálogo: sin los nombres que son órdenes (`nombreSeguro.ts`).
    const catalogoFiltrado = catalogoParaElModelo(catalogo.docs);
    // -------------------------------------------------------------------------
    // EL CORTE DEL PREPAGO REUTILIZA EL 409 (`DISENO.md` §4undecies.3). Los tres
    // flujos ya tratan un 409 de acá como «no operativo» y mandan la cortesía
    // sin llamar al modelo: cero cambios en `Flujos/`, cero mensajes nuevos.
    // Se corta SOLO si la bandera del modo observación está encendida
    // (`corteAplicable`): apagada, se responde 200 y la ingesta observa. Una
    // demostración nunca llega al 409. Y `sin_conversaciones` no corta una
    // ventana ya abierta: esa conversación ya se pagó, se atiende hasta el
    // final. El 409 no toca `atencion.estado`: el corte entra por «¿Comercio
    // operativo?», que en los flujos está antes.
    // -------------------------------------------------------------------------
    const cuentaCruda = (cuenta.data() ?? {}) as CuentaCruda;
    const servicio = estadoDeServicio(cuentaCruda, consumidasDe(metricas.data()), ahoraMs);
    const corteAplica = corteAplicable(cuentaCruda, plataformaPrepago.data());
    // SIN TELÉFONO NO SE SABE SI LA VENTANA ESTÁ ABIERTA, y `sin_conversaciones`
    // no corta una ventana abierta: se falla hacia atender. El corte a los
    // teléfonos nuevos sigue entrando por la ingesta y por las peticiones con
    // teléfono; por eso encender la bandera exige que todos los flujos
    // publicados manden `telefono` (ESTADO.md, 20/09). `sin_pago` corta igual.
    const ventanaAbierta = telefono === null || (docConversacion !== null
      && !ventanaVencida((docConversacion.data() ?? {}) as MarcasDeConteo, ahoraMs));
    if (!servicio.operativo && corteAplica
        && !(servicio.motivo === 'sin_conversaciones' && ventanaAbierta)) {
      logger.info('configuracionFlujo: turno cortado por prepago', {
        evento: EVENTO_CONFIGURACION, tenantId: comercio.tenantId, flujo: comercio.flujo,
        estadoComercio: comercio.estado, telefonoUlt4: telefono ? ultimos4(telefono) : null,
        servicio: 'cortado', servicioMotivo: servicio.motivo,
      });
      respuesta.status(409).json({ estado: servicio.motivo, mensajeCortesia: cortesia });
      return;
    }

    // TÉRMINOS DE PRODUCTO REGISTRADOS Y LO VIGENTE REVALIDADO (ver `vigentesParaElPrompt`). Va DESPUÉS del
    // corte del prepago: un turno cortado no lee nada. Una lectura como máximo, ninguna sin «prompt».
    const vigentesCrudas = campanas.exists ? campanas.get('vigentes') : [];
    const vigentesDelTurno = await vigentesParaElPrompt(db, comercio.tenantId, {
      nombresDeCatalogo: catalogoFiltrado.docs.map((d) => String(d.data()['nombre'] ?? '')),
      instrucciones: typeof negocio['instruccionesVigentes'] === 'string' ? negocio['instruccionesVigentes'] : '',
      campanas: vigentesCrudas,
    });
    const terminosDelTurno = vigentesDelTurno.terminos;
    const cita = (t: string): string => citarTerminos(t, terminosDelTurno);
    // El catálogo como lo ve el modelo, con el término citado por el sistema en el nombre. Sin términos,
    // son los mismos documentos de siempre.
    const catalogoPrompt = { docs: terminosDelTurno.length === 0 ? catalogoFiltrado.docs : catalogoFiltrado.docs.map((d) => {
      const datos = d.data();
      return { id: d.id, data: (): Record<string, unknown> => ({ ...datos, nombre: cita(String(datos['nombre'] ?? '')) }) };
    }) };
    // El catálogo activo que el turno YA trajo, como lo ve un gancho: nombre (citado), precio y, si lleva
    // control de existencias, `agotado`. Lo calcula el gancho de Inventario (F3b-2c) y corre SIEMPRE:
    // hoy `agotado` sale en el catálogo de todo flujo, no solo en el de venta, y no se pierde. Campañas
    // no depende de Inventario: recibe el dato ya puesto. Cero lecturas nuevas.
    const agotadosDelTurno = (alTurnoInventario({
      tenantId: comercio.tenantId, flujo: comercio.flujo, telefono, ahoraMs, negocio: {}, cuenta: null,
      especifica: undefined, vigentesDeCampanas: undefined, solicitud: undefined, cobroRealActivo: false,
      moneda: '', urlDelQr: () => '', citar: (t) => t,
      catalogo: catalogoPrompt.docs.map((d) => ({ id: d.id, datos: d.data() })),
    })['agotados'] ?? {}) as Record<string, boolean>;
    const catalogoDelTurno = catalogoPrompt.docs.map((d) => {
      const datos = d.data();
      const agotado = agotadosDelTurno[d.id];
      return { id: d.id, datos: { nombre: datos['nombre'], precio: datos['precio'],
        ...(agotado !== undefined ? { agotado } : {}) } };
    });

    // EL ESTADO DE ATENCIÓN DEL TELÉFONO, si vino. Se calcula con la misma
    // función que la ingesta, sobre lo que la ingesta dejó guardado con el
    // último saliente. `avisarRecepcion` se deduce de la marca que la ingesta
    // anota con cada mensaje: como el flujo reporta el entrante en este mismo
    // turno, la marca queda actualizada para el siguiente y no se avisa dos
    // veces. La decisión de callar o de pasar al operador se toma ACÁ, antes
    // del modelo: un saliente ya enviado no se puede rechazar.
    const atencion = telefono && docConversacion
      ? (() => {
          const marcas = (docConversacion.data() ?? {}) as Record<string, unknown>;
          const estado = estadoDeAtencion(marcas, umbralesDeAtencion(cuenta?.data()), Date.now());
          // LA PAUSA POR PERSONA (H2-2): misma regla que la ingesta. Lectura pura, sin persistir
          // (el vencimiento lo escribe la ingesta con el siguiente entrante). Con pausa,
          // 'bloqueado' y aviso vacío; `atencionEstado` del documento no se toca.
          // CONTACTO BLOQUEADO (31/10/2026): misma compuerta, silencio total (aviso vacío). Manda sobre la pausa:
          // con ambos, la respuesta lleva solo `bloqueadoPorContacto`.
          const bloqueada = estaBloqueada(marcas['bloqueada']);
          const pausada = !bloqueada && decidirPausa(marcas['turno'], marcas['ultimoEntranteEn'], ahoraMs, inactividadMsDeFicha(fichaDelComercio)).pausada;
          return {
            ...conPausa(estado, pausada || bloqueada),
            ventanaVenceEn: estado.ventanaVenceEn === null
              ? null : new Date(estado.ventanaVenceEn).toISOString(),
            avisarRecepcion: pausada || bloqueada ? '' : avisoDeTransicion(marcas['atencionEstado'], estado.estado),
            ...(pausada ? { pausadoPorPersona: true } : {}),
            ...(bloqueada ? { bloqueadoPorContacto: true } : {}),
          };
        })()
      : null;

    // `leer` de la sesión: DESPUÉS de la pausa y la atención y ANTES del enlace del catálogo (que
    // escribe una ficha: un 503 de la sesión no debe dejarla hecha), y solo si vino `sesion`. Un 503 o un
    // 500 se devuelven tal cual (el flujo los trata como falla y responde genérico con botón).
    let sesionLeida: Record<string, unknown> = {};
    if (pideSesion) {
      const leida = await atenderSesion(db, { tenantId: comercio.tenantId, phoneNumberId, flujo: comercio.flujo },
        { ...cuerpo, telefono }, Date.now());
      registrarAnomaliaDeSesion(comercio.tenantId, 'leer', leida.status, leida.json);
      if (leida.status !== 200) { respuesta.status(leida.status).json(leida.json); return; }
      sesionLeida = { conversacion: leida.json['conversacion'], visto: leida.json['visto'] };
    }

    const catalogoWebActivo = negocio['catalogoWebActivo'] === true;
    // Se calcula una sola vez: decide qué se manda al prompt y, además, se
    // registra (un catálogo resumido cambia cómo conversa el asistente, y por
    // lo tanto cuántos mensajes hace falta para cerrar).
    //
    // `catalogoCompleto` (03/10/2026, piloto Q'Taco): un flujo que NECESITA la
    // carta entera aunque el catálogo web esté encendido —«Venta mínima v0»
    // calcula el total del pedido en código desde la carta completa— la pide en
    // el cuerpo con `catalogoCompleto: true`. Tres candados:
    //   - booleano ESTRICTO: el texto «true», 1 o cualquier otra cosa no vale;
    //   - solo para el flujo `venta` de la RUTA autenticada (nunca del cuerpo):
    //     en cualquier otro flujo la bandera se ignora;
    //   - quien no la manda (el Demo B) conserva el resumen, con el mismo umbral.
    // El comercio suspendido o cortado ya salió con 409 más arriba: la bandera
    // no llega a evaluarse para ellos.
    const catalogoCompletoPedido = cuerpo['catalogoCompleto'] === true && comercio.flujo === 'venta';
    const catalogoResumido = catalogoWebActivo && !catalogoCompletoPedido
      && catalogo.size > UMBRAL_CATALOGO_AL_PROMPT;

    // EL ENLACE DE LA CARTA, con la misma bandera (03/10/2026). «Venta mínima»
    // no tiene un nodo que llame a `enlaceCatalogo`: ya llama acá en cada turno,
    // así que el enlace de ESTA conversación viaja en `catalogoWeb.enlace`. Es
    // el mismo mientras la ficha sirva (no una ficha por mensaje) y sale solo
    // con teléfono, catálogo web encendido, flujo `venta` y al menos un ítem con
    // precio. Cualquier error o límite deja la respuesta sin `enlace` y el turno
    // sigue: el flujo cae a la carta en texto. Es una capacidad: el registro lleva
    // solo los últimos cuatro caracteres de la ficha, nunca la URL.
    const enlaceDelTurno = catalogoCompletoPedido && catalogoWebActivo
      ? await enlaceDeLaCartaDelTurno({
          ruta: { tenantId: comercio.tenantId, phoneNumberId, flujo: comercio.flujo, estado: ruta.estado },
          telefono, catalogoWebActivo, catalogo: catalogo.docs as { data(): Record<string, unknown> }[],
        })
      : null;
    const enlaceDeLaCarta = enlaceDelTurno?.enlace ?? null;
    // Por qué NO hubo enlace, para el registro: sin esta señal, un `SITIO_PUBLICO`
    // ausente en producción dejaría de dar enlaces sin que nadie lo note.
    const motivoSinEnlace: string | null = enlaceDelTurno?.motivo ?? null;
    if (enlaceDelTurno?.motivo === 'error') {
      logger.warn('configuracionFlujo: sin enlace del catálogo web', {
        evento: EVENTO_CONFIGURACION, tenantId: comercio.tenantId,
        telefonoUlt4: telefono ? ultimos4(telefono) : null,
        codigo: enlaceDelTurno.codigoDeError ?? null,
      });
    }
    const cobroReal = especifica?.get('cobroReal') as Record<string, unknown> | undefined;
    // Encendido Y con código: si falta cualquiera de los dos, se cobra simulado.
    // Un comercio a medio configurar tiene que quedar en el camino que no mueve
    // dinero, nunca en el que sí.
    const cobroRealActivo = cobroReal?.['activo'] === true
      && String(cobroReal?.['ficha'] ?? '') !== ''
      && String(cobroReal?.['cargaUtil'] ?? '') !== '';

    // --- CAMPOS DERIVADOS -------------------------------------------------
    // Se calculan acá y NUNCA se leen de la configuración, aunque aparecieran.
    // Las reglas ya impiden guardarlos; esto es la segunda barrera sobre el
    // vector más serio: un comercio que se fija `estadoComercio: 'activo'` y
    // sigue siendo atendido después de que lo suspendieron.
    const derivados = {
      estadoComercio: comercio.estado,          // de la ficha del tenant
      phoneNumberId,                            // del número que validó la firma
      horarioAtencion: horarioAtencion(negocio['horarios']),
      datosQueNoTenemos: datosQueNoTenemos(negocio),
    };

    // --- TEXTO LIBRE, ROTULADO --------------------------------------------
    // Sale en su propia sección para que el flujo lo inserte delimitado y
    // marcado como DATO DEL NEGOCIO. Nunca por delante de las reglas de
    // comportamiento del agente.
    const datosDelNegocio: Record<string, unknown> = {};
    for (const clave of CAMPOS_LIBRES_AL_PROMPT) {
      if (negocio[clave] !== undefined) datosDelNegocio[clave] = negocio[clave];
    }
    datosDelNegocio['datosQueNoTenemos'] = derivados.datosQueNoTenemos;
    // EL ENLACE DE GOOGLE MAPS es un dato del negocio, pero NO texto libre: el
    // asistente lo reenvía tal cual al cliente, así que solo viaja si es de un
    // dominio de mapas (segunda barrera; la primera son las reglas). Sin
    // enlace válido el campo no va, y el flujo da la dirección sola. Va en el
    // MISMO mensaje que la confirmación: cero mensajes nuevos (Analisis/34 §2).
    const direccionMaps = enlaceDeMapaValido(negocio['direccionMaps']);
    if (direccionMaps) datosDelNegocio['direccionMaps'] = direccionMaps;
    // EL COMPORTAMIENTO GENERAL SALE DE LO VIGENTE, NUNCA DE LO PROPUESTO
    // (17/09/2026). `instruccionesExtra` es lo que el comercio escribió y
    // todavía puede estar sin revisar o rechazado; `instruccionesVigentes` es lo
    // último que aprobó la verificación del servidor (`comportamiento.ts`) o lo
    // que cargó NovuChat. El flujo sigue recibiendo la clave `instruccionesExtra`
    // —no cambia—, pero con el texto vigente adentro; sin vigente, vacío, aunque
    // lo propuesto tenga texto. Es la segunda barrera, igual que con los campos
    // derivados: las reglas impiden que el navegador escriba lo vigente, y acá
    // no se lee lo propuesto ni por accidente.
    // Revalidado con los términos de hoy y con los términos citados por el sistema (`vigentesParaElPrompt`).
    datosDelNegocio['instruccionesExtra'] = cita(vigentesDelTurno.instrucciones);

    // El renglón de este turno, con el comercio adentro. Ver el bloque
    // «REGISTRO DE EJECUCIÓN CON EL COMERCIO ADENTRO» más arriba: el flujo
    // llama acá UNA vez por turno, antes del modelo, así que contarlos por
    // comercio dice cuántos turnos se atendieron, y contrastarlos con los
    // `ingesta_mensaje` salientes dice cuántos terminaron en un mensaje
    // cobrado. No agrega ningún mensaje al cliente.
    logger.info('configuracionFlujo: turno servido', {
      evento: EVENTO_CONFIGURACION,
      tenantId: comercio.tenantId,
      flujo: comercio.flujo,
      // Un comercio suspendido no llega hasta acá, pero el campo permite
      // separar por estado sin cruzar con Firestore.
      estadoComercio: comercio.estado,
      // Nunca el teléfono entero: el flujo lo manda para los umbrales.
      telefonoUlt4: telefono ? ultimos4(telefono) : null,
      // Lo que ya se contaba de esta ventana, sin recalcular nada: en qué
      // estado está el teléfono y cuántas respuestas lleva. Es lo que explica
      // un turno que no llamó al modelo.
      atencionEstado: atencion?.estado ?? null,
      mensajesVentana: atencion?.respuestasEnVentana ?? null,
      bloque: atencion?.bloque ?? null,
      // Cuántos ítems viajaron al prompt y si fueron resumidos: es lo que
      // vuelve comparable el costo de dos comercios con catálogos distintos.
      catalogoItems: catalogo.size,
      catalogoResumido,
      catalogoCompleto: catalogoCompletoPedido,
      // Solo si hubo enlace: si se reutilizó o se abrió una ficha, y los últimos
      // cuatro caracteres de ella.
      ...(enlaceDeLaCarta
        ? {
            catalogoEnlace: enlaceDeLaCarta.reutilizado ? 'reutilizado' : 'nuevo',
            catalogoEnlaceUlt4: enlaceDeLaCarta.ultimos4,
          }
        : {}),
      ...(motivoSinEnlace ? { catalogoEnlaceMotivo: motivoSinEnlace } : {}),
    });

    // LOS GANCHOS DE CAMPAÑAS Y CAPTACIÓN (F3b-2b): el coordinador llama a los de los módulos que corren
    // en ESTE turno (encendidos en la ficha y propios del flujo del número, `modulosDelTurno`).
    const modulosDeHoy = modulosDelTurno(comercio.ficha, comercio.flujo);
    const contextoDelTurno: ContextoDelTurno = {
      tenantId: comercio.tenantId, flujo: comercio.flujo, telefono, ahoraMs, negocio,
      cuenta: cuenta.exists ? cuenta.data() as Record<string, unknown> : null,
      especifica: especifica?.exists ? especifica.data() : undefined,
      vigentesDeCampanas: vigentesDelTurno.campanas, catalogo: catalogoDelTurno,
      solicitud: docConversacion?.get('solicitud'), cobroRealActivo,
      moneda: String(negocio['moneda'] ?? 'BOB'),
      urlDelQr: (ficha) => `https://${REGION}-${process.env['GCLOUD_PROJECT'] ?? ''}`
        + `.cloudfunctions.net/imagenDeCobro?f=${ficha}`,
      citar: cita,
    };
    const aporteDeCampanas = modulosDeHoy.includes('campanas') ? alTurnoCampanas(contextoDelTurno) : {};
    const aporteDeCaptacion = modulosDeHoy.includes('captacion') ? alTurnoCaptacion(contextoDelTurno) : {};
    // Cobros trae dos ganchos; cada uno decide por el flujo del número (`contexto.flujo`), no por el módulo.
    // Se llaman en cada turno (como Inventario): hoy salen por `comercio.flujo`, aunque la ficha traiga
    // `modulos` sin Cobros; filtrar por módulo cambiaría la respuesta de esos comercios.
    const aporteDeCobro = alTurnoCobroDeVenta({ ...contextoDelTurno, rotulosDeCobro: rotulos?.data() } as ContextoDeCobro);
    const aporteDeSena = alTurnoSena(contextoDelTurno);

    // EL ÚLTIMO PEDIDO DE ESTE TELÉFONO (PR-F): de la conversación que este turno YA leyó (cero lecturas
    // nuevas), que es de ESTE comercio y ESTE teléfono por su ruta. Solo si existe y está en plazo, y solo
    // `codigo`, `factura` y `desdeMs`: sin razón social ni NIT. Sin él, la respuesta es la de siempre.
    const ultimoPedido = docConversacion ? ultimoPedidoParaElFlujo(docConversacion.get('ultimoPedido'), ahoraMs) : null;

    const campanaPedida = cuerpo['campana'];
    const campanaSaliente = typeof campanaPedida === 'object' && campanaPedida !== null && !Array.isArray(campanaPedida)
      ? hechosDeCampana(docConversacion?.data(), (campanaPedida as Record<string, unknown>)['contextoId'], ahoraMs) : null;

    respuesta.status(200).json({
      ...sesionLeida,
      tenantId: comercio.tenantId,
      flujo: comercio.flujo,
      estadoComercio: derivados.estadoComercio,
      phoneNumberId: derivados.phoneNumberId,
      ...(ultimoPedido ? { ultimoPedido } : {}),
      // PR-B (E1): con `campana: { contextoId }` en el cuerpo, lo que el flujo necesita para decidir un «No»/«Sí» (cero lecturas nuevas:
      // sale de la conversación que este turno ya leyó). NUNCA lleva el idMeta. Sin la clave, la respuesta es la de siempre.
      ...(campanaSaliente ? { campanaSaliente } : {}),
      // Interruptor de ráfagas por comercio (solo Admin SDK). Solo se agrega cuando está apagado: la
      // respuesta de los demás comercios queda igual, byte a byte.
      ...(comercio.ficha['rafagaApagada'] === true ? { rafagaApagada: true } : {}),

      // Estado de atención del teléfono que escribió (`null` si el flujo no
      // mandó `telefono`). Lo que el flujo tiene que hacer con este turno:
      //   estado = 'normal'    → al modelo, como siempre.
      //   estado = 'operador'  → NO llamar al modelo: responder `mensajeFijo`
      //                          (o el texto del negocio) y, si
      //                          `avisarRecepcion` viene, avisar a recepción.
      //   estado = 'bloqueado' → NO enviar nada hasta `ventanaVenceEn`.
      atencion,

      // EL PREPAGO, para mirar (bloque A-0): modalidad, fase (cubierto,
      // gracia, cortado), motivo, hasta cuándo dura la gracia, cuántas
      // conversaciones quedan y si el corte está aplicado. NINGÚN flujo decide
      // con esto: el corte real es el 409 de arriba. `disponibles` es `null` en
      // demostración (no hay tope).
      prepago: {
        modalidad: servicio.modalidad,
        fase: servicio.fase,
        motivo: servicio.motivo,
        graciaHasta: servicio.graciaHasta === null ? null : new Date(servicio.graciaHasta).toISOString(),
        disponibles: Number.isFinite(servicio.disponibles) ? servicio.disponibles : null,
        corteAplicado: corteAplica && !servicio.operativo,
      },

      // Operación: valores estructurados, sin texto libre.
      operacion: {
        zonaHoraria: negocio['zonaHoraria'] ?? 'America/La_Paz',
        moneda: negocio['moneda'] ?? 'BOB',
        numeroRecepcion: negocio['numeroRecepcion'] ?? '',
        calendarioId: negocio['calendarioId'] ?? '',
        horarioAtencion: derivados.horarioAtencion,
        prefijosPermitidos: Array.isArray(negocio['prefijosPermitidos'])
          ? (negocio['prefijosPermitidos'] as unknown[]).slice(0, 10)
          : [],
        // Coordenadas del pin nativo de WhatsApp, o `null` si el comercio no
        // las cargó. El flujo las usa SOLO cuando el cliente pide la ubicación
        // (un mensaje más, solo en ese caso). Nunca van al texto del prompt.
        ubicacion: ubicacionDe(negocio['ubicacion']),
      },

      // Voz del agente: FRASES NUESTRAS, elegidas por un enumerado del comercio.
      // El valor que escribió el cliente no se interpola en ninguna parte.
      instruccionesDeVoz: instruccionesDeVoz(negocio),
      // LAS MISMAS FRASES, PERO ROTULADAS. `instruccionesDeVoz` es un arreglo
      // —frase del trato, frase de los emojis— y los flujos las necesitan por
      // separado para poder pisar cada una en su propio campo. Leerlas por
      // posición sería frágil: agregar una tercera frase mañana cambiaría el
      // significado de las dos primeras sin que nadie lo note.
      //
      // Se descubrió el 2026-09-07: las fusiones de los dos flujos leían
      // `instruccionesDeVoz.tratamiento` sobre un ARREGLO, así que siempre daba
      // `undefined` y **el trato elegido en la consola nunca llegaba al
      // asistente**. No se notó porque el valor de respaldo del flujo era el
      // correcto, que es la peor forma de no notarlo.
      //
      // `nombreAsistente` y `nivelEmojis` son para los TEXTOS FIJOS de los
      // flujos, los que no pasan por el modelo: el nombre saneado (una línea,
      // 40 caracteres, '' si no hay) y el enumerado crudo del emoji. Valen
      // para todos los flujos: son de la capa común (`vozFija`, prompt.ts).
      voz: {
        // La frase y la clave salen del MISMO tratamiento efectivo (ausente = 'tu').
        tratamiento: instruccionesDeVoz({ ...negocio, tratamiento: tratamientoEfectivo(negocio) })[0] ?? '',
        emojis: instruccionesDeVoz(negocio)[1] ?? '',
        ...vozFija(negocio),
        // Para TEXTOS FIJOS del código: el enumerado ('tu' | 'usted'; «vos» y
        // lo desconocido caen en 'tu') y el nombre de quien atiende ('' si no
        // hay: el flujo usa «nuestro equipo»). Ver prompt.ts.
        tratamientoClave: tratamientoClave(negocio),
        quienAtiende: quienAtiende(negocio),
      },

      // Todo lo que escribió el comercio, junto y rotulado.
      datosDelNegocio,

      // -------------------------------------------------------------------
      // CATÁLOGO: ENTERO SI ES CHICO, RESUMIDO SI ES GRANDE.
      //
      // Es el punto 7 del diseño del catálogo web
      // (`Analisis/11-catalogo-web-propio.md`), y el umbral vive en `prompt.ts`
      // porque también lo usa `catalogoWeb.ts`: la consola es la única que sabe
      // cuántos ítems hay, así que decide acá y el flujo no cuenta nada.
      //
      // SOLO SE RESUME SI EL COMERCIO TIENE EL CATÁLOGO WEB ENCENDIDO. Sin
      // sitio adonde derivar, resumir sería quitarle información al asistente a
      // cambio de nada: seguiría siendo el único lugar de donde saca los
      // precios. Un comercio sin catálogo web se comporta exactamente como
      // antes de este cambio, tenga los ítems que tenga.
      ...(catalogoResumido
        ? {
            catalogo: [],
            catalogoResumen: resumirCatalogo(
              catalogoPrompt.docs.map((d) => d.data() as Record<string, unknown>)),
            // Con esto el flujo sabe que tiene que derivar al sitio en vez de
            // intentar recitar una lista que no recibió.
            catalogoWeb: { activo: true, derivar: true },
          }
        : {
            // `agotado` viaja para que el asistente diga «se nos acabó» en vez
            // de «no lo tenemos». No es lo mismo para el cliente: lo primero es
            // una venta para mañana y lo segundo es un cliente que se va. Los
            // ítems SIN control de existencias nunca salen agotados: no saber
            // cuántos hay no es saber que hay cero.
            catalogo: catalogoPrompt.docs.map((d) => {
              const agotado = agotadosDelTurno[d.id];
              return {
                id: d.id, ...d.data(),
                ...(agotado !== undefined ? { agotado } : {}),
              };
            }),
            ...(catalogoWebActivo
              ? {
                  catalogoWeb: {
                    activo: true, derivar: false,
                    ...(enlaceDeLaCarta
                      ? { enlace: enlaceDeLaCarta.url, enlaceCaducaEn: enlaceDeLaCarta.caducaEn }
                      : {}),
                  },
                }
              : {}),
          }),

      // Configuración del vertical, en su propia clave. El flujo del Demo A no
      // recibe `venta` y el del Demo B no recibe `agendamiento`: cada uno ve
      // solo lo que sabe usar.
      //
      // LA CAPTACIÓN VA SANEADA, NO CRUDA. Desde que es un flujo genérico la
      // escribe el administrador de cada comercio, y sus listas (rubros,
      // planes, cargos, aclaraciones) las reglas no las pueden recorrer:
      // `sanearCaptacion` descarta cada elemento que no cumple su forma antes
      // de que el asistente lo diga. Sale siempre, aunque falte el documento,
      // con valores por defecto y listas vacías: el flujo tiene un solo camino.
      //
      // Y EL QR DEL COMERCIO NO VIAJA ACÁ (23/09/2026). El documento del
      // vertical se volcaba ENTERO, y adentro va `cobroReal` con su
      // `cargaUtil`: el código del QR llegaba a n8n en cada consulta y quedaba
      // en los datos de ejecución del flujo, que se guardan y se miran. El
      // diseño dice lo contrario con todas las letras —«la imagen NO viaja
      // acá: viaja su ficha», §4duodecies— y los bloques `cobroReal` y `cobro`
      // de más abajo mandan exactamente lo que el flujo necesita: el nombre de
      // la cuenta, el banco, las cuentas para cotejar y la dirección pública de
      // la imagen. La carga útil no hace falta para nada de eso.
      //
      // Afectaba a los DOS verticales que cobran, venta y agendamiento, y
      // estaba en producción desde que existe el cobro real.
      // (F3b-2b) La captación saneada la aporta su gancho (`modulos/captacion/alTurno.ts`);
      // el documento `onboarding` nunca sale crudo por la rama genérica.
      ...aporteDeCaptacion,
      ...(docVertical !== 'onboarding' && docVertical && especifica?.exists
          ? { [docVertical]: (() => {
              const { cobroReal: _fuera, ...resto } = especifica.data() as Record<string, unknown>;
              return resto;
            })() }
          : {}),

      // COBRO DE VENTA Y SEÑA (F3b-2d): `cobroReal` | `cobroSimulado` y `cobro` los aporta el gancho de
      // Cobros (`modulos/cobros/alTurno.ts`, solo flujo `venta`) y `sena` el de la seña
      // (`modulos/agenda/alTurno.ts`, solo flujo `agendamiento`). Cada uno mira `contexto.flujo`.
      ...aporteDeCobro,
      ...aporteDeSena,

      // Siempre al menos uno. Si el comercio no cargó ninguno, viene el
      // funcionario por defecto con el calendario del negocio: el flujo tiene un
      // solo camino de código y el comercio de una sola persona no configura nada.
      funcionarios: resolverFuncionarios(
        funcionarios.docs.map((d) => ({ id: d.id, datos: d.data() })),
        negocio,
        new Set(catalogoPrompt.docs.map((d) => d.id)),
      ),

      // LAS CAMPAÑAS Y LOS ANUNCIOS (F3b-2b): `campanas` y `anuncios` los aporta el
      // gancho de Campañas (`modulos/campanas/alTurno.ts`) cuando el módulo corre
      // en este turno. Apagado, la respuesta conserva la forma de siempre: `campanas: []`.
      campanas: [],
      ...aporteDeCampanas,
      // `crm: { activo }` solo si el comercio escribió el interruptor; sin documento la respuesta es la de siempre.
      ...crmParaElFlujo(configCrm.exists ? configCrm.data() : undefined),
      // `respuestaLibre` solo con `activo === true`; sin documento o apagado, la respuesta es la de siempre.
      ...respuestaLibreParaElFlujo(configRespuestaLibre.exists ? configRespuestaLibre.data() : undefined),
      // `datosDelAsistente: { version, estado, claves }` solo encendido (`central/asistente/datosAsistente.ts`).
      ...datosEnVivo,
      // `datosDeConsola` solo con `datosAsistente.consola` en la ficha; sin lecturas nuevas (`datosDeConsola.ts`).
      ...datosDeConsolaParaElFlujo(comercio.ficha, negocio, telefono, comercio.tenantId),
    });
  },
);
