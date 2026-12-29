/** «PASAR SOLO SI ACEPTA» en el flujo versionado de punta a punta (botón de Andres, 28/12/2026). El código recuerda el ofrecimiento en la ficha; el modelo no decide. Modelo simulado y datos ficticios. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ANA, CARPETA, crear, hablar, modelo, mTexto, REC, textos } from './mundo';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = Record<string, any>;
const VALE = { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input: { fragmento: 'ninguno', veredicto: 'respaldada' } }] };
const OFERTA = 'Los precios publicados son por unidad. Si buscas por mayor, te paso con recepción para cotizarte.';
/** Conversación: cada par es [lo que dice el cliente, lo que redacta el modelo]. */
function charla(turnos: [string, string][], base: J = {}) {
  let dice = '', llamadas = 0;
  const m = crear({ base: { textoLibreParaTodos: 'true', ofrecimientoSinPase: 'true', ...base }, dobles: {
    'Conversar con el modelo (Anthropic)': () => { llamadas++; return { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input: modelo(dice) }] }; },
    'Revisar respuesta (Anthropic)': () => VALE, 'Conversar con el modelo': undefined } as never });
  hablar(m, REC, mTexto('hola'));   // recepción le escribió al número: el aviso va en texto libre, con lo que dijo el cliente
  return turnos.map(([cliente, texto]) => { dice = texto; llamadas = 0; const r = hablar(m, ANA, mTexto(cliente)); return { avisos: r.avisos.length, mensajes: r.mensajes.length, texto: textos(r).join('\n'), llamadas, crudo: JSON.stringify(r.avisos) }; });
}
const OTRA = 'Con gusto, los equipos son nuevos.';

describe('ofrecer no pasa; aceptar, sí', () => {
  it('el dato está encendido en este comercio, y en ningún otro', () => {
    expect((JSON.parse(readFileSync(join(CARPETA, '../../../admin/scripts/datos/casa-bermejo/casa-bermejo.json'), 'utf8')) as J)['configBase'].ofrecimientoSinPase).toBe('true');
    expect(readFileSync(join(CARPETA, '../walisuma/walisuma.json'), 'utf8')).not.toMatch(/ofrecimientoSinPase|opAcepta/);
  });
  it('ofrece: sale completo, sin aviso; «sí» pasa con UN aviso, UN mensaje y sin llamar al modelo', () => {
    const [a, b] = charla([['¿los precios son por unidad?', OFERTA], ['sí', OTRA]]);
    expect(a!.texto).toContain('Si buscas por mayor, te paso con recepción para cotizarte.');
    expect([a!.avisos, a!.mensajes]).toEqual([0, 1]);
    expect([b!.avisos, b!.mensajes, b!.llamadas]).toEqual([1, 1, 0]);
    expect(b!.texto).toMatch(/Ya avisé a recepción/);
    expect(b!.crudo).toContain('acepta: Si buscas por mayor');
  });
  it('cumple la condición: «sí, son 20 unidades» pasa', () => { expect(charla([['¿los precios son por unidad?', OFERTA], ['sí, son 20 unidades', OTRA]])[1]!.avisos).toBe(1); });
  it('NEGADO: sigue preguntando, rechaza o pide otra cosa: no pasa, contesta el modelo y el ofrecimiento se olvida', () => {
    for (const c of ['¿son nuevos?', 'no, gracias', 'cuéntame de la tienda']) {
      const [, b, d] = charla([['¿los precios son por unidad?', OFERTA], [c, OTRA], ['sí', OTRA]]);
      expect([b!.avisos, d!.avisos], c).toEqual([0, 0]);
      expect(b!.llamadas, c).toBe(1);
    }
  });
  it('NEGADO: el «sí» a otra pregunta no pasa', () => { expect(charla([['¿los precios son por unidad?', OFERTA + ' ¿Te cuento de la garantía?'], ['sí', OTRA]])[1]!.avisos).toBe(0); });
  it('pedir recepción pasa siempre; una promesa sin condición, también con un ofrecimiento al lado, se cumple en el turno', () => {
    expect(charla([['quiero hablar con recepción', OTRA]])[0]!.avisos).toBe(1);
    expect(charla([['¿son nuevos?', 'Te paso con recepción.']])[0]!.avisos).toBe(1);
    expect(charla([['¿son nuevos?', OFERTA + ' Lo consulto con el equipo y te aviso.']])[0]!.avisos).toBe(1);
  });
  it('una queja y un dato que no tiene pasan aunque el modelo solo ofrezca', () => {
    expect(charla([['tengo una queja', 'Lamento lo ocurrido. Si quieres, te paso con recepción.']])[0]!.avisos).toBe(1);
    expect(charla([['¿son nuevos?', 'No tengo ese dato confirmado. Si quieres, te paso con recepción.']])[0]!.avisos).toBe(1);
  });
  it('apagado o ausente: todo como antes (el ofrecimiento pasa en el turno)', () => { for (const v of ['false', '']) expect(charla([['¿los precios son por unidad?', OFERTA]], { ofrecimientoSinPase: v })[0]!.avisos).toBe(1); });
});
