// =============================================================================
// COMPLEMENTO DE LA INTENCIÓN DE CATÁLOGO (prefijo `ic`): ¿pide el catálogo?, con opciones por dato
// =============================================================================
// Se pega DETRÁS de `intencion-de-catalogo.js` (la pieza base, que este archivo LLAMA: `icPideListado`; no la copia ni la reimplementa). Nada de lo que incluyen otros flujos cambia: las opciones viven aquí
// y no en la pieza (regla de la etapa: `docs/arquitectura/modulos/venta-digital.md`, sección «### 3»).
//
// `n` es el texto del cliente. `opciones` ({ estrecha }, `false` por omisión; la lee quien llama de un dato del tenant, nunca de un valor escrito aquí):
//   estrecha  la regla ESTRECHA del catálogo y las fotos: un verbo de pedir + «catálogo» o «fotos», o el mensaje corto que es solo eso, nunca con una negación, un comprobante, un pago, un QR ni cifras.
//             Espera el texto YA NORMALIZADO por quien llama (minúsculas, sin tildes, sin signos).
// Con `estrecha` apagada es IGUAL a `icPideListado(n)` (lo prueba `intencion-de-catalogo-opciones.test.ts` con todos los casos de la suite de la pieza).
//
// SE FUSIONA CON LA PIEZA BASE cuando los demás flujos que pegan la pieza base se regeneren (lista en `docs/arquitectura/modulos/venta-digital.md`, «### 3»). Dueño: «Novuchat rearquitectura». Fecha límite: 2027-01-31.
function icPideCatalogoConOpciones(n, opciones) {
  var op = opciones && typeof opciones === 'object' ? opciones : {};
  if (op.estrecha !== true) return icPideListado(n);
  var t = String(n || '');
  if (/\d/.test(t) || /\b(no|ya vi|ya vio|ya tengo|ya conozco|comprobante|pago|pagar|pague|qr|transferencia|deposito|captura|capture|recibo|factura|nit)\b/.test(t)) return false;
  var objeto = /\b(catalogos?|fotos?|fotografias?)\b/;
  if (!objeto.test(t)) return false;
  if (t.split(' ').length <= 4) return true;
  return /\b(quiero|quisiera|quiere|necesito|dame|damelo|manda|mandame|mandas|envia|enviame|envias|muestra|muestrame|muestras|pasa|pasame|tienen|tiene|hay|ver|veo|puedo ver|podria ver|podrias|a ver)\b[^.?!]{0,40}\b(catalogos?|fotos?|fotografias?)\b/.test(t);
}
