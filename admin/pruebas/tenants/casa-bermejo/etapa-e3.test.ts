/**
 * CASA BERMEJO · ETAPA E3 (16/12/2026): lo IDÉNTICO de `bm*` pasa a piezas comunes.
 * Compara lo de AHORA (`src/lib/externo-base.js` y `bm-venta.js` con las piezas comunes incluidas) con la copia congelada de ANTES (`admin/pruebas/fixtures/casa-bermejo-e3-antes/`, los mismos archivos de `origin/main` 0627c8b9),
 * función por función, con los mismos datos del comercio. La barrera de punta a punta es `paridad.test.ts` (0 diferencias). Mensajes por conversación: 0.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { cargarFuenteConDatos } from './datos-del-comercio';
import { RUTAS_COMUNES_E3, RUTAS_PROPIAS_E3 } from './librerias-comunes-e3';

const AQUI = dirname(fileURLToPath(import.meta.url));
const CARPETA = join(AQUI, '../../../../Flujos/clientes/casa-bermejo');
const ANTES = join(AQUI, '../../fixtures/casa-bermejo-e3-antes');
const leer = (r: string): string => readFileSync(r, 'utf8');
const { CONFIG } = (await import(join(CARPETA, 'construir.mjs'))) as { CONFIG: { librerias: string[]; paquetes: Record<string, string[]> } };

type Fn = (...a: any[]) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
const COMUNES = ['VX_ESQUEMA_RESPUESTA', 'vxTextoDerivacion', 'vxRedaccion', 'vxModos', 'vxIdPedido', 'CN_TENANT'];
// AHORA: la lista del manifiesto, tal cual. ANTES: la misma sin las rutas de E3 y con los dos archivos congelados.
// `vxRedaccion` usa también el paquete «filtro» del nodo «Armar mensajes» (`tmLimpiar`, `cmPulirRedaccion`…), que va después de las librerías.
const RUTAS_AHORA = [...CONFIG.librerias, ...(CONFIG.paquetes['filtro'] ?? [])].map((r) => join(CARPETA, r));
const E3_ABS = new Set(RUTAS_COMUNES_E3.map((r) => join(r)));
const RUTAS_ANTES = RUTAS_AHORA.filter((r) => !E3_ABS.has(r)).map((r) => (r.endsWith('src/lib/externo-base.js') ? join(ANTES, 'bm.js') : /externo-(motor|pedido|resolver|modelo)\.js$/.test(r) ? join(ANTES, 'bm-venta.js') : r));
const N = cargarFuenteConDatos<Record<string, any>>(RUTAS_AHORA, [...COMUNES, 'fvCrearTenant', 'pnlCobro', 'pnlPanelDe', 'pnlCobroCerrado', 'pedConNombres']); // eslint-disable-line @typescript-eslint/no-explicit-any
/** El ANTES (copia congelada) conserva los nombres `bm*`/`BM_*`; AHORA son `vx*`/`VX_*` (P0 de E5/E6). */
const aBm = (x: string): string => x.replace(/^vx/, 'bm').replace(/^VX_/, 'BM_');
const V = cargarFuenteConDatos<Record<string, any>>([...new Set(RUTAS_ANTES)], [...COMUNES.map(aBm), 'bmCobro', 'bmPanelDe', 'bmCobroCerrado', 'bmConNombres']); // eslint-disable-line @typescript-eslint/no-explicit-any
const n = (x: string): Fn => N[x] as Fn;
const v = (x: string): Fn => V[aBm(x)] as Fn;

