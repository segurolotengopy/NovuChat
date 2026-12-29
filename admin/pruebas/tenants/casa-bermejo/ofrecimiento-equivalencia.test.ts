/**
 * «PASAR SOLO SI ACEPTA» contra el comportamiento de siempre (el mismo flujo con el dato apagado), de punta a punta: ofrecimientos × mensajes del cliente. Los únicos casos en que apagado avisa y encendido no son los de `RETENIDOS` × `CONSULTAS`, y ahí solo hay consultas de compra.
 * Agregar un mensaje a `CONSULTAS` es decidir que ese cliente no llega a recepción en ese turno. Modelo simulado y datos ficticios.
 */
import { describe, expect, it } from 'vitest';
import { ANA, crear, hablar, modelo, mTexto, REC, textos } from './mundo';

const uso = (input: Record<string, unknown>) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input }] });
function turno(texto: string, cliente: string, dato: string, marca = false) {
  const m = crear({ base: { textoLibreParaTodos: 'true', ofrecimientoSinPase: dato }, dobles: { 'Conversar con el modelo (Anthropic)': () => uso({ ...modelo(texto), quiereHablar: marca }), 'Revisar respuesta (Anthropic)': () => uso({ fragmento: 'ninguno', veredicto: 'respaldada' }), 'Conversar con el modelo': undefined } as never });
  hablar(m, REC, mTexto('hola'));
  const r = hablar(m, ANA, mTexto(cliente));
  return { avisos: r.avisos.length, mensajes: r.mensajes.length, texto: textos(r).join('\n') };
}
const RETENIDOS = [
  'Con gusto. Si buscas por mayor, te paso con recepción para cotizarte precios mayoristas. ¿Qué equipo te interesa?',
  'Con gusto. Si me dices a qué ciudad sería, te lo confirmo con recepción.',
  'Con gusto. Si tu espacio es muy grande, te paso con recepción para asesorarte mejor.',
];
const PASAN = [
  // Una promesa o un hecho antes del ofrecimiento, en la misma oración o en otra.
  'Ya avisé a recepción, y si buscas por mayor, te paso con recepción.',
  'Ellos te avisan mañana, y si buscas por mayor, te paso con recepción.',
  'Mañana te contactan, y si buscas por mayor, te paso con recepción.',
  'Te atienden hoy mismo, y si buscas por mayor, te paso con recepción.',
  'Ya reservamos tu equipo, y si buscas por mayor, te paso con recepción.',
  'Ya apartamos tu equipo. Si buscas por mayor, te paso con recepción.',
  'Ya despachamos tu equipo. Si buscas por mayor, te paso con recepción.',
  'El costo se confirma antes de pagar; si me dices a qué ciudad sería, te paso con recepción para confirmarte el monto exacto.',
  ...['para cotizarte y ellos te escriben', 'y te damos 20 % de descuento', 'porque ya confirmaron tu pago', 'que ya reservó tu equipo', 'así te contactan hoy', 'y ellos te confirman', '(te llaman hoy)', 'que te escribirá'].map((x) => `Con gusto. Si buscas por mayor, te paso con recepción ${x}.`),
  'Con gusto. Si buscas por mayor, te paso con recepción. ¿Te interesa alguno?', 'Con gusto. Si quieres, te paso con recepción.', 'Con gusto. Si quieres pagar con tarjeta, te paso con recepción.', 'Con gusto. Si quieres comparar modelos, te paso con recepción.',
  'Con gusto. Te confirmo con recepción si hay ese color.', 'La ficha no lo indica. Si buscas por mayor, te paso con recepción.', 'Lamento lo que cuentas. Si buscas por mayor, te paso con recepción.', 'Con gusto. Te paso con recepción.', 'Con gusto. ¿Quieres que te pase con recepción?',
];
const CONSULTAS = ['¿los precios son por unidad?', '¿Hay un mínimo de unidades para comprar?', '36.000 btu necesito', '¿Qué aire acondicionado me recomiendan para un ambiente de 30 m²?', 'me pasas catálogo y me das info para envío a argentina', '¿tienen parlantes?', '¿qué precio tiene?'];
const CLIENTE_PASA = [
  'echa humo y huele a quemado', 'necesito ayuda', 'mi pedido no ha llegado', 'hice el pago y no me confirman', 'la heladera pierde agua', '¿me pasas con la tienda?', '¿me pasas con el equipo?', 'quisiera ver esto con la tienda', 'ya está el pago', 'ya está el pago por QR', 'gracias, ya está el pago', 'el envio ya esta pago', '¿el pago está?', '¿qué pasa con el pago?',
  'ya tienen el pago', 'ya pago', 'y el envío ya son 5 días', 'quiero la garantía', 'necesito la garantía del aire', 'quiero saber del envío de la heladera', 'quiero la garantía, ya es otro equipo', 'es otro producto', 'es otro modelo', 'este es otro equipo', 'es otro precio', '¿puedo pagar con tarjeta?', 'gracias', 'no, gracias', '¿dónde está mi envío?', '¿tienen parlantes? el mío se quemó',
];
describe('encendido contra apagado', () => {
  it('apagado avisa y encendido no: SOLO los ofrecimientos de venta a una consulta de compra; en todo lo demás, igual o un aviso de más, y nunca más mensajes', () => {
    const callados: string[] = [], esperados = RETENIDOS.flatMap((t) => CONSULTAS.map((c) => `${t} | ${c}`));
    for (const t of [...RETENIDOS, ...PASAN]) for (const c of RETENIDOS.includes(t) ? [...CONSULTAS, ...CLIENTE_PASA] : [...CONSULTAS.slice(0, 3), ...CLIENTE_PASA.slice(0, 5)]) {
      const sin = turno(t, c, ''), con = turno(t, c, 'true'), caso = `${t} | ${c}`;
      expect(con.mensajes, caso).toBe(sin.mensajes);
      if (con.avisos < sin.avisos) callados.push(caso); else if (con.avisos === sin.avisos) expect(con.texto, caso).toBe(sin.texto);
    }
    expect(callados.sort()).toEqual(esperados.sort());
  }, 300_000);
  it('con la marca `quiereHablar` del modelo, ninguno queda callado', () => { for (const t of RETENIDOS) for (const c of CONSULTAS) expect(turno(t, c, 'true', true).avisos, `${t} | ${c}`).toBeGreaterThanOrEqual(turno(t, c, '', true).avisos); }, 120_000);
});
