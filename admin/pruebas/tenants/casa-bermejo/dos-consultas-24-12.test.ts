/**
 * Prueba real del 24/12/2026: «Envían a Sucre? Qué garantía tienen?» contestó solo la garantía. Con dos consultas en un mensaje no contesta el texto fijo: lo redacta el modelo, en UN mensaje; con una sola, el texto fijo sigue igual.
 * También llega al modelo la orden de decir lo que no figura en el catálogo (colores). Los dos mercados. 0 mensajes agregados. Teléfonos ficticios.
 */
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, CATALOGO, catalogoOk, crear, hablar, mTexto, modelo, textos, type Opciones } from './mundo';

const PIEZA_AR = { ...CATALOGO[1]!, moneda: 'ARS', precio: 450000, precioCentavos: 45000000, stock: 10, disponible: true };
const DEL_MODELO = 'Respuesta del modelo a las dos consultas.';
const mundo = (mercado: string, o: Opciones) => crear({ base: { textoLibreParaTodos: 'true' }, ...(mercado === 'AR' ? { catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never) } : {}), ...o });
const COMPUESTAS = ['¿Envían a Sucre? ¿Qué garantía tienen?', 'Envían a Sucre? Qué garantía tienen?', '¿Hacen envíos y cuánto cuesta la billetera?', '¿Qué colores tiene la billetera y cuánto cuesta?'];

for (const [mercado, tel] of [['BO', ANA], ['AR', ARGENTINO]] as const) {
  describe(`dos consultas en un mensaje (${mercado})`, () => {
    for (const pregunta of COMPUESTAS) {
      it(`AFIRMADA: «${pregunta}» → lo redacta el modelo, en un mensaje`, () => {
        let pedido = '';
        const t = hablar(mundo(mercado, { modeloDice: ((ll: unknown) => { pedido = JSON.stringify(ll); return modelo(DEL_MODELO); }) as Opciones['modeloDice'] }), tel, mTexto(pregunta));
        expect(t.mensajes).toHaveLength(1);
        expect(textos(t)[0]).toContain(DEL_MODELO);
        expect(pedido).toContain('Contesta TODAS las preguntas del mensaje.');
      });
    }
    it('AFIRMADA: garantía y horario salen en UN mensaje (el horario del comercio y la confianza)', () => {
      const m = mundo(mercado, { modeloDice: modelo(DEL_MODELO), catalogo: catalogoOk({ tienda: { direccion: 'Barrio Central, Bermejo', horario: 'Lunes a sábado de 6:00 a 18:00', telefono: '' }, ...(mercado === 'AR' ? { mercado: 'AR', moneda: 'ARS' } : {}) }, (mercado === 'AR' ? [PIEZA_AR] : undefined) as never) });
      const t = hablar(m, tel, mTexto('¿Qué garantía tienen y en qué horario atienden?'));
      expect(t.mensajes).toHaveLength(1);
      expect(textos(t)[0]).toContain('6:00 a 18:00');
      expect(textos(t)[0]).toMatch(/garant|importador|confia|segur|Respuesta del modelo/i);
    });
    it('NEGADA: con una sola consulta sale el texto del comercio', () => {
      const t = hablar(mundo(mercado, { modeloDice: modelo(DEL_MODELO) }), tel, mTexto('¿Hacen envíos?'));
      expect(textos(t)[0]).toMatch(/enviamos/i);
    });
  });
}
