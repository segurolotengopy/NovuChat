/**
 * `scripts/cargar-credencial-catalogo.sh`: crea en n8n, por la API pública, la credencial Header Auth
 * «NovuTienda catálogo (<comercio>)» con un token que llega en un ARCHIVO local de modo 600. Seco por omisión.
 *
 * Se prueba NEGANDO, con un n8n FALSO (servidor HTTP local, en memoria). Sin red ni n8n real.
 *
 * Lo que se cierra:
 *  - mal uso (sin nombre, sin archivo, nombre fuera de la forma, --aplicar sin --confirmo igual): sale 2 y no hay ni una llamada;
 *  - el archivo se valida antes de tocar n8n (modo distinto de 600, enlace, token con espacios, ausente): no hay escrituras;
 *  - el seco solo lee (GET), no escribe y deja el archivo;
 *  - ni el token ni la llave de la API salen por pantalla;
 *  - una credencial ya existente (de cualquier tipo, también en la segunda página): se niega sin escribir y el archivo queda;
 *  - --aplicar crea una sola vez, con el tipo y los campos esperados, y BORRA el archivo (salvo --conservar);
 *  - si la creación falla, sale 3 y el archivo se CONSERVA.
 */
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { entornoDelEmulador } from './entorno-del-hijo.ts';

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = join(AQUI, '..', '..', '..');
const SCRIPT = join(RAIZ, 'scripts', 'cargar-credencial-catalogo.sh');

const API_KEY = 'llave-api-de-prueba-xyz';
const TOKEN = 'tok_de_prueba_Zq7Kp2Lm9Xw4Vb8Nc3Rt5Yh1Ug6Jd0Fs'; // no existe; solo ASCII imprimible
const NOMBRE = 'NovuTienda catálogo (Casa Bermejo prueba)';

interface Cred { id: string; name: string; type: string; data?: unknown }
interface Llamada { metodo: string; ruta: string; llave: string | undefined; cuerpo: string }

let dir = '';
let servidor: Server;
let base = '';
let creds: Cred[] = [];
let llamadas: Llamada[] = [];
let envRel = '';
let archivo = '';
let paginar = false;
let postFalla = false;
let getFallaTrasPost = false;
let redirigir = false;
let datosNoLista = false;
let cursorRepetido = false;

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'cargar-catalogo-'));
  creds = [];
  llamadas = [];
  paginar = false;
  postFalla = false;
  getFallaTrasPost = false;
  redirigir = false;
  datosNoLista = false;
  cursorRepetido = false;
  servidor = createServer((req, res) => {
    const partes: Buffer[] = [];
    req.on('data', (c: Buffer) => partes.push(c));
    req.on('end', () => {
      const cuerpo = Buffer.concat(partes).toString();
      const ruta = (req.url ?? '').split('?')[0] ?? '';
      const llave = req.headers['x-n8n-api-key'] as string | undefined;
      llamadas.push({ metodo: req.method ?? '', ruta, llave, cuerpo });
      const responder = (codigo: number, o: unknown) => { res.statusCode = codigo; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
      if (redirigir) { res.statusCode = 302; res.setHeader('location', `${base}/otra-parte`); return res.end(); }
      if (llave !== API_KEY) return responder(401, { message: 'unauthorized' });
      if (ruta === '/api/v1/credentials' && req.method === 'GET') {
        if (getFallaTrasPost && llamadas.some((l) => l.metodo === 'POST')) return responder(500, {});
        if (datosNoLista) return responder(200, { data: 'no es una lista' });
        if (cursorRepetido) return responder(200, { data: [], nextCursor: 'siempre' });
        const todas = creds.map(({ id, name, type }) => ({ id, name, type }));
        if (!paginar) return responder(200, { data: todas });
        const desde = Number(new URL(req.url ?? '', 'http://x').searchParams.get('cursor') ?? '0');
        return responder(200, { data: todas.slice(desde, desde + 1), nextCursor: desde + 1 < todas.length ? String(desde + 1) : null });
      }
      if (ruta === '/api/v1/credentials' && req.method === 'POST') {
        if (postFalla) return responder(500, {});
        const c = JSON.parse(cuerpo) as { name: string; type: string; data: unknown };
        const nueva = { id: `cred${creds.length + 1}abcd`, name: c.name, type: c.type, data: c.data };
        creds.push(nueva);
        return responder(200, { id: nueva.id, name: nueva.name, type: nueva.type });
      }
      return responder(404, {});
    });
  });
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  writeFileSync(join(dir, 'env'), `N8N_API_KEY=${API_KEY}\nN8N_BASE_URL=${base}\n`);
  envRel = relative(RAIZ, join(dir, 'env'));
  archivo = join(dir, 'token-catalogo');
  writeFileSync(archivo, TOKEN, { mode: 0o600 });
  chmodSync(archivo, 0o600);
});

