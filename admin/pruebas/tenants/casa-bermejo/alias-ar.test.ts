/**
 * ARGENTINA: EL COBRO POR ALIAS EN EL FLUJO DE CASA BERMEJO (B9). Contratos: `pedirAliasArs` y `cotejarAliasArs` (módulo Cobros). Se prueba NEGANDO, con el n8n de mentira:
 * el servidor es un doble; el código de los nodos es el real.
 * Orden de Andres del 23/12/2026: Casa Bermejo apagó el alias (`cobroPorAliasAr: false`, ver `argentina-pago-con-recepcion-23-12.test.ts`). Estas pruebas siguen probando la pieza común con el dato ENCENDIDO.
 *   - El alias llega en el TURNO SIGUIENTE al pedido (el cliente escribe «pagar»): 0 mensajes agregados; la llamada es del nodo «Avisar al servidor» y el cotejo, del nodo «Cotejar en el servidor».
 *   - `telefono` sale de messages[0].from, jamás del texto ni del modelo; las frases son fijas; NUNCA «pago acreditado/verificado/recibimos tu pago».
 *   - Alias apagado (409 `cerrado`): vuelve el comportamiento de antes, sin prometer nada.
 *   - Vencido, en revisión, un 409 distinto o una caída: aviso + botón.
 */
import { describe, expect, it } from 'vitest';
import vm from 'node:vm';
import { join } from 'node:path';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';
import { RUTAS_COMUNES_E3 } from './librerias-comunes-e3';
import type { LlamadaDoble } from '../../lib/n8n-de-mentira';
import { ANA, CATALOGO, COMPROBANTE, ENTREGA, PRODUCCION, completarEnvio, PRUEBA, catalogoOk, crear, hablar, mImagen, mTexto, mToque, modelo, panelOk, textoAlModelo, textos, type Opciones } from './mundo';

const BIL = 'billetera-cuero';
const ARG = ['54', '9', '11', '5550', '0001'].join('');
const OTRO = ['54', '9', '11', '5559', '9999'].join('');
const ALIAS = 'casa.bermejo.pagos';
const PROHIBIDO = /pago acreditado|pago verificado|recib[ií]mos? tu pago|acreditad[oa]|verificad[oa]|pagad[oa]|simulad[oa]|ya pagaste/i;
const PROMESA = /te avisamos|te avisar[eé]|te llamamos|te escribir[aá]n|lo consulto/i;
type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const fichas = (m: ReturnType<typeof crear>): Record<string, any> => (m.sd['casabermejo'] ?? {}) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const itemAr = { ...CATALOGO[1], moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
const catAr = () => catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [itemAr]);
const todo = (t: ReturnType<typeof hablar>): string[] => [...textos(t), ...t.mensajes.map((x) => JSON.stringify(x.payload)), ...t.avisos.map((x) => x.cuerpo)];
const conBoton = (t: ReturnType<typeof hablar>) => t.mensajes.some((x) => JSON.stringify(x.payload).includes('cta_url'));

/** Un mundo de Argentina con el pedido ya anotado (turno 0) y un doble del servidor de alias. */
/** El modelo sano de Argentina: agrega la billetera y devuelve el nombre en el paso del nombre y el DNI (nunca el modo: lo fija el botón «Envío»; el DNI y el destino los lee el código). */
const modeloAr = (texto = 'Con gusto, lo anoto.', extra: Record<string, unknown> = {}): ((ll: LlamadaDoble) => Record<string, unknown>) => (ll) => modelo(texto, { lineas: [{ id: BIL, cantidad: 1 }], ...extra, entrega: textoAlModelo(ll) === 'Ana Pérez 30123456' ? { nombre: 'Ana Pérez' } : {} });
function conPedido(o: Opciones = {}) {
  const m = crear({ catalogo: catAr(), modeloDice: modeloAr(), medio: { clasificacion: { ...COMPROBANTE, monto: '450.000,00', cuentaDestino: '', alias: ALIAS, operacion: 'OP123456' } }, ...o, base: { cobroPorAliasAr: true, ...(o.base ?? {}) } });
  // La entrega se captura de verdad (botón «Envío» y un mensaje de datos validado por el código); el resumen sale con «Confirmar pedido» y «Corregir datos», y recién el «pagar» escrito (con el pedido ya completo) lo cierra.
  hablar(m, ARG, mTexto('una billetera'));
  hablar(m, ARG, mToque('entrega:envio', 'Envío'));
  completarEnvio(m, ARG, 'AR');   // región, provincia (listas), ciudad y aclaración, nombre y DNI: cuatro pasos
  const t0 = hablar(m, ARG, mTexto('quiero pagar'));
  return { m, t0 };
}
const llamadas: { url: string; cuerpo: unknown }[] = [];
const servidor = (m: ReturnType<typeof crear>, respuesta: (ll: LlamadaDoble) => unknown) => {
  llamadas.length = 0;
  m.dobles['Avisar al servidor'] = (ll) => { llamadas.push({ url: ll.url, cuerpo: ll.cuerpo }); return respuesta(ll) as never; };
  m.dobles['Cotejar en el servidor'] = (ll) => { llamadas.push({ url: ll.url, cuerpo: ll.cuerpo }); return respuesta(ll) as never; };
};
const abierto = (m: ReturnType<typeof crear>, extra: Rep = {}) => ({ statusCode: 200, body: { estado: 'abierto', alias: ALIAS, montoCentavos: 45000000, moneda: 'ARS', venceEn: new Date(m.ahora() + 30 * 60_000).toISOString(), reutilizado: false, ...extra } });
const codigo = (c: string, extra: Rep = {}) => ({ statusCode: 200, body: { codigo: c, intentosRestantes: 2, reintento: false, ...extra } });

