/**
 * `scripts/cargar-timbre-n8n.sh`: carga en n8n, por la API, la credencial del timbre y el
 * flujo «Salida de persona» de UN alias, seco por omisión.
 *
 * Se prueba NEGANDO, con un `curl` FALSO adelante en el PATH que hace de n8n: guarda el
 * estado (credenciales y flujos) en archivos, anota cada llamada SIN cuerpo ni clave, y
 * se parece a la API pública en lo que importa (401 si la clave no es la esperada, 400 si
 * el cuerpo del flujo trae claves de más, como `active`). Sin red ni n8n real.
 *
 * Lo que cada grupo cierra:
 *  - mal uso y mal entorno: ni una llamada;
 *  - el seco SOLO lee (GET) y no toca la entrega;
 *  - nada de lo secreto (clave del timbre, path, phoneNumberId, URL del relé, clave de la API)
 *    sale por pantalla;
 *  - marcadores sin reponer, credenciales faltantes o repetidas, o de otro tipo: se aborta
 *    SIN escribir; las de envío nunca llevan la de ingesta (aunque el JSON lo pidiera);
 *  - la entrega se borra solo si todo salió bien;
 *  - --activar es un paso aparte, y --quitar revierte solo lo del timbre del alias.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import type { Dirent } from 'node:fs';
import { chmodSync, closeSync, fstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { entornoDelEmulador } from './entorno-del-hijo.ts';

const AQUI = dirname(fileURLToPath(import.meta.url));
const RAIZ = join(AQUI, '..', '..', '..');
const SCRIPT = join(RAIZ, 'scripts', 'cargar-timbre-n8n.sh');
const FLUJO_REAL = join(RAIZ, 'Flujos', 'salida-de-persona.json');

const BASE = 'https://n8n.ejemplo.test';
const API_KEY = 'apikey-de-prueba-abc';
// Valores de prueba con la forma de los reales (no existen). Menos de 10 dígitos seguidos.
const PATH = 'Zk3vQ8mT1xW9aB4cD7eF2gH5';
const CLAVE = 'Kq7Lm2Nb5Vc8Xz1Aw4Er6Ty9Ui3Op0';
const PHONE = '987654321';
const RELE = 'http://rele-interno.ejemplo.test:8080';
const ALIAS = 'demoA';
// Marcadores de las tres credenciales previas (no existen; sin 10 dígitos seguidos): el valor del secreto de
// ingesta (64 hexadecimales), el token de WhatsApp y la cuenta de WhatsApp Business.
const INGESTA = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6';
const WA_TOKEN = 'marcadorDeTokenDePrueba_abc123XYZ';
const WABA_ID = '24681357';
const APP_ID = '13579246';
const SECRETOS = [PATH, CLAVE, PHONE, 'rele-interno', API_KEY, INGESTA, WA_TOKEN, WABA_ID];

const CURL_FALSO = `#!/usr/bin/env python3
import json, os, sys
E = os.environ["FAKE_DIR"]
a = sys.argv[1:]
con_valor = {"-o", "-w", "-X", "-H", "--data-binary", "--max-time", "--proto", "--connect-timeout"}
max_t, con_t = None, None
metodo, salida, cabeza, cuerpo_f, url = "GET", None, None, None, None
i = 0
while i < len(a):
    x = a[i]
    if x in con_valor:
        v = a[i + 1]
        if x == "-o": salida = v
        elif x == "-X": metodo = v
        elif x == "-H" and v == "@-": cabeza = sys.stdin.read().strip()
        elif x == "--data-binary": cuerpo_f = v[1:]
        elif x == "--max-time": max_t = v
        elif x == "--connect-timeout": con_t = v
        i += 2
    else:
        if x.startswith("https://"): url = x
        i += 1
def leer(n, por_omision):
    try: return json.load(open(os.path.join(E, n)))
    except Exception: return por_omision
def guardar(n, d): json.dump(d, open(os.path.join(E, n), "w"))
if "graph.facebook.com" in url:
    open(os.path.join(E, "graph-llamadas"), "a").write(metodo + " " + url.split("graph.facebook.com", 1)[1].split("?")[0] + "\\n")
    print(open(os.path.join(E, "graph-app.json")).read() if os.path.exists(os.path.join(E, "graph-app.json")) else "{}"); sys.exit(0)
ruta = url.split("/api/v1", 1)[1]
limpia = ruta.split("?")[0]
open(os.path.join(E, "llamadas"), "a").write(metodo + " " + limpia + "\\n")
open(os.path.join(E, "pedidos"), "a").write("%s %s max=%s conn=%s\\n" % (metodo, limpia, max_t, con_t))
# Caídas de red simuladas en la lista de flujos: archivo "caer-lista" = "<código curl> <cuántas veces>"
_caer = os.path.join(E, "caer-lista")
if metodo == "GET" and limpia == "/workflows" and os.path.exists(_caer):
    rc, veces = open(_caer).read().split()
    if int(veces) > 0:
        open(_caer, "w").write(rc + " " + str(int(veces) - 1)); print("000"); sys.exit(int(rc))
def sin_versiones(x):
    if isinstance(x, dict): return {k: sin_versiones(v) for k, v in x.items() if k not in ("versionId", "activeVersionId")}
    if isinstance(x, list): return [sin_versiones(i) for i in x]
    return x
def responder(codigo, cuerpo=None):
    if cuerpo is not None and os.path.exists(os.path.join(E, "sin-versiones")): cuerpo = sin_versiones(cuerpo)
    if salida: open(salida, "w").write(json.dumps(cuerpo if cuerpo is not None else {}))
    print(codigo); sys.exit(0)
if cabeza != "X-N8N-API-KEY: " + os.environ["FAKE_API_KEY"]: responder(401, {"message": "unauthorized"})
partes = [p for p in limpia.split("/") if p]
if os.path.exists(os.path.join(E, "falla-" + metodo + "-" + partes[0])): responder(500, {"message": "falla"})
cuerpo = json.load(open(cuerpo_f)) if cuerpo_f else None
cred, wf = leer("creds.json", []), leer("wfs.json", [])
def n(): return len(cred) + len(wf) + 1 + int(leer("contador.json", 0))
if partes[0] == "credentials":
    if metodo == "GET": responder(200, {"data": [{k: v for k, v in c.items() if k != "_data"} for c in cred]})
    if metodo == "POST":
        if os.path.exists(os.path.join(E, "falla-post-credencial")): responder(500, {"message": "boom"})
        nuevo = {"id": "c%d" % n(), "name": cuerpo["name"], "type": cuerpo["type"], "_data": cuerpo["data"]}
        cred.append(nuevo); guardar("creds.json", cred); guardar("contador.json", n())
        responder(200, {"id": nuevo["id"], "name": nuevo["name"], "type": nuevo["type"]})
    c = next((x for x in cred if x["id"] == partes[1]), None)
    if c is None: responder(404)
    if metodo == "PATCH": c["_data"] = cuerpo["data"]; guardar("creds.json", cred); responder(200, {"id": c["id"]})
    if metodo == "DELETE": cred.remove(c); guardar("creds.json", cred); responder(200, {"id": c["id"]})
if partes[0] == "workflows":
    if len(partes) == 1 and metodo == "GET":
        # El flujo de alertas vive en la instancia pero NO en wfs.json (los casos miran flujos()[0]). Archivos: "sin-alerta" y "alerta-repetida".
        _al = [] if os.path.exists(os.path.join(E, "sin-alerta")) else [{"id": "alertaId1", "name": "NovuChat \u2014 Error de env\u00edo incierto", "active": True}]
        if _al and os.path.exists(os.path.join(E, "alerta-repetida")): _al.append(dict(_al[0], id="alertaId2"))
        responder(200, {"data": wf + _al})
    if len(partes) == 1 and metodo == "POST":
        if set(cuerpo) - {"name", "nodes", "connections", "settings"}: responder(400, {"message": "additional properties"})
        nuevo = dict(cuerpo, id="w%d" % n(), active=False, versionId="ver%d" % n(), activeVersionId=None); wf.append(nuevo); guardar("wfs.json", wf); guardar("contador.json", n())
        responder(200, nuevo)
    w = next((x for x in wf if x["id"] == partes[1]), None)
    if w is None: responder(404)
    if len(partes) == 2 and metodo == "GET":
        if os.path.exists(os.path.join(E, "get-renombrado")): responder(200, dict(w, name=w["name"] + " X"))
        if os.path.exists(os.path.join(E, "get-otro-id")): responder(200, dict(w, id="wzzz"))
        if os.path.exists(os.path.join(E, "carrera")):
            # Alguien guarda el flujo en n8n justo después de esta lectura: la siguiente ve otro versionId.
            previo = dict(w); w["versionId"] = "vcarrera%d" % n(); guardar("wfs.json", wf); guardar("contador.json", n()); responder(200, previo)
        responder(200, w)
    if len(partes) == 2 and metodo == "PUT":
        if set(cuerpo) - {"name", "nodes", "connections", "settings"}: responder(400, {"message": "additional properties"})
        # n8n 2.x: borrador y publicada se separan; el PUT de un flujo activo NO publica la nueva versión
        w.update(cuerpo)
        if os.path.exists(os.path.join(E, "corrompe-borrador")):
            for x in w["nodes"]:
                if x["name"] == "Enviar por Graph": x.pop("credentials", None)
        w["versionId"] = "ver%d" % (n() + 100); guardar("contador.json", n())
        if w.get("active") and os.path.exists(os.path.join(E, "publica-al-guardar")): w["activeVersionId"] = w["versionId"]
        guardar("wfs.json", wf); responder(200, w)
    if len(partes) == 2 and metodo == "DELETE": wf.remove(w); guardar("wfs.json", wf); responder(200, w)
    if len(partes) == 3 and metodo == "POST":
        w["active"] = partes[2] == "activate"
        if w["active"] and not os.path.exists(os.path.join(E, "activar-no-arregla")): w["activeVersionId"] = w["versionId"]
        if not w["active"]: w["activeVersionId"] = None
        guardar("wfs.json", wf); responder(200, w)
responder(404)
`;

let dir: string;
let bin: string;
let runtime: string;
let envFile: string;
let tablaMd: string;

/** Sin comprobar-y-luego-usar (js/file-system-race): una sola operación con try/catch. */
const leerTxt = (ruta: string): string => {
  try { return readFileSync(ruta, 'utf8'); } catch { return ''; }
};
const existe = (ruta: string): boolean => {
  try { closeSync(openSync(ruta, 'r')); return true; } catch { return false; }
};
const modoDe = (ruta: string): number => {
  const fd = openSync(ruta, 'r');
  try { return fstatSync(fd).mode & 0o777; } finally { closeSync(fd); }
};
const estado = <T,>(n: string, def: T): T => {
  try { return JSON.parse(leerTxt(join(dir, n))) as T; } catch { return def; }
};
type Cred = { id: string; name: string; type: string; _data?: { name: string; value: string } };
type Nodo = { name: string; type: string; parameters: Record<string, unknown>; credentials?: Record<string, { id: string; name: string }> };
type Flujo = { id: string; name: string; active: boolean; versionId?: string; activeVersionId?: string | null; nodes: Nodo[]; connections: unknown; settings: unknown };
const creds = () => estado<Cred[]>('creds.json', []);
const flujos = () => estado<Flujo[]>('wfs.json', []);
const llamadas = () => leerTxt(join(dir, 'llamadas')).split('\n').filter(Boolean);
const escrituras = () => llamadas().filter((l) => !l.startsWith('GET '));
const pedidos = () => leerTxt(join(dir, 'pedidos')).split('\n').filter(Boolean);
const entregaRuta = () => join(runtime, `novuchat-salida-persona-${ALIAS}.json`);

function instancia(extra: Cred[] = []) {
  writeFileSync(join(dir, 'creds.json'), JSON.stringify([
    { id: 'i1', name: `NovuChat ingesta (${ALIAS})`, type: 'httpHeaderAuth' },
    { id: 'r1', name: `AAB1 envío · ${ALIAS}`, type: 'httpHeaderAuth' },
    { id: 'g1', name: `WhatsApp ${ALIAS} (envío)`, type: 'whatsAppApi' },
    { id: 'o1', name: 'NovuChat ingesta (otro)', type: 'httpHeaderAuth' },
    ...extra,
  ]));
  writeFileSync(join(dir, 'wfs.json'), '[]');
}
function entrega(extra: Record<string, unknown> = {}, modo = 0o600) {
  writeFileSync(entregaRuta(), JSON.stringify({
    alias: ALIAS, ruta: `${BASE}/webhook/${PATH}`, path: PATH, clave: CLAVE, como_usar: 'x', ...extra,
  }), { mode: modo });
  chmodSync(entregaRuta(), modo);
}
function tabla(filas: Record<string, string> = {
  [`REEMPLAZAR_PHONE_NUMBER_ID_${ALIAS.toUpperCase()}`]: PHONE,
  [`REEMPLAZAR_URL_INTERNA_DEL_RELE_${ALIAS.toUpperCase()}`]: RELE,
}) {
  writeFileSync(tablaMd, '| Marcador | Valor |\n|---|---|\n' + Object.entries(filas).map(([k, v]) => `| \`${k}\` | ${v} |`).join('\n') + '\n');
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'cargar-timbre-'));
  bin = join(dir, 'bin');
  runtime = join(dir, 'run');
  envFile = join(dir, 'env');
  tablaMd = join(dir, 'tabla.md');
  mkdirSync(bin); mkdirSync(join(dir, 'tmp')); mkdirSync(runtime, { mode: 0o700 });
  chmodSync(runtime, 0o700);
  writeFileSync(join(bin, 'curl'), CURL_FALSO);
  chmodSync(join(bin, 'curl'), 0o755);
  writeFileSync(envFile, `N8N_BASE_URL=${BASE}\nN8N_API_KEY=${API_KEY}\n`, { mode: 0o600 });
  chmodSync(envFile, 0o600);
  instancia();
  entrega();
  tabla();
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function correr(args: string[], vars: Record<string, string> = {}) {
  const r = spawnSync('bash', [SCRIPT, ...args], {
    encoding: 'utf8',
    env: entornoDelEmulador(undefined, {
      PATH: `${bin}:/usr/bin:/bin`,
      FAKE_DIR: dir,
      FAKE_API_KEY: API_KEY,
      XDG_RUNTIME_DIR: runtime,
      TMPDIR: join(dir, 'tmp'),
      CONFIG_LOCAL_MD: tablaMd,
      ...vars,
    }),
  });
  const salida = `${r.stdout}${r.stderr}`;
  for (const s of SECRETOS) expect(salida).not.toContain(s);
  for (const c of creds()) expect(salida).not.toContain(c.id + ' ');
  return { codigo: r.status, salida };
}
const base = ['--alias', ALIAS, '--env'];
const A = () => [...base, envFile];
const APLICAR = ['--aplicar', '--confirmo', 'produccion'];

describe('cargar-timbre-n8n.sh: uso y salvaguardas (ni una llamada a n8n)', () => {
  it('--help explica los modos y sale 0', () => {
    const r = correr(['--help']);
    expect(r.codigo).toBe(0);
    for (const t of ['--alias', '--aplicar', '--confirmo', '--activar', '--quitar', '--crear-credenciales', '--quitar-credenciales', '--rele-inerte', 'A VERIFICAR EN EL ENSAYO']) expect(r.salida).toContain(t);
    expect(llamadas()).toEqual([]);
  });

  it.each([
    ['sin alias', ['--env', 'x']],
    ['alias con caracteres raros', ['--alias', 'a1;rm', '--env', 'x']],
    ['alias demasiado corto', ['--alias', 'a', '--env', 'x']],
    ['una opción desconocida', ['--alias', ALIAS, '--todo']],
    ['dos modos a la vez', ['--alias', ALIAS, '--activar', '--quitar']],
    ['crear y quitar credenciales a la vez', ['--alias', ALIAS, '--crear-credenciales', '--quitar-credenciales']],
    ['--crear-credenciales --aplicar sin --confirmo', ['--alias', ALIAS, '--crear-credenciales', '--aplicar']],
    ['--quitar-credenciales --aplicar sin --confirmo', ['--alias', ALIAS, '--quitar-credenciales', '--aplicar']],
    ['--rele-inerte sin --canal-graph', ['--alias', ALIAS, '--rele-inerte']],
    ['--canal-graph sin --rele-inerte', ['--alias', ALIAS, '--canal-graph']],
    ['--rele-inerte fuera del modo cargar', ['--alias', ALIAS, '--quitar', '--rele-inerte', '--canal-graph']],
    ['--proyecto con forma rara', ['--alias', ALIAS, '--crear-credenciales', '--proyecto', 'X;rm']],
    ['--aplicar sin --confirmo', ['--alias', ALIAS, '--aplicar']],
    ['--confirmo de otro entorno', ['--alias', ALIAS, '--aplicar', '--confirmo', 'staging']],
    ['--quitar --aplicar sin --confirmo', ['--alias', ALIAS, '--quitar', '--aplicar']],
    ['--activar --aplicar sin --confirmo', ['--alias', ALIAS, '--activar', '--aplicar']],
    ['--env inexistente', ['--alias', ALIAS, '--env', '/no/existe']],
  ])('%s: sale 2 sin llamar a n8n', (_n, args) => {
    const r = correr(args);
    expect(r.codigo).toBe(2);
    expect(llamadas()).toEqual([]);
  });

  it.each([
    ['con http', 'http://n8n.ejemplo.test'],
    ['con ruta', 'https://n8n.ejemplo.test/webhook'],
    ['con barra final', 'https://n8n.ejemplo.test/'],
    ['con usuario', ['https://u:p', 'n8n.ejemplo.test'].join('@')],
    ['vacía', ''],
  ])('N8N_BASE_URL %s: sale 2', (_n, url) => {
    writeFileSync(envFile, `N8N_BASE_URL=${url}\nN8N_API_KEY=${API_KEY}\n`, { mode: 0o600 });
    expect(correr(A()).codigo).toBe(2);
    expect(llamadas()).toEqual([]);
  });

  it('sin N8N_API_KEY: sale 2', () => {
    writeFileSync(envFile, `N8N_BASE_URL=${BASE}\n`, { mode: 0o600 });
    expect(correr(A()).codigo).toBe(2);
    expect(llamadas()).toEqual([]);
  });

  it('--aplicar con el --env legible por otros (modo 644): se niega (2)', () => {
    chmodSync(envFile, 0o644);
    expect(correr([...A(), ...APLICAR]).codigo).toBe(2);
    expect(llamadas()).toEqual([]);
  });

  it('la clave de la API equivocada: 401, sale 3 y no escribe', () => {
    const r = correr(A(), { FAKE_API_KEY: 'otra-clave' });
    expect(r.codigo).toBe(3);
    expect(r.salida).toContain('401');
    expect(escrituras()).toEqual([]);
  });
});

describe('cargar-timbre-n8n.sh: el seco solo lee', () => {
  it('con todo en orden sale 1 (pendiente), solo hace GET, no toca la entrega y no imprime valores', () => {
    const r = correr(A());
    expect(r.codigo).toBe(1);
    expect(r.salida).toContain('seco');
    expect(r.salida).toContain('(haría)');
    expect(escrituras()).toEqual([]);
    expect(llamadas().length).toBeGreaterThan(0);
    expect(existe(entregaRuta())).toBe(true);
    expect(creds()).toHaveLength(4);
    expect(flujos()).toEqual([]);
    // el seco no deja nada en el directorio de ejecución más que la entrega
    expect(readdirSync(runtime)).toEqual([`novuchat-salida-persona-${ALIAS}.json`]);
  });

  it('sin archivo de entrega: sale 3, sin escribir', () => {
    rmSync(entregaRuta());
    const r = correr(A());
    expect(r.codigo).toBe(2);
    expect(escrituras()).toEqual([]);
  });

  it('entrega con permisos de más (644): se niega y no escribe', () => {
    entrega({}, 0o644);
    expect(correr([...A(), ...APLICAR]).codigo).toBe(2);
    expect(escrituras()).toEqual([]);
    expect(existe(entregaRuta())).toBe(true);
  });

  it('entrega de otro alias o de otra instancia de n8n: se niega', () => {
    entrega({ alias: 'otro' });
    expect(correr([...A(), ...APLICAR]).codigo).toBe(2);
    entrega({ ruta: `https://otra.ejemplo.test/webhook/${PATH}` });
    expect(correr([...A(), ...APLICAR]).codigo).toBe(2);
    expect(escrituras()).toEqual([]);
  });

  it('sin XDG_RUNTIME_DIR válido: sale 2 sin escribir', () => {
    const r = correr(A(), { XDG_RUNTIME_DIR: join(dir, 'no-existe') });
    expect(r.codigo).toBe(2);
    expect(escrituras()).toEqual([]);
  });
});

describe('cargar-timbre-n8n.sh: cargar --aplicar', () => {
  it('crea la credencial y el flujo INACTIVO, por nombre, sin imprimir valores, y borra la entrega', () => {
    const r = correr([...A(), ...APLICAR]);
    expect(r.codigo).toBe(0);
    // la credencial del timbre: Header Auth, Authorization: Bearer <clave>
    const t = creds().find((c) => c.name === `Salida de persona (timbre ${ALIAS})`);
    expect(t?.type).toBe('httpHeaderAuth');
    expect(t?._data).toEqual({ name: 'Authorization', value: `Bearer ${CLAVE}` });
    // el flujo: uno, inactivo, con los valores repuestos
    const f = flujos();
    expect(f).toHaveLength(1);
    expect(f[0].name).toBe(`NovuChat — Salida de persona (${ALIAS})`);
    expect(f[0].active).toBe(false);
    const texto = JSON.stringify(f[0]);
    expect(texto).not.toContain('REEMPLAZAR_');
    const porNombre = (n: string) => f[0].nodes.find((x) => x.name === n)!;
    expect(porNombre('Timbre').parameters.path).toBe(PATH);
    expect(texto).toContain(PHONE);
    expect(texto).toContain(RELE);
    // las notas nunca llevan la ruta
    for (const nodo of f[0].nodes) expect(JSON.stringify((nodo as unknown as Record<string, unknown>).notes ?? '')).not.toContain(PATH);
    // credenciales por nombre y tipo, y ninguna de envío con la de ingesta
    const ing = creds().find((c) => c.name === `NovuChat ingesta (${ALIAS})`)!;
    expect(porNombre('Reclamar').credentials?.httpHeaderAuth).toEqual({ id: ing.id, name: ing.name });
    expect(porNombre('Confirmar').credentials?.httpHeaderAuth).toEqual({ id: ing.id, name: ing.name });
    expect(porNombre('Enviar por el relé').credentials?.httpHeaderAuth).toEqual({ id: 'r1', name: `AAB1 envío · ${ALIAS}` });
    expect(porNombre('Enviar por Graph').credentials?.whatsAppApi).toEqual({ id: 'g1', name: `WhatsApp ${ALIAS} (envío)` });
    expect(porNombre('Timbre').credentials?.httpHeaderAuth).toEqual({ id: t!.id, name: t!.name });
    // B3: los nodos del adjunto. Leer lleva la ingesta; subir y enviar el adjunto, la de envío.
    expect(porNombre('Leer adjunto').credentials?.httpHeaderAuth).toEqual({ id: ing.id, name: ing.name });
    expect(porNombre('Subir a Meta').credentials?.whatsAppApi).toEqual({ id: 'g1', name: `WhatsApp ${ALIAS} (envío)` });
    expect(porNombre('Enviar adjunto por Graph').credentials?.whatsAppApi).toEqual({ id: 'g1', name: `WhatsApp ${ALIAS} (envío)` });
    for (const n of ['Enviar por el relé', 'Enviar por Graph', 'Subir a Meta', 'Enviar adjunto por Graph']) {
      expect(JSON.stringify(porNombre(n).credentials)).not.toContain('ingesta');
      expect(JSON.stringify(porNombre(n).credentials)).not.toContain(ing.id + '"');
    }
    expect(f[0].nodes.some((x) => x.type.toLowerCase().includes('whatsapptrigger'))).toBe(false);
    // nada de otro alias se tocó, y la entrega se destruyó
    expect(creds().find((c) => c.id === 'o1')?.name).toBe('NovuChat ingesta (otro)');
    expect(existe(entregaRuta())).toBe(false);
    // el respaldo previo: directorio 700, archivo 600, solo el respaldo queda
    const m = /respaldo previo[^:]*: (\S+respaldo-vivo\.json)/.exec(r.salida);
    expect(m).not.toBeNull();
    expect(modoDe(m![1])).toBe(0o600);
    expect(modoDe(dirname(m![1]))).toBe(0o700);
    expect(readdirSync(dirname(m![1]))).toEqual(['respaldo-vivo.json']);
    expect(leerTxt(m![1])).not.toContain(CLAVE);
  });

  it('no usa nunca un método de escritura sobre credenciales ajenas', () => {
    correr([...A(), ...APLICAR]);
    for (const l of escrituras()) expect(l).not.toMatch(/credentials\/(i1|r1|g1|o1)/);
  });

  it('el cuerpo del flujo es solo name, nodes, connections y settings (sin active)', () => {
    expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
    expect(flujos()).toHaveLength(1);
  });

  it('repetir (nueva entrega): ACTUALIZA, no duplica, y conserva el estado activo', () => {
    expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
    const f = flujos(); f[0].active = true; f[0].activeVersionId = f[0].versionId; writeFileSync(join(dir, 'wfs.json'), JSON.stringify(f));
    entrega({ clave: 'Nu3va0Clave7Xy2Zw5Vu8Ts1Rq4', });
    const r = correr([...A(), ...APLICAR], {});
    expect(r.codigo).toBe(0);
    expect(creds().filter((c) => c.name.startsWith('Salida de persona (timbre'))).toHaveLength(1);
    expect(flujos()).toHaveLength(1);
    expect(flujos()[0].active).toBe(true);
    // el PUT dejó la publicada atrás: el script la publicó y lo comprobó
    expect(flujos()[0].activeVersionId).toBe(flujos()[0].versionId);
    expect(llamadas().some((l) => /^POST \/workflows\/\S+\/activate$/.test(l))).toBe(true);
    expect(llamadas().some((l) => l.startsWith('PATCH /credentials/'))).toBe(true);
    expect(llamadas().some((l) => l.startsWith('PUT /workflows/'))).toBe(true);
    expect(creds().find((c) => c.name.startsWith('Salida de persona (timbre'))?._data?.value).toBe('Bearer Nu3va0Clave7Xy2Zw5Vu8Ts1Rq4');
  });
});

