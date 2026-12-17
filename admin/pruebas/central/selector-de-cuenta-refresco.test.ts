/**
 * «Actualizar permisos» del selector de cuentas SIEMPRE responde algo (reclamo de Andres, 09/12/2026: «cuando se hace
 * click no hace nada»). El botón vuelve a pedir los permisos; si no hay cuentas nuevas la lista queda igual, así que el
 * resultado se dice con texto. Se lee el fuente (no hay DOM en estas pruebas) y se prueba la función pura.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { textoDeRefresco, type EstadoDeRefresco } from '../../web/src/central/lib/refrescoDePermisos';

const fuente = readFileSync(
  fileURLToPath(new URL('../../web/src/central/componentes/SelectorDeCuenta.tsx', import.meta.url)), 'utf8');

describe('selector de cuentas: «Actualizar permisos» nunca queda sin respuesta', () => {
  const texto = textoDeRefresco;

  it('en reposo no dice nada; mientras actualiza y al terminar, sí', () => {
    expect(texto('reposo', 2)).toBe('');
    expect(texto('actualizando', 2)).toMatch(/Actualizando permisos/);
    expect(texto('listo', 2)).toMatch(/Permisos actualizados\. Usted tiene acceso a 2 cuentas\./);
    expect(texto('listo', 1)).toMatch(/a 1 cuenta\./);
  });

  it('el texto final dice qué hacer si falta una cuenta, en positivo', () => {
    expect(texto('listo', 2)).toMatch(/pida a su administrador/);
    expect(texto('error', 2)).toMatch(/toque de nuevo «Actualizar permisos»/);
    for (const e of ['actualizando', 'listo', 'error'] as EstadoDeRefresco[]) expect(texto(e, 2)).not.toMatch(/\bno\b/i);
  });

  it('la pantalla lo pinta como estado anunciado y deshabilita el botón mientras actualiza', () => {
    expect(fuente).toContain('role="status"');
    expect(fuente).toContain("disabled={refresco === 'actualizando'}");
    expect(fuente).toContain("refrescar().then(() => setRefresco('listo'), () => setRefresco('error'))");
    expect(fuente).not.toContain('onClick={() => { void refrescar(); }}');
  });
});
