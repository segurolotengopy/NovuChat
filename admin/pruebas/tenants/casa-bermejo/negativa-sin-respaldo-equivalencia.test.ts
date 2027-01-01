/**
 * Casa Bermejo · NEGATIVA SIN RESPALDO (10/12/2026, decisión D1 de la Principal). Casa Bermejo incluye la pieza común `negativa-sin-respaldo.js` y no usa el dato nuevo `temas`: su JSON cambia SOLO
 * en el texto de esa pieza. La prueba lo demuestra: el JSON versionado, con el texto nuevo de la pieza vuelto al texto de main del 10/12/2026 (fixture), es byte a byte el JSON de main
 * (huella fijada, medida con `git show origin/main:` el 10/12/2026, tras el PR 1277). Las salidas de la pieza sin `temas` son idénticas a las de main (ver `core/negativa-sin-respaldo-temas.test.ts`).
 * Si otro PR de Bermejo  cambia el JSON, quien fusiona segundo regenera con `construir.mjs`, actualiza estas huellas y la de `docs/arquitectura/migracion.md`.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { sinComentarios } from '../../../../Flujos/src/core/sin-agente/sin-comentarios.mjs';
import { RAIZ_REPO } from '../../core/fuente-vm';
import { sinProteccionNiAlerta } from '../../lib/reporte-entrante';
import { sinElControl } from './mundo';

const leer = (r: string): string => readFileSync(join(RAIZ_REPO, r), 'utf8');
const sha = (t: string): string => createHash('sha256').update(t).digest('hex');
const esc = (t: string): string => JSON.stringify(t).slice(1, -1); // el texto como va dentro de una cadena del JSON
// El JSON sale sin comentarios (29/12/2026): las dos versiones de la pieza se comparan igual, sin los suyos.
const NUEVA = sinComentarios(leer('Flujos/src/core/texto/negativa-sin-respaldo.js')).trim();
const VIEJA = sinComentarios(leer('admin/pruebas/fixtures/negativa-sin-respaldo.main-2026-12-10.js')).trim();
// Huellas en grupos de 8 con guiones (como migracion.md): el saneo del repositorio público rechaza 10 o más dígitos seguidos.
const HUELLAS_DE_MAIN: Record<string, string> = {
  // 11/12/2026: actualizadas por el PR de B3 bloque 1 (siete textos de core en positivo), que fusiona segundo.
  // 14/12/2026: actualizadas por el PR de la rama del miniCRM (8 nodos del módulo `crm`, 64 → 72 y 58 → 66), que fusiona después: el JSON sin el texto nuevo de la pieza ya no es el de main, es el de main MÁS la rama.
  // 14/12/2026: actualizadas por B3 bloque 2 (textos de instrucción al modelo de core en positivo; «Preparar imagen» y la configuración común).
  // 14/12/2026: re-fijadas al traer main (B3 bloques 2 y 3) a la rama del miniCRM.
  // 15/12/2026: actualizadas por el reclamo del bucle del nombre (el nombre pedido que devuelve el modelo vale con mayúsculas mezcladas).
  // 15/12/2026: re-fijadas por la etapa E2 de la migración de Casa Bermejo, al traer main con ese reclamo (los datos del comercio pasan del código a `config-base.json`; la equivalencia de comportamiento la prueba la red de paridad).
  // 15/12/2026: re-fijadas por los reclamos de la auditoría de venta (piezas comunes `qa`, `du`, `mc`, `qd` y `tm`; diferencias declaradas en la paridad §5).
  // 16/12/2026: re-fijadas por la etapa E3 de la migración de Casa Bermejo (lo idéntico de `bm*` pasa a piezas comunes; la equivalencia de comportamiento la prueba `paridad.test.ts`, 0 diferencias), y de nuevo en su ronda 1 de compuerta (comentario de la pieza común).
  // 16/12/2026 (ronda 1 del PR 1350, y de nuevo al traer el bloque 2 de main): re-fijadas al traer main y sacar lo propio del comercio de la pieza D a dato.
  // 16/12/2026: re-fijadas por la etapa E4 de la migración de Casa Bermejo (integra las piezas comunes D, E, C, B1, B2, A2, A1 y F; el texto de la pieza de negativa no cambia: solo cambia el código propio que la rodea y la equivalencia la prueba `paridad.test.ts`, 0 diferencias nuevas).
  // 17/12/2026: re-fijadas por P0 de E5/E6 (renombre `bm*` → `vx*` y partición de `bm-venta.js` en cinco archivos `externo-*.js`; sin cambio de conducta: lo prueba `paridad.test.ts`, 0 diferencias).
  // 18/12/2026: re-fijadas en la ronda 1 del PR 1366 (nombres inventados en la pieza de nombre completo, intro propia de la anulación fallida y nuevas piezas en la prueba).
  // 19/12/2026: re-fijadas por la tanda 2 de Walisuma (piezas comunes con opciones apagadas: `entrega.js`, `pedido-de-venta.js`, `intencion-de-pedido.js`, `leer-imagen.js`, `tiendas.js`, `envio.js`, `negativa-sin-respaldo.js`); Casa Bermejo no cambia de conducta: su suite y su paridad estricta siguen sin diferencias declaradas.
  // 20/12/2026: re-fijadas por la tanda de 29 casos (prompt de Haiku: las Reglas de Oro repiten texto de Silvana; solo cambia `config-base.json`, sin cambio de nodos ni de mensajes por conversación).
  // 20/12/2026: re-fijadas por los sueltos (plegado de homóglifos del filtro común de pago, tope del catálogo del turno, atributos contra la ficha y lugares como dato; solo cambia el código de los nodos, sin cambio de nodos ni de mensajes por conversación).
  // 20/12/2026: re-fijadas por la medición de la batería de Silvana sobre producción (una sola bienvenida en el saludo en ráfaga con lugar, y la red de pago afirmado ya no toma «no tengo un dato verificado» por un pago; solo cambia el código de los nodos, sin cambio de nodos ni de mensajes por conversación).
  // 20/12/2026: re-fijadas por la excepción de la red de pago para «te confirmo el monto … con recepción» y la forma «confirmé» que faltaba (mismo motivo, sin cambio de nodos ni de mensajes por conversación).
  // 20/12/2026, tarde: re-fijadas por el número del modelo que no es un importe, por «no quiero darte un monto que no esté verificado», por la cantidad de stock, por el catálogo del turno en su orden si cabe y por «$ARS N» → «ARS N» (sin cambio de nodos ni de mensajes por conversación).
  // 20/12/2026: re-fijadas por la política «el pago total debe estar / tiene que estar / se confirma antes del despacho» en la excepción de la red de pago (sin cambio de nodos ni de mensajes por conversación).
  // 21/12/2026: re-fijadas por la pregunta por la garantía con error de tipeo en el cierre (`qdSinTipeo` y `qdEsPregunta` de `consultas-del-cliente.js`; sin cambio de nodos ni de mensajes por conversación).
  // 21/12/2026: re-fijadas por «¿qué televisores smart tienen?» (el rasgo de televisor pasa a consulta libre en `decision-del-turno.js`; solo cambia el código de los nodos, sin cambio de nodos ni de mensajes por conversación).
  // 21/12/2026: re-fijadas al integrar en una rama las tres correcciones del cierre (garantía con error de tipeo, smart TV y el rótulo de la ciudad).
  // 21/12/2026: re-fijadas por «Responde y vuelve a pedir» (botón de Andres: una pregunta en el cierre la contesta el asistente y el mismo mensaje repite el paso; solo cambia el código de los nodos, sin cambio de nodos ni de mensajes por conversación).
  // 21/12/2026: re-fijadas SOLO por la ronda 2 del PR #1395: el filtro común de promesas (tercera persona y contacto) y, en el módulo de venta, el rescate que sigue el pedido; Walisuma además existencias en positivo y cantidades en palabras por dato.
  // 21/12/2026: re-fijadas al unir main (ronda 2 del PR #1395) con las correcciones del cierre.
  // 21/12/2026: re-fijadas por la revisión del PR #1400 (en el cierre no sale lo que el modelo diga del envío ni un plazo; más formas de preguntar por la garantía; sin cambio de nodos ni de mensajes por conversación).
  // 21/12/2026: re-fijadas por la tanda 5 de Walisuma, D9 = A (botón de Andres del 21/12/2026): Casa Bermejo incluye la pieza común `promesa-diferida.js` y, con la compuerta apagada, una promesa diferida del modelo pasa a la encargada con botón y aviso (`externo-modelo.js`, una línea).
  // 21/12/2026, noche: re-fijadas por la tanda aparte (rango de precios de otra familia, una sola pregunta en envíos, sin segundo saludo del modelo, «equipo» como aparato, red del envío en el cierre y en el pase; sin cambio de nodos ni de mensajes por conversación).
  // 21/12/2026, noche: re-fijadas al unir main (tanda 5 de Walisuma, PR #1405) con la tanda aparte.
  // 21/12/2026, noche: re-fijadas por «quiero 1 unidad» con el texto libre (lo ofrecido sale de las piezas que nombra el texto del modelo) y por «Quitar la frase, sin pase» (botón de Andres: la promesa del modelo sobre el costo o el plazo del envío se quita del texto; sin cambio de nodos ni de mensajes por conversación).
  // 22/12/2026: re-fijadas por la elección entre las piezas ofrecidas (orden de Andres «Sí, corrígelas»: «quiero 1 unidad» anota la pieza que el cliente nombró; «el 130» se resuelve primero entre las ofrecidas; la lista en tú; ronda 2: una pregunta no anota y las dos marcas caducan; ronda 3: la negación no elige; sin cambio de nodos ni de mensajes por conversación).
  // 23/12/2026: re-fijadas por el botón «Ver catálogo» al volver a saludar y al pedir «catálogo» o «categorías» (`dvPideCatalogo`; reclamo de Andres; sin cambio de nodos ni de mensajes por conversación).
  // 23/12/2026: re-fijadas por la auditoría de la comercial (puntos 2 a 7 y decisiones 1 a 5 de Andres; sin cambio de nodos ni de mensajes por conversación al cliente).
  // 23/12/2026: re-fijadas por el QR de cobro real por enlace, autorizado por Andres, botón, 22/12/2026: cambian los nodos de cobro y de guardado saliente de cada JSON (+2 nodos por flujo, 0 mensajes por conversación); incluye además la lista blanca de la imagen del QR real y las marcas del guion en una pasada.
  // 23/12/2026: re-fijadas al unir main (PR #1426, botón «Ver catálogo», y PR #1428) con el QR por enlace; JSON regenerados con `construir.mjs`.
  // 23/12/2026: re-fijadas al unir main (PR #1427, QR por enlace) con la auditoría de la comercial; JSON regenerados con `construir.mjs`.
  // 24/12/2026: re-fijadas por la batería con Haiku real (CB-03, CB-20 y CB-21): solo textos del prompt en `config-base.json`; sin cambio de nodos ni de mensajes por conversación.
  // 24/12/2026: re-fijadas por el PR siguiente al 1431 (datos dichos antes del pedido, saludo con el modelo caído, envío aparte, pago con el pedido confirmado, anular y línea del pendiente); JSON regenerados con `construir.mjs`, sin cambio de nodos ni de mensajes por conversación.
  // 25/12/2026: re-fijadas al unir main (PR #1440) con la ficha vigente del anuncio (módulo campanas): en producción, +2 nodos y sus conexiones; en los dos JSON, el bloque de la ficha en «Decidir turno» y el dato `fichaDelAnuncio` en «Config base»; comprobado que no cambia ningún otro nodo.
  // 25/12/2026: re-fijadas por la duda con marca (PR 1457), que pregunta con dos botones; sin cambio de nodos ni de mensajes por conversación.
  // 25/12/2026: re-fijadas SOLO por el QR vencido con envío por enlace (defecto H2 de la revisión de seguridad del PR 1427): cambian el cobro común y el cobro del panel; JSON regenerados con `construir.mjs`.
  // 25/12/2026: re-fijadas al unir main en la rama del QR vencido, con el pedido nuevo con cobro en la ficha (externo-modelo.js): respecto de main solo cambian las líneas de ese PR.
  // 25/12/2026: re-fijadas porque cada nodo lleva solo el código que alcanza (tamaño del flujo): la pieza sigue incluida entera donde se usa; sin cambio de nodos ni de mensajes.
  // 25/12/2026: re-fijadas por el control de respaldo, APAGADO (Analisis/52): cambian solo «Armar mensajes» y «Armar avisos», por la librería común y la línea 193 de `externo-modelo.js`; sin cambio de nodos ni de mensajes.
  // 26/12/2026: re-fijadas SOLO por conectar la vía de datos en vivo, apagada: la pieza `datos-en-vivo.js` en «Config del negocio» y la superposición de `datosVivos` en `cnPrimero`; y, tras la revisión, por el comercio propio (`tenantId`), las formas de los datos vivos y el guion en blanco; sin cambio de nodos ni de mensajes por conversación.
  // 26/12/2026: re-fijadas por las respuestas del modelo sin respaldo (promesa con el QR abierto o el pedido listo, dólares en palabras); sin cambio de nodos ni de mensajes al cliente.
  // 26/12/2026: re-fijadas SOLO por los datos de Configuración en cada turno, apagados (`datos-de-consola.js`, `voz-del-guion.js`, las marcas del guion y `vozDeConsola`); con el interruptor apagado, mensajes y prompt iguales (`datos-de-consola-flujo.test.ts`); sin cambio de nodos ni de mensajes por conversación.
  // 26/12/2026: re-fijadas por el filtro del `detalle` de las líneas que propone el modelo (`detalle-del-modelo.js`) y un comentario del recorte de envío; sin cambio de nodos ni de mensajes.
  // 28/12/2026: re-fijadas por el orden de precios en código y «equipo» como aparato (`redaccion-ampliada.js`, `texto-libre-del-modelo.js`); sin cambio de nodos ni de mensajes agregados.
  // 28/12/2026: re-fijadas por los dos avisos al comercio (consulta y confirmación): «Armar avisos» y «Config base»; sin cambio de nodos ni de mensajes por conversación.
  // 29/12/2026: re-fijadas por «pasar solo si acepta» y la red de cobros del método libre (`ofrecimiento-de-pase.js`, `texto-libre-del-modelo.js`), sobre los dos avisos; sin cambio de nodos ni de mensajes agregados.
  // 30/12/2026: re-fijadas SOLO por la lista escrita de corrido, que sale con un elemento por línea (`voz-del-guion.js`), y por «anterior al pedido» en el aviso (`aviso-plantilla.js`); sin cambio de nodos ni de mensajes por conversación.
  // 30/12/2026: re-fijadas SOLO por el «$» de un precio vivo en ARS cuando el cliente pidió la otra moneda (`texto-libre-del-modelo.js`); sin cambio de nodos ni de mensajes por conversación.
  // 30/12/2026: re-fijadas SOLO por la cantidad recortada, que se dice y pasa con recepción (`pedido-de-venta.js` y su enganche); con cantidades que entran, el texto es el mismo; 0 nodos, 0 mensajes al cliente y +1 aviso solo en ese caso.
  // 30/12/2026: re-fijadas SOLO por el saludo de dos mensajes seguidos y la presentación repetida en el primer mensaje (`core/texto/saludo-repetido.js`, «Armar mensajes»); sin cambio de nodos; 0 mensajes agregados.
  // 31/12/2026: re-fijadas SOLO por la presentación que el modelo repite tras un saludo con emoji (`sinRepetir` en «Armar mensajes»); sin cambio de nodos; 0 mensajes agregados.
  // 31/12/2026: re-fijadas SOLO porque un saludo pegado («Buendia») no es un nombre (`saludo-repetido.js`, una línea de «Armar mensajes»); sin cambio de nodos ni de mensajes.
  // 31/12/2026: re-fijadas SOLO por la espera de la ráfaga de 8 s (botón de Andres): el tope de «Esperar ráfaga» y «Agrupar ráfaga» y el dato `esperaRafagaSeg`; sin cambio de nodos ni de mensajes.
  // 31/12/2026: re-fijadas porque los nodos Code salen SIN los comentarios de sus fuentes (mismo árbol sintáctico: `tenants/casa-bermejo/sin-comentarios.test.ts`); sin cambio de nodos ni de mensajes.
  // 01/01/2027: re-fijadas SOLO por el control de moneda, que lee el texto sin emojis (`texto-libre-del-modelo.js`: «Armar mensajes» y «Armar avisos»); sin cambio de nodos ni de mensajes.
  // 01/01/2027: re-fijadas SOLO por el anuncio dentro de una ráfaga (`campanas/anuncio-de-la-rafaga.js` en «Decidir turno» y, en producción, la expresión de la ficha del anuncio); sin cambio de nodos ni de mensajes por conversación. Re-fijadas otra vez al unir el control de moneda.
  'casa-bermejo.json': 'cf854ec4-5bd03057-ca6bece0-9b1ca103-5e40f492-5edb3720-1c1c8884-ae28c074'.replace(/-/g, ''),
  'casa-bermejo.prueba.json': '6e1ec3c2-ba457e0a-193fc115-e090bb20-4b1ad44c-f3545f44-3fd439dc-b6a071cd'.replace(/-/g, ''),
};

describe('Casa Bermejo · el JSON cambia solo en el texto de la pieza de negativa sin respaldo', () => {
  for (const [archivo, huella] of Object.entries(HUELLAS_DE_MAIN)) {
    it(`${archivo}: con el texto viejo de la pieza vuelve a ser el de main (huella)`, () => {
      const hoy = leer(`Flujos/clientes/casa-bermejo/${archivo}`);
      expect(hoy.split(esc(NUEVA)).length - 1, 'la pieza nueva está incluida').toBeGreaterThan(0);
      // 26/12/2026: el control de respaldo se compara aparte (`control-de-respaldo-flujo.test.ts`); sin él, los bytes son los de antes de encenderlo.
      // 28/12/2026: `sinProteccionNiAlerta` quita SOLO el campo `riesgo` del reporte entrante y la alerta de envío incierto; las huellas no se tocan.
      const sinControl = JSON.stringify(sinElControl(sinProteccionNiAlerta(JSON.parse(hoy))), null, 2) + '\n';
      const devuelto = sinControl.split(esc(NUEVA)).join(esc(VIEJA));
      expect(sha(devuelto)).toBe(huella);
    });
    it(`NIEGA: ${archivo} ya no es el de main (la pieza cambió de texto) y no quedó el texto viejo`, () => {
      const hoy = leer(`Flujos/clientes/casa-bermejo/${archivo}`);
      expect(sha(hoy)).not.toBe(huella);
      expect(hoy).not.toContain(esc(VIEJA));
    });
  }
});
