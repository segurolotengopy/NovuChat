/**
 * `scripts/resetear-telefono.sh`: el ÚNICO reinicio, sin variables a mano (Andres, 20/11/2026). Se prueba lo que decide el envoltorio:
 * la lista blanca sale de la tabla local, y un teléfono que no está ahí NO se resetea. El reseteo en sí lo prueba resetear-telefono-prueba.test.ts.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { entornoDelEmulador } from '../core/entorno-del-hijo.ts';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '../../../scripts/resetear-telefono.sh');
const dirs: string[] = [];
afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

function correr(filas: string[], args: string[]) {
  const dir = mkdtempSync(join(tmpdir(), 'novuchat-reset-')); dirs.push(dir);
  writeFileSync(join(dir, 'tabla.md'), ['| Marcador | Valor |', '|---|---|', ...filas].join('\n') + '\n');
  return spawnSync('bash', [SCRIPT, ...args], { encoding: 'utf8', env: entornoDelEmulador(undefined, { CONFIG_LOCAL_MD: join(dir, 'tabla.md'), RESETEAR_SOLO_LISTA: '1' }) });
}
const TEL = '59170000001';

describe('resetear-telefono.sh: la lista blanca sale de la tabla local', () => {
  it('un teléfono de la fila general pasa, sin imprimir ningún número', () => {
    const r = correr([`| \`REEMPLAZAR_TELEFONOS_DE_PRUEBA\` | ${TEL},59170000002 |`], ['--tenant', 'walisuma', '--tel', TEL]);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout + r.stderr).not.toContain(TEL);
  });
  it('la fila del comercio suma teléfonos solo para ESE comercio', () => {
    const filas = ['| `REEMPLAZAR_TELEFONOS_DE_PRUEBA_RROCA_RUBEN` | 59170000003 |'];
    expect(correr(filas, ['--tenant', 'rroca-ruben', '--tel', '59170000003']).status).toBe(0);
    expect(correr(filas, ['--tenant', 'walisuma', '--tel', '59170000003']).status).toBe(1);
  });
  it('NEGADO: un teléfono que no está en la tabla no se resetea', () => {
    const r = correr([`| \`REEMPLAZAR_TELEFONOS_DE_PRUEBA\` | ${TEL} |`], ['--tenant', 'walisuma', '--tel', '59179' + '999999']);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/NO está en la lista blanca/);
  });
  it('NEGADO: sin fila de teléfonos, o con la fila «pendiente», no corre', () => {
    expect(correr([], ['--tenant', 'walisuma', '--tel', TEL]).status).toBe(1);
    expect(correr([`| \`REEMPLAZAR_TELEFONOS_DE_PRUEBA\` | ${TEL} (pendiente) |`], ['--tenant', 'walisuma', '--tel', TEL]).status).toBe(1);
  });
  it('NEGADO: tenant o teléfono con forma inválida', () => {
    const f = [`| \`REEMPLAZAR_TELEFONOS_DE_PRUEBA\` | ${TEL} |`];
    expect(correr(f, ['--tenant', '../x', '--tel', TEL]).status).toBe(2);
    expect(correr(f, ['--tenant', 'walisuma', '--tel', '12ab']).status).toBe(2);
    expect(correr(f, ['--tenant', 'walisuma']).status).toBe(2);
  });
});

describe('resetear-telefono.sh: la lista cerrada de flujos de n8n', () => {
  // n8n simulado en 127.0.0.1 y un `node` falso que solo deja pasar la lectura de la tabla de nombres fijos: el reseteo en sí no corre.
  async function cuantosEnLaListaCerrada(nombres: string[]): Promise<string> {
    const flujos = nombres.map((name, i) => ({ id: `id-${i}`, name }));
    const srv = createServer((_q, r) => { r.setHeader('content-type', 'application/json'); r.end(JSON.stringify({ data: flujos })); });
    await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok));
    try {
      const dir = mkdtempSync(join(tmpdir(), 'novuchat-reset-')); dirs.push(dir);
      writeFileSync(join(dir, 'tabla.md'), ['| Marcador | Valor |', '|---|---|', `| \`REEMPLAZAR_TELEFONOS_DE_PRUEBA\` | ${TEL} |`].join('\n') + '\n');
      const puerto = (srv.address() as { port: number }).port;
      writeFileSync(join(dir, 'env'), `N8N_BASE_URL=http://127.0.0.1:${puerto}\nN8N_API_KEY=clave-de-prueba\n`);
      mkdirSync(join(dir, 'bin'));
      writeFileSync(join(dir, 'bin', 'node'), `#!/bin/bash\n[ "$1" = "--input-type=module" ] && exec "${process.execPath}" "$@"\nexit 0\n`);
      chmodSync(join(dir, 'bin', 'node'), 0o755);
      const extra = { CONFIG_LOCAL_MD: join(dir, 'tabla.md'), ENV_N8N: join(dir, 'env'), PATH: `${join(dir, 'bin')}:${process.env['PATH'] ?? ''}` };
      const r = await new Promise<{ out: string }>((ok) => {
        const h = spawn('bash', [SCRIPT, '--tenant', 'ceami-demo', '--tel', TEL], { env: entornoDelEmulador(undefined, extra) });
        let out = ''; h.stdout.on('data', (d) => { out += d; }); h.stderr.on('data', (d) => { out += d; });
        h.on('close', () => ok({ out }));
      });
      expect(r.out).not.toContain(TEL);
      return /lista cerrada: (\d+)/.exec(r.out)?.[1] ?? 'sin línea';
    } finally { srv.close(); }
  }
  it('admite los que empiezan por «NovuChat» y el nombre fijo exacto de la tabla (CEAMI)', async () => {
    expect(await cuantosEnLaListaCerrada(['NovuChat — Algo (x)', 'CEAMI Calacoto (demostración de NovuChat)'])).toBe('2');
  });
  it('NEGADO: un flujo ajeno, o de nombre parecido al fijo, queda fuera de la lista cerrada', async () => {
    expect(await cuantosEnLaListaCerrada(['Flujo ajeno', 'CEAMI Calacoto (otra cosa)', 'X CEAMI Calacoto (demostración de NovuChat)', 'CEAMI Calacoto (demostración de NovuChat) '])).toBe('0');
  });
});
