/**
 * El modelo no dice un importe en otra moneda: con `montosDelCatalogo` todo importe es el precio de una pieza, en
 * bolivianos. Sobre el JSON ARMADO, con el n8n de mentira. Se escribe negando.
 */
import { describe, expect, it } from 'vitest';
import * as w from './mundo';

const PREGUNTA = 'quisiera saber algo sobre lo que ofrecen';
function sale(dice: string): string {
  const m = w.crear({ flujo: w.PRODUCCION, panel: w.panelOk(), modeloDice: () => w.modelo(dice) });
  return JSON.stringify(w.hablar(m, w.ANA, w.mTexto(PREGUNTA)).mensajes.map((e) => e.payload));
}

describe('importe en otra moneda en el texto del modelo', () => {
  it.each([
    '$50', '$ 50', '50 $', 'USD 50', '50 USD', 'US$ 50', '$us 50', '50 $us', 'U$S 50', '50 dólares', '*50* dólares', '50 (cincuenta) dólares', 'cincuenta dólares',
    'dos mil dólares', 'USD: 50', '$💵 50', '$🇺🇸 50', '$\u200D50', '＄50', '50 euros', '€ 50', '350 pesos',
    'un dólar', 'un euro', 'treinta y un dólares', 'ciento uno dólares', 'cincuenta $us', 'cincuenta US$', '$ cincuenta', 'cincuenta EUR', 'dólares cincuenta', 'cien pesos',
    '50.- USD', '50 - USD', '50-dólares', 'USD/50', 'USD — 50', 'USD unos 50', '50 "dólares"', '50 dollars', '50 dls', '50 USDT', '5000 CLP', '50 MXN', '50 (USD)', '(USD) 50', 'USD. 50', '50 en dólares', 'en dólares: 50',
  ])('NIEGA «cuesta %s»: sale el texto fijo, no el del modelo', (monto) => {
    const t = sale(`Con gusto, la marca de prueba cuesta ${monto}.`);
    expect(t).not.toContain('marca de prueba');
    expect(t.length).toBeGreaterThan(50);
  });

  it.each([
    'nuestros precios están en bolivianos, no en dólares',
    'el anillo de plata tiene 5 g de peso',
    'atendemos de 10 a 19, y las piezas de euforia salen el lunes',
    'son 3 arsenales de color para combinar',
    'trabajamos en bolivianos, no en dólares. 100 % baby alpaca',
    'precios en Bs, no en dólares.\n10:00 a 19:00 es nuestro horario',
    'precios en bolivianos (no en dólares) (100 % alpaca)',
    'en el catálogo 2026 en dólares no figura ninguna pieza',
    'está tejido con 3 pesos distintos de lana',
    'viene en dos pesos: ligero y medio',
    'el precio está en bolivianos, no en dólares, y es 100 % alpaca',
    'un dije de sol y dos soles de plata para combinar',
    'fotos reales, talla 40, calle 21 número 8',
  ])('deja pasar «%s»', (frase) => { expect(sale(`Con gusto, la marca de prueba: ${frase}.`)).toContain('marca de prueba'); });

  it('NIEGA la demora: un texto largo de espacios, cifras y signos se revisa en menos de un segundo', () => {
    const t0 = Date.now();
    sale('Con gusto ' + '$ '.repeat(900) + '9 '.repeat(900) + ' '.repeat(3000));
    expect(Date.now() - t0).toBeLessThan(1000);
  });
});
