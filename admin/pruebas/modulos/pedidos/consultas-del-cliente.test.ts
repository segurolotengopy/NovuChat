/**
 * Consultas del cliente (`Flujos/src/modulos/pedidos/consultas-del-cliente.js`, prefijo `qd`): pieza común y pura.
 * Pruebas NEGADAS: ninguna de estas frases debe reconocerse como consulta (un falso positivo interrumpe una venta).
 * Frases inventadas con la forma de las reales de la auditoría; ningún nombre ni teléfono de cliente.
 */
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';

type Qd = {
  qdPideDescuento: (n: string) => boolean;
  qdEsPregunta: (crudo: string, n: string) => boolean;
  qdConsulta: (n: string, crudo: string, hayPedido: boolean) => string;
  qdTexto: (clave: string, base: unknown) => string;
  qdSinPreguntaFinal: (texto: unknown) => string;
  qdTextoSeguimiento: (lineas: unknown) => string;
  qdMotivoAviso: (clave: string) => string;
  qdTraeCompra: (n: string, nombraPieza: boolean) => boolean;
  qdPreguntaPago: (n: string) => boolean;
  qdContesta: (clave: string, texto: string) => boolean;
  qdTextoPago: (medio: string, usted: boolean) => string;
  vcNorm: (t: string) => string;
};
const qd = cargarFuente<Qd>(
  [
    'Flujos/src/modulos/venta-digital/carrito.js',
    'Flujos/src/modulos/pedidos/envio.js',
    'Flujos/src/core/conversacion/respuesta-coherente.js',
    'Flujos/src/modulos/pedidos/consultas-del-cliente.js',
  ],
  ['qdPideDescuento', 'qdEsPregunta', 'qdConsulta', 'qdTexto', 'qdSinPreguntaFinal', 'qdTextoSeguimiento', 'qdMotivoAviso', 'qdTraeCompra', 'qdPreguntaPago', 'qdTextoPago', 'vcNorm', 'qdContesta'],
);
const c = (t: string, hay = false) => qd.qdConsulta(qd.vcNorm(t), t, hay);

describe('qdConsulta: se reconoce', () => {
  it('envíos: las frases de la auditoría', () => {
    for (const t of [
      '¿realizan envíos?',
      'Realizan envíos?',
      'Hacen envíos a Potosí?',
      '¿Hacen envíos a Buenos Aires?',
      'por cuál empresa realizan envíos?',
      'cómo es la venta para envío a Buenos Aires',
      'hola, ¿hacen envíos a todo el país?',
      '¿cuánto cuesta el envío?',
    ]) expect(c(t), t).toBe('envios');
  });
  it('confianza', () => {
    for (const t of ['¿es seguro que me va a llegar?', '¿son confiables?', '¿tiene garantía?', 'Tienen garantía los parlantes?']) {
      expect(c(t), t).toBe('confianza');
    }
  });
  it('estado del pedido', () => {
    expect(c('¿Cómo va mi pedido?')).toBe('seguimiento');
    expect(c('¿Dónde está mi pedido?')).toBe('seguimiento');
  });
});

describe('qdConsulta: negada (no se reconoce)', () => {
  it('verbos de envío que no son una pregunta de envío', () => {
    for (const t of ['quiero envío', 'te envío mis datos', '¿envío el comprobante aquí?', 'envío la captura del pago', '¿te envío mi ubicación?', 'ya te envié mi nombre']) {
      expect(c(t), t).toBe('');
    }
  });
  it('un reclamo no es una consulta de confianza', () => {
    for (const t of ['me llegó roto, quiero la garantía', 'el aire llegó fallado, ¿tiene garantía?', 'lo compré y no prende, ¿tiene garantía?']) {
      expect(c(t), t).toBe('');
    }
  });
  it('la leyenda del sitio y los mensajes sin pregunta', () => {
    expect(c('El precio final y el envío se confirman por WhatsApp')).toBe('');
    expect(c('Hola, quiero comprar estos productos: 1 x Parlante. El precio final y el envío se confirman por WhatsApp.')).toBe('');
    for (const t of ['quiero 2 aires', 'hola', 'gracias', 'tv 55', 'Santa Cruz, calle 12', '']) expect(c(t), t).toBe('');
  });
  it('«¿cuándo llega mi pedido?» queda como está (límite declarado)', () => {
    expect(c('¿cuándo llega mi pedido?')).toBe('');
  });
  it('«salió» solo es seguimiento con un pedido previo', () => {
    expect(c('salió')).toBe('');
    expect(c('salió', true)).toBe('seguimiento');
  });
  it('un texto largo no se reconoce', () => {
    expect(c('¿hacen envíos? ' + 'x'.repeat(220))).toBe('');
  });
});

