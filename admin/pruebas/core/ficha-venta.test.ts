/**
 * Core · sin-agente · ficha de venta (`Flujos/src/core/sin-agente/ficha-venta.js`, prefijo `fv`, Etapa 6 de la migración de un tenant de venta digital, 02/12/2026).
 * Lo genérico de la ficha por teléfono y del cuerpo de la llamada al modelo: sin módulos, sin nombres de cliente, sin leer datos. Cada comprobación lleva su prueba negada.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from './fuente-vm';

const ARCHIVO = 'Flujos/src/core/sin-agente/ficha-venta.js';
type Fn = (...a: unknown[]) => unknown;
const NOMBRES = ['fvTexto', 'fvNorm', 'fvLineaCliente', 'fvLinea', 'fvNumero', 'fvTextoAgrupado', 'fvYaVisto', 'fvRecordarIds', 'fvIdsDeFicha', 'fvBarrer', 'fvFechaLaPaz', 'fvMediaId', 'FV_ESQUEMA_RESPUESTA', 'fvCrearTenant'];
const fv = cargarFuente<Record<string, Fn & Record<string, unknown>>>([ARCHIVO], NOMBRES);
const cbLinea = cargarFuente<{ cbLinea: Fn }>(['Flujos/src/modulos/venta-digital/cobro.js'], ['cbLinea']).cbLinea;
const CODIGO = readFileSync(join(RAIZ_REPO, ARCHIVO), 'utf8');
const sinComentarios = (c: string): string => c.split('\n').map((l) => l.replace(/(^|\s)\/\/.*$/, '$1')).join('\n');

describe('core/sin-agente/ficha-venta · es core: sin módulos ni clientes', () => {
  it('no llama a funciones de ningún módulo ni de la librería de un tenant (`cb`, `vc`, `vd`, `av`, `cn`, `wl`, `ct`, `_pqr`)', () => {
    expect(sinComentarios(CODIGO)).not.toMatch(/\b(?:cb|vc|vd|av|cn|wl|ct|cm|ap|li|cw|ic)[A-Z]\w*\s*\(|\b_pqr\w*|\bCB_|\bWL_|\bCN_TENANT\b/);
  });
  it('NEGADO: el método sí delata una llamada a un módulo', () => {
    expect(`${sinComentarios(CODIGO)}\nconst x = cbLinea('a', 3);`).toMatch(/\b(?:cb|vc|vd|av|cn|wl|ct)[A-Z]\w*\s*\(/);
  });
  it('no nombra a un cliente ni trae una ciudad o un prefijo de pedido', () => {
    expect(CODIGO).not.toMatch(/walisuma|bermejo|bellido|q'?taco|rroca|\bWAL\b|santa cruz/i);
  });
});

describe('core/sin-agente/ficha-venta · fvLinea es el mismo saneo que `cbLinea` del módulo de cobro', () => {
  const CORPUS = ['  hola   mundo ', 'a<b>c&d', 'x\u0000y\u001fz\u007f', 'línea\ncon\tsalto', '', null, undefined, 123, 'a'.repeat(300), 'b '.repeat(200), '😀 emoji 😀 '.repeat(50)];
  it('mismo resultado en un corpus, con varios topes', () => {
    for (const t of CORPUS) for (const max of [0, 1, 5, 60, 120, 1500]) expect(fv['fvLinea']!(t, max), JSON.stringify([t, max]).slice(0, 80)).toBe(cbLinea(t, max));
  });
  it('NEGADO: un saneo distinto sí se delata', () => {
    expect(fv['fvLinea']!('a<b', 10)).toBe('ab');
    expect(fv['fvLinea']!('a<b', 10)).not.toBe('a<b');
  });
});

describe('core/sin-agente/ficha-venta · lo genérico', () => {
  it('fvTextoAgrupado: líneas enteras desde el final, tope 1.500, nunca una línea cortada por la mitad', () => {
    expect(fv['fvTextoAgrupado']!('uno\n\n dos \ntres')).toBe('uno\ndos\ntres');
    const largo = ['a'.repeat(800), 'b'.repeat(800), 'c'.repeat(100)].join('\n');
    expect(fv['fvTextoAgrupado']!(largo)).toBe(`${'b'.repeat(800)}\n${'c'.repeat(100)}`);
    expect((fv['fvTextoAgrupado']!('z'.repeat(2000)) as string).length).toBe(1500);
  });
  it('fvBarrer: fuera las de más de 48 h o sin hora, y el tope de 1.000 deja las más recientes', () => {
    const ahora = 10 * 24 * 3600 * 1000;
    const mapa: Record<string, { ultimoMs: number }> = { vieja: { ultimoMs: ahora - 49 * 3600 * 1000 }, sinHora: { ultimoMs: 0 }, ok: { ultimoMs: ahora - 1000 } };
    expect(Object.keys(fv['fvBarrer']!(mapa, ahora) as object)).toEqual(['ok']);
    const muchas: Record<string, { ultimoMs: number }> = {};
    for (let i = 1; i <= 1005; i++) muchas[`t${i}`] = { ultimoMs: ahora - 5000 + i };
    const queda = Object.keys(fv['fvBarrer']!(muchas, ahora) as object);
    expect(queda).toHaveLength(1000);
    expect(queda).not.toContain('t1');
    expect(queda).toContain('t1005');
  });
  it('fvYaVisto y fvRecordarIds: sin repetidos, ids de hasta 200 caracteres y los últimos 40', () => {
    const f = { ultimosIds: ['a'] } as { ultimosIds: string[] };
    fv['fvRecordarIds']!(f, ['a', 'b', '', 'c'.repeat(201)]);
    expect(f.ultimosIds).toEqual(['a', 'b']);
    expect(fv['fvYaVisto']!(f, 'b')).toBe(true);
    expect(fv['fvYaVisto']!(f, 'z')).toBe(false);
    expect(fv['fvYaVisto']!(null, 'b')).toBe(false);
    const g = { ultimosIds: [] } as { ultimosIds: string[] };
    fv['fvRecordarIds']!(g, Array.from({ length: 50 }, (_, i) => `m${i}`));
    expect(g.ultimosIds).toHaveLength(40);
    expect(g.ultimosIds[0]).toBe('m10');
  });
  it('fvFechaLaPaz pone el día de la semana en hora de La Paz (UTC-4)', () => {
    expect(fv['fvFechaLaPaz']!(Date.UTC(2026, 11, 2, 15, 5))).toBe('miércoles 02/12/2026, 11:05 (hora de La Paz, UTC-4)');
  });
  it('fvMediaId solo acepta un id de medio con la forma de Meta', () => {
    expect(fv['fvMediaId']!(' abc_12-3 ')).toBe('abc_12-3');
    for (const malo of ['abc', 'a b c d e', 'https://x.y/z', null, 12345678]) expect(fv['fvMediaId']!(malo)).toBe('');
  });
  it('FV_ESQUEMA_RESPUESTA: todos los campos son obligatorios y en este orden (un esquema sin ellos hace que el modelo omita la entrega)', () => {
    const e = fv['FV_ESQUEMA_RESPUESTA'] as unknown as { required: string[]; propertyOrdering: string[] };
    expect(e.required).toEqual(['texto', 'lineas', 'entrega', 'facturacion', 'quiereHablar']);
    expect(e.propertyOrdering).toEqual(e.required);
  });
});

describe('core/sin-agente/ficha-venta · fvCrearTenant arma el `CN_TENANT` desde datos', () => {
  const crear = (d: unknown): Record<string, unknown> => fv['fvCrearTenant']!(() => d, () => 'ficha', () => false) as Record<string, unknown>;
  it('lee la clave y el pin DEL DATO, al usarlos, y deja las funciones comunes', () => {
    const t = crear({ claveFicha: 'mi-tienda', aceptaUbicacion: true });
    expect(t['claveFicha']).toBe('mi-tienda');
    expect(t['aceptaUbicacion']).toBe(true);
    expect(t['ventanaFueraDePaisMs']).toBe(24 * 3600 * 1000);
    expect(crear({ claveFicha: 'otra', aceptaUbicacion: false })['aceptaUbicacion']).toBe(false);
    expect((t['norm'] as Fn)('Álamo  Ñ')).toBe('alamo n');
  });
  it('NEGADO: sin la clave de la ficha, con una clave rara o sin datos, FALLA en voz alta (nunca una clave por omisión)', () => {
    expect(() => crear({ aceptaUbicacion: true })['claveFicha']).toThrow(/ficha\.claveFicha/);
    expect(() => crear({ claveFicha: 'Mala Clave' })['claveFicha']).toThrow(/ficha\.claveFicha/);
    expect(() => crear({ claveFicha: '../x' })['claveFicha']).toThrow(/ficha\.claveFicha/);
    expect(() => crear(null)['claveFicha']).toThrow(/Faltan los datos de la ficha/);
  });
  it('no usa `require`, `URL`, `Buffer` ni `crypto`: corre en un contexto vacío (como el Code de n8n)', () => {
    expect(() => vm.runInNewContext(`${readFileSync(join(RAIZ_REPO, ARCHIVO), 'utf8')}\nfvNorm('x')`, Object.create(null))).not.toThrow();
  });
});
