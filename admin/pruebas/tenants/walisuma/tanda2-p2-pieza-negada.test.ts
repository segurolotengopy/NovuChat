/**
 * WALISUMA, TANDA 2, P2 (19/12/2026): el modelo niega una pieza que SÍ existe en el catálogo vivo (caso real: Collar Colorido Bordado Mostacillas, Bs 370,
 * que dio como no disponible). Decisión de Andres (opción a): el código lista la pieza con su precio VIVO y el turno pasa a recepción, en el MISMO mensaje
 * (0 mensajes agregados) con UN aviso `consulta_sin_dato` (guarda de 30 minutos). Todo va por DATO de Walisuma: `redaccion.piezaNegada`,
 * `redaccion.negativaSinRespaldo.formasAdicionales` («no disponemos») y `textos.piezaNegadaIntro`. Se prueba NEGANDO.
 */
import { describe, expect, it } from 'vitest';
import { ANA, BETO, crear, hablar, modelo, mTexto, panelOk, textos } from './mundo';

const COLLAR = { id: 'collar-colorido', nombre: 'Collar Colorido Bordado Mostacillas', descripcion: 'Collar bordado a mano.', area: 'Accesorios · Collares', precio: 370, moneda: 'BOB', activo: true };
const CHAL = { id: 'chal-alpaca', nombre: 'Chal de alpaca', descripcion: 'Chal tejido.', area: 'Accesorios · Chales', precio: 520, moneda: 'BOB', activo: true };
const panel = (precio = 370) => panelOk({ catalogo: [{ ...COLLAR, precio }, { ...CHAL }], catalogoWeb: { activo: true, derivar: false, enlace: 'https://catalogo.example.com/walisuma' } });
const cuerpo = (t: ReturnType<typeof hablar>) => textos(t).join(' ');
const conBoton = (t: ReturnType<typeof hablar>) => JSON.stringify(t.mensajes[0]?.payload ?? {}).includes('wa.me');
const FRASE = /nuestra encargada puede precisar ese detalle/i;
const INTRO = /Sí, la tenemos en nuestro catálogo:/;
const RED = (extra: Record<string, unknown> = {}) => ({ redaccion: JSON.stringify({ maximo: 700, maxOraciones: 4, piezasQueParecenPago: ['billetera'], negativaSinRespaldo: { respaldos: [] }, ...extra }) });
const turno = (texto: string, cliente: string, op: { base?: Record<string, unknown>; extra?: Record<string, unknown>; p?: ReturnType<typeof panel> } = {}) =>
  hablar(crear({ panel: op.p ?? panel(), modeloDice: modelo(texto, op.extra ?? {}), ...(op.base ? { base: op.base } : {}) }), ANA, mTexto(cliente));

describe('Walisuma: la pieza que el modelo negó y existe se lista con su precio y pasa con recepción', () => {
  it('CASO REAL: «No disponemos del Collar 2.» → la pieza de Bs 370 (precio del panel), la frase, el botón y UN aviso; un solo mensaje', () => {
    const t = turno('No disponemos del Collar 2.', '¿Tienen el Collar 2?');
    expect(t.mensajes).toHaveLength(1);
    expect(cuerpo(t)).toMatch(INTRO);
    expect(cuerpo(t)).toMatch(/Collar Colorido Bordado Mostacillas: Bs 370/);
    expect(cuerpo(t)).toMatch(FRASE);
    expect(cuerpo(t)).not.toMatch(/No disponemos/);
    expect(conBoton(t)).toBe(true);
    expect(t.avisos).toHaveLength(1);
    expect(JSON.stringify(t.avisos[0]?.payload)).toMatch(/consulta que el asistente no pudo confirmar/);
  });
  it('el precio es el VIVO: si el panel cambia, cambia lo que se lista', () => {
    const t = turno('No disponemos del Collar 2.', '¿Tienen el Collar 2?', { p: panel(395) });
    expect(cuerpo(t)).toMatch(/Mostacillas: Bs 395/);
    expect(cuerpo(t)).not.toMatch(/Bs 370/);
  });
  it('con «no tenemos» (forma de siempre) también lista la pieza que existe', () => {
    const t = turno('Lamentablemente no tenemos ese collar.', '¿Tienen el Collar 2?');
    expect(cuerpo(t)).toMatch(INTRO);
    expect(cuerpo(t)).toMatch(/Bs 370/);
    expect(t.avisos).toHaveLength(1);
  });
  it('lo que queda del texto del modelo se conserva', () => {
    const t = turno('El chal es de alpaca. No disponemos del Collar 2.', '¿Tienen el Collar 2? ¿El chal es de alpaca?');
    expect(cuerpo(t)).toMatch(/El chal es de alpaca/);
    expect(cuerpo(t)).toMatch(/Bs 370/);
    expect(t.avisos).toHaveLength(1);
  });
  it('un segundo pedido en menos de 30 minutos queda como repetido: sigue el botón, 0 avisos nuevos', () => {
    const m = crear({ panel: panel(), modeloDice: modelo('No disponemos del Collar 2.') });
    expect(hablar(m, ANA, mTexto('¿Tienen el Collar 2?')).avisos).toHaveLength(1);
    const t2 = hablar(m, ANA, mTexto('¿Y el Collar 2, seguro?'));
    expect(conBoton(t2)).toBe(true);
    expect(t2.avisos).toHaveLength(0);
  });
  it('el aviso de un cliente no frena el de otro', () => {
    const m = crear({ panel: panel(), modeloDice: modelo('No disponemos del Collar 2.') });
    expect(hablar(m, ANA, mTexto('¿Tienen el Collar 2?')).avisos).toHaveLength(1);
    expect(hablar(m, BETO, mTexto('¿Tienen el Collar 2?')).avisos).toHaveLength(1);
  });
});

