/**
 * El anuncio dentro de una ráfaga (`Flujos/src/modulos/campanas/anuncio-de-la-rafaga.js`), la pieza pura. Pruebas NEGADAS: cuándo NO se toma el anuncio de otro mensaje del grupo.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';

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
