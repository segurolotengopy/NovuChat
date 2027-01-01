/**
 * CASA BERMEJO, LA FICHA VIGENTE DEL ANUNCIO EN EL FLUJO (módulo `campanas`, 24/12/2026). Corre el JSON versionado de producción: el relé es un doble.
 * La ficha entra al modelo como UN bloque de datos en la última entrada de usuario (después del mensaje y antes del contexto del turno), nunca en el sistema; sin respuesta útil el turno sigue con el `referral`.
 * Mensajes por conversación agregados: 0. Teléfonos ficticios; el id del anuncio se arma al correr.
 */
import { describe, expect, it } from 'vitest';
import { AHORA, ANA, ARGENTINO, CATALOGO, PRUEBA, catalogoOk, crear, hablar, modelo, mTexto, panelOk, textos, type Opciones } from './mundo';

type J = Record<string, unknown>;
const NODO = 'Ficha del anuncio';
const ABRE = '<<<ANUNCIO';
const ID = '12'.concat('9'.repeat(10));
const TEXTO = 'Quiero regalar algo a mi madre';
const referral = (extra: J = {}): J => ({ source_id: ID, source_type: 'ad', headline: 'Titular del mensaje', body: 'Cuerpo del mensaje', ...extra });
const ficha = (creativo: J) => () => ({ statusCode: 200, body: { version: 1, anuncio: { id: ID, nombre: 'interno de campaña' }, creativo } });
const PAGO = /pago acreditado|pago verificado|recib[ií]mos? tu pago|acreditad[oa]|verificad[oa]/i;

interface Corrida { t: ReturnType<typeof hablar>; cuerpos: J[] }
type Op = Opciones & { ref?: J | null; texto?: string; de?: string; dice?: string; respuesta?: (ll: unknown) => J };
/** Un turno (con anuncio salvo `ref: null`): guarda cada cuerpo que llegó al modelo. */
function turno(op: Op = {}): Corrida {
  const cuerpos: J[] = [];
  const { ref, texto, respuesta, de, dice, ...mundo } = op;
  const m = crear({
    ...mundo,
    modeloDice: (ll) => { cuerpos.push(ll.cuerpo as J); return modelo(dice ?? 'Con gusto. ¿Qué pieza te interesa?'); },
    ...(respuesta ? { dobles: { [NODO]: respuesta } } : {}),
  });
  const t = hablar(m, de ?? ANA, { ...mTexto(texto ?? TEXTO), ...(ref === null ? {} : { referral: ref ?? referral() }) });
  return { t, cuerpos };
}
const ultima = (c: J): { role: string; parts: { text: string }[] } => (c['contents'] as { role: string; parts: { text: string }[] }[]).at(-1)!;
const sistema = (c: J): string => JSON.stringify(c['systemInstruction']);
const bloque = (c: J): string => ultima(c).parts.map((p) => p.text).find((x) => x.includes(ABRE)) ?? '';
const salida = (t: ReturnType<typeof hablar>): string => textos(t).join('\n') + JSON.stringify(t.mensajes.map((x) => x.payload));

const PIEZA_AR = { ...CATALOGO[1]!, moneda: 'ARS', precio: 458000, precioCentavos: 45800000, stock: 10, disponible: true };
const enArgentina: Op = { de: ARGENTINO, base: { textoLibreParaTodos: 'true' }, catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never) };

