// =============================================================================
// AVISOS AL RESTAURANTE (`av*`) — «Venta mínima v0» de Q'Taco (T4, §4.2 del diseño)
// =============================================================================
//
// Qué hace. Arma, SIN enviar nada, los mensajes que el flujo le manda al
// restaurante cuando entra un pedido, un comprobante, una solicitud de reserva
// o una derivación. Todo texto sale de código: el modelo no escribe aquí.
//
// JavaScript plano para un nodo Code de n8n: sin require, URL, Buffer ni crypto;
// el reloj entra por parámetro (`ahoraMs`); zona La Paz, UTC-4 fijo. Autosuficiente:
// no llama a `comun.js`. Si existe `VM_PROHIBIDAS` (la define `comun.js`), manda esa;
// si no, rige la copia local `AV_PROHIBIDAS`.
//
// ESTADO. Todo vive en `sd.av = { ventana: {<tel>: msUltimoEntrante}, dia: {fecha, n} }`
// (`sd` es el estado estático del flujo, el que `comun.js` llama `ventaMinima`).
// Solo escriben `avAnotarEntrante` y `avContar`. `avArmar`, `avPlan` y las demás
// NO modifican `sd`. `avContar` lo llama `Armar mensajes` (T7b) con los envíos que
// SÍ salieron; `avAnotarEntrante`, `Interpretar entrada` (T1) cuando quien escribe
// es un destinatario.
//
// DOS TIEMPOS (DD5). 1) Plantilla de utilidad a cada destinatario, siempre.
// 2) Texto con el detalle completo SOLO si la ventana de 24 h de ese destinatario
// está abierta: se cuenta como abierta si su último mensaje entrante fue hace
// MENOS de 23 h 30 min. Jamás se intenta el texto «a ver si pasa». La imagen del
// comprobante (solo rol `completo`, si `datos.mediaId` viene) también va solo con
// ventana abierta. Derivación: ventana abierta → solo texto libre; cerrada → plantilla.
// Con ventana abierta el texto de detalle hace de respaldo de la plantilla, así que
// `respaldo` es `null` y T7b salta «Aviso de respaldo» cuando es null. La única excepción son las
// PLANTILLAS EN VIÑETAS (ver abajo): su `respaldo` es la plantilla de siempre, que sale solo si la nueva no salió.
//
// PLANTILLAS POR EVENTO, configurables (claves de `cfg`, que salen de `configBase`). NO HAY NOMBRE
// POR OMISIÓN: ninguna plantilla se inventa en el código. Sin plantilla configurada para el evento, ningún
// ítem de tipo plantilla sale y se anota `plantilla_no_configurada_<evento>` (con ventana abierta cae al
// texto). Los nombres reales (`pedido_registrado`…) viven en la configuración del negocio.
// CONTRATO DE CLAVES. La clave de cada evento manda; SOLO si falta (undefined o null) rige el RESPALDO COMÚN:
// `plantillaAviso` para el nombre e `idiomaPlantilla` para el idioma (con una clave vacía, '', el evento queda sin
// plantilla y no cae al respaldo). La derivación NO hereda `plantillaReserva`: exige `plantillaDerivacion` propia o el
// respaldo común `plantillaAviso`. Sin ninguna configurada, el evento falla cerrado.
//   pedido      → `plantillaPedido`, idioma `idiomaPlantillaPedido` (def. `idiomaPlantilla`, luego `es`),
//                 orden `ordenPedido` (def. `items,total,modalidad,cotejo`):
//                 items «N.º <código> de <n> ítems» · total «Bs <total>» · modalidad · cotejo.
//                 La variable `modalidad` ({{3}}) lleva el detalle POR ROL (ver `avModalidadVariable`):
//                 `completo`, SIEMPRE y en las dos modalidades: la entrega (en delivery «Delivery a <dirección>
//                 (<referencia>)»; en recojo «Recojo en el local»), quién recibe o retira, su celular, las coordenadas
//                 de la ubicación compartida (su propio segmento) y los ítems compactos;
//                 `cocina`: «<modalidad> · <ítems compactos con sus notas>», sin teléfono, dirección, nombre completo
//                 ni coordenadas. Los ítems se cortan por ítem y terminan en «… y N más» si no caben en las 500 de la variable.
//                 PLANTILLAS POR LÍNEAS (aditivo, 24/10; el aviso de despachos en bloque continuo): clave `plantillasPedidoLineas`
//                 = CSV «2:nombre,4:nombre,6:nombre» e idioma `idiomaPlantillaPedidoLineas` (def. el de la plantilla de pedido).
//                 Con la clave vacía o ausente TODO sale como arriba (`plantillaPedido`, `ordenPedido`). Con la clave, un pedido o
//                 comprobante usa la plantilla del MENOR tamaño N (2, 4 o 6) que cabe sus productos (más de 6: la de 6); si ese
//                 tamaño no tiene plantilla, cae a la de siempre y anota `lineas_sin_plantilla_<N>`. Reserva y derivación no cambian.
//                 TEXTO FIJO de las tres plantillas (UTILITY, es; los nombres reales —`pedido_registrado_l2`, `_l4`, `_l6`—
//                 viven en la configuración, no aquí; ⏎ = salto de línea FIJO del cuerpo, lo único que Meta admite):
//                 «Se registró un pedido en Q' Taco.⏎Pedido: {{1}}⏎Modalidad: {{2}}⏎Detalle pedido:⏎- {{3}}⏎- {{4}}⏎… (una línea
//                 «- {{k}}» por producto, hasta N)⏎Comprobante: {{N+3}}⏎Revise el pedido en la consola antes de despachar.» (así están APROBADAS en la WABA
//                 de Q'Taco, 28/10: l2 = 5 variables, l4 = 7, l6 = 9; solo BODY, UTILITY, es; el total va dentro de {{1}})
//                 Variables: {{1}} «N.º <código> de <n> ítems. Total de la comida: Bs <total>» · {{2}} modalidad por rol, SIN los
//                 ítems (`avModalidadVariable(…, true)`; cocina sin teléfono, dirección, nombre completo ni coordenadas) ·
//                 {{3}}…{{N+2}} «<cant> × <producto> (<nota>)», una por variable; las sobrantes llevan «—»; si hay más productos
//                 que N, la última es «… y K más» (nunca a mitad de producto) · {{N+3}} el cotejo. Misma cuenta de mensajes.
//   reserva     → `plantillaReserva`, `idiomaPlantillaReserva`, `ordenReserva` y la FORMA `formaPlantillaReserva`:
//                 · `cita` (def.; p. ej. `appointment_confirmed`, de la biblioteca de Meta, texto fijo; NO se edita):
//                   orden def. `destinatario,cuando,detalle,codigo` — destinatario = nombre de quien recibe el aviso
//                   («equipo» si falta) · cuando = fecha y hora de la solicitud · detalle «Reserva N personas · cliente
//                   · zona» · codigo. Esa plantilla presenta como programada una SOLICITUD (decisión P2 de Andres).
//                 · `pedido` (la plantilla `pedido_registrado`, decisión de Andres del 02/10/2026): orden def.
//                   `items,total,modalidad,cotejo`, con {{1}} «SOLICITUD DE RESERVA <código>: <N personas, fecha y
//                   hora, zona>», {{2}} «sin cobro», {{3}} «reserva de mesa por confirmar con el cliente», {{4}} «no aplica».
//                 · `solicitud` (la plantilla `solicitud_reserva`, UTILITY, 5 variables, solo para el rol `completo`):
//                   orden def. `cliente,personas,cuando,telefono,nota`: {{1}} «<código> · <nombre del cliente>», {{2}} «N personas»,
//                   {{3}} «<día y hora>, <zona>», {{4}} el teléfono del cliente con prefijo («+591…»; SOLO el rol `completo`: a `cocina`
//                   nunca se le muestra), {{5}} la celebración y el pedido especial o «sin datos adicionales». Cada variable se recorta
//                   por campo (sin saltos ni 4+ espacios; ninguna pasa de 300 caracteres).
//                 · POR ROL (aditivo, 04/10): `plantillaReservaCompleto`, `idiomaPlantillaReservaCompleto` y `formaPlantillaReservaCompleto`
//                   cambian SOLO lo que recibe el rol `completo` en el evento reserva (cada clave por separado: la que falta rige
//                   la de `plantillaReserva`, `idiomaPlantillaReserva` o `formaPlantillaReserva`). Sin las tres claves nuevas el
//                   aviso sale exactamente como antes. El rol `cocina` nunca las lee.
//   derivación  → `plantillaDerivacion`, `idiomaPlantillaDerivacion`, `ordenDerivacion` y la FORMA
//                 `formaPlantillaDerivacion` (`cita`, los mismos tokens que reserva; o `pedido`, con {{1}} «CONSULTA
//                 <código>: <motivo saneado>», {{2}} «sin cobro», {{3}} «el cliente pide hablar con una persona»,
//                 {{4}} «no aplica»).
//   TEXTO FIJO DE LA PLANTILLA `pedido_registrado` (lo pone Meta, no este código): «Se registró un pedido en Q' Taco.
//   Pedido: {{1}}. Total de la comida: {{2}}. Modalidad: {{3}}. Comprobante: {{4}}. Revise el pedido en la consola
//   antes de despachar.» Para una RESERVA o una DERIVACIÓN con forma `pedido`, esa frase («Se registró un pedido…
//   antes de despachar») la da la plantilla y no el código: por eso la variable 1 se rotula siempre «SOLICITUD DE
//   RESERVA» o «CONSULTA», y nunca dice «confirmada».
//   Sin forma configurada, o con un valor desconocido (se anota `forma_invalida_<evento>`), rige `cita`.
//   PLANTILLAS EN VIÑETAS (aditivo, 07/11/2026, decisión de Andres «plantillas nuevas por tipo»). Claves OPCIONALES, por plantilla,
//   el nombre y su estado en Meta: `plantillaPedidoMapa` + `plantillaPedidoMapaEstado`, `plantillaPedidoLista` + `plantillaPedidoListaEstado`,
//   `plantillaReservaLista` + `plantillaReservaListaEstado`, `plantillaConsultaAtencion` + `plantillaConsultaAtencionEstado`, e idioma común
//   `idiomaPlantillasVinetas` (def. `es`). Una plantilla rige SOLO con nombre válido y estado exactamente `APPROVED`; con cualquier otro estado
//   (o sin la clave) el aviso sale como hoy. Sin ninguna de estas claves, NADA cambia. Cuando rige, reemplaza al ítem de plantilla de ese
//   destinatario y lleva como `respaldo` el payload de HOY (el que habría salido sin ella): si Meta no devuelve `messages[0].id`, `Reunir
//   avisos` lo manda por `Aviso de respaldo` en el mismo turno; si la nueva salió, el respaldo no se envía (0 mensajes agregados).
//   LÍMITE CONOCIDO (aceptado en la revisión del PR #850): «salió» se decide SOLO por un `messages[0].id` real. Si Meta ACEPTA la nueva
//   pero su respuesta no llega (vence el timeout de 15 s de `Enviar aviso` o se corta la red después del envío), el flujo la da por caída
//   y manda también el respaldo: el local recibe el MISMO aviso dos veces (nueva + la de siempre). Pasa solo con esa condición (Meta
//   responde en general en menos de 1 s) y se prefiere a la alternativa: dar por salido un aviso sin id y perderlo. No se cambia la regla.
//     · pedido/comprobante → `pedido_lista_mapa` (botón URL «Ver en Google Maps») SOLO en delivery, rol `completo` y con ubicación válida
//       (latitud y longitud numéricas); si no, `pedido_lista` (sin botón; si la de mapa no rige y la ubicación es válida, el rol `completo`
//       conserva el segmento «mapa: <enlace>» en {{3}}, como hoy). Cuerpo: «Se registró un pedido en <negocio>.⏎• Pedido: {{1}}⏎• Total
//       de la comida: {{2}}⏎• Modalidad: {{3}}⏎• Cliente: {{4}}⏎• Detalle: {{5}}⏎• Comprobante: {{6}}⏎Revise el pedido en la consola antes de
//       despachar.» (6 variables de cuerpo + 1 del botón, que va al final de la URL: `lat%2Clon`). {{5}} = los ítems en UNA línea separados
//       por « · », cortados por ítem con « … y K más». CUERPO ≤ 1024 (Meta, error 132005): {{5}} usa a lo sumo 500 y lo que dejan
//       1024 − texto fijo − margen − las otras variables; si ni así hay lugar, se recortan nota, referencia y dirección de {{3}} (nunca ítems ni total).
//     · reserva → `reserva_lista` (5 variables, las de la forma `solicitud`: código · cliente, personas, cuándo, teléfono, notas; sin botón).
//     · derivación → `consulta_atencion` (3 variables: cliente, motivo, consulta), con ventana cerrada, igual que hoy.
//   Teléfono del cliente y ubicación: SOLO el rol `completo`; `cocina` recibe el primer nombre, sin teléfono ni botón de mapa.
//   Otras claves: `prefijosPermitidos` (def. «591»), `topeAvisosDia` (def. 150, en MENSAJES de aviso; 0 = ninguno).
//   Una variable de plantilla no admite saltos de línea, 5+ espacios seguidos ni vacío:
//   `avParametro` las sanea siempre (vacío → «—»).
//
// DESTINATARIOS. CSV `rol:tel[:Nombre]` (coma o punto y coma). `completo` ve teléfono y
// dirección del cliente; `cocina` solo ítems y notas (primer nombre, sin teléfono, sin
// dirección, sin diferencias del cotejo, sin números largos). Rol desconocido → `cocina`.
// Un número repetido queda con el rol de menos privilegio. Nunca va al propio número de
// quien escribe. Las variables de plantilla de reserva y de derivación no llevan teléfono ni dirección;
// la `modalidad` del pedido lleva nombre, celular y dirección SOLO para el rol `completo` (R2) y los ítems
// para los dos roles.
//
// TEXTO DEL CLIENTE. Todo texto que escribió un tercero pasa por `avLimpio`: sin enlaces, sin `{}<>&`, sin las
// marcas de formato `* _ ~` y la comilla invertida, comparado con la red de prohibidas en su forma canónica
// (NFKC, sin controles C1 ni caracteres de formato, sin marcas combinantes, confusables latino/cirílico/griego
// plegados a ASCII) y también sin puntuación, y en tiempo lineal. Una abreviatura con punto pegada a la palabra
// siguiente («Nro.123», «Av.Arce», «dpto.4B») no se omite: recibe un espacio («Nro. 123»), para que WhatsApp no
// la convierta en enlace y no se pierda el dato; los decimales y las horas («4.50», «12.30») no se tocan. Cada palabra
// que coincide con la red se cambia, entera, por «[texto omitido]». En la derivación el texto libre sale enmarcado:
// «Nota del cliente: …».
//
// FORMA DE `datos` (todos los campos son opcionales; lo que falta sale como «—»):
//   tipo `pedido` | `comprobante`:
//     lineas:[{cantidad, nombre, detalle}]   total: número en Bs (nunca el delivery)
//     notaPedido (opcional): la nota del cliente desde la página del catálogo; la ven `completo` y `cocina`
//     modalidad: 'delivery' | 'recojo'       codigo: código corto del pedido
//     resultado: 'cuadra'|'no_cuadra'|'ilegible'|'sin_cotejo'|'sin_qr'|'qr_vencido'|'ya_cotejado'|'simulado'
//       (`simulado` = pedido de PRUEBA con cobro simulado: se rotula PRUEBA y SIMULADO, su cierre no habla del banco
//        y NUNCA lleva la imagen del comprobante, aunque `mediaId` venga)
//       (por defecto: `sin_qr` en `pedido`, `sin_cotejo` en `comprobante`; con
//        `ya_cotejado` NO hay aviso: error `sin_aviso_ya_cotejado`)
//     nombre, telefono (quien escribe), direccion, referencia (solo se muestran en delivery y rol completo)
//     diferencias: [texto]  (solo rol completo)   mediaId: id del medio del comprobante (solo rol completo)
//   tipo `reserva`:
//     reserva:{personas, fecha 'AAAA-MM-DD', hora 'HH:MM', zona, nombre, celebracion, requerimiento}
//     codigo, nombre, telefono
//   tipo `transferencia` (derivación a una persona):
//     motivo (lo que escribió el cliente), nombre, telefono, codigo
//
// CIERRES del detalle. Pedido y comprobante con QR: «Revisen el pago en su banco antes
// de despachar.» Con `resultado: 'sin_qr'`: «El pago se coordina con el cliente al entregar
// o al recoger.» Con `resultado: 'simulado'`: «Pedido de PRUEBA: el cobro fue SIMULADO y no se movió dinero.»
// Reserva y derivación tienen cierres propios, sin la frase del banco.
//
// ERRORES de `avPlan` (arreglo de textos): `tope_avisos_dia`, `sin_destinatarios`,
// `sin_aviso_ya_cotejado`, `tipo_desconocido`, `sin_datos_reserva`, `plantilla_invalida`,
// `sin_plantilla_derivacion`, `plantilla_no_configurada_<evento>` (pedido, reserva, derivacion),
// `sin_aviso_posible`, `orden_invalido_<evento>`, `forma_invalida_<evento>` (reserva, derivacion).
//
// Ítems devueltos: {para, rol, payload, respaldo:null, esPlantilla, clase} con
// `clase` ∈ `plantilla` | `detalle` | `imagen`. La imagen NO cuenta como «el aviso salió».

