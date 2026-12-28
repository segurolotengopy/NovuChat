/**
 * DATOS EN VIVO en los flujos de venta digital y de consulta: los JSON ARMADOS de los tres comercios que usan
 * `core/sin-agente/venta-digital/config-del-negocio.js`, con el n8n de mentira. El panel es un doble.
 * Se escribe negando: sin `datosDelAsistente` la conducta es la de antes; lo que no está en la lista no cambia nada.
 */
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { configBase, ejecutar, type Flujo, type J } from '../../lib/flujo';
import * as bermejo from '../../tenants/casa-bermejo/mundo';
import * as shady from '../../tenants/shady-curi/mundo';
import * as walisuma from '../../tenants/walisuma/mundo';

const CONFIG = 'Config del negocio';
const codigo = (f: Flujo, n: string): string => String(f.nodes.find((x) => x.name === n)!.parameters['jsCode']);

/** El flujo como era antes de la vía en vivo: sin la mezcla en «Config del negocio» y sin la superposición en `cnPrimero`. */
function antes(f: Flujo): Flujo {
  const copia = JSON.parse(JSON.stringify(f)) as Flujo;
  let mezclas = 0;
  for (const n of copia.nodes) {
    let js = n.parameters['jsCode'];
    if (typeof js !== 'string') continue;
    js = js.replace("return nombre === 'Config base' && json ? cnConVivos(json) : json;", 'return json;');
    if (n.name === CONFIG) {
      const llamada = 'datosEnVivo(incrustada, cuerpo, claves)';
      mezclas = js.split(llamada).length - 1;
      js = js.replace(llamada, 'incrustada');
    }
    n.parameters['jsCode'] = js;
  }
  expect(mezclas).toBe(1);
  return copia;
}

const conVivos = (panel: { statusCode: number; body: J }, claves: J) => ({
  statusCode: panel.statusCode, body: { ...panel.body, datosDelAsistente: { version: 3, estado: 'vigente', claves } },
});
const sinNombre = (panel: { statusCode: number; body: J }) => ({ statusCode: panel.statusCode, body: { ...panel.body, datosDelNegocio: {} } });

interface Turno { mensajes: string; modelo: string; config: J }
interface Comercio {
  nombre: string;
  flujo: Flujo;
  panel: { statusCode: number; body: J };
  base: Record<string, unknown>;
  turnos(flujo: Flujo, panel: { statusCode: number; body: J }, textos: string[]): Turno[];
}
const resumen = (mensajes: { payload: J }[], modelo: unknown, config: J[] | undefined): Turno => ({
  mensajes: JSON.stringify(mensajes.map((e) => e.payload)), modelo: JSON.stringify(modelo ?? null), config: config?.[0] ?? {},
});

const COMERCIOS: Comercio[] = [
  {
    nombre: 'walisuma', flujo: walisuma.PRODUCCION, panel: walisuma.panelOk(), base: configBase(walisuma.PRODUCCION),
    turnos(flujo, panel, textos) {
      let pedido: unknown;
      const m = walisuma.crear({ flujo, panel, modeloDice: (ll) => { pedido = ll.cuerpo; return walisuma.modelo('Con gusto.'); } });
      return textos.map((x) => {
        pedido = undefined;
        const t = walisuma.hablar(m, walisuma.ANA, walisuma.mTexto(x));
        return resumen(t.mensajes, pedido, t.porNodo[CONFIG]);
      });
    },
  },
  {
    nombre: 'casa-bermejo', flujo: bermejo.PRODUCCION, panel: bermejo.panelOk(), base: configBase(bermejo.PRODUCCION),
    turnos(flujo, panel, textos) {
      let pedido: unknown;
      const m = bermejo.crear({ flujo, panel, modeloDice: (ll) => { pedido = ll.cuerpo; return bermejo.modelo('Con gusto.'); } });
      return textos.map((x) => {
        pedido = undefined;
        const t = bermejo.hablar(m, bermejo.ANA, bermejo.mTexto(x));
        return resumen(t.mensajes, pedido, t.porNodo[CONFIG]);
      });
    },
  },
  {
    nombre: 'shady-curi', flujo: shady.PRODUCCION, base: configBase(shady.PRODUCCION),
    panel: { statusCode: 200, body: { tenantId: 'shady-curi', estadoComercio: 'activo', datosDelNegocio: { nombreNegocio: 'Tienda de prueba' }, operacion: { numeroRecepcion: shady.SHADY, prefijosPermitidos: ['591'] }, atencion: { estado: 'normal' } } },
    turnos(flujo, panel, textos) {
      const b = shady.crear({ flujo, panel });
      return textos.map((x) => {
        const n = b.pedidos.length;
        const t = b.hablar(x);
        return resumen(t.mensajes, b.pedidos.slice(n), t.porNodo[CONFIG]);
      });
    },
  },
];

