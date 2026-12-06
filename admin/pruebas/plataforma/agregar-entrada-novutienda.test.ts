/**
 * `scripts/agregar-entrada-novutienda.sh --desde-secreto`: agrega la entrada de UN comercio al secreto NOVUTIENDA_CONFIRMAR
 * leyendo la firma, por tubería, de Secret Manager de OTRO proyecto (sin archivo). Con un `gcloud` FALSO y con estado (un
 * directorio temporal): el ORIGEN se reconoce por su CLOUDSDK_CONFIG y se registra aparte del destino. Nada va a la nube.
 * Las pruebas niegan: lo que no debe pasar no escribe, y el valor nunca aparece en la salida, en los argumentos de gcloud ni
 * en los entornos registrados.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { entornoDelEmulador } from '../core/entorno-del-hijo.ts';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'scripts', 'agregar-entrada-novutienda.sh');
const PROYECTO = 'proy-prueba-123';
const PROYECTO_ORIGEN = 'proyecto-origen-ejemplo';
const NOMBRE_ORIGEN = 'FIRMA_ORIGEN_EJEMPLO';
const FIRMA = 'firma-secreta-ZZ99887766';
const HOST = 'tienda.example.org';
const OTRO = { baseUrl: 'https://x.example.org', firmaSecreto: '12345678' };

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
ultima() { ls "$E/v" | sort -n | tail -1; }
case "$1 $2 $3" in
  "secrets versions list") ultima ;;
  "secrets versions access") [ -f "$E/v/$4" ] || exit 1; cat "$E/v/$4" ;;
  "secrets versions add") n=$(( $(ultima) + 1 )); cat > "$E/v/$n"; echo "projects/1234567/secrets/NOVUTIENDA_CONFIRMAR/versions/$n" ;;
  *) exit 1 ;;
esac
`;

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'agregar-entrada-'));
  mkdirSync(join(dir, 'bin'));
  mkdirSync(join(dir, 'origen-cfg'), { mode: 0o700 }); chmodSync(join(dir, 'origen-cfg'), 0o700);
  writeFileSync(join(dir, 'bin', 'gcloud'), GCLOUD_FALSO); chmodSync(join(dir, 'bin', 'gcloud'), 0o755);
  writeFileSync(join(dir, 'origen-ultima'), '7');
  origen();
  mkdirSync(join(dir, 'estado', 'v'), { recursive: true });
  writeFileSync(join(dir, 'estado', 'v', '1'), JSON.stringify({ otro: OTRO }));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const leerDir = (n: string) => (existsSync(join(dir, n)) ? readFileSync(join(dir, n), 'utf8') : '');
const version = (n: number) => join(dir, 'estado', 'v', String(n));
const versiones = () => readdirSync(join(dir, 'estado', 'v')).length;
const escrituras = () => leerDir('llamadas').split('\n').filter((l) => l.includes('versions add'));
function origen(valor: string = FIRMA) { writeFileSync(join(dir, 'origen-valor'), valor); }
function correr(args: string[], extra: Record<string, string> = {}, bashArgs: string[] = []) {
  const r = spawnSync('bash', [...bashArgs, SCRIPT, ...args], {
    encoding: 'utf8',
    env: entornoDelEmulador(undefined, {
      PATH: `${join(dir, 'bin')}:${process.env.PATH ?? '/usr/bin:/bin'}`, FAKE_DIR: dir, HOME: dir,
      NOVUCHAT_GCLOUD_ORIGEN: join(dir, 'origen-cfg'), FAKE_ORIGEN_CFG: join(dir, 'origen-cfg'), ...extra,
    }),
  });
  return { codigo: r.status, salida: `${r.stdout}${r.stderr}` };
}
const DESDE = (extra: string[] = []) => ['--tenant', 'casa-bermejo', '--host', HOST, '--base-url', `https://${HOST}`,
  '--desde-secreto', PROYECTO_ORIGEN, NOMBRE_ORIGEN, '--proyecto', PROYECTO, ...extra];
/** El valor no aparece en la salida, ni en los argumentos de gcloud ni en los entornos registrados (destino y origen). */
function sinFugas(salida: string) {
  for (const t of [salida, leerDir('llamadas'), leerDir('llamadas-origen'), leerDir('entornos'), leerDir('entornos-origen')]) {
    expect(t).not.toContain(FIRMA);
  }
  expect(salida).not.toContain(PROYECTO_ORIGEN);
}

