/**
 * `Flujos/src/modulos/venta-digital/redaccion-ampliada.js` (prefijo `rx`; ajustes de Silvana n.º 7, 8 y 9, botón de Andres del 17/12/2026). Datos FICTICIOS y neutros (ningún comercio real, ningún enlace real de grupo ni mapa).
 * Cada regla trae lo que afirma y lo que niega: los topes del dato, las líneas, la lista blanca de enlaces, los importes en dos monedas contra el catálogo, las cifras técnicas, las cifras de modelo inventadas,
 * el falso negativo (negar lo que el catálogo SÍ tiene) frente a la negación legítima (lo que no tiene) y el saludo sin pregunta. 0 mensajes por conversación.
 */
import { describe, expect, it } from 'vitest';
import { join } from 'node:path';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any;
const f = (r: string): string => join(RAIZ_REPO, 'Flujos', r);
const R = cargarFuente<Record<string, Fn>>(
  [f('src/modulos/venta-digital/carrito.js'), f('src/modulos/venta-digital/montos-del-texto.js'), f('src/modulos/venta-digital/detectores-de-venta.js'), f('src/modulos/venta-digital/redaccion-ampliada.js')],
  ['vcNorm', 'dvNiegaExistencia', 'rxTopes', 'rxLineas', 'rxEnlacesPermitidos', 'rxMontosValidos', 'rxNumerosSinRespaldo', 'rxNiegaLoQueHay', 'rxSoloCortesia', 'rxAfirmaAccion', 'rxAnclado', 'rxNombraAlguna', 'rxPreciosCruzados', 'rxAgregaInformacion', 'rxNombraOtras'],
);
const norm = R['vcNorm']!;
const r = (n: string): Fn => R[n]!;

const DATO = {
  maximo: 1200, maxLineas: 14, maxOraciones: 14, enlaces: ['https://www.tienda-ficticia.example'],
  unidadesTecnicas: ['btu', 'w', 'pulgadas', 'litros', 'l', 'meses', 'hora', 'horas', 'dias', 'm2', 'k'],
  palabrasDeCantidad: ['categorias', 'modelos', 'opciones', 'unidades'],
};
const T = r('rxTopes')(DATO);
/** Un catálogo ficticio: dos aires, dos parlantes, un televisor y una heladera. Bolivia (BOB) y su par en ARS. */
const PIEZAS = [
  { id: 'aire-a12', nombre: 'Aire Marca Uno 12.000 BTU Inverter', area: 'Aires acondicionados', precioCentavos: 341000, moneda: 'BOB' },
  { id: 'aire-c12', nombre: 'Aire Marca Uno 12.000 BTU On/Off', area: 'Aires acondicionados', precioCentavos: 299000, moneda: 'BOB' },
  { id: 'parl-310', nombre: 'Parlante Sonido Fiesta 310', area: 'Parlantes', precioCentavos: 250000, moneda: 'BOB' },
  { id: 'parl-710', nombre: 'Parlante Sonido Fiesta 710', area: 'Parlantes', precioCentavos: 690000, moneda: 'BOB' },
  { id: 'tv-65', nombre: 'Televisor Marca Dos 65 4K', area: 'Televisores', precioCentavos: 820000, moneda: 'BOB' },
  { id: 'hel-300', nombre: 'Heladera Marca Tres 300 L', area: 'Heladeras', precioCentavos: 450000, moneda: 'BOB' },
];
const PRECIOS = { BOB: PIEZAS.map((p) => p.precioCentavos), ARS: [51000000, 103500000] };
const SIN = { tele: 'televisor', tv: 'televisor', refri: 'heladera', bafle: 'parlante' };
const niega = (t: string): boolean => r('rxNiegaLoQueHay')(t, PIEZAS, { norm, niega: (n: string) => r('dvNiegaExistencia')(n, norm), sinonimos: SIN, unidades: T.unidades });

