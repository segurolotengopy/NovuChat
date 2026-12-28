/**
 * `Flujos/src/modulos/venta-digital/decision-del-turno.js` (prefijo `dt`, 18/12/2026): los detectores que «Decidir turno» consulta antes del modelo.
 * Ajustes de Silvana del 17/12/2026 (botón de Andres): n.º 3 (grupo de WhatsApp: disparadores como dato, pedido compuesto), n.º 4 (pagos especiales a recepción) y n.º 5 (el catálogo por código solo ante un pedido puro de menú).
 * Cada regla trae su caso NEGADO (lo que NO debe detectar) y el que sí. Datos neutros: ningún nombre, enlace ni teléfono real. 0 mensajes por conversación.
 */
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any;
const f = (r: string): string => join(RAIZ_REPO, 'Flujos', r);
const D = cargarFuente<Record<string, Fn>>(
  [f('src/modulos/venta-digital/carrito.js'), f('src/modulos/venta-digital/decision-del-turno.js')],
  ['vcNorm', 'dtMencionaPago', 'dtLista', 'dtContieneFrase', 'dtPideGrupo', 'dtPreguntaPrecio', 'dtPagoEspecial', 'dtConsultaLibre', 'dtMenuPuro'],
);
const norm = D['vcNorm']!;
const d = (k: string): Fn => D[k]!;
const DISPARADORES = d('dtLista')('grupo whatsapp | link grupo | enlace grupo | unirme grupo | agregar grupo | agregame grupo | su grupo');
const EXCLUSIONES = d('dtLista')('buenos aires | pasero | paseo | aguas blancas | grupo | link | live | antes pedido | calor | tarjeta | transferencia');

describe('dtLista', () => {
  it('parte «a | b» y descarta los vacíos', () => {
    expect(d('dtLista')(' a | b c ||  ')).toEqual(['a', 'b c']);
  });
  it('NEGADO: sin texto o sin frases, error en voz alta (nunca una lista vacía en silencio)', () => {
    expect(() => d('dtLista')(undefined)).toThrow(/debe ser un texto/);
    expect(() => d('dtLista')(' | ')).toThrow(/vacía/);
  });
});

describe('dtPideGrupo (ajuste n.º 3: disparadores como dato)', () => {
  it('reconoce las formas de la batería («link del grupo», «unirme al grupo», «agregame al grupo», «enlace del grupo», «su grupo») y el «grupo de WhatsApp» de siempre', () => {
    for (const t of ['Me pasas el link del grupo', 'Quiero unirme al grupo', 'agregame al grupo porfa', 'el enlace del grupo?', 'cual es su grupo', '¿Tienen grupo de wsp?', 'tienen grupos de guasap']) expect(d('dtPideGrupo')(norm(t), DISPARADORES, norm), t).toBe(true);
  });
  it('NEGADO: sin «grupo» no es el grupo («agregame dos parlantes», «me pasas el link»), y «grupo» suelto tampoco («grupo electrógeno»)', () => {
    for (const t of ['agregame dos parlantes', 'me pasas el link', 'tienen whatsapp?', 'agrupamos el pedido', 'hay algún grupo?', '¿Tienen grupo electrógeno?']) expect(d('dtPideGrupo')(norm(t), DISPARADORES, norm), t).toBe(false);
  });
  it('NEGADO: sin disparadores o sin normalizador, error en voz alta', () => {
    expect(() => d('dtPideGrupo')('grupo', undefined, norm)).toThrow(/frases/);
    expect(() => d('dtPideGrupo')('grupo', DISPARADORES, undefined)).toThrow(/normalizador/);
  });
});

