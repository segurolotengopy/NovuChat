/**
 * Core · texto · texto seguro (`Flujos/src/core/texto/seguro.js`, 02/12/2026; pieza 4 de la migración de los flujos de venta) y derivación a recepción (`Flujos/src/core/conversacion/derivacion-texto.js`, pieza 10).
 *
 * `ctSeguro`: un texto que el flujo escribe por su cuenta no sale si niega ser una IA (prohibición 4) o si afirma un pago (prohibición 3); sale el mínimo. Las redes las pasa quien llama: la pieza no depende de ningún módulo.
 * `cvTextoDerivacion`: pasar con recepción es lo ÚNICO que se ofrece ante un error (política «solo se ofrece lo que se cumple»); el texto depende de si el aviso SALIÓ de verdad. Todo dato que falta lanza un error en voz alta.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from './fuente-vm';

type O = Record<string, unknown>;
const S = cargarFuente<{ ctSeguro: (t: unknown, o: unknown) => string; ctSinRiesgo: () => boolean }>(['Flujos/src/core/texto/seguro.js'], ['ctSeguro', 'ctSinRiesgo']);
const D = cargarFuente<{ cvTextoDerivacion: (m: string, s: unknown, d: unknown, o: unknown) => string }>(['Flujos/src/core/conversacion/derivacion-texto.js'], ['cvTextoDerivacion']);

const MINIMO = 'Con gusto le ayudamos.';
const base = (extra: O = {}): O => ({
  minimo: () => MINIMO,
  niegaIa: (t: string) => /\bno soy (?:un )?bot\b/i.test(t),
  prohibidas: /\bacreditad|\bverificad|recibimos tu pago/,
  canon: (t: string) => String(t).toLowerCase(),
  permitida: null,
  quitarPermitida: /^pedido confirmado/,
  ...extra,
});

describe('ctSeguro', () => {
  it('un texto limpio sale tal cual (también uno ausente: sale vacío)', () => {
    expect(S.ctSeguro('Su pedido llegó a la tienda de La Paz.', base())).toBe('Su pedido llegó a la tienda de La Paz.');
    expect(S.ctSeguro(undefined, base())).toBe('');
    expect(S.ctSeguro(null, base())).toBe('');
  });
  it('NEGADO: negar ser una IA o afirmar un pago hace salir el mínimo', () => {
    expect(S.ctSeguro('No soy un bot, soy Carla.', base())).toBe(MINIMO);
    expect(S.ctSeguro('Su pago fue acreditado.', base())).toBe(MINIMO);
    expect(S.ctSeguro('Recibimos tu pago.', base())).toBe(MINIMO);
  });
  it('la excepción acotada: solo la frase exacta al COMIENZO, y el resto del texto se prueba entero contra la red', () => {
    const permitida = (): RegExp => /^Pedido confirmado(?: WAL-\d{6}-\d{3})?/;  // se prueba sobre el texto TAL CUAL; `quitarPermitida` actúa sobre el canónico (minúsculas)
    const quitar = /^pedido confirmado(?: wal-\d{6}-\d{3})?/;
    const o = base({ prohibidas: /confirmad|acreditad/, permitida, quitarPermitida: quitar });
    expect(S.ctSeguro('Pedido confirmado WAL-261005-001. Su comprobante llegó y los datos coinciden.', o)).toBe('Pedido confirmado WAL-261005-001. Su comprobante llegó y los datos coinciden.');
    expect(S.ctSeguro('Pedido confirmado. Su pago fue acreditado.', o)).toBe(MINIMO); // el resto sí cuenta
    expect(S.ctSeguro('Gracias. Pedido confirmado.', o)).toBe(MINIMO); // no al comienzo: sin permiso
    expect(S.ctSeguro('Pedido confirmado.', base({ prohibidas: /confirmad/, permitida: () => null }))).toBe(MINIMO); // sin permiso, decide la red
    expect(S.ctSeguro('Pedido confirmado.', base({ prohibidas: /confirmad/, permitida: () => 'no es una expresión' }))).toBe(MINIMO); // un permiso que no es una expresión no vale
    expect(S.ctSeguro('Pedido confirmado.', base({ prohibidas: /confirmad/, permitida, quitarPermitida: quitar }))).toBe('Pedido confirmado.');
  });
  it('lo que viene de quien llama se evalúa solo cuando hace falta (un dato que falta falla en voz alta SOLO si el texto lo necesita)', () => {
    let leyoElMinimo = 0;
    const o = base({ minimo: () => { leyoElMinimo++; throw new Error('Falta el texto «saludoMinimo»'); } });
    expect(S.ctSeguro('Su pedido está en camino.', o)).toBe('Su pedido está en camino.');
    expect(leyoElMinimo).toBe(0);
    expect(() => S.ctSeguro('Su pago fue acreditado.', o)).toThrow(/saludoMinimo/);
  });
  it('NEGADO: sin las redes o con algo que no es lo esperado, lanza un error (no deja pasar nada «por omisión»)', () => {
    for (const mal of [undefined, null, {}, 'x', base({ minimo: undefined }), base({ niegaIa: undefined }), base({ canon: undefined }), base({ prohibidas: 'acreditad' })]) {
      expect(() => S.ctSeguro('hola', mal), JSON.stringify(mal)).toThrow(/ctSeguro/);
    }
  });
  it('ctSinRiesgo nunca marca nada', () => {
    expect(S.ctSinRiesgo()).toBe(false);
  });
  it('sin nombres de clientes ni dependencias de otros archivos', () => {
    const codigo = readFileSync(join(RAIZ_REPO, 'Flujos/src/core/texto/seguro.js'), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    expect(codigo).not.toMatch(/walisuma|bermejo|bellido|qtaco|WAL-|\b(?:wl|cb|cm|vd|av|cn)[A-Z]\w*\(/i);
  });
});

describe('cvTextoDerivacion', () => {
  const INTROS: Record<string, string> = { quiere_hablar: 'Con gusto le pasamos con nuestra encargada.', modelo_caido: 'Tuvimos un inconveniente.', pedido_sin_cobro: 'Anotamos su pedido.', factura_datos: 'Recibimos los datos de factura.', imagen_sin_coincidencia: 'Recibimos su imagen.' };
  const frases: Record<string, (v?: Record<string, string>) => string> = {
    queSuPedido: () => 'su pedido', queDatosFactura: () => 'los datos de factura', queSuConsulta: () => 'su consulta',
    salio: (v) => `${v?.['INTRO']} Pasamos ${v?.['QUE']} a nuestra encargada; también puede escribirle con el botón.`,
    repetido: (v) => `${v?.['INTRO']} Ya lo pasamos hace poco.`,
    noSalio: (v) => `${v?.['INTRO']} No pudimos avisar; escríbale con el botón.`,
  };
  const intro = (m: string): string => { const t = INTROS[m]; if (typeof t !== 'string' || t.trim() === '') throw new Error(`Falta la intro «${m}»`); return t; };
  const o = (extra: O = {}): O => ({
    intros: INTROS, introPorMotivo: intro, introPorOmision: () => intro('quiere_hablar'),
    motivoConDescripcion: 'imagen_sin_coincidencia', introConDescripcion: (d: string) => `Recibimos su imagen (parece ser: ${d}).`,
    motivosDelPedido: ['pedido_sin_cobro', 'envio_a_cotizar'], motivosDeFactura: ['factura_datos'],
    que: { pedido: frases['queSuPedido'], factura: frases['queDatosFactura'], consulta: frases['queSuConsulta'] },
    frases: { salio: (i: string, q: string) => frases['salio']!({ INTRO: i, QUE: q }), repetido: (i: string) => frases['repetido']!({ INTRO: i }), noSalio: (i: string) => frases['noSalio']!({ INTRO: i }) },
    ...extra,
  });
  const dice = (m: string, s: unknown, d?: unknown, extra: O = {}): string => D.cvTextoDerivacion(m, s, d, o(extra));
  it('los tres estados del aviso: salió (con lo que se pasó), repetido y no salió', () => {
    expect(dice('modelo_caido', true)).toBe('Tuvimos un inconveniente. Pasamos su consulta a nuestra encargada; también puede escribirle con el botón.');
    expect(dice('modelo_caido', 'repetido')).toBe('Tuvimos un inconveniente. Ya lo pasamos hace poco.');
    expect(dice('modelo_caido', false)).toBe('Tuvimos un inconveniente. No pudimos avisar; escríbale con el botón.');
  });
  it('NEGADO: solo `true` y \'repetido\' cuentan como «salió»; cualquier otro valor es «no salió» (nunca se promete un aviso que no salió)', () => {
    for (const s of [undefined, null, 'si', 1, 'true', '']) expect(dice('modelo_caido', s), String(s)).toMatch(/No pudimos avisar/);
  });
  it('lo que se pasó depende del motivo: el pedido, los datos de factura o la consulta', () => {
    expect(dice('pedido_sin_cobro', true)).toMatch(/Pasamos su pedido/);
    expect(dice('factura_datos', true)).toMatch(/Pasamos los datos de factura/);
    expect(dice('modelo_caido', true)).toMatch(/Pasamos su consulta/);
  });
  it('un motivo desconocido usa la intro por omisión (nunca «undefined»)', () => {
    expect(dice('motivo_nuevo', true)).toMatch(/^Con gusto le pasamos con nuestra encargada\./);
  });
  it('la descripción de la imagen solo entra en su motivo y solo si es un texto no vacío', () => {
    expect(dice('imagen_sin_coincidencia', true, 'una bufanda roja')).toMatch(/^Recibimos su imagen \(parece ser: una bufanda roja\)\./);
    for (const d of [undefined, '', 12, null]) expect(dice('imagen_sin_coincidencia', true, d), String(d)).toMatch(/^Recibimos su imagen\. Pasamos/);
    expect(dice('modelo_caido', true, 'una bufanda roja')).not.toMatch(/bufanda/);
  });
  it('NEGADO: un dato que falta lanza un error en voz alta (intro vacía, frase ausente) y nunca sale «undefined»', () => {
    expect(() => dice('modelo_caido', true, undefined, { intros: { ...INTROS, modelo_caido: '  ' }, introPorMotivo: (m: string) => { if (INTROS[m]!.trim() === '' || m === 'modelo_caido') throw new Error('Falta la intro'); return INTROS[m]; } })).toThrow(/intro/);
    expect(() => dice('modelo_caido', true, undefined, { que: { pedido: frases['queSuPedido'], factura: frases['queDatosFactura'], consulta: () => { throw new Error('Falta la frase «queSuConsulta»'); } } })).toThrow(/queSuConsulta/);
    for (const m of Object.keys(INTROS)) for (const s of [true, 'repetido', false]) expect(dice(m, s, 'algo'), `${m} ${String(s)}`).not.toMatch(/undefined|null|\{[A-Z]+\}/);
  });
  it('NEGADO: sin lo necesario lanza un error de la pieza', () => {
    for (const mal of [undefined, null, {}, 'x', o({ intros: null }), o({ introPorMotivo: undefined }), o({ introPorOmision: undefined }), o({ que: null }), o({ frases: null })]) {
      expect(() => D.cvTextoDerivacion('modelo_caido', true, undefined, mal), JSON.stringify(mal)).toThrow(/cvTextoDerivacion/);
    }
  });
  it('sin nombres de clientes ni dependencias de otros archivos', () => {
    const codigo = readFileSync(join(RAIZ_REPO, 'Flujos/src/core/conversacion/derivacion-texto.js'), 'utf8').replace(/^\s*\/\/.*$/gm, '');
    expect(codigo).not.toMatch(/walisuma|bermejo|bellido|qtaco|\b(?:wl|cb|cm|vd|av|cn|ct)[A-Z]\w*\(/i);
  });
});