describe('cargar-timbre-n8n.sh: abortos sin escribir (la entrega se conserva)', () => {
  const sinEscribir = (codigo: number | null) => {
    expect(codigo).toBe(2);
    expect(escrituras()).toEqual([]);
    expect(existe(entregaRuta())).toBe(true);
  };

  it('la tabla no tiene la fila del relé', () => {
    tabla({ [`REEMPLAZAR_PHONE_NUMBER_ID_${ALIAS.toUpperCase()}`]: PHONE });
    const r = correr([...A(), ...APLICAR]);
    sinEscribir(r.codigo);
    expect(r.salida).toContain('REEMPLAZAR_URL_INTERNA_DEL_RELE_DEMOA');
  });

  it('la fila de la tabla dice «pendiente»', () => {
    tabla({ [`REEMPLAZAR_PHONE_NUMBER_ID_${ALIAS.toUpperCase()}`]: 'pendiente', [`REEMPLAZAR_URL_INTERNA_DEL_RELE_${ALIAS.toUpperCase()}`]: RELE });
    sinEscribir(correr([...A(), ...APLICAR]).codigo);
  });

  it('phoneNumberId con forma inválida o URL del relé con usuario', () => {
    tabla({ [`REEMPLAZAR_PHONE_NUMBER_ID_${ALIAS.toUpperCase()}`]: '12ab', [`REEMPLAZAR_URL_INTERNA_DEL_RELE_${ALIAS.toUpperCase()}`]: RELE });
    sinEscribir(correr([...A(), ...APLICAR]).codigo);
    tabla({ [`REEMPLAZAR_PHONE_NUMBER_ID_${ALIAS.toUpperCase()}`]: PHONE, [`REEMPLAZAR_URL_INTERNA_DEL_RELE_${ALIAS.toUpperCase()}`]: ['http://u:p', 'host.test'].join('@') });
    sinEscribir(correr([...A(), ...APLICAR]).codigo);
  });

  it('--tabla-demo-a usa las filas SIN sufijo', () => {
    tabla({ REEMPLAZAR_PHONE_NUMBER_ID: PHONE, REEMPLAZAR_URL_INTERNA_DEL_RELE: RELE });
    sinEscribir(correr([...A(), ...APLICAR]).codigo);
    expect(correr([...A(), '--tabla-demo-a', ...APLICAR]).codigo).toBe(0);
  });

  it('un marcador del JSON sin valor en el script aborta', () => {
    const f = JSON.parse(leerTxt(FLUJO_REAL));
    f.nodes[2].parameters.assignments.assignments[3].value = 'REEMPLAZAR_OTRA_COSA';
    const ruta = join(dir, 'flujo-con-resto.json');
    writeFileSync(ruta, JSON.stringify(f));
    const r = correr([...A(), '--flujo', ruta]);
    sinEscribir(r.codigo);
    expect(r.salida).toContain('REEMPLAZAR_OTRA_COSA');
  });

  it.each([
    ['falta la credencial de envío AAB1', (c: Cred[]) => c.filter((x) => x.id !== 'r1')],
    ['falta la credencial de ingesta del alias', (c: Cred[]) => c.filter((x) => x.id !== 'i1')],
    ['la de WhatsApp existe pero de OTRO tipo', (c: Cred[]) => c.map((x) => (x.id === 'g1' ? { ...x, type: 'httpHeaderAuth' } : x))],
    ['hay dos credenciales de envío con el mismo nombre', (c: Cred[]) => [...c, { id: 'r2', name: `AAB1 envío · ${ALIAS}`, type: 'httpHeaderAuth' }]],
  ])('%s: aborta sin completar por TIPO', (_n, cambio) => {
    writeFileSync(join(dir, 'creds.json'), JSON.stringify(cambio(creds())));
    const r = correr([...A(), ...APLICAR]);
    sinEscribir(r.codigo);
    expect(r.salida).toContain('credenciales');
  });

  it('un JSON donde el nodo de envío nombra la credencial de ingesta: aborta', () => {
    const f = JSON.parse(leerTxt(FLUJO_REAL)) as { nodes: Nodo[] };
    const rele = f.nodes.find((n) => n.name === 'Enviar por el relé')!;
    rele.credentials = { httpHeaderAuth: { id: '', name: 'NovuChat ingesta (REEMPLAZAR_ALIAS)' } };
    const ruta = join(dir, 'flujo-trampa.json');
    writeFileSync(ruta, JSON.stringify(f));
    const r = correr([...A(), '--flujo', ruta]);
    sinEscribir(r.codigo);
    expect(r.salida).toMatch(/ingesta/);
  });

  it('un JSON con un WhatsApp Trigger: aborta', () => {
    const f = JSON.parse(leerTxt(FLUJO_REAL)) as { nodes: Nodo[] };
    f.nodes.push({ name: 'Disparador', type: 'n8n-nodes-base.whatsAppTrigger', parameters: {} });
    const ruta = join(dir, 'flujo-trigger.json');
    writeFileSync(ruta, JSON.stringify(f));
    sinEscribir(correr([...A(), '--flujo', ruta]).codigo);
  });

  it('un JSON con una credencial de AAB1-WA-Prod: aborta', () => {
    writeFileSync(join(dir, 'creds.json'), JSON.stringify([...creds(), { id: 'p1', name: 'AAB1-WA-Prod', type: 'whatsAppApi' }]));
    const f = JSON.parse(leerTxt(FLUJO_REAL)) as { nodes: Nodo[] };
    f.nodes.find((n) => n.name === 'Enviar por Graph')!.credentials = { whatsAppApi: { id: '', name: 'AAB1-WA-Prod' } };
    const ruta = join(dir, 'flujo-prod.json');
    writeFileSync(ruta, JSON.stringify(f));
    sinEscribir(correr([...A(), '--flujo', ruta]).codigo);
  });
});

describe('cargar-timbre-n8n.sh: si algo falla al escribir, la entrega se conserva', () => {
  it('falla la creación del flujo (500): sale 3, conserva la entrega y el respaldo, dice cómo seguir', () => {
    writeFileSync(join(dir, 'falla-POST-workflows'), '');
    const r = correr([...A(), ...APLICAR]);
    expect(r.codigo).toBe(3);
    expect(existe(entregaRuta())).toBe(true);
    expect(r.salida).toContain('se CONSERVÓ');
    expect(r.salida).toContain('--quitar');
    const m = /respaldo previo[^:]*: (\S+respaldo-vivo\.json)/.exec(r.salida);
    expect(m).not.toBeNull();
    expect(readdirSync(dirname(m![1]))).toEqual(['respaldo-vivo.json']);
    // la clave NO quedó en el directorio de trabajo
    expect(leerTxt(m![1])).not.toContain(CLAVE);
  });

  it('con la credencial ya creada, reintentar sin la falla termina bien y borra la entrega', () => {
    writeFileSync(join(dir, 'falla-POST-workflows'), '');
    expect(correr([...A(), ...APLICAR]).codigo).toBe(3);
    rmSync(join(dir, 'falla-POST-workflows'));
    expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
    expect(existe(entregaRuta())).toBe(false);
    expect(creds().filter((c) => c.name.startsWith('Salida de persona (timbre'))).toHaveLength(1);
    expect(flujos()).toHaveLength(1);
  });

  it('falla la credencial (500): no se crea el flujo y la entrega queda', () => {
    writeFileSync(join(dir, 'falla-POST-credentials'), '');
    expect(correr([...A(), ...APLICAR]).codigo).toBe(3);
    expect(flujos()).toEqual([]);
    expect(existe(entregaRuta())).toBe(true);
  });
});

describe('cargar-timbre-n8n.sh: --activar es un paso aparte', () => {
  it('sin flujo cargado: sale 2', () => {
    const r = correr([...A(), '--activar', ...APLICAR]);
    expect(r.codigo).toBe(2);
    expect(escrituras()).toEqual([]);
  });

  it('cargar NO activa; el seco de --activar no escribe; --activar --aplicar activa y relee', () => {
    expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
    expect(llamadas().some((l) => /activate/.test(l))).toBe(false);
    const antes = llamadas().length;
    const seco = correr([...A(), '--activar']);
    expect(seco.codigo).toBe(1);
    expect(llamadas().slice(antes).filter((l) => !l.startsWith('GET '))).toEqual([]);
    expect(flujos()[0].active).toBe(false);
    const r = correr([...A(), '--activar', ...APLICAR]);
    expect(r.codigo).toBe(0);
    expect(flujos()[0].active).toBe(true);
    // ya activo: nada que hacer
    expect(correr([...A(), '--activar', ...APLICAR]).codigo).toBe(0);
  });

  it('no activa un flujo vivo con marcadores sin reponer', () => {
    expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
    const f = flujos(); f[0].nodes[2].parameters = { x: 'REEMPLAZAR_PHONE_NUMBER_ID' };
    writeFileSync(join(dir, 'wfs.json'), JSON.stringify(f));
    expect(correr([...A(), '--activar', ...APLICAR]).codigo).toBe(2);
    expect(flujos()[0].active).toBe(false);
  });
});

describe('cargar-timbre-n8n.sh: --activar sobre un flujo completo de la versión anterior (sin adjuntos por relé)', { timeout: 120_000 }, () => {
  const NUEVOS = ['Subir al relé', 'Enviar adjunto por el relé'];
  /** Carga el flujo completo y le quita los nodos dados (y, si se pide, la cabecera nueva de «Reclamar»). */
  const vivoSin = (fuera: string[], sinCabecera: boolean) => {
    expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
    const lista = flujos();
    const f = lista[0];
    f.nodes = f.nodes.filter((n) => !fuera.includes(n.name));
    for (const n of fuera) delete (f.connections as Record<string, unknown>)[n];
    if (sinCabecera) {
      const h = f.nodes.find((n) => n.name === 'Reclamar')!.parameters.headerParameters as { parameters: { name: string }[] };
      h.parameters = h.parameters.filter((c) => c.name !== 'X-NovuChat-Adjuntos-Rele');
    }
    writeFileSync(join(dir, 'wfs.json'), JSON.stringify(lista));
    rmSync(join(dir, 'llamadas'), { force: true });
  };

  it('lo activa (0) y la relectura posterior también lo acepta', () => {
    vivoSin(NUEVOS, true);
    expect(correr([...A(), '--activar']).codigo).toBe(1);
    expect(escrituras()).toEqual([]);
    const r = correr([...A(), '--activar', ...APLICAR]);
    expect(r.codigo, r.salida.slice(-600)).toBe(0);
    expect(flujos()[0].active).toBe(true);
    expect(correr([...A(), '--activar']).codigo).toBe(0); // ya activo: el sondeo en seco no encuentra nada
  });

  it('activo con borrador sin publicar: publica la última versión', () => {
    vivoSin(NUEVOS, true);
    const lista = flujos(); lista[0].active = true; lista[0].activeVersionId = 'vieja1';
    writeFileSync(join(dir, 'wfs.json'), JSON.stringify(lista));
    const r = correr([...A(), '--activar', ...APLICAR]);
    expect(r.codigo, r.salida.slice(-600)).toBe(0);
    expect(flujos()[0].activeVersionId).toBe(flujos()[0].versionId);
  });

  it.each([
    ['falta solo «Subir al relé», sin la cabecera nueva', ['Subir al relé'], true, 'falta el nodo Subir al relé'],
    ['falta solo «Enviar adjunto por el relé», sin la cabecera nueva', ['Enviar adjunto por el relé'], true, 'falta el nodo Enviar adjunto por el relé'],
    ['la cabecera nueva sin ninguno de los dos nodos', ['Subir al relé', 'Enviar adjunto por el relé'], false, 'falta el nodo Subir al relé'],
  ])('NIEGA: %s: 2, no activa', (_n, fuera, sinCabecera, texto) => {
    vivoSin(fuera, sinCabecera);
    for (const extra of [[], APLICAR]) {
      const r = correr([...A(), '--activar', ...extra]);
      expect(r.codigo, r.salida.slice(-600)).toBe(2);
      expect(r.salida).toContain(texto);
    }
    expect(escrituras()).toEqual([]);
    expect(flujos()[0].active).toBe(false);
  });
});

describe('cargar-timbre-n8n.sh: --quitar revierte solo lo del timbre del alias', () => {
  it('el seco no escribe; --aplicar desactiva, borra flujo y credencial del timbre; las demás quedan', () => {
    expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
    expect(correr([...A(), '--activar', ...APLICAR]).codigo).toBe(0);
    const antes = llamadas().length;
    const seco = correr([...A(), '--quitar']);
    expect(seco.codigo).toBe(1);
    expect(llamadas().slice(antes).filter((l) => !l.startsWith('GET '))).toEqual([]);
    expect(flujos()).toHaveLength(1);

    const r = correr([...A(), '--quitar', ...APLICAR]);
    expect(r.codigo).toBe(0);
    expect(flujos()).toEqual([]);
    expect(creds().map((c) => c.id).sort()).toEqual(['g1', 'i1', 'o1', 'r1']);
    const l = llamadas();
    expect(l.some((x) => /^POST \/workflows\/\S+\/deactivate$/.test(x))).toBe(true);
    expect(l.filter((x) => x.startsWith('DELETE ')).every((x) => /^DELETE \/(workflows|credentials)\/\S+$/.test(x))).toBe(true);
    expect(l.some((x) => /DELETE \/credentials\/(i1|r1|g1|o1)$/.test(x))).toBe(false);
    expect(r.salida).toContain('quitar-alias');
    // repetir: no queda nada
    expect(correr([...A(), '--quitar', ...APLICAR]).codigo).toBe(0);
  });

  it('con dos flujos de otros alias, solo toca el de este', () => {
    expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
    const f = flujos();
    f.push({ ...f[0], id: 'wotro', name: 'NovuChat — Salida de persona (otro)' });
    writeFileSync(join(dir, 'wfs.json'), JSON.stringify(f));
    expect(correr([...A(), '--quitar', ...APLICAR]).codigo).toBe(0);
    expect(flujos().map((x) => x.id)).toEqual(['wotro']);
  });
});

describe('cargar-timbre-n8n.sh: borrador y publicada (n8n 2.x)', () => {
  const activoPublicado = () => {
    const f = flujos(); f[0].active = true; f[0].activeVersionId = f[0].versionId;
    writeFileSync(join(dir, 'wfs.json'), JSON.stringify(f));
  };

  it('recarga de un flujo activo cuyo PUT no publica: falla si el activate tampoco arregla (borrador sin publicar)', () => {
    expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
    activoPublicado();
    entrega();
    writeFileSync(join(dir, 'activar-no-arregla'), '');
    const r = correr([...A(), ...APLICAR]);
    expect(r.codigo).toBe(3);
    expect(r.salida).toMatch(/PUBLICADA|publicad/);
    expect(existe(entregaRuta())).toBe(true);
  });

  it('recarga con un n8n que sí publica al guardar: no hace falta activate', () => {
    expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
    activoPublicado();
    entrega();
    writeFileSync(join(dir, 'publica-al-guardar'), '');
    expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
    expect(llamadas().filter((l) => /activate$/.test(l))).toEqual([]);
    expect(flujos()[0].activeVersionId).toBe(flujos()[0].versionId);
  });

  it('--activar sobre un flujo activo pero con borrador sin publicar: NO dice «ya está activo», publica', () => {
    expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
    const f = flujos(); f[0].active = true; f[0].activeVersionId = 'vieja'; writeFileSync(join(dir, 'wfs.json'), JSON.stringify(f));
    const seco = correr([...A(), '--activar']);
    expect(seco.codigo).toBe(1);
    expect(seco.salida).not.toContain('nada que hacer');
    expect(correr([...A(), '--activar', ...APLICAR]).codigo).toBe(0);
    expect(flujos()[0].activeVersionId).toBe(flujos()[0].versionId);
  });

  it('--activar con un n8n que no publica: sale 3', () => {
    expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
    writeFileSync(join(dir, 'activar-no-arregla'), '');
    expect(correr([...A(), '--activar', ...APLICAR]).codigo).toBe(3);
  });

  it('--activar sobre uno ya activo y publicado: nada que hacer, 0, sin escribir', () => {
    expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
    expect(correr([...A(), '--activar', ...APLICAR]).codigo).toBe(0);
    const antes = escrituras().length;
    const r = correr([...A(), '--activar', ...APLICAR]);
    expect(r.codigo).toBe(0);
    expect(r.salida).toContain('nada que hacer');
    expect(escrituras().length).toBe(antes);
  });
});

describe('cargar-timbre-n8n.sh: endurecimiento (ronda de revisión)', () => {
  it('el Timbre lleva un webhookId estable por alias (el mismo al recargar)', () => {
    expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
    const id1 = (flujos()[0].nodes.find((n) => n.name === 'Timbre') as unknown as { webhookId: string }).webhookId;
    expect(id1).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    entrega();
    expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
    expect((flujos()[0].nodes.find((n) => n.name === 'Timbre') as unknown as { webhookId: string }).webhookId).toBe(id1);
    expect(id1).not.toContain(PATH);
  });

  it('el respaldo nunca guarda el path del Timbre: ni al recargar, ni en --activar, ni en --quitar', () => {
    const respaldos: string[] = [];
    const tomar = (r: { salida: string }) => {
      const m = /respaldo previo[^:]*: (\S+respaldo-vivo\.json)/.exec(r.salida);
      expect(m).not.toBeNull();
      respaldos.push(m![1]);
    };
    tomar(correr([...A(), ...APLICAR]));
    entrega();
    const recarga = correr([...A(), ...APLICAR]); tomar(recarga);
    tomar(correr([...A(), '--activar', ...APLICAR]));
    tomar(correr([...A(), '--quitar', ...APLICAR]));
    for (const r of respaldos) {
      const t = leerTxt(r);
      expect(t).not.toContain(PATH);
      expect(t).not.toContain(CLAVE);
    }
    // el que traía el flujo completo lo lleva enmascarado, con su hash
    expect(leerTxt(respaldos[1])).toContain('<capacidad>');
    expect(leerTxt(respaldos[1])).toContain('path_sha256');
  });

  it.each([
    ['--activar --aplicar', ['--activar']],
    ['--quitar --aplicar', ['--quitar']],
    ['cargar --aplicar', []],
  ])('%s sin $XDG_RUNTIME_DIR válido: sale 2 y no cae a /tmp', (_n, modo) => {
    const r = correr([...A(), ...modo, ...APLICAR], { XDG_RUNTIME_DIR: '' });
    expect(r.codigo).toBe(2);
    expect(llamadas()).toEqual([]);
  });

  it('--flujo junto con --aplicar se niega (2)', () => {
    const r = correr([...A(), '--flujo', FLUJO_REAL, ...APLICAR]);
    expect(r.codigo).toBe(2);
    expect(llamadas()).toEqual([]);
  });

  const variante = (cambio: (f: { nodes: Nodo[] }) => void, nombre: string) => {
    const f = JSON.parse(leerTxt(FLUJO_REAL)) as { nodes: Nodo[] };
    cambio(f);
    const ruta = join(dir, nombre);
    writeFileSync(ruta, JSON.stringify(f));
    return correr([...A(), '--flujo', ruta]);
  };

  it('un Timbre sin authentication=headerAuth: aborta', () => {
    const r = variante((f) => { f.nodes.find((n) => n.name === 'Timbre')!.parameters.authentication = 'none'; }, 'a.json');
    expect(r.codigo).toBe(2);
    expect(r.salida).toContain('headerAuth');
  });

  it.each(['Reclamar', 'Confirmar', 'Enviar por el relé', 'Enviar por Graph', 'Leer adjunto', 'Subir a Meta', 'Enviar adjunto por Graph', 'Timbre'])('el nodo %s sin credencial: aborta', (nodo) => {
    const r = variante((f) => { delete f.nodes.find((n) => n.name === nodo)!.credentials; }, 'b.json');
    expect(r.codigo).toBe(2);
  });

  it('la credencial de ingesta en «Subir a Meta» o en «Enviar adjunto por Graph»: aborta (el Bearer de ingesta no va a Meta)', () => {
    for (const nodo of ['Subir a Meta', 'Enviar adjunto por Graph']) {
      const r = variante((f) => {
        f.nodes.find((n) => n.name === nodo)!.credentials = { httpHeaderAuth: { id: '', name: `NovuChat ingesta (${ALIAS})` } };
      }, 'i.json');
      expect(r.codigo, nodo).toBe(2);
    }
  });

  it('«Leer adjunto» con la credencial de envío o «Subir a Meta» con otro host: aborta', () => {
    const a = variante((f) => { f.nodes.find((n) => n.name === 'Leer adjunto')!.credentials = { httpHeaderAuth: { id: '', name: `AAB1 envío · ${ALIAS}` } }; }, 'l.json');
    expect(a.codigo).toBe(2);
    const b = variante((f) => { f.nodes.find((n) => n.name === 'Subir a Meta')!.parameters.url = '=https://otro-host.example/v26.0/1/media'; }, 'h.json');
    expect(b.codigo).toBe(2);
    expect(b.salida).toMatch(/otro host|URL/);
    // Mismo host, otro extremo de Graph: el token de negocio solo va a `/messages` y a `/media` (revisión de `seguridad`).
    const base = "=https://graph.facebook.com/{{ $('Config base').first().json.waGraphVersion }}/{{ $('Config base').first().json.phoneNumberId }}";
    for (const [nodo, url] of [
      ['Subir a Meta', `${base}/settings`], ['Subir a Meta', `${base}/messages`], ['Subir a Meta', '=https://graph.facebook.com/{{ $json.ruta }}/media'],
      ['Enviar adjunto por Graph', `${base}/media`], ['Enviar adjunto por Graph', `${base}/phone_numbers`], ['Enviar por Graph', `${base}/media`],
    ] as const) {
      const c = variante((f) => { f.nodes.find((n) => n.name === nodo)!.parameters.url = url; }, 'e.json');
      expect(c.codigo, `${nodo} -> ${url}`).toBe(2);
      expect(c.salida, `${nodo} -> ${url}`).toMatch(/otro extremo de Graph/);
    }
  });

  it.each(['subscribed_apps', 'subscriptions', 'register', 'message_templates'])('un nodo HTTP que llama a %s: aborta', (ruta) => {
    const r = variante((f) => {
      f.nodes.find((n) => n.name === 'Enviar por Graph')!.parameters.url = `=https://graph.facebook.com/v26.0/123/${ruta}`;
    }, 'c.json');
    expect(r.codigo).toBe(2);
    expect(r.salida).toMatch(/subscriptions|otra sesión/);
  });

  it('un stickyNote con un marcador: no aborta y no recibe valores', () => {
    const f = JSON.parse(leerTxt(FLUJO_REAL)) as { nodes: Nodo[] };
    f.nodes.push({ name: 'Nota', type: 'n8n-nodes-base.stickyNote', parameters: { content: 'ruta REEMPLAZAR_RUTA_TIMBRE' } });
    const ruta = join(dir, 'd.json');
    writeFileSync(ruta, JSON.stringify(f));
    expect(correr([...A(), '--flujo', ruta]).codigo).toBe(1);
  });

  it('un id de flujo con forma rara en la lista de n8n: se niega (no se interpola en una URL)', () => {
    expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
    const f = flujos(); f[0].id = 'w1/../../credentials'; writeFileSync(join(dir, 'wfs.json'), JSON.stringify(f));
    entrega();
    const r = correr([...A(), ...APLICAR]);
    expect(r.codigo).toBe(2);
    expect(llamadas().filter((l) => l.includes('..'))).toEqual([]);
  });

  it('--activar con una credencial del flujo vivo que ya no está en la lista de n8n: se niega (2)', () => {
    expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
    writeFileSync(join(dir, 'creds.json'), JSON.stringify(creds().filter((c) => c.id !== 'g1')));
    const r = correr([...A(), '--activar', ...APLICAR]);
    expect(r.codigo).toBe(2);
    expect(flujos()[0].active).toBe(false);
  });
});

describe('cargar-timbre-n8n.sh: segunda mini-ronda', () => {
  const activoPublicado = () => {
    const f = flujos(); f[0].active = true; f[0].activeVersionId = f[0].versionId;
    writeFileSync(join(dir, 'wfs.json'), JSON.stringify(f));
  };

  it('el borrador se verifica ANTES de publicar: si el guardado no coincide, no hay ni un activate', () => {
    expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
    activoPublicado();
    entrega();
    writeFileSync(join(dir, 'corrompe-borrador'), '');
    const antes = llamadas().length;
    const r = correr([...A(), ...APLICAR]);
    expect(r.codigo).toBe(3);
    expect(r.salida).toContain('borrador');
    expect(r.salida).toContain('YA se subió a n8n');
    expect(r.salida).toContain('Publish manual');
    expect(llamadas().slice(antes).some((l) => /activate/.test(l))).toBe(false);
    expect(existe(entregaRuta())).toBe(true);
  });

  it('un n8n que no manda versionId/activeVersionId de un flujo activo: falla en recarga y en --activar (no compara None con None)', () => {
    expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
    activoPublicado();
    entrega();
    writeFileSync(join(dir, 'sin-versiones'), '');
    const r = correr([...A(), ...APLICAR]);
    expect(r.codigo).toBe(3);
    expect(r.salida).toContain('versionId');
    expect(existe(entregaRuta())).toBe(true);
    const a = correr([...A(), '--activar', ...APLICAR]);
    expect(a.codigo).toBe(3);
    expect(a.salida).toContain('versionId');
    expect(a.salida).not.toContain('nada que hacer');
  });

  it('el respaldo no guarda pinData ni staticData del flujo vivo', () => {
    expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
    const f = flujos() as unknown as Array<Record<string, unknown>>;
    f[0].pinData = { Reclamar: [{ json: { cabecera: 'Bearer secreto-de-editor' } }] };
    f[0].staticData = { global: { auth: 'Bearer otro-secreto-de-editor' } };
    writeFileSync(join(dir, 'wfs.json'), JSON.stringify(f));
    const r = correr([...A(), '--quitar', ...APLICAR]);
    const m = /respaldo previo[^:]*: (\S+respaldo-vivo\.json)/.exec(r.salida);
    expect(m).not.toBeNull();
    const t = leerTxt(m![1]);
    expect(t).not.toContain('secreto-de-editor');
    expect(t).not.toContain('pinData');
    expect(t).not.toContain('staticData');
  });

  it('el cuerpo que arma `plan` deja el stickyNote con <marcador> y no recibe ningún valor', () => {
    const fuente = leerTxt(SCRIPT);
    const m = /<<'PY'\n([\s\S]*?)\nPY\n/.exec(fuente);
    expect(m).not.toBeNull();
    const lib = join(dir, 'lib.py');
    writeFileSync(lib, m![1]);
    const f = JSON.parse(leerTxt(FLUJO_REAL)) as { nodes: Nodo[] };
    f.nodes.push({ name: 'Nota', type: 'n8n-nodes-base.stickyNote', parameters: { content: 'ruta REEMPLAZAR_RUTA_TIMBRE y REEMPLAZAR_PHONE_NUMBER_ID' } });
    writeFileSync(join(dir, 'f.json'), JSON.stringify(f));
    writeFileSync(join(dir, 'l.json'), JSON.stringify({ data: [{ id: 'alertaId1', name: 'NovuChat — Error de envío incierto' }] }));
    writeFileSync(join(dir, 'c.json'), JSON.stringify({ data: creds() }));
    writeFileSync(join(dir, 't.json'), JSON.stringify({ phone: PHONE, rele: RELE }));
    writeFileSync(join(dir, 'p.txt'), PATH);
    const r = spawnSync('python3', ['-I', lib, 'plan', join(dir, 'f.json'), join(dir, 'l.json'), join(dir, 'c.json'), join(dir, 't.json'), join(dir, 'p.txt'), ALIAS, '', join(dir, 'cuerpo.json'), join(dir, 'plan.json')], {
      encoding: 'utf8', cwd: RAIZ, // el script corre en la raíz del repo (resuelve scripts/lib/ con ruta relativa)
      // la lista negra la fija el shell (una sola fuente): se toma del propio script
      env: { TIMBRE_RE_AJENO: /export TIMBRE_RE_AJENO='([^']+)'/.exec(fuente)![1] },
    });
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
    const cuerpo = JSON.parse(leerTxt(join(dir, 'cuerpo.json'))) as { nodes: Array<{ name: string; parameters: Record<string, unknown> }> };
    expect(cuerpo.nodes.find((n) => n.name === 'Nota')!.parameters.content).toBe('ruta <marcador> y <marcador>');
    expect(JSON.stringify(cuerpo.nodes.find((n) => n.name === 'Nota'))).not.toContain(PATH);
    expect(cuerpo.nodes.find((n) => n.name === 'Timbre')!.parameters.path).toBe(PATH);
  });
});

