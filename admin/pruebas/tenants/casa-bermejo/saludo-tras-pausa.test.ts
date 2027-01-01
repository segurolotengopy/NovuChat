/**
 * UN SALUDO SUELTO TRAS UNA PAUSA LARGA (conversación real del 31/12/2026). A las 13:10 el cliente preguntó precios; a las 23:16 escribió solo «Hola, buenas noches» y recibió otra vez
 * los precios, y el precio que pidió enseguida salió casi igual. Causa: con la charla ya empezada y el pedido vacío, el saludo iba al MODELO con las últimas 24 h de la charla delante.
 * Ahora lo contesta el código (`atAtajo`), sin modelo. El tema queda en la memoria para la pregunta siguiente. 0 mensajes agregados. Datos ficticios.
 */
import { describe, expect, it } from 'vitest';
import type { ResultadoTurno } from '../../lib/n8n-de-mentira';
import { AHORA, ANA, ARGENTINO, catalogoOk, CATALOGO, crear, hablar, mAudio, mTexto, modelo, type Opciones, panelConQr, textos } from './mundo';
type J = Record<string, unknown>;

const HORA = 60 * 60 * 1000;
const AIRE = { id: 'aire-12', nombre: 'Aire acondicionado TCL 12.000 BTU', descripcion: 'Split frío y calor.', area: 'Aires acondicionados', precio: 3900, moneda: 'BOB', activo: true, precioCentavos: 390000, stock: 5, disponible: true };
const PRECIOS = 'El Aire acondicionado TCL 12.000 BTU está a Bs 3.900.';
const SALUDO = /^¡Hola! Qué gusto que nos escribas otra vez/;
/** La ficha que dejó la charla de hace `horas`: se habló del aire y de su precio, sin pedido. */
const charla = (horas: number, extra: J = {}): J => ({
  ultimoMs: AHORA - horas * HORA, ultimoMensajeMs: AHORA - horas * HORA, saludado: true, turnos: 3, mostrados: ['aire-12'], catalogoOfrecido: true,
  hist: [{ r: 'u', t: '¿Qué precio tienen los aires de 12.000 BTU?', ms: AHORA - horas * HORA }, { r: 'm', t: PRECIOS, ms: AHORA - horas * HORA }], ...extra,
});
function mundo(ficha: J | null, op: Opciones = {}, tel = ANA) {
  const pedidos: J[] = [];
  const m = crear({
    catalogo: catalogoOk({}, [AIRE, ...CATALOGO.filter((c) => c.id === 'llavero-llama').map((c) => ({ ...c, precioCentavos: 3600, stock: 10, disponible: true }))] as never),
    telefonosDePrueba: tel, enlaceCatalogo: 'https://tienda.ejemplo.com/',
    modeloDice: ((ll: { cuerpo?: J }) => { pedidos.push(ll.cuerpo ?? {}); return modelo(PRECIOS); }) as never,
    ...op, base: { textoLibreParaTodos: 'true', tratamiento: 'tu', ...(op.base ?? {}) },
  });
  if (ficha) ((m.sd['casabermejo'] ??= {}) as Record<string, J>)[tel] = ficha;
  return { m, pedidos, ficha: () => (m.sd['casabermejo'] as Record<string, J>)[tel] as J };
}
const dicho = (t: ResultadoTurno): string => textos(t).join('\n');

describe('un saludo suelto tras una pausa larga: saluda y ofrece ayuda, sin repetir los precios', () => {
  it('caso real: «Hola, buenas noches» diez horas después de preguntar precios', () => {
    const { m, pedidos } = mundo(charla(10));
    const t = hablar(m, ANA, mTexto('Hola, buenas noches'));
    expect(dicho(t)).toMatch(SALUDO);
    expect(dicho(t)).not.toMatch(/3\.900|BTU/);
    expect(t.mensajes).toHaveLength(1);
    expect(pedidos).toHaveLength(0);
    expect(JSON.stringify(t.mensajes[0]!.payload)).toContain('https://tienda.ejemplo.com/');   // «Ver catálogo» sigue en el saludo de quien vuelve
  });
  it('el tema se recuerda: la pregunta siguiente llega al modelo con la charla de antes y su respuesta sale una sola vez', () => {
    const { m, pedidos, ficha } = mundo(charla(10));
    const a = hablar(m, ANA, mTexto('Hola, buenas noches'));
    const b = hablar(m, ANA, mTexto('¿Qué precio tiene el de 12.000?'));
    expect(pedidos).toHaveLength(1);
    const antes = JSON.stringify((pedidos[0]!['contents'] as unknown[]).slice(0, -1));
    expect(antes).toContain('aires de [nº] BTU');   // la memoria cambia las cifras largas por «[nº]»
    expect(antes).toContain('está a Bs 3.900.');
    expect(antes).toContain('Hola, buenas noches');
    expect((dicho(a) + dicho(b)).match(/3\.900/g)).toHaveLength(1);
    expect(ficha()['mostrados']).toContain('aire-12');
  });
  it.each(['Hola', 'hola!! 👋', 'Holaaa', 'Buenas', 'Buen día', 'Buenas tardes, ¿cómo están?', 'Hola qué tal', 'Hola amigo'])('«%s» también es un saludo suelto', (s) => {
    const { m, pedidos } = mundo(charla(10));
    expect(dicho(hablar(m, ANA, mTexto(s)))).toMatch(SALUDO);
    expect(pedidos).toHaveLength(0);
  });
  it('en una nota de voz, y desde Argentina, igual', () => {
    const v = mundo(charla(10), { medio: { transcripcion: 'Hola, buenas noches.' } });
    expect(dicho(hablar(v.m, ANA, mAudio()))).toMatch(SALUDO);
    const ar = mundo(charla(10), { catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [{ ...AIRE, moneda: 'ARS' }] as never) }, ARGENTINO);
    const t = hablar(ar.m, ARGENTINO, mTexto('Hola, buenas noches'));
    expect(dicho(t)).toMatch(SALUDO);
    expect(dicho(t)).not.toMatch(/\bBs\b|3\.900/);
    expect(JSON.stringify(t.mensajes[0]!.payload)).toContain('https://tienda.ejemplo.com/?pais=ar');
    expect(ar.pedidos).toHaveLength(0);
  });
  it('con trato de usted, el texto trata de usted', () => {
    const { m } = mundo(charla(10), { base: { tratamiento: 'usted' } });
    expect(dicho(hablar(m, ANA, mTexto('Hola, buenas noches')))).toMatch(/Cuénteme en qué le puedo ayudar/);
  });
});

