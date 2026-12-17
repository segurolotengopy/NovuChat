/**
 * De dónde se lee el código de un nodo de venta mínima (B4, 08/12/2026): cuatro nodos —«Config del negocio», «Uso extendido», «Comercio no operativo» y
 * «Carga de entrada»— son VARIANTES DECLARADAS de core (`Flujos/src/core/sin-agente/venta-minima/`, byte a byte iguales a las que tenía la carpeta del flujo);
 * el resto sigue en `Flujos/clientes/venta-minima/src/nodos/`. Un solo lugar para las pruebas que leen la fuente de un nodo.
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
export const CORE_VENTA_MINIMA = join(aqui, '../../../Flujos/src/core/sin-agente/venta-minima');
export const NODOS_DE_VENTA_MINIMA_EN_CORE = ['config-del-negocio', 'uso-extendido', 'comercio-no-operativo', 'carga-de-entrada'];

/** Ruta del archivo de un nodo (sin `.js`); `carpetaSrc` es `Flujos/clientes/venta-minima/src`. */
export const rutaDeNodoVM = (nodo: string, carpetaSrc: string): string =>
  (NODOS_DE_VENTA_MINIMA_EN_CORE.includes(nodo) ? join(CORE_VENTA_MINIMA, `${nodo}.js`) : join(carpetaSrc, 'nodos', `${nodo}.js`));
