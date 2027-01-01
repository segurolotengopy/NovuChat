/**
 * revision-de-texto.mjs — injerta la REVISIÓN DE TEXTO (`revision-de-texto.js`) en un flujo ya armado. Solo la llama el armador de un comercio con `ficha.protegeConversacion: true`;
 * sin ese dato no corre y el flujo no cambia (+0 nodos, 0 llamadas).
 *
 *   ¿Conversar con el modelo? — no → ¿Revisar el texto? — sí → Revisar texto (Anthropic) → Armar avisos
 *                                                       — no → Armar avisos
 *
 * Costo encendida: +2 nodos, 0 mensajes y una consulta de clasificación por cada texto que contesta el código. Un solo intento de `TIEMPO` ms: lo más que puede demorar el turno.
 */
import { readFileSync } from 'node:fs';
import { LLAMADA_DE_VENTA, NODO_REVISAR_TEXTO, nodosDeLaLlamada } from '../modelo/modelo.mjs';
import { ROTULOS } from './sin-comentarios.mjs';

const FUENTE = readFileSync(new URL('../conversacion/revision-de-texto.js', import.meta.url), 'utf8').trimEnd();
// La lectura de un texto entero, de la pieza común. Un armador que deja en el nodo solo lo que usa (`podar`) la quita, porque quien la usa es el código que se pega aquí.
const COMUN = readFileSync(new URL('../conversacion/proteccion-de-conversacion.js', import.meta.url), 'utf8').trimEnd();
const ENTERO = COMUN.slice(COMUN.indexOf('/** El texto o el pie, entero'));
const PREGUNTA = '¿Revisar el texto?';
const ANTES = '¿Conversar con el modelo?';
const DESPUES = 'Armar avisos';
const TIEMPO = 4000;
export const NODOS_DE_LA_REVISION = [PREGUNTA, NODO_REVISAR_TEXTO];
// Los rótulos son los que `sin-comentarios.mjs` conserva: una sola lista.
const INICIO = new RegExp(`^(?:const cqDocumentoConEnlace = |const cqTurno = |// (?:${ROTULOS.join('|')})\\b)`, 'm');
/** Cómo se envuelve el código de cada nodo: qué recibe y quién lo llama. */
const ENVOLTURAS = {
  'Decidir turno': ['()', 'rvtDecidir(rvtNodo, cnPrimero, cnMapaDeFichas)'],
  'Armar avisos': ['(cnPrimero)', 'rvtAvisos(rvtNodo, cnPrimero)'],
  // Sin `$('…')` literales: n8n precarga solo los nodos nombrados así, y estos códigos leen todos por nombre dinámico (`referencias.mjs`).
  'Armar mensajes': ['(cnPrimero)', 'rvtMensajes(rvtNodo, cnPrimero, cnMapaDeFichas, cnNodo)'],
};
// El reporte del entrante pide la marca: solo así contesta el servidor `proteccionMarcadaEn` y `proteccionLevantadaEn`. Un servidor que no conoce el campo lo ignora.
const REPORTE = 'Reportar mensaje (entrante)';
const CIERRE = ' }); })() }}';
const PIDE = ', proteccion: true' + CIERRE;
const a = (...nombres) => ({ main: nombres.map((n) => [{ node: n, type: 'main', index: 0 }]) });
export const protegeEnFicha = (ficha) => { try { return (typeof ficha === 'string' ? JSON.parse(ficha) : ficha || {}).protegeConversacion === true; } catch { return false; } };
const nodo = (flujo, nombre) => {
  const n = flujo.nodes.find((x) => x.name === nombre);
  if (!n) throw new Error(`revisión de texto: falta «${nombre}»`);
  return n;
};

