/**
 * Correcciones de Silvana del 19/12/2026 (noche) sobre la implementación del carril código (mandan sobre su batería y su instructivo):
 *  - ENVÍOS A ARGENTINA: solo Andreani, Buspack, Centerpack, Balut y Flecha Carga; sin Vía Cargo y sin pasero ni Aguas Blancas por defecto. Si el cliente nombra un «pasero»: no se busca como producto y pasa con recepción (aviso + botón).
 *  - PAGOS: Bolivia solo QR; Argentina solo transferencia por alias (sin Mercado Pago).
 *  - TRATO: «tú» en los dos países (sin voseo).
 *  - QR ABIERTO: «anula mi pedido» lo anula el asistente SOLO si el cliente no envió comprobante; con comprobante (o en revisión) pasa con recepción.
 *  - Con el comprobante enviado nunca sale «Con gusto. Si necesitas algo más…».
 * Mensajes por conversación: 0 agregados. Se prueba NEGANDO.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, AHORA, CARPETA, catalogoOk, crear, hablar, mTexto, mToque, modelo, modeloSano, panelConQr, textos, BILLETERA, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const J = (x: unknown): string => JSON.stringify(x);
const DATOS = JSON.parse(readFileSync(join(CARPETA, '../../../admin/scripts/datos/casa-bermejo/config-base.json'), 'utf8')) as Rep;
const TODOS = Object.values({ ...DATOS['frases'], ...DATOS['frasesSalida'], ...DATOS['textos'] }).filter((x) => typeof x === 'string') as string[];
const planDe = (t: Turno): Rep => ((t.porNodo['Decidir turno'] ?? [])[0]?.['plan'] ?? {}) as Rep;
const ficha = (m: Mund, de = ANA): Rep => ((m.sd['casabermejo'] ?? {}) as Rep)[de] ?? {};
const idBoton = (t: Turno): string => /"id":"(pedido:confirmar:[a-z0-9]+)"/.exec(t.mensajes.map((x) => J(x.payload)).join(' '))?.[1] ?? 'pedido:confirmar:sin-boton';
const PIEZA_AR = { id: 'aire-tcl-12-btu', nombre: 'Aire acondicionado TCL 12.000 BTU', descripcion: 'Aire', area: 'Climatización · Split', precio: 526000, precioCentavos: 52600000, moneda: 'ARS', stock: 10, disponible: true, activo: true };
const mundoAr = (): Mund => crear({ catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never) });

function conQr(despues: Opciones['modeloDice']): Mund {
  const sano = modeloSano((t) => ({ nombre: t }));
  let qr = false;
  const m = crear({ modeloDice: ((ll: never) => (qr ? (typeof despues === 'function' ? (despues as (x: never) => unknown)(ll) : despues) : sano(ll))) as Opciones['modeloDice'] });
  hablar(m, ANA, mTexto('quiero una billetera'));
  hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
  const resumen = hablar(m, ANA, mTexto('Ana Pérez 4412345 71234567'));
  hablar(m, ANA, mToque(idBoton(resumen), 'Confirmar pedido'));
  qr = true;
  m.dobles['Traer configuración'] = () => panelConQr(450);
  return m;
}

describe('textos del comercio tras las correcciones de Silvana', () => {
  it('Argentina: solo las 5 empresas; sin Vía Cargo, pasero, Aguas Blancas ni Mercado Pago en ningún texto de envíos o pago', () => {
    const de = [DATOS['frases']['d.envioArgentinaTu'], DATOS['frases']['d.envioArgentinaUsted'], DATOS['textos']['textoEnvios'], DATOS['frasesSalida']['g.pagoArTu'], DATOS['frasesSalida']['g.pagoArUsted']] as string[];
    for (const x of de) { expect(x).not.toMatch(/Vía Cargo|Via Cargo|pasero|Aguas Blancas|Mercado Pago/i); }
    expect(DATOS['frases']['d.envioArgentinaTu']).toMatch(/Andreani, Buspack, Centerpack, Balut o Flecha Carga/);
    // Orden de Andres del 23/12/2026 (reemplaza a «transferencia a alias»): en Argentina el pago lo coordina recepción, en pesos y con el total antes del despacho.
    expect(DATOS['frasesSalida']['g.pagoArTu']).toMatch(/en pesos argentinos \(ARS\), el total antes del despacho, y lo coordina recepción/);
    expect(DATOS['frasesSalida']['g.pagoArTu']).not.toMatch(/alias|te paso los datos/i);
  });
  it('trato «tú»: ningún texto fijo de los atajos usa voseo', () => {
    for (const k of ['g.grupoTu', 'g.despedidaTu', 'g.retomarTu', 'g.costoPedidoTu', 'g.pagoArTu', 'g.plazoDespacho']) expect(DATOS['frasesSalida'][k], k).not.toMatch(/\b(tenés|querés|podés|decime|escribime|contame|acá|vos)\b/i);
    expect(DATOS['frases']['d.envioArgentinaTu']).not.toMatch(/\b(tenés|querés|podés|vos)\b/i);
    expect(TODOS.length).toBeGreaterThan(10);
  });
});

describe('Bolivia: el pago es únicamente por QR en Bs (corrección de Silvana, punto 3)', () => {
  it('NEGADA: ningún texto del comercio dirigido a Bolivia dice «transferencia» ni «efectivo»; `pago_especial` está una sola vez en las derivaciones y sin transferencia', () => {
    expect(DATOS['derivacionIntros']['pago_especial']).not.toMatch(/transferencia|efectivo/i);
    expect(DATOS['derivacionIntros']['pago_especial']).toMatch(/pago es total/);
    const bo = [...Object.entries(DATOS['frases']), ...Object.entries(DATOS['frasesSalida']), ...Object.entries(DATOS['derivacionIntros']), ...Object.entries(DATOS['motivosAviso'] ?? {})]
      .filter(([k, v]) => typeof v === 'string' && !/Argentina|AR\b|Ar(?:Tu|Usted)|_ar|pedido_ar|alias|envioProvincia/.test(k) && !/Argentina|pesos argentinos|ARS/.test(String(v))) as [string, string][];
    expect(bo.length).toBeGreaterThan(50);
    for (const [k, v] of bo) { if (/^(?:b\.prompt|f\.catalogoExcluir)/.test(k)) continue; expect(v, k).not.toMatch(/transferencia|efectivo/i); }
  });
  it('NEGADA (en el flujo): un número +591 que pregunta por el pago no recibe «transferencia» ni «efectivo»', () => {
    const m = crear({});
    for (const q of ['¿cómo se paga?', '¿aceptan transferencia?', '¿puedo pagar en efectivo?']) {
      const t = hablar(m, ANA, mTexto(q));
      const dicho = textos(t).join(' ');
      expect(dicho.replace(new RegExp(q.replace(/[?¿]/g, ''), 'i'), '')).not.toMatch(/transferencia bancaria|por transferencia|en efectivo|efectivo al/i);
    }
  });
});

describe('config-base.json entero: ni Vía Cargo, ni Mercado Pago, ni Aguas Blancas, ni voseo en lo que ve el cliente (corrección de Silvana)', () => {
  const textosVisibles = (): [string, string][] => {
    const r: [string, string][] = [];
    const ir = (v: unknown, ruta: string): void => {
      if (typeof v === 'string') r.push([ruta, v]);
      else if (Array.isArray(v)) v.forEach((x, i) => ir(x, ruta + '[' + i + ']'));
      else if (v !== null && typeof v === 'object') for (const [k, x] of Object.entries(v as Rep)) ir(x, ruta ? ruta + '.' + k : k);
    };
    // Quedan fuera el prompt del modelo (promptVoz* y `vozDeConsola`, las frases que llenan sus marcas; son de otro frente y SOLO describen reglas), la lista de exclusión del catálogo y los lugares de envío (datos de búsqueda, no texto al cliente).
    for (const [k, v] of Object.entries(DATOS)) if (!/^promptVoz/.test(k) && k !== 'vozDeConsola' && k !== 'catalogoExterno') ir(v, k);
    return r.filter(([ruta]) => !/catalogoExcluir/.test(ruta));
  };
  it('NEGADA: ningún texto visible nombra Vía Cargo, Mercado Pago ni Aguas Blancas', () => {
    const t = textosVisibles();
    expect(t.length).toBeGreaterThan(300);
    for (const [ruta, v] of t) expect(v, ruta).not.toMatch(/V[ií]a Cargo|Mercado ?Pago|Aguas Blancas/i);
  });
  it('NEGADA: ningún texto visible usa voseo (vos, tenés, querés, podés, preferís, decime, contame, escribime, acá…)', () => {
    for (const [ruta, v] of textosVisibles()) expect(v, ruta).not.toMatch(/\b(?:vos|tenés|querés|podés|preferís|sabés|decime|contame|escribime|pasame|mirá|fijate|acá|sos)\b/i);
  });
});

describe('«pasero» (Argentina): no es un producto; pasa con recepción', () => {
  it('«si tengo un pasero»: plan derivar, un aviso y el botón; no cambia el pedido a retiro', () => {
    const m = mundoAr();
    const t = hablar(m, ARGENTINO, mTexto('Si tengo un pasero'));
    expect(planDe(t)).toMatchObject({ tipo: 'derivar', motivo: 'quiere_hablar' });
    expect(t.avisos).toHaveLength(1);
    expect(t.mensajes.some((x) => /cta_url/.test(J(x.payload)))).toBe(true);
    expect(textos(t).join(' ')).not.toMatch(/pasero propio|Aguas Blancas|Vía Cargo/i);
    expect(J(ficha(m, ARGENTINO)['entrega'] ?? {})).not.toMatch(/retiro|recojo/i);
  });
  it('NEGADA: sin la palabra «pasero» no se deriva', () => {
    const t = hablar(mundoAr(), ARGENTINO, mTexto('¿Cuánto cuesta el aire TCL de 12.000?'));
    expect(planDe(t)['tipo']).not.toBe('derivar');
  });
});

describe('QR abierto + «anula mi pedido»: el asistente anula solo si no hay comprobante', () => {
  it('AFIRMADA: sin comprobante, plan `qr_anular`', () => {
    const m = conQr(modelo('Entendido.', { lineas: [] }));
    const t = hablar(m, ANA, mTexto('anula mi pedido por favor'));
    expect(planDe(t)['tipo']).toBe('qr_anular');
  });
  it('NEGADA: con el comprobante ya enviado, pasa con recepción (aviso + botón) y no se anula nada', () => {
    const m = conQr(modelo('Entendido.', { lineas: [] }));
    ficha(m)['comprobanteMs'] = AHORA - 5 * 60_000;
    const antes = J(ficha(m)['carrito']);
    const t = hablar(m, ANA, mTexto('anula mi pedido por favor'));
    expect(planDe(t)).toMatchObject({ tipo: 'derivar', motivo: 'pago_y_anula' });
    expect(t.avisos).toHaveLength(1);
    expect(t.llamadas.ingesta.map((x) => String(x['evento'] ?? ''))).not.toContain('cobro_cancelado');
    expect(J(ficha(m)['carrito'])).toBe(antes);
  });
});

describe('QR abierto + cambio de entrega o de carrito: con comprobante o en revisión NO se anula el cobro (corrección 5 de Silvana)', () => {
  const sano = modeloSano((t) => ({ nombre: t }));
  const qrAbierto = (conLlaveroDespues = true): Mund => {
    let qr = false;
    const conLlavero = modelo('Anoté tu llavero.', { lineas: [...BILLETERA, { id: 'llavero-llama', cantidad: 1 }] }) as (x: never) => unknown;
    const m = crear({ modeloDice: ((ll: never) => (qr ? conLlavero(ll) : sano(ll))) as Opciones['modeloDice'] });
    hablar(m, ANA, mTexto('quiero una billetera'));
    hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
    const resumen = hablar(m, ANA, mTexto('Ana Pérez 4412345 71234567'));
    hablar(m, ANA, mToque(idBoton(resumen), 'Confirmar pedido'));
    qr = conLlaveroDespues;
    m.dobles['Traer configuración'] = () => panelConQr(450);
    return m;
  };
  const cambios: [string, string][] = [['entrega', 'mejor que me lo envíen'], ['carrito', 'quiero también un llavero']];
  for (const [que, frase] of cambios) for (const [estado, campo] of [['comprobante enviado', 'comprobanteMs'], ['en revisión (no coincide)', 'avisoNoCuadraMs']] as [string, string][]) {
    it(`NEGADA, cambio de ${que} con ${estado}: pasa con recepción (aviso + botón); el cobro, el QR y el pedido quedan intactos`, () => {
      const m = qrAbierto();
      ficha(m)[campo] = AHORA - 3 * 60_000;
      const qrAntes = J([ficha(m)['qrHastaMs'], ficha(m)['qrCarrito'], ficha(m)['carrito'], ficha(m)['entrega']]);
      const t = hablar(m, ANA, mTexto(frase));
      expect(t.avisos).toHaveLength(1);
      expect(t.mensajes.some((x) => /cta_url/.test(J(x.payload)))).toBe(true);
      expect(t.llamadas.ingesta.map((x) => String(x['evento'] ?? ''))).not.toContain('cobro_cancelado');
      expect(J([ficha(m)['qrHastaMs'], ficha(m)['qrCarrito'], ficha(m)['carrito'], ficha(m)['entrega']])).toBe(qrAntes);
    });
  }
  it('AFIRMADA, cambio de entrega sin comprobante: se anula el cobro como siempre', () => {
    const m = qrAbierto(false);
    const t = hablar(m, ANA, mTexto('mejor que me lo envíen'));
    expect(t.llamadas.ingesta.map((x) => String(x['evento'] ?? ''))).toContain('cobro_cancelado');
  });
});

describe('textos fijos que nombran el destino del cliente o ninguno, y el saludo del Live solo con señal del Live', () => {
  it('Bolivia: «¿envían a Oruro?» dice Oruro; «¿realizan envíos?» no nombra ningún destino; nunca «Potosí, La Paz»', () => {
    const conLugar = textos(hablar(crear({}), ANA, mTexto('¿Envían a Oruro?'))).join(' ');
    expect(conLugar).toMatch(/enviamos a Oruro y a toda Bolivia/);
    expect(conLugar).not.toMatch(/Potos[ií]|La Paz/);
    const sin = textos(hablar(crear({}), ANA, mTexto('¿Realizan envíos?'))).join(' ');
    expect(sin).toMatch(/enviamos a toda Bolivia/);
    expect(sin).not.toMatch(/Potos[ií]|La Paz|Oruro/);
  });
  it('Argentina: «¿envían a Salta?» dice Salta; «¿realizan envíos?» no nombra ningún destino; nunca «Buenos Aires»', () => {
    const conLugar = textos(hablar(mundoAr(), ARGENTINO, mTexto('¿Envían a Salta?'))).join(' ');
    expect(conLugar).toMatch(/enviamos a Salta y a toda Argentina/);
    expect(conLugar).not.toMatch(/Buenos Aires/);
    const sin = textos(hablar(mundoAr(), ARGENTINO, mTexto('¿Realizan envíos?'))).join(' ');
    expect(sin).toMatch(/enviamos a toda Argentina/);
    expect(sin).not.toMatch(/Buenos Aires|Salta/);
  });
  it('grupo: sin señal del Live sale el texto general; con «vengo del live» sale el saludo del Live; nunca «Live» sin señal', () => {
    const base = { grupoEnlace: 'https://chat.whatsapp.com/' + 'GrupoFicticioDePrueba' };
    const sin = textos(hablar(crear({ base }), ANA, mTexto('me pasas el link del grupo?'))).join(' ');
    expect(sin).toMatch(/GrupoFicticioDePrueba/);
    expect(sin).not.toMatch(/Live|bienvenido/i);
    const con = textos(hablar(crear({ base }), ANA, mTexto('vengo del live, me pasas el link del grupo?'))).join(' ');
    expect(con).toMatch(/bienvenido desde el Live/);
  });
});

describe('después del comprobante nunca sale «Con gusto. Si necesitas algo más»', () => {
  it('con una derivación reciente y un comprobante reciente, ese texto no sale', () => {
    const m = crear({ modeloDice: modelo('Claro, te ayudo.', { lineas: [] }) });
    hablar(m, ANA, mTexto('hola'));
    Object.assign(ficha(m), { derivadoMs: AHORA - 60_000, comprobanteMs: AHORA - 120_000 });
    const t = hablar(m, ANA, mTexto('ya realicé la compra'));
    expect(textos(t).join(' ')).not.toMatch(/Con gusto\. Si necesitas algo más/);
  });
});