afterEach(async () => {
  await new Promise<void>((ok) => servidor.close(() => ok()));
  rmSync(dir, { recursive: true, force: true });
});

function correr(args: string[], cwd: string = RAIZ): Promise<{ codigo: number; salida: string }> {
  return new Promise((ok) => {
    const h = spawn('bash', [SCRIPT, ...args], { cwd, env: entornoDelEmulador(undefined) });
    let salida = '';
    h.stdout.on('data', (d: Buffer) => { salida += d.toString(); });
    h.stderr.on('data', (d: Buffer) => { salida += d.toString(); });
    h.on('close', (c) => ok({ codigo: c ?? -1, salida }));
  });
}

const buenos = (...mas: string[]) => ['--nombre', NOMBRE, '--archivo', archivo, '--env', envRel, ...mas,
  ...(mas.includes('--aplicar') ? ['--confirmo', NOMBRE] : [])];
const escrituras = () => llamadas.filter((l) => l.metodo !== 'GET');
function sinSecretos(salida: string) {
  expect(salida).not.toContain(TOKEN);
  expect(salida).not.toContain(API_KEY);
}

describe('cargar-credencial-catalogo.sh: mal uso, sale 2 sin tocar nada', () => {
  const casos: Array<[string, () => string[]]> = [
    ['sin --nombre', () => ['--archivo', archivo, '--env', envRel]],
    ['sin --archivo', () => ['--nombre', NOMBRE, '--env', envRel]],
    ['nombre fuera de la forma cerrada', () => ['--nombre', 'Mi credencial', '--archivo', archivo, '--env', envRel]],
    ['nombre con inyección', () => ['--nombre', 'NovuTienda catálogo (a"); x)', '--archivo', archivo, '--env', envRel]],
    ['--aplicar sin --confirmo', () => ['--nombre', NOMBRE, '--archivo', archivo, '--env', envRel, '--aplicar']],
    ['--aplicar con --confirmo distinto', () => ['--nombre', NOMBRE, '--archivo', archivo, '--env', envRel, '--aplicar', '--confirmo', 'NovuTienda catálogo (Otro)']],
    ['opción desconocida', () => ['--nombre', NOMBRE, '--archivo', archivo, '--env', envRel, '--forzar']],
    ['--nombre sin valor', () => ['--nombre']],
  ];
  for (const [que, args] of casos) {
    it(`${que}: sale 2, ninguna llamada y el archivo queda`, async () => {
      const { codigo, salida } = await correr(args());
      expect(codigo).toBe(2);
      expect(llamadas).toEqual([]);
      expect(existsSync(archivo)).toBe(true);
      sinSecretos(salida);
    });
  }
});

describe('cargar-credencial-catalogo.sh: el archivo se valida antes de escribir', () => {
  it('modo distinto de 600: no escribe y el archivo queda', async () => {
    chmodSync(archivo, 0o644);
    const { codigo, salida } = await correr(buenos('--aplicar'));
    expect(codigo).toBe(1);
    expect(escrituras()).toEqual([]);
    expect(existsSync(archivo)).toBe(true);
    sinSecretos(salida);
  });
  it('un enlace al archivo se rechaza', async () => {
    const enlace = join(dir, 'enlace');
    symlinkSync(archivo, enlace);
    const { codigo, salida } = await correr(['--nombre', NOMBRE, '--archivo', enlace, '--env', envRel, '--aplicar', '--confirmo', NOMBRE]);
    expect(codigo).toBe(1);
    expect(escrituras()).toEqual([]);
    expect(existsSync(archivo)).toBe(true);
    sinSecretos(salida);
  });
  it('un contenido con espacios no es un token: no escribe', async () => {
    writeFileSync(archivo, 'esto no es un token valido', { mode: 0o600 });
    const { codigo } = await correr(buenos('--aplicar'));
    expect(codigo).toBe(1);
    expect(escrituras()).toEqual([]);
    expect(existsSync(archivo)).toBe(true);
  });
  it('un archivo demasiado corto no es un token', async () => {
    writeFileSync(archivo, 'abc', { mode: 0o600 });
    const { codigo } = await correr(buenos('--aplicar'));
    expect(codigo).toBe(1);
    expect(escrituras()).toEqual([]);
  });
  it('un archivo ausente: sale 1 sin escribir', async () => {
    rmSync(archivo);
    const { codigo } = await correr(buenos('--aplicar'));
    expect(codigo).toBe(1);
    expect(escrituras()).toEqual([]);
  });
});