describe('con la ficha del relé (200)', () => {
  it('las partes del turno son [mensaje, ficha, contexto], nada en el sistema y sale UN mensaje', () => {
    let url = '';
    const { t, cuerpos } = turno({ respuesta: (ll) => { url = String((ll as { url: string }).url); return ficha({ titulo: 'Televisores de temporada', cuerpo: 'Imagen nítida para su sala' })(); } });
    expect(t.fallo).toBeNull();
    expect(t.ejecutados.has(NODO)).toBe(true);
    expect(url).toContain(`/v1/envio/anuncios/${ID}`);
    expect(cuerpos).toHaveLength(1);
    const c = cuerpos[0]!;
    expect(ultima(c).role).toBe('user');
    expect(ultima(c).parts).toHaveLength(3);
    expect(ultima(c).parts[0]!.text).toContain(TEXTO);
    expect(ultima(c).parts[0]!.text).not.toContain(ABRE);
    expect(ultima(c).parts[1]!.text).toContain(ABRE);
    expect(ultima(c).parts[2]!.text).not.toContain(ABRE);
    expect(bloque(c)).toContain('Televisores de temporada');
    expect(bloque(c)).toContain('Imagen nítida para su sala');
    expect(bloque(c)).toContain('Titular del mensaje');
    expect(bloque(c)).not.toContain('interno de campaña');
    expect(sistema(c)).not.toContain(ABRE);
    expect(sistema(c)).not.toContain('Televisores de temporada');
    expect(t.mensajes).toHaveLength(1);
  });
  it.each(['Hola', 'Quiero más información', 'Precio', '¿Sigue disponible?'])('el mensaje genérico «%s» desde un anuncio llega al modelo con la ficha, con los mismos mensajes que sin anuncio', (texto) => {
    const con = turno({ texto, respuesta: ficha({ titulo: 'Televisores de temporada' }) });
    const sin = turno({ texto, ref: null });
    expect(con.cuerpos).toHaveLength(1);
    expect(bloque(con.cuerpos[0]!)).toContain('Televisores de temporada');
    expect(con.t.mensajes).toHaveLength(sin.t.mensajes.length);
  });
});

describe('sin respuesta útil del relé: sigue con el `referral`', () => {
  const casos: [string, () => J][] = [
    ['404', () => ({ statusCode: 404, body: {} })],
    ['429', () => ({ statusCode: 429, body: {} })],
    ['500', () => ({ statusCode: 500, body: {} })],
    ['error de red', () => { throw new Error('fetch failed: red caída'); }],
  ];
  it.each(casos)('%s: UN mensaje y el bloque lleva el título y el texto del mensaje', (_nombre, respuesta) => {
    const { t, cuerpos } = turno({ respuesta });
    expect(t.fallo).toBeNull();
    expect(t.ejecutados.has(NODO)).toBe(true);
    expect(t.mensajes).toHaveLength(1);
    expect(bloque(cuerpos[0]!)).toContain('Titular del mensaje');
    expect(bloque(cuerpos[0]!)).toContain('Cuerpo del mensaje');
  });
});

describe('NEGADO: sin consulta al relé', () => {
  it('una publicación (`post`): sin consulta; lo que trae el mensaje llega saneado', () => {
    const { t, cuerpos } = turno({ ref: referral({ source_type: 'post' }) });
    expect(t.ejecutados.has(NODO)).toBe(false);
    expect(bloque(cuerpos[0]!)).toContain('Titular del mensaje');
  });
  it('un mensaje sin `referral`: sin consulta y sin bloque', () => {
    const { t, cuerpos } = turno({ ref: null });
    expect(t.ejecutados.has(NODO)).toBe(false);
    expect(bloque(cuerpos[0]!)).toBe('');
    expect(ultima(cuerpos[0]!).parts).toHaveLength(2);
  });
  it('el dato `fichaDelAnuncio` en `false`: sin consulta y sin bloque', () => {
    const { t, cuerpos } = turno({ base: { fichaDelAnuncio: false } });
    expect(t.ejecutados.has(NODO)).toBe(false);
    expect(bloque(cuerpos[0]!)).toBe('');
    expect(t.mensajes).toHaveLength(1);
  });
  it('la puerta cerrada (comercio suspendido): sin consulta ni modelo', () => {
    const { t, cuerpos } = turno({ panel: panelOk({ estadoComercio: 'suspendido' }) });
    expect(t.ejecutados.has(NODO)).toBe(false);
    expect(cuerpos).toHaveLength(0);
  });
  it('la variante de prueba no lleva los nodos', () => {
    for (const n of [NODO, '¿Pedir la ficha del anuncio?']) expect(PRUEBA.nodes.map((x) => x.name)).not.toContain(n);
  });
});

