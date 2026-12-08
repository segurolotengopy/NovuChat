/**
 * =============================================================================
 * receptor.mjs — la entrada verificada del receptor de clientes, como CAPACIDAD DEL ENSAMBLADOR (core)
 * =============================================================================
 *
 *   import { injertarReceptor, quitarReceptor, leerReceptorDeOrigen, NODOS_DEL_RECEPTOR } from '<ruta>/core/receptor/receptor.mjs';
 *
 * Reemplaza el nodo «WhatsApp Trigger» de un flujo por los 6 nodos de `entrada-del-receptor.plantilla.json` (la definición canónica; se LEEN por nombre y nunca se copian):
 * `Entrega del receptor`, `Verificar firma con el receptor`, `¿Firma válida?`, `Aceptar (200)`, `Rechazar (401)` y `Descartar repetidos`. Un WhatsApp Trigger con credenciales de AAB1
 * reescribe el webhook de toda la app (CLAUDE.md, prohibiciones 5 y 7): por eso el flujo entra por el receptor. Verificador interno, `wabaIdEsperado` fijo, SIN «Continue on Fail»,
 * repetidos descartados entre ejecuciones.
 *
 * LA CLAVE DEL MANIFIESTO (`Flujos/manifiestos/<flujo>.json`), junto a `codigo`, `indicador` y `rafaga`:
 *
 *   "receptor": {
 *     "quitar": "WhatsApp Trigger",                       // el disparador que se reemplaza (tiene que ser de tipo whatsAppTrigger)
 *     "destino": "¿Es un mensaje?",                       // el nodo que seguía al disparador; ahora sigue a «Descartar repetidos» (o al adaptador)
 *     "marcadorRuta": "REEMPLAZAR_RUTA_RECEPTOR_DEMO_B",  // ^REEMPLAZAR_RUTA_RECEPTOR_[A-Z0-9_]+$ y ÚNICO entre todos los manifiestos: la ruta es de la LÍNEA, no del comercio
 *     "wabaIdEsperado": "REEMPLAZAR_WABA_ID_DEMO_B", // fijo: de 6 a 25 dígitos o un marcador REEMPLAZAR_WABA_ID_<X>; nunca una expresión
 *     "urlVerificador": "REEMPLAZAR_URL_VERIFICADOR_RECEPTOR", // opcional; ese es el valor por defecto (el verificador solo se llama por la red interna)
 *     "adaptador": "Evento del receptor"                  // opcional: NOMBRE del nodo Code que entrega el evento con la forma del Trigger
 *   }
 *
 * EL ADAPTADOR. Un flujo nacido con el WhatsApp Trigger espera el evento de Meta en `$json` (`messages`, `contacts`, `metadata`, `statuses`). Con el receptor, lo que sale de
 * «Descartar repetidos» es el veredicto del verificador; el evento está en `$('Entrega del receptor').item.json.body.value`. Con `adaptador` se agrega UN nodo Code entre
 * «Descartar repetidos» y el destino. SU CÓDIGO NO VA AQUÍ: se declara en la clave `codigo` del manifiesto, como el de cualquier nodo
 * (`"Evento del receptor": "core/receptor/evento-como-trigger.js"`), para que ningún archivo de código se nombre en dos claves. Sin `adaptador`, el flujo ya lee el evento del
 * receptor en su propio nodo de carga (como los de venta digital) y «Descartar repetidos» va directo al destino.
 *
 * LA RUTA. `Entrega del receptor` lleva `path: <marcadorRuta>`; la URL de capacidad nunca se escribe en un archivo versionado. La repone `preparar-import.sh` desde la tabla local
 * (una fila por marcador) o, con `--valores-del-vivo`, desde el flujo vivo (`completar-marcadores-desde-vivo.mjs`). Quien necesite la URL completa: `scripts/url-de-entrada.sh`.
 *
 * IDEMPOTENTE. `quitarReceptor` saca los nodos de la entrada (y el disparador, si todavía está) y `injertarReceptor` los pone canónicos: el resultado no depende de si ya estaban.
 * Mensajes por conversación: no agrega ni quita.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
export const ORIGEN_DEL_RECEPTOR = join(AQUI, 'entrada-del-receptor.plantilla.json');

export const NODO_ENTREGA = 'Entrega del receptor';
export const NODO_VERIFICAR = 'Verificar firma con el receptor';
export const NODO_DESCARTAR = 'Descartar repetidos';
export const NODOS_DEL_RECEPTOR = [NODO_ENTREGA, NODO_VERIFICAR, '¿Firma válida?', 'Aceptar (200)', 'Rechazar (401)', NODO_DESCARTAR];
export const TIPO_TRIGGER_WHATSAPP = 'n8n-nodes-base.whatsAppTrigger';
export const URL_VERIFICADOR_POR_DEFECTO = 'REEMPLAZAR_URL_VERIFICADOR_RECEPTOR';
/** El marcador de la ruta de entrada: nunca un valor real. Las anclas van en UN grupo, sin alternancias sueltas. */
export const FORMA_DEL_MARCADOR_DE_RUTA = /^(?:REEMPLAZAR_RUTA_RECEPTOR_[A-Z0-9_]+)$/;
const FORMA_DE_WABA = /^(?:\d{6,25}|REEMPLAZAR_WABA_ID_[A-Z0-9_]+)$/;
const FORMA_DE_URL_VERIFICADOR = /^(?:REEMPLAZAR_URL_VERIFICADOR_[A-Z0-9_]+)$/;
const CLAVES = ['quitar', 'destino', 'marcadorRuta', 'wabaIdEsperado', 'urlVerificador', 'adaptador'];

