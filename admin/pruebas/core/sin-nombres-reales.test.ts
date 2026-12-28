/**
 * NINGÚN ARCHIVO VERSIONADO DE `Flujos/` NI DE `admin/pruebas/` LLEVA EL NOMBRE DE UNA PERSONA REAL (ronda 1 del PR 1366, 18/12/2026).
 *
 * El repositorio es PÚBLICO: los chats reales de los clientes sirven para entender un defecto, pero el nombre de quien escribió nunca se copia a un
 * comentario, una prueba ni un JSON. Las pruebas y los comentarios usan nombres inventados («Juan Pérez», «ana gómez», «MARÍA LÓPEZ»).
 *
 * MECANISMO: la lista guarda solo HUELLAS SHA-256, nunca el nombre en claro (sería publicarlo otra vez). Cada nombre se normaliza (minúsculas, sin tildes,
 * palabras separadas por un solo espacio) y la prueba calcula la huella de cada secuencia de 2 y de 3 palabras consecutivas de cada archivo.
 *
 * CÓMO AGREGAR UNA HUELLA NUEVA sin escribir el nombre en ningún archivo: en una terminal, con el nombre ya normalizado en la variable de entorno N,
 *   N='nombre normalizado' node -e "console.log(require('crypto').createHash('sha256').update(process.env.N).digest('hex'))"
 * y pegue el resultado en `HUELLAS_PROHIBIDAS` con un comentario que diga solo la fecha y el motivo (nunca el nombre). Un nombre de 1 palabra no se controla
 * (daría falsos positivos); un nombre de 4 palabras o más se agrega por sus 2 o 3 primeras.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RAIZ_REPO } from './fuente-vm';

export const HUELLAS_PROHIBIDAS: ReadonlySet<string> = new Set([
  'fc95dbc053c120a0fc0b34edb1ed175e8236c062c0a63d73c8660d3c9551f072', // 18/12/2026: cliente real de Casa Bermejo (3 palabras)
  'f45c2c5b2d4c87d5dc810d3294f742eae4f27d70b82c6e60aeb91f1689abf869', // 18/12/2026: el mismo cliente (2 palabras)
  '04f4a80bc4b21ceba396334f360a65e8fa9d8030fbd046decfbeb10e4d4774d3', // 18/12/2026: el mismo cliente (2 palabras, otro par)
  'd0e165882f78a256fbb260a1750284ecb4ce8bd7a0b0631d77700c72ccaa215a', // 18/12/2026: otra clienta real de Casa Bermejo (2 palabras)
]);

const huella = (s: string): string => createHash('sha256').update(s).digest('hex');
const palabras = (texto: string): string[] => texto.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').split(/[^\p{L}\p{N}]+/u).filter((p) => p !== '');

/** Un nombre de persona son palabras de letras, de 3 a 20 caracteres (el filtro evita calcular la huella de código, números y símbolos: los 94 MB del recorrido). */
const PARECE_NOMBRE = /^\p{L}{3,20}$/u;
const MEMO = new Map<string, string>();
const huellaMemo = (v: string): string => { let h = MEMO.get(v); if (h === undefined) { h = huella(v); MEMO.set(v, h); } return h; };

/** Las secuencias de 2 y de 3 palabras de un texto cuya huella está en la lista. Devuelve cuántas coinciden (sin nombrarlas). */
export function coincidencias(texto: string, lista: ReadonlySet<string> = HUELLAS_PROHIBIDAS): number {
  const p = palabras(texto);
  const ok = p.map((x) => PARECE_NOMBRE.test(x));
  let n = 0;
  for (let i = 0; i + 1 < p.length; i++) {
    if (!ok[i] || !ok[i + 1]) continue;
    if (lista.has(huellaMemo(p[i] + ' ' + p[i + 1]))) n++;
    if (i + 2 < p.length && ok[i + 2] && lista.has(huellaMemo(p[i] + ' ' + p[i + 1] + ' ' + p[i + 2]))) n++;
  }
  return n;
}

describe('sin nombres de personas reales en Flujos/ y admin/pruebas/', () => {
  it('ningún archivo versionado coincide con una huella prohibida', () => {
    const salida = execFileSync('git', ['ls-files', '-z', 'Flujos', 'admin/pruebas'], { cwd: RAIZ_REPO, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    const archivos = salida.split('\0').filter((a) => a !== '' && /\.(js|mjs|ts|json|md|sh|txt|csv)$/i.test(a));
    expect(archivos.length).toBeGreaterThan(100);
    const mal = archivos.filter((a) => coincidencias(readFileSync(join(RAIZ_REPO, a), 'utf8')) > 0);
    expect(mal).toEqual([]);
  }, 120_000);

  it('NEGADO: un nombre INVENTADO con su huella en una lista de la prueba SÍ se detecta (mayúsculas, tildes, puntuación y saltos de línea no lo esconden); los nombres reales nunca se reconstruyen aquí', () => {
    const lista = new Set([huella('zoila ventura quiroz'), huella('zoila ventura')]);
    expect(coincidencias('Cliente: ZOILA Ventura.', lista)).toBe(1);
    expect(coincidencias('«zoíla ventura»', lista)).toBe(1);
    expect(coincidencias('Zoila\nVentura\nQuiroz', lista)).toBe(2);
    expect(coincidencias('Cliente: Zoila Ventura.')).toBe(0);   // y no está en la lista real
  });
  it('un nombre inventado no coincide', () => {
    expect(coincidencias('Juan Pérez, ana gómez y MARÍA LÓPEZ')).toBe(0);
  });
});