/** `o`: { modelo (id `claude-*`), credencial }. Muta y devuelve `flujo`. */
export function injertarRevisionDeTexto(flujo, o) {
  if (!/^claude-[a-z0-9.-]+$/.test(String(o && o.modelo))) throw new Error('revisión de texto: falta el modelo de Claude');
  if (flujo.nodes.some((n) => NODOS_DE_LA_REVISION.includes(n.name))) throw new Error('revisión de texto: el flujo ya la tiene');
  const salidas = flujo.connections[ANTES].main;
  if (JSON.stringify(salidas[1]) !== JSON.stringify(a(DESPUES).main[0])) throw new Error(`revisión de texto: la salida «no» de «${ANTES}» no va a «${DESPUES}»`);
  const [x, y] = nodo(flujo, ANTES).position;
  const http = nodosDeLaLlamada(LLAMADA_DE_VENTA, [x, y], { timeout: TIEMPO, credencial: o.credencial, modelo: o.modelo })[1];
  http.parameters.jsonBody = `={{ JSON.stringify(Object.assign({ model: '${o.modelo}' }, $json.revision)) }}`;
  flujo.nodes.splice(flujo.nodes.indexOf(nodo(flujo, DESPUES)), 0,
    { id: 'revisar-el-texto', name: PREGUNTA, type: 'n8n-nodes-base.if', typeVersion: 2.2, position: [x + 120, y + 900],
      parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 }, conditions: [{ id: 'revision', leftValue: '={{ !!$json.revision }}', rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }], combinator: 'and' }, options: {} } },
    { ...http, id: 'revisar-texto-anthropic', name: NODO_REVISAR_TEXTO, position: [x + 240, y + 900], notes: 'Protección de la conversación: clasifica el texto que contesta el código. Un solo intento; si falla o tarda, el turno sigue igual, o se protege si la lista había dejado una duda.' });
  salidas[1] = a(PREGUNTA).main[0];
  flujo.connections[PREGUNTA] = a(NODO_REVISAR_TEXTO, DESPUES);
  flujo.connections[NODO_REVISAR_TEXTO] = a(DESPUES);
  const r = nodo(flujo, REPORTE).parameters;
  if (!r.jsonBody.endsWith(CIERRE) || r.jsonBody.endsWith(PIDE)) throw new Error(`revisión de texto: «${REPORTE}» no tiene la forma esperada`);
  r.jsonBody = r.jsonBody.slice(0, -CIERRE.length) + PIDE;
  for (const [nombre, [recibe, llamada]] of Object.entries(ENVOLTURAS)) {
    const p = nodo(flujo, nombre).parameters;
    const m = INICIO.exec(p.jsCode);
    if (!m) throw new Error(`revisión de texto: «${nombre}» no tiene la forma esperada`);
    const falta = nombre === 'Decidir turno' && !p.jsCode.includes('function ptgNiveles(') ? ENTERO + '\n' : '';
    p.jsCode = [p.jsCode.slice(0, m.index) + falta + FUENTE, `const rvtNodo = ${recibe} => {`, p.jsCode.slice(m.index).trimEnd(), '};', `return ${llamada};`, ''].join('\n');
  }
  return flujo;
}
/** Una copia sin los dos nodos ni lo que se le suma al reporte (los Code quedan envueltos): lo que miran las guardias de la cadena de Claude y el tope de nodos. */
export function sinRevisionDeTexto(flujo) {
  const f = structuredClone(flujo);
  f.nodes = f.nodes.filter((n) => !NODOS_DE_LA_REVISION.includes(n.name));
  for (const n of NODOS_DE_LA_REVISION) delete f.connections[n];
  const r = f.nodes.find((n) => n.name === REPORTE);
  if (r && String(r.parameters.jsonBody).endsWith(PIDE)) r.parameters.jsonBody = r.parameters.jsonBody.slice(0, -PIDE.length) + CIERRE;
  const salidas = (f.connections[ANTES] || {}).main;
  if (salidas && JSON.stringify(salidas[1]) === JSON.stringify(a(PREGUNTA).main[0])) salidas[1] = a(DESPUES).main[0];
  return f;
}
/** El interruptor y el flujo dicen lo mismo, y los nodos son los comunes, sin editar. Vacío si está bien. */
export function hallazgosDeLaRevision(flujo, o) {
  const base = flujo.nodes.find((n) => n.name === 'Config base');
  const ficha = ((((base || {}).parameters || {}).assignments || {}).assignments || []).find((x) => x.name === 'ficha');
  const encendida = protegeEnFicha((ficha || {}).value);
  const estan = flujo.nodes.filter((n) => NODOS_DE_LA_REVISION.includes(n.name));
  if (!encendida) return estan.length ? ['revisión de texto: el flujo la lleva y el comercio no la encendió'] : [];
  if (estan.length !== NODOS_DE_LA_REVISION.length) return ['revisión de texto: el comercio la encendió y al flujo le faltan sus nodos'];
  const limpio = sinRevisionDeTexto(flujo);
  const esperado = injertarRevisionDeTexto(limpio, o);
  const mirar = (f) => JSON.stringify([ANTES, ...NODOS_DE_LA_REVISION].map((n) => [n === ANTES ? 0 : f.nodes.filter((q) => q.name === n), f.connections[n]]));
  const h = mirar(flujo) === mirar(esperado) ? [] : ['revisión de texto: sus nodos no son los comunes o están mal conectados'];
  if (!nodo(flujo, REPORTE).parameters.jsonBody.endsWith(PIDE)) h.push(`revisión de texto: «${REPORTE}» no pide la marca`);
  for (const n of Object.keys(ENVOLTURAS)) if (nodo(flujo, n).parameters.jsCode.split('const rvtNodo = ').length !== 2) h.push(`revisión de texto: «${n}» no la lleva una sola vez`);
  return h;
}
