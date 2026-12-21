// =============================================================================
// MÓDULO VENTA-DIGITAL · DECISIÓN DEL TURNO (prefijo `dt`, constantes `DT_`): detectores que el nodo «Decidir turno» de una venta con catálogo externo consulta ANTES del modelo (18/12/2026).
// =============================================================================
// ZONA: módulo `venta-digital`. Complemento NUEVO: no se edita ninguna pieza que otro flujo incluya. Sin texto ni nombre de cliente: los léxicos son del castellano; las frases del comercio (disparadores del grupo,
// lista de exclusión del catálogo) llegan por parámetro, ya leídas de sus datos.
// DESPUÉS DE: nada. Cada función recibe el texto YA normalizado (`n`: minúsculas, sin tildes, solo letras y cifras separadas por un espacio, como `vcNorm`) o la lista ya armada; NINGUNA pieza común llama a una función del flujo.
// MENSAJES POR CONVERSACIÓN: 0 agregados ni quitados (solo deciden qué camino toma el turno).
// JS puro: sin `require`, red, reloj ni globales de Node. Un parámetro mal formado es un error en voz alta (`throw`), nunca un «false» en silencio.
//
// API (todas puras):
//   dtLista(texto)                         una lista de frases del comercio escritas como «a | b | c» → [«a», «b», «c»] (sin vacíos). Lanza si no es un texto con al menos una frase.
//   dtContieneFrase(n, frases, norm)       alguna frase de la lista aparece en `n` con TODAS sus palabras como palabras enteras, en cualquier orden (una palabra también vale en plural: «grupo» → «grupos»);
//                                          la palabra «whatsapp» de una frase reconoce sus variantes escritas (whatsapp, wsp, wpp, wasap, guasap…).
//   dtPideGrupo(n, disparadores, norm)     el cliente pide el grupo de WhatsApp del comercio (los disparadores son DATO del comercio).
//   dtPreguntaPrecio(n)                    el mensaje pregunta por un precio o un costo («precio», «¿cuánto sale?», «más económico»).
//   dtPagoEspecial(n)                      '' | 'contra_entrega' | 'credito' | 'tarjeta' | 'mayorista': una forma de pago o de compra que el chat no cierra y coordina recepción.
//   dtMencionaPago(n)                      el texto nombra un pago hecho o un medio de pago (yape, QR escaneado, transferencia —también mal escrita—, depósito, comprobante): con el QR abierto, una anulación así la ve una PERSONA.
//   dtConsultaLibre(n)                     el mensaje trae una pregunta técnica o comparativa, de moneda, de «precio final» o de envío (no es un pedido de menú).
//   dtMenuPuro(intencion, n, exclusiones, norm)
//                                          la intención de catálogo (la de `icxCrear(...).intencion`) es un pedido de menú (enlace, categorías, listas de categorías, «¿tienen X?», «los demás») que el código puede contestar solo;
//                                          `false` = el turno sigue con el modelo. Una frase de `exclusiones` (dato del comercio) en el mensaje nunca dispara la búsqueda de un producto por código.

function dtLista(texto) {
  if (typeof texto !== 'string') throw new Error('dtLista: la lista de frases debe ser un texto «a | b | c»');
  const xs = texto.split('|').map((x) => x.trim()).filter((x) => x !== '');
  if (xs.length === 0) throw new Error('dtLista: la lista de frases está vacía');
  return xs;
}

const DT_WHATSAPP = /^(?:whats\w*|wh?ats?ap\w*|wsp|wpp|was+ap\w*|guas+ap\w*)$/;

function dtPalabraCoincide(palabra, token) {
  if (palabra === 'whatsapp') return DT_WHATSAPP.test(token);
  return token === palabra || token === palabra + 's' || token === palabra + 'es';
}

function dtContieneFrase(n, frases, norm) {
  if (!Array.isArray(frases)) throw new Error('dtContieneFrase: faltan las frases (lista)');
  if (typeof norm !== 'function') throw new Error('dtContieneFrase: falta el normalizador');
  const tokens = String(n === undefined || n === null ? '' : n).split(' ').filter((x) => x !== '');
  if (tokens.length === 0) return false;
  return frases.some((f) => {
    const palabras = String(norm(f)).split(' ').filter((x) => x !== '');
    return palabras.length > 0 && palabras.every((p) => tokens.some((tk) => dtPalabraCoincide(p, tk)));
  });
}

function dtPideGrupo(n, disparadores, norm) {
  return dtContieneFrase(n, disparadores, norm);
}

function dtPreguntaPrecio(n) {
  return /\b(?:precio|precios|cuanto|cuantos|cuesta|cuestan|costo|costos|valen|valor|economic[oa]s?|barat[oa]s?|cotiza\w*|cotizacion)\b/.test(String(n || ''));
}

