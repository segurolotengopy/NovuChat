/**
 * TEXTOS DE LA CONSOLA (relevo de la consola §2, 20/12/2026). Recorre `web/src` y falla si un texto visible (sin
 * comentarios) dice «acá»: la consola dice «aquí». Y fija dos textos corregidos.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'web', 'src');
const sinComentarios = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/(^|[^:])\/\/[^\n]*/g, '$1');
const ACA = /(^|[^\p{L}])[Aa]cá(?![\p{L}])/u;

function archivos(dir: string): string[] {
  const salida: string[] = [];
  for (const nombre of readdirSync(dir)) {
    if (nombre === 'node_modules' || nombre === 'dist') continue;
    const ruta = join(dir, nombre);
    if (statSync(ruta).isDirectory()) salida.push(...archivos(ruta));
    else if (/\.(ts|tsx|html)$/.test(nombre)) salida.push(ruta);
  }
  return salida;
}

describe('la consola dice «aquí», no «acá»', () => {
  const lista = archivos(WEB);
  it('hay archivos que revisar', () => { expect(lista.length).toBeGreaterThan(20); });
  it('ninguna línea visible dice «acá»', () => {
    const infractores: string[] = [];
    for (const f of lista) {
      sinComentarios(readFileSync(f, 'utf8')).split('\n').forEach((l, i) => {
        if (ACA.test(l)) infractores.push(`${relative(WEB, f)}:${i + 1}`);
      });
    }
    expect(infractores).toEqual([]);
  });
  it('NIEGA: el detector sí marca «acá» y «Acá», y no «acápite»', () => {
    expect(ACA.test('desde acá no')).toBe(true);
    expect(ACA.test('Acá va')).toBe(true);
    expect(ACA.test('acápite')).toBe(false);
    expect(ACA.test('desde aquí')).toBe(false);
  });
});

describe('textos corregidos', () => {
  it('NEGATIVA: la falla de la foto ya no manda a recortar', () => {
    expect(readFileSync(join(WEB, 'modulos', 'productos', 'foto.ts'), 'utf8')).not.toContain('Recórtel');
  });
  it('NEGATIVA: la pista del logo ya no dice que se recorta', () => {
    expect(readFileSync(join(WEB, 'central', 'paginas', 'Configuracion.tsx'), 'utf8')).not.toContain('Se recorta solo');
  });
});
