/**
 * COBRA AL GUARDAR (22/12/2026, opción A): las comprobaciones puras de `activacion.ts`.
 * Se escriben negando: cada caso malo debe dejar el QR en pausa con su motivo. Y se compara
 * contra `scripts/plataforma/activar-cobro-real.mjs`, que aplica las MISMAS cuatro
 * comprobaciones al encender a mano: si alguien cambia un texto o una condición de un lado,
 * esta prueba avisa (el script es de otra zona y no se toca desde acá).
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { apagadoPorNovuChat, motivosParaNoActivar } from '../../../functions/src/modulos/cobros/activacion.ts';

const HOY = '2026-12-22';
const AFIRMA_PAGO = /acreditad|verificad|recibimos tu pago|pago confirmado/i;
const SCRIPT = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../../../scripts/plataforma/activar-cobro-real.mjs'), 'utf8');

describe('motivosParaNoActivar', () => {
  it('un QR vigente de monto abierto, en venta: sin motivos', () => {
    expect(motivosParaNoActivar({ documento: 'venta', cobroReal: { venceEl: '2027-06-30', montoFijo: null }, senaImporte: undefined, hoy: HOY })).toEqual([]);
  });
  it('QR vencido: en pausa', () => {
    const m = motivosParaNoActivar({ documento: 'venta', cobroReal: { venceEl: '2026-12-21', montoFijo: null }, senaImporte: undefined, hoy: HOY });
    expect(m).toHaveLength(1);
    expect(m[0]).toContain('venció el 2026-12-21');
  });
  it('venta con montoFijo: en pausa', () => {
    expect(motivosParaNoActivar({ documento: 'venta', cobroReal: { venceEl: '2027-06-30', montoFijo: 50 }, senaImporte: undefined, hoy: HOY })).toHaveLength(1);
  });
  it('agendamiento sin senaImporte (ausente, 0, decimal, texto): en pausa', () => {
    for (const s of [undefined, null, 0, 12.5, '50']) {
      expect(motivosParaNoActivar({ documento: 'agendamiento', cobroReal: { venceEl: '2027-06-30', montoFijo: null }, senaImporte: s, hoy: HOY }), String(s)).toHaveLength(1);
    }
  });
  it('agendamiento con montoFijo distinto de la seña: en pausa; igual: activa', () => {
    expect(motivosParaNoActivar({ documento: 'agendamiento', cobroReal: { venceEl: '2027-06-30', montoFijo: 40 }, senaImporte: 50, hoy: HOY })).toHaveLength(1);
    expect(motivosParaNoActivar({ documento: 'agendamiento', cobroReal: { venceEl: '2027-06-30', montoFijo: 50 }, senaImporte: 50, hoy: HOY })).toEqual([]);
  });
  it('ningún motivo afirma un pago', () => {
    const todos = [
      ...motivosParaNoActivar({ documento: 'venta', cobroReal: { venceEl: '2020-01-01', montoFijo: 5 }, senaImporte: undefined, hoy: HOY }),
      ...motivosParaNoActivar({ documento: 'agendamiento', cobroReal: { venceEl: '2020-01-01', montoFijo: 5 }, senaImporte: undefined, hoy: HOY }),
    ];
    expect(todos.length).toBeGreaterThan(0);
    for (const t of todos) expect(t).not.toMatch(AFIRMA_PAGO);
  });
});

describe('apagadoPorNovuChat', () => {
  const ts = (ms: number) => ({ toMillis: () => ms });
  it('sin apagadoEn: no', () => { expect(apagadoPorNovuChat(undefined)).toBe(false); expect(apagadoPorNovuChat({ activadoEn: ts(5) })).toBe(false); });
  it('apagadoEn posterior a activadoEn, o sin activadoEn: sí', () => {
    expect(apagadoPorNovuChat({ apagadoEn: ts(10), activadoEn: ts(5) })).toBe(true);
    expect(apagadoPorNovuChat({ apagadoEn: ts(10) })).toBe(true);
  });
  it('encendido de nuevo después de apagar: no', () => {
    expect(apagadoPorNovuChat({ apagadoEn: ts(5), activadoEn: ts(10) })).toBe(false);
  });
});

describe('equivalencia con activar-cobro-real.mjs', () => {
  it('el script contiene las mismas condiciones y los mismos textos', () => {
    for (const fragmento of [
      "qr.venceEl < hoy",
      'Que el comercio cargue uno nuevo antes de encender el cobro.',
      "documento === 'agendamiento' && !(Number.isInteger(importe) && importe > 0)",
      'La seña no tiene importe (`senaImporte`), así que el asistente no pediría nada. ',
      "documento === 'agendamiento' && typeof qr.montoFijo === 'number' && qr.montoFijo !== importe",
      'El banco le cobraría al cliente el monto del QR, el cotejo nunca cuadraría y cada reserva ',
      'Iguale la seña al QR, o que el comercio genere uno de monto abierto.',
      "documento === 'venta' && typeof qr.montoFijo === 'number'",
      'pedido: el banco le cobraría al cliente ese monto y no el del pedido, el cotejo no cuadraría ',
      'ABIERTO en su banco y lo vuelva a cargar en la consola.',
    ]) expect(SCRIPT, fragmento).toContain(fragmento);
  });
});
