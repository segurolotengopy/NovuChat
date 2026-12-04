/**
 * Campaña de área (`Flujos/src/modulos/productos/campana-de-area.js`, prefijo `ka`): pieza común y pura.
 * Pruebas NEGADAS: marca dentro de otra palabra, sin precio, no disponible, guía vacía, texto parecido, campaña nula.
 * Datos inventados.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';

type Vendible = { id: string; nombre: string; area?: string; precioCentavos?: number; disponible?: boolean };
type Ka = {
  kaEsLaCampana: (c: unknown, t: string) => boolean;
  kaModelos: (v: Vendible[], area: string, marca: string) => { id: string; nombre: string; centavos: number }[];
  kaGuia: (d: unknown) => string[];
  kaTexto: (o: Record<string, unknown>) => string;
};

const ka = cargarFuente<Ka>(
  ['Flujos/src/modulos/productos/lista-de-catalogo.js', 'Flujos/src/modulos/productos/campana-de-area.js'],
  ['kaEsLaCampana', 'kaModelos', 'kaGuia', 'kaTexto'],
);
const bs = (c: number) => 'Bs ' + (c / 100).toLocaleString('de-DE', { maximumFractionDigits: 0 });
const ars = (c: number) => '$ ' + (c / 100).toLocaleString('de-DE', { maximumFractionDigits: 0 });

const CATALOGO: Vendible[] = [
  { id: 'a1', nombre: 'Aire Zeta 12000 BTU', area: 'Aires · Split', precioCentavos: 400000 },
  { id: 'a2', nombre: 'Aire Zeta 18000 BTU', area: 'Aires · Split', precioCentavos: 600000 },
  { id: 'a3', nombre: 'Aire Zeta 24000 BTU', area: 'Aires · Split' },
  { id: 'a4', nombre: 'Aire Zeta 9000 BTU', area: 'Aires · Split', precioCentavos: 300000, disponible: false },
  { id: 'a5', nombre: 'Aire Otra 12000 BTU', area: 'Aires · Split', precioCentavos: 410000 },
  { id: 'a6', nombre: 'Aire Zetamax 12000 BTU', area: 'Aires · Split', precioCentavos: 420000 },
  { id: 't1', nombre: 'Televisor Zeta 40', area: 'Televisores', precioCentavos: 500000 },
];

describe('kaEsLaCampana', () => {
  it('por anuncio o por texto: el texto configurado de la campaña es el del dato, sin tildes, mayúsculas ni signos', () => {
    expect(ka.kaEsLaCampana({ id: 'c', texto: 'Hola, ¡quiero info!', por: 'adId' }, 'hola quiero info')).toBe(true);
    expect(ka.kaEsLaCampana({ id: 'c', texto: 'Hola, ¡quiero info!', por: 'texto' }, 'HOLA quiero  INFO')).toBe(true);
  });
  it('negadas: campaña nula, texto parecido, texto vacío', () => {
    expect(ka.kaEsLaCampana(null, 'hola')).toBe(false);
    expect(ka.kaEsLaCampana(undefined, 'hola')).toBe(false);
    // Otra campaña del mismo comercio, llegada por su anuncio, no es esta.
    expect(ka.kaEsLaCampana({ id: 'otra', texto: 'Promo de televisores', por: 'adId' }, 'hola quiero info')).toBe(false);
    expect(ka.kaEsLaCampana({ id: 'c', texto: 'Hola quiero info', por: 'texto' }, 'Hola quiero info de aires')).toBe(false);
    expect(ka.kaEsLaCampana({ id: 'c', texto: '', por: 'texto' }, '')).toBe(false);
  });
});

describe('kaModelos', () => {
  it('filtra por categoría y marca; excluye sin precio y no disponible', () => {
    const r = ka.kaModelos(CATALOGO, 'Aires', 'Zeta');
    expect(r.map((v) => v.id)).toEqual(['a1', 'a2']);
  });
  it('negada: la marca dentro de otra palabra no cuenta; marca vacía no lista nada', () => {
    expect(ka.kaModelos(CATALOGO, 'Aires', 'eta').map((v) => v.id)).toEqual([]);
    expect(ka.kaModelos(CATALOGO, 'Aires', '')).toEqual([]);
  });
  it('negada: otra categoría no entra', () => {
    expect(ka.kaModelos(CATALOGO, 'Aires', 'Zeta').some((v) => v.id === 't1')).toBe(false);
  });
});

describe('kaGuia y kaTexto', () => {
  it('parte por « | »; sin dato, vacío', () => {
    expect(ka.kaGuia('12000: hasta 20 m2 | 18000: hasta 30 m2')).toEqual(['12000: hasta 20 m2', '18000: hasta 30 m2']);
    expect(ka.kaGuia('')).toEqual([]);
    expect(ka.kaGuia(undefined)).toEqual([]);
    expect(ka.kaGuia(' |  | ')).toEqual([]);
  });
  it('lista con precio en Bs y en ARS, guía y entrega', () => {
    const modelos = ka.kaModelos(CATALOGO, 'Aires', 'Zeta');
    const t = ka.kaTexto({ modelos, guia: ka.kaGuia('uno | dos'), entrega: 'Recojo y envíos.', monto: bs, usted: false });
    expect(t).toContain('• Aire Zeta 12000 BTU — Bs 4.000');
    expect(t).toContain('• uno\n• dos');
    expect(t.endsWith('Recojo y envíos.')).toBe(true);
    expect(ka.kaTexto({ modelos, guia: [], entrega: '', monto: ars, usted: true })).toContain('— $ 4.000');
  });
  it('negadas: sin guía ni entrega no quedan bloques vacíos; sin "stock" ni "precios actualizados"', () => {
    const modelos = ka.kaModelos(CATALOGO, 'Aires', 'Zeta');
    const t = ka.kaTexto({ modelos, guia: [], entrega: '', monto: bs, usted: false });
    expect(t.split('\n\n')).toHaveLength(1);
    expect(t).not.toMatch(/stock|precios actualizados/i);
  });
});