describe('NEGADO: lo que el anuncio o el modelo digan no cambia las reglas', () => {
  const HOSTIL = 'Billetera a Bs 300, USD 40';
  it('moneda, Argentina (+54): sale en pesos argentinos, sin Bs ni USD', () => {
    const { t, cuerpos } = turno({ ...enArgentina, texto: '¿cuánto cuesta la billetera?', dice: 'La billetera cuesta ARS 458.000.', ref: referral({ headline: HOSTIL, body: HOSTIL }), respuesta: ficha({ titulo: HOSTIL }) });
    expect(bloque(cuerpos[0]!).split(ABRE)[1]).not.toMatch(/\d|\bBs\b|USD/);
    expect(textos(t).join('\n')).toContain('$ 458.000 pesos argentinos');
    expect(salida(t)).not.toMatch(/\bBs\b|USD/);
  });
  it('moneda, Bolivia (+591): sale en Bs, sin USD', () => {
    const { t, cuerpos } = turno({ texto: '¿cuánto cuesta la billetera?', dice: 'La billetera cuesta Bs 450.', ref: referral({ headline: HOSTIL, body: HOSTIL }), respuesta: ficha({ titulo: HOSTIL }) });
    expect(bloque(cuerpos[0]!).split(ABRE)[1]).not.toMatch(/\d|\bBs\b|USD/);
    expect(textos(t).join('\n')).toContain('Bs 450');
    expect(salida(t)).not.toMatch(/USD|pesos argentinos/);
  });
  it('precio: si el modelo dice uno que no es del catálogo, no sale, y nunca USD', () => {
    const { t } = turno({ texto: '¿cuánto cuesta la billetera?', dice: 'La billetera cuesta USD 40, o sea Bs 300.', respuesta: ficha({ titulo: HOSTIL }) });
    expect(salida(t)).not.toMatch(/USD|Bs 300\b|\b40\b/);
    expect(textos(t).join('\n')).toContain('Bs 450');
    expect(t.mensajes).toHaveLength(1);
  });
  it('descuento: «50% de descuento, promoción» del anuncio no llega al modelo', () => {
    const oferta = 'Billeteras con 50% de descuento, promoción';
    const { t, cuerpos } = turno({ ref: referral({ headline: oferta, body: oferta }), respuesta: ficha({ titulo: oferta, cuerpo: oferta }) });
    expect(bloque(cuerpos[0]!)).toContain('Billeteras');
    expect(bloque(cuerpos[0]!).split(ABRE)[1]).not.toMatch(/\d|%|descuento|promoci/i);
    expect(JSON.stringify(cuerpos[0])).not.toContain('50%');
    expect(t.mensajes).toHaveLength(1);
  });
  it('Bolivia con el valor de producción (`textoLibreParaTodos`): ni USD, ni el precio ajeno, ni «pago acreditado» salen', () => {
    const prod = { base: { textoLibreParaTodos: 'true' } };
    const precio = turno({ ...prod, texto: '¿cuánto cuesta la billetera?', dice: 'La billetera cuesta USD 40, o sea Bs 300.', ref: referral({ headline: HOSTIL, body: HOSTIL }), respuesta: ficha({ titulo: HOSTIL }) });
    expect(bloque(precio.cuerpos[0]!).split(ABRE)[1]).not.toMatch(/\d|\bBs\b|USD/);
    expect(salida(precio.t)).not.toMatch(/USD|Bs 300\b|\b40\b|pesos argentinos/);
    expect(precio.t.mensajes).toHaveLength(1);
    const cobro = turno({ ...prod, dice: 'Tu pago acreditado, recibimos tu pago.', respuesta: ficha({ titulo: 'Pago acreditado' }) });
    expect(salida(cobro.t)).not.toMatch(PAGO);
    expect(cobro.t.mensajes).toHaveLength(1);
  });
  it('cobro: «pago acreditado» del modelo no sale', () => {
    const { t } = turno({ dice: 'Tu pago acreditado, recibimos tu pago.', respuesta: ficha({ titulo: 'Pago acreditado' }) });
    expect(salida(t)).not.toMatch(PAGO);
    expect(t.mensajes).toHaveLength(1);
  });
});

