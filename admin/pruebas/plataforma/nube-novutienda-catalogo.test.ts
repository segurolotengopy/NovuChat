/**
 * `scripts/nube-novutienda-catalogo.sh`: el script de nube de PRODUCCIÓN del secreto NOVUTIENDA_CATALOGO.
 * Con un `gcloud` FALSO y con estado (un directorio temporal): guarda las versiones del secreto y anota cada llamada
 * (solo los argumentos, nunca la entrada estándar). NO se ejecuta nada contra la nube.
 * Las pruebas niegan: lo que no debe pasar no escribe, y el token nunca aparece en la salida ni en los argumentos de gcloud.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, linkSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { entornoDelEmulador } from '../core/entorno-del-hijo.ts';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'scripts', 'nube-novutienda-catalogo.sh');
const PROYECTO = 'proy-prueba-123';
const TOKEN = 'tok-secreto-ZZ99887766';
const HOST = 'tienda.example.org';
const ENTREGA_OK = { baseUrl: `https://${HOST}`, endpoint: '/api/novuchat/v1/catalogo', token: TOKEN };

const PROYECTO_ORIGEN = 'proyecto-origen-ejemplo';
const NOMBRE_ORIGEN = 'FIRMA_ORIGEN_EJEMPLO';

const GCLOUD_FALSO = `#!/usr/bin/env bash
set -u
# El ORIGEN se reconoce por su configuración (CLOUDSDK_CONFIG): su registro y su entorno van aparte del destino.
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
E="$FAKE_DIR/estado"; mkdir -p "$E/v"
echo "$*" >> "$FAKE_DIR/llamadas"
env >> "$FAKE_DIR/entornos"
args=(); while [ $# -gt 0 ]; do case "$1" in --project) shift 2 ;; --quiet) shift ;; *) args+=("$1"); shift ;; esac; done
set -- "\${args[@]}"
ultima() { ls "$E/v" | sort -n | tail -1; }
case "$1 $2" in
  "projects describe") echo 1234567 ;;
  "projects get-iam-policy")
    if [ "\${FAKE_SIN_IAM:-0}" = 1 ]; then expr='resource.name.startsWith("projects/1234567/secrets/OTRO_")'
    else expr='resource.name.startsWith("projects/1234567/secrets/OTRO_") || resource.name.startsWith("projects/1234567/secrets/NOVUTIENDA_")'; fi
    printf '{"bindings":[{"role":"projects/x/roles/desplegadorSecretos","members":["serviceAccount:sa-deploy-prod@%s.iam.gserviceaccount.com"],"condition":{"title":"secretos-de-las-functions","expression":%s}}]}' "$FAKE_PROYECTO" "$(python3 -I -c 'import json,sys;print(json.dumps(sys.argv[1]))' "$expr")" ;;
  "secrets describe") [ -f "$E/existe" ] || exit 1 ;;
  "secrets create") cat > "$E/v/1"; touch "$E/existe" ;;
  "secrets get-iam-policy")
    if [ -f "$E/accessor" ]; then printf '{"bindings":[{"role":"roles/secretmanager.secretAccessor","members":["serviceAccount:sa-functions@%s.iam.gserviceaccount.com"]}]}' "$FAKE_PROYECTO"; else echo '{}'; fi ;;
  "secrets add-iam-policy-binding") touch "$E/accessor" ;;
  "secrets versions")
    case "$3" in
      list) if printf '%s ' "$@" | grep -q -- '--limit=1'; then ultima; else ls "$E/v"; fi ;;
      access)
        [ -f "$E/v/$4" ] || exit 1
        cat "$E/v/$4"
        if [ "\${FAKE_CARRERA:-0}" = 1 ] && [ ! -f "$E/carrera" ]; then touch "$E/carrera"; echo '{"otro":{"baseUrl":"https://x.example.org","bearer":"12345678"}}' > "$E/v/$(( $(ultima) + 1 ))"; fi ;;
      add) n=$(( $(ultima) + 1 ))
        [ "\${FAKE_CARRERA_POST:-0}" = 1 ] && { echo '{}' > "$E/v/$n"; n=$(( n + 1 )); }
        if [ "\${FAKE_MALO:-0}" = 1 ]; then cat > /dev/null; echo '{"mal":{}}' > "$E/v/$n"; else cat > "$E/v/$n"; fi
        if [ -n "\${FAKE_SWAP:-}" ]; then echo '{}' > "$FAKE_SWAP.nuevo"; chmod 600 "$FAKE_SWAP.nuevo"; mv -f "$FAKE_SWAP.nuevo" "$FAKE_SWAP"; fi
        echo "projects/1234567/secrets/NOVUTIENDA_CATALOGO/versions/$n" ;;
      *) exit 1 ;;
    esac ;;
  *) exit 1 ;;
esac
`;

let dir: string;
let descargas: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'nube-cat-'));
  mkdirSync(join(dir, 'bin')); mkdirSync(join(dir, 'run'), { mode: 0o700 }); chmodSync(join(dir, 'run'), 0o700);
  mkdirSync(join(dir, 'gcloud-cfg'));
  mkdirSync(join(dir, 'origen-cfg'), { mode: 0o700 }); chmodSync(join(dir, 'origen-cfg'), 0o700);
  writeFileSync(join(dir, 'gcloud-cfg', 'application_default_credentials.json'), JSON.stringify({ quota_project_id: PROYECTO }));
  descargas = join(dir, 'CLAUDE_DESCARGAS'); mkdirSync(descargas); chmodSync(descargas, 0o755);
  writeFileSync(join(dir, 'bin', 'gcloud'), GCLOUD_FALSO);
  chmodSync(join(dir, 'bin', 'gcloud'), 0o755);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const llamadas = () => (existsSync(join(dir, 'llamadas')) ? readFileSync(join(dir, 'llamadas'), 'utf8') : '');
const escrituras = () => llamadas().split('\n').filter((l) => /secrets (create|versions add|add-iam-policy-binding)/.test(l));
const version = (n: number) => join(dir, 'estado', 'v', String(n));
const versiones = () => (existsSync(join(dir, 'estado', 'v')) ? readdirSync(join(dir, 'estado', 'v')).length : 0);
/** Siembra el secreto con un mapa vigente (versión 1), con el acceso de sa-functions. */
function sembrar(mapa: object = { otro: { baseUrl: 'https://x.example.org', bearer: '12345678' } }) {
  mkdirSync(join(dir, 'estado', 'v'), { recursive: true });
  writeFileSync(version(1), JSON.stringify(mapa)); writeFileSync(join(dir, 'estado', 'existe'), ''); writeFileSync(join(dir, 'estado', 'accessor'), '');
}
function correr(args: string[], extra: Record<string, string> = {}, bashArgs: string[] = []) {
  // `entornoDelEmulador` fija CLOUDSDK_CONFIG a una ruta inexistente (hijos-hermeticos.test.ts); el envoltorio de bash
  // lo repone SOLO para el script, con la carpeta de credenciales falsas de la prueba. El resto del entorno sigue cerrado.
  const r = spawnSync('bash', ['-c', `CLOUDSDK_CONFIG="$FAKE_CFG" exec bash ${bashArgs.join(' ')} "$0" "$@"`, SCRIPT, ...args], {
    encoding: 'utf8',
    env: entornoDelEmulador(undefined, {
      PATH: `${join(dir, 'bin')}:/usr/bin:/bin`, FAKE_DIR: dir, FAKE_PROYECTO: PROYECTO, XDG_RUNTIME_DIR: join(dir, 'run'), HOME: dir,
      FAKE_CFG: join(dir, 'gcloud-cfg'), NOVUCHAT_GCLOUD_ORIGEN: join(dir, 'origen-cfg'), FAKE_ORIGEN_CFG: join(dir, 'origen-cfg'), GCP_PROJECT_ID_PROD: PROYECTO, GCP_PROJECT_ID_STAGING: '', SHELLOPTS: '', ...extra,
    }),
  });
  return { codigo: r.status, salida: `${r.stdout}${r.stderr}` };
}
function entrega(contenido: object | string = ENTREGA_OK, modo = 0o600) {
  const ruta = join(descargas, 'NOVUTIENDA_token.json');
  writeFileSync(ruta, typeof contenido === 'string' ? contenido : JSON.stringify(contenido), { mode: modo }); chmodSync(ruta, modo);
  return ruta;
}
const CARGAR = (ruta: string, extra: string[] = []) => ['--cargar', ruta, '--tenant', 'casa-bermejo', '--host', HOST, ...extra];
const APLICAR = ['--aplicar', '--confirmo', 'produccion'];
/** Nada del token ni del proyecto se ve en la salida ni en lo que recibió gcloud. */
function sinFugas(salida: string) {
  expect(salida).not.toContain(TOKEN);
  expect(salida).not.toContain(PROYECTO);
  expect(llamadas()).not.toContain(TOKEN);
  expect(llamadas()).not.toContain('tok-secreto');
}

