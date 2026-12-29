/**
 * `scripts/nube-crm-claves.sh` con un `gcloud` FALSO (sin red ni nube): seco por omisión, el secreto nace `{}`, la
 * entrada de un comercio se agrega sin que la clave aparezca en la salida, en las llamadas ni como argumento.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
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
  *"secrets versions access"*) if [[ -f "$E/atraso" && "$(grep -c 'versions access' "$E/llamadas")" == "$(cat "$E/atraso")" ]]; then echo '{}'; else cat "$E/secreto"; fi ;;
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

function correr(args: string[], entrada = '', opciones: string[] = [], script = SCRIPT) {
  // `entornoDelEmulador` cierra CLOUDSDK_CONFIG: la carpeta falsa va por `env`, como en la salida de persona.
  const r = spawnSync('env', [`CLOUDSDK_CONFIG=${join(dir, 'gcloud')}`, 'bash', ...opciones, script, ...args], {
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

describe('nube-crm-claves.sh: el acceso «Abrir CRM»', () => {
  const TICKET = 't'.repeat(40);
  const PORTAL = 'portal_de-prueba_abcdefghijklmnop';
  const ENLACE = `https://crm.ejemplo.test/p/${PORTAL}`;
  const agregar = (tenant: string, kid: string, entrada: string, ...resto: string[]) => correr(['--agregar-acceso', tenant, '--key-id-ticket', kid, ...resto], entrada);
  const MAPA = { [K1]: CLAVE, 'acceso:comercio-a': { keyId: 'ticket-a', clave: TICKET, portal: PORTAL } };
  const poner = (m: object) => writeFileSync(join(dir, 'secreto'), JSON.stringify(m));

  it('seco no escribe ni pide la clave; aplicar la guarda sin mostrarla, y conserva las de webhook', () => {
    poner({ [K1]: CLAVE });
    expect(agregar('comercio-a', 'ticket-a', '').codigo).toBe(1);
    expect(escrituras()).toEqual([]);
    const r = agregar('comercio-a', 'ticket-a', `${TICKET}\n${ENLACE}\n`, ...APLICAR);
    expect(r.codigo, r.salida).toBe(0);
    expect(JSON.parse(leer('secreto'))).toEqual(MAPA);
    for (const s of [TICKET, PORTAL, 'crm.ejemplo.test', PROD]) expect(r.salida).not.toContain(s);
    for (const s of [TICKET, PORTAL]) expect(leer('llamadas')).not.toContain(s);
    expect(agregar('comercio-a', 'ticket-a', `${TICKET}\n${ENLACE}\n`, ...APLICAR).codigo).toBe(3);
  });
  it('agregar y quitar una clave de webhook conserva el acceso, y quitar el acceso conserva las de webhook', () => {
    poner(MAPA);
    expect(correr(['--agregar-key-id', K2, ...APLICAR], `${CLAVE}-2\n`).codigo).toBe(0);
    expect(JSON.parse(leer('secreto'))).toEqual({ ...MAPA, [K2]: `${CLAVE}-2` });
    expect(correr(['--quitar-key-id', K2, ...APLICAR]).codigo).toBe(0);
    expect(JSON.parse(leer('secreto'))).toEqual(MAPA);
    expect(correr(APLICAR).codigo).toBe(0); // «preparar» otra vez tampoco lo toca
    expect(JSON.parse(leer('secreto'))).toEqual(MAPA);
    expect(correr(['--quitar-acceso', 'comercio-a', ...APLICAR]).codigo).toBe(0);
    expect(JSON.parse(leer('secreto'))).toEqual({ [K1]: CLAVE });
  });
  it('NIEGA: clave de webhook como ticket (y al revés), datos de otro comercio, archivos cambiados de orden, formas raras', () => {
    poner(MAPA);
    const OTRO = `https://crm.ejemplo.test/p/${'q'.repeat(32)}`;
    const larga = 'w'.repeat(40);
    poner({ ...MAPA, [K2]: larga });
    for (const [kid, entrada] of [
      ['ticket-b', `${larga}\n${OTRO}\n`], ['ticket-b', `${TICKET}\n${OTRO}\n`], ['ticket-a', `${'b'.repeat(40)}\n${OTRO}\n`], [K1, `${'b'.repeat(40)}\n${OTRO}\n`],
      ['ticket-b', `${'b'.repeat(40)}\n${ENLACE}\n`], ['ticket-b', `${OTRO}\n${'b'.repeat(40)}\n`], ['ticket-b', `${'b'.repeat(40)}\n`], ['ticket-b', `corta\n${OTRO}\n`],
      ['ticket-b', `${'b'.repeat(40)}\nhttp://crm.ejemplo.test/p/${'q'.repeat(32)}\n`],
    ] as const) {
      const r = agregar('comercio-b', kid, entrada, ...APLICAR);
      expect(r.codigo, `${kid}: ${r.salida}`).toBe(2);
      expect(r.salida).not.toMatch(/b{30}|q{30}|w{30}|t{30}/);
    }
    expect(correr(['--agregar-key-id', 'clave-de-prueba-03', ...APLICAR], `${TICKET}\n`).codigo).toBe(2);
    expect(escrituras()).toEqual([]);
  });
  it('NIEGA sin tocar la nube: comercio excluido o raro, sin keyId de tickets, dos modos, sin --confirmo', () => {
    for (const args of [
      ['--agregar-acceso', 'ceami', '--key-id-ticket', 'ticket-a'], ['--agregar-acceso', 'A/B', '--key-id-ticket', 'ticket-a'], ['--agregar-acceso', 'comercio-a'],
      ['--agregar-acceso', 'comercio-a', '--key-id-ticket', 'a.b'], ['--quitar-acceso', 'comercio-a', '--key-id-ticket', 'ticket-a'],
      ['--agregar-acceso', 'comercio-a', '--quitar-acceso', 'comercio-a'], ['--agregar-acceso', 'comercio-a', '--key-id-ticket', 'ticket-a', '--aplicar'],
    ]) expect(correr(args).codigo, args.join(' ')).toBe(2);
    expect(llamadas()).toEqual([]);
  });
  it('no traza nada aunque se lo llame con `bash -x`', () => {
    poner({});
    const r = correr(['--agregar-acceso', 'comercio-a', '--key-id-ticket', 'ticket-a', ...APLICAR], `${TICKET}\n${ENLACE}\n`, ['-x']);
    expect(r.codigo, r.salida).toBe(0);
    expect(r.salida).not.toContain(TICKET);
    expect(r.salida).not.toContain(PORTAL);
  });
});

describe('cargar-accesos-crm.sh: los accesos de varios comercios en una corrida', () => {
  const LOTE = join(dirname(SCRIPT), 'cargar-accesos-crm.sh');
  const WEB = 'https://crm.ejemplo.com';
  // Las formas que genera el CRM: 64 hexadecimales y 32 caracteres.
  const claveDe = (t: string) => createHash('sha256').update(`clave ${t}`).digest('hex');
  const portalDe = (t: string) => `${t}-portal-inventado-0000000000`.slice(0, 32);
  type Comercio = { novuchat_tenant_id: string; ticket_key_id: string; ruta_clave_ticket: string; ruta_token_portal: string };

  function privado(nombre: string, texto: string, modo = 0o600): string {
    writeFileSync(join(dir, nombre), texto);
    chmodSync(join(dir, nombre), modo);
    return join(dir, nombre);
  }
  const comercio = (t: string, portal = portalDe(t)): Comercio => ({
    novuchat_tenant_id: t, ticket_key_id: `tk-${t}`,
    ruta_clave_ticket: privado(`${t}.clave`, `${claveDe(t)}\n`), ruta_token_portal: privado(`${t}.portal`, `${portal}\n`),
  });
  const mapa = (comercios: Comercio[], web = WEB) => privado('mapa.json', JSON.stringify({ url_web: web, comercios }));
  const lote = (args: string[], opciones: string[] = []) => correr(['--mapa', join(dir, 'mapa.json'), ...args], '', opciones, LOTE);
  beforeEach(() => writeFileSync(join(dir, 'secreto'), '{}'));

  it('seco: dice cuántos faltan y no escribe', () => {
    mapa([comercio('comercio-uno'), comercio('comercio-dos')]);
    const r = lote([]);
    expect(r.codigo, r.salida).toBe(1);
    expect(r.salida).toContain('2 pendiente(s)');
    expect(escrituras()).toEqual([]);
  });
  it('carga cada clave en SU comercio, admite el enlace completo, no muestra nada ni con `bash -x`, y repetirlo no escribe', () => {
    mapa([comercio('comercio-uno'), comercio('comercio-dos', `${WEB}/p/${portalDe('comercio-dos')}`)]);
    const r = lote(APLICAR, ['-x']);
    expect(r.codigo, r.salida).toBe(0);
    expect(JSON.parse(leer('secreto'))).toEqual(Object.fromEntries(['comercio-uno', 'comercio-dos'].map((t) => (
      [`acceso:${t}`, { keyId: `tk-${t}`, clave: claveDe(t), portal: portalDe(t) }]))));
    for (const t of ['comercio-uno', 'comercio-dos']) {
      for (const texto of [r.salida, leer('llamadas')]) {
        expect(texto).not.toContain(claveDe(t));
        expect(texto).not.toContain(portalDe(t));
      }
    }
    const antes = escrituras().length;
    expect(lote(APLICAR).codigo).toBe(0);
    expect(escrituras()).toHaveLength(antes);
  });
  it('`--solo` carga únicamente ese comercio, y NIEGA uno que no está en el mapa', () => {
    mapa([comercio('comercio-uno'), comercio('comercio-dos')]);
    expect(lote(['--solo', 'comercio-dos', ...APLICAR]).codigo).toBe(0);
    expect(Object.keys(JSON.parse(leer('secreto')))).toEqual(['acceso:comercio-dos']);
    expect(lote(['--solo', 'comercio-tres', ...APLICAR]).codigo).toBe(2);
  });
  it('NIEGA sin escribir: sin --confirmo, un archivo legible por otros, datos repetidos o una web sin https', () => {
    const uno = comercio('comercio-uno');
    const dos = comercio('comercio-dos');
    mapa([uno, dos]);
    expect(lote(['--aplicar']).codigo).toBe(2);
    chmodSync(dos.ruta_clave_ticket, 0o644);
    expect(lote(APLICAR).codigo).toBe(2);
    chmodSync(dos.ruta_clave_ticket, 0o600);
    mapa([uno, { ...dos, ruta_clave_ticket: uno.ruta_clave_ticket }]);
    expect(lote(APLICAR).codigo).toBe(2);
    mapa([uno, { ...dos, ruta_token_portal: uno.ruta_clave_ticket }]);
    expect(lote(APLICAR).codigo).toBe(2);
    mapa([uno], 'http://crm.ejemplo.com');
    expect(lote(APLICAR).codigo).toBe(2);
    expect(escrituras()).toEqual([]);
  });
  it('NIEGA todo el lote si un enlace es de otra web o si la clave y el enlace vienen invertidos, sin mostrarlos', () => {
    const uno = comercio('comercio-uno');
    const dos = comercio('comercio-dos', `https://otra.ejemplo.com/p/${portalDe('comercio-dos')}`);
    mapa([uno, dos]);
    expect(lote(APLICAR).codigo).toBe(2);
    mapa([{ ...uno, ruta_clave_ticket: uno.ruta_token_portal, ruta_token_portal: uno.ruta_clave_ticket }]);
    const r = lote(APLICAR);
    expect(r.codigo).toBe(2);
    expect(r.salida).toContain('invertidas');
    expect(r.salida).not.toContain(claveDe('comercio-uno'));
    expect(escrituras()).toEqual([]);
  });
  it('un lote a medias carga solo lo que falta, y un archivo sin salto final también sirve', () => {
    const uno = comercio('comercio-uno');
    const dos = comercio('comercio-dos');
    privado('comercio-dos.clave', claveDe('comercio-dos'));
    mapa([uno, dos]);
    expect(lote(['--solo', 'comercio-uno', ...APLICAR]).codigo).toBe(0);
    const r = lote(APLICAR);
    expect(r.codigo, r.salida).toBe(0);
    expect(r.salida).toContain('Hecho: 1 cargado(s)');
    expect(JSON.parse(leer('secreto'))['acceso:comercio-dos'].clave).toBe(claveDe('comercio-dos'));
    expect(lote([]).codigo).toBe(0);
  });
  it('una lectura atrasada del secreto detiene el lote: no se pisa el comercio recién cargado', () => {
    mapa([comercio('comercio-uno'), comercio('comercio-dos')]);
    writeFileSync(join(dir, 'atraso'), '5'); // la primera lectura del segundo comercio
    const r = lote(APLICAR);
    expect(r.codigo).toBe(3);
    expect(r.salida).toContain('no cuadran');
    expect(Object.keys(JSON.parse(leer('secreto')))).toEqual(['acceso:comercio-uno']);
  });
  it('un error de uso sale con 2, y un diagnóstico que falla con 3: nunca con el 1 de «pendiente»', () => {
    mapa([comercio('comercio-uno')]);
    for (const args of [['--mapa'], ['--solo', ''], ['--confirmo'], ['--otra']]) expect(lote(args).codigo).toBe(2);
    writeFileSync(join(dir, 'secreto'), 'no es json');
    expect(lote([]).codigo).toBe(3);
  });
});
