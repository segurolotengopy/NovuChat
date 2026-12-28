/** El cuerpo que «Reportar mensaje (entrante)» manda a la ingesta, evaluado desde el JSON versionado de un flujo sin agente. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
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
/** Lo que suma la pieza a los nodos, texto exacto → lo que había. Un texto que no esté tal cual no se deshace, y la huella lo delata. */
const PIEZA_APAGADA: readonly (readonly [string, string])[] = [
  [readFileSync(join(import.meta.dirname, '../../../Flujos/src/core/conversacion/proteccion-de-conversacion.js'), 'utf8').trimEnd() + '\n\n', ''],
  [[
    '    // Protección de la conversación (28/12/2026): apagada salvo `true` exacto en los datos del comercio.',
    '    get protegeConversacion() { return leer(\'protegeConversacion\') === true; },',
    '',
  ].join('\n'), ''],
  [[
    '  // Protección de la conversación, en el texto o en el pie de foto (que ya va en `texto`): el reporte del entrante lleva `no_contactar` (así no hace falta un reporte aparte que cree un mensaje de más).',
    '  // La pieza común (`ptg`, `core/conversacion/proteccion-de-conversacion.js`) corre SOLO si el comercio la encendió con `ficha.protegeConversacion: true`.',
    '  riesgoEscrito: CN_TENANT.esRiesgo(CN_TENANT.norm([texto, pie].join(\' \'))) || (CN_TENANT.protegeConversacion === true && ptgProtege(texto)),',
  ].join('\n'), [
    '  // Violencia o miedo en el texto o en el pie de foto: el reporte del entrante lleva `no_contactar` (así no hace falta un reporte aparte que cree un mensaje de más).',
    '  riesgoEscrito: CN_TENANT.esRiesgo(CN_TENANT.norm([texto, pie].join(\' \'))),',
  ].join('\n')],
];

/**
 * Para las paridades con una copia congelada anterior al 28/12/2026: deshace SOLO lo que ese cambio suma (el campo `riesgo` al final del cuerpo y
 * `settings.errorWorkflow` con su marcador exacto), y el texto de la pieza de protección de la conversación, apagada (`PIEZA_APAGADA`). Si alguno falta o tiene otra forma, queda como está y la paridad lo delata. No muta el flujo.
 */
export function sinProteccionNiAlerta(f: Flujo): Flujo {
  const c = JSON.parse(JSON.stringify(f)) as Flujo;
  const p = nodo(c, 'Reportar mensaje (entrante)').parameters as J;
  const cuerpo = String(p['jsonBody']);
  if (cuerpo.endsWith(CAMPO)) p['jsonBody'] = `${cuerpo.slice(0, -CAMPO.length)} }); })() }}`;
  for (const n of c.nodes) {
    const q = n.parameters as J;
    if (typeof q['jsCode'] === 'string') q['jsCode'] = PIEZA_APAGADA.reduce((js, [hoy, antes]) => js.split(hoy).join(antes), q['jsCode'] as string);
  }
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
