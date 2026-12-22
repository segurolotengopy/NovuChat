/**
 * Conversación real del 20/12/2026 (Claude Haiku, pedido VACÍO): «Hacen envios?» recibió UN mensaje que cerraba con DOS preguntas seguidas:
 * el texto de envíos del comercio (dato `d.envioBolivia*`, que termina en «¿Qué producto te interesa?») y, detrás, la pregunta fija del código («¿Qué producto buscas?»).
 * Regla (pieza común `qdSinPreguntaFinal`, `Flujos/src/modulos/pedidos/consultas-del-cliente.js`): el dato del comercio va antepuesto a lo que agrega el código y sale SIN su pregunta final;
 * la única invitación a seguir es la del código (la pregunta fija, el paso pendiente o la oferta de cotizar), que es la que el flujo cumple. Con el pedido en curso la del comercio además era falsa.
 * Se prueba AFIRMANDO (una sola pregunta, la del código) y NEGANDO (el resto del texto del comercio, la oferta de cotizar, el texto de Argentina y el paso pendiente siguen iguales).
 * Mensajes por conversación: 0 agregados, 0 quitados (todo va en el mismo mensaje del turno).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ANA, ARGENTINO, CARPETA, catalogoOk, crear, hablar, mTexto, mToque, modelo, modeloSano, textos, type Opciones } from './mundo';

type Mund = ReturnType<typeof crear>;
type Turno = ReturnType<typeof hablar>;
type Rep = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const J = (x: unknown): string => JSON.stringify(x);
const FRASES = (JSON.parse(readFileSync(join(CARPETA, '../../../admin/scripts/datos/casa-bermejo/config-base.json'), 'utf8')) as Rep)['frases'] as Record<string, string>;
const frase = (k: string): string => FRASES[k]!.replace('{LUGAR}', '');
/** El texto del comercio sin su última oración, que es una pregunta (lo que debe quedar). */
const sinSuPregunta = (t: string): string => t.replace(/\s*¿[^¿]*\?$/, '');
const preguntas = (t: string): number => (t.match(/\?/g) ?? []).length;
const fichaDe = (m: Mund): Rep => ((m.sd['casabermejo'] ?? {}) as Rep)[ANA] ?? {};
const conModelo = (t: Turno): boolean => t.ejecutados.has('Conversar con el modelo');
const nuevo = (o: Opciones = {}): Mund => crear({ modeloDice: modeloSano((t) => ({ nombre: t })) as Opciones['modeloDice'], ...o });
const PIEZA_AR = { id: 'aire-tcl-12-btu', nombre: 'Aire acondicionado TCL 12.000 BTU', descripcion: 'Aire', area: 'Climatización · Split', precio: 526000, precioCentavos: 52600000, moneda: 'ARS', stock: 10, disponible: true, activo: true };