describe('rxTopes: el dato del comercio, validado', () => {
  it('afirma: el dato completo vuelve con sus topes y sus listas', () => {
    expect(T.maximo).toBe(1200);
    expect(T.maxLineas).toBe(14);
    expect(T.unidades.has('btu')).toBe(true);
  });
  it('NIEGA: sin el dato, con un tope fuera de rango, un enlace http o una unidad con mayúsculas, falla en voz alta', () => {
    expect(() => r('rxTopes')(undefined)).toThrow(/falta el dato/);
    expect(() => r('rxTopes')({ ...DATO, maximo: 5000 })).toThrow(/maximo/);
    expect(() => r('rxTopes')({ ...DATO, maxLineas: 0 })).toThrow(/maxLineas/);
    expect(() => r('rxTopes')({ ...DATO, enlaces: ['http://tienda-ficticia.example'] })).toThrow(/enlaces/);
    expect(() => r('rxTopes')({ ...DATO, unidadesTecnicas: ['BTU'] })).toThrow(/unidadesTecnicas/);
    expect(() => r('rxTopes')({ ...DATO, palabrasDeCantidad: [] })).toThrow(/palabrasDeCantidad/);
  });
});

describe('rxLineas y rxEnlacesPermitidos', () => {
  it('cuenta las líneas con contenido: 14 viñetas son 14; las líneas en blanco no cuentan', () => {
    expect(r('rxLineas')(Array.from({ length: 14 }, (_, i) => `• Pieza ${i}`).join('\n'))).toBe(14);
    expect(r('rxLineas')('Uno.\n\n\nDos.')).toBe(2);
    expect(r('rxLineas')('')).toBe(0);
  });
  it('la lista blanca junta los fijos y los del turno, solo https y sin repetidos', () => {
    const l = r('rxEnlacesPermitidos')(DATO.enlaces, ['https://chat.example/grupo-ficticio', '', 'http://inseguro.example', 'javascript:alert(1)', 'https://www.tienda-ficticia.example']);
    expect(l).toEqual(['https://www.tienda-ficticia.example', 'https://chat.example/grupo-ficticio']);
  });
});

describe('rxMontosValidos: importes en Bs y en ARS contra el catálogo vivo de cada moneda (n.º 8)', () => {
  it('afirma: un precio vivo en Bs y su precio vivo en ARS salen juntos', () => {
    expect(r('rxMontosValidos')('El Parlante Sonido Fiesta 310 cuesta Bs 2.500 (ARS 510.000).', PRECIOS, norm, T)).toBe(true);
  });
  it('NIEGA: un importe que no es un precio vivo en ESA moneda no sale (inventado, o el de Bs escrito como ARS)', () => {
    expect(r('rxMontosValidos')('Cuesta Bs 2.400.', PRECIOS, norm, T)).toBe(false);
    expect(r('rxMontosValidos')('Cuesta ARS 2.500.', PRECIOS, norm, T)).toBe(false);
    expect(r('rxMontosValidos')('Cuesta $ 999.000.', PRECIOS, norm, T)).toBe(false);
    // Sin la lista de la otra moneda, ningún importe en ARS se puede respaldar.
    expect(r('rxMontosValidos')('Cuesta ARS 510.000.', { BOB: PRECIOS.BOB, ARS: [] }, norm, T)).toBe(false);
  });
  it('afirma: una cifra técnica tras «serían» o «total» vale (12.000 BTU, 65 pulgadas, un cuarto 4x4)', () => {
    expect(r('rxMontosValidos')('Los que serían ideales son los de 12.000 BTU.', PRECIOS, norm, T)).toBe(true);
    expect(r('rxMontosValidos')('Para un cuarto de 4x4 serían 12000 btu.', PRECIOS, norm, T)).toBe(true);
    expect(r('rxMontosValidos')('En total son 65 pulgadas de pantalla.', PRECIOS, norm, T)).toBe(true);
  });
  it('NIEGA: un total, un descuento o «saldría» con una cifra que no es técnica lo dice el código, no el modelo', () => {
    expect(r('rxMontosValidos')('El total sería 5.990.', PRECIOS, norm, T)).toBe(false);
    expect(r('rxMontosValidos')('Te queda en 4500 con el descuento.', PRECIOS, norm, T)).toBe(false);
    expect(r('rxMontosValidos')('Saldría 3000bs.', PRECIOS, norm, T)).toBe(false);
  });
});

