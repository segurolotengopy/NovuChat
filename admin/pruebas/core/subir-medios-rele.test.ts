/**
 * `scripts/subir-medios-rele.sh` y `Flujos/subir-medios-rele.json`: subir PDF a Meta por el relé, pasando por un
 * flujo TEMPORAL de n8n. Se prueba NEGANDO, con un `curl` FALSO adelante en el PATH que hace de n8n: guarda
 * credenciales y flujos en un archivo y anota cada llamada y sus argumentos. Sin red, sin n8n y sin relé reales.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { entornoDelEmulador } from './entorno-del-hijo.ts';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SCRIPT = join(RAIZ, 'scripts', 'subir-medios-rele.sh');
const TEXTO_DEL_FLUJO = readFileSync(join(RAIZ, 'Flujos', 'subir-medios-rele.json'), 'utf8');

const BASE = 'https://n8n.ejemplo.test';
const API_KEY = 'apikey-de-prueba-abc';
const NUMERO = '1'.repeat(9); // forma de phone_number_id; no existe
const RELE = 'http://rele-interno:8082';
const CRED_RELE = { id: 'idRele1', name: 'AAB1 envío · cliente99', type: 'httpHeaderAuth' };

const CURL_FALSO = `#!/usr/bin/env python3
import json, os, sys
d = os.environ["FAKE_DIR"]
a = sys.argv[1:]
with open(os.path.join(d, "argv"), "a") as f: f.write(json.dumps(a) + "\\n")
out = a[a.index("-o") + 1]
metodo = a[a.index("-X") + 1]
cuerpo = a[a.index("--data-binary") + 1][1:] if "--data-binary" in a else None
entrada = sys.stdin.read()
estado = json.load(open(os.path.join(d, "estado.json")))
def fin(cod, x):
    open(out, "w").write(json.dumps(x))
    json.dump(estado, open(os.path.join(d, "estado.json"), "w"))
    sys.stdout.write(str(cod)); sys.exit(0)
def log(t):
    with open(os.path.join(d, "log"), "a") as f: f.write(t + "\\n")
if "-K" in a:
    cfg = dict()
    cabeceras = dict()
    for l in entrada.splitlines():
        k, v = l.split(" = ", 1)
        v = v.strip('"')
        if k == "url": cfg["url"] = v
        else:
            n, _, val = v.partition(":")
            cabeceras[n.lower()] = val.strip()
    datos = open(cuerpo, "rb").read()
    estado["subidas"].append({"url": cfg["url"], "cabeceras": cabeceras, "bytes": len(datos), "inicio": datos[:5].decode()})
    n = len(estado["subidas"])
    log("SUBIR " + str(n))
    if estado.get("r404", 0) > 0:
        estado["r404"] -= 1; estado["subidas"].pop(); fin(404, {})
    if n == estado.get("fallaEn", 0):
        fin(502, {"error": {"rele": 504, "codigo": "WM-3041", "reintentable": False, "secreto": "NO-IMPRIMIR"}})
    fin(200, {"id": str(9000 + n)})
url = a[-1]
assert entrada.startswith("X-N8N-API-KEY: " + os.environ["FAKE_KEY"])
ruta = url.split("/api/v1")[1].split("?")[0]
log(metodo + " " + ruta)
partes = ruta.strip("/").split("/")
tabla = estado["creds"] if partes[0] == "credentials" else estado["wfs"]
if metodo == "GET": fin(200, {"data": tabla, "nextCursor": None})
if metodo == "DELETE":
    if estado.get("borrado500") == partes[0]: fin(500, {})
    if estado.get("borrado404") == partes[0]: fin(404, {})
    tabla[:] = [x for x in tabla if x["id"] != partes[1]]; fin(200, {})
if metodo == "POST" and len(partes) == 3:
    fin(estado.get("activar", 200) if partes[2] == "activate" else 200, {})
x = json.load(open(cuerpo))
x["id"] = "nuevo" + str(len(tabla) + 1) + partes[0]
tabla.append(x)
estado["creado_" + partes[0]] = x
fin(200, x)
`;

type Estado = {
  creds: { id: string; name: string; type: string }[]; wfs: { id: string; name: string }[];
  subidas: { url: string; cabeceras: Record<string, string>; bytes: number; inicio: string }[];
  fallaEn?: number; r404?: number; activar?: number;
  borrado500?: 'workflows' | 'credentials'; borrado404?: 'workflows' | 'credentials';
  creado_credentials?: { name: string; data: { value: string } };
  creado_workflows?: { name: string; nodes: Nodo[]; settings: Record<string, unknown> };
};
type Nodo = { name: string; type: string; webhookId?: string; parameters: Record<string, any>; credentials?: Record<string, { id: string; name: string }> };

let dir: string; let carpeta: string; let envFile: string;
const pdf = (nombre: string, cuerpo = 'contenido') => writeFileSync(join(carpeta, nombre), `%PDF-1.7\n${cuerpo}`);
const estadoInicial = (extra: Partial<Estado> = {}): void =>
  writeFileSync(join(dir, 'estado.json'), JSON.stringify({ creds: [CRED_RELE], wfs: [], subidas: [], ...extra }));
const estado = (): Estado => JSON.parse(readFileSync(join(dir, 'estado.json'), 'utf8')) as Estado;
const log = (): string[] => (existsSync(join(dir, 'log')) ? readFileSync(join(dir, 'log'), 'utf8').trim().split('\n') : []);
const salidaJson = (): { medios: Record<string, { id: string; sha256: string; fecha: string }> } =>
  JSON.parse(readFileSync(join(carpeta, 'subida-medios-cliente99.local.json'), 'utf8'));
function escribirEnv(lineas: Record<string, string> = {}): void {
  const v = { N8N_BASE_URL: BASE, N8N_API_KEY: API_KEY, WA_PHONE_ID: NUMERO, RELE_URL_INTERNA: RELE, RELE_BASES_PERMITIDAS: RELE, ...lineas };
  writeFileSync(envFile, Object.entries(v).map(([k, x]) => `${k}=${x}`).join('\n') + '\n', { mode: 0o600 });
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'subir-medios-'));
  carpeta = join(dir, 'fichas');
  envFile = join(dir, 'env-del-cliente');
  for (const d of ['fichas', 'bin', 'run', 'home']) mkdirSync(join(dir, d), { mode: 0o700 });
  writeFileSync(join(dir, 'bin', 'curl'), CURL_FALSO, { mode: 0o755 });
  writeFileSync(join(dir, 'tabla.md'), '| Marcador | Valor |\n|---|---|\n');
  estadoInicial();
  escribirEnv();
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const argumentos = (extra: string[]) => [SCRIPT, '--env', envFile, '--alias', 'cliente99', '--carpeta', carpeta, ...extra];
/** Variables del hijo; `entornoDelEmulador` se llama en cada lanzamiento (lo exige `hijos-hermeticos`). */
const variablesDe = (extra: Record<string, string> = {}): Record<string, string> => ({
  PATH: `${join(dir, 'bin')}:${process.env.PATH ?? ''}`, HOME: join(dir, 'home'), XDG_RUNTIME_DIR: join(dir, 'run'),
  FAKE_DIR: dir, FAKE_KEY: API_KEY, CONFIG_LOCAL_MD: join(dir, 'tabla.md'), BASH_ENV: '', ENV: '',
  HTTPS_PROXY: 'http://127.0.0.1:1', HTTP_PROXY: 'http://127.0.0.1:1', NO_PROXY: '',
  // Vacías para que no se filtren las de la máquina que corre la suite.
  RELE_URL_INTERNA: '', RELE_BASES_PERMITIDAS: '', ...extra,
});

