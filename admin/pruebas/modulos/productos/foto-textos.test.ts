/** TEXTOS DE LA FOTO Y MOTIVO DEL BOTÓN «AGREGAR» (relevo de la consola §2, 20/12/2026). Pura. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { mensajeDeFalla, type FallaFoto } from '../../../web/src/modulos/productos/foto';
import {
  TEXTO_CONFIRMAR_QUITAR_FOTO, TEXTO_ERROR_QUITAR_FOTO, TEXTO_FOTO_QUITADA,
} from '../../../web/src/modulos/productos/quitarFoto';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'web', 'src');
const CATALOGO = readFileSync(join(WEB, 'modulos', 'productos', 'Catalogo.tsx'), 'utf8');
const SCRIPT = readFileSync(join(WEB, '..', '..', 'scripts', 'datos', 'cargar-fotos-catalogo.mjs'), 'utf8');
const FALLAS: FallaFoto[] = ['no_es_imagen', 'original_enorme', 'no_se_pudo_leer', 'no_entra'];
const TUTEO_LOCAL = /(?<![\wáéíóúñ])(tú|tu|tus|te|vos|puedes|prueba|vuelve)(?![\wáéíóúñ])/i;

describe('mensajes de falla de la foto', () => {
  it('no_entra, exacto', () => {
    expect(mensajeDeFalla('no_entra')).toBe('No se pudo achicar esa imagen lo suficiente. Pruebe con una foto más liviana o más simple (por ejemplo, con fondo liso) y vuelva a intentar.');
  });
  it('NIEGA: ninguna falla manda a recortar (las fotos nunca se recortan)', () => {
    for (const f of FALLAS) expect(/recort/i.test(mensajeDeFalla(f))).toBe(false);
  });
  it('ninguna tutea', () => {
    for (const f of FALLAS) expect(TUTEO_LOCAL.test(mensajeDeFalla(f))).toBe(false);
  });
});

describe('Catálogo: el botón «Agregar» se asocia con su motivo', () => {
  it('aria-describedby y los dos motivos con id', () => {
    expect(CATALOGO).toContain("aria-describedby={lleno ? 'alta-motivo' : preparandoFoto ? 'alta-preparando' : undefined}");
    expect(CATALOGO).toContain('id="alta-motivo"');
    expect(CATALOGO).toContain('id="alta-preparando"');
    expect(CATALOGO).toContain('Se está preparando la foto: «Agregar» se habilita en cuanto termine.');
  });
});

describe('Catálogo: quitar la foto subida pide confirmación', () => {
  it('los tres textos, exactos y sin tuteo', () => {
    expect(TEXTO_CONFIRMAR_QUITAR_FOTO).toBe('¿Quitar la foto subida de este ítem? Se borra y no se puede deshacer; si fue un error, vuelva a subirla con «Subir foto». Si el ítem tiene la dirección de una foto publicada, esa no se toca.');
    expect(TEXTO_FOTO_QUITADA).toBe('Foto quitada.');
    expect(TEXTO_ERROR_QUITAR_FOTO).toBe('No se pudo quitar la foto. Intente de nuevo en un momento.');
    for (const t of [TEXTO_CONFIRMAR_QUITAR_FOTO, TEXTO_FOTO_QUITADA, TEXTO_ERROR_QUITAR_FOTO]) {
      expect(TUTEO_LOCAL.test(t)).toBe(false);
    }
  });
  it('«Quitar» solo abre la confirmación y el borrado vive una sola vez, dentro de quitarFoto', () => {
    expect(CATALOGO).toContain('setConfirmandoQuitarFoto(true)');
    expect(CATALOGO).toContain('Sí, quitar');
    // El otro `deleteDoc` de `fotosCatalogo` (con `it.id`) es el de dar de baja el ítem, no el de «Quitar».
    const borrado = "deleteDoc(doc(db, 'tenants', tenantId, 'fotosCatalogo', itemId)";
    expect(CATALOGO.split(borrado).length - 1).toBe(1);
    expect(CATALOGO.indexOf(borrado)).toBeGreaterThan(CATALOGO.indexOf('const quitarFoto = async'));
  });
});

describe('Catálogo: la carrera del indicador «Preparando…»', () => {
  it('cada elección abre su tanda y solo la vigente apaga el indicador', () => {
    expect(CATALOGO).toContain('const tanda = ++tandaFoto.current;');
    expect(CATALOGO).toContain('if (tanda === tandaFoto.current) setPreparandoFoto(false);');
  });
  it('cancelarAlta apaga el indicador', () => {
    const i = CATALOGO.indexOf('const cancelarAlta = () => {');
    expect(i).toBeGreaterThan(-1);
    const cuerpo = CATALOGO.slice(i, CATALOGO.indexOf('\n  };', i));
    expect(cuerpo).toContain('setPreparandoFoto(false)');
  });
});

describe('Script de carga de fotos', () => {
  it('NIEGA: no manda a recortar', () => {
    expect(/recort[ae]l/i.test(SCRIPT)).toBe(false);
  });
});
