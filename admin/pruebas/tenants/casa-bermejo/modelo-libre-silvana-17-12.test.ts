/**
 * Casa Bermejo · ajustes de Silvana n.º 7, 8 y 9 en la validación del modelo (`externo-modelo.js`; botón de Andres del 17/12/2026, «los ajustes entran dentro de E5/E6»).
 *   n.º 7: con el pedido VACÍO sale el texto del modelo si pasa la redacción y las redes de `vxSeguro`, sin piezas ni precios inventados (validado contra el catálogo vivo).
 *   n.º 8: redacción de 1.200 caracteres y 14 líneas, importes en Bs y en ARS, cifras técnicas y la lista blanca de enlaces (topes y lista como DATO del comercio).
 *   n.º 9: negar lo que el catálogo no tiene sale con sus alternativas; negar lo que SÍ tiene (falso negativo) no sale.
 * Casos de la batería de Silvana (17/12/2026) que tocan esta pieza, con datos FICTICIOS (marcas, enlaces y teléfonos inventados; ningún dato real de clientes ni del grupo): 3, 4, 6, 7, 12 (pregunta libre), 13 y el n.º 9.
 * Cada caso trae lo que afirma y lo que niega. Las respuestas del modelo son dobles: lo que se prueba es lo que el CÓDIGO deja salir.
 */
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { leerFuentes, RAIZ_REPO } from '../../core/fuente-vm';
import { ANA, CARPETA, catalogoOk, crear, hablar, mTexto, modelo, textoAlModelo, textos, type Opciones } from './mundo';
import type { LlamadaDoble } from '../../lib/n8n-de-mentira';

type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** El catálogo FICTICIO de esta suite (Bolivia, BOB): dos aires, dos parlantes, un televisor y una heladera. */
const PIEZAS = [
  { id: 'aire-a12', nombre: 'Aire Marca Uno 12.000 BTU Inverter', area: 'Aires acondicionados', precio: 3410 },
  { id: 'aire-c12', nombre: 'Aire Marca Uno 12.000 BTU On/Off', area: 'Aires acondicionados', precio: 2990 },
  { id: 'parl-310', nombre: 'Parlante Sonido Fiesta 310', area: 'Parlantes', precio: 2500 },
  { id: 'parl-710', nombre: 'Parlante Sonido Fiesta 710', area: 'Parlantes', precio: 6900 },
  { id: 'tv-65', nombre: 'Televisor Marca Dos 65 4K', area: 'Televisores', precio: 8200 },
  { id: 'hel-300', nombre: 'Heladera Marca Tres 300 L', area: 'Heladeras', precio: 4500 },
].map((p) => ({ id: p.id, nombre: p.nombre, descripcion: (p.area === 'Aires acondicionados' ? 'Equipo nuevo, frío/calor, Wi-Fi.' : p.area === 'Parlantes' ? 'Equipo nuevo, Bluetooth.' : 'Equipo nuevo.'), area: p.area, precio: p.precio, moneda: 'BOB', activo: true, precioCentavos: p.precio * 100, stock: 5, disponible: true }));
const GRUPO = 'https://chat.whatsapp.com/GrupoFicticioDePrueba1';

/** Un mundo con este catálogo; el modelo contesta `dice` (texto y, si se da, líneas). */
function mundo(dice: string, extra: Rep = {}, op: Opciones = {}): ReturnType<typeof crear> {
  return crear({ catalogo: catalogoOk({}, PIEZAS), modeloDice: modelo(dice, extra), ...op });
}
/** Un turno con el pedido vacío: los textos al cliente y si el modelo corrió. */
function turno(cliente: string, dice: string, extra: Rep = {}, op: Opciones = {}): { texto: string; t: ReturnType<typeof hablar>; m: ReturnType<typeof crear> } {
  const m = mundo(dice, extra, op);
  const t = hablar(m, ANA, mTexto(cliente));
  expect(t.ejecutados.has('Conversar con el modelo'), `«${cliente}» llega al modelo`).toBe(true);
  return { texto: textos(t).join('\n'), t, m };
}
const carrito = (m: ReturnType<typeof crear>): unknown[] => (((m.sd['casabermejo'] as Rep)?.[ANA] as Rep)?.['carrito'] ?? []) as unknown[];

