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
