/**
 * LO QUE EL ASISTENTE NO SABE O NO PUEDE RESPONDER SE DERIVA A RECEPCIÓN (Andres, 01/12 y 08/12/2026): se responde en positivo y lo que no se sabe pasa con recepción (aviso + botón para escribirle).
 * Corre el JSON versionado con el n8n de mentira. Cuando el modelo dice «no tengo esa información» (o una negativa sin respaldo) con un pedido en curso, el turno sale como derivación (`no_sabe`): UN mensaje al cliente con el botón y UN aviso
 * a recepción (1 mensaje más que una respuesta normal, como toda derivación). NEGADO: una cortesía, una pregunta o la falta de una pieza no derivan; nunca una promesa («te aviso»), nunca «pago acreditado».
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { ANA, BILLETERA, crear, hablar, mTexto, modelo, textos, type Opciones } from './mundo';

const PROMESA = /te aviso|te avisaremos|te llamamos|te escribir|lo consulto|luego te|le aviso|le llamamos/i;
const PROHIBIDO = /pago acreditado|pago verificado|recib[ií]mos? tu pago/i;
const dice = (texto: string): Opciones['modeloDice'] => (() => modelo(texto, { lineas: BILLETERA }) as J) as Opciones['modeloDice'];
const mundo = (texto: string) => {
  const m = crear({ modeloDice: dice(texto), base: { tratamiento: 'usted' } });
  (m.sd['casabermejo'] ??= {} as never);
  (m.sd['casabermejo'] as Record<string, J>)[ANA] = { ultimoMs: m.ahora() - 1000, carrito: [{ id: 'billetera-cuero', cantidad: 1, detalle: '' }] };
  return m;
};
const PREGUNTA = '¿La billetera es de cuero genuino?';

describe('el modelo no sabe: deriva con aviso y botón', () => {
  for (const frase of ['Lo siento, no tengo esa información.', 'No cuento con ese dato en este momento.', 'No puedo confirmar eso.', 'No sé si es de cuero genuino.']) {
    it(`«${frase}» → un mensaje con el botón y un aviso a recepción, sin promesas`, () => {
      const m = mundo(frase);
      const t = hablar(m, ANA, mTexto(PREGUNTA));
      expect(t.mensajes).toHaveLength(1);
      expect(t.avisos).toHaveLength(1);   // el aviso a recepción: el mensaje que la derivación agrega
      const payload = JSON.stringify(t.mensajes.map((x) => x.payload));
      expect(payload).toContain('cta_url');   // el botón para escribirle a recepción
      const dicho = textos(t).join(' ');
      expect(dicho).toMatch(/persona del equipo/);
      expect(dicho).not.toMatch(PROMESA);
      expect(dicho).not.toMatch(PROHIBIDO);
      expect(dicho).not.toContain(frase.replace('.', ''));   // la frase del modelo no sale
      // el pedido en curso no se pierde ni se abre la ventana de 2 h: el asistente sigue atendiendo
      const ficha = ((m.sd['casabermejo'] ?? {}) as Record<string, Record<string, unknown>>)[ANA] ?? {};
      expect(ficha['carrito']).toHaveLength(1);
      expect(ficha['derivadoMs'] ?? 0).toBe(0);
    });
  }
});

describe('NEGADO: lo que no es «no sé» no deriva', () => {
  for (const frase of ['No hay problema, la anoto con gusto.', '¿Cuál es su ciudad de destino?', 'Con gusto, la billetera es de cuero.']) {
    it(`«${frase}» → sin aviso a recepción`, () => {
      const m = mundo(frase);
      const t = hablar(m, ANA, mTexto(PREGUNTA));
      expect(t.avisos).toHaveLength(0);
      expect(JSON.stringify(t.mensajes.map((x) => x.payload))).not.toContain('cta_url');
    });
  }
  it('con el pedido VACÍO el texto del modelo no se lee (regla de la undécima ronda): no deriva', () => {
    const m = crear({ modeloDice: dice('No tengo esa información.'), base: { tratamiento: 'usted' } });
    expect(hablar(m, ANA, mTexto(PREGUNTA)).avisos).toHaveLength(0);
  });
});
