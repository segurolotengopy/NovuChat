/**
 * DATOS DE CONFIGURACIÓN en los flujos de venta digital: los JSON ARMADOS con el n8n de mentira; el bloque
 * `datosDeConsola` lo produce la función REAL del servidor. Se escribe negando: apagado, mensajes y prompt no cambian.
 */
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { CAMPOS_DE_CONSOLA, CAMPOS_DE_TEXTO, datosDeConsolaParaElFlujo, huellaDeTexto } from '../../../functions/src/central/asistente/datosDeConsola';
import { IDS_RESPUESTAS } from '../../../functions/src/central/campos-del-asistente';
import { configBase, ejecutar, type Flujo, type J } from '../../lib/flujo';
import * as bermejo from '../../tenants/casa-bermejo/mundo';
import * as walisuma from '../../tenants/walisuma/mundo';

const CONFIG = 'Config del negocio';
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
const codigo = (f: Flujo, n: string): string => String(f.nodes.find((x) => x.name === n)!.parameters['jsCode']);

/** El flujo sin la lectura de Configuración: «Config del negocio» como antes de ella. */
function sinLectura(f: Flujo): Flujo {
  const copia = JSON.parse(JSON.stringify(f)) as Flujo;
  const n = copia.nodes.find((x) => x.name === CONFIG)!;
  const llamada = 'datosDeConsola(base, cuerpo.datosDeConsola)';
  expect(String(n.parameters['jsCode']).split(llamada).length).toBe(2);
  n.parameters['jsCode'] = String(n.parameters['jsCode']).replace(llamada, '{}');
  return copia;
}

const SEMANA = { lun: '10:00-19:00', mar: '10:00-19:00', mie: '10:00-19:00', jue: '10:00-19:00', vie: '10:00-19:00', sab: '10:00-17:00', dom: 'cerrado' };
/** El bloque que entregaría el servidor con los campos de ese negocio encendidos. */
function bloque(negocio: J): J {
  const aprobados = Object.fromEntries(CAMPOS_DE_TEXTO.filter((k) => typeof negocio[k] === 'string').map((k) => [k, huellaDeTexto(String(negocio[k]))]));
  for (const [id, texto] of Object.entries((negocio['mensajes'] ?? {}) as Record<string, string>)) aprobados[id] = huellaDeTexto(texto);
  return datosDeConsolaParaElFlujo({ datosAsistente: { consola: { campos: [...CAMPOS_DE_CONSOLA], soloPrueba: false, aprobados } } }, negocio, null) as J;
}
type Panel = { statusCode: number; body: J };
const conConsola = (panel: Panel, negocio: J): Panel => ({ statusCode: panel.statusCode, body: { ...panel.body, ...bloque(negocio) } });

interface Turno { mensajes: J[]; prompt: string }
interface Comercio { nombre: string; flujo: Flujo; panel: Panel; turnos(flujo: Flujo, panel: Panel, textos: string[], modelo?: string, base?: J): Turno[] }
const comercio = (nombre: string, mod: typeof walisuma | typeof bermejo): Comercio => ({
  nombre, flujo: mod.PRODUCCION, panel: mod.panelOk(),
  turnos(flujo, panel, textos, dice = 'Con gusto.', base) {
    let pedido = '';
    const m = mod.crear({
      flujo, panel, ...(base ? { base } : {}),
      modeloDice: dice === 'cae' ? 'cae' : (ll) => { pedido = JSON.stringify(ll.cuerpo); return mod.modelo(dice); },
    });
    return textos.map((x) => {
      pedido = '';
      const t = mod.hablar(m, mod.ANA, mod.mTexto(x));
      return { mensajes: t.mensajes.map((e) => e.payload as J), prompt: pedido };
    });
  },
});
const BERMEJO = comercio('casa-bermejo', bermejo);
const WALISUMA = comercio('walisuma', walisuma);
const COMERCIOS = [BERMEJO, WALISUMA];

const PREGUNTA = 'quisiera saber algo sobre lo que ofrecen';
const CHARLA = ['hola', PREGUNTA, '¿qué horario tienen?', 'gracias', 'quiero hablar con una persona'];
const TODO = {
  horarios: SEMANA, tratamiento: 'usted', estiloEmojis: 'ninguno',
  mensajeCierre: 'Gracias por su visita.', mensajeErrorTemporal: 'Tuvimos una demora de prueba.',
  mensajeSaludo: 'Hola, soy el asistente de prueba. ¿Qué busca hoy?',
};

