// =============================================================================
// COMPROBANTE EN REVISIÓN (módulo `venta-digital`, prefijo `cr`; E5, 18/12/2026, ajuste n.º 11 de Silvana)
// =============================================================================
// Un comprobante de pago NO es una acreditación bancaria: una imagen se edita (prohibición dura 3 de NovuChat). Quien confirma que entró la plata es el banco y el comercio. Esta pieza reúne lo común de ese tramo:
//   1. `crEnRevision(ficha, ahoraMs)`: el comprobante ya llegó y sigue con recepción. Se deduce de lo que la ficha ya guarda (`comprobanteMs`, `avisoNoCuadraMs`, el carrito y el QR), sin una clave nueva. Se LIMPIA solo: pasadas 24 horas, o en cuanto empieza
//      un pedido nuevo (carrito, QR o alias abiertos, o un pedido del catálogo web sin confirmar); el pedido anterior ya no está «en revisión» para quien arma otro.
//   2. `crDiferencias(cuerpo, r, moneda)`: TODAS las diferencias del comprobante (el destinatario primero, luego el monto y la fecha), sumando las del servidor (`motivos[]`) y las frases de `r.diferencias`, sin repetidos; nunca solo la primera. Solo frases fijas: nada leído de la imagen.
//   2b. `crVuelveAEscribir(n)`: ¿el cliente que ya envió su comprobante solo saluda o pregunta por su compra o su pago? (`n` ya normalizado: sin tildes y en minúsculas). Solo entonces corresponde el texto «en revisión»; una consulta de producto o de otra cosa sigue su camino.
//   3. `crAcredita(texto)` y `crSinAcreditar(texto)`: la red contra «acreditado», «verificado», «pagado» y «recibimos tu pago». Se aplica a todo texto del tramo; si el texto acredita, lanza un error en voz alta: nunca llega al cliente.
// Va DESPUÉS de `cobro.js` y `diferencias.js` (usa `cbCanon`, `cbDiferencia` y `cdFrasesDeMotivos`). JavaScript plano: sin `require`, `URL`, `Buffer` ni `crypto`, sin red y sin reloj. Sin ningún texto ni nombre de un cliente.
const CR_VENTANA_MS = 24 * 60 * 60 * 1000;
// Sobre el texto canónico (`cbCanon`: sin tildes, en minúsculas). Deliberadamente ancho: sobra bloquear una frase honesta, no dejar pasar una que dé el pago por entrado.
const CR_ACREDITA = /acredit|verificad|verificamos|pagad[oa]|pago (?:recibido|confirmado|realizado|exitoso|aprobado|entro)|(?:recibimos|recibi|recibio|confirmamos|confirmo|ya entro|ya llego) (?:tu|su|el|ese) (?:pago|dinero|plata|deposito|transferencia)|dinero (?:recibido|acreditado)/;
function crAcredita(texto) {
  if (typeof texto !== 'string') return false;
  return CR_ACREDITA.test(cbCanon(texto));   // `cbCanon` (cobro.js): NFKC, sin invisibles ni marcas, minúsculas y confusables plegados: «acrеditado» con una letra cirílica no pasa
}
// El texto, tal cual, si no acredita; si acredita, error en voz alta (nunca un texto de acreditación hacia el cliente ni hacia el comercio).
function crSinAcreditar(texto) {
  if (typeof texto !== 'string') throw new Error('crSinAcreditar: se esperaba un texto');
  if (crAcredita(texto)) throw new Error('Un texto del tramo del comprobante dice que el pago se acreditó o se verificó: un comprobante solo queda en revisión (prohibición dura 3)');
  return texto;
}
// ¿El comprobante ya llegó y sigue con recepción? `ventanaMs` es opcional (24 h por omisión). Solo lee la ficha; no escribe nada.
function crEnRevision(f, ahoraMs, ventanaMs) {
  if (!f || typeof f !== 'object' || !Number.isFinite(ahoraMs)) return false;
  const v = Number.isFinite(ventanaMs) && ventanaMs > 0 ? ventanaMs : CR_VENTANA_MS;
  const reciente = (ms) => Number.isFinite(ms) && ms > 0 && ahoraMs - ms >= 0 && ahoraMs - ms <= v;
  // «No coincide» pasa a recepción SIN limpiar el pedido (no se pide otro comprobante): sigue en revisión mientras la marca esté vigente.
  if (reciente(f.avisoNoCuadraMs)) return true;
  if (!reciente(f.comprobanteMs)) return false;
  // Un pedido nuevo (carrito, QR, alias abierto o pedido del catálogo sin confirmar) limpia el estado.
  if (Array.isArray(f.carrito) && f.carrito.length > 0) return false;
  if (Array.isArray(f.qrCarrito) && f.qrCarrito.length > 0) return false;
  if (typeof f.pedidoCatalogo === 'string' && f.pedidoCatalogo !== '') return false;
  if (f.aliasEstado === 'pedido' || f.aliasEstado === 'abierto') return false;
  return true;
}
// El orden en que se le dicen al cliente: el destinatario, luego el monto, luego la fecha.
function crGrupoDeFrase(f) {
  if (/cuenta|destinatario|destino/.test(f)) return 0;
  if (/importe|monto|dice \d/.test(f)) return 1;
  if (/fecha/.test(f)) return 2;
  return 3;
}
// TODAS las diferencias, como frases fijas: las del servidor (`motivos[]` del cuerpo del cotejo) y las de `r.diferencias`, sin repetidos y en el orden de lectura. Varias: una lista; una: un texto; ninguna: ''.
function crDiferencias(cuerpo, r, moneda) {
  const frases = [];
  const sumar = (f) => { if (typeof f === 'string' && f !== '' && frases.indexOf(f) < 0) frases.push(f); };
  const motivos = cdFrasesDeMotivos(cuerpo);
  for (let i = 0; i < motivos.length; i++) sumar(motivos[i] === 'El monto del comprobante no coincide' ? 'el monto del comprobante no coincide con tu pedido' : cbDiferencia([motivos[i]], moneda));
  const crudas = r && Array.isArray(r.diferencias) ? r.diferencias : (r && r.diferencias ? [r.diferencias] : []);
  for (let i = 0; i < crudas.length; i++) sumar(cbDiferencia([crudas[i]], moneda));
  const ordenadas = frases.map((f, i) => ({ f: f, i: i })).sort((a, b) => crGrupoDeFrase(a.f) - crGrupoDeFrase(b.f) || a.i - b.i).map((x) => x.f);
  return ordenadas.length > 1 ? ordenadas : (ordenadas.length === 1 ? ordenadas[0] : '');
}
// «Buenas», «hola», «ya realicé la compra», «ya pagué», «ya envié el comprobante», «¿cómo va mi pedido?»: un saludo suelto o una pregunta por la compra o el pago. Sobre el texto normalizado; deliberadamente corto (una consulta de producto no entra).
const CR_SALUDO = /^(?:(?:hola|buenas|buenos dias|buen dia|buenas tardes|buenas noches|hey|alo)\b ?)+$/;   // sin «gracias», «ok» ni «listo»: una cortesía de cierre no pide a una persona
const CR_COMPRA = /\b(?:ya (?:realice|hice|hicieron|pague|pagamos|envie|mande|transferi|deposite|yapee)|compra|comprobante|pago|pedido|transferencia|deposito|yape|novedades|como va|en que quedo)\b/;
function crVuelveAEscribir(n) {
  const t = typeof n === 'string' ? n.replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim() : '';
  if (t === '' || t.length > 160) return false;
  return CR_SALUDO.test(t) || CR_COMPRA.test(t);
}
