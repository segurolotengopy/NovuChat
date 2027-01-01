/**
 * Piezas COMUNES de venta-digital que dan formato a los precios del texto libre del modelo (`redaccion-ampliada.js`: `rxImportesDelTexto`, `rxCorregirPrecios`, `rxFormatearImportes`, `rxHayDolarSuelto`;
 * y su uso en `vxRedaccionLibre`, `texto-libre-del-modelo.js`). Datos FICTICIOS y neutros: ningún comercio ni nombre de cliente. 0 mensajes por conversación agregados o quitados.
 * Reglas, cada una con su prueba afirmada y su prueba negada:
 *   1. Una lista con barras («N / M / K ARS») comparte la moneda: no pierde ni repite un importe, y cada importe se valida contra el catálogo.
 *   2. Un rango con la moneda delante y un punto final («de Bs N a M.») se valida igual que los demás importes.
 *   3. El «$» solo es el peso argentino: pasa a «ARS» solo con contexto argentino (mercado AR, o el texto dice ARS o pesos argentinos); nunca se vuelve boliviano ni queda suelto (podría leerse como dólares).
 *   4. Un RANGO («Bs X a Bs Y» y sus formas) cuyos extremos son precios de piezas de familias distintas (categoría y primera palabra del nombre) pierde su paréntesis o su oración; lo demás sale igual
 *      (`rxRangoDeOtraFamilia`, `rxSinRangosDeOtraFamilia`; conversación real del 20/12/2026, el precio de un accesorio como «desde» de una familia de televisores).
 */
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (...a: any[]) => any;
const f = (r: string): string => join(RAIZ_REPO, 'Flujos', 'src/modulos/venta-digital', r);
const R = cargarFuente<Record<string, Fn>>(
  [f('carrito.js'), f('montos-del-texto.js'), f('detectores-de-venta.js'), f('redaccion-ampliada.js')],
  ['rxImportesDelTexto', 'rxCorregirPrecios', 'rxFormatearImportes', 'rxHayDolarSuelto', 'vcMonto', 'rxRangoDeOtraFamilia', 'rxSinRangosDeOtraFamilia', 'vcNorm'],
);
const r = (n: string): Fn => R[n]!;
const monto = (c: number, m: string): string => r('vcMonto')(c, m);
const PRECIOS = { BOB: [410000, 510000], ARS: [59500000, 62000000, 65000000, 55000000] };
const fmt = (t: string, esAR?: boolean): string => r('rxFormatearImportes')(t, PRECIOS, monto, esAR);

describe('regla 1 · una lista con barras comparte la moneda y no pierde ni repite un importe', () => {
  it('afirma: «595.000 / 620.000 / 650.000 ARS» pasa a «ARS» en cada importe, sin repetir ninguno', () => {
    expect(fmt('Azul / Camuflado / Negro: 595.000 / 620.000 / 650.000 ARS')).toBe('Azul / Camuflado / Negro: ARS 595.000 / ARS 620.000 / ARS 650.000');
  });
  it('afirma: la lista con la moneda delante también', () => {
    expect(fmt('Desde ARS 595.000 / 620.000.')).toBe('Desde ARS 595.000 / ARS 620.000.');
  });
  it('niega: un importe que no es precio de nadie queda como está (la lista no se corrompe)', () => {
    expect(fmt('595.000 / 999.000 ARS')).toBe('ARS 595.000 / 999.000');
  });
  it('afirma: rxCorregirPrecios no ata los importes de una lista a la pieza nombrada: no cambia ninguno', () => {
    const piezas = [{ nombre: 'Parlante Uno', precios: { ARS: 59500000 } }];
    const t = 'Parlante Uno Azul / Camuflado / Negro: 595.000 / 620.000 / 650.000 ARS';
    expect(r('rxCorregirPrecios')(t, piezas, monto, PRECIOS)).toBe(t);
  });
  it('niega: un importe suelto, atado a su pieza, sí se corrige al del catálogo (la regla de siempre)', () => {
    const piezas = [{ nombre: 'Parlante Uno', precios: { ARS: 59500000 } }];
    expect(r('rxCorregirPrecios')('Parlante Uno a 620.000 ARS', piezas, monto, PRECIOS)).toBe('Parlante Uno a ARS 595.000');
  });
  it('afirma: rxImportesDelTexto lee los tres importes de la lista, en ARS; niega: no inventa uno de más', () => {
    const x = r('rxImportesDelTexto')('595.000 / 620.000 / 650.000 ARS');
    expect(x.map((m: { c: number }) => m.c)).toEqual([59500000, 62000000, 65000000]);
    expect(x.every((m: { moneda: string }) => m.moneda === 'ARS')).toBe(true);
  });
});

