/**
 * WALISUMA, TANDA 2, P1 (19/12/2026): «Precio» o «Más información sobre el producto del anuncio» (sin un anuncio conocido) hoy llegan al modelo y este no sabe de qué pieza se habla. Decisión de Andres (botón, 19/12):
 * salen las piezas destacadas (dato `piezasDestacadas`: Cartera Diora, Lou y Carolina), con el nombre y el PRECIO VIVOS del catálogo, POR CÓDIGO y en el MISMO mensaje: 0 mensajes agregados, 1 llamada al modelo MENOS, 0 avisos.
 * Se prueba NEGANDO: id inexistente, inactivo, sin precio o agotado se salta; ninguno válido, la pieza nombrada, un pedido en curso, un anuncio conocido y el dato apagado siguen su camino de hoy.
 */
import { describe, expect, it } from 'vitest';
import { ANA, crear, hablar, modelo, mTexto, panelOk, textos } from './mundo';

type J = Record<string, unknown>;
const PIEZA = (id: string, nombre: string, precio: number | undefined, extra: J = {}): J => ({ id, nombre, descripcion: nombre + '.', area: 'Accesorios · Carteras', ...(precio === undefined ? {} : { precio }), moneda: 'BOB', activo: true, ...extra });
const DIORA = PIEZA('cartera-diora', 'Cartera Diora', 650);
const LOU = PIEZA('cartera-lou', 'Cartera Lou', 780);
const CAROLINA = (precio = 890): J => PIEZA('cartera-carolina', 'Cartera Carolina', precio);
const AGUAYO = PIEZA('cartera-aguayo', 'Cartera sobre de aguayo', 759);
const panel = (catalogo: J[]) => panelOk({ catalogo, catalogoWeb: { activo: true, derivar: false, enlace: 'https://catalogo.example.com/walisuma' } });
const TODAS = [DIORA, LOU, CAROLINA(), AGUAYO];
const INTRO = /Con gusto\. Estas son algunas de nuestras piezas destacadas:/;
const cuerpo = (t: ReturnType<typeof hablar>) => textos(t).join(' ');
const llamoAlModelo = (t: ReturnType<typeof hablar>) => t.registro.map((r) => r.nodo).includes('Conversar con el modelo');
const turno = (texto: string, op: { catalogo?: J[]; base?: J; msg?: J } = {}) =>
  hablar(crear({ panel: panel(op.catalogo ?? TODAS), modeloDice: modelo('Con gusto, ¿qué pieza le interesa?'), ...(op.base ? { base: op.base } : {}) }), ANA, op.msg ?? mTexto(texto));
const ids = (v: unknown[]): string => JSON.stringify(v);

describe('P1 · «Precio» y «Más información…» muestran las piezas destacadas, con el precio vivo y sin modelo', () => {
  for (const texto of ['Precio', 'Precio', 'Más información sobre el producto del anuncio']) {
    it(`CASO REAL SANEADO «${texto}» (anuncio desconocido): UN mensaje con las tres piezas y su precio; sin modelo ni aviso`, () => {
      const t = turno(texto, { msg: { ...mTexto(texto), referral: { source_id: '100000000099', source_type: 'ad', headline: 'Titular que no es de ninguna campaña', body: 'x' } } });
      expect(t.mensajes).toHaveLength(1);
      expect(cuerpo(t)).toMatch(INTRO);
      expect(cuerpo(t)).toMatch(/• Cartera Diora: Bs 650/);
      expect(cuerpo(t)).toMatch(/• Cartera Lou: Bs 780/);
      expect(cuerpo(t)).toMatch(/• Cartera Carolina: Bs 890/);
      expect(llamoAlModelo(t)).toBe(false);
      expect(t.avisos).toHaveLength(0);
    });
  }
  it('también por texto sin anuncio y por otras formas del mismo pedido', () => {
    for (const texto of ['¿Cuánto cuesta?', 'Más información', 'Me interesa', 'Hola, precio por favor', 'Info del producto']) {
      const t = turno(texto);
      expect(cuerpo(t), texto).toMatch(INTRO);
      expect(llamoAlModelo(t), texto).toBe(false);
    }
  });
  it('el precio de la Cartera Carolina es el VIVO: 890 con el panel de hoy, 900 si el panel cambia', () => {
    expect(cuerpo(turno('Precio'))).toMatch(/Cartera Carolina: Bs 890/);
    const t = turno('Precio', { catalogo: [DIORA, LOU, CAROLINA(900), AGUAYO] });
    expect(cuerpo(t)).toMatch(/Cartera Carolina: Bs 900/);
    expect(cuerpo(t)).not.toMatch(/Bs 890/);
  });
  it('NEGADO: la pieza de Bs 759 (que no está en la lista) no sale', () => {
    const c = cuerpo(turno('Precio'));
    expect(c).not.toMatch(/aguayo/i);
    expect(c).not.toMatch(/Bs 759/);
  });
  it('NEGADO: nunca salen más de las piezas de la lista, ni un precio que no sea el del catálogo', () => {
    const c = cuerpo(turno('Precio'));
    expect(c.match(/•/g)).toHaveLength(3);
  });
});

