// =============================================================================
// MÓDULO VENTA DIGITAL · ENVÍO POR DESTINO (prefijo `ev`) · ajuste n.º 5 (parte del resolvedor) de la migración del flujo de venta digital con código propio (18/12/2026)
// =============================================================================
// Qué es: dos reglas puras que reemplazan el «solo realizamos envíos dentro del país» fijo y el clasificador rígido del catálogo (chats reales del 15 y 16/12/2026):
//   1. `evDestino` + `evTextoDeEnvio`: el texto de ENVÍO que corresponde al destino que el cliente nombra (un país, un departamento, una provincia, una ciudad o un paso fronterizo de la lista del comercio), en el trato del comercio.
//      Sin destino claro, o con destinos de dos listas a la vez, devuelve '' y sale el texto general del comercio (`textos`): nunca se dice que el envío es «solo» a un país.
//   2. `evQuitarExclusiones` / `evSoloExclusion`: la LISTA DE EXCLUSIÓN del buscador de productos: palabras que NUNCA deben disparar la búsqueda de una pieza (un destino, «link», «tarjeta»…). Se quitan del texto antes de buscar.
// Zona: MÓDULO (venta-digital). Funciones PURAS: sin `require`, red, reloj ni globales de Node, sin importaciones y sin retorno de nivel superior; incluibles byte a byte en un nodo Code de n8n (JavaScript).
// Se pega DESPUÉS de `entrega-deducida.js` (usa `edLugarEnTexto`, que se lee como global al CORRER). Sin ningún lugar, texto ni nombre de un cliente: las listas y los textos son DATO del comercio
// (`catalogoExterno.lugaresDeEnvio` { <mercado>: [lugares] }, `catalogoExterno.noEsProducto` [palabras] y las frases `d.envio<Mercado><Tu|Usted>`). Mensajes por conversación: 0 agregados, 0 quitados.
//
// `n` es siempre el texto del cliente YA normalizado (sin tildes, en minúsculas, palabras separadas por un espacio).
// =============================================================================
// El mercado del destino: la clave de `lugares` ('AR', 'BO'…) cuya lista nombra el texto; '' si ninguna o si nombra de más de una.
function evDestino(n, lugares) {
  if (lugares === null || typeof lugares !== 'object' || Array.isArray(lugares)) throw new Error('evDestino: faltan los lugares de envío (un objeto { mercado: [lugares] })');
  const hallados = Object.keys(lugares).filter((m) => Array.isArray(lugares[m]) && edLugarEnTexto(n, lugares[m]).lugar !== '');
  return hallados.length === 1 ? hallados[0] : '';
}
// El texto de envío del destino, en el trato del comercio. `claves` mapea el mercado a la parte de la clave de la frase (por ejemplo { AR: 'Argentina' }) y `frase(clave)` es la función del comercio.
// Sin destino, o con un destino sin frase declarada, '' (que quien llama complete con el texto general).
function evTextoDeEnvio(destino, claves, usted, frase) {
  if (typeof frase !== 'function') throw new Error('evTextoDeEnvio: falta la función `frase`');
  const parte = claves !== null && typeof claves === 'object' && typeof claves[destino] === 'string' ? claves[destino] : '';
  return destino === '' || parte === '' ? '' : frase('d.envio' + parte + (usted ? 'Usted' : 'Tu'));
}
// El texto sin las palabras de exclusión (palabras completas; las más largas primero: «antes pedido» antes que «pedido»). Devuelve el texto normalizado y sin espacios de más.
function evQuitarExclusiones(n, exclusiones) {
  let t = ' ' + String(n === undefined || n === null ? '' : n).split(' ').filter((w) => w !== '').join(' ') + ' ';
  const lista = (Array.isArray(exclusiones) ? exclusiones : []).filter((x) => typeof x === 'string' && x.trim() !== '').sort((a, b) => b.length - a.length);
  for (const x of lista) {
    const w = ' ' + x.trim() + ' ';
    while (t.indexOf(w) >= 0) t = t.split(w).join(' ');
  }
  return t.trim();
}
// ¿Todo lo que el cliente nombra es de la lista de exclusión (o no queda nada)? Entonces no hay nada que buscar en el catálogo.
function evSoloExclusion(n, exclusiones) {
  const t = String(n === undefined || n === null ? '' : n).trim();
  return t !== '' && evQuitarExclusiones(t, exclusiones) === '';
}
