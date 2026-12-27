/**
 * PR «carrito con paréntesis en el nombre y entrega de recojo» (30/11/2026), meta cerrada «BERMEJO_meta-cerrada-pr-carrito-con-parentesis». Corre el JSON versionado con el n8n de mentira.
 *   A (1 a 5). La línea «N x nombre (cód. código)» del sitio se lee aunque el nombre lleve paréntesis (nunca cruza un «(cód»); lo demás sigue igual que en main.
 *   B (6 a 8). Con recojo, el texto de la entrega del resumen y del aviso lleva solo el modo y el nombre; con envío, igual que en main; la ficha no cambia.
 * Las negadas de A4 y B7 fijan lo que dio main (f012261f) con los mismos textos.
 */
import { describe, expect, it } from 'vitest';
import { RUTAS_RELATIVAS_E3 } from './librerias-comunes-e3';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { J } from '../../lib/flujo';
import { cargarFuenteConDatos } from './datos-del-comercio';
import { ANA, COMPROBANTE, COTEJO_VALIDO, catalogoOk, completarEnvio, crear, hablar, mImagen, modelo, modeloSano, mTexto, mToque, panelConQr, sembrarEntrega, textoAlModelo, textos, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
const pieza = (id: string, nombre: string, precio: number): J => ({ id, nombre, descripcion: nombre, area: 'Hogar · Electro', precio, moneda: 'BOB', activo: true, precioCentavos: precio * 100, stock: 100, disponible: true });
const NOM_D = 'PRUEBA BATERIA (NO VENDER) Parlante portatil de prueba (modelo X-1) con nombre largo a proposito para verificar carrito.';
const ID_D = 'prueba-bateria-no-vender-parlante-portatil-de-prueba-mod';
const CAT = [pieza('microondas-premier-20-lt', 'MICROONDAS PREMIER 20 LT', 976), pieza('jbl-party-box-120', 'JBL PARTY BOX 120', 4165), pieza('aire-tcl-12-btu', 'AIRE TCL 12 BTU', 3451), pieza('refrigerador-tcl-f130', 'REFRIGERADOR TCL F130', 2975), pieza(ID_D, NOM_D, 119), pieza('nota-x', 'Pieza con Nota: dentro', 10)];
const H = 'Hola, quiero comprar estos productos:\n';
const P = '\nEl precio final y el envío se confirman por WhatsApp';
const L = (c: number, n: string, id: string, pu: string, s: string): string => `${c} x ${n} (cód. ${id}): Bs ${pu} c/u, subtotal Bs ${s}`;
const LA = L(1, 'MICROONDAS PREMIER 20 LT', 'microondas-premier-20-lt', '976', '976');
const LJ = L(2, 'JBL PARTY BOX 120', 'jbl-party-box-120', '4.165', '8.330');
const LT = L(1, 'AIRE TCL 12 BTU', 'aire-tcl-12-btu', '3.451', '3.451');
const LD = L(1, NOM_D, ID_D, '119', '119');
const NOTA_D = 'Caso D batería 30/11: nombre con paréntesis (modelo X-1) y 120 caracteres; la nota debe llegar entera 👍';
const CARRITO_A = H + LA + '\n' + LJ + '\n' + LT + '\nTotal referencial: Bs 12.757\nNota: Caso A batería 30/11 🙂 Por favor entregar en Bermejo.' + P;
const CARRITO_B = H + LA + '\n' + L(1, 'SAMSUNG 55 QLED', 'samsung-55-qled', '5.831', '5.831') + '\nTotal referencial: Bs 6.807\nNota: Caso B batería 30/11: incluye un televisor agotado.' + P;
const CARRITO_C = H + L(1, 'REFRIGERADOR TCL F130', 'refrigerador-tcl-f130', '2.975', '2.975') + '\nTotal referencial: Bs 2.975\nNota: Caso C: entregar el sábado por la mañana.' + P;
const CARRITO_D = H + LD + '\nTotal referencial: Bs 119\nNota: ' + NOTA_D + P;
const CARRITO_E = H + LA + '\n' + L(2, NOM_D, ID_D, '119', '238') + '\n' + L(3, 'AIRE TCL 12 BTU', 'aire-tcl-12-btu', '3.451', '10.353') + '\nTotal referencial: Bs 11.567\nNota: varias' + P;

const J_ = (x: unknown): string => JSON.stringify(x);
const fichas = (m: Mund): Record<string, J> => (m.sd['casabermejo'] ?? {}) as Record<string, J>;
const ficha = (m: Mund): J => fichas(m)[ANA] ?? {};
const lineas = (m: Mund): [string, number][] => ((ficha(m)['carrito'] ?? []) as { id: string; cantidad: number }[]).map((l) => [l.id, l.cantidad]);
const todo = (t: Turno): string => textos(t).join(' ');
const idBoton = (t: Turno): string => /"id":"(pedido:confirmar:[a-z0-9]+)"/.exec(t.mensajes.map((x) => J_(x.payload)).join(' '))?.[1] ?? '';
const nuevo = (): Mund => crear({ modeloDice: ((ll: never) => modelo('Listo.', { lineas: [], entrega: { nombre: textoAlModelo(ll) } })) as Opciones['modeloDice'], catalogo: catalogoOk({}, CAT) });
/** Un pedido confirmado con el QR emitido (el servidor lo da por pendiente): el siguiente carrito del sitio es «pedido nuevo». */
function conPedidoAnterior(): Mund {
  const m = nuevo();
  hablar(m, ANA, mTexto(CARRITO_C));
  hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
  const r = hablar(m, ANA, mTexto('Ana Pérez 4412345 71234567'));
  hablar(m, ANA, mToque(idBoton(r), 'Confirmar pedido'));
  m.dobles['Traer configuración'] = () => panelConQr(2975);
  return m;
}

const FLUJOS = join(dirname(fileURLToPath(import.meta.url)), '../../../../Flujos/experimental');
const RUTAS = [
  '../src/modulos/venta-digital/cobro.js', '../src/modulos/venta-digital/detalle-del-modelo.js', '../src/modulos/venta-digital/diferencias.js', '../src/modulos/pedidos/comprobante-diferencias.js', '../src/modulos/venta-digital/avisos.js', '../src/modulos/venta-digital/conversacion.js', '../src/modulos/venta-digital/carrito.js', '../src/modulos/venta-digital/catalogo-externo.js',
  '../src/core/sin-agente/mensajes.js', '../src/core/texto/filtro-redaccion.js', '../src/core/texto/negativa-sin-respaldo.js','../src/core/texto/filtro-redaccion-opciones.js', '../src/modulos/venta-digital/texto-del-modelo.js', '../src/core/texto/identidad.js', '../src/modulos/pedidos/confirmar-pedido.js', '../src/modulos/productos/palabra-tolerante.js', '../src/core/texto/utilidades-de-texto.js', '../src/core/texto/celular.js','../src/modulos/venta-digital/montos-del-texto.js', '../src/modulos/pedidos/pedido-con-qr-abierto.js', '../src/modulos/pedidos/destino-unico.js', '../src/modulos/catalogo-web/moneda-del-carrito.js', '../src/modulos/pedidos/envio.js', '../src/core/conversacion/respuesta-coherente.js', '../src/modulos/pedidos/consultas-del-cliente.js', ...RUTAS_RELATIVAS_E3, '../clientes/casa-bermejo/src/lib/externo-base.js', '../clientes/casa-bermejo/src/lib/externo-motor.js', '../clientes/casa-bermejo/src/lib/externo-pedido.js', '../clientes/casa-bermejo/src/lib/externo-resolver.js', '../clientes/casa-bermejo/src/lib/externo-modelo.js', '../src/modulos/venta-digital/nodos/_comun.js',
  '../src/core/texto/frase.js', '../src/modulos/venta-digital/datos-del-comercio.js',   // E4: las frases del aviso del sitio son dato del comercio (`vdFrase`)
].map((r) => join(FLUJOS, r));
const F = cargarFuenteConDatos<Record<string, (...a: unknown[]) => unknown>>(RUTAS, ['vxLineasDelSitio: vxNs.lineasDelSitio', 'vxAvisoDelSitio', 'vxNotaDelSitio: vxNs.notaDelSitio']);
const VEND = CAT.map((c) => ({ id: c['id'] }));
const lineasDe = (t: string): unknown => F['vxLineasDelSitio']!(t, VEND);
const plano = (t: string): string => t.replace(/\r?\n/g, ' ');

describe('A1 y A2. el caso D de NovuTienda (nombre de 120 caracteres con paréntesis)', () => {
  it('el nombre del caso D mide 120 caracteres', () => { expect(NOM_D.length).toBe(120); });
  it('sin pedido anterior: una línea, cantidad 1, su código, y la nota entera', () => {
    const m = nuevo();
    const t = hablar(m, ANA, mTexto(CARRITO_D));
    expect(lineas(m)).toEqual([[ID_D, 1]]);
    expect(ficha(m)['nota']).toBe(NOTA_D);
    expect(todo(t)).toContain(NOTA_D);
    expect(todo(t)).toContain('Bs 119');
    expect(todo(t)).not.toContain('Este es un pedido nuevo');
  });
  it('con un pedido anterior sin pagar: «Este es un pedido nuevo…», NO suma al anterior y no arrastra su nota', () => {
    const m = conPedidoAnterior();
    expect(ficha(m)['nota']).toBe('Caso C: entregar el sábado por la mañana.');
    const t = hablar(m, ANA, mTexto(CARRITO_D));
    const c = todo(t);
    expect(c).toContain('Este es un pedido nuevo');
    expect(c).toMatch(/anterior de Bs 2\.975 sigue pendiente de pago/);
    expect(lineas(m)).toEqual([[ID_D, 1]]);
    expect(c).not.toMatch(/REFRIGERADOR/);
    expect(c).toContain(NOTA_D);
    expect(c).not.toContain('Caso C');
    expect(ficha(m)['nota']).toBe(NOTA_D);
    expect(c).not.toMatch(/coinciden/);
  });
  it('la función lee la línea con los saltos de línea ya vueltos espacios', () => {
    expect(lineasDe(plano(CARRITO_D))).toEqual([{ id: ID_D, cantidad: 1, detalle: '' }]);
  });
});

describe('A3. varias líneas con y sin paréntesis: se leen todas, sin que un nombre se coma la línea siguiente', () => {
  it('por el flujo: cantidades y códigos de las tres líneas', () => {
    const m = nuevo();
    hablar(m, ANA, mTexto(CARRITO_E));
    expect(lineas(m)).toEqual([['microondas-premier-20-lt', 1], [ID_D, 2], ['aire-tcl-12-btu', 3]]);
  });
  it('la línea con paréntesis al principio, en medio y al final', () => {
    for (const orden of [[LD, LA, LT], [LA, LD, LT], [LA, LT, LD]]) {
      const r = lineasDe(plano(H + orden.join('\n') + '\nTotal referencial: Bs 1')) as { id: string }[];
      expect(r.map((l) => l.id).sort()).toEqual(['aire-tcl-12-btu', 'microondas-premier-20-lt', ID_D]);
    }
  });
  it('un nombre con paréntesis NUNCA cruza un «(cód»: la línea con código no vendido no se traga a la siguiente', () => {
    const t = plano(H + L(1, 'Pieza (rara) sin catálogo', 'no-existe', '1', '1') + '\n' + LA);
    expect(lineasDe(t)).toEqual([{ id: 'microondas-premier-20-lt', cantidad: 1, detalle: '' }]);
  });
});

describe('A4. NEGADAS: sigue igual que en main', () => {
  it('los carritos A, B y C (sin paréntesis) dan lo mismo que main', () => {
    const a = nuevo(); hablar(a, ANA, mTexto(CARRITO_A));
    expect(lineas(a)).toEqual([['microondas-premier-20-lt', 1], ['jbl-party-box-120', 2], ['aire-tcl-12-btu', 1]]);
    expect(ficha(a)['nota']).toBe('Caso A batería 30/11 🙂 Por favor entregar en Bermejo.');
    const b = nuevo(); const tb = hablar(b, ANA, mTexto(CARRITO_B));
    expect(lineas(b)).toEqual([['microondas-premier-20-lt', 1]]);
    // 30/11/2026 (PR tres hallazgos, C7 y C9): el aviso nombra la pieza y ya no dice «los precios no coinciden» cuando solo difiere el total por esa pieza.
    expect(todo(tb)).toContain('Un modelo de tu mensaje («SAMSUNG 55 QLED») no se pudo incluir porque no tiene precio o no está disponible.');
    expect(todo(tb)).not.toContain('Los precios de ese mensaje no coinciden');
    expect(ficha(b)['nota']).toBe('Caso B batería 30/11: incluye un televisor agotado.');
    const c = nuevo(); hablar(c, ANA, mTexto(CARRITO_C));
    expect(lineas(c)).toEqual([['refrigerador-tcl-f130', 1]]);
    expect(ficha(c)['nota']).toBe('Caso C: entregar el sábado por la mañana.');
  });
  it('con un pedido anterior sin pagar, los carritos A, B y C dan «pedido nuevo» como en main', () => {
    for (const [txt, esperado] of [[CARRITO_A, 3], [CARRITO_B, 1], [CARRITO_C, 1]] as [string, number][]) {
      const m = conPedidoAnterior();
      const t = hablar(m, ANA, mTexto(txt));
      expect(todo(t)).toContain('Este es un pedido nuevo');
      expect(lineas(m)).toHaveLength(esperado);
    }
  });
  it('un nombre que contiene «Nota:» no parte el carrito: la nota real sigue siendo la de la línea de Nota', () => {
    const t = H + L(1, 'Pieza con Nota: dentro', 'nota-x', '10', '10') + '\nTotal referencial: Bs 10\nNota: la real' + P;
    const m = nuevo();
    hablar(m, ANA, mTexto(t));
    expect(ficha(m)['nota']).toBe(F['vxNotaDelSitio']!(t, 500));
    expect(String(ficha(m)['nota'])).not.toContain('dentro');
  });
  it('un código que el catálogo no vende sigue contándose como «pieza que no se pudo incluir» (también con paréntesis en el nombre)', () => {
    expect(F['vxAvisoDelSitio']!(plano(H + L(1, 'Pieza (rara)', 'no-existe', '1', '1')), VEND, true, '')).toContain('Un modelo de su mensaje («Pieza rara») no se pudo incluir');
    expect(F['vxAvisoDelSitio']!(plano(H + L(1, 'Pieza rara', 'no-existe', '1', '1')), VEND, true, '')).toContain('Un modelo de su mensaje («Pieza rara») no se pudo incluir');
  });
  it('un texto libre con paréntesis y sin «(cód. …)» NO se toma por carrito', () => {
    for (const t of ['quiero 2 x billetera (la negra) y 1 x correa (de cuero)', 'Hola, 3 x (algo) (otra cosa) por favor', '2 x billetera (cod']) {
      expect(lineasDe(t)).toEqual([]);
      expect(F['vxAvisoDelSitio']!(t, VEND, true, '')).toBe('');
    }
    const m = nuevo();
    hablar(m, ANA, mTexto('quiero 2 x billetera (la negra) y 1 x correa (de cuero)'));
    expect(lineas(m)).toEqual([]);
  });
  it('el tope de 30 líneas y de cantidad 50 sigue', () => {
    const cat = Array.from({ length: 40 }, (_, i) => ({ id: 'p' + i }));
    const txt = Array.from({ length: 40 }, (_, i) => `1 x Pieza ${i} (grande) (cód. p${i})`).join(' ');
    expect((F['vxLineasDelSitio']!(txt, cat) as unknown[]).length).toBe(30);
    expect((F['vxLineasDelSitio']!('99 x Pieza (grande) (cód. p1)', cat) as { cantidad: number }[])[0]!.cantidad).toBe(50);
    expect((F['vxLineasDelSitio']!('99 x Pieza (cód. p1)', cat) as { cantidad: number }[])[0]!.cantidad).toBe(50);
  });
});

describe('A5. sin retroceso catastrófico', () => {
  const medir = (fn: () => unknown): number => { const t0 = performance.now(); fn(); return performance.now() - t0; };
  const ENTRADAS: [string, string][] = [
    ['paréntesis y «x» repetidos', '1 x (a) '.repeat(2500)],
    ['«N x» sin cierre y paréntesis abiertos', '1 x ((((((((( '.repeat(1500)],
    ['«(c» incompleto repetido', '2 x nombre (c (co (cód. '.repeat(900)],
    ['un solo nombre larguísimo con paréntesis', '1 x ' + 'a(b)'.repeat(5000)],
    ['dígitos y espacios', '9 '.repeat(10000)],
  ];
  for (const [nombre, txt] of ENTRADAS) {
    it(`20.000 caracteres, ${nombre}: menos de 50 ms por expresión`, () => {
      const t = txt.slice(0, 20000);
      expect(medir(() => F['vxLineasDelSitio']!(t, VEND))).toBeLessThan(50);
      expect(medir(() => F['vxAvisoDelSitio']!(t, VEND, true, ''))).toBeLessThan(50);
      expect(medir(() => F['vxNotaDelSitio']!('Nota: x ' + t, 500))).toBeLessThan(50);
    });
  }
});

/** El pedido nuevo (carrito C) con la ficha de un pedido anterior de ENVÍO (conserva nombre, documento y ciudad); devuelve el turno del resumen. */
function resumenConFichaDeEnvio(modo: 'retiro' | 'envio', extra: Opciones = {}): { m: Mund; resumen: Turno } {
  const m = crear({ ...extra, modeloDice: modeloSano((t) => (/Ana/.test(t) ? { nombre: 'Ana Pérez' } : {})), catalogo: catalogoOk({}, CAT) });
  sembrarEntrega(m, ANA, { modo: '', departamento: 'dep:lp', ciudad: 'La Paz', aclaracion: 'envio por flota Zona Sur', nombre: 'Ana Pérez', documento: '4412345' });
  hablar(m, ANA, mTexto(CARRITO_C));
  if (modo === 'retiro') {
    let t = hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
    if (idBoton(t) === '') t = hablar(m, ANA, mTexto('Ana Pérez 4412345 71234567'));
    return { m, resumen: t };
  }
  hablar(m, ANA, mToque('entrega:envio', 'Envío'));
  let t = hablar(m, ANA, mTexto('La Paz, envio por flota Zona Sur'));
  if (idBoton(t) === '') t = hablar(m, ANA, mTexto('Ana Pérez 4412345 71234567'));
  return { m, resumen: t };
}

const entregaDe = (t: Turno): string => /Entrega: ([^\n]*?)\.(?:\s|$)/.exec(todo(t))?.[1] ?? '';

describe('B6 a B8. texto de la entrega', () => {
  it('B6 recojo con ciudad y aclaración heredadas: el resumen del pago dice solo modo y nombre', () => {
    const { m, resumen } = resumenConFichaDeEnvio('retiro');
    expect(idBoton(resumen)).toMatch(/^pedido:confirmar:/);
    const q = hablar(m, ANA, mToque(idBoton(resumen), 'Confirmar pedido'));
    expect(entregaDe(q)).toBe('Retiro en tienda · Ana Pérez');
    expect(todo(q)).not.toMatch(/La Paz|Zona Sur|flota/);
  });
  it('B6 el aviso a recepción del pedido de recojo (con el comprobante que cuadra) tampoco lleva ciudad, departamento ni aclaración', () => {
    const { m, resumen } = resumenConFichaDeEnvio('retiro', { medio: { clasificacion: COMPROBANTE }, cotejo: COTEJO_VALIDO });
    hablar(m, ANA, mToque(idBoton(resumen), 'Confirmar pedido'));
    m.dobles['Traer configuración'] = () => panelConQr(2975);
    const t = hablar(m, ANA, mImagen({ caption: '' }));
    const aviso = J_(t.avisos);
    expect(aviso).toContain('Retiro en tienda');
    expect(aviso).toContain('Ana Pérez');
    expect(aviso).not.toMatch(/La Paz|Zona Sur|flota/);
  });
  it('B7 el aviso a recepción del pedido con envío lleva ciudad, departamento, modo, aclaración y nombre', () => {
    const { m, resumen } = resumenConFichaDeEnvio('envio', { medio: { clasificacion: COMPROBANTE }, cotejo: COTEJO_VALIDO });
    hablar(m, ANA, mToque(idBoton(resumen), 'Confirmar pedido'));
    m.dobles['Traer configuración'] = () => panelConQr(2975);
    const t = hablar(m, ANA, mImagen({ caption: '' }));
    expect(J_(t.avisos)).toContain('La Paz · La Paz · Envío · envio por flota Zona Sur · Ana Pérez');
  });
  it('B7 con envío el texto queda como en main: ciudad, departamento, modo, aclaración y nombre', () => {
    const { m, resumen } = resumenConFichaDeEnvio('envio');
    const q = hablar(m, ANA, mToque(idBoton(resumen), 'Confirmar pedido'));
    expect(entregaDe(q)).toBe('La Paz · La Paz · Envío · envio por flota Zona Sur · Ana Pérez');
  });
  it('B7 el envío por el camino completo (Cochabamba) también', () => {
    const m = crear({ modeloDice: modeloSano((t) => (/Ana/.test(t) ? { nombre: 'Ana Pérez' } : {})) });
    hablar(m, ANA, mTexto('quiero una billetera'));
    hablar(m, ANA, mToque('entrega:envio', 'Envío'));
    const t = completarEnvio(m, ANA);
    const q = hablar(m, ANA, mToque(idBoton(t), 'Confirmar pedido'));
    expect(entregaDe(q)).toBe('Cochabamba · Cochabamba · Envío · oficina Zona Sur · Ana Pérez');
  });
  // B8a de la auditoría (instrucción de Andres del 15/12/2026): el pedido de recojo conserva a la persona (nombre y documento) pero ya no arrastra el destino del envío anterior (departamento, ciudad y aclaración).
  it('B8 el pedido de recojo conserva nombre y documento del anterior, sin el destino del envío (B8a, 15/12/2026)', () => {
    const { m } = resumenConFichaDeEnvio('retiro');
    expect(ficha(m)['entrega']).toMatchObject({ nombre: 'Ana Pérez', documento: '4412345', ciudad: '', departamento: '', aclaracion: '' });
  });
});