describe('nube-novutienda-catalogo.sh: salvaguardas (se niega sin escribir)', () => {
  it('trae el prefijo y el secreto exactos', () => {
    const f = readFileSync(SCRIPT, 'utf8');
    expect(f).toContain('readonly PREFIJO="NOVUTIENDA_"');
    expect(f).toContain('readonly SECRETO="NOVUTIENDA_CATALOGO"');
  });
  it('--aplicar sin --confirmo produccion (o con otro valor): sale 2 sin llamar a gcloud', () => {
    expect(correr(['--aplicar']).codigo).toBe(2);
    expect(correr(['--aplicar', '--confirmo', 'staging']).codigo).toBe(2);
    expect(correr(CARGAR(entrega()).concat(['--aplicar'])).codigo).toBe(2);
    expect(llamadas()).toBe('');
  });
  it('xtrace (bash -x o SHELLOPTS): sale 2 sin llamar a gcloud', () => {
    expect(correr([], {}, ['-x']).codigo).toBe(2);
    expect(correr([], { SHELLOPTS: 'xtrace' }).codigo).toBe(2);
    expect(llamadas()).toBe('');
  });
  it('--aplicar sin GCP_PROJECT_ID_PROD, o con otro proyecto: sale 2 sin escribir', () => {
    expect(correr(APLICAR, { GCP_PROJECT_ID_PROD: '' }).codigo).toBe(2);
    expect(correr(APLICAR, { GCP_PROJECT_ID_PROD: 'otro-proyecto-999' }).codigo).toBe(2);
    expect(escrituras()).toEqual([]);
  });
  it('dos modos, opciones desconocidas o --tenant fuera de --cargar: sale 2', () => {
    expect(correr(['--cargar', entrega(), '--revertir', '1']).codigo).toBe(2);
    expect(correr(['--inventada']).codigo).toBe(2);
    expect(correr(['--tenant', 'casa-bermejo']).codigo).toBe(2);
    expect(llamadas()).toBe('');
  });
  it('archivo: modo 644, enlace simbólico, enlace duro, fuera de ~/CLAUDE_DESCARGAS: sale 2 sin llamar a gcloud', () => {
    sembrar();
    expect(correr(CARGAR(entrega(ENTREGA_OK, 0o644))).codigo).toBe(2);
    const real = entrega(); const enlace = join(descargas, 'enlace.json');
    symlinkSync(real, enlace);
    expect(correr(CARGAR(enlace)).codigo).toBe(2);
    rmSync(enlace);
    linkSync(real, enlace);
    expect(correr(CARGAR(real)).codigo).toBe(2);
    rmSync(enlace);
    const fuera = join(dir, 'run', 'fuera.json'); writeFileSync(fuera, JSON.stringify(ENTREGA_OK), { mode: 0o600 });
    expect(correr(CARGAR(fuera)).codigo).toBe(2);
    expect(llamadas()).toBe('');
  });
  it('contenido inválido (host distinto, puerto 8443, token corto, clave extra, huella que no coincide, http, usuario, query, endpoint ajeno): sale 1 sin escribir ni imprimir el token', () => {
    sembrar();
    const casos: Array<[string, object | string, string[]]> = [
      ['host distinto', { ...ENTREGA_OK, baseUrl: 'https://otro.example.org' }, []],
      ['puerto 8443', { ...ENTREGA_OK, baseUrl: `https://${HOST}:8443` }, []],
      ['token corto', { ...ENTREGA_OK, token: 'corto' }, []],
      ['clave extra', { ...ENTREGA_OK, extra: 'x' }, []],
      ['falta endpoint', { baseUrl: ENTREGA_OK.baseUrl, token: TOKEN }, []],
      ['huella que no coincide', ENTREGA_OK, ['--huella', '00000000']],
      ['http', { ...ENTREGA_OK, baseUrl: `http://${HOST}` }, []],
      ['usuario y clave', { ...ENTREGA_OK, baseUrl: `https://u:p@${HOST}` }, []],
      ['query', { ...ENTREGA_OK, baseUrl: `https://${HOST}?a=1` }, []],
      ['endpoint ajeno', { ...ENTREGA_OK, endpoint: '/otra/ruta' }, []],
      ['no es JSON', '{no es json', []],
    ];
    for (const [nombre, contenido, extra] of casos) {
      const r = correr([...CARGAR(entrega(contenido), extra), ...APLICAR]);
      expect(r.codigo, nombre).toBe(1);
      sinFugas(r.salida);
    }
    expect(escrituras()).toEqual([]);
    expect(versiones()).toBe(1);
    expect(existsSync(join(descargas, 'NOVUTIENDA_token.json'))).toBe(true);
  });
});

