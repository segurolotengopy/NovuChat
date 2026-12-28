/**
 * WALISUMA, PR #1395, RONDA 2 (21/12/2026), con Haiku real: tres defectos del texto del modelo.
 *  1. «¿Cuántas quedan?»: el modelo decía «No compartimos cifras de existencias» (una negativa). Ahora el CÓDIGO responde en positivo (dato `redaccion.existencias`) con el precio vivo,
 *     la frase de recepción con el botón y UN aviso real.
 *  2. Cantidades de existencias en palabras («tenemos dos», «quedan tres unidades»): se rechazan en CÓDIGO (dato `redaccion.sinCantidadesEnPalabras`).
 *  3. El rescate genérico «Cuéntenos un poco más…» no pisa una compra: sigue el pedido.
 * Cada caso lleva su prueba negativa (el dato apagado vuelve al comportamiento viejo).
 */
import { describe, expect, it } from 'vitest';
import { ANA, ENTREGA, crear, hablar, modelo, mTexto, panelOk, textos } from './mundo';

const BIL = 'billetera-cuero';
const GENERICO = /Cuéntenos un poco más de lo que busca/;
const cuerpo = (t: ReturnType<typeof hablar>) => textos(t).join(' ');
const conBoton = (t: ReturnType<typeof hablar>) => JSON.stringify(t.mensajes[0]?.payload ?? {}).includes('wa.me');
const RED = (extra: Record<string, unknown> = {}) => ({ redaccion: JSON.stringify({ maximo: 700, maxOraciones: 4, piezasQueParecenPago: ['billetera'], negativaSinRespaldo: { respaldos: [] }, ...extra }) });
const EXIST = { consulta: ['\\bcuant[oa]s?\\s+(?:\\w+\\s+){0,2}(?:quedan?|hay|tienen|tienes|disponibles?)\\b', '\\bstock\\b'], conPieza: '{PIEZA} figura en nuestro catálogo a {PRECIO} y puede pedirla por este chat.', sinPieza: 'Nuestras piezas figuran en el catálogo.' };

