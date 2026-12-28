/**
 * Ajuste n.º 11 de Silvana (17/12/2026, botón de Andres), parte de los avisos: cada pase a recepción de Casa Bermejo lleva en la salida de «Armar avisos» el campo `pase`
 * (marca «Necesita humano», línea de Bitácora y etiqueta de observabilidad; pieza común `venta-digital/pase-a-recepcion.js`). 0 mensajes agregados: lo que ve el cliente y lo que recibe recepción no cambia.
 * Se prueba afirmando el pase y NEGANDO donde no lo hay (el pedido, la conversación normal, un turno sin aviso). El reporte al servidor de esa marca es del integrador (ver el informe del agente A).
 */
import { describe, expect, it } from 'vitest';
import type { J } from '../../lib/flujo';
import { ANA, BETO, crear, hablar, mTexto } from './mundo';

const pasesDe = (m: ReturnType<typeof crear>, from: string, texto: string): J[] => {
  const t = hablar(m, from, mTexto(texto));
  return (t.porNodo['Armar avisos'] ?? []).map((i) => i['pase'] as J);
};

describe('cada pase a recepción deja la marca, la línea de Bitácora y la etiqueta', () => {
  it('quiere hablar con una persona: lleva el pase completo', () => {
    const m = crear();
    expect(pasesDe(m, ANA, 'quiero hablar con una persona')).toEqual([{ necesitaHumano: true, bitacora: { tipo: 'transferencia_humano', codigo: 'quiere_hablar' }, etiqueta: 'AV:quiere_hablar' }]);
  });
  it('el pase viaja también si el aviso al comercio no tiene destinatario (el cliente igual recibe «escríbele con el botón»)', () => {
    const m = crear();
    const t = hablar(m, BETO, mTexto('quiero hablar con una persona'));
    expect((t.porNodo['Armar avisos'] ?? []).length).toBeGreaterThan(0);
    for (const i of t.porNodo['Armar avisos'] ?? []) expect(i['pase'], JSON.stringify(i['motivoFallo'])).toMatchObject({ necesitaHumano: true });
  });
  it('un aviso repetido (menos de 30 minutos) conserva la marca y NO suma otra línea a la Bitácora', () => {
    const m = crear();
    hablar(m, ANA, mTexto('quiero hablar con una persona'));
    const p = pasesDe(m, ANA, 'quiero hablar con una persona');
    expect(p).toEqual([{ necesitaHumano: true, bitacora: null, etiqueta: 'AV:quiere_hablar' }]);
  });
  it('NIEGA: una conversación normal (sin pase a recepción) no lleva pase', () => {
    const m = crear();
    for (const p of pasesDe(m, ANA, 'hola')) expect(p).toBeNull();
  });
  it('NIEGA: lo que recibe recepción y lo que ve el cliente no cambia (un solo aviso, sin la palabra «pase» ni «bitácora» en los textos)', () => {
    const m = crear();
    const t = hablar(m, ANA, mTexto('quiero hablar con una persona'));
    expect(t.avisos).toHaveLength(1);
    expect(JSON.stringify([t.mensajes.map((x) => x.payload), t.avisos.map((x) => x.payload)])).not.toMatch(/necesitaHumano|transferencia_humano|bit[aá]cora|AV:/i);
  });
  it('NIEGA: nunca «pago acreditado», «verificado» ni «recibimos tu pago» en lo que sale', () => {
    const m = crear();
    const t = hablar(m, ANA, mTexto('quiero hablar con una persona'));
    expect(JSON.stringify([t.mensajes, t.avisos])).not.toMatch(/acreditad|pago verificado|recibimos tu pago/i);
  });
});
