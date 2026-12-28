/** `scripts/guardar-clave-de-pruebas.sh`: en un repositorio temporal, con un `node` falso y una terminal simulada por Python. Ninguna clave es real y nada sale a la red. */
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RAIZ_REPO } from './fuente-vm';

const FALSA = ['sk', 'ant', 'x'.repeat(30)].join('-');
const PTY = `
import os, pty, sys, time
clave, orden = sys.argv[1], sys.argv[2:]
pid, fd = pty.fork()
if pid == 0: os.execvp(orden[0], orden)
salida, escrita = b"", False
while True:
    try: d = os.read(fd, 4096)
    except OSError: break
    if not d: break
    salida += d
    if not escrita and b"Pegue la clave" in salida:
        time.sleep(0.2); os.write(fd, clave.encode() + b"\\n"); escrita = True
sys.stdout.write(salida.decode())
sys.exit(os.waitstatus_to_exitcode(os.waitpid(pid, 0)[1]))
`;

let raiz = '';
let destino = '';
beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), 'clave-pruebas-'));
  destino = join(raiz, '.env.haiku-pruebas');
  execFileSync('git', ['init', '-q', raiz]);
  mkdirSync(join(raiz, 'scripts')); mkdirSync(join(raiz, 'bin'));
  writeFileSync(join(raiz, '.gitignore'), '.env.*\nbin/\n');
  copyFileSync(join(RAIZ_REPO, 'scripts/guardar-clave-de-pruebas.sh'), join(raiz, 'scripts/guardar-clave-de-pruebas.sh'));
  chmodSync(join(raiz, 'scripts/guardar-clave-de-pruebas.sh'), 0o755);
});
afterEach(() => { rmSync(raiz, { recursive: true, force: true }); });

function correr(clave: string, estado: string, ...args: string[]): { rc: number | null; salida: string } {
  writeFileSync(join(raiz, 'bin/node'), `#!/bin/bash\ncat > /dev/null\necho ${estado}\n`);
  chmodSync(join(raiz, 'bin/node'), 0o755);
  const r = spawnSync('python3', ['-I', '-c', PTY, clave, join(raiz, 'scripts/guardar-clave-de-pruebas.sh'), ...args],
    { encoding: 'utf8', env: { PATH: `${join(raiz, 'bin')}:/usr/bin:/bin`, HOME: raiz } });
  return { rc: r.status, salida: r.stdout + r.stderr };
}

describe('guardar-clave-de-pruebas.sh', () => {
  it('guarda una clave aceptada, con permisos 600 y sin mostrarla', () => {
    const r = correr(FALSA, '200');
    expect(r.salida).toContain('guardada y comprobada');
    expect(r.rc).toBe(0);
    expect(r.salida).not.toContain(FALSA);
    expect(readFileSync(destino, 'utf8')).toBe(`ANTHROPIC_API_KEY=${FALSA}\n`);
    expect(statSync(destino).mode & 0o777).toBe(0o600);
  });

  it.each([['una clave que Anthropic rechaza', FALSA, '401'], ['sin respuesta de Anthropic', FALSA, 'sin_respuesta'], ['un texto que no es una clave', 'hola', '200']])(
    'con %s no escribe nada ni la muestra', (_, clave, estado) => {
      const r = correr(clave, estado);
      expect(r.rc).toBe(1);
      expect(r.salida).not.toContain(clave);
      expect(readdirSync(raiz).filter((f) => f.startsWith('.env'))).toEqual([]);
    });

  it('no pisa la anterior sin --reemplazar, y si la nueva falla la anterior queda', () => {
    writeFileSync(destino, 'ANTHROPIC_API_KEY=anterior\n');
    expect(correr(FALSA, '200').rc).toBe(1);
    expect(correr(FALSA, '401', '--reemplazar').rc).toBe(1);
    expect(readFileSync(destino, 'utf8')).toBe('ANTHROPIC_API_KEY=anterior\n');
    expect(correr(FALSA, '200', '--reemplazar').rc).toBe(0);
    expect(readFileSync(destino, 'utf8')).toContain(FALSA);
  });

  it('se niega si git no ignora el destino', () => {
    writeFileSync(join(raiz, '.gitignore'), 'bin/\n');
    expect(correr(FALSA, '200').rc).toBe(1);
    expect(existsSync(destino)).toBe(false);
  });
});
