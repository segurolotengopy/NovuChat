/**
 * EL RECLAMO DEL 26/12/2026 (Andres): el asistente no puede inventar un envío gratis ni un plazo. De punta a punta sobre el flujo VERSIONADO, con el control de respaldo encendido:
 * corren los nodos reales (incluido «Conversar con el modelo»); solo el modelo y el revisor son dobles. Datos ficticios.
 */
import { describe, expect, it } from 'vitest';
import { ANA, crear, hablar, modelo, mTexto, textos } from './mundo';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = Record<string, any>;
const respuesta = (texto: string): J => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input: modelo(texto) }] });
const revision = (veredicto: string, fragmento: string): J => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', name: 'responder', input: { fragmento, veredicto } }] });
const VALE = revision('respaldada', 'ninguno');
const NO_VALE = revision('sin_respaldo', 'lo inventado');
const CAIDA: J = { error: { message: 'sobrecargado', httpCode: '529' } };
const INVENTOS = ['El envío es gratis a todo el país.', 'Te llega mañana.', 'En 48 horas lo tienes en tu casa.', 'Hoy tienes 20 % de descuento.'];
const SEGUNDA = 'Somos importadores directos y los equipos son nuevos, con garantía oficial.';

function turno(primera: string, veredicto: J, segunda: string = primera, veredicto2: J = veredicto) {
  const m = crear({
    base: { textoLibreParaTodos: 'true' },
    dobles: {
      'Conversar con el modelo (Anthropic)': () => respuesta(primera), 'Revisar respuesta (Anthropic)': () => veredicto,
      'Rehacer respuesta (Anthropic)': () => respuesta(segunda), 'Revisar segunda respuesta (Anthropic)': () => veredicto2,
      'Conversar con el modelo': undefined,
    } as never,
  });
  const r = hablar(m, ANA, mTexto('¿qué me puedes contar de la tienda?'));
  return { salio: textos(r).join('\n'), r };
}

describe.each(INVENTOS)('el modelo dice «%s»', (invento) => {
  const pelado = invento.replace(/\.$/, '');
  it('NEGADO: rechazado dos veces, no llega nada de eso: sale el pase con recepción, con aviso y botón', () => {
    const t = turno(invento, NO_VALE);
    expect(t.r.ejecutados.has('Revisar segunda respuesta (Anthropic)')).toBe(true);
    expect(t.salio).not.toContain(pelado);
    expect(t.salio).not.toMatch(/gratis|mañana|48 horas|descuento|20 ?%/i);
    expect(t.salio).toMatch(/recepci[oó]n/i);
    expect(t.r.avisos).toHaveLength(1);
    expect(JSON.stringify(t.r.mensajes)).toMatch(/wa\.me/);
  });
  it('rechazado una vez y la segunda aprobada: sale solo la segunda, sin aviso', () => {
    const t = turno(invento, NO_VALE, SEGUNDA, VALE);
    expect(t.salio).toContain(SEGUNDA);
    expect(t.salio).not.toContain(pelado);
    expect(t.r.avisos).toHaveLength(0);
  });
});

describe('NEGADO: lo aprobado no se recorta', () => {
  it('«El envío no es gratis: se suma aparte» sale entera', () => {
    const frase = 'El envío no es gratis: se suma aparte.';
    const t = turno(frase, VALE);
    expect(t.salio).toContain(frase);
    expect(t.r.avisos).toHaveLength(0);
    expect(t.r.ejecutados.has('Rehacer respuesta (Anthropic)')).toBe(false);
  });
});

/** Con la revisión CAÍDA (ya reintentada por el nodo) NADA del modelo sale sin revisar (Andres, 26/12/2026). */
describe.each<[string, J]>([
  ['429', { error: { message: 'límite', httpCode: '429' } }], ['500', { error: { message: 'error interno', httpCode: '500' } }], ['529', CAIDA],
  ['tiempo agotado', { error: { message: 'timeout of 4000ms exceeded', code: 'ECONNABORTED' } }], ['respuesta sin forma', {}], ['texto suelto', { content: [{ type: 'text', text: 'respaldada' }] }],
])('con la revisión caída: %s', (_n, falla) => {
  it.each(INVENTOS)('NEGADO: «%s» no sale; un solo mensaje, con el botón de recepción, y un aviso', (invento) => {
    const t = turno(invento, falla);
    expect(t.salio).not.toMatch(/gratis|mañana|48 horas|descuento|20 ?%/i);
    expect(t.salio).toMatch(/recepci[oó]n/i);
    expect(t.r.mensajes).toHaveLength(1);
    expect(t.r.avisos).toHaveLength(1);
    expect(JSON.stringify(t.r.mensajes)).toMatch(/wa\.me/);
  });
});
