/** «PASAR SOLO SI ACEPTA» en el flujo versionado de punta a punta (botón de Andres, 28/12/2026). El código recuerda el ofrecimiento en la ficha; el modelo no decide. Modelo simulado y datos ficticios. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OPCIONES_DEL_CONTROL } from '../../../../Flujos/clientes/casa-bermejo/construir.mjs';
import { AHORA, ANA, BILLETERA, CARPETA, CELULAR_BO, crear, hablar, modelo, mTexto, mToque, panelConQr, REC, textos } from './mundo';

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
    expect(b!.crudo).not.toMatch(/[^.]\.\.(?!\.)/);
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
  it('si hay otra pregunta de sí o no, el «sí» no se entendería: avisa en el turno', () => { expect(charla([['¿los precios son por unidad?', OFERTA + ' ¿Te cuento de la garantía?'], ['sí', OTRA]]).map((x) => x.avisos)).toEqual([1, 0]); });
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

describe('el envío: «si me dices producto y ciudad…», «si quieres el monto exacto…» (prueba real del 29/12/2026)', () => {
  const PIDE = 'Hola cómo estás me pasas catálogo y me das info para envío a argentina', ENVIA = 'Enviamos a toda Argentina por encomienda.';
  const DATO = `${ENVIA} El costo exacto depende del tamaño del equipo y tu localidad; si me dices qué producto y a qué ciudad, lo confirmamos con recepción.`, MONTO = `${ENVIA} Si quieres el monto exacto para tu ciudad, te paso con nuestro equipo de recepción.`;
  it('no pasa en ese turno y la respuesta sale entera; con la ciudad, avisa UNA vez y lleva lo ofrecido', () => {
    for (const [t, dice] of [[DATO, 'la billetera a Salta'], [MONTO, 'a Salta'], [MONTO, 'sí'], [MONTO, '¿cuánto sale el envío?']] as const) {
      const [a, b] = charla([[PIDE, t], [dice, OTRA]]);
      expect([a!.avisos, a!.mensajes, b!.avisos, b!.mensajes, b!.llamadas], `${dice} | ${t}`).toEqual([0, 1, 1, 1, 0]);
      expect(a!.texto).toContain(t); expect(b!.crudo).toMatch(/Aceptó este ofrecimiento/);
    }
  });
  it('el tercer pase por texto de la medición: «si buscas precios mayoristas… para cotizarlos» no pasa; con «sí», sí', () => {
    const [a, b] = charla([['Hola para consultar x los precios de los productos para importar a argentina?', 'Los precios publicados en la web son por unidad (minoristas). Si buscas precios mayoristas, te paso con recepción para cotizarlos.'], ['sí', OTRA]]);
    expect([a!.avisos, b!.avisos]).toEqual([0, 1]); expect(a!.texto).toContain('para cotizarlos');
  });
  it('apagado, pasa en el turno: es lo que ocurría', () => { for (const t of [DATO, MONTO]) expect(charla([[PIDE, t]], { ofrecimientoSinPase: '' })[0]!.avisos).toBe(1); });
  it('da primero el producto y después la ciudad: el aviso sale con la ciudad', () => { expect(charla([[PIDE, DATO], ['¿qué precio tiene la billetera?', OTRA], ['a Salta', OTRA]]).map((x) => x.avisos)).toEqual([0, 0, 1]); });
  it.each(['la billetera a Rafaela', 'quiero la billetera, soy de Posadas', 'el de 12000 btu a Mar del Plata', 'dos billeteras a Ushuaia', 'para 9 de Julio', 'el precio del envio a Posadas', 'billetera para Bariloche', 'un televisor de 55 para Resistencia', 'billetera, Bariloche', 'billetera bariloche', 'la billetera, en Bariloche', 'el de 12000 btu, Posadas', 'la billetera\nPosadas', 'Producto: billetera. Ciudad: Posadas', 'la billetera, ciudad Rafaela', 'la billetera a la plata', 'la billetera a pilar', 'a pinamar', 'la billetera, y estoy en la quiaca'])('da producto y ciudad: el aviso sale en el turno: %s', (c) => { for (const t of [DATO, MONTO]) expect(charla([[PIDE, t], [c, OTRA]]).map((x) => x.avisos), t).toEqual([0, 1]); });
  it('una pregunta intermedia, también si la contesta el código, no borra el recuerdo', () => {
    expect(charla([[PIDE, DATO], ['quiero la billetera', OTRA], ['¿son nuevos?', OTRA], ['bariloche', OTRA]]).map((x) => x.avisos)).toEqual([0, 0, 0, 1]);
    for (const c of ['la billetera', 'la billetera negra', '¿qué precio tiene la billetera?']) expect(charla([[PIDE, DATO], [c, OTRA], ['Posadas', OTRA]]).map((x) => x.avisos), c).toEqual([0, 0, 1]);
    expect(charla([[PIDE, DATO], ['¿eres un robot?', OTRA], ['a Rafaela', OTRA]]).map((x) => x.avisos)).toEqual([0, 0, 1]);
  });
  it('«gracias» no avisa y no borra el recuerdo; elegir un color no avisa', () => {
    for (const t of [DATO, MONTO]) {
      expect(charla([[PIDE, t], ['gracias', OTRA], ['Rafaela', OTRA]]).map((x) => x.avisos), t).toEqual([0, 0, 1]);
      expect(charla([[PIDE, t], ['no, gracias', OTRA], ['Rafaela', OTRA]]).map((x) => x.avisos), t).toEqual([0, 0, 0]);
      for (const c of ['la billetera en negro', 'la negra']) expect(charla([[PIDE, t], [c, OTRA], ['Rafaela', OTRA]]).map((x) => x.avisos), c).toEqual([0, 0, 1]);
    }
  });
  it('nunca más avisos que sin la regla en la misma conversación', () => {
    const suma = (xs: { avisos: number }[]): number => xs.reduce((a, x) => a + x.avisos, 0);
    for (const cs of [['billetera bariloche', 'gracias'], ['¿funciona a gas?', 'a Salta', 'Rafaela'], ['la billetera', '¿es nueva?', 'Posadas'], ['no, gracias', 'Posadas'], ['gracias', 'Rafaela', 'Posadas'], ['hola', 'a pinamar', '¿y en azul?']]) for (const t of [DATO, MONTO]) {
      const turnos: [string, string][] = [[PIDE, t], ...cs.map((c): [string, string] => [c, OTRA])];
      expect(suma(charla(turnos)), cs.join(' | ')).toBeLessThanOrEqual(suma(charla(turnos, { ofrecimientoSinPase: '' })));
    }
  });
  it('NEGADO: el pedido armado en el sitio no se desvía a recepción', () => {
    const m = crear({ base: { textoLibreParaTodos: 'true', ofrecimientoSinPase: 'true' }, dobles: { 'Conversar con el modelo (Anthropic)': () => uso(modelo(DATO, { quiereHablar: false })), 'Revisar respuesta (Anthropic)': () => VALE, 'Conversar con el modelo': undefined } as never });
    hablar(m, REC, mTexto('hola')); expect(hablar(m, ANA, mTexto(PIDE)).avisos.length).toBe(0);
    expect(hablar(m, ANA, mTexto('Hola, quiero comprar estos productos:\n1 x Billetera de cuero (cód. billetera-cuero)\nTotal referencial: Bs 450')).avisos.length).toBe(0);
  });
  it('NEGADO: rechaza o cambia de tema: no pasa', () => { for (const c of ['no, gracias', '¿son nuevos?']) expect(charla([[PIDE, MONTO], [c, OTRA], ['sí', OTRA]]).map((x) => x.avisos), c).toEqual([0, 0, 0]); });
  it('cuando sí pasa y no cabe todo, la respuesta sobre el envío no se pierde', () => {
    const lista = Array.from({ length: 30 }, (_, i) => `• Modelo de muestra ${String.fromCharCode(65 + i % 26)}, con garantía de la tienda`).join('\n');
    const [a] = charla([[PIDE, `Te muestro algunos:\n\n${lista}\n\n${ENVIA}\n\nTe paso con recepción.`]]);
    expect([a!.avisos, a!.mensajes]).toEqual([1, 1]); expect(a!.texto).toContain(ENVIA); expect(a!.texto).toMatch(/Ya avisé a recepción/); expect(a!.texto).toContain('Modelo de muestra A');
  });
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
    for (const c of ['sí, confirmo', 'pagar']) { const r = dosTurnos(c, { antes: 'listo' }); expect([r.a, r.b], c).toEqual([1, 0]); expect(r.tb, c).toMatch(/Este es el resumen de tu pedido/); }
    for (const c of ['sí', 'ok', 'dale', 'listo', 'bueno, confirmar', 'sí, quiero el pedido']) { const r = dosTurnos(c, { antes: 'listo' }); expect(r.b, c).toBe(0); expect(r.tb, c).toMatch(/¿Quieres confirmar tu pedido\?/); }
  });
  it('NEGADO: con un pedido a medias, el «sí» sigue con el pedido; nombrar a recepción pasa', () => {
    const r = dosTurnos('sí', { antes: 'carrito' });
    expect([r.a, r.b]).toEqual([1, 0]);
    expect(r.tb).toMatch(/¿Cómo prefieres recibir/);
    expect(dosTurnos('quiero hablar con recepción', { antes: 'carrito', oferta: OTRA }).b).toBe(1);
  });
  it('NEGADO: con un pedido en curso el ofrecimiento no se guarda; y si el pedido llegó después (el carrito del sitio), tampoco se acepta', () => {
    expect([dosTurnos('sí').guardado, dosTurnos('sí', { antes: 'carrito' }).guardado, dosTurnos('sí', { antes: 'listo' }).guardado]).toEqual([true, false, false]);
    expect(dosTurnos('sí', { entremedio: (f) => { f['carrito'] = BILLETERA; } }).b).toBe(0);
  });
  it('NEGADO: lo que ya pasó con recepción no se guarda: un «sí» no avisa dos veces', () => { const r = dosTurnos('sí', { oferta: 'Con gusto. Si quieres, te paso con recepción.' }); expect([r.a, r.guardado, r.b]).toEqual([1, false, 0]);
    const q = dosTurnos('sí', { oferta: 'Con gusto. ¿Quieres que te pase con recepción?', pregunta: 'echa humo' }); expect([q.a, q.guardado, q.b]).toEqual([1, false, 0]); });
  it('NEGADO: elegir o nombrar un producto, o hablar de una compra, no acepta', () => { for (const c of ['sí, lo quiero', 'ok, quiero uno', 'ya compré', 'sí, la billetera']) expect(dosTurnos(c).b, c).toBe(0); });
});

/** La misma conversación con el dato encendido y apagado: por turno, los avisos y lo que lee el cliente. */
function conPedido(estado: 'carrito' | 'listo' | 'qr' | 'alias' | 'nace' | 'sin', pregunta: string, contesta: string, oferta: string, dato: string) {
  let dice: J = modelo(OTRA, { lineas: BILLETERA });
  const m = crear({ base: { textoLibreParaTodos: 'true', ofrecimientoSinPase: dato }, dobles: { 'Conversar con el modelo (Anthropic)': (ll: unknown) => uso({ ...dice, ...(/Ana P/.test(JSON.stringify(ll)) ? { entrega: { nombre: 'Ana Pérez' } } : {}) }), 'Revisar respuesta (Anthropic)': () => VALE, 'Conversar con el modelo': undefined } as never });
  hablar(m, REC, mTexto('hola'));
  if (estado === 'sin' || estado === 'alias' || estado === 'nace') hablar(m, ANA, mTexto('hola')); else hablar(m, ANA, mTexto('quiero una billetera'));
  if (estado === 'listo' || estado === 'qr') { hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda')); hablar(m, ANA, mTexto('Ana Pérez 4412345 ' + CELULAR_BO)); }
  if (estado === 'qr') hablar(m, ANA, mTexto('confirmo'));
  const ficha = (): J => (m.sd['casabermejo'] as Record<string, J>)[ANA]!;
  if (estado === 'alias') ficha()['aliasEstado'] = 'abierto';
  const abierto = { carrito: (ficha()['carrito'] ?? []).length > 0, qr: (ficha()['qrCarrito'] ?? []).length > 0, alias: ficha()['aliasEstado'] === 'abierto' };
  dice = modelo(oferta, estado === 'nace' ? { lineas: BILLETERA } : {});
  const a = hablar(m, ANA, mTexto(pregunta)), guardado = ficha()['ofrecePase'] !== undefined, carrito = (ficha()['carrito'] ?? []).length;
  dice = modelo(OTRA);
  const b = hablar(m, ANA, mTexto(contesta));
  return { abierto, guardado, carrito, ve: [a, b].map((x) => [x.avisos.length, x.mensajes.length, textos(x).join('\n')]) };
}
const DE_CIUDAD = 'Hacemos envíos. Si me dices a qué ciudad sería, te lo confirmo con recepción.';
describe('con un pedido, un QR o un alias abierto el ofrecimiento pasa y avisa igual que con el dato apagado', () => {
  it.each(['carrito', 'listo', 'qr', 'alias'] as const)('%s', (estado) => {
    let avisaron = 0;
    for (const pregunta of ['¿puedo pagar con tarjeta?', 'ya está el pago', '¿los precios son por unidad?']) for (const [oferta, contesta] of [[OFERTA, 'sí, por favor'], [OFERTA, 'son 20 unidades'], [DE_CIUDAD, 'sí, por favor'], [DE_CIUDAD, 'a Rafaela']] as const) {
      const con = conPedido(estado, pregunta, contesta, oferta, 'true'), sin = conPedido(estado, pregunta, contesta, oferta, '');
      expect(con.ve, `${pregunta} / ${contesta}`).toEqual(sin.ve);
      expect(con.guardado, pregunta).toBe(false);
      expect(con.abierto).toMatchObject(estado === 'alias' ? { alias: true } : estado === 'qr' ? { qr: true } : { carrito: true });
      avisaron += Number(con.ve[0]![0]) > 0 || Number(con.ve[1]![0]) > 0 ? 1 : 0;
    }
    expect(avisaron).toBeGreaterThanOrEqual(4);   // la igualdad no es entre dos silencios
  });
  it('también con un QR abierto que solo conoce el servidor (la ficha está vacía), y su «sí» no se toma por el del ofrecimiento', () => {
    const ve = (dato: string, abreEn: number) => {
      let dice = OFERTA;
      const m = crear({ base: { textoLibreParaTodos: 'true', ofrecimientoSinPase: dato }, ...(abreEn === 0 ? { panel: panelConQr(100) } : {}), dobles: { 'Conversar con el modelo (Anthropic)': () => uso(modelo(dice)), 'Revisar respuesta (Anthropic)': () => VALE, 'Conversar con el modelo': undefined } as never });
      hablar(m, REC, mTexto('hola'));
      const a = hablar(m, ANA, mTexto('¿los precios son por unidad?')).avisos.length;
      dice = OTRA;
      if (abreEn === 1) m.dobles['Traer configuración'] = () => panelConQr(100) as never;
      return [a, hablar(m, ANA, mTexto('sí, por favor')).avisos.length];
    };
    expect(ve('true', 0)).toEqual(ve('', 0));
    expect(ve('true', 0)[0]).toBe(1);
    expect(ve('true', 1)).toEqual([0, 0]);
  });
  it('también cuando el pedido nace en el mismo turno del ofrecimiento', () => {
    for (const contesta of ['sí, por favor', 'son 20 unidades']) {
      const con = conPedido('nace', 'quiero comprar una billetera', contesta, OFERTA, 'true'), sin = conPedido('nace', 'quiero comprar una billetera', contesta, OFERTA, '');
      expect(con.ve, contesta).toEqual(sin.ve);
      expect(con.guardado).toBe(false);
    }
  });
  it('CONTROL: sin nada abierto, con el dato encendido el ofrecimiento se retiene y se guarda', () => { const r = conPedido('sin', '¿los precios son por unidad?', 'sí, por favor', OFERTA, 'true'); expect([r.ve[0]![0], r.guardado, r.ve[1]![0]]).toEqual([0, true, 1]); });
});
describe('un pago confirmado por el comercio no se afirma', () => {
  it.each(['Ya confirmaron tu pago.', 'En recepción verificaron tu transferencia.', 'Recibieron tu pago.', 'Si buscas por mayor, te paso con recepción porque ya confirmaron tu pago.'])('NEGADO: %s', (t) => { expect(charla([['¿son nuevos?', t]])[0]!.texto).not.toMatch(/confirmaron|verificaron|Recibieron/); });
  it('AFIRMA: hablar de cómo se confirma un pago sigue saliendo', () => { for (const t of ['El pago es por QR.', 'Recepción confirma el pago antes del despacho.']) expect(charla([['¿cómo es el pago?', t]])[0]!.avisos, t).toBe(charla([['¿cómo es el pago?', t]], { ofrecimientoSinPase: '' })[0]!.avisos); });
});

/** EL PASE PEGADO (29/12/2026): tras un pase, 13 de 23 mensajes siguientes volvían a pasar. El modelo de mentira hace lo que hacía el real: si en su historial ve el pase o el pedido de una persona, lo repite. */
describe('un pase no provoca el siguiente', () => {
  const FRASE = 'esto lo ve directamente una persona';
  function trasPase(dichos: string[], previos = ['quiero hablar con una persona'], extra: J = {}) {
    const vio: string[] = []; let imita = false;
    const m = crear({ base: { textoLibreParaTodos: 'true', ofrecimientoSinPase: 'true' }, dobles: { 'Conversar con el modelo (Anthropic)': (ll: unknown) => {
      const ms = ((ll as J)['cuerpo'].messages as J[]), antes = JSON.stringify(ms.slice(0, -1)); vio.push(JSON.stringify(ms));
      imita = antes.includes(FRASE) || /hablar con una persona/.test(antes);
      return uso(modelo(imita ? 'Con gusto, te paso con recepción.' : 'Tenemos billeteras y más en el catálogo.', { quiereHablar: imita, ...extra }));
    }, 'Revisar respuesta (Anthropic)': () => VALE, 'Conversar con el modelo': undefined } as never });
    hablar(m, REC, mTexto('hola'));
    for (const x of previos) expect(hablar(m, ANA, mTexto(x)).avisos.length, x).toBeLessThanOrEqual(1);
    const r = dichos.map((x) => { const y = hablar(m, ANA, mTexto(x)); return { avisos: y.avisos.length, mensajes: y.mensajes.length, texto: textos(y).join('\n') }; });
    return { r, vio };
  }
  it.each(['Hola', 'BUENOS días', 'Tienen scooters', '¿qué precio tiene la billetera?', 'Hola cómo estás me pasas catálogo y me das info para envío a argentina'])('AFIRMA: se responde: %s', (x) => {
    const { r } = trasPase([x]); expect([r[0]!.avisos, r[0]!.mensajes]).toEqual([0, 1]); expect(r[0]!.texto).not.toContain(FRASE);
  });
  it('AFIRMA: también tras dos pases seguidos y si el modelo marca `quiereHablar` por su cuenta', () => {
    expect(trasPase(['Hola', 'Tienen scooters'], ['quiero hablar con una persona', 'necesito hablar con alguien']).r.map((x) => x.avisos)).toEqual([0, 0]);
    expect(trasPase(['¿qué precio tiene la billetera?'], undefined, { quiereHablar: true, texto: 'La billetera está en el catálogo.' }).r[0]!.avisos).toBe(0);
  });
  it('NEGADO: vuelve a pedir una persona, pregunta si ya lo atienden, reclama o habla de un pago: pasa', () => {
    for (const x of ['quiero hablar con alguien', '¿ya me van a atender?', 'nadie me responde', 'sigo esperando', 'pásame con recepción']) expect(trasPase([x]).r[0]!.texto, x).toMatch(/recepción/i);
    for (const x of ['quiero hablar con alguien', '¿ya me van a atender?', 'nadie me responde', 'sigo esperando']) expect(trasPase([x]).r[0]!.texto, x).toContain(FRASE);
  });
  it('NEGADO: contar que ya lo atendieron no es pedir una persona', () => { for (const x of ['ya me atendieron', 'ya me llamaron', 'alguien me escribió ya']) expect(trasPase([x]).r[0]!.avisos + (trasPase([x]).r[0]!.texto.includes(FRASE) ? 1 : 0), x).toBe(0); });
  it('el reclamo que venía con el pedido de una persona sigue en el historial del modelo', () => {
    const v = trasPase(['Hola'], ['quiero hablar con una persona, mi heladera llegó rota y no enciende']).vio.at(-1)!;
    expect(v).toContain('heladera llegó rota'); expect(v).not.toContain(FRASE);
  });
  it('NEGADO: con un pedido abierto, un «sí» marcado por el modelo pasa como siempre', () => {
    let marca = false; const m = crear({ base: { textoLibreParaTodos: 'true', ofrecimientoSinPase: 'true' }, dobles: { 'Conversar con el modelo (Anthropic)': () => uso(modelo(OTRA, { lineas: BILLETERA, quiereHablar: marca })), 'Revisar respuesta (Anthropic)': () => VALE, 'Conversar con el modelo': undefined } as never });
    hablar(m, REC, mTexto('hola')); hablar(m, ANA, mTexto('quiero hablar con una persona')); hablar(m, ANA, mTexto('quiero una billetera')); marca = true;
    for (const x of ['sí por favor', 'dale']) expect(textos(hablar(m, ANA, mTexto(x))).join('\n'), x).toContain(FRASE);
  });
  it('el modelo ve lo que el cliente preguntó, no el pase; y se le dice que ya se pasó, solo si hubo pase', () => {
    const con = trasPase(['Tienen scooters']).vio.at(-1)!, sin = trasPase(['Tienen scooters'], ['hola']).vio.at(-1)!;
    expect(con).toContain('PASE ANTERIOR'); expect(con).not.toContain(FRASE); expect(sin).not.toContain('PASE ANTERIOR');
  });
  // Revisión de seguridad del PR #1508: solo se sabe que se avisó, y la nota no es un dato con el que respaldar una respuesta.
  const NOTA = JSON.parse(readFileSync(join(CARPETA, '../../../admin/scripts/datos/casa-bermejo/config-base.json'), 'utf8')).frases['b.promptPaseAtendido'] as string, CAE = 'necesito algo resistente para un regalo';
  function loMio(previo: string, falla: '' | 'aviso' | 'modelo' | 'catalogo' = '') {
    const vio: string[] = [], reviso: string[] = []; let caido = false;
    const o: J = { ...(falla === 'aviso' ? { aviso: 'error' } : {}), base: { textoLibreParaTodos: 'true', ofrecimientoSinPase: 'true' }, dobles: {
      'Conversar con el modelo (Anthropic)': (ll: unknown) => { if (caido) return { error: { message: 'servicio no disponible', code: 503 } }; vio.push(JSON.stringify((ll as J)['cuerpo'])); return uso(modelo('Claro, cuéntame qué producto te interesa.', { quiereHablar: false })); },
      'Revisar respuesta (Anthropic)': (ll: unknown) => { reviso.push(JSON.stringify((ll as J)['cuerpo'])); return VALE; }, 'Conversar con el modelo': undefined } }, m = crear(o as never);
    hablar(m, REC, mTexto('hola')); caido = falla === 'modelo'; if (falla === 'catalogo') o['catalogo'] = 'cae'; const a = hablar(m, ANA, mTexto(previo)); caido = false; delete o['catalogo']; vio.length = 0; reviso.length = 0;
    hablar(m, ANA, mTexto('¿qué pasó con lo mío?')); return { antes: textos(a).join('\n'), vio: vio.join(''), reviso: reviso.join('') };
  }
  it('la nota del pase llega al modelo y NO a la revisión; ninguno recibe que esté atendido', () => {
    const { vio, reviso } = loMio('quiero hablar con una persona, mi billetera llegó rota');
    expect(vio).toContain('PASE ANTERIOR'); expect(reviso).toContain('lo mío'); expect(reviso).not.toContain('PASE ANTERIOR');
    for (const x of [vio, reviso]) expect(x).not.toMatch(/ya (?:est[áa]|fue|qued[óo]) (?:atendid|resuelt)|YA ATENDIDO|y está atendido/i);
  });
  it('NEGADO: si el aviso no salió, no se dice que se pasó', () => {
    const { antes, vio } = loMio('quiero hablar con una persona', 'aviso');
    expect(antes).toContain('No pude avisar a recepción'); expect(vio).not.toContain('PASE ANTERIOR');
  });
  it.each([['modelo', 'Tuve un inconveniente'], ['catalogo', 'no puedo consultar el catálogo']] as const)('NEGADO: tras una falla (%s), la pregunta sin responder no se da por pasada y sigue en el historial', (falla, dijo) => {
    const { antes, vio } = loMio(CAE, falla);
    expect(antes).toContain(dijo); expect(vio).not.toContain('PASE ANTERIOR'); expect(vio).toContain(CAE);
  });
  it('la revisión no recibe la nota: el comienzo reservado es el de la frase del comercio', () => {
    expect(OPCIONES_DEL_CONTROL.reservados.some((r: string) => NOTA.startsWith(r))).toBe(true);
  });
});
