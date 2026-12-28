/**
 * `Flujos/src/modulos/venta-digital/salida-del-qr-abierto.js` (prefijo `sq`, ajuste n.º 4 de Silvana, botón de Andres 17/12/2026): con el QR ya enviado, una anulación o una pregunta libre SALEN del QR abierto.
 * Se prueba NEGANDO: con dinero de por medio, una negación, un pedido o una pregunta del pago no se anula ni se responde por esta vía. Piezas y textos ficticios. 0 mensajes por conversación.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';
import { join } from 'node:path';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any;
const f = (r: string): string => join(RAIZ_REPO, 'Flujos', r);
const D = cargarFuente<Record<string, Fn>>([f('src/modulos/venta-digital/carrito.js'), f('src/modulos/pedidos/pedido-con-qr-abierto.js'), f('src/modulos/venta-digital/salida-del-qr-abierto.js')], ['vcNorm', 'sqSalida', 'sqConRecordatorio']);
const UNA = ['televisor medio'];
const DOS = ['televisor medio', 'llavero grande'];
const sal = (t: string, nombres: string[] = UNA): string => D['sqSalida']!(t, D['vcNorm']!(t), nombres);

describe('sqSalida: anular', () => {
  it('«ya no lo quiero» y «anula mi pedido» con el QR abierto anulan el pedido', () => {
    for (const t of ['ya no lo quiero', 'Anula mi pedido', 'quiero anular mi pedido', 'cancela todo', 'ya no quiero el pedido', 'quiero empezar de nuevo']) expect(sal(t), t).toBe('anular');
  });
  it('NEGADO: con dinero de por medio («ya pagué y quiero que me devuelvan») lo ve una persona', () => {
    for (const t of ['ya pague, anula mi pedido y devuelvanme el dinero', 'hice la transferencia pero ya no lo quiero', 'quiero un reembolso']) expect(sal(t), t).toBe('');
  });
  it('NEGADO: «no anules mi pedido», «ya no quiero nada más» y quitar UNA pieza de varias no anulan', () => {
    expect(sal('no anules mi pedido')).toBe('');
    expect(sal('ya no quiero nada mas')).toBe('');
    expect(sal('el llavero ya no lo quiero', DOS)).toBe('');
  });
  it('una duda sobre anular («¿puedo anular?») es una pregunta, no una anulación', () => {
    expect(sal('¿puedo anular mi pedido?')).toBe('pregunta');
    expect(sal('como anulo el pedido')).toBe('pregunta');
  });
});

describe('sqSalida: pregunta libre', () => {
  it('una pregunta del producto, del envío o de la garantía sale del QR abierto', () => {
    for (const t of ['¿El televisor es smart?', 'el televisor trae instalacion?', 'cuanto demora el envio', 'tiene garantia', 'es frio y calor?']) expect(sal(t), t).toBe('pregunta');
  });
  it('NEGADO: las preguntas del pago o del comprobante siguen recibiendo el recordatorio del QR', () => {
    for (const t of ['¿dónde envío el comprobante?', 'cómo pago con el QR?', 'puedo pagar por transferencia?']) expect(sal(t), t).toBe('');
  });
  it('NEGADO: una orden de cambiar el pedido no es una pregunta, aunque traiga «?»', () => {
    for (const t of ['quiero agregar otro televisor?', 'cambia el televisor por otro', 'mejor dame dos']) expect(sal(t), t).toBe('');
  });
  it('NEGADO: un mensaje que no es pregunta ni anulación, o vacío, no sale del QR', () => {
    for (const t of ['gracias', 'ok', 'listo', '', 'ya voy a pagar']) expect(sal(t), JSON.stringify(t)).toBe('');
  });
});

describe('sqConRecordatorio', () => {
  const R = 'Tu pedido sigue con el QR abierto. Cuando pagues, envíame la foto del comprobante por este chat.';
  it('la respuesta y la línea del QR salen en un solo mensaje', () => {
    expect(D['sqConRecordatorio']!('Sí, es Smart TV.', R)).toBe('Sí, es Smart TV.\n\n' + R);
  });
  it('sin respuesta, solo la línea; si la respuesta ya nombra el comprobante no se repite', () => {
    expect(D['sqConRecordatorio']!('', R)).toBe(R);
    expect(D['sqConRecordatorio']!('Cuando pagues manda el comprobante.', R)).toBe('Cuando pagues manda el comprobante.');
  });
  it('sin el recordatorio falla en voz alta', () => {
    expect(() => D['sqConRecordatorio']!('Sí.', '')).toThrow(/recordatorio/);
  });
});
