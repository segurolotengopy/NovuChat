/**
 * DATOS DE CONFIGURACIÓN EN CADA TURNO (`central/asistente/datosDeConsola.ts`), sin emulador. Se escribe negando.
 */
import { describe, expect, it } from 'vitest';
import {
  CAMPOS_DE_CONSOLA, TOPE_TEXTO_HORARIO, datosDeConsolaParaElFlujo,
} from '../../functions/src/central/asistente/datosDeConsola.ts';

const DE_PRUEBA = '59170000001';
const CLIENTE = '59170000002';
const HORARIOS = {
  lun: '10:00-19:00', mar: '10:00-19:00', mie: '10:00-19:00', jue: '10:00-19:00', vie: '10:00-19:00',
  sab: '10:00-13:00,14:00-17:00', dom: 'Cerrado',
};
const NEGOCIO = {
  horarios: HORARIOS, tratamiento: 'usted', estiloEmojis: 'ninguno',
  mensajeCierre: '  Gracias por escribirnos.  ', mensajeErrorTemporal: 'Tuvimos un inconveniente.',
};
const ficha = (campos: unknown = [...CAMPOS_DE_CONSOLA], extra: Record<string, unknown> = {}) =>
  ({ datosAsistente: { consola: { campos, ...extra }, telefonosDePrueba: [DE_PRUEBA] } });
const datos = (negocio: Record<string, unknown>, f: Record<string, unknown> = ficha(), telefono: string | null = CLIENTE) =>
  datosDeConsolaParaElFlujo(f, negocio, telefono);

describe('apagado: `{}`', () => {
  it('sin interruptor, mal formado, vacío o con campos desconocidos', () => {
    for (const f of [
      {}, { datosAsistente: null }, { datosAsistente: { activo: true, vigente: 1 } }, { datosAsistente: { consola: null } },
      ficha([]), ficha('horario'), ficha(['nombreNegocio']),
    ]) expect(datos(NEGOCIO, f), JSON.stringify(f)).toEqual({});
  });

  it('nunca lanza', () => {
    expect(datosDeConsolaParaElFlujo(ficha(), null as unknown as Record<string, unknown>, null)).toEqual({});
  });
});

describe('encendido', () => {
  it('cada campo encendido viaja solo, y todos juntos', () => {
    const esperado = {
      horario: {
        dias: { ...HORARIOS, dom: 'cerrado' },
        texto: expect.stringContaining('lunes a viernes, de 10:00 a 19:00') as unknown,
      },
      tratamiento: 'usted', emojis: 'ninguno',
      mensajeCierre: 'Gracias por escribirnos.', mensajeErrorTemporal: 'Tuvimos un inconveniente.',
    };
    const clave = (c: string) => (c === 'estiloEmojis' ? 'emojis' : c) as keyof typeof esperado;
    for (const campo of CAMPOS_DE_CONSOLA) {
      expect(datos(NEGOCIO, ficha([campo])), campo).toEqual({ datosDeConsola: { [clave(campo)]: esperado[clave(campo)] } });
    }
    expect(datos(NEGOCIO)).toEqual({ datosDeConsola: esperado });
  });

  it('NEGADO: un mensaje con una expresión, una marca o un carácter oculto no viaja', () => {
    for (const x of ['={{ $env.X }}', '=Hola', 'Hola {{ 1 }}', '[AGENTE] Hola', '<<<Hola>>>', 'Hola\u202Eaicarg', 'Hola\u3164a todos']) {
      expect(datos({ mensajeCierre: x }), JSON.stringify(x)).toEqual({});
    }
    expect(datos({ mensajeCierre: '¡Gracias! 😊\nVuelva pronto.' })).toEqual({ datosDeConsola: { mensajeCierre: '¡Gracias! 😊\nVuelva pronto.' } });
  });

  it('`texto` dice lo mismo que `dias` aunque el turno partido esté escrito con espacios', () => {
    const lun = '09:00 - 12:00, 14:00 - 18:00, 19:00 - 22:00';
    const h = datos({ horarios: { ...HORARIOS, lun } }, ficha(['horario'])).datosDeConsola?.horario;
    expect(h?.dias['lun']).toBe('09:00-12:00,14:00-18:00,19:00-22:00');
    expect(h?.texto).toContain('22:00');
    expect(h?.texto).toBe(datos({ horarios: { ...HORARIOS, lun: lun.replace(/ /g, '') } }, ficha(['horario'])).datosDeConsola?.horario?.texto);
  });

  it('NEGADO: lo que no está escrito no se completa con `tu` ni `pocos`', () => {
    expect(datos({})).toEqual({});
  });

  it('NEGADO: `vos`, `neutro` y un nivel de emojis desconocido no viajan', () => {
    for (const tratamiento of ['vos', 'neutro', 'USTED', 1]) expect(datos({ tratamiento }), String(tratamiento)).toEqual({});
    expect(datos({ estiloEmojis: 'varios' })).toEqual({});
  });

  it.each([
    ['seis días', (({ dom: _dom, ...resto }) => resto)(HORARIOS)],
    ['un día vacío', { ...HORARIOS, lun: '' }],
    ['un día ilegible', { ...HORARIOS, lun: '9 a 5' }],
    ['un tramo ilegible entre dos', { ...HORARIOS, lun: '09:00-12:00,tarde' }],
    ['un rango al revés', { ...HORARIOS, lun: '19:00-10:00' }],
    ['un día que no es texto', { ...HORARIOS, lun: 9 }],
  ])('NEGADO: horario con %s', (_que, horarios) => {
    expect(datos({ horarios })).toEqual({});
  });

  it('NEGADO: un horario cuyo texto pasa del tope no viaja entero ni cortado', () => {
    const largo = Object.fromEntries(Object.keys(HORARIOS).map((d, i) => [d, `08:0${i}-12:00,14:00-18:0${i}`]));
    expect(TOPE_TEXTO_HORARIO).toBe(200);
    expect(datos({ horarios: largo })).toEqual({});
  });

  it.each([
    ['pago', 'Su pago fue acreditado.'],
    ['promesa', 'Le avisaremos pronto.'],
    ['URL', 'Visite tienda-falsa.com'],
    ['negativa de IA', 'No soy un bot.'],
  ])('NEGADO: un mensaje con %s no viaja', (_que, texto) => {
    for (const campo of ['mensajeCierre', 'mensajeErrorTemporal']) expect(datos({ [campo]: texto }), campo).toEqual({});
  });
});

describe('soloPrueba', () => {
  it('NEGADO: fuera de la lista o sin teléfono no viaja; con un valor raro, tampoco', () => {
    for (const soloPrueba of [true, 'false', 0, null]) {
      const f = ficha(undefined, { soloPrueba });
      expect(datos(NEGOCIO, f, CLIENTE), String(soloPrueba)).toEqual({});
      expect(datos(NEGOCIO, f, null), String(soloPrueba)).toEqual({});
    }
  });

  it('el teléfono de prueba los recibe; con `false`, cualquiera', () => {
    expect(datos(NEGOCIO, ficha(['tratamiento'], { soloPrueba: true }), DE_PRUEBA)).toEqual({ datosDeConsola: { tratamiento: 'usted' } });
    expect(datos(NEGOCIO, ficha(['tratamiento'], { soloPrueba: false }))).toEqual({ datosDeConsola: { tratamiento: 'usted' } });
  });
});