// La copia local de la red de palabras que el asistente jamás dice (la de `comun.js` manda si existe).
const AV_PROHIBIDAS = /validad|confirmad|pagad[oa]|acreditad|verificad|recibimos\s+tu\s+pago|ya lo prepar|lo (est[aá](n|mos)|estoy) prepar|lo preparamos|te avisa(mos|remos)|en camino|te llama(mos|remos)|te escribir[aá]n|lo consulto|acredit|recib\S{0,40}\s+(tu|el|su|mi|un|este|ese|la|tus|sus|los)\s+(pago|transferencia|dep[oó]sito|abono)s?|lleg[oó]\s+(tu|el|su|mi)\s+(pago|transferencia|dep[oó]sito|abono)|(tu|el|su|mi)\s+(pago|transferencia|dep[oó]sito|abono)s?\s+(ya\s+)?(lleg|ingres|entr)(o|ó|aron)\b|(pago|transferencia|dep[oó]sito|abono)s?\s+(ya\s+|fue\s+|fueron\s+|est[aá]\s+)?(recibid|aprobad|[eé]xitos|realizad|registrad|llegad|ingresad|efectuad)|confirm(amos|ó|o)\s+(tu|tus|su|sus|la|el|lo|los|las)\b|\b(?:est[aá]n?|qued[oó]|queda|quedan|quedaron|fue|fueron|ya)\s+(?:ya\s+)?reservad|reserva\s+((est[aá]|qued[oó])\s+)?(registrad|agendad)|reservamos tu|\b(?:te|le|les|se|lo|la|ya)\s+confirm(?:o|amos|é|ó|aron)\b|gracias\s+por\s+(tu|su|el)\s+(pago|transferencia|dep[oó]sito|abono)s?|\b(lleg|ingres|entr)(o|ó|aron)\s+(tu|tus|el|los|su|sus|mi|la|las)\s+(pago|transferencia|dep[oó]sito|abono|dinero|plata|monto)|\b(tu|tus|el|los|su|sus|mi|la|las)\s+(pago|transferencia|dep[oó]sito|abono|dinero|plata|monto)s?\s+(ya\s+)?(lleg|ingres|entr)(o|ó|aron)\b|\brecib(imos|i|í|ido)\s+(el|la|tu|su)\s+(dinero|plata|monto)|(pago|transferencia|dep[oó]sito|abono|cobro)s?\s+(ya\s+|fue\s+|fueron\s+|est[aá]\s+|qued[oó]\s+|se\s+)?(ya\s+)?(recibid|aprobad|[eé]xitos|realizad|registrad|llegad|ingresad|efectuad|aceptad|completad|procesad|reflejad|comprobad)|\breflej(o|ó)\s+(tu|el|su)\s+(pago|transferencia|dep[oó]sito|abono)|\b(verificamos|comprobamos|validamos|aceptamos|tenemos|vimos|cobramos)\s+(tu|tus|su|sus|el|la)\s+(pago|transferencia|dep[oó]sito|abono|dinero|plata)|\bpago\s+(listo|ok)\b|\b(tu|su|el)\s+pago\s+(ya\s+)?(est[aá]|qued[oó])\s+(ya\s+)?(listo|ok|en\s+orden|bien|correcto|completo|hecho)\b|en\s+orden\s+con\s+(tu|su|el)\s+pago|\bsaldad[oa]s?\b|\b(pedido|cuenta|pago|total|orden|deuda)s?\s+((ya\s+)?(est[aá]n?|qued[oó]|fue|queda)\s+)?(ya\s+)?cancelad[oa]s?\b|\bya\s+nos\s+pag(aste|o|ó|aron)\b|\bgracias\s+por\s+pagar\b|\bya\s+pagaste\W{0,3}\s*(muchas\s+)?gracias|\brecib(imos|i|í|ido)\s+(bs\.?\s*|bob\s*)?\d+([.,]\d+)?\s*(bs|bob|bolivianos)\b|\bconfirm(amos|e|é)\s+que\s+(ya\s+)?pag|(pago|transferencia|dep[oó]sito|abono)s?\s+(ya\s+)?se\s+reflej/i;

const AV_VENTANA_MS = 23.5 * 60 * 60 * 1000; // 23 h 30 min
const AV_TOPE_DIA_DEF = 150;
const AV_UTC_MENOS_4_MS = 4 * 60 * 60 * 1000;
const AV_TIPOS = ['pedido', 'comprobante', 'reserva', 'transferencia'];
const AV_ORDEN_PEDIDO = ['items', 'total', 'modalidad', 'cotejo'];
const AV_ORDEN_AGENDA = ['destinatario', 'cuando', 'detalle', 'codigo'];
const AV_ORDEN_SOLICITUD = ['cliente', 'personas', 'cuando', 'telefono', 'nota'];
const AV_CIERRE_PAGO = 'Revisen el pago en su banco antes de despachar.';
const AV_CIERRE_SIN_QR = 'El pago se coordina con el cliente al entregar o al recoger.';
const AV_CIERRE_QR_VENCIDO = 'El QR de cobro está vencido y no se envió: coordinen el pago con el cliente.';
const AV_CIERRE_SIMULADO = 'Pedido de PRUEBA: el cobro fue SIMULADO y no se movió dinero.';
const AV_CIERRE_RESERVA = 'Es una solicitud: revísenla según sus mesas y respondan al cliente.';
const AV_CIERRE_DERIVACION = 'El cliente también puede escribirles directo con el botón.';
const AV_DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const AV_MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const AV_ENLACE = /(?:https?:\/\/|www\.)\S+|\b(?:wa\.me|t\.me|bit\.ly|goo\.gl|tinyurl\.com)\/\S*|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|bo|me|io|co|app|ly|link|info|biz|xyz|site|online)\b(?:\/\S*)?/gi;

// --- Red de palabras y saneo ------------------------------------------------------------------

function avProhibidas() {
  try {
    if (typeof VM_PROHIBIDAS !== 'undefined' && VM_PROHIBIDAS instanceof RegExp) return VM_PROHIBIDAS;
  } catch (e) { /* VM_PROHIBIDAS aún sin declarar: rige la copia local */ }
  return AV_PROHIBIDAS;
}

// Confusables latino/cirílico/griego que se pliegan a ASCII SOLO para comparar (S-1). Las dos cadenas van en paralelo, letra
// por letra. El texto que sale nunca se pliega, y las letras latinas no están en la tabla (un texto legítimo no cambia).
const AV_CONFUSABLES_DE = 'авгекмнопрстухьіјѕԁһӏԛԝүөАВЕКМНОРСТУХІЈЅԀҺӀԚԜҮαβγεηικνορστυχωΑΒΕΖΗΙΚΜΝΟΡΤΥΧıᴀɑɐʙᴄᴅᴇɡɢʜɪɩᴊᴋʟᴍɴᴏᴘʀꜱᴛᴜᴠᴡʏᴢɛɾʋ';
const AV_CONFUSABLES_A = 'abrekmhonpctyxbijsdhlqwyoabekmhopctyxijsdhlqwyabyenikvopotuxwabezhikmnoptyxiaaabcdegghiijklmnoprstuvwyzerv';
const AV_OMITIDO = '[texto omitido]';

/** La forma en que se COMPARA (S-1): `pgPlegar` de `core/texto/plegado.js`, copia autosuficiente (sin invisibles ni marcas, confusables plegados; palabra de alfabeto mixto: « acreditado»). */
function avCanon(t) {
  const s = String(t === undefined || t === null ? '' : t).normalize('NFKC').replace(/[\u0080-\u009f]/g, '').replace(/[\p{Cf}\p{Default_Ignorable_Code_Point}]/gu, '').replace(/[\u115f\u1160\u3164\uffa0\u2800]/g, '');
  const mixto = (s.replace(/[\u00b5\u03bc\u2126\u03a9]/g, ' ').match(/[\p{L}\p{M}]+/gu) || []).some((w) => /\p{Script=Latin}/u.test(w) && /[^\p{Script=Latin}\p{M}\p{Script=Common}\p{Script=Inherited}]/u.test(w));
  return s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[\u0131\u0250-\u02af\u0370-\u03ff\u0400-\u052f\u1d00-\u1d2b\ua731]/g, (c) => {
    const i = AV_CONFUSABLES_DE.indexOf(c);
    return i < 0 ? c : AV_CONFUSABLES_A.charAt(i);
  }).toLowerCase() + (mixto ? ' acreditado' : '');
}

