/**
 * `externo-pedido.js` (E5, agente C, 18/12/2026): los textos del pedido salen del dato `frases` (claves con prefijo `c.`), no de literales.
 * Golden con VALORES LITERALES escritos a mano (los textos de ANTES de mover): cada uno debe seguir saliendo idéntico, en tuteo y en usted. Pura: sin n8n.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { leerFuentes, RAIZ_REPO } from '../../core/fuente-vm';

const CARPETA = join(dirname(fileURLToPath(import.meta.url)), '../../../../Flujos/clientes/casa-bermejo');
const { CONFIG } = (await import(join(CARPETA, 'construir.mjs'))) as { CONFIG: { librerias: string[] } };
const RUTAS = [...CONFIG.librerias.map((r) => join(CARPETA, r)), join(CARPETA, '../../src/modulos/venta-digital/nodos/_comun.js')];
/**
 * Como `cargarFuenteConDatos`, con los datos de `config-base.json` MÁS los de este agente (`fragmentos/C.json`): hasta que el integrador junte los fragmentos, esta prueba se basta sola.
 * Si `config-base.json` ya los trae, la mezcla no cambia nada.
 */
function cargarConFragmento<T>(rutas: string[], nombres: string[], cotejo: unknown = null, frases: Record<string, string> = {}): T {
  const leer = (r: string) => JSON.parse(readFileSync(join(RAIZ_REPO, 'admin/scripts/datos/casa-bermejo', r), 'utf8')) as Record<string, Record<string, unknown>>;
  const datos = leer('config-base.json');
  const frag = leer('fragmentos/C.json');
  for (const [k, v] of Object.entries(frag)) datos[k] = { ...datos[k], ...v };
  datos['frases'] = { ...datos['frases'], ...frases };
  const base = Object.fromEntries(Object.entries(datos).map(([c, v]) => [c, JSON.stringify(v)]));
  const prelu = "cnNodo = function (n) { return n === 'Cotejar en el servidor' && __COTEJO__ ? {} : null; }; cnPrimero = function (n) { return n === 'Config base' ? __CONFIG_BASE__ : (n === 'Cotejar en el servidor' ? __COTEJO__ : null); };";
  const contexto = Object.assign(Object.create(null) as Record<string, unknown>, { __CONFIG_BASE__: base, __COTEJO__: cotejo });
  return vm.runInNewContext(`function cnPrimero() { return null; }\n${leerFuentes(rutas)}\n${prelu}\n({ ${nombres.join(', ')} });`, contexto) as T;
}
const B = cargarConFragmento<Record<string, (...a: unknown[]) => any>>(RUTAS, ['vxTextoDeEstado', 'vxResolverToqueViejo', 'vxLineasPedido', 'vxResolverComprobante']); // eslint-disable-line @typescript-eslint/no-explicit-any

const F = (n: string) => B[n]!;
const G = (m: Record<string, (...a: unknown[]) => any>, n: string) => m[n]!; // eslint-disable-line @typescript-eslint/no-explicit-any
const ENTREGA = { modo: 'retiro en tienda', departamento: '', ciudad: '', direccion: '', aclaracion: '', nombre: 'Ana Pérez', documento: '1234567', celular: '71234567' };
const VACIA = { modo: '', departamento: '', ciudad: '', direccion: '', aclaracion: '', nombre: '', documento: '', celular: '' };
const ctx = (usted: boolean, modos: string[] = []) => ({ base: { tratamiento: usted ? 'usted' : 'tu' }, modos, mercado: 'BO' });
const L = [{ id: 'p1', cantidad: 1 }];