// Lo que el chat no cierra: pagar al recibir, a crédito o en cuotas, con tarjeta, y la compra por mayor. «¿Aceptan transferencia?» o «¿pago con QR?» NO caen (los contesta el camino del pago).
// «tarjeta» sola no basta: «¿lee tarjeta SD?» o «la tarjeta de garantía» no son un medio de pago.
function dtPagoEspecial(n) {
  const t = String(n || '');
  if (/\b(?:contra\s?entrega|contraentrega|pago en destino|pagar en destino)\b|\bpag(?:ar|o|a|amos|aria|ariamos)\s+(?:al|cuando|apenas)\s+(?:recibir|reciba|recibo|recibamos|llegue|me llegue|nos llegue|entreguen|me entreguen|lo reciba|lo tenga)\b/.test(t)) return 'contra_entrega';
  if (/\btarjetas? de (?:credito|debito)\b|\b(?:con|por|acepta\w*|reciben|recibe|usar|uso|paga\w*)\s+(?:una |la |mi |su )?tarjetas?\b(?! (?:sd|micro|de memoria|de garantia|de red))|\b(?:posnet|pos|visa|mastercard)\b/.test(t)) return 'tarjeta';
  if (/\b(?:a|en|con|dan|tienen|ofrecen|hay|venden a|vende a|sacar a)\s+(?:credito|cuotas)\b|\bcredito directo\b|\bfinancia\w*|\bplan de pagos\b|\bcuotas sin interes\b/.test(t)) return 'credito';
  if (/\b(?:x|por|al|a) mayor\b|\bmayorista\w*\b|\bmayoreo\b/.test(t)) return 'mayorista';
  return '';
}

// Con el QR abierto, «anula mi pedido» lo resuelve el asistente (botón de Andres, 18/12/2026), SALVO que haya dinero de por medio: la lista de formas de decir «ya pagué» nunca está completa
// (la razón de la decisión B3a del 15/12), así que basta con que el texto NOMBRE un pago o un medio de pago, con errores de tipeo frecuentes, para que lo vea una persona. Ante la duda, persona.
function dtMencionaPago(n) {
  return /\b(?:yape\w*|yapee|yapie|qr|escane\w*|pag(?:ue|e|ado|amos|aron|o)|pge|pgue|tra?n?s?fer\w*|tranfer\w*|deposit\w*|abon\w*|comprobante\w*|captura\w*|cancele|cancelamos|cancelado)\b/.test(String(n || ''));
}

// (Andres, 20/12/2026: «Ya todos son smart. Eso debió responder»: los rasgos de televisores y de aparatos, como «smart», «4k» o «wifi», también van al modelo.)
// Una pregunta que no es un pedido de menú: un rasgo técnico o una comparación, una moneda, el «precio final» o un envío. NO lo son, a propósito, «precio», «barato» ni una cifra sola: las listas con precio
// («¿qué televisores tienen y a qué precio?», «parlantes baratos», «tv 55»), las listas de categorías que SÍ hay (una o varias, como L5) las sigue contestando el CÓDIGO; «¿tienen X?» de algo que no figura, solo o con otras, va al modelo (casos 3 y 4 de Silvana, «Silvana prevalece», orden de Andres del 18/12/2026; reemplaza lo decidido el 27/11, 28/11, #1151 y B10 para este flujo).
function dtConsultaLibre(n) {
  const t = String(n || '');
  return /\b(?:inverter|convencional|on off|btu|watts?|frio|calor|instalacion|instalan|instalar|diferencia|diferencias|comparar|compara|consumo)\b/.test(t)
    || /\b(?:smart|4k|uhd|full hd|hd|qled|oled|mini led|android|google tv|webos|tizen|sistemas? operativos?|wi ?fi|hdmi|resolucion|hz|aplicaciones|apps|netflix|youtube)\b/.test(t)
    || /\b(?:peso|pesos|dolar|dolares|ars|moneda|final|envio|envios|envian|enviar|mandan|despacho|encomienda|flota|transporte|pasero)\b/.test(t);
}

const DT_GENERICO_DE_CATALOGO = /^(?:(?:las?|los?|sus?|tus?|que|cuales|todas?|todos?) )*(?:categorias?|productos?|rubros?|articulos?|cosas?|catalogo|lista|opciones|marcas?|modelos?)$/;
function dtMenuPuro(intencion, n, exclusiones, norm) {
  if (intencion === null || intencion === undefined) return false;
  if (typeof intencion !== 'object' || typeof intencion.vista !== 'string') throw new Error('dtMenuPuro: la intención de catálogo está mal formada');
  // La lista de exclusión frena la BÚSQUEDA de un producto (una categoría o «¿tienen X?»), no el enlace ni la lista de categorías («me pasas el link del catálogo» sigue por código).
  const buscaProducto = intencion.vista === 'categoria' || intencion.vista === 'sin_pieza';
  if (buscaProducto && dtContieneFrase(n, exclusiones, norm)) return false;
  // Casos 3 y 4 de Silvana, n.º 5 («Silvana prevalece», orden de Andres del 18/12/2026): una consulta que nombra algo que NO figura («¿tienen bicicletas?», «parlantes, bicicletas y tv», un rubro que no se vende) no es un pedido de menú: va al modelo, que contesta todo en un mensaje con las alternativas reales (la redacción del modelo la revisa el código).
  // Una palabra genérica del catálogo («¿qué categorías tienen?», «¿qué productos hay?») no es algo que no figura: sigue siendo un pedido de menú.
  if (buscaProducto && Array.isArray(intencion.faltan) && intencion.faltan.some((x) => !DT_GENERICO_DE_CATALOGO.test(norm(String(x).replace(/["«»“”]/g, ' ')).trim()))) return false;
  if (intencion.continuar === true) return true;
  return !dtConsultaLibre(n);
}
