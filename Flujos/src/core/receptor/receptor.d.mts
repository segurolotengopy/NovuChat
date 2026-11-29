export const ORIGEN_DEL_RECEPTOR: string;
export const NODO_ENTREGA: string;
export const NODO_VERIFICAR: string;
export const NODO_DESCARTAR: string;
export const NODOS_DEL_RECEPTOR: string[];
export const TIPO_TRIGGER_WHATSAPP: string;
export const URL_VERIFICADOR_POR_DEFECTO: string;
export const FORMA_DEL_MARCADOR_DE_RUTA: RegExp;
export interface OpcionesDelReceptor {
  quitar: string;
  destino: string;
  marcadorRuta: string;
  wabaIdEsperado: string;
  urlVerificador?: string;
  adaptador?: string;
}
export interface OrigenDelReceptor { nodes: Record<string, any>[]; conexiones: Record<string, any> }
export function leerReceptorDeOrigen(ruta?: string): OrigenDelReceptor;
export function validarOpciones(opciones: unknown): OpcionesDelReceptor & { urlVerificador: string };
export function quitarReceptor<T extends Record<string, any>>(flujo: T, opciones?: Partial<OpcionesDelReceptor>): T;
export function injertarReceptor<T extends Record<string, any>>(flujo: T, opciones: OpcionesDelReceptor, origen?: OrigenDelReceptor): T;
