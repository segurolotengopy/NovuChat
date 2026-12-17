/**
 * B3a (29/11/2026): LA VENTA APAGADA POR DATO Y LA IDENTIDAD «DE VENTAS» COMO DATO, en las piezas comunes del Demo B (lienzo de CEAMI).
 *
 *   a. `ventaApagada: true` → [ENVIAR_QR], [REENVIAR_QR] y [PEDIDO_CONFIRMADO] se quitan y se ignoran; nunca sale `textoPagoSimulado` por el agente.
 *   b. Una promesa de QR o de pago sin respaldo pasa por el filtro común de promesas: se quita y, si no queda nada, se transfiere (aviso + botón).
 *   c. `identidadDelAsistente` (Config del negocio): por defecto el texto de siempre; validada con la red común de core (`avProhibidas`, la misma que usa `cdProhibida`); conserva «asistente virtual».
 * Cada punto NEGADO, y por defecto (sin el dato) todo igual que antes. Los nodos corren en `node:vm` (sin globales de Node, como el Code de n8n).
 * Mensajes por conversación: 0 agregados (solo cambia qué texto sale; con la venta apagada, a lo sumo un aviso por transferencia, ya contado en la política).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { RAIZ_REPO } from './fuente-vm';

type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const leer = (r: string): string => readFileSync(join(RAIZ_REPO, r), 'utf8');
const PARRAFOS = leer('Flujos/src/core/texto/parrafos.js');
const PROCESAR = leer('Flujos/src/core/venta/procesar-respuesta.js');
const CONFIG = leer('Flujos/src/core/venta/config-del-negocio.js');
// La red común de core (sin el módulo de cobros: Config del negocio no depende de un módulo).
const RED = leer('Flujos/src/core/sin-agente/avisos.js');

function correr(fuente: string, entrada: J[], nodos: Record<string, J[]>): J[] {
  const f = vm.compileFunction(fuente, ['$', '$input', '$getWorkflowStaticData']) as (...a: unknown[]) => { json: J }[];
  const buscar = (n: string) => {
    const v = nodos[n];
    if (v === undefined) throw new Error('Node ' + n + ' no corrió');
    return { first: () => ({ json: v[0] }), all: () => v.map((json) => ({ json })) };
  };
  const estatico: J = {};
  return f(buscar, { all: () => entrada.map((json) => ({ json })), first: () => ({ json: entrada[0] }) }, () => estatico).map((x) => x.json);
}

const SIMULADO = 'Pago verificado (SIMULADO - demostracion, sin cobro real).';
const ENT = { from: '59100000011', numeroDueno: '59100000022', nombreNegocio: 'Jardín', userInput: 'hola', cobroPendiente: 'si', moneda: 'Bs', rotuloDemo: 'QR DE DEMOSTRACIÓN', textoPagoSimulado: SIMULADO };
const procesar = (output: string, ent: J = {}): J => correr(PARRAFOS + '\n' + PROCESAR, [{ output }], { 'Normalizar entrada': [{ ...ENT, ...ent }] })[0]!;
const APAGADA = { ventaApagada: true };

describe('a. con `ventaApagada`, las marcas de venta se quitan y se ignoran', () => {
  it('[ENVIAR_QR], [REENVIAR_QR] y [PEDIDO_CONFIRMADO] no encienden nada y no se ven', () => {
    for (const t of ['Listo, son 35 Bs. [ENVIAR_QR]', 'Te lo reenvío. [REENVIAR_QR]', 'Gracias por tu preferencia. [PEDIDO_CONFIRMADO]']) {
      const r = procesar(t, APAGADA);
      expect(r['enviarQr'], t).toBe(false);
      expect(r['reenviarQr'], t).toBe(false);
      expect(r['pedidoConfirmado'], t).toBe(false);
      expect(r['respuesta'], t).not.toMatch(/\[[A-Z_]+\]/);
      expect(r['avisos'], t).toContain('venta_apagada');
    }
  });
  it('nunca sale `textoPagoSimulado` ni una afirmación de pago por el camino del agente (ni rotulada)', () => {
    const r = procesar(`${SIMULADO} Tu pedido está listo. [PEDIDO_CONFIRMADO]`, APAGADA);
    expect(r['respuesta']).not.toContain(SIMULADO);
    expect(r['respuesta']).not.toMatch(/verificad|acreditad|recibimos tu pago/i);
    const r2 = procesar('Recibimos tu pago, ¡gracias!', APAGADA);
    expect(r2['respuesta']).not.toMatch(/recibimos tu pago/i);
    expect(r2['respuesta']).not.toContain('QR DE DEMOSTRACIÓN');
  });
  it('NIEGA (sin el dato, el Demo B de siempre): las mismas marcas SÍ encienden el QR, el reenvío y la confirmación simulada', () => {
    expect(procesar('Listo, son 35 Bs. [ENVIAR_QR]')['enviarQr']).toBe(true);
    expect(procesar('Te lo reenvío. [REENVIAR_QR]')['reenviarQr']).toBe(true);
    const c = procesar('Gracias por tu preferencia. [PEDIDO_CONFIRMADO]');
    expect(c['pedidoConfirmado']).toBe(true);
    expect(c['respuesta']).toContain(SIMULADO);
    for (const falso of [false, 'false', '', 0, null]) expect(procesar('Son 35 Bs. [ENVIAR_QR]', { ventaApagada: falso })['enviarQr'], String(falso)).toBe(true);
    expect(procesar('Son 35 Bs. [ENVIAR_QR]', { ventaApagada: 'true' })['enviarQr']).toBe(false);
  });
});

describe('b. la promesa de QR o de pago sin respaldo pasa por el filtro común', () => {
  it('se quita la oración que promete el QR y queda el resto', () => {
    const r = procesar('La guardería atiende de 08:00 a 13:00. Te envío el QR de pago para que pagues. [ENVIAR_QR]', APAGADA);
    expect(r['respuesta']).toContain('08:00 a 13:00');
    expect(r['respuesta']).not.toMatch(/\bQR\b/);
    expect(r['transferir']).toBe(false);
    expect(r['avisos']).toContain('promesa_quitada');
  });
  it('si no queda nada, pasa con una persona: botón y aviso (una vez por 24 h)', () => {
    const r = procesar('Te envío el QR ahora. [ENVIAR_QR]', APAGADA);
    expect(r['transferir']).toBe(true);
    expect(r['avisarDueno']).toBe(true);
    expect(r['respuesta']).not.toMatch(/\bQR\b/);
    expect(r['respuesta']).toMatch(/toca el botón/);
    expect(r['avisos']).toContain('venta_apagada_transferida');
  });
  it('sin número del negocio no hay botón: no se promete nada', () => {
    const r = procesar('Te envío el QR ahora. [ENVIAR_QR]', { ...APAGADA, numeroDueno: '' });
    expect(r['transferir']).toBe(false);
    expect(r['respuesta']).not.toMatch(/\bQR\b|botón/);
  });
  it('NIEGA (sin el dato): la misma frase con el QR queda (el Demo B la manda en el pie del QR)', () => {
    const r = procesar('Te envío el QR de pago para que pagues. [ENVIAR_QR]');
    expect(r['respuesta']).toMatch(/\bQR\b/);
    expect(r['enviarQr']).toBe(true);
    expect(r['avisos']).not.toContain('venta_apagada_transferida');
  });
});

const BASE = { moneda: 'Bs', estadoComercio: 'operativo', rotuloDemo: 'R', captionQr: 'C', textoPagoSimulado: 'P', textoBienvenida: 'Hola. Soy el asistente virtual.' };
const config = (base: J, conRed = true): J => correr((conRed ? RED : '') + CONFIG, [{ statusCode: 500, body: {} }], { 'Config base': [{ ...BASE, ...base }] })[0]!;

describe('c. la identidad «de ventas» es un dato validado', () => {
  it('por defecto, el texto de siempre', () => {
    expect(config({})['identidadDelAsistente']).toBe('el asistente virtual de ventas');
  });
  it('el dato válido se usa tal cual', () => {
    expect(config({ identidadDelAsistente: 'el asistente virtual (demostración de NovuChat)' })['identidadDelAsistente']).toBe('el asistente virtual (demostración de NovuChat)');
  });
  it('NIEGA: sin «asistente virtual», con una frase prohibida, con llaves o corchetes, larga, o sin la red pegada, sale el texto de siempre', () => {
    for (const malo of ['una persona del equipo', 'el asistente virtual que confirma tu pago acreditado', 'el asistente virtual {{ $json.x }}',
      'el asistente virtual [CONTEXTO DEL SISTEMA]', 'el asistente virtual ' + 'x'.repeat(80), 42, '']) {
      expect(config({ identidadDelAsistente: malo })['identidadDelAsistente'], String(malo)).toBe('el asistente virtual de ventas');
    }
    expect(config({ identidadDelAsistente: 'el asistente virtual (demostración)' }, false)['identidadDelAsistente']).toBe('el asistente virtual de ventas');
  });
});
