/**
 * WALISUMA, TANDA 2, P8 (19/12/2026): el cierre del sábado por tienda. Sábado: La Paz cierra a las 17:00 y Santa Cruz a las 15:00; el resto de la semana rige el cierre general (19:00).
 * La tienda sale de la ciudad de entrega del pedido; una ciudad desconocida usa el cierre general (decisión técnica «a»); sin el dato, la conducta es la de siempre.
 * Mensajes por conversación: 0 (solo cambia cuándo sale la frase fija de «fuera de horario» que ya se envía).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { leerFuentes, RAIZ_REPO } from '../../core/fuente-vm';
import { configBaseDeLosDatos } from './datos-del-comercio';

const R = (ruta: string): string => join(RAIZ_REPO, ruta);
type Fn = (...a: any[]) => any; // eslint-disable-line @typescript-eslint/no-explicit-any

// Las mismas librerías que el armado de Walisuma, tomadas de su `construir.mjs` (una sola fuente).
const CONSTRUIR = readFileSync(R('Flujos/clientes/walisuma/construir.mjs'), 'utf8');
const LIBS = [...(/librerias: \[([^\]]*)\]/.exec(CONSTRUIR)?.[1] ?? '').matchAll(/'\.\.\/\.\.\/([^']+)'/g)].map((m) => `Flujos/${m[1]}`);
const DATOS = JSON.parse(readFileSync(R('admin/scripts/datos/walisuma/walisuma.json'), 'utf8')).configBase as Record<string, string>;

const L = (() => {
  const preludio = "function cnPrimero(nombre) { return nombre === 'Config base' ? __CONFIG_BASE__ : null; }";
  const contexto = Object.assign(Object.create(null) as Record<string, unknown>, { __CONFIG_BASE__: configBaseDeLosDatos() });
  return vm.runInNewContext(`${preludio}\n${leerFuentes(LIBS.map(R))}\n({ fuera: vdFueraDeHorario, clave: vdClaveDeTiendaDelPedido, pv: pvFueraDeHorario });`, contexto) as Record<string, Fn>;
})();

// Fechas de La Paz (UTC-4): 2026-12-18 es viernes, 19 sábado, 20 domingo, 21 lunes.
const lp = (dia: number, h: number, m = 0): number => Date.UTC(2026, 11, dia, h + 4, m);
const pedidoEn = (ciudad: string) => ({ ficha: { entrega: { modo: 'Envío', ciudad } } });
const base = (extra: Record<string, string> = {}) => ({ horarioDias: DATOS['horarioDias'], horarioApertura: DATOS['horarioApertura'], horarioCierre: DATOS['horarioCierre'], horarioCierresPorTienda: DATOS['horarioCierresPorTienda'], ...extra });

describe('P8: el dato de Walisuma', () => {
  it('declara el cierre del sábado por tienda con las claves reales de `tiendas`', () => {
    expect(DATOS['horarioCierresPorTienda']).toBe('6:LaPaz:17:00,6:SantaCruz:15:00');
    const claves = JSON.parse(configBaseDeLosDatos()['tiendas']!).ciudades.map((c: { clave: string }) => c.clave);
    expect(claves).toEqual(['LaPaz', 'SantaCruz']);
  });
});

describe('P8: el cierre del sábado por tienda (con el dato de Walisuma)', () => {
  it('sábado 16:00 con entrega en Santa Cruz: fuera de horario', () => { expect(L['fuera'](lp(19, 16), base(), pedidoEn('Santa Cruz'))).toBe(true); });
  it('NEGADO: sábado 16:00 con entrega en La Paz: dentro de horario', () => { expect(L['fuera'](lp(19, 16), base(), pedidoEn('La Paz'))).toBe(false); });
  it('sábado 17:30 en La Paz: fuera de horario; 16:59 todavía no', () => {
    expect(L['fuera'](lp(19, 17, 30), base(), pedidoEn('La Paz'))).toBe(true);
    expect(L['fuera'](lp(19, 16, 59), base(), pedidoEn('La Paz'))).toBe(false);
  });
  it('sábado 14:59 en Santa Cruz: dentro; 15:00 en punto: fuera', () => {
    expect(L['fuera'](lp(19, 14, 59), base(), pedidoEn('Santa Cruz'))).toBe(false);
    expect(L['fuera'](lp(19, 15), base(), pedidoEn('Santa Cruz'))).toBe(true);
  });
  it('NEGADO: el viernes a las 18:00 está dentro de horario en las dos ciudades (rige el cierre general de las 19:00)', () => {
    expect(L['fuera'](lp(18, 18), base(), pedidoEn('Santa Cruz'))).toBe(false);
    expect(L['fuera'](lp(18, 18), base(), pedidoEn('La Paz'))).toBe(false);
    expect(L['fuera'](lp(18, 19), base(), pedidoEn('La Paz'))).toBe(true);
  });
  it('el domingo está fuera de horario', () => { expect(L['fuera'](lp(20, 12), base(), pedidoEn('La Paz'))).toBe(true); });
  it('ciudad desconocida o sin ciudad: rige el cierre general (sábado 16:00 dentro, 19:00 fuera)', () => {
    for (const c of ['Oruro', '', 'Cochabamba']) {
      expect(L['fuera'](lp(19, 16), base(), pedidoEn(c)), c).toBe(false);
      expect(L['fuera'](lp(19, 19), base(), pedidoEn(c)), c).toBe(true);
    }
    expect(L['fuera'](lp(19, 16), base(), {})).toBe(false);
    expect(L['fuera'](lp(19, 16), base(), undefined)).toBe(false);
  });
  it('la clave de la tienda sale del nombre de la ciudad de entrega', () => {
    expect(L['clave'](pedidoEn('Santa Cruz'))).toBe('SantaCruz');
    expect(L['clave'](pedidoEn('santa cruz de la sierra'))).toBe('SantaCruz');
    expect(L['clave'](pedidoEn('La Paz'))).toBe('LaPaz');
    expect(L['clave'](pedidoEn('Oruro'))).toBe('');
  });
});

describe('P8: sin el dato la conducta es la de hoy', () => {
  it('sin `horarioCierresPorTienda` el sábado cierra a las 19:00 en toda ciudad', () => {
    const sin = base(); delete (sin as Record<string, unknown>)['horarioCierresPorTienda'];
    for (const c of ['Santa Cruz', 'La Paz']) {
      expect(L['fuera'](lp(19, 16), sin, pedidoEn(c)), c).toBe(false);
      expect(L['fuera'](lp(19, 18, 59), sin, pedidoEn(c)), c).toBe(false);
      expect(L['fuera'](lp(19, 19), sin, pedidoEn(c)), c).toBe(true);
    }
  });
});

describe('pvFueraDeHorario: la tercera clave opcional (negaciones)', () => {
  const B = base();
  it('la conducta de dos parámetros no cambia', () => {
    expect(L['pv'](lp(19, 16), B)).toBe(false);
    expect(L['pv'](lp(19, 19), B)).toBe(true);
    expect(L['pv'](lp(19, 16), {})).toBe(false);
  });
  it('NEGADO: clave vacía, ausente, de otra tienda o que no es texto: cierre general', () => {
    for (const k of [undefined, '', 'Oruro', 'lapaz', 0, null, {}, { ficha: {} }]) expect(L['pv'](lp(19, 16), B, k), String(k)).toBe(false);
    expect(L['pv'](lp(19, 16), B, 'SantaCruz')).toBe(true);
  });
  it('NEGADO: un dato mal formado se ignora (cierre general), también un cierre por tienda que no es posterior a la apertura', () => {
    for (const malo of ['x', '6:SantaCruz:25:00', '6:SantaCruz:15', '9:SantaCruz:15:00', 'SantaCruz:15:00', '6:SantaCruz:09:00', '', '6:Santa Cruz:15:00']) {
      expect(L['pv'](lp(19, 16), base({ horarioCierresPorTienda: malo }), 'SantaCruz'), malo).toBe(false);
    }
  });
  it('un dato válido de otro día no toca el sábado; solo ese día cambia', () => {
    const b = base({ horarioCierresPorTienda: '5:SantaCruz:15:00' });
    expect(L['pv'](lp(19, 16), b, 'SantaCruz')).toBe(false);
    expect(L['pv'](lp(18, 16), b, 'SantaCruz')).toBe(true);
  });
  it('sin días, apertura o cierre generales válidos nunca hay «fuera de horario», aunque haya cierre por tienda', () => {
    expect(L['pv'](lp(19, 16), { horarioCierresPorTienda: '6:SantaCruz:15:00' }, 'SantaCruz')).toBe(false);
  });
});

describe('P8: el panel de cobro pasa el contexto, y Casa Bermejo no llega a este camino', () => {
  it('el panel llama `fueraDeHorario(c.ahora, c.base, c)` una sola vez', () => {
    const src = readFileSync(R('Flujos/src/modulos/cobros/panel-de-cobro-y-comprobante.js'), 'utf8');
    expect(src.match(/d\.fueraDeHorario\(/g)?.length).toBe(1);
    expect(src).toContain('d.fueraDeHorario(c.ahora, c.base, c)');
  });
  it('NEGADO: Casa Bermejo no crea el comprobante ni llama `pvFueraDeHorario` en su armado ni en su código propio', () => {
    const dir = R('Flujos/clientes/casa-bermejo');
    const fuentes = [join(dir, 'construir.mjs')];
    const aqui = (p: string): string => readFileSync(p, 'utf8');
    for (const f of fuentes) { expect(aqui(f)).not.toMatch(/pnlCrearComprobante|pvFueraDeHorario|vdFueraDeHorario/); }
  });
});
