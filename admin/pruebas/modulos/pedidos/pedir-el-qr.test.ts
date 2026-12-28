/**
 * Módulo pedidos · `ipQuierePagar` con el QR pedido por otras palabras (reclamo de Silvana, 21/12/2026: «¿No me pasas qr?»).
 * Funciones puras sobre texto normalizado (`fvNorm`): cada positivo con su negado.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';

const { ip, norm } = (() => {
  const f = cargarFuente<{ ipQuierePagar: (n: string) => boolean; fvNorm: (t: string) => string }>(
    ['Flujos/src/core/sin-agente/ficha-venta.js', 'Flujos/src/modulos/pedidos/intencion-de-pedido.js'], ['ipQuierePagar', 'fvNorm']);
  return { ip: f.ipQuierePagar, norm: f.fvNorm };
})();
const quiere = (t: string) => ip(norm(t));

describe('ipQuierePagar: pedir el QR', () => {
  it('es verdadera para las formas de pedir el QR', () => {
    for (const t of ['No me pasas qr?', '¿No me pasas el QR?', 'pásame el qr', 'Pasame el QR por favor', 'manda el qr', 'me mandas el QR', 'me envías el QR', 'envíame el qr', 'dame el qr', 'quiero el qr', 'necesito el QR', 'quiero pagar', 'me los llevo']) expect(quiere(t), t).toBe(true);
  });
  it('NEGADO: un rechazo del QR o de pagar, no', () => {
    for (const t of ['no quiero el qr', 'No necesito el QR', 'sin qr por favor', 'no me mandes el qr', 'no me pases el qr', 'todavía no quiero pagar', 'aun no quiero confirmar', '¿tienen qr?', 'hola', '']) expect(quiere(t), t).toBe(false);
  });
});
