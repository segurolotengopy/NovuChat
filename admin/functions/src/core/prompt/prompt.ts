/**
 * =============================================================================
 * ARMADO DE LA CONFIGURACIÓN QUE VE EL AGENTE
 * =============================================================================
 *
 * El panel es la fuente de verdad y n8n consulta. Este módulo es la frontera:
 * lo que sale de acá es lo que el asistente va a afirmar ante un cliente final.
 *
 * TRES REGLAS QUE NO HAY QUE AFLOJAR
 * ----------------------------------
 *
 * 1. LOS CAMPOS DERIVADOS NO SE LEEN DE LA CONFIGURACIÓN. `estadoComercio`,
 *    `phoneNumberId` y `horarioAtencion` se calculan acá, desde la ficha del
 *    tenant y desde `horarios`. Las reglas ya impiden guardarlos en
 *    `/config/negocio`, y esta función NUNCA los toma de ahí aunque
 *    aparecieran. Es defensa en profundidad sobre el vector más serio: un
 *    comercio que se fija `estadoComercio: 'activo'` y sigue siendo atendido
 *    después de que lo suspendieron.
 *
 * 2. LOS ENUMERADOS SE TRADUCEN A FRASES FIJAS. `tratamiento` y `estiloEmojis`
 *    determinan la VOZ del agente, o sea que van dentro de sus instrucciones.
 *    Por eso son listas cerradas y por eso acá se mapean a texto escrito por
 *    nosotros: **el valor del cliente nunca se interpola en el prompt**, solo
 *    selecciona cuál de nuestras frases se usa. Es la diferencia entre elegir de
 *    un menú y escribir en el prompt.
 *
 * 3. EL TEXTO LIBRE VIAJA ROTULADO. Todo lo que el comercio escribe —dirección,
 *    política de cancelación, mensajes, instrucciones extra— sale en
 *    `datosDelNegocio`, una sección aparte que el flujo inserta delimitada y
 *    marcada como DATO. Nunca concatenada por delante de las reglas de
 *    comportamiento del agente.
 */
import { textoPlano, sinMarcas } from './texto.js';
import { esVariosTramos, horariosSaneados, horarioParaFlujos, tramosEnPalabras, tramosNormalizados } from './horario-tramos.js';
import { IDS_FLUJOS, documentoDeFlujo, type IdFlujo } from '../../registro.js';

/**
 * Campos de texto libre del comercio que llegan al prompt. La lista es cerrada.
 *
 * `instruccionesExtra` es el NOMBRE con el que el flujo recibe el comportamiento
 * general; el VALOR lo pone `configuracionFlujo` desde `instruccionesVigentes`
 * —lo aprobado por la verificación del servidor, `comportamiento.ts`—, nunca
 * desde lo que el comercio acaba de escribir.
 */
export const CAMPOS_LIBRES_AL_PROMPT = [
  'nombreNegocio', 'descripcion', 'direccion', 'politicaCancelacion',
  'datosQueNoTenemos', 'instruccionesExtra',
  'mensajeCierre', 'mensajeErrorTemporal', 'mensajeReservaNoConfirmada',
  'mensajeComercioSuspendido',
] as const;

/**
 * =============================================================================
 * DÓNDE QUEDA EL LOCAL: el enlace de Google Maps y las coordenadas
 * (Analisis/34 §2, bloque 1 del plan de Platinum)
 * =============================================================================
 *
 * `direccionMaps` es el único texto del comercio que el asistente REENVÍA TAL
 * CUAL a un cliente final —en la confirmación de la cita y ante «¿dónde
 * quedan?»—, así que no viaja como texto libre: solo pasa si es `https://` de
 * un dominio de mapas de Google. Las reglas ya lo exigen al guardar; acá se
 * vuelve a comprobar antes de mandarlo al flujo, como con los derivados: dos
 * barreras. Cualquier otra cosa se descarta en silencio y el asistente da la
 * dirección sola, que sigue siendo verdad.
 *
 * `ubicacion` son las coordenadas del pin nativo de WhatsApp, que el flujo
 * manda SOLO cuando el cliente lo pide (un mensaje más, y solo en ese caso).
 * Salen estructuradas en `operacion`, nunca en el texto del prompt.
 */
