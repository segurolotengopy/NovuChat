/**
 * `scripts/crear-credencial-anthropic.sh`: crea en n8n la credencial `anthropicApi` «Anthropic NovuChat».
 * Seco por omisión; la clave se pide por stdin/terminal (sin eco) y nunca se imprime.
 *
 * Se prueba NEGANDO, con HOME aislado y un `curl` FALSO en el PATH (sin red ni n8n real). El falso registra
 * cada llamada (argumentos, configuración -K y cuerpo por stdin) en una carpeta temporal.
 *
 * Lo que se cierra:
 *  - sin --env falla (sale 2) y sin llamar a la red;
 *  - el seco solo hace GET, no pide la clave y no escribe;
 *  - una clave con mala forma aborta sin mostrarse y sin POST;
 *  - --aplicar manda el cuerpo correcto y la clave nunca sale por stdout ni stderr ni por los argumentos de curl;
 *  - un nombre existente (de cualquier tipo) aborta;
 *  - --tambien-env rechaza un archivo no ignorado o que no se llama .env*, y no duplica la variable.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, statSync, symlinkSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { entornoDelEmulador } from './entorno-del-hijo.ts';

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = join(AQUI, '..', '..', '..');
const SCRIPT = join(RAIZ, 'scripts', 'crear-credencial-anthropic.sh');

const N8N_KEY = 'llave-api-de-n8n-xyz';
// Armada en ejecución: ningún literal coincide con el patrón de tokens de verificar-saneo.
const CLAVE = ['sk', 'ant', 'api03'].join('-') + '-' + 'A'.repeat(40);
const NOMBRE = 'Anthropic NovuChat';

const CURL_FALSO = `#!/usr/bin/env bash
d="$FAKE_DIR"; n=$(( $(ls "$d"/llamada-*.args 2>/dev/null | wc -l) + 1 ))
printf '%s\\n' "$@" > "$d/llamada-$n.args"
metodo=GET; url=""; cfg=""; stdin=0; cuerpo=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    -X) metodo="$2"; shift 2 ;;
    -H) if [[ "$2" == @- ]]; then cfg=-; fi; shift 2 ;;
    --data-binary) cuerpo="$2"; stdin=1; shift 2 ;;
    -w|--max-time|--noproxy) shift 2 ;;
    -*) shift ;;
    *) url="$1"; shift ;;
  esac
done
[[ -n "$cfg" ]] && cat > "$d/llamada-$n.cfg"
[[ $stdin -eq 1 ]] && cat "\${cuerpo#@}" > "$d/llamada-$n.body"
printf '%s %s\\n' "$metodo" "$url" > "$d/llamada-$n.linea"
if [[ "$metodo" == POST && "$(cat "$d/post.code" 2>/dev/null || echo 201)" != 2* ]]; then
  printf '%s\\n%s' "$(cat "$d/llamada-$n.body")" "$(cat "$d/post.code")"
elif [[ "$metodo" == POST ]]; then
  printf '{"id":"cred1234","name":"x","type":"anthropicApi"}\\n%s' "$(cat "$d/post.code" 2>/dev/null || echo 201)"
else
  printf '%s\\n%s' "$(cat "$d/get.json")" "$(cat "$d/get.code" 2>/dev/null || echo 200)"
fi
`;

let dir = '';
let fake = '';
let home = '';
let envFile = '';

beforeEach(() => {
  dir = mkdtempSync(join(AQUI, '.tmp-anthropic-'));
  fake = join(dir, 'fake');
  home = join(dir, 'home');
  mkdirSync(fake);
  mkdirSync(home);
  mkdirSync(join(dir, 'bin'));
  writeFileSync(join(dir, 'bin', 'curl'), CURL_FALSO);
  chmodSync(join(dir, 'bin', 'curl'), 0o755);
  writeFileSync(join(fake, 'get.json'), JSON.stringify({ data: [{ id: '1', name: 'Otra', type: 'httpHeaderAuth' }] }));
  envFile = join(dir, 'n8n.env');
  writeFileSync(envFile, `N8N_BASE_URL=https://n8n.ejemplo.test\nN8N_API_KEY=${N8N_KEY}\n`);
});
afterEach(() => { rmSync(dir, { recursive: true, force: true }); });

function correr(args: string[], entrada = '') {
  const r = spawnSync('bash', [SCRIPT, ...args], {
    input: entrada, encoding: 'utf8', cwd: dir,
    env: entornoDelEmulador(undefined, { PATH: `${join(dir, 'bin')}:${process.env.PATH ?? ''}`, HOME: home, FAKE_DIR: fake }),
  });
  return { codigo: r.status, salida: (r.stdout ?? '') + (r.stderr ?? ''), stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}
const lineas = () => readdirSync(fake).filter((f) => f.endsWith('.linea')).sort().map((f) => readFileSync(join(fake, f), 'utf8').trim());
const argsTodos = () => readdirSync(fake).filter((f) => f.endsWith('.args')).map((f) => readFileSync(join(fake, f), 'utf8')).join('\n');

describe('crear-credencial-anthropic.sh', () => {
  it('sin --env falla con su uso y no llama a la red', () => {
    const r = correr([]);
    expect(r.codigo).toBe(2);
    expect(r.salida).toContain('--env');
    expect(lineas()).toEqual([]);
  });

  it('el seco solo lista (GET), no pide la clave ni escribe', () => {
    const r = correr(['--env', envFile], CLAVE + '\n');
    expect(r.codigo).toBe(0);
    expect(r.salida).toContain('no se pidió la clave');
    expect(lineas().every((l) => l.startsWith('GET '))).toBe(true);
    expect(lineas().length).toBeGreaterThan(0);
    expect(r.salida).not.toContain(CLAVE);
    expect(r.salida).not.toContain(N8N_KEY);
  });

  it('el seco dice si GET /credentials no existe en esa versión', () => {
    writeFileSync(join(fake, 'get.code'), '405');
    const r = correr(['--env', envFile]);
    expect(r.codigo).toBe(0);
    expect(r.salida).toContain('no existe en esta versión');
  });

  it('con --aplicar y la lista inexistente se niega sin POST', () => {
    writeFileSync(join(fake, 'get.code'), '404');
    const r = correr(['--env', envFile, '--aplicar'], CLAVE + '\n');
    expect(r.codigo).toBe(1);
    expect(lineas().some((l) => l.startsWith('POST'))).toBe(false);
  });

  it('una clave con mala forma aborta sin mostrarse y sin POST', () => {
    const mala = ['sk', 'ant', 'corta'].join('-');
    const r = correr(['--env', envFile, '--aplicar'], mala + '\n');
    expect(r.codigo).toBe(1);
    expect(r.salida).toContain('forma esperada');
    expect(r.salida).not.toContain(mala);
    expect(lineas().some((l) => l.startsWith('POST'))).toBe(false);
  });

  it('--aplicar manda el cuerpo correcto y la clave nunca sale por pantalla ni por argumentos', () => {
    const r = correr(['--env', envFile, '--aplicar'], CLAVE + '\n');
    expect(r.codigo).toBe(0);
    expect(r.salida).not.toContain(CLAVE);
    expect(r.salida).not.toContain(N8N_KEY);
    expect(argsTodos()).not.toContain(CLAVE);
    expect(argsTodos()).not.toContain(N8N_KEY);
    const post = readdirSync(fake).filter((f) => f.endsWith('.linea')).find((f) => readFileSync(join(fake, f), 'utf8').startsWith('POST'));
    expect(post).toBeDefined();
    const base = (post ?? '').replace('.linea', '');
    expect(readFileSync(join(fake, `${base}.linea`), 'utf8')).toContain('https://n8n.ejemplo.test/api/v1/credentials');
    expect(JSON.parse(readFileSync(join(fake, `${base}.body`), 'utf8'))).toEqual({
      name: NOMBRE, type: 'anthropicApi',
      data: { apiKey: CLAVE, url: 'https://api.anthropic.com', header: false, headerName: '', headerValue: '' },
    });
    expect(readFileSync(join(fake, `${base}.cfg`), 'utf8')).toContain(`X-N8N-API-KEY: ${N8N_KEY}`);
  });

  it('un error de la API que repite la clave sale filtrado', () => {
    writeFileSync(join(fake, 'post.code'), '400');
    const r = correr(['--env', envFile, '--aplicar'], CLAVE + '\n');
    expect(r.codigo).toBe(3);
    expect(r.salida).not.toContain(CLAVE);
    expect(r.salida).toContain('sk-ant-***');
  });

  it('un nombre existente aborta, sea del mismo tipo o de otro', () => {
    for (const type of ['anthropicApi', 'httpHeaderAuth']) {
      writeFileSync(join(fake, 'get.json'), JSON.stringify({ data: [{ id: '9', name: NOMBRE, type }] }));
      const r = correr(['--env', envFile, '--aplicar'], CLAVE + '\n');
      expect(r.codigo).toBe(1);
      expect(r.salida).toContain('ya existe');
      expect(lineas().some((l) => l.startsWith('POST'))).toBe(false);
    }
  });

  it('--nombre cambia el nombre de la credencial', () => {
    const r = correr(['--env', envFile, '--nombre', 'Otro nombre', '--aplicar'], CLAVE + '\n');
    expect(r.codigo).toBe(0);
    const cuerpos = readdirSync(fake).filter((f) => f.endsWith('.body'));
    expect(JSON.parse(readFileSync(join(fake, cuerpos[0] ?? ''), 'utf8')).name).toBe('Otro nombre');
  });

  describe('--tambien-env', () => {
    it('rechaza un archivo que git no ignora', () => {
      // `.env.example` es la excepción que .gitignore deja versionable.
      const r = correr(['--env', envFile, '--aplicar', '--tambien-env', join(RAIZ, '.env.example')], CLAVE + '\n');
      expect(r.codigo).toBe(2);
      expect(r.salida).toContain('ignorado');
      expect(lineas()).toEqual([]);
    });

    it('rechaza un archivo que no se llama .env*', () => {
      const r = correr(['--env', envFile, '--aplicar', '--tambien-env', join(dir, 'secreto.txt')], CLAVE + '\n');
      expect(r.codigo).toBe(2);
      expect(r.salida).toContain('.env*');
    });

    it('agrega la variable una sola vez y no duplica', () => {
      const destino = join(dir, '.env.bateria');
      writeFileSync(destino, 'OTRA=1');
      expect(correr(['--env', envFile, '--aplicar', '--tambien-env', destino], CLAVE + '\n').codigo).toBe(0);
      const t1 = readFileSync(destino, 'utf8');
      expect(t1).toBe(`OTRA=1\nANTHROPIC_API_KEY=${CLAVE}\n`);
      // segunda corrida: el nombre ya existe en n8n falso solo si lo simulamos; aquí se cambia el nombre.
      const r2 = correr(['--env', envFile, '--nombre', 'Anthropic Dos', '--aplicar', '--tambien-env', destino], CLAVE + '\n');
      expect(r2.codigo).toBe(0);
      expect(r2.salida).not.toContain(CLAVE);
      expect(readFileSync(destino, 'utf8')).toBe(t1);
    });

    it('crea el archivo con modo 600 si no existía', () => {
      const destino = join(dir, '.env.nuevo');
      expect(correr(['--env', envFile, '--aplicar', '--tambien-env', destino], CLAVE + '\n').codigo).toBe(0);
      expect(existsSync(destino)).toBe(true);
      expect(statSync(destino).mode & 0o777).toBe(0o600);
    });

    it('un archivo previo en modo 644 termina en 600', () => {
      const destino = join(dir, '.env.previo');
      writeFileSync(destino, 'OTRA=1\n');
      chmodSync(destino, 0o644);
      expect(correr(['--env', envFile, '--aplicar', '--tambien-env', destino], CLAVE + '\n').codigo).toBe(0);
      expect(statSync(destino).mode & 0o777).toBe(0o600);
    });

    it('rechaza un enlace simbólico', () => {
      const real = join(dir, '.env.real');
      const enlace = join(dir, '.env.enlace');
      writeFileSync(real, 'OTRA=1\n');
      symlinkSync(real, enlace);
      const r = correr(['--env', envFile, '--aplicar', '--tambien-env', enlace], CLAVE + '\n');
      expect(r.codigo).toBe(2);
      expect(readFileSync(real, 'utf8')).toBe('OTRA=1\n');
    });
  });
});
