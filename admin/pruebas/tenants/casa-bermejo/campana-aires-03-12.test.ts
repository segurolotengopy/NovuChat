/**
 * PR-3 de Casa Bermejo (03/12/2026): la campaña de aires TCL (M3.1 a M3.5) y el paso de pedido «Sí, hacer pedido» / «Ver otros modelos» (M3.4).
 * Ejecuta el JSON versionado de `Flujos/clientes/casa-bermejo/`. Datos ficticios; los únicos textos reales son los de la campaña (Silvana).
 */
import { describe, expect, it } from 'vitest';
import { AHORA, ANA, ARGENTINO, BETO, PRODUCCION, catalogoOk, crear, hablar, modelo, mTexto, mToque, panelOk, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const JS = (x: unknown): string => JSON.stringify(x);
const cuerpos = (t: Turno): string => t.mensajes.map((x) => x.cuerpo).join('\n---\n');
const todo = (t: Turno): string => cuerpos(t) + '\n' + t.mensajes.map((x) => JS(x.payload)).join('\n');
const PAGO = /pago acreditado|pago verificado|recib[ií]mos? tu pago|acreditad[oa]|verificad[oa]|precios actualizados/i;
const EMOJI = /\p{Extended_Pictographic}/gu;
const ENLACE = 'https://tienda.ejemplo.test/catalogo';
const TEXTO = 'Me interesa sus aires acondicionados que modelos tiene disponible?';
const GUIA = ['12.000 BTU: ideal para dormitorios o ambientes medianos.', '18.000 BTU: recomendado para livings o locales medianos.', '24.000 BTU: perfecto para espacios amplios o negocios.', 'Los modelos Inverter ayudan a ahorrar más energía en el uso diario ⚡'].join(' | ');
const CAMPANA = { campanaTexto: TEXTO, campanaArea: 'Aires acondicionados', campanaMarca: 'TCL', campanaGuia: GUIA, campanaEntrega: 'Retiro en tienda o envío a Bolivia y Argentina.' };
const AD = '120000000000001';
const AREA = 'Aires acondicionados · Split';

const prod = (id: string, nombre: string, area: string, precio: number, moneda = 'BOB', extra: Rep = {}) => ({ id, nombre, descripcion: nombre, area, precio, precioCentavos: Math.round(precio * 100), moneda, stock: 10, disponible: true, activo: true, ...extra });
const AIRES = (m = 'BOB', k = 1): Rep[] => [
  prod('tcl-12', 'AIRE TCL 12 BTU', AREA, 3451 * k, m),
  prod('tcl-12-inv', 'AIRE TCL 12 BTU INVERTER', AREA, 4284 * k, m),
  prod('tcl-18', 'AIRE TCL 18 BTU', AREA, 4998 * k, m),
  prod('ika-18', 'AIRE IKA 18 BTU FRIO CALOR', AREA, 4530 * k, m),
  prod('tcl-24-sinprecio', 'AIRE TCL 24 BTU', AREA, 0, m, { precio: undefined, precioCentavos: 0 }),
  prod('tcl-24-agotado', 'AIRE TCL 30 BTU', AREA, 6100 * k, m, { disponible: false, stock: 0 }),
  prod('tv-tcl', 'TELEVISOR TCL 50 PULGADAS', 'Televisores · LED', 2900 * k, m),
  prod('billetera', 'Billetera de cuero', 'Accesorios · Billeteras', 450 * k, m),
];
const cat = (xs: Rep[], extra: Rep = {}) => catalogoOk(extra, xs as never);
const campanaPanel = (extra: Rep = {}) => panelOk({ campanas: [{ id: 'c-aires', texto: TEXTO, adIds: [AD], inicio: new Date(AHORA - 86_400_000).toISOString(), fin: new Date(AHORA + 86_400_000).toISOString(), ...extra }] });
const mundo = (o: Opciones = {}, base: Rep = {}): Mund => crear({ conPasoDePedido: true, catalogo: cat(AIRES()), panel: campanaPanel(), enlaceCatalogo: ENLACE, modeloDice: modelo('Listo.') as Opciones['modeloDice'], ...o, base: { ...CAMPANA, ...base } });
const ficha = (m: Mund, tel = ANA): Rep => ((m.sd['casabermejo'] ?? {}) as Record<string, Rep>)[tel] ?? {};
const botones = (t: Turno): string[] => t.mensajes.flatMap((x) => ((x.payload['interactive'] as Rep | undefined)?.['action']?.buttons ?? []).map((b: Rep) => String(b.reply.id) + '|' + String(b.reply.title)));
const carrito = (m: Mund, tel = ANA): [string, number][] => ((ficha(m, tel)['carrito'] ?? []) as Rep[]).map((l) => [l.id, l.cantidad]);
const emojis = (t: Turno): number => (cuerpos(t).match(EMOJI) ?? []).length;
const sinModelo = (t: Turno): boolean => !t.llamadas.modelo || t.llamadas.modelo.length === 0;

describe('M3.1 y M3.2: la campaña dispara y responde con la guía', () => {
  it('el texto exacto, con otras mayúsculas, tildes y sin signos, dispara; sale la guía y no el saludo largo', () => {
    const m = mundo();
    const t = hablar(m, ANA, mTexto('ME INTERESA SUS AIRES ACONDICIONADOS, QUÉ MODELOS TIENE DISPONIBLE'));
    const c = todo(t);
    expect(c, c).toContain('AIRE TCL 12 BTU — Bs 3.451');
    expect(c, c).toContain('AIRE TCL 18 BTU — Bs 4.998');
    expect(c, c).toContain('12.000 BTU: ideal para dormitorios');
    expect(c, c).toContain('Inverter');
    expect(c, c).toMatch(/Retiro en tienda o envío/);
    expect(c, c).not.toMatch(/IKA|TELEVISOR|Billetera|24 BTU|30 BTU/);
    expect(c, c).not.toMatch(/Somos una tienda|marcas reconocidas/);
    expect(c, c).not.toMatch(PAGO);
    expect(botones(t), c).toContain('cat:aires-acondicionados|Ver modelos');
    expect(emojis(t)).toBeLessThanOrEqual(4);
    expect(t.mensajes.length).toBe(2);
    expect(sinModelo(t)).toBe(true);
  });
  it('el Ad ID de la campaña dispara aunque el texto sea otro', () => {
    const m = mundo();
    const t = hablar(m, ANA, { ...mTexto('hola'), referral: { source_id: AD, source_type: 'ad' } });
    expect(todo(t)).toContain('AIRE TCL 12 BTU — Bs 3.451');
    expect(todo(t)).toContain('12.000 BTU: ideal');
  });
  it('Argentina: precios en ARS y nunca en Bs', () => {
    const m = mundo({ catalogo: cat(AIRES('ARS', 150), { mercado: 'AR', moneda: 'ARS' }) });
    const t = hablar(m, ARGENTINO, mTexto(TEXTO));
    const c = todo(t);
    expect(c, c).toContain('$ 517.650 pesos argentinos');   // 23/12/2026 (punto 2a): el «+54» ve «$», no «ARS»
    expect(c, c).not.toMatch(/\bARS\b/);
    expect(c, c).not.toMatch(/\bBs\b/);
  });
  it('con «usted» el texto sale en usted', () => {
    const m = mundo({}, { tratamiento: 'usted' });
    const t = hablar(m, ANA, mTexto(TEXTO));
    const c = cuerpos(t);
    expect(c, c).toContain('AIRE TCL 12 BTU');
    expect(c, c).not.toMatch(/\b(tu|tus|te|quieres|mira|elige)\b/i);
  });
  it('«Ver modelos» abre la lista de TODOS los aires (también los de otra marca); nunca otra categoría', () => {
    const m = mundo();
    hablar(m, ANA, mTexto(TEXTO));
    const t = hablar(m, ANA, mToque('cat:aires-acondicionados', 'Ver modelos'));
    const c = todo(t);
    expect(c, c).toMatch(/IKA 18 BTU/);
    expect(c, c).toMatch(/TCL 18 BTU/);
    expect(c, c).not.toMatch(/TELEVISOR|Billetera/);
    expect(t.mensajes[0]!.payload['interactive']?.['type'], c).toBe('list');
  });
  it('el botón «Ver modelos» cabe en 20 caracteres y el catálogo aparte sale una sola vez', () => {
    const m = mundo();
    const t1 = hablar(m, ANA, mTexto(TEXTO));
    const t2 = hablar(m, ANA, mTexto(TEXTO));
    for (const b of botones(t1)) expect(b.split('|')[1]!.length).toBeLessThanOrEqual(20);
    expect(t1.mensajes.length).toBe(2);
    expect(t2.mensajes.length).toBe(1);
  });
});

describe('M3.3: lo que NO es la campaña', () => {
  it('un texto parecido recibe la lista en viñetas, sin la guía de BTU', () => {
    const m = mundo();
    const t = hablar(m, ANA, mTexto('me interesan sus aires'));
    const c = todo(t);
    expect(c, c).not.toMatch(/ideal para dormitorios|perfecto para espacios|Los modelos Inverter ayudan/);
    expect(c, c).toMatch(/TCL 12 BTU/);
    expect(t.mensajes.length, 'la consulta de una categoría de hoy manda 2 mensajes, igual que la campaña').toBe(2);
  });
  it('una campaña vencida no dispara', () => {
    const m = mundo({ panel: campanaPanel({ inicio: new Date(AHORA - 3 * 86_400_000).toISOString(), fin: new Date(AHORA - 86_400_000).toISOString() }) });
    const t = hablar(m, ANA, { ...mTexto(TEXTO), referral: { source_id: AD } });
    expect(todo(t)).not.toMatch(/ideal para dormitorios|Los modelos Inverter ayudan/);
  });
  it('un Ad ID ajeno no dispara', () => {
    const m = mundo();
    const t = hablar(m, ANA, { ...mTexto('hola'), referral: { source_id: '120000000999999' } });
    expect(todo(t)).not.toMatch(/ideal para dormitorios|Los modelos Inverter ayudan/);
  });
  it('otra campaña del comercio (texto distinto) no dispara la de aires', () => {
    const m = mundo({ panel: campanaPanel({ texto: 'Quiero ver las ofertas de la semana' }) });
    const t = hablar(m, ANA, mTexto('Quiero ver las ofertas de la semana'));
    expect(todo(t)).not.toMatch(/ideal para dormitorios|Los modelos Inverter ayudan/);
  });
  it('sin la campaña cargada en la consola, nada dispara', () => {
    const m = mundo({ panel: panelOk() });
    const t = hablar(m, ANA, mTexto(TEXTO));
    expect(todo(t)).not.toMatch(/ideal para dormitorios|Los modelos Inverter ayudan/);
  });
  it('sin catálogo pasa con recepción (aviso y botón) y no inventa modelos', () => {
    const m = mundo({ catalogo: 'cae' });
    const t = hablar(m, ANA, mTexto(TEXTO));
    const c = todo(t);
    expect(c, c).not.toMatch(/AIRE TCL|ideal para dormitorios/);
    expect(c, c).toMatch(/wa\.me|Escribir/);
  });
  it('sin aires de la marca en el catálogo pasa con recepción, sin guía', () => {
    const m = mundo({ catalogo: cat([prod('billetera', 'Billetera de cuero', 'Accesorios · Billeteras', 450)]) });
    const t = hablar(m, ANA, mTexto(TEXTO));
    expect(todo(t)).not.toMatch(/ideal para dormitorios/);
  });
});

describe('M3.4: el paso de pedido', () => {
  const NOMBRA = 'me interesa el AIRE TCL 12 BTU INVERTER';
  const mundoPaso = (): Mund => mundo({ modeloDice: modelo('Listo.', { lineas: [{ id: 'tcl-12-inv', cantidad: 1 }] }) as Opciones['modeloDice'], panel: panelOk() });
  it('al nombrar UN modelo con el carrito vacío salen los dos botones y el carrito sigue vacío', () => {
    const m = mundoPaso();
    const t = hablar(m, ANA, mTexto(NOMBRA));
    const c = todo(t);
    expect(botones(t), c).toEqual(['pro:tcl-12-inv|Sí, hacer pedido', 'cat:aires-acondicionados|Ver otros modelos']);
    expect(c, c).toMatch(/hacer el pedido de AIRE TCL 12 BTU INVERTER \(Bs 4\.284\)/);
    expect(carrito(m), c).toEqual([]);
    expect(c).not.toMatch(PAGO);
  });
  it('el toque «Sí, hacer pedido» anota el producto por el camino existente', () => {
    const m = mundoPaso();
    hablar(m, ANA, mTexto(NOMBRA));
    const t = hablar(m, ANA, mToque('pro:tcl-12-inv', 'Sí, hacer pedido'));
    expect(carrito(m), todo(t)).toEqual([['tcl-12-inv', 1]]);
  });
  it('sale una sola vez por conversación', () => {
    const m = mundoPaso();
    hablar(m, ANA, mTexto(NOMBRA));
    const t2 = hablar(m, ANA, mTexto(NOMBRA));
    expect(botones(t2).some((b) => b.includes('Sí, hacer pedido')), todo(t2)).toBe(false);
  });
  it('con un verbo de compra o una cantidad va directo, sin el paso', () => {
    for (const texto of ['quiero el AIRE TCL 12 BTU INVERTER', 'quiero 2 AIRE TCL 12 BTU INVERTER']) {
      const m = mundoPaso();
      const t = hablar(m, ANA, mTexto(texto));
      expect(botones(t).some((b) => b.includes('Sí, hacer pedido')), todo(t)).toBe(false);
      expect(carrito(m)[0]?.[0], todo(t)).toBe('tcl-12-inv');
    }
  });
  it('el carrito pegado del sitio va directo, sin el paso', () => {
    const m = mundoPaso();
    const t = hablar(m, ANA, mTexto('Hola, quiero comprar estos productos:\n1 x AIRE TCL 12 BTU INVERTER (cód. tcl-12-inv): Bs 4.284 c/u, subtotal Bs 4.284\nTotal referencial: Bs 4.284\nEl precio final y el envío se confirman por WhatsApp'));
    expect(botones(t).some((b) => b.includes('Sí, hacer pedido')), todo(t)).toBe(false);
    expect(carrito(m), todo(t)).toEqual([['tcl-12-inv', 1]]);
  });
  it('con un pedido en curso no sale el paso', () => {
    const m = mundoPaso();
    hablar(m, ANA, mTexto('quiero el AIRE TCL 12 BTU INVERTER'));
    const t = hablar(m, ANA, mTexto('y el AIRE TCL 12 BTU INVERTER?'));
    expect(botones(t).some((b) => b.includes('Sí, hacer pedido')), todo(t)).toBe(false);
  });
  it('otro teléfono tiene su propia conversación (la marca es por ficha)', () => {
    const m = mundoPaso();
    hablar(m, ANA, mTexto(NOMBRA));
    const t = hablar(m, BETO, mTexto(NOMBRA));
    expect(botones(t).some((b) => b.includes('Sí, hacer pedido')), todo(t)).toBe(true);
  });
});

describe('invariantes de la campaña', () => {
  it('no niega ser una IA ni promete lo que no cumple; el flujo versionado es el de producción', () => {
    expect(PRODUCCION.nodes.length).toBeGreaterThan(0);
    const m = mundo();
    const t = hablar(m, ANA, mTexto(TEXTO));
    const c = todo(t);
    expect(c, c).not.toMatch(/soy (una )?persona|no soy (un )?(bot|robot|ia)\b|te aviso|te llamamos|te escribir/i);
    expect(c, c).not.toMatch(PAGO);
  });
});
