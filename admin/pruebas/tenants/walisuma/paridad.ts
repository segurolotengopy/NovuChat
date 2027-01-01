/**
 * LA RED DE PARIDAD DE WALISUMA (Etapa 0 de la migración a la nueva arquitectura; meta cerrada en `PARIDAD.md`). Módulo compartido por `paridad*.test.ts` (no es una suite).
 *
 * Corre el MISMO guion contra dos flujos (ANTES: copia congelada de origin/main al 29/11/2026; AHORA: el JSON versionado) con los mismos dobles y el mismo reloj, y de cada turno
 * saca una HUELLA canónica y serializable: lo que el cliente recibe (el cuerpo completo enviado a Meta), los avisos al comercio, lo que se reporta a la ingesta, la llamada al modelo,
 * el cotejo y el guardado del comprobante, las escrituras del miniCRM, las esperas y el fallo; y al final del guion, el estado guardado por teléfono (datos estáticos del flujo).
 *
 * NORMALIZACIONES (solo lo que no es determinista por construcción; todo lo demás se compara tal cual):
 *   1. El ORDEN DE LAS CLAVES de los objetos se ordena (`canonico`): el orden de claves de un JSON no cambia lo que Meta recibe ni lo que el servidor lee. El orden de las LISTAS se respeta.
 *   2. Los ids de mensaje y de entrega entrantes (`wamid`, `x-aab1-delivery-id`) se fijan por paso (`wamid.PAR…`, `entrega.PAR…`): el mundo los numera con un contador global que depende de
 *      cuántas suites corrieron antes en el mismo proceso. Son la ENTRADA, no la salida: ANTES y AHORA reciben exactamente los mismos.
 *   3. De la huella se DESCARTAN las credenciales: las cabeceras (`headerParameters`, `sendHeaders`), los campos de autenticación del nodo y cualquier `Bearer …` o `access_token=…` que aparezca en un texto se reemplazan por «[oculto]».
 *      Los parámetros `jsonBody`/`bodyParameters` no se repiten en `llamadas` (ya van como `cuerpo`).
 *   Nada más: el reloj ya es fijo (`ahoraMs`), el modelo simulado es una función del texto, y los demás identificadores salen del flujo.
 *
 * El modelo simulado de un guion depende del TEXTO del cliente (o del historial que recibe), nunca de un contador compartido entre los dos flujos.
 */
import { normalizarLecturasDelCrm } from '../../modulos/crm/orden-de-lecturas';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Flujo, J } from '../../lib/flujo';
import type { Doble, LlamadaDoble, Mundo, ResultadoTurno } from '../../lib/n8n-de-mentira';
import {
  ANA, BETO, CATALOGO, COMPROBANTE, ENTREGA, ENVIO, EXTRANJERO, PID, REC, SUSPENDIDO, cotejoEnRevision, cotejoMontoDistinto, cotejoValidoConCodigo, crear, entrega, mAudio, mDocumento, mImagen, mSticker, mTexto, modelo,
  panelConQr, panelOk, panelSinCobro, valorMeta, type Opciones,
} from './mundo';

// ------------------------------------------------------------------------------------------------ tipos
// Lo genérico vive en `lib/paridad.ts` (sin nada de ningún cliente); aquí se reexporta con las opciones del mundo de Walisuma.
import { canonico, compararConDetalle as compararConDetalleComun, describirDiferencia, type Cotejo, type Diferencia, type DiferenciaDeclarada, type Huella, type ResultadoGuion, type Guion as GuionComun, type Paso as PasoComun, type PasoCarrito as PasoCarritoComun, type PasoMensaje as PasoMensajeComun } from '../../lib/paridad';
export { canonico, describirDiferencia };
export type { Cotejo, Diferencia, DiferenciaDeclarada, Huella, ResultadoGuion };
/** Las opciones del mundo de un guion (todas las de `mundo.ts` menos el flujo, que lo pone `correrGuion`). */
export type OpcionesGuion = Omit<Opciones, 'flujo'>;
export type PasoMensaje = PasoMensajeComun<OpcionesGuion>;
export type PasoCarrito = PasoCarritoComun<OpcionesGuion>;
export type Paso = PasoComun<OpcionesGuion>;
export type Guion = GuionComun<OpcionesGuion>;

// ------------------------------------------------------------------------------------------------ la tabla de diferencias declaradas
/**
 * Las diferencias INTENCIONALES entre ANTES y AHORA. Hoy: el cambio de P2 (Etapa 5) y el del PR del QR (03/12/2026). Cada fila nombra el guion, el turno (`'*'` = todos; `'final'` = el estado), el `campo` (la ruta de la huella;
 * también vale el prefijo: `mensajes[0]` cubre todo lo de adentro), el porqué y quién lo autorizó. `comparar` las descuenta; una prueba falla si una declarada YA NO ocurre, así que la tabla solo puede achicarse.
 */
/**
 * ETAPA 5, P2 (decisión de Andres, 02/12/2026): el carrito del catálogo web ADOPTA la regla común de `pedido-del-carrito.js`. De sus tres cambios, los guiones muestran UNO: el nombre de lo que no entró sale del catálogo vivo y no de la carga
 * («Pieza fantasma», un id que el catálogo no conoce, pasa a «una pieza»). Es el ÚNICO texto que cambia: `etapa-5.test.ts` comprueba que el ANTES, con ese nombre cambiado, es igual al AHORA letra por letra. Los otros dos cambios (los topes de
 * 50 renglones y 99 unidades, y el precio o el total distinto = «listo para confirmar» en vez del QR) no ocurren en ningún guion y se prueban en `etapa-5.test.ts`, cada uno con su contraprueba negada.
 */
const P2 = (guion: string, turno: number, campos: string[]): DiferenciaDeclarada[] => campos.map((campo) => ({
  guion, turno, campo,
  porque: 'P2: el nombre de la pieza que no entró sale del catálogo, nunca de la carga; un id que el catálogo no conoce se nombra «una pieza» (regla común `pcLineasDelCarrito`)',
  autorizadoPor: 'Andres, por botón, 02/12/2026 (P2)',
}));
const CAMPOS_DEL_TEXTO = (i: number, j: number): string[] => [`ingesta[${i}].cuerpo.texto`, `llamadas[${j}].cuerpo.interactive.body.text`, `llamadas[${j + 1}].cuerpo.texto`, 'mensajes[0].payload.interactive.body.text'];
/**
 * PR DEL QR (decisión de Andres por botón, 02/12/2026, «Recortar: QR aparte»): con el cobro REAL abierto, (a) el prompt del modelo suma UNA instrucción (dato `textos.promptCobroAbierto`: nunca nombrar el QR) y (b) si la entrega cambió en el turno, el CÓDIGO
 * antepone la frase fija del comercio (dato `textos.cobroSigueAbierto`) al texto del modelo, en el MISMO mensaje. El filtro de datos de pago NO se afloja. `qr-cobro-abierto.test.ts` comprueba que el ANTES, con la instrucción y la frase añadidas, es igual al AHORA letra por letra.
 */
const QR_PROMPT = (guion: string, turno: number): DiferenciaDeclarada[] => ['llamadas[5].cuerpo.systemInstruction.parts[0].text', 'modelo[0].systemInstruction.parts[0].text'].map((campo) => ({
  guion, turno, campo,
  porque: 'PR del QR: con un cobro real abierto el prompt suma la instrucción de no nombrar el QR (dato `promptCobroAbierto`)',
  autorizadoPor: 'Andres, por botón, 02/12/2026 («Recortar: QR aparte»)',
}));
const QR_FRASE = (guion: string, turno: number): DiferenciaDeclarada[] => ['ingesta[1].cuerpo.texto', 'llamadas[6].cuerpo.text.body', 'llamadas[7].cuerpo.texto', 'mensajes[0].payload.text.body'].map((campo) => ({
  guion, turno, campo,
  porque: 'PR del QR: con el cobro abierto y la entrega cambiada, el código antepone la frase fija «Su QR sigue abierto…» (dato `cobroSigueAbierto`) en el mismo mensaje',
  autorizadoPor: 'Andres, por botón, 02/12/2026 («Recortar: QR aparte»)',
}));
/**
 * FOTOS DE CAMPAÑA (cambio de conducta DECLARADO, decisión de Andres por botón, 03/12/2026: «Como dato + visión»): el prompt del nodo «Describir imagen» suma, al final, la nota del Paso 2 del anexo
 * (describir con precisión el objeto y su contexto si la imagen NO es un comprobante). Es una sola diferencia, en la llamada de visión (`llamadas[6]`); las reglas y los campos del comprobante no cambian
 * (`fotos-de-campana.test.ts` lo prueba: el texto de antes es un prefijo exacto del de ahora).
 */
const NOTA_IMAGEN = (guion: string, turnos: number[]): DiferenciaDeclarada[] => turnos.map((turno) => ({
  guion, turno, campo: 'llamadas[6].parametros.text',
  porque: 'fotos de campaña: el prompt de «Describir imagen» suma la nota del Paso 2 del anexo (nombrar el objeto y su contexto si no es un comprobante); las reglas del comprobante no cambian',
  autorizadoPor: 'Andres, por botón, 03/12/2026 («Como dato + visión» y «Construir ya, publicar luego»)',
}));
/**
 * RECLAMO DE SILVANA (04/12/2026; Andres ordenó arreglarlo). Cambio de conducta DECLARADO, con 0 mensajes por conversación agregados o quitados: la política de envío («Sobre el envío: …») ya no se agrega cuando el cliente
 * no pregunta por el envío (guion `textos-del-pedido`, turno 10). `reclamo-silvana.test.ts` lo prueba con sus casos negados. «Fuera de catálogo» no altera ningún guion (solo dispara con verbos de existencia o búsqueda).
 */
const RECLAMO_ENVIO = (guion: string, turno: number): DiferenciaDeclarada[] => ['ingesta[1].cuerpo.texto', 'llamadas[6].cuerpo.text.body', 'llamadas[7].cuerpo.texto', 'mensajes[0].payload.text.body'].map((campo) => ({
  guion, turno, campo,
  porque: 'reclamo de Silvana: elegir el modo de entrega ya no agrega «Sobre el envío…»; la política sale solo cuando preguntan por el envío (`pvPreguntaEnvio`)',
  autorizadoPor: 'Andres, orden en el chat, 04/12/2026 (reclamo de Silvana)',
}));
/**
 * PRODUCTO BUSCADO (reclamo de Silvana, compuerta ronda 2, 04/12/2026): el modelo EXTRAE y el código VERIFICA si el producto por el que preguntan está en el catálogo. Cambia SOLO la llamada al modelo de conversación: el prompt suma el campo
 * `productoBuscado` (dato `promptVoz`) y el esquema de la respuesta suma ese campo, obligatorio. No cambia ningún mensaje al cliente ni ningún aviso; las pruebas de la conducta son de `reclamo-silvana.test.ts`.
 */
const PRODUCTO_BUSCADO = (guion: string, llamada: number): DiferenciaDeclarada[] => [`llamadas[${llamada}].cuerpo.generationConfig.responseSchema`, `llamadas[${llamada}].cuerpo.systemInstruction.parts[0].text`, 'modelo[0].generationConfig.responseSchema', 'modelo[0].systemInstruction.parts[0].text'].map((campo) => ({
  guion, turno: '*' as const, campo,
  porque: 'reclamo de Silvana (ronda 2): la llamada al modelo suma el campo `productoBuscado` (prompt y esquema de la respuesta); el código lo verifica contra el catálogo',
  autorizadoPor: 'Andres, orden en el chat, 04/12/2026 (reclamo de Silvana; método «el modelo extrae y el código verifica»)',
}));
/**
 * PROMPT EN POSITIVO (05/12/2026): el `promptVoz` cambia una instrucción («Si algo no figura, ofreces con gusto las piezas del catálogo más cercanas y preguntas qué busca, sin decir que no lo tienen»). Cambia SOLO la instrucción
 * de sistema de la llamada al modelo de conversación; el filtro de código (`vdSinNegacionDeDisponibilidad`) solo actúa en el turno «fuera de catálogo» y no cambia ningún guion. Pruebas: `reclamo-silvana.test.ts`, bloque (c).
 */
const PROMPT_EN_POSITIVO = (guion: string, llamada: number): DiferenciaDeclarada[] => [`llamadas[${llamada}].cuerpo.systemInstruction.parts[0].text`, 'modelo[0].systemInstruction.parts[0].text'].map((campo) => ({
  guion, turno: '*' as const, campo,
  porque: 'el prompt de la voz pide ofrecer con gusto las piezas más cercanas cuando algo no figura, sin decir que no lo tienen (respuestas en positivo fuera de catálogo)',
  autorizadoPor: 'Andres, botón del 05/12/2026 («Código + prompt», «Usar esa redacción»)',
}));
const GUIONES_CON_MODELO = ['venta-completa-texto', 'envio-bajo-umbral-ubicacion', 'carrito-catalogo-web', 'cobro-cambiado-cierra', 'cobro-cambiado-servidor-no-cierra', 'qr-abierto-pide-envio', 'comprobante-por-corregir', 'comprobante-valido', 'comprobante-sin-cotejo', 'miniCRM', 'avisos', 'derivacion-por-motivo', 'baja', 'identidad', 'puerta', 'fallas', 'textos-del-pedido', 'qr-y-pedido', 'carrito-listo-largo'];
/**
 * TEXTO DE RECHAZO EN POSITIVO (10/12/2026; reclamo de Andres: «el texto del rechazo también está mal, porque no solamente acepta texto»). Cambia el dato `textos.cortes` (lo que ve el cliente que manda un tipo que el flujo
 * no lee): de «…solo podemos leer texto, notas de voz, fotos y archivos PDF…» a «Recibimos su mensaje. Puede escribirnos, mandarnos una nota de voz, una foto o un PDF, como prefiera.». Un mensaje, igual que antes (0 agregados).
 * `texto-de-rechazo-en-positivo.test.ts` lo prueba y niega las palabras prohibidas.
 */
