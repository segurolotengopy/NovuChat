/** TEXTOS DE LA FOTO Y MOTIVO DEL BOTÓN «AGREGAR» (relevo de la consola §2, 20/12/2026). Pura. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { mensajeDeFalla, type FallaFoto } from '../../../web/src/modulos/productos/foto';

const WEB = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'web', 'src');
const CATALOGO = readFileSync(join(WEB, 'modulos', 'productos', 'Catalogo.tsx'), 'utf8');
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
