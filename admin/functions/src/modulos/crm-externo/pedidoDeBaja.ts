/**
 * CRM EXTERNO: ¿el cliente PIDIÓ que no le escriban, o la conversación solo pasó a una persona? (28/12/2026)
 *
 * `conversaciones/{id}.noContactar` frena los mensajes automáticos y se enciende por las dos cosas; eso no cambia. El CRM,
 * en cambio, lee `no_contactar` como un pedido del cliente. Aquí se decide cuál de las dos fue. Cuando consta que NO hubo
 * pedido, la ingesta deja al lado `noContactarSinPedido: true`; sin esa marca se entiende que sí: LA DUDA CONSERVA.
 *
 * CÓMO SE SABE (ningún flujo manda el motivo):
 *  - entrante: el flujo marcó porque el TEXTO coincide con la expresión de baja, o sin que el texto la traiga. El
 *    servidor vuelve a probar la misma expresión sobre el texto que recibió. Si no es un mensaje de texto (el pie de una
 *    foto no se reporta), no se puede saber.
 *  - saliente: el turno pasó a una persona, o es la confirmación de una baja pedida por nota de voz. Cuenta como pedido si
 *    algún mensaje reciente del cliente PUDO serlo (la red amplia de abajo) o si llegó contenido que no se reporta.
 *  - después, con la marca ya puesta: un texto que la red amplia reconoce la quita.
 *
 * PURO Y SIN IMPORTS RELATIVOS, a propósito: el script de conteo lo carga quitando los tipos, como `contrato.ts`.
 */

export const CAMPO_SIN_PEDIDO = 'noContactarSinPedido';
/** Cuánto hacia atrás se busca lo que el cliente mandó en el turno que terminó en un saliente con la marca. */
export const VENTANA_DEL_TURNO_MS = 10 * 60_000;
/** Si estos mensajes caben todos en la ventana, pudo haber otros antes: no se puede saber. */
export const MENSAJES_DEL_TURNO = 20;

