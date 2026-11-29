/**
 * LA NOTA Y EL CONTRATO DE NOVUTIENDA (28/11/2026): 1 a 500 puntos de código, sin caracteres de control; los SALTOS DE LÍNEA y los TABULADORES se rechazan allá, así que van REEMPLAZADOS POR ESPACIO y se conserva todo el texto.
 * La nota es el texto desde «Nota:» hasta la leyenda «El precio final y el envío se confirman por WhatsApp» (o el fin del mensaje), sin arrastrar la leyenda ni líneas de producto. Sin nota, la clave `nota` se OMITE (no va vacía).
 * Un «Nota: …» suelto escrito en el chat (sin el mensaje pegado del sitio) NO se guarda como nota del pedido. Con una nota distinta en un segundo mensaje pegado, la ficha y el pedido llevan la ÚLTIMA (conducta actual, fijada aquí).
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import type { LlamadaDoble } from '../../lib/n8n-de-mentira';
import { ANA, catalogoOk, crear, hablar, mTexto, mToque, modelo, textoAlModelo, type Opciones } from './mundo';

type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const pieza = (id: string, nombre: string, precio: number): J => ({ id, nombre, descripcion: nombre, area: 'Hogar · Electro', precio, moneda: 'BOB', activo: true, precioCentavos: precio * 100, stock: 10, disponible: true });
const REAL = [pieza('lavadora-9kg', 'Lavadora Samsung 9 kg', 7655)];
const LEYENDA = 'El precio final y el envío se confirman por WhatsApp.';
const pegado = (nota: string | null, cola = ''): string => `Hola, quiero comprar estos productos:\n2 x Lavadora Samsung 9 kg (cód. lavadora-9kg): Bs 7.655 c/u, subtotal Bs 15.310\nTotal referencial: Bs 15.310${nota === null ? '' : '\nNota: ' + nota}${cola}`;
const sinPedido: Opciones['modeloDice'] = (ll: LlamadaDoble) => modelo('Listo.', { lineas: [], entrega: /^[A-Za-zÁ-ú ]{3,40}$/.test(textoAlModelo(ll)) ? { nombre: textoAlModelo(ll) } : {} });
const ids = (t: ReturnType<typeof hablar>): string[] => [...JSON.stringify(t.mensajes.map((x) => x.payload)).matchAll(/"id":"([^"]+)"/g)].map((x) => x[1]!);
const ficha = (m: ReturnType<typeof crear>): J => ((m.sd['casabermejo'] as Record<string, J>)[ANA] as J);
const nuevo = () => crear({ modeloDice: sinPedido, catalogo: catalogoOk({}, REAL as never) });
function alQr(m: ReturnType<typeof crear>): Rep | undefined {
  hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
  const r = hablar(m, ANA, mTexto('Ana Pérez'));
  const q = hablar(m, ANA, mToque(ids(r).find((x) => x.startsWith('pedido:confirmar'))!, 'Confirmar pedido'));
  return q.llamadas.ingesta.find((x) => x['evento'] === 'qr_enviado') as Rep | undefined;
}
const notaDe = (texto: string): string => { const m = nuevo(); hablar(m, ANA, mTexto(texto)); return String(ficha(m)['nota']); };

describe('la nota según el contrato de NovuTienda', () => {
  it('una nota de VARIAS líneas es un solo texto con espacios, entera, sin la leyenda y sin líneas de producto', () => {
    const n = notaDe(pegado('Entregar en la calle 21\ntocar el timbre dos veces\n\ny avisar al llegar', '\n' + LEYENDA));
    expect(n).toBe('Entregar en la calle 21 tocar el timbre dos veces y avisar al llegar');
    expect(n).not.toMatch(/precio final|Lavadora|Total referencial/);
  });
  it('los tabuladores y los retornos de carro pasan a espacio (nunca llegan como control) y se conserva todo el texto', () => {
    const n = notaDe(pegado('color\tnegro\r\ncon\tfunda', '\r\n' + LEYENDA));
    expect(n).toBe('color negro con funda');
    expect(/[\u0000-\u001f\u007f]/.test(n)).toBe(false);
  });
  it('la leyenda no entra, ni pegada a la nota en la misma línea (NEGADO)', () => {
    expect(notaDe(pegado('sin cebolla ' + LEYENDA))).toBe('sin cebolla');
    expect(notaDe(pegado('sin cebolla', '\n\n' + LEYENDA + '\nGracias'))).toBe('sin cebolla');
  });
  it('500 puntos de código entran enteros; 501 se recortan a 500 y se avisa; la clave `nota` del servidor es la misma y sin control', () => {
    const justa = 'ñ'.repeat(250) + '😀'.repeat(250);
    expect(Array.from(notaDe(pegado(justa))).length).toBe(500);
    const m = nuevo();
    const t = hablar(m, ANA, mTexto(pegado('a'.repeat(300) + '\n' + 'b'.repeat(201))));
    expect(Array.from(String(ficha(m)['nota'])).length).toBe(500);
    expect(t.mensajes.map((e) => e.cuerpo).join('\n')).toMatch(/muy larga/);
    const ev = alQr(m);
    expect(ev?.['nota']).toBe(String(ficha(m)['nota']));
    expect(/[\u0000-\u001f\u007f]/.test(String(ev?.['nota']))).toBe(false);
  });
  it('sin nota la clave `nota` se OMITE del evento (no va vacía)', () => {
    const m = nuevo(); hablar(m, ANA, mTexto(pegado(null)));
    const ev = alQr(m);
    expect(ev).toBeDefined();
    expect(Object.prototype.hasOwnProperty.call(ev, 'nota')).toBe(false);
  });
  it('un «Nota: …» suelto escrito en el chat NO se guarda como nota del pedido (la única entrada es el mensaje pegado del sitio)', () => {
    const m = nuevo(); hablar(m, ANA, mTexto(pegado(null)));
    hablar(m, ANA, mTexto('Nota: entregar de noche'));
    expect(ficha(m)['nota']).toBe('');
    const ev = alQr(m);
    expect(Object.prototype.hasOwnProperty.call(ev, 'nota')).toBe(false);
  });
  it('conducta actual con un SEGUNDO mensaje pegado de nota distinta: la ficha y el evento llevan la ÚLTIMA (no la primera); la regla de «conserva la primera» por pedidoId es del servidor', () => {
    const m = nuevo();
    hablar(m, ANA, mTexto(pegado('primera nota')));
    hablar(m, ANA, mTexto(pegado('segunda nota')));
    expect(ficha(m)['nota']).toBe('segunda nota');
    expect(alQr(m)?.['nota']).toBe('segunda nota');
  });
});
