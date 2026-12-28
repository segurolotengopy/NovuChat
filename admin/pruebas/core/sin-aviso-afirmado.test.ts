import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CARPETA_FLUJOS } from '../lib/flujo.ts';

// La pieza se carga como la carga el nodo Code (sin módulos).
const FUENTE = readFileSync(join(CARPETA_FLUJOS, 'src/core/texto/sin-aviso-afirmado.js'), 'utf8');
const quitar = new Function(`${FUENTE}\nreturn txSinAvisoAlDoctor;`)() as (t: unknown) => string;

describe('sin aviso afirmado', () => {
  it.each([
    ['Llama ya. Ya le avisé al doctor.', 'Llama ya.'],
    ['Llama ya. ya le avise al DOCTOR', 'Llama ya.'],
    ['Llama ya, *ya le avisé al doctor*', 'Llama ya.'],
    ['Llama ya. Ya le hemos avisado al Dr. Ejemplo. Te espera.', 'Llama ya. Te espera.'],
    ['Ya le avisé al doctor, llama ya.', 'llama ya.'],
    ['Ya le avisé al doctor.', ''],
    ['', ''],
  ])('«%s» queda «%s»', (entra, sale) => { expect(quitar(entra)).toBe(sale); });
  it.each(['Llama ya a recepción.', 'Si es urgente, avise al doctor.', 'El doctor ya viene.'])('NIEGA: «%s» no se toca', (t) => { expect(quitar(t)).toBe(t); });
});