describe('cargar-timbre-n8n.sh: crear y quitar las tres credenciales previas', { timeout: 90_000 }, () => {
  const GCLOUD_FALSO = `#!/bin/bash
echo "$*" >> "$FAKE_DIR/gcloud-llamadas"
if [ "$1 $2" = "config get-value" ]; then echo "cuenta-de-prueba"; exit 0; fi
if [ -e "$FAKE_DIR/gcloud-falla" ]; then echo "error de prueba" >&2; exit 1; fi
if [ -e "$FAKE_DIR/secreto-segunda" ] && [ "$(grep -c '^secrets' "$FAKE_DIR/gcloud-llamadas")" -ge 2 ]; then cat "$FAKE_DIR/secreto-segunda"; exit 0; fi
cat "$FAKE_DIR/secreto"
`;
  const N = {
    ingesta: `NovuChat ingesta (${ALIAS})`,
    rele: `AAB1 envío · ${ALIAS}`,
    graph: `WhatsApp ${ALIAS} (envío)`,
  };
  const PROY = ['--proyecto', 'novuchat-demo'];
  const CRUZ = ['--crear-credenciales', ...PROY];
  const QUITA = ['--quitar-credenciales'];
  const graphLlamadas = () => leerTxt(join(dir, 'graph-llamadas')).split('\n').filter(Boolean);

  /** Todo lo que haya quedado en disco (runtime y tmp) NO puede traer un valor secreto. Sin comprobar-y-luego-usar. */
  const archivos = (d: string): string[] => {
    let ents: Dirent[] = [];
    try { ents = readdirSync(d, { withFileTypes: true }); } catch { return []; }
    return ents.flatMap((e) => (e.isDirectory() ? archivos(join(d, e.name)) : [join(d, e.name)]));
  };
  const sinValoresEnDisco = () => {
    for (const d of [runtime, join(dir, 'tmp')]) {
      for (const f of archivos(d)) for (const s of [INGESTA, WA_TOKEN, WABA_ID]) expect(leerTxt(f), f).not.toContain(s);
    }
  };
  const gcloudLlamadas = () => leerTxt(join(dir, 'gcloud-llamadas')).split('\n').filter(Boolean).filter((l) => !l.startsWith('config get-value'));
  const dato = (nombre: string) => creds().find((c) => c.name === nombre);
  const envConWA = () => writeFileSync(envFile, `N8N_BASE_URL=${BASE}\nN8N_API_KEY=${API_KEY}\nWA_TOKEN="${WA_TOKEN}"\nWABA_ID=${WABA_ID}\nWA_APP_ID=${APP_ID}\n`, { mode: 0o600 });

  beforeEach(() => {
    writeFileSync(join(bin, 'gcloud'), GCLOUD_FALSO);
    chmodSync(join(bin, 'gcloud'), 0o755);
    writeFileSync(join(dir, 'secreto'), INGESTA);
    envConWA();
    writeFileSync(join(dir, 'graph-app.json'), JSON.stringify({ id: APP_ID, name: 'NovuChat-Demo-A' }));
    // una instancia SIN las tres, con una ajena
    writeFileSync(join(dir, 'creds.json'), JSON.stringify([{ id: 'o1', name: 'NovuChat ingesta (otro)', type: 'httpHeaderAuth' }]));
  });

  it('seco: solo lee (GET), no llama a gcloud, no toca el entorno y sale 1', () => {
    const r = correr([...A(), ...CRUZ]);
    expect(r.codigo).toBe(1);
    expect(r.salida).toContain('(haría)');
    expect(r.salida).toContain('no lee el secreto');
    expect(escrituras()).toEqual([]);
    expect(gcloudLlamadas()).toEqual([]);
    expect(creds()).toHaveLength(1);
    expect(readdirSync(runtime)).toEqual([`novuchat-salida-persona-${ALIAS}.json`]);
  });

  it('--aplicar crea las tres, por nombre y tipo, con el valor que corresponde, sin imprimirlo ni dejarlo en disco', () => {
    const r = correr([...A(), ...CRUZ, ...APLICAR]);
    expect(r.codigo).toBe(0);
    expect(dato(N.ingesta)).toMatchObject({ type: 'httpHeaderAuth', _data: { name: 'Authorization', value: `Bearer ${INGESTA}` } });
    // D2: el relé va INERTE, nunca el token ni la URL reales
    expect(dato(N.rele)).toMatchObject({ type: 'httpHeaderAuth', _data: { name: 'Authorization', value: 'Bearer INERTE-NO-ENVIAR' } });
    expect(dato(N.graph)).toMatchObject({ type: 'whatsAppApi', _data: { accessToken: WA_TOKEN, businessAccountId: WABA_ID } });
    // el secreto sale de INGESTA_DEMOA (alias en mayúsculas), versión latest, de Secret Manager
    expect(gcloudLlamadas().length).toBeGreaterThan(0);
    for (const l of gcloudLlamadas()) expect(l).toMatch(/^secrets versions access latest --secret=INGESTA_DEMOA --project novuchat-demo$/);
    // solo POST /credentials: ni flujos, ni PATCH, ni DELETE, ni credenciales ajenas
    expect(escrituras()).toEqual(['POST /credentials', 'POST /credentials', 'POST /credentials']);
    expect(creds().find((c) => c.id === 'o1')?.name).toBe('NovuChat ingesta (otro)');
    expect(flujos()).toEqual([]);
    // la entrega del timbre no se consume en este paso
    expect(existe(entregaRuta())).toBe(true);
    // respaldo: solo él queda en el directorio de ejecución (700), modo 600, sin valores
    const m = /respaldo previo[^:]*: (\S+respaldo-vivo\.json)/.exec(r.salida);
    expect(m).not.toBeNull();
    expect(modoDe(m![1])).toBe(0o600);
    expect(modoDe(dirname(m![1]))).toBe(0o700);
    expect(readdirSync(dirname(m![1]))).toEqual(['respaldo-vivo.json']);
    sinValoresEnDisco();
  });

  it('idempotente: repetir no sobrescribe ni duplica, avisa y sale 0 sin escribir', () => {
    expect(correr([...A(), ...CRUZ, ...APLICAR]).codigo).toBe(0);
    const antes = escrituras().length;
    const r = correr([...A(), ...CRUZ, ...APLICAR]);
    expect(r.codigo).toBe(0);
    expect(r.salida).toContain('nada que hacer');
    expect(escrituras().length).toBe(antes);
    expect(creds().filter((c) => Object.values(N).includes(c.name))).toHaveLength(3);
    // y el seco también dice 0
    expect(correr([...A(), ...CRUZ]).codigo).toBe(0);
  });

  it('una que ya existe NO se sobrescribe (conserva su valor); se crean solo las que faltan', () => {
    writeFileSync(join(dir, 'creds.json'), JSON.stringify([
      { id: 'i9', name: N.ingesta, type: 'httpHeaderAuth', _data: { name: 'Authorization', value: 'Bearer ORIGINAL' } },
    ]));
    const r = correr([...A(), ...CRUZ, ...APLICAR]);
    expect(r.codigo).toBe(0);
    expect(r.salida).toContain('NO se sobrescribe');
    expect(dato(N.ingesta)?._data?.value).toBe('Bearer ORIGINAL');
    expect(dato(N.rele)).toBeDefined();
    expect(dato(N.graph)).toBeDefined();
    expect(escrituras()).toEqual(['POST /credentials', 'POST /credentials']);
    // con la de ingesta ya hecha, no hace falta leer el secreto
    expect(gcloudLlamadas()).toEqual([]);
  });

  it.each([
    ['duplicada (mismo nombre y tipo)', (c: Cred[]) => [...c, { id: 'd1', name: N.rele, type: 'httpHeaderAuth' }, { id: 'd2', name: N.rele, type: 'httpHeaderAuth' }]],
    ['el nombre existe con OTRO tipo', (c: Cred[]) => [...c, { id: 'd1', name: N.graph, type: 'httpHeaderAuth' }]],
  ])('%s: sale 2 sin escribir ni leer el secreto', (_n, cambio) => {
    writeFileSync(join(dir, 'creds.json'), JSON.stringify(cambio(creds())));
    const r = correr([...A(), ...CRUZ, ...APLICAR]);
    expect(r.codigo).toBe(2);
    expect(escrituras()).toEqual([]);
    expect(gcloudLlamadas()).toEqual([]);
  });

  it('--env sin WA_TOKEN (o WABA_ID con forma mala): sale 2 sin escribir y nombra la variable, no el valor', () => {
    writeFileSync(envFile, `N8N_BASE_URL=${BASE}\nN8N_API_KEY=${API_KEY}\nWABA_ID=${WABA_ID}\n`, { mode: 0o600 });
    const a = correr([...A(), ...CRUZ, ...APLICAR]);
    expect(a.codigo).toBe(2);
    expect(a.salida).toContain('WA_TOKEN');
    writeFileSync(envFile, `N8N_BASE_URL=${BASE}\nN8N_API_KEY=${API_KEY}\nWA_TOKEN=${WA_TOKEN}\nWABA_ID=12ab\n`, { mode: 0o600 });
    const b = correr([...A(), ...CRUZ, ...APLICAR]);
    expect(b.codigo).toBe(2);
    expect(b.salida).toContain('WABA_ID');
    expect(escrituras()).toEqual([]);
  });

  it('el seco con --env sin las variables de WhatsApp: también sale 2 (se ve antes de aplicar)', () => {
    writeFileSync(envFile, `N8N_BASE_URL=${BASE}\nN8N_API_KEY=${API_KEY}\n`, { mode: 0o600 });
    expect(correr([...A(), ...CRUZ]).codigo).toBe(2);
  });

  it.each([
    ['gcloud falla', () => writeFileSync(join(dir, 'gcloud-falla'), '')],
    ['el secreto termina en salto de línea', () => writeFileSync(join(dir, 'secreto'), INGESTA + '\n')],
    ['el secreto es más corto', () => writeFileSync(join(dir, 'secreto'), INGESTA.slice(0, 40))],
    ['el secreto no es hexadecimal', () => writeFileSync(join(dir, 'secreto'), 'no-es-hexadecimal')],
  ])('%s: sale 2 ANTES de escribir nada', (_n, preparar) => {
    preparar();
    const r = correr([...A(), ...CRUZ, ...APLICAR]);
    expect(r.codigo).toBe(2);
    expect(escrituras()).toEqual([]);
    expect(creds()).toHaveLength(1);
  });

  it('si n8n falla al crear (500): sale 3, deja el respaldo y no deja valores en disco', () => {
    writeFileSync(join(dir, 'falla-POST-credentials'), '');
    const r = correr([...A(), ...CRUZ, ...APLICAR]);
    expect(r.codigo).toBe(3);
    expect(/respaldo previo[^:]*: (\S+respaldo-vivo\.json)/.exec(r.salida)).not.toBeNull();
    sinValoresEnDisco();
  });

  it('cargar el timbre después de crearlas: las encuentra por nombre y tipo y completa el flujo', () => {
    expect(correr([...A(), ...CRUZ, ...APLICAR]).codigo).toBe(0);
    const r = correr([...A(), ...APLICAR]);
    expect(r.codigo).toBe(0);
    const f = flujos()[0];
    const nodo = (n: string) => f.nodes.find((x) => x.name === n)!;
    expect(nodo('Reclamar').credentials?.httpHeaderAuth?.id).toBe(dato(N.ingesta)!.id);
    expect(nodo('Enviar por el relé').credentials?.httpHeaderAuth?.id).toBe(dato(N.rele)!.id);
    expect(nodo('Enviar por Graph').credentials?.whatsAppApi?.id).toBe(dato(N.graph)!.id);
    expect(nodo('Enviar por el relé').credentials?.httpHeaderAuth?.id).not.toBe(dato(N.ingesta)!.id);
  });

  describe('alias de ensayo: lista blanca (un alias de cliente real no usa estos modos)', () => {
    it.each([
      ['--crear-credenciales', ['--crear-credenciales', ...PROY]],
      ['--quitar-credenciales', ['--quitar-credenciales']],
      ['cargar con --rele-inerte --canal-graph y sin el mapa', ['--rele-inerte', '--canal-graph']],
      ['--activar sin el mapa', ['--activar']],
    ])('Bellido en %s: sale 2 sin tocar n8n (ni siquiera lo lee), también con --aplicar', (_n, modo) => {
      for (const extra of [[], APLICAR]) {
        const r = spawnSync('bash', [SCRIPT, '--alias', 'Bellido', '--env', envFile, ...modo, ...extra], {
          encoding: 'utf8',
          env: entornoDelEmulador(undefined, { PATH: `${bin}:/usr/bin:/bin`, FAKE_DIR: dir, FAKE_API_KEY: API_KEY, XDG_RUNTIME_DIR: runtime, TMPDIR: join(dir, 'tmp'), CONFIG_LOCAL_MD: tablaMd }),
        });
        expect(r.status).toBe(2);
        expect(`${r.stdout}${r.stderr}`).toContain('alias de ensayo');
      }
      expect(llamadas()).toEqual([]);
      expect(gcloudLlamadas()).toEqual([]);
    });

    it('«demoa» con otra capitalización tampoco pasa; «demoB» sí es un alias de ensayo', () => {
      expect(correr(['--alias', 'demoa', '--env', envFile, '--quitar-credenciales']).codigo).toBe(2);
      expect(llamadas()).toEqual([]);
      expect(correr(['--alias', 'demoB', '--env', envFile, '--quitar-credenciales']).codigo).toBe(0);
    });
  });

  describe('--quitar-credenciales: solo lo que creó este script y que nadie cita', () => {
    const tresPreexistentes = () => writeFileSync(join(dir, 'creds.json'), JSON.stringify([
      { id: 'p1', name: N.ingesta, type: 'httpHeaderAuth' },
      { id: 'p2', name: N.rele, type: 'httpHeaderAuth' },
      { id: 'p3', name: N.graph, type: 'whatsAppApi' },
    ]));

    it('credenciales preexistentes (sin registro de este script): NO se borran, y lo dice', () => {
      tresPreexistentes();
      const r = correr([...A(), ...QUITA, ...APLICAR]);
      expect(r.codigo).toBe(0);
      expect(r.salida).toContain('NO la creó este script');
      expect(escrituras()).toEqual([]);
      expect(creds().map((c) => c.id)).toEqual(['p1', 'p2', 'p3']);
    });

    it('crear sobre preexistentes avisa que las REUTILIZA; quitar después no las borra', () => {
      tresPreexistentes();
      const c = correr([...A(), ...CRUZ, ...APLICAR]);
      expect(c.codigo).toBe(0);
      expect(c.salida).toContain('REUTILIZA');
      expect(c.salida).toContain('NO la creó este script');
      expect(escrituras()).toEqual([]);
      expect(correr([...A(), ...QUITA, ...APLICAR]).codigo).toBe(0);
      expect(creds().map((x) => x.id)).toEqual(['p1', 'p2', 'p3']);
    });

    it('si falta una, crea esa y --quitar solo borra la que creó (las preexistentes se quedan)', () => {
      writeFileSync(join(dir, 'creds.json'), JSON.stringify([{ id: 'p1', name: N.ingesta, type: 'httpHeaderAuth' }]));
      expect(correr([...A(), ...CRUZ, ...APLICAR]).codigo).toBe(0);
      expect(creds()).toHaveLength(3);
      expect(correr([...A(), ...QUITA, ...APLICAR]).codigo).toBe(0);
      expect(creds().map((x) => x.id)).toEqual(['p1']);
    });

    it.each([
      ['por id', (id: string) => ({ httpHeaderAuth: { id, name: 'otro nombre' } })],
      ['por nombre', () => ({ httpHeaderAuth: { id: '', name: N.rele } })],
    ])('un flujo vivo cualquiera que cita una de las tres %s: sale 2 y no borra nada', (_n, cita) => {
      expect(correr([...A(), ...CRUZ, ...APLICAR]).codigo).toBe(0);
      const ing = dato(N.ingesta)!.id;
      writeFileSync(join(dir, 'wfs.json'), JSON.stringify([
        { id: 'wajeno', name: 'Flujo de un cliente', active: true, nodes: [{ name: 'Nodo', type: 'n8n-nodes-base.httpRequest', parameters: {}, credentials: cita(ing) }], connections: {}, settings: {} },
      ]));
      const antes = escrituras().length;
      const r = correr([...A(), ...QUITA, ...APLICAR]);
      expect(r.codigo).toBe(2);
      expect(r.salida).toContain('Flujo de un cliente');
      expect(escrituras().length).toBe(antes);
      expect(creds().filter((c) => Object.values(N).includes(c.name))).toHaveLength(3);
    });
  });

  describe('candado contra tokens ajenos en la credencial de WhatsApp', () => {
    const h = (s: string) => createHash('sha256').update(s).digest('hex');

    it('la app del .env con huella de app ajena: sale 2 sin escribir (seco y --aplicar), sin llamar a Graph', () => {
      for (const extra of [[], APLICAR]) {
        const r = correr([...A(), ...CRUZ, ...extra], { NOVUCHAT_APPS_AJENAS_HUELLAS_EXTRA: h(APP_ID) });
        expect(r.codigo).toBe(2);
        expect(r.salida).toContain('prohibiciones 5 y 7');
      }
      expect(escrituras()).toEqual([]);
      expect(graphLlamadas()).toEqual([]);
    });

    it('la WABA del .env con huella de WABA ajena: sale 2 sin escribir', () => {
      const r = correr([...A(), ...CRUZ, ...APLICAR], { NOVUCHAT_WABAS_AJENAS_HUELLAS_EXTRA: h(WABA_ID) });
      expect(r.codigo).toBe(2);
      expect(escrituras()).toEqual([]);
      expect(graphLlamadas()).toEqual([]);
    });

    it.each([
      ['Graph dice que el token es de AAB1-WA-Prod', { id: APP_ID, name: 'AAB1-WA-Prod' }],
      ['Graph contesta otra app que la del .env', { id: '99887766', name: 'NovuChat-Demo-A' }],
      ['Graph contesta un error (no se puede comprobar)', { error: { message: 'Invalid OAuth access token' } }],
      ['Graph no contesta', {}],
    ])('con --aplicar, si %s: aborta antes de escribir', (_n, rta) => {
      writeFileSync(join(dir, 'graph-app.json'), JSON.stringify(rta));
      const r = correr([...A(), ...CRUZ, ...APLICAR]);
      expect(r.codigo).toBe(2);
      expect(escrituras()).toEqual([]);
      expect(gcloudLlamadas()).toEqual([]);
    });

    it('un .env sin WA_APP_ID: aborta (sin saber de qué app es el token no se carga)', () => {
      writeFileSync(envFile, `N8N_BASE_URL=${BASE}\nN8N_API_KEY=${API_KEY}\nWA_TOKEN=${WA_TOKEN}\nWABA_ID=${WABA_ID}\n`, { mode: 0o600 });
      expect(correr([...A(), ...CRUZ, ...APLICAR]).codigo).toBe(2);
      expect(escrituras()).toEqual([]);
    });

    it('el caso propio: Graph confirma la app y se crea; el seco no consulta a Graph', () => {
      expect(correr([...A(), ...CRUZ]).codigo).toBe(1);
      expect(graphLlamadas()).toEqual([]);
      expect(correr([...A(), ...CRUZ, ...APLICAR]).codigo).toBe(0);
      expect(graphLlamadas()).toEqual(['GET /v26.0/app']);
    });
  });

  describe('versión del secreto, proyecto y cuerpo vacío', () => {
    it('--version <N> lee esa versión; sin ella es latest y el seco avisa que puede no ser la desplegada', () => {
      const seco = correr([...A(), ...CRUZ]);
      expect(seco.salida).toContain('latest');
      expect(seco.salida).toContain('rotar-ingesta.sh probar');
      expect(correr([...A(), ...CRUZ, '--version', '7', ...APLICAR]).codigo).toBe(0);
      for (const l of gcloudLlamadas()) expect(l).toContain('secrets versions access 7 ');
      expect(correr([...A(), ...CRUZ, '--version', 'x1']).codigo).toBe(2);
    });

    it('con --aplicar el proyecto NO se hereda de la variable PROYECTO: sin --proyecto sale 2 sin escribir', () => {
      const r = correr([...A(), '--crear-credenciales', ...APLICAR], { PROYECTO: 'otro-proyecto-x' });
      expect(r.codigo).toBe(2);
      expect(r.salida).toContain('--proyecto');
      expect(escrituras()).toEqual([]);
      expect(gcloudLlamadas()).toEqual([]);
      // el seco muestra el proyecto por omisión y la cuenta, no el de la variable
      const s = correr([...A(), '--crear-credenciales'], { PROYECTO: 'otro-proyecto-x' });
      expect(s.salida).toContain('novuchat-demo (por omisión)');
      expect(s.salida).toContain('cuenta-de-prueba');
      expect(s.salida).not.toContain('otro-proyecto-x');
    });

    it('si la segunda lectura del secreto sale vacía, no se envía ningún cuerpo vacío a n8n: sale 3', () => {
      writeFileSync(join(dir, 'secreto-segunda'), '');
      const r = correr([...A(), ...CRUZ, ...APLICAR]);
      expect(r.codigo).toBe(3);
      expect(r.salida).toContain('vacío');
      expect(escrituras()).toEqual([]);
      expect(creds()).toHaveLength(1);
    });
  });

  describe('--quitar-credenciales', () => {
    it('seco no escribe; --aplicar borra SOLO las tres (por nombre y tipo) y relee', () => {
      expect(correr([...A(), ...CRUZ, ...APLICAR]).codigo).toBe(0);
      // ajenas que NO se pueden tocar: el timbre y el mismo nombre con otro tipo
      writeFileSync(join(dir, 'creds.json'), JSON.stringify([
        ...creds(),
        { id: 't1', name: `Salida de persona (timbre ${ALIAS})`, type: 'httpHeaderAuth' },
        { id: 'x1', name: N.graph, type: 'httpHeaderAuth' },
      ]));
      const antes = llamadas().length;
      const seco = correr([...A(), ...QUITA]);
      expect(seco.codigo).toBe(1);
      expect(llamadas().slice(antes).filter((l) => !l.startsWith('GET '))).toEqual([]);
      expect(creds()).toHaveLength(6);

      const r = correr([...A(), ...QUITA, ...APLICAR]);
      expect(r.codigo).toBe(0);
      expect(creds().map((c) => c.id).sort()).toEqual(['o1', 't1', 'x1']);
      const borrados = llamadas().filter((l) => l.startsWith('DELETE '));
      expect(borrados).toHaveLength(3);
      for (const b of borrados) expect(b).toMatch(/^DELETE \/credentials\/\S+$/);
      for (const id of ['o1', 't1', 'x1']) expect(borrados.some((b) => b.endsWith('/' + id))).toBe(false);
      expect(llamadas().some((l) => l.includes('/workflows/') && !l.startsWith('GET '))).toBe(false);
      sinValoresEnDisco();
      // repetir: nada que hacer
      expect(correr([...A(), ...QUITA, ...APLICAR]).codigo).toBe(0);
    });

    it('se niega mientras el flujo del alias siga cargado (primero --quitar)', () => {
      expect(correr([...A(), ...CRUZ, ...APLICAR]).codigo).toBe(0);
      expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
      const antes = escrituras().length;
      const r = correr([...A(), ...QUITA, ...APLICAR]);
      expect(r.codigo).toBe(2);
      expect(r.salida).toContain('--quitar');
      expect(escrituras().length).toBe(antes);
      expect(correr([...A(), '--quitar', ...APLICAR]).codigo).toBe(0);
      expect(correr([...A(), ...QUITA, ...APLICAR]).codigo).toBe(0);
      expect(creds().filter((c) => Object.values(N).includes(c.name))).toEqual([]);
    });

    it('con duplicados de una de las tres: sale 2 sin borrar ninguna', () => {
      expect(correr([...A(), ...CRUZ, ...APLICAR]).codigo).toBe(0);
      writeFileSync(join(dir, 'creds.json'), JSON.stringify([...creds(), { id: 'd1', name: N.rele, type: 'httpHeaderAuth' }]));
      const antes = escrituras().length;
      expect(correr([...A(), ...QUITA, ...APLICAR]).codigo).toBe(2);
      expect(escrituras().length).toBe(antes);
    });
  });

  describe('--rele-inerte --canal-graph', () => {
    const SIN_RELE = () => tabla({ [`REEMPLAZAR_PHONE_NUMBER_ID_${ALIAS.toUpperCase()}`]: PHONE });
    beforeEach(() => instancia());

    it('no exige la fila del relé y el flujo queda con la URL inerte (.invalid)', () => {
      SIN_RELE();
      const r = correr([...A(), '--rele-inerte', '--canal-graph', ...APLICAR]);
      expect(r.codigo).toBe(0);
      const texto = JSON.stringify(flujos()[0]);
      expect(texto).toContain('http://relay-inerte.invalid');
      expect(texto).not.toContain('REEMPLAZAR_');
      expect(texto).not.toContain(RELE);
    });

    it('aunque la tabla traiga la URL real del relé, NO viaja al flujo', () => {
      const r = correr([...A(), '--rele-inerte', '--canal-graph', ...APLICAR]);
      expect(r.codigo).toBe(0);
      const texto = JSON.stringify(flujos()[0]);
      expect(texto).toContain('relay-inerte.invalid');
      expect(texto).not.toContain('rele-interno');
    });

    it('sin la opción, el relé sigue siendo obligatorio en la tabla', () => {
      SIN_RELE();
      expect(correr([...A(), ...APLICAR]).codigo).toBe(2);
      expect(escrituras()).toEqual([]);
    });

    it('mantiene los cerrojos: el nodo del relé no lleva la ingesta', () => {
      SIN_RELE();
      const f = JSON.parse(leerTxt(FLUJO_REAL)) as { nodes: Nodo[] };
      f.nodes.find((n) => n.name === 'Enviar por el relé')!.credentials = { httpHeaderAuth: { id: '', name: 'NovuChat ingesta (REEMPLAZAR_ALIAS)' } };
      const ruta = join(dir, 'trampa.json');
      writeFileSync(ruta, JSON.stringify(f));
      const r = correr([...A(), '--flujo', ruta, '--rele-inerte', '--canal-graph']);
      expect(r.codigo).toBe(2);
      expect(r.salida).toContain('Enviar por el relé manda a Meta o al relé y llevaría la credencial de ingesta');
    });
  });
});

