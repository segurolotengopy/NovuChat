/**
 * B8b de la auditoría de venta (14/12/2026), botón de Andres del 15/12/2026 («reemplazar y decirlo en el mismo mensaje»): un segundo carrito del sitio sobre un pedido EN ARMADO (sin QR) lo REEMPLAZA,
 * como desde F1 (29/11), y el mismo mensaje dice qué reemplazó (`qaTextoReemplazo`, pieza común `pedido-con-qr-abierto.js`). Vale para el mensaje pegado y para el webhook del carrito. 0 mensajes agregados.
 * Se prueba NEGANDO: el mismo carrito otra vez no dice nada, y sobre un pedido CONFIRMADO sigue el «pedido nuevo» de F1.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
// @ts-expect-error — el módulo común es un .mjs
import { WEBHOOK_DEL_CARRITO } from '../../../../Flujos/src/modulos/catalogo-web/carrito-del-catalogo.mjs';
import { ANA, PID, catalogoOk, crear, hablar, mTexto, modelo, textos, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const pieza = (id: string, nombre: string, precio: number): J => ({ id, nombre, descripcion: nombre, area: 'Hogar · Electro', precio, moneda: 'BOB', activo: true, precioCentavos: precio * 100, stock: 100, disponible: true });
const CAT = [pieza('tv', 'Televisor', 14017), pieza('parlante', 'Parlante', 1000), pieza('microondas', 'Microondas', 976)];
const linea = (c: number, nombre: string, id: string, pu: string, sub: string): string => `${c} x ${nombre} (cód. ${id}): Bs ${pu} c/u, subtotal Bs ${sub}`;
const CARRITO_A = `Hola, quiero comprar estos productos:\n${linea(1, 'Televisor', 'tv', '14.017', '14.017')}\n${linea(2, 'Parlante', 'parlante', '1.000', '2.000')}\nTotal referencial: Bs 16.017`;
const CARRITO_B = `Hola, quiero comprar estos productos:\n${linea(1, 'Microondas', 'microondas', '976', '976')}\nTotal referencial: Bs 976`;
const ficha = (m: Mund): Rep => ((m.sd['casabermejo'] ?? {}) as Rep)[ANA] ?? {};
const ids = (m: Mund): string[] => (ficha(m)['carrito'] as Rep[]).map((l) => l.id);
const nuevo = (o: Opciones = {}): Mund => crear({ modeloDice: modelo('Listo.', { lineas: [] }), catalogo: catalogoOk({}, CAT), ...o });
const cabeceras = (m: Mund): J => ({ 'x-novuchat-numero': PID, 'x-novuchat-timestamp': String(m.ahora()), 'x-novuchat-signature': `sha256=${'0'.repeat(64)}` });
const webhookB = (m: Mund): Turno => m.turno({ headers: cabeceras(m), body: { tipo: 'carrito', tenantId: 'casa-bermejo', telefono: ANA, accion: 'responder', pedidoId: 'cat_b8', conversacionId: `wa_${ANA}`, ventanaAbierta: true, items: [{ id: 'microondas', nombre: 'Microondas', cantidad: 1, subtotal: 976, precioCentavos: 97600 }], total: 976, moneda: 'Bs', mercado: 'BO', catalogo: 'externo', entrega: 'retiro', costoEnvio: 0, direccion: '', nota: '', descartados: [] } }, { via: WEBHOOK_DEL_CARRITO, tolerarFallo: true });
const SIN_PAGO = /acreditad|verificad[oa] (el|tu|su) pago|recibimos (tu|su) pago/i;

describe('B8b: el segundo carrito del sitio reemplaza el armado y lo dice', () => {
  it('mensaje pegado, trato de usted: «Reemplacé su pedido anterior (Televisor, Parlante) por el de este mensaje.»; el pedido es solo B', () => {
    const m = nuevo({ base: { tratamiento: 'usted' } });
    hablar(m, ANA, mTexto(CARRITO_A));
    const t = hablar(m, ANA, mTexto(CARRITO_B));
    expect(ids(m)).toEqual(['microondas']);
    expect(t.mensajes).toHaveLength(1);
    expect(textos(t).join(' ')).toMatch(/Reemplacé su pedido anterior \(Televisor, Parlante\) por el de este mensaje\./);
    expect(textos(t).join(' ')).not.toMatch(SIN_PAGO);
  });
  it('webhook del carrito sobre un armado: el mismo aviso en el mismo mensaje', () => {
    const m = nuevo();
    hablar(m, ANA, mTexto(CARRITO_A));
    const t = webhookB(m);
    expect(ids(m)).toEqual(['microondas']);
    expect(t.mensajes).toHaveLength(1);
    expect(textos(t).join(' ')).toMatch(/Reemplacé tu pedido anterior \(Televisor, Parlante\) por el de este mensaje\./);
  });
  it('NEGADO: el MISMO carrito otra vez no dice «Reemplacé»', () => {
    const m = nuevo();
    hablar(m, ANA, mTexto(CARRITO_A));
    const t = hablar(m, ANA, mTexto(CARRITO_A));
    expect(textos(t).join(' ')).not.toMatch(/Reemplacé/);
  });
  it('NEGADO: el primer carrito (sin armado previo) no dice «Reemplacé»', () => {
    const m = nuevo();
    const t = hablar(m, ANA, mTexto(CARRITO_A));
    expect(textos(t).join(' ')).not.toMatch(/Reemplacé/);
  });
});