describe('nube-novutienda-catalogo.sh: diagnóstico y creación', () => {
  it('seco con el secreto sin crear: sale 1, dice qué haría y no escribe', () => {
    const r = correr([]);
    expect(r.codigo).toBe(1);
    expect(r.salida).toContain('(haría)');
    expect(escrituras()).toEqual([]);
    sinFugas(r.salida);
  });
  it('seco con todo en orden: sale 0 y no escribe', () => {
    sembrar();
    const r = correr([]);
    expect(r.codigo).toBe(0);
    expect(escrituras()).toEqual([]);
  });
  it('--aplicar crea el secreto con {} y da secretAccessor solo sobre ese secreto', () => {
    const r = correr(APLICAR);
    expect(r.codigo).toBe(0);
    expect(readFileSync(version(1), 'utf8')).toBe('{}');
    const bind = llamadas().split('\n').filter((l) => l.includes('add-iam-policy-binding'));
    expect(bind).toHaveLength(1);
    expect(bind[0]).toContain('secrets add-iam-policy-binding NOVUTIENDA_CATALOGO');
    expect(bind[0]).toContain('roles/secretmanager.secretAccessor');
    expect(llamadas()).not.toMatch(/projects (set|add)-iam/);
    sinFugas(r.salida);
  });
  it('--aplicar con la condición IAM sin el prefijo: no escribe nada (IAM no se edita acá)', () => {
    const r = correr(APLICAR, { FAKE_SIN_IAM: '1' });
    expect(r.codigo).toBe(1);
    expect(escrituras()).toEqual([]);
    expect(llamadas()).not.toMatch(/set-iam-policy/);
  });
});

