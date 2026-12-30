/**
 * Módulo venta-digital · tanda 5 de un comercio de venta digital (21/12/2026): las formas de hablar de existencias (`vdHablaDeExistencias`), la promesa del modelo que pasa a recepción (`vdPromesaDelModelo`)
 * y los temas propios de la negativa sin respaldo (`redaccion.negativaSinRespaldo.temasAdicionales`). Funciones puras, con datos de un comercio inventado; cada caso lleva su negado.
 */
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { RAIZ_REPO, leerFuentes } from '../../core/fuente-vm';

const LIBS = [
  'Flujos/src/modulos/venta-digital/cobro.js', 'Flujos/src/core/texto/frase.js', 'Flujos/src/core/sin-agente/ficha-venta.js', 'Flujos/src/modulos/venta-digital/ficha.js',
  'Flujos/src/core/texto/filtro-redaccion.js', 'Flujos/src/core/texto/filtro-redaccion-opciones.js', 'Flujos/src/core/texto/negativa-sin-respaldo.js', 'Flujos/src/core/texto/promesa-diferida.js',
  'Flujos/src/modulos/venta-digital/voz-del-guion.js', 'Flujos/src/modulos/venta-digital/texto-de-venta.js',
];
type Fn = (...a: unknown[]) => unknown;
const base = (extra: Record<string, unknown> = {}): Record<string, string> => ({
  redaccion: JSON.stringify({ maximo: 700, maxOraciones: 4, piezasQueParecenPago: [], ...extra }),
});
function fn(b: Record<string, string>, nombre: string): Fn {
  const ctx = Object.assign(Object.create(null) as Record<string, unknown>, { __BASE__: b });
  const previo = "function cnPrimero(n) { return n === 'Config base' ? __BASE__ : null; }\n";
  const f = vm.runInNewContext(`${previo}${leerFuentes(LIBS.map((l) => join(RAIZ_REPO, l)))}\n({ ${nombre} });`, ctx) as Record<string, Fn>;
  return f[nombre]!;
}
const habla = (b: Record<string, string>, t: string) => fn(b, 'vdHablaDeExistencias')(t) as boolean;
const prom = (b: Record<string, string>, t: string) => fn(b, 'vdPromesaDelModelo')(t) as { hay: boolean; resto: string };
const neg = (b: Record<string, string>, t: string, consulta: string) => fn(b, 'vdNegativaSinRespaldo')(t, consulta, []) as { hay: boolean; resto: string };

describe('vdHablaDeExistencias', () => {
  it('es verdadera para las formas de existencias de la lista cerrada', () => {
    for (const t of ['Tenemos dos en tienda.', 'Hay cuatro en La Paz.', 'Tenemos 3 en tienda.', 'Es la única que queda.', 'Quedan pocas unidades.']) {
      expect(habla(base({ sinCantidadesEnPalabras: true }), t), t).toBe(true);
    }
  });
  it('es verdadera para las demás formas de existencias de la ronda de corrección', () => {
    for (const t of ['Tenemos 3 unidades disponibles.', 'Solo quedan dos.']) expect(habla(base({ sinCantidadesEnPalabras: true }), t), t).toBe(true);
  });
  it('NEGADO: un precio, un plazo, una cantidad de modelos o colores, o «agotado» en otro sentido no son existencias', () => {
    for (const t of [
      'La Billetera de cuero cuesta Bs 450 y está disponible en arena y gris.', 'El Chal cuesta Bs 1.200 y está disponible para envío.', 'Tenemos dos colores disponibles: arena y gris.', 'Tenemos 3 modelos disponibles.',
      'Puede elegir entre 3 colores, todos disponibles.', 'El chal de 1 metro, disponible en gris.', 'Envío en 2 días disponible en Santa Cruz.', 'Es la única pieza de vicuña de la colección.',
      'Son los únicos colores que tenemos.', 'Es la última novedad que tenemos.', 'Hay modelos agotados en otros colores, pero este sí.', 'Por ahora no está agotada.', 'Quedan algunos detalles por definir.',
    ]) expect(habla(base({ sinCantidadesEnPalabras: true }), t), t).toBe(false);
  });
  it('NEGADO: con el dato apagado, ninguna lo es', () => {
    for (const t of ['Tenemos dos en tienda.', 'Quedan pocas unidades.']) {
      expect(habla(base({ sinCantidadesEnPalabras: false }), t), t).toBe(false);
      expect(habla(base(), t), t).toBe(false);
    }
  });
  it('NEGADO: no atrapa colores, tiendas, plazos ni descripciones', () => {
    for (const t of ['Tenemos dos colores.', 'Hay tres tiendas.', 'Quedan dos días.', 'Tenemos un chal de vicuña.', 'Hay varios colores.', 'Es una pieza única, tejida a mano.', 'La pieza tiene dos bolsillos.']) {
      expect(habla(base({ sinCantidadesEnPalabras: true }), t), t).toBe(false);
    }
  });
});

