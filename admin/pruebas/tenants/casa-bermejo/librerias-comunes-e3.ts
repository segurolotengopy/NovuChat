/**
 * Las piezas comunes que la etapa E3 de Casa Bermejo incluye ANTES de `bm.js` (mismo orden que `librerias` de `Flujos/clientes/casa-bermejo/construir.mjs`).
 * Las suites que cargan `bm.js` y `bm-venta.js` suman estas rutas antes de `bm.js`; `etapa-e3.test.ts` comprueba que el orden es el del manifiesto.
 */
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Rutas relativas a `Flujos/experimental` (la base de las suites antiguas: `'../src/…'` es `Flujos/src/…`). Solo las 7 de la etapa E3. */
export const RUTAS_PROPIAS_E3: string[] = [
  '../src/core/texto/niega-ia-normalizado.js',
  '../src/core/sin-agente/ficha-venta.js',
  '../src/core/conversacion/derivacion-texto.js',
  '../src/modulos/cobros/panel-de-cobro-y-comprobante.js',
  '../src/modulos/pedidos/entrega.js',
  '../src/modulos/pedidos/pedido-de-venta.js',
  '../src/modulos/pedidos/pedido-de-venta-opciones.js',
];

/**
 * Las piezas comunes que la etapa E4 (16/12/2026) incluye justo ANTES de las de E3, en el mismo orden que `librerias` del manifiesto (`etapa-e4.test.ts` lo comprueba).
 * `RUTAS_RELATIVAS_E3` es lo que las suites suman antes de `bm.js`: las de E4 y, después, las 7 de E3 (el nombre se conserva para no tocar las suites que ya lo importan).
 */
export const RUTAS_RELATIVAS_E4: string[] = [
  '../src/modulos/pedidos/tienda-del-catalogo.js',
  '../src/modulos/cobros/alias-ars.js',
  '../src/modulos/productos/coincidencias.js',
  '../src/modulos/productos/intencion-de-catalogo-externa.js',
  '../src/modulos/venta-digital/catalogo-externo-complemento.js',
  '../src/modulos/catalogo-web/nota-del-sitio.js',
  '../src/core/texto/nombre-y-documento.js',
  '../src/modulos/pedidos/entrega-por-pasos.js',
  '../src/modulos/venta-digital/detectores-de-venta.js',
  '../src/modulos/venta-digital/detectores-de-venta-variantes.js',   // integrador E5/E6 (18/12/2026): variantes opt-in de dvAfirmaAgregado y dvPideDatoProhibido
  // Integrador E5/E6 (18/12/2026): la identidad amplia (core, opt-in) y las piezas del agente D (QR abierto, entrega deducida, envío por destino, nombre completo).
  '../src/core/texto/niega-ia-implicita-amplia.js',
  '../src/modulos/venta-digital/salida-del-qr-abierto.js',
  '../src/modulos/venta-digital/entrega-deducida.js',
  '../src/modulos/venta-digital/envio-por-destino.js',
  '../src/core/texto/nombre-completo.js',
  '../src/modulos/venta-digital/entrega-del-turno.js',   // tramo 3b del integrador (18/12/2026): pegamento de la entrega deducida, el nombre completo y el envío por destino
  '../src/modulos/venta-digital/solo-gracias.js',
  '../src/modulos/venta-digital/atajos-de-turno.js',   // batería de Silvana (19/12/2026), carril código: despedida, retomar, costo, pasero y provincia
  '../src/modulos/venta-digital/texto-libre-del-modelo.js',   // E (n.º 7, 8 y 9), subido de la carpeta del cliente por el integrador
  '../src/modulos/venta-digital/comprobante-en-revision.js',   // E5 (agente C, 18/12/2026): el comprobante en revisión (`cr*`)
  // Ajustes de Silvana n.º 6 y n.º 2 (18/12/2026): el catálogo vivo compacto y el reparto «bloque estable / contexto del turno» del cuerpo del modelo.
  '../src/modulos/venta-digital/contexto-del-modelo.js',
  // Calidad del catálogo (orden de Andres del 19/12/2026): el catálogo del turno para los teléfonos de prueba (tope de tamaño).
  '../src/modulos/venta-digital/catalogo-del-turno.js',
  '../src/modulos/venta-digital/atributos-de-ficha.js',   // atributos contra la ficha (19/12/2026): una oración con un atributo que su pieza no trae se cae sola
];
export const RUTAS_RELATIVAS_E3: string[] = [...RUTAS_RELATIVAS_E4, ...RUTAS_PROPIAS_E3];

const AQUI = dirname(fileURLToPath(import.meta.url));
const FLUJOS_EXPERIMENTAL = join(AQUI, '../../../../Flujos/experimental');

/** Las mismas, como rutas absolutas. */
export const RUTAS_COMUNES_E3: string[] = RUTAS_RELATIVAS_E3.map((r) => join(FLUJOS_EXPERIMENTAL, r));