describe('rxNumerosSinRespaldo: una cifra de modelo que ninguna pieza tiene es una pieza inventada (n.º 7)', () => {
  it('afirma (sin inventar): cifras de los nombres, técnicas, horas, cantidades, rangos y la numeración de una lista', () => {
    const t = 'Tenemos el Parlante Sonido Fiesta 310 (200 W) y el 710.\n1. Garantía de 6 a 12 meses.\n2. Atendemos de 9:00 a 18:00 y despachamos en 24 a 48 horas.\nTrabajamos 4 categorías. Televisor de 65 pulgadas a Bs 8.200.';
    expect(r('rxNumerosSinRespaldo')(t, PIEZAS, norm, T)).toBe(false);
  });
  it('NIEGA: un modelo con una cifra que el catálogo no tiene («Sonido Fiesta 520», «Boombox 4») sí se delata', () => {
    expect(r('rxNumerosSinRespaldo')('Tenemos el Parlante Sonido Fiesta 520.', PIEZAS, norm, T)).toBe(true);
    expect(r('rxNumerosSinRespaldo')('Sí, el Boombox 4 está disponible.', PIEZAS, norm, T)).toBe(true);
    expect(r('rxNumerosSinRespaldo')('Te ofrezco el televisor de 85.', PIEZAS, norm, T)).toBe(true);
  });
  it('una cláusula que NIEGA («no contamos con el Boombox 4») no afirma ninguna pieza: con `niega` no se delata; la cifra inventada fuera de la negación, sí', () => {
    const ng = (n: string): boolean => r('dvNiegaExistencia')(n, norm);
    expect(r('rxNumerosSinRespaldo')('No contamos con el Boombox 4; en parlantes trabajamos el 310 y el 710.', PIEZAS, norm, T, ng)).toBe(false);
    expect(r('rxNumerosSinRespaldo')('No contamos con el Boombox 4; te ofrezco el Sonido Fiesta 520.', PIEZAS, norm, T, ng)).toBe(true);
    expect(r('rxNumerosSinRespaldo')('No contamos con el Boombox 4.', PIEZAS, norm, T)).toBe(true);
  });
});

describe('rxNiegaLoQueHay: el falso negativo (n.º 9)', () => {
  it('NIEGA (no es falso negativo): lo que el catálogo no tiene se puede negar, con alternativas en la misma oración', () => {
    expect(niega('No contamos con bicicletas; trabajamos únicamente aires, televisores, heladeras y parlantes.')).toBe(false);
    expect(niega('No trabajamos la marca Inventada; en parlantes manejamos la línea Sonido Fiesta.')).toBe(false);
    expect(niega('En 55 pulgadas de la Marca Dos no tenemos, pero te ofrezco el Televisor Marca Dos 65 4K.')).toBe(false);
    expect(niega('No contamos con el Sonido Fiesta 999, pero sí con el 310 y el 710.')).toBe(false);
    expect(niega('No tenemos heladeras de la Marca Cuatro.')).toBe(false);
    expect(niega('No hay problema, te ayudo.')).toBe(false);
    expect(niega('No tenemos ese modelo en stock.')).toBe(false);
  });
  it('afirma (es falso negativo): negar una pieza o una categoría que SÍ está, también por sinónimo y en plural', () => {
    expect(niega('No tenemos el Sonido Fiesta 710.')).toBe(true);
    expect(niega('Lo siento, no contamos con aires de 12.000 BTU inverter.')).toBe(true);
    expect(niega('No vendemos heladeras.')).toBe(true);
    expect(niega('No manejamos refris.')).toBe(true);
    expect(niega('Parlantes no tenemos.')).toBe(true);
    expect(niega('No tenemos parlantes ni bicicletas.')).toBe(true);   // cada término coordinado se niega por separado
    expect(niega('No tenemos el Sonido Fiesta 710 a Bs 6.900.')).toBe(true);   // el importe agregado tras el nombre no cuenta
  });
  it('NIEGA: términos coordinados que ninguno está en el catálogo («ni bicicletas ni televisores de 55») no son falso negativo', () => {
    expect(niega('No contamos con bicicletas ni con televisores de 55 pulgadas.')).toBe(false);
  });
  it('NIEGA: faltan las dependencias, error en voz alta', () => {
    expect(() => r('rxNiegaLoQueHay')('No tenemos.', PIEZAS, { norm })).toThrow(/faltan las dependencias/);
  });
});