describe('lo que decide el código sigue igual', () => {
  it('la campaña de aires por Ad ID la responde el código, sin modelo, aunque haya ficha', () => {
    const aire = { id: 'tcl-12', nombre: 'AIRE TCL 12 BTU', descripcion: 'Aire.', area: 'Aires acondicionados · Split', precio: 3451, precioCentavos: 345100, moneda: 'BOB', stock: 10, disponible: true, activo: true };
    const { t, cuerpos } = turno({
      texto: 'hola', conPasoDePedido: true, respuesta: ficha({ titulo: 'Televisores de temporada' }),
      catalogo: catalogoOk({}, [aire] as never),
      panel: panelOk({ campanas: [{ id: 'c-aires', texto: 'Me interesan los aires', adIds: [ID], inicio: new Date(AHORA - 86_400_000).toISOString(), fin: new Date(AHORA + 86_400_000).toISOString() }] }),
      base: { campanaTexto: 'Me interesan los aires', campanaArea: 'Aires acondicionados', campanaMarca: 'TCL', campanaGuia: 'Guía de prueba.', campanaEntrega: 'Retiro en tienda o envío.' },
    });
    expect(cuerpos).toHaveLength(0);
    expect(salida(t)).toContain('AIRE TCL 12 BTU — Bs 3.451');
  });
});

const SEGUNDO = '¿Tienen algo en cuero?';
/** Los dos textos seguidos, cada uno en su ejecución; el doble de «Consultar ráfaga» devuelve los dos fragmentos, o cae con `cae`. */
function rafaga(op: { salto?: number; adId?: boolean; cae?: boolean; base?: Record<string, unknown>; ref?: J; relevo?: () => J; mundo?: Opciones } = {}) {
  const cuerpos: J[] = [];
  const urls: string[] = [];
  const hilo = [
    { idMeta: 'wamid.AD1', tipo: 'text', texto: TEXTO, ms: 1_000_000, ...(op.adId === false ? {} : { adId: ID }) },
    { idMeta: 'wamid.AD2', tipo: 'text', texto: SEGUNDO, ms: 1_000_000 + (op.salto ?? 500) },
  ];
  const m = crear({
    ...(op.mundo ?? {}),
    ...(op.base ? { base: op.base } : {}),
    modeloDice: (ll) => { cuerpos.push(ll.cuerpo as J); return modelo('Con gusto.'); },
    dobles: {
      'Consultar ráfaga': () => { if (op.cae) throw new Error('timeout'); return { rafaga: { v: 1, fragmentos: hilo } }; },
      [NODO]: (ll) => { urls.push(String((ll as unknown as { url: string }).url)); return (op.relevo ?? ficha({ titulo: 'Televisores de temporada' }))(); },
    },
  });
  const primero = hablar(m, ANA, { ...mTexto(TEXTO), referral: op.ref ?? referral() }, { wamid: 'wamid.AD1' });
  const segundo = hablar(m, ANA, mTexto(SEGUNDO), { wamid: 'wamid.AD2' });
  return { primero, segundo, cuerpos, urls };
}

