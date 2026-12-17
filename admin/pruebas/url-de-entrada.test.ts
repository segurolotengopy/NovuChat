/**
 * `scripts/url-de-entrada.mjs` — deja la URL de entrada del receptor en un archivo 0600 FUERA del repo, sin imprimirla.
 * Sin n8n real ni red externa: el flujo vivo es de mentira (un servidor HTTP local o un `fetch` inyectado). Todos los valores son sintéticos.
 *   A. Lo que hace: simula por defecto; con --aplicar lee y escribe 0600, sin temporales.
 *   B. NEGADO: nunca imprime la URL, la ruta ni la clave; falla si el destino está en el repo, si no queda 0600, si es un enlace, si n8n no es https,
 *      si el flujo no tiene «Entrega del receptor» o su ruta sigue siendo un marcador.
 */
import { afterAll, describe, expect, it } from 'vitest';
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { entornoDelEmulador } from './core/entorno-del-hijo.ts';

type Dev = { log: (t: string) => void; buscar: unknown };
const mod = await import('../../scripts/url-de-entrada.mjs') as unknown as {
  ejecutar: (a: { env: string; destino: string; aplicar?: boolean }, d: Dev) => Promise<number>;
  componerUrl: (base: string, flujo: unknown) => string;
  validarDestino: (d: string) => { final: string; existe: boolean };
};
const SCRIPT = join(__dirname, '../../scripts/url-de-entrada.mjs');

const RUTA = 'ruta-sintetica-abc123';
const CLAVE = 'clave-sintetica-no-real';
const dirs: string[] = [];
const dir = () => { const d = mkdtempSync(join(tmpdir(), 'url-entrada-')); chmodSync(d, 0o700); dirs.push(d); return d; };
afterAll(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });

const flujoVivo = (ruta: string | null = RUTA, extra: Record<string, unknown> = {}) => ({
  name: 'Flujo X',
  nodes: ruta === null ? [{ name: 'Otro', type: 'n8n-nodes-base.set', parameters: {} }]
    : [{ name: 'Entrega del receptor', type: 'n8n-nodes-base.webhook', parameters: { path: ruta }, ...extra }],
});
const escribirEnv = (d: string, base: string, extra = '') => {
  const f = join(d, 'flujo.env');
  writeFileSync(f, `N8N_BASE_URL=${base}\nN8N_API_KEY=${CLAVE}\nN8N_WORKFLOW_ID=wf1\nOTRA_CLAVE=no-se-lee\n${extra}`, { mode: 0o600 });
  return f;
};
const falsoFetch = (flujo: unknown, estado = 200) => {
  const llamadas: string[] = [];
  const f = async (url: string) => { llamadas.push(url); return { ok: estado === 200, status: estado, json: async () => flujo }; };
  return { f, llamadas };
};
const registro = () => { const l: string[] = []; return { l, log: (t: string) => { l.push(t); } }; };
const sinSecretos = (texto: string) => {
  expect(texto).not.toContain(RUTA);
  expect(texto).not.toContain(CLAVE);
  expect(texto).not.toMatch(/\/webhook\//);
};
const modo = (f: string) => statSync(f).mode & 0o777;

describe('A. Lo que hace', () => {
  it('por defecto SIMULA: no lee el vivo ni escribe', async () => {
    const d = dir(); const { f, llamadas } = falsoFetch(flujoVivo()); const { l, log } = registro();
    const destino = join(d, 'salida', 'url');
    mkdirSync(join(d, 'salida'));
    expect(await mod.ejecutar({ env: escribirEnv(d, 'https://n8n.ejemplo.tld'), destino }, { log, buscar: f })).toBe(0);
    expect(llamadas).toEqual([]);
    expect(existsSync(destino)).toBe(false);
    expect(l.join('\n')).toMatch(/SIMULACIÓN/);
  });

  it('con --aplicar escribe `<base>/webhook/<ruta>` con modo 0600, sin temporales, y no imprime nada sensible', async () => {
    const d = dir(); const { f, llamadas } = falsoFetch(flujoVivo()); const { l, log } = registro();
    const carpeta = join(d, 'salida'); mkdirSync(carpeta);
    const destino = join(carpeta, 'url');
    expect(await mod.ejecutar({ env: escribirEnv(d, 'https://n8n.ejemplo.tld/'), destino, aplicar: true }, { log, buscar: f })).toBe(0);
    expect(llamadas).toEqual(['https://n8n.ejemplo.tld/api/v1/workflows/wf1']);
    expect(readFileSync(destino, 'utf8')).toBe(`https://n8n.ejemplo.tld/webhook/${RUTA}\n`);
    expect(modo(destino)).toBe(0o600);
    expect(readdirSync(carpeta)).toEqual(['url']);
    expect(l.join('\n')).toBe(`URL escrita en ${destino} (0600)`);
    sinSecretos(l.join('\n'));
  });

  it('con un umask abierto (000) o cerrado (0277) el archivo queda igual en 0600', async () => {
    for (const umask of ['000', '0277']) {
      const d = dir(); const destino = join(d, 'url');
      const servidor: Server = createServer((_req, res) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(flujoVivo())); });
      await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
      try {
        const puerto = (servidor.address() as { port: number }).port;
        const env = escribirEnv(d, `http://127.0.0.1:${puerto}`);
        const codigo = await new Promise<number | null>((ok) => {
          const p = spawn('sh', ['-c', `umask ${umask}; exec "$0" "$@"`, process.execPath, SCRIPT, '--env', env, '--destino', destino, '--aplicar'], { stdio: 'ignore', env: entornoDelEmulador(undefined) });
          p.on('close', ok);
        });
        expect(codigo, umask).toBe(0);
        expect(modo(destino), umask).toBe(0o600);
      } finally { await new Promise((ok) => servidor.close(ok)); }
    }
  });

  it('si el destino ya existe con modo 0600, lo reescribe y sigue en 0600', async () => {
    const d = dir(); const destino = join(d, 'url'); writeFileSync(destino, 'viejo\n', { mode: 0o600 });
    const { f } = falsoFetch(flujoVivo()); const { log } = registro();
    expect(await mod.ejecutar({ env: escribirEnv(d, 'https://n8n.ejemplo.tld'), destino, aplicar: true }, { log, buscar: f })).toBe(0);
    expect(readFileSync(destino, 'utf8')).toBe(`https://n8n.ejemplo.tld/webhook/${RUTA}\n`);
    expect(modo(destino)).toBe(0o600);
  });

  it('un servidor HTTP local de mentira (extremo a extremo por la línea de comandos): escribe 0600 y NADA sensible sale por stdout ni stderr', async () => {
    const d = dir(); let visto = '';
    const servidor: Server = createServer((req, res) => { visto = String(req.url); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(flujoVivo())); });
    await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
    try {
      const puerto = (servidor.address() as { port: number }).port;
      const destino = join(d, 'url');
      const salida = await new Promise<{ codigo: number | null; todo: string }>((ok) => {
        const p = spawn(process.execPath, [SCRIPT, '--env', escribirEnv(d, `http://127.0.0.1:${puerto}`), '--destino', destino, '--aplicar'], { stdio: ['ignore', 'pipe', 'pipe'], env: entornoDelEmulador(undefined) });
        let todo = ''; p.stdout.on('data', (b) => { todo += b; }); p.stderr.on('data', (b) => { todo += b; });
        p.on('close', (codigo) => ok({ codigo, todo }));
      });
      expect(salida.codigo).toBe(0);
      expect(visto).toBe('/api/v1/workflows/wf1');
      expect(readFileSync(destino, 'utf8')).toBe(`http://127.0.0.1:${puerto}/webhook/${RUTA}\n`);
      expect(modo(destino)).toBe(0o600);
      sinSecretos(salida.todo);
      expect(salida.todo).not.toContain(`127.0.0.1:${puerto}/webhook`);
    } finally { await new Promise((ok) => servidor.close(ok)); }
  });
});

