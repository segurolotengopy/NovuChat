/**
 * =============================================================================
 * modelo.mjs — el proveedor del modelo de la conversación (Gemini o Claude), común a todo flujo con llamada HTTP al modelo
 * =============================================================================
 *
 *   import { esModeloClaude, injertarModeloClaude, hallazgosDelModelo, FUENTE_PROVEEDOR } from '<ruta>/core/modelo/modelo.mjs';
 *
 * Plan técnico del 14/12/2026 (`Analisis/39`, fila de Haiku 5.5). El proveedor se elige AL CONSTRUIR el flujo, según el dato `modelo` del tenant:
 *   - `gemini-*`: el flujo queda como siempre, byte a byte (esta pieza no corre).
 *   - `claude-*`: cada llamada al modelo suma DOS nodos. Por cada llamada («Llamar al modelo», «Reintentar el modelo»):
 *
 *        <nodo que la antecede> ─→ Preparar pedido (<llamada>) ─→ <llamada> (Anthropic) ─→ <llamada>
 *                                  (Code: arma el pedido)          (HTTP, api.anthropic.com)   (Code: respuesta con la forma de Gemini)
 *
 *     El Code final CONSERVA el nombre del nodo original: las referencias por nombre (`$('Llamar al modelo')`) y el código de después no cambian.
 *     Costo: +2 nodos por llamada (+4 en el chat); 0 mensajes por conversación.
 *
 * El código de los dos Code sale de `proveedor.js` tal cual (una prueba lo compara byte a byte). Sin globales de Node.
 *
 * CREDENCIAL: tipo `anthropicApi`, siempre por NOMBRE («Anthropic NovuChat»). Ojo: `authenticate` de esa credencial solo fija `x-api-key` (la versión de la API
 * `anthropic-version` está solo en su `test`), así que el nodo HTTP manda `anthropic-version` como cabecera propia.
 * GUARDIA: la clave de un proveedor nunca sale hacia el anfitrión del otro (`hallazgosDelModelo`).
 * Imágenes, audio y comprobante siguen en Gemini (no pasan por estos nodos).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));

export const FUENTE_PROVEEDOR = readFileSync(join(AQUI, 'proveedor.js'), 'utf8').trimEnd();
/** El corte del sistema en dos bloques (solo con la opción `corte`: venta digital). */
export const FUENTE_SISTEMA_EN_DOS = readFileSync(join(AQUI, 'sistema-en-dos.js'), 'utf8').trimEnd();
export const ANFITRION_ANTHROPIC = 'api.anthropic.com';
export const ANFITRION_GEMINI = 'generativelanguage.googleapis.com';
export const URL_ANTHROPIC = `https://${ANFITRION_ANTHROPIC}/v1/messages`;
export const VERSION_ANTHROPIC = '2023-06-01';
export const TIPO_CREDENCIAL_ANTHROPIC = 'anthropicApi';
export const TIPO_CREDENCIAL_GEMINI = 'googlePalmApi';
export const CREDENCIAL_ANTHROPIC = 'Anthropic NovuChat';
/** Las llamadas al modelo de la conversación, con el campo del ítem donde el flujo deja su cuerpo, y el tiempo máximo que ya tenían. */
export const LLAMADAS_AL_MODELO = [
  { nodo: 'Llamar al modelo', campo: 'cuerpoModelo' },
  { nodo: 'Reintentar el modelo', campo: 'cuerpoReintento' },
];
export const ID_DE_MODELO_GEMINI = /^gemini-[a-z0-9][a-z0-9.-]{1,38}$/;
export const ID_DE_MODELO_CLAUDE = /^claude-[a-z0-9][a-z0-9.-]{1,38}$/;
/** El id de modelo de los datos de un tenant: Gemini o Claude. */
export const ID_DE_MODELO = /^(?:gemini|claude)-[a-z0-9][a-z0-9.-]{1,38}$/;

