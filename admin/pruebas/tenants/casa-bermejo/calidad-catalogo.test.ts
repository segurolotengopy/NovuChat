/**
 * CALIDAD DEL CATÁLOGO QUE VE EL MODELO (orden de Andres del 19/12/2026, «Mientras hay las pruebas sigue mejorando la calidad de las respuestas»), con el n8n de mentira de `mundo.ts`.
 *   1. El catálogo completo: las piezas AGOTADAS llegan al modelo (solo nombre y categoría, sin id ni precio) y, si no cabe todo, las que el cliente nombra van primero (caso 12 de Silvana).
 *   2. Las pulgadas: «televisor de 55 pulgadas», «tv 55"», «55 pulg» coinciden con las piezas de 55" y nunca con las de 32" (pieza común `productos/coincidencias.js`).
 *   3. El precio en pesos: sale de la lista del otro mercado del catálogo vivo (`vendiblesOtroMercado`); un importe ARS inventado o convertido no sale.
 * Lo nuevo del contexto (1 y 3) es solo para los teléfonos de prueba; fuera de la lista, el contexto es el de main. Datos FICTICIOS: nombres genéricos y precios redondos.
 */
import { describe, expect, it } from 'vitest';
import type { Flujo, J } from '../../lib/flujo';
import type { LlamadaDoble } from '../../lib/n8n-de-mentira';
import { ANA, ARGENTINO, BETO, PRODUCCION, catalogoOk, crear, hablar, mTexto, modelo, textoAlModelo, textos, type Opciones } from './mundo';

const pieza = (id: string, nombre: string, area: string, precio: number, extra: J = {}): J => ({ id, nombre, descripcion: nombre, area, precio, moneda: 'BOB', activo: true, precioCentavos: precio * 100, stock: 5, disponible: true, ...extra });
const ITEMS = [
  pieza('aire-12-onoff', 'Aire Marca A 12.000 BTU On/Off', 'Aires acondicionados', 3000),
  pieza('tv-32-smart', 'Televisor Marca C 32" Smart', 'Televisores', 1500),
  pieza('tv-32-b', 'Smart TV Marca F 32"', 'Televisores', 1700),
  pieza('tv-55-nano', 'Televisor Marca D 55" 4K', 'Televisores', 5200),
  pieza('tv-55-b', 'Smart TV Marca G 55" UHD', 'Televisores', 5600),
  pieza('parlante-130', 'Parlante Fiesta 130', 'Parlantes', 2800),
  pieza('parlante-720', 'Parlante Fiesta 720', 'Parlantes', 9800),
];
const aArs = (x: J): J => ({ ...x, moneda: 'ARS', precio: (x['precio'] as number) * 150, precioCentavos: (x['precio'] as number) * 15000 });
const ITEMS_AR = ITEMS.map(aArs);
const PRUEBA = `${ANA},${ARGENTINO}`;
type T = ReturnType<typeof hablar>;
const dicho = (t: T): string => textos(t).join('\n');

/** Un mundo que guarda lo que recibe el modelo en cada llamada; `dice` contesta por el texto del cliente. */
function mundoQueMira(o: Opciones & { dice?: (texto: string) => J | null } = {}) {
  const llamadas: J[] = [];
  const m = crear({
    catalogo: catalogoOk({}, ITEMS as never), telefonosDePrueba: PRUEBA, ...o,
    modeloDice: (ll: LlamadaDoble) => { llamadas.push(ll.cuerpo as J); return (o.dice ? o.dice(textoAlModelo(ll)) : null) ?? modelo('Listo.'); },
  });
  /** El contexto del turno (parte 1 del último turno del cliente) de la última llamada al modelo. */
  const contexto = (): string => {
    const cs = ((llamadas[llamadas.length - 1] ?? {})['contents'] ?? []) as { parts?: { text?: string }[] }[];
    return String(cs[cs.length - 1]?.parts?.[1]?.text ?? '');
  };
  return { m, llamadas, contexto };
}
const lineaCoincidencias = (ctx: string): string => (/COINCIDENCIAS[^\n]*/.exec(ctx) ?? [''])[0];
const bloqueCatalogo = (ctx: string): string => ctx.slice(ctx.indexOf('CATÁLOGO VIVO DE HOY'));
/** Primer turno (saludo) y la pregunta: el segundo turno es el que se mira. */
const preguntar = (w: ReturnType<typeof mundoQueMira>, tel: string, texto: string): T => { hablar(w.m, tel, mTexto('Hola')); return hablar(w.m, tel, mTexto(texto)); };

