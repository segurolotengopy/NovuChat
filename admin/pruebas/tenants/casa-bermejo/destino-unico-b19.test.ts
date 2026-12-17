/**
 * B19 de la auditoría de venta (14/12/2026): un envío tiene UN solo destino (pieza común `Flujos/src/modulos/pedidos/destino-unico.js`, `duLugaresNombrados`).
 *  - Regla A: si el mensaje de la ciudad nombra DOS departamentos o más («Santa Cruz, Potosí»), no se guarda la ciudad y se repregunta.
 *  - Regla B (criterio del 15/12/2026): si nombra OTRO departamento que el elegido de la lista, se borra el departamento y vuelve la lista (+1 mensaje solo en ese caso).
 * Se prueba NEGANDO: una ciudad del mismo departamento, una aclaración que nombra su capital y Argentina quedan como estaban.
 */
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, CATALOGO, catalogoOk, crear, hablar, mLista, mTexto, mToque, modeloSano, type Opciones } from './mundo';

const CAT_AR = catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [{ ...CATALOGO[1], moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true }] as never);

type Mund = ReturnType<typeof crear>;
type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const J = (x: unknown): string => JSON.stringify(x);
const fichaDe = (m: Mund, tel = ANA): Rep => ((m.sd['casabermejo'] ?? {}) as Rep)[tel] ?? {};

/** Billetera, «Envío» y el departamento elegido de la lista: la ficha pide la ciudad. */
function conDepartamento(id: string, titulo: string): Mund {
  const m = crear({ modeloDice: modeloSano((t) => ({ nombre: t })) as Opciones['modeloDice'] });
  hablar(m, ANA, mTexto('quiero una billetera'));
  hablar(m, ANA, mToque('entrega:envio', 'Envío'));
  hablar(m, ANA, mLista(id, titulo));
  expect(fichaDe(m)['pide']).toEqual(['ciudad']);
  return m;
}

describe('B19: un solo destino por envío', () => {
  for (const texto of ['Santa Cruz, Potosí', 'Santa Cruz y Potosí']) {
    it(`regla A: dep:sc + «${texto}»: no se guarda la ciudad y se vuelve a pedir`, () => {
      const m = conDepartamento('dep:sc', 'Santa Cruz');
      hablar(m, ANA, mTexto(texto));
      expect(fichaDe(m)['entrega']['ciudad']).toBe('');
      expect(fichaDe(m)['entrega']['departamento']).toBe('dep:sc');
      expect(fichaDe(m)['pide']).toEqual(['ciudad']);
    });
  }
  it('regla B: dep:sc + «Potosí»: se borra el departamento y vuelve la lista; después dep:pt + «Potosí» se guarda', () => {
    const m = conDepartamento('dep:sc', 'Santa Cruz');
    const t = hablar(m, ANA, mTexto('Potosí'));
    expect(fichaDe(m)['entrega']['departamento']).toBe('');
    expect(fichaDe(m)['entrega']['ciudad']).toBe('');
    expect(fichaDe(m)['pide']).toEqual(['departamento']);
    expect(t.mensajes).toHaveLength(1);
    expect(J(t.mensajes[0]!.payload)).toMatch(/dep:pt/);
    hablar(m, ANA, mLista('dep:pt', 'Potosí'));
    hablar(m, ANA, mTexto('Potosí'));
    expect(fichaDe(m)['entrega']['departamento']).toBe('dep:pt');
    expect(fichaDe(m)['entrega']['ciudad']).toBe('Potosí');
  });
  for (const [id, titulo, texto, ciudad] of [['dep:sc', 'Santa Cruz', 'Montero', 'Montero'], ['dep:lp', 'La Paz', 'El Alto, cerca de La Paz', 'El Alto'], ['dep:cb', 'Cochabamba', 'Cochabamba, oficina Zona Sur', 'Cochabamba']]) {
    it(`NEGADO: ${id} + «${texto}» se guarda como siempre`, () => {
      const m = conDepartamento(id!, titulo!);
      hablar(m, ANA, mTexto(texto!));
      expect(fichaDe(m)['entrega']['departamento']).toBe(id);
      expect(fichaDe(m)['entrega']['ciudad']).toBe(ciudad);
    });
  }
  it('NEGADO: «Santa Cruz 123» con dep:sc no borra el departamento', () => {
    const m = conDepartamento('dep:sc', 'Santa Cruz');
    hablar(m, ANA, mTexto('Santa Cruz 123'));
    expect(fichaDe(m)['entrega']['departamento']).toBe('dep:sc');
  });
  it('NEGADO: Argentina con «Córdoba, Río Cuarto, Av. Sabattini 120» queda sin cambio', () => {
    const m = crear({ catalogo: CAT_AR, modeloDice: modeloSano((t) => ({ nombre: t })) as Opciones['modeloDice'] });
    hablar(m, ARGENTINO, mTexto('quiero una billetera'));
    hablar(m, ARGENTINO, mToque('entrega:envio', 'Envío'));
    hablar(m, ARGENTINO, mTexto('Córdoba, Río Cuarto, Av. Sabattini 120'));
    const e = fichaDe(m, ARGENTINO)['entrega'];
    expect([e['provincia'], e['ciudad'], e['direccion']]).toEqual(['Córdoba', 'Río Cuarto', 'Av. Sabattini 120']);
  });
});

describe('compuerta del 15/12/2026: una calle con nombre de departamento no es otro destino', () => {
  for (const [id, titulo, texto, ciudad] of [['dep:sc', 'Santa Cruz', 'Montero, calle Cochabamba 45', 'Montero'], ['dep:lp', 'La Paz', 'El Alto, Av. Santa Cruz 120', 'El Alto'], ['dep:tj', 'Tarija', 'Bermejo, barrio Oruro', 'Bermejo'], ['dep:cb', 'Cochabamba', 'Quillacollo, calle La Paz esquina Potosí', 'Quillacollo'], ['dep:sc', 'Santa Cruz', 'Santa Cruz, a la flota que sale a Potosí', 'Santa Cruz']]) {
    it(`${id} + «${texto}» se guarda`, () => {
      const m = conDepartamento(id!, titulo!);
      hablar(m, ANA, mTexto(texto!));
      expect(fichaDe(m)['entrega']['departamento']).toBe(id);
      expect(fichaDe(m)['entrega']['ciudad']).toBe(ciudad);
    });
  }
});
