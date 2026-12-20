/**
 * «Traer catálogo del otro mercado» (orden de Andres, 19/12/2026): +54 ve ARS, cualquier otro ve Bs, y la OTRA moneda solo si el cliente la pide; NUNCA USD.
 * El nodo pide el mismo catálogo con el mercado invertido; el modelo recibe el precio de la otra moneda solo cuando el cliente la pidió.
 */
import { describe, expect, it } from 'vitest';
import { ANA, CATALOGO, catalogoOk, crear, hablar, mTexto, modelo } from './mundo';

const AR = ['54', '9', '11', '5550', '0001'].join('');
const PIEZA = CATALOGO[1] as Record<string, unknown>;   // billetera: Bs 450
const enBo = () => catalogoOk({}, [{ ...PIEZA, precioCentavos: 45000, stock: 10, disponible: true }]);
const enAr = () => catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [{ ...PIEZA, moneda: 'ARS', precio: 67500, precioCentavos: 6750000, stock: 10, disponible: true }]);

function prompt(from: string, q: string, aqui: ReturnType<typeof catalogoOk>, otro: ReturnType<typeof catalogoOk> | undefined): string {
  let visto = '';
  const m = crear({ catalogo: aqui, otroCatalogo: otro, modeloDice: (ll) => { visto = JSON.stringify(ll.cuerpo); return modelo('Con gusto.'); }, telefonosDePrueba: from, base: { textoLibreParaTodos: 'true' } });
  hablar(m, from, mTexto(q));
  return visto;
}

describe('la otra moneda: solo cuando el cliente la pide', () => {
  it('afirmada: +591 pide pesos → el modelo recibe el precio en ARS (y el de Bs)', () => {
    const p = prompt(ANA, '¿cuánto sale la billetera en pesos argentinos?', enBo(), enAr());
    expect(p).toContain('67500 ARS');
    expect(p).toContain('450 Bs');
  });
  it('afirmada: +54 pide bolivianos → el modelo recibe el precio en Bs (y el de ARS)', () => {
    const p = prompt(AR, '¿cuánto sale la billetera en bolivianos?', enAr(), enBo());
    expect(p).toContain('450 Bs');
    expect(p).toContain('67500 ARS');
  });
  it('NEGADO: +591 sin pedido de cambio de moneda → no aparece el precio de la otra moneda', () => {
    expect(prompt(ANA, '¿cuánto sale la billetera?', enBo(), enAr())).not.toContain('67500 ARS');
  });
  it('NEGADO: +54 sin pedido de cambio de moneda → no aparece el precio de la otra moneda', () => {
    expect(prompt(AR, '¿cuánto sale la billetera?', enAr(), enBo())).not.toContain('450 Bs');
  });
  it('si el nodo del otro mercado cae, el turno sigue con la moneda del teléfono', () => {
    const p = prompt(ANA, '¿cuánto sale la billetera en pesos?', enBo(), undefined);
    expect(p).toContain('450 Bs');
    expect(p).not.toContain('67500 ARS');
  });
});
