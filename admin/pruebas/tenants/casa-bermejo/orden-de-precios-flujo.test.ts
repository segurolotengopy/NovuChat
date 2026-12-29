/** CASA BERMEJO · la lista que anuncia un orden de precio sale ordenada, y «el primero» del cliente es el primero que LEYÓ (28/12/2026). Corre el JSON versionado; solo el modelo y la red son dobles. Datos ficticios. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { ANA, catalogoOk, crear, hablar, modelo, mTexto, panelOk, textos } from './mundo';
import { CATALOGO_AIRES } from './catalogo-ficticio-aires';

const CARO = '• Aire acondicionado TCL 18.000 BTU On/Off: 5.170 Bs', BARATO = '• Aire acondicionado IKA 18.000 BTU On/Off: 4.380 Bs';
const mundo = (texto: string): ReturnType<typeof crear> => crear({
  panel: panelOk({ catalogo: CATALOGO_AIRES }), catalogo: catalogoOk({}, CATALOGO_AIRES), base: { textoLibreParaTodos: 'true', tratamiento: 'tu' }, modeloDice: modelo(texto),
});
const ficha = (m: ReturnType<typeof crear>): J => (m.sd['casabermejo'] as J)[ANA] as J;

describe('el orden que se muestra', () => {
  it('sale de menor a mayor, sin pasar con recepción, y lo ofrecido queda en el orden que leyó el cliente', () => {
    const m = mundo(`Para 30 m² te recomiendo un equipo de 18.000 BTU. Opciones, de menor a mayor precio:\n${CARO}\n${BARATO}\n\n¿Cuál prefieres?`);
    const r = hablar(m, ANA, mTexto('¿Qué aire me recomiendas para 30 m²?'));
    const t = textos(r).join('\n');
    expect(t).toContain('recomiendo un equipo de 18.000 BTU');
    expect(t.indexOf('IKA 18.000')).toBeGreaterThan(-1);
    expect(t.indexOf('IKA 18.000')).toBeLessThan(t.indexOf('TCL 18.000'));
    expect(r.avisos).toHaveLength(0);
    expect(r.mensajes).toHaveLength(1);
    expect(ficha(m)['ofrecidos']).toEqual(['ika-18-onoff', 'tcl-18-onoff']);
    hablar(m, ANA, mTexto('el primero'));
    expect((ficha(m)['carrito'] as J[]).map((l) => l['id'])).toEqual(['ika-18-onoff']);
  });
  it('NEGADA: sin anunciar un orden de precio, sale como la escribió el modelo', () => {
    const t = textos(hablar(mundo(`Opciones de 18.000 BTU:\n${CARO}\n${BARATO}\n\n¿Cuál prefieres?`), ANA, mTexto('¿Qué aire me recomiendas para 30 m²?'))).join('\n');
    expect(t.indexOf('TCL 18.000')).toBeGreaterThan(-1);
    expect(t.indexOf('TCL 18.000')).toBeLessThan(t.indexOf('IKA 18.000'));
  });
});

describe('el borrador de la guía de m²', () => {
  it('el flujo versionado resuelve todas sus marcas, {TRATO} y {EMOJIS} incluidas', () => {
    const borrador = JSON.parse(readFileSync(new URL('../../../scripts/datos/casa-bermejo/borrador-capacidad-por-m2.json', import.meta.url), 'utf8')) as { promptVoz: string[] };
    expect(borrador.promptVoz.join('\n')).toMatch(/\{EMOJIS\}[^]*\{TRATO\}/);
    let cuerpo = '';
    const m = crear({ panel: panelOk({ catalogo: CATALOGO_AIRES }), catalogo: catalogoOk({}, CATALOGO_AIRES), base: { textoLibreParaTodos: 'true', tratamiento: 'tu', promptVoz: JSON.stringify(borrador.promptVoz) }, modeloDice: (ll) => { cuerpo = JSON.stringify(ll.cuerpo); return modelo('Con gusto.'); } });
    hablar(m, ANA, mTexto('¿Qué aire me recomiendas para 30 m²?'));
    expect(cuerpo).toContain('De 24 a 36 m²');
    expect(cuerpo).toContain('1 a 3 emojis como máximo; también cuando pasas con recepción). **Trata al cliente siempre de');
    expect(cuerpo).not.toMatch(/\{(?:TRATO|EMOJIS|UBICACION|HORARIO|GRUPO_ENLACE|NEGOCIO)\}/);
  });
});