describe('cargar-credencial-catalogo.sh: el seco solo lee', () => {
  it('sale 0, no escribe, deja el archivo y no imprime el token ni la llave', async () => {
    const { codigo, salida } = await correr(buenos());
    expect(codigo).toBe(0);
    expect(llamadas.length).toBeGreaterThan(0);
    expect(escrituras()).toEqual([]);
    expect(existsSync(archivo)).toBe(true);
    expect(salida).toContain('Diagnóstico solamente');
    sinSecretos(salida);
  });
});

describe('cargar-credencial-catalogo.sh: una credencial ya existente se niega sin escribir', () => {
  it('con el mismo nombre y de otro tipo: sale 1, no escribe y el archivo queda', async () => {
    creds = [{ id: 'x1abcd', name: NOMBRE, type: 'googlePalmApi' }];
    const { codigo, salida } = await correr(buenos('--aplicar'));
    expect(codigo).toBe(1);
    expect(escrituras()).toEqual([]);
    expect(existsSync(archivo)).toBe(true);
    expect(salida).toContain('ya hay 1');
    sinSecretos(salida);
  });
  it('con el nombre en la segunda página: también se niega', async () => {
    paginar = true;
    creds = [{ id: 'a1abcd', name: 'otra', type: 'httpHeaderAuth' }, { id: 'b2abcd', name: NOMBRE, type: 'httpHeaderAuth' }];
    const { codigo } = await correr(buenos('--aplicar'));
    expect(codigo).toBe(1);
    expect(escrituras()).toEqual([]);
    expect(existsSync(archivo)).toBe(true);
  });
});

describe('cargar-credencial-catalogo.sh --aplicar', () => {
  it('crea una sola vez, con el tipo y los campos esperados, y borra el archivo', async () => {
    const { codigo, salida } = await correr(buenos('--aplicar'));
    expect(codigo).toBe(0);
    expect(escrituras()).toHaveLength(1);
    const cuerpo = JSON.parse(escrituras()[0]!.cuerpo) as { name: string; type: string; data: { name: string; value: string } };
    expect(cuerpo.name).toBe(NOMBRE);
    expect(cuerpo.type).toBe('httpHeaderAuth');
    expect(cuerpo.data).toEqual({ name: 'Authorization', value: `Bearer ${TOKEN}` });
    expect(existsSync(archivo)).toBe(false);
    expect(salida).toContain('archivo del token borrado');
    sinSecretos(salida);
  });
  it('con --conservar el archivo queda', async () => {
    const { codigo } = await correr(buenos('--aplicar', '--conservar'));
    expect(codigo).toBe(0);
    expect(escrituras()).toHaveLength(1);
    expect(existsSync(archivo)).toBe(true);
  });
  it('una segunda corrida con el archivo repuesto se niega: no hay segunda escritura', async () => {
    expect((await correr(buenos('--aplicar'))).codigo).toBe(0);
    writeFileSync(archivo, TOKEN, { mode: 0o600 });
    const { codigo } = await correr(buenos('--aplicar'));
    expect(codigo).toBe(1);
    expect(escrituras()).toHaveLength(1);
    expect(existsSync(archivo)).toBe(true);
  });
  it('si la creación falla sale 3 y el archivo se CONSERVA', async () => {
    postFalla = true;
    const { codigo, salida } = await correr(buenos('--aplicar'));
    expect(codigo).toBe(3);
    expect(existsSync(archivo)).toBe(true);
    expect(creds).toEqual([]);
    sinSecretos(salida);
  });
  it('una llave de API equivocada: nada se escribe y el archivo queda', async () => {
    writeFileSync(join(dir, 'env'), `N8N_API_KEY=otra\nN8N_BASE_URL=${base}\n`);
    const { codigo } = await correr(buenos('--aplicar'));
    expect(codigo).toBe(1);
    expect(escrituras()).toEqual([]);
    expect(existsSync(archivo)).toBe(true);
  });
});