/** Las frases que el guion traía escritas antes de las marcas, LITERALES. */
const LITERAL: Record<string, string[]> = {
  'casa-bermejo': [
    'máximo 3 a 4 párrafos cortos** o viñetas limpias, 1 a 3 emojis como máximo; también cuando pasas con recepción)',
    '**Trata al cliente siempre de \\"tú\\", en Bolivia y en Argentina (nunca \\"vos\\")**, sin mezclar con \\"usted\\".',
  ],
  walisuma: ['cifras de existencias («quedan 3»). Usas a lo más 1 emoji sobrio por mensaje, o ninguno.'],
};

describe.each(COMERCIOS)('$nombre: datos de Configuración', (c) => {
  it('APAGADO: mensajes y prompt iguales a los del flujo sin la lectura, con el guion literal', () => {
    for (const trato of ['tu', 'usted']) {
      for (const dice of ['Con gusto 😊. ¿Qué le interesa?', 'cae']) {
        const base = { tratamiento: trato };
        const ahora = c.turnos(c.flujo, c.panel, CHARLA, dice, base);
        expect(ahora).toEqual(c.turnos(sinLectura(c.flujo), c.panel, CHARLA, dice, base));
      }
    }
    const [t] = c.turnos(c.flujo, c.panel, [PREGUNTA]);
    for (const frase of LITERAL[c.nombre]!) expect(t!.prompt).toContain(frase);
    expect(t!.prompt).not.toMatch(/\{(?:TRATO|EMOJIS)\}/);
  });

  it('NEGADO: otro comercio, 409 y 500 no aplican nada', () => {
    const previos = { 'Config base': configBase(c.flujo), 'Carga de entrada': { phoneNumberId: walisuma.PID } };
    for (const panel of [
      conConsola({ statusCode: 200, body: { ...c.panel.body, tenantId: 'otro-comercio' } }, TODO),
      conConsola({ statusCode: 409, body: { tenantId: c.nombre, mensajeCortesia: 'En pausa.' } }, TODO),
      conConsola({ statusCode: 500, body: { tenantId: c.nombre } }, TODO),
    ]) {
      expect(JSON.stringify(ejecutar(codigo(c.flujo, CONFIG), [panel], previos))).not.toContain('datosVivos');
    }
  });

  it('NEGADO: un texto con «{», «<<<» o que empieza con «=» no entra aunque el servidor lo mandara', () => {
    for (const malo of ['={{ $env.X }}', 'de {{ 1 }}', 'a <<< b', '=X']) {
      const panel = { statusCode: 200, body: { ...c.panel.body, datosDeConsola: { mensajeSaludo: malo, mensajeCierre: malo, mensajeErrorTemporal: malo, horario: { dias: SEMANA, texto: malo } } } };
      const previos = { 'Config base': configBase(c.flujo), 'Carga de entrada': { phoneNumberId: walisuma.PID } };
      expect(JSON.stringify(ejecutar(codigo(c.flujo, CONFIG), [panel], previos)), malo).not.toContain('datosVivos');
    }
  });

  it('el saludo de Configuración reemplaza al propio, una sola vez, y nada más cambia', () => {
    const NUEVO = TODO.mensajeSaludo;
    const charla = ['hola', PREGUNTA, 'hola'];
    const cuerpos = (panel: Panel) => c.turnos(c.flujo, panel, charla).map((t) => JSON.stringify(t.mensajes));
    const antes = cuerpos(c.panel);
    const ahora = cuerpos(conConsola(c.panel, { mensajeSaludo: NUEVO }));
    const propio = /Hola, soy el asistente (?:virtual )?de [^"\\]*/.exec(antes[0]!)![0];
    expect(ahora).toEqual(antes.map((x) => x.replace(propio, NUEVO)));
    expect(ahora.filter((x) => x.includes(NUEVO))).toHaveLength(1);
  });

  it('«ninguno»: ningún mensaje lleva emojis y salen los mismos mensajes', () => {
    const charla = [...CHARLA, 'quiero 1 billetera de cuero', 'no quiero más mensajes'];
    const dice = 'Con gusto 😊🎉. ¿Le muestro opciones? ✨';
    const normal = c.turnos(c.flujo, c.panel, charla, dice);
    const sin = c.turnos(c.flujo, conConsola(c.panel, { estiloEmojis: 'ninguno' }), charla, dice);
    expect(JSON.stringify(normal.map((t) => t.mensajes))).toMatch(EMOJI);
    expect(JSON.stringify(sin.map((t) => t.mensajes))).not.toMatch(EMOJI);
    expect(sin.map((t) => t.mensajes.length)).toEqual(normal.map((t) => t.mensajes.length));
  });

  it('«ninguno»: un importe partido con un emoji se revisa como si el emoji no estuviera', () => {
    const panel = conConsola(c.panel, { estiloEmojis: 'ninguno' });
    for (const dice of ['$💵 50', 'USD 💵 50', '$🇧🇴 50', 'US🇧🇴D 50', '$🏴\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F} 50', '$👍🏽 50', '$\u200D 50'].map((x) => `Con gusto, cuesta ${x}.`)) {
      const [t] = c.turnos(c.flujo, panel, [PREGUNTA], dice);
      const [limpio] = c.turnos(c.flujo, panel, [PREGUNTA], dice.replace(/ ?(💵|🇧🇴|🏴[\u{E0020}-\u{E007F}]+|👍🏽|\u200D)/u, ''));
      expect(t!.mensajes, dice).toEqual(limpio!.mensajes);
      if (c.nombre === 'casa-bermejo') expect(JSON.stringify(t!.mensajes), dice).not.toMatch(/(\$|USD) ?50/);
    }
  });

  it('«ninguno»: un mensaje hecho solo de emojis no queda vacío', () => {
    const { vdSinEmojis } = vm.runInNewContext(`${fuente('modulos/venta-digital/voz-del-guion.js')};({ vdSinEmojis });`) as { vdSinEmojis: (m: unknown, b: J) => unknown };
    expect(JSON.stringify(vdSinEmojis(['👍', 'Listo 👍'], { emojisDeConsola: 'ninguno' }))).toBe('["👍","Listo"]');
  });

  it('el error temporal reemplaza solo la introducción: el aviso y el botón siguen', () => {
    const texto = 'Tuvimos una demora de prueba.';
    const charla = [PREGUNTA];
    const [normal] = c.turnos(c.flujo, c.panel, charla, 'cae');
    const [t] = c.turnos(c.flujo, conConsola(c.panel, { mensajeErrorTemporal: texto }), charla, 'cae');
    const antes = JSON.stringify(normal!.mensajes);
    const despues = JSON.stringify(t!.mensajes);
    expect(despues).toContain(texto);
    expect(t!.mensajes.length).toBe(normal!.mensajes.length);
    const intro = String((JSON.parse(String(configBase(c.flujo)['derivacionIntros'])) as J)['modelo_caido']);
    expect(antes).toContain(intro);
    expect(despues).toBe(antes.replace(intro, texto));
  });
});

describe.each(COMERCIOS)('$nombre: respuestas fijas de Configuración', (c) => {
  const NUEVAS = Object.fromEntries(IDS_RESPUESTAS.map((id) => [id, `Respuesta de prueba ${id}.`]));
  const vivos = (mensajes: J) => {
    const previos = { 'Config base': configBase(c.flujo), 'Carga de entrada': { phoneNumberId: walisuma.PID } };
    return (ejecutar(codigo(c.flujo, CONFIG), [conConsola(c.panel, { mensajes })], previos)[0]!['datosVivos'] ?? {}) as J;
  };
  const objeto = (v: unknown) => JSON.parse(String(v)) as J;

  it('cada una reemplaza la suya en la base y ninguna otra', () => {
    const base = configBase(c.flujo);
    const v = vivos(NUEVAS);
    const cambiadas = ['textos', 'derivacionIntros'].flatMap((k) => Object.entries(objeto(v[k])).filter(([id, x]) => objeto(base[k])[id] !== x).map(([, x]) => String(x)));
    expect(cambiadas.sort()).toEqual(Object.values(NUEVAS).sort());
    expect(Object.keys(vivos({ imagen: 'Solo esta.' }))).toEqual(['textos']);
  });
  it('al pedir una persona sale el texto del comercio, con el mismo aviso y botón', () => {
    const charla = ['hola', 'quiero hablar con una persona'];
    const antes = JSON.stringify(c.turnos(c.flujo, c.panel, charla).map((t) => t.mensajes));
    const ahora = JSON.stringify(c.turnos(c.flujo, conConsola(c.panel, { mensajes: NUEVAS }), charla).map((t) => t.mensajes));
    const propio = String(objeto(configBase(c.flujo)['derivacionIntros'])['quiere_hablar']);
    expect(antes).toContain(propio);
    expect(ahora).toBe(antes.replace(propio, NUEVAS['hablarConPersona']!));
  });
});

describe('casa-bermejo: despedida, trato, emojis y horario de Configuración', () => {
  it('la despedida sale con el texto del comercio', () => {
    const texto = 'Gracias por su visita.';
    const t = BERMEJO.turnos(BERMEJO.flujo, conConsola(BERMEJO.panel, { mensajeCierre: texto }), ['hola', 'gracias']);
    expect(JSON.stringify(t[1]!.mensajes)).toContain(texto);
  });
  it('el trato y los emojis elegidos cambian la frase del guion', () => {
    const [t] = BERMEJO.turnos(BERMEJO.flujo, conConsola(BERMEJO.panel, { tratamiento: 'usted', estiloEmojis: 'muchos' }), [PREGUNTA]);
    expect(t!.prompt).toContain('Trata al cliente siempre de \\"usted\\"');
    expect(t!.prompt).not.toContain('siempre de \\"tú\\"');
    expect(t!.prompt).toContain('3 emojis como máximo');
  });
  it('el horario de Configuración llega al guion', () => {
    const [t] = BERMEJO.turnos(BERMEJO.flujo, conConsola(BERMEJO.panel, { horarios: SEMANA }), [PREGUNTA]);
    expect(t!.prompt).toContain('lunes a viernes');
  });
});

describe('walisuma: despedida solo de Configuración, sin trato; «fuera de horario» del mismo dato', () => {
  const CIERRE = 'Chao de prueba.';
  const conCierre = conConsola(WALISUMA.panel, { mensajeCierre: CIERRE });
  const dice = (panel: Panel, textos: string[]) => WALISUMA.turnos(WALISUMA.flujo, panel, textos);
  it('NEGADO: el tratamiento no cambia nada', () => {
    expect(dice(conConsola(WALISUMA.panel, { tratamiento: 'tu' }), CHARLA)).toEqual(dice(WALISUMA.panel, CHARLA));
  });
  it('un «gracias» suelto con la charla empezada recibe solo ese texto, sin modelo', () => {
    for (const x of ['gracias', 'Muchas gracias!', 'ok, gracias por la ayuda']) {
      const t = dice(conCierre, ['hola', x])[1]!;
      expect(t.mensajes, x).toHaveLength(1);
      expect(JSON.stringify(t.mensajes[0]), x).toContain(`"body":"${CIERRE}"`);
      expect(t.prompt, x).toBe('');
    }
  });
  it('NEGADO: primer mensaje, «gracias» con otra cosa o pedido en curso siguen como siempre', () => {
    for (const charla of [['gracias'], ['hola', 'gracias, ¿tienen billeteras?'], ['hola', 'no gracias'], ['hola', 'quiero hablar con una persona']]) {
      expect(dice(conCierre, charla), charla.join(' / ')).toEqual(dice(WALISUMA.panel, charla));
    }
  });
  it.each([['pendiente', { pendiente: true, monto: 45 }], ['en revisión', { enRevision: true }], ['recién vencido', { vencidoHaceMin: 5 }]])('NEGADO: con un cobro %s, «gracias» no se despide', (_que, estado) => {
    const con = (panel: Panel): Panel => ({ ...panel, body: { ...panel.body, cobro: { ...(panel.body['cobro'] as J), pendiente: false, ...estado } } });
    expect(dice(con(conCierre), ['hola', 'gracias'])).toEqual(dice(con(WALISUMA.panel), ['hola', 'gracias']));
  });
  it('NEGADO: con un pedido en el carrito, «gracias» no se despide', () => {
    const correr = (panel: Panel) => {
      const m = walisuma.crear({ flujo: WALISUMA.flujo, panel, modeloDice: () => walisuma.modelo('Perfecto.', { lineas: [{ id: String(walisuma.CATALOGO[0]!['id']), cantidad: 1 }] }) });
      const salen = ['hola', 'quiero esa pieza', 'gracias'].map((x) => walisuma.hablar(m, walisuma.ANA, walisuma.mTexto(x)).mensajes.map((e) => e.payload));
      expect(JSON.stringify(m)).toContain('"cantidad":1');
      return salen;
    };
    expect(correr(conCierre)).toEqual(correr(WALISUMA.panel));
  });
  it('el texto y el horario de las tiendas salen de Configuración', () => {
    const previos = { 'Config base': configBase(WALISUMA.flujo), 'Carga de entrada': { phoneNumberId: walisuma.PID } };
    const r = ejecutar(codigo(WALISUMA.flujo, CONFIG), [conConsola(WALISUMA.panel, { horarios: SEMANA })], previos)[0]!;
    const vivos = r['datosVivos'] as J;
    const texto = String(vivos['horarioTiendas']);
    expect(texto).toContain('lunes a viernes');
    expect(texto).toMatch(/; sábado en Santa Cruz, hasta las 15:00$/);
    expect((JSON.parse(String(vivos['textos'])) as J)['fueraDeHorario']).toContain(texto);
  });
});

// ------------------------------------------------------------------ el reloj
const fuente = (r: string) => readFileSync(new URL(`../../../../Flujos/src/${r}`, import.meta.url), 'utf8');
const { datosDeConsola, pvFueraDeHorario } = vm.runInNewContext(
  `const cbEsObjeto = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
   const cbLinea = (v, n) => String(v).slice(0, n);
   ${fuente('core/datos/datos-de-consola.js')}\n${fuente('modulos/pedidos/envio.js')}\n;({ datosDeConsola, pvFueraDeHorario });`,
) as { datosDeConsola: (b: J, x: unknown) => J; pvFueraDeHorario: (ms: number, b: J, tienda?: string) => boolean };

const BASE: J = { horarioDias: '1,2,3,4,5,6', horarioApertura: '10:00', horarioCierre: '19:00', horarioCierresPorTienda: '6:LaPaz:17:00,6:SantaCruz:15:00',
  tiendas: { ciudades: [{ nombre: 'La Paz', clave: 'LaPaz' }, { nombre: 'Santa Cruz', clave: 'SantaCruz' }] } };
const DIAS = ['dom', 'lun', 'mar', 'mie', 'jue', 'vie', 'sab'];
/** La hora de La Paz de la semana del 04/10/2026 (domingo). */
const enLaPaz = (dia: string, h: number, m = 0): number => Date.UTC(2026, 9, 4 + DIAS.indexOf(dia), h + 4, m);
const con = (horarios: J): J => ({ ...BASE, ...datosDeConsola(BASE, (bloque({ horarios })['datosDeConsola'])) });

describe('el horario de Configuración en el reloj', () => {
  it('turno partido y domingo cerrado', () => {
    const b = con({ ...SEMANA, lun: '09:00-13:00,14:00-19:00' });
    expect(pvFueraDeHorario(enLaPaz('lun', 12, 59), b)).toBe(false);
    expect(pvFueraDeHorario(enLaPaz('lun', 13), b)).toBe(true);
    expect(pvFueraDeHorario(enLaPaz('lun', 14), b)).toBe(false);
    expect(pvFueraDeHorario(enLaPaz('dom', 11), b)).toBe(true);
  });
  it('el sábado que coincide con el cierre más tardío conserva el cierre por tienda', () => {
    const b = con(SEMANA);
    expect(b['horarioCierresPorTienda']).toBe('6:LaPaz:17:00,6:SantaCruz:15:00');
    expect(pvFueraDeHorario(enLaPaz('sab', 15, 30), b, 'SantaCruz')).toBe(true);
    expect(pvFueraDeHorario(enLaPaz('sab', 15, 30), b, 'LaPaz')).toBe(false);
  });
  it.each([
    ['10:00-13:00,15:00-17:00', [[12, 59, false], [14, 0, true], [15, 15, true], [16, 45, true]], true],
    ['10:00-13:00,14:00-17:00', [[14, 30, false], [15, 0, true]], true],
    ['16:00-17:00', [[16, 30, false], [15, 30, true]], false],
  ] as [string, [number, number, boolean][], boolean][])('sábado partido %s: el reloj de la tienda que cierra antes dice lo mismo que el texto', (sab, horas, nombra) => {
    const b = con({ ...SEMANA, sab });
    for (const [h, m, fuera] of horas) expect(pvFueraDeHorario(enLaPaz('sab', h, m), b, 'SantaCruz'), `${h}:${m}`).toBe(fuera);
    expect(pvFueraDeHorario(enLaPaz('sab', 16, 45), b, 'LaPaz')).toBe(false);
    expect(String(b['horarioTiendas']).includes('Santa Cruz')).toBe(nombra);
  });
  it('el sábado cambiado a 19:00 vale para todas las tiendas', () => {
    const b = con({ ...SEMANA, sab: '10:00-19:00' });
    expect(b['horarioCierresPorTienda']).toBe('');
    expect(pvFueraDeHorario(enLaPaz('sab', 15, 30), b, 'SantaCruz')).toBe(false);
    expect(b['horarioTiendas']).not.toContain('Santa Cruz');
  });
  it('NEGADO: un cierre por tienda que el texto no puede nombrar, o un horario demasiado largo, no entra', () => {
    const bloqueDe = (texto: string) => ({ horario: { dias: SEMANA, texto } });
    expect(datosDeConsola({ ...BASE, tiendas: {} }, bloqueDe('lunes a viernes'))).toEqual({});
    const largo = 'x'.repeat(200);
    expect(String(datosDeConsola(BASE, bloqueDe(largo))['horarioTiendas'])).toMatch(/hasta las 15:00$/);
    expect(datosDeConsola({ ...BASE, tiendas: { ciudades: [{ nombre: 'N'.repeat(90), clave: 'SantaCruz' }] } }, bloqueDe(largo))).toEqual({});
  });
  it('NEGADO: seis días o un día ilegible no cambian el reloj', () => {
    for (const malo of [{ lun: '10:00-19:00' }, { ...SEMANA, lun: 'por la mañana' }]) {
      expect(datosDeConsola(BASE, { horario: { dias: malo, texto: 'x' } })).toEqual({});
    }
    expect(pvFueraDeHorario(enLaPaz('sab', 16), BASE, 'SantaCruz')).toBe(true);
  });
});

// ------------------------------------------------------------------ con el guion llegando de la base (datos en vivo encendidos)
describe.each(COMERCIOS)('$nombre: guion en vivo y datos de Configuración', (c) => {
  const base = () => configBase(c.flujo);
  const voz = () => JSON.parse(String(base()['vozDeConsola'])) as { trato?: Record<string, string>; emojis: Record<string, string> };
  const claves = () => (c.nombre === 'casa-bermejo' ? ['promptVoz', 'promptVozB'] : ['promptVoz']);
  /** El guion como está hoy en la base: con las frases literales y sin marcas. */
  const literal = (): Record<string, string[]> => Object.fromEntries(claves().map((k) => [k, (JSON.parse(String(base()[k])) as string[])
    .map((l) => l.split('{TRATO}').join(voz().trato?.['base'] ?? '{TRATO}').split('{EMOJIS}').join(voz().emojis['base']!))]));
  const conVivo = (panel: Panel, vivas: J): Panel => ({ statusCode: panel.statusCode, body: { ...panel.body, datosDelAsistente: { version: 3, estado: 'vigente', claves: vivas } } });
  const veces = (texto: string, parte: string) => texto.split(parte).length - 1;
  const ELEGIDO = { tratamiento: 'usted', estiloEmojis: 'muchos' };

  it('APAGADO: con el guion literal en vivo, el prompt es el de hoy', () => {
    for (const frase of LITERAL[c.nombre]!) expect(JSON.stringify(Object.values(literal()))).toContain(frase);
    const [vivo] = c.turnos(c.flujo, conVivo(c.panel, literal()), [PREGUNTA]);
    const [hoy] = c.turnos(c.flujo, c.panel, [PREGUNTA]);
    expect(vivo!.prompt).toBe(hoy!.prompt);
  });

  it('ENCENDIDO: sin marca en el guion vivo no hay reemplazo ni frases repetidas', () => {
    const [apagado] = c.turnos(c.flujo, conVivo(c.panel, literal()), [PREGUNTA]);
    const [t] = c.turnos(c.flujo, conConsola(conVivo(c.panel, literal()), ELEGIDO), [PREGUNTA]);
    for (const frase of LITERAL[c.nombre]!) expect([frase, veces(t!.prompt, frase)]).toEqual([frase, veces(c.turnos(c.flujo, c.panel, [PREGUNTA])[0]!.prompt, frase)]);
    expect(t!.prompt).toBe(apagado!.prompt);
    expect(t!.mensajes.length).toBe(apagado!.mensajes.length);
  });

  it('con marcas en el guion vivo, el reemplazo ocurre sobre el texto de la base', () => {
    const vivas = literal();
    vivas['promptVoz'] = [...vivas['promptVoz']!, 'LINEA VIVA [{EMOJIS}]'];
    const [apagado] = c.turnos(c.flujo, conVivo(c.panel, vivas), [PREGUNTA]);
    expect(apagado!.prompt).toContain(`LINEA VIVA [${voz().emojis['base']!.split('"').join('\\"')}]`);
    const [t] = c.turnos(c.flujo, conConsola(conVivo(c.panel, vivas), ELEGIDO), [PREGUNTA]);
    expect(t!.prompt).toContain(`LINEA VIVA [${voz().emojis['muchos']}]`);
    expect(t!.prompt).not.toContain('{EMOJIS}');
  });
});

describe('el saludo de Configuración con el nombre del cliente (Casa Bermejo)', () => {
  const { vdSaludo } = vm.runInNewContext(`${fuente('modulos/venta-digital/voz-del-guion.js')};({ vdSaludo });`) as { vdSaludo: (p: string, b: J, n?: string, c?: string) => string };
  const conNombre = '¡Hola, Ana! Soy el asistente virtual de X.';
  const base = { saludoDeConsola: '¡Hola! soy el asistente de prueba.' };

  it('conserva el nombre y lo que el propio agrega detrás', () => {
    expect(vdSaludo(conNombre, base, 'Ana', conNombre)).toBe('¡Hola, Ana! Soy el asistente de prueba.');
    expect(vdSaludo(`${conNombre} Qué gusto saludarte desde Salta.`, base, 'Ana', conNombre)).toBe('¡Hola, Ana! Soy el asistente de prueba. Qué gusto saludarte desde Salta.');
  });
  it('NEGADO: sin la señal, o con un propio de otra forma, sale el propio', () => {
    for (const b of [{}, { saludoDeConsola: '' }, { saludoDeConsola: 1 }]) expect(vdSaludo('Propio', b, 'Ana', conNombre)).toBe('Propio');
    expect(vdSaludo('Propio', base, 'Ana', conNombre)).toBe('Propio');
  });
  it('NEGADO: «Holanda» no es un saludo', () => {
    expect(vdSaludo(conNombre, { saludoDeConsola: 'Holanda Muebles: soy su asistente.' }, 'Ana', conNombre)).toBe('¡Hola, Ana! Holanda Muebles: soy su asistente.');
  });
  it('también abre la bienvenida del código, cuando el modelo no aporta texto', () => {
    const dice = (panel: Panel) => JSON.stringify(BERMEJO.turnos(BERMEJO.flujo, panel, ['Hola'], '', { enlaceCatalogo: 'https://tienda.ejemplo.test/catalogo' })[0]!.mensajes);
    expect(dice(BERMEJO.panel)).toContain('soy tu asistente virtual');
    const con = dice(conConsola(BERMEJO.panel, { mensajeSaludo: TODO.mensajeSaludo }));
    expect(con).toContain(TODO.mensajeSaludo);
    expect(con).not.toContain('soy tu asistente virtual');
  });
  it('en la conversación', () => {
    const dice = (panel: Panel) => JSON.stringify(BERMEJO.turnos(BERMEJO.flujo, panel, ['Hola, soy Oscar'])[0]!.mensajes);
    expect(dice(BERMEJO.panel)).toContain('¡Hola, Oscar!');
    expect(dice(conConsola(BERMEJO.panel, { mensajeSaludo: TODO.mensajeSaludo }))).toContain('¡Hola, Oscar! Soy el asistente de prueba. ¿Qué busca hoy?');
  });
});
