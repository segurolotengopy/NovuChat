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
  qdTextoSeguimiento: (lineas: unknown) => string;
  qdMotivoAviso: (clave: string) => string;
  qdTraeCompra: (n: string, nombraPieza: boolean) => boolean;
  vcNorm: (t: string) => string;
};
const qd = cargarFuente<Qd>(
  [
    'Flujos/src/modulos/venta-digital/carrito.js',
    'Flujos/src/modulos/pedidos/envio.js',
    'Flujos/src/core/conversacion/respuesta-coherente.js',
    'Flujos/src/modulos/pedidos/consultas-del-cliente.js',
  ],
  ['qdPideDescuento', 'qdEsPregunta', 'qdConsulta', 'qdTexto', 'qdTextoSeguimiento', 'qdMotivoAviso', 'qdTraeCompra', 'vcNorm'],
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