const TEXTO_DE_RECHAZO = (guion: string, turno: number): DiferenciaDeclarada[] => ['ingesta[1].cuerpo.texto', 'llamadas[3].cuerpo.text.body', 'llamadas[4].cuerpo.texto', 'mensajes[0].payload.text.body'].map((campo) => ({
  guion, turno, campo,
  porque: 'el texto fijo de rechazo (`textos.cortes`) dice en positivo lo que el cliente sí puede mandar, sin «solo»',
  autorizadoPor: 'Andres, por botón «Más corto», 10/12/2026 (reclamo sobre el texto de rechazo)',
}));
/**
 * IMAGEN SIN COINCIDENCIA EN POSITIVO (19/12/2026; tanda 1 de datos de Walisuma): el dato `frases.imagenSinCoincidencia` pasa de «Recibimos su imagen (parece ser: …), pero no la encontramos entre las piezas que tenemos disponibles.» a
 * «Gracias por su imagen (parece ser: …). Nuestra encargada puede ayudarle a identificar esa pieza con precisión.». Un mensaje, igual que antes (0 agregados), con el mismo aviso y el mismo botón; solo cambia ese texto, en el turno 16 del guion.
 * `leer-imagen.test.ts` prueba la conducta; `etapa-3b.test.ts`, que el código de ahora, con el texto de antes, da el de la copia congelada.
 */
const IMAGEN_SIN_COINCIDENCIA = (guion: string, turno: number): DiferenciaDeclarada[] => ['ingesta[1].cuerpo.texto', 'llamadas[8].cuerpo.interactive.body.text', 'llamadas[9].cuerpo.texto', 'mensajes[0].payload.interactive.body.text'].map((campo) => ({
  guion, turno, campo,
  porque: 'el texto fijo de la imagen sin coincidencia (`frases.imagenSinCoincidencia`) dice en positivo que la encargada puede identificar la pieza, sin «no la encontramos»',
  autorizadoPor: 'Andres, orden del 19/12/2026 de aplicar los ajustes de Silvana a Walisuma (tanda 1 de datos; encargo de la Principal del 19/12)',
}));
/**
 * EL QR ES SOLO POR LAS PIEZAS (22/12/2026; orden de Andres del 22/12/2026 de terminar Walisuma (frase del costo de envío repetida); diferencias a confirmar con el botón de fusión del PR): el dato `frases.qrSoloPiezas` pasa de «El QR es solo por las piezas; el costo del envío se lo indicará y cobrará nuestra encargada.» a «El QR es solo por las piezas.».
 * En el resumen con envío a cotizar y QR, `armar-mensajes.js` agrega esa frase y DESPUÉS la intro de derivación `envio_a_cotizar` («El costo del envío se lo indicará y cobrará nuestra encargada.»): la frase del costo salía dos veces seguidas
 * (prueba real por WhatsApp del 21/12/2026). Ahora sale una vez. Un mensaje, igual que antes (0 agregados), con el mismo aviso y el mismo botón; solo cambia el texto de ese resumen (cuerpo del botón, su copia en la llamada de envío y en la ingesta).
 * `entrega.test.ts` prueba la conducta (la frase una sola vez); `etapa-3b.test.ts`, que el código de ahora, con el texto de antes, da el de la copia congelada. Los índices de campo son los medidos en cada turno.
 */
const QR_SOLO_PIEZAS = (guion: string, turno: number, ingesta: number, botonYEnvio: [number, number]): DiferenciaDeclarada[] => [`ingesta[${ingesta}].cuerpo.texto`, `llamadas[${botonYEnvio[0]}].cuerpo.interactive.body.text`, `llamadas[${botonYEnvio[1]}].cuerpo.texto`, 'mensajes[0].payload.interactive.body.text'].map((campo) => ({
  guion, turno, campo,
  porque: 'el dato `frases.qrSoloPiezas` queda «El QR es solo por las piezas.»: con envío a cotizar, la intro de derivación `envio_a_cotizar` ya dice que el costo del envío lo indica y cobra la encargada, y la frase salía dos veces seguidas en el resumen',
  autorizadoPor: 'orden de Andres del 22/12/2026 de terminar Walisuma (frase del costo de envío repetida); diferencias a confirmar con el botón de fusión del PR',
}));
/**
 * FRENO A LA RÁFAGA DE IMÁGENES (19/12/2026; tanda 2 de Walisuma, P5): con el dato `imagenesDeProducto.frenoMinutos` el estado por teléfono guarda `imagenFrenoHastaMs` (hasta cuándo se frena una ráfaga de imágenes de ese cliente). Es la ÚNICA diferencia
 * de la tanda en los guiones: ninguna salida al cliente, aviso, ingesta, llamada al modelo ni fila del miniCRM cambia (0 mensajes agregados); solo aparece esa marca en el estado final de `derivacion-por-motivo`, que manda dos imágenes seguidas.
 * `tanda2-p5-freno.test.ts` prueba la conducta (con su contraprueba negada).
 */
const FRENO_DE_IMAGENES = (guion: string): DiferenciaDeclarada[] => [{
  guion, turno: 'final', campo: 'estado.sd.walisuma.59100000026.imagenFrenoHastaMs',
  porque: 'tanda 2, P5: el freno a la ráfaga de imágenes (`imagenesDeProducto.frenoMinutos`) deja en el estado del teléfono la marca `imagenFrenoHastaMs`; ningún mensaje, aviso ni llamada cambia',
  autorizadoPor: 'Andres, botones del 19/12/2026, tanda 2 de Walisuma (P5)',
}];
/** PEDIDO CERRADO SIN QR (01/01/2027, revisión del PR 1540): el estado del teléfono guarda la hora (`pedidoSinCobroMs`, vence a las 24 h). Ninguna salida cambia en los guiones; `saludo-con-modelo-caido.test.ts` prueba la conducta. */
const PEDIDO_SIN_COBRO: DiferenciaDeclarada[] = ([['derivacion-por-motivo', ['20']], ['textos-del-pedido', ['86', '87', '88', '95']]] as [string, string[]][]).flatMap(([guion, tels]) => tels.map((n) => ({
  guion, turno: 'final' as const, campo: `estado.sd.walisuma.591000000${n}.pedidoSinCobroMs`,
  porque: 'un pedido cerrado sin QR deja la hora en el estado del teléfono, para que un saludo con el modelo caído siga pasando con recepción; ningún mensaje, aviso ni llamada cambia',
  autorizadoPor: 'revisión de código del PR 1540 (01/01/2027); se confirma con el botón de fusión del PR',
})));
/**
 * EL RESCATE SIGUE EL PEDIDO (21/12/2026; PR #1395, ronda 2): cuando el texto del modelo se rechaza en un turno en que el pedido CAMBIÓ («quiero 1 …») o el cliente dio datos de la entrega (sin un QR abierto), el texto fijo ya no es el genérico «Cuéntenos un poco más de lo que busca…»
 * sino lo que falta del pedido («Para completar su pedido necesitamos: …», `frases.paraCompletar`) o, con la entrega completa, «Este es el resumen de su pedido:» (`frases.resumenDeSuPedido`), con el mismo resumen que el código ya agregaba. Un mensaje, igual que antes
 * (0 agregados). Cambia ese texto en el turno de la salida (ingesta, llamadas de envío y mensaje) y, DESPUÉS, la memoria de la charla que el modelo recibe en los turnos siguientes (`contents`) y el estado final (`hist`): el modelo
 * recuerda el texto que se dijo. `r2-stock-y-rescate.test.ts` lo prueba, con su contraprueba negada. La tabla de abajo es exactamente la lista de diferencias medidas (guion, turno, campos).
 */
const RESCATE_SIGUE_EL_PEDIDO: [string, number | 'final', string[]][] = [
  ['venta-completa-texto', 2, ['ingesta[1].cuerpo.texto', 'llamadas[6].cuerpo.text.body', 'llamadas[7].cuerpo.texto', 'mensajes[0].payload.text.body']],
  ['venta-completa-texto', 4, ['llamadas[5].cuerpo.contents[3].parts[0].text', 'modelo[0].contents[3].parts[0].text']],
  ['venta-completa-texto', 7, ['llamadas[5].cuerpo.contents[3].parts[0].text', 'modelo[0].contents[3].parts[0].text']],
  ['venta-completa-texto', 'final', ['estado.sd.walisuma.59100000011.hist[3].t']],
  ['cobro-cambiado-cierra', 1, ['ingesta[1].cuerpo.texto', 'llamadas[6].cuerpo.text.body', 'llamadas[7].cuerpo.texto', 'mensajes[0].payload.text.body']],
  ['cobro-cambiado-cierra', 2, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'modelo[0].contents[1].parts[0].text']],
  ['cobro-cambiado-cierra', 3, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'modelo[0].contents[1].parts[0].text']],
  ['cobro-cambiado-cierra', 4, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'modelo[0].contents[1].parts[0].text']],
  ['cobro-cambiado-cierra', 5, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'modelo[0].contents[1].parts[0].text']],
  ['cobro-cambiado-cierra', 'final', ['estado.sd.walisuma.59100000011.hist[1].t']],
  ['cobro-cambiado-servidor-no-cierra', 1, ['ingesta[1].cuerpo.texto', 'llamadas[6].cuerpo.text.body', 'llamadas[7].cuerpo.texto', 'mensajes[0].payload.text.body']],
  ['cobro-cambiado-servidor-no-cierra', 2, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'modelo[0].contents[1].parts[0].text']],
  ['cobro-cambiado-servidor-no-cierra', 3, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'modelo[0].contents[1].parts[0].text']],
  ['cobro-cambiado-servidor-no-cierra', 'final', ['estado.sd.walisuma.59100000011.hist[1].t']],
  ['qr-abierto-pide-envio', 1, ['ingesta[1].cuerpo.texto', 'llamadas[6].cuerpo.text.body', 'llamadas[7].cuerpo.texto', 'mensajes[0].payload.text.body']],
  ['qr-abierto-pide-envio', 2, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'modelo[0].contents[1].parts[0].text']],
  ['qr-abierto-pide-envio', 3, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'modelo[0].contents[1].parts[0].text']],
  ['qr-abierto-pide-envio', 4, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'modelo[0].contents[1].parts[0].text']],
  ['qr-abierto-pide-envio', 5, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'modelo[0].contents[1].parts[0].text']],
  ['qr-abierto-pide-envio', 'final', ['estado.sd.walisuma.59100000011.hist[1].t']],
  ['comprobante-por-corregir', 1, ['ingesta[1].cuerpo.texto', 'llamadas[6].cuerpo.text.body', 'llamadas[7].cuerpo.texto', 'mensajes[0].payload.text.body']],
  ['comprobante-por-corregir', 2, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'modelo[0].contents[1].parts[0].text']],
  ['comprobante-por-corregir', 'final', ['estado.sd.walisuma.59100000011.hist[1].t']],
  ['comprobante-valido', 1, ['ingesta[1].cuerpo.texto', 'llamadas[6].cuerpo.text.body', 'llamadas[7].cuerpo.texto', 'mensajes[0].payload.text.body']],
  ['comprobante-valido', 2, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'modelo[0].contents[1].parts[0].text']],
  ['comprobante-valido', 'final', ['estado.sd.walisuma.59100000011.hist[1].t']],
  ['comprobante-sin-cotejo', 1, ['ingesta[1].cuerpo.texto', 'llamadas[6].cuerpo.text.body', 'llamadas[7].cuerpo.texto', 'mensajes[0].payload.text.body']],
  ['comprobante-sin-cotejo', 2, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'modelo[0].contents[1].parts[0].text']],
  ['comprobante-sin-cotejo', 'final', ['estado.sd.walisuma.59100000011.hist[1].t']],
  ['miniCRM', 2, ['ingesta[1].cuerpo.texto', 'llamadas[6].cuerpo.text.body', 'llamadas[7].cuerpo.texto', 'mensajes[0].payload.text.body']],
  ['miniCRM', 3, ['llamadas[5].cuerpo.contents[3].parts[0].text', 'modelo[0].contents[3].parts[0].text']],
  ['miniCRM', 'final', ['estado.sd.walisuma.59100000011.hist[3].t']],
  ['derivacion-por-motivo', 9, ['ingesta[1].cuerpo.texto', 'llamadas[6].cuerpo.text.body', 'llamadas[7].cuerpo.texto', 'mensajes[0].payload.text.body']],
  ['derivacion-por-motivo', 10, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'modelo[0].contents[1].parts[0].text']],
  ['derivacion-por-motivo', 'final', ['estado.sd.walisuma.59100000020.hist[1].t']],
  ['fallas', 6, ['ingesta[1].cuerpo.texto', 'llamadas[6].cuerpo.text.body', 'llamadas[7].cuerpo.texto', 'mensajes[0].payload.text.body']],
  ['fallas', 'final', ['estado.sd.walisuma.59100000084.hist[1].t']],
  ['textos-del-pedido', 6, ['ingesta[1].cuerpo.texto', 'llamadas[6].cuerpo.text.body', 'llamadas[7].cuerpo.texto', 'mensajes[0].payload.text.body']],
  ['textos-del-pedido', 7, ['ingesta[1].cuerpo.texto', 'llamadas[5].cuerpo.contents[1].parts[0].text', 'llamadas[6].cuerpo.text.body', 'llamadas[7].cuerpo.texto', 'mensajes[0].payload.text.body', 'modelo[0].contents[1].parts[0].text']],
  ['textos-del-pedido', 8, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'llamadas[5].cuerpo.contents[3].parts[0].text', 'modelo[0].contents[1].parts[0].text', 'modelo[0].contents[3].parts[0].text']],
  ['textos-del-pedido', 9, ['ingesta[1].cuerpo.texto', 'llamadas[6].cuerpo.text.body', 'llamadas[7].cuerpo.texto', 'mensajes[0].payload.text.body']],
  ['textos-del-pedido', 10, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'modelo[0].contents[1].parts[0].text']],
  ['textos-del-pedido', 11, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'llamadas[5].cuerpo.contents[3].parts[0].text', 'modelo[0].contents[1].parts[0].text', 'modelo[0].contents[3].parts[0].text']],
  ['textos-del-pedido', 12, ['ingesta[1].cuerpo.texto', 'llamadas[6].cuerpo.text.body', 'llamadas[7].cuerpo.texto', 'mensajes[0].payload.text.body']],
  ['textos-del-pedido', 13, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'modelo[0].contents[1].parts[0].text']],
  ['textos-del-pedido', 14, ['ingesta[1].cuerpo.texto', 'llamadas[6].cuerpo.text.body', 'llamadas[7].cuerpo.texto', 'mensajes[0].payload.text.body']],
  ['textos-del-pedido', 15, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'modelo[0].contents[1].parts[0].text']],
  ['textos-del-pedido', 16, ['ingesta[1].cuerpo.texto', 'llamadas[6].cuerpo.text.body', 'llamadas[7].cuerpo.texto', 'mensajes[0].payload.text.body']],
  ['textos-del-pedido', 17, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'modelo[0].contents[1].parts[0].text']],
  ['textos-del-pedido', 18, ['ingesta[1].cuerpo.texto', 'llamadas[6].cuerpo.text.body', 'llamadas[7].cuerpo.texto', 'mensajes[0].payload.text.body']],
  ['textos-del-pedido', 19, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'modelo[0].contents[1].parts[0].text']],
  ['textos-del-pedido', 20, ['ingesta[1].cuerpo.texto', 'llamadas[6].cuerpo.text.body', 'llamadas[7].cuerpo.texto', 'mensajes[0].payload.text.body']],
  ['textos-del-pedido', 21, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'modelo[0].contents[1].parts[0].text']],
  ['textos-del-pedido', 22, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'modelo[0].contents[1].parts[0].text']],
  ['textos-del-pedido', 27, ['ingesta[1].cuerpo.texto', 'llamadas[6].cuerpo.text.body', 'llamadas[7].cuerpo.texto', 'mensajes[0].payload.text.body']],
  ['textos-del-pedido', 28, ['llamadas[5].cuerpo.contents[1].parts[0].text', 'modelo[0].contents[1].parts[0].text']],
  ['textos-del-pedido', 'final', ['estado.sd.walisuma.59100000084.hist[1].t', 'estado.sd.walisuma.59100000084.hist[3].t', 'estado.sd.walisuma.59100000085.hist[1].t', 'estado.sd.walisuma.59100000085.hist[3].t', 'estado.sd.walisuma.59100000086.hist[1].t', 'estado.sd.walisuma.59100000087.hist[1].t', 'estado.sd.walisuma.59100000088.hist[1].t', 'estado.sd.walisuma.59100000089.hist[1].t', 'estado.sd.walisuma.59100000095.hist[1].t', 'estado.sd.walisuma.59100000098.hist[1].t']],
];
/**
 * TANDA 5 (21/12/2026): la promesa de acción futura del modelo («Te aviso luego…», «Un asesor se comunicará contigo») se convierte en PASE REAL: el texto del modelo se quita y sale la frase `consultaSinDato` con el botón para escribirle a la
 * encargada, más el aviso `consulta_sin_dato` al comercio (pieza común `promesa-diferida.js`, dato `redaccion.promesaAPase`). Antes el rescate genérico respondía «Cuéntenos un poco más…» en texto plano y sin aviso. Sigue siendo UN solo mensaje al cliente
 * (0 mensajes agregados); el comercio recibe un aviso más, aceptado. Los guiones muestran la causa en `fallas` (turnos 3 y 4, con el modelo simulado que promete). En el final, la ficha guarda `avisoConsultaMs` y la charla ya no recuerda el rescate genérico.
 */
