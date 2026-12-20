/**
 * CALIDAD DEL CATÁLOGO QUE VE EL MODELO (orden de Andres del 19/12/2026, «Mientras hay las pruebas sigue mejorando la calidad de las respuestas»), con el n8n de mentira de `mundo.ts`.
 *   1. El catálogo del turno tiene un tope de tamaño: si no cabe, las piezas que el cliente nombra van primero y el resto se cuenta (las agotadas ya las trae `kxCatalogoCompacto`).
 *   2. Las pulgadas: «televisor de 55 pulgadas», «tv 55"», «55 pulg» coinciden con las piezas de 55" y nunca con las de 32" (pieza común `productos/coincidencias.js`).
 *   3. «Ya no quiero nada» vacía el pedido aunque el modelo repita las líneas.
 * El tope (1) es solo para los teléfonos de prueba; fuera de la lista, el contexto es el de main. Datos FICTICIOS: nombres genéricos y precios redondos.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import type { LlamadaDoble } from '../../lib/n8n-de-mentira';
import { ANA, ARGENTINO, BETO, catalogoOk, crear, hablar, mTexto, modelo, textoAlModelo, textos, type Opciones } from './mundo';

/** El cableado del tope (`vxCatalogoDelTurno` en el contexto del turno) vive en `externo-motor.js`, que integra aparte el integrador del lote; sin él, la prueba de flujo del tope se omite (la pieza tiene su prueba en `catalogo-del-turno.test.ts`). */
const CABLEADO = /= vxCatalogoDelTurno\(c, otros/.test(readFileSync(new URL('../../../../Flujos/clientes/casa-bermejo/casa-bermejo.json', import.meta.url), 'utf8'));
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
describe('1. el modelo recibe el catálogo con tope y sin perder lo que coincide', () => {
  // 200 piezas con nombres largos no caben en el tope: la que el cliente nombra (la última de la lista) va primero; las demás que no caben se cuentan.
  const LARGO = 'con una descripción muy larga en el nombre para llenar el tope del catálogo del turno '.repeat(1);
  const DOSCIENTAS = Array.from({ length: 200 }, (_, i) => pieza(`q-${i}`, i === 199 ? 'Heladera Marca Z 280 L' : `Artículo ${i} ${LARGO}`.slice(0, 78), 'Varios', 100 + i));
  it.skipIf(!CABLEADO)('AFIRMA: si el catálogo no cabe, la pieza que el cliente nombra entra igual (primero) y el resto se cuenta', () => {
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
  it('NEGADO: fuera de la lista de prueba no hay tope ni línea de recorte (el contexto de siempre)', () => {
    const w = mundoQueMira({ catalogo: catalogoOk({}, DOSCIENTAS as never) });
    preguntar(w, BETO, 'precio de la heladera marca z');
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

// ------------------------------------------------------------------------------------------------ 3. «ya no quiero nada» vacía el pedido aunque el modelo repita sus líneas
// Hallazgo de la variante de prueba en vivo (19/12/2026): Haiku devolvía las `lineas` del pedido anterior desde su memoria y el pedido seguía. La orden del cliente manda (pieza común `qaPideVaciar`, 'forzar').
describe('3. «ya no quiero nada» vacía el pedido aunque el modelo repita las líneas', () => {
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