describe('P1 · NEGADO: una pieza no válida se salta; sin ninguna válida, conversa el modelo', () => {
  it('un id inexistente se salta: salen las otras dos', () => {
    const t = turno('Precio', { base: { piezasDestacadas: ids(['no-existe', 'cartera-lou', 'cartera-carolina']) } });
    expect(cuerpo(t)).not.toMatch(/Diora/);
    expect(cuerpo(t)).toMatch(/Lou: Bs 780/);
    expect(cuerpo(t).match(/•/g)).toHaveLength(2);
  });
  it('una pieza inactiva, una sin precio y una agotada se saltan', () => {
    for (const mala of [{ ...DIORA, activo: false }, PIEZA('cartera-diora', 'Cartera Diora', undefined), { ...DIORA, agotado: true }]) {
      const t = turno('Precio', { catalogo: [mala, LOU, CAROLINA()] });
      expect(cuerpo(t)).not.toMatch(/Diora/);
      expect(cuerpo(t)).toMatch(/Lou: Bs 780/);
      expect(cuerpo(t)).toMatch(/Carolina: Bs 890/);
    }
  });
  it('con ninguna válida, la conducta de hoy: llama al modelo y no sale la frase', () => {
    const t = turno('Precio', { catalogo: [{ ...DIORA, activo: false }, { ...LOU, agotado: true }, PIEZA('cartera-carolina', 'Cartera Carolina', undefined), AGUAYO] });
    expect(llamoAlModelo(t)).toBe(true);
    expect(cuerpo(t)).not.toMatch(INTRO);
  });
  it('con `[]` (apagado) o sin el dato, la conducta de hoy', () => {
    for (const base of [{ piezasDestacadas: '[]' }, { piezasDestacadas: '' }]) {
      const t = turno('Precio', { base });
      expect(llamoAlModelo(t)).toBe(true);
      expect(cuerpo(t)).not.toMatch(INTRO);
    }
  });
});

describe('P1 · NEGADO: solo un pedido genérico entero; lo demás sigue al modelo', () => {
  it('el nombre de una pieza concreta va al modelo', () => {
    for (const texto of ['Precio de la cartera Lou', '¿Cuánto cuesta la Cartera Diora?', 'Información de la cartera de aguayo', 'Precio de 3 carteras']) {
      const t = turno(texto);
      expect(llamoAlModelo(t), texto).toBe(true);
      expect(cuerpo(t), texto).not.toMatch(INTRO);
    }
  });
  it('con un pedido en curso (carrito), «Precio» va al modelo', () => {
    const m = crear({ panel: panel(TODAS), modeloDice: modelo('Con gusto, la anoto.', { lineas: [{ id: 'cartera-diora', cantidad: 1 }] }) });
    hablar(m, ANA, mTexto('Quiero la cartera Diora'));
    const t = hablar(m, ANA, mTexto('Precio'));
    expect(llamoAlModelo(t)).toBe(true);
    expect(cuerpo(t)).not.toMatch(INTRO);
  });
  it('un anuncio conocido (dato `anunciosMeta`) gana: salen las piezas del anuncio, no las destacadas', () => {
    const t = turno('Precio', { base: { anunciosMeta: '100000000001:cartera-lou' }, msg: { ...mTexto('Precio'), referral: { source_id: '100000000001', source_type: 'ad', headline: 'Lou', body: 'x' } } });
    expect(cuerpo(t)).toMatch(/Estas son las piezas del anuncio/);
    expect(cuerpo(t)).toMatch(/Cartera Lou: Bs 780/);
    expect(cuerpo(t)).not.toMatch(INTRO);
    expect(cuerpo(t)).not.toMatch(/Diora/);
  });
  it('un mensaje con más palabras que un pedido genérico va al modelo', () => {
    for (const texto of ['Precio y envío a Santa Cruz', 'Hola, quiero comprar', 'Me interesa regalar algo a mi madre']) {
      const t = turno(texto);
      expect(llamoAlModelo(t), texto).toBe(true);
    }
  });
  it('los textos salen en positivo y nunca niegan ser una IA', () => {
    const c = cuerpo(turno('Precio'));
    expect(c).not.toMatch(/\bno\b/i);
    expect(c).not.toMatch(/no soy (una )?(ia|inteligencia|bot|robot)/i);
  });
});
