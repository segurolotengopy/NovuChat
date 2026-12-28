/**
 * WALISUMA, TANDA 2, P7 (19/12/2026): quien pregunta por un envío a Estados Unidos pasa con la encargada POR CÓDIGO (decisión de Andres, botón 19/12): el texto es «Nuestra encargada le ayuda a coordinar su envío a Estados Unidos.»,
 * con el botón y UN aviso `envio_exterior` (guarda de 30 minutos), por texto y por nota de voz, sin llamar al modelo. Todo va por DATO: `envioExterior.destinos` (ausente = apagado), `derivacionIntros.envio_exterior` y `motivosAviso.envio_exterior`.
 * Mensajes agregados al cliente: 0 (el mensaje que hoy dice «no realizamos envíos» pasa a ser este). Avisos: +1. Se prueba NEGANDO.
 */
import { describe, expect, it } from 'vitest';
import { ANA, BETO, crear, hablar, mAudio, modelo, mTexto, panelOk, textos } from './mundo';

const panel = () => panelOk({ catalogoWeb: { activo: true, derivar: false, enlace: 'https://catalogo.example.com/walisuma' } });
const cuerpo = (t: ReturnType<typeof hablar>) => textos(t).join(' ');
const conBoton = (t: ReturnType<typeof hablar>) => JSON.stringify(t.mensajes[0]?.payload ?? {}).includes('wa.me');
const llamoAlModelo = (t: ReturnType<typeof hablar>) => t.registro.map((r) => r.nodo).includes('Conversar con el modelo');
const INTRO = /Nuestra encargada le ayuda a coordinar su envío a Estados Unidos\./;
const turno = (texto: string, op: { base?: Record<string, unknown>; audio?: boolean; modeloDice?: ReturnType<typeof modelo> } = {}) =>
  hablar(crear({ panel: panel(), modeloDice: op.modeloDice ?? modelo('Con gusto, ¿qué pieza le interesa?'), ...(op.audio ? { medio: { transcripcion: texto } } : {}), ...(op.base ? { base: op.base } : {}) }), ANA, op.audio ? mAudio() : mTexto(texto));

describe('P7 · el envío a Estados Unidos pasa con la encargada: botón, UN aviso, sin modelo y sin «no»', () => {
  for (const texto of ['¿Hacen envíos a Estados Unidos?', 'Quiero que me envíen una cartera a USA', '¿Pueden mandar a EE.UU. un pedido?', 'Envío a los Estados Unidos, ¿cuánto sale?']) {
    it(`por texto «${texto}»: un mensaje con el texto de Andres, el botón y un aviso`, () => {
      const t = turno(texto);
      expect(t.mensajes).toHaveLength(1);
      expect(cuerpo(t)).toMatch(INTRO);
      expect(cuerpo(t)).not.toMatch(/\bno\b/i);
      expect(conBoton(t)).toBe(true);
      expect(t.avisos).toHaveLength(1);
      expect(JSON.stringify(t.avisos[0]?.payload)).toMatch(/envío a Estados Unidos/);
      expect(llamoAlModelo(t)).toBe(false);
    });
  }
  it('por nota de voz: el mismo resultado', () => {
    const t = turno('hola, ¿hacen envíos a Estados Unidos?', { audio: true });
    expect(t.mensajes).toHaveLength(1);
    expect(cuerpo(t)).toMatch(INTRO);
    expect(cuerpo(t)).not.toMatch(/\bno\b/i);
    expect(conBoton(t)).toBe(true);
    expect(t.avisos).toHaveLength(1);
    expect(llamoAlModelo(t)).toBe(false);
  });
  it('la guarda de 30 minutos: la segunda pregunta mantiene el botón y no repite el aviso; otro cliente sí avisa', () => {
    const m = crear({ panel: panel(), modeloDice: modelo('Con gusto.') });
    expect(hablar(m, ANA, mTexto('¿Envían a USA?')).avisos).toHaveLength(1);
    const t2 = hablar(m, ANA, mTexto('¿Y el envío a Estados Unidos, seguro?'));
    expect(conBoton(t2)).toBe(true);
    expect(t2.avisos).toHaveLength(0);
    expect(hablar(m, BETO, mTexto('¿Envían a USA?')).avisos).toHaveLength(1);
  });
});

describe('P7 · NEGADO: lo que no es un pedido de envío a Estados Unidos sigue su camino de hoy', () => {
  it('«vivo en USA, ¿tienen la cartera?» va al modelo (sin una palabra de envío)', () => {
    const t = turno('vivo en USA, ¿tienen la cartera?');
    expect(llamoAlModelo(t)).toBe(true);
    expect(cuerpo(t)).not.toMatch(INTRO);
    expect(t.avisos).toHaveLength(0);
  });
  it('«se usa para viajes» no deriva', () => {
    const t = turno('¿La cartera se usa para viajes?');
    expect(llamoAlModelo(t)).toBe(true);
    expect(cuerpo(t)).not.toMatch(INTRO);
    expect(t.avisos).toHaveLength(0);
  });
  it('Argentina sigue como hoy: no deriva por este detector (va al modelo)', () => {
    const t = turno('¿Hacen envíos a Argentina?');
    expect(llamoAlModelo(t)).toBe(true);
    expect(cuerpo(t)).not.toMatch(INTRO);
    expect(t.avisos).toHaveLength(0);
  });
  it('un envío dentro de Bolivia no deriva por este detector', () => {
    const t = turno('¿Hacen envíos a Santa Cruz?');
    expect(cuerpo(t)).not.toMatch(INTRO);
  });
  it('sin el dato `envioExterior` (apagado), la conducta de hoy: va al modelo', () => {
    for (const base of [{ envioExterior: '' }, { envioExterior: '{"destinos":[]}' }]) {
      const t = turno('¿Hacen envíos a Estados Unidos?', { base });
      expect(llamoAlModelo(t)).toBe(true);
      expect(cuerpo(t)).not.toMatch(INTRO);
    }
  });
});