const PREGUNTA = 'quisiera saber algo sobre lo que ofrecen';
const CHARLA = ['hola', PREGUNTA, '¿dónde queda la tienda de La Paz?', '¿tienen precio?', 'quiero hablar con una persona'];
const guion = (c: Comercio, clave: string): string[] => JSON.parse(String(c.base[clave])) as string[];
/** El mismo valor con cada texto y número distinto: si entrara, se notaría. */
const distinto = (v: unknown): unknown => {
  if (typeof v === 'string') {
    if (/^\s*[[{]/.test(v)) { try { return distinto(JSON.parse(v)); } catch { /* texto */ } }
    return `${v} CAMBIADO`;
  }
  if (typeof v === 'number') return v + 1;
  if (typeof v === 'boolean') return !v;
  if (Array.isArray(v)) return v.map(distinto);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, distinto(x)]));
  return v;
};

describe.each(COMERCIOS)('$nombre: datos en vivo', (c) => {
  const VIVA = 'LINEA VIVA DE PRUEBA para el guion.';

  it.each([
    ['200', () => c.panel], ['409', () => ({ statusCode: 409, body: { mensajeCortesia: 'En pausa.' } })], ['500', () => ({ statusCode: 500, body: {} })],
  ])('sin datosDelAsistente, «Config del negocio» responde como antes (%s)', (_n, panel) => {
    const previos = { 'Config base': c.base, 'Carga de entrada': { phoneNumberId: walisuma.PID } };
    const correr = (f: Flujo) => JSON.stringify(ejecutar(codigo(f, CONFIG), [panel()], previos));
    expect(correr(c.flujo)).toBe(correr(antes(c.flujo)));
    expect(correr(c.flujo)).not.toContain('datosVivos');
  });

  it('sin datosDelAsistente, la conversación entera es la de antes', () => {
    expect(c.turnos(c.flujo, c.panel, CHARLA)).toEqual(c.turnos(antes(c.flujo), c.panel, CHARLA));
  });

  it('el guion vivo llega al cuerpo del modelo, con sus líneas vacías', () => {
    const vivo = [...guion(c, 'promptVoz'), VIVA];
    const [normal] = c.turnos(c.flujo, c.panel, [PREGUNTA]);
    const [t] = c.turnos(c.flujo, conVivos(c.panel, { promptVoz: vivo }), [PREGUNTA]);
    expect(normal!.modelo).not.toContain(VIVA);
    expect(t!.modelo).toContain(VIVA);
    expect(Object.keys(t!.config['datosVivos'] as J)).toEqual(['promptVoz']);
    expect(JSON.parse(String((t!.config['datosVivos'] as J)['promptVoz']))).toEqual(vivo);
  });

  it('el nombre de la consola gana al vivo; sin él, rige el vivo', () => {
    const claves = { nombreNegocio: 'Nombre Vivo' };
    const [con] = c.turnos(c.flujo, conVivos(c.panel, claves), [PREGUNTA]);
    expect(con!.config['nombreNegocio']).toBe('Tienda de prueba');
    expect(con!.modelo + con!.mensajes).not.toContain('Nombre Vivo');
    const [sin] = c.turnos(c.flujo, conVivos(sinNombre(c.panel), claves), [PREGUNTA]);
    expect(sin!.config['nombreNegocio']).toBe('Nombre Vivo');
  });

  it('NEGADO: cobro, precios, alias, catálogo, redacción, frases, textos y modelo vivos no cambian nada', () => {
    const claves = Object.fromEntries([
      'cobroReal', 'cobroSimulado', 'cobroPorAliasAr', 'envioGratisDesdeBs', 'costoDeEntrega', 'catalogo', 'catalogoUrl', 'enlaceCatalogo', 'captionQr', 'rotuloDemo',
      'qrMediaId', 'redaccion', 'frases', 'frasesSalida', 'textos', 'modelo', 'opcionesComunes', 'modosDeEntrega', 'palabrasNoNombre', 'numeroRecepcion', 'contactoAviso', 'telefonosDePrueba',
    ].map((k) => [k, k in c.base ? distinto(c.base[k]) : 'CAMBIADO']));
    const charla = [...CHARLA, 'quiero pagar'];
    expect(c.turnos(c.flujo, conVivos(c.panel, claves), charla)).toEqual(c.turnos(c.flujo, c.panel, charla));
  });

  it('NEGADO: los datos vivos de un 409 no se usan', () => {
    const suspendido = { statusCode: 409, body: { tenantId: 't', mensajeCortesia: 'En pausa.' } };
    const claves = { promptVoz: [...guion(c, 'promptVoz'), VIVA], nombreNegocio: 'Nombre Vivo' };
    const [normal] = c.turnos(c.flujo, suspendido, ['hola']);
    const [t] = c.turnos(c.flujo, conVivos(suspendido, claves), ['hola']);
    expect(t).toEqual(normal);
    expect(t!.config['datosVivos']).toBeUndefined();
  });

  it('NEGADO: un valor con «{{» o que empieza con «=» no entra', () => {
    for (const malo of ['={{ $env.ALGO }}', 'de {{ 1 + 1 }}', '=VALOR_MALO']) {
      const claves = { nombreNegocio: malo, horarioTiendas: malo, promptVoz: [...guion(c, 'promptVoz'), malo] };
      const [t] = c.turnos(c.flujo, conVivos(sinNombre(c.panel), claves), [PREGUNTA]);
      expect(t!.config['datosVivos'], malo).toBeUndefined();
      expect(t!.modelo).not.toContain(malo);
    }
  });

  it('«Carga de entrada» corre sin «Config del negocio» y lee «Config base» tal cual', () => {
    const js = codigo(c.flujo, 'Carga de entrada');
    const lector = js.slice(js.indexOf('function cnNodo('), js.indexOf('function cnDigitos('));
    const base = { a: 1 };
    const compilado = vm.compileFunction(`${lector}\nreturn cnPrimero('Config base');`, ['$']) as (d: unknown) => J;
    const correr = (nodos: Record<string, J>) => compilado((n: string) => ({ isExecuted: n in nodos, first: () => ({ json: nodos[n] }) }));
    expect(correr({ 'Config base': base })).toBe(base);
    expect(correr({ 'Config base': base, [CONFIG]: { nombreNegocio: 'N' } })).toBe(base);
    expect(correr({ 'Config base': base, [CONFIG]: { datosVivos: { a: 2 } } })).toEqual({ a: 2 });
  });
});