describe('nube-novutienda-catalogo.sh: --cargar', () => {
  it('sin --aplicar: valida y fusiona pero no escribe ni borra el archivo', () => {
    sembrar();
    const ruta = entrega();
    const r = correr(CARGAR(ruta));
    expect(r.codigo).toBe(1);
    expect(escrituras()).toEqual([]);
    expect(existsSync(ruta)).toBe(true);
    sinFugas(r.salida);
  });
  it('con --aplicar: agrega una versión con SOLO {baseUrl, bearer}, conserva las demás, no destruye la anterior y borra el archivo', () => {
    const otro = { baseUrl: 'https://x.example.org', bearer: '12345678' };
    sembrar({ otro });
    const ruta = entrega();
    const huella = createHash('sha256').update(TOKEN).digest('hex').slice(0, 8);
    const r = correr([...CARGAR(ruta, ['--huella', huella]), ...APLICAR]);
    expect(r.codigo).toBe(0);
    expect(versiones()).toBe(2);
    expect(JSON.parse(readFileSync(version(1), 'utf8'))).toEqual({ otro });
    expect(JSON.parse(readFileSync(version(2), 'utf8'))).toEqual({ otro, 'casa-bermejo': { baseUrl: `https://${HOST}`, bearer: TOKEN } });
    expect(readFileSync(version(2), 'utf8')).not.toContain('endpoint');
    expect(llamadas()).not.toMatch(/disable|destroy|delete/);
    expect(existsSync(ruta)).toBe(false);
    expect(r.salida).toContain('REDESPLEGAR');
    sinFugas(r.salida);
  });
  it('reemplaza la entrada del mismo comercio sin tocar las otras', () => {
    const otro = { baseUrl: 'https://x.example.org', bearer: '12345678' };
    sembrar({ otro, 'casa-bermejo': { baseUrl: `https://${HOST}`, bearer: 'token-viejo-1234' } });
    expect(correr([...CARGAR(entrega()), ...APLICAR]).codigo).toBe(0);
    expect(JSON.parse(readFileSync(version(2), 'utf8'))).toEqual({ otro, 'casa-bermejo': { baseUrl: `https://${HOST}`, bearer: TOKEN } });
  });
  it('escritura simultánea (la versión vigente cambió): aborta sin escribir y conserva el archivo', () => {
    sembrar();
    const ruta = entrega();
    const r = correr([...CARGAR(ruta), ...APLICAR], { FAKE_CARRERA: '1' });
    expect(r.codigo).toBe(1);
    expect(llamadas()).not.toContain('versions add');
    expect(existsSync(ruta)).toBe(true);
    expect(r.salida).toContain('cambió mientras se preparaba');
    sinFugas(r.salida);
  });
  it('si el secreto no existe: sale 3 sin escribir y conserva el archivo', () => {
    const ruta = entrega();
    expect(correr([...CARGAR(ruta), ...APLICAR]).codigo).toBe(3);
    expect(escrituras()).toEqual([]);
    expect(existsSync(ruta)).toBe(true);
  });
  it('si el secreto vigente no es un objeto JSON: sale 1 sin escribir y conserva el archivo', () => {
    sembrar(); writeFileSync(version(1), '[1,2]');
    const ruta = entrega();
    expect(correr([...CARGAR(ruta), ...APLICAR]).codigo).toBe(1);
    expect(llamadas()).not.toContain('versions add');
    expect(existsSync(ruta)).toBe(true);
  });
  it('si gcloud no puede agregar la versión: sale 3 y conserva el archivo', () => {
    sembrar();
    const ruta = entrega();
    // Un gcloud que falla solo al agregar.
    const g = readFileSync(join(dir, 'bin', 'gcloud'), 'utf8').replace('add) n=', 'add) exit 1; n=');
    writeFileSync(join(dir, 'bin', 'gcloud'), g);
    const r = correr([...CARGAR(ruta), ...APLICAR]);
    expect(r.codigo).toBe(3);
    expect(existsSync(ruta)).toBe(true);
    sinFugas(r.salida);
  });
  it('si la relectura no coincide: sale 4 y conserva el archivo', () => {
    sembrar();
    const ruta = entrega();
    // Un gcloud que guarda algo distinto de lo recibido.
    const r = correr([...CARGAR(ruta), ...APLICAR], { FAKE_MALO: '1' });
    expect(r.codigo).toBe(4);
    expect(existsSync(ruta)).toBe(true);
    sinFugas(r.salida);
  });
});

