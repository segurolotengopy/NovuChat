/**
 * 24/12/2026: «¿El precio incluye el envío?» recibía «¡Sí, enviamos…!» (se leía como incluido): ahora dice primero que el precio es del equipo y el envío se suma aparte, y después la política.
 * «¿Me lo entregan a domicilio?» en Argentina: no hay dato del comercio, lo confirma recepción (aviso y botón). Los dos mercados. 0 mensajes al cliente agregados. Teléfonos ficticios.
 */
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, CATALOGO, catalogoOk, crear, hablar, mTexto, modelo, sembrarEntrega, textos, type Opciones } from './mundo';

const PIEZA_AR = { ...CATALOGO[1]!, moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
const mundo = (mercado: 'BO' | 'AR', o: Opciones = {}) => crear({ base: { textoLibreParaTodos: 'true' }, ...(mercado === 'AR' ? { catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never) } : {}), ...o });
const APARTE = 'El precio publicado es solo por el equipo; el envío se suma aparte.';

for (const [mercado, tel, pais] of [['BO', ANA, 'Bolivia'], ['AR', ARGENTINO, 'Argentina']] as const) {
  describe(`¿el precio incluye el envío? (${mercado})`, () => {
    for (const pregunta of ['¿El precio incluye el envío?', 'el precio es con envío incluido?', '¿El precio final ya incluye el envío?', '¿Está incluido el envío?', '¿El envío es gratis?']) {
      it(`AFIRMADA: «${pregunta}» → primero que se suma aparte y después la política`, () => {
        const t = hablar(mundo(mercado), tel, mTexto(pregunta));
        expect(t.mensajes).toHaveLength(1);
        const x = textos(t)[0]!;
        expect(x).toContain(APARTE);
        expect(x).toContain(`toda ${pais}`);
        expect(x.indexOf(APARTE)).toBeLessThan(x.indexOf('enviamos'));
        expect(x).not.toMatch(/Bs \d|ARS \d|\$ ?\d/);
      });
    }
    it('NEGADA: «¿Hacen envíos?» sigue igual, sin la frase', () => {
      expect(textos(hablar(mundo(mercado), tel, mTexto('¿Hacen envíos?')))[0]).not.toContain(APARTE);
    });
  });
}

describe('con el pedido ya anotado en Argentina', () => {
  it('AFIRMADA: dice que se suma aparte', () => {
    const m = mundo('AR', { modeloDice: (() => modelo('Anotado.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] })) as Opciones['modeloDice'] });
    hablar(m, ARGENTINO, mTexto('quiero una billetera'));
    sembrarEntrega(m, ARGENTINO, { modo: 'Envío', provincia: 'Salta', ciudad: 'Tartagal', direccion: 'Av. Uno 120', nombre: 'Ana Pérez', documento: '30123456', celular: ['11', '5555', '0101'].join('') });
    expect(textos(hablar(m, ARGENTINO, mTexto('quiero pagar')))[0]).toContain('Anoté tu pedido');
    const t = hablar(m, ARGENTINO, mTexto('¿El precio incluye el envío?'));
    expect(t.mensajes).toHaveLength(1);
    expect(textos(t)[0]).toContain(APARTE);
    expect(textos(t)[0]!.startsWith(APARTE)).toBe(true);
    expect(textos(t)[0]).toContain('El costo exacto del envío lo cotiza recepción');
    expect(t.avisos).toHaveLength(1);
  });
});

describe('¿me lo entregan a domicilio?', () => {
  for (const pregunta of ['¿Me lo entregan a domicilio?', '¿hacen entregas a domicilio?', '¿Me lo pueden llevar a mi casa?']) {
    it(`AFIRMADA (AR): «${pregunta}» → lo confirma recepción, con botón y aviso`, () => {
      const t = hablar(mundo('AR'), ARGENTINO, mTexto(pregunta));
      expect(t.mensajes).toHaveLength(1);
      expect(t.avisos).toHaveLength(1);
      expect(textos(t)[0]).toContain('La entrega a domicilio la confirma recepción.');
      expect(textos(t)[0]).not.toMatch(/Andreani/);
      expect(t.mensajes[0]!.payload).toHaveProperty('type', 'interactive');
    });
  }
  it('NEGADA (BO): sin cambio, sin aviso', () => {
    const t = hablar(mundo('BO'), ANA, mTexto('¿Me lo entregan a domicilio?'));
    expect(t.avisos).toHaveLength(0);
    expect(textos(t)[0]).not.toContain('la confirma recepción');
  });
  it('NEGADA (AR): «Envío a domicilio» sin preguntar es una elección, no una derivación', () => {
    expect(hablar(mundo('AR'), ARGENTINO, mTexto('Envío a domicilio')).avisos).toHaveLength(0);
  });
});

describe('el prompt de cada mercado manda no decir que una ciudad no existe', () => {
  for (const [mercado, tel] of [['BO', ANA], ['AR', ARGENTINO]] as const) {
    it(`AFIRMADA (${mercado}): la línea llega al modelo`, () => {
      let pedido = '';
      hablar(mundo(mercado, { modeloDice: ((ll: unknown) => { pedido = JSON.stringify(ll); return modelo('Con gusto.'); }) as Opciones['modeloDice'] }), tel, mTexto('quiero saber sobre los parlantes para una fiesta'));
      expect(pedido).toContain('Nunca digas que una ciudad no existe o está fuera de zona.');
    });
  }
});