describe('agregar-entrada-novutienda.sh --desde-secreto: mal uso, sale 2 sin llamar a gcloud', () => {
  const casos: Array<[string, () => string[], Record<string, string>?]> = [
    ['--archivo y --desde-secreto a la vez', () => [...DESDE(), '--archivo', join(dir, 'no-importa.json')]],
    ['--revertir con --desde-secreto', () => [...DESDE(), '--revertir', '1']],
    ['sin --base-url', () => ['--tenant', 'casa-bermejo', '--host', HOST, '--desde-secreto', PROYECTO_ORIGEN, NOMBRE_ORIGEN, '--proyecto', PROYECTO]],
    ['--base-url sin --desde-secreto', () => ['--tenant', 'casa-bermejo', '--host', HOST, '--base-url', `https://${HOST}`, '--archivo', join(dir, 'x.json'), '--proyecto', PROYECTO]],
    ['--base-url que no es https', () => ['--tenant', 'casa-bermejo', '--host', HOST, '--base-url', `http://${HOST}`, '--desde-secreto', PROYECTO_ORIGEN, NOMBRE_ORIGEN, '--proyecto', PROYECTO]],
    ['sin --host', () => ['--tenant', 'casa-bermejo', '--base-url', `https://${HOST}`, '--desde-secreto', PROYECTO_ORIGEN, NOMBRE_ORIGEN, '--proyecto', PROYECTO]],
    ['--desde-secreto sin nombre', () => ['--tenant', 'casa-bermejo', '--host', HOST, '--base-url', `https://${HOST}`, '--desde-secreto', PROYECTO_ORIGEN]],
    ['falta NOVUCHAT_GCLOUD_ORIGEN', () => DESDE(), { NOVUCHAT_GCLOUD_ORIGEN: '' }],
    ['NOVUCHAT_GCLOUD_ORIGEN relativa', () => DESDE(), { NOVUCHAT_GCLOUD_ORIGEN: 'relativa/ruta' }],
    ['NOVUCHAT_GCLOUD_ORIGEN inexistente', () => DESDE(), { NOVUCHAT_GCLOUD_ORIGEN: '/inexistente/origen' }],
    ['origen igual al destino', () => ['--tenant', 'casa-bermejo', '--host', HOST, '--base-url', `https://${HOST}`, '--desde-secreto', PROYECTO, NOMBRE_ORIGEN, '--proyecto', PROYECTO]],
    ['proyecto de origen con forma inválida', () => ['--tenant', 'casa-bermejo', '--host', HOST, '--base-url', `https://${HOST}`, '--desde-secreto', 'Proyecto_Malo', NOMBRE_ORIGEN, '--proyecto', PROYECTO]],
    ['nombre del secreto en minúsculas', () => ['--tenant', 'casa-bermejo', '--host', HOST, '--base-url', `https://${HOST}`, '--desde-secreto', PROYECTO_ORIGEN, 'minusculas', '--proyecto', PROYECTO]],
    ['versión que no es número ni latest', () => ['--tenant', 'casa-bermejo', '--host', HOST, '--base-url', `https://${HOST}`, '--desde-secreto', PROYECTO_ORIGEN, `${NOMBRE_ORIGEN}:abc`, '--proyecto', PROYECTO]],
  ];
  for (const [que, args, extra] of casos) {
    it(`${que}`, () => {
      const r = correr(args(), extra ?? {});
      expect(r.codigo).toBe(2);
      expect(leerDir('llamadas')).toBe('');
      expect(leerDir('llamadas-origen')).toBe('');
      sinFugas(r.salida);
    });
  }
  it('NOVUCHAT_GCLOUD_ORIGEN con escritura para el grupo o para otros', () => {
    chmodSync(join(dir, 'origen-cfg'), 0o770);
    expect(correr(DESDE()).codigo).toBe(2);
    chmodSync(join(dir, 'origen-cfg'), 0o707);
    expect(correr(DESDE()).codigo).toBe(2);
    expect(leerDir('llamadas')).toBe('');
    expect(leerDir('llamadas-origen')).toBe('');
  });
});