describe('regla 2 · «de Bs N a M.» (moneda delante y punto final) se valida como los demás importes', () => {
  it('afirma: el extremo M, con el punto final, es un importe de Bs', () => {
    const x = r('rxImportesDelTexto')('Los hay de Bs 4.100 a 5.100.');
    expect(x.map((m: { c: number; moneda: string }) => [m.c, m.moneda])).toEqual([[410000, 'BOB'], [510000, 'BOB']]);
  });
  it('afirma: M sin punto final se lee igual', () => {
    expect(r('rxImportesDelTexto')('de Bs 4.100 a 5.100').map((m: { c: number }) => m.c)).toEqual([410000, 510000]);
  });
  it('niega: el punto final no se confunde con un decimal («Bs 4.100 a 5.100.5» no es 5.100)', () => {
    const x = r('rxImportesDelTexto')('de Bs 4.100 a 5.100.');
    expect(x.some((m: { c: number }) => m.c === 51000)).toBe(false);
  });
  it('afirma: el formato del sistema lleva la moneda a los dos extremos y deja el punto final', () => {
    expect(fmt('Van de Bs 4.100 a 5.100.')).toBe('Van de Bs 4.100 a Bs 5.100.');
  });
  it('niega: un extremo que no es precio de ninguna pieza queda sin formato (y lo detecta la validación)', () => {
    expect(fmt('Van de Bs 4.100 a 7.777.')).toBe('Van de Bs 4.100 a 7.777.');
    expect(r('rxImportesDelTexto')('Van de Bs 4.100 a 7.777.').some((m: { c: number }) => PRECIOS.BOB.indexOf(m.c) < 0)).toBe(true);
  });
});