// COPIA LITERAL de `BJ_BAJA` y de su plegado (`Flujos/src/core/conversacion/baja.js`); `no-contactar.test.ts` exige la igualdad.
const BAJA = /(?<!\b(?:dij\w+|dice|dicen|digo) que )\bno (?:me |nos |le |les )?escrib(?:a|as|an|ais|is)\b(?:(?=(?: (?:mas|ya|nunca|jamas|otra vez|de nuevo|nada mas|mensajes|por favor|porfa|por aqui|por este medio|por whatsapp|gracias))*(?:\W*$|[.,;!?]))|(?= (?:mas|nunca|jamas)\b))|(?<!\b(?:dij\w+|dice|dicen|digo) que )\bno (?:me |nos |le |les )?(?:contact(?:e|es|en)|moleste[sn]?)\b|(?<!\b(?:dij\w+|dice|dicen|digo) que )\bno (?:me |nos |le |les )?llam(?:e|es|en)\b(?! la atencion)|(?<!\b(?:dij\w+|dice|dicen|digo) que )\bno (?:me |nos |le |les )?(?:mand|envi)(?:e|es|en)\b(?= (?:mas|mensajes|nada mas)\b|(?: nada)?\W*$|(?: nada)?,? por favor\W*$)|(?<!\b(?:dij\w+|dice|dicen|digo) que )\bno (?:me |nos |le |les )?vuelv(?:a|as|an) a (?:escribir|llamar|contactar|mandar)(?:me|nos)?\b|\bno quiero (?:que (?:me|nos) (?:escrib|contact|mand|llam|molest)(?:a|as|an|e|es|en)\b|recibir (?:mas )?mensajes\b|mas mensajes\b)|(?<!\b(?:dij\w+|dice|dicen|digo) que )\bno (?:me |nos |le |les )?sig(?:a|as|an) escribiendo\b|(?<!\bno (?:me |nos )?)(?<!\b(?:dij\w+|dice|dicen|digo|pide|pidio|pidieron) que (?:\w+ ){0,3})(?<!\bquiero que (?:\w+ ){1,3})\b(?:dej(?:a|as|e|es|en|ame|eme|enme)|par(?:a|as|e|es|en))\b(?: me)? de (?:escribir|mandar|molestar|llamar|contactar)(?:me|nos)?\b(?=(?: (?:mas|ya|nunca|jamas|otra vez|de nuevo|nada mas|mensajes|por favor|porfa|por aqui|por este medio|por whatsapp|gracias))*(?:\W*$|[.,;!?]))(?![^]*\b(?:dice|dijo|dicen)\b)|\b(?:dar|darme|dame|deme|denme|date) de baja\b(?! (?:el|la|los|las|un|una|mi|mis|a|del)\b)|\b(?:dame|deme|denme|date) la baja\b(?=(?:[ ,]+(?:por favor|porfa|favor|gracias|ya|ahora|de (?:la|tu|su) lista|de aqui))*\W*$)|(?<!\b(?:si|cuando|porque|dicen|dijo|dijeron|dice|digo) (?:\w+ ){0,4})\bme (?:das|da|dan|dais|des) (?:de|la) baja\b(?=(?:[ ,]+(?:por favor|porfa|favor|gracias|ya|ahora|de (?:la|tu|su) lista|de aqui))*\W*$)|(?:^|\s)(?:borr|quit|elimin|saqu)(?:a|e|en)(?:me|nos)(?: de (?:la lista|aqui|sus contactos|tu lista|su lista|esta lista)\b|(?: de (?:su base(?: de datos)?|la base(?: de datos)?|sus bases|su sistema|sus registros)\b(?=(?: por favor)?\W*$|[.,;!?]))|(?: por favor)?\W*$)|^\W*(?:(?:por )?favor(?: de)? )?no molestar(?: por favor)?\W*$|^\W*stop(?: por favor)?\W*$/i;
export function plegar(texto: string): string {
  return texto.normalize('NFKC').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/0/g, 'o').replace(/1/g, 'i').replace(/3/g, 'e').replace(/4/g, 'a').replace(/5/g, 's').replace(/7/g, 't').replace(/@/g, 'a').replace(/\s+/g, ' ');
}
// La expresión amplia de los flujos anteriores, sobre el texto ya plegado. Solo sirve para conservar.
const BAJA_AMPLIA = /no (me |nos )?(escrib|mand|molest|contact|llam)|dej(a|e|en) de escribir|no quiero mas mensajes|borr(a|e|en)me|quit(a|e|en)me|d(a|e|en)me de baja|dej(a|e|en)me en paz|^\W*stop\W*$/;
// La confirmación de una baja, con el texto común o el de un comercio.
const CONFIRMA_BAJA = /\bno (quier|dese)\w* recibir mas mensajes\b|\bde baja\b/;

export const pideBaja = (texto: unknown): boolean => {
  if (typeof texto !== 'string') return false;
  const t = plegar(texto);
  return BAJA.test(t) || BAJA_AMPLIA.test(t);
};

/**
 * LA RED AMPLIA: ¿este texto PUDO ser un pedido, con otras palabras? Se usa SOLO para conservar la marca, nunca para
 * encender nada: si se equivoca de más, el CRM ve lo mismo que antes de separar las causas. Parte de la lista de
 * `RC_SENAL_FRAGMENTOS` (`respuesta-coherente.js`). Las cifras, con su corpus, en `no-contactar.test.ts`.
 */