describe('cargar-credencial-catalogo.sh: la creación pudo hacerse pero no se pudo comprobar', () => {
  it('POST bien y la relectura falla: sale 3, dice que pudo crearse y el archivo se CONSERVA', async () => {
    getFallaTrasPost = true;
    const { codigo, salida } = await correr(buenos('--aplicar'));
    expect(codigo).toBe(3);
    expect(escrituras()).toHaveLength(1);
    expect(salida).toContain('la credencial pudo crearse: verificar en n8n');
    expect(existsSync(archivo)).toBe(true);
    sinSecretos(salida);
  });
});

describe('cargar-credencial-catalogo.sh: respuestas de n8n con forma inesperada', () => {
  it('una lista de credenciales sin forma de lista: sale 3, sin escrituras y el archivo queda', async () => {
    datosNoLista = true;
    const { codigo } = await correr(buenos('--aplicar'));
    expect(codigo).toBe(3);
    expect(escrituras()).toEqual([]);
    expect(existsSync(archivo)).toBe(true);
  });
  it('un nextCursor que se repite sin fin: sale 3, sin escrituras y el archivo queda', async () => {
    cursorRepetido = true;
    const { codigo } = await correr(buenos('--aplicar'));
    expect(codigo).toBe(3);
    expect(escrituras()).toEqual([]);
    expect(existsSync(archivo)).toBe(true);
  });
});

describe('cargar-credencial-catalogo.sh: rutas y conexión', () => {
  it('--archivo relativo se resuelve contra el directorio de quien llama, no contra la raíz del repositorio', async () => {
    const { codigo } = await correr(['--nombre', NOMBRE, '--archivo', 'token-catalogo', '--env', join(dir, 'env'), '--aplicar', '--confirmo', NOMBRE], dir);
    expect(codigo).toBe(0);
    expect(escrituras()).toHaveLength(1);
    expect(existsSync(archivo)).toBe(false);
  });
  it('--env con ruta absoluta se acepta', async () => {
    const { codigo } = await correr(['--nombre', NOMBRE, '--archivo', archivo, '--env', join(dir, 'env')]);
    expect(codigo).toBe(0);
  });
  it('el archivo --env NO se ejecuta: una línea con una orden no corre', async () => {
    const marca = join(dir, 'marca-ejecutada');
    writeFileSync(join(dir, 'env'), `X=$(touch ${marca})\nN8N_API_KEY="${API_KEY}"\nexport N8N_BASE_URL=${base}\n`);
    const { codigo } = await correr(buenos());
    expect(codigo).toBe(0);
    expect(existsSync(marca)).toBe(false);
  });
  it('un env sin la llave: sale 1 sin llamar a n8n', async () => {
    writeFileSync(join(dir, 'env'), `N8N_BASE_URL=${base}\n`);
    const { codigo } = await correr(buenos('--aplicar'));
    expect(codigo).toBe(1);
    expect(llamadas).toEqual([]);
    expect(existsSync(archivo)).toBe(true);
  });
  it('una dirección de n8n sin https (que no sea local): no se envía la llave', async () => {
    writeFileSync(join(dir, 'env'), `N8N_API_KEY=${API_KEY}\nN8N_BASE_URL=http://n8n.ejemplo.invalid\n`);
    const { codigo, salida } = await correr(buenos('--aplicar'));
    expect(codigo).toBe(1);
    expect(llamadas).toEqual([]);
    expect(salida).toContain('https');
    expect(existsSync(archivo)).toBe(true);
  });
  it('una redirección no se sigue: sale 1, nada se escribe y el archivo queda', async () => {
    redirigir = true;
    const { codigo, salida } = await correr(buenos('--aplicar'));
    expect(codigo).toBe(1);
    expect(escrituras()).toEqual([]);
    expect(llamadas.every((l) => l.ruta === '/api/v1/credentials')).toBe(true);
    expect(existsSync(archivo)).toBe(true);
    sinSecretos(salida);
  });
});