describe('el pedido anotado (turno 0): cero mensajes agregados', () => {
  it('sigue siendo 1 mensaje y 1 aviso; ofrece «Pagar» con un BOTÓN (nunca pide escribirlo) y guarda el pedido en la ficha, sin decir el alias ni prometer', () => {
    const { m, t0 } = conPedido();
    expect(t0.mensajes).toHaveLength(1);
    expect(t0.avisos).toHaveLength(1);
    const botones = ((t0.mensajes[0]?.payload['interactive'] as Rep)?.['action'] as Rep)?.['buttons'] as Rep[];
    expect(botones?.map((x) => x['reply'])).toEqual([{ id: 'pedido:alias', title: 'Pagar' }]);
    expect(textos(t0).join(' ')).toMatch(/toca el botón «Pagar»/);
    expect(textos(t0).join(' ')).not.toMatch(/escr[ií]b\w*[^.]{0,30}«?pagar/i);
    expect(textos(t0).join(' ')).not.toMatch(new RegExp(ALIAS));
    for (const x of todo(t0)) { expect(x).not.toMatch(PROHIBIDO); expect(x).not.toMatch(PROMESA); }
    const ev = t0.llamadas.ingesta.find((x) => x['evento'] === 'pedido_sin_cobro') as Rep;
    expect(fichas(m)[ARG]).toMatchObject({ aliasEstado: 'pedido', aliasPedidoId: 'wa_' + ev['referencia'] });
  });
  it('NEGADO: con el botón «Pagar» como ÚNICO botón, el texto no promete un botón de recepción; el respaldo en texto sí lleva el enlace a recepción', () => {
    const { t0 } = conPedido();
    const msg = t0.mensajes[0] as Rep;
    expect(msg['cuerpo']).not.toMatch(/escr[ií]b\w*[^.]{0,40}(con el )?bot[oó]n/i);
    expect(msg['cuerpo']).toMatch(/Ya avis[eé] a recepci[oó]n/);
    // Si Meta rechaza el interactivo, sale el respaldo en texto: debe llevar el enlace a recepción (no puede quedar sin camino).
    const r = conPedido({ envio: { 'Enviar a WhatsApp': 'error' } }).t0;
    expect(JSON.stringify([textos(r), r.mensajes.map((x) => x.payload)])).toMatch(/wa\.me/);
  });
  it('NEGADO: si el aviso a recepción no salió, NO se ofrece «pagar» (cae al texto de siempre: escríbele directo)', () => {
    const { t0 } = conPedido({ aviso: 'error' });
    expect(textos(t0).join(' ')).not.toMatch(/«pagar»/);
    expect(textos(t0).join(' ')).toMatch(/no pude avisar a recepción/i);
  });
});

const mToque = (id: string, title: string) => ({ type: 'interactive', interactive: { type: 'button_reply', button_reply: { id, title } } });
describe('el botón «Pagar» (id exacto `pedido:alias`) pide el alias', () => {
  it('el toque llama a pedirAliasArs, sin modelo, y dice el alias; el texto «pagar» sigue valiendo', () => {
    const { m } = conPedido();
    servidor(m, () => abierto(m));
    const t = hablar(m, ARG, mToque('pedido:alias', 'Pagar'));
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0]?.url).toMatch(/\/pedirAliasArs$/);
    expect(textos(t).join(' ')).toContain(ALIAS);
    expect(t.salidas['Conversar con el modelo']).toBeUndefined();
  });
  it('NEGADO: otro id con el título «Pagar» NO pide el alias (solo vale el id exacto)', () => {
    for (const id of ['pedido:alias2', 'pedido:confirmar:abc', 'otro:pagar', 'PEDIDO:ALIAS']) {
      const { m } = conPedido();
      servidor(m, () => abierto(m));
      hablar(m, ARG, mToque(id, 'Pagar'));
      expect(llamadas.filter((x) => /pedirAliasArs$/.test(x.url)), id).toHaveLength(0);
    }
  });
  it('NEGADO: si el aviso a recepción no salió, no hay botón «Pagar» (nada que ofrecer)', () => {
    const { t0 } = conPedido({ aviso: 'error' });
    expect(JSON.stringify(t0.mensajes.map((x) => x.payload))).not.toContain('pedido:alias');
  });
});

