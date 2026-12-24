/**
 * 23/12/2026: con el modelo caído, «Hola» recibía «Tuve un inconveniente…». Un saludo solo y sin pedido en curso recibe la bienvenida por código con «Ver catálogo», sin pase ni aviso; lo demás pasa con recepción y el aviso lleva el código de la falla.
 * Los dos mercados. 0 mensajes agregados. Teléfonos ficticios.
 */
import { compileFunction } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, CATALOGO, PRODUCCION, catalogoOk, crear, hablar, mTexto, textos, type Opciones } from './mundo';

const ENLACE = 'https://catalogo.ejemplo.test/tienda';
const PIEZA_AR = { ...CATALOGO[1]!, moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
const mundo = (mercado: 'BO' | 'AR', modeloDice: Opciones['modeloDice'] = 'cae') => crear({ modeloDice, enlaceCatalogo: ENLACE, ...(mercado === 'AR' ? { catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never) } : {}) });

for (const [mercado, tel] of [['BO', ANA], ['AR', ARGENTINO]] as const) {
  describe(`modelo caído (${mercado})`, () => {
    for (const saludo of ['Hola', '¡Buenas tardes!', 'hola buen día 👋']) {
      it(`AFIRMADA: «${saludo}» → bienvenida con «Ver catálogo», sin aviso`, () => {
        const t = hablar(mundo(mercado), tel, mTexto(saludo));
        expect(t.mensajes).toHaveLength(1);
        expect(t.avisos).toHaveLength(0);
        expect(textos(t)[0]).toMatch(/asistente virtual/);
        expect(textos(t)[0]).not.toMatch(/inconveniente/);
        expect(JSON.stringify(t.mensajes[0]!.payload)).toContain(ENLACE);
      });
    }
    it('NEGADA: una pregunta pasa con recepción y el aviso lleva el código «http», sin el error de la API', () => {
      const t = hablar(mundo(mercado), tel, mTexto('Hola, ¿tienen la billetera?'));
      expect(textos(t)[0]).toMatch(/inconveniente/);
      expect(t.avisos).toHaveLength(1);
      const aviso = JSON.stringify(t.avisos);
      expect(aviso).toContain('[http]');
      expect(aviso).not.toContain('servicio no disponible');
    });
    it('NEGADA: una respuesta sin texto se avisa como «vacio»', () => {
      const t = hablar(mundo(mercado, ''), tel, mTexto('quiero saber algo del local'));
      expect(t.avisos).toHaveLength(1);
      expect(JSON.stringify(t.avisos)).toContain('[vacio]');
    });
  });
}

describe('el código de la falla es de una lista cerrada', () => {
  it('http, max_tokens, refusal o vacio, según la forma de la respuesta; nunca su mensaje', () => {
    const nodo = PRODUCCION.nodes.find((n) => n.name === 'Armar avisos')!;
    const js = String((nodo.parameters as Record<string, unknown>)['jsCode']);
    const fuente = /function vxCausaDelModelo\(leida, cruda\) \{[\s\S]*?\n\}/.exec(js)![0];
    const causa = compileFunction(`${fuente}; return vxCausaDelModelo;`)() as (a: unknown, b: unknown) => string;
    expect(causa({ error: { message: 'secreto' } }, null)).toBe('http');
    expect(causa(null, null)).toBe('http');
    expect(causa({ candidates: [] }, { stop_reason: 'max_tokens' })).toBe('max_tokens');
    expect(causa({ candidates: [] }, { stop_reason: 'refusal' })).toBe('refusal');
    expect(causa({ candidates: [] }, { stop_reason: 'tool_use' })).toBe('vacio');
    expect(causa({ candidates: [] }, { stop_reason: 'texto del cliente' })).toBe('vacio');
  });
});
