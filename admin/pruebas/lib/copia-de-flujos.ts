/**
 * COPIAR `Flujos/` A UN TEMPORAL SIN SACAR VALORES REALES.
 *
 * `Flujos/` guarda, ignorados por git, los `*.local.json` (flujos importables y respaldos del n8n vivo, con ids y valores reales) y los `*.respaldo*`. En la carpeta
 * principal son cientos de MB. Una suite que copiaba la carpeta entera los dejaba en `/tmp` (25/12/2026). Toda copia recursiva desde `Flujos/` pasa `filter: sinValoresReales`;
 * lo hace cumplir `guardia-copias-de-flujos.ts`, que vitest carga antes de cada suite.
 */
import { basename } from 'node:path';

/** El `filter` de `cpSync`: falso para lo que lleva valores reales (los patrones de `.gitignore`: `*.local.json`, `*.local.md`, `*.respaldo*`). */
export const sinValoresReales = (src: string): boolean => !/\.local\.(json|md)|\.respaldo/.test(basename(src));