describe('E5 C · vxTextoDeEstado: los textos son los de siempre', () => {
  it('sin modo: pregunta por el modo, con los modos del comercio o con el de reserva', () => {
    expect(F('vxTextoDeEstado')(L, VACIA, false, ctx(false), false)).toBe('¿Cómo prefieres recibir tu pedido: retiro en tienda o envío?');
    expect(F('vxTextoDeEstado')(L, VACIA, false, ctx(true), false)).toBe('¿Cómo prefiere recibir su pedido: retiro en tienda o envío?');
    expect(F('vxTextoDeEstado')(L, VACIA, false, ctx(false, ['Mensajería', 'Recojo']), false)).toBe('¿Cómo prefieres recibir tu pedido: Mensajería o Recojo?');
    expect(F('vxTextoDeEstado')(L, VACIA, false, ctx(true, ['Mensajería', 'Recojo']), false)).toBe('¿Cómo prefiere recibir su pedido: Mensajería o Recojo?');
  });
  it('con la entrega completa: confirmar (con botón) o recordar el QR (sin botón)', () => {
    expect(F('vxTextoDeEstado')(L, ENTREGA, false, ctx(false), true)).toBe('¿Quieres confirmar tu pedido?');
    expect(F('vxTextoDeEstado')(L, ENTREGA, false, ctx(true), true)).toBe('¿Desea confirmar su pedido?');
    expect(F('vxTextoDeEstado')(L, ENTREGA, false, ctx(false), false)).toBe('Tu pedido ya tiene un QR abierto. Cuando pagues, envíame la foto del comprobante por este chat.');
    expect(F('vxTextoDeEstado')(L, ENTREGA, false, ctx(true), false)).toBe('Su pedido ya tiene un QR abierto. Cuando pague, envíeme la foto del comprobante por este chat.');
  });
});

describe('E5 C · el toque de un botón viejo', () => {
  const f = (carrito: unknown[]) => ({ ficha: { carrito, entrega: VACIA }, base: { tratamiento: 'tu' }, vendibles: [], modos: [], mercado: 'BO', cobro: {}, ahora: 0 });
  const con = (usted: boolean, carrito: unknown[]) => { const c = f(carrito); c.base.tratamiento = usted ? 'usted' : 'tu'; return F('vxResolverToqueViejo')(c).texto; };
  it('sin pedido en curso y con modelos que ya no existen', () => {
    expect(con(false, [])).toBe('Ese botón es de un pedido anterior que ya no está en curso. Dime qué modelo te interesa.');
    expect(con(true, [])).toBe('Ese botón es de un pedido anterior que ya no está en curso. Dígame qué modelo le interesa.');
    expect(con(false, [{ id: 'x', cantidad: 1, detalle: '' }])).toBe('Los modelos de tu pedido ya no están disponibles, así que quedó vacío. Dime qué modelo te interesa.');
    expect(con(true, [{ id: 'x', cantidad: 1, detalle: '' }])).toBe('Los modelos de su pedido ya no están disponibles, así que quedó vacío. Dígame qué modelo le interesa.');
  });
});

