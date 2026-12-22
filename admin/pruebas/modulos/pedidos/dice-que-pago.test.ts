/**
 * Módulo pedidos · `ipDiceQuePago` (tanda 5 de un comercio de venta digital, ronda de corrección 21/12/2026).
 * «Ya pagué» a secas pide la foto del comprobante; un mensaje con más contenido (pregunta, problema, pedido, pago parcial) o el presente («ya pago con QR») sigue al modelo.
 * Funciones puras sobre texto normalizado (`fvNorm`): cada caso lleva su negado.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';

const { ip, norm } = (() => {
  const f = cargarFuente<{ ipDiceQuePago: (n: string) => boolean; fvNorm: (t: string) => string }>(
    ['Flujos/src/core/sin-agente/ficha-venta.js', 'Flujos/src/modulos/pedidos/intencion-de-pedido.js'], ['ipDiceQuePago', 'fvNorm']);
  return { ip: f.ipDiceQuePago, norm: f.fvNorm };
})();
const dice = (t: string) => ip(norm(t));

describe('ipDiceQuePago', () => {
  it('es verdadera para «ya pagué» a secas y sus formas', () => {
    for (const t of ['Ya pagué', 'Ya les transferí', '¿Ya les llegó mi pago?', 'Ya pagué por QR', 'Hola, ya pagué', 'Listo, ya transferí', 'Acabo de pagar', 'Buenas tardes, ya les pagué', 'Buenos días, ya pagué', 'Buenas noches, ya transferí']) expect(dice(t), t).toBe(true);
  });
  it('NEGADO: el presente no es «ya pagué»', () => {
    for (const t of ['Ya, pago con QR', 'Ya pago', 'ya pago ahora', 'Ya le pago', 'Ya les pago en la tarde']) expect(dice(t), t).toBe(false);
  });
  it('NEGADO: con más contenido (pregunta, pedido, problema, pago parcial) sigue al modelo', () => {
    for (const t of [
      'Ya pagué, ¿cuándo llega?', 'ya pague el pedido, ¿me lo pueden enviar a Cochabamba?', 'Ya les deposité, quiero agregar otra billetera', 'Ya pagué y quiero cambiar la dirección de envío a Sucre',
      'ya pagué pero me cobraron dos veces', 'Hice el pago pero salió error', 'Ya pagué, me equivoqué de monto', 'Ya pagué la mitad', 'No sé si ya pagué', 'ya pagué, no me llegó el QR',
    ]) expect(dice(t), t).toBe(false);
  });
  it('NEGADO: negaciones, anulaciones y mensajes vacíos o largos', () => {
    for (const t of ['Todavía no pagué', 'Ya pagué, quiero anular el pedido', '', 'ya pagué ' + 'x'.repeat(200)]) expect(dice(t), t).toBe(false);
  });
});