const nodosDe = (flujo) => (Array.isArray(flujo && flujo.nodes) ? flujo.nodes : []);
const por = (flujo, nombre) => nodosDe(flujo).find((n) => n.name === nombre);
const copia = (x) => JSON.parse(JSON.stringify(x));
const enlace = (a) => ({ node: a, type: 'main', index: 0 });

/** Los 6 nodos y sus conexiones, tal como están en la plantilla común (con los marcadores `@@dato:…@@` sin sustituir). Solo lectura. */
export function leerReceptorDeOrigen(ruta = ORIGEN_DEL_RECEPTOR) {
  let texto;
  try { texto = readFileSync(ruta, 'utf8'); } catch { throw new Error('receptor: no existe el origen de la entrada del receptor (core/receptor/entrada-del-receptor.plantilla.json)'); }
  let o;
  try { o = JSON.parse(texto); } catch { throw new Error('receptor: el origen de la entrada del receptor no es un JSON válido'); }
  const nodes = NODOS_DEL_RECEPTOR.map((nombre) => {
    const hallados = nodosDe(o).filter((n) => n.name === nombre);
    if (hallados.length === 0) throw new Error(`receptor: el origen de la entrada del receptor no trae el nodo «${nombre}»`);
    if (hallados.length > 1) throw new Error(`receptor: el origen de la entrada del receptor trae el nodo «${nombre}» más de una vez`);
    return copia(hallados[0]);
  });
  const conexiones = {};
  for (const nombre of NODOS_DEL_RECEPTOR) if (nombre !== NODO_DESCARTAR && (o.connections || {})[nombre]) conexiones[nombre] = copia(o.connections[nombre]);
  return { nodes, conexiones };
}

