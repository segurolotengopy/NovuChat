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

// (a) Un número que es a la vez un precio en ARS (la billetera) y en bolivianos (el tapiz): no se sabe cuál es, así que no se rotula.
const TAPIZ = { ...PIEZA, id: 'tapiz-grande', nombre: 'Tapiz grande', area: 'Hogar y oficina · Tapices' };
const dosBo = () => catalogoOk({}, [{ ...PIEZA, precioCentavos: 45000, stock: 10, disponible: true }, { ...TAPIZ, precio: 67500, precioCentavos: 6750000, stock: 10, disponible: true }]);
const dosAr = () => catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [{ ...PIEZA, moneda: 'ARS', precio: 67500, precioCentavos: 6750000, stock: 10, disponible: true }, { ...TAPIZ, moneda: 'ARS', precio: 10125000, precioCentavos: 1_012_500_000, stock: 10, disponible: true }]);

describe('un «$ N» que es precio en ARS y también en bolivianos', () => {
  const conDos = (importe: string): string => {
    const m = crear({ catalogo: dosBo(), otroCatalogo: dosAr(), modeloDice: modelo(lista(importe)), telefonosDePrueba: ANA, base: { textoLibreParaTodos: 'true' }, enlaceCatalogo: 'https://tienda.ejemplo.test/catalogo' });
    hablar(m, ANA, mTexto('¿Tienen billeteras?'));
    return JSON.stringify(hablar(m, ANA, mTexto('Dame los precios en pesos')).mensajes.map((x) => x.payload as J));
  };
  it('NEGADA: no sale rotulado como ARS ni con el «$» suelto', () => {
    const r = conDos('$ 67.500');
    expect(r).not.toContain('ARS 67.500');
    expect(r).not.toContain('$ 67.500');
  });
  it('afirmada (control): con las mismas dos piezas, el que solo es precio en ARS sí sale', () => {
    expect(conDos('$ 10.125.000')).toContain('desde ARS 10.125.000');
  });
});

// (b) Con qué palabras se pide la otra moneda (un número de Bolivia): el «$» solo y «peso/pesa» de kilos no cuentan.
describe('cómo se detecta el pedido de pesos', () => {
  const probar = (q: string): { contexto: string; salida: string } => {
    let contexto = '';
    const m = crear({ catalogo: enBo(), otroCatalogo: enAr(), modeloDice: (ll) => { contexto = JSON.stringify(ll.cuerpo); return modelo(lista('$ 67.500')); }, telefonosDePrueba: ANA, base: { textoLibreParaTodos: 'true' }, enlaceCatalogo: 'https://tienda.ejemplo.test/catalogo' });
    hablar(m, ANA, mTexto('¿Tienen billeteras?'));
    const t = hablar(m, ANA, mTexto(q));
    return { contexto, salida: JSON.stringify(t.mensajes.map((x) => x.payload as J)) };
  };
  it.each(['Dame los precios en pesos', 'Quiero ver los precios en pesos argentinos', 'Pásame los precios en ARS'])('afirmada: «%s»', (q) => {
    const r = probar(q);
    expect(r.contexto).toContain('67500 ARS');
    expect(r.salida).toContain('desde ARS 67.500');
  });
  it.each(['¿Me pasas los precios en $?', '¿Cuánto sale en $?', '¿Cuánto pesa la billetera?', '¿Qué peso aguanta la billetera?'])('NEGADA: «%s»', (q) => {
    const r = probar(q);
    expect(r.contexto).not.toContain('67500 ARS');
    expect(r.salida).not.toContain('67.500');
  });
});
