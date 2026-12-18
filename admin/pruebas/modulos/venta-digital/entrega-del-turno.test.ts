/**
 * `Flujos/src/modulos/venta-digital/entrega-del-turno.js` (prefijo `et`; ajustes n.º 5 y 10 de Silvana, tramo 3b de la migración de Casa Bermejo, 18/12/2026): el pegamento opt-in entre la toma de datos y las reglas
 * de `entrega-deducida.js`, `envio-por-destino.js` y `core/texto/nombre-completo.js`. Datos neutros y ficticios (lugares, modos y frases inventados). Se prueba NEGANDO. 0 mensajes por conversación.
 */
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any;
const f = (r: string): string => join(RAIZ_REPO, 'Flujos', r);
const E = cargarFuente<Record<string, Fn>>(
  [f('src/core/texto/frase.js'), f('src/modulos/venta-digital/carrito.js'), f('src/modulos/venta-digital/entrega-deducida.js'), f('src/modulos/venta-digital/envio-por-destino.js'), f('src/core/texto/nombre-completo.js'), f('src/modulos/venta-digital/entrega-del-turno.js')],
  ['vcNorm', 'etEntregaDeTurno', 'etBaseDeEntrega', 'etTextoDeConsulta'],
);
const norm = E['vcNorm']!;
const LUGARES = ['norteña', 'villa alta', 'puerto bajo'].map((x) => norm(x));
const MODOS = ['Retiro en tienda', 'Envío'];
const d = (extra: Record<string, unknown> = {}) => ({
  norm: (t: string) => norm(t), lugares: LUGARES, esRetiro: (m: string) => /retiro/i.test(m), rechaza: (t: string) => /hola|quiero/.test(norm(t)), esDelSitio: (t: string) => /total referencial/i.test(t),
  modoDeBoton: (id: string, m: string[]) => (id === 'entrega:retiro' ? m.find((x) => /retiro/i.test(x)) ?? '' : id === 'entrega:envio' ? m.find((x) => /env/i.test(x)) ?? '' : ''), ...extra,
});
const nulo = { entrega: {}, consulta: false, reconocido: false, modoRechazado: false };
const paso = (texto: string, antes: Record<string, string> = {}, estado: Record<string, unknown> = {}, r: Record<string, unknown> = nulo, extra: Record<string, unknown> = {}) => E['etEntregaDeTurno']!(r, antes, texto, MODOS, estado, d(extra));

describe('etEntregaDeTurno: el modo deducido', () => {
  it('sin modo elegido: «soy de <lugar>» y «lo recojo en tienda» fijan el modo y vuelven «reconocido» el turno', () => {
    const envio = paso('Soy de Norteña', { modo: '' }, { modoPedido: true });
    expect(envio.entrega.modo).toBe('Envío');
    expect(envio.reconocido).toBe(true);
    expect(paso('lo recojo en tienda', { modo: '' }, { modoPedido: true }).entrega.modo).toBe('Retiro en tienda');
  });
  it('NEGADO: una consulta, una negación o el mensaje pegado del sitio no deducen nada', () => {
    for (const t of ['¿puedo recoger en tienda?', 'no puedo ir a la tienda', 'Soy de Norteña. Total referencial: 10']) expect(paso(t, { modo: '' }, { modoPedido: true }).entrega.modo, t).toBeUndefined();
    expect(paso('Soy de Norteña', { modo: '' }, { modoPedido: true }, { ...nulo, consulta: true }).entrega.modo).toBeUndefined();
  });
  it('NEGADO: sin un pedido en curso (ni modo elegido) no se deduce nada: «Ana, lo recojo en tienda» con el pedido vacío', () => {
    expect(paso('Ana Perez, lo recojo en tienda', { modo: '' }, {}).entrega.modo).toBeUndefined();
    expect(paso('Soy de Norteña', { modo: '' }, { modoPedido: false }).entrega.modo).toBeUndefined();
  });
  it('NEGADO: con el modo ya elegido el envío no se vuelve a deducir (solo un cambio explícito a retiro)', () => {
    expect(paso('soy de Villa Alta', { modo: 'Retiro en tienda' }, {}).entrega.modo).toBeUndefined();
    expect(paso('para Norteña', { modo: 'Envío' }, {}).entrega.modo).toBeUndefined();
  });
  it('el cambio explícito de envío a retiro pide limpiar lo del envío (`alRetiro`); un modo que el código ya leyó no se pisa', () => {
    const r = paso('mejor lo recojo en tienda', { modo: 'Envío' }, {});
    expect(r.entrega.modo).toBe('Retiro en tienda');
    expect(r.alRetiro).toBe(true);
    const ya = paso('mejor lo recojo en tienda', { modo: 'Envío' }, {}, { ...nulo, entrega: { modo: 'Retiro en tienda' } });
    expect(ya.entrega.modo).toBe('Retiro en tienda');
    expect(ya.alRetiro).toBe(true);
    expect(paso('lo recojo en tienda', { modo: 'Retiro en tienda' }, {}).alRetiro).toBeUndefined();
  });
  it('NEGADO: si el comercio no ofrece ese modo (el botón no resuelve) no se anota nada', () => {
    const r = paso('Soy de Norteña', { modo: '' }, { modoPedido: true }, nulo, { modoDeBoton: () => '' });
    expect(r.entrega.modo).toBeUndefined();
    expect(r.reconocido).toBe(false);
  });
  it('no modifica el resultado que recibe (devuelve una copia)', () => {
    const base = { ...nulo, entrega: {} };
    paso('Soy de Norteña', { modo: '' }, { modoPedido: true }, base);
    expect(base.entrega).toEqual({});
  });
});

