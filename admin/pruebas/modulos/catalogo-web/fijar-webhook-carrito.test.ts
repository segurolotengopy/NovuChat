/**
 * `fijarWebhookCarrito` (functions/src/modulos/catalogo-web/catalogoWeb.ts), LA CALLABLE REAL, contra el emulador.
 *
 * El destino que registra recibe una cabecera con el secreto del número: solo lo fija el propietario de NovuChat, y
 * con sesión de Google (T-19), igual que el resto de sus acciones y que `esPropietario()` en las reglas. Hasta el
 * 01/01/2027 bastaba el permiso `p`, con cualquier proveedor. Se prueba NEGANDO: lo rechazado no toca la ruta.
 */
import { beforeEach, describe, expect, it } from 'vitest';

const PROYECTO = 'demo-novuchat-pruebas';
process.env['FIRESTORE_EMULATOR_HOST'] = `127.0.0.1:${process.env['FIRESTORE_EMULATOR_PORT'] ?? '8231'}`;
process.env['GCLOUD_PROJECT'] = PROYECTO;

const { fijarWebhookCarrito } = await import('../../../functions/src/index.ts');
const { getFirestore } = await import('firebase-admin/firestore');
const db = getFirestore();

const T = 'webhook-carrito';
const NUMERO = '999000111222';
const RUTA = db.doc(`rutasWhatsApp/${NUMERO}`);
const ANTES = 'https://n8n.example.com/webhook/anterior';
const NUEVA = 'https://n8n.example.com/webhook/nueva';

const token = (nc: object, proveedor?: string) => ({
  nc, email_verified: true, ...(proveedor ? { firebase: { sign_in_provider: proveedor } } : {}),
});
const PROPIETARIO = { uid: 'prop-w', token: token({ p: true }, 'google.com') };

type Peticion = Parameters<typeof fijarWebhookCarrito.run>[0];
const llamar = (data: Record<string, unknown>, auth: object | null = PROPIETARIO) =>
  fijarWebhookCarrito.run({ data, auth, rawRequest: {} } as unknown as Peticion);
const ruta = async () => (await RUTA.get()).data();

beforeEach(() => RUTA.set({ tenantId: T, webhookCarrito: ANTES }));

describe('fijarWebhookCarrito: quién puede', () => {
  const negados: [string, object | null, string][] = [
    ['sin sesión', null, 'unauthenticated'],
    ['permiso de propietario con CONTRASEÑA', { uid: 'x', token: token({ p: true }, 'password') }, 'permission-denied'],
    ['permiso de propietario con un proveedor desconocido', { uid: 'x', token: token({ p: true }, 'custom') }, 'permission-denied'],
    ['permiso de propietario sin proveedor en el token', { uid: 'x', token: token({ p: true }) }, 'permission-denied'],
    ['Google sin el permiso de propietario', { uid: 'x', token: token({}, 'google.com') }, 'permission-denied'],
    ['administrador del comercio', { uid: 'x', token: token({ t: { [T]: 'admin' } }, 'password') }, 'permission-denied'],
  ];
  for (const [quien, auth, codigo] of negados) {
    it(`NEGADO: ${quien}; ni cambiarlo ni quitarlo`, async () => {
      for (const url of [NUEVA, '']) {
        await expect(llamar({ phoneNumberId: NUMERO, url }, auth)).rejects.toMatchObject({ code: codigo });
      }
      expect(await ruta()).toEqual({ tenantId: T, webhookCarrito: ANTES });
    });
  }

  it('el propietario con Google lo cambia y lo quita, sin tocar el resto de la ruta', async () => {
    await expect(llamar({ phoneNumberId: NUMERO, url: NUEVA })).resolves.toEqual({ ok: true });
    expect(await ruta()).toEqual({ tenantId: T, webhookCarrito: NUEVA });
    await expect(llamar({ phoneNumberId: NUMERO, url: '' })).resolves.toEqual({ ok: true });
    expect(await ruta()).toEqual({ tenantId: T });
  });

  it('NEGADO también al propietario: un destino que no es https público, o un número sin asignar', async () => {
    for (const url of ['http://n8n.example.com/webhook/x', 'https://localhost/webhook/x', 'https://10.0.0.5/webhook/x']) {
      await expect(llamar({ phoneNumberId: NUMERO, url }), url).rejects.toMatchObject({ code: 'invalid-argument' });
    }
    await expect(llamar({ phoneNumberId: '999000111333', url: NUEVA })).rejects.toMatchObject({ code: 'not-found' });
    expect(await ruta()).toEqual({ tenantId: T, webhookCarrito: ANTES });
  });
});
