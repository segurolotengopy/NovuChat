/** MENÚ AGRUPADO (15/12/2026): repartir en grupos no pierde, no repite y no esconde ninguna opción. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GRUPOS, RUTA_SUELTA, agrupar, claveDeRuta, leerCerrados } from '../../web/src/central/lib/menuGrupos';
import { REGISTRO } from '../../functions/src/registro';

const APP = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '../../web/src/App.tsx'), 'utf8');
const agrupadas = new Set([RUTA_SUELTA, ...GRUPOS.flatMap((g) => g.rutas)]);

describe('menú agrupado', () => {
  it('toda opción fija de App.tsx tiene su grupo', () => {
    const nav = APP.slice(APP.indexOf('<GruposDelMenu'), APP.indexOf('</GruposDelMenu>'));
    const rutas = [...nav.matchAll(/to=(?:"([^"]+)"|\{`\/negocio\/\$\{tenantId\}\/([a-z-]+)`\})/g)].map((m) => m[1] ?? m[2]);
    expect(rutas.length).toBeGreaterThanOrEqual(14);
    expect(rutas.filter((r) => !agrupadas.has(r!))).toEqual([]);
  });
  it('toda pestaña del registro tiene su grupo', () => {
    const rutas = REGISTRO.flatMap((m) => m.pestanas.map((p) => p.ruta));
    expect(rutas.length).toBeGreaterThanOrEqual(5);
    expect(rutas.filter((r) => !agrupadas.has(r))).toEqual([]);
  });
  it('ninguna ruta está en dos grupos', () => {
    const todas = GRUPOS.flatMap((g) => g.rutas);
    expect(new Set(todas).size).toBe(todas.length);
  });
  it('cada opción sale exactamente una vez, y la desconocida queda suelta al final', () => {
    const r = ['/bitacora', '/negocio/x/bitacora', '/negocio/x/pagar', '/negocio/x/inicio', '/negocio/x/nueva'];
    const m = agrupar(r, (x) => x);
    expect(m.sueltas).toEqual(['/negocio/x/inicio']);
    expect(m.resto).toEqual(['/negocio/x/nueva']);
    expect(m.grupos.map((g) => [g.grupo.id, g.opciones])).toEqual([
      ['plataforma', ['/bitacora']], ['cuenta', ['/negocio/x/pagar']], ['soporte', ['/negocio/x/bitacora']]]);
    expect([...m.sueltas, ...m.grupos.flatMap((g) => g.opciones), ...m.resto].sort()).toEqual([...r].sort());
  });
  it('un grupo sin opciones no se pinta', () => expect(agrupar(['/negocio/x/inicio'], (x) => x).grupos).toEqual([]));
  it('la conversación abierta sigue contando como Conversaciones', () =>
    expect(claveDeRuta('/negocio/x/conversaciones/59170000008')).toBe('conversaciones'));
  it('«Administrar negocio» cuenta como Negocios', () => {
    expect(claveDeRuta('/negocios/x/administrar')).toBe('/negocios');
    expect(claveDeRuta('/negocios')).toBe('/negocios');
  });
  it('NEGATIVA: una preferencia dañada deja todos los grupos abiertos', () => {
    for (const v of [null, '', '{', '"cuenta"', '{"a":1}', '["otro"]', '[1,null]']) expect(leerCerrados(v)).toEqual([]);
    expect(leerCerrados('["cuenta","otro"]')).toEqual(['cuenta']);
  });
});
