/**
 * CEAMI (DEMOSTRACIÓN) · NEGATIVA SIN RESPALDO (10/12/2026). El código es el de «Procesar respuesta» del JSON GENERADO de CEAMI y el dato, el de su «Config base»
 * (`admin/scripts/datos/ceami-demo/config-base.json`). Una negativa sobre un servicio del jardín que ningún dato respalda deriva a recepción (aviso + botón);
 * lo que el jardín sí sabe decir en negativo (sábados, domingos, feriados) y las cortesías no derivan. Se prueba negando.
 */
import { describe, expect, it } from 'vitest';
import { codigoDe, configBase, ejecutar, leerFlujo, type J } from '../../lib/flujo.ts';

const CEAMI = leerFlujo('clientes/ceami-demo/ceami-demo.json');
const CODIGO = codigoDe(CEAMI, 'Procesar respuesta');
const DATO = configBase(CEAMI)['negativaSinRespaldo'];
const ENT = { from: '59100000011', numeroDueno: '59100000022', nombreNegocio: 'CEAMI Calacoto', userInput: 'hola', ventaApagada: true, moneda: 'Bs', rotuloDemo: 'QR DE DEMOSTRACIÓN', textoPagoSimulado: 'SIMULADO' };

const turno = (output: string, ent: J = {}, estatico: J = {}): J =>
  ejecutar(CODIGO, [{ output }], { 'Normalizar entrada': [{ ...ENT, negativaSinRespaldo: DATO, ...ent }] }, { $getWorkflowStaticData: () => estatico })[0]!;

describe('CEAMI · el dato viaja en «Config base»', () => {
  it('está encendido y es válido', () => {
    expect(typeof DATO).toBe('string');
    const d = JSON.parse(String(DATO)) as J;
    expect(d['temas'].length).toBeGreaterThan(5);
    expect(d['respaldos'].length).toBeGreaterThan(2);
  });
});

describe('CEAMI · deriva a recepción', () => {
  for (const t of ['No contamos con transporte escolar.', 'Por el momento no hay cupos en la guardería.']) {
    it(`«${t}» deriva con aviso, botón y la marca`, () => {
      const r = turno(t);
      expect(r['transferir']).toBe(true);
      expect(r['avisarDueno']).toBe(true);
      expect(r['avisos']).toContain('negativa_sin_respaldo');
      expect(r['respuesta']).toMatch(/toca el botón/);
      expect(r['respuesta']).not.toMatch(/no contamos|no hay cupos/i);
    });
  }
  it('un aviso por teléfono cada 24 h; el botón sale siempre', () => {
    const estatico: J = {};
    expect(turno('No contamos con transporte escolar.', {}, estatico)['avisarDueno']).toBe(true);
    estatico['avisosTransferencia'] = { [ENT.from]: Date.now() };
    const otra = turno('No contamos con transporte escolar.', {}, estatico);
    expect(otra['avisarDueno']).toBe(false);
    expect(otra['transferir']).toBe(true);
  });
});

describe('CEAMI · NEGADO (no deriva)', () => {
  for (const t of ['Los sábados no atendemos; te esperamos de lunes a viernes.', 'Con gusto te cuento sobre las salas.', 'No te preocupes, aquí te ayudo.', 'El jardín atiende de lunes a viernes de 08:00 a 16:30.']) {
    it(`«${t}» no deriva`, () => {
      const r = turno(t);
      expect(r['transferir']).toBe(false);
      expect(r['avisos']).not.toContain('negativa_sin_respaldo');
    });
  }
});
