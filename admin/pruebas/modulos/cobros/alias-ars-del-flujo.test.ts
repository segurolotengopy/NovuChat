/**
 * COBRO POR ALIAS EN ARGENTINA, la pieza de los flujos (`Flujos/src/modulos/cobros/alias-ars.js`, prefijo `aa`). NO es `alias-ars.test.ts` (ese prueba las Functions `pedirAliasArs` y `cotejarAliasArs` contra el emulador).
 * Esta es pura, con datos neutros (alias, montos y frases de prueba, de ningún comercio): el servidor es un doble y el código es el real.
 *
 * LO QUE SE NIEGA: un código de cotejo fuera de la lista no es un código; un 409 «cerrado» no promete nada y otro 409 es un problema; la caída del servicio pasa con recepción; un titular con punto interno y un enlace que no es https se descartan;
 * el teléfono sale de `from` y nunca de otra parte; ninguna frase de la pieza afirma un pago (prohibición 3: «acreditado», «verificado», «recibimos tu pago»); sin dependencias o sin hora, la pieza falla en voz alta.
 * La equivalencia con lo que hacía Casa Bermejo está en `admin/pruebas/tenants/casa-bermejo/e4/e-equivalencia.test.ts`.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cargarFuente } from '../../core/fuente-vm';

type Fn = (...a: unknown[]) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const A = cargarFuente<Record<string, any>>([ // eslint-disable-line @typescript-eslint/no-explicit-any
  'Flujos/src/modulos/venta-digital/cobro.js', 'Flujos/src/modulos/catalogo-web/boton-del-catalogo.js', 'Flujos/src/modulos/venta-digital/carrito.js', 'Flujos/src/core/texto/frase.js', 'Flujos/src/core/texto/textos-de-tienda.js', 'Flujos/src/modulos/cobros/alias-ars.js',
], ['aaCuerpoPedir', 'aaCuerpoCotejar', 'aaResultadoPedir', 'aaResultadoCotejo', 'aaLectura', 'aaPideAlias', 'aaCrear', 'AA_ID_PAGAR', 'AA_CODIGOS_COTEJO', 'ctFrase', 'vcMonto', 'ttTextoDeAlias', 'CB_PROHIBIDAS']);
const a = (n: string): Fn => A[n] as Fn;
const J = <T>(x: T): T => JSON.parse(JSON.stringify(x === undefined ? null : x)) as T;

// Frases de prueba, neutras y en tuteo (las de un comercio son dato de su tenant).
const FRASES: Record<string, string> = {
  aliasCoincide: 'Tu comprobante llegó y los datos coinciden con tu pedido.',
  aliasMontoDistintoLeido: 'el comprobante dice {LEIDO} y tu pedido es de {PEDIDO}',
  aliasMontoDistintoLeidoSinPedido: 'el comprobante dice {LEIDO}',
  aliasMontoDistinto: 'el monto no coincide con el de tu pedido ({PEDIDO})',
  aliasMontoDistintoSinPedido: 'el monto no coincide con el de tu pedido',
  aliasNoMuestraAlias: 'el comprobante no muestra el alias esperado ({ALIAS})',
  aliasNoMuestraAliasSinAlias: 'el comprobante no muestra el alias esperado',
  avisoAliasOk: 'pago por alias: el comprobante llegó y los datos coinciden con el pedido ({PEDIDO})',
  avisoAliasOkSinPedido: 'pago por alias: el comprobante llegó y los datos coinciden con el pedido',
};
const frase = (c: string, v: Rep): string => a('ctFrase')(FRASES[c], v) as string;
const d = { frase, monto: (c: number, m: string): string => a('vcMonto')(c, m) as string, textoDeAlias: (o: Rep, u: boolean): string => a('ttTextoDeAlias')(o, u) as string };
const D = a('aaCrear')(d) as { decidirPedido: Fn; decidirComprobante: Fn };

const AHORA = Date.parse('2026-12-16T12:00:00Z');
const FROM = ['54', '9', '11', '5550', '0002'].join('');
const PEDIDO = 'wa_prueba1';
const ALIAS = 'comercio.prueba.cobros';
const MONTO = 1250000; // 12.500 pesos, en centavos
const vence = (min: number): string => new Date(AHORA + min * 60000).toISOString();
const abierto = (extra: Rep = {}): Rep => ({ statusCode: 200, body: { estado: 'abierto', alias: ALIAS, montoCentavos: MONTO, venceEn: vence(30), ...extra } });
const cotejo = (codigo: string, extra: Rep = {}): Rep => ({ statusCode: 200, body: { codigo, ...extra } });
const CODIGOS = ['ok', 'monto_distinto', 'alias_distinto', 'vencido', 'repetido', 'ilegible', 'en_revision'];

describe('los contratos de `pedirAliasArs` y `cotejarAliasArs`', () => {
  it('la lista de códigos de cotejo es exactamente la del contrato', () => {
    expect(J(A['AA_CODIGOS_COTEJO'])).toEqual(CODIGOS);
  });
  it('cada código de cotejo vuelve tal cual; el monto leído solo acompaña a «monto_distinto» y solo si es un entero positivo', () => {
    for (const c of CODIGOS) expect((a('aaResultadoCotejo')(cotejo(c)) as Rep)['codigo']).toBe(c);
    expect(J(a('aaResultadoCotejo')(cotejo('monto_distinto', { montoLeidoCentavos: 1000000 })))).toEqual({ codigo: 'monto_distinto', montoLeidoCentavos: 1000000 });
    for (const m of [0, -1, 1.5, '1000000', null]) expect((a('aaResultadoCotejo')(cotejo('monto_distinto', { montoLeidoCentavos: m })) as Rep)['montoLeidoCentavos']).toBeNull();
    expect((a('aaResultadoCotejo')(cotejo('ok', { montoLeidoCentavos: 1000000 })) as Rep)['montoLeidoCentavos']).toBeNull();
  });
  it('NEGADO: un código que no es de la lista, un 409, un 400, una caída o un cuerpo ilegible son «sin_cotejo»', () => {
    const SIN = { codigo: 'sin_cotejo', montoLeidoCentavos: null };
    for (const r of [cotejo('acreditado'), cotejo('OK'), cotejo(''), { statusCode: 200, body: { codigo: 7 } }, { statusCode: 409, body: { error: 'cerrado' } }, { statusCode: 409, body: { codigo: 'ok' } }, { statusCode: 400, body: { codigo: 'ok' } }, { statusCode: 500 }, { statusCode: 502, body: {} }, { statusCode: 200, body: 'no es json' }, { statusCode: 200, body: [1] }, { body: { codigo: 'ok' } }, null, undefined, 'texto']) expect(J(a('aaResultadoCotejo')(r))).toEqual(SIN);
  });
  it('el pedido: abierto válido, ya coincide, vencido, en revisión; el 409 «cerrado» es «cerrado» y cualquier otro 409 o la caída es «problema»', () => {
    expect(J(a('aaResultadoPedir')(abierto()))).toEqual({ tipo: 'abierto', alias: ALIAS, montoCentavos: MONTO, venceMs: AHORA + 30 * 60000, titular: '', enlace: '' });
    for (const [estado, tipo] of [['ok', 'ok'], ['vencido', 'vencido'], ['en_revision', 'en_revision']]) expect(J(a('aaResultadoPedir')({ statusCode: 200, body: { estado } }))).toEqual({ tipo });
    expect(J(a('aaResultadoPedir')({ statusCode: 409, body: { error: 'cerrado' } }))).toEqual({ tipo: 'cerrado' });
    for (const r of [{ statusCode: 409, body: { error: 'otro' } }, { statusCode: 400, body: { error: 'cerrado' } }, { statusCode: 500 }, { statusCode: 200, body: { estado: 'otro' } }, { statusCode: 200, body: 'no es json' }, null, undefined]) expect(J(a('aaResultadoPedir')(r))).toEqual({ tipo: 'problema' });
  });
  it('NEGADO: un abierto con alias, monto o vencimiento inválidos es «problema» (el servidor no es de fiar)', () => {
    for (const extra of [{ alias: 'abc' }, { alias: 'con espacios aaaa' }, { alias: 'a'.repeat(31) }, { alias: 12345678 }, { montoCentavos: 1250050 }, { montoCentavos: 0 }, { montoCentavos: -100 }, { montoCentavos: '1250000' }, { venceEn: 'mañana' }, { venceEn: 123 }]) expect(J(a('aaResultadoPedir')(abierto(extra)))).toEqual({ tipo: 'problema' });
  });
  it('NEGADO: un titular con punto interno (o con marcas o demasiado corto) se descarta; uno con punto y espacio pasa', () => {
    for (const t of ['Ana.Perez', 'S.R.L', 'Ab', 'Ana <b>', 'x'.repeat(61), 42]) expect((a('aaResultadoPedir')(abierto({ titular: t })) as Rep)['titular']).toBe('');
    expect((a('aaResultadoPedir')(abierto({ titular: '  Ana M. Perez  ' })) as Rep)['titular']).toBe('Ana M. Perez');
  });
  it('NEGADO: un enlace que no es https se descarta; uno https válido pasa', () => {
    for (const e of ['http://pago.ejemplo.test/x', 'javascript:alert(1)', 'ftp://pago.ejemplo.test', 'https://', 'https://a b', 123, '']) expect((a('aaResultadoPedir')(abierto({ enlace: e })) as Rep)['enlace']).toBe('');
    expect((a('aaResultadoPedir')(abierto({ enlace: 'https://pago.ejemplo.test/x' })) as Rep)['enlace']).toBe('https://pago.ejemplo.test/x');
  });
});

describe('los cuerpos y la lectura', () => {
  it('el teléfono del cuerpo es el de `from`, validado; sin pedido «wa_…» o con un teléfono raro no hay cuerpo', () => {
    expect(J(a('aaCuerpoPedir')(PEDIDO, FROM))).toEqual({ v: 1, pedidoId: PEDIDO, telefono: FROM });
    for (const [p, f] of [['abc', FROM], [PEDIDO, '+' + FROM], [PEDIDO, '1234567'], [PEDIDO, 'abc'], [undefined, FROM], [PEDIDO, undefined]]) expect(a('aaCuerpoPedir')(p, f)).toBeNull();
    expect(a('aaCuerpoCotejar')(PEDIDO, FROM, 'con espacio', true, {})).toBeNull();
    expect(J(a('aaCuerpoCotejar')(PEDIDO, FROM, 'wamid.X', true, { monto: 12500, alias: ALIAS }))).toEqual({ v: 1, pedidoId: PEDIDO, telefono: FROM, idMeta: 'wamid.X', legible: true, leido: { monto: 12500, alias: ALIAS, fecha: '', hora: '', operacion: '' } });
    expect((a('aaCuerpoCotejar')(PEDIDO, FROM, 'wamid.X', 'true', null) as Rep)['legible']).toBe(false);
  });
  it('la lectura toma el alias; sin alias, la cuenta de destino (el servidor compara exacto, nunca da un «ok» falso)', () => {
    const gem = (o: Rep): Rep => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(o) }] } }] });
    expect((a('aaLectura')(gem({ monto: '12500', alias: ALIAS })) as Rep)['leido']['alias']).toBe(ALIAS);
    expect((a('aaLectura')(gem({ monto: '12500', cuentaDestino: 'otra.cuenta.xx' })) as Rep)['leido']['alias']).toBe('otra.cuenta.xx');
    expect((a('aaLectura')(null) as Rep)['legible']).toBe(false);
  });
  it('pedir el alias: solo el botón con su id exacto, «pagar», o «confirmo» a secas con el pedido completo', () => {
    const aux = (p: boolean, q: boolean, s: boolean): Rep => ({ esPregunta: () => p, quierePagar: () => q, confirmoASecas: () => s });
    expect(a('AA_ID_PAGAR')).toBe('pedido:alias');
    expect(a('aaPideAlias')('pedido:alias', 'x', false, 'x', aux(true, false, false))).toBe(true);
    expect(a('aaPideAlias')('pedido:otro', 'pagar', true, 'pagar', aux(false, true, false))).toBe(false);
    expect(a('aaPideAlias')('', 'pagar', false, 'pagar', aux(false, true, false))).toBe(true);
    expect(a('aaPideAlias')('', 'pagar', false, '¿pagar?', aux(true, true, false))).toBe(false);
    expect(a('aaPideAlias')('', 'confirmo', true, 'Confirmo', aux(false, true, true))).toBe(true);
    expect(a('aaPideAlias')('', 'confirmo', false, 'Confirmo', aux(false, true, true))).toBe(false);
  });
});

describe('las decisiones (puras: ninguna llama a la derivación)', () => {
  const base = { pedidoId: PEDIDO, from: FROM, ahora: AHORA, usted: false };
  it('pedir: sin respuesta aún se pide al servidor, con el aviso planeado solo para las salidas que transfieren', () => {
    expect(J(D.decidirPedido({ ...base }))).toEqual({ tipo: 'alias_pedir', avisoMotivo: 'alias_problema', avisoSi: 'pedir_fallo', servidor: { ruta: 'pedirAliasArs', cuerpo: { v: 1, pedidoId: PEDIDO, telefono: FROM } }, cancelarCobro: false });
  });
  it('pedir: abierto da el texto con el alias, el monto y los minutos (entre 1 y 30), en tú y en usted', () => {
    const r = J(D.decidirPedido({ ...base, aliasPedir: abierto({ venceEn: vence(45) }) })) as Rep;
    expect(r['tipo']).toBe('alias_texto');
    expect(r['texto']).toContain(ALIAS);
    expect(r['texto']).toContain('ARS 12.500');
    expect(r['texto']).toContain('30 minutos');
    expect(r['texto']).toContain('transfiere');
    expect(r['patch']).toEqual({ aliasEstado: 'abierto', aliasVenceMs: AHORA + 45 * 60000, aliasMontoCent: MONTO, aliasAr: ALIAS });
    expect((J(D.decidirPedido({ ...base, aliasPedir: abierto({ venceEn: vence(-5) }) })) as Rep)['texto']).toContain('1 minutos');
    expect((J(D.decidirPedido({ ...base, usted: true, aliasPedir: abierto() })) as Rep)['texto']).toContain('transfiera');
  });
  it('pedir: el 409 «cerrado» no promete nada; vencido, en revisión, caída y cuerpo inválido pasan con recepción con su motivo', () => {
    expect(J(D.decidirPedido({ ...base, aliasPedir: { statusCode: 409, body: { error: 'cerrado' } } }))).toEqual({ tipo: 'alias_cerrado', aviso: null, avisoSi: 'pedir_fallo' });
    const motivo = (r: unknown): unknown => (J(D.decidirPedido({ ...base, aliasPedir: r })) as Rep)['motivo'];
    expect(motivo({ statusCode: 200, body: { estado: 'vencido' } })).toBe('alias_vencido');
    expect(motivo({ statusCode: 200, body: { estado: 'en_revision' } })).toBe('alias_en_revision');
    for (const r of [null, { statusCode: 500 }, { statusCode: 409, body: { error: 'otro' } }, abierto({ alias: 'abc' })]) expect(motivo(r)).toBe('alias_problema');
    expect((J(D.decidirPedido({ ...base, pedidoId: 'abc' })) as Rep)['motivo']).toBe('alias_problema');
  });
  it('el comprobante, por cada código: coincide, monto distinto, alias distinto, ilegible y los que pasan con recepción', () => {
    const e = { aliasMontoCent: MONTO, aliasAr: ALIAS, ahora: AHORA };
    const dec = (r: unknown, extra: Rep = {}): Rep => J(D.decidirComprobante({ ...e, respCotejo: r, ...extra })) as Rep;
    expect(dec(cotejo('ok'))).toMatchObject({ tipo: 'comprobante', resultado: 'cuadra', totalTexto: 'ARS 12.500', aviso: { clave: 'alias_ok', repetido: false, motivo: 'pago por alias: el comprobante llegó y los datos coinciden con el pedido (ARS 12.500)' }, patch: { aliasEstado: 'fin', comprobanteMs: AHORA } });
    expect(dec(cotejo('monto_distinto', { montoLeidoCentavos: 1000000 }))).toMatchObject({ tipo: 'comprobante_pedir', resultado: 'reintentar', diferencia: 'el comprobante dice ARS 10.000 y tu pedido es de ARS 12.500' });
    expect(dec(cotejo('monto_distinto'))['diferencia']).toBe('el monto no coincide con el de tu pedido (ARS 12.500)');
    expect(dec(cotejo('alias_distinto'))['diferencia']).toBe('el comprobante no muestra el alias esperado (' + ALIAS + ')');
    expect(dec(cotejo('ilegible'))).toMatchObject({ tipo: 'comprobante_pedir', resultado: 'ilegible' });
    expect(dec(cotejo('repetido'))).toEqual({ tipo: 'derivar', motivo: 'comprobante_ya_visto', extras: { patch: {} } });
    expect(dec(cotejo('vencido'))['motivo']).toBe('alias_vencido');
    expect(dec(cotejo('en_revision'))['motivo']).toBe('alias_en_revision');
  });
  it('NEGADO: el 409 «cerrado», la caída, un código desconocido y un cotejo que no corrió pasan con recepción (nunca «ok»)', () => {
    const e = { aliasMontoCent: MONTO, aliasAr: ALIAS, ahora: AHORA };
    for (const r of [{ statusCode: 409, body: { error: 'cerrado' } }, { statusCode: 500 }, { statusCode: 502 }, null, undefined, cotejo('acreditado')]) {
      const x = J(D.decidirComprobante({ ...e, respCotejo: r })) as Rep;
      expect(x['tipo']).toBe('derivar');
      expect(x['motivo']).toBe('comprobante_sin_cotejo');
    }
  });
  it('NEGADO, en voz alta: sin dependencias, sin decisiones del flujo, sin entrada o sin hora la pieza falla', () => {
    expect(() => a('aaCrear')({})).toThrow(/faltan frase, monto o textoDeAlias/);
    expect(() => a('aaPideAlias')('', 'pagar', true, 'pagar')).toThrow(/aux/);
    expect(() => D.decidirPedido(null)).toThrow();
    expect(() => D.decidirComprobante(undefined)).toThrow();
    expect(() => D.decidirPedido({ pedidoId: PEDIDO, from: FROM, aliasPedir: abierto() })).toThrow(/hora actual/);
  });
});

describe('NEGADO: la prohibición 3, ningún texto de la pieza afirma un pago', () => {
  const PROHIBIDAS = A['CB_PROHIBIDAS'] as RegExp;
  const AFIRMA_PAGO = /acredit|verificad|recib\w*\s+(?:tu|su|el)\s+pago|pago\s+(?:ya\s+)?(?:recibid|confirmad|aprobad)/i;
  it('el control: la lista prohibida SÍ reconoce «acreditado», «verificado» y «recibimos tu pago»', () => {
    for (const malo of ['pago acreditado', 'Tu pago fue verificado', 'Recibimos tu pago', 'el pago fue acreditado']) expect(PROHIBIDAS.test(malo)).toBe(true);
  });
  it('todo lo que la pieza arma, en toda la rejilla de códigos y de montos, pasa la lista prohibida y no afirma un pago', () => {
    const textos: string[] = Object.values(FRASES).map((f) => f.replace(/\{[A-Z][A-Z0-9_]*\}/g, 'ARS 12.500'));
    const e = { ahora: AHORA };
    for (const c of [...CODIGOS, 'acreditado']) for (const m of [MONTO, 0]) for (const al of [ALIAS, '']) for (const lei of [1000000, undefined]) {
      const x = J(D.decidirComprobante({ ...e, respCotejo: cotejo(c, lei === undefined ? {} : { montoLeidoCentavos: lei }), aliasMontoCent: m, aliasAr: al })) as Rep;
      for (const t of [x['diferencia'], x['aviso']?.['motivo']]) if (typeof t === 'string' && t !== '') textos.push(t);
    }
    for (const u of [false, true]) for (const r of [{ statusCode: 200, body: { estado: 'ok' } }, abierto(), abierto({ titular: 'Casa Prueba', enlace: 'https://pago.ejemplo.test/x' })]) textos.push((J(D.decidirPedido({ ...base0(u), aliasPedir: r })) as Rep)['texto']);
    expect(textos.length).toBeGreaterThan(20);
    for (const t of textos) { expect(PROHIBIDAS.test(t), t).toBe(false); expect(AFIRMA_PAGO.test(t), t).toBe(false); }
  });
  it('el código de la pieza no trae una frase de pago (las frases son dato) ni red, reloj ni `require`', () => {
    const fuente = readFileSync(new URL('../../../../Flujos/src/modulos/cobros/alias-ars.js', import.meta.url), 'utf8');
    const codigo = fuente.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    expect(codigo).not.toMatch(/acreditad|recibimos|verificado/i);
    expect(codigo).not.toMatch(/require\(|Date\.now|new Date\(|fetch\(|Math\.random|\$http|import /);
  });
});
function base0(usted: boolean): Rep { return { pedidoId: PEDIDO, from: FROM, ahora: AHORA, usted }; }