export const nombrePreparar = (nodo) => `Preparar pedido (${nodo})`;
export const nombreAnthropic = (nodo) => `${nodo} (Anthropic)`;
export const NODOS_DEL_MODELO_CLAUDE = LLAMADAS_AL_MODELO.flatMap((l) => [nombrePreparar(l.nodo), nombreAnthropic(l.nodo)]);
/** La llamada al modelo de los flujos de VENTA DIGITAL (armador común `modulos/venta-digital/construir-venta.mjs`, opción `modelo`). */
export const LLAMADA_DE_VENTA = { nodo: 'Conversar con el modelo', campo: 'cuerpoModelo' };
/** Todas las llamadas que la cadena de Claude puede reemplazar (las del chat y la de la venta digital): las reconoce `esNodoModeloAnthropic`. */
export const TODAS_LAS_LLAMADAS = [...LLAMADAS_AL_MODELO, LLAMADA_DE_VENTA];
/** Las llamadas HTTP del control de respaldo (`control-de-respaldo.mjs`): tampoco entregan mensajes. */
export const NODOS_HTTP_DEL_CONTROL = ['Revisar respuesta', 'Rehacer respuesta', 'Revisar segunda respuesta'].map(nombreAnthropic);
/** La consulta de clasificación de la protección de la conversación (`core/conversacion/revision-de-texto.mjs`); solo existe en un flujo que la enciende. */
export const NODO_REVISAR_TEXTO = nombreAnthropic('Revisar texto');
const nodosDeLaCadena = (llamadas) => llamadas.flatMap((l) => [nombrePreparar(l.nodo), nombreAnthropic(l.nodo)]);

/**
 * ¿Es este nodo la llamada al modelo de Anthropic? Es un POST a `…/v1/messages` que NO entrega ningún mensaje al cliente (pide una respuesta al modelo), pero el nombre de la ruta
 * coincide con el de Graph y las guardias de entrega (`core/entregas.test.ts`) lo tomarían por un envío. Se reconoce por NOMBRE, TIPO, MÉTODO y URL EXACTA: un envío a Graph, o
 * cualquier otra URL, con ese nombre sigue siendo un envío. Su fallo no queda tragado: el Code siguiente (con el nombre del nodo original) lo lee y toma el camino de respaldo.
 */
export function esNodoModeloAnthropic(n) {
  const p = (n && n.parameters) || {};
  return !!n && n.type === 'n8n-nodes-base.httpRequest' && (TODAS_LAS_LLAMADAS.some((l) => n.name === nombreAnthropic(l.nodo)) || NODOS_HTTP_DEL_CONTROL.includes(n.name) || n.name === NODO_REVISAR_TEXTO)
    && String(p.method || '').toUpperCase() === 'POST' && p.url === URL_ANTHROPIC;
}
export const esModeloClaude = (modelo) => ID_DE_MODELO_CLAUDE.test(String(modelo || ''));
export const esModeloGemini = (modelo) => ID_DE_MODELO_GEMINI.test(String(modelo || ''));

const enlace = (a, indice = 0) => ({ node: a, type: 'main', index: indice });
const nodosDe = (f) => (Array.isArray(f && f.nodes) ? f.nodes : []);
const por = (f, nombre) => nodosDe(f).find((n) => n.name === nombre);

/**
 * El Code que arma el pedido: toma el cuerpo con forma de Gemini del ítem y deja `pedidoModelo`.
 * `opciones` (las dos APAGADAS por omisión: sin ellas el código es byte a byte el del chat):
 *   modelo: id `claude-*` FIJO en el código (la venta digital lleva en el ítem el id de Gemini de «Config base», que sigue sirviendo a la lectura de imágenes);
 *   corte:  el texto donde termina el bloque ESTABLE del sistema (`sistema-en-dos.js`): solo ese bloque lleva `cache_control`.
 */
