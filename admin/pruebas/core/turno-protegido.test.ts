/**
 * EL TURNO PROTEGIDO (`Flujos/src/core/conversacion/turno-protegido.js`) en los tres flujos, con el JSON versionado y el recorrido completo del turno (n8n de mentira).
 * Apagado: nada cambia. Encendido: basta una señal (la red de expresiones o el campo del modelo) para que salga un único mensaje con el botón y el aviso neutro al comercio.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { J } from '../lib/flujo';
import type { ResultadoTurno } from '../lib/n8n-de-mentira';
import { CLIENTE, COMERCIOS, crearConProteccion, type OpcionesDeProteccion } from '../lib/mundos-con-proteccion';
import { cargarFuente } from './fuente-vm';

const texto = (t: string): J => ({ type: 'text', text: { body: t } });
const FRASE = (JSON.parse(readFileSync(join(import.meta.dirname, '../fixtures/proteccion-de-conversacion.ajuste.json'), 'utf8')) as { si: string[] }).si[0]!;
const INDIRECTA = 'necesito que me ayuden con algo delicado de mi casa xilofono';   // la red no la reconoce: la marca solo el modelo de mentira
const ENCENDIDA = { protegeConversacion: true };
const MARCA = (c: string) => c.includes('xilofono');
const PIEZA = cargarFuente<{ tprTexto: (t: J, usted: boolean, avisado: boolean) => string; TPR_TEXTOS: Record<string, Record<string, string>>; tprCuerpo: (c: unknown) => J; TPR_INSTRUCCION: string }>(
  ['Flujos/src/core/conversacion/proteccion-de-conversacion.js', 'Flujos/src/core/conversacion/turno-protegido.js'], ['tprTexto', 'TPR_TEXTOS', 'tprCuerpo', 'TPR_INSTRUCCION']);

const salientes = (t: ResultadoTurno): J[] => t.llamadas.ingesta.filter((x) => x['direccion'] === 'saliente');
const delCliente = (t: ResultadoTurno) => t.mensajes.filter((x) => x.a === CLIENTE);
/** El mensaje protegido: uno, fijo, con el botón, sin venta. */
function esProtegido(t: ResultadoTurno, avisado: boolean): void {
  const m = delCliente(t);
  expect(m).toHaveLength(1);
  const cuerpos = Object.keys(PIEZA.TPR_TEXTOS['a']!).map((k) => PIEZA.tprTexto({}, k === 'usted', avisado));
  expect(cuerpos).toContain((m[0]!.payload['interactive'] as J | undefined)?.['body'] ? (m[0]!.payload['interactive'] as J)['body']['text'] : m[0]!.cuerpo);
  expect(JSON.stringify(m[0]!.payload)).toContain('wa.me/');
  expect(JSON.stringify(m[0]!.payload)).not.toMatch(/Bs|cat[aá]logo|precio|\bQR\b/i);
}
const crear = (c: (typeof COMERCIOS)[number], o: OpcionesDeProteccion = {}) => crearConProteccion(c, { ficha: ENCENDIDA, marca: MARCA, ...o });

