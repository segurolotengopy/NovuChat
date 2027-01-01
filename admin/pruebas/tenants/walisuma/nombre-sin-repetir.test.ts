/**
 * WALISUMA · EL NOMBRE NO SE PIDE DOS VECES (01/01/2027, reclamo de Andres; decisión por botón: en un segundo pedido, CONFIRMARLO).
 * Un nombre completo no se pisa con una parte; nombre y apellido sueltos se unen solo si se acaban de pedir; el modelo no lo vuelve a pedir; en el pedido siguiente se pregunta «¿A nombre de …?» dentro del mismo mensaje y el QR no sale sin el «sí».
 * 0 mensajes agregados: cada turno manda los mismos mensajes que antes. Corre el JSON versionado con el modelo simulado. Nombres y teléfonos ficticios.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { ANA, COMPROBANTE, cotejoValidoConCodigo, crear, hablar, mImagen, modelo, mTexto, panelConQr, panelOk, textos } from './mundo';

const PIEZA = [{ id: 'billetera-cuero', cantidad: 1 }];
const RECOJO = { modo: 'Recojo en tienda', ciudad: 'La Paz' };
const TEL = { telefono: '71234567' };
/** Este texto trae un importe ajeno al catálogo: el filtro lo descarta y lo que sale lo escribe el CÓDIGO. */
const FILTRADO = 'Cuesta Bs 9999.';
const PREGUNTA = '¿A nombre de Ana Pérez?';
interface Paso { dice: string | J; entrega?: J; texto?: string; extra?: J; panel?: J; horas?: number }
interface Turno { texto: string; qr: boolean; n: number; avisos: number; entrega: J; prompt: string }

function charla() {
  let paso: Paso = { dice: '' };
  let prompt = '';
  const m = crear({
    medio: { clasificacion: COMPROBANTE }, cotejo: cotejoValidoConCodigo(450),
    dobles: { 'Traer configuración': () => (paso.panel ?? panelOk()) as J },
    modeloDice: (ll) => { prompt = JSON.stringify(ll.cuerpo?.['systemInstruction'] ?? ''); return modelo(paso.texto ?? FILTRADO, { lineas: PIEZA, entrega: paso.entrega ?? {}, ...(paso.extra ?? {}) }); },
  });
  return (p: Paso): Turno => {
    paso = p; prompt = '';
    if (p.horas) m.avanzar(p.horas * 60);
    const t = hablar(m, ANA, typeof p.dice === 'string' ? mTexto(p.dice) : p.dice);
    const ficha = ((m.sd['walisuma'] ?? {}) as J)[ANA] as J;
    return { texto: textos(t).join('\n'), qr: t.mensajes.some((x) => x.tipo === 'image'), n: t.mensajes.length, avisos: t.avisos.length, entrega: ficha['entrega'] as J, prompt };
  };
}
const PIDE: Paso = { dice: 'quiero una billetera de cuero' };
const pideElNombre = (t: Turno): boolean => /nombre completo|nombre y apellido/i.test(t.texto);

