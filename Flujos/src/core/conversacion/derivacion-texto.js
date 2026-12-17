// CORE · CONVERSACIÓN · TEXTO DE LA DERIVACIÓN A RECEPCIÓN (prefijo `cv`, 02/12/2026; pieza 10 de la migración de los flujos de venta a las piezas comunes). Función PURA para incluir byte a byte en un nodo Code de n8n (JS): sin importaciones ni globales de Node, sin retorno de nivel superior.
// Política de NovuChat «el asistente solo ofrece lo que el flujo cumple»: ante un error o una consulta que no sabe responder, lo único que ofrece es PASAR CON RECEPCIÓN (el aviso al comercio MÁS el botón para escribirle directo). Este texto lo arma el CÓDIGO, nunca el modelo, y depende de si el aviso SALIÓ de verdad:
//   salio === true         hay un `wamid` real: «Pasamos su consulta a nuestra encargada…» (intro del motivo + qué se pasó)
//   salio === 'repetido'   ya se avisó hace poco por el mismo motivo (la guarda de tiempo la decide quien llama): solo la intro y el aviso de que ya se pasó
//   cualquier otro valor   el aviso NO salió: «No pudimos avisar…», con el botón
// Todo lo que el cliente lee es un DATO del tenant (las intros por motivo y las frases con marcadores): la pieza solo decide cuál va según el estado del aviso, y el flujo le pasa, como funciones, la manera de leer cada dato (así un dato que falta lanza un error en voz alta: nunca sale «undefined» ni un texto vacío hacia el cliente). Sin textos ni nombres de un cliente.
//   cvTextoDerivacion(motivo, salio, descripcion, o)
//     o.intros                 objeto { motivo: texto } con las intros del tenant (solo se mira qué motivos tienen una)
//     o.introPorMotivo(m)      la intro de `m` (lanza si falta o está vacía)
//     o.introPorOmision()      la intro de un motivo desconocido (por ejemplo la de «quiere hablar»)
//     o.motivoConDescripcion   el motivo cuya intro lleva la descripción de lo que se vio (ya saneada por quien llama), o null; `descripcion` vacía o que no es texto: se usa la intro normal
//     o.introConDescripcion(d) la intro de ese motivo con la descripción `d`
//     o.motivosDelPedido       los motivos que se refieren a «su pedido»; o.motivosDeFactura, los que se refieren a «los datos de factura»; el resto, a «su consulta»
//     o.que                    { pedido(), factura(), consulta() }: lo que se pasó, como texto del tenant
//     o.frases                 { salio(intro, que), repetido(intro), noSalio(intro) }: la frase completa de cada estado del aviso
function cvTextoDerivacion(motivo, salio, descripcion, o) {
  if (o === null || typeof o !== 'object' || o.intros === null || typeof o.intros !== 'object' || typeof o.introPorMotivo !== 'function' || typeof o.introPorOmision !== 'function' || o.que === null || typeof o.que !== 'object' || o.frases === null || typeof o.frases !== 'object') throw new Error('cvTextoDerivacion: faltan las intros, la manera de leerlas, lo que se pasó o las frases de cada estado');
  const pedido = Array.isArray(o.motivosDelPedido) ? o.motivosDelPedido : [];
  const factura = Array.isArray(o.motivosDeFactura) ? o.motivosDeFactura : [];
  let intro = Object.prototype.hasOwnProperty.call(o.intros, motivo) ? o.introPorMotivo(motivo) : o.introPorOmision();
  // La descripción de la imagen es un dato del cliente ya saneado por quien llama: va como «parece ser…», nunca como un hecho ni una orden.
  if (typeof o.motivoConDescripcion === 'string' && motivo === o.motivoConDescripcion && typeof descripcion === 'string' && descripcion !== '') intro = o.introConDescripcion(descripcion);
  const que = pedido.indexOf(motivo) >= 0 ? o.que.pedido() : (factura.indexOf(motivo) >= 0 ? o.que.factura() : o.que.consulta());
  if (salio === true) return o.frases.salio(intro, que);
  if (salio === 'repetido') return o.frases.repetido(intro);
  return o.frases.noSalio(intro);
}
