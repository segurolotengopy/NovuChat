/**
 * WALISUMA TANDA 2, P6: la ubicación ampliada, también por audio. Se reconoce la regla de siempre, o una pregunta por «dirección» que no sea la del propio cliente. Se prueba NEGANDO:
 *   - «me pueden pasar la dirección de su tienda en La Paz» (texto y audio) da SOLO la tienda de La Paz;
 *   - «Dirección?» y «dónde están ubicados» se reconocen;
 *   - «mi dirección es…», «la dirección de entrega es…» y «cambiar la dirección…» NO se toman como pedido de ubicación;
 *   - 0 mensajes por conversación: el enlace viaja dentro del texto que ya sale.
 */
import { describe, expect, it } from 'vitest';
import { ANA, CATALOGO, crear, hablar, mAudio, mTexto, modelo, panelOk, textos } from './mundo';

const LP = 'https://www.google.com/maps/search/?api=1&query=-16.542254%2C-68.0799787';
const SC = 'https://www.google.com/maps/search/?api=1&query=-17.7648323%2C-63.1992316';
const MAPAS = { tiendaLaPazCoordenadas: '-16.542254,-68.0799787', tiendaSantaCruzCoordenadas: '-17.7648323,-63.1992316' };
const mundo = (transcripcion?: string) => crear({ panel: panelOk({ catalogo: CATALOGO.map((c) => ({ ...c })) }), modeloDice: modelo('Con gusto.'), base: MAPAS, ...(transcripcion === undefined ? {} : { medio: { mime: 'audio/ogg', transcripcion } }) });
const porTexto = (texto: string): string => textos(hablar(mundo(), ANA, mTexto(texto))).join('\n');
const porAudio = (dicho: string): string => textos(hablar(mundo(dicho), ANA, mAudio())).join('\n');

describe('P6: ubicación ampliada (Walisuma)', () => {
  it('el audio «me pueden pasar la dirección de su tienda en La Paz» da solo la tienda de La Paz', () => {
    const t = porAudio('me pueden pasar la dirección de su tienda en La Paz');
    expect(t).toContain(LP);
    expect(t).not.toContain(SC);
  });
  it('el mismo pedido por texto da solo la de La Paz', () => {
    const t = porTexto('Me pueden pasar la dirección de su tienda en La Paz');
    expect(t).toContain(LP);
    expect(t).not.toContain(SC);
  });
  it('«Dirección?» y «dónde están ubicados» se reconocen (van las dos tiendas)', () => {
    for (const f of ['Dirección?', '¿Dónde están ubicados?']) {
      const t = porTexto(f);
      expect(t, f).toContain(LP);
      expect(t, f).toContain(SC);
    }
  });
  it('NEGADO: la dirección del propio cliente no se toma como pedido de ubicación', () => {
    for (const f of ['Mi dirección es Av. Arce 2345', 'La dirección de entrega es Calle 5, Sopocachi', 'Quiero cambiar la dirección de envío', 'Cambiar la dirección por favor', 'Mi dirección: Calle Murillo 10']) {
      const t = porTexto(f);
      expect(t, f).not.toMatch(/maps/);
      expect(t, f).not.toContain(LP);
      expect(t, f).not.toContain(SC);
    }
  });
  it('NEGADO (revisión ronda 1): «dirección» en singular seguida de los datos del cliente no da el mapa', () => {
    for (const f of ['Dirección: Av. Arce 2345, Sopocachi', 'La dirección de entrega: Calle 5, Sopocachi', 'Le paso la dirección Calle 8 #12', 'Dirección zona Sopocachi', 'mi direccion calle Murillo']) {
      const t = porTexto(f);
      expect(t, f).not.toMatch(/maps/);
      expect(t, f).not.toContain(LP);
      expect(t, f).not.toContain(SC);
    }
  });
  it('la pregunta por la dirección de la tienda sigue dando el mapa aunque nombre una zona o un número', () => {
    for (const f of ['¿Cuál es la dirección de su tienda en la zona Sur?', 'Me pasa la dirección de su local', 'Dirección de la tienda 2?']) {
      expect(porTexto(f), f).toMatch(/maps/);
    }
  });
  it('NEGADO: la misma dirección propia dicha por audio tampoco', () => {
    const t = porAudio('mi dirección es avenida Arce dos mil trescientos');
    expect(t).not.toMatch(/maps/);
  });
  it('0 mensajes agregados: la respuesta sale en los mismos mensajes que sin enlace', () => {
    const con = hablar(mundo(), ANA, mTexto('Dirección?')).mensajes.length;
    const sin = hablar(mundo(), ANA, mTexto('Quiero ver las carteras')).mensajes.length;
    expect(con).toBe(sin);
  });
});
