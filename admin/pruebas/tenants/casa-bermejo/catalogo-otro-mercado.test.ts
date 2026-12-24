/**
 * «Traer catálogo del otro mercado» (orden de Andres, 19/12/2026): +54 ve ARS, cualquier otro ve Bs, y la OTRA moneda solo si el cliente la pide; NUNCA USD.
 * El nodo pide el mismo catálogo con el mercado invertido; el modelo recibe el precio de la otra moneda solo cuando el cliente la pidió.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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

// Pedido real de CB-04 (corrida de Haiku del 19/12/2026): +54 pide dólares y «pesos bolivianos». El contexto que va a Haiku lleva el precio en Bs (con y sin pedido en curso, y sea cual sea la marca `quiereHablar` del modelo, que se decide después de la llamada); sin pedido de la otra moneda no lo lleva.
const CB04 = 'Y en dolares? Me puede decir caunto me sale y en pesos bolivianos tambien';
describe('CB-04: el contexto de Haiku lleva la otra moneda cuando el cliente la pide', () => {
  for (const enCurso of [false, true]) for (const quiereHablar of [false, true]) {
    const caso = `${enCurso ? 'con' : 'sin'} pedido en curso, quiereHablar=${quiereHablar}`;
    const visto = (q: string): string => {
      let v = '';
      const m = crear({ catalogo: enAr(), otroCatalogo: enBo(), modeloDice: (ll) => { v = JSON.stringify(ll.cuerpo); return modelo('Con gusto.', { quiereHablar, ...(enCurso ? { lineas: [{ id: PIEZA['id'], cantidad: 1 }] } : {}) } as never); }, telefonosDePrueba: AR, base: { textoLibreParaTodos: 'true' } });
      if (enCurso) { (m.sd['casabermejo'] ??= {} as never); (m.sd['casabermejo'] as Record<string, unknown>)[AR] = { ultimoMs: m.ahora() - 1000, carrito: [{ id: PIEZA['id'], cantidad: 1, detalle: '' }] }; }
      hablar(m, AR, mTexto(q));
      return v;
    };
    it(`afirmada, ${caso}: el mensaje de CB-04 lleva el precio en Bs`, () => { expect(visto(CB04)).toContain('450 Bs'); });
    it(`NEGADA, ${caso}: sin pedido de la otra moneda el contexto no lleva Bs`, () => { expect(visto('¿Cuánto sale la billetera?')).not.toContain('450 Bs'); });
  }
  it('la línea del prompt no hace que Haiku niegue la otra moneda: prohíbe dólares y permite la otra moneda del catálogo si el cliente la pide', () => {
    const base = JSON.parse(readFileSync(join(__dirname, '..', '..', '..', 'scripts', 'datos', 'casa-bermejo', 'config-base.json'), 'utf8')) as { promptVozB: string[] };
    const linea = base.promptVozB.find((l) => /dólares \(USD\)/.test(l)) ?? '';
    expect(linea).toMatch(/NUNCA ofrezcas equivalencias ni cotizaciones en dólares/);
    // Auditoría del 23/12/2026, punto 3: la línea es común a los dos mercados y ya no nombra las dos monedas.
    expect(linea).toMatch(/la otra moneda del catálogo vivo sí, si el cliente la pide/);
    expect(linea).not.toMatch(/\b(?:Bs|ARS)\b/);
    expect(linea).not.toMatch(/solo hablas en la moneda/);
    let v = '';
    const m = crear({ catalogo: enAr(), otroCatalogo: enBo(), modeloDice: (ll) => { v = JSON.stringify(ll.cuerpo); return modelo('Con gusto.'); }, telefonosDePrueba: AR, base: { textoLibreParaTodos: 'true' } });
    hablar(m, AR, mTexto(CB04));
    expect(v).toContain('la otra moneda del catálogo vivo');
  });
});