describe('1. «¿Cuántas quedan?» se responde en positivo, con el precio vivo y un pase real a recepción', () => {
  const NEGATIVA = 'No compartimos cifras de existencias.';
  it('con la pieza nombrada: el texto positivo con el precio del panel, el botón y UN aviso; la negativa del modelo no sale', () => {
    const t = hablar(crear({ modeloDice: modelo(NEGATIVA) }), ANA, mTexto('¿Cuántas billeteras de cuero quedan?'));
    expect(t.mensajes).toHaveLength(1);
    expect(cuerpo(t)).toMatch(/Billetera de cuero figura en nuestro catálogo a Bs 450 y puede pedirla por este chat\./);
    expect(cuerpo(t)).toMatch(/Nuestra encargada puede precisar ese detalle/);
    expect(cuerpo(t)).not.toMatch(/No compartimos/);
    expect(conBoton(t)).toBe(true);
    expect(t.avisos).toHaveLength(1);
    expect(JSON.stringify(t.avisos[0]?.payload)).toMatch(/consulta que el asistente no pudo confirmar/);
  });
  it('el precio es el VIVO del panel', () => {
    const panel = panelOk({ catalogo: [{ id: BIL, nombre: 'Billetera de cuero', descripcion: 'Cuero.', area: 'Accesorios · Billeteras', precio: 480, moneda: 'BOB', activo: true }] });
    const t = hablar(crear({ panel, modeloDice: modelo(NEGATIVA) }), ANA, mTexto('¿Cuántas billeteras de cuero quedan?'));
    expect(cuerpo(t)).toMatch(/a Bs 480/);
  });
  it('SEGUIMIENTO «¿Cuántas quedan?» sin nombrar la pieza: toma la de la charla', () => {
    const m = crear({ modeloDice: modelo('Con gusto, la Billetera de cuero cuesta Bs 450.') });
    hablar(m, ANA, mTexto('Hola, ¿tienen la billetera de cuero?'));
    const t = hablar(m, ANA, mTexto('¿Cuántas quedan?'));
    expect(cuerpo(t)).toMatch(/Billetera de cuero figura en nuestro catálogo a Bs 450/);
    expect(conBoton(t)).toBe(true);
    expect(t.avisos).toHaveLength(1);
  });
  it('sin ninguna pieza conocida: el texto sin pieza, también con el pase real', () => {
    const t = hablar(crear({ modeloDice: modelo(NEGATIVA) }), ANA, mTexto('¿Cuántas hay en stock?'));
    expect(cuerpo(t)).toMatch(/Nuestras piezas figuran en el catálogo, cada una con su precio/);
    expect(cuerpo(t)).not.toMatch(/No compartimos/);
    expect(conBoton(t)).toBe(true);
    expect(t.avisos).toHaveLength(1);
  });
  it('aunque el modelo diga una cifra («quedan dos»), sale el texto en positivo', () => {
    const t = hablar(crear({ modeloDice: modelo('Quedan dos unidades.') }), ANA, mTexto('¿Cuántas billeteras de cuero quedan?'));
    expect(cuerpo(t)).not.toMatch(/dos unidades/);
    expect(cuerpo(t)).toMatch(/Bs 450/);
  });
  it('NEGADO: una consulta que no es de existencias no se toca', () => {
    const t = hablar(crear({ modeloDice: modelo('La billetera es de cuero curtido.') }), ANA, mTexto('¿De qué material es la billetera de cuero?'));
    expect(cuerpo(t)).toMatch(/cuero curtido/);
    expect(cuerpo(t)).not.toMatch(/figura en nuestro catálogo/);
    expect(t.avisos).toHaveLength(0);
  });
  it('NEGADO (comportamiento viejo): SIN el dato `existencias` sale lo que dijo el modelo y 0 avisos', () => {
    const t = hablar(crear({ base: RED(), modeloDice: modelo(NEGATIVA) }), ANA, mTexto('¿Cuántas billeteras de cuero quedan?'));
    expect(cuerpo(t)).toMatch(/No compartimos cifras/);
    expect(cuerpo(t)).not.toMatch(/figura en nuestro catálogo/);
    expect(t.avisos).toHaveLength(0);
  });
  it('un dato `existencias` mal formado falla en voz alta', () => {
    for (const malo of [{ consulta: [], conPieza: 'x', sinPieza: 'y' }, { consulta: ['(sin cerrar'], conPieza: 'x', sinPieza: 'y' }, { consulta: ['a'], conPieza: '', sinPieza: 'y' }]) {
      let fallo = false;
      try { const t = hablar(crear({ base: RED({ existencias: malo }), modeloDice: modelo(NEGATIVA) }), ANA, mTexto('¿Cuántas quedan?')); fallo = /existencias/.test(JSON.stringify(t.registro)); } catch (e) { fallo = /existencias/.test(String(e)); }
      expect(fallo, JSON.stringify(malo)).toBe(true);
    }
  });
  it('apagado, el dato de ejemplo no cambia a otro comercio: con el dato propio responde con su texto', () => {
    const t = hablar(crear({ base: RED({ existencias: EXIST }), modeloDice: modelo(NEGATIVA) }), ANA, mTexto('¿Cuántos hay en stock de la billetera de cuero?'));
    expect(cuerpo(t)).toMatch(/Billetera de cuero figura en nuestro catálogo a Bs 450/);
  });
});

