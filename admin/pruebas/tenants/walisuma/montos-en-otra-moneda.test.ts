/**
 * El modelo no dice un importe en otra moneda: con `montosDelCatalogo` todo importe es el precio de una pieza, en
 * bolivianos. La oración que lo trae se quita y lo demás sale. Sobre el JSON ARMADO, con el n8n de mentira. Se escribe negando.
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
    '130 en dólares', 'en dólares 130', '130 Sus', '130,- USD', 'USD (130)', 'USD aprox. 130', '50 US dollars', '5 pesos', 'R$ 50', 'S/ 50', '50, dólares', 'Bs 350 o 50 dólares',
  ])('NIEGA «cuesta %s»: sale el texto fijo, no el del modelo', (monto) => {
    const t = sale(`Con gusto, la marca de prueba cuesta ${monto}.`);
    expect(t).not.toContain('marca de prueba');
    expect(t.length).toBeGreaterThan(50);
  });

  it.each([
    'El precio en dólares es 130.', 'En dólares, 130.', 'En dólares cuesta 50.', '¿En dólares? Son 50.', 'Precio en dólares:\n- 50', 'No cobramos en dólares 50.', 'No cuesta cincuenta en dólares.',
  ])('NIEGA «%s» y lo demás del mensaje sale', (oracion) => {
    const t = sale(`Con gusto le muestro la marca de prueba. ${oracion}\nEs de baby alpaca muy suave.`);
    expect(t).not.toMatch(/d[oó]lares|130|50|cincuenta/);
    expect(t).toContain('marca de prueba. ');
    expect(t).toContain('baby alpaca muy suave.');
  });

  it.each([
    'Precios en dólares:\n- Estola simple: 130\n- Chal telar premium: 200',
    'Le paso los precios en dólares.\n- Estola simple: 130\n- Chal telar premium: 200',
    'En dólares. La estola simple cuesta 130.',
    'La estola simple cuesta 130. El precio está en dólares.',
    'Precios en dólares:\n- Estola simple a 130\n- Chal a 200',
    'Precios en dólares:\n- Estola simple: 130 cada una\n- Chal: 200 cada una',
    'Precios en dólares:\n- Estola simple (130)\n- Chal (200)',
    'En dólares, claro. La estola simple está a 130.',
    'Precios en USD:\n1. Estola simple: 130\n2. Chal telar premium: 200',
  ])('NIEGA la moneda en una oración y la cifra en otra: «%s» no deja un número suelto', (texto) => {
    expect(sale(`Con gusto le muestro la marca de prueba. ${texto}`)).not.toMatch(/130|200|marca de prueba/);
  });

  it('una lista numerada no queda con números sueltos', () => {
    const t = sale('Con gusto le muestro la marca de prueba:\n1. Estola simple\n2. Chal por USD 200\n3. Gorro de alpaca');
    expect(t).not.toMatch(/200|2\. ?(\\n)?3\./);
    expect(t).toContain('3. Gorro de alpaca');
  });

  it('con la otra moneda negada, la lista en bolivianos y el horario salen', () => {
    const t = sale('Con gusto, la marca de prueba tiene precios en bolivianos, no en dólares.\nNuestro horario es de 10:00 a 19:00.');
    expect(t).toContain('no en dólares');
    expect(t).toContain('10:00 a 19:00');
  });

  it('si no queda nada útil, sale el texto fijo y nunca un «Con gusto.» suelto', () => {
    expect(sale('Con gusto. Cuesta USD 50.')).not.toMatch(/Con gusto\."|USD/);
  });

  it.each([
    'nuestros precios están en bolivianos, no en dólares',
    'el anillo de plata tiene 5 g de peso',
    'atendemos de 10 a 19, y las piezas de euforia salen el lunes',
    'son 3 arsenales de color para combinar',
    'trabajamos en bolivianos, no en dólares. Es 100 % baby alpaca',
    'precios en Bs, no en dólares.\nDe 10:00 a 19:00 es nuestro horario',
    'está tejido con 3 pesos distintos de lana',
    'viene en dos pesos: ligero y medio',
    'un dije de sol y dos soles de plata para combinar',
    'fotos reales, talla 40, calle 21 número 8',
    'la chompa es talla 38 EUR',
    'no cobramos ni un dólar más por el empaque',
  ])('deja pasar entero «%s»', (frase) => {
    const ultima = frase.split(/\n|\. /).pop()!;
    const t = sale(`Con gusto, la marca de prueba: ${frase}.`);
    expect(t).toContain('marca de prueba');
    expect(t).toContain(ultima);
  });

  it('NIEGA la demora: un texto largo de espacios, cifras y signos se revisa en menos de un segundo', () => {
    const t0 = Date.now();
    sale('Con gusto ' + '$ '.repeat(900) + '9 '.repeat(900) + ' '.repeat(3000));
    expect(Date.now() - t0).toBeLessThan(1000);
  });
});