describe('NEGADO: lo que no es una pieza negada no se toca', () => {
  it('si el modelo AFIRMA la pieza, sale intacto: sin lista, sin botón y 0 avisos', () => {
    const t = turno('Sí, tenemos el Collar Colorido Bordado Mostacillas a Bs 370.', '¿Tienen el Collar 2?');
    expect(cuerpo(t)).toMatch(/Sí, tenemos el Collar/);
    expect(cuerpo(t)).not.toMatch(INTRO);
    expect(cuerpo(t)).not.toMatch(FRASE);
    expect(t.avisos).toHaveLength(0);
  });
  it('«abrigos» (un tipo que el catálogo no tiene) va a `fuera_de_catalogo`, sin lista de piezas', () => {
    const t = turno('No disponemos de abrigos. Tenemos chales de alpaca.', '¿Tienen abrigos?', { extra: { productoBuscado: 'abrigos' } });
    expect(cuerpo(t)).not.toMatch(INTRO);
    expect(cuerpo(t)).toMatch(/ayudarle a buscarlo/);
    expect(t.avisos).toHaveLength(1);
    expect(JSON.stringify(t.avisos[0]?.payload)).toMatch(/no está en el catálogo|fuera_de_catalogo/);
  });
  it('«No hay problema» no cuenta como negativa de la pieza', () => {
    const t = turno('No hay problema, con gusto le ayudo con el Collar 2.', '¿Tienen el Collar 2?');
    expect(cuerpo(t)).toMatch(/No hay problema/);
    expect(cuerpo(t)).not.toMatch(INTRO);
    expect(t.avisos).toHaveLength(0);
  });
  it('si el cliente no nombró ninguna pieza del catálogo, «no tenemos ese modelo» no lista nada', () => {
    const t = turno('No tenemos ese modelo.', '¿Tienen el sombrero rojo?');
    expect(cuerpo(t)).not.toMatch(INTRO);
    expect(t.avisos).toHaveLength(0);
  });
  it('una pregunta del modelo no cuenta', () => {
    const t = turno('¿No disponemos del Collar 2? ¿Cuál le interesa?', '¿Tienen el Collar 2?');
    expect(cuerpo(t)).not.toMatch(INTRO);
    expect(t.avisos).toHaveLength(0);
  });
  it('SIN el dato `piezaNegada` la conducta es la de hoy: «no tenemos» de la pieza sale sin lista ni aviso', () => {
    const t = turno('Lamentablemente no tenemos ese collar.', '¿Tienen el Collar 2?', { base: RED() });
    expect(cuerpo(t)).toMatch(/no tenemos ese collar/);
    expect(cuerpo(t)).not.toMatch(INTRO);
    expect(t.avisos).toHaveLength(0);
  });
  it('SIN `formasAdicionales`, «No disponemos de envíos a Oruro.» sale como hoy (sin derivar)', () => {
    const t = turno('No disponemos de envíos a Oruro.', '¿Envían a Oruro?', { base: RED() });
    expect(cuerpo(t)).toMatch(/No disponemos de envíos a Oruro/);
    expect(t.avisos).toHaveLength(0);
  });
  it('CON `formasAdicionales`, «No disponemos de envíos a Oruro.» deriva (sin lista de piezas)', () => {
    const t = turno('No disponemos de envíos a Oruro.', '¿Envían a Oruro?');
    expect(cuerpo(t)).toMatch(FRASE);
    expect(cuerpo(t)).not.toMatch(INTRO);
    expect(cuerpo(t)).not.toMatch(/No disponemos/);
    expect(t.avisos).toHaveLength(1);
  });
  it('«Disponemos de envíos a Oruro» y «No disponemos de ese color» no derivan', () => {
    for (const texto of ['Disponemos de envíos a Oruro.', 'No disponemos de ese color.']) {
      const t = turno(texto, '¿Envían a Oruro?');
      expect(cuerpo(t), texto).not.toMatch(FRASE);
      expect(t.avisos, texto).toHaveLength(0);
    }
  });
  it('un dato mal formado falla en voz alta', () => {
    for (const malo of [{ piezaNegada: 'si' }, { negativaSinRespaldo: { respaldos: [], formasAdicionales: [] } }, { negativaSinRespaldo: { respaldos: [], formasAdicionales: ['(sin cerrar'] } }, { negativaSinRespaldo: { respaldos: [], formasAdicionales: 'x' } }]) {
      let fallo = false;
      try { const t = turno('No disponemos del Collar 2.', '¿Tienen el Collar 2?', { base: RED(malo) }); fallo = !FRASE.test(cuerpo(t)) && /piezaNegada|formasAdicionales/.test(JSON.stringify(t.registro)); } catch (e) { fallo = /piezaNegada|formasAdicionales/.test(String(e)); }
      expect(fallo, JSON.stringify(malo)).toBe(true);
    }
  });
});