// ------------------------------------------------------------------------------------------------ 1. el catálogo completo
describe('1. el modelo recibe el catálogo completo (vendibles y agotados), con tope y sin perder lo que coincide', () => {
  // 42 piezas: 14 vendibles y 28 agotadas (stock 0 o `disponible: false`), como el catálogo de prueba de la tienda; el televisor de 32" está entre las agotadas.
  const CUARENTA_Y_DOS = Array.from({ length: 42 }, (_, i) => (i < 14 ? pieza(`p-${i}`, `Pieza vendible ${i}`, 'Varios', 100 + i)
    : pieza(`a-${i}`, i === 14 ? 'Televisor Marca C 32" Smart' : `Pieza agotada ${i}`, i === 14 ? 'Televisores' : 'Varios', 100 + i, i % 2 ? { stock: 0 } : { disponible: false })));
  it('AFIRMA: con un teléfono de prueba el contexto trae las 14 vendibles con id y precio y las 28 agotadas por nombre (42 de 42)', () => {
    const w = mundoQueMira({ catalogo: catalogoOk({}, CUARENTA_Y_DOS as never) });
    preguntar(w, ANA, 'El televisor 32 es Smart?');
    const cat = bloqueCatalogo(w.contexto());
    for (let i = 0; i < 14; i++) expect(cat).toContain(`\np-${i}|Pieza vendible ${i}|Varios|5|${100 + i} Bs`);
    for (let i = 15; i < 42; i++) expect(cat).toContain(`\nPieza agotada ${i}|Varios`);
    expect(cat).toContain('AGOTADOS HOY');
    expect(cat).toContain('\nTelevisor Marca C 32 Smart|Televisores');   // `cxAgotados` quita las comillas del nombre; la cifra queda
  });
  it('NEGADO: una pieza agotada nunca llega con su id ni con un precio', () => {
    const w = mundoQueMira({ catalogo: catalogoOk({}, CUARENTA_Y_DOS as never) });
    preguntar(w, ANA, 'El televisor 32 es Smart?');
    const cat = bloqueCatalogo(w.contexto());
    for (let i = 14; i < 42; i++) expect(cat).not.toContain(`a-${i}|`);
    expect(cat.slice(cat.indexOf('AGOTADOS HOY'))).not.toMatch(/\d+ Bs/);
  });
  it('NEGADO: fuera de la lista de prueba el contexto es el de main (sin el bloque de agotados)', () => {
    const w = mundoQueMira({ catalogo: catalogoOk({}, CUARENTA_Y_DOS as never) });
    preguntar(w, BETO, 'El televisor 32 es Smart?');
    const cat = bloqueCatalogo(w.contexto());
    expect(cat).toContain('\np-13|Pieza vendible 13|Varios|5|113 Bs');
    expect(cat).not.toContain('AGOTADOS HOY');
    expect(cat).not.toContain('Pieza agotada');
  });
  // 200 piezas con nombres largos no caben en el tope: la que el cliente nombra (la última de la lista) va primero; las demás que no caben se cuentan.
  const LARGO = 'con una descripción muy larga en el nombre para llenar el tope del catálogo del turno '.repeat(1);
  const DOSCIENTAS = Array.from({ length: 200 }, (_, i) => pieza(`q-${i}`, i === 199 ? 'Heladera Marca Z 280 L' : `Artículo ${i} ${LARGO}`.slice(0, 78), 'Varios', 100 + i));
  it('AFIRMA: si el catálogo no cabe, la pieza que el cliente nombra entra igual (primero) y el resto se cuenta', () => {
    const w = mundoQueMira({ catalogo: catalogoOk({}, DOSCIENTAS as never) });
    preguntar(w, ANA, 'precio de la heladera marca z');
    const cat = bloqueCatalogo(w.contexto());
    expect(cat).toContain('\nq-199|Heladera Marca Z 280 L|Varios|5|299 Bs');
    expect(cat).toMatch(/y \d+ modelos más, en el catálogo web/);
    expect(cat.length).toBeLessThan(17500);
  });
  it('NEGADO: con un catálogo que cabe no hay línea de recorte', () => {
    const w = mundoQueMira();
    preguntar(w, ANA, 'precio de parlantes');
    expect(bloqueCatalogo(w.contexto())).not.toMatch(/modelos más, en el catálogo web/);
  });
});