/** Valida la clave `receptor` del manifiesto. Devuelve las opciones con sus valores por defecto. Lanza si algo no cumple. */
export function validarOpciones(opciones) {
  const o = opciones;
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('receptor: la clave `receptor` del manifiesto tiene que ser un objeto');
  for (const k of Object.keys(o)) if (!CLAVES.includes(k)) throw new Error(`receptor: clave desconocida «${k}» (válidas: ${CLAVES.join(', ')})`);
  for (const k of ['quitar', 'destino', 'marcadorRuta', 'wabaIdEsperado']) if (typeof o[k] !== 'string' || o[k] === '') throw new Error(`receptor: falta \`${k}\``);
  if (!FORMA_DEL_MARCADOR_DE_RUTA.test(o.marcadorRuta)) throw new Error('receptor: `marcadorRuta` tiene que ser un marcador REEMPLAZAR_RUTA_RECEPTOR_<ID> (nunca una ruta ni una URL reales)');
  if (!FORMA_DE_WABA.test(o.wabaIdEsperado)) throw new Error('receptor: `wabaIdEsperado` tiene que ser fijo: de 6 a 25 dígitos o un marcador REEMPLAZAR_WABA_ID_<X> (nunca una expresión)');
  const urlVerificador = o.urlVerificador === undefined ? URL_VERIFICADOR_POR_DEFECTO : o.urlVerificador;
  if (typeof urlVerificador !== 'string' || !FORMA_DE_URL_VERIFICADOR.test(urlVerificador)) throw new Error('receptor: `urlVerificador` tiene que ser un marcador REEMPLAZAR_URL_VERIFICADOR_<X> (el verificador solo se llama por la red interna y no se escribe aquí)');
  if (o.adaptador !== undefined && (typeof o.adaptador !== 'string' || o.adaptador === '' || NODOS_DEL_RECEPTOR.includes(o.adaptador))) throw new Error('receptor: `adaptador` tiene que ser el NOMBRE de un nodo propio (no uno de la entrada del receptor)');
  return { ...o, urlVerificador };
}

/** Los nodos de la entrada con los datos sustituidos y las guardias de la entrada aplicadas. */
function nodosConDatos(origen, o) {
  const sustituir = (nodo) => {
    let t = JSON.stringify(nodo);
    t = t.split('@@dato:receptor.ruta@@').join(o.marcadorRuta)
      .split('@@dato:receptor.urlVerificador@@').join(o.urlVerificador)
      .split('@@dato:receptor.wabaIdEsperado@@').join(o.wabaIdEsperado);
    if (/@@dato:/.test(t)) throw new Error(`receptor: el nodo «${nodo.name}» de la plantilla trae un marcador @@dato:…@@ que esta capacidad no sabe llenar`);
    return JSON.parse(t);
  };
  const nodos = origen.nodes.map(sustituir);
  const v = nodos.find((n) => n.name === NODO_VERIFICAR);
  if (v.onError !== undefined || v.continueOnFail !== undefined) throw new Error('receptor: «Verificar firma con el receptor» no puede llevar «Continue on Fail» ni `onError` (un 503 del verificador daría 401 y la entrega moriría en vez de reintentarse)');
  const cuerpo = String(((v.parameters || {}).jsonBody) || '');
  if (!new RegExp(`wabaIdEsperado: "${o.wabaIdEsperado}"`).test(cuerpo)) throw new Error('receptor: «Verificar firma con el receptor» tiene que llevar `wabaIdEsperado` FIJO entre comillas (nunca una expresión)');
  if (String((v.parameters || {}).url || '') !== o.urlVerificador) throw new Error('receptor: «Verificar firma con el receptor» no llama al verificador declarado');
  const d = nodos.find((n) => n.name === NODO_DESCARTAR);
  const p = d.parameters || {};
  if (p.operation !== 'removeItemsSeenInPreviousExecutions' || p.logic !== 'removeItemsWithAlreadySeenKeyValues') throw new Error('receptor: «Descartar repetidos» tiene que descartar entre ejecuciones (removeItemsSeenInPreviousExecutions)');
  const e = nodos.find((n) => n.name === NODO_ENTREGA);
  if (String((e.parameters || {}).path || '') !== o.marcadorRuta) throw new Error('receptor: «Entrega del receptor» tiene que llevar la ruta como el marcador declarado');
  for (const n of nodos) if (/(https?:\/\/|\/webhook(-test)?\/)/i.test(String(n.notes || ''))) throw new Error(`receptor: las notas de «${n.name}» mencionan una URL o la ruta de un webhook`);
  return nodos;
}

