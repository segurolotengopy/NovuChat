/**
 * Walisuma · NEGATIVA SIN RESPALDO (10/12/2026, decisión D1 de la Principal). Walisuma incluye la pieza común `negativa-sin-respaldo.js` y no usa el dato nuevo `temas`: su JSON cambia SOLO
 * en el texto de esa pieza. La prueba lo demuestra: el JSON versionado, con el texto nuevo de la pieza vuelto al texto de main del 10/12/2026 (fixture), es byte a byte el JSON de main
 * (huella fijada, medida con `git show origin/main:` el 10/12/2026). Las salidas de la pieza sin `temas` son idénticas a las de main (ver `core/negativa-sin-respaldo-temas.test.ts`).
 * Si otro PR de Walisuma (p. ej. `cobroAbierto`) cambia el JSON, quien fusiona segundo regenera con `construir.mjs`, actualiza estas huellas y la de `docs/arquitectura/migracion.md`.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RAIZ_REPO } from '../../core/fuente-vm';
import { sinProteccionNiAlerta } from '../../lib/reporte-entrante';
import type { J } from '../../lib/flujo';
import { sinElControl } from './mundo';

const leer = (r: string): string => readFileSync(join(RAIZ_REPO, r), 'utf8');
const sha = (t: string): string => createHash('sha256').update(t).digest('hex');
const esc = (t: string): string => JSON.stringify(t).slice(1, -1); // el texto como va dentro de una cadena del JSON
const NUEVA = leer('Flujos/src/core/texto/negativa-sin-respaldo.js').trimEnd();
const VIEJA = leer('admin/pruebas/fixtures/negativa-sin-respaldo.main-2026-12-10.js').trimEnd();
// 27/12/2026: el control de respaldo se compara aparte (`control-de-respaldo.test.ts`). Sin sus nodos, su dato y su pieza de venta, los bytes son los de antes de encenderlo: las huellas no se tocan.
const PIEZA_DEL_CONTROL = leer('Flujos/src/modulos/venta-digital/respaldo-en-el-turno.js').trimEnd();
const sinElControlEncendido = (json: string): string => {
  // 28/12/2026: `sinProteccionNiAlerta` quita SOLO el campo `riesgo` del reporte entrante y la alerta de envío incierto; las huellas no se tocan.
  const f = sinElControl(sinProteccionNiAlerta(JSON.parse(json)));
  for (const n of f.nodes) {
    const p = n.parameters as J;
    if (typeof p['jsCode'] === 'string') p['jsCode'] = (p['jsCode'] as string).split(`${PIEZA_DEL_CONTROL}\n\n`).join('');
  }
  return JSON.stringify(f, null, 2) + '\n';
};
// Huellas de main tras el PR 1278 (cobroAbierto), en grupos de 8 con guiones: el saneo del repositorio público rechaza 10 o más dígitos seguidos.
const HUELLAS_DE_MAIN: Record<string, string> = {
  // 14/12/2026: actualizadas por B3 bloque 2 (textos de instrucción al modelo de core en positivo; «Preparar imagen» y la configuración común); 14/12/2026, bloque 3: la línea «MODOS DE ENTREGA» de `venta-digital/motor.js` en positivo.
  // 17/12/2026: re-fijadas SOLO por el nuevo orden de lecturas de la rama del miniCRM («Buscar teléfono» al final, una vez); comprobado que el JSON de origin/main daba las huellas anteriores.
  // 19/12/2026: re-fijadas SOLO por el horario de Walisuma con el sábado (`horarioTiendas`, `horarioDias`), el rótulo propio de `contactoAviso` y tres frases en positivo (`fueraDeHorario`, `imagenSinCoincidencia`, `consultaSinDato`); comprobado que el JSON de HEAD (632ef817) con la pieza vuelta daba las huellas anteriores.
  // 19/12/2026: re-fijadas por la tanda 2 de Walisuma (T1 a T6, Andres, botones del 19/12/2026): Walisuma cambia de conducta a propósito (ubicación ampliada, pieza negada, fotos, freno, pin, sábado, piezas destacadas, EE. UU.); la pieza común y el JSON cambian de bytes, y lo declarado está en `paridad.ts`.
  // 19/12/2026, revisión ronda 1: re-fijadas por el arreglo de P6 en `pedidos/tiendas.js` («dirección» en singular y dirección con datos = la del cliente).
  // 20/12/2026: re-fijadas SOLO por Haiku 5.5 para todos los clientes de Walisuma (orden de Andres): +2 nodos de la cadena de Claude, el reintento (2 intentos, 1000 ms) del nodo de Gemini y el bloque de voz de Silvana (`promptVoz`, commit 42cf4bcd).
  // 21/12/2026: re-fijadas SOLO por la ronda 2 del PR #1395: el filtro común de promesas (tercera persona y contacto) y, en el módulo de venta, el rescate que sigue el pedido; Walisuma además existencias en positivo y cantidades en palabras por dato.
  // 21/12/2026: re-fijadas por la tanda 5 de Walisuma (Andres, botones del 21/12/2026; incluye la ronda de corrección de la revisión previa): pieza común `promesa-diferida.js` incluida, promesa del modelo a pase real, existencias solo del dato, pieza de «¿cuántas quedan?», regateo por `temasAdicionales` y «Ya pagué» con `pidaComprobante`.
  // 22/12/2026: re-fijadas SOLO por el dato `frases.qrSoloPiezas` de Walisuma, que pasa a «El QR es solo por las piezas.» (orden de Andres del 22/12/2026 de terminar Walisuma (frase del costo de envío repetida); diferencias a confirmar con el botón de fusión del PR): en el resumen con envío a cotizar la frase del costo del envío salía dos veces seguidas. Comprobado que el JSON de HEAD (824d3e49) con la pieza vuelta daba las huellas anteriores; cada JSON cambia en esa sola línea.
  // 23/12/2026: re-fijadas por el QR de cobro real por enlace, autorizado por Andres, botón, 22/12/2026: cambian los nodos de cobro y de guardado saliente de cada JSON (+2 nodos por flujo, 0 mensajes por conversación); incluye además la lista blanca de la imagen del QR real y las marcas del guion en una pasada.
  // 23/12/2026: re-fijadas SOLO por la ficha vigente del anuncio (módulo campanas): +2 nodos en producción y sus conexiones, el bloque de la ficha en «Decidir turno» y el dato `fichaDelAnuncio`; comprobado que no cambia ningún otro nodo.
  // 24/12/2026: re-fijadas SOLO por la ficha del anuncio (el bloque va después del mensaje del cliente, con `faConBloque`, y el saneo quita las palabras de promoción): en cada JSON cambia únicamente «Decidir turno»; las conexiones son las mismas.
  // 25/12/2026: re-fijadas SOLO por el QR vencido con envío por enlace (defecto H2 de la revisión de seguridad del PR 1427): cambian el cobro común, el cobro del panel, el motor, el pedido y «Decidir turno»; 0 mensajes en el camino normal.
  // 26/12/2026: re-fijadas SOLO por conectar la vía de datos en vivo, apagada: la pieza `datos-en-vivo.js` en «Config del negocio» y la superposición de `datosVivos` en `cnPrimero`; y, tras la revisión, por el comercio propio (`tenantId`), las formas de los datos vivos y el guion en blanco; además, todos los «{NEGOCIO}» del guion se llenan (antes, solo el primero); sin cambio de nodos ni de mensajes por conversación.
  // 26/12/2026: re-fijadas SOLO por los datos de Configuración en cada turno, apagados (`datos-de-consola.js`, `voz-del-guion.js`, las marcas del guion y `vozDeConsola`); con el interruptor apagado, mensajes y prompt iguales (`datos-de-consola-flujo.test.ts`); sin cambio de nodos ni de mensajes por conversación.
  // 28/12/2026: re-fijadas por los dos avisos al comercio (consulta y confirmación): «Armar avisos» y «Config base»; sin cambio de nodos ni de mensajes por conversación.
  // 30/12/2026: re-fijadas SOLO por el estado `APPROVED` de las dos plantillas nuevas de los avisos (Meta las aprobó).
  // 30/12/2026: re-fijadas SOLO por la lista escrita de corrido, que sale con un elemento por línea (`voz-del-guion.js`), y por «anterior al pedido» en el aviso (`aviso-plantilla.js`); sin cambio de nodos ni de mensajes por conversación.
  // 30/12/2026: re-fijadas SOLO por la cantidad recortada, que se dice y pasa con recepción (`pedido-de-venta.js` y su enganche); con cantidades que entran, el texto es el mismo; 0 nodos, 0 mensajes al cliente y +1 aviso solo en ese caso.
  // 31/12/2026: re-fijadas porque el texto fijo del catálogo lleva antes los precios de las piezas nombradas (dato `preciosAntesDelCatalogo`); 0 nodos, 0 mensajes agregados.
  // 01/01/2027: re-fijadas SOLO porque un saludo solo con el modelo caído recibe la bienvenida por código (`motor.js` y `solo-gracias.js`) y por la marca `pedidoSinCobroMs` de la ficha (`ficha.js` y «Armar mensajes»); 0 nodos y 0 mensajes agregados.
  'walisuma.json': '856a4489-57a7ca2d-511763a8-f1defbe7-badf245e-d2d77b02-f509062a-b41f71b3'.replace(/-/g, ''),
  'walisuma.prueba.json': 'ad6eb6b4-7a2bb808-f192d6c0-0ea6525d-8013bc68-907ac04e-55f4dbc1-5bf6ee9a'.replace(/-/g, ''),
};

describe('Walisuma · el JSON cambia solo en el texto de la pieza de negativa sin respaldo', () => {
  for (const [archivo, huella] of Object.entries(HUELLAS_DE_MAIN)) {
    it(`${archivo}: con el texto viejo de la pieza vuelve a ser el de main (huella)`, () => {
      const hoy = leer(`Flujos/clientes/walisuma/${archivo}`);
      expect(hoy.split(esc(NUEVA)).length - 1, 'la pieza nueva está incluida').toBeGreaterThan(0);
      const devuelto = sinElControlEncendido(hoy).split(esc(NUEVA)).join(esc(VIEJA));
      expect(sha(devuelto)).toBe(huella);
    });
    it(`NIEGA: ${archivo} ya no es el de main (la pieza cambió de texto) y no quedó el texto viejo`, () => {
      const hoy = leer(`Flujos/clientes/walisuma/${archivo}`);
      expect(sha(hoy)).not.toBe(huella);
      expect(hoy).not.toContain(esc(VIEJA));
    });
  }
});
