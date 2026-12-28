/**
 * `Flujos/src/modulos/venta-digital/contexto-del-modelo.js` (prefijo `kx`): el catálogo vivo compacto y el reparto «bloque estable / contexto del turno» del cuerpo de la llamada al modelo
 * (Ajustes de Silvana n.º 6 y n.º 2, botón de Andres 17/12/2026). Datos neutros y ficticios; cada regla trae primero su caso NEGADO.
 * Cubre: una pieza sin id válido o sin precio entero positivo no entra; el stock desconocido no se inventa; el precio en la otra moneda solo sale si la pieza existe allí; un «|» o un enlace del nombre no rompe la línea;
 * el bloque estable NO cambia entre dos turnos con contextos distintos (lo que permite la caché de prompt); el contexto va en el último turno del cliente y lo que el cliente escribe no trae los marcadores <<< >>>.
 */
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any;
const f = (r: string): string => join(RAIZ_REPO, 'Flujos', r);
const K = cargarFuente<Record<string, Fn>>([f('src/modulos/venta-digital/carrito.js'), f('src/modulos/venta-digital/contexto-del-modelo.js')], ['kxCatalogoCompacto', 'kxContenidos', 'kxCuerpo', 'kxRecientes']);
const k = (n: string): Fn => K[n]!;

const BO = [
  { id: 'p1', nombre: 'Pieza uno', precioCentavos: 12000, area: 'Aires', moneda: 'BOB', stock: 3 },
  { id: 'p2', nombre: 'Pieza | dos https://x.test/a', precioCentavos: 5050, area: '', stock: null },
  { id: 'p3', nombre: 'Pieza tres', precioCentavos: 8000, area: 'Aires' },
];
const AR = [{ id: 'p1', nombre: 'Pieza uno', precioCentavos: 15000000, area: 'Aires', moneda: 'ARS', stock: 3 }, { id: 'p3', nombre: 'Pieza tres', precioCentavos: 9900000, moneda: 'ARS' }];
const D = { sinStock: 'sin dato', sinCategoria: 'sin categoría', monedaPorOmision: 'BOB' };

describe('kxCatalogoCompacto', () => {
  it('agotados: salen al final con stock 0 y sin precio; NEGADO: sin la lista, uno ya vendible, sin id válido, sin nombre o pasado el tope no entran', () => {
    const ag = [{ id: 'a1', nombre: 'Pieza agotada', area: 'Aires' }, { id: 'p1', nombre: 'Ya vendible', area: 'Aires' }, { id: 'a b', nombre: 'Id malo' }, { id: 'a2', nombre: '' }, null, 'x', { id: 'a3', nombre: 'Otra | agotada', area: '' }];
    expect(k('kxCatalogoCompacto')(BO.slice(0, 1), null, D, ag).split('\n')).toEqual(['p1|Pieza uno|Aires|3|120 Bs', 'a1|Pieza agotada|Aires|0|', 'a3|Otra agotada|sin categoría|0|']);
    expect(k('kxCatalogoCompacto')(BO.slice(0, 1), null, D)).toBe('p1|Pieza uno|Aires|3|120 Bs');
    expect(k('kxCatalogoCompacto')(BO.slice(0, 1), null, D, 'no es lista')).toBe('p1|Pieza uno|Aires|3|120 Bs');
    const muchos = Array.from({ length: 40 }, (_, i) => ({ id: 'z' + i, nombre: 'Z' + i }));
    expect(k('kxCatalogoCompacto')([], null, D, muchos).split('\n')).toHaveLength(30);
  });
  it('lo que no es una pieza vendible no entra: sin id válido, sin precio, con precio cero, negativo o decimal', () => {
    const malas = [null, 'x', {}, { id: 'a b', nombre: 'x', precioCentavos: 100 }, { id: '../x', nombre: 'x', precioCentavos: 100 }, { id: 'ok', nombre: 'x' }, { id: 'ok', nombre: 'x', precioCentavos: 0 }, { id: 'ok', nombre: 'x', precioCentavos: -5 }, { id: 'ok', nombre: 'x', precioCentavos: 10.5 }];
    expect(k('kxCatalogoCompacto')(malas, null, D)).toBe('');
    expect(k('kxCatalogoCompacto')(undefined, null, D)).toBe('');
    expect(k('kxCatalogoCompacto')('no es lista', null, D)).toBe('');
  });
  it('una línea por pieza: id, nombre, categoría, stock y precio; el stock y la categoría que faltan no se inventan', () => {
    expect(k('kxCatalogoCompacto')(BO, null, D).split('\n')).toEqual(['p1|Pieza uno|Aires|3|120 Bs', 'p2|Pieza dos|sin categoría|sin dato|50.50 Bs', 'p3|Pieza tres|Aires|sin dato|80 Bs']);
  });
  it('el nombre no puede romper la línea ni colar un enlace', () => {
    const linea = k('kxCatalogoCompacto')([{ id: 'p9', nombre: 'A|B\nC https://malo.test/x www.malo.test', precioCentavos: 100, area: 'Z|W' }], null, D);
    expect(linea.split('\n')).toHaveLength(1);
    expect(linea.split('|')).toHaveLength(5);
    expect(linea).not.toMatch(/malo/);
  });
  it('con las piezas del otro mercado suma su precio en la otra moneda, solo donde existen', () => {
    expect(k('kxCatalogoCompacto')(BO, AR, D).split('\n')).toEqual(['p1|Pieza uno|Aires|3|120 Bs|150000 ARS', 'p2|Pieza dos|sin categoría|sin dato|50.50 Bs', 'p3|Pieza tres|Aires|sin dato|80 Bs|99000 ARS']);
    // al revés (el cliente es de Argentina): el precio de este mercado primero, en pesos, y el otro en bolivianos
    const alReves = k('kxCatalogoCompacto')(AR, BO, { ...D, monedaPorOmision: 'ARS' }).split('\n');
    expect(alReves[0]).toBe('p1|Pieza uno|Aires|3|150000 ARS|120 Bs');
  });
  it('un precio del otro mercado inválido no se suma', () => {
    expect(k('kxCatalogoCompacto')(BO.slice(0, 1), [{ id: 'p1', nombre: 'x', precioCentavos: 0 }], D)).toBe('p1|Pieza uno|Aires|3|120 Bs');
  });
});