describe('cargar-timbre-n8n.sh: clientes reales con credenciales EXISTENTES (--cred-ingesta, --cred-envio, --cred-rele)', () => {
  const REAL = 'cliente04';
  const NOM = { ingesta: "NovuChat ingesta (Comercio X's)", envio: "WhatsApp Comercio X's (envío)", rele: "Relé inerte Comercio X's (sin clave real)" };
  const MAPA = ['--cred-ingesta', NOM.ingesta, '--cred-envio', NOM.envio, '--cred-rele', NOM.rele];
  const R = ['--alias', REAL, '--env'];
  const AR = () => [...R, envFile];
  const SIN_RELE = () => tabla({ [`REEMPLAZAR_PHONE_NUMBER_ID_${REAL.toUpperCase()}`]: PHONE });
  const entregaReal = (alias = REAL) => {
    const ruta = join(runtime, `novuchat-salida-persona-${alias}.json`);
    writeFileSync(ruta, JSON.stringify({ alias, ruta: `${BASE}/webhook/${PATH}`, path: PATH, clave: CLAVE }), { mode: 0o600 });
    chmodSync(ruta, 0o600);
  };
  const instanciaReal = (extra: Cred[] = []) => {
    writeFileSync(join(dir, 'creds.json'), JSON.stringify([
      { id: 'qi', name: NOM.ingesta, type: 'httpHeaderAuth' },
      { id: 'qg', name: NOM.envio, type: 'whatsAppApi' },
      { id: 'qr', name: NOM.rele, type: 'httpHeaderAuth' },
      { id: 'o1', name: 'NovuChat ingesta (otro)', type: 'httpHeaderAuth' },
      ...extra,
    ]));
    writeFlujosVivos();
  };
  // Los flujos vivos del cliente que citan sus credenciales: la atadura al alias se comprueba contra ellos.
  // Forma REAL de los flujos: el número vive en un nodo Set «Config base» (assignments) y los nodos de envío lo
  // toman por EXPRESIÓN; el nodo que cita la credencial nunca trae el número literal.
  const configBase = (phone: string, nombre = 'phoneNumberId'): Nodo => ({
    name: 'Config base', type: 'n8n-nodes-base.set',
    parameters: { assignments: { assignments: [{ id: 'a1', name: nombre, value: phone, type: 'string' }] } },
  });
  const nodoVivo = (nombre: string, tipo: string, id: string, nom: string): Nodo => ({
    name: nombre, type: 'n8n-nodes-base.httpRequest',
    parameters: { url: "={{ 'https://graph.facebook.com/v21.0/' + $('Config base').first().json.phoneNumberId + '/messages' }}" },
    credentials: { [tipo]: { id, name: nom } },
  });
  const flujoVivo = (id: string, name: string, nodes: Nodo[], phone?: string, active = true) => ({
    id, name, active, nodes: phone ? [configBase(phone), ...nodes] : nodes, connections: {}, settings: {},
  });
  const writeFlujosVivos = (vivos: unknown[] = [flujoVivo('wv', 'Venta del cliente', [
    nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta),
    nodoVivo('Enviar', 'whatsAppApi', 'qg', NOM.envio),
  ], PHONE)]) => writeFileSync(join(dir, 'wfs.json'), JSON.stringify(vivos));
  const propio = () => flujos().find((f) => f.name === `NovuChat — Salida de persona (${REAL})`)!;
  const INERTE = ['--rele-inerte', '--canal-graph'];

  beforeEach(() => { instanciaReal(); entregaReal(); SIN_RELE(); });

  it('carga el flujo de cliente04 con las credenciales EXISTENTES por su nombre real (apóstrofo incluido), relé inerte, inactivo', () => {
    const r = correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]);
    expect(r.codigo).toBe(0);
    const f = propio();
    expect(f.name).toBe(`NovuChat — Salida de persona (${REAL})`);
    expect(f.active).toBe(false);
    const p = (n: string) => f.nodes.find((x) => x.name === n)!;
    expect(p('Reclamar').credentials?.httpHeaderAuth).toEqual({ id: 'qi', name: NOM.ingesta });
    expect(p('Confirmar').credentials?.httpHeaderAuth).toEqual({ id: 'qi', name: NOM.ingesta });
    expect(p('Enviar por Graph').credentials?.whatsAppApi).toEqual({ id: 'qg', name: NOM.envio });
    expect(p('Enviar por el relé').credentials?.httpHeaderAuth).toEqual({ id: 'qr', name: NOM.rele });
    expect(p('Timbre').credentials?.httpHeaderAuth?.name).toBe(`Salida de persona (timbre ${REAL})`);
    const texto = JSON.stringify(f);
    expect(texto).toContain('http://relay-inerte.invalid');
    expect(texto).not.toContain('REEMPLAZAR_');
    expect(texto).not.toContain('NovuChat ingesta (cliente04)');
    expect(existe(join(runtime, `novuchat-salida-persona-${REAL}.json`))).toBe(false);
  });

  it('sin crear credenciales con valores: la única credencial nueva es la del timbre, y no se escribe sobre las existentes', () => {
    expect(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]).codigo).toBe(0);
    const nuevas = creds().filter((c) => !['qi', 'qg', 'qr', 'o1'].includes(c.id));
    expect(nuevas.map((c) => c.name)).toEqual([`Salida de persona (timbre ${REAL})`]);
    for (const l of escrituras()) expect(l).not.toMatch(/credentials\/(qi|qg|qr|o1)/);
    expect(creds().filter((c) => ['qi', 'qg', 'qr'].includes(c.id)).every((c) => c._data === undefined)).toBe(true);
  });

  it('el seco solo lee, deja la entrega y sale 1', () => {
    const r = correr([...AR(), ...MAPA, ...INERTE]);
    expect(r.codigo).toBe(1);
    expect(escrituras()).toEqual([]);
    expect(existe(join(runtime, `novuchat-salida-persona-${REAL}.json`))).toBe(true);
    expect(r.salida).toContain(NOM.ingesta);
  });

  it('--activar y --quitar con el mismo mapa; --quitar no borra las credenciales existentes', () => {
    expect(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]).codigo).toBe(0);
    expect(correr([...AR(), ...MAPA, '--activar', ...APLICAR]).codigo).toBe(0);
    expect(propio().active).toBe(true);
    expect(correr([...AR(), '--quitar', ...APLICAR]).codigo).toBe(0);
    expect(flujos().map((f) => f.id)).toEqual(['wv']);
    expect(creds().map((c) => c.id).sort()).toEqual(['o1', 'qg', 'qi', 'qr']);
  });

  it('--activar con un mapa distinto del que se cargó: se niega (el flujo vivo cita otras credenciales)', () => {
    expect(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]).codigo).toBe(0);
    expect(correr([...AR(), '--activar', ...APLICAR]).codigo).toBe(2);
    expect(propio().active).toBe(false);
  });

  it.each([
    ['falta --cred-rele', ['--cred-ingesta', NOM.ingesta, '--cred-envio', NOM.envio]],
    ['falta --cred-ingesta', ['--cred-envio', NOM.envio, '--cred-rele', NOM.rele]],
    ['falta --cred-envio', ['--cred-ingesta', NOM.ingesta, '--cred-rele', NOM.rele]],
    ['un rol vacío', ['--cred-ingesta', '', '--cred-envio', NOM.envio, '--cred-rele', NOM.rele]],
    ['un rol repetido', ['--cred-ingesta', NOM.ingesta, '--cred-ingesta', NOM.ingesta, '--cred-envio', NOM.envio]],
    ['el mismo nombre en dos roles', ['--cred-ingesta', NOM.ingesta, '--cred-envio', NOM.ingesta, '--cred-rele', NOM.rele]],
    ['envío = ingesta', ['--cred-ingesta', NOM.ingesta, '--cred-envio', NOM.envio, '--cred-rele', NOM.ingesta]],
    ['un nombre con carácter de control', ['--cred-ingesta', 'a\tb', '--cred-envio', NOM.envio, '--cred-rele', NOM.rele]],
    ['un nombre con espacios en los extremos', ['--cred-ingesta', ' ' + NOM.ingesta, '--cred-envio', NOM.envio, '--cred-rele', NOM.rele]],
    ['un nombre de más de 100 caracteres', ['--cred-ingesta', 'x'.repeat(101), '--cred-envio', NOM.envio, '--cred-rele', NOM.rele]],
    ['un nombre de AAB1-WA-Prod', ['--cred-ingesta', NOM.ingesta, '--cred-envio', 'AAB1-WA-Prod (envío)', '--cred-rele', NOM.rele]],
    ['un nombre «SeguroLo Tengo»', ['--cred-ingesta', 'SeguroLo Tengo ingesta', '--cred-envio', NOM.envio, '--cred-rele', NOM.rele]],
    ['un nombre «WhatsApp-Modular»', ['--cred-ingesta', NOM.ingesta, '--cred-envio', 'WhatsApp-Modular envío', '--cred-rele', NOM.rele]],
    ['un nombre «Receptor»', ['--cred-ingesta', NOM.ingesta, '--cred-envio', NOM.envio, '--cred-rele', 'Receptor clientes']],
    ['un nombre «OTP»', ['--cred-ingesta', 'otp_service', '--cred-envio', NOM.envio, '--cred-rele', NOM.rele]],
    ['un rol que nombra el timbre', ['--cred-ingesta', NOM.ingesta, '--cred-envio', NOM.envio, '--cred-rele', `Salida de persona (timbre ${REAL})`]],
    ['una opción sin valor', ['--cred-ingesta']],
  ])('mapa inválido (%s): sale 2 sin llamar a n8n, también con --aplicar', (_n, mapa) => {
    for (const extra of [[], APLICAR]) {
      expect(correr([...AR(), ...mapa, ...INERTE, ...extra]).codigo).toBe(2);
    }
    expect(llamadas()).toEqual([]);
    expect(existe(join(runtime, `novuchat-salida-persona-${REAL}.json`))).toBe(true);
  });

  it('el mapa no se combina con --crear-credenciales ni --quitar-credenciales', () => {
    for (const modo of ['--crear-credenciales', '--quitar-credenciales']) {
      expect(correr([...AR(), ...MAPA, modo, '--proyecto', 'novuchat-demo']).codigo).toBe(2);
    }
    expect(llamadas()).toEqual([]);
  });

  it('un cliente real sigue sin poder usar --crear-credenciales ni --quitar-credenciales (lista blanca intacta)', () => {
    for (const modo of ['--crear-credenciales', '--quitar-credenciales']) {
      const r = correr([...AR(), modo, ...APLICAR]);
      expect(r.codigo).toBe(2);
      expect(r.salida).toContain('alias de ensayo');
    }
    expect(llamadas()).toEqual([]);
  });

  it.each([
    ['con apóstrofo', "Comercio'X"],
    ['con espacio', 'Mi Comercio'],
    ['con guion', 'cliente-04'],
    ['con punto y coma', 'a1;rm'],
    ['demasiado corto', 'a'],
    ['que empieza con dígito', '4cliente'],
  ])('alias %s: no es un alias válido (sale 2 sin tocar n8n)', (_n, alias) => {
    expect(correr(['--alias', alias, '--env', envFile, ...MAPA, ...INERTE]).codigo).toBe(2);
    expect(llamadas()).toEqual([]);
  });

  it('una credencial del mapa que no existe en n8n: aborta sin escribir y conserva la entrega', () => {
    instanciaReal();
    writeFileSync(join(dir, 'creds.json'), JSON.stringify(creds().filter((c) => c.id !== 'qg')));
    const r = correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]);
    expect(r.codigo).toBe(2);
    expect(r.salida).toContain(NOM.envio);
    expect(escrituras()).toEqual([]);
    expect(existe(join(runtime, `novuchat-salida-persona-${REAL}.json`))).toBe(true);
  });

  it('una credencial del mapa con otro tipo (ingesta como whatsAppApi): aborta sin escribir', () => {
    writeFileSync(join(dir, 'creds.json'), JSON.stringify(creds().map((c) => (c.id === 'qi' ? { ...c, type: 'whatsAppApi' } : c))));
    expect(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]).codigo).toBe(2);
    expect(escrituras()).toEqual([]);
  });

  it('dos credenciales con el mismo nombre y tipo: aborta sin escribir (no se elige una)', () => {
    writeFileSync(join(dir, 'creds.json'), JSON.stringify([...creds(), { id: 'qr2', name: NOM.rele, type: 'httpHeaderAuth' }]));
    expect(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]).codigo).toBe(2);
    expect(escrituras()).toEqual([]);
  });

  it('sin el mapa, un cliente real con otros nombres sigue abortando (credenciales por nombre del alias)', () => {
    expect(correr([...AR(), ...INERTE, ...APLICAR]).codigo).toBe(2);
    expect(escrituras()).toEqual([]);
  });

  describe('rol envío con httpHeaderAuth o whatsAppApi', () => {
    const conEnvioComo = (tipo: string) => {
      instanciaReal();
      writeFileSync(join(dir, 'creds.json'), JSON.stringify(creds().map((c) => (c.id === 'qg' ? { ...c, type: tipo } : c))));
      writeFlujosVivos([flujoVivo('wv', 'Venta del cliente', [
        nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta), nodoVivo('Enviar', tipo, 'qg', NOM.envio),
      ], PHONE)]);
    };
    const graph = () => propio().nodes.find((x) => x.name === 'Enviar por Graph')!;

    it('envío httpHeaderAuth: se acepta y el nodo pasa a autenticación genérica, con el mismo cuerpo y URL', () => {
      conEnvioComo('httpHeaderAuth');
      const r = correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]);
      expect(r.codigo).toBe(0);
      const g = graph();
      expect(g.credentials).toEqual({ httpHeaderAuth: { id: 'qg', name: NOM.envio } });
      expect(g.parameters?.authentication).toBe('genericCredentialType');
      expect(g.parameters?.genericAuthType).toBe('httpHeaderAuth');
      expect(g.parameters).not.toHaveProperty('nodeCredentialType');
      const plantilla = JSON.parse(readFileSync(join(RAIZ, 'Flujos', 'salida-de-persona.json'), 'utf8')).nodes.find((x: Nodo) => x.name === 'Enviar por Graph');
      expect(g.parameters?.url).toBe(plantilla.parameters.url);
      expect(g.parameters?.jsonBody).toBe(plantilla.parameters.jsonBody);
      expect(g.parameters?.options).toEqual(plantilla.parameters.options);
      // B3: los tres nodos de Graph se ajustan igual; «Leer adjunto» sigue con la ingesta.
      for (const n of ['Subir a Meta', 'Enviar adjunto por Graph']) {
        const x = propio().nodes.find((y) => y.name === n)!;
        expect(x.credentials, n).toEqual({ httpHeaderAuth: { id: 'qg', name: NOM.envio } });
        expect(x.parameters?.authentication, n).toBe('genericCredentialType');
        expect(x.parameters?.genericAuthType, n).toBe('httpHeaderAuth');
        expect(x.parameters, n).not.toHaveProperty('nodeCredentialType');
      }
      expect(Object.keys(propio().nodes.find((y) => y.name === 'Leer adjunto')!.credentials ?? {})).toEqual(['httpHeaderAuth']);
      expect(propio().nodes.find((y) => y.name === 'Leer adjunto')!.credentials?.httpHeaderAuth?.name).toBe(NOM.ingesta);
    });

    it('envío whatsAppApi: se acepta y el nodo queda como la plantilla (sin cambio de comportamiento)', () => {
      conEnvioComo('whatsAppApi');
      expect(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]).codigo).toBe(0);
      const g = graph();
      expect(g.credentials).toEqual({ whatsAppApi: { id: 'qg', name: NOM.envio } });
      expect(g.parameters?.authentication).toBe('predefinedCredentialType');
      expect(g.parameters?.nodeCredentialType).toBe('whatsAppApi');
    });

    it('envío de otro tipo (oAuth2Api): rechazado sin escribir', () => {
      conEnvioComo('oAuth2Api');
      const r = correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]);
      expect(r.codigo).toBe(2);
      expect(escrituras()).toEqual([]);
    });

    it.each(['httpHeaderAuth', 'whatsAppApi'])('ingesta = envío (mismo nombre) con envío %s: rechazado sin escribir', (tipo) => {
      conEnvioComo(tipo);
      const r = correr([...R, envFile, '--cred-ingesta', NOM.ingesta, '--cred-envio', NOM.ingesta, '--cred-rele', NOM.rele, ...INERTE, ...APLICAR]);
      expect(r.codigo).toBe(2);
      expect(escrituras()).toEqual([]);
    });

    it('relé = envío (mismo nombre): rechazado sin escribir', () => {
      conEnvioComo('httpHeaderAuth');
      expect(correr([...R, envFile, '--cred-ingesta', NOM.ingesta, '--cred-envio', NOM.rele, '--cred-rele', NOM.rele, ...INERTE, ...APLICAR]).codigo).toBe(2);
      expect(escrituras()).toEqual([]);
    });

    it('envío con el nombre de otra credencial (que sí existe): rechazado, porque no está atada al número del alias', () => {
      conEnvioComo('httpHeaderAuth');
      writeFileSync(join(dir, 'creds.json'), JSON.stringify([...creds(), { id: 'zz', name: 'Graph WhatsApp de otro (Bearer)', type: 'httpHeaderAuth' }]));
      const r = correr([...R, envFile, '--cred-ingesta', NOM.ingesta, '--cred-envio', 'Graph WhatsApp de otro (Bearer)', '--cred-rele', NOM.rele, ...INERTE, ...APLICAR]);
      expect(r.codigo).toBe(2);
      expect(escrituras()).toEqual([]);
    });

    describe('cruce relé/envío y URL de los nodos', () => {
      const vivoConNodos = (extra: Nodo[]) => writeFlujosVivos([flujoVivo('wv', 'Venta del cliente', [
        nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta), nodoVivo('Enviar', 'httpHeaderAuth', 'qg', NOM.envio), ...extra,
      ], PHONE)]);
      const rechaza = (args: string[] = [...AR(), ...MAPA]) => {
        const r = correr([...args, ...INERTE, ...APLICAR]);
        expect(r.codigo).toBe(2);
        expect(escrituras()).toEqual([]);
        return r;
      };
      it.each(['Graph WhatsApp Comercio (Bearer)', 'Réle con BEARER', 'GRÁPH'.replace('Á', 'A')])('relé con nombre «%s»: rechazado', (nombre) => {
        conEnvioComo('httpHeaderAuth');
        writeFileSync(join(dir, 'creds.json'), JSON.stringify([...creds(), { id: 'rx', name: nombre, type: 'httpHeaderAuth' }]));
        rechaza([...R, envFile, '--cred-ingesta', NOM.ingesta, '--cred-envio', NOM.envio, '--cred-rele', nombre]);
      });
      it('relé citado por un nodo «Enviar por Graph» de otro flujo: rechazado', () => {
        conEnvioComo('httpHeaderAuth');
        vivoConNodos([nodoVivo('Enviar por Graph', 'httpHeaderAuth', 'qr', NOM.rele)]);
        rechaza();
      });
      it.each(['Subir a Meta', 'Enviar adjunto por Graph'])('relé citado por un nodo «%s» de otro flujo: rechazado', (nodo) => {
        conEnvioComo('httpHeaderAuth');
        vivoConNodos([nodoVivo(nodo, 'httpHeaderAuth', 'qr', NOM.rele)]);
        rechaza();
      });
      it('envío citado por un nodo «Enviar por el relé» de otro flujo: rechazado', () => {
        conEnvioComo('httpHeaderAuth');
        vivoConNodos([nodoVivo('Enviar por el relé', 'httpHeaderAuth', 'qg', NOM.envio)]);
        rechaza();
      });
      const conUrl = (nodo: string, url: string) => {
        const f = JSON.parse(readFileSync(join(RAIZ, 'Flujos', 'salida-de-persona.json'), 'utf8'));
        f.nodes.find((x: Nodo) => x.name === nodo).parameters.url = url;
        const ruta = join(dir, 'url.json');
        writeFileSync(ruta, JSON.stringify(f));
        return ruta;
      };
      it.each(['Enviar por Graph', 'Subir a Meta', 'Enviar adjunto por Graph', 'Enviar por el relé'])('URL editada a otro host en «%s»: rechazado', (nodo) => {
        conEnvioComo('httpHeaderAuth');
        rechaza([...AR(), ...MAPA, '--flujo', conUrl(nodo, '=https://otro-host.example/v1/messages')]);
      });
      it('con las URL de la plantilla se carga (caso positivo, httpHeaderAuth y whatsAppApi)', () => {
        for (const tipo of ['httpHeaderAuth', 'whatsAppApi']) {
          conEnvioComo(tipo); entregaReal(); SIN_RELE();
          expect(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]).codigo).toBe(0);
        }
      });
    });

    it('el mismo nombre de envío en los dos tipos: aborta sin escribir (no se elige)', () => {
      conEnvioComo('httpHeaderAuth');
      writeFileSync(join(dir, 'creds.json'), JSON.stringify([...creds(), { id: 'qg2', name: NOM.envio, type: 'whatsAppApi' }]));
      expect(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]).codigo).toBe(2);
      expect(escrituras()).toEqual([]);
    });
  });

  const ajenoNum = '555000111';
  describe('atadura de las credenciales al número del alias', () => {
    const ajeno = ajenoNum;
    const fallaSinEscribir = (r: { codigo: number | null; salida: string }) => {
      expect(r.codigo).toBe(2);
      expect(r.salida).toContain('no están atadas al número de este alias');
      expect(r.salida).not.toContain(NOM.ingesta);
      expect(r.salida).not.toContain(NOM.envio);
      expect(escrituras()).toEqual([]);
      expect(existe(join(runtime, `novuchat-salida-persona-${REAL}.json`))).toBe(true);
    };

    const MSG_INDETERMINADO = 'una credencial la cita un flujo cuyo número no se puede leer';
    // Un flujo que cita la credencial y cuyo número no se puede leer es INDETERMINADO: aborta sin escribir, con un mensaje fijo sin nombres.
    const indeterminado = (r: { codigo: number | null; salida: string }) => {
      expect(r.codigo).toBe(2);
      expect(r.salida).toContain(MSG_INDETERMINADO);
      expect(r.salida).not.toContain(NOM.ingesta);
      expect(r.salida).not.toContain(NOM.envio);
      expect(escrituras()).toEqual([]);
      expect(existe(join(runtime, `novuchat-salida-persona-${REAL}.json`))).toBe(true);
    };
    const venta = (extra: Nodo[] = []) => flujoVivo('wv', 'Venta del cliente', [
      nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta), nodoVivo('Enviar', 'whatsAppApi', 'qg', NOM.envio), ...extra,
    ], PHONE);

    it('mapa vinculado: carga, y el seco dice «vinculada al alias: sí» por rol', () => {
      const seco = correr([...AR(), ...MAPA, ...INERTE]);
      expect(seco.codigo).toBe(1);
      expect(seco.salida).toContain('credencial de ingesta vinculada al alias: sí');
      expect(seco.salida).toContain('credencial de envío vinculada al alias: sí');
      expect(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]).codigo).toBe(0);
    });

    it('mapa con la ingesta de otro alias (la cita solo un flujo con otro número), aborta sin escribir', () => {
      writeFlujosVivos([
        flujoVivo('wa', 'Venta de otro comercio', [nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta)], ajeno),
        flujoVivo('wv', 'Venta del cliente', [nodoVivo('Enviar', 'whatsAppApi', 'qg', NOM.envio)], PHONE),
      ]);
      const r = correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]);
      fallaSinEscribir(r);
      expect(r.salida).toContain('credencial de ingesta vinculada al alias: no');
      expect(r.salida).toContain('credencial de envío vinculada al alias: sí');
    });

    it('mapa con el envío de otro alias, aborta sin escribir', () => {
      writeFlujosVivos([
        flujoVivo('wv', 'Venta del cliente', [nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta)], PHONE),
        flujoVivo('wa', 'Venta de otro comercio', [nodoVivo('Enviar', 'whatsAppApi', 'qg', NOM.envio)], ajeno),
      ]);
      const r = correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]);
      fallaSinEscribir(r);
      expect(r.salida).toContain('credencial de envío vinculada al alias: no');
    });

    it('credencial compartida por los flujos de A y de B: aborta sin escribir aunque un flujo la ate al alias', () => {
      writeFlujosVivos([
        flujoVivo('wv', 'Venta del cliente A', [nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta), nodoVivo('Enviar', 'whatsAppApi', 'qg', NOM.envio)], PHONE),
        flujoVivo('wa', 'Venta del cliente B', [nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta)], ajeno),
      ]);
      const r = correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]);
      fallaSinEscribir(r);
      expect(r.salida).toContain('credencial de ingesta vinculada al alias: no');
      expect(r.salida).toContain('credencial de envío vinculada al alias: sí');
    });

    it('un mismo flujo con el número del alias Y otro distinto cuenta como ajeno: aborta', () => {
      const f = flujoVivo('wv', 'Venta mezclada', [
        nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta), nodoVivo('Enviar', 'whatsAppApi', 'qg', NOM.envio),
      ], PHONE);
      f.nodes.push({ ...configBase(ajeno), name: 'Config de otro' });
      writeFlujosVivos([f]);
      fallaSinEscribir(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]));
    });

    it('ningún flujo vivo cita las credenciales: no hay atadura, aborta sin escribir', () => {
      writeFlujosVivos([]);
      fallaSinEscribir(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]));
      fallaSinEscribir(correr([...AR(), ...MAPA, ...INERTE]));
    });

    it('un flujo INACTIVO con el número del alias no basta para atar', () => {
      writeFlujosVivos([flujoVivo('wv', 'Venta del cliente', [
        nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta), nodoVivo('Enviar', 'whatsAppApi', 'qg', NOM.envio),
      ], PHONE, false)]);
      fallaSinEscribir(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]));
    });

    it('un flujo INACTIVO con otro número que cita la credencial cuenta como ajeno: aborta', () => {
      writeFlujosVivos([
        flujoVivo('wv', 'Venta del cliente', [nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta), nodoVivo('Enviar', 'whatsAppApi', 'qg', NOM.envio)], PHONE),
        flujoVivo('wd', 'Borrador de otro comercio', [nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta)], ajeno, false),
      ]);
      fallaSinEscribir(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]));
    });

    it('el número del alias dentro de otro número más largo no cuenta como atadura', () => {
      writeFlujosVivos([
        flujoVivo('wi', 'Ingesta del cliente', [nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta)], `1${PHONE}`),
        flujoVivo('wv', 'Envío del cliente', [nodoVivo('Enviar', 'whatsAppApi', 'qg', NOM.envio)], PHONE),
      ]);
      fallaSinEscribir(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]));
    });

    it('el número del alias escrito en cualquier otro lugar de un nodo (no en el Set) no ata', () => {
      const f = flujoVivo('wv', 'Venta del cliente', [
        nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta), nodoVivo('Enviar', 'whatsAppApi', 'qg', NOM.envio),
      ]);
      f.nodes.push({ name: 'Nota', type: 'n8n-nodes-base.code', parameters: { jsCode: `// atiende ${PHONE}` } });
      writeFlujosVivos([f]);
      indeterminado(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]));
    });

    it('la cita por nombre exige también el tipo: un flujo ajeno con ese nombre pero otro tipo no cuenta', () => {
      const raro = flujoVivo('wx', 'Otro con el mismo nombre', [nodoVivo('Otro', 'whatsAppApi', 'zz', NOM.ingesta)], ajeno);
      writeFlujosVivos([flujoVivo('wv', 'Venta del cliente', [nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta), nodoVivo('Enviar', 'whatsAppApi', 'qg', NOM.envio)], PHONE), raro]);
      const r = correr([...AR(), ...MAPA, ...INERTE]);
      expect(r.codigo).toBe(1);
      expect(r.salida).toContain('credencial de ingesta vinculada al alias: sí');
      expect(r.salida).toContain('credencial de envío vinculada al alias: sí');
    });

    it.each([
      ['Set con values.string (versión vieja)', (p: string): Nodo => ({ name: 'Config base', type: 'n8n-nodes-base.set', parameters: { values: { string: [{ name: 'phoneNumberId', value: p }] } } })],
      ['Set con phoneNumberIdEsperado y «=» inicial', (p: string): Nodo => configBase(`=${p}`, 'phoneNumberIdEsperado')],
      ['Set con phone_number_id', (p: string): Nodo => configBase(p, 'phone_number_id')],
      ['Set de tipo number (entero)', (p: string): Nodo => ({ name: 'Config base', type: 'n8n-nodes-base.set', parameters: { assignments: { assignments: [{ name: 'phoneNumberId', value: Number(p), type: 'number' }] } } })],
      ['Set con espacio inicial', (p: string): Nodo => configBase(` ${p}`)],
      ['Set con espacios alrededor del «=»', (p: string): Nodo => configBase(`= ${p} `)],
      ['Set con el campo en otra capitalización (PhoneNumberID)', (p: string): Nodo => configBase(p, 'PhoneNumberID')],
      ['Set con el campo PHONE_NUMBER_ID', (p: string): Nodo => configBase(p, 'PHONE_NUMBER_ID')],
    ])('reconoce el número en %s', (_n, config) => {
      writeFlujosVivos([{ ...flujoVivo('wv', 'Venta del cliente', [nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta), nodoVivo('Enviar', 'whatsAppApi', 'qg', NOM.envio)]), nodes: [config(PHONE), nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta), nodoVivo('Enviar', 'whatsAppApi', 'qg', NOM.envio)] }]);
      const r = correr([...AR(), ...MAPA, ...INERTE]);
      expect(r.codigo).toBe(1);
      expect(r.salida).toContain('credencial de ingesta vinculada al alias: sí');
      expect(r.salida).toContain('credencial de envío vinculada al alias: sí');
    });

    it('un número entero de OTRO comercio en un Set de tipo number cuenta como ajeno: aborta', () => {
      const otro: Nodo = { name: 'Config base', type: 'n8n-nodes-base.set', parameters: { assignments: { assignments: [{ name: 'phoneNumberId', value: Number(ajeno), type: 'number' }] } } };
      writeFlujosVivos([venta(), { ...flujoVivo('wa', 'Venta de otro comercio', [nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta)]), nodes: [otro, nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta)] }]);
      fallaSinEscribir(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]));
    });

    it('un flujo ACTIVO sin ningún número legible (forma agenda mínima: el número sale de un Code/HTTP, sin Set) que cita la credencial: indeterminado, aborta', () => {
      const agendaMinima = flujoVivo('wm', 'Agenda mínima', [
        { name: 'Config', type: 'n8n-nodes-base.code', parameters: { jsCode: 'return [{ json: { n: $env.NUMERO } }];' } },
        nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta),
      ]);
      writeFlujosVivos([venta(), agendaMinima]);
      indeterminado(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]));
      indeterminado(correr([...AR(), ...MAPA, ...INERTE]));
    });

    it('un flujo INACTIVO sin número legible que cita la credencial de envío: también indeterminado', () => {
      writeFlujosVivos([venta(), flujoVivo('wm', 'Borrador sin número', [nodoVivo('Enviar', 'whatsAppApi', 'qg', NOM.envio)], undefined, false)]);
      indeterminado(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]));
    });

    it('un flujo sin número que NO cita las credenciales del mapa no bloquea', () => {
      writeFlujosVivos([venta(), flujoVivo('wz', 'Otro asunto', [nodoVivo('Otro', 'httpHeaderAuth', 'zz', 'Otra credencial')])]);
      expect(correr([...AR(), ...MAPA, ...INERTE]).codigo).toBe(1);
    });

    it.each([
      ['un número de otro nombre de campo (numeroTelefonoId)', (p: string): Nodo => configBase(p, 'numeroTelefonoId')],
      ['un phoneNumberId con letras', (): Nodo => configBase('no-es-un-numero')],
      ['un phoneNumberId decimal no entero', (): Nodo => ({ name: 'Config base', type: 'n8n-nodes-base.set', parameters: { assignments: { assignments: [{ name: 'phoneNumberId', value: 98765.4321, type: 'number' }] } } })],
      ['un valor booleano', (): Nodo => ({ name: 'Config base', type: 'n8n-nodes-base.set', parameters: { assignments: { assignments: [{ name: 'phoneNumberId', value: true, type: 'boolean' }] } } })],
    ])('no se inventa un número: %s es indeterminado', (_n, config) => {
      writeFlujosVivos([{ ...flujoVivo('wv', 'Venta del cliente', []), nodes: [config(PHONE), nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta), nodoVivo('Enviar', 'whatsAppApi', 'qg', NOM.envio)] }]);
      indeterminado(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]));
    });

    it('sin la fila del teléfono del alias en la tabla, aborta sin escribir', () => {
      tabla({});
      const r = correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]);
      expect(r.codigo).toBe(2);
      expect(escrituras()).toEqual([]);
    });

    it('--tabla-demo-a no se combina con las credenciales existentes', () => {
      expect(correr([...AR(), ...MAPA, ...INERTE, '--tabla-demo-a']).codigo).toBe(2);
      expect(llamadas()).toEqual([]);
    });
  });

  describe('valor inerte del relé', () => {
    it('--rele-inerte exige --canal-graph también para un cliente real', () => {
      expect(correr([...AR(), ...MAPA, '--rele-inerte']).codigo).toBe(2);
      expect(correr([...AR(), ...MAPA, '--canal-graph']).codigo).toBe(2);
      expect(llamadas()).toEqual([]);
    });

    it('con la fila de la tabla en «pendiente» o con el marcador sin reemplazar, aborta; el relé inerte no la exige', () => {
      tabla({ [`REEMPLAZAR_PHONE_NUMBER_ID_${REAL.toUpperCase()}`]: 'pendiente' });
      expect(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]).codigo).toBe(2);
      tabla({});
      expect(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]).codigo).toBe(2);
      expect(escrituras()).toEqual([]);
      expect(flujos().map((f) => f.id)).toEqual(['wv']);
    });

    it('sin --rele-inerte, la fila del relé de la tabla (pendiente o ausente) sigue siendo obligatoria', () => {
      expect(correr([...AR(), ...MAPA, ...APLICAR]).codigo).toBe(2);
      tabla({ [`REEMPLAZAR_PHONE_NUMBER_ID_${REAL.toUpperCase()}`]: PHONE, [`REEMPLAZAR_URL_INTERNA_DEL_RELE_${REAL.toUpperCase()}`]: 'pendiente' });
      expect(correr([...AR(), ...MAPA, ...APLICAR]).codigo).toBe(2);
      expect(escrituras()).toEqual([]);
    });

    it('la URL real del relé de la tabla NO viaja al flujo con --rele-inerte', () => {
      tabla({ [`REEMPLAZAR_PHONE_NUMBER_ID_${REAL.toUpperCase()}`]: PHONE, [`REEMPLAZAR_URL_INTERNA_DEL_RELE_${REAL.toUpperCase()}`]: RELE });
      expect(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]).codigo).toBe(0);
      const t = JSON.stringify(propio());
      expect(t).toContain('relay-inerte.invalid');
      expect(t).not.toContain('rele-interno');
    });
  });

  it('no imprime secretos: ni la clave del timbre, ni el path, ni el phoneNumberId (correr() lo comprueba en cada salida)', () => {
    const r = correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]);
    expect(r.salida).not.toContain(CLAVE);
    expect(r.salida).not.toContain(PATH);
    expect(r.salida).not.toContain(PHONE);
    expect(r.salida).not.toContain(API_KEY);
  });

  it('el nodo de envío nunca lleva la ingesta aunque el JSON lo pida (cerrojo de roles con nombres reales)', () => {
    const f = JSON.parse(leerTxt(FLUJO_REAL)) as { nodes: Nodo[] };
    f.nodes.find((n) => n.name === 'Enviar por el relé')!.credentials = { httpHeaderAuth: { id: '', name: 'NovuChat ingesta (REEMPLAZAR_ALIAS)' } };
    const ruta = join(dir, 'trampa-real.json');
    writeFileSync(ruta, JSON.stringify(f));
    const r = correr([...AR(), '--flujo', ruta, ...MAPA, ...INERTE]);
    expect(r.codigo).toBe(2);
    expect(r.salida).toContain('Enviar por el relé manda a Meta o al relé y llevaría la credencial de ingesta');
    expect(escrituras()).toEqual([]);
  });

  it.each(['demoA', 'demoB'])('%s sin regresión: sin mapa sigue con los nombres de ensayo', (alias) => {
    writeFileSync(join(dir, 'creds.json'), JSON.stringify([
      { id: 'i1', name: `NovuChat ingesta (${alias})`, type: 'httpHeaderAuth' },
      { id: 'r1', name: `AAB1 envío · ${alias}`, type: 'httpHeaderAuth' },
      { id: 'g1', name: `WhatsApp ${alias} (envío)`, type: 'whatsAppApi' },
    ]));
    writeFileSync(join(dir, 'wfs.json'), '[]');
    writeFileSync(join(runtime, `novuchat-salida-persona-${alias}.json`), JSON.stringify({ alias, ruta: `${BASE}/webhook/${PATH}`, path: PATH, clave: CLAVE }), { mode: 0o600 });
    chmodSync(join(runtime, `novuchat-salida-persona-${alias}.json`), 0o600);
    tabla({ [`REEMPLAZAR_PHONE_NUMBER_ID_${alias.toUpperCase()}`]: PHONE, [`REEMPLAZAR_URL_INTERNA_DEL_RELE_${alias.toUpperCase()}`]: RELE });
    expect(correr(['--alias', alias, '--env', envFile, ...APLICAR]).codigo).toBe(0);
    const f = flujos().find((x) => x.name === `NovuChat — Salida de persona (${alias})`)!;
    expect(f.nodes.find((x) => x.name === 'Reclamar')!.credentials?.httpHeaderAuth?.name).toBe(`NovuChat ingesta (${alias})`);
    expect(f.nodes.find((x) => x.name === 'Enviar por Graph')!.credentials?.whatsAppApi?.name).toBe(`WhatsApp ${alias} (envío)`);
  });

  it('las variables TIMBRE_CRED_* heredadas del entorno se ignoran: sin el mapa, demoA sigue con los nombres de ensayo', () => {
    instancia(); entrega(); tabla();
    const vars = { TIMBRE_CRED_INGESTA: 'Heredada A', TIMBRE_CRED_ENVIO: 'Heredada B', TIMBRE_CRED_RELE: 'Heredada C' };
    const r = correr([...A()], vars);
    expect(r.codigo).toBe(1);
    expect(r.salida).toContain(`NovuChat ingesta (${ALIAS})`);
    expect(r.salida).not.toContain('Heredada');
    expect(escrituras()).toEqual([]);
  });

  it('las variables TIMBRE_CRED_* heredadas no sustituyen al mapa en un cliente real: aborta sin tocar n8n', () => {
    const vars = { TIMBRE_CRED_INGESTA: NOM.ingesta, TIMBRE_CRED_ENVIO: NOM.envio, TIMBRE_CRED_RELE: NOM.rele };
    const r = correr([...AR(), ...INERTE, ...APLICAR], vars);
    expect(r.codigo).toBe(2);
    expect(r.salida).toContain('alias de ensayo');
    expect(llamadas()).toEqual([]);
  });

  it('un nombre con NBSP dentro de la lista negra se rechaza igual que en el cerrojo de roles (misma normalización)', () => {
    const r = correr([...AR(), '--cred-ingesta', NOM.ingesta, '--cred-envio', 'Whatsapp\u00a0Modular envío', '--cred-rele', NOM.rele, ...INERTE]);
    expect(r.codigo).toBe(2);
    expect(r.salida).toContain('AAB1-WA-Prod');
    expect(llamadas()).toEqual([]);
  });

  it.each([
    ['guion no separable U+2011', 'Seguro‑Lo‑Tengo ingesta'],
    ['raya U+2013', 'Seguro–Lo–Tengo ingesta'],
    ['punto', 'Seguro.Lo.Tengo ingesta'],
    ['punto medio', 'Seguro·Lo·Tengo ingesta'],
    ['ancho cero U+200B', 'Seguro​LoTengo ingesta'],
    ['unión de palabras U+2060', 'Whats⁠App⁠Modular envío'],
    ['espacio no separable', 'Whatsapp Modular envío'],
    ['letras de ancho completo (NFKC)', 'ＳｅｇｕｒｏＬｏＴｅｎｇｏ ingesta'],
    ['mayúsculas y signos', 'AAB1 WA/Prod (envío)'],
  ])('lista negra de nombres, misma normalización en el shell: %s se rechaza (2, sin tocar n8n)', (_n, nombre) => {
    for (const mapa of [
      ['--cred-ingesta', nombre, '--cred-envio', NOM.envio, '--cred-rele', NOM.rele],
      ['--cred-ingesta', NOM.ingesta, '--cred-envio', NOM.envio, '--cred-rele', nombre],
    ]) {
      const r = correr([...AR(), ...mapa, ...INERTE]);
      expect(r.codigo).toBe(2);
      expect(r.salida).toContain('AAB1-WA-Prod');
    }
    expect(llamadas()).toEqual([]);
  });

  describe('la normalización de la lista negra, en lib.py', () => {
    const lib = () => {
      const fuente = leerTxt(SCRIPT);
      const ruta = join(dir, 'lib-norm.py');
      writeFileSync(ruta, /<<'PY'\n([\s\S]*?)\nPY\n/.exec(fuente)![1]);
      return { ruta, lista: /export TIMBRE_RE_AJENO='([^']+)'/.exec(fuente)![1] };
    };
    const ajeno = (nombre: string, conLista = true) => {
      const { ruta, lista } = lib();
      return spawnSync('python3', ['-I', ruta, 'ajeno', nombre], { encoding: 'utf8', env: conLista ? { TIMBRE_RE_AJENO: lista } : {} }).status;
    };

    it('0 = limpio, 3 = ajeno', () => {
      expect(ajeno(NOM.ingesta)).toBe(0);
      expect(ajeno('Seguro‑Lo Tengo')).toBe(3);
    });

    it('sin la lista (el shell no la fijó) no devuelve ni 0 ni 3: un fallo no puede pasar por «limpio»', () => {
      const cod = ajeno(NOM.ingesta, false);
      expect(cod).not.toBe(0);
      expect(cod).not.toBe(3);
    });

    it('LÍMITE CONOCIDO: una letra de otro alfabeto que NFKC no vuelve ASCII (omicron griega, e cirílica) no coincide; no se transliteran', () => {
      expect(ajeno('Seguro Lοtengo')).toBe(0);
      expect(ajeno('Sеguro Lo Tengo')).toBe(0);
    });

    it('el cerrojo de roles del flujo usa la misma normalización', () => {
      const { ruta, lista } = lib();
      const codigo = `import importlib.util, sys
e = importlib.util.spec_from_file_location("lib", sys.argv[1]); m = importlib.util.module_from_spec(e); e.loader.exec_module(m)
errs = m.revisar_roles([{"name": "X", "type": "n8n-nodes-base.httpRequest", "parameters": {}, "credentials": {"httpHeaderAuth": {"id": "a", "name": "Seguro\\u2011Lo\\u200bTengo"}}}], "cliente04")
print("\\n".join(errs))`;
      const r = spawnSync('python3', ['-I', '-c', codigo, ruta], { encoding: 'utf8', env: { TIMBRE_RE_AJENO: lista } });
      expect(r.stdout).toContain('X usa una credencial de AAB1-WA-Prod o de otro sistema: prohibido');
    });
  });

  it('la revisión de la lista negra falla CERRADO: si Python falla al revisar los nombres, aborta con 2 sin tocar n8n', () => {
    writeFileSync(join(bin, 'python3'), '#!/bin/bash\ncase " $* " in *" ajeno "*) exit 1 ;; esac\nexec /usr/bin/python3 "$@"\n');
    chmodSync(join(bin, 'python3'), 0o755);
    const r = correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]);
    expect(r.codigo).toBe(2);
    expect(r.salida).toContain('Error al revisar los nombres');
    expect(llamadas()).toEqual([]);
    expect(existe(join(runtime, `novuchat-salida-persona-${REAL}.json`))).toBe(true);
  });

  describe('--activar con el mapa vuelve a comprobar la atadura al alias', () => {
    const cargado = () => {
      expect(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]).codigo).toBe(0);
      expect(propio().active).toBe(false);
    };
    const citaAjena = (phone: string | undefined, active = true) => flujoVivo('wa', 'Venta de otro comercio', [nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta)], phone, active);
    const activaciones = () => llamadas().filter((l) => l.endsWith('/activate'));

    it('atado: el seco lo confirma y --aplicar activa', () => {
      cargado();
      const seco = correr([...AR(), '--activar', ...MAPA]);
      expect(seco.codigo).toBe(1);
      expect(seco.salida).toContain('credencial de ingesta vinculada al alias: sí');
      expect(seco.salida).toContain('credencial de envío vinculada al alias: sí');
      expect(activaciones()).toEqual([]);
      const r = correr([...AR(), '--activar', ...MAPA, ...APLICAR]);
      expect(r.codigo).toBe(0);
      expect(propio().active).toBe(true);
      expect(activaciones()).toHaveLength(1);
    });

    it('entre cargar y activar apareció un flujo ajeno que cita la credencial: aborta sin activar', () => {
      cargado();
      writeFileSync(join(dir, 'wfs.json'), JSON.stringify([...flujos(), citaAjena(ajenoNum)]));
      for (const extra of [[], APLICAR]) {
        const r = correr([...AR(), '--activar', ...MAPA, ...extra]);
        expect(r.codigo).toBe(2);
        expect(r.salida).toContain('credencial de ingesta vinculada al alias: no');
        expect(r.salida).not.toContain(NOM.ingesta);
      }
      expect(activaciones()).toEqual([]);
      expect(propio().active).toBe(false);
    });

    it('entre cargar y activar apareció un flujo con número ilegible que cita la credencial: indeterminado, aborta sin activar', () => {
      cargado();
      writeFileSync(join(dir, 'wfs.json'), JSON.stringify([...flujos(), citaAjena(undefined, false)]));
      const r = correr([...AR(), '--activar', ...MAPA, ...APLICAR]);
      expect(r.codigo).toBe(2);
      expect(r.salida).toContain('una credencial la cita un flujo cuyo número no se puede leer');
      expect(activaciones()).toEqual([]);
    });

    it('sin la fila del teléfono del alias en la tabla, no activa', () => {
      cargado();
      tabla({});
      expect(correr([...AR(), '--activar', ...MAPA, ...APLICAR]).codigo).toBe(2);
      expect(activaciones()).toEqual([]);
    });

    it('un alias de ensayo sin mapa se activa como antes (sin tabla)', () => {
      instancia(); entrega(); tabla();
      expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
      tabla({});
      expect(correr([...A(), '--activar', ...APLICAR]).codigo).toBe(0);
    });
  });

  describe('--recargar con el mapa de credenciales existentes', () => {
    const cargado = () => { expect(correr([...AR(), ...MAPA, ...INERTE, ...APLICAR]).codigo).toBe(0); };
    const viejo = () => {
      const f = flujos(); f[f.findIndex((x) => x.name === propio().name)].nodes.find((n) => n.name === 'Reclamar')!.parameters.zzViejo = 1;
      writeFileSync(join(dir, 'wfs.json'), JSON.stringify(f));
    };
    const sinEscrituras = (r: { codigo: number | null }, antes: string) => {
      expect(r.codigo).toBe(2);
      expect(escrituras()).toEqual([]);
      expect(leerTxt(join(dir, 'wfs.json'))).toBe(antes);
    };

    it('con el mapa y el relé inerte: recarga con un solo PUT, sin tocar credenciales', () => {
      cargado(); viejo();
      rmSync(join(dir, 'llamadas'), { force: true });
      const credsAntes = JSON.stringify(creds());
      const r = correr([...AR(), '--recargar', ...MAPA, ...INERTE, ...APLICAR]);
      expect(r.codigo).toBe(0);
      expect(escrituras()).toEqual([`PUT /workflows/${propio().id}`]);
      expect(JSON.stringify(creds())).toBe(credsAntes);
      expect(propio().nodes.find((n) => n.name === 'Reclamar')!.parameters.zzViejo).toBeUndefined();
    });

    it('C10 negada: un alias real sin el mapa --cred-*: sale 2 sin tocar n8n', () => {
      cargado();
      rmSync(join(dir, 'llamadas'), { force: true });
      const r = correr([...AR(), '--recargar', ...APLICAR]);
      expect(r.codigo).toBe(2);
      expect(r.salida).toContain('un cliente real');
      expect(llamadas()).toEqual([]);
    });

    it('C11 negada: la ingesta del mapa la cita un flujo de otro número: sale 2 sin escribir', () => {
      cargado(); viejo();
      writeFileSync(join(dir, 'wfs.json'), JSON.stringify([...flujos(), flujoVivo('wa', 'Venta de otro comercio', [nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta)], '555000111')]));
      const antes = leerTxt(join(dir, 'wfs.json'));
      rmSync(join(dir, 'llamadas'), { force: true });
      const r = correr([...AR(), '--recargar', ...MAPA, ...INERTE, ...APLICAR]);
      sinEscrituras(r, antes);
      expect(r.salida).toContain('no están atadas al número de este alias');
    });

    // Q'Taco (cliente04, 16/11/2026): ningún OTRO flujo cita sus credenciales, solo el «Salida de persona» del propio alias. Al recargar no se
    // estrena credencial alguna: el flujo vivo que ya las usa, activo y con SOLO el número del alias, las ata.
    describe('el flujo vivo del propio alias ata las credenciales que ya usa (solo al recargar)', () => {
      const soloElPropio = (cambio?: (f: ReturnType<typeof propio>) => void) => {
        const f = propio(); f.active = true; Object.assign(f, { activeVersionId: f.versionId }); cambio?.(f);
        writeFileSync(join(dir, 'wfs.json'), JSON.stringify([f]));      // ningún flujo de venta cita las credenciales
      };
      it('recarga con un solo PUT cuando ningún otro flujo las cita', () => {
        cargado(); viejo(); soloElPropio();
        rmSync(join(dir, 'llamadas'), { force: true });
        const r = correr([...AR(), '--recargar', ...MAPA, ...INERTE, ...APLICAR]);
        expect(r.codigo, r.salida.replace(/\x1b\[[0-9;]*m/g, '').slice(-500)).toBe(0);
        expect(r.salida).toContain('credencial de ingesta vinculada al alias: sí');
        expect(escrituras()[0]).toBe(`PUT /workflows/${propio().id}`);   // el PUT y la publicación del flujo activo
        expect(escrituras().some((e) => e.includes('/credentials'))).toBe(false);
      });
      it('NEGANDO: el flujo propio INACTIVO no ata nada: sale 2 sin escribir', () => {
        cargado(); viejo(); soloElPropio((f) => { f.active = false; });
        const antes = leerTxt(join(dir, 'wfs.json'));
        rmSync(join(dir, 'llamadas'), { force: true });
        const r = correr([...AR(), '--recargar', ...MAPA, ...INERTE, ...APLICAR]);
        sinEscrituras(r, antes);
        expect(r.salida).toContain('no están atadas al número de este alias');
      });
      it('NEGANDO: el flujo propio con OTRO número además del suyo no ata nada: sale 2 sin escribir', () => {
        cargado(); viejo(); soloElPropio((f) => { f.nodes.push({ ...configBase('555000111'), name: 'Config de otro' }); });
        const antes = leerTxt(join(dir, 'wfs.json'));
        rmSync(join(dir, 'llamadas'), { force: true });
        const r = correr([...AR(), '--recargar', ...MAPA, ...INERTE, ...APLICAR]);
        sinEscrituras(r, antes);
      });
      it('NEGANDO: el flujo propio cita la credencial solo por un NOMBRE viejo (otro id): no ata nada, sale 2 sin escribir', () => {
        cargado(); viejo();
        soloElPropio((f) => {
          for (const nodo of f.nodes.filter((z) => z.name !== 'Timbre')) {     // el Timbre conserva su credencial: otro cerrojo cortaría antes
            for (const ref of Object.values(nodo.credentials ?? {}) as Array<{ id: string; name: string }>) ref.id = 'id-de-otra-credencial';
          }
        });
        const antes = leerTxt(join(dir, 'wfs.json'));
        rmSync(join(dir, 'llamadas'), { force: true });
        const r = correr([...AR(), '--recargar', ...MAPA, ...INERTE, ...APLICAR]);
        sinEscrituras(r, antes);
        expect(r.salida).toContain('no están atadas al número de este alias');
      });
      it('NEGANDO: el flujo propio SIN número legible que cita la credencial es indeterminado: aborta sin escribir', () => {
        cargado(); viejo();
        soloElPropio((f) => { f.nodes = f.nodes.filter((nodo) => nodo.type !== 'n8n-nodes-base.set'); });
        const antes = leerTxt(join(dir, 'wfs.json'));
        rmSync(join(dir, 'llamadas'), { force: true });
        const r = correr([...AR(), '--recargar', ...MAPA, ...INERTE, ...APLICAR]);
        sinEscrituras(r, antes);
        expect(r.salida).toContain('una credencial la cita un flujo cuyo número no se puede leer');
      });
      it('NEGANDO: al CARGAR (no recargar) el propio flujo no cuenta: sigue exigiendo otro flujo', () => {
        cargado(); soloElPropio();
        const r = correr([...AR(), '--activar', ...MAPA, ...APLICAR]);
        expect(r.codigo).toBe(2);
        expect(r.salida).toContain('no están atadas al número de este alias');
      });
    });

    // --credenciales-del-vivo: los nombres salen del flujo vivo del alias, no de --cred-*.
    describe('--credenciales-del-vivo (los nombres salen del flujo vivo)', () => {
      const VIVO = ['--credenciales-del-vivo'];
      const retocar = (cambio: (f: ReturnType<typeof propio>) => void) => {
        const f = flujos(); cambio(f[f.findIndex((x) => x.name === propio().name)]);
        writeFileSync(join(dir, 'wfs.json'), JSON.stringify(f));
      };
      const nodoDe = (f: ReturnType<typeof propio>, nombre: string) => f.nodes.find((n) => n.name === nombre)!;

      it('vivo completo: toma los nombres, los imprime en seco y con --aplicar recarga con un solo PUT sin tocar credenciales', () => {
        cargado(); viejo();
        rmSync(join(dir, 'llamadas'), { force: true });
        const seco = correr([...AR(), '--recargar', ...VIVO, ...INERTE]);
        expect(seco.codigo, seco.salida.slice(-600)).toBe(1);
        expect(seco.salida).toContain(NOM.ingesta);
        expect(seco.salida).toContain(NOM.envio);
        expect(seco.salida).toContain(NOM.rele);
        expect(seco.salida).not.toContain(PATH);
        expect(seco.salida).not.toContain(CLAVE);
        expect(escrituras()).toEqual([]);
        const credsAntes = JSON.stringify(creds());
        const r = correr([...AR(), '--recargar', ...VIVO, ...INERTE, ...APLICAR]);
        expect(r.codigo, r.salida.slice(-600)).toBe(0);
        expect(escrituras()).toEqual([`PUT /workflows/${propio().id}`]);
        expect(JSON.stringify(creds())).toBe(credsAntes);
        expect(propio().nodes.find((n) => n.name === 'Reclamar')!.parameters.zzViejo).toBeUndefined();
      });

      it('NEGANDO: el nombre sale de la lista viva por id, no del nombre viejo guardado en el nodo', () => {
        cargado(); viejo();
        retocar((f) => { for (const n of f.nodes) for (const ref of Object.values(n.credentials ?? {}) as Array<{ id: string; name: string }>) { if (ref.id === 'qi') ref.name = 'nombre viejo'; } });
        const r = correr([...AR(), '--recargar', ...VIVO, ...INERTE]);
        expect(r.salida).toContain(NOM.ingesta);
        expect(r.salida).not.toContain('nombre viejo');
      });

      it('rol vacío (el relé no tiene credencial): sale 2 sin escribir y dice qué falta', () => {
        cargado(); viejo();
        retocar((f) => { nodoDe(f, 'Enviar por el relé').credentials = {}; });
        const antes = leerTxt(join(dir, 'wfs.json'));
        rmSync(join(dir, 'llamadas'), { force: true });
        for (const extra of [[], APLICAR]) {
          const r = correr([...AR(), '--recargar', ...VIVO, ...INERTE, ...extra]);
          sinEscrituras(r, antes);
          expect(r.salida).toContain('rol relé');
        }
      });

      it('rol sin ningún nodo en el vivo (ingesta): sale 2 sin escribir', () => {
        cargado(); viejo();
        retocar((f) => { f.nodes = f.nodes.filter((n) => !['Reclamar', 'Leer adjunto', 'Confirmar'].includes(n.name)); });
        const antes = leerTxt(join(dir, 'wfs.json'));
        rmSync(join(dir, 'llamadas'), { force: true });
        const r = correr([...AR(), '--recargar', ...VIVO, ...INERTE, ...APLICAR]);
        sinEscrituras(r, antes);
        expect(r.salida).toContain('rol ingesta');
      });

      it('nombres distintos en el mismo rol (dos nodos de envío con credenciales distintas): sale 2 sin escribir', () => {
        cargado(); viejo();
        writeFileSync(join(dir, 'creds.json'), JSON.stringify([...creds(), { id: 'qg2', name: 'Otro envío', type: 'whatsAppApi' }]));
        retocar((f) => { nodoDe(f, 'Subir a Meta').credentials = { whatsAppApi: { id: 'qg2', name: 'Otro envío' } }; });
        const antes = leerTxt(join(dir, 'wfs.json'));
        rmSync(join(dir, 'llamadas'), { force: true });
        for (const extra of [[], APLICAR]) {
          const r = correr([...AR(), '--recargar', ...VIVO, ...INERTE, ...extra]);
          sinEscrituras(r, antes);
          expect(r.salida).toContain('DISTINTAS');
        }
      });

      it('combinado con --cred-*: sale 2 sin tocar n8n', () => {
        cargado();
        rmSync(join(dir, 'llamadas'), { force: true });
        const r = correr([...AR(), '--recargar', ...VIVO, ...MAPA, ...INERTE, ...APLICAR]);
        expect(r.codigo).toBe(2);
        expect(r.salida).toContain('no se combina con --cred-ingesta');
        expect(llamadas()).toEqual([]);
      });

      it('solo acompaña a --recargar', () => {
        cargado();
        rmSync(join(dir, 'llamadas'), { force: true });
        const r = correr([...AR(), ...VIVO, ...INERTE]);
        expect(r.codigo).toBe(2);
        expect(llamadas()).toEqual([]);
      });

      it('relé inerte: el vivo apunta a relay-inerte.invalid y sin --rele-inerte --canal-graph aborta con 2 sin escribir', () => {
        cargado(); viejo();
        const antes = leerTxt(join(dir, 'wfs.json'));
        rmSync(join(dir, 'llamadas'), { force: true });
        const r = correr([...AR(), '--recargar', ...VIVO, ...APLICAR]);
        sinEscrituras(r, antes);
        expect(r.salida).toContain('--rele-inerte --canal-graph');
      });

      it('relé inerte: acepta la credencial que el vivo ya cita en el relé aunque no se llame «Relé inerte (<alias>)»', () => {
        cargado(); viejo();
        expect(NOM.rele).not.toBe(`Relé inerte (${REAL})`);
        const r = correr([...AR(), '--recargar', ...VIVO, ...INERTE, ...APLICAR]);
        expect(r.codigo, r.salida.slice(-600)).toBe(0);
        expect(r.salida).toContain(NOM.rele);
      });

      it('NEGANDO: no relaja la atadura: la ingesta citada por un flujo de otro número aborta con 2 sin escribir', () => {
        cargado(); viejo();
        writeFileSync(join(dir, 'wfs.json'), JSON.stringify([...flujos(), flujoVivo('wa', 'Venta de otro comercio', [nodoVivo('Ingesta', 'httpHeaderAuth', 'qi', NOM.ingesta)], '555000111')]));
        const antes = leerTxt(join(dir, 'wfs.json'));
        rmSync(join(dir, 'llamadas'), { force: true });
        const r = correr([...AR(), '--recargar', ...VIVO, ...INERTE, ...APLICAR]);
        sinEscrituras(r, antes);
        expect(r.salida).toContain('no están atadas al número de este alias');
      });

      it('NEGANDO: no relaja la lista negra: una credencial de AAB1 en el vivo aborta con 2', () => {
        cargado(); viejo();
        writeFileSync(join(dir, 'creds.json'), JSON.stringify(creds().map((c) => (c.id === 'qi' ? { ...c, name: 'AAB1-WA-Prod ingesta' } : c))));
        const antes = leerTxt(join(dir, 'wfs.json'));
        rmSync(join(dir, 'llamadas'), { force: true });
        const r = correr([...AR(), '--recargar', ...VIVO, ...INERTE, ...APLICAR]);
        sinEscrituras(r, antes);
      });
    });

    it('C12 negada: el envío del mapa lo cita un nodo «Enviar por el relé» de otro flujo: sale 2 sin escribir', () => {
      cargado(); viejo();
      writeFileSync(join(dir, 'wfs.json'), JSON.stringify([...flujos(), flujoVivo('wc', 'Cruce', [nodoVivo('Enviar por el relé', 'whatsAppApi', 'qg', NOM.envio)], PHONE)]));
      const antes = leerTxt(join(dir, 'wfs.json'));
      rmSync(join(dir, 'llamadas'), { force: true });
      const r = correr([...AR(), '--recargar', ...MAPA, ...INERTE, ...APLICAR]);
      sinEscrituras(r, antes);
      expect(r.salida).toContain('«Enviar por el relé»');
    });
  });

  it('--help documenta las tres opciones y el relé inerte', () => {
    const r = correr(['--help']);
    expect(r.codigo).toBe(0);
    for (const t of ['--cred-ingesta', '--cred-envio', '--cred-rele', 'CLIENTES REALES', 'VALOR INERTE DEL RELÉ']) expect(r.salida).toContain(t);
  });
});

