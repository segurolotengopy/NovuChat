/**
 * Negativa sin respaldo en el core de venta (10/12/2026; CEAMI y Demo B). Con el dato `negativaSinRespaldo` de «Config base» (`{ temas, respaldos }`),
 * una oración que NIEGA un servicio sin respaldo se quita y el turno deriva: `transferir`, `avisarDueno` (una vez por 24 h) y el aviso `negativa_sin_respaldo`.
 * Sin el dato, la salida es la de siempre. Se prueba negando. Los nodos corren en `node:vm` (sin globales de Node, como el Code de n8n).
 * Mensajes por conversación: 0 al cliente; un aviso a recepción por derivación.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { RAIZ_REPO } from './fuente-vm';
import { configBase, leerFlujo } from '../lib/flujo';

type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const leer = (r: string): string => readFileSync(join(RAIZ_REPO, r), 'utf8');
const FUENTE = ['Flujos/src/core/texto/parrafos.js', 'Flujos/src/core/texto/negativa-sin-respaldo.js', 'Flujos/src/core/venta/procesar-respuesta.js'].map(leer).join('\n');

function correr(entrada: J[], nodos: Record<string, J[]>): J[] {
  const f = vm.compileFunction(FUENTE, ['$', '$input', '$getWorkflowStaticData']) as (...a: unknown[]) => { json: J }[];
  const buscar = (n: string) => {
    const v = nodos[n];
    if (v === undefined) throw new Error('Node ' + n + ' no corrió');
    return { first: () => ({ json: v[0] }), all: () => v.map((json) => ({ json })) };
  };
  const estatico: J = {};
  return f(buscar, { all: () => entrada.map((json) => ({ json })), first: () => ({ json: entrada[0] }) }, () => estatico).map((x) => x.json);
}

const DATO = {
  temas: ['\\breservas?\\b', '\\bmesas?\\b', '\\bfactura\\w*', '\\bservicios?\\b'],
  respaldos: ['agotad\\w*', '\\bstock\\b', '\\bdomingos?\\b', '\\bhorario\\b'],
};
const ENT = { from: '59100000011', numeroDueno: '59100000022', nombreNegocio: 'Restaurante', userInput: 'hola', cobroPendiente: 'si', moneda: 'Bs', rotuloDemo: 'QR DE DEMOSTRACIÓN', textoPagoSimulado: 'Pago verificado (SIMULADO).' };
const salida = (item: J, ent: J = {}): J => correr([item], { 'Normalizar entrada': [{ ...ENT, ...ent }] })[0]!;
const procesar = (output: string, ent: J = {}): J => salida({ output }, ent);
const CON = { negativaSinRespaldo: DATO };

describe('negativa sin respaldo en venta · SÍ deriva', () => {
  it('«No hacemos reservas de mesas.» deriva con aviso, botón y la marca', () => {
    const r = procesar('No hacemos reservas de mesas.', CON);
    expect(r['transferir']).toBe(true);
    expect(r['avisarDueno']).toBe(true);
    expect(r['avisos']).toContain('negativa_sin_respaldo');
    expect(r['avisos']).toContain('transferencia_sin_texto');
    expect(r['respuesta']).toMatch(/toca el botón/);
    expect(r['respuesta']).not.toMatch(/no hacemos/i);
  });
  it('el dato también llega como texto JSON', () => {
    const r = procesar('No hacemos reservas de mesas.', { negativaSinRespaldo: JSON.stringify(DATO) });
    expect(r['transferir']).toBe(true);
    expect(r['avisos']).toContain('negativa_sin_respaldo');
  });
  it('un texto mixto conserva la parte afirmativa', () => {
    const r = procesar('Con gusto le muestro el menú del día. No hacemos reservas de mesas.', CON);
    expect(r['transferir']).toBe(true);
    expect(r['respuesta']).toContain('menú del día');
    expect(r['respuesta']).not.toMatch(/reservas/i);
  });
  it('una negativa suelta cuenta si la consulta era de un tema propio', () => {
    const r = procesar('Por ahora no.', { ...CON, userInput: '¿Hacen reservas de mesas?' });
    expect(r['transferir']).toBe(true);
    expect(r['avisos']).toContain('negativa_sin_respaldo');
  });
  it('el aviso a recepción sale una vez por teléfono y ventana de 24 h; el botón, siempre', () => {
    const f = vm.compileFunction(FUENTE, ['$', '$input', '$getWorkflowStaticData']) as (...a: unknown[]) => { json: J }[];
    const estatico: J = {};
    const nodo = { all: () => [{ json: { ...ENT, ...CON } }] };
    const una = () => f(() => nodo, { all: () => [{ json: { output: 'No hacemos reservas de mesas.' } }] }, () => estatico)[0]!.json;
    expect(una()['avisarDueno']).toBe(true);
    estatico['avisosTransferencia'] = { [ENT.from]: Date.now() };
    const segunda = una();
    expect(segunda['avisarDueno']).toBe(false);
    expect(segunda['transferir']).toBe(true);
    expect(segunda['avisos']).toContain('aviso_dueno_repetido');
  });
  it('con [ENVIAR_QR] el texto no viaja en el pie de la imagen', () => {
    const r = procesar('No hacemos reservas de mesas. [ENVIAR_QR]', CON);
    expect(r['transferir']).toBe(true);
    expect(r['textoEnElQr']).toBe(false);
  });
});

describe('negativa sin respaldo en venta · NEGADO (no deriva)', () => {
  it('sin el dato, la salida es idéntica a la de hoy', () => {
    for (const t of ['No hacemos reservas de mesas.', 'Con gusto le ayudo.']) {
      const sin = procesar(t);
      expect(sin['transferir'], t).toBe(false);
      expect(sin['avisos'], t).not.toContain('negativa_sin_respaldo');
      expect(sin['avisos'], t).not.toContain('negativa_dato_invalido');
      expect(sin['respuesta'], t).toBe(procesar(t, { negativaSinRespaldo: '' })['respuesta']);
    }
  });
  for (const t of ['Esa hamburguesa está agotada.', 'Los domingos no hacemos delivery, el horario es de lunes a sábado.', 'No hay problema, con gusto.', 'No hay stock de la gaseosa grande.', '¿Quiere que le confirme si no hacemos reservas de mesas?', 'Con gusto le ayudo con su pedido.']) {
    it(`«${t}» no deriva`, () => {
      const r = procesar(t, CON);
      expect(r['transferir']).toBe(false);
      expect(r['avisarDueno']).toBe(false);
      expect(r['avisos']).not.toContain('negativa_sin_respaldo');
    });
  }
  it('un fallo del modelo sigue su camino (fallo), no el de la negativa', () => {
    const r = salida({ error: 'x' }, CON);
    expect(r['falloModelo']).toBe(true);
    expect(r['avisos']).not.toContain('negativa_sin_respaldo');
  });
  it('sin número del negocio no hay a quién derivar: no se quita nada', () => {
    const r = procesar('No hacemos reservas de mesas.', { ...CON, numeroDueno: '' });
    expect(r['transferir']).toBe(false);
    expect(r['avisos']).not.toContain('negativa_sin_respaldo');
  });
  it('con [ENVIAR_CATALOGO] no corre', () => {
    const r = procesar('No hacemos reservas de mesas. [ENVIAR_CATALOGO]', CON);
    expect(r['pedirCatalogo']).toBe(true);
    expect(r['avisos']).not.toContain('negativa_sin_respaldo');
  });
  for (const malo of ['no es json', '{"temas": "reservas"}', '{"temas": ["("]}', '{"respaldos": [1]}', '[]', '{"temas": [""]}']) {
    it(`un dato inválido (${malo}) apaga la función y deja el aviso`, () => {
      const r = procesar('No hacemos reservas de mesas.', { negativaSinRespaldo: malo });
      expect(r['transferir']).toBe(false);
      expect(r['avisos']).toContain('negativa_dato_invalido');
      expect(r['avisos']).not.toContain('negativa_sin_respaldo');
    });
  }
});

describe('negativa sin respaldo en venta · el dato del Demo B (lienzo versionado)', () => {
  const DATO_B = configBase(leerFlujo('clientes/demo-b/demo-b-venta-cobro.json'))['negativaSinRespaldo'];
  it('el dato es válido y deriva «No hacemos reservas de mesas.»', () => {
    expect(typeof DATO_B).toBe('string');
    const r = procesar('No hacemos reservas de mesas.', { negativaSinRespaldo: DATO_B });
    expect(r['transferir']).toBe(true);
    expect(r['avisos']).toContain('negativa_sin_respaldo');
  });
  it('NIEGA: «No tenemos pago con tarjeta…» no deriva (el flujo sabe sus medios de pago: solo QR)', () => {
    const r = procesar('No tenemos pago con tarjeta: el cobro es por QR. ¿Confirmas el pedido?', { negativaSinRespaldo: DATO_B });
    expect(r['transferir']).toBe(false);
    expect(r['avisos']).not.toContain('negativa_sin_respaldo');
  });
});

describe('negativa sin respaldo en venta · no deja pasar el cobro real de la prohibición 3 (ronda 1)', () => {
  const DICE_SIMULADO = /(simulad|simulacr|demostraci[oó]n|\bdemo\b|no\s+cobra)/i;
  const TEXTO = '¡Pago verificado! Es simulado; lamentablemente por ahora no hacemos entregas a domicilio.';
  const DATO_E = { temas: ['\\bentregas?\\b', '\\bdomicilio\\b'], respaldos: ['\\bstock\\b'] };
  for (const marca of ['', ' [PEDIDO_CONFIRMADO]']) {
    it(`con cobroRealActivo vacío${marca === '' ? '' : ' y pedido confirmado'}, el texto final sigue diciendo «simulado»`, () => {
      const r = procesar(TEXTO + marca, { negativaSinRespaldo: DATO_E, cobroRealActivo: '' });
      expect(r['avisos']).toContain('negativa_sin_respaldo');
      expect(String(r['respuesta'])).toMatch(DICE_SIMULADO);
    });
  }
});

describe('negativa sin respaldo en venta · dato con cuantificadores anidados (ReDoS)', () => {
  it('«(a+)+$» es un dato inválido: no deriva y deja el aviso', () => {
    const r = procesar('No hacemos reservas de mesas.', { negativaSinRespaldo: { temas: ['(a+)+$'], respaldos: [] } });
    expect(r['transferir']).toBe(false);
    expect(r['avisos']).toContain('negativa_dato_invalido');
    const r2 = procesar('No hacemos reservas de mesas.', { negativaSinRespaldo: { temas: ['\\breservas?\\b'], respaldos: ['(\\w*)*x'] } });
    expect(r2['avisos']).toContain('negativa_dato_invalido');
  });
  const ANIDADO = /\((?:[^()\\]|\\.)*[+*]\)[+*{]/;
  const dato = (v: unknown): J => (typeof v === 'string' ? JSON.parse(v) : (v as J));
  const versionados: Record<string, () => unknown> = {
    'CEAMI (config-base)': () => JSON.parse(leer('admin/scripts/datos/ceami-demo/config-base.json'))['negativaSinRespaldo'],
    'Demo B («Config base»)': () => configBase(leerFlujo('clientes/demo-b/demo-b-venta-cobro.json'))['negativaSinRespaldo'],
    'chat de NovuChat (datos)': () => JSON.parse(leer('admin/scripts/datos/chat-novuchat/novuchat.json'))['datos']['negativaSinRespaldo'],
  };
  for (const [nombre, obtener] of Object.entries(versionados)) {
    it(`${nombre}: compila y no tiene cuantificadores anidados`, () => {
      const d = dato(obtener());
      const patrones = [...(d['temas'] ?? []), ...(d['respaldos'] ?? [])] as string[];
      expect(patrones.length).toBeGreaterThan(0);
      for (const p of patrones) {
        expect(() => new RegExp(p), p).not.toThrow();
        expect(ANIDADO.test(p), p).toBe(false);
      }
    });
  }
});