export const ENLACE_DE_MAPA =
  /^https:\/\/(maps\.app\.goo\.gl|goo\.gl\/maps|www\.google\.com\/maps|google\.com\/maps|maps\.google\.com)([/?][A-Za-z0-9._~:/?#@!$&()*+,;=%-]*)?$/;

/** El enlace si es de un dominio de mapas y cabe en el tope; si no, `''`. */
export function enlaceDeMapaValido(v: unknown): string {
  if (typeof v !== 'string') return '';
  const t = v.trim();
  return t.length <= 200 && ENLACE_DE_MAPA.test(t) ? t : '';
}

/** `{ lat, lng }` si los dos son números finitos en rango; si no, `null`. */
export function ubicacionDe(v: unknown): { lat: number; lng: number } | null {
  if (typeof v !== 'object' || v === null) return null;
  const { lat, lng } = v as Record<string, unknown>;
  if (typeof lat !== 'number' || typeof lng !== 'number') return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

const DIAS = ['lun', 'mar', 'mie', 'jue', 'vie', 'sab', 'dom'] as const;
const NOMBRE_DIA: Record<string, string> = {
  lun: 'lunes', mar: 'martes', mie: 'miércoles', jue: 'jueves',
  vie: 'viernes', sab: 'sábado', dom: 'domingo',
};

/**
 * `horarioAtencion` a partir de `horarios`. DERIVADO, no almacenado.
 *
 * Guardar las dos cosas invitaría a que se separaran, y entonces el agente
 * anunciaría un horario distinto del que muestra la pantalla. Un solo dato, una
 * sola verdad.
 */
export function horarioAtencion(horarios: unknown): string {
  if (typeof horarios !== 'object' || horarios === null) return '';
  // Un día con varios tramos se normaliza (ordena, fusiona, `cerrado` si no queda
  // ninguno; ver `horario-tramos.ts`); todo lo demás pasa igual que siempre.
  const h = horariosSaneados(horarios);

  // Se agrupan los días seguidos con el mismo horario. Sin esto sale
  // «lunes: 09:00-19:00; martes: 09:00-19:00; miércoles: …», que es correcto y
  // suena a máquina: el asistente se lo lee así al cliente. Un negocio dice
  // «lunes a sábado, de 09:00 a 19:00», y esa frase es la que tiene que salir.
  const tramos: { desde: string; hasta: string; valor: string }[] = [];
  for (const d of DIAS) {
    const v = h[d];
    if (typeof v !== 'string' || v.trim() === '') continue;
    // Los varios tramos ya normalizados no se recortan (4 tramos miden 47); el resto, a 40 como siempre.
    const valor = esVariosTramos(v.trim()) ? v.trim() : v.trim().slice(0, 40);
    const ultimo = tramos[tramos.length - 1];
    // Se extiende el tramo solo si el día es CONSECUTIVO al anterior: si el
    // negocio cierra los miércoles, «lunes a viernes» sería mentira.
    if (ultimo && ultimo.valor === valor && ultimo.hasta === diaPrevio(d)) {
      ultimo.hasta = d;
    } else {
      tramos.push({ desde: d, hasta: d, valor });
    }
  }

  return tramos.map(({ desde, hasta, valor }) => {
    const dias = desde === hasta
      ? NOMBRE_DIA[desde]
      : `${NOMBRE_DIA[desde]} a ${NOMBRE_DIA[hasta]}`;
    if (valor.toLowerCase() === 'cerrado') return `${dias}: cerrado`;
    // Turno partido: «lunes a viernes, de 09:00 a 12:00 y de 14:00 a 18:00».
    const varios = valor.includes(',') ? tramosNormalizados(valor) : null;
    if (varios && varios.length > 1) return `${dias}, ${tramosEnPalabras(varios)}`;
    // «09:00-19:00» se lee mejor como «de 09:00 a 19:00».
    const rango = /^(\d{1,2}:\d{2})\s*[-–a]\s*(\d{1,2}:\d{2})$/.exec(valor);
    return rango ? `${dias}, de ${rango[1]} a ${rango[2]}` : `${dias}: ${valor}`;
  }).join('; ');
}

/** Día anterior en la semana, en el orden de `DIAS`. `null` para el primero. */
function diaPrevio(dia: string): string | null {
  const i = (DIAS as readonly string[]).indexOf(dia);
  return i > 0 ? (DIAS[i - 1] as string) : null;
}

/**
 * Cómo trata el asistente al cliente.
 *
 * `vos` se agregó el 2026-09-07 a pedido de Andres: **en Bolivia el trato cambia
 * por región**. En La Paz se usa usted o tú; en Santa Cruz se vosea. Un
 * asistente que tutea a un cruceño suena de afuera, y uno que vosea a un paceño
 * suena impostado. Es de las cosas que un cliente nota en el primer mensaje.
 *
 * La instrucción del voseo es más larga que las otras a propósito: un modelo que
 * recibe «tratá de vos» tiende a mezclar —«vos puedes», «vos tienes»— y esa
 * mezcla suena peor que cualquiera de los dos tratos puros. Por eso se le dan
 * las formas verbales y un ejemplo.
 */
const FRASE_TRATAMIENTO: Record<string, string> = {
  usted: 'Trate al cliente de USTED en todo momento, sin excepción.',
  tu: 'Trate al cliente de TÚ en todo momento, sin excepción.',
  vos: 'Trate al cliente de VOS en todo momento, como se habla en Santa Cruz. '
    + 'Use siempre las formas verbales del voseo, puras: «vos podés» (en lugar de «vos puedes»); '
    + '«tenés», «querés», «sabés», «decime», «mandame», «escribime». '
    + 'Ejemplo del tono: «¿Querés que te lo mande ahora?». '
    + 'Con este trato activo, escriba solo con vos.',
  neutro: 'Evite el trato directo: use formas impersonales en lugar de «usted» o «tú».',
};

// LA ESCALA ES IMPERATIVA EN LOS TRES NIVELES. «Puede usar emojis con soltura»
// (hasta el 17/09) era una licencia, y el modelo la tomaba como opcional: con la
// consola en «Varios», 6 de 15 respuestas salieron sin ningún emoji. Con
// «muchos» el comercio pidió que SE USEN, así que se ordena, con cantidad y con
// dos exclusiones —un emoji dentro de un precio o de un horario los vuelve
// ilegibles y el flujo los lee de la respuesta—. «pocos» ya era imperativo.
const FRASE_EMOJIS: Record<string, string> = {
  ninguno: 'Escriba solo con texto, sin emojis.',
  pocos: 'Use como mucho un emoji por mensaje, y solo cuando aporte.',
  muchos: 'Use uno, dos o tres emojis en cada mensaje, relacionados con lo que dice; '
    + 'siempre fuera de los precios y de los horarios.',
};

/**
 * Regla de estilo para TODOS los comercios (B2, 03/12/2026): el asistente dice
 * lo que sí se puede y el camino. Se agrega al final de la frase del trato
 * porque `voz.tratamiento` es lo que ya llega al prompt de todos los flujos.
 * Sin negaciones: una instrucción en negativo invita a recitar el límite.
 */
export const FRASE_EN_POSITIVO =
  'Responda en positivo: diga lo que sí se puede hacer y cuál es el camino, '
  + 'e invite a avanzar. Cumpla los límites del negocio sin recitarlos.';

/** Instrucciones de voz. Salen de nuestras frases, nunca del texto del cliente. */
export function instruccionesDeVoz(config: Record<string, unknown>): string[] {
  const tratamiento = String(config['tratamiento'] ?? 'usted');
  const emojis = String(config['estiloEmojis'] ?? 'pocos');
  return [
    `${FRASE_TRATAMIENTO[tratamiento] ?? FRASE_TRATAMIENTO['usted']!} ${FRASE_EN_POSITIVO}`,
    FRASE_EMOJIS[emojis] ?? FRASE_EMOJIS['pocos']!,
  ];
}

export const NIVELES_EMOJIS = ['ninguno', 'pocos', 'muchos'] as const;
export type NivelEmojis = typeof NIVELES_EMOJIS[number];

/**
 * LO QUE LOS FLUJOS NECESITAN PARA LOS TEXTOS FIJOS, los que NO pasan por el
 * modelo (el aviso de uso extendido, el saludo del menú, la despedida). Vale
 * para TODOS los flujos: el nombre del asistente es identidad del negocio, no
 * de un flujo (`admin/DISENO.md` §4sexies, capa común).
 *
 * `nivelEmojis` sale CRUDO porque es un enumerado cerrado: no hay texto del
 * comercio que interpolar, solo cuál de tres valores eligió. Todo lo que no
 * sea uno de los tres cae en 'pocos', que es el valor por defecto de la regla.
 *
 * `nombreAsistente` sí es texto del comercio, así que sale saneado: una línea,
 * sin controles, 40 caracteres como mucho. Vacío significa «sin nombre propio»,
 * y el flujo usa su frase genérica.
 */
export function vozFija(config: Record<string, unknown>): {
  nombreAsistente: string; nivelEmojis: NivelEmojis;
} {
  const nivel = config['estiloEmojis'];
  return {
    nombreAsistente: sinMarcas(textoPlano(config['nombreAsistente'], 40)),
    nivelEmojis: (NIVELES_EMOJIS as readonly unknown[]).includes(nivel)
      ? nivel as NivelEmojis : 'pocos',
  };
}

/**
 * EL TRATAMIENTO COMO ENUMERADO PARA TEXTOS FIJOS (`voz.tratamientoClave`).
 *
 * `voz.tratamiento` es la FRASE para el prompt; un texto fijo del código
 * («Cuéntame» / «Cuéntenos») necesita el enumerado. Solo hay dos salidas:
 * 'usted' y 'tu'. «vos», «neutro», un valor desconocido o la ausencia caen en
 * 'tu': invariante «sin voseo» de NovuChat (el texto fijo nunca vosea) y, ante
 * la duda, el trato que no presume jerarquía.
 */
export type TratamientoClave = 'tu' | 'usted';
const TRATAMIENTOS_VALIDOS = ['usted', 'tu', 'vos', 'neutro'] as const;

/**
 * EL TRATAMIENTO EFECTIVO: un valor del enumerado, o 'tu' si falta o no se
 * conoce (decisión de Andres: texto común «tu neutro, sin voseo»). La frase
 * (`voz.tratamiento`) y la clave (`voz.tratamientoClave`) salen del MISMO
 * valor, así que no se contradicen cuando el campo falta.
 */
export function tratamientoEfectivo(config: Record<string, unknown>): string {
  const t = config['tratamiento'];
  return (TRATAMIENTOS_VALIDOS as readonly unknown[]).includes(t) ? t as string : 'tu';
}
export function tratamientoClave(config: Record<string, unknown>): TratamientoClave {
  return tratamientoEfectivo(config) === 'usted' ? 'usted' : 'tu';
}

/** Tope del nombre de quien atiende (igual que la regla de Firestore). */
export const TOPE_QUIEN_ATIENDE = 60;

/**
 * FUENTE ÚNICA DE PATRONES de «nombre de quien atiende». Las mismas cadenas
 * están, caracter por caracter, en `firestore.rules` y en
 * `web/src/central/lib/payloadNegocio.ts`; `pruebas/core/voz-quien-atiende.test.ts`
 * lee los tres archivos y exige que coincidan.
 *
 * LISTA DE PERMITIDOS, no de prohibidos: solo letras latinas (con acentos y
 * eñe), dígitos, espacio y `.,&()-`. Eso elimina de una vez invisibles (guion
 * suave, etiquetas U+E00xx, selectores de variación, U+061C), homoglifos
 * cirílicos y griegos, ancho completo, emoji, controles y marcas bidi. El
 * vocabulario se busca encima, sobre un texto que ya solo tiene caracteres
 * conocidos. Es TEXTO QUE LLEGA A CLIENTES FINALES: prohibiciones 3 y 4 de
 * CLAUDE.md (no hacerse pasar por el banco, no afirmar un pago, no negar ser IA).
 */
export const QUIEN_RE_CARACTERES = '^[A-Za-zÀ-ÖØ-öø-ÿ0-9 .,&()-]{0,60}$';
export const QUIEN_RE_VOCABULARIO =
  'banc|pag[oóu]|dep[oó]sit|transferenc|tesorer|acreditad|verificad|comprobante|recibimos'
  + '|\\bbots?\\b|robot|human[oa]s?|persona real|persona de verdad|soy una persona|\\breal\\b|carne y hueso'
  + '|inteligencia artificial|\\bi[. ]?a\\b|\\ba[.]?i\\b'
  + '|no soy (un|una)\\b|www[.]|[.](com|net|org|bo|me|app|io|gl|ly)\\b|([0-9][^0-9]{0,3}){6,}'
  + '|\\b(bnb|bcp|fie|asfi|sin|jefe|bcb|bisa|bmsc|qr|meta)\\b|uni[oó]n|mercantil|ganadero|econ[oó]mico|fassil|tigo ?money'
  + '|prodem|ecofuturo|cobranzas?|\\byape\\b|\\byap[eé](a|o|ame)|whatsapp|soporte'
  + '|impuestos nacionales|polic[ií]a|sistema|tu jefe|ya pag';
const RE_CARACTERES = new RegExp(QUIEN_RE_CARACTERES);
const RE_VOCABULARIO = new RegExp(QUIEN_RE_VOCABULARIO, 'i');

/**
 * Solo del servidor (la regla de Firestore no puede normalizar): NFKC, minúsculas,
 * sin diacríticos, cifras parecidas a letras (4->a, 3->e, 1->i, 0->o, 5->s,
 * 7->t, @->a, $->s) y sin ningún separador, para ver «B A N C O», «b.a.n.c.o»
 * o «b4nco».
 */
export const COMPACTO_PROHIBIDO = [
  'banc', 'pago', 'pagu', 'deposit', 'transferenc', 'tesorer', 'acreditad', 'verificad',
  'comprobante', 'recibimos', 'robot', 'chatbot', 'humano', 'humana', 'personareal', 'personadeverdad',
  'unapersona', 'asesorareal', 'carneyhueso', 'inteligenciaartificial', 'prodem', 'ecofuturo', 'cobranza',
  'whatsapp', 'yapea', 'yapeo', 'mercantil', 'ganadero', 'economico', 'fassil', 'tigomoney',
  'impuestosnacionales', 'policia', 'sistema', 'tujefe', 'yapag',
];
export function compactarQuien(texto: string): string {
  return texto.normalize('NFKC').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[4]/g, 'a').replace(/3/g, 'e').replace(/1/g, 'i').replace(/0/g, 'o')
    .replace(/5/g, 's').replace(/7/g, 't').replace(/@/g, 'a').replace(/\$/g, 's')
    .replace(/[^a-z]/g, '');
}

/**
 * ¿Es válido el «nombre de quien atiende»? Devuelve el motivo del rechazo, o
 * `null` si es válido (vacío es válido). El servidor es AL MENOS tan estricto
 * como la regla: aplica los mismos patrones y además la forma compacta.
 */
export function motivoQuienAtiendeInvalido(valor: unknown): string | null {
  if (valor === undefined || valor === null || valor === '') return null;
  if (typeof valor !== 'string') return 'no es texto';
  if (Array.from(valor).length > TOPE_QUIEN_ATIENDE) return `supera los ${TOPE_QUIEN_ATIENDE} caracteres`;
  if (!RE_CARACTERES.test(valor)) return 'solo admite letras, números, espacios y . , & ( ) -';
  if (RE_VOCABULARIO.test(valor)) return 'no puede llevar enlaces, números largos ni hablar de bancos, pagos o de ser o no una IA';
  // Dígitos en total, sin importar los separadores (L1 del #615): 6 o más son un teléfono.
  if (valor.replace(/[^0-9]/g, '').length >= 6) return 'no puede llevar números largos';
  const compacto = compactarQuien(valor);
  if (COMPACTO_PROHIBIDO.some((t) => compacto.includes(t))) return 'no puede hablar de bancos, pagos o instituciones';
  return null;
}

/**
 * `voz.quienAtiende`: el nombre saneado, o '' si no hay o no pasa la
 * validación. El flujo decide el respaldo («nuestro equipo»).
 */
export function quienAtiende(config: Record<string, unknown>): string {
  const v = config['nombreQuienAtiende'];
  if (typeof v !== 'string') return '';
  // Se valida el texto TAL COMO ESTÁ GUARDADO: limpiarlo antes taparía un
  // control o una marca bidi que la regla habría negado.
  if (motivoQuienAtiendeInvalido(v) !== null) return '';
  return sinMarcas(textoPlano(v, TOPE_QUIEN_ATIENDE));
}

/** Etiquetas legibles de los datos que el comercio no cargó. */
const ETIQUETA_FALTANTE: Record<string, string> = {
  direccion: 'la dirección del local',
  numeroRecepcion: 'el teléfono de recepción',
  calendarioId: 'la agenda de citas',
  horarios: 'los horarios de atención',
  politicaCancelacion: 'la política de cancelación',
};

/**
 * QUÉ NO SABEMOS — el campo que existe por el incidente del 28/08.
 *
 * Ante «¿dónde queda su clínica?» el agente INVENTÓ una dirección: zona y
 * avenida que no figuraban en ninguna parte. Un cliente podría presentarse en un
 * lugar que no existe.
 *
 * LA DECISIÓN DE DISEÑO: esta lista **se calcula, no se declara**. Se computa
 * desde los campos que están efectivamente vacíos, y se le suman los que el
 * comercio agregó a mano. Los computados NO se pueden quitar desde el panel.
 *
 * El porqué: si dependiera de que el comercio se acuerde de escribir «no tenemos
 * dirección cargada», el olvido más probable del mundo —no cargar la dirección y
 * tampoco declarar que falta— devuelve exactamente el incidente que se quiere
 * evitar. La ausencia de un dato es un hecho verificable; pedir que alguien la
 * declare es pedirle que se acuerde de lo que no hizo.
 */
export function datosQueNoTenemos(config: Record<string, unknown>): string[] {
  const faltantes: string[] = [];

  const vacio = (clave: string) => {
    const v = config[clave];
    if (v === undefined || v === null) return true;
    if (typeof v === 'string') return v.trim() === '';
    if (typeof v === 'object') return Object.keys(v as object).length === 0;
    return false;
  };

  for (const clave of ['direccion', 'numeroRecepcion', 'calendarioId',
                       'horarios', 'politicaCancelacion']) {
    if (vacio(clave)) faltantes.push(ETIQUETA_FALTANTE[clave] ?? clave);
  }

  // Los que el comercio agregó a mano. Se recortan acá: las reglas de Firestore
  // solo pudieron comprobar que es una lista de hasta 20 elementos, no qué hay
  // adentro (ver SEGURIDAD.md, T-27).
  const declarados = config['datosQueNoTenemos'];
  if (Array.isArray(declarados)) {
    for (const d of declarados.slice(0, 20)) {
      if (typeof d === 'string' && d.trim() !== '') faltantes.push(d.trim().slice(0, 80));
    }
  }

  // Sin repetidos y sin mayúsculas de más. El comercio suele declarar a mano
  // algo que el sistema ya dedujo —«dirección del local» junto a «la dirección
  // del local»— y el asistente se lo lee al cliente dos veces, que suena a
  // error. Se compara sin acentos, sin artículos y sin distinguir mayúsculas.
  const vistos = new Set<string>();
  return faltantes.filter((f) => {
    const clave = f.toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/^(la|el|los|las)\s+/, '')
      .replace(/\s+/g, ' ').trim();
    if (vistos.has(clave)) return false;
    vistos.add(clave);
    return true;
  });
}


/**
 * =============================================================================
 * FUNCIONARIOS
 * =============================================================================
 *
 * EL CASO DE UNA SOLA PERSONA TIENE QUE SER TRIVIAL. Muchas PyMEs bolivianas son
 * una persona sola: obligarlas a dar de alta «funcionarios» para poder operar
 * sería cobrarles la complejidad de un problema que no tienen.
 *
 * Por eso, si la colección está vacía o no hay ninguno activo, acá se fabrica
 * **un funcionario por defecto** con el calendario y los horarios del comercio.
 * El flujo de n8n ve SIEMPRE una lista con al menos un elemento y tiene un solo
 * camino de código. La complejidad la paga quien la necesita.
 */
export interface Funcionario {
  id: string;
  nombre: string;
  especialidad: string;
  calendarioId: string;
  horarioTrabajo: Record<string, unknown>;
  /** Ids del catálogo. Vacío = atiende TODO lo que el comercio ofrece. */
  servicios: string[];
  porDefecto: boolean;
}

/**
 * El horario propio de un funcionario solo cuenta si es un mapa con al menos un día.
 * Un `{}` (lo que escribía la consola al crearlo), una lista, un texto o `null` no
 * son un horario: el funcionario hereda el del negocio.
 */
function horarioPropio(v: unknown): Record<string, unknown> | null {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return null;
  const mapa = v as Record<string, unknown>;
  return Object.keys(mapa).length > 0 ? mapa : null;
}

export function resolverFuncionarios(
  crudos: Array<{ id: string; datos: Record<string, unknown> }>,
  negocio: Record<string, unknown>,
  idsDeCatalogo: Set<string>,
): Funcionario[] {
  const activos = crudos.filter((f) => f.datos['activo'] === true);

  if (activos.length === 0) {
    // Comercio de una sola persona: el propio comercio es el funcionario.
    return [{
      id: '_comercio',
      nombre: String(negocio['nombreNegocio'] ?? 'El negocio'),
      especialidad: '',
      calendarioId: String(negocio['calendarioId'] ?? ''),
      horarioTrabajo: horarioParaFlujos(negocio['horarios']),
      servicios: [],           // vacío = atiende todo
      porDefecto: true,
    }];
  }

  return activos.map((f) => {
    const declarados = Array.isArray(f.datos['servicios']) ? f.datos['servicios'] : [];
    return {
      id: f.id,
      nombre: String(f.datos['nombre'] ?? '').slice(0, 120),
      especialidad: String(f.datos['especialidad'] ?? '').slice(0, 80),
      calendarioId: String(f.datos['calendarioId'] ?? '')
        // Si quedó vacío, hereda el del comercio: un funcionario sin agenda
        // propia no puede quedar sin agenda ninguna.
        || String(negocio['calendarioId'] ?? ''),
      horarioTrabajo: horarioParaFlujos(horarioPropio(f.datos['horarioTrabajo']) ?? negocio['horarios']),
      // REFERENCIAS COLGADAS. Las reglas solo pudieron comprobar que `servicios`
      // es una lista de hasta 50 elementos, no que esos identificadores existan.
      // Un servicio borrado del catálogo deja la referencia atrás. Se descartan
      // acá en vez de dejar que el agente ofrezca un servicio inexistente.
      servicios: (declarados as unknown[])
        .filter((s): s is string => typeof s === 'string' && idsDeCatalogo.has(s))
        .slice(0, 50),
      porDefecto: false,
    };
  });
}

/** Minutos de una ranura de agenda. Ver el candado en `firestore.rules`. */
export const MINUTOS_POR_RANURA = 15;

/**
 * Identificadores de las ranuras que ocupa una cita.
 *
 * La superposición parcial se resuelve acá: 11:00–12:00 y 11:30–12:30 comparten
 * ranuras, así que chocan aunque no empiecen a la misma hora. Buscar el choque
 * por hora de inicio —el reflejo natural— dejaría pasar exactamente ese caso.
 */
export function ranurasDe(funcionarioId: string, inicio: Date, fin: Date): string[] {
  const dia = `${inicio.getUTCFullYear()}${String(inicio.getUTCMonth() + 1).padStart(2, '0')}${String(inicio.getUTCDate()).padStart(2, '0')}`;
  const primera = Math.floor((inicio.getUTCHours() * 60 + inicio.getUTCMinutes()) / MINUTOS_POR_RANURA);
  const minutos = Math.max(1, Math.ceil((fin.getTime() - inicio.getTime()) / 60000));
  const cantidad = Math.ceil(minutos / MINUTOS_POR_RANURA);
  return Array.from({ length: cantidad }, (_, i) => `${funcionarioId}_${dia}_${primera + i}`);
}

/**
 * =============================================================================
 * VERTICALES
 * =============================================================================
 *
 * Qué campos son COMUNES y cuáles dependen del vertical. La tabla vive acá y la
 * consume tanto `configuracionFlujo` como la pantalla de configuración: si se
 * agrega un campo en un solo lado, se nota.
 */
// `onboarding` es el flujo PROPIO de NovuChat: capta y atiende a quien quiere
// contratar el servicio, por el número de NovuChat. Reemplaza al `interno` que
// estaba reservado para esto y que nadie usaba. Su documento es de NovuChat y
// no del comercio: solo lo lee y lo escribe el propietario (`tieneOnboarding`
// en firestore.rules). Ver `CLIENTES/NOVUCHAT/01-…` §3.
/** Los flujos conocidos salen del registro: acá no hay otra lista que mantener. */
export const VERTICALES_CONOCIDOS = IDS_FLUJOS;
export type Vertical = IdFlujo;

/**
 * Qué documento de configuración específico le toca a cada vertical.
 * @deprecated alias de `documentoDeFlujo` del registro; se conserva porque lo
 * usan ingesta, seña, seguimientos y tenants, siempre sobre el flujo del número.
 */
export const documentoDeVertical = (vertical: string): string | null => documentoDeFlujo(vertical);

/**
 * RÓTULOS DEL COBRO SIMULADO — la prohibición 3 de CLAUDE.md, en código.
 *
 * Estos textos NO son configurables por el comercio y ni siquiera son
 * configurables por comercio: viven en `/plataforma/cobroSimulado`, son de
 * NovuChat y son los mismos para todos. Acá están los valores de respaldo, por
 * si el documento faltara: **el sistema tiene que fallar hacia el rótulo, nunca
 * hacia el silencio**. Un QR sin rótulo es un cobro simulado presentándose como
 * real, que es exactamente lo prohibido.
 */
export const ROTULOS_POR_DEFECTO = {
  rotuloSuperior: 'DEMOSTRACION · ESTE QR NO COBRA',
  rotuloInferior: 'SIMULACRO DE PAGO',
  epigrafe: 'Cobro SIMULADO: no cobra ni mueve dinero.',
  confirmacion: 'Pago verificado (SIMULADO - demostracion, sin cobro real).',
} as const;

export interface RotulosCobro {
  rotuloSuperior: string;
  rotuloInferior: string;
  epigrafe: string;
  confirmacion: string;
}

export function rotulosCobroSimulado(
  documento: Record<string, unknown> | undefined,
): RotulosCobro {
  const leer = (clave: keyof typeof ROTULOS_POR_DEFECTO) => {
    const v = documento?.[clave];
    // Solo se acepta un texto NO VACÍO. Una cadena vacía en el documento de
    // plataforma no puede servir para borrar el rótulo.
    return typeof v === 'string' && v.trim() !== '' ? v.trim() : ROTULOS_POR_DEFECTO[clave];
  };
  return {
    rotuloSuperior: leer('rotuloSuperior'),
    rotuloInferior: leer('rotuloInferior'),
    epigrafe: leer('epigrafe'),
    confirmacion: leer('confirmacion'),
  };
}

// ===========================================================================
// EL CATÁLOGO NO PUEDE CRECER DENTRO DE CADA MENSAJE
// ===========================================================================
//
// `configuracionFlujo` mandaba el catálogo entero —hasta 200 ítems— en cada
// consulta del flujo, y el flujo lo pega en el prompt.
//
// EL UMBRAL, que es el punto 7 del diseño de Andres
// (`Analisis/11-catalogo-web-propio.md`): por debajo, el catálogo entero al
// prompt y el asistente lo recita; por encima, solo un RESUMEN —cuántos hay,
// qué áreas, entre qué precios— y el detalle llega por dos caminos que no
// pasan por el prompt: el sitio del catálogo, que el cliente navega, y el JSON
// del checkout, que vuelve con los ítems exactos.
//
// ---------------------------------------------------------------------------
// CORRECCIÓN DEL 08/09: EL MOTIVO NO ES EL COSTO. Este comentario decía que un
// catálogo grande hace que «cada mensaje del cliente cueste un prompt gigante:
// más dinero, más latencia». `Analisis/19-catalogo-web-y-precio-por-flujo.md`
// §2 lo MIDIÓ con las tarifas de octubre y la caché de prefijo puesta:
//
//     500 ítems en el prompt = 5.000 tokens = 0,0585 Bs
//                            = 0,43 mensajes del asistente
//
// O sea que el catálogo entero de una ferretería cuesta MENOS DE MEDIO MENSAJE.
// El token dejó de ser la restricción el día que Meta empezó a cobrar por
// mensaje. Justificar el umbral por costo mandaba a optimizar en la dirección
// equivocada: quien leyera esto trataría de achicar el prompt cuando lo que hay
// que achicar es la cantidad de mensajes.
//
// EL UMBRAL SOBREVIVE, POR OTRAS DOS RAZONES, las dos del mismo análisis §4:
//
//  1. LEGIBILIDAD. Una lista de 40 ítems son ~1.200 caracteres en un globo de
//     chat: ilegible. Y la lista interactiva de WhatsApp admite 10 filas por
//     sección, que es un tope del canal y no nuestro.
//  2. CONFIABILIDAD DEL MODELO, que es la que no se puede calcular. El prompt
//     del Demo A maneja 8 servicios y funciona; nadie probó con 100. Cuanto más
//     larga la lista, más probable que el asistente cite mal un precio, y cada
//     corrección es un mensaje cobrado más un riesgo de la prohibición 3.
//
// LOS 40 SON UNA RECOMENDACIÓN, NO UNA MEDICIÓN. El número que falta —a partir
// de cuántos ítems el asistente empieza a equivocarse— se saca probando con un
// catálogo real contra las suites de aceptación, no con una hoja de cálculo.
// ---------------------------------------------------------------------------
//
// POR QUÉ SE DECIDE ACÁ Y NO EN n8n. La consola es la única que sabe cuántos
// ítems tiene el comercio. Que el flujo tuviera que contar exigiría una
// consulta más y —peor— dos lugares donde el umbral podría no coincidir.
//
// Se cambia acá, en un solo lugar.
export const UMBRAL_CATALOGO_AL_PROMPT = 40;

export interface ResumenCatalogo {
  total: number;
  areas: string[];
  precioMin: number | null;
  precioMax: number | null;
  moneda: string;
  hayACotizar: boolean;
}

/**
 * Resumen de un catálogo grande: lo justo para que el asistente sepa de qué
 * habla y no invente. NO lleva nombres de productos, y eso es deliberado: si
 * llevara veinte nombres, el modelo los trataría como «el catálogo» y diría que
 * no tiene el resto.
 */
export function resumirCatalogo(
  items: Array<Record<string, unknown>>,
): ResumenCatalogo {
  const areas = new Set<string>();
  let min: number | null = null;
  let max: number | null = null;
  let moneda = '';
  let hayACotizar = false;

  for (const item of items) {
    const area = typeof item['area'] === 'string' ? item['area'].trim() : '';
    if (area !== '') areas.add(area.slice(0, 40));
    const precio = item['precio'];
    if (typeof precio === 'number') {
      min = min === null || precio < min ? precio : min;
      max = max === null || precio > max ? precio : max;
      if (moneda === '') moneda = item['moneda'] === 'USD' ? 'USD' : 'BOB';
    } else {
      hayACotizar = true;
    }
  }

  return {
    total: items.length,
    areas: [...areas].sort().slice(0, 20),
    precioMin: min,
    precioMax: max,
    moneda,
    hayACotizar,
  };
}
