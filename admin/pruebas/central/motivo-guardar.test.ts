/** «GUARDAR» DICE POR QUÉ ESTÁ DESHABILITADO (relevo de la consola §2, 20/12/2026). Pura. */
import { describe, expect, it } from 'vitest';
import {
  AVISO_LECTURA_INTERRUMPIDA, MOTIVO_CARGANDO, MOTIVO_ERROR_LECTURA, MOTIVO_SIN_CONEXION, motivoGuardarDeshabilitado,
} from '../../web/src/central/lib/motivoGuardar';

const TUTEO_LOCAL = /(?<![\wáéíóúñ])(tú|tu|tus|te|vos|puedes|recarga|espera)(?![\wáéíóúñ])/i;

describe('motivoGuardarDeshabilitado: las 8 combinaciones', () => {
  for (const cargada of [true, false]) for (const enLinea of [true, false]) for (const errorLectura of [true, false]) {
    it(`cargada=${cargada} enLinea=${enLinea} errorLectura=${errorLectura}`, () => {
      const m = motivoGuardarDeshabilitado({ cargada, enLinea, errorLectura });
      if (cargada) expect(m).toBeNull();
      else if (!enLinea) expect(m).toBe(MOTIVO_SIN_CONEXION);
      else if (errorLectura) expect(m).toBe(MOTIVO_ERROR_LECTURA);
      else expect(m).toBe(MOTIVO_CARGANDO);
    });
  }
  it('NIEGA: con cargada=false nunca es null', () => {
    for (const enLinea of [true, false]) for (const errorLectura of [true, false]) {
      expect(motivoGuardarDeshabilitado({ cargada: false, enLinea, errorLectura })).not.toBeNull();
    }
  });
  it('textos exactos y sin tuteo', () => {
    expect(MOTIVO_SIN_CONEXION).toBe('No hay conexión a internet. «Guardar» se habilita cuando vuelva la conexión y se carguen los datos de su negocio.');
    expect(MOTIVO_ERROR_LECTURA).toBe('No se pudieron leer los datos de su negocio. Recargue la página: «Guardar» se habilita cuando se carguen.');
    expect(MOTIVO_CARGANDO).toBe('Cargando los datos de su negocio. «Guardar» se habilita en cuanto terminen de cargar.');
    for (const t of [MOTIVO_SIN_CONEXION, MOTIVO_ERROR_LECTURA, MOTIVO_CARGANDO]) expect(TUTEO_LOCAL.test(t)).toBe(false);
  });
  it('aviso de lectura interrumpida: exacto y sin tuteo', () => {
    expect(AVISO_LECTURA_INTERRUMPIDA).toBe('No se pudieron volver a leer los datos de su negocio. Lo que ve puede estar desactualizado: recargue la página antes de guardar.');
    expect(TUTEO_LOCAL.test(AVISO_LECTURA_INTERRUMPIDA)).toBe(false);
  });
});
