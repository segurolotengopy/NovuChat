/**
 * EL PEDIDO DE CATÁLOGO QUE NOMBRA PIEZAS (31/12/2026): el atajo no cede (sin modelo); si el tipo de pieza se nombra sin dudas, el MISMO mensaje fijo lleva antes sus precios. EN LA DUDA, el mensaje de siempre.
 * Con el catálogo real versionado del comercio.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { ANA, crear, hablar, modelo, mTexto, panelOk } from './mundo';

const ENLACE = 'https://catalogo.example.com/c/abc123';
const CATALOGO_REAL = (JSON.parse(readFileSync(resolve(__dirname, '../../../scripts/datos/walisuma/catalogo.json'), 'utf8')) as { catalogo: J[] }).catalogo.map((p, i) => ({ ...p, id: 'pieza-' + i }));
const precio = (nombre: string): string => '• ' + nombre + ': Bs ' + String((CATALOGO_REAL.find((p) => (p as J as { nombre: string }).nombre === nombre) as unknown as { precio: number }).precio).replace(/\B(?=(\d{3})+$)/g, '.');
const panel = (catalogo: J[] = CATALOGO_REAL) => panelOk({ catalogo: catalogo.map((c) => ({ ...c })), catalogoWeb: { activo: true, derivar: false, enlace: ENLACE } });
const mundo = (o: J = {}) => crear({ panel: panel(), modeloDice: modelo('NO DEBE SALIR'), ...o });
type T = ReturnType<typeof hablar>;
const boton = (t: T) => t.mensajes[0]?.payload['interactive'] as unknown as { type?: string; body: { text: string }; action?: { parameters?: { url?: string } } };
const usoModelo = (t: T) => t.registro.some((r) => r.nodo === 'Conversar con el modelo' || r.nodo.startsWith('Conversar con el modelo ('));
const lineas = (t: T) => boton(t).body.text.split('\n').filter((l) => l.startsWith('• '));
const conBoton = (t: T) => {
  expect(t.mensajes).toHaveLength(1);
  expect(boton(t).type).toBe('cta_url');
  expect(boton(t).action?.parameters?.url).toBe(ENLACE);
  expect(usoModelo(t)).toBe(false);
};
const HOY = boton(hablar(mundo(), ANA, mTexto('tiene catálogo?'))).body.text;
const decir = (frase: string, o: J = {}) => hablar(mundo(o), ANA, mTexto(frase));
const PASAPORTES = ['Porta pasaporte familiar', 'Porta pasaporte 2 u', 'Porta pasaporte'].map(precio);

describe('los precios salen solo sin dudas, con el catálogo real', () => {
  for (const frase of ['Buenos días, cuánto salen sus porta pasaporte? Tiene algún catálogo? Gracias!', 'catálogo de porta pasaportes']) {
    it(`«${frase}»: las tres piezas, con «algunos de nuestros precios», antes del texto fijo`, () => {
      const t = decir(frase);
      conBoton(t);
      expect(lineas(t)).toEqual(PASAPORTES);
      expect(boton(t).body.text).toContain('Estos son algunos de nuestros precios:\n');
      expect(boton(t).body.text.endsWith(HOY.slice(HOY.indexOf('Con gusto: en el botón')))).toBe(true);
    });
  }
  it('dos tipos: las cinco líneas se reparten y hay de los dos', () => {
    const t = decir('quiero ver el catálogo de bufandas y billeteras');
    conBoton(t);
    expect(lineas(t)).toHaveLength(5);
    expect(lineas(t).filter((l) => l.startsWith('• Bufanda'))).toHaveLength(3);
    expect(lineas(t).filter((l) => l.startsWith('• Billetera'))).toHaveLength(2);
  });
  it('«tienen fotografías de las bufandas»: cinco precios de bufandas y el botón', () => {
    const t = decir('tienen fotografías de las bufandas');
    conBoton(t);
    expect(lineas(t)).toHaveLength(5);
    expect(lineas(t).every((l) => l.startsWith('• Bufanda'))).toBe(true);
  });
  for (const frase of [
    'tienen catálogo de ponchos?', 'tiene catálogo y precio del tapiz mujer río?', 'me llamo Carolina, me pasa el catálogo?', 'quiero ver el catálogo grande', 'catálogo color negro', 'me pasa el catálogo de la cartera Lou',
    'catálogo de tapices', 'catálogo de pasaporte', 'catálogo de bufandas rojas', 'vale, quiero ver el catálogo', 'precios y catálogo', 'me pasa el catálogo de precios',
  ]) {
    it(`NEGADO: «${frase}» sale como siempre, byte a byte`, () => {
      const t = decir(frase);
      conBoton(t);
      expect(boton(t).body.text).toBe(HOY);
    });
  }
  it('NEGADO: si el control de redacción tocaría el texto con precios, sale el de siempre', () => {
    const t = decir('catálogo de billeteras', { panel: panel([{ id: 'x', nombre: 'Billetera pago acreditado', precio: 10, moneda: 'BOB', activo: true }]) });
    conBoton(t);
    expect(boton(t).body.text).toBe(HOY);
  });
  it('NEGADO: el modelo caído no cambia nada (no se usa)', () => {
    const t = decir('tiene catálogo de porta pasaportes?', { modeloDice: () => { throw new Error('caído'); } });
    conBoton(t);
    expect(lineas(t)).toEqual(PASAPORTES);
    expect(t.avisos).toHaveLength(0);
  });
});