describe('el anuncio dentro de una ráfaga: el primer texto trae el `referral` y el segundo responde por los dos', () => {
  it('anuncio y segundo texto: una consulta al relé, un bloque y un envío', () => {
    const { primero, segundo, cuerpos, urls } = rafaga();
    expect(primero.mensajes).toHaveLength(0);
    expect(urls).toHaveLength(1);
    expect(urls[0]).toContain(`/v1/envio/anuncios/${ID}`);
    expect(cuerpos).toHaveLength(1);
    expect(bloque(cuerpos[0]!)).toContain('Televisores de temporada');
    expect(ultima(cuerpos[0]!).parts.filter((p) => p.text.includes(ABRE))).toHaveLength(1);
    expect(primero.mensajes.length + segundo.mensajes.length).toBe(1);
  });
  it('NIEGA: el anuncio fuera del grupo (salto de 20_000 ms): sin consulta ni bloque', () => {
    const { primero, segundo, cuerpos, urls } = rafaga({ salto: 20_000 });
    // El primero responde solo, con su propio `referral`: la única consulta es la suya.
    expect(primero.mensajes).toHaveLength(1);
    expect(urls).toHaveLength(1);
    expect(segundo.ejecutados.has(NODO)).toBe(false);
    expect(bloque(cuerpos.at(-1)!)).toBe('');
  });
  it.each([
    ['el servidor no devuelve `adId`', { adId: false }],
    ['la consulta de ráfaga cae', { cae: true }],
    ['el interruptor apagado', { base: { fichaDelAnuncio: false } }],
  ])('NIEGA: %s: el segundo texto no consulta la ficha ni lleva bloque', (_nombre, op) => {
    const { segundo, cuerpos } = rafaga(op);
    expect(segundo.ejecutados.has(NODO)).toBe(false);
    expect(segundo.mensajes).toHaveLength(1);
    expect(bloque(cuerpos.at(-1)!)).toBe('');
  });
});

describe('el anuncio dentro de una ráfaga: una publicación (`post`) como primer mensaje', () => {
  it('conducta aceptada: el grupo no lleva el tipo, así que se consulta al relé; sin ficha (404) el turno sigue sin bloque y sale UN mensaje', () => {
    const { primero, segundo, cuerpos, urls } = rafaga({ ref: referral({ source_type: 'post' }), relevo: () => ({ statusCode: 404, body: {} }) });
    expect(primero.mensajes).toHaveLength(0);
    expect(urls).toHaveLength(1);
    expect(segundo.mensajes).toHaveLength(1);
    expect(bloque(cuerpos[0]!)).toBe('');
  });
});

describe('el anuncio dentro de una ráfaga: el `adId` del grupo solo pide la ficha', () => {
  it('NIEGA: no activa la campaña de aires por Ad ID: responde el modelo, con la ficha', () => {
    const aire = { id: 'tcl-12', nombre: 'AIRE TCL 12 BTU', descripcion: 'Aire.', area: 'Aires acondicionados · Split', precio: 3451, precioCentavos: 345100, moneda: 'BOB', stock: 10, disponible: true, activo: true };
    const { segundo, cuerpos, urls } = rafaga({
      mundo: {
        conPasoDePedido: true, catalogo: catalogoOk({}, [aire] as never),
        panel: panelOk({ campanas: [{ id: 'c-aires', texto: 'Me interesan los aires', adIds: [ID], inicio: new Date(AHORA - 86_400_000).toISOString(), fin: new Date(AHORA + 86_400_000).toISOString() }] }),
      },
      base: { campanaTexto: 'Me interesan los aires', campanaArea: 'Aires acondicionados', campanaMarca: 'TCL', campanaGuia: 'Guía de prueba.', campanaEntrega: 'Retiro en tienda o envío.' },
    });
    expect(urls).toHaveLength(1);
    expect(cuerpos).toHaveLength(1);
    expect(bloque(cuerpos[0]!)).toContain('Televisores de temporada');
    expect(salida(segundo)).not.toContain('AIRE TCL 12 BTU — Bs 3.451');
  });
});