describe('rxSoloCortesia: un saludo o una cortesía no pregunta nada', () => {
  it('afirma: «hola», «buenas tardes», «ok, gracias», «?», «hmm», «jaja»', () => {
    for (const t of ['hola', 'Buenas tardes', 'ok, gracias', '?', '👍', 'hmm', 'jajaja', 'hola?']) expect(r('rxSoloCortesia')(t, norm), t).toBe(true);
  });
  it('NIEGA: una consulta, aunque empiece con un saludo', () => {
    for (const t of ['hola, ¿tienen bicicletas?', 'cocinas y heladeras', 'quiero pagar', 'Jbl boombox 4', 'precio en peso o dólar']) expect(r('rxSoloCortesia')(t, norm), t).toBe(false);
  });
});

describe('rxAfirmaAccion: con el pedido vacío nada se hizo; el texto libre no lo dice (n.º 7)', () => {
  it('afirma (se delata): agregar, reservar, «ya es tuyo», «listo», «va en tu pedido»…', () => {
    for (const t of ['He agregado el parlante.', 'Añadido el parlante.', 'Incluido el aire en tu pedido.', 'Ya es tuyo el televisor.', 'Quedó reservado.', 'Considéralo hecho.', 'Tomé nota del aire.', 'Ok, va el parlante.', 'Lo tienes listo.', 'Te separé la heladera.', 'Ya lo tienes en tu carrito.', 'Quedó la heladera.'])
      expect(r('rxAfirmaAccion')(t, norm), t).toBe(true);
  });
  it('NIEGA (información, no acción): frío/calor, la instalación no incluida, el precio publicado, negar con alternativas', () => {
    for (const t of ['Los dos aires son frío/calor y traen el kit de cañerías. La mano de obra de instalación no está incluida.', 'El más económico es el Aire Marca Uno 12.000 BTU On/Off a Bs 2.990.', 'El precio publicado corresponde solo al equipo. El pasero y el envío no están incluidos y se cotizan según el caso.', 'No contamos con bicicletas; trabajamos aires y parlantes.'])
      expect(r('rxAfirmaAccion')(t, norm), t).toBe(false);
  });
});

describe('rxAnclado y rxNombraAlguna: el texto libre habla de lo consultado (n.º 7)', () => {
  it('afirma: comparte una palabra con sentido con el cliente o con el catálogo, en singular o plural', () => {
    expect(r('rxAnclado')('El pasero se cotiza aparte.', '¿cuánto cuesta el pasero?', PIEZAS, norm)).toBe(true);
    expect(r('rxAnclado')('Los parlantes tienen garantía.', '¿tienen garantía?', PIEZAS, norm)).toBe(true);
    expect(r('rxNombraAlguna')('El Aire Marca Uno 12.000 BTU On/Off es el más económico.', PIEZAS.slice(0, 2), norm)).toBe(true);
    expect(r('rxNombraAlguna')('Los dos aires son frío/calor.', PIEZAS.slice(0, 2), norm)).toBe(true);
  });
  it('NIEGA: un texto que no contesta nada («Hola, soy el asistente…», «gracias por tu mensaje») o que habla de otra pieza', () => {
    expect(r('rxAnclado')('Hola, soy el asistente virtual.', '¿tienen garantía?', PIEZAS, norm)).toBe(false);
    expect(r('rxAnclado')('Perfecto, gracias por tu mensaje.', 'necesito información', PIEZAS, norm)).toBe(false);
    expect(r('rxNombraAlguna')('Tenemos el Televisor Marca Dos 65 4K.', PIEZAS.slice(0, 2), norm)).toBe(false);
  });
});

