/**
 * Todo script de `admin/scripts/**` (plataforma, datos, modulos...) que RECORRE `collection('tenants')`
 * importa `comercios-no-tocados.mjs` y se salta esa lista (cierra el seguimiento del 29/11/2026: los
 * rroca-* están dados de baja y ningún barrido de «todos los comercios» los toca). Una excepción se declara
 * aquí con su porqué; la lista solo se achica.
 * Límite conocido: la prueba mira que el script IMPORTE la lista (la cobertura del filtro la revisa el PR).
 */
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RAIZ } from './frontera.ts';
import { entornoDelEmulador } from '../core/entorno-del-hijo.ts';

const CARPETAS = ['admin/scripts'];
const RECORRE = /collection\(\s*['"`]tenants['"`]\s*\)/;
const IMPORTA = /^\s*import\s[^;]*comercios-no-tocados\.mjs['"]/m;

const EXCEPCIONES: Record<string, string> = {
  'admin/scripts/modulos/verificar-todas-con-modulos.mjs': 'SOLO lectura (un seco que no admite --aplicar) y la frontera no deja a un script de core importar de plataforma; un comercio dado de baja que aparezca en el informe no se toca',
  'admin/scripts/plataforma/verificar-reglas-staging.mjs': 'limpia las fichas de PRUEBA que él mismo creó en el proyecto de staging (solo las marcadas); no recorre comercios reales',
};

function listar(raiz: string, carpetas: string[]): string[] {
  const salida: string[] = [];
  const ir = (rel: string) => {
    for (const e of readdirSync(join(raiz, rel), { withFileTypes: true })) {
      const r = `${rel}/${e.name}`;
      if (e.isDirectory()) ir(r);
      else if (/\.(mjs|js|ts)$/.test(e.name)) salida.push(r);
    }
  };
  for (const c of carpetas) { try { ir(c); } catch { /* carpeta ausente */ } }
  return salida.sort();
}

/** Los scripts que recorren tenants sin importar la lista y sin excepción declarada. */
function sinGuardia(raiz: string): string[] {
  return listar(raiz, CARPETAS).filter((f) => {
    const t = readFileSync(join(raiz, f), 'utf8');
    return RECORRE.test(t) && !IMPORTA.test(t) && !(f in EXCEPCIONES);
  });
}

describe('scripts que recorren tenants se saltan COMERCIOS_NO_TOCADOS', () => {
  it("cada script que recorre collection('tenants') importa la lista", () => {
    expect(sinGuardia(RAIZ)).toEqual([]);
  });

  it('el recorrido ve los scripts de las dos carpetas (no pasa en vacío)', () => {
    const con = listar(RAIZ, CARPETAS).filter((f) => RECORRE.test(readFileSync(join(RAIZ, f), 'utf8')));
    expect(con.length).toBeGreaterThanOrEqual(10);
    expect(con).toContain('admin/scripts/plataforma/migrar-ejes.mjs');
    expect(con).toContain('admin/scripts/datos/qtaco/cargar-info-promociones.mjs');
    expect(con).toContain('admin/scripts/modulos/agenda/contar-agendas.mjs');
    expect(con).toContain('admin/scripts/modulos/productos/contar-catalogo.mjs');
  });

  it('cada excepción sigue siendo necesaria (la lista solo se achica)', () => {
    const sobran = Object.keys(EXCEPCIONES).filter((f) => {
      try { return !RECORRE.test(readFileSync(join(RAIZ, f), 'utf8')); } catch { return true; }
    });
    expect(sobran).toEqual([]);
  });

  it('NEGADO: un script falso que recorre tenants sin importar la lista hace fallar la prueba', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'guardia-'));
    try {
      mkdirSync(join(tmp, 'admin/scripts/plataforma'), { recursive: true });
      mkdirSync(join(tmp, 'admin/scripts/datos/x'), { recursive: true });
      writeFileSync(join(tmp, 'admin/scripts/plataforma/falso.mjs'), "const s = await db.collection('tenants').get();\nfor (const d of s.docs) console.log(d.id);\n");
      writeFileSync(join(tmp, 'admin/scripts/datos/x/falso2.mjs'), 'const s = await db.collection("tenants").select("a").get();\n');
      writeFileSync(join(tmp, 'admin/scripts/plataforma/bueno.mjs'), "import { COMERCIOS_NO_TOCADOS } from './comercios-no-tocados.mjs';\nawait db.collection('tenants').get();\n");
      writeFileSync(join(tmp, 'admin/scripts/plataforma/sin-recorrer.mjs'), "await db.doc('tenants/x').get();\n");
      expect(sinGuardia(tmp)).toEqual(['admin/scripts/datos/x/falso2.mjs', 'admin/scripts/plataforma/falso.mjs']);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('un tenant dado de baja falla cerrado: el reseteo ya no lo nombra y las listas de relleno y vaciado no lo aceptan', async () => {
    const r = await import('../../scripts/plataforma/resetear-telefono-prueba.mjs') as unknown as { FLUJO_DE_TENANT: Record<string, string> };
    const q = await import('../../scripts/plataforma/relleno-crm-historico.mjs') as unknown as { TENANTS: string[]; TENANTS_RELLENO: string[] };
    for (const t of ['rroca-ruben', 'rroca-antonio', 'rroca-evy', 'rroca-emma']) {
      expect(Object.keys(r.FLUJO_DE_TENANT), t).not.toContain(t);
      expect(q.TENANTS, t).not.toContain(t);
      expect(q.TENANTS_RELLENO, t).not.toContain(t);
    }
  });

  it('NEGADO: con --tenant explícito de un comercio no tocado, los scripts se niegan antes de leer o escribir nada', () => {
    const casos: string[][] = [
      ['admin/scripts/plataforma/completar-flujos.mjs', '--proyecto', 'x', '--tenant', 'rroca-antonio'],
      ['admin/scripts/plataforma/fijar-titular.mjs', '--proyecto', 'x', '--operador', 'operador@ejemplo.com', '--tenant', 'rroca-ruben', '--uid', 'ABCDEF123'],
      ['admin/scripts/plataforma/migrar-modulos.mjs', '--proyecto', 'x', '--tenant', 'rroca-emma'],
      ['admin/scripts/plataforma/rellenar-terminos-producto.mjs', '--proyecto', 'x', '--tenant', 'rroca-evy'],
      ['admin/scripts/modulos/agenda/contar-agendas.mjs', '--proyecto', 'x', '--tenant', 'rroca-evy', '--aplicar'],
      ['admin/scripts/modulos/productos/contar-catalogo.mjs', '--proyecto', 'x', '--tenant', 'rroca-evy', '--aplicar'],
    ];
    for (const [script, ...args] of casos) {
      const r = spawnSync(process.execPath, [join(RAIZ, script), ...args], { encoding: 'utf8', env: entornoDelEmulador(process.env.FIRESTORE_EMULATOR_HOST), timeout: 60000 });
      expect(r.status, `${script}: ${r.stderr}`).not.toBe(0);
      expect(r.stderr, script).toContain('COMERCIOS_NO_TOCADOS');
    }
  }, 120000);
});