const NEGACION = String.raw`(?:no(?:me|quier\w*)?|ni|nunca|jamas|nadie|nada|sin|basta|dej\w*|par(?:a|e|en|ar) (?:ya )?(?:de|con)|paren|ces(?:a|e|en|ar)|evit\w*|suspend\w*|det(?:en|ien)\w*|abst\w*|cancel\w*|anul\w*|desactiv\w*|cort(?:a|e|en)(?:la|las|lo|los)?|hart\w*|cans\w*|demasiad\w*|don.?t|do not|stop|nao)`;
const CONTACTO = String.raw`(?:mensa[jg]\w*|msj\w*|msg\w*|sms|w(?:h)?ats\w*|wasap\w*|publici\w*|propagand\w*|promo\w*|ofert\w*|spam|anunci\w*|notific\w*|recordator\w*|campan\w*|suscri\w*|reci[bv]\w*|escri[bv]\w*|contact\w*|comuni\w*|habl\w*|(?:ll|y)am(?!a la atencion)\w*|busc\w*|busq\w*|insist\w*|molest\w*|moleten|fastidi\w*|acos\w*|hostig\w*|jod\w*|mand\w*|envi\w*|avis\w*|llegu\w*|text me|messag\w*|writ\w*|call me)`;
const QUITAR = String.raw`(?:elimin\w*|borr\w*|sac\w*|saqu\w*|retir\w*|quit\w*|remov\w*|remuev\w*|olvid\w*|cancel\w*|sal(?:ir\w*|go|gan))`;
const REGISTRO = String.raw`(?:numeros?|nro|datos|listas?|contactos?|suscri\w*|telefonos?|celular|cel|base|registros?|sistema|difusion|grupo|informacion)`;
// Hasta `n` palabras en medio, sin cruzar el fin de la oración.
const cerca = (a: string, b: string, n: number): string => String.raw`\b${a}\b(?:[^\w.;:!?¿¡]+\w+){0,${n}}[^\w.;:!?¿¡]+${b}\b`;
const RED_AMPLIA = new RegExp([
  cerca(NEGACION, CONTACTO, 5), cerca(CONTACTO, 'no', 2), cerca(QUITAR, REGISTRO, 5), cerca(REGISTRO, QUITAR, 4),
  cerca('no(?:me|quier\\w*)?', '(?:listas?|base|registros|difusion|grupo)', 5),
  String.raw`\bbaja\b`, String.raw`\b(?:me|nos) (?:estan? )?(?:molest|fastidi|acos|hostig)\w*`, String.raw`\bdesus\w*`, String.raw`\bunsu[bs]\w*`, String.raw`\b(?:saqu|quit|borr|elimin|retir)(?:a|e|en)(?:me|nos)\b`,
  String.raw`\bdej\w*(?: \w+){0,2} (?:tranquil\w*|en paz|sol[oa]s?|descansar)\b`, String.raw`\b(?:basta|paren|spam|acoso|hostigamiento|privacidad|consentimiento)\b`,
  String.raw`\b(?:no|nunca|ni uno|ni una) mas\b`, String.raw`\bno (?:(?:me|nos|estoy|estamos) )?(?:(?:teng|tien|tenem)\w* (?:mas |ningun |el menor )?)?(?:interes|autoriz|consient|permit)\w*`,
  String.raw`\bno (?:quier|dese)\w* (?:saber|nada|mas|ser contactad)`, String.raw`\bno (?:necesit|quier|dese|requier)\w* (?:\w+ ){0,3}servicios?\b`, String.raw`\bhasta cuando\b`, String.raw`\b(?:ya )?(?:les?|te|os) (?:he )?dij\w* que no\b`, String.raw`\bme salgo\b`, String.raw`\b(?:que me olviden|olvidenme)\b`,
  String.raw`\bpor ?que (?:me|nos) (?:sigu|mand|envi|escri|llam|contact)\w*`, String.raw`\b(?:yo )?no (?:les? |he )?(?:pedi|pedido|solicite|solicitado)\b`, String.raw`\bno soy (?:su |mas )?client\w*`,
  String.raw`\b(?:bloque(?:ar|o|are)|denunci\w*|reportar\w*)\b`, String.raw`\b(?:olvid\w*|librense) de (?:mi|nosotros)\b`,
  String.raw`\bno (?:me|nos) (?:spam\w*|incluy\w*|agreg\w*)`, String.raw`\bno (?:estoy|estamos) de acuerdo (?:con|en) que (?:me|nos)\b`,
  String.raw`\bno (?:quier|dese)\w* que (?:tengan?|usen?|guarden?) (?:mi|nuestro)s?\b`, String.raw`\bno (?:quier|dese)\w* (?:\w+ )?informacion\b`,
  String.raw`\b(?:quier|dese|quisier)\w* retirar(?:me|nos)\b`,
  String.raw`^\W*(?:stop(?: ya)?|alto|para|pare|eliminar|cancelar|remover|salir)\W*$`, String.raw`\b(?:\w ){4,}`, '[🛑🚫⛔🔕]',
].join('|'), 'u');