describe('B. NEGADO', () => {
  it('el destino dentro de un repositorio git: FALLA y no escribe', async () => {
    const d = dir(); execFileSync('git', ['init', '-q', d]);
    const { f, llamadas } = falsoFetch(flujoVivo()); const { l, log } = registro();
    const destino = join(d, 'url');
    await expect(mod.ejecutar({ env: escribirEnv(dir(), 'https://n8n.ejemplo.tld'), destino, aplicar: true }, { log, buscar: f })).rejects.toMatchObject({ code: 'destino-dentro-del-repo' });
    expect(existsSync(destino)).toBe(false);
    expect(llamadas).toEqual([]); // ni siquiera pregunta al vivo
    sinSecretos(l.join('\n'));
  });

  it('el destino existe con otro modo (0644): FALLA y no lo toca', async () => {
    const d = dir(); const destino = join(d, 'url'); writeFileSync(destino, 'intacto\n'); chmodSync(destino, 0o644);
    const { f } = falsoFetch(flujoVivo()); const { log } = registro();
    await expect(mod.ejecutar({ env: escribirEnv(d, 'https://n8n.ejemplo.tld'), destino, aplicar: true }, { log, buscar: f })).rejects.toMatchObject({ code: 'destino-modo-distinto-de-0600' });
    expect(readFileSync(destino, 'utf8')).toBe('intacto\n');
  });

  it('el destino es un enlace simbólico: FALLA (no escribe sobre lo ajeno)', async () => {
    const d = dir(); const ajeno = join(d, 'ajeno'); writeFileSync(ajeno, 'ajeno\n', { mode: 0o600 });
    const destino = join(d, 'enlace'); symlinkSync(ajeno, destino);
    const { f } = falsoFetch(flujoVivo()); const { log } = registro();
    await expect(mod.ejecutar({ env: escribirEnv(d, 'https://n8n.ejemplo.tld'), destino, aplicar: true }, { log, buscar: f })).rejects.toMatchObject({ code: 'destino-no-es-archivo' });
    expect(readFileSync(ajeno, 'utf8')).toBe('ajeno\n');
  });

  it('el destino es un enlace DURO (modo 0600) a otro archivo: FALLA y no escribe sobre el otro nombre', async () => {
    const d = dir(); const ajeno = join(d, 'ajeno'); writeFileSync(ajeno, 'ajeno\n', { mode: 0o600 });
    const destino = join(d, 'enlace-duro'); linkSync(ajeno, destino);
    expect(modo(destino)).toBe(0o600);
    const { f, llamadas } = falsoFetch(flujoVivo()); const { l, log } = registro();
    await expect(mod.ejecutar({ env: escribirEnv(d, 'https://n8n.ejemplo.tld'), destino, aplicar: true }, { log, buscar: f })).rejects.toMatchObject({ code: 'destino-con-enlaces-duros' });
    expect(readFileSync(ajeno, 'utf8')).toBe('ajeno\n');
    expect(llamadas).toEqual([]);
    sinSecretos(l.join('\n'));
  });

  it('la carpeta del destino no existe: FALLA', async () => {
    const d = dir(); const { f } = falsoFetch(flujoVivo()); const { log } = registro();
    await expect(mod.ejecutar({ env: escribirEnv(d, 'https://n8n.ejemplo.tld'), destino: join(d, 'no', 'existe', 'url'), aplicar: true }, { log, buscar: f })).rejects.toMatchObject({ code: 'carpeta-inexistente' });
  });

  it('N8N_BASE_URL que no es https (y no es esta máquina): FALLA sin llamar a nadie, ni mandar la clave', async () => {
    const d = dir(); const { f, llamadas } = falsoFetch(flujoVivo()); const { log } = registro();
    const destino = join(d, 'url');
    await expect(mod.ejecutar({ env: escribirEnv(d, 'http://n8n.ejemplo.tld'), destino, aplicar: true }, { log, buscar: f })).rejects.toMatchObject({ code: 'n8n-sin-https' });
    expect(llamadas).toEqual([]);
    expect(existsSync(destino)).toBe(false);
  });

  it('el flujo vivo no tiene «Entrega del receptor»: FALLA con un mensaje claro y no deja archivo', async () => {
    const d = dir(); const { f } = falsoFetch(flujoVivo(null)); const { log } = registro();
    const destino = join(d, 'url');
    await expect(mod.ejecutar({ env: escribirEnv(d, 'https://n8n.ejemplo.tld'), destino, aplicar: true }, { log, buscar: f })).rejects.toMatchObject({ code: 'el-flujo-no-tiene-entrega-del-receptor' });
    expect(existsSync(destino)).toBe(false);
    expect(readdirSync(d)).toEqual(['flujo.env']);
  });

  it('la ruta del vivo sigue siendo un marcador, o está vacía, o tiene un formato raro: FALLA', () => {
    expect(() => mod.componerUrl('https://h', flujoVivo('REEMPLAZAR_RUTA_RECEPTOR_X'))).toThrow(/marcador/);
    expect(() => mod.componerUrl('https://h', flujoVivo(''))).toThrow(/sin-ruta/);
    expect(() => mod.componerUrl('https://h', flujoVivo('a/../b'))).toThrow(/formato/);
    expect(() => mod.componerUrl('https://h', flujoVivo('a b?x=1'))).toThrow(/formato/);
    expect(() => mod.componerUrl('https://h', flujoVivo(RUTA, { type: 'n8n-nodes-base.set' }))).toThrow(/no-es-webhook/);
  });

  it('n8n responde con error: falla sin imprimir la clave ni la ruta', async () => {
    const d = dir(); const { f } = falsoFetch(flujoVivo(), 401); const { l, log } = registro();
    await expect(mod.ejecutar({ env: escribirEnv(d, 'https://n8n.ejemplo.tld'), destino: join(d, 'url'), aplicar: true }, { log, buscar: f })).rejects.toMatchObject({ code: 'n8n-401' });
    sinSecretos(l.join('\n'));
  });

  it('por la línea de comandos, un fallo imprime solo un código (sin la clave, la ruta ni la URL) y sale distinto de 0', async () => {
    const d = dir(); execFileSync('git', ['init', '-q', join(d)]);
    const env = escribirEnv(dir(), 'https://n8n.ejemplo.tld');
    const r = await new Promise<{ codigo: number | null; todo: string }>((ok) => {
      const p = spawn(process.execPath, [SCRIPT, '--env', env, '--destino', join(d, 'url'), '--aplicar'], { stdio: ['ignore', 'pipe', 'pipe'], env: entornoDelEmulador(undefined) });
      let todo = ''; p.stdout.on('data', (b) => { todo += b; }); p.stderr.on('data', (b) => { todo += b; });
      p.on('close', (codigo) => ok({ codigo, todo }));
    });
    expect(r.codigo).toBe(2);
    expect(r.todo.trim()).toBe('✗ error: destino-dentro-del-repo');
    sinSecretos(r.todo);
  });
});
