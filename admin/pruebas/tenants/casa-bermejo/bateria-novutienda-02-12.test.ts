/**
 * BATERÍA (02/12/2026): los mensajes EXACTOS que hoy envía el sitio de NovuTienda, contra el flujo construido de Casa Bermejo.
 * Sin acomodar la prueba: si el flujo hace otra cosa, el caso falla y el texto real queda en el mensaje de error. Datos ficticios.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { ARGENTINO, ANA, catalogoOk, crear, hablar, modelo, mTexto, mToque, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const JS = (x: unknown): string => JSON.stringify(x);
const cuerpos = (t: Turno): string => t.mensajes.map((x) => x.cuerpo).join('\n---\n');
const todo = (t: Turno): string => cuerpos(t) + '\n' + t.mensajes.map((x) => JS(x.payload)).join('\n');
const SIN_PAGO = /pago acreditado|pago verificado|recib[ií]mos? tu pago|acreditad[oa]|verificad[oa]/i;
const ENLACE = 'https://tienda.ejemplo.test/catalogo';
const CEL_BO = '71234567';
const CEL_AR = ['11', '5555', '0101'].join('');

const T1 = 'Hola, quiero comprar estos productos:\n1 x Aire acondicionado TCL 12.000 BTU (cód. aire-tcl-12-btu): Bs 3.470 c/u, subtotal Bs 3.470\nTotal referencial: Bs 3.470\nEl precio final y el envío se confirman por WhatsApp';
const T2 = 'Hola, quiero comprar estos productos:\n2 x Microondas Premier 20 litros (cód. microondas-premier-20-lt): $ 131.000 c/u, subtotal $ 262.000\nTotal referencial: $ 262.000\nEl precio final y el envío se confirman por WhatsApp';

const prod = (id: string, nombre: string, area: string, precio: number, moneda: string, extra: Rep = {}) => ({ id, nombre, descripcion: nombre, area, precio, precioCentavos: Math.round(precio * 100), moneda, stock: 10, disponible: true, activo: true, ...extra });
const AIRE = (bo = 3470, ar = 526000) => ({ bo: prod('aire-tcl-12-btu', 'Aire acondicionado TCL 12.000 BTU', 'Climatización · Split', bo, 'BOB'), ar: prod('aire-tcl-12-btu', 'Aire acondicionado TCL 12.000 BTU', 'Climatización · Split', ar, 'ARS') });
const MICRO = (bo = 980, ar = 131000) => ({ bo: prod('microondas-premier-20-lt', 'Microondas Premier 20 litros', 'Electrodomésticos · Cocina', bo, 'BOB'), ar: prod('microondas-premier-20-lt', 'Microondas Premier 20 litros', 'Electrodomésticos · Cocina', ar, 'ARS') });
const catBo = (xs: Rep[]) => catalogoOk({}, xs as never);
const catAr = (xs: Rep[]) => catalogoOk({ mercado: 'AR', moneda: 'ARS' }, xs as never);
const BASE = { enlaceCatalogo: ENLACE };
const mundo = (catalogo: Opciones['catalogo'], o: Opciones = {}): Mund => crear({ catalogo, ...o, base: { ...BASE, ...(o.base ?? {}) } });
const ficha = (m: Mund, tel = ANA): Rep => ((m.sd['casabermejo'] ?? {}) as Record<string, Rep>)[tel] ?? {};
const idConfirmar = (t: Turno): string => /"id":"(pedido:confirmar:[a-z0-9]+)"/.exec(t.mensajes.map((x) => JS(x.payload)).join(' '))?.[1] ?? 'pedido:confirmar:sin-boton';
const hayQr = (t: Turno): boolean => t.mensajes.some((x) => x.tipo === 'image' && /qr/i.test(JS(x.payload)));
const eventos = (t: Turno): string[] => t.llamadas.ingesta.map((x) => String(x['evento'] ?? ''));
const sano = () => modelo('Listo.') as Opciones['modeloDice'];
const botones = (t: Turno): string[] => t.mensajes.flatMap((x) => ((x.payload['interactive'] as Rep | undefined)?.['action']?.buttons ?? []).map((b: Rep) => String(b.reply.id)));
const lineas = (m: Mund, tel = ANA): [string, number][] => ((ficha(m, tel)['carrito'] ?? []) as Rep[]).map((l) => [l.id, l.cantidad]);

describe('1. T1 desde 591', () => {
  it('reconoce producto y cantidad, precio vivo, Bs, avanza a elegir entrega', () => {
    const m = mundo(catBo([AIRE().bo]), { modeloDice: sano() });
    const t = hablar(m, ANA, mTexto(T1));
    const c = todo(t);
    expect(lineas(m), c).toEqual([['aire-tcl-12-btu', 1]]);
    expect(c).toContain('3.470');
    expect(c).toMatch(/Bs/);
    expect(c).not.toMatch(/ARS|\$ /);
    expect(botones(t), c).toContain('entrega:retiro');
  });
  it('cambio de precio: usa el vivo (4.100) y no el del texto', () => {
    const m = mundo(catBo([AIRE(4100).bo]), { modeloDice: sano() });
    const t = hablar(m, ANA, mTexto(T1));
    const c = cuerpos(t);
    expect(c, c).toContain('4.100');
    expect(c, c).not.toContain('3.470');
    // informativo: dice que cambió?
    expect(c, 'no avisa que el precio cambió: ' + c).toMatch(/no coinciden con los del cat[aá]logo de hoy/i);
    expect(c, c).not.toMatch(/precios actualizados/i);
  });
});

describe('2. T2 desde 54', () => {
  it('2 unidades, ARS, total 262.000, el «$» no se confunde con Bs', () => {
    const m = mundo(catAr([MICRO().ar]), { modeloDice: sano() });
    const t = hablar(m, ARGENTINO, mTexto(T2));
    const c = todo(t);
    expect(lineas(m, ARGENTINO), c).toEqual([['microondas-premier-20-lt', 2]]);
    expect(c).toContain('262.000');
    expect(c).not.toMatch(/\bBs\b/);
    expect(botones(t), c).toContain('entrega:retiro');
  });
  it('otro precio vivo AR (140.000): usa el vivo, total 280.000', () => {
    const m = mundo(catAr([MICRO(980, 140000).ar]), { modeloDice: sano() });
    const t = hablar(m, ARGENTINO, mTexto(T2));
    const c = cuerpos(t);
    expect(c, c).toContain('280.000');
    expect(c, c).not.toContain('262.000');
  });
});

describe('3. T2 (pesos) desde 591', () => {
  it('cobra en Bs con el precio vivo de BO (980 x 2 = 1.960), sin mezclar monedas', () => {
    const m = mundo(catBo([MICRO().bo]), { modeloDice: sano() });
    const t = hablar(m, ANA, mTexto(T2));
    const c = cuerpos(t);
    expect(lineas(m), c).toEqual([['microondas-premier-20-lt', 2]]);
    expect(c, c).toContain('1.960');
    // B18 (botón de Andres del 15/12/2026): el mismo mensaje explica por qué se atiende en Bs; fuera de esa frase, ningún monto ni moneda de pesos.
    const frase = /Tu carrito venía en pesos argentinos \(ARS\)\. Como nos escribes desde un número de Bolivia, te atiendo en bolivianos \(Bs\)[^.]*\./;
    expect(c, c).toMatch(frase);
    expect(c.replace(frase, ''), c).not.toMatch(/262\.000|131\.000|ARS|\$ /);
  });
});

describe('4. producto sin existencia o fuera del catálogo', () => {
  const PROMESA = /te aviso|te avisamos|te llamamos|te escribir|lo consulto|luego te/i;
  it('disponible:false: no confirma pedido, sin promesas sin respaldo', () => {
    const a = AIRE().bo;
    const m = mundo(catBo([{ ...a, disponible: false, stock: 0 }, prod('otro', 'Aire TCL 18.000 BTU', 'Climatización · Split', 5000, 'BOB')]), { modeloDice: sano() });
    const t = hablar(m, ANA, mTexto(T1));
    const c = todo(t);
    expect(botones(t), c).not.toContain('entrega:retiro');
    expect(idConfirmar(t), c).toBe('pedido:confirmar:sin-boton');
    expect(c).not.toMatch(PROMESA);
    expect(lineas(m), c).toEqual([]);
  });
  it('ya no está en el catálogo: no confirma pedido', () => {
    const m = mundo(catBo([MICRO().bo]), { modeloDice: sano() });
    const t = hablar(m, ANA, mTexto(T1));
    const c = todo(t);
    expect(lineas(m), c).toEqual([]);
    expect(botones(t), c).not.toContain('entrega:retiro');
    expect(c).not.toMatch(PROMESA);
  });
});

describe('5. recorrido BO de recojo tras T1', () => {
  it('recojo → datos en un mensaje → resumen → confirmar → QR; sin frases de pago acreditado', () => {
    const m = mundo(catBo([AIRE().bo]), { modeloDice: sano() });
    hablar(m, ANA, mTexto(T1));
    const e = hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
    const d = hablar(m, ANA, mTexto('Ana Pérez 4412345 cel ' + CEL_BO));
    const r = todo(d);
    expect(r, r).toContain('Ana Pérez');
    expect(r, r).toContain('4412345');
    expect(r, r).toContain(CEL_BO);
    expect(r, r).toContain('Confirmar pedido');
    const q = hablar(m, ANA, mToque(idConfirmar(d), 'Confirmar pedido'));
    const c = todo(q);
    console.log('CASO5 entrega:', cuerpos(e), '\nCASO5 resumen:', cuerpos(d), '\nCASO5 QR:', c);
    expect(hayQr(q), c).toBe(true);
    expect(c).not.toMatch(SIN_PAGO);
    expect(eventos(q)).toContain('qr_enviado');
  });
});

// Orden de Andres del 23/12/2026: Casa Bermejo apagó el alias (`argentina-pago-con-recepcion-23-12.test.ts`); aquí se prueba la pieza común con el dato ENCENDIDO.
describe('6. recorrido AR de recojo tras T2', () => {
  it('pide nombre, documento y celular; confirmar → botón Pagar → alias (con y sin titular/enlace)', () => {
    for (const extra of [{ titular: 'Titular De Prueba', enlace: 'https://mpago.la/ejemplo' }, null]) {
      const m = mundo(catAr([MICRO().ar]), { modeloDice: sano(), base: { cobroPorAliasAr: true } });
      hablar(m, ARGENTINO, mTexto(T2));
      const e = hablar(m, ARGENTINO, mToque('entrega:retiro', 'Recojo en tienda'));
      expect(cuerpos(e), cuerpos(e)).toMatch(/nombre/i);
      const d = hablar(m, ARGENTINO, mTexto('Ana Pérez 30123456 ' + CEL_AR));
      const r = todo(d);
      expect(r, r).toContain('Confirmar pedido');
      const k = hablar(m, ARGENTINO, mToque(idConfirmar(d), 'Confirmar pedido'));
      const ck = todo(k);
      expect(ck, ck).toContain('pedido:alias');
      expect(ck).not.toMatch(SIN_PAGO);
      m.dobles['Avisar al servidor'] = () => ({ statusCode: 200, body: { estado: 'abierto', alias: 'tienda.ejemplo.ar', montoCentavos: 26200000, moneda: 'ARS', venceEn: new Date(m.ahora() + 30 * 60_000).toISOString(), reutilizado: false, ...(extra ?? {}) } }) as never;
      const p = hablar(m, ARGENTINO, mToque('pedido:alias', 'Pagar'));
      const c = cuerpos(p);
      console.log('CASO6 alias (' + (extra ? 'con' : 'sin') + '):', c);
      expect(c, c).toContain('tienda.ejemplo.ar');
      expect(c, c).toContain('262.000');
      expect(c).not.toMatch(SIN_PAGO);
      if (extra) { expect(c).toContain('Titular De Prueba'); expect(c).not.toMatch(/mpago|https:\/\//); }   // 23/12/2026, punto 2b: el enlace de pago no sale
    }
  });
});

describe('7. saludo', () => {
  const cat = (ar: boolean) => (ar ? catAr([AIRE().ar, MICRO().ar]) : catBo([AIRE().bo, MICRO().bo]));
  for (const [pais, tel, ar] of [['bo', ANA, false], ['ar', ARGENTINO, true]] as const) {
    it(`«Hola» desde ${pais}: botón con ?pais=${pais}, rubros sin conteos, sin «con IA»`, () => {
      const m = mundo(cat(ar), { base: { saludoConIA: false } });
      const t = hablar(m, tel, mTexto('Hola'));
      const c = todo(t);
      expect(c, c).toContain(ENLACE + '?pais=' + pais);
      expect(c, c).toContain('Ver catálogo');
      expect(cuerpos(t), c).not.toMatch(/\(\d+\)/);
      expect(cuerpos(t), c).not.toMatch(/con IA/);
    });
  }
  it('«¿eres un bot?» dice que es una inteligencia artificial', () => {
    const m = mundo(cat(false), { base: { saludoConIA: false } });
    const c = cuerpos(hablar(m, ANA, mTexto('¿eres un bot?')));
    expect(c, c).toMatch(/inteligencia artificial/);
    expect(c).not.toMatch(/no soy (un )?(bot|ia)|persona real|humano/i);
  });
});

describe('8. «Hola, tengo una consulta.»', () => {
  it('responde con saludo/ayuda; no es nombre ni pedido', () => {
    const m = mundo(catBo([AIRE().bo, MICRO().bo]), { modeloDice: sano(), base: { saludoConIA: false } });
    const t = hablar(m, ANA, mTexto('Hola, tengo una consulta.'));
    const c = cuerpos(t);
    expect(c, c).not.toMatch(/¡Hola, (Tengo|Una|Consulta)/i);
    expect(c, c).not.toMatch(/Confirmar pedido/);
    expect(lineas(m), c).toEqual([]);
    expect(ficha(m)['entrega']?.['nombre'] ?? '', c).toBe('');
    expect(c.length, 'respuesta vacía').toBeGreaterThan(10);
    expect(c, c).toMatch(/Bienvenido|asistente virtual|producto|ayud/i);
  });
});

describe('9. consulta de «aires» con 2 o más modelos', () => {
  it('viñetas, uno por línea, moneda del país', () => {
    const aires = (ar: boolean) => [prod('a1', 'AIRE TCL 12 BTU', 'Climatización · Split', ar ? 345100 : 3451, ar ? 'ARS' : 'BOB'), prod('a2', 'AIRE TCL 18 BTU', 'Climatización · Split', ar ? 499800 : 4998, ar ? 'ARS' : 'BOB'), prod('tv', 'Televisor 43', 'Televisores · Smart', ar ? 390000 : 3900, ar ? 'ARS' : 'BOB')];
    const bo = cuerpos(hablar(mundo(catBo(aires(false))), ANA, mTexto('quiero ver aires')));
    expect(bo, bo).toContain('• AIRE TCL 12 BTU — Bs 3.451');
    expect(bo, bo).toContain('• AIRE TCL 18 BTU — Bs 4.998');
    expect(bo).not.toMatch(/ARS/);
    const ar = cuerpos(hablar(mundo(catAr(aires(true))), ARGENTINO, mTexto('quiero ver aires')));
    expect(ar, ar).toContain('• AIRE TCL 12 BTU — $ 345.100');
    expect(ar).not.toMatch(/\bBs\b/);
  });
});

describe('10. T1 dos veces seguidas', () => {
  it('no duplica líneas ni crea dos pedidos', () => {
    const m = mundo(catBo([AIRE().bo]), { modeloDice: sano() });
    const a = hablar(m, ANA, mTexto(T1));
    const b = hablar(m, ANA, mTexto(T1));
    console.log('CASO10 segunda respuesta:', cuerpos(b));
    expect(lineas(m), cuerpos(b)).toEqual([['aire-tcl-12-btu', 1]]);
    const nuevos = [...eventos(a), ...eventos(b)].filter((e) => /pedido_creado|pedido_nuevo|pedido_confirmado/.test(e));
    expect(nuevos.length, JS(nuevos)).toBeLessThanOrEqual(1);
    expect(ficha(m)['aparte'], 'la segunda copia creó un pedido «aparte»').not.toBe(true);
  });
});
