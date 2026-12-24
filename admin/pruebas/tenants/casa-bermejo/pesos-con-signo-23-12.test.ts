/**
 * Auditoría de la comercial (23/12/2026), punto 2a: el «+54» ve «$ N» (no «ARS N»), con «pesos argentinos» en la primera mención de la conversación; el «+591» sigue viendo «Bs»; nunca dólares.
 * Mensajes por conversación al cliente: 0 agregados, 0 quitados. Teléfonos ficticios.
 */
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, CATALOGO, catalogoOk, crear, hablar, mTexto, modelo, textos, type Opciones } from './mundo';

const PIEZA_AR = { ...CATALOGO[1]!, moneda: 'ARS', precio: 458000, precioCentavos: 45800000, stock: 10, disponible: true };
const AR = (texto = 'Con gusto.', extra: Opciones = {}) => crear({ base: { textoLibreParaTodos: 'true' }, catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never), modeloDice: (() => modelo(texto, { lineas: [] })) as Opciones['modeloDice'], ...extra });
const todo = (t: ReturnType<typeof hablar>): string => textos(t).join('\n') + JSON.stringify(t.mensajes.map((x) => x.payload));
const PRECIO = 'La billetera cuesta ARS 458.000 (ARS).';
const ficha = (m: ReturnType<typeof crear>, tel: string): Record<string, any> => ((m.sd['casabermejo'] ?? {}) as Record<string, any>)[tel] ?? {}; // eslint-disable-line @typescript-eslint/no-explicit-any

describe('el signo «$» para Argentina', () => {
  it('la primera vez «$ 458.000 pesos argentinos», después «$ 458.000», y nunca «ARS»', () => {
    const m = AR(PRECIO);
    const t1 = hablar(m, ARGENTINO, mTexto('¿cuánto cuesta la billetera?'));
    expect(textos(t1).join('\n')).toContain('$ 458.000 pesos argentinos');
    expect(todo(t1)).not.toMatch(/\bARS\b/);
    expect(ficha(m, ARGENTINO)['monedaAclarada']).toBe(true);
    const t2 = hablar(m, ARGENTINO, mTexto('¿de qué material es la billetera?'));
    expect(textos(t2).join('\n')).toContain('$ 458.000');
    expect(textos(t2).join('\n')).not.toMatch(/pesos argentinos|\bARS\b/i);
  });
  it('si el envío falla, la aclaración no se da por hecha', () => {
    const m = AR(PRECIO, { envio: { 'Enviar a WhatsApp': 'error', 'Enviar respaldo': 'error' } });
    const t = hablar(m, ARGENTINO, mTexto('¿cuánto cuesta la billetera?'), { toleraFallo: true });
    expect(t.fallo?.mensaje ?? '').toMatch(/Entrega fallida/);
    expect(ficha(m, ARGENTINO)['monedaAclarada']).toBeFalsy();
  });
  it('NEGADA: el «+591» sigue viendo «Bs»', () => {
    const t = hablar(crear(), ANA, mTexto('quiero una billetera'));
    expect(todo(t)).not.toMatch(/\$ \d|pesos argentinos/);
  });
  for (const dice of ['La billetera cuesta US$ 300.', 'La billetera cuesta 300 dólares.', 'La billetera cuesta $ 300.']) {
    it(`NEGADA: «${dice}» (fuera del catálogo) no sale`, () => {
      const t = hablar(AR(dice), ARGENTINO, mTexto('¿cuánto cuesta la billetera?'));
      expect(todo(t)).not.toContain('300');
    });
  }
});
