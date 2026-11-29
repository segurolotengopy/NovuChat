/**
 * N-A (#1151): con un dato de entrega PENDIENTE, un nombre o una ciudad que CONTIENE una palabra de catálogo se guarda como dato; la intención de catálogo vale solo si el mensaje ENTERO es un pedido de catálogo.
 * Declarado (diseño de F-C): una sola palabra «Carta» o «Lista» como nombre da el catálogo.
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import type { LlamadaDoble, ResultadoTurno } from '../../lib/n8n-de-mentira';
import { ANA, crear, catalogoOk, hablar, mLista, mTexto, mToque, modelo, textoAlModelo } from './mundo';
import { ENLACE_CATALOGO, electro } from './catalogo-electro';

const NOMBRES = ['María Carta', 'a nombre de María Carta', 'me llamo María Carta', 'Carta María', 'Maria Carta Flores'];
const CIUDADES = ['Villa Carta', 'Cochabamba, edificio Catálogo'];
const dicho = (ll: LlamadaDoble): J => {
  const t = textoAlModelo(ll);
  return modelo('Listo.', { lineas: [], entrega: { nombre: t.replace(/^(a nombre de|me llamo) /i, '') } });
};
const abrir = (usted: boolean) => crear({ catalogo: catalogoOk({}, electro() as never), enlaceCatalogo: ENLACE_CATALOGO, modeloDice: dicho, base: { tratamiento: usted ? 'usted' : 'tu' } });
const decir = (m: ReturnType<typeof abrir>, f: string): ResultadoTurno => hablar(m, ANA, mTexto(f), { toleraFallo: true });
const ficha = (m: ReturnType<typeof abrir>): J => ((m.sd['casabermejo'] as Record<string, J>)[ANA] as J);
const hayLista = (t: ResultadoTurno): boolean => t.mensajes.some((e) => JSON.stringify(e.payload).includes('"list"'));
const hastaNombre = (usted: boolean) => { const m = abrir(usted); decir(m, '¿qué heladeras tienen?'); hablar(m, ANA, mLista('pro:heladeras-1', 'Heladera')); hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda')); return m; };
const hastaCiudad = (usted: boolean) => { const m = abrir(usted); decir(m, '¿qué heladeras tienen?'); hablar(m, ANA, mLista('pro:heladeras-1', 'Heladera')); hablar(m, ANA, mToque('entrega:envio', 'Envío')); hablar(m, ANA, mLista('dep:cb', 'Cochabamba')); return m; };

describe('N-A: el dato que contiene una palabra de catálogo se guarda como dato', () => {
  for (const usted of [false, true]) {
    for (const texto of NOMBRES) {
      it(`${usted ? 'usted' : 'tú'} / nombre «${texto}» se guarda como nombre y no sale el catálogo`, () => {
        const m = hastaNombre(usted);
        const t = decir(m, texto);
        expect(hayLista(t), 'no sale el catálogo').toBe(false);
        expect(String((ficha(m)['entrega'] as J)['nombre'])).toMatch(/Carta/i);
      });
    }
    for (const texto of CIUDADES) {
      it(`${usted ? 'usted' : 'tú'} / ciudad «${texto}» se guarda como ciudad y no sale el catálogo`, () => {
        const m = hastaCiudad(usted);
        const t = decir(m, texto);
        expect(hayLista(t), 'no sale el catálogo').toBe(false);
        const e = ficha(m)['entrega'] as J;
        expect(`${String(e['ciudad'])} ${String(e['aclaracion'])}`).toMatch(/Carta|Cat[aá]logo/i);   // «Cochabamba, edificio Catálogo»: la ciudad y la aclaración
      });
    }
    it(`${usted ? 'usted' : 'tú'} / CONTROL: «catálogo», «ver el catálogo», «¿qué venden?» siguen dando el catálogo y no se guardan como dato; «Carta» suelta también (diseño de F-C)`, () => {
      for (const texto of ['catálogo', 'ver el catálogo', '¿qué venden?', 'quiero ver la lista de productos', 'Carta']) {
        const m = hastaNombre(usted);
        const antes = JSON.stringify(ficha(m)['entrega']);
        const t = decir(m, texto);
        expect(hayLista(t) || /categor/i.test(t.mensajes.map((e) => e.cuerpo).join(' ')), texto).toBe(true);
        expect(JSON.stringify(ficha(m)['entrega']), texto).toBe(antes);
      }
    });
  }
});
