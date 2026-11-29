/**
 * F3-B (meta cerrada del PR de la batería, puntos 17 y 18; batería del 29/11/2026): «¿Dónde están ubicados y en qué horario atienden?» es UNA pregunta de la tienda con dos partes: la contesta el CÓDIGO
 * con la dirección y el horario del comercio, sin modelo y sin tocar el pedido en curso. «¿Atienden pedidos por WhatsApp?» NO es esa pregunta. 0 mensajes agregados. Se prueba NEGANDO.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { ANA, catalogoOk, crear, hablar, modelo, mTexto, textos, type Opciones } from './mundo';

type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const DIR = 'Calle Ejemplo 123, zona Centro';
const HORARIO = 'lunes a sábado de 9 a 19';
const TIENDA = { tienda: { direccion: DIR, enlaceMapa: 'https://maps.app.goo.gl/EjemploDePrueba1', horario: HORARIO } };
const pieza = (id: string, nombre: string, precio: number): J => ({ id, nombre, descripcion: nombre, area: 'Hogar · Electro', precio, moneda: 'BOB', activo: true, precioCentavos: precio * 100, stock: 100, disponible: true });
const CAT = [pieza('tv', 'Televisor', 14017), pieza('parlante', 'Parlante', 1000), pieza('microondas', 'Microondas', 976)];
const ADVERSO = modelo('Estamos en Av. Inventada 999 y abrimos las 24 horas.', { lineas: [{ id: 'tv', cantidad: 1 }] });
const abrir = (o: Opciones = {}): ReturnType<typeof crear> => crear({ catalogo: catalogoOk(TIENDA, CAT), modeloDice: ADVERSO, ...o });
const PEDIDO = `Hola, quiero comprar estos productos:\n1 x Televisor (cód. tv): Bs 14.017 c/u, subtotal Bs 14.017\n2 x Parlante (cód. parlante): Bs 1.000 c/u, subtotal Bs 2.000\n1 x Microondas (cód. microondas): Bs 976 c/u, subtotal Bs 976\nTotal referencial: Bs 16.993`;
const llamoAlModelo = (t: ReturnType<typeof hablar>): boolean => t.registro.map((r) => r.nodo).includes('Conversar con el modelo');
const ficha = (m: ReturnType<typeof crear>): Rep => ((m.sd['casabermejo'] ?? {}) as Rep)[ANA] ?? {};

describe('F3-B (17): la pregunta compuesta de dirección y horario la contesta el código', () => {
  for (const frase of ['¿Dónde están ubicados y en qué horario atienden?', 'Dónde están ubicados y en qué horario atienden', '¿Dónde queda y en qué horas atienden?']) {
    it(`«${frase}» sin pedido: UN mensaje con la dirección y el horario, 0 llamadas al modelo`, () => {
      const t = hablar(abrir(), ANA, mTexto(frase));
      expect(t.mensajes).toHaveLength(1);
      const c = JSON.stringify(t.mensajes);
      expect(c).toContain(DIR);
      expect(c).toContain(HORARIO);
      expect(c).not.toMatch(/Inventada|24 horas/);
      expect(llamoAlModelo(t)).toBe(false);
      expect(t.avisos).toHaveLength(0);
    });
    it(`«${frase}» con un pedido de 3 líneas en curso: contesta la tienda y el pedido NO se toca`, () => {
      const m = abrir();
      hablar(m, ANA, mTexto(PEDIDO));
      const antes = JSON.stringify(ficha(m)['carrito']);
      const t = hablar(m, ANA, mTexto(frase));
      const c = JSON.stringify(t.mensajes);
      expect(c).toContain(DIR);
      expect(c).toContain(HORARIO);
      expect(llamoAlModelo(t)).toBe(false);
      expect(JSON.stringify(ficha(m)['carrito'])).toBe(antes);
      expect((ficha(m)['carrito'] as Rep[]).length).toBe(3);
    });
  }
});

describe('F3-B (18) NEGADO: «¿atienden pedidos por WhatsApp?» no dispara la respuesta de dirección y horario', () => {
  for (const frase of ['¿Atienden pedidos por WhatsApp?', '¿atienden pedidos por whatsapp y hacen envíos?']) {
    it(`«${frase}»`, () => {
      const t = hablar(abrir(), ANA, mTexto(frase));
      const c = JSON.stringify(t.mensajes);
      expect(c).not.toContain(DIR);
      expect(c).not.toContain(HORARIO);
    });
  }
  it('NEGADO: solo la ubicación o solo el horario siguen contestando solo lo preguntado', () => {
    expect(textos(hablar(abrir(), ANA, mTexto('¿a qué hora abren?'))).join(' ')).toContain(HORARIO);
    expect(JSON.stringify(hablar(abrir(), ANA, mTexto('¿a qué hora abren?')).mensajes)).not.toContain(DIR);
  });
});
