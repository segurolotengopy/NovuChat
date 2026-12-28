/** El cuerpo que «Reportar mensaje (entrante)» manda a la ingesta, evaluado desde el JSON versionado de un flujo sin agente. */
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
/**
 * Para las paridades con una copia congelada anterior al 28/12/2026: deshace SOLO lo que ese cambio suma (el campo `riesgo` al final del cuerpo y
 * `settings.errorWorkflow` con su marcador exacto). Si alguno falta o tiene otra forma, queda como está y la paridad lo delata. No muta el flujo.
 */
export function sinProteccionNiAlerta(f: Flujo): Flujo {
  const c = JSON.parse(JSON.stringify(f)) as Flujo;
  const p = nodo(c, 'Reportar mensaje (entrante)').parameters as J;
  const cuerpo = String(p['jsonBody']);
  if (cuerpo.endsWith(CAMPO)) p['jsonBody'] = `${cuerpo.slice(0, -CAMPO.length)} }); })() }}`;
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
