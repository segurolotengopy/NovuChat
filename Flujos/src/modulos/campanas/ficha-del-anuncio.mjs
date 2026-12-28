/**
 * =============================================================================
 * ficha-del-anuncio.mjs — el injerto de los dos nodos que leen la ficha del anuncio en el relé, común a cualquier flujo
 * =============================================================================
 *
 *   import { injertarFichaDelAnuncio, hallazgosDeLaFicha } from '<ruta>/modulos/campanas/ficha-del-anuncio.mjs';
 *
 * El relé entrega la ficha saneada de un anuncio en `GET /v1/envio/anuncios/<source_id>`, con la clave de envío del comercio. No es un mensaje
 * (0 por conversación): es una lectura HTTP interna en el turno que la pide. La lógica (qué id se pide, qué vale de la respuesta y cómo entra al
 * turno) está en `ficha-del-anuncio.js`.
 *
 * LA FORMA (dos nodos, EN LÍNEA entre `antes` y `despues`, porque el turno necesita la respuesta):
 *
 *   <antes> ─→ ¿Pedir la ficha del anuncio? ─sí→ Ficha del anuncio ─→ <despues>
 *                                           └─no────────────────────→ <despues>
 *
 * OBLIGACIÓN DEL CONSUMIDOR: por la rama «sí», a `despues` le llega el item de la RESPUESTA HTTP y no el del turno (tampoco sus datos binarios). Ningún
 * nodo posterior puede depender de `$json` ni de `$input` para los datos del turno: se leen POR NOMBRE de nodo (`$('…').first().json`), y la respuesta
 * también (`$('Ficha del anuncio')`, con `isExecuted` antes, porque por la rama «no» ese nodo no corre).
 *
 *  - SIN ERROR FATAL: `neverError`, respuesta completa (`statusCode` y `body`), `alwaysOutputData` y «Continue on Fail». Con 401, 404, 409, 429, 500 o
 *    tiempo agotado el turno sigue.
 *  - SIN REINTENTO AUTOMÁTICO, 5 s de tope (o menos, con `timeoutMs`) y sin seguir redirecciones.
 *  - LA URL lleva el marcador `REEMPLAZAR_URL_INTERNA_DEL_RELE` (el repositorio es público): la base real la repone la importación.
 *  - LA CREDENCIAL es la del relé del comercio (`httpHeaderAuth`, «AAB1 envío · <alias>»), por NOMBRE. El token de Meta nunca llega a n8n.
 *
 *  - EL ID SE FILTRA AQUÍ: la pregunta y la URL no usan la expresión del consumidor tal cual, sino solo si da de 8 a 20 dígitos (si no, ''). Un texto
 *    cualquiera no llega al relé ni cambia la ruta.
 *
 * `opciones` de `injertarFichaDelAnuncio`:
 *   antes, despues   nombres de los dos nodos entre los que se inserta (tienen que estar conectados)
 *   salida           salida de `antes` por la que se conectan (por defecto 0)
 *   expresionId      expresión de n8n `={{ … }}` que da el id a pedir o '' (tiene que leer por nombre de nodo)
 *   credencial       nombre de la credencial del relé
 *   posicion         [x, y] del primer nodo
 *   timeoutMs        opcional: tope de la lectura, entero de 500 a 5000 (por defecto 5000). Lo baja el flujo en el que la espera de la ficha quede DELANTE de su
 *                    agrupado de ráfaga; `hallazgosDeLaFicha` tiene que recibir el mismo valor
 * Devuelve una COPIA del flujo con los dos nodos; el de entrada no se toca. Lanza si falta algo: no se arma a medias.
 */

import { isDeepStrictEqual } from 'node:util';

export const NODO_PREGUNTA = '¿Pedir la ficha del anuncio?';
export const NODO_FICHA = 'Ficha del anuncio';
export const NODOS_DE_LA_FICHA = [NODO_PREGUNTA, NODO_FICHA];
export const MARCADOR_URL = 'REEMPLAZAR_URL_INTERNA_DEL_RELE';
export const RUTA = '/v1/envio/anuncios/';
export const TIMEOUT_FICHA_MS = 5000;
export const PREFIJO_CREDENCIAL = 'AAB1 envío · ';

const RUTA_SIN_BARRA = RUTA.replace(/\/$/, '');
const nodosDe = (flujo) => (Array.isArray(flujo && flujo.nodes) ? flujo.nodes : []);
const por = (flujo, nombre) => nodosDe(flujo).find((n) => n.name === nombre);
const enlace = (a, indice = 0) => ({ node: a, type: 'main', index: indice });
const credencialValida = (nombre) => typeof nombre === 'string' && nombre.startsWith(PREFIJO_CREDENCIAL) && nombre.slice(PREFIJO_CREDENCIAL.length).trim() !== '';

