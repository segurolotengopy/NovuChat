/**
 * CASA BERMEJO: NOMBRE Y CELULAR EN EL PEDIDO DE LA CONSOLA (04/12/2026).
 * El mensaje `qr_enviado` lleva `entrega.contacto` {nombre, celular} en el recojo y en el envío (nunca el CI);
 * el envío conserva su `direccion` de siempre. Todo se recorre por la captura real del flujo.
 */
import { describe, expect, it } from 'vitest';
import { ANA, crear, hablar, mTexto, mToque, modeloSano, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
const idsDe = (t: Turno): string[] => t.mensajes.flatMap((x) => ((x.payload['interactive'] as { action?: { buttons?: { reply: { id: string } }[] } } | undefined)?.action?.buttons ?? []).map((b) => b.reply.id));
const confirmaDe = (t: Turno): string | undefined => idsDe(t).find((i) => i.startsWith('pedido:confirmar:'));

function qrDe(modo: 'envio' | 'retiro', datos: string): Record<string, unknown> | undefined {
  const m: Mund = crear({ modeloDice: modeloSano(() => ({})) as Opciones['modeloDice'], base: {} });
  hablar(m, ANA, mTexto('quiero una billetera'));
  hablar(m, ANA, modo === 'envio' ? mToque('entrega:envio', 'Envío') : mToque('entrega:retiro', 'Recojo en tienda'));
  if (modo === 'envio') { hablar(m, ANA, mToque('dep:lp', 'La Paz')); hablar(m, ANA, mTexto('La Paz, oficina Zona Sur')); }
  const resumen = hablar(m, ANA, mTexto(datos));
  const q = hablar(m, ANA, mToque(confirmaDe(resumen)!, 'Confirmar pedido'));
  return q.llamadas.ingesta.find((x) => x['evento'] === 'qr_enviado');
}

describe('qr_enviado lleva el contacto de quien recibe o retira', () => {
  it('recojo: entrega.contacto con nombre y celular, sin dirección y sin CI', () => {
    const ev = qrDe('retiro', 'Ana Pérez 4412345 cel 71234567');
    const e = ev?.['entrega'] as Record<string, unknown>;
    expect(e['tipo']).toBe('retiro');
    expect(e['contacto']).toEqual({ nombre: 'Ana Pérez', celular: '71234567' });
    expect(e).not.toHaveProperty('direccion');
    expect(JSON.stringify(e)).not.toContain('4412345');
  });
  it('negada: sin celular capturado no viaja `celular` (el nombre sí)', () => {
    const m: Mund = crear({ modeloDice: modeloSano(() => ({})) as Opciones['modeloDice'], base: {} });
    hablar(m, ANA, mTexto('quiero una billetera'));
    hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
    const t = hablar(m, ANA, mTexto('Ana pérez 4412345'));
    const ficha = (m.sd['casabermejo'] as Record<string, { entrega: Record<string, string> }>)[ANA];
    expect(ficha?.entrega['celular']).toBe('');
    // Sin el celular el pedido no está completo: no sale `qr_enviado` y nada viaja con `celular`.
    expect(t.llamadas.ingesta.some((x) => x['evento'] === 'qr_enviado')).toBe(false);
    expect(JSON.stringify(t.llamadas.ingesta)).not.toContain('"celular"');
  });
  it('envío: conserva su `direccion` de siempre y suma el contacto', () => {
    const ev = qrDe('envio', 'Ana Pérez 4412345 cel 71234567');
    const e = ev?.['entrega'] as Record<string, unknown>;
    expect(e['tipo']).toBe('envio');
    expect(String(e['direccion'])).toContain('Ana Pérez');
    expect(String(e['direccion'])).toContain('Cel 71234567');
    expect(e['contacto']).toEqual({ nombre: 'Ana Pérez', celular: '71234567' });
  });
});
