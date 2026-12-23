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
 *  - SIN REINTENTO AUTOMÁTICO, 5 s de tope y sin seguir redirecciones.
 *  - LA URL lleva el marcador `REEMPLAZAR_URL_INTERNA_DEL_RELE` (el repositorio es público): la base real la repone la importación.
 *  - LA CREDENCIAL es la del relé del comercio (`httpHeaderAuth`, «AAB1 envío · <alias>»), por NOMBRE. El token de Meta nunca llega a n8n.
 *
 * `opciones` de `injertarFichaDelAnuncio`:
 *   antes, despues   nombres de los dos nodos entre los que se inserta (tienen que estar conectados)
 *   salida           salida de `antes` por la que se conectan (por defecto 0)
 *   expresionId      expresión de n8n `={{ … }}` que da el id a pedir o '' (tiene que leer por nombre de nodo)
 *   credencial       nombre de la credencial del relé
 *   posicion         [x, y] del primer nodo
 * Devuelve una COPIA del flujo con los dos nodos; el de entrada no se toca. Lanza si falta algo: no se arma a medias.
 */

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

/** El interior de `={{ … }}`, o null si no es UNA sola expresión. */
function interiorDe(expresion) {
  const m = /^=\{\{([\s\S]+)\}\}$/.exec(String(expresion || ''));
  if (!m || /\{\{|\}\}/.test(m[1])) return null;
  return m[1].trim() || null;
}

function nodosDeLaFicha(interior, credencial, [x, y]) {
  return [
    {
      id: 'si-pedir-ficha', name: NODO_PREGUNTA, type: 'n8n-nodes-base.if', typeVersion: 2.2, position: [x, y],
      parameters: {
        conditions: {
          options: { caseSensitive: true, leftValue: '', typeValidation: 'loose', version: 2 },
          conditions: [{ id: 'c1', leftValue: `={{ !!(${interior}) }}`, rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }],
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
        url: `=${MARCADOR_URL}${RUTA}{{ ${interior} }}`,
        authentication: 'genericCredentialType',
        genericAuthType: 'httpHeaderAuth',
        options: {
          timeout: TIMEOUT_FICHA_MS,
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

  const copia = structuredClone(flujo);
  const lista = (((copia.connections || {})[o.antes] || {}).main || [])[salida] || [];
  const i = lista.findIndex((e) => e.node === o.despues);
  if (i < 0) throw new Error(`ficha del anuncio: no existe la conexión «${o.antes}» (salida ${salida}) → «${o.despues}»`);
  const destino = lista[i];
  lista[i] = enlace(NODO_PREGUNTA);
  copia.nodes.push(...nodosDeLaFicha(interior, o.credencial, o.posicion));
  copia.connections[NODO_PREGUNTA] = { main: [[enlace(NODO_FICHA)], [enlace(o.despues, destino.index)]] };
  copia.connections[NODO_FICHA] = { main: [[enlace(o.despues, destino.index)]] };
  return copia;
}

/** Lo que le sobra o le falta a la lectura de la ficha en un flujo armado. Vacío si está bien o si el flujo no la tiene. */
export function hallazgosDeLaFicha(flujo) {
  const h = [];
  const pregunta = por(flujo, NODO_PREGUNTA);
  const http = por(flujo, NODO_FICHA);
  for (const n of nodosDe(flujo)) {
    if (n.name !== NODO_FICHA && String((n.parameters || {}).url || '').includes(RUTA_SIN_BARRA)) {
      h.push(`ficha del anuncio: «${n.name}» usa una URL con «${RUTA_SIN_BARRA}» (solo «${NODO_FICHA}» lee anuncios)`);
    }
  }
  if (!pregunta && !http) return h;
  if (!pregunta) h.push(`ficha del anuncio: está «${NODO_FICHA}» y falta «${NODO_PREGUNTA}» (van los dos o ninguno)`);
  if (!http) {
    h.push(`ficha del anuncio: está «${NODO_PREGUNTA}» y falta «${NODO_FICHA}» (van los dos o ninguno)`);
    return h;
  }
  const falla = (texto) => h.push(`ficha del anuncio: «${NODO_FICHA}» ${texto}`);
  const p = http.parameters || {};
  const opciones = p.options || {};
  if (p.method !== 'GET') falla('tiene que ser GET');
  const url = String(p.url || '');
  const base = `=${MARCADOR_URL}${RUTA}`;
  if (!url.startsWith(base) || interiorDe(`=${url.slice(base.length)}`) === null) falla(`tiene que tener la URL «${base}{{ una sola expresión }}», sin nada más`);
  if (p.sendBody || p.body !== undefined || p.jsonBody !== undefined || p.bodyParameters !== undefined) falla('no lleva cuerpo');
  if (p.sendQuery || p.queryParameters !== undefined || p.jsonQuery !== undefined) falla('no lleva parámetros de consulta (query)');
  if (!(Number.isFinite(opciones.timeout) && opciones.timeout > 0 && opciones.timeout <= TIMEOUT_FICHA_MS)) falla(`tiene que tener un tiempo máximo de ${TIMEOUT_FICHA_MS} ms o menos`);
  if ((((opciones.redirect || {}).redirect || {}).followRedirects) !== false) falla('no puede seguir redirecciones');
  if (http.retryOnFail) falla('no puede reintentar (retryOnFail)');
  if ((((opciones.response || {}).response || {}).neverError) !== true) falla('tiene que seguir ante un error HTTP (neverError): un 404 o un 429 no corta el turno');
  if (http.alwaysOutputData !== true) falla('tiene que entregar siempre un item (alwaysOutputData)');
  const credenciales = Object.keys(http.credentials || {});
  if (p.authentication !== 'genericCredentialType' || p.genericAuthType !== 'httpHeaderAuth' || credenciales.length !== 1 || credenciales[0] !== 'httpHeaderAuth'
    || !credencialValida(http.credentials.httpHeaderAuth.name)) {
    falla(`tiene que usar UNA credencial httpHeaderAuth llamada «${PREFIJO_CREDENCIAL}<alias>»`);
  }
  return h;
}
