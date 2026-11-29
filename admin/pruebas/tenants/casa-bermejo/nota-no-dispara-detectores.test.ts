/**
 * LA NOTA DEL CARRITO NO DISPARA LOS DETECTORES DE INTENCIÓN (hallazgo I1 de la revisión formal del PR #1142, 28/11/2026).
 * La nota es texto del cliente PARA el comercio, no una orden al asistente: «con factura por favor», «me hacen descuento?», «regalo corporativo» o «ayuda de una persona»
 * dentro de la línea «Nota:» no deben derivar, ni vaciar el pedido, ni perder la nota, ni abrir la ventana de 2 h.
 * Control positivo: lo que el cliente ESCRIBE fuera de la nota («quiero hablar con una persona») sí deriva. Se prueba NEGANDO.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import type { LlamadaDoble } from '../../lib/n8n-de-mentira';
import { ANA, catalogoOk, crear, hablar, mTexto, modelo, textoAlModelo, textos, type Opciones } from './mundo';

const pieza = (id: string, nombre: string, precio: number): J => ({ id, nombre, descripcion: nombre, area: 'Hogar · Electro', precio, moneda: 'BOB', activo: true, precioCentavos: precio * 100, stock: 100, disponible: true });
const REAL = [pieza('lavadora-9kg', 'Lavadora Samsung 9 kg', 7655), pieza('licuadora-oster', 'Licuadora Oster', 4148)];
const LAV = 'Lavadora Samsung 9 kg';
const linea = (c: number, nombre: string, id: string, pu: string, sub: string): string => `${c} x ${nombre} (cód. ${id}): Bs ${pu} c/u, subtotal Bs ${sub}`;
const pegado = (lineas: string[], total: string, cola = ''): string => `Hola, quiero comprar estos productos:\n${lineas.join('\n')}\nTotal referencial: Bs ${total}${cola}`;
const STD = [linea(2, LAV, 'lavadora-9kg', '7.655', '15.310'), linea(1, 'Licuadora Oster', 'licuadora-oster', '4.148', '4.148')];
const sinPedido: Opciones['modeloDice'] = (ll: LlamadaDoble) => modelo('Listo.', { lineas: [], entrega: /^[A-Za-zÁ-ú ]{3,40}$/.test(textoAlModelo(ll)) ? { nombre: textoAlModelo(ll) } : {} });
const mundo = (o: Opciones = {}) => crear({ modeloDice: sinPedido, catalogo: catalogoOk({}, REAL as never), ...o });
type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const ficha = (m: ReturnType<typeof crear>): Rep => ((m.sd['casabermejo'] ?? {}) as Record<string, Rep>)[ANA] ?? {};

const NOTAS = ['con factura por favor', 'me hacen descuento?', 'regalo corporativo', 'ayuda de una persona', 'quiero hablar con el dueño', 'necesito factura a nombre de la empresa'];

describe('I1: una nota con palabras de factura, descuento, empresa o persona es un DATO, no una orden', () => {
  for (const nota of NOTAS) {
    it(`NEGADO: carrito pegado con «Nota: ${nota}» queda entero, con la nota, sin aviso ni ventana`, () => {
      const m = mundo();
      const t = hablar(m, ANA, mTexto(pegado(STD, '19.458', `\nNota: ${nota}`)));
      const txt = textos(t).join(' ');
      expect(t.avisos.length).toBe(0);
      expect(ficha(m).derivadoMs ?? 0).toBe(0);
      expect(ficha(m).carrito.length).toBe(2);
      expect(ficha(m).carrito.map((l: Rep) => l.cantidad)).toEqual([2, 1]);
      expect(ficha(m).nota).toBe(nota);
      expect(txt).toContain('2 × Lavadora Samsung 9 kg — Bs 15.310');
      expect(txt).toContain('Total: Bs 19.458');
      expect(txt).toContain(`Nota del cliente: ${nota}`);
      expect(txt).not.toMatch(/persona del equipo|Con gusto\. Si necesita algo más/);
    });
  }
  it('POSITIVO: el mismo carrito SIN nota y luego «quiero hablar con una persona» SÍ deriva (aviso y ventana)', () => {
    const m = mundo();
    const t0 = hablar(m, ANA, mTexto(pegado(STD, '19.458')));
    expect(t0.avisos.length).toBe(0);
    expect(ficha(m).carrito.length).toBe(2);
    const t1 = hablar(m, ANA, mTexto('quiero hablar con una persona'));
    expect(t1.avisos.length).toBe(1);
    expect(ficha(m).derivadoMs ?? 0).toBeGreaterThan(0);
  });
});
