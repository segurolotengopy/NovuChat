/**
 * Reclamo de Silvana del 20/12/2026 (Andres: «Ya todos son smart. Eso debió responder»): «¿qué televisores smart tienen?» y «¿cuáles son smart tv?» llegaban a la lista de la categoría
 * y el asistente nunca contestaba. Un rasgo de televisor («smart», «4k»…) es una consulta libre: la contesta el modelo. La lista pura («¿tienen televisores?») sigue por código.
 * 0 mensajes por conversación agregados: el turno sigue siendo un solo mensaje.
 */
import { describe, expect, it } from 'vitest';
import type { ResultadoTurno } from '../../lib/n8n-de-mentira';
import { ANA, catalogoOk, crear, hablar, modelo, mTexto } from './mundo';
import { ENLACE_CATALOGO, electro } from './catalogo-electro';

const RESPUESTA = 'Todos nuestros televisores son smart.';
const LISTA = /Estos son los productos de Televisores/;
const turno = (frase: string, base?: Record<string, string>): { t: ResultadoTurno; llamadas: number } => {
  let llamadas = 0;
  const m = crear({
    catalogo: catalogoOk({}, electro()), enlaceCatalogo: ENLACE_CATALOGO, telefonosDePrueba: ANA,
    modeloDice: () => { llamadas++; return modelo(RESPUESTA); }, ...(base ? { base } : {}),
  });
  return { t: hablar(m, ANA, mTexto(frase), { toleraFallo: true }), llamadas };
};
const texto = (t: ResultadoTurno): string => t.mensajes.map((e) => e.cuerpo).join('\n');

describe('televisores smart (textoLibreParaTodos=true, el valor de producción)', () => {
  const base = { textoLibreParaTodos: 'true' };
  it.each(['Y en televisores, que televisores smart tienes?', 'Cuales son smart tv?'])('«%s» lo contesta el modelo, en un solo mensaje y sin la lista pelada', (frase) => {
    const { t, llamadas } = turno(frase, base);
    expect(llamadas, 'el modelo fue llamado').toBeGreaterThan(0);
    expect(t.mensajes.length).toBe(1);
    expect(texto(t)).toContain(RESPUESTA);
    expect(texto(t)).not.toMatch(LISTA);
  });
  it.each(['¿tienen televisores?', '¿tienen pantallas?'])('NEGADO: «%s» sigue dando la lista por código, sin llamar al modelo', (frase) => {
    const { t, llamadas } = turno(frase, base);
    expect(texto(t)).toMatch(LISTA);
    expect(llamadas).toBe(0);
  });
});

// Con la base por defecto (sin `textoLibreParaTodos`) el texto del modelo no sale con el carrito vacío (lo reemplazan el saludo de bienvenida o el texto con el enlace del catálogo); no se toca. Se afirma lo que el código hace de verdad.
describe('televisores smart (base por defecto)', () => {
  it.each(['Y en televisores, que televisores smart tienes?', 'Cuales son smart tv?'])('«%s»: nunca la lista pelada de la categoría (el código manda el saludo o el texto con el enlace del catálogo; el modelo se llama pero su texto no sale)', (frase) => {
    const { t } = turno(frase);
    expect(t.mensajes.length).toBeLessThanOrEqual(2);
    expect(texto(t)).not.toMatch(LISTA);
  });
  it.each(['¿tienen televisores?', '¿tienen pantallas?'])('NEGADO: «%s» sigue dando la lista por código', (frase) => {
    expect(texto(turno(frase).t)).toMatch(LISTA);
  });
});
