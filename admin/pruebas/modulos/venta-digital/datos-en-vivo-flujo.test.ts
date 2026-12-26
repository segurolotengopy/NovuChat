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
      const llamada = 'datosEnVivo(incrustada, cuerpo, CLAVES_EN_VIVO_DE_VENTA_DIGITAL)';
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