export function pudoPedirBaja(texto: unknown): boolean {
  if (typeof texto !== 'string') return false;
  const t = plegar(texto);
  return pideBaja(texto) || RED_AMPLIA.test(t) || RED_AMPLIA.test(t.replace(/([a-z])\1+/g, '$1'));
}
/** Solo de estos tipos llega a la consola lo que el cliente dijo; de los demás llega un rótulo. */
export const seReporta = (m: { tipo: unknown; texto: unknown }): boolean =>
  (m.tipo === 'text' || m.tipo === 'interactive') && typeof m.texto === 'string' && m.texto.trim() !== '';

export const confirmaBaja = (texto: unknown): boolean => typeof texto === 'string' && CONFIRMA_BAJA.test(plegar(texto));

export interface MensajeVisto { direccion: unknown; tipo: unknown; texto: unknown; tsMs: number | null }
export interface MarcaRecibida { direccion: 'entrante' | 'saliente'; tipo: string; texto: string; riesgo?: true }

/**
 * ¿Hay que tratar esta marca como un pedido del cliente? `true` también cuando no se puede saber. `recientes`: los últimos
 * `MENSAJES_DEL_TURNO` mensajes del hilo, del más nuevo al más viejo (solo se miran con un saliente).
 */
export function esPedido(m: MarcaRecibida, recientes: readonly MensajeVisto[], ahoraMs: number): boolean {
  if (m.direccion === 'entrante') return m.tipo === 'text' ? pideBaja(m.texto) : m.riesgo !== true;
  if (m.riesgo === true) return false;
  if (confirmaBaja(m.texto)) return true;
  if (recientes.some((x) => x.tsMs === null)) return true;
  const delTurno = recientes.filter((x) => x.tsMs! >= ahoraMs - VENTANA_DEL_TURNO_MS);
  if (delTurno.length >= MENSAJES_DEL_TURNO) return true;
  const entrantes = delTurno.filter((x) => x.direccion === 'entrante');
  // El texto se mira en todos los mensajes leídos, no solo en los del turno: no cuesta más y un pedido no caduca.
  return entrantes.length === 0 || entrantes.some((x) => !seReporta(x))
    || recientes.some((x) => x.direccion === 'entrante' && pudoPedirBaja(x.texto));
}

/** ¿El CRM tiene que ver «no contactar» en esta conversación? Solo el `true` exacto de la marca lo descarta. */
export function pidioNoContactar(conv: Record<string, unknown> | undefined): boolean {
  return conv?.['noContactar'] === true && conv[CAMPO_SIN_PEDIDO] !== true;
}

/** Qué hacer con la marca `noContactarSinPedido` al guardar el turno. */
export type CambioDeMarca = 'poner' | 'quitar' | null;
/**
 * `pedido`: `null` si el turno no trae `no_contactar`. Una derivación nunca tapa un pedido anterior (ni una marca puesta a
 * mano); un pedido quita la marca; y si una persona apagó «No contactar», lo que se sabía ya no vale.
 */
export function cambioDeMarca(conv: Record<string, unknown> | undefined, pedido: boolean | null): CambioDeMarca {
  const tenia = conv?.[CAMPO_SIN_PEDIDO] !== undefined;
  const encendido = conv?.['noContactar'] === true;
  if (pedido === null) return tenia && !encendido ? 'quitar' : null;
  if (pedido || pidioNoContactar(conv)) return tenia ? 'quitar' : null;
  return conv?.[CAMPO_SIN_PEDIDO] === true ? null : 'poner';
}
