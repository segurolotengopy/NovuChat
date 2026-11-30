/**
 * Los 4 «gemelos de core» de la venta digital: los nodos neutros que el módulo `venta-digital` incluye desde core (no desde su carpeta) y que, por eso,
 * no los cubre el barrido de la carpeta del módulo. Las pruebas de «sin nombres de cliente ni montos» y de «sin `subscriptions`» los revisan igual,
 * y cada una prueba su detector sembrando el defecto en una COPIA temporal (el original nunca se toca).
 */
import { appendFileSync, copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

/** Rutas desde la raíz del repositorio. */
export const GEMELOS_DE_CORE = [
  'Flujos/src/core/sin-agente/turno/carga-de-entrada.js',
  'Flujos/src/core/sin-agente/turno/puerta-del-turno.js',
  'Flujos/src/core/sin-agente/venta-digital/config-del-negocio.js',
  'Flujos/src/core/sin-agente/venta-digital/normalizar-entrada.js',
];

/** El texto de una COPIA temporal del archivo con `sembrado` agregado al final (comentario de línea). */
export function textoConSembrado(ruta: string, sembrado: string): string {
  const dir = mkdtempSync(join(tmpdir(), 'gemelo-de-core-'));
  try {
    const copia = join(dir, basename(ruta));
    copyFileSync(ruta, copia);
    appendFileSync(copia, `\n// ${sembrado}\n`);
    return readFileSync(copia, 'utf8');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
