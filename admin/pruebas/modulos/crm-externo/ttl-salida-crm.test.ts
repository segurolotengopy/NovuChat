/** CRM externo: la bandeja `salidaCrm` vence a los 7 días por TTL sobre `vence` (pura; lee `firestore.indexes.json` real). */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { VIGENCIA_SALIDA_MS } from '../../../functions/src/modulos/crm-externo/contrato.ts';

interface Reemplazo { collectionGroup: string; fieldPath: string; ttl?: boolean; indexes: unknown[] }
const aqui = dirname(fileURLToPath(import.meta.url));
const { fieldOverrides } = JSON.parse(
  readFileSync(join(aqui, '..', '..', '..', 'firestore.indexes.json'), 'utf8'),
) as { fieldOverrides: Reemplazo[] };

describe('TTL de salidaCrm', () => {
  it('`vence` aparece una sola vez, con ttl: true', () => {
    const o = fieldOverrides.filter((x) => x.collectionGroup === 'salidaCrm' && x.fieldPath === 'vence');
    expect(o).toHaveLength(1);
    expect(o[0]?.ttl).toBe(true);
  });
  it('NIEGA: ningún otro campo de salidaCrm tiene TTL, y el índice de `vence` no queda apagado', () => {
    expect(fieldOverrides.filter((x) => x.collectionGroup === 'salidaCrm' && x.fieldPath !== 'vence' && x.ttl)).toEqual([]);
    expect(fieldOverrides.find((x) => x.collectionGroup === 'salidaCrm')?.indexes.length ?? 0).toBeGreaterThan(0);
  });
  it('la vigencia es de 7 días', () => {
    expect(VIGENCIA_SALIDA_MS).toBe(7 * 86_400_000);
  });
});