describe('walisuma: la dirección viva llega al mensaje', () => {
  it('«¿dónde queda la tienda de La Paz?» dice la dirección nueva', () => {
    const c = COMERCIOS[0]!;
    const nueva = 'Calle Nueva de Prueba 45, Zona Central';
    const [t] = c.turnos(c.flujo, conVivos(c.panel, { tiendaLaPaz: nueva }), ['¿Dónde queda la tienda de La Paz?']);
    expect(t!.mensajes).toContain(nueva);
  });
});

describe('shady-curi: una línea vacía no entra en una lista que no trae ninguna', () => {
  it('el guion con un separador nuevo se descarta entero y rige el incrustado', () => {
    const c = COMERCIOS[2]!;
    expect(guion(c, 'promptVoz')).not.toContain('');
    const [t] = c.turnos(c.flujo, conVivos(c.panel, { promptVoz: [...guion(c, 'promptVoz'), '', 'LINEA VIVA'] }), [PREGUNTA]);
    expect(t!.config['datosVivos']).toBeUndefined();
    expect(t!.modelo).not.toContain('LINEA VIVA');
  });
});

// ------------------------------------------------------------------ Cierre de las observaciones de la revisión (26/12/2026)

/** El mismo flujo con una asignación de «Config base» cambiada o quitada (`undefined`). */
function conBase(f: Flujo, nombre: string, valor?: string): Flujo {
  const copia = JSON.parse(JSON.stringify(f)) as Flujo;
  const lista = (copia.nodes.find((n) => n.name === 'Config base')!.parameters['assignments'] as { assignments: J[] }).assignments;
  const i = lista.findIndex((a) => a['name'] === nombre);
  if (valor === undefined) { if (i >= 0) lista.splice(i, 1); }
  else lista[i] = { ...lista[i], value: valor };
  return copia;
}
/** La respuesta de «Config del negocio» ante un panel con esas claves vivas. */
const configCon = (c: Comercio, flujo: Flujo, claves: J): J => ejecutar(codigo(flujo, CONFIG), [conVivos(c.panel, claves)], {
  'Config base': configBase(flujo), 'Carga de entrada': { phoneNumberId: walisuma.PID },
})[0]!;
const vivosDe = (c: Comercio, flujo: Flujo, claves: J) => configCon(c, flujo, claves)['datosVivos'] as J | undefined;

