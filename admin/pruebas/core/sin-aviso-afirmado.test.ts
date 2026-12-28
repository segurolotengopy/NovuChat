import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { compileFunction } from 'node:vm';
import { CARPETA_FLUJOS } from '../lib/flujo.ts';

// La pieza se carga como la carga el nodo Code (sin módulos).
const FUENTE = readFileSync(join(CARPETA_FLUJOS, 'src/core/texto/sin-aviso-afirmado.js'), 'utf8');
const quitar = compileFunction(`${FUENTE}\nreturn txSinAvisoAlDoctor;`)() as (t: unknown) => string;

describe('sin aviso afirmado', () => {
  it.each([
    ['Llama ya. Ya le avisé al doctor.', 'Llama ya.'],
    ['Llama ya. ya le avise al DOCTOR', 'Llama ya.'],
    ['Llama ya, *ya le avisé al doctor*', 'Llama ya.'],
    ['Llama ya. Ya le hemos avisado al Dr. Ejemplo. Te espera.', 'Llama ya. Te espera.'],
    ['Ya le avisé al doctor, llama ya.', 'Llama ya.'],
    // Las indicaciones de la misma frase se conservan enteras y bien unidas (revisión del PR 1486).
    ['Toca el botón (ya le avisé al doctor) y ve a la clínica más cercana.', 'Toca el botón y ve a la clínica más cercana.'],
    ['Ya le avisé al doctor: llama al 70000000.', 'Llama al 70000000.'],
    ['Ya le avisé al doctor y toca el botón para hablar con recepción.', 'Toca el botón para hablar con recepción.'],
    ['Ya le avisé al doctor pero toca el botón ahora.', 'Toca el botón ahora.'],
    ['Toca el botón, ya le avisé al doctor, y ve a emergencias.', 'Toca el botón y ve a emergencias.'],
    ['Toca el botón - ya le avisé al doctor - y ve a emergencias.', 'Toca el botón y ve a emergencias.'],
    ['Ya le avisé al doctor e ingresa por la puerta lateral.', 'Ingresa por la puerta lateral.'],
    ['Ya le avisé al doctor, mientras ve a la clínica.', 'Ve a la clínica.'],
    ['Ya le avisé al doctor, así que ve a la clínica.', 'Ve a la clínica.'],
    ['Toca el botón, ya le avisé al doctor, ve a la clínica.', 'Toca el botón, ve a la clínica.'],
    ['Toca el botón y ya le avisé al doctor.', 'Toca el botón.'],
    ['Ya le avisé al doctor para que te llame. Ve a la clínica.', 'Ve a la clínica.'],
    ['Ya le avisé al doctor para que te atienda en la Clínica Ejemplo.', 'Para que te atienda en la Clínica Ejemplo.'],
    ['Ya le avisé al doctor de tu emergencia.\nLlama al 70000000', 'Llama al 70000000.'],
    ['Toca el botón (ya le avisé al doctor, espera ahí) y ve.', 'Toca el botón (espera ahí) y ve.'],
    // Otras formas de la misma afirmación.
    ['Toca el botón. Ya le avisé a la doctora.', 'Toca el botón.'],
    ['Toca el botón. El doctor ya fue avisado.', 'Toca el botón.'],
    ['La doctora ya está avisada, toca el botón.', 'Toca el botón.'],
    ['He avisado al doctor. Toca el botón.', 'Toca el botón.'],
    ['Avisé al doctor. Toca el botón.', 'Toca el botón.'],
    ['Ya le notifiqué al doctor, toca el botón.', 'Toca el botón.'],
    ['Ya le avisé al doctor.', ''],
    ['', ''],
  ])('«%s» queda «%s»', (entra, sale) => { expect(quitar(entra)).toBe(sale); });
  it('un texto enorme no dispara un costo cuadrático', () => {
    const desde = Date.now();
    quitar(`ya${' '.repeat(20000)}(${' '.repeat(20000)}Ya le avisé al doctor. ${'y '.repeat(5000)}`);
    expect(Date.now() - desde).toBeLessThan(2000);
  });
  it.each(['Llama ya a recepción.', 'Si es urgente, avise al doctor.', 'El doctor ya viene.',
    'No le avisé al doctor. Toca el botón.', 'Todavía no he avisado al doctor: toca el botón.', 'Pide que le avise al doctor.', 'El doctor no fue avisado.'])('NIEGA: «%s» no se toca', (t) => { expect(quitar(t)).toBe(t); });
});