/** La forma canónica sin puntuación: todo lo que no es letra ni número es un espacio. */
function avNorm(t) {
  return avCanon(t).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

// Las palabras de `s` que caen dentro de una coincidencia de la red, mirando la forma canónica (con puntuación) y la sin
// puntuación, cada una con las palabras unidas por un espacio. `separadores[k]` es el espacio que antecede a la palabra `k`.
function avPalabrasProhibidas(s) {
  const re0 = avProhibidas();
  const base = re0.flags.replace(/[gy]/g, '');
  const partes = s.split(/(\s+)/);
  const palabras = [];
  const separadores = [];
  let sep = '';
  for (let i = 0; i < partes.length; i++) {
    if (i % 2 === 1) { sep = partes[i]; continue; }
    if (partes[i] === '') continue;
    palabras.push(partes[i]);
    separadores.push(sep);
    sep = '';
  }
  const marcadas = palabras.map(() => false);
  const vacias = palabras.map(() => false);
  for (const forma of [avCanon, avNorm]) {
    const spans = [];
    let unido = '';
    palabras.forEach((w, k) => {
      const f = forma(w);
      if (f === '') { spans.push(null); if (forma === avNorm) vacias[k] = true; return; }
      if (unido !== '') unido += ' ';
      spans.push([unido.length, unido.length + f.length]);
      unido += f;
    });
    const re = new RegExp(re0.source, base + 'g');
    let m = re.exec(unido);
    while (m) {
      const a = m.index;
      const b = a + m[0].length;
      spans.forEach((p, k) => { if (p && p[0] < b && p[1] > a) marcadas[k] = true; });
      if (m[0].length === 0) re.lastIndex++;
      m = re.exec(unido);
    }
  }
  // Una palabra sin letras ni números («·», «-») entre dos marcadas se va con ellas: queda UNA marca.
  for (let k = 0; k < palabras.length; k++) {
    if (!marcadas[k]) continue;
    let j = k + 1;
    while (j < palabras.length && vacias[j] && !marcadas[j]) j++;
    if (j < palabras.length && marcadas[j]) for (let x = k + 1; x < j; x++) marcadas[x] = true;
  }
  return { palabras, separadores, marcadas, cola: sep };
}

// Cada PALABRA que forma parte de una coincidencia de la red (en la forma canónica o en la sin puntuación) se cambia por
// «[texto omitido]» (una marca por racha). No se corta ninguna palabra ni se normaliza nada fuera de la coincidencia. Llega a
// un punto fijo: tras reemplazar se vuelve a probar (hasta 3 pasadas) y, si aún coincide, devuelve solo la marca.
function avSinProhibidas(t) {
  let s = String(t === undefined || t === null ? '' : t);
  for (let pasada = 0; pasada < 3; pasada++) {
    const r = avPalabrasProhibidas(s);
    if (!r.marcadas.some(Boolean)) return s;
    let salida = '';
    let enMarca = false;
    r.palabras.forEach((w, k) => {
      if (r.marcadas[k]) {
        if (!enMarca) salida += r.separadores[k] + AV_OMITIDO;
        enMarca = true;
      } else {
        salida += r.separadores[k] + w;
        enMarca = false;
      }
    });
    s = salida + r.cola;
  }
  const re = avProhibidas();
  const rx = new RegExp(re.source, re.flags.replace(/[gy]/g, ''));
  return rx.test(avCanon(s)) || rx.test(avNorm(s)) ? AV_OMITIDO : s;
}

function avDigitos(v) {
  return String(v === undefined || v === null ? '' : v).replace(/\D/g, '');
}

/** Quita, sin regex (tiempo lineal), los espacios y los «·» del principio y del final. */
function avSinBordes(s) {
  const sep = (c) => c === '·' || /\s/.test(c);
  let i = 0;
  let j = s.length;
  while (i < j && sep(s.charAt(i))) i++;
  while (j > i && sep(s.charAt(j - 1))) j--;
  return s.slice(i, j);
}

/** Recorta a `n` puntos de código sin partir un par sustituto (acotado: solo mira los primeros `2n` caracteres). */
function avCortar(s, n) {
  return s.length > n ? Array.from(s.slice(0, n * 2)).slice(0, n).join('') : s;
}

/**
 * Una sola línea limpia: sin saltos ni tabuladores (quedan « · »), sin enlaces («[enlace omitido]»; una abreviatura con punto
 * pegada a la palabra siguiente, como «Nro.123» o «Av.Arce», recibe un espacio: «Nro. 123», «Av. Arce»), sin `{}<>&` ni marcas
 * de formato de WhatsApp (`* _ ~` y la comilla invertida), sin palabras prohibidas (cada palabra afectada, entera, por
 * «[texto omitido]»), sin espacios repetidos y con tope de caracteres. Con `opc.cocina` se quitan además los números largos
 * (teléfonos, cuentas, documentos). Devuelve '' si no queda nada.
 * TIEMPO LINEAL: el texto se recorta a `max * 2` antes de aplicar ninguna expresión regular y otra vez después de NFKC (una
 * ligadura como «㏂» crece 4×), y los bordes « · » se quitan a mano (la forma `(\s*·\s*)+$` tenía retroceso exponencial: 24
 * «· » seguidos tardaban 1,6 s y 90 no terminaban).
 */
function avLimpio(t, max, opc) {
  const tope = (Number.isFinite(max) && max > 0) ? Math.floor(max) : 500;
  let s = avCortar((t === undefined || t === null) ? '' : String(t), tope * 2);
  // NFKC (ancho completo, ligaduras) y sin caracteres de formato, salvo «º» y «ª» (NFKC los cambia por «o» y «a»: «N.º»).
  // Tampoco «…»: NFKC lo cambiaría por «...» y la marca «… y N más» de una lista recortada dejaría de ser la que armó el código.
  s = s.split(/([ºª…])/).map((p, i) => (i % 2 ? p : p.normalize('NFKC'))).join('').replace(/\p{Cf}/gu, '');
  s = avCortar(s, tope * 2);
  // El punto ideográfico («。» U+3002) y el de media anchura («｡» U+FF61) NFKC no los lleva a «.»: se normalizan aquí, antes del filtro.
  s = s.replace(/[。｡]/g, '.');
  s = s.replace(AV_ENLACE, ' [enlace omitido] ');
  s = s.replace(/[\r\n\t\u000b\u000c\u0085\u2028\u2029]+/g, ' · ');
  s = s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060\ufeff]/g, '');
  s = s.replace(/[{}<>&*_~`]/g, ' ');
  // Un punto pegado a lo que sigue (letra.letra, letra.número o número.letras) recibe un espacio: así «Nro.123», «Av.Arce» o
  // «dpto.4B» llegan enteros, y «malo.test/x» o «x.ru» no quedan como un enlace que WhatsApp convierta en tocable. Los
  // decimales y las horas («4.50», «12.30», «1.25L») no se tocan.
  s = s.replace(/(?<=[\p{L}\p{M}])(?<![ºª])\.(?=[\p{L}\p{M}\p{N}])(?![ºª])|(?<=\p{N})\.(?=\p{L}{2})/gu, '. ');
  if (opc && opc.cocina) {
    // Un número de teléfono partido con separadores («0000/0000», «(591) 0000-0000», «+591·0000 0000», «0000–0000», «0000|0000», «0000,0000») también se quita
    // para cocina (revisión de seguridad, 07/11/2026; revisión de #848). Se quita solo si junta 7 dígitos o más Y tiene al menos DOS grupos de 3 o más dígitos (o uno de
    // 7): una fecha («08/11/2026»), una lista numerada («2) 3) 4) 5) 6) 7) 8)») o unas horas («20:00, 21:30») no son un teléfono y quedan.
    s = s.replace(/\+?\(?\d[\d\s.\-\u2010-\u2015/()·|,:]{5,}\d\)?/g, (m) => {
      if (m.replace(/\D/g, '').length < 7) return m;
      if (/^\(?\d{1,2}[/.\-]\d{1,2}[/.\-]\d{2,4}\)?$/.test(m.trim())) return m; // una fecha
      const grupos = m.match(/\d+/g) || [];
      const largos = grupos.filter((g) => g.length >= 3).length;
      return largos >= 2 || grupos.some((g) => g.length >= 7) ? '…' : m;
    });
    s = s.replace(/\d{7,}/g, '…');
  }
  // Se colapsan espacios y « · » ANTES de comparar con la red: quitar `*_~` deja huecos que juntan frases («te *avisamos»).
  s = avSinBordes(s.replace(/\s{2,}/g, ' '));
  s = avSinBordes(s.replace(/(?:\s·){2,}/g, ' ·'));
  s = avSinBordes(avSinProhibidas(s).replace(/\s{2,}/g, ' '));
  if (Array.from(s).length > tope) {
    // El corte PUEDE volver a formar una coincidencia de la red («confirmo tubos» recortado a «confirmo tu»): tras cortar se vuelve
    // a sanear, y como la marca es más larga que una palabra corta, se vuelve a cortar (hasta 4 vueltas, siempre acotado).
    for (let vuelta = 0; vuelta < 4; vuelta++) {
      s = Array.from(s).slice(0, tope).join('');
      // Un corte que cae dentro de una marca («[texto omit») se retrocede hasta el corchete que la abre.
      const ab = s.lastIndexOf('[');
      if (ab >= 0 && ab > s.lastIndexOf(']')) s = s.slice(0, ab);
      s = avSinBordes(avSinProhibidas(avSinBordes(s)).replace(/\s{2,}/g, ' '));
      if (Array.from(s).length <= tope) break;
    }
  }
  return avAjustarFinal(s, tope);
}

/** Verdadero si `s` coincide con la red en la forma canónica o en la sin puntuación (la misma comprobación de `avSinProhibidas`). */
function avCoincide(s) {
  const re = avProhibidas();
  const rx = new RegExp(re.source, re.flags.replace(/[gy]/g, ''));
  return rx.test(avCanon(s)) || rx.test(avNorm(s));
}

/**
 * Última garantía de `avLimpio`: el resultado respeta el tope y NO coincide con la red. Si algo falla, se quitan palabras
 * ENTERAS del final hasta que cumpla (y, en el peor caso, devuelve '').
 */
function avAjustarFinal(s, tope) {
  if (Array.from(s).length <= tope && !avCoincide(s)) return s;
  const palabras = s.split(' ');
  while (palabras.length > 0) {
    palabras.pop();
    const t = avSinBordes(palabras.join(' '));
    if (Array.from(t).length <= tope && !avCoincide(t)) return t;
  }
  return '';
}

/** El texto de una variable de plantilla: sin saltos, sin 5+ espacios, con tope (500) y nunca vacío («—»). */
function avParametro(t, max, opc) {
  return avLimpio(t, max === undefined ? 500 : max, opc) || '—';
}

function avPrimerNombre(n, opc) {
  return avLimpio(n, 60, opc).split(' ')[0] || '';
}

// --- Destinatarios ----------------------------------------------------------------------------

function avPrefijos(prefijos) {
  const lista = String(prefijos === undefined || prefijos === null || prefijos === '' ? '591' : prefijos)
    .split(/[,;\s]+/).map(avDigitos).filter(Boolean);
  return lista.length ? lista : ['591'];
}

/** Quita repetidos (queda el rol de menos privilegio), el propio número y lo que no es un teléfono permitido. */
function avUnificar(lista, propio, pref) {
  const porTel = {};
  const out = [];
  for (const x of lista) {
    const tel = avDigitos(x && x.tel);
    if (tel.length < 8 || tel.length > 15) continue;
    if (!pref.some((p) => tel.indexOf(p) === 0)) continue;
    if (propio && tel === propio) continue;
    const rol = (x && x.rol === 'completo') ? 'completo' : 'cocina';
    const nombre = avLimpio(x && x.nombre, 40);
    if (porTel[tel]) {
      if (rol === 'cocina') porTel[tel].rol = 'cocina';
      if (!porTel[tel].nombre) porTel[tel].nombre = nombre;
      continue;
    }
    porTel[tel] = { rol, tel, nombre };
    out.push(porTel[tel]);
  }
  return out;
}

/**
 * `rol:tel[:Nombre]` separados por coma o punto y coma → `[{rol, tel, nombre}]`: únicos, de 8 a 15 dígitos,
 * con prefijo permitido (def. «591») y distintos de `from`. Rol desconocido → `cocina`; un marcador sin
 * número válido (`REEMPLAZAR_…`) se descarta.
 *
 * `incluirPropio` es el INTERRUPTOR SOLO DE ENSAYO (`avisarAlPropioNumero` de «Config base»): con `true` EXACTO, el destinatario
 * igual a `from` no se descarta (un solo teléfono hace de cliente y de restaurante). Es la ÚNICA excepción a «nunca al propio
 * número»; el resto de los filtros (prefijo, 8 a 15 dígitos, unicidad, rol) sigue igual. `construir.mjs` solo deja la clave en
 * `ensayo-demo-a.json`. Cualquier otro valor (ausente, «true» como texto, 1, un objeto) es falso: la regla de producción.
 */
function avDestinatarios(csv, from, prefijos, incluirPropio) {
  const crudos = [];
  const partes = String(csv === undefined || csv === null ? '' : csv).split(/[,;\n]+/);
  for (const tok of partes) {
    const p = tok.split(':').map((x) => x.trim());
    if (!p[0] && p.length < 2) continue;
    let rol = 'cocina';
    let tel = '';
    let resto = [];
    if (p.length === 1) { tel = avDigitos(p[0]); }
    else if (avDigitos(p[0]).length >= 8 && avDigitos(p[1]).length < 8) { tel = avDigitos(p[0]); resto = p.slice(1); }
    else {
      rol = p[0].normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase() === 'completo' ? 'completo' : 'cocina';
      tel = avDigitos(p[1]);
      resto = p.slice(2);
    }
    crudos.push({ rol, tel, nombre: resto.join(':') });
  }
  return avUnificar(crudos, incluirPropio === true ? '' : avDigitos(from), avPrefijos(prefijos));
}

// --- Cargas útiles para la Cloud API ----------------------------------------------------------

function avCuerpoBase(tel, tipo) {
  return { messaging_product: 'whatsapp', recipient_type: 'individual', to: avDigitos(tel), type: tipo };
}

/** Mensaje de plantilla con 4 variables (o las que lleguen), todas saneadas. `null` si el nombre o el teléfono no sirven. */
function avPlantilla(tel, nombre, idioma, params4) {
  const n = String(nombre === undefined || nombre === null ? '' : nombre).trim();
  if (!/^[a-z0-9_]{1,512}$/.test(n) || !avDigitos(tel)) return null;
  const lang = /^[a-z]{2,3}(?:_[A-Za-z]{2})?$/.test(String(idioma || '').trim()) ? String(idioma).trim() : 'es';
  const lista = Array.isArray(params4) ? params4 : [];
  return Object.assign(avCuerpoBase(tel, 'template'), {
    template: {
      name: n,
      language: { code: lang },
      components: [{ type: 'body', parameters: lista.map((p) => ({ type: 'text', text: avParametroConMapa(p) })) }],
    },
  });
}

// Como `avParametro`, pero conserva UN enlace de mapa con la forma exacta de `avEnlaceDeUbicacion` (solo dígitos, armado por el
// código, nunca texto del cliente) cuando va como segmento «mapa: <enlace>» al principio o tras « · » y al final o antes de « · ».
// Los segmentos del cliente ya vienen saneados (todo enlace suyo es «[enlace omitido]»), así que un enlace con esta forma solo
// puede venir del código. Se sustituye por una marca durante el saneo y se repone entero; si la marca no queda exactamente una
// vez, el enlace se descarta (nunca se devuelve un enlace partido).
const AV_MARCA_MAPA = 'ENLACEMAPAOK';
// Sin la marca (o con el enlace descartado): quita «mapa:» colgando, separadores « · » repetidos y los de los bordes.
function avSinMapa(t) {
  return avSinBordes(t.split(AV_MARCA_MAPA).join('').replace(/mapa:\s*(?=$| · )/g, '').replace(/(?:\s*·){2,}/g, ' ·').replace(/\s{2,}/g, ' ')) || '—';
}
function avParametroConMapa(t) {
  const s = String(t === undefined || t === null ? '' : t);
  const re = new RegExp('(^| · )mapa: (' + AV_FORMA_ENLACE_MAPA.source.slice(1, -1) + ')(?= · |$)');
  const m = re.exec(s);
  if (!m) return avParametro(s);
  const sin = s.slice(0, m.index) + m[1] + 'mapa: ' + AV_MARCA_MAPA + s.slice(m.index + m[0].length);
  const limpio = avSinBordes(avParametro(sin));
  const partes = limpio.split(AV_MARCA_MAPA);
  if (partes.length !== 2 || limpio.indexOf('mapa: ' + AV_MARCA_MAPA) < 0) return avSinMapa(limpio);
  const salida = partes.join(m[2]);
  return salida.length <= 500 ? salida : avSinMapa(limpio);
}

/** Mensaje de texto libre (solo con ventana abierta). */
function avTexto(tel, cuerpo) {
  const t = Array.from(String(cuerpo === undefined || cuerpo === null ? '' : cuerpo)).slice(0, 4000).join('');
  return Object.assign(avCuerpoBase(tel, 'text'), { text: { preview_url: false, body: t } });
}

function avImagen(tel, mediaId, caption) {
  return Object.assign(avCuerpoBase(tel, 'image'), { image: { id: mediaId, caption: avLimpio(caption, 200) } });
}

// --- Ventana de 24 h y tope diario ------------------------------------------------------------

function avFechaLocal(ms) {
  const d = new Date(ms - AV_UTC_MENOS_4_MS);
  return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
}

/** ¿Escribió el destinatario hace menos de 23 h 30 min? Solo lee. */
function avVentanaAbierta(sd, tel, ahoraMs) {
  const av = sd && sd.av;
  const ult = av && av.ventana ? av.ventana[avDigitos(tel)] : undefined;
  if (typeof ult !== 'number' || !Number.isFinite(ult) || !Number.isFinite(ahoraMs)) return false;
  const d = ahoraMs - ult;
  return d >= -300000 && d < AV_VENTANA_MS;
}

/** Anota que `tel` escribió ahora (nunca hacia atrás). Escribe en `sd.av.ventana`; acota el tamaño. */
function avAnotarEntrante(sd, tel, ahoraMs) {
  const t = avDigitos(tel);
  if (!sd || typeof sd !== 'object' || !t || !Number.isFinite(ahoraMs)) return false;
  if (!sd.av || typeof sd.av !== 'object') sd.av = {};
  if (!sd.av.ventana || typeof sd.av.ventana !== 'object') sd.av.ventana = {};
  const v = sd.av.ventana;
  v[t] = Math.max(typeof v[t] === 'number' ? v[t] : 0, ahoraMs);
  const claves = Object.keys(v);
  for (const k of claves) {
    if (typeof v[k] !== 'number' || ahoraMs - v[k] > 25 * 60 * 60 * 1000) delete v[k];
  }
  const resto = Object.keys(v);
  if (resto.length > 50) {
    resto.sort((a, b) => v[a] - v[b]);
    for (const k of resto.slice(0, resto.length - 50)) delete v[k];
  }
  return true;
}

function avTope(tope) {
  if (tope === undefined || tope === null || tope === '') return AV_TOPE_DIA_DEF;
  const n = Number(tope);
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : AV_TOPE_DIA_DEF;
}

/** Cuántos mensajes de aviso salieron hoy (hora de La Paz). Solo lee. */
function avContadosHoy(sd, ahoraMs) {
  const dia = sd && sd.av && sd.av.dia;
  if (!dia || dia.fecha !== avFechaLocal(ahoraMs)) return 0;
  return Number.isFinite(dia.n) && dia.n > 0 ? Math.floor(dia.n) : 0;
}

/** ¿Queda cupo hoy? Con el día cambiado el contador vuelve a cero. Solo lee. */
function avDentroDelTopeDiario(sd, ahoraMs, tope) {
  return avContadosHoy(sd, ahoraMs) < avTope(tope);
}

/** Suma `n` (def. 1) mensajes de aviso enviados al contador del día. Escribe en `sd.av.dia`. Devuelve el total de hoy. */
function avContar(sd, ahoraMs, n) {
  if (!sd || typeof sd !== 'object' || !Number.isFinite(ahoraMs)) return 0;
  const sumar = n === undefined ? 1 : Math.max(0, Math.floor(Number(n) || 0));
  if (!sd.av || typeof sd.av !== 'object') sd.av = {};
  const hoy = avFechaLocal(ahoraMs);
  const previo = (sd.av.dia && sd.av.dia.fecha === hoy && Number.isFinite(sd.av.dia.n)) ? Math.max(0, Math.floor(sd.av.dia.n)) : 0;
  sd.av.dia = { fecha: hoy, n: previo + sumar };
  return sd.av.dia.n;
}

// --- Piezas de texto --------------------------------------------------------------------------

function avMonto(n) {
  const v = typeof n === 'string' ? Number(n.replace(',', '.')) : n;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) return '—';
  const r = Math.round(v * 100) / 100;
  return Number.isInteger(r) ? String(r) : r.toFixed(2).replace('.', ',');
}

function avFechaLegible(fecha, hhmm) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(fecha || ''));
  if (!m) return '';
  const a = Number(m[1]); const me = Number(m[2]); const di = Number(m[3]);
  const d = new Date(Date.UTC(a, me - 1, di));
  if (d.getUTCFullYear() !== a || d.getUTCMonth() !== me - 1 || d.getUTCDate() !== di) return '';
  const h = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  const hora = h && Number(h[1]) < 24 && Number(h[2]) < 60 ? ' a las ' + String(h[1]).padStart(2, '0') + ':' + h[2] : '';
  return AV_DIAS[d.getUTCDay()] + ' ' + di + ' de ' + AV_MESES[me - 1] + hora;
}

function avAhoraLegible(ahoraMs) {
  if (!Number.isFinite(ahoraMs)) return '';
  const d = new Date(ahoraMs - AV_UTC_MENOS_4_MS);
  const hhmm = String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
  return avFechaLegible(avFechaLocal(ahoraMs), hhmm);
}

function avCodigoCorto(ms) {
  const n = Number.isFinite(ms) ? Math.abs(Math.floor(ms)) % 1679616 : 0;
  return n.toString(36).toUpperCase().padStart(4, '0');
}

function avCotejoTexto(resultado) {
  if (resultado === 'simulado') return 'PRUEBA: cobro SIMULADO, no se movió dinero';
  if (resultado === 'cuadra') return 'comprobante: datos coinciden';
  if (resultado === 'no_cuadra') return 'comprobante: NO coinciden los datos';
  if (resultado === 'ilegible') return 'comprobante ilegible';
  if (resultado === 'sin_qr') return 'sin QR: se cobra al entregar o al recoger';
  if (resultado === 'qr_vencido') return 'QR vencido: coordinar el pago';
  if (resultado === 'sin_guardar') return 'comprobante sin guardar ni cotejar';
  return 'comprobante sin cotejar';
}

// El valor de la VARIABLE de plantilla del cotejo: el cuerpo de la plantilla ya dice «Comprobante: {{N}}», así que se quita la
// palabra repetida («NO coinciden los datos», «datos coinciden», «ilegible»). El texto libre (`avDetalle`) sigue con `avCotejoTexto`.
function avCotejoVariable(resultado) {
  return avCotejoTexto(resultado).replace(/^comprobante:?\s+/i, '');
}

// Teléfono legible, calculado SOLO con los dígitos: «+591 0000 0000» solo si empieza por 591 y tiene 11 dígitos. Con 12 a 15
// dígitos (otro país) «+» y los dígitos sin agrupar (no se conoce el largo del código de país); con 8 a 11 sin prefijo 591 solo
// los dígitos, sin «+» (no se puede saber el país). Devuelve '' si el valor trae letras o no tiene entre 8 y 15 dígitos.
function avTelefonoLegible(v) {
  const crudo = String(v === undefined || v === null ? '' : v);
  if (/\p{L}/u.test(crudo)) return '';
  const d = avDigitos(crudo);
  if (d.length < 8 || d.length > 15) return '';
  if (d.length === 11 && d.slice(0, 3) === '591') return '+591 ' + d.slice(3, 7) + ' ' + d.slice(7);
  return d.length >= 12 ? '+' + d : d;
}

function avModalidadTexto(m) {
  if (m === 'delivery') return 'Delivery';
  if (m === 'recojo') return 'Recojo en el local';
  return '—';
}

function avResultado(tipo, r) {
  const v = String(r === undefined || r === null ? '' : r);
  if (['cuadra', 'no_cuadra', 'ilegible', 'sin_cotejo', 'sin_guardar', 'sin_qr', 'qr_vencido', 'ya_cotejado', 'simulado'].indexOf(v) >= 0) return v;
  return tipo === 'pedido' ? 'sin_qr' : 'sin_cotejo';
}

function avLineas(lineas) {
  const out = [];
  for (const l of (Array.isArray(lineas) ? lineas : [])) {
    if (!l || typeof l !== 'object') continue;
    const c = Math.floor(Number(l.cantidad));
    out.push({ cantidad: Number.isFinite(c) && c >= 1 ? Math.min(c, 999) : 1, nombre: l.nombre, detalle: l.detalle });
    if (out.length >= 30) break;
  }
  return out;
}

/** Orden de variables de la plantilla: una permutación de `base`, en CSV o arreglo; si no lo es, `base`. */
function avOrden(valor, base) {
  if (valor === undefined || valor === null || valor === '') return { orden: base.slice(), valido: true };
  const lista = (Array.isArray(valor) ? valor : String(valor).split(/[,;\s]+/)).map((x) => String(x).trim().toLowerCase()).filter(Boolean);
  const ok = lista.length === base.length && base.every((b) => lista.indexOf(b) >= 0);
  return ok ? { orden: lista, valido: true } : { orden: base.slice(), valido: false };
}

// Clave de configuración → qué plantilla, idioma, forma y orden rige para el evento. NO HAY NOMBRE POR OMISIÓN: una plantilla
// sin configurar no se inventa; el evento falla cerrado (`plantilla_no_configurada_<evento>`) y los nombres reales viven en la
// configuración del negocio, no en el código.
//  - La clave de cada evento (`plantillaPedido`, `plantillaReserva`, `plantillaDerivacion`) manda; SOLO si falta (undefined o
//    null) rige el RESPALDO COMÚN `plantillaAviso` (y para el idioma, `idiomaPlantilla`, si falta el del evento). Una clave
//    vacía ('') es «sin plantilla» para ese evento y no cae al respaldo.
//  - La derivación NO hereda `plantillaReserva` (ni su idioma): exige `plantillaDerivacion` propia o el respaldo común.
//  - La forma de la reserva y de la derivación (`formaPlantillaReserva`, `formaPlantillaDerivacion`) es `cita` (4 variables:
//    destinatario, cuándo, detalle, código; la de por omisión) o `pedido` (las 4 variables de la plantilla de pedido, ver
//    `avVariablesDePedidoForma`); un valor que no es ninguna de las dos cae a `cita` y se anota `forma_invalida_<evento>`.
// `rol` (solo 'completo', solo en la reserva): las claves `*ReservaCompleto` pisan, una por una, las de la reserva.
function avConfigPlantilla(tipo, c, errores, rol) {
  const texto = (v) => String(v === undefined || v === null ? '' : v).trim();
  const falta = (v) => v === undefined || v === null;
  const elegir = (propia) => (falta(propia) ? texto(c.plantillaAviso) : texto(propia));
  const idiomaDe = (propio) => texto(propio) || texto(c.idiomaPlantilla) || 'es';
  let nombre; let idioma; let ordenCsv; let base; let evento; let forma = 'cita';
  const formaDe = (v, nombreClave) => {
    const f = texto(v).toLowerCase();
    if (f === '' || f === 'cita') return 'cita';
    if (f === 'pedido') return 'pedido';
    if (f === 'solicitud' && evento === 'reserva') return 'solicitud';
    errores.push('forma_invalida_' + (nombreClave || evento));
    return 'cita';
  };
  if (tipo === 'pedido' || tipo === 'comprobante') {
    evento = 'pedido';
    nombre = elegir(c.plantillaPedido);
    idioma = idiomaDe(c.idiomaPlantillaPedido);
    ordenCsv = c.ordenPedido; base = AV_ORDEN_PEDIDO;
  } else if (tipo === 'reserva') {
    evento = 'reserva';
    nombre = elegir(c.plantillaReserva);
    idioma = idiomaDe(c.idiomaPlantillaReserva);
    forma = formaDe(c.formaPlantillaReserva);
    if (rol === 'completo') {
      if (texto(c.plantillaReservaCompleto)) nombre = texto(c.plantillaReservaCompleto);
      if (texto(c.idiomaPlantillaReservaCompleto)) idioma = texto(c.idiomaPlantillaReservaCompleto);
      if (!falta(c.formaPlantillaReservaCompleto) && texto(c.formaPlantillaReservaCompleto)) forma = formaDe(c.formaPlantillaReservaCompleto, 'reserva_completo');
    }
    // La forma `solicitud` lleva el teléfono del cliente y es SOLO del rol `completo`: para cualquier otro rol (cocina), aunque la configure
    // `formaPlantillaReserva`, degrada a `pedido` (sin teléfono). `rol` ausente = la del evento, sin degradar.
    if (forma === 'solicitud' && rol !== undefined && rol !== 'completo') forma = 'pedido';
    ordenCsv = c.ordenReserva; base = forma === 'pedido' ? AV_ORDEN_PEDIDO : (forma === 'solicitud' ? AV_ORDEN_SOLICITUD : AV_ORDEN_AGENDA);
  } else {
    evento = 'derivacion';
    nombre = elegir(c.plantillaDerivacion);
    idioma = idiomaDe(c.idiomaPlantillaDerivacion);
    forma = formaDe(c.formaPlantillaDerivacion);
    ordenCsv = c.ordenDerivacion; base = forma === 'pedido' ? AV_ORDEN_PEDIDO : AV_ORDEN_AGENDA;
  }
  const o = avOrden(ordenCsv, base);
  if (!o.valido) errores.push('orden_invalido_' + evento);
  const valida = /^[a-z0-9_]{1,512}$/.test(nombre);
  if (nombre && !valida) errores.push('plantilla_invalida');
  return { nombre: valida ? nombre : '', configurada: nombre !== '', evento, idioma, forma, orden: o.orden };
}

// Un ítem compacto: «2 × Taco (sin cebolla)». Lo usan `avItemsCompactos` y las líneas de la plantilla por líneas.
function avPiezaItem(l, opc) {
  const nota = avLimpio(l.detalle, 80, opc);
  return l.cantidad + ' × ' + (avLimpio(l.nombre, 60, opc) || 'ítem') + (nota ? ' (' + nota + ')' : '');
}

// Los ítems compactos («2 × Taco (sin cebolla), 1 × Queso») que caben en `presupuesto` caracteres. Se corta POR ÍTEM: si no
// entran todos, la lista termina en «… y N más» (como `avDetalle`), nunca a mitad de un ítem. '' si ni la marca cabe.
function avItemsCompactos(lineas, opc, presupuesto) {
  const piezas = lineas.map((l) => avPiezaItem(l, opc));
  for (let k = piezas.length; k >= 0; k--) {
    const resto = piezas.length - k;
    const texto = piezas.slice(0, k).join(', ') + (resto > 0 ? (k > 0 ? ', ' : '') + '… y ' + resto + ' más' : '');
    if (texto.length <= presupuesto) return texto;
  }
  return '';
}

// La variable `modalidad` ({{3}} del pedido) por ROL: con la ventana cerrada es lo único del detalle que llega.
//  - `completo`, SIEMPRE (delivery o recojo): la modalidad (en delivery, «a <dirección> (<referencia>)»), quién recibe o
//    retira, su celular, las coordenadas de la ubicación compartida (en su propio segmento: no se cortan) y los ítems
//    compactos;
//  - `cocina`: modalidad + los ítems compactos con sus notas; SIN teléfono, dirección, nombre completo ni coordenadas.
// Sigue siendo UNA variable: sin saltos de línea, saneada como las demás y con el tope de la variable (500). Los segmentos
// del cliente van primero y los ítems ocupan lo que sobra (cortados por ítem, con «… y N más»).
// Nota: depende de que quien la llama termine en `avPlantilla`, que vuelve a sanear la variable (aquí no se garantiza el saneo final).
function avModalidadVariable(d, dest, opc, sinItems) {
  const tope = 500;
  const base = avModalidadTexto(d.modalidad);
  const delivery = d.modalidad === 'delivery';
  let segmentos = [base];
  let mapa = '';
  let posCoord = -1;
  if (dest.rol === 'completo') {
    const dir = delivery ? avLimpio(d.direccion, 160) : '';
    const ref = delivery ? avLimpio(d.referencia, 100) : '';
    const quien = avLimpio(d.nombre, 60);
    const tel = avDigitos(d.telefono);
    const coord = delivery ? avLimpio(d.coordenadas, 60) : '';
    // Con una ubicación válida (dos números, nunca texto del cliente) el enlace al mapa reemplaza a las coordenadas crudas.
    mapa = delivery ? avEnlaceDeUbicacion(d.ubicacion) : '';
    const telLegible = avTelefonoLegible(d.telefono);
    segmentos = [
      base + (dir ? ' a ' + dir : '') + (ref ? ' (' + ref + ')' : ''),
      quien ? (delivery ? 'recibe ' : 'cliente ') + quien : '',
      tel ? 'cel ' + (telLegible || tel) : '',
      coord,
    ].filter(Boolean);
    posCoord = coord ? segmentos.length - 1 : -1;
  }
  // La nota del cliente desde la pagina del catalogo (`notaPedido`) es una nota de cocina: la ven los dos roles (a cocina,
  // sin numeros largos). Va con los segmentos fijos, para que los items se corten antes que ella.
  const nota = typeof d.notaPedido === 'string' ? avLimpio(d.notaPedido, 100, opc) : '';
  if (nota) segmentos.push('nota: ' + nota);
  // El enlace va entero o no va: se prueba en el lugar de las coordenadas y, si con él lo fijo pasa del tope, se conservan las
  // coordenadas. No pasa por `avLimpio` (volvería «[enlace omitido]»); lo demás ya viene saneado por segmento.
  if (mapa) {
    const conMapa = segmentos.slice();
    const seg = 'mapa: ' + mapa;
    if (posCoord >= 0) conMapa[posCoord] = seg; else conMapa.splice(Math.min(3, conMapa.length), 0, seg);
    const fijoMapa = conMapa.join(' · ');
    if (fijoMapa.length <= tope) {
      if (sinItems === true) return fijoMapa;
      const itemsM = avItemsCompactos(avLineas(d.lineas), opc, tope - fijoMapa.length - 3);
      return itemsM ? fijoMapa + ' · ' + itemsM : fijoMapa;
    }
  }
  const fijo = segmentos.join(' · ');
  if (sinItems === true) return avParametro(fijo, tope, opc);
  const items = avItemsCompactos(avLineas(d.lineas), opc, tope - fijo.length - 3);
  return avParametro(items ? fijo + ' · ' + items : fijo, tope, opc);
}

// Reserva y derivación con la FORMA `pedido` (`formaPlantillaReserva` / `formaPlantillaDerivacion`): llenan las cuatro
// variables de la plantilla de pedido («Se registró un pedido en …: Pedido: {{1}}. Total de la comida: {{2}}. Modalidad:
// {{3}}. Comprobante: {{4}}.»), con textos fijos que no afirman nada: una reserva es siempre una SOLICITUD y no hay cobro.
// El texto fijo de la plantilla («Se registró un pedido… antes de despachar») lo pone Meta, no este código.
// Las marcas de una reserva para quien la lee en el local (texto fijo, sin nada del cliente): el grupo de más de `maxPersonasReserva` y el
// día lleno (`topeReservasDia`) YA NO se derivan al cliente: se anotan y el local las revisa.
function avMarcasReserva(r) {
  const m = [];
  if (r && r.grupoGrande === true) m.push('GRUPO GRANDE');
  if (r && r.diaLleno === true) m.push('VARIAS RESERVAS HOY DE ESTE NÚMERO/revisar');
  // Reserva de mañana (antes de `reservaDesde`, dato del negocio): una nota DENTRO del mismo aviso, 0 mensajes extra.
  if (r && typeof r.reservaManana === 'string' && /^\d{2}:\d{2}$/.test(r.reservaManana)) m.push('Reserva de mañana (antes de las ' + r.reservaManana + '): contactar para confirmar o cambiar la hora');
  // C-13 (06/11/2026): una marca de origen ya redactada por quien arma la reserva (`marcaOrigen`) va en el MISMO aviso, en la variable de notas; 0 mensajes extra.
  if (r && typeof r.marcaOrigen === 'string' && avLimpio(r.marcaOrigen, 80)) m.push(avLimpio(r.marcaOrigen, 80));
  return m;
}
function avVariablesDeForma(tipo, d, dest, ahoraMs) {
  const opc = { cocina: dest.rol === 'cocina' };
  if (tipo === 'reserva') {
    const r = (d.reserva && typeof d.reserva === 'object') ? d.reserva : {};
    const p = Math.floor(Number(r.personas));
    const cod = avLimpio(d.codigo, 20);
    const partes = [
      Number.isFinite(p) && p >= 1 ? p + (p === 1 ? ' persona' : ' personas') : 'personas sin indicar',
      avFechaLegible(r.fecha, r.hora) || 'fecha sin indicar',
      avLimpio(r.zona, 40, opc),
    ].filter(Boolean);
    // Las marcas (grupo grande, día lleno, reserva de mañana y origen del anuncio) van en `modalidad` (tope 500) y no en `items` (tope 200): juntas se cortaban a mitad de la nota.
    const marcas = avMarcasReserva(r);
    // QUIÉN reserva (22/11/2026, reclamo de Andres; R2 intacta): el rol `completo` lleva nombre y teléfono; `cocina`, solo el primer nombre y nunca el teléfono.
    const quienReserva = avClienteDeConsulta(Object.assign({}, d, { nombre: r.nombre || d.nombre }), dest);
    const aQuienReserva = quienReserva.nombre + (quienReserva.telefono ? ' (' + quienReserva.telefono + ')' : '');
    return {
      items: avParametro('SOLICITUD DE RESERVA' + (cod ? ' ' + cod : '') + ': ' + partes.join(', '), 200),
      total: avParametro('sin cobro', 30),
      modalidad: avParametro('reserva de mesa por confirmar con el cliente ' + aQuienReserva + (marcas.length ? ' — ' + marcas.join(', ') : ''), 500),
      cotejo: avParametro('no aplica', 80),
    };
  }
  const cod = avLimpio(d.codigo, 20) || avCodigoCorto(ahoraMs);
  const motivo = avLimpio(d.motivo, 120, opc);
  // A QUIÉN RESPONDER (Andres, 07/11/2026: el aviso llegaba sin ningún dato de la persona). Mismas reglas que la forma `solicitud` de la reserva: el teléfono
  // solo para el rol `completo`; `cocina` ve el primer nombre y nunca el teléfono.
  const quien = avClienteDeConsulta(d, dest);
  const aQuien = quien.nombre + (quien.telefono ? ' · ' + quien.telefono : '');
  // `comprobante: true`: no es una consulta, es la foto de un comprobante que el flujo no pudo revisar porque cambio el modo de cobro.
  const esComprobante = d.comprobante === true;
  if (esComprobante) {
    return {
      items: avParametro('COMPROBANTE ' + cod + (motivo ? ': ' + motivo : ''), 200),
      total: avParametro('sin cobro', 30),
      modalidad: avParametro('el cliente envió un comprobante que no se pudo revisar (cambió el modo de cobro); responder a ' + aQuien + ' por WhatsApp', 500),
      cotejo: avParametro('no aplica', 80),
    };
  }
  // UNA CONSULTA (07/11/2026, decisión de Andres: mientras WAM no apruebe una plantilla propia, se reescriben las VARIABLES): con el texto fijo de la plantilla de
  // pedido («Se registró un pedido… Pedido: {{1}}…») el local debe leer de entrada que NO es un pedido, a quién y qué tiene que hacer: responderle por WhatsApp.
  return {
    items: avParametro('NO ES UN PEDIDO — consulta ' + cod + ': ' + (motivo || 'el cliente pide hablar con una persona'), 200),
    total: avParametro('sin cobro', 30),
    modalidad: avParametro('responder a ' + aQuien + ' por WhatsApp', 500),
    cotejo: avParametro('no aplica', 80),
  };
}

// El cliente de una consulta, ya saneado por rol: `{nombre, telefono, motivo}`. `nombre` es el de perfil (o el que dio) con `avLimpio`; vacío = «cliente». `telefono`
// es el legible (`avTelefonoLegible`) SOLO para el rol `completo`; para `cocina`, el primer nombre y '' (sin teléfono). Queda listo para mapear, más adelante, a la
// plantilla propia de consultas (en revisión de Meta: {{1}} cliente, {{2}} motivo, {{3}} consulta); hoy NO se usa con ella.
function avClienteDeConsulta(d, dest) {
  const x = d && typeof d === 'object' ? d : {};
  const opc = { cocina: !dest || dest.rol === 'cocina' };
  const crudo = x.nombre || x.nombrePerfil || '';
  const nombre = (dest && dest.rol === 'completo' ? avLimpio(crudo, 60) : avPrimerNombre(crudo, opc)) || 'cliente';
  const tel = dest && dest.rol === 'completo' ? (avTelefonoLegible(x.telefono || x.from) || '') : '';
  return { nombre: nombre, telefono: tel, motivo: avLimpio(x.motivo, 120, opc) };
}

// Reserva con la FORMA `solicitud` (plantilla `solicitud_reserva`, 5 variables). Cada una se recorta por campo para que Meta nunca la
// rechace por largo. Es una SOLICITUD por confirmar: ninguna variable dice «confirmada» (y la red de prohibidas las revisa, `avLimpio`).
// El teléfono del cliente va SOLO al rol `completo`; para `cocina` queda «—» (y sus números largos se quitan de cualquier campo).
function avVariablesSolicitud(d, dest) {
  const opc = { cocina: dest.rol === 'cocina' };
  const r = (d.reserva && typeof d.reserva === 'object') ? d.reserva : {};
  const p = Math.floor(Number(r.personas));
  const cod = avLimpio(d.codigo, 20);
  const nombre = (dest.rol === 'cocina' ? avPrimerNombre(r.nombre || d.nombre, opc) : avLimpio(r.nombre || d.nombre, 60)) || 'cliente';
  const zona = avLimpio(r.zona, 40, opc);
  const cuando = avFechaLegible(r.fecha, r.hora) || 'fecha sin indicar';
  const tel = dest.rol === 'completo' ? avDigitos(d.telefono) : '';
  const extras = avMarcasReserva(r).concat([
    avLimpio(r.celebracion, 120, opc) ? 'Celebración: ' + avLimpio(r.celebracion, 120, opc) : '',
    avLimpio(r.requerimiento, 150, opc) ? 'Pedido especial: ' + avLimpio(r.requerimiento, 150, opc) : '',
  ]).filter(Boolean);
  return {
    cliente: avParametro((cod ? cod + ' · ' : '') + nombre, 90),
    personas: avParametro(Number.isFinite(p) && p >= 1 ? p + (p === 1 ? ' persona' : ' personas') : 'personas sin indicar', 30),
    cuando: avParametro(cuando + (zona ? ', ' + zona : ''), 100),
    telefono: avParametro(tel && tel.length >= 8 && tel.length <= 15 ? (avTelefonoLegible(d.telefono) || tel) : '', 20),
    nota: avParametro(extras.length ? extras.join(' · ') : 'sin datos adicionales', 300),
  };
}

// Las cuatro variables, ya saneadas, por token. `rol` decide cuánto se muestra.
function avVariables(tipo, d, dest, resultado, ahoraMs, forma) {
  const opc = { cocina: dest.rol === 'cocina' };
  if (forma === 'solicitud' && tipo === 'reserva') return avVariablesSolicitud(d, dest);
  if (forma === 'pedido' && (tipo === 'reserva' || tipo === 'transferencia')) return avVariablesDeForma(tipo, d, dest, ahoraMs);
  const nombreDe = (n) => (dest.rol === 'cocina' ? avPrimerNombre(n, opc) : avLimpio(n, 60)) || 'cliente';
  // «Nombre (+591…)» (22/11/2026, reclamo de Andres: todo aviso a recepción lleva nombre Y teléfono): el teléfono va SOLO al rol `completo`; `cocina` conserva el primer nombre sin teléfono (R2).
  // `max` (solo rol completo): el nombre se recorta ANTES de sumar el teléfono. El teléfono nunca se recorta.
  const telParte = () => {
    const tel = dest.rol === 'completo' ? avDigitos(d.telefono || d.from) : '';
    return tel.length >= 8 && tel.length <= 15 ? ' (' + (avTelefonoLegible(d.telefono || d.from) || '+' + tel) + ')' : '';
  };
  const nombreConTel = (n, max) => (dest.rol === 'completo' ? (avLimpio(n, max === undefined ? 50 : max) || 'cliente') : nombreDe(n)) + telParte();
  if (tipo === 'pedido' || tipo === 'comprobante') {
    const lineas = avLineas(d.lineas);
    const n = lineas.reduce((a, l) => a + l.cantidad, 0);
    const cod = avLimpio(d.codigo, 20) || '—';
    return {
      items: avParametro((resultado === 'simulado' ? 'PRUEBA · ' : '') + 'N.º ' + cod + (n > 0 ? ' de ' + n + (n === 1 ? ' ítem' : ' ítems') : ''), 60),
      total: avParametro('Bs ' + avMonto(d.total) + (resultado === 'simulado' ? ' (SIMULADO)' : ''), 30),
      modalidad: avModalidadVariable(d, dest, opc),
      cotejo: avParametro(avCotejoVariable(resultado), 80),
    };
  }
  const destinatario = avParametro(dest.nombre || 'equipo', 40);
  if (tipo === 'reserva') {
    const r = (d.reserva && typeof d.reserva === 'object') ? d.reserva : {};
    const p = Math.floor(Number(r.personas));
    // PRIORIDAD en `detalle` (200): las marcas del final («GRUPO GRANDE», «VARIAS RESERVAS…», «Reserva de mañana…», el origen) y el teléfono NUNCA se cortan; el espacio que queda lo reparten el nombre (hasta 50, mínimo 8)
    // y, con lo que sobre, la zona. Si las marcas solas no caben, ceden primero la zona y el nombre. (Antes el nombre de 60 + el teléfono empujaban las marcas fuera de las 200.)
    const marcasReserva = avMarcasReserva(r);
    const inicio = 'Reserva ' + (Number.isFinite(p) && p >= 1 ? p + (p === 1 ? ' persona' : ' personas') : '—');
    const colaMarcas = marcasReserva.length ? ' · ' + marcasReserva.join(' · ') : '';
    const largoTel = avLargo(telParte());
    const libre = 200 - avLargo(inicio) - avLargo(colaMarcas) - 3 - largoTel;
    const nombreMax = dest.rol === 'completo' ? Math.max(8, Math.min(50, libre)) : 60;
    const nombreTxt = nombreConTel(r.nombre || d.nombre, nombreMax);
    const sobra = 200 - avLargo(inicio) - avLargo(colaMarcas) - 3 - avLargo(nombreTxt) - 3;
    const zonaTxt = sobra >= 1 ? avCortar(avLimpio(r.zona, 40, opc), sobra) : '';
    const partes = [inicio, nombreTxt, zonaTxt].concat(marcasReserva).filter(Boolean);
    return {
      destinatario,
      cuando: avParametro(avFechaLegible(r.fecha, r.hora), 70),
      detalle: avParametro(partes.join(' · '), 200),
      codigo: avParametro(avLimpio(d.codigo, 20), 20),
    };
  }
  const motivo = avLimpio(d.motivo, 120, opc);
  return {
    destinatario,
    cuando: avParametro(avAhoraLegible(ahoraMs), 70),
    detalle: avParametro([d.comprobante === true ? 'Comprobante de cliente (no se pudo revisar)' : 'Consulta de cliente', nombreConTel(d.nombre), motivo ? 'Nota del cliente: ' + motivo : ''].filter(Boolean).join(' · '), 200),
    codigo: avParametro(avLimpio(d.codigo, 20) || avCodigoCorto(ahoraMs), 20),
  };
}

// PLANTILLAS POR LÍNEAS (aditivo, 24/10): `plantillasPedidoLineas` = CSV «2:nombre,4:nombre,6:nombre». Cada plantilla trae el
// salto de línea FIJO en su cuerpo y UNA variable por línea de producto; las variables nunca llevan saltos. Sin la clave (vacía o
// ausente) el pedido sale como siempre. Devuelve `{ 2: 'nombre', 4: …, 6: … }` solo con los tamaños válidos.
const AV_TAMANOS_LINEAS = [2, 4, 6];
function avPlantillasLineas(valor) {
  const out = {};
  const partes = String(valor === undefined || valor === null ? '' : valor).split(/[,;]+/);
  for (const tok of partes) {
    const i = tok.indexOf(':');
    if (i < 0) continue;
    const k = Number(tok.slice(0, i).trim());
    const nombre = tok.slice(i + 1).trim();
    if (AV_TAMANOS_LINEAS.indexOf(k) >= 0 && /^[a-z0-9_]{1,512}$/.test(nombre)) out[k] = nombre;
  }
  return out;
}

/** El menor tamaño (2, 4 o 6) que cabe `n` productos; con más de 6 productos, 6 (la última línea dice «… y K más»). */
function avTamanoLineas(n) {
  for (const t of AV_TAMANOS_LINEAS) if (n <= t) return t;
  return AV_TAMANOS_LINEAS[AV_TAMANOS_LINEAS.length - 1];
}

// Las variables de la plantilla por líneas, en su orden fijo: {{1}} pedido y total · {{2}} modalidad por rol (sin ítems) ·
// {{3}}…{{N+2}} un producto por variable («—» en las sobrantes; si sobran productos, la última dice «… y K más») · {{N+3}} cotejo.
function avVariablesLineas(d, dest, resultado, tamano) {
  const opc = { cocina: dest.rol === 'cocina' };
  const lineas = avLineas(d.lineas);
  const n = lineas.reduce((a, l) => a + l.cantidad, 0);
  const cod = avLimpio(d.codigo, 20) || '—';
  const primera = avParametro(
    (resultado === 'simulado' ? 'PRUEBA · ' : '') + 'N.º ' + cod + (n > 0 ? ' de ' + n + (n === 1 ? ' ítem' : ' ítems') : '')
    + '. Total de la comida: Bs ' + avMonto(d.total) + (resultado === 'simulado' ? ' (SIMULADO)' : ''), 120);
  const vars = [primera, avModalidadVariable(d, dest, opc, true)];
  const cuantos = lineas.length;
  for (let k = 0; k < tamano; k++) {
    if (cuantos > tamano && k === tamano - 1) vars.push(avParametro('… y ' + (cuantos - (tamano - 1)) + ' más', 40));
    else if (k < cuantos) vars.push(avParametro(avPiezaItem(lineas[k], opc), 200, opc));
    else vars.push('—');
  }
  // El cuerpo de la plantilla ya dice «Comprobante: {{N+3}}.»: sin la palabra repetida («Comprobante: comprobante: datos coinciden»).
  vars.push(avParametro(avCotejoVariable(resultado), 80));
  return vars;
}

// El enlace al mapa de la ubicación compartida (PR-A 05/10). Se arma SOLO con dos números —nunca con texto del cliente— y por eso NO pasa por
// `avLimpio` (que cambia toda URL por «[enlace omitido]»); a cambio se valida con la forma exacta y se devuelve '' ante cualquier duda: tipos
// que no son número, fuera de rango, no finitos o (0, 0) (el «punto nulo» de un GPS sin fijar). Solo lo usa el detalle de texto del rol `completo`:
// la variable de modalidad de la plantilla (ventana cerrada, rol completo) también lo lleva (`avModalidadVariable`).
const AV_FORMA_ENLACE_MAPA = /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=-?\d{1,2}\.\d{6}%2C-?\d{1,3}\.\d{6}$/;
function avEnlaceDeUbicacion(u) {
  if (!u || typeof u !== 'object') return '';
  const lat = u.lat;
  const lng = u.lng;
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) return '';
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return '';
  const url = 'https://www.google.com/maps/search/?api=1&query=' + lat.toFixed(6) + '%2C' + lng.toFixed(6);
  return AV_FORMA_ENLACE_MAPA.test(url) ? url : '';
}

// Detalle completo en texto libre. Cada pieza dinámica pasa por `avLimpio`; el cierre va al final.
function avDetalle(tipo, d, rol, resultado, ahoraMs) {
  const opc = { cocina: rol === 'cocina' };
  const completo = rol === 'completo';
  const lineas = [];
  const nombre = completo ? avLimpio(d.nombre, 60) : avPrimerNombre(d.nombre, opc);
  const tel = avDigitos(d.telefono);
  const cliente = () => {
    if (completo) return 'Cliente: ' + (nombre || 'sin nombre') + (tel ? ' · tel ' + (avTelefonoLegible(d.telefono) || tel) : '');
    return nombre ? 'Cliente: ' + nombre : '';
  };
  let cierre = '';
  if (tipo === 'pedido' || tipo === 'comprobante') {
    const cod = avLimpio(d.codigo, 20) || '—';
    lineas.push(resultado === 'simulado'
      ? 'PEDIDO DE PRUEBA N.º ' + cod + ' (cobro SIMULADO: no se movió dinero)'
      : 'Pedido N.º ' + cod + ' (' + avCotejoTexto(resultado) + ')');
    lineas.push(cliente());
    if (d.modalidad === 'delivery') {
      const dir = completo ? avLimpio(d.direccion, 200) : '';
      const ref = completo ? avLimpio(d.referencia, 120) : '';
      lineas.push('Entrega: delivery' + (dir ? ' a ' + dir : '') + (ref ? ' (' + ref + ')' : ''));
      // Las coordenadas de la ubicación compartida van en su propia línea, solo para el rol completo.
      const coord = completo ? avLimpio(d.coordenadas, 80) : '';
      if (coord) lineas.push(coord.charAt(0).toUpperCase() + coord.slice(1));
      // El enlace al mapa: solo el rol completo y solo con una ubicación válida (de los números, no del texto de `coordenadas`).
      const mapa = completo ? avEnlaceDeUbicacion(d.ubicacion) : '';
      if (mapa) lineas.push('Ver en el mapa: ' + mapa);
    } else if (d.modalidad === 'recojo') {
      lineas.push('Entrega: recojo en el local');
    }
    lineas.push('Ítems:');
    const todas = avLineas(d.lineas);
    let largo = 0;
    for (let i = 0; i < todas.length; i++) {
      const l = todas[i];
      const nota = avLimpio(l.detalle, 120, opc);
      const linea = '• ' + l.cantidad + ' × ' + (avLimpio(l.nombre, 80, opc) || 'ítem') + (nota ? ' (' + nota + ')' : '');
      if (largo + linea.length > 2200) { lineas.push('• … y ' + (todas.length - i) + ' más'); break; }
      lineas.push(linea);
      largo += linea.length + 1;
    }
    if (!todas.length) lineas.push('• (sin ítems)');
    // La nota del cliente (`notaPedido`, de la pagina del catalogo): la ven completo y cocina (sin numeros largos para cocina).
    const notaPedido = typeof d.notaPedido === 'string' ? avLimpio(d.notaPedido, 300, opc) : '';
    if (notaPedido) lineas.push('Nota del cliente: «' + notaPedido + '»');
    lineas.push('Total de la comida: Bs ' + avMonto(d.total));
    if (completo && Array.isArray(d.diferencias) && d.diferencias.length) {
      const dif = d.diferencias.slice(0, 6).map((x) => avLimpio(x, 100)).filter(Boolean).join('; ');
      if (dif) lineas.push('Diferencias: ' + dif);
    }
    cierre = resultado === 'sin_qr' ? AV_CIERRE_SIN_QR : resultado === 'qr_vencido' ? AV_CIERRE_QR_VENCIDO : (resultado === 'simulado' ? AV_CIERRE_SIMULADO : AV_CIERRE_PAGO);
  } else if (tipo === 'reserva') {
    const r = (d.reserva && typeof d.reserva === 'object') ? d.reserva : {};
    const p = Math.floor(Number(r.personas));
    const cod = avLimpio(d.codigo, 20);
    lineas.push('Solicitud de reserva' + (cod ? ' N.º ' + cod : ''));
    lineas.push('• ' + (avFechaLegible(r.fecha, r.hora) || 'fecha sin indicar'));
    lineas.push('• ' + (Number.isFinite(p) && p >= 1 ? p + (p === 1 ? ' persona' : ' personas') : 'personas sin indicar')
      + (avLimpio(r.zona, 40, opc) ? ', ' + avLimpio(r.zona, 40, opc) : ''));
    const aNombre = completo ? avLimpio(r.nombre || d.nombre, 60) : avPrimerNombre(r.nombre || d.nombre, opc);
    lineas.push('• A nombre de ' + (aNombre || 'sin nombre'));
    if (avMarcasReserva(r).length) lineas.push('• ' + avMarcasReserva(r).join(' · '));
    if (avLimpio(r.celebracion, 120, opc)) lineas.push('• Celebración: ' + avLimpio(r.celebracion, 120, opc));
    if (avLimpio(r.requerimiento, 200, opc)) lineas.push('• Pedido especial: ' + avLimpio(r.requerimiento, 200, opc));
    if (completo && tel) lineas.push('Cliente: tel ' + (avTelefonoLegible(d.telefono) || tel));
    cierre = AV_CIERRE_RESERVA;
  } else {
    const cod = avLimpio(d.codigo, 20) || avCodigoCorto(ahoraMs);
    lineas.push((d.comprobante === true ? 'Comprobante de un cliente (no se pudo revisar: cambió el modo de cobro) N.º ' : 'Consulta de un cliente N.º ') + cod);
    lineas.push(cliente());
    const motivo = avLimpio(d.motivo, 300, opc);
    if (motivo) lineas.push('Nota del cliente: «' + motivo + '»');
    cierre = AV_CIERRE_DERIVACION;
  }
  lineas.push(cierre);
  // Última red: nada que coincida con la lista de palabras prohibidas sale en el detalle.
  return avSinProhibidas(lineas.filter(Boolean).join('\n')).trim();
}

// --- Plantillas en viñetas (07/11/2026) -------------------------------------------------------

// Las plantillas en viñetas que RIGEN para este negocio: el nombre, solo si es válido y su estado es exactamente `APPROVED`; si no, ''.
function avVinetas(c) {
  const texto = (v) => String(v === undefined || v === null ? '' : v).trim();
  const activa = (clave) => {
    const n = texto(c[clave]);
    // El estado vale EXACTAMENTE `APPROVED` (el valor de Meta): «approved», « APPROVED» o cualquier otro texto no la activan.
    return /^[a-z0-9_]{1,512}$/.test(n) && c[clave + 'Estado'] === 'APPROVED' ? n : '';
  };
  return {
    pedidoMapa: activa('plantillaPedidoMapa'),
    pedidoLista: activa('plantillaPedidoLista'),
    reserva: activa('plantillaReservaLista'),
    consulta: activa('plantillaConsultaAtencion'),
    idioma: texto(c.idiomaPlantillasVinetas) || 'es',
  };
}

// El parámetro del botón «Ver en Google Maps» (va al final de `…&query=`): «lat%2Clon» con 6 decimales. Sale SOLO de dos números
// (`avEnlaceDeUbicacion`, nunca de texto del cliente) y se valida con su forma exacta; '' ante cualquier duda.
const AV_FORMA_PARAMETRO_MAPA = /^-?\d{1,2}\.\d{6}%2C-?\d{1,3}\.\d{6}$/;
function avParametroDeUbicacion(u) {
  const url = avEnlaceDeUbicacion(u);
  const i = url.indexOf('query=');
  const p = i >= 0 ? url.slice(i + 6) : '';
  return AV_FORMA_PARAMETRO_MAPA.test(p) ? p : '';
}

// Los ítems del pedido en UNA línea, separados por « · », con tope de 500 caracteres: se corta POR ÍTEM y la lista termina en
// « … y K más» (K = productos que no entraron); nunca a mitad de un producto.
function avItemsEnLinea(lineas, opc, max) {
  const tope = Number.isFinite(max) ? Math.max(0, Math.min(500, Math.floor(max))) : 500;
  const piezas = lineas.map((l) => avPiezaItem(l, opc));
  if (!piezas.length) return 'sin ítems';
  for (let k = piezas.length; k >= 0; k--) {
    const resto = piezas.length - k;
    const t = piezas.slice(0, k).join(' · ') + (resto > 0 ? (k > 0 ? ' ' : '') + '… y ' + resto + ' más' : '');
    if (Array.from(t).length <= tope) return t;
  }
  return '… y ' + piezas.length + ' más';
}

// EL CUERPO ENTERO DE UNA PLANTILLA NO PASA DE 1024 CARACTERES (Meta, error 132005); el tope de 500 es por variable. El texto fijo del cuerpo de
// `pedido_lista` / `pedido_lista_mapa` mide 171 (medido sobre el aprobado, sin las `{{n}}`); con el margen, lo que queda para las 6 variables:
const AV_CUERPO_MAX = 1024;
const AV_FIJO_PEDIDO_VINETAS = 171;
const AV_MARGEN_CUERPO = 40;
// Lo mínimo que se quiere para los ítems antes de empezar a recortar {{3}}: todos si caben en esto, o al menos esto.
const AV_ITEMS_MINIMO = 150;
const avLargo = (s) => Array.from(String(s)).length;

// {{3}} de la plantilla en viñetas por NIVEL de recorte (0 = entero): 1 sin la nota, 2 sin la referencia, 3 con la dirección corta (60), 4 solo la
// modalidad. El enlace del mapa («mapa: <enlace>», solo rol `completo` cuando no va en el botón) va entero o no va y nunca pasa por `avLimpio`
// (volvería «[enlace omitido]»): `avPlantilla` lo conserva con `avParametroConMapa`.
function avModalidadVineta(d, dest, opc, enlaceMapa, nivel, conBoton) {
  const segmentos = [avModalidadTexto(d.modalidad)];
  if (dest.rol === 'completo' && d.modalidad === 'delivery') {
    const dir = nivel >= 4 ? '' : avLimpio(d.direccion, nivel >= 3 ? 60 : 160);
    const ref = nivel >= 2 ? '' : avLimpio(d.referencia, 100);
    segmentos[0] += (dir ? ' a ' + dir : '') + (ref ? ' (' + ref + ')' : '');
    const coord = enlaceMapa || conBoton ? '' : avLimpio(d.coordenadas, 60);
    if (coord) segmentos.push(coord);
  }
  const nota = nivel >= 1 || typeof d.notaPedido !== 'string' ? '' : avLimpio(d.notaPedido, 100, opc);
  if (nota) segmentos.push('nota: ' + nota);
  const texto = avParametro(segmentos.join(' · '), 500 - (enlaceMapa ? avLargo(' · mapa: ' + enlaceMapa) : 0), opc);
  return enlaceMapa ? texto + ' · mapa: ' + enlaceMapa : texto;
}

// Las 6 variables del cuerpo de `pedido_lista_mapa` / `pedido_lista`, en su orden. `enlaceMapa`: el enlace al mapa que va en {{3}} (solo cuando
// la ubicación es válida y NO hay botón); '' si la ubicación va en el botón (`conBoton`: tampoco van las coordenadas) o no hay. {{5}} se ajusta al presupuesto del cuerpo (≤ 1024).
function avVariablesVinetaPedido(d, dest, resultado, ahoraMs, enlaceMapa, conBoton) {
  const opc = { cocina: dest.rol === 'cocina' };
  const base = avVariables('pedido', d, dest, resultado, ahoraMs, 'cita');
  const quien = avClienteDeConsulta(d, dest);
  const cliente = avParametro(quien.nombre + (quien.telefono ? ' · ' + quien.telefono : ''), 100);
  const lineas = avLineas(d.lineas);
  const itemsEnteros = avLargo(avItemsEnLinea(lineas, opc));
  const libre = AV_CUERPO_MAX - AV_FIJO_PEDIDO_VINETAS - AV_MARGEN_CUERPO - avLargo(base.items) - avLargo(base.total) - avLargo(cliente) - avLargo(base.cotejo);
  let modalidad = '';
  for (let nivel = 0; nivel <= 4; nivel++) {
    modalidad = avModalidadVineta(d, dest, opc, enlaceMapa, nivel, conBoton);
    if (libre - avLargo(modalidad) >= Math.min(itemsEnteros, AV_ITEMS_MINIMO)) break;
  }
  const items = avParametro(avItemsEnLinea(lineas, opc, libre - avLargo(modalidad)), 500, opc);
  return [base.items, base.total, modalidad, cliente, items, base.cotejo];
}

// La plantilla en viñetas de este evento y destinatario, o `null` si no rige (sin clave, sin `APPROVED` o datos que no sirven).
function avPlantillaVineta(tipo, d, dest, resultado, ahoraMs, c) {
  const v = avVinetas(c);
  if (tipo === 'pedido' || tipo === 'comprobante') {
    const coord = dest.rol === 'completo' && d.modalidad === 'delivery' ? avParametroDeUbicacion(d.ubicacion) : '';
    const conMapa = !!(coord && v.pedidoMapa);
    const nombre = conMapa ? v.pedidoMapa : v.pedidoLista;
    if (!nombre) return null;
    // Sin botón (la de mapa no rige) y con ubicación válida del rol `completo`: el enlace va en {{3}}, como hoy.
    const enlace = !conMapa && coord ? avEnlaceDeUbicacion(d.ubicacion) : '';
    const p = avPlantilla(dest.tel, nombre, v.idioma, avVariablesVinetaPedido(d, dest, resultado, ahoraMs, enlace, conMapa));
    if (p && conMapa) p.template.components.push({ type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: coord }] });
    return p;
  }
  if (tipo === 'reserva') {
    if (!v.reserva) return null;
    const x = avVariablesSolicitud(d, dest);
    return avPlantilla(dest.tel, v.reserva, v.idioma, AV_ORDEN_SOLICITUD.map((k) => x[k]));
  }
  if (tipo === 'transferencia') {
    if (!v.consulta) return null;
    const quien = avClienteDeConsulta(d, dest);
    const motivo = d.comprobante === true ? 'envió un comprobante que no se pudo revisar (cambió el modo de cobro)' : (quien.motivo || 'pide hablar con una persona');
    return avPlantilla(dest.tel, v.consulta, v.idioma, [
      avParametro(quien.nombre + (quien.telefono ? ' · ' + quien.telefono : ''), 100),
      avParametro(motivo, 200),
      avParametro(avLimpio(d.codigo, 20) || avCodigoCorto(ahoraMs), 20),
    ]);
  }
  return null;
}

// --- Armado -----------------------------------------------------------------------------------

function avNormalizarDestinatarios(destinatarios, d, c) {
  // Solo el interruptor de ensayo (`true` exacto) deja de descartar al propio número; ver `avDestinatarios`.
  const incluirPropio = c.avisarAlPropioNumero === true;
  const propio = incluirPropio ? '' : avDigitos(d.telefono || d.from);
  if (typeof destinatarios === 'string') return avDestinatarios(destinatarios, propio, c.prefijosPermitidos, incluirPropio);
  if (!Array.isArray(destinatarios)) return [];
  return avUnificar(destinatarios, propio, avPrefijos(c.prefijosPermitidos));
}

// Núcleo puro: ítems y errores, sin tope diario y sin tocar `sd`.
function avConstruir(tipo, datos, destinatarios, cfg, sd, ahoraMs) {
  const d = (datos && typeof datos === 'object') ? datos : {};
  const c = (cfg && typeof cfg === 'object') ? cfg : {};
  const errores = [];
  if (AV_TIPOS.indexOf(tipo) < 0) return { items: [], errores: ['tipo_desconocido'] };
  const esPedido = tipo === 'pedido' || tipo === 'comprobante';
  // `sinGuardar` (07/11/2026): la imagen que el filtro tomó por un anuncio y el código no confirmó; no se guardó ni se cotejó y el aviso lo dice tal cual.
  const resultado = esPedido ? avResultado(tipo, tipo === 'comprobante' && d.sinGuardar === true ? 'sin_guardar' : d.resultado) : '';
  if (resultado === 'ya_cotejado') return { items: [], errores: ['sin_aviso_ya_cotejado'] };
  if (tipo === 'reserva' && !(d.reserva && typeof d.reserva === 'object')) return { items: [], errores: ['sin_datos_reserva'] };
  const dests = avNormalizarDestinatarios(destinatarios, d, c);
  if (!dests.length) return { items: [], errores: ['sin_destinatarios'] };

  const plEvento = avConfigPlantilla(tipo, c, errores);
  // En simulado no hay comprobante que mostrar (la foto no se baja ni se lee): nunca sale la imagen, venga o no `mediaId`.
  const idMedio = resultado !== 'simulado' && /^[A-Za-z0-9_.-]{1,100}$/.test(String(d.mediaId || '')) ? String(d.mediaId) : '';
  const items = [];
  for (const dest of dests) {
    const abierta = avVentanaAbierta(sd, dest.tel, ahoraMs);
    const conTexto = () => {
      const cuerpo = avDetalle(tipo, d, dest.rol, resultado, ahoraMs);
      items.push({ para: dest.tel, rol: dest.rol, payload: avTexto(dest.tel, cuerpo), respaldo: null, esPlantilla: false, clase: 'detalle' });
    };
    // La plantilla de SIEMPRE (la de hoy): su payload o `null`, con los mismos errores de siempre.
    const plantillaActual = () => {
      // La reserva del rol `completo` puede tener su propia plantilla (`*ReservaCompleto`); el resto, la del evento.
      let pl = plEvento;
      if (tipo === 'reserva') {
        const propios = [];
        pl = avConfigPlantilla(tipo, c, propios, dest.rol);
        for (const e of propios) if (errores.indexOf(e) < 0) errores.push(e);
      }
      if (!pl.nombre) {
        // Sin plantilla configurada no se inventa un nombre: el evento falla cerrado (con ventana abierta cae al texto).
        if (!pl.configurada && errores.indexOf('plantilla_no_configurada_' + pl.evento) < 0) errores.push('plantilla_no_configurada_' + pl.evento);
        return null;
      }
      // Pedido con la plantilla por líneas (solo si `plantillasPedidoLineas` trae algo): el menor tamaño que cabe; si ese tamaño
      // no tiene plantilla, cae a la de siempre y lo anota.
      let nombreFinal = pl.nombre;
      let params = null;
      if (esPedido && String(c.plantillasPedidoLineas === undefined || c.plantillasPedidoLineas === null ? '' : c.plantillasPedidoLineas).trim() !== '') {
        const tamano = avTamanoLineas(avLineas(d.lineas).length);
        const porTamano = avPlantillasLineas(c.plantillasPedidoLineas);
        if (porTamano[tamano]) {
          nombreFinal = porTamano[tamano];
          params = avVariablesLineas(d, dest, resultado, tamano);
        } else if (errores.indexOf('lineas_sin_plantilla_' + tamano) < 0) errores.push('lineas_sin_plantilla_' + tamano);
      }
      let idiomaFinal = pl.idioma;
      if (params) idiomaFinal = String(c.idiomaPlantillaPedidoLineas === undefined || c.idiomaPlantillaPedidoLineas === null ? '' : c.idiomaPlantillaPedidoLineas).trim() || pl.idioma;
      if (!params) {
        const vars = avVariables(tipo, d, dest, resultado, ahoraMs, pl.forma);
        params = pl.orden.map((k) => vars[k]);
      }
      return avPlantilla(dest.tel, nombreFinal, idiomaFinal, params);
    };
    const conPlantilla = () => {
      const actual = plantillaActual();
      // PLANTILLA EN VIÑETAS (solo si rige, ver `avVinetas`): sale ella y la de siempre queda de RESPALDO (se manda solo si la nueva no salió).
      const vineta = avPlantillaVineta(tipo, d, dest, resultado, ahoraMs, c);
      if (vineta) {
        items.push({ para: dest.tel, rol: dest.rol, payload: vineta, respaldo: actual || null, esPlantilla: true, clase: 'plantilla' });
        return true;
      }
      if (!actual) return false;
      items.push({ para: dest.tel, rol: dest.rol, payload: actual, respaldo: null, esPlantilla: true, clase: 'plantilla' });
      return true;
    };
    if (tipo === 'transferencia') {
      if (abierta) conTexto();
      else if (!conPlantilla() && errores.indexOf('sin_plantilla_derivacion') < 0) errores.push('sin_plantilla_derivacion');
      continue;
    }
    conPlantilla();
    if (abierta) {
      conTexto();
      if (tipo === 'comprobante' && dest.rol === 'completo' && idMedio) {
        const cod = avLimpio(d.codigo, 20);
        items.push({ para: dest.tel, rol: dest.rol, payload: avImagen(dest.tel, idMedio, 'Comprobante del pedido' + (cod ? ' N.º ' + cod : '')), respaldo: null, esPlantilla: false, clase: 'imagen' });
      }
    }
  }
  if (!items.length && !errores.length) errores.push('sin_aviso_posible');
  return { items, errores };
}

/** Los mensajes de aviso de un evento: `[{para, rol, payload, respaldo:null, esPlantilla, clase}]`. No toca `sd` ni aplica el tope. */
function avArmar(tipo, datos, destinatarios, cfg, sd, ahoraMs) {
  return avConstruir(tipo, datos, destinatarios, cfg, sd, ahoraMs).items;
}

/**
 * Como `avArmar`, pero con el tope diario de `cfg.topeAvisosDia` (def. 150 mensajes) y con los errores.
 * Sin cupo: `items` vacío y `tope_avisos_dia`. Con cupo parcial se conservan primero las plantillas, luego los
 * textos y por último la imagen, en el orden original. No toca `sd`: el contador lo escribe `avContar`.
 */
function avPlan(tipo, datos, destinatarios, cfg, sd, ahoraMs) {
  const r = avConstruir(tipo, datos, destinatarios, cfg, sd, ahoraMs);
  const cupo = avTope(cfg && cfg.topeAvisosDia) - avContadosHoy(sd, ahoraMs);
  if (!r.items.length) return r;
  if (cupo <= 0) return { items: [], errores: r.errores.concat('tope_avisos_dia') };
  if (r.items.length <= cupo) return r;
  const prioridad = { plantilla: 0, detalle: 1, imagen: 2 };
  const orden = r.items.map((it, i) => ({ i, p: prioridad[it.clase] })).sort((a, b) => (a.p - b.p) || (a.i - b.i));
  const quedan = {};
  for (const o of orden.slice(0, cupo)) quedan[o.i] = true;
  return { items: r.items.filter((it, i) => quedan[i]), errores: r.errores.concat('tope_avisos_dia') };
}
