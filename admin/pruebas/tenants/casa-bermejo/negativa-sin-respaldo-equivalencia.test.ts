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
import { RAIZ_REPO } from '../../core/fuente-vm';

const leer = (r: string): string => readFileSync(join(RAIZ_REPO, r), 'utf8');
const sha = (t: string): string => createHash('sha256').update(t).digest('hex');
const esc = (t: string): string => JSON.stringify(t).slice(1, -1); // el texto como va dentro de una cadena del JSON
const NUEVA = leer('Flujos/src/core/texto/negativa-sin-respaldo.js').trimEnd();
const VIEJA = leer('admin/pruebas/fixtures/negativa-sin-respaldo.main-2026-12-10.js').trimEnd();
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
  // 19/12/2026: re-fijadas al integrar el prompt de Silvana del 19/12 (`promptVoz`, `promptVozB`) y el método del texto libre de Haiku (dato `textoLibreParaTodos`): cambia el código propio embebido (`texto-libre-del-modelo.js`, `redaccion-ampliada.js`, `externo-base.js`, `externo-motor.js`), no el texto de la pieza de negativa.
  // 19/12/2026: re-fijadas por la tanda del carril código de Silvana (módulo común `atajos-de-turno.js`, bloque rotulado y plazo en `entrega-por-pasos.js`, textos de Silvana).
  'casa-bermejo.json': 'a76482d1-9db5ba0e-77dadeb4-be3b6f4c-b14facca-1c22cd11-27c8acbd-b86c5a5d'.replace(/-/g, ''),
  'casa-bermejo.prueba.json': 'c43af28b-8ad1600d-da36f8d6-07cf6799-8d8c6e7a-46405b49-1dcb7219-003c69a8'.replace(/-/g, ''),
};

describe('Casa Bermejo · el JSON cambia solo en el texto de la pieza de negativa sin respaldo', () => {
  for (const [archivo, huella] of Object.entries(HUELLAS_DE_MAIN)) {
    it(`${archivo}: con el texto viejo de la pieza vuelve a ser el de main (huella)`, () => {
      const hoy = leer(`Flujos/clientes/casa-bermejo/${archivo}`);
      expect(hoy.split(esc(NUEVA)).length - 1, 'la pieza nueva está incluida').toBeGreaterThan(0);
      const devuelto = hoy.split(esc(NUEVA)).join(esc(VIEJA));
      expect(sha(devuelto)).toBe(huella);
    });
    it(`NIEGA: ${archivo} ya no es el de main (la pieza cambió de texto) y no quedó el texto viejo`, () => {
      const hoy = leer(`Flujos/clientes/casa-bermejo/${archivo}`);
      expect(sha(hoy)).not.toBe(huella);
      expect(hoy).not.toContain(esc(VIEJA));
    });
  }
});
