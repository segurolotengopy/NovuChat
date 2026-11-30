/**
 * UN MARCADOR NO VUELVE INOCENTE LA LÍNEA ENTERA (incidente del 29/11/2026, PR #1181).
 *
 * `scripts/verificar-saneo.sh` tenía `REEMPLAZAR` en PERMITIDOS y descartaba la LÍNEA completa: un id real de 16 dígitos
 * escrito al lado de `REEMPLAZAR_WABA_ID_<X>` pasó sin aviso a un repositorio público. Ahora borra los marcadores de la
 * línea y vuelve a aplicar la regla al resto. Esta prueba corre el escáner REAL (modo B) sobre un repositorio temporal:
 * pura, sin red ni emulador. Los números son ficticios y se arman en tiempo de ejecución (nunca 10 cifras seguidas aquí).
 */
import { afterAll, describe, expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CARPETA_FLUJOS_DEL_REPO } from '../lib/flujos-de-cliente';

const ESCANER = join(CARPETA_FLUJOS_DEL_REPO, '../scripts/verificar-saneo.sh');
const ID_FALSO = '73' + '6158294' + '0372846'; // 16 dígitos con forma de id, sin ceros de relleno: el escáner NO lo puede dejar pasar
const TEL_FICTICIO = '5917' + '0000001'; // forma permitida (seis ceros o más)

function correrSobre(archivos: Record<string, string>): { codigo: number; salida: string } {
  const dir = mkdtempSync(join(tmpdir(), 'saneo-marcador-'));
  try {
    mkdirSync(join(dir, 'scripts'));
    copyFileSync(ESCANER, join(dir, 'scripts', 'verificar-saneo.sh'));
    for (const [nombre, texto] of Object.entries(archivos)) writeFileSync(join(dir, nombre), texto);
    execFileSync('git', ['init', '-q'], { cwd: dir });
    const r = spawnSync('bash', [join(dir, 'scripts', 'verificar-saneo.sh'), '--patrones'], { cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH ?? '', HOME: dir, NO_COLOR: '1' } });
    return { codigo: r.status ?? -1, salida: `${r.stdout}${r.stderr}`.replace(/\x1b\[[0-9;]*m/g, '') };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('verificar-saneo: un marcador al lado no esconde un id real', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'saneo-marcador-raiz-'));
  afterAll(() => rmSync(tmp, { recursive: true, force: true }));

  it('NIEGA: un id real al lado de un marcador REEMPLAZAR_ es hallazgo', () => {
    const r = correrSobre({ 'a.js': ` *     "wabaIdEsperado": "${ID_FALSO}", // fijo: marcador REEMPLAZAR_WABA_ID_<X>\n` });
    expect(r.codigo).not.toBe(0);
    expect(r.salida).toMatch(/✗ secuencia de 10 o mas digitos/);
    expect(r.salida).toContain('a.js:1:');
  });
  it('un marcador solo, o un número ficticio permitido al lado de un marcador, NO es hallazgo', () => {
    const r = correrSobre({
      'b.js': 'const x = "REEMPLAZAR_WABA_ID_DEMO_B";\n',
      'c.js': `tel ${TEL_FICTICIO} marcador REEMPLAZAR_TEL\n`,
    });
    expect(r.salida).toMatch(/Saneo correcto: 0 hallazgos/);
    expect(r.codigo).toBe(0);
  });
});