describe('NEGADO: todo lo demás sigue como estaba', () => {
  const alModelo = (ficha: J | null, texto: string, op: Opciones = {}): string => {
    const { m, pedidos } = mundo(ficha, op);
    const t = hablar(m, ANA, mTexto(texto));
    expect(pedidos, texto).toHaveLength(1);
    expect(dicho(t)).not.toMatch(SALUDO);
    return dicho(t);
  };
  it.each(['Hola, ¿qué precio tiene el aire de 12.000?', 'Buenas noches, sigue disponible?', 'Hola, el de 12.000', 'tardes', 'noches', 'sí', 'como estan de precio'])('un saludo con algo más, o una palabra suelta que no saluda: «%s»', (s) => {
    alModelo(charla(10), s);
  });
  it('sin pausa (hace 20 minutos) el saludo sigue por el modelo', () => { alModelo(charla(1 / 3), 'Hola'); });
  it('saludo repetido: el primero tras la pausa lo contesta el código; el segundo, seguido, va al modelo con el saludo ya en la memoria', () => {
    const { m, pedidos } = mundo(charla(10));
    expect(dicho(hablar(m, ANA, mTexto('Hola')))).toMatch(SALUDO);
    expect(dicho(hablar(m, ANA, mTexto('Buenas noches')))).not.toMatch(SALUDO);
    expect(pedidos).toHaveLength(1);
    expect(JSON.stringify(pedidos[0]!['contents'])).toContain('otra vez');
  });
  it('la primera vez que escribe recibe la bienvenida de siempre', () => { expect(alModelo(null, 'Hola')).toMatch(/asistente virtual/); });
  it('una ficha que nunca recibió la presentación la recibe', () => { expect(alModelo(charla(10, { saludado: false }), 'Hola')).toMatch(/asistente virtual/); });
  it('sin charla en las últimas 24 h no hay nada que repetir', () => { alModelo(charla(10, { hist: [] }), 'Hola'); alModelo(charla(30), 'Hola'); });
  it('con piezas en el pedido', () => { alModelo(charla(10, { carrito: [{ id: 'aire-12', cantidad: 1, detalle: '' }] }), 'Hola'); });
  it('con un QR abierto', () => { alModelo(charla(10, { carrito: [{ id: 'aire-12', cantidad: 1, detalle: '' }] }), 'Hola', { panel: panelConQr(3900) }); });
  it('con un QR ya emitido en la ficha', () => { alModelo(charla(10, { qrCarrito: [{ id: 'aire-12', cantidad: 1, detalle: '', precioCentavos: 390000 }] }), 'Hola'); });
  it('con el pedido de Argentina anotado', () => { alModelo(charla(10, { aliasEstado: 'pedido', aliasPedidoId: 'wa_BM1' }), 'Hola'); });
  it('con un dato que el asistente pidió y espera', () => { alModelo(charla(10, { pide: ['ciudad'] }), 'Hola'); });
  // «Hola» a secas con el comprobante en revisión ya pasa con recepción antes (`crVuelveAEscribir`); «hola qué tal» no entra ahí.
  it('con un comprobante en revisión', () => { alModelo(charla(2, { comprobanteMs: AHORA - 2 * HORA }), 'hola qué tal'); });
  it('con un comprobante que no coincidió y sigue con recepción', () => { alModelo(charla(2, { avisoNoCuadraMs: AHORA - 2 * HORA }), 'hola qué tal'); });
  it('a la hora y media de pasar con recepción; vencida la ventana de 2 h, el saludo vuelve a contestarlo el código', () => {
    alModelo(charla(1.5, { derivadoMs: AHORA - 1.5 * HORA }), 'Hola, buenas noches');
    const { m, pedidos } = mundo(charla(2.5, { derivadoMs: AHORA - 2.5 * HORA }));
    expect(dicho(hablar(m, ANA, mTexto('Hola, buenas noches')))).toMatch(SALUDO);
    expect(pedidos).toHaveLength(0);
  });
  it('con una persona a cargo (Tomar) el asistente calla', () => {
    const { m, pedidos } = mundo(charla(10), { ingesta: { atencion: { estado: 'bloqueado', avisarRecepcion: '' } } });
    const t = hablar(m, ANA, mTexto('Hola, buenas noches'));
    expect(t.mensajes).toHaveLength(0);
    expect(t.avisos).toHaveLength(0);
    expect(pedidos).toHaveLength(0);
  });
  it('con un saludo que llega desde un anuncio', () => {
    const { m, pedidos } = mundo(charla(10));
    const t = hablar(m, ANA, { ...mTexto('Hola'), referral: { source_id: '120000000000001', headline: 'Aires', body: 'Aires split' } } as never);
    expect(pedidos).toHaveLength(1);
    expect(dicho(t)).not.toMatch(SALUDO);
  });
});
