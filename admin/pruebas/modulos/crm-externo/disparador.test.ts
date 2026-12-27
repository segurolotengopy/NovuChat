/** CRM externo, PR 1b: el disparador, la reserva y la exclusión. Contra el emulador. */
import { IP_PUBLICA } from './direccion-de-ejemplo.ts';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

process.env['FIRESTORE_EMULATOR_HOST'] = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = 'demo-novuchat-pruebas';
// `index.ts` inicializa la app por sí mismo (con GCLOUD_PROJECT): se importa primero.
const indice = await import('../../../functions/src/index.ts') as unknown as Record<string, { __endpoint: any }>;
const { getFirestore, Timestamp } = await import('firebase-admin/firestore');
const { procesarEventoCrm } = await import('../../../functions/src/modulos/crm-externo/emisor.ts');
const { crearFetchFijado } = await import('../../../functions/src/modulos/crm-externo/envio.ts');
const db = getFirestore();

const T = 'disparador-a';
const KEY = 'clave-de-prueba-03';
const TEL = '59100000055';
const AHORA = Date.UTC(2026, 11, 26, 15);
const ref = () => db.doc(`tenants/${T}/salidaCrm/ev`);
const estado = async () => (await ref().get()).data() ?? {};
const deps = (f: typeof fetch, extra: Record<string, unknown> = {}) => ({
  db, tenantId: T, eventId: 'ev', ahoraMs: AHORA + 1000, fetch: f, resolverDns: async () => [IP_PUBLICA],
  secretoDe: () => 'clave-inventada-de-prueba', ...extra,
});

async function borrar() {
  await db.recursiveDelete(db.doc(`tenants/${T}`));
  await db.doc(`crmClaves/${KEY}`).delete();
  await db.doc('plataforma/crmExterno').delete();
}
beforeEach(async () => {
  await borrar();
  await db.doc(`tenants/${T}/crmExterno/destino`).set({ keyId: KEY, alias: 'crm01', activo: true });
  await db.doc(`crmClaves/${KEY}`).set({ tenantId: T });
  await db.doc('plataforma/crmExterno').set({ urlBase: 'https://crm.ejemplo.test' });
  await ref().set({ tipo: 'contact.seen', ocurridoEn: Timestamp.fromMillis(AHORA), telefono: TEL });
});
afterAll(borrar);

describe('el disparador desplegado', () => {
  it('es onDocumentCreated, sin reintento de la plataforma, con el secreto único', () => {
    const e = indice['emitirEventoCrm']!.__endpoint;
    expect(e.eventTrigger.eventType).toBe('google.cloud.firestore.document.v1.created');
    expect(e.eventTrigger.retry).toBe(false);
    expect(e.secretEnvironmentVariables).toEqual([{ key: 'CRM_SALIDA_CLAVES' }]);
    expect(indice['reconciliarEditoresCrm']!.__endpoint.secretEnvironmentVariables).toEqual([{ key: 'CRM_SALIDA_CLAVES' }]);
  });
});

describe('reserva, exclusión y conexión', () => {
  it('dos entregas a la vez envían una sola', async () => {
    const f = vi.fn(async () => new Response('{}', { status: 202 }));
    await Promise.all([procesarEventoCrm(deps(f as never)), procesarEventoCrm(deps(f as never))]);
    expect(f).toHaveBeenCalledTimes(1);
    expect(await estado()).toMatchObject({ estado: 'enviado' });
    expect((await estado())['porReintentar']).toBeUndefined();
  });
  it('un fallo recuperable deja `porReintentar` y libera la reserva', async () => {
    await expect(procesarEventoCrm(deps((async () => new Response('', { status: 503 })) as typeof fetch))).rejects.toThrow();
    const e = await estado();
    expect(e['porReintentar']).toBe(true);
    expect(e['reservadoHasta']).toBeUndefined();
  });
  it('un teléfono de prueba queda `excluido` sin envío', async () => {
    await db.doc(`tenants/${T}/crmExterno/destino`).update({ telefonosExcluidos: [TEL] });
    const f = vi.fn();
    await procesarEventoCrm(deps(f as never));
    expect(f).not.toHaveBeenCalled();
    expect(await estado()).toMatchObject({ estado: 'excluido' });
  });
  it('un DNS que cambia al conectar queda rechazado, sin reintento', async () => {
    let n = 0;
    const resolver = async () => (++n === 1 ? [IP_PUBLICA] : ['10.0.0.9']);
    await procesarEventoCrm(deps(crearFetchFijado(resolver), { resolverDns: resolver }));
    expect(n).toBe(2);
    expect(await estado()).toMatchObject({ estado: 'rechazado', motivo: 'destino_privado' });
  });
});
