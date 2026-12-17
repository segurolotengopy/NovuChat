/**
 * Ningún `.js` de `Flujos/src/core/texto/` lleva el carácter U+FE0F (selector de variación de emoji) escrito tal cual: es invisible, y en una
 * expresión regular se confunde con nada. Se escribe como escape `\uFE0F`. Excepción: `textos-de-tienda.js`, cuyos textos llevan emojis a propósito.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RAIZ_REPO } from './fuente-vm';

const CARPETA = join(RAIZ_REPO, 'Flujos/src/core/texto');
const archivos = readdirSync(CARPETA).filter((f) => f.endsWith('.js') && f !== 'textos-de-tienda.js');

describe('U+FE0F nunca va literal en el código de core/texto', () => {
  it('hay archivos que revisar', () => expect(archivos.length).toBeGreaterThan(10));
  for (const f of archivos) it(f, () => expect(readFileSync(join(CARPETA, f), 'utf8').includes('\uFE0F')).toBe(false));
});
