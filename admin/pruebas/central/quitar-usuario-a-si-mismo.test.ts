/**
 * NADIE SE QUITA A SÍ MISMO (relevo de la consola §2, 20/12/2026). Pura: se vigila que el rechazo ocurra ANTES de
 * leer el titular, borrar la ficha, revocar o auditar. La versión con emuladores está en titular-protegido.test.ts.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const tocados = vi.hoisted(() => ({
  db: vi.fn(), asignarRol: vi.fn(), auditar: vi.fn(), titularDe: vi.fn(), borrar: vi.fn(), getUser: vi.fn(),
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
vi.mock('firebase-admin/auth', () => ({ getAuth: () => ({ getUser: tocados.getUser }) }));

const { quitarUsuario, MOTIVO_A_SI_MISMO } = await import('../../functions/src/central/usuarios.ts');
const FUENTE = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'functions', 'src', 'central', 'usuarios.ts'), 'utf8');

const AHORA = Math.floor(Date.now() / 1000);
const sesion = (uid: string, authTime: number | undefined = AHORA) => ({
  uid, token: { nc: { t: { 'ti-a': 'admin' }, v: 1 }, firebase: { sign_in_provider: 'password' }, email_verified: true, auth_time: authTime },
});
const quitar = (uid: string, destino: string, authTime?: number) => (quitarUsuario.run as (p: unknown) => Promise<unknown>)({
  data: { tenantId: 'ti-a', uid: destino }, auth: authTime === undefined ? sesion(uid) : sesion(uid, authTime), rawRequest: {},
});
const nadaTocado = () => {
  expect(tocados.titularDe).not.toHaveBeenCalled();
  expect(tocados.db).not.toHaveBeenCalled();
  expect(tocados.asignarRol).not.toHaveBeenCalled();
  expect(tocados.auditar).not.toHaveBeenCalled();
};

describe('quitarUsuario: nadie se quita a sí mismo', () => {
  beforeEach(() => {
    for (const f of Object.values(tocados)) f.mockReset();
    tocados.titularDe.mockResolvedValue(null);
    tocados.db.mockReturnValue({ doc: () => ({ delete: tocados.borrar }) });
    tocados.borrar.mockResolvedValue(undefined);
    tocados.asignarRol.mockResolvedValue(undefined);
    tocados.auditar.mockResolvedValue(undefined);
    tocados.getUser.mockResolvedValue({ disabled: false, customClaims: { nc: { t: { 'ti-a': 'admin' }, v: 1 } } });
  });

  it('NIEGA sin titular: un admin que se quita a sí mismo', async () => {
    await expect(quitar('adminA', 'adminA')).rejects.toMatchObject({ code: 'failed-precondition', message: MOTIVO_A_SI_MISMO });
    nadaTocado();
  });

  it('NIEGA con titular distinto de quien llama', async () => {
    tocados.titularDe.mockResolvedValue('TA');
    await expect(quitar('adminA', 'adminA')).rejects.toMatchObject({ code: 'failed-precondition', message: MOTIVO_A_SI_MISMO });
    nadaTocado();
  });

  it('NIEGA: el titular se quita a sí mismo', async () => {
    tocados.titularDe.mockResolvedValue('TA');
    await expect(quitar('TA', 'TA')).rejects.toMatchObject({ code: 'failed-precondition' });
    nadaTocado();
  });

  it('CONTROL: un admin quita a otro miembro', async () => {
    await expect(quitar('adminA', 'operA')).resolves.toEqual({ ok: true });
    expect(tocados.borrar).toHaveBeenCalledTimes(1);
    expect(tocados.asignarRol).toHaveBeenCalledWith('operA', 'ti-a', null, { revocarSesiones: true });
    expect(tocados.auditar).toHaveBeenCalledTimes(1);
  });

  it('NIEGA: la cuenta ya no tiene el negocio en sus permisos vigentes (sesión vieja de alguien quitado)', async () => {
    tocados.getUser.mockResolvedValue({ disabled: false, customClaims: { nc: { t: {}, v: 2 } } });
    await expect(quitar('adminA', 'operA')).rejects.toMatchObject({ code: 'permission-denied' });
    nadaTocado();
  });

  it('NIEGA: la sesión es anterior a la revocación', async () => {
    tocados.getUser.mockResolvedValue({
      disabled: false, customClaims: { nc: { t: { 'ti-a': 'admin' }, v: 1 } },
      tokensValidAfterTime: new Date((AHORA + 60) * 1000).toUTCString(),
    });
    await expect(quitar('adminA', 'operA')).rejects.toMatchObject({ code: 'permission-denied' });
    nadaTocado();
  });

  it('NIEGA: la sesión no trae auth_time', async () => {
    const peticion = { data: { tenantId: 'ti-a', uid: 'operA' }, auth: { uid: 'adminA', token: { nc: { t: { 'ti-a': 'admin' }, v: 1 }, firebase: { sign_in_provider: 'password' }, email_verified: true } }, rawRequest: {} };
    await expect((quitarUsuario.run as (p: unknown) => Promise<unknown>)(peticion)).rejects.toMatchObject({ code: 'permission-denied' });
    nadaTocado();
  });

  it('guarda de fuente: la comparación va antes de leer el titular y de borrar la ficha', () => {
    const cuerpo = FUENTE.slice(FUENTE.indexOf('export const crearQuitarUsuario'));
    const a = cuerpo.indexOf('if (destino === uid)');
    expect(a).toBeGreaterThan(-1);
    expect(a).toBeLessThan(cuerpo.indexOf('await titularDe(tenantId)'));
    expect(a).toBeLessThan(cuerpo.indexOf('fichaMiembro.delete'));
  });

  it('el motivo es exacto y no tutea', () => {
    expect(MOTIVO_A_SI_MISMO).toBe('No puede quitar su propio acceso a este negocio. Si necesita dejarlo, pídaselo a otra persona con rol de administrador o a NovuChat desde «Reclamos».');
    expect(/sí mismo|otro administrador/.test(MOTIVO_A_SI_MISMO)).toBe(false);
    expect(/(?<![\wáéíóúñ])(tú|tu|tus|puedes|pídelo)(?![\wáéíóúñ])/i.test(MOTIVO_A_SI_MISMO)).toBe(false);
  });
});
