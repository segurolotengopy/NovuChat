/**
 * EL RECLAMO DE SILVANA (21/12/2026, defectos 2 y 3), turnos 3 → 4 → 5 de su conversación, con la respuesta del modelo simulada. Se prueba NEGANDO:
 *  2. Con un pedido en curso, «Envío a Cochabamba» (un envío DENTRO del país) NO deriva aunque el modelo ponga `quiereHablar`: se sigue con el pedido y se pide lo que falta.
 *     El envío al exterior y el pedido explícito de una persona siguen derivando.
 *  3. Con un pedido en curso y la entrega incompleta, si el texto del modelo no pasa o el cliente pide el QR, sale el texto que pide los datos que faltan (nunca el respaldo genérico) y,
 *     al completarse la entrega, el QR sale.
 * Mensajes agregados por conversación: 0 (cada turno es UN mensaje).
 */
import { describe, expect, it } from 'vitest';
import type { Mundo } from '../../lib/n8n-de-mentira';
import { ANA, crear, hablar, mTexto, modelo, textos } from './mundo';

const BIL = 'billetera-cuero';
const cuerpo = (t: ReturnType<typeof hablar>) => textos(t).join(' ');
const conBoton = (t: ReturnType<typeof hablar>) => JSON.stringify(t.mensajes[0]?.payload ?? {}).includes('wa.me');
const hayQr = (t: ReturnType<typeof hablar>) => t.mensajes.some((x) => x.tipo === 'image');
const GENERICO = /Cuéntenos un poco más de lo que busca/;
const PIDE = /(Para continuar|para completar|falta|faltan|necesitamos|nos falta)/i;
const LINEAS = [{ id: BIL, cantidad: 1 }];
const COMPLETA = { modo: 'Envío nacional', ciudad: 'Cochabamba', direccion: 'Av. Heroínas 345, centro', nombre: 'Ana Pérez', telefono: '71234567' };

/** El modelo por número de llamada (1 = primer turno): cada elemento es lo que contesta en ese turno. */
function guion(turnos: Record<string, unknown>[]): ReturnType<typeof crear> {
  let n = 0;
  return crear({ modeloDice: () => (turnos[Math.min(n++, turnos.length - 1)] as Record<string, unknown>) });
}
function conPedido(turnos: Record<string, unknown>[]): Mundo {
  const m = guion([modelo('Anotado: 1 Billetera de cuero. ¿Cómo desea recibirla?', { lineas: LINEAS }), ...turnos]);
  hablar(m, ANA, mTexto('quiero 1 billetera de cuero'));
  return m;
}

describe('defecto 2: el envío dentro del país con un pedido en curso no deriva', () => {
  it('«Envío a Cochabamba» con quiereHablar del modelo: sigue el pedido, sin aviso ni botón de recepción', () => {
    const m = conPedido([modelo('Lo verá nuestra encargada.', { lineas: LINEAS, quiereHablar: true })]);
    const t = hablar(m, ANA, mTexto('Envio a cochabamba'));
    expect(t.mensajes).toHaveLength(1);
    expect(t.avisos).toHaveLength(0);
    expect(conBoton(t)).toBe(false);
    expect(cuerpo(t)).not.toMatch(/esto lo atiende directamente nuestra encargada/);
    expect(cuerpo(t)).not.toMatch(/Lo verá nuestra encargada/);
    expect(cuerpo(t)).toMatch(/Billetera de cuero/);
    expect(cuerpo(t)).toMatch(PIDE);
    expect(m.sd['walisuma'] && JSON.stringify(m.sd['walisuma'])).toMatch(/Cochabamba/);
  });
  it('«Quiero que me lo envíen a Sucre» y el modo nacional del modelo, sin ciudad en el texto: sigue', () => {
    const m = conPedido([modelo('Lo verá nuestra encargada.', { lineas: LINEAS, quiereHablar: true, entrega: { modo: 'Envío nacional' } })]);
    const t = hablar(m, ANA, mTexto('mándamelo a Sucre por envío nacional'));
    expect(t.avisos).toHaveLength(0);
    expect(conBoton(t)).toBe(false);
    expect(cuerpo(t)).toMatch(PIDE);
  });
  it('NEGADO: sin pedido en curso ni entrega, `quiereHablar` deriva como siempre', () => {
    const m = guion([modelo('Lo verá nuestra encargada.', { quiereHablar: true })]);
    const t = hablar(m, ANA, mTexto('Envio a cochabamba'));
    expect(t.avisos).toHaveLength(1);
    expect(conBoton(t)).toBe(true);
  });
  it('NEGADO: el cliente pide una persona («quiero hablar con la encargada»): deriva aunque haya pedido', () => {
    const m = conPedido([modelo('Lo verá nuestra encargada.', { lineas: LINEAS, quiereHablar: true })]);
    const t = hablar(m, ANA, mTexto('envio a cochabamba, pero quiero hablar con la encargada'));
    expect(t.avisos).toHaveLength(1);
    expect(conBoton(t)).toBe(true);
  });
  it('NEGADO: un envío FUERA del país con pedido en curso sigue derivando', () => {
    for (const frase of ['Envio a Madrid', 'envio a Estados Unidos', 'envío al exterior']) {
      const m = conPedido([modelo('Lo verá nuestra encargada.', { lineas: LINEAS, quiereHablar: true })]);
      const t = hablar(m, ANA, mTexto(frase));
      expect(t.avisos, frase).toHaveLength(1);
      expect(conBoton(t), frase).toBe(true);
    }
  });
  it('NEGADO: con pedido en curso, una consulta que no es de envío (una pieza que no existe) con quiereHablar sigue derivando', () => {
    const m = conPedido([modelo('Lo verá nuestra encargada.', { lineas: LINEAS, quiereHablar: true })]);
    const t = hablar(m, ANA, mTexto('¿tienen abrigos?'));
    expect(t.avisos).toHaveLength(1);
    expect(conBoton(t)).toBe(true);
  });
});