describe('qdPideDescuento y qdEsPregunta', () => {
  it('descuento', () => {
    expect(qd.qdPideDescuento('me hace un descuento')).toBe(true);
    expect(qd.qdPideDescuento('mejor precio')).toBe(true);
    expect(qd.qdPideDescuento('cuanto cuesta')).toBe(false);
    expect(qd.qdPideDescuento('')).toBe(false);
  });
  it('pregunta por signo o por inicio interrogativo tras un saludo', () => {
    expect(qd.qdEsPregunta('¿hola?', 'hola')).toBe(true);
    expect(qd.qdEsPregunta('hola cuanto cuesta', 'hola cuanto cuesta')).toBe(true);
    expect(qd.qdEsPregunta('quiero envio', 'quiero envio')).toBe(false);
    expect(qd.qdEsPregunta(undefined as unknown as string, undefined as unknown as string)).toBe(false);
  });
});

describe('qdTexto, qdTextoSeguimiento y qdMotivoAviso', () => {
  it('qdTexto lee el dato del comercio y devuelve vacío si falta, está vacío o es un marcador', () => {
    expect(qd.qdTexto('envios', { textoEnvios: ' Enviamos a todo el país. ' })).toBe('Enviamos a todo el país.');
    expect(qd.qdTexto('confianza', { textoConfianza: 'Tienda con garantía.' })).toBe('Tienda con garantía.');
    expect(qd.qdTexto('envios', { textoEnvios: '' })).toBe('');
    expect(qd.qdTexto('envios', { textoEnvios: 'REEMPLAZAR_texto' })).toBe('');
    expect(qd.qdTexto('envios', {})).toBe('');
    expect(qd.qdTexto('envios', null)).toBe('');
    expect(qd.qdTexto('confianza', { textoEnvios: 'otro campo' })).toBe('');
    expect(qd.qdTexto('otra', { textoEnvios: 'x' })).toBe('');
    expect(qd.qdTexto('envios', { textoEnvios: 'a'.repeat(900) }).length).toBe(600);
    expect(qd.qdTexto('envios', { textoEnvios: 12 })).toBe('');
  });
  it('qdTexto: el dato que termina en una pregunta sale sin ella (la invitación la pone el código detrás; conversación real del 20/12/2026)', () => {
    expect(qd.qdTexto('envios', { textoEnvios: 'Enviamos a todo el país. ¿Qué te interesa?' })).toBe('Enviamos a todo el país.');
    expect(qd.qdTexto('confianza', { textoConfianza: 'Tienda con garantía 😊 ¿Te ayudo con algo?' })).toBe('Tienda con garantía 😊');
    expect(qd.qdTexto('envios', { textoEnvios: '¿Hacen envíos? Sí, a todo el país.' })).toBe('¿Hacen envíos? Sí, a todo el país.');
  });
  it('qdTextoSeguimiento arma el resumen del carrito y no inventa estado', () => {
    const t = qd.qdTextoSeguimiento([{ id: 'a1', nombre: 'Parlante Zeta', cantidad: 2, precioCentavos: 15000 }]);
    expect(t.startsWith('Tu último pedido por este chat:\n\n')).toBe(true);
    expect(t).toContain('Parlante Zeta');
    expect(t).toContain('Total');
    expect(/acreditad|te aviso|te llamamos/i.test(t)).toBe(false);
    expect(qd.qdTextoSeguimiento([])).toBe('');
    expect(qd.qdTextoSeguimiento(null)).toBe('');
  });
  it('qdMotivoAviso solo para seguimiento', () => {
    expect(qd.qdMotivoAviso('seguimiento')).toContain('estado de su pedido');
    for (const k of ['envios', 'confianza', '', 'x']) expect(qd.qdMotivoAviso(k)).toBe('');
  });
});

describe('qdConsulta: confianza y plazo (revisión del 15/12/2026)', () => {
  it('«¿cómo funciona la garantía?» y «¿es seguro que me va a llegar?» son confianza', () => {
    for (const f of ['¿cómo funciona la garantía?', '¿es seguro que me va a llegar?']) expect(c(f), f).toBe('confianza');
  });
  it('negada: preguntar el plazo no es confianza', () => {
    for (const f of ['¿cuándo me llega?', '¿me llega hoy?', '¿en cuántos días me llega?', '¿a qué hora me llega el parlante?']) expect(c(f), f).not.toBe('confianza');
  });
});

