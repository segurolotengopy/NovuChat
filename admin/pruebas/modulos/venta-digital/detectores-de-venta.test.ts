/**
 * `Flujos/src/modulos/venta-digital/detectores-de-venta.js` (prefijo `dv`, E4 pieza F). Datos neutros; cada regla trae primero su caso NEGADO (lo que NO debe detectar) y luego el que sí.
 * Cubre: el subjuntivo no es un hecho, «no hay problema» no niega nada, el imperativo no afirma precios, describir un dato no es pedirlo, el orden de las vallas (crudo -> pulido -> montos),
 * los parámetros que faltan (error en voz alta) y los textos fijos (sin acreditación, sin «pagar» como pedido). 0 mensajes por conversación.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';
import { join } from 'node:path';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any;
const f = (r: string): string => join(RAIZ_REPO, 'Flujos', r);
const D = cargarFuente<Record<string, Fn>>(
  [f('src/core/texto/frase.js'), f('src/modulos/venta-digital/carrito.js'), f('src/modulos/venta-digital/detectores-de-venta.js')],
  ['vcNorm', 'ctFrase', 'ctPlantilla', 'dvAfirmaAgregado', 'dvDaPorHecho', 'dvMencionaPedidoSinHecho', 'dvNiegaCatalogo', 'dvNiegaExistencia', 'dvAfirmaPrecios', 'dvPrometeEnlace', 'dvPorcentaje', 'dvPideDatoProhibido', 'dvPreguntaProcedimiento', 'dvPreguntaMedioPago', 'dvRevisar', 'dvCrear'],
);
const norm = D['vcNorm']!;
const d = (n: string): Fn => D[n]!;

describe('dvAfirmaAgregado', () => {
  it('«agregue» en subjuntivo (un pedido) no cuenta; «agregué» (un hecho) sí', () => {
    expect(d('dvAfirmaAgregado')('¿Desea que agregue el producto?', false)).toBe(false);
    expect(d('dvAfirmaAgregado')('Quiero que agregue el producto.', false)).toBe(false);
    expect(d('dvAfirmaAgregado')('Agregué el producto.', false)).toBe(true);
    expect(d('dvAfirmaAgregado')('Que te agregué dos.', false)).toBe(true);
  });
  it('el presente solo cuenta fuera del procedimiento', () => {
    expect(d('dvAfirmaAgregado')('La agrego a tu pedido.', true)).toBe(false);
    expect(d('dvAfirmaAgregado')('La agrego a tu pedido.', false)).toBe(true);
  });
  it('una palabra que solo contiene el verbo no cuenta', () => {
    expect(d('dvAfirmaAgregado')('Reagregué nada, es otra palabra: desagregué', false)).toBe(false);
  });
});

describe('dvNiegaExistencia y dvNiegaCatalogo', () => {
  it('«no hay problema / inconveniente / duda» no niega nada', () => {
    for (const t of ['No hay problema.', 'No hay ningún inconveniente.', 'No hay duda alguna.', 'No hay de qué preocuparse.']) expect(d('dvNiegaExistencia')(t, norm), t).toBe(false);
  });
  it('«no tenemos…», «no hay…» (otra cosa) sí niegan', () => {
    for (const t of ['No tenemos esa pieza.', 'No hay existencias de eso.', 'No contamos con ese modelo.']) expect(d('dvNiegaExistencia')(t, norm), t).toBe(true);
  });
  it('mencionar el catálogo sin negarlo no cuenta; negarlo sí', () => {
    expect(d('dvNiegaCatalogo')('Aquí está el catálogo.', norm)).toBe(false);
    expect(d('dvNiegaCatalogo')('No tenemos catálogo.', norm)).toBe(true);
    expect(d('dvNiegaCatalogo')('No encuentro eso.', norm)).toBe(true);
  });
});

describe('dvAfirmaPrecios', () => {
  it('«verifique el total» (le pide algo al cliente) no afirma precios', () => {
    expect(d('dvAfirmaPrecios')('Verifique el total antes de pagar.', norm)).toBe(false);
    expect(d('dvAfirmaPrecios')('Verifica que el monto sea el correcto.', norm)).toBe(false);
  });
  it('«los precios están verificados» o «actualizados» sí', () => {
    expect(d('dvAfirmaPrecios')('Los precios están verificados.', norm)).toBe(true);
    expect(d('dvAfirmaPrecios')('Los precios están actualizados.', norm)).toBe(true);
  });
});

describe('dvPideDatoProhibido (sobre el texto CRUDO)', () => {
  it('describir una dirección o un teléfono no es pedirlo', () => {
    expect(d('dvPideDatoProhibido')('Nuestra dirección es Calle Uno 1.', norm)).toBe(false);
    expect(d('dvPideDatoProhibido')('Nuestro teléfono es 70000000.', norm)).toBe(false);
    expect(d('dvPideDatoProhibido')('', norm)).toBe(false);
    expect(d('dvPideDatoProhibido')(undefined, norm)).toBe(false);
  });
  it('pedirlo (con pregunta o con verbo de pedir) sí', () => {
    expect(d('dvPideDatoProhibido')('¿Cuál es tu dirección?', norm)).toBe(true);
    expect(d('dvPideDatoProhibido')('Compárteme tu ubicación exacta.', norm)).toBe(true);
    expect(d('dvPideDatoProhibido')('Hola. Mande su domicilio por favor.', norm)).toBe(true);
  });
});

describe('dvMencionaPedidoSinHecho', () => {
  const ids = (o: string): string[] => (norm(o).includes('llavero') ? ['llavero'] : norm(o).includes('billetera') ? ['billetera'] : []);
  it('sin mención del pedido no cuenta', () => {
    expect(d('dvMencionaPedidoSinHecho')('Hola, ¿qué buscas?', [], ids, norm)).toBe(false);
  });
  it('con el pedido vacío, toda mención con verbo de estado cuenta', () => {
    expect(d('dvMencionaPedidoSinHecho')('Tu pedido está listo.', [], ids, norm)).toBe(true);
    expect(d('dvMencionaPedidoSinHecho')('Tu pedido está listo.', undefined, ids, norm)).toBe(true);
  });
  it('con piezas previas, hablar de UNA DE ELLAS no cuenta; nombrar otra sí', () => {
    expect(d('dvMencionaPedidoSinHecho')('La billetera ya está en tu pedido.', [{ id: 'billetera' }], ids, norm)).toBe(false);
    expect(d('dvMencionaPedidoSinHecho')('El llavero ya está en tu pedido.', [{ id: 'billetera' }], ids, norm)).toBe(true);
  });
  it('sin `idsCoincidencias` o sin `norm`: error en voz alta', () => {
    expect(() => d('dvMencionaPedidoSinHecho')('x', [], undefined, norm)).toThrow(/idsCoincidencias/);
    expect(() => d('dvMencionaPedidoSinHecho')('x', [], ids, undefined)).toThrow(/norm/);
  });
});

describe('dvDaPorHecho, dvPorcentaje, dvPrometeEnlace, dvPreguntaProcedimiento', () => {
  it('«quedo a su orden» no da nada por hecho; «listo, va el producto» sí', () => {
    expect(d('dvDaPorHecho')('Quedo a su orden.', norm)).toBe(false);
    expect(d('dvDaPorHecho')('Listo, va el producto.', norm)).toBe(true);
  });
  it('el porcentaje se mira sin normalizar', () => {
    expect(d('dvPorcentaje')('Por ciento no cuenta aquí.')).toBe(false);
    expect(d('dvPorcentaje')('Un 10% menos.')).toBe(true);
    expect(d('dvPorcentaje')('Un 10 % menos.')).toBe(true);
  });
  it('prometer un enlace o un botón', () => {
    expect(d('dvPrometeEnlace')('Con gusto.', norm)).toBe(false);
    expect(d('dvPrometeEnlace')('Te paso el enlace.', norm)).toBe(true);
  });
  it('la pregunta del cliente por el procedimiento', () => {
    expect(d('dvPreguntaProcedimiento')('quiero comprar un producto', norm)).toBe(false);
    expect(d('dvPreguntaProcedimiento')('¿Cómo hago un pedido?', norm)).toBe(true);
  });
});

describe('dvPreguntaMedioPago', () => {
  const bo = { mercado: 'BO', cobro: { modo: 'real' } };
  it('sin pregunta de pago o sin medio nombrado: null', () => {
    expect(d('dvPreguntaMedioPago')('hola', bo, norm)).toBeNull();
    expect(d('dvPreguntaMedioPago')('¿se puede pagar?', bo, norm)).toBeNull();
  });
  it('solo el medio cargado es «cargado»; cualquier otro, «otro»', () => {
    expect(d('dvPreguntaMedioPago')('¿Puedo pagar con QR?', bo, norm)).toBe('cargado');
    expect(d('dvPreguntaMedioPago')('¿Puedo pagar con tarjeta?', bo, norm)).toBe('otro');
    expect(d('dvPreguntaMedioPago')('¿Puedo pagar con QR o efectivo?', bo, norm)).toBe('otro');
    expect(d('dvPreguntaMedioPago')('¿Puedo pagar con QR?', { mercado: 'BO', cobro: null }, norm)).toBe('otro');
    expect(d('dvPreguntaMedioPago')('¿Se puede pagar por transferencia?', { mercado: 'AR' }, norm)).toBe('cargado');
  });
});

describe('dvRevisar (el texto PULIDO, antes de los montos)', () => {
  it('lo que pasa devuelve vacío', () => { expect(d('dvRevisar')('Con gusto.', { conEnlace: false, norm })).toBe(''); });
  it('descarta por precios, por enlace y por porcentaje, en ese orden', () => {
    expect(d('dvRevisar')('Los precios están al día. Mira el enlace. 5%', { conEnlace: false, norm })).toBe('precios');
    expect(d('dvRevisar')('Mira el enlace. 5%', { conEnlace: false, norm })).toBe('enlace');
    expect(d('dvRevisar')('Mira el enlace. 5%', { conEnlace: true, norm })).toBe('porcentaje');
  });
  it('`conEnlace` solo vale si es EXACTAMENTE true', () => {
    expect(d('dvRevisar')('Mira el enlace.', { conEnlace: 'si', norm })).toBe('enlace');
    expect(d('dvRevisar')('Mira el enlace.', { norm })).toBe('enlace');
  });
  it('parámetros mal formados: error en voz alta', () => {
    expect(() => d('dvRevisar')(undefined, { norm })).toThrow(/texto/);
    expect(() => d('dvRevisar')('x', null)).toThrow(/opciones/);
    expect(() => d('dvRevisar')('x', { conEnlace: true })).toThrow(/norm/);
  });
});

describe('dvCrear: los textos fijos son dato del comercio', () => {
  const frases: Record<string, string> = {
    procedimientoTu: 'Pasos: {ENTREGA}; {PAGO}.', procedimientoUsted: 'Pasos (usted): {ENTREGA}; {PAGO}.',
    procedimientoEntregaAmbosTu: 'ambos', procedimientoEntregaAmbosUsted: 'ambos-u', procedimientoEntregaRetiroTu: 'retiro', procedimientoEntregaRetiroUsted: 'retiro-u',
    procedimientoEntregaEnvioTu: 'envio', procedimientoEntregaEnvioUsted: 'envio-u', procedimientoEntregaOtroTu: 'otro {MODOS}', procedimientoEntregaOtroUsted: 'otro-u {MODOS}',
    procedimientoPagoArgentinaTu: 'pago-ar', procedimientoPagoArgentinaUsted: 'pago-ar-u', procedimientoPagoQrTu: 'pago-qr', procedimientoPagoQrUsted: 'pago-qr-u', procedimientoPagoRecepcionTu: 'pago-rec', procedimientoPagoRecepcionUsted: 'pago-rec-u',
    trasDerivarTu: 'derivado', trasDerivarUsted: 'derivado-u',
  };
  const frase = (k: string, v: Record<string, unknown>): string => D['ctFrase']!(D['ctPlantilla']!(frases, k), v);
  const esEnvio = (m: string): boolean => /envio/.test(norm(m));
  const esRetiro = (m: string): boolean => /retiro/.test(norm(m));
  const dv = d('dvCrear')({ frase, esRetiro, esEnvio, modosPorOmision: () => ['retiro', 'envio'] });
  it('el modo de entrega, el cobro y el trato eligen la frase', () => {
    expect(dv.textoProcedimiento({ base: { tratamiento: 'tu' }, modos: ['retiro'], cobro: { modo: 'real' } })).toBe('Pasos: retiro; pago-qr.');
    expect(dv.textoProcedimiento({ base: { tratamiento: 'usted' }, modos: ['envio'], mercado: 'AR' })).toBe('Pasos (usted): envio-u; pago-ar-u.');
    expect(dv.textoProcedimiento({ modos: ['retiro', 'envio'] })).toBe('Pasos: ambos; pago-rec.');
    expect(dv.textoProcedimiento({ modos: ['x', 'y'] })).toBe('Pasos: otro x o y; pago-rec.');
    expect(dv.textoProcedimiento({})).toBe('Pasos: ambos; pago-rec.');
    expect(dv.textoTrasDerivar({ base: { tratamiento: 'usted' } })).toBe('derivado-u');
    expect(dv.textoTrasDerivar(null)).toBe('derivado');
  });
  it('sin la frase del dato: error en voz alta (nunca un texto en el código)', () => {
    const sin = d('dvCrear')({ frase: (k: string, v: Record<string, unknown>) => D['ctFrase']!(D['ctPlantilla']!({}, k), v), esRetiro, esEnvio, modosPorOmision: () => [] });
    expect(() => sin.textoTrasDerivar({})).toThrow(/trasDerivarTu/);
  });
  it('`d` incompleto: error en voz alta', () => {
    expect(() => d('dvCrear')(null)).toThrow(/falta/);
    expect(() => d('dvCrear')({ frase, esRetiro, esEnvio })).toThrow(/modosPorOmision/);
  });
});

// ── Variantes OPT-IN (18/12/2026, `detectores-de-venta-variantes.js`): archivo aparte, el de siempre no cambia. Datos ficticios. ──
const V = cargarFuente<Record<string, Fn>>(
  [f('src/core/texto/frase.js'), f('src/modulos/venta-digital/carrito.js'), f('src/modulos/venta-digital/detectores-de-venta.js'), f('src/modulos/venta-digital/detectores-de-venta-variantes.js')],
  ['vcNorm', 'dvAfirmaAgregado', 'dvPideDatoProhibido', 'dvAfirmaAgregadoConTilde', 'dvPideDatoProhibidoEncomienda'],
);
describe('dvAfirmaAgregadoConTilde', () => {
  it('«aparte» (adverbio) no es «aparté»', () => {
    expect(V['dvAfirmaAgregadoConTilde']!('Aparte del envío, el total no cambia.', false)).toBe(false);
    expect(V['dvAfirmaAgregadoConTilde']!('Eso va aparte.', false)).toBe(false);
  });
  it('«aparté» (hecho) y los demás verbos sí cuentan', () => {
    expect(V['dvAfirmaAgregadoConTilde']!('Aparté el producto para ti.', false)).toBe(true);
    expect(V['dvAfirmaAgregadoConTilde']!('Agregué el producto.', false)).toBe(true);
    expect(V['dvAfirmaAgregadoConTilde']!('La agrego a tu pedido.', true)).toBe(false);
  });
  it('el de siempre sigue tomando «aparte» por hecho (no cambió)', () => {
    expect(V['dvAfirmaAgregado']!('Aparte del envío, el total no cambia.', false)).toBe(true);
  });
});
describe('dvPideDatoProhibidoEncomienda', () => {
  const pideE = V['dvPideDatoProhibidoEncomienda']!;
  it('hablar de la encomienda y de la localidad no pide un dato prohibido', () => {
    for (const t of ['Enviamos por encomienda a todo el país.', '¿Quieres que te cuente cómo funciona la encomienda?', 'El plazo cambia según tu ciudad y la terminal de buses.', '¿Según tu localidad, cuál flota prefieres?']) {
      expect(pideE(t, V['vcNorm']), t).toBe(false);
    }
  });
  it('sigue rechazando dirección, teléfono, ubicación y transporte pedido', () => {
    for (const t of ['¿Cuál es tu dirección exacta?', 'Pásame tu teléfono, según tu localidad.', '¿Me compartes tu ubicación para la encomienda?', '¿Qué empresa de transporte prefieres?']) {
      expect(pideE(t, V['vcNorm']), t).toBe(true);
    }
  });
  it('el de siempre sigue rechazando «encomienda» y «según tu localidad» (no cambió)', () => {
    expect(V['dvPideDatoProhibido']!('¿Quieres que te cuente cómo funciona la encomienda?', V['vcNorm'])).toBe(true);
    expect(V['dvPideDatoProhibido']!('¿Según tu localidad, cuál flota prefieres?', V['vcNorm'])).toBe(true);
  });
});