// --- --desde-secreto: el token llega por tubería desde Secret Manager de OTRO proyecto, sin archivo ---
const PROYECTO_ORIGEN = 'proyecto-origen-ejemplo';
const NOMBRE_ORIGEN = 'TOKEN_ORIGEN_EJEMPLO';
// gcloud FALSO: el origen se reconoce por CLOUDSDK_CONFIG; cualquier otra llamada (destino) queda registrada y falla.
const GCLOUD_FALSO = `#!/usr/bin/env bash
set -u
if [ "\${CLOUDSDK_CONFIG:-}" = "\${FAKE_ORIGEN_CFG:-/inexistente-origen}" ]; then
  echo "$*" >> "$FAKE_DIR/llamadas-origen"
  env >> "$FAKE_DIR/entornos-origen"
  [ -f "$FAKE_DIR/origen-falla" ] && exit 1
  if [ "$1 $2 $3" = "secrets versions describe" ]; then
    v="$4"; [ "$v" = latest ] && v="$(cat "$FAKE_DIR/origen-ultima")"
    echo "projects/999/secrets/X/versions/$v"; exit 0
  fi
  if [ "$1 $2 $3" = "secrets versions access" ]; then cat "$FAKE_DIR/origen-valor"; exit 0; fi
  exit 1
fi
echo "$*" >> "$FAKE_DIR/llamadas-destino"
exit 1
`;

