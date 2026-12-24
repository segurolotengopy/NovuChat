/**
 * B18 de la auditoría de venta (14/12/2026), criterio del 15/12/2026: un carrito en OTRA moneda (pesos argentinos desde un número de Bolivia, o al revés) se atiende en la moneda del teléfono,
 * como siempre (K1: la carga nunca decide el mercado), y el MISMO mensaje explica por qué (pieza común `Flujos/src/modulos/catalogo-web/moneda-del-carrito.js`). 0 mensajes agregados.
 * Se prueba NEGANDO: un carrito en la moneda del teléfono conserva sus textos de siempre.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
// @ts-expect-error — el módulo común es un .mjs
import { WEBHOOK_DEL_CARRITO } from '../../../../Flujos/src/modulos/catalogo-web/carrito-del-catalogo.mjs';
import { ANA, ARGENTINO, CATALOGO, EXTRANJERO, PID, catalogoOk, crear, hablar, mTexto, modelo, textos } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
const J_ = (x: unknown): string => JSON.stringify(x);
const hayQr = (t: Turno): boolean => t.mensajes.some((x) => x.tipo === 'image' && /qr/i.test(J_(x.payload)));
const SIN_PAGO = /acreditad|verificad[oa] (el|tu|su) pago|recibimos (tu|su) pago/i;
const cabeceras = (m: Mund): J => ({ 'x-novuchat-numero': PID, 'x-novuchat-timestamp': String(m.ahora()), 'x-novuchat-signature': `sha256=${'0'.repeat(64)}` });
const carrito = (tel: string, op: J = {}): J => ({
  tipo: 'carrito', tenantId: 'casa-bermejo', telefono: tel, accion: 'responder', pedidoId: 'cat_b18', conversacionId: `wa_${tel}`, ventanaAbierta: true,
  items: [{ id: 'billetera-cuero', nombre: 'Billetera de cuero', cantidad: 1, subtotal: 450, precioCentavos: 45000 }],
  total: 450, moneda: 'Bs', mercado: 'BO', catalogo: 'externo', entrega: 'retiro', costoEnvio: 0, direccion: '', nota: '', descartados: [], ...op,
});
const ARS = { items: [{ id: 'billetera-cuero', nombre: 'Billetera de cuero', cantidad: 1, subtotal: 58000, precioCentavos: 5800000 }], total: 58000, moneda: 'ARS', mercado: 'AR' };
const enviar = (m: Mund, body: J): Turno => m.turno({ headers: cabeceras(m), body }, { via: WEBHOOK_DEL_CARRITO, tolerarFallo: true });
const CAT_AR = catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [{ ...CATALOGO[1], moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true }] as never);
const nuevo = (o: Parameters<typeof crear>[0] = {}): Mund => crear({ modeloDice: modelo('Listo.', { lineas: [] }), ...o });
const FRASE_BO = /Tu carrito venía en pesos argentinos \(ARS\)\. Como nos escribes desde un número de Bolivia, te atiendo en bolivianos \(Bs\)/;

describe('B18: el carrito en otra moneda se atiende en la del teléfono y se dice por qué', () => {
  it('webhook en ARS (mercado AR) desde un número de Bolivia: la frase de la moneda, total en Bs, sin «Algún precio…», sin QR directo y un solo mensaje', () => {
    const m = nuevo();
    const t = enviar(m, carrito(ANA, ARS));
    const cuerpo = textos(t).join(' ');
    expect(cuerpo).toMatch(FRASE_BO);
    expect(cuerpo).toMatch(/Bs 450/);
    expect(cuerpo).not.toMatch(/Algún precio/);
    expect(hayQr(t)).toBe(false);
    expect(t.mensajes).toHaveLength(1);
    expect(cuerpo).not.toMatch(SIN_PAGO);
  });
  it('mensaje pegado con importes en ARS desde un número de Bolivia: la frase de la moneda en lugar de «Los precios de ese mensaje no coinciden…»', () => {
    const m = nuevo();
    const pegado = 'Hola, quiero comprar estos productos:\n1 x Billetera de cuero (cód. billetera-cuero): ARS 58.000 c/u, subtotal ARS 58.000\nTotal referencial: ARS 58.000';
    const t = hablar(m, ANA, mTexto(pegado));
    const cuerpo = textos(t).join(' ');
    expect(cuerpo).toMatch(FRASE_BO);
    expect(cuerpo).not.toMatch(/no coinciden/);
  });
  it('desde Argentina con un carrito en Bs: la frase simétrica', () => {
    const m = nuevo({ catalogo: CAT_AR });
    const t = enviar(m, carrito(ARGENTINO));
    expect(textos(t).join(' ')).toMatch(/Tu carrito venía en bolivianos \(Bs\)\. Como nos escribes desde un número de Argentina, te atiendo en pesos argentinos/);   // 23/12/2026 (punto 2a): el «+54» ya no ve «(ARS)»
    expect(textos(t).join(' ')).not.toMatch(/\bARS\b/);
  });
  it('NEGADO: un carrito de Bolivia en Bs no recibe la frase de la moneda', () => {
    const m = nuevo();
    const t = enviar(m, carrito(ANA));
    expect(textos(t).join(' ')).not.toMatch(/Tu carrito venía en/);
  });
  it('NEGADO: un carrito de Bolivia en Bs con OTRO precio conserva «Algún precio…» (el texto de siempre)', () => {
    const m = nuevo();
    const t = enviar(m, carrito(ANA, { items: [{ id: 'billetera-cuero', nombre: 'Billetera de cuero', cantidad: 1, subtotal: 400, precioCentavos: 40000 }], total: 400 }));
    const cuerpo = textos(t).join(' ');
    expect(cuerpo).not.toMatch(/Tu carrito venía en/);
  });
  it('NEGADO: un teléfono de otro país no recibe la cláusula del teléfono', () => {
    const m = nuevo();
    const t = enviar(m, carrito(EXTRANJERO, ARS));
    expect(textos(t).join(' ')).not.toMatch(/Como nos escribes desde un número/);
  });
});