const TANDA5_AUTORIZADO = 'Andres, por botón, 21/12/2026 («Aceptar con límites»: pase real y existencias solo del dato; texto de «Ya pagué»)';
const TANDA5_PASE = (guion: string, turno: number): DiferenciaDeclarada[] => ['avisos[0]', 'ingesta[1].cuerpo', 'llamadas[6]', 'llamadas[7]', 'llamadas[8]', 'mensajes[0]'].map((campo) => ({
  guion, turno, campo,
  porque: 'Tanda 5: el modelo promete una acción futura de la encargada; el código la quita y responde con la frase `consultaSinDato` + botón de la encargada + aviso `consulta_sin_dato` (un solo mensaje al cliente), en vez del rescate genérico «Cuéntenos un poco más…»',
  autorizadoPor: TANDA5_AUTORIZADO,
}));
const TANDA5_FINAL = (guion: string, telefonos: number[]): DiferenciaDeclarada[] => telefonos.flatMap((n) => [`estado.sd.walisuma.591000000${n}.avisoConsultaMs`, `estado.sd.walisuma.591000000${n}.hist[1]`]).map((campo) => ({
  guion, turno: 'final' as const, campo,
  porque: 'Tanda 5: el pase real deja `avisoConsultaMs` (límite de un aviso cada 30 minutos) y la memoria de la charla ya no guarda el rescate genérico «Cuéntenos un poco más…» que antes salía en su lugar',
  autorizadoPor: TANDA5_AUTORIZADO,
}));
export const TANDA5: DiferenciaDeclarada[] = [...TANDA5_PASE('fallas', 3), ...TANDA5_PASE('fallas', 4), ...TANDA5_FINAL('fallas', [81, 82])];
/**
 * RECLAMO DE SILVANA (21/12/2026): la respuesta que da el código a una foto de una pieza, a un anuncio de Meta o a las piezas destacadas entra ahora a la memoria del modelo (`hist`), para que el turno siguiente («la quiero», «¿cuánto era?») tenga de qué hablar.
 * Antes la charla no recordaba ni lo que el cliente envió ni lo que se le respondió. No cambia ningún mensaje, aviso ni llamada: solo la memoria. Guion `medios`, estado final: teléfonos 62 y 64 (foto de una pieza) y 68 (anuncio de Meta).
 */
const RECLAMO_SILVANA_AUTORIZADO = 'Andres, por botón, 21/12/2026: reclamo de Silvana';
const RECLAMO_SILVANA_HIST = ['62', '64', '68'].flatMap((n) => [`estado.sd.walisuma.591000000${n}.hist[0]`, `estado.sd.walisuma.591000000${n}.hist[1]`]).map((campo): DiferenciaDeclarada => ({
  guion: 'medios', turno: 'final', campo,
  porque: 'Reclamo de Silvana: la respuesta del código a una foto, a un anuncio de Meta o a las piezas destacadas entra a `hist` (memoria del modelo) con lo que envió el cliente; antes la charla quedaba vacía. Sin cambio en mensajes, avisos ni llamadas',
  autorizadoPor: RECLAMO_SILVANA_AUTORIZADO,
}));
/** Las del cambio de `qrSoloPiezas` (22/12/2026), exportadas: `etapa-3b.test.ts` («los guiones nuevos tienen dientes») corre esos guiones con el texto de ANTES y sin estas filas, para que la declaración no tape otro cambio en el mismo resumen. */
export const QR_SOLO_PIEZAS_DECLARADAS: DiferenciaDeclarada[] = [
  ...QR_SOLO_PIEZAS('envio-bajo-umbral-ubicacion', 3, 1, [4, 6]),
  ...QR_SOLO_PIEZAS('qr-y-pedido', 6, 1, [4, 6]), ...QR_SOLO_PIEZAS('qr-y-pedido', 7, 2, [7, 9]), ...QR_SOLO_PIEZAS('qr-y-pedido', 9, 1, [4, 6]),
];
/**
 * QR DE COBRO REAL POR ENLACE (22/12/2026): el QR del comercio sale con `image.link` (el enlace que publica la consola) en lugar de `image.id` (media id de Meta), y el guardado de la imagen saliente suma la vía «enlace» (+2 nodos por flujo).
 * La declaración es lo más angosta posible: SOLO las dos hojas `image.id` y `image.link` del mensaje del QR (en `mensajes[1]` y en la llamada a Meta que lo envía), turno por turno; nada más del mensaje (caption, tipo, destinatario) se declara.
 * Los 2 nodos nuevos se deshacen con el adaptador estructural `sinViaEnlace` (`gemini-de-antes.ts`), y las llamadas de la rama del guardado de la imagen saliente no se registran en ninguno de los dos lados (ver `envolver`).
 * Cada fila es [guion, turno, índice de la llamada a Meta que envía el QR]. Una diferencia distinta (otra hoja, otro turno, otro guion) NO queda cubierta y falla la paridad (prueba negada en `paridad.test.ts`).
 */
const QR_POR_ENLACE_AUTORIZADO = 'Andres (botón, 22/12/2026)';
const QR_POR_ENLACE_PORQUE = 'QR de cobro real por enlace (image.link desde la consola) en lugar de media id; vía enlace del guardado saliente, +2 nodos por flujo';
export const QR_POR_ENLACE: DiferenciaDeclarada[] = ([
  ['carrito-catalogo-web', 2, 7],
  ['carrito-listo-largo', 5, 7],
  ['cobro-cambiado-cierra', 2, 7],
  ['cobro-cambiado-cierra', 3, 8],
  ['cobro-cambiado-servidor-no-cierra', 2, 7],
  ['comprobante-por-corregir', 2, 7],
  ['comprobante-sin-cotejo', 2, 7],
  ['comprobante-valido', 2, 7],
  ['envio-bajo-umbral-ubicacion', 3, 5],
  ['miniCRM', 3, 7],
  ['qr-abierto-pide-envio', 2, 7],
  ['qr-y-pedido', 2, 4],
  ['qr-y-pedido', 3, 7],
  ['qr-y-pedido', 4, 7],
  ['qr-y-pedido', 6, 5],
  ['qr-y-pedido', 7, 8],
  ['qr-y-pedido', 9, 5],
  ['qr-y-pedido', 10, 7],
  ['textos-del-pedido', 21, 7],
  ['textos-del-pedido', 28, 7],
  ['venta-completa-texto', 4, 7]
] as const).flatMap(([guion, turno, llamada]) => ['mensajes[1].payload.image', `llamadas[${llamada}].cuerpo.image`].flatMap((base) => ['id', 'link'].map((hoja): DiferenciaDeclarada => ({
  guion, turno, campo: `${base}.${hoja}`, porque: QR_POR_ENLACE_PORQUE, autorizadoPor: QR_POR_ENLACE_AUTORIZADO,
}))));

/**
 * DOS AVISOS AL COMERCIO (28/12/2026; orden y textos elegidos por Andres con botón): la consulta ya no sale con la plantilla de pedidos (cuyo texto fijo afirma un comprobante) sino, mientras las nuevas no estén APPROVED, con la de respaldo
 * de 4 y el comienzo «CONSULTA, no es un pedido»; por texto libre, los dos avisos llevan el MISMO texto de su plantilla nueva. SOLO cambia el aviso al comercio (y la llamada que lo envía): `modulos/pedidos/aviso-plantilla.test.ts` prueba la conducta.
 * Cada fila es `ruta del aviso` → `guion` → turnos.
 */
