export const NODO_PREGUNTA: string;
export const NODO_FICHA: string;
export const NODOS_DE_LA_FICHA: string[];
export const MARCADOR_URL: string;
export const RUTA: string;
export const TIMEOUT_FICHA_MS: number;
export const PREFIJO_CREDENCIAL: string;

export interface OpcionesDeLaFicha {
  antes: string;
  despues: string;
  salida?: number;
  expresionId: string;
  credencial: string;
  posicion: [number, number];
  timeoutMs?: number;
}

export function injertarFichaDelAnuncio<T>(flujo: T, opciones: OpcionesDeLaFicha): T;
export function hallazgosDeLaFicha(flujo: unknown, opciones?: { timeoutMs?: number }): string[];