describe('nube-novutienda-catalogo.sh: --revertir', () => {
  it('agrega una versión nueva con el contenido de la N y nunca deshabilita', () => {
    sembrar();
    writeFileSync(version(2), JSON.stringify({ otro: { baseUrl: 'https://x.example.org', bearer: '12345678' }, malo: { baseUrl: 'https://m.example.org', bearer: 'abcdefgh' } }));
    const r = correr(['--revertir', '1', ...APLICAR]);
    expect(r.codigo).toBe(0);
    expect(versiones()).toBe(3);
    expect(readFileSync(version(3), 'utf8')).toBe(readFileSync(version(1), 'utf8'));
    expect(llamadas()).not.toMatch(/disable|destroy|delete/);
    expect(r.salida).toContain('REDESPLEGAR');
  });
  it('sin --aplicar no escribe; con una versión inexistente sale 1 sin escribir', () => {
    sembrar();
    expect(correr(['--revertir', '1']).codigo).toBe(1);
    expect(correr(['--revertir', '9', ...APLICAR]).codigo).toBe(1);
    expect(escrituras()).toEqual([]);
    expect(versiones()).toBe(1);
  });
  it('si la versión vigente cambió mientras se preparaba: aborta sin escribir', () => {
    sembrar();
    const r = correr(['--revertir', '1', ...APLICAR], { FAKE_CARRERA: '1' });
    expect(r.codigo).toBe(1);
    expect(llamadas()).not.toContain('versions add');
  });
});