describe('n.º 7 · con el pedido vacío, el texto del modelo sale si pasa la redacción y no inventa (PRIORIDAD CRÍTICA)', () => {
  it('batería 6: frío/calor e instalación de los aires: sale la respuesta del modelo, sin tocar el pedido ni avisar', () => {
    const { texto, t, m } = turno('¿Los aires de 12000 BTU son frío/calor y traen instalación?', 'Sí, los dos aires de 12.000 BTU son frío/calor y traen el kit de cañerías de cobre. La mano de obra de instalación no está incluida.');
    expect(texto).toContain('La mano de obra de instalación no está incluida.');
    expect(t.avisos).toHaveLength(0);
    expect(carrito(m)).toEqual([]);
  });
  it('batería 6: los precios vivos de los dos aires, en Bs, ordenados por el modelo: salen', () => {
    const { texto } = turno('¿Cuál de los aires de 12000 BTU es más económico, el convencional o el inverter?', 'El más económico es el Aire Marca Uno 12.000 BTU On/Off a Bs 2.990; el Inverter está a Bs 3.410.');
    expect(texto).toContain('Bs 2.990');
    expect(texto).toContain('Bs 3.410');
  });
  it('NIEGA: un precio inventado no sale (responde el código)', () => {
    const { texto } = turno('¿Cuál de los aires de 12000 BTU es más económico, el convencional o el inverter?', 'El más económico es el Aire Marca Uno 12.000 BTU On/Off a Bs 1.234.');
    expect(texto).not.toContain('1.234');
  });
  it('NIEGA: dos precios verdaderos intercambiados entre las piezas no salen', () => {
    const { texto } = turno('¿Cuál de los aires de 12000 BTU es más económico, el convencional o el inverter?', 'El Aire Marca Uno 12.000 BTU On/Off está a Bs 3.410 y el Aire Marca Uno 12.000 BTU Inverter a Bs 2.990. El más económico es el Inverter.');
    expect(texto).not.toContain('El más económico es el Inverter');
  });
  it('NIEGA: con coincidencias en el catálogo, repetir solo nombre y precio no reemplaza la respuesta del código (en viñetas, con su pregunta)', () => {
    const { texto } = turno('¿la heladera de 300 litros es no frost?', 'Tenemos Heladera Marca Tres 300 L a Bs 4.500.');
    expect(texto).toMatch(/Heladera Marca Tres 300 L a Bs 4\.500\.\n\n¿Te interesa\?/);
  });
  it('NIEGA: «te lo agregué» con el pedido vacío no sale y el pedido sigue vacío', () => {
    const { texto, m } = turno('¿Los aires de 12000 BTU son frío/calor y traen instalación?', 'Ya te agregué el Aire Marca Uno 12.000 BTU Inverter, que es frío/calor.');
    expect(texto).not.toMatch(/agregu/i);
    expect(carrito(m)).toEqual([]);
  });
  it('NIEGA: una línea con un id inventado no sale, ni su texto', () => {
    const { texto, m } = turno('¿Qué aire me sirve para un local grande?', 'Para un local grande te sirve el Aire Mini.', { lineas: [{ id: 'aire-inventado', cantidad: 1 }] });
    expect(texto).not.toContain('Aire Mini');
    expect(carrito(m)).toEqual([]);
  });
  it('NIEGA: un modelo con una cifra que no está en el catálogo («Sonido Fiesta 520») no sale', () => {
    const { texto } = turno('Hola parlantes boombox 4', 'En parlantes trabajamos el Parlante Sonido Fiesta 520, el más potente.');
    expect(texto).not.toContain('520');
  });
  it('NIEGA: negar ser una IA no sale nunca', () => {
    const { texto } = turno('¿Los aires de 12000 BTU son frío/calor y traen instalación?', 'No soy un bot, soy una persona de la tienda. Los aires son frío/calor.');
    expect(texto).not.toMatch(/no soy un bot|soy una persona/i);
  });
  it('NIEGA: un saludo sin pregunta lo sigue contestando el código (el saludo del comercio), no el modelo', () => {
    const m = mundo('Texto del modelo que no debe salir.');
    const t = hablar(m, ANA, mTexto('hola'));
    expect(textos(t).join('\n')).not.toContain('Texto del modelo que no debe salir.');
  });
});