describe('agregar-entrada-novutienda.sh --desde-secreto: lo que no debe pasar no escribe', () => {
  it('si el origen falla (sin acceso o sin sesión): sale 3, sin escrituras, sin tocar el destino y sin valores ni proyecto en el mensaje', () => {
    writeFileSync(join(dir, 'origen-falla'), '');
    const r = correr([...DESDE(), '--aplicar']);
    expect(r.codigo).toBe(3);
    expect(r.salida).toContain('no se pudo leer el secreto de origen');
    expect(leerDir('llamadas')).toBe('');
    expect(versiones()).toBe(1);
    sinFugas(r.salida);
  });
  it('firma corta, con salto de línea (interior o final), tabulación o carácter de control: sale 1 sin escribir y sin recortar', () => {
    for (const malo of ['abc', `${FIRMA}\n`, `${FIRMA}\n\n`, 'firma-secreta\nsegunda-linea', `${FIRMA}\t`, `${FIRMA}\r`, `${FIRMA}\u0001`]) {
      origen(malo);
      const r = correr([...DESDE(), '--aplicar']);
      expect(r.codigo, JSON.stringify(malo).slice(0, 24)).toBe(1);
      sinFugas(r.salida);
    }
    expect(escrituras()).toEqual([]);
    expect(versiones()).toBe(1);
  });
  it('un host de la baseUrl distinto de --host: sale 1 sin escribir', () => {
    const r = correr(['--tenant', 'casa-bermejo', '--host', 'otro.example.org', '--base-url', `https://${HOST}`, '--desde-secreto', PROYECTO_ORIGEN, NOMBRE_ORIGEN, '--proyecto', PROYECTO, '--aplicar']);
    expect(r.codigo).toBe(1);
    expect(escrituras()).toEqual([]);
    sinFugas(r.salida);
  });
  it('xtrace (bash -x o SHELLOPTS=xtrace): el valor no sale por la salida de error y nada se filtra', () => {
    const a = correr([...DESDE(), '--aplicar'], {}, ['-x']);
    const b = correr([...DESDE(), '--aplicar'], { SHELLOPTS: 'xtrace' });
    sinFugas(a.salida);
    sinFugas(b.salida);
  });
});

