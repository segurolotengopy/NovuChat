/**
 * control-de-respaldo.mjs — injerta el CONTROL DE RESPALDO en la cadena de Claude de un flujo (Analisis/52, anexo F). APAGADO por omisión: sin el dato del comercio esta pieza no corre y el flujo no cambia. Peor tiempo de sus consultas: 45 s (revisión 2 × 8 s + 0,5 s, rehacer 12 s, segunda revisión 16,5 s).
 *
 *   … (Anthropic) → Respuesta del modelo → Revisar respuesta (Anthropic) → Decidir revisión → ¿Rehacer respuesta?
 *        no → Conversar con el modelo
 *        sí → Rehacer respuesta (Anthropic) → Preparar segunda revisión → Revisar segunda respuesta (Anthropic) → Conversar con el modelo
 *
 * «Conversar con el modelo» conserva su nombre y su forma: el código de después no cambia. Costo: +7 nodos, 0 mensajes, y de 1 a 3 llamadas más al modelo por turno conversado.
 */
import { readFileSync } from 'node:fs';
import { codigoDeRespuesta, CREDENCIAL_ANTHROPIC, FUENTE_PROVEEDOR, LLAMADA_DE_VENTA, nombreAnthropic, NODOS_HTTP_DEL_CONTROL, nodosDeLaLlamada } from './modelo.mjs';

export const FUENTE_RESPALDO = readFileSync(new URL('./control-de-respaldo.js', import.meta.url), 'utf8').trimEnd();
const FUENTE_SISTEMA = readFileSync(new URL('./control-de-respaldo-sistema.js', import.meta.url), 'utf8').trimEnd();
const FINAL = LLAMADA_DE_VENTA.nodo;
const LLAMADA = nombreAnthropic(FINAL);
const [REVISAR, REHACER, REVISAR_2] = NODOS_HTTP_DEL_CONTROL;
const [RESPUESTA, DECIDIR, PREGUNTA, SEGUNDA] = ['Respuesta del modelo', 'Decidir revisión', '¿Rehacer respuesta?', 'Preparar segunda revisión'];
export const NODOS_DEL_CONTROL = [RESPUESTA, REVISAR, DECIDIR, PREGUNTA, REHACER, SEGUNDA, REVISAR_2];
/** Cada consulta de revisión: 2 intentos de 8 s con 0,5 s de espera (reintento propio de n8n, también con `continueRegularOutput`). Agotados, el servicio está caído: pase con recepción. */
const TIEMPO_DE_REVISION = 8000;
const REINTENTO = { retryOnFail: true, maxTries: 2, waitBetweenTries: 500 };
const TIEMPO_DE_REHACER = 12000;

/** `o`: { modelo, credencial, reservados (con qué empiezan las líneas del contexto con datos del cliente), todoEnElSistema?, comprobacionPrevia?, introsDelPase? }.
 *  `todoEnElSistema: true`: el flujo pone los datos del turno en la instrucción de sistema (no en una parte aparte del último mensaje): `reservados` se filtra ahí (`control-de-respaldo-sistema.js`). Ausente, los nodos no cambian.
 *  `comprobacionPrevia: true`: la revisión compara cada afirmación antes de decidir y la garantía que el código comprobó viaja además como dato aparte; la respuesta va siempre entera. Ausente, el pedido de revisión es el de siempre.
 *  `introsDelPase: true`: si el mensaje anterior fue un pase escrito por el código (dato `derivacionIntros` de «Config base»), no viaja a la revisión. */