describe('etEntregaDeTurno: el nombre completo', () => {
  const enNombre = { esperaNombre: true };
  it('cuando el código lo PIDIÓ, dos palabras o más valen con cualquier mezcla de mayúsculas, y el turno no se vuelve «reconocido»', () => {
    const r = paso('mario abel rojas', { modo: 'Retiro en tienda', nombre: '' }, enNombre);
    expect(r.entrega.nombre).toBe('Mario Abel Rojas');
    expect(r.reconocido).toBe(false);
  });
  it('NEGADO: sin que se haya pedido, con cifras, con una cortesía o ya capturado, no se anota', () => {
    expect(paso('mario abel rojas', { modo: 'Retiro en tienda', nombre: '' }, {}).entrega.nombre).toBeUndefined();
    expect(paso('Ana Perez 4412345', { modo: 'Retiro en tienda', nombre: '' }, enNombre).entrega.nombre).toBeUndefined();
    expect(paso('hola buenas tardes', { modo: 'Retiro en tienda', nombre: '' }, enNombre).entrega.nombre).toBeUndefined();
    expect(paso('otro nombre distinto', { modo: 'Retiro en tienda', nombre: 'Ana Perez' }, enNombre).entrega.nombre).toBeUndefined();
    expect(paso('mario abel rojas', { modo: '', nombre: '' }, enNombre).entrega.nombre).toBeUndefined();   // sin modo aún no hay paso de nombre
  });
  it('lo que el código ya leyó no se pisa', () => {
    expect(paso('mario abel rojas', { modo: 'Retiro en tienda', nombre: '' }, enNombre, { ...nulo, entrega: { nombre: 'Ana Perez' } }).entrega.nombre).toBe('Ana Perez');
  });
  it('un nombre de una sola palabra ya capturado se completa; uno de dos palabras no se pisa', () => {
    expect(paso('Ana Perez', { modo: 'Envío', nombre: 'Ana' }, enNombre).entrega.nombre).toBe('Ana Perez');
  });
  it('lanza en voz alta si falta una dependencia', () => {
    expect(() => E['etEntregaDeTurno']!(nulo, {}, 'x', MODOS, {}, { norm })).toThrow(/faltan d\.norm/);
    expect(() => E['etEntregaDeTurno']!(null, {}, 'x', MODOS, {}, d())).toThrow(/falta el resultado/);
  });
});

describe('etBaseDeEntrega: limpiar lo del envío al pasar a retiro', () => {
  const pasos = { retiro: [['nombre', 'documento', 'celular']], envio_BO: [['departamento'], ['ciudad', 'aclaracion'], ['nombre', 'documento', 'celular']], envio_AR: [['provincia', 'ciudad', 'direccion'], ['nombre', 'documento', 'celular']] };
  const entrega = { modo: 'Envío', departamento: 'dep:xx', provincia: '', ciudad: 'Norteña', direccion: '', nombre: 'Ana Perez', documento: '123456', celular: '71234567', aclaracion: 'oficina' };
  it('con `alRetiro` borra el departamento, la ciudad y la aclaración y conserva nombre, documento y celular', () => {
    const r = E['etBaseDeEntrega']!({ alRetiro: true }, entrega, pasos);
    expect(r).toMatchObject({ departamento: '', ciudad: '', aclaracion: '', nombre: 'Ana Perez', documento: '123456', celular: '71234567' });
    expect(entrega.ciudad).toBe('Norteña');   // no toca el original
  });
  it('NEGADO: sin `alRetiro` devuelve la misma entrega, tal cual', () => {
    expect(E['etBaseDeEntrega']!({}, entrega, pasos)).toBe(entrega);
    expect(E['etBaseDeEntrega']!(null, entrega, pasos)).toBe(entrega);
  });
});

describe('etTextoDeConsulta: el texto de envío del destino', () => {
  const dd = { lugaresPorMercado: { AA: ['norteña'].map((x) => norm(x)), BB: ['villa alta'].map((x) => norm(x)) }, claves: { AA: 'Alfa', BB: 'Beta' }, frase: (k: string) => `[${k}]` };
  it('para «envios» y un destino claro devuelve la frase de ese destino, en tuteo o en usted', () => {
    expect(E['etTextoDeConsulta']!('envios', norm('hacen envios a Norteña'), false, dd)).toBe('[d.envioAlfaTu]');
    expect(E['etTextoDeConsulta']!('envios', norm('envio a villa alta'), true, dd)).toBe('[d.envioBetaUsted]');
  });
  it('NEGADO: otra consulta, sin destino o con destinos de dos listas devuelve vacío (vale el texto general del comercio)', () => {
    expect(E['etTextoDeConsulta']!('confianza', norm('envio a Norteña'), false, dd)).toBe('');
    expect(E['etTextoDeConsulta']!('envios', norm('cuanto cuesta el envio'), false, dd)).toBe('');
    expect(E['etTextoDeConsulta']!('envios', norm('envio a norteña o villa alta'), false, dd)).toBe('');
    expect(() => E['etTextoDeConsulta']!('envios', 'x', false, {})).toThrow(/falta d\.frase/);
  });
});