/** Quita la entrada del receptor (sus 6 nodos), el adaptador y el disparador `quitar` (si sigue), con sus conexiones. Idempotente. */
export function quitarReceptor(flujo, opciones) {
  const o = opciones || {};
  const fuera = new Set(NODOS_DEL_RECEPTOR);
  if (typeof o.adaptador === 'string' && o.adaptador) fuera.add(o.adaptador);
  const trigger = typeof o.quitar === 'string' ? por(flujo, o.quitar) : undefined;
  if (trigger) {
    if (trigger.type !== TIPO_TRIGGER_WHATSAPP) throw new Error(`receptor: «${o.quitar}» no es un WhatsApp Trigger (${trigger.type}): no se quita`);
    fuera.add(o.quitar);
  }
  flujo.nodes = nodosDe(flujo).filter((n) => !fuera.has(n.name));
  const con = flujo.connections || {};
  for (const nombre of fuera) delete con[nombre];
  for (const salidas of Object.values(con)) {
    for (const tipo of Object.keys(salidas)) salidas[tipo] = salidas[tipo].map((lista) => (lista || []).filter((x) => !fuera.has(x.node)));
  }
  return flujo;
}

/**
 * Reemplaza el disparador por la entrada del receptor. `origen` (para las pruebas) es lo que devuelve `leerReceptorDeOrigen`.
 * Devuelve el mismo flujo. Lanza si falta algo: no se arma a medias.
 */
export function injertarReceptor(flujo, opciones, origen = leerReceptorDeOrigen()) {
  const o = validarOpciones(opciones);
  if (!por(flujo, o.destino)) throw new Error(`receptor: el flujo no tiene el destino «${o.destino}»`);
  const trigger = por(flujo, o.quitar);
  const antes = trigger ? trigger : null;
  if (antes) {
    const siguientes = (((flujo.connections || {})[o.quitar] || {}).main || []).flat().map((x) => x.node);
    if (!siguientes.includes(o.destino)) throw new Error(`receptor: «${o.destino}» no es el nodo que seguía a «${o.quitar}» (seguía a: ${[...new Set(siguientes)].join(', ') || 'nada'})`);
  }
  const posicion = antes && Array.isArray(antes.position) ? copia(antes.position) : [-300, 300];
  quitarReceptor(flujo, o);
  for (const n of [...NODOS_DEL_RECEPTOR, ...(o.adaptador ? [o.adaptador] : [])]) if (por(flujo, n)) throw new Error(`receptor: el flujo ya tiene un nodo «${n}» que no es de la entrada del receptor`);
  const nodos = nodosConDatos(origen, o);
  const nuevos = [...nodos];
  if (o.adaptador) {
    // El código lo inyecta el ensamblador desde la clave `codigo` del manifiesto: aquí solo nace el nodo, con el cuerpo vacío.
    nuevos.push({
      id: 'evento-del-receptor', name: o.adaptador, type: 'n8n-nodes-base.code', typeVersion: 2, position: posicion, parameters: { jsCode: '' },
      notes: 'Entrega el evento de Meta (`body.value` de «Entrega del receptor») como `$json`, con la misma forma que daba el WhatsApp Trigger. Su código se declara en la clave `codigo` del manifiesto.',
    });
  }
  flujo.nodes = [...nuevos, ...nodosDe(flujo)];
  const con = flujo.connections || (flujo.connections = {});
  Object.assign(con, copia(origen.conexiones));
  const siguiente = o.adaptador ? o.adaptador : o.destino;
  con[NODO_DESCARTAR] = { main: [[enlace(siguiente)]] };
  if (o.adaptador) con[o.adaptador] = { main: [[enlace(o.destino)]] };
  if (nodosDe(flujo).some((n) => n.type === TIPO_TRIGGER_WHATSAPP)) throw new Error('receptor: el flujo sigue teniendo un nodo whatsAppTrigger (el manifiesto no nombra el correcto en `quitar`): la única entrada es el receptor');
  return flujo;
}
