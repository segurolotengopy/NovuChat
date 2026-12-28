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
