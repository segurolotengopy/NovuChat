/**
 * «QUITAR» EN CONTACTOS PIDE CONFIRMACIÓN (relevo de la consola §2, 20/12/2026). Pura: texto y guarda de fuente.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  NOMBRE_SIN_DATO, TEXTO_CONTACTO_QUITADO, TEXTO_ERROR_QUITAR_CONTACTO, textoConfirmarQuitarContacto,
} from '../../web/src/central/lib/quitarContacto';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'web', 'src');
const PAGINA = readFileSync(join(WEB, 'central', 'paginas', 'Contactos.tsx'), 'utf8');
const BOTON_CANCELAR = readFileSync(join(WEB, 'central', 'componentes', 'BotonCancelarEnFila.tsx'), 'utf8');
const USUARIOS = readFileSync(join(WEB, 'central', 'paginas', 'Usuarios.tsx'), 'utf8');
const TUTEO_LOCAL = /(?<![\wáéíóúñ])(tú|tu|tus|te|vos|puedes|quieres|vuelve|recarga)(?![\wáéíóúñ])/i;

describe('texto de confirmación de «Quitar» contacto', () => {
  it('nombra a la persona y explica que no se deshace', () => {
    expect(textoConfirmarQuitarContacto('María Quispe')).toBe(
      '¿Quitar a María Quispe de las personas de referencia? Se borra de la lista y no se puede deshacer; si fue un error, vuelva a cargar sus datos en «Agregar».');
  });
  it('sin nombre dice «esta persona»', () => {
    expect(textoConfirmarQuitarContacto('')).toContain(`¿Quitar a ${NOMBRE_SIN_DATO} de`);
    expect(textoConfirmarQuitarContacto('   ')).toContain('¿Quitar a esta persona de');
  });
  it('NIEGA: ningún texto tutea', () => {
    for (const t of [textoConfirmarQuitarContacto('Ana'), TEXTO_CONTACTO_QUITADO, TEXTO_ERROR_QUITAR_CONTACTO]) {
      expect(TUTEO_LOCAL.test(t)).toBe(false);
    }
  });
});

describe('Contactos.tsx: guarda de fuente', () => {
  it('tiene confirmación y cancelar', () => {
    expect(PAGINA).toContain('Sí, quitar');
    expect(PAGINA).toContain('<BotonCancelarEnFila');
    expect(BOTON_CANCELAR).toContain('>Cancelar</button>');
    expect(PAGINA).toContain('setConfirmandoQuitar(c.id)');
  });
  it('NIEGA: el botón ya no borra directo', () => {
    expect(PAGINA).not.toContain('onClick={() => borrar(');
  });
  it('hay un solo deleteDoc y está dentro de «quitar»', () => {
    expect(PAGINA.split('deleteDoc(').length - 1).toBe(1);
    const desde = PAGINA.indexOf('const quitar = async');
    expect(desde).toBeGreaterThan(-1);
    expect(PAGINA.indexOf('deleteDoc(', desde)).toBeGreaterThan(desde);
    expect(PAGINA.indexOf('deleteDoc(')).toBeGreaterThan(desde);
  });
});

describe('«Cancelar» de la confirmación en fila lleva el foco', () => {
  const codigo = BOTON_CANCELAR.replace(/\/\*[\s\S]*?\*\//g, '');
  it('pone el foco dentro de un useEffect y no usa autoFocus', () => {
    expect(codigo).toMatch(/useEffect\(\(\) => \{[^}]*\.focus\(\);[^}]*\}, \[\]\)/);
    expect(codigo).not.toContain('autoFocus');
  });
  it('Contactos y Usuarios lo usan en su confirmación', () => {
    expect(PAGINA).toContain('<BotonCancelarEnFila alCancelar={() => setConfirmandoQuitar(null)} />');
    expect(USUARIOS).toContain('<BotonCancelarEnFila alCancelar={() => setConfirmandoQuitar(null)} />');
  });
});