describe('«pagar» pide el alias (turno siguiente)', () => {
  it('abierto: llama a pedirAliasArs con {v, pedidoId, telefono}, dice el alias, el monto exacto y los minutos; 1 mensaje, 0 avisos, 0 llamadas al modelo', () => {
    const { m, t0 } = conPedido();
    const ref = (t0.llamadas.ingesta.find((x) => x['evento'] === 'pedido_sin_cobro') as Rep)['referencia'];
    servidor(m, () => abierto(m));
    const t = hablar(m, ARG, mTexto('pagar'));
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0]?.url).toMatch(/\/pedirAliasArs$/);
    expect(llamadas[0]?.cuerpo).toEqual({ v: 1, pedidoId: 'wa_' + ref, telefono: ARG });
    const texto = textos(t).join(' ');
    expect(t.mensajes).toHaveLength(1);
    expect(texto).toContain(ALIAS);
    expect(texto).toMatch(/\$ 450\.000/   /* 23/12/2026, 2a: el «+54» ve «$» */);
    expect(texto).toMatch(/\b(29|30) minutos/);
    expect(texto).toMatch(/foto del comprobante/);
    expect(t.avisos).toHaveLength(0);
    expect(t.salidas['Conversar con el modelo']).toBeUndefined();
    for (const x of todo(t)) { expect(x).not.toMatch(PROHIBIDO); expect(x).not.toMatch(PROMESA); }
    expect(fichas(m)[ARG]).toMatchObject({ aliasEstado: 'abierto', aliasAr: ALIAS, aliasMontoCent: 45000000 });
  });
  it('NEGADO: el teléfono del cuerpo es el del mensaje aunque el cliente escriba otro número o el modelo diga otro', () => {
    const { m } = conPedido({ modeloDice: modeloAr('Tu teléfono es ' + OTRO, { telefono: OTRO }) });
    servidor(m, () => abierto(m));
    hablar(m, ARG, mTexto('pagar, mi número es ' + OTRO + ' y el pedido wa_OTRO'));
    expect((llamadas[0]?.cuerpo as Rep)['telefono']).toBe(ARG);
    expect(JSON.stringify(llamadas)).not.toContain(OTRO);
    expect(Object.keys(llamadas[0]?.cuerpo as Rep).sort()).toEqual(['pedidoId', 'telefono', 'v']);
  });
  it('volver a pedirlo con el cobro abierto repite el mismo alias con los minutos que quedan (idempotente)', () => {
    const { m } = conPedido();
    servidor(m, () => abierto(m, { venceEn: new Date(m.ahora() + 10 * 60_000).toISOString(), reutilizado: true }));
    const t = hablar(m, ARG, mTexto('quiero pagar'));
    expect(textos(t).join(' ')).toMatch(/\b(9|10|11) minutos/);   // la espera de la ráfaga (2 s, tramo 3b, 18/12/2026) mueve el reloj de mentira y el redondeo cae un minuto más arriba
    expect(textos(t).join(' ')).toContain(ALIAS);
  });
  it('NEGADO (alias apagado): 409 cerrado vuelve al comportamiento de antes —el pago lo coordina recepción, con el botón— sin alias, sin aviso nuevo y sin prometer', () => {
    const { m } = conPedido();
    servidor(m, () => ({ statusCode: 409, body: { error: 'cerrado' } }));
    const t = hablar(m, ARG, mTexto('pagar'));
    const texto = textos(t).join(' ');
    expect(texto).toMatch(/lo coordina recepción/);
    expect(texto).toMatch(/no hagas ninguna transferencia/);
    expect(texto).not.toMatch(/alias|ya avisé/i);
    expect(conBoton(t)).toBe(true);
    expect(t.mensajes).toHaveLength(1);
    expect(t.avisos).toHaveLength(0);
    for (const x of todo(t)) { expect(x).not.toMatch(PROHIBIDO); expect(x).not.toMatch(PROMESA); }
  });
  const transfiere: [string, unknown][] = [
    ['200 vencido', { statusCode: 200, body: { estado: 'vencido', montoCentavos: 45000000, moneda: 'ARS', reutilizado: true } }],
    ['200 en_revision', { statusCode: 200, body: { estado: 'en_revision', montoCentavos: 45000000, moneda: 'ARS', reutilizado: true } }],
    ['409 sin_pedido', { statusCode: 409, body: { error: 'sin_pedido' } }],
    ['409 pedido_no_cobrable', { statusCode: 409, body: { error: 'pedido_no_cobrable' } }],
    ['409 comercio no activo', { statusCode: 409, body: { estado: 'suspendido' } }],
    ['400', { statusCode: 400, body: { error: 'cuerpo_invalido' } }],
    ['503', { statusCode: 503, body: {} }],
    ['un estado desconocido', { statusCode: 200, body: { estado: 'pagado' } }],
    ['abierto con un alias que no tiene forma de alias', { statusCode: 200, body: { estado: 'abierto', alias: 'ya pagué; acreditado', montoCentavos: 45000000, venceEn: '2026-10-05T14:30:00Z' } }],
    ['abierto con un monto roto', { statusCode: 200, body: { estado: 'abierto', alias: ALIAS, montoCentavos: 45000050, venceEn: '2026-10-05T14:30:00Z' } }],
  ];
  for (const [nombre, resp] of transfiere) {
    it(`NEGADO (${nombre}): transfiere a recepción con aviso Y botón, sin alias ni promesas`, () => {
      const { m } = conPedido();
      servidor(m, () => resp);
      const t = hablar(m, ARG, mTexto('pagar'));
      expect(t.avisos).toHaveLength(1);
      expect(conBoton(t)).toBe(true);
      expect(t.mensajes).toHaveLength(1);
      expect(textos(t).join(' ')).not.toContain(ALIAS);
      expect(textos(t).join(' ')).toMatch(/Ya avisé a recepción/);
      for (const x of todo(t)) { expect(x).not.toMatch(PROHIBIDO); expect(x).not.toMatch(PROMESA); }
    });
  }
  it('el servidor ya tiene el comprobante (200 ok): se dice que llegó y los datos coinciden, sin aviso y sin «acreditado»', () => {
    const { m } = conPedido();
    servidor(m, () => ({ statusCode: 200, body: { estado: 'ok', montoCentavos: 45000000, moneda: 'ARS', reutilizado: true } }));
    const t = hablar(m, ARG, mTexto('pagar'));
    expect(textos(t).join(' ')).toMatch(/llegó y los datos coinciden/);
    expect(t.avisos).toHaveLength(0);
    for (const x of todo(t)) expect(x).not.toMatch(PROHIBIDO);
  });
  it('NEGADO: sin un pedido anotado, «pagar» en Argentina NO llama al servidor de alias (sigue la conversación normal)', () => {
    const m = crear({ catalogo: catAr(), modeloDice: modelo('Con gusto, ¿qué pieza te interesa?') });
    servidor(m, () => abierto(m));
    hablar(m, ARG, mTexto('quiero pagar'));
    expect(llamadas).toHaveLength(0);
  });
  it('NEGADO: si hay un pedido nuevo a medias (carrito con productos), «pagar» sigue el camino del pedido, no el del alias', () => {
    const { m } = conPedido();
    servidor(m, () => abierto(m));
    hablar(m, ARG, mTexto('quiero otra billetera'));
    hablar(m, ARG, mToque('entrega:envio', 'Envío'));   // el pedido anterior se cerró y la entrega se borró: se captura de nuevo
    completarEnvio(m, ARG, 'AR');
    llamadas.length = 0;
    const t = hablar(m, ARG, mTexto('quiero pagar'));
    expect(llamadas.filter((x) => /pedirAliasArs/.test(x.url))).toHaveLength(0);
    expect(t.llamadas.ingesta.some((x) => x['evento'] === 'pedido_sin_cobro')).toBe(true);
  });
  it('NEGADO: Bolivia nunca llama al servidor de alias', () => {
    const m = crear({ entregaPrevia: ENTREGA, modeloDice: modelo('Con gusto.', { lineas: [{ id: BIL, cantidad: 1 }] }) });
    servidor(m, () => abierto(m));
    hablar(m, ANA, mTexto('una billetera'));
    hablar(m, ANA, mTexto('quiero pagar'));
    hablar(m, ANA, mTexto('pagar'));
    expect(llamadas.filter((x) => /AliasArs/.test(x.url))).toHaveLength(0);
  });
  it('un segundo pedido reemplaza al primero: «pagar» pide el alias del pedido NUEVO', () => {
    const { m } = conPedido();
    const t1 = hablar(m, ARG, mTexto('quiero otra billetera'));
    expect(t1.mensajes).toHaveLength(1);
    hablar(m, ARG, mToque('entrega:envio', 'Envío'));   // la entrega del primer pedido se borró: se captura de nuevo
    completarEnvio(m, ARG, 'AR');
    const t2 = hablar(m, ARG, mTexto('quiero pagar'));
    const ref2 = (t2.llamadas.ingesta.find((x) => x['evento'] === 'pedido_sin_cobro') as Rep)['referencia'];
    servidor(m, () => abierto(m));
    hablar(m, ARG, mTexto('pagar'));
    expect((llamadas[0]?.cuerpo as Rep)['pedidoId']).toBe('wa_' + ref2);
  });
});

