/**
 * `configurar-reinicio.mjs` — escribe `plataforma/reinicioTelefono`, la lista cerrada que lee `reiniciarTelefono`. Base en memoria, sin red.
 * Se NIEGA primero: tenants reservados o no tocados, ids raros, dirección sin https, producción sin confirmación, seco que escribe.
 * También vigila los archivos de reglas: las verificaciones y los respaldos nunca se abren a un cliente.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const m = await import('../../scripts/plataforma/configurar-reinicio.mjs') as any;
const aqui = dirname(fileURLToPath(import.meta.url));
const leer = (...r: string[]) => readFileSync(join(aqui, '..', '..', ...r), 'utf8');

const PROY = 'proyecto-ficticio-staging';
const ENV = {
  GCP_PROJECT_ID_STAGING: PROY, GCP_PROJECT_ID_PROD: 'proyecto-ficticio-prod',
  REINICIO_N8N_BASE_URL: 'https://n8n.ejemplo.invalid', REINICIO_FLUJOS_PERMITIDOS: 'tienda-uno:abc123XYZ,tienda-dos:def456UVW',
};
const BASE = ['--proyecto', PROY];
const problemas = (r: any) => { expect(r.ok, JSON.stringify(r)).toBe(false); return (r.problemas ?? []).join(' | '); };

describe('argumentos y salvaguardas', () => {
  it('NEGADO: sin proyecto, proyecto fuera de la lista blanca, opciones repetidas o desconocidas', () => {
    expect(problemas(m.analizarArgumentos([], ENV))).toContain('--proyecto');
    expect(problemas(m.analizarArgumentos(['--proyecto', 'otro-proyecto'], ENV))).toContain('lista blanca');
    expect(problemas(m.analizarArgumentos([...BASE, '--proyecto', PROY], ENV))).toContain('repetida');
    expect(problemas(m.analizarArgumentos([...BASE, '--todo'], ENV))).toContain('desconocida');
  });
  it('NEGADO: dirección sin https, con ruta o ausente', () => {
    for (const u of ['http://n8n.ejemplo.invalid', 'https://n8n.ejemplo.invalid/api', ['https://usuario:clave', 'n8n.ejemplo.invalid'].join('@'), '', undefined]) {
      expect(problemas(m.analizarArgumentos(BASE, { ...ENV, REINICIO_N8N_BASE_URL: u })), String(u)).toContain('REINICIO_N8N_BASE_URL');
    }
  });
  it('NEGADO: tenants reservados o no tocados, ids raros, pares mal formados, ids repetidos o lista ausente', () => {
    for (const lista of ['novuchat:abc123XYZ', 'demo-a:abc123XYZ', 'rroca-ruben:abc123XYZ', 'tienda-uno:corto', 'tienda-uno:abc 123XYZ', 'tienda-uno', 'tienda-uno:abc123XYZ:otro', 'tienda-uno:abc123XYZ,tienda-uno:abc123XYZ', 'A:abc123XYZ', '']) {
      expect(problemas(m.analizarArgumentos(BASE, { ...ENV, REINICIO_FLUJOS_PERMITIDOS: lista })), lista).toContain('REINICIO_FLUJOS_PERMITIDOS');
    }
    expect(problemas(m.analizarArgumentos(BASE, { ...ENV, REINICIO_FLUJOS_PERMITIDOS: undefined }))).toContain('REINICIO_FLUJOS_PERMITIDOS');
  });
  it('NEGADO: contra producción, --aplicar sin confirmación o con otra; la confirmación fuera de producción', () => {
    const prod = ['--proyecto', 'proyecto-ficticio-prod', '--aplicar'];
    expect(problemas(m.analizarArgumentos(prod, ENV))).toContain('--confirmo-produccion');
    expect(problemas(m.analizarArgumentos([...prod, '--confirmo-produccion', 'otra'], ENV))).toContain('reinicio');
    expect(m.analizarArgumentos([...prod, '--confirmo-produccion', 'reinicio'], ENV).ok).toBe(true);
    expect(problemas(m.analizarArgumentos([...BASE, '--confirmo-produccion', 'reinicio'], ENV))).toContain('solo se usa contra producción');
  });
  it('la invocación completa es válida y queda en seco por omisión', () => {
    const r = m.analizarArgumentos(BASE, ENV);
    expect(r.cfg).toMatchObject({ aplicar: false, entorno: 'staging', n8nBaseUrl: 'https://n8n.ejemplo.invalid', flujosPermitidos: { 'tienda-uno': ['abc123XYZ'], 'tienda-dos': ['def456UVW'] } });
  });
});

describe('ejecutar', () => {
  const baseEnMemoria = (inicial: Record<string, unknown> | null) => {
    let dato = inicial; let escrituras = 0;
    const ref = { get: async () => ({ data: () => dato }), set: async (d: Record<string, unknown>) => { dato = { ...d }; escrituras += 1; } };
    return { db: { doc: (r: string) => { expect(r).toBe('plataforma/reinicioTelefono'); return ref; } }, FieldValue: { serverTimestamp: () => 'ahora' }, dato: () => dato, escrituras: () => escrituras };
  };
  const cfg = (extra: Record<string, unknown> = {}) => ({ ...m.analizarArgumentos(BASE, ENV).cfg, ...extra });
  const salida = () => { const l: string[] = []; return { log: (t: string) => l.push(t), texto: () => l.join('\n') }; };

  it('el seco NO escribe y no imprime la dirección ni los ids', async () => {
    const b = baseEnMemoria(null); const s = salida();
    expect(await m.ejecutar(cfg(), { db: b.db, FieldValue: b.FieldValue, log: s.log })).toBe(1);
    expect(b.escrituras()).toBe(0);
    for (const prohibido of ['n8n.ejemplo.invalid', 'abc123XYZ', 'def456UVW']) expect(s.texto()).not.toContain(prohibido);
  });
  it('--aplicar escribe el documento completo, lo relee y una segunda corrida no cambia nada', async () => {
    const b = baseEnMemoria(null);
    expect(await m.ejecutar(cfg({ aplicar: true }), { db: b.db, FieldValue: b.FieldValue, log: () => {} })).toBe(0);
    expect(b.dato()).toMatchObject({
      n8nBaseUrl: 'https://n8n.ejemplo.invalid', flujosPermitidos: { 'tienda-uno': ['abc123XYZ'], 'tienda-dos': ['def456UVW'] }, actualizadoPor: 'configurar-reinicio',
    });
    expect(Array.isArray((b.dato() as any).excluidos)).toBe(true);
    expect(await m.ejecutar(cfg({ aplicar: true }), { db: b.db, FieldValue: b.FieldValue, log: () => {} })).toBe(0);
    expect(b.escrituras()).toBe(1);
  });
  it('el documento lleva los nombres fijos y los comercios que conservan sus espacios solo de los tenants listados', () => {
    const d = m.documentoDeConfiguracion(cfg());
    expect(d.nombresDeFlujo).toEqual({}); expect(d.soloVentaMinima).toEqual([]);
    const con = m.documentoDeConfiguracion(cfg({ flujosPermitidos: { qtaco: ['abc123XYZ'] } }));
    expect(Object.keys(con.nombresDeFlujo)).toEqual(['qtaco']); expect(con.soloVentaMinima).toEqual(['qtaco']);
  });
});

describe('las reglas de las verificaciones y de los respaldos', () => {
  it('firestore.rules: las verificaciones, cerradas a todos; el historial, solo lectura del propietario', () => {
    const f = leer('firestore.rules');
    expect(/match \/plataforma\/reinicioTelefono\/verificaciones\/\{id\} \{\s*allow read, write: if false;\s*\}/.test(f)).toBe(true);
    expect(/match \/plataforma\/reinicioTelefono\/historial\/\{id\} \{\s*allow get, list: if esPropietario\(\);\s*allow create, update, delete: if false;\s*\}/.test(f)).toBe(true);
  });
  it('storage.rules: respaldos-reinicio/** cerrado a lectura y escritura, y antes de la negación final', () => {
    const s = leer('storage.rules');
    const bloque = /match \/respaldos-reinicio\/\{resto=\*\*\} \{\s*allow read, write: if false;\s*\}/.exec(s);
    expect(bloque, 'bloque respaldos-reinicio').not.toBeNull();
    expect(s.indexOf('respaldos-reinicio/{resto=**}')).toBeLessThan(s.indexOf('match /{todo=**}'));
  });
  it('la regla de ciclo de vida borra los respaldos a los 7 días y solo ese prefijo', () => {
    const c = JSON.parse(leer('storage-ciclo-de-vida-respaldos-reinicio.json'));
    expect(c.rule).toEqual([{ action: { type: 'Delete' }, condition: { age: 7, matchesPrefix: ['respaldos-reinicio/'] } }]);
  });
});