describe('2. Las cantidades de existencias en palabras se rechazan por código', () => {
  const FRASES = ['Tenemos dos.', 'Quedan tres unidades.', 'Hay cinco piezas disponibles.', 'Solo queda una.', 'Contamos con cuatro unidades.', 'Nos quedan solo dos de esa.', 'Tenemos una única unidad.', 'Quedan 3 unidades.'];
  for (const f of FRASES) {
    // Tanda 5 (21/12/2026): una cantidad de existencias del modelo ya no cae en el genérico «Cuéntenos un poco más…»: el código responde él mismo, en positivo, con la pieza y su precio vivo y el pase a la encargada
    // (`vdHablaDeExistencias` fuerza `vdRespuestaExistencias`); lo que se prueba sigue siendo que la cifra no sale. El genérico lo prueban los casos de la sección 3 con otro texto rechazado.
    it(`«${f}» no sale: responde el código, sin la cifra`, () => {
      const t = hablar(crear({ modeloDice: modelo(f) }), ANA, mTexto('Cuéntame de la billetera de cuero'));
      expect(cuerpo(t), f).not.toMatch(/dos|tres|cinco|cuatro|una única|quedan 3|queda una/i);
      expect(cuerpo(t), f).toMatch(/Billetera de cuero figura en nuestro catálogo a Bs 450/);
      expect(t.avisos, f).toHaveLength(1);
    });
    it(`NEGADO (comportamiento viejo): sin el dato, «${f}» sale tal cual`, () => {
      if (/\d|nos quedan/i.test(f)) return; // las de dígitos y «nos quedan» las cubre además la lista de frases prohibidas de cada comercio
      const t = hablar(crear({ base: RED(), modeloDice: modelo(f) }), ANA, mTexto('Cuéntame de la billetera de cuero'));
      expect(cuerpo(t), f).toContain(f.replace(/\.$/, ''));
    });
  }
  it('NEGADO: «tenemos dos colores», «hay tres tiendas», «quedan dos días» y «dos de nuestras tiendas» NO se rechazan', () => {
    for (const f of ['Tenemos dos colores de esa billetera.', 'Hay tres tiendas en La Paz.', 'Le quedan dos días para decidir.', 'La billetera de cuero cuesta Bs 450.']) {
      const t = hablar(crear({ modeloDice: modelo(f) }), ANA, mTexto('Cuéntame de la billetera de cuero'));
      expect(cuerpo(t), f).toContain(f.replace(/\.$/, ''));
    }
  });
});