describe('regla 3 · «$» es peso argentino solo con contexto argentino; nunca boliviano ni suelto', () => {
  it('afirma: con contexto argentino, «$595.000» pasa a «ARS 595.000»', () => {
    expect(fmt('El Boombox cuesta $595.000 y el otro $ 620.000.', true)).toBe('El Boombox cuesta ARS 595.000 y el otro ARS 620.000.');
  });
  it('niega: sin contexto argentino el «$» NO se convierte (y rxHayDolarSuelto lo delata)', () => {
    const t = fmt('El Boombox cuesta $595.000.', false);
    expect(t).toBe('El Boombox cuesta $595.000.');
    expect(r('rxHayDolarSuelto')(t)).toBe(true);
    expect(fmt('El Boombox cuesta $595.000.')).toBe('El Boombox cuesta $595.000.');
  });
  it('niega: el «$» NUNCA se vuelve un importe de Bolivia, ni con un precio que existe en Bs', () => {
    for (const esAR of [true, false, undefined]) {
      const t = fmt('Cuesta $4.100 y $ 5.100.', esAR);
      expect(t).not.toMatch(/\bBs\b/);
      expect(t).not.toMatch(/\bBOB\b/i);
    }
  });
  it('niega: un «$» con un número que no es precio queda sin convertir (no se inventa un ARS)', () => {
    expect(fmt('Cuesta $123.456.', true)).toBe('Cuesta $123.456.');
  });
  it('afirma: tras formatear con contexto argentino no queda «$» suelto', () => {
    expect(r('rxHayDolarSuelto')(fmt('Desde $595.000 / 620.000.', true))).toBe(false);
  });
  it('afirma: «$595.000 ARS» y «$ 620.000 ARS» (el peso dicho dos veces) salen «ARS N», sin el «$», con o sin contexto argentino', () => {
    for (const esAR of [true, false, undefined]) {
      expect(fmt('Uno: $595.000 ARS • Dos: $ 620.000 ARS.', esAR)).toBe('Uno: ARS 595.000 • Dos: ARS 620.000.');
      expect(r('rxHayDolarSuelto')(fmt('Uno: $595.000 ARS.', esAR))).toBe(false);
    }
  });
  it('niega: «$N ARS» con N que no es precio de nadie no pierde el «$» y no sale (rxHayDolarSuelto lo delata)', () => {
    const t = fmt('Uno: $999.000 ARS.', true);
    expect(t).toBe('Uno: $999.000 ARS.');
    expect(r('rxHayDolarSuelto')(t)).toBe(true);
  });
  it('niega: un «$» delante de Bs («$4.100 Bs») no se quita y no sale: puede leerse como dólares', () => {
    for (const esAR of [true, false]) expect(r('rxHayDolarSuelto')(fmt('Cuesta $4.100 Bs.', esAR))).toBe(true);
    expect(r('rxHayDolarSuelto')('Cuesta Bs 4.100.')).toBe(false);
  });
});