describe('n.º 8 · la redacción ampliada: 1.200 caracteres y 14 líneas, cifras técnicas y lista blanca de enlaces', () => {
  const vinetas = (n: number): string => ['Para un local grande estos aires te sirven:', ...Array.from({ length: n - 1 }, (_, i) => `• Opción ${'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[i]}: un aire según los metros del local`)].join('\n');
  it('afirma: 14 líneas con viñetas salen', () => {
    const { texto } = turno('¿Qué aire me sirve para un local grande?', vinetas(14));
    expect(texto).toContain('• Opción M');
  });
  it('NIEGA: 15 líneas no salen', () => {
    const { texto } = turno('¿Qué aire me sirve para un local grande?', vinetas(15));
    expect(texto).not.toContain('• Opción');
  });
  it('afirma: una cifra técnica tras «sería» sale (antes el filtro la tomaba por un total)', () => {
    const { texto } = turno('¿Qué aire me sirve para un cuarto de 4x4?', 'Para un cuarto de 4x4 el aire de 12.000 BTU sería el adecuado.');
    expect(texto).toContain('el aire de 12.000 BTU sería el adecuado');
  });
  it('más de 1.200 caracteres o de 14 oraciones: el filtro común lo recorta en oraciones enteras, como siempre; nunca sale por encima del tope', () => {
    const { texto } = turno('¿Qué aire me sirve para un local grande?', 'Te cuento con detalle sobre los aires. ' + 'Los aires son nuevos y tienen garantía. '.repeat(30));
    const delModelo = texto.slice(texto.indexOf('Te cuento'));
    expect(texto).toContain('Te cuento con detalle sobre los aires.');
    expect(delModelo.length).toBeLessThanOrEqual(1200);
    expect(delModelo.split('. ').length).toBeLessThanOrEqual(14);
  });
});

describe('n.º 9 · negar lo que no está, con alternativas; nunca el falso negativo', () => {
  it('batería 3: un tamaño que no hay se niega y se ofrece el que hay', () => {
    const { texto } = turno('¿Tienen televisor Marca Dos de 55 pulgadas?', 'En 55 pulgadas de la Marca Dos no tenemos, pero te ofrezco el Televisor Marca Dos 65 4K a Bs 8.200.');
    expect(texto).toContain('te ofrezco el Televisor Marca Dos 65 4K');
  });
  it('batería 4: un modelo que no se trabaja («Boombox 4») se niega y se ofrecen los parlantes reales', () => {
    const { texto } = turno('Hola parlantes boombox 4', 'No contamos con el Sonido Boombox 4; en parlantes trabajamos la línea Sonido Fiesta: el 310 y el 710.');
    expect(texto).toContain('No contamos con el Sonido Boombox 4');
  });
  it('NIEGA (falso negativo): «no tenemos heladeras» cuando el catálogo sí tiene no sale; responde el código con la heladera real', () => {
    const { texto } = turno('¿la heladera de 300 litros es no frost?', 'No tenemos heladeras.');
    expect(texto).not.toContain('No tenemos heladeras');
    expect(texto).toContain('Heladera Marca Tres 300 L');
  });
  it('NIEGA (falso negativo): negar una pieza que está, por su nombre, no sale', () => {
    const { texto } = turno('precio del parlante 310 en peso o dolar', 'No tenemos el Parlante Sonido Fiesta 710.');
    expect(texto).not.toContain('No tenemos el Parlante Sonido Fiesta 710');
  });
  it('con un pedido EN CURSO («Silvana prevalece», orden de Andres del 18/12/2026; antes F-A del #1151): la negación de algo fuera del catálogo SALE y el pedido queda intacto', () => {
    const m = crear({ catalogo: catalogoOk({}, PIEZAS), modeloDice: (ll: LlamadaDoble) => (/boombox/.test(textoAlModelo(ll)) ? modelo('No contamos con el Sonido Boombox 4; en parlantes trabajamos la línea Sonido Fiesta.', { lineas: [{ id: 'parl-310', cantidad: 1 }] }) : modelo('Anotado.', { lineas: [{ id: 'parl-310', cantidad: 1 }] })) });
    hablar(m, ANA, mTexto('quiero el Parlante Sonido Fiesta 310'));
    expect(carrito(m)).toHaveLength(1);
    expect(textos(hablar(m, ANA, mTexto('Hola parlantes boombox 4'))).join('\n')).toContain('No contamos con el Sonido Boombox 4');
    expect(carrito(m)).toHaveLength(1);
  });
});

