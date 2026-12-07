/**
 * `publicar-flujo.sh --ubicar`: modo de SOLO LECTURA que halla el flujo vivo por su nombre EXACTO (filtro `name` de la API, pagina chica,
 * nextCursor) y, con --aplicar y --env-nuevo, escribe un .env con su id. Corre el script real contra un curl falso propio (sin red ni n8n):
 * el falso anota cada llamada con su método, su URL y lo que viajó por la entrada estándar, y sirve páginas de un directorio.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { entornoDelEmulador } from './entorno-del-hijo.ts';

const AQUI = dirname(fileURLToPath(import.meta.url));
const REPO = join(AQUI, '..', '..', '..');
const CLAVE = 'clave-de-prueba-que-no-debe-salir';
const NOMBRE = 'NovuChat — Venta mínima (v0) — QTaco 3727';

const CURL_FALSO = `#!/usr/bin/env bash
[ -n "\${REGISTRO_CURL:-}" ] || { echo "curl falso: solo para publicar-flujo-ubicar.test.ts" >&2; exit 97; }
metodo=GET; salida=""; url=""; args=("$@")
for ((i = 0; i < \${#args[@]}; i++)); do
  a="\${args[i]}"; sig="\${args[i + 1]:-}"
  case "$a" in
    -X | --request) metodo="$sig"; i=$((i + 1)) ;;
    -d | --data | --data-* | --json) [ "$metodo" = GET ] && metodo=POST; i=$((i + 1)) ;;
    -o | --output) salida="$sig"; i=$((i + 1)) ;;
    -w | --write-out | -H | --header | --max-time | -m) i=$((i + 1)) ;;
    http*://*) url="$a" ;;
  esac
done
entrada=""; case " $* " in *" @- "*) entrada=$(cat) ;; esac
printf '%s %s ‹%s›\\n' "$metodo" "$url" "$entrada" >> "$REGISTRO_CURL"
pagina="inicio"; case "$url" in *cursor=*) pagina="\${url##*cursor=}"; pagina="\${pagina%%&*}" ;; esac
codigo="\${CODIGO_LISTA:-200}"
cuerpo=$(cat "$PAGINAS/$pagina.json" 2>/dev/null || echo '{"data":[]}')
if [ -n "$salida" ]; then printf '%s' "$cuerpo" > "$salida"; fi
printf '%s' "$codigo"
`;

const vivo = (id: string, name: string, nodos = 3, active = true) =>
  ({ id, name, active, nodes: Array.from({ length: nodos }, (_, i) => ({ name: `n${i}` })), connections: {} });

describe('publicar-flujo.sh --ubicar', () => {
  let dir: string; let raiz: string; let registro: string; let paginas: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'publicar-ubicar-'));
    raiz = join(dir, 'repo'); paginas = join(dir, 'paginas');
    mkdirSync(join(raiz, 'scripts'), { recursive: true });
    mkdirSync(join(raiz, 'Flujos')); mkdirSync(join(dir, 'bin')); mkdirSync(paginas);
    copyFileSync(join(REPO, 'scripts', 'publicar-flujo.sh'), join(raiz, 'scripts', 'publicar-flujo.sh'));
    if (existsSync(join(REPO, 'scripts', 'lib'))) cpSync(join(REPO, 'scripts', 'lib'), join(raiz, 'scripts', 'lib'), { recursive: true });
    writeFileSync(join(dir, 'bin', 'curl'), CURL_FALSO);
    chmodSync(join(dir, 'bin', 'curl'), 0o755);
    registro = join(dir, 'curl.log'); writeFileSync(registro, '');
    writeFileSync(join(raiz, 'Flujos', 'f.json'), JSON.stringify({ name: NOMBRE, nodes: [], connections: {} }));
    writeFileSync(join(raiz, '.env.ref'),
      `N8N_BASE_URL=https://n8n.invalid\nN8N_API_KEY=${CLAVE}\nN8N_WORKFLOW_ID=REF1\nN8N_WEBHOOK_PATH=ruta-del-otro\nN8N_WEBHOOK_URL=https://x/webhook/ruta-del-otro\nOTRA=valor\n`,
      { mode: 0o600 });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const pagina = (nombre: string, cuerpo: unknown) => writeFileSync(join(paginas, `${nombre}.json`), JSON.stringify(cuerpo));
  function correr(args: string[], extra: Record<string, string> = {}) {
    const r = spawnSync('bash', ['scripts/publicar-flujo.sh', '--env', '.env.ref', '--flujo', 'Flujos/f.json', ...args], {
      cwd: raiz, encoding: 'utf8',
      env: entornoDelEmulador(undefined, {
        PATH: `${join(dir, 'bin')}:${process.env.PATH ?? ''}`, HOME: dir, BASH_ENV: '', ENV: '',
        REGISTRO_CURL: registro, PAGINAS: paginas,
        HTTPS_PROXY: 'http://127.0.0.1:1', HTTP_PROXY: 'http://127.0.0.1:1', NO_PROXY: '', ...extra,
      }),
    });
    return { codigo: r.status, salida: `${r.stdout}${r.stderr}` };
  }
  const llamadas = () => readFileSync(registro, 'utf8').split('\n').filter(Boolean);

  it('una coincidencia en seco: informa nombre, nodos, activo e id; no escribe archivos; usa el filtro name y limit chico; solo GET', () => {
    pagina('inicio', { data: [vivo('Zk9', NOMBRE, 45, true)] });
    const r = correr(['--ubicar', '--env-nuevo', '.env.nuevo']);
    expect(r.codigo, r.salida).toBe(0);
    expect(r.salida).toContain(NOMBRE);
    expect(r.salida).toMatch(/id: Zk9/);
    expect(r.salida).toMatch(/nodos: 45/);
    expect(r.salida).toMatch(/activo: si/);
    expect(r.salida).toMatch(/Seco/);
    expect(existsSync(join(raiz, '.env.nuevo'))).toBe(false);
    const ll = llamadas();
    expect(ll).toHaveLength(1);
    expect(ll[0]).toMatch(/^GET https:\/\/n8n\.invalid\/api\/v1\/workflows\?limit=20&name=NovuChat/);
    expect(ll[0]).not.toMatch(/limit=250/);
  });

  it('con --aplicar y --env-nuevo: escribe 0600 con el id hallado, copia el resto y NO hereda la ruta ni la URL de webhook del de referencia', () => {
    pagina('inicio', { data: [vivo('Zk9', NOMBRE)] });
    const r = correr(['--ubicar', '--env-nuevo', '.env.nuevo', '--aplicar']);
    expect(r.codigo, r.salida).toBe(0);
    const ruta = join(raiz, '.env.nuevo');
    const t = readFileSync(ruta, 'utf8');
    expect(statSync(ruta).mode & 0o777).toBe(0o600);
    expect(t).toMatch(/^N8N_WORKFLOW_ID=Zk9$/m);
    expect(t).not.toMatch(/REF1/);
    expect(t).not.toMatch(/N8N_WEBHOOK/);
    expect(t).not.toMatch(/ruta-del-otro/);
    expect(t).toMatch(/^OTRA=valor$/m);
    expect(t).toContain(`N8N_API_KEY=${CLAVE}`);
    expect(r.salida).not.toContain(CLAVE);
  });

  it('cero coincidencias: aborta con código distinto de 0 y no escribe', () => {
    pagina('inicio', { data: [] });
    const r = correr(['--ubicar', '--env-nuevo', '.env.nuevo', '--aplicar']);
    expect(r.codigo).not.toBe(0);
    expect(r.salida).toMatch(/Ningun flujo vivo/);
    expect(existsSync(join(raiz, '.env.nuevo'))).toBe(false);
  });

  it('un nombre parecido pero no igual no cuenta (subcadena, mayúsculas, espacio final)', () => {
    pagina('inicio', { data: [vivo('A1', `${NOMBRE} copia`), vivo('A2', NOMBRE.toLowerCase()), vivo('A3', `${NOMBRE} `), vivo('A4', 'NovuChat — Venta mínima (v0)')] });
    const r = correr(['--ubicar', '--env-nuevo', '.env.nuevo', '--aplicar']);
    expect(r.codigo).not.toBe(0);
    expect(r.salida).toMatch(/Ningun flujo vivo/);
    expect(existsSync(join(raiz, '.env.nuevo'))).toBe(false);
  });

  it('dos coincidencias (también en páginas distintas, por nextCursor): aborta, lista los ids y no escribe', () => {
    pagina('inicio', { data: [vivo('A1', NOMBRE), vivo('X', 'otro')], nextCursor: 'pag2' });
    pagina('pag2', { data: [vivo('B2', NOMBRE, 5, false)] });
    const r = correr(['--ubicar', '--env-nuevo', '.env.nuevo', '--aplicar']);
    expect(r.codigo).not.toBe(0);
    expect(r.salida).toMatch(/Hay 2 flujos vivos/);
    expect(r.salida).toMatch(/A1/);
    expect(r.salida).toMatch(/B2/);
    expect(existsSync(join(raiz, '.env.nuevo'))).toBe(false);
    expect(llamadas()).toHaveLength(2);
    expect(llamadas()[1]).toMatch(/cursor=pag2/);
  });

  it('una coincidencia en la segunda página se halla siguiendo nextCursor', () => {
    pagina('inicio', { data: [vivo('X', 'otro')], nextCursor: 'pag2' });
    pagina('pag2', { data: [vivo('B2', NOMBRE, 7, false)] });
    const r = correr(['--ubicar']);
    expect(r.codigo, r.salida).toBe(0);
    expect(r.salida).toMatch(/id: B2/);
    expect(r.salida).toMatch(/activo: no/);
  });

  it('el .env nuevo ya existente no se pisa, ni con --aplicar ni con --forzar', () => {
    pagina('inicio', { data: [vivo('Zk9', NOMBRE)] });
    writeFileSync(join(raiz, '.env.nuevo'), 'N8N_WORKFLOW_ID=viejo\n', { mode: 0o600 });
    const r = correr(['--ubicar', '--env-nuevo', '.env.nuevo', '--aplicar']);
    expect(r.codigo).not.toBe(0);
    expect(r.salida).toMatch(/Ya existe \.env\.nuevo: no se pisa/);
    expect(readFileSync(join(raiz, '.env.nuevo'), 'utf8')).toBe('N8N_WORKFLOW_ID=viejo\n');
    const f = correr(['--ubicar', '--env-nuevo', '.env.nuevo', '--aplicar', '--forzar']);
    expect(f.codigo).toBe(2);
    expect(readFileSync(join(raiz, '.env.nuevo'), 'utf8')).toBe('N8N_WORKFLOW_ID=viejo\n');
  });

  it('nunca envía una escritura a n8n y la llave viaja solo por la entrada estándar, nunca por argumentos ni en la salida', () => {
    pagina('inicio', { data: [vivo('A1', NOMBRE), vivo('B2', NOMBRE)] });
    const r = correr(['--ubicar', '--aplicar', '--env-nuevo', '.env.nuevo']);
    for (const l of llamadas()) {
      expect(l).toMatch(/^GET /);
      expect(l).toMatch(new RegExp(`‹X-N8N-API-KEY: ${CLAVE}›$`));
      expect(l.replace(/‹.*›$/, '')).not.toContain(CLAVE);
    }
    expect(r.salida).not.toContain(CLAVE);
  });

  it('error HTTP de la lista: aborta sin escribir y sin mostrar la llave', () => {
    pagina('inicio', { data: [vivo('A1', NOMBRE)] });
    const r = correr(['--ubicar', '--env-nuevo', '.env.nuevo', '--aplicar'], { CODIGO_LISTA: '401' });
    expect(r.codigo).not.toBe(0);
    expect(r.salida).toMatch(/HTTP 401/);
    expect(existsSync(join(raiz, '.env.nuevo'))).toBe(false);
    expect(r.salida).not.toContain(CLAVE);
  });

  it.each([['--crear'], ['--encender'], ['--apagar'], ['--reiniciar-estado'], ['--activar'], ['--borrar']])(
    'combinado con %s: aborta con 2 sin llamar a n8n ni escribir', (otro) => {
      pagina('inicio', { data: [vivo('A1', NOMBRE)] });
      const r = correr(['--ubicar', otro, '--env-nuevo', '.env.nuevo', '--aplicar']);
      expect(r.codigo, r.salida).toBe(2);
      expect(r.salida).toMatch(/solo lectura/);
      expect(llamadas()).toEqual([]);
      expect(existsSync(join(raiz, '.env.nuevo'))).toBe(false);
    });
});
