/**
 * «Quitar usuario» (PR-E, 14/12/2026): quién ve el botón, qué dice cada resultado y que la pantalla llama a la callable
 * correcta. El servidor sigue decidiendo; acá se prueba que la pantalla no ofrezca lo que el servidor va a rechazar.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  AVISO_AGREGAR_EXISTENTE, puedeQuitar, textoConfirmarQuitar, textoDeQuitado, textoErrorQuitar,
} from '../../web/src/central/lib/quitarUsuario';

const PANTALLA = readFileSync(new URL('../../web/src/central/paginas/Usuarios.tsx', import.meta.url), 'utf8');
const base = { miembroId: 'u2', titular: 'u1', miUid: 'u3', esAdmin: true };

describe('puedeQuitar', () => {
  it('un administrador ve el botón en la fila de otro miembro', () => expect(puedeQuitar(base)).toBe(true));
  it('sin titular conocido, igual se puede quitar a otro', () => expect(puedeQuitar({ ...base, titular: null })).toBe(true));
  it('NO en la fila del titular', () => expect(puedeQuitar({ ...base, miembroId: 'u1' })).toBe(false));
  it('NO en la propia fila', () => expect(puedeQuitar({ ...base, miembroId: 'u3' })).toBe(false));
  it('NO para quien no es administrador (operador o propietario de plataforma)', () => {
    expect(puedeQuitar({ ...base, esAdmin: false })).toBe(false);
  });
});

describe('textos', () => {
  it('quitado y confirmación', () => {
    expect(textoDeQuitado('ana@ejemplo.com')).toBe(
      'Listo. ana@ejemplo.com ya no puede volver a entrar a la consola de este negocio. Si la tiene abierta, deja de funcionarle en una hora como máximo.');
    expect(textoConfirmarQuitar('ana@ejemplo.com')).toBe(
      '¿Quitar a ana@ejemplo.com? No podrá volver a entrar a la consola de este negocio; si la tiene abierta en este momento, puede seguir usándola hasta una hora. Si tenía la edición del miniCRM, también se le quita.');
  });
  it('NEGATIVA: no promete un corte inmediato (las reglas deciden con el token, que vence en una hora)', () => {
    expect(textoConfirmarQuitar('a@b.c') + textoDeQuitado('a@b.c')).not.toMatch(/inmediat/i);
  });
  it('cada código de error', () => {
    expect(textoErrorQuitar({ code: 'functions/failed-precondition', message: 'El titular no se quita.' })).toBe('El titular no se quita.');
    expect(textoErrorQuitar({ code: 'functions/not-found' })).toBe('Esa persona ya no figuraba en el negocio.');
    expect(textoErrorQuitar({ code: 'functions/permission-denied' })).toBe('Solo un administrador del negocio puede quitar usuarios.');
    expect(textoErrorQuitar({ code: 'functions/unauthenticated' })).toBe('Solo un administrador del negocio puede quitar usuarios.');
    expect(textoErrorQuitar({ code: 'functions/invalid-argument' })).toBe('No se pudo identificar a esa persona. Recargue la página e intente de nuevo.');
    expect(textoErrorQuitar({ code: 'functions/internal', message: 'internal' })).toBe('No se pudo quitar al usuario. Intente de nuevo en un momento.');
    expect(textoErrorQuitar(undefined)).toBe('No se pudo quitar al usuario. Intente de nuevo en un momento.');
  });
});

describe('guarda de fuente de la pantalla', () => {
  it('llama a la callable quitarUsuario con tenantId y uid', () => {
    expect(PANTALLA).toMatch(/httpsCallable\(funciones, 'quitarUsuario'\)\(\{ tenantId, uid \}\)/);
  });
  it('el botón está condicionado por puedeQuitar y tiene su confirmación', () => {
    expect(PANTALLA).toMatch(/puedeQuitar\(\{ miembroId: m\.id/);
    for (const t of ['Quitar usuario', 'Sí, quitar', 'Cancelar', '<th>Acciones</th>', '{AVISO_AGREGAR_EXISTENTE}']) expect(PANTALLA).toContain(t);
    expect(AVISO_AGREGAR_EXISTENTE).toBe('Si agrega a alguien que ya está en la lista, su rol pasa a ser el que elija.');
  });
  it('D3: el botón no depende de «invitar» (solo el formulario de agregar)', () => {
    const ini = PANTALLA.indexOf('adminDelNegocio && (\n                <td>');
    expect(ini).toBeGreaterThan(0);
    expect(PANTALLA.slice(ini, PANTALLA.indexOf('</tr>', ini))).not.toContain('puedeInvitar');
    expect(PANTALLA).toMatch(/\{puedeInvitar && <form/);
  });
  it('quien ve el botón es el que el servidor acepta: contraseña, correo verificado y rol admin', () => {
    expect(PANTALLA).toContain("proveedor === 'password'");
    expect(PANTALLA).toContain('usuario?.emailVerified === true');
    expect(PANTALLA).toContain('esAdminDe(permisos, tenantId)');
  });
});