describe('cargar-timbre-n8n.sh: la lista de flujos (grande y lenta)', () => {
  const lecturasDeLista = () => llamadas().filter((l) => l === 'GET /workflows').length;
  const caer = (rc: number, veces: number) => writeFileSync(join(dir, 'caer-lista'), `${rc} ${veces}`);

  it('el pedido de la lista espera 300 s con conexión de 10 s; los demás, 60 s', () => {
    const r = correr([...A(), ...APLICAR]);
    expect(r.codigo).toBe(0);
    const ps = pedidos();
    const listas = ps.filter((p) => p.startsWith('GET /workflows max='));
    expect(listas.length).toBeGreaterThan(0);
    for (const p of listas) expect(p).toContain('max=300 conn=10');
    for (const p of ps.filter((x) => !x.startsWith('GET /workflows max='))) expect(p).toContain('max=60 conn=None');
  });

  it.each([28, 7, 52, 56])('curl %i en la lista: UN reintento y el comando sigue', (rc) => {
    caer(rc, 1);
    const r = correr(A());
    expect(r.codigo).not.toBe(3);
    expect(lecturasDeLista()).toBe(2); // el fallo y el reintento
  });

  it('dos caídas seguidas: sin respuesta de n8n, salida 3, solo dos intentos', () => {
    caer(28, 5);
    const r = correr(A());
    expect(r.codigo).toBe(3);
    expect(r.salida).toContain('sin respuesta de n8n');
    expect(lecturasDeLista()).toBe(2);
  });

  it('un código de curl que no es de red (6) no se reintenta', () => {
    caer(6, 5);
    const r = correr(A());
    expect(r.codigo).toBe(3);
    expect(lecturasDeLista()).toBe(1);
  });

  it('HTTP 500 en la lista no se reintenta', () => {
    writeFileSync(join(dir, 'falla-GET-workflows'), '');
    const r = correr(A());
    expect(r.codigo).toBe(3);
    expect(r.salida).toContain('HTTP 500');
    expect(lecturasDeLista()).toBe(1);
  });

  it('seco: la lista se lee UNA vez por corrida', () => {
    correr(A());
    expect(lecturasDeLista()).toBe(1);
    expect(escrituras()).toEqual([]);
  });

  it('aplicar: la relectura posterior a escribir es nueva (credencial y flujo), no la caché', () => {
    const r = correr([...A(), ...APLICAR]);
    expect(r.codigo).toBe(0);
    const ll = llamadas();
    // 1 inicial + 1 tras escribir la credencial + 1 tras escribir el flujo
    expect(lecturasDeLista()).toBe(3);
    const iCred = ll.findIndex((l) => l.startsWith('POST /credentials') || l.startsWith('PATCH /credentials'));
    const iFlujo = ll.findIndex((l) => l.startsWith('POST /workflows') || l.startsWith('PUT /workflows'));
    const listas = ll.map((l, i) => (l === 'GET /workflows' ? i : -1)).filter((i) => i >= 0);
    expect(listas[0]).toBeLessThan(iCred);
    expect(listas[1]).toBeGreaterThan(iCred);
    expect(listas[1]).toBeLessThan(iFlujo);
    expect(listas[2]).toBeGreaterThan(iFlujo);
  });

  it('un reintento tras una escritura no cambia nada: las escrituras nunca se repiten', () => {
    caer(28, 1);
    correr([...A(), ...APLICAR]);
    const e = escrituras();
    expect(e.length).toBeGreaterThan(0);
    expect(e.filter((l) => l === 'POST /workflows').length).toBe(1);
    expect(e.filter((l) => l === 'POST /credentials').length).toBe(1);
  });
});