const ID_ANTES = "(/^\\d{8,20}$/.test(String((";
const ID_MEDIO = ") || '')) ? String((";
const ID_DESPUES = ")) : '')";
/** La expresión del consumidor, convertida en «el id si son de 8 a 20 dígitos, o ''». */
const idSeguro = (interior) => `${ID_ANTES}${interior}${ID_MEDIO}${interior}${ID_DESPUES}`;
const BASE_URL = `=${MARCADOR_URL}${RUTA}`;

/** La expresión del consumidor que lleva una URL canónica, o null si la URL no lo es. */
function interiorDeLaUrl(url) {
  const texto = String(url || '');
  if (!texto.startsWith(`${BASE_URL}{{ `) || !texto.endsWith(' }}')) return null;
  const id = texto.slice(BASE_URL.length + 3, -3);
  const largo = (id.length - ID_ANTES.length - ID_MEDIO.length - ID_DESPUES.length) / 2;
  if (!Number.isInteger(largo) || largo < 1) return null;
  const interior = id.slice(ID_ANTES.length, ID_ANTES.length + largo);
  return id === idSeguro(interior) && !/\{\{|\}\}/.test(interior) ? interior : null;
}

/** El interior de `={{ … }}`, o null si no es UNA sola expresión. */
function interiorDe(expresion) {
  const m = /^=\{\{([\s\S]+)\}\}$/.exec(String(expresion || ''));
  if (!m || /\{\{|\}\}/.test(m[1])) return null;
  return m[1].trim() || null;
}

const timeoutValido = (ms) => Number.isInteger(ms) && ms >= 500 && ms <= TIMEOUT_FICHA_MS;

function nodosDeLaFicha(interior, credencial, [x, y], timeoutMs) {
  return [
    {
      id: 'si-pedir-ficha', name: NODO_PREGUNTA, type: 'n8n-nodes-base.if', typeVersion: 2.2, position: [x, y],
      parameters: {
        conditions: {
          options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
          conditions: [{ id: 'c1', leftValue: `={{ ${idSeguro(interior)} !== '' }}`, rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }],
          combinator: 'and',
        },
        options: {},
      },
      notes: 'Solo con un id de anuncio por pedir se consulta la ficha al relé (modulo comun Flujos/src/modulos/campanas/).',
    },
    {
      id: 'ficha-del-anuncio', name: NODO_FICHA, type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, position: [x + 120, y + 140],
      credentials: { httpHeaderAuth: { id: '', name: credencial } }, onError: 'continueRegularOutput', alwaysOutputData: true, retryOnFail: false,
      parameters: {
        method: 'GET',
        url: `${BASE_URL}{{ ${idSeguro(interior)} }}`,
        authentication: 'genericCredentialType',
        genericAuthType: 'httpHeaderAuth',
        options: {
          timeout: timeoutMs,
          redirect: { redirect: { followRedirects: false } },
          response: { response: { fullResponse: true, neverError: true } },
        },
      },
      notes: 'GET de la ficha saneada del anuncio en el relé. Con 401, 404, 409, 429, 500 o tiempo agotado el turno sigue; sin reintento y sin seguir redirecciones.',
    },
  ];
}

export function injertarFichaDelAnuncio(flujo, opciones) {
  const o = opciones || {};
  const salida = o.salida === undefined ? 0 : o.salida;
  for (const n of NODOS_DE_LA_FICHA) if (por(flujo, n)) throw new Error(`ficha del anuncio: el flujo ya tiene «${n}»`);
  if (!o.antes || !por(flujo, o.antes)) throw new Error(`ficha del anuncio: el flujo no tiene «${o.antes}» (el nodo de antes)`);
  if (!o.despues || !por(flujo, o.despues)) throw new Error(`ficha del anuncio: el flujo no tiene «${o.despues}» (el nodo de después)`);
  const interior = interiorDe(o.expresionId);
  if (!interior) throw new Error('ficha del anuncio: expresionId tiene que ser una sola expresión de n8n «={{ … }}»');
  if (!credencialValida(o.credencial)) throw new Error(`ficha del anuncio: la credencial tiene que llamarse «${PREFIJO_CREDENCIAL}<alias>»`);
  if (!Array.isArray(o.posicion) || o.posicion.length !== 2 || !o.posicion.every(Number.isFinite)) throw new Error('ficha del anuncio: falta posicion [x, y]');
  const timeoutMs = o.timeoutMs === undefined ? TIMEOUT_FICHA_MS : o.timeoutMs;
  if (!timeoutValido(timeoutMs)) throw new Error(`ficha del anuncio: timeoutMs tiene que ser un entero de 500 a ${TIMEOUT_FICHA_MS}`);

  const copia = structuredClone(flujo);
  const lista = (((copia.connections || {})[o.antes] || {}).main || [])[salida] || [];
  const i = lista.findIndex((e) => e.node === o.despues);
  if (i < 0) throw new Error(`ficha del anuncio: no existe la conexión «${o.antes}» (salida ${salida}) → «${o.despues}»`);
  const destino = lista[i];
  lista[i] = enlace(NODO_PREGUNTA);
  copia.nodes.push(...nodosDeLaFicha(interior, o.credencial, o.posicion, timeoutMs));
  copia.connections[NODO_PREGUNTA] = { main: [[enlace(NODO_FICHA)], [enlace(o.despues, destino.index)]] };
  copia.connections[NODO_FICHA] = { main: [[enlace(o.despues, destino.index)]] };
  return copia;
}