describe('vdHablaDeExistencias: ronda 2', () => {
  it('NEGADO: «solo hay/queda/tenemos» sin cantidad y las enumeraciones de variantes no son existencias', () => {
    for (const t of [
      'Solo hay envío nacional por encomienda.', 'Solo tenemos piezas hechas a mano.', 'Solo hay que confirmar el modo de entrega.', 'Solo queda elegir el color.', 'Solo tenemos recojo en tienda en La Paz.',
      'El pedido solo queda cerrado cuando se completa el pago con el QR.', 'Hay dos en el catálogo: la clásica y la de lagarto.', 'Tenemos una en negro y otra en café.', 'Hay uno en gris y otro en arena.',
      'Tenemos dos en color arena.', 'Tenemos una en Calacoto y otra en San Miguel.',
    ]) expect(habla(base({ sinCantidadesEnPalabras: true }), t), t).toBe(false);
  });
  it('sigue verdadera para los positivos', () => {
    for (const t of ['Hay cuatro en La Paz.', 'Tenemos dos en tienda.', 'Solo quedan dos.', 'Quedan pocas unidades.', 'Es la única que queda.', 'Solo queda una.', 'Tenemos tres en stock.']) {
      expect(habla(base({ sinCantidadesEnPalabras: true }), t), t).toBe(true);
    }
  });
});

describe('vdPromesaDelModelo', () => {
  it('con el dato, la promesa de la encargada se detecta y se quita', () => {
    const r = prom(base({ promesaAPase: true }), 'El chal es de baby alpaca. La encargada se lo confirma en breve.');
    expect(r.hay).toBe(true);
    expect(r.resto).toMatch(/baby alpaca/);
    expect(r.resto).not.toMatch(/encargada/);
  });
  it('NEGADO: sin el dato (o en falso), devuelve el texto igual y no hay promesa', () => {
    const t = 'La encargada se lo confirma en breve.';
    expect(prom(base(), t)).toEqual({ hay: false, resto: t });
    expect(prom(base({ promesaAPase: false }), t)).toEqual({ hay: false, resto: t });
  });
  it('NEGADO: lo que el flujo cumple no es promesa', () => {
    expect(prom(base({ promesaAPase: true }), 'Le enviaremos el QR al confirmar su pedido.').hay).toBe(false);
  });
});

describe('redaccion.negativaSinRespaldo.temasAdicionales', () => {
  const TEMAS = ['\\bprecios?\\b', '\\bdescuentos?\\b'];
  it('con los temas, «no podemos ofrecerle un precio distinto» es una negativa sin respaldo', () => {
    expect(neg(base({ negativaSinRespaldo: { respaldos: [], temasAdicionales: TEMAS } }), 'No podemos ofrecerle un precio distinto.', 'Déjemela en 300').hay).toBe(true);
  });
  it('NEGADO: sin los temas no la toma', () => {
    expect(neg(base({ negativaSinRespaldo: { respaldos: [] } }), 'No podemos ofrecerle un precio distinto.', 'Déjemela en 300').hay).toBe(false);
  });
});

describe('datos mal formados fallan en voz alta', () => {
  it('promesaAPase que no es booleano', () => {
    expect(() => habla(base({ promesaAPase: 'si' }), 'Hola.')).toThrow(/promesaAPase/);
  });
  it('temasAdicionales vacío, no lista o con expresión inválida', () => {
    for (const malo of [[], 'precio', [''], ['(']]) {
      expect(() => neg(base({ negativaSinRespaldo: { respaldos: [], temasAdicionales: malo } }), 'Hola.', ''), JSON.stringify(malo)).toThrow(/temasAdicionales/);
    }
  });
});