describe('nube-novutienda-catalogo.sh: correcciones de la revisión de seguridad', () => {
  it('una ENTRADA/ACTUAL/ANTIGUA ya exportada no llega al entorno de gcloud', () => {
    sembrar({ otro: { baseUrl: 'https://x.example.org', bearer: 'bearer-ajeno-12345' } });
    const exportadas = { ENTRADA: JSON.stringify(ENTREGA_OK), ACTUAL: 'bearer-ajeno-12345', FUSIONADO: TOKEN, RELEIDO: TOKEN, ANTIGUA: 'bearer-ajeno-12345', HUELLA_OTRAS: 'x' };
    expect(correr([...CARGAR(entrega()), ...APLICAR], exportadas).codigo).toBe(0);
    expect(correr(['--revertir', '1', ...APLICAR], exportadas).codigo).toBe(0);
    const entornos = readFileSync(join(dir, 'entornos'), 'utf8');
    expect(entornos.length).toBeGreaterThan(0);
    expect(entornos).not.toContain(TOKEN);
    expect(entornos).not.toContain('bearer-ajeno');
  });
  it('~/CLAUDE_DESCARGAS con escritura para el grupo o para otros: sale 2 sin llamar a gcloud', () => {
    const ruta = entrega();
    chmodSync(descargas, 0o775);
    expect(correr(CARGAR(ruta)).codigo).toBe(2);
    chmodSync(descargas, 0o757);
    expect(correr(CARGAR(ruta)).codigo).toBe(2);
    expect(llamadas()).toBe('');
  });
  it('si el archivo se reemplaza por otro mientras se carga, NO se borra el reemplazo', () => {
    sembrar();
    const ruta = entrega();
    const r = correr([...CARGAR(ruta), ...APLICAR], { FAKE_SWAP: ruta });
    expect(r.codigo).toBe(0);
    expect(existsSync(ruta)).toBe(true);
    expect(r.salida).toContain('NO lo borro');
  });
  it('carrera posterior al add (la versión nueva no es la siguiente): sale 4 y conserva el archivo, en --cargar y en --revertir', () => {
    sembrar();
    const ruta = entrega();
    const r = correr([...CARGAR(ruta), ...APLICAR], { FAKE_CARRERA_POST: '1' });
    expect(r.codigo).toBe(4);
    expect(existsSync(ruta)).toBe(true);
    expect(r.salida).toContain('--revertir');
    sinFugas(r.salida);
    const q = correr(['--revertir', '1', ...APLICAR], { FAKE_CARRERA_POST: '1' });
    expect(q.codigo).toBe(4);
  });
  it('--revertir con la relectura distinta: sale 4', () => {
    sembrar();
    writeFileSync(version(2), '{"otro":{"baseUrl":"https://y.example.org","bearer":"abcdefgh"}}');
    expect(correr(['--revertir', '1', ...APLICAR], { FAKE_MALO: '1' }).codigo).toBe(4);
  });
  it('baseUrl con tabulación, salto de línea o espacio inicial, y token con espacio, tabulación o más de 512: sale 1 sin escribir', () => {
    sembrar();
    const malos: object[] = [
      { ...ENTREGA_OK, baseUrl: `https://${HOST}\t` }, { ...ENTREGA_OK, baseUrl: `https://${HOST}\n` }, { ...ENTREGA_OK, baseUrl: ` https://${HOST}` },
      { ...ENTREGA_OK, token: `${TOKEN} x` }, { ...ENTREGA_OK, token: `${TOKEN}\t` }, { ...ENTREGA_OK, token: ` ${TOKEN}` }, { ...ENTREGA_OK, token: 'a'.repeat(513) },
    ];
    for (const m of malos) {
      const r = correr([...CARGAR(entrega(m)), ...APLICAR]);
      expect(r.codigo, JSON.stringify(m).slice(0, 40)).toBe(1);
      sinFugas(r.salida);
    }
    expect(escrituras()).toEqual([]);
  });
});

