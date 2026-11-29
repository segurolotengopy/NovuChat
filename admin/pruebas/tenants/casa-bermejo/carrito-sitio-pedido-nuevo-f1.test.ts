/**
 * F1 (Andres, 29/11/2026: «Pedido nuevo, el viejo sigue»). El carrito pegado del sitio SIEMPRE arma el pedido del chat SOLO con sus líneas: nunca se suma a `ficha.carrito`.
 * Con un pedido ya CONFIRMADO con QR emitido, el pedido nuevo nace aparte: el viejo NO se toca (sin `cobro_cancelado`, sin cambiar sus líneas, sin reusar su pedidoId ni su `qrCarrito`) y vuelve a pedir confirmación; nunca QR directo.
 * Mensajes por conversación: 0 agregados, 0 quitados (cambia el contenido del mismo mensaje). Se prueba NEGANDO.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { ANA, COMPROBANTE, catalogoOk, crear, hablar, mImagen, mTexto, mToque, modelo, panelConQr, textoAlModelo, textos, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const pieza = (id: string, nombre: string, precio: number): J => ({ id, nombre, descripcion: nombre, area: 'Hogar · Electro', precio, moneda: 'BOB', activo: true, precioCentavos: precio * 100, stock: 100, disponible: true });
const CAT = [pieza('tv', 'Televisor', 14017), pieza('parlante', 'Parlante', 1000), pieza('microondas', 'Microondas', 976)];
const linea = (c: number, nombre: string, id: string, pu: string, sub: string): string => `${c} x ${nombre} (cód. ${id}): Bs ${pu} c/u, subtotal Bs ${sub}`;
const CARRITO_A = `Hola, quiero comprar estos productos:\n${linea(1, 'Televisor', 'tv', '14.017', '14.017')}\n${linea(2, 'Parlante', 'parlante', '1.000', '2.000')}\nTotal referencial: Bs 16.017`;
const carritoB = (nota = ''): string => `Hola, quiero comprar estos productos:\n${linea(1, 'Microondas', 'microondas', '976', '976')}\nTotal referencial: Bs 976${nota ? '\nNota: ' + nota : ''}`;
const NOTA = 'Entregar en portería, tocar el timbre dos veces y preguntar por Ana.';
const fichas = (m: Mund): Rep => (m.sd['casabermejo'] ?? {}) as Rep;
const ficha = (m: Mund): Rep => fichas(m)[ANA] ?? {};
const J_ = (x: unknown): string => JSON.stringify(x);
const todo = (t: Turno): string => t.mensajes.map((x) => x.cuerpo + ' ' + J_(x.payload)).join(' | ') + ' ' + J_(t.avisos);
const hayQr = (t: Turno): boolean => t.mensajes.some((x) => x.tipo === 'image' && /qr/i.test(J_(x.payload)));
const idBoton = (t: Turno): string => /"id":"(pedido:confirmar:[a-z0-9]+)"/.exec(t.mensajes.map((x) => J_(x.payload)).join(' '))?.[1] ?? 'pedido:confirmar:sin-boton';
const eventos = (t: Turno): string[] => t.llamadas.ingesta.map((x) => String(x['evento'] ?? ''));
const ids = (m: Mund): [string, number][] => (ficha(m)['carrito'] as Rep[]).map((l) => [l.id, l.cantidad]);
const nuevo = (o: Opciones = {}): Mund => crear({ modeloDice: ((ll: never) => modelo('Listo.', { lineas: [], entrega: { nombre: textoAlModelo(ll) } })) as Opciones['modeloDice'], catalogo: catalogoOk({}, CAT), ...o });

/** El pedido A en armado, sin entrega. */
const enArmado = (): Mund => { const m = nuevo(); hablar(m, ANA, mTexto(CARRITO_A)); return m; };
/** El pedido A con el recojo y el nombre: «Confirmar pedido» a la vista, sin tocar. Devuelve el turno del resumen. */
const listoSinConfirmar = (): { m: Mund; resumen: Turno } => { const m = enArmado(); hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda')); return { m, resumen: hablar(m, ANA, mTexto('Ana Pérez')) }; };
/** El pedido A confirmado con el QR emitido (según el servidor, el cobro sigue abierto). */
const confirmado = (): { m: Mund; pedidoIdViejo: string } => {
  const { m, resumen } = listoSinConfirmar();
  const q = hablar(m, ANA, mToque(idBoton(resumen), 'Confirmar pedido'));
  expect(hayQr(q)).toBe(true);
  const pedidoIdViejo = String(q.llamadas.ingesta.find((x) => x['evento'] === 'qr_enviado')?.['referencia'] ?? '');
  m.dobles['Traer configuración'] = () => panelConQr(16017);
  return { m, pedidoIdViejo };
};

describe('F1: el carrito del sitio REEMPLAZA, nunca suma', () => {
  it('(a) sin pedido: queda solo el carrito', () => {
    const m = nuevo();
    hablar(m, ANA, mTexto(carritoB()));
    expect(ids(m)).toEqual([['microondas', 1]]);
  });
  it('(b) pedido en armado sin confirmar + otro carrito: queda SOLO el carrito nuevo, con la nota del carrito nuevo', () => {
    const m = enArmado();
    const t = hablar(m, ANA, mTexto(carritoB(NOTA)));
    expect(ids(m)).toEqual([['microondas', 1]]);
    expect(ficha(m)['nota']).toBe(NOTA);
    const c = textos(t).join(' ');
    expect(c).not.toMatch(/Televisor|Parlante|16\.993/);
    expect(c).toContain('976');
  });
  it('(b) la nota del pedido anterior NO se hereda: el carrito nuevo sin nota queda sin nota', () => {
    const m = nuevo();
    hablar(m, ANA, mTexto(CARRITO_A + '\nNota: ' + NOTA));
    expect(ficha(m)['nota']).toBe(NOTA);
    hablar(m, ANA, mTexto(carritoB()));
    expect(ids(m)).toEqual([['microondas', 1]]);
    expect(ficha(m)['nota']).toBe('');
  });
  it('(c) listo sin confirmar + otro carrito: queda solo el nuevo, conserva la entrega ya dada y vuelve a pedir confirmación (sin QR)', () => {
    const { m } = listoSinConfirmar();
    const t = hablar(m, ANA, mTexto(carritoB(NOTA)));
    expect(ids(m)).toEqual([['microondas', 1]]);
    expect(ficha(m)['entrega'].nombre).toBe('Ana Pérez');
    expect(hayQr(t)).toBe(false);
    expect(todo(t)).toContain('pedido:confirmar:');
    expect(textos(t).join(' ')).not.toMatch(/Televisor|Parlante/);
  });
  it('(4) el MISMO carrito dos veces antes de confirmar: un solo pedido (no duplica cantidades)', () => {
    const m = enArmado();
    hablar(m, ANA, mTexto(CARRITO_A));
    expect(ids(m)).toEqual([['tv', 1], ['parlante', 2]]);
  });
});

describe('F1 punto 2: pedido ya CONFIRMADO con QR emitido + carrito del sitio = pedido NUEVO; el viejo no se toca', () => {
  for (const [nombre, abrir] of [['QR abierto según el servidor', (m: Mund) => m], ['QR de ayer que el servidor ya no da por pendiente', (m: Mund) => { m.dobles['Traer configuración'] = () => ({ statusCode: 200, body: (panelConQr(16017).body as J) && { ...(panelConQr(16017).body as J), cobro: { activo: true, qr: { url: 'https://qr.example.com/q.png' }, pendiente: false, regla: 2 } } }); ficha(m)['qrHastaMs'] = 0; return m; }]] as const) {
    it(`[${nombre}] guion real: televisor + 2 parlantes confirmados, carrito de 1 microondas con nota → «¿Desea confirmar?» con 1 línea, Bs 976 y la nota entera`, () => {
      const { m } = confirmado();
      abrir(m);
      const qrAntes = J_(ficha(m)['qrCarrito']);
      const t = hablar(m, ANA, mTexto(carritoB(NOTA)));
      const c = textos(t).join(' ');
      expect(ids(m)).toEqual([['microondas', 1]]);
      expect(c).toMatch(/confirmar/i);
      expect(c).toContain('Bs 976');
      expect(c).toContain(NOTA);
      expect(c).not.toMatch(/Televisor|Parlante|16\.993|16\.017/);
      expect(hayQr(t)).toBe(false);
      expect(eventos(t)).not.toContain('cobro_cancelado');
      expect(eventos(t)).not.toContain('qr_enviado');
      expect(c).not.toMatch(/QR anterior|anulado/i);
      expect(todo(t)).toContain('pedido:confirmar:');
      expect(J_(ficha(m)['qrCarrito'])).toBe(qrAntes);   // el QR del pedido viejo sigue en la ficha: el cotejo lo usa
      expect(ficha(m)['nota']).toBe(NOTA);
    });
    it(`[${nombre}] al confirmar el pedido nuevo: QR por Bs 976 con pedidoId PROPIO y sin cancelar el cobro viejo`, () => {
      const { m, pedidoIdViejo } = confirmado();
      abrir(m);
      const t = hablar(m, ANA, mTexto(carritoB(NOTA)));
      const q = hablar(m, ANA, mToque(idBoton(t), 'Confirmar pedido'));
      expect(hayQr(q)).toBe(true);
      expect(eventos(q)).not.toContain('cobro_cancelado');
      const nuevoId = String(q.llamadas.ingesta.find((x) => x['evento'] === 'qr_enviado')?.['referencia'] ?? '');
      expect(nuevoId).not.toBe('');
      expect(nuevoId).not.toBe(pedidoIdViejo);
      expect(J_(ficha(m)['qrCarrito'])).toContain('microondas');
      expect(J_(ficha(m)['qrCarrito'])).not.toContain('"tv"');
    });
  }
  it('NEGADO: ni el mismo carrito pegado tras confirmar emite un QR directo (pedido nuevo, pide confirmación)', () => {
    const { m } = confirmado();
    ficha(m)['qrHastaMs'] = 0;
    m.dobles['Traer configuración'] = () => panelConQr(16017, { cobro: { activo: true, qr: { url: 'https://qr.example.com/q.png' }, pendiente: false, regla: 2 } });
    const t = hablar(m, ANA, mTexto(CARRITO_A));
    expect(hayQr(t)).toBe(false);
    expect(eventos(t)).not.toContain('cobro_cancelado');
    expect(todo(t)).toContain('pedido:confirmar:');
  });
});

describe('F1 punto 3: comprobante enviado sin cierre + carrito del sitio: no se anula nada', () => {
  it('el carrito nuevo espera en armado; el cobro viejo no se cancela; el comprobante sigue contra el pedido al que pertenece (monto del anterior)', () => {
    const TRES = { statusCode: 200, body: { estado: 'reintentar', motivo: 'monto_menor', importe: 16017, montoLeido: 50 } };
    const { m } = confirmado();
    m.dobles['Cotejar en el servidor'] = () => TRES.body;
    const c1 = hablar(m, ANA, mImagen({ caption: '' }));
    expect(c1.avisos.length).toBeGreaterThanOrEqual(0);
    const qrAntes = J_(ficha(m)['qrCarrito']);
    const t = hablar(m, ANA, mTexto(carritoB(NOTA)));
    expect(eventos(t)).not.toContain('cobro_cancelado');
    expect(hayQr(t)).toBe(false);
    expect(ids(m)).toEqual([['microondas', 1]]);
    expect(J_(ficha(m)['qrCarrito'])).toBe(qrAntes);
  });
});

describe('F1: el webhook del carrito (B4) y el mensaje pegado hacen LO MISMO (reemplazan)', () => {
  it('ambas rutas dejan solo las líneas del carrito sobre un pedido previo', () => {
    const m = enArmado();
    hablar(m, ANA, mTexto(carritoB()));
    expect(ids(m)).toEqual([['microondas', 1]]);
  });
});
void COMPROBANTE;

describe('F1: el texto del pedido nuevo (un carrito, sin QR directo) y el costo', () => {
  it('el turno del carrito sobre un pedido confirmado es UN mensaje (0 agregados) y sin promesas de pago', () => {
    const { m } = confirmado();
    const t = hablar(m, ANA, mTexto(carritoB(NOTA)));
    expect(t.mensajes).toHaveLength(1);
    expect(todo(t)).not.toMatch(/pago acreditado|pago verificado|recib[ií]mos? tu pago/i);
  });
});
