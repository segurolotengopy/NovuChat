/**
 * B5 y B6 de la auditoría de venta (14/12/2026), 15/12/2026: el texto del modelo llega con entidades HTML («m&aacute;s») o con un «7» en lugar de la «í» («env7os»).
 * `vxRedaccion` lo limpia con la pieza común `tmLimpiar` (`Flujos/src/modulos/venta-digital/texto-del-modelo.js`) ANTES del filtro de la redacción. 0 mensajes agregados. Se prueba NEGANDO.
 */
import { describe, expect, it } from 'vitest';
import { ANA, BILLETERA, crear, hablar, mTexto, modelo, textos, type Opciones } from './mundo';

function respuesta(texto: string): string {
  let n = 0;
  const m = crear({ modeloDice: (() => { n++; return n === 1 ? modelo('Con gusto, lo anoto.', { lineas: BILLETERA }) : modelo(texto, { lineas: BILLETERA }); }) as Opciones['modeloDice'] });
  hablar(m, ANA, mTexto('quiero una billetera'));
  return textos(hablar(m, ANA, mTexto('¿de qué material es la billetera?'))).join(' ');
}

describe('B5 y B6: el texto del modelo sale limpio', () => {
  it('«m&aacute;s» sale como «más» y «leg7timo» como «legítimo»', () => {
    const t = respuesta('Es de cuero leg7timo y tiene m&aacute;s compartimentos de lo habitual.');
    expect(t).toMatch(/legítimo/);
    expect(t).toMatch(/más compartimentos/);
    expect(t).not.toMatch(/&aacute;|leg7timo/);
  });
  it('NEGADO: un modelo o una medida con cifras («A7», «4x4») sale igual', () => {
    const t = respuesta('Es de cuero, mide 4x4 y es el modelo A7 de la línea clásica.');
    expect(t).toMatch(/4x4/);
    expect(t).toMatch(/A7/);
  });
});