function correr(...extra: string[]) {
  return correrCon({}, ...extra);
}

function correrCon(variables: Record<string, string>, ...extra: string[]) {
  const r = spawnSync('bash', argumentos(extra), { encoding: 'utf8', env: entornoDelEmulador(undefined, variablesDe(variables)) });
  return { codigo: r.status, salida: `${r.stdout}${r.stderr}` };
}

describe('seco', () => {
  it('lista lo que subiría y NO llama a la red ni escribe nada', () => {
    pdf('b ficha.pdf'); pdf('a-ficha (ñ).pdf');
    const r = correr();
    expect(r.codigo, r.salida).toBe(0);
    expect(r.salida).toContain('a-ficha (ñ).pdf');
    expect(r.salida).toContain('b ficha.pdf');
    expect(r.salida).toContain('PDF');
    expect(r.salida).toContain('total: 2');
    expect(r.salida).not.toContain(RELE);
    expect(r.salida).not.toContain(NUMERO);
    expect(existsSync(join(dir, 'argv'))).toBe(false);
    expect(existsSync(join(carpeta, 'subida-medios-cliente99.local.json'))).toBe(false);
    expect(readdirSync(join(dir, 'run'))).toEqual([]);
  });
});

describe('rechazos sin tocar la red', () => {
  const casos: [string, () => void][] = [
    ['no es PDF por firma', () => writeFileSync(join(carpeta, 'x.pdf'), 'PK zip')],
    ['más de 16 MiB', () => writeFileSync(join(carpeta, 'grande.pdf'), Buffer.concat([Buffer.from('%PDF-'), Buffer.alloc(16 * 1024 * 1024)]))],
    ['nombre con salto de línea', () => pdf('a\nb.pdf')],
    ['nombre oculto', () => pdf('.oculto.pdf')],
    ['otro tipo de archivo', () => writeFileSync(join(carpeta, 'notas.txt'), 'hola')],
    ['enlace simbólico', () => { writeFileSync(join(dir, 'fuera.pdf'), '%PDF-'); symlinkSync(join(dir, 'fuera.pdf'), join(carpeta, 'e.pdf')); }],
    ['subcarpeta', () => mkdirSync(join(carpeta, 'sub'))],
  ];
  for (const [nombre, preparar] of casos) {
    it(`NIEGA: ${nombre}; aun con un PDF bueno al lado no se sube nada`, () => {
      pdf('bueno.pdf'); preparar();
      const r = correr('--aplicar');
      expect(r.codigo, r.salida).toBe(2);
      expect(existsSync(join(dir, 'argv'))).toBe(false);
    });
  }
  it('NIEGA: carpeta sin PDF, y datos del entorno que faltan o no valen', () => {
    expect(correr('--aplicar').codigo).toBe(2);
    pdf('a.pdf');
    const malos: Record<string, string>[] = [{ RELE_URL_INTERNA: '' }, { RELE_BASES_PERMITIDAS: '' }, { WA_PHONE_ID: 'abc' }, { RELE_URL_INTERNA: 'http://rele.publico.example.com', RELE_BASES_PERMITIDAS: 'http://rele.publico.example.com' }, { N8N_BASE_URL: 'http://n8n.ejemplo.test' }];
    for (const env of malos) {
      escribirEnv(env);
      const r = correr('--aplicar');
      expect(r.codigo, JSON.stringify(env) + r.salida).toBe(2);
    }
    expect(existsSync(join(dir, 'argv'))).toBe(false);
  });
  it('NIEGA: con --aplicar un --env legible por otros', () => {
    pdf('a.pdf'); chmodSync(envFile, 0o644);
    expect(correr('--aplicar').codigo).toBe(2);
    expect(existsSync(join(dir, 'argv'))).toBe(false);
  });
});