describe.each(COMERCIOS)('$nombre: otro comercio y guion en blanco', (c) => {
  const claves = () => ({ promptVoz: [...guion(c, 'promptVoz'), 'LINEA VIVA'] });

  it('el armado declara el comercio propio, sin marcadores, en producción y en prueba', () => {
    expect(c.base['tenantId']).toBe(c.nombre);
  });

  it('NEGADO: la respuesta de otro comercio no aplica nada vivo y el resto queda igual', () => {
    const ajeno = { statusCode: 200, body: { ...c.panel.body, tenantId: 'otro-comercio' } };
    const [normal] = c.turnos(c.flujo, ajeno, [PREGUNTA]);
    const [t] = c.turnos(c.flujo, conVivos(ajeno, claves()), [PREGUNTA]);
    expect(t).toEqual(normal);
    expect(t!.config['datosVivos']).toBeUndefined();
    expect(vivosDe(c, c.flujo, claves())).toBeDefined();
  });

  it('NEGADO: sin el dato del comercio propio en «Config base» no se aplica nada vivo', () => {
    expect(vivosDe(c, conBase(c.flujo, 'tenantId'), claves())).toBeUndefined();
    expect(vivosDe(c, conBase(c.flujo, 'tenantId', ''), claves())).toBeUndefined();
  });

  it('NEGADO: un guion sin ninguna línea con texto no reemplaza al incrustado', () => {
    for (const blanco of [[''], ['  '], ['\n', ''], ['', '', '']]) {
      expect(vivosDe(c, c.flujo, { promptVoz: blanco }), JSON.stringify(blanco)).toBeUndefined();
    }
  });
});

describe('formas de los datos vivos', () => {
  const c = COMERCIOS[0]!;
  const conHorario = conBase(c.flujo, 'clavesSinDatosEnVivo');
  const BUENOS = {
    horarioTiendas: 'x'.repeat(80), horarioDias: '1,2,3', horarioApertura: '09:30', horarioCierre: '18:00',
    horarioCierresPorTienda: '6:LaPaz:14:00', piezasDestacadas: ['cartera-lou'],
  };

  it('los valores con su forma entran', () => {
    expect(Object.keys(vivosDe(c, conHorario, BUENOS)!).sort()).toEqual(Object.keys(BUENOS).sort());
  });

  it.each([
    ['horarioTiendas', 'x'.repeat(81)], ['horarioDias', 'lunes a viernes'], ['horarioDias', '7'], ['horarioApertura', '9:00'], ['horarioApertura', '25:00'],
    ['horarioCierre', '18:60'], ['horarioCierresPorTienda', '6:LaPaz:99:00'], ['horarioCierresPorTienda', 'sábado hasta las 14'],
    ['piezasDestacadas', ['con espacio']], ['piezasDestacadas', ['cartera-lou', '<<<x>>>']],
  ])('NEGADO: %s con mala forma deja el incrustado', (clave, malo) => {
    expect(vivosDe(c, conHorario, { [clave]: malo })).toBeUndefined();
  });

  it('NEGADO: Walisuma no cambia el horario en vivo (dato del armado)', () => {
    const horarios = { horarioTiendas: 'todos los días', horarioDias: '1', horarioApertura: '01:00', horarioCierre: '02:00', horarioCierresPorTienda: '1:LaPaz:01:30' };
    expect(vivosDe(c, c.flujo, horarios)).toBeUndefined();
    const [normal] = c.turnos(c.flujo, c.panel, ['¿cuál es el horario?']);
    const [t] = c.turnos(c.flujo, conVivos(c.panel, horarios), ['¿cuál es el horario?']);
    expect(t).toEqual(normal);
  });

  it('sin la exclusión, el horario vivo llega al cuerpo del modelo', () => {
    const [t] = c.turnos(conHorario, conVivos(c.panel, { horarioTiendas: 'lun. a dom. 08:00 a 22:00' }), [PREGUNTA]);
    expect(t!.modelo).toContain('lun. a dom. 08:00 a 22:00');
  });

  it('las coordenadas con espacio llegan al enlace del mapa', () => {
    const [t] = c.turnos(c.flujo, conVivos(c.panel, { tiendaLaPazCoordenadas: '-16.5000001, -68.1000001' }), ['¿Dónde queda la tienda de La Paz?']);
    expect(t!.mensajes).toContain('-16.5000001%2C-68.1000001');
  });

  it('Santa Cruz: la dirección y las coordenadas vivas llegan al mensaje', () => {
    const claves = { tiendaSantaCruz: 'Calle Cruceña de Prueba 7', tiendaSantaCruzCoordenadas: '-17.7000001,-63.2000001' };
    const [t] = c.turnos(c.flujo, conVivos(c.panel, claves), ['¿Dónde queda la tienda de Santa Cruz?']);
    expect(t!.mensajes).toContain('Calle Cruceña de Prueba 7');
    expect(t!.mensajes).toContain('-17.7000001%2C-63.2000001');
  });

  it('las piezas destacadas vivas son las que salen ante «Precio»', () => {
    const pieza = (id: string, nombre: string) => ({ id, nombre, descripcion: 'Cartera.', area: 'Accesorios', precio: 780, moneda: 'BOB', activo: true });
    const panel = walisuma.panelOk({ catalogo: [pieza('cartera-diora', 'Cartera Diora'), pieza('cartera-lou', 'Cartera Lou')] });
    const [normal] = c.turnos(c.flujo, panel, ['Precio']);
    const [t] = c.turnos(c.flujo, conVivos(panel, { piezasDestacadas: ['cartera-lou'] }), ['Precio']);
    expect(normal!.mensajes).toContain('Diora');
    expect(t!.mensajes).toContain('Lou');
    expect(t!.mensajes).not.toContain('Diora');
  });
});