describe('rxPreciosCruzados: cada importe con la pieza que nombra (n.º 7)', () => {
  const CON = PIEZAS.map((p) => ({ nombre: p.nombre, precios: { BOB: p.precioCentavos, ...(p.id === 'parl-710' ? { ARS: 103500000 } : {}) } }));
  it('afirma (se delata): dos precios verdaderos intercambiados entre dos piezas', () => {
    expect(r('rxPreciosCruzados')('El Aire Marca Uno 12.000 BTU On/Off está a Bs 3.410 y el Aire Marca Uno 12.000 BTU Inverter a Bs 2.990.', CON)).toBe(true);
    expect(r('rxPreciosCruzados')('Parlante Sonido Fiesta 710 a ARS 510.000.', CON)).toBe(true);
  });
  it('NIEGA: cada pieza con su precio, un precio sin nombre delante o un nombre abreviado tras otro importe no se juzgan como cruzados', () => {
    expect(r('rxPreciosCruzados')('El Aire Marca Uno 12.000 BTU On/Off a Bs 2.990 y el Aire Marca Uno 12.000 BTU Inverter a Bs 3.410.', CON)).toBe(false);
    expect(r('rxPreciosCruzados')('El más económico es el Aire Marca Uno 12.000 BTU On/Off a Bs 2.990; el Inverter está a Bs 3.410.', CON)).toBe(false);
    expect(r('rxPreciosCruzados')('Parlante Sonido Fiesta 710 a ARS 1.035.000.', CON)).toBe(false);
  });
});

describe('rxAgregaInformacion: repetir nombres y precios no aporta; una característica sí (n.º 7)', () => {
  it('afirma: una comparación o una característica', () => {
    expect(r('rxAgregaInformacion')('El más económico es el Aire Marca Uno 12.000 BTU On/Off a Bs 2.990.', PIEZAS.slice(0, 2), norm)).toBe(true);
    expect(r('rxAgregaInformacion')('Los dos aires son frío/calor.', PIEZAS.slice(0, 2), norm)).toBe(true);
    expect(r('rxAgregaInformacion')('El Parlante Sonido Fiesta 710 está a Bs 6.900 o ARS 1.035.000.', PIEZAS.slice(3, 4), norm)).toBe(true);   // el precio en la otra moneda
  });
  it('NIEGA: solo el nombre y el precio («Tenemos la Heladera Marca Tres 300 L a Bs 4.500»)', () => {
    expect(r('rxAgregaInformacion')('Tenemos la Heladera Marca Tres 300 L a Bs 4.500.', PIEZAS.slice(5), norm)).toBe(false);
    expect(r('rxAgregaInformacion')('La Heladera Marca Tres 300 L cuesta Bs 4.500.', PIEZAS.slice(5), norm)).toBe(false);
  });
});

describe('rxNombraOtras: con coincidencias, hablar de otra pieza no contesta la consulta (n.º 7)', () => {
  it('afirma: el texto nombra una pieza que no está entre las coincidencias', () => {
    expect(r('rxNombraOtras')('Le muestro el Parlante Sonido Fiesta 310 y la Heladera Marca Tres 300 L.', PIEZAS.slice(2, 4), PIEZAS, norm)).toBe(true);
  });
  it('NIEGA: solo nombra coincidencias, o ninguna pieza por su nombre completo', () => {
    expect(r('rxNombraOtras')('El Parlante Sonido Fiesta 310 es más liviano que el Parlante Sonido Fiesta 710.', PIEZAS.slice(2, 4), PIEZAS, norm)).toBe(false);
    expect(r('rxNombraOtras')('Los parlantes tienen garantía de un año.', PIEZAS.slice(2, 4), PIEZAS, norm)).toBe(false);
  });
});

