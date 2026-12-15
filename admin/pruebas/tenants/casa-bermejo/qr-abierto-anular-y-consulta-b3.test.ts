/**
 * B3 de la auditoría de venta (14/12/2026), botones de Andres del 15/12/2026. Pieza común: `Flujos/src/modulos/pedidos/pedido-con-qr-abierto.js` (`qa*`).
 *  a. Con el QR abierto, «ya no lo quiero» (o «anula mi pedido») VACÍA el pedido y CIERRA el cobro aunque el modelo repita el pedido o marque `quiereHablar`. Texto del código; 0 mensajes agregados.
 *  b. Con el QR abierto, una pregunta que solo recibiría el recordatorio del QR («la cárcel») pasa con recepción: aviso + botón, el pedido y el QR quedan intactos, sin abrir la ventana de 2 h.
 *     A lo más un aviso cada 30 minutos por cliente (`avisoConsultaMs`). Las preguntas del pago o del comprobante siguen recibiendo el recordatorio.
 * Se prueba NEGANDO. Ningún texto dice «acreditado», «verificado» ni «recibimos tu pago».
 */
import { describe, expect, it } from 'vitest';
import { ANA, crear, hablar, mTexto, mToque, modelo, modeloSano, panelConQr, textos, BILLETERA, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const J = (x: unknown): string => JSON.stringify(x);
const ficha = (m: Mund): Rep => ((m.sd['casabermejo'] ?? {}) as Rep)[ANA] ?? {};
const todo = (t: Turno): string => t.mensajes.map((x) => x.cuerpo + ' ' + J(x.payload)).join(' | ') + ' ' + J(t.avisos);
const hayQr = (t: Turno): boolean => t.mensajes.some((x) => x.tipo === 'image' && /qr/i.test(J(x.payload)));
const idBoton = (t: Turno): string => /"id":"(pedido:confirmar:[a-z0-9]+)"/.exec(t.mensajes.map((x) => J(x.payload)).join(' '))?.[1] ?? 'pedido:confirmar:sin-boton';
const eventos = (t: Turno): string[] => t.llamadas.ingesta.map((x) => String(x['evento'] ?? ''));
const SIN_PAGO = /acreditad|verificad[oa] (el|tu|su) pago|recibimos (tu|su) pago/i;
const conBoton = (t: Turno): boolean => t.mensajes.some((x) => /cta_url/.test(J(x.payload)));

/** Retiro completo y «Confirmar pedido»: el QR abierto. Después de abrirlo, el modelo dice lo que `despues` indique. */
function conQr(despues: Opciones['modeloDice'], o: Opciones = {}): Mund {
  const sano = modeloSano((t) => ({ nombre: t }));
  let qr = false;
  const m = crear({ modeloDice: ((ll: never) => (qr ? (typeof despues === 'function' ? (despues as (x: never) => unknown)(ll) : despues) : sano(ll))) as Opciones['modeloDice'], ...o });
  hablar(m, ANA, mTexto('quiero una billetera'));
  hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
  const resumen = hablar(m, ANA, mTexto('Ana Pérez 4412345 71234567'));
  const q = hablar(m, ANA, mToque(idBoton(resumen), 'Confirmar pedido'));
  expect(hayQr(q)).toBe(true);
  qr = true;
  m.dobles['Traer configuración'] = () => panelConQr(450);
  return m;
}
const repite = (texto = 'Claro, tu pedido sigue igual.', extra: Rep = {}): Opciones['modeloDice'] => modelo(texto, { lineas: BILLETERA, ...extra });

describe('B3a: con el QR abierto, «ya no lo quiero» anula el pedido y cierra el cobro', () => {
  for (const [nombre, dice] of [['el modelo repite el pedido', repite()], ['el modelo devuelve la lista vacía', modelo('Entendido.', { lineas: [] })], ['el modelo marca quiereHablar', modelo('Una persona te ayuda.', { lineas: BILLETERA, quiereHablar: true })]] as [string, Opciones['modeloDice']][]) {
    it(`${nombre}: cobro_cancelado, ficha vacía, «Quité …» y «QR anterior quedó anulado», un mensaje y sin aviso`, () => {
      const m = conQr(dice);
      const t = hablar(m, ANA, mTexto('ya no lo quiero'));
      expect(eventos(t)).toContain('cobro_cancelado');
      expect(ficha(m)['carrito']).toEqual([]);
      expect(ficha(m)['qrHastaMs']).toBe(0);
      expect(t.mensajes).toHaveLength(1);
      expect(textos(t).join(' ')).toMatch(/Quité Billetera de cuero de tu pedido\./);
      expect(textos(t).join(' ')).toMatch(/QR anterior quedó anulado/);
      expect(hayQr(t)).toBe(false);
      expect(t.avisos).toHaveLength(0);
      expect(todo(t)).not.toMatch(SIN_PAGO);
    });
  }
  it('con trato de usted: «Quité … de su pedido.»', () => {
    const m = conQr(repite(), { base: { tratamiento: 'usted' } });
    const t = hablar(m, ANA, mTexto('ya no lo quiero'));
    expect(textos(t).join(' ')).toMatch(/Quité Billetera de cuero de su pedido\./);
  });
  it('«anula mi pedido» también anula aunque el modelo repita el pedido', () => {
    const m = conQr(repite());
    const t = hablar(m, ANA, mTexto('anula mi pedido por favor'));
    expect(eventos(t)).toContain('cobro_cancelado');
    expect(ficha(m)['carrito']).toEqual([]);
  });
  it('el servidor NO cierra el cobro: no_cancelo («no pagues con ese QR», aviso y botón); el QR anterior queda registrado tal cual (mecanismo de siempre de `no_cancelo`)', () => {
    const m = conQr(repite(), { cancelar: 'cae' });
    const qrAntes = J(ficha(m)['qrCarrito']);
    const t = hablar(m, ANA, mTexto('ya no lo quiero'));
    expect(todo(t)).toMatch(/no pagues con ese QR/);
    expect(conBoton(t)).toBe(true);
    expect(J(ficha(m)['qrCarrito'])).toBe(qrAntes);
    expect(todo(t)).not.toMatch(/Quité/);
  });
  it('NEGADO: «cancelar el pedido» con el QR abierto no anula (en Bolivia cancelar es pagar)', () => {
    const m = conQr(repite());
    const t = hablar(m, ANA, mTexto('quiero cancelar el pedido'));
    expect(eventos(t)).not.toContain('cobro_cancelado');
    expect(ficha(m)['carrito']).toEqual([{ id: 'billetera-cuero', cantidad: 1, detalle: '' }]);
  });
  it('NEGADO: «ya no quiero nada más» con el QR abierto no anula', () => {
    const m = conQr(repite());
    const t = hablar(m, ANA, mTexto('ya no quiero nada más, gracias'));
    expect(eventos(t)).not.toContain('cobro_cancelado');
    expect(ficha(m)['carrito']).toHaveLength(1);
  });
  it('NEGADO: sin QR abierto, «ya no lo quiero» con el modelo repitiendo el pedido conserva las líneas', () => {
    const m = crear({ modeloDice: modeloSano((t) => ({ nombre: t })) as Opciones['modeloDice'] });
    hablar(m, ANA, mTexto('quiero una billetera'));
    const t = hablar(m, ANA, mTexto('ya no lo quiero'));
    expect(eventos(t)).not.toContain('cobro_cancelado');
    expect(ficha(m)['carrito']).toHaveLength(1);
  });
});

describe('B3b: con el QR abierto, una pregunta sin respuesta pasa con recepción y el pedido no se pierde', () => {
  const descartada = modelo('Te aviso cuando lo sepa, te llamamos mañana.', { lineas: BILLETERA });
  it('la redacción del modelo se descarta: no_sabe con aviso y botón; carrito y QR intactos; sin cobro_cancelado y sin ventana de 2 h', () => {
    const m = conQr(descartada);
    const qrAntes = ficha(m)['qrHastaMs'];
    const t = hablar(m, ANA, mTexto('¿la billetera es de cuero legítimo?'));
    expect(t.avisos).toHaveLength(1);
    expect(conBoton(t)).toBe(true);
    expect(t.mensajes).toHaveLength(1);
    expect(eventos(t)).not.toContain('cobro_cancelado');
    expect(ficha(m)['carrito']).toHaveLength(1);
    expect(ficha(m)['qrHastaMs']).toBe(qrAntes);
    expect(ficha(m)['derivadoMs'] ?? 0).toBe(0);
    expect(todo(t)).not.toMatch(SIN_PAGO);
    // otra pregunta antes de 30 minutos: el aviso NO se repite
    const t2 = hablar(m, ANA, mTexto('¿la billetera trae caja de regalo?'));
    expect(t2.avisos).toHaveLength(0);
    expect(ficha(m)['carrito']).toHaveLength(1);
  });
  it('NEGADO: con una redacción válida del modelo sale su texto, sin pasar con recepción', () => {
    const m = conQr(modelo('Sí, es de cuero curtido legítimo.', { lineas: BILLETERA }));
    const t = hablar(m, ANA, mTexto('¿la billetera es de cuero legítimo?'));
    expect(t.avisos).toHaveLength(0);
    expect(textos(t).join(' ')).toMatch(/cuero curtido legítimo/);
  });
  for (const pregunta of ['¿cómo pago?', 'ya pagué', '¿les llegó el comprobante?']) {
    it(`NEGADO: «${pregunta}» sigue recibiendo el recordatorio del QR, sin aviso`, () => {
      const m = conQr(descartada);
      const t = hablar(m, ANA, mTexto(pregunta));
      expect(t.avisos).toHaveLength(0);
      expect(textos(t).join(' ')).toMatch(/QR abierto/);
      expect(todo(t)).not.toMatch(SIN_PAGO);
    });
  }
  it('NEGADO: dentro de la ventana de 2 h tras pasar con recepción no se avisa otra vez', () => {
    const m = conQr(descartada);
    ficha(m)['derivadoMs'] = m.ahora() - 60_000;
    const t = hablar(m, ANA, mTexto('¿la billetera es de cuero legítimo?'));
    expect(t.avisos).toHaveLength(0);
  });
});

describe('B3 (revisión del 15/12/2026): quien dice que YA PAGÓ y pide anular pasa con recepción; nada se borra', () => {
  for (const frase of ['ya pagué pero ya no lo quiero', 'ya pagué, anula mi pedido', 'hice el depósito, anulen el pedido', 'ya no lo quiero, devuélvanme mi dinero']) {
    it(`«${frase}»: aviso, botón, pedido y QR intactos`, () => {
      const m = conQr(repite());
      const antes = J(ficha(m)['carrito']);
      const t = hablar(m, ANA, mTexto(frase));
      expect(t.avisos).toHaveLength(1);
      expect(J(t.avisos)).toContain('ya pagó y pide anular');
      expect(conBoton(t)).toBe(true);
      expect(eventos(t)).not.toContain('cobro_cancelado');
      expect(J(ficha(m)['carrito'])).toBe(antes);
      expect(ficha(m)['qrHastaMs']).toBeGreaterThan(0);
      expect(textos(t).join(' ')).not.toMatch(/Quité|anulado/);
      expect(todo(t)).not.toMatch(SIN_PAGO);
    });
  }
});

describe('seguridad del 15/12/2026: otras formas de decir que ya pagó', () => {
  for (const frase of ['ya cancelé, anula mi pedido', 'ya pagamos, anulen el pedido', 'ya realicé el pago, anula mi pedido', 'ya te mandé el comprobante, anula mi pedido', 'mi esposo ya pagó, anula mi pedido']) {
    it(`«${frase}»: un aviso, pedido y QR intactos`, () => {
      const m = conQr(repite());
      const antes = J(ficha(m)['carrito']);
      const t = hablar(m, ANA, mTexto(frase));
      expect(t.avisos).toHaveLength(1);
      expect(eventos(t)).not.toContain('cobro_cancelado');
      expect(J(ficha(m)['carrito'])).toBe(antes);
      expect(ficha(m)['qrHastaMs']).toBeGreaterThan(0);
      expect(todo(t)).not.toMatch(SIN_PAGO);
    });
  }
  it('con DOS piezas y el QR abierto, «el llavero ya no lo quiero» quita solo el llavero', () => {
    const DOS = [...BILLETERA, { id: 'llavero-llama', cantidad: 1 }];
    let qr = false;
    const m = crear({ modeloDice: (() => modelo('Listo.', { lineas: qr ? BILLETERA : DOS })) as unknown as Opciones['modeloDice'] });
    m.sd['casabermejo'] = { [ANA]: { ultimoMs: m.ahora() - 1000, ultimoMensajeMs: m.ahora() - 1000, saludado: true, carrito: DOS.map((l) => ({ ...l })), entrega: { modo: 'Retiro en tienda', nombre: 'Ana Pérez', documento: '4412345', celular: '71234567' }, qrHastaMs: m.ahora() + 3600000, qrCarrito: DOS.map((l) => ({ ...l })) } };
    m.dobles['Traer configuración'] = () => panelConQr(486);
    qr = true;
    hablar(m, ANA, mTexto('el llavero ya no lo quiero'));
    expect((ficha(m)['carrito'] as Rep[]).map((l) => l['id'])).toEqual(['billetera-cuero']);
  });
});