describe('21/12/2026: la pregunta por la garantía con error de tipeo y el verbo en medio (caso de Silvana del 20/12)', () => {
  it('se reconoce como confianza: tipeo de la palabra y/o verbo en medio, con o sin «?» (también si llega en otra línea)', () => {
    for (const f of ['Estos productos tienen garantiaM', 'Estos productos tienen garantiaM\n?', 'Estos productos tienen garantía', 'la tele tiene garantía', 'vienen con garantía?', 'incluye garantía', 'cuentan con garantias', 'estos tienen garantia?', 'tienen garntia', 'tienen grantia', 'tienen garanti']) expect(c(f), f).toBe('confianza');
  });
  it('NEGADO: un reclamo con la palabra garantía no es confianza', () => {
    for (const f of ['compré la tele y no funciona, tiene garantía', 'el aire llegó roto, viene con garantía', 'recibí la billetera con falla, incluye garantía']) expect(c(f), f).not.toBe('confianza');
  });
  it('NEGADO: palabras que solo se parecen a «garantía» no la son', () => {
    for (const f of ['Garantizado que llego', 'estos productos tienen garantizado el envío', 'los productos tienen grandes descuentos', 'los productos tienen gracias']) expect(c(f), f).not.toBe('confianza');
    expect(c('Garantizado que llego')).toBe('');
  });
  it('NEGADO: nombrar la garantía sin preguntar y sin verbo («qué bueno la garantía») no interrumpe', () => {
    expect(c('la garantía me da igual')).toBe('');
  });
  it('revisión del PR #1400: «garnatia», «hay garantía», la palabra sola y «cuánto dura» también son confianza', () => {
    for (const f of ['tienen garnatia', 'hay garantia', 'Hay garantía?', 'garantía', 'Garantia', 'y la garantía', 'la garantia cuanto dura', '¿cuánto dura la garantía?', 'cuanto tiempo dura la garantia', 'de cuánto es la garantía']) expect(c(f), f).toBe('confianza');
  });
  it('NEGADO (revisión del PR #1400): la palabra sola dentro de otra frase, un reclamo o una palabra parecida no son confianza', () => {
    for (const f of ['gracias', 'garantizado', 'la garantía me da igual', 'hay garantía? se me rompió', 'la garantía no funciona, cuánto dura la garantía', 'tienen grandes descuentos']) expect(c(f), f).not.toBe('confianza');
  });
});

describe('compuerta del 15/12/2026: fotos y compras en el mismo mensaje', () => {
  it('negada: pedir una foto, el catálogo o la lista no es envío ni confianza', () => {
    for (const f of ['¿me pueden enviar fotos de la billetera?', '¿me llega la foto?', '¿me pueden enviar el catálogo?', '¿me va a llegar la lista?']) expect(c(f), f).toBe('');
  });
  it('«¿pueden enviar a Tarija?» sigue siendo envío', () => expect(c('¿pueden enviar a Tarija?')).toBe('envios'));
  it('qdTraeCompra reconoce la compra y el precio de una pieza; negada: «quiero saber si…»', () => {
    const t = (f: string, p = false): boolean => qd.qdTraeCompra(qd.vcNorm(f), p);
    expect(t('quiero una billetera, ¿hacen envíos a Tarija?')).toBe(true);
    expect(t('¿Tienen garantía las billeteras? quiero 2')).toBe(true);
    for (const f of ['quiero saber si hacen envíos', '¿puedo comprar con confianza?', '¿hacen envíos a Tarija?', '¿tienen garantía?', '¿cuánto cuesta el envío?']) expect(t(f), f).toBe(false);
    for (const f of ['la billetera, ¿hacen envíos?', '¿la billetera tiene garantía?']) expect(t(f, true), f).toBe(true);
  });
});