describe('dtPagoEspecial (ajuste n.º 4: lo que coordina recepción)', () => {
  it('contra entrega, crédito o cuotas, tarjeta y por mayor', () => {
    expect(d('dtPagoEspecial')(norm('¿Puedo pagar contra entrega?'))).toBe('contra_entrega');
    expect(d('dtPagoEspecial')(norm('pago al recibir?'))).toBe('contra_entrega');
    expect(d('dtPagoEspecial')(norm('Puedo pagar contra entrega o con tarjeta?'))).toBe('contra_entrega');
    expect(d('dtPagoEspecial')(norm('aceptan tarjeta?'))).toBe('tarjeta');
    expect(d('dtPagoEspecial')(norm('con tarjeta de crédito se puede?'))).toBe('tarjeta');
    expect(d('dtPagoEspecial')(norm('venden a crédito?'))).toBe('credito');
    expect(d('dtPagoEspecial')(norm('se puede en cuotas?'))).toBe('credito');
    expect(d('dtPagoEspecial')(norm('parlantes x mayor'))).toBe('mayorista');
    expect(d('dtPagoEspecial')(norm('precio mayorista?'))).toBe('mayorista');
  });
  it('NEGADO: la transferencia, el QR, la tarjeta SD, la de garantía y «mayor» como comparación no son un pago especial', () => {
    for (const t of ['Aceptan transferencia?', 'Como es el tema del pago?', 'pago con QR', '¿el parlante lee tarjeta SD?', 'trae la tarjeta de garantía?', 'el de mayor tamaño', 'cuál es el mayor?', 'quiero el aire de 12000']) expect(d('dtPagoEspecial')(norm(t)), t).toBe('');
  });
});

describe('dtMenuPuro (ajuste n.º 5, acotado a lo que no contradice decisiones previas)', () => {
  const cat = (vista: string, extra: Record<string, unknown> = {}) => ({ vista, cats: [], faltan: [], continuar: false, resto: '', ...extra });
  it('casos 3 y 4 de Silvana («Silvana prevalece», orden de Andres del 18/12/2026): lo que nombra algo que NO figura va al modelo, solo o junto con categorías que sí hay', () => {
    expect(d('dtMenuPuro')(cat('categoria', { cats: ['parlantes', 'televisores'], faltan: ['bicicletas'] }), norm('precio de parlantes .bicicletas. tv 55tcl'), EXCLUSIONES, norm)).toBe(false);
    expect(d('dtMenuPuro')(cat('sin_pieza', { faltan: ['bicicletas'] }), norm('¿tienen bicicletas?'), EXCLUSIONES, norm)).toBe(false);
  });
  it('el enlace, las categorías, una o varias categorías con precio y «los demás» siguen por código', () => {
    expect(d('dtMenuPuro')(cat('enlace'), norm('me pasás el catálogo'), EXCLUSIONES, norm)).toBe(true);
    expect(d('dtMenuPuro')(cat('categorias'), norm('¿Qué productos tienen? Quiero ver el catálogo completo con precios'), EXCLUSIONES, norm)).toBe(true);
    expect(d('dtMenuPuro')(cat('categoria', { cats: ['televisores'] }), norm('¿Qué televisores tienen y a qué precio?'), EXCLUSIONES, norm)).toBe(true);
    expect(d('dtMenuPuro')(cat('sin_pieza', { faltan: ['"categorías"'] }), norm('¿qué categorías tienen?'), EXCLUSIONES, norm)).toBe(true);   // una palabra genérica del catálogo no es «algo que no figura»
    expect(d('dtMenuPuro')(cat('categoria', { cats: ['aires'], continuar: true }), norm('los demás'), EXCLUSIONES, norm)).toBe(true);
  });
  it('NEGADO: una pregunta técnica o comparativa, de moneda, de «precio final», de envío o de pasero va al modelo', () => {
    for (const t of ['aires de 12 btu convencional e inverter', 'aires frío calor', 'parlantes en peso o dólar', 'el precio web es final?', 'hacen envío de heladeras?', 'cuántos watts tiene el parlante?']) expect(d('dtMenuPuro')(cat('categoria', { cats: ['aires'] }), norm(t), EXCLUSIONES, norm), t).toBe(false);
  });
  it('NEGADO: una frase de la lista de exclusión del comercio nunca dispara la búsqueda de un producto («Buenos Aires» no son los aires)', () => {
    for (const t of ['Buenos Aires', 'tengo un pasero', 'aguas blancas', 'vengo del live', 'antes pedido']) expect(d('dtMenuPuro')(cat('categoria', { cats: ['aires'] }), norm(t), EXCLUSIONES, norm), t).toBe(false);
    expect(d('dtMenuPuro')(cat('sin_pieza', { faltan: ['pasero'] }), norm('pasero'), EXCLUSIONES, norm)).toBe(false);
    expect(d('dtMenuPuro')(cat('enlace'), norm('me pasas el link del catálogo'), EXCLUSIONES, norm)).toBe(true);
  });
  it('sin intención no hay nada que decidir; una intención mal formada es un error', () => {
    expect(d('dtMenuPuro')(null, 'hola', EXCLUSIONES, norm)).toBe(false);
    expect(() => d('dtMenuPuro')({}, 'hola', EXCLUSIONES, norm)).toThrow(/mal formada/);
  });
});

