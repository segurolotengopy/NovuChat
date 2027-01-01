/**
 * El anuncio dentro de una ráfaga (`Flujos/src/modulos/campanas/anuncio-de-la-rafaga.js`), la pieza pura. Pruebas NEGADAS: cuándo NO se toma el anuncio de otro mensaje del grupo.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';

type Fa = { faEntradaDelGrupo: (entrada: unknown, agrupado: unknown, consulta: unknown) => unknown };
const { faEntradaDelGrupo } = cargarFuente<Fa>(['Flujos/src/modulos/campanas/anuncio-de-la-rafaga.js'], ['faEntradaDelGrupo']);

const ID = '120210000000001';
const OTRO = '120210000000002';
const entrada = { from: 'x', anuncio: false, anuncioId: '', anuncioTitular: '', anuncioCuerpo: '' };
const agrupado = (ids: unknown = ['a', 'b']) => ({ rafaga: { accion: 'agrupado', ids } });
const consulta = (fragmentos: unknown) => ({ rafaga: { v: 1, fragmentos } });
const fr = (idMeta: string, adId?: unknown) => ({ idMeta, tipo: 'text', texto: 't', ms: 1, ...(adId === undefined ? {} : { adId }) });

describe('faEntradaDelGrupo', () => {
  it('toma el `adId` del grupo, en una copia sin titular ni cuerpo', () => {
    const r = faEntradaDelGrupo(entrada, agrupado(), consulta([fr('a', ID), fr('b')]));
    expect(r).toEqual({ ...entrada, anuncio: true, anuncioId: ID });
    expect(r).not.toBe(entrada);
    expect(entrada.anuncio).toBe(false);
  });
  it('con varios, gana el último del grupo', () => {
    expect(faEntradaDelGrupo(entrada, agrupado(), consulta([fr('a', ID), fr('b', OTRO)]))).toMatchObject({ anuncioId: OTRO });
  });
  it('NIEGA: con `referral` propio devuelve la misma entrada', () => {
    const propia = { ...entrada, anuncio: true, anuncioId: OTRO, anuncioTitular: 'Titular' };
    expect(faEntradaDelGrupo(propia, agrupado(), consulta([fr('a', ID)]))).toBe(propia);
  });
  it('NIEGA: un anuncio fuera del grupo no se toma', () => {
    expect(faEntradaDelGrupo(entrada, agrupado(['b']), consulta([fr('a', ID), fr('b')]))).toBe(entrada);
    expect(faEntradaDelGrupo(entrada, agrupado([]), consulta([fr('', ID)]))).toBe(entrada);
  });
  it('NIEGA: fragmentos sin `adId` (servidor anterior) no cambian nada', () => {
    expect(faEntradaDelGrupo(entrada, agrupado(), consulta([fr('a'), fr('b')]))).toBe(entrada);
  });
  it('NIEGA: datos mal formados devuelven la entrada y no lanzan', () => {
    const casos: [unknown, unknown][] = [
      [null, null], [undefined, consulta([fr('a', ID)])], [agrupado(), null], [agrupado(), { error: 'timeout' }], [{}, consulta([fr('a', ID)])],
      [agrupado('a'), consulta([fr('a', ID)])], [agrupado(), consulta('a')], [agrupado(), consulta([null, 5, fr('a', 7), fr('a', '')])],
    ];
    for (const [a, c] of casos) expect(faEntradaDelGrupo(entrada, a, c), JSON.stringify([a, c])).toBe(entrada);
    for (const e of [null, undefined, 'x']) expect(faEntradaDelGrupo(e, agrupado(), consulta([fr('a', ID)]))).toBe(e);
  });
});

/** La expresión que da el id a pedir, sacada de la URL de «Ficha del anuncio» del JSON GENERADO, evaluada con un `$` de mentira. */
function idDelIf(archivo: string, propio: { referral?: Record<string, unknown> }, agrupada: unknown, consultada: unknown): string {
  const flujo = JSON.parse(readFileSync(join(RAIZ_REPO, archivo), 'utf8')) as { nodes: { name: string; parameters: { url?: string } }[] };
  const url = String(flujo.nodes.find((n) => n.name === 'Ficha del anuncio')!.parameters.url);
  const expresion = url.slice(url.indexOf('{{ ') + 3, -3);
  const ref = propio.referral;
  const nodos: Record<string, unknown> = {
    'Carga de entrada': { messages: [ref ? { referral: ref } : {}] },
    'Puerta del turno': { ruta: 'sigue' },
    'Config base': { fichaDelAnuncio: true },
    'Normalizar entrada': { ...entrada, ...(ref ? { anuncio: true, anuncioId: String(ref['source_id']) } : {}) },
    ...(agrupada ? { 'Agrupar ráfaga': agrupada } : {}),
    ...(consultada ? { 'Consultar ráfaga': consultada } : {}),
  };
  const $ = (n: string) => ({ isExecuted: n in nodos, first: () => ({ json: nodos[n] }) });
  return vm.runInNewContext(expresion, { $ }) as string;
}

const LARGO = '1'.repeat(21);
const TABLA: [string, unknown, unknown, string][] = [
  ['uno en el grupo', agrupado(), consulta([fr('a', ID), fr('b')]), ID],
  ['varios: el último', agrupado(), consulta([fr('a', ID), fr('b', OTRO)]), OTRO],
  ['21 dígitos después de uno válido: gana el válido', agrupado(), consulta([fr('a', ID), fr('b', LARGO)]), ID],
  ['32 dígitos solo', agrupado(), consulta([fr('a', '1'.repeat(32))]), ''],
  ['7 dígitos', agrupado(), consulta([fr('a', '1234567')]), ''],
  ['fuera del grupo', agrupado(['b']), consulta([fr('a', ID), fr('b')]), ''],
  ['fuera del grupo después de uno de dentro', agrupado(['a']), consulta([fr('a', ID), fr('z', OTRO)]), ID],
  ['sin `adId`', agrupado(), consulta([fr('a'), fr('b')]), ''],
  ['`adId` que no es texto', agrupado(), consulta([fr('a', 120210000000001)]), ''],
  ['fragmento sin `idMeta`', agrupado(['']), consulta([fr('', ID)]), ''],
  ['respuesta caída', agrupado(), { error: 'timeout' }, ''],
  ['la ráfaga no corrió', null, null, ''],
];

describe.each(['Flujos/clientes/walisuma/walisuma.json', 'Flujos/clientes/casa-bermejo/casa-bermejo.json'])('paridad entre «¿Pedir la ficha del anuncio?» y `faEntradaDelGrupo` en %s', (archivo) => {
  it.each(TABLA)('%s: deciden el mismo id', (_caso, a, c, esperado) => {
    expect(idDelIf(archivo, {}, a, c)).toBe(esperado);
    expect((faEntradaDelGrupo(entrada, a, c) as { anuncioId: string }).anuncioId).toBe(esperado);
  });
  it('NIEGA: con `referral` propio ninguna de las dos toma el del grupo', () => {
    const propia = { ...entrada, anuncio: true, anuncioId: OTRO };
    expect(idDelIf(archivo, { referral: { source_type: 'ad', source_id: OTRO } }, agrupado(), consulta([fr('a', ID)]))).toBe(OTRO);
    expect(faEntradaDelGrupo(propia, agrupado(), consulta([fr('a', ID)]))).toBe(propia);
  });
});