describe('--aplicar', () => {
  const NUEVAS = ['POST /credentials', 'POST /workflows', 'POST /workflows/nuevo1workflows/activate'];
  const CIERRE = ['POST /workflows/nuevo1workflows/deactivate', 'DELETE /workflows/nuevo1workflows', 'GET /workflows', 'DELETE /credentials/nuevo2credentials', 'GET /credentials'];

  it('crear → activar → subir de a uno → desactivar → borrar, y anota nombre → id con fecha', () => {
    pdf('b.pdf', 'dos'); pdf('a.pdf', 'uno');
    const r = correr('--aplicar');
    expect(r.codigo, r.salida).toBe(0);
    expect(log()).toEqual(['GET /credentials', 'GET /workflows', 'GET /credentials', ...NUEVAS, 'SUBIR 1', 'SUBIR 2', ...CIERRE]);
    const e = estado();
    expect(e.wfs).toEqual([]);
    expect(e.creds).toEqual([CRED_RELE]);
    const sha = (t: string) => createHash('sha256').update(`%PDF-1.7\n${t}`).digest('hex');
    const claves = e.subidas.map((s) => s.cabeceras['idempotency-key']!);
    const corrida = claves[0]!.split('.')[2]!;
    expect(corrida).toMatch(/^[0-9a-f]{16}$/);
    expect(claves).toEqual([`subida-medios.cliente99.${corrida}.${sha('uno')}`, `subida-medios.cliente99.${corrida}.${sha('dos')}`]);
    for (const clave of claves) expect(clave).toMatch(/^[A-Za-z0-9_.:-]{16,128}$/);
    expect(e.subidas[0]!.cabeceras['content-type']).toBe('application/pdf');
    expect(e.subidas[0]!.inicio).toBe('%PDF-');
    expect(salidaJson().medios['a.pdf']).toMatchObject({ id: '9001', sha256: sha('uno') });
    expect(salidaJson().medios['b.pdf']!.fecha).toMatch(/^\d{4}-\d{2}-\d{2}T.*-04:00$/);
    expect(r.salida).toContain('a.pdf → 9001');
    expect(readdirSync(join(dir, 'run'))).toEqual([]);
  });

  it('el flujo que crea lleva credenciales por id, número y relé puestos, ruta aleatoria y sin guardar ejecuciones', () => {
    pdf('a.pdf');
    expect(correr('--aplicar').codigo).toBe(0);
    const w = estado().creado_workflows!;
    const de = (n: string) => w.nodes.find((x) => x.name === n)!;
    expect(w.name).toBe('NovuChat — Subir medios al relé (temporal cliente99)');
    expect(de('Recibir PDF').parameters.path).toMatch(/^[0-9a-f]{48}$/);
    expect(de('Recibir PDF').webhookId).toMatch(/^[0-9a-f-]{36}$/);
    expect(de('Recibir PDF').credentials!['httpHeaderAuth']).toEqual({ id: 'nuevo2credentials', name: 'Subida de medios (temporal cliente99)' });
    expect(de('Subir al relé').credentials!['httpHeaderAuth']).toEqual({ id: CRED_RELE.id, name: CRED_RELE.name });
    expect(de('Subir al relé').parameters.url).toBe(`=${RELE}/v1/envio/medios/{{ $('Config base').first().json.phoneNumberId }}`);
    expect(de('Config base').parameters.assignments.assignments[0].value).toBe(NUMERO);
    expect(w.settings).toMatchObject({ saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none', saveManualExecutions: false });
    expect(JSON.stringify(w)).not.toContain('REEMPLAZAR_');
  });

  it('NIEGA: ni la pantalla ni los argumentos de curl llevan claves, la ruta, el relé o el número', () => {
    pdf('a.pdf');
    const r = correr('--aplicar');
    const clave = estado().creado_credentials!.data.value.replace('Bearer ', '');
    const ruta = estado().creado_workflows!.nodes.find((x) => x.name === 'Recibir PDF')!.parameters.path as string;
    expect(estado().subidas[0]!.url).toBe(`${BASE}/webhook/${ruta}`);
    expect(estado().subidas[0]!.cabeceras['authorization']).toBe(`Bearer ${clave}`);
    const argv = readFileSync(join(dir, 'argv'), 'utf8');
    for (const secreto of [clave, ruta, API_KEY]) {
      expect(r.salida).not.toContain(secreto);
      expect(argv).not.toContain(secreto);
    }
    for (const dato of [RELE, NUMERO]) expect(r.salida).not.toContain(dato);
  });

  it('una subida que falla detiene las demás, conserva lo ya subido y BORRA igual el flujo y la credencial', () => {
    pdf('a.pdf', '1'); pdf('b.pdf', '2'); pdf('c.pdf', '3');
    estadoInicial({ fallaEn: 2 });
    const r = correr('--aplicar');
    expect(r.codigo, r.salida).toBe(3);
    expect(r.salida).toContain('WM-3041');
    expect(r.salida).not.toContain('NO-IMPRIMIR');
    expect(log().filter((l) => l.startsWith('SUBIR'))).toEqual(['SUBIR 1', 'SUBIR 2']);
    expect(log().slice(-CIERRE.length)).toEqual(CIERRE);
    expect(estado().wfs).toEqual([]);
    expect(estado().creds).toEqual([CRED_RELE]);
    expect(Object.keys(salidaJson().medios)).toEqual(['a.pdf']);
  });

  it('si la activación falla no sube nada y borra lo creado', () => {
    pdf('a.pdf'); estadoInicial({ activar: 500 });
    const r = correr('--aplicar');
    expect(r.codigo, r.salida).toBe(3);
    expect(estado().subidas).toEqual([]);
    expect(estado().wfs).toEqual([]);
    expect(estado().creds).toEqual([CRED_RELE]);
  });

  it('un 404 del webhook todavía no registrado se reintenta', () => {
    pdf('a.pdf'); estadoInicial({ r404: 1 });
    const r = correr('--aplicar');
    expect(r.codigo, r.salida).toBe(0);
    expect(estado().subidas).toHaveLength(1);
  });

  it('borra los restos temporales de una corrida anterior (solo los de ese nombre exacto)', () => {
    pdf('a.pdf');
    const otra = { id: 'idOtra', name: 'Subida de medios (temporal cliente98)', type: 'httpHeaderAuth' };
    estadoInicial({ creds: [CRED_RELE, otra, { id: 'viejaC', name: 'Subida de medios (temporal cliente99)', type: 'httpHeaderAuth' }], wfs: [{ id: 'viejoW', name: 'NovuChat — Subir medios al relé (temporal cliente99)' }] });
    expect(correr('--aplicar').codigo).toBe(0);
    expect(estado().creds).toEqual([CRED_RELE, otra]);
    expect(estado().wfs).toEqual([]);
  });

  it('repetir la corrida usa otra Idempotency-Key: un resultado incierto guardado en el relé no la bloquea', () => {
    pdf('a.pdf');
    expect(correr('--aplicar').codigo).toBe(0);
    expect(correr('--aplicar').codigo).toBe(0);
    const [primera, segunda] = estado().subidas.map((s) => s.cabeceras['idempotency-key']);
    expect(segunda).not.toBe(primera);
  });

  for (const [tipo, recurso] of [['flujo', 'workflows'], ['credencial', 'credentials']] as const) {
    for (const [caso, extra] of [['responde 500', { borrado500: recurso }], ['responde 404 y sigue en la lista releída', { borrado404: recurso }]] as const) {
      it(`NIEGA dar por limpio: el DELETE del recurso «${tipo}» ${caso} → salida 3 y LIMPIEZA INCOMPLETA`, () => {
        pdf('a.pdf'); estadoInicial(extra);
        const r = correr('--aplicar');
        expect(r.codigo, r.salida).toBe(3);
        expect(r.salida).toContain('LIMPIEZA INCOMPLETA');
        expect(r.salida).not.toContain(tipo === 'flujo' ? '✓ flujo temporal desactivado' : '✓ credencial temporal borrada');
        // El otro recurso se borra igual.
        if (tipo === 'flujo') expect(estado().creds).toEqual([CRED_RELE]);
        else expect(estado().wfs).toEqual([]);
      });
    }
  }

  it('si el lector de la salida se cierra (SIGPIPE), el flujo y la credencial se borran igual', () => {
    pdf('a.pdf');
    const r = spawnSync('bash', ['-c', 'bash "$@" | sed -n "/credencial temporal creada/q"; exit "${PIPESTATUS[0]}"', '_', ...argumentos(['--aplicar'])], { encoding: 'utf8', env: entornoDelEmulador(undefined, variablesDe()) });
    expect(r.status, r.stderr).toBe(141);
    expect(log()).toContain('DELETE /credentials/nuevo2credentials');
    expect(estado().wfs).toEqual([]);
    expect(estado().creds).toEqual([CRED_RELE]);
    expect(readdirSync(join(dir, 'run'))).toEqual([]);
  });

  it('NIEGA pisar un archivo de salida que no se lee como {alias, medios}: falla, lo deja intacto y limpia', () => {
    const archivo = join(carpeta, 'subida-medios-cliente99.local.json');
    pdf('a.pdf');
    for (const roto of ['{ cortado', '[]', '{"medios": {}}', '{"alias": "cliente99", "medios": []}']) {
      estadoInicial(); writeFileSync(archivo, roto);
      const r = correr('--aplicar');
      expect(r.codigo, roto + r.salida).toBe(3);
      expect(r.salida).toContain('no se puede leer como {alias, medios}');
      expect(readFileSync(archivo, 'utf8')).toBe(roto);
      expect(estado().wfs).toEqual([]);
      expect(estado().creds).toEqual([CRED_RELE]);
    }
  });

  it('NIEGA: sin la credencial del relé (o repetida, o de otro tipo) no crea NADA: no es de este script', () => {
    pdf('a.pdf');
    for (const creds of [[], [CRED_RELE, { ...CRED_RELE, id: 'otra' }], [{ ...CRED_RELE, type: 'whatsAppApi' }]]) {
      rmSync(join(dir, 'log'), { force: true });
      estadoInicial({ creds });
      const r = correr('--aplicar');
      expect(r.codigo, r.salida).toBe(3);
      expect(r.salida).toContain('AAB1 envío · cliente99');
      expect(log()).toEqual(['GET /credentials']);
    }
  });
});

const numeroDelFlujo = (): string =>
  estado().creado_workflows!.nodes.find((x) => x.name === 'Config base')!.parameters.assignments.assignments[0].value as string;
const urlDelFlujo = (): string =>
  estado().creado_workflows!.nodes.find((x) => x.name === 'Subir al relé')!.parameters.url as string;
const filaDelNumero = (numero: string): void =>
  writeFileSync(join(dir, 'tabla.md'), `| Marcador | Valor |\n|---|---|\n| \`REEMPLAZAR_PHONE_NUMBER_ID_CLIENTE99\` | ${numero} |\n`);
const DE_TABLA = '2'.repeat(9);

describe('--termina-en', () => {
  it('con los 4 dígitos de la línea sigue adelante, sin mostrar el número', () => {
    pdf('a.pdf');
    const r = correr('--termina-en', NUMERO.slice(-4), '--aplicar');
    expect(r.codigo, r.salida).toBe(0);
    expect(r.salida).not.toContain(NUMERO);
    expect(numeroDelFlujo()).toBe(NUMERO);
  });

  it('NIEGA: otra línea → salida 2 sin tocar n8n', () => {
    pdf('a.pdf');
    const r = correr('--termina-en', '9999', '--aplicar');
    expect(r.codigo, r.salida).toBe(2);
    expect(r.salida).toContain('no es la línea esperada');
    expect(r.salida).not.toContain(NUMERO);
    expect(existsSync(join(dir, 'argv'))).toBe(false);
  });

  it('NIEGA: mal formado, también vacío (una variable sin valor no apaga el cotejo)', () => {
    pdf('a.pdf');
    for (const malo of ['', '111', '11111', '11a1', ' 1111']) {
      const r = correr('--termina-en', malo, '--aplicar');
      expect(r.codigo, JSON.stringify(malo) + r.salida).toBe(2);
      expect(r.salida).toContain('exactamente 4 dígitos');
    }
    const sinValor = correr('--aplicar', '--termina-en');
    expect(sinValor.codigo, sinValor.salida).toBe(2);
    expect(existsSync(join(dir, 'argv'))).toBe(false);
  });
});

describe('--numero-de-tabla', () => {
  it('toma el número de la fila del alias e ignora WA_PHONE_ID; sin la opción manda --env', () => {
    pdf('a.pdf'); filaDelNumero(DE_TABLA);
    const sin = correr('--aplicar');
    expect(sin.codigo, sin.salida).toBe(0);
    expect(numeroDelFlujo()).toBe(NUMERO);
    const con = correr('--numero-de-tabla', '--termina-en', DE_TABLA.slice(-4), '--aplicar');
    expect(con.codigo, con.salida).toBe(0);
    expect(numeroDelFlujo()).toBe(DE_TABLA);
    expect(con.salida).not.toContain(DE_TABLA);
  });

  it('NIEGA: sin fila del alias en la tabla no cae en WA_PHONE_ID: salida 2 sin tocar n8n', () => {
    pdf('a.pdf');
    const r = correr('--numero-de-tabla', '--aplicar');
    expect(r.codigo, r.salida).toBe(2);
    expect(r.salida).toContain('falta el phone_number_id');
    expect(existsSync(join(dir, 'argv'))).toBe(false);
  });
});

describe('RELE_URL_INTERNA y RELE_BASES_PERMITIDAS desde el entorno del proceso', () => {
  const OTRO = 'http://otro-rele:8082';

  it('se usan cuando no están en --env', () => {
    pdf('a.pdf'); escribirEnv({ RELE_URL_INTERNA: '', RELE_BASES_PERMITIDAS: '' });
    const r = correrCon({ RELE_URL_INTERNA: OTRO, RELE_BASES_PERMITIDAS: OTRO }, '--aplicar');
    expect(r.codigo, r.salida).toBe(0);
    expect(urlDelFlujo().startsWith(`=${OTRO}/v1/envio/medios/`)).toBe(true);
    expect(r.salida).not.toContain(OTRO);
  });

  it('si están en --env, manda --env sobre el entorno', () => {
    pdf('a.pdf');
    const r = correrCon({ RELE_URL_INTERNA: OTRO, RELE_BASES_PERMITIDAS: OTRO }, '--aplicar');
    expect(r.codigo, r.salida).toBe(0);
    expect(urlDelFlujo().startsWith(`=${RELE}/v1/envio/medios/`)).toBe(true);
  });

  it('NIEGA: el entorno no amplía las bases permitidas de --env', () => {
    pdf('a.pdf'); escribirEnv({ RELE_URL_INTERNA: '' });
    const r = correrCon({ RELE_URL_INTERNA: OTRO, RELE_BASES_PERMITIDAS: OTRO }, '--aplicar');
    expect(r.codigo, r.salida).toBe(2);
    expect(existsSync(join(dir, 'argv'))).toBe(false);
  });
});

describe('Flujos/subir-medios-rele.json', () => {
  const f = JSON.parse(TEXTO_DEL_FLUJO) as { nodes: Nodo[]; settings: Record<string, unknown> };
  const de = (n: string) => f.nodes.find((x) => x.name === n)!;

  it('sin secretos, ids ni URL reales: solo marcadores', () => {
    expect(TEXTO_DEL_FLUJO).not.toMatch(/https?:\/\//);
    expect(TEXTO_DEL_FLUJO).not.toMatch(/Bearer|aab1e_/);
    expect(de('Recibir PDF').parameters.path).toBe('REEMPLAZAR_RUTA_SUBIDA_DE_MEDIOS');
    expect(de('Subir al relé').parameters.url).toMatch(/^=REEMPLAZAR_URL_INTERNA_DEL_RELE\/v1\/envio\/medios\//);
    for (const n of f.nodes) for (const c of Object.values(n.credentials ?? {})) expect(c.id).toBe('');
  });

  it('cada nodo con su credencial, y solo esos dos la llevan', () => {
    expect(f.nodes.filter((n) => n.credentials).map((n) => [n.name, n.credentials!['httpHeaderAuth']!.name])).toEqual([
      ['Recibir PDF', 'Subida de medios (temporal REEMPLAZAR_ALIAS)'],
      ['Subir al relé', 'AAB1 envío · REEMPLAZAR_ALIAS'],
    ]);
    expect(de('Recibir PDF').parameters).toMatchObject({ authentication: 'headerAuth', responseMode: 'responseNode', options: { rawBody: true } });
    expect(de('Subir al relé').parameters).toMatchObject({ authentication: 'genericCredentialType', genericAuthType: 'httpHeaderAuth', contentType: 'binaryData', inputDataFieldName: 'data' });
  });

  it('el número sale de Config base, no sigue redirecciones, no traga errores ni envía mensajes', () => {
    const p = de('Subir al relé').parameters;
    expect(p.url).toContain("$('Config base').first().json.phoneNumberId");
    expect(p.url).not.toMatch(/\$json|headers|query|body/);
    expect(p.options.redirect.redirect.followRedirects).toBe(false);
    expect(TEXTO_DEL_FLUJO).not.toMatch(/continueOnFail|onError|\/mensajes\/|graph\.facebook/);
    expect(f.settings).toMatchObject({ saveDataSuccessExecution: 'none', saveDataErrorExecution: 'none', saveExecutionProgress: false, saveManualExecutions: false });
  });

  /** Ejecuta un nodo Code del flujo con un `$` y un `$input` de mentira. */
  function code(nodo: string, datos: { headers?: Record<string, string>; binario?: boolean; numero?: string; entrada?: unknown }) {
    const items: Record<string, unknown> = {
      'Recibir PDF': { json: { headers: datos.headers ?? {} }, binary: datos.binario === false ? undefined : { data: { data: 'eA==', mimeType: 'x' } } },
      'Config base': { json: { phoneNumberId: datos.numero ?? NUMERO } },
    };
    const fn = vm.compileFunction(de(nodo).parameters.jsCode as string, ['$', '$input']) as (a: unknown, b: unknown) => { json: any; binary?: any }[];
    return fn((n: string) => ({ first: () => items[n] }), { first: () => ({ json: datos.entrada }) })[0]!;
  }
  const buenas = { 'content-type': 'application/pdf', 'content-length': '10', 'idempotency-key': `k.${'a'.repeat(20)}` };

  it('«Validar subida» deja pasar un PDF y rechaza lo demás; el número del pedido no cuenta', () => {
    const ok = code('Validar subida', { headers: { ...buenas, 'x-phone-number-id': '999' } });
    expect(ok.json).toEqual({ valido: true, idempotencia: buenas['idempotency-key'] });
    expect(ok.binary.data.mimeType).toBe('application/pdf');
    const malas: [Record<string, string>, number, object?][] = [
      [{ ...buenas, 'content-type': 'image/png' }, 415],
      [{ ...buenas, 'content-length': '0' }, 400],
      [{ ...buenas, 'content-length': String(16 * 1024 * 1024 + 1) }, 413],
      [{ 'content-type': 'application/pdf', 'idempotency-key': buenas['idempotency-key'] }, 411],
      [{ ...buenas, 'idempotency-key': 'corta' }, 400],
      [buenas, 400, { binario: false }],
      [buenas, 500, { numero: 'REEMPLAZAR_PHONE_NUMBER_ID' }],
      [buenas, 500, { numero: '12/../34' }],
    ];
    for (const [headers, estadoEsperado, extra] of malas) {
      const r = code('Validar subida', { headers, ...extra });
      expect(r.json.valido, JSON.stringify([headers, extra])).toBe(false);
      expect(r.json.estado).toBe(estadoEsperado);
    }
  });

  it('«Armar respuesta» devuelve el id o el código del relé, nunca el cuerpo ni las cabeceras', () => {
    expect(code('Armar respuesta', { entrada: { statusCode: 200, body: { id: '123', extra: 'x' }, headers: { a: 'b' } } }).json).toEqual({ estado: 200, cuerpo: { id: '123' } });
    const r = code('Armar respuesta', { entrada: { statusCode: 502, headers: { token: 'T' }, body: { error: { codigo: 'WM-3040', reintentable: false, metaCodigo: 131053, texto: 'CRUDO' } } } });
    expect(r.json).toEqual({ estado: 502, cuerpo: { error: { rele: 502, codigo: 'WM-3040', reintentable: false, metaCodigo: 131053 } } });
    expect(code('Armar respuesta', { entrada: { statusCode: 200, body: { id: 'no-es-id' } } }).json.estado).toBe(502);
  });
});