export function codigoDePreparar(campo, opciones = {}) {
  const { modelo, corte } = opciones || {};
  if (!modelo && !corte) {
    return [
      FUENTE_PROVEEDOR,
      `const md = $input.first().json || {};`,
      `return [{ json: { pedidoModelo: mdPedido(md.${campo}, md.modelo) } }];`,
    ].join('\n');
  }
  if (modelo && !ID_DE_MODELO_CLAUDE.test(String(modelo))) throw new Error(`modelo: «${modelo}» no es un id de modelo de Claude (claude-…)`);
  if (corte !== undefined && (typeof corte !== 'string' || !/^[\n A-Za-zÁÉÍÓÚÑáéíóúñ:.-]{1,40}$/.test(corte))) throw new Error('modelo: «corte» tiene que ser un texto corto (letras, espacios, saltos de línea, «:», «.» o «-»)');
  return [
    FUENTE_PROVEEDOR,
    ...(corte ? [FUENTE_SISTEMA_EN_DOS] : []),
    `const md = $input.first().json || {};`,
    `const pedido = mdPedido(md.${campo}, ${modelo ? JSON.stringify(modelo) : 'md.modelo'});`,
    ...(corte ? [`mdSistemaEnDos(pedido, ${JSON.stringify(corte)});`] : []),
    `return [{ json: { pedidoModelo: pedido } }];`,
  ].join('\n');
}
/** El Code que normaliza la respuesta de Anthropic a la forma de Gemini. */
export const codigoDeRespuesta = () => [FUENTE_PROVEEDOR, `return [{ json: mdRespuesta($input.first().json) }];`].join('\n');

/** Los tres nodos que reemplazan a UNA llamada. `original` es el nodo HTTP de Gemini; `posicion` es la de ese nodo. */
export function nodosDeLaLlamada(llamada, posicion, opciones = {}) {
  const [x, y] = posicion;
  const timeout = Number(opciones.timeout) > 0 ? Number(opciones.timeout) : 20000;
  const nombre = llamada.nodo;
  const id = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return [
    {
      id: id(nombrePreparar(nombre)), name: nombrePreparar(nombre), type: 'n8n-nodes-base.code', typeVersion: 2, position: [x, y],
      parameters: { jsCode: codigoDePreparar(llamada.campo, { modelo: opciones.modelo, corte: opciones.corte }) },
      notes: `Arma el pedido a Anthropic (POST /v1/messages) desde el cuerpo con forma de Gemini del turno. Modulo comun Flujos/src/core/modelo/ (proveedor.js).`,
    },
    {
      id: id(nombreAnthropic(nombre)), name: nombreAnthropic(nombre), type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, position: [x + 60, y + 110],
      parameters: {
        method: 'POST', url: URL_ANTHROPIC,
        authentication: 'predefinedCredentialType', nodeCredentialType: TIPO_CREDENCIAL_ANTHROPIC,
        sendHeaders: true, headerParameters: { parameters: [{ name: 'anthropic-version', value: VERSION_ANTHROPIC }] },
        sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify($json.pedidoModelo) }}',
        options: { timeout },
      },
      credentials: { [TIPO_CREDENCIAL_ANTHROPIC]: { id: '', name: opciones.credencial || CREDENCIAL_ANTHROPIC } },
      onError: 'continueRegularOutput', alwaysOutputData: true,
      notes: `Llamada a Anthropic. Un fallo (429, 5xx, 529, red) sale como item con error y «${nombre}» lo devuelve como {error}: toma el respaldo de siempre. La credencial anthropicApi fija x-api-key; anthropic-version va como cabecera propia.`,
    },
    {
      id: id(nombre), name: nombre, type: 'n8n-nodes-base.code', typeVersion: 2, position: [x + 120, y],
      parameters: { jsCode: codigoDeRespuesta() },
      notes: 'Devuelve la respuesta de Anthropic con la forma de Gemini (candidates[0].content.parts[0].text) o {error}: el codigo de despues no cambia. Conserva el nombre del nodo original.',
    },
  ];
}

