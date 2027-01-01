/**
 * VENTA DIGITAL · UNA LISTA NUNCA LLEGA AL CLIENTE EN UN SOLO PÁRRAFO (30/12/2026; reclamo del comercio por el formato).
 * El modelo a veces escribe las viñetas de corrido; el código las reparte. Los dos comercios de venta digital, con el turno entero y sin red.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { cargarFuente } from '../../core/fuente-vm';
import * as bermejo from '../../tenants/casa-bermejo/mundo';
import { CATALOGO_AIRES } from '../../tenants/casa-bermejo/catalogo-ficticio-aires';
import * as walisuma from '../../tenants/walisuma/mundo';

const responder = (input: J): J => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input }] });
const revisa = (): J => responder({ fragmento: 'ninguno', veredicto: 'respaldada' });
const vinetas = (x: string): number[] => x.split('\n').map((l) => (l.match(/•/g) ?? []).length).filter((n) => n > 0);
const WALISUMA = (JSON.parse(readFileSync(new URL('../../../scripts/datos/walisuma/catalogo.json', import.meta.url), 'utf8')) as { catalogo: J[] }).catalogo.map((c, i) => ({ id: `c${i}`, ...c }));
const dobles = (texto: J): never => ({ 'Conversar con el modelo (Anthropic)': () => responder(texto), 'Revisar respuesta (Anthropic)': revisa, 'Conversar con el modelo': undefined }) as never;

describe('la lista de corrido, en el turno entero', () => {
  it('Casa Bermejo: una viñeta por línea', () => {
    const [a, b] = CATALOGO_AIRES as unknown as [J, J];
    const m = bermejo.crear({ panel: bermejo.panelOk({ catalogo: CATALOGO_AIRES }), catalogo: bermejo.catalogoOk({}, CATALOGO_AIRES), base: { textoLibreParaTodos: 'true', ofrecimientoSinPase: 'true', tratamiento: 'tu' }, dobles: dobles(bermejo.modelo(`Te paso los precios: • ${a['nombre']}: Bs ${a['precio']} • ${b['nombre']}: Bs ${b['precio']} ¿Cuál te interesa?`)) });
    const x = bermejo.textos(bermejo.hablar(m, bermejo.ANA, bermejo.mTexto('¿Qué diferencia hay entre los dos aires más baratos?'))).join('\n');
    expect(x).toContain(String(b['nombre']));
    expect(vinetas(x)).toEqual([1, 1]);
    expect(x).toContain('\n\n¿Cuál te interesa?');
  });
  it('Walisuma: una viñeta por línea', () => {
    const m = walisuma.crear({ panel: walisuma.panelOk({ catalogo: WALISUMA }), dobles: dobles(walisuma.modelo('Trabajamos varias billeteras de cuero: • Billetera trifold: Bs 369 • Billetera clásica: Bs 480 ¿Cuál le interesa?')) });
    const x = walisuma.textos(walisuma.hablar(m, walisuma.ANA, walisuma.mTexto('¿Qué billeteras tienen?'))).join('\n');
    expect(x).toContain('Billetera clásica: Bs 480');
    expect(vinetas(x)).toEqual([1, 1]);
    expect(x).toContain('\n\n¿Cuál le interesa?');
  });
});

describe('vdListaEnLineas', () => {
  const f = (t: unknown): unknown => cargarFuente<{ vdListaEnLineas: (t: unknown) => unknown }>(['Flujos/src/modulos/venta-digital/voz-del-guion.js'], ['vdListaEnLineas']).vdListaEnLineas(t);
  it.each([
    ['precio y oración pegada', 'En pesos (ARS): • Aires: desde ARS 412.500 • Parlantes: desde ARS 178.500 Enviamos a todo el país. ¿Qué buscas?', 'En pesos (ARS):\n\n• Aires: desde ARS 412.500\n• Parlantes: desde ARS 178.500\n\nEnviamos a todo el país. ¿Qué buscas?'],
    ['precio con punto', 'Hay: • A: Bs 10 • B: Bs 20. ¿Cuál?', 'Hay:\n\n• A: Bs 10\n• B: Bs 20.\n\n¿Cuál?'],
    ['dos monedas', 'Hay: • A: Bs 10 ARS 1.500 • B: Bs 20 ARS 3.000 ¿Cuál?', 'Hay:\n\n• A: Bs 10 ARS 1.500\n• B: Bs 20 ARS 3.000\n\n¿Cuál?'],
    ['un modelo con cifras no corta', '• TCL 12.000 BTU: Bs 10 • TCL 18.000 BTU Inverter', '• TCL 12.000 BTU: Bs 10\n• TCL 18.000 BTU Inverter'],
    ['guiones con precio', 'Hay: - Aires: Bs 10 - Parlantes JBL: Bs 20 ¿Cuál?', 'Hay:\n\n- Aires: Bs 10\n- Parlantes JBL: Bs 20\n\n¿Cuál?'],
    ['guiones sin precio', 'Tenemos: - Aires - Televisores - Freezers. ¿Cuál?', 'Tenemos:\n\n- Aires\n- Televisores\n- Freezers.\n\n¿Cuál?'],
    ['guion dentro de un elemento', 'Hay: - TV - 55 pulgadas: Bs 10 - Aire 12.000 BTU: Bs 20 - frío y calor', 'Hay:\n\n- TV - 55 pulgadas: Bs 10\n- Aire 12.000 BTU: Bs 20 - frío y calor'],
    ['numerada con punto', 'Opciones: 1. Aire TCL: Bs 10 2. Parlante Flip 6: Bs 20 3. Freezer: Bs 30 ¿Cuál?', 'Opciones:\n\n1. Aire TCL: Bs 10\n2. Parlante Flip 6: Bs 20\n3. Freezer: Bs 30\n\n¿Cuál?'],
    ['numerada con paréntesis', 'Opciones: 1) Aires 2) Televisores ¿Cuál?', 'Opciones:\n\n1) Aires\n2) Televisores\n\n¿Cuál?'],
    ['un precio con viñeta propia sigue con su producto', 'Hay: • Aire • Bs 10 • Freezer • desde Bs 20', 'Hay:\n\n• Aire • Bs 10\n• Freezer • desde Bs 20'],
    ['un precio tras un guion sigue con su producto', 'Hay: - Aire: Bs 10 - ARS 1.500 - Freezer: Bs 20 - ARS 3.000', 'Hay:\n\n- Aire: Bs 10 - ARS 1.500\n- Freezer: Bs 20 - ARS 3.000'],
    ['rango y modelo con guion dentro de una lista', 'Hay: • Split 12.000 - 18.000 BTU: Bs 10 • JBL GO-4: Bs 20', 'Hay:\n\n• Split 12.000 - 18.000 BTU: Bs 10\n• JBL GO-4: Bs 20'],
  ])('%s', (_n, entra, sale) => { expect(f(entra)).toBe(sale); expect(f(sale)).toBe(sale); });
  it.each(['Sin lista.', 'Tenemos aires de 12.000 - 18.000 BTU desde Bs 10 hasta Bs 20.', 'El TCL-12 On-Off - muy pedido - cuesta Bs 10. ¿Lo quieres?', 'Medidas: - 12.000 - 18.000 BTU',
    'Atendemos: lunes - viernes de 9:00 - 18:00.', '- Aire TCL: Bs 10 - frío y calor', 'Hay: - Aire: Bs 10 - Inverter - Freezer: Bs 20', 'Hay: - TV: Bs 10 - Aire TCL - Inverter: Bs 20', '- Kit incluido - Garantía de 12 meses', 'Hay:\n- Aire: Bs 10\n- Freezer: Bs 20', '1. Aire: Bs 10\n2. Freezer: Bs 20',
    'Cuesta Bs 1. Tenemos 2. Avísame.', 'El JBL Flip 6 - Bs 10 - viene en negro.',  'Hay:\n\n• A: Bs 10\n• B: Bs 20\n\n¿Cuál?', 'Solo uno: • A: Bs 10', ''])('idéntico: %j', (x) => expect(f(x)).toBe(x));
  it('un texto largo no crece: cabe donde cabía (cuerpo con botón de 1.024 y mensaje de 4.096)', () => {
    for (const n of [30, 80]) { const x = 'Hay: ' + Array.from({ length: n }, (_, i) => `• Producto número ${i} de la prueba: Bs ${i + 10}`).join(' ') + ' ¿Cuál?'; const y = String(f(x)); expect(y.split('\n').length).toBe(n + 2); expect(y.length).toBe(x.length); }
  });
  it('nunca cambia una palabra', () => { const x = 'Hay: • A: Bs 10 • B: Bs 20 Enviamos hoy.'; expect(String(f(x)).replace(/\s+/g, '')).toBe(x.replace(/\s+/g, '')); });
});

describe('solo se reparte la redacción del modelo', () => {
  it('NEGADO: el carrito, el resumen del pedido, el QR y los avisos a recepción no pasan por aquí (dos llamadas, las dos en la revisión del texto del modelo)', () => {
    const raiz = new URL('../../../../Flujos/', import.meta.url);
    const llamadas = ['src', 'clientes'].flatMap((d) => (readdirSync(new URL(`${d}/`, raiz), { recursive: true }) as string[]).filter((a) => a.endsWith('.js') && !a.includes('node_modules'))
      .flatMap((a) => Array.from(readFileSync(new URL(`${d}/${a}`, raiz), 'utf8').matchAll(/(?<!function )vdListaEnLineas\(/g), () => `${d}/${a}`)));
    expect(llamadas.sort()).toEqual(['src/modulos/venta-digital/texto-de-venta.js', 'src/modulos/venta-digital/texto-libre-del-modelo.js']);
  });
});
