/**
 * B3 de la auditoría de venta (14/12/2026), botones de Andres del 15/12/2026. Pieza común: `Flujos/src/modulos/pedidos/pedido-con-qr-abierto.js` (`qa*`).
 *  a. (REEMPLAZADO por el botón de Andres del 18/12/2026, «Anula el asistente»: ver el describe B3a) Con el QR abierto, pedir anular el pedido entero («ya no lo quiero», «anula mi pedido») pasaba SIEMPRE con una persona: aviso + botón, el pedido y el QR quedan intactos (segundo botón de Andres del 15/12/2026: una lista de formas de decir «ya pagué» nunca está completa).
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

// BOTÓN DE ANDRES DEL 18/12/2026, «Anula el asistente» (reemplaza la decisión B3a del 15/12): con el QR abierto, anular el pedido entero ya NO pasa con una persona: «Decidir turno» emite el plan `qr_anular`
// y el código anula (la resolución la conecta el integrador de E5/E6 en externo-modelo, con la pieza `sqSalida` del agente D). Con dinero de por medio («ya pagué / yapeé…, anula») sigue pasando con una persona (`pago_y_anula`).
const planDe = (t: Turno): Rep => ((t.porNodo['Decidir turno'] ?? [])[0]?.['plan'] ?? {}) as Rep;
describe('B3a (botón de Andres 18/12/2026): con el QR abierto, anular el pedido entero lo resuelve el asistente; con un pago de por medio, una persona', () => {
  const FRASES = ['ya no lo quiero', 'anula mi pedido por favor', 'quita todo', 'ya no quiero la billetera', 'ya no lo queremos', 'ya yapeé, ya no lo quiero', 'ya yapee, anula mi pedido', 'ya hice el yape, anula mi pedido', 'QR ya hecho, anula mi pedido', 'ya escaneé el QR, anula mi pedido', 'ya tranferi, anula mi pedido', 'ya pge, anula mi pedido', 'anulen', 'anula mi pedido y hazme uno con 2 billeteras'];
  for (const [nombre, dice] of [['el modelo repite el pedido', repite()], ['el modelo devuelve la lista vacía', modelo('Entendido.', { lineas: [] })]] as [string, Opciones['modeloDice']][]) {
    it(`${nombre}: sin pago de por medio, el plan \`qr_anular\` (sin pasar con una persona); con un pago de por medio, un aviso, botón, pedido y QR intactos`, () => {
      for (const frase of FRASES) {
        const m = conQr(dice);
        const antes = J(ficha(m)['carrito']);
        const qrAntes = ficha(m)['qrHastaMs'];
        const t = hablar(m, ANA, mTexto(frase));
        const plan = planDe(t);
        if (plan['tipo'] === 'qr_anular') { expect(t.avisos, frase).toHaveLength(0); expect(todo(t), frase).not.toMatch(SIN_PAGO); continue; }
        expect(plan, frase).toMatchObject({ tipo: 'derivar', motivo: 'pago_y_anula' });
        expect(t.avisos, frase).toHaveLength(1);
        expect(J(t.avisos), frase).toMatch(/anular/);
        expect(conBoton(t), frase).toBe(true);
        expect(t.mensajes, frase).toHaveLength(1);
        expect(eventos(t), frase).not.toContain('cobro_cancelado');
        expect(J(ficha(m)['carrito']), frase).toBe(antes);
        expect(ficha(m)['qrHastaMs'], frase).toBe(qrAntes);
        expect(textos(t).join(' '), frase).not.toMatch(/Quité|anulado/);
        expect(todo(t), frase).not.toMatch(SIN_PAGO);
      }
    });
  }
  it('AFIRMA: «ya no lo quiero», «anula mi pedido por favor», «quita todo» y «anulen» → plan `qr_anular`, sin aviso a recepción', () => {
    for (const frase of ['ya no lo quiero', 'anula mi pedido por favor', 'quita todo', 'anulen']) {
      const t = hablar(conQr(repite()), ANA, mTexto(frase));
      expect(planDe(t)['tipo'], frase).toBe('qr_anular');
      expect(t.avisos, frase).toHaveLength(0);
    }
  });
  it('AFIRMA (integrador E5/E6, 18/12/2026): `qr_anular` cierra el cobro, vacía el pedido y el QR y dice «anulé tu pedido y cerré el QR» en UN mensaje, sin botón de recepción ni ventana de 2 h', () => {
    for (const frase of ['ya no lo quiero', 'anula mi pedido por favor']) {
      const m = conQr(repite());
      const t = hablar(m, ANA, mTexto(frase));
      expect(eventos(t), frase).toContain('cobro_cancelado');
      expect(ficha(m)['carrito'], frase).toEqual([]);
      expect(ficha(m)['qrCarrito'], frase).toEqual([]);
      expect(ficha(m)['qrHastaMs'], frase).toBe(0);
      expect(ficha(m)['derivadoMs'] ?? 0, frase).toBe(0);
      expect(t.mensajes, frase).toHaveLength(1);
      expect(textos(t).join(' '), frase).toMatch(/anulé tu pedido y cerré el QR de cobro/);
      expect(conBoton(t), frase).toBe(false);
      expect(todo(t), frase).not.toMatch(SIN_PAGO);
    }
  });
  it('NEGADO (integrador E5/E6): si el servidor NO cerró el cobro, `qr_anular` no dice «anulé»: pasa con recepción y el pedido queda', () => {
    const m = conQr(repite());
    m.dobles['Avisar al servidor'] = () => ({ ok: false });
    const t = hablar(m, ANA, mTexto('ya no lo quiero'));
    expect(textos(t).join(' ')).not.toMatch(/anulé tu pedido/);
    expect(conBoton(t)).toBe(true);
    expect(ficha(m)['carrito']).toHaveLength(1);
  });
  it('NEGADO (ronda 1 del PR 1366): `qr_anular` con `cancelo === false` usa su intro propia (no «Cambiaste tu pedido»), ofrece pasar con recepción con el botón y conserva la nota de la ficha', () => {
    const m = conQr(repite());
    ficha(m)['nota'] = 'Entregar por la mañana';
    m.dobles['Avisar al servidor'] = () => ({ ok: false });
    const t = hablar(m, ANA, mTexto('ya no lo quiero'));
    const dicho = textos(t).join(' ');
    expect(dicho).toMatch(/no pude cerrar el cobro anterior de tu pedido: no pagues con ese QR/);
    expect(dicho).toMatch(/Escríbele a recepción con el botón/);
    expect(dicho).not.toMatch(/Cambiaste tu pedido|anulé tu pedido/);
    expect(conBoton(t)).toBe(true);
    expect(ficha(m)['carrito']).toHaveLength(1);
    expect(ficha(m)['nota']).toBe('Entregar por la mañana');
    expect(todo(t)).not.toMatch(SIN_PAGO);
  });
  it('NEGADO: «ya yapeé, ya no lo quiero» y «ya tranferi, anula mi pedido» (dinero de por medio) NO son `qr_anular`: pasan con una persona', () => {
    for (const frase of ['ya yapeé, ya no lo quiero', 'ya tranferi, anula mi pedido']) {
      const t = hablar(conQr(repite()), ANA, mTexto(frase));
      expect(planDe(t), frase).toMatchObject({ tipo: 'derivar', motivo: 'pago_y_anula' });
      expect(t.avisos, frase).toHaveLength(1);
    }
  });
  it('NEGADO: «no anules mi pedido» no pasa con una persona', () => {
    expect(hablar(conQr(repite()), ANA, mTexto('no anules mi pedido')).avisos).toHaveLength(0);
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
