/**
 * Regla de Andres (19/12/2026): la información de envíos que se da por defecto es la del PAÍS DEL TELÉFONO (+54 → Argentina; cualquier otro → Bolivia).
 * Si el cliente pide el otro país («¿y a Argentina?», «¿envían a La Paz?»), se le da la información de ese país. Sin pedir el otro país, NUNCA se da la información del otro país.
 * Los textos son los de Silvana (`d.envioBolivia*`, `d.envioArgentina*`). Mensajes por conversación: 0 agregados.
 */
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, catalogoOk, crear, hablar, mTexto, textos } from './mundo';

const PIEZA_AR = { id: 'aire-tcl-12-btu', nombre: 'Aire acondicionado TCL 12.000 BTU', descripcion: 'Aire', area: 'Climatización · Split', precio: 526000, precioCentavos: 52600000, moneda: 'ARS', stock: 10, disponible: true, activo: true };
const BOLIVIA = /enviamos a Potosí, La Paz y a toda Bolivia/;
const ARGENTINA = /enviamos a Buenos Aires y a toda Argentina/;
const GENERAL = /toda Bolivia y a toda Argentina/;
const dicho = (from: string, pregunta: string): string => textos(hablar(crear(from === ARGENTINO ? { catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never) } : {}), from, mTexto(pregunta))).join(' | ');

describe('envíos: el país del teléfono manda; el otro país solo si lo piden', () => {
  it('afirmada: +591 pregunta por envíos → Bolivia', () => {
    const t = dicho(ANA, '¿Realizan envíos?');
    expect(t).toMatch(BOLIVIA);
  });
  it('afirmada: +54 pregunta por envíos → Argentina', () => {
    const t = dicho(ARGENTINO, '¿Realizan envíos?');
    expect(t).toMatch(ARGENTINA);
  });
  it('afirmada: +591 pide Argentina → Argentina', () => {
    expect(dicho(ANA, '¿Hacen envíos a Buenos Aires?')).toMatch(ARGENTINA);
  });
  it('afirmada: +54 pide Bolivia → Bolivia', () => {
    expect(dicho(ARGENTINO, '¿Envían a La Paz?')).toMatch(BOLIVIA);
  });
  it('negada: sin pedir el otro país, no se da la información del otro país (ni el texto general de los dos)', () => {
    for (const q of ['¿Realizan envíos?', 'hacen envíos?', '¿por qué empresa envían?']) {
      const bo = dicho(ANA, q), ar = dicho(ARGENTINO, q);
      expect(bo).not.toMatch(ARGENTINA); expect(bo).not.toMatch(GENERAL); expect(bo).not.toMatch(/Aguas Blancas|pasero/i);
      expect(ar).not.toMatch(BOLIVIA); expect(ar).not.toMatch(GENERAL);
    }
  });
});