describe('16/12/2026: errores de tipeo y la pregunta del pago', () => {
  it('con errores de tipeo se reconoce la misma consulta', () => {
    for (const t of ['Asén envío a bueno aire', 'hasen embios?', 'acen envios a Salta', 'realisan enbios']) expect(c(t), t).toBe('envios');
    expect(c('tinen garantisa?')).toBe('confianza');
  });
  it('NIEGA: elegir el envío no es una consulta', () => {
    for (const t of ['envío a Buenos Aires', 'embio', 'Envío', 'envíenlo a Salta']) expect(c(t), t).toBe('');
  });
  it('la pregunta por el pago', () => {
    for (const t of ['Como es el tema del pago?', 'cómo se paga', 'cómo pago?', 'formas de pago', '¿qué medios de pago tienen?', 'aceptan transferencia?', '¿a qué cuenta pago?', 'puedo pagar por QR?']) expect(qd.qdPreguntaPago(qd.vcNorm(t)), t).toBe(true);
  });
  it('NIEGA: pagar, avisar que pagó, un reclamo o un dato no son esa pregunta', () => {
    for (const t of ['ok, que me mandes el qr para pagar', 'quiero que me pases el qr para pagar', 'que me pases el qr y pago', 'quiero pagar', 'pagar', 'ya pagué, ¿cómo sigo?', 'ya hice el pago', 'te mando el comprobante del pago', 'cómo me hacen la factura del pago', 'Ana Pérez 4412345', 'Cochabamba', '']) expect(qd.qdPreguntaPago(qd.vcNorm(t)), t).toBe(false);
  });
  it('el texto del pago: nunca afirma un pago, ni da un alias; tú y usted', () => {
    for (const m of ['transferencia', 'qr', '']) for (const u of [true, false]) {
      const x = qd.qdTextoPago(m, u);
      expect(x).toMatch(/^El pago /);
      expect(x).not.toMatch(/acreditad|verificad|recibimos|alias/i);
      expect(/\b(su|le)\b/.test(x)).toBe(u);
    }
  });
});

describe('qdSinPreguntaFinal: el dato del comercio antepuesto no cierra con su propia pregunta', () => {
  const f = (t: unknown): string => qd.qdSinPreguntaFinal(t);
  it('AFIRMADA: se quita la pregunta (o las preguntas) que cierran el texto cuando son una oración propia', () => {
    expect(f('Enviamos a todo el país. ¿Qué te interesa?')).toBe('Enviamos a todo el país.');
    expect(f('¡Sí, enviamos a todo el país! 🚚 Despachamos por flota. El costo depende del destino. ¿Qué producto te interesa?')).toBe('¡Sí, enviamos a todo el país! 🚚 Despachamos por flota. El costo depende del destino.');
    expect(f('¡Sí, enviamos! 🚚 ¿Qué buscas?')).toBe('¡Sí, enviamos! 🚚');   // un emoji cierra la oración anterior
    expect(f('Enviamos. ¿Te interesa? 😊')).toBe('Enviamos.');   // el emoji detrás de la pregunta se va con ella
    expect(f('Enviamos a todo el país.\n\n¿Qué buscas?')).toBe('Enviamos a todo el país.');
    expect(f('Enviamos a todo el país\n¿Qué buscas?')).toBe('Enviamos a todo el país');   // un salto de línea también separa
    expect(f('Enviamos. ¿Te interesa? ¿Quieres ver el catálogo?')).toBe('Enviamos.');
    expect(f('  Enviamos. ¿Qué buscas?  ')).toBe('Enviamos.');
  });
  it('NEGADA: sin pregunta al final, con la pregunta en medio o pegada a la oración anterior, el texto queda igual', () => {
    for (const t of ['Enviamos a todo el país.', '¿Hacen envíos? Sí, a todo el país.', 'Enviamos a todo el país, ¿verdad?', 'Enviamos a todo el país y ¿qué buscas?', 'Enviamos. Te interesa?', 'Hola 😊']) expect(f(t), t).toBe(t);
  });
  it('NEGADA: un texto que es solo preguntas va entero (nunca queda vacío) y lo que no es texto da vacío', () => {
    expect(f('¿Hacen envíos?')).toBe('¿Hacen envíos?');
    expect(f('¿Te interesa? ¿Quieres verlo?')).toBe('¿Te interesa? ¿Quieres verlo?');
    expect(f('')).toBe('');
    expect(f(null)).toBe('');
    expect(f(undefined)).toBe('');
  });
});

describe('qdContesta de confianza (revisión del PR #1431): «seguro» suelto no contesta', () => {
  for (const f of ['Es una compra segura, con garantía.', 'Es totalmente seguro comprar aquí.', 'Somos importadores.', 'Puedes confiar en nosotros.']) {
    it(`AFIRMADA: «${f}»`, () => expect(qd.qdContesta('confianza', f)).toBe(true));
  }
  for (const f of ['Seguro te va a gustar.', 'Es seguro que te va a encantar.', 'La billetera es de cuero, seguro la quieres.']) {
    it(`NEGADA: «${f}»`, () => expect(qd.qdContesta('confianza', f)).toBe(false));
  }
});
