/** Módulo anuncios, captura del clic: lo que se guarda y lo que no (pura; sin emulador ni red). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { clicDelTurno, guardarClicDeAnuncio, VIGENCIA_CLIC_MS, type TurnoConClic } from '../../../functions/src/modulos/anuncios/alTurno.ts';
import { manifiestoDe } from '../../../functions/src/registro.ts';

const AHORA = Date.UTC(2026, 11, 30, 12);
const turno: TurnoConClic = {
  tenantId: 'anun-puro', ficha: { modulos: ['anuncios'] }, direccion: 'entrante', bloqueado: false,
  conversacionId: 'wa_59100000081', protegida: false, idMeta: 'wamid.ANUN-01', adId: '120000000000001', ahoraMs: AHORA,
};

const APAGADOS: [string, Partial<TurnoConClic>][] = [
  ['sin el módulo', { ficha: { modulos: ['crm-externo'] } }],
  ['ficha sin lista', { ficha: {} }],
  ['sin ficha', { ficha: null }],
  ['un saliente', { direccion: 'saliente' }],
  ['un contacto bloqueado', { bloqueado: true }],
  ['sin idMeta', { idMeta: undefined }],
  ['con protección de la conversación', { protegida: true }],
  ['idMeta vacío', { idMeta: '' }],
  ['sin adId', { adId: undefined }],
  ['adId corto', { adId: '1234567' }],
  ['adId con letras', { adId: '12000000000000a' }],
  ['adId larguísimo', { adId: '1'.repeat(33) }],
];

describe('NIEGA: no deja clic que guardar (la función es pura: no recibe Firestore)', () => {
  it.each(APAGADOS)('%s', (_n, cambio) => {
    expect(clicDelTurno({ ...turno, ...cambio })).toBeNull();
  });
});

describe('guardarClicDeAnuncio nunca lanza', () => {
  const clic = clicDelTurno(turno)!;
  const conCreate = (create: () => unknown) => ({ doc: () => ({ create }) }) as never;
  const FALLAS: [string, never][] = [
    ['el documento ya existe', conCreate(() => Promise.reject(Object.assign(new Error('existe'), { code: 6 })))],
    ['Firestore no responde', conCreate(() => Promise.reject(Object.assign(new Error('caído'), { code: 14 })))],
    ['un rechazo sin error', conCreate(() => Promise.reject(undefined))],
    ['create lanza en el acto', conCreate(() => { throw new Error('falla sembrada'); })],
    ['doc lanza en el acto', { doc: () => { throw new Error('falla sembrada'); } } as never],
  ];
  it.each(FALLAS)('%s', async (_n, db) => {
    await expect(guardarClicDeAnuncio(db, 'anun-puro', clic)).resolves.toBeUndefined();
  });
});

describe('el documento del clic', () => {
  it('lleva exactamente los campos del plan y vence a los 15 días', () => {
    const { documento } = clicDelTurno({ ...turno, campanaId: 'camp-1' })!;
    expect(Object.keys(documento).sort()).toEqual(['adId', 'campanaId', 'conversacionId', 'hora', 'vence']);
    const ms = (k: string) => (documento[k] as { toMillis(): number }).toMillis();
    expect(ms('hora')).toBe(AHORA);
    expect(ms('vence') - ms('hora')).toBe(VIGENCIA_CLIC_MS);
    expect(VIGENCIA_CLIC_MS).toBe(15 * 86_400_000);
  });
  it('NIEGA: aunque le lleguen texto, nombre o teléfono de más, no se copian', () => {
    const conExtras = { ...turno, texto: 'texto del cliente', nombreContacto: 'Persona', telefono: '59100000081' } as TurnoConClic;
    const s = JSON.stringify(clicDelTurno(conExtras)!.documento);
    expect(s).not.toContain('texto del cliente');
    expect(s).not.toContain('Persona');
    expect(Object.keys(clicDelTurno(conExtras)!.documento)).not.toContain('telefono');
  });
  it('el mismo idMeta cae en el mismo documento (sha256), otro idMeta en otro', () => {
    expect(clicDelTurno(turno)!.id).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(clicDelTurno(turno)), 'el idMeta no queda en claro').not.toContain('wamid');
    expect(clicDelTurno({ ...turno, ahoraMs: AHORA + 60_000 })!.id).toBe(clicDelTurno(turno)!.id);
    expect(clicDelTurno({ ...turno, idMeta: 'wamid.ANUN-02' })!.id).not.toBe(clicDelTurno(turno)!.id);
  });
});

describe('manifiesto e índice de vencimiento', () => {
  it('sin dependencias, sin Functions, sin pestañas y 0 mensajes', () => {
    expect(manifiestoDe('anuncios')).toMatchObject({ dependeDe: [], functions: [], pestanas: [], mensajes: 0 });
  });
  it('`vence` de clicsDeAnuncio tiene TTL una sola vez, sin apagar sus índices', () => {
    const { fieldOverrides } = JSON.parse(readFileSync(new URL('../../../firestore.indexes.json', import.meta.url), 'utf8')) as
      { fieldOverrides: { collectionGroup: string; fieldPath: string; ttl?: boolean; indexes: unknown[] }[] };
    const o = fieldOverrides.filter((x) => x.collectionGroup === 'clicsDeAnuncio');
    expect(o).toHaveLength(1);
    expect(o[0]).toMatchObject({ fieldPath: 'vence', ttl: true });
    expect(o[0]!.indexes.length).toBeGreaterThan(0);
  });
});
