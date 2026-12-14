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
  // 14/12/2026: actualizadas por B3 bloque 2 (textos de instrucción al modelo de core en positivo; «Preparar imagen» y la configuración común).
  'casa-bermejo.json': '50d57826-007025e9-cbb006f6-64ef7593-5db2976d-e65f0741-8941b745-f8a047f8'.replace(/-/g, ''),
  'casa-bermejo.prueba.json': 'b6ad0dcf-7859a4d5-cb7c680b-0977ff63-eba96c77-34236eb7-1edfc4dc-67b27ce1'.replace(/-/g, ''),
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
