/**
 * `scripts/preparar-staging.sh crm-salida`: el prefijo `CRM_SALIDA_` y el secreto `CRM_SALIDA_CLAVES` (`{}`), con un
 * `gcloud` y un `gh` FALSOS (sin red ni nube). Calcado de `plataforma/preparar-staging-reinicio.test.ts`.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { entornoDelEmulador } from '../../core/entorno-del-hijo.ts';

const AQUI = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(AQUI, '..', '..', '..', '..', 'scripts', 'preparar-staging.sh');
const STAGING = 'prueba-stg-rn1';
const NUMERO = '987654321';
const VIEJA =
  `resource.name.startsWith("projects/${NUMERO}/secrets/INGESTA_") || resource.name.startsWith("projects/${NUMERO}/secrets/GEMINI_API_KEY") || resource.name.startsWith("projects/${NUMERO}/secrets/COBRADOR_") || resource.name.startsWith("projects/${NUMERO}/secrets/SALIDA_PERSONA_") || resource.name.startsWith("projects/${NUMERO}/secrets/ALERTAS_")`;
const CLAUSULA = `resource.name.startsWith("projects/${NUMERO}/secrets/CRM_SALIDA_")`;

const GCLOUD_FALSO = `#!/usr/bin/env bash
E="$FAKE_DIR"
c="$*"
printf '%s\\n' "$c" >> "$E/llamadas"
case "$c" in
  *"projects describe"*) echo "${NUMERO}" ;;
  *"projects get-iam-policy"*) cat "$E/proyecto.json" ;;
  *"projects set-iam-policy"*) for a in "$@"; do f="$a"; done; cp "$f" "$E/proyecto.json"; cat "$f" ;;
  *"remove-iam-policy-binding"*|*"add-iam-policy-binding"*) echo "{\\"bindings\\":[{\\"members\\":[\\"POLITICA_IMPRESA ${NUMERO}\\"]}]}" ;;
  *"secrets describe"*) n="\${c#*secrets describe }"; n="\${n%% *}"; [[ -f "$E/secreto-$n" ]] || exit 1 ;;
  *"secrets create"*) n="\${c#*secrets create }"; n="\${n%% *}"; cat > "$E/secreto-$n" ;;
  *) : ;;
esac
`;
const GH_FALSO = `#!/usr/bin/env bash
case "$*" in
  *"--jq .id"*) echo 1111 ;;
  *"owner.id"*) echo 2222 ;;
  *) echo "ejemplo" ;;
esac
`;

let dir: string;
const leer = (n: string): string => { try { return readFileSync(join(dir, n), 'utf8'); } catch { return ''; } };
const llamadas = () => leer('llamadas').split('\n').filter(Boolean);
const escrituras = () => llamadas().filter((l) => /set-iam-policy|secrets create/.test(l));
const expresion = (): string =>
  JSON.parse(leer('proyecto.json')).bindings.find((b: { condition?: unknown }) => b.condition).condition.expression;
function politica(expr: string | null) {
  const m = `serviceAccount:sa-deploy-staging@${STAGING}.iam.gserviceaccount.com`;
  writeFileSync(join(dir, 'proyecto.json'), JSON.stringify({
    etag: 'BwXXXX', version: 3,
    bindings: expr === null ? [{ role: 'roles/run.admin', members: [m] }] : [
      { role: 'roles/run.admin', members: [m] },
      { role: `projects/${STAGING}/roles/desplegadorSecretos`, members: [m], condition: { title: 'secretos-de-las-functions', expression: expr } },
    ],
  }));
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'preparar-staging-crm-'));
  const bin = join(dir, 'bin');
  mkdirSync(bin); mkdirSync(join(dir, 'tmp'));
  for (const [n, t] of [['gcloud', GCLOUD_FALSO], ['gh', GH_FALSO]] as const) { writeFileSync(join(bin, n), t); chmodSync(join(bin, n), 0o755); }
  politica(VIEJA);
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function correr(fase: string, extra: string[] = []) {
  const r = spawnSync('bash', [SCRIPT, fase, '--proyecto', STAGING, ...extra], {
    encoding: 'utf8',
    env: entornoDelEmulador(undefined, { PATH: `${join(dir, 'bin')}:/usr/bin:/bin`, FAKE_DIR: dir, CLOUDSDK_CONFIG: join(dir, 'gcloud'), TMPDIR: join(dir, 'tmp'), XDG_RUNTIME_DIR: '' }),
  });
  return { codigo: r.status, salida: `${r.stdout}${r.stderr}` };
}

describe('preparar-staging.sh crm-salida', () => {
  it('seco: muestra lo que haría y NO escribe', () => {
    const r = correr('crm-salida');
    expect(r.codigo).toBe(0);
    expect(r.salida).toContain('gcloud secrets create CRM_SALIDA_CLAVES');
    expect(escrituras()).toEqual([]);
    expect(expresion()).toBe(VIEJA);
  });
  it('aplicar: prefijo exacto, secreto `{}` y acceso de sa-functions; repetir no escribe', () => {
    expect(correr('crm-salida', ['--aplicar']).codigo).toBe(0);
    expect(expresion()).toBe(`${VIEJA} || ${CLAUSULA}`);
    expect(leer('secreto-CRM_SALIDA_CLAVES')).toBe('{}');
    expect(llamadas().some((l) => /secrets add-iam-policy-binding CRM_SALIDA_CLAVES .*--member=serviceAccount:sa-functions@.*secretAccessor/.test(l))).toBe(true);
    const antes = llamadas().length;
    expect(correr('crm-salida', ['--aplicar']).codigo).toBe(0);
    expect(llamadas().slice(antes).filter((l) => /set-iam-policy|secrets create/.test(l))).toEqual([]);
  });
  it('sin el binding con condición: falla y no escribe', () => {
    politica(null);
    expect(correr('crm-salida', ['--aplicar']).codigo).toBe(1);
    expect(escrituras()).toEqual([]);
  });
  it('la fase `cuentas` arma la condición con CRM_SALIDA_', () => {
    politica(null);
    expect(correr('cuentas', ['--aplicar']).codigo).toBe(0);
    expect(llamadas().some((l) => l.includes('secrets/CRM_SALIDA_'))).toBe(true);
  });
});
