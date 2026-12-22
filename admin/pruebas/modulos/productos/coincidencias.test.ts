/**
 * Coincidencias del catálogo (`Flujos/src/modulos/productos/coincidencias.js`, prefijo `cz`, E4 pieza C-1): datos NEUTROS (ningún comercio real), frases del «tenant» de prueba y cada regla con su caso negado.
 * La equivalencia con las `bm*` de Casa Bermejo está en `admin/pruebas/tenants/casa-bermejo/e4/c-equivalencia.test.ts`. Mensajes por conversación: 0.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cargarFuente, RAIZ_REPO } from '../../core/fuente-vm';

type Fn = (...a: unknown[]) => any; // eslint-disable-line @typescript-eslint/no-explicit-any
const FUENTES = ['Flujos/src/core/texto/frase.js', 'Flujos/src/modulos/productos/palabra-tolerante.js', 'Flujos/src/modulos/productos/coincidencias.js'];
const K = cargarFuente<{ ctFrase: Fn; ctPlantilla: Fn; czCrear: Fn }>(FUENTES, ['ctFrase', 'ctPlantilla', 'czCrear']);
const norm = (t: unknown): string => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
const FRASES: Record<string, string> = {
  coincidenciasTenemosUna: 'Hay {PIEZAS}.', coincidenciasPiezaUna: '{NOMBRE} a {MONTO}', coincidenciasTenemosVarias: 'Modelos:\n{LINEAS}\n\n{CIERRE}', coincidenciasVineta: '- {NOMBRE}: {MONTO}',
  coincidenciasMasTu: 'Hay mas para ti.', coincidenciasMasUsted: 'Hay mas para usted.', coincidenciasUnaTu: 'Te sirve?', coincidenciasUnaUsted: 'Le sirve?', coincidenciasVariasTu: 'Cual te sirve?', coincidenciasVariasUsted: 'Cual le sirve?',
  preguntaCualTu: 'Cual de ellas, tu?', preguntaCualUsted: 'Cual de ellas, usted?',
};
const frase = (clave: string, valores?: Record<string, unknown>): string => K.ctFrase(K.ctPlantilla(FRASES, clave), valores ?? {}) as string;
const monto = (c: number, m: string): string => `${m} ${c / 100}`;
const cz = K.czCrear({ norm, frase, monto }) as Record<string, Fn>;
const P = (id: string, nombre: string, area: string, precioCentavos?: number): Record<string, unknown> => ({ id, nombre, area, moneda: 'BOB', ...(precioCentavos === undefined ? {} : { precioCentavos }) });
const CAT = [P('mesa-1', 'MESA ROBLE 120', 'Muebles', 50000), P('mesa-2', 'MESA PINO 100', 'Muebles', 30000), P('silla-1', 'SILLA ROBLE', 'Muebles', 10000), P('lampara-1', 'LAMPARA 18 W', 'Luces', 4000), P('lampara-2', 'LAMPARA 18 W', 'Luces', 3500), P('foco-sin', 'FOCO SIN PRECIO', 'Luces')];

describe('czCrear: dependencias y errores en voz alta', () => {
  it('NEGADO: sin norm, frase o monto lanza', () => {
    for (const d of [null, {}, { norm }, { norm, frase }, { norm, monto }, { frase, monto }]) expect(() => K.czCrear(d)).toThrow(/czCrear/);
  });
  it('NEGADO: una frase que falta en los datos del comercio lanza (nunca sale un texto inventado)', () => {
    const roto = K.czCrear({ norm, frase: (c: string, v?: Record<string, unknown>) => K.ctFrase(K.ctPlantilla({}, c), v ?? {}), monto }) as Record<string, Fn>;
    expect(() => roto['preguntaCual']!({})).toThrow(/Falta la frase/);
    expect(() => roto['textoDeCoincidencias']!('mesa', CAT, 1)).toThrow(/Falta la frase/);
  });
  it('NEGADO: idPorNombreExacto sin una lista de filas lanza', () => expect(() => cz['idPorNombreExacto']!('departamento', 'x')).toThrow(/filas/));
  it('el código no nombra a ningún comercio, ni llama a una `bm*`, ni usa `require`', () => {
    const f = readFileSync(`${RAIZ_REPO}/Flujos/src/modulos/productos/coincidencias.js`, 'utf8');
    expect(f).not.toMatch(/\bbm[A-Z]|\brequire\s*\(|Bermejo|Walisuma|Q'Taco|fetch\(|Date\.now|new Date/);
  });
});

describe('nombradasCompletas: lo que el texto del asistente ofreció (recorrido de Silvana, 21/12/2026)', () => {
  it('AFIRMADA: el nombre completo, con o sin espacios y en cualquier caja, en el orden del texto', () => {
    expect(cz['nombradasCompletas']!('Sí, la Mesa Roble 120 está a 500.', CAT)).toEqual(['mesa-1']);
    expect(cz['nombradasCompletas']!('La MESA PINO 100 y la mesaroble 120.', CAT)).toEqual(['mesa-2', 'mesa-1']);
    expect(cz['nombradasCompletas']!('La Roble 120 es firme.', CAT)).toEqual(['mesa-1']);   // sin la palabra genérica del comienzo, con la cifra
  });
  it('NEGADA: una palabra suelta del nombre no nombra la pieza; «120» no se lee dentro de «1200»; sin texto o sin catálogo, nada', () => {
    expect(cz['nombradasCompletas']!('Tenemos modelos en roble y en pino.', CAT)).toEqual([]);
    expect(cz['nombradasCompletas']!('La MESA ROBLE 1200 no está.', CAT)).toEqual([]);
    expect(cz['nombradasCompletas']!('Hay sillas de roble.', CAT)).toEqual([]);   // un final SIN cifra no nombra («roble» de «SILLA ROBLE»)
    // revisión previa (21/12/2026): un final que comparten varias piezas, o hecho solo de cifras y unidades, no nombra a nadie
    const TV = [
      { id: 'tv-tcl-65', nombre: 'Televisor TCL 65 pulgadas 4K Google TV' },
      { id: 'tv-lg-55', nombre: 'Televisor LG NanoCell 55 pulgadas 4K UHD' },
      { id: 'tv-lg-85', nombre: 'Televisor LG NanoCell 85 pulgadas 4K' },
      { id: 'tv-xi-85', nombre: 'Televisor Xiaomi Mini LED 85 4K 144 Hz' },
      { id: 'aire-tcl-24', nombre: 'Aire acondicionado TCL 24.000 BTU / 6000 FG' },
      { id: 'aire-iff-24', nombre: 'Aire acondicionado iFFALCON 24.000 BTU / 6000 FG' },
      { id: 'freezer', nombre: 'Freezer TCL 530 2 puertas' },
    ] as never;
    expect(cz['nombradasCompletas']!('El Televisor TCL 65 pulgadas 4K Google TV cuesta Bs 7.440.', TV)).toEqual(['tv-tcl-65']);
    expect(cz['nombradasCompletas']!('Tenemos modelos de 55 pulgadas 4K.', TV)).toEqual([]);
    expect(cz['nombradasCompletas']!('Cualquiera con 24.000 BTU / 6000 FG enfría bien.', TV)).toEqual([]);
    expect(cz['nombradasCompletas']!('Garantía de 6 meses. 4K 144 Hz de refresco.', TV)).toEqual([]);
    expect(cz['nombradasCompletas']!('Una heladera de 2 puertas.', TV)).toEqual([]);
    expect(cz['nombradasCompletas']!('El Aire acondicionado TCL 24.000 BTU / 6000 FG cuesta Bs 6.120.', TV)).toEqual(['aire-tcl-24']);
    expect(cz['nombradasCompletas']!('', CAT)).toEqual([]);
    expect(cz['nombradasCompletas']!('MESA ROBLE 120', undefined)).toEqual([]);
  });
});

describe('puntuar y nombradas', () => {
  it('la coincidencia exacta puntúa más que la errata', () => {
    const p = cz['puntuar']!('mesa roble', CAT) as { v: { id: string }; p: number }[];
    expect(p[0]!.v.id).toBe('mesa-1');
    const e = cz['puntuar']!('mesa robre', CAT) as { v: { id: string }; p: number }[];
    expect(e.find((x) => x.v.id === 'mesa-1')!.p).toBeLessThan(p[0]!.p);
  });
  it('NEGADO: sin palabras útiles o sin catálogo devuelve null, y «Buenos Aires» no nombra nada', () => {
    expect(cz['puntuar']!('hola', CAT)).toBeNull();
    expect(cz['puntuar']!('mesa', [])).toBeNull();
    expect(cz['puntuar']!('mesa', undefined)).toBeNull();
    expect(cz['puntuar']!('buenos aires', [P('a', 'AIRE ACONDICIONADO', 'Climas', 100)])).toBeNull();
  });
  it('las cifras cuentan doble y «18 w» se lee también pegado («18w»), como figura en el nombre', () => {
    const a = cz['puntuar']!('lampara 18 w', CAT) as { v: { id: string }; p: number }[];
    const b = cz['puntuar']!('lampara 18w', CAT) as { v: { id: string }; p: number }[];
    expect(a[0]!.p).toBe(5);   // «lampara» 1 + «18» 2 + «18w» 2
    expect(b[0]!.p).toBe(3);   // «lampara» 1 + «18w» 2
    expect(new Set(a.filter((x) => x.p === 5).map((x) => x.v.id))).toEqual(new Set(['lampara-1', 'lampara-2']));
  });
  it('el tope de seis se respeta; sinTope lo levanta', () => {
    const muchas = Array.from({ length: 9 }, (_, i) => P('s' + i, 'SILLA ' + i, 'Muebles', 100));
    expect((cz['puntuar']!('silla', muchas) as unknown[]).length).toBe(6);
    expect((cz['puntuar']!('silla', muchas, true) as unknown[]).length).toBe(9);
  });
  it('nombradas: exacta; por errata una sola; NEGADO: errata que casa con dos no elige', () => {
    expect(cz['nombradas']!('quiero la silla', CAT).ids).toEqual(['silla-1']);
    expect(cz['nombradas']!('xyz', CAT)).toEqual({ ids: [], ambiguas: false, candidatas: [] });
    expect(cz['nombradas']!('silla', [P('a', 'SILLA', 'M', 1), P('b', 'SILLA', 'M', 1)]).ids).toEqual(['a', 'b']);
    expect(cz['nombradas']!('siya', [P('a', 'SILLA', 'M', 1)]).ids).toEqual(['a']);
    const dos = cz['nombradas']!('siya', [P('a', 'SILLA', 'M', 1), P('b', 'SILLA', 'M', 1)]);
    expect(dos.ids).toEqual([]);
    expect(dos.ambiguas).toBe(true);
    expect(dos.candidatas).toEqual(['a', 'b']);
  });
});

describe('fijarPieza: una línea nueva solo entra si el cliente la nombró', () => {
  const lineas = (...ids: string[]) => ids.map((id) => ({ id, cantidad: 1, detalle: '' }));
  it('entra la nombrada; NEGADO: la que el modelo agregó sin que se nombrara se quita y el texto lo arma el código', () => {
    const r = cz['fijarPieza']!('quiero la silla', [], lineas('silla-1', 'mesa-1'), CAT);
    expect(r.lineas.map((l: { id: string }) => l.id)).toEqual(['silla-1']);
    expect(r.quitada).toBe(true);
  });
  it('NEGADO: dos piezas con las mismas palabras es ambiguo y ninguna entra', () => {
    const r = cz['fijarPieza']!('lampara 18 w', [], lineas('lampara-1', 'lampara-2'), CAT);
    expect(r.ambiguo).toBe(true);
    expect(r.lineas).toEqual([]);
  });
  it('«la más barata» resuelve el empate por precio y «normal» por el nombre más corto', () => {
    expect(cz['fijarPieza']!('lampara 18 w la mas barata', [], lineas('lampara-1', 'lampara-2'), CAT).lineas.map((l: { id: string }) => l.id)).toEqual(['lampara-2']);
    const nm = [P('a', 'SILLA SIMPLE', 'M', 5), P('b', 'SILLA SIMPLE INVERTER', 'M', 9)];
    expect(cz['fijarPieza']!('silla simple normal', [], lineas('a', 'b'), nm).lineas.map((l: { id: string }) => l.id)).toEqual(['a']);
  });
  it('lo que ya estaba en el pedido nunca se quita; sin coincidencias no toca nada', () => {
    expect(cz['fijarPieza']!('quiero la silla', lineas('mesa-1'), lineas('silla-1', 'mesa-1'), CAT).lineas.map((l: { id: string }) => l.id).sort()).toEqual(['mesa-1', 'silla-1']);
    const n = lineas('mesa-1');
    expect(cz['fijarPieza']!('sí', [], n, CAT)).toEqual({ lineas: n, ambiguo: false, texto: '' });
  });
});

describe('agregarPorOrden, asiente y ordinalDe: listas cerradas de mensaje completo', () => {
  it('agrega una pieza clara con su cantidad; NEGADO: sin verbo de agregar, o con empate, no agrega', () => {
    expect(cz['agregarPorOrden']!('agrega dos sillas', CAT)).toEqual([{ id: 'silla-1', cantidad: 2, detalle: '' }]);
    expect(cz['agregarPorOrden']!('agrega una mesa', CAT)).toEqual([]);   // «mesa» empata entre dos piezas: no se elige
    expect(cz['agregarPorOrden']!('agrega una mesa roble', CAT)).toEqual([{ id: 'mesa-1', cantidad: 1, detalle: '' }]);
    expect(cz['agregarPorOrden']!('quiero una silla', CAT)).toEqual([]);
    expect(cz['agregarPorOrden']!('agrega la lampara 18 w', CAT)).toEqual([]);
    expect(cz['agregarPorOrden']!('agrega algo', CAT)).toEqual([]);
  });
  it('asiente: solo el mensaje entero; NEGADO: pregunta, fragmento, texto largo o vacío', () => {
    for (const t of ['sí', 'dale', 'ok la quiero', 'sí, deme dos', 'esa']) expect(cz['asiente']!(t), t).toBe(true);
    for (const t of ['sí?', '¿la quiero', 'sí pero cuánto cuesta', 'no', '', 'sí '.repeat(30)]) expect(cz['asiente']!(t), t).toBe(false);
    const inicio = Date.now();
    cz['asiente']!('si '.repeat(19) + 'x');
    expect(Date.now() - inicio).toBeLessThan(200);
  });
  it('ordinalDe: índice o -1 (NEGADO: una frase que solo contiene el ordinal no vale)', () => {
    expect([cz['ordinalDe']!('la primera'), cz['ordinalDe']!('2do'), cz['ordinalDe']!('tercera'), cz['ordinalDe']!('el cuarto')]).toEqual([0, 1, 2, 3]);
    for (const t of ['la primera por favor', 'quinta', '', 'primeras']) expect(cz['ordinalDe']!(t), t).toBe(-1);
  });
});

describe('textos con el trato del comercio', () => {
  const muebles = CAT.slice(0, 3);
  it('varias piezas con precio: viñetas y pregunta; el trato se elige por `usted` (sin dato, de usted)', () => {
    expect(cz['textoDeCoincidencias']!('mesa', muebles, 2, true)).toBe('Modelos:\n- MESA ROBLE 120: BOB 500\n- MESA PINO 100: BOB 300\n\nCual le sirve?');
    expect(cz['textoDeCoincidencias']!('mesa', muebles, 2, false)).toBe('Modelos:\n- MESA ROBLE 120: BOB 500\n- MESA PINO 100: BOB 300\n\nCual te sirve?');
    expect(cz['textoDeCoincidencias']!('mesa', muebles, 2)).toBe(cz['textoDeCoincidencias']!('mesa', muebles, 2, true));
  });
  it('una sola pieza en una oración; NEGADO: sin llegar al mínimo, o sin precio, no sale nada', () => {
    expect(cz['textoDeCoincidencias']!('silla', muebles, 1, false)).toBe('Hay SILLA ROBLE a BOB 100. Te sirve?');
    expect(cz['textoDeCoincidencias']!('silla', muebles)).toBe('');
    expect(cz['textoDeCoincidencias']!('foco', CAT, 1)).toBe('');
    expect(cz['textoDeCoincidencias']!('quiero algo', CAT, 1)).toBe('');
  });
  it('NUNCA una lista parcial sin decirlo: si hay más de cuatro coincidencias se avisa', () => {
    const cinco = Array.from({ length: 5 }, (_, i) => P('s' + i, 'SILLA ' + i, 'M', 100 * (i + 1)));
    expect(cz['textoDeCoincidencias']!('silla', cinco, 2, true)).toContain('Hay mas para usted. Cual le sirve?');
    expect(cz['textoDeCoincidencias']!('silla', cinco, 2, false)).toContain('Hay mas para ti.');
  });
  it('preguntaCual: de usted solo con el tratamiento «usted»', () => {
    expect(cz['preguntaCual']!({ base: { tratamiento: 'usted' } })).toBe('Cual de ellas, usted?');
    for (const c of [{ base: { tratamiento: 'tu' } }, { base: {} }, {}, null]) expect(cz['preguntaCual']!(c)).toBe('Cual de ellas, tu?');
  });
  it('las frases del comercio con una prohibida de cobros nunca las fija esta pieza: el texto sale solo de los datos', () => {
    const f = readFileSync(`${RAIZ_REPO}/Flujos/src/modulos/productos/coincidencias.js`, 'utf8');
    expect(f).not.toMatch(/acredit|verificad|recibimos tu pago|Tenemos estos|¿Cuál le interesa/);
  });
});

describe('idsCoincidencias, coincidencias, seleccion, idsOfrecidos, idPorNombreExacto y agotadoNombrado', () => {
  it('coincidencias para el modelo: «ninguna» en los tres casos de borde, y id|nombre', () => {
    expect(cz['coincidencias']!('mesa', [])).toBe('ninguna');
    expect(cz['coincidencias']!('hola', CAT)).toBe('ninguna');
    expect(cz['coincidencias']!('xyzzy', CAT)).toMatch(/^ninguna \(el catálogo no tiene/);
    expect(cz['coincidencias']!('mesa roble', CAT)).toMatch(/^mesa-1\|MESA ROBLE 120/);
    expect(cz['idsCoincidencias']!('mesa roble', CAT)[0]).toBe('mesa-1');
  });
  it('seleccion deja solo las de mayor puntaje, y idsOfrecidos nunca pasa de cuatro', () => {
    expect(cz['seleccion']!('mesa roble', CAT).p.map((x: { v: { id: string } }) => x.v.id)).toEqual(['mesa-1']);
    const siete = Array.from({ length: 7 }, (_, i) => P('s' + i, 'SILLA', 'M', 100));
    expect((cz['idsOfrecidos']!('silla', siete) as string[]).length).toBe(4);
  });
  it('idPorNombreExacto: el título entero, sin tildes ni mayúsculas; NEGADO: un texto que solo lo contiene no fija nada', () => {
    const filas = [{ id: 'a', title: 'Cuzco' }, { id: 'b', title: 'Ñuble Sur' }];
    expect(cz['idPorNombreExacto']!(filas, 'CUZCO')).toBe('a');
    expect(cz['idPorNombreExacto']!(filas, 'ñuble sur')).toBe('b');
    expect(cz['idPorNombreExacto']!(filas, 'vivo en Cuzco')).toBe('');
    expect(cz['idPorNombreExacto']!([], 'Cuzco')).toBe('');
    expect(cz['idPorNombreExacto']!(filas, '  ')).toBe('');
  });
  it('agotadoNombrado: vale solo si TODAS las palabras de 3 letras o más coinciden con la pieza agotada', () => {
    const agotados = [P('x', 'PLANCHA DE VAPOR', 'Hogar', 100)];
    expect(cz['agotadoNombrado']!(['plancha'], agotados)).toBe('PLANCHA DE VAPOR');
    expect(cz['agotadoNombrado']!(['plancha', 'vapor'], agotados)).toBe('PLANCHA DE VAPOR');
    expect(cz['agotadoNombrado']!(['plancha', 'ruedas'], agotados)).toBe('');
    expect(cz['agotadoNombrado']!(['bicicleta'], agotados)).toBe('');
    expect(cz['agotadoNombrado']!(['plancha'], [])).toBe('');
    expect(cz['agotadoNombrado']!([], agotados)).toBe('');
  });
});