function nodosDelControl(flujo, o) {
  if (!Array.isArray(o.reservados) || o.reservados.length === 0 || o.reservados.some((x) => typeof x !== 'string' || x.trim().length < 5)) throw new Error('control de respaldo: faltan «reservados»');
  const [x, y] = flujo.nodes.find((n) => n.name === FINAL).position;
  const j = JSON.stringify;
  const id = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const codigo = (name, dx, lineas, notes) => ({ id: id(name), name, type: 'n8n-nodes-base.code', typeVersion: 2, position: [x + dx, y + 220], parameters: { jsCode: [FUENTE_PROVEEDOR, FUENTE_RESPALDO, ...lineas].join('\n') }, notes });
  const http = (name, dx, timeout) => ({ ...nodosDeLaLlamada(LLAMADA_DE_VENTA, [x, y], { timeout, credencial: o.credencial || CREDENCIAL_ANTHROPIC, modelo: o.modelo })[1], id: id(name), name, position: [x + dx, y + 330], notes: 'Control de respaldo: consulta a Anthropic. Si falla, el nodo siguiente decide (nunca corta el turno).' });
  const cuerpo = "const cuerpo = $('Decidir turno').first().json.cuerpoModelo;";
  const turno = o.todoEnElSistema === true
    ? `${FUENTE_SISTEMA}\nconst turno = rsDelTurno(rsRevisable(cuerpo, ${j(o.reservados)}), ${j(o.reservados)});`
    : `const turno = rsDelTurno(cuerpo, ${j(o.reservados)});`;
  const datosDelTurno = o.introsDelPase === true ? turno.replace(/rsDelTurno\((.*)\);$/, "rsSinPase(rsDelTurno($1), $('Config base').first().json.derivacionIntros);") : turno;
  const previa = o.comprobacionPrevia === true ? ['turno.comprobacionPrevia = true;'] : [];
  return {
    nuevos: [
      codigo(RESPUESTA, 0, [cuerpo, datosDelTurno, ...previa, `return [{ json: rsPrimera(mdRespuesta($input.first().json), turno, ${j(o.modelo)}, $input.first().json.stop_reason === 'max_tokens') }];`], 'La respuesta del modelo con la forma de siempre y el pedido de la revisión.'),
      { ...http(REVISAR, 60, TIEMPO_DE_REVISION), ...REINTENTO },
      codigo(DECIDIR, 120, [cuerpo, `const d = rsTrasPrimera($('${RESPUESTA}').first().json, $input.first().json, cuerpo);`, `return [{ json: { decision: d.decision, respuesta: d.respuesta, pedidoModelo: d.cuerpo ? mdPedido(d.cuerpo, ${j(o.modelo)}) : null } }];`], 'Sale, se vuelve a pedir una vez o, si el servicio de revisión cayó, sale la respuesta fija (pase con recepción).'),
      { id: id(PREGUNTA), name: PREGUNTA, type: 'n8n-nodes-base.if', typeVersion: 2.2, position: [x + 180, y + 220], parameters: { conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 }, conditions: [{ id: 'rehacer', leftValue: "={{ $json.decision === 'rehacer' }}", rightValue: true, operator: { type: 'boolean', operation: 'true', singleValue: true } }], combinator: 'and' }, options: {} } },
      http(REHACER, 240, TIEMPO_DE_REHACER),
      codigo(SEGUNDA, 300, [cuerpo, datosDelTurno, ...previa, `return [{ json: rsSegunda($('${RESPUESTA}').first().json, mdRespuesta($input.first().json), turno, ${j(o.modelo)}) }];`], 'La segunda respuesta (solo cambia el texto) y el pedido de su revisión.'),
      { ...http(REVISAR_2, 360, TIEMPO_DE_REVISION), ...REINTENTO },
    ],
    final: [FUENTE_RESPALDO, 'const e = $input.first().json || {};', "const primera = typeof e.decision === 'string';", `return [{ json: rsFinal(primera ? e : $('${DECIDIR}').first().json, primera ? null : $('${SEGUNDA}').first().json, e) }];`].join('\n'),
  };
}
const a = (...nombres) => ({ main: nombres.map((n) => [{ node: n, type: 'main', index: 0 }]) });
const CONEXIONES = { [LLAMADA]: a(RESPUESTA), [RESPUESTA]: a(REVISAR), [REVISAR]: a(DECIDIR), [DECIDIR]: a(PREGUNTA), [PREGUNTA]: a(REHACER, FINAL), [REHACER]: a(SEGUNDA), [SEGUNDA]: a(REVISAR_2), [REVISAR_2]: a(FINAL) };

/** Injerta el control sobre un flujo que YA tiene la cadena de Claude. Muta y devuelve `flujo`. */
export function injertarControlDeRespaldo(flujo, opciones) {
  const final = flujo.nodes.find((n) => n.name === FINAL);
  if (!final || !flujo.nodes.some((n) => n.name === LLAMADA)) throw new Error('control de respaldo: el flujo no tiene la cadena de Claude');
  if (flujo.nodes.some((n) => NODOS_DEL_CONTROL.includes(n.name))) throw new Error('control de respaldo: el flujo ya lo tiene');
  const { nuevos, final: codigoFinal } = nodosDelControl(flujo, opciones);
  flujo.nodes.splice(flujo.nodes.indexOf(final), 0, ...nuevos);
  final.parameters = { jsCode: codigoFinal };
  Object.assign(flujo.connections, structuredClone(CONEXIONES));
  return flujo;
}
/** El mismo flujo SIN el control (una copia): lo que revisa la guardia de la cadena de Claude. */
export function sinControlDeRespaldo(flujo) {
  const f = structuredClone(flujo);
  f.nodes = f.nodes.filter((n) => !NODOS_DEL_CONTROL.includes(n.name));
  for (const n of NODOS_DEL_CONTROL) delete f.connections[n];
  f.connections[LLAMADA] = a(FINAL);
  const final = f.nodes.find((n) => n.name === FINAL);
  if (final) final.parameters = { jsCode: codigoDeRespuesta() };
  return f;
}
/** El control tiene que ser el común, completo y sin editar: se compara con uno recién injertado. Vacío si está bien. */
export function hallazgosDelControl(flujo, opciones) {
  let esperado;
  try { esperado = injertarControlDeRespaldo(sinControlDeRespaldo(flujo), opciones); } catch (e) { return [String(e.message)]; }
  const h = [];
  for (const n of [...NODOS_DEL_CONTROL, FINAL, LLAMADA]) {
    const buscar = (f) => JSON.stringify([f.nodes.filter((q) => q.name === n), n === FINAL ? 0 : f.connections[n]]);
    if (buscar(flujo) !== buscar(esperado)) h.push(`control de respaldo: «${n}» no es el nodo común o está mal conectado`);
  }
  return h;
}