describe('cargar-credencial-catalogo.sh --desde-secreto', () => {
  const leerDir = (n: string) => (existsSync(join(dir, n)) ? readFileSync(join(dir, n), 'utf8') : '');
  const cfgOrigen = () => join(dir, 'origen-cfg');
  /** Prepara el gcloud falso y el origen falso (valor y número de la última versión). */
  function origen(valor: string = TOKEN, ultima = 7) {
    mkdirSync(join(dir, 'bin'), { recursive: true });
    writeFileSync(join(dir, 'bin', 'gcloud'), GCLOUD_FALSO, { mode: 0o755 }); chmodSync(join(dir, 'bin', 'gcloud'), 0o755);
    mkdirSync(cfgOrigen(), { recursive: true, mode: 0o700 }); chmodSync(cfgOrigen(), 0o700);
    writeFileSync(join(dir, 'origen-valor'), valor); writeFileSync(join(dir, 'origen-ultima'), String(ultima));
  }
  function correrSecreto(args: string[], extra: Record<string, string> = {}, bashArgs: string[] = []): Promise<{ codigo: number; salida: string }> {
    return new Promise((ok) => {
      const h = spawn('bash', [...bashArgs, SCRIPT, ...args], {
        cwd: RAIZ,
        env: entornoDelEmulador(undefined, { PATH: `${join(dir, 'bin')}:${process.env.PATH ?? '/usr/bin:/bin'}`, FAKE_DIR: dir, NOVUCHAT_GCLOUD_ORIGEN: cfgOrigen(), FAKE_ORIGEN_CFG: cfgOrigen(), ...extra }),
      });
      let salida = '';
      h.stdout.on('data', (d: Buffer) => { salida += d.toString(); });
      h.stderr.on('data', (d: Buffer) => { salida += d.toString(); });
      h.on('close', (c) => ok({ codigo: c ?? -1, salida }));
    });
  }
  const desde = (...mas: string[]) => ['--nombre', NOMBRE, '--desde-secreto', PROYECTO_ORIGEN, NOMBRE_ORIGEN, '--env', envRel, ...mas,
    ...(mas.includes('--aplicar') ? ['--confirmo', NOMBRE] : [])];
  /** Ni el valor ni la llave en la salida, en los argumentos de gcloud ni en los entornos registrados; ni el proyecto de origen. */
  function sinFugas(salida: string) {
    for (const t of [salida, leerDir('llamadas-origen'), leerDir('entornos-origen'), leerDir('llamadas-destino')]) {
      expect(t).not.toContain(TOKEN);
      expect(t).not.toContain(API_KEY);
    }
    expect(salida).not.toContain(PROYECTO_ORIGEN);
  }

  it('--archivo y --desde-secreto a la vez, o --conservar con el secreto: sale 2 sin llamar a n8n ni a gcloud', async () => {
    origen();
    expect((await correrSecreto([...desde(), '--archivo', archivo])).codigo).toBe(2);
    expect((await correrSecreto(desde('--conservar'))).codigo).toBe(2);
    expect((await correrSecreto(['--nombre', NOMBRE, '--desde-secreto', PROYECTO_ORIGEN, '--env', envRel])).codigo).toBe(2);
    expect(llamadas).toEqual([]);
    expect(leerDir('llamadas-origen')).toBe('');
    expect(existsSync(archivo)).toBe(true);
  });
  it('sin NOVUCHAT_GCLOUD_ORIGEN, relativa, inexistente o con escritura para el grupo u otros: sale 2 sin llamar a gcloud ni a n8n', async () => {
    origen();
    expect((await correrSecreto(desde(), { NOVUCHAT_GCLOUD_ORIGEN: '' })).codigo).toBe(2);
    expect((await correrSecreto(desde(), { NOVUCHAT_GCLOUD_ORIGEN: 'relativa/ruta' })).codigo).toBe(2);
    expect((await correrSecreto(desde(), { NOVUCHAT_GCLOUD_ORIGEN: join(dir, 'no-existe') })).codigo).toBe(2);
    chmodSync(cfgOrigen(), 0o770);
    expect((await correrSecreto(desde())).codigo).toBe(2);
    chmodSync(cfgOrigen(), 0o707);
    expect((await correrSecreto(desde())).codigo).toBe(2);
    expect(llamadas).toEqual([]);
    expect(leerDir('llamadas-origen')).toBe('');
  });
  it('proyecto o nombre con forma inválida, o versión que no es número ni latest: sale 2 sin llamar a nada', async () => {
    origen();
    const con = (p: string, n: string) => ['--nombre', NOMBRE, '--desde-secreto', p, n, '--env', envRel];
    expect((await correrSecreto(con('Proyecto_Malo', NOMBRE_ORIGEN))).codigo).toBe(2);
    expect((await correrSecreto(con(PROYECTO_ORIGEN, 'minusculas'))).codigo).toBe(2);
    expect((await correrSecreto(con(PROYECTO_ORIGEN, `${NOMBRE_ORIGEN}:abc`))).codigo).toBe(2);
    expect((await correrSecreto(con(PROYECTO_ORIGEN, `${NOMBRE_ORIGEN}:`))).codigo).toBe(2);
    expect(llamadas).toEqual([]);
    expect(leerDir('llamadas-origen')).toBe('');
  });
  it('xtrace (bash -x o SHELLOPTS): sale 2 sin llamar a nada', async () => {
    origen();
    expect((await correrSecreto(desde(), {}, ['-x'])).codigo).toBe(2);
    expect((await correrSecreto(desde(), { SHELLOPTS: 'xtrace' })).codigo).toBe(2);
    expect(llamadas).toEqual([]);
    expect(leerDir('llamadas-origen')).toBe('');
  });
  it('si el origen falla (sin acceso o sin sesión): sale 3, sin escrituras, sin valores ni proyecto en el mensaje', async () => {
    origen();
    writeFileSync(join(dir, 'origen-falla'), '');
    const { codigo, salida } = await correrSecreto(desde('--aplicar'));
    expect(codigo).toBe(3);
    expect(salida).toContain('no se pudo leer el secreto de origen');
    expect(escrituras()).toEqual([]);
    sinFugas(salida);
  });
  it('valor corto, con espacio, con salto de línea interior o de más de 512 caracteres: sale 1 sin escribir', async () => {
    for (const malo of ['abc', 'abcdefgh ijkl', 'abcdefgh\nijklmnop', 'a'.repeat(513)]) {
      origen(malo);
      const { codigo, salida } = await correrSecreto(desde('--aplicar'));
      expect(codigo, JSON.stringify(malo).slice(0, 20)).toBe(1);
      expect(salida).not.toContain(malo);
    }
    expect(escrituras()).toEqual([]);
  });
  it('seco: lee el origen, solo lee n8n, no escribe; `latest` se convierte en el número que se imprime', async () => {
    origen(TOKEN, 7);
    const { codigo, salida } = await correrSecreto(desde());
    expect(codigo).toBe(0);
    expect(escrituras()).toEqual([]);
    expect(salida).toContain('Diagnóstico solamente');
    expect(salida).toContain('versión de origen 7');
    const o = leerDir('llamadas-origen').split('\n').filter(Boolean);
    expect(o).toHaveLength(2);
    expect(o[0]).toMatch(/^secrets versions describe latest --secret=TOKEN_ORIGEN_EJEMPLO --project=proyecto-origen-ejemplo/);
    expect(o[1]).toMatch(/^secrets versions access 7 --secret=TOKEN_ORIGEN_EJEMPLO --project=proyecto-origen-ejemplo/);
    expect(leerDir('llamadas-destino')).toBe('');
    sinFugas(salida);
  });
  it('una versión numérica se lee tal cual', async () => {
    origen(TOKEN, 7);
    const { codigo, salida } = await correrSecreto(['--nombre', NOMBRE, '--desde-secreto', PROYECTO_ORIGEN, `${NOMBRE_ORIGEN}:3`, '--env', envRel]);
    expect(codigo).toBe(0);
    expect(salida).toContain('versión de origen 3');
    expect(leerDir('llamadas-origen')).toContain('access 3 ');
    expect(leerDir('llamadas-origen')).not.toContain('latest');
  });
  it('--aplicar crea una sola vez con el token del origen, sin archivo que borrar y sin fugas', async () => {
    origen();
    const { codigo, salida } = await correrSecreto(desde('--aplicar'));
    expect(codigo).toBe(0);
    expect(escrituras()).toHaveLength(1);
    const cuerpo = JSON.parse(escrituras()[0]!.cuerpo) as { name: string; type: string; data: { name: string; value: string } };
    expect(cuerpo.name).toBe(NOMBRE);
    expect(cuerpo.type).toBe('httpHeaderAuth');
    expect(cuerpo.data).toEqual({ name: 'Authorization', value: `Bearer ${TOKEN}` });
    expect(salida).toContain('no hay archivo del token que borrar');
    expect(existsSync(archivo)).toBe(true);
    expect(leerDir('llamadas-destino')).toBe('');
    sinFugas(salida);
  });
  it('el origen usa SU configuración y ninguna otra CLOUDSDK_*; sin `config set`', async () => {
    origen();
    const { codigo } = await correrSecreto(desde('--aplicar'), { CLOUDSDK_CORE_ACCOUNT: 'cuenta-ajena-ejemplo', CLOUDSDK_CORE_PROJECT: 'proyecto-ajeno-ejemplo' });
    expect(codigo).toBe(0);
    const eo = leerDir('entornos-origen');
    expect(eo).toContain(`CLOUDSDK_CONFIG=${cfgOrigen()}`);
    expect(eo).toContain('CLOUDSDK_CORE_DISABLE_FILE_LOGGING=true');
    expect(eo).not.toContain('cuenta-ajena-ejemplo');
    expect(eo).not.toContain('proyecto-ajeno-ejemplo');
    expect(leerDir('llamadas-origen')).not.toMatch(/config set/);
  });
  it('la cuenta del origen (opcional) solo viaja a la llamada de origen', async () => {
    origen();
    const { codigo } = await correrSecreto(desde(), { NOVUCHAT_GCLOUD_ORIGEN_CUENTA: 'cuenta-lectora-ejemplo' });
    expect(codigo).toBe(0);
    expect(leerDir('entornos-origen')).toContain('CLOUDSDK_CORE_ACCOUNT=cuenta-lectora-ejemplo');
  });
  it('si la creación falla sale 3, no dice que el archivo se conserva y no hay más escrituras', async () => {
    origen();
    postFalla = true;
    const { codigo, salida } = await correrSecreto(desde('--aplicar'));
    expect(codigo).toBe(3);
    expect(salida).not.toContain('el archivo del token se conserva');
    expect(creds).toEqual([]);
    sinFugas(salida);
  });
  it('una credencial ya existente se niega sin escribir', async () => {
    origen();
    creds = [{ id: 'x1abcd', name: NOMBRE, type: 'httpHeaderAuth' }];
    const { codigo, salida } = await correrSecreto(desde('--aplicar'));
    expect(codigo).toBe(1);
    expect(escrituras()).toEqual([]);
    sinFugas(salida);
  });
  it('el modo archivo no cambia: sigue sin tocar gcloud', async () => {
    origen();
    const { codigo } = await correrSecreto(buenos('--aplicar'));
    expect(codigo).toBe(0);
    expect(leerDir('llamadas-origen')).toBe('');
    expect(leerDir('llamadas-destino')).toBe('');
    expect(existsSync(archivo)).toBe(false);
  });
});