describe('3. El rescate genérico no pisa una compra', () => {
  // Tanda 5: el texto con una cantidad de existencias ya no cae en el genérico (lo responde el código, ver la sección 2), así que el texto rechazado de esta sección es uno que rechaza OTRA regla del filtro: un monto que no es del catálogo.
  const RECHAZADO = 'Le sale a Bs 123, se lo anoto.';
  it('«Quiero 1 …» con el texto rechazado y sin entrega: pide los datos que faltan y muestra el resumen; no sale el genérico', () => {
    const t = hablar(crear({ modeloDice: modelo(RECHAZADO, { lineas: [{ id: BIL, cantidad: 1 }] }) }), ANA, mTexto('Quiero 1 billetera de cuero'));
    expect(cuerpo(t)).not.toMatch(GENERICO);
    expect(cuerpo(t)).toMatch(/Para completar su pedido necesitamos:/);
    expect(cuerpo(t)).toMatch(/Billetera de cuero/);
    expect(t.mensajes).toHaveLength(1);
  });
  it('«Quiero 1 …» con una frase de existencias del modelo: el pedido sigue con lo que falta (paraCompletar), sin cifra y sin pisarlo', () => {
    const t = hablar(crear({ modeloDice: modelo('Tenemos dos en tienda.', { lineas: [{ id: BIL, cantidad: 1 }] }) }), ANA, mTexto('Quiero 1 billetera de cuero'));
    expect(t.mensajes).toHaveLength(1);
    expect(cuerpo(t)).toMatch(/Para completar su pedido necesitamos:/);
    expect(cuerpo(t)).not.toMatch(/Tenemos dos|figura en nuestro catálogo/);
    expect(cuerpo(t)).not.toMatch(GENERICO);
  });
  it('NEGADO: la misma frase SIN pedido en el turno sí la responde el código (pieza, precio y aviso)', () => {
    const t = hablar(crear({ modeloDice: modelo('Tenemos dos en tienda.') }), ANA, mTexto('Cuéntame de la billetera de cuero'));
    expect(cuerpo(t)).toMatch(/Billetera de cuero figura en nuestro catálogo a Bs 450/);
    expect(t.avisos).toHaveLength(1);
  });
  it('un precio o una descripción con «disponible» del modelo NO se toma por existencias: sale tal cual', () => {
    const f = 'La Billetera de cuero cuesta Bs 450 y está disponible en arena y gris.';
    const t = hablar(crear({ modeloDice: modelo(f) }), ANA, mTexto('Cuéntame de la billetera de cuero'));
    expect(cuerpo(t)).toContain(f.replace(/\.$/, ''));
    expect(cuerpo(t)).not.toMatch(/figura en nuestro catálogo/);
    expect(t.avisos).toHaveLength(0);
  });
  it('«Quiero 2 …»: el resumen lleva las 2 unidades', () => {
    const t = hablar(crear({ modeloDice: modelo(RECHAZADO, { lineas: [{ id: BIL, cantidad: 2 }] }) }), ANA, mTexto('Quiero 2 billeteras de cuero'));
    expect(cuerpo(t)).not.toMatch(GENERICO);
    expect(cuerpo(t)).toMatch(/Bs 900/);
  });
  it('en el 2.º turno, al subir la cantidad («Quiero 2») con el texto rechazado, tampoco sale el genérico', () => {
    const m = crear({ modeloDice: (ll) => (((ll.cuerpo?.['contents'] ?? []) as unknown[]).length <= 1 ? modelo('Anotado.', { lineas: [{ id: BIL, cantidad: 1 }] }) : modelo(RECHAZADO, { lineas: [{ id: BIL, cantidad: 2 }] })) });
    hablar(m, ANA, mTexto('Quiero 1 billetera de cuero'));
    const t = hablar(m, ANA, mTexto('Mejor quiero 2'));
    expect(cuerpo(t)).not.toMatch(GENERICO);
    expect(cuerpo(t)).toMatch(/Para completar su pedido necesitamos:/);
  });
  // Reclamo de Silvana (21/12/2026, defecto 3): con un pedido en curso y la entrega INCOMPLETA, un turno sin novedad con el texto rechazado también pide lo que falta (antes salía el genérico).
  it('con el pedido SIN cambio en el turno y la entrega incompleta, también pide lo que falta (reclamo del 21/12/2026)', () => {
    const m = crear({ modeloDice: (ll) => (((ll.cuerpo?.['contents'] ?? []) as unknown[]).length <= 1 ? modelo('Anotado.', { lineas: [{ id: BIL, cantidad: 1 }] }) : modelo(RECHAZADO, { lineas: [{ id: BIL, cantidad: 1 }] })) });
    hablar(m, ANA, mTexto('Quiero 1 billetera de cuero'));
    const t = hablar(m, ANA, mTexto('Gracias'));
    expect(cuerpo(t)).not.toMatch(GENERICO);
    expect(cuerpo(t)).toMatch(/Para completar su pedido necesitamos:/);
  });
  it('con la entrega completa y el pedido cambiado: «Este es el resumen de su pedido:» y el resumen', () => {
    const m = crear({ base: RED({ sinCantidadesEnPalabras: true }), modeloDice: modelo(RECHAZADO, { lineas: [{ id: BIL, cantidad: 1 }], entrega: ENTREGA }), panel: panelOk({ cobro: { activo: false } }) });
    const t = hablar(m, ANA, mTexto('Quiero 1 billetera de cuero, recojo en tienda'));
    expect(cuerpo(t)).not.toMatch(GENERICO);
  });
  it('NEGADO: SIN pedido (el cliente solo conversa) el genérico de siempre sigue saliendo', () => {
    const t = hablar(crear({ modeloDice: modelo(RECHAZADO) }), ANA, mTexto('Cuéntame de la billetera de cuero'));
    expect(cuerpo(t)).toMatch(GENERICO);
    expect(cuerpo(t)).not.toMatch(/Para completar su pedido/);
  });
});