// ------------------------------------------------------------------------------------------------ 2. las pulgadas
describe('2. las coincidencias respetan las pulgadas', () => {
  for (const q of ['televisor de 55 pulgadas', 'tv 55"', '55 pulg', 'precio del televisor de 55 pulgadas', 'televisor 55']) {
    it(`AFIRMA y NEGADO: «${q}» coincide con los de 55" y nunca con los de 32"`, () => {
      const w = mundoQueMira();
      preguntar(w, ANA, q);
      const co = lineaCoincidencias(w.contexto());
      expect(co).toContain('tv-55-nano');
      expect(co).toContain('tv-55-b');
      expect(co).not.toContain('tv-32');
    });
  }
  it('AFIRMA y NEGADO: «televisor de 32 pulgadas» trae los de 32" y nunca los de 55" (también fuera de la lista de prueba: es código)', () => {
    for (const tel of [ANA, BETO]) {
      const w = mundoQueMira();
      preguntar(w, tel, 'televisor de 32 pulgadas');
      const co = lineaCoincidencias(w.contexto());
      expect(co).toContain('tv-32-smart');
      expect(co).not.toContain('tv-55');
    }
  });
  it('NEGADO: un tamaño que el catálogo no tiene («65 pulgadas») no trae ningún televisor de otro tamaño', () => {
    const w = mundoQueMira();
    preguntar(w, ANA, 'televisor de 65 pulgadas');
    expect(lineaCoincidencias(w.contexto())).not.toMatch(/tv-(?:32|55)/);
  });
  it('AFIRMA: sin tamaño pedido («televisor») siguen saliendo todos los televisores', () => {
    const w = mundoQueMira();
    preguntar(w, ANA, 'qué garantía tiene el televisor');
    expect(w.llamadas.length).toBe(2);
    const co = lineaCoincidencias(w.contexto());
    expect(co).toContain('tv-32-smart');
    expect(co).toContain('tv-55-nano');
  });
  it('NEGADO: un número que no es un tamaño de pantalla («parlante 130») no descarta nada por pulgadas', () => {
    const w = mundoQueMira();
    preguntar(w, ANA, 'parlante 130');
    expect(lineaCoincidencias(w.contexto())).toContain('parlante-130');
  });
});

// ------------------------------------------------------------------------------------------------ 3. el precio en pesos
/** El flujo de producción con el nodo «Traer catálogo del otro mercado» (copia de «Traer catálogo») detrás de «Traer catálogo»: el código ya lo lee si existe. Solo para la prueba. */
function conOtroMercado(): Flujo {
  const f = structuredClone(PRODUCCION) as Flujo & { nodes: J[]; connections: Record<string, J> };
  const n = f.nodes.find((x) => x['name'] === 'Traer catálogo') as J;
  f.nodes.push({ ...structuredClone(n), name: 'Traer catálogo del otro mercado', id: 'traer-catalogo-otro-mercado' });
  f.connections['Traer catálogo del otro mercado'] = f.connections['Traer catálogo'] as J;
  f.connections['Traer catálogo'] = { main: [[{ node: 'Traer catálogo del otro mercado', type: 'main', index: 0 }]] };
  return f;
}
const ARS_720 = 'ARS 1.470.000';   // 9.800 × 150, el precio del Parlante Fiesta 720 en la lista AR de prueba
describe('3. +591 pide el precio en pesos: sale de la lista del otro mercado, nunca convertido', () => {
  const conLista = (dice: (t: string) => J | null) => {
    const w = mundoQueMira({ flujo: conOtroMercado(), dice });
    w.m.dobles['Traer catálogo del otro mercado'] = () => catalogoOk({ mercado: 'AR', moneda: 'ARS' }, ITEMS_AR as never);
    return w;
  };
  it('AFIRMA: con la lista del otro mercado el contexto trae el precio ARS en la línea de cada pieza y la nota de usar SOLO ese', () => {
    const w = conLista(() => null);
    preguntar(w, ANA, 'precio del parlante fiesta 720 en pesos');
    const ctx = w.contexto();
    expect(ctx).toContain('\nparlante-720|Parlante Fiesta 720|Parlantes|5|9800 Bs|1470000 ARS');
    expect(ctx).toContain('usa SOLO el precio ARS de cada línea');
  });
  it('AFIRMA: el precio en pesos de la lista sale', () => {
    const w = conLista((t) => (/en pesos/.test(t) ? modelo(`El Parlante Fiesta 720 cuesta ${ARS_720}; es un parlante de fiesta con luces.`) : null));
    expect(dicho(preguntar(w, ANA, 'precio del parlante fiesta 720 en pesos'))).toMatch(/1\.470\.000/);
  });
  it('NEGADO: un precio en pesos que no está en la lista (convertido por el modelo) no sale', () => {
    const w = conLista((t) => (/en pesos/.test(t) ? modelo('El Parlante Fiesta 720 cuesta ARS 1.512.000; es un parlante de fiesta con luces.') : null));
    expect(dicho(preguntar(w, ANA, 'precio del parlante fiesta 720 en pesos'))).not.toMatch(/1\.512\.000/);
  });
  it('NEGADO: sin la lista del otro mercado, ningún importe en pesos sale y el modelo recibe la orden de no convertir', () => {
    const w = mundoQueMira({ dice: (t) => (/en pesos/.test(t) ? modelo(`El Parlante Fiesta 720 cuesta ${ARS_720}; es un parlante de fiesta con luces.`) : null) });
    const t = preguntar(w, ANA, 'precio del parlante fiesta 720 en pesos');
    expect(dicho(t)).not.toMatch(/1\.470\.000/);
    expect(w.contexto()).toContain('da el precio en Bs del catálogo');
    expect(w.contexto()).not.toContain('ARS\n');
  });
  it('NEGADO: «el peso del parlante» no es un pedido de precio en pesos', () => {
    const w = mundoQueMira();
    preguntar(w, ANA, 'cuál es el peso del parlante fiesta 720');
    expect(w.contexto()).not.toMatch(/Piden el precio en pesos/);
  });
  it('NEGADO: fuera de la lista de prueba no hay nota de pesos (contexto de main)', () => {
    const w = mundoQueMira();
    preguntar(w, BETO, 'precio del parlante fiesta 720 en pesos');
    expect(w.contexto()).not.toMatch(/Piden el precio en pesos/);
  });
  it('AFIRMA: un +54 de la lista de prueba recibe el precio ARS del catálogo de su mercado; NEGADO: un ARS inventado no sale', () => {
    const bien = mundoQueMira({ catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, ITEMS_AR as never), dice: (t) => (/720/.test(t) ? modelo(`El Parlante Fiesta 720 cuesta ${ARS_720}; es un parlante de fiesta con luces.`) : null) });
    expect(dicho(preguntar(bien, ARGENTINO, 'precio del parlante fiesta 720'))).toMatch(/1\.470\.000/);
    const mal = mundoQueMira({ catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, ITEMS_AR as never), dice: (t) => (/720/.test(t) ? modelo('El Parlante Fiesta 720 cuesta ARS 1.512.000; es un parlante de fiesta con luces.') : null) });
    expect(dicho(preguntar(mal, ARGENTINO, 'precio del parlante fiesta 720'))).not.toMatch(/1\.512\.000/);
  });
});

