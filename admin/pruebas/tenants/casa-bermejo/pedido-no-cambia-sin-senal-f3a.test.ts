/**
 * F3-A (meta cerrada del PR de la batería, puntos 15 y 16; batería del 29/11/2026): el pedido no cambia sin una señal del cliente.
 * 15. Una línea que YA estaba en el pedido solo se quita si el texto del cliente nombra esa pieza (buscador tolerante) o pide vaciar o cancelar; un modelo que devuelve un subconjunto sin esa señal no cambia el pedido.
 * 16. Una línea que dejó de estar disponible entre turnos no se descarta en silencio: el turno la nombra y el resumen muestra el total nuevo.
 * 0 mensajes agregados. Se prueba NEGANDO.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { ANA, catalogoOk, crear, hablar, mTexto, modelo, textos, type Opciones } from './mundo';

type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const pieza = (id: string, nombre: string, area: string, precio: number, extra: J = {}): J => ({ id, nombre, descripcion: nombre, area, precio, moneda: 'BOB', activo: true, precioCentavos: precio * 100, stock: 100, disponible: true, ...extra });
const CAT = [pieza('tv', 'Televisor', 'Televisores', 14017), pieza('parlante', 'Parlante', 'Audio · Parlantes', 1000), pieza('microondas', 'Microondas', 'Cocina · Hornos', 976)];
const linea = (c: number, nombre: string, id: string, pu: string, sub: string): string => `${c} x ${nombre} (cód. ${id}): Bs ${pu} c/u, subtotal Bs ${sub}`;
const TRES = `Hola, quiero comprar estos productos:\n${linea(1, 'Televisor', 'tv', '14.017', '14.017')}\n${linea(2, 'Parlante', 'parlante', '1.000', '2.000')}\n${linea(1, 'Microondas', 'microondas', '976', '976')}\nTotal referencial: Bs 16.993`;
const ficha = (m: ReturnType<typeof crear>): Rep => ((m.sd['casabermejo'] ?? {}) as Rep)[ANA] ?? {};
const ids = (m: ReturnType<typeof crear>): string[] => (ficha(m)['carrito'] as Rep[]).map((l) => `${l.id}x${l.cantidad}`);
const conTres = (modeloDice: Opciones['modeloDice']): ReturnType<typeof crear> => { const m = crear({ catalogo: catalogoOk({}, CAT), modeloDice }); hablar(m, ANA, mTexto(TRES)); return m; };
const SUBCONJUNTO = modelo('Listo.', { lineas: [{ id: 'tv', cantidad: 1 }] });
const TODO_IGUAL = ['tv x1', 'parlante x2', 'microondas x1'].map((x) => x.replace(' x', 'x'));

describe('F3-A (15): un modelo que devuelve un subconjunto SIN señal del cliente no cambia el pedido', () => {
  for (const texto of ['ok, gracias', 'un momento por favor', '¿cómo funciona el envío?', 'listo, ya lo pensé', '¿dónde están ubicados?', '¿tienen garantía?']) {
    it(`«${texto}» con un modelo que devuelve 1 línea: siguen las 3 líneas`, () => {
      const m = conTres(SUBCONJUNTO);
      hablar(m, ANA, mTexto(texto));
      expect(ids(m)).toEqual(TODO_IGUAL);
    });
  }
  it('con un modelo que devuelve el pedido VACÍO sin orden de vaciar, también siguen las 3 líneas (como hoy)', () => {
    const m = conTres(modelo('Listo.', { lineas: [] }));
    hablar(m, ANA, mTexto('ok, gracias'));
    expect(ids(m)).toEqual(TODO_IGUAL);
  });
  it('NEGADO: nombrar la pieza SÍ la quita («quita el microondas»), también con errata («quita el microonda»)', () => {
    for (const frase of ['quita el microondas', 'saca el microondas por favor', 'ya no quiero el microondas']) {
      const m = conTres(modelo('Listo, quité el microondas.', { lineas: [{ id: 'tv', cantidad: 1 }, { id: 'parlante', cantidad: 2 }] }));
      hablar(m, ANA, mTexto(frase));
      expect(ids(m), frase).toEqual(['tvx1', 'parlantex2']);
    }
  });
  it('NEGADO: pedir vaciar o cancelar sí vacía el pedido', () => {
    for (const frase of ['vacía mi pedido', 'ya no quiero nada', 'empezar de nuevo']) {
      const m = conTres(modelo('Listo.', { lineas: [] }));
      hablar(m, ANA, mTexto(frase));
      expect(ids(m), frase).toEqual([]);
    }
  });
  it('NEGADO: cambiar una pieza por otra nombrándola sigue funcionando (el cliente nombra la que sale)', () => {
    const m = conTres(modelo('Listo.', { lineas: [{ id: 'tv', cantidad: 1 }, { id: 'parlante', cantidad: 2 }] }));
    hablar(m, ANA, mTexto('mejor sin el microondas'));
    expect(ids(m)).toEqual(['tvx1', 'parlantex2']);
  });
});

describe('F3-A (15) NEGADO: la señal es nombrar CUALQUIER pieza del pedido; «solo quiero el televisor» recorta como en main', () => {
  const TV = [{ id: 'tv', cantidad: 1 }];
  const PAR = [{ id: 'parlante', cantidad: 2 }];
  const MIC = [{ id: 'microondas', cantidad: 1 }];
  for (const [frase, queda, total] of [['solo quiero el televisor', TV, 'Bs 14.017'], ['deja solo los parlantes', PAR, 'Bs 2.000'], ['mejor solo el microondas', MIC, 'Bs 976']] as const) {
    it(`«${frase}» con un modelo que devuelve solo lo que queda: el pedido se recorta y el resumen trae el total nuevo`, () => {
      const m = conTres(modelo('Actualicé tu pedido.', { lineas: queda }));
      const t = hablar(m, ANA, mTexto(frase));
      expect(ids(m)).toEqual(queda.map((l) => `${l.id}x${l.cantidad}`));
      expect(textos(t).join(' ')).toContain(total);
    });
  }
  it('sin nombrar ninguna pieza ni pedir quitar, el texto «Actualicé tu pedido» del modelo no sale y las 3 líneas siguen', () => {
    const m = conTres(modelo('Actualicé tu pedido.', { lineas: [{ id: 'tv', cantidad: 1 }] }));
    const t = hablar(m, ANA, mTexto('¿hacen envíos a Tarija?'));
    expect(ids(m)).toEqual(TODO_IGUAL);
    expect(textos(t).join(' ')).not.toMatch(/Actualicé/);
  });
});

describe('F3-A (15): un pedido de QUITAR sin nombrar la pieza es señal; se le cree al modelo, como en main (29/11/2026)', () => {
  const DOS = [{ id: 'tv', cantidad: 1 }, { id: 'parlante', cantidad: 2 }];
  for (const frase of ['quita el último', 'saca uno', 'quita eso', 'elimina el último', 'bórralo']) {
    it(`«${frase}» con un modelo que devuelve 2 líneas: quedan 2`, () => {
      const m = conTres(modelo('Listo, lo quité.', { lineas: DOS }));
      hablar(m, ANA, mTexto(frase));
      expect(ids(m)).toEqual(['tvx1', 'parlantex2']);
    });
  }
  for (const frase of ['¿dónde están ubicados?', 'ok, gracias', '¿hacen envíos a Tarija?', '¿tienen garantía?']) {
    it(`NEGADO: «${frase}» (sin pieza ni pedido de quitar) con un modelo que devuelve 1 línea: siguen las 3`, () => {
      const m = conTres(SUBCONJUNTO);
      hablar(m, ANA, mTexto(frase));
      expect(ids(m)).toEqual(TODO_IGUAL);
    });
  }
  // Falso positivo DECLARADO: «sacar» y «retirar» son verbos de quitar aunque la frase hable de otra cosa; ahí se le cree al modelo, igual que en main (sin excepciones por frase).
  it('falso positivo declarado: «¿puedo retirar en tienda?» con un modelo que devuelve 1 línea recorta el pedido, igual que main', () => {
    const m = conTres(SUBCONJUNTO);
    hablar(m, ANA, mTexto('¿puedo retirar en tienda?'));
    expect(ids(m)).toEqual(['tvx1']);
  });
  it('«¿me pueden sacar una factura?» con un modelo que devuelve 1 línea: siguen las 3 (el turno no recorta el pedido)', () => {
    const m = conTres(SUBCONJUNTO);
    hablar(m, ANA, mTexto('¿me pueden sacar una factura?'));
    expect(ids(m)).toEqual(TODO_IGUAL);
  });
});

describe('F3-A (16): una pieza que dejó de estar disponible se nombra; no se descarta en silencio', () => {
  it('pieza agotada entre turnos: el turno la nombra y el resumen trae el total nuevo', () => {
    const m = conTres(modelo('Listo.', { lineas: [{ id: 'tv', cantidad: 1 }, { id: 'parlante', cantidad: 2 }, { id: 'microondas', cantidad: 1 }] }));
    m.dobles['Traer catálogo'] = () => catalogoOk({}, CAT.map((c) => (c['id'] === 'parlante' ? { ...c, stock: 0, disponible: false } : c)));
    const t = hablar(m, ANA, mTexto('ok, gracias'));
    const c = textos(t).join(' ') + JSON.stringify(t.mensajes.map((x) => x.payload));
    expect(c).toContain('"Parlante" ya no está disponible');
    expect(c).toContain('Bs 14.993');   // Televisor 14.017 + Microondas 976
    expect(ids(m)).toEqual(['tvx1', 'microondasx1']);
    expect(c).not.toMatch(/te avisamos|pronto|volver[aá]/i);
  });
  it('NEGADO: sin ninguna pieza perdida el texto no menciona disponibilidad', () => {
    const m = conTres(modelo('Listo.', { lineas: [{ id: 'tv', cantidad: 1 }] }));
    const t = hablar(m, ANA, mTexto('ok, gracias'));
    expect(textos(t).join(' ')).not.toMatch(/ya no est[aá] disponible/);
  });
});