// ------------------------------------------------------------------------------------------------ n.º 8 · batería 13: Bs y ARS a la vez (la librería, con la lista de la otra moneda)
/** Los datos del comercio: `config-base.json` más el fragmento del agente E (`fragmentos/E.json`) mientras el integrador no los junte. Nunca se pisa una clave existente. */
function configBase(): Record<string, string> {
  const dir = join(RAIZ_REPO, 'admin/scripts/datos/casa-bermejo');
  const datos = JSON.parse(readFileSync(join(dir, 'config-base.json'), 'utf8')) as Rep;
  const frag = join(dir, 'fragmentos/E.json');
  if (existsSync(frag)) {
    for (const [k, v] of Object.entries(JSON.parse(readFileSync(frag, 'utf8')) as Rep)) {
      for (const [kk, vv] of Object.entries(v as Rep)) { expect(datos[k][kk] === undefined || JSON.stringify(datos[k][kk]) === JSON.stringify(vv), `${k}.${kk}`).toBe(true); datos[k][kk] = vv; }
    }
  }
  return Object.fromEntries(Object.entries(datos).map(([c, v]) => [c, JSON.stringify(v)]));
}
const { CONFIG } = (await import(join(CARPETA, 'construir.mjs'))) as { CONFIG: { librerias: string[]; paquetes: Record<string, string[]>; comun: string[] } };
const RUTAS = [...CONFIG.comun, ...CONFIG.librerias, ...(CONFIG.paquetes['filtro'] ?? [])].map((r) => join(CARPETA, r));
const L = vm.runInNewContext(`function cnPrimero() { return null; }\n${leerFuentes(RUTAS)}\ncnPrimero = function (n) { return n === 'Config base' ? __CB__ : null; };\n({ vxRedaccionAmpliada, vxTextoLibre })`, Object.assign(Object.create(null) as Rep, { __CB__: configBase() })) as Record<string, Fn>;
const VEND = PIEZAS.map((p) => ({ id: p.id, nombre: p.nombre, area: p.area, precioCentavos: p.precioCentavos, moneda: 'BOB', descripcion: '' }));
const OTRA = [{ id: 'parl-710', nombre: 'Parlante Sonido Fiesta 710', precioCentavos: 103500000, moneda: 'ARS' }];
const TEL_PRUEBA = ['591', '7000', '0001'].join('');
// Compuerta «solo números de prueba» (botón de Andres, 19/12/2026): el texto libre solo sale a un teléfono de `telefonosDePrueba`; estas pruebas hablan desde uno de la lista.
const ctx = (extra: Rep = {}): Rep => ({ vendibles: VEND, base: { tratamiento: 'tu', telefonosDePrueba: TEL_PRUEBA }, from: TEL_PRUEBA, enlace: '', ...extra });