// ------------------------------------------------------------------------------------------------ 4. «ya no quiero nada» vacía el pedido aunque el modelo repita sus líneas
// Hallazgo de la variante de prueba en vivo (19/12/2026): Haiku devolvía las `lineas` del pedido anterior desde su memoria y el pedido seguía. La orden del cliente manda (pieza común `qaPideVaciar`, 'forzar').
describe('4. «ya no quiero nada» vacía el pedido aunque el modelo repita las líneas', () => {
  const conPedido = (tel: string) => {
    const w = mundoQueMira({ dice: () => modelo('Tu pedido sigue con el Parlante Fiesta 130.', { lineas: [{ id: 'parlante-130', cantidad: 1 }] }) });
    (w.m.sd['casabermejo'] ??= {} as never);
    (w.m.sd['casabermejo'] as Record<string, J>)[tel] = { ultimoMs: w.m.ahora() - 1000, carrito: [{ id: 'parlante-130', cantidad: 1, detalle: '' }], pasoPedido: true };
    return w;
  };
  const carrito = (w: ReturnType<typeof mundoQueMira>, tel: string): unknown => (((w.m.sd['casabermejo'] ?? {}) as Record<string, J>)[tel] ?? {})['carrito'];
  for (const tel of [ANA, BETO]) {
    it(`AFIRMA (${tel === ANA ? 'teléfono de prueba' : 'fuera de la lista'}): «ya no quiero nada» deja el pedido vacío y lo dice; no pregunta cómo recibirlo`, () => {
      const w = conPedido(tel);
      const t = hablar(w.m, tel, mTexto('ya no quiero nada'));
      expect(carrito(w, tel)).toEqual([]);
      expect(dicho(t)).toMatch(/Quité Parlante Fiesta 130 de/);
      expect(dicho(t)).not.toMatch(/C[oó]mo prefiere recibir/);
    });
  }
  it('NEGADO: «ya no quiero nada más» (terminar) no vacía el pedido cuando el modelo lo conserva', () => {
    const w = conPedido(ANA);
    hablar(w.m, ANA, mTexto('ya no quiero nada más'));
    expect(carrito(w, ANA)).toEqual([{ id: 'parlante-130', cantidad: 1, detalle: '' }]);
  });
  it('NEGADO: «ya no quiero nada de 32 pulgadas» (un cambio, con cifra) no se fuerza', () => {
    const w = conPedido(ANA);
    hablar(w.m, ANA, mTexto('ya no quiero nada de 32 pulgadas'));
    expect(carrito(w, ANA)).toEqual([{ id: 'parlante-130', cantidad: 1, detalle: '' }]);
  });
});