describe('agregar-entrada-novutienda.sh --desde-secreto: lo que sí hace', () => {
  it('seco: lee el origen, no escribe, y `latest` se convierte en el número que se imprime', () => {
    const r = correr(DESDE());
    expect(r.codigo).toBe(0);
    expect(r.salida).toContain('Seco: no se escribió nada');
    expect(r.salida).toContain('versión de origen 7');
    expect(escrituras()).toEqual([]);
    expect(versiones()).toBe(1);
    const o = leerDir('llamadas-origen').split('\n').filter(Boolean);
    expect(o).toHaveLength(2);
    expect(o[0]).toMatch(/^secrets versions describe latest --secret=FIRMA_ORIGEN_EJEMPLO --project=proyecto-origen-ejemplo/);
    expect(o[1]).toMatch(/^secrets versions access 7 --secret=FIRMA_ORIGEN_EJEMPLO --project=proyecto-origen-ejemplo/);
    sinFugas(r.salida);
  });
  it('una versión numérica se lee tal cual', () => {
    const r = correr(['--tenant', 'casa-bermejo', '--host', HOST, '--base-url', `https://${HOST}`, '--desde-secreto', PROYECTO_ORIGEN, `${NOMBRE_ORIGEN}:3`, '--proyecto', PROYECTO]);
    expect(r.codigo).toBe(0);
    expect(r.salida).toContain('versión de origen 3');
    expect(leerDir('llamadas-origen')).toContain('access 3 ');
    expect(leerDir('llamadas-origen')).not.toContain('latest');
  });
  it('--aplicar agrega una versión con {baseUrl, firmaSecreto} (sin bearer), conserva las demás y no deja el valor en ningún lado', () => {
    const r = correr([...DESDE(), '--aplicar']);
    expect(r.codigo).toBe(0);
    expect(versiones()).toBe(2);
    expect(JSON.parse(readFileSync(version(1), 'utf8'))).toEqual({ otro: OTRO });
    expect(JSON.parse(readFileSync(version(2), 'utf8'))).toEqual({ otro: OTRO, 'casa-bermejo': { baseUrl: `https://${HOST}`, firmaSecreto: FIRMA } });
    expect(readFileSync(version(2), 'utf8')).not.toContain('bearer');
    expect(escrituras()).toHaveLength(1);
    expect(r.salida).toContain('Versión nueva creada: 2');
    expect(r.salida).toContain('no hay archivo de entrada que borrar');
    expect(leerDir('llamadas')).not.toMatch(/disable|destroy|delete/);
    sinFugas(r.salida);
  });
  it('reemplaza la entrada del mismo comercio sin tocar las otras', () => {
    writeFileSync(version(1), JSON.stringify({ otro: OTRO, 'casa-bermejo': { baseUrl: `https://${HOST}`, firmaSecreto: 'firma-vieja-1234' } }));
    expect(correr([...DESDE(), '--aplicar']).codigo).toBe(0);
    expect(JSON.parse(readFileSync(version(2), 'utf8'))).toEqual({ otro: OTRO, 'casa-bermejo': { baseUrl: `https://${HOST}`, firmaSecreto: FIRMA } });
  });
  it('el origen usa SU configuración y ninguna otra CLOUDSDK_*; el destino, la suya', () => {
    const r = correr([...DESDE(), '--aplicar'], { CLOUDSDK_CORE_ACCOUNT: 'cuenta-ajena-ejemplo', CLOUDSDK_CORE_PROJECT: 'proyecto-ajeno-ejemplo' });
    expect(r.codigo).toBe(0);
    const eo = leerDir('entornos-origen');
    expect(eo).toContain(`CLOUDSDK_CONFIG=${join(dir, 'origen-cfg')}`);
    expect(eo).toContain('CLOUDSDK_CORE_DISABLE_FILE_LOGGING=true');
    expect(eo).not.toContain('cuenta-ajena-ejemplo');
    expect(eo).not.toContain('proyecto-ajeno-ejemplo');
    const ed = leerDir('entornos');
    expect(ed).toContain('CLOUDSDK_CONFIG=/nonexistent/gcloud');
    expect(ed).not.toContain(`CLOUDSDK_CONFIG=${join(dir, 'origen-cfg')}`);
    expect(ed).not.toContain('CLOUDSDK_CORE_ACCOUNT=');
    expect(ed).not.toContain('proyecto-ajeno-ejemplo');
    expect(leerDir('llamadas-origen')).not.toMatch(/config set/);
  });
  it('la cuenta del origen (opcional) solo viaja a la llamada de origen', () => {
    const r = correr(DESDE(), { NOVUCHAT_GCLOUD_ORIGEN_CUENTA: 'cuenta-lectora-ejemplo' });
    expect(r.codigo).toBe(0);
    expect(leerDir('entornos-origen')).toContain('CLOUDSDK_CORE_ACCOUNT=cuenta-lectora-ejemplo');
    expect(leerDir('entornos')).not.toContain('CLOUDSDK_CORE_ACCOUNT=');
  });
  it('una ENTRADA exportada en el entorno no llega a ningún gcloud', () => {
    const r = correr([...DESDE(), '--aplicar'], { ENTRADA: 'entrada-ajena-12345678' });
    expect(r.codigo).toBe(0);
    expect(leerDir('entornos')).not.toContain('entrada-ajena');
    expect(leerDir('entornos-origen')).not.toContain('entrada-ajena');
  });
});
