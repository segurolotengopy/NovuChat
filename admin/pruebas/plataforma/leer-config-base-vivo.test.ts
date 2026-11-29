/**
 * `scripts/leer-config-base-vivo.mjs`: SOLO LECTURA de `enlaceCatalogo` en el nodo «Config base» del flujo VIVO (n8n falso, sin red).
 * Se niega primero: clave fuera de la lista, URL esperada mal formada, flujo sin el nodo, sin la clave, clave vacía, sin https, con barra final,
 * distinta de la esperada; y que no haya forma de escribir ni de imprimir otra cosa del nodo.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const mod = await import('../../../scripts/leer-config-base-vivo.mjs') as unknown as {
  CLAVES_PERMITIDAS: string[];
  ejecutar: (o: { env: string; clave: string; esperado?: string }, d: { log: (t: string) => void; buscar: typeof fetch }) => Promise<number>;
};

const ESPERADA = 'https://tienda.ejemplo.test/productos';
let dir: string; let envFile: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'config-base-vivo-'));
  envFile = join(dir, '.env.falso');
  writeFileSync(envFile, 'N8N_BASE_URL=https://n8n.ejemplo.test\nN8N_API_KEY=clave-falsa-de-prueba\nN8N_WORKFLOW_ID=flujo-1\n');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function flujo(asignaciones: Array<{ name: string; value: unknown }> | null) {
  return { name: 'Flujo falso', nodes: asignaciones === null ? [{ name: 'Otro nodo', parameters: {} }] : [{ name: 'Config base', parameters: { assignments: { assignments: asignaciones }, secreto: 'NO-DEBE-SALIR' } }] };
}
async function correr(vivo: unknown, extra: { clave?: string; esperado?: string } = {}) {
  const pedidos: Array<{ url: string; metodo: string }> = [];
  const buscar = (async (url: string, init?: { method?: string }) => {
    pedidos.push({ url: String(url), metodo: init?.method ?? 'GET' });
    return { ok: true, status: 200, json: async () => vivo };
  }) as unknown as typeof fetch;
  const salida: string[] = [];
  const codigo = await mod.ejecutar({ env: envFile, clave: extra.clave ?? 'enlaceCatalogo', esperado: extra.esperado }, { log: (t) => salida.push(t), buscar });
  return { codigo, salida: salida.join('\n'), pedidos };
}

describe('leer-config-base-vivo.mjs', () => {
  it('la lista cerrada tiene EXACTAMENTE enlaceCatalogo', () => { expect(mod.CLAVES_PERMITIDAS).toEqual(['enlaceCatalogo']); });

  it('valor correcto: sale 0, imprime longitud y las tres comprobaciones, hace UN solo GET y nada más del nodo', async () => {
    const r = await correr(flujo([{ name: 'enlaceCatalogo', value: ESPERADA }, { name: 'otra', value: 'x' }]), { esperado: ESPERADA });
    expect(r.codigo, r.salida).toBe(0);
    expect(r.salida).toContain(`longitud: ${ESPERADA.length}`);
    expect(r.salida).toContain('✔ empieza por https://');
    expect(r.salida).toContain('✔ no termina en barra');
    expect(r.salida).toContain('✔ es EXACTAMENTE la URL esperada');
    expect(r.pedidos).toEqual([{ url: 'https://n8n.ejemplo.test/api/v1/workflows/flujo-1', metodo: 'GET' }]);
    for (const t of ['NO-DEBE-SALIR', 'clave-falsa-de-prueba', 'flujo-1', 'otra']) expect(r.salida).not.toContain(t);
  });

  it('NEGANDO: vacía, ausente, sin nodo → 1, y lo dice', async () => {
    const vacia = await correr(flujo([{ name: 'enlaceCatalogo', value: '' }]));
    expect(vacia.codigo).toBe(1); expect(vacia.salida).toContain('VACÍA'); expect(vacia.salida).toContain('longitud 0');
    const ausente = await correr(flujo([{ name: 'otra', value: 'x' }]));
    expect(ausente.codigo).toBe(1); expect(ausente.salida).toContain('no está en');
    const sinNodo = await correr(flujo(null));
    expect(sinNodo.codigo).toBe(1); expect(sinNodo.salida).toContain('no tiene el nodo');
  });

  it('NEGANDO: barra final, sin https o distinta de la esperada → 1 con la comprobación marcada', async () => {
    const barra = await correr(flujo([{ name: 'enlaceCatalogo', value: `${ESPERADA}/` }]), { esperado: ESPERADA });
    expect(barra.codigo).toBe(1); expect(barra.salida).toContain('✗ no termina en barra'); expect(barra.salida).toContain('✗ es EXACTAMENTE');
    const http = await correr(flujo([{ name: 'enlaceCatalogo', value: 'http://tienda.ejemplo.test/productos' }]));
    expect(http.codigo).toBe(1); expect(http.salida).toContain('✗ empieza por https://');
    const otra = await correr(flujo([{ name: 'enlaceCatalogo', value: 'https://otra.ejemplo.test/productos' }]), { esperado: ESPERADA });
    expect(otra.codigo).toBe(1);
  });

  it('NEGANDO: clave fuera de la lista o --esperado mal formado → 2 y no se llama a n8n', async () => {
    for (const clave of ['catalogoUrl', 'N8N_API_KEY', '__proto__', 'EnlaceCatalogo']) {
      const r = await correr(flujo([{ name: clave, value: 'secreto' }]), { clave });
      expect(r.codigo, clave).toBe(2); expect(r.pedidos, clave).toHaveLength(0); expect(r.salida).not.toContain('secreto');
    }
    for (const esperado of ['http://x.test/a', 'https://x.test/a b', 'x']) {
      const r = await correr(flujo([{ name: 'enlaceCatalogo', value: ESPERADA }]), { esperado });
      expect(r.codigo, esperado).toBe(2); expect(r.pedidos).toHaveLength(0);
    }
  });

  it('NEGANDO: el archivo no tiene forma de escribir (ni método distinto de GET ni escritura de archivos)', () => {
    const texto = readFileSync(join(RAIZ, 'scripts', 'leer-config-base-vivo.mjs'), 'utf8');
    const codigo = texto.split('\n').filter((l) => !/^\s*(\*|\/\/|\/\*)/.test(l)).join('\n');
    expect(codigo).not.toMatch(/method\s*:|writeFile|appendFile|unlink|rename|\bPOST\b|\bPUT\b|\bPATCH\b|\bDELETE\b/);
  });
});