describe('casa-bermejo: la segunda parte del guion', () => {
  it('«promptVozB» vivo llega al cuerpo del modelo', () => {
    const c = COMERCIOS[1]!;
    const [t] = c.turnos(c.flujo, conVivos(c.panel, { promptVozB: [...guion(c, 'promptVozB'), 'SEGUNDA PARTE VIVA'] }), [PREGUNTA]);
    expect(t!.modelo).toContain('SEGUNDA PARTE VIVA');
  });
});

describe('shady-curi: un guion vivo no agrega montos permitidos', () => {
  const c = COMERCIOS[2]!;
  const PRECIO = 'La asesoría cuesta Bs 777.';
  const dicho = (panel: { statusCode: number; body: J }) => {
    const b = shady.crear({ flujo: c.flujo, panel, modelo: shady.salida(PRECIO) });
    const t = b.hablar(PREGUNTA);
    return { mensajes: JSON.stringify(t.mensajes), modelo: JSON.stringify(b.pedidos) };
  };

  it('NEGADO: la cifra que solo está en el guion vivo no sale, aunque el guion sí llegue al modelo', () => {
    const t = dicho(conVivos(c.panel, { promptVoz: [...guion(c, 'promptVoz'), PRECIO] }));
    expect(t.modelo).toContain(PRECIO);
    expect(t.mensajes).not.toContain('777');
  });
});

describe('todo nodo que lee «Config base» con «cnPrimero» lleva la superposición de los datos vivos', () => {
  it.each([
    ['walisuma', walisuma.PRODUCCION], ['walisuma prueba', walisuma.PRUEBA], ['casa-bermejo', bermejo.PRODUCCION], ['casa-bermejo prueba', bermejo.PRUEBA],
    ['shady-curi', shady.PRODUCCION], ['shady-curi prueba', shady.PRUEBA],
  ])('%s', (_n, flujo) => {
    const lectores = flujo.nodes.filter((n) => String(n.parameters['jsCode'] ?? '').includes('function cnPrimero('));
    expect(lectores.map((n) => n.name)).toEqual(expect.arrayContaining(['Armar mensajes', 'Decidir turno']));
    if (_n.startsWith('walisuma')) expect(lectores.map((n) => n.name)).toEqual(expect.arrayContaining(['Armar avisos', 'Interpretar lectura']));
    const sin = lectores.filter((n) => {
      const js = String(n.parameters['jsCode']);
      return !js.includes('function cnConVivos(') || !js.includes('cnConVivos(json) : json;');
    }).map((n) => n.name);
    expect(sin).toEqual([]);
  });
});

describe('walisuma: el nombre del negocio en el guion', () => {
  const c = COMERCIOS[0]!;

  it('NEGADO: al modelo no le llega ningún «{NEGOCIO}» sin llenar, aunque el guion lo traiga dos veces', () => {
    expect(guion(c, 'promptVoz').join('\n').split('{NEGOCIO}').length - 1).toBe(2);
    const [t] = c.turnos(c.flujo, c.panel, [PREGUNTA]);
    expect(t!.modelo).toContain('Tienda de prueba');
    expect(t!.modelo).not.toContain('{NEGOCIO}');
  });
});
