/** El cuerpo que «Reportar mensaje (entrante)» manda a la ingesta, evaluado desde el JSON versionado de un flujo sin agente. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { sinComentarios } from '../../../Flujos/src/core/sin-agente/sin-comentarios.mjs';
import { leerFlujo, nodo, type Flujo, type J } from './flujo';

/** Los flujos cuyo reporte lleva la protección de la conversación (producción y prueba). */
export const FLUJOS_CON_PROTECCION: readonly string[] = ['casa-bermejo', 'walisuma', 'shady-curi']
  .flatMap((c) => [`clientes/${c}/${c}.json`, `clientes/${c}/${c}.prueba.json`]);

export const expresionDelEntrante = (f: Flujo): string => String(nodo(f, 'Reportar mensaje (entrante)').parameters['jsonBody']);

/** Evalúa la expresión con la salida de «Normalizar entrada» (`normalizada`, sobre un texto común). */
export function cuerpoDelEntrante(archivo: string, normalizada: J): J {
  const m = /^=\{\{([\s\S]*)\}\}$/.exec(expresionDelEntrante(leerFlujo(archivo)).trim());
  if (!m) throw new Error(`${archivo}: el reporte del entrante no es una expresión simple`);
  const json = { from: '59170000000', tipo: 'text', texto: 'hola', textoReporte: 'hola', mensajeId: 'wamid.PRUEBA', ...normalizada };
  const $ = (nombre: string) => {
    if (nombre !== 'Normalizar entrada') throw new Error(`referencia inesperada: ${nombre}`);
    return { first: () => ({ json }) };
  };
  return JSON.parse((vm.compileFunction(`return (${m[1]});`, ['$']) as (r: unknown) => string)($)) as J;
}

