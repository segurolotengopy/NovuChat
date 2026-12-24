/**
 * Prueba real del 24/12/2026: lo que el cliente dijo ANTES de tener pedido (recojo, nombre, CI) se volvía a preguntar después de «Sí, hacer pedido».
 * Regla: lo explícito se conserva y se pide solo lo que falta; lo dudoso no entra. Los dos mercados. 0 mensajes agregados. Teléfonos ficticios.
 */
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, CATALOGO, catalogoOk, crear, hablar, mTexto, mToque, modelo, textos, type Opciones } from './mundo';

type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Mund = ReturnType<typeof crear>;
const fichaDe = (m: Mund, tel: string): Rep => ((m.sd['casabermejo'] ?? {}) as Rep)[tel] ?? {};
const PIEZA_AR = { ...CATALOGO[1]!, moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
const LINEA = [{ id: 'billetera-cuero', cantidad: 1 }];

function mundo(mercado: 'BO' | 'AR'): Mund {
  const o: Opciones = {
    conPasoDePedido: true,
    base: { textoLibreParaTodos: 'true' },
    modeloDice: ((ll: unknown) => (JSON.stringify(ll).includes('billetera de cuero') ? modelo('Buena elección.', { lineas: LINEA }) : modelo('¿En qué color lo quieres?'))) as Opciones['modeloDice'],
    ...(mercado === 'AR' ? { catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never) } : {}),
  };
  return crear(o);
}

for (const [mercado, tel, doc] of [['BO', ANA, 'CI 1234567'], ['AR', ARGENTINO, 'DNI 30123456']] as const) {
  describe(`datos dichos antes del pedido (${mercado})`, () => {
    it('AFIRMADA: recojo, nombre y documento dichos antes se conservan y solo se pide el celular', () => {
      const m = mundo(mercado);
      hablar(m, tel, mTexto('Quiero 1 parlante, el más económico. Lo recojo en la tienda'));
      expect(fichaDe(m, tel)['entrega']['modo']).toBe('Retiro en tienda');
      hablar(m, tel, mTexto(`La billetera de cuero. Mi nombre es Andres Prueba, ${doc}`));
      const t = hablar(m, tel, mToque('pro:billetera-cuero', 'Sí, hacer pedido'));
      const e = fichaDe(m, tel)['entrega'];
      expect([e['modo'], e['nombre'], e['documento']]).toEqual(['Retiro en tienda', 'Andres Prueba', doc.split(' ')[1]]);
      expect(t.mensajes).toHaveLength(1);
      expect(textos(t)[0]).toMatch(/celular/);
      expect(textos(t)[0]).not.toMatch(/¿Cómo prefieres|nombre completo\n|A nombre de quién/);
      const fin = hablar(m, tel, mTexto(mercado === 'AR' ? ['cel', '11', '5555', '0101'].join(' ') : 'cel 71234567'));
      expect(textos(fin)[0]).toContain('Andres Prueba');
      expect(textos(fin)[0]).toContain(doc.split(' ')[1]!);
      expect(JSON.stringify(fin.mensajes[0]!.payload)).toContain('Confirmar pedido');
    });

    it('NEGADA: una pregunta, un número sin rótulo, «mi hermano» y dos modos a la vez no se anotan', () => {
      for (const texto of ['¿Puedo recoger en la tienda?', '1234567', 'a nombre de mi hermano', 'Lo recojo en la tienda. Envíenlo a domicilio', '¿Sale a nombre de Ana Pérez?']) {
        const m = mundo(mercado);
        hablar(m, tel, mTexto(texto));
        const e = fichaDe(m, tel)['entrega'] ?? {};
        expect([e['modo'] ?? '', e['nombre'] ?? '', e['documento'] ?? ''], texto).toEqual(['', '', '']);
      }
    });
  });
}

describe('el recojo dicho en el mismo mensaje del pedido conserva la dirección de retiro (CB-33)', () => {
  for (const [mercado, tel] of [['BO', ANA], ['AR', ARGENTINO]] as const) {
    it(`${mercado}: «lo recojo en la tienda» pide los datos y dice dónde retira`, () => {
      const m = crear({ conPasoDePedido: true, base: { textoLibreParaTodos: 'true', ubicacionTienda: 'Calle Ficticia 1' },
        modeloDice: modelo('Buena elección.', { lineas: LINEA }) as Opciones['modeloDice'], ...(mercado === 'AR' ? { catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never) } : {}) });
      const t = hablar(m, tel, mTexto('Quiero una billetera de cuero, lo recojo en la tienda'));
      expect(textos(t)[0]).toContain('Retira en: Calle Ficticia 1');
    });
  }
});

describe('lo dicho antes del pedido se conserva aunque el turno pase con recepción', () => {
  for (const [mercado, tel] of [['BO', ANA], ['AR', ARGENTINO]] as const) {
    it(`${mercado}: con un pase, el modo dicho queda guardado`, () => {
      const m = crear({ conPasoDePedido: true, base: { textoLibreParaTodos: 'true' }, modeloDice: modelo('Lo consulto y te aviso.') as Opciones['modeloDice'],
        ...(mercado === 'AR' ? { catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never) } : {}) });
      const t = hablar(m, tel, mTexto('Quiero un parlante, lo recojo en la tienda'));
      expect(t.avisos).toHaveLength(1);
      expect(fichaDe(m, tel)['entrega']['modo']).toBe('Retiro en tienda');
    });
  }
});
