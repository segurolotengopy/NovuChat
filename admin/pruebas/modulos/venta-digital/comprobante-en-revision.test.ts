/**
 * `Flujos/src/modulos/venta-digital/comprobante-en-revision.js` (prefijo `cr`; ajuste n.º 11 de Silvana, 18/12/2026). Datos neutros y ficticios.
 * Prohibición dura 3 de NovuChat: un comprobante NO es una acreditación bancaria. Cada regla trae primero su caso NEGADO. 0 mensajes por conversación.
 */
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any;
const f = (r: string): string => join(RAIZ_REPO, 'Flujos', r);
const C = cargarFuente<Record<string, Fn>>(
  [f('src/modulos/venta-digital/cobro.js'), f('src/modulos/venta-digital/diferencias.js'), f('src/modulos/venta-digital/comprobante-en-revision.js')],
  ['crAcredita', 'crSinAcreditar', 'crEnRevision', 'crDiferencias', 'crVuelveAEscribir'],
);
const c = (n: string): Fn => C[n]!;
const AHORA = Date.parse('2026-12-18T15:00:00Z');
const H = 3600_000;
const ficha = (o: Record<string, unknown> = {}) => ({ comprobanteMs: AHORA - H, avisoNoCuadraMs: 0, carrito: [], qrCarrito: [], pedidoCatalogo: '', aliasEstado: '', ...o });

describe('crAcredita / crSinAcreditar: nunca un texto que dé el pago por entrado', () => {
  const ACREDITAN = [
    'Pago acreditado, gracias.', 'Tu pago fue acreditado.', 'Quedó acreditada tu compra.', 'PAGO ACREDITADO', 'Pago verificado.', 'Verificamos tu pago.', 'Tu transferencia fue verificada.',
    'Recibimos tu pago, gracias.', 'Ya recibí tu pago.', 'Recibimos su pago.', 'Pago recibido.', 'Pago confirmado.', 'Tu pedido está pagado.', 'Ya llegó tu dinero.', 'Ya entró tu pago.',
    'Pago acreditado', 'Pago ver­ificado', 'AcreditaDo',
  ];
  it('NEGADO: ninguna de estas frases pasa (con tildes, sin tildes, en mayúsculas)', () => {
    for (const t of ACREDITAN.filter((x) => !x.includes('­'))) {
      expect(c('crAcredita')(t), t).toBe(true);
      expect(() => c('crSinAcreditar')(t), t).toThrow(/prohibición dura 3/);
    }
    expect(c('crAcredita')('PAGO ACREDITADO'.toLowerCase().normalize('NFD'))).toBe(true);
    // Disfraces: una letra cirílica, un carácter invisible entre letras, ancho completo.
    for (const t of ['Pago acr\u0435ditado', 'Pago acre\u200Bditado', 'Pago ver\u200Dificado', 'Ｐago acreditado', 'Recib\u0456mos tu pago']) expect(c('crAcredita')(t), t).toBe(true);
  });
  it('lo honesto pasa tal cual', () => {
    for (const t of ['Tu comprobante ya llegó y los datos coinciden con tu pedido. Recepción lo revisa en su cuenta.', 'Tu comprobante está en revisión con recepción.', 'Llegó el comprobante; NO coinciden, revisar', 'Hay una diferencia: el comprobante dice 100 y tu pedido es de 120.']) {
      expect(c('crAcredita')(t), t).toBe(false);
      expect(c('crSinAcreditar')(t)).toBe(t);
    }
  });
  it('lo que no es texto no es acreditación, y crSinAcreditar lo rechaza en voz alta', () => {
    expect(c('crAcredita')(undefined)).toBe(false);
    expect(() => c('crSinAcreditar')(undefined)).toThrow();
  });
});