describe('regla 4 · un rango cuyos extremos son precios de piezas de familias distintas', () => {
  // Catálogo FICTICIO: una familia de televisores, un accesorio barato de la MISMA categoría, aires que comparten un precio con un televisor, y nombres que empiezan por la marca en dos categorías.
  const p = (nombre: string, area: string, bs: number, moneda = 'BOB') => ({ nombre, area, moneda, precioCentavos: bs * 100 });
  const PIEZAS = [
    p('Televisor Alfa 43" 4K', 'Televisores', 3300), p('Televisor Alfa 50" 4K', 'Televisores', 3840), p('Televisor Alfa 85" 4K', 'Televisores', 15840), p('Televisor Beta 32"', 'Televisores', 1980),
    p('Control remoto Alfa', 'Televisores', 180),
    p('Aire acondicionado Gama 12.000 BTU', 'Aires acondicionados', 3300), p('Aire acondicionado Gama 24.000 BTU', 'Aires acondicionados', 6120),
    p('Delta Magic', 'Accesorios', 250), p('Delta Nano 55"', 'Televisores', 4920),
    p('Control remoto Alfa', 'Televisores', 20000, 'ARS'), p('Televisor Alfa 85" 4K', 'Televisores', 1500000, 'ARS'),
  ];
  const mezcla = (t: string): boolean => r('rxRangoDeOtraFamilia')(t, PIEZAS, r('vcNorm'));
  const sin = (t: string): string => r('rxSinRangosDeOtraFamilia')(t, PIEZAS, r('vcNorm'));
  it.each([
    'con control remoto Alfa (Bs 180 a Bs 15.840 según tamaño).', 'Van de Bs 180 a 15.840.', 'Van de 180 a 15.840 Bs.', 'Desde Bs 180 hasta Bs 15.840.', 'Bs 180 - Bs 15.840.', 'Bs 180-15.840.', 'Entre Bs 180 y Bs 15.840.',
  ])('afirma: «%s» (el bajo es del control remoto, el alto de un televisor) es un rango de otra familia', (t) => expect(mezcla(t)).toBe(true));
  it('afirma: con nombres que empiezan por la marca, la CATEGORÍA distinta también separa las familias («Delta de Bs 250 a Bs 4.920»)', () => expect(mezcla('Los Delta van de Bs 250 a Bs 4.920.')).toBe(true));
  it('afirma: lo mismo en ARS («ARS 20.000 a ARS 1.500.000»)', () => expect(mezcla('Los Alfa van de ARS 20.000 a ARS 1.500.000.')).toBe(true));
  it.each([
    ['la misma familia', 'Los televisores Alfa van de Bs 3.300 a Bs 15.840 según tamaño.'],
    ['la misma familia, otra marca', 'Los televisores van de Bs 1.980 a Bs 15.840.'],
    ['un precio compartido por dos familias vale por cualquiera', 'Aires Gama de 12.000 a 24.000 BTU de Bs 3.300 a Bs 6.120.'],
    ['dos precios que no son un rango', 'El control remoto Alfa (Bs 180) y el Televisor Alfa 85" 4K (Bs 15.840).'],
    ['«y» sin «entre» no es un rango', 'Hay de Bs 180 y Bs 15.840.'],
    ['un extremo que no es precio de nadie (lo juzga el llamador)', 'Van de Bs 180 a Bs 999.'],
    ['un solo importe', 'El control remoto Alfa cuesta Bs 180.'],
  ])('niega (%s): «%s»', (_, t) => expect(mezcla(t)).toBe(false));
  it('afirma: el rango entre paréntesis se va con su paréntesis; las otras líneas salen IGUALES', () => {
    const t = 'Te cuento:\n\n• Alfa (43", 50" y 85"): sistema propio y control remoto Alfa (Bs 180 a Bs 15.840 según tamaño).\n• Beta 32": sistema abierto (Bs 1.980).\n\nTodos con garantía.';
    expect(sin(t)).toBe('Te cuento:\n\n• Alfa (43", 50" y 85"): sistema propio y control remoto Alfa.\n• Beta 32": sistema abierto (Bs 1.980).\n\nTodos con garantía.');
  });
  it('afirma: sin paréntesis se va SOLO la oración del rango', () => {
    expect(sin('Los Alfa tienen sistema propio. Van de Bs 180 a Bs 15.840 según tamaño. Todos con garantía.')).toBe('Los Alfa tienen sistema propio. Todos con garantía.');
  });
  it('afirma: la viñeta que queda solo con su rótulo se va entera, sin dejar una línea vacía en la lista', () => {
    expect(sin('• Beta 32": Bs 1.980.\n• Televisores Alfa: Bs 180 a Bs 15.840.\n• Aires Gama: Bs 3.300.')).toBe('• Beta 32": Bs 1.980.\n• Aires Gama: Bs 3.300.');
    expect(sin('• Beta 32": Bs 1.980.\n• Televisores Alfa: (Bs 180 a Bs 15.840)\n• Aires Gama: Bs 3.300.')).toBe('• Beta 32": Bs 1.980.\n• Aires Gama: Bs 3.300.');
  });
  it('afirma: si no queda nada que informe, el resultado es vacío (responde el código)', () => expect(sin('Van de Bs 180 a Bs 15.840.')).toBe(''));
  it('niega: sin un rango de otra familia el texto sale IDÉNTICO (rangos legítimos incluidos)', () => {
    for (const t of ['Aires Gama de 12.000 a 24.000 BTU de Bs 3.300 a Bs 6.120.\n\nGarantía de 36 meses.', 'Los televisores Alfa van de Bs 3.300 a Bs 15.840 (según tamaño).', 'El control remoto Alfa cuesta Bs 180.']) expect(sin(t)).toBe(t);
  });
});

