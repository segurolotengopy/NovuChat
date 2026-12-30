/**
 * «Dame los precios en pesos» (Casa Bermejo, 30/12/2026): un +591 pide pesos y el modelo escribe los importes con «$», sin decir «ARS» ni «pesos argentinos».
 * Todo el texto se descartaba por «$ suelto» y el cliente recibía los rubros sin ningún precio. Con el catálogo en ARS cargado (el cliente pidió la otra moneda),
 * el «$ N» que es un precio vivo en ARS sale como «ARS N»; lo demás sigue sin salir. 0 mensajes agregados.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { ANA, CATALOGO, catalogoOk, crear, hablar, mTexto, modelo } from './mundo';

const PIEZA = CATALOGO[1] as Record<string, unknown>;   // billetera: Bs 450
const enBo = () => catalogoOk({}, [{ ...PIEZA, precioCentavos: 45000, stock: 10, disponible: true }]);
const enAr = () => catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [{ ...PIEZA, moneda: 'ARS', precio: 67500, precioCentavos: 6750000, stock: 10, disponible: true }]);
const lista = (importe: string) => `Claro, estos son los precios en pesos:\n\n• Billeteras: desde ${importe}\n\n¿Qué producto buscas?`;

function turno(q: string, dice: string): { cuerpo: string; mensajes: number } {
  const m = crear({ catalogo: enBo(), otroCatalogo: enAr(), modeloDice: modelo(dice), telefonosDePrueba: ANA, base: { textoLibreParaTodos: 'true' }, enlaceCatalogo: 'https://tienda.ejemplo.test/catalogo' });
  hablar(m, ANA, mTexto('¿Tienen billeteras?'));
  const t = hablar(m, ANA, mTexto(q));
  return { cuerpo: JSON.stringify(t.mensajes.map((x) => x.payload as J)), mensajes: t.mensajes.length };
}

describe('precios en pesos con «$» para un número de Bolivia', () => {
  it('afirmada: el texto sale con sus precios, como ARS, en un solo mensaje', () => {
    const r = turno('Dame los precios en pesos', lista('$ 67.500'));
    expect(r.cuerpo).toContain('desde ARS 67.500');
    expect(r.cuerpo).not.toContain('$');
    expect(r.mensajes).toBe(1);
  });
  it('NEGADA: un «$» que no es un precio vivo en ARS no sale', () => {
    const r = turno('Dame los precios en pesos', lista('$ 99.999'));
    expect(r.cuerpo).not.toContain('99.999');
  });
  it('NEGADA: sin pedir la otra moneda no se carga el catálogo en ARS y el «$» no sale', () => {
    const r = turno('¿Cuánto salen?', lista('$ 67.500'));
    expect(r.cuerpo).not.toContain('67.500');
  });
});