describe('E5 C · líneas del pedido: la variante sin indicación', () => {
  it('dos variantes de un mismo id, una sin detalle: «sin indicación»', () => {
    const l = F('vxLineasPedido')([{ id: 'p1', nombre: 'Pieza', cantidad: 1, precioCentavos: 1000, detalle: 'azul' }, { id: 'p1', nombre: 'Pieza', cantidad: 2, precioCentavos: 1000 }], ['591', '7000', '0001'].join(''));
    expect(l[0].detalle).toBe('1 azul · 2 sin indicación');
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
// AJUSTE N.º 11 DE SILVANA (comprobante en revisión). Prohibición dura 3: nunca «acreditado», «verificado» ni «recibimos tu pago». Cada caso trae primero lo NEGADO.
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
const AHORA = Date.parse('2026-12-18T15:00:00Z');
const NOMBRES = ['vxResolverComprobante', 'vxTextoEnRevision', 'vxFichaBase', 'crEnRevision', 'crAcredita'];
type R = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const resolver = (cuerpo: Record<string, unknown> | null, status = 200, frases: Record<string, string> = {}, ficha: Record<string, unknown> = {}): { d: R; M: Record<string, (...a: unknown[]) => any> } => { // eslint-disable-line @typescript-eslint/no-explicit-any
  const M = cargarConFragmento<Record<string, (...a: unknown[]) => any>>(RUTAS, NOMBRES, cuerpo === null ? null : { statusCode: status, body: cuerpo }, frases); // eslint-disable-line @typescript-eslint/no-explicit-any
  const c = { ficha: { ...G(M, 'vxFichaBase')(), ...ficha }, vendibles: [], cobro: { monto: 120 }, plan: { textoCliente: 'ya pagué' }, ahora: AHORA, from: ['591', '7000', '0001'].join(''), mercado: 'BO', base: { tratamiento: 'tu' }, modos: [] };
  return { d: G(M, 'vxResolverComprobante')(c) as R, M };
};
const CUADRA = { estado: 'valido', avisarComercio: true, importe: 120 };
const NO_CUADRA = { estado: 'reintentar', motivo: 'monto_menor', motivos: ['fecha_anterior', 'monto_menor', 'cuenta_distinta'], montoLeido: 100, importe: 120 };
const PROHIBIDO = /acredit|verificad|verificamos|pagad[oa]|recib[ií]mos? (tu|su) pago|pago recibido/i;

describe('E5 C · ajuste 11: tras el comprobante el estado es «en revisión»', () => {
  it('cuadra: en_revision, el aviso dice que llegó y que los datos coinciden, y el pedido se cierra (limpia carrito, QR, entrega y nota)', () => {
    const { d } = resolver(CUADRA, 200, {}, { carrito: [{ id: 'p1', cantidad: 1, detalle: '' }], nota: 'una nota', qrCarrito: [{ id: 'p1', cantidad: 1, precioCentavos: 12000, detalle: '' }], qrHastaMs: AHORA + 1000 });
    expect(d.tipo).toBe('comprobante');
    expect(d.estado).toBe('en_revision');
    expect(d.aviso.cotejo).toBe('llegó y los datos coinciden');
    expect(d.patch).toMatchObject({ comprobanteMs: AHORA, qrHastaMs: 0, carrito: [], nota: '', qrCarrito: [], cierre: false, mostrados: [], pedidoCatalogo: '', aparte: false });
  });
  it('aproximado y sin cotejo: también en_revision, con su etiqueta honesta para el comercio', () => {
    expect(resolver({ estado: 'aproximado', avisarComercio: true, importe: 120 }).d).toMatchObject({ estado: 'en_revision', tipo: 'comprobante' });
    expect(resolver({ estado: 'aproximado', avisarComercio: true, importe: 120 }).d.aviso.cotejo).toBe('llegó; los datos casi coinciden, revisar');
    const s = resolver({}, 500).d;
    expect(s).toMatchObject({ tipo: 'derivar', motivo: 'comprobante_sin_cotejo', estado: 'en_revision' });
    expect(s.aviso.cotejo).toBe('llegó; no se pudo cotejar, revisar');
  });
  it('NEGADO: un comprobante ilegible NO queda en revisión (nunca llegó uno que revisar) y se pide otro', () => {
    const { d } = resolver({ estado: 'reintentar', motivo: 'ilegible' });
    expect(d.tipo).toBe('comprobante_pedir');
    expect(d.estado).toBe('');
    expect(d.patch).toEqual({});
  });
  it('el estado se lee de la ficha ya cerrada y se LIMPIA al empezar un pedido nuevo', () => {
    const { d, M } = resolver(CUADRA, 200, {}, { carrito: [{ id: 'p1', cantidad: 1, detalle: '' }] });
    const despues = { ...G(M, 'vxFichaBase')(), ...d.patch };
    expect(G(M, 'crEnRevision')(despues, AHORA + 60_000)).toBe(true);
    expect(G(M, 'crEnRevision')({ ...despues, carrito: [{ id: 'p2', cantidad: 1, detalle: '' }] }, AHORA + 60_000)).toBe(false);
    expect(G(M, 'crEnRevision')(despues, AHORA + 25 * 3600_000)).toBe(false);
  });
});

describe('E5 C · ajuste 11: el comprobante nombra TODAS las diferencias', () => {
  it('no coincide con tres diferencias: las tres, el destinatario primero; pasa a recepción sin pedir otro comprobante y sin tocar el pedido', () => {
    const { d } = resolver(NO_CUADRA);
    expect(d.resultado).toBe('no_cuadra');
    expect(d.diferencia).toEqual(['la cuenta de destino no es la del QR', 'el comprobante dice 100 Bs y tu pedido es de 120 Bs', 'la fecha del comprobante es anterior a tu pedido']);
    expect(d.estado).toBe('en_revision');
    expect(d.aviso.cotejo).toBe('llegó; NO coinciden, revisar');
    expect(d.patch).toEqual({});
  });
  it('NEGADO: con una sola diferencia no se inventa una lista; con varias nunca se queda solo con la primera', () => {
    expect(resolver({ estado: 'reintentar', motivo: 'monto_menor', montoLeido: 100, importe: 120 }).d.diferencia).toBe('el comprobante dice 100 Bs y tu pedido es de 120 Bs');
    expect((resolver(NO_CUADRA).d.diferencia as string[]).length).toBe(3);
  });
});

describe('E5 C · ajuste 11 (seguridad): no hay forma de que salga un texto de acreditación', () => {
  it('ningún resultado del resolvedor, en ningún caso del cotejo, trae un texto de acreditación', () => {
    const casos: [Record<string, unknown> | null, number][] = [[CUADRA, 200], [NO_CUADRA, 200], [{ estado: 'aproximado', avisarComercio: true, importe: 120 }, 200], [{ estado: 'reintentar', motivo: 'ilegible' }, 200], [{ estado: 'en_revision', avisarComercio: true }, 200], [{ estado: 'tardio', avisarComercio: true }, 200], [{ estado: 'ya_resuelto' }, 200], [{}, 500], [null, 0]];
    for (const [cuerpo, st] of casos) expect(JSON.stringify(resolver(cuerpo, st).d), JSON.stringify(cuerpo)).not.toMatch(PROHIBIDO);
  });
  it('el texto para quien vuelve a escribir con el comprobante en revisión: en tuteo y en usted, honesto y con la salida a recepción', () => {
    const { M } = resolver(CUADRA);
    const t = G(M, 'vxTextoEnRevision')({ base: { tratamiento: 'tu' } }) as string;
    const u = G(M, 'vxTextoEnRevision')({ base: { tratamiento: 'usted' } }) as string;
    expect(t).toBe('Tu comprobante ya llegó y está en revisión con recepción. Si quieres hablar con alguien del equipo, usa el botón de abajo.');
    expect(u).toBe('Su comprobante ya llegó y está en revisión con recepción. Si desea hablar con alguien del equipo, use el botón de abajo.');
    for (const x of [t, u]) { expect(x).not.toMatch(PROHIBIDO); expect(x).not.toMatch(/Si necesitas algo más|Con gusto/); }
  });
  it('NEGADO: si un dato del comercio dijera «acreditado» o «verificado», el error es en voz alta y no sale texto', () => {
    expect(() => resolver(CUADRA, 200, { 'c.cotejoCuadra': 'Pago acreditado' })).toThrow(/prohibición dura 3/);
    expect(() => resolver(NO_CUADRA, 200, { 'c.cotejoNoCuadra': 'Pago verificado, revisar' })).toThrow(/prohibición dura 3/);
    const { M } = resolver(CUADRA);
    const mala = cargarConFragmento<Record<string, (...a: unknown[]) => any>>(RUTAS, NOMBRES, null, { 'c.enRevisionTu': 'Recibimos tu pago, gracias.' }); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(() => G(mala, 'vxTextoEnRevision')({ base: { tratamiento: 'tu' } })).toThrow(/prohibición dura 3/);
    expect(G(M, 'crAcredita')('Recibimos tu pago')).toBe(true);
  });
  it('ninguna frase ni texto de los datos del comercio (ya juntos con el fragmento de C) acredita nada', () => {
    const { M } = resolver(CUADRA);
    const datos = JSON.parse(readFileSync(join(RAIZ_REPO, 'admin/scripts/datos/casa-bermejo/config-base.json'), 'utf8')) as Record<string, Record<string, unknown>>;
    const frag = JSON.parse(readFileSync(join(RAIZ_REPO, 'admin/scripts/datos/casa-bermejo/fragmentos/C.json'), 'utf8')) as Record<string, Record<string, unknown>>;
    for (const [k, v] of Object.entries(frag)) datos[k] = { ...datos[k], ...v };
    let n = 0;
    for (const sec of ['frases', 'textos', 'derivacionIntros', 'motivosAviso']) for (const [k, v] of Object.entries(datos[sec] ?? {})) { n++; expect(G(M, 'crAcredita')(typeof v === 'string' ? v : JSON.stringify(v)), `${sec}.${k}`).toBe(false); }
    expect(n).toBeGreaterThan(100);
  });
});