const DOS_AVISOS_2812: Record<string, Record<string, number[]>> = {
  'avisos[0].payload.template': { 'envio-bajo-umbral-ubicacion': [3], 'comprobante-por-corregir': [7], 'comprobante-valido': [6], 'comprobante-sin-pedido': [1, 2], 'miniCRM': [5], 'avisos': [1, 2, 3], 'derivacion-por-motivo': [1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 16], 'puerta': [4], 'fallas': [1, 2], 'textos-del-pedido': [13, 15, 17, 19], 'qr-y-pedido': [6, 9] },
  'avisos[0].payload.text': { 'avisos': [6, 7, 8] },
  'llamadas[3].cuerpo.template': { 'envio-bajo-umbral-ubicacion': [3], 'puerta': [4], 'qr-y-pedido': [6, 9] },
  'llamadas[4].cuerpo.template': { 'comprobante-valido': [6], 'miniCRM': [5], 'avisos': [1, 2, 3], 'derivacion-por-motivo': [1, 2, 3, 4, 5, 6, 7, 14] },
  'llamadas[4].cuerpo.text': { 'avisos': [6, 7, 8] },
  'llamadas[6].cuerpo.template': { 'derivacion-por-motivo': [8, 10, 11, 12, 13], 'fallas': [1, 2], 'textos-del-pedido': [13, 15, 17, 19] },
  'llamadas[7].cuerpo.template': { 'comprobante-sin-pedido': [1, 2], 'derivacion-por-motivo': [15, 16] },
  'llamadas[8].cuerpo.template': { 'comprobante-por-corregir': [7] },
};
export const DIFERENCIAS_DOS_AVISOS: DiferenciaDeclarada[] = Object.entries(DOS_AVISOS_2812).flatMap(([campo, guiones]) => Object.entries(guiones).flatMap(([guion, turnos]) => turnos.map((turno): DiferenciaDeclarada => ({
  guion, turno, campo, porque: 'dos avisos al comercio: consulta y confirmación, sin afirmar un comprobante que no llegó (28/12/2026)', autorizadoPor: 'Andres, orden y botón del 28/12/2026',
}))));
export const DIFERENCIAS_DECLARADAS: DiferenciaDeclarada[] = [...DIFERENCIAS_DOS_AVISOS, 
  ...QR_POR_ENLACE,
  ...TANDA5,
  ...RECLAMO_SILVANA_HIST,
  ...RESCATE_SIGUE_EL_PEDIDO.flatMap(([guion, turno, campos]) => campos.map((campo) => ({
    guion, turno, campo,
    porque: 'el rescate del texto rechazado del modelo sigue el pedido (qué falta o «Este es el resumen de su pedido:») en vez del genérico «Cuéntenos un poco más…» cuando el pedido cambió en el turno; después, la memoria de la charla recuerda ese texto',
    autorizadoPor: 'Revisión de la Principal, ronda 2 del PR #1395 (21/12/2026): el rescate genérico no pisa una compra; sobre la orden de Andres del 20/12 de pasar Walisuma a Haiku',
  }))),
  ...IMAGEN_SIN_COINCIDENCIA('derivacion-por-motivo', 16),
  ...QR_SOLO_PIEZAS_DECLARADAS,
  ...FRENO_DE_IMAGENES('derivacion-por-motivo'),
  ...PEDIDO_SIN_COBRO,
  ...TEXTO_DE_RECHAZO('medios', 9),
  ...GUIONES_CON_MODELO.flatMap((g) => PRODUCTO_BUSCADO(g, 5)), ...PRODUCTO_BUSCADO('medios', 7),
  ...GUIONES_CON_MODELO.flatMap((g) => PROMPT_EN_POSITIVO(g, 5)), ...PROMPT_EN_POSITIVO('medios', 7),
  ...RECLAMO_ENVIO('textos-del-pedido', 10),
  ...QR_PROMPT('envio-bajo-umbral-ubicacion', 4),
  ...QR_PROMPT('cobro-cambiado-cierra', 3), ...QR_PROMPT('cobro-cambiado-cierra', 4), ...QR_PROMPT('cobro-cambiado-cierra', 5),
  ...QR_PROMPT('cobro-cambiado-servidor-no-cierra', 3),
  ...QR_PROMPT('textos-del-pedido', 22), ...QR_PROMPT('qr-y-pedido', 7),
  ...[3, 4, 5].flatMap((t) => [...QR_PROMPT('qr-abierto-pide-envio', t), ...QR_FRASE('qr-abierto-pide-envio', t)]),
  ...P2('carrito-catalogo-web', 6, CAMPOS_DEL_TEXTO(1, 2)),
  ...P2('carrito-listo-largo', 2, CAMPOS_DEL_TEXTO(0, 1)),
  ...P2('carrito-listo-largo', 4, CAMPOS_DEL_TEXTO(0, 1)),
  ...P2('carrito-listo-largo', 6, CAMPOS_DEL_TEXTO(1, 2)),
  ...NOTA_IMAGEN('comprobante-por-corregir', [3, 4, 5, 6, 7, 8]), ...NOTA_IMAGEN('comprobante-sin-cotejo', [3, 4, 5]), ...NOTA_IMAGEN('comprobante-sin-pedido', [1, 2]), ...NOTA_IMAGEN('comprobante-valido', [3]),
  ...NOTA_IMAGEN('derivacion-por-motivo', [15, 16]), ...NOTA_IMAGEN('medios', [4, 6, 7]), ...NOTA_IMAGEN('miniCRM', [4]), ...NOTA_IMAGEN('textos-del-pedido', [25, 26, 29]), ...NOTA_IMAGEN('venta-completa-texto', [5]),
];

// ------------------------------------------------------------------------------------------------ canónico y diferencias (el comparador es el común; aquí solo se fija la tabla de Walisuma por omisión)
/** Todas las diferencias entre dos corridas, separando las declaradas de las nuevas y diciendo qué declaradas ya no ocurren. */
export const compararConDetalle = (antes: ResultadoGuion[], ahora: ResultadoGuion[], declaradas: DiferenciaDeclarada[] = DIFERENCIAS_DECLARADAS): Cotejo => compararConDetalleComun(antes, ahora, declaradas);
/** La lista de diferencias NUEVAS (las no declaradas), legible: guion, turno, campo, antes, ahora. */
export const comparar = (antes: ResultadoGuion[], ahora: ResultadoGuion[], declaradas: DiferenciaDeclarada[] = DIFERENCIAS_DECLARADAS): Diferencia[] => compararConDetalle(antes, ahora, declaradas).nuevas;


// ------------------------------------------------------------------------------------------------ el miniCRM (dobles de Google Sheets)
const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = join(AQUI, '../../../..');
export const ID_PLANILLA = 'PlanillaDePruebaDeWalisumaParaElMiniCrm01';
type Col = { letra: string; titulo: string };
/** Los títulos de la fila 3 de la planilla, de la A a la T, del dato del tenant (los mismos que usa `crm.test.ts`). */
const TITULOS_PLANILLA: string[] = (() => {
  const mapa = (JSON.parse(readFileSync(join(RAIZ, 'admin/scripts/datos/walisuma/walisuma.json'), 'utf8')) as J)['crm'] as J;
  const todas: Col[] = [...Object.values(mapa['columnas'] as Record<string, Col>), ...Object.values(mapa['equipo'] as Record<string, Col>)];
  return todas.filter((c) => c.letra <= 'T').sort((a, b) => a.letra.localeCompare(b.letra)).map((c) => c.titulo);
})();
interface Planilla { dobles: Record<string, Doble>; escrituras: J[] }
/**
 * Una planilla de mentira. La búsqueda por teléfono NO devuelve lo que el flujo agregó (el arnés no filtra como Google): solo una fila que ya existía para el teléfono BETO, para que su
 * primer turno ACTUALICE; los demás teléfonos son filas nuevas («Agregar fila»). Cada escritura se anota en `escrituras` (de a un turno).
 */
function planilla(): Planilla {
  const p: Planilla = { dobles: {}, escrituras: [] };
  // La fila ya escrita lleva TODAS las columnas de la fila 3 (el flujo se niega a escribir si los encabezados leídos no son exactamente los esperados).
  const previa: J = { ...Object.fromEntries(TITULOS_PLANILLA.map((t) => [t, ''])), row_number: 7, 'ID Lead': 'LEAD-0900', 'Fecha Registro': '2026-10-01', 'Teléfono WhatsApp': BETO, 'Clasificación': 'Frío', 'Estado Comercial': 'Sin seguimiento', 'Origen / Canal': 'Chatbot WhatsApp IA' };
  // 17/12/2026: la búsqueda corre al final y una vez; el teléfono ya no viene en `ll.item` sino en el parámetro YA EVALUADO (lookupValue del primer filtro), como lo lee n8n.
  p.dobles['Buscar teléfono en planilla'] = (ll) => (String((((((ll.parametros['filtersUI'] as J | undefined) ?? {})['values'] as J[] | undefined) ?? [])[0] ?? {})['lookupValue'] ?? '') === BETO ? [{ ...previa }] : []);
  p.dobles['Leer IDs de la planilla'] = () => [{ row_number: 4, 'ID Lead': 'LEAD-1010' }];
  p.dobles['Leer encabezados de la planilla'] = () => [{ values: [TITULOS_PLANILLA] }];
  p.dobles['Agregar fila'] = (ll) => { p.escrituras.push({ nodo: 'Agregar fila', fila: ll.item }); return {}; };
  p.dobles['Actualizar fila'] = (ll) => { p.escrituras.push({ nodo: 'Actualizar fila', fila: ll.item }); return {}; };
  return p;
}

// ------------------------------------------------------------------------------------------------ correr un guion
const esCarrito = (p: Paso): p is PasoCarrito => 'carrito' in p;
const slug = (s: string): string => s.replace(/[^a-z0-9]+/gi, '-');

/** Cambia valores de «Config base» en un mundo ya armado (como lo hace `crearMundo` con `configBase`; sirve para variar un dato de un paso a otro). */
function ponerBase(mundo: Mundo, base: Record<string, unknown>): void {
  const set = mundo.flujo.nodes.find((n) => n.name === 'Config base');
  const lista = (((set?.parameters as J | undefined)?.['assignments'] as J | undefined)?.['assignments'] as J[] | undefined) ?? [];
  for (const [nombre, valor] of Object.entries(base)) {
    const a = lista.find((x) => x['name'] === nombre);
    if (a) a['value'] = valor;
    else lista.push({ id: `cb_${nombre}`, name: nombre, type: typeof valor === 'number' ? 'number' : typeof valor === 'boolean' ? 'boolean' : 'string', value: valor });
  }
}
const BASE_PLANILLA = { planillaProspectosId: ID_PLANILLA, planillaProspectosHoja: 'Leads_CRM' };

