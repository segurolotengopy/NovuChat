/**
 * QR VENCIDO CON ENVÍO POR ENLACE (defecto H2 de la revisión de seguridad del PR 1427): el QR que venció no sale nunca; el pedido queda anotado y lo coordina recepción (aviso + botón). Se prueba NEGANDO.
 */
import { describe, expect, it } from 'vitest';
import { ANA, COMPROBANTE, ENTREGA, crear, hablar, mImagen, mTexto, modelo, panelOk, textos } from './mundo';

const PROHIBIDO = /pago acreditado|pago verificado|recib[ií]mos? tu pago|acreditad[oa]|verificad[oa]|pagad[oa]|simulad[oa]/i;
const QR = 'https://us-east1-demo-novuchat-pruebas.cloudfunctions.net/imagenDeCobro?f=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const AYER = '2026-10-04';
const HOY = '2026-10-05'; // el reloj del mundo es el 05/10/2026 a las 10:00 de La Paz
const panelVence = (venceEl: string, cobro: Record<string, unknown> = {}) => panelOk({ cobroReal: { nombreCuenta: 'Cuenta del comercio', banco: 'Banco', venceEl }, cobro: { activo: true, qr: { url: QR }, pendiente: false, regla: 2, ...cobro } });
const pedido = () => modelo('Con gusto, lo anoto.', { lineas: [{ id: 'billetera-cuero', cantidad: 1 }], entrega: ENTREGA });
const todo = (t: ReturnType<typeof hablar>): string[] => [...textos(t), ...t.mensajes.map((x) => JSON.stringify(x.payload)), ...t.avisos.map((x) => x.cuerpo)];

describe('un QR vencido no sale por enlace', () => {
  it('NEGADO: pedido y entrega completos con el QR vencido: sin imagen ni enlace; recepción con botón y UN aviso', () => {
    const m = crear({ panel: panelVence(AYER), modeloDice: pedido() });
    const t = hablar(m, ANA, mTexto('una billetera, recojo en tienda a nombre de Ana'));
    expect(t.mensajes.filter((x) => x.tipo === 'image')).toHaveLength(0);
    for (const x of todo(t)) { expect(x).not.toContain('imagenDeCobro'); expect(x).not.toMatch(PROHIBIDO); }
    expect(t.mensajes).toHaveLength(1);
    expect(JSON.stringify(t.mensajes[0]?.payload)).toContain('wa.me');
    expect(t.avisos).toHaveLength(1);
  });
  it('el último día de vigencia el QR sí sale, con los mismos dos mensajes', () => {
    const m = crear({ panel: panelVence(HOY), modeloDice: pedido() });
    const t = hablar(m, ANA, mTexto('una billetera, recojo en tienda a nombre de Ana'));
    expect(t.mensajes.filter((x) => x.tipo === 'image')).toHaveLength(1);
    expect(t.mensajes).toHaveLength(2);
    expect(t.avisos).toHaveLength(0);
  });
  it('un cobro ya abierto sigue cotejando su comprobante aunque el QR haya vencido', () => {
    const m = crear({ panel: panelVence(AYER, { pendiente: true, monto: 450, pedido: 'WL1' }), medio: { clasificacion: COMPROBANTE } });
    const t = hablar(m, ANA, mImagen({ caption: '' }));
    expect(t.llamadas.cotejo).toHaveLength(1);
    for (const x of todo(t)) expect(x).not.toMatch(PROHIBIDO);
  });
  it('NEGADO: con un cobro abierto y el pedido cambiado, el QR vencido tampoco sale: recepción con botón y aviso', () => {
    const m = crear({ modeloDice: pedido() });
    hablar(m, ANA, mTexto('una billetera, recojo en tienda a nombre de Ana'));
    m.dobles['Traer configuración'] = () => panelVence(AYER, { pendiente: true, monto: 450, pedido: 'WL1' });
    m.dobles['Conversar con el modelo'] = () => ({ content: { parts: [{ text: JSON.stringify(modelo('Con gusto.', { lineas: [{ id: 'billetera-cuero', cantidad: 2 }], entrega: ENTREGA })) }] } });
    const t = hablar(m, ANA, mTexto('mejor dos billeteras'));
    expect(t.mensajes.filter((x) => x.tipo === 'image')).toHaveLength(0);
    for (const x of todo(t)) expect(x).not.toContain('imagenDeCobro');
    expect(JSON.stringify(t.mensajes[0]?.payload)).toContain('wa.me');
    expect(t.avisos).toHaveLength(1);
  });
});