const sinIds = (nodo) => {
  const n = structuredClone(nodo);
  delete n.id;
  if (n.credentials?.httpHeaderAuth) delete n.credentials.httpHeaderAuth.id;
  return n;
};
/** Las claves (y las de `parameters`) en las que dos nodos difieren. */
function diferencias(real, canonico) {
  const claves = (a, b) => [...new Set([...Object.keys(a || {}), ...Object.keys(b || {})])].filter((k) => !isDeepStrictEqual(a?.[k], b?.[k]));
  return claves(real, canonico).flatMap((k) => (k === 'parameters' ? claves(real[k], canonico[k]).map((x) => `parameters.${x}`) : [k]));
}
const posicionValida = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);

/** Lo que le sobra o le falta a la lectura de la ficha en un flujo armado. Vacío si está bien o si el flujo no la tiene. No lanza. */
export function hallazgosDeLaFicha(flujo, opciones) {
  const timeoutMs = opciones?.timeoutMs === undefined ? TIMEOUT_FICHA_MS : opciones.timeoutMs;
  const h = [];
  const nodos = nodosDe(flujo).filter((n) => n && typeof n === 'object');
  const falla = (nombre, texto) => h.push(`ficha del anuncio: «${nombre}» ${texto}`);
  for (const n of nodos) {
    if (n.name !== NODO_FICHA && String(n.parameters?.url || '').includes(RUTA_SIN_BARRA)) {
      falla(n.name, `usa una URL con «${RUTA_SIN_BARRA}» (solo «${NODO_FICHA}» lee anuncios)`);
    }
  }
  const [pregunta, http] = NODOS_DE_LA_FICHA.map((nombre) => {
    const iguales = nodos.filter((n) => n.name === nombre);
    if (iguales.length > 1) falla(nombre, 'está repetido: el nombre tiene que ser único');
    return iguales[0];
  });
  if (!pregunta && !http) return h;
  if (!pregunta) falla(NODO_FICHA, `está sin «${NODO_PREGUNTA}» (van los dos o ninguno)`);
  if (!http) falla(NODO_PREGUNTA, `está sin «${NODO_FICHA}» (van los dos o ninguno)`);
  if (!pregunta || !http) return h;

  // pregunta (sí) → ficha; pregunta (no) y ficha → el mismo único destino.
  const salidas = flujo.connections?.[NODO_PREGUNTA];
  const destino = salidas?.main?.[1]?.[0];
  if (!destino || NODOS_DE_LA_FICHA.includes(destino.node)
    || !isDeepStrictEqual(salidas, { main: [[enlace(NODO_FICHA)], [destino]] })
    || !isDeepStrictEqual(flujo.connections?.[NODO_FICHA], { main: [[destino]] })) {
    falla(NODO_PREGUNTA, `tiene que ir por «sí» a «${NODO_FICHA}», y por «no» y desde «${NODO_FICHA}» a un mismo destino, sin otras salidas`);
  }

  // Los dos nodos, completos, contra los que arma el injerto con su misma expresión, credencial y posición.
  const interior = interiorDeLaUrl(http.parameters?.url);
  if (interior === null) {
    falla(NODO_FICHA, `tiene que tener la URL canónica «${BASE_URL}{{ … }}», sin nada más`);
    return h;
  }
  const nombreCredencial = http.credentials?.httpHeaderAuth?.name;
  const canonicos = nodosDeLaFicha(interior, nombreCredencial, [0, 0], timeoutMs);
  if (!credencialValida(nombreCredencial)) {
    falla(NODO_FICHA, `tiene que usar una credencial httpHeaderAuth llamada «${PREFIJO_CREDENCIAL}<alias>»`);
    canonicos[1].credentials = http.credentials;
  }
  [pregunta, http].forEach((real, i) => {
    if (posicionValida(real.position)) canonicos[i].position = real.position;
    const distintas = diferencias(sinIds(real), sinIds(canonicos[i]));
    if (distintas.length) falla(real.name, `no es el nodo canónico (difiere: ${distintas.join(', ')})`);
  });
  return h;
}