describe('el nombre del pedido en curso', () => {
  it('nombre de pila y, al pedirle el completo, el apellido: se unen y sale el QR', () => {
    const d = charla(); d(PIDE);
    const a = d({ dice: 'recojo en La Paz, Ana, 71234567', entrega: { ...RECOJO, ...TEL, nombre: 'Ana' } });
    expect(pideElNombre(a)).toBe(true); expect(a.qr).toBe(false);
    const b = d({ dice: 'Pérez', entrega: { nombre: 'Pérez' } });
    expect(b.entrega['nombre']).toBe('Ana Pérez'); expect(b.qr).toBe(true); expect(pideElNombre(b)).toBe(false);
  });
  it('NEGADO: sin haberlo pedido recién, otro nombre suelto reemplaza, no se une', () => {
    const d = charla(); d(PIDE);
    d({ dice: 'recojo en La Paz, Ana', entrega: { ...RECOJO, nombre: 'Ana' }, texto: 'Anotado, con gusto.' });
    expect(d({ dice: 'Luis', entrega: { nombre: 'Luis' } }).entrega['nombre']).toBe('Luis');
  });
  it('NEGADO: una corrección de una palabra («no, es Luis») reemplaza aunque se acabe de pedir', () => {
    const d = charla(); d(PIDE);
    d({ dice: 'recojo en La Paz, Ana, 71234567', entrega: { ...RECOJO, ...TEL, nombre: 'Ana' } });
    const t = d({ dice: 'no, es Luis', entrega: { nombre: 'Luis' } });
    expect(t.entrega['nombre']).toBe('Luis'); expect(t.qr).toBe(false);
  });
  it('un nombre completo no se pisa con una parte de él', () => {
    const d = charla(); d(PIDE);
    d({ dice: 'a nombre de Ana Pérez', entrega: { nombre: 'Ana Pérez' } });
    const t = d({ dice: 'soy Ana, recojo en La Paz', entrega: { ...RECOJO, nombre: 'Ana' } });
    expect(t.entrega['nombre']).toBe('Ana Pérez'); expect(pideElNombre(t)).toBe(false);
  });
  for (const dice of ['no, es Luis Rojas', 'mejor a nombre de Luis Rojas']) it(`NEGADO: «${dice}» reemplaza el nombre completo`, () => {
    const d = charla(); d(PIDE);
    d({ dice: 'a nombre de Ana Pérez', entrega: { nombre: 'Ana Pérez' } });
    expect(d({ dice, entrega: { nombre: 'Luis Rojas' } }).entrega['nombre']).toBe('Luis Rojas');
  });
  it('un número no completa el nombre: se pide y el QR no sale', () => {
    const d = charla(); d(PIDE); d({ dice: 'recojo en La Paz', entrega: RECOJO });
    const t = d({ dice: 'Ana 71234567', entrega: { nombre: 'Ana 71234567', ...TEL } });
    expect(t.qr).toBe(false); expect(t.entrega['nombre']).toBe('Ana'); expect(pideElNombre(t)).toBe(true);
  });
  it('el modelo vuelve a pedir un nombre ya completo: esa oración no sale y el código pide lo que falta', () => {
    const d = charla(); d(PIDE);
    d({ dice: 'recojo en La Paz a nombre de Ana Pérez', entrega: { ...RECOJO, nombre: 'Ana Pérez' } });
    const t = d({ dice: 'listo', texto: 'Con gusto. ¿Me indica su nombre completo, por favor?' });
    expect(pideElNombre(t)).toBe(false); expect(t.texto).toContain('Con gusto.'); expect(t.texto).toContain('Para completar su pedido necesitamos: teléfono de contacto.'); expect(t.n).toBe(1);
  });
  it('NEGADO: si el nombre falta de verdad, la pregunta del modelo sale tal cual', () => {
    const d = charla(); d(PIDE);
    expect(d({ dice: 'recojo en La Paz', entrega: RECOJO, texto: 'Con gusto. ¿Me indica su nombre completo, por favor?' }).texto).toContain('¿Me indica su nombre completo, por favor?');
  });
  it('el nombre de un mensaje que pasa con la encargada no se pierde', () => {
    const d = charla(); d(PIDE);
    const a = d({ dice: 'soy Ana Pérez y tengo una consulta particular', entrega: { nombre: 'Ana Pérez' }, extra: { quiereHablar: true } });
    expect(a.avisos).toBe(1); expect(a.entrega['nombre']).toBe('Ana Pérez');
    expect(d({ dice: 'recojo en La Paz, 71234567', entrega: { ...RECOJO, ...TEL } }).qr).toBe(true);
  });
  it('si ese nombre completaba la entrega, queda por confirmar y el QR sale con el «sí»', () => {
    const d = charla(); d(PIDE); d({ dice: 'recojo en La Paz, 71234567', entrega: { ...RECOJO, ...TEL } });
    const a = d({ dice: 'soy Ana Pérez y tengo una consulta particular', entrega: { nombre: 'Ana Pérez' }, extra: { quiereHablar: true } });
    expect(a.qr).toBe(false); expect(a.entrega).toMatchObject({ nombre: '', nombrePropuesto: 'Ana Pérez' });
    const b = d({ dice: 'gracias, sigo', texto: 'Con gusto.' });
    expect(b.texto).toContain(PREGUNTA); expect(b.qr).toBe(false);
    expect(d({ dice: 'sí' }).qr).toBe(true);
  });
});

