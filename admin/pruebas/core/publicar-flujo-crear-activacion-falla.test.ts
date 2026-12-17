/**
 * `publicar-flujo.sh --crear --activar --env-nuevo`: si el flujo se CREÓ y la activación falla (caso real del 30/11/2026: «Missing required
 * credential: googlePalmApi»), el `.env` nuevo se escribe igual —con su modo 600, sin pisar sin --forzar y sin imprimir valores— ANTES de salir
 * con código 1, y el mensaje dice que el flujo quedó creado y apagado y cómo reintentar. Corre el script real contra un curl falso.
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
const TIPO = 'httpHeaderAuth';
const nodo = (name: string, credName: string, id = '') => ({
  name, type: 'n8n-nodes-base.httpRequest', typeVersion: 4, position: [0, 0], parameters: {},
  credentials: { [TIPO]: { id, name: credName } },
});
const flujo = (nodes: unknown[]) => ({ name: 'Flujo de prueba', nodes, connections: {}, settings: {} });
const VIVO = flujo([nodo('Existente', 'Mia', 'C1')]);
const CLAVE = 'clave-de-prueba-que-no-debe-salir';

describe('publicar-flujo.sh --crear: la activación falla después de crear', () => {
  let dir: string; let raiz: string; let registro: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'publicar-act-'));
    raiz = join(dir, 'repo');
    mkdirSync(join(raiz, 'scripts'), { recursive: true });
    mkdirSync(join(raiz, 'Flujos')); mkdirSync(join(dir, 'bin'));
    copyFileSync(join(REPO, 'scripts', 'publicar-flujo.sh'), join(raiz, 'scripts', 'publicar-flujo.sh'));
    if (existsSync(join(REPO, 'scripts', 'lib'))) cpSync(join(REPO, 'scripts', 'lib'), join(raiz, 'scripts', 'lib'), { recursive: true });
    copyFileSync(join(AQUI, 'curl-falso-n8n.sh'), join(dir, 'bin', 'curl'));
    chmodSync(join(dir, 'bin', 'curl'), 0o755);
    registro = join(dir, 'curl.log'); writeFileSync(registro, '');
    writeFileSync(join(raiz, '.env.prueba'), `N8N_BASE_URL=https://n8n.invalid\nN8N_API_KEY=${CLAVE}\nN8N_WORKFLOW_ID=7\n`, { mode: 0o600 });
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  function correr(args: string[], codigoActivar: string) {
    writeFileSync(join(raiz, 'Flujos', 'prueba.json'), JSON.stringify(flujo([nodo('Nuevo', 'Mia')])));
    const r = spawnSync('bash', ['scripts/publicar-flujo.sh', '--env', '.env.prueba', '--flujo', 'Flujos/prueba.json', '--crear', '--activar', '--aplicar', ...args], {
      cwd: raiz, encoding: 'utf8',
      env: entornoDelEmulador(undefined, {
        PATH: `${join(dir, 'bin')}:${process.env.PATH ?? ''}`, HOME: dir, BASH_ENV: '', ENV: '',
        REGISTRO_CURL: registro, CODIGO_ACTIVAR: codigoActivar,
        RESPUESTA_FLUJO: JSON.stringify({ id: '7', ...VIVO }),
        RESPUESTA_CREDENCIALES: JSON.stringify({ data: [{ id: 'C1', name: 'Mia', type: TIPO }] }),
        HTTPS_PROXY: 'http://127.0.0.1:1', HTTP_PROXY: 'http://127.0.0.1:1', NO_PROXY: '',
      }),
    });
    return { codigo: r.status, salida: `${r.stdout}${r.stderr}` };
  }

  it('la activación falla: sale con 1, pero el .env nuevo queda escrito (modo 600, id nuevo, sin imprimir la clave) y el mensaje explica el reintento', () => {
    const r = correr(['--env-nuevo', '.env.nuevo'], '400');
    expect(r.codigo, r.salida).toBe(1);
    expect(r.salida).toMatch(/Creado pero NO activado: HTTP 400/);
    const ruta = join(raiz, '.env.nuevo');
    expect(existsSync(ruta), r.salida).toBe(true);
    expect(readFileSync(ruta, 'utf8')).toMatch(/^N8N_WORKFLOW_ID=99$/m);
    expect(statSync(ruta).mode & 0o777).toBe(0o600);
    expect(r.salida).toMatch(/CREADO y APAGADO/);
    expect(r.salida).toMatch(/--env \.env\.nuevo --flujo Flujos\/prueba\.json --aplicar/);
    expect(r.salida).toMatch(/--encender --aplicar/);
    expect(r.salida).not.toContain(CLAVE);
  });

  it('la activación falla y el .env nuevo ya existe: no se pisa sin --forzar (sigue saliendo con 1)', () => {
    writeFileSync(join(raiz, '.env.nuevo'), 'N8N_WORKFLOW_ID=viejo\n', { mode: 0o600 });
    const r = correr(['--env-nuevo', '.env.nuevo'], '400');
    expect(r.codigo, r.salida).toBe(1);
    expect(readFileSync(join(raiz, '.env.nuevo'), 'utf8')).toBe('N8N_WORKFLOW_ID=viejo\n');
    expect(r.salida).toMatch(/Ya existe \.env\.nuevo: no se pisa/);
  });

  it('contraprueba: con la activación en 200 sale con 0 y escribe el .env como siempre', () => {
    const r = correr(['--env-nuevo', '.env.nuevo'], '200');
    expect(r.codigo, r.salida).toBe(0);
    expect(readFileSync(join(raiz, '.env.nuevo'), 'utf8')).toMatch(/^N8N_WORKFLOW_ID=99$/m);
    expect(r.salida).not.toMatch(/CREADO y APAGADO/);
  });
});
