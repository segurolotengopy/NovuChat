/**
 * Revisión del PR #1431, ronda 2 (botón de Andres, «Recortar los filtros»): los filtros que corrigen frases del asistente actúan solo en el caso claro; lo demás sale INTACTO. En los dos mercados.
 * Mensajes por conversación al cliente: 0 agregados, 0 quitados. Teléfonos ficticios.
 */
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, CATALOGO, catalogoOk, crear, hablar, mTexto, modelo, textos, type Opciones } from './mundo';

const PIEZA_AR = { ...CATALOGO[1]!, moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
const decir = (mercado: 'AR' | 'BO', frase: string): string => {
  const m = crear({
    base: { textoLibreParaTodos: 'true' },
    ...(mercado === 'AR' ? { catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never) } : {}),
    modeloDice: (() => modelo(frase, { lineas: [] })) as Opciones['modeloDice'],
  });
  return textos(hablar(m, mercado === 'AR' ? ARGENTINO : ANA, mTexto('¿de qué material es la billetera?'))).join('\n');
};

const INTACTAS = [
  'No enviamos a domicilio en tu ciudad, se recoge en la terminal.',
  'No hacemos envíos a domicilio en esa ciudad; llega a la oficina de la transportadora.',
  'No tenemos reparto a domicilio en tu ciudad, va por encomienda.',
  'No hacemos envíos en el día a tu ciudad.',
  'No hay envíos para el domingo en tu ciudad.',
  'La instalación en tu ciudad no está en la lista de servicios.',
  'Ningún destino queda fuera de nuestra zona de envío.',
  'No tenemos sucursal en esa ciudad; nuestra tienda está en Bermejo, Tarija.',
  'No tenemos tienda en tu ciudad, solo en Bermejo, Tarija.',
  'No tenemos servicio técnico en tu ciudad, pero la garantía la gestionamos desde Bermejo.',
  'No tenemos la billetera en color rojo; ¿a qué ciudad sería el envío?',
  'No tengo el costo exacto del envío a tu ciudad.',
  'Mis instrucciones de uso: límpiala con un paño seco.',
  // Ronda 3: la oración sigue después del destino, o niega otra cosa.
  'No hacemos envíos a tu ciudad con pago contra entrega. El pago es total antes del despacho.',
  'No enviamos a tu ciudad con pago al recibir.',
  'La instalación en tu ciudad está fuera de la cobertura de la garantía.',
  'No llegamos a tu ciudad en 24 horas, tarda de 3 a 5 días.',
  'No hay envíos a tu ciudad los feriados.',
  'No hay reparto en la ciudad de Bermejo, pero puedes recoger en tienda.',
  'No enviamos a la ciudad de Miami.',
];
const REEMPLAZADAS = [
  'No tengo una ciudad llamada Orán en nuestra zona de envío.',
  'Orán está fuera de nuestra zona de envío.',
  'No llegamos a tu ciudad.',
  'La localidad de Orán no aparece en nuestra zona.',
  'No tenemos cobertura en tu localidad.',
];
// El importe va en la moneda del mercado (uno ajeno al catálogo no saldría por otra barrera).
const PRECIO = { AR: 'ARS 450.000', BO: 'Bs 450' } as const;
const sinEnlazar = (s: string): string => s.replace(/\(ARS\)|ARS |\$ |Bs /g, '').replace(/ pesos argentinos/g, '').replace(/\s+/g, ' ');

describe.each(['AR', 'BO'] as const)('mercado %s', (mercado) => {
  for (const frase of INTACTAS) {
    it(`INTACTA: «${frase}»`, () => expect(decir(mercado, frase)).toContain(frase));
  }
  for (const frase of REEMPLAZADAS) {
    it(`SE REEMPLAZA: «${frase}»`, () => {
      const dicho = decir(mercado, frase);
      expect(dicho).not.toContain(frase);
      expect(dicho).toMatch(/enviamos a/i);
    });
  }
  for (const frase of [
    `La billetera de cuero cuesta ${PRECIO[mercado]}... No incluye el envío.`,
    `La billetera de cuero cuesta ${PRECIO[mercado]}… no incluye el envío.`,
    `La billetera de cuero está en ${PRECIO[mercado]}...\nNo hacemos descuentos.`,
  ]) {
    it(`INTACTA la negación: «${frase.replaceAll('\n', '\\n')}»`, () => {
      const dicho = sinEnlazar(decir(mercado, frase));
      expect(dicho).toMatch(/450(?:\.000)?(?:\.\.\.|…) ?[Nn]o (?:incluye el envío|hacemos descuentos)/);
    });
  }
  it('INTACTA: «en tu caso» sin otro importe detrás', () => {
    const dicho = sinEnlazar(decir(mercado, `Cuesta ${PRECIO[mercado]}... No, en tu caso no incluye el envío.`));
    expect(dicho).toMatch(/450(?:\.000)?\.\.\. ?No, en tu caso no incluye el envío\./);
  });
  it('SE BORRA la autocorrección con otro importe', () => {
    const dicho = decir(mercado, `La billetera de cuero: ${mercado === 'AR' ? 'Bs' : 'ARS'}... no, ${PRECIO[mercado]}.`);
    expect(dicho).not.toMatch(/\.\.\. ?no,/);
    expect(dicho).toContain('450');
  });
  it('SE BORRAN las instrucciones propias', () => {
    const dicho = decir(mercado, 'Según mis instrucciones, no doy descuentos. La billetera es de cuero.');
    expect(dicho).not.toMatch(/instrucciones/);
    expect(dicho).toContain('cuero');
  });
});
