/** La pasada horaria de editores con lo que `ganchos.ts` le cuelga: el orden y el aislamiento de fallos. */
import { describe, expect, it } from 'vitest';

process.env['FIRESTORE_EMULATOR_HOST'] ??= `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = 'demo-novuchat-pruebas';
const { crearReconciliarEditoresCrm } = await import('../../../functions/src/modulos/crm/editoresCrm.ts');

const correr = (e: Parameters<typeof crearReconciliarEditoresCrm>[0]) =>
  (crearReconciliarEditoresCrm(e) as unknown as { run: (x: unknown) => Promise<void> }).run({});

describe('la pasada horaria', () => {
  it('los editores van primero y un fallo de lo que sigue no la hace fallar', async () => {
    const orden: string[] = [];
    await correr({ editores: async () => { orden.push('editores'); }, despues: async () => { orden.push('replica'); throw new Error('boom'); } });
    expect(orden).toEqual(['editores', 'replica']);
  });
  it('sin nada colgado, solo los editores', async () => {
    const orden: string[] = [];
    await correr({ editores: async () => { orden.push('editores'); } });
    expect(orden).toEqual(['editores']);
  });
});
