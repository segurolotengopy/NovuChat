/**
 * E5, agente D (18/12/2026): los textos y los topes de `Flujos/clientes/casa-bermejo/src/lib/externo-resolver.js` pasan a DATO (`frases` con prefijo `d.` y `ficha.topesCarrito`), sin cambiar una letra de lo que ve el cliente.
 * Los literales de abajo están escritos A MANO, tal como salían del código antes de la extracción (golden). Los datos viven en el fragmento `fragmentos/D.json`, que el integrador junta en `config-base.json`.
 * Se prueba NEGANDO: ningún texto movido queda como literal en el código, y un tope ausente o que no es un entero positivo falla en voz alta.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from '../../../core/fuente-vm';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any;
const D = JSON.parse(readFileSync(join(RAIZ_REPO, 'admin/scripts/datos/casa-bermejo/fragmentos/D.json'), 'utf8')) as { frases: Record<string, string>; ficha: { topesCarrito: Record<string, number> } };
const F = cargarFuente<Record<string, Fn>>([join(RAIZ_REPO, 'Flujos/src/core/texto/frase.js')], ['ctFrase']);
const frase = (k: string, v: Record<string, string | number> = {}): string => F['ctFrase']!(D.frases[k], v);
const FUENTE = readFileSync(join(RAIZ_REPO, 'Flujos/clientes/casa-bermejo/src/lib/externo-resolver.js'), 'utf8');

describe('los textos del resolvedor, idénticos a los de antes', () => {
  it('cada frase `d.` da exactamente el literal que tenía el código', () => {
    expect(frase('d.entregaAnotada', { MODO: 'retiro' }) + ' ').toBe('Anoté la entrega: retiro. ');
    expect(frase('d.corregirListoTu', { MODO: 'envío' })).toBe('Listo, borré tus datos de entrega y conservé el modo (envío).');
    expect(frase('d.corregirListoUsted', { MODO: 'envío' })).toBe('Listo, borré sus datos de entrega y conservé el modo (envío).');
    expect(frase('d.corregirCambiarTu')).toBe('Si prefieres cambiar la entrega, escribe «retiro» o «envío».');
    expect(frase('d.corregirCambiarUsted')).toBe('Si prefiere cambiar la entrega, escriba «retiro» o «envío».');
    expect(frase('d.nombreUnModelo')).toBe('un modelo');
    expect(frase('d.nombreOtrosModelos')).toBe('otros modelos');
    expect(frase('d.carritoRecibido')).toBe('Recibí tu pedido del catálogo.');
    expect(frase('d.carritoNoIncluyo', { LISTA: 'A, B' })).toBe('No pude incluir: A, B (ya no está disponible o no alcanza la cantidad).');
    expect(frase('d.carritoSoloIncluyo', { NOMBRE: 'Pieza', CANTIDAD: 10, PEDIDAS: 51 })).toBe('Pieza: ahora puedo anotar 10 de 51.');
    expect(frase('d.carritoDescartado')).toBe('Algún modelo del pedido no entró porque ya no está disponible.');
    expect(frase('d.datoAnotado', { TITULO: 'Cochabamba' })).toBe('Anoté: Cochabamba.');
    expect(frase('d.pedidoAparteConMonto', { MONTO: 'Bs 120' })).toBe('Este es un pedido nuevo. Tu pedido anterior de Bs 120 sigue pendiente de pago.');
    expect(frase('d.pedidoAparte')).toBe('Este es un pedido nuevo. Tu pedido anterior sigue pendiente de pago.');
  });
  it('NEGADO: ningún texto movido queda como literal en el código; ningún texto dice «acreditado»', () => {
    // Se busca el literal entre comillas simples (los comentarios del código sí nombran esas frases).
    for (const lit of ['Anoté la entrega', 'Listo, borré', ' Si prefieres cambiar', 'Recibí tu pedido', 'No pude incluir', ': solo pude incluir', ': ahora puedo anotar', 'Algún modelo del pedido', 'Este es un pedido nuevo', 'Anoté: ']) expect(FUENTE, lit).not.toContain(`'${lit}`);
    expect(FUENTE).not.toContain("'un modelo'");
    expect(FUENTE).not.toContain("'otros modelos'");
    for (const t of Object.values(D.frases)) expect(t).not.toMatch(/acreditad|verificad[oa] (el|tu|su) pago|recibimos (tu|su) pago/i);
  });
});

describe('los topes del carrito son dato (`ficha.topesCarrito`)', () => {
  /** `vxTopesDelCarrito` cargado solo, con un `vdDato` que devuelve la `ficha` dada (el resto del archivo son declaraciones que no se ejecutan al cargar). */
  const topes = (ficha: unknown): unknown => (vm.runInNewContext(`${FUENTE}\n({ f: () => vxTopesDelCarrito() })`, Object.assign(Object.create(null), { vdDato: () => ficha })) as { f: Fn }).f();
  it('con los datos de Bermejo salen los de siempre: 30 renglones y 50 unidades', () => {
    expect(D.ficha.topesCarrito).toEqual({ maxLineas: 30, maxCantidad: 50 });
    expect(topes(D.ficha)).toEqual({ maxLineas: 30, maxCantidad: 50 });
  });
  it('NEGADO: sin topes, con un cero, un decimal o un texto, falla en voz alta (nunca un tope por omisión)', () => {
    for (const malo of [{}, { topesCarrito: { maxLineas: 0, maxCantidad: 50 } }, { topesCarrito: { maxLineas: 30, maxCantidad: 1.5 } }, { topesCarrito: { maxLineas: '30', maxCantidad: 50 } }, { topesCarrito: null }, null]) {
      expect(() => topes(malo), JSON.stringify(malo)).toThrow(/topes del carrito/);
    }
  });
});
