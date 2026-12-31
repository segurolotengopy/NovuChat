/** La pieza de saludos repetidos no puede costar de más: con «Hola » repetido la expresión anterior se duplicaba con cada repetición. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { compileFunction } from 'node:vm';
import { describe, expect, it } from 'vitest';

const fuente = readFileSync(resolve(__dirname, '../../../Flujos/src/core/texto/saludo-repetido.js'), 'utf8');
const pieza = compileFunction(fuente + '\nreturn stCrear;')() as (n: string) => { sinSaludoDelModelo: (t: string) => string; sinPresentacion: (t: string) => string };
const st = pieza('Tienda de prueba');

describe('saludo repetido: el costo crece con el texto, no con sus lecturas posibles', () => {
  it.each(['Hola ', 'Hola, ', 'Buenas Tardes ', 'Buenos Días ', 'Bienvenido ', 'Buenas Noches, ', 'Ana '])('5.000 veces «%s» en menos de 100 ms', (unidad) => {
    const t = (unidad.startsWith('Ana') ? 'Hola ' : '') + unidad.repeat(5000) + 'x';
    const desde = performance.now();
    st.sinSaludoDelModelo(t);
    st.sinPresentacion(t);
    expect(performance.now() - desde).toBeLessThan(100);
  });
  it.each([
    ['¡Hola Matías, buen día! Tenemos.', 'Tenemos.'],
    ['¡Buenas Tardes Ana! Tenemos.', 'Tenemos.'],
    ['Buenos Días. Tenemos.', 'Tenemos.'],
    ['¡Hola Matías, bienvenido desde Mendoza! 👋 Tenemos.', 'Tenemos.'],
    ['Hola Holanda! Tenemos.', 'Tenemos.'],
    ['Hola, te cuento: hay uno.', 'Te cuento: hay uno.'],
  ])('«%s» → «%s»', (entra, sale) => {
    expect(st.sinSaludoDelModelo(entra)).toBe(sale);
  });
});
