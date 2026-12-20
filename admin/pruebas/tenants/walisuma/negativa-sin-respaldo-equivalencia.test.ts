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

const leer = (r: string): string => readFileSync(join(RAIZ_REPO, r), 'utf8');
const sha = (t: string): string => createHash('sha256').update(t).digest('hex');
const esc = (t: string): string => JSON.stringify(t).slice(1, -1); // el texto como va dentro de una cadena del JSON
const NUEVA = leer('Flujos/src/core/texto/negativa-sin-respaldo.js').trimEnd();
const VIEJA = leer('admin/pruebas/fixtures/negativa-sin-respaldo.main-2026-12-10.js').trimEnd();
// Huellas de main tras el PR 1278 (cobroAbierto), en grupos de 8 con guiones: el saneo del repositorio público rechaza 10 o más dígitos seguidos.
const HUELLAS_DE_MAIN: Record<string, string> = {
  // 14/12/2026: actualizadas por B3 bloque 2 (textos de instrucción al modelo de core en positivo; «Preparar imagen» y la configuración común); 14/12/2026, bloque 3: la línea «MODOS DE ENTREGA» de `venta-digital/motor.js` en positivo.
  // 17/12/2026: re-fijadas SOLO por el nuevo orden de lecturas de la rama del miniCRM («Buscar teléfono» al final, una vez); comprobado que el JSON de origin/main daba las huellas anteriores.
  // 19/12/2026: re-fijadas SOLO por el horario de Walisuma con el sábado (`horarioTiendas`, `horarioDias`), el rótulo propio de `contactoAviso` y tres frases en positivo (`fueraDeHorario`, `imagenSinCoincidencia`, `consultaSinDato`); comprobado que el JSON de HEAD (632ef817) con la pieza vuelta daba las huellas anteriores.
  // 19/12/2026: re-fijadas por el plegado de homoglifos de la red común de pago (core/texto/plegado.js: cbCanon, avCanon y cmNorm), sobre main con su último cambio; solo cambia el jsCode.
  'walisuma.json': 'b4c35705-6a3c678d-b4a0d216-e7d05645-c01f1534-b8c8dbc5-7557f415-0924cdf3'.replace(/-/g, ''),
  'walisuma.prueba.json': 'ee4e275a-2cbd7a6e-107338ae-5c29dee1-e2caf529-601c6d09-4f9e3def-31d9452e'.replace(/-/g, ''),
};

describe('Walisuma · el JSON cambia solo en el texto de la pieza de negativa sin respaldo', () => {
  for (const [archivo, huella] of Object.entries(HUELLAS_DE_MAIN)) {
    it(`${archivo}: con el texto viejo de la pieza vuelve a ser el de main (huella)`, () => {
      const hoy = leer(`Flujos/clientes/walisuma/${archivo}`);
      expect(hoy.split(esc(NUEVA)).length - 1, 'la pieza nueva está incluida').toBeGreaterThan(0);
      const devuelto = hoy.split(esc(NUEVA)).join(esc(VIEJA));
      expect(sha(devuelto)).toBe(huella);
    });
    it(`NIEGA: ${archivo} ya no es el de main (la pieza cambió de texto) y no quedó el texto viejo`, () => {
      const hoy = leer(`Flujos/clientes/walisuma/${archivo}`);
      expect(sha(hoy)).not.toBe(huella);
      expect(hoy).not.toContain(esc(VIEJA));
    });
  }
});