describe('cargar-timbre-n8n.sh: settings.errorWorkflow se resuelve por NOMBRE (flujo de alertas)', () => {
  const MARCADOR = 'REEMPLAZAR_ID_ERROR_WORKFLOW';
  const ID_ALERTA = 'alertaId1';

  it('el JSON versionado lleva el marcador exacto', () => {
    expect(JSON.parse(leerTxt(FLUJO_REAL)).settings.errorWorkflow).toBe(MARCADOR);
  });

  it('resuelto: el flujo enviado lleva el id de la alerta, ningún marcador, y el id no se imprime', () => {
    const r = correr([...A(), ...APLICAR]);
    expect(r.codigo).toBe(0);
    const f = flujos();
    expect((f[0] as unknown as { settings: Record<string, unknown> }).settings.errorWorkflow).toBe(ID_ALERTA);
    expect(JSON.stringify(f[0])).not.toContain('REEMPLAZAR_');
    expect(r.salida).not.toContain(ID_ALERTA);
  });

  it('seco: resuelve la alerta por nombre (lo dice el plan), no escribe y no imprime el id', () => {
    const r = correr(A());
    expect(r.codigo).toBe(1);
    expect(r.salida).toContain('settings.errorWorkflow resuelto por nombre');
    expect(r.salida).not.toContain(ID_ALERTA);
    expect(escrituras()).toEqual([]);
  });

  it('NEGATIVA: sin flujo de alertas en n8n, aborta y no escribe nada (ni la credencial)', () => {
    writeFileSync(join(dir, 'sin-alerta'), '');
    const r = correr([...A(), ...APLICAR]);
    expect(r.codigo).not.toBe(0);
    expect(r.salida).toContain('Error de envío incierto');
    expect(flujos()).toEqual([]);
    expect(escrituras()).toEqual([]);
  });

  it('NEGATIVA: el nombre de la alerta repetido es ambiguo: aborta sin elegir ni escribir el flujo', () => {
    writeFileSync(join(dir, 'alerta-repetida'), '');
    const r = correr([...A(), ...APLICAR]);
    expect(r.codigo).not.toBe(0);
    expect(r.salida).toMatch(/2 flujos llamados/);
    expect(flujos()).toEqual([]);
    expect(escrituras()).toEqual([]);
  });

  it('NEGATIVA: otro marcador desconocido sigue abortando (el plan sale 4 y el script 2, como antes; no lo tapa la resolución de la alerta)', () => {
    const j = JSON.parse(leerTxt(FLUJO_REAL));
    j.nodes[0].notes = 'x';
    j.nodes.find((n: { parameters?: Record<string, unknown> }) => n.parameters)!.parameters!.campoNuevo = 'REEMPLAZAR_MARCADOR_DESCONOCIDO';
    const ruta = join(dir, 'flujo-raro.json');
    writeFileSync(ruta, JSON.stringify(j));
    const r = correr([...A(), '--flujo', ruta]);
    expect(r.codigo).toBe(2);
    expect(r.salida).toContain('quedan marcadores sin reponer');
    expect(r.salida).toContain('REEMPLAZAR_MARCADOR_DESCONOCIDO');
    expect(escrituras()).toEqual([]);
    expect(r.salida).not.toContain(ID_ALERTA);
  });

  const conFlujo = (cambia: (j: any) => void) => {
    const j = JSON.parse(leerTxt(FLUJO_REAL));
    cambia(j);
    const ruta = join(dir, 'flujo-modificado.json');
    writeFileSync(ruta, JSON.stringify(j));
    return ruta;
  };
  const enUnNodo = (j: any) => { j.nodes.find((n: { parameters?: Record<string, unknown> }) => n.parameters)!.parameters.campoNuevo = MARCADOR; };

  it('NEGATIVA: el marcador de la alerta FUERA de settings (en un nodo), con el de settings: aborta sin escribir', () => {
    const r = correr([...A(), '--flujo', conFlujo(enUnNodo)]);
    expect(r.codigo).not.toBe(0);
    expect(r.salida).toContain('fuera de settings.errorWorkflow');
    expect(escrituras()).toEqual([]);
  });

  it('NEGATIVA: el marcador de la alerta fuera de settings y SIN el de settings: aborta sin escribir', () => {
    const r = correr([...A(), '--flujo', conFlujo((j) => { enUnNodo(j); delete j.settings.errorWorkflow; })]);
    expect(r.codigo).not.toBe(0);
    expect(escrituras()).toEqual([]);
  });

  it('un id concreto en settings.errorWorkflow se compara con el de la alerta: el bueno pasa, uno ajeno aborta sin escribir', () => {
    const bueno = correr([...A(), '--flujo', conFlujo((j) => { j.settings.errorWorkflow = ID_ALERTA; })]);
    expect(bueno.codigo).toBe(1);
    expect(bueno.salida).toContain('coincide');
    expect(escrituras()).toEqual([]);
    const ajeno = correr([...A(), '--flujo', conFlujo((j) => { j.settings.errorWorkflow = 'idDeOtroN8n'; })]);
    expect(ajeno.codigo).not.toBe(0);
    expect(ajeno.salida).toContain('no es el id del flujo');
    expect(ajeno.salida).not.toContain('idDeOtroN8n');
    expect(escrituras()).toEqual([]);
  });

  it('la alerta se resuelve una sola vez por carga: el segundo plan reutiliza el id (el cuerpo final lo lleva)', () => {
    const r = correr([...A(), ...APLICAR]);
    expect(r.codigo).toBe(0);
    expect(r.salida.match(/settings\.errorWorkflow resuelto por nombre/g)?.length ?? 0).toBeLessThanOrEqual(2);
    expect((flujos()[0] as unknown as { settings: Record<string, unknown> }).settings.errorWorkflow).toBe(ID_ALERTA);
  });
});

describe('cargar-timbre-n8n.sh: --recargar (actualiza el flujo vivo, sin entrega ni credenciales)', () => {
  const RE = () => [...A(), '--recargar'];
  const prepararCargado = () => { expect(correr([...A(), ...APLICAR]).codigo).toBe(0); rmSync(join(dir, 'llamadas'), { force: true }); };
  const guardarFlujos = (f: Flujo[]) => writeFileSync(join(dir, 'wfs.json'), JSON.stringify(f));
  // Simula la versión vieja del flujo: un parámetro de más en un nodo.
  const envejecer = () => { const f = flujos(); f[0].nodes.find((n) => n.name === 'Reclamar')!.parameters.zzViejo = 1; guardarFlujos(f); };
  const timbre = (f: Flujo) => f.nodes.find((n) => n.name === 'Timbre') as unknown as Nodo & { webhookId?: string };
  const alterar = (fn: (f: Flujo) => void) => { const f = flujos(); fn(f[0]); guardarFlujos(f); };
  const activoPublicado = () => alterar((f) => { f.active = true; f.activeVersionId = f.versionId; });
  const otroFlujo = (nodes: unknown[]): Flujo => ({ id: 'wotro2', name: 'Otro flujo cualquiera', active: false, nodes, connections: {}, settings: {} } as unknown as Flujo);
  const NO_ESCRIBE = (r: { codigo: number | null; salida: string }, antes: string) => {
    expect(r.codigo).toBe(2);
    expect(escrituras()).toEqual([]);
    expect(leerTxt(join(dir, 'wfs.json'))).toBe(antes);
    expect(r.salida).not.toContain('flujo actualizado');
  };
  /** Prepara el cargado, aplica la alteración, y comprueba que --recargar (seco y con --aplicar) sale 2 sin una sola escritura. */
  const niega = (alteracion: () => void, texto?: RegExp) => {
    prepararCargado(); alteracion();
    const antes = leerTxt(join(dir, 'wfs.json')), credsAntes = JSON.stringify(creds());
    for (const extra of [[], APLICAR]) {
      const r = correr([...RE(), ...extra]);
      NO_ESCRIBE(r, antes);
      if (texto) expect(r.salida).toMatch(texto);
    }
    expect(JSON.stringify(creds())).toBe(credsAntes);
  };

  it('seco: sin archivo de entrega, sale 1 («haría» un PUT), solo lee y no imprime valores', () => {
    prepararCargado(); envejecer();
    expect(existe(entregaRuta())).toBe(false);
    const r = correr(RE());
    expect(r.codigo).toBe(1);
    expect(r.salida).toContain('(haría)');
    expect(r.salida).toContain('se conserva (no se toca)');
    expect(escrituras()).toEqual([]);
  });

  it('--aplicar: un solo PUT al flujo vivo, nunca /credentials, conserva el path y el estado inactivo', () => {
    prepararCargado(); envejecer();
    const id = flujos()[0].id, credsAntes = JSON.stringify(creds()), webhookAntes = timbre(flujos()[0]).webhookId;
    const r = correr([...RE(), ...APLICAR]);
    expect(r.codigo).toBe(0);
    expect(escrituras()).toEqual([`PUT /workflows/${id}`]);
    expect(llamadas().some((l) => l.includes('/credentials') && !l.startsWith('GET '))).toBe(false);
    expect(JSON.stringify(creds())).toBe(credsAntes);
    const f = flujos()[0];
    expect(timbre(f).parameters.path).toBe(PATH);
    expect(timbre(f).webhookId).toBe(webhookAntes);
    expect(f.active).toBe(false);
    expect(f.nodes.find((n) => n.name === 'Reclamar')!.parameters.zzViejo).toBeUndefined();
    expect(existe(entregaRuta())).toBe(false);
  });

  it('idempotente: la segunda corrida dice «nada que hacer», sale 0 y no escribe (seco y --aplicar)', () => {
    prepararCargado(); envejecer();
    expect(correr([...RE(), ...APLICAR]).codigo).toBe(0);
    rmSync(join(dir, 'llamadas'), { force: true });
    for (const extra of [[], APLICAR]) {
      const r = correr([...RE(), ...extra]);
      expect(r.codigo).toBe(0);
      expect(r.salida).toContain('nada que hacer');
    }
    expect(escrituras()).toEqual([]);
  });

  it('flujo ACTIVO y publicado: PUT y publica (activate), conserva el path y queda activo con la última versión', () => {
    prepararCargado(); activoPublicado(); envejecer();
    const r = correr([...RE(), ...APLICAR]);
    expect(r.codigo).toBe(0);
    const id = flujos()[0].id;
    expect(escrituras()).toEqual([`PUT /workflows/${id}`, `POST /workflows/${id}/activate`]);
    const f = flujos()[0];
    expect(f.active).toBe(true);
    expect(f.activeVersionId).toBe(f.versionId);
    expect(timbre(f).parameters.path).toBe(PATH);
  });

  it('con un n8n que publica al guardar: no hay activate', () => {
    prepararCargado(); activoPublicado(); envejecer();
    writeFileSync(join(dir, 'publica-al-guardar'), '');
    expect(correr([...RE(), ...APLICAR]).codigo).toBe(0);
    expect(llamadas().filter((l) => /activate$/.test(l))).toEqual([]);
    expect(flujos()[0].activeVersionId).toBe(flujos()[0].versionId);
  });

  it('un n8n que guarda un borrador roto: sale 3 y NO publica', () => {
    prepararCargado(); activoPublicado(); envejecer();
    writeFileSync(join(dir, 'corrompe-borrador'), '');
    const r = correr([...RE(), ...APLICAR]);
    expect(r.codigo).toBe(3);
    expect(r.salida).toContain('NO coincide');
    expect(llamadas().filter((l) => /activate$/.test(l))).toEqual([]);
  });

  it('ni la salida ni el respaldo muestran secretos: el path del respaldo va como sha256', () => {
    prepararCargado(); envejecer();
    const r = correr([...RE(), ...APLICAR]);
    expect(r.codigo).toBe(0);
    const m = /respaldo previo[^:]*: (\S+respaldo-vivo\.json)/.exec(r.salida);
    expect(m).not.toBeNull();
    const t = leerTxt(m![1]);
    // El respaldo lleva por diseño el phoneNumberId y la URL del relé (ver la cabecera del script); lo demás no.
    for (const x of [PATH, CLAVE, API_KEY, INGESTA, WA_TOKEN, WABA_ID]) expect(t).not.toContain(x);
    expect(t).toContain('<capacidad>');
    expect(t).toContain(createHash('sha256').update(PATH).digest('hex'));
  });

  it('--recargar no se combina con otro modo', () => {
    prepararCargado();
    const r = correr([...RE(), '--activar']);
    expect(r.codigo).toBe(2);
    expect(llamadas()).toEqual([]);
  });

  describe('el relé, los ajustes, la carrera y la recuperación', () => {
    const INERTE = ['--rele-inerte', '--canal-graph'];
    const MSG_RELE = /URL del relé que se escribiría NO es la del flujo vivo/;
    it('relé: el vivo es inerte y la corrida no pide --rele-inerte: sale 2 sin escribir (seco y --aplicar)', () => {
      expect(correr([...A(), ...INERTE, ...APLICAR]).codigo).toBe(0);
      rmSync(join(dir, 'llamadas'), { force: true });
      const antes = leerTxt(join(dir, 'wfs.json'));
      for (const extra of [[], APLICAR]) { const r = correr([...RE(), ...extra]); NO_ESCRIBE(r, antes); expect(r.salida).toMatch(MSG_RELE); }
    });
    it('relé: el vivo trae el relé real y la corrida pide --rele-inerte: sale 2 sin escribir (seco y --aplicar)', () => {
      prepararCargado();
      const antes = leerTxt(join(dir, 'wfs.json'));
      for (const extra of [[], APLICAR]) { const r = correr([...RE(), ...INERTE, ...extra]); NO_ESCRIBE(r, antes); expect(r.salida).toMatch(MSG_RELE); }
    });
    it('relé: vivo inerte y corrida con --rele-inerte: recarga con un solo PUT', () => {
      expect(correr([...A(), ...INERTE, ...APLICAR]).codigo).toBe(0);
      envejecer(); rmSync(join(dir, 'llamadas'), { force: true });
      expect(correr([...RE(), ...INERTE, ...APLICAR]).codigo).toBe(0);
      expect(escrituras()).toEqual([`PUT /workflows/${flujos()[0].id}`]);
    });

    const flujoSinClave = (clave: string) => {
      const j = JSON.parse(leerTxt(FLUJO_REAL)); delete j.settings[clave];
      const ruta = join(dir, 'sin-clave.json'); writeFileSync(ruta, JSON.stringify(j)); return ruta;
    };
    it.each(['errorWorkflow', 'saveDataErrorExecution', 'saveExecutionProgress'])('ajustes: si el JSON nuevo QUITA «%s», el vivo se considera distinto (hay algo que hacer: sale 1)', (clave) => {
      prepararCargado();
      const r = correr([...RE(), '--flujo', flujoSinClave(clave)]);
      expect(r.codigo).toBe(1);
      expect(r.salida).not.toContain('nada que hacer');
    });
    it('ajustes: un valor por defecto que n8n añade al vivo (availableInMCP=false) no cuenta como diferencia', () => {
      prepararCargado();
      alterar((f) => { (f.settings as Record<string, unknown>).availableInMCP = false; });
      const r = correr(RE());
      expect(r.codigo).toBe(0);
      expect(r.salida).toContain('nada que hacer');
    });
    it('ajustes: una clave extra del vivo que no es un valor por defecto conocido sí es diferencia', () => {
      prepararCargado();
      alterar((f) => { (f.settings as Record<string, unknown>).claveAjena = 'x'; });
      expect(correr(RE()).codigo).toBe(1);
    });

    it('carrera: si el flujo cambió en n8n entre la primera lectura y el PUT, sale 2 sin escribir', () => {
      prepararCargado(); envejecer();
      writeFileSync(join(dir, 'carrera'), '');
      const r = correr([...RE(), ...APLICAR]);
      expect(r.codigo).toBe(2);
      expect(r.salida).toContain('cambió en n8n');
      expect(escrituras()).toEqual([]);
    });

    it('recuperación: PUT bien y el activate no arregla (3); la siguiente recarga cae en C14 (2) y remite a --activar, que publica', () => {
      prepararCargado(); activoPublicado(); envejecer();
      writeFileSync(join(dir, 'activar-no-arregla'), '');
      expect(correr([...RE(), ...APLICAR]).codigo).toBe(3);
      rmSync(join(dir, 'activar-no-arregla'));
      rmSync(join(dir, 'llamadas'), { force: true });
      const r = correr([...RE(), ...APLICAR]);
      expect(r.codigo).toBe(2);
      expect(r.salida).toContain('--activar');
      expect(escrituras()).toEqual([]);
      expect(correr([...A(), '--activar', ...APLICAR]).codigo).toBe(0);
      expect(flujos()[0].activeVersionId).toBe(flujos()[0].versionId);
    });
  });

  describe('--guardar-ejecuciones <hasta> (solo con --recargar): enciende el guardado de ejecuciones por un plazo', () => {
    // Fecha-hora ISO con zona -04:00 a N horas desde ahora.
    const enHoras = (h: number) => {
      const d = new Date(Date.now() + h * 3600_000 - 4 * 3600_000).toISOString().slice(0, 16);
      return `${d}-04:00`;
    };
    const ajustes = () => (flujos()[0].settings as Record<string, unknown>);
    const GE = (hasta: string) => ['--guardar-ejecuciones', hasta];

    it('con la opción: escribe saveData*Execution=all, conserva el resto de settings, imprime hasta cuándo y cómo apagarlo', () => {
      prepararCargado();
      const antes = { ...ajustes() };
      expect(antes.saveDataSuccessExecution).toBe('none');
      const hasta = enHoras(72);
      const r = correr([...RE(), ...GE(hasta), ...APLICAR]);
      expect(r.codigo).toBe(0);
      expect(escrituras()).toEqual([`PUT /workflows/${flujos()[0].id}`]);
      expect(ajustes().saveDataSuccessExecution).toBe('all');
      expect(ajustes().saveDataErrorExecution).toBe('all');
      const { saveDataSuccessExecution: _a, saveDataErrorExecution: _b, ...restoAntes } = antes;
      const { saveDataSuccessExecution: _c, saveDataErrorExecution: _d, ...restoDespues } = ajustes();
      expect(restoDespues).toEqual(restoAntes);
      expect(r.salida).toContain(hasta);
      expect(r.salida).toContain('SIN --guardar-ejecuciones');
      for (const x of [PATH, CLAVE, API_KEY]) expect(r.salida).not.toContain(x);
    });

    it('TIMBRE_GUARDAR_EJECUCIONES heredada del entorno NO enciende nada: sin la opción se escribe none', () => {
      prepararCargado();
      expect(correr([...RE(), ...GE(enHoras(72)), ...APLICAR]).codigo).toBe(0);
      expect(ajustes().saveDataSuccessExecution).toBe('all');
      const r = correr([...RE(), ...APLICAR], { TIMBRE_GUARDAR_EJECUCIONES: '1' });
      expect(r.codigo).toBe(0);
      expect(ajustes().saveDataSuccessExecution).toBe('none');
      expect(ajustes().saveDataErrorExecution).toBe('none');
    });

    it('seco con la opción: sale 1 (hay algo que hacer) y no escribe', () => {
      prepararCargado();
      const r = correr([...RE(), ...GE(enHoras(72))]);
      expect(r.codigo).toBe(1);
      expect(escrituras()).toEqual([]);
    });

    it('«nada que hacer» es correcto en ambos casos: con la opción y el vivo en all; sin la opción y el vivo en none', () => {
      prepararCargado();
      const hasta = enHoras(72);
      expect(correr([...RE(), ...GE(hasta), ...APLICAR]).codigo).toBe(0);
      rmSync(join(dir, 'llamadas'), { force: true });
      for (const extra of [[], APLICAR]) {
        const r = correr([...RE(), ...GE(hasta), ...extra]);
        expect(r.codigo).toBe(0);
        expect(r.salida).toContain('nada que hacer');
      }
      expect(escrituras()).toEqual([]);
      // Sin la opción el vivo (all) difiere de 'none': hay que apagar.
      expect(correr(RE()).codigo).toBe(1);
    });

    it('sin la opción vuelve a none (así se apaga a las 72 h)', () => {
      prepararCargado();
      expect(correr([...RE(), ...GE(enHoras(72)), ...APLICAR]).codigo).toBe(0);
      rmSync(join(dir, 'llamadas'), { force: true });
      const r = correr([...RE(), ...APLICAR]);
      expect(r.codigo).toBe(0);
      expect(escrituras()).toEqual([`PUT /workflows/${flujos()[0].id}`]);
      expect(ajustes().saveDataSuccessExecution).toBe('none');
      expect(ajustes().saveDataErrorExecution).toBe('none');
    });

    it('sin la opción, una recarga normal escribe none', () => {
      prepararCargado(); envejecer();
      expect(correr([...RE(), ...APLICAR]).codigo).toBe(0);
      expect(ajustes().saveDataSuccessExecution).toBe('none');
      expect(ajustes().saveDataErrorExecution).toBe('none');
    });

    const rechaza = (args: string[], texto?: RegExp) => {
      prepararCargado(); envejecer();
      const antes = leerTxt(join(dir, 'wfs.json'));
      for (const extra of [[], APLICAR]) {
        const r = correr([...args, ...extra]);
        expect(r.codigo).toBe(2);
        expect(llamadas()).toEqual([]);
        expect(leerTxt(join(dir, 'wfs.json'))).toBe(antes);
        if (texto) expect(r.salida).toMatch(texto);
      }
    };
    it('fecha pasada: rechaza sin tocar n8n', () => rechaza([...RE(), ...GE(enHoras(-1))], /ya pasó/));
    it('sin zona: rechaza sin tocar n8n', () => rechaza([...RE(), ...GE(enHoras(72).slice(0, 16))], /CON zona/));
    it('a más de 7 días: rechaza sin tocar n8n', () => rechaza([...RE(), ...GE(enHoras(24 * 7 + 2))], /7 días/));
    it('fecha imposible: rechaza sin tocar n8n', () => rechaza([...RE(), ...GE('2099-13-45T10:00-04:00')], /no es válida|7 días/));
    it('texto que no es fecha: rechaza sin tocar n8n', () => rechaza([...RE(), ...GE('mañana')], /CON zona/));
    it('fuera de --recargar (cargar, --activar): rechaza sin tocar n8n', () => {
      for (const modo of [[], ['--activar']]) {
        const r = correr([...A(), ...modo, ...GE(enHoras(72)), ...APLICAR]);
        expect(r.codigo).toBe(2);
        expect(r.salida).toContain('solo acompaña a --recargar');
        expect(llamadas()).toEqual([]);
      }
    });
  });

  describe('cerrojos (cada uno sale 2 sin una sola escritura, en seco y con --aplicar)', () => {
    it('C1 no hay flujo vivo', () => {
      const r = correr([...RE(), ...APLICAR]);
      expect(r.codigo).toBe(2);
      expect(escrituras()).toEqual([]);
      expect(flujos()).toEqual([]);
    });

    it('C2 falta la credencial del timbre', () => niega(() => writeFileSync(join(dir, 'creds.json'), JSON.stringify(creds().filter((c) => !c.name.startsWith('Salida de persona (timbre')))), /credencial del timbre no existe/));
    it('C2 la credencial del timbre está repetida', () => niega(() => writeFileSync(join(dir, 'creds.json'), JSON.stringify([...creds(), { id: 'tdup', name: `Salida de persona (timbre ${ALIAS})`, type: 'httpHeaderAuth' }])), /estado ambiguo/));

    it('C3 el flujo vivo, leído por su id, no se llama exactamente así', () => niega(() => writeFileSync(join(dir, 'get-renombrado'), ''), /nombre no es exacto|no es «/));
    it('C3 el flujo vivo, leído por su id, trae otro id', () => niega(() => writeFileSync(join(dir, 'get-otro-id'), ''), /único con el nombre/));
    it('C3 hay dos flujos con el mismo nombre', () => niega(() => guardarFlujos([...flujos(), { ...flujos()[0], id: 'wdup' }]), /estado ambiguo/));

    it('C4 el flujo vivo no tiene nodo Timbre', () => niega(() => alterar((f) => { f.nodes = f.nodes.filter((n) => n.name !== 'Timbre'); }), /exactamente un nodo/));
    it('C4 el nodo Timbre no es de tipo webhook', () => niega(() => alterar((f) => { timbre(f).type = 'n8n-nodes-base.noOp'; }), /exactamente un nodo/));
    it('C4 hay dos nodos Timbre', () => niega(() => alterar((f) => { f.nodes.push({ ...timbre(f), parameters: { ...timbre(f).parameters, path: `${PATH}x` } }); }), /exactamente un nodo/));

    it('C5 el path no tiene forma de capacidad', () => niega(() => alterar((f) => { timbre(f).parameters.path = 'corto'; }), /forma de una capacidad/));
    it('C5 el path es un marcador sin reponer', () => niega(() => alterar((f) => { timbre(f).parameters.path = 'REEMPLAZAR_RUTA_TIMBRE'; }), /forma de una capacidad/));

    it('C6 el Timbre no exige headerAuth', () => niega(() => alterar((f) => { timbre(f).parameters.authentication = 'none'; }), /headerAuth/));

    it('C7 el Timbre lleva el id de otra credencial', () => niega(() => alterar((f) => { timbre(f).credentials = { httpHeaderAuth: { id: 'o1', name: `Salida de persona (timbre ${ALIAS})` } }; }), /exactamente la credencial del timbre/));
    it('C7 el Timbre lleva el nombre de otra credencial', () => niega(() => alterar((f) => { const c = timbre(f).credentials!.httpHeaderAuth; timbre(f).credentials = { httpHeaderAuth: { id: c.id, name: 'NovuChat ingesta (otro)' } }; }), /exactamente la credencial del timbre/));
    it('C7 el Timbre lleva una credencial de más', () => niega(() => alterar((f) => { timbre(f).credentials = { ...timbre(f).credentials, whatsAppApi: { id: 'g1', name: `WhatsApp ${ALIAS} (envío)` } }; }), /exactamente la credencial del timbre/));

    it('C8 el webhookId del Timbre no es el estable del alias', () => niega(() => alterar((f) => { timbre(f).webhookId = '00000000-0000-0000-0000-000000000000'; }), /webhookId/));

    it('C9 otro flujo usa la misma ruta del timbre', () => niega(() => guardarFlujos([...flujos(), otroFlujo([{ name: 'X', type: 'n8n-nodes-base.webhook', parameters: { path: PATH } }])]), /misma ruta/));
    it('C9 otro flujo cita la credencial del timbre', () => niega(() => {
      const c = creds().find((x) => x.name.startsWith('Salida de persona (timbre'))!;
      guardarFlujos([...flujos(), otroFlujo([{ name: 'X', type: 'n8n-nodes-base.httpRequest', parameters: {}, credentials: { httpHeaderAuth: { id: c.id, name: c.name } } }])]);
    }, /cita la credencial del timbre/));

    it('C13 sin flujo de alertas: no escribe', () => niega(() => writeFileSync(join(dir, 'sin-alerta'), ''), /Error de envío incierto/));
    it('C13 el flujo de alertas repetido: no escribe', () => niega(() => writeFileSync(join(dir, 'alerta-repetida'), ''), /flujos llamados/));

    it('C14 flujo activo con borrador distinto de la publicada: no escribe (falla cerrado)', () => niega(() => {
      alterar((f) => { f.active = true; f.activeVersionId = 'vieja'; });
    }, /sin publicar|difiere de la versi/));
    it('C14 flujo activo y n8n sin versionId/activeVersionId: no escribe (falla cerrado)', () => niega(() => {
      activoPublicado(); writeFileSync(join(dir, 'sin-versiones'), '');
    }, /no puedo saber qué versión corre/));
  });
});

