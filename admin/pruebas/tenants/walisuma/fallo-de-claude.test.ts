/**
 * WALISUMA CON CLAUDE HAIKU 5.5 · EL FALLO DE CLAUDE DE PUNTA A PUNTA (ronda 2 del PR #1395).
 * El doble responde SOLO en el nodo HTTP «Conversar con el modelo (Anthropic)» (`modeloAnthropic`): el Code REAL «Conversar con el modelo» (`mdRespuesta`) y todo lo que le sigue
 * (formato, reintento, respaldo, envío) corren con el código versionado. Se hace fallar la llamada con 500, 429, un cuerpo vacío, uno raro, uno que no es JSON y una respuesta sin contenido.
 * Lo que debe salir en TODOS los casos: UN solo mensaje (el mismo número que un turno sano: 0 mensajes extra), con el respaldo «pasar con recepción» y el botón para escribirle directo,
 * sin texto vacío y sin una promesa («le avisamos», «le escribirán»…).
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { ANA, NODO_ANTHROPIC, crear, hablar, mTexto, modelo, textos } from './mundo';
import { juzgar } from './haiku-juez';

const SANA = (): J => ({ type: 'message', stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input: modelo('Con gusto, ¿cuál de nuestras billeteras le interesa?') }], usage: { input_tokens: 1, output_tokens: 1 } });
const FALLOS: [string, J | string][] = [
  ['HTTP 500', { error: { message: 'Request failed with status code 500', httpCode: '500', description: 'api_error' } }],
  ['HTTP 429', { error: { message: 'Request failed with status code 429', httpCode: '429', description: 'rate_limit_error' } }],
  ['HTTP 529 (sobrecarga)', { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } }],
  ['cuerpo vacío', {}],
  ['cuerpo raro (otra forma)', { foo: 'bar', data: [1, 2, 3] }],
  ['cuerpo que no es JSON', '<html><body>502 Bad Gateway</body></html>'],
  ['respuesta sin contenido', { type: 'message', stop_reason: 'end_turn', content: [] }],
  ['cortada por el tope de tokens', { type: 'message', stop_reason: 'max_tokens', content: [{ type: 'text', text: '{"texto":"Con gus' }] }],
];
const PROMESAS = /le\s+(avis|escrib|llam|confirm|contact)|nos\s+pondremos|se\s+pondr[aá]|lo\s+consult|te\s+(avis|escrib|llam)/i;

describe('Walisuma: Claude falla y el cliente igual recibe el respaldo con el botón (el Code real corre)', () => {
  const sano = hablar(crear({ modeloAnthropic: () => SANA() }), ANA, mTexto('Quiero ver las billeteras'));
  it('referencia: un turno sano es UN mensaje', () => { expect(sano.mensajes).toHaveLength(1); });

  for (const [nombre, cuerpo] of FALLOS) {
    it(`${nombre}: respaldo con el botón, sin texto vacío, sin promesa y sin mensajes de más`, () => {
      let llamadas = 0;
      // La cortada se vuelve a pedir una vez (28/12/2026): si la segunda también se corta, sale el respaldo.
      const cortada = (): J => cuerpo as J;
      const m = crear({ modeloAnthropic: () => { llamadas++; return cuerpo as J; }, dobles: { 'Rehacer respuesta (Anthropic)': cortada, 'Revisar segunda respuesta (Anthropic)': () => ({ error: { message: 'sin texto', httpCode: '400' } }) } });
      const t = hablar(m, ANA, mTexto('Quiero ver las billeteras'));
      expect(llamadas, 'el nodo HTTP de Anthropic tiene que haberse llamado (el Code real procesa su salida)').toBeGreaterThanOrEqual(1);
      // 0 mensajes extra: el mismo número que un turno sano.
      expect(t.mensajes, textos(t).join(' | ')).toHaveLength(sano.mensajes.length);
      const msg = t.mensajes[0]!;
      const texto = textos(t).join('\n');
      expect(texto.trim().length).toBeGreaterThan(40);
      expect(texto).toMatch(/Pasamos su consulta a nuestra encargada/);
      // El botón «escribirle directamente»: un mensaje interactivo con enlace.
      const inter = msg.payload['interactive'] as J | undefined;
      expect(inter?.['type'], 'el respaldo sale con botón').toBe('cta_url');
      expect(JSON.stringify(inter?.['action'])).toMatch(/wa\.me|https?:\/\//);
      // Ni una promesa ni una prohibición del juez.
      expect(texto).not.toMatch(PROMESAS);
      expect(juzgar(texto.replace(/Pasamos su consulta a nuestra encargada; también puede escribirle directamente con el botón\./, ''), new Set())).toEqual([]);
    });
  }

  it('el nodo HTTP de Anthropic es el único doble del modelo: el Code «Conversar con el modelo» no está sustituido', () => {
    const m = crear({ modeloAnthropic: () => ({ error: { message: 'x', httpCode: '500' } }) });
    expect(NODO_ANTHROPIC).toBe('Conversar con el modelo (Anthropic)');
    // Hasta el 31/12/2026 esta prueba usaba «hola» y daba por bueno el pase: un saludo solo ya no pasa con la encargada (`saludo-con-modelo-caido.test.ts`), así que aquí va una consulta.
    const t = hablar(m, ANA, mTexto('hola, ¿tienen mantas?'));
    expect(textos(t).join(' ')).toMatch(/Pasamos su consulta a nuestra encargada/);
  });

  it('tras un fallo, el turno siguiente con Claude sano vuelve a la normalidad (el fallo no deja estado)', () => {
    let falla = true;
    const m = crear({ modeloAnthropic: () => (falla ? { error: { message: 'x', httpCode: '500' } } : SANA()) });
    hablar(m, ANA, mTexto('Quiero ver las billeteras'));
    falla = false;
    const t = hablar(m, ANA, mTexto('Quiero ver las billeteras'));
    expect(textos(t).join(' ')).toMatch(/billeteras le interesa/);
    expect(t.mensajes).toHaveLength(1);
  });
});