describe('NEGADO: queja, reclamo, cobro, estafa, factura o cancelación con pedido en curso SIEMPRE derivan, con y sin modo nacional previo', () => {
  const QUEJAS = [
    'tengo una queja, me cobraron dos veces',
    'esto es una estafa',
    'necesito factura con NIT',
    'quiero cancelar mi pedido, estoy molesta',
    'mi envío a Cochabamba nunca llegó, estoy molesta',
  ];
  for (const previo of [false, true]) {
    for (const frase of QUEJAS) {
      it(`${previo ? 'con' : 'sin'} modo nacional previo: «${frase}» deriva con aviso y botón`, () => {
        const turnos = [] as Record<string, unknown>[];
        if (previo) turnos.push(modelo('Anotado, envío nacional.', { lineas: LINEAS, entrega: { modo: 'Envío nacional' } }));
        turnos.push(modelo('Lo verá nuestra encargada.', { lineas: LINEAS, quiereHablar: true, entrega: previo ? { modo: 'Envío nacional' } : {} }));
        const m = conPedido(turnos);
        if (previo) hablar(m, ANA, mTexto('envío nacional por favor'));
        const t = hablar(m, ANA, mTexto(frase));
        expect(t.avisos, frase).toHaveLength(1);
        expect(conBoton(t), frase).toBe(true);
      });
    }
  }
});

describe('defecto 3: con la entrega incompleta se piden los datos y el QR sale al completarse', () => {
  it('«No me pasas qr?» con el texto del modelo rechazado: pide lo que falta, nunca el respaldo genérico', () => {
    const m = conPedido([modelo('Lo verá nuestra encargada.', { lineas: LINEAS, quiereHablar: true }), modelo('Con gusto.', { lineas: LINEAS })]);
    hablar(m, ANA, mTexto('Envio a cochabamba'));
    const t = hablar(m, ANA, mTexto('No me pasas qr?'));
    expect(t.mensajes).toHaveLength(1);
    expect(cuerpo(t)).not.toMatch(GENERICO);
    expect(cuerpo(t)).toMatch(PIDE);
    expect(hayQr(t)).toBe(false);
    expect(t.avisos).toHaveLength(0);
  });
  it('un turno sin novedad en el pedido y con el texto rechazado, con la entrega incompleta, tampoco sale el genérico', () => {
    const m = conPedido([modelo('Con gusto.', { lineas: LINEAS })]);
    const t = hablar(m, ANA, mTexto('ok'));
    expect(cuerpo(t)).not.toMatch(GENERICO);
    expect(cuerpo(t)).toMatch(PIDE);
  });
  it('NEGADO: sin pedido en curso, el texto rechazado sigue siendo el respaldo genérico', () => {
    const m = guion([modelo('Con gusto.')]);
    expect(cuerpo(hablar(m, ANA, mTexto('ok')))).toMatch(GENERICO);
  });
  it('la frase de pedir el QR, con la entrega incompleta, no emite QR y pide lo que falta', () => {
    for (const frase of ['No me pasas qr?', 'pásame el qr', 'manda el qr', 'me mandas el QR por favor', 'quiero el qr']) {
      const m = conPedido([modelo('Con gusto.', { lineas: LINEAS })]);
      const t = hablar(m, ANA, mTexto(frase));
      expect(hayQr(t), frase).toBe(false);
      expect(cuerpo(t), frase).not.toMatch(GENERICO);
      expect(cuerpo(t), frase).toMatch(PIDE);
    }
  });
  it('al completarse la entrega nacional: pide la ubicación y, con el pin, sale el QR', () => {
    const m = conPedido([
      modelo('Lo verá nuestra encargada.', { lineas: LINEAS, quiereHablar: true }),
      modelo('Con gusto.', { lineas: LINEAS }),
      modelo('Perfecto, ya tenemos sus datos.', { lineas: LINEAS, entrega: COMPLETA }),
    ]);
    hablar(m, ANA, mTexto('Envio a cochabamba'));
    hablar(m, ANA, mTexto('No me pasas qr?'));
    const t = hablar(m, ANA, mTexto('Ana Pérez, 71234567, Av. Heroínas 345, centro'));
    expect(hayQr(t) || (t.mensajes[0]?.payload['interactive'] as { type?: string } | undefined)?.type === 'location_request_message').toBe(true);
    const fin = hayQr(t) ? t : hablar(m, ANA, { type: 'location', location: { latitude: -17.39, longitude: -66.16 } });
    expect(hayQr(fin)).toBe(true);
  });
});

describe('«pedir el QR» con la entrega completa cierra el pedido (el rechazo, en pruebas/modulos/pedidos/pedir-el-qr.test.ts)', () => {
  for (const f of ['No me pasas qr?', 'pásame el qr', 'manda el qr', 'me envías el QR']) {
    it(`«${f}»: sale el pedido de ubicación o el QR`, () => {
      const m = conPedido([modelo('Con gusto.', { lineas: LINEAS, entrega: COMPLETA })]);
      const t = hablar(m, ANA, mTexto(f));
      expect(hayQr(t) || (t.mensajes[0]?.payload['interactive'] as { type?: string } | undefined)?.type === 'location_request_message').toBe(true);
    });
  }
});