describe('E3 · el orden de las rutas del manifiesto', () => {
  it('las 7 rutas de E3 van seguidas, en el orden fijado y justo antes de `src/lib/externo-base.js`', () => {
    const lista = CONFIG.librerias;
    const i = lista.indexOf('src/lib/externo-base.js');
    expect(i).toBeGreaterThan(7);
    expect(lista.slice(i - 7, i)).toEqual(RUTAS_PROPIAS_E3.map((r) => r.replace('../src/', '../../src/')));
    expect(lista.slice(i + 1, i + 5)).toEqual(['src/lib/externo-motor.js', 'src/lib/externo-pedido.js', 'src/lib/externo-resolver.js', 'src/lib/externo-modelo.js']);
  });
  it('negada: ANTES no tenía las rutas de E3 y declaraba su propio id de pedido', () => {
    expect(RUTAS_ANTES.some((r) => r.endsWith('pedido-de-venta-opciones.js'))).toBe(false);
    expect(leer(join(ANTES, 'bm-venta.js'))).toMatch(/function bmIdPedido\(ahoraMs, n, from\) \{\n  let h = 0x811c9dc5;/);
  });
});

describe('E3 · el esquema de la respuesta del modelo', () => {
  it('es igual, byte a byte, al literal de ANTES (mismo orden de claves)', () => {
    expect(JSON.stringify(N['VX_ESQUEMA_RESPUESTA'])).toBe(JSON.stringify(V['BM_ESQUEMA_RESPUESTA']));
  });
  it('negada: sin `documento` en la entrega, ya no es igual', () => {
    const roto = JSON.parse(JSON.stringify(N['VX_ESQUEMA_RESPUESTA']));
    delete roto.properties.entrega.properties.documento;
    expect(JSON.stringify(roto)).not.toBe(JSON.stringify(V['BM_ESQUEMA_RESPUESTA']));
  });
});

describe('E3 · CN_TENANT', () => {
  it('lee lo mismo que el de ANTES: clave, ubicación, ventana, norma y línea del cliente', () => {
    const a = N['CN_TENANT'];
    const b = V['CN_TENANT'];
    expect(a.claveFicha).toBe(b.claveFicha);
    expect(a.aceptaUbicacion).toBe(b.aceptaUbicacion);
    expect(a.ventanaFueraDePaisMs).toBe(b.ventanaFueraDePaisMs);
    for (const t of ['  Hola Mundo ÁÉÍ ', 'a\u0000b c', '']) { expect(a.norm(t)).toBe(b.norm(t)); expect(a.lineaCliente(t, 20)).toBe(b.lineaCliente(t, 20)); }
    expect(a.esRiesgo('violencia')).toBe(false);
    expect(b.esRiesgo('violencia')).toBe(false);
    const ficha = { ultimoMs: 1_000_000, ultimosIds: ['a', '', 'x'.repeat(201), 'b'], carrito: [{ id: 'p1', cantidad: 2, detalle: '' }] };
    expect(a.fichaVigente(ficha, 1_500_000)).toEqual(b.fichaVigente(ficha, 1_500_000));
    expect(a.yaVisto({ ultimosIds: ['m1'] }, ' m1 ')).toBe(b.yaVisto({ ultimosIds: ['m1'] }, ' m1 '));
    expect(a.yaVisto({ ultimosIds: ['m1'] }, 'm2')).toBe(false);
  });
  it('negada: sin `claveFicha` en los datos, falla en voz alta (nunca cae a una clave por omisión)', () => {
    const sinClave = n('fvCrearTenant')(() => ({}), () => ({}), () => false);
    expect(() => sinClave.claveFicha).toThrow(/claveFicha/);
    expect(() => n('fvCrearTenant')(() => null, () => ({}), () => false).claveFicha).toThrow();
  });
});

describe('E3 · vxTextoDerivacion es igual a la vieja, para cada motivo y cada `salio`', () => {
  const datos = JSON.parse(leer(join(AQUI, '../../../scripts/datos/casa-bermejo/config-base.json'))) as { derivacionIntros: Record<string, string> };
  const motivos = [...Object.keys(datos.derivacionIntros), 'motivo_inexistente', 'alias_cerrado', 'pedido_ar'];
  const salidas: unknown[] = [true, false, 'repetido', undefined, 'otra cosa'];
  it('todos los motivos de los datos y los que no figuran', () => {
    expect(motivos.length).toBeGreaterThan(5);
    for (const m of motivos) for (const s of salidas) expect(n('vxTextoDerivacion')(m, s), `${m} / ${String(s)}`).toBe(v('vxTextoDerivacion')(m, s));
  });
  it('negada: un motivo que no figura usa la intro de `quiere_hablar` y los tres estados dan textos distintos', () => {
    expect(n('vxTextoDerivacion')('motivo_inexistente', true)).toBe(n('vxTextoDerivacion')('quiere_hablar', true));
    expect(new Set([true, false, 'repetido'].map((s) => n('vxTextoDerivacion')('quiere_hablar', s))).size).toBe(3);
  });
});

describe('E3 · vxRedaccion es igual a la vieja (un caso aceptado y un rechazo por cada causa)', () => {
  const vendibles = [{ id: 'p1', nombre: 'Pieza uno', precio: 120, precioCentavos: 12000, moneda: 'BOB' }];
  const casos: Array<[string, string, boolean]> = [
    ['aceptado', 'Con gusto, la pieza uno cuesta Bs 120.', true],
    ['vacío', '', false],
    ['solo espacios', '   ', false],
    ['dato prohibido (cuenta de pago)', 'Transfiere a la cuenta 123456789 del banco.', false],
    ['afirma precios actualizados', 'Todos los precios están actualizados al día.', false],
    ['promete enlace', 'Te envío el enlace de pago ahora mismo.', false],
    ['porcentaje', 'Tiene 20% de descuento en la pieza uno.', false],
    ['monto inválido', 'La pieza uno cuesta Bs 999.', false],
    ['motivo de rechazo del filtro común (acreditación)', 'Tu pago ya fue acreditado, gracias.', false],
    ['demasiadas oraciones (se recorta, no se rechaza)', 'Uno. Dos. Tres. Cuatro. Cinco. Seis. Siete. Ocho. Nueve. Diez. Once. Doce. Trece. Catorce.', true],
    ['«billetera» como pieza no es una billetera digital', 'La billetera de cuero cuesta Bs 120.', true],
  ];
  for (const [nombre, texto] of casos) {
    it(nombre, () => {
      expect(n('vxRedaccion')(texto, 'cuánto cuesta', vendibles, false, 2)).toBe(v('vxRedaccion')(texto, 'cuánto cuesta', vendibles, false, 2));
    });
  }
  it('negada: el caso aceptado sale con texto y los rechazos de la tabla salen vacíos', () => {
    expect(n('vxRedaccion')(casos[0]![1], 'x', vendibles, false, 2)).not.toBe('');
    for (const [nombre, t] of casos.filter((c) => !c[2])) expect(n('vxRedaccion')(t, 'x', vendibles, false, 2), nombre).toBe('');
  });
  it('con y sin enlace del catálogo da igual que ANTES', () => {
    const t = 'Mira el catálogo en el enlace: https://tienda.ejemplo.test';
    for (const enlace of [true, false]) expect(n('vxRedaccion')(t, 'x', vendibles, enlace, 2)).toBe(v('vxRedaccion')(t, 'x', vendibles, enlace, 2));
  });
});

describe('E3 · vxModos, pnlCobro, pnlPanelDe, pnlCobroCerrado, pedConNombres e id del pedido', () => {
  it('vxModos: con lista, con marcador, vacío, sin base y con más de 10', () => {
    const bases = [{ modosDeEntrega: 'Envío, Retiro' }, { modosDeEntrega: 'REEMPLAZAR_modos' }, { modosDeEntrega: '' }, null, {}, { modosDeEntrega: Array.from({ length: 14 }, (_, i) => 'm' + i).join(';') }, { modosDeEntrega: 5 }];
    for (const b of bases) expect(n('vxModos')(b)).toEqual(v('vxModos')(b));
    expect(n('vxModos')({ modosDeEntrega: '' }).length).toBeGreaterThan(0);
  });
  const cuerpo = (o: Record<string, unknown> = {}) => ({ tenantId: 'casa-bermejo', cobro: { pendiente: true, monto: 120, pedido: 'XY1', regla: 2, enRevision: true, vencidoHaceMin: 7 }, venta: { mediaIdQr: 'MEDIOQR12345' }, cobroReal: true, ...o });
  // Desde el 22/12/2026 el QR sale por ENLACE (`qrUrl`, la URL https que manda el servidor) y no por el id de medio `mediaId` de ANTES: lo demás (modo y estado del cobro) es idéntico.
  const sinQr = (o: Record<string, unknown>) => { const { mediaId: _m, qrUrl: _q, ...resto } = o; return resto; };
  it('pnlPanelDe y pnlCobro dan lo mismo que vxPanelDe y vxCobro de ANTES', () => {
    const respuestas = [{ statusCode: 200, body: cuerpo() }, { statusCode: 200, body: JSON.stringify(cuerpo()) }, { statusCode: 500, body: cuerpo() }, { statusCode: 200, body: 'no es json' }, { statusCode: 200, body: { sin: 'tenant' } }, null, undefined, 7];
    for (const r of respuestas) {
      const a = n('pnlPanelDe')(r);
      expect(a).toEqual(v('vxPanelDe')(r));
      expect(sinQr(n('pnlCobro')(a))).toEqual(sinQr(v('vxCobro')(a)));
    }
    for (const panel of [{ ok: true, cuerpo: cuerpo({ venta: { mediaIdQr: 'x' } }) }, { ok: true, cuerpo: cuerpo({ cobro: {} }) }, { ok: false, cuerpo: {} }, null]) expect(sinQr(n('pnlCobro')(panel))).toEqual(sinQr(v('vxCobro')(panel)));
  });
  it('pnlCobroCerrado da lo mismo que vxCobroCerrado de ANTES', () => {
    for (const r of [{ statusCode: 200, body: { servicio: { estado: 'cortado' } } }, { statusCode: 200, body: { servicio: { estado: 'activo' } } }, { statusCode: 200, body: {} }, { statusCode: 404, body: {} }, null]) expect(n('pnlCobroCerrado')(r)).toBe(v('vxCobroCerrado')(r));
  });
  it('pedConNombres da lo mismo que vxConNombres de ANTES', () => {
    const vendibles = [{ id: 'p1', nombre: 'Pieza uno' }, { id: 'p2', nombre: 'Pieza dos' }];
    for (const [l, vd] of [[[{ id: 'p1', cantidad: 2 }, { id: 'zz', cantidad: 1 }], vendibles], [null, vendibles], [[{ id: 'p1' }], null], [[], []]]) expect(n('pedConNombres')(l, vd)).toEqual(v('vxConNombres')(l, vd));
  });
  it('vxIdPedido da el mismo id que ANTES y dos teléfonos en el mismo milisegundo dan ids distintos', () => {
    for (const [t, k, from] of [[1_765_900_000_000, 1, '59170000001'], [0, 0, ''], [1_000_000, 12, '5491155550000'], [undefined, undefined, undefined]]) expect(n('vxIdPedido')(t, k, from)).toBe(v('vxIdPedido')(t, k, from));
    expect(n('vxIdPedido')(1_000_000, 1, '59170000001')).not.toBe(n('vxIdPedido')(1_000_000, 1, '59170000002'));
  });
});

describe('E3 · negada: `bm*.js` ya no declaran lo que pasó a la pieza común', () => {
  const nuevo = leer(join(CARPETA, 'src/lib/externo-base.js')) + '\n' + ['motor', 'pedido', 'resolver', 'modelo'].map((x) => leer(join(CARPETA, `src/lib/externo-${x}.js`))).join('\n');
  const viejo = leer(join(ANTES, 'bm.js')) + '\n' + leer(join(ANTES, 'bm-venta.js'));
  const BORRADAS = ['VX_OLVIDO_MS', 'VX_TOPE_FICHAS', 'VX_TOPE_IDS', 'VX_VENTANA_FUERA_DE_PAIS_MS', 'VX_NIEGA_IA', 'vxYaVisto', 'vxRecordarIds', 'vxBarrer', 'vxEsRiesgo', 'vxPanelDe', 'vxMediaId', 'vxCobro', 'vxCobroCerrado', 'vxConNombres', 'vxIntro'];
  for (const nombre of BORRADAS) {
    it(nombre, () => {
      const declara = new RegExp(`^(?:function\\s+${nombre}\\s*\\(|(?:const|let|var)\\s+${nombre}\\s*=)`, 'm');
      expect(viejo, 'la copia de ANTES sí la declaraba').toMatch(new RegExp(declara.source.split(nombre).join(aBm(nombre)), 'm'));
      expect(nuevo).not.toMatch(declara);
    });
  }
  it('`vxModos`, `vxIdPedido`, `vxTextoDerivacion`, `vxRedaccion` y `CN_TENANT` siguen, apoyados en la pieza común', () => {
    // E4 (A1): `vxModos` es ya una envoltura de la pieza de entrega por pasos (que a su vez usa la lista de modos del comercio).
    expect(nuevo).toMatch(/function vxModos\(\.\.\.a\) \{ return vxEp\.modos\(\.\.\.a\); \}/);
    expect(nuevo).toMatch(/pedIdPedidoConOpciones\(/);
    expect(nuevo).toMatch(/cvTextoDerivacion\(/);
    expect(nuevo).toMatch(/cmRedaccionConOpciones\(/);
    expect(nuevo).toMatch(/fvCrearTenant\(/);
  });
});