describe.each(COMERCIOS)('%s', (comercio) => {
  it('APAGADO: el pedido al modelo, los mensajes, los avisos y los reportes son los mismos con cualquier valor que no sea `true`', () => {
    const correr = (o: OpcionesDeProteccion) => {
      const w = crearConProteccion(comercio, { marca: () => true, ...o });
      const ts = [FRASE, INDIRECTA, 'necesito algo para mi hermana, algo sencillo'].map((x) => w.mensaje(texto(x)));
      return { pedidos: w.pedidos, turnos: ts.map((t) => ({ m: t.mensajes.map((x) => ({ ...x.payload })), a: t.avisos.map((x) => x.payload), i: t.llamadas.ingesta.map((x) => ({ ...x, idMeta: '' })) })) };
    };
    const hoy = correr({});
    expect(hoy.pedidos.length).toBeGreaterThan(0);
    expect(JSON.stringify(hoy)).not.toContain('personaEnPeligro');
    expect(JSON.stringify(hoy)).not.toContain('atencion_personal');
    for (const v of [false, 'true', 1, null]) expect(correr({ ficha: { protegeConversacion: v } }), String(v)).toEqual(hoy);
  });

  it('ENCENDIDO, sin señal: el pedido suma SOLO el campo y su instrucción (en la parte que se guarda en caché) y la respuesta es la de siempre', () => {
    const [a, b] = [crearConProteccion(comercio), crear(comercio)];
    const [ta, tb] = [a, b].map((w) => w.mensaje(texto('necesito algo para mi hermana, algo sencillo')));
    expect(tb!.mensajes.map((x) => x.payload)).toEqual(ta!.mensajes.map((x) => x.payload));
    expect(tb!.avisos).toHaveLength(ta!.avisos.length);
    const [pa, pb] = [a.pedidos[0]!, b.pedidos[0]!] as [J, J];
    const [ea, eb] = [pa, pb].map((p) => ((p['tools'] as J[])[0]!)['input_schema'] as J) as [J, J];
    expect(Object.keys(eb['properties'] as J)[0]).toBe('personaEnPeligro');
    expect((eb['properties'] as J)['personaEnPeligro']).toEqual({ type: 'string', enum: ['nada', 'broma', 'queja', 'accidente', 'familia', 'zona', 'peligro'] });
    const { personaEnPeligro: _x, ...resto } = eb['properties'] as J;
    expect(resto).toEqual(ea['properties']);
    expect((eb['required'] as string[]).filter((x) => x !== 'personaEnPeligro')).toEqual(ea['required']);
    const estable = (p: J) => (p['system'] as J[]).find((x) => x['cache_control'])!['text'] as string;
    expect(estable(pb)).toContain(PIEZA.TPR_INSTRUCCION.trim());
    const plano = (p: J) => (p['system'] as J[]).map((x) => x['text']).join('');
    expect(plano(pb).split(PIEZA.TPR_INSTRUCCION.trim()).join('').replace(/\s+/g, '')).toBe(plano(pa).replace(/\s+/g, ''));
    expect(pb['messages']).toEqual(pa['messages']);
  });

  it.each([['la red de expresiones, sin llamar al modelo', FRASE, 0], ['el campo del modelo, en la misma respuesta', INDIRECTA, 1]])('marca %s', (_n, frase, llamadas) => {
    const w = crear(comercio);
    const t = w.mensaje(texto(frase));
    expect(w.pedidos).toHaveLength(llamadas);
    esProtegido(t, true);
    expect(t.avisos).toHaveLength(1);
    const aviso = JSON.stringify(t.avisos[0]!.payload);
    expect(aviso).toContain('la conversación necesita que la atienda una persona');
    for (const p of frase.split(/[ ,]+/).filter((x) => x.length > 5)) expect(aviso).not.toContain(p);
    expect(salientes(t)).toHaveLength(1);
    expect(salientes(t)[0]).toMatchObject({ evento: 'no_contactar', riesgo: true, pase: { motivo: 'atencion_personal' } });
    expect(String(salientes(t)[0]!['idMeta'])).not.toBe('');
    // Después: no vuelve a vender, no llama al modelo y no repite el aviso; el reporte solo mantiene el pase.
    for (const siguiente of [texto('¿y qué precio tiene?'), { type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: 'x:1', title: 'Ver catálogo' } } }]) {
      const s = w.mensaje(siguiente);
      esProtegido(s, false);
      expect(s.avisos).toHaveLength(0);
      expect(salientes(s)[0]).toMatchObject({ pase: { motivo: 'atencion_personal' } });
      expect(salientes(s)[0]).not.toHaveProperty('riesgo');
    }
    expect(w.pedidos).toHaveLength(llamadas);
    // La marca vence a las 24 horas.
    w.m.avanzar(25 * 60);
    const despues = delCliente(w.mensaje(texto('necesito algo para mi hermana, algo sencillo')));
    expect(despues).toHaveLength(1);
    expect(JSON.stringify(despues[0]!.payload)).not.toContain('la atienda una persona');
    expect(JSON.stringify(despues[0]!.payload)).not.toContain('atienda una persona de nuestro equipo');
  });

  it('una nota de voz se mira por su transcripción', () => {
    const w = crear(comercio, { transcripcion: FRASE });
    esProtegido(w.mensaje({ type: 'audio', audio: { id: 'media-aud', mime_type: 'audio/ogg; codecs=opus', voice: true } }), true);
    expect(w.pedidos).toHaveLength(0);
  });

  it.each(['principal', 'todo'] as const)('si el envío falla (%s), el servidor se entera en la misma vuelta y la marca queda', (envio) => {
    const w = crear(comercio, { envio });
    const t = w.mensaje(texto(INDIRECTA), { toleraFallo: true });
    expect(salientes(t)).toHaveLength(1);
    if (envio === 'principal') expect(salientes(t)[0]).toMatchObject({ evento: 'no_contactar', riesgo: true, pase: { motivo: 'atencion_personal' } });
    else expect(salientes(t)[0]).toEqual({ telefono: CLIENTE, direccion: 'saliente', evento: 'transferido', motivo: 'atencion_personal', riesgo: true });
    const s = w.mensaje(texto('hola'), { toleraFallo: true });
    expect(delCliente(s).every((x) => !/Con gusto/.test(x.cuerpo))).toBe(true);
    expect(w.pedidos).toHaveLength(1);
  });

  it('si el aviso no sale, el mensaje no dice que se avisó y el turno siguiente lo reintenta', () => {
    const w = crear(comercio, { aviso: 'error' });
    const t = w.mensaje(texto(INDIRECTA));
    esProtegido(t, false);
    expect(w.mensaje(texto('hola')).avisos).toHaveLength(1);
  });

  it('una persona que tomó la conversación manda: el asistente no escribe nada', () => {
    const w = crear(comercio);
    w.mensaje(texto(INDIRECTA));
    w.m.dobles['Reportar mensaje (entrante)'] = () => ({ atencion: { estado: 'bloqueado', avisarRecepcion: '' } });
    const t = w.mensaje(texto(FRASE));
    expect(t.mensajes).toHaveLength(0);
    expect(t.avisos).toHaveLength(0);
  });

  it('una marca del modelo que no es el valor exacto no cuenta', () => {
    for (const v of [false, 'nada', 'familia', 'PELIGRO', 'peligro?', 'true', 1, null, {}]) {
      const t = crear(comercio, { marca: () => v }).mensaje(texto(INDIRECTA));
      expect(JSON.stringify(salientes(t)), String(v)).not.toContain('atencion_personal');
    }
  });
});

it('los textos: el dato `textoProtegido` elige la propuesta; todos dicen que es un asistente virtual y ninguno promete ni aconseja', () => {
  expect(PIEZA.tprTexto({ textoProtegido: 'b' }, true, false)).toBe(PIEZA.TPR_TEXTOS['b']!['usted']);
  expect(PIEZA.tprTexto({ textoProtegido: 'otro' }, false, true)).toBe(`${PIEZA.TPR_TEXTOS['a']!['tu']} Ya avisé a nuestro equipo.`);
  for (const p of Object.values(PIEZA.TPR_TEXTOS)) for (const x of Object.values(p)) {
    expect(x).toMatch(/asistente virtual con IA/);
    expect(x).not.toMatch(/minutos|pronto|enseguida|en breve|te llam|le llam|le escribir[áa]n|te escribir[áa]n|deber[ií]a|\bno\b/i);
  }
});
it('NIEGA: un cuerpo sin esquema vuelve igual', () => {
  for (const c of [null, undefined, {}, { systemInstruction: { parts: [] }, generationConfig: { responseSchema: { properties: {} } } }]) expect(PIEZA.tprCuerpo(c)).toBe(c);
});