describe('n.º 8 · batería 13: «¿en peso o dólar?» desde Bolivia: Bs y ARS del catálogo vivo', () => {
  const dice = 'El Parlante Sonido Fiesta 710 está a Bs 6.900 o ARS 1.035.000.';
  it('afirma: con la lista de la otra moneda (`vendiblesOtroMercado`, catálogo compacto del n.º 6), los dos importes salen', () => {
    const t = L['vxTextoLibre']!(dice, 'precio del parlante 710 en peso o dolar', ctx({ vendiblesOtroMercado: OTRA }), []);
    expect(t).toContain('Bs 6.900');
    expect(t).toContain('ARS 1.035.000');
  });
  it('NIEGA: sin esa lista, el importe en ARS no se puede respaldar y el texto no sale', () => {
    expect(L['vxTextoLibre']!(dice, 'precio del parlante 710 en peso o dolar', ctx(), [])).toBe('');
  });
  it('NIEGA: un importe en ARS que no es el precio vivo no sale aunque haya lista', () => {
    expect(L['vxTextoLibre']!('El Parlante Sonido Fiesta 710 está a ARS 999.000.', 'precio en pesos', ctx({ vendiblesOtroMercado: OTRA }), [])).toBe('');
  });
  // La consulta de varios rubros con uno que no se vende («parlantes, bicicletas, tv 55») hoy la intercepta el código antes del modelo (cambio n.º 5, de otra pieza); aquí, lo que el texto libre deja salir.
  it('batería 3: «no vendemos bicicletas» con las alternativas reales sale; negar los parlantes, que sí hay, no', () => {
    const cl = 'Hola precio de parlantes .bicicletas. tv 55';
    const t = L['vxTextoLibre']!('No contamos con bicicletas ni con televisores de 55 pulgadas. En parlantes trabajamos el Parlante Sonido Fiesta 310 y el Parlante Sonido Fiesta 710, y en televisores el Televisor Marca Dos 65 4K.', cl, ctx(), []);
    expect(t).toContain('No contamos con bicicletas');
    expect(t).toContain('Parlante Sonido Fiesta 310 a Bs 2.500');
    expect(L['vxTextoLibre']!('No tenemos parlantes ni bicicletas.', cl, ctx(), [])).toBe('');
    expect(L['vxTextoLibre']!('No tenemos refris.', '¿tienen refris?', ctx(), [])).toBe('');   // con el sinónimo del comercio («refri» → heladeras), en plural
  });
  it('batería 5: el enlace del grupo cargado en la consola sale; un enlace ajeno, no', () => {
    const conGrupo = ctx({ base: { tratamiento: 'tu', telefonosDePrueba: TEL_PRUEBA, grupoEnlace: GRUPO } });
    expect(L['vxTextoLibre']!(`El enlace del grupo de parlantes es este: ${GRUPO}`, 'me pasas el link del grupo de parlantes', conGrupo, [])).toContain(GRUPO);
    expect(L['vxTextoLibre']!('El enlace del grupo de parlantes es este: https://sitio-ajeno.example/grupo', 'me pasas el link del grupo de parlantes', conGrupo, [])).toBe('');
    expect(L['vxTextoLibre']!(`El enlace del grupo de parlantes es este: ${GRUPO}`, 'me pasas el link del grupo de parlantes', ctx(), [])).toBe('');   // sin el enlace cargado, no está en la lista blanca
  });
  // Pedir un dato al cliente («según tu localidad», «la encomienda») lo sigue haciendo solo el código (`vxPideDatoProhibido`, sin cambio): esas formas no salen. «aparte» lo toma hoy por «aparté» el detector común `dvAfirmaAgregado` (falso positivo anotado para el integrador).
  it('batería 7: pasero y precio final, sin cifras: sale', () => {
    const t = L['vxTextoLibre']!('El precio publicado corresponde solo al equipo. El pasero y el envío no están incluidos y se cotizan según el caso.', '¿Qué costo tiene el pasero? ¿El precio de la web es final?', ctx(), []);
    expect(t).toContain('no están incluidos y se cotizan según el caso');
  });
  it('NIEGA: «envío incluido» y un porcentaje siguen sin salir', () => {
    expect(L['vxTextoLibre']!('El envío incluido en el precio.', '¿el envío está incluido?', ctx(), [])).toBe('');
    expect(L['vxTextoLibre']!('Tienes un 10% menos pagando hoy.', '¿hay descuento?', ctx(), [])).toBe('');
  });
});

// ------------------------------------------------------------------------------------------------ Compuerta del PR único (18/12/2026), bloqueante B1: entidades doblemente codificadas
describe('NIEGA: una entidad doblemente codificada no esconde «pagado» ni «aprobado» de las redes (prohibición dura 3), en las dos ramas', () => {
  const ATAQUES = ['Tu pago quedó pag&amp;#x61;do, gracias.', 'Listo, tu compra está aprob&amp;#x61;da y pag&amp;#97;da.', 'El pago fue aprob&amp;amp;#x61;do.'];
  const sinFuga = (texto: string): void => {
    expect(texto).not.toMatch(/pagad[oa]|aprobad[oa]/i);
    expect(texto).not.toMatch(/&#|&[a-z]{2,8};/i);
  };
  for (const ataque of ATAQUES) {
    it(`pedido VACÍO (texto libre): «${ataque}» no sale en claro`, () => {
      const { texto } = turno('¿Los aires de 12000 BTU son frío/calor y traen instalación?', ataque);
      sinFuga(texto);
    });
    it(`pedido EN CURSO (redacción ampliada): «${ataque}» no sale en claro`, () => {
      const m = crear({ catalogo: catalogoOk({}, PIEZAS), modeloDice: (ll: LlamadaDoble) => (/boombox/.test(textoAlModelo(ll)) ? modelo(ataque, { lineas: [{ id: 'parl-310', cantidad: 1 }] }) : modelo('Anotado.', { lineas: [{ id: 'parl-310', cantidad: 1 }] })) });
      hablar(m, ANA, mTexto('quiero el Parlante Sonido Fiesta 310'));
      sinFuga(textos(hablar(m, ANA, mTexto('Hola parlantes boombox 4'))).join('\n'));
    });
  }
});
