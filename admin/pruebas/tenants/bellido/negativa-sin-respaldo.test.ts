/**
 * Bellido (agenda mínima) · NEGATIVA SIN RESPALDO (10/12/2026). El código y el dato son los del JSON generado (`agenda-minima.v0.json`): «Armar mensajes» trae la pieza común
 * `ctNegativaSinRespaldo` y «Config base» trae `negativaSinRespaldo` y sus listas. Si el modelo redacta una negativa que ningún dato respalda, el turno deriva (aviso a recepción + botón);
 * una consulta de disponibilidad respondida con horarios NO deriva y conserva sus botones. Se prueba negando.
 */
import { describe, expect, it } from 'vitest';
import { codigoDe, configBase, ejecutar, leerFlujo, type J } from '../../lib/flujo';

const FLUJO = leerFlujo('clientes/agenda-minima/agenda-minima.v0.json');
const CODIGO = codigoDe(FLUJO, 'Armar mensajes');
const BASE = configBase(FLUJO);
const FROM = '59100000011';
const REC = '59100000001';
const AHORA = Date.UTC(2026, 9, 5, 14);
const HUECO = { inicio: '2026-10-06T10:00:00-04:00', etiqueta: 'Mar 10:00' };

const armar = (plan: 'responder' | 'ofrecer', redactado: string, texto: string, cfgExtra: J = {}, aviso: string | null = null, conPregunta = true): J[] => {
  const cfg = { nombreNegocio: 'Consultorio', numeroRecepcionDigitos: REC, numeroDoctorDigitos: '', modoPrueba: false, phoneNumberId: '1', nivelEmojis: 'ninguno',
    negativaSinRespaldo: BASE['negativaSinRespaldo'], negativaSinRespaldoTemas: BASE['negativaSinRespaldoTemas'], negativaSinRespaldoRespaldos: BASE['negativaSinRespaldoRespaldos'], ...cfgExtra };
  const candado = { plan, redactar: true, texto, params: plan === 'responder' || conPregunta ? { pregunta: texto } : { servicio: 'control_nino_sano' }, oferta: { huecos: plan === 'ofrecer' ? [HUECO] : [], aviso, franjaLlena: false }, estado: {} };
  const refs = { Candado: [candado], 'Interpretar entrada': [{ from: FROM, nombrePerfil: 'Ana Pérez', ahoraMs: AHORA, texto }], 'Config del negocio': [cfg], Redactar: [{ content: { parts: [{ text: redactado }] } }] };
  return ejecutar(CODIGO, [{}], refs, { $getWorkflowStaticData: () => ({}) });
};
const alPaciente = (items: J[]): J[] => items.filter((i) => i['destino'] === 'paciente');
const hayBoton = (items: J[]): boolean => alPaciente(items).some((i) => JSON.stringify(i['payload']).includes('Escribir a recepción'));
const hayAviso = (items: J[]): boolean => items.some((i) => i['destino'] === 'recepcion');
const visible = (items: J[]): string => alPaciente(items).map((i) => JSON.stringify(i['payload'])).join(' ');

describe('Bellido · el JSON trae la pieza y el dato', () => {
  it('«Armar mensajes» incluye la pieza común y «Config base» enciende la función', () => {
    expect(CODIGO).toContain('function ctNegativaSinRespaldo');
    expect(BASE['negativaSinRespaldo']).toBe('si');
    expect(String(BASE['negativaSinRespaldoTemas'])).toContain('domicilio');
  });
});

describe('Bellido · SÍ deriva', () => {
  it('en `responder`, «No realizamos consultas a domicilio.» manda botón y aviso, y no niega', () => {
    const r = armar('responder', 'No realizamos consultas a domicilio.', '¿Atienden a domicilio?');
    expect(hayBoton(r)).toBe(true);
    expect(hayAviso(r)).toBe(true);
    expect(visible(r)).not.toMatch(/domicilio/i);
    expect(visible(r)).toContain('recepción');
  });
  it('en `ofrecer` con una negativa, transfiere (botón y aviso) y no muestra la oferta', () => {
    const r = armar('ofrecer', 'No realizamos consultas a domicilio. Tengo el martes a las 10:00.', '¿Atienden a domicilio? Quiero cita');
    expect(hayBoton(r)).toBe(true);
    expect(hayAviso(r)).toBe(true);
    expect(visible(r)).not.toContain('"reply"');
  });
  it('la derivación va en positivo: no contiene «no»', () => {
    const r = armar('responder', 'No realizamos consultas a domicilio.', '¿Atienden a domicilio?');
    const cuerpo = alPaciente(r).map((i) => String(i['texto'])).join(' ');
    expect(cuerpo).not.toMatch(/(^|[^\p{L}])no([^\p{L}]|$)/iu);
  });
});

describe('Bellido · NEGADO (no deriva)', () => {
  it('una consulta de disponibilidad respondida con horarios NO deriva y conserva sus botones', () => {
    const r = armar('ofrecer', 'Tengo disponible el martes a las 10:00. ¿Te sirve?', '¿Tienen horario el martes?');
    expect(hayBoton(r)).toBe(false);
    expect(hayAviso(r)).toBe(false);
    expect(visible(r)).toContain('"reply"');
  });
  it('«No quedan horarios el lunes, te ofrezco el martes.» no deriva (la respalda la agenda)', () => {
    const r = armar('responder', 'No quedan horarios el lunes, te ofrezco el martes.', '¿Hay horarios el lunes?');
    expect(hayBoton(r)).toBe(false);
    expect(hayAviso(r)).toBe(false);
  });
  it('«Los domingos no atendemos.» no deriva', () => {
    const r = armar('responder', 'Los domingos no atendemos.', '¿Atienden los domingos?');
    expect(hayBoton(r)).toBe(false);
    expect(hayAviso(r)).toBe(false);
  });
  it('con el dato vacío, la función queda apagada', () => {
    for (const extra of [{ negativaSinRespaldo: '' }, { negativaSinRespaldo: 'no' }, { negativaSinRespaldo: undefined }]) {
      const r = armar('responder', 'No realizamos consultas a domicilio.', '¿Atienden a domicilio?', extra);
      expect(hayBoton(r)).toBe(false);
      expect(hayAviso(r)).toBe(false);
      expect(visible(r)).toContain('No realizamos consultas a domicilio.');
    }
  });
  // Ronda 1 (10/12/2026): con aviso (sin pregunta) o fuera de rango sale el texto fijo con botones, no la redacción: una negativa en la redacción que no sale no deriva.
  it('con `fuera_de_rango`, una redacción con negativa NO deriva y la oferta conserva sus botones', () => {
    const r = armar('ofrecer', 'No realizamos consultas a domicilio. Tengo el martes a las 10:00.', '¿Atienden a domicilio? Quiero cita', {}, 'fuera_de_rango');
    expect(hayBoton(r)).toBe(false);
    expect(hayAviso(r)).toBe(false);
    expect(visible(r)).toContain('días de anticipación');
  });
  it('con un aviso y sin pregunta, una redacción con negativa NO deriva y no pierde su oferta', () => {
    const r = armar('ofrecer', 'No realizamos consultas a domicilio. Tengo el martes a las 10:00.', 'Quiero cita', {}, 'franja_llena', false);
    expect(hayBoton(r)).toBe(false);
    expect(hayAviso(r)).toBe(false);
  });
});
