/**
 * `scripts/fijar-venta-novutienda-comercio.sh` (enciende o apaga `config/pedidos.ventaANovuTienda`). Con un `node` FALSO que anota
 * sus argumentos, credenciales de gcloud FALSAS y HOME aislado. NO se toca la nube. Modelo: `envoltorios-nota-lectura.test.ts`.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { entornoDelEmulador } from '../core/entorno-del-hijo.ts';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'scripts', 'fijar-venta-novutienda-comercio.sh');
const ID_PROD = 'proy-prod-aaa1';
const ID_STG = 'proy-stg-bbb2';
const T = 'comercio-uno';
const NODE_FALSO = `#!/usr/bin/env bash
FAKE_DIR="$(dirname "$HOME")"
printf '%s\\n' "$@" >> "$FAKE_DIR/argv"
echo "nodo imprime: \${GCP_PROJECT_ID_STAGING:-} \${GCP_PROJECT_ID_PROD:-}"
`;

let dir: string; let home: string;
const argv = (): string => { try { return readFileSync(join(dir, 'argv'), 'utf8'); } catch { return ''; } };
const adc = (carpeta: string, id: string) => {
  mkdirSync(carpeta, { recursive: true });
  writeFileSync(join(carpeta, 'application_default_credentials.json'), JSON.stringify({ type: 'authorized_user', quota_project_id: id }));
};
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'envoltorio-venta-'));
  home = join(dir, 'home');
  mkdirSync(join(dir, 'bin'));
  writeFileSync(join(dir, 'bin', 'node'), NODE_FALSO); chmodSync(join(dir, 'bin', 'node'), 0o755);
  adc(join(home, '.config', 'gcloud-novuchat-prod'), ID_PROD);
  adc(join(home, '.config', 'gcloud'), ID_STG);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function correr(args: string[]) {
  const r = spawnSync('bash', [SCRIPT, ...args], {
    encoding: 'utf8', env: entornoDelEmulador(undefined, { PATH: `${join(dir, 'bin')}:/usr/bin:/bin`, HOME: home }),
  });
  return { codigo: r.status, salida: `${r.stdout}${r.stderr}` };
}
const base = ['--tenant', T, '--entorno', 'produccion'];

describe('fijar-venta-novutienda-comercio.sh', () => {
  it('NEGANDO: sin --confirmo igual, sin el aviso de NovuTienda en producción, demos y modos excluyentes: no llama a nada', () => {
    for (const a of [
      [...base, '--activar', '--aplicar'], [...base, '--activar', '--aplicar', '--confirmo', 'otro-comercio'],
      [...base, '--activar', '--aplicar', '--confirmo', T], [...base, '--activar', '--desactivar'], [...base],
      ['--tenant', 'demo-venta', '--entorno', 'staging', '--activar'],
    ]) expect(correr(a).codigo, a.join(' ')).toBe(2);
    expect(argv()).toBe('');
  });
  it('seco por omisión: llama al script de la venta sin --aplicar y no imprime ningún proyecto', () => {
    const r = correr([...base, '--activar']);
    expect(r.codigo, r.salida).toBe(0);
    expect(argv()).toContain('scripts/modulos/pedidos/fijar-venta-novutienda.mjs');
    expect(argv()).not.toContain('--aplicar');
    for (const v of [ID_PROD, ID_STG]) { expect(argv()).not.toContain(v); expect(r.salida).not.toContain(v); }
  });
});
