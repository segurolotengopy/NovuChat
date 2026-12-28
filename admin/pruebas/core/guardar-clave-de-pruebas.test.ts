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
    if not escrita and b"presione Enter" in salida:
        time.sleep(0.2); os.write(fd, clave.encode().decode("unicode_escape").encode()); escrita = True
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

/** Lo pegado admite `\\n` y `\\x03` (Ctrl+C). El script se lanza desde un bash interactivo, como lo hace una persona. */
function correr(clave: string, estado: string, ...args: string[]): { rc: number | null; salida: string } {
  return pegar(`${clave}\\n`, estado, args);
}
function pegar(pegado: string, estado: string, args: string[] = [], entorno: Record<string, string> = {}, espera = 0, antes = ''): { rc: number | null; salida: string } {
  writeFileSync(join(raiz, 'bin/node'), `#!/bin/bash\nenv > ${join(raiz, 'bin/entorno')}\ncat > /dev/null\nsleep ${espera}\necho ${estado}\n`);
  chmodSync(join(raiz, 'bin/node'), 0o755);
  const r = spawnSync('python3', ['-I', '-c', PTY, pegado, 'bash', '--norc', '--noprofile', '-i', '-c', `${antes}${['scripts/guardar-clave-de-pruebas.sh', ...args].join(' ')}; rc=$?; stty -a | grep -oE -- '-?(echo|icanon) '; stty -icanon min 1 time 0; IFS= read -r -t 0.5 -n 200 resto; echo "resto=[$resto]"; exit $rc`],
    { encoding: 'utf8', cwd: raiz, env: { ...entorno, PATH: `${join(raiz, 'bin')}:/usr/bin:/bin`, HOME: raiz } });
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

  it.each([['un salto de línea antes', `\\n${FALSA}\\n`], ['un segundo pegado', `${FALSA}\\n${FALSA}\\n`], ['un segundo pegado sin Enter', `${FALSA}\\n${FALSA}`], ['un espacio al final', `${FALSA} \\n`]])(
    'con %s la guarda igual, no la muestra y no la deja caer en la terminal', (_, pegado) => {
      const r = pegar(pegado, '200', [], {}, 0.5);
      expect(r.rc).toBe(0);
      expect(r.salida).not.toContain(FALSA);
      expect(r.salida).toContain('resto=[]');
      expect(r.salida).toMatch(/(^|\s)echo /m);
      expect(r.salida).toMatch(/(^|\s)icanon /m);
      expect(readFileSync(destino, 'utf8')).toBe(`ANTHROPIC_API_KEY=${FALSA}\n`);
    });

  it('un texto equivocado seguido de la clave sin Enter tampoco la deja caer en la terminal', () => {
    const r = pegar(`hola\\n${FALSA}`, '200');
    expect(r.rc).toBe(1);
    expect(r.salida).not.toContain(FALSA);
    expect(r.salida).toContain('resto=[]');
  });

  it('SIGTERM con la clave a medio pegar, y dos Ctrl+C seguidos, dejan la terminal como estaba y sin la clave', () => {
    // El TERM se manda solo al script, desde un proceso aparte que lo busca por la carpeta temporal de esta prueba.
    const matar = `(sleep 1.2; for p in $(pgrep -f guardar-clave-de-pruebas.sh); do [ "$(readlink /proc/$p/cwd)" = "${raiz}" ] && grep -qz '^scripts/guardar' /proc/$p/cmdline && kill -TERM $p; done) & `;
    for (const [pegado, antes] of [[FALSA, matar], ['\\x03\\x03', '']] as const) {
      const r = pegar(pegado, '200', [], {}, 0, antes);
      expect(r.salida).not.toContain(FALSA);
      expect(r.salida).not.toMatch(/-echo |-icanon /);
      expect(readdirSync(raiz).filter((f) => f.startsWith('.env'))).toEqual([]);
    }
  }, 30_000);

  it.each([['al pegar', '\\x03', 0], ['mientras se comprueba', `${FALSA}\\n`, 0]])('con Ctrl+C %s no queda ningún archivo', (cuando, pegado) => {
    const r = cuando === 'al pegar' ? pegar(pegado, '200') : pegar(`${pegado}\\x03`, '200', [], {}, 1);
    expect(r.salida).not.toContain(FALSA);
    expect(readdirSync(raiz).filter((f) => f.startsWith('.env'))).toEqual([]);
  });

  it('la comprobación no hereda el entorno, ni la clave aunque la variable ya viniera exportada', () => {
    expect(pegar(`${FALSA}\\n`, '200', [], { clave: 'previa', NODE_DEBUG: 'stream', NODE_TLS_REJECT_UNAUTHORIZED: '0', SHELLOPTS: 'allexport' }).rc).toBe(0);
    const entorno = readFileSync(join(raiz, 'bin/entorno'), 'utf8');
    expect(entorno).not.toMatch(/NODE_|clave=/);
    expect(entorno).not.toContain(FALSA);
  });

  it('se niega si git no ignora el destino', () => {
    writeFileSync(join(raiz, '.gitignore'), 'bin/\n');
    expect(correr(FALSA, '200').rc).toBe(1);
    expect(existsSync(destino)).toBe(false);
  });
});