describe('cargar-timbre-n8n.sh: --crear-rele-inerte (solo la credencial del relé de un cliente real)', () => {
  const REAL = 'cliente04';
  const NOMBRE = `Relé inerte (${REAL})`;
  const R = () => ['--alias', REAL, '--env', envFile, '--crear-rele-inerte'];
  const registroRuta = () => join(runtime, `novuchat-credenciales-creadas-${REAL}.json`);
  const propias = () => creds().filter((c) => c.name === NOMBRE);

  it('seco: dice que no existe, solo lee (GET) y sale 1', () => {
    const r = correr(R());
    expect(r.codigo).toBe(1);
    expect(r.salida).toContain(NOMBRE);
    expect(r.salida).toContain('no existe');
    expect(r.salida).toContain('(haría)');
    expect(escrituras()).toEqual([]);
    expect(propias()).toEqual([]);
    expect(existe(registroRuta())).toBe(false);
  });

  it('--aplicar crea UNA httpHeaderAuth con el valor inerte fijo, la anota como suya y relee; no toca las demás', () => {
    const antes = creds();
    const r = correr([...R(), ...APLICAR]);
    expect(r.codigo).toBe(0);
    expect(escrituras()).toEqual(['POST /credentials']);
    const nuevas = propias();
    expect(nuevas).toHaveLength(1);
    expect(nuevas[0]?.type).toBe('httpHeaderAuth');
    expect(nuevas[0]?._data).toEqual({ name: 'Authorization', value: 'Bearer INERTE-NO-ENVIAR' });
    for (const c of antes) expect(creds().find((x) => x.id === c.id)).toEqual(c);
    expect(creds()).toHaveLength(antes.length + 1);
    expect(modoDe(registroRuta())).toBe(0o600);
    expect(JSON.parse(leerTxt(registroRuta()))).toEqual({ alias: REAL, creadas: { releInerte: nuevas[0]?.id } });
    expect(r.salida).toContain('relectura');
  });

  it('no lee gcloud ni WA_TOKEN ni la entrega: de --env solo la dirección y la clave de n8n', () => {
    writeFileSync(envFile, `N8N_BASE_URL=${BASE}\nN8N_API_KEY=${API_KEY}\nWA_TOKEN="${WA_TOKEN}"\nWABA_ID=${WABA_ID}\n`, { mode: 0o600 });
    chmodSync(envFile, 0o600);
    const r = correr([...R(), ...APLICAR]);
    expect(r.codigo).toBe(0);
    expect(existe(join(dir, 'gcloud-llamadas'))).toBe(false);
    expect(JSON.stringify(creds())).not.toContain(WA_TOKEN);
    expect(existe(entregaRuta())).toBe(true);
  });

  it('es idempotente: con la credencial ya creada dice «nada que hacer», sale 0 y no escribe de nuevo', () => {
    expect(correr([...R(), ...APLICAR]).codigo).toBe(0);
    const una = propias()[0];
    const r = correr([...R(), ...APLICAR]);
    expect(r.codigo).toBe(0);
    expect(r.salida).toContain('nada que hacer');
    expect(escrituras()).toEqual(['POST /credentials']);
    expect(propias()).toEqual([una]);
    const s = correr(R());
    expect(s.codigo).toBe(0);
    expect(s.salida).toContain('la creó este script');
  });

  it('una credencial con ese nombre pero de otro tipo: aborta con 2 sin escribir (no se pisa)', () => {
    instancia([{ id: 'x1', name: NOMBRE, type: 'whatsAppApi' }]);
    for (const extra of [[], APLICAR]) {
      const r = correr([...R(), ...extra]);
      expect(r.codigo).toBe(2);
      expect(r.salida).toContain('OTRO tipo');
    }
    expect(escrituras()).toEqual([]);
  });

  it('duplicados con ese nombre: aborta con 2 sin escribir', () => {
    instancia([{ id: 'd1', name: NOMBRE, type: 'httpHeaderAuth' }, { id: 'd2', name: NOMBRE, type: 'httpHeaderAuth' }]);
    const r = correr([...R(), ...APLICAR]);
    expect(r.codigo).toBe(2);
    expect(escrituras()).toEqual([]);
  });

  it('un alias de ensayo se niega (ahí --crear-credenciales ya crea la suya): 2 y ni una llamada', () => {
    for (const a of ['demoA', 'demoB']) {
      const r = correr(['--alias', a, '--env', envFile, '--crear-rele-inerte']);
      expect(r.codigo).toBe(2);
      expect(r.salida).toContain('de ensayo');
    }
    expect(llamadas()).toEqual([]);
  });

  it.each([
    ['con --cred-rele', ['--cred-ingesta', 'a', '--cred-envio', 'b', '--cred-rele', 'c']],
    ['con --rele-inerte --canal-graph', ['--rele-inerte', '--canal-graph']],
    ['con --tabla-demo-a', ['--tabla-demo-a']],
    ['con otro modo (--activar)', ['--activar']],
    ['con --crear-credenciales', ['--crear-credenciales']],
  ])('no se combina %s: 2 y ni una llamada', (_t, extra) => {
    const r = correr([...R(), ...extra]);
    expect(r.codigo).toBe(2);
    expect(llamadas()).toEqual([]);
  });

  it('un alias con nombre de otro sistema (lista negra) se niega: 2 y ni una llamada', () => {
    for (const a of ['receptor1', 'otpX']) {
      const r = correr(['--alias', a, '--env', envFile, '--crear-rele-inerte']);
      expect(r.codigo).toBe(2);
      expect(llamadas()).toEqual([]);
    }
  });

  it('si el POST falla (500): sale 3, no crea nada y no deja registro', () => {
    writeFileSync(join(dir, 'falla-post-credencial'), '');
    const r = correr([...R(), ...APLICAR]);
    expect(r.codigo).toBe(3);
    expect(propias()).toEqual([]);
    expect(existe(registroRuta())).toBe(false);
  });

  it('una credencial con ese nombre que no creó el script: el seco no escribe y lo dice', () => {
    instancia([{ id: 'x9', name: NOMBRE, type: 'httpHeaderAuth' }]);
    const r = correr(R());
    expect(r.codigo).toBe(0);
    expect(r.salida).toContain('no consta que la creara este script');
    expect(escrituras()).toEqual([]);
  });

  it('--aplicar sin --confirmo produccion se niega sin llamar a n8n', () => {
    const r = correr([...R(), '--aplicar']);
    expect(r.codigo).toBe(2);
    expect(llamadas()).toEqual([]);
  });

  it('un --env con permisos de más se niega con --aplicar', () => {
    chmodSync(envFile, 0o644);
    const r = correr([...R(), ...APLICAR]);
    expect(r.codigo).toBe(2);
    expect(llamadas()).toEqual([]);
  });
});

