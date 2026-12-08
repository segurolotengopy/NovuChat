/**
 * `utAUsted` (core/texto/utilidades-de-texto.js): la tabla cerrada que pasa a «usted» los textos fijos de un comercio que trata de usted.
 * Se prueba NEGANDO: cada entrada nueva convierte con su mayúscula y su tilde; un texto sin palabras de tuteo sale idéntico; y los textos fijos de
 * la agenda mínima (armar-mensajes, uso-extendido, comercio-no-operativo y los respaldos de config-del-negocio) no conservan palabras de tuteo.
 * Cero mensajes por conversación: no se agrega ni se quita un texto, solo se convierte uno ya existente.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RAIZ_REPO, cargarFuente } from './fuente-vm';

const { utAUsted } = cargarFuente<{ utAUsted: (t: unknown) => string }>(['Flujos/src/core/texto/utilidades-de-texto.js'], ['utAUsted']);

// Las palabras de tuteo del caso 23 de la batería (palabras completas; los acentos finales no cuentan como límite en JS, por eso la guarda).
const PROHIBIDAS = /(?<![a-záéíóúñü])(toca|tú|tu|te|tienes|prefieras|prefieres|puedes|escribe|escríbele|dime)(?![a-záéíóúñü])/i;

describe('utAUsted: frases de los textos fijos de agenda', () => {
  const CASOS: [string, string][] = [
    ['Tócale el botón y le escribes directo.', 'Toque el botón para escribirle directo.'],
    ['Para eso te atiende una persona. Tócale el botón y le escribes directo.', 'Para eso le atiende una persona. Toque el botón para escribirle directo.'],
    ['No te entendí bien cuál de tus citas.', 'No entendí bien cuál de sus citas.'],
    ['no te entendí bien', 'no entendí bien'],
    ['Tócale el botón', 'Toque el botón'],
    ['Tócale el botón y espera', 'Toque el botón y espera'],
    ['y tócale el botón', 'y toque el botón'],
    ['Tócale el hombro', 'Tóquele el hombro'],
    ['Respóndeme con un número', 'Respóndame con un número'],
    ['respóndeme ahora', 'respóndame ahora'],
    ['¿Me repites la fecha? Si me repites el nombre', '¿Me repite la fecha? Si me repite el nombre'],
    ['No puedo atenderte por aquí', 'No puedo atenderle por aquí'],
    ['Disculpa, no entendí', 'Disculpe, no entendí'],
    ['Listo. Disculpa, no entendí', 'Listo. Disculpe, no entendí'],
    ['Listo\nDisculpa, no entendí', 'Listo\nDisculpe, no entendí'],
    ['Hola, escribe el nombre y y escribe los datos', 'Hola, escriba el nombre y y escriba los datos'],
    ['Paso 1. Escribe la hora', 'Paso 1. Escriba la hora'],
    ['Te esperamos en el consultorio', 'Le esperamos en el consultorio'],
    ['Si ninguno te sirve', 'Si ninguno le sirve'],
    ['Disculpa que ninguno te sirva', 'Disculpe que ninguno le sirva'],
    ['Te paso con el doctor', 'Le paso con el doctor'],
    ['Te comunico con una persona', 'Le comunico con una persona'],
    ['Para eso te atiende una persona', 'Para eso le atiende una persona'],
    ['Eso te lo responde recepción', 'Eso se lo responde recepción'],
    ['Eso te responde recepción', 'Eso le responde recepción'],
    ['No te entendí del todo', 'No le entendí del todo'],
    ['Te entendí', 'Le entendí'],
    ['puedo ayudarte, orientarte u ofrecerte', 'puedo ayudarle, orientarle u ofrecerle'],
    ['Comunícate con recepción', 'Comuníquese con recepción'],
    ['Escribe el nombre y apellidos', 'Escriba el nombre y apellidos'],
    ['Si son dos, escribe los dos nombres', 'Si son dos, escriba los dos nombres'],
    ['el horario que prefieras', 'el horario que prefiera'],
    ['toca el botón y le escribes directo', 'toque el botón y escríbale directo'],
    ['Si crees que es un error', 'Si cree que es un error'],
    ['Si no ves los botones', 'Si no ve los botones'],
    ['Ves los botones abajo', 'Ve los botones abajo'],
  ];
  for (const [entra, sale] of CASOS) {
    it(`convierte «${entra}»`, () => expect(utAUsted(entra)).toBe(sale));
  }

  it('un texto sin palabras de tuteo sale idéntico (nombres, direcciones, usos de otras palabras)', () => {
    const SIN_TUTEO = [
      'Gracias por su paciencia. Para atenderle mejor, una persona del equipo va a continuar.',
      'Calle Escribe 123, esquina Tecla, zona Sur',
      'Una disculpa sincera de parte del equipo',
      'El cliente escribe un mensaje y el sistema lo recibe',
      'Estamos en la Avenida Los Creyentes; Ves y Cía.',
      'Te Deum Laudamus',
      'Si usted escribe la dirección completa, la ubicamos',
      'El cliente escribe el nombre en el formulario',
      'Cuando escribe la hora, el sistema la valida',
      'Crees Bolivia SRL atiende de lunes a viernes',
      'Una disculpa que llegó tarde. Le pido una disculpa,\nuna disculpa, gracias',
      'Aquí ves los datos',
      'Le pido una disculpa, de parte del equipo',
      'Aceptamos su disculpa, gracias',
      'Respóndame cuando pueda; si me repite el dato, mejor',
    ];
    for (const t of SIN_TUTEO) {
      // «Te Deum» es la única con «te» suelto: no tiene entrada en la tabla y queda como estaba.
      expect(utAUsted(t)).toBe(t);
    }
  });

  it('las conversiones nuevas no cambian las existentes', () => {
    expect(utAUsted('Gracias por tu paciencia. Escríbele directo con el botón.')).toBe('Gracias por su paciencia. Escríbale directo con el botón.');
    expect(utAUsted('Cuéntame qué buscas. Te puedo mostrar. ¿Puedes?')).toBe('Cuénteme qué busca. Le puedo mostrar. ¿Puede?');
  });

  it('los textos fijos de la agenda mínima no conservan palabras de tuteo, salvo la lista explícita de pendientes', () => {
    const base = join(RAIZ_REPO, 'Flujos/clientes/agenda-minima/src/nodos');
    // B4 (08/12/2026): cuatro de estos nodos son variantes declaradas de core (`sin-agente/agenda/`).
    const rutaDe = (f: string): string => (f === 'armar-mensajes' ? join(base, `${f}.js`) : join(RAIZ_REPO, 'Flujos/src/core/sin-agente/agenda', `${f}.js`));
    // Pendientes declarados: no son texto al paciente (es una instrucción al modelo en el prompt del comercio) y la tabla no puede resolverla sin riesgo.
    // Las dos formas literales tal como aparecen en la fuente: con comillas simples dentro de otro literal, o con las comillas escapadas (\").
    const PENDIENTES = [
      'Tutea siempre a quien escribe (tú, te, ti). Nunca uses "usted" y nunca vosees.',
      'Tutea siempre a quien escribe (tú, te, ti). Nunca uses \\"usted\\" y nunca vosees.',
    ];
    const quedan: string[] = [];
    let revisados = 0;
    for (const f of ['armar-mensajes', 'uso-extendido', 'comercio-no-operativo', 'config-del-negocio']) {
      const src = readFileSync(rutaDe(f), 'utf8');
      for (const m of src.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) {
        const lit = m[1] ?? m[2] ?? m[3] ?? '';
        if (!PROHIBIDAS.test(lit)) continue;
        revisados++;
        const sale = utAUsted(lit);
        if (PROHIBIDAS.test(sale) && !PENDIENTES.some((p) => lit.includes(p))) quedan.push(`${f}: ${lit.slice(0, 120)} => ${sale.slice(0, 120)}`);
      }
    }
    expect(revisados).toBeGreaterThan(20);
    expect(quedan).toEqual([]);
  });
});