const CAMPO = ', riesgo: t.riesgoEscrito === true ? true : undefined }); })() }}';
const PIEZA = readFileSync(join(import.meta.dirname, '../../../Flujos/src/core/conversacion/proteccion-de-conversacion.js'), 'utf8').trimEnd();
/** Un flujo puede armarse sin los comentarios de sus fuentes (`sin-comentarios.mjs`): el mismo cambio se deshace en las dos formas. De un tramo suelto, que no es un programa, se quitan sus líneas de comentario y el del final. */
const tramoSinComentarios = (t: string): string => t.split('\n').filter((l) => !/^\s*\/\//.test(l)).map((l) => l.replace(/\s+\/\/ .*$/, '')).join('\n');
const enLasDosFormas = (pares: readonly (readonly [string, string])[]): (readonly [string, string])[] => pares.flatMap(([hoy, antes]) => {
  const limpio = tramoSinComentarios(hoy);
  return limpio === hoy ? [[hoy, antes] as const] : [[hoy, antes] as const, [limpio, tramoSinComentarios(antes)] as const];
});
/** Lo que suma la pieza a los nodos, texto exacto → lo que había. Un texto que no esté tal cual no se deshace, y la huella lo delata. */
const PIEZA_SIN_COMENTARIOS = sinComentarios(PIEZA).trimEnd();
const PIEZA_APAGADA: readonly (readonly [string, string])[] = [
  [PIEZA + '\n\n', ''],
  [PIEZA_SIN_COMENTARIOS + '\n\n', ''],
  // «Decidir turno» de un armador que deja en el nodo solo lo que usa: la misma pieza, sin su última parte (la lectura de un texto entero).
  [PIEZA.slice(0, PIEZA.indexOf('/** El texto o el pie, entero')).trimEnd() + '\n\n', ''],
  [sinComentarios(PIEZA.slice(0, PIEZA.indexOf('/** El texto o el pie, entero'))).trimEnd() + '\n\n', ''],
  ...enLasDosFormas([[[
    '    // Protección de la conversación (28/12/2026): apagada salvo `true` exacto en los datos del comercio.',
    '    get protegeConversacion() { return leer(\'protegeConversacion\') === true; },',
    '',
  ].join('\n'), ''],
  [[
    '  // Protección de la conversación, en todo el texto o el pie: el reporte del entrante lleva `no_contactar`, sin un reporte aparte.',
    '  // La pieza común (`ptg`) corre SOLO con `ficha.protegeConversacion: true`.',
    '  riesgoEscrito: CN_TENANT.esRiesgo(CN_TENANT.norm([texto, pie].join(\' \'))) || (CN_TENANT.protegeConversacion === true && (ptgProtege(texto) || ptgSeguraEnMensaje(msg))),',
  ].join('\n'), [
    '  // Violencia o miedo en el texto o en el pie de foto: el reporte del entrante lleva `no_contactar` (así no hace falta un reporte aparte que cree un mensaje de más).',
    '  riesgoEscrito: CN_TENANT.esRiesgo(CN_TENANT.norm([texto, pie].join(\' \'))),',
  ].join('\n')]]),
];

/** Las líneas de los nodos que cambió el turno protegido (`turno-protegido.js`): lo de hoy → lo que había. */
const TURNO_APAGADO: readonly (readonly [string, string])[] = enLasDosFormas([
  [[
    '    // `protegidaMs` y `protegidaAvisoMs` (`core/conversacion/turno-protegido.js`) existen solo si se escribieron: sin ellos la ficha es la de siempre.',
    '    fichaVigente: (e, ahoraMs) => {',
    '      const f = fichaVigente(e, ahoraMs);',
    "      for (const k of ['protegidaMs', 'protegidaAvisoMs']) {",
    '        const ms = Number(e && e[k]) || 0;',
    '        if (ms > 0 && ahoraMs - ms <= FV_OLVIDO_MS) f[k] = ms;',
    '      }',
    '      return f;',
    '    },',
  ].join('\n'), '    fichaVigente: fichaVigente,'],
  ['tprDecision(CN_TENANT, cnPrimero, c.ficha, c.ahora) || ', ''],
  ['  Object.assign(item, tprItem(d));   // el reporte se lo dice al servidor en esta vuelta (`reporte-protegido.mjs`)\n', ''],
  ['Object.assign(item, tprItem(d)); ', ''],
  ['    // Turno protegido (`turno-protegido.js`): su mensaje fijo; la marca queda aunque el envío falle.\n', ''],
  ["tipoDePlan === 'proteger' ? conRecepcion(tprMensaje(d, usted, salio === true, ahora, nuevos)) : ", ''],
  ["tipoDePlan !== 'proteger' && enlaceCat", 'enlaceCat'],
  ["'bloqueado', 'proteger']", "'bloqueado']"],
]);
const PROTEGER = /  \} else if \(tipoDePlan === 'proteger'\) \{[^\n]*\n(?:    [^\n]*\n)*(?=  \} else if \(tipoDePlan !== 'nada'\))/;
const SALIR = /const salir = \(plan, extra\) => tprSalida\((\[\{ json: [^\n]*?\}\])(?:,\n  | , |, )\{ tenant: CN_TENANT[^\n]*\);/;
const TURNO = readFileSync(join(import.meta.dirname, '../../../Flujos/src/core/conversacion/turno-protegido.js'), 'utf8');
const FUENTES_DEL_TURNO = [TURNO, sinComentarios(TURNO)].map((t) => t.split('\n'));
/** Quita la pieza `tpr` (entera o ya podada): desde su encabezado, mientras cada línea sea de la fuente. */
function sinPiezaDelTurno(js: string): string {
  const l = js.split('\n');
  const fuente = FUENTES_DEL_TURNO.find((f) => l.includes(f[0]!));
  if (!fuente) return js;
  const i = l.indexOf(fuente[0]!);
  const deLaFuente = new Set(fuente);
  let j = i;
  while (j < l.length && deLaFuente.has(l[j]!)) j += 1;
  return [...l.slice(0, i), ...l.slice(j)].join('\n');
}
const sinTurnoProtegido = (js: string): string => TURNO_APAGADO.reduce((t, [hoy, antes]) => t.split(hoy).join(antes), sinPiezaDelTurno(js))
  .replace(PROTEGER, '').replace(SALIR, 'const salir = (plan, extra) => $1;');
/** Las tres expresiones de la cadena de envío, sin lo que les suma `reporte-protegido.mjs`. */
function sinReporteProtegido(c: Flujo): void {
  for (const nombre of ['¿Reportar? (saliente)', '¿Meta aceptó?']) {
    const n = c.nodes.find((x) => x.name === nombre);
    const cond = ((n?.parameters as J | undefined)?.['conditions'] as { conditions: J[] } | undefined)?.conditions[0];
    const m = /^=\{\{ \(([\s\S]*)\) \|\| \(\$\('Armar mensajes'\)\.first\(\)\.json\.reportar === true && !!\$\('Armar mensajes'\)\.first\(\)\.json\.protegido\) \}\}$/.exec(String(cond?.['leftValue']));
    if (cond && m) cond['leftValue'] = `={{ ${m[1]} }}`;
  }
  const r = c.nodes.find((x) => x.name === 'Reportar mensaje (saliente)')?.parameters as J | undefined;
  const m = /^=\{\{ \(\(m, cuerpo, aceptado\) => !m\.protegido \? cuerpo : [\s\S]*?\)\)\(\$\('Armar mensajes'\)\.first\(\)\.json, ([\s\S]*), !!\(\$json && !\$json\.error && \([\s\S]*\)\)\) \}\}$/.exec(String(r?.['jsonBody']));
  if (r && m) r['jsonBody'] = `={{ ${m[1]} }}`;
}