const PARAMETROS_OCULTOS = ['headerParameters', 'sendHeaders', 'authentication', 'genericAuthType', 'nodeCredentialType', 'jsonBody', 'bodyParameters'];
const sinSecretos = (v: unknown): unknown => {
  if (typeof v === 'string') return v.replace(/Bearer\s+\S+/gi, 'Bearer [oculto]').replace(/(access_token|token)=[^&\s"']+/gi, '$1=[oculto]');
  if (Array.isArray(v)) return v.map(sinSecretos);
  if (v !== null && typeof v === 'object') return Object.fromEntries(Object.entries(v as J).map(([k, x]) => [k, sinSecretos(x)]));
  return v;
};

/** Los nodos HTTP de la rama del guardado de la imagen saliente, por media id y por enlace: sus llamadas no entran en la red de paridad (ver `envolver`). */
const LLAMADAS_DEL_GUARDADO_SALIENTE = ['Pedir imagen a Meta (guardado saliente)', 'Descargar imagen de Meta (guardado saliente)', 'Descargar enlace (guardado saliente)', 'Guardar imagen enviada'];
export function correrGuion(flujo: Flujo, guion: Guion): ResultadoGuion {
  const crm = guion.planilla ? planilla() : null;
  /** Las llamadas a dobles del turno en curso (todas, en orden). */
  const llamadasDelTurno: J[] = [];
  const envolver = (dobles: Record<string, Doble>): void => {
    for (const nombre of Object.keys(dobles)) {
      const original = dobles[nombre] as Doble;
      dobles[nombre] = (ll: LlamadaDoble) => {
        const parametros = Object.fromEntries(Object.entries(ll.parametros).filter(([k]) => !PARAMETROS_OCULTOS.includes(k)));
        // Foto exacta (07/12/2026): «Comparar con fotos de referencia» es el único nodo nuevo y no existe en la copia congelada; con el doble por omisión (`sin_referencias`) no cambia nada de lo que ve el cliente. Su llamada
        // no entra en la red de paridad (la prueba su propia suite: `foto-exacta-flujo.test.ts`), para no correr los índices de `llamadas[n]` que declaran las diferencias.
        if (ll.nodo === 'Comparar con fotos de referencia') return typeof original === 'function' ? original(ll) : original;
        // Guardado de la imagen saliente (22/12/2026, QR por enlace, autorizado por Andres, botón del 22/12/2026): ANTES lo hace por media id (3 llamadas) y AHORA por enlace (2 llamadas), así que sus llamadas no se registran en ninguno de los dos lados
        // (el doble sí corre), para no correr los índices de `llamadas[n]` que siguen (miniCRM). Lo prueba su propia suite: `guardado-saliente.test.ts` (core) y las de armado.
        if (LLAMADAS_DEL_GUARDADO_SALIENTE.includes(ll.nodo)) return typeof original === 'function' ? original(ll) : original;
        llamadasDelTurno.push({ nodo: ll.nodo, metodo: ll.metodo, url: sinSecretos(ll.url), parametros: sinSecretos(parametros), cuerpo: sinSecretos(ll.cuerpo ?? null) } as J);
        return typeof original === 'function' ? original(ll) : original;
      };
    }
  };
  let vigentes: OpcionesGuion = { ...(guion.opciones ?? {}), ...(crm ? { base: { ...BASE_PLANILLA, ...(guion.opciones?.base ?? {}) } } : {}) };
  const montar = (o: OpcionesGuion): Mundo => { const m = crear({ ...o, flujo }); if (crm) Object.assign(m.dobles, crm.dobles);
    // El indicador de escritura es una llamada a Meta sin efecto en el turno (rama lateral y hoja): el arnés la deja pasar sin doble. Aquí lleva un doble vacío solo para que su cuerpo entre en la huella.
    if (!m.dobles['Indicador de escritura'] && flujo.nodes.some((n) => n.name === 'Indicador de escritura')) m.dobles['Indicador de escritura'] = () => ({});
    envolver(m.dobles);
    return m;
  };
  const mundo = montar(vigentes);
  const turnos: Huella[] = [];
  const planes: (string | null)[] = [];
  let n = 0;
  for (const paso of guion.pasos) {
    n++;
    let reloj: number | undefined;
    if (paso.opciones) {
      const { base, ahoraMs, ...resto } = paso.opciones;
      reloj = ahoraMs;
      vigentes = { ...vigentes, ...resto, ...(base ? { base: { ...(vigentes.base ?? {}), ...base } } : {}) };
      if (Object.keys(resto).length > 0) Object.assign(mundo.dobles, montar(vigentes).dobles); // los dobles de las opciones nuevas; los del miniCRM vuelven a montarse con el mismo registro
      if (base) ponerBase(mundo, base);
    }
    if (reloj !== undefined) mundo.avanzar((reloj - mundo.ahora()) / 60_000);
    const opcionesTurno = { tolerarFallo: true, ...(reloj !== undefined ? { avanzarMin: 0 } : {}) };
    crm && (crm.escrituras.length = 0);
    llamadasDelTurno.length = 0;
    let t: ResultadoTurno;
    if (esCarrito(paso)) {
      const cabeceras = paso.cabeceras ?? { 'x-novuchat-numero': PID, 'x-novuchat-timestamp': String(mundo.ahora()), 'x-novuchat-signature': `sha256=${'0'.repeat(64)}` };
      t = mundo.turno({ headers: cabeceras, body: paso.carrito }, { ...opcionesTurno, via: 'Carrito del catálogo' });
    } else {
      const id = `${slug(guion.nombre)}.${n}`;
      t = mundo.turno(entrega(valorMeta(paso.msg, paso.tel, { wamid: paso.wamid ?? `wamid.PAR.${id}`, phoneId: paso.phoneId, contacto: paso.contacto }), paso.entrega ?? `entrega.PAR.${id}`), opcionesTurno);
    }
    // 17/12/2026: las tres lecturas de la planilla del miniCRM (Buscar teléfono, Leer IDs, Leer encabezados) cambiaron de orden entre ANTES y AHORA (la búsqueda va al final). Se reordenan SOLO esas tres, a un orden
    // canónico y en ambos lados; todo lo demás (mensajes, avisos, filas escritas, estado y las demás llamadas) se compara exacto y en orden.
    turnos.push(huellaDe(t, crm?.escrituras ?? [], normalizarLecturasDelCrm(llamadasDelTurno)));
    planes.push(((t.porNodo['Armar mensajes'] ?? [])[0]?.['plan'] as string | undefined) ?? null);
  }
  const repetidos = Object.fromEntries([...mundo.repetidos.entries()].map(([nodo, vistos]) => [nodo, [...vistos].sort()]));
  return { guion: guion.nombre, turnos, estado: canonico({ sd: mundo.sd, sdNodos: mundo.sdNodos, repetidos }), planes };
}

function huellaDe(t: ResultadoTurno, escrituras: J[], llamadas: J[]): Huella {
  const reg = (nodo: string): unknown[] => t.registro.filter((r) => r.nodo === nodo).map((r) => canonico(r.cuerpo ?? null));
  const envio = (e: ResultadoTurno['mensajes'][number]): J => ({ nodo: e.nodo, a: e.a, respaldo: e.respaldo, ok: e.ok, payload: canonico(e.payload) });
  return canonico({
    mensajes: t.mensajes.map(envio),
    avisos: t.avisos.map(envio),
    ingesta: t.registro.filter((r) => r.rol === 'ingesta').map((r) => ({ nodo: r.nodo, ok: r.ok, cuerpo: r.cuerpo ?? null })),
    modelo: reg('Conversar con el modelo'),
    cotejo: reg('Cotejar en el servidor'),
    guardarComprobante: reg('Guardar comprobante'),
    crm: escrituras.map((e) => ({ ...e })),
    esperas: t.esperas.map((e) => ({ nodo: e.nodo, segundos: e.segundos })),
    fallo: t.fallo ? { nodo: t.fallo.nodo, mensaje: t.fallo.mensaje } : null,
    llamadas: llamadas.map((l) => ({ ...l })),
    webhook: t.respuestasWebhook.map((r) => ({ nodo: r.nodo, codigo: r.codigo, respondWith: r.respondWith, cuerpo: r.cuerpo ?? null })),
  }) as Huella;
}

// ------------------------------------------------------------------------------------------------ datos del comercio cambiados a propósito (19/12/2026)
/**
 * HORARIO DE WALISUMA (19/12/2026; confirmado por el comercio, sin fecha de fin): las dos tiendas abren de lunes a viernes de 10:00 a 19:00 y el sábado La Paz de 10:00 a 17:00 y Santa Cruz de 10:00 a 15:00. Cambian TRES valores que YA existían
 * en «Config base» de la copia congelada: `horarioTiendas` (el texto que ve la clienta), `horarioDias` (suma el sábado: imprecisión declarada, el sábado de 15:00 o 17:00 a 19:00 cuenta como «en horario») y `contactoAviso` (solo el rótulo de
 * reemplazo, que pasó a ser propio de Walisuma; las suites lo pisan con `REC`, no se ve en ningún turno). Son DATOS del tenant, no código: la copia congelada es la fuente del código de ANTES, y su ANTES se corre con estos mismos datos
 * (`conLosDatosDeHoy`), de modo que cada guion compara código contra código con el mismo dato en los dos lados. Nada más se toca: cualquier otro valor de «Config base» sigue pidiendo igualdad exacta (`paridad.test.ts`, negado).
 */
const DATOS_DE_HOY = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../../scripts/datos/walisuma/walisuma.json'), 'utf8')) as { configBase: Record<string, string> };
/** El dato nuevo `horarioCierresPorTienda` (tanda 2, P8): una asignación MÁS de «Config base», entre las de la configuración; la prueba de bytes la admite solo con este valor. */
export const VALOR_CIERRES_POR_TIENDA = String(DATOS_DE_HOY.configBase['horarioCierresPorTienda']);
export const VALORES_DE_CONFIG_BASE_CAMBIADOS: Record<string, string> = Object.fromEntries(['contactoAviso', 'horarioTiendas', 'horarioDias'].map((k) => [k, String(DATOS_DE_HOY.configBase[k])]));
/** Las asignaciones de «Config base» con los tres valores declarados puestos a los de hoy (sin tocar el resto). */
export const asignacionesConLosDatosDeHoy = <T extends { name: string; value: unknown }>(asignaciones: T[]): T[] => asignaciones.map((a) => (a.name in VALORES_DE_CONFIG_BASE_CAMBIADOS ? { ...a, value: VALORES_DE_CONFIG_BASE_CAMBIADOS[a.name] } : a));
/** La copia congelada (o cualquier flujo de ANTES) con los datos del comercio de hoy en «Config base»; el código es el de ANTES, intacto. */
export function conLosDatosDeHoy(flujo: Flujo): Flujo {
  const x = JSON.parse(JSON.stringify(flujo)) as Flujo;
  const n = x.nodes.find((y) => y.name === 'Config base')!;
  const a = (n.parameters as J)['assignments'] as { assignments: { name: string; value: unknown }[] };
  a.assignments = asignacionesConLosDatosDeHoy(a.assignments);
  return x;
}
export const correrTodos = (flujo: Flujo, guiones: Guion[] = GUIONES): ResultadoGuion[] => guiones.map((g) => correrGuion(flujo, g));

// ------------------------------------------------------------------------------------------------ utilidades de los guiones
const msg = (tel: string, texto: string, op: Partial<PasoMensaje> = {}): PasoMensaje => ({ tel, msg: mTexto(texto), ...op });
const med = (tel: string, m: J, op: Partial<PasoMensaje> = {}): PasoMensaje => ({ tel, msg: m, ...op });
/** El último texto que escribió el cliente, tal como lo recibe el modelo. */
const ultimo = (ll: LlamadaDoble): string => { const c = ((ll.cuerpo?.['contents'] ?? []) as { parts: { text: string }[] }[]); return c[c.length - 1]?.parts[0]?.text ?? ''; };
/** Un modelo simulado que es función del TEXTO del cliente: la primera regla cuyo patrón coincide; si ninguna, `defecto`. Nunca depende de cuántas veces se lo llamó. */
const porTexto = (reglas: [RegExp, J | string][], defecto: J | string = modelo('Con gusto. ¿Qué pieza le interesa?')) => (ll: LlamadaDoble): J | string => {
  const t = ultimo(ll);
  for (const [re, r] of reglas) if (re.test(t)) return r;
  return defecto;
};
const BIL = [{ id: 'billetera-cuero', cantidad: 1 }];
const tel = (n: number): string => `591000000${String(n).padStart(2, '0')}`;
const UBICACION: J = { type: 'location', location: { latitude: -16.5, longitude: -68.12, name: 'Casa', address: 'Calacoto' } };
const COMPROBANTE_W = { ...COMPROBANTE, bancoOrigen: 'Banco Union', transaccion: 'OP-778899' };
const imagenDe = (o: J): J => ({ categoria: 'publicidad', texto: '', titular_principal: '', descripcion: '', ...o });
/** El pedido de una billetera con recojo y el QR emitido (dos turnos); el turno del QR es el 2.º. */
const modeloVenta = porTexto([[/recojo|pagar/i, modelo('Con gusto, lo anoto.', { lineas: BIL, entrega: ENTREGA })], [/billetera/i, modelo('Con gusto, lo anoto.', { lineas: BIL })]]);
const preludioQr = (t: string = ANA): Paso[] => [msg(t, 'quiero una billetera'), msg(t, 'quiero pagar: recojo en tienda')];
const IMG = (n: number, extra: J = {}): J => mImagen({ id: `media-comprobante-${n}`, caption: '', ...extra });
/** Etapa 3b (01/12/2026): los mapas de las dos tiendas y un catálogo largo (24 piezas de nombre largo y precio bajo, para que el resumen no quepa en un mensaje con botón). */
const MAPAS_3B = { tiendaLaPazCoordenadas: '-16.542254,-68.0799787', tiendaSantaCruzCoordenadas: '-17.7648323,-63.1992316' };
const CAT_LARGO_3B = Array.from({ length: 24 }, (_, i) => { const n = String(i + 1).padStart(2, '0'); return { id: `pieza-${n}`, nombre: `Manta tejida a mano de lana de alpaca, diseño ${n}`, descripcion: 'Tejida a mano.', area: 'Hogar y oficina · Mantas', precio: 5 + i, moneda: 'BOB', activo: true }; });

// ------------------------------------------------------------------------------------------------ los guiones
export const GUIONES: Guion[] = [
  {
    nombre: 'venta-completa-texto',
    descripcion: 'saludo, pedido de una billetera, recojo con el QR, comprobante válido (Pedido confirmado) y los datos de factura',
    opciones: { modeloDice: modeloVenta, medio: { clasificacion: COMPROBANTE_W }, cotejo: cotejoValidoConCodigo(450) },
    pasos: [
      msg(ANA, 'hola'),
      msg(ANA, 'quiero una billetera'),
      msg(ANA, 'quiero factura a nombre de Ana, NIT 77665544', { nota: 'factura antes de pagar: texto fijo, el NIT no llega al modelo' }),
      msg(ANA, 'recojo en tienda, a nombre de Ana Pérez, 71234567', { nota: 'pedido y entrega completos: sale el QR' }),
      med(ANA, IMG(1), { opciones: { panel: panelConQr(450) }, nota: 'el comprobante cierra el pedido' }),
      msg(ANA, 'Razón social: Mariana Quiroga, NIT: 482910301', { opciones: { panel: panelOk() }, nota: 'la factura viaja solo en el aviso' }),
      msg(ANA, 'gracias'),
    ],
  },
  {
    nombre: 'envio-bajo-umbral-ubicacion',
    descripcion: 'envío en La Paz bajo Bs 500: pide el pin, sale el QR solo por las piezas y UN aviso a cotizar el envío',
    opciones: { modeloDice: porTexto([[/llaveros|pagar/i, modelo('Con gusto, lo anoto.', { lineas: [{ id: 'llavero-llama', cantidad: 3 }], entrega: ENVIO })]]) },
    pasos: [
      msg(ANA, 'quiero tres llaveros, envío a Av. Arce 2345, Sopocachi'),
      msg(ANA, 'quiero pagar'),
      med(ANA, UBICACION, { nota: 'el pin llega: sale el QR y el aviso a cotizar' }),
      msg(ANA, 'gracias, ¿a qué hora cierran?'),
    ],
  },
  {
    nombre: 'carrito-catalogo-web',
    descripcion: 'el pedido del catálogo web (retiro), los datos que faltan, el QR y los carritos que no se contestan',
    opciones: {
      panel: panelOk({ catalogo: [
        { id: 'billetera-clasica', nombre: 'Billetera clásica', area: 'Accesorios · Billeteras', precio: 450, moneda: 'BOB', activo: true },
        { id: 'bufanda-dennis', nombre: 'Bufanda Dennis', area: 'Accesorios · Bufandas y chales', precio: 880, moneda: 'BOB', activo: true },
      ] }),
      modeloDice: modelo('Gracias.', { lineas: [{ id: 'billetera-clasica', cantidad: 1 }, { id: 'bufanda-dennis', cantidad: 1 }], entrega: { modo: 'Recojo en tienda', ciudad: 'La Paz', nombre: 'Silvana Pérez', telefono: '70661250' } }),
    },
    pasos: ((): Paso[] => {
      const cuerpo = (op: J = {}): J => ({
        tipo: 'carrito', tenantId: 'walisuma', telefono: ANA, accion: 'responder', pedidoId: 'cat_a1', conversacionId: `wa_${ANA}`, ventanaAbierta: true,
        items: [{ id: 'billetera-clasica', nombre: 'Billetera clásica', cantidad: 1, subtotal: 450 }, { id: 'bufanda-dennis', nombre: 'Bufanda Dennis', cantidad: 1, subtotal: 880 }],
        total: 1330, moneda: 'Bs', entrega: 'retiro', costoEnvio: 0, direccion: '', nota: 'Bufanda roja', descartados: [], ...op,
      });
      return [
        { carrito: cuerpo(), nota: 'el pedido del catálogo: el resumen y lo que falta' },
        msg(ANA, 'Silvana Pérez, La Paz, 70661250'),
        { carrito: cuerpo(), nota: 'el mismo pedidoId no se procesa dos veces' },
        { carrito: cuerpo({ pedidoId: 'cat_b2', ventanaAbierta: false, accion: 'plantilla_carrito_espera' }), nota: 'ventana cerrada: ningún texto libre' },
        { carrito: cuerpo({ pedidoId: 'cat_c3', tenantId: 'otro-comercio' }), nota: 'carrito de otro comercio' },
        { carrito: cuerpo({ pedidoId: 'cat_d4', items: [{ id: 'billetera-clasica', nombre: 'Billetera clásica', cantidad: 1, subtotal: 450 }, { id: 'pieza-fantasma', nombre: 'Pieza fantasma', cantidad: 2, subtotal: 100 }], total: 550 }), nota: 'pieza que no se vende' },
      ];
    })(),
  },
  {
    nombre: 'cobro-cambiado-cierra',
    descripcion: 'con el QR abierto el cliente cambia el pedido: se avisa al servidor (cobro_cancelado) y sale OTRO QR; luego vacía el pedido',
    opciones: { modeloDice: porTexto([[/quita todo/i, modelo('Entendido.', { lineas: [], entrega: ENTREGA })], [/mejor dos|pagar ya/i, modelo('Con gusto.', { lineas: [{ id: 'billetera-cuero', cantidad: 2 }], entrega: ENTREGA })], [/recojo|pagar/i, modelo('Con gusto.', { lineas: BIL, entrega: ENTREGA })], [/billetera/i, modelo('Con gusto.', { lineas: BIL })]]) },
    pasos: [
      msg(ANA, 'una billetera'),
      msg(ANA, 'quiero pagar, recojo en tienda'),
      msg(ANA, 'mejor dos', { opciones: { panel: panelConQr(450) }, nota: 'cambio SIN decir pagar con el QR abierto' }),
      msg(ANA, 'quiero pagar ya', { opciones: { panel: panelConQr(900) }, nota: 'mismo carrito y QR abierto: solo el recordatorio' }),
      msg(ANA, 'quita todo, mejor no', { nota: 'vacía el pedido: el QR anterior queda anulado' }),
    ],
  },
  {
    nombre: 'cobro-cambiado-servidor-no-cierra',
    descripcion: 'con el QR abierto el cliente cambia el pedido y el servidor no puede cerrar el cobro: no sale otro QR, pasa con recepción y dice que no pague con el anterior',
    opciones: { cancelar: 'cae', modeloDice: porTexto([[/mejor dos/i, modelo('Con gusto.', { lineas: [{ id: 'billetera-cuero', cantidad: 2 }], entrega: ENTREGA })], [/recojo|pagar/i, modelo('Con gusto.', { lineas: BIL, entrega: ENTREGA })], [/billetera/i, modelo('Con gusto.', { lineas: BIL })]]) },
    pasos: [
      msg(ANA, 'una billetera'),
      msg(ANA, 'quiero pagar, recojo en tienda'),
      msg(ANA, 'mejor dos, quiero pagar', { opciones: { panel: panelConQr(450) } }),
    ],
  },
  {
    nombre: 'qr-abierto-pide-envio',
    descripcion: 'PR del QR (03/12/2026): con el QR ya enviado el cliente pide cambiar a envío. El modelo NO nombra el QR (el prompt se lo prohíbe con el cobro abierto) y el CÓDIGO antepone la frase fija del comercio, en el mismo mensaje, mientras la entrega cambia (envío, nombre y teléfono); si el modelo lo nombrara igual, el filtro de datos de pago lo rechaza (no se afloja) y sale la frase más el respaldo',
    opciones: {
      modeloDice: porTexto([
        [/por favor/i, modelo('Con gusto. Su QR sigue abierto por el mismo monto de las piezas. ¿me indica la dirección exacta?', { lineas: BIL, entrega: { ...ENVIO, direccion: '', nombre: 'Juan Perez Mamani', telefono: '71234567' } })],
        [/Juan Perez/i, modelo('Gracias, Juan. ¿me indica la dirección exacta?', { lineas: BIL, entrega: { ...ENVIO, direccion: '', nombre: 'Juan Perez Mamani', telefono: '71234567' } })],
        [/cambiar a envío/i, modelo('Con gusto, lo pasamos a envío. ¿me indica su nombre completo, su teléfono y la dirección exacta?', { lineas: BIL, entrega: { ...ENVIO, direccion: '', nombre: '', telefono: '' } })],
        [/recojo|pagar/i, modelo('Con gusto, lo anoto.', { lineas: BIL, entrega: ENTREGA })],
        [/billetera/i, modelo('Con gusto, lo anoto.', { lineas: BIL })],
      ]),
    },
    pasos: [
      msg(ANA, 'quiero una billetera'),
      msg(ANA, 'quiero pagar, recojo en tienda', { nota: 'el QR sale' }),
      msg(ANA, 'mejor quiero cambiar a envío', { opciones: { panel: panelConQr(450) }, nota: 'con el QR abierto pide envío: frase fija + la petición de datos del modelo, sin respaldo' }),
      msg(ANA, 'Juan Perez Mamani, celular 71234567', { opciones: { panel: panelConQr(450) }, nota: 'nombre y teléfono: se toman los datos, sin respaldo; falta la dirección' }),
      msg(ANA, 'quiero cambiar a envío, por favor', { opciones: { panel: panelConQr(450) }, nota: 'el modelo desobedece y nombra el QR: el filtro lo rechaza; sale la frase fija más el respaldo' }),
    ],
  },
  {
    nombre: 'comprobante-por-corregir',
    descripcion: 'con el QR abierto: aproximado, monto distinto 1.º y 2.º intento, ilegible, ya visto y el 3.er intento (en revisión)',
    opciones: { modeloDice: modeloVenta, medio: { clasificacion: COMPROBANTE } },
    pasos: [
      ...preludioQr(),
      med(ANA, IMG(1), { opciones: { panel: panelConQr(450), cotejo: { statusCode: 200, body: { estado: 'aproximado', importe: 450, montoLeido: 445, avisarComercio: true } } }, nota: 'aproximado' }),
      med(ANA, IMG(2), { opciones: { cotejo: cotejoMontoDistinto(400, 450, 1) }, nota: 'monto distinto, 1.er intento' }),
      med(ANA, IMG(3), { opciones: { cotejo: cotejoMontoDistinto(410, 450, 2) }, nota: 'monto distinto, 2.º intento' }),
      med(ANA, IMG(4), { opciones: { cotejo: { statusCode: 200, body: { estado: 'reintentar', motivo: 'ilegible', importe: 450 } } }, nota: 'ilegible' }),
      med(ANA, IMG(5), { opciones: { cotejo: { statusCode: 200, body: { estado: 'ya_resuelto' } } }, nota: 'ya visto' }),
      med(ANA, IMG(6), { opciones: { cotejo: cotejoEnRevision(420, 450) }, nota: 'monto distinto, 3.er intento: en revisión' }),
    ],
  },
  {
    nombre: 'comprobante-valido',
    descripcion: 'comprobante válido con la plantilla principal del aviso (10 variables), la factura que se vuelve a pedir, «sin factura» y un NIT después de decirlo',
    opciones: { modeloDice: modeloVenta, medio: { clasificacion: COMPROBANTE_W }, cotejo: cotejoValidoConCodigo(450) },
    pasos: [
      ...preludioQr(),
      med(ANA, IMG(1), { opciones: { panel: panelConQr(450) }, nota: 'válido: Pedido confirmado' }),
      msg(ANA, 'sí quiero factura', { opciones: { panel: panelOk() }, nota: 'vuelve a pedir los datos, sin aviso ni botón' }),
      msg(ANA, 'a mi nombre nomás', { nota: 'sin factura: S/N y NIT 0, no se insiste' }),
      msg(ANA, 'mejor sí, NIT 482910301', { nota: 'ya dijo «sin factura»: pasa con nuestra encargada' }),
    ],
  },
  {
    nombre: 'comprobante-sin-cotejo',
    descripcion: 'el cotejo del servidor cae: el comprobante pasa con recepción (aviso y botón) y diez imágenes seguidas dan UN solo aviso',
    opciones: { modeloDice: modeloVenta, medio: { clasificacion: COMPROBANTE }, cotejo: 'cae' },
    pasos: [
      ...preludioQr(),
      med(ANA, IMG(1), { opciones: { panel: panelConQr(450) } }),
      med(ANA, IMG(2)),
      med(ANA, IMG(3), { opciones: { guardado: { statusCode: 503, body: {} } }, nota: 'ni el guardado ni el cotejo' }),
    ],
  },
  {
    nombre: 'comprobante-sin-pedido',
    descripcion: 'un comprobante sin pedido con QR abierto no se coteja: recepción (aviso y botón); con el cobro real abierto, una foto que no es pieza va como comprobante sin cotejar',
    opciones: { medio: { clasificacion: COMPROBANTE } },
    pasos: [
      med(ANA, IMG(1)),
      med(BETO, IMG(2), { opciones: { medio: { clasificacion: imagenDe({ categoria: 'foto', descripcion: 'una captura con cifras' }) }, panel: panelConQr(100) }, nota: 'foto con cobro abierto' }),
    ],
  },
  {
    nombre: 'miniCRM',
    descripcion: 'con la planilla del miniCRM: una fila al empezar, el QR (dos mensajes y UN solo prospecto), el comprobante y la baja actualizan la fila',
    planilla: true,
    opciones: { modeloDice: modeloVenta, medio: { clasificacion: COMPROBANTE }, cotejo: cotejoValidoConCodigo(450) },
    pasos: [
      msg(ANA, 'hola'),
      msg(ANA, 'quiero una billetera'),
      msg(ANA, 'quiero pagar: recojo en tienda'),
      med(ANA, IMG(1), { opciones: { panel: panelConQr(450) } }),
      msg(BETO, 'quiero hablar con una persona', { opciones: { panel: panelOk() } }),
      msg(BETO, 'no me escribas más'),
      msg(EXTRANJERO, 'hola', { opciones: { base: { prefijosPermitidos: '591' } }, nota: 'otro país: no guarda' }),
    ],
  },
  {
    nombre: 'avisos',
    descripcion: 'el aviso al comercio: plantilla principal, plantilla de respaldo, rechazo de Meta de una plantilla, sin plantilla ni ventana, texto libre con la ventana abierta y su rechazo',
    pasos: [
      msg(ANA, 'quiero hablar con una persona', { nota: 'plantilla principal (aviso_pedido_equipo)' }),
      msg(BETO, 'quiero hablar con una persona', { opciones: { base: { avisoPedidoEstado: 'PENDING' } }, nota: 'respaldo (pedido_registrado)' }),
      msg(tel(50), 'quiero hablar con una persona', { opciones: { base: { avisoPedidoEstado: 'APPROVED' }, aviso: 'error' }, nota: 'Meta rechaza la plantilla' }),
      msg(tel(55), 'quiero hablar con una persona', { opciones: { aviso: 'acepta', base: { avisoPedidoEstado: 'PENDING', avisoRespaldoEstado: 'PENDING' } }, nota: 'sin plantilla aprobada ni ventana: no hay aviso' }),
      msg(REC, 'hola', { opciones: { base: { avisoPedidoEstado: 'APPROVED', avisoRespaldoEstado: 'APPROVED' } }, nota: 'recepción escribe: se abre su ventana' }),
      msg(tel(51), 'quiero hablar con una persona', { nota: 'texto libre' }),
      msg(tel(52), 'quiero hablar con una persona', { opciones: { aviso: 'error' }, nota: 'Meta rechaza el texto libre' }),
      msg(tel(53), 'quiero hablar con una persona', { opciones: { aviso: 'lanza' }, nota: 'la red del aviso cae' }),
      msg(tel(51), 'quiero regalos corporativos para mi empresa', { opciones: { aviso: 'acepta' }, nota: 'segundo aviso dentro de 30 minutos: no sale otro' }),
    ],
  },
  {
    nombre: 'derivacion-por-motivo',
    descripcion: 'pasar con nuestra encargada por cada motivo que el flujo puede provocar: cambio, personalización, volumen, pieza sin precio, factura, sin cobro, modelo caído, sin catálogo y pago con problema',
    opciones: { modeloDice: porTexto([[/algo especial/i, modelo('Lo ve una persona.', { quiereHablar: true })], [/sin cobro|pagar/i, modelo('Con gusto.', { lineas: BIL, entrega: ENTREGA })]]) },
    pasos: [
      msg(tel(11), 'quiero hablar con una persona'),
      msg(tel(12), 'me regalaron una bufanda la semana pasada y quisiera cambiarla por otro color'),
      msg(tel(13), '¿pueden grabar el logo de nuestra empresa en las billeteras?'),
      msg(tel(14), 'necesito regalos corporativos para mi empresa'),
      msg(tel(15), 'quiero 300 bufandas'),
      msg(tel(16), 'quiero el tapiz mujer río 66 x 31'),
      msg(tel(17), '¿cuánto cuestan los tapices?'),
      msg(tel(18), 'quiero algo especial hecho a medida'),
      msg(tel(20), 'una billetera sin cobro', { opciones: { panel: panelSinCobro() }, nota: 'sin QR de cobro real: el pedido queda anotado' }),
      msg(tel(20), 'quiero pagar', { nota: 'sin QR de cobro real: recepción coordina el pago' }),
      msg(tel(21), 'quiero una billetera', { opciones: { panel: panelOk(), modeloDice: 'cae' }, nota: 'el modelo cae' }),
      msg(tel(22), 'quiero una billetera', { opciones: { modeloDice: null }, nota: 'el modelo no devuelve texto' }),
      msg(tel(23), 'quiero una billetera', { opciones: { modeloDice: 'lo siento, no sé' }, nota: 'el modelo no devuelve JSON' }),
      msg(tel(24), 'hola', { opciones: { panel: 'cae', modeloDice: undefined }, nota: 'sin catálogo' }),
      med(tel(25), mImagen({ id: 'media-pago-1' }), { opciones: { panel: panelOk(), medio: { clasificacion: imagenDe({ categoria: 'pago_con_problema', texto: 'Pago rechazado' }) } }, nota: 'pago con problema' }),
      med(tel(26), mImagen({ id: 'media-foto-1' }), { opciones: { medio: { clasificacion: imagenDe({ categoria: 'foto', texto: 'Sillón de cuero', descripcion: 'un sillón de cuero en una sala' }) } }, nota: 'imagen sin coincidencia con el catálogo' }),
    ],
  },
  {
    nombre: 'baja',
    descripcion: 'la baja por texto sola, dentro de una ráfaga, por nota de voz, y al volver a escribir se atiende como siempre',
    opciones: {
      dobles: { 'Consultar ráfaga': ((): Doble => {
        // El servidor de la ráfaga: lo escrito por el teléfono, relativo al mensaje pedido (hasta 5 antes, el propio y hasta 3 después).
        const hilo = [{ idMeta: 'wamid.PAR.baja.r1', tipo: 'text', texto: 'dame de baja', ms: 1_000_000 }, { idMeta: 'wamid.PAR.baja.r2', tipo: 'text', texto: 'gracias', ms: 1_000_600 }];
        return (ll) => {
          const id = String((((ll.cuerpo as J | undefined)?.['rafaga'] ?? {}) as J)['idMeta']);
          const i = hilo.findIndex((f) => f.idMeta === id);
          return { rafaga: { v: 1, fragmentos: i < 0 ? [] : hilo.slice(Math.max(0, i - 5), i + 4) } };
        };
      })() },
    },
    pasos: [
      msg(ANA, 'no me escribas más', { nota: 'baja sola' }),
      msg(ANA, 'hola, quiero una billetera', { nota: 'al volver: se atiende' }),
      msg(BETO, 'dame de baja', { wamid: 'wamid.PAR.baja.r1', nota: 'ráfaga: el primer texto calla' }),
      msg(BETO, 'gracias', { wamid: 'wamid.PAR.baja.r2', nota: 'ráfaga: responde UNA vez, con la baja' }),
      med(tel(31), mAudio(), { opciones: { medio: { transcripcion: 'dame de baja' } }, nota: 'baja por nota de voz' }),
      med(tel(32), mAudio(), { opciones: { medio: { transcripcion: 'mándame el QR y no me llames que estoy en reunión' } }, nota: 'frase corta con «no me llames»' }),
      msg(tel(33), 'no me escribas el precio, mándame el QR', { nota: 'no es baja' }),
    ],
  },
  {
    nombre: 'identidad',
    descripcion: '«¿eres un bot?» en sus variantes recibe el texto fijo que dice que es una IA; las preguntas parecidas siguen a la conversación',
    opciones: { modeloDice: modelo('Soy Carla, del equipo de ventas.') },
    pasos: [
      msg(ANA, '¿Es usted un robot?'),
      msg(BETO, '¿Me atiende una persona?'),
      msg(tel(41), 'erez un bot'),
      msg(tel(42), '¿es cuero real?', { nota: 'control: sigue al modelo, que se presenta como persona y no sale' }),
      msg(tel(43), 'hola', { nota: 'el saludo fijo' }),
    ],
  },
  {
    nombre: 'medios',
    descripcion: 'audio (entendido, ilegible, largo), imagen de anuncio de una pieza, foto de otra cosa, documento, sticker, medio pesado, ubicación y anuncio de Meta',
    opciones: { modeloDice: modelo('Con gusto. ¿Qué pieza le interesa?'), medio: { transcripcion: 'hola, quiero una manta' } },
    pasos: [
      med(ANA, mAudio(), { nota: 'audio entendido' }),
      med(BETO, mAudio({ id: 'media-aud-2' }), { opciones: { medio: { transcripcion: null } }, nota: 'audio ilegible' }),
      med(tel(61), mAudio({ id: 'media-aud-3' }), { opciones: { medio: { bytes: 20_000_000 } }, nota: 'nota de voz larga' }),
      med(tel(62), mImagen({ id: 'media-img-1', caption: 'tienes estos?' }), { opciones: { medio: { clasificacion: imagenDe({ texto: 'Bufandas de vicuña' , titular_principal: 'Bufandas de vicuña', descripcion: 'un anuncio' }) } }, nota: 'foto de una pieza del catálogo' }),
      med(tel(70), mImagen({ id: 'media-img-0' }), { opciones: { medio: { bytes: 20_000_000 } }, nota: 'imagen pesada (plan archivo)' }),
      med(tel(63), mImagen({ id: 'media-img-2' }), { opciones: { medio: { bytes: 100_000, clasificacion: imagenDe({ categoria: 'otro', texto: '' }) } }, nota: 'imagen que no es nada' }),
      med(tel(64), mImagen({ id: 'media-img-3' }), { opciones: { panel: panelOk({ anuncios: [{ id: 'inv', titulares: ['Bufandas de vicuña para este invierno'], angulo: 'Abrigo con historia', producto: { id: 'bufanda-vicuna', nombre: 'Bufanda de vicuña', precio: 7795, agotado: false } }] }), medio: { clasificacion: imagenDe({ texto: 'Bufandas de vicuña para este invierno', titular_principal: 'Bufandas de vicuña para este invierno' }) } }, nota: 'anuncio de una campaña vigente' }),
      med(tel(65), mDocumento(), { opciones: { medio: { clasificacion: { categoria: 'otro', texto: '' } } }, nota: 'documento (el flujo lo trata como imagen_otra)' }),
      med(tel(66), mSticker(), { nota: 'sticker' }),
      med(tel(67), UBICACION, { nota: 'ubicación sin pedido' }),
      med(tel(68), { ...mTexto('Hola, precio por favor'), referral: { source_id: '100000000001', source_type: 'ad', headline: 'Llavero', body: 'x' } }, { opciones: { base: { anunciosMeta: '100000000001:billetera-cuero,llavero-llama|100000000002:general' } }, nota: 'anuncio de Meta por source_id' }),
      med(tel(69), { type: 'reaction', reaction: { message_id: 'wamid.X', emoji: '👍' } }, { nota: 'tipo de mensaje no leído: texto cortés' }),
    ],
  },
  {
    nombre: 'puerta',
    descripcion: 'comercio suspendido, número de otro país, uso extendido (operador) y pausa por Tomar',
    pasos: [
      msg(ANA, 'hola', { opciones: { panel: { statusCode: 409, body: { mensajeCortesia: SUSPENDIDO } } }, nota: 'suspendido' }),
      med(BETO, mImagen({ id: 'media-img-s' }), { nota: 'suspendido, con medio' }),
      msg(EXTRANJERO, 'hola', { opciones: { panel: panelOk(), base: { prefijosPermitidos: '591' } }, nota: 'fuera de país' }),
      msg(tel(71), 'hola', { opciones: { ingesta: { atencion: { estado: 'operador', avisarRecepcion: 'operador' } } }, nota: 'uso extendido: aviso fijo y botón' }),
      msg(tel(71), '¿hay alguien?', { nota: 'segundo turno en operador: un solo aviso' }),
      med(tel(72), mAudio(), { opciones: { ingesta: { atencion: { estado: 'bloqueado', avisarRecepcion: '' } } }, nota: 'pausa por Tomar: audio' }),
      msg(tel(72), 'quiero una billetera y quiero pagar', { nota: 'pausa por Tomar: texto' }),
      msg(tel(73), 'hola', { opciones: { ingesta: undefined, panel: panelOk({ atencion: { estado: 'bloqueado' } }) }, nota: 'pausa por Tomar que viene del panel' }),
      msg(tel(74), 'hola', { opciones: { panel: panelOk() }, wamid: 'wamid.PAR.puerta.dup', entrega: 'entrega.PAR.puerta.dup', nota: 'control: con la atención normal sí contesta' }),
      msg(tel(74), 'hola', { wamid: 'wamid.PAR.puerta.dup', entrega: 'entrega.PAR.puerta.dup2', nota: 'el mismo mensaje entregado otra vez: se descarta' }),
      msg(tel(74), 'hola otra vez', { entrega: 'entrega.PAR.puerta.dup', nota: 'la misma entrega repetida: se descarta' }),
    ],
  },
  {
    nombre: 'fallas',
    descripcion: 'el modelo cae, no devuelve JSON, promete sin respaldo, dice un total inventado o afirma un pago; el envío a Meta falla',
    pasos: [
      msg(ANA, 'quiero una billetera', { opciones: { modeloDice: 'cae' } }),
      msg(BETO, 'quiero una billetera', { opciones: { modeloDice: 'lo siento, no sé' } }),
      msg(tel(81), '¿tienen más modelos?', { opciones: { modeloDice: modelo('Te aviso luego cuando tengamos novedades.') } }),
      msg(tel(82), '¿tienen más modelos?', { opciones: { modeloDice: modelo('Un asesor se comunicará contigo.') } }),
      msg(tel(83), 'hola', { opciones: { modeloDice: modelo('Tu pago fue acreditado, gracias.') } }),
      msg(tel(84), 'hola', { opciones: { modeloDice: modelo('Son Bs 1 en total, un precio especial.', { lineas: BIL }) } }),
      msg(tel(85), 'hola', { opciones: { modeloDice: modelo('Soy Carla, del equipo de ventas.') }, nota: 'negación implícita de ser una IA' }),
      msg(tel(86), 'hola', { opciones: { modeloDice: modelo('Con gusto le ayudamos.'), envio: { 'Enviar a WhatsApp': 'error' } }, nota: 'Meta rechaza el envío' }),
      msg(tel(87), 'hola', { opciones: { envio: { 'Enviar a WhatsApp': 'lanza' } }, nota: 'la red del envío cae' }),
      msg(tel(88), 'hola', { opciones: { envio: { 'Enviar a WhatsApp': 'acepta', 'Enviar respaldo': 'acepta' } }, nota: 'control: el envío vuelve' }),
    ],
  },
  // ---------------------------------------------------------------------------------------------- Etapa 3b (01/12/2026): los guiones de las frases con marcadores
  {
    nombre: 'textos-del-pedido',
    descripcion: 'las frases del pedido y del envío: la política con y sin umbral, la ubicación de las tiendas (con y sin dirección), lo que falta para cerrar, el pedido sin cobro (recojo con horario y mapa, envío a cotizar y envío gratis), el QR ya abierto y la entrega a coordinar del catálogo web',
    opciones: {
      base: { ...MAPAS_3B, horarioTiendas: 'Lunes a sábado, 10:00 a 19:00' },
      modeloDice: porTexto([
        [/billetera, recojo sin tienda/i, modelo('Con gusto, lo anoto.', { lineas: BIL, entrega: { modo: 'Recojo en tienda', nombre: 'Ana Pérez', telefono: '71234567' } })],
        [/envío en La Paz, a nombre/i, modelo('Con gusto, lo anoto.', { lineas: BIL, entrega: { modo: 'Envío en La Paz', ciudad: 'La Paz', nombre: 'Ana Pérez' } })],
        [/tres llaveros/i, modelo('Con gusto, lo anoto.', { lineas: [{ id: 'llavero-llama', cantidad: 3 }], entrega: ENVIO })],
        [/una bufanda/i, modelo('Con gusto, lo anoto.', { lineas: [{ id: 'bufanda-vicuna', cantidad: 1 }], entrega: ENVIO })],
        [/recojo|pagar/i, modelo('Con gusto, lo anoto.', { lineas: BIL, entrega: ENTREGA })],
        [/billetera/i, modelo('Con gusto, lo anoto.', { lineas: BIL })],
      ]),
    },
    pasos: [
      msg(tel(80), 'cuánto cuesta el envío', { nota: 'política de envío con umbral' }),
      msg(tel(80), 'y el envío tiene costo?', { opciones: { base: { envioGratisDesdeBs: 0 } }, nota: 'política de envío sin umbral declarado' }),
      msg(tel(81), '¿dónde queda la tienda de La Paz?', { opciones: { base: { envioGratisDesdeBs: 500 } }, nota: 'la tienda con su dirección y su mapa' }),
      msg(tel(82), '¿dónde quedan sus tiendas?', { nota: 'las dos tiendas, cada una con su mapa' }),
      msg(tel(83), '¿dónde queda la tienda de La Paz?', { opciones: { base: { tiendaLaPaz: '' } }, nota: 'la tienda sin dirección: solo el mapa' }),
      msg(tel(84), 'quiero una billetera', { opciones: { base: { tiendaLaPaz: 'Calle Claudio Aliaga 1231, San Miguel' } }, nota: 'el pedido sin entrega: el prompt dice todo lo que falta' }),
      msg(tel(84), 'billetera, recojo sin tienda', { nota: 'recojo sin tienda: falta la tienda' }),
      msg(tel(84), 'ok', { nota: 'sigue faltando la tienda (el prompt la nombra)' }),
      msg(tel(85), 'quiero una billetera'),
      msg(tel(85), 'envío en La Paz, a nombre de Ana Pérez', { nota: 'envío sin teléfono ni dirección exacta' }),
      msg(tel(85), 'ok', { nota: 'el prompt pide el teléfono y la dirección' }),
      msg(tel(86), 'quiero una billetera', { opciones: { panel: panelSinCobro() }, nota: 'sin QR de cobro real' }),
      msg(tel(86), 'quiero pagar: recojo en tienda', { nota: 'pedido sin cobro: recojo con horario y mapa' }),
      msg(tel(87), 'quiero tres llaveros', { nota: 'envío bajo el umbral sin cobro: a cotizar' }),
      msg(tel(87), 'quiero pagar, tres llaveros', { nota: 'pedido sin cobro con envío a cotizar' }),
      msg(tel(88), 'quiero una bufanda', { nota: 'envío sobre el umbral' }),
      msg(tel(88), 'quiero pagar, una bufanda', { nota: 'pedido sin cobro con envío gratis' }),
      msg(tel(95), 'quiero tres llaveros', { opciones: { base: { envioGratisDesdeBs: 0 } }, nota: 'sin umbral declarado' }),
      msg(tel(95), 'quiero pagar, tres llaveros', { nota: 'pedido sin cobro con envío y sin umbral declarado: el aviso dice «el umbral»' }),
      msg(tel(89), 'quiero una billetera', { opciones: { panel: panelOk(), base: { envioGratisDesdeBs: 500 } } }),
      msg(tel(89), 'quiero pagar: recojo en tienda', { nota: 'el QR sale' }),
      msg(tel(89), 'quiero pagar ya', { opciones: { panel: panelConQr(450) }, nota: 'el QR ya está abierto: el recordatorio' }),
      {
        carrito: {
          tipo: 'carrito', tenantId: 'walisuma', telefono: ANA, accion: 'responder', pedidoId: 'cat_t1', conversacionId: `wa_${ANA}`, ventanaAbierta: true,
          items: [{ id: 'billetera-cuero', nombre: 'Billetera de cuero', cantidad: 1, subtotal: 450 }], total: 450, moneda: 'Bs', entrega: 'retiro', costoEnvio: 0, direccion: '', nota: '', descartados: [],
        },
        opciones: { panel: panelOk(), base: { modosDeEntrega: 'Envío en La Paz, Envío en Santa Cruz' } },
        nota: 'el carrito del catálogo sin modo de recojo declarado: la entrega queda «a coordinar»',
      },
      {
        carrito: {
          tipo: 'carrito', tenantId: 'walisuma', telefono: BETO, accion: 'responder', pedidoId: 'cat_t2', conversacionId: `wa_${BETO}`, ventanaAbierta: true,
          items: [{ id: 'billetera-cuero', nombre: 'Billetera de cuero', cantidad: 1, subtotal: 450 }], total: 450, moneda: 'Bs', entrega: 'envio', costoEnvio: 0, direccion: 'Calle 5 s/n, zona sur', nota: '', descartados: [],
        },
        nota: 'el carrito de un envío sin ciudad conocida: se pide «la ciudad del envío»',
      },
      med(tel(96), IMG(5), { opciones: { panel: panelOk({ cobro: { activo: true, qr: { url: 'https://us-east1-demo-novuchat-pruebas.cloudfunctions.net/imagenDeCobro?f=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }, pendiente: true, pedido: 'WL9', regla: 2 } }), medio: { clasificacion: COMPROBANTE_W }, cotejo: cotejoValidoConCodigo(450) }, nota: 'comprobante válido sin total conocido: «Pedido confirmado» sin el monto' }),
      med(tel(97), IMG(6), { opciones: { cotejo: { statusCode: 200, body: { estado: 'reintentar', motivo: 'monto_distinto' } } }, nota: 'monto distinto sin los montos del servidor ni total: «no coincide con su pedido»' }),
      msg(tel(98), 'quiero una billetera', { opciones: { panel: panelOk(), base: { modosDeEntrega: 'Envío en La Paz, Envío en Santa Cruz, Envío nacional, Recojo en tienda' } } }),
      msg(tel(98), 'quiero pagar: recojo en tienda', { nota: 'el QR sale' }),
      med(tel(98), IMG(7), { opciones: { panel: panelConQr(450), cotejo: { statusCode: 200, body: { estado: 'reintentar', motivo: 'monto_distinto', importe: 450 } } }, nota: 'monto distinto sin el leído, con el total del pedido: «no coincide con su pedido de Bs 450»' }),
    ],
  },
  {
    nombre: 'qr-y-pedido',
    descripcion: 'el resumen y el QR: envío gratis, recojo en La Paz y en Santa Cruz con horario y mapa, envío a cotizar, el pedido que cambia con un QR abierto y la lista de piezas que no cabe en el mensaje',
    opciones: {
      base: { ...MAPAS_3B, horarioTiendas: 'Lunes a sábado, 10:00 a 19:00' },
      modeloDice: porTexto([
        [/quiero todo/i, modelo('Con gusto, lo anoto.', { lineas: CAT_LARGO_3B.map((x) => ({ id: x.id, cantidad: 1 })), entrega: ENVIO })],
        [/mejor cuatro llaveros/i, modelo('Con gusto.', { lineas: [{ id: 'llavero-llama', cantidad: 4 }], entrega: ENVIO })],
        [/llaveros/i, modelo('Con gusto, lo anoto.', { lineas: [{ id: 'llavero-llama', cantidad: 3 }], entrega: ENVIO })],
        [/una bufanda/i, modelo('Con gusto, lo anoto.', { lineas: [{ id: 'bufanda-vicuna', cantidad: 1 }], entrega: ENVIO })],
        [/santa cruz/i, modelo('Con gusto, lo anoto.', { lineas: BIL, entrega: { ...ENTREGA, ciudad: 'Santa Cruz' } })],
        [/recojo|pagar/i, modelo('Con gusto, lo anoto.', { lineas: BIL, entrega: ENTREGA })],
      ]),
    },
    pasos: [
      msg(tel(90), 'quiero una bufanda', { nota: 'envío sobre el umbral sin ubicación: se pide el pin' }),
      med(tel(90), UBICACION, { nota: 'el pin llega: el QR con el envío sin costo' }),
      msg(tel(91), 'quiero una billetera, recojo en La Paz', { nota: 'recojo en La Paz: dirección, horario y mapa' }),
      msg(tel(92), 'quiero una billetera, recojo en santa cruz', { nota: 'recojo en Santa Cruz' }),
      msg(tel(93), 'quiero tres llaveros', { nota: 'envío bajo el umbral sin ubicación' }),
      med(tel(93), UBICACION, { nota: 'el pin llega: el QR solo por las piezas y el aviso a cotizar' }),
      msg(tel(93), 'mejor cuatro llaveros', { opciones: { panel: panelConQr(106.5) }, nota: 'el pedido cambia con el QR abierto: se anula y sale otro' }),
      msg(tel(94), 'quiero todo', { opciones: { panel: panelOk({ catalogo: CAT_LARGO_3B.map((c) => ({ ...c })) }) }, nota: 'muchas piezas bajo el umbral: el pin' }),
      med(tel(94), UBICACION, { nota: 'el resumen no cabe: «… y N más»' }),
      msg(tel(99), 'quiero una billetera, recojo en La Paz', { opciones: { panel: panelOk(), envio: { 'Enviar a WhatsApp': 'error' } }, nota: 'Meta rechaza el envío del QR: sale el texto de respaldo' }),
      msg(tel(99), 'gracias', { opciones: { envio: { 'Enviar a WhatsApp': 'acepta' } }, nota: 'control: el envío vuelve' }),
    ],
  },
  {
    nombre: 'carrito-listo-largo',
    descripcion: 'el pedido del catálogo web «listo para confirmar» con piezas que no entraron: la nota, la dirección, el recorte a 1.024 caracteres, el QR anterior anulado y las piezas que el servidor descartó',
    opciones: {
      panel: panelOk({ catalogo: CAT_LARGO_3B.map((c) => ({ ...c })) }),
      modeloDice: porTexto([
        [/mi nombre/i, modelo('Gracias.', { lineas: [], entrega: { nombre: 'Silvana Pérez', telefono: '70661250' } })],
        [/recojo|pagar/i, modelo('Con gusto.', { lineas: [{ id: 'pieza-01', cantidad: 1 }], entrega: ENTREGA })],
        [/pieza/i, modelo('Con gusto.', { lineas: [{ id: 'pieza-01', cantidad: 1 }] })],
      ]),
    },
    pasos: ((): Paso[] => {
      const items = (n: number): J[] => CAT_LARGO_3B.slice(0, n).map((x, i) => ({ id: x.id, nombre: x.nombre, cantidad: (i % 3) + 1, subtotal: x.precio * ((i % 3) + 1) }));
      const cuerpo = (op: J = {}, tel_: string = ANA): J => ({
        tipo: 'carrito', tenantId: 'walisuma', telefono: tel_, accion: 'responder', pedidoId: 'cat_l1', conversacionId: `wa_${tel_}`, ventanaAbierta: true,
        items: [...items(14), { id: 'pieza-fantasma', nombre: 'Pieza fantasma', cantidad: 2, subtotal: 100 }], total: 1000, moneda: 'Bs',
        entrega: 'envio', costoEnvio: 0, direccion: 'Av. Arce 2345, Sopocachi', referencia: 'edificio azul, tercer piso', ubicacion: { lat: -16.5106, lng: -68.1267 },
        nota: 'Por favor, envuélvanlo para regalo y no dejen la caja en portería; toco el timbre del departamento tres, piso dos. Gracias de antemano por la atención.', descartados: [], ...op,
      });
      return [
        msg(ANA, 'mi nombre es Silvana Pérez', { nota: 'el nombre y el teléfono ya están en la ficha' }),
        { carrito: cuerpo(), nota: 'el carrito con una pieza que no se vende: «listo para confirmar», con la nota y el recorte' },
        { carrito: cuerpo({ pedidoId: 'cat_l2', items: items(3), descartados: ['pieza-20', 'pieza-21'] }), nota: 'el servidor descartó piezas: listo para confirmar sin QR' },
        { carrito: cuerpo({ pedidoId: 'cat_l3', nota: 'Pago acreditado por transferencia', items: [...items(2), { id: 'pieza-fantasma', nombre: 'Pieza fantasma', cantidad: 1, subtotal: 50 }] }), nota: 'la nota del cliente cae en la red de palabras prohibidas: sale sin la nota' },
        msg(BETO, 'quiero pagar: recojo en tienda', { opciones: { panel: panelOk({ catalogo: CAT_LARGO_3B.map((c) => ({ ...c })) }) }, nota: 'el QR sale solo' }),
        { carrito: cuerpo({ pedidoId: 'cat_l4', entrega: 'retiro', direccion: '', referencia: '', ubicacion: undefined, items: [...items(2), { id: 'pieza-fantasma', nombre: 'Pieza fantasma', cantidad: 1, subtotal: 50 }] }, BETO), opciones: { panel: panelConQr(Number(CAT_LARGO_3B[0]?.precio ?? 0), { catalogo: CAT_LARGO_3B.map((c) => ({ ...c })) }) }, nota: 'con un QR abierto el pedido cambia: el QR anterior queda anulado' },
      ];
    })(),
  },
];

/**
 * LO QUE NO SE PUDO PROVOCAR con el arnés actual (no se inventa): cada uno con su porqué. Una prueba exige que todo plan de `derivacion.ts` esté cubierto por algún turno del ANTES o figure aquí.
 */
export const GUIONES_PENDIENTES: { que: string; porque: string }[] = [
  { que: 'plan:nada', porque: 'ninguna entrada del arnés lo produce: el mensaje repetido, la entrega repetida, el carrito sin ventana y el tipo no leído terminan antes de «Armar mensajes» o con el plan «sigue»; el plan «nada» exigiría una decisión del turno sin respuesta que hoy no existe.' },
];