/**
 * Cambia las llamadas HTTP a Gemini del flujo por la cadena de Claude. Idempotente NO: si el flujo ya la tiene, lanza.
 * `opciones`: { llamadas (por defecto las dos del chat), credencial (por defecto «Anthropic NovuChat»), modelo y corte (ver `codigoDePreparar`),
 *              conservarReintentos (true: el nodo HTTP de Anthropic hereda `retryOnFail`, `maxTries` y `waitBetweenTries` del nodo de Gemini) }.
 * Sin `modelo`, `corte` ni `conservarReintentos` el resultado es byte a byte el de antes (el chat).
 */
export function injertarModeloClaude(flujo, opciones = {}) {
  const llamadas = opciones.llamadas || LLAMADAS_AL_MODELO;
  const con = flujo.connections || (flujo.connections = {});
  for (const l of llamadas) {
    const original = por(flujo, l.nodo);
    if (!original) throw new Error(`modelo: el flujo no tiene «${l.nodo}»`);
    if (original.type !== 'n8n-nodes-base.httpRequest' || !/^=?https:\/\/generativelanguage\.googleapis\.com\//.test(String((original.parameters || {}).url || ''))) {
      throw new Error(`modelo: «${l.nodo}» no es la llamada HTTP a Gemini (ya se cambió, o el flujo no es de los que la tienen)`);
    }
    if (por(flujo, nombrePreparar(l.nodo)) || por(flujo, nombreAnthropic(l.nodo))) throw new Error(`modelo: el flujo ya tiene la cadena de Claude de «${l.nodo}»`);
    const timeout = (original.parameters.options || {}).timeout;
    const nuevos = nodosDeLaLlamada(l, original.position, { timeout, credencial: opciones.credencial, modelo: opciones.modelo, corte: opciones.corte });
    // El Code final toma el lugar del original (mismo nombre, mismas salidas); los otros dos se agregan.
    const idx = flujo.nodes.indexOf(original);
    const [preparar, http, respuesta] = nuevos;
    if (original.onError) respuesta.onError = original.onError;
    if (opciones.conservarReintentos) for (const k of ['retryOnFail', 'maxTries', 'waitBetweenTries']) if (original[k] !== undefined) http[k] = original[k];
    flujo.nodes.splice(idx, 1, preparar, http, respuesta);
    // Lo que entraba al original ahora entra al Code que prepara el pedido.
    for (const salidas of Object.values(con)) for (const lista of (salidas.main || [])) for (const e of (lista || [])) if (e.node === l.nodo) e.node = preparar.name;
    con[preparar.name] = { main: [[enlace(http.name)]] };
    con[http.name] = { main: [[enlace(l.nodo)]] };
    // `con[l.nodo]` (las salidas del original) queda como estaba: ahora son las del Code final.
  }
  return flujo;
}

