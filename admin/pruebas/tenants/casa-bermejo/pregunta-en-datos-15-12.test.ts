/**
 * B4 de la auditoría de venta (14/12/2026), opción (a) del 15/12/2026: en un paso de DATOS (decisión de Andres del 26/11: el mensaje lo escribe el código), una CONSULTA que el modelo dice no saber
 * pasa con recepción (aviso + botón), sin abrir la ventana de 2 h y conservando el dato que se estaba pidiendo (`pide`). El texto libre del modelo sigue sin salir en los pasos de datos.
 * Se prueba NEGANDO.
 */
import { describe, expect, it } from 'vitest';
import { ANA, BILLETERA, crear, hablar, mTexto, mToque, modelo, textos, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const J = (x: unknown): string => JSON.stringify(x);
const fichaDe = (m: Mund): Rep => ((m.sd['casabermejo'] ?? {}) as Rep)[ANA] ?? {};
const conBoton = (t: Turno): boolean => t.mensajes.some((x) => /cta_url/.test(J(x.payload)));

/** Billetera y «Recojo en tienda»: la ficha pide nombre, documento y celular. Después, el modelo dice `despues`. */
function enDatos(despues: string): Mund {
  let n = 0;
  const m = crear({ modeloDice: (() => { n++; return n === 1 ? modelo('Con gusto, lo anoto.', { lineas: BILLETERA }) : modelo(despues, { lineas: BILLETERA }); }) as Opciones['modeloDice'] });
  hablar(m, ANA, mTexto('quiero una billetera'));
  hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
  expect(fichaDe(m)['pide']).toContain('nombre');
  return m;
}

describe('B4 (a): una consulta en un paso de datos que el modelo no sabe pasa con recepción', () => {
  it('el modelo dice «No tengo esa información»: no_sabe con aviso y botón, sin ventana de 2 h y con `pide` conservado', () => {
    const m = enDatos('No tengo esa información sobre la billetera.');
    const pide = J(fichaDe(m)['pide']);
    const t = hablar(m, ANA, mTexto('¿la billetera es impermeable?'));
    expect(t.avisos).toHaveLength(1);
    expect(conBoton(t)).toBe(true);
    expect(fichaDe(m)['derivadoMs'] ?? 0).toBe(0);
    expect(J(fichaDe(m)['pide'])).toBe(pide);
    expect(textos(t).join(' ')).not.toMatch(/No tengo esa información/);
  });
  it('NEGADO: una consulta con una respuesta del modelo que no niega: el paso se vuelve a pedir como hoy, sin aviso', () => {
    const m = enDatos('Es de cuero curtido.');
    const t = hablar(m, ANA, mTexto('¿la billetera es impermeable?'));
    expect(t.avisos).toHaveLength(0);
    expect(textos(t).join(' ')).toMatch(/nombre/i);
  });
  it('NEGADO: el dato sin pregunta se captura como siempre', () => {
    const m = enDatos('Listo.');
    const t = hablar(m, ANA, mTexto('Ana Pérez 4412345 71234567'));
    expect(t.avisos).toHaveLength(0);
    expect(fichaDe(m)['entrega']['nombre']).toBe('Ana Pérez');
  });
});
