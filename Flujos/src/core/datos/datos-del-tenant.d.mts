export const RAIZ_DATOS: string;
export const ARCHIVO_DE_DATOS: string;
export const NODO_CONFIG_BASE: string;
export const TIPO_SET: string;
export const PREFIJO_ID: string;
export const TOPE_TEXTO: number;
export const TOPE_JSON_POR_CLAVE: number;
export const TOPE_CLAVES: number;
export const CLAVES_RESERVADAS: readonly string[];

export type ValorDeDato = string | number | boolean | ValorDeDato[] | { [clave: string]: ValorDeDato };
export type DatosDelTenant = Record<string, ValorDeDato>;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type FlujoN8n = any;

export function traeTelefonoOIdentificador(texto: unknown): boolean;
export function motivoDeTextoProhibido(texto: unknown): string;
export function clavesDeclaradas(claves: unknown, donde?: string): string[];
export function rutaDeDatos(tenant: unknown, raizDatos?: string): string;
export function leerDatosDelTenant(opciones: { tenant: unknown; claves: unknown; raizDatos?: string }): DatosDelTenant;
export function quitarDatosDelTenant<T>(flujo: T, nodo?: string): T;
export function aplicarDatosDelTenant<T>(flujo: T, datos: DatosDelTenant, nodo?: string): T;
export function aplicarDatosDelManifiesto(flujo: FlujoN8n, manifiesto: unknown, raizDatos?: string): boolean;
