/**
 * NADIE CAMBIA SU PROPIO ROL. Pura: se vigila que el rechazo ocurra ANTES de leer el titular, escribir la ficha,
 * asignar el rol o auditar. La versión con emuladores está en titular-protegido.test.ts.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const tocados = vi.hoisted(() => ({
  db: vi.fn(), asignarRol: vi.fn(), auditar: vi.fn(), titularDe: vi.fn(), set: vi.fn(), getUserByEmail: vi.fn(), getUser: vi.fn(),
}));

vi.mock('../../functions/src/central/titular.ts', async (orig) => ({
  ...(await orig<typeof import('../../functions/src/central/titular.ts')>()),
  titularDe: tocados.titularDe,
}));
vi.mock('../../functions/src/central/comunes.ts', async (orig) => ({
  ...(await orig<typeof import('../../functions/src/central/comunes.ts')>()),
  db: tocados.db, auditar: tocados.auditar,
}));
vi.mock('../../functions/src/core/seguridad/claims.ts', () => ({ asignarRol: tocados.asignarRol }));
vi.mock('firebase-admin/auth', () => ({ getAuth: () => ({ getUserByEmail: tocados.getUserByEmail, getUser: tocados.getUser }) }));

const { invitarUsuario, MOTIVO_PROPIO_ROL } = await import('../../functions/src/central/usuarios.ts');
const FUENTE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'functions', 'src', 'central', 'usuarios.ts'), 'utf8');

const AHORA = Math.floor(Date.now() / 1000);
const sesion = (uid: string) => ({
  uid, token: { nc: { t: { 'ti-a': 'admin' }, v: 1 }, firebase: { sign_in_provider: 'password' }, email_verified: true, auth_time: AHORA },
});
const invitar = (uid: string, correo: string, rol: string) => (invitarUsuario.run as (p: unknown) => Promise<unknown>)({
  data: { tenantId: 'ti-a', correo, rol }, auth: sesion(uid), rawRequest: {},
});
const nadaTocado = () => {
  expect(tocados.titularDe).not.toHaveBeenCalled();
  expect(tocados.db).not.toHaveBeenCalled();
  expect(tocados.set).not.toHaveBeenCalled();
  expect(tocados.asignarRol).not.toHaveBeenCalled();
  expect(tocados.auditar).not.toHaveBeenCalled();
};

describe('invitarUsuario: nadie cambia su propio rol', () => {
  beforeEach(() => {
    for (const f of Object.values(tocados)) f.mockReset();
    tocados.titularDe.mockResolvedValue(null);
    tocados.db.mockReturnValue({ doc: () => ({ set: tocados.set }) });
    tocados.set.mockResolvedValue(undefined);
    tocados.asignarRol.mockResolvedValue(undefined);
    tocados.auditar.mockResolvedValue(undefined);
    tocados.getUser.mockResolvedValue({ disabled: false, customClaims: { nc: { t: { 'ti-a': 'admin' }, v: 1 } } });
    // El correo resuelve al uid que lo lleva: el de la persona que llama, o el de otra.
    tocados.getUserByEmail.mockImplementation(async (correo: string) => ({
      uid: correo.startsWith('otra@') ? 'operA' : 'adminA', emailVerified: true,
    }));
  });

  it('NIEGA: un admin se invita como oper', async () => {
    await expect(invitar('adminA', 'yo@ejemplo.com', 'oper')).rejects.toMatchObject({ code: 'failed-precondition', message: MOTIVO_PROPIO_ROL });
    nadaTocado();
  });

  it('NIEGA: un admin se invita como admin', async () => {
    await expect(invitar('adminA', 'yo@ejemplo.com', 'admin')).rejects.toMatchObject({ code: 'failed-precondition', message: MOTIVO_PROPIO_ROL });
    nadaTocado();
  });

  it('NIEGA: el titular se invita como oper', async () => {
    tocados.titularDe.mockResolvedValue('adminA');
    await expect(invitar('adminA', 'yo@ejemplo.com', 'oper')).rejects.toMatchObject({ code: 'failed-precondition', message: MOTIVO_PROPIO_ROL });
    nadaTocado();
  });

  it('NIEGA: el correo propio en mayúsculas', async () => {
    await expect(invitar('adminA', 'yo@ejemplo.com'.toUpperCase(), 'oper')).rejects.toMatchObject({ code: 'failed-precondition', message: MOTIVO_PROPIO_ROL });
    expect(tocados.getUserByEmail).toHaveBeenCalledWith('yo@ejemplo.com');
    nadaTocado();
  });

  it('CONTROL: invitar a otra persona resuelve', async () => {
    await expect(invitar('adminA', 'otra@ejemplo.com', 'oper')).resolves.toEqual({ ok: true, verificado: true });
    expect(tocados.set).toHaveBeenCalledTimes(1);
    expect(tocados.asignarRol).toHaveBeenCalledWith('operA', 'ti-a', 'oper');
    expect(tocados.auditar).toHaveBeenCalledTimes(1);
  });

  it('NIEGA: la cuenta ya no tiene el negocio en sus permisos vigentes (sesión vieja de alguien quitado)', async () => {
    tocados.getUser.mockResolvedValue({ disabled: false, customClaims: { nc: { t: {}, v: 2 } } });
    await expect(invitar('adminA', 'otra@ejemplo.com', 'oper')).rejects.toMatchObject({ code: 'permission-denied' });
    expect(tocados.getUserByEmail).not.toHaveBeenCalled();
    nadaTocado();
  });

  it('NIEGA: la sesión es anterior a la revocación', async () => {
    tocados.getUser.mockResolvedValue({
      disabled: false, customClaims: { nc: { t: { 'ti-a': 'admin' }, v: 1 } },
      tokensValidAfterTime: new Date((AHORA + 60) * 1000).toUTCString(),
    });
    await expect(invitar('adminA', 'otra@ejemplo.com', 'oper')).rejects.toMatchObject({ code: 'permission-denied' });
    nadaTocado();
  });

  it('NIEGA: la sesión no trae auth_time', async () => {
    const peticion = { data: { tenantId: 'ti-a', correo: 'otra@ejemplo.com', rol: 'oper' }, auth: { uid: 'adminA', token: { nc: { t: { 'ti-a': 'admin' }, v: 1 }, firebase: { sign_in_provider: 'password' }, email_verified: true } }, rawRequest: {} };
    await expect((invitarUsuario.run as (p: unknown) => Promise<unknown>)(peticion)).rejects.toMatchObject({ code: 'permission-denied' });
    nadaTocado();
  });

  it('guarda de fuente: la comparación va antes de leer el titular', () => {
    const cuerpo = FUENTE.slice(FUENTE.indexOf('export const invitarUsuario'), FUENTE.indexOf('export type GanchoAlQuitarUsuario'));
    const a = cuerpo.indexOf('if (destino.uid === uid)');
    expect(a).toBeGreaterThan(-1);
    expect(a).toBeLessThan(cuerpo.indexOf('await titularDe(tenantId)'));
  });

  it('el motivo no tutea', () => {
    expect(/(?<![\wáéíóúñ])(tú|tu|tus|puedes|pídelo)(?![\wáéíóúñ])/i.test(MOTIVO_PROPIO_ROL)).toBe(false);
  });
});
