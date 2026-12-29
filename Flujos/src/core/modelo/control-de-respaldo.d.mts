/** Tipos de control-de-respaldo.mjs (el control de respaldo de lo que dice el modelo). */
export type OpcionesDelControl = { modelo: string; credencial?: string; reservados: string[]; todoEnElSistema?: boolean; comprobacionPrevia?: boolean };
export const FUENTE_RESPALDO: string;
export const NODOS_DEL_CONTROL: string[];
export function injertarControlDeRespaldo<T>(flujo: T, opciones: OpcionesDelControl): T;
export function sinControlDeRespaldo<T>(flujo: T): T;
export function hallazgosDelControl(flujo: unknown, opciones: OpcionesDelControl): string[];