describe('el dato del comercio de los envíos termina en pregunta: el mensaje lleva UNA sola, la del código', () => {
  it('AFIRMADA (dato de prueba, independiente de la redacción vigente del comercio): un texto de envíos que cierra con pregunta sale sin ella y detrás va solo la pregunta fija', () => {
    const m = nuevo({ base: { frases: J({ ...FRASES, 'd.envioBoliviaTu': 'Enviamos a {LUGAR}todo el país 🚚 El costo depende del destino. ¿Qué te interesa?' }) } });
    hablar(m, ANA, mTexto('Hola'));
    const t = hablar(m, ANA, mTexto('Hacen envios?'));
    expect(t.mensajes).toHaveLength(1);
    expect(textos(t)[0]).toBe('Enviamos a todo el país 🚚 El costo depende del destino.\n\n¿Qué producto buscas?');
  });
  for (const [nombre, base, fija, clave] of [
    ['tuteo', {}, '¿Qué producto buscas?', 'd.envioBoliviaTu'],
    ['usted', { tratamiento: 'usted' }, '¿Qué producto busca?', 'd.envioBoliviaUsted'],
    ['texto libre encendido', { textoLibreParaTodos: 'true' }, '¿Qué producto buscas?', 'd.envioBoliviaTu'],
  ] as const) {
    it(`AFIRMADA (${nombre}): pedido vacío, «Hacen envios?» → el texto del comercio sin su pregunta y, detrás, solo la pregunta fija; un mensaje, sin modelo`, () => {
      const m = nuevo({ base });
      hablar(m, ANA, mTexto('Hola'));
      const t = hablar(m, ANA, mTexto('Hacen envios?'));
      expect(t.mensajes).toHaveLength(1);
      expect(textos(t)[0]).toBe(sinSuPregunta(frase(clave)) + '\n\n' + fija);
      expect(preguntas(textos(t)[0]!)).toBe(1);
      expect(conModelo(t)).toBe(false);
      expect(t.avisos).toHaveLength(0);
    });
  }
  it('AFIRMADA: con el pedido en curso (falta el modo), el texto del comercio no pregunta «qué producto» y el mensaje cierra con la pregunta del paso', () => {
    const m = nuevo();
    hablar(m, ANA, mTexto('quiero una billetera'));
    const t = hablar(m, ANA, mTexto('Hacen envios?'));
    expect(t.mensajes).toHaveLength(1);
    expect(textos(t)[0]).toContain(sinSuPregunta(frase('d.envioBoliviaTu')));
    expect(textos(t)[0]).not.toMatch(/¿Qué producto/);
    expect(preguntas(textos(t)[0]!)).toBe(1);
    expect(textos(t)[0]).toMatch(/¿Cómo prefieres recibir tu pedido[^?]*\?$/);
  });
  it('AFIRMADA: con el nombre pendiente, el paso sale igual detrás y `pide` no cambia (el turno siguiente guarda el nombre)', () => {
    const m = nuevo();
    hablar(m, ANA, mTexto('quiero una billetera'));
    hablar(m, ANA, mToque('entrega:retiro', 'Recojo en tienda'));
    const pide = J(fichaDe(m)['pide']);
    const t = hablar(m, ANA, mTexto('Hacen envios?'));
    expect(textos(t)[0]).toContain(sinSuPregunta(frase('d.envioBoliviaTu')) + '\n\n');
    expect(textos(t)[0]).not.toMatch(/¿Qué producto/);
    expect(textos(t)[0]).toMatch(/nombre/i);
    expect(J(fichaDe(m)['pide'])).toBe(pide);
    hablar(m, ANA, mTexto('Ana Pérez 4412345 71234567'));
    expect(fichaDe(m)['entrega']['nombre']).toBe('Ana Pérez');
  });
  it('AFIRMADA: con una compra en el mismo mensaje (atiende el modelo), el texto del comercio va antepuesto sin su pregunta', () => {
    const m = crear({ modeloDice: modelo('Anoté la billetera.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }] }) as Opciones['modeloDice'] });
    hablar(m, ANA, mTexto('Hola'));
    const t = hablar(m, ANA, mTexto('quiero una billetera, hacen envíos?'));
    expect(t.mensajes).toHaveLength(1);
    expect(textos(t)[0]).toContain(sinSuPregunta(frase('d.envioBoliviaTu')) + '\n\n');
    expect(textos(t)[0]).not.toMatch(/¿Qué producto/);
  });
  it('NEGADA: la oferta de cotizar (del código) no se quita: «¿Cuánto cuesta el envío?» la lleva tras el texto del comercio', () => {
    const m = nuevo();
    hablar(m, ANA, mTexto('Hola'));
    const t = hablar(m, ANA, mTexto('¿Cuánto cuesta el envío?'));
    expect(textos(t)[0]).toContain(sinSuPregunta(frase('d.envioBoliviaTu')) + ' ' + FRASES['d.envioCotizarTu']);
    expect(textos(t)[0]).not.toMatch(/¿Qué producto te interesa\?/);
  });
  it('NEGADA: un texto del comercio que NO termina en pregunta (Argentina) sale entero, igual que antes', () => {
    const m = crear({ catalogo: catalogoOk({ mercado: 'AR', moneda: 'ARS' }, [PIEZA_AR] as never) });
    const t = hablar(m, ARGENTINO, mTexto('¿Realizan envíos?'));
    expect(frase('d.envioArgentinaTu')).not.toMatch(/\?$/);
    expect(textos(t).join('\n')).toContain(frase('d.envioArgentinaTu'));
  });
  it('NEGADA: una pregunta que no es de envíos no recibe el texto del comercio (la regla no toca otros turnos)', () => {
    const m = nuevo();
    hablar(m, ANA, mTexto('Hola'));
    const t = hablar(m, ANA, mTexto('¿Tienen billeteras?'));
    expect(textos(t).join(' ')).not.toContain(sinSuPregunta(frase('d.envioBoliviaTu')));
  });
  it('tanda aparte (21/12/2026): pedido vacío, «¿Cuánto cuesta el envío?» → la oferta de cotizar del código y ninguna pregunta genérica detrás (una sola pregunta)', () => {
    const m = nuevo();
    hablar(m, ANA, mTexto('Hola'));
    const t = hablar(m, ANA, mTexto('¿Cuánto cuesta el envío?'));
    expect(t.mensajes).toHaveLength(1);
    expect(textos(t)[0]).toMatch(/cotiz/i);
    expect(textos(t)[0]).not.toMatch(/¿Qué producto busca/);
    expect(preguntas(textos(t)[0]!)).toBe(1);
  });
});