describe('dtPreguntaPrecio y dtConsultaLibre', () => {
  it('«precio», «cuánto», «más económicos» preguntan precio; «hola» y «quiero unirme» no', () => {
    expect(d('dtPreguntaPrecio')(norm('y precios de aires'))).toBe(true);
    expect(d('dtPreguntaPrecio')(norm('cuánto sale?'))).toBe(true);
    expect(d('dtPreguntaPrecio')(norm('hola'))).toBe(false);
    expect(d('dtPreguntaPrecio')(norm('quiero unirme al grupo'))).toBe(false);
  });
  it('NEGADO: «qué televisores tienen y a qué precio», «parlantes baratos» y «tv 55» no son una consulta libre; «inverter» y «en dólares» sí', () => {
    for (const t of ['qué televisores tienen y a qué precio', 'parlantes bluetooth baratos', 'tv 55tcl']) expect(d('dtConsultaLibre')(norm(t)), t).toBe(false);
    for (const t of ['aire inverter', 'en dólares']) expect(d('dtConsultaLibre')(norm(t)), t).toBe(true);
  });
});

describe('rasgos de televisores y aparatos (Andres, 20/12/2026: «Ya todos son smart. Eso debió responder»)', () => {
  const menu = (t: string, intencion: object = { vista: 'categoria' }): boolean => d('dtMenuPuro')(intencion, norm(t), EXCLUSIONES, norm);
  it('«smart», «4k», «wifi» y afines son consulta libre: no son un menú puro (van al modelo)', () => {
    for (const t of ['y en televisores que televisores smart tienes', 'cuales son smart tv', 'tienen tv 4k', 'televisores con wifi', 'tv con android', 'tv con netflix']) {
      expect(d('dtConsultaLibre')(norm(t)), t).toBe(true);
      expect(menu(t), t).toBe(false);
    }
  });
  it('NEGADO: sin un rasgo técnico, la lista de categorías sigue por código', () => {
    for (const t of ['tienen televisores', 'que televisores tienen', 'tv 55', 'parlantes baratos']) {
      expect(d('dtConsultaLibre')(norm(t)), t).toBe(false);
      expect(menu(t), t).toBe(true);
    }
  });
});

describe('dtMencionaPago (botón de Andres 18/12/2026: con el QR abierto, una anulación con dinero de por medio la ve una persona)', () => {
  it('las formas de la lista del 15/12 (yape, QR escaneado, transferencia mal escrita, «pge») nombran un pago', () => {
    for (const t of ['ya yapeé, ya no lo quiero', 'ya yapee, anula mi pedido', 'ya hice el yape, anula mi pedido', 'QR ya hecho, anula mi pedido', 'ya escaneé el QR, anula mi pedido', 'ya tranferi, anula mi pedido', 'ya pge, anula mi pedido', 'ya cancelé, anula mi pedido']) expect(d('dtMencionaPago')(norm(t)), t).toBe(true);
  });
  it('NEGADO: «ya no lo quiero», «anula mi pedido por favor», «quita todo» y «anulen» no nombran un pago', () => {
    for (const t of ['ya no lo quiero', 'anula mi pedido por favor', 'quita todo', 'anulen', 'anula mi pedido y hazme uno con 2 billeteras']) expect(d('dtMencionaPago')(norm(t)), t).toBe(false);
  });
});