describe('cargar-timbre-n8n.sh: --solo-rele (línea que solo envía por el relé)', { timeout: 120_000 }, () => {
  const REAL = 'cliente04';
  const NOM = { ingesta: 'NovuChat ingesta Comercio X', rele: 'Relé Comercio X (envío)', envio: 'WhatsApp Comercio X', inerte: 'Relé inerte Comercio X' };
  const PAR = ['--cred-ingesta', NOM.ingesta, '--cred-rele', NOM.rele];
  const SOLO = [...PAR, '--solo-rele'];
  const COMPLETO = ['--cred-ingesta', NOM.ingesta, '--cred-envio', NOM.envio, '--cred-rele', NOM.inerte, '--rele-inerte', '--canal-graph'];
  const AR = () => ['--alias', REAL, '--env', envFile];
  const QUITADOS = ['Enviar por Graph', 'Subir a Meta', 'Enviar adjunto por Graph'];
  const NODOS_DEL_RELE = ['Enviar por el relé', 'Subir al relé', 'Enviar adjunto por el relé'];
  type Vivo = { id: string; name: string; active: boolean; nodes: Nodo[]; connections: Record<string, unknown>; settings: unknown };

  const setNumero = (phone: string): Nodo => ({
    name: 'Config base', type: 'n8n-nodes-base.set',
    parameters: { assignments: { assignments: [{ id: 'a1', name: 'phoneNumberIdEsperado', value: phone, type: 'string' }] } },
  });
  const cita = (nombre: string, id: string, nom: string, tipo = 'httpHeaderAuth', url?: string): Nodo => ({
    name: nombre, type: 'n8n-nodes-base.httpRequest', parameters: url === undefined ? {} : { url }, credentials: { [tipo]: { id, name: nom } },
  });
  const AL_RELE = `=${RELE}/v1/envio/mensajes/{{ $('Config base').first().json.phoneNumberIdEsperado }}`;
  /** Un nodo del asistente que ENVÍA por el relé con esa credencial: el único que la ata. */
  const envia = (url = AL_RELE, nombre = 'Enviar') => cita(nombre, 'qr', NOM.rele, 'httpHeaderAuth', url);
  /** El flujo ACTIVO del asistente del número: es el que ata las credenciales. */
  const asistente = (nodos: Nodo[], phone = PHONE, active = true, id = 'wv'): Vivo => ({
    id, name: `Asistente ${id}`, active, nodes: [setNumero(phone), ...nodos], connections: {}, settings: {},
  });
  const DE_SIEMPRE = () => [cita('Ingesta', 'qi', NOM.ingesta), envia()];
  const vivos = (f: unknown[]) => writeFileSync(join(dir, 'wfs.json'), JSON.stringify(f));
  const propio = () => flujos().find((f) => f.name === `NovuChat — Salida de persona (${REAL})`)!;
  const nodo = (n: string) => propio().nodes.find((x) => x.name === n)!;
  const filas = (rele: string) => tabla({
    [`REEMPLAZAR_PHONE_NUMBER_ID_${REAL.toUpperCase()}`]: PHONE, [`REEMPLAZAR_URL_INTERNA_DEL_RELE_${REAL.toUpperCase()}`]: rele,
  });
  const entregaReal = () => {
    const ruta = join(runtime, `novuchat-salida-persona-${REAL}.json`);
    writeFileSync(ruta, JSON.stringify({ alias: REAL, ruta: `${BASE}/webhook/${PATH}`, path: PATH, clave: CLAVE }), { mode: 0o600 });
    chmodSync(ruta, 0o600);
  };
  const cargar = () => { expect(correr([...AR(), ...SOLO, ...APLICAR]).codigo).toBe(0); rmSync(join(dir, 'llamadas'), { force: true }); };
  const envejecer = () => {
    const f = flujos(); f.find((x) => x.name === propio().name)!.nodes.find((n) => n.name === 'Reclamar')!.parameters.zzViejo = 1;
    writeFileSync(join(dir, 'wfs.json'), JSON.stringify(f));
  };
  const niegaSinEscribir = (args: string[]) => {
    const antes = leerTxt(join(dir, 'wfs.json')), credsAntes = JSON.stringify(creds());
    const salidas: string[] = [];
    for (const extra of [[], APLICAR]) {
      const r = correr([...args, ...extra]);
      expect(r.codigo, r.salida.slice(-600)).toBe(2);
      salidas.push(r.salida);
    }
    expect(escrituras()).toEqual([]);
    expect(leerTxt(join(dir, 'wfs.json'))).toBe(antes);
    expect(JSON.stringify(creds())).toBe(credsAntes);
    return salidas.join('\n');
  };

  beforeEach(() => {
    writeFileSync(join(dir, 'creds.json'), JSON.stringify([
      { id: 'qi', name: NOM.ingesta, type: 'httpHeaderAuth' },
      { id: 'qr', name: NOM.rele, type: 'httpHeaderAuth' },
      { id: 'qg', name: NOM.envio, type: 'whatsAppApi' },
      { id: 'qn', name: NOM.inerte, type: 'httpHeaderAuth' },
    ]));
    vivos([asistente(DE_SIEMPRE())]);
    entregaReal();
    filas(RELE);
  });

  it('carga la variante: sin los 3 nodos de Graph ni whatsAppApi, con la cadena del adjunto por el relé y las tres cabeceras', () => {
    const r = correr([...AR(), ...SOLO, ...APLICAR]);
    expect(r.codigo, r.salida.slice(-800)).toBe(0);
    expect(r.salida).toContain('credencial de relé vinculada al alias: sí');
    expect(r.salida).not.toContain('credencial de envío');
    const f = propio() as unknown as Vivo;
    expect(f.active).toBe(false);
    const json = JSON.parse(leerTxt(FLUJO_REAL)) as { nodes: Nodo[] };
    expect(f.nodes.map((n) => n.name)).toEqual([...json.nodes.map((n) => n.name).filter((n) => !QUITADOS.includes(n)), 'Canal no disponible', 'Subida no disponible']);
    const texto = JSON.stringify(f);
    expect(texto).not.toContain('graph.facebook.com');
    expect(texto).not.toContain('whatsAppApi');
    expect(texto).not.toContain('REEMPLAZAR_');
    const cab = (nodo('Reclamar').parameters.headerParameters as { parameters: { name: string }[] }).parameters.map((c) => c.name);
    expect(cab).toEqual(['X-NovuChat-Numero', 'X-NovuChat-Adjuntos', 'X-NovuChat-Adjuntos-Rele', 'x-novuchat-plantillas']);
    expect(nodo('Juntar salidas').parameters).toEqual({ numberInputs: 7 });
    for (const [set, posicion] of [['Canal no disponible', [1140, 400]], ['Subida no disponible', [1800, 640]]] as [string, number[]][]) {
      expect(nodo(set) as unknown as Record<string, unknown>).toMatchObject({ type: 'n8n-nodes-base.set', typeVersion: 3.4, position: posicion });
      expect((nodo(set).parameters.assignments as { assignments: unknown[] }).assignments).toEqual([
        expect.objectContaining({ name: 'adjuntoSinEnvio', type: 'string', value: 'NV-CANAL' }),
      ]);
    }
    const a = (node: string, index = 0) => ({ node, type: 'main', index });
    const c = f.connections as Record<string, { main: unknown[][] }>;
    expect(c['Por canal']!.main).toEqual([[a('Enviar por el relé')], [a('Canal no disponible')], [a('Leer adjunto')], [a('Juntar salidas', 2)]]);
    expect(c['¿Se sube?']!.main).toEqual([[a('Subida no disponible')], [a('Subir al relé')], [a('Juntar salidas', 4)]]);
    expect(c['¿Se envía el adjunto?']!.main).toEqual([[], [a('Enviar adjunto por el relé')], [a('Juntar salidas', 5)]]);
    expect(c['Enviar por el relé']!.main).toEqual([[a('Juntar salidas', 0)]]);
    expect(c['Canal no disponible']!.main).toEqual([[a('Juntar salidas', 1)]]);
    expect(c['Subida no disponible']!.main).toEqual([[a('Juntar salidas', 3)]]);
    expect(c['Enviar adjunto por el relé']!.main).toEqual([[a('Juntar salidas', 6)]]);
    for (const q of QUITADOS) expect(texto).not.toContain(`"${q}"`);
    // Una entrada de «Juntar salidas» por fuente, y la nota de «Reclamar» promete lo que se envía.
    const entradas = Object.values(c).flatMap((x) => x.main.flat() as { node: string; index: number }[]).filter((x) => x.node === 'Juntar salidas');
    expect(entradas.map((x) => x.index).sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(texto).toContain('X-NovuChat-Adjuntos-Rele: 1');
    expect(texto).toContain('x-novuchat-plantillas: 1');
    for (const n of NODOS_DEL_RELE) expect(nodo(n).credentials?.httpHeaderAuth, n).toEqual({ id: 'qr', name: NOM.rele });
    expect(nodo('Leer adjunto').credentials?.httpHeaderAuth).toEqual({ id: 'qi', name: NOM.ingesta });
    expect(texto).toContain(RELE);
  });

  it('la única credencial nueva es la del timbre y no se escribe sobre las existentes', () => {
    expect(correr([...AR(), ...SOLO, ...APLICAR]).codigo).toBe(0);
    expect(creds().filter((c) => !['qi', 'qr', 'qg', 'qn'].includes(c.id)).map((c) => c.name)).toEqual([`Salida de persona (timbre ${REAL})`]);
    for (const l of escrituras()) expect(l).not.toMatch(/credentials\/(qi|qr|qg|qn)/);
  });

  it.each([
    ['con --rele-inerte --canal-graph', [...SOLO, '--rele-inerte', '--canal-graph']],
    ['con --rele-inerte', [...SOLO, '--rele-inerte']],
    ['con --canal-graph', [...SOLO, '--canal-graph']],
    ['con --cred-envio', [...SOLO, '--cred-envio', NOM.envio]],
    ['con --cred-envio vacío', [...SOLO, '--cred-envio', '']],
    ['con --tabla-demo-a', [...SOLO, '--tabla-demo-a']],
    ['sin ninguna credencial', ['--solo-rele']],
    ['sin --cred-rele', ['--solo-rele', '--cred-ingesta', NOM.ingesta]],
    ['con la ingesta dos veces', ['--solo-rele', '--cred-ingesta', NOM.ingesta, '--cred-ingesta', NOM.ingesta]],
    ['ingesta igual a relé', ['--solo-rele', '--cred-ingesta', NOM.ingesta, '--cred-rele', NOM.ingesta]],
    ['relé «Relé inerte…»', ['--solo-rele', '--cred-ingesta', NOM.ingesta, '--cred-rele', NOM.inerte]],
    ['relé = timbre', ['--solo-rele', '--cred-ingesta', NOM.ingesta, '--cred-rele', `Salida de persona (timbre ${REAL})`]],
    ['relé de otro sistema', ['--solo-rele', '--cred-ingesta', NOM.ingesta, '--cred-rele', 'Receptor clientes']],
    ['con --quitar', [...SOLO, '--quitar']],
    ['con --crear-rele-inerte', ['--solo-rele', '--crear-rele-inerte']],
    ['con --crear-credenciales', ['--solo-rele', '--crear-credenciales']],
  ])('se niega (2) sin tocar n8n: %s', (_n, args) => {
    for (const extra of [[], APLICAR]) expect(correr([...AR(), ...args, ...extra]).codigo).toBe(2);
    expect(llamadas()).toEqual([]);
  });

  it.each(['demoA', 'demoB'])('se niega (2) con el alias de ensayo %s', (alias) => {
    const r = correr(['--alias', alias, '--env', envFile, ...SOLO]);
    expect(r.codigo).toBe(2);
    expect(r.salida).toContain('de ensayo');
    expect(llamadas()).toEqual([]);
  });

  it('sin la fila del relé en la tabla: 2 sin escribir', () => {
    tabla({ [`REEMPLAZAR_PHONE_NUMBER_ID_${REAL.toUpperCase()}`]: PHONE });
    expect(niegaSinEscribir([...AR(), ...SOLO])).toContain('REEMPLAZAR_URL_INTERNA_DEL_RELE_CLIENTE04');
  });

  it.each([
    ['con ruta', 'http://rele-interno.ejemplo.test:8080/v1', /sin ruta/],
    ['con https', 'https://rele-interno.ejemplo.test', /sin ruta/],
    ['inerte', 'http://relay-inerte.invalid', /inerte/],
  ])('relé de la tabla %s: 2 sin escribir', (_n, url, texto) => {
    filas(url);
    expect(niegaSinEscribir([...AR(), ...SOLO])).toMatch(texto);
  });

  it.each([
    ['nadie la cita', () => [asistente([cita('Ingesta', 'qi', NOM.ingesta)])]],
    ['la cita un flujo de otro número', () => [asistente([cita('Ingesta', 'qi', NOM.ingesta)]), asistente([envia()], '555000111', true, 'wa')]],
    ['además la cita un flujo de otro número', () => [asistente(DE_SIEMPRE()), asistente([envia()], '555000111', false, 'wa')]],
    ['solo la cita un flujo inactivo', () => [asistente([cita('Ingesta', 'qi', NOM.ingesta)]), asistente([envia()], PHONE, false, 'wi')]],
  ])('relé no atado (%s): 2 sin escribir', (_n, flujosVivos) => {
    vivos(flujosVivos());
    expect(niegaSinEscribir([...AR(), ...SOLO])).toContain('credencial de relé vinculada al alias: no');
  });

  it('el flujo propio NUNCA ata el relé, ni al recargar (la ingesta sí)', () => {
    cargar(); envejecer();
    const f = flujos().find((x) => x.name === propio().name)!;
    f.active = true; f.activeVersionId = f.versionId;
    vivos([f]);
    const salida = niegaSinEscribir([...AR(), '--recargar', ...SOLO]);
    expect(salida).toContain('credencial de ingesta vinculada al alias: sí');
    expect(salida).toContain('credencial de relé vinculada al alias: no');
  });

  it.each([
    ['un nodo sin URL del relé', () => cita('Enviar', 'qr', NOM.rele)],
    ['un nodo a otra ruta', () => envia(`=${RELE}/otra/cosa`)],
    ['un nodo del relé deshabilitado', () => ({ ...envia(), disabled: true }) as Nodo],
    ['un nodo que no es HTTP', () => ({ ...envia(), type: 'n8n-nodes-base.code' })],
  ])('NIEGA: la credencial del relé citada solo por %s no ata', (_n, n) => {
    vivos([asistente([cita('Ingesta', 'qi', NOM.ingesta), n()])]);
    expect(niegaSinEscribir([...AR(), ...SOLO])).toContain('credencial de relé vinculada al alias: no');
  });

  it.each([
    ['en el asistente', () => [asistente([...DE_SIEMPRE(), cita('Cualquiera', 'qr', NOM.rele, 'httpHeaderAuth', 'https://graph.facebook.com/v26.0/me')])]],
    ['en un flujo inactivo, por nombre', () => [asistente(DE_SIEMPRE()), asistente([cita('Otro', '', NOM.rele, 'httpHeaderAuth', '=https://graph.facebook.com/v26.0/{{ 1 }}/messages')], PHONE, false, 'wg')]],
  ])('NIEGA: la credencial del relé citada por un nodo que va a Graph (%s)', (_n, flujosVivos) => {
    vivos(flujosVivos());
    expect(niegaSinEscribir([...AR(), ...SOLO])).toContain('la cita un nodo que va a graph.facebook.com');
  });

  it.each([
    ['otro host', 'http://otro-rele.ejemplo.test:8080', /NO es la misma base/],
    ['otro puerto', 'http://rele-interno.ejemplo.test:8081', /NO es la misma base/],
    ['otro esquema', 'https://rele-interno.ejemplo.test:8080', /NO es la misma base/],
    ['una expresión sin base literal', "{{ $('Config base').first().json.releBaseUrl }}", /no se puede determinar/],
    ['un prefijo de ruta antes de /v1/envio/', `${RELE}/prefijo`, /no se puede determinar/],
  ])('NIEGA: el asistente envía a %s', (_n, otra, texto) => {
    vivos([asistente([cita('Ingesta', 'qi', NOM.ingesta), envia(`=${otra}/v1/envio/mensajes/x`)])]);
    const salida = niegaSinEscribir([...AR(), ...SOLO]);
    expect(salida).toMatch(texto);
    expect(salida).not.toContain('ejemplo.test:808');
  });

  it('NIEGA: el asistente usa dos bases distintas', () => {
    vivos([asistente([...DE_SIEMPRE(), envia('=http://otro-rele.ejemplo.test:8080/v1/envio/medios/x', 'Subir')])]);
    expect(niegaSinEscribir([...AR(), ...SOLO])).toMatch(/NO es la misma base/);
  });

  it('la base escrita dentro de una expresión (como la arma el asistente) se lee y coincide', () => {
    vivos([asistente([cita('Ingesta', 'qi', NOM.ingesta), envia(`={{ $json.medio ? '${RELE}/v1/envio/medios/x' : '${RELE}/v1/envio/mensajes/y' }}`)])]);
    expect(correr([...AR(), ...SOLO]).codigo).toBe(1);
  });

  describe('--recargar sobre el flujo propio completo cuyos nodos de Graph citan la credencial del relé', () => {
    const A_GRAPH = () => cita('Consulta', 'qr', NOM.rele, 'httpHeaderAuth', 'https://graph.facebook.com/v26.0/me');
    /** El caso de origen: cargado completo (canal graph, relé inerte) con la credencial del relé como envío. */
    const propioConGraph = () => {
      const r = correr([...AR(), '--cred-ingesta', NOM.ingesta, '--cred-envio', NOM.rele, '--cred-rele', NOM.inerte, '--rele-inerte', '--canal-graph', ...APLICAR]);
      expect(r.codigo, r.salida.slice(-600)).toBe(0);
      expect(nodo('Enviar por Graph').credentials?.httpHeaderAuth?.id).toBe('qr');
      rmSync(join(dir, 'llamadas'), { force: true });
    };

    it('AFIRMADA: el seco pasa el plan y con --aplicar deja la variante sin nodos de Graph', () => {
      propioConGraph();
      const seco = correr([...AR(), '--recargar', ...SOLO]);
      expect(seco.codigo, seco.salida.slice(-600)).toBe(1);
      expect(escrituras()).toEqual([]);
      const r = correr([...AR(), '--recargar', ...SOLO, ...APLICAR]);
      expect(r.codigo, r.salida.slice(-600)).toBe(0);
      expect(escrituras()).toEqual([`PUT /workflows/${propio().id}`]);
      for (const q of QUITADOS) expect(propio().nodes.map((n) => n.name)).not.toContain(q);
      expect(JSON.stringify(propio())).not.toContain('graph.facebook.com');
      expect(nodo('Enviar por el relé').credentials?.httpHeaderAuth?.id).toBe('qr');
    });

    it.each([
      ['el asistente', () => [asistente([...DE_SIEMPRE(), A_GRAPH()])]],
      ['otro flujo inactivo del mismo número', () => [asistente(DE_SIEMPRE()), asistente([A_GRAPH()], PHONE, false, 'wg')]],
      ['un flujo de salida de OTRO alias', () => [asistente(DE_SIEMPRE()), { ...asistente([A_GRAPH()], PHONE, false, 'ws'), name: 'NovuChat — Salida de persona (cliente05)' }]],
    ])('NEGADA: la cita de Graph está además en %s', (_n, otros) => {
      propioConGraph();
      vivos([...flujos().filter((f) => f.name === propio().name), ...otros()]);
      expect(niegaSinEscribir([...AR(), '--recargar', ...SOLO])).toContain('la cita un nodo que va a graph.facebook.com');
    });

    it('NEGADA: al cargar (sin --recargar) no hay excepción para el flujo propio', () => {
      propioConGraph();
      entregaReal();
      expect(niegaSinEscribir([...AR(), ...SOLO])).toContain('la cita un nodo que va a graph.facebook.com');
    });
  });

  describe('--recargar', () => {
    /** Flujo completo con el relé inerte, y el asistente ya cita el relé real. */
    const completoInerte = () => {
      const todos = () => [cita('Ingesta', 'qi', NOM.ingesta), cita('Enviar', 'qg', NOM.envio, 'whatsAppApi')];
      vivos([asistente(todos())]);
      expect(correr([...AR(), ...COMPLETO, ...APLICAR]).codigo).toBe(0);
      vivos([...flujos().filter((f) => f.id !== 'wv'), asistente([...todos(), envia(AL_RELE, 'Enviar texto')])]);
      rmSync(join(dir, 'llamadas'), { force: true });
    };

    it('el relé pasa de inerte a real con un solo PUT; la segunda corrida dice «nada que hacer»', () => {
      completoInerte();
      const seco = correr([...AR(), '--recargar', ...SOLO]);
      expect(seco.codigo, seco.salida.slice(-600)).toBe(1);
      expect(escrituras()).toEqual([]);
      const r = correr([...AR(), '--recargar', ...SOLO, ...APLICAR]);
      expect(r.codigo, r.salida.slice(-600)).toBe(0);
      expect(r.salida).toContain('el relé pasa de inerte a real');
      expect(escrituras()).toEqual([`PUT /workflows/${propio().id}`]);
      expect(JSON.stringify(propio())).toContain(RELE);
      expect(JSON.stringify(propio())).not.toContain('relay-inerte.invalid');
      expect(propio().nodes.some((n) => n.name === 'Enviar por Graph')).toBe(false);
      rmSync(join(dir, 'llamadas'), { force: true });
      for (const extra of [[], APLICAR]) {
        const s = correr([...AR(), '--recargar', ...SOLO, ...extra]);
        expect(s.codigo).toBe(0);
        expect(s.salida).toContain('nada que hacer');
      }
      expect(escrituras()).toEqual([]);
    });

    it('NIEGA: de inerte a un real que NO es la base del asistente: 2 sin escribir', () => {
      completoInerte();
      filas('http://otro-rele.ejemplo.test:8080');
      expect(niegaSinEscribir([...AR(), '--recargar', ...SOLO])).toMatch(/NO es la misma base/);
    });

    it('--credenciales-del-vivo con el relé inerte: 2 y pide --cred-ingesta y --cred-rele', () => {
      completoInerte();
      const salida = niegaSinEscribir([...AR(), '--recargar', '--credenciales-del-vivo', '--solo-rele']);
      expect(salida).toContain('--cred-ingesta y --cred-rele');
    });

    it('--credenciales-del-vivo sobre un flujo solo relé: toma dos nombres y recarga', () => {
      cargar(); envejecer();
      const r = correr([...AR(), '--recargar', '--credenciales-del-vivo', '--solo-rele', ...APLICAR]);
      expect(r.codigo, r.salida.slice(-600)).toBe(0);
      expect(r.salida).toContain(NOM.ingesta);
      expect(r.salida).toContain(NOM.rele);
      expect(r.salida).not.toContain('envío:');
      expect(escrituras()).toEqual([`PUT /workflows/${propio().id}`]);
    });

    it('de un relé real a OTRO real: 2 sin escribir', () => {
      cargar(); envejecer();
      filas('http://otro-rele.ejemplo.test:8080');
      // El asistente ya usa la base nueva: lo que niega es el cambio de relé de pasada.
      vivos([...flujos().filter((f) => f.id !== 'wv'), asistente([cita('Ingesta', 'qi', NOM.ingesta), envia('=http://otro-rele.ejemplo.test:8080/v1/envio/mensajes/x')])]);
      expect(niegaSinEscribir([...AR(), '--recargar', ...SOLO])).toContain('NO es la del flujo vivo');
    });

    it.each([
      ['con las tres credenciales', ['--cred-ingesta', NOM.ingesta, '--cred-envio', NOM.envio, '--cred-rele', NOM.rele]],
      ['con --credenciales-del-vivo', ['--credenciales-del-vivo']],
    ])('sin --solo-rele sobre un flujo solo relé (%s): 2 y dice que se repita con la opción', (_n, args) => {
      cargar(); envejecer();
      expect(niegaSinEscribir([...AR(), '--recargar', ...args])).toContain('repita con --solo-rele');
    });
  });

  it('cargar con entrega nueva SIN --solo-rele sobre un flujo solo relé: 2, sin escribir y la entrega se conserva', () => {
    cargar();
    entregaReal();
    const salida = niegaSinEscribir([...AR(), '--cred-ingesta', NOM.ingesta, '--cred-envio', NOM.envio, '--cred-rele', NOM.inerte, '--rele-inerte', '--canal-graph']);
    expect(salida).toContain('repita con --solo-rele');
    expect(existe(join(runtime, `novuchat-salida-persona-${REAL}.json`))).toBe(true);
    expect(correr([...AR(), ...SOLO, ...APLICAR]).codigo).toBe(0);
  });

  describe('--activar', () => {
    it('--activar --solo-rele activa; sin la opción se niega', () => {
      cargar();
      const sin = correr([...AR(), '--activar', '--cred-ingesta', NOM.ingesta, '--cred-envio', NOM.envio, '--cred-rele', NOM.rele, ...APLICAR]);
      expect(sin.codigo).toBe(2);
      expect(propio().active).toBe(false);
      const r = correr([...AR(), '--activar', ...SOLO, ...APLICAR]);
      expect(r.codigo, r.salida.slice(-600)).toBe(0);
      expect(propio().active).toBe(true);
    });

    it.each([
      ['un nodo de Graph de vuelta', (f: Vivo) => { f.nodes.push(cita('Enviar por Graph', 'qg', NOM.envio, 'whatsAppApi')); }],
      ['el relé inerte', (f: Vivo) => {
        const a = (f.nodes.find((n) => n.name === 'Config base')!.parameters.assignments as { assignments: { name: string; value: unknown }[] }).assignments;
        a.find((x) => x.name === 'releBaseUrl')!.value = 'http://relay-inerte.invalid';
      }],
    ])('--activar --solo-rele sobre un flujo vivo con %s: 2, no activa', (_n, cambio) => {
      cargar();
      const f = flujos(); cambio(f.find((x) => x.name === propio().name) as unknown as Vivo);
      writeFileSync(join(dir, 'wfs.json'), JSON.stringify(f));
      expect(correr([...AR(), '--activar', ...SOLO, ...APLICAR]).codigo).toBe(2);
      expect(propio().active).toBe(false);
    });
  });

  it('TIMBRE_SOLO_RELE heredada del entorno no hace nada: la carga sigue siendo la completa', () => {
    instancia(); entrega(); tabla();
    const r = correr([...A(), ...APLICAR], { TIMBRE_SOLO_RELE: '1' });
    expect(r.codigo).toBe(0);
    const nombres = flujos()[0].nodes.map((n) => n.name);
    for (const q of QUITADOS) expect(nombres).toContain(q);
    expect(nombres).not.toContain('Canal no disponible');
    expect(nombres).not.toContain('Subida no disponible');
  });

  it('sin regresión: sin --solo-rele el cuerpo conserva todos los nodos, parámetros y conexiones del JSON', () => {
    instancia(); entrega(); tabla();
    expect(correr([...A(), ...APLICAR]).codigo).toBe(0);
    const json = JSON.parse(leerTxt(FLUJO_REAL)) as { nodes: Nodo[]; connections: unknown };
    const f = flujos()[0];
    expect(f.nodes.map((n) => n.name)).toEqual(json.nodes.map((n) => n.name));
    expect(f.connections).toEqual(json.connections);
    for (const n of ['Reclamar', 'Por canal', 'Juntar salidas', '¿Se sube?', '¿Se envía el adjunto?', 'Enviar por Graph', ...NODOS_DEL_RELE]) {
      expect(f.nodes.find((x) => x.name === n)!.parameters, n).toEqual(json.nodes.find((x) => x.name === n)!.parameters);
    }
  });

  type Plantilla = { nodes: Nodo[]; connections: Record<string, { main: { node: string; type: string; index: number }[][] }> };
  it.each([
    ['falta un nodo a quitar', (f: Plantilla) => { f.nodes = f.nodes.filter((n) => n.name !== 'Preparar subida'); }],
    ['las salidas de «Por canal» cambiadas', (f: Plantilla) => { const m = f.connections['Por canal']!.main; m.reverse(); }],
    ['una quinta salida en «Por canal»', (f: Plantilla) => { f.connections['Por canal']!.main.push([{ node: 'Confirmar', type: 'main', index: 0 }]); }],
    ['las reglas del Switch cambiadas', (f: Plantilla) => { (f.nodes.find((n) => n.name === 'Por canal')!.parameters.rules as { values: unknown[] }).values.reverse(); }],
    ['una conexión de más a un nodo quitado', (f: Plantilla) => { f.connections['Planificar lote']!.main[0]!.push({ node: 'Subir a Meta', type: 'main', index: 0 }); }],
    ['ya trae «Canal no disponible»', (f: Plantilla) => { f.nodes.push({ name: 'Canal no disponible', type: 'n8n-nodes-base.set', parameters: {} }); }],
    ['«Reclamar» sin la cabecera de adjuntos', (f: Plantilla) => { (f.nodes.find((n) => n.name === 'Reclamar')!.parameters.headerParameters as { parameters: unknown[] }).parameters.splice(1, 1); }],
    ['el relé con otra ruta', (f: Plantilla) => { const p = f.nodes.find((n) => n.name === 'Enviar por el relé')!.parameters; p.url = `${String(p.url)}/otra`; }],
    ['otro nodo que va a Graph', (f: Plantilla) => { f.nodes.find((n) => n.name === 'Confirmar')!.parameters.url = 'https://graph.facebook.com/v26.0/1/messages'; }],
    ['falta «Subir al relé»', (f: Plantilla) => { f.nodes = f.nodes.filter((n) => n.name !== 'Subir al relé'); }],
    ['falta «Enviar adjunto por el relé»', (f: Plantilla) => { f.nodes = f.nodes.filter((n) => n.name !== 'Enviar adjunto por el relé'); }],
    ['«Subir al relé» con otra ruta', (f: Plantilla) => { const p = f.nodes.find((n) => n.name === 'Subir al relé')!.parameters; p.url = `${String(p.url)}/otra`; }],
    ['«Subir al relé» a la ruta de mensajes', (f: Plantilla) => { const p = f.nodes.find((n) => n.name === 'Subir al relé')!.parameters; p.url = String(p.url).replace('/medios/', '/mensajes/'); }],
    ['«Enviar adjunto por el relé» a otro host', (f: Plantilla) => { f.nodes.find((n) => n.name === 'Enviar adjunto por el relé')!.parameters.url = 'https://otro.ejemplo.test/v1/envio/mensajes/1'; }],
    ['las reglas de «¿Se sube?» invertidas', (f: Plantilla) => { (f.nodes.find((n) => n.name === '¿Se sube?')!.parameters.rules as { values: unknown[] }).values.reverse(); }],
    ['las salidas de «¿Se envía el adjunto?» cambiadas', (f: Plantilla) => { f.connections['¿Se envía el adjunto?']!.main.reverse(); }],
    ['«Reclamar» sin la cabecera nueva', (f: Plantilla) => { const h = f.nodes.find((n) => n.name === 'Reclamar')!.parameters.headerParameters as { parameters: { name: string }[] }; h.parameters = h.parameters.filter((c) => c.name !== 'X-NovuChat-Adjuntos-Rele'); }],
    ['«Juntar salidas» con 6 entradas', (f: Plantilla) => { f.nodes.find((n) => n.name === 'Juntar salidas')!.parameters.numberInputs = 6; }],
    ['ya trae «Subida no disponible»', (f: Plantilla) => { f.nodes.push({ name: 'Subida no disponible', type: 'n8n-nodes-base.set', parameters: {} }); }],
    ['«Subir al relé» con la credencial de ingesta', (f: Plantilla) => { f.nodes.find((n) => n.name === 'Subir al relé')!.credentials = { httpHeaderAuth: { id: '', name: 'NovuChat ingesta (REEMPLAZAR_ALIAS)' } }; }],
    ['«Enviar adjunto por el relé» con la credencial de Graph', (f: Plantilla) => { f.nodes.find((n) => n.name === 'Enviar adjunto por el relé')!.credentials = { whatsAppApi: { id: '', name: 'WhatsApp REEMPLAZAR_ALIAS (envío)' } }; }],
  ])('plantilla alterada (%s): aborta con 2 sin escribir', (_n, cambio) => {
    const f = JSON.parse(leerTxt(FLUJO_REAL)) as Plantilla;
    cambio(f);
    const ruta = join(dir, 'alterada.json');
    writeFileSync(ruta, JSON.stringify(f));
    const r = correr([...AR(), ...SOLO, '--flujo', ruta]);
    expect(r.codigo, r.salida.slice(-600)).toBe(2);
    expect(r.salida).toContain('el plan se aborta');
    expect(escrituras()).toEqual([]);
  });

  describe('adjuntos por el relé: recarga, activación y credenciales del vivo', () => {
    /** El flujo vivo como lo dejaba la variante ANTERIOR (13 nodos, sin adjuntos), a partir del recién cargado. */
    const comoVarianteAnterior = () => {
      const lista = flujos() as unknown as Vivo[];
      const f = lista.find((x) => x.name === propio().name)!;
      const fuera = ['Leer adjunto', 'Preparar subida', '¿Se sube?', 'Preparar envío del adjunto', '¿Se envía el adjunto?', 'Subir al relé', 'Enviar adjunto por el relé', 'Subida no disponible'];
      f.nodes = f.nodes.filter((n) => !fuera.includes(n.name));
      for (const n of fuera) delete f.connections[n];
      const a = (node: string, index = 0) => ({ node, type: 'main', index });
      f.connections['Por canal'] = { main: [[a('Enviar por el relé')], [a('Canal no disponible')], [a('Canal no disponible')], [a('Juntar salidas', 2)]] };
      f.nodes.find((n) => n.name === 'Juntar salidas')!.parameters.numberInputs = 3;
      const h = f.nodes.find((n) => n.name === 'Reclamar')!.parameters.headerParameters as { parameters: { name: string }[] };
      h.parameters = h.parameters.filter((c) => !c.name.startsWith('X-NovuChat-Adjuntos'));
      writeFileSync(join(dir, 'wfs.json'), JSON.stringify(lista));
    };

    it('recarga desde un vivo de la variante anterior (13 nodos) con --credenciales-del-vivo', () => {
      cargar(); comoVarianteAnterior();
      expect(propio().nodes).toHaveLength(13);
      const r = correr([...AR(), '--recargar', '--credenciales-del-vivo', '--solo-rele', ...APLICAR]);
      expect(r.codigo, r.salida.slice(-600)).toBe(0);
      expect(escrituras()).toEqual([`PUT /workflows/${propio().id}`]);
      for (const n of NODOS_DEL_RELE) expect(nodo(n).credentials?.httpHeaderAuth, n).toEqual({ id: 'qr', name: NOM.rele });
      expect(nodo('Leer adjunto').credentials?.httpHeaderAuth).toEqual({ id: 'qi', name: NOM.ingesta });
    });

    it('--activar --solo-rele sobre un vivo de la variante anterior: 2, hay que recargar primero', () => {
      cargar(); comoVarianteAnterior();
      const r = correr([...AR(), '--activar', ...SOLO, ...APLICAR]);
      expect(r.codigo).toBe(2);
      expect(r.salida).toContain('falta el nodo Subir al relé');
      expect(propio().active).toBe(false);
    });

    it.each([
      ['Subir al relé', 'de ingesta', { httpHeaderAuth: { id: 'qi', name: NOM.ingesta } }],
      ['Enviar adjunto por el relé', 'de ingesta', { httpHeaderAuth: { id: 'qi', name: NOM.ingesta } }],
      ['Subir al relé', 'de Graph', { whatsAppApi: { id: 'qg', name: NOM.envio } }],
      ['Enviar adjunto por el relé', 'de Graph', { whatsAppApi: { id: 'qg', name: NOM.envio } }],
    ])('NIEGA: «%s» vivo con la credencial %s y --credenciales-del-vivo: 2 sin escribir', (nombre, _q, credenciales) => {
      cargar();
      const lista = flujos() as unknown as Vivo[];
      lista.find((x) => x.name === propio().name)!.nodes.find((n) => n.name === nombre)!.credentials = credenciales;
      writeFileSync(join(dir, 'wfs.json'), JSON.stringify(lista));
      rmSync(join(dir, 'llamadas'), { force: true });
      expect(niegaSinEscribir([...AR(), '--recargar', '--credenciales-del-vivo', '--solo-rele'])).toContain('no se escribe nada');
    });

    it.each(['Subir al relé', 'Enviar adjunto por el relé'])('NIEGA (flujo completo): la credencial de envío citada por «%s» de otro flujo', (nombre) => {
      const otro = () => [cita('Ingesta', 'qi', NOM.ingesta), cita('Enviar', 'qg', NOM.envio, 'whatsAppApi')];
      vivos([asistente(otro()), asistente([cita(nombre, 'qg', NOM.envio, 'whatsAppApi')], PHONE, false, 'wx')]);
      expect(niegaSinEscribir([...AR(), ...COMPLETO])).toContain('la cita un nodo del relé');
    });
  });

  it.each(NODOS_DEL_RELE)('flujo completo (sin --solo-rele): «%s» con una URL que no es EXACTAMENTE la de la plantilla: 2 sin escribir', (nombre) => {
    instancia(); entrega(); tabla();
    const f = JSON.parse(leerTxt(FLUJO_REAL)) as Plantilla;
    const ps = f.nodes.find((n) => n.name === nombre)!.parameters;
    ps.url = `${String(ps.url)}/otra`;
    const ruta = join(dir, 'alterada.json');
    writeFileSync(ruta, JSON.stringify(f));
    const r = correr([...A(), '--flujo', ruta]);
    expect(r.codigo, r.salida.slice(-600)).toBe(2);
    expect(r.salida).toContain(`${nombre} tiene una URL que no es EXACTAMENTE`);
    expect(escrituras()).toEqual([]);
  });

  it('--help documenta --solo-rele', () => {
    expect(correr(['--help']).salida).toContain('--solo-rele');
  });
});