describe('kxContenidos y kxCuerpo', () => {
  const HIST = [{ r: 'u', t: 'hola' }, { r: 'm', t: 'Hola, ¿en qué te ayudo?' }, { r: 'x', t: 'raro' }, { r: 'u', t: '' }];
  it('el historial va como turnos reales y el contexto detrás del último mensaje del cliente (que es siempre la parte 0)', () => {
    const c = k('kxContenidos')(HIST, 'CONTEXTO DEL TURNO: datos', 'quiero la <<<pieza>>> uno');
    expect(c).toEqual([
      { role: 'user', parts: [{ text: 'hola' }] },
      { role: 'model', parts: [{ text: JSON.stringify({ texto: 'Hola, ¿en qué te ayudo?' }) }] },
      { role: 'user', parts: [{ text: '<<<quiero la pieza uno>>>' }, { text: 'CONTEXTO DEL TURNO: datos' }] },
    ]);
  });
  it('sin contexto, solo el mensaje; el texto del cliente se acota', () => {
    expect(k('kxContenidos')([], '  ', 'hola')).toEqual([{ role: 'user', parts: [{ text: '<<<hola>>>' }] }]);
    expect(k('kxContenidos')([], '', 'a'.repeat(5000), 100)[0].parts[0].text).toBe('<<<' + 'a'.repeat(100) + '>>>');
    expect(k('kxContenidos')(null, null, null)).toEqual([{ role: 'user', parts: [{ text: '<<<>>>' }] }]);
  });
  it('el bloque estable es IDÉNTICO entre dos turnos con contexto distinto (lo que permite la caché de prompt)', () => {
    const a = k('kxCuerpo')('ESTABLE', k('kxContenidos')(HIST, 'AHORA: lunes. PEDIDO: vacío', 'uno'), { maxOutputTokens: 900 });
    const b = k('kxCuerpo')('ESTABLE', k('kxContenidos')(HIST, 'AHORA: martes. PEDIDO: 2 piezas', 'dos'), { maxOutputTokens: 900 });
    expect(JSON.stringify(a.systemInstruction)).toBe(JSON.stringify(b.systemInstruction));
    expect(JSON.stringify(a.contents)).not.toBe(JSON.stringify(b.contents));
    expect(JSON.stringify(a.systemInstruction)).not.toMatch(/lunes|martes|PEDIDO/);
    expect(a.generationConfig).toEqual({ maxOutputTokens: 900 });
  });
  it('sin bloque estable, o con contenidos que no terminan en el cliente, falla en voz alta', () => {
    expect(() => k('kxCuerpo')('', [{ role: 'user', parts: [] }], {})).toThrow(/bloque estable/);
    expect(() => k('kxCuerpo')('x', [], {})).toThrow(/turno del cliente/);
    expect(() => k('kxCuerpo')('x', [{ role: 'model', parts: [] }], {})).toThrow(/turno del cliente/);
  });
});

describe('kxRecientes: la memoria que ve el modelo es la de las últimas 24 h', () => {
  const AHORA = 1_800_000_000_000;
  const H = 3_600_000;
  const hist = [{ r: 'u', t: 'ayer', ms: AHORA - 30 * H }, { r: 'm', t: 'ayer-resp', ms: AHORA - 30 * H }, { r: 'u', t: 'hoy', ms: AHORA - 2 * H }, { r: 'm', t: 'hoy-resp', ms: AHORA - 2 * H }];
  it('AFIRMADA: solo quedan los recuerdos de las últimas 24 h, en su orden', () => {
    expect(k('kxRecientes')(hist, AHORA, 0).map((x: { t: string }) => x.t)).toEqual(['hoy', 'hoy-resp']);
    expect(k('kxRecientes')([{ r: 'u', t: 'justo', ms: AHORA - 24 * H }], AHORA, 0)).toHaveLength(1);
  });
  it('NEGADA: lo de hace más de 24 h no entra; sin reloj válido no entra nada; un recuerdo sin hora toma la del último mensaje del cliente y, si esa también es vieja, no entra', () => {
    expect(k('kxRecientes')([{ r: 'u', t: 'viejo', ms: AHORA - 24 * H - 1 }], AHORA, 0)).toEqual([]);
    expect(k('kxRecientes')(hist, 0, 0)).toEqual([]);
    expect(k('kxRecientes')(hist, 'x', 0)).toEqual([]);
    expect(k('kxRecientes')([{ r: 'u', t: 'sin hora' }], AHORA, AHORA - H).map((x: { t: string }) => x.t)).toEqual(['sin hora']);
    expect(k('kxRecientes')([{ r: 'u', t: 'sin hora' }], AHORA, AHORA - 30 * H)).toEqual([]);
    expect(k('kxRecientes')([{ r: 'u', t: 'sin hora' }], AHORA, 0)).toEqual([]);
    expect(k('kxRecientes')(null, AHORA, 0)).toEqual([]);
  });
});
