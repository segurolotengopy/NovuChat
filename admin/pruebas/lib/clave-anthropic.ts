/**
 * La clave de Anthropic para las pruebas contra la API real (solo con `HAIKU_API_REAL=1`). Misma conducta que la de Casa Bermejo: se lee `ANTHROPIC_API_KEY` del entorno y, si no está, se busca
 * SOLO esa variable, con una expresión regular, en los archivos que nombre `HAIKU_ENV` (separados por coma). NUNCA se imprime ni se guarda; solo viaja en `x-api-key` a `api.anthropic.com`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RAIZ_REPO } from '../core/fuente-vm';

export function claveDeAnthropic(): string {
  const directa = process.env['ANTHROPIC_API_KEY'];
  if (directa) return directa.trim();
  for (const archivo of String(process.env['HAIKU_ENV'] || '').split(',').filter((x) => x !== '')) {
    let texto = '';
    try { texto = readFileSync(archivo.startsWith('/') ? archivo : join(RAIZ_REPO, archivo), 'utf8'); } catch { continue; }
    const m = /^\s*(?:export\s+)?ANTHROPIC_API_KEY\s*=\s*(.*)$/m.exec(texto);
    if (m && m[1]) return m[1].trim().replace(/^["']|["']$/g, '');
  }
  return '';
}
