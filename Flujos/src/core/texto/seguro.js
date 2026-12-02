// CORE · TEXTO · TEXTO SEGURO DE UN FLUJO SIN AGENTE (prefijo `ct`, 02/12/2026; pieza 4 de la migración de los flujos de venta a las piezas comunes). Funciones PURAS para incluir byte a byte en un nodo Code de n8n (JS): sin importaciones ni globales de Node, sin retorno de nivel superior.
// Qué resuelve: un texto que el flujo escribe por su cuenta pasa por aquí antes de salir. Si negara ser una IA (prohibición 4 de CLAUDE.md) o afirmara un pago (prohibición 3: el comprobante no es una acreditación bancaria), sale el mínimo.
// La pieza NO conoce las redes: quien la llama las pasa (la de negación de IA, la de pagos del cobro común y el normalizador que usa), así que no depende de ningún módulo y no lleva textos ni nombres de un cliente.
//   ctSeguro(texto, o)   `o` = { minimo: () => texto de salida, niegaIa: (texto) => boolean, prohibidas: RegExp (sobre el texto canónico), canon: (texto) => texto canónico,
//                                 permitida: null | () => RegExp | null (una frase fija EXACTA que el CÓDIGO arma al comienzo del texto), quitarPermitida: RegExp (lo que se quita del comienzo cuando hay permiso) }
// Todo lo que viene de `o` se evalúa de forma perezosa y solo cuando hace falta (un dato que falta falla en voz alta SOLO si el texto lo necesita). Con permiso, la red de pagos se prueba sobre el texto ENTERO, neutralizando solo el comienzo.
// La excepción (por ejemplo «Pedido confirmado») es una LISTA CERRADA que decide quien llama: `permitida` solo vale si es una expresión y el texto la cumple; cualquier otra cosa no tiene permiso y decide la red completa.
// Una expresión regular de CUALQUIER contexto (`instanceof` falla entre contextos de ejecución distintos).
function ctEsExpresion(x) {
  return Object.prototype.toString.call(x) === '[object RegExp]';
}
function ctSeguro(texto, o) {
  if (o === null || typeof o !== 'object' || typeof o.minimo !== 'function' || typeof o.niegaIa !== 'function' || typeof o.canon !== 'function' || !ctEsExpresion(o.prohibidas)) throw new Error('ctSeguro: faltan el mínimo, la red de negación de IA, el texto canónico o la red de pagos');
  const t = String(texto === undefined || texto === null ? '' : texto);
  if (o.niegaIa(t)) return o.minimo();
  const permitida = typeof o.permitida === 'function' ? o.permitida() : null;
  const resto = ctEsExpresion(permitida) && ctEsExpresion(o.quitarPermitida) && permitida.test(t) ? o.canon(t).replace(o.quitarPermitida, ' | ') : o.canon(t);
  if (o.prohibidas.test(resto)) return o.minimo();
  return t;
}
// El gancho de riesgo (violencia o miedo) de los nodos comunes, para un comercio que NO lo atiende: nunca marca nada. Un comercio que sí lo atiende pasa su propia función.
function ctSinRiesgo() {
  return false;
}