const hostDe = (url) => {
  const m = /^=?\s*https:\/\/([^/?#\s]*)/i.exec(String(url || ''));
  return m ? m[1].toLowerCase() : '';
};
const tiposDeCredencial = (n) => Object.keys((n && n.credentials) || {});

/**
 * La CLAVE DE UN PROVEEDOR NUNCA SALE HACIA EL ANFITRIÓN DEL OTRO: un nodo HTTP a api.anthropic.com solo puede usar `anthropicApi`; uno a generativelanguage solo `googlePalmApi`;
 * y un nodo con `anthropicApi` o `googlePalmApi` solo puede hablar con el suyo. Si el flujo trae la cadena de Claude, tiene que ser la canónica (nodos, conexiones, URL fija,
 * cabecera de versión, Continue on Fail). Vacío si está bien.
 * `opciones` (las mismas que se le pasaron a `injertarModeloClaude`): llamadas (por defecto las dos del chat), modelo y corte (el código esperado del Code que prepara)
 * y credencial (si viene, el NOMBRE exacto que tiene que llevar el nodo HTTP). Sin opciones, la guardia es la del chat.
 */
export function hallazgosDelModelo(flujo, opciones = {}) {
  const llamadas = (opciones && opciones.llamadas) || LLAMADAS_AL_MODELO;
  const codigo = { modelo: opciones && opciones.modelo, corte: opciones && opciones.corte };
  const h = [];
  const http = nodosDe(flujo).filter((n) => n.type === 'n8n-nodes-base.httpRequest');
  const propios = { [ANFITRION_ANTHROPIC]: TIPO_CREDENCIAL_ANTHROPIC, [ANFITRION_GEMINI]: TIPO_CREDENCIAL_GEMINI };
  for (const n of http) {
    const p = n.parameters || {};
    const host = hostDe(p.url);
    const tipos = [...tiposDeCredencial(n), ...(p.nodeCredentialType ? [String(p.nodeCredentialType)] : [])];
    for (const [anfitrion, tipo] of Object.entries(propios)) {
      if (host === anfitrion && tipos.some((t) => Object.values(propios).includes(t) && t !== tipo)) h.push(`modelo: «${n.name}» habla con ${anfitrion} con la credencial de otro proveedor (${tipos.join(', ')}): cada clave va solo a su anfitrión`);
      if (host !== anfitrion && tipos.includes(tipo)) h.push(`modelo: «${n.name}» usa la credencial ${tipo} hacia ${host || 'un destino sin anfitrión fijo'}: esa clave solo va a ${anfitrion}`);
    }
    if (host === ANFITRION_ANTHROPIC && String(p.url) !== URL_ANTHROPIC) h.push(`modelo: «${n.name}» tiene que llamar a ${URL_ANTHROPIC} (URL fija)`);
  }
  // La cadena de Claude: si hay una llamada a Anthropic, están las dos canónicas y completas.
  const conAnthropic = http.filter((n) => hostDe((n.parameters || {}).url) === ANFITRION_ANTHROPIC);
  if (!conAnthropic.length && !nodosDe(flujo).some((n) => nodosDeLaCadena(llamadas).includes(n.name))) return h;
  for (const l of llamadas) {
    const preparar = por(flujo, nombrePreparar(l.nodo));
    const llamada = por(flujo, nombreAnthropic(l.nodo));
    const final = por(flujo, l.nodo);
    if (!preparar || !llamada || !final) { h.push(`modelo: la cadena de Claude de «${l.nodo}» está incompleta (faltan «${nombrePreparar(l.nodo)}», «${nombreAnthropic(l.nodo)}» o «${l.nodo}»)`); continue; }
    if ((preparar.parameters || {}).jsCode !== codigoDePreparar(l.campo, codigo)) h.push(`modelo: «${preparar.name}» no es el nodo común (el código se INCLUYE de Flujos/src/core/modelo/proveedor.js, no se edita)`);
    if ((final.parameters || {}).jsCode !== codigoDeRespuesta() || final.type !== 'n8n-nodes-base.code') h.push(`modelo: «${final.name}» no es el nodo común de la respuesta (el código se INCLUYE de Flujos/src/core/modelo/proveedor.js, no se edita)`);
    const p = llamada.parameters || {};
    if (llamada.onError !== 'continueRegularOutput') h.push(`modelo: «${llamada.name}» tiene que llevar Continue on Fail (un fallo toma el respaldo)`);
    if (p.nodeCredentialType !== TIPO_CREDENCIAL_ANTHROPIC || p.authentication !== 'predefinedCredentialType') h.push(`modelo: «${llamada.name}» tiene que autenticar con la credencial ${TIPO_CREDENCIAL_ANTHROPIC} (predefinedCredentialType)`);
    const cred = (llamada.credentials || {})[TIPO_CREDENCIAL_ANTHROPIC];
    if (!cred || typeof cred.name !== 'string' || !cred.name || cred.id !== '' || tiposDeCredencial(llamada).length !== 1) h.push(`modelo: «${llamada.name}» tiene que llevar UNA credencial ${TIPO_CREDENCIAL_ANTHROPIC}, por nombre y con id vacío`);
    else if (opciones && opciones.credencial && cred.name !== opciones.credencial) h.push(`modelo: «${llamada.name}» usa una credencial ${TIPO_CREDENCIAL_ANTHROPIC} que no es la pedida`);
    const cab = ((p.headerParameters || {}).parameters || []).find((x) => x && String(x.name).toLowerCase() === 'anthropic-version');
    if (!cab || cab.value !== VERSION_ANTHROPIC) h.push(`modelo: «${llamada.name}» tiene que mandar la cabecera anthropic-version ${VERSION_ANTHROPIC}`);
    const sal = (a, b) => ((((flujo.connections || {})[a] || {}).main || [])[0] || []).map((x) => x.node).join('|') === b;
    if (!sal(preparar.name, llamada.name) || !sal(llamada.name, l.nodo)) h.push(`modelo: la cadena de «${l.nodo}» tiene que ser «${preparar.name}» → «${llamada.name}» → «${l.nodo}»`);
  }
  return h;
}

export const TIPO_LM_GEMINI = '@n8n/n8n-nodes-langchain.lmChatGoogleGemini';
export const TIPO_LM_ANTHROPIC = '@n8n/n8n-nodes-langchain.lmChatAnthropic';
export const TIPO_AGENTE = '@n8n/n8n-nodes-langchain.agent';
/** typeVersion de `lmChatAnthropic` en n8n 2.36.5 (npm @n8n/n8n-nodes-langchain@2.36.5, `defaultVersion` 1.5): `model` es un resourceLocator y las opciones no llevan temperatura. */
export const VERSION_LM_ANTHROPIC = 1.5;

/**
 * Flujos con AGENTE de n8n: cambia cada sub-nodo `lmChatGoogleGemini` conectado a un agente (`ai_languageModel`) por un `lmChatAnthropic` si `modelo` es `claude-*`.
 * El nodo nuevo conserva id, nombre, posición, reintentos y conexión; usa la credencial `anthropicApi` y NO lleva temperatura (los modelos nuevos de Claude la rechazan con 400).
 * Conserva el tope de tokens de salida de Gemini (`maxOutputTokens` -> `maxTokensToSample`). Con `gemini-*` (o sin modelo) devuelve el flujo SIN tocarlo. Los nodos
 * `googleGemini` de audio o imagen no se tocan: Claude no transcribe audio. Devuelve la cantidad de nodos cambiados en `flujo` (se muta); lanza si el modelo no es un id válido.
 */
export function injertarModeloDelAgente(flujo, modelo, opciones = {}) {
  if (modelo === undefined || modelo === null || esModeloGemini(modelo)) return 0;
  if (!esModeloClaude(modelo)) throw new Error(`modelo: «${modelo}» no es un id de modelo de Claude (claude-…) ni de Gemini (gemini-…)`);
  const credencial = opciones.credencial || CREDENCIAL_ANTHROPIC;
  const conAgente = new Set();
  for (const [origen, salidas] of Object.entries((flujo && flujo.connections) || {})) {
    for (const lista of ((salidas && salidas.ai_languageModel) || [])) {
      for (const e of (lista || [])) { const d = por(flujo, e.node); if (d && d.type === TIPO_AGENTE) conAgente.add(origen); }
    }
  }
  let cambiados = 0;
  for (const nombre of conAgente) {
    const n = por(flujo, nombre);
    if (!n || n.type !== TIPO_LM_GEMINI) continue;
    const tope = ((n.parameters || {}).options || {}).maxOutputTokens;
    const nuevo = {
      id: n.id, name: n.name, type: TIPO_LM_ANTHROPIC, typeVersion: VERSION_LM_ANTHROPIC, position: n.position,
      credentials: { [TIPO_CREDENCIAL_ANTHROPIC]: { id: '', name: credencial } },
      parameters: { model: { __rl: true, mode: 'id', value: modelo }, options: Number(tope) > 0 ? { maxTokensToSample: Number(tope) } : {} },
    };
    for (const k of ['retryOnFail', 'maxTries', 'waitBetweenTries', 'onError', 'alwaysOutputData', 'notes']) if (n[k] !== undefined) nuevo[k] = n[k];
    flujo.nodes.splice(flujo.nodes.indexOf(n), 1, nuevo);
    cambiados++;
  }
  return cambiados;
}
