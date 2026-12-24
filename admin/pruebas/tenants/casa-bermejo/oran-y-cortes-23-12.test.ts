/**
 * Auditoría de la comercial (23/12/2026), punto 5: «cuánto me sale puesto en oran» recibió «no tengo una ciudad llamada Orán», olvidó el carrito y cortó la última frase.
 * Mensajes por conversación al cliente: 0 agregados, 0 quitados. Teléfonos ficticios.
 */
import { describe, expect, it } from 'vitest';
import type { LlamadaDoble } from '../../lib/n8n-de-mentira';
import { ARGENTINO, CATALOGO, catalogoOk, crear, hablar, mTexto, modelo, textos, type Opciones } from './mundo';

const PIEZA_AR = { ...CATALOGO[1]!, moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
const NIEGA = 'No tengo una ciudad llamada Oran en nuestra zona de envío. Si quieres la cotización exacta del envío a tu ciudad, te paso con recepción.';
const catalogo = () => catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never);
const mundo = (texto: string, extra: Opciones = {}) => crear({ base: { textoLibreParaTodos: 'true' }, catalogo: catalogo(), modeloDice: (() => modelo(texto, { lineas: [] })) as Opciones['modeloDice'], ...extra });
const dicho = (t: ReturnType<typeof hablar>): string => textos(t).join('\n');
const fichaDe = (m: ReturnType<typeof crear>): Record<string, any> => ((m.sd['casabermejo'] ?? {}) as Record<string, any>)[ARGENTINO] ?? {}; // eslint-disable-line @typescript-eslint/no-explicit-any
const SUELTA = /(^|\n|[.!?…] )(Si|Cuando|Para|Como|Aunque|Apenas)\b[^,?\n]*\./;

describe('«cuánto me sale puesto en oran»', () => {
  it('sin carrito: contesta el envío a toda Argentina, sin negar la ciudad y sin frase cortada', () => {
    const t = hablar(mundo(NIEGA), ARGENTINO, mTexto('cuanto me sale puesto en oran'));
    expect(t.mensajes).toHaveLength(1);
    expect(dicho(t)).toMatch(/enviamos a .*Argentina/i);
    expect(dicho(t)).not.toMatch(/no tengo una ciudad|zona de envío\./i);
    expect(dicho(t)).not.toMatch(SUELTA);
  });
  it('con carrito: el pedido sigue igual', () => {
    const m = mundo(NIEGA, { modeloDice: ((ll: LlamadaDoble) => modelo(/billetera/i.test(JSON.stringify((ll.cuerpo as Record<string, unknown>)['contents'])) ? 'Anotada.' : NIEGA, { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] })) as Opciones['modeloDice'] });
    hablar(m, ARGENTINO, mTexto('quiero una billetera'));
    const antes = JSON.stringify(fichaDe(m)['carrito']);
    expect(antes).toContain('billetera-cuero');
    const t = hablar(m, ARGENTINO, mTexto('cuanto me sale puesto en oran'));
    expect(JSON.stringify(fichaDe(m)['carrito'])).toBe(antes);
    expect(dicho(t)).toMatch(/enviamos a .*Argentina/i);
    expect(dicho(t)).not.toMatch(/no tengo una ciudad/i);
  });
  it('la red: el modelo niega el destino en otra pregunta y la oración se cambia por la política', () => {
    const t = hablar(mundo('La billetera es de cuero. No llegamos a esa localidad.'), ARGENTINO, mTexto('¿de qué material es la billetera? soy de Orán'));
    expect(dicho(t)).not.toMatch(/No llegamos a esa localidad/);
  });
  // Revisión del PR #1431 (B1): lo negado NO es el destino ni el envío, así que el texto del modelo sale intacto.
  for (const frase of [
    'No tenemos sucursal en esa ciudad; nuestra tienda está en Bermejo, Tarija.',
    'No tenemos tienda en tu ciudad, solo en Bermejo, Tarija.',
    'No tenemos servicio técnico en tu ciudad, pero la garantía la gestionamos desde Bermejo.',
    'No tenemos la billetera en color rojo; ¿a qué ciudad sería el envío?',
    'No tengo el costo exacto del envío a tu ciudad.',
  ]) {
    it(`NEGADA: «${frase}» sale intacta`, () => {
      const t = hablar(mundo(frase), ARGENTINO, mTexto('¿de qué material es la billetera?'));
      expect(dicho(t)).toContain(frase);
      expect(dicho(t)).not.toMatch(/¡Sí, enviamos/);
    });
  }
  it('NEGADA: negar un país extranjero sí sale', () => {
    const t = hablar(mundo('No enviamos a ese destino en Chile.'), ARGENTINO, mTexto('¿y a Chile?'));
    expect(dicho(t)).toContain('Chile');
  });
});

describe('la promesa del envío no deja una subordinada suelta', () => {
  for (const frase of ['Si quieres la cotización exacta del envío a tu ciudad, te paso con recepción.', 'Si quieres la cotización del envío a tu ciudad, lo confirmamos con el equipo.', 'Cuando me des tu ciudad para el envío, lo consultamos con recepción.', 'Para saber el costo del envío a tu zona, lo verificamos con el equipo.']) {
    it(`«${frase}»`, () => {
      const t = hablar(mundo('La billetera cuesta $450.000. ' + frase), ARGENTINO, mTexto('¿de qué material es la billetera?'));
      expect(dicho(t)).not.toMatch(SUELTA);
    });
  }
});
