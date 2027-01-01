/**
 * WALISUMA · EL MODELO NO CONTESTA Y EL CLIENTE SOLO SALUDA (01/01/2027): recibe por código la bienvenida del comercio, en UN mensaje, sin pase ni aviso. Antes recibía «Tuvimos un inconveniente…» y se avisaba a la encargada.
 * Todo lo demás (un saludo con pregunta, o con un pedido, un cobro o un comprobante en curso) sigue pasando con la encargada. Corre el JSON versionado. Teléfonos ficticios.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { AHORA, ANA, CARPETA, crear, ENTREGA, hablar, mAudio, modelo, mTexto, panelConQr, panelOk, textos, type Opciones } from './mundo';

const TEXTOS = (JSON.parse(readFileSync(join(CARPETA, '../../../admin/scripts/datos/walisuma/config-base.json'), 'utf8')) as { textos: Record<string, string> }).textos;
const SALUDO = TEXTOS['saludo']!.replace('{NEGOCIO}', 'Tienda de prueba');
const PREGUNTA = TEXTOS['modeloSinRedaccion']!;
const http = (c: string): J => ({ error: { message: `Request failed with status code ${c}`, httpCode: c } });
const FALLAS: [string, J][] = [['HTTP 500', http('500')], ['HTTP 429', http('429')], ['HTTP 529', { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }], ['cuerpo vacío', {}], ['sin contenido', { type: 'message', stop_reason: 'end_turn', content: [] }]];
type Turno = ReturnType<typeof hablar>;

const bienvenida = (t: Turno, conSaludo = true): void => {
  expect(t.mensajes, textos(t).join(' | ')).toHaveLength(1);
  expect(textos(t)[0]).toBe(conSaludo ? `${SALUDO}\n\n${PREGUNTA}` : PREGUNTA);
  expect(t.avisos).toHaveLength(0);
  expect(JSON.stringify(t.mensajes[0]!.payload)).not.toMatch(/wa\.me/);
};
const pase = (t: Turno): void => {
  expect(t.mensajes, textos(t).join(' | ')).toHaveLength(1);
  expect(textos(t)[0]).toMatch(/Tuvimos un inconveniente/);
  expect(JSON.stringify(t.mensajes[0]!.payload)).toMatch(/wa\.me/);
  expect(t.avisos).toHaveLength(1);
};
/** El mundo con el modelo caído y, si se pide, una ficha ya empezada. */
const caido = (ficha?: J, o: Opciones = {}) => {
  const m = crear({ modeloDice: 'cae', ...o });
  if (ficha) m.sd['walisuma'] = { [ANA]: { v: 2, ultimoMs: AHORA - 60_000, turnos: 2, saludado: true, ...ficha } };
  return m;
};

describe('AFIRMADA: un saludo solo recibe la bienvenida, sin pase ni aviso', () => {
  for (const [nombre, cuerpo] of FALLAS) it(`${nombre}`, () => bienvenida(hablar(crear({ modeloAnthropic: () => cuerpo }), ANA, mTexto('Hola'))));
  for (const s of ['¡Buenas tardes!', 'hola buen día 👋', 'Buenas, ¿qué tal?']) it(`«${s}»`, () => bienvenida(hablar(caido(), ANA, mTexto(s))));
  it('una nota de voz que solo saluda', () => bienvenida(hablar(caido(undefined, { medio: { transcripcion: 'Hola, buenos días' } }), ANA, mAudio())));
  it('con el catálogo de la consola, el mismo mensaje lleva «Ver catálogo»', () => {
    const t = hablar(caido(undefined, { panel: panelOk({ catalogoWeb: { activo: true, enlace: 'https://catalogo.ejemplo.test/tienda' } }) }), ANA, mTexto('Hola'));
    expect(t.mensajes).toHaveLength(1);
    expect(t.avisos).toHaveLength(0);
    expect(JSON.stringify(t.mensajes[0]!.payload)).toContain('https://catalogo.ejemplo.test/tienda');
  });
  it('varias fallas seguidas: la presentación sale una vez; la pregunta posterior pasa con la encargada', () => {
    const m = caido();
    bienvenida(hablar(m, ANA, mTexto('Hola')));
    bienvenida(hablar(m, ANA, mTexto('Buenas')), false);
    pase(hablar(m, ANA, mTexto('¿Tienen mantas grandes?')));
  });
  it('no deja estado: con el modelo sano, el turno siguiente responde el modelo', () => {
    let falla = true;
    const m = crear({ modeloDice: () => (falla ? '' : modelo('Con gusto, ¿cuál de nuestras billeteras le interesa?')) });
    bienvenida(hablar(m, ANA, mTexto('Hola')));
    falla = false;
    expect(textos(hablar(m, ANA, mTexto('Quiero ver las billeteras')))[0]).toMatch(/billeteras le interesa/);
  });
});

describe('NEGADA: lo demás pasa con la encargada (aviso y botón)', () => {
  for (const s of ['Hola, ¿tienen mantas?', 'Hola quiero comprar', 'Buenas, necesito ayuda', 'ok', 'Hola Hola no me llegó']) it(`«${s}»`, () => pase(hablar(caido(), ANA, mTexto(s))));
  const linea = { id: 'billetera-cuero', cantidad: 1, detalle: '' };
  const EN_CURSO: [string, J, Opciones?][] = [
    ['carrito', { carrito: [linea] }],
    ['entrega empezada', { entrega: { ...ENTREGA } }],
    ['QR abierto según la ficha', { qrHastaMs: AHORA + 600_000, qrCarrito: [{ ...linea, precioCentavos: 45000 }] }],
    ['QR abierto según el servidor', {}, { panel: panelConQr(450) }],
    ['comprobante reciente', { comprobanteMs: AHORA - 3_600_000 }],
    ['factura pedida', { ultimoPedido: { codigo: 'WAL-261005-001', ref: 'r1', ms: AHORA - 3_600_000, factura: 'pedida' } }],
  ];
  for (const [nombre, ficha, o] of EN_CURSO) it(`«Hola» con ${nombre}`, () => pase(hablar(caido(ficha, o), ANA, mTexto('Hola'))));
  it('contraprueba: la misma ficha sin nada en curso (un comprobante de hace dos días) recibe la bienvenida', () => bienvenida(hablar(caido({ comprobanteMs: AHORA - 47 * 3_600_000 }), ANA, mTexto('Hola')), false));
});
