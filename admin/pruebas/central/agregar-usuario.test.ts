/**
 * «Usuarios» dice lo que hace: agrega a una persona con cuenta, no envía correos (hallazgo del 13/12/2026).
 * Cada rechazo del servidor se muestra con su causa, y la pantalla ya no promete una invitación.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AVISO_AGREGAR, SIN_CUENTA, textoDeAgregado, textoErrorAgregar, verificadoDe } from '../../web/src/central/lib/agregarUsuario';

const PANTALLA = readFileSync(new URL('../../web/src/central/paginas/Usuarios.tsx', import.meta.url), 'utf8');
const SERVIDOR = readFileSync(new URL('../../functions/src/central/usuarios.ts', import.meta.url), 'utf8');

describe('agregar usuario: la pantalla no promete un correo que nadie envía', () => {
  it('la pantalla no dice «invitación» ni «Invitar» en lo que pinta', () => {
    const sinComentarios = PANTALLA.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    expect(sinComentarios).not.toMatch(/invitaci[oó]n/i);
    expect(sinComentarios).not.toContain('>Invitar<');
    expect(sinComentarios).toContain('Agregar usuario');
    expect(sinComentarios).toContain('{AVISO_AGREGAR}');
  });

  it('el aviso dice que no se envía ningún correo', () => {
    expect(AVISO_AGREGAR).toContain('no envía ningún correo');
  });

  it('el servidor sigue sin enviar correo: si un día lo envía, este texto se revisa', () => {
    expect(SERVIDOR).not.toMatch(/sendMail|generateSignInWithEmailLink|generatePasswordResetLink|enviarCorreo/);
  });
});

describe('agregar usuario: el resultado', () => {
  it('con el correo verificado dice que ya entra', () => {
    expect(textoDeAgregado('ana@ejemplo.com', true)).toBe('Listo. ana@ejemplo.com ya figura en la lista y entra con su correo y su contraseña.');
  });
  it('sin verificar dice qué falta', () => {
    expect(textoDeAgregado('ana@ejemplo.com', false)).toContain('cuando verifique su correo');
  });
  it('lee «verificado» de la respuesta y, si no viene, no inventa un pendiente', () => {
    expect(verificadoDe({ data: { ok: true, verificado: false } })).toBe(false);
    expect(verificadoDe({ data: { ok: true, verificado: true } })).toBe(true);
    expect(verificadoDe({ data: { ok: true } })).toBe(true);
    expect(verificadoDe(undefined)).toBe(true);
  });
});

describe('agregar usuario: cada rechazo con su causa', () => {
  it('sin cuenta: lo dice y dice dónde pedirla', () => {
    const mensaje = /'(La persona debe ingresar[^']*)'/.exec(SERVIDOR)?.[1];
    expect(mensaje).toBeTruthy();
    expect(textoErrorAgregar({ code: 'functions/failed-precondition', message: mensaje })).toBe(SIN_CUENTA);
    expect(SIN_CUENTA).toContain('«Reclamos»');
  });
  it('otro rechazo de la misma clase (el titular) se muestra tal cual, no como «sin cuenta»', () => {
    const texto = textoErrorAgregar({ code: 'functions/failed-precondition', message: 'El titular de la cuenta no se cambia desde la consola.' });
    expect(texto).toBe('El titular de la cuenta no se cambia desde la consola.');
    expect(texto).not.toBe(SIN_CUENTA);
  });
  it('sin permiso', () => {
    expect(textoErrorAgregar({ code: 'functions/permission-denied', message: 'x' })).toContain('Solo un administrador');
  });
  it('correo mal escrito', () => {
    expect(textoErrorAgregar({ code: 'functions/invalid-argument', message: 'Correo inválido.' })).toContain('Revise el correo');
  });
  it('lo desconocido no se atribuye a la persona', () => {
    for (const e of [new Error('internal'), { code: 'functions/unavailable' }, null, 'x']) {
      const texto = textoErrorAgregar(e);
      expect(texto).toContain('Intente de nuevo');
      expect(texto).not.toBe(SIN_CUENTA);
    }
  });
});
