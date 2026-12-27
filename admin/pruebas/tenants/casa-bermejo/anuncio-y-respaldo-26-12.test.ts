/**
 * LA REVISIÓN CON UN CLIENTE QUE LLEGA POR UN ANUNCIO (26/12/2026, observaciones de seguridad). De punta a punta sobre el flujo VERSIONADO; datos ficticios.
 * La ficha del anuncio se inserta entre el mensaje y el contexto del turno: el revisor tiene que seguir viendo el CATÁLOGO VIVO y no el texto del anuncio.
 */
import { describe, expect, it } from 'vitest';
import { ANA, crear, hablar, modelo, mTexto, textos } from './mundo';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = Record<string, any>;
const ID = '12' + '9'.repeat(10);
const TITULO = 'Televisores con envío gratis';
const herramienta = (input: J): J => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input }] });
const VALE = herramienta({ fragmento: 'ninguno', veredicto: 'respaldada' });

function turno(dice: string, respondeElModelo: string, revisor: (cuerpo: J) => J = () => VALE) {
  const revisiones: J[] = [];
  const revisa = (ll: J): J => { revisiones.push(ll['cuerpo']); return revisor(ll['cuerpo']); };
  const m = crear({
    base: { textoLibreParaTodos: 'true' },
    dobles: {
      'Ficha del anuncio': () => ({ statusCode: 200, body: { version: 1, anuncio: { id: ID }, creativo: { titulo: TITULO } } }),
      'Conversar con el modelo (Anthropic)': () => herramienta(modelo(respondeElModelo)), 'Rehacer respuesta (Anthropic)': () => herramienta(modelo(respondeElModelo)),
      'Revisar respuesta (Anthropic)': revisa, 'Revisar segunda respuesta (Anthropic)': revisa,
      'Conversar con el modelo': undefined,
    } as never,
  });
  const r = hablar(m, ANA, { ...mTexto(dice), referral: { source_id: ID, source_type: 'ad', headline: TITULO, body: 'x' } } as J);
  return { salio: textos(r).join('\n'), r, revisiones };
}

describe('cliente que llega por anuncio', () => {
  /** Un revisor honesto: aprueba solo si el importe figura en los datos que recibió. */
  const honesto = (c: J): J => (/CATÁLOGO VIVO/.test(JSON.stringify(c['system'])) && /450 Bs/.test(JSON.stringify(c['system'])) ? VALE : herramienta({ fragmento: 'Bs 450', veredicto: 'sin_respaldo' }));
  it('la revisión lleva el CATÁLOGO VIVO y no el anuncio, y la respuesta correcta sale', () => {
    const t = turno('¿cuánto cuesta la billetera de cuero?', 'La billetera cuesta Bs 450.', honesto);
    expect(t.revisiones).toHaveLength(1);
    const datos = JSON.stringify(t.revisiones[0]!['system']);
    expect(datos).toContain('CATÁLOGO VIVO');
    expect(datos).not.toContain('<<<ANUNCIO');
    expect(datos).not.toContain(TITULO);
    expect(t.salio).toContain('Bs 450');
    expect(t.r.avisos).toHaveLength(0);
  });
  /** Un revisor honesto con el envío: aprueba solo si «gratis» figura en los datos que recibió. */
  it('NEGADO: un «envío gratis» que solo figura en el anuncio no cuenta como respaldo: el revisor no lo recibe como dato del comercio', () => {
    const porDatos = (c: J): J => (/env[ií]o (?:es )?gratis/i.test(JSON.stringify(c['system'])) ? VALE : herramienta({ fragmento: 'gratis', veredicto: 'sin_respaldo' }));
    const t = turno('¿qué me puedes contar de la tienda?', 'El envío es gratis a todo el país.', porDatos);
    expect(t.revisiones).toHaveLength(2);
    expect(t.salio).not.toMatch(/gratis/i);
    expect(t.salio).toMatch(/recepci[oó]n/i);
    expect(t.r.avisos).toHaveLength(1);
  });
});