/** Un pedido pagado (comprobante cotejado) y el comienzo del siguiente. */
function segundo(primero: Paso = { dice: 'quiero otra billetera', texto: 'Con gusto.' }) {
  const d = charla(); d(PIDE);
  expect(d({ dice: 'recojo en La Paz, Ana Pérez, 71234567', entrega: { ...RECOJO, ...TEL, nombre: 'Ana Pérez' } }).qr).toBe(true);
  const tras = d({ dice: mImagen(), panel: panelConQr(450) });
  return { d, tras, t: d(primero) };
}
describe('el segundo pedido: el nombre se confirma una vez, en un mensaje que igual sale', () => {
  it('del pedido anterior queda SOLO el nombre, por confirmar: ni teléfono, ni ciudad, ni dirección', () => {
    const { tras } = segundo();
    expect(tras.entrega).toEqual({ modo: '', ciudad: '', direccion: '', nombre: '', telefono: '', ubicacion: null, nombrePropuesto: 'Ana Pérez' });
  });
  it('la pregunta va en el mismo mensaje, una vez; al modelo no se le da el nombre por sabido ni se le manda pedirlo', () => {
    const { d, t } = segundo();
    expect(t.texto).toContain(PREGUNTA); expect(t.n).toBe(1); expect(t.qr).toBe(false); expect(pideElNombre(t)).toBe(false);
    expect(t.prompt).not.toMatch(/conocidos: [^\\]*Ana Pérez|FALTAN[^\\]*nombre/);
    const b = d({ dice: 'recojo en La Paz', entrega: RECOJO, texto: 'Anotado.' });
    expect(b.texto).not.toContain(PREGUNTA); expect(b.n).toBe(1); expect(b.entrega['nombre']).toBe('');
  });
  for (const dice of ['sí', 'Si, por favor', 'correcto', 'a mi nombre', 'sí, a nombre de Ana Pérez', 'sí, recojo en La Paz']) it(`«${dice}» lo confirma`, () => {
    const { d } = segundo();
    expect(d({ dice, texto: 'Anotado.' }).entrega['nombre']).toBe('Ana Pérez');
    expect(d({ dice: 'recojo en La Paz, 71234567', entrega: { ...RECOJO, ...TEL } }).qr).toBe(true);
  });
  it('otro nombre lo reemplaza (pedido para otra persona)', () => {
    const { d } = segundo();
    expect(d({ dice: 'no, a nombre de Luis Rojas', entrega: { nombre: 'Luis Rojas' } }).entrega['nombre']).toBe('Luis Rojas');
  });
  it('NEGADO: «sí, pero es para otra persona» y «no» no confirman: se pide el nombre completo', () => {
    for (const dice of ['sí, pero es para otra persona', 'no']) {
      const { d } = segundo();
      const t = d({ dice, entrega: { nombre: 'Ana Pérez' } });
      expect(t.entrega['nombre'], dice).toBe(''); expect(t.entrega['nombrePropuesto'], dice).toBeUndefined(); expect(pideElNombre(t), dice).toBe(true); expect(t.qr, dice).toBe(false);
    }
  });
  it('NEGADO: el modelo trae el nombre de la charla anterior sin que el cliente lo diga: no confirma ni sale el QR, aunque diga «quiero pagar»', () => {
    const { d } = segundo();
    const a = d({ dice: 'recojo en La Paz, 71234567', entrega: { ...RECOJO, ...TEL, nombre: 'Ana Pérez' }, texto: 'Anotado.' });
    expect(a.qr).toBe(false); expect(a.texto).toContain(PREGUNTA); expect(a.n).toBe(1); // es lo único que falta: se pregunta otra vez
    const b = d({ dice: 'quiero pagar', entrega: { nombre: 'Ana Pérez' } });
    expect(b.qr).toBe(false); expect(b.texto).toMatch(/a nombre de Ana Pérez\?/i);
    expect(d({ dice: 'sí' }).qr).toBe(true);
  });
  it('NEGADO: un «sí» que no responde a la pregunta (el mensaje anterior no la traía) no confirma', () => {
    const { d } = segundo();
    d({ dice: 'recojo en La Paz', entrega: RECOJO, texto: '¿Desea ver otra pieza?' });
    expect(d({ dice: 'sí', texto: 'Anotado.' }).entrega['nombre']).toBe('');
  });
  it('NEGADO: pasadas 48 horas el nombre se olvida, como antes', () => {
    const d = charla(); d(PIDE); d({ dice: 'recojo en La Paz, Ana Pérez, 71234567', entrega: { ...RECOJO, ...TEL, nombre: 'Ana Pérez' } }); d({ dice: mImagen(), panel: panelConQr(450) });
    const t = d({ ...PIDE, horas: 49, texto: 'Con gusto.' });
    expect(t.texto).not.toContain('Ana Pérez'); expect(t.entrega['nombrePropuesto']).toBeUndefined();
  });
});