describe('crEnRevision: el estado tras el comprobante y su limpieza', () => {
  it('con un comprobante reciente y sin pedido nuevo, está en revisión', () => {
    expect(c('crEnRevision')(ficha(), AHORA)).toBe(true);
  });
  it('NEGADO: sin comprobante, o con un reloj roto, no hay estado', () => {
    expect(c('crEnRevision')(ficha({ comprobanteMs: 0 }), AHORA)).toBe(false);
    expect(c('crEnRevision')(ficha({ comprobanteMs: AHORA + H }), AHORA)).toBe(false);
    expect(c('crEnRevision')(null, AHORA)).toBe(false);
    expect(c('crEnRevision')(ficha(), NaN)).toBe(false);
  });
  it('NEGADO: pasadas 24 horas se limpia solo; antes del límite sigue', () => {
    expect(c('crEnRevision')(ficha({ comprobanteMs: AHORA - 24 * H - 1 }), AHORA)).toBe(false);
    expect(c('crEnRevision')(ficha({ comprobanteMs: AHORA - 24 * H }), AHORA)).toBe(true);
    expect(c('crEnRevision')(ficha({ comprobanteMs: AHORA - 3 * H }), AHORA, 2 * H)).toBe(false);
  });
  it('NEGADO: al empezar un pedido nuevo (carrito, QR, alias abierto o pedido del catálogo) el estado se limpia', () => {
    for (const nuevo of [{ carrito: [{ id: 'p1', cantidad: 1 }] }, { qrCarrito: [{ id: 'p1', cantidad: 1 }] }, { pedidoCatalogo: 'cat_x1' }, { aliasEstado: 'pedido' }, { aliasEstado: 'abierto' }]) {
      expect(c('crEnRevision')(ficha(nuevo), AHORA), JSON.stringify(nuevo)).toBe(false);
    }
    expect(c('crEnRevision')(ficha({ aliasEstado: 'fin' }), AHORA)).toBe(true);
  });
  it('un «no coincide» sigue en revisión aunque el pedido se conserve (no se pide otro comprobante)', () => {
    expect(c('crEnRevision')(ficha({ comprobanteMs: 0, avisoNoCuadraMs: AHORA - H, carrito: [{ id: 'p1', cantidad: 1 }] }), AHORA)).toBe(true);
    expect(c('crEnRevision')(ficha({ comprobanteMs: 0, avisoNoCuadraMs: AHORA - 25 * H }), AHORA)).toBe(false);
  });
});

describe('crDiferencias: TODAS, nunca solo la primera', () => {
  const MONTO = 'El comprobante dice 100 y el pedido es de 120';
  it('una sola diferencia: un texto', () => {
    expect(c('crDiferencias')({}, { diferencias: [MONTO] }, 'BOB')).toBe('el comprobante dice 100 Bs y tu pedido es de 120 Bs');
  });
  it('NEGADO: sin diferencias reconocidas, vacío (nunca «undefined» ni un texto leído de la imagen)', () => {
    expect(c('crDiferencias')({}, { diferencias: [] }, 'BOB')).toBe('');
    expect(c('crDiferencias')({}, { diferencias: ['El depósito figura a Fulano de Tal'] }, 'BOB')).toBe('el nombre del destinatario no coincide con el de la cuenta');
    expect(c('crDiferencias')({}, { diferencias: ['texto cualquiera'] }, 'BOB')).toBe('');
    expect(c('crDiferencias')(null, null, 'BOB')).toBe('');
  });
  it('varias en el cuerpo del servidor: lista completa con el destinatario primero, luego el monto y la fecha', () => {
    const cuerpo = { motivos: ['fecha_anterior', 'monto_menor', 'cuenta_distinta'], montoLeido: 100, importe: 120 };
    expect(c('crDiferencias')(cuerpo, { diferencias: ['El comprobante es anterior al pedido'] }, 'BOB')).toEqual([
      'la cuenta de destino no es la del QR', 'el comprobante dice 100 Bs y tu pedido es de 120 Bs', 'la fecha del comprobante es anterior a tu pedido',
    ]);
  });
  it('si el servidor manda un solo motivo pero r.diferencias trae otra, se dicen las dos (sin repetir)', () => {
    expect(c('crDiferencias')({ motivos: ['monto_menor'], montoLeido: 100, importe: 120 }, { diferencias: [MONTO, 'El comprobante es anterior al pedido'] }, 'BOB')).toEqual([
      'el comprobante dice 100 Bs y tu pedido es de 120 Bs', 'la fecha del comprobante es anterior a tu pedido',
    ]);
  });
  it('NEGADO: ninguna frase de diferencias acredita nada', () => {
    const todas = c('crDiferencias')({ motivos: ['fecha_posterior', 'nombre_distinto', 'destino_no_verificable', 'monto_mayor'], montoLeido: 130, importe: 120 }, { diferencias: [] }, 'ARS');
    expect(Array.isArray(todas) && todas.length === 4).toBe(true);
    for (const t of todas) expect(c('crAcredita')(t), t).toBe(false);
  });
});

describe('crVuelveAEscribir: quien ya envió su comprobante y solo saluda o pregunta por su compra (tramo 3b, 18/12/2026)', () => {
  it('NEGADO: una consulta de producto o de otra cosa NO es «volver a escribir por la compra»', () => {
    for (const t of ['tienen aires de 12000 btu', 'el televisor de 32 es smart', 'cual es el horario', 'quiero comprar una heladera', 'gracias', 'ok', 'listo', 'hmm', '', 'x'.repeat(300)]) expect(c('crVuelveAEscribir')(t), t).toBe(false);
    expect(c('crVuelveAEscribir')(undefined)).toBe(false);
    expect(c('crVuelveAEscribir')(42)).toBe(false);
  });
  it('un saludo suelto o una frase de su compra o su pago sí', () => {
    for (const t of ['buenas', 'hola', 'buenos dias', 'buenas ya realice la compra', 'ya pague', 'ya envie el comprobante', 'como va mi pedido', 'hice la transferencia', 'ya hice el pago', 'novedades de mi compra']) expect(c('crVuelveAEscribir')(t), t).toBe(true);
  });
});
