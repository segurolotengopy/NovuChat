/**
 * «NO DISPONEMOS» ES UN DATO DE WALISUMA, NO UN CAMBIO DE LA PIEZA COMÚN (Walisuma tanda 2, P2, condición 1 de la Principal, 19/12/2026).
 * La pieza `core/texto/negativa-sin-respaldo.js` está en 6 flujos (Walisuma, Casa Bermejo `no_sabe`, agenda mínima, chat NovuChat, CEAMI y Demo B). Meta:
 *  (a) en los otros cinco, «No disponemos de envíos a Oruro.» da EXACTAMENTE la salida de la pieza de main (fixture del 19/12/2026, base cfbeb1b5): sin derivación nueva;
 *  (b) solo Walisuma, por el dato `redaccion.negativaSinRespaldo.formasAdicionales` de su `config-base.json`, la deriva;
 *  (c) ningún otro tenant lleva ese dato.
 * Se prueba con la pieza fuente y, donde el JSON versionado lo permite, con el código real de «Procesar respuesta» del flujo.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cargarFuente } from './fuente-vm';
import { codigoDe, configBase, ejecutar, leerFlujo, type J } from '../lib/flujo.ts';

type Fn = (t: unknown, op: unknown) => { hay: boolean; resto: string };
const nueva = cargarFuente<{ ctNegativaSinRespaldo: Fn }>(['Flujos/src/core/texto/negativa-sin-respaldo.js'], ['ctNegativaSinRespaldo']).ctNegativaSinRespaldo;
const vieja = cargarFuente<{ ctNegativaSinRespaldo: Fn }>(['admin/pruebas/fixtures/negativa-sin-respaldo.main-2026-12-19.js'], ['ctNegativaSinRespaldo']).ctNegativaSinRespaldo;
const RAIZ = new URL('../../../', import.meta.url);

const norm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const oraciones = (t: string) => t.split(/(?<=[.!?…])\s+/).filter((o) => o.trim() !== '');
const unir = (v: unknown) => (Array.isArray(v) && v.length > 0 ? new RegExp(v.map((x) => '(?:' + String(x) + ')').join('|')) : null);
const lista = (s: unknown) => { const p = String(s ?? '').split('|').map((x) => norm(x.trim())).filter(Boolean); return p.length ? new RegExp('\\b(?:' + p.join('|') + ')\\b') : null; };
const datoJson = (v: unknown): J | null => (typeof v === 'string' && v.trim() !== '' ? (JSON.parse(v) as J) : null);

const ORUROS = ['No disponemos de envíos a Oruro.', 'No disponemos de envíos a Oruro. ¿Algo más?', 'El chal es de alpaca. No disponemos de envíos a Oruro.'];
const OTROS = ['Disponemos de envíos a Oruro.', 'No disponemos de ese color.', '¿No disponen de envío?', 'No realizamos envíos a Estados Unidos.', 'Lamentablemente no hacemos envíos al exterior.', 'No hay problema, con gusto.', 'Por ahora no.'];
const CONSULTAS = ['', '¿Envían a Oruro?', '¿Hacen envíos a Oruro?'];

const ceami = leerFlujo('clientes/ceami-demo/ceami-demo.json');
const demoB = leerFlujo('clientes/demo-b/demo-b-venta-cobro.json');
const agenda = configBase(leerFlujo('clientes/agenda-minima/agenda-minima.prueba.json'));
const CEAMI = datoJson(configBase(ceami)['negativaSinRespaldo']);
const DEMOB = datoJson(configBase(demoB)['negativaSinRespaldo']);

// Las operaciones con que cada flujo llama a la pieza (los datos son los de cada flujo; ninguno trae `formasAdicionales`).
const FLUJOS: [string, Record<string, unknown>][] = [
  ['Casa Bermejo (no_sabe)', { norm, oraciones, respaldos: null }],
  ['agenda mínima', { norm, oraciones, temas: lista(agenda['negativaSinRespaldoTemas']), respaldos: lista(agenda['negativaSinRespaldoRespaldos']) }],
  ['chat NovuChat', { norm, oraciones, respaldos: null }],
  ['CEAMI', { norm, oraciones, temas: unir(CEAMI?.['temas']), respaldos: unir(CEAMI?.['respaldos']) }],
  ['Demo B', { norm, oraciones, temas: unir(DEMOB?.['temas']), respaldos: unir(DEMOB?.['respaldos']) }],
];

describe('(a) los otros cinco flujos: la salida es EXACTAMENTE la de main', () => {
  for (const [nombre, op] of FLUJOS) {
    it(`${nombre}: «No disponemos de envíos a Oruro.» y el resto del corpus dan lo mismo que la pieza de main, y no derivan`, () => {
      for (const t of [...ORUROS, ...OTROS]) for (const consulta of CONSULTAS) {
        expect(nueva(t, { ...op, consulta }), `${t} | ${consulta}`).toEqual(vieja(t, { ...op, consulta }));
      }
      for (const t of ORUROS) expect(nueva(t, { ...op, consulta: '¿Envían a Oruro?' }).hay, t).toBe(false);
    });
  }
  for (const [nombre, f] of [['CEAMI', ceami], ['Demo B', demoB]] as const) {
    it(`${nombre}: el código real de «Procesar respuesta» deja pasar «No disponemos de envíos a Oruro.» sin transferir`, () => {
      const ent = { from: '59100000011', numeroDueno: '59100000022', nombreNegocio: 'Negocio', userInput: '¿Envían a Oruro?', ventaApagada: true, moneda: 'Bs', rotuloDemo: 'QR DE DEMOSTRACIÓN', textoPagoSimulado: 'SIMULADO', negativaSinRespaldo: configBase(f)['negativaSinRespaldo'] };
      const r = ejecutar(codigoDe(f, 'Procesar respuesta'), [{ output: 'No disponemos de envíos a Oruro.' }], { 'Normalizar entrada': [ent] }, { $getWorkflowStaticData: () => ({}) })[0]!;
      expect(r['transferir']).not.toBe(true);
      expect(JSON.stringify(r['avisos'] ?? [])).not.toContain('negativa_sin_respaldo');
    });
  }
});

describe('(b) Walisuma: el dato de su tenant la hace derivar', () => {
  const datos = JSON.parse(readFileSync(new URL('admin/scripts/datos/walisuma/config-base.json', RAIZ), 'utf8')) as { redaccion: { negativaSinRespaldo: { respaldos: string[]; formasAdicionales?: string[] } } };
  const n = datos.redaccion.negativaSinRespaldo;
  const op = { norm, oraciones, respaldos: unir(n.respaldos), formasAdicionales: unir(n.formasAdicionales), consulta: '¿Envían a Oruro?' };
  it('el dato existe', () => { expect(n.formasAdicionales?.length ?? 0).toBeGreaterThan(0); });
  for (const t of ORUROS) it(`«${t}» deriva`, () => { expect(nueva(t, op).hay).toBe(true); });
  it('NEGADO: «Disponemos de envíos…», «No disponemos de ese color.», «¿no disponen de envío?» y la cortesía no derivan', () => {
    for (const t of ['Disponemos de envíos a Oruro.', 'No disponemos de ese color.', '¿No disponen de envío?', 'No hay problema, con gusto.']) expect(nueva(t, op).hay, t).toBe(false);
  });
});

describe('(c) solo Walisuma lleva el dato', () => {
  it('ningún otro tenant trae `formasAdicionales` ni `piezaNegada` en sus datos', () => {
    const conDato: string[] = [];
    for (const dir of readdirSync(new URL('admin/scripts/datos/', RAIZ), { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      for (const f of readdirSync(new URL(`admin/scripts/datos/${dir.name}/`, RAIZ))) {
        if (!f.endsWith('.json')) continue;
        if (/formasAdicionales|piezaNegada/.test(readFileSync(new URL(`admin/scripts/datos/${dir.name}/${f}`, RAIZ), 'utf8'))) conDato.push(`${dir.name}/${f}`);
      }
    }
    expect(conDato).toEqual(['walisuma/config-base.json']);
  });
});