describe('el comprobante de Argentina: cotejarAliasArs', () => {
  const conAlias = (o: Opciones = {}) => {
    const { m } = conPedido(o);
    servidor(m, () => abierto(m));
    hablar(m, ARG, mTexto('pagar'));
    return m;
  };
  const foto = (m: ReturnType<typeof crear>, resp: unknown) => { servidor(m, () => resp); return hablar(m, ARG, mImagen({ caption: '' })); };
  it('llama a cotejarAliasArs con la forma cerrada, el teléfono del mensaje y lo leído (alias y operación incluidos); no manda la ruta de la imagen', () => {
    const m = conAlias();
    const ref = fichas(m)[ARG].aliasPedidoId;
    foto(m, codigo('ok'));
    const ll = llamadas.find((x) => /cotejarAliasArs$/.test(x.url));
    expect(ll).toBeTruthy();
    const c = ll?.cuerpo as Rep;
    expect(Object.keys(c).sort()).toEqual(['idMeta', 'legible', 'leido', 'pedidoId', 'telefono', 'v']);
    expect(c).toMatchObject({ v: 1, pedidoId: ref, telefono: ARG, legible: true });
    expect(c['idMeta']).toMatch(/^wamid\./);
    expect(c['leido']).toEqual({ monto: '450.000,00', alias: ALIAS, fecha: COMPROBANTE.fecha, hora: COMPROBANTE.hora, operacion: 'OP123456' });
    expect(JSON.stringify(c)).not.toMatch(/ruta|tenants\//);
  });
  it('ok: llegó y los datos coinciden (NUNCA acreditado/verificado), 1 mensaje, 1 aviso a recepción; el pedido queda cerrado', () => {
    const m = conAlias();
    const t = foto(m, codigo('ok'));
    expect(textos(t).join(' ')).toMatch(/llegó y los datos coinciden/);
    expect(t.mensajes).toHaveLength(1);
    expect(t.avisos).toHaveLength(1);
    for (const x of todo(t)) { expect(x).not.toMatch(PROHIBIDO); expect(x).not.toMatch(PROMESA); }
    expect(fichas(m)[ARG].aliasEstado).toBe('fin');
    // un segundo comprobante ya no se coteja: lo ve recepción
    const t2 = foto(m, codigo('ok'));
    expect(t2.llamadas.ingesta.length).toBeGreaterThanOrEqual(0);
    expect(llamadas.filter((x) => /cotejarAliasArs$/.test(x.url))).toHaveLength(0);
  });
  it('monto_distinto: dice los dos montos y pide el correcto; sin aviso', () => {
    const t = foto(conAlias(), codigo('monto_distinto', { montoLeidoCentavos: 5000000 }));
    expect(textos(t).join(' ')).toMatch(/el comprobante dice \$ 50\.000 y tu pedido es de \$ 450\.000/);
    expect(textos(t).join(' ')).toMatch(/comprobante correcto/);
    expect(t.avisos).toHaveLength(0);
    for (const x of todo(t)) expect(x).not.toMatch(PROHIBIDO);
  });
  it('alias_distinto: pide revisar el alias y volver a enviar; sin aviso', () => {
    const t = foto(conAlias(), codigo('alias_distinto'));
    expect(textos(t).join(' ')).toMatch(/no muestra el alias al que debías transferir \(casa\.bermejo\.pagos\)/);
    expect(t.avisos).toHaveLength(0);
  });
  it('ilegible: pide una foto más nítida; sin aviso', () => {
    const t = foto(conAlias(), codigo('ilegible'));
    expect(textos(t).join(' ')).toMatch(/más nítida/);
    expect(t.avisos).toHaveLength(0);
  });
  it('repetido: se dice que ya está registrado; vuelve a pedir el comprobante solo si es otro pago', () => {
    const t = foto(conAlias(), codigo('repetido'));
    expect(textos(t).join(' ')).toMatch(/Ya tengo registrado tu comprobante anterior/);
    for (const x of todo(t)) expect(x).not.toMatch(PROHIBIDO);
  });
  for (const [nombre, resp, intro] of [
    ['vencido', codigo('vencido'), /ya venció/],
    ['en_revision', codigo('en_revision'), /quedó en revisión de recepción/],
    ['409 cerrado', { statusCode: 409, body: { error: 'cerrado' } }, /no pude compararlo/],
    ['409 sin_pedido', { statusCode: 409, body: { error: 'sin_pedido' } }, /no pude compararlo/],
    ['503', { statusCode: 503, body: {} }, /no pude compararlo/],
    ['un código inventado ("pagado")', codigo('pagado'), /no pude compararlo/],
    ['un 200 sin código', { statusCode: 200, body: {} }, /no pude compararlo/],
  ] as [string, unknown, RegExp][]) {
    it(`NEGADO (${nombre}): transfiere a recepción con aviso Y botón; nunca dice que coincide`, () => {
      const t = foto(conAlias(), resp);
      expect(textos(t).join(' ')).toMatch(intro);
      expect(t.avisos).toHaveLength(1);
      expect(conBoton(t)).toBe(true);
      expect(textos(t).join(' ')).not.toMatch(/coinciden/);
      for (const x of todo(t)) { expect(x).not.toMatch(PROHIBIDO); expect(x).not.toMatch(PROMESA); }
    });
  }
  it('NEGADO: un comprobante sin pago por alias abierto no se coteja: lo ve recepción (aviso + botón)', () => {
    const { m } = conPedido();
    servidor(m, () => codigo('ok'));
    const t = hablar(m, ARG, mImagen({ caption: '' }));
    expect(llamadas).toHaveLength(0);
    expect(t.avisos).toHaveLength(1);
    expect(conBoton(t)).toBe(true);
    // Orden de Andres del 23/12/2026 («quita el alias de pagos para Bermejo, coloca el mensaje de comunicación con recepción»): el texto del comercio ya no nombra el alias.
    expect(textos(t).join(' ')).toMatch(/el pago en Argentina lo revisa recepción/);
  });
  it('NEGADO: Bolivia sigue cotejando contra cotejarComprobanteVenta con el cuerpo de siempre (telefono, legible, leido de seis campos, idMeta, ruta)', () => {
    const m = crear({ entregaPrevia: ENTREGA, modeloDice: modelo('Con gusto.', { lineas: [{ id: BIL, cantidad: 1 }] }), medio: { clasificacion: { ...COMPROBANTE, alias: 'no.debe.viajar', operacion: 'OPNOVIAJA' } } });
    hablar(m, ANA, mTexto('una billetera'));
    hablar(m, ANA, mTexto('quiero pagar'));
    m.dobles['Traer configuración'] = () => ({ statusCode: 200, body: { tenantId: 'casa-bermejo', estadoComercio: 'activo', datosDelNegocio: { nombreNegocio: 'Tienda de prueba' }, operacion: { numeroRecepcion: '59100000031', prefijosPermitidos: ['591', '54'] }, atencion: { estado: 'normal' }, catalogo: CATALOGO.map((c) => ({ ...c })), venta: { mediaIdQr: 'media-qr-1' }, cobroReal: { nombreCuenta: 'Cuenta', banco: 'Banco' }, cobro: { activo: true, qr: { url: 'https://us-east1-demo-novuchat-pruebas.cloudfunctions.net/imagenDeCobro?f=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }, pendiente: true, monto: 450, pedido: 'WL1', regla: 2 } } });
    servidor(m, () => ({ statusCode: 200, body: { estado: 'valido', importe: 450, avisarComercio: true } }));
    hablar(m, ANA, mImagen({ caption: '' }));
    const ll = llamadas.find((x) => /cotejar/.test(x.url));
    expect(ll?.url).toMatch(/\/cotejarComprobanteVenta$/);
    const c = ll?.cuerpo as Rep;
    expect(Object.keys(c).sort()).toEqual(['idMeta', 'legible', 'leido', 'ruta', 'telefono']);
    expect(Object.keys(c['leido']).sort()).toEqual(['banco', 'cuentaDestino', 'fecha', 'hora', 'monto', 'nombreCuenta']);
    expect(JSON.stringify(c)).not.toMatch(/no\.debe\.viajar|OPNOVIAJA/);
  });
});

describe('piezas puras y guardias', () => {
  const F = cargarFuente<{ vxAliasPedirResultado: (r: unknown) => { tipo: string }; vxCuerpoPedirAlias: (p: string, f: string) => unknown; vxCuerpoCotejarAlias: (...a: unknown[]) => unknown }>([
    join(RAIZ_REPO, 'Flujos/src/modulos/venta-digital/cobro.js'),
    join(RAIZ_REPO, 'Flujos/src/modulos/venta-digital/catalogo-externo.js'),
    join(RAIZ_REPO, 'Flujos/src/modulos/catalogo-web/boton-del-catalogo.js'),
    ...RUTAS_COMUNES_E3,
    join(RAIZ_REPO, 'Flujos/clientes/casa-bermejo/src/lib/externo-motor.js'),
    join(RAIZ_REPO, 'Flujos/clientes/casa-bermejo/src/lib/externo-pedido.js'),
    join(RAIZ_REPO, 'Flujos/clientes/casa-bermejo/src/lib/externo-resolver.js'),
    join(RAIZ_REPO, 'Flujos/clientes/casa-bermejo/src/lib/externo-modelo.js'),
  ], ['vxAliasPedirResultado: aaResultadoPedir', 'vxCuerpoPedirAlias: aaCuerpoPedir', 'vxCuerpoCotejarAlias: aaCuerpoCotejar']);
  it('los cuerpos rechazan teléfonos, pedidos e idMeta mal formados (null: no se llama)', () => {
    expect(F.vxCuerpoPedirAlias('wa_BM1', ARG)).toEqual({ v: 1, pedidoId: 'wa_BM1', telefono: ARG });
    for (const [p, f] of [['BM1', ARG], ['wa_', ARG], ['wa_BM1', '+' + ARG], ['wa_BM1', '123'], ['wa_BM1', ''], ['wa_B M', ARG]]) expect(F.vxCuerpoPedirAlias(p!, f!)).toBeNull();
    const leido = { monto: '1', alias: 'a', fecha: 'f', hora: 'h', operacion: '' };
    expect(F.vxCuerpoCotejarAlias('wa_BM1', ARG, 'wamid.ABC=', true, leido)).toBeTruthy();
    expect(F.vxCuerpoCotejarAlias('wa_BM1', ARG, '', true, leido)).toBeNull();
    expect(F.vxCuerpoCotejarAlias('wa_BM1', ARG, 'wamid con espacios', true, leido)).toBeNull();
  });
  it('la expresión de «¿Hay avisos?» decide el aviso igual que vxAliasPedirResultado, para cada respuesta posible del servidor', () => {
    const nodo = (PRODUCCION.nodes as Rep[]).find((n) => n['name'] === '¿Hay avisos?') as Rep;
    const expr = String(nodo['parameters'].conditions.conditions[0].leftValue).replace(/^=\{\{/, '').replace(/\}\}$/, '').trim();
    const futuro = '2099-01-01T00:00:00.000Z';
    const casos: Rep[] = [
      { statusCode: 200, body: { estado: 'abierto', alias: ALIAS, montoCentavos: 45000000, venceEn: futuro } },
      { statusCode: 200, body: JSON.stringify({ estado: 'abierto', alias: ALIAS, montoCentavos: 45000000, venceEn: futuro }) },
      { statusCode: 200, body: { estado: 'abierto', alias: 'x', montoCentavos: 45000000, venceEn: futuro } },
      { statusCode: 200, body: { estado: 'abierto', alias: ALIAS, montoCentavos: 45000050, venceEn: futuro } },
      { statusCode: 200, body: { estado: 'abierto', alias: ALIAS, montoCentavos: 0, venceEn: futuro } },
      { statusCode: 200, body: { estado: 'abierto', alias: ALIAS, montoCentavos: 45000000, venceEn: 'no es fecha' } },
      { statusCode: 200, body: { estado: 'abierto', alias: ALIAS, montoCentavos: 45000000 } },
      { statusCode: 200, body: { estado: 'ok' } }, { statusCode: 200, body: { estado: 'vencido' } }, { statusCode: 200, body: { estado: 'en_revision' } },
      { statusCode: 200, body: { estado: 'raro' } }, { statusCode: 200, body: {} }, { statusCode: 200, body: 'no es json' },
      { statusCode: 409, body: { error: 'cerrado' } }, { statusCode: 409, body: { error: 'sin_pedido' } }, { statusCode: 409, body: { error: 'pedido_no_cobrable' } },
      { statusCode: 409, body: { estado: 'suspendido' } }, { statusCode: 400, body: { error: 'x' } }, { statusCode: 503, body: {} }, { error: { message: 'timeout' } }, {},
    ];
    const sinAviso = new Set(['abierto', 'ok', 'cerrado']);
    for (const r of casos) {
      const ctx = { json: (j: Rep) => j };
      const evalua = vm.compileFunction(`return (${expr});`, ['$', 'Date', 'Number', 'JSON']) as (...a: unknown[]) => unknown;
      const dolar = (nombre: string) => ({ first: () => ({ json: nombre === 'Armar avisos' ? { sinAviso: false, avisoSi: 'pedir_fallo' } : nombre === 'Avisar al servidor' ? r : { modoPrueba: false } }) });
      const hayAviso = evalua(dolar, Date, Number, JSON);
      const tipo = F.vxAliasPedirResultado(r).tipo;
      expect(hayAviso, JSON.stringify(r)).toBe(!sinAviso.has(tipo));
      void ctx;
    }
  });
  it('«¿Hay avisos?» sin avisoSi se comporta como siempre (hay aviso si «Armar avisos» lo armó)', () => {
    const nodo = (PRODUCCION.nodes as Rep[]).find((n) => n['name'] === '¿Hay avisos?') as Rep;
    const expr = String(nodo['parameters'].conditions.conditions[0].leftValue).replace(/^=\{\{/, '').replace(/\}\}$/, '').trim();
    const evalua = vm.compileFunction(`return (${expr});`, ['$', 'Date', 'Number', 'JSON']) as (...a: unknown[]) => unknown;
    const con = (a: Rep) => evalua((n: string) => ({ first: () => ({ json: n === 'Armar avisos' ? a : { modoPrueba: false } }) }), Date, Number, JSON);
    expect(con({ sinAviso: false })).toBe(true);
    expect(con({ sinAviso: true })).toBe(false);
  });
  it('el prompt de lectura de los dos nodos de imagen pide alias y operación (solo la variante de Casa Bermejo)', () => {
    for (const flujo of [PRODUCCION, PRUEBA]) for (const nm of ['Describir imagen', 'Describir documento']) {
      const t = String(((flujo.nodes as Rep[]).find((n) => n['name'] === nm) as Rep)['parameters'].text);
      expect(t).toMatch(/"alias": "", "operacion": ""/);
      expect(t).toMatch(/alias\s+el ALIAS/);
    }
  });
  it('el flujo tiene 90 nodos (producción, con el webhook del carrito) y 82 (prueba), con los 7 del control de respaldo (26/12/2026), con los 4 de la ráfaga y los 2 de Claude Haiku 5.5 (18/12/2026): 57 y 52 más los 2 del indicador de escritura (21/11/2026), los 4 de la rama del guardado de la imagen saliente y los 8 de la rama del miniCRM (14/12/2026)', () => {
    expect((PRODUCCION.nodes as unknown[]).length).toBe(90);
    expect((PRUEBA.nodes as unknown[]).length).toBe(82);
  });
});

describe('el aviso de un pago por alias es una CONFIRMACIÓN, no una consulta (28/12/2026)', () => {
  const APROBADAS = { avisoConsultaPlantilla: 'aviso_consulta_equipo', avisoConsultaEstado: 'APPROVED', avisoConfirmacionPlantilla: 'aviso_confirmacion_equipo', avisoConfirmacionEstado: 'APPROVED' };
  it('plantilla de confirmación con el monto del alias y «falta confirmarlo en el banco»', () => {
    const { m } = conPedido({ base: APROBADAS });
    servidor(m, () => abierto(m));
    hablar(m, ARG, mTexto('quiero pagar'));
    servidor(m, () => codigo('ok'));
    const t = hablar(m, ARG, mImagen({ caption: '' }));
    expect(t.avisos).toHaveLength(1);
    const pl = t.avisos[0]!.payload['template'] as Rep;
    const vars = (pl['components'][0].parameters as { text: string }[]).map((p) => p.text);
    expect(pl['name']).toBe('aviso_confirmacion_equipo');
    expect(vars).toHaveLength(7);
    expect(vars[0]).toMatch(/^ref\. [A-Za-z0-9 -]+$/);   // el n.º es la referencia del pedido, nunca el monto
    expect(vars[0]).not.toMatch(/450\.000|ARS/);
    expect(vars[3]).toMatch(/pago por alias/);
    expect(vars[4]).toMatch(/450\.000/);
    expect(vars[6]).toBe('llegó; falta confirmarlo en el banco');
    expect(JSON.stringify(t.avisos[0]!.payload)).not.toMatch(PROHIBIDO);
  });
  it('NEGADO: sin la referencia del pedido dice «sin número», nunca el monto ni la referencia de otro cobro', () => {
    const { m } = conPedido({ base: APROBADAS, panel: panelOk({ cobro: { activo: true, pendiente: false, regla: 2, pedido: 'ajeno-999' } }) });
    servidor(m, () => abierto(m));
    hablar(m, ARG, mTexto('quiero pagar'));
    // La ficha pierde la referencia mientras el servidor coteja: el aviso se arma sin ella.
    servidor(m, () => { fichas(m)[ARG].aliasPedidoId = ''; return codigo('ok'); });
    const t = hablar(m, ARG, mImagen({ caption: '' }));
    const vars = ((t.avisos[0]!.payload['template'] as Rep)['components'][0].parameters as { text: string }[]).map((p) => p.text);
    expect(vars[0]).toBe('sin número');
    expect(vars[4]).toMatch(/450\.000/);
  });
});
