/**
 * `scripts/nube-crm-claves.sh` con un `gcloud` FALSO (sin red ni nube): seco por omisión, el secreto nace `{}`, la
 * entrada de un comercio se agrega sin que la clave aparezca en la salida, en las llamadas ni como argumento.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { entornoDelEmulador } from '../../core/entorno-del-hijo.ts';

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..', 'scripts', 'nube-crm-claves.sh');
const PROD = 'prueba-crm-prd1';
const NUMERO = '987654321';
const CLAVE = 'clave-inventada-de-webhook-0001';
const K1 = 'clave-de-prueba-01';
const K2 = 'clave-de-prueba-02';
const VIEJA = `resource.name.startsWith("projects/${NUMERO}/secrets/INGESTA_")`;

const GCLOUD_FALSO = `#!/usr/bin/env bash
E="$FAKE_DIR"
c="$*"
printf '%s\\n' "$c" >> "$E/llamadas"
case "$c" in
  *"projects describe"*) echo "${NUMERO}" ;;
  *"projects get-iam-policy"*) cat "$E/proyecto.json" ;;
  *"projects set-iam-policy"*) for a in "$@"; do f="$a"; done; cp "$f" "$E/proyecto.json" ;;
  *"secrets describe"*) [[ -f "$E/secreto" ]] || exit 1 ;;
  *"secrets create"*) cat > "$E/secreto" ;;
  *"secrets versions list"*) echo 1 ;;
  *"secrets versions access"*) cat "$E/secreto" ;;
  *"secrets versions add"*) cat > "$E/secreto" ;;
  *"secrets get-iam-policy"*) cat "$E/acceso.json" 2>/dev/null || echo '{}' ;;
  *"secrets add-iam-policy-binding"*) echo '{"bindings":[{"role":"roles/secretmanager.secretAccessor","members":["serviceAccount:sa-functions@${PROD}.iam.gserviceaccount.com"]}]}' > "$E/acceso.json" ;;
  *) exit 97 ;;
esac
`;

let dir: string;
const leer = (n: string): string => { try { return readFileSync(join(dir, n), 'utf8'); } catch { return ''; } };
const llamadas = () => leer('llamadas').split('\n').filter(Boolean);
const escrituras = () => llamadas().filter((l) => /set-iam-policy|secrets create|versions add|add-iam-policy-binding/.test(l));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'nube-crm-'));
  for (const d of ['bin', 'gcloud', 'runtime']) mkdirSync(join(dir, d));
  chmodSync(join(dir, 'runtime'), 0o700);
  writeFileSync(join(dir, 'bin', 'gcloud'), GCLOUD_FALSO);
  chmodSync(join(dir, 'bin', 'gcloud'), 0o755);
  writeFileSync(join(dir, 'gcloud', 'application_default_credentials.json'), JSON.stringify({ quota_project_id: PROD }));
  const m = [`serviceAccount:sa-deploy-prod@${PROD}.iam.gserviceaccount.com`];
  writeFileSync(join(dir, 'proyecto.json'), JSON.stringify({ etag: 'x', bindings: [
    { role: `projects/${PROD}/roles/desplegadorSecretos`, members: m, condition: { title: 'secretos-de-las-functions', expression: VIEJA } },
  ] }));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function correr(args: string[], entrada = '', opciones: string[] = []) {
  // `entornoDelEmulador` cierra CLOUDSDK_CONFIG: la carpeta falsa va por `env`, como en la salida de persona.
  const r = spawnSync('env', [`CLOUDSDK_CONFIG=${join(dir, 'gcloud')}`, 'bash', ...opciones, SCRIPT, ...args], {
    encoding: 'utf8', input: entrada,
    env: entornoDelEmulador(undefined, {
      PATH: `${join(dir, 'bin')}:/usr/bin:/bin`, FAKE_DIR: dir,
      XDG_RUNTIME_DIR: join(dir, 'runtime'), GCP_PROJECT_ID_PROD: PROD,
    }),
  });
  return { codigo: r.status, salida: `${r.stdout}${r.stderr}` };
}
const APLICAR = ['--aplicar', '--confirmo', 'produccion'];

describe('nube-crm-claves.sh', () => {
  it('seco: no escribe', () => {
    expect(correr([]).codigo).toBe(1);
    expect(escrituras()).toEqual([]);
  });
  it('NIEGA sin --confirmo, con keyId rara, con las opciones viejas o con la clave como argumento: ninguna llamada', () => {
    for (const args of [['--aplicar'], ['--agregar-key-id', 'corta'], ['--agregar-alias', 'crm01'], ['--agregar-key-id', K1, CLAVE]]) {
      expect(correr(args).codigo).toBe(2);
    }
    expect(llamadas()).toEqual([]);
  });
  it('prepara, agrega la clave de dos comercios y quita una sin mostrar la clave ni el proyecto', () => {
    expect(correr(APLICAR).codigo).toBe(0);
    expect(leer('secreto')).toBe('{}');
    expect(JSON.parse(leer('proyecto.json')).bindings[0].condition.expression).toContain('secrets/CRM_SALIDA_');
    const r = correr(['--agregar-key-id', K1, ...APLICAR], `${CLAVE}\n`);
    expect(r.codigo, r.salida).toBe(0);
    expect(JSON.parse(leer('secreto'))).toEqual({ [K1]: CLAVE });
    expect(r.salida).not.toContain(CLAVE);
    expect(r.salida).not.toContain(PROD);
    expect(leer('llamadas')).not.toContain(CLAVE);
    expect(correr(['--agregar-key-id', K1, ...APLICAR], `${CLAVE}x\n`).codigo).toBe(3);
    expect(correr(['--agregar-key-id', K2, ...APLICAR], `${CLAVE}\n`).codigo).toBe(2);
    expect(correr(['--agregar-key-id', K2, ...APLICAR], 'corta\n').codigo).toBe(2);
    expect(correr(['--agregar-key-id', K2, ...APLICAR], `${CLAVE}-2\n`).codigo).toBe(0);
    expect(JSON.parse(leer('secreto'))).toEqual({ [K1]: CLAVE, [K2]: `${CLAVE}-2` });
    expect(correr(['--quitar-key-id', K1, ...APLICAR]).codigo).toBe(0);
    expect(JSON.parse(leer('secreto'))).toEqual({ [K2]: `${CLAVE}-2` });
  });
  it('no traza la clave aunque se lo llame con `bash -x`', () => {
    expect(correr(APLICAR).codigo).toBe(0);
    const r = correr(['--agregar-key-id', K1, ...APLICAR], `${CLAVE}\n`, ['-x']);
    expect(r.codigo, r.salida).toBe(0);
    expect(r.salida).not.toContain(CLAVE);
  });
  it('NIEGA una clave igual a la keyId, sin mostrarla', () => {
    expect(correr(APLICAR).codigo).toBe(0);
    const r = correr(['--agregar-key-id', K1, ...APLICAR], `${K1}\n`);
    expect(r.codigo).toBe(2);
    expect(r.salida).not.toContain(K1);
    expect(r.salida).toContain('igual a la keyId');
    expect(leer('secreto')).toBe('{}');
  });
});