describe('nube-novutienda-catalogo.sh: --cargar-desde-secreto (sin archivo)', () => {
  const leerDir = (n: string) => (existsSync(join(dir, n)) ? readFileSync(join(dir, n), 'utf8') : '');
  /** Deja en el origen falso el valor y el número de la última versión. */
  function origen(valor: string = TOKEN, ultima = 7) {
    writeFileSync(join(dir, 'origen-valor'), valor); writeFileSync(join(dir, 'origen-ultima'), String(ultima));
  }
  const DESDE = (nombre = NOMBRE_ORIGEN, extra: string[] = []) =>
    ['--cargar-desde-secreto', PROYECTO_ORIGEN, nombre, '--base-url', `https://${HOST}`, '--tenant', 'casa-bermejo', '--host', HOST, ...extra];
  /** Nada del valor en la salida, en los argumentos de gcloud ni en los entornos registrados (destino y origen). */
  function sinFugasDeOrigen(salida: string) {
    expect(salida).not.toContain(TOKEN);
    for (const n of ['llamadas', 'llamadas-origen', 'entornos', 'entornos-origen']) expect(leerDir(n), n).not.toContain(TOKEN);
    expect(salida).not.toContain(PROYECTO);
  }

  it('--cargar y --cargar-desde-secreto a la vez: sale 2 sin llamar a gcloud', () => {
    origen();
    expect(correr([...DESDE(), '--cargar', entrega()]).codigo).toBe(2);
    expect(correr(['--cargar', entrega(), ...DESDE()]).codigo).toBe(2);
    expect(leerDir('llamadas')).toBe('');
    expect(leerDir('llamadas-origen')).toBe('');
  });
  it('sin --base-url, o --base-url sin el modo secreto: sale 2 sin llamar a gcloud', () => {
    origen(); sembrar();
    expect(correr(['--cargar-desde-secreto', PROYECTO_ORIGEN, NOMBRE_ORIGEN, '--tenant', 'casa-bermejo', '--host', HOST]).codigo).toBe(2);
    expect(correr([...CARGAR(entrega()), '--base-url', `https://${HOST}`]).codigo).toBe(2);
    expect(correr(['--cargar-desde-secreto', PROYECTO_ORIGEN]).codigo).toBe(2);
    expect(leerDir('llamadas')).toBe('');
    expect(leerDir('llamadas-origen')).toBe('');
  });
  it('sin NOVUCHAT_GCLOUD_ORIGEN, o con un directorio ajeno al usuario o con escritura para el grupo: sale 2 sin llamar a gcloud', () => {
    origen(); sembrar();
    expect(correr(DESDE(), { NOVUCHAT_GCLOUD_ORIGEN: '' }).codigo).toBe(2);
    expect(correr(DESDE(), { NOVUCHAT_GCLOUD_ORIGEN: 'relativa/ruta' }).codigo).toBe(2);
    expect(correr(DESDE(), { NOVUCHAT_GCLOUD_ORIGEN: join(dir, 'no-existe') }).codigo).toBe(2);
    chmodSync(join(dir, 'origen-cfg'), 0o770);
    expect(correr(DESDE()).codigo).toBe(2);
    chmodSync(join(dir, 'origen-cfg'), 0o707);
    expect(correr(DESDE()).codigo).toBe(2);
    expect(leerDir('llamadas')).toBe('');
    expect(leerDir('llamadas-origen')).toBe('');
  });
  it('proyecto de origen igual al de destino, o de forma inválida: sale 2 sin llamar al origen', () => {
    origen(); sembrar();
    expect(correr(['--cargar-desde-secreto', PROYECTO, NOMBRE_ORIGEN, '--base-url', `https://${HOST}`, '--tenant', 'casa-bermejo', '--host', HOST]).codigo).toBe(2);
    expect(correr(['--cargar-desde-secreto', 'Proyecto_Malo', NOMBRE_ORIGEN, '--base-url', `https://${HOST}`, '--tenant', 'casa-bermejo', '--host', HOST]).codigo).toBe(2);
    expect(correr(DESDE('minusculas')).codigo).toBe(2);
    expect(correr(DESDE(`${NOMBRE_ORIGEN}:abc`)).codigo).toBe(2);
    expect(correr(DESDE(`${NOMBRE_ORIGEN}:1:2`)).codigo).toBe(2);
    expect(leerDir('llamadas-origen')).toBe('');
    expect(escrituras()).toEqual([]);
  });
  it('xtrace (bash -x o SHELLOPTS): sale 2 sin llamar a gcloud', () => {
    origen(); sembrar();
    expect(correr(DESDE(), {}, ['-x']).codigo).toBe(2);
    expect(correr(DESDE(), { SHELLOPTS: 'xtrace' }).codigo).toBe(2);
    expect(leerDir('llamadas')).toBe('');
    expect(leerDir('llamadas-origen')).toBe('');
  });
  it('si el origen falla (sin acceso o sin sesión): sale 3, sin escrituras, sin tocar el destino y sin valores ni proyectos en el mensaje', () => {
    origen(); sembrar();
    writeFileSync(join(dir, 'origen-falla'), '');
    const r = correr([...DESDE(), ...APLICAR]);
    expect(r.codigo).toBe(3);
    expect(r.salida).toContain('no se pudo leer el secreto de origen');
    expect(r.salida).not.toContain(PROYECTO_ORIGEN);
    expect(escrituras()).toEqual([]);
    expect(leerDir('llamadas')).toBe('');
    expect(versiones()).toBe(1);
    sinFugasDeOrigen(r.salida);
  });
  it('valor corto, con espacio, con salto de línea (interior o final) o de más de 512 caracteres: sale 1 sin escribir', () => {
    sembrar();
    for (const malo of ['abc', 'abcdefgh ijkl', 'abcdefgh\nijklmnop', 'abcdefgh\n\n', `${TOKEN}\r`, 'a'.repeat(513), `${TOKEN}\n`]) {
      origen(malo);
      const r = correr([...DESDE(), ...APLICAR]);
      expect(r.codigo, JSON.stringify(malo).slice(0, 20)).toBe(1);
      expect(r.salida).not.toContain(malo.trim() || 'x_nunca');
    }
    expect(escrituras()).toEqual([]);
    expect(versiones()).toBe(1);
    expect(leerDir('llamadas')).toBe('');
  });
  it('seco: lee el origen, no escribe nada en el destino y `latest` se convierte en el número que se imprime', () => {
    sembrar(); origen(TOKEN, 7);
    const r = correr(DESDE());
    expect(r.codigo).toBe(1);
    expect(r.salida).toContain('Seco: no se escribió nada');
    expect(r.salida).toContain('versión de origen 7');
    expect(escrituras()).toEqual([]);
    expect(versiones()).toBe(1);
    const o = leerDir('llamadas-origen').split('\n').filter(Boolean);
    expect(o).toHaveLength(2);
    expect(o[0]).toMatch(/^secrets versions describe latest --secret=FIRMA_ORIGEN_EJEMPLO --project=proyecto-origen-ejemplo/);
    expect(o[1]).toMatch(/^secrets versions access 7 --secret=FIRMA_ORIGEN_EJEMPLO --project=proyecto-origen-ejemplo/);
    sinFugasDeOrigen(r.salida);
  });
  it('una versión numérica se lee tal cual', () => {
    sembrar(); origen(TOKEN, 7);
    const r = correr(DESDE(`${NOMBRE_ORIGEN}:3`));
    expect(r.codigo).toBe(1);
    expect(r.salida).toContain('versión de origen 3');
    expect(leerDir('llamadas-origen')).toContain('access 3 ');
    expect(leerDir('llamadas-origen')).not.toContain('latest');
  });
  it('con --aplicar: agrega una versión con SOLO {baseUrl, bearer}, conserva las demás y no deja valor en salida, argumentos ni entornos', () => {
    const otro = { baseUrl: 'https://x.example.org', bearer: '12345678' };
    sembrar({ otro }); origen(TOKEN, 7);
    const huella = createHash('sha256').update(TOKEN).digest('hex').slice(0, 8);
    const r = correr([...DESDE(NOMBRE_ORIGEN, ['--huella', huella]), ...APLICAR]);
    expect(r.codigo).toBe(0);
    expect(versiones()).toBe(2);
    expect(JSON.parse(readFileSync(version(2), 'utf8'))).toEqual({ otro, 'casa-bermejo': { baseUrl: `https://${HOST}`, bearer: TOKEN } });
    expect(llamadas()).not.toMatch(/disable|destroy|delete/);
    expect(r.salida).toContain('REDESPLEGAR');
    sinFugasDeOrigen(r.salida);
    expect(readdirSync(descargas)).toEqual([]);
  });
  it('el origen usa SU configuración (y ninguna otra CLOUDSDK_*); el destino, la de producción', () => {
    sembrar(); origen();
    const r = correr([...DESDE(), ...APLICAR], { CLOUDSDK_CORE_ACCOUNT: 'cuenta-ajena-ejemplo', CLOUDSDK_CORE_PROJECT: 'proyecto-ajeno-ejemplo' });
    expect(r.codigo).toBe(0);
    const eo = leerDir('entornos-origen');
    expect(eo).toContain(`CLOUDSDK_CONFIG=${join(dir, 'origen-cfg')}`);
    expect(eo).toContain('CLOUDSDK_CORE_DISABLE_FILE_LOGGING=true');
    expect(eo).not.toContain('cuenta-ajena-ejemplo');
    expect(eo).not.toContain('proyecto-ajeno-ejemplo');
    expect(eo).not.toContain(`CLOUDSDK_CONFIG=${join(dir, 'gcloud-cfg')}`);
    const ed = leerDir('entornos');
    expect(ed).toContain(`CLOUDSDK_CONFIG=${join(dir, 'gcloud-cfg')}`);
    expect(ed).not.toContain(`CLOUDSDK_CONFIG=${join(dir, 'origen-cfg')}`);
    expect(ed).not.toContain('cuenta-ajena-ejemplo');
  });
  it('la cuenta del origen (opcional) solo viaja al origen', () => {
    sembrar(); origen();
    const r = correr([...DESDE(), ...APLICAR], { NOVUCHAT_GCLOUD_ORIGEN_CUENTA: 'cuenta-lectora-ejemplo' });
    expect(r.codigo).toBe(0);
    expect(leerDir('entornos-origen')).toContain('CLOUDSDK_CORE_ACCOUNT=cuenta-lectora-ejemplo');
    expect(leerDir('entornos')).not.toContain('CLOUDSDK_CORE_ACCOUNT=');
  });
  it('--aplicar sin GCP_PROJECT_ID_PROD o sin --confirmo: sale 2 y no llega a leer el origen', () => {
    sembrar(); origen();
    expect(correr([...DESDE(), '--aplicar']).codigo).toBe(2);
    expect(correr([...DESDE(), ...APLICAR], { GCP_PROJECT_ID_PROD: '' }).codigo).toBe(2);
    expect(leerDir('llamadas-origen')).toBe('');
    expect(escrituras()).toEqual([]);
  });
  it('una ENTRADA exportada en el entorno no llega a ningún gcloud', () => {
    sembrar(); origen();
    const r = correr([...DESDE(), ...APLICAR], { ENTRADA: 'entrada-ajena-12345678' });
    expect(r.codigo).toBe(0);
    expect(leerDir('entornos')).not.toContain('entrada-ajena');
    expect(leerDir('entornos-origen')).not.toContain('entrada-ajena');
  });
});