describe('vxRedaccionLibre · las tres reglas de punta a punta, con el catálogo ficticio', () => {
  const fuentes = [f('carrito.js'), f('montos-del-texto.js'), f('detectores-de-venta.js'), f('redaccion-ampliada.js'), f('voz-del-guion.js'), f('texto-libre-del-modelo.js')];
  // Las dependencias que no son de esta regla se reemplazan por piezas neutras (las funciones repetidas: gana la última).
  const stubs = 'function tmLimpiar(t) { return t; } function mtNombrarIds(t) { return t; } function vxAfirmaPagoRecibido() { return false; } function vxDatosDePagoInventados() { return false; } function vxNiegaSerIA() { return false; }';
  const L = ((): Fn => {
    const mod = cargarFuenteConStubs(fuentes, stubs);
    return mod;
  })();
  const pieza = (id: string, nombre: string, moneda: string, centavos: number) => ({ id, nombre, moneda, precioCentavos: centavos });
  const catalogo = (mercado: string) => ({
    mercado,
    vendibles: mercado === 'AR' ? [pieza('p1', 'Parlante Uno', 'ARS', 59500000), pieza('p2', 'Parlante Dos', 'ARS', 62000000)] : [pieza('p1', 'Parlante Uno', 'BOB', 410000), pieza('p2', 'Parlante Dos', 'BOB', 510000)],
    vendiblesOtroMercado: mercado === 'AR' ? [] : [pieza('p1', 'Parlante Uno', 'ARS', 59500000), pieza('p2', 'Parlante Dos', 'ARS', 62000000)],
  });
  it('afirma (regla 1): la lista de precios sale entera, con la moneda en cada importe', () => {
    expect(L('Parlante Uno / Parlante Dos: 595.000 / 620.000 ARS', '', catalogo('AR'))).toBe('Parlante Uno / Parlante Dos: ARS 595.000 / ARS 620.000');
  });
  it('niega (regla 1): un importe de la lista que no es de ninguna pieza deja el texto al código', () => {
    expect(L('Parlante Uno / Parlante Dos: 595.000 / 650.000 ARS', '', catalogo('AR'))).toBe('');
  });
  it('afirma (regla 2): «de Bs N a M.» con precios del catálogo sale con la moneda en los dos extremos', () => {
    expect(L('Los parlantes van de Bs 4.100 a 5.100.', '', catalogo('BO'))).toBe('Los parlantes van de Bs 4.100 a Bs 5.100.');
  });
  it('niega (regla 2): «de Bs N a M.» con M que no es un precio deja el texto al código', () => {
    expect(L('Los parlantes van de Bs 4.100 a 9.999.', '', catalogo('BO'))).toBe('');
  });
  it('afirma (regla 3): mercado AR, «$595.000» sale como «ARS 595.000»', () => {
    expect(L('El Parlante Uno cuesta $595.000.', '', catalogo('AR'))).toBe('El Parlante Uno cuesta ARS 595.000.');
  });
  it('afirma (regla 3): mercado BO pero el texto dice «pesos argentinos»: «$» pasa a ARS', () => {
    expect(L('En pesos argentinos el Parlante Uno cuesta $595.000.', '', catalogo('BO'))).toBe('En pesos argentinos el Parlante Uno cuesta ARS 595.000.');
  });
  it('niega (regla 3): mercado BO sin contexto argentino, «$» no sale ni se vuelve Bs (responde el código)', () => {
    const t = L('El Parlante Uno cuesta $595.000.', '', catalogo('BO'));
    expect(t).toBe('');
    expect(t).not.toMatch(/Bs/);
  });
  it('afirma (regla 3): mercado BO y el cliente PIDE pesos en este mensaje: «$595.000» sale «ARS 595.000»; sin pedirlo, con el mismo catálogo cargado, no sale', () => {
    expect(L('El Parlante Uno cuesta $595.000.', 'Dame los precios en pesos', catalogo('BO'))).toBe('El Parlante Uno cuesta ARS 595.000.');
    expect(L('El Parlante Uno cuesta $595.000.', '¿Cuánto cuesta el Parlante Uno?', catalogo('BO'))).toBe('');
    // Un importe que no es su precio en pesos se corrige con el del catálogo vivo (regla 3), nunca sale 4.100 como pesos.
    expect(L('El Parlante Uno cuesta $4.100.', 'Dame los precios en pesos', catalogo('BO'))).toBe('El Parlante Uno cuesta ARS 595.000.');
  });
  it.each(['Van de $ 595.000 a 999.999.', 'Van de $ 595.000 a 4.100.', 'Parlantes: $ 595.000 / 999.999.'])('niega (regla 3): pidió pesos y el otro extremo no es un precio en pesos: «%s» no sale', (t) => {
    expect(L(t, 'Dame los precios en pesos', catalogo('BO'))).toBe('');
  });
  it('afirma (regla 3): pidió pesos y los dos extremos son precios en pesos: el rango sale en ARS', () => {
    const o = L('Van de $ 595.000 a 620.000.', 'Dame los precios en pesos', catalogo('BO'));
    expect(o).toContain('ARS 595.000');
    expect(o).toContain('620.000');
    expect(o).not.toContain('$');
  });
  it('afirma (regla 3): «Parlante Uno: $595.000 ARS» sale «ARS 595.000», sin «$ARS» (texto real de Haiku del 20/12/2026, en los dos mercados)', () => {
    for (const m of ['AR', 'BO']) expect(L('Parlante Uno: $595.000 ARS • Parlante Dos: $ 620.000 ARS', '', catalogo(m))).toBe('Parlante Uno: ARS 595.000 • Parlante Dos: ARS 620.000');
  });
  it('niega (regla 3): «$595.000 Bs» en Bolivia no sale (un «$» junto a Bs no es claro)', () => {
    expect(L('El Parlante Uno cuesta $4.100 Bs.', '', catalogo('BO'))).toBe('');
  });
  it('niega (regla 3): mercado AR, un «$» que no es precio del catálogo no sale', () => {
    expect(L('Todo cuesta $123.456.', '', catalogo('AR'))).toBe('');
  });
  // Regla 4: un accesorio barato y una familia de televisores en la MISMA categoría (la forma de la conversación real del 20/12/2026).
  const conAccesorio = () => ({ mercado: 'BO', vendiblesOtroMercado: [], vendibles: [
    { ...pieza('t43', 'Televisor Alfa 43"', 'BOB', 330000), area: 'Televisores' }, { ...pieza('t85', 'Televisor Alfa 85"', 'BOB', 1584000), area: 'Televisores' },
    { ...pieza('t32', 'Televisor Beta 32"', 'BOB', 198000), area: 'Televisores' }, { ...pieza('ctl', 'Control remoto Alfa', 'BOB', 18000), area: 'Televisores' },
  ] });
  it('afirma (regla 4): el rango con el precio del accesorio pierde su paréntesis; lo demás sale con el formato de siempre', () => {
    const t = 'Te cuento los sistemas:\n\n• Alfa (43" y 85"): sistema propio y control remoto Alfa (Bs 180 a Bs 15.840 según tamaño).\n• Beta 32": sistema abierto (1980 Bs).';
    const o = L(t, '', conAccesorio());
    expect(o).toBe('Te cuento los sistemas:\n\n• Alfa (43" y 85"): sistema propio y control remoto Alfa.\n• Beta 32": sistema abierto (Bs 1.980).');
    expect(o).not.toMatch(/Bs 180\b/);
  });
  it('niega (regla 4): el rango de la misma familia sale entero', () => {
    expect(L('Los televisores van de Bs 1.980 a Bs 15.840 según tamaño.', '', conAccesorio())).toBe('Los televisores van de Bs 1.980 a Bs 15.840 según tamaño.');
  });
});

import vm from 'node:vm';
import { leerFuentes } from '../../core/fuente-vm';
function cargarFuenteConStubs(rutas: string[], stubs: string): Fn {
  const ctx = vm.runInNewContext(`${leerFuentes(rutas)}\n${stubs}\n(vxRedaccionLibre)`, Object.create(null)) as Fn;
  return ctx;
}
