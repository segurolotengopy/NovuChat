/** «PASAR SOLO SI ACEPTA» en el flujo versionado de punta a punta (botón de Andres, 28/12/2026). El código recuerda el ofrecimiento en la ficha; el modelo no decide. Modelo simulado y datos ficticios. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AHORA, ANA, BILLETERA, CARPETA, CELULAR_BO, crear, hablar, modelo, mTexto, mToque, REC, textos } from './mundo';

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
    expect(b!.crudo).toMatch(/Aceptó este ofrecimiento: Si buscas por mayor/);
    expect(b!.crudo).not.toMatch(/Mensaje del cliente:[^"]*Si buscas por mayor/);   // lo ofrecido no parece escrito por el cliente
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

const uso = (input: J): J => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input }] });
/** Un turno con el ofrecimiento y otro con lo que contesta el cliente. `antes`: lo que ya pasó en la conversación; `marca`: el modelo pone `quiereHablar`. */
function dosTurnos(contesta: string, o: { antes?: 'carrito' | 'listo'; oferta?: string; pregunta?: string; marca?: boolean; minutos?: number; entremedio?: (ficha: J) => void } = {}) {
  let dice: J = modelo(OTRA, o.antes ? { lineas: BILLETERA } : {});
  const m = crear({ base: { textoLibreParaTodos: 'true', ofrecimientoSinPase: 'true' }, dobles: { 'Conversar con el modelo (Anthropic)': (ll: unknown) => uso({ ...dice, ...(o.antes && /Ana P/.test(JSON.stringify(ll)) ? { entrega: { nombre: 'Ana Pérez' } } : {}) }), 'Revisar respuesta (Anthropic)': () => VALE, 'Conversar con el modelo': undefined } as never });
  hablar(m, REC, mTexto('hola'));
  if (o.antes) hablar(m, ANA, mTexto('quiero una billetera'));
  if (o.antes === 'listo') { hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda')); hablar(m, ANA, mTexto('Ana Pérez 4412345 ' + CELULAR_BO)); }
  dice = modelo(o.oferta ?? OFERTA, { quiereHablar: o.marca === true });
  const hora = (min: number): string => String((AHORA - 3_600_000) / 1000 + min * 60);
  const a = hablar(m, ANA, { ...mTexto(o.pregunta ?? '¿los precios son por unidad?'), timestamp: hora(0) });
  const ficha = (m.sd['casabermejo'] as Record<string, J>)[ANA]!, guardado = ficha['ofrecePase'] !== undefined;
  o.entremedio?.(ficha);
  dice = modelo(OTRA);
  const b = hablar(m, ANA, { ...mTexto(contesta), timestamp: hora(o.minutos ?? 0) });
  return { guardado, a: a.avisos.length, b: b.avisos.length, ta: textos(a).join('\n'), tb: textos(b).join('\n') };
}
describe('lista cerrada: solo un ofrecimiento de venta a quien consulta una compra se queda sin pasar', () => {
  it.each(['Lamento lo que cuentas. Si el problema continúa, te paso con recepción para ayudarte.', OFERTA, 'Con gusto. ¿Quieres que te pase con recepción?'])('NEGADO: un daño, una urgencia o un pago avisan en el turno: %s', (oferta) => {
    for (const pregunta of ['echa humo y huele a quemado', 'mi hijo se lastimó con el soporte', 'es una emergencia', 'mi pedido no ha llegado', 'hice el pago y no me confirman']) expect(dosTurnos('gracias', { oferta, pregunta }).a, pregunta).toBe(1);
  });
  it('NEGADO: con `quiereHablar` del modelo, avisa', () => { expect([dosTurnos('gracias', { marca: true }).a, dosTurnos('gracias').a]).toEqual([1, 0]); });
  it('NEGADO: «si quieres» a secas y un «si» que no depende del cliente avisan', () => { for (const oferta of ['Con gusto. Si quieres, te paso con recepción.', 'Te confirmo con recepción si hay ese color.']) expect(dosTurnos('gracias', { oferta }).a, oferta).toBe(1); });
});
describe('el «sí» del turno siguiente', () => {
  it('vale 30 minutos', () => { expect([dosTurnos('sí', { minutos: 30 }).b, dosTurnos('sí', { minutos: 31 }).b]).toEqual([1, 0]); });
  it('NEGADO: con el pedido listo, confirma el pedido y sale el QR; no va a recepción', () => {
    for (const c of ['sí, confirmo', 'pagar']) { const r = dosTurnos(c, { antes: 'listo' }); expect([r.a, r.b], c).toEqual([0, 0]); expect(r.tb, c).toMatch(/Este es el resumen de tu pedido/); }
    for (const c of ['sí', 'ok', 'dale', 'listo', 'bueno, confirmar', 'sí, quiero el pedido']) { const r = dosTurnos(c, { antes: 'listo' }); expect(r.b, c).toBe(0); expect(r.tb, c).toMatch(/¿Quieres confirmar tu pedido\?/); }
  });
  it('NEGADO: con un pedido a medias, el «sí» sigue con el pedido; nombrar a recepción pasa', () => {
    const r = dosTurnos('sí', { antes: 'carrito' });
    expect([r.a, r.b]).toEqual([0, 0]);
    expect(r.tb).toMatch(/¿Cómo prefieres recibir/);
    expect(dosTurnos('quiero hablar con recepción', { antes: 'carrito' }).b).toBe(1);
  });
  it('NEGADO: con un pedido en curso el ofrecimiento no se guarda; y si el pedido llegó después (el carrito del sitio), tampoco se acepta', () => {
    expect([dosTurnos('sí').guardado, dosTurnos('sí', { antes: 'carrito' }).guardado, dosTurnos('sí', { antes: 'listo' }).guardado]).toEqual([true, false, false]);
    expect(dosTurnos('sí', { entremedio: (f) => { f['carrito'] = BILLETERA; } }).b).toBe(0);
  });
  it('NEGADO: lo que ya pasó con recepción no se guarda: un «sí» no avisa dos veces', () => { const r = dosTurnos('sí', { oferta: 'Con gusto. Si quieres, te paso con recepción.' }); expect([r.a, r.guardado, r.b]).toEqual([1, false, 0]);
    const q = dosTurnos('sí', { oferta: 'Con gusto. ¿Quieres que te pase con recepción?', pregunta: 'echa humo' }); expect([q.a, q.guardado, q.b]).toEqual([1, false, 0]); });
  it('NEGADO: elegir o nombrar un producto, o hablar de una compra, no acepta', () => { for (const c of ['sí, lo quiero', 'ok, quiero uno', 'ya compré', 'sí, la billetera']) expect(dosTurnos(c).b, c).toBe(0); });
});
