/**
 * `scripts/marcador-desde-receptor.sh`: copia el wabaId y la ruta de entrada de un cliente del receptor (leídos en
 * la VM) a dos filas de la tabla local, sin mostrar nunca sus valores.
 *
 * Hermética: `ssh` y `sudo` son FALSOS en el PATH (el ssh falso ejecuta el comando remoto aquí, contra una carpeta
 * de clientes de mentira bajo un HOME aislado), de modo que se prueba también el comando remoto real: la selección
 * por alias con `jq` y que `signingSecrets` no salga. Jamás toca la VM, CONFIGURACION.local.md ni red.
 * Se prueba sobre todo NEGANDO: ningún valor aparece en la salida (ni en un error), alias y marcador fuera de forma,
 * cero o dos archivos con el alias, formatos inválidos, seco sin escritura y valores fuera de los argumentos.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { entornoDelEmulador } from './entorno-del-hijo.ts';

const AQUI = dirname(fileURLToPath(import.meta.url));
const REPO = join(AQUI, '..', '..', '..');
const SCRIPT = join(REPO, 'scripts', 'marcador-desde-receptor.sh');

// Armados al vuelo: el saneo del repositorio público veta literales largos de dígitos.
const WABA = ['55501', '23456', '789'].join('');
const OTRO_WABA = ['11111', '11111', '111'].join('');
const UUID = ['a1b2c3d4', 'e5f6', '4a7b', '8c9d', '0e1f2a3b4c5d'].join('-');
const URL_OK = `https://n8n.ejemplo.test/webhook/${UUID}`;
const SECRETO_DE_FIRMA = 'firma-secreta-que-no-debe-salir';
const TABLA = ['# Valores locales (falsos)', '', '| Marcador | Valor | Nota |', '|---|---|---|', '| `REEMPLAZAR_OTRO` | otro-valor |  |', ''].join('\n');
const SUF = 'DEMO_B,CEAMI_DEMO';

let dir: string;
let carpeta: string;
let bin: string;
let local: string;
let registro: string;

const cliente = (alias: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ alias, wabaId: WABA, destinationUrl: URL_OK, signingSecrets: [SECRETO_DE_FIRMA], ...extra });

const correr = (args: string[], extra: Record<string, string> = {}) =>
  spawnSync('bash', [SCRIPT, ...args], {
    encoding: 'utf8',
    env: entornoDelEmulador(undefined, { HOME: dir, PATH: `${bin}:${process.env.PATH}`, CONFIG_LOCAL: local, REGISTRO_SSH: registro, ...extra }),
  });
const todo = (r: { stdout: string; stderr: string }) => r.stdout + r.stderr;
const base = (alias = 'cliente13', marcador = 'DEMO_B') => ['--alias', alias, '--marcador', marcador, '--sufijos', SUF];

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'desde-receptor-'));
  carpeta = join(dir, 'whatsapp-lab', 'deploy', 'receptor', 'secrets', 'clientes');
  mkdirSync(carpeta, { recursive: true });
  writeFileSync(join(carpeta, 'a.json'), cliente('cliente13'), { mode: 0o600 });
  writeFileSync(join(carpeta, 'b.json'), cliente('cliente14', { wabaId: OTRO_WABA }), { mode: 0o600 });
  bin = join(dir, 'bin');
  mkdirSync(bin);
  registro = join(dir, 'ssh-argumentos.txt');
  // ssh falso: anota sus argumentos y ejecuta el comando remoto (último argumento) en esta máquina.
  writeFileSync(join(bin, 'ssh'), '#!/usr/bin/env bash\nprintf "%s\\n" "$@" >> "$REGISTRO_SSH"\nexec bash -c "${@: -1}"\n', { mode: 0o755 });
  // sudo falso: ejecuta el comando tal cual.
  writeFileSync(join(bin, 'sudo'), '#!/usr/bin/env bash\nexec "$@"\n', { mode: 0o755 });
  chmodSync(join(bin, 'ssh'), 0o755);
  chmodSync(join(bin, 'sudo'), 0o755);
  local = join(dir, 'CONFIGURACION.local.md');
  writeFileSync(local, TABLA, { mode: 0o600 });
  chmodSync(local, 0o600);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('marcador-desde-receptor.sh', () => {
  it('en seco no escribe nada, nombra las filas y no muestra ningún valor', () => {
    const r = correr(base());
    expect(r.status).toBe(0);
    expect(readFileSync(local, 'utf8')).toBe(TABLA);
    expect(readdirSync(dir).filter((f) => f.includes('.respaldo'))).toEqual([]);
    expect(todo(r)).toContain('REEMPLAZAR_WABA_ID_DEMO_B');
    expect(todo(r)).toContain('REEMPLAZAR_RUTA_RECEPTOR_DEMO_B');
    for (const v of [WABA, UUID, URL_OK, SECRETO_DE_FIRMA]) expect(todo(r)).not.toContain(v);
  });

  it('con --aplicar escribe el wabaId y SOLO el tramo final de la ruta, sin mostrarlos', () => {
    const r = correr([...base(), '--aplicar']);
    expect(r.status).toBe(0);
    const tabla = readFileSync(local, 'utf8');
    expect(tabla).toContain(`| \`REEMPLAZAR_WABA_ID_DEMO_B\` | ${WABA} |`);
    expect(tabla).toContain(`| \`REEMPLAZAR_RUTA_RECEPTOR_DEMO_B\` | ${UUID} |`);
    expect(tabla).not.toContain('https://');
    expect(tabla).not.toContain(SECRETO_DE_FIRMA);
    for (const v of [WABA, UUID, URL_OK, SECRETO_DE_FIRMA]) expect(todo(r)).not.toContain(v);
  });

  it('solo lee el archivo del alias pedido: el otro cliente no se escribe', () => {
    correr([...base('cliente14'), '--aplicar']);
    expect(readFileSync(local, 'utf8')).toContain(`| ${OTRO_WABA} |`);
    expect(readFileSync(local, 'utf8')).not.toContain(WABA);
  });

  it('los valores no viajan por los argumentos de ssh ni los secretos de firma salen de la VM', () => {
    const r = correr([...base(), '--aplicar']);
    const args = readFileSync(registro, 'utf8');
    expect(args).toContain('oci-vm');
    expect(args).toContain('cliente13');
    for (const v of [WABA, UUID, SECRETO_DE_FIRMA]) expect(args).not.toContain(v);
    expect(args).toContain('wabaId');
    expect(args).toContain('destinationUrl');
    expect(args).not.toContain('signingSecrets');
    expect(todo(r)).not.toContain(SECRETO_DE_FIRMA);
  });

  it('no pisa una fila existente sin --reemplazar, y con --reemplazar sí; sin mostrar valores', () => {
    writeFileSync(local, `${TABLA}| \`REEMPLAZAR_WABA_ID_DEMO_B\` | viejo-valor |  |\n`, { mode: 0o600 });
    const sin = correr([...base(), '--aplicar']);
    expect(readFileSync(local, 'utf8')).toContain('viejo-valor');
    expect(todo(sin)).not.toContain(WABA);
    const con = correr([...base(), '--aplicar', '--reemplazar']);
    expect(readFileSync(local, 'utf8')).not.toContain('viejo-valor');
    expect(todo(con)).not.toContain(WABA);
  });

  it('NEGACIÓN: alias fuera de forma', () => {
    for (const a of ['cliente', 'cliente1234', 'Cliente13', 'cliente13;x', '../cliente13', 'cliente 13', '']) {
      const r = correr(['--alias', a, '--marcador', 'DEMO_B', '--sufijos', SUF, '--aplicar']);
      expect(r.status, a).not.toBe(0);
    }
    expect(readFileSync(local, 'utf8')).toBe(TABLA);
  });

  it('NEGACIÓN: marcador fuera de forma o fuera de la lista cerrada', () => {
    for (const m of ['demo_b', 'DEMO-B', 'DEMO B', 'OTRO', 'DEMO_B,X', '']) {
      const r = correr(['--alias', 'cliente13', '--marcador', m, '--sufijos', SUF, '--aplicar']);
      expect(r.status, m).not.toBe(0);
    }
    const sinLista = correr(['--alias', 'cliente13', '--marcador', 'DEMO_B', '--aplicar']);
    expect(sinLista.status).not.toBe(0);
    expect(readFileSync(local, 'utf8')).toBe(TABLA);
  });

  it('NEGACIÓN: cero archivos con ese alias, o dos, aborta sin escribir', () => {
    const cero = correr(base('cliente99'));
    expect(cero.status).not.toBe(0);
    writeFileSync(join(carpeta, 'c.json'), cliente('cliente13'), { mode: 0o600 });
    const dos = correr([...base(), '--aplicar']);
    expect(dos.status).not.toBe(0);
    expect(todo(dos)).not.toContain(WABA);
    expect(readFileSync(local, 'utf8')).toBe(TABLA);
  });

  it('NEGACIÓN: wabaId o destinationUrl con formato inválido no se escriben ni se imprimen', () => {
    const malos: Array<Record<string, unknown>> = [
      { wabaId: '12345' },
      { wabaId: 'abc123456' },
      { wabaId: `${WABA}\nfoo` },
      { wabaId: '1'.repeat(26) },
      { destinationUrl: `http://n8n.ejemplo.test/webhook/${UUID}` },
      { destinationUrl: `https://usuario${'@'}n8n.ejemplo.test/webhook/${UUID}` },
      { destinationUrl: `https://n8n.ejemplo.test/otra/${UUID}` },
      { destinationUrl: 'https://n8n.ejemplo.test/webhook/corto' },
      { destinationUrl: `https://n8n.ejemplo.test/webhook/${UUID}/mas` },
    ];
    for (const m of malos) {
      writeFileSync(join(carpeta, 'a.json'), cliente('cliente13', m), { mode: 0o600 });
      const r = correr([...base(), '--aplicar']);
      expect(r.status, JSON.stringify(m)).not.toBe(0);
      for (const v of Object.values(m)) expect(todo(r)).not.toContain(String(v));
      expect(todo(r)).not.toContain(UUID);
      expect(readFileSync(local, 'utf8')).toBe(TABLA);
    }
  });

  it('NEGACIÓN: si ssh falla, el error no arrastra valores', () => {
    writeFileSync(join(bin, 'ssh'), `#!/usr/bin/env bash\necho "fallo ${WABA} ${UUID}" >&2\necho "${WABA}"\nexit 255\n`, { mode: 0o755 });
    const r = correr([...base(), '--aplicar']);
    expect(r.status).not.toBe(0);
    for (const v of [WABA, UUID]) expect(todo(r)).not.toContain(v);
    expect(readFileSync(local, 'utf8')).toBe(TABLA);
  });

  it('NEGACIÓN: una salida de marcador-local.sh con el valor pasa por el filtro', () => {
    // Si marcador-local.sh llegara a imprimir el valor (por un cambio futuro), el filtro lo tacha.
    const falso = mkdtempSync(join(tmpdir(), 'scripts-falsos-'));
    try {
      const copia = join(falso, 'marcador-desde-receptor.sh');
      writeFileSync(copia, readFileSync(SCRIPT, 'utf8'), { mode: 0o755 });
      writeFileSync(join(falso, 'marcador-local.sh'), `#!/usr/bin/env bash\necho "valor: $MARCADOR_VALOR"\n`, { mode: 0o755 });
      const r = spawnSync('bash', [copia, ...base(), '--aplicar'], {
        encoding: 'utf8',
        env: entornoDelEmulador(undefined, { HOME: dir, PATH: `${bin}:${process.env.PATH}`, CONFIG_LOCAL: local, REGISTRO_SSH: registro }),
      });
      expect(r.status).toBe(0);
      for (const v of [WABA, UUID]) expect(todo(r)).not.toContain(v);
      expect(todo(r)).toContain('«valor»');
    } finally {
      rmSync(falso, { recursive: true, force: true });
    }
  });

  it('en la fuente: umask 077, sin xtrace, valores por entorno y no por --valor', () => {
    const fuente = readFileSync(SCRIPT, 'utf8');
    expect(fuente).toMatch(/^umask 077$/m);
    expect(fuente).toMatch(/^set \+x$/m);
    expect(fuente).toContain('MARCADOR_VALOR="$2"');
    expect(fuente).not.toMatch(/--valor/);
  });
});
