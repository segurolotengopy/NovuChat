/**
 * E1 (Estándar 3.3) y E2 (Estándar 3.1) sobre los PASOS DE ENTREGA de Argentina y de Bolivia, en las dos formas de trato (tú y usted), con el JSON versionado y el n8n de mentira.
 * Por propiedad, sobre TODOS los textos que ve el cliente en el camino completo (productos → envío → región/provincia o departamento → ciudad → nombre y documento → resumen → «Confirmar pedido» → «Pagar»):
 *   E1: ninguna conversación mezcla el trato de tú con el de usted; E2: ningún párrafo con más de 2 oraciones. Se prueba NEGANDO: las propias reglas detectan una mezcla y un párrafo largo fabricados.
 */
import { describe, expect, it } from 'vitest';
import { parrafosLargos } from '../../core/ux/catalogo';
import { ANA, ARGENTINO, CATALOGO, catalogoOk, crear, hablar, mLista, mTexto, mToque, modeloDeNombre, type Opciones } from './mundo';

const TU = /\b(quieres|prefieres|tienes|puedes|buscas|te interesa|tu pedido|tus datos|dime|cu[eé]ntame|p[ií]deme|elige|el[ií]gela|toca|mira|escr[ií]bela|ind[ií]came|quieras|transfieras|te indico)\b/i;
const USTED = /\b(quiere|prefiere|tiene|puede|le interesa|su pedido|sus datos|d[ií]game|cu[eé]nteme|p[ií]dame|elija|el[ií]jala|toque|mire|escr[ií]bala|ind[ií]queme|quiera|transfiera|le indico)\b/i;
const mezcla = (t: string): boolean => TU.test(t) && USTED.test(t);

const itemAr = { ...CATALOGO[1], moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
const textoDe = (t: { mensajes: { cuerpo: string }[] }): string[] => t.mensajes.map((x) => x.cuerpo);

// Orden de Andres del 23/12/2026: Casa Bermejo apagó el alias (`argentina-pago-con-recepcion-23-12.test.ts`); aquí se prueba la pieza común con el dato ENCENDIDO.
function camino(mercado: 'BO' | 'AR', usted: boolean): string[] {
  const from = mercado === 'AR' ? ARGENTINO : ANA;
  const o: Opciones = { modeloDice: modeloDeNombre(), base: { cobroPorAliasAr: true, ...(usted ? { tratamiento: 'usted' } : {}) }, ...(mercado === 'AR' ? { catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [itemAr] as never) } : {}) };
  const m = crear(o);
  const out: string[] = [];
  out.push(...textoDe(hablar(m, from, mTexto('quiero una billetera'))));
  out.push(...textoDe(hablar(m, from, mToque('entrega:envio', 'Envío'))));
  const pasos = mercado === 'AR' ? [mTexto('Córdoba, Río Cuarto, Av. Sabattini 120'), mTexto('Ana Pérez 30123456 ' + ['11', '5555', '0101'].join(''))] : [mLista('dep:cb', 'Cochabamba'), mTexto('Cochabamba, oficina Zona Sur'), mTexto('Ana Pérez 4412345 71234567')];
  let r = hablar(m, from, pasos[0]!); out.push(...textoDe(r));
  for (const p of pasos.slice(1)) { r = hablar(m, from, p); out.push(...textoDe(r)); }
  const id = r.mensajes.flatMap((x) => JSON.stringify(x.payload).match(/pedido:confirmar:[A-Za-z0-9]+/g) ?? [])[0];
  expect(id, 'sale «Confirmar pedido»').toBeTruthy();
  const q = hablar(m, from, mToque(id as string, 'Confirmar pedido'));
  out.push(...textoDe(q));
  if (mercado === 'AR') out.push(...textoDe(hablar(m, from, mToque('pedido:alias', 'Pagar'))));
  return out;
}

describe('E1 y E2: pasos de entrega de Argentina y de Bolivia, en tú y en usted', () => {
  for (const mercado of ['AR', 'BO'] as const) for (const usted of [false, true]) {
    it(`${mercado}, trato de ${usted ? 'usted' : 'tú'}: sin mezcla de tratos y sin párrafos de más de 2 oraciones`, () => {
      const textos = camino(mercado, usted);
      expect(textos.length).toBeGreaterThan(5);
      expect(mezcla(textos.join('\n')), `mezcla de trato: ${textos.join(' | ').slice(0, 300)}`).toBe(false);
      expect(textos.flatMap((x) => parrafosLargos(x))).toEqual([]);
      // El trato es el del comercio: en «tú» aparece algún giro de tú y ninguno de usted, y al revés.
      const todo = textos.join('\n');
      expect(usted ? USTED.test(todo) && !TU.test(todo) : TU.test(todo) && !USTED.test(todo)).toBe(true);
    });
  }
  it('NEGADO: las reglas detectan una mezcla y un párrafo de 3 oraciones fabricados', () => {
    expect(mezcla('¿Cómo prefiere recibir su pedido? Elige uno.')).toBe(true);
    expect(parrafosLargos('Anoté tu pedido. Cuando quieras pagar, toca el botón. Ya avisé a recepción.')).toHaveLength(1);
    expect(parrafosLargos('Anoté tu pedido. Cuando quieras pagar, toca el botón.\n\nYa avisé a recepción.')).toEqual([]);
  });
});
