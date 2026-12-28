/**
 * Los términos que NO son un destino (el país, el cruce fronterizo…) de `atajos-de-turno.js` vienen de los DATOS del comercio (`catalogoExterno.lugaresNoDestino`),
 * no de una lista escrita en la pieza común (20/12/2026). Afirmada: con el dato de Casa Bermejo el comportamiento es el de siempre. Negada: la pieza no trae la lista
 * (sin el dato, un término que el comercio no declara sí cuenta como lugar) y los datos de Casa Bermejo la declaran entera.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { leerFuentes, RAIZ_REPO } from '../../core/fuente-vm';

const PIEZA = 'Flujos/src/modulos/venta-digital/atajos-de-turno.js';
const DATOS = JSON.parse(readFileSync(join(RAIZ_REPO, 'admin/scripts/datos/casa-bermejo/config-base.json'), 'utf8')) as { catalogoExterno: { lugaresDeEnvio: Record<string, string[]>; lugaresNoDestino?: string[]; lugaresNoProvincia?: string[] } };
type Lugares = { atAtajo: (d: Record<string, unknown>) => { tipo: string; provincia?: string } | null; atLugarNombrado: (t: string, l: string[], n: (x: string) => string, a: boolean) => string; atLugarDeEnvio: (t: string, p: unknown, d: string, m: string, n: (x: string) => string) => string };
/** La pieza en un contexto vacío, con (o sin) un `vdDato` que devuelve `catalogoExterno` como el nodo «Config base». */
function cargar(catalogoExterno: unknown): Lugares {
  // `edModoDeTexto` y `qdConsulta` son piezas hermanas: aquí, dobles que dicen «envío a <lo escrito tras «soy de »>» y «no es una consulta de envíos».
  const dobles = `function edModoDeTexto(t) { return { modo: 'envio', lugar: String(t).replace(/^soy de /, '') }; } function qdConsulta() { return ''; }`;
  const dato = catalogoExterno === undefined ? '' : `function vdDato(c) { if (c !== 'catalogoExterno') throw new Error('falta'); return ${JSON.stringify(catalogoExterno)}; }`;
  return vm.runInNewContext(`${dobles}\n${dato}\n${leerFuentes(['Flujos/src/modulos/venta-digital/solo-gracias.js', PIEZA])}\n({ atAtajo, atLugarNombrado, atLugarDeEnvio });`, Object.create(null)) as Lugares;
}
const norm = (t: string): string => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const AR = DATOS.catalogoExterno.lugaresDeEnvio['AR'] as string[];

describe('atajos-de-turno: lo que no es un destino es DATO del comercio', () => {
  it('la pieza común no trae la lista escrita en el código', () => {
    expect(readFileSync(join(RAIZ_REPO, PIEZA), 'utf8')).not.toMatch(/argentina\|bolivia|argentina\|aguas blancas|rosario\|oran/);
  });
  it('los datos de Casa Bermejo la declaran entera (cada término está en la lista de lugares o es un país)', () => {
    expect(DATOS.catalogoExterno.lugaresNoDestino).toEqual(['argentina', 'bolivia', 'pasero', 'paseo', 'aguas blancas']);
    expect(DATOS.catalogoExterno.lugaresNoProvincia).toEqual(['argentina', 'aguas blancas', 'pasero', 'rosario', 'oran', 'tartagal']);
  });
  it('AFIRMADA: con el dato de Bermejo, «argentina», «pasero» y «aguas blancas» no cuentan como lugar y un lugar real sí', () => {
    const p = cargar(DATOS.catalogoExterno);
    expect(p.atLugarNombrado('envíos a Argentina', AR, norm, true)).toBe('');
    expect(p.atLugarNombrado('tengo un pasero en aguas blancas', AR, norm, true)).toBe('');
    expect(p.atLugarNombrado('envío a Jujuy', AR, norm, true)).toBe('Jujuy');
    expect(p.atLugarNombrado('Asén envío a bueno aire', AR, norm, true)).toBe('Buenos Aires');
    expect(p.atLugarDeEnvio('envío a Jujuy', DATOS.catalogoExterno.lugaresDeEnvio, 'AR', 'AR', norm)).toBe('Jujuy y a ');
  });
  it('NEGADA: sin el dato de «lugares que no son destino», esos términos cuentan como lugares (la pieza no los trae)', () => {
    const sinDato = { lugaresDeEnvio: DATOS.catalogoExterno.lugaresDeEnvio };
    expect(cargar(sinDato).atLugarNombrado('envíos a Argentina', AR, norm, true)).toBe('Argentina');
    expect(cargar(undefined).atLugarNombrado('envíos a Argentina', AR, norm, true)).toBe('Argentina');
  });
  it('NEGADA: el dato de OTRO comercio manda: lo que declara se descarta y lo que no, no', () => {
    const otro = cargar({ lugaresNoDestino: ['argentina'] });
    expect(otro.atLugarNombrado('envíos a Argentina', AR, norm, true)).toBe('');
    expect(otro.atLugarNombrado('un pasero', AR, norm, true)).toBe('Pasero');
  });
  const turno = (t: string): Record<string, unknown> => ({ n: t, texto: t, esAr: true, carrito: [{ id: 'x' }], modo: '', qrAbierto: false });
  it('AFIRMADA: con el dato de Bermejo, «soy de Jujuy» fija el envío y «soy de Rosario» o «de Aguas Blancas» no es una provincia (nunca fija el envío)', () => {
    const p = cargar(DATOS.catalogoExterno);
    expect(p.atAtajo(turno('soy de jujuy'))).toEqual({ tipo: 'envio_provincia', provincia: 'Jujuy' });
    for (const l of ['argentina', 'aguas blancas', 'pasero', 'rosario', 'oran', 'tartagal']) expect(p.atAtajo(turno('soy de ' + l))?.tipo, l).not.toBe('envio_provincia');
  });
  it('NEGADA: sin el dato `lugaresNoProvincia`, «soy de Rosario» sí fija el envío (la pieza no trae la lista)', () => {
    expect(cargar({ lugaresDeEnvio: DATOS.catalogoExterno.lugaresDeEnvio }).atAtajo(turno('soy de rosario'))).toEqual({ tipo: 'envio_provincia', provincia: 'Rosario' });
  });
});