/**
 * Para las paridades con una copia congelada anterior al 28/12/2026: deshace SOLO lo que ese cambio suma (el campo `riesgo` al final del cuerpo y
 * `settings.errorWorkflow` con su marcador exacto), y la protección de la conversación, apagada: la pieza, el turno protegido y su reporte. Si alguno falta o tiene otra forma, queda como está y la paridad lo delata. No muta el flujo.
 */
export function sinProteccionNiAlerta(f: Flujo): Flujo {
  const c = JSON.parse(JSON.stringify(f)) as Flujo;
  const p = nodo(c, 'Reportar mensaje (entrante)').parameters as J;
  const cuerpo = String(p['jsonBody']);
  if (cuerpo.endsWith(CAMPO)) p['jsonBody'] = `${cuerpo.slice(0, -CAMPO.length)} }); })() }}`;
  for (const n of c.nodes) {
    const q = n.parameters as J;
    if (typeof q['jsCode'] === 'string') q['jsCode'] = PIEZA_APAGADA.reduce((js, [hoy, antes]) => js.split(hoy).join(antes), sinTurnoProtegido(q['jsCode'] as string));
  }
  sinReporteProtegido(c);
  const s = c.settings as J;
  if (s['errorWorkflow'] === 'REEMPLAZAR_ID_ERROR_WORKFLOW') delete s['errorWorkflow'];
  return c;
}

/**
 * Corre el «Normalizar entrada» del JSON versionado con un mensaje de WhatsApp. `protege`: el dato `ficha.protegeConversacion` que se le pone a la
 * «Config base» (sin él, la configuración versionada tal cual). `codigo`: otro código para el mismo nodo (para comparar).
 */
export function normalizarCon(archivo: string, mensaje: J, opciones: { protege?: unknown; codigo?: string } = {}): J | null {
  const f = leerFlujo(archivo);
  const base: J = {};
  for (const a of ((nodo(f, 'Config base').parameters as J)['assignments'] as { assignments: { name: string; value: unknown }[] }).assignments) base[a.name] = a.value;
  if ('protege' in opciones) base['ficha'] = JSON.stringify({ ...(JSON.parse(String(base['ficha'])) as J), protegeConversacion: opciones.protege });
  const salidas: Record<string, J> = {
    'Config base': base,
    'Config del negocio': { prefijosPermitidos: '591' },
    'Carga de entrada': {
      messages: [{ from: '59170000000', id: 'wamid.PRUEBA', timestamp: '1798000000', ...mensaje }], contacts: [{ profile: { name: 'Persona de Prueba' } }],
      phoneNumberId: 'linea-de-prueba', ahoraMs: 1_798_000_000_000,
    },
  };
  const $ = (nombre: string) => {
    if (!(nombre in salidas)) throw new Error(`el nodo no corrió: ${nombre}`);
    return { isExecuted: true, first: () => ({ json: salidas[nombre] }), all: () => [{ json: salidas[nombre] }] };
  };
  const js = opciones.codigo ?? String(nodo(f, 'Normalizar entrada').parameters['jsCode']);
  const correr = vm.compileFunction(js, ['$', '$getWorkflowStaticData']) as (a: unknown, b: unknown) => { json: J }[];
  return correr($, () => ({}))[0]?.json ?? null;
}
