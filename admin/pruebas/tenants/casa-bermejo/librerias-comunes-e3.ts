/**
 * Las piezas comunes que la etapa E3 de Casa Bermejo incluye ANTES de `bm.js` (mismo orden que `librerias` de `Flujos/clientes/casa-bermejo/construir.mjs`).
 * Las suites que cargan `bm.js` y `bm-venta.js` suman estas rutas antes de `bm.js`; `etapa-e3.test.ts` comprueba que el orden es el del manifiesto.
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Rutas relativas a `Flujos/experimental` (la base de las suites antiguas: `'../src/…'` es `Flujos/src/…`). */
export const RUTAS_RELATIVAS_E3: string[] = [
  '../src/core/texto/niega-ia-normalizado.js',
  '../src/core/sin-agente/ficha-venta.js',
  '../src/core/conversacion/derivacion-texto.js',
  '../src/modulos/cobros/panel-de-cobro-y-comprobante.js',
  '../src/modulos/pedidos/entrega.js',
  '../src/modulos/pedidos/pedido-de-venta.js',
  '../src/modulos/pedidos/pedido-de-venta-opciones.js',
];

const AQUI = dirname(fileURLToPath(import.meta.url));
const FLUJOS_EXPERIMENTAL = join(AQUI, '../../../../Flujos/experimental');

/** Las mismas, como rutas absolutas. */
export const RUTAS_COMUNES_E3: string[] = RUTAS_RELATIVAS_E3.map((r) => join(FLUJOS_EXPERIMENTAL, r));
